/* ======================================================================
   NOYAU : état, routeur, coque d'application, bandeaux, barre de simulation
   ====================================================================== */
let API = null;
const ST = { cfg: null, etat: null, user: null };
const ACT = {};                                    // actions déclenchées par data-act="nom"
const app = () => $("#app");

const go = (h) => { if (location.hash === "#" + h) route(); else location.hash = h; };
window.addEventListener("hashchange", () => route());
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-act]"); if (!el || el.dataset.chg !== undefined) return;       // data-chg : réagit au « change », pas au clic
  const fn = ACT[el.dataset.act]; if (fn) { e.preventDefault(); Promise.resolve(fn(el, e)).catch((er) => toast(errMsg(er), "bad")); }
});
const safe = async (p, okMsg) => { try { const r = await p; if (okMsg) toast(okMsg, "ok"); return r; } catch (e) { toast(errMsg(e), "bad"); return undefined; } };

/* ---------- Coque (sidebar + barre supérieure + bandeaux) ---------- */
function shell({ title, nav, active, content, bands = "", who, sub, apps = false, crumb = "" }) {
  const items = nav.map((n) => n.h ? `<h4>${esc(n.h)}</h4>` : `<a ${n.lock ? 'class="lock" title="Verrouillé : abonnement requis"' : `href="#${n.to}"`} ${active === n.id && !n.lock ? 'class="on"' : ""}>${ic(n.lock ? "lock" : n.ic)} <span>${esc(n.label)}</span>${n.soon ? '<em class="bdg">Bientôt</em>' : ""}</a>`).join("");
  app().innerHTML = `<div class="shell"><aside class="side" id="side"><div class="brand"><a class="logo" href="#/"><i>${CONFIG.BRAND.court}</i>${esc(CONFIG.BRAND.nom)}</a><small>${esc(sub || "")}</small></div>
    ${who.ecole ? `<div class="sch"><b>${esc(who.ecole)}</b><small>${esc(who.statut || "")}</small></div>` : ""}
    <nav>${items}</nav><div class="me"><b>${esc(who.nom)}</b><span>${esc(who.role)}</span><br><a href="#" data-act="logout" style="color:var(--g2)">${ic("logout")} Se déconnecter</a></div></aside>
    <div class="main"><div id="bands">${bands}</div><div class="topbar"><button class="ib burger" data-act="burger" aria-label="Menu">${ic("menu")}</button>${apps ? `<a class="appsbtn" href="#/app">${ic("grid")}<span>Applications</span></a>` : ""}<h2>${crumb ? `<small class="crumb">${esc(crumb)}</small>` : ""}${esc(title)}</h2><span class="sp"></span>${themeBtnHTML()}${bellHTML()}<span class="mut sm hide-sm">${esc(who.nom)}</span></div><div class="content" id="content">${content}</div></div></div>`;
  initBell();
}
ACT.burger = () => { const s = $("#side"); s.classList.toggle("open"); let sc = $(".scrim"); if (s.classList.contains("open") && !sc) { sc = document.createElement("div"); sc.className = "scrim"; sc.onclick = ACT.burger; document.body.append(sc); } else if (sc && !s.classList.contains("open")) sc.remove(); };
ACT.logout = async () => { await API.logout(); try { sessionStorage.removeItem("gs_last_activity"); } catch (_) {} ST.user = null; go("/"); toast("Vous êtes déconnecté"); };
const bandHTML = (cls, inner, btn) => `<div class="band ${cls}">${inner}<span class="sp"></span>${btn || ""}</div>`;

