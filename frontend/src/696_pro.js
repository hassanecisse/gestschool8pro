/* ======================================================================
   LOT 7 — Cycle « Technique & Professionnel » (PRO) + réglages internationaux
   Filières / spécialités (CAP, BEP, BT, Bac Pro), matières théoriques / TP,
   suivi des stages, bulletins et relevés adaptés, barème en lettres, trimestres / semestres.
   Aucune donnée existante n'est modifiée : tout est facultatif et additif.
   L'architecture accueillera plus tard le cycle UNIV (déjà présent dans l'énumération).
   ====================================================================== */
const DIPLOMES_PRO = ["CAP", "BEP", "BT", "Bac Pro", "BTS / DUT (préparation)", "Autre"];
const TYPES_MAT = ["Théorie", "TP / Atelier", "Pratique en entreprise"];
const FILIERES_PRO = ["Électricité", "Électronique", "Mécanique automobile", "Mécanique générale", "Maçonnerie / Bâtiment", "Menuiserie", "Plomberie", "Froid et climatisation", "Informatique / Maintenance", "Comptabilité / Gestion", "Secrétariat bureautique", "Couture / Habillement", "Coiffure / Esthétique", "Hôtellerie / Restauration", "Agriculture / Élevage", "Soudure / Chaudronnerie"];

/* ----- Barème (nombre / lettres) et périodes (trimestres / semestres) ----- */
const lettreDe = (v, mx) => { const p = (Number(v) / (mx || 20)) * 100; return p >= 90 ? "A" : p >= 80 ? "B" : p >= 70 ? "C" : p >= 60 ? "D" : p >= 50 ? "E" : "F"; };
const fnote = (v, e) => (v === null || v === undefined || Number.isNaN(v) ? "—" : f2(v) + (e && e.ecole && e.ecole.echelle_type === "LETTRES" ? ` (${lettreDe(v, e.ecole.echelle_note_max)})` : ""));
function majReglagesPeda(e) {
  const sem = e && e.ecole && e.ecole.type_periode === "SEMESTRE";
  PERIODES.length = 0; (sem ? [["S1", "Semestre 1"], ["S2", "Semestre 2"]] : [["T1", "Trimestre 1"], ["T2", "Trimestre 2"], ["T3", "Trimestre 3"]]).forEach((x) => PERIODES.push(x));
  if (typeof BUL !== "undefined" && BUL.per !== "A" && !PERIODES.some((p) => p[0] === BUL.per)) BUL.per = PERIODES[0][0];
}
perN = ((old) => (v) => { const s = String(v).toUpperCase().replace(/[^A-Z0-9]/g, ""); if (/^S?([12])$/.test(s) && PERIODES[0][0] === "S1") return "S" + s.replace(/\D/g, ""); if (/^SEMESTRE([12])/.test(s)) return "S" + s.slice(-1); return old(v); })(perN);

/* ----- Classes et matières : champs PRO (facultatifs, visibles uniquement dans le cycle PRO) ----- */
COLL.classes.cols = [...COLL.classes.cols, ["diplome", "Diplôme", 1], ["filiere", "Filière", 1], ["specialite", "Spécialité", 1]];
COLL.classes.f = ((old) => (cy, c) => (cy === "PRO" ? [...old(cy, c), { name: "diplome", label: "Diplôme préparé", type: "select", options: DIPLOMES_PRO.map((x) => [x, x]) }, { name: "filiere", label: "Filière", suggest: FILIERES_PRO, required: true }, { name: "specialite", label: "Spécialité / option" }] : old(cy, c)))(COLL.classes.f);
COLL.matieres.cols = [...COLL.matieres.cols, ["type", "Nature", 1], ["heures", "Volume horaire", 1]];
COLL.matieres.f = ((old) => (cy, c) => (cy === "PRO" ? [...old(cy, c), { name: "type", label: "Nature de l'enseignement", type: "select", options: TYPES_MAT.map((x) => [x, x]) }, { name: "heures", label: "Volume horaire annuel (h)", type: "number", min: 0 }] : old(cy, c)))(COLL.matieres.f);
COLL.matieres.aide = "Dans le cycle Technique & Professionnel, indiquez la nature de chaque matière (théorie ou TP) : les bulletins présentent alors une moyenne théorique et une moyenne pratique.";

