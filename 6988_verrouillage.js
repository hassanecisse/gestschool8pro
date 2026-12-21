/* ============================================================================
   Verrouillage de l'écran (session conservée, contenu masqué)
   - automatique après une période d'inactivité (5 / 10 / 15 / 30 min, 10 par défaut, réglable par appareil)
   - manuel : bouton cadenas de l'en-tête
   - déverrouillage : mot de passe du compte, ou empreinte / visage de l'appareil (WebAuthn) si activé
   - 5 erreurs de suite = déconnexion
   Valable pour tous les comptes (écoles, propriétaire, support). Remplace l'ancienne déconnexion après 4 h d'inactivité :
   la session ne se ferme plus que par déconnexion volontaire ou fermeture de l'application / de l'onglet (session en sessionStorage).
   ============================================================================ */
const K_START = "gs_session_start", K_LOCK = "gs_locked", K_LOCK_MIN = "gs_lock_min", DUREES_LOCK = [5, 10, 15, 30];
const lockMin = () => { try { const v = +localStorage.getItem(K_LOCK_MIN); return DUREES_LOCK.includes(v) ? v : 10; } catch (_) { return 10; } };
const lockActif = () => !!ST.user;          // valable pour tous les comptes : écoles, propriétaire, support
let dernierGeste = Date.now(), lockErreurs = 0;

