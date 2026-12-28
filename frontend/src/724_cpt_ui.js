/* ======================================================================
   COMPTABILITÉ (Lot 18) — Écrans : coque commune, tableau de bord, paramètres, plan comptable, clôture
   ====================================================================== */
const CPT = { cy: "", ex: "", q: "", cl: "", jr: "", du: "", au: "" };
const cptM = (v, K) => `${cptFmt(v, K)} ${esc(K.zone.symbole)}`;
const cptOpt = (arr, cur) => arr.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? "selected" : ""}>${esc(l)}</option>`).join("");
const cptAnnee = () => new Date().getFullYear();
/* Chargement consolidé de tous les cycles (lecture seule) */
async function cptChargerTous(e, cycles) {
  const Ks = []; for (const c of cycles) Ks.push(await cptCharger(e, c)); const K = Ks[0];
  const pieces = [].concat(...Ks.map((k, i) => k.pieces.map((p) => ({ ...p, id: i + ":" + p.id, cyc: k.cy })))), exs = [...new Map(Ks.flatMap((k) => k.exs).map((x) => [x.code, x])).values()].sort((a, b) => String(a.debut).localeCompare(String(b.debut)));
  const bons = [].concat(...Ks.map((k, i) => k.stock.filter((p) => p.st !== "BR").map((p) => ({ ...p, id: i + ":" + p.id })).concat(k.auto)));
  return { ...K, ro: true, tous: true, Ks, exs, pieces, stock: [].concat(...Ks.map((k) => k.stock)), auto: [].concat(...Ks.map((k) => k.auto)), rejetees: [].concat(...Ks.map((k) => k.rejetees)), lignes: cptLignes(bons), cy: "ALL" };
}
/* Page comptable : onglets de cycle + « Consolidé », droits du module, chargement des données */
function cptPage(code, titre, build) {
  addRoute("app", new RegExp(`^/app/cpt/${code}$`), async (m, e) => {
    if (!e.acces_modules) return go("/app/abonnement");
    const P = ST.perms[code]; if (!(P && P.read)) return go("/app");
    const cycles = e.cycles.filter((c) => c.est_actif || c.acces), acc = cycles.filter((c) => c.acces);
    if (!cycles.length) return shellEcole(e, code, titre, `<div class="card empty">Aucun cycle actif.</div>`);
    if (CPT.cy !== "ALL" && !cycles.find((c) => c.cycle === CPT.cy)) CPT.cy = (cycles.find((c) => c.cycle === CY_SEL) || cycles[0]).cycle;
    if (CPT.cy === "ALL" && acc.length < 2) CPT.cy = cycles[0].cycle;
    ACT["cp-cy"] = (el) => { CPT.cy = el.dataset.k; CPT.ex = ""; route(); };
    const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === CPT.cy ? "on" : ""}" data-act="cp-cy" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}${acc.length > 1 ? `<button class="tab ${CPT.cy === "ALL" ? "on" : ""}" data-act="cp-cy" data-k="ALL" title="Lecture seule : somme de tous les cycles">Consolidé</button>` : ""}</div>` : "";
    if (CPT.cy !== "ALL" && !cycles.find((c) => c.cycle === CPT.cy).acces) return shellEcole(e, code, titre, `${tabs}<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[CPT.cy]} verrouillé</h3><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
    try {
      const K = CPT.cy === "ALL" ? await cptChargerTous(e, acc.map((c) => c.cycle)) : await cptCharger(e, CPT.cy); K.P = P; K.code = code; K.e = e; CPT.K = K; CPT_E = e;
      const html = await build({ e, P, K, tabs }); if (html != null) shellEcole(e, code, titre, tabs + html);
    } catch (er) { shellEcole(e, code, titre, `${tabs}<div class="card empty">${esc(errMsg(er))}</div>`); }
  });
}
/* Exercice courant (sélection mémorisée, sinon celui qui contient aujourd'hui, sinon le dernier) */
function cptExCur(K) { if (!K.exs.length) return null; return K.exs.find((x) => x.code === CPT.ex) || K.exs.find((x) => aujourdhui() >= x.debut && aujourdhui() <= x.fin) || K.exs[K.exs.length - 1]; }
function cptBarEx(K, extra = "") {
  const ex = cptExCur(K); if (!ex) return `<div class="card" style="border-left:4px solid var(--g1)"><b>Aucun exercice comptable.</b> ${K.ro || !K.P.create ? "" : `<button class="btn sm" data-act="cp-ex-new">${ic("plus")} Créer l'exercice ${cptAnnee()}</button>`}</div>`;
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><div class="f" style="margin:0"><label>Exercice</label><select data-act="cp-ex" data-chg>${cptOpt(K.exs.map((x) => [x.code, `${x.code} (${cptDate(x.debut)} → ${cptDate(x.fin)})${x.statut === "cloture" ? " — clôturé" : ""}`]), ex.code)}</select></div>${extra}<span style="flex:1"></span>${K.ro ? `<span class="pill">Lecture seule — vue consolidée</span>` : ""}</div>`;
}
ACT["cp-ex"] = (el) => { CPT.ex = el.value; route(); };
ACT["cp-f"] = (el) => { CPT[el.dataset.k] = el.value; route(); };
const cptAcct = (K, no) => { const c = K.plan.get(no); return c ? `${esc(no)} — ${esc(c.lib)}` : esc(no); };
function cptPlanOptions(K) { return `<datalist id="cp-plan">${[...K.plan.values()].filter((c) => c.actif !== false && c.niveau >= (K.zone.minNiv || 3)).sort((a, b) => (a.no < b.no ? -1 : 1)).map((c) => `<option value="${esc(c.no)}">${esc(c.lib)}</option>`).join("")}</datalist>`; }