/* ----- Bulletin / relevé adaptés au PRO ----- */
const natureDe = (D, mat) => { const m = (D.matieres || []).find((x) => nm(x.nom) === nm(mat)); return m && m.type ? m.type : "Théorie"; };
const stagesDe = (D, nom) => (D.examens || []).filter((x) => x.kind === "stage" && !x._del && nm(x.eleve) === nm(nom));
const noteStage = (s) => { const a = s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), b = s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance); const l = [a, b].filter((v) => v !== null && !Number.isNaN(v)); return l.length ? l.reduce((u, v) => u + v, 0) / l.length : null; };
function groupesPro(D, x) {
  const g = {}; x.lignes.forEach((l) => { const n = natureDe(D, l.matiere); (g[n] = g[n] || []).push(l); });
  return Object.entries(g).map(([nat, ls]) => { const sc = ls.reduce((a, l) => a + l.coef, 0); return { nat, ls, moy: sc ? ls.reduce((a, l) => a + l.moy * l.coef, 0) / sc : null, coef: sc }; });
}
function bulletinProHTML(e, D, x, classe, per, n) {
  const mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage, cl = (D.classes || []).find((c) => nm(c.nom) === nm(classe)) || {};
  const abs = D.presences.filter((p) => nm(p.eleve) === nm(x.e.nom) && p.statut !== "Retard" && p.statut !== "Justifié").length, ret = D.presences.filter((p) => nm(p.eleve) === nm(x.e.nom) && p.statut === "Retard").length;
  const gr = groupesPro(D, x), st = stagesDe(D, x.e.nom);
  const dec = per === "A" && x.moyenne !== null ? (x.moyenne >= ps ? "Admis(e)" : "Non admis(e) — à revoir") : "";
  return `<section class="bul"><h3 style="text-align:center;margin:0 0 8px">BULLETIN DE NOTES — ENSEIGNEMENT TECHNIQUE & PROFESSIONNEL<br><small>${esc(perLib(per))} — ${esc(anneeScolaire())}</small></h3>
    <table class="t"><tbody><tr><th>Élève</th><td><b>${esc(x.e.nom)}</b></td><th>Matricule</th><td>${esc(x.e.matricule || "—")}</td></tr><tr><th>Classe</th><td>${esc(classe)}</td><th>Effectif classé</th><td>${n}</td></tr>
    <tr><th>Diplôme</th><td>${esc(cl.diplome || "—")}</td><th>Filière / spécialité</th><td>${esc([cl.filiere, cl.specialite].filter(Boolean).join(" — ") || "—")}</td></tr></tbody></table>
    <table class="t" style="margin-top:8px"><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Moyenne /${fmt(mx)}</th><th class="c">Points</th></tr></thead><tbody>${gr.map((g) => `<tr><th colspan="4" style="background:#f3efe2;text-align:left">Enseignements : ${esc(g.nat)}</th></tr>${g.ls.map((l) => `<tr><td>${esc(l.matiere)}</td><td class="c">${l.coef}</td><td class="c ${l.moy < ps ? "note-bad" : ""}">${fnote(l.moy, e)}</td><td class="c">${f2(l.moy * l.coef)}</td></tr>`).join("")}<tr><td><i>Moyenne ${esc(g.nat.toLowerCase())}</i></td><td class="c">${g.coef}</td><td class="c"><b>${fnote(g.moy, e)}</b></td><td></td></tr>`).join("") || `<tr><td colspan="4" class="empty">Aucune note</td></tr>`}</tbody>
    <tfoot><tr><th colspan="2">Moyenne générale (enseignements)</th><th class="c">${fnote(x.moyenne, e)}</th><th class="c"><b>Rang : ${x.rang ? x.rang + " / " + n : "—"}</b></th></tr></tfoot></table>
    <table class="t" style="margin-top:8px"><thead><tr><th colspan="5" style="text-align:left">Stage en entreprise</th></tr><tr><th>Entreprise d'accueil</th><th>Maître de stage</th><th>Période</th><th class="c">Stage /${fmt(mx)}</th><th class="c">Soutenance /${fmt(mx)}</th></tr></thead><tbody>${st.map((s) => `<tr><td>${esc(s.entreprise || "—")}</td><td>${esc(s.maitre || "—")}</td><td>${esc((s.debut || "?") + " → " + (s.fin || "?"))}</td><td class="c">${fnote(s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), e)}</td><td class="c">${fnote(s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance), e)}</td></tr>`).join("") || `<tr><td colspan="5" class="empty">Aucun stage enregistré</td></tr>`}</tbody></table>
    <p class="sm" style="margin:8px 0">Absences : <b>${abs}</b> · Retards : <b>${ret}</b>${dec ? ` · Décision : <b>${dec}</b>` : ""} · ${apprec(x.moyenne, mx, ps)}</p></section>`;
}
function releveProHTML(e, D, x, classe) {
  const mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage, ms = noms(D.notes.filter((n) => nm(n.eleve) === nm(x.e.nom)), "matiere"), st = stagesDe(D, x.e.nom);
  const cell = (mat, per) => moyennesEleve(x.e.nom, D.notes.filter((n) => nm(n.matiere) === nm(mat)), D.matieres, per).moyenne;
  const an = moyennesEleve(x.e.nom, D.notes, D.matieres, "A"), cl = (D.classes || []).find((c) => nm(c.nom) === nm(classe)) || {};
  const parNat = {}; ms.forEach((m) => { (parNat[natureDe(D, m)] = parNat[natureDe(D, m)] || []).push(m); });
  return `<section class="bul"><h3 style="text-align:center;margin:0 0 8px">RELEVÉ DE NOTES — ENSEIGNEMENT TECHNIQUE & PROFESSIONNEL — ${esc(anneeScolaire())}</h3><p><b>${esc(x.e.nom)}</b> — Classe ${esc(classe)} ${cl.diplome ? "— " + esc(cl.diplome) : ""} ${cl.filiere ? "— " + esc(cl.filiere) : ""} — Matricule ${esc(x.e.matricule || "—")}</p>
    <table class="t"><thead><tr><th>Matière</th>${PERIODES.map(([, l]) => `<th class="c">${l}</th>`).join("")}<th class="c">Année</th></tr></thead><tbody>${Object.entries(parNat).map(([nat, l]) => `<tr><th colspan="${PERIODES.length + 2}" style="background:#f3efe2;text-align:left">${esc(nat)}</th></tr>${l.map((mat) => `<tr><td>${esc(mat)}</td>${PERIODES.map(([p]) => `<td class="c">${f2(cell(mat, p))}</td>`).join("")}<td class="c"><b>${fnote(cell(mat, "A"), e)}</b></td></tr>`).join("")}`).join("") || `<tr><td colspan="${PERIODES.length + 2}" class="empty">Aucune note</td></tr>`}</tbody>
    <tfoot><tr><th>Moyenne générale /${fmt(mx)}</th>${PERIODES.map(([p]) => { const v = moyennesEleve(x.e.nom, D.notes, D.matieres, p).moyenne; return `<th class="c ${v !== null && v < ps ? "note-bad" : ""}">${f2(v)}</th>`; }).join("")}<th class="c">${fnote(an.moyenne, e)}</th></tr></tfoot></table>
    <p class="sm" style="margin-top:8px"><b>Stages :</b> ${st.map((s) => `${esc(s.entreprise || "—")} (${esc((s.debut || "?") + " → " + (s.fin || "?"))}) — stage ${fnote(s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), e)}, soutenance ${fnote(s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance), e)}`).join(" ; ") || "aucun"}</p></section>`;
}

