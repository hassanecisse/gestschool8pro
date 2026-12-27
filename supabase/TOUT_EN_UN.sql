-- ============================================================================
--  LOT 13 — Sécurité et portail Parents / Élèves
--  • Mot de passe parent (créé à la première connexion, stocké chiffré avec bcrypt, jamais en clair)
--  • Sessions opaques de 12 h (seul le HASH du jeton est conservé)
--  • QR de la carte : clé secrète UNIQUE par élève (champ « qr » du dossier élève) → résolution côté serveur
--  • Protection anti-intrusion : limite par compte + appareil (6 / 15 min), par compte (30 / h) et par adresse IP (40 / h)
--    → plus de blocage du portail de toute l'école par un tiers
--  • Fin de l'accès « matricule + téléphone » seuls : le téléphone ne sert plus qu'à ACTIVER le compte
--  • Réinitialisation du mot de passe par le personnel (droit « portail / modifier ») ; événements tracés dans la piste d'audit
--  • Téléversements : plafond du bucket logos porté à 5 Mo (les images sont de toute façon réduites avant envoi)
--  Migration ADDITIVE : rien n'est supprimé. À exécuter dans le SQL Editor (une seule fois).
-- ============================================================================

-- 1) Tables -----------------------------------------------------------------
create table if not exists portail_comptes (
  tenant_id  uuid not null references tenants(id) on delete cascade,
  matricule  text not null,                       -- lower(trim(matricule))
  mdp_hash   text not null,                       -- bcrypt
  cree_le    timestamptz not null default now(),
  maj_le     timestamptz not null default now(),
  primary key (tenant_id, matricule)
);
alter table portail_comptes enable row level security;
alter table portail_comptes force row level security;
revoke all on portail_comptes from anon, authenticated;

create table if not exists portail_sessions (
  token_hash text primary key,                    -- sha256(jeton) : le jeton lui-même n'est jamais stocké
  tenant_id  uuid not null references tenants(id) on delete cascade,
  matricule  text not null,
  cree_le    timestamptz not null default now(),
  expire_le  timestamptz not null
);
create index if not exists portail_sessions_exp_idx on portail_sessions(expire_le);
create index if not exists portail_sessions_mat_idx on portail_sessions(tenant_id, matricule);
alter table portail_sessions enable row level security;
alter table portail_sessions force row level security;
revoke all on portail_sessions from anon, authenticated;

-- 2) Aides internes ---------------------------------------------------------
create or replace function _ip() returns text
language sql stable as $$
  select coalesce(
    nullif(trim(coalesce(current_setting('request.headers', true), '{}')::json ->> 'cf-connecting-ip'), ''),
    nullif(trim(split_part(coalesce(current_setting('request.headers', true), '{}')::json ->> 'x-forwarded-for', ',', 1)), ''),
    'inconnue');
$$;

