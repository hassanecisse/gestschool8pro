// ============================================================================
//  register-school  (fonction AJOUTÉE : voir README « Ajouts signalés »)
//  Point d'entrée UNIQUE de l'inscription d'une école, appelé par le formulaire public.
//  Déploiement : supabase functions deploy register-school --no-verify-jwt
//
//  Pourquoi une Edge Function : register_new_school() n'est exécutable que par la clé
//  service_role ; le navigateur ne peut donc jamais contourner l'anti-abus de l'essai.
//
//  Étapes : validation → anti-bot (honeypot + Turnstile optionnel) → limite d'IP →
//           création du compte Auth (e-mail de confirmation) → register_new_school() →
//           si paiement requis : transaction FedaPay → réponse.
//  Variables : APP_URL, ALLOWED_ORIGINS, TURNSTILE_SECRET (optionnel), + clés Supabase/FedaPay.
// ============================================================================
import { adressesProprietaires, notifierEvt } from "../_shared/email.ts";
import { corsHeaders, erreur, erreurSql, ipClient, json, lireJson } from "../_shared/cors.ts";
import { admin, anon } from "../_shared/clients.ts";
import { creerCheckout, ErreurCommande } from "../_shared/checkout.ts";

interface Corps {
  nom_ecole: string; pays: string; ville?: string; adresse?: string; telephone: string; email_contact: string;
  devise: string; langue?: string; fuseau?: string; echelle_max?: number; echelle_passage?: number; echelle_type?: string; type_periode?: string;   // v2-v3 : échelle de notation, périodes
  nom_complet: string; email: string; mot_de_passe: string;
  cycles: string[]; mode: "ESSAI" | "PAYANT"; periode: "MENSUEL" | "TRIMESTRIEL" | "ANNUEL"; code_promo?: string;
  accepte_cgu: boolean; site_web?: string; turnstile_token?: string;     // site_web = piège à robots (honeypot)
}

const CYCLES = ["FONDAMENTAL", "LYCEE", "PRO", "UNIV", "PETITE_ENFANCE"];
const PERIODES = ["MENSUEL", "TRIMESTRIEL", "ANNUEL"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function motDePasseFaible(p: string): string | null {
  if (p.length < 10) return "10 caractères minimum";
  if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) return "Mélangez majuscules, minuscules et chiffres";
  return null;
}

