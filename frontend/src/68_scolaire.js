/* ======================================================================
   LOT 6 — Modules scolaires sur les collections par cycle (cycle_data)
   Présences, discipline, matières, emploi du temps, cahier de textes, examens, enseignants, personnel
   + élèves et notes enrichis (listes de choix, contrôles de saisie).
   ====================================================================== */
const f2 = (x) => { if (x === null || x === undefined || Number.isNaN(x)) return "—"; const k = Math.pow(10, typeof NOTATION !== "undefined" ? NOTATION.decimales : 2); return (Math.round(Number(x) * k) / k).toString().replace(".", ","); };   /* Lot 19 : nombre de décimales réglable (défaut 2) */
const aujourdhui = () => new Date().toISOString().slice(0, 10);
const nm = (s) => String(s || "").trim().toLowerCase();
const noms = (l, k = "nom") => [...new Set((l || []).map((x) => x[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), "fr"));
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
const PERIODES = [["T1", "Trimestre 1"], ["T2", "Trimestre 2"], ["T3", "Trimestre 3"]];
const anneeScolaire = () => { const d = new Date(), y = d.getFullYear(); return d.getMonth() >= 7 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };
const telecharger = (nom, texte, type = "application/json") => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([texte], { type })); a.download = nom; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
const hmin = (h) => { const [a, b] = String(h || "0:0").split(":").map(Number); return a * 60 + (b || 0); };

