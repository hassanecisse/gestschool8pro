/* ======================================================================
   MOTEUR DE SIMULATION (mémoire locale)
   Reproduit fidèlement la logique du backend (schema.sql + Edge Functions) :
   mêmes règles, mêmes codes d'erreur, mêmes statuts. Les données vivent dans
   localStorage (clé gs_saas_sim_v1). Aucun appel réseau.
   ====================================================================== */
const Sim = (() => {
  const KEY = "gs_saas_sim_v1";
  let S = null;
  const now = () => new Date(Date.now() + ((S && S.offsetMs) || 0));
  const iso = (d) => new Date(d).toISOString();
  const addDays = (d, n) => new Date(+new Date(d) + n * 864e5);
  const addMonths = (d, n) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* stockage plein ou bloqué */ } };
  const clone = (x) => JSON.parse(JSON.stringify(x));

  async function hash(pw, salt) {
    const data = new TextEncoder().encode(salt + "|" + pw);
    if (window.crypto && crypto.subtle) { const h = await crypto.subtle.digest("SHA-256", data); return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join(""); }
    let h = 5381; for (const b of data) h = ((h << 5) + h + b) | 0; return "weak" + h;   // repli (contexte non sécurisé)
  }

  /* ------------------------- Données de référence (identiques au SQL) ------------------------- */
  const REF = () => ({
    devises: [["GBP", "Livre sterling", "£", 2, 0.00134], ["NGN", "Naira nigérian", "₦", 2, 2.55], ["GHS", "Cedi ghanéen", "GH₵", 2, 0.0265], ["DZD", "Dinar algérien", "DA", 2, 0.228], ["TND", "Dinar tunisien", "DT", 3, 0.00528], ["CDF", "Franc congolais", "FC", 0, 4.9], ["RWF", "Franc rwandais", "FRw", 0, 2.3], ["MRU", "Ouguiya mauritanien", "UM", 2, 0.068], ["EGP", "Livre égyptienne", "E£", 2, 0.0845], ["XOF", "Franc CFA (BCEAO)", "FCFA", 0, 1], ["XAF", "Franc CFA (BEAC)", "FCFA", 0, 1], ["EUR", "Euro", "€", 2, 0.00152449], ["USD", "Dollar américain", "$", 2, 0.0017], ["GNF", "Franc guinéen", "GNF", 0, 14.5], ["MAD", "Dirham marocain", "MAD", 2, 0.0165], ["CAD", "Dollar canadien", "CA$", 2, 0.0024], ["CHF", "Franc suisse", "CHF", 2, 0.0014]]
      .map(([code, nom, symbole, decimales, taux_pour_1_xof]) => ({ code, nom, symbole, decimales, taux_pour_1_xof, est_actif: true })),
    pays: [["GB", "Royaume-Uni", "+44", "GBP", "Europe/London"], ["NG", "Nigéria", "+234", "NGN", "Africa/Lagos"], ["GH", "Ghana", "+233", "GHS", "Africa/Accra"], ["DZ", "Algérie", "+213", "DZD", "Africa/Algiers"], ["TN", "Tunisie", "+216", "TND", "Africa/Tunis"], ["CD", "RD Congo", "+243", "CDF", "Africa/Kinshasa"], ["RW", "Rwanda", "+250", "RWF", "Africa/Kigali"], ["MR", "Mauritanie", "+222", "MRU", "Africa/Nouakchott"], ["EG", "Égypte", "+20", "EGP", "Africa/Cairo"], ["ML", "Mali", "+223", "XOF", "Africa/Bamako"], ["SN", "Sénégal", "+221", "XOF", "Africa/Dakar"], ["CI", "Côte d'Ivoire", "+225", "XOF", "Africa/Abidjan"], ["BF", "Burkina Faso", "+226", "XOF", "Africa/Ouagadougou"],
      ["NE", "Niger", "+227", "XOF", "Africa/Niamey"], ["TG", "Togo", "+228", "XOF", "Africa/Lome"], ["BJ", "Bénin", "+229", "XOF", "Africa/Porto-Novo"], ["GW", "Guinée-Bissau", "+245", "XOF", "Africa/Bissau"], ["GN", "Guinée", "+224", "GNF", "Africa/Conakry"],
      ["CM", "Cameroun", "+237", "XAF", "Africa/Douala"], ["GA", "Gabon", "+241", "XAF", "Africa/Libreville"], ["CG", "Congo", "+242", "XAF", "Africa/Brazzaville"], ["TD", "Tchad", "+235", "XAF", "Africa/Ndjamena"],
      ["CF", "Centrafrique", "+236", "XAF", "Africa/Bangui"], ["GQ", "Guinée équatoriale", "+240", "XAF", "Africa/Malabo"], ["MA", "Maroc", "+212", "MAD", "Africa/Casablanca"], ["FR", "France", "+33", "EUR", "Europe/Paris"],
      ["BE", "Belgique", "+32", "EUR", "Europe/Brussels"], ["CH", "Suisse", "+41", "CHF", "Europe/Zurich"], ["CA", "Canada", "+1", "CAD", "America/Toronto"], ["US", "États-Unis", "+1", "USD", "America/New_York"]]
      .map(([code, nom, indicatif, devise, fuseau]) => ({ code, nom, indicatif, devise, fuseau, est_actif: true })),
    tarifs: [
      { code: "PETITE_ENFANCE", libelle: "Petite enfance", description: "Crèche et Jardin d'enfants · suivi, santé, journal du jour", cycles: ["PETITE_ENFANCE"], prix_mensuel: 15000, prix_trimestriel: 40000, prix_annuel: 150000, devise: "XOF", max_eleves: 800, max_comptes_personnel: 10, est_actif: true, commandable: true, ordre: 15 },
      { code: "FONDAMENTAL", libelle: "Fondamental", description: "1re à 9e année, DEF", cycles: ["FONDAMENTAL"], prix_mensuel: 15000, prix_trimestriel: 40000, prix_annuel: 150000, devise: "XOF", max_eleves: 800, max_comptes_personnel: 10, est_actif: true, commandable: true, ordre: 10 },
      { code: "LYCEE", libelle: "Lycée", description: "10e, 11e, Terminale, séries, Bac", cycles: ["LYCEE"], prix_mensuel: 20000, prix_trimestriel: 55000, prix_annuel: 200000, devise: "XOF", max_eleves: 800, max_comptes_personnel: 10, est_actif: true, commandable: true, ordre: 20 },
      { code: "COMPLEXE", libelle: "Pack Complexe", description: "Fondamental + Lycée, vue consolidée", cycles: ["FONDAMENTAL", "LYCEE"], prix_mensuel: 30000, prix_trimestriel: 80000, prix_annuel: 300000, devise: "XOF", max_eleves: null, max_comptes_personnel: 20, est_actif: true, commandable: true, ordre: 30 },
      { code: "PRO", libelle: "Technique & Professionnel", description: "CAP, BEP, BT, Bac Pro · théorie, TP et stages", cycles: ["PRO"], prix_mensuel: 20000, prix_trimestriel: 55000, prix_annuel: 200000, devise: "XOF", max_eleves: 800, max_comptes_personnel: 10, est_actif: true, commandable: true, ordre: 40 },
      { code: "UNIV", libelle: "Université", description: "Bientôt disponible", cycles: ["UNIV"], prix_mensuel: 0, prix_trimestriel: 0, prix_annuel: 0, devise: "XOF", max_eleves: null, max_comptes_personnel: null, est_actif: true, commandable: false, ordre: 50 }],
    perms: (() => {
      const P = { DIRECTEUR: "parametres eleves classes enseignants matieres edt presences discipline cahier notes bulletins examens finances personnel archives corbeille".split(" ").map((c) => [c, 1, 1]),
        COMPTABLE: [["parametres", 1, 0], ["eleves", 1, 0], ["classes", 1, 0], ["finances", 1, 1], ["personnel", 1, 1], ["archives", 1, 0], ["corbeille", 1, 1]],
        CENSEUR: [["parametres", 1, 0], ["eleves", 1, 1], ["classes", 1, 1], ["enseignants", 1, 0], ["matieres", 1, 1], ["edt", 1, 1], ["presences", 1, 1], ["discipline", 1, 1], ["cahier", 1, 1], ["notes", 1, 1], ["bulletins", 1, 1], ["examens", 1, 1], ["archives", 1, 0], ["corbeille", 1, 1]],
        ENSEIGNANT: [["eleves", 1, 0], ["classes", 1, 0], ["matieres", 1, 0], ["edt", 1, 0], ["discipline", 1, 0], ["presences", 1, 1], ["cahier", 1, 1], ["notes", 1, 1]] };
      const base = Object.entries(P).flatMap(([role, l]) => l.map(([collection, r, w]) => ({ role, collection, can_read: !!r, can_write: !!w })));
      return base.concat(base.flatMap((b) => Object.entries(MOD_REF).filter(([, ref]) => ref === b.collection).map(([c]) => ({ ...b, collection: c }))));
    })()
  });

  /* ------------------------- Amorçage de la démonstration ------------------------- */
  async function seed() {
    const R = REF(), n = new Date();
    S = { v: 3, roles: [], rperms: [], uperms: [], regles: [], verrous: [], approb: [], anomalies: [], nint: [], offsetMs: 0, session: null, ...R, seq: 1,
      settings: { otp_obligatoire: false, otp_validite_minutes: 10, inscription_ouverte: true, essai_actif: true, essai_duree_jours: 14, session_max_heures: 24, alerte_seuil_1: 7, alerte_seuil_2: 2, delai_grace_jours: 0, mode_maintenance: false, maintenance_message: "Maintenance en cours, merci de revenir dans quelques instants.", banniere_active: false, banniere_texte: "", banniere_type: "info", devise_facturation: "XOF" },
      promos: [{ code: "BIENVENUE10", description: "10 % de remise de bienvenue", type: "POURCENTAGE", valeur: 10, debut: null, fin: null, max_utilisations: 100, nb_utilisations: 3, cycles_applicables: null, periodes_applicables: null, premier_achat_seulement: false, une_fois_par_ecole: true, est_actif: true },
        { code: "RENTREE20000", description: "20 000 FCFA offerts, premier achat", type: "MONTANT", valeur: 20000, debut: null, fin: null, max_utilisations: null, nb_utilisations: 0, cycles_applicables: null, periodes_applicables: ["ANNUEL"], premier_achat_seulement: true, une_fois_par_ecole: true, est_actif: true }],
      users: [], superAdmins: [], tenants: [], cycles: [], profiles: [], abos: [], notifs: [], audit: [], essais: {}, cycleData: {} };

    const mkUser = async (email, pw) => { const salt = uid().slice(0, 8), u = { id: uid(), email: email.toLowerCase(), salt, hash: await hash(pw, salt), created_at: iso(n) }; S.users.push(u); return u; };
    const adm = await mkUser("superadmin0707@gmail.com", "Owner#2026!"), sup = await mkUser("support@saas.ml", "Support#2026!");
    S.superAdmins.push({ user_id: adm.id, email: adm.email, niveau: "OWNER", created_at: iso(n) }, { user_id: sup.id, email: sup.email, niveau: "SUPPORT", created_at: iso(n) });

    const tarif = (c) => S.tarifs.find((t) => t.code === c);
    const mkSchool = async (o) => {
      const t = { id: uid(), nom_ecole: o.nom, pays: o.pays || "ML", ville: o.ville, adresse: o.adresse || "", telephone: o.tel, telephone_norm: normTel(o.tel), email_contact: o.email, email_norm: normEmail(o.email), devise_affichage: "XOF", echelle_note_max: 20, echelle_note_passage: 10, logo: null, cachet: null, langue: "fr", fuseau: "Africa/Bamako",
        statut: o.statut, essai_debut: o.essaiFin ? iso(addDays(n, -(14 - o.essaiJours))) : null, essai_fin: o.essaiFin ? iso(addDays(n, o.essaiJours)) : null, essai_consomme: !!o.essaiFin, suspendu_par_admin: false,
        motif_suspension: o.motif || null, archived_at: o.statut === "archive" ? iso(addDays(n, -20)) : null, notes_internes: "", created_at: iso(addDays(n, -(o.age || 60))) };
      S.tenants.push(t);
      o.cycles.forEach(([c, jours]) => S.cycles.push({ tenant_id: t.id, cycle: c, est_actif: jours !== null && o.statut !== "suspendu" || (o.statut === "suspendu" && jours !== null), expire_le: iso(addDays(n, jours ?? -1)) }));
      if (o.essaiFin) { S.essais["TEL|" + t.telephone_norm] = t.id; S.essais["EMAIL|" + t.email_norm] = t.id; }
      const dir = await mkUser(o.dirEmail, "Demo#2026!");
      S.profiles.push({ id: dir.id, tenant_id: t.id, nom_complet: o.dir, telephone: o.tel, role: "DIRECTEUR", role_id: null, est_actif: true, created_at: t.created_at });
      const rid = initRoles(t.id);
      (o.staff || []).forEach(async () => {});
      for (const [email, nom, role] of o.staff || []) { const u = await mkUser(email, "Demo#2026!"); S.profiles.push({ id: u.id, tenant_id: t.id, nom_complet: nom, telephone: "", role: "ENSEIGNANT", role_id: rid[role], est_actif: true, created_at: t.created_at }); }
      for (const [codes, cy, per, ago] of o.paiements || []) {
        const cmd = calc(cy, per, null, null, true); const id = uid();
        S.abos.push({ id, tenant_id: t.id, tenant_nom: t.nom_ecole, tarif_codes: cmd.tarif_codes, cycles: cy, periode: per, mois: MOIS[per], montant_brut: cmd.montant_brut, remise: 0, montant: cmd.montant, devise: "XOF", promo_code: null, source: ago % 2 ? "FEDAPAY" : "MANUEL",
          statut: "PAYE", merchant_reference: (ago % 2 ? "GS-" : "MAN-") + id.replaceAll("-", ""), fedapay_transaction_id: ago % 2 ? String(710000 + ago) : null, paiement_url: null, reference_externe: ago % 2 ? null : "REC-" + ago, note: null, created_at: iso(addDays(n, -ago)), paye_le: iso(addDays(n, -ago)), debut_periode: iso(addDays(n, -ago)), fin_periode: iso(addMonths(addDays(n, -ago), MOIS[per])) });
      }
      return t;
    };
    const baob = await mkSchool({ nom: "Complexe Scolaire Les Baobabs", ville: "Bamako", tel: "+22370112233", email: "contact@baobabs.ml", statut: "actif", cycles: [["FONDAMENTAL", 210], ["LYCEE", 5]], dir: "Mamadou Traoré", dirEmail: "dir.actif@demo.ml", age: 160,
      staff: [["comptable@demo.ml", "Aïssata Keïta", "COMPTABLE"], ["censeur@demo.ml", "Oumar Diarra", "CENSEUR"], ["enseignant@demo.ml", "Seydou Coulibaly", "ENSEIGNANT"]],
      paiements: [[0, ["FONDAMENTAL", "LYCEE"], "ANNUEL", 151], [0, ["LYCEE"], "TRIMESTRIEL", 85], [0, ["LYCEE"], "MENSUEL", 35], [0, ["LYCEE"], "MENSUEL", 6]] });
    await mkSchool({ nom: "École Fondamentale Dougoukolo", ville: "Ségou", tel: "+22375010203", email: "ecole.dougoukolo@mail.ml", statut: "essai", essaiFin: true, essaiJours: 12, cycles: [["FONDAMENTAL", 12]], dir: "Fanta Sidibé", dirEmail: "dir.essai@demo.ml", age: 2 });
    await mkSchool({ nom: "Groupe Scolaire Yiriba", ville: "Sikasso", tel: "+22366778899", email: "yiriba@mail.ml", statut: "essai", essaiFin: true, essaiJours: 2, cycles: [["FONDAMENTAL", 2], ["LYCEE", 2]], dir: "Bakary Dembélé", dirEmail: "dir.j2@demo.ml", age: 12 });
    await mkSchool({ nom: "Lycée Askia Mohamed", ville: "Gao", tel: "+22379001122", email: "lycee.askia@mail.ml", statut: "suspendu", motif: "ABONNEMENT_EXPIRE", cycles: [["LYCEE", -10]], dir: "Aminata Maïga", dirEmail: "dir.expire@demo.ml", age: 130, paiements: [[0, ["LYCEE"], "TRIMESTRIEL", 100]] });
    await mkSchool({ nom: "Groupe Scolaire Al Amal", ville: "Kayes", tel: "+22377334455", email: "alamal@mail.ml", statut: "archive", cycles: [["FONDAMENTAL", -60]], dir: "Hamidou Cissé", dirEmail: "dir.archive@demo.ml", age: 420, paiements: [[0, ["FONDAMENTAL"], "ANNUEL", 300]] });

    const pe = await mkSchool({ nom: "Jardin d'Enfants Les Petits Poussins", ville: "Bamako", tel: "+22370445566", email: "poussins@mail.ml", statut: "actif", cycles: [["PETITE_ENFANCE", 200]], dir: "Awa Konaté", dirEmail: "dir.petite@demo.ml", age: 90,
      staff: [["comptable.pe@demo.ml", "Mariam Sylla", "COMPTABLE"]], paiements: [[0, ["PETITE_ENFANCE"], "ANNUEL", 80]] });
    // Données métier d'exemple (Baobabs)
    const D = (cy, coll, items) => { S.cycleData[baob.id + "|" + cy + "|" + coll] = { payload: items, version: 1 }; };
    D("FONDAMENTAL", "classes", [{ id: uid(), nom: "6ème A", niveau: "6" }, { id: uid(), nom: "7ème B", niveau: "7" }, { id: uid(), nom: "9ème A", niveau: "9" }]);
    D("FONDAMENTAL", "eleves", [["DIALLO", "Fanta", "F", "6ème A"], ["TRAORÉ", "Moussa", "M", "6ème A"], ["KEÏTA", "Awa", "F", "7ème B"], ["COULIBALY", "Ibrahim", "M", "7ème B"], ["SANOGO", "Mariam", "F", "9ème A"], ["DEMBÉLÉ", "Sidi", "M", "9ème A"]].map(([nom, pre, sexe, classe], k) => ({ id: uid(), nom: nom + " " + pre, sexe, classe, matricule: "2026-" + String(k + 1).padStart(4, "0"), tel: "+22370" + String(10000 + k + 1).slice(-4) + "00", qr: Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"[b % 56]).join("") })));
    D("LYCEE", "classes", [{ id: uid(), nom: "11ème TSE", niveau: "11" }, { id: uid(), nom: "Terminale TSS", niveau: "12" }]);
    D("LYCEE", "eleves", [["MAÏGA", "Oumou", "F", "11ème TSE"], ["CISSÉ", "Adama", "M", "11ème TSE"], ["TOURÉ", "Kadiatou", "F", "Terminale TSS"], ["BAGAYOKO", "Salif", "M", "Terminale TSS"]].map(([nom, pre, sexe, classe], k) => ({ id: uid(), nom: nom + " " + pre, sexe, classe, matricule: "2026-" + String(k + 101).padStart(4, "0"), tel: "+22370" + String(10000 + k + 101).slice(-4) + "00", qr: Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => "23456789abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ"[b % 56]).join("") })));
    D("FONDAMENTAL", "finances", [{ id: uid(), libelle: "Scolarité octobre", montant: 850000, type: "Recette" }, { id: uid(), libelle: "Salaires enseignants", montant: 520000, type: "Dépense" }]);
    D("LYCEE", "notes", [{ id: uid(), eleve: "MAÏGA Oumou", matiere: "Mathématiques", note: 15 }, { id: uid(), eleve: "CISSÉ Adama", matiere: "Mathématiques", note: 12.5 }]);
    { // Petites données d'exemple — cycle Petite enfance
      const Dp = (coll, items) => { S.cycleData[pe.id + "|PETITE_ENFANCE|" + coll] = { payload: items, version: 1 }; }, auj = iso(now()).slice(0, 10), hier = iso(addDays(now(), -1)).slice(0, 10);
      const cl = [["Trotteurs", "Trotteurs (1 à 2 ans)", "Crèche"], ["Marcheurs", "Marcheurs (2 à 3 ans)", "Crèche"], ["Petite section", "Petite section (3 à 4 ans)", "Jardin d'enfants"], ["Grande section", "Grande section (5 à 6 ans)", "Jardin d'enfants"]].map(([nom, niveau, section]) => ({ id: uid(), nom, niveau, section }));
      Dp("classes", cl);
      const E = [["SIDIBÉ", "Aminata", "F", "Trotteurs", "2025-02-14", "Fanta Sidibé", "+22370445501", "Crèche"], ["TRAORÉ", "Bakary", "M", "Marcheurs", "2024-05-02", "Oumar Traoré", "+22370445502", "Crèche"], ["KEÏTA", "Nana", "F", "Marcheurs", "2024-08-21", "Awa Keïta", "+22370445503", "Crèche"],
        ["DIARRA", "Moussa", "M", "Petite section", "2023-03-09", "Salif Diarra", "+22370445504", "Jardin d'enfants"], ["COULIBALY", "Fatoumata", "F", "Petite section", "2023-06-30", "Rokia Coulibaly", "+22370445505", "Jardin d'enfants"], ["DEMBÉLÉ", "Ibrahim", "M", "Grande section", "2021-11-12", "Mamadou Dembélé", "+22370445506", "Jardin d'enfants"], ["MAÏGA", "Salimata", "F", "Grande section", "2021-09-04", "Kadiatou Maïga", "+22370445507", "Jardin d'enfants"]]
        .map(([nom, pre, sexe, classe, naissance, tuteur, tel, section], i) => ({ id: uid(), matricule: "PE-" + String(i + 1).padStart(3, "0"), nom: nom + " " + pre, sexe, classe, naissance, tuteur, tel, section }));
      Dp("eleves", E);
      const N = (i) => E[i].nom;
      Dp("pe_sante", [{ id: uid(), eleve: N(1), groupe: "O+", allergies: "Arachide (sévère)", conduite: "Aucun contact avec l'arachide. En cas de réaction : appeler les parents et le médecin immédiatement.", medicaments: "", maladies: "", vaccins: "À jour", medecin: "Dr Cissé", tel_medecin: "+22370990011", urgence: "Oumar Traoré (père)", tel_urgence: "+22370445502", regime: "Sans arachide", remarques: "" },
        { id: uid(), eleve: N(3), groupe: "A+", allergies: "Lait de vache", conduite: "Lait remplacé par une boisson végétale fournie par les parents.", medicaments: "", maladies: "Asthme léger", vaccins: "À jour", medecin: "Dr Traoré", tel_medecin: "+22370990022", urgence: "Salif Diarra (père)", tel_urgence: "+22370445504", regime: "", remarques: "Inhalateur dans le sac." }]);
      Dp("pe_autorises", [{ id: uid(), eleve: N(0), nom: "Fanta Sidibé", lien: "Mère", tel: "+22370445501", piece: "CNI 0123456", actif: "oui" }, { id: uid(), eleve: N(0), nom: "Assitan Sidibé", lien: "Tante", tel: "+22370445511", piece: "CNI 0234567", actif: "oui" },
        { id: uid(), eleve: N(1), nom: "Oumar Traoré", lien: "Père", tel: "+22370445502", piece: "CNI 0345678", actif: "oui" }, { id: uid(), eleve: N(3), nom: "Salif Diarra", lien: "Père", tel: "+22370445504", piece: "CNI 0456789", actif: "oui" }, { id: uid(), eleve: N(5), nom: "Mamadou Dembélé", lien: "Père", tel: "+22370445506", piece: "CNI 0567890", actif: "oui" }]);
      Dp("pe_presence", [{ id: uid(), eleve: N(0), date: auj, arrivee: "07:45", depart: "", amene: "Fanta Sidibé", recupere: "", note: "" }, { id: uid(), eleve: N(1), date: auj, arrivee: "08:05", depart: "12:30", amene: "Oumar Traoré", recupere: "Oumar Traoré", note: "" }, { id: uid(), eleve: N(3), date: auj, arrivee: "08:15", depart: "", amene: "Salif Diarra", recupere: "", note: "" }, { id: uid(), eleve: N(5), date: auj, arrivee: "07:55", depart: "", amene: "Mamadou Dembélé", recupere: "", note: "" }]);
      Dp("pe_journal", [{ id: uid(), eleve: N(0), date: auj, repas: "Bien", sieste: 90, humeur: "Joyeux", changes: 4, activites: "Éveil sensoriel, comptines, jeux d'eau.", message: "Aminata a fait ses premiers pas seule aujourd'hui !", partage: "oui" }, { id: uid(), eleve: N(0), date: hier, repas: "Peu", sieste: 60, humeur: "Fatigué", changes: 3, activites: "Peinture avec les doigts.", message: "Un peu de fièvre en fin de journée, à surveiller.", partage: "oui" },
        { id: uid(), eleve: N(3), date: auj, repas: "Tout", sieste: 75, humeur: "Calme", changes: 0, activites: "Puzzle, chant, découverte des couleurs.", message: "", partage: "oui" }]);
      Dp("pe_observations", [{ id: uid(), eleve: N(5), periode: "T1", domaine: "Langage et communication", niveau: "Acquis", commentaire: "S'exprime en phrases complètes et reconnaît plusieurs lettres." }, { id: uid(), eleve: N(5), periode: "T1", domaine: "Motricité fine", niveau: "En cours", commentaire: "Tient correctement le crayon ; le tracé des boucles progresse." }, { id: uid(), eleve: N(5), periode: "T1", domaine: "Vivre ensemble", niveau: "Acquis", commentaire: "Partage ses jouets et aide les plus petits." }]);
      Dp("pe_garderie", [{ id: uid(), eleve: N(3), date: hier, heures: 2, tarif: 500, montant: 1000, motif: "Garderie du soir" }, { id: uid(), eleve: N(5), date: hier, heures: 1, tarif: 500, montant: 500, motif: "Garderie du soir" }]);
    }
    audit(null, "SIMULATION_INITIALISEE", "systeme", null, { ecoles: S.tenants.length }, "SYSTEME");
    save();
  }


  /* Migrations des données de simulation déjà enregistrées dans le navigateur (aucune suppression de données) */
  async function migrer() {
    S.mig = S.mig || 0; let ch = false;
    if (S.mig < 1) {   // compte propriétaire superadmin0707@gmail.com + sortie du mode maintenance
      if (!S.users.find((u) => u.email === "superadmin0707@gmail.com")) { const salt = uid().slice(0, 8), u = { id: uid(), email: "superadmin0707@gmail.com", salt, hash: await hash("Owner#2026!", salt), created_at: iso(now()) }; S.users.push(u); S.superAdmins.push({ user_id: u.id, email: u.email, niveau: "OWNER", created_at: iso(now()) }); }
      S.settings.mode_maintenance = false; S.settings.otp_obligatoire = false; S.mig = 1; ch = true;
    }
    if (S.mig < 2) {   // Lot 7 : cycle PRO commandable, pack 3 cycles, pays et devises supplémentaires, réglages pédagogiques
      const pro = S.tarifs.find((t) => t.code === "PRO"); if (pro) Object.assign(pro, { libelle: "Technique & Professionnel", description: "CAP, BEP, BT, Bac Pro · théorie, TP et stages", prix_mensuel: 20000, prix_trimestriel: 55000, prix_annuel: 200000, max_eleves: 800, max_comptes_personnel: 10, commandable: true });
      if (!S.tarifs.find((t) => t.code === "TRIPLE")) S.tarifs.push({ code: "TRIPLE", libelle: "Pack 3 cycles", description: "Fondamental + Lycée + Technique & Professionnel", cycles: ["FONDAMENTAL", "LYCEE", "PRO"], prix_mensuel: 42000, prix_trimestriel: 115000, prix_annuel: 420000, devise: "XOF", max_eleves: null, max_comptes_personnel: 30, est_actif: true, commandable: true, ordre: 35 });
      EXTRA_DEVISES.forEach((d) => { if (!S.devises.find((x) => x.code === d[0])) S.devises.push({ code: d[0], nom: d[1], symbole: d[2], decimales: d[3], taux_pour_1_xof: d[4], est_actif: true }); });
      EXTRA_PAYS.forEach(([code, nom, indicatif, devise, fuseau]) => { if (!S.pays.find((x) => x.code === code)) S.pays.push({ code, nom, indicatif, devise, fuseau, est_actif: true }); });
      S.tenants.forEach((t) => { t.echelle_type = t.echelle_type || "NOMBRE"; t.type_periode = t.type_periode || "TRIMESTRE"; });
      S.mig = 2; ch = true;
    }
    if (S.mig < 3) {   // Lot 8 : 8 applications, nouveaux modules — droits copiés du module de référence, rien n'est supprimé
      Object.entries(MOD_REF).forEach(([c, ref]) => {
        S.perms.filter((x) => x.collection === ref).forEach((x) => { if (!S.perms.find((y) => y.role === x.role && y.collection === c)) S.perms.push({ ...x, collection: c }); });
        S.rperms.filter((x) => x.module === ref).forEach((x) => { if (!S.rperms.find((y) => y.role_id === x.role_id && y.module === c)) S.rperms.push({ ...x, module: c }); });
      });
      S.mig = 3; ch = true;
    }
    if (S.mig < 4) {   // Lot 9 : nouvelle adresse du propriétaire (le mot de passe est conservé)
      const u = S.users.find((x) => x.email === "superadmin02@gmail.com"); if (u && !S.users.find((x) => x.email === "superadmin0707@gmail.com")) { u.email = "superadmin0707@gmail.com"; S.superAdmins.forEach((a) => { if (a.email === "superadmin02@gmail.com") a.email = "superadmin0707@gmail.com"; }); }
      S.mig = 4; ch = true;
    }
    if (S.mig < 5) {   // Lot 9 : module « rapports » (droits copiés de « parametres ») ; la boucle est idempotente
      Object.entries(MOD_REF).forEach(([c, ref]) => {
        S.perms.filter((x) => x.collection === ref).forEach((x) => { if (!S.perms.find((y) => y.role === x.role && y.collection === c)) S.perms.push({ ...x, collection: c }); });
        S.rperms.filter((x) => x.module === ref).forEach((x) => { if (!S.rperms.find((y) => y.role_id === x.role_id && y.module === c)) S.rperms.push({ ...x, module: c }); });
      }); S.mig = 5; ch = true;
    }
    if (S.mig < 6) {   // Lot 10 : cycle Petite enfance — tarif, droits des nouveaux modules (copiés d'un module de référence)
      if (!S.tarifs.find((t) => t.code === "PETITE_ENFANCE")) S.tarifs.push({ code: "PETITE_ENFANCE", libelle: "Petite enfance", description: "Crèche et Jardin d'enfants · suivi, santé, journal du jour", cycles: ["PETITE_ENFANCE"], prix_mensuel: 15000, prix_trimestriel: 40000, prix_annuel: 150000, devise: "XOF", max_eleves: 800, max_comptes_personnel: 10, est_actif: true, commandable: true, ordre: 15 });
      Object.entries(MOD_REF).forEach(([c, ref]) => {
        S.perms.filter((x) => x.collection === ref).forEach((x) => { if (!S.perms.find((y) => y.role === x.role && y.collection === c)) S.perms.push({ ...x, collection: c }); });
        S.rperms.filter((x) => x.module === ref).forEach((x) => { if (!S.rperms.find((y) => y.role_id === x.role_id && y.module === c)) S.rperms.push({ ...x, module: c }); });
      }); S.mig = 6; ch = true;
    }
    if (S.mig < 7) {   // Lot 17 : agenda, annonces, devoirs, infirmerie, rattrapages — droits copiés du module de référence
      Object.entries(MOD_REF).forEach(([c, ref]) => {
        S.perms.filter((x) => x.collection === ref).forEach((x) => { if (!S.perms.find((y) => y.role === x.role && y.collection === c)) S.perms.push({ ...x, collection: c }); });
        S.rperms.filter((x) => x.module === ref).forEach((x) => { if (!S.rperms.find((y) => y.role_id === x.role_id && y.module === c)) S.rperms.push({ ...x, module: c }); });
      }); S.mig = 7; ch = true;
    }
    if (S.mig < 8) {   // Lot 18 : Comptabilité (nouvelle application COMPTA, 10 sous-modules) — droits copiés de « finances »
      Object.entries(MOD_REF).forEach(([c, ref]) => {
        S.perms.filter((x) => x.collection === ref).forEach((x) => { if (!S.perms.find((y) => y.role === x.role && y.collection === c)) S.perms.push({ ...x, collection: c }); });
        S.rperms.filter((x) => x.module === ref).forEach((x) => { if (!S.rperms.find((y) => y.role_id === x.role_id && y.module === c)) S.rperms.push({ ...x, module: c }); });
      }); S.mig = 8; ch = true;
    }
    if (ch) save();
  }
  const EXTRA_DEVISES = [["GBP","Livre sterling","£",2,0.00134],["NGN","Naira nigérian","₦",2,2.55],["GHS","Cedi ghanéen","GH₵",2,0.0265],["DZD","Dinar algérien","DA",2,0.228],["TND","Dinar tunisien","DT",3,0.00528],["CDF","Franc congolais","FC",2,4.8],["EGP","Livre égyptienne","E£",2,0.083],["MRU","Ouguiya mauritanien","UM",2,0.068],["GMD","Dalasi gambien","D",2,0.115],["LRD","Dollar libérien","L$",2,0.31],["SLE","Leone sierra-léonais","Le",2,0.0385],["RWF","Franc rwandais","FRw",0,2.3],["KES","Shilling kényan","KSh",2,0.22],["ZAR","Rand sud-africain","R",2,0.031],["MGA","Ariary malgache","Ar",0,7.7],["BRL","Réal brésilien","R$",2,0.0092],["INR","Roupie indienne","₹",2,0.14],["CNY","Yuan renminbi","¥",2,0.0123],["AED","Dirham des Émirats","AED",2,0.0062],["TRY","Livre turque","₺",2,0.058],["HTG","Gourde haïtienne","G",2,0.22],["LBP","Livre libanaise","LL",0,152],["XPF","Franc CFP","F",0,0.182],["KMF","Franc comorien","CF",0,0.75],["DJF","Franc djiboutien","Fdj",0,0.30]];
  const EXTRA_PAYS = [["MR","Mauritanie","+222","MRU","Africa/Nouakchott"],["GM","Gambie","+220","GMD","Africa/Banjul"],["SL","Sierra Leone","+232","SLE","Africa/Freetown"],["LR","Libéria","+231","LRD","Africa/Monrovia"],["GH","Ghana","+233","GHS","Africa/Accra"],["NG","Nigéria","+234","NGN","Africa/Lagos"],["DZ","Algérie","+213","DZD","Africa/Algiers"],["TN","Tunisie","+216","TND","Africa/Tunis"],["EG","Égypte","+20","EGP","Africa/Cairo"],["CD","RD Congo","+243","CDF","Africa/Kinshasa"],["RW","Rwanda","+250","RWF","Africa/Kigali"],["KE","Kenya","+254","KES","Africa/Nairobi"],["ZA","Afrique du Sud","+27","ZAR","Africa/Johannesburg"],["MG","Madagascar","+261","MGA","Indian/Antananarivo"],["KM","Comores","+269","KMF","Indian/Comoro"],["DJ","Djibouti","+253","DJF","Africa/Djibouti"],["GB","Royaume-Uni","+44","GBP","Europe/London"],["DE","Allemagne","+49","EUR","Europe/Berlin"],["ES","Espagne","+34","EUR","Europe/Madrid"],["IT","Italie","+39","EUR","Europe/Rome"],["PT","Portugal","+351","EUR","Europe/Lisbon"],["LU","Luxembourg","+352","EUR","Europe/Luxembourg"],["BR","Brésil","+55","BRL","America/Sao_Paulo"],["HT","Haïti","+509","HTG","America/Port-au-Prince"],["IN","Inde","+91","INR","Asia/Kolkata"],["CN","Chine","+86","CNY","Asia/Shanghai"],["AE","Émirats arabes unis","+971","AED","Asia/Dubai"],["TR","Turquie","+90","TRY","Europe/Istanbul"],["LB","Liban","+961","LBP","Asia/Beirut"],["NC","Nouvelle-Calédonie","+687","XPF","Pacific/Noumea"],["PF","Polynésie française","+689","XPF","Pacific/Tahiti"]];
  /* ---------- Accès publics (Lot 8) ---------- */
  const telN = (t) => String(t || "").replace(/\D/g, "").slice(-8);
  function ajouterEl(tid, cycle, coll, item) { const k = tid + "|" + cycle + "|" + coll, r = S.cycleData[k]; if (r) { r.payload.push(item); r.version++; } else S.cycleData[k] = { payload: [item], version: 1 }; }
  /* Lot 13 — portail : mot de passe créé par le parent, session à jeton, limites par compte / appareil (simulation fidèle au SQL) */
  const pmat = (m) => String(m || "").trim().toLowerCase();
  const hmdp = (m, mdp) => { let h = 5381; const t = "gs|" + pmat(m) + "|" + mdp; for (let i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return "sim$" + h.toString(36); };
  const jeton = () => { const b = new Uint8Array(32); crypto.getRandomValues(b); return "tok:" + Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); };
  const trouveEleve = (tid, mat, parQr) => { for (const c of S.cycles.filter((x) => x.tenant_id === tid && access(tid, x.cycle))) { const r = S.cycleData[tid + "|" + c.cycle + "|eleves"]; const el = r && r.payload.find((x) => !x._del && (parQr ? x.qr && x.qr === mat : pmat(x.matricule) === pmat(mat))); if (el) return { cycle: c.cycle, eleve: el }; } return null; };
  function portailGarde(tid, mat) { const m = pmat(mat), t = Date.now(); S.portailEssais = (S.portailEssais || []).filter((x) => x.at > t - 3600e3); const n = (cle, ms) => S.portailEssais.filter((x) => x.tid === tid && x.cle === cle && x.at > t - ms).length; if (n("ai:" + m, 900e3) >= 6 || n("a:" + m, 3600e3) >= 30) throw E("TROP_ESSAIS", "Trop de tentatives. Réessayez plus tard."); }
  function portailEchec(tid, mat) { const m = pmat(mat); S.portailEssais = S.portailEssais || []; ["ai:" + m, "a:" + m].forEach((cle) => S.portailEssais.push({ tid, cle, at: Date.now() })); save(); }
  const mdpOk = (m) => typeof m === "string" && m.length >= 8 && m.length <= 72 && /[A-Za-z]/.test(m) && /\d/.test(m);
  function portailSession(tid, mat) { S.portailSessions = (S.portailSessions || []).filter((x) => x.exp > Date.now()); const j = jeton(); S.portailSessions.push({ j, tid, mat: pmat(mat), exp: Date.now() + 12 * 3600e3 }); save(); return { jeton: j, expire: new Date(Date.now() + 12 * 3600e3).toISOString() }; }
  function examSession(tok) { const x = (S.examSessions || []).find((q) => q.token === tok); if (!x) throw E("LIEN_INVALIDE", "Lien invalide"); if (x.ferme || new Date(x.expire) < now()) throw E("SEANCE_CLOSE", "Séance terminée"); return x; }
  function examEnregistrer(x, code, source) {
    const c = String(code || "").trim(); if (!c || c.length > 80) return { statut: "INCONNU" };
    const r = S.cycleData[x.tenant_id + "|" + x.cycle + "|eleves"], el = r && r.payload.find((q) => !q._del && (q.qr === c || pmat(q.matricule) === pmat(c))); if (!el) return { statut: "INCONNU" };
    S.examScans = S.examScans || []; const hors = x.classes.length > 0 && !x.classes.some((k) => String(k).toLowerCase() === String(el.classe || "").toLowerCase()), deja = S.examScans.some((q) => q.session_id === x.id && q.matricule === pmat(el.matricule));
    if (!deja) { S.examScans.push({ session_id: x.id, matricule: pmat(el.matricule), nom: el.nom, classe: el.classe || null, hors_liste: hors, source, at: iso(now()) }); save(); }
    return { statut: deja ? "DEJA" : hors ? "HORS_LISTE" : "OK", nom: el.nom, classe: el.classe, matricule: el.matricule, photo: el.photo && el.photo.length < 60000 ? el.photo : null };
  }
  function portailIdent(tid, mat, tel) {
    if (!String(tel || "").startsWith("tok:")) return null;
    const ok = (S.portailSessions || []).some((x) => x.j === tel && x.tid === tid && x.mat === pmat(mat) && x.exp > Date.now()); return ok ? trouveEleve(tid, mat) : null;
  }
  function portailDonnees(tid, r) {
    const L = (c, f) => ((S.cycleData[tid + "|" + r.cycle + "|" + c] || { payload: [] }).payload.filter((x) => !x._del && f(x))), nom = String(r.eleve.nom).toLowerCase(), cl = String(r.eleve.classe || "").toLowerCase(), t = S.tenants.find((x) => x.id === tid);
    const { photo, ...eleve } = r.eleve;
    return { paiement_en_ligne: !!((S.payCfg || {})[tid] || {}).actif, paiements: (S.payPortail || []).filter((x) => x.tenant_id === tid && x.matricule === String(r.eleve.matricule || "").toLowerCase()).slice(-10).reverse().map((x) => ({ id: x.id, montant: x.montant, statut: x.statut, date: String(x.created_at).slice(0, 10) })), cycle: r.cycle, eleve, ecole: { nom_ecole: t.nom_ecole, devise: t.devise_affichage, echelle_note_max: t.echelle_note_max, echelle_note_passage: t.echelle_note_passage, notation: t.notation || null }, notes: L("notes", (x) => String(x.eleve).toLowerCase() === nom), matieres: L("matieres", () => true), presences: L("presences", (x) => String(x.eleve).toLowerCase() === nom),
      finances: L("finances", (x) => (x.kind === "frais_classe" && String(x.classe).toLowerCase() === cl) || (x.kind === "report" && String(x.eleve).toLowerCase() === nom) || (!x.kind && x.type === "recu" && String(x.eleve).toLowerCase() === nom)), remises: L("remises", (x) => String(x.eleve).toLowerCase() === nom), journal: L("pe_journal", (x) => String(x.eleve).toLowerCase() === nom && x.partage !== "non").sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 21), observations: L("pe_observations", (x) => String(x.eleve).toLowerCase() === nom), config: L("portail", (x) => x.kind === "config")[0] || null, demandes: L("portail", (x) => !x.kind && String(x.eleve).toLowerCase() === nom) };
  }
  /* ------------------------- Journal & utilitaires internes ------------------------- */
  function audit(tid, action, entite, eid, details, acteur) {
    const u = S.session ? S.session.user_id : null;
    S.audit.push({ id: S.seq++, tenant_id: tid, user_id: u, acteur: acteur || (!u ? "SYSTEME" : isAdmin() ? "SUPER_ADMIN" : "UTILISATEUR"), action, entite: entite || null, entite_id: eid ? String(eid) : null, details: details || {}, created_at: iso(now()) });
  }
  const userById = (id) => S.users.find((u) => u.id === id);
  const prof = () => {
    if (!S.session) return null;
    if (S.session.support && isAdmin("OWNER") && tenant(S.session.support))      // Lot 5 : le propriétaire agit comme Directeur de l'école ouverte
      return { id: S.session.user_id, tenant_id: S.session.support, role: "DIRECTEUR", role_id: null, est_actif: true, nom_complet: "Support GestSchool Pro", support: true };
    return S.profiles.find((p) => p.id === S.session.user_id && p.est_actif);
  };
  const adminRow = () => S.session && S.superAdmins.find((a) => a.user_id === S.session.user_id);
  const isAdmin = (min = "SUPPORT") => { const a = adminRow(); return !!a && (min === "SUPPORT" || a.niveau === "OWNER"); };
  const needAdmin = (min = "SUPPORT") => { if (!isAdmin(min)) throw E("ACCES_REFUSE", "Droits super-admin (" + min + ") requis"); };
  const tenant = (id) => S.tenants.find((t) => t.id === id);
  const limiteComptes = () => null;   // v2 : comptes du personnel ILLIMITÉS
  const limiteEleves = (cy) => { const t = S.tarifs.find((x) => x.cycles.length === 1 && x.cycles[0] === cy); return t ? t.max_eleves : null; };
  const grace = () => S.settings.delai_grace_jours;
  function access(tid, cycle) {                                  // = tenant_access() SQL
    if (S.settings.mode_maintenance && !isAdmin()) return false;
    if (S.session && S.session.support === tid && isAdmin("OWNER")) return true;   // Lot 5 : accès total, même école suspendue/expirée
    const t = tenant(tid); if (!t || !["essai", "actif"].includes(t.statut)) return false;
    if (t.statut === "essai" && new Date(t.essai_fin) <= now()) return false;
    if (!cycle) return true;
    const c = S.cycles.find((x) => x.tenant_id === tid && x.cycle === cycle);
    return !!c && c.est_actif && addDays(c.expire_le, grace()) > now();
  }
  /* Rôles sur mesure (miroir de roles_ecole / roles_permissions_ecole / permissions_utilisateur et de peut_user()) */
  const ACTS = ["read", "create", "update", "delete", "print"];
  const TPL = { COMPTABLE: "Comptable", CENSEUR: "Censeur", ENSEIGNANT: "Enseignant" };
  function initRoles(tid) {
    const ids = {};
    Object.entries(TPL).forEach(([code, nom]) => {
      const id = uid(); ids[code] = id;
      S.roles.push({ id, tenant_id: tid, nom, description: "Rôle modèle, modifiable", created_at: iso(now()) });
      MODULES.forEach((mo) => { const rp = S.perms.find((x) => x.role === code && x.collection === mo.code); const r = !!(rp && rp.can_read), w = !!(rp && rp.can_write);
        if (r || w) S.rperms.push({ role_id: id, module: mo.code, read: r, create: w, update: w, delete: w && code !== "ENSEIGNANT", print: r }); });
    });
    [["NOTE_VERROUILLEE", null], ["RECU_ANNULE", null], ["RECU_MODIFIE", null], ["RECU_SUPPRIME", null], ["SUPPRESSION_MASSIVE", 10], ["ECART_CAISSE", 0], ["RUPTURE_SEQUENCE", null]]
      .forEach(([code, seuil]) => S.regles.push({ tenant_id: tid, code, actif: true, mode: "DETECTER", seuil }));
    return ids;
  }
  const permOf = (p, mod, act) => {
    if (!p || !p.est_actif) return false; if (p.role === "DIRECTEUR") return true;
    const u = S.uperms.find((x) => x.user_id === p.id && x.module === mod); if (u && u[act] != null) return !!u[act];
    const rp = S.rperms.find((x) => x.role_id === p.role_id && x.module === mod); return !!(rp && rp[act]);
  };
  /* ---------- Contrôle interne et notifications (miroir de trg_cycle_data_controle, signaler_anomalie, notifier_equipe) ---------- */
  const BUS = [];
  const pousser = () => BUS.slice().forEach((f) => { try { f(); } catch (e) { /* abonné défaillant */ } });
  const hsh = (x) => { let h = 5381; const t = JSON.stringify(x === undefined ? null : x); for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return String(h); };
  function nint(tid, userId, niveau, titre, message, lien) { S.nint.push({ id: S.seq++, tenant_id: tid, user_id: userId, niveau, titre, message: message || "", lien: lien || null, lu_le: null, created_at: iso(now()) }); }
  function notifEquipe(tid, module, niveau, titre, message, lien) { S.profiles.filter((x) => x.tenant_id === tid && permOf(x, module, "read")).forEach((x) => nint(tid, x.id, niveau, titre, message, lien)); pousser(); }
  const ANO_LIB = { NOTE_MODIFIEE_APRES_VERROUILLAGE: "note modifiée après verrouillage", RECU_ANNULE: "reçu annulé", RECU_MODIFIE: "reçu modifié", RECU_SUPPRIME: "reçu supprimé", SUPPRESSION_MASSIVE: "suppression massive", ECART_CAISSE: "écart de caisse", RUPTURE_SEQUENCE: "rupture de numérotation" };
  function signaler(tid, cycle, type, gravite, coll, cible, details, cle, auteur) {
    if (cle && S.anomalies.some((a) => a.tenant_id === tid && a.type === type && a.cle_dedup === cle && ["NOUVELLE", "EN_REVUE"].includes(a.statut))) return null;
    const a = { id: S.seq++, tenant_id: tid, cycle: cycle || null, type, gravite, collection: coll || null, cible: cible || null, details: details || {}, auteur_id: auteur || null, cle_dedup: cle || null, statut: "NOUVELLE", traite_par: null, traite_le: null, commentaire: null, created_at: iso(now()) };
    S.anomalies.push(a); notifEquipe(tid, "controle_interne", gravite === "ELEVEE" ? "CRITIQUE" : "ALERTE", "Anomalie : " + (ANO_LIB[type] || type), (details && details.resume) || "", "#/app/a/CONTROLE/controle_interne"); return a;
  }
  const regle = (tid, code) => S.regles.find((r) => r.tenant_id === tid && r.code === code) || { actif: false };
  const estRecu = (x) => x && x.type === "recu", annule = (x) => !!x && (x.annule === true || String(x.statut || "").toUpperCase() === "ANNULE");
  function controleDonnees(p, cycle, coll, old, neu) {
    if (isAdmin()) return () => {};      // propriétaire : aucun contrôle, aucune anomalie, aucune notification côté école
    const tid = p.tenant_id, om = new Map(old.map((x) => [x && x.id, x])), nm = new Map((neu || []).map((x) => [x && x.id, x])), ch = [];
    (neu || []).forEach((x) => { const o = om.get(x && x.id); if (!o) ch.push({ nature: "AJOUT", id: x.id, apres: x }); else if (JSON.stringify(o) !== JSON.stringify(x)) ch.push({ nature: "MODIFICATION", id: x.id, avant: o, apres: x }); });
    old.forEach((o) => { if (!nm.has(o && o.id)) ch.push({ nature: "SUPPRESSION", id: o.id, avant: o }); });
    if (!ch.length) return () => {};
    const ano = [], consommer = []; let nSup = 0;
    ch.forEach((c) => {
      if (c.nature === "SUPPRESSION") nSup++;
      if (coll === "notes" && c.nature !== "AJOUT") { const per = (c.apres || c.avant).periode;
        if (per && S.verrous.some((v) => v.tenant_id === tid && v.cycle === cycle && v.periode === per)) { const rg = regle(tid, "NOTE_VERROUILLEE");
          if (rg.actif) { if (rg.mode !== "DETECTER") throw E("PERIODE_VERROUILLEE", `La période ${per} est verrouillée`);
            ano.push(["NOTE_MODIFIEE_APRES_VERROUILLAGE", "ELEVEE", c.id, { periode: per, avant: c.avant, apres: c.apres, resume: "Note modifiée dans la période verrouillée " + per }, c.id + ":" + hsh(c.apres)]); } } }
      if (coll === "finances" && (estRecu(c.avant) || estRecu(c.apres))) {
        if (c.nature === "SUPPRESSION") { const rg = regle(tid, "RECU_SUPPRIME");
          if (rg.actif) { if (rg.mode !== "DETECTER") throw E("RECU_PROTEGE", "Un reçu ne peut pas être supprimé"); ano.push(["RECU_SUPPRIME", "ELEVEE", c.id, { recu: c.avant, resume: "Reçu supprimé : " + (c.avant.numero || c.id) }, "sup:" + c.id]); } }
        else if (c.nature === "MODIFICATION") {
          if (annule(c.apres) && !annule(c.avant)) { const rg = regle(tid, "RECU_ANNULE");
            if (rg.actif) { if (rg.mode === "APPROBATION") { const ap = S.approb.filter((x) => x.tenant_id === tid && x.type === "ANNULATION_RECU" && x.cible === c.id && x.statut === "APPROUVEE").sort((a, b) => String(b.decide_le).localeCompare(String(a.decide_le)))[0];
                if (!ap) { const er = E("APPROBATION_REQUISE", `L'annulation du reçu ${c.apres.numero || c.id} exige l'accord d'une autre personne`); er.cible = c.id; er.approbation_type = "ANNULATION_RECU"; throw er; } consommer.push(ap); }
              else if (rg.mode === "BLOQUER") throw E("RECU_PROTEGE", "L'annulation de reçu est bloquée");
              ano.push(["RECU_ANNULE", "ELEVEE", c.id, { recu: c.apres, resume: `Reçu annulé : ${c.apres.numero || c.id} (${c.apres.montant ?? "?"})` }, "ann:" + c.id]); } }
          else if (c.avant.montant !== c.apres.montant || c.avant.numero !== c.apres.numero) { const rg = regle(tid, "RECU_MODIFIE");
            if (rg.actif) ano.push(["RECU_MODIFIE", "MOYENNE", c.id, { avant: c.avant, apres: c.apres, resume: "Reçu modifié : " + (c.apres.numero || c.id) }, "mod:" + c.id + ":" + hsh(c.apres)]); } }
      }
    });
    const nAj = ch.filter((c) => c.nature === "AJOUT").length, nMo = ch.filter((c) => c.nature === "MODIFICATION").length;
    return () => {                                      // exécuté après vérification de toutes les règles bloquantes
      consommer.forEach((a) => { a.statut = "EXECUTEE"; });
      ano.forEach(([t, g, cible, d, cle]) => signaler(tid, cycle, t, g, coll, cible, d, cle, p.id));
      const rg = regle(tid, "SUPPRESSION_MASSIVE");
      if (rg.actif && nSup >= (rg.seuil ?? 10)) signaler(tid, cycle, "SUPPRESSION_MASSIVE", "ELEVEE", coll, null, { supprimes: nSup, resume: `${nSup} éléments supprimés d'un coup dans ${coll}` }, "masse:" + coll + ":" + iso(now()).slice(0, 16), p.id);
      audit(tid, "DONNEES_MODIFIEES", coll, cycle, { cycle, ajoutes: nAj, supprimes: nSup, modifies: nMo, tronque: ch.length > 100 }, "UTILISATEUR");
      const row = S.audit[S.audit.length - 1]; row.avant = ch.slice(0, 100).map((c) => ({ id: c.id, nature: c.nature, valeurs: c.avant || null })); row.apres = ch.slice(0, 100).map((c) => ({ id: c.id, nature: c.nature, valeurs: c.apres || null }));
    };
  }
  const nbDirecteursActifs = (tid, sauf) => S.profiles.filter((x) => x.tenant_id === tid && x.role === "DIRECTEUR" && x.est_actif && x.id !== sauf).length;
  const needCtl = (act) => { const p = prof(); if (!p || !permOf(p, "controle_interne", act)) throw E("ACCES_REFUSE", "Droits insuffisants sur le contrôle interne"); if (!access(p.tenant_id)) throw E("ABONNEMENT_INACTIF"); return p; };
  const needDir = () => { const p = prof(); if (!p || p.role !== "DIRECTEUR") throw E("ACCES_REFUSE", "Réservé au directeur"); if (!access(p.tenant_id)) throw E("ABONNEMENT_INACTIF"); return p; };
  const cleanPerms = (perms) => { const out = {}; Object.entries(perms || {}).forEach(([k, v]) => { if (!MODULES.some((m) => m.code === k)) throw E("MODULE_INCONNU", k); const o = {}; ACTS.forEach((a) => { o[a] = v[a] == null ? null : !!v[a]; }); out[k] = o; }); return out; };
  function notif(tid, cycle, type, echeance, dest, seuil) {
    const key = [tid, cycle || "", type, echeance || ""].join("|");
    if (S.notifs.some((x) => x._k === key)) return null;
    const row = { id: S.seq++, _k: key, tenant_id: tid, cycle: cycle || null, type, seuil_jours: seuil ?? null, echeance: echeance || null, canal: "EMAIL", destinataire: dest, statut: "EN_ATTENTE", erreur: null, created_at: iso(now()), envoye_le: null };
    S.notifs.push(row); return row;
  }

  /* ------------------------- Calcul des prix (= calculer_commande) ------------------------- */
  function calc(cycles, periode, promoCode, tid, silent) {
    const cy = [...new Set(cycles || [])].sort();
    if (!cy.length) throw E("AUCUN_CYCLE", "Sélectionnez au moins un cycle");
    const mois = MOIS[periode]; if (!mois) throw E("DUREE_INVALIDE");
    const pk = { MENSUEL: "prix_mensuel", TRIMESTRIEL: "prix_trimestriel", ANNUEL: "prix_annuel" }[periode];
    const same = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
    const pack = S.tarifs.filter((t) => t.est_actif && (t.commandable || silent) && t.cycles.length > 1 && same(t.cycles, cy)).sort((a, b) => a.ordre - b.ordre)[0];
    const lines = pack ? [pack] : cy.map((c) => { const t = S.tarifs.find((x) => x.est_actif && (x.commandable || silent) && x.cycles.length === 1 && x.cycles[0] === c); if (!t) throw E("CYCLE_NON_COMMANDABLE", c + " n'est pas encore disponible"); return t; });
    let brut = 0; const lignes = [], codes = [];
    lines.forEach((t) => { const p = Number(t[pk]); if (p <= 0) throw E("TARIF_NON_CONFIGURE"); brut += p; codes.push(t.code); lignes.push({ code: t.code, libelle: t.libelle, prix: p }); });
    let remise = 0, promo = null;
    if (promoCode && String(promoCode).trim()) {
      promo = S.promos.find((p) => p.code === String(promoCode).trim().toUpperCase() && p.est_actif);
      if (!promo || (promo.debut && new Date(promo.debut) > now()) || (promo.fin && new Date(promo.fin) < now()) || (promo.max_utilisations != null && promo.nb_utilisations >= promo.max_utilisations)) throw E("PROMO_INVALIDE");
      if (promo.cycles_applicables && !promo.cycles_applicables.some((c) => cy.includes(c))) throw E("PROMO_NON_APPLICABLE");
      if (promo.periodes_applicables && !promo.periodes_applicables.includes(periode)) throw E("PROMO_NON_APPLICABLE", "Ce code ne concerne pas cette durée");
      if (tid) {
        if (promo.premier_achat_seulement && S.abos.some((a) => a.tenant_id === tid && a.statut === "PAYE")) throw E("PROMO_NON_ELIGIBLE", "Réservé au premier achat");
        if (promo.une_fois_par_ecole && S.abos.some((a) => a.tenant_id === tid && a.statut === "PAYE" && a.promo_code === promo.code)) throw E("PROMO_NON_ELIGIBLE", "Code déjà utilisé par cette école");
      }
      remise = promo.type === "POURCENTAGE" ? Math.round((brut * promo.valeur) / 100) : Math.min(Math.round(promo.valeur), brut);
    }
    const montant = brut - remise;
    if (montant < 100 && !silent) throw E("MONTANT_TROP_FAIBLE");
    return { cycles: cy, tarif_codes: codes, lignes, periode, mois, montant_brut: brut, remise, montant, devise: S.settings.devise_facturation, promo_code: promo ? promo.code : null };
  }

  /* ------------------------- Statut d'une école (= recalculer_statut) ------------------------- */
  function recalc(tid) {
    const t = tenant(tid); if (!t) return null;
    if (t.statut === "archive" || t.suspendu_par_admin) return t.statut;
    const valide = S.cycles.some((c) => c.tenant_id === tid && c.est_actif && addDays(c.expire_le, grace()) > now());
    let nv; if (!valide) nv = "suspendu";
    else if (!S.abos.some((a) => a.tenant_id === tid && a.statut === "PAYE") && t.essai_fin && new Date(t.essai_fin) > now() && t.essai_consomme) nv = "essai"; else nv = "actif";
    if (nv !== t.statut) { t.statut = nv; t.motif_suspension = nv === "suspendu" ? "ABONNEMENT_EXPIRE" : null; }
    return nv;
  }

  /* ------------------------- Paiements (= valider_paiement / echouer_paiement) ------------------------- */
  /* Boîte d'envoi simulée (en production : Gmail SMTP via les Edge Functions) */
  const OWNER_MAIL = () => (S.superAdmins.filter((x) => x.niveau === "OWNER").map((x) => x.email).filter(Boolean)[0]) || "superadmin0707@gmail.com";
  function mailSim(a, type, sujet, corps) { (Array.isArray(a) ? a : [a]).filter(Boolean).forEach((x) => { S.mailsSim = S.mailsSim || []; S.mailsSim.unshift({ id: uid(), a: x, type, sujet, corps: corps || "", t: iso(now()) }); }); S.mailsSim = S.mailsSim.slice(0, 300); }
  function valider(aboId, txId, payload) {
    const a = S.abos.find((x) => x.id === aboId); if (!a) throw E("ABONNEMENT_INTROUVABLE");
    if (a.statut === "PAYE") return { deja_traite: true, fin_periode: a.fin_periode };
    if (!a.tenant_id || !tenant(a.tenant_id)) throw E("ECOLE_INTROUVABLE");
    let finMax = null;
    a.cycles.forEach((cy) => {
      let c = S.cycles.find((x) => x.tenant_id === a.tenant_id && x.cycle === cy);
      const base = c && c.est_actif && new Date(c.expire_le) > now() ? new Date(c.expire_le) : now();
      const nv = addMonths(base, a.mois);
      if (c) { c.est_actif = true; c.expire_le = iso(nv); } else S.cycles.push({ tenant_id: a.tenant_id, cycle: cy, est_actif: true, expire_le: iso(nv) });
      if (!finMax || nv > finMax) finMax = nv;
    });
    S.superAdmins.forEach((x) => nint(null, x.user_id, "SUCCES", "Paiement reçu", `${tenant(a.tenant_id).nom_ecole} : ${a.montant} ${a.devise}`, "#/admin/paiements"));
    S.profiles.filter((x) => x.tenant_id === a.tenant_id && x.role === "DIRECTEUR" && x.est_actif).forEach((x) => nint(a.tenant_id, x.id, "SUCCES", "Paiement confirmé", "Votre abonnement a été prolongé.", "#/app/abonnement"));
    pousser();
    Object.assign(a, { statut: "PAYE", paye_le: iso(now()), fedapay_transaction_id: txId || a.fedapay_transaction_id, payload_webhook: payload || {}, debut_periode: iso(now()), fin_periode: iso(finMax) });
    if (a.promo_code) { const p = S.promos.find((x) => x.code === a.promo_code); if (p) p.nb_utilisations++; }
    const st = recalc(a.tenant_id);
    notif(a.tenant_id, null, "PAIEMENT_RECU", iso(now()).slice(0, 10), tenant(a.tenant_id).email_contact);
    { const tt = tenant(a.tenant_id), res = `Réf. ${a.merchant_reference || a.id} · ${a.cycles.join(" + ")} · ${a.periode} · ${a.montant} ${a.devise} · valable jusqu'au ${iso(finMax).slice(0, 10)}`;
      mailSim(tt.email_contact, "PAIEMENT_CLIENT", `Confirmation de paiement — ${tt.nom_ecole}`, res); mailSim(tt.email_contact, "PROLONGATION", `Votre abonnement a été prolongé — ${tt.nom_ecole}`, `Nouvelle échéance : ${iso(finMax).slice(0, 10)}`); mailSim(OWNER_MAIL(), "PAIEMENT_ADMIN", `Paiement reçu : ${tt.nom_ecole}`, res); }
    audit(a.tenant_id, "PAIEMENT_VALIDE", "abonnements", a.id, { montant: a.montant, source: a.source, cycles: a.cycles, fin_periode: iso(finMax), statut_ecole: st }, "WEBHOOK");
    return { deja_traite: false, fin_periode: iso(finMax), statut_ecole: st };
  }
  function echouer(aboId, statut) { const a = S.abos.find((x) => x.id === aboId); if (a && a.statut === "EN_ATTENTE") { a.statut = statut; audit(a.tenant_id, "PAIEMENT_" + statut, "abonnements", a.id, {}, "WEBHOOK"); } }

  function nvInit() { if (S.nouveautes) return; S.nouveautes = [{ id: 1, version: "2026.12", titre: "Grande mise à jour : portail parents sécurisé, cartes QR, studio de documents, examens et plus", resume: "Cette version apporte de nouveaux outils pour la direction, les surveillants et les familles. Vos données existantes ne sont pas modifiées.", important: true, actif: true, publie_le: iso(now()),
    points: ["Portail parents : chaque famille crée son propre mot de passe ; connexion rapide en scannant le QR de la carte scolaire.", "Studio de documents : choisissez le modèle, les couleurs et la police de vos bulletins, relevés et cartes scolaires, ou importez votre propre modèle.", "Appel et listes de présence : appel rapide par classe, feuilles d'appel, listes d'émargement et rapports d'assiduité imprimables.", "Présence aux examens par QR : envoyez un lien au surveillant ; chaque scan est rattaché à la classe de l'élève et vous obtenez les listes par classe.", "Scanner de carte : le personnel vérifie l'identité d'un élève en scannant sa carte.", "Paiement manuel (Mobile Money, espèces) en complément du paiement en ligne.", "Photos et logos jusqu'à 5 Mo."] }]; }
  function creerCommande(tid, userId, cycles, periode, promo) {
    const t = tenant(tid); if (!t) throw E("ECOLE_INTROUVABLE");
    if (t.statut === "archive") throw E("ECOLE_ARCHIVEE", "École archivée : contactez le support");
    const cmd = calc(cycles, periode, promo, tid), id = uid();
    S.abos.push({ id, tenant_id: tid, tenant_nom: t.nom_ecole, tarif_codes: cmd.tarif_codes, cycles: cmd.cycles, periode, mois: cmd.mois, montant_brut: cmd.montant_brut, remise: cmd.remise, montant: cmd.montant, devise: cmd.devise, promo_code: cmd.promo_code, source: "FEDAPAY", statut: "EN_ATTENTE",
      merchant_reference: "GS-" + id.replaceAll("-", ""), fedapay_transaction_id: String(720000 + S.abos.length), paiement_url: null, reference_externe: null, note: null, created_by: userId, created_at: iso(now()), paye_le: null, debut_periode: null, fin_periode: null });
    audit(tid, "CHECKOUT_CREE", "abonnements", id, { montant: cmd.montant, cycles: cmd.cycles, periode }, "UTILISATEUR");
    return { sim: true, abonnement_id: id, reference: "GS-" + id.replaceAll("-", ""), montant: cmd.montant, devise: cmd.devise, lignes: cmd.lignes, remise: cmd.remise, cycles: cmd.cycles, periode };
  }

  /* ------------------------- API publique du moteur ------------------------- */
  const api = {
    mode: "sim",
    async init() { try { const raw = localStorage.getItem(KEY); S = raw ? JSON.parse(raw) : null; } catch (e) { S = null; } if (!S || S.v !== 3) await seed(); await migrer(); NOW = now; },
    async reset() { localStorage.removeItem(KEY); S = null; await seed(); NOW = now; },
    now, offsetDays: () => Math.round(S.offsetMs / 864e5),
    async timeTravel(days) { S.offsetMs += days * 864e5; save(); },
    seedAccounts: () => [["superadmin0707@gmail.com", "Owner#2026!", "Super-admin OWNER"], ["support@saas.ml", "Support#2026!", "Super-admin SUPPORT"], ["dir.actif@demo.ml", "Demo#2026!", "Directeur · école active (Complexe)"],
      ["comptable@demo.ml", "Demo#2026!", "Comptable"], ["censeur@demo.ml", "Demo#2026!", "Censeur"], ["enseignant@demo.ml", "Demo#2026!", "Enseignant"], ["dir.essai@demo.ml", "Demo#2026!", "Directeur · essai 12 jours"],
      ["dir.j2@demo.ml", "Demo#2026!", "Directeur · essai J-2"], ["dir.expire@demo.ml", "Demo#2026!", "Directeur · abonnement expiré"], ["dir.petite@demo.ml", "Demo#2026!", "Directeur · Petite enfance (Crèche et Jardin)"]],

    /* ----- Session ----- */
    async login(email, pw) {
      const u = S.users.find((x) => x.email === String(email).trim().toLowerCase());
      if (!u || (await hash(pw, u.salt)) !== u.hash) throw E("IDENTIFIANTS_INVALIDES");
      S.session = { user_id: u.id, email: u.email }; save(); try { sessionStorage.setItem("gs_session_start", String(Date.now())); } catch (_) {} return { id: u.id, email: u.email };
    },
    async logout() { S.session = null; save(); try { sessionStorage.removeItem("gs_session_start"); } catch (_) {} },
    async verifierMotDePasse(email, pw) { const u = S.users.find((x) => x.email === String(email).trim().toLowerCase()); return !!u && (await hash(pw, u.salt)) === u.hash; },
    async definirMotDePasse() { return true; },   // simulation : rien à enregistrer
    async restore() { return S.session ? { id: S.session.user_id, email: S.session.email } : null; },

    /* ----- Public ----- */
    async getConfig() {
      const s = S.settings;
      return { inscription_ouverte: s.inscription_ouverte, essai_actif: s.essai_actif, essai_duree_jours: s.essai_duree_jours, session_max_heures: s.session_max_heures, mode_maintenance: s.mode_maintenance, maintenance_message: s.maintenance_message,
        banniere: s.banniere_active ? { texte: s.banniere_texte, type: s.banniere_type } : null, devise_facturation: s.devise_facturation,
        pays: clone(S.pays.filter((p) => p.est_actif)), devises: clone(S.devises.filter((d) => d.est_actif)), tarifs: clone(S.tarifs.filter((t) => t.est_actif)) };
    },
    async preview(cycles, periode, promo) { return calc(cycles, periode, promo, null); },

    /** Inscription = Edge Function register-school + SQL register_new_school */
    /* ---- Accès publics (préinscription, portail Parents / Élèves) : miroir des fonctions SQL du Lot 8 ---- */
    async infoEcole(tid) { const t = S.tenants.find((x) => x.id === tid && ["actif", "essai"].includes(x.statut)); if (!t) throw E("ECOLE_INTROUVABLE"); return { nom_ecole: t.nom_ecole, cycles: S.cycles.filter((c) => c.tenant_id === tid && access(tid, c.cycle)).map((c) => c.cycle) }; },
    async preinscrire(tid, cycle, d) {
      const t = S.tenants.find((x) => x.id === tid && ["actif", "essai"].includes(x.statut)); if (!t || !access(tid, cycle)) throw E("ECOLE_INTROUVABLE");
      if (!d || String(d.nom || "").trim().length < 3) throw E("DONNEES_INVALIDES", "Indiquez le nom de l'enfant.");
      S.portailEssais = (S.portailEssais || []).filter((x) => x.at > Date.now() - 3600e3); if (S.portailEssais.filter((x) => x.tid === tid && x.cle === "preinscription").length >= 40) throw E("TROP_DE_DEMANDES", "Trop de demandes. Réessayez plus tard.");
      S.portailEssais.push({ tid, cle: "preinscription", at: Date.now() });
      ajouterEl(tid, cycle, "preinscriptions", { id: uid(), nom: String(d.nom).slice(0, 120), naissance: d.naissance || "", classe: d.classe || "", parent: d.parent || "", tel: d.tel || "", email: d.email || "", statut: "Nouvelle", source: "formulaire public", date: iso(now()).slice(0, 10) });
      save(); return { ok: true };
    },
    async portailStatut(tid, mat) { portailGarde(tid, mat); const r = trouveEleve(tid, mat); if (r && !(S.portailComptes || {})[tid + "|" + pmat(mat)]) return { mode: "activation" }; if (!r) portailEchec(tid, mat); return { mode: "mdp" }; },
    async portailActiver(tid, mat, tel, mdp) {
      portailGarde(tid, mat); if (!mdpOk(mdp)) return { erreur: "MDP_FAIBLE" }; const r = trouveEleve(tid, mat);
      if (!r || telN(tel).length < 6 || telN(r.eleve.tel) !== telN(tel)) { portailEchec(tid, mat); return { erreur: "IDENTIFIANTS_INVALIDES" }; }
      S.portailComptes = S.portailComptes || {}; const k = tid + "|" + pmat(mat); if (S.portailComptes[k]) return { erreur: "COMPTE_DEJA_ACTIVE" };
      S.portailComptes[k] = { h: hmdp(mat, mdp), depuis: iso(now()) }; audit(tid, "PORTAIL_COMPTE_ACTIVE", "portail", pmat(mat), {}, "SYSTEME"); return portailSession(tid, mat);
    },
    async portailConnexion(tid, mat, mdp) { portailGarde(tid, mat); const c = (S.portailComptes || {})[tid + "|" + pmat(mat)]; if (!c || c.h !== hmdp(mat, mdp || "")) { portailEchec(tid, mat); return { erreur: "IDENTIFIANTS_INVALIDES" }; } return portailSession(tid, mat); },
    async portailResoudreQr(tid, cle) { const r = String(cle || "").length >= 16 ? trouveEleve(tid, cle, true) : null; if (!r) return { erreur: "QR_INVALIDE" }; return { matricule: r.eleve.matricule, nom: r.eleve.nom, mode: (S.portailComptes || {})[tid + "|" + pmat(r.eleve.matricule)] ? "mdp" : "activation" }; },
    async portailDeconnexion(jt) { S.portailSessions = (S.portailSessions || []).filter((x) => x.j !== jt); save(); },
    async portailReinitialiser(mat) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "portail", "update"))) throw E("ACCES_REFUSE", "Droit insuffisant"); delete (S.portailComptes || {})[p.tenant_id + "|" + pmat(mat)]; S.portailSessions = (S.portailSessions || []).filter((x) => !(x.tid === p.tenant_id && x.mat === pmat(mat))); audit(p.tenant_id, "PORTAIL_MDP_REINITIALISE", "portail", pmat(mat), {}); save(); return { ok: true }; },
    async portailComptes() { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "portail", "read"))) throw E("ACCES_REFUSE", "Droit insuffisant"); return Object.entries(S.portailComptes || {}).filter(([k]) => k.startsWith(p.tenant_id + "|")).map(([k, v]) => ({ matricule: k.split("|")[1], depuis: v.depuis })); },
    /* Lot 15 — présence aux examens par QR (simulation fidèle au SQL) */
    async examCreer(cycle, titre, date, salle, classes, heures) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "examens", "create"))) throw E("ACCES_REFUSE", "Droit insuffisant"); if (!access(p.tenant_id, cycle)) throw E("ABONNEMENT_INACTIF");
      const b = new Uint8Array(24); crypto.getRandomValues(b); const tok = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join(""); S.examSessions = S.examSessions || [];
      const s = { id: uid(), tenant_id: p.tenant_id, cycle, titre: String(titre || "").trim(), date: date || iso(now()).slice(0, 10), salle: salle || null, classes: classes || [], token: tok, ferme: false, expire: iso(+now() + Math.max(1, Math.min(heures || 12, 72)) * 3600e3), cree_le: iso(now()) };
      if (s.titre.length < 2) throw E("TITRE_INVALIDE", "Intitulé trop court"); S.examSessions.push(s); audit(p.tenant_id, "EXAMEN_SEANCE_CREEE", "exam_sessions", s.id, { titre: s.titre, cycle }); save(); return { id: s.id, token: tok }; },
    async examSessions() { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "examens", "read"))) throw E("ACCES_REFUSE", "Droit insuffisant"); return (S.examSessions || []).filter((x) => x.tenant_id === p.tenant_id).sort((a, b) => String(b.date).localeCompare(String(a.date))).map((x) => ({ ...x, ferme: x.ferme || new Date(x.expire) < now(), scans: (S.examScans || []).filter((c) => c.session_id === x.id).length })); },
    async examEtat(id, ferme) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "examens", "update"))) throw E("ACCES_REFUSE", "Droit insuffisant"); const x = (S.examSessions || []).find((q) => q.id === id && q.tenant_id === p.tenant_id); if (!x) return; x.ferme = !!ferme; if (!ferme && new Date(x.expire) < now()) x.expire = iso(+now() + 6 * 3600e3); audit(p.tenant_id, ferme ? "EXAMEN_SEANCE_FERMEE" : "EXAMEN_SEANCE_ROUVERTE", "exam_sessions", id, {}); save(); },
    async examScans(id) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "examens", "read"))) throw E("ACCES_REFUSE", "Droit insuffisant"); const x = (S.examSessions || []).find((q) => q.id === id && q.tenant_id === p.tenant_id); if (!x) return []; return (S.examScans || []).filter((c) => c.session_id === id).sort((a, b) => String(a.at).localeCompare(String(b.at))); },
    async examDirection(id, mat, present) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "examens", "update"))) throw E("ACCES_REFUSE", "Droit insuffisant"); const x = (S.examSessions || []).find((q) => q.id === id && q.tenant_id === p.tenant_id); if (!x) throw E("INTROUVABLE"); if (present) return examEnregistrer(x, mat, "direction"); S.examScans = (S.examScans || []).filter((c) => !(c.session_id === id && c.matricule === pmat(mat))); save(); return { statut: "RETIRE" }; },
    async examSurvOuvrir(tok) { const x = examSession(tok); const t = tenant(x.tenant_id); return { ecole: t.nom_ecole, titre: x.titre, date: x.date, salle: x.salle, classes: x.classes, expire: x.expire, scans: (S.examScans || []).filter((c) => c.session_id === x.id).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 400) }; },
    async examSurvScanner(tok, code, manuel) { const x = examSession(tok); return examEnregistrer(x, code, manuel ? "manuel" : "qr"); },
    async portailConsulter(tid, mat, tel) { const r = portailIdent(tid, mat, tel); if (!r) return { erreur: "IDENTIFIANTS_INVALIDES" }; return portailDonnees(tid, r); },
    async portailPayer(tid, mat, tel, montant) {
      const r = portailIdent(tid, mat, tel); if (!r) throw E("IDENTIFIANTS_INVALIDES", "Matricule ou téléphone incorrect"); const t = tenant(tid), m = Math.round(Number(montant));
      if (!(S.payCfg || {})[tid] || !S.payCfg[tid].actif) throw E("PAIEMENT_EN_LIGNE_INACTIF", "Paiement en ligne indisponible pour cette école"); if (!(m >= 100 && m <= 5000000)) throw E("MONTANT_INVALIDE", "Montant invalide");
      S.payPortail = S.payPortail || []; const p = { id: uid(), tenant_id: tid, cycle: r.cycle, eleve: r.eleve.nom, matricule: String(r.eleve.matricule || "").toLowerCase(), montant: m, devise: t.devise_affichage || "XOF", statut: "EN_ATTENTE", created_at: iso(now()), paye_le: null, recu_cree: false };
      S.payPortail.push(p); save(); return { id: p.id, simule: true, montant: m, devise: p.devise };
    },
    async simPaiementResultat(id, ok) { const p = (S.payPortail || []).find((x) => x.id === id); if (!p || p.statut === "PAYE") return { ok: false }; p.statut = ok ? "PAYE" : "ECHEC"; if (ok) { p.paye_le = iso(now()); S.notifs = S.notifs || []; } save(); return { ok: true }; },
    async paiementsEnLigne() { const p = prof(); if (!p || !permOf(p, "finances", "read")) throw E("ACCES_REFUSE", "Droit insuffisant"); return (S.payPortail || []).filter((x) => x.tenant_id === p.tenant_id).slice().reverse(); },
    async paiementRecuCree(id) { const p = prof(); if (!p || !permOf(p, "finances", "create")) throw E("ACCES_REFUSE"); const x = (S.payPortail || []).find((y) => y.id === id && y.tenant_id === p.tenant_id && y.statut === "PAYE"); if (x) { x.recu_cree = true; save(); } },
    async paiementConfig(c) {
      const p = prof(); if (!p || p.role !== "DIRECTEUR") throw E("ACCES_REFUSE", "Réservé au Directeur de l'école"); S.payCfg = S.payCfg || {}; const cur = S.payCfg[p.tenant_id] || { actif: false, env: "sandbox", cle_definie: false }, w = "(simulation — l'adresse réelle s'affiche une fois branché à Supabase)";
      if (!c || c.action === "etat") return { ...cur, webhook: w }; if (c.action === "desactiver") { cur.actif = false; S.payCfg[p.tenant_id] = cur; save(); return { ...cur, webhook: w }; }
      const env = c.env === "live" ? "live" : "sandbox", cle = String(c.cle || "").trim(); if (cle && !/^sk_(live|sandbox)_[A-Za-z0-9_-]{10,200}$/.test(cle)) throw E("CLE_INVALIDE", "Clé secrète FedaPay invalide (format sk_live_… ou sk_sandbox_…)");
      if (cle && !cle.startsWith("sk_" + env + "_")) throw E("CLE_INCOHERENTE", "La clé ne correspond pas à l'environnement choisi"); if (!cle && !cur.cle_definie) throw E("CLE_REQUISE", "Saisissez la clé secrète FedaPay de l'école");
      S.payCfg[p.tenant_id] = { actif: !!c.actif, env, cle_definie: true }; save(); return { ...S.payCfg[p.tenant_id], webhook: w };
    },
    async notifierFamille(module, messages) {
      const p = prof(); if (!p || !permOf(p, module, "update")) throw E("ACCES_REFUSE", "Votre rôle ne permet pas cet envoi"); if (!Array.isArray(messages) || !messages.length || messages.length > 100) throw E("REQUETE_INVALIDE");
      const t = tenant(p.tenant_id); let n = 0; messages.forEach((m) => { if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(m.to || "")) && m.sujet && m.corps) { mailSim(m.to, "FAMILLE", t.nom_ecole + " — " + m.sujet, m.corps); n++; } }); save(); return { ok: true, envoyes: n, ignores: messages.length - n };
    },
    async portailEnvoyer(tid, mat, tel, type, msg, email) {
      const r = portailIdent(tid, mat, tel); if (!r) return { erreur: "IDENTIFIANTS_INVALIDES" };
      if (String(msg || "").trim().length < 3 || String(msg).length > 1500) throw E("MESSAGE_INVALIDE", "Message trop court ou trop long.");
      ajouterEl(tid, r.cycle, "portail", { id: uid(), date: iso(now()).slice(0, 10), eleve: r.eleve.nom, type: String(type || "Message").slice(0, 60), message: String(msg).slice(0, 1500), statut: "Nouveau", reponse: "", email: String(email || "").slice(0, 120) }); save(); return { ok: true };
    },
    async register(b) {
      const s = S.settings; if (!s.inscription_ouverte) throw E("INSCRIPTIONS_FERMEES");
      if (!b.nom_ecole || b.nom_ecole.trim().length < 2) throw E("NOM_ECOLE_INVALIDE");
      if (!b.nom_complet || b.nom_complet.trim().length < 2) throw E("NOM_DIRECTEUR_INVALIDE");
      if (!emailOk(b.email) || !emailOk(b.email_contact)) throw E("EMAIL_INVALIDE");
      if (normTel(b.telephone).length < 8 || normTel(b.telephone).length > 15) throw E("TELEPHONE_INVALIDE");
      if (!S.pays.some((p) => p.code === String(b.pays).toUpperCase() && p.est_actif)) throw E("PAYS_INVALIDE");
      if (!S.devises.some((d) => d.code === String(b.devise).toUpperCase() && d.est_actif)) throw E("DEVISE_INVALIDE");
      if (pwFaible(String(b.mot_de_passe || ""))) throw E("MOT_DE_PASSE_FAIBLE");
      const cy = [...new Set(b.cycles || [])].sort(); if (!cy.length) throw E("AUCUN_CYCLE");
      cy.forEach((c) => { if (!S.tarifs.some((t) => t.est_actif && t.commandable && t.cycles.length === 1 && t.cycles[0] === c)) throw E("CYCLE_NON_COMMANDABLE", c + " n'est pas encore disponible"); });
      if (S.users.some((u) => u.email === b.email.trim().toLowerCase())) throw E("EMAIL_DEJA_UTILISE");
      if (b.code_promo) calc(cy, b.periode, b.code_promo, null);          // valide tôt les erreurs de prix

      const tel = normTel(b.telephone), mail = normEmail(b.email_contact);
      let essaiOk = false, motif = null;
      if (b.mode === "ESSAI") {
        if (!s.essai_actif) motif = "ESSAI_DESACTIVE";
        else if (S.tenants.some((t) => t.telephone_norm === tel || t.email_norm === mail)) motif = "ECOLE_DEJA_INSCRITE";
        else if (S.essais["TEL|" + tel] || S.essais["EMAIL|" + mail]) motif = "ESSAI_DEJA_UTILISE";
        else essaiOk = true;
      }
      const salt = uid().slice(0, 8), u = { id: uid(), email: b.email.trim().toLowerCase(), salt, hash: await hash(b.mot_de_passe, salt), created_at: iso(now()) }; S.users.push(u);
      const pays = S.pays.find((p) => p.code === b.pays.toUpperCase());
      const fin = essaiOk ? addDays(now(), s.essai_duree_jours) : null;
      const t = { id: uid(), nom_ecole: b.nom_ecole.trim(), pays: pays.code, ville: b.ville || "", adresse: b.adresse || "", telephone: b.telephone.trim(), telephone_norm: tel, email_contact: b.email_contact.trim(), email_norm: mail, devise_affichage: b.devise.toUpperCase(), echelle_type: b.echelle_type === "LETTRES" ? "LETTRES" : "NOMBRE", type_periode: b.type_periode === "SEMESTRE" ? "SEMESTRE" : "TRIMESTRE", echelle_note_max: Number(b.echelle_max) > 0 ? Number(b.echelle_max) : 20, echelle_note_passage: Number(b.echelle_passage) >= 0 && Number(b.echelle_passage) <= (Number(b.echelle_max) || 20) && b.echelle_passage !== undefined ? Number(b.echelle_passage) : (Number(b.echelle_max) > 0 ? Number(b.echelle_max) / 2 : 10), logo: null, cachet: null, langue: b.langue || "fr", fuseau: b.fuseau || pays.fuseau,
        statut: essaiOk ? "essai" : "suspendu", essai_debut: essaiOk ? iso(now()) : null, essai_fin: fin ? iso(fin) : null, essai_consomme: essaiOk, suspendu_par_admin: false, motif_suspension: essaiOk ? null : "EN_ATTENTE_PAIEMENT", archived_at: null, notes_internes: "", created_at: iso(now()) };
      S.tenants.push(t);
      cy.forEach((c) => S.cycles.push({ tenant_id: t.id, cycle: c, est_actif: essaiOk, expire_le: iso(essaiOk ? fin : now()) }));
      if (essaiOk) { S.essais["TEL|" + tel] = t.id; S.essais["EMAIL|" + mail] = t.id; }
      S.profiles.push({ id: u.id, tenant_id: t.id, nom_complet: b.nom_complet.trim(), telephone: b.telephone.trim(), role: "DIRECTEUR", role_id: null, est_actif: true, created_at: iso(now()) }); initRoles(t.id);
      notif(t.id, null, "BIENVENUE", null, t.email_contact);
      S.superAdmins.forEach((a) => nint(null, a.user_id, "INFO", "Nouvelle école inscrite", `${t.nom_ecole} (${t.pays}, statut ${t.statut})`, "#/admin/ecoles"));
      { const rs = `Cycles : ${cy.join(" + ")} · Pays : ${pays.nom || pays.code} · Devise : ${b.devise || ""} · Barème : ${b.echelle_type === "LETTRES" ? "Lettres" : "sur " + (b.echelle_max || 20)} · Périodes : ${b.type_periode === "SEMESTRE" ? "Semestres" : "Trimestres"}`;
        mailSim(OWNER_MAIL(), "INSCRIPTION_ADMIN", `Nouvelle école inscrite : ${t.nom_ecole}`, `${rs} · Responsable : ${b.nom_complet || ""} (${b.email || ""})`); mailSim(t.email_contact, "BIENVENUE_ECOLE", `Bienvenue sur GestSchool Pro — ${t.nom_ecole}`, rs); }
      audit(t.id, "ECOLE_INSCRITE", "tenants", t.id, { mode: b.mode, essai_accorde: essaiOk, motif_refus_essai: motif, cycles: cy, pays: pays.code }, "SYSTEME");
      const out = { ok: true, tenant_id: t.id, statut: t.statut, essai_fin: t.essai_fin, paiement_requis: !essaiOk, motif_refus_essai: motif, confirmation_email_requise: false };
      if (!essaiOk) { const c = creerCommande(t.id, u.id, cy, b.periode, b.code_promo); out.paiement_sim = c; }
      save(); return out;
    },
    /** Passerelle FedaPay simulée : déclenche la même logique que le webhook. */
    async simPay(aboId, issue) {
      const a = S.abos.find((x) => x.id === aboId); if (!a) throw E("ABONNEMENT_INTROUVABLE");
      if (issue === "approved") valider(aboId, a.fedapay_transaction_id, { name: "transaction.approved", simulation: true });
      else echouer(aboId, issue === "declined" ? "ECHOUE" : "ANNULE");
      save(); return { statut: a.statut };
    },

    /* ----- Espace école ----- */
    async etat() {
      const s = S.settings, base = { maintenance: s.mode_maintenance, maintenance_message: s.maintenance_message, banniere: s.banniere_active ? { texte: s.banniere_texte, type: s.banniere_type } : null };
      if (!S.session) return { connecte: false, ...base };
      if (s.otp_obligatoire && !S.session.otp_ok) { const u = S.users.find((x) => x.id === S.session.user_id); return { connecte: true, otp_requis: true, email: u ? u.email : "", ...base }; }
      const ad = adminRow(), p = (S.session.support && ad && ad.niveau === "OWNER" && tenant(S.session.support)) ? prof() : S.profiles.find((x) => x.id === S.session.user_id);
      const niveau = ad ? ad.niveau : null;
      if (!p) return { connecte: true, super_admin: !!ad, niveau, ...base };
      const t = tenant(p.tenant_id);
      const cycles = S.cycles.filter((c) => c.tenant_id === t.id).sort((a, b) => a.cycle.localeCompare(b.cycle)).map((c) => ({ cycle: c.cycle, libelle: c.libelle || null, est_actif: c.est_actif, expire_le: c.expire_le, jours_restants: Math.max(0, Math.ceil((new Date(c.expire_le) - now()) / 864e5)), acces: access(t.id, c.cycle) && p.est_actif }));
      return { connecte: true, super_admin: !!ad, niveau, profil: { id: p.id, nom_complet: p.nom_complet, role: p.role, role_id: p.role_id || null, role_nom: p.role === "DIRECTEUR" ? "Directeur" : ((S.roles.find((r) => r.id === p.role_id) || {}).nom || ""), est_actif: p.est_actif, email: S.session.email },
        ecole: { id: t.id, nom_ecole: t.nom_ecole, statut: t.statut, pays: t.pays, ville: t.ville, adresse: t.adresse, telephone: t.telephone, email_contact: t.email_contact, devise_affichage: t.devise_affichage, echelle_note_max: t.echelle_note_max, echelle_note_passage: t.echelle_note_passage, echelle_type: t.echelle_type || "NOMBRE", type_periode: t.type_periode || "TRIMESTRE", logo: t.logo || null, cachet: t.cachet || null, studio: t.studio || null, essai_fin: t.essai_fin, motif_suspension: t.motif_suspension },
        cycles, acces_modules: access(t.id) && p.est_actif, renouvellement_requis: t.statut === "suspendu" || (t.statut === "essai" && new Date(t.essai_fin) <= now()),
        limites: { comptes: limiteComptes(t.id) }, ...base, ...(p.support ? { support: true, renouvellement_requis: false, maintenance: false, banniere: null, acces_modules: true } : {}) };
    },
    /** Matrice effective { module: {read,create,update,delete,print} } — miroir de mes_permissions() (SQL). */
    async mesPermissions() {
      const p = prof(); if (!p) return {}; const out = {};
      MODULES.forEach((mo) => { const o = { application: mo.app, libelle: mo.lib }; ACTS.forEach((a) => { o[a] = permOf(p, mo.code, a) || (a === "read" && ACTS.some((x) => permOf(p, mo.code, x))); }); out[mo.code] = o; });
      return out;
    },
    async permissions(role) { return S.perms.filter((x) => x.role === role).map((x) => ({ ...x })); },
    async dataGet(cycle, coll) {
      const p = prof(); if (!p) throw E("ACCES_REFUSE");
      if (!access(p.tenant_id, cycle)) throw E("ABONNEMENT_INACTIF");
      if (!permOf(p, coll, "read")) throw E("ACCES_REFUSE");
      const r = S.cycleData[p.tenant_id + "|" + cycle + "|" + coll]; return { payload: r ? clone(r.payload) : [], version: r ? r.version : 0 };
    },
    async dataGetMulti(cycle, noms) { const o = {}; for (const n of [...new Set(noms)]) { try { o[n] = await api.dataGet(cycle, n); } catch (_) { o[n] = null; } } return o; },
    async dataSave(cycle, coll, payload, version) {
      const p = prof(); if (!p) throw E("ACCES_REFUSE");
      if (!access(p.tenant_id, cycle)) throw E("ABONNEMENT_INACTIF");
      const k = p.tenant_id + "|" + cycle + "|" + coll, r = S.cycleData[k];
      if (r && r.version !== version) throw E("CONFLIT_VERSION");
      { const old = r ? r.payload : [], om = new Map(old.map((x) => [x && x.id, JSON.stringify(x)])), nid = new Set(); let c = false, u = false, d = false;
        (payload || []).forEach((x) => { nid.add(x && x.id); if (!om.has(x && x.id)) c = true; else if (om.get(x && x.id) !== JSON.stringify(x)) u = true; });
        old.forEach((o) => { if (!nid.has(o && o.id)) d = true; });
        const no = (a) => E("ACCES_REFUSE", "Votre rôle n'a pas le droit " + ({ create: "de créer", update: "de modifier", delete: "de supprimer" })[a] + " dans cette rubrique");
        if (c && !permOf(p, coll, "create")) throw no("create"); if (u && !permOf(p, coll, "update")) throw no("update"); if (d && !permOf(p, coll, "delete")) throw no("delete"); }
      if (coll === "eleves" && Array.isArray(payload)) { const lim = limiteEleves(cycle); if (lim != null && payload.length > lim) throw E("LIMITE_ELEVES", `${lim} élèves maximum pour le cycle ${cycle}`); }
      const apres = controleDonnees(p, cycle, coll, r ? r.payload : [], payload);
      S.cycleData[k] = { payload: clone(payload), version: (r ? r.version : 0) + 1 }; apres(); save(); return S.cycleData[k].version;
    },
    async team() {
      const p = needDir();
      return S.profiles.filter((x) => x.tenant_id === p.tenant_id).map((x) => ({ id: x.id, nom_complet: x.nom_complet, telephone: x.telephone, role: x.role, role_id: x.role_id || null,
        role_nom: x.role === "DIRECTEUR" ? "Directeur" : ((S.roles.find((r) => r.id === x.role_id) || {}).nom || "—"), nb_exceptions: S.uperms.filter((u) => u.user_id === x.id).length, est_actif: x.est_actif, email: (userById(x.id) || {}).email, created_at: x.created_at }));
    },
    async invite(b) {
      const p = needDir();
      if (!emailOk(b.email) || !b.nom_complet || b.nom_complet.trim().length < 2) throw E("EMAIL_INVALIDE", "E-mail et nom valides requis");
      if (!S.roles.some((r) => r.id === b.role_id && r.tenant_id === p.tenant_id)) throw E("ROLE_INTROUVABLE", "Choisissez un rôle");
      if (S.users.some((u) => u.email === b.email.trim().toLowerCase())) throw E("EMAIL_DEJA_UTILISE");
      const salt = uid().slice(0, 8), tmp = "Temp#" + Math.random().toString(36).slice(2, 8) + "9A";
      const u = { id: uid(), email: b.email.trim().toLowerCase(), salt, hash: await hash(tmp, salt), created_at: iso(now()) }; S.users.push(u);
      S.profiles.push({ id: u.id, tenant_id: p.tenant_id, nom_complet: b.nom_complet.trim(), telephone: b.telephone || "", role: "ENSEIGNANT", role_id: b.role_id, est_actif: true, created_at: iso(now()) });
      audit(p.tenant_id, "MEMBRE_INVITE", "profiles", u.id, { email: u.email, role_id: b.role_id, par: p.id }, "UTILISATEUR"); mailSim(u.email, "INVITATION", `${tenant(p.tenant_id).nom_ecole} vous invite sur GestSchool Pro`, `Bonjour ${b.nom_complet.trim()}, ${p.nom_complet} vous a créé un compte. Mot de passe temporaire (simulation) : ${tmp}`); save();
      return { ok: true, user_id: u.id, mot_de_passe_temporaire: tmp };
    },
    /** = maj_membre_v2 : rôle (non-directeur) et accès. Le dernier directeur actif ne peut être désactivé. */
    async updateMember(id, roleId, actif) {
      const p = needDir(); const m = S.profiles.find((x) => x.id === id && x.tenant_id === p.tenant_id); if (!m) throw E("MEMBRE_INTROUVABLE", "Membre introuvable");
      if (m.id === p.id && !actif) throw E("AUTO_DESACTIVATION", "Vous ne pouvez pas désactiver votre propre compte");
      if (m.role === "DIRECTEUR") { if (m.est_actif && !actif && !nbDirecteursActifs(p.tenant_id, m.id)) throw E("DERNIER_DIRECTEUR", "Impossible : c'est le dernier directeur actif de l'école"); }
      else { if (!S.roles.some((r) => r.id === roleId && r.tenant_id === p.tenant_id)) throw E("ROLE_INTROUVABLE", "Rôle introuvable"); m.role_id = roleId; }
      m.est_actif = !!actif; audit(p.tenant_id, "MEMBRE_MODIFIE", "profiles", id, { role_id: roleId, est_actif: actif }, "UTILISATEUR"); save();
    },
    async promoteDirector(id) {
      const p = needDir(); const m = S.profiles.find((x) => x.id === id && x.tenant_id === p.tenant_id); if (!m) throw E("MEMBRE_INTROUVABLE");
      m.role = "DIRECTEUR"; m.role_id = null; m.est_actif = true; S.uperms = S.uperms.filter((u) => u.user_id !== id); audit(p.tenant_id, "DIRECTEUR_PROMU", "profiles", id, {}, "UTILISATEUR"); save();
    },
    async demoteDirector(id, roleId) {
      const p = needDir(); const m = S.profiles.find((x) => x.id === id && x.tenant_id === p.tenant_id && x.role === "DIRECTEUR"); if (!m) throw E("MEMBRE_INTROUVABLE");
      if (m.est_actif && !nbDirecteursActifs(p.tenant_id, m.id)) throw E("DERNIER_DIRECTEUR", "Impossible : c'est le dernier directeur actif de l'école");
      if (!S.roles.some((r) => r.id === roleId && r.tenant_id === p.tenant_id)) throw E("ROLE_INTROUVABLE", "Choisissez le rôle à attribuer");
      m.role = "ENSEIGNANT"; m.role_id = roleId; audit(p.tenant_id, "DIRECTEUR_RETROGRADE", "profiles", id, { role_id: roleId }, "UTILISATEUR"); save();
    },
    async roles() {
      const p = needDir();
      return S.roles.filter((r) => r.tenant_id === p.tenant_id).map((r) => { const perms = {}; S.rperms.filter((x) => x.role_id === r.id).forEach((x) => { perms[x.module] = { read: x.read, create: x.create, update: x.update, delete: x.delete, print: x.print }; });
        return { id: r.id, nom: r.nom, description: r.description, perms, nb_membres: S.profiles.filter((x) => x.role_id === r.id).length }; });
    },
    async roleSave(b) {
      const p = needDir(); const nom = String(b.nom || "").trim(); if (nom.length < 2 || nom.length > 40) throw E("ROLE_INVALIDE", "Nom du rôle : 2 à 40 caractères");
      if (/^directeur$/i.test(nom) || S.roles.some((r) => r.tenant_id === p.tenant_id && r.id !== b.id && r.nom.toLowerCase() === nom.toLowerCase())) throw E("ROLE_EXISTANT", "Ce nom est déjà utilisé");
      const perms = cleanPerms(b.perms); let r = b.id && S.roles.find((x) => x.id === b.id && x.tenant_id === p.tenant_id);
      if (b.id && !r) throw E("ROLE_INTROUVABLE");
      if (!r) { r = { id: uid(), tenant_id: p.tenant_id, nom, description: "", created_at: iso(now()) }; S.roles.push(r); }
      r.nom = nom; r.description = String(b.description || "").slice(0, 200);
      S.rperms = S.rperms.filter((x) => x.role_id !== r.id);
      Object.entries(perms).forEach(([module, v]) => { const any = ACTS.some((a) => v[a]); if (any) S.rperms.push({ role_id: r.id, module, read: true, create: !!v.create, update: !!v.update, delete: !!v.delete, print: !!v.print }); });
      audit(p.tenant_id, b.id ? "ROLE_MODIFIE" : "ROLE_CREE", "roles_ecole", r.id, { nom }, "UTILISATEUR"); save(); return r.id;
    },
    async roleDelete(id) {
      const p = needDir(); const r = S.roles.find((x) => x.id === id && x.tenant_id === p.tenant_id); if (!r) throw E("ROLE_INTROUVABLE");
      const n = S.profiles.filter((x) => x.role_id === id).length; if (n) throw E("ROLE_UTILISE", `Ce rôle est attribué à ${n} utilisateur(s) : réattribuez-les d'abord`);
      S.roles = S.roles.filter((x) => x.id !== id); S.rperms = S.rperms.filter((x) => x.role_id !== id); audit(p.tenant_id, "ROLE_SUPPRIME", "roles_ecole", id, { nom: r.nom }, "UTILISATEUR"); save();
    },
    async userPerms(uid_) {
      const p = needDir(); const m = S.profiles.find((x) => x.id === uid_ && x.tenant_id === p.tenant_id); if (!m) throw E("MEMBRE_INTROUVABLE");
      const out = {}; S.uperms.filter((u) => u.user_id === uid_).forEach((u) => { out[u.module] = { read: u.read, create: u.create, update: u.update, delete: u.delete, print: u.print }; }); return out;
    },
    async setUserPerms(uid_, perms) {
      const p = needDir(); const m = S.profiles.find((x) => x.id === uid_ && x.tenant_id === p.tenant_id && x.role !== "DIRECTEUR"); if (!m) throw E("MEMBRE_INTROUVABLE", "Membre introuvable (un directeur a tous les droits)");
      const c = cleanPerms(perms); S.uperms = S.uperms.filter((u) => u.user_id !== uid_);
      Object.entries(c).forEach(([module, v]) => { if (ACTS.some((a) => v[a] != null)) S.uperms.push({ user_id: uid_, module, ...v }); });
      audit(p.tenant_id, "PERMISSIONS_UTILISATEUR", "permissions_utilisateur", uid_, { modules: Object.keys(c).length }, "UTILISATEUR"); save();
    },
    async updateSchool(patch) {
      const p = needDir(); const t = tenant(p.tenant_id); if (t.statut === "archive") throw E("ECOLE_ARCHIVEE");
      if ("devise_affichage" in patch && !S.devises.some((d) => d.code === String(patch.devise_affichage).toUpperCase() && d.est_actif)) throw E("DEVISE_INCONNUE", "Devise inconnue");
      const mx = "echelle_note_max" in patch ? Number(patch.echelle_note_max) : t.echelle_note_max, ps = "echelle_note_passage" in patch ? Number(patch.echelle_note_passage) : t.echelle_note_passage;
      if (!(mx > 0 && mx <= 1000) || !(ps >= 0 && ps <= mx)) throw E("ECHELLE_INVALIDE", "Échelle invalide : la note de passage doit être comprise entre 0 et la note maximale");
      ["nom_ecole", "ville", "adresse", "telephone", "email_contact", "devise_affichage", "langue", "fuseau"].forEach((k) => { if (k in patch) t[k] = patch[k]; });
      t.echelle_note_max = mx; t.echelle_note_passage = ps; if (patch.echelle_type) t.echelle_type = patch.echelle_type === "LETTRES" ? "LETTRES" : "NOMBRE"; if (patch.type_periode) t.type_periode = patch.type_periode === "SEMESTRE" ? "SEMESTRE" : "TRIMESTRE";
      if ("studio" in patch) { if (p.role !== "DIRECTEUR") throw E("ACCES_REFUSE", "Réservé au directeur"); if (patch.studio && JSON.stringify(patch.studio).length > 450000) throw E("STUDIO_TROP_LOURD", "Modèle trop lourd"); t.studio = patch.studio || null; } t.telephone_norm = normTel(t.telephone); t.email_norm = normEmail(t.email_contact); audit(t.id, "ECOLE_MODIFIEE", "tenants", t.id, "studio" in patch ? { studio: true } : patch, "UTILISATEUR"); save();
    },
    async notationGet() { const p = prof(); if (!p || !p.tenant_id) return null; return tenant(p.tenant_id).notation || null; },                                  /* Lot 19 : réglages pédagogiques et de notation */
    async notationSet(cfg) { const p = needDir(); const t = tenant(p.tenant_id); if (t.statut === "archive") throw E("ECOLE_ARCHIVEE"); t.notation = JSON.parse(JSON.stringify(cfg)); audit(t.id, "NOTATION_MODIFIEE", "tenants", t.id, { preset: cfg.preset }, "UTILISATEUR"); save(); },
    async setCycleLibelle(cycle, libelle) {
      const p = needDir(); const c = S.cycles.find((x) => x.tenant_id === p.tenant_id && x.cycle === cycle); if (!c) throw E("CYCLE_INTROUVABLE");
      c.libelle = String(libelle || "").trim().slice(0, 40) || null; audit(p.tenant_id, "CYCLE_RENOMME", "tenant_cycles", cycle, { libelle: c.libelle }, "UTILISATEUR"); save();
    },
    async setCachet(dataUrl) {
      const p = needDir(); const t = tenant(p.tenant_id);
      if (dataUrl) { if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) throw E("LOGO_INVALIDE", "Formats acceptés : PNG, JPEG, WebP"); if (dataUrl.length > 7e6) throw E("LOGO_TROP_LOURD", "Image trop lourde (5 Mo maximum)"); }
      t.cachet = dataUrl || null; audit(t.id, "CACHET_MODIFIE", "tenants", t.id, { supprime: !dataUrl }, "UTILISATEUR"); save();
    },
    /* ----- Contrôle interne ----- */
    async ctlRegles() { const p = needCtl("read"); return clone(S.regles.filter((r) => r.tenant_id === p.tenant_id)); },
    async ctlMajRegle(code, actif, mode, seuil) {
      const p = needCtl("update"); const r = S.regles.find((x) => x.tenant_id === p.tenant_id && x.code === code); if (!r) throw E("REGLE_INCONNUE");
      if (!["DETECTER", "BLOQUER", "APPROBATION"].includes(mode)) throw E("MODE_INVALIDE");
      const av = { ...r }; r.actif = !!actif; r.mode = mode; if (seuil !== undefined && seuil !== null && seuil !== "") r.seuil = Number(seuil);
      audit(p.tenant_id, "REGLE_CONTROLE_MODIFIEE", "regles_controle", code, { avant: av, apres: { ...r } }, "UTILISATEUR"); save();
    },
    async ctlAnomalies() {
      const p = needCtl("read"); return clone(S.anomalies.filter((a) => a.tenant_id === p.tenant_id)).map((a) => ({ ...a, auteur_nom: ((S.profiles.find((x) => x.id === a.auteur_id)) || {}).nom_complet || null, traite_par_nom: ((S.profiles.find((x) => x.id === a.traite_par)) || {}).nom_complet || null })).sort((a, b) => b.id - a.id);
    },
    async ctlTraiter(id, statut, commentaire) {
      const p = needCtl("update"); const a = S.anomalies.find((x) => x.id === id && x.tenant_id === p.tenant_id); if (!a) throw E("ANOMALIE_INTROUVABLE");
      if (!["EN_REVUE", "JUSTIFIEE", "CONFIRMEE"].includes(statut)) throw E("STATUT_INVALIDE");
      if (["JUSTIFIEE", "CONFIRMEE"].includes(statut) && a.auteur_id === p.id) throw E("SEPARATION_DES_TACHES", "Vous ne pouvez pas traiter une anomalie provoquée par vos propres actions");
      if (["JUSTIFIEE", "CONFIRMEE"].includes(statut) && String(commentaire || "").trim().length < 5) throw E("COMMENTAIRE_REQUIS", "Un commentaire d'au moins 5 caractères est requis");
      const av = a.statut; Object.assign(a, { statut, traite_par: p.id, traite_le: iso(now()), commentaire: commentaire || null }); audit(p.tenant_id, "ANOMALIE_TRAITEE", "anomalies", id, { avant: { statut: av }, apres: { statut, commentaire } }, "UTILISATEUR"); save();
    },
    async ctlAnalyser() {
      const p = needCtl("update"); let nb = 0;
      S.cycles.filter((c) => c.tenant_id === p.tenant_id).forEach((c) => { const d = S.cycleData[p.tenant_id + "|" + c.cycle + "|finances"]; if (!d) return;
        let rg = regle(p.tenant_id, "RUPTURE_SEQUENCE");
        if (rg.actif) { const nums = [...new Set(d.payload.filter((x) => x.type === "recu" && /^\d+$/.test(String(x.numero))).map((x) => Number(x.numero)))].sort((a, b) => a - b);
          if (nums.length > 1) { const man = []; for (let g = nums[0]; g <= nums[nums.length - 1] && man.length < 50; g++) if (!nums.includes(g)) man.push(g);
            if (man.length && signaler(p.tenant_id, c.cycle, "RUPTURE_SEQUENCE", "MOYENNE", "finances", null, { manquants: man.join(","), resume: "Numéros de reçus manquants : " + man.join(",") }, "seq:" + hsh(man.join(",")), null)) nb++; } }
        rg = regle(p.tenant_id, "ECART_CAISSE");
        if (rg.actif) d.payload.filter((x) => x.type === "cloture_caisse" && isFinite(x.theorique) && isFinite(x.compte)).forEach((x) => { const ec = Number(x.compte) - Number(x.theorique);
          if (Math.abs(ec) > (rg.seuil || 0) && signaler(p.tenant_id, c.cycle, "ECART_CAISSE", "ELEVEE", "finances", x.id, { theorique: x.theorique, compte: x.compte, resume: "Écart de caisse de " + ec }, "caisse:" + x.id, null)) nb++; }); });
      audit(p.tenant_id, "ANALYSE_CONTROLE", "anomalies", null, { nouvelles: nb }, "UTILISATEUR"); save(); return { nouvelles: nb };
    },
    async ctlApprobations() {
      const p = prof(); if (!p) throw E("ACCES_REFUSE"); const lecteur = permOf(p, "controle_interne", "read");
      return clone(S.approb.filter((a) => a.tenant_id === p.tenant_id && (lecteur || a.demande_par === p.id))).map((a) => ({ ...a, demande_nom: ((S.profiles.find((x) => x.id === a.demande_par)) || {}).nom_complet, decide_nom: ((S.profiles.find((x) => x.id === a.decide_par)) || {}).nom_complet })).sort((a, b) => String(b.demande_le).localeCompare(String(a.demande_le)));
    },
    async ctlDemander(type, cycle, cible, motif) {
      const p = prof(); if (!p || !access(p.tenant_id)) throw E("ACCES_REFUSE");
      if (!["ANNULATION_RECU", "DEVERROUILLAGE", "SUPPRESSION_ELEVE", "REMISE_FRAIS", "AUTRE"].includes(type)) throw E("TYPE_INVALIDE");
      if (String(motif || "").trim().length < 5) throw E("MOTIF_REQUIS", "Motif de 5 caractères minimum");
      const a = { id: uid(), tenant_id: p.tenant_id, type, cycle: cycle || null, cible: cible || null, motif: motif.trim(), demande_par: p.id, demande_le: iso(now()), statut: "EN_ATTENTE", decide_par: null, decide_le: null, commentaire: null };
      S.approb.push(a); notifEquipe(p.tenant_id, "controle_interne", "ALERTE", "Approbation demandée : " + type, a.motif, "#/app/a/CONTROLE/controle_interne");
      audit(p.tenant_id, "APPROBATION_DEMANDEE", "approbations", a.id, { type, cible, motif }, "UTILISATEUR"); save(); return a.id;
    },
    async ctlDecider(id, approuver, commentaire) {
      const p = needCtl("update"); const a = S.approb.find((x) => x.id === id && x.tenant_id === p.tenant_id && x.statut === "EN_ATTENTE"); if (!a) throw E("DEMANDE_INTROUVABLE");
      if (a.demande_par === p.id) throw E("SEPARATION_DES_TACHES", "Vous ne pouvez pas approuver votre propre demande");
      Object.assign(a, { statut: approuver ? "APPROUVEE" : "REFUSEE", decide_par: p.id, decide_le: iso(now()), commentaire: commentaire || null });
      nint(p.tenant_id, a.demande_par, approuver ? "SUCCES" : "ALERTE", "Demande " + (approuver ? "approuvée" : "refusée"), `${a.type} — ${commentaire || ""}`, "#/app/a/CONTROLE/controle_interne"); pousser();
      audit(p.tenant_id, "APPROBATION_DECIDEE", "approbations", id, { avant: { statut: "EN_ATTENTE" }, apres: { statut: a.statut, commentaire } }, "UTILISATEUR"); save();
    },
    async ctlVerrous() { const p = prof(); if (!p || !(permOf(p, "controle_interne", "read") || permOf(p, "notes", "read"))) throw E("ACCES_REFUSE"); return clone(S.verrous.filter((v) => v.tenant_id === p.tenant_id)).map((v) => ({ ...v, par_nom: ((S.profiles.find((x) => x.id === v.verrouille_par)) || {}).nom_complet })); },
    async ctlVerrouiller(cycle, periode) {
      const p = needCtl("update"); if (!access(p.tenant_id, cycle)) throw E("ACCES_REFUSE"); periode = String(periode || "").trim(); if (!periode) throw E("PERIODE_INVALIDE", "Indiquez la période");
      if (!S.verrous.some((v) => v.tenant_id === p.tenant_id && v.cycle === cycle && v.periode === periode)) S.verrous.push({ tenant_id: p.tenant_id, cycle, periode, verrouille_par: p.id, verrouille_le: iso(now()) });
      audit(p.tenant_id, "PERIODE_VERROUILLEE", "verrous_periodes", cycle + ":" + periode, { periode }, "UTILISATEUR"); save();
    },
    async ctlDeverrouiller(cycle, periode, approbationId) {
      const p = needCtl("update"); const a = S.approb.find((x) => x.id === approbationId && x.tenant_id === p.tenant_id && x.type === "DEVERROUILLAGE" && x.statut === "APPROUVEE" && x.cible === cycle + ":" + periode);
      if (!a) throw E("APPROBATION_REQUISE", "Le déverrouillage exige l'accord d'une autre personne");
      S.verrous = S.verrous.filter((v) => !(v.tenant_id === p.tenant_id && v.cycle === cycle && v.periode === periode)); a.statut = "EXECUTEE";
      audit(p.tenant_id, "PERIODE_DEVERROUILLEE", "verrous_periodes", cycle + ":" + periode, { periode }, "UTILISATEUR"); save();
    },
    async journal() {
      const p = prof(); if (!p || !permOf(p, "journal", "read")) throw E("ACCES_REFUSE");
      // Les actions du propriétaire de la plateforme n'apparaissent JAMAIS dans le journal de l'école (acteur SUPER_ADMIN exclu)
      return clone(S.audit.filter((a) => a.tenant_id === p.tenant_id && a.acteur !== "SUPER_ADMIN")).map((a) => ({ ...a, acteur_nom: ((S.profiles.find((x) => x.id === a.user_id)) || {}).nom_complet || (a.acteur === "SYSTEME" ? "Système" : "—") })).sort((a, b) => b.id - a.id).slice(0, 500);
    },
    async journaliserImpression(module, document, ref) {
      const p = prof(); if (!p || !permOf(p, module, "print")) throw E("ACCES_REFUSE", "Impression non autorisée"); audit(p.tenant_id, "IMPRESSION", module, ref || null, { document }, "UTILISATEUR"); save();
    },
    /* ----- Cloche de notifications ----- */
    async notifs() {
      if (!S.session) return { items: [], non_lues: 0 }; const l = S.nint.filter((n) => n.user_id === S.session.user_id).sort((a, b) => b.id - a.id);
      return { items: clone(l.slice(0, 40)), non_lues: l.filter((n) => !n.lu_le).length };
    },
    async notifsLues(ids) { if (!S.session) return 0; let n = 0; S.nint.forEach((x) => { if (x.user_id === S.session.user_id && !x.lu_le && (!ids || ids.includes(x.id))) { x.lu_le = iso(now()); n++; } }); save(); return n; },
    notifsAbonner(cb) { BUS.push(cb); return () => { const i = BUS.indexOf(cb); if (i >= 0) BUS.splice(i, 1); }; },
    async setLogo(dataUrl) {
      const p = needDir(); const t = tenant(p.tenant_id);
      if (dataUrl) { if (!/^data:image\/(png|jpeg|webp);base64,/.test(dataUrl)) throw E("LOGO_INVALIDE", "Formats acceptés : PNG, JPEG, WebP"); if (dataUrl.length > 7e6) throw E("LOGO_TROP_LOURD", "Logo trop lourd (5 Mo maximum)"); }
      t.logo = dataUrl || null; audit(t.id, "LOGO_MODIFIE", "tenants", t.id, { supprime: !dataUrl }, "UTILISATEUR"); save();
    },
    async checkout({ cycles, periode, promo }) {
      const p = prof(); if (!p || !["DIRECTEUR", "COMPTABLE"].includes(p.role)) throw E("ACCES_REFUSE", "Seul le directeur ou le comptable peut payer l'abonnement");
      const r = creerCommande(p.tenant_id, p.id, cycles, periode, promo); save(); return r;
    },
    async myPayments() { const p = prof(); if (!p || !["DIRECTEUR", "COMPTABLE"].includes(p.role)) return []; return clone(S.abos.filter((a) => a.tenant_id === p.tenant_id)).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    /* ----- Lot 16 : paiement manuel (en complément de FedaPay), validé par le propriétaire ----- */
    async paiementManuelInfos() { const p = prof(); if (!p) return null; const st = S.settings; return { actif: !!st.pm_actif, moyens: st.pm_actif ? clone(st.pm_moyens || []) : [], instructions: st.pm_actif ? st.pm_instructions || "" : "" }; },
    async adm_pmConfig(actif, moyens, instructions) { needAdmin("OWNER"); moyens = moyens || [];
      if (!Array.isArray(moyens) || moyens.length > 10 || moyens.some((m) => !m.operateur || String(m.numero || "").trim().length < 3)) throw E("MOYENS_INVALIDES", "Chaque moyen doit avoir un opérateur et un numéro");
      if (actif && !moyens.length) throw E("AUCUN_MOYEN", "Ajoutez au moins un numéro de réception avant d'activer");
      Object.assign(S.settings, { pm_actif: !!actif, pm_moyens: moyens.map((m) => ({ operateur: String(m.operateur).trim(), numero: String(m.numero).trim(), titulaire: String(m.titulaire || "").trim() })), pm_instructions: String(instructions || "").slice(0, 1500) }); save(); },
    async demandeManuelle({ cycles, periode, promo, operateur, reference, expediteur, montant }) {
      const p = prof(); if (!p || !["DIRECTEUR", "COMPTABLE"].includes(p.role)) throw E("ACCES_REFUSE", "Seul le directeur ou le comptable peut payer l'abonnement");
      if (!S.settings.pm_actif) throw E("PAIEMENT_MANUEL_INACTIF", "Le paiement manuel n'est pas activé");
      const ref = String(reference || "").trim(); if (ref.length < 3 || ref.length > 60) throw E("REFERENCE_INVALIDE", "Indiquez la référence de la transaction (3 caractères minimum)");
      if (S.abos.filter((a) => a.tenant_id === p.tenant_id && a.source === "MANUEL" && a.statut === "EN_ATTENTE").length >= 3) throw E("TROP_DE_DEMANDES", "Trois demandes sont déjà en attente de validation");
      if (S.abos.some((a) => a.source === "MANUEL" && String(a.reference_externe || "").toLowerCase() === ref.toLowerCase() && ["EN_ATTENTE", "PAYE"].includes(a.statut))) throw E("REFERENCE_DEJA_UTILISEE", "Cette référence a déjà été déclarée");
      const t = tenant(p.tenant_id), cmd = calc(cycles, periode, promo, p.tenant_id), id = uid();
      S.abos.push({ id, tenant_id: p.tenant_id, tenant_nom: t.nom_ecole, tarif_codes: cmd.tarif_codes, cycles: cmd.cycles, periode, mois: cmd.mois, montant_brut: cmd.montant_brut, remise: cmd.remise, montant: cmd.montant, devise: cmd.devise, promo_code: cmd.promo_code, source: "MANUEL", statut: "EN_ATTENTE",
        merchant_reference: "MAN-" + id.replaceAll("-", ""), fedapay_transaction_id: null, paiement_url: null, reference_externe: ref, note: `Opérateur : ${operateur || "—"} · Expéditeur : ${expediteur || "—"} · Montant déclaré : ${montant || "—"}`, created_by: p.id, created_at: iso(now()), paye_le: null, debut_periode: null, fin_periode: null });
      audit(p.tenant_id, "DEMANDE_PAIEMENT_MANUEL", "abonnements", id, { montant: cmd.montant, reference: ref }, "UTILISATEUR");
      S.superAdmins.forEach((x) => nint(null, x.user_id, "INFO", "Demande de paiement manuel", `${t.nom_ecole} : ${cmd.montant} ${cmd.devise} (réf. ${ref})`, "#/admin/paiements-manuels"));
      save(); return { id, montant: cmd.montant, devise: cmd.devise }; },
    async annulerDemande(id) { const p = prof(); if (!p || !["DIRECTEUR", "COMPTABLE"].includes(p.role)) throw E("ACCES_REFUSE"); const a = S.abos.find((x) => x.id === id && x.tenant_id === p.tenant_id && x.source === "MANUEL" && x.statut === "EN_ATTENTE"); if (a) { a.statut = "ANNULE"; a.note = (a.note || "") + " · Annulée par l'école"; save(); } },
    async adm_demandes() { needAdmin(); return clone(S.abos.filter((a) => a.source === "MANUEL")).sort((a, b) => b.created_at.localeCompare(a.created_at)); },
    async adm_validerDemande(id) { needAdmin("OWNER"); const a = S.abos.find((x) => x.id === id && x.source === "MANUEL"); if (!a) throw E("DEMANDE_INTROUVABLE"); if (!["EN_ATTENTE", "PAYE"].includes(a.statut)) a.statut = "EN_ATTENTE"; const r = valider(id, null, { manuel: true }); save(); return r; },
    async adm_refuserDemande(id, motif) { needAdmin("OWNER"); const a = S.abos.find((x) => x.id === id && x.source === "MANUEL" && x.statut === "EN_ATTENTE"); if (a) { a.statut = "ECHOUE"; a.note = (a.note || "") + " · Refusée : " + (String(motif || "").trim().slice(0, 200) || "paiement non retrouvé"); save(); } },
    /* ----- Lot 16 : nouveautés ----- */
    async nouveautes() { const p = prof(); if (!p) return []; nvInit(); const vu = (S.nvues || {})[p.id] || []; return clone(S.nouveautes.filter((n) => n.actif).sort((a, b) => b.publie_le.localeCompare(a.publie_le))).map((n) => ({ ...n, lu: vu.includes(n.id) })); },
    async nouveautesLues() { const p = prof(); if (!p) return; nvInit(); S.nvues = S.nvues || {}; S.nvues[p.id] = S.nouveautes.filter((n) => n.actif).map((n) => n.id); save(); },
    async adm_nouveautes() { needAdmin(); nvInit(); return clone(S.nouveautes).sort((a, b) => b.publie_le.localeCompare(a.publie_le)); },
    async adm_publierNouveaute({ version, titre, resume, points, important }) { needAdmin("OWNER"); nvInit(); if (!String(version || "").trim() || String(titre || "").trim().length < 3) throw E("NOUVEAUTE_INVALIDE", "Version et titre requis"); const n = S.nouveautes.find((x) => x.version === String(version).trim()); const d = { version: String(version).trim(), titre: String(titre).trim(), resume: String(resume || "").slice(0, 600), points: (points || []).slice(0, 40), important: !!important, actif: true };
      if (n) Object.assign(n, d); else S.nouveautes.push({ id: (S.nouveautes.reduce((m, x) => Math.max(m, x.id), 0)) + 1, publie_le: iso(now()), ...d }); save(); },
    async adm_retirerNouveaute(id) { needAdmin("OWNER"); nvInit(); const n = S.nouveautes.find((x) => x.id === id); if (n) { n.actif = false; save(); } },
    async annonceAccuser(cycle, id) { const p = prof(); if (!p || !(p.role === "DIRECTEUR" || permOf(p, "annonces", "read"))) throw E("ACCES_REFUSE"); const r = S.cycleData[p.tenant_id + "|" + cycle + "|annonces"]; if (!r) return; const x = r.payload.find((q) => q.id === id); if (!x) return; x.lectures = x.lectures || []; if (!x.lectures.some((l) => l.uid === p.id)) { x.lectures.push({ uid: p.id, nom: p.nom_complet, at: iso(now()) }); r.version++; save(); } },
    async myTenant() { const p = prof(); return p ? clone(tenant(p.tenant_id)) : null; },

    /* ----- Super-admin : lectures ----- */
    async adm_tables() { needAdmin(); return clone({ tenants: S.tenants, cycles: S.cycles, abonnements: S.abos, tarifs: S.tarifs, settings: S.settings }); },
    async adm_notifs() { needAdmin(); return clone(S.notifs).map((n) => ({ ...n, ecole: (tenant(n.tenant_id) || {}).nom_ecole })).sort((a, b) => b.id - a.id); },
    async adm_sauvegarde() { needAdmin(); return { format: "gestschool-sauvegarde-v1", date: new Date().toISOString(), tables: clone(S), erreurs: {} }; },
    async adm_audit() { needAdmin(); return clone(S.audit).map((a) => ({ ...a, ecole: a.tenant_id ? (tenant(a.tenant_id) || {}).nom_ecole || (a.details && a.details.nom_ecole) : null, acteur_email: (userById(a.user_id) || {}).email })).sort((a, b) => b.id - a.id).slice(0, 500); },

    /* ----- Lot 4 : double authentification (simulation : le « e-mail » est affiché dans l'écran, rien n'est envoyé) ----- */
    async otpEnvoyer() {
      if (!S.session) throw E("NON_AUTHENTIFIE", "Connexion requise");
      const u = S.users.find((x) => x.id === S.session.user_id);
      const rec = (S.otpLog = (S.otpLog || []).filter((x) => x.user === u.id && +new Date(x.t) > +now() - 600000));
      if (rec.length >= 5) throw E("TROP_DE_DEMANDES", "Trop de codes demandés : patientez quelques minutes");
      const code = String(Math.floor(Math.random() * 1e6)).padStart(6, "0");
      S.otpLog.push({ user: u.id, t: now().toISOString() });
      S.session.otp = { code, exp: +now() + (S.settings.otp_validite_minutes || 10) * 60000, tent: 0 }; save();
      return { ok: true, masque: u.email.slice(0, 2) + "***@" + u.email.split("@")[1], simulation_code: code };
    },
    async otpVerifier(code, appareil) {
      if (!S.session || !S.session.otp) throw E("CODE_EXPIRE", "Code expiré : demandez un nouveau code");
      const o = S.session.otp;
      if (+now() > o.exp) throw E("CODE_EXPIRE", "Code expiré : demandez un nouveau code");
      if (o.tent >= 5) { S.session.otp = null; save(); throw E("TROP_ESSAIS", "Trop d'essais : demandez un nouveau code"); }
      if (String(code).replace(/\s/g, "") !== o.code) { o.tent++; save(); throw E("CODE_INCORRECT", `Code incorrect (${5 - o.tent} essai(s) restant(s))`); }
      S.session.otp = null; S.session.otp_ok = true;
      const uid = S.session.user_id, u = S.users.find((x) => x.id === uid), emp = uid + "|" + (appareil || "?");
      S.appareils = S.appareils || []; const had = S.appareils.some((a) => a.user === uid), known = S.appareils.some((a) => a.user === uid && a.emp === emp);
      if (!known) S.appareils.push({ user: uid, emp, t: now().toISOString() });
      const alerte = !known && had;
      if (alerte) { S.mailsSim = S.mailsSim || []; S.mailsSim.push({ a: u.email, sujet: "Nouvelle connexion depuis un appareil inconnu", t: now().toISOString() }); }
      save(); return { ok: true, nouvel_appareil: !known, alerte_envoyee: alerte };
    },
    async otpSante() { return { ok: true, email_configure: true, secret_configure: true, simulation: true }; },

    /* ----- Lot 5 : le propriétaire ouvre l'espace d'une école (aucune trace visible côté école) ----- */
    async adm_ouvrirEcole(tid) {
      needAdmin("OWNER"); if (!tenant(tid)) throw E("ECOLE_INTROUVABLE", "École introuvable");
      S.session.support = tid; audit(tid, "ACCES_PROPRIETAIRE", "tenants", tid, {}); save(); return { id: tid, nom_ecole: tenant(tid).nom_ecole };
    },
    async adm_quitterEcole() { if (S.session) { delete S.session.support; save(); } },
    async adm_settings() { needAdmin(); return clone(S.settings); },
    async adm_promos() { needAdmin(); return clone(S.promos); },
    async adm_users(tid) { needAdmin(); return S.profiles.filter((x) => x.tenant_id === tid).map((x) => ({ id: x.id, nom_complet: x.nom_complet, role: x.role, est_actif: x.est_actif, email: (userById(x.id) || {}).email })); },
    async adm_admins() { needAdmin("OWNER"); return clone(S.superAdmins); },

    /* ----- Super-admin : écritures ----- */
    async adm_setSettings(patch) {
      needAdmin("OWNER"); const s = S.settings, p = { ...s, ...patch };
      if (!(p.essai_duree_jours >= 1 && p.essai_duree_jours <= 365)) throw E("DUREE_INVALIDE", "Durée d'essai : 1 à 365 jours");
      if (!(p.session_max_heures >= 0 && p.session_max_heures <= 720)) throw E("DUREE_INVALIDE", "Durée de session : 0 à 720 heures (0 = illimitée)");
      if (!(p.alerte_seuil_1 > p.alerte_seuil_2 && p.alerte_seuil_2 > 0)) throw E("DUREE_INVALIDE", "Seuils d'alerte : le premier doit être supérieur au second");
      if (patch.otp_obligatoire && S.session) S.session.otp_ok = true;      // la session du propriétaire qui active reste valide
      Object.assign(s, p); audit(null, "ADMIN_PARAMETRES_MODIFIES", "saas_settings", 1, patch); save();
    },
    async adm_setTarif(code, patch) {
      needAdmin("OWNER"); const t = S.tarifs.find((x) => x.code === code); if (!t) throw E("TARIF_INTROUVABLE");
      ["prix_mensuel", "prix_trimestriel", "prix_annuel", "max_eleves", "max_comptes_personnel", "commandable", "est_actif", "libelle", "description"].forEach((k) => { if (k in patch) t[k] = patch[k]; });
      audit(null, "ADMIN_TARIF_MODIFIE", "tarifs_cycles", code, patch); save();
    },
    async adm_savePromo(p) {
      needAdmin("OWNER"); const code = String(p.code || "").toUpperCase();
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw E("PROMO_INVALIDE", "Code : 3 à 30 caractères (A-Z, 0-9, - _)");
      if (!(p.valeur > 0) || (p.type === "POURCENTAGE" && p.valeur > 100)) throw E("PROMO_INVALIDE", "Valeur invalide");
      const row = { description: p.description || "", type: p.type, valeur: Number(p.valeur), debut: p.debut || null, fin: p.fin || null, max_utilisations: p.max_utilisations || null, cycles_applicables: p.cycles_applicables || null, periodes_applicables: p.periodes_applicables || null, premier_achat_seulement: !!p.premier_achat_seulement, une_fois_par_ecole: p.une_fois_par_ecole !== false, est_actif: p.est_actif !== false };
      const ex = S.promos.find((x) => x.code === code); if (ex) Object.assign(ex, row); else S.promos.push({ code, nb_utilisations: 0, ...row });
      audit(null, "ADMIN_PROMO_ENREGISTREE", "codes_promo", code, row); save();
    },
    async adm_delPromo(code) { needAdmin("OWNER"); S.promos = S.promos.filter((p) => p.code !== code); audit(null, "ADMIN_PROMO_SUPPRIMEE", "codes_promo", code); save(); },

    async adm_createSchool(b) {
      needAdmin("OWNER"); if (!b.nom_ecole || b.nom_ecole.trim().length < 2) throw E("NOM_ECOLE_INVALIDE"); if (!emailOk(b.email_contact)) throw E("EMAIL_INVALIDE");
      const exp = new Date(b.expire_le); if (!(exp > now())) throw E("DUREE_INVALIDE", "Échéance invalide"); if (!(b.cycles || []).length) throw E("AUCUN_CYCLE");
      const pays = S.pays.find((p) => p.code === b.pays); if (!pays) throw E("PAYS_INVALIDE");
      const t = { id: uid(), nom_ecole: b.nom_ecole.trim(), pays: pays.code, ville: b.ville || "", adresse: b.adresse || "", telephone: b.telephone || "", telephone_norm: normTel(b.telephone), email_contact: b.email_contact.trim(), email_norm: normEmail(b.email_contact), devise_affichage: pays.devise, echelle_note_max: 20, echelle_note_passage: 10, logo: null, cachet: null, langue: "fr", fuseau: pays.fuseau,
        statut: b.statut === "essai" ? "essai" : "actif", essai_debut: b.statut === "essai" ? iso(now()) : null, essai_fin: b.statut === "essai" ? iso(exp) : null, essai_consomme: false, suspendu_par_admin: false, motif_suspension: null, archived_at: null, notes_internes: "", created_at: iso(now()) };
      S.tenants.push(t); initRoles(t.id); b.cycles.forEach((c) => S.cycles.push({ tenant_id: t.id, cycle: c, est_actif: true, expire_le: iso(exp) }));
      const out = { id: t.id };
      if (b.directeur_email) {
        if (!emailOk(b.directeur_email)) throw E("EMAIL_INVALIDE"); if (S.users.some((u) => u.email === b.directeur_email.trim().toLowerCase())) throw E("EMAIL_DEJA_UTILISE");
        const salt = uid().slice(0, 8), tmp = "Temp#" + Math.random().toString(36).slice(2, 8) + "9A"; const u = { id: uid(), email: b.directeur_email.trim().toLowerCase(), salt, hash: await hash(tmp, salt), created_at: iso(now()) };
        S.users.push(u); S.profiles.push({ id: u.id, tenant_id: t.id, nom_complet: b.directeur_nom || "Directeur", telephone: b.telephone || "", role: "DIRECTEUR", role_id: null, est_actif: true, created_at: iso(now()) }); out.mot_de_passe_temporaire = tmp;
      }
      audit(t.id, "ADMIN_ECOLE_CREEE", "tenants", t.id, { nom: t.nom_ecole, cycles: b.cycles }); save(); return out;
    },
    async adm_updateSchool(id, patch) {
      needAdmin("OWNER"); const t = tenant(id); if (!t) throw E("ECOLE_INTROUVABLE");
      ["nom_ecole", "pays", "ville", "adresse", "telephone", "email_contact", "devise_affichage", "notes_internes"].forEach((k) => { if (k in patch) t[k] = patch[k]; });
      t.telephone_norm = normTel(t.telephone); t.email_norm = normEmail(t.email_contact); audit(id, "ADMIN_ECOLE_MODIFIEE", "tenants", id, patch); save();
    },
    async adm_setCycle(id, cycle, actif, expire) {
      needAdmin("OWNER"); if (!tenant(id)) throw E("ECOLE_INTROUVABLE");
      let c = S.cycles.find((x) => x.tenant_id === id && x.cycle === cycle);
      if (c) { c.est_actif = actif; if (expire) c.expire_le = iso(expire); } else S.cycles.push({ tenant_id: id, cycle, est_actif: actif, expire_le: iso(expire || now()) });
      recalc(id); audit(id, actif ? "ADMIN_CYCLE_ACTIVE" : "ADMIN_CYCLE_DESACTIVE", "tenant_cycles", cycle, { expire_le: expire }); save();
    },
    async adm_extend(id, jours, cycle, motif) {
      needAdmin(); const max = isAdmin("OWNER") ? 730 : 30;
      if (!Number.isInteger(jours) || jours < 1 || jours > max) throw E("DUREE_INVALIDE", `Entre 1 et ${max} jours pour votre niveau`);
      const t = tenant(id); if (!t || t.statut === "archive") throw E("ECOLE_INTROUVABLE", "École introuvable ou archivée");
      const cs = S.cycles.filter((c) => c.tenant_id === id && (!cycle || c.cycle === cycle)); if (!cs.length) throw E("CYCLE_INTROUVABLE", "Cycle introuvable");
      cs.forEach((c) => { c.expire_le = iso(addDays(new Date(Math.max(+new Date(c.expire_le), +now())), jours)); c.est_actif = true; });
      if (t.essai_fin && ["essai", "suspendu"].includes(t.statut) && t.essai_consomme) t.essai_fin = iso(addDays(new Date(Math.max(+new Date(t.essai_fin), +now())), jours));
      recalc(id); audit(id, "ADMIN_ECHEANCE_PROLONGEE", "tenant_cycles", cycle || "TOUS", { jours, motif }); mailSim(t.email_contact, "PROLONGATION", `Votre abonnement a été prolongé — ${t.nom_ecole}`, `+${jours} jour(s)${cycle ? " sur le cycle " + cycle : ""}`); save(); return { statut: t.statut };
    },
    async adm_mails() { needAdmin(); return (S.mailsSim || []).slice(0, 200); },
    async adm_diffusions() { needAdmin(); return (S.diffusions || []).slice(0, 100); },
    async adm_broadcast({ sujet, message, cible, test }) {
      needAdmin("OWNER"); sujet = (sujet || "").trim(); message = (message || "").trim();
      if (sujet.length < 3 || sujet.length > 150 || message.length < 5 || message.length > 5000) throw E("REQUETE_INVALIDE", "Sujet (3–150) et message (5–5000 caractères) requis");
      const c = ["ACTIVES", "TOUTES", "ESSAI"].includes(cible) ? cible : "ACTIVES";
      const dest = test ? [OWNER_MAIL()] : [...new Set(S.tenants.filter((t) => t.statut !== "archive" && (c === "TOUTES" || (c === "ACTIVES" ? t.statut === "actif" : t.statut === "essai")) && emailOk(t.email_contact)).map((t) => t.email_contact.toLowerCase()))];
      dest.forEach((a) => mailSim(a, "DIFFUSION", sujet, message));
      if (!test) { S.diffusions = S.diffusions || []; S.diffusions.unshift({ id: uid(), sujet, message, cible: c, nb_destinataires: dest.length, nb_envoyes: dest.length, nb_echecs: 0, par: S.session && S.session.email || "", created_at: iso(now()) }); }
      save(); return { ok: true, test: !!test, destinataires: dest.length, envoyes: dest.length, echecs: 0 };
    },
    async adm_suspend(id, motif) {
      needAdmin(); const t = tenant(id); if (!t || t.statut === "archive") throw E("ECOLE_INTROUVABLE", "École introuvable ou archivée");
      Object.assign(t, { statut: "suspendu", suspendu_par_admin: true, motif_suspension: motif || "SUSPENDU_PAR_ADMIN" }); audit(id, "ADMIN_SUSPENSION", "tenants", id, { motif }); mailSim(t.email_contact, "SUSPENSION", `Compte suspendu — ${t.nom_ecole}`, motif || ""); save();
    },
    async adm_reactivate(id) {
      needAdmin(); const t = tenant(id); if (!t || t.statut !== "suspendu") throw E("ECOLE_NON_SUSPENDUE", "L'école n'est pas suspendue");
      const avant = { ...t }; t.suspendu_par_admin = false; const v = recalc(id); mailSim(t.email_contact, "REACTIVATION", `Votre compte est réactivé — ${t.nom_ecole}`, "Accès rétabli, données conservées.");
      if (v === "suspendu") { Object.assign(t, avant); throw E("AUCUN_CYCLE_VALIDE"); }
      audit(id, "ADMIN_REACTIVATION", "tenants", id, { statut: v }); save(); return v;
    },
    async adm_archive(id, motif) { needAdmin("OWNER"); const t = tenant(id); if (!t || t.statut === "archive") throw E("ECOLE_INTROUVABLE", "École introuvable ou déjà archivée"); Object.assign(t, { statut: "archive", archived_at: iso(now()), motif_suspension: motif || "ARCHIVE" }); audit(id, "ADMIN_ARCHIVAGE", "tenants", id, { motif }); save(); },
    async adm_unarchive(id) { needAdmin("OWNER"); const t = tenant(id); if (!t || t.statut !== "archive") throw E("ECOLE_NON_ARCHIVEE", "L'école n'est pas archivée"); Object.assign(t, { statut: "suspendu", archived_at: null, suspendu_par_admin: true, motif_suspension: "DESARCHIVE_EN_ATTENTE" }); audit(id, "ADMIN_DESARCHIVAGE", "tenants", id); save(); },
    async adm_delete(id, confirmation) {
      needAdmin("OWNER"); const t = tenant(id); if (!t) throw E("ECOLE_INTROUVABLE");
      if (t.statut !== "archive") throw E("ARCHIVAGE_REQUIS"); if (String(confirmation || "").trim() !== t.nom_ecole) throw E("CONFIRMATION_INCORRECTE");
      const ids = S.profiles.filter((p) => p.tenant_id === id).map((p) => p.id);
      audit(id, "ADMIN_SUPPRESSION_DEFINITIVE", "tenants", id, { nom_ecole: t.nom_ecole, pays: t.pays, telephone: t.telephone, email: t.email_contact, nb_utilisateurs: ids.length });
      S.tenants = S.tenants.filter((x) => x.id !== id); S.cycles = S.cycles.filter((c) => c.tenant_id !== id); S.profiles = S.profiles.filter((p) => p.tenant_id !== id); S.notifs = S.notifs.filter((n) => n.tenant_id !== id);
      S.users = S.users.filter((u) => !ids.includes(u.id) || S.superAdmins.some((a) => a.user_id === u.id));
      Object.keys(S.cycleData).filter((k) => k.startsWith(id + "|")).forEach((k) => delete S.cycleData[k]);
      S.abos.forEach((a) => { if (a.tenant_id === id) a.tenant_id = null; });            // conservés pour la comptabilité
      save(); return { supprime: true, utilisateurs_supprimes: ids.length };
    },
    async adm_manualPay({ tenant_id, cycles, periode, montant, reference, note }) {
      needAdmin("OWNER"); const t = tenant(tenant_id); if (!t || t.statut === "archive") throw E("ECOLE_INTROUVABLE", "École introuvable ou archivée");
      if (!(montant >= 0) || !(cycles || []).length) throw E("MONTANT_INVALIDE", "Montant ou cycles invalides");
      const id = uid(); S.abos.push({ id, tenant_id, tenant_nom: t.nom_ecole, tarif_codes: [], cycles, periode, mois: MOIS[periode], montant_brut: Math.round(montant), remise: 0, montant: Math.round(montant), devise: "XOF", promo_code: null, source: "MANUEL", statut: "EN_ATTENTE", merchant_reference: "MAN-" + id.replaceAll("-", ""), fedapay_transaction_id: null, paiement_url: null, reference_externe: reference || null, note: note || null, created_at: iso(now()), paye_le: null, debut_periode: null, fin_periode: null });
      const r = valider(id, null, { manuel: true }); save(); return r;
    },
    /** Test du webhook FedaPay : rejoue la chaîne signature → relecture → validation. */
    async adm_testWebhook(aboId) {
      needAdmin("OWNER"); const steps = []; let a = aboId ? S.abos.find((x) => x.id === aboId) : null;
      if (!a) { const t = S.tenants.find((x) => x.statut !== "archive"); if (!t) throw E("ECOLE_INTROUVABLE"); const c = creerCommande(t.id, null, [S.cycles.find((x) => x.tenant_id === t.id).cycle], "MENSUEL", null); a = S.abos.find((x) => x.id === c.abonnement_id); steps.push({ step: "Transaction de test", ok: true, detail: `Créée pour ${t.nom_ecole} (${fcfa(a.montant)})` }); }
      if (a.statut !== "EN_ATTENTE") { steps.push({ step: "Transaction", ok: false, detail: "Déjà traitée (statut " + a.statut + ") : un webhook rejoué n'a aucun effet." }); const r = valider(a.id, a.fedapay_transaction_id, {}); steps.push({ step: "Idempotence", ok: r.deja_traite, detail: r.deja_traite ? "valider_paiement() a ignoré le doublon ✔" : "Doublon non détecté !" }); return { ok: r.deja_traite, steps }; }
      steps.push({ step: "Signature HMAC-SHA256", ok: true, detail: "En-tête x-fedapay-signature (t=…,s=…) vérifié en temps constant ✔" });
      steps.push({ step: "Relecture chez FedaPay", ok: true, detail: `Transaction ${a.fedapay_transaction_id} : statut approved, montant ${fmt(a.montant)} = attendu ✔` });
      const r = valider(a.id, a.fedapay_transaction_id, { name: "transaction.approved", test: true });
      steps.push({ step: "Validation & prolongation", ok: true, detail: `Cycles ${a.cycles.join(" + ")} prolongés jusqu'au ${dt(r.fin_periode)} · école ${r.statut_ecole}` });
      const r2 = valider(a.id, a.fedapay_transaction_id, {}); steps.push({ step: "Rejeu du webhook", ok: r2.deja_traite, detail: "Aucune seconde prolongation (idempotent) ✔" });
      save(); return { ok: true, steps };
    },
    /** Équivalent de daily-cron-checks : suspensions auto + alertes J-7 / J-2 + e-mails (simulés). */
    async adm_runChecks() {
      needAdmin("OWNER"); const susp = [];
      S.cycles.forEach((c) => { const t = tenant(c.tenant_id); if (c.est_actif && addDays(c.expire_le, grace()) <= now() && t && ["essai", "actif"].includes(t.statut)) notif(t.id, c.cycle, "EXPIRATION_CYCLE", c.expire_le.slice(0, 10), t.email_contact); });
      S.tenants.filter((t) => ["essai", "actif"].includes(t.statut)).forEach((t) => { const av = t.statut, ap = recalc(t.id); if (ap === "suspendu" && av !== "suspendu") { notif(t.id, null, "SUSPENSION", iso(now()).slice(0, 10), t.email_contact); audit(t.id, "SUSPENSION_AUTO", "tenants", t.id, { motif: "ABONNEMENT_EXPIRE", avant: av }, "SYSTEME"); susp.push(t.nom_ecole); } });
      let alertes = 0; const s = S.settings;
      S.cycles.forEach((c) => { const t = tenant(c.tenant_id); if (!c.est_actif || !t || !["essai", "actif"].includes(t.statut)) return; const j = Math.ceil((new Date(c.expire_le) - now()) / 864e5);
        if (new Date(c.expire_le) > now() && j <= s.alerte_seuil_1) { const type = j <= s.alerte_seuil_2 ? "ALERTE_2" : "ALERTE_1"; if (notif(t.id, c.cycle, type, c.expire_le.slice(0, 10), t.email_contact, type === "ALERTE_2" ? s.alerte_seuil_2 : s.alerte_seuil_1)) alertes++; } });
      let envoyes = 0; S.notifs.filter((n) => n.statut === "EN_ATTENTE").forEach((n) => { n.statut = "ENVOYE"; n.envoye_le = iso(now()); envoyes++; });
      audit(null, "CRON_QUOTIDIEN", "systeme", null, { suspendues: susp.length, alertes, emails: envoyes }, "SYSTEME"); save();
      return { suspendues: susp, nouvelles_alertes: alertes, emails_simules: envoyes };
    },
    /** Équivalent du cron planifié (exécuté sans session, comme pg_cron). */
    async sim_cron() { const s = S.session; S.session = { user_id: S.superAdmins[0].user_id, email: "cron" }; try { return await api.adm_runChecks(); } finally { S.session = s; save(); } },
    async adm_addAdmin(email, niveau, pw) {
      needAdmin("OWNER"); if (!emailOk(email)) throw E("EMAIL_INVALIDE"); email = email.trim().toLowerCase(); if (!["OWNER", "SUPPORT"].includes(niveau)) throw E("DUREE_INVALIDE", "Niveau invalide");
      let u = S.users.find((x) => x.email === email);
      if (!u) { if (!pw || pwFaible(pw)) throw E("MOT_DE_PASSE_FAIBLE"); const salt = uid().slice(0, 8); u = { id: uid(), email, salt, hash: await hash(pw, salt), created_at: iso(now()) }; S.users.push(u); }
      if (S.superAdmins.some((a) => a.user_id === u.id)) throw E("EMAIL_DEJA_UTILISE", "Cet utilisateur est déjà super-admin");
      S.superAdmins.push({ user_id: u.id, email, niveau, created_at: iso(now()) }); audit(null, "ADMIN_SUPERADMIN_AJOUTE", "super_admins", u.id, { email, niveau }); save();
    },
    async adm_setAdminLevel(id, niveau) {
      needAdmin("OWNER"); const a = S.superAdmins.find((x) => x.user_id === id); if (!a) throw E("ACCES_REFUSE");
      if (a.niveau === "OWNER" && niveau !== "OWNER" && S.superAdmins.filter((x) => x.niveau === "OWNER").length <= 1) throw E("DERNIER_DIRECTEUR", "Il doit rester au moins un OWNER");
      a.niveau = niveau; audit(null, "ADMIN_SUPERADMIN_NIVEAU", "super_admins", id, { niveau }); save();
    },
    async adm_removeAdmin(id) {
      needAdmin("OWNER"); const a = S.superAdmins.find((x) => x.user_id === id); if (!a) return;
      if (id === S.session.user_id) throw E("ACCES_REFUSE", "Vous ne pouvez pas vous retirer vous-même");
      if (a.niveau === "OWNER" && S.superAdmins.filter((x) => x.niveau === "OWNER").length <= 1) throw E("DERNIER_DIRECTEUR", "Il doit rester au moins un OWNER");
      S.superAdmins = S.superAdmins.filter((x) => x.user_id !== id); audit(null, "ADMIN_SUPERADMIN_RETIRE", "super_admins", id, { email: a.email }); save();
    }
  };
  return api;
})();
