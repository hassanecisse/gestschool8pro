/* ======================================================================
   LOT 9 — Dernier lot : rapports de direction, statistiques de présence, relances en lot,
   e-mails aux familles, informations de paiement du portail.
   ====================================================================== */
/* ---- E-mail du parent dans le dossier élève (facultatif) ---- */
{ const f0 = COLL.eleves.f; COLL.eleves.f = (cy, c) => { const L = f0(cy, c); return L.some((x) => x.name === "email") ? L : [...L, { name: "email", label: "E-mail du parent (facultatif)", type: "email" }]; }; }

/* ---- Portail : informations de paiement de l'école + e-mail automatique à la famille ---- */
Object.assign(COLL.portail, {
  filtre: (x) => !x.kind,
  toolbar: () => `<button class="btn line" data-act="po-lien">${ic("mail")} Lien du portail parents</button><button class="btn line" data-act="po-comptes">${ic("lock")} Mots de passe parents</button><button class="btn line" data-act="po-paie">${ic("coin")} Informations de paiement</button>${ST.etat && ST.etat.profil && ST.etat.profil.role === "DIRECTEUR" ? `<button class="btn line" data-act="po-fp">${ic("lock")} Paiement en ligne (FedaPay)</button>` : ""}`,
  apres: async (avant, next, e) => {
    const old = new Map(avant.map((x) => [x.id, x.reponse || ""])), msgs = next.filter((x) => !x.kind && x.reponse && x.reponse !== old.get(x.id) && x.email)
      .map((x) => ({ to: x.email, sujet: "Réponse à votre demande : " + (x.type || ""), corps: `Bonjour,\n\nVotre demande concernant ${x.eleve} (« ${String(x.message || "").slice(0, 120)} ») a reçu une réponse :\n\n${x.reponse}\n\nVous pouvez aussi la consulter sur le portail Parents / Élèves de l'école.` }));
    if (msgs.length) { const r = await API.notifierFamille("portail", msgs); toast(r && r.envoyes ? "Famille prévenue par e-mail" : "Réponse enregistrée (aucun e-mail envoyé)", "ok"); }
  },
  aide: "Les familles écrivent depuis le portail. Répondez en modifiant la ligne : la réponse s'affiche sur leur portail et, si elles ont donné leur e-mail, elles sont prévenues automatiquement.",
});
ACT["po-paie"] = async () => { const C = CURC, it = C.items.find((x) => x.kind === "config");
  formModal({ title: "Informations de paiement (affichées aux familles)", values: { infos: (it && it.infos_paiement) || "" }, fields: [{ name: "infos", label: "Comment payer ?", type: "textarea", placeholder: "Orange Money : 70 00 00 00 (nom du compte)\nMoov Money : …\nBanque : IBAN …\nCaisse de l'école : lundi–vendredi 8h–16h", required: true }],
    onSubmit: async (v) => { await C.persist(it ? C.items.map((x) => (x.id === it.id ? { ...x, infos_paiement: v.infos } : x)) : [...C.items, { id: uid(), kind: "config", infos_paiement: v.infos }]); } }); };

