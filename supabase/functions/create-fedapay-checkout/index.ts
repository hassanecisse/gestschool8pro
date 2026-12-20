// ============================================================================
//  create-fedapay-checkout
//  Appelée par le navigateur d'un DIRECTEUR / COMPTABLE connecté (JWT requis).
//  Corps : { cycles: ["FONDAMENTAL","LYCEE"], periode: "ANNUEL", code_promo?: "XYZ" }
//  Le montant est calculé en base (calculer_commande) : le client ne l'envoie jamais.
//  Réponse : { url, montant, devise, remise, lignes }
// ============================================================================
import { corsHeaders, erreur, json, lireJson } from "../_shared/cors.ts";
import { admin, exiger2fa, utilisateurDeLaRequete } from "../_shared/clients.ts";
import { creerCheckout, ErreurCommande } from "../_shared/checkout.ts";

const PERIODES = ["MENSUEL", "TRIMESTRIEL", "ANNUEL"];
const CYCLES = ["FONDAMENTAL", "LYCEE", "PRO", "UNIV", "PETITE_ENFANCE"];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");

  // 1) Authentification
  const user = await utilisateurDeLaRequete(req);
  if (!user) return erreur(req, 401, "NON_AUTHENTIFIE", "Connexion requise");
  { const r2 = await exiger2fa(req, admin(), user.id); if (r2) return r2; }   // Lot 4 : 2FA obligatoire

  // 2) Validation des entrées (aucun montant accepté)
  const body = await lireJson<{ cycles?: string[]; periode?: string; code_promo?: string }>(req);
  if (!body || !Array.isArray(body.cycles) || body.cycles.length === 0 || body.cycles.length > 4
      || !body.cycles.every((c) => CYCLES.includes(c)) || !PERIODES.includes(String(body.periode))) {
    return erreur(req, 400, "REQUETE_INVALIDE", "Cycles ou période invalides");
  }
  const promo = body.code_promo ? String(body.code_promo).trim().slice(0, 30) : null;

  const db = admin();

  // 3) Autorisation : profil actif, rôle DIRECTEUR ou COMPTABLE
  const { data: profil } = await db.from("profiles").select("tenant_id, role, est_actif").eq("id", user.id).maybeSingle();
  if (!profil || !profil.est_actif || !["DIRECTEUR", "COMPTABLE"].includes(profil.role)) {
    return erreur(req, 403, "ACCES_REFUSE", "Seul le directeur ou le comptable peut payer l'abonnement");
  }

  // 4) Anti-flood : 10 créations de transaction par heure et par utilisateur
  const { data: ok } = await db.rpc("rate_limit_hit", { p_cle: `checkout:${user.id}`, p_max: 10, p_fenetre: "1 hour" });
  if (!ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop de tentatives, réessayez plus tard");

  try {
    const r = await creerCheckout(db, {
      tenantId: profil.tenant_id, userId: user.id, cycles: body.cycles,
      periode: body.periode as "MENSUEL" | "TRIMESTRIEL" | "ANNUEL", promo,
    });
    await db.rpc("log_audit", { p_tenant: profil.tenant_id, p_action: "CHECKOUT_CREE", p_entite: "abonnements",
      p_entite_id: r.abonnement_id, p_details: { montant: r.montant, cycles: body.cycles, periode: body.periode, par: user.id },
      p_acteur: "UTILISATEUR" });
    return json(req, { url: r.url, montant: r.montant, devise: r.devise, remise: r.remise, lignes: r.lignes });
  } catch (e) {
    if (e instanceof ErreurCommande) return erreur(req, e.http, e.code, e.message);
    console.error(e);
    return erreur(req, 500, "ERREUR_SERVEUR", "Une erreur interne est survenue.");
  }
});
