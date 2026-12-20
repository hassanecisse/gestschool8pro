// ============================================================================
//  Client minimal de l'API FedaPay  (https://docs.fedapay.com)
//  Variables : FEDAPAY_SECRET_KEY (sk_live_… / sk_sandbox_…), FEDAPAY_ENV = "live" | "sandbox"
// ============================================================================

export interface CfgFedaPay { cle: string; env: "live" | "sandbox" }
const BASE = (cfg?: CfgFedaPay) =>
  (cfg ? cfg.env : (Deno.env.get("FEDAPAY_ENV") ?? "sandbox")) === "live"
    ? "https://api.fedapay.com/v1"
    : "https://sandbox-api.fedapay.com/v1";

async function appel(chemin: string, methode: "GET" | "POST", corps?: unknown, cfg?: CfgFedaPay) {
  const cle = cfg ? cfg.cle : Deno.env.get("FEDAPAY_SECRET_KEY");
  if (!cle) throw new Error("FEDAPAY_SECRET_KEY manquante");
  const r = await fetch(BASE(cfg) + chemin, {
    method: methode,
    headers: { Authorization: `Bearer ${cle}`, "Content-Type": "application/json" },
    body: corps ? JSON.stringify(corps) : undefined,
  });
  const txt = await r.text();
  let data: any = null;
  try { data = txt ? JSON.parse(txt) : null; } catch { /* réponse non JSON */ }
  if (!r.ok) throw new Error(`FedaPay ${r.status} sur ${chemin} : ${txt.slice(0, 300)}`);
  return data;
}

// La réponse enveloppe l'objet sous la clé « v1/transaction » (ou « transaction » selon les versions)
const extraire = (d: any) => d?.["v1/transaction"] ?? d?.transaction ?? d;

export interface ClientFedaPay {
  prenom: string; nom: string; email: string;
  telephoneLocal?: string; pays?: string;   // numéro SANS indicatif + code pays ISO2 en minuscules
}

export async function creerTransaction(p: {
  montant: number; devise: string; description: string; callbackUrl: string;
  reference: string; client: ClientFedaPay; metadata: Record<string, unknown>;
}, cfg?: CfgFedaPay): Promise<{ id: string; url: string }> {
  const customer: Record<string, unknown> = {
    firstname: p.client.prenom, lastname: p.client.nom, email: p.client.email,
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
    customer,
  }, cfg));
  if (!t?.id) throw new Error("Réponse FedaPay sans identifiant de transaction");
  const tok = await appel(`/transactions/${t.id}/token`, "POST", undefined, cfg);
  const url = tok?.url ?? (tok?.token ? `https://process.fedapay.com/${tok.token}` : null);
  if (!url) throw new Error("Réponse FedaPay sans URL de paiement");
  return { id: String(t.id), url };
}

/** Relit la transaction chez FedaPay (source de vérité, indépendante du corps du webhook). */
export async function lireTransaction(id: string | number, cfg?: CfgFedaPay) {
  const t = extraire(await appel(`/transactions/${id}`, "GET", undefined, cfg));
  return t as {
    id: number | string; status: string; amount: number; reference?: string;
    merchant_reference?: string | null; currency?: { iso?: string };
  };
}

/** Sépare « Prénom Nom » pour FedaPay. */
export function separerNom(nomComplet: string) {
  const parts = nomComplet.trim().split(/\s+/);
  return { prenom: parts[0] ?? "Client", nom: parts.slice(1).join(" ") || parts[0] || "Client" };
}
