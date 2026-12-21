/* ======================================================================
   LOT 3 — Contrôle interne (anomalies, approbations, périodes, règles), piste d'audit, cloche de notifications temps réel
   ====================================================================== */
const dtt = (x) => (x ? new Date(x).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "—");

/* ---------- Cloche ---------- */
const BELL = { items: [], max: null, off: null, timer: null };
const bellHTML = () => `<span class="bellw"><button type="button" class="bell" data-act="bell" aria-label="Notifications" title="Notifications">${ic("bell", 22)}<span class="bcnt" id="bcnt" hidden></span></button><div class="bpanel" id="bpanel" hidden></div></span>`;
function paintBell() {
  const z = $("#bpanel"); if (!z) return;
  z.innerHTML = `<header><b>Notifications</b><button type="button" data-act="bell-all">Tout marquer comme lu</button></header>` + (BELL.items.length
    ? BELL.items.map((n) => `<button type="button" class="bit ${n.niveau} ${n.lu_le ? "" : "nl"}" data-act="bell-open" data-id="${n.id}"><b>${esc(n.titre)}</b>${n.message ? `<span>${esc(n.message)}</span>` : ""}<small>${dtt(n.created_at)}</small></button>`).join("")
    : `<div class="bempty">Aucune notification pour le moment.</div>`);
}
async function refreshBell(silencieux) {
  const c = $("#bcnt"); if (!c) return;
  try {
    const r = await API.notifs(); BELL.items = r.items; c.textContent = r.non_lues > 99 ? "99+" : r.non_lues; c.hidden = !r.non_lues;
    const mx = r.items.reduce((m, n) => Math.max(m, n.id), 0);
    if (BELL.max !== null && !silencieux) r.items.filter((n) => n.id > BELL.max && !n.lu_le).slice(0, 3).forEach((n) => toast("🔔 " + n.titre, n.niveau === "CRITIQUE" ? "bad" : ""));
    BELL.max = Math.max(BELL.max || 0, mx);
    const p = $("#bpanel"); if (p && !p.hidden) paintBell();
  } catch (er) { /* hors connexion : la cloche reste muette */ }
}
function initBell() {
  if (BELL.off) { BELL.off(); BELL.off = null; } clearInterval(BELL.timer);
  if (!$("#bcnt")) return;
  BELL.off = API.notifsAbonner(() => refreshBell()); BELL.timer = setInterval(() => refreshBell(), 120000); refreshBell(true);
}
ACT.bell = () => { const p = $("#bpanel"); if (!p) return; p.hidden = !p.hidden; if (!p.hidden) paintBell(); };
ACT["bell-all"] = async () => { await API.notifsLues(null); await refreshBell(true); };
ACT["bell-open"] = async (el) => { const n = BELL.items.find((x) => String(x.id) === el.dataset.id); if (!n) return; if (!n.lu_le) await API.notifsLues([n.id]); const p = $("#bpanel"); if (p) p.hidden = true; await refreshBell(true); if (n.lien) go(n.lien.replace(/^#/, "")); };
document.addEventListener("click", (ev) => { const p = $("#bpanel"); if (p && !p.hidden && !ev.target.closest(".bellw")) p.hidden = true; });

/* ---------- Libellés ---------- */
const ANO_TYPES = { NOTE_MODIFIEE_APRES_VERROUILLAGE: "Note modifiée après verrouillage", RECU_ANNULE: "Reçu annulé", RECU_MODIFIE: "Reçu modifié", RECU_SUPPRIME: "Reçu supprimé", SUPPRESSION_MASSIVE: "Suppression massive", ECART_CAISSE: "Écart de caisse", RUPTURE_SEQUENCE: "Rupture de numérotation" };
const ANO_STAT = { NOUVELLE: "Nouvelle", EN_REVUE: "En revue", JUSTIFIEE: "Justifiée", CONFIRMEE: "Confirmée" };
const APP_STAT = { EN_ATTENTE: "En attente", APPROUVEE: "Approuvée", REFUSEE: "Refusée", EXECUTEE: "Exécutée", EXPIREE: "Expirée" };
const APP_TYPES = { ANNULATION_RECU: "Annulation de reçu", DEVERROUILLAGE: "Déverrouillage de période", SUPPRESSION_ELEVE: "Suppression d'élève", REMISE_FRAIS: "Remise sur frais", AUTRE: "Autre" };
const REGLES = { NOTE_VERROUILLEE: ["Notes d'une période verrouillée", "Détecte ou interdit toute modification de note après verrouillage de la période.", false], RECU_ANNULE: ["Annulation de reçu", "Un reçu annulé déclenche une alerte ; en mode « Approbation », une autre personne doit valider avant.", false],
  RECU_MODIFIE: ["Modification de reçu", "Signale la modification du montant ou du numéro d'un reçu.", false], RECU_SUPPRIME: ["Suppression de reçu", "Signale (ou interdit) la suppression d'un reçu.", false],
  SUPPRESSION_MASSIVE: ["Suppression massive", "Alerte si un nombre d'éléments égal ou supérieur au seuil est supprimé d'un coup.", true], ECART_CAISSE: ["Écart de caisse", "Alerte si l'écart entre caisse théorique et comptée dépasse le seuil (analyse).", true],
  RUPTURE_SEQUENCE: ["Rupture de numérotation", "Repère les numéros de reçus manquants (analyse).", false] };
const MODES = [["DETECTER", "Détecter et alerter"], ["APPROBATION", "Exiger une approbation"], ["BLOQUER", "Bloquer"]];
const dansBloc = (o) => (o == null ? "—" : esc(typeof o === "string" ? o : JSON.stringify(o, null, 1)));
const detailHTML = (a) => { const d = a.details || {}; return `<p>${esc(d.resume || "")}</p><div class="diff"><div><b>Avant</b><pre class="av">${dansBloc(d.avant ?? d.recu ?? "—")}</pre></div><div><b>Après</b><pre class="ap">${dansBloc(d.apres ?? "—")}</pre></div></div>`; };
const peutCtl = (a) => !!(ST.perms.controle_interne && ST.perms.controle_interne[a]);

/* ---------- Page Contrôle interne ---------- */
addRoute("app", /^\/app\/controle$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); if (!peutCtl("read")) return go("/app");
  const [ano, app, ver, reg] = await Promise.all([API.ctlAnomalies(), API.ctlApprobations(), API.ctlVerrous(), API.ctlRegles()]);
  const tab = ST.ctab || "synthese", maj = peutCtl("update"), moi = e.profil.id;
  const aTraiter = ano.filter((a) => ["NOUVELLE", "EN_REVUE"].includes(a.statut)), attente = app.filter((a) => a.statut === "EN_ATTENTE");
  const tabs = [["synthese", "Synthèse"], ["anomalies", "Anomalies", aTraiter.length], ["approbations", "Approbations", attente.length], ["periodes", "Périodes"], ["regles", "Règles"]];
  const cyOpts = e.cycles.map((c) => [c.cycle, CYC_LIB[c.cycle]]);
  const lib = (t) => ANO_TYPES[t] || t;
  let corps = "";
  if (tab === "synthese") corps = `<div class="kpis"><div class="kpi ${aTraiter.length ? "alt" : ""}"><b>${aTraiter.length}</b><span>anomalie(s) à traiter</span></div><div class="kpi"><b>${aTraiter.filter((a) => a.gravite === "ELEVEE").length}</b><span>de gravité élevée</span></div>
      <div class="kpi"><b>${attente.length}</b><span>approbation(s) en attente</span></div><div class="kpi"><b>${ver.length}</b><span>période(s) verrouillée(s)</span></div><div class="kpi"><b>${reg.filter((r) => r.actif).length}/${reg.length}</b><span>règles actives</span></div></div>
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">${maj ? `<button class="btn" data-act="ci-scan">${ic("search")} Lancer l'analyse</button>` : ""}<a class="btn line" href="#/app/journal">${ic("list")} Piste d'audit</a></div>
    <div class="card"><h3>Dernières anomalies</h3>${ano.length ? `<div class="tw"><table class="t"><thead><tr><th>Date</th><th>Type</th><th>Gravité</th><th>Résumé</th><th>Statut</th></tr></thead><tbody>${ano.slice(0, 6).map((a) => `<tr><td>${dtt(a.created_at)}</td><td>${esc(lib(a.type))}</td><td><span class="pill grv-${a.gravite}">${a.gravite}</span></td><td>${esc((a.details || {}).resume || "")}</td><td>${ANO_STAT[a.statut]}</td></tr>`).join("")}</tbody></table></div>` : `<p class="mut">Aucune anomalie détectée. Le contrôle interne surveille les reçus, les notes verrouillées, les suppressions massives, la numérotation et les écarts de caisse.</p>`}</div>`;
  if (tab === "anomalies") corps = `<div class="tw"><table class="t"><thead><tr><th>Date</th><th>Type</th><th>Gravité</th><th>Cycle</th><th>Provoquée par</th><th>Résumé</th><th>Statut</th><th></th></tr></thead><tbody>${ano.map((a) => { const ferme = ["JUSTIFIEE", "CONFIRMEE"].includes(a.statut), propre = a.auteur_id === moi;
      return `<tr><td>${dtt(a.created_at)}</td><td>${esc(lib(a.type))}</td><td><span class="pill grv-${a.gravite}">${a.gravite}</span></td><td>${a.cycle ? esc(CYC_LIB[a.cycle] || a.cycle) : "—"}</td><td>${esc(a.auteur_nom || "—")}${propre ? ' <span class="pill">vous</span>' : ""}</td><td>${esc((a.details || {}).resume || "")}${a.commentaire ? `<div class="mut sm">« ${esc(a.commentaire)} » — ${esc(a.traite_par_nom || "")}</div>` : ""}</td><td>${ANO_STAT[a.statut]}</td>
      <td class="acts"><button class="btn sm ghost" data-act="an-det" data-id="${a.id}">Détails</button>${maj && !ferme ? `${a.statut === "NOUVELLE" ? `<button class="btn sm line" data-act="an-rev" data-id="${a.id}">Prendre en revue</button>` : ""}<button class="btn sm line" data-act="an-jus" data-id="${a.id}" ${propre ? 'disabled title="Séparation des tâches : vous ne pouvez pas traiter une anomalie provoquée par vos propres actions"' : ""}>Justifier</button><button class="btn sm" data-act="an-con" data-id="${a.id}" ${propre ? "disabled" : ""}>Confirmer</button>` : ""}</td></tr>`; }).join("") || '<tr><td colspan="8" class="empty">Aucune anomalie.</td></tr>'}</tbody></table></div>`;
  if (tab === "approbations") corps = `<div style="margin-bottom:14px"><button class="btn" data-act="ap-new">${ic("plus")} Nouvelle demande</button></div><div class="tw"><table class="t"><thead><tr><th>Demande</th><th>Type</th><th>Motif</th><th>Demandeur</th><th>Statut</th><th></th></tr></thead><tbody>${app.map((a) => `<tr><td>${dtt(a.demande_le)}</td><td>${esc(APP_TYPES[a.type] || a.type)}${a.cible ? `<div class="mut sm">${esc(a.cible)}</div>` : ""}</td><td>${esc(a.motif)}</td><td>${esc(a.demande_nom || "—")}${a.demande_par === moi ? ' <span class="pill">vous</span>' : ""}</td>
      <td><span class="pill ${a.statut === "APPROUVEE" || a.statut === "EXECUTEE" ? "actif" : a.statut === "REFUSEE" ? "suspendu" : "essai"}">${APP_STAT[a.statut]}</span>${a.decide_nom ? `<div class="mut sm">${esc(a.decide_nom)}${a.commentaire ? " : « " + esc(a.commentaire) + " »" : ""}</div>` : ""}</td>
      <td class="acts">${a.statut === "EN_ATTENTE" && maj ? (a.demande_par === moi ? `<span class="mut sm">Doit être validée par une autre personne</span>` : `<button class="btn sm" data-act="ap-ok" data-id="${a.id}">Approuver</button><button class="btn sm ghost" data-act="ap-no" data-id="${a.id}">Refuser</button>`) : ""}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">Aucune demande.</td></tr>'}</tbody></table></div>
    <p class="mut sm" style="margin-top:12px">Règle des quatre yeux : la personne qui demande ne peut jamais approuver sa propre demande.</p>`;
  if (tab === "periodes") corps = `${maj ? `<div class="card" style="margin-bottom:16px"><h3>Verrouiller une période</h3><form id="vf" class="grid2" style="align-items:end"><div class="f"><label>Cycle</label><select name="cycle">${cyOpts.map(([c, l]) => `<option value="${c}">${esc(l)}</option>`).join("")}</select></div><div class="f"><label>Période</label><input name="periode" list="pl" value="T1" maxlength="30"><datalist id="pl"><option>T1</option><option>T2</option><option>T3</option></datalist></div><div><button class="btn" type="submit">${ic("lock")} Verrouiller</button></div></form>
      <p class="mut sm" style="margin-bottom:0">Une fois verrouillée, toute modification des notes de la période est signalée (ou bloquée, selon la règle). Le déverrouillage exige l'accord d'une autre personne.</p></div>` : ""}
    <div class="tw"><table class="t"><thead><tr><th>Cycle</th><th>Période</th><th>Verrouillée le</th><th>Par</th><th></th></tr></thead><tbody>${ver.map((v) => { const ap = app.find((a) => a.type === "DEVERROUILLAGE" && a.cible === v.cycle + ":" + v.periode && ["EN_ATTENTE", "APPROUVEE"].includes(a.statut));
      return `<tr><td>${esc(CYC_LIB[v.cycle] || v.cycle)}</td><td><b>${esc(v.periode)}</b></td><td>${dtt(v.verrouille_le)}</td><td>${esc(v.par_nom || "—")}</td><td class="acts">${!maj ? "" : ap && ap.statut === "APPROUVEE" ? `<button class="btn sm" data-act="pe-unlock" data-c="${v.cycle}" data-p="${esc(v.periode)}" data-id="${ap.id}">Déverrouiller</button>` : ap ? `<span class="pill essai">Déverrouillage en attente d'accord</span>` : `<button class="btn sm line" data-act="pe-req" data-c="${v.cycle}" data-p="${esc(v.periode)}">Demander le déverrouillage</button>`}</td></tr>`; }).join("") || '<tr><td colspan="5" class="empty">Aucune période verrouillée.</td></tr>'}</tbody></table></div>`;
  if (tab === "regles") corps = `<div class="tw"><table class="t"><thead><tr><th>Règle</th><th>Active</th><th>Mode</th><th>Seuil</th><th></th></tr></thead><tbody>${reg.map((r) => { const d = REGLES[r.code] || [r.code, "", false]; return `<tr><td><b>${esc(d[0])}</b><div class="mut sm">${esc(d[1])}</div></td><td><input type="checkbox" id="ra_${r.code}" ${r.actif ? "checked" : ""} ${maj ? "" : "disabled"}></td>
      <td><select id="rm_${r.code}" ${maj ? "" : "disabled"}>${MODES.map(([k, l]) => `<option value="${k}" ${k === r.mode ? "selected" : ""}>${l}</option>`).join("")}</select></td><td>${d[2] ? `<input id="rs_${r.code}" type="number" min="0" style="width:90px" value="${r.seuil ?? 0}" ${maj ? "" : "disabled"}>` : "—"}</td><td>${maj ? `<button class="btn sm line" data-act="rg-save" data-c="${r.code}">Enregistrer</button>` : ""}</td></tr>`; }).join("")}</tbody></table></div>
    <p class="mut sm" style="margin-top:12px">« Détecter » enregistre une anomalie et prévient les responsables. « Approbation » et « Bloquer » empêchent l'action tant que les conditions ne sont pas remplies.</p>`;
  shellEcole(e, "controle_interne", "Contrôle interne", `<div class="tabs">${tabs.map(([k, l, n]) => `<button class="tab ${k === tab ? "on" : ""}" data-act="ci-tab" data-k="${k}">${l}${n ? `<span class="n">${n}</span>` : ""}</button>`).join("")}</div>${corps}`);

  ACT["ci-tab"] = (el) => { ST.ctab = el.dataset.k; route(); };
  ACT["ci-scan"] = async () => { const r = await safe(API.ctlAnalyser()); if (r) { toast(r.nouvelles ? `${r.nouvelles} nouvelle(s) anomalie(s) détectée(s)` : "Analyse terminée : rien de nouveau", "ok"); route(); } };
  const comm = (titre, fn, ok) => formModal({ title: titre, submit: ok, fields: [{ name: "c", label: "Commentaire (5 caractères minimum)", type: "textarea", required: true }], onSubmit: async (v) => { await fn(v.c); await route(); } });
  ACT["an-det"] = (el) => { const a = ano.find((x) => String(x.id) === el.dataset.id); modal({ title: lib(a.type), body: detailHTML(a), wide: true, actions: [{ label: "Fermer" }] }); };
  ACT["an-rev"] = async (el) => { await safe(API.ctlTraiter(Number(el.dataset.id) || el.dataset.id, "EN_REVUE", null), "Anomalie prise en revue"); route(); };
  const idAno = (el) => (ano.find((x) => String(x.id) === el.dataset.id) || {}).id;
  ACT["an-jus"] = (el) => comm("Justifier l'anomalie", (c) => API.ctlTraiter(idAno(el), "JUSTIFIEE", c).then(() => toast("Anomalie justifiée", "ok")), "Justifier");
  ACT["an-con"] = (el) => comm("Confirmer l'anomalie", (c) => API.ctlTraiter(idAno(el), "CONFIRMEE", c).then(() => toast("Anomalie confirmée", "ok")), "Confirmer");
  ACT["ap-new"] = () => formModal({ title: "Nouvelle demande d'approbation", submit: "Envoyer", fields: [{ name: "type", label: "Type", type: "select", options: Object.entries(APP_TYPES).filter(([k]) => k !== "DEVERROUILLAGE") }, { name: "cycle", label: "Cycle", type: "select", options: [["", "—"], ...cyOpts] }, { name: "cible", label: "Objet concerné (n° de reçu, élève…)" }, { name: "motif", label: "Motif", type: "textarea", required: true }],
    onSubmit: async (v) => { await API.ctlDemander(v.type, v.cycle || null, v.cible || null, v.motif); toast("Demande envoyée", "ok"); await route(); } });
  ACT["ap-ok"] = (el) => comm("Approuver la demande", (c) => API.ctlDecider(el.dataset.id, true, c).then(() => toast("Demande approuvée", "ok")), "Approuver");
  ACT["ap-no"] = (el) => comm("Refuser la demande", (c) => API.ctlDecider(el.dataset.id, false, c).then(() => toast("Demande refusée", "ok")), "Refuser");
  const vf = $("#vf"); if (vf) vf.addEventListener("submit", async (ev) => { ev.preventDefault(); await safe(API.ctlVerrouiller(vf.cycle.value, vf.periode.value.trim()), "Période verrouillée"); route(); });
  ACT["pe-req"] = (el) => formModal({ title: "Demander le déverrouillage", submit: "Envoyer la demande", fields: [{ name: "motif", label: "Motif", type: "textarea", required: true }], onSubmit: async (v) => { await API.ctlDemander("DEVERROUILLAGE", el.dataset.c, el.dataset.c + ":" + el.dataset.p, v.motif); toast("Demande envoyée : une autre personne doit l'approuver", "ok"); await route(); } });
  ACT["pe-unlock"] = async (el) => { await safe(API.ctlDeverrouiller(el.dataset.c, el.dataset.p, el.dataset.id), "Période déverrouillée"); route(); };
  ACT["rg-save"] = async (el) => { const c = el.dataset.c, s = $("#rs_" + c); await safe(API.ctlMajRegle(c, $("#ra_" + c).checked, $("#rm_" + c).value, s ? s.value : null), "Règle enregistrée"); route(); };
});

/* ---------- Piste d'audit (valeurs avant / après) ---------- */
addRoute("app", /^\/app\/journal$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); if (!(ST.perms.journal && ST.perms.journal.read)) return go("/app");
  const L = await API.journal(), q = (ST.jq || "").toLowerCase();
  const rows = L.filter((a) => !q || JSON.stringify([a.action, a.entite, a.acteur_nom, a.details]).toLowerCase().includes(q));
  const hum = (s) => String(s || "").toLowerCase().replace(/_/g, " ");
  shellEcole(e, "journal", "Piste d'audit", `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px"><div class="f" style="margin:0;flex:1;min-width:200px"><input id="jq" placeholder="Rechercher (utilisateur, action, module)…" value="${esc(ST.jq || "")}"></div><button class="btn ghost" data-act="jr-csv">${ic("download")} Exporter (CSV)</button></div>
    <div class="tw"><table class="t"><thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Module</th><th>Détail</th><th></th></tr></thead><tbody>${rows.map((a) => `<tr><td>${dtt(a.created_at)}</td><td>${esc(a.acteur_nom)}</td><td>${esc(hum(a.action))}</td><td>${esc(a.entite || "—")}</td><td class="mut sm">${esc(a.details ? Object.entries(a.details).filter(([, v]) => typeof v !== "object").map(([k, v]) => k + " : " + v).join(" · ") : "")}</td>
      <td>${a.avant || a.apres ? `<button class="btn sm ghost" data-act="jr-det" data-id="${a.id}">Avant / après</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">Aucune ligne.</td></tr>'}</tbody></table></div><p class="mut sm" style="margin-top:12px">Journal en lecture seule : aucune ligne ne peut être modifiée ni supprimée. ${rows.length} ligne(s).</p>`);
  const jq = $("#jq"); jq.addEventListener("input", (ev) => { ST.jq = ev.target.value; clearTimeout(window.__jqt); window.__jqt = setTimeout(async () => { await route(); const n = $("#jq"); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 300); });
  ACT["jr-det"] = (el) => { const a = L.find((x) => String(x.id) === el.dataset.id); modal({ title: hum(a.action), body: `<p class="mut sm">${dtt(a.created_at)} · ${esc(a.acteur_nom)}</p><div class="diff"><div><b>Avant</b><pre class="av">${dansBloc(a.avant)}</pre></div><div><b>Après</b><pre class="ap">${dansBloc(a.apres)}</pre></div></div>`, wide: true, actions: [{ label: "Fermer" }] }); };
  ACT["jr-csv"] = () => { const c = (v) => '"' + String(v ?? "").replace(/"/g, '""') + '"'; const t = "\ufeff" + ["Date;Utilisateur;Action;Module;Détail"].concat(rows.map((a) => [dtt(a.created_at), a.acteur_nom, a.action, a.entite || "", JSON.stringify(a.details || {})].map(c).join(";"))).join("\n"); const u = URL.createObjectURL(new Blob([t], { type: "text/csv;charset=utf-8" })); const l = document.createElement("a"); l.href = u; l.download = "piste_audit.csv"; l.click(); URL.revokeObjectURL(u); };
});
