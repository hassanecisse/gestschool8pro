// ============================================================================
//  send-email  (Lot 4) — envoi d'e-mails transactionnels (Gmail SMTP ou Resend)
//  Usage INTERNE uniquement : l'appel doit porter la clé service_role en « Authorization: Bearer ».
//  Corps : { a, modele: "OTP"|"NOUVEL_APPAREIL", donnees } ou { a, sujet, html }.
//  Les secrets (GMAIL_USER, GMAIL_APP_PASSWORD) restent côté serveur : jamais exposés au navigateur.
// ============================================================================
import { corsHeaders, egalConstant, erreur, json, lireJson } from "../_shared/cors.ts";
import { emailConfigure, envoyerEmail, gabaritAuth } from "../_shared/email.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const jeton = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jeton || !egalConstant(jeton, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "")) return erreur(req, 401, "NON_AUTORISE", "Appel interne uniquement");
  if (!emailConfigure()) return erreur(req, 503, "EMAIL_NON_CONFIGURE", "Renseignez GMAIL_USER et GMAIL_APP_PASSWORD (ou RESEND_API_KEY)");

  const b = await lireJson<{ a?: string; modele?: "OTP" | "NOUVEL_APPAREIL"; donnees?: Record<string, unknown>; sujet?: string; html?: string }>(req);
  if (!b || !EMAIL_RE.test(b.a ?? "")) return erreur(req, 400, "REQUETE_INVALIDE", "Destinataire invalide");
  let sujet = b.sujet, html = b.html;
  if (b.modele) { const g = gabaritAuth(b.modele, (b.donnees ?? {}) as never); sujet = g.sujet; html = g.html; }
  if (!sujet || !html) return erreur(req, 400, "REQUETE_INVALIDE", "Modèle ou sujet+html requis");
  try { await envoyerEmail(b.a!, sujet, html); } catch (e) { return erreur(req, 502, "ENVOI_ECHOUE", String((e as Error).message).slice(0, 200)); }
  return json(req, { ok: true });
});
