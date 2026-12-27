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
