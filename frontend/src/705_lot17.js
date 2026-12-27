/* ======================================================================
   LOT 17 — Vie scolaire complète
   • Devoirs, Infirmerie, Rattrapages / 2e session (modules classiques, droits par rôle)
   • Agenda et calendrier scolaire (+ anniversaires) · Annonces et circulaires avec accusé de lecture
   • Tableau d'honneur et distinctions · Statistiques officielles imprimables
   • Sécurité : événements sensibles, rappel de sauvegarde, sauvegarde complète en un clic
   (Détection de conflits d'emploi du temps : déjà présente dans le module Emplois du temps.)
   ====================================================================== */
["agenda", "annonces", "devoirs", "infirmerie", "rattrapages"].forEach((k) => { if (!DATA_COLLS.includes(k)) DATA_COLLS.push(k); });
Object.assign(MOD_IC, { agenda: "clock", annonces: "bell", devoirs: "book", infirmerie: "heart", rattrapages: "undo" });
Object.assign(SPECIAL_LINK, { agenda: "/app/agenda", annonces: "/app/annonces" });
const L17 = { mois: ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"] };
/* Comme pageScol mais le droit de lecture se vérifie sur un autre module (page sans module propre) */
function pageScolP(code, permCode, lib, build) {
  addRoute("app", new RegExp(`^/app/${code}$`), async (m, e) => {
    if (!e.acces_modules) return go("/app/abonnement");
    const P = ST.perms[permCode]; if (!(P && P.read)) return go("/app");
    const cycles = e.cycles.filter((c) => c.est_actif || c.acces); if (!cycles.length) return shellEcole(e, code, lib, `<div class="card empty">Aucun cycle actif.</div>`);
    if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle;
    const cy = CY_SEL, c = cycles.find((x) => x.cycle === cy); ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; route(); };
    const tabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
    if (!c.acces) return shellEcole(e, code, lib, `${tabs}<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[cy]} verrouillé</h3><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
    const html = await build({ e, P, cy }); if (html != null) shellEcole(e, permCode, lib, tabs + html);
  });
}
const d2 = (n) => String(n).padStart(2, "0");

/* ---------- Devoirs ---------- */
COLL.devoirs = { lib: "Devoirs", needs: ["classes", "matieres"], cols: [["donne", "Donné le"], ["rendre", "À rendre le"], ["classe", "Classe"], ["matiere", "Matière"], ["titre", "Travail demandé"]],
  f: (cy, c) => [{ name: "donne", label: "Donné le", type: "date", value: aujourdhui(), required: true }, { name: "rendre", label: "À rendre le", type: "date", required: true }, { name: "classe", label: "Classe", required: true, suggest: noms(c.classes) }, { name: "matiere", label: "Matière", required: true, suggest: noms(c.matieres) },
    { name: "titre", label: "Travail demandé", required: true }, { name: "consigne", label: "Consignes détaillées", type: "textarea" }],
  validate: (v) => (v.rendre && v.donne && v.rendre < v.donne ? "La date de remise doit être postérieure à la date où le devoir est donné." : ""),
  aide: "Les devoirs dont la date de remise est dépassée apparaissent dans les alertes de l'agenda." };

/* ---------- Infirmerie ---------- */
COLL.infirmerie = { lib: "Infirmerie", needs: ["eleves"], cols: [["date", "Date"], ["heure", "Heure"], ["eleve", "Élève"], ["motif", "Motif"], ["soins", "Soins donnés"], ["suite", "Suite donnée"]],
  f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "heure", label: "Heure", type: "time" }, { name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) },
    { name: "motif", label: "Motif / symptômes", type: "textarea", required: true }, { name: "soins", label: "Soins donnés", type: "textarea" },
    { name: "parents", label: "Parents prévenus", type: "select", options: [["Oui", "Oui"], ["Non", "Non"], ["Sans objet", "Sans objet"]] }, { name: "suite", label: "Suite donnée", type: "select", options: ["Retour en classe", "Renvoyé à la maison", "Confié aux parents", "Évacué vers un centre de santé", "Observation"].map((x) => [x, x]) }],
  aide: "Données de santé : l'accès à ce module est réservé aux rôles autorisés par la direction." };

/* ---------- Rattrapages / 2e session ---------- */
COLL.rattrapages = { lib: "Rattrapages", needs: ["eleves", "notes", "matieres"], cols: [["eleve", "Élève"], ["classe", "Classe"], ["matiere", "Matière"], ["session", "Session"], ["date", "Date"], ["note", "Note"], ["statut", "Statut"]],
  f: (cy, c) => [{ name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) }, { name: "classe", label: "Classe", suggest: [...new Set(c.eleves.map((x) => x.classe).filter(Boolean))] }, { name: "matiere", label: "Matière", required: true, suggest: noms(c.matieres) },
    { name: "session", label: "Session", type: "select", options: ["Rattrapage", "2e session"].map((x) => [x, x]) }, { name: "date", label: "Date prévue", type: "date" }, { name: "note", label: "Note obtenue", type: "number", step: "any", min: 0 },
    { name: "statut", label: "Statut", type: "select", options: ["Prévu", "Passé", "Validé", "Non validé"].map((x) => [x, x]) }],
  toolbar: () => `<button class="btn line" data-act="rt-gen">${ic("plus")} Générer depuis les notes</button>`,
  aide: "« Générer depuis les notes » liste automatiquement les matières où l'élève est sous la moyenne de passage (sans doublon)." };
ACT["rt-gen"] = async () => {
  const e = ST.etat, cy = CY_SEL || (e.cycles.find((c) => c.acces) || {}).cycle; if (!cy) return;
  try {
    const D = await chargerCtx(cy, ["eleves", "notes", "matieres"]), st = await API.dataGet(cy, "rattrapages"), ps = nz(e.ecole.echelle_note_passage) || 10, ex = st.payload, neufs = [];
    D.eleves.filter((x) => !x.kind && !x.archive).forEach((x) => { const m = moyennesEleve(x.nom, D.notes, D.matieres, "A"); (m.lignes || []).filter((l) => l.moy !== null && l.moy < ps).forEach((l) => {
      if (!ex.some((r) => !r._del && nm(r.eleve) === nm(x.nom) && nm(r.matiere) === nm(l.matiere))) neufs.push({ id: uid(), eleve: x.nom, classe: x.classe || "", matiere: l.matiere, session: "Rattrapage", statut: "Prévu", note: "" }); }); });
    if (!neufs.length) return toast("Aucun nouvel élève sous la moyenne de passage", "ok");
    await API.dataSave(cy, "rattrapages", [...ex, ...neufs], st.version); toast(`${neufs.length} rattrapage(s) ajouté(s)`, "ok"); route();
  } catch (er) { toast(errMsg(er), "bad"); }
};

/* ---------- Agenda et calendrier scolaire ---------- */
const AG = { y: new Date().getFullYear(), m: new Date().getMonth(), nais: true };
const AG_TYPES = ["Réunion", "Examen / composition", "Congé / vacances", "Fête / cérémonie", "Sortie pédagogique", "Date limite", "Autre"];
pageScol("agenda", "Agenda et calendrier scolaire", async ({ e, P, cy }) => {
  const D = await chargerCtx(cy, ["agenda", "eleves", "devoirs"]), ev = D.agenda, today = aujourdhui();
  const pad = (y, m) => `${y}-${d2(m + 1)}`, deb = new Date(AG.y, AG.m, 1), nbj = new Date(AG.y, AG.m + 1, 0).getDate(), off = (deb.getDay() + 6) % 7;
  const evJ = (j) => { const iso = `${pad(AG.y, AG.m)}-${d2(j)}`; return ev.filter((x) => x.date && x.date <= iso && (x.fin || x.date) >= iso); };
  const nais = AG.nais ? D.eleves.filter((x) => x.naissance && !x.archive) : [], naisJ = (j) => nais.filter((x) => +x.naissance.slice(8, 10) === j && +x.naissance.slice(5, 7) === AG.m + 1);
  const cells = []; for (let i = 0; i < off; i++) cells.push("<td class=\"ag-v\"></td>");
  for (let j = 1; j <= nbj; j++) { const E = evJ(j), N = naisJ(j), iso = `${pad(AG.y, AG.m)}-${d2(j)}`;
    cells.push(`<td class="${iso === today ? "ag-t" : ""}" ${P.create ? `data-act="ag-new" data-d="${iso}"` : ""}><div class="ag-j">${j}</div>${E.slice(0, 3).map((x) => `<div class="ag-e ag-${AG_TYPES.indexOf(x.type)}" data-act="ag-edit" data-id="${x.id}" title="${esc(x.titre)}">${esc(x.titre)}</div>`).join("")}${E.length > 3 ? `<div class="mut sm">+${E.length - 3}</div>` : ""}${N.length ? `<div class="ag-n" title="${esc(N.map((x) => x.nom).join(", "))}">🎂 ${N.length}</div>` : ""}</td>`); }
  const rows = []; for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7).join("") + "<td class=\"ag-v\"></td>".repeat(Math.max(0, 7 - cells.slice(i, i + 7).length)));
  const prochains = ev.filter((x) => (x.fin || x.date) >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 8);
  const retards = (D.devoirs || []).filter((x) => x.rendre && x.rendre < today && !x.rendu).length;
  const sauve = async (next, msg) => { try { const st = await API.dataGet(cy, "agenda"); await API.dataSave(cy, "agenda", next(st.payload), st.version); toast(msg, "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } };
  const champs = (v = {}) => [{ name: "titre", label: "Intitulé", required: true }, { name: "type", label: "Type", type: "select", options: AG_TYPES.map((x) => [x, x]) }, { name: "date", label: "Date de début", type: "date", required: true }, { name: "fin", label: "Date de fin (si plusieurs jours)", type: "date" }, { name: "heure", label: "Heure", type: "time" }, { name: "lieu", label: "Lieu" }, { name: "classes", label: "Classes concernées (vide = toute l'école)" }, { name: "description", label: "Détails", type: "textarea" }];
  ACT["ag-prev"] = () => { AG.m--; if (AG.m < 0) { AG.m = 11; AG.y--; } route(); }; ACT["ag-next"] = () => { AG.m++; if (AG.m > 11) { AG.m = 0; AG.y++; } route(); }; ACT["ag-today"] = () => { AG.y = new Date().getFullYear(); AG.m = new Date().getMonth(); route(); };
  ACT["ag-nais"] = () => { AG.nais = !AG.nais; route(); };
  ACT["ag-new"] = (el) => { if (!P.create) return; formModal({ title: "Nouvel événement", submit: "Ajouter", values: { type: "Réunion", date: (el && el.dataset.d) || today }, fields: champs(), onSubmit: async (v) => { if (v.fin && v.fin < v.date) throw new Error("La date de fin doit suivre la date de début."); await sauve((l) => [...l, { id: uid(), ...v }], "Événement ajouté"); } }); };
  ACT["ag-edit"] = (el) => { const x = ev.find((q) => q.id === el.dataset.id); if (!x) return;
    modal({ title: x.titre, body: `<div class="mut sm">${esc(x.type || "")}</div><p style="margin:8px 0"><b>${dt(x.date)}${x.fin ? " → " + dt(x.fin) : ""}</b>${x.heure ? " · " + esc(x.heure) : ""}${x.lieu ? " · " + esc(x.lieu) : ""}</p><p class="sm">Concerne : ${esc(x.classes || "toute l'école")}</p>${x.description ? `<p style="white-space:pre-line">${esc(x.description)}</p>` : ""}`,
      actions: [{ label: "Fermer" }, ...(P.delete ? [{ label: "Supprimer", fn: (close) => { close(); confirmBox("Supprimer cet événement ?", () => sauve((l) => l.map((q) => (q.id === x.id ? { ...q, _del: { t: new Date().toISOString(), par: e.profil.nom_complet } } : q)), "Événement supprimé"), { danger: true, yes: "Supprimer" }); } }] : []),
        ...(P.update ? [{ label: "Modifier", cls: "", fn: (close) => { close(); formModal({ title: "Modifier l'événement", submit: "Enregistrer", values: x, fields: champs(), onSubmit: async (v) => { await sauve((l) => l.map((q) => (q.id === x.id ? { ...q, ...v } : q)), "Événement modifié"); } }); } }] : [])] }); };
  ACT["ag-print"] = () => printSchool(e, `Calendrier — ${L17.mois[AG.m]} ${AG.y}`, `<table class="t"><thead><tr><th>Date</th><th>Événement</th><th>Type</th><th>Lieu</th><th>Classes</th></tr></thead><tbody>${ev.filter((x) => x.date && (x.date.slice(0, 7) === pad(AG.y, AG.m) || (x.fin || "").slice(0, 7) === pad(AG.y, AG.m))).sort((a, b) => a.date.localeCompare(b.date)).map((x) => `<tr><td class="nw">${dt(x.date)}${x.fin ? " → " + dt(x.fin) : ""}${x.heure ? " " + esc(x.heure) : ""}</td><td>${esc(x.titre)}</td><td>${esc(x.type || "")}</td><td>${esc(x.lieu || "")}</td><td>${esc(x.classes || "Toute l'école")}</td></tr>`).join("") || '<tr><td colspan="5">Aucun événement ce mois-ci.</td></tr>'}</tbody></table>`, "agenda");
  return `<style>.ag{width:100%;border-collapse:collapse;table-layout:fixed}.ag th{font-size:12px;padding:6px;color:var(--mut)}.ag td{border:1px solid var(--line);vertical-align:top;height:92px;padding:3px;cursor:${P.create ? "pointer" : "default"}}.ag-v{background:var(--cardAlt,#faf6ea);cursor:default!important}.ag-t{background:#fff6d6}.ag-j{font-size:12px;font-weight:700}.ag-e{font-size:11px;background:#f3e3b0;border-radius:5px;padding:1px 4px;margin-top:2px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;cursor:pointer}.ag-1{background:#f6c9a8}.ag-2{background:#cfe8d0}.ag-3{background:#f2d2ea}.ag-5{background:#f3b6b0}.ag-n{font-size:11px;color:#8a5a00;margin-top:2px}@media(max-width:700px){.ag td{height:62px}.ag-e{font-size:9.5px}}</style>
    <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><button class="btn line sm" data-act="ag-prev">‹</button><b style="font-size:18px;min-width:150px;text-align:center">${L17.mois[AG.m]} ${AG.y}</b><button class="btn line sm" data-act="ag-next">›</button><button class="btn line sm" data-act="ag-today">Aujourd'hui</button><span style="flex:1"></span>
      <label class="chk" style="margin:0"><input type="checkbox" ${AG.nais ? "checked" : ""} data-act="ag-nais"> Anniversaires</label><button class="btn line sm" data-act="ag-print">${ic("print")} Imprimer le mois</button>${canR("notes") ? `<a class="btn line sm" href="#/app/distinctions">Tableau d'honneur</a>` : ""}${P.create ? `<button class="btn sm" data-act="ag-new">${ic("plus")} Événement</button>` : ""}</div>
    ${retards ? `<div class="card" style="margin-bottom:10px;border-left:4px solid #c46200">${retards} devoir(s) dont la date de remise est dépassée.</div>` : ""}
    <div class="tw"><table class="ag"><thead><tr>${["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"].map((j) => `<th>${j}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r}</tr>`).join("")}</tbody></table></div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">À venir</h3>${prochains.map((x) => `<div style="padding:5px 0;border-bottom:1px solid var(--line)"><b>${dt(x.date)}</b>${x.heure ? " · " + esc(x.heure) : ""} — ${esc(x.titre)} <span class="mut sm">${esc(x.type || "")}${x.lieu ? " · " + esc(x.lieu) : ""}</span></div>`).join("") || '<span class="mut">Aucun événement à venir.</span>'}</div>`;
});

/* ---------- Annonces et circulaires (avec accusé de lecture) ---------- */
pageScol("annonces", "Annonces et circulaires", async ({ e, P, cy }) => {
  const D = await chargerCtx(cy, ["annonces"]), L = D.annonces.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)) || 0), moi = e.profil.id || (ST.user && ST.user.id);
  let eq = []; try { eq = await API.team(); } catch (_) { /* droit insuffisant : total inconnu */ }
  const total = eq.filter((x) => x.est_actif !== false).length || null, lu = (a) => (a.lectures || []).some((l) => l.uid === moi);
  const sauve = async (next, msg) => { try { const st = await API.dataGet(cy, "annonces"); await API.dataSave(cy, "annonces", next(st.payload), st.version); toast(msg, "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } };
  ACT["an-new"] = () => formModal({ title: "Nouvelle annonce", submit: "Publier", values: { cible: "Tout le personnel", date: aujourdhui() }, fields: [{ name: "titre", label: "Objet", required: true }, { name: "cible", label: "Destinataires", type: "select", options: ["Tout le personnel", "Enseignants", "Direction et administration"].map((x) => [x, x]) }, { name: "texte", label: "Message", type: "textarea", required: true }, { name: "important", label: "Annonce importante", type: "select", options: [["", "Non"], ["1", "Oui (mise en avant)"]] }],
    onSubmit: async (v) => { await sauve((l) => [...l, { id: uid(), titre: v.titre, cible: v.cible, texte: v.texte, important: !!v.important, date: aujourdhui(), auteur: e.profil.nom_complet, lectures: [] }], "Annonce publiée"); } });
  ACT["an-lu"] = async (el) => { try { await API.annonceAccuser(cy, el.dataset.id); toast("Lecture confirmée", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } };
  ACT["an-qui"] = (el) => { const a = L.find((x) => x.id === el.dataset.id); modal({ title: "Accusés de lecture", body: `<p class="mut sm">${(a.lectures || []).length}${total ? " / " + total : ""} personne(s) ont confirmé la lecture.</p>${(a.lectures || []).map((l) => `<div style="padding:4px 0;border-bottom:1px solid var(--line)">${esc(l.nom || "")} <span class="mut sm">${new Date(l.at).toLocaleString("fr-FR")}</span></div>`).join("") || "<p class='mut'>Personne pour l'instant.</p>"}${total && eq.length ? `<h4>Pas encore lu</h4>${eq.filter((m) => m.est_actif !== false && !(a.lectures || []).some((l) => l.uid === m.id)).map((m) => `<div class="sm">${esc(m.nom_complet || m.email || "")}</div>`).join("") || "<p class='mut sm'>Tout le monde a lu.</p>"}` : ""}`, actions: [{ label: "Fermer", cls: "" }] }); };
  ACT["an-print"] = (el) => { const a = L.find((x) => x.id === el.dataset.id); printSchool(e, a.titre, `<p class="mut">${dt(a.date)} · ${esc(a.cible || "")}</p><div style="white-space:pre-line;font-size:13px;line-height:1.6">${esc(a.texte)}</div><p style="margin-top:30px">${esc(a.auteur || "La Direction")}</p>`, "annonces"); };
  ACT["an-del"] = (el) => confirmBox("Supprimer cette annonce ?", () => sauve((l) => l.map((q) => (q.id === el.dataset.id ? { ...q, _del: { t: new Date().toISOString(), par: e.profil.nom_complet } } : q)), "Annonce supprimée"), { danger: true, yes: "Supprimer" });
  return `<div style="display:flex;gap:8px;margin-bottom:12px;align-items:center"><span class="mut sm" style="flex:1">Les membres du personnel confirment leur lecture en un clic ; vous voyez qui a lu et qui n'a pas encore lu.</span>${P.create ? `<button class="btn" data-act="an-new">${ic("plus")} Nouvelle annonce</button>` : ""}</div>
    ${L.map((a) => `<div class="card" style="margin-bottom:10px;${a.important ? "border-left:4px solid #c46200" : ""}"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><b style="font-size:16px;flex:1">${a.important ? "⚠ " : ""}${esc(a.titre)}</b>${lu(a) ? '<span class="pill actif">Lu</span>' : '<span class="pill essai">Non lu</span>'}</div><div class="mut sm">${dt(a.date)} · ${esc(a.cible || "")} · ${esc(a.auteur || "")}</div><div style="white-space:pre-line;margin:8px 0">${esc(a.texte)}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap">${lu(a) ? "" : `<button class="btn sm" data-act="an-lu" data-id="${a.id}">${ic("check")} J'ai lu</button>`}<button class="btn sm line" data-act="an-qui" data-id="${a.id}">Lu par ${(a.lectures || []).length}${total ? " / " + total : ""}</button><button class="btn sm line" data-act="an-print" data-id="${a.id}">${ic("print")} Imprimer</button>${P.delete ? `<button class="btn sm line" data-act="an-del" data-id="${a.id}">Supprimer</button>` : ""}</div></div>`).join("") || '<div class="card empty">Aucune annonce.</div>'}`;
});

/* ---------- Tableau d'honneur et distinctions ---------- */
pageScolP("distinctions", "notes", "Tableau d'honneur et distinctions", async ({ e, cy }) => {
  if (!canR("notes")) return `<div class="card">${refus("notes")}</div>`;
  const D = await chargerCtx(cy, ["eleves", "classes", "matieres", "notes"]), mx = nz(e.ecole.echelle_note_max) || 20, ps = nz(e.ecole.echelle_note_passage) || 10, r = mx / 20;
  const niv = (m) => (m >= 16 * r ? "Félicitations" : m >= 14 * r ? "Encouragements" : m >= 12 * r ? "Tableau d'honneur" : null);
  const R = D.eleves.filter((x) => !x.archive).map((x) => ({ x, m: moyennesEleve(x.nom, D.notes, D.matieres, "A").moyenne })).filter((q) => q.m !== null && niv(q.m)).map((q) => ({ ...q, n: niv(q.m) })).sort((a, b) => b.m - a.m);
  ACT["di-print"] = () => printSchool(e, "Tableau d'honneur", ["Félicitations", "Encouragements", "Tableau d'honneur"].map((n) => `<h3 style="margin:14px 0 6px">${n}</h3><table class="t"><thead><tr><th>Rang</th><th>Élève</th><th>Classe</th><th class="r">Moyenne</th></tr></thead><tbody>${R.filter((q) => q.n === n).map((q, i) => `<tr><td>${i + 1}</td><td>${esc(q.x.nom)}</td><td>${esc(q.x.classe || "")}</td><td class="r">${fmt2(q.m)} / ${mx}</td></tr>`).join("") || '<tr><td colspan="4">—</td></tr>'}</tbody></table>`).join(""), "distinctions");
  ACT["di-cert"] = (el) => { const q = R.find((z) => z.x.id === el.dataset.id); printSchool(e, "Certificat de distinction", `<div style="border:6px double #b8892b;padding:50px 30px;text-align:center;margin-top:20px"><div style="font-size:13px;letter-spacing:3px;color:#8a6a1a">${esc((e.ecole.nom_ecole || "").toUpperCase())}</div><h1 style="font-size:34px;margin:24px 0 8px;font-family:Georgia,serif">${esc(q.n)}</h1><p style="font-size:15px">décerné(e) à</p><div style="font-size:28px;font-weight:700;margin:10px 0">${esc(q.x.nom)}</div><p style="font-size:15px">élève de <b>${esc(q.x.classe || "")}</b> — moyenne générale <b>${fmt2(q.m)} / ${mx}</b></p><p style="margin-top:50px;text-align:right;padding-right:40px">Le Directeur</p></div>`, "distinctions"); };
  return `<div style="display:flex;gap:8px;margin-bottom:12px;align-items:center"><span class="mut sm" style="flex:1">Félicitations ≥ ${16 * r} · Encouragements ≥ ${14 * r} · Tableau d'honneur ≥ ${12 * r} (moyenne générale sur ${mx}).</span><button class="btn line" data-act="di-print" ${R.length ? "" : "disabled"}>${ic("print")} Imprimer le tableau</button></div>
    ${["Félicitations", "Encouragements", "Tableau d'honneur"].map((n) => `<div class="card" style="margin-bottom:10px"><h3 style="margin-top:0">${n} <span class="mut sm">(${R.filter((q) => q.n === n).length})</span></h3>${R.filter((q) => q.n === n).map((q) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0;border-bottom:1px solid var(--line)"><span>${esc(q.x.nom)} <small class="mut">${esc(q.x.classe || "")}</small></span><span>${fmt2(q.m)} <button class="btn sm line" data-act="di-cert" data-id="${q.x.id}">Certificat</button></span></div>`).join("") || '<span class="mut">Aucun élève.</span>'}</div>`).join("")}`;
});
SPECIAL_LINK.distinctions = "/app/distinctions";

/* ---------- Statistiques officielles ---------- */
pageScolP("stats-officielles", "statistiques", "Statistiques officielles", async ({ e, cy }) => {
  const D = await chargerCtx(cy, ["eleves", "classes", "matieres", "notes", "presences", "finances"]), ps = nz(e.ecole.echelle_note_passage) || 10, an = new Date().getFullYear();
  const el = D.eleves.filter((x) => !x.kind && !x.archive), cl = [...new Set([...noms(D.classes), ...el.map((x) => x.classe).filter(Boolean)])];
  const age = (x) => { if (!x.naissance) return null; const n = new Date(x.naissance); return an - n.getFullYear(); };
  const T = cl.map((c) => { const L = el.filter((x) => nm(x.classe) === nm(c)), f = L.filter((x) => x.sexe === "F").length, ok = D.notes.length ? L.map((x) => moyennesEleve(x.nom, D.notes, D.matieres, "A").moyenne).filter((m) => m !== null) : [];
    return { c, t: L.length, f, g: L.filter((x) => x.sexe === "M").length, red: L.filter((x) => /redoubl/i.test(x.statut || x.situation || "")).length, nv: ok.length, adm: ok.filter((m) => m >= ps).length }; });
  const sum = (k) => T.reduce((a, r) => a + r[k], 0), ages = {}; el.forEach((x) => { const a = age(x); const k = a === null ? "Non renseigné" : a < 6 ? "< 6 ans" : a > 18 ? "> 18 ans" : a + " ans"; ages[k] = (ages[k] || 0) + 1; });
  const pct = (a, b) => (b ? Math.round(1000 * a / b) / 10 + " %" : "—");
  const tab = `<h3>Effectifs par classe et par sexe</h3><table class="t"><thead><tr><th>Classe</th><th class="r">Garçons</th><th class="r">Filles</th><th class="r">Total</th><th class="r">% filles</th><th class="r">Moyennes calculées</th><th class="r">Admis (≥ ${ps})</th><th class="r">Taux de réussite</th></tr></thead><tbody>${T.map((r) => `<tr><td>${esc(r.c)}</td><td class="r">${r.g}</td><td class="r">${r.f}</td><td class="r"><b>${r.t}</b></td><td class="r">${pct(r.f, r.t)}</td><td class="r">${r.nv}</td><td class="r">${r.adm}</td><td class="r">${pct(r.adm, r.nv)}</td></tr>`).join("")}<tr style="font-weight:700"><td>TOTAL</td><td class="r">${sum("g")}</td><td class="r">${sum("f")}</td><td class="r">${sum("t")}</td><td class="r">${pct(sum("f"), sum("t"))}</td><td class="r">${sum("nv")}</td><td class="r">${sum("adm")}</td><td class="r">${pct(sum("adm"), sum("nv"))}</td></tr></tbody></table>
    <h3>Répartition par âge (${an})</h3><table class="t"><thead><tr><th>Âge</th><th class="r">Effectif</th></tr></thead><tbody>${Object.entries(ages).sort().map(([k, v]) => `<tr><td>${k}</td><td class="r">${v}</td></tr>`).join("")}</tbody></table>`;
  ACT["so-print"] = () => printSchool(e, `Statistiques officielles — ${CYC_LIB[cy]} — ${anneeScolaire()}`, tab, "stats");
  return `<div style="display:flex;gap:8px;margin-bottom:12px;align-items:center"><span class="mut sm" style="flex:1">Effectifs, sexe, âge et résultats : le document de référence pour les rapports à l'administration.</span><button class="btn" data-act="so-print">${ic("print")} Imprimer</button></div><div class="card tw">${tab}</div>`;
});

/* ---------- Sécurité : événements sensibles + sauvegardes ---------- */
const SEC_RE = /(CONNEXION|MDP|MOT_DE_PASSE|ROLE|PERMISSION|UTILISATEUR|EQUIPE|DESACTIV|SUPPRESS|VERROU|EXPORT|SAUVEG|RESTAUR|PORTAIL|PAIEMENT|DEMANDE|STUDIO|EXAMEN|ANNULE|ECHEC|ERREUR)/i;
const BK_KEY = (e) => "gs_last_backup:" + e.ecole.id;
async function sauvegardeComplete(e) {
  const cy = e.cycles.filter((c) => c.acces); let n = 0;
  for (const c of cy) { const all = {}; for (const k of DATA_COLLS) { try { all[k] = (await API.dataGet(c.cycle, k)).payload; } catch (_) { /* module non autorisé */ } }
    telecharger(`sauvegarde-${CYC_LIB[c.cycle]}-${aujourdhui()}.json`, JSON.stringify({ app: "GestSchool Pro", cycle: c.cycle, date: new Date().toISOString(), ecole: e.ecole.nom_ecole, data: all })); n++; await new Promise((r) => setTimeout(r, 400)); }
  try { localStorage.setItem(BK_KEY(e), String(Date.now())); } catch (_) { /* navigation privée */ }
  return n;
}
addRoute("app", /^\/app\/securite$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.journal; if (e.profil.role !== "DIRECTEUR" && !(P && P.read)) return go("/app");
  let J = []; try { J = await API.journal(); } catch (_) { /* droit insuffisant */ }
  const il = Date.now() - 30 * 864e5, S = J.filter((a) => SEC_RE.test(a.action || "") && new Date(a.created_at || a.at || 0).getTime() > il), last = +(localStorage.getItem(BK_KEY(e)) || 0), jours = last ? Math.floor((Date.now() - last) / 864e5) : null;
  const par = {}; S.forEach((a) => { par[a.action] = (par[a.action] || 0) + 1; });
  ACT["sc-bk"] = async () => { const n = await sauvegardeComplete(e); toast(`${n} fichier(s) de sauvegarde téléchargé(s)`, "ok"); route(); };
  shellEcole(e, "journal", "Sécurité et sauvegardes", `<div class="grid2" style="gap:14px;align-items:start">
    <div class="card"><h3 style="margin-top:0">${ic("shield")} Sauvegarde</h3><p>${jours === null ? "<b>Aucune sauvegarde téléchargée depuis cet appareil.</b>" : jours > 7 ? `<b style="color:#b3261e">Dernière sauvegarde il y a ${jours} jours.</b>` : `Dernière sauvegarde : il y a ${jours} jour(s).`}</p><p class="mut sm">Vos données sont déjà conservées sur des serveurs sécurisés. Un fichier de sauvegarde hors ligne garde une copie à vous, restaurable depuis « Sauvegardes et corbeille ». Recommandation : une fois par semaine.</p><button class="btn" data-act="sc-bk">${ic("download")} Sauvegarder tous mes cycles</button></div>
    <div class="card"><h3 style="margin-top:0">${ic("lock")} Bonnes pratiques</h3><ul class="sm" style="margin:0 0 0 18px;padding:0"><li>Un compte par personne ; ne partagez jamais un mot de passe.</li><li>Désactivez immédiatement le compte d'une personne qui quitte l'école (Équipe).</li><li>Limitez les droits d'écriture au strict nécessaire (Rôles et permissions).</li><li>Fermez toujours la session sur un ordinateur partagé.</li><li>Lorsque la double authentification par code est proposée pour votre école, activez-la pour la direction et la comptabilité.</li></ul></div></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Événements sensibles (30 derniers jours) <span class="pill essai">${S.length}</span></h3>${Object.keys(par).length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${Object.entries(par).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<span class="pill actif">${esc(k)} : ${v}</span>`).join("")}</div>` : ""}
    <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Action</th><th>Par</th><th>Détail</th></tr></thead><tbody>${S.slice(0, 80).map((a) => `<tr><td class="nw">${new Date(a.created_at || a.at).toLocaleString("fr-FR")}</td><td>${esc(a.action)}</td><td>${esc(a.acteur_nom || "")}</td><td class="sm">${esc(a.entite || "")}</td></tr>`).join("") || '<tr><td colspan="4" class="empty">Aucun événement sensible.</td></tr>'}</tbody></table></div><p class="mut sm" style="margin-bottom:0">Le journal complet est dans « Piste d'audit ».</p></div>`);
});
SPECIAL_LINK.securite = "/app/securite";
/* Rappel hebdomadaire de sauvegarde pour la direction (une seule fois par session) */
{ let vu = false; const sh = shellEcole; shellEcole = function (e, id, title, html) { sh(e, id, title, html); if (!vu && e.profil && e.profil.role === "DIRECTEUR" && e.acces_modules && !e.super_admin) { vu = true; const last = +(localStorage.getItem(BK_KEY(e)) || 0); if (!last || Date.now() - last > 7 * 864e5) setTimeout(() => toast("Pensez à sauvegarder vos données : Paramètres › Sécurité et sauvegardes.", "ok"), 3500); } }; }