/* ---- biométrie (WebAuthn, authentificateur intégré à l'appareil) ---- */
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const cleBio = () => "gs_bio_" + (ST.user ? ST.user.id || ST.user.email : "");
const bioInscrite = () => { try { return !!localStorage.getItem(cleBio()); } catch (_) { return false; } };
async function bioDisponible() { try { return !!(window.PublicKeyCredential && window.isSecureContext && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()); } catch (_) { return false; } }
async function bioActiver() {
  const nom = (ST.etat && ST.etat.profil && (ST.etat.profil.nom_complet || ST.etat.profil.nom)) || ST.user.email;
  const cred = await navigator.credentials.create({ publicKey: {
    challenge: crypto.getRandomValues(new Uint8Array(32)), rp: { name: CONFIG.BRAND.nom, id: location.hostname },
    user: { id: new TextEncoder().encode(String(ST.user.id || ST.user.email)).slice(0, 64), name: ST.user.email, displayName: nom },
    pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
    authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required", residentKey: "discouraged" }, timeout: 60000, attestation: "none" } });
  localStorage.setItem(cleBio(), b64u(cred.rawId));
}
async function bioVerifier() {
  const id = localStorage.getItem(cleBio()); if (!id) return false;
  const r = await navigator.credentials.get({ publicKey: { challenge: crypto.getRandomValues(new Uint8Array(32)), rpId: location.hostname,
    allowCredentials: [{ type: "public-key", id: deB64u(id), transports: ["internal"] }], userVerification: "required", timeout: 60000 } });
  return !!r;
}

/* ---- écran de verrouillage ---- */
const estVerrouille = () => !!document.getElementById("lockov");
function verrouiller() {
  if (!lockActif() || estVerrouille()) return;
  try { sessionStorage.setItem(K_LOCK, "1"); } catch (_) {}
  afficherVerrou();
}
function afficherVerrou() {
  if (estVerrouille() || !ST.user) return;
  document.querySelectorAll(".mback").forEach((m) => m.remove());     // ferme les fenêtres ouvertes
  const nom = (ST.etat && ST.etat.profil && (ST.etat.profil.nom_complet || ST.etat.profil.nom)) || ST.user.email;
  const ov = document.createElement("div"); ov.id = "lockov"; ov.setAttribute("role", "dialog"); ov.setAttribute("aria-modal", "true"); ov.setAttribute("aria-label", "Session verrouillée");
  ov.innerHTML = `<div class="lk-box"><div class="lk-ic">${ic("lock", 30)}</div><h2>Session verrouillée</h2><p class="lk-who"><b>${esc(nom)}</b><br><span>${esc(ST.user.email)}</span></p>
    <form id="lkf" novalidate><div class="f"><input name="pw" type="password" autocomplete="current-password" placeholder="Mot de passe" maxlength="72" aria-label="Mot de passe" required></div>
    <div class="lk-err" id="lkerr" role="alert"></div><button class="btn full lg" type="submit">Déverrouiller</button></form>
    <button class="btn ghost full" id="lkbio" type="button" hidden>${ic("key")} Utiliser l'empreinte / le visage</button>
    <a href="#" class="lk-out" data-act="logout">Se déconnecter</a></div>`;
  document.body.appendChild(ov); const a = app(); if (a) { a.setAttribute("inert", ""); a.setAttribute("aria-hidden", "true"); }
  const f = ov.querySelector("#lkf"), err = ov.querySelector("#lkerr");
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault(); const pw = f.pw.value; if (!pw) return; err.textContent = ""; const bt = f.querySelector("button"); bt.disabled = true;
    let ok = false; try { ok = await API.verifierMotDePasse(ST.user.email, pw); } catch (_) { err.textContent = "Vérification impossible (connexion ?). Réessayez."; bt.disabled = false; return; }
    bt.disabled = false;
    if (ok) return deverrouiller();
    lockErreurs++; f.pw.value = "";
    if (lockErreurs >= 5) { try { await API.logout(); } catch (_) {} ST.user = null; nettoyerVerrou(); go("/connexion"); toast("Trop d'essais : session fermée.", "bad"); return; }
    err.textContent = "Mot de passe incorrect (" + (5 - lockErreurs) + " essai" + (5 - lockErreurs > 1 ? "s" : "") + " restant" + (5 - lockErreurs > 1 ? "s" : "") + ").";
  });
  const bb = ov.querySelector("#lkbio");
  if (bioInscrite()) bioDisponible().then((d) => { if (!d) return; bb.hidden = false; bb.onclick = async () => { err.textContent = ""; try { if (await bioVerifier()) deverrouiller(); } catch (_) { err.textContent = "Empreinte non reconnue : utilisez votre mot de passe."; } }; });
  setTimeout(() => f.pw.focus(), 50);
}
function nettoyerVerrou() { const ov = document.getElementById("lockov"); if (ov) ov.remove(); const a = app(); if (a) { a.removeAttribute("inert"); a.removeAttribute("aria-hidden"); } try { sessionStorage.removeItem(K_LOCK); } catch (_) {} lockErreurs = 0; }
function deverrouiller() { nettoyerVerrou(); dernierGeste = Date.now(); toast("Session déverrouillée", "ok"); }

async function finSession(h) {
  try { await API.logout(); } catch (_) { /* hors ligne : la session locale est quand même effacée */ }
  ST.user = null; nettoyerVerrou(); go("/connexion");
  toast("Session fermée après " + h + " h. Reconnectez-vous.", "bad");
}

/* ---- surveillance de l'inactivité ---- */
function verrouillageInit() {
  const bump = () => { dernierGeste = Date.now(); };
  ["click", "keydown", "touchstart", "scroll", "mousemove"].forEach((ev) => window.addEventListener(ev, () => { if (!estVerrouille()) bump(); }, { passive: true, capture: true }));
  const tick = () => {
    if (!ST.user) { if (estVerrouille()) nettoyerVerrou(); return; }
    try {   // durée maximale de session (réglée dans Super-Admin > Paramètres globaux ; 0 = illimitée)
      let dep = +sessionStorage.getItem(K_START); if (!dep) { dep = Date.now(); sessionStorage.setItem(K_START, String(dep)); }
      const maxH = ST.cfg ? +ST.cfg.session_max_heures : 0;
      if (maxH > 0 && Date.now() - dep > maxH * 3600000) return finSession(maxH);
    } catch (_) {}
    if (estVerrouille()) return;
    let flag = false; try { flag = sessionStorage.getItem(K_LOCK) === "1"; } catch (_) {}
    if (flag) return afficherVerrou();
    if (lockActif() && Date.now() - dernierGeste > lockMin() * 60000) verrouiller();
  };
  setInterval(tick, 5000); document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  try { if (ST.user && sessionStorage.getItem(K_LOCK) === "1") afficherVerrou(); } catch (_) {}      // rechargement de la page = reste verrouillé
}

/* ---- fenêtre de réglages (cadenas de l'en-tête) ---- */
ACT["verrou-menu"] = async () => {
  if (!lockActif()) return;
  const dispo = await bioDisponible(), body = document.createElement("div");
  const rendre = () => { body.innerHTML = `<p class="mut" style="margin-top:0">Verrouille l'écran sans fermer votre session. Le travail en cours est conservé.</p>
    <div class="f"><label>Verrouillage automatique après</label><select id="lkdur">${DUREES_LOCK.map((m) => `<option value="${m}"${m === lockMin() ? " selected" : ""}>${m} minutes d'inactivité</option>`).join("")}</select><div class="hint">Réglage propre à cet appareil.</div></div>
    <div class="f"><label>Empreinte digitale / visage</label>${dispo ? `<div>${bioInscrite() ? `<span class="pill actif">Activé sur cet appareil</span> <button class="btn ghost sm" id="lkbioX" type="button">Désactiver</button>` : `<button class="btn ghost sm" id="lkbioA" type="button">${ic("key")} Activer sur cet appareil</button>`}</div><div class="hint">Le mot de passe reste toujours possible.</div>` : `<div class="hint">Non disponible sur cet appareil ou ce navigateur (nécessite une empreinte, un visage ou un code de l'appareil configuré, et une connexion sécurisée).</div>`}</div>`;
    const s = body.querySelector("#lkdur"); s.onchange = () => { try { localStorage.setItem(K_LOCK_MIN, s.value); } catch (_) {} toast("Durée enregistrée", "ok"); };
    const a = body.querySelector("#lkbioA"); if (a) a.onclick = async () => { try { await bioActiver(); toast("Empreinte / visage activé", "ok"); rendre(); } catch (e) { toast("Activation annulée ou impossible.", "bad"); } };
    const x = body.querySelector("#lkbioX"); if (x) x.onclick = () => { try { localStorage.removeItem(cleBio()); } catch (_) {} toast("Désactivé", "ok"); rendre(); };
  };
  rendre();
  modal({ title: "Verrouillage de l'écran", body, actions: [{ label: "Fermer" }, { label: "Verrouiller maintenant", fn: (close) => { close(); setTimeout(verrouiller, 100); } }] });
};
ACT["verrouiller"] = () => verrouiller();
