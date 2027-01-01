/* ======================================================================
   LOT 19 — Moteur de notation paramétrable (défaut : Mali)
   Un seul endroit pour : découpage de l'année, calcul de la moyenne par matière,
   calcul de la moyenne annuelle, grille d'appréciations, décision de fin d'année.
   Rétrocompatibilité : sans configuration enregistrée, on applique les valeurs par défaut (Mali)
   et toute valeur manquante ou invalide est remplacée champ par champ (jamais d'undefined ni de NaN).
   La note maximale, la note de passage et le barème (nombre / lettres) restent ceux de l'école
   (e.ecole.echelle_note_max, echelle_note_passage, echelle_type) : ils ne sont pas dupliqués ici.
   ====================================================================== */
const NOT_PERIODES = {
  TRIMESTRE: [["T1", "Trimestre 1"], ["T2", "Trimestre 2"], ["T3", "Trimestre 3"]],
  SEMESTRE: [["S1", "Semestre 1"], ["S2", "Semestre 2"]],
  QUADRI: [["Q1", "Quadrimestre 1"], ["Q2", "Quadrimestre 2"], ["Q3", "Quadrimestre 3"], ["Q4", "Quadrimestre 4"]],
};
const NOT_TYPES_DEF = [{ nom: "Interrogation", bloc: "D", poids: 0.5 }, { nom: "Devoir", bloc: "D", poids: 1 }, { nom: "Composition", bloc: "C", poids: 2 }, { nom: "Examen", bloc: "C", poids: 2 }];
const NOT_GRILLE_ACTUELLE = [[80, "Excellent"], [70, "Très bien"], [60, "Bien"], [50, "Assez bien"]];
const NOT_GRILLE_MALI = [[80, "Très bien"], [70, "Bien"], [60, "Assez bien"], [50, "Passable"]];
const NOT_LIB_PRESET = { MALI: "Mali / Afrique de l'Ouest", FRANCE: "France / système francophone standard", ANGLO: "Système anglophone (/100 et lettres)", PERSO: "Personnalisé" };

function notationDefaut() {
  return {
    v: 1, preset: "MALI", type_periodes: "TRIMESTRE",
    periodes: NOT_PERIODES.TRIMESTRE.map(([id, nom]) => ({ id, nom, coef: 1 })),
    decimales: 2,
    mode_matiere: 1, poids_devoirs: 1, poids_compo: 2,
    types: NOT_TYPES_DEF.map((t) => ({ ...t })),
    mode_annuel: 1,
    grille: NOT_GRILLE_ACTUELLE.map((r) => [...r]), libelle_plancher: "Passable", libelle_insuffisant: "Insuffisant",
    admis: "Admis(e) en classe supérieure", refus: "Non admis(e) — à revoir",
  };
}

/** Nettoie n'importe quelle configuration (absente, ancienne, tronquée, corrompue) : chaque champ retombe sur sa valeur par défaut. */
function normNotation(raw, ecole) {
  const d = notationDefaut(), r = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  const num = (v, def, min, max) => { if (v === "" || v === null || v === undefined) return def; const x = Number(v); return Number.isFinite(x) && x >= min && x <= max ? x : def; };
  const txt = (v, def, n = 60) => { const s = typeof v === "string" ? v.trim().slice(0, n) : ""; return s || def; };
  const c = { ...d };
  c.preset = ["MALI", "FRANCE", "ANGLO", "PERSO"].includes(r.preset) ? r.preset : d.preset;
  const tp = ["TRIMESTRE", "SEMESTRE", "QUADRI"].includes(r.type_periodes) ? r.type_periodes : (ecole && ecole.type_periode === "SEMESTRE" ? "SEMESTRE" : "TRIMESTRE");
  c.type_periodes = tp;
  const rp = Array.isArray(r.periodes) ? r.periodes : [];
  c.periodes = NOT_PERIODES[tp].map(([id, nom]) => { const o = rp.find((x) => x && x.id === id) || {}; return { id, nom: txt(o.nom, nom, 40), coef: num(o.coef, 1, 0, 100) }; });
  c.decimales = Math.round(num(r.decimales, 2, 0, 3));
  c.mode_matiere = [1, 2, 3].includes(Number(r.mode_matiere)) ? Number(r.mode_matiere) : 1;
  c.poids_devoirs = num(r.poids_devoirs, 1, 0, 100); c.poids_compo = num(r.poids_compo, 2, 0, 100);
  const ty = Array.isArray(r.types) ? r.types.filter((t) => t && typeof t.nom === "string" && t.nom.trim()).slice(0, 12).map((t) => ({ nom: t.nom.trim().slice(0, 30), bloc: t.bloc === "C" ? "C" : "D", poids: num(t.poids, 1, 0, 100) })) : [];
  c.types = ty.length ? ty : d.types;
  c.mode_annuel = [1, 2, 3].includes(Number(r.mode_annuel)) ? Number(r.mode_annuel) : 1;
  if (Array.isArray(r.grille)) {
    c.grille = r.grille.filter((x) => Array.isArray(x)).map((x) => [num(x[0], NaN, 0, 100), txt(x[1], "", 40)]).filter((x) => Number.isFinite(x[0]) && x[1]).slice(0, 12).sort((a, b) => b[0] - a[0]);
  }
  c.libelle_plancher = txt(r.libelle_plancher, d.libelle_plancher, 40); c.libelle_insuffisant = txt(r.libelle_insuffisant, d.libelle_insuffisant, 40);
  c.admis = txt(r.admis, d.admis, 80); c.refus = txt(r.refus, d.refus, 80);
  return c;
}

