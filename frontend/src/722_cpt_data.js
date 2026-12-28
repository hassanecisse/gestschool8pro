/* ======================================================================
   COMPTABILITÉ (Lot 18) — Données : application, modules, chargement, comptabilisation automatique
   Les écritures « automatiques » sont GÉNÉRÉES à partir des opérations des autres modules (encaissements, dépenses,
   paie, remises) sans jamais les modifier. À la clôture d'un exercice elles sont figées dans le journal.
   ====================================================================== */
const CPT_COLLS = ["cpt_param", "cpt_plan", "cpt_saisie", "cpt_tiers", "cpt_immos", "cpt_fiscal", "cpt_etats", "cpt_cloture"];
const CPT_MODS = [
  ["compta", "Tableau de bord comptable", "chart"], ["cpt_saisie", "Écritures et journaux", "pen"], ["cpt_plan", "Plan comptable", "list"], ["cpt_livres", "Grand livre et balances", "book"], ["cpt_tiers", "Tiers et lettrage", "users"],
  ["cpt_immos", "Immobilisations et amortissements", "building"], ["cpt_fiscal", "TVA et fiscalité", "coin"], ["cpt_etats", "États financiers", "file"], ["cpt_cloture", "Clôture et exercices", "lock"], ["cpt_import", "Imports et exports", "upload"], ["cpt_param", "Paramètres comptables", "settings"]];
(function () {
  const i = APPS.findIndex((a) => a.id === "FINANCES");
  if (!APPS.find((a) => a.id === "COMPTA")) APPS.splice(i + 1, 0, { id: "COMPTA", lib: "Comptabilité", ic: "book", desc: "Plan comptable, écritures, grand livre, balances, tiers, immobilisations, TVA et fiscalité, états financiers (OHADA / Mali par défaut, paramétrable)" });
  CPT_MODS.forEach(([code, lib, ic0]) => { const m = MODULES.find((x) => x.code === code); if (m) { m.app = "COMPTA"; m.lib = lib; } else MODULES.push({ code, app: "COMPTA", lib }); MOD_REF[code] = "finances"; MOD_IC[code] = ic0; SPECIAL_LINK[code] = "/app/cpt/" + code; });
  CPT_COLLS.concat(["compta"]).forEach((k) => { if (!DATA_COLLS.includes(k)) DATA_COLLS.push(k); });
})();

const cptJrDef = () => CPT_JOURNAUX_DEF.map((j) => ({ code: j.c, lib: j.l, cpt: j.cpt || "", t: j.t }));
const cptDef = (e) => ({ id: "cfg", kind: "cfg", zone: "OHADA_ML", moisDebut: 1, engagement: false, tvaScol: "EXO", planBase: true, gel: "", imput: {}, tres: { Caisse: "5711", Banque: "521" }, journaux: cptJrDef(), identite: { nif: "", rccm: "", forme: "", activite: "Enseignement privé", dirigeant: "" }, tplPerso: null, fiscPerso: null, planTxt: "" });
/* Charge toutes les données comptables d'un cycle puis construit plan, exercices, écritures automatiques et lignes */
async function cptCharger(e, cy) {
  const K = { e, cy, ver: {}, raw: {}, rec: {}, refus: {} };
  await Promise.all(CPT_COLLS.concat(["compta"]).map(async (c) => { try { const r = await API.dataGet(cy, c); K.ver[c] = r.version; K.raw[c] = r.payload || []; K.rec[c] = K.raw[c].filter((x) => x && !x._del); } catch (er) { K.ver[c] = 0; K.raw[c] = []; K.rec[c] = []; K.refus[c] = true; } }));
  K.src = await chargerCtx(cy, ["finances", "depenses", "personnel", "remises", "eleves", "classes"]);
  cptConstruire(K); return K;
}
function cptConstruire(K) {
  const cfg0 = (K.rec.cpt_param || []).find((x) => x.kind === "cfg") || {}, cfg = { ...cptDef(K.e), ...cfg0, identite: { ...cptDef(K.e).identite, ...(cfg0.identite || {}) }, tres: { ...cptDef(K.e).tres, ...(cfg0.tres || {}) } };
  if (!cfg.journaux || !cfg.journaux.length) cfg.journaux = cptJrDef();
  const zb = CPT_ZONES[cfg.zone] || CPT_ZONES.OHADA_ML, zone = { ...zb, tpl: cfg.tplPerso || zb.tpl, fisc: cfg.fiscPerso || zb.fisc, dec: cfg.dec != null && cfg.dec !== "" ? Number(cfg.dec) : zb.dec, symbole: cfg.symbole || zb.symbole, devise: cfg.devise || zb.devise };
  cfg.tres = { ...(zone.tres || { Caisse: "5711", Banque: "521" }), ...(cfg0.tres || {}) }; K.cfg = cfg; K.zone = zone; K.dec = zone.dec; K.plan = cptPlanMap(zone, K.rec.cpt_plan, cfg.planBase); if (cfg.planTxt) cptParsePlan(cfg.planTxt).forEach((c) => { if (!K.plan.has(c.no)) K.plan.set(c.no, { no: c.no, lib: c.lib, classe: c.no[0], niveau: c.no.length, sens: cptSens(c.no), tiers: cptEstTiers(c.no), actif: true, perso: true }); });
  K.exs = cptExercices(K.rec.cpt_cloture);
  const leg = {}; (K.rec.compta || []).filter((x) => x.kind === "imput" && K.plan.has(x.compte)).forEach((x) => { leg[x.source] = x.compte; });
  K.imp = { ...CPT_IMPUT_DEF, ...(zone.imput || {}), ...(zone.id === "OHADA_ML" || zone.id === "OHADA" ? leg : {}), ...cfg.imput };
  K.stock = (K.rec.cpt_saisie || []).filter((p) => p.lignes && p.kind !== "modele"); K.modeles = (K.rec.cpt_saisie || []).filter((p) => p.kind === "modele");
  const a = cptAuto(K); K.auto = a.pieces; K.rejetees = a.rej; K.pieces = K.stock.concat(K.auto); K.lignes = cptLignes(K.stock.filter((p) => p.st !== "BR").concat(K.auto));
  K.lettres = (K.rec.cpt_tiers || []).filter((x) => x.kind === "lettre"); const LT = new Map(); K.lettres.forEach((x) => (x.refs || []).forEach((r) => LT.set(r, x.code))); K.lignes.forEach((l) => { const c = LT.get(l.pid + "#" + l.i); if (c) l.lt = c; });
  K.tiersAuto = new Map(); (K.src.eleves || []).forEach((x) => K.tiersAuto.set(nm(x.nom), { nom: x.nom, type: "C", classe: x.classe || "", cpt: K.imp["Créances élèves (clients)"] }));
  return K;
}
const cptFmt = (v, K, vide) => { const dec = K && K.dec != null ? K.dec : 0, n = cpRound(v, dec); if (vide && Math.abs(n) < cpEps(dec)) return ""; return n.toLocaleString("fr-FR", { minimumFractionDigits: dec, maximumFractionDigits: dec }).replace(/\u202f/g, " "); };
const cptDate = (d) => (d ? d.split("-").reverse().join("/") : "");

