/* ======================================================================
   PARTIE A — Portail public : accueil, inscription, connexion
   ====================================================================== */
const pubTop = (e) => `<header class="pub-top"><div class="in"><a class="logo" href="#/"><i>${CONFIG.BRAND.court}</i>${esc(CONFIG.BRAND.nom)}</a>
  <nav>${themeBtnHTML()}${CONFIG.SITE_URL ? `<a class="l" href="${esc(CONFIG.SITE_URL)}" rel="noopener">Site web</a>` : ""}<a class="l" href="#/#tarifs" data-act="scroll" data-to="tarifs">Tarifs</a>${e && e.connecte ? `<a class="btn sm" href="#${e.super_admin && !e.profil ? "/admin" : "/app"}">Mon espace</a>` : `<a class="l" href="#/connexion">Connexion</a><a class="btn sm" href="#/inscription">Inscrire mon école</a>`}</nav></div></header>`;
ACT.scroll = (el) => { const t = document.getElementById(el.dataset.to); if (t) t.scrollIntoView({ behavior: "smooth" }); };
const pubBands = (e) => (e.banniere && e.banniere.texte ? bandHTML("annonce", `${ic("bell")} <span>${esc(e.banniere.texte)}</span>`) : "") + (e.maintenance ? bandHTML("maint", `${ic("alert")} <span>${esc(e.maintenance_message)}</span>`) : "");

/* ---------- Accueil ---------- */
let HOME_PER = "ANNUEL";
addRoute("pub", /^\/$/, async (m, e) => {
  const c = ST.cfg, essai = c.essai_actif ? `${c.essai_duree_jours} jours d'essai gratuit` : "Abonnement sans engagement";
  const feats = [["school", "Tous les cycles", "Petite enfance (crèche et jardin), Fondamental avec DEF, Lycée par séries avec Baccalauréat, Technique et Professionnel."], ["chart", "Pilotage consolidé", "Effectifs et recettes des deux cycles réunis pour la Direction Générale."],
    ["shield", "Sécurité par rôles", "Directeur, comptable, censeur, enseignant : chacun ne voit que ce qui le concerne."], ["card", "Paiement local", "Mobile Money et carte via FedaPay, en FCFA, avec reçu A4 imprimable."],
    ["archive", "Sauvegardes & corbeille", "Enregistrement continu, 15 versions internes, suppression réversible."], ["globe", "Multi-pays", "Espace OHADA et au-delà : pays, indicatifs et devises d'affichage."]];
  const tarifsHTML = () => { const k = { MENSUEL: "prix_mensuel", TRIMESTRIEL: "prix_trimestriel", ANNUEL: "prix_annuel" }[HOME_PER]; const u = { MENSUEL: "mois", TRIMESTRIEL: "trimestre", ANNUEL: "an" }[HOME_PER];
    return c.tarifs.filter((t) => t.commandable).map((t) => `<div class="pc ${t.code === "COMPLEXE" ? "star" : ""}">${t.code === "COMPLEXE" ? '<span class="badge">LE PLUS COMPLET</span>' : ""}<h3>${esc(t.libelle)}</h3><div class="mut" style="color:inherit;opacity:.7">${esc(t.description)}</div><div class="pr">${fmt(t[k])} <small style="font-size:14px">FCFA / ${u}</small></div>
      <ul><li>${t.max_eleves ? "Jusqu'à " + fmt(t.max_eleves) + " élèves" : "Élèves illimités"}</li><li>Utilisateurs illimités et rôles sur mesure</li><li>Sauvegardes & corbeille</li></ul>
      <a class="btn full" style="margin-top:16px" href="#/inscription">${c.essai_actif ? "Essayer gratuitement" : "Souscrire"}</a></div>`).join("") + c.tarifs.filter((t) => !t.commandable).map((t) => `<div class="pc" style="opacity:.6"><h3>${esc(t.libelle)}</h3><span class="tag">Bientôt disponible</span></div>`).join(""); };
  app().innerHTML = `${pubBands(e)}${pubTop(e)}
  <section class="hero"><div class="in"><span class="tag">${esc(essai)}</span><h1 style="margin-top:14px">La gestion de votre école, <em>élevée au rang d'excellence</em>.</h1>
    <p>Inscriptions, notes, bulletins, finances, équipe et abonnement : une plateforme sécurisée pour la petite enfance, le Fondamental, le Lycée et le Technique, pensée pour le Mali et l'espace OHADA.</p>
    <div class="cta"><a class="btn lg" href="#/inscription">${ic("play")} ${c.essai_actif ? `Démarrer l'essai de ${c.essai_duree_jours} jours` : "Inscrire mon école"}</a><a class="btn lg ghost" href="#/connexion">J'ai déjà un compte</a></div></div></section>
  <section class="sec"><div class="in"><h2>Tout pour piloter un établissement</h2><div class="sub">Des fonctionnalités sérieuses, une interface sobre.</div><div class="feat">${feats.map(([i, t, d]) => `<div class="card">${ic(i)}<h3>${t}</h3><p class="mut" style="margin:0">${d}</p></div>`).join("")}</div></div></section>
  <section class="sec dark" id="tarifs"><div class="in"><h2>Tarifs clairs, en FCFA</h2><div class="sub">Choisissez vos cycles ; les packs réunissent plusieurs cycles à prix réduit.</div>
    <div class="seg" id="seg" style="margin-bottom:22px">${["MENSUEL", "TRIMESTRIEL", "ANNUEL"].map((p) => `<button data-act="home-per" data-p="${p}" class="${HOME_PER === p ? "on" : ""}">${PER_LIB[p]}</button>`).join("")}</div>
    <div class="price-cards" id="pcards">${tarifsHTML()}</div></div></section>
  <section class="sec"><div class="in c"><h2>Prêt à commencer ?</h2><p class="mut">${c.essai_actif ? `${c.essai_duree_jours} jours offerts, sans carte bancaire.` : "Souscrivez en quelques minutes."}</p><a class="btn lg" href="#/inscription">Créer le compte de mon école</a></div></section>
  <footer class="foot">© ${NOW().getFullYear()} ${esc(CONFIG.BRAND.nom)} — ${esc(CONFIG.BRAND.adresse)} · <a href="#/cgu">Conditions d'utilisation</a> · <a href="#/confidentialite">Confidentialité</a> · <a href="#/installer">Installer l\'application</a>${CONFIG.SITE_URL ? ` · <a href="${esc(CONFIG.SITE_URL)}" rel="noopener">Site web</a>` : ""}</footer>`;
  ACT["home-per"] = (el) => { HOME_PER = el.dataset.p; $$("#seg button").forEach((b) => b.classList.toggle("on", b.dataset.p === HOME_PER)); $("#pcards").innerHTML = tarifsHTML(); };
});

