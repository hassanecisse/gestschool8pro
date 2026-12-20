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
