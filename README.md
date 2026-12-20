# GestSchool Pro SaaS — backend Supabase + FedaPay

```
supabase/
  schema.sql                      ← à exécuter UNE fois (SQL Editor) sur un projet vierge
  parts/                          ← le même schéma découpé en 6 fichiers lisibles (05 = ajouts du frontend, 06 = évolutions v2)
  functions/
    _shared/                      ← cors, clients Supabase, FedaPay, checkout, e-mail
    create-fedapay-checkout/      ← calcule le prix côté serveur, crée la transaction
    fedapay-webhook/              ← vérifie la signature, valide le paiement, prolonge les cycles
    daily-cron-checks/            ← suspensions automatiques + alertes J-7 / J-2 + e-mails
    register-school/              ← AJOUT : inscription (compte + école + essai/paiement)
    invite-staff/                 ← AJOUT : le directeur invite son personnel
web/inscription.html              ← formulaire public (pays, devises, cycles, promo, paiement)
```

## Déploiement (ordre)
1. **Projet Supabase** (PostgreSQL ≥ 15) → SQL Editor → coller `schema.sql` → Run.
2. **Authentication** : activer « Confirm email ». Créer votre compte, puis (SQL Editor) :
   `insert into super_admins(user_id,email,niveau) select id,email,'OWNER' from auth.users where email='vous@exemple.com';`
3. **Secrets** (`supabase secrets set …`) :
   `APP_URL`, `ALLOWED_ORIGINS`, `FEDAPAY_SECRET_KEY`, `FEDAPAY_ENV` (sandbox|live), `FEDAPAY_WEBHOOK_SECRET`,
   `CRON_SECRET` (longue chaîne aléatoire) ; 2FA (Lot 4) : `GMAIL_USER`, `GMAIL_APP_PASSWORD` (mot de passe d'application Google), `OTP_SECRET` (≥ 24 car.) ; optionnels : `RESEND_API_KEY`, `MAIL_FROM`, `TURNSTILE_SECRET`. Propriétaire : voir `supabase/seed_proprietaire.sql` ; activation 2FA : `supabase/activer_2fa.sql`.
   (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` sont injectées automatiquement.)
4. **Fonctions** :
   ```
   (voir DEPLOIEMENT.md : un seul `supabase functions deploy` suffit avec config.toml)
   supabase functions deploy create-fedapay-checkout
   supabase functions deploy invite-staff
   supabase functions deploy register-school     --no-verify-jwt
   supabase functions deploy fedapay-webhook     --no-verify-jwt
   supabase functions deploy daily-cron-checks   --no-verify-jwt
   ```
5. **FedaPay** : webhook → `https://<PROJET>.supabase.co/functions/v1/fedapay-webhook`, événements `transaction.approved`, `transaction.declined`, `transaction.canceled`.
6. **Cron** : activer `pg_cron` + `pg_net`, exécuter le bloc commenté de la section 24 de `schema.sql`.
7. **Formulaire** : renseigner `SUPABASE_URL` et `SUPABASE_ANON_KEY` dans `web/inscription.html`.

## Ce qui est garanti côté serveur
- Prix : uniquement `calculer_commande()` (SQL). Le client n'envoie jamais de montant.
- Anti-abus de l'essai : téléphone **et** e-mail normalisés (gmail sans points/+tag) inscrits dans `essais_utilises`, table qui survit à la suppression d'une école.
- Isolation : RLS sur toutes les tables ; `cycle_data` n'est lisible/modifiable que si l'école est `essai`/`actif`, l'essai non dépassé, le cycle actif et non expiré, hors maintenance, et si le rôle a la permission sur la collection (`role_permissions`).
- Aucune écriture directe sur `tenants`, `tenant_cycles`, `abonnements`, `audit_logs` depuis le navigateur ; une école suspendue lit toujours son état et ses abonnements (page de renouvellement : `get_mon_etat()`).
- Webhook : signature HMAC + horodatage, relecture de la transaction chez FedaPay (statut, montant, devise, référence), validation idempotente.
- Super-admins : chaque RPC `admin_*` revérifie `super_admins` (OWNER / SUPPORT). SUPPORT : prolonger (≤ 30 j), suspendre, réactiver. OWNER : tout.

## Ajouts signalés (non demandés explicitement)
1. **Edge Function `register-school`** : `register_new_school()` n'est exécutable que par `service_role` (sinon le navigateur pourrait contourner l'anti-abus). Elle ajoute validation, limite par IP, honeypot, Turnstile optionnel, rollback du compte Auth en cas d'échec.
2. **Edge Function `invite-staff`** + RPC `maj_membre` / `maj_mon_ecole` : gestion du personnel avec quotas (`max_comptes_personnel`) et garde « au moins un directeur ».
3. **Quotas** : `max_eleves` (trigger sur `cycle_data.eleves`) et `max_comptes_personnel`.
4. **`cycle_data` + `role_permissions`** : stockage des données de l'application (une ligne par collection et par cycle, versionnée) avec permissions par rôle (DIRECTEUR / COMPTABLE / CENSEUR / ENSEIGNANT), modifiables en base.
5. **Tables `pays_devises` et `devises`** (formulaire multi-pays/devises), `rate_limits`, `essais_utilises`.
6. **Délai de grâce** (`delai_grace_jours`), **inscriptions ouvertes/fermées**, `admin_enregistrer_paiement_manuel`, `admin_tableau_de_bord`, `get_mon_etat`, `get_public_config`.
7. **Envoi d'e-mails** (Resend) des alertes/suspensions/paiements, si la clé est fournie ; sinon simple journalisation.
8. **Suppression définitive** : exige que l'école soit **archivée** et la saisie exacte de son nom ; les abonnements sont conservés (tenant_id = NULL) pour la comptabilité, l'audit aussi.

## Points à vérifier / limites
- **Signature FedaPay** : format implémenté `X-FEDAPAY-SIGNATURE: t=<ts>,s=<hmac>` avec `HMAC-SHA256(secret, "<ts>.<corps>")`. Vérifiez-le dans la documentation FedaPay du jour et testez en sandbox avant la production ; la relecture de la transaction protège de toute façon contre un faux webhook.
- **Facturation en XOF** : les autres devises du formulaire sont *indicatives* (taux modifiables dans `devises`). Pour facturer en XAF/GNF, il faut confirmer leur prise en charge par FedaPay.
- **Tarifs** : valeurs de départ d'exemple dans `tarifs_cycles` — à remplacer.
- **Un paiement s'ajoute à l'essai restant** (l'échéance part de la date la plus lointaine).
- **Un code promo à 100 %** est refusé (minimum 100 FCFA) ; gérez ces cas via `admin_enregistrer_paiement_manuel`.
- Les super-admins n'ont **pas** accès aux données pédagogiques (choix de confidentialité).
- Non couvert ici : adaptation du logiciel HTML actuel pour lire/écrire `cycle_data` (corbeille, 15 versions, export), pages de connexion/renouvellement, vérification du téléphone par SMS (recommandée contre les faux numéros).
- Le schéma a été exécuté et testé sur PostgreSQL 16 avec des rôles simulés (inscription, anti-abus, RLS, expiration, maintenance, quotas, paiement rejoué, RPC admin, suppression en cascade). Les Edge Functions sont vérifiées au niveau typage uniquement : **testez-les en sandbox FedaPay**.
