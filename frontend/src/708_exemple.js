/* ======================================================================
   LOT 21 — Données d'exemple (supprimables en un clic) et guides des modules vides.
   Les éléments d'exemple portent tous  _demo:true  : « Supprimer » ne retire QUE ceux-là.
   Volontairement aucune donnée financière ni comptable (pas d'écritures à nettoyer ensuite).
   ====================================================================== */
const EX_COLLS = ["classes", "matieres", "enseignants", "eleves", "notes", "presences"];
const exId = () => "dm_" + Math.random().toString(36).slice(2, 10);

async function exempleEtat(cy) {
  let n = 0, demo = 0;
  try { const el = (await API.dataGet(cy, "eleves")).payload.filter((x) => x && !x._del); demo = el.filter((x) => x._demo).length; n = el.length - demo; } catch (_) { return null; }
  return { reels: n, demo };
}

function exempleJeu() {
  const classes = [["6ème A", "6ème"], ["7ème B", "7ème"], ["9ème A", "9ème"]].map(([nom, niveau]) => ({ id: exId(), _demo: true, nom, niveau }));
  const matieres = [["Mathématiques", 4], ["Français", 4], ["Sciences", 2], ["Histoire-Géographie", 2], ["Anglais", 2]].map(([nom, coef]) => ({ id: exId(), _demo: true, nom, coef }));
  const enseignants = [["Moussa Diallo", "Mathématiques"], ["Aïssata Traoré", "Français"], ["Lassina Coulibaly", "Sciences"]].map(([nom, matiere], i) => ({ id: exId(), _demo: true, nom, matiere, tel: "+2237600" + String(1000 + i), statut: "Permanent" }));
  const noms = ["Aminata Sidibé", "Bakary Koné", "Nana Diarra", "Seydou Maïga", "Rokia Cissé", "Issa Togola", "Salimata Berthé", "Lassana Doumbia", "Mariam Sylla", "Oumar Samaké", "Kadiatou Fofana", "Mamadou Daou", "Assitan Tangara", "Boubacar Kanté", "Fatoumata Haïdara", "Moussa Keïta", "Awa Coulibaly", "Drissa Traoré", "Djénéba Touré", "Adama Sangaré", "Hawa Diakité", "Modibo Dembélé", "Bintou Camara", "Souleymane Bagayoko"];
  const an = String(new Date().getFullYear());
  const eleves = noms.map((nom, i) => ({ id: exId(), _demo: true, nom, sexe: i % 2 ? "M" : "F", classe: classes[i % 3].nom, matricule: "EX-" + an + "-" + String(i + 1).padStart(3, "0"), tuteur: "Parent de " + nom.split(" ")[0], tel: "+22370" + String(20000 + i).slice(-5) }));
  let g = 11; const rnd = () => { g = (g * 9301 + 49297) % 233280; return g / 233280; };
  const notes = []; eleves.forEach((e) => { const niv = 8 + rnd() * 8; ["T1", "T2"].forEach((periode) => matieres.forEach((m) => notes.push({ id: exId(), _demo: true, eleve: e.nom, matiere: m.nom, periode, note: Math.max(4, Math.min(19, Math.round((niv + (rnd() * 6 - 3)) * 2) / 2)) }))); });
  const presences = []; const d0 = new Date(); let jours = 0;
  for (let k = 1; jours < 5 && k < 14; k++) { const d = new Date(d0.getTime() - k * 86400000); if (d.getDay() === 0 || d.getDay() === 6) continue; jours++; const iso = d.toISOString().slice(0, 10);
    eleves.forEach((e) => { const r = rnd(); if (r < 0.1) presences.push({ id: exId(), _demo: true, date: iso, classe: e.classe, eleve: e.nom, statut: "Absent", motif: "" }); else if (r < 0.15) presences.push({ id: exId(), _demo: true, date: iso, classe: e.classe, eleve: e.nom, statut: "Retard", motif: "" }); }); }
  return { classes, matieres, enseignants, eleves, notes, presences };
}

async function exempleCharger(cy) {
  const st = await exempleEtat(cy); if (!st || st.reels > 0 || st.demo > 0) throw new Error("Les données d'exemple ne se chargent que dans une école encore vide.");
  const jeu = exempleJeu(), M = await API.dataGetMulti(cy, EX_COLLS);   // lectures groupées puis enregistrements en parallèle (beaucoup moins d'attente sur réseau lent)
  const res = await Promise.allSettled(EX_COLLS.map(async (c) => { const d = M[c] || { payload: [], version: 0 }; await API.dataSave(cy, c, [...d.payload.filter((x) => !x._demo), ...jeu[c]], d.version); return c; }));
  const ko = res.find((r) => r.status === "rejected");
  if (ko) { try { await exempleSupprimer(cy, res.filter((r) => r.status === "fulfilled").map((r) => r.value)); } catch (_) { /* nettoyage au mieux */ } throw ko.reason; }
  return jeu.eleves.length;
}

