# Guide de la Comptabilité — GestSchool Pro

Ce guide présente l'application **Comptabilité** (menu Applications → Comptabilité). Il s'adresse au directeur, au comptable et à l'expert-comptable de l'école.

## 1. Principes
- **Référentiel par défaut : OHADA — Mali** (SYSCOHADA révisé, plan de 560 comptes, bilan, compte de résultat, tableau des flux, notes annexes). Choisissez un autre référentiel dans *Paramètres comptables* : OHADA générique, France (PCG), International (IFRS) ou **personnalisé** (vous importez votre plan et votre modèle d'états).
- **Comptabilité automatique** : chaque reçu, dépense, virement et salaire des autres modules est comptabilisé sans ressaisie, et sans jamais modifier ces modules. Les comptes utilisés se règlent dans *Paramètres comptables*.
- **Comptabilité manuelle** : saisissez vos propres écritures (opérations diverses, amortissements, régularisations), copiez-les, extournez-les, enregistrez-les comme modèles.
- **Un cycle = une comptabilité** (comme pour les finances). L'onglet **Consolidé** additionne les cycles, en lecture seule.
- **Comptabilité de caisse ou d'engagement** : par défaut, les frais sont constatés à l'encaissement. Cochez « Comptabilité d'engagement » pour constater les créances sur élèves (compte 4111) dès l'échéance.

## 2. Démarrer en 6 étapes
1. *Paramètres comptables* : vérifiez le référentiel, la devise, le mois de début d'exercice, l'identité (NIF, RCCM).
2. *Clôture et exercices* : créez l'exercice (ex. 2026).
3. *Imports et exports* : importez votre **balance d'ouverture** si vous reprenez une comptabilité existante (colonnes Compte, Libellé, Débit, Crédit). Le plan comptable et les écritures historiques peuvent aussi être importés.
4. Laissez l'automatique faire son travail, puis saisissez les opérations particulières dans *Écritures et journaux*.
5. Contrôlez le *Tableau de bord comptable* : les « points d'attention » signalent les anomalies.
6. En fin d'exercice : validez les brouillards, enregistrez les dotations (*Immobilisations*), puis *Clôturer*.

## 3. Les écrans
| Écran | À quoi il sert |
|---|---|
| Tableau de bord | Indicateurs, graphique produits/charges, contrôles de cohérence |
| Écritures et journaux | Saisie (brouillard puis validation), copie, extourne, modèles, numérotation JRN-AAAA-00001 |
| Plan comptable | Recherche, ajout, modification, désactivation de comptes ; import/export |
| Grand livre et balances | Balance générale à 2, 4 ou 6 colonnes, balance agrégée, grand livre, centralisation des journaux |
| Tiers et lettrage | Balance âgée, état par tiers, lettrage des lignes, nouveaux tiers |
| Immobilisations | Registre, plans d'amortissement (linéaire, dégressif), dotations, cessions |
| TVA et fiscalité | TVA du mois, charges sociales et ITS, estimation IS/IMF, calendrier fiscal et social |
| États financiers | Bilan, compte de résultat, flux de trésorerie, notes annexes, indicateurs, fiche d'identification, dossier complet |
| Clôture et exercices | Création, clôture (figeage des écritures automatiques, écriture de résultat), réouverture |
| Imports et exports | Imports plan / balance / écritures / modèles JSON ; export Excel complet et sauvegarde JSON |
| Paramètres comptables | Référentiel, imputations, journaux, taux fiscaux, verrouillage de période |

## 4. Imprimer et exporter
Chaque état propose **Imprimer**, **PDF** (dans la fenêtre d'impression, choisir « Enregistrer au format PDF »), **Excel (.xlsx)** et **CSV**. Les états financiers disposent en plus d'un **dossier complet** (impression ou classeur Excel multi-feuilles : identification, bilan, résultat, flux, indicateurs, notes).

## 5. Règles de contrôle intégrées
Écriture équilibrée obligatoire ; compte existant et actif ; débit ou crédit (jamais les deux) ; aucune saisie sur un exercice clôturé ou une période verrouillée ; une écriture validée ne se supprime pas (elle s'extourne) ; clôture refusée si le bilan n'est pas équilibré ou s'il reste des brouillards ; lettrage refusé si le débit ≠ crédit.

## 6. Fiscalité du Mali — ce qui est préchargé (et modifiable)
Taux préchargés, à valider avec votre expert-comptable ou la DGI avant toute déclaration : TVA 18 % ; IS 30 % ; IMF 1 % du CA ; INPS salarié 3,6 % et patronal (pensions 5,4 %, prestations familiales 8 %, accidents du travail 2 %) ; AMO 3,06 % / 3,5 % ; CFE 3,5 % ; TFP 2 % ; barème ITS annuel à 7 tranches. Les éléments dont la source est incertaine sont marqués **« à vérifier »** dans *Paramètres comptables*. Échéances : TVA, ITS, CFE, TFP, INPS et AMO le 15 du mois suivant ; états financiers le 30 avril ; impôt synthétique le 31 mars.

## 7. Limites à connaître (honnêteté)
- Aucun logiciel ne peut garantir une « conformité absolue » : la législation évolue. Le module applique les règles du Guide d'application du SYSCOHADA révisé, mais **les états produits doivent être revus par un expert-comptable agréé avant dépôt**.
- Les notes annexes sont générées sous forme de détail de comptes par classe, plus des rubriques narratives à rédiger ; les tableaux officiels détaillés (ex. note 3A à 3E) ne sont pas tous reproduits.
- Le barème ITS préchargé ne tient pas compte des abattements ni des charges de famille.
- Les référentiels France et IFRS sont des **modèles de départ** à compléter.
- La classe 9 (comptabilité analytique) n'est pas traitée.
