// ============================================================================
//  daily-cron-checks — tâche quotidienne (pg_cron + pg_net, voir schema.sql §24)
//   1. Suspend automatiquement les écoles dont l'essai / l'abonnement est expiré ;
//   2. Journalise (et envoie si Resend est configuré) les alertes J-7 / J-2 ;
//   3. Envoie les notifications en attente (bienvenue, paiement, suspension…).
//  Déploiement : supabase functions deploy daily-cron-checks --no-verify-jwt
//  Sécurité    : en-tête « x-cron-secret » = variable CRON_SECRET.
// ============================================================================
import { egalConstant } from "../_shared/cors.ts";
import { admin } from "../_shared/clients.ts";
import { emailConfigure, envoyerEmail, gabarit } from "../_shared/email.ts";

Deno.serve(async (req) => {
  const secret = Deno.env.get("CRON_SECRET") ?? "";
  const recu = req.headers.get("x-cron-secret") ?? "";
  if (!secret || !egalConstant(recu, secret)) return new Response("Non autorisé", { status: 401 });

  const db = admin();
  const rapport: Record<string, unknown> = { date: new Date().toISOString() };

  // 1) Expirations → suspension automatique
  const exp = await db.rpc("appliquer_expirations");
  if (exp.error) { console.error(exp.error.message); return new Response(JSON.stringify({ error: exp.error.message }), { status: 500 }); }
  rapport.expirations = exp.data;

  // 2) Alertes J-7 / J-2 (dédoublonnées par la base)
  const al = await db.rpc("generer_alertes");
  if (al.error) { console.error(al.error.message); return new Response(JSON.stringify({ error: al.error.message }), { status: 500 }); }
  rapport.nouvelles_alertes = (al.data as unknown[]).length;

  // 3) Envoi des notifications en attente
  const { data: attente } = await db.from("notifications_logs")
    .select("id, tenant_id, cycle, type, seuil_jours, echeance, destinataire, canal")
    .eq("statut", "EN_ATTENTE").eq("canal", "EMAIL").order("id").limit(200);

  let envoyes = 0, echecs = 0, ignores = 0;
  const noms = new Map<string, string>();
  for (const n of attente ?? []) {
    if (!emailConfigure() || !n.destinataire) {
      await db.rpc("marquer_notification", { p_id: n.id, p_statut: "IGNORE", p_erreur: emailConfigure() ? "DESTINATAIRE_ABSENT" : "EMAIL_NON_CONFIGURE" });
      ignores++; continue;
    }
    if (!noms.has(n.tenant_id)) {
      const { data: t } = await db.from("tenants").select("nom_ecole").eq("id", n.tenant_id).maybeSingle();
      noms.set(n.tenant_id, t?.nom_ecole ?? "Votre école");
    }
    const g = gabarit(n.type, noms.get(n.tenant_id)!, n.cycle, n.echeance, n.seuil_jours);
    if (!g) { await db.rpc("marquer_notification", { p_id: n.id, p_statut: "IGNORE", p_erreur: "TYPE_SANS_GABARIT" }); ignores++; continue; }
    try {
      await envoyerEmail(n.destinataire, g.sujet, g.html);
      await db.rpc("marquer_notification", { p_id: n.id, p_statut: "ENVOYE", p_erreur: null });
      envoyes++;
    } catch (e) {
      await db.rpc("marquer_notification", { p_id: n.id, p_statut: "ECHEC", p_erreur: (e as Error).message.slice(0, 300) });
      echecs++;
    }
  }
  rapport.emails = { envoyes, echecs, ignores };

  await db.rpc("log_audit", { p_tenant: null, p_action: "CRON_QUOTIDIEN", p_entite: "systeme", p_entite_id: null, p_details: rapport, p_acteur: "SYSTEME" });
  return new Response(JSON.stringify(rapport), { headers: { "Content-Type": "application/json" } });
});