/* ======================= STAGES EN ENTREPRISE ======================= */
let STG = { q: "", st: "" };
addRoute("app", /^\/app\/stages$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.examens; if (!(P && P.read)) return go("/app");
  const cycles = e.cycles.filter((c) => c.est_actif || c.acces).filter((c) => c.cycle === "PRO"); if (!cycles.length) return go("/app");
  CY_SEL = "PRO"; const cy = "PRO", mx = e.ecole.echelle_note_max;
  const st = await API.dataGet(cy, "examens"), items = st.payload, stages = items.filter((x) => x.kind === "stage" && !x._del);
  const D = await chargerCtx(cy, ["eleves", "classes"]);
  const save = async (next, msg) => { try { await API.dataSave(cy, "examens", next, st.version); toast(msg || "Enregistré", "ok"); } catch (er) { toast(errMsg(er), "bad"); } route(); };
  const statutDe = (s) => (s.fin && s.fin < aujourdhui() ? "Terminé" : s.debut && s.debut > aujourdhui() ? "À venir" : "En cours");
  ACT["sg-add"] = (el) => { const c = el && el.dataset.id ? stages.find((x) => x.id === el.dataset.id) : null;
    formModal({ title: c ? "Modifier le stage" : "Nouveau stage", values: c || {}, fields: [{ name: "eleve", label: "Élève stagiaire", required: true, suggest: noms(D.eleves) }, { name: "entreprise", label: "Entreprise d'accueil", required: true }, { name: "adresse", label: "Adresse / ville de l'entreprise" }, { name: "maitre", label: "Maître de stage (tuteur en entreprise)", required: true }, { name: "tel_maitre", label: "Téléphone du maître de stage" }, { name: "tuteur", label: "Encadreur de l'école" },
      { name: "debut", label: "Début du stage", type: "date", required: true }, { name: "fin", label: "Fin du stage", type: "date", required: true }, { name: "sujet", label: "Thème / activités du stage", type: "textarea" },
      { name: "note_stage", label: `Note de stage (évaluation entreprise) /${fmt(mx)}`, type: "number", min: 0, max: mx, step: "any" }, { name: "note_soutenance", label: `Note de soutenance (rapport) /${fmt(mx)}`, type: "number", min: 0, max: mx, step: "any" }, { name: "appreciation", label: "Appréciation de l'entreprise", type: "textarea" }],
      onSubmit: async (v) => { if (v.fin < v.debut) throw new Error("La date de fin doit être postérieure au début."); const nv = { ...v, id: c ? c.id : uid(), kind: "stage" }; await API.dataSave(cy, "examens", c ? items.map((x) => (x.id === c.id ? nv : x)) : [...items, nv], st.version); toast("Stage enregistré", "ok"); route(); } }); };
  ACT["sg-del"] = (el) => confirmBox("Supprimer ce stage ? (récupérable dans la corbeille)", () => save(items.map((x) => (x.id === el.dataset.id ? { ...x, _del: { t: Date.now(), par: ST.user ? ST.user.email : "" } } : x)), "Stage supprimé"));
  ACT["sg-q"] = (el) => { STG[el.dataset.k] = el.value; route(); };
  const lst = stages.filter((s) => (!STG.q || JSON.stringify(s).toLowerCase().includes(STG.q.toLowerCase())) && (!STG.st || statutDe(s) === STG.st));
  ACT["sg-print"] = () => { API.journaliserImpression("examens", "Liste des stages", cy).catch(() => {}); printSchool(e, "Suivi des stages en entreprise", `<table class="t"><thead><tr><th>Élève</th><th>Entreprise</th><th>Maître de stage</th><th>Période</th><th>Stage</th><th>Soutenance</th></tr></thead><tbody>${lst.map((s) => `<tr><td>${esc(s.eleve)}</td><td>${esc(s.entreprise)}</td><td>${esc(s.maitre)}</td><td>${esc(s.debut)} → ${esc(s.fin)}</td><td>${fnote(s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), e)}</td><td>${fnote(s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance), e)}</td></tr>`).join("")}</tbody></table>`, "examens"); };
  ACT["sg-att"] = (el) => { const s = stages.find((x) => x.id === el.dataset.id); API.journaliserImpression("examens", "Fiche de stage " + s.eleve, cy).catch(() => {});
    printSchool(e, "Fiche de stage", `<section class="bul"><h3 style="text-align:center">FICHE D'ÉVALUATION DE STAGE</h3><table class="t"><tbody><tr><th>Élève</th><td>${esc(s.eleve)}</td><th>Période</th><td>${esc(s.debut)} → ${esc(s.fin)}</td></tr><tr><th>Entreprise</th><td>${esc(s.entreprise)} ${esc(s.adresse || "")}</td><th>Maître de stage</th><td>${esc(s.maitre)} ${esc(s.tel_maitre || "")}</td></tr><tr><th>Thème</th><td colspan="3">${esc(s.sujet || "")}</td></tr><tr><th>Note de stage</th><td>${fnote(s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), e)}</td><th>Soutenance</th><td>${fnote(s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance), e)}</td></tr><tr><th>Appréciation</th><td colspan="3" style="height:70px">${esc(s.appreciation || "")}</td></tr></tbody></table><p style="margin-top:30px">Cachet et signature de l'entreprise : ______________ &nbsp;&nbsp;&nbsp; Le Directeur : ______________</p></section>`, "examens"); };
  const cls = Object.fromEntries(D.eleves.map((x) => [nm(x.nom), x.classe]));
  shellEcole(e, "examens", "Stages en entreprise", `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:14px"><a class="btn line" href="#/app/a/PEDAGOGIE/examens">Examens</a>
    <div class="f" style="margin:0"><label>Recherche</label><input data-act="sg-q" data-chg data-k="q" value="${esc(STG.q)}" placeholder="Élève, entreprise…"></div><div class="f" style="margin:0"><label>Statut</label><select data-act="sg-q" data-chg data-k="st">${["", "À venir", "En cours", "Terminé"].map((x) => `<option value="${x}" ${x === STG.st ? "selected" : ""}>${x || "Tous"}</option>`).join("")}</select></div><span style="flex:1"></span>
    ${P.print ? `<button class="btn line" data-act="sg-print">${ic("print")} Imprimer la liste</button>` : ""}${P.create ? `<button class="btn" data-act="sg-add">${ic("plus")} Nouveau stage</button>` : ""}</div>
    <div class="tw"><table class="t"><thead><tr><th>Élève</th><th>Classe</th><th>Entreprise d'accueil</th><th>Maître de stage</th><th>Période</th><th class="c">Stage</th><th class="c">Soutenance</th><th>Statut</th><th></th></tr></thead><tbody>${lst.map((s) => `<tr><td><b>${esc(s.eleve)}</b></td><td>${esc(cls[nm(s.eleve)] || "—")}</td><td>${esc(s.entreprise)}<br><small class="mut">${esc(s.adresse || "")}</small></td><td>${esc(s.maitre)}<br><small class="mut">${esc(s.tel_maitre || "")}</small></td><td>${esc(s.debut)} → ${esc(s.fin)}</td><td class="c">${fnote(s.note_stage === "" || s.note_stage == null ? null : Number(s.note_stage), e)}</td><td class="c">${fnote(s.note_soutenance === "" || s.note_soutenance == null ? null : Number(s.note_soutenance), e)}</td><td><span class="pill">${statutDe(s)}</span></td>
      <td class="acts">${P.print ? `<button class="ib" data-act="sg-att" data-id="${s.id}" title="Fiche d'évaluation">${ic("print")}</button>` : ""}${P.update ? `<button class="ib" data-act="sg-add" data-id="${s.id}" title="Modifier">${ic("edit")}</button>` : ""}${P.delete ? `<button class="ib" data-act="sg-del" data-id="${s.id}" title="Supprimer">${ic("trash")}</button>` : ""}</td></tr>`).join("") || `<tr><td colspan="9" class="empty">Aucun stage enregistré</td></tr>`}</tbody></table></div>
    <p class="mut sm" style="margin-top:12px">La note de stage et la note de soutenance figurent sur le bulletin et le relevé du cycle Technique & Professionnel.</p>`);
});
