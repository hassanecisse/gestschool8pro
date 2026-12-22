/* ---------- Raccourcis clavier (ordinateur) ----------
   Un seul écouteur global ; ne modifie aucun formulaire existant. Sans effet sur téléphone / écran verrouillé. */
(() => {
  const tape = (t) => !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  const haut = () => { const l = document.querySelectorAll(".mback"); return l[l.length - 1] || null; };
  const verrou = () => (typeof estVerrouille === "function" && estVerrouille());
  const bouton = (m) => { const b = $$(".mf .btn", m); return b[b.length - 1] || null; };
  let chaine = null, g = 0;
  const AIDE = [["Échap", "Ferme la fenêtre ouverte (demande confirmation si vous avez commencé à saisir)"], ["Entrée", "Valide le formulaire ou la confirmation simple"], ["Ctrl + Entrée", "Enregistre et rouvre un formulaire vierge pour l'élément suivant (matière, période, classe… conservées) ; fonctionne aussi dans un champ texte long"], ["/", "Recherche globale (ouvre l'accueil si besoin)"], ["N", "Ajouter (sur la page en cours)"], ["I", "Importer (sur la page en cours ; sur l'accueil : importer les informations de l'école)"], ["G puis T / E / N / F", "Aller au Tableau de bord / Élèves / Notes / Frais"], ["Alt + L", "Verrouiller l'écran tout de suite"], ["?", "Afficher cette aide"]];
  function aide() { if (haut()) return; modal({ title: "Raccourcis clavier", body: `<table class="t"><tbody>${AIDE.map(([k, d]) => `<tr><td style="white-space:nowrap"><kbd style="border:1px solid var(--line,#ccc);border-radius:6px;padding:2px 8px;font-weight:700">${esc(k)}</kbd></td><td>${esc(d)}</td></tr>`).join("")}</tbody></table><p class="mut sm" style="margin-bottom:0">Les touches simples (N, I, /, G, ?) ne fonctionnent que si vous n'êtes pas en train de saisir du texte.</p>`, actions: [{ label: "Fermer" }] }); }
  const aller = (code) => { const m = MODULES.find((x) => x.code === code); if (code === "frais") { if (["frais", "finances"].some((c) => ST.perms && ST.perms[c] && ST.perms[c].read)) location.hash = "#/app/frais"; return; } if (m && ST.perms && ST.perms[code] && ST.perms[code].read) location.hash = "#" + modLink(m); };
  /* Ctrl+Entrée : enregistrer puis rouvrir un formulaire d'ajout prérempli (valeurs répétitives conservées) */
  function enchainer(m, form) {
    const h = ($(".mh h3", m) || {}).textContent || ""; if (!/^Ajouter/.test(h)) return false;
    const garder = {}; ["matiere", "periode", "classe", "categorie", "date", "type", "statut"].forEach((n) => { const el = form.elements[n]; if (el && el.type !== "checkbox" && el.value) garder[n] = el.value; });
    const add = $("[data-act=cy-add]"); if (!add) return false; const t0 = Date.now(); clearInterval(chaine);
    chaine = setInterval(() => {
      if (Date.now() - t0 > 8000) return clearInterval(chaine);
      if (document.body.contains(m)) { if ($(".f.bad", m) || (($("[data-top]", m) || {}).textContent || "").trim()) clearInterval(chaine); return; }   // refus de validation : on s'arrête
      clearInterval(chaine); setTimeout(() => { const a = $("[data-act=cy-add]"); if (!a || haut()) return; a.click();
        setTimeout(() => { const nm_ = haut(); if (!nm_) return; const f = $("form", nm_); if (!f) return; Object.entries(garder).forEach(([k, v]) => { if (f.elements[k]) f.elements[k].value = v; });
          const vide = $$("input:not([type=checkbox]),select,textarea", f).find((x) => !x.value); (vide || $("input,select,textarea", f)).focus(); }, 90); }, 120);
    }, 100);
    return true;
  }
  document.addEventListener("input", (ev) => { const m = ev.target.closest && ev.target.closest(".mback"); if (m && ev.target.type !== "file") m.dataset.dirty = "1"; }, true);
  document.addEventListener("keydown", (ev) => {
    if (ev.isComposing || ev.defaultPrevented || verrou() || !document.body) return;
    const m = haut(); let t = ev.target;
    if (ev.key === "Escape") {
      if (!m) return; ev.preventDefault(); clearInterval(chaine);
      const fermer = () => { const x = $("[data-x]", m); x && x.click(); };
      if (m.dataset.dirty && $("form", m)) { confirmBox("Vous avez commencé à saisir des informations. Fermer sans enregistrer ?", () => fermer(), { title: "Abandonner la saisie ?", yes: "Fermer sans enregistrer", danger: true }); } else fermer(); return;
    }
    if (ev.key === "Enter" && m) {
      const f = $("form", m), b = bouton(m), ok = b && !b.disabled; if (!m.contains(t)) { ev.preventDefault(); t = document.body; }   // focus resté sur la page derrière : Entrée ne doit pas la déclencher
      if (ev.ctrlKey || ev.metaKey) { if (f && ok) { ev.preventDefault(); const c = t.closest && t.closest("form") === f && enchainer(m, f); b.click(); void c; } return; }
      if (tape(t) && t.tagName === "INPUT" && !/^(checkbox|radio|file|button|submit|range)$/.test(t.type) && f && ok) { ev.preventDefault(); b.click(); return; }
      if (!f && ok && !tape(t) && t.tagName !== "BUTTON" && !$("input,select,textarea", m) && !b.classList.contains("bad")) { ev.preventDefault(); b.click(); }
      return;
    }
    if (m || tape(t)) return;
    if (ev.altKey && !ev.ctrlKey && !ev.metaKey && ev.key.toLowerCase() === "l") { if (ST.user && typeof verrouiller === "function") { ev.preventDefault(); verrouiller(); } return; }
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key, ge = g && Date.now() - g < 1500; g = 0;
    if (ge) { const c = { t: "tableau", e: "eleves", n: "notes", f: "frais" }[k.toLowerCase()]; if (c) { ev.preventDefault(); aller(c); } return; }
    if (k === "g" || k === "G") { g = Date.now(); return; }
    if (k === "/") { ev.preventDefault(); const f = (s) => { s.focus(); s.select && s.select(); }, s = $("#gs"); if (s) return f(s); if (!ST.user) return; location.hash = "#/app"; let n = 0; const iv = setInterval(() => { const x = $("#gs"); if (x) { clearInterval(iv); f(x); } else if (++n > 20) clearInterval(iv); }, 100); return; }
    if (k === "?") { ev.preventDefault(); aide(); return; }
    if (k === "n" || k === "N") { const a = $("[data-act=cy-add]"); if (a && !a.disabled) { ev.preventDefault(); a.click(); } return; }
    if (k === "i" || k === "I") { const a = $("[data-act=im-open]") || $("[data-act=ig-open]"); if (a && !a.disabled) { ev.preventDefault(); a.click(); } }
  });
  /* Astuce affichée une seule fois par navigateur, à la première ouverture d'une fenêtre */
  try { if (!localStorage.getItem("gs_tip_kbd")) new MutationObserver((l, ob) => { if (document.querySelector(".mback") && !verrou() && window.matchMedia("(pointer:fine)").matches) { try { localStorage.setItem("gs_tip_kbd", "1"); } catch (_) {} toast("Astuce : Échap ferme · Entrée valide · Ctrl+Entrée enregistre et continue · ? pour tous les raccourcis", ""); ob.disconnect(); } }).observe(document.body, { childList: true }); } catch (_) { /* facultatif */ }
})();
