// ============================================================================
//  admin-test-webhook  (fonction AJOUTÉE : voir README « Ajouts signalés »)
//  Bouton « Tester le webhook FedaPay » du tableau de bord propriétaire (OWNER).
//  Envoie à fedapay-webhook un événement SIGNÉ avec le vrai secret, et rend un rapport.
//   • Sans abonnement_id : transaction fictive → le webhook doit répondre 200 « transaction inconnue »
//     (prouve : URL joignable + signature acceptée + aucune écriture).
//   • Avec abonnement_id (EN_ATTENTE, avec transaction FedaPay réelle) : chaîne complète, y compris
//     la relecture chez FedaPay ; l'abonnement est réellement validé s'il est bien « approved ».
//  Corps : { abonnement_id?: string|null }
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function signer(secret: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  { const r2 = await exiger2fa(req, admin(), user.id); if (r2) return r2; }   // Lot 4 : 2FA obligatoire
  const sbUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization")! } }, auth: { persistSession: false, autoRefreshToken: false } });
  const { data: owner } = await sbUser.rpc("is_super_admin", { p_min: "OWNER" });
  if (owner !== true) return erreur(req, 403, "ACCES_REFUSE", "Réservé au propriétaire (OWNER)");

  const b = await lireJson<{ abonnement_id?: string | null }>(req);
  const steps: { step: string; ok: boolean; detail: string }[] = [];
  const secret = Deno.env.get("FEDAPAY_WEBHOOK_SECRET");
  steps.push({ step: "Secret du webhook", ok: !!secret, detail: secret ? "FEDAPAY_WEBHOOK_SECRET défini ✔" : "FEDAPAY_WEBHOOK_SECRET manquant : supabase secrets set …" });
  if (!secret) return json(req, { ok: false, steps });

  let txId = `test_${Date.now()}`, ref: string | null = null;
  if (b?.abonnement_id) {
    const { data: a } = await admin().from("abonnements").select("id, statut, fedapay_transaction_id, merchant_reference").eq("id", b.abonnement_id).maybeSingle();
    if (!a) { steps.push({ step: "Abonnement", ok: false, detail: "Introuvable" }); return json(req, { ok: false, steps }); }
    if (!a.fedapay_transaction_id) { steps.push({ step: "Abonnement", ok: false, detail: "Aucune transaction FedaPay associée" }); return json(req, { ok: false, steps }); }
    txId = a.fedapay_transaction_id; ref = a.merchant_reference;
    steps.push({ step: "Abonnement", ok: true, detail: `${a.merchant_reference} (statut ${a.statut})` });
  }

  const corps = JSON.stringify({ name: "transaction.approved", entity: { id: txId, status: "approved", merchant_reference: ref }, test: true });
  const t = Math.floor(Date.now() / 1000);
  const s = await signer(secret, `${t}.${corps}`);
  steps.push({ step: "Signature HMAC-SHA256", ok: true, detail: `En-tête x-fedapay-signature : t=${t},s=${s.slice(0, 12)}…` });

  let status = 0, msg = "";
  try {
    const r = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/fedapay-webhook`, {
      method: "POST", headers: { "Content-Type": "application/json", "x-fedapay-signature": `t=${t},s=${s}` }, body: corps });
    status = r.status; msg = (await r.json().catch(() => ({})))?.msg ?? "";
  } catch (e) { steps.push({ step: "Appel du webhook", ok: false, detail: (e as Error).message }); return json(req, { ok: false, steps }); }

  steps.push({ step: "Réponse du webhook", ok: status === 200, detail: `HTTP ${status} — ${msg}` });
  const ok = status === 200;
  if (ok && !b?.abonnement_id) steps.push({ step: "Contrôle", ok: true, detail: "Transaction fictive ignorée : signature acceptée, aucune écriture effectuée." });
  await admin().rpc("log_audit", { p_tenant: null, p_action: "WEBHOOK_TESTE", p_entite: "abonnements", p_entite_id: b?.abonnement_id ?? null, p_details: { http: status, par: user.id }, p_acteur: "UTILISATEUR" });
  return json(req, { ok, steps });
});
