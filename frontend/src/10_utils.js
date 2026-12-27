"use strict";
/* ======================================================================
   CONFIGURATION — laisser vide pour le MODE SIMULATION (aucune clé requise)
   ====================================================================== */
const CONFIG = {
  SUPABASE_URL: (window.GS_CONFIG && window.GS_CONFIG.SUPABASE_URL) || "",            // ex. "https://abcd1234.supabase.co" (injecté par config.js au déploiement)
  SITE_URL: (window.GS_CONFIG && window.GS_CONFIG.SITE_URL) || "",                  // site vitrine (optionnel, variable Vercel SITE_URL)
  SUPABASE_ANON_KEY: (window.GS_CONFIG && window.GS_CONFIG.SUPABASE_ANON_KEY) || "",   // clé publique « anon »
  BRAND: { nom: "GestSchool Pro", court: "GS", adresse: "Bamako, Mali", email: "facturation@gestschool.example", tel: "+223 00 00 00 00", rccm: "RCCM : à renseigner", mentions: "Reçu établi en FCFA. Service d'abonnement logiciel (SaaS)." }
};

/* ---------- Outils généraux ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => new Intl.NumberFormat("fr-FR").format(Math.round(Number(n) || 0)).replace(/\u202f/g, " ");
const fcfa = (n) => fmt(n) + " FCFA";
let NOW = () => new Date();                       // surchargé par le moteur de simulation (voyage dans le temps)
const dt = (d) => (d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" }) : "—");
const dtl = (d) => (d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const daysLeft = (iso) => Math.ceil((new Date(iso) - NOW()) / 864e5);
const sum = (a, f = (x) => x) => a.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + Math.random().toString(16).slice(2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const MOIS = { MENSUEL: 1, TRIMESTRIEL: 3, ANNUEL: 12 };
const PER_LIB = { MENSUEL: "Mensuel", TRIMESTRIEL: "Trimestriel", ANNUEL: "Annuel" };
const CYC_LIB = { FONDAMENTAL: "Fondamental", LYCEE: "Lycée", PRO: "Technique & Professionnel", UNIV: "Université", PETITE_ENFANCE: "Petite enfance" };
const CYC_SUB = { FONDAMENTAL: "1re à 9e année · DEF", LYCEE: "10e, 11e, Terminale · séries · Baccalauréat", PRO: "CAP · BEP · BT · Bac Pro · TP et stages", UNIV: "Licence · Master · Doctorat", PETITE_ENFANCE: "Crèche · Jardin d'enfants · éveil et suivi" };
const ROLE_LIB = { DIRECTEUR: "Directeur", COMPTABLE: "Comptable", CENSEUR: "Censeur", ENSEIGNANT: "Enseignant" };
const STATUT_LIB = { essai: "En essai", actif: "Actif", suspendu: "Suspendu", archive: "Archivé" };

/* ---------- Erreurs de l'API (mêmes codes que le serveur) ---------- */
class ApiError extends Error { constructor(code, msg) { super(msg || code); this.code = code; } }
const E = (code, msg) => new ApiError(code, msg);
const MSG = {
  NOM_ECOLE_INVALIDE: "Indiquez le nom de l'établissement.", NOM_DIRECTEUR_INVALIDE: "Indiquez le nom du responsable.", EMAIL_INVALIDE: "Adresse e-mail invalide.",
  TELEPHONE_INVALIDE: "Numéro de téléphone invalide (format international).", PAYS_INVALIDE: "Pays invalide.", DEVISE_INVALIDE: "Devise invalide.",
  AUCUN_CYCLE: "Choisissez au moins un cycle.", CYCLE_NON_COMMANDABLE: "Ce cycle n'est pas encore disponible.", MOT_DE_PASSE_FAIBLE: "Mot de passe trop faible (10 caractères, majuscules, minuscules, chiffres).",
  EMAIL_DEJA_UTILISE: "Un compte existe déjà avec cette adresse e-mail.", INSCRIPTIONS_FERMEES: "Les inscriptions sont temporairement fermées.", PROMO_INVALIDE: "Code promo inconnu, expiré ou épuisé.",
  PROMO_NON_APPLICABLE: "Ce code ne s'applique pas à votre sélection.", PROMO_NON_ELIGIBLE: "Vous n'êtes pas éligible à ce code.", MONTANT_TROP_FAIBLE: "Montant inférieur au minimum de 100 FCFA.",
  TARIF_NON_CONFIGURE: "Tarif non configuré pour cette durée.", ACCES_REFUSE: "Accès refusé.", ABONNEMENT_INACTIF: "Abonnement inactif : renouvelez pour continuer.",
  LIMITE_ELEVES: "Limite d'élèves atteinte pour ce cycle.", LIMITE_COMPTES: "Quota de comptes du personnel atteint.", DERNIER_DIRECTEUR: "L'école doit conserver au moins un directeur actif.",
  PAIEMENT_MANUEL_INACTIF: "Le paiement manuel n'est pas disponible pour le moment.", REFERENCE_INVALIDE: "Indiquez la référence de la transaction (3 caractères minimum).", REFERENCE_DEJA_UTILISEE: "Cette référence de transaction a déjà été déclarée.", TROP_DE_DEMANDES: "Trois demandes sont déjà en attente de validation : patientez ou annulez-en une.", MOYENS_INVALIDES: "Chaque moyen de paiement doit avoir un opérateur et un numéro valides.", AUCUN_MOYEN: "Ajoutez au moins un numéro de réception avant d'activer le paiement manuel.", DEMANDE_INTROUVABLE: "Demande introuvable.", NOUVEAUTE_INVALIDE: "Version et titre requis.",
  LIEN_INVALIDE: "Lien invalide ou expiré. Demandez un nouveau lien à la direction.", SEANCE_CLOSE: "Cette séance est terminée. Demandez à la direction de la rouvrir si nécessaire.",
  MDP_FAIBLE: "Mot de passe trop faible : 8 caractères minimum, avec au moins une lettre et un chiffre.", COMPTE_DEJA_ACTIVE: "Ce compte est déjà activé : connectez-vous avec votre mot de passe.", QR_INVALIDE: "QR code non reconnu. Saisissez le matricule de l'élève.",
  PAIEMENT_EN_LIGNE_INACTIF: "Le paiement en ligne n'est pas activé pour cette école.", MONTANT_INVALIDE: "Montant invalide (entre 100 et 5 000 000).", CLE_INVALIDE: "Clé secrète FedaPay invalide (sk_live_… ou sk_sandbox_…).", CLE_INCOHERENTE: "La clé ne correspond pas à l'environnement choisi.", CLE_REQUISE: "Saisissez la clé secrète FedaPay de l'école.", PASSERELLE_INDISPONIBLE: "La passerelle de paiement est momentanément indisponible.", IDENTIFIANTS_INVALIDES: "E-mail ou mot de passe incorrect.", CONFIRMATION_INCORRECTE: "Le nom saisi ne correspond pas.", ARCHIVAGE_REQUIS: "Archivez l'école avant de la supprimer.",
  DUREE_INVALIDE: "Durée invalide pour votre niveau d'accès.", CONFLIT_VERSION: "Les données ont été modifiées ailleurs : rechargez la page.", AUCUN_CYCLE_VALIDE: "Aucun cycle valide : prolongez d'abord une échéance ou enregistrez un paiement."
};
const errMsg = (e) => (e && (MSG[e.code] || (e.message && !/^[A-Z_]+$/.test(e.message) ? e.message : null))) || "Une erreur est survenue.";

