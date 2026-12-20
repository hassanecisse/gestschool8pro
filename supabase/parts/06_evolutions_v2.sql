-- =====================================================================
-- 06 — ÉVOLUTIONS V2 (Lot 1 du plan d'exécution)
--   1. Ouverture internationale (pays, devise, échelle de notation, libellés de cycles)
--   2. Utilisateurs illimités + rôles sur mesure + permissions fines
--      (Lecture / Création / Modification / Suppression / Impression) par module et par utilisateur
--   3. Catalogue des modules regroupés en « applications » (App Switcher)
--   4. Logo d'école (Supabase Storage) pour les impressions
--   5. Contrôle interne : piste d'audit avant/après, verrous de période, approbations à deux
--      personnes (séparation des tâches), détection automatique d'anomalies
--   6. Notifications internes en temps réel (cloche)
--   7. Double authentification par code OTP (e-mail), appareils connus, alerte nouvel appareil
--   8. Accès complet du propriétaire (OWNER) aux données de toute école — TOUJOURS journalisé
--
-- Rappel de principe : tout est vérifié côté SERVEUR (RLS + fonctions SECURITY DEFINER).
-- Ce fichier s'exécute APRÈS 01..05 (il remplace quelques fonctions et politiques).
-- =====================================================================

-- Les nouveaux objets n'ont AUCUN droit par défaut (Supabase accorde tout par défaut : on l'annule)
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 1. INTERNATIONAL
-- ---------------------------------------------------------------------
alter table tenants
  add column if not exists echelle_note_max     numeric(6,2) not null default 20  check (echelle_note_max > 0),
  add column if not exists echelle_note_passage numeric(6,2) not null default 10  check (echelle_note_passage >= 0),
  add column if not exists logo_path            text;
alter table tenants drop constraint if exists tenants_echelle_coherente;
alter table tenants add  constraint tenants_echelle_coherente check (echelle_note_passage <= echelle_note_max);

-- Libellé local d'un cycle (ex. « Primary », « Collège », « High School »)
alter table tenant_cycles add column if not exists libelle text check (libelle is null or char_length(libelle) between 2 and 60);

