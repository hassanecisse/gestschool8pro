// ============================================================================
//  portal-pay-webhook (Lot 9 bis) — reçoit les événements FedaPay du compte d'UNE école.
//  URL à saisir dans le tableau de bord FedaPay de l'école : .../functions/v1/portal-pay-webhook?t=<id école>
//  Déploiement : --no-verify-jwt. Sécurité : le corps du webhook n'est JAMAIS cru ; la transaction est
//  relue chez FedaPay avec la clé de l'école (statut, montant, référence) puis confirmée de façon idempotente.
// ============================================================================
import { admin } from "../_shared/clients.ts";
import { dechiffrer } from "../_shared/chiffrement.ts";
import { lireTransaction } from "../_shared/fedapay.ts";

const rep = (s: number, m: string) => new Response(JSON.stringify({ ok: s < 300, msg: m }), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return rep(405, "POST uniquement");
  const tid = new URL(req.url).searchParams.get("t") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(tid)) return rep(400, "école invalide");
  // deno-lint-ignore no-explicit-any
  let evt: any; try { evt = JSON.parse(await req.text()); } catch { return rep(400, "JSON invalide"); }
  const txId = evt?.entity?.id ?? evt?.object?.id;
  if (!txId) return rep(400, "transaction absente");
  const db = admin();
  const { data: c } = await db.from("tenant_fedapay").select("cle_chiffree, env").eq("tenant_id", tid).maybeSingle();
  if (!c) return rep(404, "école sans configuration");
  try {
    const tx = await lireTransaction(txId, { cle: await dechiffrer(c.cle_chiffree), env: c.env });
    const ref = String(tx.merchant_reference ?? "");
    const { data: p } = await db.from("paiements_portail").select("id, montant, devise, statut").eq("id", ref).eq("tenant_id", tid).maybeSingle();
    if (!p) return rep(404, "paiement inconnu");
    const approuve = String(tx.status) === "approved";
    if (approuve && (Math.round(Number(tx.amount)) !== Math.round(Number(p.montant)) || (tx.currency?.iso && tx.currency.iso !== p.devise))) { console.error("Montant ou devise incohérent", tid, ref); return rep(409, "montant incohérent"); }
    if (approuve || ["declined", "canceled", "refunded"].includes(String(tx.status))) await db.rpc("paiement_portail_confirmer", { p_id: p.id, p_fedapay_id: String(tx.id), p_ok: approuve });
    return rep(200, "ok");
  } catch (e) { console.error("portal-pay-webhook", e); return rep(500, "erreur"); }
});
