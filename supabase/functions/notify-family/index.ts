// ============================================================================
//  notify-family (Lot 9) — e-mails d'une école vers les familles :
//   • réponse à une demande du portail (module « portail »)
//   • relances d'impayés en lot (module « finances »)
//  Appel : navigateur du personnel (JWT) → { module: "portail"|"finances", messages: [{ to, sujet, corps }] }
//  Garde-fous : droit « modifier » sur le module, 100 messages par appel, 300 par jour et par école,
//  adresses validées, texte échappé. Identifiants Gmail dans les Secrets Supabase uniquement.
// ============================================================================
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { envoyerSafe } from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const emailOk = (e: string) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(e);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  // deno-lint-ignore no-explicit-any
  const b = await lireJson<any>(req);
  if (!b || !["portail", "finances"].includes(b.module) || !Array.isArray(b.messages) || !b.messages.length || b.messages.length > 100) return erreur(req, 400, "REQUETE_INVALIDE", "module et 1 à 100 messages requis");

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } }, auth: { persistSession: false } });
  const { data: autorise } = await sb.rpc("peut", { p_module: b.module, p_action: "update" });
  if (autorise !== true) return erreur(req, 403, "ACCES_REFUSE", "Votre rôle ne permet pas cet envoi");
  const { data: tid } = await sb.rpc("current_tenant_id");
  if (!tid) return erreur(req, 403, "ACCES_REFUSE", "Aucune école");

  const db = admin();
  const { data: t } = await db.from("tenants").select("nom_ecole, statut").eq("id", tid).maybeSingle();
  if (!t || !["actif", "essai"].includes(t.statut)) return erreur(req, 403, "ABONNEMENT_INACTIF", "École inactive");
  const { count } = await db.from("portail_essais").select("*", { count: "exact", head: true }).eq("tenant_id", tid).eq("cle", "mail").gte("at", new Date(Date.now() - 864e5).toISOString());
  if ((count ?? 0) + b.messages.length > 300) return erreur(req, 429, "TROP_DE_MESSAGES", "Limite de 300 e-mails par jour atteinte");

  let envoyes = 0, ignores = 0;
  for (const m of b.messages) {
    const to = String(m?.to ?? "").trim(), sujet = String(m?.sujet ?? "").trim().slice(0, 140), corps = String(m?.corps ?? "").trim().slice(0, 2000);
    if (!emailOk(to) || !sujet || !corps) { ignores++; continue; }
    const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#1c1c1c"><h2 style="color:#8a6d00">${esc(t.nom_ecole)}</h2><p style="white-space:pre-line;line-height:1.6">${esc(corps)}</p><hr style="border:0;border-top:1px solid #ddd"><p style="font-size:12px;color:#777">Message envoyé par ${esc(t.nom_ecole)} via GestSchool Pro. Pour répondre, contactez directement l'école.</p></div>`;
    if (await envoyerSafe(to, `${t.nom_ecole} — ${sujet}`, html)) { envoyes++; await db.from("portail_essais").insert({ tenant_id: tid, cle: "mail" }); } else ignores++;
  }
  return json(req, { ok: true, envoyes, ignores });
});
