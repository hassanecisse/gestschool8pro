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