function supportBand(e) {
  if (!e.support) return "";
  return `<div class="supband" role="status">${ic("shield")} <span><b>Mode support GestSchool Pro</b> — vous êtes dans l'espace de <b>${esc(e.ecole.nom_ecole)}</b> avec un accès total. Aucune trace n'est visible côté école.</span><button class="btn sm" data-act="support-quit">${ic("logout")} Quitter l'école</button></div>`;
}
ACT["maint-off"] = async () => { try { await API.adm_setSettings({ mode_maintenance: false }); toast("Mode maintenance désactivé", "ok"); route(); } catch (x) { toast(errMsg(x), "bad"); } };
ACT["support-quit"] = async () => { await API.adm_quitterEcole(); toast("Retour à l'espace propriétaire", "ok"); go("/admin/ecoles"); };
function bandsEcole(e) {
  if (e.support) return supportBand(e);
  let h = "";
  if (e.banniere && e.banniere.texte) h += bandHTML("annonce", `${ic("bell")} <span>${esc(e.banniere.texte)}</span>`);
  if (e.maintenance && e.super_admin) h += bandHTML("maint", `${ic("alert")} <span>Mode maintenance actif : les écoles sont bloquées, pas vous.</span>${e.niveau === "OWNER" ? ` <button class="btn sm" data-act="maint-off">Désactiver la maintenance</button>` : ""}`);
  if (!e.ecole) return h;
  const peutPayer = ["DIRECTEUR", "COMPTABLE"].includes(e.profil.role), btn = peutPayer ? `<a class="btn sm" href="#/app/abonnement">Activer mon abonnement</a>` : `<span class="sm">Contactez votre directeur</span>`;
  if (e.ecole.statut === "essai" && e.acces_modules) {
    const j = Math.max(0, Math.ceil(daysLeft(e.ecole.essai_fin)));
    h += bandHTML("essai" + (j <= 3 ? " urgent" : ""), `${ic("clock")} <span>Période d'essai : <b>${j} jour${j > 1 ? "s" : ""} restant${j > 1 ? "s" : ""}</b> — fin le ${dt(e.ecole.essai_fin)}</span>`, btn);
  } else if (e.renouvellement_requis) {
    h += bandHTML("expire", `${ic("lock")} <span><b>${e.ecole.statut === "essai" || e.ecole.motif_suspension === "EN_ATTENTE_PAIEMENT" ? "Essai terminé ou paiement en attente" : "Abonnement expiré"}</b> — les modules de gestion sont verrouillés.</span>`, peutPayer ? `<a class="btn sm" href="#/app/abonnement">Renouveler maintenant</a>` : "");
  } else if (e.ecole.statut === "actif") {
    const bientot = e.cycles.filter((c) => c.est_actif && c.jours_restants > 0 && c.jours_restants <= (ST.cfg ? 7 : 7));
    if (bientot.length) h += bandHTML("warning", `${ic("alert")} <span>${bientot.map((c) => `Le cycle <b>${CYC_LIB[c.cycle]}</b> expire dans <b>${c.jours_restants} j</b>`).join(" · ")}</span>`, peutPayer ? `<a class="btn sm" href="#/app/abonnement">Renouveler</a>` : "");
  }
  return h;
}

/* ---------- Passerelle FedaPay (simulation) ---------- */
function gatewayModal(cmd, done) {
  const body = `<div class="sim" style="margin-top:0"><div class="mut" style="color:#b9b39f;font-size:12px;text-transform:uppercase">Passerelle FedaPay · SIMULATION</div>
    ${(cmd.lignes || []).map((l) => `<div class="row"><span>${esc(l.libelle)}</span><span>${fcfa(l.prix)}</span></div>`).join("")}
    ${cmd.remise ? `<div class="row rem"><span>Remise</span><span>− ${fcfa(cmd.remise)}</span></div>` : ""}<div class="row tot"><span>Total</span><span>${fcfa(cmd.montant)}</span></div></div>
    <p class="mut sm" style="margin:8px 0 0">En production, le client est redirigé vers la page de paiement FedaPay (Mobile Money, carte). Ici, choisissez l'issue du paiement : le même traitement que le webhook est appliqué.</p>`;
  const run = (issue) => async (close, b) => { b.disabled = true; try { await API.simPay(cmd.abonnement_id, issue); close(); await done(issue); } catch (e) { b.disabled = false; toast(errMsg(e), "bad"); } };
  modal({ title: "Paiement sécurisé", body, onClose: () => {}, actions: [{ label: "Abandonner", fn: run("canceled") }, { label: "Simuler un échec", cls: "line", fn: run("declined") }, { label: `${ic("check")} Payer ${fcfa(cmd.montant)} (Mobile Money)`, cls: "ok", fn: run("approved") }] });
}

