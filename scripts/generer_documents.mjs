// Génère docs/CGU.md, docs/CONFIDENTIALITE.md, docs/CONTRAT_ECOLE.md à partir de docs/modeles/ et docs/INFOS_EDITEUR.json.
// Usage : node scripts/generer_documents.mjs     (aucune dépendance)
import { readFileSync, writeFileSync } from "node:fs";
const I = JSON.parse(readFileSync("docs/INFOS_EDITEUR.json", "utf8")), V = I.valeurs || {};
const a = (s) => String(s || "").trim();
const R = []; // [texte cherché, remplacement, 'tous' | 'premier']
const add = (de, vers, mode = "tous") => { if (a(vers)) R.push([de, vers, mode]); };
add("[Nom ou raison sociale de l'éditeur]", I.nom_editeur); add("[Nom de l'éditeur]", I.nom_editeur);
add("[forme juridique]", I.forme_juridique); add("[RCCM/NIF]", I.rccm_nif); if (a(I.rccm_nif)) add("RCCM [n°]", "RCCM " + a(I.rccm_nif));
if (a(I.forme_juridique) && a(I.adresse)) add("[forme juridique], [adresse], RCCM", a(I.forme_juridique) + ", " + a(I.adresse) + ", RCCM");   // contrat : ligne de l'éditeur (évite de toucher l'adresse de l'école)
if (a(I.adresse)) { add("dont le siège est à [adresse]", "dont le siège est à " + a(I.adresse)); add("(**" + a(I.nom_editeur) + "**, [adresse]", "(**" + a(I.nom_editeur) + "**, " + a(I.adresse)); add("Contact : " + a(I.email_contact) + " — [adresse]", "Contact : " + a(I.email_contact) + " — " + a(I.adresse)); }
add("[e-mail de contact]", I.email_contact); add("[E-mail de contact]", I.email_contact); add("[e-mail]", I.email_contact); add("[téléphone]", I.telephone);
if (a(I.adresse) && !a(I.forme_juridique)) add("[adresse]", I.adresse, "premier");
add("[nom, fonction]", a(I.representant) + (a(I.fonction_representant) ? ", " + a(I.fonction_representant) : ""), "premier");   // 1re occurrence = éditeur ; la 2e = l'école
add("[e-mail / WhatsApp / téléphone]", a(I.telephone) + (a(I.email_contact) ? " ou " + a(I.email_contact) : ""));
add("[lundi au vendredi, horaires]", I.support_horaires); add("[pays]", I.pays); add("[ville]", I.ville);
add("[date de publication]", I.date_publication); add("[date]", I.date_publication, "aucun");
add("[malien — à confirmer]", "malien — à confirmer par le juriste");
add("[À compléter : région d'hébergement Supabase choisie.]", "Les données sont hébergées chez Supabase, région " + a(I.hebergement) + ".");
const val = { "[90 jours]": V.conservation_apres_fin, "[12 mois]": V.duree_contrat, "[30 jours]": V.preavis_resiliation, "[99 %]": V.disponibilite, "[12]": V.plafond_responsabilite_mois };
for (const [k, v] of Object.entries(val)) add(k, v);
function appliquer(t) { for (const [de, vers, mode] of R) { if (mode === "aucun") continue; if (mode === "premier") { const i = t.indexOf(de); if (i >= 0) t = t.slice(0, i) + vers + t.slice(i + de.length); } else t = t.split(de).join(vers); } return t; }
for (const f of ["CGU", "CONFIDENTIALITE", "CONTRAT_ECOLE"]) {
  let t = appliquer(readFileSync(`docs/modeles/${f}.md`, "utf8"));
  if (f === "CONFIDENTIALITE") t = t.split("[12 mois]").join(a(V.journaux_securite) || "[12 mois]");
  writeFileSync(`docs/${f}.md`, t);
  const restes = [...new Set(t.match(/\[[^\]\n]{2,70}\](?!\()/g) || [])];
  console.log(`${f}.md : ${restes.length} champ(s) encore à compléter${restes.length ? " → " + restes.join(" ; ") : ""}`);
}
