# Plan d'exécution v2 — GestSchool Pro SaaS

Mis à jour le 18 décembre 2026 avec les 8 évolutions majeures. **Statut : Lots 1, 2 et 3 livrés.**

## 1. Où chaque évolution est traitée

| # | Évolution | Serveur (SQL / Edge) | Interface | Lot |
|---|---|---|---|---|
| 1 | App Switcher façon Odoo | table `modules_app` (catalogue), `mes_permissions()` | **Fait** : accueil en tuiles, sous-modules par application, bouton « Applications » | **1** |
| 2 | Ouverture internationale | **Fait** : pays/devises étendus, `echelle_note_max/passage`, `tenant_cycles.libelle`, `maj_reglages_regionaux()` | Onboarding : pays, devise, échelle, libellés de cycles ; notes selon l'échelle | 2 |
| 3 | Utilisateurs illimités + rôles sur mesure | **Fait** : quota supprimé, `roles_ecole`, permissions Lecture/Création/Modification/Suppression/Impression par module, exceptions par utilisateur, RLS fine par opération | Comptes illimités **fait** ; écran Rôles et matrice de cases à cocher : lot 2 | 1 (serveur) / 2 (écran) |
| 4 | Logo d'école sur les impressions | **Fait** : bucket privé `logos-ecoles`, politiques Storage, `definir_logo()` | Import du logo ; en-tête automatique de tous les documents imprimables | 2 |
| 5a | Contrôle interne | **Fait** : audit avant/après, verrous de période, approbations à deux personnes, anomalies automatiques (notes après verrouillage, reçus annulés/modifiés/supprimés, suppression massive, ruptures de numérotation, écarts de caisse) | Écrans : anomalies, approbations, verrous, règles, piste d'audit | 3 |
| 5b | Cloche de notifications temps réel | **Fait** : `notifications_internes` + publication Realtime, fan-out par permission | Cloche dans la barre supérieure, abonnement Realtime | 3 |
| 6a | Message de bienvenue à la connexion | — | **Fait** | **1** |
| 6b | 2FA par OTP e-mail pour tous + alerte nouvel appareil | **Fait** (SQL) : `otp_*`, `sessions_2fa`, `appareils_connus`, verrou global dans `current_tenant_id()` / `is_super_admin()` ; livré **désactivé** (`otp_obligatoire = false`) | Écran de saisie du code | 4 |
| 6c | Envoi d'e-mails par Gmail SMTP | Edge Functions `auth-otp`, `send-email` (codes, alertes, inscriptions, paiements, super-admin et écoles) | — | 4 |
| 7 | Accès complet du propriétaire, **sans restriction ni trace côté écoles** | **Fait (SQL, décision du 18/12)** : politique OWNER sur toutes les données ; `admin_ouvrir_ecole()` sans motif obligatoire et sans notification ; les actions du propriétaire ne déclenchent ni contrôle, ni anomalie, ni blocage, ni notification, et sont **invisibles dans le journal de l'école** (journal d'audit réservé au côté propriétaire) | Bouton « Ouvrir l'espace de l'école » (Lot 5) ; la mention d'accès aux données figurera dans les CGU | 5 |
| 8 | PWA installable | — | **Fait** : `manifest.webmanifest`, icônes 192/512/maskable/Apple, service worker, bouton Installer | **1** |

## 2. Découpage en lots

- **Lot 1 (livré)** : schéma SQL v2 complet et testé ; App Switcher ; charte noir/blanc/or ; PWA ; message de bienvenue ; comptes illimités.
- **Lot 2 (livré)** : écran Rôles et permissions (matrice), exceptions par utilisateur, équipe ; onboarding international (pays, devise, échelle, cycles) ; logo (envoi vers Storage, en-tête des impressions).
- **Lot 3 (livré)** : Contrôle interne (écrans) ; cloche temps réel ; verrouillage de période et approbations.
- **Lot 4 (livré le 19 décembre 2026)** : 2FA OTP (Edge Functions `auth-otp`, `send-email` Gmail SMTP, alertes nouvel appareil) ; contrôle de session 2FA dans toutes les Edge Functions existantes ; passage de `otp_obligatoire` à `true`.
- **Lot 5** : accès propriétaire aux écoles (ouverture motivée, bandeau support, journal).
- **Lot 6** : fusion du logiciel de gestion scolaire dans les modules (présences, discipline, matières, emplois du temps, cahier, bulletins, examens, statistiques, enseignants, personnel, archives, corbeille), persistance serveur, migration des données locales.
- **Lot 7** : recette sur un vrai Supabase + FedaPay sandbox, planification quotidienne, factures conformes, conformité (CGU, confidentialité).

