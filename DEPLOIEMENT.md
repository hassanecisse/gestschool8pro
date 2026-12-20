# GestSchool Pro — Guide de déploiement (Supabase + GitHub + Vercel)

Durée : ≈ 45 min. Ordre à respecter.

## 0. Contenu du paquet
```
frontend/            application (source dans src/, fichier assemblé gestion_scolaire_saas.html)
scripts/build.mjs    génère dist/ (index.html + config.js depuis les variables Vercel)
vercel.json  package.json  .gitignore  .env.example
supabase/
  migrations/        16 fichiers SQL numérotés (à appliquer dans l'ordre)
  schema.sql         les mêmes 12 parties concaténées (pour le SQL Editor)
  functions/         12 Edge Functions (+ _shared)
  config.toml        réglages des fonctions
  seed_proprietaire.sql   compte propriétaire superadmin0707@gmail.com
  activer_2fa.sql    active la double authentification (après avoir configuré Gmail)
  cron.sql           planification quotidienne (alertes J-7 / J-2, expirations)
  secours.sql        SORTIE DE SECOURS : désactive la maintenance / la 2FA si vous êtes bloqué
```

## 1. Supabase
1. Créez un projet (PostgreSQL ≥ 15). Notez **Project URL**, **anon key**, **service_role key** (cette dernière ne doit jamais quitter Supabase).
2. **Authentication → Providers → Email** : activer « Confirm email ». **URL Configuration** : Site URL = l'adresse Vercel (étape 3).
3. **SQL Editor** : coller `supabase/schema.sql` → Run. (Ou `supabase db push` avec la CLI : le dossier `migrations/` est prêt.)
   - **Base déjà installée (mise à jour Petite enfance)** : dans le SQL Editor, exécutez d'abord `migrations/202612200015a_petite_enfance_enum.sql` **seul** (Run), puis `migrations/202612200015b_petite_enfance.sql`. Sans effet si déjà appliqué. Ensuite, redéployez les fonctions Edge (`supabase functions deploy`) pour qu'elles acceptent le nouveau cycle.
