// ============================================================================
//  portal-pay (Lot 9 bis) — PUBLIC : une famille paie les frais scolaires depuis le portail.
//  Corps : { tenant, matricule, tel, montant }  →  { url }  (page de paiement FedaPay de l'ÉCOLE)
//  Identification par matricule + téléphone (mêmes protections anti force brute que le portail).
//  Le paiement n'est considéré comme réussi qu'après relecture chez FedaPay par le webhook.
// ============================================================================
import { corsHeaders, erreur, json, lireJson, ipClient } from "../_shared/cors.ts";
import { admin } from "../_shared/clients.ts";
import { dechiffrer } from "../_shared/chiffrement.ts";
import { creerTransaction } from "../_shared/fedapay.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  // deno-lint-ignore no-explicit-any
  const b = await lireJson<any>(req);
  const tid = String(b?.tenant ?? ""), mat = String(b?.matricule ?? "").slice(0, 60), tel = String(b?.tel ?? "").slice(0, 30), montant = Math.round(Number(b?.montant));
  if (!/^[0-9a-f-]{36}$/i.test(tid) || !mat || !tel || !Number.isFinite(montant)) return erreur(req, 400, "REQUETE_INVALIDE", "Données invalides");
  const db = admin();
  const { data: ok } = await db.rpc("rate_limit_hit", { p_cle: `portal-pay:${ipClient(req)}`, p_max: 20, p_fenetre: "1 hour" });
  if (!ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop de tentatives, réessayez plus tard");

  const { data: r, error } = await db.rpc("portail_preparer_paiement", { p_tenant: tid, p_matricule: mat, p_tel: tel, p_montant: montant });
  if (error) return erreur(req, 429, "TROP_ESSAIS", "Trop de tentatives. Réessayez plus tard.");
  if (r?.erreur) return erreur(req, 400, r.erreur, r.erreur === "IDENTIFIANTS_INVALIDES" ? "Matricule ou téléphone incorrect" : r.erreur === "MONTANT_INVALIDE" ? "Montant invalide" : "Paiement en ligne indisponible pour cette école");

  const { data: cfgRow } = await db.from("tenant_fedapay").select("cle_chiffree, env").eq("tenant_id", tid).maybeSingle();
  if (!cfgRow) return erreur(req, 400, "PAIEMENT_EN_LIGNE_INACTIF", "Paiement en ligne indisponible");
  try {
    const cle = await dechiffrer(cfgRow.cle_chiffree);
    const app = (Deno.env.get("APP_URL") ?? "").replace(/\/$/, "");
    const { data: t } = await db.from("tenants").select("nom_ecole, email_contact").eq("id", tid).maybeSingle();
    const [prenom, ...reste] = String(r.eleve).split(" ");
    const tx = await creerTransaction({
      montant: r.montant, devise: r.devise, description: `Frais scolaires — ${r.eleve} — ${t?.nom_ecole ?? ""}`.slice(0, 200),
      callbackUrl: `${app}/#/portail/${tid}?paiement=retour`, reference: r.id,
      client: { prenom: prenom || "Parent", nom: reste.join(" ") || "Famille", email: t?.email_contact || "noreply@example.com" },
      metadata: { type: "portail", tenant: tid, paiement: r.id },
    }, { cle, env: cfgRow.env });
    await db.from("paiements_portail").update({ fedapay_id: tx.id }).eq("id", r.id);
    return json(req, { url: tx.url, id: r.id });
  } catch (e) {
    console.error("portal-pay", e);
    await db.from("paiements_portail").update({ statut: "ECHEC" }).eq("id", r.id);
    return erreur(req, 502, "PASSERELLE_INDISPONIBLE", "La passerelle de paiement est momentanément indisponible.");
  }
});
