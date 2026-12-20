// ============================================================================
//  notify-event (Lot 7) — e-mails déclenchés par une action du Super-Admin :
//  PROLONGATION, REACTIVATION, SUSPENSION (manuelle), PAIEMENT_MANUEL.
//  Appel : navigateur du Super-Admin (JWT) → { type, tenant_id, cycle?, fin?, montant?, reference?, periode?, cycles? }
//  Les identifiants Gmail restent dans les Secrets Supabase : jamais exposés au navigateur.
// ============================================================================
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { adressesProprietaires, envoyerSafe, gabarit, notifierEvt } from "../_shared/email.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: req.headers.get("Authorization")! } }, auth: { persistSession: false } });
  const { data: sa } = await sb.rpc("is_super_admin", { p_min: "SUPPORT" });
  if (sa !== true) return erreur(req, 403, "ACCES_REFUSE", "Réservé à l'administration");

  // deno-lint-ignore no-explicit-any
  const b = await lireJson<any>(req);
  if (!b || !["PROLONGATION", "REACTIVATION", "SUSPENSION", "PAIEMENT_MANUEL"].includes(b.type) || !b.tenant_id) return erreur(req, 400, "REQUETE_INVALIDE", "type et tenant_id requis");
  const db = admin();
  const { data: t } = await db.from("tenants").select("nom_ecole, email_contact").eq("id", b.tenant_id).maybeSingle();
  if (!t) return erreur(req, 404, "ECOLE_INTROUVABLE", "École introuvable");
  const dest = [t.email_contact].filter(Boolean) as string[];
  const evt = { ecole: t.nom_ecole, cycle: b.cycle, cycles: b.cycles, fin: b.fin, montant: b.montant, devise: b.devise ?? "XOF", reference: b.reference, periode: b.periode };
  let ok = false;
  if (b.type === "PROLONGATION") ok = await notifierEvt(db, "PROLONGATION", evt, dest);
  else if (b.type === "REACTIVATION") ok = await notifierEvt(db, "REACTIVATION", evt, dest);
  else if (b.type === "SUSPENSION") { const g = gabarit("SUSPENSION", t.nom_ecole, null, null, null); ok = !!g && await envoyerSafe(dest, g.sujet, g.html); }
  else { ok = await notifierEvt(db, "PAIEMENT_CLIENT", evt, dest); await notifierEvt(db, "PAIEMENT_ADMIN", evt, await adressesProprietaires(db)); }
  return json(req, { ok: true, envoye: ok });
});