async function turnstileOk(token: string | undefined, ip: string): Promise<boolean> {
  const secret = Deno.env.get("TURNSTILE_SECRET");
  if (!secret) return true;                         // protection facultative
  if (!token) return false;
  const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST", body: new URLSearchParams({ secret, response: token, remoteip: ip }),
  });
  return !!(await r.json()).success;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");

  const b = await lireJson<Corps>(req);
  if (!b) return erreur(req, 400, "REQUETE_INVALIDE", "Corps JSON invalide");

  // Robots : le champ caché doit rester vide ; on feint le succès pour ne rien apprendre au robot
  if (b.site_web) return json(req, { ok: true });

  // ----- Validation côté serveur (jamais confiance au formulaire) -----
  const str = (v: unknown, min: number, max: number) => typeof v === "string" && v.trim().length >= min && v.trim().length <= max;
  if (!str(b.nom_ecole, 2, 150)) return erreur(req, 400, "NOM_ECOLE_INVALIDE", "Nom de l'école requis");
  if (!str(b.nom_complet, 2, 120)) return erreur(req, 400, "NOM_DIRECTEUR_INVALIDE", "Nom du directeur requis");
  if (!str(b.pays, 2, 2)) return erreur(req, 400, "PAYS_INVALIDE", "Pays requis");
  if (!str(b.devise, 3, 3)) return erreur(req, 400, "DEVISE_INVALIDE", "Devise requise");
  if (!str(b.telephone, 8, 20)) return erreur(req, 400, "TELEPHONE_INVALIDE", "Téléphone requis (format international)");
  if (!EMAIL_RE.test(b.email_contact ?? "") || !EMAIL_RE.test(b.email ?? "")) return erreur(req, 400, "EMAIL_INVALIDE", "Adresse e-mail invalide");
  if (!Array.isArray(b.cycles) || b.cycles.length === 0 || !b.cycles.every((c) => CYCLES.includes(c))) return erreur(req, 400, "AUCUN_CYCLE", "Choisissez au moins un cycle");
  if (!["ESSAI", "PAYANT"].includes(b.mode)) return erreur(req, 400, "MODE_INVALIDE", "Mode invalide");
  if (!PERIODES.includes(b.periode)) return erreur(req, 400, "PERIODE_INVALIDE", "Durée d'abonnement invalide");
  if (b.accepte_cgu !== true) return erreur(req, 400, "CGU_REQUISES", "Vous devez accepter les conditions d'utilisation");
  const faible = motDePasseFaible(String(b.mot_de_passe ?? ""));
  if (faible) return erreur(req, 400, "MOT_DE_PASSE_FAIBLE", faible);

  const ip = ipClient(req);
  if (!(await turnstileOk(b.turnstile_token, ip))) return erreur(req, 400, "ANTI_BOT", "Vérification anti-robot échouée");

  const db = admin();
  const { data: ok } = await db.rpc("rate_limit_hit", { p_cle: `signup:${ip}`, p_max: 5, p_fenetre: "1 hour" });
  if (!ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop d'inscriptions depuis cette adresse, réessayez plus tard");

  // Les adresses de l'administration de la plateforme ne peuvent pas devenir comptes d'école
  { const { data: sa } = await db.from("super_admins").select("user_id").eq("email", b.email.trim().toLowerCase()).maybeSingle();
    if (sa) return erreur(req, 409, "EMAIL_DEJA_UTILISE", "Un compte existe déjà avec cette adresse e-mail"); }

  // ----- 1) Compte d'authentification (envoie l'e-mail de confirmation si activé dans Supabase) -----
  const redirection = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/connexion`;
  const { data: su, error: eSu } = await anon().auth.signUp({
    email: b.email.trim().toLowerCase(), password: b.mot_de_passe,
    options: { emailRedirectTo: redirection, data: { nom_complet: b.nom_complet.trim() } },
  });
  if (eSu || !su.user) return erreur(req, 400, "COMPTE_NON_CREE", eSu?.message ?? "Création du compte impossible");
  // Supabase renvoie un faux utilisateur sans identité quand l'e-mail existe déjà
  if (!su.user.identities || su.user.identities.length === 0) return erreur(req, 409, "EMAIL_DEJA_UTILISE", "Un compte existe déjà avec cette adresse e-mail");
  const userId = su.user.id;

  // ----- 2) École : essai gratuit (anti-abus) ou commande payante -----
  const { data: res, error: eReg } = await db.rpc("register_new_school", {
    p_user_id: userId, p_nom_ecole: b.nom_ecole, p_pays: b.pays, p_ville: b.ville ?? null, p_adresse: b.adresse ?? null,
    p_telephone: b.telephone, p_email_contact: (b as { email_contact?: string }).email_contact, p_devise: b.devise, p_nom_complet: b.nom_complet,
    p_cycles: b.cycles, p_mode: b.mode, p_langue: b.langue ?? "fr", p_fuseau: b.fuseau ?? null,
  });
  if (eReg) {
    await db.auth.admin.deleteUser(userId);                // annulation : pas de compte orphelin
    return erreurSql(req, eReg);
  }

  // v2 : échelle de notation choisie à l'inscription (validée ; valeurs par défaut 20 / 10 sinon)
  const emax = Number(b.echelle_max), epas = Number(b.echelle_passage);
  if (Number.isFinite(emax) && emax > 0 && emax <= 1000 && Number.isFinite(epas) && epas >= 0 && epas <= emax) {
    await db.from("tenants").update({ echelle_note_max: emax, echelle_note_passage: epas }).eq("id", res.tenant_id);
  }
  // v3 : type d'échelle (nombre / lettres) et type de période (trimestres / semestres)
  const eType = b.echelle_type === "LETTRES" ? "LETTRES" : "NOMBRE", tPer = b.type_periode === "SEMESTRE" ? "SEMESTRE" : "TRIMESTRE";
  await db.from("tenants").update({ echelle_type: eType, type_periode: tPer }).eq("id", res.tenant_id);

  const sortie: Record<string, unknown> = {
    ok: true, tenant_id: res.tenant_id, statut: res.statut, essai_fin: res.essai_fin,
    paiement_requis: res.paiement_requis, motif_refus_essai: res.motif_refus_essai,
    confirmation_email_requise: true,
  };

  // ----- 2 bis) E-mails : Super-Admin (nouvelle école) + bienvenue à l'école (au mieux, sans bloquer l'inscription) -----
  try {
    const cyc = (b.cycles ?? []).join(" + "), bareme = eType === "LETTRES" ? "Lettres A–F" : `sur ${Number.isFinite(emax) && emax > 0 ? emax : 20}`;
    const evt = { ecole: b.nom_ecole, pays: b.pays, ville: b.ville, responsable: b.nom_complet, email: b.email, email_contact: (b as { email_contact?: string }).email_contact, telephone: b.telephone, cycles: cyc, devise: b.devise, bareme, periodes: tPer === "SEMESTRE" ? "Semestres" : "Trimestres", mode: b.mode === "PAYANT" ? "Paiement immédiat" : "Essai gratuit", essai_fin: (res as { essai_fin?: string }).essai_fin };
    await notifierEvt(db, "INSCRIPTION_ADMIN", evt, await adressesProprietaires(db));
    const dirMail = String(b.email ?? "").trim().toLowerCase(), ecoleMail = String((b as { email_contact?: string }).email_contact ?? "").trim().toLowerCase();
    await notifierEvt(db, "BIENVENUE_ECOLE", evt, [...new Set([dirMail, ecoleMail].filter(Boolean))]);
  } catch (e) { console.error("Notifications d'inscription :", (e as Error).message); }

  // ----- 3) Paiement immédiat si nécessaire -----
  if (res.paiement_requis) {
    try {
      const c = await creerCheckout(db, { tenantId: res.tenant_id, userId, cycles: b.cycles, periode: b.periode, promo: b.code_promo ?? null });
      sortie.paiement_url = c.url; sortie.montant = c.montant; sortie.devise_facturation = c.devise;
    } catch (e) {
      // L'école existe : l'utilisateur pourra relancer le paiement après connexion (page de renouvellement)
      sortie.paiement_erreur = e instanceof ErreurCommande ? { code: e.code, message: e.message } : { code: "ERREUR_SERVEUR", message: "Paiement indisponible" };
    }
  }
  return json(req, sortie, 201);
});
