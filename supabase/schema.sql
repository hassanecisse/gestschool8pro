-- =====================================================================
--  GESTION SCOLAIRE SaaS — schema.sql
--  Plateforme multi-tenant (Mali / espace OHADA) — Supabase + FedaPay
--
--  À exécuter UNE SEULE FOIS sur un projet Supabase vierge
--  (SQL Editor, ou `supabase db push` via une migration).
--
--  Principes de sécurité appliqués dans tout ce fichier :
--   1. Le navigateur (rôles `anon` / `authenticated`) n'a AUCUN droit
--      d'écriture direct sur les tables sensibles : tout passe par des
--      fonctions SECURITY DEFINER qui revalident l'identité, le rôle,
--      le statut de l'école et les limites d'abonnement.
--   2. La lecture est filtrée par RLS : une école ne voit que ses lignes.
--   3. L'accès aux données métier (cycle_data) est refusé par RLS dès que
--      l'école est suspendue/archivée, que le cycle a expiré, ou que le
--      mode maintenance est actif.
--   4. Les prix sont calculés UNIQUEMENT en SQL (calculer_commande).
--   5. Les fonctions sensibles ne sont exécutables que par `service_role`
--      (Edge Functions) ou par un super-admin vérifié dans `super_admins`.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 0. TYPES ÉNUMÉRÉS
-- ---------------------------------------------------------------------
create type cycle_code          as enum ('FONDAMENTAL', 'LYCEE', 'PRO', 'UNIV', 'PETITE_ENFANCE');
create type statut_tenant       as enum ('essai', 'actif', 'suspendu', 'archive');
create type role_app            as enum ('DIRECTEUR', 'COMPTABLE', 'CENSEUR', 'ENSEIGNANT');
create type niveau_admin        as enum ('OWNER', 'SUPPORT');
create type periode_facturation as enum ('MENSUEL', 'TRIMESTRIEL', 'ANNUEL');
create type statut_paiement     as enum ('EN_ATTENTE', 'PAYE', 'ECHOUE', 'ANNULE', 'REMBOURSE');
create type source_paiement     as enum ('FEDAPAY', 'MANUEL');
create type type_promo          as enum ('POURCENTAGE', 'MONTANT');

-- ---------------------------------------------------------------------
-- 1. SUPER-ADMINS (propriétaires du SaaS) — table verrouillée
--    Aucune policy, aucun GRANT : seul le serveur (SECURITY DEFINER) la lit.
--    Ajout d'un super-admin : INSERT manuel depuis le SQL Editor.
-- ---------------------------------------------------------------------
create table super_admins (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  email       text not null,
  niveau      niveau_admin not null default 'SUPPORT',
  created_at  timestamptz not null default now()
);
alter table super_admins enable row level security;
alter table super_admins force  row level security;

-- ---------------------------------------------------------------------
-- 2. PARAMÈTRES GLOBAUX (une seule ligne, modifiable sans code)
-- ---------------------------------------------------------------------
create table saas_settings (
  id                  smallint primary key default 1 check (id = 1),
  inscription_ouverte boolean  not null default true,
  essai_actif         boolean  not null default true,
  essai_duree_jours   integer  not null default 14 check (essai_duree_jours between 1 and 365),
  alerte_seuil_1      integer  not null default 7  check (alerte_seuil_1 > 0),   -- « J-7 »
  alerte_seuil_2      integer  not null default 2  check (alerte_seuil_2 > 0),   -- « J-2 »
  delai_grace_jours   integer  not null default 0  check (delai_grace_jours between 0 and 60),
  mode_maintenance    boolean  not null default false,
  maintenance_message text     not null default 'Maintenance en cours, merci de revenir dans quelques instants.',
  banniere_active     boolean  not null default false,
  banniere_texte      text     not null default '',
  banniere_type       text     not null default 'info' check (banniere_type in ('info','warning','danger','success')),
  devise_facturation  char(3)  not null default 'XOF',
  updated_at          timestamptz not null default now(),
  updated_by          uuid references auth.users(id) on delete set null,
  check (alerte_seuil_1 > alerte_seuil_2)
);
insert into saas_settings default values;

-- ---------------------------------------------------------------------
-- 3. RÉFÉRENTIELS PAYS / DEVISES (formulaire d'inscription multi-pays)
-- ---------------------------------------------------------------------
create table devises (
  code              char(3) primary key,
  nom               text not null,
  symbole           text not null,
  decimales         smallint not null default 0,
  -- Combien d'unités de cette devise pour 1 FCFA (XOF). INDICATIF (affichage).
  -- La facturation FedaPay se fait toujours dans saas_settings.devise_facturation.
  taux_pour_1_xof   numeric(18,8) not null check (taux_pour_1_xof > 0),
  est_actif         boolean not null default true
);

create table pays_devises (
  code_pays   char(2) primary key,          -- ISO 3166-1 alpha-2
  nom         text not null,
  indicatif   text not null,                -- ex. '+223'
  devise      char(3) not null references devises(code),
  fuseau      text not null default 'UTC',
  est_actif   boolean not null default true
);

-- ---------------------------------------------------------------------
-- 4. TARIFS PAR CYCLE (FCFA) & CODES PROMO
-- ---------------------------------------------------------------------
create table tarifs_cycles (
  code                    text primary key check (code ~ '^[A-Z_]{2,30}$'),
  libelle                 text not null,
  description             text not null default '',
  -- Cycles couverts : un cycle seul = {FONDAMENTAL} ; un pack = plusieurs.
  cycles_inclus           cycle_code[] not null check (cardinality(cycles_inclus) >= 1),
  prix_mensuel            numeric(14,0) not null default 0 check (prix_mensuel      >= 0),
  prix_trimestriel        numeric(14,0) not null default 0 check (prix_trimestriel  >= 0),
  prix_annuel             numeric(14,0) not null default 0 check (prix_annuel       >= 0),
  devise                  char(3) not null default 'XOF',
  max_eleves              integer check (max_eleves is null or max_eleves > 0),                         -- NULL = illimité
  max_comptes_personnel   integer check (max_comptes_personnel is null or max_comptes_personnel > 0),   -- NULL = illimité
  est_actif               boolean not null default true,    -- visible sur le site
  commandable             boolean not null default true,    -- false = « Bientôt disponible »
  ordre                   integer not null default 100
);

create table codes_promo (
  code                       text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,30}$'),
  description                text not null default '',
  type                       type_promo not null,
  valeur                     numeric(14,2) not null check (valeur > 0),
  debut                      timestamptz,
  fin                        timestamptz,
  max_utilisations           integer check (max_utilisations is null or max_utilisations > 0),
  nb_utilisations            integer not null default 0,
  cycles_applicables         cycle_code[],              -- NULL = tous
  periodes_applicables       periode_facturation[],     -- NULL = toutes
  premier_achat_seulement    boolean not null default false,
  une_fois_par_ecole         boolean not null default true,
  est_actif                  boolean not null default true,
  created_at                 timestamptz not null default now(),
  check (type <> 'POURCENTAGE' or valeur <= 100),
  check (fin is null or debut is null or fin > debut)
);