/* ---------- Inscription (assistant en 3 étapes) ---------- */
const REG = { step: 1, d: { mode: "ESSAI", periode: "ANNUEL", cycles: [], pays: "ML", cgu: false, echelle: "20", periode_type: "TRIMESTRE" } };
addRoute("pub", /^\/inscription$/, async (m, e) => {
  const c = ST.cfg;
  if (!c.inscription_ouverte) { app().innerHTML = pubTop(e) + `<div class="auth"><div class="card box c"><h3>Inscriptions fermées</h3><p class="mut">Les inscriptions sont temporairement fermées. Merci de revenir plus tard.</p></div></div>`; return; }
  if (!c.essai_actif && REG.d.mode === "ESSAI") REG.d.mode = "PAYANT";
  const d = REG.d;
  const stepsBar = `<div class="steps">${["1 · Établissement", "2 · Cycles", "3 · Formule"].map((t, i) => `<div class="${REG.step === i + 1 ? "on" : REG.step > i + 1 ? "done" : ""}">${t}</div>`).join("")}</div>`;
  const fld = (n, l, extra = "", type = "text", req = true) => `<div class="f" data-f="${n}"><label>${l}${req ? ' <span class="req">*</span>' : ""}</label><input name="${n}" type="${type}" value="${esc(d[n] || "")}" ${extra}><div class="err"></div></div>`;
  let body = "";
  if (REG.step === 1) {
    const p = c.pays.find((x) => x.code === d.pays) || c.pays[0];
    body = `<div class="grid2">${fld("nom_ecole", "Nom de l'établissement", 'maxlength="150" placeholder="Ex. Complexe Scolaire Les Baobabs"').replace('class="f"', 'class="f" style="grid-column:1/-1"')}
      ${fld("ville", "Ville", 'maxlength="80"')}<div class="f" data-f="pays"><label>Pays <span class="req">*</span></label><select name="pays">${c.pays.map((x) => `<option value="${x.code}" ${x.code === d.pays ? "selected" : ""}>${esc(x.nom)}</option>`).join("")}</select></div>
      <div class="f" data-f="devise"><label>Devise de l'établissement <span class="req">*</span></label><select name="devise">${(c.devises || []).map((x) => `<option value="${x.code}" ${x.code === (d.devise || p.devise) ? "selected" : ""}>${esc(x.code)} — ${esc(x.nom)}</option>`).join("")}</select><div class="hint">Proposée selon le pays, modifiable librement (FCFA, EUR, USD, GNF, MAD…).</div></div>
      <div class="f" data-f="telephone"><label>Téléphone <span class="req">*</span></label><div class="tel"><input class="ind" id="ind" value="${esc(p.indicatif)}" readonly tabindex="-1"><input name="telephone" inputmode="tel" value="${esc(d.telephone || "")}" placeholder="70 00 00 00" maxlength="15"></div><div class="err"></div></div>
      ${fld("email", "E-mail (identifiant de connexion)", 'type="email" maxlength="150" autocomplete="username"', "email")}${fld("nom_complet", "Nom du directeur / responsable", 'maxlength="120" autocomplete="name"').replace('class="f"', 'class="f" style="grid-column:1/-1"')}
      <div class="f" data-f="mot_de_passe"><label>Mot de passe <span class="req">*</span></label><input name="mot_de_passe" type="password" autocomplete="new-password" maxlength="72" value="${esc(d.mot_de_passe || "")}"><div class="hint">10 caractères min., majuscules, minuscules et chiffres.</div><div class="err"></div></div>
      <div class="f" data-f="mdp2"><label>Confirmer le mot de passe <span class="req">*</span></label><input name="mdp2" type="password" autocomplete="new-password" maxlength="72" value="${esc(d.mdp2 || "")}"><div class="err"></div></div></div>
      <div class="hide"><input name="site_web" tabindex="-1" autocomplete="off"></div>`;
  } else if (REG.step === 2) {
    const card = (cy, titre, sub, ok = true) => { const on = d.cycles.includes(cy); return ok ? `<div class="opt ${on ? "on" : ""}" role="checkbox" tabindex="0" data-act="pick-cycles" data-c="${cy}" style="cursor:pointer"><input type="checkbox" tabindex="-1" style="pointer-events:none" ${on ? "checked" : ""}><b>${titre}</b><small>${sub}</small></div>` : `<label class="opt off"><b>${titre}</b><small>${sub}</small><br><span class="tag">Bientôt disponible</span></label>`; };
    const dispo = (cy) => c.tarifs.some((t) => t.commandable && t.cycles.length === 1 && t.cycles[0] === cy);
    const ECH = [["20", "Sur 20 (Mali, France, Maghreb…)"], ["10", "Sur 10"], ["100", "Sur 100 (pourcentage)"], ["LETTRES", "Lettres A à F (sur 100)"]];
    body = `<h4 style="margin:0 0 8px">Réglages pédagogiques</h4><div class="grid2"><div class="f"><label>Barème de notation</label><select name="echelle">${ECH.map(([v, l]) => `<option value="${v}" ${v === d.echelle ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="f"><label>Découpage de l'année</label><select name="periode_type"><option value="TRIMESTRE" ${d.periode_type === "TRIMESTRE" ? "selected" : ""}>Trimestres (3)</option><option value="SEMESTRE" ${d.periode_type === "SEMESTRE" ? "selected" : ""}>Semestres (2)</option></select></div></div>
      <h4 style="margin:14px 0 4px">Cycles dispensés</h4><p class="mut" style="margin:0 0 8px">Combinez librement les cycles : le prix se calcule automatiquement.</p><div class="opts">${card("PETITE_ENFANCE", CYC_LIB.PETITE_ENFANCE, CYC_SUB.PETITE_ENFANCE, dispo("PETITE_ENFANCE"))}${card("FONDAMENTAL", "Fondamental", CYC_SUB.FONDAMENTAL)}${card("LYCEE", "Lycée", CYC_SUB.LYCEE)}${card("PRO", "Technique & Professionnel", "CAP · BEP · BT · Bac Pro · TP et stages", dispo("PRO"))}${card("UNIV", CYC_LIB.UNIV, CYC_SUB.UNIV, false)}
      </div><div id="simbox" style="margin-top:12px"></div><div class="err" id="cyerr" style="color:var(--bad)"></div>`;
  } else {
    body = `${c.essai_actif ? `<div class="opts"><label class="opt ${d.mode === "ESSAI" ? "on" : ""}" data-act="pick-mode" data-m="ESSAI"><input type="radio" name="mode" ${d.mode === "ESSAI" ? "checked" : ""}><b>${ic("gift")} Démarrer l'essai gratuit</b><small><b style="color:var(--k)">${c.essai_duree_jours} jours</b> offerts, sans paiement</small></label>
      <label class="opt ${d.mode === "PAYANT" ? "on" : ""}" data-act="pick-mode" data-m="PAYANT"><input type="radio" name="mode" ${d.mode === "PAYANT" ? "checked" : ""}><b>${ic("card")} Souscrire directement</b><small>Accès immédiat après paiement</small></label></div>` : `<div class="band info" style="border-radius:10px;margin-bottom:14px">${ic("alert")} L'essai gratuit n'est pas disponible actuellement : souscrivez pour activer votre école.</div>`}
      <div class="grid2"><div class="f"><label>Durée d'abonnement ${d.mode === "ESSAI" ? "(après l'essai)" : ""}</label><select name="periode">${Object.keys(PER_LIB).map((p) => `<option value="${p}" ${p === d.periode ? "selected" : ""}>${PER_LIB[p]}</option>`).join("")}</select></div>
      <div class="f" data-f="promo"><label>Code promo</label><div class="tel"><input name="promo" value="${esc(d.promo || "")}" style="text-transform:uppercase" maxlength="30"><button type="button" class="btn line" data-act="apply-promo">Appliquer</button></div><div class="err" id="promomsg"></div></div></div>
      <div id="simbox"></div><div class="f" data-f="cgu" style="margin-top:12px"><label class="chk"><input type="checkbox" name="cgu" ${d.cgu ? "checked" : ""}> J'accepte les <a href="#/cgu" target="_blank" rel="noopener">conditions d'utilisation</a> et la <a href="#/confidentialite" target="_blank" rel="noopener">politique de confidentialité</a>.</label><div class="err"></div></div><div class="err" id="toperr" style="color:var(--bad);font-weight:600"></div>`;
  }
  app().innerHTML = `${pubBands(e)}${pubTop(e)}<div class="auth"><div class="box wide"><div class="card"><h3 style="font-size:24px;margin-bottom:4px">Inscrire mon école</h3><p class="mut" style="margin-top:0">Créez votre espace en quelques minutes.</p>${stepsBar}<form id="rf" novalidate>${body}
    <div style="display:flex;gap:10px;justify-content:space-between;margin-top:18px;flex-wrap:wrap">${REG.step > 1 ? `<button type="button" class="btn line" data-act="reg-prev">← Retour</button>` : `<a class="btn line" href="#/">Annuler</a>`}
    <button class="btn lg" type="submit" id="nextbtn">${REG.step < 3 ? "Continuer →" : d.mode === "ESSAI" ? `Démarrer mon essai de ${c.essai_duree_jours} jours` : "Créer mon école et payer"}</button></div></form></div>
    <p class="c mut sm" style="margin-top:14px">Déjà inscrit ? <a href="#/connexion">Se connecter</a></p></div></div>`;

  const form = $("#rf"), setE = (n, t) => { const f = $(`[data-f="${n}"]`, form); if (!f) return !!t; f.classList.toggle("bad", !!t); const er = $(".err", f); if (er) er.textContent = t || ""; return !!t; };
  const read = () => { [...form.elements].forEach((el) => { if (!el.name || el.name === "cy" || el.name === "mode") return; d[el.name] = el.type === "checkbox" ? el.checked : el.value.trim(); }); };
  const refreshSim = async () => { const b = $("#simbox"); if (!b) return; read(); b.innerHTML = await simulateurHTML(d.cycles, d.periode, d.promoOk); };
  if (REG.step === 1) form.elements.pays.addEventListener("change", () => { d.pays = form.elements.pays.value; const pp = c.pays.find((x) => x.code === d.pays); $("#ind").value = pp.indicatif; d.devise = pp.devise; form.elements.devise.value = pp.devise; });
  if (REG.step === 2) refreshSim();
  if (REG.step === 3) { refreshSim(); form.elements.periode.addEventListener("change", refreshSim); }
  ACT["pick-cycles"] = (ev) => { const cy = ev.dataset.c; read(); d.cycles = d.cycles.includes(cy) ? d.cycles.filter((x) => x !== cy) : [...d.cycles, cy].sort(); $("#cyerr").textContent = ""; $$("[data-act=pick-cycles]").forEach((o) => { const on = d.cycles.includes(o.dataset.c); o.classList.toggle("on", on); const r = $("input", o); r && (r.checked = on); }); refreshSim(); };
  ACT["pick-mode"] = (el) => { d.mode = el.dataset.m; $$("[data-act=pick-mode]").forEach((o) => { o.classList.toggle("on", o === el); $("input", o).checked = o === el; }); $("#nextbtn").textContent = d.mode === "ESSAI" ? `Démarrer mon essai de ${c.essai_duree_jours} jours` : "Créer mon école et payer"; refreshSim(); };
  ACT["apply-promo"] = async () => { read(); const code = (d.promo || "").toUpperCase(); const msg = $("#promomsg"); msg.style.color = ""; if (!code) { d.promoOk = null; msg.textContent = ""; return refreshSim(); }
    try { await API.preview(d.cycles, d.periode, code); d.promoOk = code; msg.style.color = "var(--ok)"; msg.textContent = "Code appliqué ✓"; } catch (er) { d.promoOk = null; msg.textContent = errMsg(er); } refreshSim(); };
  ACT["reg-prev"] = () => { read(); REG.step--; route(); };

  form.addEventListener("submit", async (ev) => {
    ev.preventDefault(); read(); let bad = false; const t = (n, cond, msg) => { if (cond) bad = setE(n, msg) || bad; else setE(n, ""); };
    if (REG.step === 1) {
      t("nom_ecole", d.nom_ecole.length < 2, "Nom de l'établissement requis"); t("telephone", normTel(d.telephone).length < 6, "Numéro de téléphone requis"); t("email", !emailOk(d.email), "Adresse e-mail invalide");
      t("nom_complet", d.nom_complet.length < 2, "Nom requis"); t("mot_de_passe", pwFaible(d.mot_de_passe), "10 caractères min., avec majuscules, minuscules et chiffres"); t("mdp2", d.mot_de_passe !== d.mdp2, "Les mots de passe ne correspondent pas");
      if (bad) return; REG.step = 2; return route();
    }
    if (REG.step === 2) { if (!d.cycles.length) { $("#cyerr").textContent = "Choisissez au moins un cycle."; return; } REG.step = 3; return route(); }
    t("cgu", !d.cgu, "Vous devez accepter les conditions"); if (bad) return;
    if (d.promo && !d.promoOk) { const r = await API.preview(d.cycles, d.periode, d.promo).then(() => true, () => false); if (r) d.promoOk = d.promo.toUpperCase(); else { setE("promo", "Code promo invalide : appliquez-le ou videz le champ."); return; } }
    const p = c.pays.find((x) => x.code === d.pays), tel = p.indicatif + normTel(d.telephone).replace(/^0+/, "").replace(new RegExp("^" + p.indicatif.replace("+", "")), "");
    const btn = $("#nextbtn"); btn.disabled = true; btn.textContent = "Création en cours…";
    try {
      const res = await API.register({ nom_ecole: d.nom_ecole, pays: d.pays, ville: d.ville, adresse: "", telephone: tel, email_contact: d.email, devise: d.devise || p.devise, langue: "fr", fuseau: p.fuseau, echelle_max: d.echelle === "10" ? 10 : d.echelle === "20" ? 20 : 100, echelle_passage: d.echelle === "10" ? 5 : d.echelle === "20" ? 10 : 50, echelle_type: d.echelle === "LETTRES" ? "LETTRES" : "NOMBRE", type_periode: d.periode_type, nom_complet: d.nom_complet, email: d.email, mot_de_passe: d.mot_de_passe,
        cycles: d.cycles, mode: d.mode, periode: d.periode, code_promo: d.promoOk || null, accepte_cgu: true, site_web: form.elements.site_web ? form.elements.site_web.value : "" });
      const mdp = d.mot_de_passe, mail = d.email; REG.step = 1; REG.d = { mode: "ESSAI", periode: "ANNUEL", cycles: [], pays: d.pays, echelle: "20", periode_type: "TRIMESTRE" };
      const finish = async () => { if (API.mode === "sim") { await API.login(mail, mdp); toast("Bienvenue ! Votre espace est prêt.", "ok"); go("/app"); } else { app().innerHTML = pubTop(e) + `<div class="auth"><div class="card box c"><h3>Vérifiez votre e-mail ✉</h3><p>Un message de confirmation a été envoyé à <b>${esc(mail)}</b>. Cliquez sur le lien puis connectez-vous.</p><a class="btn" href="#/connexion">Aller à la connexion</a></div></div>`; } };
      if (res.paiement_url) { location.href = res.paiement_url; return; }
      if (res.motif_refus_essai) toast({ ESSAI_DEJA_UTILISE: "Un essai gratuit a déjà été utilisé avec ce téléphone ou cet e-mail : un abonnement est requis.", ECOLE_DEJA_INSCRITE: "Une école est déjà inscrite avec ce téléphone ou cet e-mail : un abonnement est requis.", ESSAI_DESACTIVE: "L'essai gratuit n'est plus disponible : un abonnement est requis." }[res.motif_refus_essai], "bad");
      if (res.paiement_sim) return gatewayModal(res.paiement_sim, async (issue) => { if (issue !== "approved") toast("Paiement non abouti : votre école est créée, vous pourrez payer depuis votre espace.", "bad"); await finish(); });
      if (res.paiement_erreur) toast("Le paiement n'a pas pu être lancé : relancez-le depuis votre espace après connexion.", "bad");
      await finish();
    } catch (er) {
      btn.disabled = false; btn.textContent = d.mode === "ESSAI" ? "Démarrer mon essai" : "Créer mon école et payer";
      const map = { EMAIL_DEJA_UTILISE: ["email", 1], EMAIL_INVALIDE: ["email", 1], TELEPHONE_INVALIDE: ["telephone", 1], MOT_DE_PASSE_FAIBLE: ["mot_de_passe", 1] };
      if (map[er.code]) { REG.step = 1; await route(); const f = $(`[data-f="${map[er.code][0]}"]`); if (f) { f.classList.add("bad"); $(".err", f).textContent = errMsg(er); } } else { const te = $("#toperr"); te ? (te.textContent = errMsg(er)) : toast(errMsg(er), "bad"); }
    }
  });
});

/* ---------- Connexion ---------- */
addRoute("pub", /^\/connexion$/, async (m, e) => {
  const demo = API.seedAccounts();
  app().innerHTML = `${pubBands(e)}${pubTop(e)}<div class="auth"><div class="box"><div class="card"><div class="welcome"><span class="wk">${ic("shield", 20)}</span><div><b>Bienvenue sur ${esc(CONFIG.BRAND.nom)}</b><p>La plateforme professionnelle de pilotage des établissements scolaires : scolarité, pédagogie, finances et contrôle interne. Vos données sont protégées et chaque école est strictement isolée.</p></div></div><h3 style="font-size:24px">Connexion</h3><p class="mut" style="margin-top:0">Accédez à l'espace de votre école ou à l'administration.</p>
    <form id="lf" novalidate><div class="f"><label>E-mail</label><input name="email" type="email" autocomplete="username" required></div><div class="f"><label>Mot de passe</label><input name="pw" type="password" autocomplete="current-password" required></div>
    <div class="err" id="lerr" style="color:var(--bad);font-weight:600;margin-bottom:8px"></div><button class="btn full lg" type="submit">Se connecter</button></form>
    ${API.mode === "supabase" ? `<p class="c sm" style="margin-bottom:0"><a href="#" data-act="forgot">Mot de passe oublié ?</a></p>` : ""}</div>
    ${demo.length ? `<div class="card"><h3 style="font-size:16px">${ic("flask")} Comptes de démonstration</h3><p class="mut sm" style="margin-top:0">Cliquez pour vous connecter instantanément (mode simulation).</p><div style="display:grid;gap:6px">${demo.map(([em, pw, lab], i) => `<button class="btn line sm" style="justify-content:space-between" data-act="demo-login" data-i="${i}"><span>${esc(lab)}</span><span class="mut">${esc(em)}</span></button>`).join("")}</div></div>` : ""}
    <p class="c mut sm">Pas encore de compte ? <a href="#/inscription">Inscrire mon école</a><br><a href="#/installer">${ic("download", 14)} Installer l\'application</a></p></div></div>`;
  const doLogin = async (em, pw) => { const er = $("#lerr"); er.textContent = ""; try { ST.user = await API.login(em, pw); const s = await API.etat(); go(s.super_admin && !s.profil ? "/admin" : "/app"); } catch (x) { er.textContent = errMsg(x); } };
  $("#lf").addEventListener("submit", (ev) => { ev.preventDefault(); doLogin(ev.target.email.value, ev.target.pw.value); });
  ACT["demo-login"] = (el) => { const [em, pw] = demo[Number(el.dataset.i)]; return doLogin(em, pw); };
  ACT.forgot = async () => { const em = $("#lf").email.value.trim(); if (!emailOk(em)) return toast("Saisissez d'abord votre e-mail", "bad"); await API.resetPassword(em); toast("Si ce compte existe, un e-mail de réinitialisation vient d'être envoyé.", "ok"); };
});


/* ---------- Installer l'application (PWA : installation réelle sur téléphone, tablette ou ordinateur) ---------- */
addRoute("pub", /^\/installer$/, async (m, e) => {
  const dejaInstallee = () => window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1), android = /android/i.test(ua);
  const nav = /edg\//i.test(ua) ? "Edge" : /firefox|fxios/i.test(ua) ? "Firefox" : /crios|chrome/i.test(ua) ? "Chrome" : /safari/i.test(ua) ? "Safari" : "votre navigateur";
  const rendre = () => {
    let corps;
    if (dejaInstallee()) corps = `<div class="welcome"><span class="wk">${ic("check", 20)}</span><div><b>L'application est déjà installée</b><p>Vous l'utilisez en ce moment depuis votre écran d'accueil.</p></div></div><a class="btn full lg" href="#/app">Ouvrir l'application</a>`;
    else if (PWA_EVT) corps = `<button class="btn full lg" id="pwaGo" data-act="pwa-install">${ic("download")} Installer l'application maintenant</button><p class="mut sm c" style="margin-top:10px">L'installation prend quelques secondes et ne consomme presque pas d'espace.</p>`;
    else if (ios) corps = `<ol class="sm" style="line-height:1.8;padding-left:20px;margin:0"><li>Ouvrez cette page dans <b>Safari</b> (pas dans un autre navigateur).</li><li>Touchez le bouton <b>Partager</b> (carré avec une flèche vers le haut).</li><li>Choisissez <b>« Sur l'écran d'accueil »</b>.</li><li>Touchez <b>Ajouter</b> : l'icône GestSchool Pro apparaît sur votre téléphone.</li></ol>`;
    else corps = `<p class="sm" style="margin-top:0">${android ? "Ouvrez le menu <b>⋮</b> de " + esc(nav) + " puis choisissez <b>« Installer l'application »</b> (ou « Ajouter à l'écran d'accueil »)." : "Dans la barre d'adresse de " + esc(nav) + ", cliquez sur l'icône <b>Installer</b> (écran avec une flèche) à droite de l'adresse, ou ouvrez le menu puis <b>« Installer GestSchool Pro »</b>."}</p><p class="mut sm">Si l'option n'apparaît pas, ouvrez l'adresse dans <b>Chrome</b> ou <b>Edge</b>${ios ? "" : " (Firefox sur ordinateur ne permet pas l'installation)"}.</p>`;
    app().innerHTML = `${pubTop(e)}<div class="auth"><div class="box"><div class="card"><div style="text-align:center;margin-bottom:10px"><img src="icons/icon-192.png" alt="" width="84" height="84" style="border-radius:20px"></div><h3 style="text-align:center">Installer ${esc(CONFIG.BRAND.nom)}</h3><p class="mut sm c" style="margin-top:0">Accédez à votre école en un geste depuis l'écran d'accueil, plein écran, avec démarrage rapide.</p>${corps}<p class="c mut sm" style="margin-bottom:0;margin-top:14px"><a href="#/connexion">Se connecter</a></p></div></div></div>`;
  };
  rendre(); if (!PWA_EVT && !dejaInstallee()) setTimeout(() => { if (PWA_EVT && location.hash === "#/installer") rendre(); }, 1500);   // l'événement d'installation peut arriver juste après le chargement
  window.addEventListener("appinstalled", () => { if (location.hash === "#/installer") rendre(); }, { once: true });
});

