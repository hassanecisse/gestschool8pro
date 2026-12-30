/* ======================================================================
   LOT 19 — Page « Paramètres pédagogiques et notation » + type d'évaluation des notes
   Route : #/app/notation  (lecture pour les profils autorisés, modification réservée au directeur)
   Rien n'est enregistré tant que le directeur n'a pas cliqué sur « Enregistrer » (les préréglages
   ne font que remplir le formulaire). Les écoles qui n'ont rien enregistré restent sur le modèle Mali.
   ====================================================================== */

/* ---------- Notes : type d'évaluation (facultatif ; une note sans type compte comme un Devoir) ---------- */
COLL.notes.cols = [...COLL.notes.cols, ["type", "Type", 1]];
COLL.notes.f = ((old) => (cy, c) => {
  const l = old(cy, c), i = l.findIndex((f) => f.name === "note");
  const noms = NOTATION.types.map((t) => t.nom), dev = noms.find((n) => nm(n) === "devoir"), ordre = dev ? [dev, ...noms.filter((n) => n !== dev)] : noms;
  const champ = { name: "type", label: "Type d'évaluation", type: "select", options: ordre.map((n) => [n, n]), hint: "Devoir par défaut. Sert au calcul de la moyenne de la matière selon les réglages de l'école." };
  return i < 0 ? l : [...l.slice(0, i), champ, ...l.slice(i)];
})(COLL.notes.f);
if (typeof IMPORT_SPEC !== "undefined" && IMPORT_SPEC.notes) {
  const sp = IMPORT_SPEC.notes;
  if (!sp.cols.some((c) => c[0] === "type")) sp.cols = [...sp.cols, ["type", "Type d'évaluation", ["type", "type evaluation", "evaluation", "nature"], 0, (v) => { const s = String(v ?? "").trim(), t = notTypeDe(s); return t ? t.nom : s; }]];
}

/* ---------- Page de paramétrage ---------- */
let NF = null;                                   // brouillon du formulaire { cfg, max, passage, echelle_type }
const nfGet = (o, path) => path.split(".").reduce((a, k) => (a === undefined || a === null ? undefined : a[k]), o);
const nfSet = (o, path, v) => { const ks = path.split("."), last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; };
const nfCopie = (x) => JSON.parse(JSON.stringify(x));
const NF_LIB_PER = { TRIMESTRE: "Trimestres (3 périodes)", SEMESTRE: "Semestres (2 périodes)", QUADRI: "Quadrimestres (4 périodes)" };

