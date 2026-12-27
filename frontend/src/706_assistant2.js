/* ======================================================================
   ASSISTANT — AMÉLIORATION A (moteur local, aucune API externe, droits du rôle respectés)
   • Tolère les fautes de frappe et comprend les synonymes (« écoliers », « arriérés », « argent »…)
   • Se souvient du contexte : « Et en 5e B ? » reprend la question précédente
   • Compare deux classes · répond par des graphiques · exécute des actions (« ouvre les frais »)
   • Rédige des messages (relance, convocation, annonce) prêts à copier · saisie vocale · brief du jour
   ====================================================================== */
["agenda", "devoirs", "infirmerie", "rattrapages"].forEach((k) => { if (!COLLS_AN.includes(k)) COLLS_AN.push(k); });
const AS2 = { last: null, brief: false };
const AS_VOC = ["impayes", "eleves", "effectif", "absences", "absents", "caisse", "banque", "depenses", "recettes", "reussite", "meilleurs", "classement", "risque", "stocks", "enseignants", "discipline", "tresorerie", "prevision", "combien", "moyenne", "graphique", "comparer", "compare", "message", "convocation", "relance", "ouvre", "retard", "filles", "garcons", "preinscriptions", "agenda", "anniversaires"];
const AS_SYN = [[/\b(ecoliers?|apprenants?|inscrits?|elèves?)\b/g, "eleves"], [/\b(arrieres?|arrieres|dettes?|soldes? dus?|reste a payer|restes? a payer|creances?|non payes?|mauvais payeurs?)\b/g, "impayes"], [/\b(argent|liquidites?|fonds|cash)\b/g, "caisse"],
  [/\b(top|premiers?|majors?|les meilleurs|plus forts)\b/g, "meilleurs"], [/\b(deperdition|abandon|decrochage|en difficulte)\b/g, "risque"], [/\b(profs?|instituteurs?|maitres?|professeurs?)\b/g, "enseignants"], [/\b(sanctions?|incidents?|indiscipline)\b/g, "discipline"], [/\b(manquants?|absentes?|absentéisme|absenteisme)\b/g, "absences"]];
function lev(a, b) { const m = a.length, n = b.length; if (Math.abs(m - n) > 2) return 9; const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]); for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[m][n]; }
function as2Corriger(q, protege) {
  let n = nrm(q); AS_SYN.forEach(([re, to]) => { n = n.replace(re, to); });
  n = n.split(/(\s+)/).map((t) => { if (t.length < 5 || !/^[a-z]+$/.test(t) || protege.has(t) || AS_VOC.includes(t)) return t; let best = null, bd = 9; AS_VOC.forEach((w) => { const d = lev(t, w); if (d < bd) { bd = d; best = w; } }); return best && bd <= (t.length >= 8 ? 2 : 1) ? best : t; }).join("");
  return n;
}
const as2Cop = (txt) => `<div style="margin-top:6px;padding:8px;border:1px dashed var(--line);border-radius:8px;white-space:pre-line">${esc(txt)}</div><button class="btn sm line" style="margin-top:6px" data-act="as-copy" data-t="${encodeURIComponent(txt)}">Copier le message</button>`;
ACT["as-copy"] = async (el) => { const t = decodeURIComponent(el.dataset.t); try { await navigator.clipboard.writeText(t); toast("Message copié", "ok"); } catch (_) { toast("Copie impossible : sélectionnez le texte", "bad"); } };
function as2Barres(titre, lignes, fmtV) {
  const L = lignes.filter((l) => l[1] !== null && !isNaN(l[1])), mx = Math.max(1, ...L.map((l) => l[1])), h = 22, W = 420;
  return `<div style="margin-top:4px"><b>${esc(titre)}</b><svg viewBox="0 0 ${W} ${L.length * (h + 6) + 6}" style="width:100%;max-width:520px;display:block" role="img" aria-label="${esc(titre)}">${L.map((l, i) => { const w = Math.max(2, (W - 190) * l[1] / mx); return `<text x="0" y="${i * (h + 6) + 16}" font-size="12" fill="currentColor">${esc(String(l[0]).slice(0, 22))}</text><rect x="110" y="${i * (h + 6) + 3}" width="${w}" height="${h - 4}" rx="4" fill="#b8892b"/><text x="${116 + w}" y="${i * (h + 6) + 16}" font-size="12" fill="currentColor">${esc(fmtV ? fmtV(l[1]) : String(Math.round(l[1] * 10) / 10))}</text>`; }).join("")}</svg></div>`;
}
const AS_PAGES = [[/appel|presence du jour|faire l.appel/, "/app/appel", "Faire l'appel", "presences"], [/studio|modele.*(bulletin|carte)|personnalis.*document/, "/app/studio", "Studio des documents", null], [/surveillance|presence.*examen|examen.*presence/, "/app/surveillance", "Présence aux examens", "examens"],
  [/agenda|calendrier/, "/app/agenda", "Agenda", "agenda"], [/annonce|circulaire/, "/app/annonces", "Annonces", "annonces"], [/securite|sauvegarde/, "/app/securite", "Sécurité et sauvegardes", null], [/honneur|distinction|felicitation/, "/app/distinctions", "Tableau d'honneur", "notes"],
  [/statistiques? officiel/, "/app/stats-officielles", "Statistiques officielles", "statistiques"], [/abonnement|renouvel/, "/app/abonnement", "Abonnement", null], [/tableau de bord|accueil/, "/app/tableau", "Tableau de bord", "tableau"]];
