// ============================================================================
//  school-fedapay-config (Lot 9 bis) — le DIRECTEUR enregistre la clé FedaPay de SON école.
//  Corps : { action: "etat" } | { action: "enregistrer", cle, env, actif } | { action: "desactiver" }
//  La clé est chiffrée (AES-GCM, secret PAY_KEY_SECRET) et n'est jamais renvoyée au navigateur.
// ============================================================================
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { chiffrer } from "../_shared/chiffrement.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  const db = admin();
  { const r2 = await exiger2fa(req, db, user.id); if (r2) return r2; }
  const { data: p } = await db.from("profiles").select("tenant_id, role, est_actif").eq("id", user.id).maybeSingle();
  if (!p || !p.est_actif || p.role !== "DIRECTEUR") return erreur(req, 403, "ACCES_REFUSE", "Réservé au Directeur de l'école");
  // deno-lint-ignore no-explicit-any
  const b = await lireJson<any>(req) ?? {};
  const base = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
  const webhook = `${base}/functions/v1/portal-pay-webhook?t=${p.tenant_id}`;

  if (b.action === "etat") {
    const { data } = await db.from("tenant_fedapay").select("actif, env").eq("tenant_id", p.tenant_id).maybeSingle();
    return json(req, { actif: !!data?.actif, env: data?.env ?? "sandbox", cle_definie: !!data, webhook });
  }
  if (b.action === "desactiver") {
    await db.from("tenant_fedapay").update({ actif: false, maj_le: new Date().toISOString() }).eq("tenant_id", p.tenant_id);
    return json(req, { actif: false, webhook });
  }
  if (b.action === "enregistrer") {
    const env = b.env === "live" ? "live" : "sandbox", cle = String(b.cle ?? "").trim();
    const { data: ex } = await db.from("tenant_fedapay").select("tenant_id").eq("tenant_id", p.tenant_id).maybeSingle();
    if (cle) {
      if (!/^sk_(live|sandbox)_[A-Za-z0-9_-]{10,200}$/.test(cle)) return erreur(req, 400, "CLE_INVALIDE", "Clé secrète FedaPay invalide (format sk_live_… ou sk_sandbox_…)");
      if (!cle.startsWith(`sk_${env}_`)) return erreur(req, 400, "CLE_INCOHERENTE", "La clé ne correspond pas à l'environnement choisi");
      let chiffree: string;
      try { chiffree = await chiffrer(cle); } catch (e) { console.error(e); return erreur(req, 500, "CONFIG_SERVEUR", "Secret PAY_KEY_SECRET non configuré côté plateforme"); }
      const { error } = await db.from("tenant_fedapay").upsert({ tenant_id: p.tenant_id, cle_chiffree: chiffree, env, actif: !!b.actif, maj_le: new Date().toISOString() });
      if (error) return erreur(req, 500, "ERREUR_SERVEUR", "Enregistrement impossible");
    } else if (ex) {
      await db.from("tenant_fedapay").update({ env, actif: !!b.actif, maj_le: new Date().toISOString() }).eq("tenant_id", p.tenant_id);
    } else return erreur(req, 400, "CLE_REQUISE", "Saisissez la clé secrète FedaPay de l'école");
    await db.rpc("log_audit", { p_tenant: p.tenant_id, p_action: "PAIEMENT_EN_LIGNE_CONFIG", p_entite: "tenant_fedapay", p_entite_id: p.tenant_id, p_details: { env, actif: !!b.actif, par: user.id }, p_acteur: "UTILISATEUR" });
    return json(req, { actif: !!b.actif, env, cle_definie: true, webhook });
  }
  return erreur(req, 400, "REQUETE_INVALIDE", "Action inconnue");
});
