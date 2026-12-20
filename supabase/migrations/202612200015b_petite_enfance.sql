-- =====================================================================
-- LOT 10 — Cycle « Petite enfance » (Crèche + Jardin d'enfants) : nouvelle application « Petite enfance »
--   Modules : espace, fiche santé et allergies, personnes autorisées, arrivées/départs, journal du jour,
--   observations (carnet d'évolution), garderie. Idempotent. Ne supprime rien.
--   NB (base existante) : exécuter d'abord migrations/202612200015a_petite_enfance_enum.sql SEUL (ajout de la valeur d'énumération),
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
