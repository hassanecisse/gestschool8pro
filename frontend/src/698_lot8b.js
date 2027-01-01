/* ======================================================================
   LOT 8 (B) — Personnel & RH, Services annexes, préinscription en ligne, portail Parents / Élèves,
   Tableau de bord Direction et Assistant intelligent (moteur local, sans API externe).
   ====================================================================== */
Object.assign(SPECIAL_LINK, { stocks: "/app/stocks" });
Object.assign(MSG, { ECOLE_INTROUVABLE: "École introuvable ou inactive.", DONNEES_INVALIDES: "Données invalides : vérifiez les champs.", TROP_DE_DEMANDES: "Trop de demandes. Réessayez plus tard.", TROP_ESSAIS: "Trop de tentatives. Réessayez dans une heure.", MESSAGE_INVALIDE: "Message trop court ou trop long.", IDENTIFIANTS_INVALIDES: "Matricule ou téléphone du parent incorrect." });
const staffNames = (c) => [...(c.enseignants || []).map((x) => x.nom), ...(c.personnel || []).filter((x) => !x.kind).map((x) => x.nom)].filter(Boolean);
const joursEntre = (a, b) => (a && b ? Math.max(1, Math.round((new Date(b) - new Date(a)) / 864e5) + 1) : "");
const lienPublic = (e, p) => location.href.split("#")[0] + "#/" + p + "/" + e.ecole.id;

/* ---------- Personnel & RH ---------- */
Object.assign(COLL, {
  contrats: { lib: "Contrats et dossiers RH", needs: ["enseignants", "personnel"], cols: [["personne", "Employé"], ["type", "Contrat"], ["poste", "Poste"], ["debut", "Début"], ["fin", "Fin"], ["salaire", "Salaire"], ["statut", "Statut"]], money: "salaire",
    f: (cy, c) => [{ name: "personne", label: "Employé", required: true, suggest: staffNames(c) }, { name: "type", label: "Type de contrat", type: "select", options: ["CDI", "CDD", "Vacation", "Stage", "Prestation"].map((x) => [x, x]) }, { name: "poste", label: "Poste / fonction" },
      { name: "debut", label: "Date de début", type: "date", required: true }, { name: "fin", label: "Date de fin", type: "date" }, { name: "salaire", label: "Salaire mensuel / taux", type: "number", min: 0 }, { name: "statut", label: "Statut", type: "select", options: ["Actif", "Terminé", "Suspendu"].map((x) => [x, x]) },
      { name: "dossier", label: "Dossier RH (pièces fournies, diplômes, observations)", type: "textarea" }],
    validate: (v) => (v.fin && v.fin < v.debut ? "La date de fin précède la date de début." : ""), aide: "Les certificats de travail se produisent dans Scolarité › Documents officiels." },
  conges: { lib: "Congés et absences", needs: ["enseignants", "personnel"], cols: [["personne", "Employé"], ["type", "Type"], ["debut", "Du"], ["fin", "Au"], ["jours", "Jours"], ["statut", "Statut"], ["motif", "Motif", 1]],
    f: (cy, c) => [{ name: "personne", label: "Employé", required: true, suggest: staffNames(c) }, { name: "type", label: "Type", type: "select", options: ["Congé annuel", "Maladie", "Maternité / paternité", "Permission", "Absence injustifiée"].map((x) => [x, x]) },
      { name: "debut", label: "Du", type: "date", required: true }, { name: "fin", label: "Au", type: "date", required: true }, { name: "statut", label: "Statut", type: "select", options: ["Demandé", "Approuvé", "Refusé"].map((x) => [x, x]) }, { name: "motif", label: "Motif" }],
    validate: (v) => (v.fin < v.debut ? "La date de fin précède la date de début." : ""), finaliser: (v) => ({ ...v, jours: joursEntre(v.debut, v.fin) }) },
  pointage: { lib: "Pointage des vacations", needs: ["enseignants", "personnel", "classes"], cols: [["date", "Date"], ["personne", "Vacataire"], ["classe", "Classe"], ["heures", "Heures"], ["taux", "Taux horaire"], ["montant", "Montant"], ["statut", "Statut"]], money: "montant",
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "personne", label: "Vacataire / enseignant", required: true, suggest: staffNames(c) }, { name: "classe", label: "Classe / matière", suggest: noms(c.classes) },
      { name: "heures", label: "Heures effectuées", type: "number", min: 0.25, step: "any", required: true }, { name: "taux", label: "Taux horaire", type: "number", min: 0, required: true }, { name: "statut", label: "Statut", type: "select", options: ["À payer", "Payé"].map((x) => [x, x]) }],
    finaliser: (v) => ({ ...v, montant: Math.round(nz(v.heures) * nz(v.taux)) }),
    toolbar: () => `<button class="btn line" data-act="pt-recap">${ic("list")} Récapitulatif du mois</button>`,
    aide: "Le montant (heures × taux) se calcule à l'enregistrement. Dans « Paie », le bouton « Intégrer les vacations » reporte le total du mois dans chaque fiche ; le paiement de la fiche solde automatiquement les pointages." },
  cantine: { lib: "Cantine", needs: ["eleves"], cols: [["eleve", "Élève"], ["formule", "Formule"], ["debut", "Depuis le"], ["tarif", "Tarif mensuel"], ["statut", "Statut"]], money: "tarif",
    f: (cy, c) => [{ name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) }, { name: "formule", label: "Formule", type: "select", options: ["Midi (5 jours)", "Midi (3 jours)", "Petit-déjeuner + midi"].map((x) => [x, x]) }, { name: "debut", label: "Début", type: "date", value: aujourdhui() }, { name: "tarif", label: "Tarif mensuel", type: "number", min: 0 }, { name: "statut", label: "Statut", type: "select", options: ["Actif", "Suspendu", "Résilié"].map((x) => [x, x]) }] },
  transport: { lib: "Transport scolaire", needs: ["eleves"], cols: [["eleve", "Élève"], ["circuit", "Circuit"], ["arret", "Arrêt"], ["tarif", "Tarif mensuel"], ["statut", "Statut"]], money: "tarif",
    f: (cy, c) => [{ name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) }, { name: "circuit", label: "Circuit / bus", required: true }, { name: "arret", label: "Arrêt de ramassage" }, { name: "tarif", label: "Tarif mensuel", type: "number", min: 0 }, { name: "statut", label: "Statut", type: "select", options: ["Actif", "Suspendu", "Résilié"].map((x) => [x, x]) }] },
  bibliotheque: { lib: "Bibliothèque", needs: ["eleves"], cols: [["eleve", "Emprunteur"], ["livre", "Ouvrage"], ["sortie", "Sorti le"], ["retour", "Retour prévu"], ["rendu", "Rendu"]],
    f: (cy, c) => [{ name: "eleve", label: "Emprunteur (élève)", required: true, suggest: noms(c.eleves) }, { name: "livre", label: "Ouvrage", required: true }, { name: "sortie", label: "Date de sortie", type: "date", value: aujourdhui() }, { name: "retour", label: "Retour prévu", type: "date" }, { name: "rendu", label: "Rendu", type: "select", options: ["Non", "Oui"].map((x) => [x, x]) }],
    aide: "Abonnement bibliothèque : un enregistrement par prêt ; passez « Rendu » à Oui au retour de l'ouvrage." },
  preinscriptions: { lib: "Préinscriptions", needs: ["classes"], cols: [["date", "Reçue le"], ["nom", "Enfant"], ["naissance", "Naissance"], ["classe", "Classe souhaitée"], ["parent", "Parent"], ["tel", "Téléphone"], ["statut", "Statut"]],
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui() }, { name: "nom", label: "Nom de l'enfant", required: true }, { name: "naissance", label: "Date de naissance", type: "date" }, { name: "classe", label: "Classe souhaitée", suggest: noms(c.classes) }, { name: "parent", label: "Parent / tuteur" }, { name: "tel", label: "Téléphone" }, { name: "email", label: "E-mail", type: "email" }, { name: "statut", label: "Statut", type: "select", options: ["Nouvelle", "Validée", "Refusée"].map((x) => [x, x]) }],
    toolbar: () => `<button class="btn line" data-act="pi-traiter">${ic("check")} Traiter les nouvelles</button><button class="btn line" data-act="pi-lien">${ic("mail")} Lien du formulaire public</button>`,
    aide: "Le formulaire public est partagé avec les parents. Validez une préinscription pour créer automatiquement le dossier de l'élève." },
  portail: { lib: "Demandes du portail", needs: [], cols: [["date", "Reçue le"], ["eleve", "Élève"], ["type", "Type"], ["message", "Message"], ["statut", "Statut"], ["reponse", "Réponse", 1]],
    f: () => [{ name: "reponse", label: "Réponse à la famille", type: "textarea" }, { name: "statut", label: "Statut", type: "select", options: ["Nouveau", "En cours", "Traité"].map((x) => [x, x]) }],
    toolbar: () => `<button class="btn line" data-act="po-lien">${ic("mail")} Lien du portail parents</button><button class="btn line" data-act="po-comptes">${ic("lock")} Mots de passe parents</button>`,
    aide: "Les familles écrivent depuis le portail (messagerie, demande d'informations, justificatif d'absence). Répondez en modifiant la ligne : la réponse s'affiche sur leur portail." },
});
SPECIAL_LINK.portail = undefined; delete SPECIAL_LINK.portail;
COLL.portail.addBtn = false;
ACT["pt-recap"] = () => { const C = CURC, m = aujourdhui().slice(0, 7), g = {}; C.visibles.filter((x) => String(x.date).slice(0, 7) === m && x.statut !== "Payé").forEach((x) => { g[x.personne] = (g[x.personne] || 0) + nz(x.montant); });
  const tot = Object.values(g).reduce((a, b) => a + b, 0); printSchool(C.e, "Récapitulatif des vacations — " + m, `<table class="t"><thead><tr><th>Vacataire</th><th class="r">À payer</th></tr></thead><tbody>${Object.entries(g).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="r">${money(v, C.e)}</td></tr>`).join("")}</tbody><tfoot><tr><th>Total</th><th class="r">${money(tot, C.e)}</th></tr></tfoot></table>`); };
ACT["po-lien"] = () => { const C = CURC; modal({ title: "Portail Parents / Élèves", body: `<p>Partagez ce lien avec les familles. À la <b>première connexion</b>, le parent saisit le <b>matricule de l'élève</b> et le <b>téléphone</b> enregistré dans le dossier, puis <b>crée son propre mot de passe</b>. Ensuite, matricule + mot de passe suffisent. Le <b>QR code de la carte scolaire</b> mène directement à cet accès.</p><input readonly style="width:100%" value="${esc(lienPublic(C.e, "portail"))}" onclick="this.select()"><p class="mut sm">Mot de passe oublié ? Utilisez « Mots de passe parents » pour le réinitialiser : le parent en créera un nouveau.</p>`, actions: [{ label: "Fermer", primary: true }] }); };
ACT["po-comptes"] = async () => {
  let L = []; try { L = await API.portailComptes(); } catch (er) { return toast(errMsg(er), "bad"); }
  const m = modal({ title: "Mots de passe parents", wide: true, body: `<p class="mut" style="margin-top:0">Vous ne voyez jamais un mot de passe : ils sont chiffrés. Vous pouvez seulement <b>réinitialiser</b> l'accès d'une famille (elle crée alors un nouveau mot de passe avec le téléphone déclaré).</p><form id="pcf" style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px"><input name="mat" placeholder="Matricule de l'élève" style="flex:1;min-width:180px" required><button class="btn" type="submit">Réinitialiser</button></form><p class="sm"><b>${L.length}</b> famille(s) ont activé leur accès.</p>${L.length ? `<div class="tw" style="max-height:40vh;overflow:auto"><table class="t"><thead><tr><th>Matricule</th><th>Activé le</th></tr></thead><tbody>${L.slice().sort((a, b) => String(b.depuis).localeCompare(String(a.depuis))).map((x) => `<tr><td>${esc(x.matricule)}</td><td>${dt(String(x.depuis).slice(0, 10))}</td></tr>`).join("")}</tbody></table></div>` : ""}`, actions: [{ label: "Fermer", primary: true }] });
  $("#pcf", m.el).addEventListener("submit", (ev) => { ev.preventDefault(); const mat = ev.target.mat.value.trim(); confirmBox(`Réinitialiser l'accès au portail du matricule « ${mat} » ? La famille devra créer un nouveau mot de passe.`, async () => { try { await API.portailReinitialiser(mat); toast("Accès réinitialisé", "ok"); m.close(); ACT["po-comptes"](); } catch (er) { toast(errMsg(er), "bad"); } }, { title: "Réinitialiser", yes: "Réinitialiser" }); });
};
ACT["pi-lien"] = () => { const C = CURC; modal({ title: "Formulaire de préinscription", body: `<p>Lien public à placer sur votre site, vos affiches ou vos messages :</p><input readonly style="width:100%" value="${esc(lienPublic(C.e, "preinscription"))}" onclick="this.select()">`, actions: [{ label: "Fermer", primary: true }] }); };
ACT["pi-traiter"] = () => { const C = CURC, L = C.visibles.filter((x) => x.statut === "Nouvelle");
  if (!L.length) return toast("Aucune nouvelle préinscription.", "ok");
  modal({ title: `${L.length} préinscription(s) à traiter`, body: `<div class="tw"><table class="t"><tbody>${L.map((x) => `<tr><td><b>${esc(x.nom)}</b><br><small>${esc(x.classe || "classe ?")} · ${esc(x.parent || "")} ${esc(x.tel || "")}</small></td><td class="acts"><button class="btn sm" data-act="pi-ok" data-id="${x.id}">Valider</button><button class="btn sm line" data-act="pi-no" data-id="${x.id}">Refuser</button></td></tr>`).join("")}</tbody></table></div>`, actions: [{ label: "Fermer" }] }); };
