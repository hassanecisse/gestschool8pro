/* ======================================================================
   LOT 2 — Rôles sur mesure, utilisateurs, paramètres internationaux, logo d'école, impression à l'en-tête de l'école
   ====================================================================== */
const CYC_LIB0 = { ...CYC_LIB };
function applyCycleLabels(e) {                       // libellés de cycles propres à l'école (ex. « Primaire », « Collège »)
  Object.assign(CYC_LIB, CYC_LIB0);
  if (e && e.profil && e.cycles) e.cycles.forEach((c) => { if (c.libelle) CYC_LIB[c.cycle] = c.libelle; });
}
const curOf = (e) => (ST.cfg.devises || []).find((d) => d.code === e.ecole.devise_affichage) || { symbole: e.ecole.devise_affichage, decimales: 0 };
const money = (n, e) => { const d = curOf(e); return Number(n || 0).toLocaleString("fr-FR", { minimumFractionDigits: d.decimales, maximumFractionDigits: d.decimales }) + " " + d.symbole; };

/** Impression à l'en-tête de l'école : logo, nom, coordonnées. (Les factures SaaS gardent leur propre gabarit.) */
const PP_KEY = "gs_print";
const ppGet = () => { try { return JSON.parse(localStorage.getItem(PP_KEY) || "{}"); } catch (_) { return {}; } };
const ppSet = (o) => { try { localStorage.setItem(PP_KEY, JSON.stringify({ ...ppGet(), ...o })); } catch (_) {} };
const PAGE_MM = { A3: [297, 420], A4: [210, 297], A5: [148, 210] };

