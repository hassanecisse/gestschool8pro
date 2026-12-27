/* ======================================================================
   LOT 16
   A. Paiement MANUEL (Mobile Money / espèces) — en COMPLÉMENT de FedaPay, jamais à sa place.
      L'école envoie l'argent au propriétaire, déclare la référence ; le propriétaire valide (ou refuse) depuis son espace.
   B. Nouveautés : journal des mises à jour pour les directions + retour possible à la version précédente.
   ====================================================================== */

/* ---------- A. École : second mode de paiement ---------- */
async function pmZone(e) {
  const z = $("#pm-zone"); if (!z) return; let I = null; try { I = await API.paiementManuelInfos(); } catch (_) { return; }
  if (!I || !I.actif || !(I.moyens || []).length) return;
  z.innerHTML = `<div style="margin-top:16px;padding-top:14px;border-top:1px dashed var(--line);text-align:center"><div class="mut sm" style="margin-bottom:8px">Pas de carte ni de paiement en ligne ?</div><button type="button" class="btn line full" data-act="pm-ouvrir">${ic("coin")} Payer par Mobile Money ou en espèces</button></div>`;
  ACT["pm-ouvrir"] = async () => {
    const f = $("#pf"); const cys = $$("input[name=cy]:checked", f).map((i) => i.value); if (!cys.length) return toast("Choisissez d'abord au moins un cycle ci-dessus", "bad");
    const promo = (f.promo.value || "").trim().toUpperCase() || null; let cmd; try { cmd = await API.preview(cys, f.periode.value, promo); } catch (er) { return toast(errMsg(er), "bad"); }
    const ops = [...new Set(I.moyens.map((m) => m.operateur)), "Espèces remises en main propre"];
    const mo = modal({ title: "Paiement par Mobile Money ou espèces", wide: true, body: `<div class="card" style="background:var(--cardAlt,#fbf7ea);margin-bottom:12px"><div class="mut sm">Montant à envoyer</div><div style="font-size:26px;font-weight:800">${fcfa(cmd.montant)}</div><div class="mut sm">${cys.map((c) => CYC_LIB[c]).join(" + ")} · ${PER_LIB[f.periode.value]}</div></div>
      <p style="margin:0 0 8px"><b>1. Envoyez le montant à l'un de ces numéros :</b></p>${I.moyens.map((m) => `<div style="display:flex;gap:10px;align-items:center;justify-content:space-between;padding:8px 10px;border:1px solid var(--line);border-radius:10px;margin-bottom:6px"><div><b>${esc(m.operateur)}</b> — <span style="font-size:17px;font-weight:700;letter-spacing:.5px">${esc(m.numero)}</span>${m.titulaire ? `<br><span class="mut sm">au nom de ${esc(m.titulaire)}</span>` : ""}</div><button type="button" class="btn sm line" data-cp="${esc(m.numero)}">Copier</button></div>`).join("")}
      ${I.instructions ? `<p class="sm" style="white-space:pre-line">${esc(I.instructions)}</p>` : ""}
      <p style="margin:12px 0 8px"><b>2. Déclarez votre paiement ici :</b></p>
      <form id="pmf"><div class="grid2"><div class="f"><label>Moyen utilisé *</label><select name="operateur">${ops.map((o) => `<option>${esc(o)}</option>`).join("")}</select></div><div class="f"><label>Référence de la transaction *</label><input name="reference" required maxlength="60" placeholder="N° du SMS de confirmation / du reçu"></div></div>
      <div class="grid2"><div class="f"><label>Nom ou numéro de l'expéditeur</label><input name="expediteur" maxlength="80"></div><div class="f"><label>Montant envoyé</label><input name="montant" type="number" min="0" value="${esc(String(cmd.montant))}"></div></div></form>
      <p class="mut sm" style="margin-bottom:0">Votre accès est activé dès que le propriétaire de GestSchool Pro a vérifié la réception (généralement dans la journée). Une fausse déclaration entraîne le refus de la demande.</p>`,
      actions: [{ label: "Annuler" }, { label: "J'ai envoyé l'argent : envoyer ma demande", cls: "", fn: async (close, b) => {
        const g = $("#pmf", mo.el); if (g.reference.value.trim().length < 3) return toast("Indiquez la référence de la transaction", "bad"); b.disabled = true;
        try { await API.demandeManuelle({ cycles: cys, periode: f.periode.value, promo, operateur: g.operateur.value, reference: g.reference.value.trim(), expediteur: g.expediteur.value.trim(), montant: g.montant.value }); close(); toast("Demande envoyée. Elle sera validée après vérification.", "ok"); route(); } catch (er) { b.disabled = false; toast(errMsg(er), "bad"); } } }] });
    mo.el.querySelectorAll("[data-cp]").forEach((b) => b.addEventListener("click", async () => { try { await navigator.clipboard.writeText(b.dataset.cp); toast("Numéro copié", "ok"); } catch (_) { toast(b.dataset.cp, "ok"); } }));
  };
  ACT["pm-annuler"] = (el) => confirmBox("Annuler cette demande de paiement manuel ?", async () => { await API.annulerDemande(el.dataset.id); toast("Demande annulée", "ok"); route(); }, { title: "Annuler la demande", yes: "Annuler la demande", danger: true });
}
ACT["pm-annuler"] = ACT["pm-annuler"] || ((el) => confirmBox("Annuler cette demande de paiement manuel ?", async () => { await API.annulerDemande(el.dataset.id); toast("Demande annulée", "ok"); route(); }, { title: "Annuler la demande", yes: "Annuler la demande", danger: true }));

