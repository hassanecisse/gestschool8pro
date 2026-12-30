/* ---------- Import global : un classeur Excel complet, chaque feuille rangée à sa place ----------
   Réutilise IMPORT_SPEC (mêmes colonnes, mêmes règles, mêmes doublons) ; ne remplace aucun import existant. */
const IG_ORDRE = ["classes", "matieres", "enseignants", "personnel", "eleves", "notes"];
const IG_LIB = { classes: "Classes", matieres: "Matières et coefficients", enseignants: "Enseignants", personnel: "Personnel", eleves: "Élèves", notes: "Notes" };
const IG_CLE = (c) => IMPORT_SPEC[c].cle || (c === "notes" ? (x) => nm(x.eleve) + "|" + nm(x.matiere) + "|" + x.periode + "|" + nm(x.type) : null);
async function igNomsFeuilles(buf) {
  const z = await unzipRead(buf), d = await z.get("xl/workbook.xml"); if (!d) return [];
  return Array.from(new DOMParser().parseFromString(new TextDecoder().decode(d), "application/xml").getElementsByTagName("sheet")).map((s) => s.getAttribute("name") || "");
}
/* Quelle rubrique correspond à cette feuille ? (d'après les en-têtes, le nom de la feuille départage) */
function igDetecter(nomFeuille, T) {
  const head = (T[0] || []).map(sansAccent), nf = sansAccent(nomFeuille); let best = null;
  IG_ORDRE.forEach((c) => { const sp = IMPORT_SPEC[c], idx = sp.cols.map(([, l, al]) => head.findIndex((h) => [...al, l].map(sansAccent).includes(h)));
    if (sp.cols.some((x, i) => x[3] && idx[i] < 0)) return;
    const sc = idx.filter((i) => i >= 0).length * 10 + (nf && (nf === sansAccent(c) || nf === sansAccent(IG_LIB[c]) || nf.startsWith(sansAccent(c).slice(0, 5))) ? 5 : 0);
    if (!best || sc > best.sc) best = { coll: c, sc, idx }; });
  return best;
}
function igLire(coll, T, idx, ex, mx) {
  const sp = IMPORT_SPEC[coll], vus = new Set(), err = [], ok = [];
  T.slice(1).forEach((r, i) => { const x = {}; sp.cols.forEach(([k, , , , fn], j) => { let v = idx[j] >= 0 ? r[idx[j]] : ""; x[k] = fn ? fn(v) : String(v ?? "").trim(); });
    const req = sp.cols.filter((c) => c[3] && (x[c[0]] === "" || x[c[0]] === undefined || Number.isNaN(x[c[0]]))); if (req.length) return err.push(`Ligne ${i + 2} : ${req.map((c) => c[1]).join(", ")} manquant`);
    if (coll === "notes" && (x.note < 0 || x.note > mx || Number.isNaN(x.note))) return err.push(`Ligne ${i + 2} : note hors de 0–${mx}`);
    const kf = IG_CLE(coll); if (kf) { const k = kf(x); if (ex.has(k) || vus.has(k)) return err.push(`Ligne ${i + 2} : doublon (${x.nom || x.eleve})`); vus.add(k); }
    ok.push(x); });
  return { ok, err };
}
ACT["ig-open"] = async () => {
  const e = ST.etat, cycles = e.cycles.filter((c) => c.acces), mx = e.ecole.echelle_note_max; let plan = null;
  const body = document.createElement("div");
  body.innerHTML = `<p class="mut" style="margin-top:0">Choisissez un classeur <b>.xlsx</b> : chaque feuille (Classes, Matières, Enseignants, Personnel, Élèves, Notes) est reconnue d'après ses en-têtes et rangée à sa place, dans cet ordre. Les lignes déjà présentes sont ignorées (aucun doublon). Les feuilles non reconnues, comme « LISEZ-MOI », sont laissées de côté.</p>
    ${cycles.length > 1 ? `<div class="f"><label>Importer dans le cycle</label><select id="igcy">${cycles.map((c) => `<option value="${c.cycle}" ${c.cycle === CY_SEL ? "selected" : ""}>${esc(CYC_LIB[c.cycle])}</option>`).join("")}</select></div>` : ""}
    <input type="file" id="igf" accept=".xlsx"><div id="igr" style="margin-top:12px"></div>`;
  const cyChoisi = () => ($("#igcy", body) ? $("#igcy", body).value : (cycles.find((c) => c.cycle === CY_SEL) || cycles[0]).cycle);
  const analyser = async () => {
    const f = $("#igf", body).files[0], out = $("#igr", body); if (!f) return; out.innerHTML = "Lecture du classeur…"; plan = null;
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error("Utilisez un fichier Excel .xlsx (un classeur à plusieurs feuilles).");
      const buf = await f.arrayBuffer(), noms_f = await igNomsFeuilles(buf), cy = cyChoisi(), exist = {}, items = {}, vers = {};
      const trouves = {}, ignorees = [];
      for (let i = 0; i < noms_f.length; i++) { const T = (await readXlsx(buf, i)).filter((r) => r && r.some((c) => c !== "")), d = T.length ? igDetecter(noms_f[i], T) : null;
        if (!d || trouves[d.coll]) { ignorees.push(noms_f[i]); continue; } trouves[d.coll] = { T, idx: d.idx, feuille: noms_f[i] }; }
      if (!Object.keys(trouves).length) throw new Error("Aucune feuille reconnue. Vérifiez les en-têtes (Classe, Matière, Nom, Note…).");
      for (const c of IG_ORDRE) { if (!trouves[c] && !["classes", "eleves", "matieres"].includes(c)) continue; try { const r = await API.dataGet(cy, c); items[c] = r.payload; vers[c] = r.version; exist[c] = new Set(IG_CLE(c) ? r.payload.filter((x) => !x._del).map(IG_CLE(c)) : []); } catch (_) { items[c] = []; exist[c] = new Set(); } }
      const res = {}, aj = {};
      for (const c of IG_ORDRE) { if (!trouves[c]) continue; const P = ST.perms[c]; if (P && !P.create) { res[c] = { ok: [], err: ["Droit d'ajout refusé pour votre rôle"], refuse: true, feuille: trouves[c].feuille }; continue; }
        res[c] = { ...igLire(c, trouves[c].T, trouves[c].idx, exist[c], mx), feuille: trouves[c].feuille }; }
      /* cohérence : classes manquantes (élèves), élèves/matières inconnus (notes) */
      const clsExist = new Set([...(items.classes || []).filter((x) => !x._del).map((x) => nm(x.nom)), ...(res.classes ? res.classes.ok.map((x) => nm(x.nom)) : [])]);
      const classesAuto = res.eleves ? noms(res.eleves.ok, "classe").filter((c) => !clsExist.has(nm(c))) : [];
      if (res.notes) { const el = new Set([...(items.eleves || []).filter((x) => !x._del).map((x) => nm(x.nom)), ...(res.eleves ? res.eleves.ok.map((x) => nm(x.nom)) : [])]), ma = new Set([...(items.matieres || []).filter((x) => !x._del).map((x) => nm(x.nom)), ...(res.matieres ? res.matieres.ok.map((x) => nm(x.nom)) : [])]); const bons = [];
        res.notes.ok.forEach((x, i) => { if (!el.has(nm(x.eleve))) res.notes.err.push(`Note ${i + 1} : élève « ${x.eleve} » introuvable`); else if (!ma.has(nm(x.matiere))) res.notes.err.push(`Note ${i + 1} : matière « ${x.matiere} » introuvable`); else bons.push(x); }); res.notes.ok = bons; }
      plan = { cy, res, vers, items, classesAuto };
      const tot = IG_ORDRE.reduce((s, c) => s + (res[c] ? res[c].ok.length : 0), 0);
      out.innerHTML = `<div class="tw"><table class="t"><thead><tr><th>Rubrique</th><th>Feuille</th><th>À importer</th><th>Ignorées</th></tr></thead><tbody>${IG_ORDRE.map((c) => res[c] ? `<tr><td><b>${IG_LIB[c]}</b></td><td>${esc(res[c].feuille)}</td><td>${res[c].ok.length}</td><td>${res[c].err.length ? `<span style="color:var(--bad)">${res[c].err.length}</span>` : "0"}</td></tr>` : "").join("")}</tbody></table></div>
        ${classesAuto.length ? `<p class="mut sm">Classes créées automatiquement : ${esc(classesAuto.join(", "))}</p>` : ""}${ignorees.length ? `<p class="mut sm">Feuilles non reconnues (laissées de côté) : ${esc(ignorees.join(", "))}</p>` : ""}
        <p><b>${tot}</b> ligne(s) prête(s) à importer.</p>
        ${IG_ORDRE.some((c) => res[c] && res[c].err.length) ? `<details><summary>Lignes ignorées (détail)</summary>${IG_ORDRE.filter((c) => res[c] && res[c].err.length).map((c) => `<p class="sm" style="margin:6px 0 2px"><b>${IG_LIB[c]}</b></p><ul class="sm">${res[c].err.slice(0, 15).map((x) => `<li>${esc(x)}</li>`).join("")}${res[c].err.length > 15 ? `<li>… et ${res[c].err.length - 15} autre(s)</li>` : ""}</ul>`).join("")}</details>` : ""}`;
    } catch (er) { out.innerHTML = `<div class="card" style="border-color:var(--bad)">${esc(errMsg(er))}</div>`; plan = null; }
  };
  $("#igf", body).addEventListener("change", analyser); if ($("#igcy", body)) $("#igcy", body).addEventListener("change", analyser);
  modal({ title: "Importer tout le classeur", body, wide: true, actions: [{ label: "Annuler" }, { label: "Tout importer", fn: async (close) => {
    if (!plan) return toast("Choisissez d'abord un classeur valide", "bad");
    const { cy, res, classesAuto } = plan, bilan = []; close();
    const ecrire = async (c, ajout) => { if (!ajout.length) return 0; const r = await API.dataGet(cy, c); await API.dataSave(cy, c, [...r.payload, ...ajout], r.version); return ajout.length; };
    try {
      for (const c of IG_ORDRE) {
        if (c === "eleves" && classesAuto.length) await ecrire("classes", classesAuto.map((n) => ({ id: uid(), nom: n, niveau: n.replace(/\s.*$/, "") })));
        if (!res[c] || !res[c].ok.length) continue;
        let ajout; if (c === "eleves") { const base = (await API.dataGet(cy, "eleves")).payload.filter((x) => !x._del); const acc = [...base]; ajout = res[c].ok.map((x) => { const o = { id: uid(), ...COLL.eleves.finaliser(x, acc) }; acc.push(o); return o; }); }
        else ajout = res[c].ok.map((x) => ({ id: uid(), ...(COLL[c].finaliser ? COLL[c].finaliser(x, { length: 0 }) : x) }));
        bilan.push(`${await ecrire(c, ajout)} ${IG_LIB[c].toLowerCase()}`);
      }
      toast(bilan.length ? "Importé : " + bilan.join(", ") : "Rien à importer", bilan.length ? "ok" : "bad");
    } catch (er) { toast((bilan.length ? "Déjà importé : " + bilan.join(", ") + ". " : "") + "Arrêt : " + errMsg(er), "bad"); }
    await route();
  } }] });
};
/* Bouton d'accès : barre d'outils des Classes (point de départ naturel), en conservant l'existant */
{ const tb0 = COLL.classes.toolbar; COLL.classes.toolbar = (...a) => (tb0 ? tb0(...a) : "") + `<button class="btn line" data-act="ig-open">${ic("upload")} Importer tout le classeur</button>`; }