-- Lève TROP_ESSAIS si le compte / l'appareil / l'adresse IP a trop échoué récemment
create or replace function _portail_garde(p_tenant uuid, p_mat text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ip text := _ip(); v_m text := lower(trim(coalesce(p_mat, '')));
begin
  if (select count(*) from portail_essais where tenant_id = p_tenant and cle = 'ai:' || v_m || ':' || v_ip and at > now() - interval '15 minutes') >= 6
     or (select count(*) from portail_essais where tenant_id = p_tenant and cle = 'a:' || v_m and at > now() - interval '1 hour') >= 30
     or (select count(*) from portail_essais where cle = 'i:' || v_ip and at > now() - interval '1 hour') >= 40
  then raise exception 'TROP_ESSAIS'; end if;
end $$;

create or replace function _portail_echec(p_tenant uuid, p_mat text) returns void
language plpgsql security definer set search_path = public as $$
declare v_ip text := _ip(); v_m text := lower(trim(coalesce(p_mat, '')));
begin
  insert into portail_essais(tenant_id, cle) values (p_tenant, 'ai:' || v_m || ':' || v_ip), (p_tenant, 'a:' || v_m), (p_tenant, 'i:' || v_ip);
  delete from portail_essais where at < now() - interval '2 days';
  delete from portail_sessions where expire_le < now() - interval '1 day';
  if (select count(*) from portail_essais where tenant_id = p_tenant and cle = 'ai:' || v_m || ':' || v_ip and at > now() - interval '15 minutes') = 6 then
    perform log_audit(p_tenant, 'PORTAIL_ACCES_BLOQUE', 'portail', v_m, jsonb_build_object('motif', 'trop d''échecs de connexion'), 'SYSTEME');
  end if;
end $$;

create or replace function _portail_mdp_valide(p_mdp text) returns boolean
language sql immutable as $$
  select p_mdp is not null and char_length(p_mdp) between 8 and 72 and p_mdp ~ '[A-Za-z]' and p_mdp ~ '[0-9]';
$$;

create or replace function _portail_trouver(p_tenant uuid, p_matricule text, out o_cycle cycle_code, out o_eleve jsonb)
language plpgsql security definer set search_path = public as $$
begin
  select d.cycle, e into o_cycle, o_eleve
    from cycle_data d, jsonb_array_elements(d.payload) e
   where d.tenant_id = p_tenant and d.collection = 'eleves' and tenant_access(p_tenant, d.cycle)
     and lower(trim(e->>'matricule')) = lower(trim(coalesce(p_matricule, '')))
     and (e->>'_del') is distinct from 'true' limit 1;
end $$;

create or replace function _portail_session(p_tenant uuid, p_mat text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_tok text := encode(gen_random_bytes(32), 'hex'); v_m text := lower(trim(p_mat));
begin
  delete from portail_sessions where tenant_id = p_tenant and matricule = v_m and expire_le < now();
  insert into portail_sessions(token_hash, tenant_id, matricule, expire_le)
    values (encode(sha256(convert_to(v_tok, 'utf8')), 'hex'), p_tenant, v_m, now() + interval '12 hours');
  return jsonb_build_object('jeton', 'tok:' || v_tok, 'expire', to_char(now() + interval '12 hours', 'YYYY-MM-DD"T"HH24:MI:SSOF'));
end $$;

-- 3) Porte d'entrée unique pour toutes les données du portail : une SESSION valide est obligatoire ------------
--    (anciennement : matricule + téléphone). Le paramètre « p_tel » transporte désormais le jeton « tok:… ».
create or replace function _portail_eleve(p_tenant uuid, p_matricule text, p_tel text, out o_cycle cycle_code, out o_eleve jsonb)
language plpgsql security definer set search_path = public as $$
declare v_m text := lower(trim(coalesce(p_matricule, ''))); v_ok boolean;
begin
  if p_tel is null or p_tel not like 'tok:%' or char_length(p_tel) <> 68 then return; end if;
  select true into v_ok from portail_sessions s
   where s.tenant_id = p_tenant and s.matricule = v_m and s.expire_le > now()
     and s.token_hash = encode(sha256(convert_to(substr(p_tel, 5), 'utf8')), 'hex');
  if not coalesce(v_ok, false) then return; end if;
  select t.o_cycle, t.o_eleve into o_cycle, o_eleve from _portail_trouver(p_tenant, v_m) t;
end $$;

-- 4) RPC publiques ----------------------------------------------------------
-- Mode d'accès pour un matricule : « mdp » (compte déjà activé… ou inconnu : réponse identique) ou « activation »
create or replace function portail_statut(p_tenant uuid, p_matricule text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_m text := lower(trim(coalesce(p_matricule, ''))); v_el jsonb;
begin
  perform _portail_garde(p_tenant, v_m);
  select o_eleve into v_el from _portail_trouver(p_tenant, v_m);
  if v_el is not null and not exists (select 1 from portail_comptes where tenant_id = p_tenant and matricule = v_m)
    then return jsonb_build_object('mode', 'activation'); end if;
  if v_el is null then perform _portail_echec(p_tenant, v_m); end if;       -- énumération de matricules = tentatives comptées
  return jsonb_build_object('mode', 'mdp');
end $$;

-- Première connexion : le téléphone déclaré à l'école PROUVE l'identité, puis le parent crée son mot de passe
create or replace function portail_activer(p_tenant uuid, p_matricule text, p_tel text, p_mdp text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_m text := lower(trim(coalesce(p_matricule, ''))); v_el jsonb; v_cy cycle_code;
begin
  perform _portail_garde(p_tenant, v_m);
  if not _portail_mdp_valide(p_mdp) then return jsonb_build_object('erreur', 'MDP_FAIBLE'); end if;
  select o_cycle, o_eleve into v_cy, v_el from _portail_trouver(p_tenant, v_m);
  if v_el is null or length(_norm_tel(p_tel)) < 6 or _norm_tel(v_el->>'tel') is distinct from _norm_tel(p_tel) then
    perform _portail_echec(p_tenant, v_m); return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  if exists (select 1 from portail_comptes where tenant_id = p_tenant and matricule = v_m) then
    return jsonb_build_object('erreur', 'COMPTE_DEJA_ACTIVE'); end if;
  insert into portail_comptes(tenant_id, matricule, mdp_hash) values (p_tenant, v_m, crypt(p_mdp, gen_salt('bf', 10)));
  perform log_audit(p_tenant, 'PORTAIL_COMPTE_ACTIVE', 'portail', v_m, '{}'::jsonb, 'SYSTEME');
  return _portail_session(p_tenant, v_m);
end $$;

create or replace function portail_connexion(p_tenant uuid, p_matricule text, p_mdp text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_m text := lower(trim(coalesce(p_matricule, ''))); v_h text;
begin
  perform _portail_garde(p_tenant, v_m);
  select mdp_hash into v_h from portail_comptes where tenant_id = p_tenant and matricule = v_m;
  if v_h is null then perform crypt(coalesce(p_mdp, ''), gen_salt('bf', 10));   -- même durée de calcul : pas d'indice sur l'existence du compte
    perform _portail_echec(p_tenant, v_m); return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  if crypt(coalesce(p_mdp, ''), v_h) is distinct from v_h then perform _portail_echec(p_tenant, v_m); return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  return _portail_session(p_tenant, v_m);
end $$;

-- QR de la carte : la clé secrète (champ « qr » de l'élève) désigne l'élève ; le mot de passe reste exigé ensuite
create or replace function portail_resoudre_qr(p_tenant uuid, p_cle text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_ip text := _ip(); v_cy cycle_code; v_el jsonb; v_m text;
begin
  if char_length(coalesce(p_cle, '')) < 16 or char_length(p_cle) > 80 then
    insert into portail_essais(tenant_id, cle) values (p_tenant, 'i:' || v_ip); return jsonb_build_object('erreur', 'QR_INVALIDE'); end if;
  if (select count(*) from portail_essais where cle = 'i:' || v_ip and at > now() - interval '1 hour') >= 40 then raise exception 'TROP_ESSAIS'; end if;
  select d.cycle, e into v_cy, v_el from cycle_data d, jsonb_array_elements(d.payload) e
   where d.tenant_id = p_tenant and d.collection = 'eleves' and tenant_access(p_tenant, d.cycle)
     and e->>'qr' = p_cle and (e->>'_del') is distinct from 'true' limit 1;
  if v_el is null then insert into portail_essais(tenant_id, cle) values (p_tenant, 'i:' || v_ip); return jsonb_build_object('erreur', 'QR_INVALIDE'); end if;
  v_m := lower(trim(v_el->>'matricule'));
  return jsonb_build_object('matricule', v_el->>'matricule', 'nom', v_el->>'nom',
    'mode', case when exists (select 1 from portail_comptes where tenant_id = p_tenant and matricule = v_m) then 'mdp' else 'activation' end);
end $$;

create or replace function portail_deconnexion(p_jeton text) returns void
language sql security definer set search_path = public as $$
  delete from portail_sessions where token_hash = encode(sha256(convert_to(substr(coalesce(p_jeton, ''), 5), 'utf8')), 'hex');
$$;

-- 5) Personnel de l'école : réinitialiser le mot de passe d'un parent, voir qui a activé son compte ------------
create or replace function portail_reinitialiser_mdp(p_matricule text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); v_m text := lower(trim(coalesce(p_matricule, '')));
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('portail', 'update')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  delete from portail_comptes where tenant_id = v_t and matricule = v_m;
  delete from portail_sessions where tenant_id = v_t and matricule = v_m;
  perform log_audit(v_t, 'PORTAIL_MDP_REINITIALISE', 'portail', v_m, '{}'::jsonb);
end $$;

create or replace function portail_comptes_actifs() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('portail', 'read')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('matricule', matricule, 'depuis', cree_le)) from portail_comptes where tenant_id = v_t), '[]'::jsonb);
end $$;

-- 6) Droits d'exécution -----------------------------------------------------
revoke all on function _ip(), _portail_garde(uuid, text), _portail_echec(uuid, text), _portail_mdp_valide(text), _portail_trouver(uuid, text),
  _portail_session(uuid, text), _portail_eleve(uuid, text, text) from public, anon, authenticated;
