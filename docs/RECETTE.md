# Cahier de recette réelle — GestSchool Pro

À dérouler **une fois** sur le vrai Supabase + Vercel avec FedaPay en mode **sandbox**, avant d'ouvrir au public. Cochez chaque ligne et notez la date et les remarques. **Critère d'ouverture : aucune ligne « Bloquant » en échec.**

Pré-requis : un projet Supabase vierge, le site déployé sur Vercel, les secrets renseignés (voir DEPLOIEMENT.md), 3 adresses e-mail de test, un téléphone Mobile Money de test FedaPay.

## A. Infrastructure (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| A1 | Exécuter les 14 fichiers SQL dans l'ordre | Aucune erreur | ☐ |
| A2 | Lancer `verifier_securite.sql` | « OK — aucune anomalie détectée » (après création du propriétaire) | ☐ |
| A3 | `node scripts/verify.mjs <site> <supabase> <anon>` | « Tout est conforme » | ☐ |
| A4 | Déployer toutes les fonctions Edge | Aucune erreur de déploiement | ☐ |
| A5 | Ouvrir le site en HTTPS, installer l'application (PWA) | Page chargée, bouton Installer disponible | ☐ |

## B. Propriétaire (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| B1 | Créer l'utilisateur Auth + `proprietaire_configurer(...)` | Connexion à l'espace Super-Admin | ☐ |
| B2 | Changer le mot de passe, activer la double vérification | Reconnexion avec le nouveau mot de passe | ☐ |
| B3 | Un compte d'école tente d'ouvrir `/admin` | Refus | ☐ |
| B4 | Ouvrir l'espace d'une école (mode support) | Accès total, aucune trace côté école | ☐ |

## C. Inscription et abonnement (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| C1 | Inscrire une école test (2 cycles) | E-mails reçus (bienvenue école + alerte propriétaire) | ☐ |
| C2 | Payer l'abonnement en sandbox FedaPay | Webhook reçu, abonnement actif, e-mail de confirmation | ☐ |
| C3 | Rejouer le même webhook | Aucune double prolongation | ☐ |
| C4 | Abandonner un paiement | Abonnement inchangé | ☐ |
| C5 | Suspendre puis réactiver l'école | Accès coupé puis rétabli, e-mails envoyés | ☐ |
| C6 | Cron quotidien (alertes J-7/J-2) | E-mails reçus, aucun doublon | ☐ |

## D. Rôles, données et isolation (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| D1 | Créer 5 rôles (comptable, censeur, enseignant…) | Menus et pages conformes aux droits | ☐ |
| D2 | École A tente de lire/écrire des données de l'école B (API directe avec son jeton) | Refus / aucune donnée | ☐ |
| D3 | Supprimer, rétrograder ou désactiver le dernier Directeur | Refus | ☐ |
| D4 | Verrouiller une période puis modifier une note | Anomalie ou refus selon les règles | ☐ |
| D5 | Import Excel de 300 élèves | Import réussi, temps < 10 s | ☐ |
| D6 | Deux utilisateurs modifient la même liste | Conflit de version signalé, aucune perte | ☐ |

## E. Portail Parents/Élèves (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| E1 | Connexion avec matricule + téléphone corrects | Notes, absences, situation financière | ☐ |
| E2 | 11 essais erronés pour un matricule | Blocage temporaire | ☐ |
| E3 | Envoyer un message avec e-mail, répondre côté école | La famille reçoit l'e-mail | ☐ |
| E4 | Préinscription publique | Dossier visible côté secrétariat | ☐ |

