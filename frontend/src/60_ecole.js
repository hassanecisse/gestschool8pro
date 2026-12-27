/* ======================================================================
   PARTIE A (suite) — Espace école : tableau de bord, modules, équipe, abonnement, paramètres
   ====================================================================== */
/* ---- Navigation latérale CONTEXTUELLE : seuls les sous-modules de l'application ouverte s'affichent ---- */
const SPECIAL_LINK = { utilisateurs: "/app/equipe", roles: "/app/roles", controle_interne: "/app/controle", journal: "/app/journal", parametres: "/app/ecole", abonnement: "/app/abonnement", tableau: "/app/tableau", rapports: "/app/rapports", passage: "/app/passage", documents: "/app/documents", stages: "/app/stages", compta: "/app/compta", paie: "/app/paie", portail: "/app/portail" };
const modLink = (m) => SPECIAL_LINK[m.code] || `/app/a/${m.app}/${m.code}`;
const ID_TO_MOD = { equipe: "utilisateurs", ecole: "parametres", abo: "abonnement", roles: "roles" };
function navEcole(e, app) {
  const lock = !e.acces_modules, P = ST.perms || {}, A = APPS.find((x) => x.id === app);
  const peutPayer = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role);
  const items = MODULES.filter((m) => m.app === app && P[m.code] && P[m.code].read).map((m) => ({ id: m.code, label: m.lib, ic: MOD_IC[m.code] || "list", to: modLink(m), lock, soon: !!SOON[m.code] && !COLL[m.code] && !SPECIAL_LINK[m.code] }));
  if (app === "PARAMETRES" && peutPayer) items.push({ id: "abonnement", label: e.renouvellement_requis ? "Renouvellement" : "Mon abonnement", ic: "card", to: "/app/abonnement" });
  return [{ h: A ? A.lib : "Application" }, ...items];
}
const MOD_IC = { tableau: "chart", rapports: "file", inscriptions: "pen", passage: "upload", documents: "file", stages: "briefcase", remises: "coin", depenses: "card", stocks: "grid", compta: "list", contrats: "file", conges: "clock", pointage: "check", paie: "coin", cantine: "grid", transport: "grid", bibliotheque: "book", preinscriptions: "pen", portail: "users", eleves: "users", classes: "school", presences: "check", discipline: "alert", cartes: "card", communication: "mail", matieres: "book", edt: "clock", cahier: "file", notes: "pen", bulletins: "file", examens: "list", statistiques: "chart", finances: "coin", enseignants: "users", personnel: "briefcase", controle_interne: "shield", journal: "list", parametres: "settings", utilisateurs: "users", roles: "key", archives: "archive", corbeille: "undo" };
function shellEcole(e, id, title, content) {
  const mod = ID_TO_MOD[id] || id, M = MODULES.find((x) => x.code === mod), app = M ? M.app : mod === "abonnement" ? "PARAMETRES" : ST.app || "PARAMETRES";
  ST.app = app; const A = APPS.find((x) => x.id === app);
  shell({ title, nav: navEcole(e, app), active: mod, content, bands: bandsEcole(e), sub: A ? A.lib : "Espace école", apps: e.acces_modules, crumb: A ? A.lib : "",
    who: { nom: e.profil.nom_complet, role: e.profil.role_nom || ROLE_LIB[e.profil.role], ecole: e.ecole.nom_ecole, statut: STATUT_LIB[e.ecole.statut] } });
}
const lockedScreen = (e) => {
  const peut = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role), enAttente = e.ecole.motif_suspension === "EN_ATTENTE_PAIEMENT";
  return `<div class="card lockbox"><div class="big">${ic("lock")}</div><h3 style="font-size:24px">${!e.profil.est_actif ? "Compte désactivé" : e.ecole.statut === "archive" ? "École archivée" : enAttente ? "Paiement en attente" : e.ecole.statut === "essai" ? "Votre période d'essai est terminée" : "Votre abonnement a expiré"}</h3>
    <p class="mut">${!e.profil.est_actif ? "Votre compte a été désactivé par le directeur de l'école." : e.ecole.statut === "archive" ? "Cette école a été archivée. Contactez le support pour la réactiver." : "Les modules de gestion sont verrouillés. Vos données sont conservées intactes et redeviennent accessibles dès le paiement."}</p>
    ${e.profil.est_actif && e.ecole.statut !== "archive" ? (peut ? `<p>Choisissez ci-dessous votre formule pour réactiver immédiatement l'accès.</p>` : `<p><b>Contactez le directeur de l'école</b> pour renouveler l'abonnement.</p>`) : ""}</div>`;
};

