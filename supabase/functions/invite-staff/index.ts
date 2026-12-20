// ============================================================================
//  invite-staff  (fonction AJOUTÉE : voir README « Ajouts signalés »)
//  Le DIRECTEUR invite un membre du personnel (COMPTABLE, CENSEUR, ENSEIGNANT…).
//  Corps : { email, nom_complet, role_id (rôle sur mesure) | role (modèle), telephone? }  — comptes ILLIMITÉS (v2)
//  Contrôles : JWT valide, rôle DIRECTEUR, école « essai » ou « actif », quota de comptes
//  (appliqué par le trigger SQL trg_profiles_limites), e-mail d'invitation Supabase.
// ============================================================================
import { envoyerSafe, gabaritEvt, emailConfigure } from "../_shared/email.ts";
import { corsHeaders, erreur, erreurSql, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";

const ROLES = ["DIRECTEUR", "COMPTABLE", "CENSEUR", "ENSEIGNANT"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");

  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  { const r2 = await exiger2fa(req, admin(), user.id); if (r2) return r2; }   // Lot 4 : 2FA obligatoire

  const b = await lireJson<{ email?: string; nom_complet?: string; role?: string; role_id?: string; telephone?: string }>(req);
  // v2 : rôle sur mesure (role_id) ; l'ancien champ « role » reste accepté (rôles modèles)
  if (!b || !EMAIL_RE.test(b.email ?? "") || (!b.role_id && !ROLES.includes(String(b.role))) || (b.nom_complet ?? "").trim().length < 2) {
    return erreur(req, 400, "REQUETE_INVALIDE", "E-mail, nom complet et rôle valides requis");
  }

  const db = admin();
  const { data: moi } = await db.from("profiles").select("tenant_id, role, est_actif").eq("id", user.id).maybeSingle();
  if (!moi || !moi.est_actif || moi.role !== "DIRECTEUR") return erreur(req, 403, "ACCES_REFUSE", "Réservé au directeur");

  const { data: ecole } = await db.from("tenants").select("statut, essai_fin").eq("id", moi.tenant_id).single();
  if (!ecole || !["essai", "actif"].includes(ecole.statut) || (ecole.statut === "essai" && new Date(ecole.essai_fin) <= new Date())) {
    return erreur(req, 403, "ABONNEMENT_INACTIF", "Abonnement inactif : renouvelez pour inviter du personnel");
  }

  if (b.role_id) {
    const { data: r } = await db.from("roles_ecole").select("id").eq("id", b.role_id).eq("tenant_id", moi.tenant_id).maybeSingle();
    if (!r) return erreur(req, 400, "ROLE_INTROUVABLE", "Ce rôle n'existe pas dans votre école");
  }

  const { data: ok } = await db.rpc("rate_limit_hit", { p_cle: `invite:${user.id}`, p_max: 30, p_fenetre: "1 hour" });
  if (!ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop d'invitations, réessayez plus tard");

  const email = b.email!.trim().toLowerCase();
  // Les adresses de l'administration de la plateforme ne peuvent pas devenir comptes d'école
  { const { data: sa } = await db.from("super_admins").select("user_id").eq("email", email).maybeSingle();
    if (sa) return erreur(req, 409, "EMAIL_DEJA_UTILISE", "Un compte existe déjà avec cette adresse e-mail"); }
  // v3 : e-mail d'invitation envoyé par NOS gabarits via Gmail SMTP (lien généré par Supabase Auth) ; à défaut, e-mail Supabase standard.
  const redir = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/connexion`;
  let inv: { user: { id: string } | null } = { user: null }, lienInv: string | null = null, eInv: { message: string } | null = null;
  if (emailConfigure()) {
    const r = await db.auth.admin.generateLink({ type: "invite", email, options: { redirectTo: redir, data: { nom_complet: b.nom_complet!.trim() } } });
    eInv = r.error; inv = { user: r.data?.user ?? null }; lienInv = r.data?.properties?.action_link ?? null;
  } else {
    const r = await db.auth.admin.inviteUserByEmail(email, { redirectTo: redir, data: { nom_complet: b.nom_complet!.trim() } });
    eInv = r.error; inv = { user: r.data?.user ?? null };
  }
  if (eInv || !inv.user) return erreur(req, 400, "INVITATION_IMPOSSIBLE", eInv?.message ?? "Invitation impossible (adresse déjà utilisée ?)");

  const { error: eProf } = await db.from("profiles").insert({
    id: inv.user.id, tenant_id: moi.tenant_id, nom_complet: b.nom_complet!.trim(),
    telephone: b.telephone ?? null, role: b.role_id ? "ENSEIGNANT" : b.role, role_id: b.role_id ?? null, est_actif: true,
  });
  if (eProf) {
    await db.auth.admin.deleteUser(inv.user.id);          // quota atteint, etc. : on annule l'invitation
    return erreurSql(req, eProf);
  }
  await db.rpc("log_audit", { p_tenant: moi.tenant_id, p_action: "MEMBRE_INVITE", p_entite: "profiles", p_entite_id: inv.user.id,
    p_details: { email, role: b.role ?? null, role_id: b.role_id ?? null, par: user.id }, p_acteur: "UTILISATEUR" });
  let mailEnvoye = false;
  if (lienInv) {
    const { data: t } = await db.from("tenants").select("nom_ecole").eq("id", moi.tenant_id).maybeSingle();
    const { data: me } = await db.from("profiles").select("nom_complet").eq("id", user.id).maybeSingle();
    const g = gabaritEvt("INVITATION", { nom: b.nom_complet!.trim(), ecole: t?.nom_ecole, invitant: me?.nom_complet ?? "Votre directeur", role: b.role ?? "Personnalisé", lien: lienInv });
    if (g) mailEnvoye = await envoyerSafe(email, g.sujet, g.html);
  }
  return json(req, { ok: true, user_id: inv.user.id, email_envoye: mailEnvoye }, 201);
});