/* ---------- Simulateur de prix réutilisable (inscription et renouvellement) ---------- */
async function simulateurHTML(cycles, periode, promo) {
  if (!cycles.length) return `<div class="sim"><div class="row"><span>Sélectionnez au moins un cycle</span><span></span></div></div>`;
  try {
    const r = await API.preview(cycles, periode, promo || null);
    const tous = await Promise.all(["MENSUEL", "TRIMESTRIEL", "ANNUEL"].map((p) => API.preview(cycles, p, promo || null).catch(() => null)));
    const m12 = tous[0] ? tous[0].montant * 12 : 0;
    return `<div class="sim"><div class="mut" style="color:#b9b39f;font-size:12px;text-transform:uppercase;letter-spacing:.5px">Simulateur de prix</div>
      ${r.lignes.map((l) => `<div class="row"><span>${esc(l.libelle)} · ${PER_LIB[periode].toLowerCase()}</span><span>${fcfa(l.prix)}</span></div>`).join("")}
      ${r.remise ? `<div class="row rem"><span>Remise ${esc(r.promo_code)}</span><span>− ${fcfa(r.remise)}</span></div>` : ""}<div class="row tot"><span>Total ${PER_LIB[periode].toLowerCase()}</span><span>${fcfa(r.montant)}</span></div>
      <div class="pgrid">${["MENSUEL", "TRIMESTRIEL", "ANNUEL"].map((p, i) => `<div>${PER_LIB[p]}<b>${tous[i] ? fcfa(tous[i].montant) : "—"}</b>${tous[i] && p !== "MENSUEL" && m12 ? `<span style="color:#7ed39d">−${Math.max(0, Math.round((1 - tous[i].montant / (tous[0].montant * MOIS[p])) * 100))} %</span>` : "&nbsp;"}</div>`).join("")}</div></div>`;
  } catch (e) { return `<div class="sim"><div class="row"><span style="color:#f2b25c">${esc(errMsg(e))}</span><span></span></div></div>`; }
}

