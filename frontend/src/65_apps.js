/* ======================================================================
   APP SWITCHER (façon Odoo) : page d'accueil en tuiles + sous-modules par application
   ====================================================================== */
const SOON = {};
const LOT_LIB = { 6: "Lot 6" };
const estBientot = (code) => !!SOON[code] && !COLL[code] && !SPECIAL_LINK[code];

/* Installation PWA (Android / ordinateur) ; sur iOS : indication manuelle */
let PWA_EVT = null;
window.addEventListener("beforeinstallprompt", (ev) => { ev.preventDefault(); PWA_EVT = ev; const b = $("#pwaBtn"); if (b) b.hidden = false; });
window.addEventListener("appinstalled", () => { PWA_EVT = null; const b = $("#pwaBtn"); if (b) b.hidden = true; toast("Application installée", "ok"); });
const estIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.navigator.standalone;
ACT["pwa-install"] = async () => {
  if (PWA_EVT) { PWA_EVT.prompt(); try { await PWA_EVT.userChoice; } catch (er) { /* ignoré */ } PWA_EVT = null; return; }
  modal({ title: "Installer l'application", body: estIOS() ? `<p>Sur iPhone / iPad : touchez <b>Partager</b> puis <b>Sur l'écran d'accueil</b>.</p>` : `<p>Utilisez le menu de votre navigateur : <b>Installer l'application</b> (ou <b>Ajouter à l'écran d'accueil</b>).</p><p class="mut sm">L'installation nécessite d'ouvrir le site en HTTPS.</p>`, actions: [{ label: "Compris", primary: true }] });
};

function homeShell(e, inner) {
  app().innerHTML = `<div class="home"><header class="hbar"><a class="logo" href="#/app"><i>${CONFIG.BRAND.court}</i>${esc(CONFIG.BRAND.nom)}</a><span class="sp"></span>
    <button class="btn ghost sm" id="pwaBtn" data-act="pwa-install" ${PWA_EVT || estIOS() ? "" : "hidden"}>${ic("download")} Installer</button>
    <div class="hme"><b>${esc(e.profil.nom_complet)}</b><span>${esc(ROLE_LIB[e.profil.role] || "")} · ${esc(e.ecole.nom_ecole)}</span></div>
    ${themeBtnHTML()}${bellHTML()}<a href="#" class="ib" data-act="verrou-menu" aria-label="Verrouiller l'écran" title="Verrouiller l'écran">${ic("lock")}</a><a href="#" class="ib out" data-act="logout" aria-label="Se déconnecter" title="Se déconnecter">${ic("logout")}</a></header>
    <div id="bands">${bandsEcole(e)}</div><main class="hmain">${inner}</main></div>`;
  initBell();
}

