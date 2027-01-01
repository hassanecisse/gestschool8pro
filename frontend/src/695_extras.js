/* ======================================================================
   LOT 6 (extensions) — Import Excel/CSV, photos d'élèves, paie détaillée,
   frais scolaires par échéance, examens avec centres multiples
   ====================================================================== */
const pad2 = (n) => String(n).padStart(2, "0");
const sansAccent = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/* ---------- Lecture .xlsx (sans bibliothèque) et .csv ---------- */
async function unzipRead(buf) {
  const dv = new DataView(buf), u8 = new Uint8Array(buf); let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--; if (e < 0) throw new Error("Fichier Excel invalide");
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true); const files = {};
  for (let i = 0; i < n; i++) { if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Archive corrompue"); const method = dv.getUint16(p + 10, true), csz = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
    files[new TextDecoder().decode(u8.subarray(p + 46, p + 46 + nl))] = { method, csz, lo }; p += 46 + nl + el + cl; }
  const get = async (name) => { const f = files[name]; if (!f) return null; const st = f.lo + 30 + dv.getUint16(f.lo + 26, true) + dv.getUint16(f.lo + 28, true), data = u8.subarray(st, st + f.csz); if (f.method === 0) return data;
    if (typeof DecompressionStream === "undefined") throw new Error("Navigateur trop ancien pour lire ce fichier"); return new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer()); };
  return { names: Object.keys(files), get };
}
async function readXlsx(buf, si = 0) {
  const z = await unzipRead(buf), dec = new TextDecoder(), xml = async (n) => { const d = await z.get(n); return d ? new DOMParser().parseFromString(dec.decode(d), "application/xml") : null; };
  const ss = [], sx = await xml("xl/sharedStrings.xml"); if (sx) Array.from(sx.getElementsByTagName("si")).forEach((si) => ss.push(Array.from(si.getElementsByTagName("t")).map((t) => t.textContent).join("")));
  let sheet = "xl/worksheets/sheet1.xml"; const wb = await xml("xl/workbook.xml"), rl = await xml("xl/_rels/workbook.xml.rels");
  if (wb && rl) { const s0 = wb.getElementsByTagName("sheet")[si]; if (s0) { const rid = s0.getAttribute("r:id") || s0.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id"); Array.from(rl.getElementsByTagName("Relationship")).forEach((r) => { if (r.getAttribute("Id") === rid) { const t = r.getAttribute("Target").replace(/^\//, ""); sheet = t.startsWith("xl/") ? t : "xl/" + t; } }); } }
  if (!z.names.includes(sheet)) sheet = z.names.filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort()[0];
  const sd = await xml(sheet); if (!sd) throw new Error("Feuille introuvable"); const out = [];
  Array.from(sd.getElementsByTagName("row")).forEach((row) => { const arr = []; Array.from(row.getElementsByTagName("c")).forEach((c) => { const m = /^([A-Z]+)/.exec(c.getAttribute("r") || ""); let ci = 0; if (m) m[1].split("").forEach((ch) => { ci = ci * 26 + ch.charCodeAt(0) - 64; }); ci = Math.max(0, ci - 1);
    const t = c.getAttribute("t"), v = c.getElementsByTagName("v")[0]; let val = "";
    if (t === "s") val = v ? ss[Number(v.textContent)] || "" : ""; else if (t === "inlineStr") val = Array.from(c.getElementsByTagName("t")).map((x) => x.textContent).join(""); else if (t === "str" || t === "e") val = v ? v.textContent : ""; else if (t === "b") val = v && v.textContent === "1" ? "Oui" : "Non"; else if (v && v.textContent !== "") val = Number(v.textContent);
    while (arr.length < ci) arr.push(""); arr[ci] = val; }); const ri = Number(row.getAttribute("r")) || out.length + 1; while (out.length < ri - 1) out.push([]); out[ri - 1] = arr; });
  return out;
}
function parseCSV(text) {
  text = text.replace(/^\ufeff/, ""); const first = text.split(/\r?\n/)[0] || "", del = [";", "\t", ","].map((d) => [d, first.split(d).length]).sort((a, b) => b[1] - a[1])[0][0], rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i]; if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; } else if (ch === '"') q = true; else if (ch === del) { row.push(cell); cell = ""; } else if (ch === "\n" || ch === "\r") { if (ch === "\r" && text[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; } else cell += ch; }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); } return rows;
}
async function lireTableau(file) { const n = file.name.toLowerCase(); if (/\.xlsx$/.test(n)) return readXlsx(await file.arrayBuffer()); if (/\.(csv|txt|tsv)$/.test(n)) return parseCSV(await file.text()); throw new Error("Format non pris en charge : utilisez un fichier .xlsx ou .csv"); }
function dateISO(v) {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 864e5); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; }
  const s = String(v).trim(); let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s); if (m) return `${m[1]}-${pad2(m[2])}-${pad2(m[3])}`;
  m = /^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/.exec(s); if (m) { let y = Number(m[3]); if (y < 100) y += y > 30 ? 1900 : 2000; return `${y}-${pad2(m[2])}-${pad2(m[1])}`; } return "";
}