/* ---------- Facture / reçu A4 ---------- */
const factureNo = (a) => "FAC-" + new Date(a.paye_le || a.created_at).getFullYear() + "-" + String(a.merchant_reference || a.id).replace(/[^A-Za-z0-9]/g, "").slice(-6).toUpperCase();
function factureHTML(a, ecole) {
  const B = CONFIG.BRAND, lib = a.cycles.map((c) => CYC_LIB[c]).join(" + ");
  return `<div class="inv"><div class="hd"><div><div class="brandbar">${esc(B.nom.toUpperCase())}</div><h1 style="margin-top:8px">Facture / Reçu</h1><div style="color:#6f6a5c">${esc(B.adresse)}<br>${esc(B.email)} · ${esc(B.tel)}<br>${esc(B.rccm)}</div></div>
    <div class="no"><b style="font-size:16px">N° ${esc(factureNo(a))}</b><br>Date : ${dt(a.paye_le || a.created_at)}<br>Réf. : ${esc(a.merchant_reference)}</div></div>
    <div class="cols"><div><h4>Facturé à</h4><b>${esc(ecole.nom_ecole || a.tenant_nom)}</b><br>${esc(ecole.ville || "")}${ecole.pays ? ", " + esc(ecole.pays) : ""}<br>${esc(ecole.email_contact || "")}<br>${esc(ecole.telephone || "")}</div>
    <div><h4>Mode de règlement</h4>${a.source === "FEDAPAY" ? "FedaPay (Mobile Money / carte)" : "Encaissement manuel"}<br>${a.fedapay_transaction_id ? "Transaction : " + esc(a.fedapay_transaction_id) : a.reference_externe ? "Réf. : " + esc(a.reference_externe) : ""}<br>Statut : <b>${a.statut === "PAYE" ? "Payé" : a.statut}</b></div></div>
    <table><thead><tr><th>Désignation</th><th>Période couverte</th><th style="text-align:right">Montant</th></tr></thead><tbody>
    <tr><td><b>Abonnement ${esc(lib)}</b><br><span style="color:#6f6a5c">Formule ${PER_LIB[a.periode].toLowerCase()} · ${a.mois} mois</span></td><td>${a.debut_periode ? dt(a.debut_periode) + " → " + dt(a.fin_periode) : "—"}</td><td style="text-align:right">${fcfa(a.montant_brut)}</td></tr>
    ${a.remise > 0 ? `<tr><td>Remise${a.promo_code ? " (" + esc(a.promo_code) + ")" : ""}</td><td></td><td style="text-align:right">− ${fcfa(a.remise)}</td></tr>` : ""}
    <tr class="tot"><td colspan="2" style="text-align:right">TOTAL ${a.statut === "PAYE" ? "PAYÉ" : "À PAYER"}</td><td style="text-align:right">${fcfa(a.montant)}</td></tr></tbody></table>
    ${a.statut === "PAYE" ? '<div class="stamp">ACQUITTÉ</div>' : ""}<p style="color:#6f6a5c;margin-top:22px">${esc(B.mentions)}</p><div class="ft">${esc(B.nom)} — ${esc(B.adresse)} — ${esc(B.email)}</div></div>`;
}

/* ---------- Barre de simulation (voyage dans le temps, comptes démo) ---------- */
function renderDev() {
  const d = $("#devbar"); if (API.mode !== "sim") { d.classList.add("hide"); return; } d.classList.remove("hide");
  const open = d.dataset.open === "1";
  d.innerHTML = (open ? `<div class="panel"><b>${ic("flask")} Simulation locale</b><div class="sm" style="margin:6px 0">Date simulée : <b style="color:#fff">${dt(API.now())}</b> (${API.offsetDays() >= 0 ? "+" : ""}${API.offsetDays()} j)</div>
    <div class="row">${[1, 7, 15, 30, 90].map((n) => `<button class="btn sm" data-act="dev-time" data-n="${n}">+${n} j</button>`).join("")}</div>
    <div class="row"><button class="btn sm line" data-act="dev-cron">${ic("bolt")} Contrôles quotidiens</button><button class="btn sm line" data-act="dev-reset">${ic("refresh")} Réinitialiser</button></div>
    <div class="sm" style="color:#8f8975">Les expirations, suspensions et alertes J-7 / J-2 se testent en avançant le temps puis en lançant les contrôles.</div></div>` : "") + `<button class="toggle" data-act="dev-toggle">${ic("flask")} Simulation</button>`;
}
ACT["dev-toggle"] = () => { const d = $("#devbar"); d.dataset.open = d.dataset.open === "1" ? "0" : "1"; renderDev(); };
ACT["dev-time"] = async (el) => { await API.timeTravel(Number(el.dataset.n)); toast(`+${el.dataset.n} jour(s) : nous sommes le ${dt(API.now())}`); await route(); renderDev(); };
ACT["dev-cron"] = async () => { const r = await API.sim_cron(); toast(`Contrôles : ${r.suspendues.length} suspension(s), ${r.nouvelles_alertes} alerte(s), ${r.emails_simules} e-mail(s) simulé(s)`, "ok"); await route(); };
ACT["dev-reset"] = () => confirmBox("Réinitialiser toute la simulation (écoles, paiements, comptes) ?", async () => { await API.reset(); ST.user = null; go("/"); toast("Simulation réinitialisée", "ok"); }, { danger: true, yes: "Réinitialiser" });

