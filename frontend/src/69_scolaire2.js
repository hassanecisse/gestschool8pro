/* ======================================================================
   LOT 6 (suite) — Bulletins, statistiques, cartes scolaires, communication, archives, corbeille
   ====================================================================== */
const DATA_COLLS = ["inscriptions", "remises", "depenses", "stocks", "compta", "contrats", "conges", "pointage", "cantine", "transport", "bibliotheque", "preinscriptions", "portail", "eleves", "classes", "matieres", "notes", "presences", "discipline", "cahier", "edt", "examens", "enseignants", "personnel", "finances"];
Object.assign(SPECIAL_LINK, { bulletins: "/app/bulletins", statistiques: "/app/statistiques", cartes: "/app/cartes", communication: "/app/communication", archives: "/app/archives", corbeille: "/app/corbeille" });

/* Page par cycle avec onglets, contrôle d'accès et verrouillage d'abonnement */
function pageScol(code, lib, build) {
  addRoute("app", new RegExp(`^/app/${code}$`), async (m, e) => {
    if (!e.acces_modules) return go("/app/abonnement");
    const P = ST.perms[code]; if (!(P && P.read)) return go("/app");
    const cycles = e.cycles.filter((c) => c.est_actif || c.acces);
    if (!cycles.length) return shellEcole(e, code, lib, `<div class="card empty">Aucun cycle actif.</div>`);
    if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle;
    const cy = CY_SEL, c = cycles.find((x) => x.cycle === cy);
    ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
    const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
    if (!c.acces) return shellEcole(e, code, lib, `${tabs}<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[cy]} verrouillé</h3><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
    const html = await build({ e, P, cy });
    if (html != null) shellEcole(e, code, lib, tabs + html);
  });
}
const charger = (cy, noms) => chargerCtx(cy, noms);

/* ---------- Calculs pédagogiques (notes sur l'échelle de l'école) ---------- */
/* Lot 19 : moyennesEleve(), apprec() et decisionAnnuelle() sont désormais dans 6895_notation.js (moteur paramétrable, défaut Mali) — mêmes noms, mêmes résultats de forme. */
function classement(classe, D, per) {
  const els = D.eleves.filter((x) => nm(x.classe) === nm(classe)), L = els.map((x) => ({ e: x, ...moyennesEleve(x.nom, D.notes, D.matieres, per) }));
  const rk = L.filter((x) => x.moyenne !== null).sort((a, b) => b.moyenne - a.moyenne); rk.forEach((x, i) => { x.rang = i > 0 && Math.abs(rk[i - 1].moyenne - x.moyenne) < 1e-9 ? rk[i - 1].rang : i + 1; });
  return { liste: [...rk, ...L.filter((x) => x.moyenne === null)], n: rk.length };
}
const perLib = (p) => (p === "A" ? "Année complète" : (PERIODES.find((x) => x[0] === p) || [0, p])[1]);

function bulletinHTML(e, D, x, classe, per, n) {
  if (D.cy === "PRO") return bulletinProHTML(e, D, x, classe, per, n);
  const mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage, abs = D.presences.filter((p) => nm(p.eleve) === nm(x.e.nom) && p.statut !== "Retard" && p.statut !== "Justifié").length, ret = D.presences.filter((p) => nm(p.eleve) === nm(x.e.nom) && p.statut === "Retard").length;
  const dec = per === "A" ? decisionAnnuelle(x.moyenne, ps) : "";
  return `<section class="bul"><h3 style="text-align:center;margin:0 0 8px">BULLETIN DE NOTES — ${esc(perLib(per))} — ${esc(anneeScolaire())}</h3>
    <table class="t"><tbody><tr><th>Élève</th><td><b>${esc(x.e.nom)}</b></td><th>Matricule</th><td>${esc(x.e.matricule || "—")}</td></tr><tr><th>Classe</th><td>${esc(classe)}</td><th>Effectif classé</th><td>${n}</td></tr></tbody></table>
    <table class="t" style="margin-top:8px"><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Moyenne /${fmt(mx)}</th><th class="c">Points</th><th>Appréciation</th></tr></thead><tbody>${x.lignes.map((l) => `<tr><td>${esc(l.matiere)}</td><td class="c">${l.coef}</td><td class="c ${l.moy < ps ? "note-bad" : ""}">${fnote(l.moy, e)}</td><td class="c">${f2(l.moy * l.coef)}</td><td>${apprec(l.moy, mx, ps)}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucune note enregistrée</td></tr>`}</tbody>
    <tfoot><tr><th colspan="2">Moyenne générale</th><th class="c">${fnote(x.moyenne, e)}</th><th class="c" colspan="2"><b>Rang : ${x.rang ? x.rang + " / " + n : "—"}</b> — ${apprec(x.moyenne, mx, ps)}</th></tr></tfoot></table>
    <p class="sm" style="margin:8px 0">Absences : <b>${abs}</b> · Retards : <b>${ret}</b>${dec ? ` · Décision : <b>${dec}</b>` : ""}</p></section>`;
}
function releveHTML(e, D, x, classe) {
  if (D.cy === "PRO") return releveProHTML(e, D, x, classe);
  const mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage, ms = noms(D.notes.filter((n) => nm(n.eleve) === nm(x.e.nom)), "matiere");
  const cell = (mat, per) => { const r = moyennesEleve(x.e.nom, D.notes.filter((n) => nm(n.matiere) === nm(mat)), D.matieres, per); return r.moyenne; };
  const an = moyennesEleve(x.e.nom, D.notes, D.matieres, "A"), pm = PERIODES.map(([p]) => moyennesEleve(x.e.nom, D.notes, D.matieres, p).moyenne);
  return `<section class="bul"><h3 style="text-align:center;margin:0 0 8px">RELEVÉ DE NOTES — ${esc(anneeScolaire())}</h3><p><b>${esc(x.e.nom)}</b> — Classe ${esc(classe)} — Matricule ${esc(x.e.matricule || "—")}</p>
    <table class="t"><thead><tr><th>Matière</th>${PERIODES.map(([, l]) => `<th class="c">${l}</th>`).join("")}<th class="c">Année</th></tr></thead><tbody>${ms.map((mat) => `<tr><td>${esc(mat)}</td>${PERIODES.map(([p]) => `<td class="c">${f2(cell(mat, p))}</td>`).join("")}<td class="c"><b>${f2(cell(mat, "A"))}</b></td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucune note</td></tr>`}</tbody>
    <tfoot><tr><th>Moyenne générale /${fmt(mx)}</th>${pm.map((v) => `<th class="c ${v !== null && v < ps ? "note-bad" : ""}">${f2(v)}</th>`).join("")}<th class="c">${f2(an.moyenne)}</th></tr></tfoot></table></section>`;
}

let BUL = { classe: "", per: "T1" };
pageScol("bulletins", "Bulletins et résultats", async ({ e, P, cy }) => {
  const D = await charger(cy, ["eleves", "classes", "matieres", "notes", "presences", ...(cy === "PRO" ? ["examens"] : [])]), mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage; D.cy = cy;
  const cl = noms(D.classes); if (!cl.includes(BUL.classe)) BUL.classe = cl[0] || "";
  const R = BUL.classe ? classement(BUL.classe, D, BUL.per) : { liste: [], n: 0 };
  const pr = (titre, corps) => { API.journaliserImpression("bulletins", titre, cy).catch(() => {}); printSchool(e, esc(titre), `<style>.bul{break-after:page;page-break-after:always}.bul:last-child{break-after:auto}</style>${corps}`, "bulletins"); };
  const one = (id) => R.liste.find((x) => x.e.id === id);
  ACT["bl-sel"] = (el) => { BUL[el.dataset.k] = el.value; route(); };
  ACT["bl-un"] = (el) => { const x = one(el.dataset.id); pr(`Bulletin — ${x.e.nom}`, bulletinHTML(e, D, x, BUL.classe, BUL.per, R.n)); };
  ACT["bl-rel"] = (el) => { const x = one(el.dataset.id); pr(`Relevé de notes — ${x.e.nom}`, releveHTML(e, D, x, BUL.classe)); };
  ACT["bl-tous"] = () => pr(`Bulletins — ${BUL.classe} — ${perLib(BUL.per)}`, R.liste.map((x) => bulletinHTML(e, D, x, BUL.classe, BUL.per, R.n)).join(""));
  ACT["bl-recap"] = () => { const ms = noms(D.notes.filter((n) => D.eleves.some((x) => nm(x.nom) === nm(n.eleve) && nm(x.classe) === nm(BUL.classe))), "matiere");
    pr(`Récapitulatif — ${BUL.classe} — ${perLib(BUL.per)}`, `<table class="t"><thead><tr><th>Rang</th><th>Élève</th>${ms.map((m) => `<th class="c">${esc(m)}</th>`).join("")}<th class="c">Moy. /${fmt(mx)}</th><th>Appréciation</th></tr></thead><tbody>${R.liste.map((x) => `<tr><td>${x.rang || "—"}</td><td>${esc(x.e.nom)}</td>${ms.map((m) => `<td class="c">${f2((x.lignes.find((l) => nm(l.matiere) === nm(m)) || {}).moy)}</td>`).join("")}<td class="c"><b>${f2(x.moyenne)}</b></td><td>${apprec(x.moyenne, mx, ps)}</td></tr>`).join("")}</tbody></table>`); };
  const okp = P.print;
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;align-items:end"><div class="f" style="margin:0"><label>Classe</label><select data-act="bl-sel" data-chg data-k="classe">${cl.map((c) => `<option ${c === BUL.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
    <div class="f" style="margin:0"><label>Période</label><select data-act="bl-sel" data-chg data-k="per">${[...PERIODES, ["A", "Année complète"]].map(([v, l]) => `<option value="${v}" ${v === BUL.per ? "selected" : ""}>${l}</option>`).join("")}</select></div><span style="flex:1"></span>
    ${okp ? `<button class="btn line" data-act="bl-recap">${ic("list")} Récapitulatif</button><button class="btn" data-act="bl-tous">${ic("print")} Tous les bulletins</button>` : ""}</div>
    ${!cl.length ? `<div class="card empty">Créez des classes, des élèves, des matières et des notes pour produire les bulletins.</div>` : `<div class="tw"><table class="t"><thead><tr><th>Rang</th><th>Élève</th><th class="c">Moyenne /${fmt(mx)}</th><th>Appréciation</th><th></th></tr></thead><tbody>${R.liste.map((x) => `<tr><td>${x.rang || "—"}</td><td>${esc(x.e.nom)}</td><td class="c ${x.moyenne !== null && x.moyenne < ps ? "note-bad" : ""}">${f2(x.moyenne)}</td><td>${apprec(x.moyenne, mx, ps)}</td><td class="acts">${okp ? `<button class="ib" data-act="bl-un" data-id="${x.e.id}" title="Bulletin">${ic("file")}</button><button class="ib" data-act="bl-rel" data-id="${x.e.id}" title="Relevé de notes">${ic("list")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucun élève dans cette classe</td></tr>`}</tbody></table></div>
    <p class="mut sm" style="margin-top:12px">Moyennes pondérées par les coefficients des matières ; rangs avec ex æquo. Au moment d'imprimer, choisissez A4 ou A3 et Portrait ou Paysage.</p>`}`;
});

/* ---------- Statistiques ---------- */
pageScol("statistiques", "Statistiques", async ({ e, cy }) => {
  const D = await charger(cy, ["eleves", "classes", "matieres", "notes", "presences", "discipline", "finances"]), mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage;
  const filles = D.eleves.filter((x) => x.sexe === "F").length, cl = noms(D.classes);
  const parC = cl.map((c) => { const R = classement(c, D, "A"), ok = R.liste.filter((x) => x.moyenne !== null); return { c, eff: D.eleves.filter((x) => nm(x.classe) === nm(c)).length, moy: ok.length ? ok.reduce((a, x) => a + x.moyenne, 0) / ok.length : null, reus: ok.length ? ok.filter((x) => x.moyenne >= ps).length / ok.length * 100 : null }; });
  const tout = D.eleves.map((x) => ({ x, m: moyennesEleve(x.nom, D.notes, D.matieres, "A").moyenne })).filter((r) => r.m !== null), reus = tout.length ? tout.filter((r) => r.m >= ps).length / tout.length * 100 : null;
  const jours = new Set(D.presences.map((p) => p.date)).size, abs = D.presences.filter((p) => p.statut === "Absent").length, taux = jours && D.eleves.length ? Math.max(0, 100 - abs / (jours * D.eleves.length) * 100) : null;
  const ok = (f) => !f.annule && String(f.statut || "").toUpperCase() !== "ANNULE", rec = D.finances.filter((f) => ["Recette", "recu"].includes(f.type) && ok(f)).reduce((a, f) => a + Number(f.montant || 0), 0), dep = D.finances.filter((f) => f.type === "Dépense").reduce((a, f) => a + Number(f.montant || 0), 0);
  const kpi = (l, v, s = "") => `<div class="card kpi"><div class="mut sm">${l}</div><div style="font-size:26px;font-weight:700">${v}</div><div class="mut sm">${s}</div></div>`;
  const bar = (p, c = "#b8892b") => `<div style="background:var(--k3);border-radius:6px;height:10px;min-width:90px"><div style="width:${Math.max(0, Math.min(100, p || 0))}%;background:${c};height:10px;border-radius:6px"></div></div>`;
  const top = tout.sort((a, b) => b.m - a.m).slice(0, 5), disc = {}; D.discipline.forEach((d) => { disc[d.type] = (disc[d.type] || 0) + 1; });
  return `<div style="margin-bottom:12px"><a class="btn line" href="#/app/stats-officielles">${ic("print")} Statistiques officielles (imprimables)</a></div><div class="grid4" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;margin-bottom:16px">
    ${kpi("Effectif", D.eleves.length, `${D.eleves.length - filles} garçons · ${filles} filles · ${cl.length} classe(s)`)}${kpi("Taux de réussite", reus === null ? "—" : f2(reus) + " %", `moyenne annuelle ≥ ${f2(ps)} / ${fmt(mx)}`)}
    ${kpi("Assiduité", taux === null ? "—" : f2(taux) + " %", `${abs} absence(s) sur ${jours} jour(s) d'appel`)}${kpi("Solde de trésorerie", money(rec - dep, e), `recettes ${money(rec, e)} · dépenses ${money(dep, e)}`)}</div>
    <div class="card"><h3 style="margin-top:0">Résultats par classe (moyenne annuelle)</h3><div class="tw"><table class="t"><thead><tr><th>Classe</th><th class="c">Effectif</th><th class="c">Moyenne</th><th>Réussite</th></tr></thead><tbody>${parC.map((r) => `<tr><td>${esc(r.c)}</td><td class="c">${r.eff}</td><td class="c">${f2(r.moy)}</td><td>${r.reus === null ? "—" : bar(r.reus) + `<small>${f2(r.reus)} %</small>`}</td></tr>`).join("") || `<tr><td colspan="4" class="empty">Aucune classe</td></tr>`}</tbody></table></div></div>
    <div class="grid2" style="margin-top:14px"><div class="card"><h3 style="margin-top:0">Tableau d'honneur</h3>${top.map((r, i) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)"><span>${i + 1}. ${esc(r.x.nom)} <small class="mut">${esc(r.x.classe || "")}</small></span><b>${f2(r.m)}</b></div>`).join("") || `<p class="mut">Pas encore de notes.</p>`}</div>
    <div class="card"><h3 style="margin-top:0">Discipline</h3>${Object.entries(disc).map(([k, v]) => `<div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--line)"><span>${esc(k)}</span><b>${v}</b></div>`).join("") || `<p class="mut">Aucun incident.</p>`}</div></div>`;
});

/* ---------- Cartes scolaires ---------- */
let CART = { classe: "" };
/* Lot 13 — chaque élève reçoit une clé QR secrète unique (créée une seule fois, jamais modifiée) ; le QR de la carte ouvre le portail parent, mot de passe exigé. */
async function assurerQR(cy) { try { const r = await API.dataGet(cy, "eleves"); if (!(r.payload || []).some((x) => !x._del && !x.qr)) return; const vus = new Set(r.payload.map((x) => x.qr).filter(Boolean)); await API.dataSave(cy, "eleves", r.payload.map((x) => { if (x._del || x.qr) return x; let k; do { k = cleQR(); } while (vus.has(k)); vus.add(k); return { ...x, qr: k }; }), r.version); } catch (_) { /* droit d'écriture absent : la carte s'imprime sans QR pour ces élèves */ } }
const lienQR = (e, x) => location.href.split("#")[0] + "#/portail/" + e.ecole.id + "?q=" + encodeURIComponent(x.qr);
pageScol("cartes", "Cartes scolaires", async ({ e, P, cy }) => {
  await assurerQR(cy);
  const D = await charger(cy, ["eleves", "classes"]), cl = noms(D.classes), s = e.ecole;
  const L = D.eleves.filter((x) => !CART.classe || nm(x.classe) === nm(CART.classe));
  ACT["ct-sel"] = (el) => { CART.classe = el.value; route(); };
  CART.sel = CART.sel || new Set();
  const cible = () => { const ch = L.filter((x) => CART.sel.has(x.id)); return ch.length ? ch : L; };
  ACT["ct-print"] = async () => { const l = cible(); API.journaliserImpression("cartes", `Cartes scolaires ${CART.classe || "toutes classes"} (${l.length})`, cy).catch(() => {}); await studioImprimerCartes(e, l); };          /* Lot 14 : modèles du Studio, recto + verso */
  ACT["ct-un"] = async (el) => { const x = L.find((q) => q.id === el.dataset.id); if (!x) return; API.journaliserImpression("cartes", `Carte — ${x.nom}`, cy).catch(() => {}); await studioImprimerCartes(e, [x]); };
  ACT["ct-chk"] = (el) => { if (el.checked) CART.sel.add(el.dataset.id); else CART.sel.delete(el.dataset.id); const b = $("[data-act=ct-print]"); if (b) b.innerHTML = `${ic("print")} ${CART.sel.size ? "Imprimer la sélection (" + CART.sel.size + ")" : "Imprimer " + L.length + " carte(s)"}`; };
  ACT["ct-all"] = (el) => { L.forEach((x) => (el.checked ? CART.sel.add(x.id) : CART.sel.delete(x.id))); route(); };
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><div class="f" style="margin:0"><label>Classe</label><select data-act="ct-sel" data-chg><option value="">Toutes les classes</option>${cl.map((c) => `<option ${c === CART.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div><span style="flex:1"></span>${P.print ? `<button class="btn" data-act="ct-print" ${L.length ? "" : "disabled"}>${ic("print")} Imprimer ${L.length} carte(s)</button>` : ""}</div>
    <div class="tw"><table class="t"><thead><tr>${P.print ? `<th style="width:28px"><input type="checkbox" data-act="ct-all" data-chg ${L.length && L.every((x) => CART.sel.has(x.id)) ? "checked" : ""} aria-label="Tout sélectionner"></th>` : ""}<th>Matricule</th><th>Élève</th><th>Classe</th>${P.print ? "<th></th>" : ""}</tr></thead><tbody>${L.map((x) => `<tr>${P.print ? `<td><input type="checkbox" data-act="ct-chk" data-chg data-id="${x.id}" ${CART.sel.has(x.id) ? "checked" : ""} aria-label="Sélectionner ${esc(x.nom)}"></td>` : ""}<td>${esc(x.matricule || "—")}</td><td>${esc(x.nom)}</td><td>${esc(x.classe || "")}</td>${P.print ? `<td style="text-align:right"><button class="btn sm line" data-act="ct-un" data-id="${x.id}">${ic("print")} Carte</button></td>` : ""}</tr>`).join("") || `<tr><td colspan="5" class="empty">Aucun élève</td></tr>`}</tbody></table></div><p class="mut sm" style="margin-top:12px">Cochez des élèves pour n'imprimer que leur carte (sinon toute la liste). Recto + verso (QR code unique, code-barres, contact d'urgence) sur format carte bancaire. Modèle, couleurs et polices : <a href="#/app/studio">Studio des documents</a>.</p>`;
});

/* ---------- Communication aux parents ---------- */
const TPL = { absence: "Bonjour, {parent}. {prenom} ({classe}) était absent(e) le {date}. Merci de nous en indiquer le motif. — {ecole}", paiement: "Bonjour, {parent}. Nous vous rappelons que les frais de scolarité de {prenom} ({classe}) sont à régulariser. — {ecole}", reunion: "Bonjour, {parent}. Vous êtes invité(e) à la réunion des parents de la classe {classe} le {date}. — {ecole}", resultats: "Bonjour, {parent}. Les résultats de {prenom} ({classe}) sont disponibles à l'école. — {ecole}", convocation: "Bonjour, {parent}. Vous êtes convoqué(e) à l'école au sujet de {prenom} ({classe}) le {date}. — {ecole}" };
let COM = { scn: "absence", classe: "", date: "", txt: null };
pageScol("communication", "Communication", async ({ e, cy }) => {
  const D = await charger(cy, ["eleves", "classes", "presences"]), cl = noms(D.classes); COM.date = COM.date || aujourdhui();
  const txt = COM.txt ?? TPL[COM.scn];
  let L = D.eleves.filter((x) => !COM.classe || nm(x.classe) === nm(COM.classe));
  if (COM.scn === "absence") L = L.filter((x) => D.presences.some((p) => nm(p.eleve) === nm(x.nom) && p.date === COM.date && p.statut === "Absent"));
  const msg = (x) => txt.replace(/\{(\w+)\}/g, (_, k) => ({ parent: x.tuteur || "cher parent", prenom: String(x.nom).split(" ").slice(-1)[0], classe: x.classe || "", date: dt(COM.date), ecole: e.ecole.nom_ecole }[k] ?? ""));
  const wa = (x) => { const t = String(x.tel || "").replace(/\D/g, "").replace(/^00/, ""); return t ? `https://wa.me/${t}?text=${encodeURIComponent(msg(x))}` : ""; };
  ACT["cm-sel"] = (el) => { COM[el.dataset.k] = el.value; if (el.dataset.k === "scn") COM.txt = null; route(); };
  ACT["cm-txt"] = (el) => { COM.txt = el.value; };
  ACT["cm-copy"] = async (el) => { const x = D.eleves.find((y) => y.id === el.dataset.id); try { await navigator.clipboard.writeText(msg(x)); toast("Message copié", "ok"); } catch (_) { toast(msg(x)); } };
  ACT["cm-print"] = () => printSchool(e, "Messages aux parents", `<table class="t"><thead><tr><th>Élève</th><th>Téléphone</th><th>Message</th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(x.nom)}</td><td>${esc(x.tel || "—")}</td><td>${esc(msg(x))}</td></tr>`).join("")}</tbody></table>`);
  return `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px"><div class="f" style="margin:0"><label>Message</label><select data-act="cm-sel" data-chg data-k="scn">${[["absence", "Absence"], ["paiement", "Rappel de paiement"], ["reunion", "Réunion de parents"], ["resultats", "Résultats disponibles"], ["convocation", "Convocation"]].map(([v, l]) => `<option value="${v}" ${v === COM.scn ? "selected" : ""}>${l}</option>`).join("")}</select></div>
    <div class="f" style="margin:0"><label>Classe</label><select data-act="cm-sel" data-chg data-k="classe"><option value="">Toutes</option>${cl.map((c) => `<option ${c === COM.classe ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div><div class="f" style="margin:0"><label>Date</label><input type="date" value="${COM.date}" data-act="cm-sel" data-chg data-k="date"></div></div>
    <div class="f"><label>Modèle (variables : {parent} {prenom} {classe} {date} {ecole})</label><textarea rows="3" data-act="cm-txt" data-chg style="width:100%">${esc(txt)}</textarea></div>
    <div class="tw"><table class="t"><thead><tr><th>Élève</th><th>Parent</th><th>Téléphone</th><th></th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(x.nom)}</td><td>${esc(x.tuteur || "—")}</td><td>${esc(x.tel || "—")}</td><td class="acts">${wa(x) ? `<a class="btn sm" target="_blank" rel="noopener" href="${wa(x)}">WhatsApp</a>` : `<span class="mut sm">pas de numéro</span>`}<button class="ib" data-act="cm-copy" data-id="${x.id}" title="Copier le message">${ic("file")}</button></td></tr>`).join("") || `<tr><td colspan="4" class="empty">${COM.scn === "absence" ? "Aucun élève absent à cette date" : "Aucun élève"}</td></tr>`}</tbody></table></div>
    <p style="margin-top:12px"><button class="btn line" data-act="cm-print" ${L.length ? "" : "disabled"}>${ic("print")} Imprimer la liste</button></p>`;
});

/* ---------- Archives : clôture d'année ---------- */
const ARCH_COLLS = ["eleves", "classes", "matieres", "notes", "presences", "discipline", "cahier", "edt", "examens"], RESET_COLLS = ["notes", "presences", "discipline", "cahier", "edt", "examens"];
/* Lot 21 : les archives annuelles sont compressées (gzip + base64) : ~5 fois plus légères à télécharger et à renvoyer.
   Les archives déjà enregistrées (champ data en clair) restent lisibles. Sans CompressionStream, on garde le format en clair. */
async function archZip(obj) {
  try { if (typeof CompressionStream !== "function") return null; const bin = new Blob([JSON.stringify(obj)]).stream().pipeThrough(new CompressionStream("gzip")); const buf = new Uint8Array(await new Response(bin).arrayBuffer()); let s = ""; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); } catch (_) { return null; }
}
async function archDonnees(a) {
  if (a && a.data) return a.data;
  if (a && a.zdata) { const bin = Uint8Array.from(atob(a.zdata), (c) => c.charCodeAt(0)); return JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"))).text()); }
  return {};
}
pageScol("archives", "Archives", async ({ e, P, cy }) => {
  const st = await API.dataGet(cy, "archives"), L = st.payload.filter((x) => !x._del).sort((a, b) => b.date.localeCompare(a.date));
  ACT["ar-new"] = () => formModal({ title: "Clôturer l'année scolaire", submit: "Archiver", intro: "Une copie complète de l'année (élèves, classes, matières, notes, présences, discipline, cahier, emplois du temps, examens) est conservée dans les archives.",
    fields: [{ name: "label", label: "Année scolaire", value: anneeScolaire(), required: true }, { name: "reset", label: "Préparer la nouvelle année : vider notes, présences, discipline, cahier, emplois du temps et examens (élèves, classes et matières sont conservés)", type: "checkbox" }],
    onSubmit: async (v) => {
      const data = {}, ver = {}; for (const n of ARCH_COLLS) { const r = await API.dataGet(cy, n).catch(() => ({ payload: [], version: 0 })); data[n] = r.payload.filter((x) => !x._del); ver[n] = r.version; }
      const entry = { id: uid(), label: v.label, date: new Date().toISOString(), par: e.profil.nom_complet, counts: Object.fromEntries(ARCH_COLLS.map((n) => [n, data[n].length])) }; const z = await archZip(data); if (z) { entry.zdata = z; entry.enc = "gzip"; } else entry.data = data;
      await API.dataSave(cy, "archives", [...st.payload, entry], st.version);
      if (v.reset) for (const n of RESET_COLLS) { if (ver[n] !== undefined) await API.dataSave(cy, n, [], ver[n]).catch(() => {}); }
      toast("Année archivée" + (v.reset ? " et réinitialisée" : ""), "ok"); route();
    } });
  ACT["ar-dl"] = async (el) => { const a = L.find((x) => x.id === el.dataset.id); try { const { zdata, enc, ...reste } = a; telecharger(`archive-${a.label}.json`, JSON.stringify({ ...reste, data: await archDonnees(a) }, null, 1)); } catch (er) { toast("Archive illisible : " + errMsg(er), "bad"); } };
  ACT["ar-view"] = async (el) => { const a = L.find((x) => x.id === el.dataset.id); let ec = []; try { ec = (await archDonnees(a)).eleves || []; } catch (er) { toast("Archive illisible : " + errMsg(er), "bad"); return; }
    modal({ title: "Archive " + a.label, wide: true, body: `<p class="mut">Archivée le ${dt(a.date)} par ${esc(a.par || "—")}</p><div class="grid2">${Object.entries(a.counts).map(([k, v]) => `<div class="card"><b>${v}</b> <span class="mut">${esc((MODULES.find((m) => m.code === k) || { lib: k }).lib)}</span></div>`).join("")}</div><h4>Élèves</h4><div class="tw" style="max-height:34vh;overflow:auto"><table class="t"><tbody>${ec.map((x) => `<tr><td>${esc(x.matricule || "")}</td><td>${esc(x.nom)}</td><td>${esc(x.classe || "")}</td></tr>`).join("")}</tbody></table></div>`, actions: [{ label: "Fermer" }] }); };
  return `<div style="display:flex;justify-content:flex-end;margin-bottom:14px">${P.create ? `<button class="btn" data-act="ar-new">${ic("archive")} Clôturer l'année</button>` : ""}</div>
    <div class="tw"><table class="t"><thead><tr><th>Année</th><th>Archivée le</th><th class="c">Élèves</th><th class="c">Notes</th><th></th></tr></thead><tbody>${L.map((a) => `<tr><td><b>${esc(a.label)}</b></td><td>${dt(a.date)}</td><td class="c">${a.counts.eleves}</td><td class="c">${a.counts.notes}</td><td class="acts"><button class="ib" data-act="ar-view" data-id="${a.id}" title="Consulter">${ic("eye")}</button><button class="ib" data-act="ar-dl" data-id="${a.id}" title="Télécharger (JSON)">${ic("download")}</button></td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucune année archivée</td></tr>`}</tbody></table></div>`;
});

/* ---------- Sauvegardes et corbeille ---------- */
pageScol("corbeille", "Sauvegardes et corbeille", async ({ e, P, cy }) => {
  const all = {}; for (const n of DATA_COLLS) { try { all[n] = await API.dataGet(cy, n); } catch (_) { /* module non autorisé */ } }
  const T = []; Object.entries(all).forEach(([n, r]) => r.payload.filter((x) => x._del).forEach((x) => T.push({ n, x })));
  const lib = (n) => (MODULES.find((m) => m.code === n) || { lib: n }).lib, resume = (x) => Object.entries(x).filter(([k, v]) => !["id", "_del"].includes(k) && typeof v !== "object" && v !== "").slice(0, 3).map(([, v]) => v).join(" · ");
  const maj = async (n, f) => { await API.dataSave(cy, n, f(all[n].payload), all[n].version); route(); };
  ACT["co-rest"] = (el) => maj(el.dataset.n, (l) => l.map((x) => (x.id === el.dataset.id ? (({ _del, ...r }) => r)(x) : x))).then(() => toast("Élément restauré", "ok")).catch((er) => toast(errMsg(er), "bad"));
  ACT["co-purge"] = (el) => confirmBox("Supprimer définitivement cet élément ?", () => maj(el.dataset.n, (l) => l.filter((x) => x.id !== el.dataset.id)).catch((er) => toast(errMsg(er), "bad")), { danger: true, yes: "Supprimer définitivement" });
  ACT["co-save"] = () => { telecharger(`sauvegarde-${CYC_LIB[cy]}-${aujourdhui()}.json`, JSON.stringify({ app: "GestSchool Pro", cycle: cy, date: new Date().toISOString(), ecole: e.ecole.nom_ecole, data: Object.fromEntries(Object.entries(all).map(([n, r]) => [n, r.payload])) })); toast("Sauvegarde téléchargée", "ok"); };
  ACT["co-load"] = (el) => { const f = el.files[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => { let j; try { j = JSON.parse(rd.result); } catch (_) { return toast("Fichier illisible", "bad"); } if (j.app !== "GestSchool Pro" || !j.data) return toast("Ce n'est pas une sauvegarde GestSchool Pro", "bad");
    confirmBox(`Restaurer la sauvegarde du ${dt(j.date)} (${esc(j.ecole || "")}) ? Les données actuelles du cycle ${CYC_LIB[cy]} seront <b>remplacées</b>.`, async () => { let n = 0; for (const [k, v] of Object.entries(j.data)) { if (!all[k] || !Array.isArray(v)) continue; try { await API.dataSave(cy, k, v, all[k].version); n++; } catch (er) { toast(`${lib(k)} : ${errMsg(er)}`, "bad"); } } toast(`${n} module(s) restauré(s)`, "ok"); route(); }, { danger: true, yes: "Restaurer" }); }; rd.readAsText(f); };
  return `<div class="card" style="margin-bottom:14px"><h3 style="margin-top:0">Sauvegarde du cycle ${CYC_LIB[cy]}</h3><p class="mut">Un fichier unique contenant toutes les données du cycle, à conserver hors ligne.</p><div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center"><button class="btn" data-act="co-save">${ic("download")} Télécharger la sauvegarde</button>${P.update ? `<label class="btn line" style="cursor:pointer">${ic("upload")} Restaurer une sauvegarde<input type="file" accept=".json,application/json" data-act="co-load" data-chg hidden></label>` : ""}</div></div>
    <h3>Corbeille (${T.length})</h3><div class="tw"><table class="t"><thead><tr><th>Module</th><th>Élément</th><th>Supprimé le</th><th>Par</th><th></th></tr></thead><tbody>${T.map(({ n, x }) => `<tr><td>${esc(lib(n))}</td><td>${esc(resume(x))}</td><td>${dt(x._del.t)}</td><td>${esc(x._del.par || "")}</td><td class="acts">${P.update ? `<button class="ib" data-act="co-rest" data-n="${n}" data-id="${x.id}" title="Restaurer">${ic("undo")}</button>` : ""}${P.delete ? `<button class="ib" data-act="co-purge" data-n="${n}" data-id="${x.id}" title="Supprimer définitivement">${ic("trash")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">La corbeille est vide</td></tr>`}</tbody></table></div>`;
});
document.addEventListener("change", (ev) => { const a = ev.target && ev.target.dataset && ev.target.dataset.act; if (a && ev.target.dataset.chg !== undefined && ACT[a]) ACT[a](ev.target); });