/* Fenêtre d'options d'impression : résout avec { size, orient, double } ou null si annulé */
function printOptions(kind) {
  const pr = ppGet(), recu = kind === "recu", rel = recu ? null : (pr.doc || {});
  const d = recu ? { size: pr.recuSize || "A5", double: !!pr.recuDouble } : { size: rel.size || "A4", orient: rel.orient || "portrait" };
  return new Promise((res) => {
    let fin = false; const done = (v) => { if (!fin) { fin = true; res(v); } };
    const sel = (n, opts, cur) => `<select name="${n}">${opts.map(([v, l]) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`).join("")}</select>`;
    formModal({ title: recu ? "Impression du reçu" : "Options d'impression", submit: "Imprimer",
      fields: recu
        ? [{ name: "size", label: "Format", type: "select", options: [["A5", "Demi-feuille (A5 — moitié d'une page A4)"], ["A4", "Page A4"]] },
           { name: "double", label: "Double exemplaire sur une même page A4 (souche École + souche Parent, ligne de coupe)", type: "checkbox" }]
        : [{ name: "size", label: "Format du papier", type: "select", options: [["A4", "A4 (210 × 297 mm)"], ["A3", "A3 (297 × 420 mm)"]] },
           { name: "orient", label: "Orientation", type: "select", options: [["portrait", "Portrait"], ["landscape", "Paysage"]] }],
      values: d,
      onSubmit: async (v) => {
        if (recu) { const o = { size: v.size === "A4" ? "A4" : "A5", double: v.size === "A4" && !!v.double }; ppSet({ recuSize: o.size, recuDouble: o.double }); done(o); }
        else { const o = { size: v.size === "A3" ? "A3" : "A4", orient: v.orient === "landscape" ? "landscape" : "portrait" }; ppSet({ doc: o }); done(o); }
      } });
    // fermeture sans validation (croix, Échap, clic extérieur) = annulation
    const mo = new MutationObserver(() => { if (!document.querySelector(".mback")) { mo.disconnect(); setTimeout(() => done(null), 50); } });
    setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 100);
  });
}

function entete(s) {
  return `<header class="sph">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ""}<div><h1>${esc(s.nom_ecole)}</h1><p>${esc([s.adresse, s.ville].filter(Boolean).join(", "))}${s.telephone ? " · " + esc(s.telephone) : ""}${s.email_contact ? " · " + esc(s.email_contact) : ""}</p></div><span class="sp"></span><small>Édité le ${dt(new Date().toISOString())}</small></header>`;
}
const pied = (s) => (s.cachet ? `<footer class="spf"><div><small>Le Directeur</small><img src="${esc(s.cachet)}" alt="Cachet et signature"></div></footer>` : "");
const precharge = (s) => Promise.all([s.logo, s.cachet].filter(Boolean).map((u) => new Promise((res) => { const im = new Image(); im.onload = im.onerror = res; im.src = u; })));

/* Documents (bulletins, relevés, listes) : A4/A3, portrait/paysage ; en-tête répété, lignes jamais coupées */
async function printSchool(e, titre, corps, coll) {
  const s = e.ecole; let o = { size: "A4", orient: "portrait" };
  if (coll === "notes" || coll === "bulletins" || coll === "releves") { o = await printOptions("doc"); if (!o) return; }
  await precharge(s);
  printHTML(`<div class="sprint"><div class="pgfit">${entete(s)}<h2>${titre}</h2>${corps}${pied(s)}</div></div>`, { size: o.size, orient: o.orient, margin: "10mm" });
}

/* Reçu de paiement : A5 (demi-feuille) ou A4, avec option « double exemplaire » (École + Parent) */
async function printRecu(e, it) {
  const s = e.ecole, o = await printOptions("recu"); if (!o) return;
  await precharge(s);
  const montant = money(it.montant, e);
  const corps = (souche) => `<section class="rc${o.size === "A4" && !o.double ? " rc-one" : ""}"><div class="rc-t"><span>${souche ? "Souche " + souche : ""}</span></div>${entete(s)}
    <h2>Reçu de paiement n° ${esc(it.numero != null ? String(it.numero) : "—")}</h2>
    <table class="rc-tb"><tr><th>Objet</th><td>${esc(it.libelle || "")}</td></tr><tr><th>Montant reçu</th><td><b>${esc(montant)}</b></td></tr>${it.statut ? `<tr><th>Statut</th><td>${esc(it.statut)}</td></tr>` : ""}<tr><th>Date</th><td>${dt(new Date().toISOString())}</td></tr></table>${pied(s)}</section>`;
  const html = o.double ? `<div class="sprint rcpage dbl">${corps("École")}<div class="cut"><span>✂ Découper ici</span></div>${corps("Parent")}</div>` : `<div class="sprint rcpage ${o.size === "A5" ? "a5" : "a4"}">${corps("")}</div>`;
  printHTML(html, { size: o.size === "A5" ? "A5 landscape" : "A4", orient: "", margin: "8mm" });
}
ACT["cy-recu"] = null;   // défini par la page (accès aux données de l'école)

/* ---------- Matrice de permissions (réutilisée par les rôles et les exceptions par utilisateur) ---------- */
const MATRIX_MODS = MODULES.filter((m) => !["roles", "utilisateurs"].includes(m.code));   // gérés par le directeur uniquement
const ACT_COLS = [["read", "Lecture"], ["create", "Création"], ["update", "Modification"], ["delete", "Suppression"], ["print", "Impression"]];
let PM = null;   // { state, tri, base }
function matrixHTML() {
  const { state, tri, base } = PM;
  const cell = (m, a) => {
    const v = state[m] && state[m][a], eff = tri ? (v == null ? !!(base[m] && base[m][a]) : v) : !!v;
    const cls = tri ? (v == null ? "inh" + (eff ? " yes" : "") : v ? "on" : "off") : (v ? "on" : "");
    const label = tri ? (v == null ? (eff ? "Hérité : oui" : "Hérité : non") : v ? "Accordé" : "Refusé") : (v ? "Autorisé" : "Non autorisé");
    return `<td><button type="button" class="pcell ${cls}" data-act="pm-t" data-m="${m}" data-a="${a}" title="${label}" aria-label="${label}">${tri ? (v == null ? (eff ? "✓" : "·") : v ? "✓" : "✕") : (v ? "✓" : "")}</button></td>`;
  };
  let h = `<div class="tw"><table class="t pm"><thead><tr><th>Module</th>${ACT_COLS.map(([a, l]) => `<th class="c"><button type="button" class="lnk" data-act="pm-col" data-a="${a}" title="Tout cocher / décocher la colonne">${l}</button></th>`).join("")}<th class="c">Tout</th></tr></thead><tbody>`;
  APPS.forEach((A) => { const ms = MATRIX_MODS.filter((m) => m.app === A.id); if (!ms.length) return;
    h += `<tr class="gr"><td colspan="7"><b>${esc(A.lib)}</b> <button type="button" class="lnk" data-act="pm-app" data-app="${A.id}">tout l'ensemble</button></td></tr>`;
    ms.forEach((m) => { h += `<tr><td>${esc(m.lib)}${SOON[m.code] && !COLL[m.code] && !SPECIAL_LINK[m.code] ? ' <em class="bdg">Bientôt</em>' : ""}</td>${ACT_COLS.map(([a]) => cell(m.code, a)).join("")}<td class="c"><button type="button" class="lnk" data-act="pm-row" data-m="${m.code}">tout</button></td></tr>`; }); });
  return h + "</tbody></table></div>";
}
const pmRender = () => { const z = $("#pmx"); if (z) z.innerHTML = matrixHTML(); };
const pmSet = (m, a, v) => {                         // cohérence : toute action implique la lecture ; retirer la lecture retire tout
  const o = (PM.state[m] = PM.state[m] || {});
  if (PM.tri && v === null) { delete o[a]; return; }
  o[a] = v;
  if (a !== "read" && v === true) o.read = true;
  if (a === "read" && v === false) ACT_COLS.forEach(([x]) => { if (x !== "read") o[x] = PM.tri ? false : false; });
};
ACT["pm-t"] = (el) => {
  const m = el.dataset.m, a = el.dataset.a, cur = PM.state[m] && PM.state[m][a];
  if (PM.tri) pmSet(m, a, cur == null ? true : cur === true ? false : null); else pmSet(m, a, !cur);
  pmRender();
};
const pmBulk = (mods, a) => {                        // a = null → toutes les colonnes
  const cols = a ? [a] : ACT_COLS.map(([x]) => x), all = mods.every((m) => cols.every((c) => PM.state[m.code] && PM.state[m.code][c] === true));
  mods.forEach((m) => cols.forEach((c) => { if (PM.tri) { if (all) delete (PM.state[m.code] || {})[c]; else pmSet(m.code, c, true); } else pmSet(m.code, c, !all); }));
  pmRender();
};
ACT["pm-col"] = (el) => pmBulk(MATRIX_MODS, el.dataset.a);
ACT["pm-app"] = (el) => pmBulk(MATRIX_MODS.filter((m) => m.app === el.dataset.app), null);
ACT["pm-row"] = (el) => pmBulk(MATRIX_MODS.filter((m) => m.code === el.dataset.m), null);
const pmClean = (state) => { const out = {}; Object.entries(state).forEach(([m, v]) => { const o = {}; ACT_COLS.forEach(([a]) => { if (v[a] != null) o[a] = !!v[a]; }); if (Object.keys(o).length) out[m] = o; }); return out; };