-- ---------------------------------------------------------------------
-- 5. TENANTS (écoles clientes)
-- ---------------------------------------------------------------------
create table tenants (
  id                    uuid primary key default gen_random_uuid(),
  nom_ecole             text not null check (char_length(trim(nom_ecole)) between 2 and 150),
  pays                  char(2) not null references pays_devises(code_pays),
  ville                 text,
  adresse               text,
  telephone             text not null,
  telephone_norm        text not null,                    -- calculé par trigger (chiffres seuls)
  email_contact         text not null,
  email_norm            text not null,                    -- calculé par trigger (anti-abus)
  devise_affichage      char(3) not null default 'XOF' references devises(code),
  langue                text not null default 'fr',
  fuseau                text not null default 'Africa/Bamako',
  statut                statut_tenant not null default 'essai',
  essai_debut           timestamptz,
  essai_fin             timestamptz,
  essai_consomme        boolean not null default false,
  suspendu_par_admin    boolean not null default false,   -- true : un paiement ne lève pas la suspension
  motif_suspension      text,
  archived_at           timestamptz,
  notes_internes        text,                             -- visible super-admins seulement (via RPC)
  created_by            uuid references auth.users(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (statut <> 'essai' or essai_fin is not null),
  check (statut <> 'archive' or archived_at is not null)
);
create index tenants_statut_idx on tenants(statut);
create index tenants_tel_idx    on tenants(telephone_norm);
create index tenants_email_idx  on tenants(email_norm);

-- Anti-abus : mémoire PERMANENTE des essais consommés (survit à la suppression d'une école)
create table essais_utilises (
  type        text not null check (type in ('TEL', 'EMAIL')),
  valeur_norm text not null,
  tenant_id   uuid,                                       -- pas de FK volontairement
  created_at  timestamptz not null default now(),
  primary key (type, valeur_norm)
);
alter table essais_utilises enable row level security;
alter table essais_utilises force  row level security;

create table rate_limits (
  cle     text not null,
  hit_at  timestamptz not null default now()
);
create index rate_limits_idx on rate_limits(cle, hit_at);
alter table rate_limits enable row level security;
alter table rate_limits force  row level security;

-- ---------------------------------------------------------------------
-- 6. CYCLES ACTIVÉS PAR ÉCOLE
-- ---------------------------------------------------------------------
create table tenant_cycles (
  tenant_id   uuid not null references tenants(id) on delete cascade,
  cycle       cycle_code not null,
  est_actif   boolean not null default true,
  expire_le   timestamptz not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  primary key (tenant_id, cycle)
);
create index tenant_cycles_expire_idx on tenant_cycles(expire_le) where est_actif;

-- ---------------------------------------------------------------------
-- 7. PROFILS UTILISATEURS (liés à auth.users)
-- ---------------------------------------------------------------------
create table profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  tenant_id    uuid not null references tenants(id) on delete cascade,
  nom_complet  text not null check (char_length(trim(nom_complet)) between 2 and 120),
  telephone    text,
  role         role_app not null default 'ENSEIGNANT',
  est_actif    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index profiles_tenant_idx on profiles(tenant_id);

-- ---------------------------------------------------------------------
-- 8. ABONNEMENTS (paiements FedaPay + manuels). Conservés si l'école est
--    supprimée (obligations comptables) : tenant_id passe à NULL.
-- ---------------------------------------------------------------------
create table abonnements (
  id                      uuid primary key default gen_random_uuid(),
  tenant_id               uuid references tenants(id) on delete set null,
  tenant_nom              text not null,                  -- copie figée pour l'historique
  tarif_codes             text[] not null,
  cycles                  cycle_code[] not null,
  periode                 periode_facturation not null,
  mois                    integer not null check (mois > 0),
  montant_brut            numeric(14,0) not null check (montant_brut >= 0),
  remise                  numeric(14,0) not null default 0 check (remise >= 0),
  montant                 numeric(14,0) not null check (montant >= 0),
  devise                  char(3) not null default 'XOF',
  promo_code              text references codes_promo(code) on delete set null,
  source                  source_paiement not null,
  statut                  statut_paiement not null default 'EN_ATTENTE',
  merchant_reference      text not null unique,           -- référence envoyée à FedaPay
  fedapay_transaction_id  text unique,
  paiement_url            text,
  reference_externe       text,                           -- n° de reçu manuel, etc.
  note                    text,
  payload_webhook         jsonb,
  created_by              uuid references auth.users(id) on delete set null,
  created_at              timestamptz not null default now(),
  paye_le                 timestamptz,
  debut_periode           timestamptz,
  fin_periode             timestamptz
);
create index abonnements_tenant_idx on abonnements(tenant_id, created_at desc);

-- ---------------------------------------------------------------------
-- 9. JOURNAUX : notifications & audit
-- ---------------------------------------------------------------------
create table notifications_logs (
  id            bigint generated always as identity primary key,
  tenant_id     uuid not null references tenants(id) on delete cascade,
  cycle         cycle_code,
  type          text not null check (type in ('ALERTE_1','ALERTE_2','EXPIRATION_CYCLE','SUSPENSION','PAIEMENT_RECU','BIENVENUE')),
  seuil_jours   integer,
  echeance      date,
  canal         text not null default 'EMAIL' check (canal in ('EMAIL','SMS','INAPP')),
  destinataire  text,
  statut        text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE','ENVOYE','ECHEC','IGNORE')),
  erreur        text,
  created_at    timestamptz not null default now(),
  envoye_le     timestamptz
);
-- Dédoublonnage : une même alerte n'est journalisée qu'une fois par échéance
-- (NULLS NOT DISTINCT : PostgreSQL 15+, disponible sur Supabase)
create unique index notifications_dedup_idx
  on notifications_logs(tenant_id, cycle, type, echeance) nulls not distinct;

create table audit_logs (
  id           bigint generated always as identity primary key,
  tenant_id    uuid,                                      -- pas de FK : l'historique survit à l'école
  user_id      uuid,
  acteur       text not null default 'UTILISATEUR' check (acteur in ('UTILISATEUR','SUPER_ADMIN','SYSTEME','WEBHOOK')),
  action       text not null,
  entite       text,
  entite_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index audit_tenant_idx on audit_logs(tenant_id, created_at desc);

-- ---------------------------------------------------------------------
-- 10. DONNÉES MÉTIER PAR CYCLE & PERMISSIONS PAR RÔLE
--     Une ligne = une « collection » (eleves, classes, notes, finances…)
--     d'un cycle d'une école. Le JSON reprend la structure de l'application
--     (une base par cycle). `version` sert au verrouillage optimiste.
-- ---------------------------------------------------------------------
create table role_permissions (
  role        role_app not null,
  collection  text not null check (collection ~ '^[a-z_]{2,40}$'),
  can_read    boolean not null default false,
  can_write   boolean not null default false,
  primary key (role, collection)
);

create table cycle_data (
  tenant_id   uuid not null,
  cycle       cycle_code not null,
  collection  text not null check (collection ~ '^[a-z_]{2,40}$'),
  payload     jsonb not null default '{}'::jsonb,
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references auth.users(id) on delete set null,
  primary key (tenant_id, cycle, collection),
  foreign key (tenant_id, cycle) references tenant_cycles(tenant_id, cycle) on delete cascade
);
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
-- ---------------------------------------------------------------------
-- 13. CALCUL DES PRIX — unique source de vérité (jamais côté navigateur)
-- ---------------------------------------------------------------------
create or replace function calculer_commande(
  p_cycles cycle_code[], p_periode periode_facturation,
  p_promo text default null, p_tenant uuid default null
) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_cycles cycle_code[];
  v_mois   integer;
  v_brut   numeric := 0;
  v_lignes jsonb := '[]'::jsonb;
  v_codes  text[] := '{}';
  v_tarif  tarifs_cycles;
  v_prix   numeric;
  v_c      cycle_code;
  v_promo  codes_promo;
  v_remise numeric := 0;
  v_montant numeric;
  v_devise char(3);
begin
  select array(select distinct c from unnest(coalesce(p_cycles, '{}')) c order by c) into v_cycles;
  if cardinality(v_cycles) = 0 then raise exception 'AUCUN_CYCLE: sélectionnez au moins un cycle'; end if;
  v_mois := case p_periode when 'MENSUEL' then 1 when 'TRIMESTRIEL' then 3 else 12 end;
  select devise_facturation into v_devise from saas_settings where id = 1;

  -- 1) Un pack correspond-il EXACTEMENT à la sélection ? (ex. Complexe = Fondamental + Lycée)
  select * into v_tarif from tarifs_cycles
   where est_actif and commandable and cardinality(cycles_inclus) > 1
     and cycles_inclus @> v_cycles and v_cycles @> cycles_inclus
   order by ordre limit 1;

  if found then
    v_prix := case p_periode when 'MENSUEL' then v_tarif.prix_mensuel
                             when 'TRIMESTRIEL' then v_tarif.prix_trimestriel else v_tarif.prix_annuel end;
    if v_prix <= 0 then raise exception 'TARIF_NON_CONFIGURE: % (%)', v_tarif.code, p_periode; end if;
    v_brut := v_prix; v_codes := array[v_tarif.code];
    v_lignes := jsonb_build_array(jsonb_build_object('code', v_tarif.code, 'libelle', v_tarif.libelle, 'prix', v_prix));
  else
    -- 2) Sinon : somme des tarifs de chaque cycle seul
    foreach v_c in array v_cycles loop
      select * into v_tarif from tarifs_cycles
       where est_actif and commandable and cycles_inclus = array[v_c]::cycle_code[] limit 1;
      if not found then raise exception 'CYCLE_NON_COMMANDABLE: % n''est pas encore disponible', v_c; end if;
      v_prix := case p_periode when 'MENSUEL' then v_tarif.prix_mensuel
                               when 'TRIMESTRIEL' then v_tarif.prix_trimestriel else v_tarif.prix_annuel end;
      if v_prix <= 0 then raise exception 'TARIF_NON_CONFIGURE: % (%)', v_tarif.code, p_periode; end if;
      v_brut := v_brut + v_prix; v_codes := v_codes || v_tarif.code;
      v_lignes := v_lignes || jsonb_build_object('code', v_tarif.code, 'libelle', v_tarif.libelle, 'prix', v_prix);
    end loop;
  end if;

  -- 3) Code promo
  if p_promo is not null and trim(p_promo) <> '' then
    select * into v_promo from codes_promo where code = upper(trim(p_promo)) and est_actif;
    if not found
       or (v_promo.debut is not null and v_promo.debut > now())
       or (v_promo.fin   is not null and v_promo.fin   < now())
       or (v_promo.max_utilisations is not null and v_promo.nb_utilisations >= v_promo.max_utilisations) then
      raise exception 'PROMO_INVALIDE: code inconnu, expiré ou épuisé';
    end if;
    if v_promo.cycles_applicables is not null and not (v_promo.cycles_applicables && v_cycles) then
      raise exception 'PROMO_NON_APPLICABLE: ce code ne concerne pas les cycles choisis';
    end if;
    if v_promo.periodes_applicables is not null and not (p_periode = any (v_promo.periodes_applicables)) then
      raise exception 'PROMO_NON_APPLICABLE: ce code ne concerne pas cette durée';
    end if;
    if p_tenant is not null then
      if v_promo.premier_achat_seulement
         and exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE') then
        raise exception 'PROMO_NON_ELIGIBLE: réservé au premier achat';
      end if;
      if v_promo.une_fois_par_ecole
         and exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE' and promo_code = v_promo.code) then
        raise exception 'PROMO_NON_ELIGIBLE: code déjà utilisé par cette école';
      end if;
    end if;
    v_remise := case v_promo.type when 'POURCENTAGE' then round(v_brut * v_promo.valeur / 100)
                                  else least(round(v_promo.valeur), v_brut) end;
  end if;

  v_montant := v_brut - v_remise;
  if v_montant < 100 then
    raise exception 'MONTANT_TROP_FAIBLE: le montant à payer doit être d''au moins 100 %', v_devise;
  end if;

  return jsonb_build_object(
    'cycles', to_jsonb(v_cycles), 'tarif_codes', to_jsonb(v_codes), 'lignes', v_lignes,
    'periode', p_periode, 'mois', v_mois, 'montant_brut', v_brut, 'remise', v_remise,
    'montant', v_montant, 'devise', v_devise, 'promo_code', upper(nullif(trim(coalesce(p_promo, '')), ''))
  );
