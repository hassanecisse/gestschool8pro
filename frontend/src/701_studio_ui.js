/* ======================================================================
   LOT 14 — Page « Studio des documents » : choix des modèles, couleurs, polices, en-tête, champs, modèle personnel, aperçu en direct
   ====================================================================== */
let STU = null;
const STU_PALETTES = [["Émeraude", "#1f6f4a", "#b8892b"], ["Bordeaux", "#8a1c3a", "#e0a526"], ["Or & noir", "#b8892b", "#2b2b2b"], ["Marine", "#1d3f72", "#c9a227"], ["Ardoise", "#2f4858", "#d98e04"], ["Prune", "#5b2a6e", "#e0a526"], ["Forêt", "#2d5a27", "#c97b1a"], ["Charbon", "#222222", "#b8892b"]];
const STU_DESC = { 1: ["Institutionnel", "En-tête officiel à 3 colonnes (République, ministère, académie), double cadre, bandeau de titre. Le plus formel."], 2: ["Moderne", "Bandeau de couleur avec logo, tuiles de résultats, appréciations en pastilles. Le plus lisible."], 3: ["Élégant", "Typographie à empattements, filets dorés, logo en filigrane. Sobre et raffiné."] };
const STU_DESC_C = { A: ["Classique", "Bandeau de couleur avec logo, photo à gauche, pied de carte coloré."], B: ["Moderne", "Panneau diagonal de couleur, photo détourée, numéro de matricule en évidence."], C: ["Badge vertical", "Format portrait 54 × 85,6 mm, idéal pour un cordon ou un porte-badge."] };
const STU_CHAMPS = [["photo", "Photo de l'élève"], ["naissance", "Date de naissance"], ["effectif", "Effectif de la classe (rang / effectif)"], ["moyclasse", "Moyennes de la classe et extrêmes"], ["absences", "Absences et retards"], ["decision", "Décision du conseil (fin d'année)"], ["appreciation", "Appréciation du conseil de classe"], ["signatures", "Cadres de signature et cachet"], ["qr", "QR code (vérification du bulletin, portail sur la carte)"], ["barre", "Code-barres du matricule (carte)"], ["tuteur", "Nom du parent / tuteur (carte)"], ["tel", "Téléphone du parent (carte)"]];
const STU_MODELE_BUL = `<!-- Modèle de bulletin personnel — GestSchool Pro -->
<!-- Enregistrez ce fichier, modifiez-le (Word → « Enregistrer au format page web » ou un éditeur de texte), puis importez-le dans le Studio. -->
<!-- Les variables entre doubles accolades sont remplacées automatiquement. Les scripts sont supprimés pour votre sécurité. -->
<!-- Variables : {{ecole}} {{adresse}} {{telephone}} {{email}} {{logo}} {{cachet}} {{annee}} {{date}} {{periode}}
     {{nom}} {{matricule}} {{classe}} {{naissance}} {{sexe}} {{photo}} {{moyenne}} {{rang}} {{effectif}} {{moyenne_classe}}
     {{absences}} {{retards}} {{decision}} {{appreciation}} {{notes}} (tableau des matières) {{qr}} {{code}} -->
<style>
  .m1 { font-family: Georgia, serif; color: #222; }
  .m1 h1 { text-align: center; color: #1f6f4a; margin: 4px 0; font-size: 22px; }
  .m1 .top { display: flex; align-items: center; gap: 12px; border-bottom: 3px double #1f6f4a; padding-bottom: 6px; }
  .m1 .top img { height: 22mm; }
  .m1 .t { text-align: center; font-size: 15px; letter-spacing: 2px; margin: 10px 0; }
  .m1 .info { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 16px; margin-bottom: 8px; }
  .m1 .photo { width: 22mm; height: 28mm; object-fit: cover; float: right; }
</style>
<div class="m1">
  <div class="top"><img src="{{logo}}" alt=""><div><h1>{{ecole}}</h1><div style="text-align:center;font-size:11px">{{adresse}} · {{telephone}}</div></div></div>
  <div class="t">BULLETIN DE NOTES — {{periode}} — {{annee}}</div>
  <img class="photo" src="{{photo}}" alt="">
  <div class="info"><div><b>Nom :</b> {{nom}}</div><div><b>Matricule :</b> {{matricule}}</div><div><b>Classe :</b> {{classe}}</div><div><b>Né(e) le :</b> {{naissance}}</div></div>
  {{notes}}
  <p><b>Moyenne générale :</b> {{moyenne}} &nbsp; <b>Rang :</b> {{rang}} / {{effectif}} &nbsp; <b>Moyenne de la classe :</b> {{moyenne_classe}}</p>
  <p><b>Absences :</b> {{absences}} &nbsp; <b>Retards :</b> {{retards}} &nbsp; {{decision}}</p>
  <p><i>{{appreciation}}</i></p>
  <div style="display:flex;justify-content:space-between;margin-top:14mm"><div>Les parents</div><div style="text-align:center">Le Directeur<br><img src="{{cachet}}" style="height:16mm" alt=""></div></div>
  <div style="width:16mm;height:16mm">{{qr}}</div><small>Code de vérification : {{code}}</small>
</div>
`;
const STU_MODELE_CARTE = `<!-- Modèle de carte personnel — format 85,6 × 54 mm. Variables : {{ecole}} {{logo}} {{annee}} {{nom}} {{matricule}} {{classe}} {{naissance}} {{sexe}} {{tuteur}} {{tel}} {{photo}} {{qr}} {{codebarres}} -->
<style>
  .c1 { font-family: Arial, sans-serif; position: relative; width: 100%; height: 100%; font-size: 8px; }
  .c1 .bar { background: #8a1c3a; color: #fff; padding: 2mm 3mm; display: flex; align-items: center; gap: 2mm; font-weight: 700; font-size: 9px; }
  .c1 .bar img { height: 7mm; background: #fff; border-radius: 1mm; }
  .c1 .ph { position: absolute; left: 3mm; top: 14mm; width: 20mm; height: 25mm; object-fit: cover; }
  .c1 .tx { position: absolute; left: 26mm; top: 14mm; right: 3mm; line-height: 1.5; }
  .c1 .qr { position: absolute; right: 3mm; bottom: 3mm; width: 14mm; height: 14mm; }
</style>
<div class="c1"><div class="bar"><img src="{{logo}}" alt=""> {{ecole}}</div><img class="ph" src="{{photo}}" alt="">
<div class="tx"><b style="font-size:11px">{{nom}}</b><br>Classe : {{classe}}<br>Matricule : {{matricule}}<br>Année {{annee}}</div><div class="qr">{{qr}}</div></div>
`;
function stuImage(file, max) {
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type || "")) return rej(new Error("Choisissez une image (JPG, PNG…)."));
    if (file.size > 5 * 1024 * 1024) return rej(new Error("Image trop lourde : 5 Mo maximum."));
    const im = new Image(), u = URL.createObjectURL(file);
    im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.8)); };
    im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Image illisible.")); }; im.src = u;
  });
}
async function stuEchantillon(e) {
  for (const cy of e.cycles.filter((c) => (c.est_actif || c.acces) && c.cycle !== "PRO").map((c) => c.cycle)) {
    try {
      const D = await chargerCtx(cy, ["eleves", "classes", "matieres", "notes", "presences"]); D.cy = cy;
      const avec = D.eleves.filter((x) => (D.notes || []).some((n) => nm(n.eleve) === nm(x.nom)) && x.classe); if (!avec.length) continue;
      const el = avec[0], per = (PERIODES.find(([p]) => D.notes.some((n) => nm(n.eleve) === nm(el.nom) && n.periode === p)) || ["A"])[0], R = classement(el.classe, D, per), x = R.liste.find((q) => q.e.id === el.id);
      if (x && x.lignes.length) return { D, x, classe: el.classe, per, n: R.n, reel: true, el };
    } catch (_) { /* cycle suivant */ }
  }
  const el = { id: "demo", nom: "TRAORÉ Mariam", matricule: "2026-0001", classe: "6ème A", sexe: "F", naissance: "2013-03-14", tuteur: "Mme TRAORÉ Awa", tel: "+223 70 00 00 00", qr: "DEMOQRDEMOQRDEMOQRDEMOQR" };
  const L = [["Français", 14.5, 4], ["Mathématiques", 16, 4], ["Histoire-Géographie", 12.75, 2], ["Sciences naturelles", 15, 2], ["Anglais", 13.5, 2], ["Éducation civique", 17, 1], ["EPS", 15.5, 1]].map(([matiere, moy, coef]) => ({ matiere, moy, coef }));
  const sc = L.reduce((a, l) => a + l.coef, 0), D = { eleves: [el], classes: [], matieres: [], notes: [], presences: [], cy: "FONDAMENTAL" };
  D.__cs = { [nm(el.classe) + "|T1"]: { moy: 11.9, min: 6.2, max: 16.1, mat: (m) => ({ Français: 11.4, Mathématiques: 10.8 })[m] || 11.5 } };
  return { D, x: { e: el, lignes: L, moyenne: L.reduce((a, l) => a + l.moy * l.coef, 0) / sc, rang: 3 }, classe: el.classe, per: "T1", n: 38, reel: false, el };
}
addRoute("app", /^\/app\/studio$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); if (e.profil.role !== "DIRECTEUR") return go("/app");
  if (!STU || STU.tid !== e.ecole.id) { const o = e.ecole.studio && typeof e.ecole.studio === "object" ? JSON.parse(JSON.stringify(e.ecole.studio)) : {}; STU = { tid: e.ecole.id, cfg: o, vue: "bul", ech: null }; }
  const ech = STU.ech || (STU.ech = await stuEchantillon(e)), C = () => studioCfg({ ecole: { ...e.ecole, studio: STU.cfg } });
  const cfgv = C(), tuile = (cur, k, d, nomAct) => `<button type="button" class="stu-t ${String(cur) === String(k) ? "on" : ""}" data-act="${nomAct}" data-v="${k}"><b>${esc(d[0])}</b><small>${esc(d[1])}</small></button>`;
  const rendu = () => {
    const c = C(), cs = studioCSS(c); let h = "", z = 0.62;
    if (STU.vue === "bul") { h = studioBulletin(e, ech.D, ech.x, ech.classe, ech.per, ech.n, c); }
    else if (STU.vue === "rel") { h = ech.reel ? studioReleve(e, ech.D, ech.x, ech.classe, c) : studioBulletin(e, ech.D, ech.x, ech.classe, ech.per, ech.n, c); }
    else { z = 1.15; const x = { ...ech.el, photo: ech.el.photo || "" }, cv = c.carte === "C"; h = `<div style="display:flex;gap:14px;flex-wrap:wrap;justify-content:center">${studioCarteFace(e, x, c, "r")}${c.verso ? studioCarteFace(e, x, c, "v") : ""}</div>`; }
    $("#stuPv").innerHTML = `${cs}<div style="zoom:${z};${STU.vue === "carte" ? "" : "transform-origin:top left"}">${h}</div>`;
  };
  const maj = () => { STU.dirty = true; rendu(); const d = $("#stuDirty"); if (d) d.hidden = false; };
  const set = (k, v) => { STU.cfg[k] = v; maj(); };
  const champs = STU_CHAMPS.map(([k, l]) => `<label class="stu-ck"><input type="checkbox" data-k="${k}" ${cfgv.champs[k] ? "checked" : ""}> ${esc(l)}</label>`).join("");
  const pal = STU_PALETTES.map(([n, a, b]) => `<button type="button" class="stu-pal" data-act="stu-pal" data-a="${a}" data-b="${b}" title="${esc(n)}"><i style="background:${a}"></i><i style="background:${b}"></i></button>`).join("");
  const pe = cfgv.perso || {}, aperso = (q) => (pe[q] && pe[q].html ? "✔ modèle importé" + (pe[q].fond ? " + image de fond" : "") : "aucun modèle importé");
  shellEcole(e, "ecole", "Studio des documents", `<style>
.stu{display:grid;grid-template-columns:minmax(300px,430px) 1fr;gap:16px;align-items:start}@media(max-width:980px){.stu{grid-template-columns:1fr}}
.stu .card{margin-bottom:14px}.stu-t{display:block;width:100%;text-align:left;border:1.5px solid var(--line);background:var(--card,#fff);border-radius:12px;padding:10px 12px;margin-bottom:8px;cursor:pointer;color:inherit;font:inherit}.stu-t small{display:block;color:var(--mut,#777);margin-top:2px;font-size:12px}.stu-t.on{border-color:var(--g2,#b8892b);box-shadow:0 0 0 2px rgba(184,137,43,.25)}
.stu-pal{display:inline-flex;border:1.5px solid var(--line);border-radius:10px;padding:2px;margin:0 6px 6px 0;cursor:pointer;background:none}.stu-pal i{display:block;width:22px;height:22px}.stu-pal i:first-child{border-radius:7px 0 0 7px}.stu-pal i:last-child{border-radius:0 7px 7px 0}
.stu-ck{display:flex;gap:8px;align-items:center;padding:4px 0}.stu-pv{background:#e9e6dc;border-radius:12px;padding:14px;overflow:auto;max-height:78vh}.stu-vues{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}.stu-vues button.on{background:var(--g2,#b8892b);color:#fff}
.stu-sticky{position:sticky;top:8px}</style>
  <div class="stu"><div>
    <div class="card"><h3 style="margin-top:0">Modèle de bulletin</h3>${[1, 2, 3].map((k) => tuile(cfgv.bul, k, STU_DESC[k], "stu-bul")).join("")}</div>
    <div class="card"><h3 style="margin-top:0">Modèle de carte scolaire</h3>${["A", "B", "C"].map((k) => tuile(cfgv.carte, k, STU_DESC_C[k], "stu-carte")).join("")}<label class="stu-ck"><input type="checkbox" data-k="verso" ${cfgv.verso ? "checked" : ""}> Imprimer le verso (QR code, code-barres, contact d'urgence)</label></div>
    <div class="card"><h3 style="margin-top:0">Couleurs et police</h3><p class="mut sm" style="margin-top:0">Palettes prêtes à l'emploi, ou choisissez vos couleurs.</p>${pal}
      <div class="grid2"><div class="f"><label>Couleur principale</label><input type="color" data-k="c1" value="${esc(hexOk(cfgv.c1, "#1f6f4a"))}"></div><div class="f"><label>Couleur d'accent</label><input type="color" data-k="c2" value="${esc(hexOk(cfgv.c2, "#b8892b"))}"></div></div>
      <div class="f"><label>Police</label><select data-k="police">${Object.entries(STUDIO_FONTS).map(([k, v]) => `<option value="${k}" ${cfgv.police === k ? "selected" : ""}>${esc(v[0])}</option>`).join("")}</select></div></div>
    <div class="card"><h3 style="margin-top:0">En-tête officiel</h3><p class="mut sm" style="margin-top:0">Lignes affichées en haut des bulletins (modèle Institutionnel et titres des autres). Laissez vide pour masquer une ligne.</p>
      ${[["République / pays", 0], ["Devise", 1], ["Ministère", 2], ["Académie d'enseignement de…", 3], ["Centre d'animation pédagogique de…", 4]].map(([l, i]) => `<div class="f"><label>${l}</label><input data-l="${i}" maxlength="90" value="${esc(cfgv.lignes[i] || "")}"></div>`).join("")}
      <label class="stu-ck"><input type="checkbox" data-k="sans_entete" ${cfgv.sans_entete ? "checked" : ""}> Papier à en-tête préimprimé : ne pas imprimer l'en-tête (l'espace est conservé)</label></div>
    <div class="card"><h3 style="margin-top:0">Informations affichées</h3>${champs}</div>
    <div class="card"><h3 style="margin-top:0">Importer mon propre modèle</h3><p class="mut sm" style="margin-top:0">Votre école a déjà ses modèles ? Importez un fichier HTML (enregistré depuis Word ou un éditeur) avec des variables comme <code>{{nom}}</code>, et/ou une image de fond (votre papier à en-tête scanné). Si un modèle est invalide, le modèle intégré est utilisé automatiquement : rien ne casse.</p>
      <label class="stu-ck"><input type="checkbox" data-k="perso_actif" ${cfgv.perso_actif ? "checked" : ""}> Utiliser mes modèles importés à la place des modèles intégrés</label>
      <p class="sm"><b>Bulletin :</b> ${aperso("bul")}<br><button class="btn sm line" data-act="stu-imp" data-q="bul">${ic("upload")} Importer le modèle de bulletin</button> <button class="btn sm line" data-act="stu-fond" data-q="bul">Image de fond</button> <button class="btn sm line" data-act="stu-ex" data-q="bul">Télécharger un exemple</button> <button class="btn sm line" data-act="stu-rm" data-q="bul">Retirer</button></p>
      <p class="sm"><b>Carte :</b> ${aperso("carte")}<br><button class="btn sm line" data-act="stu-imp" data-q="carte">${ic("upload")} Importer le modèle de carte</button> <button class="btn sm line" data-act="stu-fond" data-q="carte">Image de fond</button> <button class="btn sm line" data-act="stu-ex" data-q="carte">Télécharger un exemple</button> <button class="btn sm line" data-act="stu-rm" data-q="carte">Retirer</button></p>
      <input type="file" id="stuF" hidden></div>
  </div><div class="stu-sticky"><div class="card"><div class="stu-vues"><button class="btn sm line ${STU.vue === "bul" ? "on" : ""}" data-act="stu-vue" data-v="bul">Bulletin</button><button class="btn sm line ${STU.vue === "rel" ? "on" : ""}" data-act="stu-vue" data-v="rel">Relevé</button><button class="btn sm line ${STU.vue === "carte" ? "on" : ""}" data-act="stu-vue" data-v="carte">Carte (recto / verso)</button><span style="flex:1"></span><button class="btn sm line" data-act="stu-essai">${ic("print")} Imprimer un essai</button></div>
    <p class="mut sm" style="margin:0 0 8px">${ech.reel ? `Aperçu avec un élève réel : <b>${esc(ech.el.nom)}</b> (${esc(ech.classe)}).` : "Aperçu avec un élève fictif (aucune note saisie pour l'instant)."} Les modifications s'affichent immédiatement.</p>
    <div class="stu-pv" id="stuPv"></div>
    <div style="display:flex;gap:8px;align-items:center;margin-top:12px;flex-wrap:wrap"><button class="btn lg" data-act="stu-save">${ic("check")} Enregistrer pour toute l'école</button><button class="btn line" data-act="stu-reset">Revenir aux réglages d'origine</button><span class="pill essai" id="stuDirty" ${STU.dirty ? "" : "hidden"}>Modifications non enregistrées</span></div>
    <p class="mut sm">Enregistré, le choix s'applique à tous les bulletins, relevés et cartes de l'école, y compris les impressions à l'unité.</p></div></div></div>`);
  rendu();
  const R = $(".stu");
  R.addEventListener("change", (ev) => {
    const t = ev.target, k = t.dataset && t.dataset.k;
    if (k && t.type === "checkbox") { if (STU_CHAMPS.some(([q]) => q === k)) { STU.cfg.champs = { ...(STU.cfg.champs || {}), [k]: t.checked }; maj(); } else set(k, t.checked); }
    else if (k) set(k, t.value);
  });
  R.addEventListener("input", (ev) => { const t = ev.target; if (t.dataset && t.dataset.l !== undefined) { const L = [...cfgv.lignes]; (STU.cfg.lignes ? STU.cfg.lignes : (STU.cfg.lignes = [...cfgv.lignes]))[+t.dataset.l] = t.value; maj(); } else if (t.dataset && t.dataset.k && t.type === "color") set(t.dataset.k, t.value); });
  const refresh = () => { STU.ech = ech; STU.dirty = true; route(); };
  ACT["stu-bul"] = (el) => { STU.cfg.bul = +el.dataset.v; const p = STUDIO_MOD_COL[+el.dataset.v]; if (p && !STU.cfg.c_perso) { STU.cfg.c1 = p[0]; STU.cfg.c2 = p[1]; } STU.vue = "bul"; refresh(); };
  ACT["stu-carte"] = (el) => { STU.cfg.carte = el.dataset.v; const p = STUDIO_MOD_COL[el.dataset.v]; if (p && !STU.cfg.c_perso) { STU.cfg.c1 = p[0]; STU.cfg.c2 = p[1]; } STU.vue = "carte"; refresh(); };
  ACT["stu-pal"] = (el) => { STU.cfg.c1 = el.dataset.a; STU.cfg.c2 = el.dataset.b; STU.cfg.c_perso = true; refresh(); };
  ACT["stu-vue"] = (el) => { STU.vue = el.dataset.v; $$(".stu-vues button[data-act=stu-vue]").forEach((b) => b.classList.toggle("on", b === el)); rendu(); };
  ACT["stu-essai"] = async () => { const c = C(); await precharge(e.ecole); if (STU.vue === "carte") printHTML(`<div class="sprint rcpage">${studioCSS(c)}${studioPagesCartes(e, [{ ...ech.el }], c)}</div>`, { size: "A4", orient: "portrait", margin: "6mm" }); else printHTML(`<div class="sprint">${studioCSS(c)}${studioBulletin(e, ech.D, ech.x, ech.classe, ech.per, ech.n, c)}</div>`, { size: "A4", orient: "portrait", margin: "6mm" }); };
  ACT["stu-save"] = async () => { try { const o = JSON.parse(JSON.stringify(STU.cfg)); delete o.c_perso; await API.updateSchool({ studio: o }); STU = null; toast("Studio enregistré : tous les documents de l'école utilisent ce réglage", "ok"); route(); } catch (er) { toast(er && /TROP_LOURD/.test(er.code || er.message) ? "Modèle personnel trop lourd : réduisez l'image de fond ou le fichier HTML." : errMsg(er), "bad"); } };
  ACT["stu-reset"] = () => confirmBox("Revenir aux réglages d'origine (modèle Institutionnel, carte Classique, vos modèles importés seront retirés) ?", async () => { try { await API.updateSchool({ studio: null }); STU = null; toast("Réglages d'origine rétablis", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } }, { title: "Réinitialiser le Studio", yes: "Réinitialiser", danger: true });
  const choisir = (accept, fn) => { const f = $("#stuF"); f.value = ""; f.accept = accept; f.onchange = async () => { const fi = f.files[0]; if (!fi) return; try { await fn(fi); } catch (er) { toast(er.message || errMsg(er), "bad"); } }; f.click(); };
  ACT["stu-imp"] = (el) => { const q = el.dataset.q; choisir(".html,.htm,.txt,text/html,text/plain", async (fi) => { if (fi.size > 300 * 1024) throw new Error("Fichier trop lourd (300 Ko maximum pour le HTML : mettez les images dans « Image de fond »)."); let t = await fi.text(); if (!/\{\{\s*(nom|matricule)\s*\}\}/i.test(t)) throw new Error("Aucune variable {{nom}} ou {{matricule}} trouvée : téléchargez l'exemple pour voir comment faire."); t = studioNettoyer(t); STU.cfg.perso = { ...(STU.cfg.perso || {}), [q]: { ...((STU.cfg.perso || {})[q] || {}), html: t } }; STU.cfg.perso_actif = true; toast("Modèle importé et nettoyé (scripts retirés)", "ok"); refresh(); }); };
  ACT["stu-fond"] = (el) => { const q = el.dataset.q; choisir("image/*", async (fi) => { const d = await stuImage(fi, q === "bul" ? 1500 : 1100); STU.cfg.perso = { ...(STU.cfg.perso || {}), [q]: { ...((STU.cfg.perso || {})[q] || {}), fond: d } }; if (!STU.cfg.perso[q].html) toast("Image de fond ajoutée : importez aussi le modèle HTML (ou utilisez l'exemple) pour y placer les informations.", "ok"); refresh(); }); };
  ACT["stu-ex"] = (el) => telecharger(el.dataset.q === "bul" ? "Modele_bulletin_exemple.html" : "Modele_carte_exemple.html", el.dataset.q === "bul" ? STU_MODELE_BUL : STU_MODELE_CARTE, "text/html");
  ACT["stu-rm"] = (el) => { if (STU.cfg.perso) { delete STU.cfg.perso[el.dataset.q]; if (!Object.keys(STU.cfg.perso).length) { STU.cfg.perso = null; STU.cfg.perso_actif = false; } } refresh(); };
});