function as2Ouvrir(n) {
  const q = n.replace(/^(ouvre|ouvrir|va a|aller a|affiche|montre moi|montre|accede a|accede|emmene moi a|je veux voir)\s+(la page|le module|les|la|le|l|des|du|de la|d)?\s*/, "").trim(); if (!q) return null;
  for (const [re, to, lib, mod] of AS_PAGES) if (re.test(q)) { if (mod && !canR(mod)) return refus(mod); setTimeout(() => go(to), 500); return `Ouverture de <b>${esc(lib)}</b>…`; }
  const toks = q.split(/[^a-z0-9]+/).filter((t) => t.length >= 4).map((t) => t.replace(/s$/, "")); if (!toks.length) return null;
  const sc = MODULES.filter((m) => ST.perms[m.code] && ST.perms[m.code].read).filter((m) => m.app !== "PETITE" || /garderie|creche|jardin|petite|bebe/.test(q)).map((m) => { const L = nrm(m.lib); return { m, s: toks.filter((t) => L.includes(t)).length * 10 + (toks.some((t) => L.startsWith(t)) ? 5 : 0) - L.length / 100 }; }).filter((o) => o.s > 1).sort((a, b) => b.s - a.s)[0];
  if (!sc) return null; setTimeout(() => go(modLink(sc.m)), 500); return `Ouverture de <b>${esc(sc.m.lib)}</b>…`;
}
function as2Classes(n, A) { const toutes = [...new Set(A.flatMap((R) => R.eleves.map((x) => x.classe).filter(Boolean)))].sort((a, b) => b.length - a.length); let r = n; const out = []; toutes.forEach((c) => { const k = nrm(c); if (r.includes(k)) { out.push(c); r = r.replace(k, " "); } }); return out; }
function as2Comparer(cls, A, e) {
  const M = (v) => money(v, e), ps = nz(e.ecole.echelle_note_passage) || 10, mx = nz(e.ecole.echelle_note_max) || 20, rows = cls.map((c) => { const L = A.flatMap((R) => R.eleves.filter((x) => nm(x.classe) === nm(c)).map((x) => ({ x, R }))), ms = L.map(({ x, R }) => (R.moy.find((r) => r.x.id === x.id) || {}).m).filter((m) => m != null);
    return { c, eff: L.length, f: L.filter((o) => o.x.sexe === "F").length, moy: ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null, reus: ms.length ? Math.round(100 * ms.filter((m) => m >= ps).length / ms.length) : null,
      reste: canR("finances") ? L.reduce((a, { x, R }) => a + ((R.fin.find((r) => r.x.id === x.id) || {}).reste || 0), 0) : null, abs: canR("presences") ? L.reduce((a, { x, R }) => a + R.abs.filter((p) => nm(p.eleve) === nm(x.nom)).length, 0) : null }; });
  const ligne = (lib, f) => `<tr><td><b>${lib}</b></td>${rows.map((r) => `<td class="r">${f(r)}</td>`).join("")}</tr>`;
  return `<div class="tw"><table class="t"><thead><tr><th></th>${rows.map((r) => `<th class="r">${esc(r.c)}</th>`).join("")}</tr></thead><tbody>${ligne("Effectif", (r) => r.eff)}${ligne("Filles", (r) => r.f)}${ligne("Moyenne de classe", (r) => (r.moy === null ? "—" : fmt2(r.moy) + " / " + mx))}${ligne("Taux de réussite", (r) => (r.reus === null ? "—" : r.reus + " %"))}${canR("finances") ? ligne("Reste à recouvrer", (r) => M(r.reste)) : ""}${canR("presences") ? ligne("Absences", (r) => r.abs) : ""}</tbody></table></div>`;
}
function as2Brief(e, DAT, A) {
  const M = (v) => money(v, e), today = aujourdhui(), dem = new Date(Date.now() + 864e5).toISOString().slice(0, 10), out = [`<b>Brief du ${dt(today)}</b>`];
  const eff = A.reduce((a, R) => a + R.effectif, 0); if (canR("eleves")) out.push(`Effectif : <b>${eff}</b> élève(s).`);
  if (canR("presences")) { const abs = A.flatMap((R) => R.abs).filter((p) => p.date === today); out.push(abs.length ? `Absences aujourd'hui : <b>${abs.length}</b> (${esc([...new Set(abs.map((p) => p.eleve))].slice(0, 5).join(", "))}${abs.length > 5 ? "…" : ""}).` : "Aucune absence enregistrée aujourd'hui (appel pas encore fait ?)."); }
  if (canR("finances") && canR("eleves")) { const ret = A.reduce((a, R) => a + R.retard, 0), n = A.reduce((a, R) => a + R.fin.filter((r) => r.retard > 0).length, 0); out.push(n ? `Impayés en retard : <b>${n}</b> famille(s), <b>${M(ret)}</b>.` : "Aucun retard de paiement."); }
  if (canR("depenses")) { const t = A.reduce((a, R) => a + (R.caisse || 0) + (R.banque || 0), 0); out.push(`Trésorerie (caisse + banque) : <b>${M(t)}</b>.`); }
  const ev = A.flatMap((R) => (DAT[R.cy].agenda || []).filter((x) => x.date <= dem && (x.fin || x.date) >= today)); if (canR("agenda") && ev.length) out.push(`À l'agenda : ${ev.slice(0, 4).map((x) => `${esc(x.titre)} (${x.date === today ? "aujourd'hui" : x.date <= today ? "en cours" : "demain"})`).join(" · ")}.`);
  const md = today.slice(5), nais = A.flatMap((R) => R.eleves.filter((x) => x.naissance && x.naissance.slice(5) === md)); if (nais.length) out.push(`🎂 Anniversaire(s) : ${esc(nais.slice(0, 6).map((x) => x.nom).join(", "))}.`);
  const dv = A.flatMap((R) => (DAT[R.cy].devoirs || []).filter((x) => x.rendre === today || x.rendre === dem)).length; if (dv) out.push(`${dv} devoir(s) à rendre aujourd'hui ou demain.`);
  const rk = A.reduce((a, R) => a + R.risque.length, 0); if (rk && canR("eleves")) out.push(`${rk} élève(s) à surveiller (décrochage).`);
  const st = A.reduce((a, R) => a + R.stocksBas.length, 0); if (st) out.push(`${st} article(s) de stock au seuil minimum.`);
  return out.join("<br>");
}
function as2Brouillon(n, e, A, cand, cl) {
  const ec = e.ecole.nom_ecole || "l'école", M = (v) => money(v, e), sign = `\n\nLa Direction — ${ec}`;
  if (/relance|impaye|retard.*paiement|scolarite|rappel/.test(n)) {
    if (!canR("finances") || !canR("eleves")) return refus("finances");
    if (cand && cand.length === 1) { const { x, R } = cand[0], f = R.fin.find((r) => r.x.id === x.id); const r = f && f.configure ? f : null;
      return `Message de relance pour <b>${esc(x.nom)}</b> :` + as2Cop(`Bonjour,\n\nNous vous informons que la scolarité de ${x.nom} (${x.classe || "—"}) présente un solde restant dû de ${r ? M(r.reste) : "[montant]"}${r && r.retard ? `, dont ${M(r.retard)} échu` : ""}. Nous vous remercions de bien vouloir régulariser cette situation dans les meilleurs délais, ou de passer à l'administration pour convenir d'un échéancier.${sign}`); }
    return "Message de relance (modèle) :" + as2Cop(`Bonjour,\n\nNous vous rappelons que la scolarité de [Nom de l'élève]${cl ? " (" + cl + ")" : ""} présente un solde restant dû de [montant]. Nous vous remercions de bien vouloir régulariser cette situation dans les meilleurs délais, ou de passer à l'administration pour convenir d'un échéancier.${sign}`);
  }
  if (/convocation|reunion|rencontre/.test(n)) return "Convocation (modèle) :" + as2Cop(`Chers parents,\n\nVous êtes cordialement invités à une réunion${cl ? " des parents d'élèves de " + cl : ""} le [date] à [heure], à ${ec}.\nOrdre du jour : [points à aborder].\nVotre présence est importante.${sign}`);
  if (/vacances|conge|ferme|fermeture|rentree/.test(n)) return "Annonce (modèle) :" + as2Cop(`Chers parents et élèves,\n\nNous vous informons que ${ec} sera fermé(e) du [date] au [date] pour [motif]. La reprise des cours est fixée au [date].\nNous vous souhaitons de bonnes périodes de repos.${sign}`);
  if (/felicitation|encouragement|honneur/.test(n)) return "Félicitations (modèle) :" + as2Cop(`Chers parents,\n\nNous avons le plaisir de vous informer que votre enfant [Nom] s'est distingué(e) ce trimestre avec une moyenne de [moyenne]. Le conseil de classe lui décerne les ${/encourag/.test(n) ? "encouragements" : "félicitations"}. Bravo et merci pour votre soutien.${sign}`);
  return "Quel type de message souhaitez-vous ? Par exemple : « rédige une relance pour les impayés », « rédige une convocation pour la réunion des parents de 6e A », « rédige une annonce de vacances ».";
}
const assistantBase = assistantRepondre;
assistantRepondre = async function (q, e, DAT) {
  const A = Object.entries(DAT).map(([cy, d]) => analyser(e, cy, d)); if (!A.length) return assistantBase(q, e, DAT);
  const noms = new Set(A.flatMap((R) => R.eleves.flatMap((x) => nrm(x.nom).split(/[^a-z0-9]+/)).concat(R.eleves.flatMap((x) => nrm(x.classe || "").split(/[^a-z0-9]+/))))), n0 = nrm(q).trim();
  let n = as2Corriger(q, noms), qEff = q;
  const cls = as2Classes(n, A);
  // — suite de conversation : « et en 5e B ? », « pareil pour … »
  if (AS2.last && (/^(et|pareil|idem|meme chose|aussi|et pour|et en)\b/.test(n) || (n.split(/\s+/).length <= 4 && (cls.length === 1) && !/combien|qui|quel|quelle|moyenne|impay|absen|reussite|compar|graph|ouvre|redige/.test(n))) && !/^(ouvre|redige)/.test(n)) {
    const last = AS2.last; if (cls.length === 1) { qEff = last.cl ? last.q.replace(new RegExp(last.cl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"), cls[0]) : last.q + " en " + cls[0]; if (qEff === last.q && last.cl) qEff = last.q + " " + cls[0]; }
    else qEff = last.q + " " + q.replace(/^\s*(et|pareil|idem|aussi)\s*(pour|en)?\s*/i, ""); n = as2Corriger(qEff, noms);
  }
  const eleves = A.flatMap((R) => R.eleves.map((x) => ({ x, R }))), toks = (s) => nrm(s).split(/[^a-z0-9]+/).filter((t) => t.length >= 3), qt = new Set(toks(qEff));
  let cand = eleves.map((o) => ({ ...o, sc: toks(o.x.nom).filter((t) => qt.has(t)).length })).filter((o) => o.sc > 0); const bst = cand.length ? Math.max(...cand.map((o) => o.sc)) : 0; cand = cand.filter((o) => o.sc === bst);
  const mem = (r) => { AS2.last = { q: qEff, cl: as2Classes(nrm(qEff), A)[0] || null }; return r; };
  const cl2 = as2Classes(n, A);
  if (/\b(brief|resume du jour|quoi de neuf|point du jour|situation du jour|bilan du jour)\b/.test(n)) return as2Brief(e, DAT, A);
  if (/^(ouvre|ouvrir|va a|aller a|affiche|montre|accede|emmene|je veux voir)/.test(n)) { const r = as2Ouvrir(n); if (r) return r; }
  if (/(redige|rediger|ecris|ecrire|genere|prepare|modele de).*(message|sms|lettre|mail|convocation|relance|annonce|felicitation)|^(message|relance|convocation) /.test(n)) return as2Brouillon(n, e, A, cand.length === 1 ? cand : null, cl2[0] || null);
  if (/compar|\bvs\b|versus|difference entre|par rapport a/.test(n)) { if (!canR("eleves")) return refus("eleves"); if (cl2.length >= 2) return mem(`Comparaison : ${cl2.map(esc).join(" et ")}` + as2Comparer(cl2.slice(0, 4), A, e)); return "Pour comparer, citez au moins deux classes : « compare 6e A et 6e B »."; }
  if (/graphique|courbe|diagramme|histogramme|schema|visualis/.test(n)) {
    const M = (v) => money(v, e), cls0 = [...new Set(eleves.map((o) => o.x.classe).filter(Boolean))];
    if (/impay|reste|recouvr|retard/.test(n)) { if (!canR("finances") || !canR("eleves")) return refus("finances"); return mem(as2Barres("Reste à recouvrer par classe", cls0.map((c) => [c, eleves.filter((o) => nm(o.x.classe) === nm(c)).reduce((a, { x, R }) => a + ((R.fin.find((r) => r.x.id === x.id) || {}).reste || 0), 0)]), M)); }
    if (/moyenne|note|resultat|reussite/.test(n)) { if (!canR("notes") || !canR("eleves")) return refus("notes"); return mem(as2Barres("Moyenne par classe", cls0.map((c) => { const ms = eleves.filter((o) => nm(o.x.classe) === nm(c)).map(({ x, R }) => (R.moy.find((r) => r.x.id === x.id) || {}).m).filter((m) => m != null); return [c, ms.length ? ms.reduce((a, b) => a + b, 0) / ms.length : null]; }), (v) => fmt2(v))); }
    if (/absen/.test(n)) { if (!canR("presences")) return refus("presences"); return mem(as2Barres("Absences par classe", cls0.map((c) => [c, eleves.filter((o) => nm(o.x.classe) === nm(c)).reduce((a, { x, R }) => a + R.abs.filter((p) => nm(p.eleve) === nm(x.nom)).length, 0)]))); }
    if (/fille|garcon|sexe|parite/.test(n)) { if (!canR("eleves")) return refus("eleves"); return mem(as2Barres("Filles par classe", cls0.map((c) => [c, eleves.filter((o) => nm(o.x.classe) === nm(c) && o.x.sexe === "F").length])) + as2Barres("Garçons par classe", cls0.map((c) => [c, eleves.filter((o) => nm(o.x.classe) === nm(c) && o.x.sexe === "M").length]))); }
    if (!canR("eleves")) return refus("eleves"); return mem(as2Barres("Effectifs par classe", cls0.map((c) => [c, eleves.filter((o) => nm(o.x.classe) === nm(c)).length])));
  }
  if (/\b(anniversaire|ne le|naissance)\b/.test(n) && canR("eleves")) { const md = aujourdhui().slice(5), mois = aujourdhui().slice(5, 7), L = eleves.filter((o) => o.x.naissance && o.x.naissance.slice(5, 7) === mois).sort((a, b) => a.x.naissance.slice(8).localeCompare(b.x.naissance.slice(8))); return mem(L.length ? `<b>${L.length}</b> anniversaire(s) ce mois-ci :${lstEleves(L, (o) => `${esc(o.x.nom)} (${esc(o.x.classe || "")}) — ${o.x.naissance.slice(8, 10)}/${o.x.naissance.slice(5, 7)}${o.x.naissance.slice(5) === md ? " 🎂 aujourd'hui" : ""}`, 10)}` : "Aucun anniversaire ce mois-ci."); }
  if (/\b(agenda|evenement|calendrier|programme)\b/.test(n) && canR("agenda")) { const t = aujourdhui(), L = A.flatMap((R) => (DAT[R.cy].agenda || []).filter((x) => (x.fin || x.date) >= t)).sort((a, b) => a.date.localeCompare(b.date)); return mem(L.length ? `Prochains événements :${lstEleves(L, (x) => `${dt(x.date)} — ${esc(x.titre)}`, 6)}` : "Aucun événement à venir dans l'agenda."); }
  // — texte corrigé (fautes de frappe, synonymes) puis moteur d'origine ; on garde les noms propres tels que saisis
  const corrige = n === nrm(qEff) ? qEff : n;
  const r = await assistantBase(cand.length ? qEff : corrige, e, DAT);
  if (!/^Je n'ai pas compris/.test(r)) return mem(r);
  return r + ` Vous pouvez aussi demander : « brief du jour », « compare 6e A et 6e B », « graphique des effectifs », « rédige une relance », « ouvre les frais », ou dicter votre question au micro.`;
};

/* ---------- Tableau de bord : micro, brief du jour ---------- */
{ const sh = shellEcole; shellEcole = function (e, id, title, html) { sh(e, id, title, html);
  if (id !== "tableau") return;
  const f = document.getElementById("asf"); if (!f || f.querySelector("[data-micro]")) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (SR) { const b = document.createElement("button"); b.type = "button"; b.className = "btn line"; b.dataset.micro = "1"; b.title = "Dicter la question"; b.setAttribute("aria-label", "Dicter la question"); b.innerHTML = "🎤";
    b.onclick = () => { try { const r = new SR(); r.lang = "fr-FR"; r.interimResults = false; r.maxAlternatives = 1; b.disabled = true; b.textContent = "…"; r.onresult = (ev) => { const t = ev.results[0][0].transcript; document.getElementById("asq").value = t; ACT["as-ask"](null); }; r.onerror = () => toast("Micro indisponible ou non autorisé", "bad"); r.onend = () => { b.disabled = false; b.innerHTML = "🎤"; }; r.start(); } catch (_) { toast("Saisie vocale non disponible sur ce navigateur", "bad"); b.disabled = false; b.innerHTML = "🎤"; } };
    f.insertBefore(b, f.lastElementChild); }
  const sg = f.previousElementSibling; if (sg && !sg.querySelector("[data-q='Brief du jour']")) sg.insertAdjacentHTML("afterbegin", `<button class="btn sm" data-act="as-ask" data-q="Brief du jour">☀ Brief du jour</button><button class="btn sm line" data-act="as-ask" data-q="Graphique des effectifs par classe">📊 Graphique</button>`);
  if (!AS2.brief && typeof AST !== "undefined" && !AST.log.length && canR("tableau")) { AS2.brief = true; setTimeout(() => { try { if (document.getElementById("asq")) ACT["as-ask"]({ dataset: { q: "Brief du jour" } }); } catch (_) { /* silencieux */ } }, 400); }
}; }
