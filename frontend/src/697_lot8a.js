/* ======================================================================
   LOT 8 (A) — Finances (remises, dépenses & trésorerie, stocks, comptabilité V2) et Scolarité
   (inscriptions, passage en classe supérieure, documents officiels).
   Tout est ajouté à côté de l'existant : aucune donnée existante n'est modifiée.
   ====================================================================== */
const nz = (v) => Number(v) || 0;
const CSV_DL = (nom, rows) => { const q = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"'; const b = new Blob(["\ufeff" + rows.map((r) => r.map(q).join(";")).join("\n")], { type: "text/csv;charset=utf-8" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = nom; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
/* Page par cycle avec permission propre (variante de pageScol) */
function pageP(path, perm, nav, lib, build) {
  addRoute("app", new RegExp(`^/app/${path}$`), async (m, e) => {
    if (!e.acces_modules) return go("/app/abonnement");
    const P = ST.perms[perm]; if (!(P && P.read)) return go("/app");
    const cycles = e.cycles.filter((c) => c.est_actif || c.acces);
    if (!cycles.length) return shellEcole(e, nav, lib, `<div class="card empty">Aucun cycle actif.</div>`);
    if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle;
    const cy = CY_SEL, c = cycles.find((x) => x.cycle === cy);
    ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
    const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
    if (!c.acces) return shellEcole(e, nav, lib, `${tabs}<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[cy]} verrouillé</h3><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
    try { const html = await build({ e, P, cy, tabs }); if (html != null) shellEcole(e, nav, lib, tabs + html); }
    catch (er) { shellEcole(e, nav, lib, `${tabs}<div class="card empty">${esc(errMsg(er))}</div>`); }
  });
}
const kpi = (l, v, sub) => `<div class="card"><div class="mut sm">${l}</div><b style="font-size:20px">${v}</b>${sub ? `<div class="mut sm">${sub}</div>` : ""}</div>`;
const kpis = (...a) => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px;margin-bottom:12px">${a.join("")}</div>`;

/* ---------- Remises, bourses, prises en charge : calcul partagé avec « Frais scolaires par échéance » ---------- */
function remiseDe(nomEleve, brut, remises) {
  let tot = 0; const det = [];
  (remises || []).filter((r) => !r._del && nm(r.eleve) === nm(nomEleve) && r.actif !== "Non").forEach((r) => {
    const plein = r.type === "Bourse totale" || ((r.type || "").startsWith("Exonération") && !nz(r.valeur));
    const v = plein ? brut : r.mode === "Montant" ? nz(r.valeur) : brut * nz(r.valeur) / 100;
    det.push({ type: r.type, organisme: r.organisme || "", v }); tot += v;
  });
  return { total: Math.min(brut, Math.round(tot)), det };
}
/* Report financier N-1 : arriéré (solde antérieur) et trop-perçu (avoir), stockés dans « finances » (kind: report) */
function reportDe(nomEleve, fin) {
  const L = (fin || []).filter((x) => x.kind === "report" && !x._del && nm(x.eleve) === nm(nomEleve));
  return { solde: L.reduce((a, x) => a + nz(x.solde), 0), avoir: L.reduce((a, x) => a + nz(x.avoir), 0), paye: L.reduce((a, x) => a + nz(x.paye_ante), 0), L };   /* Lot 21 : paye = encaissements déjà comptés dans le report (évite de les compter deux fois l'année suivante) */
}

Object.assign(COLL, {
  inscriptions: { lib: "Inscriptions", needs: ["eleves", "classes"], cols: [["date", "Date"], ["eleve", "Élève"], ["classe", "Classe"], ["type", "Type"], ["annee", "Année"], ["statut", "Statut"]],
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) }, { name: "classe", label: "Classe", required: true, suggest: noms(c.classes) },
      { name: "type", label: "Type", type: "select", options: ["Inscription", "Réinscription"].map((x) => [x, x]) }, { name: "annee", label: "Année scolaire", value: anneeScolaire() }, { name: "statut", label: "Statut", type: "select", options: ["Validée", "En attente", "Refusée"].map((x) => [x, x]) }],
    aide: "Registre des inscriptions et réinscriptions par année scolaire. Le passage en classe supérieure y inscrit automatiquement les réinscriptions.",
    toolbar: () => "" },
  remises: { lib: "Remises et bourses", needs: ["eleves"], cols: [["eleve", "Élève"], ["type", "Type"], ["mode", "Mode"], ["valeur", "Valeur"], ["organisme", "Organisme / motif"], ["actif", "Actif"]],
    f: (cy, c) => [{ name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) },
      { name: "type", label: "Type", type: "select", options: ["Réduction fratrie", "Bourse partielle", "Bourse totale", "Exonération (enfant d'enseignant)", "Prise en charge tiers / ONG"].map((x) => [x, x]) },
      { name: "mode", label: "Mode", type: "select", options: [["%", "Pourcentage (%)"], ["Montant", "Montant fixe"]] }, { name: "valeur", label: "Valeur", type: "number", min: 0, hint: "Inutile pour une bourse totale ou une exonération complète." },
      { name: "organisme", label: "Organisme / motif" }, { name: "actif", label: "Actif", type: "select", options: [["Oui", "Oui"], ["Non", "Non"]] }],
    finaliser: (v) => ({ ...v, actif: v.actif || "Oui" }),
    toolbar: () => `<button class="btn line" data-act="rm-frat">${ic("users")} Appliquer la fratrie</button><button class="btn line" data-act="rm-net">${ic("coin")} Net à payer par élève</button>`,
    aide: "Le net à payer = frais de la classe − remises/bourses/prises en charge + solde antérieur N-1 − avoir. Il est recalculé automatiquement dans « Frais scolaires par échéance »." },
  depenses: { lib: "Dépenses et trésorerie", cols: [["date", "Date"], ["categorie", "Catégorie"], ["libelle", "Libellé"], ["sens", "Sens"], ["compte", "Compte"], ["montant", "Montant"]], money: "montant",
    f: () => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "categorie", label: "Catégorie", type: "select", options: ["Loyer", "Eau / électricité", "Fournitures", "Entretien", "Transport", "Communication", "Impôts et taxes", "Salaires (autres)", "Autre"].map((x) => [x, x]) },
      { name: "libelle", label: "Libellé", required: true }, { name: "sens", label: "Sens", type: "select", options: ["Sortie", "Entrée (apport)", "Virement Caisse → Banque", "Virement Banque → Caisse"].map((x) => [x, x]) },
      { name: "compte", label: "Compte", type: "select", options: ["Caisse", "Banque"].map((x) => [x, x]) }, { name: "montant", label: "Montant", type: "number", min: 1, required: true }, { name: "piece", label: "N° de pièce / justificatif" }],
    toolbar: () => `<a class="btn line" href="#/app/tresorerie">${ic("coin")} Trésorerie Caisse / Banque</a>`,
    aide: "Les salaires marqués « Payé » dans la paie sont reversés automatiquement en charges dans la trésorerie : inutile de les ressaisir." },
});