/* ---------- Modules de gestion (collections cycle_data) ---------- */
const COLL = {
  eleves: { lib: "Élèves", cols: [["nom", "Nom complet"], ["sexe", "Sexe"], ["classe", "Classe"]], f: () => [{ name: "nom", label: "Nom complet", required: true }, { name: "sexe", label: "Sexe", type: "select", options: [["F", "Féminin"], ["M", "Masculin"]] }, { name: "classe", label: "Classe", required: true }] },
  classes: { lib: "Classes", cols: [["nom", "Classe"], ["niveau", "Niveau"], ["serie", "Série"]], f: (cy) => [{ name: "nom", label: "Nom de la classe", required: true }, { name: "niveau", label: "Niveau", required: true }, ...(cy === "LYCEE" ? [{ name: "serie", label: "Série", type: "select", options: [["Commune", "Commune"], ["TSE", "TSE"], ["TSExp", "TSExp"], ["TSS", "TSS"], ["TLL", "TLL"], ["TSEco", "TSEco"]] }] : [])] },
  notes: { lib: "Notes", cols: [["eleve", "Élève"], ["matiere", "Matière"], ["periode", "Période"], ["note", "Note /20"]], f: () => [{ name: "eleve", label: "Élève", required: true }, { name: "matiere", label: "Matière", required: true }, { name: "periode", label: "Période", type: "select", options: [["T1", "Trimestre 1"], ["T2", "Trimestre 2"], ["T3", "Trimestre 3"]] }, { name: "note", label: "Note /20", type: "number", min: 0, max: 20, required: true }] },
  finances: { lib: "Finances", cols: [["libelle", "Libellé"], ["type", "Type"], ["numero", "N° reçu"], ["montant", "Montant"], ["statut", "Statut"]], money: "montant", f: () => [{ name: "libelle", label: "Libellé", required: true }, { name: "type", label: "Type", type: "select", options: [["Recette", "Recette"], ["Dépense", "Dépense"], ["recu", "Reçu de paiement"]] }, { name: "numero", label: "N° de reçu (si reçu)", type: "number", min: 1 }, { name: "montant", label: "Montant", type: "number", min: 0, required: true }, { name: "statut", label: "Statut", type: "select", options: [["", "Valide"], ["ANNULE", "Annulé"]] }] }
};
/* Équipe, rôles et paramètres de l'école : voir 66_roles.js */