4. **Compte propriétaire** : *Authentication → Users → Add user* avec `superadmin0707@gmail.com` (cochez « Auto confirm »), puis dans le SQL Editor exécutez `supabase/seed_proprietaire.sql`.
5. **Secrets** (*Edge Functions → Secrets*, ou `supabase secrets set …`) — **c'est ici que vous saisissez vos identifiants Gmail** :

   | Secret | Valeur |
   |---|---|
   | `GMAIL_USER` | votre adresse Gmail d'envoi |
   | `GMAIL_APP_PASSWORD` | mot de passe d'application Google (compte Google → Sécurité → validation en 2 étapes → Mots de passe d'application) |
   | `MAIL_FROM` | `GestSchool Pro <votre.compte@gmail.com>` (facultatif) |
   | `OTP_SECRET` | chaîne aléatoire ≥ 24 caractères |
   | `CRON_SECRET` | chaîne aléatoire longue |
   | `APP_URL` / `ALLOWED_ORIGINS` | adresse Vercel (sans « / » final) |
   | `OWNER_EMAIL` | `superadmin0707@gmail.com` (destinataire de secours des alertes propriétaire) |
   | `FEDAPAY_SECRET_KEY`, `FEDAPAY_ENV`, `FEDAPAY_WEBHOOK_SECRET` | depuis FedaPay (compte de l'ÉDITEUR : abonnements GestSchool Pro uniquement) |
   | `PAY_KEY_SECRET` | **nouveau** — chaîne aléatoire d'au moins 32 caractères (ex. `openssl rand -base64 36`). Sert à chiffrer les clés FedaPay des écoles. **À conserver : si vous la changez, les écoles doivent ressaisir leur clé.** |

   Aucun identifiant n'est écrit dans le code : tout passe par ces secrets.
6. **Déployer les fonctions** (CLI : `supabase login`, `supabase link --project-ref <REF>`) :
   `supabase functions deploy` (déploie toutes les fonctions ; `config.toml` désactive la vérification JWT automatique, chaque fonction contrôle elle-même l'appelant).
7. **FedaPay** : webhook → `https://<REF>.supabase.co/functions/v1/fedapay-webhook`.
8. **Cron** : activer les extensions `pg_cron` et `pg_net`, puis exécuter `supabase/cron.sql` après remplacement de `<PROJET>` et `<CRON_SECRET>`.
9. **Après** avoir vérifié qu'un e-mail de test part bien (Super-Admin → E-mails & diffusion → « Envoyer un test »), exécutez `supabase/activer_2fa.sql` pour exiger la double authentification.

## 2. GitHub
```
git init && git add . && git commit -m "GestSchool Pro v1"
git branch -M main && git remote add origin https://github.com/<vous>/gestschool-pro.git && git push -u origin main
```
`.gitignore` exclut `.env`, `dist/` et toute clé. Ne commitez jamais de secret.

## 3. Vercel
1. *Add New → Project* → importez le dépôt GitHub. Framework : **Other** (vercel.json fournit build et dossier de sortie).
2. *Environment Variables* : `SUPABASE_URL` et `SUPABASE_ANON_KEY` (clé **anon** uniquement — le build refuse la clé service_role).
3. Deploy. Copiez l'adresse obtenue dans Supabase (Site URL, `APP_URL`, `ALLOWED_ORIGINS`) puis redéployez les fonctions si vous avez changé les secrets.
4. (Optionnel) domaine personnalisé : Vercel → Domains, puis mettez à jour les mêmes réglages.

## 4. Vérifications finales (recette)
- Connexion `superadmin0707@gmail.com` → espace Super-Admin ; une école inscrite n'y a aucun accès.
- Inscription d'une école test (3 cycles, devise, barème, semestres) → e-mail « Nouvelle inscription » reçu + e-mail de bienvenue à l'école.
- Paiement FedaPay sandbox → e-mails de paiement (client + propriétaire) et prolongation.
- Directeur → « Utilisateurs » → inviter un membre : e-mail d'invitation reçu.
- Super-Admin → E-mails & diffusion → test puis envoi général.

## 4 bis. Liens publics (Lot 8)
- Préinscription en ligne : `https://VOTRE-SITE/#/preinscription/<identifiant-école>` ; portail Parents / Élèves : `https://VOTRE-SITE/#/portail/<identifiant-école>`.
- Les écoles copient ces liens depuis Services & Portail (boutons « Lien du formulaire public » / « Lien du portail parents »).
- Accès sans compte uniquement via les fonctions SQL `info_publique_ecole`, `deposer_preinscription`, `portail_consulter`, `portail_envoyer` (aucune table exposée ; 10 échecs/heure/matricule, 40 préinscriptions/heure/école).

## 4 ter. Lot 9 — dernières étapes avant publication

1. **Fonctions Edge** : déployer aussi `notify-family` (e-mails aux familles), `school-fedapay-config`, `portal-pay` et `portal-pay-webhook` (paiement des frais depuis le portail) avec `--no-verify-jwt`.
2. **Propriétaire** : créez l'utilisateur Auth `superadmin0707@gmail.com` (Authentication > Users > Add user, mot de passe provisoire), puis dans l'éditeur SQL : `select proprietaire_configurer('superadmin0707@gmail.com');`. Changez le mot de passe dès la première connexion. Secret `OWNER_EMAIL` = ce même e-mail.
3. **Authentication > Providers > Email** : longueur minimale du mot de passe ≥ 10, activer « Leaked password protection » (plan Pro), confirmation d'e-mail activée, activer la double authentification (MFA TOTP) pour le compte propriétaire.
4. **Database > Backups** : activer PITR (plan Pro) ou planifier un export quotidien.
5. **Contrôle SQL** : exécuter `supabase/verifier_securite.sql` ; résultat attendu : « OK — aucune anomalie détectée ».
6. **Contrôle du site déployé** : `node scripts/verify.mjs https://votre-app.vercel.app https://XXXX.supabase.co VOTRE_ANON_KEY` (en-têtes CSP/HSTS, tables illisibles par `anon`).
7. **Paiement des frais scolaires depuis le portail (FedaPay par école)** : chaque école crée SON compte FedaPay, puis le Directeur ouvre Services & Portail > Portail > « Paiement en ligne (FedaPay) », colle sa clé secrète (sk_…), copie l'adresse du webhook affichée dans son tableau de bord FedaPay (événements transaction.approved/declined/canceled), choisit l'environnement et active. L'argent arrive sur le compte de l'école ; le comptable transforme chaque paiement confirmé en reçu (Frais scolaires > Paiements en ligne). Vous (l'éditeur) n'encaissez jamais ces fonds. Testez d'abord en sandbox.
8. **Textes juridiques** : `docs/CGU.md` et `docs/CONFIDENTIALITE.md` sont affichés sur le site (`#/cgu`, `#/confidentialite`). Complétez les champs entre crochets, faites relire par un juriste, puis régénérez le site (`frontend/src/build.sh` si vous modifiez les .md, ou demandez-moi de le faire).
9. **Recette réelle** : suivez `docs/RECETTE.md` (cases à cocher) avant l'ouverture au public.

## 5. Dépannage — « Je suis bloqué (maintenance, 2FA) »
SQL Editor → exécuter `supabase/secours.sql`. En espace Super-Admin, le bandeau jaune « Mode maintenance actif » porte un bouton **Désactiver la maintenance**. Le mode maintenance ne bloque jamais le propriétaire ni la page de connexion.

## 6. Mise à jour future : cycle Universitaire / Supérieur
Le type `UNIV` existe déjà dans la base (énumération `cycle_code`) et dans les tarifs (non commandable, « Bientôt disponible »). Son activation ultérieure se fera par une nouvelle migration sans toucher aux données existantes.
