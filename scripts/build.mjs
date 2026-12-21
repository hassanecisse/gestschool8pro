// Construit le dossier « dist » déployé par Vercel : copie l'application et génère config.js depuis les variables d'environnement.
// Variables Vercel : SUPABASE_URL, SUPABASE_ANON_KEY (clé publique « anon » — jamais la clé service_role).
import { cpSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
rmSync("dist", { recursive: true, force: true }); mkdirSync("dist", { recursive: true });
cpSync("frontend/gestion_scolaire_saas.html", "dist/index.html");
cpSync("frontend/manifest.webmanifest", "dist/manifest.webmanifest");
cpSync("frontend/icons", "dist/icons", { recursive: true });
writeFileSync("dist/sw.js", readFileSync("frontend/sw.js", "utf8").replaceAll("gestion_scolaire_saas.html", "index.html"));
const url = (process.env.SUPABASE_URL || "").trim(), key = (process.env.SUPABASE_ANON_KEY || "").trim();
const siteUrl = (process.env.SITE_URL || "").trim().replace(/\/+$/, "");
if (siteUrl && !/^https?:\/\//i.test(siteUrl)) { console.error("✗ SITE_URL doit commencer par https://"); process.exit(1); }
if (!url || !key) console.warn("⚠ SUPABASE_URL / SUPABASE_ANON_KEY absentes : l'application démarrera en MODE SIMULATION (aucune donnée réelle).");
if (key.includes("service_role")) { console.error("✗ Ne mettez JAMAIS la clé service_role dans le navigateur."); process.exit(1); }
writeFileSync("dist/config.js", `window.GS_CONFIG=${JSON.stringify({ SUPABASE_URL: url, SUPABASE_ANON_KEY: key, SITE_URL: siteUrl })};\n`);
console.log("dist/ prêt —", url ? "mode Supabase" : "mode simulation");