/* ---------- Icônes (SVG en ligne) ---------- */

/* ---------- Catalogue des applications (App Switcher) et de leurs modules — miroir de la table SQL modules_app ---------- */
const APPS = [
  { id: "TABLEAU", lib: "Tableau de bord", ic: "chart", desc: "Direction générale, indicateurs, Assistant intelligent" },
  { id: "SCOLARITE", lib: "Scolarité", ic: "users", desc: "Élèves, inscriptions, classes, présences, documents" },
  { id: "PETITE", lib: "Petite enfance", ic: "sun", desc: "Crèche et Jardin d'enfants : santé, personnes autorisées, arrivées et départs, journal du jour, carnet d'évolution, garderie" },
  { id: "PEDAGOGIE", lib: "Pédagogie & Notes", ic: "book", desc: "Matières, emplois du temps, notes, bulletins, examens" },
  { id: "FINANCES", lib: "Finances", ic: "coin", desc: "Frais, encaissements, dépenses, stocks" },
  { id: "PERSONNEL", lib: "Personnel & RH", ic: "briefcase", desc: "Enseignants, contrats, congés, paie" },
  { id: "SERVICES", lib: "Services & Portail", ic: "grid", desc: "Cantine, transport, bibliothèque, portail parents" },
  { id: "CONTROLE", lib: "Contrôle Interne", ic: "shield", desc: "Piste d'audit, anomalies, approbations, verrous" },
  { id: "PARAMETRES", lib: "Paramètres", ic: "settings", desc: "École, utilisateurs, rôles, abonnement, sauvegardes" }
];
const MODULES = [
  ["tableau", "TABLEAU", "Tableau de bord et Assistant"], ["rapports", "TABLEAU", "Rapports de direction"],
  ["eleves", "SCOLARITE", "Élèves et dossiers"], ["inscriptions", "SCOLARITE", "Inscriptions et réinscriptions"], ["classes", "SCOLARITE", "Classes"], ["presences", "SCOLARITE", "Présences"], ["discipline", "SCOLARITE", "Discipline"], ["cartes", "SCOLARITE", "Cartes scolaires"], ["passage", "SCOLARITE", "Passage en classe supérieure"], ["documents", "SCOLARITE", "Documents officiels"], ["archives", "SCOLARITE", "Archives"],
  ["pe_espace", "PETITE", "Espaces Crèche et Jardin d'enfants"], ["pe_sante", "PETITE", "Fiche santé et allergies"], ["pe_autorises", "PETITE", "Personnes autorisées"], ["pe_presence", "PETITE", "Arrivées et départs"], ["pe_journal", "PETITE", "Journal du jour"], ["pe_observations", "PETITE", "Carnet d'évolution"], ["pe_garderie", "PETITE", "Garderie et frais mensuels"],
  ["matieres", "PEDAGOGIE", "Matières et coefficients"], ["edt", "PEDAGOGIE", "Emplois du temps"], ["cahier", "PEDAGOGIE", "Cahier de textes"], ["notes", "PEDAGOGIE", "Saisie des notes"], ["bulletins", "PEDAGOGIE", "Bulletins et relevés"], ["examens", "PEDAGOGIE", "Examens et centres"], ["stages", "PEDAGOGIE", "Stages professionnels"], ["statistiques", "PEDAGOGIE", "Statistiques"],
  ["finances", "FINANCES", "Frais et encaissements"], ["remises", "FINANCES", "Remises, bourses et prises en charge"], ["depenses", "FINANCES", "Dépenses et trésorerie"], ["stocks", "FINANCES", "Stocks et fournitures"], ["compta", "FINANCES", "Comptabilité générale (V2)"],
  ["enseignants", "PERSONNEL", "Enseignants"], ["personnel", "PERSONNEL", "Personnel administratif"], ["contrats", "PERSONNEL", "Contrats et dossiers RH"], ["conges", "PERSONNEL", "Congés et absences"], ["pointage", "PERSONNEL", "Pointage des vacations"], ["paie", "PERSONNEL", "Paie et bulletins de salaire"],
  ["cantine", "SERVICES", "Cantine"], ["transport", "SERVICES", "Transport scolaire"], ["bibliotheque", "SERVICES", "Bibliothèque"], ["preinscriptions", "SERVICES", "Préinscriptions en ligne"], ["communication", "SERVICES", "Messagerie"], ["portail", "SERVICES", "Portail Parents / Élèves"],
  ["controle_interne", "CONTROLE", "Contrôle interne"], ["journal", "CONTROLE", "Piste d'audit"],
  ["parametres", "PARAMETRES", "Paramètres de l'école"], ["utilisateurs", "PARAMETRES", "Utilisateurs"], ["roles", "PARAMETRES", "Rôles et permissions"], ["corbeille", "PARAMETRES", "Sauvegardes et corbeille"],
  ["agenda", "SERVICES", "Agenda et calendrier scolaire"], ["annonces", "SERVICES", "Annonces et circulaires"], ["devoirs", "PEDAGOGIE", "Devoirs et travaux à rendre"], ["infirmerie", "SCOLARITE", "Infirmerie"], ["rattrapages", "PEDAGOGIE", "Rattrapages et 2e session"]
].map(([code, app, lib]) => ({ code, app, lib }));
/* Nouveaux modules du Lot 8 : droits initiaux copiés d'un module existant (miroir de 13_lot8_modules.sql) */
const MOD_REF = { tableau: "parametres", rapports: "parametres", inscriptions: "eleves", passage: "eleves", documents: "eleves", stages: "examens", remises: "finances", depenses: "finances", stocks: "finances", compta: "finances", contrats: "personnel", conges: "personnel", pointage: "personnel", paie: "personnel", cantine: "eleves", transport: "eleves", bibliotheque: "eleves", preinscriptions: "eleves", portail: "eleves", pe_espace: "eleves", pe_sante: "eleves", pe_autorises: "eleves", pe_presence: "presences", pe_journal: "presences", pe_observations: "notes", pe_garderie: "finances", agenda: "edt", annonces: "edt", devoirs: "cahier", infirmerie: "discipline", rattrapages: "notes" };
const IC = {
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1.6"/><rect x="14" y="3" width="7" height="7" rx="1.6"/><rect x="3" y="14" width="7" height="7" rx="1.6"/><rect x="14" y="14" width="7" height="7" rx="1.6"/>', briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.4"/><path d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 13h18"/>', download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>', pen: '<path d="M4 20l4-1 11-11a2.1 2.1 0 00-3-3L5 16z"/>',
  home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>', users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 010 5.6M18 14.4c1.8.8 3 2.8 3 5.6"/>',
  school: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11.5V16c0 1.5 3 3 6 3s6-1.5 6-3v-4.5"/>', book: '<path d="M4 4h10a4 4 0 014 4v12H8a4 4 0 01-4-4z"/><path d="M4 16a4 4 0 014-4h10"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>', bell: '<path d="M6 16V11a6 6 0 0112 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 004 0"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-8M22 20H2"/>', lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 018 0v2.5"/>',
  logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>', plus: '<path d="M12 5v14M5 12h14"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', print: '<path d="M7 9V3h10v6M7 17H4v-6h16v6h-3M7 14h10v7H7z"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3"/>', mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  bolt: '<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>', refresh: '<path d="M20 11a8 8 0 00-14-4L4 9M4 4v5h5M4 13a8 8 0 0014 4l2-2M20 20v-5h-5"/>', eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>', play: '<path d="M7 4l13 8-13 8z"/>', gift: '<rect x="3" y="8" width="18" height="4"/><path d="M12 8v13M5 12v9h14v-9M12 8c-3 0-5-1-5-3s3-2 5 3c2-5 5-5 5-3s-2 3-5 3z"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/>', file: '<path d="M6 3h8l5 5v13H6z"/><path d="M14 3v5h5M9 13h6M9 17h6"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>', coin: '<circle cx="12" cy="12" r="9"/><path d="M14.5 9.2c-.5-.8-1.4-1.2-2.5-1.2-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1.1 0-2-.4-2.5-1.2M12 6v2M12 16v2"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>', userplus: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M19 8v6M16 11h6"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', moon: '<path d="M20 14.5A8 8 0 019.5 4a8 8 0 1010.5 10.5z"/>',
  undo: '<path d="M9 7L4 12l5 5M4 12h10a6 6 0 010 12"/>', flask: '<path d="M9 3h6M10 3v6L4 20h16l-6-11V3"/>'
};
const ic = (n, s) => `<svg class="ic" viewBox="0 0 24 24"${s ? ` style="width:${s}px;height:${s}px"` : ""} aria-hidden="true">${IC[n] || ""}</svg>`;

