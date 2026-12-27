// _shared/cors.ts
function normaliser(v) {
  const t = v.trim();
  try {
    return new URL(t).origin;
  } catch {
    return t.replace(/\/+$/, "");
  }
}
function origineAutorisee(origin) {
  const liste = (Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("APP_URL") ?? "").split(",").map(normaliser).filter(Boolean);
  if (origin && liste.includes(normaliser(origin))) return origin;
  return liste[0] ?? "null";
}
function corsHeaders(req) {
  return {
    "Access-Control-Allow-Origin": origineAutorisee(req.headers.get("origin")),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin"
  };
}
function json(req, corps, status = 200) {
  return new Response(JSON.stringify(corps), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json; charset=utf-8" }
  });
}
function erreur(req, status, code, message) {
  return json(req, { error: { code, message } }, status);
}
async function lireJson(req) {
  try {
    const txt = await req.text();
    if (txt.length > 5e4) return null;
    return JSON.parse(txt);
  } catch {
    return null;
  }
}
function ipClient(req) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "inconnue";
}

// _shared/clients.ts
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
var URL_SB = Deno.env.get("SUPABASE_URL");
var CLE_ANON = Deno.env.get("SUPABASE_ANON_KEY");
var CLE_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
var admin = () => createClient(URL_SB, CLE_SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

// _shared/chiffrement.ts
var enc = new TextEncoder();
var unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
async function cle() {
  const s = Deno.env.get("PAY_KEY_SECRET");
  if (!s || s.length < 32) throw new Error("PAY_KEY_SECRET manquant ou trop court (32 caract\xE8res minimum)");
  return crypto.subtle.importKey("raw", await crypto.subtle.digest("SHA-256", enc.encode(s)), "AES-GCM", false, ["encrypt", "decrypt"]);
}
async function dechiffrer(v) {
  const [iv, ct] = v.split(".");
  return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(iv) }, await cle(), unb64(ct)));
}

// _shared/fedapay.ts
var BASE = (cfg) => (cfg ? cfg.env : Deno.env.get("FEDAPAY_ENV") ?? "sandbox") === "live" ? "https://api.fedapay.com/v1" : "https://sandbox-api.fedapay.com/v1";
async function appel(chemin, methode, corps, cfg) {
  const cle2 = cfg ? cfg.cle : Deno.env.get("FEDAPAY_SECRET_KEY");
  if (!cle2) throw new Error("FEDAPAY_SECRET_KEY manquante");
  const r = await fetch(BASE(cfg) + chemin, {
    method: methode,
    headers: { Authorization: `Bearer ${cle2}`, "Content-Type": "application/json" },
    body: corps ? JSON.stringify(corps) : void 0
  });
  const txt = await r.text();
  let data = null;
  try {
    data = txt ? JSON.parse(txt) : null;
  } catch {
  }
  if (!r.ok) throw new Error(`FedaPay ${r.status} sur ${chemin} : ${txt.slice(0, 300)}`);
  return data;
}
var extraire = (d) => d?.["v1/transaction"] ?? d?.transaction ?? d;
async function creerTransaction(p, cfg) {
  const customer = {
    firstname: p.client.prenom,
    lastname: p.client.nom,
    email: p.client.email
  };
  if (p.client.telephoneLocal && p.client.pays) {
    customer.phone_number = { number: p.client.telephoneLocal, country: p.client.pays };
  }
  const t = extraire(await appel("/transactions", "POST", {
    description: p.description,
    amount: Math.round(p.montant),
    currency: { iso: p.devise },
    callback_url: p.callbackUrl,
    merchant_reference: p.reference,
    custom_metadata: p.metadata,
    customer
  }, cfg));
  if (!t?.id) throw new Error("R\xE9ponse FedaPay sans identifiant de transaction");
  const tok = await appel(`/transactions/${t.id}/token`, "POST", void 0, cfg);
  const url = tok?.url ?? (tok?.token ? `https://process.fedapay.com/${tok.token}` : null);
  if (!url) throw new Error("R\xE9ponse FedaPay sans URL de paiement");
  return { id: String(t.id), url };
}

// portal-pay/index.ts
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return erreur(req, 405, "METHODE_NON_AUTORISEE", "POST uniquement");
  const b = await lireJson(req);
  const tid = String(b?.tenant ?? ""), mat = String(b?.matricule ?? "").slice(0, 60), tel = String(b?.tel ?? "").slice(0, 80), montant = Math.round(Number(b?.montant));
  if (!/^[0-9a-f-]{36}$/i.test(tid) || !mat || !tel || !Number.isFinite(montant)) return erreur(req, 400, "REQUETE_INVALIDE", "Donn\xE9es invalides");
  const db = admin();
  const { data: ok } = await db.rpc("rate_limit_hit", { p_cle: `portal-pay:${ipClient(req)}`, p_max: 20, p_fenetre: "1 hour" });
  if (!ok) return erreur(req, 429, "TROP_DE_REQUETES", "Trop de tentatives, r\xE9essayez plus tard");
  const { data: r, error } = await db.rpc("portail_preparer_paiement", { p_tenant: tid, p_matricule: mat, p_tel: tel, p_montant: montant });
  if (error) return erreur(req, 429, "TROP_ESSAIS", "Trop de tentatives. R\xE9essayez plus tard.");
  if (r?.erreur) return erreur(req, 400, r.erreur, r.erreur === "IDENTIFIANTS_INVALIDES" ? "Matricule ou t\xE9l\xE9phone incorrect" : r.erreur === "MONTANT_INVALIDE" ? "Montant invalide" : "Paiement en ligne indisponible pour cette \xE9cole");
  const { data: cfgRow } = await db.from("tenant_fedapay").select("cle_chiffree, env").eq("tenant_id", tid).maybeSingle();
  if (!cfgRow) return erreur(req, 400, "PAIEMENT_EN_LIGNE_INACTIF", "Paiement en ligne indisponible");
  try {
    const cle2 = await dechiffrer(cfgRow.cle_chiffree);
    const app = (Deno.env.get("APP_URL") ?? "").replace(/\/$/, "");
    const { data: t } = await db.from("tenants").select("nom_ecole, email_contact").eq("id", tid).maybeSingle();
    const [prenom, ...reste] = String(r.eleve).split(" ");
    const tx = await creerTransaction({
      montant: r.montant,
      devise: r.devise,
      description: `Frais scolaires \u2014 ${r.eleve} \u2014 ${t?.nom_ecole ?? ""}`.slice(0, 200),
      callbackUrl: `${app}/#/portail/${tid}?paiement=retour`,
      reference: r.id,
      client: { prenom: prenom || "Parent", nom: reste.join(" ") || "Famille", email: t?.email_contact || "noreply@example.com" },
      metadata: { type: "portail", tenant: tid, paiement: r.id }
    }, { cle: cle2, env: cfgRow.env });
    await db.from("paiements_portail").update({ fedapay_id: tx.id }).eq("id", r.id);
    return json(req, { url: tx.url, id: r.id });
  } catch (e) {
    console.error("portal-pay", e);
    await db.from("paiements_portail").update({ statut: "ECHEC" }).eq("id", r.id);
    return erreur(req, 502, "PASSERELLE_INDISPONIBLE", "La passerelle de paiement est momentan\xE9ment indisponible.");
  }
});