addRoute("app", /^\/app$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement");
  ST.app = null; const P = ST.perms || {}, peutPayer = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role);
  const tiles = APPS.map((a) => ({ a, mods: MODULES.filter((x) => x.app === a.id && P[x.code] && P[x.code].read) }))
    .filter((t) => (t.mods.length || (t.a.id === "PARAMETRES" && peutPayer)) && (t.a.id !== "PETITE" || e.cycles.some((c) => c.cycle === "PETITE_ENFANCE" && (c.est_actif || c.acces))));
  const prenom = (e.profil.nom_complet || "").split(" ")[0];
  const cyc = e.cycles.filter((c) => c.acces).map((c) => CYC_LIB[c.cycle]).join(" · ");
  homeShell(e, `<div class="hello hello-bar"><div><h1>Bonjour ${esc(prenom)}</h1><p>Choisissez une application pour commencer.</p></div>${P.classes && P.classes.create ? `<button class="btn line" data-act="ig-open" title="Importer en une fois un classeur Excel : classes, matières, enseignants, personnel, élèves et notes">${ic("upload")} <span class="hb-t">Importer les informations de l'école</span></button>` : ""}</div>
    <div class="gsearch"><span class="gsi">${ic("search", 18)}</span><input id="gs" type="search" autocomplete="off" placeholder="Rechercher un élève, un enseignant, un membre du personnel, une classe, un matricule…"><div id="gres" class="gres" hidden></div></div>
    <div class="apps">${tiles.map(({ a, mods }) => `<a class="tile" href="#/app/a/${a.id}" title="${esc(a.desc)}"><span class="ti">${ic(a.ic, 30)}</span><h3>${esc(a.lib)}</h3></a>`).join("")}</div>
    ${tiles.length ? "" : `<div class="card empty">Votre rôle n'a accès à aucune application. Contactez le directeur de l'école.</div>`}
    <p class="hfoot">${esc(e.ecole.nom_ecole)} — cycles actifs : ${esc(cyc || "aucun")}</p>`);
  rechercheGlobale(e); exempleCarte(e);
});

/* ---------- Recherche globale de l'accueil (Lot 7) : élèves, enseignants, personnel, classes, matières, stages ---------- */
const GS_COLLS = [["eleves", "Élève", (x) => [x.matricule, x.classe, x.tel || x.telephone_parent].filter(Boolean).join(" · ")], ["enseignants", "Enseignant", (x) => [x.matiere, x.tel].filter(Boolean).join(" · ")], ["personnel", "Personnel", (x) => [x.fonction, x.tel].filter(Boolean).join(" · ")], ["classes", "Classe", (x) => [x.niveau, x.filiere, x.diplome].filter(Boolean).join(" · ")], ["matieres", "Matière", (x) => [x.type, x.niveau].filter(Boolean).join(" · ")]];
function rechercheGlobale(e) {
  const inp = $("#gs"), box = $("#gres"); if (!inp) return; const P = ST.perms || {}, cache = {};
  const cycles = e.cycles.filter((c) => c.acces).map((c) => c.cycle), nomDe = (x) => x.nom || x.libelle || "—";
  const charger = async (cy, coll) => { const k = cy + "|" + coll; if (!cache[k]) cache[k] = API.dataGet(cy, coll).then((r) => (r.payload || []).filter((x) => !x._del && !x.kind)).catch(() => []); return cache[k]; };
  let tk = 0;
  const chercher = async () => {
    const q = inp.value.trim().toLowerCase(), my = ++tk; if (q.length < 2) { box.hidden = true; box.innerHTML = ""; return; }
    const res = [];
    await Promise.all(cycles.flatMap((cy) => GS_COLLS.filter(([c]) => P[c] && P[c].read).map(async ([c, lib, sub]) => { (await charger(cy, c)).forEach((x) => { if (JSON.stringify(Object.values(x).filter((v) => typeof v === "string" || typeof v === "number")).toLowerCase().includes(q)) res.push({ cy, c, lib, x, sub: sub(x) }); }); })));
    if (my !== tk) return;
    res.sort((a, b) => nomDe(a.x).toLowerCase().indexOf(q) - nomDe(b.x).toLowerCase().indexOf(q) || nomDe(a.x).localeCompare(nomDe(b.x)));
    box.hidden = false;
    box.innerHTML = res.length ? res.slice(0, 40).map((r, i) => `<a class="gr" href="#" data-act="gs-go" data-i="${i}"><span class="pill">${r.lib}</span><b>${esc(nomDe(r.x))}</b><small>${esc(r.sub)}</small><em>${esc(CYC_LIB[r.cy] || r.cy)}</em></a>`).join("") + (res.length > 40 ? `<div class="gr mut">… ${res.length - 40} autres résultats : précisez votre recherche.</div>` : "") : `<div class="gr mut">Aucun résultat pour « ${esc(inp.value)} ».</div>`;
    box.__res = res;
  };
  inp.addEventListener("input", () => { clearTimeout(window.__gst); window.__gst = setTimeout(chercher, 200); });
  inp.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { const a = $(".gr[data-i]", box); a && a.click(); } if (ev.key === "Escape") { inp.value = ""; box.hidden = true; } });
  ACT["gs-go"] = (el, ev) => { ev && ev.preventDefault && ev.preventDefault(); const r = box.__res[Number(el.dataset.i)]; if (!r) return; const md = MODULES.find((m) => m.code === r.c); CY_SEL = r.cy; ST.cq = nomDe(r.x); go(`/app/a/${md.app}/${r.c}`); };
}

addRoute("app", /^\/app\/a\/([A-Z]+)(?:\/([a-z_]+))?$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement");
  const app = m[1], P = ST.perms || {}, A = APPS.find((x) => x.id === app); if (!A) return go("/app");
  if (app === "PETITE" && !e.cycles.some((c) => c.cycle === "PETITE_ENFANCE" && (c.est_actif || c.acces))) { toast("Le cycle Petite enfance n'est pas activé pour cette école.", "bad"); return go("/app"); }
  const mods = MODULES.filter((x) => x.app === app && P[x.code] && P[x.code].read);
  const peutPayer = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role);
  if (!mods.length) { if (app === "PARAMETRES" && peutPayer) return go("/app/abonnement"); toast("Aucun module accessible dans cette application", "bad"); return go("/app"); }
  const M = m[2] ? mods.find((x) => x.code === m[2]) : null;
  if (!M) return go(modLink(mods[0]));
  if (SPECIAL_LINK[M.code]) return go(SPECIAL_LINK[M.code]);
  if (COLL[M.code]) return renderCollModule(e, M);
  const [lot, txt] = SOON[M.code] || [6, "Ce module sera disponible prochainement."];
  shellEcole(e, M.code, M.lib, `<div class="card soon"><span class="pill essai">Bientôt disponible</span><div class="big">${ic(MOD_IC[M.code] || "list", 40)}</div><h3>${esc(M.lib)}</h3><p class="mut">${esc(txt)}</p><p class="sm mut">Module en cours d'intégration (${LOT_LIB[lot] || "prochain lot"} du plan d'exécution).</p></div>`);
});

/* ---------- Module « collection » générique (démonstration cycle_data) avec permissions fines ---------- */
let CY_SEL = null, CURC = null;
const IMPORT_SPEC = {};
/* Charge d'autres collections du même cycle (listes de choix) ; refus de droits = liste vide ; éléments en corbeille exclus */
async function chargerCtx(cy, noms) {
  const o = {};
  if (noms.length > 1 && API.dataGetMulti) { try { const M = await API.dataGetMulti(cy, noms); noms.forEach((n) => { o[n] = M[n] ? M[n].payload.filter((x) => !x._del) : []; }); return o; } catch (_) { /* repli : lectures unitaires ci-dessous */ } }
  await Promise.all(noms.map(async (n) => { try { o[n] = (await API.dataGet(cy, n)).payload.filter((x) => !x._del); } catch (_) { o[n] = []; } })); return o; }
async function renderCollModule(e, M) {
  const coll = M.code, cfg0 = COLL[coll], P = ST.perms[coll], mx = e.ecole.echelle_note_max, ps = e.ecole.echelle_note_passage;
  let CTX = {};
  const cfg = { ...cfg0, cols: cfg0.cols.map(([k, l, o]) => [k, coll === "notes" && k === "note" ? `Note /${fmt(mx)}` : l, o]), f: (cy) => cfg0.f(cy, CTX).map((f) => (coll === "notes" && f.name === "note" ? { ...f, label: `Note /${fmt(mx)}`, max: mx, step: "any" } : coll === "finances" && f.name === "montant" ? { ...f, label: `Montant (${curOf(e).symbole})` } : f)) };
  const cycles = e.cycles.filter((c) => c.est_actif || c.acces);
  if (!cycles.length) return shellEcole(e, coll, M.lib, `<div class="card empty">Aucun cycle actif.</div>`);
  if (!cycles.find((c) => c.cycle === CY_SEL)) CY_SEL = cycles[0].cycle;
  const cy = CY_SEL, c = cycles.find((x) => x.cycle === cy);
  const cyTabs = cycles.length > 1 ? `<div class="tabs">${cycles.map((x) => `<button class="tab ${x.cycle === cy ? "on" : ""}" data-act="cy-sel" data-k="${x.cycle}">${CYC_LIB[x.cycle]}</button>`).join("")}</div>` : "";
  if (!c.acces) return shellEcole(e, coll, M.lib, `${cyTabs}<div class="card lockbox"><div class="big">${ic("lock")}</div><h3>Cycle ${CYC_LIB[cy]} verrouillé</h3><p class="mut">L'abonnement de ce cycle a expiré. Les autres cycles restent accessibles.</p><a class="btn" href="#/app/abonnement">Renouveler ce cycle</a></div>`);
  let st; try { const [s0, c0] = await Promise.all([API.dataGet(cy, coll), chargerCtx(cy, cfg0.needs || [])]); st = s0; CTX = c0; } catch (er) { return shellEcole(e, coll, M.lib, `${cyTabs}<div class="card empty">${esc(errMsg(er))}</div>`); }
  let items = st.payload, version = st.version; const q = ST.cq || "";
  const visibles = items.filter((x) => !x._del && (!cfg0.filtre || cfg0.filtre(x)));
  const rows = visibles.filter((it) => !q || JSON.stringify(it).toLowerCase().includes(q.toLowerCase()));
  const visCols = () => cfg.cols.filter((c) => !c[2] || visibles.some((it) => it[c[0]]));   // colonnes facultatives (ex. PRO) : affichées si renseignées
  const cell = (it, k) => k === "photo" ? (it.photo ? `<img src="${esc(it.photo)}" alt="" style="width:34px;height:34px;border-radius:50%;object-fit:cover">` : `<span class="mut">—</span>`) : cfg.money === k ? money(it[k], e) : coll === "notes" && k === "note" ? `<span class="${Number(it[k]) < ps ? "note-bad" : ""}">${esc(it[k] ?? "—")}</span>` : esc(it[k] ?? "—"), anyAct = P.update || P.delete || (P.print && coll === "finances");
  const lim = ST.cfg.tarifs.find((t) => t.cycles.length === 1 && t.cycles[0] === cy);
  const content = `${cyTabs}<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;align-items:center"><div class="f" style="margin:0;flex:1;min-width:200px"><input id="cq" placeholder="Rechercher…" value="${esc(q)}"></div>
      ${cfg0.toolbar && P.create ? cfg0.toolbar(e, cy, CTX) : ""}${IMPORT_SPEC[coll] && P.create ? `<button class="btn line" data-act="im-open">${ic("upload")} Importer (Excel / CSV)</button>` : ""}${coll === "personnel" ? `<a class="btn line" href="#/app/paie">${ic("coin")} Paie</a>` : ""}${coll === "finances" ? `<a class="btn line" href="#/app/frais">${ic("coin")} Frais par échéance</a>` : ""}${coll === "examens" ? `<a class="btn line" href="#/app/centres">${ic("school")} Centres et répartition</a>${e.cycles.some((c) => c.cycle === "PRO" && (c.est_actif || c.acces)) ? ` <a class="btn line" href="#/app/stages">${ic("briefcase")} Stages en entreprise</a>` : ""}` : ""}${P.print ? `<button class="btn ghost" data-act="cy-print">${ic("print")} Imprimer</button>` : ""}
      ${P.create ? `<button class="btn" data-act="cy-add">${ic("plus")} Ajouter</button>` : !P.update && !P.delete ? `<span class="pill essai">Lecture seule pour votre rôle</span>` : ""}</div>
    ${coll === "eleves" && lim && lim.max_eleves ? `<p class="mut sm">Quota du cycle : <b>${visibles.length} / ${lim.max_eleves}</b> élèves.</p>` : ""}
    <div class="tw"><table class="t"><thead><tr>${visCols().map(([, l]) => `<th>${l}</th>`).join("")}${anyAct ? "<th></th>" : ""}</tr></thead><tbody>${rows.map((it) => `<tr>${visCols().map(([k]) => `<td>${cell(it, k)}</td>`).join("")}${anyAct ? `<td class="acts">${P.print && coll === "finances" && it.type === "recu" ? `<button class="ib" data-act="cy-recu" data-id="${it.id}" aria-label="Imprimer le reçu" title="Imprimer le reçu">${ic("file")}</button>` : ""}${coll === "eleves" && P.update ? `<button class="ib" data-act="el-photo" data-id="${it.id}" aria-label="Photo" title="Photo de l'élève">${ic("users")}</button>` : ""}${P.update ? `<button class="ib" data-act="cy-edit" data-id="${it.id}" aria-label="Modifier">${ic("edit")}</button>` : ""}${P.delete ? `<button class="ib" data-act="cy-del" data-id="${it.id}" aria-label="Supprimer">${ic("trash")}</button>` : ""}</td>` : ""}</tr>`).join("") || `<tr><td colspan="9" class="empty">Aucune donnée</td></tr>`}</tbody></table></div>
    ${cfg0.aide ? `<p class="mut sm" style="margin-top:14px">${cfg0.aide}</p>` : ""}`;
  shellEcole(e, coll, M.lib, content);
  if (!visibles.length && !q) guideVide(coll, P, !!IMPORT_SPEC[coll]);
  const persist = async (next) => {
    try { const avant = items; version = await API.dataSave(cy, coll, next, version); items = next; toast("Enregistré", "ok"); if (cfg0.apres) { try { await cfg0.apres(avant, next, e, cy); } catch (_) { /* notification facultative */ } } await route(); }
    catch (er) {
      if (er.code === "CONFLIT_VERSION") { toast(errMsg(er), "bad"); return route(); }
      if (er.code === "APPROBATION_REQUISE" && coll === "finances") {      // règle des quatre yeux : demander l'accord d'une autre personne
        const cible = (next.find((n) => String(n.statut || "").toUpperCase() === "ANNULE" && !String((items.find((o) => o.id === n.id) || {}).statut || "").toUpperCase().includes("ANNULE")) || {}).id;
        return formModal({ title: "Accord requis", submit: "Demander l'approbation", intro: esc(errMsg(er)) + "<br>Indiquez le motif : une personne habilitée devra valider avant que vous puissiez annuler le reçu.", fields: [{ name: "motif", label: "Motif", type: "textarea", required: true }],
          onSubmit: async (v) => { await API.ctlDemander("ANNULATION_RECU", cy, cible, v.motif); toast("Demande envoyée aux responsables du contrôle interne", "ok"); } });
      }
      toast(errMsg(er), "bad");
    }
  };
  $("#cq").addEventListener("input", (ev) => { ST.cq = ev.target.value; clearTimeout(window.__cqt); window.__cqt = setTimeout(async () => { const pos = ev.target.selectionStart; await route(); const n = $("#cq"); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); });
  ACT["cy-sel"] = (el) => { CY_SEL = el.dataset.k; ST.cq = ""; route(); };
  ACT["cy-print"] = () => { const html = cfg0.printBody ? cfg0.printBody(rows, e, CTX) : `<table class="t"><thead><tr>${visCols().map(([, l]) => `<th>${l}</th>`).join("")}</tr></thead><tbody>${rows.map((it) => `<tr>${visCols().map(([k]) => `<td>${cell(it, k)}</td>`).join("")}</tr>`).join("")}</tbody></table>${coll === "notes" ? `<p class="sm">Barème : notes sur ${fmt(mx)} — moyenne de passage : ${fmt(ps)}.</p>` : ""}`; API.journaliserImpression(coll, `${M.lib} — ${CYC_LIB[cy]}`, cy).catch(() => {}); printSchool(e, `${esc(M.lib)} — ${esc(CYC_LIB[cy])}`, html, coll); };
  ACT["cy-recu"] = (el) => { const it = items.find((x) => x.id === el.dataset.id); if (!it) return; API.journaliserImpression(coll, `Reçu n° ${it.numero}`, cy).catch(() => {}); printRecu(e, it); };
  const verif = (v, id) => { const m = cfg0.validate && cfg0.validate(v, visibles.filter((x) => x.id !== id), CTX, e); if (m) throw Object.assign(new Error(m), { code: "VALIDATION" }); };
  CURC = { e, cy, coll, get items() { return items; }, get visibles() { return visibles; }, persist, CTX };
  ACT["cy-add"] = () => formModal({ title: "Ajouter — " + cfg.lib, fields: cfg.f(cy), submit: "Ajouter", onSubmit: async (v) => { verif(v, null); await persist([...items, { id: uid(), ...(cfg0.finaliser ? cfg0.finaliser(v, visibles) : v) }]); } });
  ACT["cy-edit"] = (el) => { const it = items.find((x) => x.id === el.dataset.id); formModal({ title: "Modifier — " + cfg.lib, fields: cfg.f(cy), values: it, onSubmit: async (v) => { verif(v, it.id); await persist(items.map((x) => (x.id === it.id ? { ...x, ...v } : x))); } }); };
  ACT["cy-del"] = (el) => confirmBox(coll === "finances" ? "Supprimer cet élément ?" : "Mettre cet élément à la corbeille ? Il pourra être restauré depuis le module Sauvegardes et corbeille.", () => persist(coll === "finances" ? items.filter((x) => x.id !== el.dataset.id) : items.map((x) => (x.id === el.dataset.id ? { ...x, _del: { t: new Date().toISOString(), par: e.profil.nom_complet } } : x))), { danger: true, yes: coll === "finances" ? "Supprimer" : "Mettre à la corbeille" });
}

/* Service worker (PWA) : uniquement en HTTP(S) */
if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