ACT["pi-no"] = async (el) => { $$(".mback").forEach((x) => x.remove()); const C = CURC; await C.persist(C.items.map((x) => (x.id === el.dataset.id ? { ...x, statut: "Refusée" } : x))); };
ACT["pi-ok"] = async (el) => { $$(".mback").forEach((x) => x.remove()); const C = CURC, p = C.items.find((x) => x.id === el.dataset.id); if (!p) return;
  try { const es = await API.dataGet(C.cy, "eleves"), mat = `${anneeScolaire().slice(0, 4)}-${String(es.payload.length + 1).padStart(4, "0")}`;
    await API.dataSave(C.cy, "eleves", [...es.payload, { id: uid(), nom: p.nom, sexe: "", classe: p.classe || "", naissance: p.naissance || "", tuteur: p.parent || "", tel: p.tel || "", matricule: mat }], es.version);
    await C.persist(C.items.map((x) => (x.id === p.id ? { ...x, statut: "Validée", matricule: mat } : x))); toast(`Dossier créé (matricule ${mat})`, "ok"); } catch (er) { toast(errMsg(er), "bad"); } };

/* ---------- Préinscription en ligne (page publique) ---------- */
addRoute("pub", /^\/preinscription\/([\w-]+)$/, async (m, e) => {
  let info; try { info = await API.infoEcole(m[1]); } catch (er) { app().innerHTML = `${pubTop(e)}<div class="auth"><div class="box"><div class="card"><h3>Formulaire indisponible</h3><p class="mut">Cette école n'accepte pas de préinscription pour le moment.</p></div></div></div>`; return; }
  app().innerHTML = `${pubBands(e)}${pubTop(e)}<div class="auth"><div class="box"><div class="card"><h2 style="margin-top:0">Préinscription — ${esc(info.nom_ecole)}</h2><p class="mut sm">Remplissez ce formulaire : le secrétariat de l'école vous contactera pour finaliser l'inscription.</p>
    <form id="pf" novalidate><div class="f"><label>Nom complet de l'enfant *</label><input name="nom" required></div><div class="f"><label>Date de naissance</label><input name="naissance" type="date"></div>
    ${info.cycles.length > 1 ? `<div class="f"><label>Cycle</label><select name="cycle">${info.cycles.map((c) => `<option value="${c}">${esc(CYC_LIB[c] || c)}</option>`).join("")}</select></div>` : ""}
    <div class="f"><label>Classe souhaitée</label><input name="classe" placeholder="ex. 7e année"></div><div class="f"><label>Parent / tuteur *</label><input name="parent" required></div><div class="f"><label>Téléphone *</label><input name="tel" type="tel" placeholder="+223 …" required></div><div class="f"><label>E-mail</label><input name="email" type="email"></div>
    <div class="err" id="perr" style="color:var(--bad);font-weight:600;margin-bottom:8px"></div><button class="btn full lg" type="submit">Envoyer la préinscription</button></form></div></div></div>`;
  $("#pf").addEventListener("submit", async (ev) => { ev.preventDefault(); const f = ev.target, d = Object.fromEntries(new FormData(f).entries()), er = $("#perr");
    if (!d.nom || d.nom.trim().length < 3 || !d.parent || !d.tel) { er.textContent = "Renseignez le nom de l'enfant, le parent et le téléphone."; return; }
    try { await API.preinscrire(m[1], d.cycle || info.cycles[0], { nom: d.nom, naissance: d.naissance, classe: d.classe, parent: d.parent, tel: d.tel, email: d.email }); $(".card", app()).innerHTML = `<h2>Merci !</h2><p>Votre demande a bien été transmise à <b>${esc(info.nom_ecole)}</b>. Le secrétariat vous contactera.</p>`; } catch (x) { er.textContent = errMsg(x); } });
});

