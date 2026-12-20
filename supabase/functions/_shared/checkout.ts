// ============================================================================
//  Création d'une commande + transaction FedaPay (partagé par
//  create-fedapay-checkout et register-school)
//  Le montant n'est JAMAIS lu dans la requête : il est calculé en SQL.
// ============================================================================
import { creerTransaction, separerNom } from "./fedapay.ts";

export interface ParamsCheckout {
  tenantId: string;
  userId: string;
  cycles: string[];
  periode: "MENSUEL" | "TRIMESTRIEL" | "ANNUEL";
  promo?: string | null;
}

export class ErreurCommande extends Error {
  constructor(public code: string, message: string, public http = 400) { super(message); }
}

// deno-lint-ignore no-explicit-any
export async function creerCheckout(db: any, p: ParamsCheckout) {
  // 1) Montant exact calculé côté base (tarifs_cycles + codes_promo)
  const { data: cmd, error: e1 } = await db.rpc("calculer_commande", {
    p_cycles: p.cycles, p_periode: p.periode, p_promo: p.promo ?? null, p_tenant: p.tenantId,
  });
  if (e1) {
    const m = String(e1.message).match(/^([A-Z][A-Z_]+):?\s*(.*)$/s);
    throw new ErreurCommande(m?.[1] ?? "COMMANDE_INVALIDE", m?.[2] || e1.message);
  }

  // 2) Contexte école / utilisateur
  const [{ data: ecole }, { data: profil }] = await Promise.all([
    db.from("tenants").select("id, nom_ecole, email_contact, telephone, pays, statut").eq("id", p.tenantId).single(),
    db.from("profiles").select("nom_complet").eq("id", p.userId).single(),
  ]);
  if (!ecole) throw new ErreurCommande("ECOLE_INTROUVABLE", "École introuvable", 404);
  if (ecole.statut === "archive") throw new ErreurCommande("ECOLE_ARCHIVEE", "École archivée : contactez le support", 403);

  const { data: pays } = await db.from("pays_devises").select("indicatif").eq("code_pays", ecole.pays).single();

  // 3) Ligne d'abonnement « EN_ATTENTE » (référence unique envoyée à FedaPay)
  const id = crypto.randomUUID();
  const reference = `GS-${id.replaceAll("-", "")}`;
  const { error: e2 } = await db.from("abonnements").insert({
    id, tenant_id: p.tenantId, tenant_nom: ecole.nom_ecole, tarif_codes: cmd.tarif_codes, cycles: cmd.cycles,
    periode: cmd.periode, mois: cmd.mois, montant_brut: cmd.montant_brut, remise: cmd.remise, montant: cmd.montant,
    devise: cmd.devise, promo_code: cmd.promo_code, source: "FEDAPAY", statut: "EN_ATTENTE",
    merchant_reference: reference, created_by: p.userId,
  });
  if (e2) throw new ErreurCommande("COMMANDE_NON_ENREGISTREE", e2.message, 500);

  // 4) Transaction FedaPay
  const indicatif = String(pays?.indicatif ?? "").replace(/\D/g, "");
  const tel = String(ecole.telephone ?? "").replace(/\D/g, "");
  const local = indicatif && tel.startsWith(indicatif) ? tel.slice(indicatif.length) : "";
  const { prenom, nom } = separerNom(profil?.nom_complet ?? ecole.nom_ecole);
  const retour = `${(Deno.env.get("APP_URL") ?? "").replace(/\/$/, "")}/paiement/retour?ref=${reference}`;

  try {
    const tx = await creerTransaction({
      montant: cmd.montant, devise: cmd.devise,
      description: `Abonnement ${cmd.cycles.join(" + ")} (${cmd.periode.toLowerCase()}) — ${ecole.nom_ecole}`,
      callbackUrl: retour, reference,
      client: { prenom, nom, email: ecole.email_contact, telephoneLocal: local || undefined,
                pays: local ? String(ecole.pays).toLowerCase() : undefined },
      metadata: { abonnement_id: id, tenant_id: p.tenantId },
    });
    await db.from("abonnements").update({ fedapay_transaction_id: tx.id, paiement_url: tx.url }).eq("id", id);
    return { url: tx.url, abonnement_id: id, reference, montant: cmd.montant, devise: cmd.devise, lignes: cmd.lignes, remise: cmd.remise };
  } catch (e) {
    await db.from("abonnements").update({ statut: "ECHOUE", note: `Création FedaPay impossible : ${(e as Error).message}`.slice(0, 500) }).eq("id", id);
    console.error("FedaPay :", (e as Error).message);
    throw new ErreurCommande("PASSERELLE_INDISPONIBLE", "Le service de paiement est momentanément indisponible. Réessayez dans quelques minutes.", 502);
  }
}