/* Configuration active (celle de l'école connectée, ou celle du portail parents). */
let NOTATION = normNotation(null, null);
let NOT_EXPLICITE = false;
function appliquerNotation(raw, ecole) {
  NOTATION = normNotation(raw, ecole);
  NOT_EXPLICITE = !!(raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).length);
  if (NOT_EXPLICITE) {                                    // configuration enregistrée : elle décide du découpage de l'année
    PERIODES.length = 0; NOTATION.periodes.forEach((p) => PERIODES.push([p.id, p.nom]));
    if (typeof BUL !== "undefined" && BUL.per !== "A" && !PERIODES.some((p) => p[0] === BUL.per)) BUL.per = PERIODES[0][0];
  }
}
/** Chargée à chaque navigation (mise en cache 60 s) ; ne lève jamais d'erreur : en cas de souci, on garde les valeurs par défaut. */
let NOT_CACHE = { k: "", t: 0 };
async function chargerNotation(e, force) {
  try {
    const k = e && e.ecole ? String(e.ecole.id || e.ecole.nom_ecole) : "";
    if (!force && NOT_CACHE.k === k && Date.now() - NOT_CACHE.t < 60000) return;
    const raw = await API.notationGet();
    appliquerNotation(raw, e && e.ecole); NOT_CACHE = { k, t: Date.now() };
  } catch (_) { appliquerNotation(null, e && e.ecole); }
}

/* ---------- Calcul d'une moyenne de matière à partir de notes [{v, t}] ---------- */
const notTypeDe = (t) => { const k = nm(t); return k ? NOTATION.types.find((x) => nm(x.nom) === k) : null; };
function moySujet(vals) {
  if (!vals.length) return null;
  const C = NOTATION, moy = (a) => a.reduce((s, x) => s + x, 0) / a.length, simple = () => moy(vals.map((x) => x.v));
  if (C.mode_matiere === 3) return simple();                                   // Mode 3 : moyenne arithmétique simple
  if (C.mode_matiere === 2) {                                                  // Mode 2 : pondération par type d'évaluation
    let s = 0, w = 0;
    vals.forEach((x) => { const ty = notTypeDe(x.t) || notTypeDe("Devoir"), p = ty ? ty.poids : 1; s += x.v * p; w += p; });
    return w > 0 ? s / w : simple();
  }
  const D = [], K = [];                                                        // Mode 1 : bloc Devoirs / bloc Composition
  vals.forEach((x) => { const ty = notTypeDe(x.t); (ty && ty.bloc === "C" ? K : D).push(x.v); });
  if (D.length && K.length) { const w = C.poids_devoirs + C.poids_compo; return w > 0 ? (moy(D) * C.poids_devoirs + moy(K) * C.poids_compo) / w : simple(); }
  return D.length ? moy(D) : moy(K);                                           // devoirs seuls, ou composition seule
}

/** Moyennes d'un élève pour une période (« T1 », « S2 »…) ou pour l'année (« A »). Même format de retour qu'avant. */
/* Lot 21 : index des notes par élève (construit une fois par tableau de notes). Avant, chaque élève relisait TOUTES les notes :
   800 élèves × 19 200 notes = 15 millions de lectures à chaque page de statistiques. Résultats strictement identiques. */