/* ---------- A. Propriétaire : configuration + validation ---------- */
const pmAut = (s) => (Array.isArray(s) ? s[0] : s) || {};
addRoute("admin", /^\/admin\/paiements-manuels$/, async (m, e) => {
  const own = isOwner(e); await loadT(); const L = await API.adm_demandes(), st = pmAut(T.settings), att = L.filter((a) => a.statut === "EN_ATTENTE");
  const moy = (st.pm_moyens || []).map((x) => [x.operateur, x.numero, x.titulaire || ""].join(" | ")).join("\n");
  shellAdmin(e, "pmanuel", "Paiements manuels (Mobile Money / espèces)", `
    <div class="card" style="margin-bottom:16px"><h3 style="margin-top:0">Mes numéros de réception</h3><p class="mut sm">Ce mode s'ajoute au paiement en ligne FedaPay, qui reste inchangé. Une fois activé, un bouton « Payer par Mobile Money ou en espèces » apparaît sur la page d'abonnement des écoles.</p>
      <form id="pmc"><label class="chk"><input type="checkbox" name="actif" ${st.pm_actif ? "checked" : ""} ${own ? "" : "disabled"}> Activer le paiement manuel</label>
      <div class="f"><label>Numéros de réception (un par ligne : Opérateur | Numéro | Nom du titulaire)</label><textarea name="moyens" rows="4" ${own ? "" : "disabled"} placeholder="Orange Money | 76 69 19 10 | Nom Prénom\nMoov Money | 97 34 12 10 | Nom Prénom">${esc(moy)}</textarea></div>
      <div class="f"><label>Instructions affichées aux écoles</label><textarea name="instr" rows="3" maxlength="1500" ${own ? "" : "disabled"} placeholder="Ex. : Envoyez le montant exact puis recopiez la référence du SMS de confirmation.">${esc(st.pm_instructions || "")}</textarea></div>
      ${own ? `<button class="btn" type="submit">Enregistrer</button>` : `<p class="mut sm">Seul le propriétaire peut modifier ces réglages.</p>`}</form></div>
    <div class="card"><h3 style="margin-top:0">Demandes ${att.length ? `<span class="pill essai">${att.length} à valider</span>` : ""}</h3><div class="tw"><table class="t"><thead><tr><th>Date</th><th>École</th><th>Cycles / durée</th><th class="r">Montant</th><th>Référence</th><th>Détails</th><th>Statut</th><th></th></tr></thead><tbody>${L.map((a) => `<tr><td class="nw">${dt(a.created_at)}</td><td>${esc(a.tenant_nom)}</td><td>${(a.cycles || []).map((x) => CYC_LIB[x] || x).join(" + ")}<br><span class="mut sm">${PER_LIB[a.periode] || a.periode}</span></td><td class="r nw">${fcfa(a.montant)}</td><td><b>${esc(a.reference_externe || "")}</b></td><td class="sm">${esc(a.note || "")}</td><td><span class="pill ${a.statut}">${a.statut.replace("_", " ")}</span></td>
      <td class="acts">${a.statut === "EN_ATTENTE" && own ? `<button class="btn sm" data-act="pm-ok" data-id="${a.id}">Valider</button><button class="btn sm line" data-act="pm-ko" data-id="${a.id}">Refuser</button>` : ""}</td></tr>`).join("") || '<tr><td colspan="8" class="empty">Aucune demande</td></tr>'}</tbody></table></div></div>`);
  const fm = $("#pmc"); if (fm) fm.addEventListener("submit", async (ev) => { ev.preventDefault(); if (!own) return;
    const moyens = fm.moyens.value.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [operateur, numero, titulaire] = l.split("|").map((x) => (x || "").trim()); return { operateur, numero, titulaire }; });
    try { await API.adm_pmConfig(fm.actif.checked, moyens, fm.instr.value); toast("Réglages enregistrés", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } });
  ACT["pm-ok"] = (el) => { const a = L.find((x) => x.id === el.dataset.id); confirmBox(`Confirmer que vous avez bien reçu <b>${fcfa(a.montant)}</b> (réf. ${esc(a.reference_externe || "")}) de « ${esc(a.tenant_nom)} » ? L'abonnement sera activé immédiatement.`, async () => { await API.adm_validerDemande(a.id); toast("Paiement validé : abonnement activé", "ok"); route(); }, { title: "Valider le paiement", yes: "Oui, valider" }); };
  ACT["pm-ko"] = (el) => formModal({ title: "Refuser la demande", submit: "Refuser", fields: [{ name: "motif", label: "Motif (visible par l'école)", placeholder: "Paiement non retrouvé" }], onSubmit: async (v) => { await API.adm_refuserDemande(el.dataset.id, v.motif); toast("Demande refusée", "ok"); route(); } });
});