revoke all on function portail_statut(uuid, text), portail_activer(uuid, text, text, text), portail_connexion(uuid, text, text),
  portail_resoudre_qr(uuid, text), portail_deconnexion(text), portail_reinitialiser_mdp(text), portail_comptes_actifs() from public;
grant execute on function portail_statut(uuid, text), portail_activer(uuid, text, text, text), portail_connexion(uuid, text, text),
  portail_resoudre_qr(uuid, text), portail_deconnexion(text) to anon, authenticated;
grant execute on function portail_reinitialiser_mdp(text), portail_comptes_actifs() to authenticated;

-- 7) Téléversements : 5 Mo maximum côté stockage (l'application réduit les images avant l'envoi) -------------
do $$ begin
  if exists (select 1 from storage.buckets where id = 'logos-ecoles') then
    update storage.buckets set file_size_limit = 5242880 where id = 'logos-ecoles';
  end if;
exception when others then null; end $$;


-- ============================================================================
--  LOTS 14 à 17 — Studio des documents, présence aux examens par QR, paiement manuel, nouveautés, assistant, agenda…
--  Migration ADDITIVE et RELANÇABLE : rien n'est supprimé, aucune donnée existante n'est modifiée.
--  À exécuter UNE FOIS dans Supabase → SQL Editor (après la migration du lot 13).
-- ============================================================================

-- ─── LOT 14 : Studio des documents (réglages enregistrés par le directeur) ────────────────────────────────────────────
alter table tenants add column if not exists studio jsonb;

