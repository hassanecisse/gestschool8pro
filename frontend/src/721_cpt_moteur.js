/* ======================================================================
   COMPTABILITÉ (Lot 18) — Moteur de calcul (fonctions pures, sans accès réseau ni DOM)
   Plan de comptes · écritures · grand livre · balances · états financiers · tableau des flux · amortissements
   ====================================================================== */
const cpRound = (v, dec) => { const f = Math.pow(10, dec || 0); return Math.round((Number(v) || 0) * f + (Number(v) < 0 ? -1e-9 : 1e-9)) / f; };
const cpEps = (dec) => 0.5 * Math.pow(10, -(dec || 0));
const cpN = (v) => { if (typeof v === "number") return isFinite(v) ? v : 0; const s = String(v ?? "").replace(/[\s\u00a0\u202f]/g, "").replace(/,/g, "."); const n = Number(s); return isFinite(n) ? n : 0; };

/* ---------- Plan de comptes ---------- */
function cptSens(no) {
  if (/^(109|129|139)/.test(no)) return "D";
  if (/^(28|29|39|49|59)/.test(no)) return "C";
  if (/^(81|83|85|87|89)/.test(no)) return "D";
  if (/^(82|84|86|88)/.test(no)) return "C";
  const c = no[0]; if ("2356".includes(c)) return "D"; if (c === "1" || c === "7") return "C";
  if (c === "4") return /^(40|42|43|44|45|46|47)/.test(no) && !/^(409|42[1]|44[5]|4[67]|47[1-3])/.test(no) ? (/^(41)/.test(no) ? "D" : "C") : /^41/.test(no) ? "D" : "M";
  return "M";
}
const cptEstTiers = (no) => /^(40|41|42|43|45|46)/.test(no) || /^(471|473)/.test(no);
function cptParsePlan(txt) {
  const out = []; String(txt || "").split("\n").forEach((l) => { const i = l.indexOf("|"); if (i < 1) return; const no = l.slice(0, i).trim(), lib = l.slice(i + 1).trim(); if (no && lib) out.push({ no, lib }); });
  return out;
}
/* Plan actif = plan de la zone (sauf si « planBase:false ») + comptes ajoutés/modifiés/désactivés par l'école (records kind:"compte") */
function cptPlanMap(zone, recs, planBase) {
  const M = new Map(); const add = (no, lib, o) => { M.set(no, { no, lib, classe: no[0], niveau: no.length, sens: cptSens(no), tiers: cptEstTiers(no), actif: true, ...o }); };
  if (planBase !== false && zone) cptParsePlan(zone.plan).forEach((c) => add(c.no, c.lib, { base: true }));
  (recs || []).filter((x) => x && x.kind === "compte" && !x._del).forEach((r) => { const n = String(r.no || "").trim(); if (!n) return; const prev = M.get(n); add(n, r.lib || (prev && prev.lib) || n, { base: !!(prev && prev.base), actif: r.actif !== false, tiers: r.tiers != null ? !!r.tiers : cptEstTiers(n), sens: r.sens || cptSens(n), perso: true, id: r.id }); });
  return M;
}
const cptCompteLib = (plan, no) => { const c = plan && plan.get(no); return c ? c.lib : ""; };
/* Résolution d'un numéro saisi (ex. « 706 ») : retourne le compte du plan s'il existe */
function cptTrouver(plan, no) { return plan.get(String(no).trim()) || null; }

/* ---------- Exercices ---------- */
function cptExercices(recs, moisDebut) {
  const L = (recs || []).filter((x) => x && x.kind === "exercice" && !x._del).sort((a, b) => String(a.debut).localeCompare(String(b.debut)));
  return L;
}
const cptExDe = (exs, date) => exs.find((x) => date >= x.debut && date <= x.fin) || null;
function cptNouvelExercice(annee, moisDebut) { const m = moisDebut || 1; const d = new Date(Date.UTC(annee, m - 1, 1)), f = new Date(Date.UTC(annee + 1, m - 1, 0)); const iso = (x) => x.toISOString().slice(0, 10); return { id: "ex" + annee, kind: "exercice", code: m === 1 ? String(annee) : annee + "-" + (annee + 1), debut: iso(d), fin: iso(f), statut: "ouvert" }; }