/* Rubrique de produit d'après le libellé du reçu */
function cptRubrique(lib) { const s = String(lib || "").toLowerCase(); if (/inscri/.test(s)) return "Frais d'inscription"; if (/cantine|repas/.test(s)) return "Cantine"; if (/transport|bus/.test(s)) return "Transport scolaire"; if (/garderie|cr[eè]che/.test(s)) return "Garderie / crèche"; if (/fourniture|tenue|uniforme|livre|cahier/.test(s)) return "Fournitures et tenues"; return "Encaissements"; }
const CPT_CAT = { "Loyer": "Loyer", "Eau / électricité": "Eau / électricité", "Fournitures": "Fournitures", "Entretien": "Entretien", "Transport": "Transport", "Communication": "Communication", "Impôts et taxes": "Impôts et taxes", "Salaires (autres)": "Salaires (autres)" };

/* Génère les pièces automatiques à partir des modules sources */
function cptAuto(K) {
  const { cfg, imp, plan, exs, dec } = K, S = K.src, out = [], rej = [], R = (v) => cpRound(v, dec);
  const fige = new Set((K.rec.cpt_saisie || []).map((p) => p.autoId).filter(Boolean));
  const tr = (c) => (c === "Banque" ? { no: cfg.tres.Banque, jr: "BQ" } : { no: cfg.tres.Caisse, jr: "CAI" });
  const push = (src, id, suf, date, jr, lib, lignes, extra) => { const aid = `${src}:${id}${suf ? ":" + suf : ""}`; if (fige.has(aid)) return; lignes = lignes.filter((l) => R(l.d) || R(l.k)).map((l) => ({ ...l, d: R(l.d), k: R(l.k) })); if (lignes.length < 2 || !date) return;
    const x = cptExDe(exs, date); if (x && x.statut === "cloture") { rej.push({ id: aid, date, lib }); return; }
    out.push({ id: "auto:" + aid, autoId: aid, date, jr, num: "A-" + String(id).slice(-6) + (suf || ""), lib, lignes, orig: "AUTO", st: "VA", src, ex: x ? x.code : "", ...extra }); };
  const nz0 = (v) => cpN(v), fin = S.finances || [];
  fin.filter((x) => !x.kind && (x.type === "recu" || x.type === "Recette") && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE").forEach((x) => {
    const t = tr(x.compte), m = nz0(x.montant), rub = cptRubrique(x.libelle); if (!m) return;
    if (cfg.engagement && x.eleve) push("fin", x.id, "", x.date, t.jr, x.libelle || "Encaissement", [{ c: t.no, d: m, k: 0 }, { c: imp["Créances élèves (clients)"], d: 0, k: m, t: x.eleve }], { ref: x.numero ? "Reçu n° " + x.numero : "" });
    else push("fin", x.id, "", x.date, t.jr, x.libelle || "Encaissement", [{ c: t.no, d: m, k: 0 }, { c: imp[rub] || imp["Encaissements"], d: 0, k: m, t: x.eleve || "" }], { ref: x.numero ? "Reçu n° " + x.numero : "" }); });
  const charge = (id, src, date, lib, cat, compte, m, ref) => { const t = tr(compte); push(src, id, "", date, t.jr, lib, [{ c: imp[cat] || imp[CPT_CAT[cat]] || imp["Autre"], d: m, k: 0 }, { c: t.no, d: 0, k: m }], { ref: ref || "" }); };
  fin.filter((x) => !x.kind && x.type === "Dépense").forEach((x) => { const m = nz0(x.montant); if (m) charge(x.id, "fin", x.date, x.libelle || "Dépense", "Dépenses (finances)", x.compte, m); });
  (S.depenses || []).forEach((x) => { const m = nz0(x.montant), c = x.compte || "Caisse", t = tr(c); if (!m) return; const sens = String(x.sens || "");
    if (sens === "Virement Caisse → Banque") push("dep", x.id, "", x.date, "BQ", x.libelle || "Virement Caisse → Banque", [{ c: cfg.tres.Banque, d: m, k: 0 }, { c: cfg.tres.Caisse, d: 0, k: m }]);
    else if (sens === "Virement Banque → Caisse") push("dep", x.id, "", x.date, "CAI", x.libelle || "Virement Banque → Caisse", [{ c: cfg.tres.Caisse, d: m, k: 0 }, { c: cfg.tres.Banque, d: 0, k: m }]);
    else if (sens.startsWith("Entrée")) push("dep", x.id, "", x.date, t.jr, x.libelle || "Apport", [{ c: t.no, d: m, k: 0 }, { c: "471", d: 0, k: m }], { ref: "Apport — à qualifier (471)" });
    else charge(x.id, "dep", x.date, x.libelle || "Dépense", x.categorie || "Autre", c, m, x.piece); });
  (S.personnel || []).filter((p) => p.kind === "paie" && String(p.statut) !== "Annulé").forEach((p) => {
    const brut = nz0(p.base) + nz0(p.primes) + nz0(p.heures_sup) + nz0(p.vac), net = Math.max(0, brut - nz0(p.retenues) - nz0(p.avance)); if (!brut) return;
    const dm = p.mois ? p.mois + "-28" : p.date || "", dpay = p.date_paiement || p.date || dm, lib = `Salaire ${p.mois || ""} — ${p.personne}`;
    push("paie", p.id, "", dm, "PAI", lib, [{ c: imp["Salaires (automatique)"], d: brut, k: 0 }, { c: imp["Personnel — rémunérations dues"], d: 0, k: net, t: p.personne }, { c: imp["Personnel — avances"], d: 0, k: nz0(p.avance), t: p.personne }, { c: imp["Retenues sur salaires"], d: 0, k: nz0(p.retenues) }]);
    if (p.statut === "Payé") { const t = tr(p.mode === "Virement" || p.mode === "Mobile money" || p.mode === "Chèque" ? "Banque" : "Caisse"); push("paie", p.id, "p", dpay, t.jr, "Paiement " + lib, [{ c: imp["Personnel — rémunérations dues"], d: net, k: 0, t: p.personne }, { c: t.no, d: 0, k: net }]); } });
  if (cfg.engagement) {   /* Constatation des frais scolaires à l'appel des fonds (facturation par échéance) */
    const cfgF = fin.filter((x) => x.kind === "frais_classe"), today = aujourdhui();
    (S.eleves || []).forEach((el) => { const c = cfgF.find((k) => nm(k.classe) === nm(el.classe)); if (!c) return; const ech = c.echeances || [], brut = ech.reduce((a, y) => a + nz0(y.montant), 0); if (!brut) return; const rm = remiseDe(el.nom, brut, S.remises || []), f = (brut - rm.total) / brut;
      ech.forEach((y, i) => { if (!y.date || y.date > today) return; const m = R(nz0(y.montant)); push("fac", el.id || el.nom, "e" + i, y.date, "VTE", `${y.libelle || "Échéance " + (i + 1)} — ${el.nom} (${el.classe || ""})`, [{ c: imp["Créances élèves (clients)"], d: m, k: 0, t: el.nom }, { c: imp["Encaissements"], d: 0, k: m }]); });
      if (rm.total && ech[0] && ech[0].date && ech[0].date <= today) push("fac", el.id || el.nom, "r", ech[0].date, "VTE", `Remises et bourses — ${el.nom}`, [{ c: imp["Remises et bourses"], d: rm.total, k: 0 }, { c: imp["Créances élèves (clients)"], d: 0, k: rm.total, t: el.nom }]); }); }
  return { pieces: out, rej };
}
/* Enregistrement dans une collection comptable (avec contrôle de version) */
async function cptSauver(K, coll, next) { const v = await API.dataSave(K.cy, coll, next, K.ver[coll]); K.ver[coll] = v; K.raw[coll] = next; K.rec[coll] = next.filter((x) => x && !x._del); return v; }
/* Droits sur un module comptable */
const cptP = (code) => (ST.perms && ST.perms[code]) || {};
