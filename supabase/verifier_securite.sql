-- Vérification de sécurité de la base (à exécuter dans le SQL Editor après la mise en place).
-- Résultat attendu : AUCUNE ligne dans « anomalies » (toutes les lignes doivent être « OK » à la fin).
with c as (
  select 'Table sans RLS : ' || c.relname as msg from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity
  union all
  select 'Écriture directe accordée à anon : ' || table_name || ' ' || privilege_type from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type <> 'SELECT'
  union all
  select 'Lecture anon non prévue : ' || table_name from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public' and privilege_type = 'SELECT' and table_name not in ('pays_devises', 'devises', 'tarifs_cycles')
  union all
  select 'Fonction exécutable par anon (non prévue) : ' || routine_name from information_schema.routine_privileges
   where grantee = 'anon' and routine_schema = 'public'
     and routine_name not in ('get_public_config', 'previsualiser_commande', 'info_publique_ecole', 'deposer_preinscription', 'portail_consulter', 'portail_envoyer', 'portail_statut', 'portail_activer', 'portail_connexion', 'portail_resoudre_qr', 'portail_deconnexion', 'exam_surv_ouvrir', 'exam_surv_scanner')
  union all
  select 'SECURITY DEFINER sans search_path : ' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) x where x like 'search_path=%')
  union all
  select 'Super-admin : table super_admins lisible par anon' from information_schema.role_table_grants where grantee = 'anon' and table_name = 'super_admins'
  union all
  select 'Aucun propriétaire OWNER enregistré (exécutez proprietaire_configurer)' where not exists (select 1 from super_admins where niveau = 'OWNER')
)
select coalesce((select string_agg(msg, E'\n') from c), 'OK — aucune anomalie détectée') as anomalies;