/* ---------- Notifications, modales, formulaires ---------- */
function toast(msg, type = "") {
  const t = document.createElement("div"); t.className = "toast " + type; t.textContent = msg; $("#toasts").append(t);
  setTimeout(() => t.remove(), type === "bad" ? 6500 : 3800);
}
function modal({ title, body, actions = [], wide = false, onClose }) {
  const back = document.createElement("div"); back.className = "mback";
  back.innerHTML = `<div class="modal ${wide ? "wide" : ""}" role="dialog" aria-modal="true"><div class="mh"><h3>${esc(title)}</h3><button type="button" aria-label="Fermer" data-x>×</button></div><div class="mb"></div><div class="mf"></div></div>`;
  const mb = $(".mb", back), mf = $(".mf", back);
  if (typeof body === "string") mb.innerHTML = body; else mb.append(body);
  const close = () => { back.remove(); onClose && onClose(); };
  $("[data-x]", back).onclick = close;
  back.addEventListener("mousedown", (e) => { if (e.target === back) close(); });
  actions.forEach((a) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn " + (a.cls || "line"); b.innerHTML = a.label; b.onclick = () => a.fn ? a.fn(close, b) : close(); mf.append(b); });
  if (!actions.length) mf.remove();
  document.body.append(back); return { close, el: back, body: mb };
}
function confirmBox(msg, onYes, { title = "Confirmation", yes = "Confirmer", danger = false } = {}) {
  modal({ title, body: `<p style="margin:0">${msg}</p>`, actions: [{ label: "Annuler" }, { label: yes, cls: danger ? "bad" : "", fn: async (close, b) => { b.disabled = true; try { await onYes(); close(); } catch (e) { b.disabled = false; toast(errMsg(e), "bad"); } } }] });
}
/** Formulaire modal générique. fields: [{name,label,type,options,required,value,hint,placeholder,full,min,max}] */
function formModal({ title, fields, submit = "Enregistrer", values = {}, onSubmit, wide = false, intro = "" }) {
  const form = document.createElement("form"); form.noValidate = true;
  form.innerHTML = (intro ? `<p class="mut" style="margin-top:0">${intro}</p>` : "") + `<div class="grid2">` + fields.map((f) => {
    const v = f.value ?? values[f.name] ?? ""; const id = "ff_" + f.name; let inp;
    if (f.type === "select") inp = `<select id="${id}" name="${f.name}">${f.options.map(([o, l]) => `<option value="${esc(o)}" ${String(o) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
    else if (f.type === "checkbox") inp = `<label class="chk"><input type="checkbox" id="${id}" name="${f.name}" ${v ? "checked" : ""}> ${esc(f.label)}</label>`;
    else if (f.type === "textarea") inp = `<textarea id="${id}" name="${f.name}" rows="3" placeholder="${esc(f.placeholder || "")}">${esc(v)}</textarea>`;
    else inp = `<input id="${id}" name="${f.name}" type="${f.type || "text"}" value="${esc(v)}" placeholder="${esc(f.placeholder || "")}" ${f.min !== undefined ? `min="${f.min}"` : ""} ${f.max !== undefined ? `max="${f.max}"` : ""} autocomplete="off" ${f.suggest ? `list="dl_${f.name}"` : ""}>${f.suggest ? `<datalist id="dl_${f.name}">${f.suggest.map((o) => `<option value="${esc(o)}">`).join("")}</datalist>` : ""}`;
    return `<div class="f ${f.full || f.type === "textarea" ? "" : ""}" data-f="${f.name}" style="${f.full || f.type === "textarea" || fields.length < 3 ? "grid-column:1/-1" : ""}">${f.type === "checkbox" ? "" : `<label for="${id}">${esc(f.label)}${f.required ? ' <span class="req">*</span>' : ""}</label>`}${inp}${f.hint ? `<div class="hint">${f.hint}</div>` : ""}<div class="err"></div></div>`;
  }).join("") + `</div><div class="err" data-top style="color:var(--bad);font-weight:600"></div>`;
  const m = modal({ title, body: form, wide, actions: [{ label: "Annuler" }, { label: submit, fn: () => form.requestSubmit() }] });
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const out = {}; let bad = false;
    fields.forEach((f) => {
      const el = form.elements[f.name]; let v = f.type === "checkbox" ? el.checked : el.value.trim();
      if (f.type === "number" && v !== "") v = Number(v);
      out[f.name] = v; const box = $(`[data-f="${f.name}"]`, form); const ok = !(f.required && (v === "" || v === undefined));
      box.classList.toggle("bad", !ok); $(".err", box).textContent = ok ? "" : "Champ requis"; if (!ok) bad = true;
    });
    if (bad) return;
    const btn = $(".mf .btn:last-child", m.el); btn.disabled = true;
    try { const r = await onSubmit(out, m.close); if (r !== false) m.close(); } catch (e) { $("[data-top]", form).textContent = errMsg(e); }
    btn.disabled = false;
  });
  setTimeout(() => { const f = form.querySelector("input:not([type=checkbox]),select,textarea"); f && f.focus(); }, 30);
  return m;
}

