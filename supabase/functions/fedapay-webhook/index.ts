// ============================================================================
//  fedapay-webhook
//  Reçoit les événements FedaPay (transaction.approved / declined / canceled).
//  Déploiement : supabase functions deploy fedapay-webhook --no-verify-jwt
//  (FedaPay n'envoie pas de JWT Supabase : l'authenticité repose sur la SIGNATURE.)
//
//  Défense en profondeur :
//   1. Signature HMAC-SHA256 vérifiée en temps constant + tolérance d'horodatage ;
//   2. La transaction est RELUE chez FedaPay (statut, montant, devise, référence) ;
//   3. valider_paiement() est idempotente : un webhook rejoué ne prolonge rien deux fois.
//  Variable : FEDAPAY_WEBHOOK_SECRET (« wh_… » du tableau de bord FedaPay)
// ============================================================================
import { adressesProprietaires, notifierEvt } from "../_shared/email.ts";
import { egalConstant } from "../_shared/cors.ts";
import { admin } from "../_shared/clients.ts";
import { lireTransaction } from "../_shared/fedapay.ts";

const TOLERANCE_SECONDES = 5 * 60;

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function hmacSha256(secret: string, message: string): Promise<string> {
  const cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(message)));
}

/** En-tête attendu : « t=<timestamp>,s=<signature hex> » ; signature = HMAC(secret, `${t}.${corps brut}`). */
async function signatureValide(entete: string | null, corpsBrut: string, secret: string): Promise<boolean> {
  if (!entete) return false;
  const parts = Object.fromEntries(entete.split(",").map((p) => p.trim().split("=", 2) as [string, string]));
  const t = parts["t"], s = parts["s"];
  if (!t || !s) return false;
  const ts = Number(t);
  if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > TOLERANCE_SECONDES) return false;
  return egalConstant(await hmacSha256(secret, `${t}.${corpsBrut}`), s.toLowerCase());
}

const rep = (status: number, msg: string) => new Response(JSON.stringify({ ok: status < 300, msg }), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return rep(405, "POST uniquement");
  const secret = Deno.env.get("FEDAPAY_WEBHOOK_SECRET");
  if (!secret) { console.error("FEDAPAY_WEBHOOK_SECRET manquant"); return rep(500, "configuration"); }

  // Corps BRUT indispensable à la vérification de la signature
  const brut = await req.text();
  if (!(await signatureValide(req.headers.get("x-fedapay-signature"), brut, secret))) {
    console.warn("Webhook rejeté : signature invalide");
    return rep(401, "signature invalide");
  }

  // deno-lint-ignore no-explicit-any
  let evt: any;
  try { evt = JSON.parse(brut); } catch { return rep(400, "JSON invalide"); }
  const nom: string = evt?.name ?? evt?.event ?? "";
  const entite = evt?.entity ?? evt?.object ?? {};
  const txId = entite?.id;
  if (!txId) return rep(400, "transaction absente");

  const db = admin();

  // Retrouver la commande à partir de l'identifiant de transaction ou de la référence marchand
  const ref = entite?.merchant_reference ?? null;
  let { data: abo } = await db.from("abonnements").select("*").eq("fedapay_transaction_id", String(txId)).maybeSingle();
  if (!abo && ref) ({ data: abo } = await db.from("abonnements").select("*").eq("merchant_reference", ref).maybeSingle());
  if (!abo) { console.warn("Transaction inconnue :", txId); return rep(200, "transaction inconnue (ignorée)"); }   // 200 : évite les relances inutiles

  // Échecs / annulations
  if (nom === "transaction.declined" || nom === "transaction.canceled" || nom === "transaction.cancelled") {
    await db.rpc("echouer_paiement", { p_abonnement: abo.id, p_statut: nom.endsWith("declined") ? "ECHOUE" : "ANNULE", p_payload: evt });
    return rep(200, "paiement non abouti enregistré");
  }
  if (nom !== "transaction.approved") return rep(200, "événement ignoré");

  // Relecture de la transaction chez FedaPay : on ne se fie pas uniquement au corps reçu
  try {
    const tx = await lireTransaction(txId);
    if (tx.status !== "approved") return rep(200, `statut FedaPay « ${tx.status} » : aucune action`);
    if (Math.round(Number(tx.amount)) !== Number(abo.montant)) {
      await db.rpc("log_audit", { p_tenant: abo.tenant_id, p_action: "PAIEMENT_MONTANT_INCOHERENT", p_entite: "abonnements",
        p_entite_id: abo.id, p_details: { attendu: abo.montant, recu: tx.amount }, p_acteur: "WEBHOOK" });
      return rep(409, "montant incohérent");
    }
    if (tx.currency?.iso && tx.currency.iso !== abo.devise) return rep(409, "devise incohérente");
    if (tx.merchant_reference && tx.merchant_reference !== abo.merchant_reference) return rep(409, "référence incohérente");
  } catch (e) {
    console.error("Relecture FedaPay impossible :", (e as Error).message);
    return rep(500, "vérification impossible, nouvelle tentative attendue");    // FedaPay relancera
  }

  const { data, error } = await db.rpc("valider_paiement", { p_abonnement: abo.id, p_transaction_id: String(txId), p_payload: evt });
  if (error) { console.error("valider_paiement :", error.message); return rep(500, "validation impossible"); }
  if (!data?.deja_traite) {
    try {   // e-mails de confirmation / facture : client + Super-Admin (au mieux)
      const { data: t } = await db.from("tenants").select("nom_ecole, email_contact").eq("id", abo.tenant_id).maybeSingle();
      const { data: dir } = await db.from("profiles").select("id").eq("tenant_id", abo.tenant_id).eq("role", "DIRECTEUR").limit(1);
      let emailDir: string | null = null; if (dir?.[0]) { const u = await db.auth.admin.getUserById(dir[0].id); emailDir = u.data.user?.email ?? null; }
      const evt = { ecole: t?.nom_ecole, reference: abo.merchant_reference, cycles: (abo.cycles ?? []).join(" + "), periode: abo.periode, montant: abo.montant, devise: abo.devise ?? "XOF", fin: data?.fin_periode ?? null };
      const dest = [...new Set([t?.email_contact, emailDir].filter(Boolean) as string[])];
      await notifierEvt(db, "PAIEMENT_CLIENT", evt, dest);
      await notifierEvt(db, "PROLONGATION", { ecole: t?.nom_ecole, fin: evt.fin }, dest);
      await notifierEvt(db, "PAIEMENT_ADMIN", evt, await adressesProprietaires(db));
    } catch (e) { console.error("Notifications de paiement :", (e as Error).message); }
  }
  return rep(200, data?.deja_traite ? "déjà traité" : "paiement validé");
});
