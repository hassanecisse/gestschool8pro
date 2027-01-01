/* ======================================================================
   ADAPTATEUR SUPABASE — même contrat que le moteur de simulation.
   Actif uniquement si CONFIG.SUPABASE_URL et CONFIG.SUPABASE_ANON_KEY sont renseignés.
   Toute la sécurité reste côté serveur (RLS, RPC SECURITY DEFINER, Edge Functions).
   ====================================================================== */
const Supa = (() => {
  let sb = null, cache = { tid: null };
  const conv = (error) => { const m = String((error && error.message) || error || "Erreur"); const r = m.match(/^([A-Z][A-Z_]+)(?::\s*([\s\S]*))?$/); return r ? E(r[1], r[2] || r[1]) : E("ERREUR_SERVEUR", m); };
  const ok = ({ data, error }) => { if (error) throw conv(error); return data; };
  // Cache court : l'écran ne refait plus 6 à 8 appels réseau à chaque clic (la latence vers Supabase est élevée depuis l'Afrique de l'Ouest).
  const TTL_CFG = 60000, TTL_ETAT = 20000; let C_CFG = null, C_ETAT = null, C_PERM = null; const URLS = {}; const studioDe = async (tid) => { try { const r = await sb.from("tenants").select("studio").eq("id", tid).maybeSingle(); return r && r.data && r.data.studio && typeof r.data.studio === "object" ? r.data.studio : null; } catch (_) { return null; } };
  /* Lot 21 : cache court des collections (cycle_data) + une seule requête pour plusieurs lectures simultanées.
     Vidé à chaque écriture, changement d'école/de session ou appel de fonction serveur ; jamais écrit sur le disque. */
  const TTL_DATA = 30000; const DC = new Map(), DP = new Map(); let GEN = 0, GROUPE_KO = false;
  const dcKey = (cy, co) => (SUPPORT_TID || cache.tid || "-") + "|" + cy + "|" + co;
  const cl = (v) => (typeof structuredClone === "function" ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  const purgeData = () => { DC.clear(); DP.clear(); GEN++; };
  const purge = () => { C_ETAT = null; C_PERM = null; DC.clear(); DP.clear(); GEN++; };
  const LECTURE = /^(get_|lire_|mes_|mon_|etat_|is_|info_|reglages_|support_etat|support_permissions|previsualiser|portail_consulter)/;
  const rpc = async (n, a) => { if (!LECTURE.test(n)) purge(); return ok(await sb.rpc(n, a || {})); };
  let SUPPORT_TID = null; try { SUPPORT_TID = sessionStorage.getItem("gs_support") || null; } catch (_) {}
  const notifierEvt = (corps) => fn("notify-event", corps, true).catch((e) => console.warn("notify-event :", e && e.message));   // e-mail au mieux : n'échoue jamais l'action
  async function fn(nom, corps, avecJwt = true) {
    const { data: s } = await sb.auth.getSession();
    const h = { "Content-Type": "application/json", apikey: CONFIG.SUPABASE_ANON_KEY, Authorization: "Bearer " + ((avecJwt && s.session && s.session.access_token) || CONFIG.SUPABASE_ANON_KEY) };
    purge();
    let r; try { r = await fetch(`${CONFIG.SUPABASE_URL}/functions/v1/${nom}`, { method: "POST", headers: h, body: JSON.stringify(corps || {}) }); }
    catch (x) { throw E("FONCTION_INJOIGNABLE", "Le service « " + nom + " » ne répond pas (fonction non déployée, « Verify JWT » activé, ou secret APP_URL différent de l'adresse de l'application). Voir DEPLOIEMENT.md, section « Failed to fetch »."); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw E((j.error && j.error.code) || "ERREUR_SERVEUR", (j.error && j.error.message) || "Erreur serveur");
    return j;
  }
  const tarifMap = (t) => ({ ...t, cycles: t.cycles_inclus || t.cycles });
  const api = {
    mode: "supabase",
    async init() {
      if (!window.supabase) { /* Lot 13 : bibliothèque hébergée sur NOTRE domaine (aucun script tiers) ; le CDN ne sert plus que de secours */
        const charge = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("Chargement du client Supabase impossible")); document.head.append(s); });
        try { await charge("/vendor/supabase.min.js"); if (!window.supabase) throw 0; } catch (_) { await charge("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"); }
      }
      sb = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage } }   /* session conservée tant que l'onglet / l'application reste ouvert ; fermer = déconnexion */);
    },
    seedAccounts: () => [], now: () => new Date(), offsetDays: () => 0,
    async login(email, pw) { purge(); C_CFG = null; const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password: pw }); if (error) throw E("IDENTIFIANTS_INVALIDES", error.message); try { sessionStorage.setItem("gs_session_start", String(Date.now())); } catch (_) {} return data.user; },
    async logout() { purge(); C_CFG = null; SUPPORT_TID = null; try { sessionStorage.removeItem("gs_session_start"); } catch (_) {} try { sessionStorage.removeItem("gs_support"); } catch (_) {} await sb.auth.signOut(); cache = { tid: null }; },
    async restore() { const { data } = await sb.auth.getSession(); return data.session ? data.session.user : null; },
    async verifierMotDePasse(email, pw) {   // client temporaire : ne touche pas à la session en cours
      const c = window.supabase.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const { error } = await c.auth.signInWithPassword({ email: String(email).trim(), password: pw }); return !error;
    },
    async definirMotDePasse(pw) { const { error } = await sb.auth.updateUser({ password: pw }); if (error) throw E(/weak|short|pwned|least/i.test(error.message) ? "MOT_DE_PASSE_FAIBLE" : "ERREUR_SERVEUR", /same/i.test(error.message) ? "Choisissez un mot de passe différent de l'ancien." : error.message); },
    async resetPassword(email) { const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] }); if (error) throw conv(error); },

    async getConfig() { if (C_CFG && Date.now() - C_CFG.t < TTL_CFG) return C_CFG.v; const v = await rpc("get_public_config"); C_CFG = { t: Date.now(), v }; return v; },
    async preview(c, p, promo) { return rpc("previsualiser_commande", { p_cycles: c, p_periode: p, p_promo: promo || null }); },
    async register(b) { return fn("register-school", b, false); },
    async infoEcole(tid) { const r = await rpc("info_publique_ecole", { p_tenant: tid }); if (!r) throw Object.assign(new Error("ECOLE_INTROUVABLE"), { code: "ECOLE_INTROUVABLE" }); return r; },
    async preinscrire(tid, cycle, d) { await rpc("deposer_preinscription", { p_tenant: tid, p_cycle: cycle, p_donnees: d }); return { ok: true }; },
    async portailStatut(tid, mat) { return rpc("portail_statut", { p_tenant: tid, p_matricule: mat }); },
    async portailActiver(tid, mat, tel, mdp) { return rpc("portail_activer", { p_tenant: tid, p_matricule: mat, p_tel: tel, p_mdp: mdp }); },
    async portailConnexion(tid, mat, mdp) { return rpc("portail_connexion", { p_tenant: tid, p_matricule: mat, p_mdp: mdp }); },
    async portailResoudreQr(tid, cle) { return rpc("portail_resoudre_qr", { p_tenant: tid, p_cle: cle }); },
    async portailDeconnexion(jt) { try { await rpc("portail_deconnexion", { p_jeton: jt }); } catch (_) { /* session expirée seule */ } },
    async portailReinitialiser(mat) { await rpc("portail_reinitialiser_mdp", { p_matricule: mat }); return { ok: true }; },
    async portailComptes() { return rpc("portail_comptes_actifs"); },
    async examCreer(cycle, titre, date, salle, classes, heures) { return rpc("exam_creer_session", { p_cycle: cycle, p_titre: titre, p_date: date, p_salle: salle || null, p_classes: classes || [], p_heures: heures || 12 }); },
    async examSessions() { return rpc("exam_sessions_liste"); },
    async examEtat(id, ferme) { return rpc("exam_session_etat", { p_id: id, p_ferme: !!ferme }); },
    async examScans(id) { return rpc("exam_scans_liste", { p_id: id }); },
    async examDirection(id, mat, present) { return rpc("exam_scan_direction", { p_id: id, p_matricule: mat, p_present: !!present }); },
    async examSurvOuvrir(tok) { return rpc("exam_surv_ouvrir", { p_token: tok }); },
    async examSurvScanner(tok, code, manuel) { return rpc("exam_surv_scanner", { p_token: tok, p_code: code, p_manuel: !!manuel }); },
    async portailConsulter(tid, mat, tel) { return rpc("portail_consulter", { p_tenant: tid, p_matricule: mat, p_tel: tel }); },
    async portailEnvoyer(tid, mat, tel, type, msg, email) { return rpc("portail_envoyer", { p_tenant: tid, p_matricule: mat, p_tel: tel, p_type: type, p_message: msg, p_email: email || null }); },
    async notifierFamille(module, messages) { return fn("notify-family", { module, messages }); },
    async portailPayer(tid, mat, tel, montant) { return fn("portal-pay", { tenant: tid, matricule: mat, tel, montant }, false); },
    async paiementsEnLigne() { return ok(await sb.from("paiements_portail").select("*").order("created_at", { ascending: false }).limit(200)); },
    async paiementRecuCree(id) { return rpc("paiement_portail_recu_cree", { p_id: id }); },
    async paiementConfig(corps) { return fn("school-fedapay-config", corps || { action: "etat" }); },
    /* Lot 14 : réglages du Studio des documents (colonne tenants.studio) — jamais bloquant si la colonne n'existe pas encore */
    async etat() {
      if (C_ETAT && Date.now() - C_ETAT.t < TTL_ETAT && C_ETAT.sup === SUPPORT_TID) return C_ETAT.v;
      const v = await api._etat(); C_ETAT = { t: Date.now(), v, sup: SUPPORT_TID }; return v;
    },
    async _etat() {
      const { data: s } = await sb.auth.getSession(); if (!s.session) { const c = await rpc("get_public_config"); return { connecte: false, maintenance: c.mode_maintenance, maintenance_message: c.maintenance_message, banniere: c.banniere }; }
      { const f = await rpc("etat_2fa"); if (f && f.obligatoire && !f.verifiee) { const c = await rpc("get_public_config"); return { connecte: true, otp_requis: true, email: f.email || s.session.user.email, maintenance: c.mode_maintenance, maintenance_message: c.maintenance_message, banniere: c.banniere }; } }
      if (SUPPORT_TID) { const e = await rpc("support_etat", { p_tenant: SUPPORT_TID }); cache.tid = SUPPORT_TID; e.profil.email = s.session.user.email; e.ecole.logo = await api.logoUrl(e.ecole.logo_path); e.ecole.cachet = await api.logoUrl(e.ecole.cachet_path); e.ecole.studio = await studioDe(SUPPORT_TID); e.niveau = "OWNER"; return e; }
      const e = await rpc("get_mon_etat");
      if (e.profil) { e.profil.email = s.session.user.email; cache.tid = e.ecole.id;
        const [lg, ct, rg, st] = await Promise.all([api.logoUrl(e.ecole.logo_path), api.logoUrl(e.ecole.cachet_path), rpc("reglages_pedagogiques").catch(() => null), studioDe(e.ecole.id)]);   // en parallèle
        e.ecole.logo = lg; e.ecole.cachet = ct; e.ecole.studio = st; if (rg) Object.assign(e.ecole, rg); }
      if (e.super_admin) { e.niveau = (await rpc("is_super_admin", { p_min: "OWNER" })) ? "OWNER" : "SUPPORT"; } return e;
    },
    async permissions(role) { return ok(await sb.from("role_permissions").select("*").eq("role", role)); },
    async dataGet(cycle, coll) {
      const k = dcKey(cycle, coll), h = DC.get(k);
      if (h && Date.now() - h.t < TTL_DATA) return cl(h.v);
      let p = DP.get(k);
      if (!p) {
        const g = GEN;   // si une écriture a eu lieu pendant la requête, la réponse peut être périmée : on la rend mais on ne la garde pas
        p = (async () => { const tid = SUPPORT_TID || cache.tid; let q = sb.from("cycle_data").select("payload,version").eq("cycle", cycle).eq("collection", coll); if (tid) q = q.eq("tenant_id", tid); const d = ok(await q.maybeSingle());   /* Lot 21 : filtre d'école explicite (le propriétaire voit toutes les écoles par RLS : sans filtre, 2 écoles = erreur) */ const v = d ? { payload: d.payload, version: d.version } : { payload: [], version: 0 }; if (g === GEN && DC.size < 400) DC.set(k, { t: Date.now(), v: cl(v) }); return v; })();
        DP.set(k, p); const fin = () => { if (DP.get(k) === p) DP.delete(k); }; p.then(fin, fin);
      }
      return cl(await p);
    },
    async dataGetMulti(cycle, noms) {   // Lot 21 : une seule requête pour plusieurs collections (repli automatique sur les lectures unitaires)
      const liste = [...new Set(noms)], out = {}, manque = [];
      liste.forEach((n) => { const h = DC.get(dcKey(cycle, n)); if (h && Date.now() - h.t < TTL_DATA) out[n] = cl(h.v); else manque.push(n); });
      if (!manque.length) return out;
      const unitaire = async (ns) => { await Promise.all(ns.map(async (n) => { try { out[n] = await api.dataGet(cycle, n); } catch (_) { out[n] = null; } })); };
      if (manque.length < 2 || GROUPE_KO) { await unitaire(manque); return out; }
      const g = GEN;
      try {
        const r = (await rpc("lire_collections", { p_cycle: cycle, p_noms: manque, p_tenant: SUPPORT_TID || null })) || {};
        manque.forEach((n) => { const v = r[n] ? { payload: r[n].payload, version: r[n].version } : { payload: [], version: 0 }; out[n] = cl(v); if (g === GEN && DC.size < 400) DC.set(dcKey(cycle, n), { t: Date.now(), v }); });
      } catch (er) { if (/lire_collections|PGRST202|42883|does not exist|Could not find/i.test(String((er && (er.message || er.code)) || ""))) GROUPE_KO = true; await unitaire(manque.filter((n) => !out[n])); }   // fonction SQL absente ou refusée : comportement d'avant
      return out;
    },
    async dataSave(cycle, coll, payload, version) {
      purgeData();
      try { return await api.dataSaveBrut(cycle, coll, payload, version); } finally { purgeData(); }
    },
    async dataSaveBrut(cycle, coll, payload, version) {
      if (!version) { const r = ok(await sb.from("cycle_data").insert({ tenant_id: cache.tid, cycle, collection: coll, payload }).select("version").single()); return r.version; }
      const r = ok(await sb.from("cycle_data").update({ payload }).eq("tenant_id", cache.tid).eq("cycle", cycle).eq("collection", coll).eq("version", version).select("version"));
      if (!r.length) throw E("CONFLIT_VERSION"); return r[0].version;
    },
    async mesPermissions() { if (C_PERM && Date.now() - C_PERM.t < TTL_ETAT && C_PERM.sup === SUPPORT_TID) return C_PERM.v; const v = (SUPPORT_TID ? await rpc("support_permissions") : await rpc("mes_permissions")) || {}; C_PERM = { t: Date.now(), v, sup: SUPPORT_TID }; return v; },
    async team() { return rpc("mon_equipe"); },
    async invite(b) { return fn("invite-staff", b); },
    async updateMember(id, roleId, actif) { return rpc("maj_membre_v2", { p_user: id, p_role_id: roleId || null, p_actif: actif }); },
    async promoteDirector(id) { return rpc("promouvoir_directeur", { p_user: id }); },
    async demoteDirector(id, roleId) { return rpc("retirer_directeur", { p_user: id, p_role_id: roleId }); },
    async roles() {
      const [r, p, m] = await Promise.all([sb.from("roles_ecole").select("*").order("nom"), sb.from("roles_permissions_ecole").select("*"), sb.from("profiles").select("role_id")]);
      return ok(r).map((x) => { const perms = {}; ok(p).filter((y) => y.role_id === x.id).forEach((y) => { perms[y.module] = { read: y.can_read, create: y.can_create, update: y.can_update, delete: y.can_delete, print: y.can_print }; });
        return { id: x.id, nom: x.nom, description: x.description, perms, nb_membres: ok(m).filter((y) => y.role_id === x.id).length }; });
    },
    async roleSave(b) { if (b.id) { await rpc("maj_role", { p_role: b.id, p_nom: b.nom, p_description: b.description || "", p_perms: b.perms }); return b.id; } return rpc("creer_role", { p_nom: b.nom, p_description: b.description || "", p_perms: b.perms }); },
    async roleDelete(id) { return rpc("supprimer_role", { p_role: id }); },
    async userPerms(id) { const out = {}; ok(await sb.from("permissions_utilisateur").select("*").eq("user_id", id)).forEach((u) => { out[u.module] = { read: u.can_read, create: u.can_create, update: u.can_update, delete: u.can_delete, print: u.can_print }; }); return out; },
    async setUserPerms(id, perms) { return rpc("definir_permissions_utilisateur", { p_user: id, p_perms: perms }); },
    async updateSchool(patch) {
      const reg = ["devise_affichage", "echelle_note_max", "echelle_note_passage", "echelle_type", "type_periode", "studio"], rest = {}; Object.keys(patch).forEach((k) => { if (!reg.includes(k)) rest[k] = patch[k]; });
      if (Object.keys(rest).length) await rpc("maj_mon_ecole", { p_patch: rest });
      if (["devise_affichage", "echelle_note_max", "echelle_note_passage"].some((k) => k in patch)) await rpc("maj_reglages_regionaux", { p_devise: patch.devise_affichage, p_echelle_max: patch.echelle_note_max, p_echelle_passage: patch.echelle_note_passage });
      if ("studio" in patch) await rpc("maj_studio_documents", { p_cfg: patch.studio });
      if ("echelle_type" in patch || "type_periode" in patch) await rpc("maj_reglages_pedagogiques", { p_echelle_type: patch.echelle_type || "NOMBRE", p_type_periode: patch.type_periode || "TRIMESTRE" });
    },
    async notationGet() { try { return await rpc("reglages_notation"); } catch (_) { return null; } },                                                         /* Lot 19 : réglages pédagogiques et de notation (null = valeurs par défaut Mali) */
    async notationSet(cfg) { return rpc("maj_notation", { p_cfg: cfg }); },
    async setCycleLibelle(cycle, libelle) { return rpc("maj_libelle_cycle", { p_cycle: cycle, p_libelle: libelle || "" }); },
    /** Logo : envoi dans Storage (bucket privé logos-ecoles/<tenant_id>/logo.<ext>) puis enregistrement du chemin. */
    async setLogo(dataUrl) {
      if (!dataUrl) { if (cache.tid) await sb.storage.from("logos-ecoles").remove([cache.tid + "/logo.png", cache.tid + "/logo.jpg", cache.tid + "/logo.webp"]); return rpc("definir_logo", { p_chemin: null }); }
      const m = /^data:image\/(png|jpeg|webp);base64,/.exec(dataUrl); if (!m) throw E("LOGO_INVALIDE", "Formats acceptés : PNG, JPEG, WebP");
      const blob = await (await fetch(dataUrl)).blob(); if (blob.size > 5242880) throw E("LOGO_TROP_LOURD", "Logo trop lourd (5 Mo maximum)");
      const path = cache.tid + "/logo." + (m[1] === "jpeg" ? "jpg" : m[1]);
      const up = await sb.storage.from("logos-ecoles").upload(path, blob, { upsert: true, contentType: "image/" + m[1] }); if (up.error) throw conv(up.error);
      return rpc("definir_logo", { p_chemin: path });
    },
    async setCachet(dataUrl) {
      if (!dataUrl) { if (cache.tid) await sb.storage.from("logos-ecoles").remove([cache.tid + "/cachet.png", cache.tid + "/cachet.jpg", cache.tid + "/cachet.webp"]); return rpc("definir_cachet", { p_chemin: null }); }
      const m = /^data:image\/(png|jpeg|webp);base64,/.exec(dataUrl); if (!m) throw E("LOGO_INVALIDE", "Formats acceptés : PNG, JPEG, WebP");
      const blob = await (await fetch(dataUrl)).blob(); if (blob.size > 5242880) throw E("LOGO_TROP_LOURD", "Image trop lourde (5 Mo maximum)");
      const path = cache.tid + "/cachet." + (m[1] === "jpeg" ? "jpg" : m[1]);
      const up = await sb.storage.from("logos-ecoles").upload(path, blob, { upsert: true, contentType: "image/" + m[1] }); if (up.error) throw conv(up.error);
      return rpc("definir_cachet", { p_chemin: path });
    },
    /* ----- Contrôle interne ----- */
    async _noms() { const m = {}; ok(await sb.from("profiles").select("id,nom_complet")).forEach((x) => { m[x.id] = x.nom_complet; }); return m; },
    async ctlRegles() { return ok(await sb.from("regles_controle").select("*").order("code")); },
    async ctlMajRegle(code, actif, mode, seuil) { return rpc("maj_regle_controle", { p_code: code, p_actif: actif, p_mode: mode, p_seuil: seuil === "" || seuil === undefined ? null : seuil }); },
    async ctlAnomalies() { const [l, n] = await Promise.all([sb.from("anomalies").select("*").order("id", { ascending: false }).limit(500), api._noms()]); return ok(l).map((a) => ({ ...a, auteur_nom: n[a.auteur_id] || null, traite_par_nom: n[a.traite_par] || null })); },
    async ctlTraiter(id, statut, commentaire) { return rpc("traiter_anomalie", { p_id: id, p_statut: statut, p_commentaire: commentaire || null }); },
    async ctlAnalyser() { const r = await rpc("lancer_analyse_controle"); return { nouvelles: (r && (r.nouvelles ?? r.anomalies)) || 0 }; },
    async ctlApprobations() { const [l, n] = await Promise.all([sb.from("approbations").select("*").order("demande_le", { ascending: false }).limit(300), api._noms()]); return ok(l).map((a) => ({ ...a, demande_nom: n[a.demande_par], decide_nom: n[a.decide_par] })); },
    async ctlDemander(type, cycle, cible, motif) { return rpc("demander_approbation", { p_type: type, p_cycle: cycle || null, p_cible: cible || null, p_motif: motif }); },
    async ctlDecider(id, approuver, commentaire) { return rpc("decider_approbation", { p_id: id, p_approuver: approuver, p_commentaire: commentaire || null }); },
    async ctlVerrous() { const [l, n] = await Promise.all([sb.from("verrous_periodes").select("*"), api._noms()]); return ok(l).map((v) => ({ ...v, par_nom: n[v.verrouille_par] })); },
    async ctlVerrouiller(cycle, periode) { return rpc("verrouiller_periode", { p_cycle: cycle, p_periode: periode }); },
    async ctlDeverrouiller(cycle, periode, approbationId) { return rpc("deverrouiller_periode", { p_cycle: cycle, p_periode: periode, p_approbation: approbationId }); },
    async journal() { const [l, n] = await Promise.all([sb.from("audit_logs").select("*").order("id", { ascending: false }).limit(500), api._noms()]); return ok(l).map((a) => ({ ...a, acteur_nom: n[a.user_id] || (a.acteur === "SYSTEME" ? "Système" : "—") })); },
    async journaliserImpression(module, document, ref) { return rpc("journaliser_impression", { p_module: module, p_document: document, p_ref: ref || null }); },
    /* ----- Cloche de notifications (Supabase Realtime, filtré par la RLS) ----- */
    async notifs() { const l = ok(await sb.from("notifications_internes").select("*").order("id", { ascending: false }).limit(40)); const nl = ok(await sb.from("notifications_internes").select("id").is("lu_le", null).limit(100)); return { items: l, non_lues: nl.length }; },
    async notifsLues(ids) { return rpc("marquer_notifications_lues", { p_ids: ids || null }); },
    notifsAbonner(cb) {
      let ch = null, stop = false;
      sb.auth.getSession().then(({ data }) => { if (stop || !data.session) return; ch = sb.channel("notif-" + data.session.user.id).on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications_internes", filter: "user_id=eq." + data.session.user.id }, () => cb()).subscribe(); });
      return () => { stop = true; if (ch) sb.removeChannel(ch); };
    },
    async logoUrl(path) { if (!path) return null; const u = URLS[path]; if (u && Date.now() - u.t < 3000000) return u.v; const r = await sb.storage.from("logos-ecoles").createSignedUrl(path, 3600); const v = r.error ? null : r.data.signedUrl; if (v) URLS[path] = { t: Date.now(), v }; return v; },
    async checkout({ cycles, periode, promo }) { return fn("create-fedapay-checkout", { cycles, periode, code_promo: promo || null }); },
    async myPayments() { return ok(await sb.from("abonnements").select("*").order("created_at", { ascending: false })); },

    async annonceAccuser(cycle, id) { return rpc("annonce_accuser", { p_cycle: cycle, p_id: id }); },
    async paiementManuelInfos() { return rpc("paiement_manuel_infos"); },
    async adm_pmConfig(actif, moyens, instructions) { return rpc("admin_maj_paiement_manuel", { p_actif: !!actif, p_moyens: moyens || [], p_instructions: instructions || "" }); },
    async demandeManuelle(b) { return rpc("abo_demande_manuelle", { p_cycles: b.cycles, p_periode: b.periode, p_promo: b.promo || null, p_operateur: b.operateur || null, p_reference: b.reference, p_expediteur: b.expediteur || null, p_montant_verse: b.montant ? +b.montant : null }); },
    async annulerDemande(id) { return rpc("abo_annuler_demande", { p_id: id }); },
    async adm_demandes() { return rpc("admin_demandes_manuelles"); },
    async adm_validerDemande(id) { return rpc("admin_valider_demande_manuelle", { p_id: id }); },
    async adm_refuserDemande(id, motif) { return rpc("admin_refuser_demande_manuelle", { p_id: id, p_motif: motif || null }); },
    async nouveautes() { return rpc("nouveautes_liste"); },
    async nouveautesLues() { return rpc("nouveautes_marquer_lues"); },
    async adm_nouveautes() { return rpc("admin_nouveautes"); },
    async adm_publierNouveaute(b) { return rpc("admin_publier_nouveaute", { p_version: b.version, p_titre: b.titre, p_resume: b.resume || "", p_points: b.points || [], p_important: !!b.important }); },
    async adm_retirerNouveaute(id) { return rpc("admin_retirer_nouveaute", { p_id: id }); },
    async adm_tables() {
      const [tenants, cycles, abonnements, tarifs, settings] = await Promise.all([sb.from("tenants").select("*"), sb.from("tenant_cycles").select("*"), sb.from("abonnements").select("*").order("created_at", { ascending: false }).limit(2000), sb.from("tarifs_cycles").select("*").order("ordre"), sb.from("saas_settings").select("*").single()].map((p) => p.then(ok)));
      return { tenants, cycles, abonnements, tarifs: tarifs.map(tarifMap), settings };
    },
    async adm_notifs() { return ok(await sb.from("notifications_logs").select("*, tenants(nom_ecole)").order("id", { ascending: false }).limit(500)).map((n) => ({ ...n, ecole: n.tenants && n.tenants.nom_ecole })); },
    async adm_sauvegarde() {   // Lot 22 : copie complète (propriétaire uniquement : la RLS refuse tout autre compte). Aucune écriture, aucun journal côté écoles.
      const TABLES = ["tenants", "tenant_cycles", "profiles", "cycle_data", "abonnements", "roles_ecole", "roles_permissions_ecole", "permissions_utilisateur", "saas_settings", "tarifs_cycles", "codes_promo"];
      const out = { format: "gestschool-sauvegarde-v1", date: new Date().toISOString(), tables: {}, erreurs: {} };
      for (const t of TABLES) { const rows = []; try { for (let d = 0; ; d += 1000) { const r = ok(await sb.from(t).select("*").range(d, d + 999)); rows.push(...r); if (r.length < 1000) break; } out.tables[t] = rows; } catch (er) { out.erreurs[t] = String((er && er.message) || er); } }
      return out;
    },
    async adm_audit() { return ok(await sb.from("audit_logs").select("*").order("id", { ascending: false }).limit(500)).map((a) => ({ ...a, ecole: a.details && a.details.nom_ecole })); },
    async otpEnvoyer() { return fn("auth-otp", { action: "envoyer" }); },
    async otpVerifier(code, appareil) { return fn("auth-otp", { action: "verifier", code, appareil, appareil_libelle: navigator.userAgent.slice(0, 120) }); },
    async otpSante() { return fn("auth-otp", { action: "sante" }); },
    async adm_ouvrirEcole(tid) { const r = await rpc("admin_ouvrir_ecole", { p_tenant: tid, p_motif: null }); SUPPORT_TID = tid; try { sessionStorage.setItem("gs_support", tid); } catch (_) {} return r; },
    async adm_quitterEcole() { purgeData(); SUPPORT_TID = null; cache.tid = null; try { sessionStorage.removeItem("gs_support"); } catch (_) {} },
    async adm_settings() { return ok(await sb.from("saas_settings").select("*").single()); },
    async adm_setSettings(p) { ok(await sb.from("saas_settings").update({ ...p, updated_at: new Date().toISOString() }).eq("id", 1)); },
    async adm_setTarif(code, p) { const q = { ...p }; ok(await sb.from("tarifs_cycles").update(q).eq("code", code)); },
    async adm_promos() { return ok(await sb.from("codes_promo").select("*").order("created_at", { ascending: false })); },
    async adm_savePromo(p) { ok(await sb.from("codes_promo").upsert({ code: String(p.code).toUpperCase(), description: p.description || "", type: p.type, valeur: p.valeur, debut: p.debut || null, fin: p.fin || null, max_utilisations: p.max_utilisations || null, cycles_applicables: p.cycles_applicables || null, periodes_applicables: p.periodes_applicables || null, premier_achat_seulement: !!p.premier_achat_seulement, une_fois_par_ecole: p.une_fois_par_ecole !== false, est_actif: p.est_actif !== false })); },
    async adm_delPromo(code) { ok(await sb.from("codes_promo").delete().eq("code", code)); },
    async adm_users(tid) { return rpc("admin_utilisateurs_ecole", { p_tenant: tid }); },
    async adm_createSchool(b) { return fn("admin-create-school", b); },
    async adm_updateSchool(id, patch) { return rpc("admin_update_school", { p_tenant: id, p_patch: patch }); },
    async adm_setCycle(id, cycle, actif, expire) { return rpc("admin_set_cycle", { p_tenant: id, p_cycle: cycle, p_actif: actif, p_expire: expire ? new Date(expire).toISOString() : null }); },
    async adm_extend(id, jours, cycle, motif) { const r = await rpc("admin_extend", { p_tenant: id, p_jours: jours, p_cycle: cycle || null, p_motif: motif || null }); notifierEvt({ type: "PROLONGATION", tenant_id: id, cycle }); return r; },
    async adm_suspend(id, motif) { const r = await rpc("admin_suspend", { p_tenant: id, p_motif: motif || null }); notifierEvt({ type: "SUSPENSION", tenant_id: id }); return r; },
    async adm_reactivate(id) { const r = await rpc("admin_reactivate", { p_tenant: id }); notifierEvt({ type: "REACTIVATION", tenant_id: id }); return r; },
    async adm_mails() { return []; },   // en production : consulter la boîte Gmail d'envoi
    async adm_diffusions() { return rpc("admin_lister_diffusions"); },
    async adm_broadcast(b) { return fn("broadcast-email", b, true); },
    async adm_archive(id, motif) { return rpc("admin_archive", { p_tenant: id, p_motif: motif || null }); },
    async adm_unarchive(id) { return rpc("admin_unarchive", { p_tenant: id }); },
    async adm_delete(id, confirmation) { return rpc("admin_delete_school", { p_tenant: id, p_confirmation: confirmation }); },
    async adm_manualPay(b) { const r = await rpc("admin_enregistrer_paiement_manuel", { p_tenant: b.tenant_id, p_cycles: b.cycles, p_periode: b.periode, p_montant: b.montant, p_reference: b.reference || null, p_note: b.note || null }); notifierEvt({ type: "PAIEMENT_MANUEL", tenant_id: b.tenant_id, cycles: b.cycles, periode: b.periode, montant: b.montant, reference: b.reference }); return r; },
    async adm_testWebhook(aboId) { return fn("admin-test-webhook", { abonnement_id: aboId || null }); },
    async adm_runChecks() { return rpc("admin_lancer_controles"); },
    async adm_admins() { return rpc("admin_lister_super_admins"); },
    async adm_addAdmin(email, niveau) { return rpc("admin_ajouter_super_admin", { p_email: email, p_niveau: niveau }); },
    async adm_setAdminLevel(id, niveau) { return rpc("admin_niveau_super_admin", { p_user: id, p_niveau: niveau }); },
    async adm_removeAdmin(id) { return rpc("admin_retirer_super_admin", { p_user: id }); }
  };
  return api;
})();
