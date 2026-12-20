/* ======================================================================
   Graphiques du tableau de bord (SVG natif, sans bibliothèque) — palette or / ambre, thèmes clair et sombre.
   ====================================================================== */
const CH = { or: "#c9a227", ambre: "#d9922a", bronze: "#8a5a1c", neutre: "#cfc8b0", ok: "#2e7d50", bad: "#b3392f" };
const chCompact = (n) => { n = nz(n); const a = Math.abs(n); return a >= 1e6 ? fmt(Math.round(n / 1e5) / 10) + " M" : a >= 1e3 ? fmt(Math.round(n / 100) / 10) + " k" : fmt(Math.round(n)); };
const chCss = `<style>.chv{width:100%;height:auto;display:block}.chv text{font-family:inherit;fill:var(--mut)}.chv .vl{fill:var(--k);font-weight:700}.chv .bar{transform-origin:bottom;animation:chg .7s ease both;transform-box:fill-box}.chv .hb{transform-origin:left;animation:chh .7s ease both;transform-box:fill-box}@keyframes chg{from{transform:scaleY(0)}}@keyframes chh{from{transform:scaleX(0)}}.chl{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:12.5px}.chl i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px}.chcap{margin:10px 0 0;font-size:12.5px;color:var(--mut);line-height:1.45}.chcap b{color:var(--k)}</style>`;
function chCard(titre, corps, lecture) { return `<div class="card"><h3 style="margin:0 0 10px;font-size:15px">${titre}</h3>${corps}${lecture ? `<p class="chcap">${lecture}</p>` : ""}</div>`; }
function chVide(msg) { return `<p class="mut" style="margin:18px 0;text-align:center">${esc(msg)}</p>`; }
/* Anneau : parts = [{lib, v, c}] */
function chDonut(parts, centre, sous) {
  const tot = parts.reduce((a, p) => a + Math.max(0, p.v), 0); if (!tot) return chVide("Pas encore de données.");
  const R = 54, C = 2 * Math.PI * R; let off = 0;
  const arcs = parts.filter((p) => p.v > 0).map((p) => { const l = C * p.v / tot, s = `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${p.c}" stroke-width="22" stroke-dasharray="${l - 1.5} ${C - l + 1.5}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(p.lib)} : ${esc(p.t || fmt(p.v))} (${Math.round(100 * p.v / tot)} %)</title></circle>`; off += l; return s; }).join("");
  return `<svg class="chv" viewBox="0 0 140 140" style="max-width:190px;margin:0 auto" role="img" aria-label="${esc(centre)}"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--line)" stroke-width="22"/>${arcs}<text x="70" y="68" text-anchor="middle" class="vl" style="font-size:17px">${esc(centre)}</text><text x="70" y="84" text-anchor="middle" style="font-size:9px">${esc(sous || "")}</text></svg>
    <div class="chl">${parts.map((p) => `<span><i style="background:${p.c}"></i>${esc(p.lib)} <b style="color:var(--k)">${esc(p.t || fmt(p.v))}</b> <span class="mut">(${Math.round(100 * p.v / tot)} %)</span></span>`).join("")}</div>`;
}
/* Colonnes groupées : labels = [mois], series = [{lib, c, v:[...]}] */
function chCols(labels, series) {
  const W = 340, H = 190, pl = 40, pr = 8, pt = 14, pb = 26, mx = Math.max(1, ...series.flatMap((s) => s.v)), p10 = Math.pow(10, Math.floor(Math.log10(mx))), top = [1, 2, 4, 8, 10].map((k) => k * p10).find((v) => v >= mx) || 10 * p10, iw = W - pl - pr, ih = H - pt - pb, gw = iw / labels.length, bw = Math.min(20, (gw - 8) / series.length);
  const y = (v) => pt + ih - (v / top) * ih;
  const grid = [0, 1, 2, 3, 4].map((i) => { const v = top * i / 4; return `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)" stroke-dasharray="${i ? "3 3" : ""}"/><text x="${pl - 5}" y="${y(v) + 3}" text-anchor="end" style="font-size:9px">${chCompact(v)}</text>`; }).join("");
  const bars = labels.map((lb, i) => { const x0 = pl + i * gw + (gw - bw * series.length) / 2;
    return series.map((s, j) => `<rect class="bar" x="${x0 + j * bw}" y="${y(s.v[i])}" width="${bw - 2}" height="${Math.max(0, pt + ih - y(s.v[i]))}" rx="3" fill="${s.c}" style="animation-delay:${i * 50}ms"><title>${esc(lb)} — ${esc(s.lib)} : ${chCompact(s.v[i])}</title></rect>`).join("") + `<text x="${pl + i * gw + gw / 2}" y="${H - 8}" text-anchor="middle" style="font-size:10px">${esc(lb)}</text>`; }).join("");
  return `<svg class="chv" viewBox="0 0 ${W} ${H}" role="img" aria-label="Évolution mensuelle">${grid}${bars}</svg><div class="chl">${series.map((s) => `<span><i style="background:${s.c}"></i>${esc(s.lib)}</span>`).join("")}</div>`;
}
/* Barres horizontales : items = [{lib, v, t?, c?}], max facultatif */
function chBars(items, max) {
  if (!items.length) return chVide("Pas encore de données.");
  const mx = max || Math.max(1, ...items.map((i) => i.v)), rh = 26, lw = 92, W = 340, bw = W - lw - 56;
  return `<svg class="chv" viewBox="0 0 ${W} ${items.length * rh + 4}" role="img" aria-label="Comparaison par classe">${items.map((it, i) => { const y0 = i * rh + 2, w = Math.max(2, bw * it.v / mx);
    return `<text x="0" y="${y0 + 15}" style="font-size:11px">${esc(String(it.lib).length > 14 ? String(it.lib).slice(0, 13) + "…" : it.lib)}</text><rect x="${lw}" y="${y0 + 4}" width="${bw}" height="12" rx="6" fill="var(--line)"/><rect class="hb" x="${lw}" y="${y0 + 4}" width="${w}" height="12" rx="6" fill="${it.c || CH.or}" style="animation-delay:${i * 40}ms"><title>${esc(it.lib)} : ${esc(it.t || fmt(it.v))}</title></rect><text x="${lw + bw + 6}" y="${y0 + 15}" class="vl" style="font-size:11px">${esc(it.t || fmt(it.v))}</text>`; }).join("")}</svg>`;
}
/* Assemble les graphiques du tableau de bord selon les droits */
function chartsDirection(e, A, ok) {
  const M = (v) => money(v, e), sum = (f) => A.reduce((a, R) => a + (f(R) || 0), 0), out = [];
  if (ok.eleves) {
    const f = sum((R) => R.f), m = sum((R) => R.m), tot = sum((R) => R.effectif), autre = Math.max(0, tot - f - m);
    out.push(chCard("Qui sont nos élèves ?", chDonut([{ lib: "Filles", v: f, c: CH.or }, { lib: "Garçons", v: m, c: CH.bronze }, { lib: "Non précisé", v: autre, c: CH.neutre }], String(tot), "élèves"), tot ? `<b>${Math.round(100 * f / tot)} %</b> de filles et <b>${Math.round(100 * m / tot)} %</b> de garçons.` : ""));
    const par = {}; A.forEach((R) => R.eleves.forEach((x) => { const k = x.classe || "—"; par[k] = (par[k] || 0) + 1; }));
    const L = Object.entries(par).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([lib, v]) => ({ lib, v })); out.push(chCard("Effectifs par classe", chBars(L), L.length ? `La classe la plus nombreuse est <b>${esc(L[0].lib)}</b> avec ${L[0].v} élève(s).` : ""));
  }
  if (ok.finances && ok.eleves) {
    const enc = sum((R) => R.recettes), ret = sum((R) => R.retard), reste = sum((R) => R.reste), futur = Math.max(0, reste - ret), tot = enc + reste;
    out.push(chCard("Où en sont les paiements ?", chDonut([{ lib: "Déjà encaissé", v: enc, c: CH.ok, t: M(enc) }, { lib: "En retard", v: ret, c: CH.bad, t: M(ret) }, { lib: "À venir (pas encore dû)", v: futur, c: CH.or, t: M(futur) }], tot ? Math.round(100 * enc / tot) + " %" : "—", "encaissé"), tot ? `Sur <b>${M(tot)}</b> attendus cette année, <b>${M(enc)}</b> sont déjà payés. Les retards à relancer : <b>${M(ret)}</b>.` : ""));
    const imp = {}; A.forEach((R) => R.fin.forEach((r) => { if (r.reste > 0) { const k = r.x.classe || "—"; imp[k] = (imp[k] || 0) + r.reste; } }));
    const L = Object.entries(imp).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([lib, v]) => ({ lib, v, t: chCompact(v), c: CH.ambre })); if (L.length) out.push(chCard("Restes à payer par classe", chBars(L), `C'est dans <b>${esc(L[0].lib)}</b> que le reste à payer est le plus élevé.`));
  }
  if (ok.finances) {
    const t = new Date(aujourdhui() + "T12:00:00"), mois = [], MN = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
    for (let i = 5; i >= 0; i--) { const d = new Date(t.getFullYear(), t.getMonth() - i, 1); mois.push({ k: d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0"), l: MN[d.getMonth()] }); }
    const ent = mois.map(() => 0), sor = mois.map(() => 0); A.forEach((R) => (R.treso || []).forEach((x) => { if (x.cat === "Virement" || x.cat === "Apport") return; const i = mois.findIndex((m) => String(x.date || "").startsWith(m.k)); if (i >= 0) { ent[i] += x.entree; sor[i] += x.sortie; } }));
    const okS = A.some((R) => R.okTreso), series = [{ lib: "Encaissements", c: CH.or, v: ent }, ...(okS ? [{ lib: "Dépenses", c: CH.bronze, v: sor }] : [])], tE = ent.reduce((a, b) => a + b, 0);
    out.push(chCard("Argent entré et sorti — 6 derniers mois", tE || sor.some(Boolean) ? chCols(mois.map((m) => m.l), series) : chVide("Aucun mouvement sur les 6 derniers mois."), tE ? `En 6 mois : <b>${M(tE)}</b> encaissés${okS ? ` et <b>${M(sor.reduce((a, b) => a + b, 0))}</b> dépensés` : ""}.` : ""));
  }
  if (ok.notes) {
    const par = {}; A.forEach((R) => R.moy.forEach((r) => { const k = r.x.classe || "—"; (par[k] = par[k] || { n: 0, ok: 0 }).n++; if (r.m >= (nz(e.ecole.echelle_note_passage) || 10)) par[k].ok++; }));
    const L = Object.entries(par).map(([lib, o]) => ({ lib, v: Math.round(100 * o.ok / o.n), t: Math.round(100 * o.ok / o.n) + " %", c: o.ok / o.n >= .7 ? CH.ok : o.ok / o.n >= .5 ? CH.or : CH.bad })).sort((a, b) => b.v - a.v).slice(0, 8);
    if (L.length) out.push(chCard("Réussite par classe", chBars(L, 100), `<span style="color:${CH.ok}">■</span> 70 % et plus · <span style="color:${CH.or}">■</span> 50 à 69 % · <span style="color:${CH.bad}">■</span> moins de 50 %. Part des élèves ayant la moyenne.`));
  }
  return out.length ? `${chCss}<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(290px,1fr));gap:12px;margin:12px 0;align-items:start">${out.join("")}</div>` : "";
}