## 3. Points d'attention et décisions

1. **Accès du propriétaire aux données des écoles (évolution 7).** C'est l'inverse de ce qui avait été conçu (« aucun accès par défaut »). Implémenté avec garde-fous : motif obligatoire, trace dans l'audit, notification au directeur. Il faut l'écrire dans les CGU : le propriétaire peut voir des données d'élèves mineurs.
2. **2FA et Edge Functions.** Les Edge Functions actuelles (`invite-staff`, etc.) lisent le JWT mais pas la validation 2FA : au lot 4, elles devront vérifier `sessions_2fa`. D'ici là, `otp_obligatoire` reste à `false` pour ne pas verrouiller tous les comptes. Issue de secours : `update saas_settings set otp_obligatoire = false`.
3. **Gmail SMTP.** Il faut un mot de passe d'application Google (validation en deux étapes du compte). Limites habituelles : environ 500 messages par jour sur un compte gratuit, environ 2 000 sur Google Workspace. Au-delà de quelques centaines d'écoles, passer à un service transactionnel (la fonction est conçue pour changer de fournisseur).
4. **Devises.** L'affichage accepte EUR, USD, GBP, etc. avec des taux **indicatifs** à tenir à jour. La facturation du SaaS reste en FCFA via FedaPay ; la disponibilité de FedaPay et du Mobile Money hors zone UEMOA est à vérifier pays par pays.
5. **Contrat de données pour la détection d'anomalies.** Les règles lisent les éléments des collections : `finances` avec `type = 'recu'`, `numero`, `annule` ou `statut = 'ANNULE'`, `type = 'cloture_caisse'` avec `theorique` et `compte` ; `notes` avec `periode`. Le logiciel fusionné (lot 6) devra produire ces champs.
6. **Comptes illimités.** Le champ de tarif « nombre de comptes » n'a plus d'effet : la grille tarifaire repose désormais sur les cycles et le nombre d'élèves.
7. **PWA.** Installable uniquement en HTTPS ; sur iPhone, via Safari « Sur l'écran d'accueil ». Le hors ligne actuel ne couvre que la coquille de l'application, pas les données (synchronisation hors ligne = chantier séparé).

## 4. Ce qui est testé

SQL (PostgreSQL 16) : 2FA (accès refusé sans code, session isolée, code rejoué refusé, appareil nouveau/connu), rôles et permissions fines, exceptions par utilisateur, 33 comptes sans limite, RLS par opération, audit avant/après, anomalies, règle des quatre yeux, approbation consommée une seule fois, verrou de période, accès propriétaire journalisé avec notification, Realtime.
Navigateur (mode simulation) : tuiles filtrées par rôle, sous-modules par application, bouton Applications, comptes illimités, mobile sans débordement, zéro erreur JavaScript.
**Non testé** : Supabase réel, Edge Functions, FedaPay, Storage réel, Realtime réel.


## Décisions du 18 décembre 2026 (Lot 2)

1. Découpage confirmé : Lot 2 = rôles sur mesure, paramètres internationaux, logo ; Lot 3 = contrôle interne et cloche de notifications.
2. Modules « Bientôt disponible » conservés, avec badge discret « Bientôt » (menu latéral, matrice de droits) et mention « dont N à venir » sur les tuiles, jusqu'au Lot 6.
3. **Protection du dernier Directeur** (SQL et simulation) : impossible de le désactiver, de le rétrograder ou de le supprimer ; un directeur ne peut pas désactiver son propre compte ; il faut d'abord en nommer un autre (`promouvoir_directeur`, `retirer_directeur`).
4. **Accès propriétaire** : accès total à toutes les écoles, sans restriction et sans aucune journalisation visible des écoles clientes (exigence appliquée à la lettre).

## Lot 2 — livré