/* ---------- Impression A4 (facture / reçu) ---------- */
function printHTML(html, o = {}) {
  const area = $("#printArea"); area.innerHTML = html;
  // @page dynamique : format (A3/A4/A5), orientation, marges ; aucun tableau coupé (voir .sprint dans la feuille de style)
  let st = null;
  if (o.size) { const old = document.getElementById("pageStyle"); old && old.remove(); st = document.createElement("style"); st.id = "pageStyle"; st.textContent = `@media print{@page{size:${o.size}${o.orient ? " " + o.orient : ""};margin:${o.margin || "0"}}}`; document.head.appendChild(st); }
  const cleanup = () => { area.innerHTML = ""; st && st.remove(); window.removeEventListener("afterprint", cleanup); };
  window.addEventListener("afterprint", cleanup); window.print();
}

/* ---------- Normalisation (identique au SQL : anti-abus de l'essai) ---------- */
function normEmail(e) {
  e = String(e || "").trim().toLowerCase(); let [l, d = ""] = e.split("@"); l = l.split("+")[0];
  if (d === "gmail.com" || d === "googlemail.com") { l = l.replace(/\./g, ""); d = "gmail.com"; } return l + "@" + d;
}
const normTel = (t) => String(t || "").replace(/\D/g, "").replace(/^00/, "");
const emailOk = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || "").trim());
const pwFaible = (p) => (p.length < 10 || !/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p));