const dirOnly = (e) => { if (e.profil.role !== "DIRECTEUR") { go("/app"); return true; } if (!e.acces_modules) { go("/app/abonnement"); return true; } return false; };
const resume = (perms) => { const n = Object.values(perms).filter((p) => p.read).length; return `${n} module${n > 1 ? "s" : ""} accessible${n > 1 ? "s" : ""}`; };

/* ---------- Rôles : liste ---------- */
addRoute("app", /^\/app\/roles$/, async (m, e) => {
  if (dirOnly(e)) return;
  const roles = await API.roles();
  const rows = roles.map((r) => `<tr><td><b>${esc(r.nom)}</b><div class="mut sm">${esc(r.description || "")}</div></td><td>${resume(r.perms)}</td><td>${r.nb_membres}</td>
    <td class="acts"><button class="btn sm line" data-act="ro-edit" data-id="${r.id}">${ic("edit")} Modifier</button> <button class="btn sm ghost" data-act="ro-dup" data-id="${r.id}">Dupliquer</button>
    <button class="btn sm ghost" data-act="ro-del" data-id="${r.id}" ${r.nb_membres ? `disabled title="Rôle attribué : réattribuez d'abord les utilisateurs"` : ""}>${ic("trash")}</button></td></tr>`).join("");
  shellEcole(e, "roles", "Rôles et permissions", `<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:16px"><p class="mut" style="margin:0;max-width:640px">Créez autant de rôles que nécessaire et cochez, module par module : Lecture, Création, Modification, Suppression, Impression. Chaque utilisateur peut aussi recevoir des exceptions personnelles.</p>
    <button class="btn" data-act="ro-new">${ic("plus")} Nouveau rôle</button></div>
    <div class="tw"><table class="t"><thead><tr><th>Rôle</th><th>Accès</th><th>Utilisateurs</th><th></th></tr></thead><tbody>
    <tr><td><b>Directeur</b> <span class="pill actif">Protégé</span><div class="mut sm">Tous les droits sur tous les modules. Non modifiable ; l'école conserve toujours au moins un directeur actif.</div></td><td>Tout</td><td>${(await API.team()).filter((x) => x.role === "DIRECTEUR" && x.est_actif).length}</td><td></td></tr>
    ${rows}</tbody></table></div>`);
  ACT["ro-new"] = () => { ST.roleFrom = null; go("/app/roles/edit/new"); };
  ACT["ro-edit"] = (el) => go("/app/roles/edit/" + el.dataset.id);
  ACT["ro-dup"] = (el) => { ST.roleFrom = roles.find((r) => r.id === el.dataset.id); go("/app/roles/edit/new"); };
  ACT["ro-del"] = (el) => { const r = roles.find((x) => x.id === el.dataset.id); confirmBox(`Supprimer le rôle « ${r.nom} » ?`, async () => { await safe(API.roleDelete(r.id), "Rôle supprimé"); route(); }, { danger: true, yes: "Supprimer" }); };
});