/* ---- Relances d'impayés en lot (WhatsApp, e-mail, copie) ---- */
const RL = { tpl: "Bonjour {parent}, sauf erreur de notre part, il reste {montant} à régler pour la scolarité de {prenom} ({classe}). Merci de régulariser dès que possible. — {ecole}" };
ACT["fr-lot"] = async () => {
  const e = ST.etat, cy = CY_SEL, today = aujourdhui(); let D, fin;
  try { D = await chargerCtx(cy, ["eleves", "remises"]); fin = (await API.dataGet(cy, "finances")).payload.filter((x) => !x._del); } catch (er) { return toast(errMsg(er), "bad"); }
  const L = D.eleves.filter((x) => !x.archive).map((x) => ({ x, s: sitEleve(x, fin, D.remises, today) })).filter((r) => r.s.configure && r.s.retard > 0).sort((a, b) => b.s.retard - a.s.retard);
  if (!L.length) return toast("Aucune famille en retard de paiement.", "ok");
  const msg = (r) => RL.tpl.replace(/\{(\w+)\}/g, (_, k) => ({ parent: r.x.tuteur || "cher parent", prenom: String(r.x.nom).split(" ").slice(-1)[0], classe: r.x.classe || "", montant: money(r.s.retard, e), ecole: e.ecole.nom_ecole }[k] ?? ""));
  const wa = (r) => { const t = String(r.x.tel || "").replace(/\D/g, "").replace(/^00/, ""); return t ? `https://wa.me/${t}?text=${encodeURIComponent(msg(r))}` : ""; };
  const body = document.createElement("div"), nMail = () => L.filter((r) => r.x.email).length;
  const draw = () => { $("#rl-l", body).innerHTML = `<table class="t"><thead><tr><th>Élève</th><th>Parent</th><th class="r">Retard</th><th></th></tr></thead><tbody>${L.map((r) => `<tr><td>${esc(r.x.nom)}<br><small class="mut">${esc(r.x.classe || "")}</small></td><td>${esc(r.x.tuteur || "—")}<br><small class="mut">${esc(r.x.tel || "")} ${esc(r.x.email || "")}</small></td><td class="r">${money(r.s.retard, e)}</td><td class="acts">${wa(r) ? `<a class="btn sm line" target="_blank" rel="noopener" href="${wa(r)}">WhatsApp</a>` : '<small class="mut">pas de tél.</small>'}</td></tr>`).join("")}</tbody></table>`; $("#rl-n", body).textContent = nMail(); };
  body.innerHTML = `<p class="mut sm" style="margin-top:0">${L.length} famille(s) en retard. Variables : {parent} {prenom} {classe} {montant} {ecole}</p><div class="f"><textarea id="rl-t" rows="3" style="width:100%">${esc(RL.tpl)}</textarea></div><div id="rl-l" class="tw" style="max-height:38vh;overflow:auto"></div><p class="mut sm">E-mails possibles : <b id="rl-n"></b> famille(s) avec adresse enregistrée.</p>`;
  body.addEventListener("input", (ev) => { if (ev.target.id === "rl-t") { RL.tpl = ev.target.value; draw(); } }); draw();
  modal({ title: "Relances d'impayés en lot", body, wide: true, actions: [
    { label: "Copier tous les messages", fn: async (close, b) => { try { await navigator.clipboard.writeText(L.map((r) => `${r.x.nom} (${r.x.tel || "—"}) : ${msg(r)}`).join("\n\n")); toast("Messages copiés", "ok"); } catch (_) { toast("Copie impossible sur ce navigateur", "bad"); } } },
    { label: "Envoyer les e-mails", cls: "", fn: async (close, b) => { const ms = L.filter((r) => r.x.email).map((r) => ({ to: r.x.email, sujet: "Rappel de scolarité — " + r.x.nom, corps: msg(r) })); if (!ms.length) return toast("Aucune adresse e-mail dans les dossiers élèves.", "bad"); b.disabled = true;
      try { const r = await API.notifierFamille("finances", ms); toast(`${r.envoyes} e-mail(s) envoyé(s)${r.ignores ? `, ${r.ignores} ignoré(s)` : ""}`, "ok"); close(); } catch (er) { toast(errMsg(er), "bad"); b.disabled = false; } } },
    { label: "Fermer" }] });
};