create or replace function maj_studio_documents(p_cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() <> 'DIRECTEUR' then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if p_cfg is not null and jsonb_typeof(p_cfg) <> 'object' then raise exception 'STUDIO_INVALIDE'; end if;
  if p_cfg is not null and octet_length(p_cfg::text) > 450000 then raise exception 'STUDIO_TROP_LOURD'; end if;
  update tenants set studio = p_cfg where id = v_t;
  perform log_audit(v_t, 'STUDIO_DOCUMENTS_MODIFIE', 'tenants', v_t::text, jsonb_build_object('modele_bulletin', p_cfg->'bul', 'modele_carte', p_cfg->'carte'));
end $$;
revoke all on function maj_studio_documents(jsonb) from public, anon;
grant execute on function maj_studio_documents(jsonb) to authenticated;

-- ─── LOT 15 : Présence aux examens par QR (lien « surveillant », sans compte) ─────────────────────────────────────────
create table if not exists exam_sessions (
  id         uuid primary key default gen_random_uuid(),
  tenant_id  uuid not null references tenants(id) on delete cascade,
  cycle      cycle_code not null,
  titre      text not null check (char_length(titre) between 2 and 120),
  date_exam  date not null,
  salle      text,
  classes    text[] not null default '{}',            -- vide = toutes les classes du cycle
  token      text not null unique,                    -- secret du lien (192 bits)
  ferme      boolean not null default false,
  expire_le  timestamptz not null,
  cree_par   uuid,
  cree_le    timestamptz not null default now()
);
create index if not exists exam_sessions_tenant_idx on exam_sessions(tenant_id, date_exam desc);
create table if not exists exam_scans (
  id          bigserial primary key,
  session_id  uuid not null references exam_sessions(id) on delete cascade,
  tenant_id   uuid not null,
  matricule   text not null,
  nom         text not null,
  classe      text,
  hors_liste  boolean not null default false,
  source      text not null default 'qr',             -- qr | manuel | direction
  at          timestamptz not null default now(),
  unique (session_id, matricule)
);
create index if not exists exam_scans_sess_idx on exam_scans(session_id);
alter table exam_sessions enable row level security; alter table exam_sessions force row level security;
alter table exam_scans    enable row level security; alter table exam_scans    force row level security;
revoke all on exam_sessions, exam_scans from anon, authenticated;
revoke all on sequence exam_scans_id_seq from anon, authenticated;

create or replace function _exam_session(p_token text) returns exam_sessions
language plpgsql security definer set search_path = public as $$
declare s exam_sessions; v_ip text := _ip();
begin
  if char_length(coalesce(p_token, '')) < 30 or char_length(p_token) > 80 then
    insert into portail_essais(tenant_id, cle) select id, 'i:' || v_ip from tenants limit 1; raise exception 'LIEN_INVALIDE'; end if;
  select * into s from exam_sessions where token = p_token;
  if s.id is null then
    if (select count(*) from portail_essais where cle = 'x:' || v_ip and at > now() - interval '1 hour') >= 30 then raise exception 'TROP_ESSAIS'; end if;
    insert into portail_essais(tenant_id, cle) select id, 'x:' || v_ip from tenants limit 1;
    raise exception 'LIEN_INVALIDE'; end if;
  if s.ferme or s.expire_le < now() then raise exception 'SEANCE_CLOSE'; end if;
  return s;
end $$;

-- Staff : créer une séance (le jeton n'est renvoyé qu'ici et via exam_sessions_liste)
create or replace function exam_creer_session(p_cycle cycle_code, p_titre text, p_date date, p_salle text, p_classes text[], p_heures int default 12) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v_t uuid := current_tenant_id(); v_tok text := encode(gen_random_bytes(24), 'hex'); v_id uuid;
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('examens', 'create')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  if not tenant_access(v_t, p_cycle) then raise exception 'ABONNEMENT_INACTIF'; end if;
  insert into exam_sessions(tenant_id, cycle, titre, date_exam, salle, classes, token, expire_le, cree_par)
    values (v_t, p_cycle, trim(p_titre), coalesce(p_date, current_date), nullif(trim(coalesce(p_salle, '')), ''), coalesce(p_classes, '{}'), v_tok,
            now() + make_interval(hours => greatest(1, least(coalesce(p_heures, 12), 72))), auth.uid()) returning id into v_id;
  perform log_audit(v_t, 'EXAMEN_SEANCE_CREEE', 'exam_sessions', v_id::text, jsonb_build_object('titre', p_titre, 'cycle', p_cycle));
  return jsonb_build_object('id', v_id, 'token', v_tok);
end $$;

create or replace function exam_sessions_liste() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('examens', 'read')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'cycle', s.cycle, 'titre', s.titre, 'date', s.date_exam, 'salle', s.salle, 'classes', s.classes, 'token', s.token,
            'ferme', s.ferme or s.expire_le < now(), 'expire', s.expire_le, 'scans', (select count(*) from exam_scans c where c.session_id = s.id)) order by s.date_exam desc, s.cree_le desc)
          from exam_sessions s where s.tenant_id = v_t), '[]'::jsonb);
end $$;

create or replace function exam_session_etat(p_id uuid, p_ferme boolean) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('examens', 'update')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  update exam_sessions set ferme = p_ferme, expire_le = case when p_ferme then expire_le else greatest(expire_le, now() + interval '6 hours') end where id = p_id and tenant_id = v_t;
  perform log_audit(v_t, case when p_ferme then 'EXAMEN_SEANCE_FERMEE' else 'EXAMEN_SEANCE_ROUVERTE' end, 'exam_sessions', p_id::text, '{}'::jsonb);
end $$;