/* ---------- B. Propriétaire : publier une nouveauté ---------- */
addRoute("admin", /^\/admin\/nouveautes$/, async (m, e) => {
  const own = isOwner(e), L = await API.adm_nouveautes();
  shellAdmin(e, "nouv", "Nouveautés envoyées aux écoles", `
    ${own ? `<div class="card" style="margin-bottom:16px"><h3 style="margin-top:0">Publier une nouveauté</h3><form id="nvf"><div class="grid2"><div class="f"><label>Version *</label><input name="version" required maxlength="30" placeholder="2027.01"></div><div class="f"><label>Titre *</label><input name="titre" required maxlength="140"></div></div>
      <div class="f"><label>Résumé</label><textarea name="resume" rows="2" maxlength="600"></textarea></div><div class="f"><label>Points (un par ligne)</label><textarea name="points" rows="5"></textarea></div><label class="chk"><input type="checkbox" name="important" checked> Afficher automatiquement à la direction à sa prochaine connexion</label><br><button class="btn" type="submit" style="margin-top:8px">Publier</button></form></div>` : ""}
    <div class="card"><h3 style="margin-top:0">Historique</h3>${L.map((n) => `<div style="padding:10px 0;border-bottom:1px solid var(--line)"><b>${esc(n.version)}</b> — ${esc(n.titre)} ${n.actif ? "" : '<span class="pill suspendu">retirée</span>'}<br><span class="mut sm">${dt(n.publie_le)} · ${(n.points || []).length} point(s)</span> ${own && n.actif ? `<button class="btn sm line" data-act="nv-ret" data-id="${n.id}" style="float:right">Retirer</button>` : ""}</div>`).join("") || '<p class="mut">Aucune.</p>'}</div>`);
  const f = $("#nvf"); if (f) f.addEventListener("submit", async (ev) => { ev.preventDefault(); try { await API.adm_publierNouveaute({ version: f.version.value, titre: f.titre.value, resume: f.resume.value, points: f.points.value.split("\n").map((x) => x.trim()).filter(Boolean), important: f.important.checked }); toast("Nouveauté publiée", "ok"); route(); } catch (er) { toast(errMsg(er), "bad"); } });
  ACT["nv-ret"] = (el) => confirmBox("Retirer cette nouveauté de la liste des écoles ?", async () => { await API.adm_retirerNouveaute(+el.dataset.id); route(); }, { title: "Retirer", yes: "Retirer", danger: true });
});

