-- ============================================================================
--  LOT 19 — Moteur de notation paramétrable (défaut : Mali)
--  Idempotent : peut être exécuté plusieurs fois. N'efface ni ne modifie aucune donnée existante.
--  1) colonne tenants.notation (jsonb, NULL = valeurs par défaut Mali)
--  2) reglages_notation()  : lecture par tous les comptes de l'école
--  3) maj_notation(cfg)    : écriture par le directeur (ou le droit « parametres » en modification)
--  4) portail_consulter    : même fonction qu'avant, + la configuration de notation dans « ecole »
--     (pour que le portail parents affiche les mêmes moyennes que les bulletins)
-- ============================================================================
alter table tenants add column if not exists notation jsonb;

create or replace function reglages_notation() returns jsonb
language sql stable security definer set search_path = public as $$
  select t.notation from tenants t where t.id = current_tenant_id();
$$;

create or replace function maj_notation(p_cfg jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare v_t uuid := current_tenant_id();
begin
  if v_t is null or not (current_app_role() = 'DIRECTEUR' or peut('parametres', 'update')) then
    raise exception 'ACCES_REFUSE' using errcode = '42501';
  end if;
  if not tenant_access(v_t) then raise exception 'ABONNEMENT_INACTIF'; end if;
  if p_cfg is null or jsonb_typeof(p_cfg) <> 'object' or length(p_cfg::text) > 20000 then raise exception 'REGLAGE_INVALIDE'; end if;
  update tenants set notation = p_cfg where id = v_t;
end $$;
grant execute on function reglages_notation(), maj_notation(jsonb) to authenticated, service_role;

-- Portail parents : identique à la version en vigueur, avec la clé 'notation' ajoutée dans « ecole »
create or replace function portail_consulter(p_tenant uuid, p_matricule text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_cy cycle_code; v_el jsonb; v_nom text; v_cl text;
begin
  select o_cycle, o_eleve into v_cy, v_el from _portail_eleve(p_tenant, p_matricule, p_tel);
  if v_el is null then return jsonb_build_object('erreur', 'IDENTIFIANTS_INVALIDES'); end if;
  v_nom := lower(v_el->>'nom'); v_cl := lower(coalesce(v_el->>'classe', ''));
  return jsonb_build_object('cycle', v_cy, 'eleve', v_el - 'photo',
    'ecole', (select jsonb_build_object('nom_ecole', nom_ecole, 'devise', devise_affichage, 'echelle_note_max', echelle_note_max, 'echelle_note_passage', echelle_note_passage, 'notation', notation) from tenants where id = p_tenant),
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
