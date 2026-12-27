// Construit le dossier « dist » déployé par Vercel : copie l'application et génère config.js depuis les variables d'environnement.
// Variables Vercel : SUPABASE_URL, SUPABASE_ANON_KEY (clé publique « anon » — jamais la clé service_role).
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
rmSync("dist", { recursive: true, force: true }); mkdirSync("dist", { recursive: true });
cpSync("frontend/gestion_scolaire_saas.html", "dist/index.html");
cpSync("frontend/manifest.webmanifest", "dist/manifest.webmanifest");
cpSync("frontend/icons", "dist/icons", { recursive: true });
cpSync("frontend/vendor", "dist/vendor", { recursive: true });   // Lot 13 : supabase-js et lecteur QR hébergés chez nous
writeFileSync("dist/sw.js", readFileSync("frontend/sw.js", "utf8").replaceAll("gestion_scolaire_saas.html", "index.html"));
// Lot 16 : version précédente de l'interface, proposée aux directions via « Nouveautés » (/v-precedente/). Mêmes données, même base.
if (existsSync("frontend/precedente/index.html")) {
  const bandeau = `<script>(function(){try{var d=document.createElement("div");d.style.cssText="position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:99999;background:#1f1b12;color:#fff;font:13px system-ui;padding:8px 14px;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.35)";d.innerHTML='Version précédente · <a href="/" id="gsNv" style="color:#f5b301;font-weight:700">Passer à la version actuelle</a>';document.addEventListener("DOMContentLoaded",function(){document.body.appendChild(d);document.getElementById("gsNv").onclick=function(){try{localStorage.setItem("gs_version","nouvelle")}catch(e){}}})}catch(e){}})();</script>`;
  const ancien = readFileSync("frontend/precedente/index.html", "utf8").replace('src="config.js"', 'src="/config.js"').replace("</head>", bandeau + "</head>");
  mkdirSync("dist/v-precedente", { recursive: true }); writeFileSync("dist/v-precedente/index.html", ancien);
}
const url = (process.env.SUPABASE_URL || "").trim(), key = (process.env.SUPABASE_ANON_KEY || "").trim();
const siteUrl = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
if (siteUrl && !/^https?:\/\//i.test(siteUrl)) { console.error("✗ SITE_URL doit commencer par https://"); process.exit(1); }
if (!url || !key) console.warn("⚠ SUPABASE_URL / SUPABASE_ANON_KEY absentes : l'application démarrera en MODE SIMULATION (aucune donnée réelle).");
if (key.includes("service_role")) { console.error("✗ Ne mettez JAMAIS la clé service_role dans le navigateur."); process.exit(1); }
writeFileSync("dist/config.js", `window.GS_CONFIG=${JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key, SITE_URL: siteUrl })};\n`);
console.log("dist/ prêt —", url ? "mode Supabase" : "mode simulation");