const __IDX_NOTES = new WeakMap();
function notesDe(notes, cible) {
  if (!notes || !notes.length) return [];
  let c = __IDX_NOTES.get(notes);
  if (!c || c.n !== notes.length) { const m = new Map(); for (const n of notes) { const k = nm(n && n.eleve); let l = m.get(k); if (!l) m.set(k, (l = [])); l.push(n); } c = { n: notes.length, m }; __IDX_NOTES.set(notes, c); }
  return c.m.get(cible) || [];
}
function moyennesEleve(nom, notes, matieres, per) {
  const C = NOTATION, cible = nm(nom), par = {};
  notesDe(notes, cible).forEach((n) => {
    if (n.note === "" || n.note == null || !Number.isFinite(Number(n.note))) return;   // cases vides et valeurs illisibles : jamais comptées comme 0
    if (per !== "A" && n.periode !== per) return;
    const g = (par[nm(n.matiere)] = par[nm(n.matiere)] || { matiere: n.matiere, tous: [], pp: {} }), o = { v: Number(n.note), t: n.type };
    g.tous.push(o); (g.pp[n.periode] = g.pp[n.periode] || []).push(o);
  });
  const lignes = Object.values(par).map((g) => {
    const m = (matieres || []).find((x) => nm(x.nom) === nm(g.matiere)), coef = Number(m && m.coef) || 1;
    let moy;
    if (per === "A" && C.mode_annuel !== 3) {                                  // Options 1 et 2 : on moyenne les périodes (celles qui ont des notes)
      let s = 0, w = 0;
      Object.keys(g.pp).forEach((id) => { const cp = C.periodes.find((p) => p.id === id), c = C.mode_annuel === 2 && cp ? cp.coef : 1; if (c > 0) { s += moySujet(g.pp[id]) * c; w += c; } });
      moy = w > 0 ? s / w : moySujet(g.tous);
    } else moy = moySujet(g.tous);                                             // Option 3 (cumul brut) ou période isolée
    return { matiere: g.matiere, moy, coef };
  });
  const sc = lignes.reduce((a, l) => a + l.coef, 0);                           // les matières sans note ne figurent pas dans les lignes : elles n'entrent pas dans les coefficients
  return { lignes, moyenne: sc ? lignes.reduce((a, l) => a + l.moy * l.coef, 0) / sc : null };
}

/** Appréciation d'après la grille de l'école (pourcentage de la note maximale). */
const apprec = (m, mx, ps) => {
  if (m === null || m === undefined || Number.isNaN(m)) return "";
  const C = NOTATION; if (m < ps) return C.libelle_insuffisant;
  const p = mx > 0 ? (m / mx) * 100 : 0, r = C.grille.find((x) => p >= x[0] - 1e-9);
  return r ? r[1] : C.libelle_plancher;
};
/** Décision de fin d'année (vide si pas de moyenne annuelle). */
const decisionAnnuelle = (m, ps) => (m === null || m === undefined || Number.isNaN(m) ? "" : m >= ps ? NOTATION.admis : NOTATION.refus);

/* ---------- Préréglages par zone ---------- */
function notationPreset(code) {
  const c = notationDefaut(), o = { max: 20, passage: 10, echelle_type: "NOMBRE" };
  if (code === "FRANCE") {                          // trimestres, moyenne simple par matière, moyenne des périodes, mentions usuelles
    c.preset = "FRANCE"; c.mode_matiere = 3; c.mode_annuel = 1; c.grille = NOT_GRILLE_MALI.map((r) => [...r]);
  } else if (code === "ANGLO") {                    // /100, passage 50, lettres, trimestres « Term », pondération par type d'évaluation
    c.preset = "ANGLO"; o.max = 100; o.passage = 50; o.echelle_type = "LETTRES";
    c.periodes = c.periodes.map((p, i) => ({ ...p, nom: "Term " + (i + 1) }));
    c.types = [{ nom: "Quiz", bloc: "D", poids: 0.5 }, { nom: "Test", bloc: "D", poids: 1 }, { nom: "Exam", bloc: "C", poids: 2 }];
    c.mode_matiere = 2; c.mode_annuel = 1;
    c.grille = [[80, "Excellent"], [70, "Very good"], [60, "Good"], [50, "Fair"]]; c.libelle_plancher = "Pass"; c.libelle_insuffisant = "Fail";
    c.admis = "Promoted to next class"; c.refus = "Not promoted — to review";
  }                                                  // MALI : valeurs par défaut telles quelles
  return { cfg: c, ...o };
}
