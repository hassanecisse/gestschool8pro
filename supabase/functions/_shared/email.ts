// ============================================================================
//  Envoi d'e-mails transactionnels via Resend (optionnel)
//  Variables : RESEND_API_KEY, MAIL_FROM  (ex. "GestSchool Pro <no-reply@monsaas.com>")
//  Sans RESEND_API_KEY, les notifications restent seulement journalisées.
// ============================================================================
import { SMTPClient } from "https://deno.land/x/denomailer@1.6.0/mod.ts";

// Fournisseurs (ordre de priorité) :
//   1) Gmail SMTP  : GMAIL_USER (adresse Gmail) + GMAIL_APP_PASSWORD (mot de passe d'application Google, 16 caractères)
//   2) Resend      : RESEND_API_KEY
// MAIL_FROM : ex. "GestSchool Pro <votre.adresse@gmail.com>" (avec Gmail, l'expéditeur réel reste GMAIL_USER).
export const emailConfigure = () => !!(Deno.env.get("GMAIL_USER") && Deno.env.get("GMAIL_APP_PASSWORD")) || !!Deno.env.get("RESEND_API_KEY");

export async function envoyerEmail(a: string, sujet: string, html: string): Promise<void> {
  const gUser = Deno.env.get("GMAIL_USER"), gPass = Deno.env.get("GMAIL_APP_PASSWORD");
  if (gUser && gPass) {
    const client = new SMTPClient({ connection: { hostname: "smtp.gmail.com", port: 465, tls: true, auth: { username: gUser, password: gPass.replace(/\s+/g, "") } } });
    try {
      await client.send({ from: Deno.env.get("MAIL_FROM") ?? `GestSchool Pro <${gUser}>`, to: a, subject: sujet, content: "Ce message est au format HTML.", html });
    } finally { try { await client.close(); } catch { /* connexion déjà fermée */ } }
    return;
  }
  const cle = Deno.env.get("RESEND_API_KEY");
  if (!cle) throw new Error("EMAIL_NON_CONFIGURE");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: Deno.env.get("MAIL_FROM") ?? "GestSchool Pro <no-reply@example.com>", to: [a], subject: sujet, html }),
  });
  if (!r.ok) throw new Error(`Resend ${r.status} : ${(await r.text()).slice(0, 200)}`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const cadre = (titre: string, corps: string) =>
  `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;border:1px solid #e5e7eb;border-radius:10px;overflow:hidden">
   <div style="background:#1f1a0c;color:#e8c766;padding:16px 20px;font-size:18px">${esc(titre)}</div>
   <div style="padding:20px;color:#1f2937;line-height:1.55">${corps}</div>
   <div style="padding:12px 20px;background:#f9fafb;color:#6b7280;font-size:12px">GestSchool Pro — message automatique</div></div>`;

const fr = (d: string) => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" });
const LIB: Record<string, string> = { FONDAMENTAL: "Fondamental", LYCEE: "Lycée", PRO: "Professionnel", UNIV: "Université", PETITE_ENFANCE: "Petite enfance" };

export function gabarit(type: string, ecole: string, cycle: string | null, echeance: string | null, seuil: number | null) {
  const c = cycle ? (LIB[cycle] ?? cycle) : "";
  const lien = Deno.env.get("APP_URL") ?? "#";
  const bouton = `<p><a href="${esc(lien)}" style="background:#b8892b;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Renouveler mon abonnement</a></p>`;
  switch (type) {
    case "ALERTE_1": case "ALERTE_2":
      return { sujet: `Votre accès ${c} expire dans ${seuil} jour(s) — ${ecole}`,
        html: cadre("Rappel d'échéance", `<p>Bonjour,</p><p>L'accès au cycle <b>${esc(c)}</b> de <b>${esc(ecole)}</b> expire le <b>${echeance ? fr(echeance) : ""}</b>.</p><p>Renouvelez dès maintenant pour éviter toute interruption.</p>${bouton}`) };
    case "EXPIRATION_CYCLE":
      return { sujet: `Le cycle ${c} a expiré — ${ecole}`,
        html: cadre("Cycle expiré", `<p>L'accès au cycle <b>${esc(c)}</b> de <b>${esc(ecole)}</b> est désormais suspendu. Vos données sont conservées.</p>${bouton}`) };
    case "SUSPENSION":
      return { sujet: `Compte suspendu — ${ecole}`,
        html: cadre("Compte suspendu", `<p>Faute d'abonnement valide, l'accès de <b>${esc(ecole)}</b> est suspendu. Vos données sont conservées ; la réactivation est immédiate après paiement.</p>${bouton}`) };
    case "PAIEMENT_RECU":
      return { sujet: `Paiement reçu — ${ecole}`,
        html: cadre("Paiement reçu", `<p>Nous avons bien reçu votre paiement pour <b>${esc(ecole)}</b>. Votre abonnement a été prolongé. Merci de votre confiance.</p>`) };
    case "BIENVENUE":
      return { sujet: `Bienvenue — ${ecole}`,
        html: cadre("Bienvenue", `<p>Votre école <b>${esc(ecole)}</b> est enregistrée. Connectez-vous pour commencer.</p>`) };
    default:
      return null;
  }
}

/** Gabarits d'authentification (Lot 4) */
export function gabaritAuth(type: "OTP" | "NOUVEL_APPAREIL", d: { code?: string; minutes?: number; appareil?: string; ip?: string; quand?: string }) {
  if (type === "OTP") {
    return { sujet: `Votre code de vérification : ${d.code}`,
      html: cadre("Code de vérification", `<p>Bonjour,</p><p>Voici votre code de connexion :</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;text-align:center;margin:18px 0;color:#7a5a12">${esc(String(d.code))}</p>
        <p>Il est valable <b>${d.minutes ?? 10} minutes</b> et ne peut être utilisé qu'une seule fois. Ne le communiquez à personne : nous ne vous le demanderons jamais.</p>
        <p style="color:#6b7280;font-size:13px">Si vous n'êtes pas à l'origine de cette demande, ignorez ce message et changez votre mot de passe.</p>`) };
  }
  return { sujet: "Nouvelle connexion depuis un appareil inconnu",
    html: cadre("Nouvel appareil détecté", `<p>Bonjour,</p><p>Votre compte vient d'être utilisé depuis un appareil que nous ne connaissions pas :</p>
      <ul><li>Appareil : <b>${esc(d.appareil ?? "inconnu")}</b></li><li>Adresse IP : <b>${esc(d.ip ?? "inconnue")}</b></li><li>Date : <b>${esc(d.quand ?? "")}</b></li></ul>
      <p>Si c'est bien vous, aucune action n'est nécessaire. Sinon, <b>changez immédiatement votre mot de passe</b> et prévenez votre directeur ou le support.</p>`) };
}

/** Gabarits d'événements (Lot 7) : inscription, paiement, prolongation, réactivation, invitation, diffusion. */
export type DonneesEvt = Record<string, unknown>;
const v = (x: unknown) => esc(String(x ?? "—"));
const argent = (m: unknown, dev: unknown) => `${Number(m ?? 0).toLocaleString("fr-FR")} ${esc(String(dev ?? "FCFA"))}`;
export function gabaritEvt(type: string, d: DonneesEvt) {
  const lien = esc(Deno.env.get("APP_URL") ?? "#");
  const btn = (t: string, h = lien) => `<p><a href="${h}" style="background:#b8892b;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${esc(t)}</a></p>`;
  switch (type) {
    case "INSCRIPTION_ADMIN":
      return { sujet: `Nouvelle école inscrite : ${d.ecole}`,
        html: cadre("Nouvelle inscription", `<p>Une nouvelle école vient de s'inscrire sur GestSchool Pro.</p><ul>
          <li>École : <b>${v(d.ecole)}</b></li><li>Pays / ville : <b>${v(d.pays)} ${d.ville ? "— " + v(d.ville) : ""}</b></li><li>Responsable : <b>${v(d.responsable)}</b> (${v(d.email)})</li>
          <li>Contact école : ${v(d.email_contact)} · ${v(d.telephone)}</li><li>Cycles : <b>${v(d.cycles)}</b></li><li>Devise : <b>${v(d.devise)}</b> · Barème : <b>${v(d.bareme)}</b> · Périodes : <b>${v(d.periodes)}</b></li>
          <li>Formule : <b>${v(d.mode)}</b></li></ul>${btn("Ouvrir l'espace Super-Admin")}`) };
    case "BIENVENUE_ECOLE":
      return { sujet: `Bienvenue sur GestSchool Pro — ${d.ecole}`,
        html: cadre("Bienvenue !", `<p>Bonjour ${v(d.responsable)},</p><p>L'école <b>${v(d.ecole)}</b> est bien enregistrée sur GestSchool Pro.</p><p>Cycles activés : <b>${v(d.cycles)}</b>. ${d.essai_fin ? `Votre essai gratuit court jusqu'au <b>${fr(String(d.essai_fin))}</b>.` : ""}</p>
          <p>Prochaines étapes : confirmez votre adresse e-mail (message distinct), créez vos classes, ajoutez vos enseignants et invitez votre équipe depuis « Utilisateurs ».</p>${btn("Accéder à mon espace")}`) };
    case "PAIEMENT_CLIENT":
      return { sujet: `Confirmation de paiement ${d.reference ? "n° " + d.reference : ""} — ${d.ecole}`,
        html: cadre("Paiement confirmé", `<p>Merci ! Nous avons bien reçu votre paiement.</p><table style="width:100%;border-collapse:collapse" cellpadding="6" border="1">
          <tr><td>Facture / référence</td><td><b>${v(d.reference)}</b></td></tr><tr><td>École</td><td>${v(d.ecole)}</td></tr><tr><td>Cycles</td><td>${v(d.cycles)}</td></tr><tr><td>Période</td><td>${v(d.periode)}</td></tr>
          <tr><td>Montant</td><td><b>${argent(d.montant, d.devise)}</b></td></tr>${d.fin ? `<tr><td>Valable jusqu'au</td><td><b>${fr(String(d.fin))}</b></td></tr>` : ""}</table>${btn("Voir mon abonnement")}`) };
    case "PAIEMENT_ADMIN":
      return { sujet: `Paiement reçu : ${d.ecole} — ${Number(d.montant ?? 0).toLocaleString("fr-FR")} ${d.devise ?? ""}`,
        html: cadre("Paiement reçu", `<p>Un paiement vient d'être validé.</p><ul><li>École : <b>${v(d.ecole)}</b></li><li>Référence : ${v(d.reference)}</li><li>Cycles : ${v(d.cycles)}</li><li>Période : ${v(d.periode)}</li><li>Montant : <b>${argent(d.montant, d.devise)}</b></li></ul>`) };
    case "PROLONGATION":
      return { sujet: `Votre abonnement a été prolongé — ${d.ecole}`,
        html: cadre("Abonnement prolongé", `<p>Bonne nouvelle : l'accès de <b>${v(d.ecole)}</b> ${d.cycle ? `(cycle <b>${v(d.cycle)}</b>) ` : ""}est prolongé${d.fin ? ` jusqu'au <b>${fr(String(d.fin))}</b>` : ""}.</p>${btn("Ouvrir mon espace")}`) };
    case "REACTIVATION":
      return { sujet: `Votre compte est réactivé — ${d.ecole}`,
        html: cadre("Compte réactivé", `<p>L'accès de <b>${v(d.ecole)}</b> est de nouveau actif. Toutes vos données ont été conservées.</p>${btn("Me connecter")}`) };
    case "INVITATION":
      return { sujet: `${d.ecole} vous invite sur GestSchool Pro`,
        html: cadre("Invitation à rejoindre l'équipe", `<p>Bonjour ${v(d.nom)},</p><p><b>${v(d.invitant)}</b> vous a créé un compte pour <b>${v(d.ecole)}</b>${d.role ? ` avec le rôle <b>${v(d.role)}</b>` : ""}.</p><p>Cliquez ci-dessous pour définir votre mot de passe et vous connecter.</p>${btn("Activer mon compte", esc(String(d.lien ?? lien)))}<p style="color:#6b7280;font-size:13px">Si vous ne vous attendiez pas à cette invitation, ignorez ce message.</p>`) };
    case "DIFFUSION":
      return { sujet: String(d.sujet ?? "Information GestSchool Pro"),
        html: cadre(String(d.sujet ?? "Information GestSchool Pro"), `<div style="white-space:pre-wrap">${esc(String(d.message ?? ""))}</div>${btn("Ouvrir GestSchool Pro")}`) };
    default:
      return null;
  }
}

/** Adresses des propriétaires de la plateforme (table super_admins) ; à défaut, secret OWNER_EMAIL, sinon l'adresse officielle. */
export async function adressesProprietaires(db: { from: (t: string) => any }): Promise<string[]> {
  const l = new Set<string>();
  try { const { data } = await db.from("super_admins").select("email").eq("niveau", "OWNER"); (data ?? []).forEach((r: { email?: string }) => r.email && l.add(r.email)); } catch (_) { /* ignore */ }
  if (!l.size) l.add(Deno.env.get("OWNER_EMAIL") ?? "superadmin0707@gmail.com");
  return [...l];
}
/** Envoi « au mieux » : ne fait jamais échouer l'action métier appelante. */
export async function envoyerSafe(a: string | string[], sujet: string, html: string): Promise<boolean> {
  if (!emailConfigure()) { console.warn("E-mail non configuré (GMAIL_USER / GMAIL_APP_PASSWORD) :", sujet); return false; }
  let ok = true;
  for (const x of Array.isArray(a) ? a : [a]) { try { await envoyerEmail(x, sujet, html); } catch (e) { ok = false; console.error("Envoi e-mail échoué :", (e as Error).message); } }
  return ok;
}
export async function notifierEvt(db: { from: (t: string) => any }, type: string, d: DonneesEvt, a: string | string[]) {
  const g = gabaritEvt(type, d); return g ? await envoyerSafe(a, g.sujet, g.html) : false;
}
