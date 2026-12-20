# Frontend — GestSchool Pro SaaS

Un seul fichier : `gestion_scolaire_saas.html` (HTML5 / CSS3 / JS moderne, sans build, sans dépendance en mode simulation). Sources lisibles dans `src/` (`./build.sh` ré-assemble le fichier).

## Deux modes, même code d'interface
| Mode | Quand | Données |
|---|---|---|
| **Simulation** | `CONFIG.SUPABASE_URL` / `SUPABASE_ANON_KEY` vides (défaut) | moteur en mémoire locale (localStorage `gs_saas_sim_v1`) qui reproduit les règles du serveur |
| **Supabase** | les deux clés renseignées (début de `src/10_utils.js`, puis `./build.sh`) | RPC, tables et Edge Functions du dossier `supabase/` |

Ouvrez simplement le fichier dans un navigateur : tout est testable immédiatement.

## Comptes de démonstration (simulation)
Super-admin OWNER `superadmin0707@gmail.com` / `Owner#2026!` · SUPPORT `support@saas.ml` / `Support#2026!` ·
Écoles (mot de passe `Demo#2026!`) : `dir.actif@demo.ml`, `comptable@demo.ml`, `censeur@demo.ml`, `enseignant@demo.ml`, `dir.essai@demo.ml` (essai 12 j), `dir.j2@demo.ml` (J-2), `dir.expire@demo.ml` (suspendu), `dir.archive@demo.ml`.

## Tester l'expiration
Bouton **Simulation** (bas droit) : avancer le temps de +1/+7/+15/+30/+90 jours, puis « Contrôles quotidiens » (équivalent de `daily-cron-checks`). Une école expirée ne voit plus que l'écran de renouvellement ; un paiement simulé (passerelle FedaPay factice, succès ou échec) la réactive.

## Passage en production
1. `supabase/schema.sql` (inclut `parts/05`), déployer les 7 Edge Functions (`register-school`, `invite-staff`, `create-fedapay-checkout`, `daily-cron-checks`, `admin-create-school`, `admin-test-webhook` avec JWT ; `fedapay-webhook` avec `--no-verify-jwt`), secrets : voir `README.md`.
2. Renseigner les clés dans `CONFIG`, rebuild, héberger le fichier (Netlify, Vercel, Supabase Storage…).
3. Créer le premier OWNER : `insert into super_admins(user_id,email,niveau) values (…,'OWNER')`.

## Limites connues
- Adaptateur Supabase et Edge Functions non exécutés contre un vrai projet / un vrai compte FedaPay (SQL, lui, testé sur PostgreSQL 16).
- En simulation : mots de passe hachés SHA-256 côté navigateur (démo uniquement), e-mail auto-confirmé.
- Les modules de l'espace école (élèves, classes, notes, finances) sont un CRUD de démonstration sur `cycle_data` ; le logiciel scolaire complet s'y branche.
- Les super-admins n'ont volontairement aucun accès aux données pédagogiques des écoles.
- Factures : mentions légales (NIF/RCCM) à renseigner dans `CONFIG.BRAND`.
- Format de signature du webhook FedaPay (`t=…,s=…`) à vérifier dans la documentation FedaPay.

## Lot 1 (v2) — nouveautés
- **App Switcher** : `#/app` affiche les applications (Scolarité, Pédagogie & Notes, Finances, Personnel, Contrôle Interne, Paramètres) selon les permissions ; un clic ouvre uniquement les sous-modules de l'application ; « Applications » ramène à la grille.
- **Comptes illimités** : plus aucun quota de comptes (serveur et interface).
- **PWA** : `manifest.webmanifest`, `sw.js`, dossier `icons/` à publier **à côté** de `gestion_scolaire_saas.html` (HTTPS requis).
- Serveur : `supabase/parts/06_evolutions_v2.sql` (inclus dans `schema.sql`). Voir `PLAN_EXECUTION.md`.


## Lot 2 (v2) — rôles, paramètres internationaux, logo
- `src/66_roles.js` : pages `#/app/roles`, `#/app/roles/edit/:id`, `#/app/equipe`, `#/app/equipe/droits/:id`, `#/app/ecole`, helpers `printSchool` (en-tête logo), `money` (devise de l'école), `applyCycleLabels`.
- Simulation : `S.v = 2` (nouvelle base de démo au premier chargement), tables `roles`, `rperms`, `uperms`.
- Mode Supabase : exécuter `supabase/schema.sql` (parties 01 à 07) ; créer le bucket via la partie 06 ; déployer `invite-staff` et `register-school` mis à jour.
- Propriétaire : aucune action du propriétaire n'est visible côté école (journal, notifications, anomalies).

## Lot 3 (v2) — contrôle interne, journal, cloche, cachet
- `src/67_controle.js` : cloche (`bellHTML`, `initBell`), pages `#/app/controle` (5 onglets) et `#/app/journal`.
- Simulation `S.v = 3` : tables `regles`, `verrous`, `approb`, `anomalies`, `nint` ; contrôles exécutés dans `dataSave` (miroir du déclencheur SQL `trg_cycle_data_controle`).
- Mode Supabase : exécuter `supabase/schema.sql` (parties 01 à 08).
