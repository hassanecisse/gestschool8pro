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