/* ---------- Écritures ---------- */
function cptTotaux(p) { let d = 0, k = 0; (p.lignes || []).forEach((l) => { d += cpN(l.d); k += cpN(l.k); }); return { d, k }; }
function cptEquilibre(p, dec) { const t = cptTotaux(p); return Math.abs(t.d - t.k) < cpEps(dec); }
/* Contrôles d'une pièce avant enregistrement : retourne la liste des erreurs (vide = valide) */
function cptValiderPiece(p, plan, exs, dec, opt = {}) {
  const e = []; if (!p.date || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) e.push("Date invalide."); if (!p.jr) e.push("Journal obligatoire."); if (!String(p.lib || "").trim()) e.push("Libellé obligatoire.");
  const L = (p.lignes || []).filter((l) => l.c || cpN(l.d) || cpN(l.k)); if (L.length < 2) e.push("Une écriture comporte au moins deux lignes.");
  L.forEach((l, i) => { const c = plan.get(String(l.c || "").trim()); if (!c) e.push(`Ligne ${i + 1} : compte « ${l.c || ""} » inconnu du plan comptable.`); else if (c.actif === false) e.push(`Ligne ${i + 1} : le compte ${c.no} est désactivé.`);
    else if (!opt.permissif && c.niveau < (opt.minNiv || 3) && !opt.titres) e.push(`Ligne ${i + 1} : le compte ${c.no} est un compte de regroupement ; utilisez un compte de 3 chiffres ou plus.`);
    if (cpN(l.d) < 0 || cpN(l.k) < 0) e.push(`Ligne ${i + 1} : montants négatifs interdits (inversez débit et crédit).`); if (cpN(l.d) && cpN(l.k)) e.push(`Ligne ${i + 1} : une ligne est soit au débit, soit au crédit.`); if (!cpN(l.d) && !cpN(l.k)) e.push(`Ligne ${i + 1} : montant nul.`); });
  if (L.length >= 2 && !cptEquilibre({ lignes: L }, dec)) { const t = cptTotaux({ lignes: L }); e.push(`Écriture déséquilibrée : débit ${cpRound(t.d, dec)} ≠ crédit ${cpRound(t.k, dec)}.`); }
  if (p.date && exs && exs.length) { const x = cptExDe(exs, p.date); if (!x) e.push("Aucun exercice ne couvre cette date : créez l'exercice dans « Clôture et exercices »."); else if (x.statut === "cloture" && !opt.forcer) e.push(`L'exercice ${x.code} est clôturé : écriture refusée.`); }
  if (p.date && opt.gel && p.date <= opt.gel && !opt.forcer) e.push(`La période est verrouillée jusqu'au ${opt.gel}.`);
  return e;
}
function cptLignes(pieces) {
  const out = []; (pieces || []).forEach((p) => { if (!p || p._del) return; (p.lignes || []).forEach((l, i) => { const d = cpN(l.d), k = cpN(l.k); if (!d && !k) return; out.push({ pid: p.id, i, date: p.date, jr: p.jr, num: p.num || "", lib: l.lib || p.lib, ref: p.ref || "", c: String(l.c), d, k, t: l.t || "", lt: l.lt || "", orig: p.orig || "MAN", ex: p.ex || "", st: p.st || "VA" }); }); });
  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : (a.jr + a.num) < (b.jr + b.num) ? -1 : (a.jr + a.num) > (b.jr + b.num) ? 1 : a.i - b.i));
  return out;
}
/* Numérotation continue par journal et exercice : JRN-AAAA-00001 */
function cptNumero(pieces, jr, exCode) { const pre = `${jr}-${exCode}-`; let m = 0; (pieces || []).forEach((p) => { if (p && p.num && p.num.startsWith(pre)) { const n = parseInt(p.num.slice(pre.length), 10); if (n > m) m = n; } }); return pre + String(m + 1).padStart(5, "0"); }
function cptDupliquer(p, date) { return { ...JSON.parse(JSON.stringify(p)), id: undefined, num: "", date: date || p.date, orig: "MAN", st: "BR", lignes: (p.lignes || []).map((l) => ({ ...l, lt: "" })) }; }
function cptExtourne(p, date) { return { ...JSON.parse(JSON.stringify(p)), id: undefined, num: "", date: date || p.date, lib: "Extourne — " + p.lib, orig: "MAN", st: "BR", extourne: p.id, lignes: (p.lignes || []).map((l) => ({ ...l, d: l.k, k: l.d, lt: "" })) }; }

