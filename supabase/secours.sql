-- ============================================================================
--  SECOURS — à exécuter dans le SQL Editor Supabase si vous êtes bloqué
-- ============================================================================
-- 1) Désactiver le mode maintenance (et la double authentification obligatoire)
update saas_settings set mode_maintenance = false, otp_obligatoire = false where id = 1;

-- 2) Vérifier votre compte propriétaire
select u.email, s.niveau from super_admins s join auth.users u on u.id = s.user_id;

-- 3) Si la liste est vide : recréez le compte dans Authentication > Users (Add user, e-mail confirmé) puis
-- select proprietaire_configurer('superadmin0707@gmail.com');
