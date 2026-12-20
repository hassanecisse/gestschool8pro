/* ======================================================================
   LOT 10 — Cycle « Petite enfance » : Crèche et Jardin d'enfants (deux espaces dans un même cycle)
   Application « Petite enfance » : espaces, fiche santé et allergies, personnes autorisées,
   arrivées et départs, journal du jour (visible des parents), carnet d'évolution (observation par
   compétences, sans moyenne), garderie et frais mensuels.
   Tout est additif : aucune donnée ni module existant n'est modifié.
   ====================================================================== */
const PE = "PETITE_ENFANCE", SEC = ["Crèche", "Jardin d'enfants"];
const SEC_SUB = { "Crèche": "Bébés, trotteurs et marcheurs (3 mois à 3 ans)", "Jardin d'enfants": "Petite, moyenne et grande sections (3 à 6 ans)" };
const NIV_PE = ["Section des bébés (3 à 12 mois)", "Trotteurs (1 à 2 ans)", "Marcheurs (2 à 3 ans)", "Petite section (3 à 4 ans)", "Moyenne section (4 à 5 ans)", "Grande section (5 à 6 ans)"];
const DOMAINES_PE = ["Langage et communication", "Motricité globale", "Motricité fine", "Éveil sensoriel et découverte du monde", "Développement affectif et social", "Autonomie et vie quotidienne", "Expression artistique et créativité", "Pré-lecture et pré-écriture", "Pré-mathématiques"];
const NIV_OBS = ["Acquis", "En cours d'acquisition", "À encourager"];
const LIENS_PE = ["Père", "Mère", "Tuteur / tutrice", "Grand-parent", "Oncle / tante", "Frère ou sœur majeur", "Chauffeur / transport", "Autre personne de confiance"];
let PES = { sec: "", date: aujourdhui(), q: "", mois: aujourdhui().slice(0, 7) };
const peCycle = (e) => e.cycles.find((c) => c.cycle === PE && (c.est_actif || c.acces));
const peOui = (v) => String(v || "").trim() !== "" && !/^(aucun|aucune|non|rien|néant|neant|ras|r\.a\.s)/i.test(String(v).trim());
const heureNow = () => { const d = new Date(); return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0"); };
const pillPE = (txt, cls) => `<span class="pill ${cls || ""}">${esc(txt)}</span>`;

/* ----- Classes et élèves : champs propres à la petite enfance ----- */
COLL.classes.cols = [...COLL.classes.cols.map((c) => (c[0] === "serie" ? ["serie", "Série", 1] : c)), ["section", "Espace", 1]];
COLL.classes.f = ((old) => (cy, c) => (cy === PE ? [{ name: "nom", label: "Nom du groupe ou de la classe", required: true }, { name: "section", label: "Espace", type: "select", options: SEC.map((x) => [x, x]), required: true }, { name: "niveau", label: "Tranche d'âge", suggest: NIV_PE, required: true }] : old(cy, c)))(COLL.classes.f);
COLL.eleves.cols = [...COLL.eleves.cols, ["section", "Espace", 1]];
{ const v0 = COLL.eleves.validate; COLL.eleves.validate = (v, autres, c, e) => { const k = (c.classes || []).find((x) => nm(x.nom) === nm(v.classe)); if (k && k.section) v.section = k.section; return v0 ? v0(v, autres, c, e) : null; }; }
const secDe = (D, el) => { const k = (D.classes || []).find((x) => nm(x.nom) === nm(el.classe)); return (k && k.section) || el.section || ""; };
SPECIAL_LINK.pe_espace = "/app/pe/pe_espace"; ["pe_sante", "pe_autorises", "pe_presence", "pe_journal", "pe_observations", "pe_garderie"].forEach((k) => { SPECIAL_LINK[k] = "/app/pe/" + k; });
Object.assign(MOD_IC, { pe_espace: "sun", pe_sante: "heart", pe_autorises: "shield", pe_presence: "check", pe_journal: "book", pe_observations: "chart", pe_garderie: "clock" });

/* ----- Modèle de page : espaces Crèche / Jardin, recherche, liste, formulaire, impression ----- */
function pePage(code, lib, cfg) {
  addRoute("app", new RegExp(`^/app/pe/${code}$`), async (m, e) => {
    if (!e.acces_modules) return go("/app/abonnement");
    const P = ST.perms[code]; if (!(P && P.read)) return go("/app");
    const c = peCycle(e); if (!c) { toast("Le cycle Petite enfance n'est pas activé pour cette école.", "bad"); return go("/app"); }
    CY_SEL = PE; const cy = PE;
    if (!c.acces) return shellEcole(e, code, lib, `<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[PE]} verrouillé</h3><p class="mut">L'abonnement de ce cycle a expiré. Les autres cycles restent accessibles.</p><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
    let st, D; try { st = code === "pe_espace" ? { payload: [], version: 0 } : await API.dataGet(cy, code); D = await chargerCtx(cy, ["eleves", "classes", ...(cfg.needs || [])]); } catch (er) { return shellEcole(e, code, lib, `<div class="card empty">${esc(errMsg(er))}</div>`); }
    let items = st.payload; const version = st.version;
    const enfants = D.eleves.filter((x) => !x._del), parSec = (s) => enfants.filter((x) => !s || secDe(D, x) === s), secDeNom = (n) => { const x = enfants.find((y) => nm(y.nom) === nm(n)); return x ? secDe(D, x) : ""; };
    const pool = parSec(PES.sec), poolNoms = pool.map((x) => x.nom).sort((a, b) => a.localeCompare(b, "fr"));
    const vis = items.filter((x) => !x._del && (!PES.sec || secDeNom(x.eleve) === PES.sec) && (!cfg.dateField || !PES.date || x[cfg.dateField] === PES.date) && (!PES.q || JSON.stringify(x).toLowerCase().includes(PES.q.toLowerCase())));
    const tabs = `<div class="tabs">${["", ...SEC].map((s) => `<button class="tab ${PES.sec === s ? "on" : ""}" data-act="pe-sec" data-k="${esc(s)}">${esc(s || "Tous les enfants")} <span class="mut">(${parSec(s).length})</span></button>`).join("")}</div>`;
    const ctx = { e, cy, D, items, version, vis, pool, poolNoms, enfants, parSec, secDeNom, P, save: async (next, msg) => { try { await API.dataSave(cy, code, next, version); toast(msg || "Enregistré", "ok"); } catch (er) { toast(errMsg(er), "bad"); } route(); } };
    ACT["pe-sec"] = (el) => { PES.sec = el.dataset.k; route(); };
    ACT["pe-q"] = (el) => { PES[el.dataset.k] = el.value; route(); };
    const champs = (it) => cfg.fields(ctx, it || {});
    ACT["pe-add"] = (el) => { const it = el && el.dataset.id ? items.find((x) => x.id === el.dataset.id) : null; if (!it && !poolNoms.length) return toast("Inscrivez d'abord un enfant dans le module Élèves (cycle Petite enfance).", "bad");
      formModal({ title: (it ? "Modifier — " : "Ajouter — ") + lib, submit: it ? "Enregistrer" : "Ajouter", values: it || (cfg.defaults ? cfg.defaults(ctx) : {}), fields: champs(it), wide: !!cfg.wide,
        onSubmit: async (v) => { if (cfg.validate) { const msg = cfg.validate(v, items.filter((x) => !x._del && (!it || x.id !== it.id)), ctx); if (msg) throw new Error(msg); } const nv = cfg.finaliser ? cfg.finaliser(v, ctx) : v; await API.dataSave(cy, code, it ? items.map((x) => (x.id === it.id ? { ...x, ...nv } : x)) : [...items, { id: uid(), ...nv }], version); toast("Enregistré", "ok"); route(); } }); };
    ACT["pe-del"] = (el) => confirmBox("Mettre cet élément à la corbeille ? Il pourra être restauré depuis le module Sauvegardes et corbeille.", () => ctx.save(items.map((x) => (x.id === el.dataset.id ? { ...x, _del: { t: new Date().toISOString(), par: e.profil.nom_complet } } : x)), "Mis à la corbeille"), { danger: true, yes: "Mettre à la corbeille" });
    ACT["pe-print"] = () => { API.journaliserImpression(code, `${lib} — ${PES.sec || "Crèche et Jardin"}`, cy).catch(() => {}); printSchool(e, `${esc(lib)} — ${esc(PES.sec || "Crèche et Jardin d'enfants")}${cfg.dateField && PES.date ? " — " + esc(dt(PES.date)) : ""}`, cfg.printBody ? cfg.printBody(ctx) : `<table class="t"><thead><tr>${cfg.cols.map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${vis.map((it) => `<tr>${cfg.cols.map(([k, , fn]) => `<td>${fn ? fn(it, ctx, true) : esc(it[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`, code); };
    if (cfg.acts) cfg.acts(ctx);
    const anyAct = P.update || P.delete || cfg.rowActs;
    const extra = cfg.top ? cfg.top(ctx) : "";
    if (cfg.vue) return shellEcole(e, code, lib, `${tabs}<div style="margin-top:12px">${extra}</div>`);
    shellEcole(e, code, lib, `${tabs}${PES.sec ? `<p class="mut sm" style="margin:-4px 0 12px">${esc(SEC_SUB[PES.sec])}</p>` : ""}${extra}
      <div style="display:flex;gap:10px;flex-wrap:wrap;margin:12px 0 14px;align-items:end"><div class="f" style="margin:0;flex:1;min-width:200px"><label>Recherche</label><input data-act="pe-q" data-chg data-k="q" value="${esc(PES.q)}" placeholder="Enfant, mot-clé…"></div>
        ${cfg.dateField ? `<div class="f" style="margin:0"><label>${esc(cfg.dateLabel || "Date")}</label><input type="date" data-act="pe-q" data-chg data-k="date" value="${esc(PES.date)}"></div>` : ""}
        ${P.print ? `<button class="btn ghost" data-act="pe-print">${ic("print")} Imprimer</button>` : ""}${cfg.toolbar ? cfg.toolbar(ctx) : ""}${P.create && !cfg.noAdd ? `<button class="btn" data-act="pe-add">${ic("plus")} ${esc(cfg.addLabel || "Ajouter")}</button>` : ""}</div>
      <div class="tw"><table class="t"><thead><tr>${cfg.cols.map(([, l]) => `<th>${l}</th>`).join("")}${anyAct ? "<th></th>" : ""}</tr></thead><tbody>${vis.map((it) => `<tr>${cfg.cols.map(([k, , fn]) => `<td>${fn ? fn(it, ctx) : esc(it[k] ?? "—")}</td>`).join("")}${anyAct ? `<td class="acts">${cfg.rowActs ? cfg.rowActs(it, ctx) : ""}${P.update ? `<button class="ib" data-act="pe-add" data-id="${it.id}" aria-label="Modifier">${ic("edit")}</button>` : ""}${P.delete ? `<button class="ib" data-act="pe-del" data-id="${it.id}" aria-label="Supprimer">${ic("trash")}</button>` : ""}</td>` : ""}</tr>`).join("") || `<tr><td colspan="${cfg.cols.length + 1}" class="empty">${esc(cfg.vide || "Aucune donnée")}</td></tr>`}</tbody></table></div>
      ${cfg.aide ? `<p class="mut sm" style="margin-top:14px">${cfg.aide}</p>` : ""}`);
  });
}
const champEnfant = (ctx, it, lbl) => ({ name: "eleve", label: lbl || "Enfant", type: "select", required: true, options: [...new Set([...(it && it.eleve ? [it.eleve] : []), ...ctx.poolNoms])].map((n) => [n, n]) });
const colEnfant = ["eleve", "Enfant", (it, ctx) => `<b>${esc(it.eleve)}</b>${ctx.secDeNom(it.eleve) ? `<br><small class="mut">${esc(ctx.secDeNom(it.eleve))}</small>` : ""}`];
const autorisesDe = (D, nom) => (D.pe_autorises || []).filter((x) => !x._del && nm(x.eleve) === nm(nom) && x.actif !== "non");

/* ===================== 1) Fiche santé et allergies ===================== */
pePage("pe_sante", "Fiche santé et allergies", {
  needs: [], wide: true, vide: "Aucune fiche santé enregistrée",
  fields: (ctx, it) => [champEnfant(ctx, it), { name: "groupe", label: "Groupe sanguin", type: "select", options: [["", "Inconnu"], ...["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((x) => [x, x])] },
    { name: "allergies", label: "Allergies connues (écrire « Aucune » si aucune)", placeholder: "Arachide, lait, piqûres…", required: true }, { name: "conduite", label: "Conduite à tenir en cas de réaction", type: "textarea" },
    { name: "maladies", label: "Maladies chroniques ou antécédents" }, { name: "medicaments", label: "Traitement en cours" }, { name: "vaccins", label: "Vaccinations", type: "select", options: [["À jour", "À jour"], ["Incomplètes", "Incomplètes"], ["Inconnu", "Non vérifiées"]] }, { name: "regime", label: "Régime alimentaire particulier" },
    { name: "medecin", label: "Médecin ou centre de santé habituel" }, { name: "tel_medecin", label: "Téléphone du médecin", type: "tel" }, { name: "urgence", label: "Personne à prévenir en urgence", required: true }, { name: "tel_urgence", label: "Téléphone d'urgence", type: "tel", required: true }, { name: "remarques", label: "Remarques", type: "textarea" }],
  validate: (v, autres) => (autres.some((x) => nm(x.eleve) === nm(v.eleve)) ? "Une fiche santé existe déjà pour cet enfant : modifiez-la plutôt que d'en créer une seconde." : null),
  cols: [colEnfant, ["allergies", "Allergies", (it) => (peOui(it.allergies) ? pillPE("⚠ " + it.allergies, "suspendu") : `<span class="mut">${esc(it.allergies || "Aucune")}</span>`)], ["maladies", "Maladies / traitement", (it) => esc([it.maladies, it.medicaments].filter(Boolean).join(" · ") || "—")], ["vaccins", "Vaccins", (it) => pillPE(it.vaccins || "—", it.vaccins === "À jour" ? "actif" : "essai")], ["urgence", "À prévenir", (it) => `${esc(it.urgence || "—")}<br><small class="mut">${esc(it.tel_urgence || "")}</small>`]],
  top: (ctx) => { const al = ctx.vis.filter((x) => peOui(x.allergies) || peOui(x.medicaments) || peOui(x.maladies)), sans = ctx.pool.filter((x) => !ctx.items.some((f) => !f._del && nm(f.eleve) === nm(x.nom)));
    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:10px">${kpi("Fiches renseignées", `${ctx.pool.length - sans.length} / ${ctx.pool.length}`)}${kpi("Enfants à surveiller", String(al.length), "allergie, traitement ou maladie")}</div>
      ${al.length ? `<div class="card" style="margin-top:12px;border-left:4px solid var(--bad)"><b>Alertes santé</b><div style="margin-top:6px">${al.map((x) => `<div class="sm"><b>${esc(x.eleve)}</b> — ${esc([peOui(x.allergies) ? "Allergie : " + x.allergies : "", peOui(x.maladies) ? x.maladies : "", peOui(x.medicaments) ? "Traitement : " + x.medicaments : ""].filter(Boolean).join(" · "))}</div>`).join("")}</div></div>` : ""}
      ${sans.length ? `<p class="mut sm" style="margin:10px 0 0">Sans fiche santé : ${esc(sans.map((x) => x.nom).join(", "))}.</p>` : ""}`; },
  rowActs: (it, ctx) => (ctx.P.print ? `<button class="ib" data-act="pe-fiche" data-id="${it.id}" title="Imprimer la fiche médicale" aria-label="Imprimer la fiche médicale">${ic("file")}</button>` : ""),
  acts: (ctx) => { ACT["pe-fiche"] = (el) => { const s = ctx.items.find((x) => x.id === el.dataset.id), el2 = ctx.enfants.find((x) => nm(x.nom) === nm(s.eleve)) || {}; API.journaliserImpression("pe_sante", "Fiche médicale " + s.eleve, PE).catch(() => {});
    const L = (a, b) => `<tr><th style="width:32%">${a}</th><td>${esc(b || "—")}</td></tr>`;
    printSchool(ctx.e, "Fiche médicale et d'urgence", `<section class="bul"><table class="t"><tbody>${L("Enfant", s.eleve)}${L("Espace", secDe(ctx.D, el2))}${L("Date de naissance", el2.naissance)}${L("Groupe sanguin", s.groupe)}${L("Allergies", s.allergies)}${L("Conduite à tenir", s.conduite)}${L("Maladies / antécédents", s.maladies)}${L("Traitement en cours", s.medicaments)}${L("Vaccinations", s.vaccins)}${L("Régime alimentaire", s.regime)}${L("Médecin habituel", [s.medecin, s.tel_medecin].filter(Boolean).join(" — "))}${L("Personne à prévenir", [s.urgence, s.tel_urgence].filter(Boolean).join(" — "))}${L("Remarques", s.remarques)}</tbody></table><p class="sm mut" style="margin-top:18px">Document confidentiel — réservé au personnel encadrant l'enfant.</p></section>`, "pe_sante"); }; },
  printBody: (ctx) => `<table class="t"><thead><tr><th>Enfant</th><th>Espace</th><th>Allergies</th><th>Traitement / maladie</th><th>À prévenir</th></tr></thead><tbody>${ctx.vis.map((s) => `<tr><td>${esc(s.eleve)}</td><td>${esc(ctx.secDeNom(s.eleve))}</td><td>${esc(s.allergies || "")}</td><td>${esc([s.maladies, s.medicaments].filter(Boolean).join(" · "))}</td><td>${esc(s.urgence || "")} ${esc(s.tel_urgence || "")}</td></tr>`).join("")}</tbody></table><p class="sm mut">Document confidentiel — réservé au personnel.</p>`,
  aide: "Ces informations sont sensibles : elles ne sont visibles que des rôles autorisés dans « Rôles et permissions » et ne figurent jamais sur le portail des parents."
});

/* ===================== 2) Personnes autorisées à récupérer l'enfant ===================== */
pePage("pe_autorises", "Personnes autorisées", {
  vide: "Aucune personne autorisée enregistrée",
  fields: (ctx, it) => [champEnfant(ctx, it), { name: "nom", label: "Nom complet de la personne", required: true }, { name: "lien", label: "Lien avec l'enfant", type: "select", options: LIENS_PE.map((x) => [x, x]) }, { name: "tel", label: "Téléphone", type: "tel", required: true }, { name: "piece", label: "Pièce d'identité (type et numéro)", required: true }, { name: "actif", label: "Autorisation", type: "select", options: [["oui", "Active"], ["non", "Suspendue"]] }],
  defaults: () => ({ actif: "oui", lien: "Père" }),
  cols: [colEnfant, ["nom", "Personne autorisée", (it) => `<b>${esc(it.nom)}</b>`], ["lien", "Lien"], ["tel", "Téléphone"], ["piece", "Pièce d'identité"], ["actif", "Statut", (it) => pillPE(it.actif === "non" ? "Suspendue" : "Active", it.actif === "non" ? "suspendu" : "actif")]],
  top: (ctx) => { const sans = ctx.pool.filter((x) => !autorisesDe({ pe_autorises: ctx.items }, x.nom).length); return sans.length ? `<div class="card" style="border-left:4px solid var(--warn,#C9A227)"><b>${sans.length} enfant(s) sans personne autorisée</b><div class="sm mut">${esc(sans.map((x) => x.nom).join(", "))} — le départ ne pourra pas être enregistré normalement.</div></div>` : ""; },
  aide: "Au départ de l'enfant, le registre « Arrivées et départs » ne propose que les personnes actives de cette liste. Toute autre personne doit être signalée et justifiée.",
  printBody: (ctx) => `<table class="t"><thead><tr><th>Enfant</th><th>Personne autorisée</th><th>Lien</th><th>Téléphone</th><th>Pièce</th></tr></thead><tbody>${ctx.vis.filter((x) => x.actif !== "non").map((x) => `<tr><td>${esc(x.eleve)}</td><td>${esc(x.nom)}</td><td>${esc(x.lien)}</td><td>${esc(x.tel)}</td><td>${esc(x.piece)}</td></tr>`).join("")}</tbody></table>`
});

/* ===================== 3) Arrivées et départs (registre du jour) ===================== */
pePage("pe_presence", "Arrivées et départs", {
  needs: ["pe_autorises", "pe_sante"], dateField: "date", dateLabel: "Journée", noAdd: false, addLabel: "Saisie manuelle", vide: "Aucun enfant enregistré ce jour-là",
  defaults: () => ({ date: PES.date || aujourdhui(), arrivee: heureNow() }),
  fields: (ctx, it) => [champEnfant(ctx, it), { name: "date", label: "Date", type: "date", required: true }, { name: "arrivee", label: "Heure d'arrivée", type: "time" }, { name: "amene", label: "Amené par" }, { name: "depart", label: "Heure de départ", type: "time" }, { name: "recupere", label: "Récupéré par" }, { name: "note", label: "Observation", type: "textarea" }],
  cols: [colEnfant, ["arrivee", "Arrivée", (it) => esc(it.arrivee || "—")], ["amene", "Amené par"], ["depart", "Départ", (it) => (it.depart ? esc(it.depart) : pillPE("Présent", "actif"))], ["recupere", "Récupéré par", (it, ctx) => { const ok = !it.recupere || autorisesDe(ctx.D, it.eleve).some((a) => nm(a.nom) === nm(it.recupere)); return esc(it.recupere || "—") + (ok ? "" : ` ${pillPE("Non listée", "suspendu")}`); }], ["note", "Observation"]],
  top: (ctx) => { const j = ctx.items.filter((x) => !x._del && x.date === PES.date && (!PES.sec || ctx.secDeNom(x.eleve) === PES.sec)), presents = j.filter((x) => !x.depart), partis = j.filter((x) => x.depart), manquants = ctx.pool.filter((x) => !j.some((y) => nm(y.eleve) === nm(x.nom))), cetteJournee = PES.date === aujourdhui();
    const alertes = presents.concat(partis).filter((x) => { const s = (ctx.D.pe_sante || []).find((f) => !f._del && nm(f.eleve) === nm(x.eleve)); return s && peOui(s.allergies); });
    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px">${kpi("Présents maintenant", String(presents.length))}${kpi("Déjà repartis", String(partis.length))}${kpi("Pas encore arrivés", String(manquants.length))}</div>
      ${alertes.length ? `<div class="card" style="margin-top:12px;border-left:4px solid var(--bad)"><b>Allergies présentes aujourd'hui</b> <span class="sm">${alertes.map((x) => { const s = ctx.D.pe_sante.find((f) => !f._del && nm(f.eleve) === nm(x.eleve)); return `${esc(x.eleve)} (${esc(s.allergies)})`; }).join(" · ")}</span></div>` : ""}
      ${ctx.P.create && cetteJournee ? `<div class="card" style="margin-top:12px"><b>Enregistrer une arrivée</b><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${manquants.map((x) => `<button class="btn line sm" data-act="pe-arr" data-n="${esc(x.nom)}">${ic("plus")} ${esc(x.nom)}</button>`).join("") || '<span class="mut sm">Tous les enfants de cet espace sont arrivés.</span>'}</div></div>` : ""}
      ${ctx.P.update && cetteJournee && presents.length ? `<div class="card" style="margin-top:12px"><b>Enregistrer un départ</b><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${presents.map((x) => `<button class="btn line sm" data-act="pe-dep" data-id="${x.id}">${ic("logout")} ${esc(x.eleve)}</button>`).join("")}</div></div>` : ""}`; },
  acts: (ctx) => {
    ACT["pe-arr"] = (el) => { const n = el.dataset.n, aut = autorisesDe(ctx.D, n); formModal({ title: "Arrivée — " + n, submit: "Enregistrer l'arrivée", fields: [{ name: "arrivee", label: "Heure d'arrivée", type: "time", required: true }, { name: "amene", label: "Amené par", suggest: aut.map((a) => a.nom) }, { name: "note", label: "Observation (état de l'enfant, affaires remises…)", type: "textarea" }], values: { arrivee: heureNow() },
      onSubmit: async (v) => { await API.dataSave(PE, "pe_presence", [...ctx.items, { id: uid(), eleve: n, date: aujourdhui(), arrivee: v.arrivee, amene: v.amene || "", depart: "", recupere: "", note: v.note || "" }], ctx.version); toast("Arrivée enregistrée", "ok"); route(); } }); };
    ACT["pe-dep"] = (el) => { const it = ctx.items.find((x) => x.id === el.dataset.id), aut = autorisesDe(ctx.D, it.eleve);
      if (!aut.length) toast("Aucune personne autorisée n'est enregistrée pour cet enfant : le départ doit être justifié.", "bad");
      formModal({ title: "Départ — " + it.eleve, submit: "Enregistrer le départ", intro: aut.length ? "Seules les personnes autorisées sont proposées. Choisissez « Autre personne » uniquement avec l'accord de la direction ou des parents." : "<b>Aucune personne autorisée enregistrée.</b> Précisez qui récupère l'enfant et justifiez-le.",
        fields: [{ name: "depart", label: "Heure de départ", type: "time", required: true }, { name: "recupere", label: "Récupéré par", type: "select", options: [...aut.map((a) => [a.nom, `${a.nom} (${a.lien})`]), ["__autre", "Autre personne (exceptionnel)"]] }, { name: "autre", label: "Si autre personne : nom, pièce et justification" }], values: { depart: heureNow() },
        onSubmit: async (v) => { let rec = v.recupere; if (rec === "__autre" || !aut.length) { if (!v.autre) throw new Error("Indiquez le nom de la personne et la justification."); rec = v.autre; }
          await API.dataSave(PE, "pe_presence", ctx.items.map((x) => (x.id === it.id ? { ...x, depart: v.depart, recupere: rec, note: (x.note ? x.note + " · " : "") + (v.recupere === "__autre" ? "Remise à une personne non listée" : "") } : x)), ctx.version); toast("Départ enregistré", "ok"); route(); } }); };
  },
  aide: "Le départ n'est possible qu'au profit d'une personne autorisée ; toute remise à une personne non listée est signalée dans le registre. Les enfants à allergie sont rappelés en haut de page.",
  printBody: (ctx) => `<table class="t"><thead><tr><th>Enfant</th><th>Espace</th><th>Arrivée</th><th>Amené par</th><th>Départ</th><th>Récupéré par</th><th>Signature</th></tr></thead><tbody>${ctx.vis.map((x) => `<tr><td>${esc(x.eleve)}</td><td>${esc(ctx.secDeNom(x.eleve))}</td><td>${esc(x.arrivee || "")}</td><td>${esc(x.amene || "")}</td><td>${esc(x.depart || "")}</td><td>${esc(x.recupere || "")}</td><td style="width:90px"></td></tr>`).join("")}</tbody></table>`
});

/* ===================== 4) Journal du jour (visible des parents) ===================== */
const REPAS = ["Tout", "Bien", "Peu", "Rien"], HUMEURS = ["Joyeux", "Calme", "Fatigué", "Agité", "Triste"];
pePage("pe_journal", "Journal du jour", {
  needs: ["pe_presence"], dateField: "date", dateLabel: "Journée", addLabel: "Nouvelle fiche", vide: "Aucune fiche pour cette journée",
  defaults: () => ({ date: PES.date || aujourdhui(), repas: "Bien", humeur: "Joyeux", partage: "oui" }),
  fields: (ctx, it) => cfgJournalChamps(ctx, it),
  validate: (v, autres) => (autres.some((x) => nm(x.eleve) === nm(v.eleve) && x.date === v.date) ? "Une fiche existe déjà pour cet enfant ce jour-là : modifiez-la." : null),
  cols: [colEnfant, ["date", "Date", (it) => esc(dt(it.date))], ["repas", "Repas", (it) => pillPE(it.repas || "—", it.repas === "Rien" || it.repas === "Peu" ? "essai" : "actif")], ["sieste", "Sieste", (it) => (it.sieste !== "" && it.sieste != null ? it.sieste + " min" : "—")], ["humeur", "Humeur"], ["activites", "Activités / message", (it) => esc([it.activites, it.message ? "→ " + it.message : ""].filter(Boolean).join(" ")) ], ["partage", "Parents", (it) => (it.partage === "non" ? "Non" : "Oui")]],
  top: (ctx) => { const aujourd = PES.date === aujourdhui(), pres = (ctx.D.pe_presence || []).filter((x) => !x._del && x.date === PES.date && (!PES.sec || ctx.secDeNom(x.eleve) === PES.sec)), sans = pres.filter((x) => !ctx.items.some((j) => !j._del && j.date === PES.date && nm(j.eleve) === nm(x.eleve)));
    return ctx.P.create ? `<div class="card"><b>Enfants présents sans fiche${aujourd ? " aujourd'hui" : ""}</b><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${sans.map((x) => `<button class="btn line sm" data-act="pe-jr" data-n="${esc(x.eleve)}">${ic("plus")} ${esc(x.eleve)}</button>`).join("") || '<span class="mut sm">Toutes les fiches des enfants présents sont remplies (ou personne n\'est enregistré présent).</span>'}</div></div>` : ""; },
  acts: (ctx) => { ACT["pe-jprint"] = (el) => { const j = ctx.items.find((x) => x.id === el.dataset.id); API.journaliserImpression("pe_journal", "Fiche du jour " + j.eleve, PE).catch(() => {});
      printSchool(ctx.e, "Fiche de la journée", `<section class="bul"><table class="t"><tbody><tr><th style="width:30%">Enfant</th><td>${esc(j.eleve)}</td><th>Date</th><td>${esc(dt(j.date))}</td></tr><tr><th>Repas</th><td>${esc(j.repas || "—")}</td><th>Sieste</th><td>${j.sieste ? esc(j.sieste) + " min" : "—"}</td></tr><tr><th>Humeur</th><td>${esc(j.humeur || "—")}</td><th>Changes</th><td>${esc(j.changes ?? "—")}</td></tr><tr><th>Activités</th><td colspan="3" style="height:60px">${esc(j.activites || "")}</td></tr><tr><th>Message aux parents</th><td colspan="3" style="height:60px">${esc(j.message || "")}</td></tr></tbody></table></section>`, "pe_journal"); };
    ACT["pe-jr"] = (el) => { const n = el.dataset.n; formModal({ title: "Journal — " + n, submit: "Ajouter", wide: true, values: { eleve: n, date: PES.date, repas: "Bien", humeur: "Joyeux", partage: "oui" }, fields: cfgJournalChamps(ctx, { eleve: n }),
      onSubmit: async (v) => { await API.dataSave(PE, "pe_journal", [...ctx.items, { id: uid(), ...v }], ctx.version); toast("Fiche enregistrée", "ok"); route(); } }); }; },
  rowActs: (it, ctx) => (ctx.P.print ? `<button class="ib" data-act="pe-jprint" data-id="${it.id}" title="Imprimer la fiche de la journée" aria-label="Imprimer la fiche de la journée">${ic("file")}</button>` : ""),
  printBody: (ctx) => `<table class="t"><thead><tr><th>Enfant</th><th>Repas</th><th>Sieste</th><th>Humeur</th><th>Changes</th><th>Activités</th></tr></thead><tbody>${ctx.vis.map((x) => `<tr><td>${esc(x.eleve)}</td><td>${esc(x.repas || "")}</td><td>${x.sieste ? esc(x.sieste) + " min" : ""}</td><td>${esc(x.humeur || "")}</td><td>${esc(x.changes ?? "")}</td><td>${esc(x.activites || "")}</td></tr>`).join("")}</tbody></table>`,
  aide: "Les fiches marquées « visibles par les parents » apparaissent sur le Portail Parents (21 derniers jours). Seuls l'enfant concerné et son parent identifié les voient."
});
function cfgJournalChamps(ctx, it) { return [champEnfant(ctx, it), { name: "date", label: "Date", type: "date", required: true }, { name: "repas", label: "Repas", type: "select", options: REPAS.map((x) => [x, x]) }, { name: "sieste", label: "Sieste (minutes)", type: "number", min: 0, max: 480 }, { name: "humeur", label: "Humeur", type: "select", options: HUMEURS.map((x) => [x, x]) }, { name: "changes", label: "Changes / passages aux toilettes", type: "number", min: 0, max: 20 }, { name: "activites", label: "Activités de la journée", type: "textarea" }, { name: "message", label: "Message aux parents", type: "textarea" }, { name: "partage", label: "Visible par les parents sur le portail", type: "select", options: [["oui", "Oui"], ["non", "Non (usage interne)"]] }]; }

/* ===================== 5) Carnet d'évolution (observation par compétences) ===================== */
pePage("pe_observations", "Carnet d'évolution", {
  wide: false, vide: "Aucune observation enregistrée",
  defaults: () => ({ periode: (PERIODES[0] || ["T1"])[0], niveau: NIV_OBS[1] }),
  fields: (ctx, it) => [champEnfant(ctx, it), { name: "periode", label: "Période", type: "select", options: PERIODES.map(([k, l]) => [k, l]) }, { name: "domaine", label: "Domaine d'apprentissage", type: "select", options: DOMAINES_PE.map((x) => [x, x]) }, { name: "niveau", label: "Niveau observé", type: "select", options: NIV_OBS.map((x) => [x, x]) }, { name: "commentaire", label: "Observation de l'éducatrice", type: "textarea", required: true }],
  cols: [colEnfant, ["periode", "Période", (it) => esc((PERIODES.find((p) => p[0] === it.periode) || [0, it.periode])[1])], ["domaine", "Domaine"], ["niveau", "Niveau", (it) => pillPE(it.niveau, it.niveau === "Acquis" ? "actif" : it.niveau === "À encourager" ? "essai" : "")], ["commentaire", "Observation"]],
  rowActs: (it, ctx) => (ctx.P.print ? `<button class="ib" data-act="pe-carnet" data-n="${esc(it.eleve)}" title="Imprimer le carnet de cet enfant" aria-label="Imprimer le carnet de cet enfant">${ic("file")}</button>` : ""),
  acts: (ctx) => { ACT["pe-carnet"] = (el) => peCarnet(ctx, el.dataset.n); },
  aide: "Dans ce cycle, l'évaluation se fait par observation des compétences : il n'y a ni note ni moyenne. Le bouton « fichier » imprime le carnet complet d'un enfant, à remettre aux parents.",
  printBody: (ctx) => `<table class="t"><thead><tr><th>Enfant</th><th>Période</th><th>Domaine</th><th>Niveau</th><th>Observation</th></tr></thead><tbody>${ctx.vis.map((x) => `<tr><td>${esc(x.eleve)}</td><td>${esc(x.periode)}</td><td>${esc(x.domaine)}</td><td>${esc(x.niveau)}</td><td>${esc(x.commentaire || "")}</td></tr>`).join("")}</tbody></table>`
});
function peCarnet(ctx, nom) {
  const obs = ctx.items.filter((x) => !x._del && nm(x.eleve) === nm(nom)), el = ctx.enfants.find((x) => nm(x.nom) === nm(nom)) || {}, pers = [...new Set(obs.map((o) => o.periode))];
  API.journaliserImpression("pe_observations", "Carnet d'évolution " + nom, PE).catch(() => {});
  const teinte = (n) => (n === "Acquis" ? "●●●" : n === "À encourager" ? "●○○" : "●●○");
  printSchool(ctx.e, "Carnet d'évolution", `<section class="bul"><h3 style="text-align:center;margin-bottom:4px">CARNET D'ÉVOLUTION DE L'ENFANT</h3><table class="t"><tbody><tr><th>Enfant</th><td>${esc(nom)}</td><th>Espace</th><td>${esc(secDe(ctx.D, el) || "—")}</td></tr><tr><th>Groupe</th><td>${esc(el.classe || "—")}</td><th>Date de naissance</th><td>${esc(el.naissance ? dt(el.naissance) : "—")}</td></tr></tbody></table>
    ${pers.map((p) => `<h4 style="margin:16px 0 6px">${esc((PERIODES.find((x) => x[0] === p) || [0, p])[1])}</h4><table class="t"><thead><tr><th>Domaine</th><th class="c" style="width:90px">Niveau</th><th>Observation</th></tr></thead><tbody>${obs.filter((o) => o.periode === p).map((o) => `<tr><td>${esc(o.domaine)}</td><td class="c" title="${esc(o.niveau)}">${teinte(o.niveau)}<br><small>${esc(o.niveau)}</small></td><td>${esc(o.commentaire || "")}</td></tr>`).join("")}</tbody></table>`).join("") || "<p>Aucune observation enregistrée.</p>"}
    <p class="sm mut" style="margin-top:10px">●●● acquis · ●●○ en cours d'acquisition · ●○○ à encourager. Ce carnet décrit les progrès de l'enfant ; il ne comporte ni note ni classement.</p>
    <table class="t" style="margin-top:22px"><tbody><tr><td style="height:70px;width:50%">Observations des parents</td><td>Cachet et signature de la direction</td></tr></tbody></table></section>`, "pe_observations");
}

/* ===================== 6) Garderie et frais mensuels ===================== */
const nz2 = (v) => Number(v) || 0;
pePage("pe_garderie", "Garderie et frais mensuels", {
  vide: "Aucune heure de garderie enregistrée", addLabel: "Ajouter des heures",
  defaults: () => ({ date: aujourdhui(), heures: 1, tarif: 500, motif: "Garderie du soir" }),
  fields: (ctx, it) => [champEnfant(ctx, it), { name: "date", label: "Date", type: "date", required: true }, { name: "heures", label: "Heures supplémentaires", type: "number", min: 0.25, max: 12, step: "any", required: true }, { name: "tarif", label: `Tarif par heure (${curOf(ctx.e).symbole})`, type: "number", min: 0, required: true }, { name: "motif", label: "Motif" }],
  finaliser: (v) => ({ ...v, montant: Math.round(nz2(v.heures) * nz2(v.tarif)) }),
  cols: [colEnfant, ["date", "Date", (it) => esc(dt(it.date))], ["heures", "Heures"], ["tarif", "Tarif / h", (it, ctx) => money(it.tarif, ctx.e)], ["montant", "Montant", (it, ctx) => `<b>${money(it.montant, ctx.e)}</b>`], ["motif", "Motif"]],
  toolbar: (ctx) => `<div class="f" style="margin:0"><label>Mois du relevé</label><input type="month" data-act="pe-q" data-chg data-k="mois" value="${esc(PES.mois)}"></div><button class="btn line" data-act="pe-releve">${ic("file")} Relevé du mois</button><a class="btn line" href="#/app/frais">${ic("coin")} Frais mensuels (échéancier)</a>`,
  top: (ctx) => { const mois = ctx.items.filter((x) => !x._del && String(x.date).slice(0, 7) === PES.mois && (!PES.sec || ctx.secDeNom(x.eleve) === PES.sec)), tot = mois.reduce((a, x) => a + nz2(x.montant), 0), hrs = mois.reduce((a, x) => a + nz2(x.heures), 0);
    return `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:10px">${kpi("Garderie du mois", money(tot, ctx.e), esc(PES.mois))}${kpi("Heures facturables", String(hrs))}${kpi("Enfants concernés", String(new Set(mois.map((x) => nm(x.eleve))).size))}</div>`; },
  acts: (ctx) => { ACT["pe-releve"] = () => { const mois = ctx.items.filter((x) => !x._del && String(x.date).slice(0, 7) === PES.mois && (!PES.sec || ctx.secDeNom(x.eleve) === PES.sec)), par = {}; mois.forEach((x) => { (par[x.eleve] = par[x.eleve] || []).push(x); });
      API.journaliserImpression("pe_garderie", "Relevé garderie " + PES.mois, PE).catch(() => {});
      printSchool(ctx.e, `Relevé de garderie — ${esc(PES.mois)}`, `<table class="t"><thead><tr><th>Enfant</th><th>Espace</th><th class="r">Heures</th><th class="r">Montant à régler</th></tr></thead><tbody>${Object.entries(par).sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([n, l]) => `<tr><td>${esc(n)}</td><td>${esc(ctx.secDeNom(n))}</td><td class="r">${l.reduce((a, x) => a + nz2(x.heures), 0)}</td><td class="r">${money(l.reduce((a, x) => a + nz2(x.montant), 0), ctx.e)}</td></tr>`).join("") || '<tr><td colspan="4">Aucune heure ce mois-ci</td></tr>'}</tbody><tfoot><tr><th colspan="3">Total</th><th class="r">${money(mois.reduce((a, x) => a + nz2(x.montant), 0), ctx.e)}</th></tr></tfoot></table><p class="sm mut">La garderie s'ajoute aux frais mensuels de scolarité. Les paiements s'enregistrent dans « Frais et encaissements ».</p>`, "pe_garderie"); }; },
  aide: "Les frais mensuels de scolarité se paramètrent dans « Frais par échéance » : choisissez la classe, le montant annuel, le nombre de mensualités et un intervalle d'un mois. La garderie s'ajoute à part, sur le relevé du mois."
});

/* ===================== 7) Espaces Crèche et Jardin d'enfants (vue d'ensemble) ===================== */
pePage("pe_espace", "Espaces Crèche et Jardin d'enfants", {
  needs: ["pe_sante", "pe_presence", "pe_journal", "pe_autorises"], vue: true, cols: [], fields: () => [],
  top: (ctx) => { const auj = aujourdhui(), carte = (s) => { const E = ctx.parSec(s), noms = E.map((x) => nm(x.nom)), pres = (ctx.D.pe_presence || []).filter((x) => !x._del && x.date === auj && noms.includes(nm(x.eleve))), enCours = pres.filter((x) => !x.depart).length,
      jr = (ctx.D.pe_journal || []).filter((x) => !x._del && x.date === auj && noms.includes(nm(x.eleve))).length, al = (ctx.D.pe_sante || []).filter((x) => !x._del && noms.includes(nm(x.eleve)) && peOui(x.allergies)), classes = ctx.D.classes.filter((k) => !k._del && k.section === s);
      return `<div class="card" style="flex:1;min-width:300px;margin:0"><div style="display:flex;align-items:center;gap:10px"><span class="ti" style="width:44px;height:44px">${ic(s === SEC[0] ? "heart" : "sun", 26)}</span><div><h3 style="margin:0">${esc(s)}</h3><div class="mut sm">${esc(SEC_SUB[s])}</div></div></div>
        <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-top:12px">${kpi("Enfants inscrits", String(E.length))}${kpi("Présents maintenant", String(enCours), `${pres.length} arrivée(s) aujourd'hui`)}${kpi("Journaux remplis", `${jr} / ${pres.length}`)}${kpi("Allergies déclarées", String(al.length))}</div>
        <p class="sm" style="margin:12px 0 4px"><b>Groupes :</b> ${esc(classes.map((k) => `${k.nom} (${E.filter((x) => nm(x.classe) === nm(k.nom)).length})`).join(" · ") || "aucun groupe créé")}</p>
        ${al.length ? `<p class="sm" style="color:var(--bad);margin:4px 0 0">⚠ ${esc(al.map((x) => x.eleve.split(" ")[0] + " : " + x.allergies).join(" · "))}</p>` : ""}
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:12px"><button class="btn line sm" data-act="pe-go" data-s="${esc(s)}" data-p="pe_presence">${ic("check")} Arrivées et départs</button><button class="btn line sm" data-act="pe-go" data-s="${esc(s)}" data-p="pe_journal">${ic("book")} Journal du jour</button><button class="btn line sm" data-act="pe-go" data-s="${esc(s)}" data-p="pe_sante">${ic("heart")} Santé</button></div></div>`; };
    const sans = ctx.enfants.filter((x) => !secDe(ctx.D, x));
    return `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:stretch">${SEC.map(carte).join("")}</div>${sans.length ? `<p class="mut sm" style="margin-top:12px">${sans.length} enfant(s) ne sont rattachés à aucun espace : indiquez l'espace (Crèche ou Jardin d'enfants) dans leur groupe, module Classes.</p>` : ""}
      <p class="mut sm" style="margin-top:12px">Pour ajouter un enfant : module <a href="#/app/a/SCOLARITE/eleves">Élèves</a> (cycle Petite enfance). Créez d'abord les groupes dans <a href="#/app/a/SCOLARITE/classes">Classes</a> en choisissant l'espace Crèche ou Jardin d'enfants.</p>`; },
  acts: (ctx) => { ACT["pe-go"] = (el) => { PES.sec = el.dataset.s; go("/app/pe/" + el.dataset.p); }; },
  aide: ""
});

/* ===================== Autres pages : cycle PETITE ENFANCE sans notes ===================== */
{ const n0 = COLL.notes.aide; COLL.notes.aide = (n0 || "") + " Dans le cycle Petite enfance, l'évaluation se fait par compétences : voir « Carnet d'évolution » (application Petite enfance)."; }

/* ----- Portail parents : journal du jour et carnet (page publique) ----- */
function peBlocPortail(d) {
  const J = d.journal || [], O = d.observations || [];
  if (d.cycle !== PE) return "";
  const hum = { Joyeux: "😊", Calme: "🙂", Fatigué: "😴", Agité: "😣", Triste: "😢" };
  return `<div class="card" style="margin-top:14px"><h3 style="margin-top:0">Journal de ${esc(String(d.eleve.nom).split(" ").slice(-1)[0])}</h3>
    ${J.length ? J.slice(0, 7).map((j) => `<div style="padding:10px 0;border-top:1px solid var(--line)"><b>${esc(dt(j.date))}</b> <span class="mut sm">· repas : ${esc(j.repas || "—")}${j.sieste ? " · sieste " + esc(j.sieste) + " min" : ""} · humeur : ${esc(j.humeur || "—")} ${hum[j.humeur] || ""}${j.changes !== "" && j.changes != null ? " · changes : " + esc(j.changes) : ""}</span>${j.activites ? `<div class="sm">${esc(j.activites)}</div>` : ""}${j.message ? `<div class="sm" style="margin-top:4px;color:var(--gold-d,#8A5A1C)"><b>Message de l'équipe :</b> ${esc(j.message)}</div>` : ""}</div>`).join("") : `<p class="mut sm">Le journal de la journée apparaîtra ici dès que l'équipe l'aura rempli.</p>`}
    ${O.length ? `<h4 style="margin:16px 0 6px">Carnet d'évolution</h4>${O.map((o) => `<div class="sm" style="padding:6px 0;border-top:1px solid var(--line)"><b>${esc(o.domaine)}</b> — ${esc(o.niveau)}<br><span class="mut">${esc(o.commentaire || "")}</span></div>`).join("")}` : ""}</div>`;
}
