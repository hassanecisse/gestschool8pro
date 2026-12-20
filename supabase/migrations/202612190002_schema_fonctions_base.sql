-- ---------------------------------------------------------------------
-- 11. FONCTIONS UTILITAIRES (normalisation, identité, accès)
-- ---------------------------------------------------------------------

-- Normalise un e-mail pour l'anti-abus : minuscules, sans « +tag »,
-- et sans points pour gmail/googlemail (a.b@gmail.com = ab@gmail.com).
create or replace function normaliser_email(p_email text) returns text
language plpgsql immutable as $$
declare v_local text; v_dom text;
begin
  p_email := lower(trim(coalesce(p_email, '')));
  v_local := split_part(p_email, '@', 1);
  v_dom   := split_part(p_email, '@', 2);
  v_local := split_part(v_local, '+', 1);
  if v_dom in ('gmail.com', 'googlemail.com') then
    v_local := replace(v_local, '.', '');
    v_dom := 'gmail.com';
  end if;
  return v_local || '@' || v_dom;
end $$;

-- Normalise un téléphone : chiffres seuls, sans le préfixe international « 00 ».
create or replace function normaliser_telephone(p_tel text) returns text
language sql immutable as $$
  select regexp_replace(regexp_replace(coalesce(p_tel, ''), '\D', '', 'g'), '^00', '');
$$;

-- Est-ce que l'appelant est super-admin (niveau minimal demandé) ?
create or replace function is_super_admin(p_min niveau_admin default 'SUPPORT') returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from super_admins s
    where s.user_id = auth.uid()
      and (p_min = 'SUPPORT' or s.niveau = 'OWNER')
  );
$$;

create or replace function require_super_admin(p_min niveau_admin default 'SUPPORT') returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super_admin(p_min) then
    raise exception 'ACCES_REFUSE: droits super-admin (%) requis', p_min using errcode = '42501';
  end if;
end $$;

-- Tenant / rôle de l'utilisateur connecté (profil actif uniquement)
create or replace function current_tenant_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.tenant_id from profiles p where p.id = auth.uid() and p.est_actif;
$$;

create or replace function current_app_role() returns role_app
language sql stable security definer set search_path = public as $$
  select p.role from profiles p where p.id = auth.uid() and p.est_actif;
$$;

-- Réglages globaux (lecture interne)
create or replace function maintenance_active() returns boolean
language sql stable security definer set search_path = public as $$
  select mode_maintenance from saas_settings where id = 1;
$$;

-- ACCÈS À UN TENANT / CYCLE — fonction centrale utilisée par toutes les RLS.
--  • refusé en mode maintenance (sauf super-admin) ;
--  • refusé si l'école n'est ni « essai » ni « actif » (suspendu, archive) ;
--  • refusé si l'essai est dépassé ;
--  • si un cycle est demandé : le cycle doit être actif et non expiré
--    (délai de grâce paramétrable dans saas_settings).
create or replace function tenant_access(p_tenant uuid, p_cycle cycle_code default null) returns boolean
language sql stable security definer set search_path = public as $$
  select
    (not maintenance_active() or is_super_admin())
    and exists (
      select 1
      from tenants t, saas_settings s
      where t.id = p_tenant and s.id = 1
        and t.statut in ('essai', 'actif')
        and (t.statut <> 'essai' or t.essai_fin > now())
        and (
          p_cycle is null
          or exists (
            select 1 from tenant_cycles c
            where c.tenant_id = t.id and c.cycle = p_cycle and c.est_actif
              and c.expire_le + make_interval(days => s.delai_grace_jours) > now()
          )
        )
    );
$$;

-- L'utilisateur courant a-t-il le droit (lecture/écriture) sur une collection ?
create or replace function peut_acceder_collection(p_collection text, p_ecriture boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from role_permissions rp
    where rp.role = current_app_role()
      and rp.collection = p_collection
      and case when p_ecriture then rp.can_write else rp.can_read end
  );
$$;

-- Limite de comptes du personnel : somme des quotas des cycles actifs (NULL = illimité)
create or replace function limite_comptes(p_tenant uuid) returns integer
language plpgsql stable security definer set search_path = public as $$
declare v_total integer := 0; v_trouve boolean := false; r record;
begin
  for r in
    select tc.max_comptes_personnel as m
    from tenant_cycles c
    join tarifs_cycles tc on tc.cycles_inclus = array[c.cycle]::cycle_code[]
    where c.tenant_id = p_tenant and c.est_actif
  loop
    v_trouve := true;
    if r.m is null then return null; end if;
    v_total := v_total + r.m;
  end loop;
  return case when v_trouve then v_total else null end;
end $$;

-- Limite d'élèves d'un cycle (NULL = illimité)
create or replace function limite_eleves(p_cycle cycle_code) returns integer
language sql stable security definer set search_path = public as $$
  select max_eleves from tarifs_cycles where cycles_inclus = array[p_cycle]::cycle_code[] limit 1;
