-- ---------------------------------------------------------------------
-- 18. RPC PUBLIQUES (formulaire d'inscription, avant connexion)
-- ---------------------------------------------------------------------
create or replace function get_public_config() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'inscription_ouverte', s.inscription_ouverte,
    'essai_actif', s.essai_actif,
    'essai_duree_jours', s.essai_duree_jours,
    'mode_maintenance', s.mode_maintenance,
    'maintenance_message', s.maintenance_message,
    'banniere', case when s.banniere_active
                     then jsonb_build_object('texte', s.banniere_texte, 'type', s.banniere_type) end,
    'devise_facturation', s.devise_facturation,
    'pays', (select coalesce(jsonb_agg(jsonb_build_object('code', code_pays, 'nom', nom, 'indicatif', indicatif,
                    'devise', devise, 'fuseau', fuseau) order by nom), '[]'::jsonb) from pays_devises where est_actif),
    'devises', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'nom', nom, 'symbole', symbole,
                    'decimales', decimales, 'taux_pour_1_xof', taux_pour_1_xof) order by code), '[]'::jsonb) from devises where est_actif),
    'tarifs', (select coalesce(jsonb_agg(jsonb_build_object('code', code, 'libelle', libelle, 'description', description,
                    'cycles', cycles_inclus, 'prix_mensuel', prix_mensuel, 'prix_trimestriel', prix_trimestriel,
                    'prix_annuel', prix_annuel, 'devise', devise, 'max_eleves', max_eleves,
                    'max_comptes_personnel', max_comptes_personnel, 'commandable', commandable) order by ordre), '[]'::jsonb)
               from tarifs_cycles where est_actif)
  ) from saas_settings s where s.id = 1;
$$;

-- Aperçu du prix (affichage seulement : le montant réellement facturé est recalculé à la création de la transaction)
create or replace function previsualiser_commande(p_cycles cycle_code[], p_periode periode_facturation, p_promo text default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ip text;
begin
  v_ip := coalesce(split_part(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-forwarded-for', ',', 1), 'inconnue');
  if not rate_limit_hit('preview:' || v_ip, 60, interval '1 hour') then
    raise exception 'TROP_DE_REQUETES';
  end if;
  return calculer_commande(p_cycles, p_periode, p_promo, null);
end $$;

-- ---------------------------------------------------------------------
-- 19. RPC DE L'ÉCOLE CONNECTÉE
-- ---------------------------------------------------------------------

-- État complet pour l'application et la page de renouvellement.
-- Fonctionne même si l'école est suspendue ou si les cycles ont expiré.
create or replace function get_mon_etat() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_p profiles; t tenants; s saas_settings; v_cycles jsonb;
begin
  select * into s from saas_settings where id = 1;
  select * into v_p from profiles where id = auth.uid();
  if not found then
    return jsonb_build_object('connecte', auth.uid() is not null, 'super_admin', is_super_admin(),
                              'maintenance', s.mode_maintenance, 'maintenance_message', s.maintenance_message);
  end if;
  select * into t from tenants where id = v_p.tenant_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'cycle', c.cycle, 'est_actif', c.est_actif, 'expire_le', c.expire_le,
           'jours_restants', greatest(0, ceil(extract(epoch from (c.expire_le - now())) / 86400)::int),
           'acces', tenant_access(t.id, c.cycle)) order by c.cycle), '[]'::jsonb)
    into v_cycles from tenant_cycles c where c.tenant_id = t.id;
  return jsonb_build_object(
    'connecte', true, 'super_admin', is_super_admin(),
    'profil', jsonb_build_object('id', v_p.id, 'nom_complet', v_p.nom_complet, 'role', v_p.role, 'est_actif', v_p.est_actif),
    'ecole', jsonb_build_object('id', t.id, 'nom_ecole', t.nom_ecole, 'statut', t.statut, 'pays', t.pays,
              'devise_affichage', t.devise_affichage, 'essai_fin', t.essai_fin, 'motif_suspension', t.motif_suspension),
    'cycles', v_cycles,
    'acces_modules', tenant_access(t.id) and v_p.est_actif,
    'renouvellement_requis', t.statut in ('suspendu') or (t.statut = 'essai' and t.essai_fin <= now()),
    'limites', jsonb_build_object('comptes', limite_comptes(t.id)),
    'maintenance', s.mode_maintenance, 'maintenance_message', s.maintenance_message,
    'banniere', case when s.banniere_active then jsonb_build_object('texte', s.banniere_texte, 'type', s.banniere_type) end
  );