/* ---------- Soldes, balance, grand livre ---------- */
function cptCumul(lignes, f = {}) {
  const M = new Map(); lignes.forEach((l) => {
    if (f.du && l.date < f.du) return; if (f.au && l.date > f.au) return; if (f.jr && l.jr !== f.jr) return; if (f.classes && !f.classes.test(l.c)) return; if (f.tiers && l.t !== f.tiers) return;
    let a = M.get(l.c); if (!a) { a = { d: 0, k: 0 }; M.set(l.c, a); } a.d += l.d; a.k += l.k; }); return M;
}
const cptSolde = (a) => (a ? a.d - a.k : 0);
/* Balance générale : ouverture (avant du), mouvements (du…au), soldes de clôture. Les comptes de gestion ne portent pas de report d'un exercice à l'autre. */
function cptBalance(lignes, plan, o) {
  const { du, au, dec } = o, A = new Map();
  const get = (no) => { let a = A.get(no); if (!a) { a = { no, o: 0, md: 0, mk: 0 }; A.set(no, a); } return a; };
  lignes.forEach((l) => { if (au && l.date > au) return; const a = get(l.c); if (du && l.date < du) { if (/^[1-5]/.test(l.c) || (o.reportGestion && /^[678]/.test(l.c))) a.o += l.d - l.k; } else { a.md += l.d; a.mk += l.k; } });
  const rows = [...A.values()].filter((a) => Math.abs(a.o) >= cpEps(dec) || Math.abs(a.md) >= cpEps(dec) || Math.abs(a.mk) >= cpEps(dec)).sort((x, y) => (x.no < y.no ? -1 : 1)).map((a) => { const fin = a.o + a.md - a.mk; const c = plan.get(a.no);
    return { no: a.no, lib: c ? c.lib : "(compte hors plan)", od: a.o > 0 ? a.o : 0, ok: a.o < 0 ? -a.o : 0, md: a.md, mk: a.mk, cd: a.o > 0 ? a.o + a.md : a.md, ck: a.o < 0 ? -a.o + a.mk : a.mk, fd: fin > 0 ? fin : 0, fk: fin < 0 ? -fin : 0, hors: !c, sens: c ? c.sens : "M" }; });
  return rows;
}
function cptBalTotaux(rows) { const T = { od: 0, ok: 0, md: 0, mk: 0, cd: 0, ck: 0, fd: 0, fk: 0 }; rows.forEach((r) => { Object.keys(T).forEach((k) => { T[k] += r[k]; }); }); return T; }
/* Agrège une balance par préfixe (niveau = nombre de chiffres) */
function cptAgreger(rows, plan, niv) {
  const M = new Map(); rows.forEach((r) => { const k = r.no.slice(0, niv); let a = M.get(k); if (!a) { a = { no: k, lib: (plan.get(k) || {}).lib || "", od: 0, ok: 0, md: 0, mk: 0 }; M.set(k, a); } a.od += r.od; a.ok += r.ok; a.md += r.md; a.mk += r.mk; });
  return [...M.values()].sort((x, y) => (x.no < y.no ? -1 : 1)).map((a) => { const o = a.od - a.ok, fin = o + a.md - a.mk; return { ...a, od: o > 0 ? o : 0, ok: o < 0 ? -o : 0, cd: (o > 0 ? o : 0) + a.md, ck: (o < 0 ? -o : 0) + a.mk, fd: fin > 0 ? fin : 0, fk: fin < 0 ? -fin : 0 }; });
}
/* Grand livre d'un ou plusieurs comptes : solde d'ouverture + lignes triées avec solde progressif */
function cptGrandLivre(lignes, plan, o) {
  const { du, au, de, a: ca, dec, tiers, lettre } = o, G = new Map();
  lignes.forEach((l) => { if (au && l.date > au) return; if (de && l.c < de) return; if (ca && l.c > ca + "\uffff") return; if (o.jr && l.jr !== o.jr) return; if (tiers && l.t !== tiers) return;
    let g = G.get(l.c); if (!g) { g = { no: l.c, ouv: 0, L: [] }; G.set(l.c, g); }
    if (du && l.date < du && (/^[1-5]/.test(l.c))) g.ouv += l.d - l.k; else if (du && l.date < du) return; else g.L.push(l); });
  return [...G.values()].filter((g) => g.L.length || Math.abs(g.ouv) >= cpEps(dec)).sort((x, y) => (x.no < y.no ? -1 : 1)).map((g) => { let s = g.ouv, td = 0, tk = 0; const L = g.L.filter((l) => (lettre === "oui" ? !!l.lt : lettre === "non" ? !l.lt : true)).map((l) => { s += l.d - l.k; td += l.d; tk += l.k; return { ...l, solde: s }; }); const c = plan.get(g.no);
    return { no: g.no, lib: c ? c.lib : "(compte hors plan)", ouv: g.ouv, L, td, tk, fin: g.ouv + td - tk }; });
}