/* ---------- Définir son mot de passe (lien d'invitation ou de réinitialisation reçu par e-mail) ---------- */
addRoute("pub", /^\/nouveau-mot-de-passe$/, async (m, e) => {
  if (!e.connecte) return go("/connexion");
  app().innerHTML = `${pubTop(e)}<div class="auth"><div class="box"><div class="card"><h3>Choisissez votre mot de passe</h3><p class="mut sm" style="margin-top:0">Ce mot de passe vous servira à vous connecter à ${esc(CONFIG.BRAND.nom)}.</p>
    <form id="npf" novalidate><div class="f"><label>Nouveau mot de passe</label><input name="p1" type="password" autocomplete="new-password" maxlength="72" required><div class="hint">10 caractères min., avec majuscules, minuscules et chiffres.</div></div>
    <div class="f"><label>Confirmer le mot de passe</label><input name="p2" type="password" autocomplete="new-password" maxlength="72" required></div>
    <div class="err" id="nperr" style="color:var(--bad);font-weight:600;margin-bottom:8px"></div><button class="btn full lg" type="submit">Enregistrer et continuer</button></form></div></div></div>`;
  $("#npf").addEventListener("submit", async (ev) => {
    ev.preventDefault(); const er = $("#nperr"); er.textContent = ""; const p1 = ev.target.p1.value, p2 = ev.target.p2.value;
    if (pwFaible(p1)) { er.textContent = "10 caractères min., avec majuscules, minuscules et chiffres."; return; }
    if (p1 !== p2) { er.textContent = "Les mots de passe ne correspondent pas."; return; }
    try { await API.definirMotDePasse(p1); const s = await API.etat(); toast("Mot de passe enregistré", "ok"); go(s.super_admin && !s.profil ? "/admin" : "/app"); } catch (x) { er.textContent = errMsg(x); }
  });
});