/* ---------- Abonnement / Renouvellement ---------- */
addRoute("app", /^\/app\/abonnement$/, async (m, e) => {
  const peut = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role), c = ST.cfg;
  const hist = peut ? await API.myPayments() : [];
  const dispo = c.tarifs.filter((t) => t.cycles.length === 1 && t.commandable).map((t) => t.cycles[0]);
  const sel = new Set(e.cycles.length ? e.cycles.map((x) => x.cycle).filter((x) => dispo.includes(x)) : ["FONDAMENTAL"]); if (!sel.size) sel.add(dispo[0]);
  let periode = "ANNUEL", promoOk = null;
  const verrou = !e.acces_modules;
  const etat = e.cycles.map((x) => `<tr><td><b>${CYC_LIB[x.cycle]}</b></td><td><span class="pill ${x.acces ? "actif" : "suspendu"}">${x.acces ? "Actif" : x.est_actif ? "Expiré" : "Inactif"}</span></td><td>${dt(x.expire_le)}</td><td>${x.acces ? x.jours_restants + " j" : "—"}</td></tr>`).join("");
  const content = `${verrou ? lockedScreen(e) : ""}<div class="grid2" style="gap:18px;align-items:start"><div class="card"><h3>État de l'abonnement</h3>${e.ecole.statut === "essai" && !verrou ? `<p><span class="pill essai">Essai gratuit</span> jusqu'au <b>${dt(e.ecole.essai_fin)}</b></p>` : ""}
    <div class="tw"><table class="t"><thead><tr><th>Cycle</th><th>État</th><th>Échéance</th><th>Reste</th></tr></thead><tbody>${etat || '<tr><td colspan="4" class="empty">Aucun cycle</td></tr>'}</tbody></table></div></div>
    ${peut ? `<div class="card"><h3>${verrou ? "Réactiver mon accès" : "Renouveler / prolonger"}</h3><form id="pf" novalidate><div class="f"><label>Cycles à payer</label>${dispo.map((k) => `<label class="chk" style="margin-bottom:6px"><input type="checkbox" name="cy" value="${k}" ${sel.has(k) ? "checked" : ""}> ${CYC_LIB[k]}</label>`).join("")}</div>
      <div class="grid2"><div class="f"><label>Durée</label><select name="periode">${Object.keys(PER_LIB).map((p) => `<option value="${p}" ${p === periode ? "selected" : ""}>${PER_LIB[p]}</option>`).join("")}</select></div>
      <div class="f"><label>Code promo</label><div class="tel"><input name="promo" style="text-transform:uppercase" maxlength="30"><button type="button" class="btn line" data-act="p-promo">OK</button></div><div class="err" id="pm"></div></div></div>
      <div id="sb"></div><button class="btn full lg" type="submit">${ic("card")} Payer maintenant</button><p class="mut sm c" style="margin-bottom:0">Paiement sécurisé FedaPay · l'accès est rétabli dès confirmation.</p></form><div id="pm-zone"></div></div>` : `<div class="card"><h3>Renouvellement</h3><p class="mut">Seuls le directeur et le comptable peuvent payer l'abonnement.</p></div>`}</div>
    ${peut ? `<div class="card"><h3>Historique & reçus</h3><div class="tw"><table class="t"><thead><tr><th>Date</th><th>Cycles</th><th>Durée</th><th class="r">Montant</th><th>Statut</th><th></th></tr></thead><tbody>${hist.map((a) => `<tr><td>${dt(a.created_at)}</td><td>${a.cycles.map((x) => CYC_LIB[x]).join(" + ")}</td><td>${PER_LIB[a.periode]}</td><td class="r nw">${fcfa(a.montant)}</td><td><span class="pill ${a.statut}">${a.statut.replace("_", " ")}</span></td>
      <td>${a.statut === "PAYE" ? `<button class="btn sm line" data-act="inv" data-id="${a.id}">${ic("print")} Reçu A4</button>` : a.statut === "EN_ATTENTE" && a.source === "MANUEL" ? `<button class="btn sm line" data-act="pm-annuler" data-id="${a.id}">Annuler</button>` : a.statut === "EN_ATTENTE" && a.paiement_url ? `<a class="btn sm" href="${esc(a.paiement_url)}">Reprendre</a>` : ""}</td></tr>`).join("") || '<tr><td colspan="6" class="empty">Aucun paiement</td></tr>'}</tbody></table></div></div>` : ""}`;
  shellEcole(e, "abo", e.renouvellement_requis ? "Renouvellement" : "Mon abonnement", content);
  if (!peut) return;
  if (typeof pmZone === "function") pmZone(e);
  const f = $("#pf"), cys = () => $$('input[name=cy]:checked', f).map((i) => i.value), refresh = async () => { periode = f.periode.value; $("#sb").innerHTML = await simulateurHTML(cys(), periode, promoOk); };
  f.addEventListener("change", refresh); refresh();
  ACT["p-promo"] = async () => { const code = f.promo.value.trim().toUpperCase(), pm = $("#pm"); pm.style.color = ""; if (!code) { promoOk = null; pm.textContent = ""; return refresh(); }
    try { await API.preview(cys().length ? cys() : ["FONDAMENTAL"], f.periode.value, code); promoOk = code; pm.style.color = "var(--ok)"; pm.textContent = "Code appliqué ✓"; } catch (er) { promoOk = null; pm.textContent = errMsg(er); } refresh(); };
  f.addEventListener("submit", async (ev) => { ev.preventDefault(); if (!cys().length) return toast("Choisissez au moins un cycle", "bad");
    const r = await safe(API.checkout({ cycles: cys(), periode: f.periode.value, promo: promoOk })); if (!r) return;
    if (r.url) { location.href = r.url; return; }
    gatewayModal(r, async (issue) => { toast(issue === "approved" ? "Paiement confirmé : accès rétabli !" : "Paiement non abouti", issue === "approved" ? "ok" : "bad"); await route(); }); });
  ACT.inv = (el) => { const a = hist.find((x) => x.id === el.dataset.id); printHTML(factureHTML(a, e.ecole)); };
});
