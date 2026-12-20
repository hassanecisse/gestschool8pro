-- =====================================================================
-- 07 — LOT 2 : ajustements décidés avec le propriétaire du SaaS
--   • Accès propriétaire TOTAL et SANS TRACE CÔTÉ ÉCOLES : aucune notification, aucune ligne de journal
--     visible par une école, aucune anomalie ni blocage déclenché par une action d'un super-admin.
--     (La journalisation reste disponible côté propriétaire : lignes acteur = SUPER_ADMIN.)
--   • Protection du dernier directeur : retrait, désactivation, rétrogradation impossibles.
--   • Promotion / rétrogradation d'un directeur, libellés de cycles.
-- =====================================================================

-- 1. Les écoles ne voient JAMAIS les actions des super-admins dans leur journal
drop policy if exists audit_read on audit_logs;
create policy audit_read on audit_logs for select to authenticated
  using (is_super_admin()
         or (tenant_id = current_tenant_id() and acteur <> 'SUPER_ADMIN' and peut('journal', 'read')));

-- 2. Ouverture d'une école par le propriétaire : motif facultatif, aucune notification à l'école
create or replace function admin_ouvrir_ecole(p_tenant uuid, p_motif text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tenants;
begin
  perform require_super_admin('OWNER');
  select * into t from tenants where id = p_tenant;
  if not found then raise exception 'ECOLE_INTROUVABLE'; end if;
  perform log_audit_diff(p_tenant, 'ACCES_PROPRIETAIRE', 'tenants', p_tenant::text, null, jsonb_build_object('motif', p_motif));  -- visible propriétaire seulement
  return jsonb_build_object('id', t.id, 'nom_ecole', t.nom_ecole, 'statut', t.statut, 'pays', t.pays, 'devise', t.devise_affichage,
    'echelle_max', t.echelle_note_max, 'echelle_passage', t.echelle_note_passage, 'logo_path', t.logo_path,
    'cycles', (select coalesce(jsonb_agg(jsonb_build_object('cycle', c.cycle, 'libelle', c.libelle, 'est_actif', c.est_actif, 'expire_le', c.expire_le)), '[]') from tenant_cycles c where c.tenant_id = t.id));
end $$;

-- 3. Le contrôle interne ne s'applique pas aux super-admins : ni blocage, ni anomalie, ni notification
create or replace function est_super_admin_actuel() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (select 1 from super_admins where user_id = auth.uid());
$$;

do $mig$
declare v_def text;
begin
  select pg_get_functiondef('trg_cycle_data_controle()'::regprocedure) into v_def;
  if v_def not like '%est_super_admin_actuel%' then
    v_def := replace(v_def, E'begin\n  if tg_op = ''INSERT'' then',
      E'begin\n  if est_super_admin_actuel() then return coalesce(new, old); end if;   -- propriétaire : accès total, aucun contrôle ni trace côté école\n  if tg_op = ''INSERT'' then');
    execute v_def;
  end if;
end $mig$;

-- 4. Promotion / rétrogradation d'un directeur — le dernier directeur actif est protégé
create or replace function promouvoir_directeur(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur();
begin
  if not exists (select 1 from profiles where id = p_user and tenant_id = v_t and est_actif) then raise exception 'MEMBRE_INTROUVABLE'; end if;
  delete from permissions_utilisateur where user_id = p_user;
  update profiles set role = 'DIRECTEUR', role_id = null where id = p_user;
  perform log_audit_diff(v_t, 'DIRECTEUR_PROMU', 'profiles', p_user::text, null, jsonb_build_object('role', 'DIRECTEUR'));
end $$;

create or replace function retirer_directeur(p_user uuid, p_role_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur();
begin
  if not exists (select 1 from profiles where id = p_user and tenant_id = v_t and role = 'DIRECTEUR') then raise exception 'MEMBRE_INTROUVABLE'; end if;
  if not exists (select 1 from roles_ecole where id = p_role_id and tenant_id = v_t) then raise exception 'ROLE_INTROUVABLE'; end if;
  if not exists (select 1 from profiles where tenant_id = v_t and role = 'DIRECTEUR' and est_actif and id <> p_user) then
    raise exception 'DERNIER_DIRECTEUR: l''école doit conserver au moins un directeur actif';     -- (le déclencheur le garantit aussi)
  end if;
  update profiles set role = 'ENSEIGNANT', role_id = p_role_id where id = p_user;
  perform log_audit_diff(v_t, 'DIRECTEUR_RETIRE', 'profiles', p_user::text, jsonb_build_object('role', 'DIRECTEUR'), jsonb_build_object('role_id', p_role_id));
end $$;

-- maj_membre_v2 : un directeur ne change pas de rôle ici ; message clair pour le dernier directeur
create or replace function maj_membre_v2(p_user uuid, p_role_id uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur(); v_p profiles; v_avant jsonb;
begin
  select * into v_p from profiles where id = p_user and tenant_id = v_t;
  if not found then raise exception 'MEMBRE_INTROUVABLE'; end if;
  v_avant := jsonb_build_object('role_id', v_p.role_id, 'est_actif', v_p.est_actif);
  if v_p.role = 'DIRECTEUR' and v_p.est_actif and p_actif is false
     and not exists (select 1 from profiles where tenant_id = v_t and role = 'DIRECTEUR' and est_actif and id <> p_user) then
    raise exception 'DERNIER_DIRECTEUR: impossible de désactiver le dernier directeur actif';
  end if;
  if p_user = auth.uid() and p_actif is false then raise exception 'AUTO_DESACTIVATION_INTERDITE'; end if;
  if p_role_id is not null and not exists (select 1 from roles_ecole where id = p_role_id and tenant_id = v_t) then raise exception 'ROLE_INTROUVABLE'; end if;
  update profiles set role_id = case when role = 'DIRECTEUR' then null else coalesce(p_role_id, role_id) end, est_actif = coalesce(p_actif, est_actif) where id = p_user;
  perform log_audit_diff(v_t, 'MEMBRE_MODIFIE', 'profiles', p_user::text, v_avant, jsonb_build_object('role_id', p_role_id, 'est_actif', p_actif));
end $$;

-- 5. Libellé local d'un cycle (ex. « Primary », « Collège »)
create or replace function maj_libelle_cycle(p_cycle cycle_code, p_libelle text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  update tenant_cycles set libelle = nullif(trim(p_libelle), '') where tenant_id = v_t and cycle = p_cycle;
  if not found then raise exception 'CYCLE_INTROUVABLE'; end if;
end $$;

revoke execute on function promouvoir_directeur(uuid), retirer_directeur(uuid, uuid), maj_libelle_cycle(cycle_code, text), est_super_admin_actuel() from public, anon;
grant execute on function promouvoir_directeur(uuid), retirer_directeur(uuid, uuid), maj_libelle_cycle(cycle_code, text) to authenticated;

-- 6. get_mon_etat v2 : échelle de notation, logo, libellés de cycles, rôle sur mesure, coordonnées complètes
create or replace function get_mon_etat() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_p profiles; t tenants; s saas_settings; v_cycles jsonb; v_role text;
begin
  select * into s from saas_settings where id = 1;
  select * into v_p from profiles where id = auth.uid();
  if not found then
    return jsonb_build_object('connecte', auth.uid() is not null, 'super_admin', is_super_admin(),
                              'maintenance', s.mode_maintenance, 'maintenance_message', s.maintenance_message);
  end if;
  select * into t from tenants where id = v_p.tenant_id;
  select nom into v_role from roles_ecole where id = v_p.role_id;
  select coalesce(jsonb_agg(jsonb_build_object(
           'cycle', c.cycle, 'libelle', c.libelle, 'est_actif', c.est_actif, 'expire_le', c.expire_le,
           'jours_restants', greatest(0, ceil(extract(epoch from (c.expire_le - now())) / 86400)::int),
           'acces', tenant_access(t.id, c.cycle)) order by c.cycle), '[]'::jsonb)
    into v_cycles from tenant_cycles c where c.tenant_id = t.id;
  return jsonb_build_object(
    'connecte', true, 'super_admin', is_super_admin(),
    'profil', jsonb_build_object('id', v_p.id, 'nom_complet', v_p.nom_complet, 'role', v_p.role, 'role_id', v_p.role_id,
              'role_nom', case when v_p.role = 'DIRECTEUR' then 'Directeur' else coalesce(v_role, '') end, 'est_actif', v_p.est_actif),
    'ecole', jsonb_build_object('id', t.id, 'nom_ecole', t.nom_ecole, 'statut', t.statut, 'pays', t.pays, 'ville', t.ville,
              'adresse', t.adresse, 'telephone', t.telephone, 'email_contact', t.email_contact, 'langue', t.langue, 'fuseau', t.fuseau,
              'devise_affichage', t.devise_affichage, 'echelle_note_max', t.echelle_note_max, 'echelle_note_passage', t.echelle_note_passage,
              'logo_path', t.logo_path, 'essai_fin', t.essai_fin, 'motif_suspension', t.motif_suspension),
    'cycles', v_cycles,
    'acces_modules', tenant_access(t.id) and v_p.est_actif,
    'renouvellement_requis', t.statut in ('suspendu') or (t.statut = 'essai' and t.essai_fin <= now()),
    'limites', jsonb_build_object('comptes', null),
    'maintenance', s.mode_maintenance, 'maintenance_message', s.maintenance_message,
    'banniere', case when s.banniere_active then jsonb_build_object('texte', s.banniere_texte, 'type', s.banniere_type) end
  );
end $$;
