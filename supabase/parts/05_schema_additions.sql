-- =====================================================================
-- 05 — AJOUTS FRONTEND (signalés dans le README)
-- RPC nécessaires à l'interface : équipe de l'école, utilisateurs d'une école,
-- contrôles quotidiens manuels, gestion des super-admins.
-- Toutes sont SECURITY DEFINER et revérifient les droits côté serveur.
-- =====================================================================

-- Équipe de l'école du DIRECTEUR connecté (avec e-mails issus de auth.users)
create or replace function mon_equipe() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom_complet', p.nom_complet, 'telephone', p.telephone,
            'role', p.role, 'est_actif', p.est_actif, 'email', u.email) order by p.created_at)
          from profiles p join auth.users u on u.id = p.id where p.tenant_id = v_t), '[]'::jsonb);
end $$;

-- Utilisateurs d'une école (super-admin, tous niveaux)
create or replace function admin_utilisateurs_ecole(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_super_admin('SUPPORT');
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom_complet', p.nom_complet, 'role', p.role,
            'est_actif', p.est_actif, 'email', u.email) order by p.created_at)
          from profiles p join auth.users u on u.id = p.id where p.tenant_id = p_tenant), '[]'::jsonb);
end $$;

-- Lancement manuel des contrôles quotidiens (expirations + alertes J-7/J-2)
create or replace function admin_lancer_controles() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_e jsonb; v_a jsonb;
begin
  perform require_super_admin('OWNER');
  v_e := appliquer_expirations(); v_a := generer_alertes();
  perform log_audit(null, 'CONTROLES_MANUELS', 'saas', null, jsonb_build_object('expirations', v_e, 'alertes', v_a));
  return jsonb_build_object('suspendues', coalesce((v_e->>'nb_suspendues')::int, 0), 'detail_suspendues', v_e->'suspendues', 'nouvelles_alertes', coalesce(jsonb_array_length(case when jsonb_typeof(v_a) = 'array' then v_a end), (v_a->>'nouvelles')::int, 0), 'detail_alertes', v_a);
end $$;

-- Super-admins (OWNER uniquement)
create or replace function admin_lister_super_admins() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  return coalesce((select jsonb_agg(to_jsonb(s) order by s.created_at) from super_admins s), '[]'::jsonb);
end $$;

-- Le compte doit déjà exister dans auth.users (invitation depuis le tableau de bord Supabase ou signUp).
create or replace function admin_ajouter_super_admin(p_email text, p_niveau niveau_admin) returns void
language plpgsql security definer set search_path = public as $$
declare v_u uuid;
begin
  perform require_super_admin('OWNER');
  select id into v_u from auth.users where lower(email) = lower(trim(p_email));
  if v_u is null then raise exception 'UTILISATEUR_INTROUVABLE (créez d''abord le compte dans Authentification)'; end if;
  if exists (select 1 from profiles where id = v_u) then raise exception 'COMPTE_ECOLE (ce compte appartient à une école)'; end if;
  insert into super_admins(user_id, email, niveau) values (v_u, lower(trim(p_email)), p_niveau)
    on conflict (user_id) do update set niveau = excluded.niveau;
  perform log_audit(null, 'SUPERADMIN_AJOUTE', 'super_admins', v_u::text, jsonb_build_object('email', p_email, 'niveau', p_niveau));
end $$;

create or replace function admin_niveau_super_admin(p_user uuid, p_niveau niveau_admin) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  if p_niveau <> 'OWNER' and (select count(*) from super_admins where niveau = 'OWNER' and user_id <> p_user) = 0 then
    raise exception 'DERNIER_OWNER (au moins un OWNER est requis)';
  end if;
  update super_admins set niveau = p_niveau where user_id = p_user;
  if not found then raise exception 'INTROUVABLE'; end if;
  perform log_audit(null, 'SUPERADMIN_NIVEAU', 'super_admins', p_user::text, jsonb_build_object('niveau', p_niveau));
end $$;

create or replace function admin_retirer_super_admin(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  if p_user = auth.uid() then raise exception 'AUTO_SUPPRESSION_INTERDITE'; end if;
  if (select niveau from super_admins where user_id = p_user) = 'OWNER'
     and (select count(*) from super_admins where niveau = 'OWNER' and user_id <> p_user) = 0 then
    raise exception 'DERNIER_OWNER (au moins un OWNER est requis)';
  end if;
  delete from super_admins where user_id = p_user;
  if not found then raise exception 'INTROUVABLE'; end if;
  perform log_audit(null, 'SUPERADMIN_RETIRE', 'super_admins', p_user::text, '{}'::jsonb);
end $$;

revoke execute on function mon_equipe(), admin_utilisateurs_ecole(uuid), admin_lancer_controles(), admin_lister_super_admins(),
  admin_ajouter_super_admin(text, niveau_admin), admin_niveau_super_admin(uuid, niveau_admin), admin_retirer_super_admin(uuid) from public, anon;
grant execute on function mon_equipe(), admin_utilisateurs_ecole(uuid), admin_lancer_controles(), admin_lister_super_admins(),
  admin_ajouter_super_admin(text, niveau_admin), admin_niveau_super_admin(uuid, niveau_admin), admin_retirer_super_admin(uuid) to authenticated;