/* ---- Remises : fratrie automatique et net à payer ---- */
const CTXF = async () => { const C = CURC; const [fin, D] = [await API.dataGet(C.cy, "finances").catch(() => ({ payload: [] })), await chargerCtx(C.cy, ["eleves", "classes", "remises"])]; return { fin: fin.payload.filter((x) => !x._del), D }; };
async function netEleves(cy) {
  const fin = (await API.dataGet(cy, "finances").catch(() => ({ payload: [] }))).payload.filter((x) => !x._del), D = await chargerCtx(cy, ["eleves", "remises"]);
  const cfg = fin.filter((x) => x.kind === "frais_classe"), recus = fin.filter((x) => !x.kind && x.type === "recu" && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE" && x.eleve);
  return D.eleves.map((x) => { const c = cfg.find((k) => nm(k.classe) === nm(x.classe)), brut = c ? c.echeances.reduce((a, y) => a + nz(y.montant), 0) : 0, rm = remiseDe(x.nom, brut, D.remises), rep = reportDe(x.nom, fin), net = Math.max(0, brut - rm.total + rep.solde - rep.avoir), paye = Math.max(0, recus.filter((r) => nm(r.eleve) === nm(x.nom)).reduce((a, r) => a + nz(r.montant), 0) - rep.paye);
    return { x, brut, rm, rep, net, paye, reste: Math.max(0, net - paye) }; });
}
ACT["rm-net"] = async () => { const C = CURC, e = C.e, L = await netEleves(C.cy);
  const T = L.reduce((a, r) => ({ brut: a.brut + r.brut, rm: a.rm + r.rm.total, net: a.net + r.net }), { brut: 0, rm: 0, net: 0 });
  printSchool(e, "Net à payer par élève — " + esc(anneeScolaire()), `<table class="t"><thead><tr><th>Élève</th><th>Classe</th><th class="r">Frais</th><th class="r">Remises / bourses</th><th class="r">Solde antérieur</th><th class="r">Avoir</th><th class="r">Net à payer</th><th class="r">Payé</th><th class="r">Reste</th></tr></thead><tbody>${L.map((r) => `<tr><td>${esc(r.x.nom)}</td><td>${esc(r.x.classe || "")}</td><td class="r">${money(r.brut, e)}</td><td class="r">${r.rm.total ? "− " + money(r.rm.total, e) : "—"}</td><td class="r">${r.rep.solde ? money(r.rep.solde, e) : "—"}</td><td class="r">${r.rep.avoir ? money(r.rep.avoir, e) : "—"}</td><td class="r"><b>${money(r.net, e)}</b></td><td class="r">${money(r.paye, e)}</td><td class="r">${money(r.reste, e)}</td></tr>`).join("")}</tbody><tfoot><tr><th colspan="2">Total</th><th class="r">${money(T.brut, e)}</th><th class="r">− ${money(T.rm, e)}</th><th colspan="2"></th><th class="r">${money(T.net, e)}</th><th colspan="2"></th></tr></tfoot></table>`); };
ACT["rm-frat"] = async () => { const C = CURC, { D } = await CTXF();
  const fam = {}; D.eleves.forEach((x) => { const k = nm(x.tel) || nm(x.tuteur); if (k) (fam[k] = fam[k] || []).push(x); });
  const cible = []; Object.values(fam).filter((l) => l.length > 1).forEach((l) => l.slice(1).forEach((x) => { if (!D.remises.some((r) => r.type === "Réduction fratrie" && nm(r.eleve) === nm(x.nom))) cible.push(x); }));
  if (!cible.length) return toast("Aucune fratrie détectée (même parent ou même téléphone) sans réduction.", "ok");
  formModal({ title: "Réduction fratrie", submit: "Appliquer", intro: `<b>${cible.length}</b> élève(s) concernés (2ᵉ enfant et suivants d'une même famille) :<br><small>${cible.slice(0, 12).map((x) => esc(x.nom)).join(", ")}${cible.length > 12 ? "…" : ""}</small>`, values: { pct: 10 }, fields: [{ name: "pct", label: "Réduction (%)", type: "number", min: 1, max: 100, required: true }],
    onSubmit: async (v) => { await C.persist([...C.items, ...cible.map((x) => ({ id: uid(), eleve: x.nom, type: "Réduction fratrie", mode: "%", valeur: nz(v.pct), organisme: "Fratrie", actif: "Oui" }))]); } }); };

/* Application des remises dans « Frais scolaires par échéance » (695_extras.js) — patch de calcul */
/* ---- Finances : compte (Caisse / Banque) sur les encaissements ---- */
{ const f0 = COLL.finances.f; COLL.finances.f = (cy, c) => { const L = f0(cy, c); return L.some((x) => x.name === "compte") ? L : [...L, { name: "compte", label: "Compte d'encaissement", type: "select", options: [["Caisse", "Caisse"], ["Banque", "Banque / Mobile money"]] }]; }; }

/* ---------- Trésorerie : Caisse / Banque, salaires reversés automatiquement ---------- */
function tresoData(fin, dep, per) {
  const L = [];
  fin.filter((x) => !x.kind && !x._del && (x.type === "recu" || x.type === "Recette") && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE").forEach((x) => L.push({ date: x.date || "", lib: x.libelle || "Encaissement", cat: "Encaissements", compte: x.compte || "Caisse", entree: nz(x.montant), sortie: 0, auto: false }));
  fin.filter((x) => !x.kind && !x._del && x.type === "Dépense").forEach((x) => L.push({ date: x.date || "", lib: x.libelle, cat: "Dépenses (finances)", compte: x.compte || "Caisse", entree: 0, sortie: nz(x.montant), auto: false }));
  dep.filter((x) => !x._del).forEach((x) => { const m = nz(x.montant), c = x.compte || "Caisse";
    if (x.sens === "Virement Caisse → Banque") { L.push({ date: x.date, lib: x.libelle, cat: "Virement", compte: "Caisse", entree: 0, sortie: m }, { date: x.date, lib: x.libelle, cat: "Virement", compte: "Banque", entree: m, sortie: 0 }); }
    else if (x.sens === "Virement Banque → Caisse") { L.push({ date: x.date, lib: x.libelle, cat: "Virement", compte: "Banque", entree: 0, sortie: m }, { date: x.date, lib: x.libelle, cat: "Virement", compte: "Caisse", entree: m, sortie: 0 }); }
    else if (String(x.sens).startsWith("Entrée")) L.push({ date: x.date, lib: x.libelle, cat: "Apport", compte: c, entree: m, sortie: 0 });
    else L.push({ date: x.date, lib: x.libelle, cat: x.categorie || "Autre", compte: c, entree: 0, sortie: m }); });
  per.filter((p) => p.kind === "paie" && !p._del && p.statut === "Payé").forEach((p) => { const net = Math.max(0, nz(p.base) + nz(p.primes) + nz(p.heures_sup) + nz(p.vac) - nz(p.retenues) - nz(p.avance)); L.push({ date: p.date_paiement || p.date || (p.mois ? p.mois + "-28" : ""), lib: `Salaire ${p.mois || ""} — ${p.personne}`, cat: "Salaires (automatique)", compte: p.mode === "Virement" || p.mode === "Mobile money" || p.mode === "Chèque" ? "Banque" : "Caisse", entree: 0, sortie: net, auto: true }); });
  return L.sort((a, b) => String(b.date).localeCompare(String(a.date)));
}
pageP("tresorerie", "depenses", "depenses", "Trésorerie", async ({ e, cy }) => {
  const fin = (await API.dataGet(cy, "finances").catch(() => ({ payload: [] }))).payload, dep = (await API.dataGet(cy, "depenses").catch(() => ({ payload: [] }))).payload, per = (await API.dataGet(cy, "personnel").catch(() => ({ payload: [] }))).payload;
  const L = tresoData(fin, dep, per), solde = (c) => L.filter((x) => x.compte === c).reduce((a, x) => a + x.entree - x.sortie, 0);
  const ch = {}; L.filter((x) => x.sortie && x.cat !== "Virement").forEach((x) => { ch[x.cat] = (ch[x.cat] || 0) + x.sortie; });
  ACT["tr-print"] = () => printSchool(e, "Journal de trésorerie", `<p>Solde Caisse : <b>${money(solde("Caisse"), e)}</b> · Solde Banque : <b>${money(solde("Banque"), e)}</b></p><table class="t"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Compte</th><th class="r">Entrée</th><th class="r">Sortie</th></tr></thead><tbody>${L.map((x) => `<tr><td>${dt(x.date)}</td><td>${esc(x.lib)}</td><td>${esc(x.cat)}</td><td>${x.compte}</td><td class="r">${x.entree ? money(x.entree, e) : ""}</td><td class="r">${x.sortie ? money(x.sortie, e) : ""}</td></tr>`).join("")}</tbody></table>`);
  return `<div style="display:flex;gap:10px;margin-bottom:12px"><a class="btn line" href="#/app/a/FINANCES/depenses">${ic("list")} Journal des dépenses</a><button class="btn line" data-act="tr-print">${ic("print")} Imprimer le journal</button></div>
    ${kpis(kpi("Solde Caisse", money(solde("Caisse"), e)), kpi("Solde Banque", money(solde("Banque"), e)), kpi("Trésorerie totale", money(solde("Caisse") + solde("Banque"), e)), kpi("Charges de la période", money(Object.values(ch).reduce((a, b) => a + b, 0), e)))}
    <div class="card" style="margin-bottom:12px"><h3 style="margin-top:0">Charges par catégorie</h3>${Object.entries(ch).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<div style="display:flex;justify-content:space-between;border-bottom:1px solid var(--line);padding:6px 0"><span>${esc(k)}</span><b>${money(v, e)}</b></div>`).join("") || `<p class="mut">Aucune charge enregistrée.</p>`}</div>
    <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th>Compte</th><th class="r">Entrée</th><th class="r">Sortie</th></tr></thead><tbody>${L.slice(0, 200).map((x) => `<tr><td>${dt(x.date)}</td><td>${esc(x.lib)}${x.auto ? ' <em class="bdg">Auto</em>' : ""}</td><td>${esc(x.cat)}</td><td>${x.compte}</td><td class="r">${x.entree ? money(x.entree, e) : ""}</td><td class="r">${x.sortie ? money(x.sortie, e) : ""}</td></tr>`).join("")}</tbody></table></div>`;
});

/* ---------- Stocks & fournitures : entrées / sorties, alertes de seuil minimum ---------- */
const stockDe = (items) => { const art = items.filter((x) => x.kind === "article" && !x._del), mv = items.filter((x) => x.kind === "mvt" && !x._del);
  return art.map((a) => { const s = mv.filter((m) => nm(m.article) === nm(a.nom)).reduce((t, m) => t + (m.sens === "Entrée" ? nz(m.qte) : -nz(m.qte)), 0); return { ...a, stock: s, alerte: s <= nz(a.seuil) }; }); };
pageP("stocks", "stocks", "stocks", "Stocks et fournitures", async ({ e, cy, P }) => {
  const st = await API.dataGet(cy, "stocks"), items = st.payload, A = stockDe(items), mv = items.filter((x) => x.kind === "mvt" && !x._del).sort((a, b) => String(b.date).localeCompare(a.date));
  const save = async (next) => { try { await API.dataSave(cy, "stocks", next, st.version); toast("Enregistré", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); route(); } };
  ACT["st-art"] = () => formModal({ title: "Nouvel article", fields: [{ name: "nom", label: "Article", required: true }, { name: "categorie", label: "Catégorie", type: "select", options: ["Fournitures", "Tenues", "Matériel", "Entretien", "Autre"].map((x) => [x, x]) }, { name: "unite", label: "Unité", value: "unité" }, { name: "seuil", label: "Seuil minimum (alerte)", type: "number", min: 0, value: 5 }, { name: "stock0", label: "Stock initial", type: "number", min: 0, value: 0 }],
    onSubmit: async (v) => { if (A.some((a) => nm(a.nom) === nm(v.nom))) throw new Error("Cet article existe déjà."); await save([...items, { id: uid(), kind: "article", nom: v.nom, categorie: v.categorie, unite: v.unite, seuil: nz(v.seuil) }, ...(nz(v.stock0) ? [{ id: uid(), kind: "mvt", article: v.nom, sens: "Entrée", qte: nz(v.stock0), date: aujourdhui(), note: "Stock initial" }] : [])]); } });
  ACT["st-mv"] = (el) => { const a = A.find((x) => x.id === el.dataset.id), sens = el.dataset.s;
    formModal({ title: `${sens} — ${a.nom}`, intro: `Stock actuel : <b>${fmt(a.stock)} ${esc(a.unite || "")}</b>`, fields: [{ name: "qte", label: "Quantité", type: "number", min: 1, required: true }, { name: "date", label: "Date", type: "date", value: aujourdhui() }, { name: "note", label: "Note (fournisseur, bénéficiaire…)" }],
      onSubmit: async (v) => { if (sens === "Sortie" && nz(v.qte) > a.stock) throw new Error("Stock insuffisant."); await save([...items, { id: uid(), kind: "mvt", article: a.nom, sens, qte: nz(v.qte), date: v.date, note: v.note || "" }]); } }); };
  ACT["st-seuil"] = (el) => { const a = A.find((x) => x.id === el.dataset.id); formModal({ title: "Seuil minimum — " + a.nom, values: { seuil: a.seuil }, fields: [{ name: "seuil", label: "Seuil minimum", type: "number", min: 0, required: true }], onSubmit: async (v) => { await save(items.map((x) => (x.id === a.id ? { ...x, seuil: nz(v.seuil) } : x))); } }); };
  ACT["st-print"] = () => printSchool(e, "État des stocks", `<table class="t"><thead><tr><th>Article</th><th>Catégorie</th><th class="r">Stock</th><th class="r">Seuil</th><th>Alerte</th></tr></thead><tbody>${A.map((a) => `<tr><td>${esc(a.nom)}</td><td>${esc(a.categorie || "")}</td><td class="r">${fmt(a.stock)} ${esc(a.unite || "")}</td><td class="r">${fmt(a.seuil)}</td><td>${a.alerte ? "À réapprovisionner" : ""}</td></tr>`).join("")}</tbody></table>`);
  const w = P.create || P.update;
  return `${A.filter((a) => a.alerte).length ? `<div class="card" style="border-color:#c0392b;margin-bottom:12px"><b>${ic("alert")} ${A.filter((a) => a.alerte).length} article(s) au seuil minimum :</b> ${A.filter((a) => a.alerte).map((a) => esc(a.nom)).join(", ")}</div>` : ""}
    <div style="display:flex;gap:10px;margin-bottom:12px">${w ? `<button class="btn" data-act="st-art">${ic("plus")} Nouvel article</button>` : ""}<button class="btn line" data-act="st-print">${ic("print")} Imprimer l'état</button></div>
    <div class="tw"><table class="t"><thead><tr><th>Article</th><th>Catégorie</th><th class="r">Stock</th><th class="r">Seuil</th><th></th></tr></thead><tbody>${A.map((a) => `<tr><td>${esc(a.nom)}${a.alerte ? ' <em class="bdg" style="background:#c0392b;color:#fff">Seuil atteint</em>' : ""}</td><td>${esc(a.categorie || "")}</td><td class="r"><b>${fmt(a.stock)}</b> ${esc(a.unite || "")}</td><td class="r">${fmt(a.seuil)}</td><td class="acts">${w ? `<button class="btn sm line" data-act="st-mv" data-s="Entrée" data-id="${a.id}">+ Entrée</button><button class="btn sm line" data-act="st-mv" data-s="Sortie" data-id="${a.id}">− Sortie</button><button class="btn sm line" data-act="st-seuil" data-id="${a.id}">Seuil</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="mut">Aucun article. Créez vos fournitures, tenues et matériels.</td></tr>`}</tbody></table></div>
    <h3>Derniers mouvements</h3><div class="tw"><table class="t"><thead><tr><th>Date</th><th>Article</th><th>Mouvement</th><th class="r">Qté</th><th>Note</th></tr></thead><tbody>${mv.slice(0, 30).map((m) => `<tr><td>${dt(m.date)}</td><td>${esc(m.article)}</td><td>${m.sens}</td><td class="r">${fmt(m.qte)}</td><td>${esc(m.note || "")}</td></tr>`).join("")}</tbody></table></div>`;
});

/* ---------- Comptabilité générale V2 : plan comptable, règles d'imputation, journal généré (lecture seule) ---------- */
const PLAN_DEF = [["706", "Scolarité (frais de scolarité)", "Produit"], ["707", "Services annexes (cantine, transport…)", "Produit"], ["601", "Fournitures consommables", "Charge"], ["605", "Eau, électricité", "Charge"], ["613", "Loyers", "Charge"], ["615", "Entretien et réparations", "Charge"], ["618", "Transports et communication", "Charge"], ["64", "Impôts et taxes", "Charge"], ["66", "Charges de personnel (salaires)", "Charge"], ["571", "Caisse", "Trésorerie"], ["521", "Banque", "Trésorerie"], ["658", "Autres charges", "Charge"]];
const IMPUT_DEF = { "Encaissements": "706", "Loyer": "613", "Eau / électricité": "605", "Fournitures": "601", "Entretien": "615", "Transport": "618", "Communication": "618", "Impôts et taxes": "64", "Salaires (autres)": "66", "Salaires (automatique)": "66", "Dépenses (finances)": "658", "Autre": "658" };
pageP("compta", "compta", "compta", "Comptabilité générale (V2)", async ({ e, cy, P }) => {
  const st = await API.dataGet(cy, "compta"), items = st.payload.filter((x) => !x._del), imp = { ...IMPUT_DEF }; items.filter((x) => x.kind === "imput").forEach((x) => { imp[x.source] = x.compte; });
  const fin = (await API.dataGet(cy, "finances").catch(() => ({ payload: [] }))).payload, dep = (await API.dataGet(cy, "depenses").catch(() => ({ payload: [] }))).payload, per = (await API.dataGet(cy, "personnel").catch(() => ({ payload: [] }))).payload;
  const L = tresoData(fin, dep, per).filter((x) => x.cat !== "Virement" && x.cat !== "Apport"), tres = (c) => (c === "Banque" ? "521" : "571");
  const ecr = L.flatMap((x) => { const cpt = imp[x.cat] || "658"; return x.entree ? [{ date: x.date, lib: x.lib, d: tres(x.compte), c: cpt, m: x.entree }] : [{ date: x.date, lib: x.lib, d: cpt, c: tres(x.compte), m: x.sortie }]; });
  const save = async (next) => { try { await API.dataSave(cy, "compta", next, st.version); toast("Enregistré", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); route(); } };
  ACT["cp-imp"] = (el) => { const src = el.dataset.k; formModal({ title: "Imputation — " + src, values: { compte: imp[src] }, fields: [{ name: "compte", label: "Compte comptable", type: "select", options: PLAN_DEF.map(([n, l]) => [n, `${n} — ${l}`]) }], onSubmit: async (v) => { await save([...items.filter((x) => !(x.kind === "imput" && x.source === src)), { id: uid(), kind: "imput", source: src, compte: v.compte }]); } }); };
  ACT["cp-csv"] = () => CSV_DL("journal_comptable.csv", [["Date", "Libellé", "Compte débit", "Compte crédit", "Montant"], ...ecr.map((x) => [x.date, x.lib, x.d, x.c, x.m])]);
  return `<div class="card" style="margin-bottom:12px"><span class="pill essai">Architecture V2</span> <p class="mut sm" style="margin:6px 0 0">Les encaissements, dépenses et salaires de l'école sont rattachés à un plan comptable simplifié. Les écritures ci-dessous sont <b>générées</b> à partir de vos données, sans les modifier. Grand livre, balance et états financiers : prochaine évolution.</p></div>
    <h3>Règles d'imputation</h3><div class="tw"><table class="t"><thead><tr><th>Source</th><th>Compte</th><th></th></tr></thead><tbody>${Object.keys(IMPUT_DEF).map((k) => `<tr><td>${esc(k)}</td><td>${imp[k]} — ${esc((PLAN_DEF.find((p) => p[0] === imp[k]) || [0, ""])[1])}</td><td class="acts">${P.update || P.create ? `<button class="btn sm line" data-act="cp-imp" data-k="${esc(k)}">Modifier</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <h3>Plan comptable</h3><div class="tw"><table class="t"><thead><tr><th>N°</th><th>Intitulé</th><th>Nature</th></tr></thead><tbody>${PLAN_DEF.map(([n, l, t]) => `<tr><td>${n}</td><td>${l}</td><td>${t}</td></tr>`).join("")}</tbody></table></div>
    <h3>Journal généré (${ecr.length} écritures)</h3><p><button class="btn line" data-act="cp-csv">${ic("download")} Exporter (CSV)</button></p>
    <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Libellé</th><th>Débit</th><th>Crédit</th><th class="r">Montant</th></tr></thead><tbody>${ecr.slice(0, 100).map((x) => `<tr><td>${dt(x.date)}</td><td>${esc(x.lib)}</td><td>${x.d}</td><td>${x.c}</td><td class="r">${money(x.m, e)}</td></tr>`).join("")}</tbody></table></div>`;
});

/* ======================= SCOLARITÉ : PASSAGE EN CLASSE SUPÉRIEURE ======================= */
const SUIV_DEF = {};   // classe → classe d'accueil (mémorisée dans la collection « inscriptions », kind:"passage_cfg")
function suivanteAuto(nom, classes) {
  const m = String(nom).match(/^(.*?)(\d+)\s*(?:e|ème|eme|ère|ere|è|nde|de)?\b(.*)$/i); if (!m) return "";
  const n = Number(m[2]); const c = classes.map((x) => x.nom); const cible = c.find((k) => { const mm = String(k).match(/^(.*?)(\d+)\s*(?:e|ème|eme|ère|ere|è|nde|de)?\b(.*)$/i); return mm && mm[1].trim() === m[1].trim() && Number(mm[2]) === n + 1 && mm[3].trim() === m[3].trim(); });
  return cible || "";
}
pageP("passage", "passage", "passage", "Passage en classe supérieure", async ({ e, cy, P }) => {
  const D = await chargerCtx(cy, ["eleves", "classes", "notes", "matieres", "inscriptions", "examens", "remises"]), fin = (await API.dataGet(cy, "finances").catch(() => ({ payload: [] }))), rem = D;
  const cl = noms(D.classes), ps = e.ecole.echelle_note_passage, cfgs = D.inscriptions.filter((x) => x.kind === "passage_cfg");
  PAS = window.PAS = window.PAS || { classe: "", annee: anneeScolaire() };
  if (!PAS.classe || !cl.includes(PAS.classe)) PAS.classe = cl[0] || "";
  const cible = (c) => (cfgs.find((x) => nm(x.classe) === nm(c)) || {}).vers ?? suivanteAuto(c, D.classes);
  const ev = D.eleves.filter((x) => nm(x.classe) === nm(PAS.classe) && !x.archive);
  const sc = (x) => { const r = moyennesEleve(x.nom, D.notes, D.matieres, "A"); return r.moyenne ?? null; };
  const lignes = ev.map((x) => { const m = sc(x); return { x, m, dec: m === null ? "Maintenu" : m >= ps ? "Admis" : "Redoublant" }; });
  const [fin_p, rep] = [fin.payload, null];
  ACT["ps-sel"] = (el) => { PAS.classe = el.value; route(); };
  ACT["ps-vers"] = () => formModal({ title: "Classe d'accueil — " + PAS.classe, values: { vers: cible(PAS.classe) }, fields: [{ name: "vers", label: "Les admis passent en", suggest: cl, hint: "Laissez vide pour une classe terminale (les admis sont archivés)." }],
    onSubmit: async (v) => { const st = await API.dataGet(cy, "inscriptions"); await API.dataSave(cy, "inscriptions", [...st.payload.filter((x) => !(x.kind === "passage_cfg" && nm(x.classe) === nm(PAS.classe))), { id: uid(), kind: "passage_cfg", classe: PAS.classe, vers: v.vers || "" }], st.version); toast("Enregistré", "ok"); route(); } });
  ACT["ps-go"] = () => {
    const vers = cible(PAS.classe), adm = lignes.filter((l) => l.dec === "Admis"), red = lignes.filter((l) => l.dec !== "Admis");
    formModal({ title: "Confirmer le passage — " + PAS.classe, submit: "Lancer le passage", intro: `<b>${adm.length}</b> admis ${vers ? `→ <b>${esc(vers)}</b>` : "→ <b>archivés</b> (classe terminale)"}.<br><b>${red.length}</b> redoublant(s)/maintenus restent en <b>${esc(PAS.classe)}</b>.<br>Le dossier, la photo, les tuteurs et l'historique des notes sont conservés ; les arriérés deviennent « Solde antérieur N-1 » et les trop-perçus des avoirs.`,
      fields: [{ name: "annee", label: "Nouvelle année scolaire", value: PAS.annee, required: true }],
      onSubmit: async (v) => {
        const [es, fi, ins] = await Promise.all([API.dataGet(cy, "eleves"), API.dataGet(cy, "finances"), API.dataGet(cy, "inscriptions")]);
        const fin0 = fi.payload.filter((x) => !x._del), remises = D.remises || [], cfgF = fin0.filter((x) => x.kind === "frais_classe"), recus = fin0.filter((x) => !x.kind && x.type === "recu" && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE" && x.eleve);
        const reports = [], hist = [], today = aujourdhui();
        const next = es.payload.map((x) => { const l = lignes.find((y) => y.x.id === x.id); if (!l) return x;
          // report financier : situation de l'année qui se termine
          const c = cfgF.find((k) => nm(k.classe) === nm(x.classe)), brut = c ? c.echeances.reduce((a, y) => a + nz(y.montant), 0) : 0, rm = remiseDe(x.nom, brut, remises), r0 = reportDe(x.nom, fin0), net = brut - rm.total + r0.solde - r0.avoir, payeTot = recus.filter((r) => nm(r.eleve) === nm(x.nom)).reduce((a, r) => a + nz(r.montant), 0), paye = Math.max(0, payeTot - r0.paye), diff = net - paye;
          if (c && (diff !== 0 || r0.L.length || payeTot > 0)) reports.push({ id: uid(), kind: "report", eleve: x.nom, solde: diff > 0 ? diff : 0, avoir: diff < 0 ? -diff : 0, paye_ante: payeTot, annee_source: PAS.annee, date: today, libelle: diff > 0 ? "Solde antérieur N-1" : diff < 0 ? "Avoir (trop-perçu N-1)" : "Report soldé" });
          const histo = [...(x.historique || []), { annee: v.annee === PAS.annee ? "précédente" : PAS.annee, classe: x.classe, moyenne: l.m === null ? null : Math.round(l.m * 100) / 100, decision: l.dec }];
          hist.push({ id: uid(), date: today, eleve: x.nom, classe: vers || x.classe, type: l.dec === "Admis" ? "Réinscription" : "Réinscription (redoublement)", annee: v.annee, statut: "Validée" });
          if (l.dec === "Admis") return vers ? { ...x, classe: vers, historique: histo } : { ...x, archive: true, historique: histo };
          return { ...x, historique: histo };
        });
        await API.dataSave(cy, "eleves", next, es.version);
        if (reports.length) await API.dataSave(cy, "finances", [...fi.payload.filter((x) => !(x.kind === "report" && reports.some((r) => nm(r.eleve) === nm(x.eleve)))), ...reports], fi.version);
        await API.dataSave(cy, "inscriptions", [...ins.payload, ...hist], ins.version);
        PAS.annee = v.annee; toast(`Passage effectué : ${adm.length} admis, ${red.length} maintenus`, "ok"); route(); } }); };
  const bil = (l) => lignes.filter((x) => x.dec === l).length;
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><div class="f" style="margin:0"><label>Classe</label><select data-act="ps-sel" data-chg>${cl.map((c) => `<option ${c === PAS.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
    <div class="f" style="margin:0"><label>Les admis passent en</label><div><b>${esc(cible(PAS.classe) || "— (terminale : archivage)")}</b> ${P.update ? `<button class="btn sm line" data-act="ps-vers">Changer</button>` : ""}</div></div>
    ${P.update ? `<button class="btn" data-act="ps-go" ${lignes.length ? "" : "disabled"}>${ic("upload")} Lancer le passage de cette classe</button>` : ""}</div>
    ${kpis(kpi("Élèves", lignes.length), kpi("Admis", bil("Admis")), kpi("Redoublants", bil("Redoublant")), kpi("Sans moyenne", bil("Maintenu"), "maintenus par prudence"))}
    <div class="tw"><table class="t"><thead><tr><th>Élève</th><th class="c">Moyenne annuelle</th><th>Décision</th></tr></thead><tbody>${lignes.map((l) => `<tr><td>${esc(l.x.nom)}</td><td class="c">${l.m === null ? "—" : fnote(l.m, e)}</td><td>${l.dec}</td></tr>`).join("") || `<tr><td colspan="3" class="mut">Aucun élève dans cette classe.</td></tr>`}</tbody></table></div>
    <p class="mut sm" style="margin-top:12px">Règle : moyenne annuelle ≥ ${fmt(ps)} → admis ; sinon redoublant ; sans note → maintenu. Reports : dossier, photo, tuteurs et historique des notes restent attachés à l'élève ; arriérés → « Solde antérieur N-1 » ; trop-perçus → avoir sur le nouvel échéancier.</p>`;
});
var PAS;

/* ======================= SCOLARITÉ : DOCUMENTS OFFICIELS (logo + cachet automatiques) ======================= */
const DOCS = [
  ["certscol", "Certificat de scolarité", "users", "eleve"], ["certfreq", "Certificat de fréquentation", "check", "eleve"], ["attreu", "Attestation de réussite", "pen", "eleve"],
  ["certtrav", "Certificat de travail", "briefcase", "personne"], ["convoc", "Convocation des parents", "mail", "eleve"]];
const dlong = (d) => (d ? new Date(d + "T00:00:00Z").toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : "…………");
pageP("documents", "documents", "documents", "Documents officiels", async ({ e, cy, P }) => {
  const D = await chargerCtx(cy, ["eleves", "classes", "enseignants", "personnel", "presences", "examens", "contrats"]);
  const doc = (titre, corps) => `<div style="font-size:15px;line-height:1.7;margin-top:22px">${corps}<p style="margin-top:34px;text-align:right">Fait le ${dlong(aujourdhui())}</p></div>`;
  const E = e.ecole.nom_ecole, pers = () => [...D.enseignants.map((x) => ({ ...x, cat: "Enseignant" })), ...D.personnel.filter((x) => !x.kind).map((x) => ({ ...x, cat: "Personnel administratif" }))];
  const lancer = (k) => {
    const def = DOCS.find((d) => d[0] === k), isP = def[3] === "personne";
    const sel = isP ? [{ name: "personne", label: "Employé", required: true, suggest: pers().map((x) => x.nom) }] : [{ name: "eleve", label: "Élève", required: true, suggest: noms(D.eleves) }];
    const extra = { certscol: [{ name: "annee", label: "Année scolaire", value: anneeScolaire() }], certfreq: [{ name: "annee", label: "Année scolaire", value: anneeScolaire() }, { name: "debut", label: "Fréquente depuis le", type: "date" }],
      attreu: [{ name: "intitule", label: "Réussite à (examen ou classe)", required: true, value: "l'examen de fin d'année" }, { name: "annee", label: "Session / année", value: anneeScolaire() }, { name: "mention", label: "Mention" }],
      certtrav: [{ name: "poste", label: "Fonction occupée" }, { name: "debut", label: "Date d'entrée", type: "date", required: true }, { name: "fin", label: "Date de sortie (vide : toujours en poste)", type: "date" }],
      convoc: [{ name: "date", label: "Date du rendez-vous", type: "date", required: true }, { name: "heure", label: "Heure", type: "time", value: "09:00" }, { name: "motif", label: "Motif", required: true, value: "Entretien concernant la scolarité de votre enfant" }, { name: "lieu", label: "Lieu", value: "Bureau de la direction" }] }[k];
    formModal({ title: def[1], submit: "Aperçu et impression", fields: [...sel, ...extra], onSubmit: async (v) => {
      let corps;
      if (isP) { const p = pers().find((x) => nm(x.nom) === nm(v.personne)); if (!p) throw new Error("Employé introuvable."); const ct = D.contrats.find((c) => nm(c.personne) === nm(p.nom));
        corps = `<p>Je soussigné, Directeur de <b>${esc(E)}</b>, certifie que <b>${esc(p.nom)}</b> a travaillé dans notre établissement en qualité de <b>${esc(v.poste || p.fonction || p.matiere || p.cat)}</b> du <b>${dlong(v.debut)}</b> ${v.fin ? `au <b>${dlong(v.fin)}</b>` : "à ce jour"}${ct && ct.type ? ` (contrat ${esc(ct.type)})` : ""}.</p><p>${v.fin ? "Il/elle nous quitte libre de tout engagement." : "Il/elle est toujours en service."} Le présent certificat lui est délivré pour servir et valoir ce que de droit.</p>`; }
      else { const x = D.eleves.find((y) => nm(y.nom) === nm(v.eleve)); if (!x) throw new Error("Élève introuvable."); const ne = x.naissance ? `né(e) le <b>${dlong(x.naissance)}</b>` : "";
        if (k === "certscol") corps = `<p>Je soussigné, Directeur de <b>${esc(E)}</b>, certifie que l'élève <b>${esc(x.nom)}</b>, ${ne}, matricule <b>${esc(x.matricule || "—")}</b>, est régulièrement inscrit(e) en classe de <b>${esc(x.classe || "—")}</b> pour l'année scolaire <b>${esc(v.annee)}</b>.</p><p>Le présent certificat est délivré à l'intéressé(e) pour servir et valoir ce que de droit.</p>`;
        else if (k === "certfreq") { const ab = D.presences.filter((p) => nm(p.eleve) === nm(x.nom) && p.statut === "Absent").length; corps = `<p>Je soussigné, Directeur de <b>${esc(E)}</b>, certifie que l'élève <b>${esc(x.nom)}</b>, ${ne}, fréquente notre établissement en classe de <b>${esc(x.classe || "—")}</b>${v.debut ? ` depuis le <b>${dlong(v.debut)}</b>` : ""} (année ${esc(v.annee)}).</p><p>Nombre d'absences enregistrées à ce jour : <b>${ab}</b>.</p><p>Certificat délivré pour servir et valoir ce que de droit.</p>`; }
        else if (k === "attreu") corps = `<p>Je soussigné, Directeur de <b>${esc(E)}</b>, atteste que l'élève <b>${esc(x.nom)}</b>, ${ne}, matricule <b>${esc(x.matricule || "—")}</b>, a été déclaré(e) <b>admis(e)</b> à <b>${esc(v.intitule)}</b> — session ${esc(v.annee)}${v.mention ? `, mention <b>${esc(v.mention)}</b>` : ""}.</p><p>La présente attestation lui est délivrée en attendant l'établissement du diplôme définitif.</p>`;
        else corps = `<p>Madame, Monsieur <b>${esc(x.tuteur || "parent / tuteur")}</b>,</p><p>Vous êtes prié(e) de bien vouloir vous présenter à <b>${esc(v.lieu)}</b> le <b>${dlong(v.date)}</b> à <b>${esc(v.heure)}</b>, au sujet de l'élève <b>${esc(x.nom)}</b> (classe ${esc(x.classe || "—")}).</p><p>Motif : ${esc(v.motif)}.</p><p>Nous comptons sur votre présence.</p>`; }
      API.journaliserImpression("documents", def[1], cy).catch(() => {}); printSchool(e, def[1].toUpperCase(), doc(def[1], corps)); } }); };
  ACT["dc-new"] = (el) => lancer(el.dataset.k);
  return `<p class="mut">Choisissez un document : le logo de l'école figure en en-tête et le cachet/signature du Directeur (s'il est enregistré) en bas de page.</p>
    <div class="apps" style="max-width:none;grid-template-columns:repeat(auto-fill,minmax(180px,1fr))">${DOCS.filter((d) => P.print || P.read).map(([k, l, i]) => `<a class="tile" href="#" data-act="dc-new" data-k="${k}"><span class="ti">${ic(i, 28)}</span><h3>${l}</h3></a>`).join("")}</div>`;
});

COLL.inscriptions.filtre = (x) => !x.kind;