end $$;

-- Le directeur modifie les informations de SON école (jamais statut, dates, cycles)
create or replace function maj_mon_ecole(p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if not exists (select 1 from tenants where id = v_t and statut <> 'archive') then raise exception 'ECOLE_ARCHIVEE'; end if;
  if p_patch ? 'devise_affichage' and not exists (select 1 from devises where code = upper(p_patch ->> 'devise_affichage') and est_actif) then
    raise exception 'DEVISE_INVALIDE';
  end if;
  update tenants set
    nom_ecole        = case when p_patch ? 'nom_ecole'        then trim(p_patch ->> 'nom_ecole')        else nom_ecole end,
    ville            = case when p_patch ? 'ville'            then nullif(trim(p_patch ->> 'ville'), '') else ville end,
    adresse          = case when p_patch ? 'adresse'          then nullif(trim(p_patch ->> 'adresse'), '') else adresse end,
    telephone        = case when p_patch ? 'telephone'        then trim(p_patch ->> 'telephone')        else telephone end,
    email_contact    = case when p_patch ? 'email_contact'    then trim(p_patch ->> 'email_contact')    else email_contact end,
    devise_affichage = case when p_patch ? 'devise_affichage' then upper(p_patch ->> 'devise_affichage') else devise_affichage end,
    langue           = case when p_patch ? 'langue'           then p_patch ->> 'langue'                 else langue end,
    fuseau           = case when p_patch ? 'fuseau'           then p_patch ->> 'fuseau'                 else fuseau end
  where id = v_t;
  perform log_audit(v_t, 'ECOLE_MODIFIEE', 'tenants', v_t::text, p_patch - 'notes_internes');
end $$;

-- Le directeur gère le rôle / l'état d'un membre de SON école
create or replace function maj_membre(p_user uuid, p_role role_app, p_actif boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  update profiles set role = p_role, est_actif = p_actif where id = p_user and tenant_id = v_t;
  if not found then raise exception 'MEMBRE_INTROUVABLE'; end if;
  perform log_audit(v_t, 'MEMBRE_MODIFIE', 'profiles', p_user::text, jsonb_build_object('role', p_role, 'est_actif', p_actif));
end $$;

-- ---------------------------------------------------------------------
-- 20. RPC SUPER-ADMIN (chacune revérifie super_admins côté serveur)
--     SUPPORT : prolonger (≤ 30 j), suspendre, réactiver, enregistrer l'état.
--     OWNER   : tout (créer, cycles, archiver, supprimer, paiements manuels).
-- ---------------------------------------------------------------------

create or replace function admin_create_school(
  p_nom_ecole text, p_pays char(2), p_ville text, p_adresse text, p_telephone text, p_email text,
  p_devise char(3), p_cycles cycle_code[], p_statut statut_tenant, p_expire timestamptz,
  p_directeur_user uuid default null, p_nom_directeur text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_c cycle_code;
begin
  perform require_super_admin('OWNER');
  if p_statut not in ('essai', 'actif') then raise exception 'STATUT_INITIAL_INVALIDE (essai ou actif)'; end if;
  if p_expire is null or p_expire <= now() then raise exception 'ECHEANCE_INVALIDE'; end if;
  if coalesce(cardinality(p_cycles), 0) = 0 then raise exception 'AUCUN_CYCLE'; end if;
  insert into tenants(id, nom_ecole, pays, ville, adresse, telephone, email_contact, devise_affichage, statut,
                      essai_debut, essai_fin, essai_consomme, created_by)
  values (v_id, trim(p_nom_ecole), upper(p_pays), p_ville, p_adresse, p_telephone, p_email, upper(p_devise), p_statut,
          case when p_statut = 'essai' then now() end, case when p_statut = 'essai' then p_expire end,
          false, auth.uid());
  foreach v_c in array p_cycles loop
    insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le) values (v_id, v_c, true, p_expire);
  end loop;
  if p_directeur_user is not null then
    if not exists (select 1 from auth.users where id = p_directeur_user) then raise exception 'UTILISATEUR_INTROUVABLE'; end if;
    insert into profiles(id, tenant_id, nom_complet, role) values (p_directeur_user, v_id, coalesce(p_nom_directeur, 'Directeur'), 'DIRECTEUR');
  end if;
  perform log_audit(v_id, 'ADMIN_ECOLE_CREEE', 'tenants', v_id::text, jsonb_build_object('nom', p_nom_ecole, 'cycles', to_jsonb(p_cycles)));
  return v_id;
end $$;

create or replace function admin_update_school(p_tenant uuid, p_patch jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  update tenants set
    nom_ecole        = case when p_patch ? 'nom_ecole'        then trim(p_patch ->> 'nom_ecole')        else nom_ecole end,
    pays             = case when p_patch ? 'pays'             then upper(p_patch ->> 'pays')            else pays end,
    ville            = case when p_patch ? 'ville'            then p_patch ->> 'ville'                  else ville end,
    adresse          = case when p_patch ? 'adresse'          then p_patch ->> 'adresse'                else adresse end,
    telephone        = case when p_patch ? 'telephone'        then p_patch ->> 'telephone'              else telephone end,
    email_contact    = case when p_patch ? 'email_contact'    then p_patch ->> 'email_contact'          else email_contact end,
    devise_affichage = case when p_patch ? 'devise_affichage' then upper(p_patch ->> 'devise_affichage') else devise_affichage end,
    notes_internes   = case when p_patch ? 'notes_internes'   then p_patch ->> 'notes_internes'         else notes_internes end
  where id = p_tenant;
  if not found then raise exception 'ECOLE_INTROUVABLE'; end if;
  perform log_audit(p_tenant, 'ADMIN_ECOLE_MODIFIEE', 'tenants', p_tenant::text, p_patch);
end $$;

create or replace function admin_set_cycle(p_tenant uuid, p_cycle cycle_code, p_actif boolean, p_expire timestamptz default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  if not exists (select 1 from tenants where id = p_tenant) then raise exception 'ECOLE_INTROUVABLE'; end if;
  insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le)
  values (p_tenant, p_cycle, p_actif, coalesce(p_expire, now()))
  on conflict (tenant_id, cycle) do update
    set est_actif = p_actif, expire_le = coalesce(p_expire, tenant_cycles.expire_le);
  perform recalculer_statut(p_tenant);
  perform log_audit(p_tenant, case when p_actif then 'ADMIN_CYCLE_ACTIVE' else 'ADMIN_CYCLE_DESACTIVE' end,
                    'tenant_cycles', p_cycle::text, jsonb_build_object('expire_le', p_expire));
end $$;

create or replace function admin_extend(p_tenant uuid, p_jours integer, p_cycle cycle_code default null, p_motif text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_max integer; v_n integer;
begin
  perform require_super_admin('SUPPORT');
  v_max := case when is_super_admin('OWNER') then 730 else 30 end;
  if p_jours is null or p_jours < 1 or p_jours > v_max then
    raise exception 'DUREE_INVALIDE: entre 1 et % jours pour votre niveau', v_max;
  end if;
  if not exists (select 1 from tenants where id = p_tenant and statut <> 'archive') then raise exception 'ECOLE_INTROUVABLE_OU_ARCHIVEE'; end if;
  update tenant_cycles
     set expire_le = greatest(expire_le, now()) + make_interval(days => p_jours), est_actif = true
   where tenant_id = p_tenant and (p_cycle is null or cycle = p_cycle);
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'CYCLE_INTROUVABLE'; end if;
  update tenants set essai_fin = greatest(essai_fin, now()) + make_interval(days => p_jours)
   where id = p_tenant and essai_fin is not null and statut in ('essai', 'suspendu') and essai_consomme;
  perform recalculer_statut(p_tenant);
  perform log_audit(p_tenant, 'ADMIN_ECHEANCE_PROLONGEE', 'tenant_cycles', coalesce(p_cycle::text, 'TOUS'),
                    jsonb_build_object('jours', p_jours, 'motif', p_motif));
  return jsonb_build_object('cycles_modifies', v_n, 'statut', (select statut from tenants where id = p_tenant));
end $$;

create or replace function admin_suspend(p_tenant uuid, p_motif text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('SUPPORT');
  update tenants set statut = 'suspendu', suspendu_par_admin = true, motif_suspension = coalesce(p_motif, 'SUSPENDU_PAR_ADMIN')
   where id = p_tenant and statut in ('essai', 'actif', 'suspendu');
  if not found then raise exception 'ECOLE_INTROUVABLE_OU_ARCHIVEE'; end if;
  perform log_audit(p_tenant, 'ADMIN_SUSPENSION', 'tenants', p_tenant::text, jsonb_build_object('motif', p_motif));
end $$;

create or replace function admin_reactivate(p_tenant uuid) returns statut_tenant
language plpgsql security definer set search_path = public as $$
declare v statut_tenant;
begin
  perform require_super_admin('SUPPORT');
  if not exists (select 1 from tenants where id = p_tenant and statut = 'suspendu') then raise exception 'ECOLE_NON_SUSPENDUE'; end if;
  update tenants set suspendu_par_admin = false where id = p_tenant;
  v := recalculer_statut(p_tenant);
  if v = 'suspendu' then raise exception 'AUCUN_CYCLE_VALIDE: prolongez d''abord une échéance ou enregistrez un paiement'; end if;
  perform log_audit(p_tenant, 'ADMIN_REACTIVATION', 'tenants', p_tenant::text, jsonb_build_object('statut', v));
  return v;
end $$;

create or replace function admin_archive(p_tenant uuid, p_motif text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  update tenants set statut = 'archive', archived_at = now(), motif_suspension = coalesce(p_motif, 'ARCHIVE')
   where id = p_tenant and statut <> 'archive';
  if not found then raise exception 'ECOLE_INTROUVABLE_OU_DEJA_ARCHIVEE'; end if;
  perform log_audit(p_tenant, 'ADMIN_ARCHIVAGE', 'tenants', p_tenant::text, jsonb_build_object('motif', p_motif));
end $$;

-- Un désarchivage remet l'école en « suspendu » : une réactivation explicite reste nécessaire.
create or replace function admin_unarchive(p_tenant uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  update tenants set statut = 'suspendu', archived_at = null, suspendu_par_admin = true, motif_suspension = 'DESARCHIVE_EN_ATTENTE'
   where id = p_tenant and statut = 'archive';
  if not found then raise exception 'ECOLE_NON_ARCHIVEE'; end if;
  perform log_audit(p_tenant, 'ADMIN_DESARCHIVAGE', 'tenants', p_tenant::text);
end $$;

-- Suppression DÉFINITIVE : école archivée + saisie exacte du nom. Supprime en cascade cycles,
-- profils, données métier, notifications et les comptes auth.users associés.
-- Les abonnements sont conservés (tenant_id = NULL) pour la comptabilité ; l'audit est conservé.
create or replace function admin_delete_school(p_tenant uuid, p_confirmation text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tenants; v_users uuid[]; v_nb_data integer;
begin
  perform require_super_admin('OWNER');
  select * into t from tenants where id = p_tenant for update;
  if not found then raise exception 'ECOLE_INTROUVABLE'; end if;
  if t.statut <> 'archive' then raise exception 'ARCHIVAGE_REQUIS: archivez l''école avant de la supprimer'; end if;
  if trim(coalesce(p_confirmation, '')) <> t.nom_ecole then raise exception 'CONFIRMATION_INCORRECTE: saisissez le nom exact de l''école'; end if;
  if auth.uid() in (select id from profiles where tenant_id = p_tenant) then raise exception 'AUTO_SUPPRESSION_INTERDITE'; end if;

  select array_agg(id) into v_users from profiles where tenant_id = p_tenant;
  select count(*) into v_nb_data from cycle_data where tenant_id = p_tenant;

  perform log_audit(p_tenant, 'ADMIN_SUPPRESSION_DEFINITIVE', 'tenants', p_tenant::text,
    jsonb_build_object('nom_ecole', t.nom_ecole, 'pays', t.pays, 'telephone', t.telephone, 'email', t.email_contact,
                       'nb_utilisateurs', coalesce(cardinality(v_users), 0), 'nb_collections', v_nb_data));

  delete from tenants where id = p_tenant;                      -- cascade : cycles, profils, données, notifications
  if v_users is not null then
    delete from auth.users where id = any (v_users) and id not in (select user_id from super_admins);
  end if;
  return jsonb_build_object('supprime', true, 'utilisateurs_supprimes', coalesce(cardinality(v_users), 0));
end $$;

-- Paiement hors ligne (espèces, virement, Orange Money hors FedaPay…)
create or replace function admin_enregistrer_paiement_manuel(
  p_tenant uuid, p_cycles cycle_code[], p_periode periode_facturation,
  p_montant numeric, p_reference text default null, p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); t tenants; v_mois integer; v_dev char(3);
begin
  perform require_super_admin('OWNER');
  select * into t from tenants where id = p_tenant;
  if not found or t.statut = 'archive' then raise exception 'ECOLE_INTROUVABLE_OU_ARCHIVEE'; end if;
  if p_montant is null or p_montant < 0 then raise exception 'MONTANT_INVALIDE'; end if;
  v_mois := case p_periode when 'MENSUEL' then 1 when 'TRIMESTRIEL' then 3 else 12 end;
  select devise_facturation into v_dev from saas_settings where id = 1;
  insert into abonnements(id, tenant_id, tenant_nom, tarif_codes, cycles, periode, mois, montant_brut, remise, montant,
                          devise, source, statut, merchant_reference, reference_externe, note, created_by)
  values (v_id, p_tenant, t.nom_ecole, '{}', p_cycles, p_periode, v_mois, round(p_montant), 0, round(p_montant), v_dev,
          'MANUEL', 'EN_ATTENTE', 'MAN-' || replace(v_id::text, '-', ''), p_reference, p_note, auth.uid());
  return valider_paiement(v_id, null, jsonb_build_object('manuel', true, 'par', auth.uid()));
end $$;

-- Tableau de bord global du SaaS
create or replace function admin_tableau_de_bord() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_super_admin('SUPPORT');
  return jsonb_build_object(
    'ecoles_par_statut', (select coalesce(jsonb_object_agg(statut, n), '{}'::jsonb) from (select statut, count(*) n from tenants group by statut) x),
    'essais_expirant_7j', (select count(*) from tenants where statut = 'essai' and essai_fin <= now() + interval '7 days'),
    'cycles_actifs', (select coalesce(jsonb_object_agg(cycle, n), '{}'::jsonb) from (select cycle, count(*) n from tenant_cycles where est_actif and expire_le > now() group by cycle) x),
    'revenus_30j', (select coalesce(sum(montant), 0) from abonnements where statut = 'PAYE' and paye_le > now() - interval '30 days'),
    'paiements_en_attente', (select count(*) from abonnements where statut = 'EN_ATTENTE' and created_at > now() - interval '2 days')
  );
end $$;

-- ---------------------------------------------------------------------
-- 21. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------
alter table saas_settings       enable row level security;
alter table devises             enable row level security;
alter table pays_devises        enable row level security;
alter table tarifs_cycles       enable row level security;
alter table codes_promo         enable row level security;
alter table tenants             enable row level security;
alter table tenant_cycles       enable row level security;
alter table profiles            enable row level security;
alter table abonnements         enable row level security;
alter table notifications_logs  enable row level security;
alter table audit_logs          enable row level security;
alter table role_permissions    enable row level security;
alter table cycle_data          enable row level security;

-- Paramètres & référentiels : lecture super-admin (settings, promos) / publique (référentiels) ; écriture OWNER
create policy settings_read  on saas_settings for select to authenticated using (is_super_admin());
create policy settings_write on saas_settings for update to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

create policy devises_read  on devises for select to anon, authenticated using (est_actif or is_super_admin());
create policy devises_write on devises for all    to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));
create policy pays_read     on pays_devises for select to anon, authenticated using (est_actif or is_super_admin());
create policy pays_write    on pays_devises for all    to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

create policy tarifs_read   on tarifs_cycles for select to anon, authenticated using (est_actif or is_super_admin());
create policy tarifs_write  on tarifs_cycles for all    to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

create policy promo_read    on codes_promo for select to authenticated using (is_super_admin());
create policy promo_write   on codes_promo for all    to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

create policy roleperm_read  on role_permissions for select to authenticated using (true);
create policy roleperm_write on role_permissions for all    to authenticated using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

-- Écoles : lecture de SA ligne (même suspendue : page de renouvellement) ; aucune écriture directe
create policy tenants_read on tenants for select to authenticated
  using (id = current_tenant_id() or is_super_admin());
create policy tenant_cycles_read on tenant_cycles for select to authenticated
  using (tenant_id = current_tenant_id() or is_super_admin());

-- Profils : collègues de la même école ; modification de SON nom / téléphone uniquement (GRANT par colonnes plus bas)
create policy profiles_read on profiles for select to authenticated
  using (id = auth.uid() or tenant_id = current_tenant_id() or is_super_admin());
create policy profiles_update_self on profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Abonnements / notifications / audit : directeur (et comptable pour les abonnements) de l'école
create policy abonnements_read on abonnements for select to authenticated
  using (is_super_admin() or (tenant_id = current_tenant_id() and current_app_role() in ('DIRECTEUR', 'COMPTABLE')));
create policy notifications_read on notifications_logs for select to authenticated
  using (is_super_admin() or (tenant_id = current_tenant_id() and current_app_role() = 'DIRECTEUR'));
create policy audit_read on audit_logs for select to authenticated
  using (is_super_admin() or (tenant_id = current_tenant_id() and current_app_role() = 'DIRECTEUR'));

-- DONNÉES MÉTIER : isolation par école + école active + cycle valide + permission du rôle
-- Les super-admins n'ont volontairement PAS accès aux données pédagogiques des écoles.
create policy cycle_data_select on cycle_data for select to authenticated
  using (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut_acceder_collection(collection, false));
create policy cycle_data_insert on cycle_data for insert to authenticated
  with check (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut_acceder_collection(collection, true));
create policy cycle_data_update on cycle_data for update to authenticated
  using      (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut_acceder_collection(collection, true))
  with check (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut_acceder_collection(collection, true));
create policy cycle_data_delete on cycle_data for delete to authenticated
  using (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut_acceder_collection(collection, true));

-- ---------------------------------------------------------------------
-- 22. PRIVILÈGES (liste blanche) — on retire tout puis on accorde le strict nécessaire
-- ---------------------------------------------------------------------
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant usage on schema public to anon, authenticated;

-- Lectures (filtrées par RLS)
grant select on devises, pays_devises, tarifs_cycles to anon;
grant select on devises, pays_devises, tarifs_cycles, role_permissions, codes_promo, saas_settings,
                tenants, tenant_cycles, profiles, abonnements, notifications_logs, audit_logs to authenticated;
-- Écritures autorisées (toujours soumises à RLS)
grant select, insert, update, delete on cycle_data to authenticated;
grant update (nom_complet, telephone) on profiles to authenticated;
-- Back-office OWNER (la RLS vérifie le niveau)
grant insert, update, delete on devises, pays_devises, tarifs_cycles, codes_promo, role_permissions to authenticated;
grant update on saas_settings to authenticated;

-- Fonctions appelées par les politiques RLS (doivent être exécutables par les rôles clients)
grant execute on function is_super_admin(niveau_admin), current_tenant_id(), current_app_role(), maintenance_active(),
                           tenant_access(uuid, cycle_code), peut_acceder_collection(text, boolean) to anon, authenticated;
-- RPC publiques
grant execute on function get_public_config(), previsualiser_commande(cycle_code[], periode_facturation, text) to anon, authenticated;
-- RPC école connectée
grant execute on function get_mon_etat(), maj_mon_ecole(jsonb), maj_membre(uuid, role_app, boolean) to authenticated;
-- RPC super-admin (revérification interne dans chaque fonction)
grant execute on function admin_create_school(text, char, text, text, text, text, char, cycle_code[], statut_tenant, timestamptz, uuid, text),
                           admin_update_school(uuid, jsonb), admin_set_cycle(uuid, cycle_code, boolean, timestamptz),
                           admin_extend(uuid, integer, cycle_code, text), admin_suspend(uuid, text), admin_reactivate(uuid),
                           admin_archive(uuid, text), admin_unarchive(uuid), admin_delete_school(uuid, text),
                           admin_enregistrer_paiement_manuel(uuid, cycle_code[], periode_facturation, numeric, text, text),
                           admin_tableau_de_bord(), require_super_admin(niveau_admin) to authenticated;
-- Fonctions réservées au serveur (Edge Functions avec la clé service_role)
grant execute on function register_new_school(uuid, text, char, text, text, text, text, char, text, cycle_code[], text, text, text),
                           calculer_commande(cycle_code[], periode_facturation, text, uuid),
                           valider_paiement(uuid, text, jsonb), echouer_paiement(uuid, statut_paiement, jsonb),
                           appliquer_expirations(), generer_alertes(), marquer_notification(bigint, text, text),
                           recalculer_statut(uuid), rate_limit_hit(text, integer, interval),
                           log_audit(uuid, text, text, text, jsonb, text),
                           limite_comptes(uuid), limite_eleves(cycle_code) to service_role;
grant all on all tables in schema public to service_role;

-- ---------------------------------------------------------------------
-- 23. DONNÉES INITIALES (à adapter depuis le back-office / SQL Editor)
-- ---------------------------------------------------------------------
insert into devises(code, nom, symbole, decimales, taux_pour_1_xof) values
  ('XOF', 'Franc CFA (BCEAO)',  'FCFA', 0, 1),
  ('XAF', 'Franc CFA (BEAC)',   'FCFA', 0, 1),                  -- parité fixe 1 XOF = 1 XAF
  ('EUR', 'Euro',               '€',    2, 0.00152449),         -- parité fixe : 1 EUR = 655,957 XOF
  ('USD', 'Dollar américain',   '$',    2, 0.00170000),         -- INDICATIF : à tenir à jour
  ('GNF', 'Franc guinéen',      'GNF',  0, 14.50000000),        -- INDICATIF
  ('MAD', 'Dirham marocain',    'MAD',  2, 0.01650000),         -- INDICATIF
  ('CAD', 'Dollar canadien',    'CA$',  2, 0.00240000),         -- INDICATIF
  ('CHF', 'Franc suisse',       'CHF',  2, 0.00140000);         -- INDICATIF

insert into pays_devises(code_pays, nom, indicatif, devise, fuseau) values
  ('ML', 'Mali',                 '+223', 'XOF', 'Africa/Bamako'),
  ('SN', 'Sénégal',              '+221', 'XOF', 'Africa/Dakar'),
  ('CI', 'Côte d''Ivoire',       '+225', 'XOF', 'Africa/Abidjan'),
  ('BF', 'Burkina Faso',         '+226', 'XOF', 'Africa/Ouagadougou'),
  ('NE', 'Niger',                '+227', 'XOF', 'Africa/Niamey'),
  ('TG', 'Togo',                 '+228', 'XOF', 'Africa/Lome'),
  ('BJ', 'Bénin',                '+229', 'XOF', 'Africa/Porto-Novo'),
  ('GW', 'Guinée-Bissau',        '+245', 'XOF', 'Africa/Bissau'),
  ('GN', 'Guinée',               '+224', 'GNF', 'Africa/Conakry'),
  ('CM', 'Cameroun',             '+237', 'XAF', 'Africa/Douala'),
  ('GA', 'Gabon',                '+241', 'XAF', 'Africa/Libreville'),
  ('CG', 'Congo',                '+242', 'XAF', 'Africa/Brazzaville'),
  ('TD', 'Tchad',                '+235', 'XAF', 'Africa/Ndjamena'),
  ('CF', 'Centrafrique',         '+236', 'XAF', 'Africa/Bangui'),
  ('GQ', 'Guinée équatoriale',   '+240', 'XAF', 'Africa/Malabo'),
  ('MA', 'Maroc',                '+212', 'MAD', 'Africa/Casablanca'),
  ('FR', 'France',               '+33',  'EUR', 'Europe/Paris'),
  ('BE', 'Belgique',             '+32',  'EUR', 'Europe/Brussels'),
  ('CH', 'Suisse',               '+41',  'CHF', 'Europe/Zurich'),
  ('CA', 'Canada',               '+1',   'CAD', 'America/Toronto'),
  ('US', 'États-Unis',           '+1',   'USD', 'America/New_York');

-- Tarifs de DÉPART (FCFA) — valeurs d'exemple à modifier dans la table tarifs_cycles.
insert into tarifs_cycles(code, libelle, description, cycles_inclus, prix_mensuel, prix_trimestriel, prix_annuel,
                          max_eleves, max_comptes_personnel, commandable, ordre) values
  ('FONDAMENTAL', 'Fondamental', '1re à 9e année, DEF',                 '{FONDAMENTAL}',          15000,  40000, 150000, 800, 10, true,  10),
  ('LYCEE',       'Lycée',       '10e, 11e, Terminale, séries, Bac',    '{LYCEE}',                20000,  55000, 200000, 800, 10, true,  20),
  ('COMPLEXE',    'Pack Complexe', 'Fondamental + Lycée, vue consolidée', '{FONDAMENTAL,LYCEE}',  30000,  80000, 300000, null, 20, true,  30),
  ('PRO',         'Enseignement professionnel', 'Bientôt disponible',   '{PRO}',                      0,      0,      0, null, null, false, 40),
  ('UNIV',        'Université',  'Bientôt disponible',                  '{UNIV}',                     0,      0,      0, null, null, false, 50);

-- Matrice des permissions (modifiable depuis la table role_permissions)
insert into role_permissions(role, collection, can_read, can_write)
select p.role::role_app, p.collection, p.lec, p.ecr
from (values
  -- DIRECTEUR : tout
  ('DIRECTEUR','parametres',true,true),('DIRECTEUR','eleves',true,true),('DIRECTEUR','classes',true,true),
  ('DIRECTEUR','enseignants',true,true),('DIRECTEUR','matieres',true,true),('DIRECTEUR','edt',true,true),
  ('DIRECTEUR','presences',true,true),('DIRECTEUR','discipline',true,true),('DIRECTEUR','cahier',true,true),
  ('DIRECTEUR','notes',true,true),('DIRECTEUR','bulletins',true,true),('DIRECTEUR','examens',true,true),
  ('DIRECTEUR','finances',true,true),('DIRECTEUR','personnel',true,true),('DIRECTEUR','archives',true,true),
  ('DIRECTEUR','corbeille',true,true),
  -- COMPTABLE : finances et personnel (salaires) ; lecture élèves/classes
  ('COMPTABLE','parametres',true,false),('COMPTABLE','eleves',true,false),('COMPTABLE','classes',true,false),
  ('COMPTABLE','finances',true,true),('COMPTABLE','personnel',true,true),('COMPTABLE','archives',true,false),
  ('COMPTABLE','corbeille',true,true),
  -- CENSEUR : pédagogie complète, aucun accès aux finances
  ('CENSEUR','parametres',true,false),('CENSEUR','eleves',true,true),('CENSEUR','classes',true,true),
  ('CENSEUR','enseignants',true,false),('CENSEUR','matieres',true,true),('CENSEUR','edt',true,true),
  ('CENSEUR','presences',true,true),('CENSEUR','discipline',true,true),('CENSEUR','cahier',true,true),
  ('CENSEUR','notes',true,true),('CENSEUR','bulletins',true,true),('CENSEUR','examens',true,true),
  ('CENSEUR','archives',true,false),('CENSEUR','corbeille',true,true),
  -- ENSEIGNANT : saisie des présences, notes et cahier de textes
  ('ENSEIGNANT','eleves',true,false),('ENSEIGNANT','classes',true,false),('ENSEIGNANT','matieres',true,false),
  ('ENSEIGNANT','edt',true,false),('ENSEIGNANT','discipline',true,false),
  ('ENSEIGNANT','presences',true,true),('ENSEIGNANT','cahier',true,true),('ENSEIGNANT','notes',true,true)
) as p(role, collection, lec, ecr);

-- ---------------------------------------------------------------------
-- 24. PLANIFICATION QUOTIDIENNE (optionnel — à exécuter APRÈS déploiement des fonctions)
--     Activer les extensions pg_cron et pg_net (Dashboard > Database > Extensions), puis :
--
--   select vault.create_secret('<CRON_SECRET>', 'cron_secret');
--   select cron.schedule('daily-cron-checks', '0 6 * * *', $cron$
--     select net.http_post(
--       url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/daily-cron-checks',
--       headers := jsonb_build_object('Content-Type', 'application/json',
--                    'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
--       body    := '{}'::jsonb);
--   $cron$);
--
--   Premier super-admin (après création du compte dans Authentication > Users) :
--   insert into super_admins(user_id, email, niveau)
--   select id, email, 'OWNER' from auth.users where email = 'vous@exemple.com';
-- ---------------------------------------------------------------------