create or replace function exam_scans_liste(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('examens', 'read')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('matricule', c.matricule, 'nom', c.nom, 'classe', c.classe, 'hors_liste', c.hors_liste, 'source', c.source, 'at', c.at) order by c.at)
          from exam_scans c join exam_sessions s on s.id = c.session_id where c.session_id = p_id and s.tenant_id = v_t), '[]'::jsonb);
end $$;

-- Cœur : enregistrement d'une présence (QR secret OU matricule saisi), commun au surveillant et à la direction
create or replace function _exam_enregistrer(s exam_sessions, p_code text, p_source text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_el jsonb; v_cy cycle_code; v_code text := trim(coalesce(p_code, '')); v_mat text; v_deja boolean := false; v_hors boolean;
begin
  if v_code = '' or char_length(v_code) > 80 then return jsonb_build_object('statut', 'INCONNU'); end if;
  select d.cycle, e into v_cy, v_el from cycle_data d, jsonb_array_elements(d.payload) e
   where d.tenant_id = s.tenant_id and d.collection = 'eleves' and d.cycle = s.cycle
     and (e->>'_del') is distinct from 'true'
     and (e->>'qr' = v_code or lower(trim(e->>'matricule')) = lower(v_code)) limit 1;
  if v_el is null then return jsonb_build_object('statut', 'INCONNU'); end if;
  v_mat := lower(trim(v_el->>'matricule'));
  v_hors := coalesce(array_length(s.classes, 1), 0) > 0 and not (lower(coalesce(v_el->>'classe', '')) = any (select lower(c) from unnest(s.classes) c));
  select true into v_deja from exam_scans where session_id = s.id and matricule = v_mat;
  if not coalesce(v_deja, false) then
    insert into exam_scans(session_id, tenant_id, matricule, nom, classe, hors_liste, source) values (s.id, s.tenant_id, v_mat, v_el->>'nom', v_el->>'classe', v_hors, p_source);
  end if;
  return jsonb_build_object('statut', case when coalesce(v_deja, false) then 'DEJA' when v_hors then 'HORS_LISTE' else 'OK' end, 'nom', v_el->>'nom', 'classe', v_el->>'classe', 'matricule', v_el->>'matricule',
    'photo', case when length(coalesce(v_el->>'photo', '')) < 60000 then v_el->>'photo' else null end);
end $$;

create or replace function exam_surv_ouvrir(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s exam_sessions; v_nom text;
begin
  s := _exam_session(p_token); select nom_ecole into v_nom from tenants where id = s.tenant_id;
  return jsonb_build_object('ecole', v_nom, 'titre', s.titre, 'date', s.date_exam, 'salle', s.salle, 'classes', s.classes, 'expire', s.expire_le,
    'scans', coalesce((select jsonb_agg(jsonb_build_object('nom', c.nom, 'classe', c.classe, 'hors_liste', c.hors_liste, 'at', c.at) order by c.at desc) from (select * from exam_scans where session_id = s.id order by at desc limit 400) c), '[]'::jsonb));
end $$;

create or replace function exam_surv_scanner(p_token text, p_code text, p_manuel boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s exam_sessions; v_ip text := _ip(); r jsonb;
begin
  s := _exam_session(p_token);
  if (select count(*) from portail_essais where cle = 'e:' || s.id::text || ':' || v_ip and at > now() - interval '10 minutes') >= 40 then raise exception 'TROP_ESSAIS'; end if;
  r := _exam_enregistrer(s, p_code, case when p_manuel then 'manuel' else 'qr' end);
  if r->>'statut' = 'INCONNU' then insert into portail_essais(tenant_id, cle) values (s.tenant_id, 'e:' || s.id::text || ':' || v_ip); end if;
  return r;
end $$;

-- Direction : pointer ou retirer un élève à la main
create or replace function exam_scan_direction(p_id uuid, p_matricule text, p_present boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); s exam_sessions;
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('examens', 'update')) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select * into s from exam_sessions where id = p_id and tenant_id = v_t; if s.id is null then raise exception 'INTROUVABLE'; end if;
  if p_present then return _exam_enregistrer(s, p_matricule, 'direction'); end if;
  delete from exam_scans where session_id = p_id and matricule = lower(trim(p_matricule)); return jsonb_build_object('statut', 'RETIRE');
end $$;

revoke all on function _exam_session(text), _exam_enregistrer(exam_sessions, text, text) from public, anon, authenticated;
revoke all on function exam_creer_session(cycle_code, text, date, text, text[], int), exam_sessions_liste(), exam_session_etat(uuid, boolean), exam_scans_liste(uuid), exam_scan_direction(uuid, text, boolean) from public, anon;
grant execute on function exam_creer_session(cycle_code, text, date, text, text[], int), exam_sessions_liste(), exam_session_etat(uuid, boolean), exam_scans_liste(uuid), exam_scan_direction(uuid, text, boolean) to authenticated;
revoke all on function exam_surv_ouvrir(text), exam_surv_scanner(text, text, boolean) from public;
grant execute on function exam_surv_ouvrir(text), exam_surv_scanner(text, text, boolean) to anon, authenticated;

-- =====================================================================
-- LOT 16 — PAIEMENT MANUEL (en complément de FedaPay) + NOUVEAUTÉS
-- =====================================================================
alter table saas_settings add column if not exists pm_actif boolean not null default false;
alter table saas_settings add column if not exists pm_moyens jsonb not null default '[]'::jsonb;
alter table saas_settings add column if not exists pm_instructions text not null default '';

-- Informations de paiement manuel lisibles par toute personne connectée à une école
create or replace function paiement_manuel_infos() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when current_tenant_id() is null then null
    else (select jsonb_build_object('actif', pm_actif, 'moyens', case when pm_actif then pm_moyens else '[]'::jsonb end, 'instructions', case when pm_actif then pm_instructions else '' end) from saas_settings where id = 1) end;
$$;

-- Propriétaire : configure ses comptes de réception
create or replace function admin_maj_paiement_manuel(p_actif boolean, p_moyens jsonb, p_instructions text) returns void
language plpgsql security definer set search_path = public as $$
declare m jsonb;
begin
  perform require_super_admin('OWNER');
  if jsonb_typeof(coalesce(p_moyens, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_moyens, '[]'::jsonb)) > 10 then raise exception 'MOYENS_INVALIDES'; end if;
  for m in select * from jsonb_array_elements(coalesce(p_moyens, '[]'::jsonb)) loop
    if jsonb_typeof(m) <> 'object' or length(coalesce(m->>'operateur', '')) not between 1 and 40 or length(coalesce(m->>'numero', '')) not between 3 and 40 or length(coalesce(m->>'titulaire', '')) > 80 then raise exception 'MOYENS_INVALIDES'; end if;
  end loop;
  if length(coalesce(p_instructions, '')) > 1500 then raise exception 'INSTRUCTIONS_TROP_LONGUES'; end if;
  if p_actif and jsonb_array_length(coalesce(p_moyens, '[]'::jsonb)) = 0 then raise exception 'AUCUN_MOYEN'; end if;
  update saas_settings set pm_actif = coalesce(p_actif, false),
    pm_moyens = (select coalesce(jsonb_agg(jsonb_build_object('operateur', trim(x->>'operateur'), 'numero', trim(x->>'numero'), 'titulaire', trim(coalesce(x->>'titulaire', '')))), '[]'::jsonb) from jsonb_array_elements(coalesce(p_moyens, '[]'::jsonb)) x),
    pm_instructions = coalesce(trim(p_instructions), ''), updated_at = now(), updated_by = auth.uid() where id = 1;
end $$;

-- École : déclare qu'elle a envoyé de l'argent (Mobile Money / espèces) et demande l'activation
create or replace function abo_demande_manuelle(p_cycles cycle_code[], p_periode periode_facturation, p_promo text, p_operateur text, p_reference text, p_expediteur text, p_montant_verse numeric)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); t tenants; c jsonb; v_id uuid := gen_random_uuid(); v_actif boolean;
begin
  if v_t is null or current_app_role() not in ('DIRECTEUR', 'COMPTABLE') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select pm_actif into v_actif from saas_settings where id = 1; if not coalesce(v_actif, false) then raise exception 'PAIEMENT_MANUEL_INACTIF'; end if;
  select * into t from tenants where id = v_t; if t.statut = 'archive' then raise exception 'ECOLE_ARCHIVEE'; end if;
  if length(coalesce(trim(p_reference), '')) < 3 or length(p_reference) > 60 then raise exception 'REFERENCE_INVALIDE'; end if;
  if length(coalesce(p_operateur, '')) > 40 or length(coalesce(p_expediteur, '')) > 80 then raise exception 'CHAMP_TROP_LONG'; end if;
  if (select count(*) from abonnements where tenant_id = v_t and source = 'MANUEL' and statut = 'EN_ATTENTE') >= 3 then raise exception 'TROP_DE_DEMANDES'; end if;
  if exists (select 1 from abonnements where source = 'MANUEL' and lower(reference_externe) = lower(trim(p_reference)) and statut in ('EN_ATTENTE', 'PAYE')) then raise exception 'REFERENCE_DEJA_UTILISEE'; end if;
  c := calculer_commande(p_cycles, p_periode, p_promo, v_t);
  insert into abonnements(id, tenant_id, tenant_nom, tarif_codes, cycles, periode, mois, montant_brut, remise, montant, devise, promo_code, source, statut, merchant_reference, reference_externe, note, created_by)
  values (v_id, v_t, t.nom_ecole, array(select jsonb_array_elements_text(c->'tarif_codes')), array(select (jsonb_array_elements_text(c->'cycles'))::cycle_code), p_periode, (c->>'mois')::int, (c->>'montant_brut')::numeric, (c->>'remise')::numeric, (c->>'montant')::numeric, (c->>'devise')::char(3), nullif(c->>'promo_code', ''), 'MANUEL', 'EN_ATTENTE', 'MAN-' || replace(v_id::text, '-', ''), trim(p_reference),
          'Opérateur : ' || coalesce(nullif(trim(p_operateur), ''), '—') || ' · Expéditeur : ' || coalesce(nullif(trim(p_expediteur), ''), '—') || ' · Montant déclaré : ' || coalesce(p_montant_verse::text, '—'), auth.uid());
  perform log_audit(v_t, 'DEMANDE_PAIEMENT_MANUEL', 'abonnements', v_id::text, jsonb_build_object('montant', (c->>'montant')::numeric, 'reference', trim(p_reference)), 'UTILISATEUR');
  return jsonb_build_object('id', v_id, 'montant', (c->>'montant')::numeric, 'devise', c->>'devise');
end $$;

create or replace function abo_annuler_demande(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or current_app_role() not in ('DIRECTEUR', 'COMPTABLE') then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  update abonnements set statut = 'ANNULE', note = coalesce(note, '') || ' · Annulée par l''école' where id = p_id and tenant_id = v_t and source = 'MANUEL' and statut = 'EN_ATTENTE';
end $$;

-- Propriétaire : liste, validation, refus
create or replace function admin_demandes_manuelles() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  perform require_super_admin('SUPPORT');
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id, tenant_id, tenant_nom, cycles, periode, montant, devise, reference_externe, note, statut, created_at, paye_le from abonnements where source = 'MANUEL' and (statut = 'EN_ATTENTE' or created_at > now() - interval '120 days') order by created_at desc limit 300) x), '[]'::jsonb);
end $$;