/* ---------- Lot 4 : vérification en deux étapes (code à 6 chiffres envoyé par e-mail) ---------- */
const deviceId = () => { try { let d = localStorage.getItem("gs_device"); if (!d) { d = (crypto.randomUUID ? crypto.randomUUID() : uid() + uid()); localStorage.setItem("gs_device", d); } return d; } catch (_) { return "anonyme"; } };
addRoute("pub", /^\/verification$/, async (m, e) => {
  if (!e.connecte) return go("/connexion");
  app().innerHTML = pubTop(e) + `<div class="auth"><div class="card box otpbox"><h3>${ic("shield")} Vérification en deux étapes</h3>
    <p class="mut" id="otpinfo">Envoi du code en cours…</p><div id="otpsim" class="otpsim hide"></div>
    <form id="otpf" novalidate autocomplete="off"><div class="otpin" id="otpin">${[0, 1, 2, 3, 4, 5].map((i) => `<input inputmode="numeric" pattern="[0-9]*" maxlength="1" aria-label="Chiffre ${i + 1}" data-i="${i}" ${i === 0 ? "autofocus autocomplete=one-time-code" : ""}>`).join("")}</div>
    <p class="err" id="otperr" role="alert"></p><button class="btn lg" type="submit" style="width:100%">Valider</button></form>
    <div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-top:12px"><button class="lnk" data-act="otp-renvoi" id="otprenvoi" type="button">Renvoyer le code</button><button class="lnk" data-act="logout" type="button">Changer de compte</button></div></div></div>`;
  const ins = [...document.querySelectorAll("#otpin input")], val = () => ins.map((x) => x.value).join("");
  ins.forEach((inp, i) => {
    inp.addEventListener("input", () => { inp.value = inp.value.replace(/\D/g, "").slice(-1); if (inp.value && ins[i + 1]) ins[i + 1].focus(); if (val().length === 6) $("#otpf").requestSubmit(); });
    inp.addEventListener("keydown", (ev) => { if (ev.key === "Backspace" && !inp.value && ins[i - 1]) ins[i - 1].focus(); });
    inp.addEventListener("paste", (ev) => { const t = (ev.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6); if (!t) return; ev.preventDefault(); t.split("").forEach((c, k) => { ins[k].value = c; }); (ins[Math.min(t.length, 5)]).focus(); if (t.length === 6) $("#otpf").requestSubmit(); });
  });
  let cool = 0, tm = null;
  const tick = () => { const b = $("#otprenvoi"); if (!b) return clearInterval(tm); b.disabled = cool > 0; b.textContent = cool > 0 ? `Renvoyer le code (${cool} s)` : "Renvoyer le code"; if (cool > 0) cool--; else clearInterval(tm); };
  const envoyer = async () => {
    const info = $("#otpinfo"), er = $("#otperr"); er.textContent = "";
    try {
      const r = await API.otpEnvoyer(); info.innerHTML = `Un code à 6 chiffres vient d'être envoyé à <b>${esc(r.masque || e.email)}</b>. Il est valable quelques minutes.`;
      if (r.simulation_code) { const z = $("#otpsim"); z.classList.remove("hide"); z.innerHTML = `${ic("flask")} <b>Simulation</b> — aucun e-mail n'est envoyé. Votre code : <b class="otpcode">${esc(r.simulation_code)}</b>`; }
      cool = 45; clearInterval(tm); tm = setInterval(tick, 1000); tick();
    } catch (x) { info.textContent = ""; er.textContent = errMsg(x); }
  };
  ACT["otp-renvoi"] = () => { ins.forEach((x) => { x.value = ""; }); ins[0].focus(); envoyer(); };
  $("#otpf").addEventListener("submit", async (ev) => {
    ev.preventDefault(); const er = $("#otperr"); er.textContent = ""; const c = val();
    if (c.length !== 6) { er.textContent = "Saisissez les 6 chiffres du code."; return; }
    try {
      const r = await API.otpVerifier(c, deviceId());
      if (r.nouvel_appareil && r.alerte_envoyee) toast("Nouvel appareil détecté : une alerte a été envoyée à votre adresse e-mail.", "ok");
      const s = await API.etat(); go(s.super_admin && !s.profil ? "/admin" : "/app");
    } catch (x) { er.textContent = errMsg(x); ins.forEach((i) => { i.value = ""; }); ins[0].focus(); }
  });
  envoyer();
});