/* Contrôles de cohérence affichés au tableau de bord */
function cptControles(K) {
  const W = [], ex = cptExCur(K); if (!ex) { W.push(["bad", "Aucun exercice comptable n'est créé."]); return W; }
  const man = K.imp, hors = Object.entries(man).filter(([, c]) => c && !K.plan.has(c)); if (hors.length) W.push(["bad", `Imputations automatiques vers des comptes absents du plan : ${hors.map(([s, c]) => `${esc(s)} → ${esc(c)}`).join(" ; ")}. Corrigez-les dans « Paramètres comptables ».`]);
  const brouillons = K.stock.filter((p) => p.st === "BR").length; if (brouillons) W.push(["warn", `${brouillons} écriture(s) en brouillard, non comptabilisées : validez-les dans « Écritures et journaux ».`]);
  if (K.rejetees.length) W.push(["warn", `${K.rejetees.length} opération(s) des autres modules datent d'un exercice déjà clôturé et ne sont pas comptabilisées.`]);
  const c = cptContexte(K.lignes, K.zone.tpl, ex.debut, ex.fin); if (Math.abs(c.totA - c.totP) > cpEps(K.dec)) W.push(["bad", `Bilan déséquilibré de ${cptM(c.totA - c.totP, K)} : vérifiez les écritures d'ouverture et de clôture des exercices précédents.`]);
  const nc = cptNonClasses(K.zone.tpl, c.S); if (nc.length) W.push(["warn", `Comptes non repris par le modèle de bilan : ${nc.slice(0, 12).join(", ")}.`]);
  const prec = K.exs.filter((x) => x.fin < ex.debut && x.statut !== "cloture"); if (prec.length) W.push(["warn", `Exercice(s) antérieur(s) non clôturé(s) : ${prec.map((x) => x.code).join(", ")}. Le résultat n'est pas affecté.`]);
  const hp = new Set(); K.lignes.forEach((l) => { if (!K.plan.has(l.c)) hp.add(l.c); }); if (hp.size) W.push(["warn", `Écritures sur des comptes hors plan : ${[...hp].slice(0, 10).join(", ")}.`]);
  return W;
}
/* ---------- Tableau de bord comptable ---------- */
cptPage("compta", "Comptabilité — tableau de bord", async ({ e, P, K }) => {
  const ex = cptExCur(K), bar = cptBarEx(K); if (!ex) return bar;
  const au = ex.fin < aujourdhui() || ex.statut === "cloture" ? ex.fin : aujourdhui(), C = cptContexte(K.lignes, K.zone.tpl, ex.debut, au), I = cptIndicateurs(C);
  const cum = (re, side) => { let v = 0; C.S.forEach((a, no) => { if (re.test(no)) v += side === "D" ? a.d - a.k : a.k - a.d; }); return v; };
  const treso = cum(/^5[0-8]/, "D") - cum(/^56/, "D") * 0, creances = cum(/^411/, "D"), dettes = cum(/^40/, "C");
  const prod = I.ca || cum(/^70/, "C"), res = C.resN, W = cptControles(K), nbP = K.pieces.filter((p) => p.date >= ex.debut && p.date <= ex.fin).length;
  const mois = []; for (let d = new Date(ex.debut + "T00:00:00Z"); d.toISOString().slice(0, 10) <= ex.fin && mois.length < 24; d.setUTCMonth(d.getUTCMonth() + 1)) mois.push(d.toISOString().slice(0, 7));
  const pm = mois.map((mo) => { let p = 0, c = 0; K.lignes.forEach((l) => { if (l.date.slice(0, 7) !== mo) return; if (/^7/.test(l.c) && l.orig !== "CLO") p += l.k - l.d; else if (/^6/.test(l.c) && l.orig !== "CLO") c += l.d - l.k; }); return { mo, p, c }; }), mx = Math.max(1, ...pm.map((x) => Math.max(x.p, x.c)));
  const grap = `<div class="card"><h3 style="margin-top:0">Produits et charges par mois</h3><div style="display:flex;gap:6px;align-items:flex-end;height:150px;overflow-x:auto">${pm.map((x) => `<div style="flex:1;min-width:34px;text-align:center"><div style="display:flex;gap:2px;align-items:flex-end;height:120px;justify-content:center"><i title="Produits ${cptFmt(x.p, K)}" style="display:block;width:45%;background:var(--g1);height:${Math.round(100 * x.p / mx)}%"></i><i title="Charges ${cptFmt(x.c, K)}" style="display:block;width:45%;background:#8b6a1f;opacity:.55;height:${Math.round(100 * x.c / mx)}%"></i></div><small class="mut">${x.mo.slice(5)}/${x.mo.slice(2, 4)}</small></div>`).join("")}</div><small class="mut"><b style="color:var(--g1)">■</b> Produits &nbsp; <b style="color:#8b6a1f">■</b> Charges</small></div>`;
  const tiles = CPT_MODS.filter(([c]) => c !== "compta" && ST.perms[c] && ST.perms[c].read).map(([c, l, i]) => `<a class="card" href="#/app/cpt/${c}" style="display:flex;gap:10px;align-items:center;text-decoration:none;color:inherit">${ic(i, 22)}<b>${esc(l)}</b></a>`).join("");
  return `${bar}${kpis(kpi("Produits d'exploitation", cptM(prod, K), "Classe 70"), kpi("Résultat de l'exercice", cptM(res, K), res >= 0 ? "Bénéfice" : "Perte"), kpi("Trésorerie", cptM(treso, K), "Caisse, banque, mobile money"), kpi("Créances élèves", cptM(creances, K), "Compte 411"), kpi("Dettes fournisseurs", cptM(dettes, K), "Compte 40"), kpi("Écritures", String(nbP), `Exercice ${esc(ex.code)}`))}
  ${W.length ? `<div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">Points d'attention</h3>${W.map(([t, m]) => `<p style="margin:6px 0;color:${t === "bad" ? "var(--bad)" : "#7a4a00"}">${ic("alert", 16)} ${m}</p>`).join("")}</div>` : `<div class="card" style="margin-bottom:12px"><b style="color:#1d5c38">${ic("check", 16)} Aucune anomalie détectée.</b> Le bilan est équilibré et toutes les imputations sont valides.</div>`}
  ${grap}<h3>Accès rapide</h3><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:10px">${tiles}</div>
  <p class="mut sm" style="margin-top:14px">Référentiel actif : <b>${esc(K.zone.nom)}</b>. Les écritures des encaissements, dépenses et salaires sont générées automatiquement et ne modifient jamais ces modules. <a href="#/app/compta">Ancienne vue simplifiée (V2)</a>.</p>`;
});
/* ---------- Création d'exercice ---------- */
function cptNouvelEx(K) {
  const dernier = K.exs[K.exs.length - 1], an = dernier ? Number(dernier.debut.slice(0, 4)) + 1 : cptAnnee();
  formModal({ title: "Nouvel exercice comptable", intro: "Un exercice dure 12 mois. Il commence le 1ᵉʳ du mois de début d'exercice défini dans les paramètres.", fields: [{ name: "annee", label: "Année de début", type: "number", min: 2000, max: 2100, required: true, value: an }, { name: "mois", label: "Mois de début (1 à 12)", type: "number", min: 1, max: 12, value: K.cfg.moisDebut || 1 }], onSubmit: async (v) => {
    const x = cptNouvelExercice(v.annee, v.mois); if (K.exs.find((y) => y.code === x.code || (x.debut <= y.fin && x.fin >= y.debut))) throw new Error("Cet exercice existe déjà ou chevauche un autre exercice.");
    await cptSauver(K, "cpt_cloture", K.raw.cpt_cloture.concat([x])); CPT.ex = x.code; toast("Exercice créé.", "ok"); route(); } });
}
ACT["cp-ex-new"] = async () => { const K = await cptCharger(CPT_E, CPT.cy); cptNouvelEx(K); };
let CPT_E = null;
/* ---------- Paramètres comptables ---------- */
cptPage("cpt_param", "Paramètres comptables", async ({ e, P, K }) => {
  CPT_E = e; const c = K.cfg, ed = P.update && !K.ro, dis = ed ? "" : "disabled";
  const zones = Object.values(CPT_ZONES).map((z) => [z.id, z.nom]);
  const imp = Object.keys(CPT_IMPUT_DEF).map((s) => `<tr><td>${esc(s)}</td><td><input list="cp-plan" data-ip="${esc(s)}" value="${esc(K.imp[s] || "")}" ${dis} style="width:110px"></td><td class="mut sm">${esc((K.plan.get(K.imp[s]) || {}).lib || "⚠ compte absent du plan")}</td></tr>`).join("");
  const taux = ((K.zone.fisc || {}).taux || []).map((t, i) => `<tr><td>${esc(t.l)}${t.verif ? ' <span class="pill essai" title="À confirmer auprès de l\'administration fiscale">à vérifier</span>' : ""}</td><td><input type="number" step="0.01" data-tx="${i}" value="${t.v}" ${dis} style="width:90px"> ${esc(t.u || "%")}</td><td><label class="chk"><input type="checkbox" data-ta="${i}" ${t.actif !== false ? "checked" : ""} ${dis}> actif</label></td><td class="mut sm">${esc(t.src || "")}</td></tr>`).join("");
  const jr = (c.journaux || []).map((j) => `${j.code}|${j.lib}|${j.cpt || ""}`).join("\n");
  const f = (k, l, v, t = "text", x = "") => `<div class="f"><label>${l}</label><input data-pk="${k}" type="${t}" value="${esc(v ?? "")}" ${dis} ${x}></div>`;
  return `${cptPlanOptions(K)}<div class="card"><h3 style="margin-top:0">Référentiel comptable</h3><p class="mut sm">Par défaut : OHADA — Mali. Choisissez un autre référentiel (OHADA générique, plan comptable français, IFRS, ou personnalisé) : le plan, la devise et le modèle d'états financiers s'adaptent. Tout reste modifiable.</p>
  <div class="grid2"><div class="f"><label>Zone / référentiel</label><select data-pk="zone" ${dis}>${cptOpt(zones, c.zone)}</select></div><div class="f"><label>Norme</label><div class="mut sm">${esc(K.zone.norme)}</div></div>
  ${f("symbole", "Symbole de la devise", K.zone.symbole)}${f("dec", "Décimales (0 pour le FCFA)", K.dec, "number", 'min="0" max="4"')}${f("moisDebut", "Mois de début d'exercice (1 à 12)", c.moisDebut, "number", 'min="1" max="12"')}${f("gel", "Période verrouillée jusqu'au (inclus)", c.gel, "date")}
  <div class="f"><label class="chk"><input type="checkbox" data-pk="engagement" ${c.engagement ? "checked" : ""} ${dis}> Comptabilité d'engagement : constater les frais scolaires dès l'échéance (créances sur élèves, compte 411) au lieu de l'encaissement</label></div>
  <div class="f"><label class="chk"><input type="checkbox" data-pk="planBase" ${c.planBase !== false ? "checked" : ""} ${dis}> Utiliser le plan comptable du référentiel (décocher pour n'utiliser que vos comptes)</label></div></div></div>
  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Identité de l'entité (pour les états financiers)</h3><div class="grid2">${f("i_nif", "N° d'identification fiscale (NIF)", c.identite.nif)}${f("i_rccm", "RCCM / agrément", c.identite.rccm)}${f("i_forme", "Forme juridique", c.identite.forme)}${f("i_activite", "Activité", c.identite.activite)}${f("i_dirigeant", "Dirigeant", c.identite.dirigeant)}</div></div>
  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Comptabilisation automatique — comptes utilisés</h3><p class="mut sm">Chaque opération des autres modules (reçus, dépenses, salaires, remises) est imputée sur ces comptes. Modifiez-les pour suivre votre plan.</p><div class="tw"><table class="t"><thead><tr><th>Nature de l'opération</th><th>Compte</th><th>Libellé du compte</th></tr></thead><tbody>${imp}</tbody></table></div>
  <div class="grid2" style="margin-top:10px">${f("tr_c", "Compte de caisse", c.tres.Caisse)}${f("tr_b", "Compte de banque", c.tres.Banque)}</div></div>
  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Journaux</h3><p class="mut sm">Une ligne par journal : <code>CODE|Libellé|Compte de contrepartie</code></p><textarea data-pk="journaux" rows="${Math.min(12, (c.journaux || []).length + 1)}" style="width:100%;font-family:monospace" ${dis}>${esc(jr)}</textarea></div>
  <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Fiscalité — taux et paramètres</h3><p class="mut sm">Valeurs par défaut du référentiel (Mali : Code général des impôts, Livre de procédures fiscales). Elles sont indicatives : faites-les valider par votre expert-comptable ou la DGI, puis ajustez-les ici.</p><div class="tw"><table class="t"><thead><tr><th>Taxe / cotisation</th><th>Taux</th><th></th><th>Base légale</th></tr></thead><tbody>${taux || `<tr><td colspan="4" class="mut">Aucun taux défini pour ce référentiel.</td></tr>`}</tbody></table></div></div>
  ${ed ? `<div style="margin-top:14px;display:flex;gap:10px;flex-wrap:wrap"><button class="btn" data-act="cp-par-save">${ic("check")} Enregistrer les paramètres</button><button class="btn line" data-act="cp-par-fisc-reset">Rétablir les taux du référentiel</button></div>` : ""}`;
});
ACT["cp-par-save"] = async () => {
  const K = await cptCharger(CPT_E, CPT.cy), g = (k) => document.querySelector(`[data-pk="${k}"]`), v = (k) => { const el = g(k); return el ? (el.type === "checkbox" ? el.checked : el.value.trim()) : ""; };
  const imput = {}; document.querySelectorAll("[data-ip]").forEach((el) => { const s = el.dataset.ip, val = el.value.trim(); if (val && val !== CPT_IMPUT_DEF[s]) imput[s] = val; else if (val && val === CPT_IMPUT_DEF[s]) { /* défaut */ } });
  const zch = v("zone") !== K.cfg.zone;
  const bad = []; document.querySelectorAll("[data-ip]").forEach((el) => { if (el.value.trim() && !K.plan.has(el.value.trim())) bad.push(el.value.trim()); }); const t1 = v("tr_c"), t2 = v("tr_b"); [t1, t2].forEach((x) => { if (x && !K.plan.has(x)) bad.push(x); });
  if (bad.length && !zch) return toast("Compte(s) absent(s) du plan : " + [...new Set(bad)].join(", "), "bad");
  const jl = v("journaux").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((a) => a[0]).map((a) => ({ code: a[0].toUpperCase().slice(0, 6), lib: a[1] || a[0], cpt: a[2] || "" })); if (!jl.length) return toast("Définissez au moins un journal.", "bad");
  const dec = v("dec"); if (dec !== "" && (Number(dec) < 0 || Number(dec) > 4)) return toast("Décimales : 0 à 4.", "bad");
  const mois = Number(v("moisDebut")) || 1; if (mois < 1 || mois > 12) return toast("Mois de début : 1 à 12.", "bad");
  let fiscPerso = K.cfg.fiscPerso; const tx = [...document.querySelectorAll("[data-tx]")]; if (tx.length) { const base = K.zone.fisc; fiscPerso = { ...base, taux: base.taux.map((t, i) => ({ ...t, v: Number(document.querySelector(`[data-tx="${i}"]`).value) || 0, actif: document.querySelector(`[data-ta="${i}"]`).checked, verif: t.verif && Number(document.querySelector(`[data-tx="${i}"]`).value) === t.v })) }; }
  const cfg = { ...K.cfg, id: "cfg", kind: "cfg", zone: v("zone"), symbole: v("symbole"), dec: dec === "" ? null : Number(dec), moisDebut: mois, gel: v("gel"), engagement: !!v("engagement"), planBase: !!v("planBase"), imput, tres: { Caisse: t1 || "5711", Banque: t2 || "521" }, journaux: jl, fiscPerso, identite: { nif: v("i_nif"), rccm: v("i_rccm"), forme: v("i_forme"), activite: v("i_activite"), dirigeant: v("i_dirigeant") } };
  if (cfg.zone !== K.cfg.zone) { cfg.fiscPerso = null; cfg.tplPerso = null; cfg.imput = {}; cfg.tres = { ...((CPT_ZONES[cfg.zone] || {}).tres || { Caisse: "5711", Banque: "521" }) }; cfg.dec = null; cfg.symbole = ""; }
  await cptSauver(K, "cpt_param", K.raw.cpt_param.filter((x) => x.kind !== "cfg").concat([cfg])); toast("Paramètres enregistrés.", "ok"); route();
};
ACT["cp-par-fisc-reset"] = () => confirmBox("Rétablir tous les taux fiscaux du référentiel ?", async () => { const K = await cptCharger(CPT_E, CPT.cy); await cptSauver(K, "cpt_param", K.raw.cpt_param.filter((x) => x.kind !== "cfg").concat([{ ...K.cfg, fiscPerso: null }])); toast("Taux rétablis.", "ok"); route(); });

/* ---------- Plan comptable ---------- */
cptPage("cpt_plan", "Plan comptable", async ({ e, P, K }) => {
  CPT_E = e; const q = nm(CPT.q), cl = CPT.cl, all = [...K.plan.values()].sort((a, b) => (a.no < b.no ? -1 : 1));
  const L = all.filter((c) => (!cl || c.no[0] === cl) && (!q || c.no.startsWith(q) || nm(c.lib).includes(q))), vu = L.slice(0, 500);
  const M = { titre: "Plan comptable", sous: K.zone.nom, fichier: "plan_comptable", cols: [{ k: "no", l: "N° compte", w: 12 }, { k: "lib", l: "Libellé", w: 60 }, { k: "sens", l: "Sens habituel", w: 14 }, { k: "tiers", l: "Tiers", w: 8 }, { k: "src", l: "Origine", w: 14 }, { k: "st", l: "Statut", w: 10 }], rows: L.map((c) => ({ no: c.no, lib: c.lib, sens: { D: "Débiteur", C: "Créditeur", M: "Mixte" }[c.sens] || "", tiers: c.tiers ? "Oui" : "", src: c.base ? "Référentiel" : "Ajouté", st: c.actif === false ? "Désactivé" : "Actif", _c: c.niveau === 1 ? "grp" : "" })) };
  const edit = P.update && !K.ro;
  const body = vu.map((c) => `<tr class="${c.niveau === 1 ? "cp-grp" : ""}" ${c.actif === false ? 'style="opacity:.5"' : ""}><td><b>${esc(c.no)}</b></td><td>${esc(c.lib)}</td><td>${{ D: "Débiteur", C: "Créditeur", M: "Mixte" }[c.sens] || ""}</td><td>${c.tiers ? "Oui" : ""}</td><td>${c.base ? "Référentiel" : '<span class="pill actif">Ajouté</span>'}</td><td>${edit ? `<button class="btn sm line" data-act="cp-cpt-edit" data-no="${esc(c.no)}">${ic("edit", 14)}</button> <button class="btn sm line" data-act="cp-cpt-tog" data-no="${esc(c.no)}">${c.actif === false ? "Activer" : "Désactiver"}</button>` : ""}</td></tr>`).join("");
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><div class="f" style="margin:0"><label>Recherche</label><input data-act="cp-f" data-chg data-k="q" value="${esc(CPT.q)}" placeholder="N° ou libellé"></div><div class="f" style="margin:0"><label>Classe</label><select data-act="cp-f" data-chg data-k="cl">${cptOpt([["", "Toutes"]].concat("123456789".split("").map((x) => [x, "Classe " + x])), CPT.cl)}</select></div><span style="flex:1"></span>${edit && P.create ? `<button class="btn" data-act="cp-cpt-new">${ic("plus")} Nouveau compte</button>` : ""}${cptBarreExport(M, K, { perm: "cpt_plan" })}</div>
  <p class="mut sm">${L.length} compte(s)${L.length > 500 ? " — les 500 premiers sont affichés ; affinez la recherche (l'export contient tout)" : ""}. Les comptes de moins de 3 chiffres sont des regroupements : on n'y passe pas d'écriture.</p>
  <div class="tw"><table class="t cp-t"><thead><tr><th>N°</th><th>Libellé</th><th>Sens</th><th>Tiers</th><th>Origine</th><th></th></tr></thead><tbody>${body || `<tr><td colspan="6" class="mut">Aucun compte.</td></tr>`}</tbody></table></div>`;
});
async function cptCompteForm(c) {
  const K = await cptCharger(CPT_E, CPT.cy), cur = c ? K.plan.get(c) : null;
  formModal({ title: cur ? "Modifier le compte " + cur.no : "Nouveau compte", fields: [{ name: "no", label: "N° de compte (chiffres)", required: true, value: cur ? cur.no : "" }, { name: "lib", label: "Libellé", required: true, value: cur ? cur.lib : "" }, { name: "sens", label: "Sens habituel", type: "select", options: [["D", "Débiteur"], ["C", "Créditeur"], ["M", "Mixte"]], value: cur ? cur.sens : "D" }, { name: "tiers", label: "Compte de tiers (client, fournisseur, personnel…)", type: "checkbox", value: cur ? cur.tiers : false }],
    onSubmit: async (v) => { const no = String(v.no).replace(/\s/g, ""); if (!/^[0-9]{1,12}$/.test(no)) throw new Error("Le numéro ne comporte que des chiffres."); if (!cur && K.plan.has(no)) throw new Error("Ce compte existe déjà."); if (no.length > 1 && !K.plan.has(no.slice(0, -1)) && no.length > 2 && !K.plan.has(no.slice(0, 2))) throw new Error("Le compte doit rattacher à une classe/un compte parent du plan (ex. 7061 sous 706)."); const id = "c" + no, rec = { id, kind: "compte", no, lib: v.lib, sens: v.sens, tiers: !!v.tiers, actif: cur ? cur.actif !== false : true };
      const raw = K.raw.cpt_plan; await cptSauver(K, "cpt_plan", raw.some((x) => x.id === id) ? raw.map((x) => (x.id === id ? { ...x, ...rec } : x)) : raw.concat([rec])); toast("Compte enregistré.", "ok"); route(); } });
}
ACT["cp-cpt-new"] = () => cptCompteForm(null); ACT["cp-cpt-edit"] = (el) => cptCompteForm(el.dataset.no);
ACT["cp-cpt-tog"] = async (el) => { const K = await cptCharger(CPT_E, CPT.cy), no = el.dataset.no, c = K.plan.get(no); if (!c) return; if (c.actif !== false && K.lignes.some((l) => l.c === no)) return;
  const id = "c" + no, raw = K.raw.cpt_plan, rec = { id, kind: "compte", no, lib: c.lib, sens: c.sens, tiers: c.tiers, actif: c.actif === false }; await cptSauver(K, "cpt_plan", raw.some((x) => x.id === id) ? raw.map((x) => (x.id === id ? { ...x, actif: rec.actif } : x)) : raw.concat([rec])); route(); };

/* ---------- Clôture et exercices ---------- */
cptPage("cpt_cloture", "Clôture et exercices", async ({ e, P, K }) => {
  CPT_E = e; const ed = P.update && !K.ro;
  const rows = K.exs.map((x) => { const nb = K.pieces.filter((p) => p.date >= x.debut && p.date <= x.fin).length, C = cptContexte(K.lignes, K.zone.tpl, x.debut, x.fin), dern = x === K.exs[K.exs.length - 1] || !K.exs.some((y) => y.statut === "cloture" && y.debut > x.debut);
    return `<tr><td><b>${esc(x.code)}</b></td><td>${cptDate(x.debut)} → ${cptDate(x.fin)}</td><td>${x.statut === "cloture" ? '<span class="pill ANNULE">Clôturé</span>' : '<span class="pill actif">Ouvert</span>'}</td><td class="r">${nb}</td><td class="r">${cptFmt(C.resN, K)}</td><td>${ed && x.statut !== "cloture" ? `<button class="btn sm" data-act="cp-clore" data-code="${esc(x.code)}">${ic("lock", 14)} Clôturer</button>` : ""}${ed && x.statut === "cloture" && dern ? ` <button class="btn sm line" data-act="cp-rouvrir" data-code="${esc(x.code)}">Rouvrir</button>` : ""}</td></tr>`; }).join("");
  return `<div class="card"><h3 style="margin-top:0">Exercices comptables</h3><p class="mut sm">La clôture fige les écritures automatiques de l'exercice dans le journal, passe l'écriture de virement du résultat (compte 131 bénéfice / 139 perte) et verrouille la période. Le report à nouveau est automatique : la comptabilité est continue d'un exercice à l'autre.</p>${!K.ro && P.create ? `<button class="btn" data-act="cp-ex-new">${ic("plus")} Nouvel exercice</button>` : ""}
  <div class="tw" style="margin-top:12px"><table class="t"><thead><tr><th>Exercice</th><th>Période</th><th>Statut</th><th class="r">Écritures</th><th class="r">Résultat (${esc(K.zone.symbole)})</th><th></th></tr></thead><tbody>${rows || `<tr><td colspan="6" class="mut">Aucun exercice : créez-en un pour commencer à saisir des écritures.</td></tr>`}</tbody></table></div></div>`;
});
ACT["cp-clore"] = async (el) => {
  const K = await cptCharger(CPT_E, CPT.cy), ex = K.exs.find((x) => x.code === el.dataset.code); if (!ex) return;
  const br = K.stock.filter((p) => p.st === "BR" && p.date >= ex.debut && p.date <= ex.fin).length, prec = K.exs.filter((x) => x.fin < ex.debut && x.statut !== "cloture");
  if (prec.length) return toast(`Clôturez d'abord l'exercice ${prec[0].code}.`, "bad"); if (br) return toast(`${br} écriture(s) en brouillard sur l'exercice : validez-les ou supprimez-les avant de clôturer.`, "bad");
  const C = cptContexte(K.lignes, K.zone.tpl, ex.debut, ex.fin); if (Math.abs(C.totA - C.totP) > cpEps(K.dec)) return toast("Le bilan n'est pas équilibré : corrigez les écritures avant de clôturer.", "bad");
  confirmBox(`Clôturer l'exercice <b>${esc(ex.code)}</b> ? Les écritures automatiques seront figées, le résultat (${cptFmt(C.resN, K)} ${esc(K.zone.symbole)}) virera au compte ${C.resN >= 0 ? "131" : "139"} et la période sera verrouillée.`, async () => {
    let st = K.raw.cpt_saisie.slice(); const mats = K.auto.filter((p) => p.date >= ex.debut && p.date <= ex.fin);
    mats.forEach((p) => { const num = cptNumero(st, p.jr, ex.code); st.push({ ...p, id: uid(), num, st: "VA", orig: "AUTO", ex: ex.code, figee: true }); });
    const lignes = cptLignes(st.filter((p) => !p._del && p.st !== "BR")), clo = cptEcrituresCloture(lignes, ex, K.zone, K.plan, K.dec);
    if (clo) st.push({ ...clo, id: uid(), num: cptNumero(st, "CLO", ex.code), st: "VA", ex: ex.code });
    await cptSauver(K, "cpt_saisie", st); const exs = K.raw.cpt_cloture.map((x) => (x.id === ex.id ? { ...x, statut: "cloture", resultat: clo ? clo.resultat : 0, clos_le: aujourdhui() } : x)); await cptSauver(K, "cpt_cloture", exs); toast("Exercice clôturé.", "ok"); route(); }, { title: "Clôture de l'exercice", yes: "Clôturer" });
};
ACT["cp-rouvrir"] = async (el) => {
  const K = await cptCharger(CPT_E, CPT.cy), ex = K.exs.find((x) => x.code === el.dataset.code); if (!ex) return;
  confirmBox(`Rouvrir l'exercice <b>${esc(ex.code)}</b> ? L'écriture de clôture sera supprimée. Les écritures déjà figées restent dans le journal. Cette action est tracée dans la piste d'audit.`, async () => {
    await cptSauver(K, "cpt_saisie", K.raw.cpt_saisie.filter((p) => !(p.orig === "CLO" && p.ex === ex.code))); await cptSauver(K, "cpt_cloture", K.raw.cpt_cloture.map((x) => (x.id === ex.id ? { ...x, statut: "ouvert", clos_le: "" } : x))); toast("Exercice rouvert.", "ok"); route(); }, { yes: "Rouvrir", danger: true });
};