/* ---------- B. École : nouveautés + choix de version ---------- */
const GS_VER = () => { try { return localStorage.getItem("gs_version") === "precedente" ? "precedente" : "nouvelle"; } catch (_) { return "nouvelle"; } };
async function nouveautesModal(auto) {
  let L = []; try { L = await API.nouveautes(); } catch (_) { return; } if (!L.length) { if (!auto) toast("Aucune nouveauté pour le moment", "ok"); return; }
  const mo = modal({ title: "Nouveautés de GestSchool Pro", wide: true, body: `${L.map((n, i) => `<div style="margin-bottom:14px;${i ? "opacity:.85" : ""}"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:16px">${esc(n.titre)}</b>${n.lu ? "" : '<span class="pill actif">nouveau</span>'}</div><div class="mut sm">Version ${esc(n.version)} · ${dt(n.publie_le)}</div>${n.resume ? `<p class="sm" style="margin:6px 0">${esc(n.resume)}</p>` : ""}<ul class="sm" style="margin:6px 0 0 18px;padding:0">${(n.points || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul></div>`).join("")}
    <div class="card" style="background:var(--cardAlt,#fbf7ea);margin-top:8px"><b>Version utilisée : ${GS_VER() === "precedente" ? "précédente" : "actuelle (recommandée)"}</b><p class="sm" style="margin:6px 0 0">${GS_VER() === "precedente" ? "Vous utilisez l'ancienne version de l'interface. Vos données sont les mêmes dans les deux versions." : "Un problème avec la nouvelle version ? Vous pouvez revenir temporairement à l'ancienne interface : vos données restent identiques. Le portail des parents et la présence aux examens utilisent toujours la version actuelle."}</p></div>`,
    actions: [{ label: "J'ai compris", cls: "", fn: async (close) => { try { await API.nouveautesLues(); } catch (_) { /* sans gravité */ } close(); } }, ...(GS_VER() === "precedente" ? [{ label: "Passer à la version actuelle", fn: () => versionChoisir("nouvelle") }] : [{ label: "Revenir à la version précédente", fn: () => versionChoisir("precedente") }])] });
  return mo;
}
async function versionChoisir(v) {
  if (v === "precedente") { let ok = false; try { const r = await fetch("/v-precedente/index.html", { method: "HEAD", cache: "no-store" }); ok = r.ok; } catch (_) { ok = false; } if (!ok) return toast("La version précédente n'est pas disponible sur ce déploiement.", "bad"); }
  try { localStorage.setItem("gs_version", v); } catch (_) { /* navigation privée */ }
  location.href = (v === "precedente" ? "/v-precedente/" : "/") + location.hash;
}
ACT["nv-open"] = () => nouveautesModal(false);
{ let vu = false; const sh = shellEcole; shellEcole = function (e, id, title, html) { sh(e, id, title, html); if (!vu && e.profil && e.profil.role === "DIRECTEUR" && e.acces_modules && !e.super_admin) { vu = true; setTimeout(async () => { try { const L = await API.nouveautes(); if (L.some((n) => !n.lu && n.important) && !document.querySelector(".mback")) nouveautesModal(true); else vu = false; } catch (_) { /* silencieux */ } }, 1500); } }; }
/* Redirection vers la version précédente si l'utilisateur l'a choisie (uniquement si elle existe réellement) */
try { if (GS_VER() === "precedente" && /^\/(index\.html)?$/.test(location.pathname) && !/#\/(portail|surveillance|preinscription|inscription)/.test(location.hash) && !/[?&]nouvelle=1/.test(location.search)) {
  fetch("/v-precedente/index.html", { method: "HEAD", cache: "no-store" }).then((r) => { if (r.ok) location.replace("/v-precedente/" + location.hash); else localStorage.setItem("gs_version", "nouvelle"); }).catch(() => {}); } } catch (_) { /* ignore */ }