end $$;

-- ---------------------------------------------------------------------
-- 14. STATUT D'UNE ÉCOLE — recalcul à partir des échéances
-- ---------------------------------------------------------------------
create or replace function recalculer_statut(p_tenant uuid) returns statut_tenant
language plpgsql security definer set search_path = public as $$
declare t tenants; v_grace integer; v_valide boolean; v_nouveau statut_tenant;
begin
  select * into t from tenants where id = p_tenant for update;
  if not found then return null; end if;
  if t.statut = 'archive' or t.suspendu_par_admin then return t.statut; end if;

  select delai_grace_jours into v_grace from saas_settings where id = 1;
  select exists (select 1 from tenant_cycles c
                  where c.tenant_id = p_tenant and c.est_actif
                    and c.expire_le + make_interval(days => v_grace) > now()) into v_valide;

  if not v_valide then
    v_nouveau := 'suspendu';
  elsif not exists (select 1 from abonnements where tenant_id = p_tenant and statut = 'PAYE')
        and t.essai_fin is not null and t.essai_fin > now() and t.essai_consomme then
    v_nouveau := 'essai';
  else
    v_nouveau := 'actif';
  end if;

  if v_nouveau <> t.statut then
    update tenants
       set statut = v_nouveau,
           motif_suspension = case when v_nouveau = 'suspendu' then 'ABONNEMENT_EXPIRE' else null end
     where id = p_tenant;
  end if;
  return v_nouveau;
end $$;

-- ---------------------------------------------------------------------
-- 15. INSCRIPTION D'UNE ÉCOLE (appelée UNIQUEMENT par l'Edge Function register-school)
-- ---------------------------------------------------------------------
create or replace function register_new_school(
  p_user_id        uuid,
  p_nom_ecole      text,
  p_pays           char(2),
  p_ville          text,
  p_adresse        text,
  p_telephone      text,          -- format international, ex. +22370000000
  p_email_contact  text,
  p_devise         char(3),
  p_nom_complet    text,          -- nom du directeur
  p_cycles         cycle_code[],
  p_mode           text,          -- 'ESSAI' ou 'PAYANT'
  p_langue         text default 'fr',
  p_fuseau         text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s            saas_settings;
  v_pays       pays_devises;
  v_cycles     cycle_code[];
  v_c          cycle_code;
  v_tel        text := normaliser_telephone(p_telephone);
  v_mail       text := normaliser_email(p_email_contact);
  v_tenant     uuid := gen_random_uuid();
  v_essai_ok   boolean := false;
  v_motif      text := null;
  v_fin        timestamptz;
begin
  select * into s from saas_settings where id = 1;
  if not s.inscription_ouverte then raise exception 'INSCRIPTIONS_FERMEES: les inscriptions sont temporairement fermées'; end if;
  if p_mode not in ('ESSAI', 'PAYANT') then raise exception 'MODE_INVALIDE'; end if;

  -- Validations de forme (le serveur ne fait jamais confiance au formulaire)
  if char_length(trim(coalesce(p_nom_ecole, ''))) < 2 then raise exception 'NOM_ECOLE_INVALIDE'; end if;
  if char_length(trim(coalesce(p_nom_complet, ''))) < 2 then raise exception 'NOM_DIRECTEUR_INVALIDE'; end if;
  if p_email_contact !~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$' then raise exception 'EMAIL_INVALIDE'; end if;
  if char_length(v_tel) not between 8 and 15 then raise exception 'TELEPHONE_INVALIDE: format international attendu'; end if;
  select * into v_pays from pays_devises where code_pays = upper(p_pays) and est_actif;
  if not found then raise exception 'PAYS_INVALIDE'; end if;
  perform 1 from devises where code = upper(p_devise) and est_actif;
  if not found then raise exception 'DEVISE_INVALIDE'; end if;
  if not exists (select 1 from auth.users where id = p_user_id) then raise exception 'UTILISATEUR_INTROUVABLE'; end if;
  if exists (select 1 from profiles where id = p_user_id) then raise exception 'UTILISATEUR_DEJA_RATTACHE'; end if;

  -- Cycles demandés : chacun doit être commandable (PRO / UNIV = bientôt disponibles)
  select array(select distinct c from unnest(coalesce(p_cycles, '{}')) c order by c) into v_cycles;
  if cardinality(v_cycles) = 0 then raise exception 'AUCUN_CYCLE'; end if;
  foreach v_c in array v_cycles loop
    if not exists (select 1 from tarifs_cycles
                    where est_actif and commandable and cycles_inclus = array[v_c]::cycle_code[]) then
      raise exception 'CYCLE_NON_COMMANDABLE: %', v_c;
    end if;
  end loop;

  -- ANTI-ABUS DE L'ESSAI GRATUIT : téléphone ET e-mail normalisés ne doivent jamais avoir servi
  if p_mode = 'ESSAI' then
    if not s.essai_actif then
      v_motif := 'ESSAI_DESACTIVE';
    elsif exists (select 1 from tenants where telephone_norm = v_tel or email_norm = v_mail) then
      v_motif := 'ECOLE_DEJA_INSCRITE';
    else
      begin
        insert into essais_utilises(type, valeur_norm, tenant_id) values ('TEL', v_tel, v_tenant);
        insert into essais_utilises(type, valeur_norm, tenant_id) values ('EMAIL', v_mail, v_tenant);
        v_essai_ok := true;
      exception when unique_violation then
        v_motif := 'ESSAI_DEJA_UTILISE';
        -- le sous-bloc est annulé : aucune trace partielle dans essais_utilises
      end;
    end if;
  end if;

  if v_essai_ok then
    v_fin := now() + make_interval(days => s.essai_duree_jours);
    insert into tenants(id, nom_ecole, pays, ville, adresse, telephone, email_contact, devise_affichage,
                        langue, fuseau, statut, essai_debut, essai_fin, essai_consomme, created_by)
    values (v_tenant, trim(p_nom_ecole), upper(p_pays), nullif(trim(p_ville), ''), nullif(trim(p_adresse), ''),
            trim(p_telephone), trim(p_email_contact), upper(p_devise), coalesce(p_langue, 'fr'),
            coalesce(p_fuseau, v_pays.fuseau), 'essai', now(), v_fin, true, p_user_id);
    foreach v_c in array v_cycles loop
      insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le) values (v_tenant, v_c, true, v_fin);
    end loop;
  else
    -- Commande payante : école créée mais verrouillée jusqu'au paiement (webhook FedaPay)
    insert into tenants(id, nom_ecole, pays, ville, adresse, telephone, email_contact, devise_affichage,
                        langue, fuseau, statut, motif_suspension, created_by)
    values (v_tenant, trim(p_nom_ecole), upper(p_pays), nullif(trim(p_ville), ''), nullif(trim(p_adresse), ''),
            trim(p_telephone), trim(p_email_contact), upper(p_devise), coalesce(p_langue, 'fr'),
            coalesce(p_fuseau, v_pays.fuseau), 'suspendu', 'EN_ATTENTE_PAIEMENT', p_user_id);
    foreach v_c in array v_cycles loop
      insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le) values (v_tenant, v_c, false, now());
    end loop;
  end if;

  insert into profiles(id, tenant_id, nom_complet, telephone, role, est_actif)
  values (p_user_id, v_tenant, trim(p_nom_complet), trim(p_telephone), 'DIRECTEUR', true);

  insert into notifications_logs(tenant_id, type, destinataire, canal)
  values (v_tenant, 'BIENVENUE', trim(p_email_contact), 'EMAIL');

  perform log_audit(v_tenant, 'ECOLE_INSCRITE', 'tenants', v_tenant::text,
    jsonb_build_object('mode', p_mode, 'essai_accorde', v_essai_ok, 'motif_refus_essai', v_motif,
                       'cycles', to_jsonb(v_cycles), 'pays', upper(p_pays)), 'SYSTEME');

  return jsonb_build_object(
    'tenant_id', v_tenant,
    'statut', case when v_essai_ok then 'essai' else 'suspendu' end,
    'essai_fin', v_fin,
    'paiement_requis', not v_essai_ok,
    'cycles', to_jsonb(v_cycles),
    'motif_refus_essai', v_motif
  );
