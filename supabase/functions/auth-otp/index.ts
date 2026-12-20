// ============================================================================
//  auth-otp  (Lot 4) — double authentification par code à 6 chiffres envoyé par e-mail (tous les comptes)
//  Corps : { action: "sante" | "envoyer" | "verifier", code?, appareil?, appareil_libelle? }
//  • Le code n'est JAMAIS stocké en clair : HMAC-SHA256(OTP_SECRET, user:session:code) via les RPC service-only
//    otp_emettre / otp_verifier (limites : 5 codes / 10 min, N essais, validité configurable).
//  • À la réussite : enregistrement de l'appareil ; e-mail « Nouvel appareil » si c'est un appareil inconnu
//    (hors toute première connexion du compte).
//  • La session validée est liée au session_id du JWT : sessions_2fa → session_2fa_ok() ouvre RLS et RPC.
// ============================================================================
import { corsHeaders, erreur, ipClient, json, lireJson } from "../_shared/cors.ts";
import { admin, sessionIdDe, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { emailConfigure, envoyerEmail, gabaritAuth } from "../_shared/email.ts";

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
async function hmac(cle: string, msg: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(cle), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(msg)));
}
const sha = async (m: string) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(m)));
function code6(): string { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 1_000_000).padStart(6, "0"); }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  const sid = sessionIdDe(req);
  if (!sid) return erreur(req, 400, "SESSION_INTROUVABLE", "Session invalide : reconnectez-vous");
  const secret = Deno.env.get("OTP_SECRET");
  if (!secret || secret.length < 24) return erreur(req, 500, "CONFIG_SERVEUR", "OTP_SECRET (24 caractères minimum) non défini");

  const b = await lireJson<{ action?: string; code?: string; appareil?: string; appareil_libelle?: string }>(req);
  const db = admin();

  if (b?.action === "sante") {                                     // utilisé avant d'activer la 2FA obligatoire
    return json(req, { ok: true, email_configure: emailConfigure(), secret_configure: true });
  }

  if (b?.action === "envoyer") {
    if (!emailConfigure()) return erreur(req, 503, "EMAIL_NON_CONFIGURE", "L'envoi d'e-mails n'est pas configuré sur le serveur");
    if (!user.email) return erreur(req, 400, "EMAIL_ABSENT", "Aucune adresse e-mail sur ce compte");
    const { data: ip_ok } = await db.rpc("rate_limit_hit", { p_cle: `otp:${ipClient(req)}`, p_max: 20, p_fenetre: "1 hour" });
    if (!ip_ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop de demandes, réessayez plus tard");
    const code = code6();
    const { data: r, error } = await db.rpc("otp_emettre", { p_user: user.id, p_session: sid, p_hash: await hmac(secret, `${user.id}:${sid}:${code}`) });
    if (error) return erreur(req, 500, "OTP_ERREUR", "Émission impossible");
    if (!r.ok) return erreur(req, 429, r.erreur, "Trop de codes demandés : patientez quelques minutes");
    const { data: st } = await db.from("saas_settings").select("otp_validite_minutes").eq("id", 1).single();
    const g = gabaritAuth("OTP", { code, minutes: st?.otp_validite_minutes ?? 10 });
    try { await envoyerEmail(user.email, g.sujet, g.html); }
    catch (e) { console.error("OTP e-mail", (e as Error).message); return erreur(req, 502, "ENVOI_ECHOUE", "L'e-mail n'a pas pu être envoyé"); }
    const [l, d = ""] = user.email.split("@");
    return json(req, { ok: true, expire_le: r.expire_le, masque: `${l.slice(0, 2)}***@${d}` });
  }

  if (b?.action === "verifier") {
    const code = String(b.code ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return erreur(req, 400, "CODE_INVALIDE", "Le code comporte 6 chiffres");
    const { data: ip_ok } = await db.rpc("rate_limit_hit", { p_cle: `otpv:${user.id}`, p_max: 30, p_fenetre: "1 hour" });
    if (!ip_ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop de tentatives, réessayez plus tard");
    const { data: r, error } = await db.rpc("otp_verifier", { p_user: user.id, p_session: sid, p_hash: await hmac(secret, `${user.id}:${sid}:${code}`) });
    if (error) return erreur(req, 500, "OTP_ERREUR", "Vérification impossible");
    if (!r.ok) return erreur(req, 401, r.erreur, r.erreur === "CODE_INCORRECT" ? `Code incorrect (${r.restant} essai(s) restant(s))` : r.erreur === "TROP_ESSAIS" ? "Trop d'essais : demandez un nouveau code" : "Code expiré : demandez un nouveau code");

    // Appareil : empreinte = hash(identifiant d'appareil propre au navigateur + user-agent)
    const ua = (req.headers.get("user-agent") ?? "").slice(0, 300), ip = ipClient(req);
    const emp = await sha(`${user.id}|${String(b.appareil ?? "").slice(0, 80)}|${ua}`);
    const { count } = await db.from("appareils_connus").select("*", { count: "exact", head: true }).eq("user_id", user.id);
    const { data: nouveau } = await db.rpc("appareil_enregistrer", { p_user: user.id, p_empreinte: emp, p_libelle: String(b.appareil_libelle || ua).slice(0, 200), p_ip: ip });
    let alerte = false;
    if (nouveau && (count ?? 0) > 0 && user.email && emailConfigure()) {          // pas d'alerte pour la toute première connexion
      const g = gabaritAuth("NOUVEL_APPAREIL", { appareil: String(b.appareil_libelle || ua).slice(0, 120), ip, quand: new Date().toLocaleString("fr-FR", { timeZone: "UTC" }) + " UTC" });
      try { await envoyerEmail(user.email, g.sujet, g.html); alerte = true; } catch (e) { console.error("alerte appareil", (e as Error).message); }
    }
    return json(req, { ok: true, nouvel_appareil: !!nouveau, alerte_envoyee: alerte });
  }
  return erreur(req, 400, "ACTION_INCONNUE", "action : sante | envoyer | verifier");
});
