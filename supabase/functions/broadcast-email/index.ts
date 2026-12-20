// ============================================================================
//  broadcast-email (Lot 7) — diffusion d'un e-mail d'information / de mise à jour à toutes les écoles clientes, en un clic.
//  Réservé au propriétaire (OWNER) avec 2FA. Corps : { sujet, message, cible: "ACTIVES"|"TOUTES"|"ESSAI", test?: true }
//  « test » : envoi uniquement au propriétaire (aperçu réel). Envois séquentiels, journalisés dans « diffusions ».
// ============================================================================
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { adressesProprietaires, emailConfigure, envoyerEmail, gabaritEvt } from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  { const r2 = await exiger2fa(req, admin(), user.id); if (r2) return r2; }
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } }, auth: { persistSession: false } });
  const { data: owner } = await sb.rpc("is_super_admin", { p_min: "OWNER" });
  if (owner !== true) return erreur(req, 403, "ACCES_REFUSE", "Réservé au propriétaire (OWNER)");
  if (!emailConfigure()) return erreur(req, 503, "EMAIL_NON_CONFIGURE", "Renseignez GMAIL_USER et GMAIL_APP_PASSWORD dans les Secrets Supabase");

  const b = await lireJson<{ sujet?: string; message?: string; cible?: string; test?: boolean }>(req);
  const sujet = (b?.sujet ?? "").trim(), message = (b?.message ?? "").trim();
  if (sujet.length < 3 || sujet.length > 150 || message.length < 5 || message.length > 5000) return erreur(req, 400, "REQUETE_INVALIDE", "Sujet (3–150) et message (5–5000 caractères) requis");
  const cible = ["ACTIVES", "TOUTES", "ESSAI"].includes(b?.cible ?? "") ? b!.cible! : "ACTIVES";
  const db = admin(), g = gabaritEvt("DIFFUSION", { sujet, message })!;

  let dest: string[];
  if (b?.test) dest = await adressesProprietaires(db);
  else {
    let q = db.from("tenants").select("email_contact, statut");
    if (cible === "ACTIVES") q = q.eq("statut", "actif"); else if (cible === "ESSAI") q = q.eq("statut", "essai");
    const { data } = await q.limit(5000);
    // deno-lint-ignore no-explicit-any
    dest = [...new Set((data ?? []).filter((t: any) => t.statut !== "archive" && EMAIL_RE.test(t.email_contact ?? "")).map((t: any) => String(t.email_contact).toLowerCase()))] as string[];
  }
  let envoyes = 0, echecs = 0;
  for (const a of dest) { try { await envoyerEmail(a, g.sujet, g.html); envoyes++; } catch (e) { echecs++; console.error("Diffusion :", a, (e as Error).message); } }
  if (!b?.test) await db.from("diffusions").insert({ sujet, message, cible, nb_destinataires: dest.length, nb_envoyes: envoyes, nb_echecs: echecs, par: user.email ?? null });
  return json(req, { ok: true, test: !!b?.test, destinataires: dest.length, envoyes, echecs });
});