/* ---------- Portail Parents / Élèves (page publique, consultation + boutons d'action) ---------- */
let PORT = null;
function situationFin(nom, fin, remises, today) {
  const cfg = fin.find((x) => x.kind === "frais_classe"), ech = cfg ? cfg.echeances : [], brut = ech.reduce((a, y) => a + nz(y.montant), 0), rm = remiseDe(nom, brut, remises), rep = reportDe(nom, fin),
    recus = fin.filter((x) => !x.kind && x.type === "recu" && !x.annule && String(x.statut || "").toUpperCase() !== "ANNULE"), paye = Math.max(0, recus.reduce((a, r) => a + nz(r.montant), 0) - rep.paye), net = Math.max(0, brut - rm.total + rep.solde - rep.avoir);
  return { brut, rm, rep, net, paye, reste: Math.max(0, net - paye), ech, recus, configure: !!cfg };
}
/* ---------- Lot 13 : accès parent — matricule mémorisé, mot de passe créé par le parent, QR de la carte ---------- */
const MEM_MAT = (tid) => { try { return JSON.parse(localStorage.getItem("gs_portail_mats:" + tid) || "[]").filter((x) => typeof x === "string").slice(0, 6); } catch (_) { return []; } };
const MEM_ADD = (tid, mat) => { try { const l = [mat, ...MEM_MAT(tid).filter((x) => x.toLowerCase() !== mat.toLowerCase())].slice(0, 6); localStorage.setItem("gs_portail_mats:" + tid, JSON.stringify(l)); } catch (_) { /* stockage indisponible */ } };
const PORT_ERR = { TROP_ESSAIS: "Trop de tentatives. Patientez quelques minutes avant de réessayer.", IDENTIFIANTS_INVALIDES: "Identifiants incorrects. Vérifiez le matricule et le mot de passe (ou le téléphone déclaré à l'école).", MDP_FAIBLE: "Mot de passe trop faible : 8 caractères minimum, avec au moins une lettre et un chiffre.", COMPTE_DEJA_ACTIVE: "Ce compte est déjà activé : connectez-vous avec votre mot de passe." };
const portErr = (x) => PORT_ERR[(x && (x.code || x.erreur || x.message)) || ""] || (/TROP_ESSAIS/.test((x && x.message) || "") ? PORT_ERR.TROP_ESSAIS : errMsg(x && x.code ? x : { code: x && x.erreur }));
function portailAcces(tid, info, entete) {
  const q = (/[?&]q=([A-Za-z0-9]{16,80})/.exec(location.hash) || [])[1]; let etat = { etape: "mat", mat: "", nom: "" };
  const ouvrir = (jt, mat) => { MEM_ADD(tid, mat); PORT = { tid, mat, tel: jt.jeton, email: "" }; try { sessionStorage.setItem("gs_portail_sess", JSON.stringify({ tid, mat, tel: jt.jeton })); } catch (_) { /* ok */ } if (/[?&]q=/.test(location.hash)) history.replaceState(null, "", location.hash.replace(/\?.*$/, "")); route(); };
  const dessiner = () => {
    const mem = MEM_MAT(tid), err = '<div id="plerr" role="alert" style="color:var(--bad);font-weight:600;margin:6px 0 10px"></div>';
    const corps = etat.etape === "mat" ? `<form id="pl" novalidate><div class="f"><label>Matricule de l'élève</label><input name="mat" required autocomplete="off" autocapitalize="off" spellcheck="false" list="plmem" value="${esc(etat.mat)}" placeholder="ex. 2026-0001"><datalist id="plmem">${mem.map((x) => `<option value="${esc(x)}">`).join("")}</datalist></div>${mem.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:-4px 0 10px">${mem.map((x) => `<button type="button" class="btn sm line" data-mem="${esc(x)}">${esc(x)}</button>`).join("")}</div>` : ""}${err}<button class="btn full lg" type="submit">Continuer</button><button class="btn full line" type="button" id="plqr" style="margin-top:8px">${ic("search")} Scanner le QR code de la carte</button></form>`
      : etat.etape === "mdp" ? `<form id="pl" novalidate><p class="mut" style="margin-top:0">Matricule <b>${esc(etat.mat)}</b> · <a href="#" id="plchg">changer</a></p><input type="text" name="username" value="${esc(etat.mat)}" autocomplete="username" style="display:none" tabindex="-1" aria-hidden="true"><div class="f"><label>Mot de passe</label><input name="mdp" type="password" required autocomplete="current-password" autofocus></div>${err}<button class="btn full lg" type="submit">Me connecter</button><p class="mut sm" style="margin-bottom:0">Mot de passe oublié ? Demandez à la direction de l'école de le réinitialiser : vous en créerez alors un nouveau.</p></form>`
      : `<form id="pl" novalidate><p class="mut" style="margin-top:0">Première connexion — matricule <b>${esc(etat.mat)}</b> · <a href="#" id="plchg">changer</a></p><div class="f"><label>Téléphone du parent (celui donné à l'école)</label><input name="tel" type="tel" required autocomplete="tel" inputmode="tel"></div><input type="text" name="username" value="${esc(etat.mat)}" autocomplete="username" style="display:none" tabindex="-1" aria-hidden="true"><div class="f"><label>Choisissez votre mot de passe</label><input name="mdp" type="password" required autocomplete="new-password" minlength="8"><small class="mut">8 caractères minimum, avec au moins une lettre et un chiffre. Vous seul le connaîtrez.</small></div><div class="f"><label>Confirmez le mot de passe</label><input name="mdp2" type="password" required autocomplete="new-password"></div>${err}<button class="btn full lg" type="submit">Créer mon accès</button></form>`;
    app().innerHTML = entete(`<div class="card"><h2 style="margin-top:0">Portail Parents / Élèves</h2><p class="mut">${esc(info.nom_ecole)}</p>${etat.qr ? `<p class="pill actif" style="margin:0 0 10px">${ic("check")} Carte scolaire reconnue</p>` : ""}${corps}</div>`);
    const E = (t) => { const x = $("#plerr"); if (x) x.textContent = t; }, f = $("#pl");
    $$("[data-mem]").forEach((b) => b.addEventListener("click", () => { f.mat.value = b.dataset.mem; f.requestSubmit(); }));
    const chg = $("#plchg"); if (chg) chg.addEventListener("click", (ev) => { ev.preventDefault(); etat = { etape: "mat", mat: "" }; dessiner(); });
    const qrb = $("#plqr"); if (qrb) qrb.addEventListener("click", () => scanCode(async (txt) => { const cle = (/[?&]q=([A-Za-z0-9]{16,80})/.exec(txt) || /^([A-Za-z0-9]{16,80})$/.exec(txt) || [])[1]; if (cle) await parQr(cle); else if (txt.length < 40) { etat = { etape: "mat", mat: txt.trim(), qr: false }; await suite(txt.trim()); } else toast("Code non reconnu", "bad"); }, { titre: "Scanner la carte scolaire" }));
    f.addEventListener("submit", async (ev) => {
      ev.preventDefault(); E("");
      try {
        if (etat.etape === "mat") { const m = f.mat.value.trim(); if (!m) return E("Saisissez le matricule de l'élève."); await suite(m); }
        else if (etat.etape === "mdp") { const r = await API.portailConnexion(tid, etat.mat, f.mdp.value); if (r.erreur) return E(portErr(r)); ouvrir(r, etat.mat); }
        else { if (f.mdp.value !== f.mdp2.value) return E("Les deux mots de passe ne sont pas identiques."); const r = await API.portailActiver(tid, etat.mat, f.tel.value, f.mdp.value); if (r.erreur) return E(portErr(r)); ouvrir(r, etat.mat); }
      } catch (x) { E(portErr(x)); }
    });
    const premier = f.querySelector("input:not([type=hidden]):not([style*='none'])"); if (premier && !etat.qr) premier.focus();
  };
  const suite = async (m) => { const r = await API.portailStatut(tid, m); etat = { etape: r.mode === "activation" ? "activation" : "mdp", mat: m, qr: etat.qr }; dessiner(); };
  const parQr = async (cle) => { try { const r = await API.portailResoudreQr(tid, cle); if (r.erreur) { toast(portErr({ code: r.erreur }) || "QR code non reconnu", "bad"); return; } etat = { etape: r.mode === "activation" ? "activation" : "mdp", mat: r.matricule, qr: true }; dessiner(); } catch (x) { toast(portErr(x), "bad"); } };
  dessiner(); if (q) parQr(q);
}
addRoute("pub", /^\/portail\/([\w-]+)$/, async (m, e) => {
  const tid = m[1]; let info; try { info = await API.infoEcole(tid); } catch (er) { app().innerHTML = `${pubTop(e)}<div class="auth"><div class="box"><div class="card"><h3>Portail indisponible</h3></div></div></div>`; return; }
  const entete = (extra) => `${pubBands(e)}${pubTop(e)}<div class="auth"><div class="box" style="max-width:860px">${extra}</div></div>`;
  if (!PORT) { try { const sv = JSON.parse(sessionStorage.getItem("gs_portail_sess") || "null"); if (sv && sv.tid === tid && sv.mat && sv.tel) PORT = { tid, mat: sv.mat, tel: sv.tel, email: "" }; } catch (_) { /* pas de session */ } }
  if (PORT && PORT.tid === tid && !PORT.d) { try { const r0 = await API.portailConsulter(tid, PORT.mat, PORT.tel); if (r0 && !r0.erreur) PORT.d = r0; else { PORT = null; sessionStorage.removeItem("gs_portail_sess"); } } catch (_) { PORT = null; sessionStorage.removeItem("gs_portail_sess"); } }
  if (!PORT || PORT.tid !== tid) { portailAcces(tid, info, entete); return; }
  try { const fr = await API.portailConsulter(tid, PORT.mat, PORT.tel); if (fr && fr.erreur) { PORT = null; sessionStorage.removeItem("gs_portail_sess"); toast("Session expirée : reconnectez-vous.", "bad"); return route(); } if (fr) PORT.d = fr; } catch (_) { /* on garde la dernière version */ }
  const d = PORT.d, el = d.eleve, mx = nz(d.ecole.echelle_note_max) || 20, ps = nz(d.ecole.echelle_note_passage) || 10, cur = { symbole: d.ecole.devise }, mny = (n) => fmt(n) + " " + cur.symbole;
  appliquerNotation(d.ecole.notation || null, d.ecole); NOT_CACHE = { k: "", t: 0 };   /* Lot 19 : le portail applique la notation de l'école */
  const mo = moyennesEleve(el.nom, d.notes, d.matieres, "A"), fi = situationFin(el.nom, d.finances, d.remises, aujourdhui()), abs = d.presences.filter((p) => p.statut === "Absent" || p.statut === "Justifié" || p.statut === "Retard");
  ACT["pt-quit"] = async () => { const j = PORT && PORT.tel; PORT = null; sessionStorage.removeItem("gs_portail_sess"); if (j) await API.portailDeconnexion(j); route(); };
  const envoi = (titre, type, types, hint) => formModal({ title: titre, submit: "Envoyer à l'école", fields: [...(types ? [{ name: "type", label: "Objet", type: "select", options: types.map((x) => [x, x]) }] : []), { name: "msg", label: "Votre message", type: "textarea", required: true, placeholder: hint || "" }, { name: "email", label: "Votre e-mail (facultatif — pour être prévenu de la réponse)", type: "email", value: PORT.email || "" }],
    onSubmit: async (v) => { PORT.email = v.email || PORT.email; const r = await API.portailEnvoyer(tid, PORT.mat, PORT.tel, v.type || type, v.msg, v.email); if (r && r.erreur) throw new Error(errMsg({ code: r.erreur })); PORT.d = await API.portailConsulter(tid, PORT.mat, PORT.tel); toast("Message envoyé à l'école", "ok"); route(); } });
  ACT["pt-msg"] = () => envoi("Écrire à l'école (messagerie)", "Message", null, "Bonjour, …");
  ACT["pt-info"] = () => envoi("Demander des informations supplémentaires", "Demande d'informations", ["Relevé de notes détaillé", "Certificat de scolarité", "Situation financière détaillée", "Rendez-vous avec la direction", "Emploi du temps", "Autre information"], "Précisez votre demande…");
  ACT["pt-abs"] = () => envoi("Justifier une absence", "Justificatif d'absence", null, "Date(s), motif…");
  const payerForm = () => envoi("Paiement / échéancier", "Paiement", ["Signaler un paiement effectué", "Demander un aménagement d'échéance", "Demander un duplicata de reçu"], "Détails (montant, date, mode de paiement)…");
  ACT["pt-pay"] = () => { if (d.config && d.config.infos_paiement) modal({ title: "Comment payer ?", body: `<p style="white-space:pre-line">${esc(d.config.infos_paiement)}</p><p class="mut sm">Après paiement, signalez-le à l'école avec le bouton ci-dessous.</p>`, actions: [{ label: "Signaler un paiement", cls: "", fn: (close) => { close(); payerForm(); } }, { label: "Fermer" }] }); else payerForm(); };
  ACT["pt-print"] = () => window.print();
  ACT["pt-enligne"] = () => formModal({ title: "Payer en ligne", submit: "Continuer vers le paiement", intro: `Reste à payer : <b>${mny(fi.reste)}</b>. Vous serez redirigé vers la page sécurisée de paiement (Mobile Money ou carte). L'école est prévenue automatiquement.`, values: { montant: fi.configure && fi.reste > 0 ? fi.reste : "" },
    fields: [{ name: "montant", label: `Montant à payer (${cur.symbole})`, type: "number", min: 100, required: true }],
    onSubmit: async (v) => { const r = await API.portailPayer(tid, PORT.mat, PORT.tel, Number(v.montant)); if (r.url) { location.href = r.url; return; }
      modal({ title: "Passerelle de paiement (simulation)", body: `<p>Ceci simule la page FedaPay. Montant : <b>${mny(r.montant)}</b>.</p>`, actions: [{ label: "Simuler un paiement réussi", fn: async (close) => { await API.simPaiementResultat(r.id, true); close(); toast("Paiement confirmé", "ok"); route(); } }, { label: "Simuler un échec", cls: "line", fn: async (close) => { await API.simPaiementResultat(r.id, false); close(); toast("Paiement échoué", "bad"); route(); } }] }); } });
  const matLignes = mo.lignes || [], ap = (v) => apprec(v, mx, ps);
  app().innerHTML = entete(`<div class="card"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><div style="flex:1"><h2 style="margin:0">${esc(el.nom)}</h2><p class="mut" style="margin:2px 0 0">${esc(info.nom_ecole)} · Classe ${esc(el.classe || "—")} · Matricule ${esc(el.matricule || "")}</p></div><button class="btn sm line" data-act="pt-quit">Se déconnecter</button></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn" data-act="pt-msg">${ic("mail")} Écrire à l'école</button><button class="btn line" data-act="pt-info">${ic("search")} Demander des informations</button><button class="btn line" data-act="pt-abs">${ic("check")} Justifier une absence</button>${d.paiement_en_ligne ? `<button class="btn" data-act="pt-enligne">${ic("coin")} Payer en ligne</button>` : ""}<button class="btn line" data-act="pt-pay">${ic("coin")} Paiement / échéancier</button><button class="btn line" data-act="pt-print">${ic("print")} Imprimer</button></div></div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px;margin:12px 0">${d.cycle === "PETITE_ENFANCE" ? "" : kpi("Moyenne générale", mo.moyenne == null ? "—" : fmt2(mo.moyenne) + " / " + fmt(mx), mo.moyenne == null ? "" : ap(mo.moyenne))}${kpi("Absences / retards", abs.length)}${kpi("Reste à payer", fi.configure ? mny(fi.reste) : "—")}</div>
    ${d.cycle === "PETITE_ENFANCE" ? peBlocPortail(d) : `<div class="card"><h3 style="margin-top:0">Notes par matière</h3><div class="tw"><table class="t"><thead><tr><th>Matière</th><th class="c">Coef.</th><th class="c">Moyenne</th><th>Appréciation</th></tr></thead><tbody>${matLignes.map((l) => `<tr><td>${esc(l.matiere)}</td><td class="c">${l.coef}</td><td class="c">${fmt2(l.moy)}</td><td>${ap(l.moy)}</td></tr>`).join("") || `<tr><td colspan="4" class="mut">Aucune note enregistrée.</td></tr>`}</tbody></table></div></div>`}
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Absences et retards</h3>${abs.length ? `<ul>${abs.slice(0, 30).map((p) => `<li>${dt(p.date)} — ${esc(p.statut)}${p.motif ? " (" + esc(p.motif) + ")" : ""}</li>`).join("")}</ul>` : `<p class="mut">Aucune absence enregistrée.</p>`}</div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Situation financière</h3>${fi.configure ? `<p>Frais de l'année : <b>${mny(fi.brut)}</b>${fi.rm.total ? ` · Remises/bourses : <b>− ${mny(fi.rm.total)}</b>` : ""}${fi.rep.solde ? ` · Solde antérieur : <b>${mny(fi.rep.solde)}</b>` : ""}${fi.rep.avoir ? ` · Avoir : <b>− ${mny(fi.rep.avoir)}</b>` : ""}<br>Net à payer : <b>${mny(fi.net)}</b> · Payé : <b>${mny(fi.paye)}</b> · <b>Reste : ${mny(fi.reste)}</b></p>
      <div class="tw"><table class="t"><thead><tr><th>Échéance</th><th>Date limite</th><th class="r">Montant</th></tr></thead><tbody>${fi.ech.map((y) => `<tr><td>${esc(y.libelle || "")}</td><td>${dt(y.date)}</td><td class="r">${mny(y.montant)}</td></tr>`).join("")}</tbody></table></div>` : `<p class="mut">L'échéancier de la classe n'est pas encore publié.</p>`}</div>
    ${(d.paiements || []).length ? `<div class="card" style="margin-top:12px"><h3 style="margin-top:0">Mes paiements en ligne</h3>${d.paiements.map((x) => `<div style="display:flex;justify-content:space-between;gap:8px;border-bottom:1px solid var(--line);padding:6px 0"><span>${dt(x.date)} — <b>${mny(x.montant)}</b></span><span class="pill ${x.statut === "PAYE" ? "actif" : x.statut === "ECHEC" ? "suspendu" : "essai"}">${x.statut === "PAYE" ? "Payé — reçu à retirer à l'école" : x.statut === "ECHEC" ? "Échec" : "En cours de confirmation"}</span></div>`).join("")}</div>` : ""}
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">Mes demandes à l'école</h3>${d.demandes.length ? d.demandes.slice().reverse().map((x) => `<div style="border-bottom:1px solid var(--line);padding:8px 0"><b>${esc(x.type)}</b> — ${dt(x.date)} <span class="pill ${x.statut === "Traité" ? "ok" : "essai"}">${esc(x.statut)}</span><br>${esc(x.message)}${x.reponse ? `<div style="margin-top:6px;padding:8px;border-left:3px solid var(--g)"><b>Réponse de l'école :</b> ${esc(x.reponse)}</div>` : ""}</div>`).join("") : `<p class="mut">Aucune demande envoyée.</p>`}</div>`);
});
const fmt2 = (n) => (Math.round(Number(n) * 100) / 100).toLocaleString("fr-FR");

