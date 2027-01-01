-- Lot 22 : durcissement sans effet fonctionnel.
-- 1) search_path fixe sur 10 fonctions (évite le détournement par un schéma malveillant).
alter function public._ip()                        set search_path = public, extensions, pg_temp;
alter function public._norm_tel(text)              set search_path = public, extensions, pg_temp;
alter function public._portail_mdp_valide(text)    set search_path = public, extensions, pg_temp;
alter function public.jsonb_diff_items(jsonb,jsonb) set search_path = public, extensions, pg_temp;
alter function public.jsonb_items(jsonb)           set search_path = public, extensions, pg_temp;
alter function public.normaliser_email(text)       set search_path = public, extensions, pg_temp;
alter function public.normaliser_telephone(text)   set search_path = public, extensions, pg_temp;
alter function public.trg_audit_immuable()         set search_path = public, extensions, pg_temp;
alter function public.trg_tenants_normalize()      set search_path = public, extensions, pg_temp;
alter function public.trg_touch()                  set search_path = public, extensions, pg_temp;
-- 2) Index sur les clés étrangères non indexées (accélère jointures et suppressions).
create index if not exists idx_abonnements_created_by on public.abonnements(created_by);
create index if not exists idx_abonnements_promo_code on public.abonnements(promo_code);
create index if not exists idx_anomalies_auteur_id on public.anomalies(auteur_id);
create index if not exists idx_anomalies_traite_par on public.anomalies(traite_par);
create index if not exists idx_approbations_decide_par on public.approbations(decide_par);
create index if not exists idx_approbations_demande_par on public.approbations(demande_par);
create index if not exists idx_cycle_data_updated_by on public.cycle_data(updated_by);
create index if not exists idx_notifications_internes_tenant on public.notifications_internes(tenant_id);
create index if not exists idx_nouveautes_vues_nouveaute on public.nouveautes_vues(nouveaute_id);
create index if not exists idx_pays_devises_devise on public.pays_devises(devise);
create index if not exists idx_perm_utilisateur_module on public.permissions_utilisateur(module);
create index if not exists idx_perm_utilisateur_tenant on public.permissions_utilisateur(tenant_id);
create index if not exists idx_roles_ecole_created_by on public.roles_ecole(created_by);
create index if not exists idx_roles_perm_ecole_module on public.roles_permissions_ecole(module);
create index if not exists idx_saas_settings_updated_by on public.saas_settings(updated_by);
create index if not exists idx_tenants_created_by on public.tenants(created_by);
create index if not exists idx_tenants_devise_affichage on public.tenants(devise_affichage);
create index if not exists idx_tenants_pays on public.tenants(pays);
create index if not exists idx_verrous_periodes_par on public.verrous_periodes(verrouille_par);