Object.assign(COLL, {
  eleves: { lib: "Élèves", needs: ["classes"], cols: [["matricule", "Matricule"], ["nom", "Nom complet"], ["sexe", "Sexe"], ["classe", "Classe"], ["naissance", "Naissance"], ["tuteur", "Parent / tuteur"], ["tel", "Téléphone"]],
    f: (cy, c) => [{ name: "nom", label: "Nom complet", required: true }, { name: "sexe", label: "Sexe", type: "select", options: [["F", "Féminin"], ["M", "Masculin"]] }, { name: "classe", label: "Classe", required: true, suggest: noms(c.classes) },
      { name: "naissance", label: "Date de naissance", type: "date" }, { name: "tuteur", label: "Parent / tuteur" }, { name: "tel", label: "Téléphone du parent", placeholder: "+223 …" }, { name: "matricule", label: "Matricule", hint: "Laissé vide : numéro automatique." }],
    finaliser: (v, l) => { const pris = new Set((Array.isArray(l) ? l : []).map((x) => String(x.matricule || "").trim().toLowerCase())); let n = (l.length || 0) + 1, mat = String(v.matricule || "").trim(); if (!mat || pris.has(mat.toLowerCase())) { mat = ""; do { mat = `${anneeScolaire().slice(0, 4)}-${String(n++).padStart(4, "0")}`; } while (pris.has(mat.toLowerCase())); } return { ...v, matricule: mat, qr: v.qr || cleQR() }; },     /* Lot 13 : matricule jamais en double + clé QR secrète propre à l'élève */
    validate: (v, l, c, e, orig) => (String(v.matricule || "").trim() && l.some((x) => String(x.matricule || "").trim().toLowerCase() === String(v.matricule).trim().toLowerCase()) ? "Ce matricule est déjà attribué à un autre élève : chaque élève doit avoir un matricule unique (il sert de code-barres et d'identifiant du portail)." : "")
      || (String(v.nom || "").trim() && !(orig && nm(orig.nom) === nm(v.nom)) && l.some((x) => nm(x.nom) === nm(v.nom)) ? "Un élève porte déjà exactement ce nom. Les notes, présences et paiements sont rattachés au nom : ajoutez un deuxième prénom, une initiale (ex. « Mamadou DIARRA B ») ou le prénom du père pour les distinguer." : ""),
    apres: async (avant, next, e, cy) => {   // Lot 21 : corriger l'orthographe d'un nom ne doit pas détacher ses notes, présences et paiements
      const ren = []; next.forEach((n) => { const a = avant.find((x) => x.id === n.id); if (a && String(a.nom || "").trim() && nm(a.nom) !== nm(n.nom)) ren.push([nm(a.nom), String(n.nom).trim()]); });
      if (ren.length) await renommerEleves(cy, new Map(ren));
    } },
  notes: { lib: "Notes", needs: ["eleves", "matieres"], cols: [["eleve", "Élève"], ["matiere", "Matière"], ["periode", "Période"], ["note", "Note /20"]],
    f: (cy, c) => [{ name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) }, { name: "matiere", label: "Matière", required: true, suggest: noms(c.matieres) }, { name: "periode", label: "Période", type: "select", options: PERIODES }, { name: "note", label: "Note /20", type: "number", min: 0, max: 20, required: true }],
    validate: (v, l, c, e) => (Number(v.note) < 0 || Number(v.note) > e.ecole.echelle_note_max ? `La note doit être comprise entre 0 et ${fmt(e.ecole.echelle_note_max)}.` : "") },
  presences: { lib: "Présences", needs: ["eleves", "classes"], cols: [["date", "Date"], ["classe", "Classe"], ["eleve", "Élève"], ["statut", "Statut"], ["motif", "Motif"]],
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "classe", label: "Classe", suggest: noms(c.classes) }, { name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) },
      { name: "statut", label: "Statut", type: "select", options: [["Absent", "Absent"], ["Retard", "Retard"], ["Justifié", "Absence justifiée"]] }, { name: "motif", label: "Motif / justificatif" }],
    toolbar: () => `<button class="btn line" data-act="pr-appel">${ic("check")} Faire l'appel</button>`,
    aide: "Seules les absences, retards et justifications sont enregistrés (les élèves présents ne sont pas listés). Utilisez « Faire l'appel » pour saisir toute une classe en quelques clics." },
  discipline: { lib: "Discipline", needs: ["eleves"], cols: [["date", "Date"], ["eleve", "Élève"], ["type", "Incident"], ["sanction", "Sanction"], ["description", "Description"]],
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "eleve", label: "Élève", required: true, suggest: noms(c.eleves) },
      { name: "type", label: "Incident", type: "select", options: ["Retards répétés", "Insolence", "Bagarre", "Absence injustifiée", "Fraude / triche", "Dégradation", "Autre"].map((x) => [x, x]) },
      { name: "sanction", label: "Sanction", type: "select", options: ["Avertissement", "Blâme", "Retenue", "Convocation des parents", "Exclusion temporaire", "Aucune"].map((x) => [x, x]) }, { name: "description", label: "Description", type: "textarea" }] },
  matieres: { lib: "Matières", needs: ["classes"], cols: [["nom", "Matière"], ["coef", "Coefficient"], ["niveau", "Niveau / classe"]],
    f: (cy, c) => [{ name: "nom", label: "Matière", required: true }, { name: "coef", label: "Coefficient", type: "number", min: 1, value: 1, required: true }, { name: "niveau", label: "Niveau / classe (facultatif)", suggest: noms(c.classes) }],
    validate: (v, l) => (l.some((x) => nm(x.nom) === nm(v.nom) && nm(x.niveau) === nm(v.niveau)) ? "Cette matière existe déjà." : (Number(v.coef) < 1 ? "Le coefficient doit être au moins 1." : "")) },
  edt: { lib: "Emplois du temps", needs: ["classes", "matieres", "enseignants"], cols: [["jour", "Jour"], ["debut", "Début"], ["fin", "Fin"], ["classe", "Classe"], ["matiere", "Matière"], ["enseignant", "Enseignant"], ["salle", "Salle"]],
    f: (cy, c) => [{ name: "jour", label: "Jour", type: "select", options: JOURS.map((j) => [j, j]) }, { name: "debut", label: "Début", type: "time", value: "08:00", required: true }, { name: "fin", label: "Fin", type: "time", value: "09:00", required: true },
      { name: "classe", label: "Classe", required: true, suggest: noms(c.classes) }, { name: "matiere", label: "Matière", required: true, suggest: noms(c.matieres) }, { name: "enseignant", label: "Enseignant", suggest: noms(c.enseignants) }, { name: "salle", label: "Salle" }],
    validate: (v, l) => {
      if (hmin(v.fin) <= hmin(v.debut)) return "L'heure de fin doit être après l'heure de début.";
      const c = l.find((x) => x.jour === v.jour && hmin(x.debut) < hmin(v.fin) && hmin(v.debut) < hmin(x.fin) && (nm(x.classe) === nm(v.classe) || (v.enseignant && nm(x.enseignant) === nm(v.enseignant)) || (v.salle && nm(x.salle) === nm(v.salle))));
      return c ? `Conflit d'horaire avec « ${c.matiere} » (${c.classe}, ${c.debut}–${c.fin}${c.enseignant ? ", " + c.enseignant : ""}) : même classe, enseignant ou salle.` : "";
    },
    printBody: (rows) => {
      const cl = noms(rows, "classe"); if (!cl.length) return "<p>Aucun créneau.</p>";
      return cl.map((c) => { const L = rows.filter((x) => x.classe === c), cren = [...new Set(L.map((x) => x.debut + "–" + x.fin))].sort(), js = JOURS.filter((j) => L.some((x) => x.jour === j));
        return `<h3 style="margin:14px 0 6px">Classe ${esc(c)}</h3><table class="t"><thead><tr><th>Horaire</th>${js.map((j) => `<th>${j}</th>`).join("")}</tr></thead><tbody>${cren.map((h) => `<tr><td><b>${h}</b></td>${js.map((j) => `<td>${L.filter((x) => x.jour === j && x.debut + "–" + x.fin === h).map((x) => `${esc(x.matiere)}${x.enseignant ? "<br><small>" + esc(x.enseignant) + "</small>" : ""}${x.salle ? " <small>(" + esc(x.salle) + ")</small>" : ""}`).join("<hr>")}</td>`).join("")}</tr>`).join("")}</tbody></table>`; }).join("");
    },
    aide: "Le système refuse deux cours simultanés pour la même classe, le même enseignant ou la même salle. « Imprimer » produit une grille par classe." },
  cahier: { lib: "Cahier de textes", needs: ["classes", "matieres"], cols: [["date", "Date"], ["classe", "Classe"], ["matiere", "Matière"], ["contenu", "Contenu du cours"], ["devoirs", "Travail à faire"]],
    f: (cy, c) => [{ name: "date", label: "Date", type: "date", value: aujourdhui(), required: true }, { name: "classe", label: "Classe", required: true, suggest: noms(c.classes) }, { name: "matiere", label: "Matière", required: true, suggest: noms(c.matieres) },
      { name: "contenu", label: "Contenu du cours", type: "textarea", required: true }, { name: "devoirs", label: "Travail à faire", type: "textarea" }] },
  examens: { lib: "Examens", needs: ["eleves"], cols: [["examen", "Examen"], ["eleve", "Candidat"], ["centre", "Centre"], ["table", "N° de table"], ["resultat", "Résultat"], ["moyenne", "Moyenne"], ["mention", "Mention"]],
    f: (cy, c) => [{ name: "examen", label: "Examen", type: "select", options: (cy === "LYCEE" ? ["Baccalauréat", "Examen blanc", "Autre"] : ["DEF", "Examen blanc", "Autre"]).map((x) => [x, x]) }, { name: "eleve", label: "Candidat", required: true, suggest: noms(c.eleves) },
      { name: "centre", label: "Centre d'examen" }, { name: "table", label: "N° de table" }, { name: "resultat", label: "Résultat", type: "select", options: ["En attente", "Admis", "Ajourné", "Absent"].map((x) => [x, x]) },
      { name: "moyenne", label: "Moyenne", type: "number", min: 0 }, { name: "mention", label: "Mention", type: "select", options: ["", "Passable", "Assez bien", "Bien", "Très bien"].map((x) => [x, x || "—"]) }] },
  enseignants: { lib: "Enseignants", money: "salaire", cols: [["nom", "Nom"], ["matiere", "Matière(s)"], ["tel", "Téléphone"], ["email", "E-mail"], ["statut", "Statut"], ["salaire", "Salaire mensuel"]],
    f: (cy, c) => [{ name: "nom", label: "Nom complet", required: true }, { name: "matiere", label: "Matière(s) enseignée(s)" }, { name: "tel", label: "Téléphone" }, { name: "email", label: "E-mail", type: "email" }, { name: "statut", label: "Statut", type: "select", options: ["Permanent", "Contractuel", "Vacataire"].map((x) => [x, x]) }, { name: "salaire", label: "Salaire mensuel", type: "number", min: 0 }] },
  personnel: { lib: "Personnel administratif", money: "salaire", cols: [["nom", "Nom"], ["fonction", "Fonction"], ["tel", "Téléphone"], ["email", "E-mail"], ["statut", "Statut"], ["salaire", "Salaire mensuel"]],
    f: () => [{ name: "nom", label: "Nom complet", required: true }, { name: "fonction", label: "Fonction", required: true }, { name: "tel", label: "Téléphone" }, { name: "email", label: "E-mail", type: "email" }, { name: "statut", label: "Statut", type: "select", options: ["Permanent", "Contractuel", "Vacataire"].map((x) => [x, x]) }, { name: "salaire", label: "Salaire mensuel", type: "number", min: 0 }] },
});
Object.assign(COLL.eleves, { aide: "Les listes de choix (classes, matières, élèves) sont alimentées par vos propres données." });
Object.assign(COLL.finances, { aide: "Recettes, dépenses et reçus. Les reçus (type « Reçu de paiement ») s'impriment en A5 ou A4, avec double exemplaire École / Parent." });
Object.assign(COLL.classes, { aide: "Créez vos classes avant d'inscrire les élèves (la classe se choisit par nom)." });