/* ======================================================================
   TABLEAU DE BORD DIRECTION + ASSISTANT INTELLIGENT (moteur local, aucune API externe)
   L'assistant lit uniquement les collections que le rôle de l'utilisateur peut lire.
   ====================================================================== */
const COLLS_AN = ["eleves", "classes", "matieres", "notes", "presences", "discipline", "finances", "remises", "depenses", "stocks", "personnel", "enseignants", "conges", "preinscriptions", "portail", "contrats"];
const nrm = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const canR = (c) => !!(ST.perms[c] && ST.perms[c].read);
async function chargerTout(e) {
  const DAT = {}; const cycles = e.cycles.filter((c) => c.acces);
  await Promise.all(cycles.map(async (c) => { DAT[c.cycle] = {}; const noms = COLLS_AN.filter(canR); if (API.dataGetMulti) { try { const M = await API.dataGetMulti(c.cycle, noms); noms.forEach((k) => { if (M[k]) DAT[c.cycle][k] = M[k].payload.filter((x) => !x._del); }); return; } catch (_) { /* repli */ } } await Promise.all(noms.map(async (k) => { try { DAT[c.cycle][k] = (await API.dataGet(c.cycle, k)).payload.filter((x) => !x._del); } catch (_) { /* refus : collection ignorée */ } })); }));
  return DAT;
}
function sitEleve(x, fin, remises, today) {
  const cfg = fin.find((k) => k.kind === "frais_classe" && nm(k.classe) === nm(x.classe)), ech = cfg ? cfg.echeances : [], brut = ech.reduce((a, y) => a + nz(y.montant), 0), rm = remiseDe(x.nom, brut, remises), rep = reportDe(x.nom, fin), f = brut ? (brut - rm.total) / brut : 1;
  const net = Math.max(0, brut - rm.total + rep.solde - rep.avoir), du = Math.max(0, Math.round(ech.filter((y) => y.date <= today).reduce((a, y) => a + nz(y.montant), 0) * f) + rep.solde - rep.avoir);
  const paye = Math.max(0, fin.filter((r) => !r.kind && r.type === "recu" && !r.annule && String(r.statut || "").toUpperCase() !== "ANNULE" && nm(r.eleve) === nm(x.nom)).reduce((a, r) => a + nz(r.montant), 0) - rep.paye);
  return { configure: !!cfg, brut, net, paye, reste: Math.max(0, net - paye), retard: Math.max(0, du - paye), du };
}
function analyser(e, cy, d) {
  const ps = nz(e.ecole.echelle_note_passage) || 10, mx = nz(e.ecole.echelle_note_max) || 20, today = aujourdhui(), R = { cy, ok: {} };
  const el = (d.eleves || []).filter((x) => !x.kind && !x.archive); R.eleves = el; R.ok.eleves = !!d.eleves;
  R.effectif = el.length; R.f = el.filter((x) => x.sexe === "F").length; R.m = el.filter((x) => x.sexe === "M").length;
  const fin = d.finances || [], rem = d.remises || []; R.ok.finances = !!d.finances;
  R.fin = el.map((x) => ({ x, ...sitEleve(x, fin, rem, today) })); R.recettes = fin.filter((r) => !r.kind && (r.type === "recu" || r.type === "Recette") && !r.annule && String(r.statut || "").toUpperCase() !== "ANNULE").reduce((a, r) => a + nz(r.montant), 0);
  R.reste = R.fin.reduce((a, r) => a + r.reste, 0); R.retard = R.fin.reduce((a, r) => a + r.retard, 0);
  if (d.finances) { R.treso = tresoData(fin, d.depenses || [], d.personnel || []); R.okTreso = !!d.depenses; R.caisse = R.treso.filter((x) => x.compte === "Caisse").reduce((a, x) => a + x.entree - x.sortie, 0); R.banque = R.treso.filter((x) => x.compte === "Banque").reduce((a, x) => a + x.entree - x.sortie, 0); R.charges = R.treso.filter((x) => x.sortie && x.cat !== "Virement").reduce((a, x) => a + x.sortie, 0); }
  R.ok.notes = !!(d.notes && d.matieres);
  R.moy = R.ok.notes ? el.map((x) => ({ x, m: moyennesEleve(x.nom, d.notes, d.matieres, "A").moyenne })).filter((r) => r.m !== null) : [];
  R.reussite = R.moy.length ? Math.round(100 * R.moy.filter((r) => r.m >= ps).length / R.moy.length) : null;
  R.abs = (d.presences || []).filter((p) => p.statut === "Absent" || p.statut === "Justifié"); R.ok.presences = !!d.presences;
  const nAbs = (n) => R.abs.filter((p) => nm(p.eleve) === nm(n)).length, nDis = (n) => (d.discipline || []).filter((p) => nm(p.eleve) === nm(n)).length;
  R.risque = el.map((x) => { const mo = (R.moy.find((r) => r.x.id === x.id) || {}).m, a = nAbs(x.nom), di = nDis(x.nom), motifs = []; let s = 0;
    if (mo != null && mo < ps) { s += 2; motifs.push(`moyenne ${fmt2(mo)}/${mx}`); } else if (mo != null && mo < ps * 1.15) { s += 1; motifs.push(`moyenne fragile (${fmt2(mo)})`); }
    if (a >= 5) { s += 2; motifs.push(`${a} absences`); } else if (a >= 3) { s += 1; motifs.push(`${a} absences`); }
    if (di >= 2) { s += 1; motifs.push(`${di} incidents disciplinaires`); } return { x, s, motifs, a, di, m: mo }; }).filter((r) => r.s >= 2).sort((a, b) => b.s - a.s);
  R.stocksBas = stockDe(d.stocks || []).filter((a) => a.alerte);
  // prévision d'impayés : part probable non recouvrée = reste × probabilité selon le taux de paiement déjà observé
  R.prev = R.fin.filter((r) => r.reste > 0).map((r) => { const taux = r.du ? Math.min(1, r.paye / r.du) : 1, p = taux >= 0.9 ? 0.1 : taux >= 0.6 ? 0.3 : taux >= 0.3 ? 0.55 : 0.8; return { ...r, p, att: Math.round(r.reste * p) }; });
  R.prevTotal = R.prev.reduce((a, r) => a + r.att, 0);
  return R;
}
const lstEleves = (L, f, n = 8) => `<ul style="margin:6px 0 0 18px">${L.slice(0, n).map((r) => `<li>${f(r)}</li>`).join("")}</ul>${L.length > n ? `<small class="mut">… et ${L.length - n} autre(s)</small>` : ""}`;
const refus = (c) => `Votre rôle n'a pas accès à « ${esc(c)} » : je ne peux pas répondre à cette question. Adressez-vous au directeur pour obtenir ce droit.`;
async function assistantRepondre(q, e, DAT) {
  const n = nrm(q), A = Object.entries(DAT).map(([cy, d]) => analyser(e, cy, d)), multi = A.length > 1, mx = nz(e.ecole.echelle_note_max) || 20, ps = nz(e.ecole.echelle_note_passage) || 10;
  const tag = (R) => (multi ? ` <small class="mut">(${esc(CYC_LIB[R.cy])})</small>` : ""), M = (v) => money(v, e);
  const has = (re) => re.test(n), need = (...c) => c.find((k) => !canR(k));
  const toutes = (f) => A.flatMap((R) => f(R).map((x) => ({ ...x, R })));
  if (!A.length) return "Aucun cycle actif n'est accessible.";
  // — recherche d'un élève ou d'une classe cités dans la question
  const eleves = A.flatMap((R) => R.eleves.map((x) => ({ x, R }))), toks = (s) => nrm(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 3);
  const qt = new Set(toks(q)); let cand = eleves.map((o) => ({ ...o, sc: toks(o.x.nom).filter((t) => qt.has(t)).length })).filter((o) => o.sc > 0);
  const best = cand.length ? Math.max(...cand.map((o) => o.sc)) : 0; cand = cand.filter((o) => o.sc === best);
  const classes = [...new Set(A.flatMap((R) => R.eleves.map((x) => x.classe).filter(Boolean)))].filter((c) => n.includes(nrm(c))).sort((a, b) => b.length - a.length);
  const cl = classes[0];
  if (has(/\b(bonjour|salut|bonsoir|coucou)\b/) && n.length < 20) return "Bonjour ! Posez-moi une question sur vos données : effectifs, impayés, trésorerie, résultats, élèves à risque, stocks…";
  if (has(/aide|que sais-tu|que peux-tu|capable|comment (ca )?marche|exemples?/)) return `Je réponds à partir de <b>vos données réelles</b>, dans la limite de vos droits :<ul style="margin:6px 0 0 18px"><li>« Combien d'élèves en ${esc(cl || "6e A")} ? »</li><li>« Qui a des impayés ? » · « Prévision des impayés »</li><li>« Quel est le solde de la caisse et de la banque ? » · « Dépenses du mois »</li><li>« Taux de réussite » · « Meilleurs élèves »</li><li>« Quels élèves sont à risque de décrochage ? »</li><li>« Notes de ${esc(((eleves[0] || {}).x || { nom: "Awa Traoré" }).nom)} » · « Absences de … »</li><li>« Stocks à réapprovisionner » · « Masse salariale »</li></ul>`;
  // — élève identifié
  if (cand.length === 1 && !has(/impay.*(classe|tous|liste)|combien d.eleves/)) { const { x, R } = cand[0], d = DAT[R.cy], out = [`<b>${esc(x.nom)}</b> — classe ${esc(x.classe || "—")}${x.matricule ? `, matricule ${esc(x.matricule)}` : ""}${tag(R)}`];
    if (R.ok.notes) { const m = moyennesEleve(x.nom, d.notes, d.matieres, "A"); out.push(m.moyenne == null ? "Notes : aucune note enregistrée." : `Moyenne générale : <b>${fmt2(m.moyenne)} / ${mx}</b> (${apprec(m.moyenne, mx, ps)}). ${(() => { const f = m.lignes.slice().sort((a, b) => a.moy - b.moy)[0], g = m.lignes.slice().sort((a, b) => b.moy - a.moy)[0]; return m.lignes.length > 1 ? `Point fort : ${esc(g.matiere)} (${fmt2(g.moy)}) · à renforcer : ${esc(f.matiere)} (${fmt2(f.moy)}).` : ""; })()}`); }
    if (R.ok.presences) { const a = R.abs.filter((p) => nm(p.eleve) === nm(x.nom)).length; out.push(`Absences enregistrées : <b>${a}</b>.`); }
    if (R.ok.finances) { const f = R.fin.find((r) => r.x.id === x.id); if (f && f.configure) out.push(`Situation financière : net à payer ${M(f.net)}, payé ${M(f.paye)}, <b>reste ${M(f.reste)}</b>${f.retard ? ` (dont ${M(f.retard)} en retard)` : ""}.`); }
    const rk = R.risque.find((r) => r.x.id === x.id); if (rk) out.push(`⚠ Élève à surveiller : ${rk.motifs.join(", ")}.`);
    return out.join("<br>"); }
  if (cand.length > 1 && cand.length <= 6 && best >= 1 && !has(/combien|taux|total|liste/)) return `Plusieurs élèves correspondent : ${cand.map((o) => `<b>${esc(o.x.nom)}</b> (${esc(o.x.classe || "—")})`).join(", ")}. Précisez le nom complet.`;
  // — effectifs
  if (has(/combien.*(eleve|inscrit)|effectif|nombre d.eleves/)) { const k = need("eleves"); if (k) return refus(k);
    if (cl) { const L = eleves.filter((o) => nm(o.x.classe) === nm(cl)); return `La classe <b>${esc(cl)}</b> compte <b>${L.length}</b> élève(s) (${L.filter((o) => o.x.sexe === "F").length} filles, ${L.filter((o) => o.x.sexe === "M").length} garçons).`; }
    const par = {}; eleves.forEach((o) => { par[o.x.classe || "—"] = (par[o.x.classe || "—"] || 0) + 1; });
    return `L'école compte <b>${eleves.length}</b> élève(s) : ${A.reduce((a, R) => a + R.f, 0)} filles et ${A.reduce((a, R) => a + R.m, 0)} garçons.${multi ? "<br>" + A.map((R) => `${esc(CYC_LIB[R.cy])} : ${R.effectif}`).join(" · ") : ""}${lstEleves(Object.entries(par).sort((a, b) => b[1] - a[1]), ([c, v]) => `${esc(c)} : ${v}`, 12)}`; }
  // — prévisions d'impayés
  if (has(/prevision|previsi|projection|risque d.impay|recouvrement probable/)) { const k = need("finances", "eleves"); if (k) return refus(k);
    const P = toutes((R) => R.prev).sort((a, b) => b.att - a.att); return `Estimation du non-recouvrement probable d'ici la fin de l'année : <b>${M(P.reduce((a, r) => a + r.att, 0))}</b> sur ${M(P.reduce((a, r) => a + r.reste, 0))} restant dû (méthode : taux de paiement observé de chaque famille).${lstEleves(P, (r) => `${esc(r.x.nom)} (${esc(r.x.classe || "")}) — reste ${M(r.reste)}, risque ${Math.round(r.p * 100)} %`)}`; }
  // — impayés
  if (has(/impay|retard.*(paiement|frais|scolarite)|arrier|reste a payer|doivent|redevable|n.a pas paye|pas paye/)) { const k = need("finances", "eleves"); if (k) return refus(k);
    let L = toutes((R) => R.fin.filter((r) => r.configure && r.reste > 0)); if (cl) L = L.filter((r) => nm(r.x.classe) === nm(cl)); const ret = L.filter((r) => r.retard > 0).sort((a, b) => b.retard - a.retard);
    return `<b>${ret.length}</b> élève(s) en retard de paiement${cl ? " en " + esc(cl) : ""} (retard cumulé <b>${M(ret.reduce((a, r) => a + r.retard, 0))}</b>) ; reste total à recouvrer : <b>${M(L.reduce((a, r) => a + r.reste, 0))}</b>.${lstEleves(ret, (r) => `${esc(r.x.nom)} (${esc(r.x.classe || "")}) — retard ${M(r.retard)}${r.x.tel ? ", " + esc(r.x.tel) : ""}`, 10)}`; }
  // — trésorerie
  if (has(/caisse|banque|tresor|solde/)) { const k = need("depenses", "finances"); if (k) return refus(k);
    return A.map((R) => `${multi ? esc(CYC_LIB[R.cy]) + " — " : ""}Caisse : <b>${M(R.caisse || 0)}</b> · Banque : <b>${M(R.banque || 0)}</b> · Total : <b>${M((R.caisse || 0) + (R.banque || 0))}</b>`).join("<br>"); }
  if (has(/depense|charge|decaissement|salaire.*pay|loyer/)) { const k = need("depenses"); if (k) return refus(k);
    const ch = {}; A.forEach((R) => (R.treso || []).filter((x) => x.sortie && x.cat !== "Virement").forEach((x) => { ch[x.cat] = (ch[x.cat] || 0) + x.sortie; })); const tot = Object.values(ch).reduce((a, b) => a + b, 0);
    return `Charges enregistrées : <b>${M(tot)}</b>.${lstEleves(Object.entries(ch).sort((a, b) => b[1] - a[1]), ([c, v]) => `${esc(c)} : ${M(v)}`, 10)}`; }
  if (has(/recette|encaiss|chiffre d.affaire|paiements? recu/)) { const k = need("finances"); if (k) return refus(k); return `Encaissements validés : <b>${M(A.reduce((a, R) => a + R.recettes, 0))}</b>.`; }
  // — résultats
  if (has(/reussite|admis|resultat|pourcentage de reussite/)) { const k = need("notes", "eleves"); if (k) return refus(k); return A.filter((R) => R.reussite !== null).map((R) => `${multi ? esc(CYC_LIB[R.cy]) + " : " : ""}taux de réussite <b>${R.reussite} %</b> (${R.moy.filter((r) => r.m >= ps).length} élèves sur ${R.moy.length} ont une moyenne annuelle ≥ ${ps})`).join("<br>") || "Aucune note enregistrée pour calculer un taux de réussite."; }
  if (has(/meilleur|major|premier|classement|top/)) { const k = need("notes", "eleves"); if (k) return refus(k); let L = toutes((R) => R.moy.map((r) => ({ x: r.x, m: r.m }))); if (cl) L = L.filter((r) => nm(r.x.classe) === nm(cl)); L.sort((a, b) => b.m - a.m);
    return L.length ? `Meilleurs résultats${cl ? " en " + esc(cl) : ""} :${lstEleves(L, (r) => `${esc(r.x.nom)} (${esc(r.x.classe || "")}) — ${fmt2(r.m)} / ${mx}`, 5)}` : "Aucune moyenne disponible."; }
  if (has(/decroch|risque|difficulte|surveill|fragile|en echec/)) { const k = need("eleves"); if (k) return refus(k); const L = toutes((R) => R.risque).sort((a, b) => b.s - a.s);
    return L.length ? `<b>${L.length}</b> élève(s) à surveiller (croisement notes, absences, discipline) :${lstEleves(L, (r) => `${esc(r.x.nom)} (${esc(r.x.classe || "")}) — ${r.motifs.join(", ")}`, 10)}` : "Aucun élève ne présente de signal de décrochage avec les données actuelles."; }
  if (has(/absen|retard/)) { const k = need("presences"); if (k) return refus(k); const par = {}; A.forEach((R) => R.abs.forEach((p) => { par[p.eleve] = (par[p.eleve] || 0) + 1; })); const L = Object.entries(par).sort((a, b) => b[1] - a[1]);
    return `<b>${A.reduce((a, R) => a + R.abs.length, 0)}</b> absence(s) enregistrée(s).${lstEleves(L, ([k2, v]) => `${esc(k2)} : ${v}`, 6)}`; }
  if (has(/stock|fourniture|reapprovision|seuil/)) { const k = need("stocks"); if (k) return refus(k); const L = toutes((R) => R.stocksBas); return L.length ? `<b>${L.length}</b> article(s) au seuil minimum :${lstEleves(L, (a) => `${esc(a.nom)} : ${fmt(a.stock)} ${esc(a.unite || "")} (seuil ${fmt(a.seuil)})`)}` : "Tous les stocks sont au-dessus de leur seuil minimum."; }
  if (has(/masse salariale|salaire|paie|enseignant|personnel/)) { const k = need("personnel"); if (k) return refus(k); const staff = A.flatMap((R) => [...(DAT[R.cy].enseignants || []), ...(DAT[R.cy].personnel || []).filter((x) => !x.kind)]);
    return `Effectif du personnel : <b>${staff.length}</b> (dont ${A.reduce((a, R) => a + (DAT[R.cy].enseignants || []).length, 0)} enseignants). Masse salariale mensuelle de base : <b>${M(staff.reduce((a, x) => a + nz(x.salaire), 0))}</b>.`; }
  if (has(/preinscri|nouvelles demandes|demandes/)) { const L = A.flatMap((R) => (DAT[R.cy].preinscriptions || []).filter((x) => x.statut === "Nouvelle")), P = A.flatMap((R) => (DAT[R.cy].portail || []).filter((x) => x.statut === "Nouveau")); if (!canR("preinscriptions") && !canR("portail")) return refus("preinscriptions"); return `${L.length} préinscription(s) à traiter et ${P.length} demande(s) de familles non traitée(s).`; }
  if (has(/discipline|incident|sanction/)) { const k = need("discipline"); if (k) return refus(k); const L = A.flatMap((R) => DAT[R.cy].discipline || []); return `${L.length} incident(s) enregistré(s).${lstEleves(L.slice().reverse(), (x) => `${esc(x.eleve)} — ${esc(x.type || "")} (${dt(x.date)})`, 5)}`; }
  if (cl) { const k = need("eleves"); if (k) return refus(k); const L = eleves.filter((o) => nm(o.x.classe) === nm(cl)); return `Classe <b>${esc(cl)}</b> : ${L.length} élève(s).${lstEleves(L, (o) => esc(o.x.nom), 8)}`; }
  return "Je n'ai pas compris cette question. Essayez : « Combien d'élèves ? », « Qui a des impayés ? », « Solde de la caisse », « Taux de réussite », « Élèves à risque » ou « Notes de [nom d'un élève] ». Écrivez « aide » pour la liste complète.";
}
/* Appréciation automatique du conseil de classe (bulletins) */
function appreciationAuto(x, D, e, per, n) {
  const mx = nz(e.ecole.echelle_note_max) || 20, ps = nz(e.ecole.echelle_note_passage) || 10, m = x.moyenne; if (m === null || m === undefined) return "";
  const abs = D.presences.filter((p) => nm(p.eleve) === nm(x.e.nom) && p.statut !== "Retard" && p.statut !== "Justifié").length, L = x.lignes.slice().sort((a, b) => b.moy - a.moy), fort = L[0], faible = L[L.length - 1];
  let t = m / mx >= .8 ? "Résultats excellents : félicitations du conseil de classe." : m / mx >= .7 ? "Très bon trimestre, travail sérieux et régulier." : m / mx >= .6 ? "Bon travail d'ensemble ; poursuivre les efforts." : m >= ps ? "Résultats satisfaisants mais fragiles ; il faut consolider." : "Résultats insuffisants : un travail soutenu et un suivi à la maison sont nécessaires.";
  if (L.length > 1 && fort.moy / mx >= .6) t += ` Points forts : ${fort.matiere}.`; if (L.length > 1 && faible.moy < ps) t += ` À renforcer : ${faible.matiere}.`; if (abs >= 3) t += ` Assiduité à améliorer (${abs} absences).`;
  return t;
}
{ const orig = bulletinHTML; bulletinHTML = function (e, D, x, classe, per, n) { const h = orig(e, D, x, classe, per, n), t = appreciationAuto(x, D, e, per, n); if (!t) return h; const i = h.lastIndexOf("</section>"); return i < 0 ? h : h.slice(0, i) + `<p style="margin:10px 0 0;border:1px solid #bbb;padding:8px;font-size:12.5px"><b>Appréciation du conseil de classe :</b> ${esc(t)}</p>` + h.slice(i); }; }