- Écrans : Rôles et permissions (liste, création, modification, duplication, suppression si non attribué ; matrice Lecture/Création/Modification/Suppression/Impression avec cases par ligne, colonne et application) ; Utilisateurs (rôle sur mesure, exceptions personnelles par utilisateur, promotion/rétrogradation des directeurs) ; Paramètres de l'école (devise, échelle de notation et note de passage, libellés des cycles, logo) ; impression à l'en-tête de l'école (logo, nom, coordonnées).
- Moteur de simulation v2 (rôles, exceptions, contrôle des droits par action création/modification/suppression) et adaptateur Supabase équivalent (RPC `creer_role`, `maj_role`, `maj_membre_v2`, `promouvoir_directeur`, `retirer_directeur`, `definir_permissions_utilisateur`, `maj_reglages_regionaux`, `maj_libelle_cycle`, `definir_logo`, Storage `logos-ecoles`).
- SQL : `07_lot2_ajustements.sql` (accès propriétaire sans trace, protection du dernier directeur, `get_mon_etat` v2).
- Non testé en conditions réelles : Supabase hébergé, Storage, Edge Functions (`invite-staff`, `register-school` modifiées mais non exécutées). Prévu au Lot 7.
- Reste pour le Lot 2 côté inscription : champs devise et échelle déjà gérés côté serveur (`register-school`) ; l'écran d'inscription publique conserve le choix du pays et de la devise ; l'échelle se règle ensuite dans les paramètres de l'école.


## Lot 3 — livré (18 décembre 2026)

- **Cachet / signature du Directeur** (facultatif) : importé dans Paramètres de l'école, à côté du logo ; stocké dans le bucket privé `logos-ecoles` (`<tenant>/cachet.<ext>`, écriture réservée au Directeur, `definir_cachet()`), imprimé automatiquement en bas de tous les documents imprimés de l'école (bulletins, reçus, attestations dès que ces modules seront fusionnés au Lot 6).
- **Contrôle interne** (`#/app/controle`) : synthèse, anomalies (prise en revue, justification, confirmation avec commentaire), approbations à deux personnes (règle des quatre yeux), verrouillage des périodes (déverrouillage soumis à accord), règles configurables (Détecter / Exiger une approbation / Bloquer, seuils), lancement d'analyse (ruptures de numérotation, écarts de caisse).
- **Séparation des tâches** : on ne traite pas sa propre anomalie ; on n'approuve pas sa propre demande ; un déverrouillage exige l'accord d'un tiers.
- **Piste d'audit** (`#/app/journal`) : valeurs avant/après, recherche, export CSV, lecture seule ; les impressions y sont journalisées. **Les actions du propriétaire n'y figurent jamais.**
- **Cloche de notifications** : barre supérieure de l'espace école et de l'espace propriétaire, compteur, panneau, « tout marquer comme lu », alerte à l'écran à l'arrivée d'une notification ; Supabase Realtime en mode serveur, actualisation toutes les 30 s en secours.
- Les modules de démonstration (finances : type « Reçu de paiement », n° de reçu, statut ; notes : période) produisent le contrat de données attendu par les règles ; le logiciel fusionné (Lot 6) devra fournir les mêmes champs.
- SQL : `08_lot3_cachet.sql` ; `schema.sql` = parties 01 à 08.
- Testé : SQL (cachet, droits) ; navigateur en simulation (parcours complet comptable → directeur → enseignant, approbations, verrous, journal, mobile). **Non testé** : Realtime réel, adaptateur Supabase du contrôle interne, notifications destinées au propriétaire à l'inscription (code écrit, non exercé).