function nfRender(dis) {
  const c = NF.cfg, d = dis ? "disabled" : "", I = (path, extra = "") => `data-p="${path}" ${extra} ${d}`;
  const rad = (path, val, titre, desc) => `<label class="card" style="display:block;padding:12px 14px;margin:0 0 8px;cursor:pointer;${Number(nfGet(NF, path)) === val ? "border-color:var(--g2)" : ""}"><input type="radio" style="accent-color:#b8892b" name="${path}" value="${val}" data-p="${path}" data-s="1" data-num="1" ${Number(nfGet(NF, path)) === val ? "checked" : ""} ${d}> <b>${titre}</b><div class="mut sm" style="margin:4px 0 0 22px">${desc}</div></label>`;
  const num = (path, label, o = {}) => `<div class="f" style="margin:0"><label>${label}</label><input type="number" step="${o.step || "any"}" min="${o.min ?? 0}" ${o.max !== undefined ? `max="${o.max}"` : ""} value="${esc(nfGet(NF, path) ?? "")}" ${I(path)}></div>`;
  const periodes = `<div class="grid2" style="margin-top:8px">${c.periodes.map((p, i) => `<div class="f" style="margin:0"><label>Nom de la période ${i + 1} <span class="mut sm">(code ${p.id})</span></label><input value="${esc(p.nom)}" maxlength="40" ${I("cfg.periodes." + i + ".nom")}></div>`).join("")}</div>`;
  const types = `<div class="tw"><table class="t"><thead><tr><th>Type d'évaluation</th>${c.mode_matiere === 1 ? "<th>Bloc</th>" : ""}${c.mode_matiere === 2 ? "<th>Poids</th>" : ""}<th></th></tr></thead><tbody>${c.types.map((t, i) => `<tr><td><input style="width:100%;min-width:96px" value="${esc(t.nom)}" maxlength="30" ${I("cfg.types." + i + ".nom")}></td>${c.mode_matiere === 1 ? `<td><select ${I("cfg.types." + i + ".bloc")}><option value="D" ${t.bloc === "D" ? "selected" : ""}>Devoirs</option><option value="C" ${t.bloc === "C" ? "selected" : ""}>Composition</option></select></td>` : ""}${c.mode_matiere === 2 ? `<td><input type="number" step="any" min="0" style="width:90px" value="${esc(t.poids)}" ${I("cfg.types." + i + ".poids")}></td>` : ""}<td>${dis ? "" : `<button type="button" class="btn ghost" data-act="nt-type-del" data-i="${i}" title="Retirer">✕</button>`}</td></tr>`).join("")}</tbody></table></div>${dis ? "" : `<button type="button" class="btn line" data-act="nt-type-add" style="margin-top:8px">+ Ajouter un type</button>`}`;
  const grille = `<div class="tw"><table class="t"><thead><tr><th>À partir de (% de la note maximale)</th><th>Appréciation</th><th></th></tr></thead><tbody>${c.grille.map((r, i) => `<tr><td><input type="number" step="any" min="0" max="100" style="width:110px" value="${esc(r[0])}" ${I("cfg.grille." + i + ".0")}> %</td><td><input style="width:100%;min-width:96px" value="${esc(r[1])}" maxlength="40" ${I("cfg.grille." + i + ".1")}></td><td>${dis ? "" : `<button type="button" class="btn ghost" data-act="nt-gr-del" data-i="${i}" title="Retirer">✕</button>`}</td></tr>`).join("")}</tbody></table></div>`;
  return `
  <div class="card"><h3>Modèle de départ</h3>
    <p class="mut sm" style="margin-top:0">Choisissez le modèle le plus proche de votre système, puis ajustez-le. Le modèle <b>Mali</b> est appliqué tant que rien n'est enregistré. Charger un modèle remplit seulement le formulaire : rien n'est modifié avant « Enregistrer ».</p>
    <div style="display:flex;gap:10px;align-items:end;flex-wrap:wrap"><div class="f" style="margin:0;min-width:min(260px,100%);flex:1"><label>Modèle</label><select id="nt-preset" ${d}>${Object.entries(NOT_LIB_PRESET).map(([k, l]) => `<option value="${k}" ${k === c.preset ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>
      ${dis ? "" : `<button type="button" class="btn line" data-act="nt-preset">Charger ce modèle</button>`}</div>
    <p class="mut sm" style="margin:8px 0 0">Les modèles « France » et « Anglophone » sont des points de départ courants, à vérifier selon la réglementation de votre établissement.</p></div>

  <div class="card"><h3>A. Découpage de l'année et échelle de notes</h3>
    <div class="grid2"><div class="f" style="margin:0"><label>Découpage de l'année</label><select ${I("cfg.type_periodes")} data-s="1">${Object.entries(NF_LIB_PER).map(([k, l]) => `<option value="${k}" ${k === c.type_periodes ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="f" style="margin:0"><label>Barème d'affichage</label><select ${I("echelle_type")}><option value="NOMBRE" ${NF.echelle_type !== "LETTRES" ? "selected" : ""}>Nombre</option><option value="LETTRES" ${NF.echelle_type === "LETTRES" ? "selected" : ""}>Nombre et lettre (A à F)</option></select></div></div>
    ${periodes}
    <div class="grid2" style="margin-top:8px">${num("max", "Note maximale de l'école", { min: 1, max: 1000 })}${num("passage", "Note de passage (moyenne)", { min: 0 })}</div>
    <div class="f" style="margin:8px 0 0;max-width:320px"><label>Décimales affichées</label><select ${I("cfg.decimales")} data-num="1">${[0, 1, 2, 3].map((n) => `<option value="${n}" ${c.decimales === n ? "selected" : ""}>${n}</option>`).join("")}</select><div class="hint">Le classement se fait toujours sur la valeur exacte, jamais sur la valeur arrondie.</div></div>
    <p class="mut sm" style="margin:8px 0 0">⚠ Changez le découpage de l'année en début d'année scolaire : les notes déjà saisies gardent le code de leur période (T1, S1, Q1…).</p></div>

  <div class="card"><h3>B. Calcul de la moyenne d'une matière</h3>
    ${rad("cfg.mode_matiere", 1, "Devoirs + Composition (modèle Mali)", "(Moyenne des devoirs × poids devoirs + note de composition × poids composition) ÷ (somme des poids). S'il n'y a que des devoirs, ou que la composition, on prend uniquement ce qui existe.")}
    ${c.mode_matiere === 1 ? `<div class="grid2" style="margin:0 0 10px 22px">${num("cfg.poids_devoirs", "Poids des devoirs")}${num("cfg.poids_compo", "Poids de la composition")}</div>` : ""}
    ${rad("cfg.mode_matiere", 2, "Moyenne pondérée par type d'évaluation", "Chaque note compte selon le poids de son type (ex. interrogation 0,5 ; devoir 1 ; examen 2).")}
    ${rad("cfg.mode_matiere", 3, "Moyenne simple", "Moyenne arithmétique de toutes les notes de la matière (comportement d'avant la version 19).")}
    ${c.mode_matiere !== 3 ? `<h4 style="margin:14px 0 6px">Types d'évaluation</h4><p class="mut sm" style="margin-top:0">Ils apparaissent dans la saisie des notes. Une note sans type compte comme « Devoir ».</p>${types}` : ""}
    <h4 style="margin:16px 0 6px">Vérifier avec un exemple</h4>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end"><div class="f" style="margin:0"><label>Notes de devoirs (séparées par ;)</label><input id="ap-d" value="12; 14" placeholder="12; 14"></div><div class="f" style="margin:0"><label>Note de composition</label><input id="ap-c" value="15" placeholder="15"></div><div style="padding-bottom:8px">→ moyenne de la matière : <b id="ap-r">—</b></div></div></div>

  <div class="card"><h3>C. Calcul de la moyenne annuelle</h3>
    ${rad("cfg.mode_annuel", 1, "Moyenne des périodes (modèle Mali)", "Moyenne des moyennes de chaque période, en ne comptant que les périodes où l'élève a des notes.")}
    ${rad("cfg.mode_annuel", 2, "Moyenne pondérée des périodes", "Chaque période a un coefficient (ex. T1 = 1, T2 = 1, T3 = 2).")}
    ${c.mode_annuel === 2 ? `<div class="grid2" style="margin:0 0 10px 22px">${c.periodes.map((p, i) => num("cfg.periodes." + i + ".coef", "Coefficient — " + esc(p.nom))).join("")}</div>` : ""}
    ${rad("cfg.mode_annuel", 3, "Cumul de toutes les notes de l'année", "Toutes les notes de l'année sont regroupées par matière (comportement d'avant la version 19).")}
    <p class="mut sm" style="margin:6px 0 0">Le calcul se fait matière par matière, puis la moyenne générale est pondérée par les coefficients des matières. Les matières sans note ne comptent pas.</p></div>

  <div class="card"><h3>D. Appréciations</h3>
    <p class="mut sm" style="margin-top:0">Chaque ligne s'applique à partir de son pourcentage de la note maximale (la plus haute ligne atteinte l'emporte). Sous la note de passage : « ${esc(c.libelle_insuffisant)} ».</p>
    ${dis ? "" : `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><button type="button" class="btn line" data-act="nt-gr-actuelle">Grille actuelle du logiciel</button><button type="button" class="btn line" data-act="nt-gr-mali">Grille malienne classique</button></div>`}
    ${grille}${dis ? "" : `<button type="button" class="btn line" data-act="nt-gr-add" style="margin-top:8px">+ Ajouter une ligne</button>`}
    <div class="grid2" style="margin-top:12px"><div class="f" style="margin:0"><label>Sous la grille, au-dessus de la note de passage</label><input value="${esc(c.libelle_plancher)}" maxlength="40" ${I("cfg.libelle_plancher")}></div><div class="f" style="margin:0"><label>Sous la note de passage</label><input value="${esc(c.libelle_insuffisant)}" maxlength="40" ${I("cfg.libelle_insuffisant")}></div></div>
    <p class="mut sm" style="margin:6px 0 0">Grille actuelle : 80 % Excellent · 70 % Très bien · 60 % Bien · 50 % Assez bien. Grille malienne classique : 80 % Très bien · 70 % Bien · 60 % Assez bien · 50 % Passable.</p></div>

  <div class="card"><h3>E. Décision de fin d'année</h3>
    <p class="mut sm" style="margin-top:0">Condition : moyenne générale annuelle supérieure ou égale à la note de passage.</p>
    <div class="grid2"><div class="f" style="margin:0"><label>Si la condition est remplie</label><input value="${esc(c.admis)}" maxlength="80" ${I("cfg.admis")}></div><div class="f" style="margin:0"><label>Sinon</label><input value="${esc(c.refus)}" maxlength="80" ${I("cfg.refus")}></div></div></div>`;
}

addRoute("app", /^\/app\/notation$/, async (m, e) => {
  const dir = e.profil.role === "DIRECTEUR"; if (!e.acces_modules) return go("/app/abonnement"); if (!(ST.perms.parametres && ST.perms.parametres.read)) return go("/app");
  await chargerNotation(e, true);
  const dis = !dir;
  NF = { cfg: nfCopie(NOTATION), max: Number(e.ecole.echelle_note_max) || 20, passage: Number(e.ecole.echelle_note_passage) || 10, echelle_type: e.ecole.echelle_type === "LETTRES" ? "LETTRES" : "NOMBRE" };
  shellEcole(e, "ecole", "Paramètres pédagogiques et notation", `<div style="max-width:860px;display:grid;grid-template-columns:minmax(0,1fr);gap:18px">
    <div><a class="btn ghost" href="#/app/ecole">← Paramètres de l'école</a></div>
    ${dis ? `<div class="card"><span class="pill essai">Lecture seule</span> <span class="mut">Seul le directeur peut modifier ces paramètres.</span></div>` : ""}
    <form id="nf" style="display:grid;grid-template-columns:minmax(0,1fr);gap:18px"><div id="nfbody" style="display:grid;grid-template-columns:minmax(0,1fr);gap:18px">${nfRender(dis)}</div>
    ${dis ? "" : `<div><button class="btn lg" type="submit">Enregistrer les paramètres pédagogiques</button></div>`}</form></div>`);
  const form = $("#nf"), corps = () => $("#nfbody"), redessiner = () => { corps().innerHTML = nfRender(dis); apercu(); };
  const lire = (el) => {                                       // copie la valeur d'un champ dans le brouillon
    const p = el.dataset.p; if (!p) return;
    if (el.type === "radio" && !el.checked) return;
    let v = el.value; if (el.type === "number" || el.dataset.num) v = v === "" ? "" : Number(v);
    nfSet(NF, p, v);
  };
  const apercu = () => {
    const r = $("#ap-r"); if (!r) return;
    const nb = (s) => String(s).split(/[;,\s]+/).map((x) => x.trim().replace(",", ".")).filter((x) => x !== "").map(Number).filter((x) => Number.isFinite(x));
    const cfg = normNotation(NF.cfg, e.ecole), tD = cfg.types.find((t) => t.bloc === "D"), tC = cfg.types.find((t) => t.bloc === "C");
    const vals = [...nb($("#ap-d").value).map((v) => ({ v, t: tD && tD.nom })), ...nb($("#ap-c").value).map((v) => ({ v, t: tC && tC.nom }))], sauv = NOTATION;
    try { NOTATION = cfg; const res = moySujet(vals); r.textContent = res === null ? "—" : f2(res); } finally { NOTATION = sauv; }
  };
  form.addEventListener("input", (ev) => { const el = ev.target; if (el.dataset && el.dataset.p && el.dataset.s === undefined && el.type !== "radio") { lire(el); NF.cfg.preset = "PERSO"; } if (el.id === "ap-d" || el.id === "ap-c" || (el.dataset && el.dataset.p)) apercu(); });
  form.addEventListener("change", (ev) => {
    const el = ev.target; if (!el.dataset || !el.dataset.p) return; lire(el); NF.cfg.preset = "PERSO";
    if (el.dataset.p === "cfg.type_periodes") { const tp = NF.cfg.type_periodes, anc = NF.cfg.periodes; NF.cfg.periodes = NOT_PERIODES[tp].map(([id, nom]) => ({ id, nom: (anc.find((x) => x.id === id) || {}).nom || nom, coef: (anc.find((x) => x.id === id) || {}).coef ?? 1 })); }
    if (el.dataset.s !== undefined || el.dataset.p === "cfg.type_periodes") redessiner(); else apercu();
  });
  if (!dir) { apercu(); return; }
  ACT["nt-preset"] = () => { const code = $("#nt-preset").value; if (code === "PERSO") { NF.cfg.preset = "PERSO"; redessiner(); return; }
    confirmBox(`Charger le modèle « ${esc(NOT_LIB_PRESET[code])} » ? Les valeurs affichées dans ce formulaire seront remplacées (rien n'est enregistré avant de cliquer sur « Enregistrer »).`, async () => { const p = notationPreset(code); NF = { cfg: p.cfg, max: p.max, passage: p.passage, echelle_type: p.echelle_type }; redessiner(); }, { yes: "Charger le modèle" }); };
  ACT["nt-type-add"] = () => { NF.cfg.types.push({ nom: "", bloc: "D", poids: 1 }); NF.cfg.preset = "PERSO"; redessiner(); };
  ACT["nt-type-del"] = (el) => { if (NF.cfg.types.length <= 1) return toast("Gardez au moins un type d'évaluation.", "bad"); NF.cfg.types.splice(Number(el.dataset.i), 1); NF.cfg.preset = "PERSO"; redessiner(); };
  ACT["nt-gr-add"] = () => { NF.cfg.grille.push(["", ""]); NF.cfg.preset = "PERSO"; redessiner(); };
  ACT["nt-gr-del"] = (el) => { NF.cfg.grille.splice(Number(el.dataset.i), 1); NF.cfg.preset = "PERSO"; redessiner(); };
  ACT["nt-gr-actuelle"] = () => { NF.cfg.grille = NOT_GRILLE_ACTUELLE.map((r) => [...r]); NF.cfg.preset = "PERSO"; redessiner(); };
  ACT["nt-gr-mali"] = () => { NF.cfg.grille = NOT_GRILLE_MALI.map((r) => [...r]); NF.cfg.preset = "PERSO"; redessiner(); };
  apercu();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const c = NF.cfg, max = Number(NF.max), ps = Number(NF.passage), err = [];
    if (!(max > 0 && max <= 1000)) err.push("La note maximale doit être comprise entre 1 et 1000.");
    if (!(ps >= 0 && ps <= max)) err.push("La note de passage doit être comprise entre 0 et la note maximale.");
    c.types.forEach((t, i) => { if (!String(t.nom || "").trim()) err.push(`Type d'évaluation n° ${i + 1} : nom manquant.`); });
    const vus = new Set(); c.types.forEach((t) => { const k = nm(t.nom); if (k && vus.has(k)) err.push(`Le type « ${t.nom} » existe deux fois.`); vus.add(k); });
    if (Number(c.mode_matiere) === 1 && !c.types.some((t) => t.bloc === "C")) err.push("Pour le calcul Devoirs + Composition, prévoyez au moins un type de bloc « Composition / examen ».");
    if (Number(c.mode_matiere) === 1 && !c.types.some((t) => t.bloc === "D")) err.push("Pour le calcul Devoirs + Composition, prévoyez au moins un type de bloc « Devoirs ».");
    c.grille.forEach((r, i) => { if (r[0] === "" || !String(r[1] || "").trim()) err.push(`Appréciation, ligne ${i + 1} : pourcentage et libellé obligatoires.`); });
    if (err.length) return toast(err[0], "bad");
    const cfg = normNotation(c, e.ecole), tp = cfg.type_periodes === "SEMESTRE" ? "SEMESTRE" : "TRIMESTRE";
    const btn = form.querySelector("button[type=submit]"); btn.disabled = true;
    try {
      try { await API.notationSet(cfg); }
      catch (er) { const t = errMsg(er); throw /maj_notation|PGRST202|function/i.test(String(t) + String(er && er.message)) ? new Error("La base de données n'a pas encore reçu la mise à jour « LOT 19 ». Les réglages n'ont pas été enregistrés.") : er; }
      const changeEcole = max !== Number(e.ecole.echelle_note_max) || ps !== Number(e.ecole.echelle_note_passage) || NF.echelle_type !== (e.ecole.echelle_type || "NOMBRE") || tp !== (e.ecole.type_periode || "TRIMESTRE");
      if (changeEcole) await API.updateSchool({ devise_affichage: e.ecole.devise_affichage, echelle_note_max: max, echelle_note_passage: ps, echelle_type: NF.echelle_type, type_periode: tp });
      await chargerNotation(e, true); toast("Paramètres pédagogiques enregistrés", "ok"); route();
    } catch (er) { toast(errMsg(er), "bad"); }
    btn.disabled = false;
  });
});

/* Perméabilité des imports : les codes de période Q1…Q4 (quadrimestres) sont reconnus */
perN = ((old) => (v) => { const s = String(v).toUpperCase().replace(/[^A-Z0-9]/g, ""); if (/^Q([1-4])$/.test(s) && PERIODES.some((p) => p[0] === s)) return s; return old(v); })(perN);