/* ---------- Rôles : éditeur ---------- */
addRoute("app", /^\/app\/roles\/edit\/([\w-]+)$/, async (m, e) => {
  if (dirOnly(e)) return;
  const id = m[1], roles = await API.roles(), cur = id === "new" ? null : roles.find((r) => r.id === id);
  if (id !== "new" && !cur) { toast("Rôle introuvable", "bad"); return go("/app/roles"); }
  const from = id === "new" ? ST.roleFrom : cur;
  const state = {}; if (from) Object.entries(from.perms).forEach(([k, v]) => { state[k] = { ...v }; });
  PM = { state, tri: false, base: {} };
  shellEcole(e, "roles", cur ? "Modifier le rôle" : "Nouveau rôle", `<form id="rf"><div class="card" style="margin-bottom:16px"><div class="grid2"><div class="f"><label>Nom du rôle</label><input name="nom" maxlength="40" value="${esc(cur ? cur.nom : from ? from.nom + " (copie)" : "")}" placeholder="Ex. : Surveillant général" required></div>
    <div class="f"><label>Description</label><input name="description" maxlength="200" value="${esc(from ? from.description || "" : "")}" placeholder="Facultatif"></div></div><div class="err" id="rerr" style="color:var(--bad);font-weight:600"></div></div>
    <div class="card"><div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:12px"><h3 style="margin:0;flex:1">Permissions par module</h3>
    <button type="button" class="btn sm ghost" data-act="ro-preset" data-p="lecture">Lecture seule partout</button><button type="button" class="btn sm ghost" data-act="ro-preset" data-p="tout">Tout cocher</button><button type="button" class="btn sm ghost" data-act="ro-preset" data-p="rien">Tout décocher</button></div>
    <p class="mut sm">Cochez une action : la lecture est accordée automatiquement. Décocher la lecture retire toutes les autres actions du module. Les modules marqués « Bientôt » deviendront actifs lors des prochains lots.</p><div id="pmx">${matrixHTML()}</div></div>
    <div style="display:flex;gap:10px;margin-top:16px"><button class="btn lg" type="submit">${cur ? "Enregistrer les modifications" : "Créer le rôle"}</button><a class="btn line lg" href="#/app/roles">Annuler</a></div></form>`);
  ACT["ro-preset"] = (el) => { const p = el.dataset.p; MATRIX_MODS.forEach((mo) => { PM.state[mo.code] = p === "rien" ? {} : p === "tout" ? { read: true, create: true, update: true, delete: true, print: true } : { read: true, create: false, update: false, delete: false, print: true }; }); pmRender(); };
  $("#rf").addEventListener("submit", async (ev) => {
    ev.preventDefault(); const f = ev.target, perms = pmClean(PM.state);
    try { await API.roleSave({ id: cur ? cur.id : null, nom: f.nom.value, description: f.description.value, perms }); toast(cur ? "Rôle enregistré" : "Rôle créé", "ok"); ST.roleFrom = null; go("/app/roles"); }
    catch (er) { $("#rerr").textContent = errMsg(er); }
  });
});