/* ---- Rapports de direction (imprimables, avec logo et cachet) ---- */
let RAP = { mode: "annee", mois: aujourdhui().slice(0, 7) };
addRoute("app", /^\/app\/rapports$/, async (m, e) => {
  if (!e.acces_modules) return go("/app/abonnement"); const P = ST.perms.rapports; if (!(P && P.read)) return go("/app");
  const DAT = await chargerTout(e), A = Object.entries(DAT).map(([cy, d]) => analyser(e, cy, d)), M = (v) => money(v, e), mx = nz(e.ecole.echelle_note_max) || 20;
  const inP = (d) => RAP.mode === "annee" || String(d || "").slice(0, 7) === RAP.mois, perLib = RAP.mode === "annee" ? "Année scolaire " + anneeScolaire() : "Mois de " + RAP.mois;
  const okF = canR("finances"), okE = canR("eleves"), okN = canR("notes"), okD = canR("depenses"), okP = canR("presences"), okH = canR("personnel");
  const sec = (t, h) => `<h3 style="margin:18px 0 6px;border-bottom:2px solid #c9a227;padding-bottom:3px">${t}</h3>${h}`, tbl = (th, rows) => `<table class="t"><thead><tr>${th.map((x, i) => `<th class="${i ? "r" : ""}">${x}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c, i) => `<td class="${i ? "r" : ""}">${c}</td>`).join("")}</tr>`).join("") || `<tr><td colspan="${th.length}">Aucune donnée.</td></tr>`}</tbody></table>`;
  let h = "";
  if (okE) { const par = {}; A.forEach((R) => R.eleves.forEach((x) => { const k = x.classe || "—"; par[k] = par[k] || { t: 0, f: 0, g: 0 }; par[k].t++; if (x.sexe === "F") par[k].f++; if (x.sexe === "M") par[k].g++; }));
    h += sec("1. Effectifs", `<p>Effectif total : <b>${A.reduce((a, R) => a + R.effectif, 0)}</b> élèves (${A.reduce((a, R) => a + R.f, 0)} filles, ${A.reduce((a, R) => a + R.m, 0)} garçons).</p>` + tbl(["Classe", "Effectif", "Filles", "Garçons"], Object.entries(par).sort().map(([c, v]) => [esc(c), v.t, v.f, v.g]))); }
  if (okF) { const rec = A.flatMap((R) => R.treso || []).filter((x) => x.cat === "Encaissements" && inP(x.date)).reduce((a, x) => a + x.entree, 0), rem = A.reduce((a, R) => a + R.fin.reduce((s, r) => s + (r.brut - Math.min(r.brut, r.net)), 0), 0);
    h += sec("2. Finances", tbl(["Indicateur", "Montant"], [["Encaissements de la période", M(rec)], ...(okD ? [["Charges de la période (dépenses + salaires)", M(A.flatMap((R) => R.treso || []).filter((x) => x.sortie && x.cat !== "Virement" && inP(x.date)).reduce((a, x) => a + x.sortie, 0))], ["Trésorerie actuelle (Caisse + Banque)", M(A.reduce((a, R) => a + (R.caisse || 0) + (R.banque || 0), 0))]] : []), ["Reste à recouvrer (année)", M(A.reduce((a, R) => a + R.reste, 0))], ["dont en retard d'échéance", M(A.reduce((a, R) => a + R.retard, 0))], ["Élèves en retard de paiement", A.reduce((a, R) => a + R.fin.filter((r) => r.retard > 0).length, 0)]]) + (okE ? `<p class="mut sm">Prévision de non-recouvrement d'ici la fin d'année : ${M(A.reduce((a, R) => a + R.prevTotal, 0))}.</p>` : "")); }
  if (okN && okE) { const mo = A.flatMap((R) => R.moy), top = mo.slice().sort((a, b) => b.m - a.m).slice(0, 3);
    h += sec("3. Résultats scolaires", tbl(["Indicateur", "Valeur"], [["Élèves avec moyenne annuelle", mo.length], ["Moyenne générale de l'école", mo.length ? fmt2(mo.reduce((a, r) => a + r.m, 0) / mo.length) + " / " + mx : "—"], ["Taux de réussite", A.some((R) => R.reussite !== null) ? Math.round(A.filter((R) => R.reussite !== null).reduce((a, R) => a + R.reussite, 0) / A.filter((R) => R.reussite !== null).length) + " %" : "—"], ["Meilleurs résultats", top.map((r) => esc(r.x.nom) + " (" + fmt2(r.m) + ")").join(", ") || "—"]])); }
  if (okP) { const abs = A.flatMap((R) => R.abs).filter((p) => inP(p.date)), parC = {}, parM = {}; const clDe = {}; A.forEach((R) => R.eleves.forEach((x) => { clDe[nm(x.nom)] = x.classe || "—"; }));
    abs.forEach((p) => { const c = clDe[nm(p.eleve)] || "—", mo = String(p.date).slice(0, 7); parC[c] = (parC[c] || 0) + 1; parM[mo] = (parM[mo] || 0) + 1; });
    h += sec("4. Assiduité", `<p>Absences enregistrées sur la période : <b>${abs.length}</b>.</p>` + tbl(["Classe", "Absences"], Object.entries(parC).sort((a, b) => b[1] - a[1]).map(([c, v]) => [esc(c), v])) + `<div style="height:8px"></div>` + tbl(["Mois", "Absences"], Object.entries(parM).sort().map(([k, v]) => [k, v]))); }
  if (okH) { const st = A.flatMap((R) => [...(DAT[R.cy].enseignants || []), ...(DAT[R.cy].personnel || []).filter((x) => !x.kind)]), paies = A.flatMap((R) => (DAT[R.cy].personnel || []).filter((x) => x.kind === "paie" && x.statut === "Payé" && inP(x.date_paiement || x.mois)));
    const netP = (p) => Math.max(0, nz(p.base) + nz(p.primes) + nz(p.heures_sup) + nz(p.vac) - nz(p.retenues) - nz(p.avance)), cg = A.flatMap((R) => DAT[R.cy].conges || []).filter((c) => c.statut === "Approuvé" && inP(c.debut));
    h += sec("5. Personnel", tbl(["Indicateur", "Valeur"], [["Effectif du personnel", st.length], ["Salaires payés sur la période", M(paies.reduce((a, p) => a + netP(p), 0))], ["Congés approuvés (jours)", cg.reduce((a, c) => a + nz(c.jours), 0)]])); }
  const sb = A.flatMap((R) => R.stocksBas); if (canR("stocks") && sb.length) h += sec("6. Stocks à réapprovisionner", tbl(["Article", "Stock", "Seuil"], sb.map((a) => [esc(a.nom), fmt(a.stock), fmt(a.seuil)])));
  ACT["rp-mode"] = (el) => { RAP[el.dataset.k] = el.value; route(); };
  ACT["rp-print"] = () => { API.journaliserImpression("rapports", "Rapport de direction — " + perLib, Object.keys(DAT)[0]).catch(() => {}); printSchool(e, "RAPPORT DE DIRECTION — " + esc(perLib), h || "<p>Aucune donnée accessible.</p>"); };
  shellEcole(e, "rapports", "Rapports de direction", `<div style="display:flex;gap:10px;flex-wrap:wrap;align-items:end;margin-bottom:12px"><div class="f" style="margin:0"><label>Période</label><select data-act="rp-mode" data-chg data-k="mode"><option value="annee" ${RAP.mode === "annee" ? "selected" : ""}>Année scolaire</option><option value="mois" ${RAP.mode === "mois" ? "selected" : ""}>Un mois</option></select></div>${RAP.mode === "mois" ? `<div class="f" style="margin:0"><label>Mois</label><input type="month" value="${RAP.mois}" data-act="rp-mode" data-chg data-k="mois"></div>` : ""}<span style="flex:1"></span>${P.print || P.read ? `<button class="btn" data-act="rp-print">${ic("print")} Imprimer le rapport</button>` : ""}</div>
    <div class="card" style="max-width:900px">${h || `<p class="mut">Aucune donnée accessible avec votre rôle.</p>`}</div><p class="mut sm" style="margin-top:12px">Le rapport ne contient que les rubriques que votre rôle est autorisé à lire. Il s'imprime avec le logo et le cachet de l'école.</p>`);
});

