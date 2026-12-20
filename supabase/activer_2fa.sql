-- ============================================================================
--  Activation de la double authentification (OTP e-mail) pour TOUS les comptes
--  À exécuter seulement APRÈS : déploiement des fonctions auth-otp et send-email,
--  secrets GMAIL_USER / GMAIL_APP_PASSWORD / OTP_SECRET définis, frontend à jour.
--  (Le propriétaire peut aussi l'activer depuis Super-Admin > Paramètres, avec test préalable.)
-- ============================================================================
update saas_settings set otp_obligatoire = true where id = 1;

-- SECOURS (e-mail en panne, personne ne peut plus se connecter) : exécuter dans le SQL Editor
--   update saas_settings set otp_obligatoire = false where id = 1;