/* ---------- États financiers (modèle de zone) ---------- */
const cpPref = (no, P) => P.some((p) => no.startsWith(p));
/* Valeur d'un ensemble de préfixes à partir des soldes (Map compte → {d,k}) : k=1 ne retient que le côté voulu, compte par compte */
function cptVal(S, pref, side, clip) { let v = 0; S.forEach((a, no) => { if (!cpPref(no, pref)) return; const s = a.d - a.k; v += side === "D" ? (clip ? Math.max(s, 0) : s) : (clip ? Math.max(-s, 0) : -s); }); return v; }
function cptSommer(lines, R, zero, add) {   // totaux : résolus après les lignes de détail, quel que soit l'ordre du modèle
  let reste = lines.filter((l) => l.tot); for (let tour = 0; tour < 8 && reste.length; tour++) { const encore = []; reste.forEach((l) => { if (l.tot.every((r) => R[r])) { const t = zero(); l.tot.forEach((r) => add(t, R[r])); R[l.r] = t; } else encore.push(l); }); reste = encore; }
  reste.forEach((l) => { R[l.r] = zero(); });
}
function cptCalcActif(tpl, S) {
  const R = {}; (tpl.actif || []).forEach((l) => {
    if (l.tot) return; const brut = cptVal(S, l.d || [], "D", !!l.k); const ap = l.a || (l.d || []).flatMap((d) => ["28" + d.slice(1), "29" + d.slice(1)]).filter((x) => /^2[89]/.test(x));
    const amo = ap.length ? cptVal(S, ap, "C", false) : 0; R[l.r] = { brut, amo, net: brut - amo }; });
  cptSommer(tpl.actif || [], R, () => ({ brut: 0, amo: 0, net: 0 }), (t, x) => { t.brut += x.brut; t.amo += x.amo; t.net += x.net; });
  return R;
}
function cptCalcPassif(tpl, S, resN) {
  let Y = 0; S.forEach((a, no) => { if (/^[678]/.test(no) || /^13/.test(no)) Y += a.k - a.d; });   // tous résultats (exercice courant, anciens non affectés, comptes 13)
  const R = {}; (tpl.passif || []).forEach((l) => {
    if (l.tot) return;
    if (l.res) { R[l.r] = { net: resN }; return; }
    R[l.r] = { net: cptVal(S, l.c || [], "C", !!l.k) + (l.rn ? Y - resN : 0) }; });   // rn : résultats antérieurs non encore affectés → report à nouveau
  cptSommer(tpl.passif || [], R, () => ({ net: 0 }), (t, x) => { t.net += x.net; });
  return R;
}
function cptCalcResultat(tpl, F) {
  const R = {}; (tpl.resultat || []).forEach((l) => {
    if (l.f) { const t = String(l.f).replace(/\s/g, "").split("+"); R[l.r] = { net: t.reduce((a, r) => a + (R[r] ? R[r].net : 0), 0) }; return; }
    let v = 0; F.forEach((a, no) => { if (l.p && cpPref(no, l.p)) v += a.k - a.d; if (l.c && cpPref(no, l.c)) v -= a.d - a.k; }); R[l.r] = { net: v }; });
  return R;
}
/* Contexte à une date : soldes cumulés (bilan) et flux de l'exercice (résultat) */
function cptContexte(lignes, tpl, exDebut, au) {
  const S = new Map(), F = new Map(); let resN = 0; lignes.forEach((l) => { if (l.date > au) return; let a = S.get(l.c); if (!a) { a = { d: 0, k: 0 }; S.set(l.c, a); } a.d += l.d; a.k += l.k; if (/^[678]/.test(l.c) && l.date >= exDebut && l.orig !== "CLO") { resN += l.k - l.d; let b = F.get(l.c); if (!b) { b = { d: 0, k: 0 }; F.set(l.c, b); } b.d += l.d; b.k += l.k; } });
  const actif = cptCalcActif(tpl, S), passif = cptCalcPassif(tpl, S, resN), resultat = cptCalcResultat(tpl, F);
  return { S, F, resN, actif, passif, resultat, totA: (actif[(tpl.actif[tpl.actif.length - 1] || {}).r] || {}).net || 0, totP: (passif[(tpl.passif[tpl.passif.length - 1] || {}).r] || {}).net || 0 };
}
/* Comptes ayant un solde mais absents de toute ligne du modèle (alerte « compte non classé ») */
function cptNonClasses(tpl, S) {
  const pf = []; ["actif", "passif"].forEach((k) => (tpl[k] || []).forEach((l) => { (l.d || []).concat(l.c || [], l.a || []).forEach((p) => pf.push(p)); (l.d || []).forEach((d) => { pf.push("28" + d.slice(1), "29" + d.slice(1)); }); }));
  const out = []; S.forEach((a, no) => { if (Math.abs(a.d - a.k) < 1e-6) return; if (/^[678]/.test(no) || /^13/.test(no)) return; if (!pf.some((p) => no.startsWith(p))) out.push(no); }); return out.sort();
}