/* ---------- Tableau de bord exécutif (calcul commun simulation / Supabase) ---------- */
function computeDash(D) {
  const now = NOW(), in7 = new Date(+now + 7 * 864e5), in30 = new Date(+now + 30 * 864e5);
  const paid = D.abonnements.filter((a) => a.statut === "PAYE");
  const stat = { essai: 0, actif: 0, suspendu: 0, archive: 0 }; D.tenants.forEach((t) => { stat[t.statut] = (stat[t.statut] || 0) + 1; });
  const live = new Set(D.tenants.filter((t) => ["essai", "actif"].includes(t.statut)).map((t) => t.id));
  const parCycle = {}; D.cycles.filter((c) => c.est_actif && new Date(c.expire_le) > now && live.has(c.tenant_id)).forEach((c) => { parCycle[c.cycle] = (parCycle[c.cycle] || 0) + 1; });
  const prixAn = (cy) => { const t = D.tarifs.find((x) => x.cycles.length === 1 && x.cycles[0] === cy); return t ? Number(t.prix_annuel) : 0; };
  const payes = new Set(paid.map((a) => a.tenant_id));
  const echeances = D.cycles.filter((c) => c.est_actif && live.has(c.tenant_id) && new Date(c.expire_le) > now && new Date(c.expire_le) <= in30);
  const prevision = sum(echeances.filter((c) => payes.has(c.tenant_id)), (c) => prixAn(c.cycle));
  const nom = Object.fromEntries(D.tenants.map((t) => [t.id, t.nom_ecole]));
  const alertes = D.cycles.filter((c) => c.est_actif && live.has(c.tenant_id) && new Date(c.expire_le) > now && new Date(c.expire_le) <= in7)
    .map((c) => ({ tenant_id: c.tenant_id, ecole: nom[c.tenant_id], cycle: c.cycle, expire_le: c.expire_le, jours: Math.max(1, daysLeft(c.expire_le)) })).sort((a, b) => a.jours - b.jours);
  const mois = []; for (let i = 5; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); mois.push({ cle: d.getFullYear() + "-" + d.getMonth(), lib: d.toLocaleDateString("fr-FR", { month: "short" }), total: 0 }); }
  paid.forEach((a) => { const d = new Date(a.paye_le), m = mois.find((x) => x.cle === d.getFullYear() + "-" + d.getMonth()); if (m) m.total += Number(a.montant); });
  return { encaisse: sum(paid, (a) => a.montant), encaisse30: sum(paid.filter((a) => new Date(a.paye_le) > new Date(+now - 30 * 864e5)), (a) => a.montant), prevision, stat, parCycle, alertes, mois,
    enAttente: D.abonnements.filter((a) => a.statut === "EN_ATTENTE").length, total: D.tenants.length };
}

/* ---------- Thème clair / sombre ---------- */
const themeBtnHTML = () => `<button type="button" class="themebtn" data-act="theme" aria-label="Basculer entre thème clair et sombre" title="Thème clair / sombre"><span class="moon">${ic("moon", 19)}</span><span class="sun">${ic("sun", 19)}</span></button>`;