end $$;

-- ---------------------------------------------------------------------
-- 16. PAIEMENTS : validation (webhook) — idempotente
-- ---------------------------------------------------------------------
create or replace function valider_paiement(p_abonnement uuid, p_transaction_id text, p_payload jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare a abonnements; v_c cycle_code; v_base timestamptz; v_fin_max timestamptz := null; v_new timestamptz; v_statut statut_tenant;
begin
  select * into a from abonnements where id = p_abonnement for update;
  if not found then raise exception 'ABONNEMENT_INTROUVABLE'; end if;
  if a.statut = 'PAYE' then
    return jsonb_build_object('deja_traite', true, 'fin_periode', a.fin_periode);   -- webhook rejoué : sans effet
  end if;
  if a.tenant_id is null then raise exception 'ECOLE_SUPPRIMEE'; end if;
  if not exists (select 1 from tenants where id = a.tenant_id) then raise exception 'ECOLE_INTROUVABLE'; end if;

  foreach v_c in array a.cycles loop
    select greatest(now(), case when est_actif then expire_le else now() end) into v_base
      from tenant_cycles where tenant_id = a.tenant_id and cycle = v_c;
    if not found then v_base := now(); end if;
    v_new := v_base + make_interval(months => a.mois);
    insert into tenant_cycles(tenant_id, cycle, est_actif, expire_le)
    values (a.tenant_id, v_c, true, v_new)
    on conflict (tenant_id, cycle) do update set est_actif = true, expire_le = excluded.expire_le;
    v_fin_max := greatest(coalesce(v_fin_max, v_new), v_new);
  end loop;

  update abonnements
     set statut = 'PAYE', paye_le = now(), fedapay_transaction_id = coalesce(p_transaction_id, fedapay_transaction_id),
         payload_webhook = p_payload, debut_periode = now(), fin_periode = v_fin_max
   where id = a.id;

  if a.promo_code is not null then
    update codes_promo set nb_utilisations = nb_utilisations + 1 where code = a.promo_code;
  end if;

  v_statut := recalculer_statut(a.tenant_id);

  insert into notifications_logs(tenant_id, type, destinataire, canal, echeance)
  select a.tenant_id, 'PAIEMENT_RECU', email_contact, 'EMAIL', current_date from tenants where id = a.tenant_id
  on conflict do nothing;

  perform log_audit(a.tenant_id, 'PAIEMENT_VALIDE', 'abonnements', a.id::text,
    jsonb_build_object('montant', a.montant, 'source', a.source, 'cycles', to_jsonb(a.cycles),
                       'fin_periode', v_fin_max, 'statut_ecole', v_statut), 'WEBHOOK');
  return jsonb_build_object('deja_traite', false, 'fin_periode', v_fin_max, 'statut_ecole', v_statut);
end $$;

create or replace function echouer_paiement(p_abonnement uuid, p_statut statut_paiement, p_payload jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_statut not in ('ECHOUE', 'ANNULE', 'REMBOURSE') then raise exception 'STATUT_INVALIDE'; end if;
  update abonnements set statut = p_statut, payload_webhook = p_payload
   where id = p_abonnement and statut = 'EN_ATTENTE';
  perform log_audit((select tenant_id from abonnements where id = p_abonnement), 'PAIEMENT_' || p_statut,
                    'abonnements', p_abonnement::text, '{}'::jsonb, 'WEBHOOK');
end $$;

-- ---------------------------------------------------------------------
-- 17. TÂCHES QUOTIDIENNES (appelées par l'Edge Function daily-cron-checks)
-- ---------------------------------------------------------------------

-- Suspend automatiquement les écoles dont plus aucun cycle n'est valide
-- et journalise l'expiration de chaque cycle (une seule fois).
create or replace function appliquer_expirations() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r record; v_avant statut_tenant; v_apres statut_tenant; v_susp jsonb := '[]'::jsonb; v_g integer;
begin
  select delai_grace_jours into v_g from saas_settings where id = 1;

  -- Cycles échus (journal « EXPIRATION_CYCLE »)
  insert into notifications_logs(tenant_id, cycle, type, echeance, canal, destinataire)
  select c.tenant_id, c.cycle, 'EXPIRATION_CYCLE', c.expire_le::date, 'EMAIL', t.email_contact
    from tenant_cycles c join tenants t on t.id = c.tenant_id
   where c.est_actif and c.expire_le + make_interval(days => v_g) <= now() and t.statut in ('essai', 'actif')
  on conflict do nothing;

  for r in select id, nom_ecole, email_contact, statut from tenants where statut in ('essai', 'actif') loop
    v_avant := r.statut;
    v_apres := recalculer_statut(r.id);
    if v_apres = 'suspendu' and v_avant <> 'suspendu' then
      insert into notifications_logs(tenant_id, type, echeance, canal, destinataire)
      values (r.id, 'SUSPENSION', current_date, 'EMAIL', r.email_contact) on conflict do nothing;
      perform log_audit(r.id, 'SUSPENSION_AUTO', 'tenants', r.id::text,
                        jsonb_build_object('motif', 'ABONNEMENT_EXPIRE', 'avant', v_avant), 'SYSTEME');
      v_susp := v_susp || jsonb_build_object('tenant_id', r.id, 'nom_ecole', r.nom_ecole);
    elsif v_apres <> v_avant then
      perform log_audit(r.id, 'STATUT_RECALCULE', 'tenants', r.id::text,
                        jsonb_build_object('avant', v_avant, 'apres', v_apres), 'SYSTEME');
    end if;
  end loop;
  return jsonb_build_object('suspendues', v_susp, 'nb_suspendues', jsonb_array_length(v_susp));
end $$;

-- Journalise les alertes J-7 / J-2 (seuils lus dans saas_settings). Retourne les NOUVELLES
-- alertes (dédoublonnées) afin que la fonction Edge puisse envoyer les e-mails.
create or replace function generer_alertes() returns jsonb
language plpgsql security definer set search_path = public as $$
declare s saas_settings; v_out jsonb;
begin
  select * into s from saas_settings where id = 1;
  with candidats as (
    select c.tenant_id, c.cycle, c.expire_le,
           ceil(extract(epoch from (c.expire_le - now())) / 86400)::int as jours,
           t.email_contact, t.nom_ecole
      from tenant_cycles c join tenants t on t.id = c.tenant_id
     where c.est_actif and t.statut in ('essai', 'actif')
       and c.expire_le > now() and c.expire_le <= now() + make_interval(days => s.alerte_seuil_1)
  ), choisis as (
    select *, case when jours <= s.alerte_seuil_2 then 'ALERTE_2' else 'ALERTE_1' end as type,
              case when jours <= s.alerte_seuil_2 then s.alerte_seuil_2 else s.alerte_seuil_1 end as seuil
      from candidats
  ), ins as (
    insert into notifications_logs(tenant_id, cycle, type, seuil_jours, echeance, canal, destinataire)
    select tenant_id, cycle, type, seuil, expire_le::date, 'EMAIL', email_contact from choisis
    on conflict do nothing
    returning id, tenant_id, cycle, type, seuil_jours, echeance, destinataire
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'log_id', i.id, 'tenant_id', i.tenant_id, 'nom_ecole', t.nom_ecole, 'cycle', i.cycle,
           'type', i.type, 'seuil_jours', i.seuil_jours, 'echeance', i.echeance, 'destinataire', i.destinataire)), '[]'::jsonb)
    into v_out
    from ins i join tenants t on t.id = i.tenant_id;
  return v_out;
end $$;

-- Marque le résultat d'envoi d'une notification
create or replace function marquer_notification(p_id bigint, p_statut text, p_erreur text default null) returns void
language sql security definer set search_path = public as $$
  update notifications_logs
     set statut = p_statut, erreur = p_erreur, envoye_le = case when p_statut = 'ENVOYE' then now() end
   where id = p_id;
$$;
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
    values ('logos-ecoles', 'logos-ecoles', false, 5242880, array['image/png','image/jpeg','image/webp'])
    on conflict (id) do update set file_size_limit = 5242880, allowed_mime_types = array['image/png','image/jpeg','image/webp'], public = false;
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
-- =====================================================================
-- Lot 3 — Cachet / signature du Directeur (facultatif), imprimé en bas des bulletins, reçus et attestations
-- Stockage : bucket privé « logos-ecoles », chemin « <tenant_id>/cachet.<ext> » ; réservé au Directeur.
-- =====================================================================
alter table tenants add column if not exists cachet_path text;

create or replace function definir_cachet(p_chemin text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE: réservé au directeur' using errcode = '42501'; end if;
  if p_chemin is not null and p_chemin !~ ('^' || v_t::text || '/cachet\.(png|jpg|jpeg|webp)$') then raise exception 'CHEMIN_CACHET_INVALIDE'; end if;
  update tenants set cachet_path = p_chemin where id = v_t;
end $$;
revoke execute on function definir_cachet(text) from public, anon;
grant execute on function definir_cachet(text) to authenticated;

-- Le fichier « cachet.* » ne peut être écrit que par un directeur (le logo reste ouvert à la permission « parametres »)
do $$
begin
  if to_regclass('storage.objects') is not null then
    drop policy if exists logos_ecriture on storage.objects;
    drop policy if exists logos_maj      on storage.objects;
    drop policy if exists logos_suppr    on storage.objects;
    create policy logos_ecriture on storage.objects for insert to authenticated
      with check (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
                  and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
    create policy logos_maj on storage.objects for update to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
    create policy logos_suppr on storage.objects for delete to authenticated
      using (bucket_id = 'logos-ecoles' and (storage.foldername(name))[1] = current_tenant_id()::text
             and (current_app_role() = 'DIRECTEUR' or (peut('parametres', 'update') and name !~ '/cachet\.')));
  end if;
end $$;

-- get_mon_etat : expose cachet_path (redéfinition par remplacement dans la définition courante)
do $$
declare d text;
begin
  select pg_get_functiondef('public.get_mon_etat()'::regprocedure) into d;
  if d not like '%cachet_path%' then
    d := replace(d, '''logo_path'', t.logo_path,', '''logo_path'', t.logo_path, ''cachet_path'', t.cachet_path,');
    execute d;
  end if;
end $$;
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
-- ============================================================================
--  PARTIE 10 — Lot 5 : « Ouvrir l'espace de l'école » (propriétaire, accès total, aucune trace côté école)
--  * support_etat(p_tenant)  : même forme que get_mon_etat(), avec un profil Directeur virtuel
--  * support_permissions()   : toutes les permissions à vrai
--  Réservées au niveau OWNER (is_super_admin exige la 2FA validée quand elle est active).
--  Aucune écriture d'audit visible de l'école : seule ACCES_PROPRIETAIRE (acteur SUPER_ADMIN) est tracée côté propriétaire.
-- ============================================================================
create or replace function support_etat(p_tenant uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t tenants; s saas_settings; v_cycles jsonb;
begin
  perform require_super_admin('OWNER');
  select * into s from saas_settings where id = 1;
  select * into t from tenants where id = p_tenant;
  if not found then raise exception 'ECOLE_INTROUVABLE'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'cycle', c.cycle, 'libelle', c.libelle, 'est_actif', c.est_actif, 'expire_le', c.expire_le,
           'jours_restants', greatest(0, ceil(extract(epoch from (c.expire_le - now())) / 86400)::int),
           'acces', true) order by c.cycle), '[]'::jsonb)
    into v_cycles from tenant_cycles c where c.tenant_id = t.id;
  return jsonb_build_object(
    'connecte', true, 'super_admin', true, 'support', true,
    'profil', jsonb_build_object('id', auth.uid(), 'nom_complet', 'Support GestSchool Pro', 'role', 'DIRECTEUR', 'role_id', null,
              'role_nom', 'Support (propriétaire)', 'est_actif', true),
    'ecole', jsonb_build_object('id', t.id, 'nom_ecole', t.nom_ecole, 'statut', t.statut, 'pays', t.pays, 'ville', t.ville,
              'adresse', t.adresse, 'telephone', t.telephone, 'email_contact', t.email_contact, 'langue', t.langue, 'fuseau', t.fuseau,
              'devise_affichage', t.devise_affichage, 'echelle_note_max', t.echelle_note_max, 'echelle_note_passage', t.echelle_note_passage,
              'logo_path', t.logo_path, 'cachet_path', t.cachet_path, 'essai_fin', t.essai_fin, 'motif_suspension', t.motif_suspension),
    'cycles', v_cycles, 'acces_modules', true, 'renouvellement_requis', false, 'limites', jsonb_build_object('comptes', null),
    'maintenance', false, 'maintenance_message', s.maintenance_message, 'banniere', null);
end $$;

create or replace function support_permissions() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  return coalesce((select jsonb_object_agg(m.code, jsonb_build_object('application', m.application, 'libelle', m.libelle,
            'read', true, 'create', true, 'update', true, 'delete', true, 'print', true)) from modules_app m where m.est_actif), '{}'::jsonb);
end $$;

revoke all on function support_etat(uuid), support_permissions() from public, anon;
grant execute on function support_etat(uuid), support_permissions() to authenticated;
-- ============================================================================
--  LOT 7 — Cycle Technique & Professionnel (PRO) commandable, onboarding 100 % international,
--  échelle de notation (nombre / lettres), périodes (trimestres / semestres).
--  Idempotent. N'altère aucune donnée existante. Le cycle UNIV reste dans l'énumération
--  (« Bientôt disponible ») : l'architecture est prête pour une mise à jour ultérieure.
-- ============================================================================

-- 1) Réglages pédagogiques de l'école
alter table tenants
  add column if not exists echelle_type text not null default 'NOMBRE',
  add column if not exists type_periode text not null default 'TRIMESTRE';
alter table tenants drop constraint if exists tenants_echelle_type_chk;
alter table tenants add  constraint tenants_echelle_type_chk check (echelle_type in ('NOMBRE','LETTRES'));
alter table tenants drop constraint if exists tenants_type_periode_chk;
alter table tenants add  constraint tenants_type_periode_chk check (type_periode in ('TRIMESTRE','SEMESTRE'));

create or replace function reglages_pedagogiques() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('echelle_type', t.echelle_type, 'type_periode', t.type_periode)
    from tenants t where t.id = current_tenant_id();
$$;

create or replace function maj_reglages_pedagogiques(p_echelle_type text, p_type_periode text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if p_echelle_type not in ('NOMBRE','LETTRES') or p_type_periode not in ('TRIMESTRE','SEMESTRE') then raise exception 'REGLAGE_INVALIDE'; end if;
  update tenants set echelle_type = p_echelle_type, type_periode = p_type_periode where id = v_t;
end $$;
grant execute on function reglages_pedagogiques(), maj_reglages_pedagogiques(text, text) to authenticated, service_role;

-- 2) Cycle PRO commandable + pack « 3 cycles » (les autres combinaisons = somme des cycles choisis)
update tarifs_cycles set libelle = 'Technique & Professionnel', description = 'CAP, BEP, BT, Bac Pro · théorie, TP et stages',
       prix_mensuel = 20000, prix_trimestriel = 55000, prix_annuel = 200000, max_eleves = 800, max_comptes_personnel = 10, commandable = true
 where code = 'PRO';
insert into tarifs_cycles(code, libelle, description, cycles_inclus, prix_mensuel, prix_trimestriel, prix_annuel, max_eleves, max_comptes_personnel, commandable, ordre)
values ('TRIPLE', 'Pack 3 cycles', 'Fondamental + Lycée + Technique & Professionnel', '{FONDAMENTAL,LYCEE,PRO}', 42000, 115000, 420000, null, 30, true, 35)
on conflict (code) do nothing;

-- 3) Devises et pays supplémentaires (taux INDICATIFS pour 1 FCFA, à tenir à jour)
insert into devises(code, nom, symbole, decimales, taux_pour_1_xof) values
  ('GBP','Livre sterling','£',2,0.00134),('NGN','Naira nigérian','₦',2,2.55),('GHS','Cedi ghanéen','GH₵',2,0.0265),
  ('DZD','Dinar algérien','DA',2,0.228),('TND','Dinar tunisien','DT',3,0.00528),('CDF','Franc congolais','FC',2,4.8),
  ('EGP','Livre égyptienne','E£',2,0.083),('MRU','Ouguiya mauritanien','UM',2,0.068),('GMD','Dalasi gambien','D',2,0.115),
  ('LRD','Dollar libérien','L$',2,0.31),('SLE','Leone sierra-léonais','Le',2,0.0385),('RWF','Franc rwandais','FRw',0,2.3),
  ('KES','Shilling kényan','KSh',2,0.22),('ZAR','Rand sud-africain','R',2,0.031),('MGA','Ariary malgache','Ar',0,7.7),
  ('BRL','Réal brésilien','R$',2,0.0092),('INR','Roupie indienne','₹',2,0.14),('CNY','Yuan renminbi','¥',2,0.0123),
  ('AED','Dirham des Émirats','AED',2,0.0062),('TRY','Livre turque','₺',2,0.058),('HTG','Gourde haïtienne','G',2,0.22),
  ('LBP','Livre libanaise','LL',0,152),('XPF','Franc CFP','F',0,0.182),('KMF','Franc comorien','CF',0,0.75),('DJF','Franc djiboutien','Fdj',0,0.30)