/* Appel de classe : un clic par élève absent ou en retard */
ACT["pr-appel"] = () => {
  const C = CURC, cl = noms(C.CTX.classes), body = document.createElement("div");
  body.innerHTML = `<div class="grid2"><div class="f"><label>Classe</label><select id="apc">${cl.map((c) => `<option>${esc(c)}</option>`).join("")}</select></div><div class="f"><label>Date</label><input type="date" id="apd" value="${aujourdhui()}"></div></div><div id="apl" class="tw" style="max-height:48vh;overflow:auto"></div>`;
  if (!cl.length) { toast("Créez d'abord une classe", "bad"); return; }
  const draw = () => {
    const c = $("#apc", body).value, d = $("#apd", body).value, el = (C.CTX.eleves || []).filter((x) => nm(x.classe) === nm(c)).sort((a, b) => String(a.nom).localeCompare(b.nom, "fr"));
    const ex = C.visibles.filter((x) => nm(x.classe) === nm(c) && x.date === d);
    $("#apl", body).innerHTML = el.length ? `<table class="t"><thead><tr><th>Élève</th><th class="c">Présent</th><th class="c">Absent</th><th class="c">Retard</th></tr></thead><tbody>${el.map((x, i) => { const s = (ex.find((y) => nm(y.eleve) === nm(x.nom)) || {}).statut || "Présent"; const v = s === "Absent" || s === "Justifié" ? "Absent" : s === "Retard" ? "Retard" : "Présent";
      return `<tr><td>${esc(x.nom)}</td>${["Présent", "Absent", "Retard"].map((o) => `<td class="c"><input type="radio" name="ap${i}" value="${o}" data-n="${esc(x.nom)}" ${o === v ? "checked" : ""}></td>`).join("")}</tr>`; }).join("")}</tbody></table>` : `<p class="mut">Aucun élève inscrit dans cette classe.</p>`;
  };
  body.addEventListener("change", (ev) => { if (ev.target.id === "apc" || ev.target.id === "apd") draw(); });
  modal({ title: "Faire l'appel", body, wide: true, actions: [{ label: "Annuler" }, { label: "Enregistrer l'appel", fn: async (close) => {
    const c = $("#apc", body).value, d = $("#apd", body).value; if (!d) return toast("Choisissez une date", "bad");
    const exc = [...body.querySelectorAll("input[type=radio]:checked")].filter((r) => r.value !== "Présent").map((r) => ({ id: uid(), date: d, classe: c, eleve: r.dataset.n, statut: r.value, motif: "" }));
    const garde = C.items.filter((x) => !(nm(x.classe) === nm(c) && x.date === d && !x._del));
    close(); await C.persist([...garde, ...exc]);
  } }] });
  draw();
};