-- Devises et pays supplémentaires (taux INDICATIFS pour l'affichage : à tenir à jour par le propriétaire)
insert into devises(code, nom, symbole, decimales, taux_pour_1_xof) values
  ('GBP', 'Livre sterling',        '£',    2, 0.00130000),
  ('NGN', 'Naira nigérian',        '₦',    2, 2.50000000),
  ('GHS', 'Cedi ghanéen',          'GH₵',  2, 0.02500000),
  ('DZD', 'Dinar algérien',        'DZD',  2, 0.22000000),
  ('TND', 'Dinar tunisien',        'TND',  3, 0.00510000),
  ('CDF', 'Franc congolais',       'CDF',  0, 4.60000000),
  ('RWF', 'Franc rwandais',        'RWF',  0, 2.30000000),
  ('MRU', 'Ouguiya mauritanien',   'MRU',  2, 0.06500000),
  ('EGP', 'Livre égyptienne',      'EGP',  2, 0.08000000)
on conflict (code) do nothing;

insert into pays_devises(code_pays, nom, indicatif, devise, fuseau) values
  ('FR', 'France',                 '+33',  'EUR', 'Europe/Paris'),
  ('BE', 'Belgique',               '+32',  'EUR', 'Europe/Brussels'),
  ('CH', 'Suisse',                 '+41',  'CHF', 'Europe/Zurich'),
  ('CA', 'Canada',                 '+1',   'CAD', 'America/Toronto'),
  ('US', 'États-Unis',             '+1',   'USD', 'America/New_York'),
  ('GB', 'Royaume-Uni',            '+44',  'GBP', 'Europe/London'),
  ('MA', 'Maroc',                  '+212', 'MAD', 'Africa/Casablanca'),
  ('DZ', 'Algérie',                '+213', 'DZD', 'Africa/Algiers'),
  ('TN', 'Tunisie',                '+216', 'TND', 'Africa/Tunis'),
  ('MR', 'Mauritanie',             '+222', 'MRU', 'Africa/Nouakchott'),
  ('NG', 'Nigéria',                '+234', 'NGN', 'Africa/Lagos'),
  ('GH', 'Ghana',                  '+233', 'GHS', 'Africa/Accra'),
  ('CD', 'RD Congo',               '+243', 'CDF', 'Africa/Kinshasa'),
  ('RW', 'Rwanda',                 '+250', 'RWF', 'Africa/Kigali'),
  ('EG', 'Égypte',                 '+20',  'EGP', 'Africa/Cairo')
on conflict (code_pays) do nothing;

-- Réglages régionaux de l'école (Directeur, ou permission « parametres » en modification)
-- NB : la devise de FACTURATION du SaaS reste celle de saas_settings (FedaPay) ; ceci règle l'affichage.
create or replace function maj_reglages_regionaux(p_devise char(3), p_echelle_max numeric, p_echelle_passage numeric)
returns void language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if not exists (select 1 from devises where code = upper(p_devise) and est_actif) then raise exception 'DEVISE_INCONNUE'; end if;
  if p_echelle_max is null or p_echelle_max <= 0 or p_echelle_passage < 0 or p_echelle_passage > p_echelle_max then
    raise exception 'ECHELLE_INVALIDE';
  end if;
  update tenants set devise_affichage = upper(p_devise), echelle_note_max = p_echelle_max,
         echelle_note_passage = p_echelle_passage where id = v_t;
end $$;

-- ---------------------------------------------------------------------
-- 2. CATALOGUE DES MODULES (regroupés en « applications » pour l'App Switcher)
-- ---------------------------------------------------------------------
create table if not exists modules_app (
  code         text primary key check (code ~ '^[a-z_]{2,40}$'),     -- = nom de collection cycle_data quand il y en a une
  application  text not null check (application in ('SCOLARITE','PEDAGOGIE','FINANCES','PERSONNEL','CONTROLE','PARAMETRES')),
  libelle      text not null,
  ordre        smallint not null default 0,
  est_actif    boolean not null default true
);
insert into modules_app(code, application, libelle, ordre) values
  ('eleves',          'SCOLARITE',  'Élèves',                        10),
  ('classes',         'SCOLARITE',  'Classes',                       20),
  ('presences',       'SCOLARITE',  'Présences',                     30),
  ('discipline',      'SCOLARITE',  'Discipline',                    40),
  ('cartes',          'SCOLARITE',  'Cartes scolaires',              50),
  ('communication',   'SCOLARITE',  'Communication',                 60),
  ('matieres',        'PEDAGOGIE',  'Matières',                      10),
  ('edt',             'PEDAGOGIE',  'Emplois du temps',              20),
  ('cahier',          'PEDAGOGIE',  'Cahier de textes',              30),
  ('notes',           'PEDAGOGIE',  'Saisie des notes',              40),
  ('bulletins',       'PEDAGOGIE',  'Bulletins et résultats',        50),
  ('examens',         'PEDAGOGIE',  'Examens',                       60),
  ('statistiques',    'PEDAGOGIE',  'Statistiques',                  70),
  ('finances',        'FINANCES',   'Frais et encaissements',        10),
  ('enseignants',     'PERSONNEL',  'Enseignants',                   10),
  ('personnel',       'PERSONNEL',  'Personnel et paie',             20),
  ('controle_interne','CONTROLE',   'Contrôle interne',              10),
  ('journal',         'CONTROLE',   'Piste d''audit',                20),
  ('parametres',      'PARAMETRES', 'Paramètres de l''école',        10),
  ('utilisateurs',    'PARAMETRES', 'Utilisateurs',                  20),
  ('roles',           'PARAMETRES', 'Rôles et permissions',          30),
  ('archives',        'PARAMETRES', 'Archives',                      40),
  ('corbeille',       'PARAMETRES', 'Sauvegardes et corbeille',      50)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------
-- 3. RÔLES SUR MESURE + PERMISSIONS FINES  (comptes illimités)
-- ---------------------------------------------------------------------
create table if not exists roles_ecole (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references tenants(id) on delete cascade,
  nom          text not null check (char_length(trim(nom)) between 2 and 60),
  description  text,
  code_modele  role_app,                       -- non nul : rôle issu d'un modèle d'origine
  created_by   uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create unique index if not exists roles_ecole_nom_uq on roles_ecole(tenant_id, lower(trim(nom)));

create table if not exists roles_permissions_ecole (
  role_id     uuid not null references roles_ecole(id) on delete cascade,
  module      text not null references modules_app(code),
  can_read    boolean not null default false,
  can_create  boolean not null default false,
  can_update  boolean not null default false,
  can_delete  boolean not null default false,
  can_print   boolean not null default false,
  primary key (role_id, module)
);

-- Exceptions par utilisateur : NULL = « hériter du rôle »
create table if not exists permissions_utilisateur (
  user_id     uuid not null references profiles(id) on delete cascade,
  tenant_id   uuid not null references tenants(id) on delete cascade,
  module      text not null references modules_app(code),
  can_read    boolean, can_create boolean, can_update boolean, can_delete boolean, can_print boolean,
  primary key (user_id, module)
);

alter table profiles add column if not exists role_id uuid references roles_ecole(id) on delete restrict;
create index if not exists profiles_role_idx on profiles(role_id);

-- Plus aucune limite de comptes : on neutralise le quota (la fonction subsiste pour compatibilité)
create or replace function limite_comptes(p_tenant uuid) returns integer
language sql stable security definer set search_path = public as $$ select null::integer $$;

create or replace function trg_profiles_limites() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.tenant_id <> old.tenant_id then
    raise exception 'INTERDIT: un profil ne peut pas changer d''école';
  end if;
  -- Un non-directeur reçoit automatiquement le rôle modèle correspondant à son ancien rôle « enum »
  if new.role_id is null and new.role <> 'DIRECTEUR' then
    select id into new.role_id from roles_ecole where tenant_id = new.tenant_id and code_modele = new.role limit 1;
  end if;
  if new.role_id is not null and not exists (select 1 from roles_ecole where id = new.role_id and tenant_id = new.tenant_id) then
    raise exception 'ROLE_INVALIDE: ce rôle n''appartient pas à cette école';
  end if;
  return new;
end $$;

-- Création des 3 rôles modèles d'une école (modifiables, supprimables s'ils ne sont pas utilisés)
create or replace function initialiser_roles_ecole(p_tenant uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_r role_app; v_id uuid;
begin
  foreach v_r in array array['COMPTABLE','CENSEUR','ENSEIGNANT']::role_app[] loop
    select id into v_id from roles_ecole where tenant_id = p_tenant and code_modele = v_r;
    if v_id is null then
      insert into roles_ecole(tenant_id, nom, description, code_modele)
      values (p_tenant, initcap(lower(v_r::text)), 'Rôle modèle ' || initcap(lower(v_r::text)), v_r) returning id into v_id;
      insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
      select v_id, m.code,
             coalesce(rp.can_read, false),
             coalesce(rp.can_write, false), coalesce(rp.can_write, false),
             coalesce(rp.can_write, false) and v_r <> 'ENSEIGNANT',      -- l'enseignant ne supprime pas par défaut
             coalesce(rp.can_read, false)
        from modules_app m
        left join role_permissions rp on rp.role = v_r and rp.collection = m.code;
    end if;
  end loop;
end $$;

create or replace function trg_tenants_init() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform initialiser_roles_ecole(new.id);
  perform initialiser_regles_controle(new.id);
  return new;
end $$;

-- Permission effective d'un utilisateur : DIRECTEUR = tout ; sinon exception utilisateur, sinon rôle, sinon refus
create or replace function peut_user(p_user uuid, p_module text, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case when p.role = 'DIRECTEUR' then true else coalesce(
      case p_action when 'read' then pu.can_read when 'create' then pu.can_create when 'update' then pu.can_update
                    when 'delete' then pu.can_delete when 'print' then pu.can_print end,
      case p_action when 'read' then rp.can_read when 'create' then rp.can_create when 'update' then rp.can_update
                    when 'delete' then rp.can_delete when 'print' then rp.can_print end,
      false) end
    from profiles p
    left join permissions_utilisateur pu on pu.user_id = p.id and pu.module = p_module
    left join roles_permissions_ecole rp on rp.role_id = p.role_id and rp.module = p_module
    where p.id = p_user and p.est_actif
  ), false);
$$;

create or replace function peut(p_module text, p_action text) returns boolean
language sql stable security definer set search_path = public as $$
  select current_tenant_id() is not null and peut_user(auth.uid(), p_module, p_action);
$$;

-- Ancienne fonction conservée : délègue à la nouvelle matrice
create or replace function peut_acceder_collection(p_collection text, p_ecriture boolean) returns boolean
language sql stable security definer set search_path = public as $$
  select case when p_ecriture then peut(p_collection, 'create') or peut(p_collection, 'update') or peut(p_collection, 'delete')
              else peut(p_collection, 'read') end;
$$;

-- Matrice effective de l'utilisateur connecté (sert à afficher tuiles, menus et boutons)
create or replace function mes_permissions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if current_tenant_id() is null then return '{}'::jsonb; end if;
  return coalesce((
    select jsonb_object_agg(m.code, jsonb_build_object(
      'application', m.application, 'libelle', m.libelle,
      'read',   peut_user(auth.uid(), m.code, 'read'),   'create', peut_user(auth.uid(), m.code, 'create'),
      'update', peut_user(auth.uid(), m.code, 'update'), 'delete', peut_user(auth.uid(), m.code, 'delete'),
      'print',  peut_user(auth.uid(), m.code, 'print')))
    from modules_app m where m.est_actif), '{}'::jsonb);
end $$;

-- --- Gestion des rôles (DIRECTEUR uniquement) -------------------------------
create or replace function exiger_directeur() returns uuid
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE: réservé au directeur' using errcode = '42501'; end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  return v_t;
end $$;

-- p_perms : { "notes": {"read":true,"create":true,"update":true,"delete":false,"print":true}, ... }
create or replace function creer_role(p_nom text, p_description text, p_perms jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur(); v_id uuid;
begin
  insert into roles_ecole(tenant_id, nom, description, created_by) values (v_t, trim(p_nom), p_description, auth.uid()) returning id into v_id;
  perform appliquer_perms_role(v_id, p_perms);
  perform log_audit_diff(v_t, 'ROLE_CREE', 'roles_ecole', v_id::text, null, jsonb_build_object('nom', p_nom, 'permissions', p_perms));
  return v_id;
exception when unique_violation then raise exception 'ROLE_EXISTANT: ce nom est déjà utilisé';
end $$;

create or replace function appliquer_perms_role(p_role uuid, p_perms jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v jsonb;
begin
  if p_perms is null then return; end if;
  for k, v in select * from jsonb_each(p_perms) loop
    if not exists (select 1 from modules_app where code = k) then raise exception 'MODULE_INCONNU: %', k; end if;
    insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
    values (p_role, k, coalesce((v->>'read')::boolean, false) or coalesce((v->>'create')::boolean, false) or coalesce((v->>'update')::boolean, false) or coalesce((v->>'delete')::boolean, false) or coalesce((v->>'print')::boolean, false),
            coalesce((v->>'create')::boolean, false), coalesce((v->>'update')::boolean, false),
            coalesce((v->>'delete')::boolean, false), coalesce((v->>'print')::boolean, false))
    on conflict (role_id, module) do update set can_read = excluded.can_read, can_create = excluded.can_create,
      can_update = excluded.can_update, can_delete = excluded.can_delete, can_print = excluded.can_print;
  end loop;
end $$;

create or replace function maj_role(p_role uuid, p_nom text, p_description text, p_perms jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur(); v_avant jsonb;
begin
  select to_jsonb(r) into v_avant from roles_ecole r where id = p_role and tenant_id = v_t;
  if v_avant is null then raise exception 'ROLE_INTROUVABLE'; end if;
  update roles_ecole set nom = coalesce(nullif(trim(p_nom), ''), nom), description = coalesce(p_description, description) where id = p_role;
  perform appliquer_perms_role(p_role, p_perms);
  perform log_audit_diff(v_t, 'ROLE_MODIFIE', 'roles_ecole', p_role::text, v_avant, jsonb_build_object('nom', p_nom, 'permissions', p_perms));
exception when unique_violation then raise exception 'ROLE_EXISTANT: ce nom est déjà utilisé';
end $$;

create or replace function supprimer_role(p_role uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur();
begin
  if exists (select 1 from profiles where role_id = p_role) then raise exception 'ROLE_UTILISE: réaffectez d''abord les utilisateurs'; end if;
  delete from roles_ecole where id = p_role and tenant_id = v_t;
  if not found then raise exception 'ROLE_INTROUVABLE'; end if;
  perform log_audit_diff(v_t, 'ROLE_SUPPRIME', 'roles_ecole', p_role::text, null, null);
end $$;

-- Affecter un rôle (et activer/désactiver) : remplace maj_membre
create or replace function maj_membre_v2(p_user uuid, p_role_id uuid, p_actif boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur(); v_avant jsonb;
begin
  select jsonb_build_object('role_id', role_id, 'est_actif', est_actif) into v_avant from profiles where id = p_user and tenant_id = v_t;
  if v_avant is null then raise exception 'MEMBRE_INTROUVABLE'; end if;
  if p_user = auth.uid() and (p_actif is false) then raise exception 'AUTO_DESACTIVATION_INTERDITE'; end if;
  if p_role_id is not null and not exists (select 1 from roles_ecole where id = p_role_id and tenant_id = v_t) then raise exception 'ROLE_INTROUVABLE'; end if;
  update profiles set role_id = case when role = 'DIRECTEUR' then role_id else p_role_id end, est_actif = coalesce(p_actif, est_actif) where id = p_user;
  perform log_audit_diff(v_t, 'MEMBRE_MODIFIE', 'profiles', p_user::text, v_avant, jsonb_build_object('role_id', p_role_id, 'est_actif', p_actif));
end $$;

-- Exceptions fines pour UN utilisateur. p_perms null => retour à l'héritage du rôle.
create or replace function definir_permissions_utilisateur(p_user uuid, p_perms jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := exiger_directeur(); k text; v jsonb; v_avant jsonb;
begin
  if not exists (select 1 from profiles where id = p_user and tenant_id = v_t and role <> 'DIRECTEUR') then raise exception 'MEMBRE_INTROUVABLE (ou directeur : permissions totales)'; end if;
  select coalesce(jsonb_agg(to_jsonb(x)), '[]') into v_avant from permissions_utilisateur x where user_id = p_user;
  delete from permissions_utilisateur where user_id = p_user;
  if p_perms is not null then
    for k, v in select * from jsonb_each(p_perms) loop
      if not exists (select 1 from modules_app where code = k) then raise exception 'MODULE_INCONNU: %', k; end if;
      insert into permissions_utilisateur(user_id, tenant_id, module, can_read, can_create, can_update, can_delete, can_print)
      values (p_user, v_t, k, (v->>'read')::boolean, (v->>'create')::boolean, (v->>'update')::boolean, (v->>'delete')::boolean, (v->>'print')::boolean);
    end loop;
  end if;
  perform log_audit_diff(v_t, 'PERMISSIONS_UTILISATEUR', 'permissions_utilisateur', p_user::text, v_avant, coalesce(p_perms, '{}'::jsonb));
end $$;

-- Remplace mon_equipe : ajoute role_id / nom du rôle / exceptions
create or replace function mon_equipe() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := exiger_directeur();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'nom_complet', p.nom_complet, 'telephone', p.telephone,
            'role', p.role, 'role_id', p.role_id, 'role_nom', case when p.role = 'DIRECTEUR' then 'Directeur' else r.nom end,
            'est_actif', p.est_actif, 'email', u.email,
            'exceptions', (select count(*) from permissions_utilisateur x where x.user_id = p.id)) order by p.created_at)
          from profiles p join auth.users u on u.id = p.id left join roles_ecole r on r.id = p.role_id
          where p.tenant_id = v_t), '[]'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- 4. NOTIFICATIONS INTERNES (cloche, temps réel via Supabase Realtime)
-- ---------------------------------------------------------------------
create table if not exists notifications_internes (
  id          bigint generated always as identity primary key,
  tenant_id   uuid references tenants(id) on delete cascade,      -- NULL = notification propriétaire (super-admin)
  user_id     uuid not null references auth.users(id) on delete cascade,
  niveau      text not null default 'INFO' check (niveau in ('INFO','SUCCES','ALERTE','CRITIQUE')),
  titre       text not null,
  message     text,
  lien        text,                                               -- ex. '#/app/a/CONTROLE/anomalies'
  lu_le       timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notif_int_user_idx on notifications_internes(user_id, lu_le, created_at desc);

-- Temps réel : la cloche s'abonne aux nouvelles lignes (Supabase Realtime respecte la RLS)
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'notifications_internes') then
    alter publication supabase_realtime add table notifications_internes;
  end if;
end $$;

-- Fan-out vers tous les utilisateurs de l'école qui ont la permission demandée (+ directeurs)
create or replace function notifier_equipe(p_tenant uuid, p_module text, p_niveau text, p_titre text, p_message text, p_lien text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into notifications_internes(tenant_id, user_id, niveau, titre, message, lien)
  select p_tenant, p.id, p_niveau, p_titre, p_message, p_lien
    from profiles p where p.tenant_id = p_tenant and p.est_actif and peut_user(p.id, p_module, 'read');
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function notifier_proprietaires(p_niveau text, p_titre text, p_message text, p_lien text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  insert into notifications_internes(tenant_id, user_id, niveau, titre, message, lien)
  select null, s.user_id, p_niveau, p_titre, p_message, p_lien from super_admins s;
  get diagnostics n = row_count;
  return n;
end $$;

create or replace function marquer_notifications_lues(p_ids bigint[] default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not session_2fa_ok() then raise exception 'DOUBLE_AUTHENTIFICATION_REQUISE'; end if;
  update notifications_internes set lu_le = now()
   where user_id = auth.uid() and lu_le is null and (p_ids is null or id = any(p_ids));
  get diagnostics n = row_count;
  return n;
end $$;

-- Nouvelle inscription => alerte propriétaires ; paiement reçu => propriétaires + directeur
create or replace function trg_notif_inscription() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notifier_proprietaires('INFO', 'Nouvelle école inscrite', new.nom_ecole || ' (' || new.pays || ', statut ' || new.statut || ')', '#/admin/ecoles');
  return new;
end $$;

create or replace function trg_notif_paiement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.statut = 'PAYE' and old.statut is distinct from 'PAYE' then
    perform notifier_proprietaires('SUCCES', 'Paiement reçu', new.montant::text || ' ' || coalesce(new.devise::text, ''), '#/admin/paiements');
    if new.tenant_id is not null then
      insert into notifications_internes(tenant_id, user_id, niveau, titre, message, lien)
      select new.tenant_id, p.id, 'SUCCES', 'Paiement confirmé', 'Votre abonnement a été prolongé.', '#/app/abonnement'
        from profiles p where p.tenant_id = new.tenant_id and p.role = 'DIRECTEUR' and p.est_actif;
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 5. DOUBLE AUTHENTIFICATION (OTP e-mail) — appliquée côté SERVEUR
--    Une session n'a AUCUN accès tant que son OTP n'est pas validé : current_tenant_id()
--    et is_super_admin() (donc toutes les RLS et RPC) renvoient « personne ».
-- ---------------------------------------------------------------------
alter table saas_settings
  add column if not exists otp_obligatoire        boolean  not null default false,   -- passer à TRUE au déploiement des Edge Functions OTP (Lot 4) : sinon personne ne pourrait se connecter
  add column if not exists otp_validite_minutes   smallint not null default 10 check (otp_validite_minutes between 3 and 60),
  add column if not exists otp_max_tentatives     smallint not null default 5  check (otp_max_tentatives between 3 and 10),
  add column if not exists session_2fa_heures     smallint not null default 12 check (session_2fa_heures between 1 and 168);

create table if not exists otp_codes (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  session_id  text not null,
  code_hash   text not null,                      -- HMAC(code) calculé par l'Edge Function ; jamais le code en clair
  expire_le   timestamptz not null,
  tentatives  smallint not null default 0,
  utilise     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists otp_user_idx on otp_codes(user_id, created_at desc);

create table if not exists sessions_2fa (
  user_id     uuid not null references auth.users(id) on delete cascade,
  session_id  text not null,
  verifie_le  timestamptz not null default now(),
  expire_le   timestamptz not null,
  primary key (user_id, session_id)
);

create table if not exists appareils_connus (
  user_id       uuid not null references auth.users(id) on delete cascade,
  empreinte     text not null,                    -- hash(identifiant d'appareil + navigateur) calculé côté Edge Function
  libelle       text,
  ip            text,
  premiere_vue  timestamptz not null default now(),
  derniere_vue  timestamptz not null default now(),
  primary key (user_id, empreinte)
);

create or replace function session_2fa_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when (select otp_obligatoire from saas_settings where id = 1) is not true then true
    else exists (select 1 from sessions_2fa s
                  where s.user_id = auth.uid()
                    and s.session_id = coalesce(auth.jwt() ->> 'session_id', '')
                    and s.expire_le > now())
  end;
$$;

-- >>> Les deux fonctions pivot des RLS exigent désormais la 2FA <<<
create or replace function is_super_admin(p_min niveau_admin default 'SUPPORT') returns boolean
language sql stable security definer set search_path = public as $$
  select session_2fa_ok() and exists (
    select 1 from super_admins s
    where s.user_id = auth.uid() and (p_min = 'SUPPORT' or s.niveau = 'OWNER'));
$$;

create or replace function current_tenant_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.tenant_id from profiles p where p.id = auth.uid() and p.est_actif and session_2fa_ok();
$$;

create or replace function current_app_role() returns role_app
language sql stable security definer set search_path = public as $$
  select p.role from profiles p where p.id = auth.uid() and p.est_actif and session_2fa_ok();
$$;

-- État de la 2FA pour la session courante (utilisable AVANT validation du code)
create or replace function etat_2fa() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'obligatoire', (select otp_obligatoire from saas_settings where id = 1),
    'verifiee', session_2fa_ok(),
    'email', (select email from auth.users where id = auth.uid()),
    'validite_minutes', (select otp_validite_minutes from saas_settings where id = 1));
$$;

-- Réservées aux Edge Functions (service_role)
create or replace function otp_emettre(p_user uuid, p_session text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s saas_settings; v_n integer; v_exp timestamptz;
begin
  select * into s from saas_settings where id = 1;
  select count(*) into v_n from otp_codes where user_id = p_user and created_at > now() - interval '10 minutes';
  if v_n >= 5 then return jsonb_build_object('ok', false, 'erreur', 'TROP_DE_DEMANDES'); end if;
  update otp_codes set utilise = true where user_id = p_user and session_id = p_session and not utilise;
  v_exp := now() + make_interval(mins => s.otp_validite_minutes);
  insert into otp_codes(user_id, session_id, code_hash, expire_le) values (p_user, p_session, p_hash, v_exp);
  return jsonb_build_object('ok', true, 'expire_le', v_exp);
end $$;

create or replace function otp_verifier(p_user uuid, p_session text, p_hash text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s saas_settings; c otp_codes;
begin
  select * into s from saas_settings where id = 1;
  select * into c from otp_codes where user_id = p_user and session_id = p_session and not utilise order by id desc limit 1 for update;
  if not found or c.expire_le <= now() then return jsonb_build_object('ok', false, 'erreur', 'CODE_EXPIRE'); end if;
  if c.tentatives >= s.otp_max_tentatives then
    update otp_codes set utilise = true where id = c.id;
    return jsonb_build_object('ok', false, 'erreur', 'TROP_ESSAIS');
  end if;
  if c.code_hash = p_hash then
    update otp_codes set utilise = true where id = c.id;
    insert into sessions_2fa(user_id, session_id, expire_le) values (p_user, p_session, now() + make_interval(hours => s.session_2fa_heures))
    on conflict (user_id, session_id) do update set verifie_le = now(), expire_le = excluded.expire_le;
    return jsonb_build_object('ok', true);
  end if;
  update otp_codes set tentatives = tentatives + 1 where id = c.id;
  return jsonb_build_object('ok', false, 'erreur', 'CODE_INCORRECT', 'restant', s.otp_max_tentatives - c.tentatives - 1);
end $$;

-- Renvoie TRUE si l'appareil est nouveau pour cet utilisateur
create or replace function appareil_enregistrer(p_user uuid, p_empreinte text, p_libelle text, p_ip text) returns boolean
language plpgsql security definer set search_path = public as $$
declare v_nouveau boolean;
begin
  insert into appareils_connus(user_id, empreinte, libelle, ip) values (p_user, p_empreinte, left(p_libelle, 200), left(p_ip, 64))
  on conflict (user_id, empreinte) do update set derniere_vue = now(), ip = excluded.ip
  returning (xmax = 0) into v_nouveau;
  return coalesce(v_nouveau, false);
end $$;

create or replace function purger_otp() returns void
language sql security definer set search_path = public as $$
  delete from otp_codes where created_at < now() - interval '1 day';
  delete from sessions_2fa where expire_le < now() - interval '1 day';
$$;

-- ---------------------------------------------------------------------
-- 6. PISTE D'AUDIT AVANT / APRÈS
-- ---------------------------------------------------------------------
alter table audit_logs add column if not exists avant jsonb, add column if not exists apres jsonb;

create or replace function log_audit_diff(p_tenant uuid, p_action text, p_entite text, p_entite_id text, p_avant jsonb, p_apres jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs(tenant_id, user_id, acteur, action, entite, entite_id, details, avant, apres)
  values (p_tenant, auth.uid(),
          case when auth.uid() is null then 'SYSTEME' when exists (select 1 from super_admins where user_id = auth.uid()) then 'SUPER_ADMIN' else 'UTILISATEUR' end,
          p_action, p_entite, p_entite_id, '{}'::jsonb, p_avant, p_apres);
end $$;

-- Impression tracée (appelée par l'interface avant d'ouvrir un document imprimable)
create or replace function journaliser_impression(p_module text, p_document text, p_ref text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not peut(p_module, 'print') then raise exception 'ACCES_REFUSE: impression non autorisée' using errcode = '42501'; end if;
  perform log_audit_diff(v_t, 'IMPRESSION', p_module, p_ref, null, jsonb_build_object('document', p_document));
end $$;

-- Audit générique des tables de configuration (changement = ligne avant/après, seulement les champs modifiés)
create or replace function trg_audit_config() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
        v_new jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
        v_av jsonb; v_ap jsonb; v_t uuid; v_id text;
begin
  v_t := coalesce((coalesce(v_new, v_old) ->> 'tenant_id')::uuid, case when tg_table_name = 'tenants' then (coalesce(v_new, v_old) ->> 'id')::uuid end);
  v_id := coalesce(v_new ->> 'id', v_old ->> 'id', v_new ->> 'user_id', v_old ->> 'user_id');
  if tg_op = 'UPDATE' then
    select jsonb_object_agg(k, v_old -> k), jsonb_object_agg(k, v_new -> k) into v_av, v_ap
      from jsonb_object_keys(v_new) k where (v_old -> k) is distinct from (v_new -> k) and k not in ('updated_at');
    if v_av is null then return new; end if;
  else v_av := v_old; v_ap := v_new; end if;
  perform log_audit_diff(v_t, upper(tg_table_name) || '_' || tg_op, tg_table_name, v_id, v_av, v_ap);
  return coalesce(new, old);
end $$;

-- ---------------------------------------------------------------------
-- 7. CONTRÔLE INTERNE
-- ---------------------------------------------------------------------
create table if not exists regles_controle (
  tenant_id  uuid not null references tenants(id) on delete cascade,
  code       text not null,
  actif      boolean not null default true,
  mode       text not null default 'DETECTER' check (mode in ('DETECTER','BLOQUER','APPROBATION')),
  seuil      numeric,
  primary key (tenant_id, code)
);

create table if not exists verrous_periodes (
  tenant_id     uuid not null,
  cycle         cycle_code not null,
  periode       text not null,
  verrouille_par uuid references auth.users(id) on delete set null,
  verrouille_le timestamptz not null default now(),
  primary key (tenant_id, cycle, periode),
  foreign key (tenant_id, cycle) references tenant_cycles(tenant_id, cycle) on delete cascade
);

create table if not exists approbations (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references tenants(id) on delete cascade,
  type          text not null check (type in ('ANNULATION_RECU','DEVERROUILLAGE','SUPPRESSION_ELEVE','REMISE_FRAIS','AUTRE')),
  cycle         cycle_code,
  cible         text,                                   -- identifiant de l'objet visé (reçu, période, élève…)
  motif         text not null check (char_length(trim(motif)) >= 5),
  demande_par   uuid not null references auth.users(id),
  demande_le    timestamptz not null default now(),
  statut        text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE','APPROUVEE','REFUSEE','EXECUTEE','EXPIREE')),
  decide_par    uuid references auth.users(id),
  decide_le     timestamptz,
  commentaire   text,
  -- SÉPARATION DES TÂCHES : celui qui demande ne peut jamais décider (règle des quatre yeux)
  constraint approbation_quatre_yeux check (decide_par is null or decide_par <> demande_par)
);
create index if not exists approb_tenant_idx on approbations(tenant_id, statut);

create table if not exists anomalies (
  id           bigint generated always as identity primary key,
  tenant_id    uuid not null references tenants(id) on delete cascade,
  cycle        cycle_code,
  type         text not null,
  gravite      text not null default 'MOYENNE' check (gravite in ('FAIBLE','MOYENNE','ELEVEE')),
  collection   text,
  cible        text,
  details      jsonb not null default '{}'::jsonb,
  auteur_id    uuid references auth.users(id) on delete set null,   -- celui dont l'action a déclenché l'anomalie
  cle_dedup    text,
  statut       text not null default 'NOUVELLE' check (statut in ('NOUVELLE','EN_REVUE','JUSTIFIEE','CONFIRMEE')),
  traite_par   uuid references auth.users(id) on delete set null,
  traite_le    timestamptz,
  commentaire  text,
  created_at   timestamptz not null default now()
);
create index if not exists anomalies_tenant_idx on anomalies(tenant_id, statut, created_at desc);
create unique index if not exists anomalies_dedup_uq on anomalies(tenant_id, type, cle_dedup) where cle_dedup is not null and statut in ('NOUVELLE','EN_REVUE');

create or replace function initialiser_regles_controle(p_tenant uuid) returns void
language sql security definer set search_path = public as $$
  insert into regles_controle(tenant_id, code, actif, mode, seuil) values
    (p_tenant, 'NOTE_VERROUILLEE',   true, 'DETECTER', null),
    (p_tenant, 'RECU_ANNULE',        true, 'DETECTER', null),
    (p_tenant, 'RECU_MODIFIE',       true, 'DETECTER', null),
    (p_tenant, 'RECU_SUPPRIME',      true, 'DETECTER', null),
    (p_tenant, 'SUPPRESSION_MASSIVE',true, 'DETECTER', 10),
    (p_tenant, 'ECART_CAISSE',       true, 'DETECTER', 0),
    (p_tenant, 'RUPTURE_SEQUENCE',   true, 'DETECTER', null)
  on conflict do nothing;
$$;

-- --- Outils de comparaison de collections JSON ------------------------------
-- Une collection peut être : un tableau d'objets, {items:[…]}, ou un objet {id: objet, …}
create or replace function jsonb_items(p jsonb) returns table(id text, item jsonb)
language plpgsql immutable as $$
begin
  if p is null then return; end if;
  if jsonb_typeof(p) = 'array' then
    return query select coalesce(e ->> 'id', o::text), e from jsonb_array_elements(p) with ordinality t(e, o) where jsonb_typeof(e) = 'object';
  elsif jsonb_typeof(p) = 'object' then
    if jsonb_typeof(p -> 'items') = 'array' then
      return query select * from jsonb_items(p -> 'items');
    else
      return query select key, value from jsonb_each(p) where jsonb_typeof(value) = 'object';
    end if;
  end if;
end $$;

create or replace function jsonb_diff_items(p_old jsonb, p_new jsonb) returns table(id text, nature text, avant jsonb, apres jsonb, ancien jsonb, nouveau jsonb)
language sql immutable as $$
  with o as (select * from jsonb_items(p_old)), n as (select * from jsonb_items(p_new))
  select coalesce(n.id, o.id),
         case when o.id is null then 'AJOUT' when n.id is null then 'SUPPRESSION' else 'MODIFICATION' end,
         case when o.id is not null and n.id is not null then
           (select coalesce(jsonb_object_agg(k, o.item -> k), '{}') from (select jsonb_object_keys(o.item) k union select jsonb_object_keys(n.item)) z where (o.item -> k) is distinct from (n.item -> k)) end,
         case when o.id is not null and n.id is not null then
           (select coalesce(jsonb_object_agg(k, n.item -> k), '{}') from (select jsonb_object_keys(o.item) k union select jsonb_object_keys(n.item)) z where (o.item -> k) is distinct from (n.item -> k)) end,
         o.item, n.item
    from o full join n on o.id = n.id
   where o.item is distinct from n.item;
$$;

create or replace function regle_controle(p_tenant uuid, p_code text) returns regles_controle
language sql stable security definer set search_path = public as $$
  select * from regles_controle where tenant_id = p_tenant and code = p_code;
$$;

create or replace function signaler_anomalie(p_tenant uuid, p_cycle cycle_code, p_type text, p_gravite text, p_collection text,
                                             p_cible text, p_details jsonb, p_dedup text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  insert into anomalies(tenant_id, cycle, type, gravite, collection, cible, details, auteur_id, cle_dedup)
  values (p_tenant, p_cycle, p_type, p_gravite, p_collection, p_cible, coalesce(p_details, '{}'), auth.uid(), p_dedup)
  on conflict do nothing returning id into v_id;
  if v_id is not null then
    perform notifier_equipe(p_tenant, 'controle_interne', case p_gravite when 'ELEVEE' then 'CRITIQUE' else 'ALERTE' end,
                            'Anomalie : ' || p_type, coalesce(p_details ->> 'resume', p_collection || ' ' || coalesce(p_cible, '')),
                            '#/app/a/CONTROLE/controle_interne');
  end if;
end $$;

-- Trigger principal : audit avant/après + détection d'anomalies sur les données métier
create or replace function trg_cycle_data_controle() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_old jsonb := case when tg_op = 'INSERT' then null else old.payload end;
        v_new jsonb := case when tg_op = 'DELETE' then null else new.payload end;
        v_t uuid := coalesce(new.tenant_id, old.tenant_id); v_c cycle_code := coalesce(new.cycle, old.cycle);
        v_col text := coalesce(new.collection, old.collection);
        r record; v_n_ajout int := 0; v_n_sup int := 0; v_n_mod int := 0;
        v_av jsonb := '[]'; v_ap jsonb := '[]'; v_k int := 0; rg regles_controle; v_per text; v_app uuid;
begin
  if tg_op = 'INSERT' then
    perform log_audit_diff(v_t, 'DONNEES_CREEES', v_col, v_c::text, null, jsonb_build_object('elements', (select count(*) from jsonb_items(v_new))));
    return new;
  end if;

  for r in select * from jsonb_diff_items(v_old, v_new) loop
    if r.nature = 'AJOUT' then v_n_ajout := v_n_ajout + 1; elsif r.nature = 'SUPPRESSION' then v_n_sup := v_n_sup + 1; else v_n_mod := v_n_mod + 1; end if;
    if v_k < 100 then
      v_av := v_av || jsonb_build_array(jsonb_build_object('id', r.id, 'nature', r.nature, 'valeurs', coalesce(r.avant, r.ancien)));
      v_ap := v_ap || jsonb_build_array(jsonb_build_object('id', r.id, 'nature', r.nature, 'valeurs', coalesce(r.apres, r.nouveau)));
      v_k := v_k + 1;
    end if;

    -- NOTES modifiées dans une période verrouillée
    if v_col = 'notes' and r.nature <> 'AJOUT' then
      v_per := coalesce(r.nouveau ->> 'periode', r.ancien ->> 'periode');
      if v_per is not null and exists (select 1 from verrous_periodes where tenant_id = v_t and cycle = v_c and periode = v_per) then
        rg := regle_controle(v_t, 'NOTE_VERROUILLEE');
        if rg.actif then
          if rg.mode in ('BLOQUER','APPROBATION') then raise exception 'PERIODE_VERROUILLEE: la période % est verrouillée', v_per using errcode = '42501'; end if;
          perform signaler_anomalie(v_t, v_c, 'NOTE_MODIFIEE_APRES_VERROUILLAGE', 'ELEVEE', v_col, r.id,
            jsonb_build_object('periode', v_per, 'avant', r.avant, 'apres', r.apres, 'resume', 'Note modifiée dans la période verrouillée ' || v_per),
            r.id || ':' || md5(coalesce(r.apres::text, '')));
        end if;
      end if;
    end if;

    -- REÇUS (collection finances : éléments de type « recu »)
    if v_col = 'finances' and coalesce(r.ancien ->> 'type', r.nouveau ->> 'type') = 'recu' then
      if r.nature = 'SUPPRESSION' then
        rg := regle_controle(v_t, 'RECU_SUPPRIME');
        if rg.actif then
          if rg.mode in ('BLOQUER','APPROBATION') then raise exception 'RECU_PROTEGE: un reçu ne peut pas être supprimé' using errcode = '42501'; end if;
          perform signaler_anomalie(v_t, v_c, 'RECU_SUPPRIME', 'ELEVEE', v_col, r.id, jsonb_build_object('recu', r.ancien, 'resume', 'Reçu supprimé : ' || coalesce(r.ancien ->> 'numero', r.id)), 'sup:' || r.id);
        end if;
      elsif r.nature = 'MODIFICATION' then
        if (coalesce((r.nouveau ->> 'annule')::boolean, false) or upper(coalesce(r.nouveau ->> 'statut', '')) = 'ANNULE')
           and not (coalesce((r.ancien ->> 'annule')::boolean, false) or upper(coalesce(r.ancien ->> 'statut', '')) = 'ANNULE') then
          rg := regle_controle(v_t, 'RECU_ANNULE');
          if rg.actif then
            if rg.mode = 'APPROBATION' then
              select id into v_app from approbations where tenant_id = v_t and type = 'ANNULATION_RECU' and cible = r.id and statut = 'APPROUVEE' order by decide_le desc limit 1 for update;
              if v_app is null then raise exception 'APPROBATION_REQUISE: l''annulation du reçu % exige l''accord d''une autre personne', coalesce(r.nouveau ->> 'numero', r.id) using errcode = '42501'; end if;
              update approbations set statut = 'EXECUTEE' where id = v_app;
            elsif rg.mode = 'BLOQUER' then
              raise exception 'RECU_PROTEGE: l''annulation de reçu est bloquée' using errcode = '42501';
            end if;
            perform signaler_anomalie(v_t, v_c, 'RECU_ANNULE', 'ELEVEE', v_col, r.id,
              jsonb_build_object('recu', r.nouveau, 'resume', 'Reçu annulé : ' || coalesce(r.nouveau ->> 'numero', r.id) || ' (' || coalesce(r.nouveau ->> 'montant', '?') || ')'), 'ann:' || r.id);
          end if;
        elsif r.avant ? 'montant' or r.avant ? 'numero' then
          rg := regle_controle(v_t, 'RECU_MODIFIE');
          if rg.actif then
            perform signaler_anomalie(v_t, v_c, 'RECU_MODIFIE', 'MOYENNE', v_col, r.id,
              jsonb_build_object('avant', r.avant, 'apres', r.apres, 'resume', 'Reçu modifié : ' || coalesce(r.nouveau ->> 'numero', r.id)), 'mod:' || r.id || ':' || md5(coalesce(r.apres::text, '')));
          end if;
        end if;
      end if;
    end if;
  end loop;

  if v_n_ajout + v_n_sup + v_n_mod = 0 then return new; end if;

  rg := regle_controle(v_t, 'SUPPRESSION_MASSIVE');
  if rg.actif and v_n_sup >= coalesce(rg.seuil, 10) then
    perform signaler_anomalie(v_t, v_c, 'SUPPRESSION_MASSIVE', 'ELEVEE', v_col, null,
      jsonb_build_object('supprimes', v_n_sup, 'resume', v_n_sup || ' éléments supprimés d''un coup dans ' || v_col), 'masse:' || v_col || ':' || to_char(now(), 'YYYYMMDDHH24MI'));
  end if;

  insert into audit_logs(tenant_id, user_id, acteur, action, entite, entite_id, details, avant, apres)
  values (v_t, auth.uid(), case when auth.uid() is null then 'SYSTEME' when exists (select 1 from super_admins where user_id = auth.uid()) then 'SUPER_ADMIN' else 'UTILISATEUR' end,
          'DONNEES_MODIFIEES', v_col, v_c::text,
          jsonb_build_object('cycle', v_c, 'ajoutes', v_n_ajout, 'supprimes', v_n_sup, 'modifies', v_n_mod, 'tronque', (v_n_ajout + v_n_sup + v_n_mod) > 100),
          v_av, v_ap);
  return new;
end $$;

-- Analyse périodique : ruptures de numérotation des reçus et écarts de caisse
create or replace function analyser_controle_interne(p_tenant uuid default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d record; r record; rg regles_controle; v_nb int := 0; v_manq text; v_nums int[];
begin
  for d in select tenant_id, cycle, payload from cycle_data where collection = 'finances' and (p_tenant is null or tenant_id = p_tenant) loop
    -- Ruptures de numérotation
    rg := regle_controle(d.tenant_id, 'RUPTURE_SEQUENCE');
    if rg.actif then
      select array_agg(distinct (item ->> 'numero')::int order by (item ->> 'numero')::int) into v_nums
        from jsonb_items(d.payload) where item ->> 'type' = 'recu' and (item ->> 'numero') ~ '^\d+$';
      if v_nums is not null and array_length(v_nums, 1) > 1 then
        select string_agg(g::text, ',') into v_manq from (
          select g from generate_series(v_nums[1], v_nums[array_length(v_nums, 1)]) g where g <> all(v_nums) limit 50) x;
        if v_manq is not null then
          perform signaler_anomalie(d.tenant_id, d.cycle, 'RUPTURE_SEQUENCE', 'MOYENNE', 'finances', null,
            jsonb_build_object('manquants', v_manq, 'resume', 'Numéros de reçus manquants : ' || v_manq), 'seq:' || md5(v_manq));
          v_nb := v_nb + 1;
        end if;
      end if;
    end if;
    -- Écarts de caisse (éléments de type cloture_caisse : theorique vs compte)
    rg := regle_controle(d.tenant_id, 'ECART_CAISSE');
    if rg.actif then
      for r in select id, item from jsonb_items(d.payload) where item ->> 'type' = 'cloture_caisse'
                  and (item ->> 'theorique') ~ '^-?\d+(\.\d+)?$' and (item ->> 'compte') ~ '^-?\d+(\.\d+)?$' loop
        if abs((r.item ->> 'compte')::numeric - (r.item ->> 'theorique')::numeric) > coalesce(rg.seuil, 0) then
          perform signaler_anomalie(d.tenant_id, d.cycle, 'ECART_CAISSE', 'ELEVEE', 'finances', r.id,
            jsonb_build_object('theorique', r.item ->> 'theorique', 'compte', r.item ->> 'compte',
              'resume', 'Écart de caisse de ' || ((r.item ->> 'compte')::numeric - (r.item ->> 'theorique')::numeric)::text), 'caisse:' || r.id);
          v_nb := v_nb + 1;
        end if;
      end loop;
    end if;
  end loop;
  return jsonb_build_object('anomalies_detectees', v_nb);
end $$;

create or replace function lancer_analyse_controle() returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not peut('controle_interne', 'update') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return analyser_controle_interne(v_t);
end $$;

-- --- Règles, anomalies, verrous, approbations (RPC) -------------------------
create or replace function maj_regle_controle(p_code text, p_actif boolean, p_mode text, p_seuil numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); v_av jsonb;
begin
  if v_t is null or not peut('controle_interne', 'update') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select to_jsonb(x) into v_av from regles_controle x where tenant_id = v_t and code = p_code;
  if v_av is null then raise exception 'REGLE_INCONNUE'; end if;
  update regles_controle set actif = p_actif, mode = p_mode, seuil = coalesce(p_seuil, seuil) where tenant_id = v_t and code = p_code;
  perform log_audit_diff(v_t, 'REGLE_CONTROLE_MODIFIEE', 'regles_controle', p_code, v_av, jsonb_build_object('actif', p_actif, 'mode', p_mode, 'seuil', p_seuil));
end $$;

create or replace function traiter_anomalie(p_id bigint, p_statut text, p_commentaire text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); a anomalies;
begin
  if v_t is null or not peut('controle_interne', 'update') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if p_statut not in ('EN_REVUE','JUSTIFIEE','CONFIRMEE') then raise exception 'STATUT_INVALIDE'; end if;
  select * into a from anomalies where id = p_id and tenant_id = v_t for update;
  if not found then raise exception 'ANOMALIE_INTROUVABLE'; end if;
  -- SÉPARATION DES TÂCHES : on ne clôture pas sa propre anomalie
  if p_statut in ('JUSTIFIEE','CONFIRMEE') and a.auteur_id = auth.uid() then
    raise exception 'SEPARATION_DES_TACHES: vous ne pouvez pas traiter une anomalie provoquée par vos propres actions' using errcode = '42501';
  end if;
  if p_statut in ('JUSTIFIEE','CONFIRMEE') and char_length(trim(coalesce(p_commentaire, ''))) < 5 then raise exception 'COMMENTAIRE_REQUIS'; end if;
  update anomalies set statut = p_statut, traite_par = auth.uid(), traite_le = now(), commentaire = p_commentaire where id = p_id;
  perform log_audit_diff(v_t, 'ANOMALIE_TRAITEE', 'anomalies', p_id::text, jsonb_build_object('statut', a.statut), jsonb_build_object('statut', p_statut, 'commentaire', p_commentaire));
end $$;

create or replace function verrouiller_periode(p_cycle cycle_code, p_periode text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not peut('controle_interne', 'update') or not tenant_access(v_t, p_cycle) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  insert into verrous_periodes(tenant_id, cycle, periode, verrouille_par) values (v_t, p_cycle, p_periode, auth.uid()) on conflict do nothing;
  perform log_audit_diff(v_t, 'PERIODE_VERROUILLEE', 'verrous_periodes', p_cycle || ':' || p_periode, null, jsonb_build_object('periode', p_periode));
end $$;

create or replace function demander_approbation(p_type text, p_cycle cycle_code, p_cible text, p_motif text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); v_id uuid;
begin
  if v_t is null or not tenant_access(v_t) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  insert into approbations(tenant_id, type, cycle, cible, motif, demande_par) values (v_t, p_type, p_cycle, p_cible, p_motif, auth.uid()) returning id into v_id;
  perform notifier_equipe(v_t, 'controle_interne', 'ALERTE', 'Approbation demandée : ' || p_type, p_motif, '#/app/a/CONTROLE/controle_interne');
  perform log_audit_diff(v_t, 'APPROBATION_DEMANDEE', 'approbations', v_id::text, null, jsonb_build_object('type', p_type, 'cible', p_cible, 'motif', p_motif));
  return v_id;
end $$;

create or replace function decider_approbation(p_id uuid, p_approuver boolean, p_commentaire text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); a approbations;
begin
  if v_t is null or not peut('controle_interne', 'update') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select * into a from approbations where id = p_id and tenant_id = v_t and statut = 'EN_ATTENTE' for update;
  if not found then raise exception 'DEMANDE_INTROUVABLE'; end if;
  if a.demande_par = auth.uid() then raise exception 'SEPARATION_DES_TACHES: vous ne pouvez pas approuver votre propre demande' using errcode = '42501'; end if;
  update approbations set statut = case when p_approuver then 'APPROUVEE' else 'REFUSEE' end, decide_par = auth.uid(), decide_le = now(), commentaire = p_commentaire where id = p_id;
  insert into notifications_internes(tenant_id, user_id, niveau, titre, message, lien)
  values (v_t, a.demande_par, case when p_approuver then 'SUCCES' else 'ALERTE' end,
          'Demande ' || case when p_approuver then 'approuvée' else 'refusée' end, a.type || ' — ' || coalesce(p_commentaire, ''), '#/app/a/CONTROLE/controle_interne');
  perform log_audit_diff(v_t, 'APPROBATION_DECIDEE', 'approbations', p_id::text, jsonb_build_object('statut', a.statut), jsonb_build_object('statut', case when p_approuver then 'APPROUVEE' else 'REFUSEE' end, 'commentaire', p_commentaire));
end $$;

create or replace function deverrouiller_periode(p_cycle cycle_code, p_periode text, p_approbation uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); a approbations;
begin
  if v_t is null or not peut('controle_interne', 'update') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select * into a from approbations where id = p_approbation and tenant_id = v_t and type = 'DEVERROUILLAGE' and statut = 'APPROUVEE'
                                      and cible = p_cycle || ':' || p_periode for update;
  if not found then raise exception 'APPROBATION_REQUISE: le déverrouillage exige l''accord d''une autre personne'; end if;
  delete from verrous_periodes where tenant_id = v_t and cycle = p_cycle and periode = p_periode;
  update approbations set statut = 'EXECUTEE' where id = a.id;
  perform log_audit_diff(v_t, 'PERIODE_DEVERROUILLEE', 'verrous_periodes', p_cycle || ':' || p_periode, jsonb_build_object('periode', p_periode), null);
end $$;

-- ---------------------------------------------------------------------
-- 8. LOGO D'ÉCOLE (Supabase Storage, bucket privé « logos-ecoles », chemin « <tenant_id>/logo.<ext> »)
-- ---------------------------------------------------------------------
create or replace function definir_logo(p_chemin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if p_chemin is not null and p_chemin !~ ('^' || v_t::text || '/logo\.(png|jpg|jpeg|webp)$') then raise exception 'CHEMIN_LOGO_INVALIDE'; end if;
  update tenants set logo_path = p_chemin where id = v_t;
end $$;

do $$
begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
    values ('logos-ecoles', 'logos-ecoles', false, 2097152, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do update set file_size_limit = 2097152, allowed_mime_types = array['image/png','image/jpeg','image/webp'], public = false;
    drop policy if exists logos_lecture  on storage.objects;
    drop policy if exists logos_ecriture on storage.objects;
    drop policy if exists logos_maj      on storage.objects;
    drop policy if exists logos_suppr    on storage.objects;
    -- lecture : membres de l'école + super-admins ; écriture : directeur ou permission « parametres » en modification
    create policy logos_lecture on storage.objects for select to authenticated
      using (bucket_id = 'logos-ecoles' and ((storage.foldername(name))[1] = current_tenant_id()::text or is_super_admin()));
    create policy logos_ecriture on storage.objects for insert to authenticated
      with check (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
                  and (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')));
    create policy logos_maj on storage.objects for update to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')));
    create policy logos_suppr on storage.objects for delete to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 9. ACCÈS COMPLET DU PROPRIÉTAIRE (OWNER) — toujours journalisé, l'école est informée
--    L'interface doit appeler admin_ouvrir_ecole() (motif obligatoire) avant d'afficher les données.
-- ---------------------------------------------------------------------
create or replace function admin_ouvrir_ecole(p_tenant uuid, p_motif text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare t tenants;
begin
  perform require_super_admin('OWNER');
  if char_length(trim(coalesce(p_motif, ''))) < 5 then raise exception 'MOTIF_REQUIS'; end if;
  select * into t from tenants where id = p_tenant;
  if not found then raise exception 'ECOLE_INTROUVABLE'; end if;
  perform log_audit_diff(p_tenant, 'ACCES_PROPRIETAIRE', 'tenants', p_tenant::text, null, jsonb_build_object('motif', p_motif));
  insert into notifications_internes(tenant_id, user_id, niveau, titre, message, lien)
  select p_tenant, p.id, 'INFO', 'Accès du support SaaS', 'Le propriétaire de la plateforme a ouvert votre espace. Motif : ' || p_motif, '#/app/a/CONTROLE/journal'
    from profiles p where p.tenant_id = p_tenant and p.role = 'DIRECTEUR' and p.est_actif;
  return jsonb_build_object('id', t.id, 'nom_ecole', t.nom_ecole, 'statut', t.statut, 'pays', t.pays, 'devise', t.devise_affichage,
    'echelle_max', t.echelle_note_max, 'echelle_passage', t.echelle_note_passage, 'logo_path', t.logo_path,
    'cycles', (select coalesce(jsonb_agg(jsonb_build_object('cycle', c.cycle, 'libelle', c.libelle, 'est_actif', c.est_actif, 'expire_le', c.expire_le)), '[]') from tenant_cycles c where c.tenant_id = t.id));
end $$;

-- ---------------------------------------------------------------------
-- 10. TRIGGERS
-- ---------------------------------------------------------------------
drop trigger if exists tenants_init on tenants;
create trigger tenants_init after insert on tenants for each row execute function trg_tenants_init();
drop trigger if exists tenants_notif on tenants;
create trigger tenants_notif after insert on tenants for each row execute function trg_notif_inscription();
drop trigger if exists abonnements_notif on abonnements;
create trigger abonnements_notif after update on abonnements for each row execute function trg_notif_paiement();

drop trigger if exists cycle_data_controle on cycle_data;
create trigger cycle_data_controle after insert or update or delete on cycle_data for each row execute function trg_cycle_data_controle();

drop trigger if exists profiles_audit on profiles;
create trigger profiles_audit after update or delete on profiles for each row execute function trg_audit_config();
drop trigger if exists roles_audit_perm on roles_permissions_ecole;
drop trigger if exists perm_user_audit on permissions_utilisateur;
drop trigger if exists tenants_audit on tenants;
create or replace function trg_audit_tenants() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (old.nom_ecole, old.pays, old.devise_affichage, old.echelle_note_max, old.echelle_note_passage, old.logo_path, old.telephone, old.email_contact)
     is distinct from (new.nom_ecole, new.pays, new.devise_affichage, new.echelle_note_max, new.echelle_note_passage, new.logo_path, new.telephone, new.email_contact) then
    perform log_audit_diff(new.id, 'ECOLE_PARAMETRES', 'tenants', new.id::text,
      jsonb_build_object('nom_ecole', old.nom_ecole, 'pays', old.pays, 'devise', old.devise_affichage, 'echelle_max', old.echelle_note_max, 'echelle_passage', old.echelle_note_passage, 'logo', old.logo_path),
      jsonb_build_object('nom_ecole', new.nom_ecole, 'pays', new.pays, 'devise', new.devise_affichage, 'echelle_max', new.echelle_note_max, 'echelle_passage', new.echelle_note_passage, 'logo', new.logo_path));
  end if;
  return new;
end $$;
create trigger tenants_audit after update on tenants for each row execute function trg_audit_tenants();

-- Rattrapage des écoles existantes
select initialiser_roles_ecole(id) from tenants;
select initialiser_regles_controle(id) from tenants;
update profiles p set role_id = r.id from roles_ecole r where r.tenant_id = p.tenant_id and r.code_modele = p.role and p.role <> 'DIRECTEUR' and p.role_id is null;

-- ---------------------------------------------------------------------
-- 11. RLS + POLITIQUES REMPLACÉES + PRIVILÈGES
-- ---------------------------------------------------------------------
alter table modules_app              enable row level security;
alter table roles_ecole              enable row level security;
alter table roles_permissions_ecole  enable row level security;
alter table permissions_utilisateur  enable row level security;
alter table notifications_internes   enable row level security;
alter table otp_codes                enable row level security;
alter table sessions_2fa             enable row level security;
alter table appareils_connus         enable row level security;
alter table regles_controle          enable row level security;
alter table verrous_periodes         enable row level security;
alter table approbations             enable row level security;
alter table anomalies                enable row level security;

create policy modules_read on modules_app for select to authenticated using (true);
create policy roles_read on roles_ecole for select to authenticated
  using ((tenant_id = current_tenant_id() and (current_app_role() = 'DIRECTEUR' or peut('roles', 'read') or id = (select role_id from profiles where id = auth.uid()))) or is_super_admin('OWNER'));
create policy rolesperm_read on roles_permissions_ecole for select to authenticated
  using (exists (select 1 from roles_ecole r where r.id = role_id and ((r.tenant_id = current_tenant_id() and (current_app_role() = 'DIRECTEUR' or peut('roles', 'read'))) or is_super_admin('OWNER'))));
create policy permuser_read on permissions_utilisateur for select to authenticated
  using ((tenant_id = current_tenant_id() and (current_app_role() = 'DIRECTEUR' or user_id = auth.uid())) or is_super_admin('OWNER'));
create policy notif_int_read on notifications_internes for select to authenticated using (user_id = auth.uid() and session_2fa_ok());
create policy regles_read on regles_controle for select to authenticated
  using ((tenant_id = current_tenant_id() and peut('controle_interne', 'read')) or is_super_admin('OWNER'));
create policy verrous_read on verrous_periodes for select to authenticated
  using ((tenant_id = current_tenant_id() and (peut('controle_interne', 'read') or peut('notes', 'read'))) or is_super_admin('OWNER'));
create policy approb_read on approbations for select to authenticated
  using ((tenant_id = current_tenant_id() and (peut('controle_interne', 'read') or demande_par = auth.uid())) or is_super_admin('OWNER'));
create policy anomalies_read on anomalies for select to authenticated
  using ((tenant_id = current_tenant_id() and peut('controle_interne', 'read')) or is_super_admin('OWNER'));
-- otp_codes, sessions_2fa, appareils_connus : aucune politique => inaccessibles au navigateur (service_role uniquement)

-- Journal d'audit : lisible avec la permission « journal » (le directeur l'a toujours)
drop policy if exists audit_read on audit_logs;
create policy audit_read on audit_logs for select to authenticated
  using (is_super_admin() or (tenant_id = current_tenant_id() and peut('journal', 'read')));

-- Données métier : permissions FINES par opération + accès complet du propriétaire (OWNER)
drop policy if exists cycle_data_select on cycle_data;
drop policy if exists cycle_data_insert on cycle_data;
drop policy if exists cycle_data_update on cycle_data;
drop policy if exists cycle_data_delete on cycle_data;
create policy cycle_data_select on cycle_data for select to authenticated
  using (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut(collection, 'read'));
create policy cycle_data_insert on cycle_data for insert to authenticated
  with check (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut(collection, 'create'));
create policy cycle_data_update on cycle_data for update to authenticated
  using      (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut(collection, 'update'))
  with check (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut(collection, 'update'));
create policy cycle_data_delete on cycle_data for delete to authenticated
  using (tenant_id = current_tenant_id() and tenant_access(tenant_id, cycle) and peut(collection, 'delete'));
create policy cycle_data_owner on cycle_data for all to authenticated
  using (is_super_admin('OWNER')) with check (is_super_admin('OWNER'));

-- Privilèges : lecture seule pour le navigateur sur les nouvelles tables (écritures via RPC)
revoke all on modules_app, roles_ecole, roles_permissions_ecole, permissions_utilisateur, notifications_internes, otp_codes, sessions_2fa,
              appareils_connus, regles_controle, verrous_periodes, approbations, anomalies from anon, authenticated;
grant select on modules_app, roles_ecole, roles_permissions_ecole, permissions_utilisateur, notifications_internes,
                regles_controle, verrous_periodes, approbations, anomalies to authenticated;
grant select on audit_logs to authenticated;

grant execute on function
  is_super_admin(niveau_admin), current_tenant_id(), current_app_role(), peut(text, text), session_2fa_ok(), etat_2fa(),
  peut_acceder_collection(text, boolean), mes_permissions(), maj_reglages_regionaux(char, numeric, numeric)
  to anon, authenticated;
grant execute on function
  creer_role(text, text, jsonb), maj_role(uuid, text, text, jsonb), supprimer_role(uuid), maj_membre_v2(uuid, uuid, boolean),
  definir_permissions_utilisateur(uuid, jsonb), mon_equipe(), marquer_notifications_lues(bigint[]), journaliser_impression(text, text, text),
  maj_regle_controle(text, boolean, text, numeric), traiter_anomalie(bigint, text, text), verrouiller_periode(cycle_code, text),
  demander_approbation(text, cycle_code, text, text), decider_approbation(uuid, boolean, text), deverrouiller_periode(cycle_code, text, uuid),
  lancer_analyse_controle(), definir_logo(text), admin_ouvrir_ecole(uuid, text)
  to authenticated;
grant execute on function
  otp_emettre(uuid, text, text), otp_verifier(uuid, text, text), appareil_enregistrer(uuid, text, text, text), purger_otp(),
  analyser_controle_interne(uuid), notifier_equipe(uuid, text, text, text, text, text), notifier_proprietaires(text, text, text, text)
  to service_role;