/* ---------- Utilisateurs ---------- */
addRoute("app", /^\/app\/equipe$/, async (m, e) => {
  if (dirOnly(e)) return;
  const [eq, roles] = await Promise.all([API.team(), API.roles()]);
  const actifs = eq.filter((x) => x.est_actif), dirsActifs = eq.filter((x) => x.role === "DIRECTEUR" && x.est_actif), dernier = (x) => x.role === "DIRECTEUR" && x.est_actif && dirsActifs.length === 1;
  const lignes = eq.map((x) => `<tr><td><b>${esc(x.nom_complet)}</b>${x.id === e.profil.id ? ' <span class="pill">vous</span>' : ""}<div class="mut sm">${esc(x.email || "")}</div></td>
    <td>${esc(x.role_nom)}${x.role === "DIRECTEUR" ? "" : x.nb_exceptions ? ` <span class="pill essai" title="Droits personnalisés pour cet utilisateur">${x.nb_exceptions} exception${x.nb_exceptions > 1 ? "s" : ""}</span>` : ""}${dernier(x) ? ' <span class="pill actif" title="Dernier directeur actif : ne peut être ni désactivé ni rétrogradé">Dernier directeur · protégé</span>' : ""}</td>
    <td><span class="pill ${x.est_actif ? "actif" : "suspendu"}">${x.est_actif ? "Actif" : "Désactivé"}</span></td>
    <td class="acts"><button class="btn sm line" data-act="tm-edit" data-id="${x.id}">${ic("edit")} Gérer</button>
    ${x.role === "DIRECTEUR" ? `<button class="btn sm ghost" data-act="tm-demote" data-id="${x.id}" ${dernier(x) ? 'disabled title="Dernier directeur actif : protégé"' : ""}>Rétrograder</button>`
      : `<button class="btn sm ghost" data-act="tm-perms" data-id="${x.id}">${ic("key")} Droits</button><button class="btn sm ghost" data-act="tm-promote" data-id="${x.id}">Promouvoir directeur</button>`}</td></tr>`).join("");
  shellEcole(e, "equipe", "Utilisateurs", `<div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:16px"><div><b>${actifs.length}</b> compte(s) actif(s) <span class="mut">· nombre d'utilisateurs illimité</span></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="btn line" href="#/app/roles">${ic("shield")} Rôles et permissions</a><button class="btn" data-act="tm-add">${ic("userplus")} Ajouter un utilisateur</button></div></div>
    <div class="tw"><table class="t"><thead><tr><th>Utilisateur</th><th>Rôle</th><th>Accès</th><th></th></tr></thead><tbody>${lignes}</tbody></table></div>
    <p class="mut sm" style="margin-top:14px">Un directeur a tous les droits. Pour éviter tout blocage, le dernier directeur actif de l'école ne peut être ni désactivé, ni rétrogradé, ni supprimé : nommez d'abord un autre directeur.</p>`);
  const roleOpts = roles.map((r) => [r.id, r.nom]);
  ACT["tm-add"] = () => formModal({ title: "Ajouter un utilisateur", submit: "Créer le compte", intro: API.mode === "sim" ? "Simulation : un mot de passe temporaire est généré et affiché." : "Une invitation par e-mail est envoyée.",
    fields: [{ name: "nom_complet", label: "Nom complet", required: true }, { name: "email", label: "E-mail", type: "email", required: true }, { name: "telephone", label: "Téléphone" }, { name: "role_id", label: "Rôle", type: "select", options: roleOpts }],
    onSubmit: async (v, close) => { const r = await API.invite(v); close(); if (r.mot_de_passe_temporaire) modal({ title: "Compte créé", body: `<p>Transmettez ces identifiants (à changer à la première connexion) :</p><div class="sim"><div class="kv"><span>E-mail</span><b>${esc(v.email)}</b></div><div class="kv"><span>Mot de passe temporaire</span><b>${esc(r.mot_de_passe_temporaire)}</b></div></div>`, actions: [{ label: "Fermer" }] }); else toast("Invitation envoyée", "ok"); await route(); return false; } });
  ACT["tm-edit"] = (el) => { const x = eq.find((y) => y.id === el.dataset.id), dir = x.role === "DIRECTEUR", prot = dernier(x) || x.id === e.profil.id;
    formModal({ title: "Gérer " + x.nom_complet, submit: "Enregistrer", values: { role_id: x.role_id || "", actif: x.est_actif ? "1" : "0" },
      intro: dernier(x) ? "Dernier directeur actif : son accès ne peut pas être désactivé." : x.id === e.profil.id ? "Vous ne pouvez pas désactiver votre propre compte." : "",
      fields: [...(dir ? [] : [{ name: "role_id", label: "Rôle", type: "select", options: roleOpts }]), { name: "actif", label: "Accès", type: "select", options: prot ? [["1", "Actif"]] : [["1", "Actif"], ["0", "Désactivé"]] }],
      onSubmit: async (v) => { await API.updateMember(x.id, dir ? null : v.role_id, v.actif === "1"); toast("Utilisateur mis à jour", "ok"); await route(); } }); };
  ACT["tm-perms"] = (el) => go("/app/equipe/droits/" + el.dataset.id);
  ACT["tm-promote"] = (el) => { const x = eq.find((y) => y.id === el.dataset.id); confirmBox(`Promouvoir ${x.nom_complet} directeur ? Cet utilisateur aura tous les droits, y compris la gestion des rôles et des utilisateurs.`, async () => { await safe(API.promoteDirector(x.id), "Directeur nommé"); route(); }, { yes: "Promouvoir" }); };
  ACT["tm-demote"] = (el) => { const x = eq.find((y) => y.id === el.dataset.id);
    if (dernier(x)) return toast("Impossible : c'est le dernier directeur actif de l'école.", "bad");
    formModal({ title: "Rétrograder " + x.nom_complet, submit: "Rétrograder", intro: "Il perdra les droits de directeur et recevra les droits du rôle choisi.", fields: [{ name: "role_id", label: "Nouveau rôle", type: "select", options: roleOpts }],
      onSubmit: async (v) => { await API.demoteDirector(x.id, v.role_id); toast("Rôle modifié", "ok"); await route(); } }); };
});

