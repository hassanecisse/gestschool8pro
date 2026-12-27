/* ======================================================================
   LOT 14 — STUDIO DES DOCUMENTS : bulletins, relevés et cartes scolaires premium
   • 3 modèles de bulletin (Institutionnel · Moderne · Élégant) et 3 modèles de carte (Classique · Moderne · Badge vertical), recto + verso
   • Couleurs, police, lignes d'en-tête officielles (Mali par défaut), champs affichés : réglés par l'école, jamais figés
   • Modèle PERSONNEL importé par l'école (HTML + image de fond), nettoyé (aucun script) ; repli automatique sur un modèle intégré
   • Sans réglage enregistré, les modèles par défaut (Institutionnel / Classique) s'appliquent ; le cycle Enseignement technique garde son bulletin spécifique.
   • Aucun nom du logiciel sur les documents officiels : seulement le nom et le logo de l'école.
   ====================================================================== */
const STUDIO_DEF = {
  bul: 1, carte: "A", c1: "#1f6f4a", c2: "#b8892b", police: "sans", verso: true, sans_entete: false,
  lignes: ["RÉPUBLIQUE DU MALI", "Un Peuple – Un But – Une Foi", "MINISTÈRE DE L'ÉDUCATION NATIONALE", "", ""],
  champs: { photo: true, naissance: true, effectif: true, moyclasse: true, absences: true, decision: true, appreciation: true, qr: true, barre: true, tuteur: true, tel: true, signatures: true },
  perso_actif: false, perso: null,
};
const STUDIO_FONTS = { sans: ["Moderne (sans empattement)", "'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif"], serif: ["Élégante (avec empattement)", "Georgia,'Times New Roman',serif"], classique: ["Classique", "'Palatino Linotype',Palatino,'Book Antiqua',serif"], arrondie: ["Arrondie", "Verdana,Geneva,'Trebuchet MS',sans-serif"], sobre: ["Sobre", "Arial,Helvetica,sans-serif"] };
const STUDIO_MOD_COL = { 1: ["#1f6f4a", "#b8892b"], 2: ["#8a1c3a", "#e0a526"], 3: ["#b8892b", "#2b2b2b"], A: ["#1f6f4a", "#b8892b"], B: ["#8a1c3a", "#e0a526"], C: ["#b8892b", "#1f1a0c"] };
const studioCfg = (e) => { const s = e && e.ecole && e.ecole.studio, o = s && typeof s === "object" ? s : {}; return { ...STUDIO_DEF, ...o, champs: { ...STUDIO_DEF.champs, ...(o.champs || {}) }, lignes: STUDIO_DEF.lignes.map((d, i) => ((o.lignes || [])[i] != null ? o.lignes[i] : d)) }; };   /* sans réglage enregistré : modèles par défaut (1 et A) */
const hexOk = (c, d) => (/^#[0-9a-fA-F]{6}$/.test(c || "") ? c : d);
const h32 = (t) => { let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36).toUpperCase().padStart(7, "0").slice(-6); };