create or replace function admin_valider_demande_manuelle(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a abonnements;
begin
  perform require_super_admin('OWNER');
  select * into a from abonnements where id = p_id for update; if not found or a.source <> 'MANUEL' then raise exception 'DEMANDE_INTROUVABLE'; end if;
  if a.statut <> 'EN_ATTENTE' and a.statut <> 'PAYE' then update abonnements set statut = 'EN_ATTENTE' where id = p_id; end if;
  return valider_paiement(p_id, null, jsonb_build_object('manuel', true, 'valide_par', auth.uid()));
end $$;

create or replace function admin_refuser_demande_manuelle(p_id uuid, p_motif text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  update abonnements set statut = 'ECHOUE', note = coalesce(note, '') || ' · Refusée : ' || left(coalesce(nullif(trim(p_motif), ''), 'paiement non retrouvé'), 200) where id = p_id and source = 'MANUEL' and statut = 'EN_ATTENTE';
end $$;

-- Nouveautés (journal des mises à jour visible des directions)
create table if not exists nouveautes (
  id bigserial primary key, version text not null unique, titre text not null, resume text not null default '',
  points jsonb not null default '[]'::jsonb, important boolean not null default false, actif boolean not null default true, publie_le timestamptz not null default now()
);
create table if not exists nouveautes_vues (user_id uuid not null, nouveaute_id bigint not null references nouveautes(id) on delete cascade, vu_le timestamptz not null default now(), primary key (user_id, nouveaute_id));
alter table nouveautes enable row level security; alter table nouveautes_vues enable row level security;
revoke all on nouveautes, nouveautes_vues from anon, authenticated;

create or replace function nouveautes_liste() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when current_tenant_id() is null then '[]'::jsonb else coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'version', n.version, 'titre', n.titre, 'resume', n.resume, 'points', n.points, 'important', n.important, 'publie_le', n.publie_le,
    'lu', exists (select 1 from nouveautes_vues v where v.user_id = auth.uid() and v.nouveaute_id = n.id)) order by n.publie_le desc) from (select * from nouveautes where actif order by publie_le desc limit 30) n), '[]'::jsonb) end;