/* ---------- Utilisateurs : exceptions de droits ---------- */
addRoute("app", /^\/app\/equipe\/droits\/([\w-]+)$/, async (m, e) => {
  if (dirOnly(e)) return;
  const [eq, roles, ex] = await Promise.all([API.team(), API.roles(), API.userPerms(m[1])]);
  const x = eq.find((y) => y.id === m[1] && y.role !== "DIRECTEUR"); if (!x) { toast("Utilisateur introuvable", "bad"); return go("/app/equipe"); }
  const r = roles.find((y) => y.id === x.role_id) || { nom: "—", perms: {} };
  PM = { state: JSON.parse(JSON.stringify(ex)), tri: true, base: r.perms };
  shellEcole(e, "equipe", "Droits de " + x.nom_complet, `<div class="card" style="margin-bottom:16px"><p style="margin:0"><b>${esc(x.nom_complet)}</b> · rôle <b>${esc(r.nom)}</b></p>
    <p class="mut sm" style="margin-bottom:0">Chaque case suit le rôle (<span class="pcell inh yes sm">✓</span> oui, <span class="pcell inh sm">·</span> non). Cliquez pour <b>accorder</b> <span class="pcell on sm">✓</span>, <b>refuser</b> <span class="pcell off sm">✕</span> ou revenir au rôle. Une exception l'emporte sur le rôle.</p></div>
    <div class="card"><div id="pmx">${matrixHTML()}</div></div><div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><button class="btn lg" data-act="up-save">Enregistrer</button><button class="btn line lg" data-act="up-reset">Rétablir les droits du rôle</button><a class="btn ghost lg" href="#/app/equipe">Retour</a></div>`);
  ACT["up-save"] = async () => { await safe(API.setUserPerms(x.id, pmClean(PM.state)), "Droits enregistrés"); go("/app/equipe"); };
  ACT["up-reset"] = () => { PM.state = {}; pmRender(); };
});