on conflict (code) do nothing;
insert into pays_devises(code_pays, nom, indicatif, devise, fuseau) values
  ('MR','Mauritanie','+222','MRU','Africa/Nouakchott'),('GM','Gambie','+220','GMD','Africa/Banjul'),('SL','Sierra Leone','+232','SLE','Africa/Freetown'),
  ('LR','Libéria','+231','LRD','Africa/Monrovia'),('GH','Ghana','+233','GHS','Africa/Accra'),('NG','Nigéria','+234','NGN','Africa/Lagos'),
  ('DZ','Algérie','+213','DZD','Africa/Algiers'),('TN','Tunisie','+216','TND','Africa/Tunis'),('EG','Égypte','+20','EGP','Africa/Cairo'),
  ('CD','RD Congo','+243','CDF','Africa/Kinshasa'),('RW','Rwanda','+250','RWF','Africa/Kigali'),('KE','Kenya','+254','KES','Africa/Nairobi'),
  ('ZA','Afrique du Sud','+27','ZAR','Africa/Johannesburg'),('MG','Madagascar','+261','MGA','Indian/Antananarivo'),('KM','Comores','+269','KMF','Indian/Comoro'),
  ('DJ','Djibouti','+253','DJF','Africa/Djibouti'),('GB','Royaume-Uni','+44','GBP','Europe/London'),('DE','Allemagne','+49','EUR','Europe/Berlin'),
  ('ES','Espagne','+34','EUR','Europe/Madrid'),('IT','Italie','+39','EUR','Europe/Rome'),('PT','Portugal','+351','EUR','Europe/Lisbon'),
  ('LU','Luxembourg','+352','EUR','Europe/Luxembourg'),('BR','Brésil','+55','BRL','America/Sao_Paulo'),('HT','Haïti','+509','HTG','America/Port-au-Prince'),
  ('IN','Inde','+91','INR','Asia/Kolkata'),('CN','Chine','+86','CNY','Asia/Shanghai'),('AE','Émirats arabes unis','+971','AED','Asia/Dubai'),
  ('TR','Turquie','+90','TRY','Europe/Istanbul'),('LB','Liban','+961','LBP','Asia/Beirut'),('NC','Nouvelle-Calédonie','+687','XPF','Pacific/Noumea'),
  ('PF','Polynésie française','+689','XPF','Pacific/Tahiti')
