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