/* ---------- Paramètres de l'école : informations, régional, cycles, logo ---------- */
function reduireLogo(file) {                           // ≤ 400 px, PNG (transparence conservée)
  return new Promise((res, rej) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return rej(E("LOGO_INVALIDE", "Formats acceptés : PNG, JPEG, WebP"));
    if (file.size > 5 * 1048576) return rej(E("LOGO_TROP_LOURD", "Image trop lourde (5 Mo maximum)"));
    const fr = new FileReader(); fr.onerror = () => rej(E("LOGO_INVALIDE", "Lecture impossible"));
    fr.onload = () => { const im = new Image(); im.onerror = () => rej(E("LOGO_INVALIDE", "Image illisible"));
      im.onload = () => { const k = Math.min(1, 400 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k)); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/png")); };
      im.src = fr.result; };
    fr.readAsDataURL(file);
  });
}
addRoute("app", /^\/app\/ecole$/, async (m, e) => {
  const dir = e.profil.role === "DIRECTEUR"; if (!e.acces_modules) return go("/app/abonnement"); if (!(ST.perms.parametres && ST.perms.parametres.read)) return go("/app");
  const s = e.ecole, c = ST.cfg, dis = dir ? "" : "disabled", pays = (c.pays || []).find((p) => p.code === s.pays);
  const cyc = e.cycles.map((x) => `<div class="f"><label>${esc(CYC_LIB0[x.cycle] || x.cycle)}</label><input name="cy_${x.cycle}" maxlength="40" value="${esc(x.libelle || "")}" placeholder="${esc(CYC_LIB0[x.cycle] || x.cycle)}" ${dis}></div>`).join("");
  shellEcole(e, "ecole", "Paramètres de l'école", `${dir ? "" : `<div class="card" style="margin-bottom:16px"><span class="pill essai">Lecture seule</span> <span class="mut">Seul le directeur peut modifier ces paramètres.</span></div>`}
    ${dir ? `<div class="card" style="max-width:860px;margin-bottom:16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h3 style="margin:0 0 4px">Sécurité et sauvegardes</h3><span class="mut">Événements sensibles, bonnes pratiques, sauvegarde complète de vos données en un clic.</span></div><a class="btn line" href="#/app/securite">Ouvrir</a></div>` : ""}
    ${dir ? `<div class="card" style="max-width:860px;margin-bottom:16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h3 style="margin:0 0 4px">Nouveautés et version de l'application</h3><span class="mut">Ce qui a été ajouté ou amélioré, et la possibilité de revenir temporairement à la version précédente.</span></div><button class="btn line" data-act="nv-open">Voir les nouveautés</button></div>` : ""}
    ${dir ? `<div class="card" style="max-width:860px;margin-bottom:16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h3 style="margin:0 0 4px">Studio des documents</h3><span class="mut">Modèles de bulletins et de cartes, couleurs, polices, en-tête officiel, import de vos propres modèles.</span></div><a class="btn" href="#/app/studio">Ouvrir le Studio</a></div>` : ""}
    <div class="card" style="max-width:860px;margin-bottom:16px;display:flex;gap:14px;align-items:center;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h3 style="margin:0 0 4px">Paramètres pédagogiques et notation</h3><span class="mut">Découpage de l'année, calcul des moyennes (matière et année), appréciations, décision de fin d'année, modèles par pays.</span></div><a class="btn line" href="#/app/notation">Ouvrir</a></div>
    <form id="sf" style="max-width:860px;display:grid;gap:18px">
    <div class="card"><h3>Informations de l'établissement</h3><div class="grid2">
      ${[["nom_ecole", "Nom de l'école"], ["ville", "Ville"], ["adresse", "Adresse"], ["telephone", "Téléphone"], ["email_contact", "E-mail de contact"]].map(([k, l]) => `<div class="f"><label>${l}</label><input name="${k}" value="${esc(s[k] || "")}" ${dis}></div>`).join("")}
      <div class="f"><label>Pays</label><input value="${esc(pays ? pays.nom : s.pays)}" disabled><div class="hint">Défini à l'inscription ; contactez le support pour le modifier.</div></div></div></div>
    <div class="card"><h3>Paramètres régionaux</h3><div class="grid2">
      <div class="f"><label>Devise des montants</label><select name="devise_affichage" ${dis}>${c.devises.map((d) => `<option value="${d.code}" ${d.code === s.devise_affichage ? "selected" : ""}>${d.code} — ${esc(d.nom)} (${esc(d.symbole)})</option>`).join("")}</select><div class="hint">Utilisée pour les frais, reçus et états financiers. L'abonnement au logiciel reste facturé en FCFA.</div></div>
      <div></div>
      <div class="f"><label>Note maximale</label><input name="echelle_note_max" type="number" min="1" max="1000" step="any" value="${s.echelle_note_max}" ${dis}><div class="hint">20 (Mali, France), 10, 100…</div></div>
      <div class="f"><label>Note de passage (moyenne)</label><input name="echelle_note_passage" type="number" min="0" step="any" value="${s.echelle_note_passage}" ${dis}></div></div></div>
    <div class="card"><h3>Libellés des cycles</h3><p class="mut sm">Adaptez le nom des cycles à votre système scolaire (ex. « Primaire », « Collège »). Laissez vide pour le nom par défaut.</p><div class="grid2">${cyc}</div></div>
    <div class="card"><h3>Logo de l'école</h3><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div class="logobox">${s.logo ? `<img src="${esc(s.logo)}" alt="Logo">` : `<span class="mut sm">Aucun logo</span>`}</div>
      <div><p class="mut sm" style="margin-top:0">PNG, JPEG ou WebP. Il apparaîtra en en-tête de tous les documents imprimés de l'école.</p>
      ${dir ? `<input type="file" id="lg" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="btn line" data-act="lg-pick">${ic("download")} ${s.logo ? "Remplacer" : "Téléverser"} le logo</button> ${s.logo ? `<button type="button" class="btn ghost" data-act="lg-del">Retirer</button>` : ""}` : ""}</div></div></div>
    ${dir ? `<div class="card"><h3>Cachet et signature du Directeur <span class="mut sm">(facultatif)</span></h3><div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap"><div class="logobox">${s.cachet ? `<img src="${esc(s.cachet)}" alt="Cachet">` : `<span class="mut sm">Aucun cachet</span>`}</div>
      <div><p class="mut sm" style="margin-top:0">Image du cachet et de la signature (fond transparent de préférence). Elle s'imprime automatiquement en bas des bulletins, reçus de paiement et attestations.</p>
      <input type="file" id="ct" accept="image/png,image/jpeg,image/webp" hidden><button type="button" class="btn line" data-act="ct-pick">${ic("download")} ${s.cachet ? "Remplacer" : "Téléverser"} le cachet</button> ${s.cachet ? `<button type="button" class="btn ghost" data-act="ct-del">Retirer</button>` : ""}</div></div></div>
    <div><button class="btn lg" type="submit">Enregistrer les paramètres</button></div>` : ""}</form>`);
  if (!dir) return;
  if (ST.sfDraft) { Object.entries(ST.sfDraft).forEach(([k, v]) => { const el = $("#sf").elements[k]; if (el) el.value = v; }); ST.sfDraft = null; }
  const garder = () => { ST.sfDraft = Object.fromEntries(new FormData($("#sf")).entries()); };   // le changement de logo ne doit pas faire perdre les saisies en cours
  $("#sf").addEventListener("submit", async (ev) => {
    ev.preventDefault(); const f = ev.target; const patch = Object.fromEntries(["nom_ecole", "ville", "adresse", "telephone", "email_contact", "devise_affichage"].map((k) => [k, f[k].value.trim()]));
    patch.echelle_note_max = Number(f.echelle_note_max.value); patch.echelle_note_passage = Number(f.echelle_note_passage.value);
    try { await API.updateSchool(patch); for (const x of e.cycles) { const v = f["cy_" + x.cycle].value.trim(); if (v !== (x.libelle || "")) await API.setCycleLibelle(x.cycle, v); } toast("Paramètres enregistrés", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); }
  });
  ACT["lg-pick"] = () => $("#lg").click();
  ACT["lg-del"] = () => confirmBox("Retirer le logo de l'école ?", async () => { garder(); await safe(API.setLogo(null), "Logo retiré"); route(); }, { yes: "Retirer", danger: true });
  ACT["ct-pick"] = () => $("#ct").click();
  ACT["ct-del"] = () => confirmBox("Retirer le cachet et la signature ?", async () => { garder(); await safe(API.setCachet(null), "Cachet retiré"); route(); }, { yes: "Retirer", danger: true });
  $("#ct").addEventListener("change", async (ev) => { const fi = ev.target.files[0]; if (!fi) return; try { const d = await reduireLogo(fi); garder(); await API.setCachet(d); toast("Cachet enregistré", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } });
  $("#lg").addEventListener("change", async (ev) => { const fi = ev.target.files[0]; if (!fi) return; try { const d = await reduireLogo(fi); garder(); await API.setLogo(d); toast("Logo enregistré", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } });
});
