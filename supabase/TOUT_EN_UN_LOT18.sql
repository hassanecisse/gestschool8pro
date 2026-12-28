-- =====================================================================
-- LOT 18 — Comptabilité : application à part entière « Comptabilité » (COMPTA) avec 11 modules.
--   • le module existant « compta » (ancienne comptabilité simplifiée) devient le tableau de bord comptable ; ses données sont conservées ;
--   • 10 nouveaux modules : écritures, plan comptable, grand livre et balances, tiers, immobilisations, TVA et fiscalité,
--     états financiers, clôture, imports/exports, paramètres ;
--   • droits initiaux copiés du module « finances » (modifiables ensuite dans Rôles et permissions) ;
--   • les données sont stockées dans la table existante cycle_data (collections cpt_*) : aucune nouvelle table.
-- Ré-exécutable sans risque. Ne supprime rien.
-- =====================================================================
alter table modules_app drop constraint if exists modules_app_application_check;
alter table modules_app add constraint modules_app_application_check
  check (application in ('TABLEAU','SCOLARITE','PEDAGOGIE','FINANCES','PERSONNEL','SERVICES','CONTROLE','PARAMETRES','PETITE','COMPTA'));

create temporary table _nm18(code text, application text, libelle text, ordre smallint, ref text);
insert into _nm18 values
 ('compta',      'COMPTA', 'Tableau de bord comptable',          10, 'finances'),
 ('cpt_saisie',  'COMPTA', 'Écritures et journaux',              20, 'finances'),
 ('cpt_plan',    'COMPTA', 'Plan comptable',                     30, 'finances'),
 ('cpt_livres',  'COMPTA', 'Grand livre et balances',            40, 'finances'),
 ('cpt_tiers',   'COMPTA', 'Tiers et lettrage',                  50, 'finances'),
 ('cpt_immos',   'COMPTA', 'Immobilisations et amortissements',  60, 'finances'),
 ('cpt_fiscal',  'COMPTA', 'TVA et fiscalité',                   70, 'finances'),
 ('cpt_etats',   'COMPTA', 'États financiers',                   80, 'finances'),
 ('cpt_cloture', 'COMPTA', 'Clôture et exercices',               90, 'finances'),
 ('cpt_import',  'COMPTA', 'Imports et exports',                 95, 'finances'),
 ('cpt_param',   'COMPTA', 'Paramètres comptables',              99, 'finances');
-- le module « compta » existe déjà : il change simplement d'application (aucune donnée ni droit supprimé)
update modules_app m set application = n.application, libelle = n.libelle, ordre = n.ordre from _nm18 n where m.code = n.code;
insert into modules_app(code, application, libelle, ordre) select code, application, libelle, ordre from _nm18 on conflict (code) do nothing;
insert into role_permissions(role, collection, can_read, can_write)
select rp.role, n.code, rp.can_read, rp.can_write from _nm18 n join role_permissions rp on rp.collection = n.ref on conflict do nothing;
insert into roles_permissions_ecole(role_id, module, can_read, can_create, can_update, can_delete, can_print)
select r.role_id, n.code, r.can_read, r.can_create, r.can_update, r.can_delete, r.can_print from _nm18 n join roles_permissions_ecole r on r.module = n.ref on conflict do nothing;
drop table _nm18;