on conflict (code_pays) do nothing;
-- ============================================================================
--  LOT 7 — Historique des diffusions e-mail (Super-Admin). Idempotent.
-- ============================================================================
create table if not exists diffusions (
  id bigserial primary key,
  sujet text not null, message text not null, cible text not null default 'ACTIVES',
  nb_destinataires integer not null default 0, nb_envoyes integer not null default 0, nb_echecs integer not null default 0,
  par text, created_at timestamptz not null default now()
);
alter table diffusions enable row level security;   -- aucune politique : accès via la fonction ci-dessous et le service_role uniquement

create or replace function admin_lister_diffusions() returns setof diffusions
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_super_admin('SUPPORT') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return query select * from diffusions order by created_at desc limit 100;
end $$;
grant execute on function admin_lister_diffusions() to authenticated;
-- =====================================================================
-- LOT 8 — Accueil à 8 applications + nouveaux modules (finances, RH, services, portail, assistant)
-- Idempotent : ne supprime rien, ne recrée pas l'existant.
-- =====================================================================
alter table modules_app drop constraint if exists modules_app_application_check;
alter table modules_app add constraint modules_app_application_check
  check (application in ('TABLEAU','SCOLARITE','PEDAGOGIE','FINANCES','PERSONNEL','SERVICES','CONTROLE','PARAMETRES'));

-- Module existant déplacé (Archives appartient à Scolarité), « Communication » passe en Services (messagerie)
update modules_app set application = 'SCOLARITE', ordre = 90 where code = 'archives';
update modules_app set application = 'SERVICES', libelle = 'Messagerie', ordre = 50 where code = 'communication';
update modules_app set libelle = 'Personnel administratif' where code = 'personnel';
update modules_app set libelle = 'Frais et encaissements' where code = 'finances';

-- nouveaux modules  (code, application, libellé, ordre, module de référence pour les permissions initiales)
create temporary table _nm(code text, application text, libelle text, ordre smallint, ref text);
insert into _nm values
 ('tableau',       'TABLEAU',    'Tableau de bord & Assistant',        10, 'parametres'),
 ('inscriptions',  'SCOLARITE',  'Inscriptions et réinscriptions',     15, 'eleves'),
 ('passage',       'SCOLARITE',  'Passage en classe supérieure',       70, 'eleves'),
 ('documents',     'SCOLARITE',  'Documents officiels',                80, 'eleves'),
 ('stages',        'PEDAGOGIE',  'Stages professionnels',              65, 'examens'),
 ('remises',       'FINANCES',   'Remises, bourses et prises en charge',20,'finances'),
 ('depenses',      'FINANCES',   'Dépenses et trésorerie',             30, 'finances'),
 ('stocks',        'FINANCES',   'Stocks et fournitures',              40, 'finances'),
 ('compta',        'FINANCES',   'Comptabilité générale (V2)',         50, 'finances'),
 ('contrats',      'PERSONNEL',  'Contrats et dossiers RH',            30, 'personnel'),
 ('conges',        'PERSONNEL',  'Congés et absences',                 40, 'personnel'),
 ('pointage',      'PERSONNEL',  'Pointage des vacations',             50, 'personnel'),
 ('paie',          'PERSONNEL',  'Paie et bulletins de salaire',       60, 'personnel'),
 ('cantine',       'SERVICES',   'Cantine',                            10, 'eleves'),
 ('transport',     'SERVICES',   'Transport scolaire',                 20, 'eleves'),
 ('bibliotheque',  'SERVICES',   'Bibliothèque',                       30, 'eleves'),
 ('preinscriptions','SERVICES',  'Préinscriptions en ligne',           40, 'eleves'),
 ('portail',       'SERVICES',   'Portail Parents / Élèves',           60, 'eleves');

insert into modules_app(code, application, libelle, ordre) select code, application, libelle, ordre from _nm
on conflict (code) do nothing;

-- permissions de base par rôle modèle (copiées du module de référence)
insert into role_permissions(role, collection, can_read, can_write)
select rp.role, n.code, rp.can_read, rp.can_write from _nm n join role_permissions rp on rp.collection = n.ref
on conflict do nothing;

-- écoles existantes : rôles déjà créés reçoivent les mêmes droits que le module de référence
insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
select r.role_id, n.code, r.can_read, r.can_create, r.can_update, r.can_delete, r.can_print
  from _nm n join roles_permissions_ecole r on r.module = n.ref
on conflict do nothing;
drop table _nm;

-- =====================================================================
-- Accès publics contrôlés (sans compte) : préinscription en ligne et portail Parents / Élèves.
-- L'école est désignée par son identifiant ; aucune table n'est exposée : uniquement ces fonctions.
-- =====================================================================
create table if not exists portail_essais (
  tenant_id uuid not null, cle text not null, at timestamptz not null default now()
);
create index if not exists portail_essais_idx on portail_essais(tenant_id, cle, at);
alter table portail_essais enable row level security;
revoke all on portail_essais from anon, authenticated;

create or replace function _norm_tel(t text) returns text language sql immutable as $$ select right(regexp_replace(coalesce(t,''), '\D', '', 'g'), 8) $$;

create or replace function info_publique_ecole(p_tenant uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nom_ecole', t.nom_ecole,
           'cycles', coalesce((select jsonb_agg(c.cycle) from tenant_cycles c where c.tenant_id = t.id and tenant_access(t.id, c.cycle)), '[]'::jsonb))
    from tenants t where t.id = p_tenant and t.statut in ('actif','essai') $$;