/* ---------- Import : colonnes attendues par module ---------- */
const nombre = (v) => (v === "" || v === null || v === undefined ? "" : Number(String(v).replace(/\s/g, "").replace(",", ".")));
const sexeN = (v) => (/^(f|fem|féminin|feminin|fille)/i.test(String(v).trim()) ? "F" : /^(m|mas|masculin|gar)/i.test(String(v).trim()) ? "M" : "");
let perN = (v) => { const s = String(v).toUpperCase().replace(/[^A-Z0-9]/g, ""); return /^T?([123])$/.test(s) ? "T" + s.replace(/\D/g, "") : /^TRIMESTRE([123])/.test(s) ? "T" + s.slice(-1) : String(v).trim() || "T1"; };
Object.assign(IMPORT_SPEC, {
  eleves: { lib: "élèves", cols: [["nom", "Nom complet", ["nom", "nom complet", "eleve", "nom et prenoms", "nom prenom"], 1], ["sexe", "Sexe", ["sexe", "genre"], 0, sexeN], ["classe", "Classe", ["classe", "niveau classe"], 1], ["naissance", "Naissance", ["naissance", "date de naissance", "ne le"], 0, dateISO], ["tuteur", "Parent / tuteur", ["tuteur", "parent", "pere", "mere", "parent tuteur"], 0], ["tel", "Téléphone", ["tel", "telephone", "contact", "tel parent"], 0], ["matricule", "Matricule", ["matricule", "numero"], 0]],
    cle: (x) => nm(x.matricule) || nm(x.nom) + "|" + nm(x.classe), classes: true },
  notes: { lib: "notes", cols: [["eleve", "Élève", ["eleve", "nom", "nom complet"], 1], ["matiere", "Matière", ["matiere", "discipline"], 1], ["periode", "Période", ["periode", "trimestre"], 0, perN], ["note", "Note", ["note", "moyenne", "resultat"], 1, nombre]] },
  classes: { lib: "classes", cols: [["nom", "Classe", ["classe", "nom", "nom de la classe"], 1], ["niveau", "Niveau", ["niveau"], 1], ["serie", "Série", ["serie"], 0]], cle: (x) => nm(x.nom) },
  matieres: { lib: "matières", cols: [["nom", "Matière", ["matiere", "nom", "discipline"], 1], ["coef", "Coefficient", ["coef", "coefficient"], 0, nombre], ["niveau", "Niveau / classe", ["niveau", "classe"], 0]], cle: (x) => nm(x.nom) + "|" + nm(x.niveau) },
  enseignants: { lib: "enseignants", cols: [["nom", "Nom", ["nom", "nom complet", "enseignant"], 1], ["matiere", "Matière(s)", ["matiere", "matieres", "discipline"], 0], ["tel", "Téléphone", ["tel", "telephone"], 0], ["email", "E-mail", ["email", "e mail", "mail"], 0], ["statut", "Statut", ["statut"], 0], ["salaire", "Salaire mensuel", ["salaire", "salaire mensuel", "base"], 0, nombre]], cle: (x) => nm(x.nom) },
  personnel: { lib: "membres du personnel", cols: [["nom", "Nom", ["nom", "nom complet"], 1], ["fonction", "Fonction", ["fonction", "poste"], 1], ["tel", "Téléphone", ["tel", "telephone"], 0], ["email", "E-mail", ["email", "mail"], 0], ["statut", "Statut", ["statut"], 0], ["salaire", "Salaire mensuel", ["salaire", "salaire mensuel", "base"], 0, nombre]], cle: (x) => nm(x.nom) },
  examens: { lib: "candidats", cols: [["examen", "Examen", ["examen"], 0], ["eleve", "Candidat", ["candidat", "eleve", "nom"], 1], ["centre", "Centre", ["centre"], 0], ["table", "N° de table", ["table", "n table", "numero de table"], 0], ["resultat", "Résultat", ["resultat"], 0], ["moyenne", "Moyenne", ["moyenne"], 0, nombre]] },
});
ACT["im-open"] = () => {
  const C = CURC, sp = IMPORT_SPEC[C.coll], body = document.createElement("div"); let prepared = [];
  body.innerHTML = `<p class="mut" style="margin-top:0">Fichier <b>.xlsx</b> ou <b>.csv</b> avec une ligne d'en-têtes. Colonnes reconnues : ${sp.cols.map(([, l, , r]) => `<b>${esc(l)}</b>${r ? "*" : ""}`).join(", ")}. <a href="#" data-act="im-modele">Télécharger le modèle</a></p>
    <input type="file" id="imf" accept=".xlsx,.csv,.txt,.tsv"><div id="imr" style="margin-top:12px"></div>`;
  ACT["im-modele"] = () => telecharger(`modele-${C.coll}.csv`, "\ufeff" + sp.cols.map((c) => c[1]).join(";") + "\n", "text/csv");
  const m = modal({ title: "Importer des " + sp.lib, body, wide: true, actions: [{ label: "Annuler" }, { label: "Importer", fn: async (close) => {
    if (!prepared.length) return toast("Choisissez d'abord un fichier valide", "bad");
    if (sp.classes && $("#imcl", body) && $("#imcl", body).checked) { const nouvelles = noms(prepared, "classe").filter((c) => !C.CTX.classes.some((x) => nm(x.nom) === nm(c)));
      if (nouvelles.length) { try { const r = await API.dataGet(C.cy, "classes"); await API.dataSave(C.cy, "classes", [...r.payload, ...nouvelles.map((n) => ({ id: uid(), nom: n, niveau: n.replace(/\s.*$/, "") }))], r.version); } catch (er) { toast("Classes non créées : " + errMsg(er), "bad"); } } }
    const base = C.items.length; const acc = [...C.visibles];
    const add = prepared.map((x) => { const o = { id: uid(), ...(COLL[C.coll].finaliser ? COLL[C.coll].finaliser(x, acc) : x) }; acc.push(o); return o; });
    close(); await C.persist([...C.items, ...add]); toast(`${add.length} ligne(s) importée(s)`, "ok");
  } }] });
  $("#imf", body).addEventListener("change", async (ev) => {
    const out = $("#imr", body); out.innerHTML = "Lecture…";
    try {
      const T = (await lireTableau(ev.target.files[0])).filter((r) => r && r.some((c) => c !== "")), head = (T[0] || []).map(sansAccent), idx = sp.cols.map(([k, l, al]) => head.findIndex((h) => [...al, l].map(sansAccent).includes(h)));
      const manq = sp.cols.filter((c, i) => c[3] && idx[i] < 0).map((c) => c[1]); if (manq.length) { out.innerHTML = `<div class="card" style="border-color:var(--bad)">Colonne(s) obligatoire(s) introuvable(s) : <b>${manq.join(", ")}</b>. Vérifiez la ligne d'en-têtes.</div>`; prepared = []; return; }
      const exist = new Set(sp.cle ? C.visibles.map(sp.cle) : []), vus = new Set(), err = [], mx = e0().ecole.echelle_note_max; prepared = [];
      T.slice(1).forEach((r, i) => { const x = {}; sp.cols.forEach(([k, , , , fn], j) => { let v = idx[j] >= 0 ? r[idx[j]] : ""; v = fn ? fn(v) : String(v ?? "").trim(); x[k] = v; });
        const req = sp.cols.filter((c) => c[3] && (x[c[0]] === "" || x[c[0]] === undefined || Number.isNaN(x[c[0]]))); if (req.length) return err.push(`Ligne ${i + 2} : ${req.map((c) => c[1]).join(", ")} manquant`);
        if (C.coll === "notes" && (x.note < 0 || x.note > mx || Number.isNaN(x.note))) return err.push(`Ligne ${i + 2} : note hors de 0–${mx}`);
        if (sp.cle) { const k = sp.cle(x); if (exist.has(k) || vus.has(k)) return err.push(`Ligne ${i + 2} : doublon (${x.nom})`); vus.add(k); } prepared.push(x); });
      const mq = sp.classes ? noms(prepared, "classe").filter((c) => !C.CTX.classes.some((x) => nm(x.nom) === nm(c))) : [];
      out.innerHTML = `<p><b>${prepared.length}</b> ligne(s) prête(s) à importer${err.length ? `, <b style="color:var(--bad)">${err.length}</b> ignorée(s)` : ""}.</p>${mq.length ? `<label class="chk"><input type="checkbox" id="imcl" checked> Créer les classes manquantes : ${esc(mq.join(", "))}</label>` : ""}
        <div class="tw" style="max-height:30vh;overflow:auto"><table class="t"><thead><tr>${sp.cols.map((c) => `<th>${c[1]}</th>`).join("")}</tr></thead><tbody>${prepared.slice(0, 8).map((x) => `<tr>${sp.cols.map((c) => `<td>${esc(x[c[0]] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${prepared.length > 8 ? `<p class="mut sm">… et ${prepared.length - 8} autre(s)</p>` : ""}
        ${err.length ? `<details><summary>Lignes ignorées</summary><ul class="sm">${err.slice(0, 30).map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details>` : ""}`;
    } catch (er) { out.innerHTML = `<div class="card" style="border-color:var(--bad)">${esc(errMsg(er))}</div>`; prepared = []; }
  });
};
const e0 = () => ST.etat;

/* ---------- Photos d'élèves ---------- */
function reduireImage(file, taille = 200) {                                                     /* Lot 13 : source jusqu'à 5 Mo, sortie portrait 200×250 (≈10 Ko) : nette sur la carte, légère en base */
  return new Promise((res, rej) => {
    if (!file || !/^image\//.test(file.type || "")) return rej(new Error("Choisissez une image (JPG, PNG…)."));
    if (file.size > 5 * 1024 * 1024) return rej(new Error("Image trop lourde : 5 Mo maximum."));
    const img = new Image(), u = URL.createObjectURL(file);
    img.onload = () => { const W = taille, H = Math.round(taille * 1.25), c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, W, H); const r = Math.max(W / img.width, H / img.height), w = img.width * r, h = img.height * r; g.imageSmoothingQuality = "high"; g.drawImage(img, (W - w) / 2, (H - h) / 3, w, h); URL.revokeObjectURL(u); res(c.toDataURL("image/jpeg", 0.8)); };
    img.onerror = () => { URL.revokeObjectURL(u); rej(new Error("Image illisible.")); }; img.src = u;
  });
}
ACT["el-photo"] = (el) => {
  const C = CURC, it = C.items.find((x) => x.id === el.dataset.id), inp = document.createElement("input"); inp.type = "file"; inp.accept = "image/*";
  inp.onchange = async () => { if (!inp.files[0]) return; try { const d = await reduireImage(inp.files[0]); await C.persist(C.items.map((x) => (x.id === it.id ? { ...x, photo: d } : x))); } catch (er) { toast(errMsg(er), "bad"); } };
  inp.click();
};
Object.assign(COLL.eleves, { cols: [["photo", "Photo"], ...COLL.eleves.cols], aide: "Le bouton « personne » de chaque ligne ajoute la photo (recadrée et réduite automatiquement) ; elle apparaît sur la carte scolaire. « Importer » charge une liste d'élèves depuis Excel ou CSV." });

/* ---------- Filtres : éléments techniques cachés des listes génériques ---------- */
COLL.personnel.filtre = (x) => !x.kind; COLL.examens.filtre = (x) => !x.kind; COLL.finances.filtre = (x) => !x.kind;
COLL.finances.needs = ["eleves"];
const finOld = COLL.finances.f;
COLL.finances.f = (cy, c) => { const l = finOld(cy, c); l.splice(1, 0, { name: "eleve", label: "Élève (pour un reçu de scolarité)", suggest: noms(c.eleves) }); return l; };
COLL.finances.cols = [["libelle", "Libellé"], ["eleve", "Élève"], ["type", "Type"], ["numero", "N° reçu"], ["montant", "Montant"], ["statut", "Statut"]];
COLL.examens.f = ((old) => (cy, c) => old(cy, c).map((f) => (f.name === "centre" ? { ...f, suggest: noms((CURC ? CURC.items : []).filter((x) => x.kind === "centre")) } : f)))(COLL.examens.f);

/* ======================= PAIE DÉTAILLÉE ======================= */
let PAIE = { mois: new Date().toISOString().slice(0, 7) };
addRoute("app", /^\/app\/paie$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.personnel; if (!(P && P.read)) return go("/app");
  const cycles = e.cycles.filter((c) => c.est_actif || c.acces); if (!cycles.length) return go("/app");
  if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle; const cy = CY_SEL;
  ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
  const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
  const st = await API.dataGet(cy, "personnel"), items = st.payload; const ens = (await chargerCtx(cy, ["enseignants"])).enseignants;
  const paies = items.filter((x) => x.kind === "paie" && !x._del && x.mois === PAIE.mois), staff = items.filter((x) => !x.kind && !x._del);
  const save = async (next) => { try { await API.dataSave(cy, "personnel", next, st.version); toast("Enregistré", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); route(); } };
  const net = (p) => Math.max(0, Number(p.base || 0) + Number(p.primes || 0) + Number(p.heures_sup || 0) + Number(p.vac || 0) - Number(p.retenues || 0) - Number(p.avance || 0));
  const tot = (k) => paies.reduce((a, p) => a + (k === "net" ? net(p) : Number(p[k] || 0)), 0);
  ACT["pa-mois"] = (el) => { PAIE.mois = el.value || PAIE.mois; route(); };
  ACT["pa-gen"] = () => { const ex = new Set(paies.map((p) => p.categorie + "|" + nm(p.personne)));
    const nv = [...ens.map((x) => ({ n: x.nom, c: "Enseignant", f: x.matiere, s: x.salaire })), ...staff.map((x) => ({ n: x.nom, c: "Personnel", f: x.fonction, s: x.salaire }))].filter((x) => !ex.has(x.c + "|" + nm(x.n)))
      .map((x) => ({ id: uid(), kind: "paie", mois: PAIE.mois, personne: x.n, categorie: x.c, fonction: x.f || "", base: Number(x.s || 0), primes: 0, heures_sup: 0, retenues: 0, avance: 0, statut: "À payer" }));
    if (!nv.length) return toast("Toutes les fiches du mois existent déjà", "ok"); save([...items, ...nv]); };
  /* Lot 9 : les vacations pointées (Personnel & RH › Pointage) du mois s'ajoutent automatiquement aux fiches non payées */
  ACT["pa-vac"] = async () => { try { const pt = await API.dataGet(cy, "pointage"), vac = {}; pt.payload.filter((x) => !x._del && String(x.date).slice(0, 7) === PAIE.mois && x.statut !== "Payé").forEach((x) => { vac[nm(x.personne)] = (vac[nm(x.personne)] || 0) + Number(x.montant || 0); });
      let n = 0; const next = items.map((p) => { if (p.kind !== "paie" || p.mois !== PAIE.mois || p.statut === "Payé") return p; const v = vac[nm(p.personne)] || 0; if (v !== Number(p.vac || 0)) n++; return { ...p, vac: v }; });
      if (!n) return toast("Aucune vacation à intégrer pour ce mois.", "ok"); await save(next); } catch (er) { toast(errMsg(er), "bad"); } };
  ACT["pa-edit"] = (el) => { const p = items.find((x) => x.id === el.dataset.id); formModal({ title: "Fiche de paie — " + p.personne, values: p, fields: [
    { name: "base", label: "Salaire de base", type: "number", min: 0 }, { name: "primes", label: "Primes et indemnités", type: "number", min: 0 }, { name: "heures_sup", label: "Heures supplémentaires (montant)", type: "number", min: 0 }, { name: "retenues", label: "Retenues (cotisations, absences)", type: "number", min: 0 }, { name: "avance", label: "Avance sur salaire déduite", type: "number", min: 0 }, { name: "note", label: "Observation" }],
    onSubmit: async (v) => { await API.dataSave(cy, "personnel", items.map((x) => (x.id === p.id ? { ...x, ...v } : x)), st.version); toast("Enregistré", "ok"); route(); } }); };
  ACT["pa-pay"] = (el) => { const p = items.find((x) => x.id === el.dataset.id); formModal({ title: "Paiement — " + p.personne, submit: "Marquer payé", intro: `Net à payer : <b>${money(net(p), e)}</b>`, fields: [{ name: "mode", label: "Mode de paiement", type: "select", options: ["Espèces", "Virement", "Mobile money", "Chèque"].map((x) => [x, x]) }, { name: "date", label: "Date", type: "date", value: aujourdhui() }],
    onSubmit: async (v) => { await API.dataSave(cy, "personnel", items.map((x) => (x.id === p.id ? { ...x, statut: "Payé", mode: v.mode, date_paiement: v.date } : x)), st.version);
      if (Number(p.vac || 0) > 0) { try { const pt = await API.dataGet(cy, "pointage"); await API.dataSave(cy, "pointage", pt.payload.map((x) => (!x._del && nm(x.personne) === nm(p.personne) && String(x.date).slice(0, 7) === p.mois && x.statut !== "Payé" ? { ...x, statut: "Payé" } : x)), pt.version); } catch (_) { /* pas de droit sur le pointage : la fiche reste payée */ } }
      toast("Paiement enregistré", "ok"); route(); } }); };
  ACT["pa-slip"] = (el) => { const p = items.find((x) => x.id === el.dataset.id); API.journaliserImpression("personnel", "Bulletin de paie " + p.personne, cy).catch(() => {});
    printSchool(e, `Bulletin de paie — ${esc(p.mois)}`, `<table class="t"><tbody><tr><th>Employé</th><td><b>${esc(p.personne)}</b></td><th>Catégorie</th><td>${esc(p.categorie)}${p.fonction ? " — " + esc(p.fonction) : ""}</td></tr></tbody></table><table class="t" style="margin-top:8px"><thead><tr><th>Désignation</th><th class="r">Gains</th><th class="r">Retenues</th></tr></thead><tbody>
      <tr><td>Salaire de base</td><td class="r">${money(p.base, e)}</td><td></td></tr><tr><td>Primes et indemnités</td><td class="r">${money(p.primes, e)}</td><td></td></tr><tr><td>Heures supplémentaires</td><td class="r">${money(p.heures_sup, e)}</td><td></td></tr>${Number(p.vac || 0) ? `<tr><td>Vacations pointées</td><td class="r">${money(p.vac, e)}</td><td></td></tr>` : ""}<tr><td>Retenues</td><td></td><td class="r">${money(p.retenues, e)}</td></tr><tr><td>Avance sur salaire</td><td></td><td class="r">${money(p.avance, e)}</td></tr></tbody>
      <tfoot><tr><th>NET À PAYER</th><th class="r" colspan="2">${money(net(p), e)}</th></tr></tfoot></table><p class="sm">${p.statut === "Payé" ? `Payé le ${dt(p.date_paiement)} (${esc(p.mode || "")}).` : "Non encore payé."} ${esc(p.note || "")}</p><p class="sm" style="margin-top:30px">Signature de l'employé : ____________________</p>`, "paie"); };
  ACT["pa-etat"] = () => { API.journaliserImpression("personnel", "État de paie " + PAIE.mois, cy).catch(() => {});
    printSchool(e, `État de paie — ${esc(PAIE.mois)}`, `<table class="t"><thead><tr><th>Employé</th><th>Catégorie</th><th class="r">Base</th><th class="r">Primes</th><th class="r">H. sup.</th><th class="r">Retenues</th><th class="r">Avance</th><th class="r">Net</th><th>Statut</th></tr></thead><tbody>${paies.map((p) => `<tr><td>${esc(p.personne)}</td><td>${esc(p.categorie)}</td><td class="r">${money(p.base, e)}</td><td class="r">${money(p.primes, e)}</td><td class="r">${money(Number(p.heures_sup || 0) + Number(p.vac || 0), e)}</td><td class="r">${money(p.retenues, e)}</td><td class="r">${money(p.avance, e)}</td><td class="r"><b>${money(net(p), e)}</b></td><td>${esc(p.statut)}</td></tr>`).join("")}</tbody><tfoot><tr><th colspan="2">Total</th><th class="r">${money(tot("base"), e)}</th><th class="r">${money(tot("primes"), e)}</th><th class="r">${money(tot("heures_sup"), e)}</th><th class="r">${money(tot("retenues"), e)}</th><th class="r">${money(tot("avance"), e)}</th><th class="r">${money(tot("net"), e)}</th><th></th></tr></tfoot></table>`, "bulletins"); };
  shellEcole(e, "personnel", "Paie", `${tabs}<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><div class="f" style="margin:0"><label>Mois</label><input type="month" value="${PAIE.mois}" data-act="pa-mois" data-chg></div><span style="flex:1"></span><a class="btn line" href="#/app/a/PERSONNEL/personnel">Personnel</a>
    ${P.update ? `<button class="btn line" data-act="pa-vac">${ic("clock")} Intégrer les vacations</button>` : ""}${P.create ? `<button class="btn" data-act="pa-gen">${ic("plus")} Générer la paie du mois</button>` : ""}${P.print ? `<button class="btn line" data-act="pa-etat" ${paies.length ? "" : "disabled"}>${ic("print")} État de paie</button>` : ""}</div>
    <div class="grid4" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px"><div class="card"><div class="mut sm">Masse salariale nette</div><b style="font-size:20px">${money(tot("net"), e)}</b></div><div class="card"><div class="mut sm">Déjà payé</div><b style="font-size:20px">${money(paies.filter((p) => p.statut === "Payé").reduce((a, p) => a + net(p), 0), e)}</b></div><div class="card"><div class="mut sm">Reste à payer</div><b style="font-size:20px">${money(paies.filter((p) => p.statut !== "Payé").reduce((a, p) => a + net(p), 0), e)}</b></div></div>
    <div class="tw"><table class="t"><thead><tr><th>Employé</th><th>Catégorie</th><th class="r">Base</th><th class="r">Primes + H. sup.</th><th class="r">Retenues + avance</th><th class="r">Net</th><th>Statut</th><th></th></tr></thead><tbody>${paies.map((p) => `<tr><td>${esc(p.personne)}</td><td>${esc(p.categorie)}</td><td class="r">${money(p.base, e)}</td><td class="r">${money(Number(p.primes || 0) + Number(p.heures_sup || 0), e)}</td><td class="r">${money(Number(p.retenues || 0) + Number(p.avance || 0), e)}</td><td class="r"><b>${money(net(p), e)}</b></td><td><span class="pill ${p.statut === "Payé" ? "actif" : "essai"}">${esc(p.statut)}</span></td><td class="acts">${P.print ? `<button class="ib" data-act="pa-slip" data-id="${p.id}" title="Bulletin de paie">${ic("file")}</button>` : ""}${P.update && p.statut !== "Payé" ? `<button class="ib" data-act="pa-edit" data-id="${p.id}" title="Modifier">${ic("edit")}</button><button class="ib" data-act="pa-pay" data-id="${p.id}" title="Marquer payé">${ic("check")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">Aucune fiche pour ce mois : « Générer la paie du mois » crée une fiche par enseignant et par membre du personnel, à partir de leur salaire de base.</td></tr>`}</tbody></table></div>`);
});

/* ======================= FRAIS SCOLAIRES PAR ÉCHÉANCE ======================= */
let FRAIS = { classe: "", statut: "" };
addRoute("app", /^\/app\/frais$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.finances; if (!(P && P.read)) return go("/app");
  const cycles = e.cycles.filter((c) => c.est_actif || c.acces); if (!cycles.length) return go("/app");
  if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle; const cy = CY_SEL;
  ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
  const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
  const st = await API.dataGet(cy, "finances"), items = st.payload; const D = await chargerCtx(cy, ["eleves", "classes", "remises"]);
  const cfg = items.filter((x) => x.kind === "frais_classe" && !x._del), recus = items.filter((x) => !x.kind && !x._del && x.type === "recu" && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE" && x.eleve);
  const today = aujourdhui(), cl = noms(D.classes);
  const sit = (x) => { const c = cfg.find((k) => nm(k.classe) === nm(x.classe)), ech = c ? c.echeances : [], brut = ech.reduce((a, y) => a + Number(y.montant || 0), 0), rm = remiseDe(x.nom, brut, D.remises), rep = reportDe(x.nom, items), f = brut ? (brut - rm.total) / brut : 1, total = Math.max(0, brut - rm.total + rep.solde - rep.avoir), du = Math.max(0, Math.round(ech.filter((y) => y.date <= today).reduce((a, y) => a + Number(y.montant || 0), 0) * f) + rep.solde - rep.avoir), paye = Math.max(0, recus.filter((r) => nm(r.eleve) === nm(x.nom)).reduce((a, r) => a + Number(r.montant || 0), 0) - rep.paye);
    let cum = rep.solde - rep.avoir, prochaine = null; for (const y of ech) { cum += Number(y.montant || 0) * f; if (cum > paye) { prochaine = y; break; } }
    const retard = Math.max(0, du - paye); return { c, ech, brut, rm, rep, total, du, paye, retard, reste: Math.max(0, total - paye), prochaine, statut: !c ? "Non configuré" : paye >= total ? "Soldé" : retard > 0 ? "En retard" : "À jour" }; };
  const prochainNum = () => items.filter((x) => x.type === "recu").reduce((a, x) => Math.max(a, Number(x.numero) || 0), 0) + 1;
  ACT["fr-sel"] = (el) => { FRAIS[el.dataset.k] = el.value; route(); };
  ACT["fr-cfg"] = (el) => { const c = el && el.dataset.id ? cfg.find((x) => x.id === el.dataset.id) : null;
    formModal({ title: "Frais de scolarité — échéancier", submit: "Générer l'échéancier", intro: "Le montant total est réparti en échéances égales (le reliquat va à la dernière).", values: c ? { classe: c.classe, total: c.echeances.reduce((a, y) => a + Number(y.montant), 0), nb: c.echeances.length, debut: c.echeances[0].date, pas: 1 } : { nb: 3, pas: 3, debut: today },
      fields: [{ name: "classe", label: "Classe", required: true, suggest: cl }, { name: "total", label: `Montant annuel (${curOf(e).symbole})`, type: "number", min: 0, required: true }, { name: "nb", label: "Nombre d'échéances", type: "number", min: 1, max: 12, required: true }, { name: "debut", label: "Première échéance", type: "date", required: true }, { name: "pas", label: "Intervalle (mois)", type: "number", min: 1, max: 12, required: true }],
      onSubmit: async (v) => { const nb = Math.max(1, Math.min(12, Number(v.nb))), part = Math.floor(Number(v.total) / nb), ech = Array.from({ length: nb }, (_, i) => { const d = new Date(v.debut + "T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + i * Number(v.pas)); return { date: d.toISOString().slice(0, 10), montant: i === nb - 1 ? Number(v.total) - part * (nb - 1) : part, libelle: `Échéance ${i + 1}` }; });
        const rest = items.filter((x) => !(x.kind === "frais_classe" && nm(x.classe) === nm(v.classe))); await API.dataSave(cy, "finances", [...rest, { id: uid(), kind: "frais_classe", classe: v.classe, rubrique: "Scolarité", echeances: ech }], st.version); toast("Échéancier enregistré", "ok"); route(); } }); };
  ACT["fr-enligne"] = async () => { let L; try { L = (await API.paiementsEnLigne()).filter((x) => x.cycle === cy); } catch (er) { return toast(errMsg(er), "bad"); }
    const stl = { PAYE: ["actif", "Payé"], EN_ATTENTE: ["essai", "En attente"], ECHEC: ["suspendu", "Échec"] };
    modal({ wide: true, title: "Paiements en ligne reçus via le portail", body: `<p class="mut sm" style="margin-top:0">Chaque paiement confirmé doit être transformé en reçu numéroté pour rester dans votre comptabilité et le contrôle interne.</p><div class="tw"><table class="t"><thead><tr><th>Date</th><th>Élève</th><th class="r">Montant</th><th>Statut</th><th></th></tr></thead><tbody>${L.map((x) => { const el2 = D.eleves.find((y) => String(y.matricule || "").toLowerCase() === x.matricule) || D.eleves.find((y) => nm(y.nom) === nm(x.eleve)); return `<tr><td>${dt(String(x.created_at).slice(0, 10))}</td><td>${esc(x.eleve)}</td><td class="r">${money(x.montant, e)}</td><td><span class="pill ${stl[x.statut][0]}">${stl[x.statut][1]}</span></td><td class="acts">${x.statut === "PAYE" ? (x.recu_cree ? `<span class="mut sm">Reçu créé</span>` : (P.create && el2 ? `<button class="btn sm" data-act="fr-pay" data-id="${el2.id}" data-m="${x.montant}" data-pid="${x.id}">Créer le reçu</button>` : "")) : ""}</td></tr>`; }).join("") || `<tr><td colspan="5" class="empty">Aucun paiement en ligne pour le moment.</td></tr>`}</tbody></table></div>`, actions: [{ label: "Fermer" }] }); };
  ACT["fr-pay"] = (el) => { if (el.dataset.pid) document.querySelectorAll(".mback").forEach((m) => m.remove()); const x = D.eleves.find((y) => y.id === el.dataset.id), s = sit(x);
    formModal({ title: "Encaisser — " + x.nom, submit: "Enregistrer le reçu", intro: `Reste exigible à ce jour : <b>${money(s.retard, e)}</b> · Reste total : <b>${money(s.reste, e)}</b>`, values: { montant: el.dataset.m || s.retard || s.reste, numero: prochainNum(), obs: el.dataset.pid ? "Paiement en ligne" : "" }, fields: [{ name: "montant", label: `Montant reçu (${curOf(e).symbole})`, type: "number", min: 1, required: true }, { name: "numero", label: "N° de reçu", type: "number", min: 1, required: true }, { name: "obs", label: "Observation" }],
      onSubmit: async (v) => { const rec = { id: uid(), type: "recu", libelle: "Scolarité — " + x.nom + (v.obs ? " (" + v.obs + ")" : ""), eleve: x.nom, numero: Number(v.numero), montant: Number(v.montant), statut: "", date: today };
        try { await API.dataSave(cy, "finances", [...items, rec], st.version); if (el.dataset.pid) await API.paiementRecuCree(el.dataset.pid).catch(() => {}); toast("Reçu n° " + v.numero + " enregistré", "ok"); route(); if (P.print) setTimeout(() => printRecu(e, rec), 400); } catch (er) { if (er.code === "CONFLIT_VERSION") { toast(errMsg(er), "bad"); route(); return false; } throw er; } } }); };
  ACT["fr-rel"] = (el) => { const x = D.eleves.find((y) => y.id === el.dataset.id), s = sit(x); let cum = 0;
    printSchool(e, `Situation financière — ${esc(x.nom)}`, `<p>Classe : <b>${esc(x.classe || "")}</b> · Matricule : ${esc(x.matricule || "—")} · Parent : ${esc(x.tuteur || "—")}</p><table class="t"><thead><tr><th>Échéance</th><th>Date limite</th><th class="r">Montant</th><th class="r">Cumul payé</th><th>État</th></tr></thead><tbody>${s.ech.map((y) => { cum += Number(y.montant); const ok = s.paye >= cum; return `<tr><td>${esc(y.libelle)}</td><td>${dt(y.date)}</td><td class="r">${money(y.montant, e)}</td><td class="r">${money(Math.min(s.paye, cum), e)}</td><td>${ok ? "Réglée" : y.date < today ? "En retard" : "À venir"}</td></tr>`; }).join("")}</tbody><tfoot><tr><th colspan="2">Total</th><th class="r">${money(s.total, e)}</th><th class="r">${money(s.paye, e)}</th><th>Reste : ${money(s.reste, e)}</th></tr></tfoot></table><h4>Reçus</h4><table class="t"><tbody>${recus.filter((r) => nm(r.eleve) === nm(x.nom)).map((r) => `<tr><td>N° ${r.numero}</td><td>${esc(r.libelle)}</td><td class="r">${money(r.montant, e)}</td></tr>`).join("") || `<tr><td>Aucun paiement</td></tr>`}</tbody></table>`, "frais"); };
  ACT["fr-retards"] = () => { const L = D.eleves.map((x) => ({ x, s: sit(x) })).filter((r) => r.s.retard > 0);
    printSchool(e, "Élèves en retard de paiement", `<table class="t"><thead><tr><th>Élève</th><th>Classe</th><th>Parent</th><th>Téléphone</th><th class="r">Exigible</th><th class="r">Payé</th><th class="r">Retard</th></tr></thead><tbody>${L.map(({ x, s }) => `<tr><td>${esc(x.nom)}</td><td>${esc(x.classe || "")}</td><td>${esc(x.tuteur || "")}</td><td>${esc(x.tel || "")}</td><td class="r">${money(s.du, e)}</td><td class="r">${money(s.paye, e)}</td><td class="r"><b>${money(s.retard, e)}</b></td></tr>`).join("")}</tbody><tfoot><tr><th colspan="6">Total des retards</th><th class="r">${money(L.reduce((a, r) => a + r.s.retard, 0), e)}</th></tr></tfoot></table>`, "frais"); };
  const lignes = D.eleves.filter((x) => (!FRAIS.classe || nm(x.classe) === nm(FRAIS.classe))).map((x) => ({ x, s: sit(x) })).filter((r) => !FRAIS.statut || r.s.statut === FRAIS.statut);
  const T = lignes.reduce((a, r) => ({ du: a.du + r.s.du, paye: a.paye + r.s.paye, retard: a.retard + r.s.retard }), { du: 0, paye: 0, retard: 0 });
  shellEcole(e, "finances", "Frais scolaires par échéance", `${tabs}<div class="card" style="margin-bottom:14px"><h3 style="margin-top:0">Échéanciers par classe</h3><div class="tw"><table class="t"><thead><tr><th>Classe</th><th class="r">Total annuel</th><th>Échéances</th><th></th></tr></thead><tbody>${cfg.map((c) => `<tr><td>${esc(c.classe)}</td><td class="r">${money(c.echeances.reduce((a, y) => a + Number(y.montant), 0), e)}</td><td class="sm">${c.echeances.map((y) => `${dt(y.date)} : ${money(y.montant, e)}`).join(" · ")}</td><td class="acts">${P.update ? `<button class="ib" data-act="fr-cfg" data-id="${c.id}" title="Modifier">${ic("edit")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">Aucun échéancier : ajoutez-en un par classe.</td></tr>`}</tbody></table></div>${P.create ? `<p style="margin:10px 0 0"><button class="btn" data-act="fr-cfg">${ic("plus")} Définir un échéancier</button></p>` : ""}</div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><div class="f" style="margin:0"><label>Classe</label><select data-act="fr-sel" data-k="classe" data-chg><option value="">Toutes</option>${cl.map((c) => `<option ${c === FRAIS.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div><div class="f" style="margin:0"><label>Situation</label><select data-act="fr-sel" data-k="statut" data-chg>${["", "En retard", "À jour", "Soldé", "Non configuré"].map((s) => `<option value="${s}" ${s === FRAIS.statut ? "selected" : ""}>${s || "Toutes"}</option>`).join("")}</select></div><span style="flex:1"></span>${P.print ? `<button class="btn line" data-act="fr-retards">${ic("print")} Liste des retards</button><button class="btn line" data-act="fr-lot">${ic("mail")} Relances en lot</button>` : ""}<button class="btn line" data-act="fr-enligne">${ic("coin")} Paiements en ligne</button></div>
    <div class="tw"><table class="t"><thead><tr><th>Élève</th><th>Classe</th><th class="r">Exigible à ce jour</th><th class="r">Payé</th><th class="r">Retard</th><th>Prochaine échéance</th><th>Situation</th><th></th></tr></thead><tbody>${lignes.map(({ x, s }) => `<tr><td>${esc(x.nom)}</td><td>${esc(x.classe || "")}</td><td class="r">${money(s.du, e)}</td><td class="r">${money(s.paye, e)}</td><td class="r ${s.retard > 0 ? "note-bad" : ""}">${money(s.retard, e)}</td><td class="sm">${s.prochaine ? dt(s.prochaine.date) : "—"}</td><td><span class="pill ${s.statut === "En retard" ? "suspendu" : s.statut === "Non configuré" ? "essai" : "actif"}">${s.statut}</span></td><td class="acts">${P.create && s.c ? `<button class="ib" data-act="fr-pay" data-id="${x.id}" title="Encaisser">${ic("coin")}</button>` : ""}${P.print && s.c ? `<button class="ib" data-act="fr-rel" data-id="${x.id}" title="Situation de l'élève">${ic("file")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="8" class="empty">Aucun élève</td></tr>`}</tbody>
    <tfoot><tr><th colspan="2">Total (${lignes.length} élève(s))</th><th class="r">${money(T.du, e)}</th><th class="r">${money(T.paye, e)}</th><th class="r">${money(T.retard, e)}</th><th colspan="3"></th></tr></tfoot></table></div><p class="mut sm" style="margin-top:12px">Les paiements sont les reçus de la section « Frais et encaissements » liés à l'élève : un reçu annulé n'est plus compté.</p>`);
});

/* ======================= EXAMENS : CENTRES MULTIPLES ======================= */
let CENT = { examen: "" };
addRoute("app", /^\/app\/centres$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.examens; if (!(P && P.read)) return go("/app");
  const cycles = e.cycles.filter((c) => c.est_actif || c.acces); if (!cycles.length) return go("/app");
  if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle; const cy = CY_SEL;
  ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
  const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
  const st = await API.dataGet(cy, "examens"), items = st.payload, centres = items.filter((x) => x.kind === "centre" && !x._del), cand = items.filter((x) => !x.kind && !x._del);
  const exs = noms(cand, "examen"); if (!exs.includes(CENT.examen)) CENT.examen = exs[0] || "";
  const sel = cand.filter((x) => x.examen === CENT.examen), capDe = (c) => centres.filter((k) => k.nom === c).reduce((a, k) => a + Number(k.capacite || 0), 0);
  const save = async (next, msg) => { try { await API.dataSave(cy, "examens", next, st.version); toast(msg || "Enregistré", "ok"); } catch (er) { toast(errMsg(er), "bad"); } route(); };
  ACT["ce-sel"] = (el) => { CENT.examen = el.value; route(); };
  ACT["ce-add"] = (el) => { const c = el && el.dataset.id ? centres.find((x) => x.id === el.dataset.id) : null; formModal({ title: c ? "Modifier le centre" : "Nouveau centre d'examen", values: c || { capacite: 60 }, fields: [{ name: "nom", label: "Nom du centre", required: true }, { name: "adresse", label: "Adresse / localité" }, { name: "capacite", label: "Capacité (candidats)", type: "number", min: 1, required: true }, { name: "prefixe", label: "Préfixe des numéros de table", hint: "Ex. A → A-001, A-002…" }],
    onSubmit: async (v) => { await API.dataSave(cy, "examens", c ? items.map((x) => (x.id === c.id ? { ...x, ...v } : x)) : [...items, { id: uid(), kind: "centre", ...v }], st.version); toast("Centre enregistré", "ok"); route(); } }); };
  ACT["ce-del"] = (el) => confirmBox("Supprimer ce centre ? Les candidats affectés restent mais perdent leur centre.", () => { const c = centres.find((x) => x.id === el.dataset.id); save(items.filter((x) => x.id !== c.id).map((x) => (!x.kind && x.centre === c.nom ? { ...x, centre: "", table: "" } : x)), "Centre supprimé"); }, { danger: true, yes: "Supprimer" });
  ACT["ce-rep"] = () => {
    if (!centres.length) return toast("Créez d'abord au moins un centre", "bad");
    const total = centres.reduce((a, c) => a + Number(c.capacite), 0); if (sel.length > total) return toast(`Capacité insuffisante : ${sel.length} candidats pour ${total} places`, "bad");
    confirmBox(`Répartir ${sel.length} candidat(s) de « ${esc(CENT.examen)} » dans ${centres.length} centre(s) ? Les affectations actuelles seront remplacées (ordre alphabétique, remplissage centre par centre).`, () => {
      const ordre = [...sel].sort((a, b) => String(a.eleve).localeCompare(b.eleve, "fr")), aff = {}; let ci = 0, n = 0;
      ordre.forEach((x) => { while (ci < centres.length - 1 && n >= Number(centres[ci].capacite)) { ci++; n = 0; } n++; const c = centres[ci]; aff[x.id] = { centre: c.nom, table: `${c.prefixe || c.nom.slice(0, 1).toUpperCase()}-${String(n).padStart(3, "0")}` }; });
      save(items.map((x) => (aff[x.id] ? { ...x, ...aff[x.id] } : x)), "Répartition effectuée"); }, { yes: "Répartir" }); };
  ACT["ce-liste"] = () => { API.journaliserImpression("examens", "Listes par centre " + CENT.examen, cy).catch(() => {});
    const par = noms(sel.filter((x) => x.centre), "centre"); printSchool(e, `Listes des candidats — ${esc(CENT.examen)}`, par.map((c) => `<section class="bul"><h3>Centre : ${esc(c)}</h3><table class="t"><thead><tr><th>N° de table</th><th>Candidat</th></tr></thead><tbody>${sel.filter((x) => x.centre === c).sort((a, b) => String(a.table).localeCompare(b.table)).map((x) => `<tr><td>${esc(x.table)}</td><td>${esc(x.eleve)}</td></tr>`).join("")}</tbody></table></section>`).join("") || "<p>Aucun candidat réparti.</p>", "bulletins"); };
  ACT["ce-conv"] = () => { API.journaliserImpression("examens", "Convocations " + CENT.examen, cy).catch(() => {});
    printSchool(e, `Convocations — ${esc(CENT.examen)}`, sel.filter((x) => x.centre).map((x) => `<section class="bul" style="border:1px solid #999;padding:10px;margin-bottom:10px;break-inside:avoid"><b>CONVOCATION — ${esc(CENT.examen)}</b><br>Candidat(e) : <b>${esc(x.eleve)}</b><br>Centre : <b>${esc(x.centre)}</b> ${esc((centres.find((c) => c.nom === x.centre) || {}).adresse || "")}<br>N° de table : <b>${esc(x.table)}</b></section>`).join("") || "<p>Aucun candidat réparti.</p>", "bulletins"); };
  shellEcole(e, "examens", "Centres d'examen", `${tabs}<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><a class="btn line" href="#/app/a/PEDAGOGIE/examens">Candidats</a><div class="f" style="margin:0"><label>Examen</label><select data-act="ce-sel" data-chg>${exs.map((x) => `<option ${x === CENT.examen ? "selected" : ""}>${esc(x)}</option>`).join("") || "<option>—</option>"}</select></div><span style="flex:1"></span>${P.create ? `<button class="btn line" data-act="ce-add">${ic("plus")} Centre</button>` : ""}${P.update ? `<button class="btn" data-act="ce-rep" ${sel.length ? "" : "disabled"}>${ic("refresh")} Répartir automatiquement</button>` : ""}</div>
    <div class="tw"><table class="t"><thead><tr><th>Centre</th><th>Adresse</th><th class="r">Capacité</th><th class="r">Affectés (${esc(CENT.examen)})</th><th></th></tr></thead><tbody>${centres.map((c) => `<tr><td><b>${esc(c.nom)}</b></td><td>${esc(c.adresse || "")}</td><td class="r">${c.capacite}</td><td class="r">${sel.filter((x) => x.centre === c.nom).length}</td><td class="acts">${P.update ? `<button class="ib" data-act="ce-add" data-id="${c.id}" title="Modifier">${ic("edit")}</button>` : ""}${P.delete ? `<button class="ib" data-act="ce-del" data-id="${c.id}" title="Supprimer">${ic("trash")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucun centre</td></tr>`}</tbody></table></div>
    <h3 style="margin-top:18px">Candidats (${sel.length}) ${sel.filter((x) => !x.centre).length ? `<span class="pill essai">${sel.filter((x) => !x.centre).length} sans centre</span>` : ""}</h3>
    <div style="margin-bottom:8px">${P.print ? `<button class="btn line sm" data-act="ce-liste">${ic("print")} Listes par centre</button> <button class="btn line sm" data-act="ce-conv">${ic("print")} Convocations</button>` : ""}</div>
    <div class="tw"><table class="t"><thead><tr><th>Candidat</th><th>Centre</th><th>N° de table</th><th>Résultat</th></tr></thead><tbody>${sel.map((x) => `<tr><td>${esc(x.eleve)}</td><td>${esc(x.centre || "—")}</td><td>${esc(x.table || "—")}</td><td>${esc(x.resultat || "")}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">Aucun candidat : ajoutez-en dans « Candidats » ou importez une liste.</td></tr>`}</tbody></table></div>`);
});