/* ---- Paiement en ligne des frais depuis le portail : configuration par le Directeur ---- */
ACT["po-fp"] = async () => {
  let c; try { c = await API.paiementConfig({ action: "etat" }); } catch (er) { return toast(errMsg(er), "bad"); }
  formModal({ title: "Paiement en ligne des frais (FedaPay)", submit: "Enregistrer", values: { env: c.env || "sandbox", actif: c.actif ? "1" : "0" },
    intro: `Les familles paient depuis le portail ; l'argent arrive directement sur <b>le compte FedaPay de votre école</b>. 1) Créez un compte sur fedapay.com. 2) Copiez votre clé secrète (sk_…). 3) Dans FedaPay > Webhooks, ajoutez l'adresse :<br><code style="word-break:break-all;user-select:all">${esc(c.webhook || "")}</code><br>avec les événements « transaction.approved », « declined » et « canceled ». ${c.cle_definie ? "<br><b>Une clé est déjà enregistrée</b> (laissez vide pour la conserver)." : ""}`,
    fields: [{ name: "cle", label: "Clé secrète FedaPay (jamais affichée ensuite)", type: "password", placeholder: c.cle_definie ? "•••••• (inchangée)" : "sk_sandbox_…" }, { name: "env", label: "Environnement", type: "select", options: [["sandbox", "Test (sandbox)"], ["live", "Réel (live)"]] }, { name: "actif", label: "Paiement en ligne", type: "select", options: [["1", "Activé sur le portail"], ["0", "Désactivé"]] }],
    onSubmit: async (v) => { await API.paiementConfig({ action: "enregistrer", cle: v.cle, env: v.env, actif: v.actif === "1" }); toast(v.actif === "1" ? "Paiement en ligne activé" : "Paiement en ligne désactivé", "ok"); } });
};