/* ---------- Tableau des flux de trésorerie (méthode indirecte, guide SYSCOHADA) ---------- */
function cptFlux(lignes, tpl, ex, ctxN, ctxN1) {
  const sv = (C, pref, side, clip) => cptVal(C.S, pref, side || "D", clip !== false);
  const mv = (pref, cote, du, au) => { let v = 0; lignes.forEach((l) => { if (l.date < du || l.date > au) return; if (!cpPref(l.c, pref)) return; v += cote === "D" ? l.d : l.k; }); return v; };
  const du = ex.debut, au = ex.fin, N = ctxN, P = ctxN1 || { S: new Map(), actif: {}, passif: {}, resultat: {} }; const g = (o, r) => (o[r] ? o[r].net : 0);
  const treso = (C) => g(C.actif, "BT") - g(C.passif, "DT");
  const F = {}; F.ZA = treso(P);
  const n654 = sv(N, ["654"], "D", false), n754 = sv(N, ["754"], "C", false);
  F.FA = g(N.resultat, "XD") + n654 - n754 + g(N.resultat, "XF") + g(N.resultat, "TO") + g(N.resultat, "RP") + g(N.resultat, "RQ") + g(N.resultat, "RS");
  const d485 = (C) => sv(C, ["485"], "D"), exC = (C) => sv(C, ["414", "467", "458", "4494", "4751"], "D"), exD = (C) => sv(C, ["404", "481", "482", "467", "4752", "472"], "C");
  F.FB = -((g(N.actif, "BA") - g(P.actif, "BA")) - (d485(N) - d485(P)));
  F.FC = -(g(N.actif, "BB") - g(P.actif, "BB"));
  F.FD = -((g(N.actif, "BG") - g(P.actif, "BG")) - (exC(N) - exC(P)));
  F.FE = (g(N.passif, "DP") - g(P.passif, "DP")) - (exD(N) - exD(P));
  F.ZB = F.FA + F.FB + F.FC + F.FD + F.FE;
  const dFi = sv(N, ["404", "481", "482"], "C") - sv(P, ["404", "481", "482"], "C");
  F.FF = -mv(["21", "251"], "D", du, au); F.FG = -mv(["22", "23", "24", "252"], "D", du, au) + dFi; F.FH = -mv(["26", "27"], "D", du, au);
  F.FI = mv(["821", "822"], "K", du, au) - (d485(N) - d485(P)); F.FJ = mv(["826"], "K", du, au); F.ZC = F.FF + F.FG + F.FH + F.FI + F.FJ;
  F.FK = mv(["101", "102", "103", "104", "105"], "K", du, au); F.FL = mv(["14"], "K", du, au); F.FM = 0; F.FN = -mv(["466"], "D", du, au); F.ZD = F.FK + F.FL + F.FM + F.FN;
  F.FO = mv(["161", "162", "163", "164", "165", "167", "168"], "K", du, au); F.FP = 0; F.FQ = -mv(["16", "17"], "D", du, au); F.ZE = F.FO + F.FP + F.FQ; F.ZF = F.ZD + F.ZE;
  F.ZG = F.ZB + F.ZC + F.ZF; const att = treso(N); F.ZX = att - (F.ZA + F.ZG); F.ZH = att;
  return F;
}

