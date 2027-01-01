/* Service worker — GestSchool Pro (PWA)
   • Coquille de l'application (HTML, manifest, icônes) : « réseau d'abord, cache en secours » → mises à jour immédiates, démarrage hors ligne.
   • Les appels vers Supabase, FedaPay ou tout autre domaine ne sont JAMAIS mis en cache (données et paiements toujours frais).
   Incrémenter VERSION à chaque publication pour purger l'ancien cache. */
const VERSION = "gs-v22-sauvegarde";
const COQUILLE = ["./", "./gestion_scolaire_saas.html", "./manifest.webmanifest", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/apple-touch-icon.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(COQUILLE).catch(() => {})).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;             // jamais d'API / de tiers dans le cache
  e.respondWith(fetch(r).then((rep) => { if (rep.ok) { const cp = rep.clone(); caches.open(VERSION).then((c) => c.put(r, cp)); } return rep; })
    .catch(() => caches.match(r).then((m) => m || (r.mode === "navigate" ? caches.match("./gestion_scolaire_saas.html") : undefined))));
});