## E bis. Petite enfance — crèche et jardin d'enfants (Important si le cycle est vendu)
| # | Test | Attendu | OK |
|---|---|---|---|
| Eb1 | Commander le cycle « Petite enfance » à l'inscription | Tuile « Petite enfance » visible à l'accueil, tarif identique au Fondamental | ☐ |
| Eb2 | Créer 2 groupes (un en Crèche, un en Jardin d'enfants) puis 2 enfants | Chaque enfant apparaît dans son espace uniquement | ☐ |
| Eb3 | Fiche santé avec allergie ; ouvrir le registre du jour | Alerte allergie visible ; aucune donnée de santé sur le portail | ☐ |
| Eb4 | Enregistrer un départ | Seules les personnes autorisées sont proposées ; « autre personne » exige une justification et est signalée | ☐ |
| Eb5 | Remplir le journal du jour puis ouvrir le portail avec le matricule et le téléphone du parent | Le parent voit le journal (pas la santé, pas de notes) | ☐ |
| Eb6 | Ajouter des heures de garderie puis imprimer le relevé du mois | Montant = heures × tarif ; total exact | ☐ |

## F. Paiement des frais depuis le portail (Bloquant si activé)
| # | Test | Attendu | OK |
|---|---|---|---|
| F1 | Le Directeur enregistre la clé sandbox et ajoute l'adresse du webhook dans FedaPay | Statut « activé » | ☐ |
| F2 | Une famille paie un montant (sandbox) | Redirection FedaPay, retour sur le portail | ☐ |
| F3 | Après approbation | Paiement « Payé » au portail ; notification à l'école | ☐ |
| F4 | Créer le reçu depuis « Paiements en ligne » | Reçu numéroté, paiement marqué « reçu créé » | ☐ |
| F5 | Paiement refusé / annulé | Statut « Échec », aucun reçu possible | ☐ |
| F6 | Rejouer le webhook | Aucun doublon | ☐ |
| F7 | Un compte non-Directeur tente de lire/modifier la clé | Refus ; la clé n'apparaît jamais dans le navigateur | ☐ |

## G. E-mails et relances (Bloquant)
| # | Test | Attendu | OK |
|---|---|---|---|
| G1 | Code de vérification à la connexion | Reçu en moins d'une minute | ☐ |
| G2 | Relances en lot par e-mail (3 destinataires) | Reçus, limites respectées | ☐ |
| G3 | Gmail : vérifier le dossier spam, l'expéditeur et le quota quotidien | Messages en boîte de réception | ☐ |

## H. Finances, paie et rapports (Important)
| # | Test | Attendu | OK |
|---|---|---|---|
| H1 | Échéancier, encaissement, reçu A5 double exemplaire | Impression correcte | ☐ |
| H2 | Remise fratrie et bourse | Net à payer correct | ☐ |
| H3 | Pointage → « Intégrer les vacations » → paie | Net conforme au calcul manuel | ☐ |
| H4 | Passage en classe supérieure | Admis promus, redoublants maintenus, reports financiers | ☐ |
| H5 | Rapports de direction et impressions A4 | Chiffres identiques aux listes | ☐ |

## I. Appareils et robustesse (Important)
| # | Test | Attendu | OK |
|---|---|---|---|
| I1 | Smartphone Android bas de gamme (connexion lente) | Pages utilisables | ☐ |
| I2 | iPhone Safari + installation sur l'écran d'accueil | Fonctionne | ☐ |
| I3 | Thèmes clair/sombre, impressions | Lisibles | ☐ |
| I4 | Restaurer une sauvegarde sur un projet vierge | Données retrouvées | ☐ |
| I5 | Pic de charge : 50 utilisateurs simultanés | Pas d'erreur, temps < 3 s | ☐ |

## J. Juridique (Bloquant avant ouverture)
| # | Test | OK |
|---|---|---|
| J1 | CGU et politique de confidentialité complétées et relues par un juriste | ☐ |
| J2 | Liens CGU/confidentialité visibles à l'inscription et en pied de page | ☐ |
| J3 | Procédure de réponse aux demandes de droits (accès, effacement) définie | ☐ |
| J4 | Contact support (e-mail/téléphone) opérationnel | ☐ |

## Décision
Date : ______ Responsable : ______ ☐ Ouverture autorisée ☐ Reportée (motif) : ______