/* ---------- Routeur ---------- */
const ROUTES = [];                                   // [{re, fn, zone}]
const addRoute = (zone, re, fn) => ROUTES.push({ zone, re, fn });
let routing = 0;
async function route() {
  const my = ++routing; $$(".scrim").forEach((x) => x.remove());
  const path = (location.hash.replace(/^#/, "") || "/").split("?")[0];
  try {
    [ST.cfg, ST.etat] = await Promise.all([API.getConfig(), API.etat()]); ST.perms = ST.etat.profil ? await API.mesPermissions() : {}; applyCycleLabels(ST.etat); if (ST.etat.ecole) majReglagesPeda(ST.etat);
    if (my !== routing) return;
    const e = ST.etat, zone = path.startsWith("/admin") ? "admin" : path.startsWith("/app") ? "app" : "pub";
    if (zone !== "pub" && !e.connecte) return go("/connexion");
    if (e.connecte && e.otp_requis && path !== "/verification") return go("/verification");        // Lot 4 : 2FA non validée
    if (e.connecte && !e.otp_requis && path === "/verification") return go(e.super_admin && !e.profil ? "/admin" : "/app");
    if (e.connecte && (path === "/" || path === "/connexion" || path === "/inscription") && !(path === "/" )) return go(e.super_admin && !e.profil ? "/admin" : "/app");
    if (zone === "admin" && !e.super_admin) { toast("Accès réservé aux super-administrateurs", "bad"); return go(e.profil ? "/app" : "/connexion"); }
    if (zone === "app" && !e.profil) return go(e.super_admin ? "/admin" : "/connexion");
    if (zone === "app" && e.maintenance && !e.super_admin) { app().innerHTML = `<div class="maint"><div><h1>${ic("settings", 40)}<br>Maintenance en cours</h1><p style="max-width:520px;margin:14px auto 22px;color:#cfc9b4">${esc(e.maintenance_message)}</p><a class="btn" href="#" data-act="logout">Se déconnecter</a></div></div>`; renderDev(); return; }
    const r = ROUTES.find((x) => x.zone === zone && x.re.test(path));
    if (!r) return go(zone === "pub" ? "/" : zone === "admin" ? "/admin" : "/app");
    await r.fn(path.match(r.re), e);
    window.scrollTo(0, 0);
  } catch (err) { console.error(err); if (my === routing) app().innerHTML = `<div class="auth"><div class="card box"><h3>Erreur</h3><p>${esc(errMsg(err))}</p><a class="btn" href="#/">Retour à l'accueil</a></div></div>`; }
  renderDev();
}

const LIEN_AUTH = (() => { const h = location.hash || ""; const t = /[#&]type=(recovery|invite|signup)/.exec(h); const err = /[#&]error(_code)?=/.test(h) && /otp_expired|access_denied|expired/i.test(h); return { definir: !!t && /recovery|invite/.test(t[1]), expire: err }; })();   // lien reçu par e-mail (invitation / réinitialisation)
async function boot() {
  API = CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY ? Supa : Sim;
  try { await API.init(); } catch (e) { app().innerHTML = `<div class="auth"><div class="card box"><h3>Initialisation impossible</h3><p>${esc(e.message)}</p></div></div>`; return; }
  ST.user = await API.restore();
  if (API === Supa) { if (ST.user && await inactiviteDepassee()) { try { await API.logout(); } catch (_) {} ST.user = null; setTimeout(() => toast("Session fermée après " + (INACTIVITE_MS / 3600000) + " h d'inactivité. Reconnectez-vous.", "bad"), 400); } surveillerInactivite(); }
  if (LIEN_AUTH.definir && ST.user) { history.replaceState(null, "", location.pathname + "#/nouveau-mot-de-passe"); }
  else if (LIEN_AUTH.expire) { history.replaceState(null, "", location.pathname + "#/connexion"); setTimeout(() => toast("Ce lien a expiré ou a déjà été utilisé. Demandez un nouveau lien (« Mot de passe oublié ? »).", "bad"), 500); }
  window.__ready = true; route();
}

/* ---------- Déconnexion automatique après inactivité (4 h) ---------- */
const INACTIVITE_MS = 4 * 3600 * 1000, K_ACT = "gs_last_activity";
const derniereActivite = () => { try { return +sessionStorage.getItem(K_ACT) || 0; } catch (_) { return 0; } };
const marquerActivite = () => { try { sessionStorage.setItem(K_ACT, String(Date.now())); } catch (_) { /* stockage indisponible */ } };
async function inactiviteDepassee() { const l = derniereActivite(); return !!l && Date.now() - l > INACTIVITE_MS; }
function surveillerInactivite() {
  let dernier = 0; const bump = () => { const t = Date.now(); if (t - dernier > 15000) { dernier = t; marquerActivite(); } };
  ["click", "keydown", "touchstart", "scroll", "mousemove"].forEach((ev) => window.addEventListener(ev, bump, { passive: true, capture: true }));
  if (ST.user && !derniereActivite()) marquerActivite();
  const verif = async () => {
    if (!ST.user || !(await inactiviteDepassee())) return;
    try { await API.logout(); } catch (_) { /* hors ligne : la session locale est quand même effacée */ }
    ST.user = null; try { sessionStorage.removeItem(K_ACT); } catch (_) {}
    go("/connexion"); toast("Session fermée après " + (INACTIVITE_MS / 3600000) + " h d'inactivité. Reconnectez-vous.", "bad");
  };
  setInterval(verif, 60000); document.addEventListener("visibilitychange", () => { if (!document.hidden) verif(); });
}

ACT.theme = () => {
  const n = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", n); try { localStorage.setItem("gs_theme", n); } catch (e) { /* stockage indisponible */ }
  const m = document.querySelector("meta[name=theme-color]"); if (m) m.setAttribute("content", n === "dark" ? "#0a0a0b" : "#F8F9FA");
};

/* ---------- Œil « afficher / masquer » sur tous les champs mot de passe ---------- */
(function () {
  const OEIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const BARRE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6 0 10 7 10 7a17 17 0 01-3.2 4M6.5 6.6A17 17 0 002 12s4 7 10 7a9.8 9.8 0 004.1-.9M9.9 9.9a3 3 0 004.2 4.2"/></svg>';
  function equiper(inp) {
    if (inp.dataset.pw || inp.type !== "password") return; inp.dataset.pw = "1";
    const w = document.createElement("span"); w.className = "pwwrap"; inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const b = document.createElement("button"); b.type = "button"; b.className = "pweye"; b.setAttribute("aria-label", "Afficher le mot de passe"); b.title = "Afficher le mot de passe"; b.innerHTML = OEIL;
    b.addEventListener("click", () => { const voir = inp.type === "password"; inp.type = voir ? "text" : "password"; b.innerHTML = voir ? BARRE : OEIL; const l = voir ? "Masquer le mot de passe" : "Afficher le mot de passe"; b.setAttribute("aria-label", l); b.title = l; inp.focus({ preventScroll: true }); });
    w.appendChild(b);
  }
  const balayer = (r) => (r || document).querySelectorAll && (r || document).querySelectorAll('input[type="password"]:not([data-pw])').forEach(equiper);
  let t = 0; new MutationObserver(() => { if (t) return; t = requestAnimationFrame(() => { t = 0; balayer(document); }); }).observe(document.documentElement, { childList: true, subtree: true });
  document.addEventListener("DOMContentLoaded", () => balayer(document));
})();
