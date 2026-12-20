// ============================================================================
//  admin-create-school  (fonction AJOUTÉE : voir README « Ajouts signalés »)
//  Le propriétaire (super-admin OWNER) crée une école à la main, sans paiement.
//  Corps : { nom_ecole, pays, ville?, adresse?, telephone, email_contact, devise?, cycles[],
//            statut ('actif'|'essai'), expire_le (ISO), directeur_nom?, directeur_email? }
//  Étapes : 1) vérifier le JWT et le niveau OWNER (côté serveur, via le RPC is_super_admin)
//           2) inviter le directeur par e-mail (service_role) si un e-mail est fourni
//           3) appeler admin_create_school() AVEC le jeton de l'appelant (le RPC revérifie OWNER)
//           4) en cas d'échec : annuler le compte invité (pas d'orphelin).
//  Déploiement : supabase functions deploy admin-create-school
// ============================================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { corsHeaders, erreur, erreurSql, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CYCLES = ["FONDAMENTAL", "LYCEE", "PRO", "UNIV", "PETITE_ENFANCE"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");

  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  { const r2 = await exiger2fa(req, admin(), user.id); if (r2) return r2; }   // Lot 4 : 2FA obligatoire

  // Client « en tant que l'appelant » : auth.uid() = le super-admin dans les RPC
  const sbUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization")! } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: owner } = await sbUser.rpc("is_super_admin", { p_min: "OWNER" });
  if (owner !== true) return erreur(req, 403, "ACCES_REFUSE", "Réservé au propriétaire (OWNER)");

  // deno-lint-ignore no-explicit-any
  const b = await lireJson<any>(req);
  const cycles: string[] = Array.isArray(b?.cycles) ? b.cycles : [];
  if (!b || (b.nom_ecole ?? "").trim().length < 2 || !cycles.length || !cycles.every((c) => CYCLES.includes(c))
      || !["actif", "essai"].includes(b.statut) || isNaN(Date.parse(b.expire_le))) {
    return erreur(req, 400, "REQUETE_INVALIDE", "Nom, cycles, statut initial et échéance valides requis");
  }
  const dirEmail = (b.directeur_email ?? "").trim().toLowerCase();
  if (dirEmail && !EMAIL_RE.test(dirEmail)) return erreur(req, 400, "REQUETE_INVALIDE", "E-mail du directeur invalide");

  const db = admin();
  let dirId: string | null = null;
  if (dirEmail) {
    { const { data: sa } = await db.from("super_admins").select("user_id").eq("email", dirEmail).maybeSingle();
      if (sa) return erreur(req, 409, "EMAIL_DEJA_UTILISE", "Un compte existe déjà avec cette adresse e-mail"); }
    const { data: inv, error: eInv } = await db.auth.admin.inviteUserByEmail(dirEmail, {
      redirectTo: `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/connexion`,
      data: { nom_complet: b.directeur_nom ?? "Directeur" },
    });
    if (eInv || !inv.user) return erreur(req, 400, "INVITATION_IMPOSSIBLE", eInv?.message ?? "Adresse déjà utilisée ?");
    dirId = inv.user.id;
  }

  const { data: id, error } = await sbUser.rpc("admin_create_school", {
    p_nom_ecole: b.nom_ecole, p_pays: b.pays ?? "ML", p_ville: b.ville ?? null, p_adresse: b.adresse ?? null,
    p_telephone: b.telephone ?? null, p_email: b.email_contact ?? dirEmail ?? null, p_devise: b.devise ?? "XOF",
    p_cycles: cycles, p_statut: b.statut, p_expire: new Date(b.expire_le).toISOString(),
    p_directeur_user: dirId, p_nom_directeur: b.directeur_nom ?? null,
  });
  if (error) {
    if (dirId) await db.auth.admin.deleteUser(dirId);       // annule l'invitation : pas de compte orphelin
    return erreurSql(req, error);
  }
  return json(req, { ok: true, id, directeur_invite: !!dirId }, 201);   // pas de mot de passe : le directeur le définit via l'e-mail
});