## Réglages du 19 décembre 2026 + Lot 4 — livrés
**Interface** : thème **Clair par défaut** (fond #F8F9FA, cartes blanches à bordure fine, texte anthracite) ; bouton Clair/Sombre dans la barre supérieure (mémorisé dans le navigateur).

**Compte propriétaire** : `superadmin0707@gmail.com` (OWNER). Simulation : mot de passe `Owner#2026!`. Supabase : créer le compte dans Authentication > Users (e-mail confirmé) puis exécuter `supabase/seed_proprietaire.sql` (fonction `proprietaire_configurer`, partie 09). Étanchéité : aucune promotion automatique par e-mail ; un compte de `super_admins` ne peut jamais devenir membre d'une école (trigger `trg_profil_interdit_super_admin`) ; `register-school`, `invite-staff` et `admin-create-school` refusent ces adresses ; les routes/RPC admin exigent `super_admins` ; les écoles n'ont aucune visibilité (RLS forcée). Autres administrateurs : invités par le propriétaire (Équipe super-admin) ou insérés dans `super_admins`.

**Impressions** : bulletins/relevés/notes → choix A4/A3 et Portrait/Paysage (`@page` dynamique, en-têtes de tableau répétés, lignes jamais coupées) ; reçus → demi-feuille A5 (paysage) ou A4, option **double exemplaire** sur une A4 (souche École + souche Parent, ligne de coupe). Cachet/signature du Directeur en pied de tous les documents ; chaque impression est journalisée. Les choix sont mémorisés.

**Lot 4 (2FA)** : Edge Functions `auth-otp` (sante / envoyer / verifier : code à 6 chiffres haché HMAC, 5 codes/10 min, essais limités, appareil enregistré, alerte « nouvel appareil » hors première connexion) et `send-email` (interne, Gmail SMTP par mot de passe d'application, Resend en repli) ; `_shared/email.ts` mis à jour ; vérification de session 2FA (`exiger2fa`) dans `invite-staff`, `admin-create-school`, `admin-test-webhook`, `create-fedapay-checkout` ; écran de saisie du code (6 cases, collage, renvoi après 45 s) ; en simulation le code s'affiche à l'écran.
Secrets à définir : `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `OTP_SECRET` (≥ 24 caractères), `MAIL_FROM` (facultatif).
**Activation** : `otp_obligatoire` reste à `false` par défaut dans le schéma (sinon personne ne pourrait se connecter avant le déploiement des fonctions). Le propriétaire l'active depuis Paramètres (refus automatique si l'e-mail n'est pas configuré) ou via `supabase/activer_2fa.sql`. Secours : `update saas_settings set otp_obligatoire=false;`.

**Testé** : SQL partie 09 (PG16) ; navigateur : fe2 25, fe4 19, fe5 37, fe6 31, impression (fe7), 2FA simulation (fe8). **Non testé** : Edge Functions (pas de Deno ici), SMTP Gmail réel, Supabase réel.


## Lots 5 et 6 — livrés (19 décembre 2026), logiciel renommé GestSchool Pro

**Lot 5 — Ouvrir l'espace de l'école (OWNER uniquement)** : bouton dans la liste des écoles et la fiche école ; le propriétaire agit comme Directeur de l'école, y compris suspendue ou expirée, avec toutes les permissions. Bandeau « Mode support » avec bouton « Quitter l'école ». Aucune trace côté école : pas de contrôle ni d'anomalie, pas de notification, journal de l'école sans ligne du propriétaire (seule `ACCES_PROPRIETAIRE` reste visible côté propriétaire). SQL partie 10 : `support_etat(tenant)` et `support_permissions()` (OWNER). Le niveau SUPPORT n'a pas cette fonction.

**Lot 6 — modules scolaires fusionnés** (sur les collections par cycle, droits fins par module, comptes illimités) : élèves (matricule automatique, parent, téléphone), classes, matières (coefficients), notes (contrôle de l'échelle), présences (appel de classe en un écran), discipline, emplois du temps (refus des conflits classe / enseignant / salle, impression en grille par classe), cahier de textes, examens, bulletins (moyennes pondérées, rangs avec ex æquo, appréciation, décision annuelle, bulletin individuel, tous les bulletins, récapitulatif, relevé de notes ; A4/A3 portrait/paysage), statistiques (effectifs, réussite par classe, assiduité, trésorerie, tableau d'honneur, discipline), cartes scolaires (85,6 × 54 mm, 10 par page), communication aux parents (modèles, liens WhatsApp), enseignants, personnel, archives (clôture d'année, consultation, export, réinitialisation facultative), sauvegardes et corbeille (suppression douce restaurable, sauvegarde/restauration JSON). Les reçus et la finance restent soumis au contrôle interne (suppression réelle conservée pour détecter les reçus supprimés).

**Écarts assumés par rapport à l'ancien logiciel autonome** (`Gestion_Scolaire.html`) : version simplifiée et native ; pas encore d'import Excel d'élèves, de paie détaillée, de photos d'élèves, de frais scolaires par échéance ni d'examens avec centres multiples. À traiter selon vos priorités.

**Testé** (simulation) : fe10 (parcours complet des modules), fe9 (mode support), régressions fe2/fe4/fe5/fe6/fe7/fe8. **Non testé** : Supabase réel, Edge Functions, SMTP.


## Lot 6 bis — extensions livrées (19 décembre 2026)

- **Import Excel / CSV** (bouton « Importer » dans élèves, notes, classes, matières, enseignants, personnel, examens) : lecture native des fichiers .xlsx et .csv (sans bibliothèque externe), reconnaissance des en-têtes par synonymes (accents ignorés), aperçu, contrôle des champs obligatoires et des notes hors échelle, détection des doublons, création facultative des classes manquantes, modèle CSV téléchargeable. L'import passe par le même circuit que la saisie manuelle (droits, contrôle interne, journal).
- **Photos d'élèves** : ajout par ligne, recadrage carré et réduction automatiques (180 px, environ 1,5 Ko à 10 Ko), affichées dans la liste et sur la carte scolaire.
- **Paie détaillée** (`/app/paie`, droits du module Personnel) : fiches mensuelles générées pour les enseignants et le personnel, primes, heures supplémentaires, retenues, avances, net, paiement daté avec mode, bulletin de paie individuel, état de paie global (A4/A3, portrait/paysage).
- **Frais scolaires par échéance** (`/app/frais`, droits du module Finances) : échéancier par classe (montant annuel réparti en échéances), situation par élève (exigible à ce jour, payé, retard, prochaine échéance, statut), encaissement avec reçu numéroté suivant (impression A5/A4 avec double exemplaire), relevé de situation, liste des retards. Les reçus restent soumis au contrôle interne ; un reçu annulé n'est plus compté.
- **Examens avec centres multiples** (`/app/centres`, droits du module Examens) : centres avec capacité et préfixe de table, répartition automatique par ordre alphabétique en respectant les capacités, listes par centre, convocations.
- **Limites connues** : les photos sont stockées dans les données du cycle (adaptées à quelques centaines d'élèves ; un stockage de fichiers dédié serait préférable au-delà) ; la paie n'est pas comptabilisée automatiquement dans les dépenses ; pas de remises de fratrie ni de pénalités de retard.
- **Testé** (simulation) : fe11 (import xlsx/csv, photo, paie, frais, centres, cartes), fe10, fe9, fe6, fe5, fe4. Ces tests de navigateur échouent parfois par délai d'attente quand on les enchaîne sans relancer le navigateur ; ils passent isolément.


---
## LOT 7 — Version de lancement (19/12/2026)
**Livré :**
- **Correctif maintenance** : migration automatique de l'état local (compte propriétaire recréé, maintenance coupée), bouton « Désactiver la maintenance » (bandeau Super-Admin), `supabase/secours.sql`.
- **Cycle 3 — Technique & Professionnel** (commandable : 20 000 / 55 000 / 200 000 FCFA ; pack 3 cycles 42 000 / 115 000 / 420 000) : classes avec diplôme (CAP, BEP, BT, Bac Pro…), filière, spécialité ; matières Théorie / TP / Pratique en entreprise ; page **Stages en entreprise** (entreprise d'accueil, maître de stage, période, note de stage, note de soutenance, fiche d'évaluation imprimable) ; **bulletins et relevés PRO** (moyennes théorie / TP, stage, A4/A3).
- **Cycle UNIV** : reporté ; reste dans l'énumération `cycle_code` et les tarifs (« Bientôt disponible »).
- **Inscription 100 % internationale** : pays (≥ 50), devise libre, barème /20 /10 /100 ou lettres A–F, trimestres ou semestres, combinaison libre des 3 cycles avec prix dynamique (`calculer_commande`).
- **E-mails (Gmail SMTP via Secrets)** : nouvelle inscription → propriétaire + bienvenue école ; paiement (client + propriétaire) ; prolongation ; réactivation ; suspension ; alertes J-7 / J-2 et expiration (cron) ; 2FA ; nouvel appareil ; invitation du personnel ; **diffusion à toutes les écoles** (Super-Admin → E-mails & diffusion, avec test et historique).
- **Recherche globale** sur l'accueil (élèves, enseignants, personnel, classes, matières ; tous cycles ; respecte les permissions).
- **Paquet** : `DEPLOIEMENT.md`, `vercel.json`, `scripts/build.mjs` (config.js depuis variables d'environnement), `supabase/migrations`, `config.toml`, `cron.sql`, `.env.example`, `.gitignore`.

**Reste (Lot 8 / après déploiement)** : recette réelle (Supabase, Gmail, FedaPay), CGU et politique de confidentialité, cycle Universitaire.


---
## LOT 8 — Cahier des charges final (20/12/2026)
**Livré :**
- **Accueil en 8 tuiles** (grille compacte 4 colonnes, 3 sur mobile, icône dans un carré arrondi + titre) : Tableau de bord · Scolarité · Pédagogie & Notes · Finances · Personnel & RH · Services & Portail · Contrôle Interne · Paramètres. Chaque tuile n'ouvre que ses sous-modules ; recherche globale conservée ; thème clair par défaut + bascule + cloche.
- **Finances** : remises/bourses/prises en charge (fratrie automatique, bourse partielle/totale, exonération enfants d'enseignants, ONG/tiers) avec **net à payer recalculé** (aussi dans « Frais scolaires par échéance ») ; dépenses & **trésorerie Caisse/Banque** (salaires payés reversés automatiquement en charges) ; **stocks** (entrées/sorties, alerte au seuil minimum) ; **Comptabilité générale V2** (plan comptable, règles d'imputation modifiables, journal généré en lecture seule, export CSV).
- **Scolarité** : inscriptions/réinscriptions ; **passage en classe supérieure** (admis promus, redoublants maintenus, historique conservé, arriérés → « Solde antérieur N-1 », trop-perçus → avoir) ; **documents officiels** avec logo + cachet (certificat de scolarité, de fréquentation, attestation de réussite, certificat de travail, convocation des parents).
- **Personnel & RH** : contrats/dossiers, congés/absences (jours calculés), pointage des vacations (heures × taux), paie détaillée (existante) rattachée à cette tuile.
- **Services & Portail** : cantine, transport, bibliothèque ; **préinscription en ligne** (formulaire public → validation par le secrétariat → dossier élève) ; **portail Parents/Élèves** (matricule + téléphone) : notes, absences, situation financière + **boutons d'action** : écrire à l'école (messagerie), demander des informations supplémentaires, justifier une absence, paiement/échéancier ; réponses visibles sur le portail.
- **Tableau de bord Direction** (KPI selon droits, alertes, effectifs par classe, export des données) et **Assistant intelligent local** (aucune API externe ; répond sur les données réelles ; **hérite des droits de l'utilisateur** et refuse poliment sans accès) : effectifs, impayés, prévision d'impayés, trésorerie, réussite, meilleurs élèves, décrochage, absences, stocks, personnel, fiche élève. **Appréciation automatique** du conseil de classe sur les bulletins.
- SQL : `13_lot8_modules.sql` (catalogue 8 applications + 18 nouveaux modules, droits des rôles existants copiés d'un module de référence, fonctions publiques sécurisées).
**Testé** (simulation) : fe14 (structure 8 tuiles, 31 pages/modules), fe15 (parcours complet : fratrie, net, trésorerie, stocks, RH, passage + reports, documents, préinscription, portail, assistant et droits) + régressions fe2–fe13. SQL appliqué sur PostgreSQL 16 (schéma complet + fonctions publiques + anti-force-brute). **Non testé** : Supabase réel, Edge Functions, Gmail, FedaPay.
**Limites assumées** : (corrigé au Lot 9 : les vacations alimentent la paie) ; comptabilité V2 = structure et journal, pas de grand livre ; assistant à règles (pas de langage libre illimité) ; cycle Universitaire reporté.


---
## LOT 9 — Version finale avant première publication
- Paie : bouton « Intégrer les vacations » (pointage du mois → fiches de paie), pointage marqué « Payé » au paiement.
- Rapports de direction en un clic (`/app/rapports`) : effectifs, finances, résultats, assiduité par classe et par mois, personnel, stocks ; impression avec logo/cachet ; respecte les permissions (module `rapports`).
- Relances en lot (WhatsApp / copie / e-mail) avec modèle modifiable.
- E-mails aux familles quand l'école répond sur le portail (Edge Function `notify-family`, limites 100/appel et 300/jour/école).
- Portail : e-mail optionnel, informations de paiement de l'école, signalement de paiement.
- E-mail propriétaire : `superadmin0707@gmail.com` (migration locale + SQL + docs).
- Sécurité : CSP, HSTS, COOP/CORP ; révocation des fonctions publiques pour `anon` (sauf 6 fonctions publiques) ; plafond global portail ; taille max des données ; `verifier_securite.sql` ; `scripts/verify.mjs`.
- Limites assumées : Supabase/Gmail/FedaPay réels non testés en production ; pas d'audit externe ; cycle Universitaire et CGU/confidentialité reportés ; FedaPay par école non implémenté.

### Lot 9 bis (20/12/2026) — graphiques, paiement des frais en ligne, textes juridiques
- **Tableau de bord** : 6 graphiques SVG natifs (anneau filles/garçons, effectifs par classe, anneau des paiements « encaissé / en retard / à venir », restes à payer par classe, encaissements et dépenses sur 6 mois, réussite par classe en vert/or/rouge), chacun avec une phrase de lecture ; ils respectent les droits de l'utilisateur ; lisibles sur mobile et en thème sombre.
- **Paiement des frais depuis le portail** : FedaPay **par école** (l'argent va sur le compte de l'école). Directeur : bouton « Paiement en ligne (FedaPay) » ; clé chiffrée AES-GCM côté serveur (`PAY_KEY_SECRET`) et jamais renvoyée au navigateur ; famille : « Payer en ligne » (montant prérempli = reste à payer) ; confirmation uniquement par relecture de la transaction chez FedaPay (webhook idempotent, montant/devise contrôlés) ; historique « Mes paiements en ligne » au portail ; côté école, liste « Paiements en ligne » et création du reçu numéroté en un clic (le contrôle interne reste intact).
- SQL `14_lot9_paiement_portail.sql` ; fonctions Edge `school-fedapay-config`, `portal-pay`, `portal-pay-webhook`.
- **Documents** : `docs/CGU.md`, `docs/CONFIDENTIALITE.md` (publiés sur le site, lien dans l'inscription), `docs/RECETTE.md` (cahier de recette réelle). Les champs entre crochets et la relecture juridique restent à faire par vous.
- Non testé en réel : FedaPay (sandbox/live), Gmail, Supabase hébergé.

## LOT 10 — Cycle « Petite enfance » : Crèche et Jardin d'enfants (20/12/2026)
- **Un seul cycle, deux espaces** : valeur `PETITE_ENFANCE` ; chaque groupe (classe) est rattaché à l'espace **Crèche** (3 mois à 3 ans) ou **Jardin d'enfants** (3 à 6 ans) ; l'espace de l'enfant se déduit de son groupe. Tarif = grille du Fondamental (modifiable par le propriétaire). Commandable à l'inscription, dans l'espace propriétaire (création d'école, encaissement manuel, détail d'une école).
- **Application « Petite enfance »** (visible uniquement si le cycle est actif) : Espaces Crèche et Jardin (vue d'ensemble), Fiche santé et allergies, Personnes autorisées, Arrivées et départs, Journal du jour, Carnet d'évolution, Garderie et frais mensuels.
- **Évaluation par compétences** (hypothèse retenue : aucun choix exprimé) : acquis / en cours / à encourager, 9 domaines, carnet imprimable, sans note ni moyenne ; le portail des familles masque notes et moyenne pour ce cycle.
- **Sécurité** : le départ n'est proposé qu'aux personnes autorisées (autre personne = justification + signalement) ; les données de santé ne sortent jamais vers le portail (testé en SQL et en navigateur) ; droits copiés de modules de référence (`eleves`, `presences`, `notes`, `finances`) et réglables par rôle.
- **Portail** : journal du jour (21 derniers jours, uniquement les fiches marquées visibles) et carnet d'évolution.
- SQL `15_lot10_petite_enfance.sql` ; **base existante** : appliquer `migrations/202612200015a_petite_enfance_enum.sql` SEUL, puis `202612200015b_petite_enfance.sql`. Base vierge : `schema.sql` suffit.
- Tests : `fe19` (30 contrôles), non-régression des lots précédents inchangée.
- Non testé en réel : Supabase hébergé (migration testée sur PostgreSQL local, rejouable sans effet).
