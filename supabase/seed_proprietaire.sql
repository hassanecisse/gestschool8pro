-- Configuration de l'identifiant propriétaire (à exécuter une fois dans le SQL Editor Supabase)
-- 1) Authentication > Users > Add user : superadmin0707@gmail.com + mot de passe fort (cocher « Auto Confirm User »)
-- 2) Exécuter :
select proprietaire_configurer('superadmin0707@gmail.com');
-- Inviter ensuite d'autres administrateurs : depuis l'espace Super-Admin (Équipe) ou
--   insert into super_admins(user_id,email,niveau) select id,email,'SUPPORT' from auth.users where email='collegue@exemple.com';
