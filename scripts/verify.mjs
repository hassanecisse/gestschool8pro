// Vérification post-déploiement : node scripts/verify.mjs https://votre-app.vercel.app https://xxxx.supabase.co ANON_KEY
const [site, sb, anon] = process.argv.slice(2);
if (!site) { console.log("Usage: node scripts/verify.mjs <url-site> [url-supabase] [anon-key]"); process.exit(1); }
let ko = 0; const t = (n, ok, d = "") => { console.log((ok ? "OK   " : "FAIL ") + n + (ok ? "" : " " + d)); if (!ok) ko++; };
const r = await fetch(site); const h = r.headers;
t("site accessible", r.ok, r.status);
for (const k of ["content-security-policy", "strict-transport-security", "x-frame-options", "x-content-type-options", "referrer-policy"]) t("en-tête " + k, !!h.get(k));
if (sb && anon) {
  const H = { apikey: anon, Authorization: "Bearer " + anon };
  for (const tb of ["tenants", "profiles", "cycle_data", "paiements", "portail_essais", "tenant_fedapay", "paiements_portail"]) {
    const x = await fetch(`${sb}/rest/v1/${tb}?select=*&limit=1`, { headers: H });
    const j = await x.json().catch(() => null);
    t(`anon ne lit pas ${tb}`, !x.ok || (Array.isArray(j) && j.length === 0), x.status);
  }
  const x = await fetch(`${sb}/rest/v1/rpc/current_tenant_id`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: "{}" });
  t("fonction interne refusée à anon", !x.ok, x.status);
  const g = await fetch(`${sb}/rest/v1/rpc/get_public_config`, { method: "POST", headers: { ...H, "Content-Type": "application/json" }, body: "{}" });
  t("config publique accessible", g.ok, g.status);
}
console.log(ko ? `\n${ko} anomalie(s)` : "\nTout est conforme."); process.exit(ko ? 1 : 0);