/* ---------- Statistiques de classe (mises en cache par jeu de données) ---------- */
function sbClasse(D, classe, per) {
  D.__cs = D.__cs || {}; const k = nm(classe) + "|" + per; if (D.__cs[k]) return D.__cs[k];
  const els = (D.eleves || []).filter((x) => nm(x.classe) === nm(classe)), moys = [], mat = {};
  els.forEach((x) => { const r = moyennesEleve(x.nom, D.notes || [], D.matieres || [], per); if (r.moyenne !== null) moys.push(r.moyenne); r.lignes.forEach((l) => { (mat[nm(l.matiere)] = mat[nm(l.matiere)] || []).push(l.moy); }); });
  const mm = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : null);
  return (D.__cs[k] = { moy: mm(moys), min: moys.length ? Math.min(...moys) : null, max: moys.length ? Math.max(...moys) : null, mat: (m) => mm(mat[nm(m)] || []) });
}
const sbPhotoOk = (x) => /^data:image\/(png|jpe?g|webp);base64,/.test((x && x.photo) || "");
const sbLogo = (s) => (/^data:image\//.test(s.logo || "") || /^https?:/.test(s.logo || "") ? s.logo : "");

/* ---------- Feuille de style commune (chargée avec chaque document) ---------- */
function studioCSS(c) {
  const c1 = hexOk(c.c1, "#1f6f4a"), c2 = hexOk(c.c2, "#b8892b"), f = (STUDIO_FONTS[c.police] || STUDIO_FONTS.sans)[1];
  return `<style>
.sbx{--c1:${c1};--c2:${c2};font-family:${f};color:#1b1b1b;font-size:11.2px;line-height:1.35;width:100%;max-width:200mm;margin:0 auto;box-sizing:border-box;break-after:page;page-break-after:always;position:relative;padding:3mm;background:#fff;overflow:hidden}
.sbx:last-child{break-after:auto;page-break-after:auto}
.sbx *{box-sizing:border-box}.sbx img{max-width:100%}
.sbx .hd{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}.sbx .hd .lg img{height:20mm;max-width:30mm;object-fit:contain}
.sbx .ofc{font-size:9.2px;text-transform:uppercase;letter-spacing:.2px;line-height:1.35;text-align:center}.sbx .ofc i{text-transform:none;font-size:8.6px;display:block;margin-top:1px}
.sbx .nom{font-size:19px;font-weight:800;text-align:center;color:var(--c1);margin:2px 0 0;letter-spacing:.3px}.sbx .sub{text-align:center;font-size:9.4px;color:#555;margin-bottom:4px}
.sbx .ttl{text-align:center;font-weight:800;letter-spacing:1.2px;font-size:13.5px;margin:6px 0 8px;padding:5px 8px;color:#fff;background:var(--c1)}
.sbx .ttl small{display:block;font-weight:500;letter-spacing:.3px;font-size:10.5px;opacity:.92}
.sbx .id{display:grid;grid-template-columns:1fr 1fr 1fr;gap:3px 12px;border:1px solid #cfcfcf;padding:6px 8px;margin-bottom:8px;position:relative}.sbx .id div span{display:block;font-size:8.6px;color:#777;text-transform:uppercase;letter-spacing:.4px}.sbx .id div b{font-size:12px}
.sbx .id .ph{position:absolute;right:6px;top:6px;width:20mm;height:25mm;border:1px solid #bbb;object-fit:cover}.sbx .id.wph{padding-right:26mm}
table.sbt{width:100%;border-collapse:collapse;margin-bottom:7px}table.sbt th{background:var(--c1);color:#fff;font-size:10px;padding:4px 5px;text-align:left}table.sbt td{padding:3.4px 5px;border-bottom:1px solid #e4e4e4}
table.sbt th.c,table.sbt td.c{text-align:center}table.sbt tbody tr:nth-child(even) td{background:rgba(0,0,0,.028)}table.sbt tfoot th{background:#f0f0f0;color:#111;border-top:2px solid var(--c1);font-size:10.5px}
.sbx .bad{color:#b3261e;font-weight:700}.sbx .kp{display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin:6px 0}.sbx .kp div{border:1px solid #d6d6d6;padding:5px 7px;text-align:center}.sbx .kp div span{display:block;font-size:8.4px;color:#777;text-transform:uppercase;letter-spacing:.3px}.sbx .kp div b{font-size:15px;color:var(--c1)}
.sbx .box{border:1px solid #cfcfcf;padding:6px 8px;margin:6px 0;font-size:11px}.sbx .sg{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:8px}.sbx .sg div{border-top:1px solid #777;padding-top:3px;text-align:center;font-size:9.6px;min-height:20mm}.sbx .sg img{height:16mm;max-width:100%;object-fit:contain;display:block;margin:0 auto 2px}
.sbx .vf{display:flex;align-items:center;gap:8px;margin-top:6px;font-size:8.6px;color:#666}.sbx .vf svg{width:15mm;height:15mm}.sbx .wm{position:absolute;left:50%;top:50%;width:105mm;opacity:.055;transform:translate(-50%,-50%);pointer-events:none}
/* Modèle 1 — Institutionnel */
.sb1{border:2.4px double var(--c1);padding:4.5mm}.sb1 .ttl{border-top:2px solid var(--c2);border-bottom:2px solid var(--c2)}.sb1 .hd .l,.sb1 .hd .r{width:38%}
/* Modèle 2 — Moderne */
.sb2{padding:0 0 3mm}.sb2 .band{background:var(--c1);color:#fff;padding:5mm 6mm;display:flex;align-items:center;gap:10px}.sb2 .band img{height:18mm;background:#fff;border-radius:6px;padding:2px}.sb2 .band h1{font-size:19px;margin:0;font-weight:800}.sb2 .band p{margin:1px 0 0;font-size:9.6px;opacity:.9}.sb2 .band .tt{margin-left:auto;text-align:right;font-weight:800;letter-spacing:1px}.sb2 .band .tt small{display:block;font-weight:500;letter-spacing:.2px}
.sb2 .body{padding:0 6mm}.sb2 .mini{font-size:8.6px;text-align:center;color:#666;padding:2px}.sb2 .id{border-radius:8px;border-color:#dcdcdc;background:#fafafa}.sb2 table.sbt th:first-child{border-radius:6px 0 0 0}.sb2 table.sbt th:last-child{border-radius:0 6px 0 0}.sb2 .kp div{border-radius:10px;background:#fff;border:0;box-shadow:0 0 0 1px #e1e1e1,0 3px 8px rgba(0,0,0,.05)}.sb2 .kp div b{font-size:18px}
.sb2 .pill{display:inline-block;padding:1px 8px;border-radius:99px;font-size:9.4px;font-weight:700;background:rgba(0,0,0,.06)}.sb2 .pill.ok{background:#e2f3e8;color:#1c6b3a}.sb2 .pill.no{background:#fbe4e1;color:#a3261b}.sb2 .box{border-radius:8px}
/* Modèle 3 — Élégant */
.sb3{border:1px solid var(--c1);padding:6mm}.sb3 .nom{font-size:23px;font-weight:600;letter-spacing:1.5px;color:#222}.sb3 .rule{height:0;border-top:1px solid var(--c1);border-bottom:3px double var(--c1);margin:4px 30mm 7px;position:relative}.sb3 .ttl{background:none;color:var(--c1);border:0;font-weight:500;font-style:italic;font-size:15px;letter-spacing:2px}.sb3 .ttl small{color:#555;font-style:normal}
.sb3 .id{border:0;border-top:1px solid #aaa;border-bottom:1px solid #aaa}.sb3 table.sbt th{background:none;color:var(--c1);border-bottom:1.6px solid var(--c1);text-transform:uppercase;letter-spacing:.8px;font-size:9.4px}.sb3 table.sbt td{border-bottom:1px solid #ececec}.sb3 table.sbt tbody tr:nth-child(even) td{background:none}.sb3 table.sbt tfoot th{background:none;border-top:1.6px solid var(--c1)}.sb3 .kp div{border:0;border-bottom:2px solid var(--c2)}.sb3 .box{border:0;border-left:3px solid var(--c2);background:#faf8f2;font-style:italic}
.sbx.pers{padding:0}.sbx.pers .pbody{position:relative;padding:8mm}
@media print{.sbx{max-width:none;width:200mm}}
/* Cartes */
.scg{display:grid;gap:5mm;justify-content:center;padding:2mm 0}.scp{break-after:page;page-break-after:always}.scp:last-child{break-after:auto;page-break-after:auto}
.scd{--c1:${c1};--c2:${c2};font-family:${f};position:relative;overflow:hidden;border-radius:3mm;border:.25mm solid #cdb97a;background:#fff;color:#1b1b1b;break-inside:avoid;box-sizing:border-box}.scd *{box-sizing:border-box}
.scd.h{width:85.6mm;height:54mm}.scd.v{width:54mm;height:85.6mm}
.scd .lg{height:8mm;max-width:12mm;object-fit:contain}.scd .ph{object-fit:cover;background:#eee;border:.3mm solid var(--c2)}.scd .qr svg,.scd .br svg{display:block;width:100%;height:100%}
.sA .top{position:absolute;left:0;top:0;right:0;height:11mm;background:var(--c1);color:#fff;display:flex;align-items:center;gap:2mm;padding:0 3mm}.sA .top b{font-size:8.6px;line-height:1.1;text-transform:uppercase;letter-spacing:.2px}.sA .top small{display:block;font-weight:400;font-size:6.6px;opacity:.9;text-transform:none}.sA .top img{background:#fff;border-radius:1mm;padding:.4mm}
.sA .bd{position:absolute;left:3mm;right:3mm;top:13mm;display:flex;gap:3mm}.sA .ph{width:20mm;height:25mm;flex:none}.sA .tx{font-size:7.6px;line-height:1.45}.sA .tx h4{font-size:10.2px;margin:0 0 1mm;color:var(--c1);line-height:1.15}.sA .tx span{color:#777}
.sA .ft{position:absolute;left:0;right:0;bottom:0;height:4.5mm;background:var(--c2);color:#fff;font-size:6.4px;display:flex;align-items:center;justify-content:space-between;padding:0 3mm;font-weight:700;letter-spacing:.3px}.sA .qr{position:absolute;right:3mm;bottom:6.5mm;width:15mm;height:15mm}
.sB .pn{position:absolute;left:0;top:0;bottom:0;width:30mm;background:var(--c1);clip-path:polygon(0 0,100% 0,78% 100%,0 100%)}.sB .ph{position:absolute;left:4mm;top:11mm;width:20mm;height:25mm;border-radius:2mm}.sB .lg{position:absolute;left:4mm;top:3mm;background:#fff;border-radius:1mm;padding:.4mm}.sB .tx{position:absolute;left:34mm;right:3mm;top:4mm;font-size:7.6px;line-height:1.5}.sB .sc{font-size:8.6px;font-weight:800;color:var(--c1);text-transform:uppercase;line-height:1.1}.sB .tx h4{font-size:11.5px;margin:2.2mm 0 1mm;line-height:1.15}.sB .tx span{color:#777}.sB .mt{position:absolute;left:4mm;bottom:3.4mm;color:#fff;font-weight:800;font-size:8.2px;letter-spacing:.5px}.sB .qr{position:absolute;right:3mm;bottom:3mm;width:14mm;height:14mm}.sB .rb{position:absolute;right:0;bottom:0;width:100%;height:1.6mm;background:var(--c2)}
.sC .top{position:absolute;left:0;top:0;right:0;height:23mm;background:var(--c1);color:#fff;text-align:center;padding:2.5mm 2mm;clip-path:ellipse(88% 100% at 50% 0)}.sC .top b{display:block;font-size:7.8px;line-height:1.15;text-transform:uppercase}.sC .top img{background:#fff;border-radius:50%;padding:.5mm;height:9mm;width:9mm;object-fit:contain;margin-bottom:.6mm}
.sC .ph{position:absolute;left:50%;top:15mm;transform:translateX(-50%);width:23mm;height:28mm;border-radius:2mm;border:.6mm solid #fff;box-shadow:0 0 0 .3mm var(--c2)}.sC .tx{position:absolute;left:3mm;right:3mm;top:46mm;text-align:center;font-size:7.6px;line-height:1.45}.sC .tx h4{font-size:10.5px;margin:0 0 .8mm;line-height:1.15;color:var(--c1)}.sC .tx span{color:#777}.sC .ft{position:absolute;left:0;right:0;bottom:0;height:12mm;background:var(--c2);color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:9px;letter-spacing:1px}
.scd .vs{position:absolute;inset:0;padding:3mm;display:flex;flex-direction:column;gap:1.6mm;font-size:6.9px;line-height:1.38}.scd .vs h5{margin:0;font-size:8.2px;color:var(--c1);text-transform:uppercase;letter-spacing:.4px;border-bottom:.3mm solid var(--c2);padding-bottom:.8mm}
.scd .vs .row{display:flex;gap:2.4mm;align-items:center}.scd .vs .qr2{width:19mm;height:19mm;flex:none}.scd .vs .br{width:100%;height:7mm}.scd .vs .sig{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:6.2px;color:#666}.scd .vs .sig img{height:9mm;max-width:22mm;object-fit:contain}
@media print{.scd{-webkit-print-color-adjust:exact;print-color-adjust:exact}.sbx{-webkit-print-color-adjust:exact;print-color-adjust:exact}table.sbt th,.sbx .ttl,.sb2 .band,.scd *{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>`;
}

/* ---------- Nettoyage d'un modèle HTML importé (aucun script, aucune ressource externe) ---------- */
function studioNettoyer(src) {
  const doc = new DOMParser().parseFromString("<body>" + String(src || "").slice(0, 120000), "text/html");
  doc.querySelectorAll("script,iframe,object,embed,link,meta,base,form,input,button,textarea,select,audio,video,frame,frameset,applet,noscript,template").forEach((n) => n.remove());
  const cssOk = (t) => String(t || "").replace(/@import[^;]*;?/gi, "").replace(/expression\s*\(/gi, "x(").replace(/behavior\s*:/gi, "x:").replace(/javascript\s*:/gi, "x:").replace(/url\(\s*(['"]?)(?!data:image\/(png|jpe?g|webp|gif);base64,)[^)]*\)/gi, "none");
  doc.querySelectorAll("style").forEach((s) => { s.textContent = cssOk(s.textContent); });
  doc.body.querySelectorAll("*").forEach((n) => {
    [...n.attributes].forEach((a) => {
      const k = a.name.toLowerCase(), v = a.value.trim();
      if (k.startsWith("on") || k === "srcdoc" || k === "formaction" || k === "ping") n.removeAttribute(a.name);
      else if ((k === "href" || k === "src" || k === "xlink:href" || k === "action" || k === "data" || k === "poster") && !/^(data:image\/(png|jpe?g|webp|gif);base64,|#|\{\{)/i.test(v)) n.removeAttribute(a.name);
      else if (k === "style") n.setAttribute("style", cssOk(v));
    });
  });
  return doc.body.innerHTML;
}
const STUDIO_VIDE = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
function studioSubst(tpl, vars) { return tpl.replace(/\{\{\s*([a-z_0-9]+)\s*\}\}/gi, (m, k) => (k in vars ? vars[k] : "")); }

/* ---------- Données communes d'un bulletin ---------- */
function sbDonnees(e, D, x, classe, per, n) {
  const mx = +e.ecole.echelle_note_max || 20, ps = +e.ecole.echelle_note_passage || 10, nom = x.e.nom;
  const pr = D.presences || [], abs = pr.filter((p) => nm(p.eleve) === nm(nom) && p.statut !== "Retard" && p.statut !== "Justifié").length, ret = pr.filter((p) => nm(p.eleve) === nm(nom) && p.statut === "Retard").length;
  const dec = per === "A" && x.moyenne !== null ? (x.moyenne >= ps ? "Admis(e) en classe supérieure" : "Non admis(e) — à revoir") : "";
  let app = ""; try { app = appreciationAuto(x, D, e, per, n) || ""; } catch (_) { app = ""; }
  const cs = sbClasse(D, classe, per), code = h32([e.ecole.id, x.e.matricule, per, x.moyenne == null ? "" : x.moyenne.toFixed(3), anneeScolaire()].join("|"));
  return { mx, ps, abs, ret, dec, app, cs, code, annee: anneeScolaire() };
}
function sbTableau(e, x, d, c, forme) {
  const ch = c.champs, mc = ch.moyclasse, tp = x.lignes.reduce((a, l) => a + l.moy * l.coef, 0), tc = x.lignes.reduce((a, l) => a + l.coef, 0), cols = 4 + (mc ? 1 : 0) + 1;
  const pill = (l) => (forme === 2 ? `<span class="pill ${l.moy >= d.ps ? "ok" : "no"}">${esc(apprec(l.moy, d.mx, d.ps))}</span>` : esc(apprec(l.moy, d.mx, d.ps)));
  return `<table class="sbt"><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Note /${fmt(d.mx)}</th>${mc ? `<th class="c">Moy. classe</th>` : ""}<th class="c">Points</th><th>Appréciation</th></tr></thead><tbody>${x.lignes.map((l) => { const mcl = mc ? d.cs.mat(l.matiere) : null; return `<tr><td>${esc(l.matiere)}</td><td class="c">${l.coef}</td><td class="c ${l.moy < d.ps ? "bad" : ""}"><b>${fnote(l.moy, e)}</b></td>${mc ? `<td class="c">${mcl === null ? "—" : f2(mcl)}</td>` : ""}<td class="c">${f2(l.moy * l.coef)}</td><td>${pill(l)}</td></tr>`; }).join("") || `<tr><td colspan="${cols}" style="text-align:center;color:#888">Aucune note enregistrée</td></tr>`}</tbody><tfoot><tr><th>Totaux</th><th class="c">${tc || ""}</th><th></th>${mc ? "<th></th>" : ""}<th class="c">${tc ? f2(tp) : ""}</th><th></th></tr></tfoot></table>`;
}
function sbBlocs(e, x, d, c, n, perT) {
  const ch = c.champs, s = e.ecole;
  const kp = `<div class="kp"><div><span>Moyenne générale</span><b>${x.moyenne === null ? "—" : fnote(x.moyenne, e)}</b></div><div><span>Rang</span><b>${x.rang ? x.rang + (ch.effectif ? " / " + n : "") : "—"}</b></div>${ch.moyclasse ? `<div><span>Moyenne de la classe</span><b>${d.cs.moy === null ? "—" : f2(d.cs.moy)}</b></div><div><span>Plus forte · plus faible</span><b style="font-size:12.5px">${d.cs.max === null ? "—" : f2(d.cs.max) + " · " + f2(d.cs.min)}</b></div>` : `<div><span>Appréciation</span><b style="font-size:12.5px">${x.moyenne === null ? "—" : esc(apprec(x.moyenne, d.mx, d.ps))}</b></div><div><span>Effectif classé</span><b>${n}</b></div>`}</div>`;
  const ln = [ch.absences ? `Absences : <b>${d.abs}</b> · Retards : <b>${d.ret}</b>` : "", ch.decision && d.dec ? `Décision du conseil : <b>${esc(d.dec)}</b>` : ""].filter(Boolean).join(" &nbsp;·&nbsp; ");
  const bx = (ln ? `<div class="box">${ln}</div>` : "") + (ch.appreciation && d.app ? `<div class="box"><b>Appréciation du conseil de classe :</b> ${esc(d.app)}</div>` : "");
  const qr = ch.qr ? `<div class="vf">${qrSvg(`GSP|${x.e.matricule || ""}|${perT}|${d.annee}|${d.code}`, { px: 0, marge: 0 })}<span>Code de vérification : <b>${d.code}</b><br>Document généré le ${dt(aujourdhui())}</span></div>` : "";
  const sg = ch.signatures ? `<div class="sg"><div>Les parents / le tuteur</div><div>Le professeur principal</div><div>${s.cachet ? `<img src="${esc(s.cachet)}" alt="">` : ""}Le Directeur</div></div>` : "";
  return kp + bx + sg + qr;
}
function sbEntete(e, c, titre, sous, forme) {
  const s = e.ecole, L = c.lignes, lg = sbLogo(s), coord = [[s.adresse, s.ville].filter(Boolean).join(", "), s.telephone, s.email_contact].filter(Boolean).join(" · ");
  if (c.sans_entete) return `<div style="height:${forme === 2 ? 4 : 30}mm"></div><div class="ttl" style="${forme === 3 ? "" : ""}">${titre}<small>${sous}</small></div>`;
  const gauche = [L[2], L[3], L[4]].filter(Boolean).map(esc).join("<br>"), droite = [L[0] ? `<b>${esc(L[0])}</b>` : "", L[1] ? `<i>${esc(L[1])}</i>` : ""].join("");
  if (forme === 2) return `<div class="band">${lg ? `<img src="${esc(lg)}" alt="">` : ""}<div><h1>${esc(s.nom_ecole)}</h1><p>${esc(coord)}</p></div><div class="tt">${titre}<small>${sous}</small></div></div><div class="mini">${[L[0], L[2]].filter(Boolean).map(esc).join(" — ")}</div>`;
  if (forme === 3) return `${lg ? `<img class="wm" src="${esc(lg)}" alt="">` : ""}<div style="text-align:center;font-size:8.8px;letter-spacing:1.6px;text-transform:uppercase;color:#666">${[L[0], L[2]].filter(Boolean).map(esc).join(" · ")}</div>${lg ? `<div style="text-align:center;margin:3px 0"><img src="${esc(lg)}" style="height:17mm" alt=""></div>` : ""}<div class="nom">${esc(s.nom_ecole)}</div><div class="sub">${esc(coord)}</div><div class="rule"></div><div class="ttl">${titre}<small>${sous}</small></div>`;
  return `<div class="hd"><div class="l ofc">${gauche}</div><div class="lg">${lg ? `<img src="${esc(lg)}" alt="">` : ""}</div><div class="r ofc">${droite}</div></div><div class="nom">${esc(s.nom_ecole)}</div><div class="sub">${esc(coord)}</div><div class="ttl">${titre}<small>${sous}</small></div>`;
}
function sbIdentite(x, classe, n, c, d) {
  const ch = c.champs, ph = ch.photo && sbPhotoOk(x.e);
  return `<div class="id ${ph ? "wph" : ""}"><div><span>Nom et prénoms</span><b>${esc(x.e.nom)}</b></div><div><span>Matricule</span><b>${esc(x.e.matricule || "—")}</b></div><div><span>Classe</span><b>${esc(classe)}</b></div>${ch.naissance ? `<div><span>Né(e) le</span><b>${x.e.naissance ? dt(x.e.naissance) : "—"}</b></div>` : ""}<div><span>Sexe</span><b>${x.e.sexe === "F" ? "Féminin" : x.e.sexe === "M" ? "Masculin" : "—"}</b></div><div><span>Année scolaire</span><b>${esc(d.annee)}</b></div>${ph ? `<img class="ph" src="${esc(x.e.photo)}" alt="">` : ""}</div>`;
}

/* ---------- Bulletin d'un élève selon le modèle choisi ---------- */
function studioBulletin(e, D, x, classe, per, n, c) {
  const d = sbDonnees(e, D, x, classe, per, n), forme = [1, 2, 3].includes(+c.bul) ? +c.bul : 1, titre = "BULLETIN DE NOTES", sous = `${esc(perLib(per))} — ${esc(d.annee)}`;
  const pers = studioPersoRendu(e, c, "bul", { x, classe, n, d, per });
  if (pers) return pers;
  const corps = `${sbIdentite(x, classe, n, c, d)}${sbTableau(e, x, d, c, forme)}${sbBlocs(e, x, d, c, n, per)}`;
  return `<section class="sbx sb${forme}">${sbEntete(e, c, titre, sous, forme)}${forme === 2 ? `<div class="body">${corps}</div>` : corps}</section>`;
}
function studioReleve(e, D, x, classe, c) {
  const forme = [1, 2, 3].includes(+c.bul) ? +c.bul : 1, mx = +e.ecole.echelle_note_max || 20, ps = +e.ecole.echelle_note_passage || 10, d = sbDonnees(e, D, x, classe, "A", 0);
  const ms = noms((D.notes || []).filter((q) => nm(q.eleve) === nm(x.e.nom)), "matiere"), cell = (mat, p) => moyennesEleve(x.e.nom, D.notes.filter((q) => nm(q.matiere) === nm(mat)), D.matieres, p).moyenne;
  const an = moyennesEleve(x.e.nom, D.notes, D.matieres, "A"), pm = PERIODES.map(([p]) => moyennesEleve(x.e.nom, D.notes, D.matieres, p).moyenne);
  const tb = `<table class="sbt"><thead><tr><th>Matière</th>${PERIODES.map(([, l]) => `<th class="c">${esc(l)}</th>`).join("")}<th class="c">Année</th></tr></thead><tbody>${ms.map((mat) => `<tr><td>${esc(mat)}</td>${PERIODES.map(([p]) => `<td class="c">${f2(cell(mat, p))}</td>`).join("")}<td class="c"><b>${f2(cell(mat, "A"))}</b></td></tr>`).join("") || `<tr><td colspan="${PERIODES.length + 2}" style="text-align:center;color:#888">Aucune note</td></tr>`}</tbody><tfoot><tr><th>Moyenne générale /${fmt(mx)}</th>${pm.map((v) => `<th class="c ${v !== null && v < ps ? "bad" : ""}">${f2(v)}</th>`).join("")}<th class="c">${f2(an.moyenne)}</th></tr></tfoot></table>`;
  const sg = c.champs.signatures ? `<div class="sg"><div>Les parents / le tuteur</div><div></div><div>${e.ecole.cachet ? `<img src="${esc(e.ecole.cachet)}" alt="">` : ""}Le Directeur</div></div>` : "";
  const corps = `${sbIdentite(x, classe, 0, c, d)}${tb}${sg}`;
  return `<section class="sbx sb${forme}">${sbEntete(e, c, "RELEVÉ DE NOTES", esc(d.annee), forme)}${forme === 2 ? `<div class="body">${corps}</div>` : corps}</section>`;
}

/* ---------- Modèle personnel importé ---------- */
function studioPersoRendu(e, c, quoi, ctx) {
  const p = c.perso_actif && c.perso && c.perso[quoi]; if (!p || !p.html) return "";
  try {
    const s = e.ecole, x = ctx.x, v = { ecole: esc(s.nom_ecole), adresse: esc([s.adresse, s.ville].filter(Boolean).join(", ")), telephone: esc(s.telephone || ""), email: esc(s.email_contact || ""), logo: sbLogo(s) || STUDIO_VIDE, cachet: s.cachet || STUDIO_VIDE, annee: esc(anneeScolaire()), date: esc(dt(aujourdhui())) };
    if (quoi === "bul") {
      const d = ctx.d; Object.assign(v, { nom: esc(x.e.nom), matricule: esc(x.e.matricule || ""), classe: esc(ctx.classe), naissance: x.e.naissance ? esc(dt(x.e.naissance)) : "", sexe: esc(x.e.sexe === "F" ? "Féminin" : x.e.sexe === "M" ? "Masculin" : ""), periode: esc(perLib(ctx.per)), moyenne: x.moyenne === null ? "" : esc(fnote(x.moyenne, e)), rang: x.rang ? String(x.rang) : "", effectif: String(ctx.n), moyenne_classe: d.cs.moy === null ? "" : f2(d.cs.moy), absences: String(d.abs), retards: String(d.ret), decision: esc(d.dec), appreciation: esc(d.app), code: d.code, photo: sbPhotoOk(x.e) ? x.e.photo : STUDIO_VIDE, notes: sbTableau(e, x, d, { ...c, champs: { ...c.champs } }, 1), qr: qrSvg(`GSP|${x.e.matricule || ""}|${ctx.per}|${d.annee}|${d.code}`, { px: 0, marge: 0 }) });
    } else {
      const x = ctx.x; Object.assign(v, { nom: esc(x.nom), matricule: esc(x.matricule || ""), classe: esc(x.classe || ""), naissance: x.naissance ? esc(dt(x.naissance)) : "", sexe: esc(x.sexe === "F" ? "Féminin" : x.sexe === "M" ? "Masculin" : ""), tuteur: esc(x.tuteur || ""), tel: esc(x.tel || ""), photo: sbPhotoOk(x) ? x.photo : STUDIO_VIDE, qr: x.qr ? qrSvg(lienQR(e, x), { px: 0, marge: 0 }) : "", codebarres: x.matricule ? code128Svg(x.matricule, { haut: 30 }) : "" });
    }
    const fond = p.fond && /^data:image\/(png|jpe?g|webp);base64,/.test(p.fond) ? `background-image:url(${p.fond});background-size:100% 100%;background-repeat:no-repeat;` : "";
    return `<section class="sbx pers" style="${fond}${quoi === "bul" ? "min-height:276mm" : ""}"><div class="pbody">${studioSubst(studioNettoyer(p.html), v)}</div></section>`;
  } catch (_) { return ""; }
}

/* ---------- Cartes scolaires ---------- */
function studioCarteFace(e, x, c, face) {
  const s = e.ecole, ch = c.champs, f = ["A", "B", "C"].includes(c.carte) ? c.carte : "A", lg = sbLogo(s), ph = ch.photo && sbPhotoOk(x), annee = anneeScolaire(), v = f === "C", L = c.lignes;
  if (c.perso_actif && c.perso && c.perso.carte && c.perso.carte.html) { const p = studioPersoRendu(e, c, "carte", { x }); if (p) return `<div class="scd h"><div style="position:absolute;inset:0;overflow:hidden">${p.replace('class="sbx pers" style="', 'class="pers" style="width:100%;height:100%;display:block;')}</div></div>`; }
  const qr = x.qr ? qrSvg(lienQR(e, x), { px: 0, marge: 0 }) : "", bar = x.matricule ? code128Svg(x.matricule, { haut: 30 }) : "";
  if (face === "v") {
    const urgence = [ch.tuteur && x.tuteur ? `Parent / tuteur : <b>${esc(x.tuteur)}</b>` : "", ch.tel && x.tel ? `Tél. : <b>${esc(x.tel)}</b>` : ""].filter(Boolean).join("<br>");
    return `<div class="scd ${v ? "v" : "h"}"><div class="vs"><h5>${esc(s.nom_ecole)}</h5><div class="row">${ch.qr && qr ? `<div class="qr2">${qr}</div>` : ""}<div>${ch.qr && qr ? "Scannez ce code pour accéder au <b>portail parents</b> (mot de passe personnel).<br>" : ""}${urgence ? `<span style="color:#666">Urgence :</span><br>${urgence}` : ""}</div></div>${ch.barre && bar ? `<div class="br">${bar}</div><div style="text-align:center;font-family:monospace;font-size:7px;letter-spacing:1.5px">${esc(x.matricule)}</div>` : ""}<div style="font-size:6.2px;color:#555">Cette carte est strictement personnelle. En cas de perte ou de découverte, merci de la rapporter à l'établissement${s.telephone ? " ou d'appeler le " + esc(s.telephone) : ""}${s.adresse || s.ville ? " — " + esc([s.adresse, s.ville].filter(Boolean).join(", ")) : ""}.</div><div class="sig"><span>Valable : année ${esc(annee)}</span>${s.cachet ? `<img src="${esc(s.cachet)}" alt="">` : "<span>Le Directeur</span>"}</div></div></div>`;
  }
  const info = `<h4>${esc(x.nom)}</h4><span>Classe :</span> <b>${esc(x.classe || "—")}</b><br>${ch.naissance && x.naissance ? `<span>Né(e) le :</span> ${esc(dt(x.naissance))}<br>` : ""}<span>Matricule :</span> <b>${esc(x.matricule || "—")}</b>${ch.tuteur && x.tuteur && !c.verso ? `<br><span>Parent :</span> ${esc(x.tuteur)}` : ""}${ch.tel && x.tel && !c.verso ? `<br><span>Tél. :</span> ${esc(x.tel)}` : ""}`;
  const qrRecto = !c.verso && ch.qr && qr ? `<div class="qr">${qr}</div>` : "";
  if (f === "B") return `<div class="scd h sB"><div class="pn"></div>${lg ? `<img class="lg" src="${esc(lg)}" alt="" style="height:7mm;max-width:11mm;object-fit:contain">` : ""}${ph ? `<img class="ph" src="${esc(x.photo)}" alt="">` : ""}<div class="mt">${esc(annee)}</div><div class="tx"><div class="sc">${esc(s.nom_ecole)}</div><div style="font-size:6.6px;color:#666">CARTE D'ÉLÈVE</div>${info}</div>${qrRecto}<div class="rb"></div></div>`;
  if (f === "C") return `<div class="scd v sC"><div class="top">${lg ? `<img src="${esc(lg)}" alt="">` : ""}<b>${esc(s.nom_ecole)}</b></div>${ph ? `<img class="ph" src="${esc(x.photo)}" alt="">` : ""}<div class="tx">${info.replace(/<h4>/, "<h4>")}</div><div class="ft">ÉLÈVE · ${esc(annee)}</div>${!c.verso && ch.qr && qr ? `<div style="position:absolute;right:2mm;bottom:13mm;width:12mm;height:12mm">${qr}</div>` : ""}</div>`;
  return `<div class="scd h sA"><div class="top">${lg ? `<img class="lg" src="${esc(lg)}" alt="">` : ""}<b>${esc(s.nom_ecole)}<small>${esc([L[2]].filter(Boolean).join(" ") || "Carte d'élève")} — ${esc(annee)}</small></b></div><div class="bd">${ph ? `<img class="ph" src="${esc(x.photo)}" alt="">` : `<div class="ph"></div>`}<div class="tx">${info}</div></div>${qrRecto}<div class="ft"><span>CARTE SCOLAIRE</span><span>${esc(annee)}</span></div></div>`;
}
/* Pages : recto puis verso en miroir (impression recto-verso, retournement sur le bord long) */
function studioPagesCartes(e, L, c) {
  const f = ["A", "B", "C"].includes(c.carte) ? c.carte : "A", v = f === "C", cols = v ? 3 : 2, rows = v ? 3 : 5, par = cols * rows, W = v ? "54mm" : "85.6mm", css = `grid-template-columns:repeat(${cols},${W})`;
  let out = "";
  for (let i = 0; i < L.length; i += par) {
    const lot = L.slice(i, i + par); out += `<div class="scp"><div class="scg" style="${css}">${lot.map((x) => studioCarteFace(e, x, c, "r")).join("")}</div></div>`;
    if (c.verso) { const mir = []; for (let r = 0; r < rows; r++) { const ligne = lot.slice(r * cols, r * cols + cols); while (ligne.length < cols) ligne.push(null); ligne.reverse().forEach((x) => mir.push(x)); } out += `<div class="scp"><div class="scg" style="${css}">${mir.map((x) => (x ? studioCarteFace(e, x, c, "v") : `<div style="width:${W}"></div>`)).join("")}</div></div>`; }
  }
  return out;
}
async function studioImprimerCartes(e, L, titre) {
  const c = studioCfg(e); await precharge(e.ecole);
  printHTML(`<div class="sprint rcpage">${studioCSS(c)}${studioPagesCartes(e, L, c)}</div>`, { size: "A4", orient: "portrait", margin: "6mm" });
}

/* ---------- Branchement sur l'existant (sans le modifier) ---------- */
{ const orig = bulletinHTML; bulletinHTML = function (e, D, x, classe, per, n) { const c = studioCfg(e); if (D.cy === "PRO") return orig(e, D, x, classe, per, n); try { return studioBulletin(e, D, x, classe, per, n, c); } catch (er) { console.warn("Studio : repli sur le modèle standard", er); return orig(e, D, x, classe, per, n); } }; }
{ const orig = releveHTML; releveHTML = function (e, D, x, classe) { const c = studioCfg(e); if (D.cy === "PRO") return orig(e, D, x, classe); try { return studioReleve(e, D, x, classe, c); } catch (er) { console.warn("Studio : repli sur le modèle standard", er); return orig(e, D, x, classe); } }; }
/* Les documents « Studio » portent leur propre en-tête : on n'ajoute pas l'en-tête générique, on ajoute la feuille de style */
{ const orig = printSchool; printSchool = async function (e, titre, corps, coll) {
  const c = studioCfg(e); if (!/class="sbx /.test(String(corps))) return orig(e, titre, corps, coll);
  const o = await printOptions("doc"); if (!o) return; await precharge(e.ecole);
  printHTML(`<div class="sprint">${studioCSS(c)}${corps}</div>`, { size: o.size, orient: o.orient, margin: "6mm" });
}; }
/* Le titre de la page sert d'en-tête au navigateur à l'impression : on y met le nom de l'école, jamais celui du logiciel */
{ const orig = printHTML; printHTML = function (html, o) {
  const t = document.title; let nom = ""; try { nom = (ST.etat && ST.etat.ecole && ST.etat.ecole.nom_ecole) || ""; } catch (_) { nom = ""; }
  if (nom) { document.title = nom; const back = () => { document.title = t; window.removeEventListener("afterprint", back); }; window.addEventListener("afterprint", back); setTimeout(back, 60000); }
  return orig(html, o);
}; }
