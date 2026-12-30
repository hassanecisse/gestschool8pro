-- LOT 20 — Sécurité : fermeture des fonctions réservées au serveur.
-- Ces fonctions SECURITY DEFINER n'ont pas de garde interne ; elles ne doivent être
-- appelables que par service_role (Edge Functions) ou par d'autres fonctions/triggers
-- (qui s'exécutent avec les droits de leur propriétaire). Idempotent.
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as f
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname = any (array[
        'valider_paiement','echouer_paiement','paiement_portail_confirmer','portail_preparer_paiement',
        'otp_emettre','otp_verifier','appareil_enregistrer','rate_limit_hit','register_new_school',
        'proprietaire_configurer','appliquer_expirations','generer_alertes','marquer_notification','purger_otp',
        '_ajouter_element','appliquer_perms_role','initialiser_regles_controle','initialiser_roles_ecole',
        'notifier_proprietaires','analyser_controle_interne','recalculer_statut','calculer_commande'])
  loop
    execute format('revoke all on function %s from public, anon, authenticated', r.f);
    execute format('grant execute on function %s to service_role', r.f);
  end loop;
end $$;

-- Lot 19 : réglages de notation réservés aux utilisateurs connectés (pas d'accès anonyme).
revoke all on function reglages_notation(), maj_notation(jsonb) from public, anon;
grant execute on function reglages_notation(), maj_notation(jsonb) to authenticated, service_role;