$$;
create or replace function nouveautes_marquer_lues() returns void
language sql security definer set search_path = public as $$
  insert into nouveautes_vues(user_id, nouveaute_id) select auth.uid(), id from nouveautes where actif and current_tenant_id() is not null on conflict do nothing;
$$;
create or replace function admin_publier_nouveaute(p_version text, p_titre text, p_resume text, p_points jsonb, p_important boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform require_super_admin('OWNER');
  if length(coalesce(trim(p_version), '')) not between 1 and 30 or length(coalesce(trim(p_titre), '')) not between 3 and 140 or length(coalesce(p_resume, '')) > 600 or jsonb_typeof(coalesce(p_points, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_points, '[]'::jsonb)) > 40 then raise exception 'NOUVEAUTE_INVALIDE'; end if;
  insert into nouveautes(version, titre, resume, points, important) values (trim(p_version), trim(p_titre), coalesce(p_resume, ''), coalesce(p_points, '[]'::jsonb), coalesce(p_important, false))
  on conflict (version) do update set titre = excluded.titre, resume = excluded.resume, points = excluded.points, important = excluded.important, actif = true;
end $$;
create or replace function admin_retirer_nouveaute(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin perform require_super_admin('OWNER'); update nouveautes set actif = false where id = p_id; end $$;
create or replace function admin_nouveautes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin perform require_super_admin('SUPPORT'); return coalesce((select jsonb_agg(to_jsonb(n) order by publie_le desc) from nouveautes n), '[]'::jsonb); end $$;

insert into nouveautes(version, titre, resume, points, important) values
 ('2026.12', 'Grande mise à jour : portail parents sécurisé, cartes QR, studio de documents, examens et plus', 'Cette version apporte de nouveaux outils pour la direction, les surveillants et les familles. Vos données existantes ne sont pas modifiées.',
  '["Portail parents : chaque famille crée son propre mot de passe ; connexion rapide en scannant le QR de la carte scolaire.","Studio de documents : choisissez le modèle, les couleurs et la police de vos bulletins, relevés et cartes scolaires, ou importez votre propre modèle.","Appel et listes de présence : appel rapide par classe, feuilles d''appel, listes d''émargement et rapports d''assiduité imprimables.","Présence aux examens par QR : envoyez un lien au surveillant ; chaque scan est rattaché à la classe de l''élève et vous obtenez les listes par classe.","Scanner de carte : le personnel vérifie l''identité d''un élève en scannant sa carte.","Paiement manuel (Mobile Money, espèces) en complément du paiement en ligne.","Photos et logos jusqu''à 5 Mo."]'::jsonb, true)
on conflict (version) do nothing;

revoke all on function paiement_manuel_infos(), abo_demande_manuelle(cycle_code[], periode_facturation, text, text, text, text, numeric), abo_annuler_demande(uuid), nouveautes_liste(), nouveautes_marquer_lues() from public, anon;
grant execute on function paiement_manuel_infos(), abo_demande_manuelle(cycle_code[], periode_facturation, text, text, text, text, numeric), abo_annuler_demande(uuid), nouveautes_liste(), nouveautes_marquer_lues() to authenticated;
revoke all on function admin_maj_paiement_manuel(boolean, jsonb, text), admin_demandes_manuelles(), admin_valider_demande_manuelle(uuid), admin_refuser_demande_manuelle(uuid, text), admin_publier_nouveaute(text, text, text, jsonb, boolean), admin_retirer_nouveaute(bigint), admin_nouveautes() from public, anon;
grant execute on function admin_maj_paiement_manuel(boolean, jsonb, text), admin_demandes_manuelles(), admin_valider_demande_manuelle(uuid), admin_refuser_demande_manuelle(uuid, text), admin_publier_nouveaute(text, text, text, jsonb, boolean), admin_retirer_nouveaute(bigint), admin_nouveautes() to authenticated;

-- =====================================================================
-- LOT 17 — Nouveaux modules (agenda, annonces avec accusé de lecture, devoirs, infirmerie, rattrapages)
-- Droits initiaux copiés d'un module existant (comme pour le lot 8). Ré-exécutable.
-- =====================================================================
create temporary table _nm17(code text, application text, libelle text, ordre smallint, ref text);
insert into _nm17 values
 ('agenda',     'SERVICES',  'Agenda et calendrier scolaire',  70, 'edt'),
 ('annonces',   'SERVICES',  'Annonces et circulaires',        75, 'edt'),
 ('devoirs',    'PEDAGOGIE', 'Devoirs et travaux à rendre',    35, 'cahier'),
 ('infirmerie', 'SCOLARITE', 'Infirmerie',                     85, 'discipline'),
 ('rattrapages','PEDAGOGIE', 'Rattrapages et 2e session',      45, 'notes');
insert into modules_app(code, application, libelle, ordre) select code, application, libelle, ordre from _nm17 on conflict (code) do nothing;
insert into role_permissions(role, collection, can_read, can_write)
select rp.role, n.code, rp.can_read, rp.can_write from _nm17 n join role_permissions rp on rp.collection = n.ref on conflict do nothing;
insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
select r.role_id, n.code, r.can_read, r.can_create, r.can_update, r.can_delete, r.can_print from _nm17 n join roles_permissions_ecole r on r.module = n.ref on conflict do nothing;
drop table _nm17;

-- Accusé de lecture d'une annonce : tout membre autorisé à LIRE les annonces peut accuser réception (sans droit d'écriture)
create or replace function annonce_accuser(p_cycle cycle_code, p_id text) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id(); v_nom text;
begin
  if v_t is null or not peut('annonces', 'read') or not tenant_access(v_t, p_cycle) then raise exception 'ACCES_REFUSE' using errcode = '42501'; end if;
  select coalesce(nom_complet, 'Utilisateur') into v_nom from profiles where id = auth.uid();
  update cycle_data cd set payload = (
    select coalesce(jsonb_agg(case when x->>'id' = p_id and not exists (select 1 from jsonb_array_elements(coalesce(x->'lectures', '[]'::jsonb)) l where l->>'uid' = auth.uid()::text)
        then jsonb_set(x, '{lectures}', coalesce(x->'lectures', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('uid', auth.uid(), 'nom', v_nom, 'at', now()))) else x end), '[]'::jsonb)
    from jsonb_array_elements(cd.payload) x)
  where cd.tenant_id = v_t and cd.cycle = p_cycle and cd.collection = 'annonces' and jsonb_typeof(cd.payload) = 'array';
end $$;
revoke all on function annonce_accuser(cycle_code, text) from public, anon;
grant execute on function annonce_accuser(cycle_code, text) to authenticated;