create or replace function _ajouter_element(p_tenant uuid, p_cycle cycle_code, p_coll text, p_item jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into cycle_data(tenant_id, cycle, collection, payload) values (p_tenant, p_cycle, p_coll, jsonb_build_array(p_item))
  on conflict (tenant_id, cycle, collection) do update set payload = cycle_data.payload || excluded.payload;
end $$;

create or replace function deposer_preinscription(p_tenant uuid, p_cycle cycle_code, p_donnees jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid := gen_random_uuid(); v_nom text := trim(coalesce(p_donnees->>'nom', ''));
begin
  if not exists (select 1 from tenants where id = p_tenant and statut in ('actif','essai')) or not tenant_access(p_tenant, p_cycle) then raise exception 'ECOLE_INTROUVABLE'; end if;
  if jsonb_typeof(p_donnees) <> 'object' or length(p_donnees::text) > 3000 or char_length(v_nom) < 3 then raise exception 'DONNEES_INVALIDES'; end if;
  if (select count(*) from portail_essais where tenant_id = p_tenant and cle = 'preinscription' and at > now() - interval '1 hour') >= 40 then raise exception 'TROP_DE_DEMANDES'; end if;
  insert into portail_essais(tenant_id, cle) values (p_tenant, 'preinscription');
  perform _ajouter_element(p_tenant, p_cycle, 'preinscriptions', jsonb_build_object(
    'id', v_id, 'nom', left(v_nom, 120), 'naissance', left(coalesce(p_donnees->>'naissance',''), 10), 'classe', left(coalesce(p_donnees->>'classe',''), 80),
    'parent', left(coalesce(p_donnees->>'parent',''), 120), 'tel', left(coalesce(p_donnees->>'tel',''), 30), 'email', left(coalesce(p_donnees->>'email',''), 120),
    'statut', 'Nouvelle', 'source', 'formulaire public', 'date', to_char(now(), 'YYYY-MM-DD')));
  return v_id;
end $$;

-- identifie l'élève (matricule + téléphone du parent) ; 10 échecs / heure / matricule maximum
create or replace function _portail_eleve(p_tenant uuid, p_matricule text, p_tel text, out o_cycle cycle_code, out o_eleve jsonb)
language plpgsql security definer set search_path = public as $$
declare v_cle text := 'p:' || lower(trim(coalesce(p_matricule, '')));
begin
  if (select count(*) from portail_essais where tenant_id = p_tenant and cle = v_cle and at > now() - interval '1 hour') >= 10
     or (select count(*) from portail_essais where tenant_id = p_tenant and cle like 'p:%' and at > now() - interval '1 hour') >= 60 then raise exception 'TROP_ESSAIS'; end if;   -- 10 / matricule et 60 / école, par heure
  select d.cycle, e into o_cycle, o_eleve
    from cycle_data d, jsonb_array_elements(d.payload) e
   where d.tenant_id = p_tenant and d.collection = 'eleves' and tenant_access(p_tenant, d.cycle)
     and lower(trim(e->>'matricule')) = lower(trim(p_matricule)) and length(_norm_tel(p_tel)) >= 6 and _norm_tel(e->>'tel') = _norm_tel(p_tel)
     and (e->>'_del') is distinct from 'true' limit 1;
  if o_eleve is null then insert into portail_essais(tenant_id, cle) values (p_tenant, v_cle); end if;   -- pas de RAISE : l'échec doit être enregistré (anti force brute)
end $$;

create or replace function portail_consulter(p_tenant uuid, p_matricule text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb; v_nom text; v_cl text;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  v_nom := lower(v_el->>'nom'); v_cl := lower(coalesce(v_el->>'classe', ''));
  return jsonb_build_object('cycle', v_cy, 'eleve', v_el - 'photo',
    'ecole', (select jsonb_build_object('nom_ecole', nom_ecole, 'devise', devise_affichage, 'echelle_note_max', echelle_note_max, 'echelle_note_passage', echelle_note_passage) from tenants where id = p_tenant),
    'notes',     (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'notes' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'matieres',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'matieres' and (e->>'_del') is distinct from 'true'),
    'presences', (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'presences' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'finances',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'finances' and (e->>'_del') is distinct from 'true'
                    and ((e->>'kind' = 'frais_classe' and lower(e->>'classe') = v_cl) or (e->>'kind' = 'report' and lower(e->>'eleve') = v_nom) or (e->>'kind' is null and e->>'type' = 'recu' and lower(e->>'eleve') = v_nom))),
    'remises',   (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'remises' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'config',    (select e from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and e->>'kind' = 'config' limit 1),
    'demandes',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and lower(e->>'eleve') = v_nom and e->>'kind' is null and (e->>'_del') is distinct from 'true'));
end $$;

create or replace function portail_envoyer(p_tenant uuid, p_matricule text, p_tel text, p_type text, p_message text, p_email text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  if char_length(trim(coalesce(p_message, ''))) < 3 or char_length(p_message) > 1500 then raise exception 'MESSAGE_INVALIDE'; end if;
  if (select count(*) from portail_essais where tenant_id = p_tenant and cle = 'm:' || lower(trim(p_matricule)) and at > now() - interval '1 hour') >= 10 then raise exception 'TROP_ESSAIS'; end if;
  insert into portail_essais(tenant_id, cle) values (p_tenant, 'm:' || lower(trim(p_matricule)));
  perform _ajouter_element(p_tenant, v_cy, 'portail', jsonb_build_object('id', gen_random_uuid(), 'date', to_char(now(), 'YYYY-MM-DD'), 'eleve', v_el->>'nom',
    'type', left(coalesce(p_type, 'Message'), 60), 'message', left(p_message, 1500), 'statut', 'Nouveau', 'reponse', '', 'email', left(coalesce(p_email, ''), 120)));
  return jsonb_build_object('ok', true);
end $$;

revoke all on function info_publique_ecole(uuid), deposer_preinscription(uuid, cycle_code, jsonb), portail_consulter(uuid, text, text), portail_envoyer(uuid, text, text, text, text, text), _portail_eleve(uuid, text, text), _ajouter_element(uuid, cycle_code, text, jsonb) from public;
grant execute on function info_publique_ecole(uuid), deposer_preinscription(uuid, cycle_code, jsonb), portail_consulter(uuid, text, text), portail_envoyer(uuid, text, text, text, text, text) to anon, authenticated;

-- Taille maximale d'une collection (protège la base contre un remplissage abusif par un compte d'école)
alter table cycle_data drop constraint if exists cycle_data_taille_chk;
alter table cycle_data add constraint cycle_data_taille_chk check (pg_column_size(payload) < 25000000) not valid;

-- Module « Rapports de direction » (Tableau de bord)
insert into modules_app(code, application, libelle, ordre) values ('rapports', 'TABLEAU', 'Rapports de direction', 20) on conflict (code) do nothing;
insert into role_permissions(role, collection, can_read, can_write) select role, 'rapports', can_read, false from role_permissions where collection = 'parametres' on conflict do nothing;
insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
select role_id, 'rapports', can_read, false, false, false, can_print from roles_permissions_ecole where module = 'parametres' on conflict do nothing;

-- Durcissement : les fonctions internes ne sont plus exécutables par les visiteurs non connectés (anon)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.prokind = 'f'
              and p.proname not in ('get_public_config', 'previsualiser_commande', 'info_publique_ecole', 'deposer_preinscription', 'portail_consulter', 'portail_envoyer') loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;
-- ============================================================================
--  Lot 9 bis — Paiement des frais scolaires depuis le portail (FedaPay PAR ÉCOLE)
--  Les fonds vont sur le compte FedaPay de l'école, jamais sur celui du propriétaire.
--  La clé secrète est chiffrée (AES-GCM) par l'Edge Function « school-fedapay-config » ;
--  les tables ci-dessous ne sont lisibles par aucun client (service_role uniquement),
--  sauf l'historique des paiements, lisible par les utilisateurs ayant le droit « finances ».
-- ============================================================================
create table if not exists tenant_fedapay (
  tenant_id uuid primary key references tenants(id) on delete cascade,
  cle_chiffree text not null,
  env text not null default 'sandbox' check (env in ('sandbox','live')),
  actif boolean not null default false,
  maj_le timestamptz not null default now()
);
alter table tenant_fedapay enable row level security;
revoke all on tenant_fedapay from public, anon, authenticated;

create table if not exists paiements_portail (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  cycle cycle_code not null,
  eleve text not null,
  matricule text not null,
  montant numeric(14,2) not null check (montant > 0),
  devise text not null,
  statut text not null default 'EN_ATTENTE' check (statut in ('EN_ATTENTE','PAYE','ECHEC')),
  fedapay_id text,
  created_at timestamptz not null default now(),
  paye_le timestamptz,
  recu_cree boolean not null default false
);
create index if not exists paiements_portail_idx on paiements_portail(tenant_id, created_at desc);
create unique index if not exists paiements_portail_fp_uq on paiements_portail(tenant_id, fedapay_id) where fedapay_id is not null;
alter table paiements_portail enable row level security;
revoke all on paiements_portail from public, anon;
grant select on paiements_portail to authenticated;
drop policy if exists paiements_portail_sel on paiements_portail;
create policy paiements_portail_sel on paiements_portail for select to authenticated
  using ((tenant_id = current_tenant_id() and peut('finances','read')) or is_super_admin('OWNER'));

-- Création d'un paiement en attente (appelée UNIQUEMENT par l'Edge Function « portal-pay », service_role)
create or replace function portail_preparer_paiement(p_tenant uuid, p_matricule text, p_tel text, p_montant numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb; v_id uuid; v_dev text;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  if not exists (select 1 from tenant_fedapay where tenant_id = p_tenant and actif) then return jsonb_build_object('erreur', 'PAIEMENT_EN_LIGNE_INACTIF'); end if;
  if p_montant is null or p_montant < 100 or p_montant > 5000000 then return jsonb_build_object('erreur', 'MONTANT_INVALIDE'); end if;
  if (select count(*) from paiements_portail where tenant_id = p_tenant and matricule = lower(trim(p_matricule)) and statut = 'EN_ATTENTE' and created_at > now() - interval '1 hour') >= 5 then return jsonb_build_object('erreur', 'TROP_ESSAIS'); end if;
  select devise_affichage into v_dev from tenants where id = p_tenant;
  insert into paiements_portail(tenant_id, cycle, eleve, matricule, montant, devise)
    values (p_tenant, v_cy, v_el->>'nom', lower(trim(p_matricule)), p_montant, coalesce(v_dev, 'XOF')) returning id into v_id;
  return jsonb_build_object('id', v_id, 'eleve', v_el->>'nom', 'devise', coalesce(v_dev, 'XOF'), 'montant', p_montant);
end $$;

-- Confirmation (appelée par le webhook après relecture chez FedaPay) : idempotente
create or replace function paiement_portail_confirmer(p_id uuid, p_fedapay_id text, p_ok boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare v paiements_portail%rowtype;
begin
  select * into v from paiements_portail where id = p_id for update;
  if not found or v.statut = 'PAYE' then return false; end if;
  if p_ok then update paiements_portail set statut = 'PAYE', paye_le = now(), fedapay_id = p_fedapay_id where id = p_id;
  else update paiements_portail set statut = 'ECHEC', fedapay_id = p_fedapay_id where id = p_id and statut = 'EN_ATTENTE'; end if;
  if p_ok then
    perform notifier_equipe(v.tenant_id, 'finances', 'info', 'Paiement en ligne reçu', v.eleve || ' : ' || v.montant || ' ' || v.devise || ' — créez le reçu dans « Frais scolaires ».', '/app/frais');
  end if;
  return true;
end $$;

-- Le comptable marque le paiement comme transformé en reçu
create or replace function paiement_portail_recu_cree(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not peut('finances','create') then raise exception 'ACCES_REFUSE'; end if;
  update paiements_portail set recu_cree = true where id = p_id and tenant_id = current_tenant_id() and statut = 'PAYE';
end $$;

-- État de la configuration (jamais la clé) pour le Directeur
create or replace function paiement_config_etat() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when not peut('parametres','read') then null else
    coalesce((select jsonb_build_object('actif', actif, 'env', env, 'cle_definie', true) from tenant_fedapay where tenant_id = current_tenant_id()),
             jsonb_build_object('actif', false, 'env', 'sandbox', 'cle_definie', false)) end $$;

create or replace function portail_consulter(p_tenant uuid, p_matricule text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb; v_nom text; v_cl text;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  v_nom := lower(v_el->>'nom'); v_cl := lower(coalesce(v_el->>'classe', ''));
  return jsonb_build_object('cycle', v_cy, 'eleve', v_el - 'photo',
    'ecole', (select jsonb_build_object('nom_ecole', nom_ecole, 'devise', devise_affichage, 'echelle_note_max', echelle_note_max, 'echelle_note_passage', echelle_note_passage) from tenants where id = p_tenant),
    'notes',     (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'notes' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'matieres',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'matieres' and (e->>'_del') is distinct from 'true'),
    'presences', (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'presences' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'finances',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'finances' and (e->>'_del') is distinct from 'true'
                    and ((e->>'kind' = 'frais_classe' and lower(e->>'classe') = v_cl) or (e->>'kind' = 'report' and lower(e->>'eleve') = v_nom) or (e->>'kind' is null and e->>'type' = 'recu' and lower(e->>'eleve') = v_nom))),
    'remises',   (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'remises' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'paiement_en_ligne', exists(select 1 from tenant_fedapay where tenant_id = p_tenant and actif),
    'paiements', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'montant', montant, 'statut', statut, 'date', to_char(created_at, 'YYYY-MM-DD')) order by created_at desc), '[]') from (select * from paiements_portail where tenant_id = p_tenant and matricule = lower(trim(p_matricule)) order by created_at desc limit 10) q),
    'config',    (select e from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and e->>'kind' = 'config' limit 1),
    'demandes',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and lower(e->>'eleve') = v_nom and e->>'kind' is null and (e->>'_del') is distinct from 'true'));
end $$;

revoke all on function portail_preparer_paiement(uuid, text, text, numeric), paiement_portail_confirmer(uuid, text, boolean) from public, anon, authenticated;
grant execute on function portail_preparer_paiement(uuid, text, text, numeric), paiement_portail_confirmer(uuid, text, boolean) to service_role;
revoke all on function paiement_portail_recu_cree(uuid), paiement_config_etat() from public, anon;
grant execute on function paiement_portail_recu_cree(uuid), paiement_config_etat() to authenticated, service_role;
-- =====================================================================
-- LOT 10 — Cycle « Petite enfance » (Crèche + Jardin d'enfants) : nouvelle application « Petite enfance »
--   Modules : espace, fiche santé et allergies, personnes autorisées, arrivées/départs, journal du jour,
--   observations (carnet d'évolution), garderie. Idempotent. Ne supprime rien.
--   NB (base existante) : exécuter d'abord migrations/..._15a_enum.sql SEUL (ajout de la valeur d'énumération),
--   puis ce fichier. Sur une base vierge, schema.sql contient déjà la valeur.
-- =====================================================================
alter table modules_app drop constraint if exists modules_app_application_check;
alter table modules_app add constraint modules_app_application_check
  check (application in ('TABLEAU','SCOLARITE','PEDAGOGIE','FINANCES','PERSONNEL','SERVICES','CONTROLE','PARAMETRES','PETITE'));

create temporary table _nm(code text, application text, libelle text, ordre smallint, ref text);
insert into _nm values
 ('pe_espace',      'PETITE', 'Espaces Crèche et Jardin d''enfants', 10, 'eleves'),
 ('pe_sante',       'PETITE', 'Fiche santé et allergies',            20, 'eleves'),
 ('pe_autorises',   'PETITE', 'Personnes autorisées',                30, 'eleves'),
 ('pe_presence',    'PETITE', 'Arrivées et départs',                 40, 'presences'),
 ('pe_journal',     'PETITE', 'Journal du jour',                     50, 'presences'),
 ('pe_observations','PETITE', 'Carnet d''évolution',                 60, 'notes'),
 ('pe_garderie',    'PETITE', 'Garderie et frais mensuels',          70, 'finances');
insert into modules_app(code, application, libelle, ordre) select code, application, libelle, ordre from _nm on conflict (code) do nothing;
insert into role_permissions(role, collection, can_read, can_write)
select rp.role, n.code, rp.can_read, rp.can_write from _nm n join role_permissions rp on rp.collection = n.ref on conflict do nothing;
insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
select r.role_id, n.code, r.can_read, r.can_create, r.can_update, r.can_delete, r.can_print
  from _nm n join roles_permissions_ecole r on r.module = n.ref on conflict do nothing;
drop table _nm;

-- Cycle commandable : même grille que le Fondamental (modifiable ensuite par le propriétaire)
insert into tarifs_cycles(code, libelle, description, cycles_inclus, prix_mensuel, prix_trimestriel, prix_annuel, max_eleves, max_comptes_personnel, commandable, ordre)
values ('PETITE_ENFANCE', 'Petite enfance', 'Crèche et Jardin d''enfants · suivi, santé, journal du jour', '{PETITE_ENFANCE}', 15000, 40000, 150000, 800, 10, true, 15)
on conflict (code) do nothing;

-- Portail parents : journal du jour et observations de l'enfant (cycle Petite enfance)
create or replace function portail_consulter(p_tenant uuid, p_matricule text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb; v_nom text; v_cl text;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  v_nom := lower(v_el->>'nom'); v_cl := lower(coalesce(v_el->>'classe', ''));
  return jsonb_build_object('cycle', v_cy, 'eleve', v_el - 'photo',
    'ecole', (select jsonb_build_object('nom_ecole', nom_ecole, 'devise', devise_affichage, 'echelle_note_max', echelle_note_max, 'echelle_note_passage', echelle_note_passage) from tenants where id = p_tenant),
    'notes',     (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'notes' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'matieres',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'matieres' and (e->>'_del') is distinct from 'true'),
    'presences', (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'presences' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'finances',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'finances' and (e->>'_del') is distinct from 'true'
                    and ((e->>'kind' = 'frais_classe' and lower(e->>'classe') = v_cl) or (e->>'kind' = 'report' and lower(e->>'eleve') = v_nom) or (e->>'kind' is null and e->>'type' = 'recu' and lower(e->>'eleve') = v_nom))),
    'remises',   (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'remises' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'paiement_en_ligne', exists(select 1 from tenant_fedapay where tenant_id = p_tenant and actif),
    'paiements', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'montant', montant, 'statut', statut, 'date', to_char(created_at, 'YYYY-MM-DD')) order by created_at desc), '[]') from (select * from paiements_portail where tenant_id = p_tenant and matricule = lower(trim(p_matricule)) order by created_at desc limit 10) q),
    'journal',   (select coalesce(jsonb_agg(e order by e->>'date' desc), '[]') from (select e from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'pe_journal' and lower(e->>'eleve') = v_nom and coalesce(e->>'partage','oui') <> 'non' and (e->>'_del') is distinct from 'true' order by e->>'date' desc limit 21) q(e)),
    'observations', (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'pe_observations' and lower(e->>'eleve') = v_nom and (e->>'_del') is distinct from 'true'),
    'config',    (select e from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and e->>'kind' = 'config' limit 1),
    'demandes',  (select coalesce(jsonb_agg(e), '[]') from cycle_data d, jsonb_array_elements(d.payload) e where d.tenant_id = p_tenant and d.cycle = v_cy and d.collection = 'portail' and lower(e->>'eleve') = v_nom and e->>'kind' is null and (e->>'_del') is distinct from 'true'));
end $$;
-- ============================================================================
--  LOT 12 — Durée maximale de session (déconnexion complète programmable)
--  Réglable par le propriétaire dans Super-Admin > Paramètres globaux.
--  0 = illimitée. Idempotent : peut être exécuté plusieurs fois.
-- ============================================================================
alter table saas_settings add column if not exists session_max_heures integer not null default 24
  check (session_max_heures between 0 and 720);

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
    'session_max_heures', s.session_max_heures,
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
grant execute on function get_public_config() to anon, authenticated;