async function exempleSupprimer(cy, colls) {
  const noms = colls || EX_COLLS, M = await API.dataGetMulti(cy, noms);
  await Promise.all(noms.map(async (c) => { const d = M[c]; if (!d || !d.payload.some((x) => x && x._demo)) return; await API.dataSave(cy, c, d.payload.filter((x) => !(x && x._demo)), d.version); }));
}

/* Carte d'accueil : proposée au Directeur d'une école vide, ou rappel tant que des données d'exemple existent */
async function exempleCarte(e) {
  try {
    const P = ST.perms || {}; if (!e.profil || e.profil.role !== "DIRECTEUR" || !(P.eleves && P.eleves.create)) return;
    const c = (e.cycles || []).find((x) => x.cycle === "FONDAMENTAL" && x.acces); if (!c) return;
    const st = await exempleEtat(c.cycle); if (!st) return;
    const host = document.querySelector(".hello"); if (!host || document.getElementById("excard")) return;
    let html = "";
    if (st.demo > 0) html = `<div class="card" id="excard" style="margin:12px 0;border-left:4px solid #b8892b"><b>Données d'exemple actives</b> (${st.demo} élèves fictifs).<p class="mut sm" style="margin:6px 0 10px">Elles servent à découvrir le logiciel. Supprimez-les avant de saisir vos vraies données : seules les données d'exemple sont retirées.</p><button class="btn" data-act="ex-sup">Supprimer les données d'exemple</button></div>`;
    else if (st.reels === 0) html = `<div class="card" id="excard" style="margin:12px 0;border-left:4px solid #b8892b"><b>Votre école est encore vide.</b><p class="mut sm" style="margin:6px 0 10px">Pour voir le logiciel en action, chargez une petite école fictive (classes, élèves, notes, présences). Vous pourrez la supprimer en un clic. Aucune donnée financière n'est créée.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="ex-ch">Charger des données d'exemple</button><a class="btn line" href="#/app/a/SCOLARITE/classes">Commencer avec mes vraies données</a></div></div>`;
    if (html) host.insertAdjacentHTML("afterend", html);
    ACT["ex-ch"] = () => confirmBox("Charger une école fictive (3 classes, 24 élèves, notes, présences) ?", async () => { try { const n = await exempleCharger(c.cycle); toast(n + " élèves d'exemple chargés", "ok"); await route(); } catch (er) { toast(errMsg(er), "bad"); } });
    ACT["ex-sup"] = () => confirmBox("Supprimer toutes les données d'exemple ? Vos données réelles ne sont pas touchées.", async () => { try { await exempleSupprimer(c.cycle); toast("Données d'exemple supprimées", "ok"); await route(); } catch (er) { toast(errMsg(er), "bad"); } });
  } catch (_) { /* carte facultative */ }
}

/* Guides : un module vide explique par où commencer au lieu d'un tableau blanc */
const GUIDE_VIDE = {
  classes: "Commencez par créer vos classes (par exemple 6ème A, 7ème B). Elles servent ensuite pour les élèves, les notes et l'emploi du temps.",
  eleves: "Aucun élève pour l'instant. Ajoutez le premier, ou importez toute la liste depuis Excel en une seule fois.",
  matieres: "Ajoutez les matières enseignées avec leur coefficient. Elles seront proposées automatiquement dans les notes.",
  notes: "Aucune note saisie. Choisissez un élève, une matière et une période, puis entrez la note : les moyennes et bulletins se calculent tout seuls.",
  presences: "Aucune présence enregistrée. Utilisez « Faire l'appel » pour marquer toute une classe en quelques secondes.",
  enseignants: "Ajoutez vos enseignants avec leur matière et leur statut : ils serviront à l'emploi du temps et à la paie.",
  personnel: "Ajoutez les membres du personnel administratif et leur fonction.",
  finances: "Aucun encaissement enregistré. Ajoutez un reçu dès qu'un parent paie : le solde par élève se met à jour automatiquement.",
  depenses: "Aucune dépense enregistrée. Notez chaque sortie d'argent pour suivre le budget de l'école.",
};
function guideVide(coll, P, hasImport) {
  try {
    if (!P || !P.create) return;
    const tw = document.querySelector(".content .tw"); if (!tw || document.getElementById("gvide")) return;
    const t = GUIDE_VIDE[coll] || "Rien ici pour l'instant. Ajoutez le premier élément avec le bouton ci-dessous.";
    tw.insertAdjacentHTML("beforebegin", `<div class="card" id="gvide" style="margin:0 0 14px;text-align:center;padding:22px"><p style="margin:0 0 12px">${esc(t)}</p><div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap"><button class="btn" data-act="cy-add">${ic("plus")} Ajouter</button>${hasImport ? `<button class="btn line" data-act="im-open">${ic("upload")} Importer (Excel / CSV)</button>` : ""}</div></div>`);
  } catch (_) { /* guide facultatif */ }
}