$$;

-- Anti-flood : retourne true si l'appel est autorisé, false s'il dépasse la limite.
create or replace function rate_limit_hit(p_cle text, p_max integer, p_fenetre interval) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  delete from rate_limits where hit_at < now() - interval '1 day';
  select count(*) into v_n from rate_limits where cle = p_cle and hit_at > now() - p_fenetre;
  if v_n >= p_max then return false; end if;
  insert into rate_limits(cle) values (p_cle);
  return true;
end $$;

-- Journal d'audit (jamais appelable depuis le navigateur)
create or replace function log_audit(
  p_tenant uuid, p_action text, p_entite text default null, p_entite_id text default null,
  p_details jsonb default '{}'::jsonb, p_acteur text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs(tenant_id, user_id, acteur, action, entite, entite_id, details)
  values (
    p_tenant, auth.uid(),
    coalesce(p_acteur, case when auth.uid() is null then 'SYSTEME'
                            when is_super_admin() then 'SUPER_ADMIN' else 'UTILISATEUR' end),
    p_action, p_entite, p_entite_id, coalesce(p_details, '{}'::jsonb)
  );
end $$;

-- ---------------------------------------------------------------------
-- 12. TRIGGERS D'INTÉGRITÉ
-- ---------------------------------------------------------------------

-- Tenants : normalisation e-mail/téléphone, horodatage
create or replace function trg_tenants_normalize() returns trigger
language plpgsql as $$
begin
  new.telephone_norm := normaliser_telephone(new.telephone);
  new.email_norm     := normaliser_email(new.email_contact);
  new.updated_at     := now();
  return new;
end $$;
create trigger tenants_normalize before insert or update on tenants
  for each row execute function trg_tenants_normalize();

create or replace function trg_touch() returns trigger
language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
create trigger tenant_cycles_touch before update on tenant_cycles for each row execute function trg_touch();
create trigger profiles_touch      before update on profiles      for each row execute function trg_touch();

-- Profils : tenant immuable + quota de comptes du personnel
create or replace function trg_profiles_limites() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim integer; v_n integer;
begin
  if tg_op = 'UPDATE' and new.tenant_id <> old.tenant_id then
    raise exception 'INTERDIT: un profil ne peut pas changer d''école';
  end if;
  if new.est_actif and (tg_op = 'INSERT' or not old.est_actif) then
    v_lim := limite_comptes(new.tenant_id);
    if v_lim is not null then
      select count(*) into v_n from profiles
       where tenant_id = new.tenant_id and est_actif and id <> new.id;
      if v_n + 1 > v_lim then
        raise exception 'LIMITE_COMPTES: quota de % comptes atteint pour cet abonnement', v_lim;
      end if;
    end if;
  end if;
  return new;
end $$;
create trigger profiles_limites before insert or update on profiles
  for each row execute function trg_profiles_limites();

-- Un tenant doit toujours conserver au moins un DIRECTEUR actif
create or replace function trg_profiles_dernier_directeur() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.role = 'DIRECTEUR' and old.est_actif
     and (tg_op = 'DELETE' or new.role <> 'DIRECTEUR' or not new.est_actif)
     and exists (select 1 from tenants where id = old.tenant_id)
     and not exists (select 1 from profiles
                      where tenant_id = old.tenant_id and role = 'DIRECTEUR' and est_actif and id <> old.id) then
    raise exception 'DERNIER_DIRECTEUR: l''école doit conserver au moins un directeur actif';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger profiles_dernier_directeur before update or delete on profiles
  for each row execute function trg_profiles_dernier_directeur();

-- Données métier : version, horodatage, auteur, quota d'élèves
create or replace function trg_cycle_data() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_lim integer; v_n integer;
begin
  if tg_op = 'UPDATE' then
    if new.tenant_id <> old.tenant_id or new.cycle <> old.cycle or new.collection <> old.collection then
      raise exception 'INTERDIT: clé de la collection immuable';
    end if;
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();

  -- Convention : la collection « eleves » est un tableau JSON, un élément = un élève
  if new.collection = 'eleves' and jsonb_typeof(new.payload) = 'array' then
    v_lim := limite_eleves(new.cycle);
    v_n   := jsonb_array_length(new.payload);
    if v_lim is not null and v_n > v_lim then
      raise exception 'LIMITE_ELEVES: % élèves maximum pour le cycle % (reçu : %)', v_lim, new.cycle, v_n;
    end if;
  end if;
  return new;
end $$;
create trigger cycle_data_bu before insert or update on cycle_data
  for each row execute function trg_cycle_data();

-- Audit : table append-only
create or replace function trg_audit_immuable() returns trigger
language plpgsql as $$
begin raise exception 'audit_logs est en lecture seule (append-only)'; end $$;
create trigger audit_no_update before update or delete on audit_logs
  for each row execute function trg_audit_immuable();
