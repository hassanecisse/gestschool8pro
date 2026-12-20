-- ============================================================================
--  PARTIE 09 — Espace Super-Admin réservé (propriétaire superadmin0707@gmail.com)
--  * Un compte présent dans super_admins ne peut JAMAIS devenir membre d'une école
--    (profiles) : étanchéité totale entre l'espace Super-Admin et les écoles.
--  * Seuls les comptes listés dans super_admins ouvrent l'espace Super-Admin ;
--    aucune inscription automatique par e-mail (pas de détournement possible).
--  * proprietaire_configurer(email) : à exécuter UNE FOIS (SQL Editor, rôle postgres)
--    après avoir créé le compte dans Authentication > Users (ou via « Invite user »).
-- ============================================================================
create or replace function trg_profil_interdit_super_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from super_admins where user_id = new.id) then
    raise exception 'COMPTE_RESERVE' using hint = 'Ce compte appartient à l''administration de la plateforme';
  end if;
  return new;
end $$;
drop trigger if exists trg_profil_interdit_super_admin on profiles;
create trigger trg_profil_interdit_super_admin before insert or update of id on profiles
  for each row execute function trg_profil_interdit_super_admin();

-- Utilisable uniquement avec les droits postgres/service_role (jamais depuis l'application)
create or replace function proprietaire_configurer(p_email text default 'superadmin0707@gmail.com') returns text
language plpgsql security definer set search_path = public, auth as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(trim(p_email));
  if v_id is null then
    raise exception 'COMPTE_INTROUVABLE' using hint = 'Créez d''abord ce compte dans Authentication > Users (Add user, e-mail confirmé).';
  end if;
  if exists (select 1 from profiles where id = v_id) then
    raise exception 'COMPTE_ECOLE' using hint = 'Ce compte appartient déjà à une école : utilisez une autre adresse.';
  end if;
  insert into super_admins(user_id, email, niveau) values (v_id, lower(trim(p_email)), 'OWNER')
  on conflict (user_id) do update set niveau = 'OWNER', email = excluded.email;
  return 'OK : ' || lower(trim(p_email)) || ' est propriétaire (OWNER)';
end $$;
revoke all on function proprietaire_configurer(text) from public, anon, authenticated;