/* ---------- Indicateurs de synthèse (note 34) ---------- */
function cptIndicateurs(ctx) {
  const g = (o, r) => (o[r] ? o[r].net : 0), r = ctx.resultat, a = ctx.actif, p = ctx.passif;
  const fr = g(p, "DF") - g(a, "AZ"), bfr = (g(a, "BK")) - (g(p, "DP")), tr = g(a, "BT") - g(p, "DT");
  return { ca: g(r, "XB"), va: g(r, "XC"), ebe: g(r, "XD"), re: g(r, "XE"), rao: g(r, "XG"), rn: g(r, "XI"), fr, bfr, tr, autonomie: g(p, "DF") ? g(p, "CP") / g(p, "DF") : 0, equilibre: Math.abs(fr - bfr - tr) < 1 };
}

/* ---------- Amortissements ---------- */
const cptJours360 = (a, b) => { const A = new Date(a + "T00:00:00Z"), B = new Date(b + "T00:00:00Z"); return Math.max(0, (B.getUTCFullYear() - A.getUTCFullYear()) * 360 + (B.getUTCMonth() - A.getUTCMonth()) * 30 + (Math.min(30, B.getUTCDate()) - Math.min(30, A.getUTCDate()))); };
function cptCoefDegressif(duree) { return duree <= 4 ? 1.25 : duree <= 6 ? 1.75 : 2.25; }
/* Plan d'amortissement : une ligne par exercice (liste exs triée). mode L (linéaire) | D (dégressif) | N (non amortissable) */
function cptPlanAmort(im, exs, dec) {
  const base = Math.max(0, cpN(im.valeur) - cpN(im.residuelle)), duree = Math.max(1, cpN(im.duree)), out = []; if (im.mode === "N" || !base || !im.date) return out;
  let cumul = Math.max(0, cpN(im.cumulOuv)), vnc0 = cpN(im.valeur);
  const taux = 1 / duree, tD = taux * (im.coef ? cpN(im.coef) : cptCoefDegressif(duree)); let restant = cpN(im.valeur) - cpN(im.residuelle) - cumul; let sortie = im.sortie || "";
  for (const ex of exs) { if (ex.fin < im.date) continue; if (sortie && ex.debut > sortie) break; if (restant <= cpEps(dec)) break;
    const dep = ex.debut > im.date ? ex.debut : im.date, fin = sortie && sortie < ex.fin ? sortie : ex.fin; const j = Math.min(360, cptJours360(dep, fin) + 1);
    let dot; if (im.mode === "D") { const dureeRest = Math.max(0.0001, duree - out.length * 1); const lin = restant / Math.max(1, dureeRest), dg = (cpN(im.valeur) - cumul) * tD; dot = Math.max(lin, dg) * (out.length === 0 ? j / 360 : j / 360); } else dot = base * taux * (j / 360);
    dot = Math.min(restant, cpRound(dot, dec)); cumul += dot; restant -= dot; out.push({ ex: ex.code, debut: ex.debut, fin: ex.fin, base: im.valeur, dotation: dot, cumul, vnc: cpN(im.valeur) - cumul }); }
  return out;
}