/* ---------- Page « Tableau de bord » ---------- */
let AST = { log: [], DAT: null };
addRoute("app", /^\/app\/tableau$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.tableau; if (!(P && P.read)) return go("/app");
  const DAT = await chargerTout(e); AST.DAT = DAT; const A = Object.entries(DAT).map(([cy, d]) => analyser(e, cy, d)), M = (v) => money(v, e), sum = (f) => A.reduce((a, R) => a + (f(R) || 0), 0);
  const okF = canR("finances"), okE = canR("eleves"), okN = canR("notes"), okD = canR("depenses");
  const alertes = [];
  A.forEach((R) => { const t = e.cycles.length > 1 ? ` (${CYC_LIB[R.cy]})` : "";
    if (okF && R.retard > 0) alertes.push(["alert", `${R.fin.filter((r) => r.retard > 0).length} élève(s) en retard de paiement — ${M(R.retard)}${t}`, "/app/frais"]);
    if (R.stocksBas.length) alertes.push(["grid", `${R.stocksBas.length} article(s) de stock au seuil minimum${t}`, "/app/stocks"]);
    if (R.risque.length) alertes.push(["users", `${R.risque.length} élève(s) à risque de décrochage${t}`, null, "à risque"]);
    const pi = (DAT[R.cy].preinscriptions || []).filter((x) => x.statut === "Nouvelle").length; if (pi) alertes.push(["mail", `${pi} préinscription(s) à traiter${t}`, "/app/a/SERVICES/preinscriptions"]);
    const po = (DAT[R.cy].portail || []).filter((x) => x.statut === "Nouveau").length; if (po) alertes.push(["mail", `${po} demande(s) de familles non traitée(s)${t}`, "/app/a/SERVICES/portail"]);
    const cg = (DAT[R.cy].conges || []).filter((x) => x.statut === "Demandé").length; if (cg) alertes.push(["clock", `${cg} demande(s) de congé en attente${t}`, "/app/a/PERSONNEL/conges"]); });
  if (okD && A.some((R) => R.okTreso && (R.caisse + R.banque) < 0)) alertes.push(["alert", "Trésorerie négative : vérifiez les dépenses et les encaissements", "/app/tresorerie"]);
  let ano = []; if (canR("controle_interne")) { try { ano = (await API.ctlAnomalies()).filter((a) => !a.traite_le && a.statut !== "TRAITEE" && a.statut !== "TRAITÉE" && !a.traitee); } catch (_) { /* droit insuffisant */ } }
  if (ano.length) alertes.push(["shield", `${ano.length} anomalie(s) de contrôle interne à examiner`, "/app/controle"]);
  const par = {}; A.forEach((R) => R.eleves.forEach((x) => { par[x.classe || "—"] = (par[x.classe || "—"] || 0) + 1; })); const maxC = Math.max(1, ...Object.values(par));
  ACT["as-ask"] = async (el) => { const inp = $("#asq"), q = (el && el.dataset.q) || inp.value.trim(); if (!q) return; inp.value = ""; AST.log.push({ q, r: "…" }); drawLog(); const r = await assistantRepondre(q, e, AST.DAT); AST.log[AST.log.length - 1].r = r; drawLog(); };
  const drawLog = () => { const box = $("#asl"); if (!box) return; box.innerHTML = AST.log.map((x) => `<div class="as-q">${esc(x.q)}</div><div class="as-r">${x.r}</div>`).join(""); box.scrollTop = box.scrollHeight; };
  ACT["tb-export"] = () => { const blob = new Blob([JSON.stringify({ ecole: e.ecole.nom_ecole, export: new Date().toISOString(), donnees: DAT }, null, 1)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `donnees_${(e.ecole.nom_ecole || "ecole").replace(/[^\w]+/g, "_")}_${aujourdhui()}.json`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); API.journaliserImpression("tableau", "Export des données", CY_SEL || Object.keys(DAT)[0]).catch(() => {}); toast("Export téléchargé (limité aux données que vous pouvez lire)", "ok"); };
  ACT["tb-risque"] = () => { const L = A.flatMap((R) => R.risque); printSchool(e, "Élèves à risque de décrochage", `<table class="t"><thead><tr><th>Élève</th><th>Classe</th><th>Signaux</th></tr></thead><tbody>${L.map((r) => `<tr><td>${esc(r.x.nom)}</td><td>${esc(r.x.classe || "")}</td><td>${esc(r.motifs.join(", "))}</td></tr>`).join("")}</tbody></table>`); };
  const sug = ["Combien d'élèves ?", "Qui a des impayés ?", "Prévision des impayés", "Solde de la caisse et de la banque", "Taux de réussite", "Élèves à risque de décrochage", "Stocks à réapprovisionner", "aide"].filter((s) => !(/impay|Prévision/.test(s) && !okF) );
  shellEcole(e, "tableau", "Tableau de bord", `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px"><button class="btn line" data-act="tb-export">${ic("download")} Exporter mes données</button>${okE ? `<button class="btn line" data-act="tb-risque" ${A.some((R) => R.risque.length) ? "" : "disabled"}>${ic("print")} Liste des élèves à risque</button>` : ""}</div>
    ${kpis(...[okE ? kpi("Effectif", sum((R) => R.effectif), `${sum((R) => R.f)} filles · ${sum((R) => R.m)} garçons`) : "", okF ? kpi("Encaissé", M(sum((R) => R.recettes))) : "", okF && okE ? kpi("Reste à recouvrer", M(sum((R) => R.reste)), `dont ${M(sum((R) => R.retard))} en retard`) : "", okD ? kpi("Trésorerie", M(sum((R) => (R.caisse || 0) + (R.banque || 0))), `Caisse ${M(sum((R) => R.caisse))} · Banque ${M(sum((R) => R.banque))}`) : "", okD ? kpi("Charges", M(sum((R) => R.charges))) : "", okN ? kpi("Taux de réussite", A.some((R) => R.reussite !== null) ? Math.round(A.filter((R) => R.reussite !== null).reduce((a, R) => a + R.reussite, 0) / A.filter((R) => R.reussite !== null).length) + " %" : "—") : ""].filter(Boolean))}
    ${chartsDirection(e, A, { eleves: okE, finances: okF, notes: okN })}
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:12px">
      <div class="card"><h3 style="margin-top:0">${ic("bell")} Alertes de l'Assistant</h3>${alertes.length ? alertes.map(([i, t, to, k]) => (to ? `<a class="alr" href="#${to}">${ic(i, 16)} ${esc(t)}</a>` : `<a class="alr" href="#" data-act="as-ask" data-q="Élèves à risque de décrochage">${ic(i, 16)} ${esc(t)}</a>`)).join("") : `<p class="mut">Aucune alerte : tout est en ordre.</p>`}${okF && A.some((R) => R.prevTotal) ? `<p class="mut sm" style="margin-bottom:0">Prévision : environ ${M(sum((R) => R.prevTotal))} d'impayés probables en fin d'année.</p>` : ""}</div>
</div>
    <div class="card" style="margin-top:12px"><h3 style="margin-top:0">${ic("search")} Assistant intelligent <span class="pill essai">local · sans API externe</span></h3><p class="mut sm" style="margin-top:0">Il répond sur vos données réelles, dans la limite des droits de votre rôle.</p>
      <div id="asl" class="as-log"></div><div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0">${sug.map((s) => `<button class="btn sm line" data-act="as-ask" data-q="${esc(s)}">${esc(s)}</button>`).join("")}</div>
      <form id="asf" style="display:flex;gap:8px;flex-wrap:wrap"><input id="asq" style="flex:1;min-width:0" placeholder="Posez votre question…" autocomplete="off"><button class="btn" type="submit">Demander</button></form></div>`);
  $("#asf").addEventListener("submit", (ev) => { ev.preventDefault(); ACT["as-ask"](null); });
  drawLog();
});
