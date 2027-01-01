# GestSchool Pro — Guide d'import : démarrer une école en moins d'une heure

*Pour les directeurs, secrétaires et administrateurs. Aucun outil à installer : il suffit d'un fichier Excel (.xlsx) ou CSV.*

## 1. Le principe
Au lieu de saisir les élèves un par un, vous préparez **un seul classeur Excel** avec une feuille par rubrique, puis vous l'importez d'un coup. Les données passent par le même circuit que la saisie manuelle : les droits, le contrôle interne et le journal s'appliquent.

Ordre conseillé : **Classes → Matières → Enseignants → Personnel → Élèves → Notes.** Les élèves doivent être rattachés à des classes qui existent (l'import peut aussi créer les classes manquantes si vous cochez l'option).

## 2. Préparer le fichier
Première ligne = en-têtes. Les accents et les majuscules n'ont pas d'importance. Les colonnes marquées **obligatoire** doivent être remplies.

| Feuille | Colonnes reconnues | Obligatoires |
|---|---|---|
| Classes | Classe, Niveau, Série | Classe, Niveau |
| Matières | Matière, Coefficient, Niveau / classe | Matière |
| Enseignants | Nom, Matière(s), Téléphone, E-mail, Statut, Salaire mensuel | Nom |
| Personnel | Nom, Fonction, Téléphone, E-mail, Statut, Salaire mensuel | Nom, Fonction |
| Élèves | Nom complet, Sexe, Classe, Naissance, Parent / tuteur, Téléphone, Matricule | Nom complet, Classe |
| Notes | Élève, Matière, Période, Note, Type d'évaluation (facultatif) | Élève, Matière, Note |

Astuces de remplissage :
- **Sexe** : M, F, garçon, fille… sont reconnus.
- **Naissance** : jour/mois/année (ex. 14/03/2014) ou format année-mois-jour.
- **Matricule** : laissez vide, il est généré automatiquement.
- **Note** : un nombre dans l'échelle de l'école (par défaut /20). Une note hors échelle est refusée et signalée.
- **Type d'évaluation** : Devoir, Composition… Sans type, la note compte comme Devoir.
- Un seul nom par ligne ; pas de cellules fusionnées ; pas de lignes de total.

## 3. Importer
**Un classeur complet :** Scolarité › Classes › **Importer tout le classeur**. Chaque feuille est reconnue d'après ses en-têtes (le nom de la feuille départage les cas proches) et rangée à sa place.

**Une seule rubrique :** dans la page (Élèves, Notes, Enseignants…), bouton **Importer (Excel/CSV)**. Le lien **Télécharger le modèle** donne un fichier d'exemple avec les bons en-têtes.

Ensuite : l'**aperçu** s'affiche avec les lignes valides, les doublons et les erreurs. Corrigez le fichier si besoin, puis validez.

## 4. Après l'import : contrôles rapides
1. Ouvrez *Élèves* : l'effectif par classe correspond-il à vos listes ?
2. Ouvrez un bulletin d'essai (Pédagogie › Bulletins) : matières, coefficients et moyennes sont-ils cohérents ?
3. Vérifiez 3 élèves au hasard (nom, classe, parent, téléphone).

## 5. Problèmes fréquents
- **« Colonne obligatoire manquante »** : l'en-tête n'est pas reconnu. Reprenez exactement le nom du modèle.
- **Doublon détecté** : l'élève existe déjà (même matricule, ou même nom et même classe). La ligne est ignorée, pas dupliquée.
- **Deux élèves portant exactement le même nom** : le logiciel les refuse pour éviter de mélanger leurs notes. Ajoutez un signe distinctif (second prénom, initiale) dans le nom.
- **Limite** : 800 élèves par cycle selon le plan.
- **Données d'essai** : si l'école est vide, la page d'accueil propose des données d'exemple qui se suppriment en un clic, sans toucher à vos vraies données.

## 6. Besoin d'aide ?
WhatsApp : +223 97 34 12 10