/* ---------- Tiers : balance âgée ---------- */
function cptBalanceAgee(lignes, compteCol, au, tranches) {
  const T = new Map(); const tr = tranches || [30, 60, 90, 180]; const ref = new Date(au + "T00:00:00Z");
  lignes.forEach((l) => { if (l.date > au || !l.c.startsWith(compteCol) || l.lt) return; const k = l.t || "(sans tiers)"; let a = T.get(k); if (!a) { a = { t: k, tot: 0, b: tr.map(() => 0).concat([0]), L: [] }; T.set(k, a); }
    const m = l.d - l.k; a.tot += m; const age = Math.floor((ref - new Date(l.date + "T00:00:00Z")) / 864e5); let i = tr.findIndex((x) => age <= x); if (i < 0) i = tr.length; a.b[i] += m; a.L.push(l); });
  return [...T.values()].filter((a) => Math.abs(a.tot) > 1e-6).sort((x, y) => Math.abs(y.tot) - Math.abs(x.tot));
}
/* Lettrage : propose le prochain code A, B … AA ; vérifie l'équilibre des lignes sélectionnées */
function cptProchainLettre(lignes) { const u = new Set(lignes.map((l) => l.lt).filter(Boolean)); let n = 0; for (;;) { n++; let s = "", x = n; while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } if (!u.has(s)) return s; } }

/* ---------- Fiscalité ---------- */
function cptITS(brutAnnuel, tranches, o = {}) { let base = Math.max(0, brutAnnuel - (o.inps || 0)); base = Math.max(0, base * (1 - (o.abattement || 0) / 100)); let it = 0; (tranches || []).forEach(([a, b, t]) => { if (base > a) it += (Math.min(base, b) - a) * t / 100; }); return { base, impot: it }; }
function cptTauxFisc(fisc, code) { const t = ((fisc && fisc.taux) || []).find((x) => x.code === code); return t && t.actif !== false ? Number(t.v) || 0 : 0; }
/* TVA du mois : collectée (4431…4435 créditeur), déductible (445x débiteur), due ou crédit */
function cptTVA(lignes, du, au, zone) {
  const col = zone.tvaCol ? [zone.tvaCol, zone.tvaCol2].filter(Boolean) : [], ded = zone.tvaDed ? [zone.tvaDed, zone.tvaDed.slice(0, 3)] : [];
  let c = 0, d = 0; lignes.forEach((l) => { if (l.date < du || l.date > au) return; if (zone.pays_ohada) { if (/^443/.test(l.c)) c += l.k - l.d; else if (/^445/.test(l.c)) d += l.d - l.k; } else { if (col.some((x) => l.c.startsWith(x))) c += l.k - l.d; else if (ded.some((x) => l.c.startsWith(x))) d += l.d - l.k; } });
  return { collectee: c, deductible: d, due: Math.max(0, c - d), credit: Math.max(0, d - c) };
}

/* ---------- Clôture : écritures de solde des comptes de gestion vers le résultat (131 bénéfice / 139 perte) ---------- */
function cptEcrituresCloture(lignes, ex, zone, plan, dec) {
  const F = new Map(); lignes.forEach((l) => { if (l.date < ex.debut || l.date > ex.fin || !/^[678]/.test(l.c) || l.orig === "CLO") return; let a = F.get(l.c); if (!a) { a = { d: 0, k: 0 }; F.set(l.c, a); } a.d += l.d; a.k += l.k; });
  const L = []; let res = 0; [...F.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).forEach(([no, a]) => { const s = a.d - a.k; if (Math.abs(s) < cpEps(dec)) return; res += -s; if (s > 0) L.push({ c: no, d: 0, k: cpRound(s, dec), lib: "Solde du compte" }); else L.push({ c: no, d: cpRound(-s, dec), k: 0, lib: "Solde du compte" }); });
  if (!L.length) return null; const rc = zone && zone.res ? zone.res : ["131", "139"], cpt = res >= 0 ? rc[0] : rc[1] || rc[0];
  L.push(res >= 0 ? { c: cpt, d: 0, k: cpRound(res, dec), lib: "Résultat de l'exercice (bénéfice)" } : { c: cpt, d: cpRound(-res, dec), k: 0, lib: "Résultat de l'exercice (perte)" });
  return { date: ex.fin, jr: "CLO", lib: `Clôture de l'exercice ${ex.code} — virement du résultat`, lignes: L, orig: "CLO", resultat: cpRound(res, dec) };
}
