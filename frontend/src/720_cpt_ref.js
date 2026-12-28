/* ======================================================================
   COMPTABILITÉ (Lot 18) — Référentiels : zones comptables, plan de comptes, modèles d'états financiers, fiscalité.
   Données pures : tout est modifiable depuis « Paramètres comptables » (par l'école) et le référentiel peut être
   remplacé ou complété par un import (plan, modèle d'états, taux). Rien ici n'est figé dans le moteur.
   Références : Acte uniforme OHADA relatif au droit comptable et à l'information financière (SYSCOHADA révisé, 2017),
   Guide d'application du SYSCOHADA révisé (modèles de Bilan, Compte de résultat, TFT, Notes annexes),
   Code Général des Impôts et Livre de Procédures Fiscales du Mali (DGI).
   ====================================================================== */
const CPT_PLAN_OHADA = `
1|RESSOURCES DURABLES
10|CAPITAL
101|Capital social
102|Capital par dotation
103|Capital personnel
104|Compte de l'exploitant
105|Primes liées au capital social
106|Écarts de réévaluation
109|Apporteurs, capital souscrit, non appelé
11|RÉSERVES
111|Réserve légale
112|Réserves statutaires ou contractuelles
113|Réserves réglementées
118|Autres réserves
12|REPORT À NOUVEAU
121|Report à nouveau créditeur
129|Report à nouveau débiteur
13|RÉSULTAT NET DE L'EXERCICE
130|Résultat en instance d'affectation
131|Résultat net : bénéfice
132|Marge commerciale (MC)
133|Valeur ajoutée (VA)
134|Excédent brut d'exploitation (EBE)
135|Résultat d'exploitation (RE)
136|Résultat financier (RF)
137|Résultat des activités ordinaires (RAO)
138|Résultat hors activités ordinaires (RHAO)
139|Résultat net : perte
14|SUBVENTIONS D'INVESTISSEMENT
141|Subventions d'équipement
148|Autres subventions d'investissement
15|PROVISIONS RÉGLEMENTÉES ET FONDS ASSIMILÉS
151|Amortissements dérogatoires
152|Plus-values de cession à réinvestir
153|Fonds réglementés
154|Provision spéciale de réévaluation
155|Provisions réglementées relatives aux immobilisations
156|Provisions réglementées relatives aux stocks
157|Provisions pour investissement
158|Autres provisions et fonds réglementés
16|EMPRUNTS ET DETTES ASSIMILÉES
161|Emprunts obligataires
162|Emprunts et dettes auprès des établissements de crédit
163|Avances reçues de l'État
164|Avances reçues et comptes courants bloqués
165|Dépôts et cautionnements reçus
166|Intérêts courus
167|Avances assorties de conditions particulières
168|Autres emprunts et dettes
17|DETTES DE LOCATION-ACQUISITION
172|Dettes de location-acquisition / crédit-bail immobilier
173|Dettes de location-acquisition / crédit-bail mobilier
174|Dettes de location-vente
176|Intérêts courus
178|Autres dettes de location-acquisition
18|DETTES LIÉES À DES PARTICIPATIONS ET COMPTES DE LIAISON
181|Dettes liées à des participations
182|Dettes liées à des sociétés en participation
183|Intérêts courus sur dettes liées à des participations
184|Comptes permanents bloqués des établissements et succursales
185|Comptes permanents non bloqués des établissements et succursales
186|Comptes de liaison charges
187|Comptes de liaison produits
188|Comptes de liaison des sociétés en participation
19|PROVISIONS FINANCIÈRES POUR RISQUES ET CHARGES
191|Provisions pour litiges
192|Provisions pour garanties données aux clients
193|Provisions pour pertes sur marchés à achèvement futur
194|Provisions pour pertes de change
195|Provisions pour impôts
196|Provisions pour pensions et obligations similaires
197|Provisions pour restructuration
198|Autres provisions pour risques et charges
2|ACTIF IMMOBILISÉ
21|IMMOBILISATIONS INCORPORELLES
211|Frais de développement
212|Brevets, licences, concessions et droits similaires
213|Logiciels et sites internet
214|Marques
215|Fonds commercial
216|Droit au bail
217|Investissements de création
218|Autres droits et valeurs incorporels
219|Immobilisations incorporelles en cours
22|TERRAINS
221|Terrains agricoles et forestiers
222|Terrains nus
223|Terrains bâtis
224|Travaux de mise en valeur des terrains
225|Terrains de carrières, de gisements
226|Terrains d'aménagement
227|Terrains miniers et gisements
228|Autres terrains
229|Aménagements de terrains en cours
23|BÂTIMENTS, INSTALLATIONS TECHNIQUES ET AGENCEMENTS
231|Bâtiments industriels, agricoles, administratifs et commerciaux sur sol propre
232|Bâtiments industriels, agricoles, administratifs et commerciaux sur sol d'autrui
233|Ouvrages d'infrastructure
234|Aménagements, agencements et installations techniques
235|Aménagements de bureaux
237|Bâtiments industriels, agricoles et commerciaux mis en concession
238|Autres installations et agencements
239|Bâtiments et installations en cours
24|MATÉRIEL, MOBILIER ET ACTIFS BIOLOGIQUES
241|Matériel et outillage industriel et commercial
242|Matériel et outillage agricole
243|Matériel d'emballage récupérable et identifiable
244|Matériel et mobilier de bureau
2441|Matériel de bureau
2442|Matériel informatique
2443|Matériel bureautique
2444|Mobilier de bureau
245|Matériel de transport
246|Actifs biologiques
247|Agencements, aménagements du matériel et biens divers
248|Autres matériels et mobilier
249|Matériels et actifs biologiques en cours
25|AVANCES ET ACOMPTES VERSÉS SUR IMMOBILISATIONS
251|Avances et acomptes versés sur immobilisations incorporelles
252|Avances et acomptes versés sur immobilisations corporelles
26|TITRES DE PARTICIPATION
261|Titres de participation dans des sociétés sous contrôle exclusif
262|Titres de participation dans des sociétés sous contrôle conjoint
263|Titres de participation dans des sociétés conférant une influence notable
265|Participations dans des organismes professionnels
266|Parts dans des GIE
268|Autres titres de participation
27|AUTRES IMMOBILISATIONS FINANCIÈRES
271|Prêts et créances non commerciales
272|Prêts au personnel
273|Créances sur l'État
274|Titres immobilisés
275|Dépôts et cautionnements versés
276|Intérêts courus
277|Créances rattachées à des participations et avances à des GIE
278|Immobilisations financières diverses
28|AMORTISSEMENTS
281|Amortissements des immobilisations incorporelles
282|Amortissements des terrains
283|Amortissements des bâtiments, installations techniques et agencements
284|Amortissements du matériel
29|DÉPRÉCIATIONS DES IMMOBILISATIONS
291|Dépréciations des immobilisations incorporelles
292|Dépréciations des terrains
293|Dépréciations des bâtiments, installations techniques et agencements
294|Dépréciations du matériel
295|Dépréciations des avances et acomptes versés sur immobilisations
296|Dépréciations des titres de participation
297|Dépréciations des autres immobilisations financières
3|STOCKS
31|MARCHANDISES
311|Marchandises A
312|Marchandises B
318|Marchandises hors activités ordinaires
32|MATIÈRES PREMIÈRES ET FOURNITURES LIÉES
321|Matières A
322|Matières B
323|Fournitures liées
33|AUTRES APPROVISIONNEMENTS
331|Matières consommables
332|Fournitures d'atelier et d'usine
333|Fournitures de magasin
334|Fournitures de bureau
335|Emballages
338|Autres approvisionnements
34|PRODUITS EN COURS
35|SERVICES EN COURS
36|PRODUITS FINIS
37|PRODUITS INTERMÉDIAIRES ET RÉSIDUELS
38|STOCKS EN COURS DE ROUTE, EN CONSIGNATION OU EN DÉPÔT
39|DÉPRÉCIATIONS DES STOCKS ET ENCOURS
4|COMPTES DE TIERS
40|FOURNISSEURS ET COMPTES RATTACHÉS
401|Fournisseurs, dettes en compte
402|Fournisseurs, effets à payer
404|Fournisseurs, acquisitions courantes d'immobilisations
405|Fournisseurs, organismes internationaux
408|Fournisseurs, factures non parvenues
409|Fournisseurs débiteurs
41|CLIENTS ET COMPTES RATTACHÉS
411|Clients
4111|Clients — parents d'élèves (frais scolaires)
4112|Clients — autres (activités, locations)
412|Clients, effets à recevoir
413|Clients, chèques, effets et autres valeurs impayés
414|Créances sur cessions courantes d'immobilisations
415|Clients, effets escomptés non échus
416|Créances clients litigieuses ou douteuses
418|Clients, produits à recevoir
419|Clients créditeurs
42|PERSONNEL
421|Personnel, avances et acomptes
422|Personnel, rémunérations dues
423|Personnel, oppositions, saisies-arrêts
424|Personnel, œuvres sociales internes
425|Représentants du personnel
426|Personnel, participation au capital
427|Personnel, dépôts
428|Personnel, charges à payer et produits à recevoir
43|ORGANISMES SOCIAUX
431|Sécurité sociale
4311|Prestations familiales
4312|Accidents de travail
4313|Caisse de retraite obligatoire
4318|Autres cotisations sociales
432|Caisses de retraite complémentaire
433|Autres organismes sociaux
4331|Mutuelles
4333|Assurance maladie obligatoire (AMO) et organismes de santé
438|Organismes sociaux, charges à payer et produits à recevoir
44|ÉTAT ET COLLECTIVITÉS PUBLIQUES
441|État, impôt sur les bénéfices
442|État, autres impôts et taxes
443|État, TVA facturée
4431|TVA facturée sur ventes
4432|TVA facturée sur prestations de services
4433|TVA facturée sur travaux
4434|TVA facturée sur production livrée à soi-même
4435|TVA sur factures à établir
444|État, TVA due ou crédit de TVA
4441|État, TVA due
4449|État, crédit de TVA à reporter
445|État, TVA récupérable
4451|TVA récupérable sur immobilisations
4452|TVA récupérable sur achats
4453|TVA récupérable sur transport
4454|TVA récupérable sur services extérieurs et autres charges
4455|TVA récupérable sur factures non parvenues
4456|TVA transférée par d'autres entités
446|État, autres taxes sur le chiffre d'affaires
447|État, impôts retenus à la source
4471|Impôt général sur le revenu
4472|Impôts sur salaires (ITS)
4473|Contribution nationale
4474|Contribution nationale de solidarité
4478|Autres retenues à la source
448|État, charges à payer et produits à recevoir
449|État, créances et dettes diverses
45|ORGANISMES INTERNATIONAUX
451|Opérations avec les organismes africains
452|Opérations avec les autres organismes internationaux
458|Organismes internationaux, fonds de dotation et subventions à recevoir
46|APPORTEURS, ASSOCIÉS ET GROUPE
461|Apporteurs, opérations sur le capital
462|Apporteurs, comptes courants
463|Apporteurs, opérations faites en commun
465|Associés, comptes courants
466|Actionnaires, dividendes à payer
467|Apporteurs restant dû sur capital appelé
468|Groupe, comptes courants
47|DÉBITEURS ET CRÉDITEURS DIVERS
471|Débiteurs et créditeurs divers
472|Versements restant à effectuer sur titres non libérés
473|Intermédiaires, opérations faites pour compte de tiers
474|Compte de répartition périodique des charges et des produits
475|Comptes transitoires, ajustement spécial lié à la révision du SYSCOHADA
476|Charges constatées d'avance
477|Produits constatés d'avance
478|Écarts de conversion — Actif
479|Écarts de conversion — Passif
48|CRÉANCES ET DETTES HORS ACTIVITÉS ORDINAIRES
481|Fournisseurs d'investissements
482|Fournisseurs d'investissements, effets à payer
483|Dettes sur acquisition de titres de placement
484|Autres dettes hors activités ordinaires
485|Créances sur cessions d'immobilisations
486|Créances sur cessions de titres de placement
488|Autres créances hors activités ordinaires
49|DÉPRÉCIATIONS ET PROVISIONS POUR RISQUES À COURT TERME (TIERS)
490|Dépréciations des comptes fournisseurs
491|Dépréciations des comptes clients
492|Dépréciations des comptes personnel
493|Dépréciations des comptes organismes sociaux
494|Dépréciations des comptes État et collectivités publiques
495|Dépréciations des comptes organismes internationaux
496|Dépréciations des comptes apporteurs, associés et groupe
497|Dépréciations des comptes débiteurs divers
498|Dépréciations des créances hors activités ordinaires
499|Provisions pour risques à court terme
5|COMPTES DE TRÉSORERIE
50|TITRES DE PLACEMENT
501|Titres du Trésor et bons de caisse à court terme
502|Actions
503|Obligations
504|Bons de souscription
505|Titres négociables hors région
506|Intérêts courus
508|Autres titres de placement et créances assimilées
51|VALEURS À ENCAISSER
511|Effets à encaisser
512|Effets à l'encaissement
513|Chèques à encaisser
514|Chèques à l'encaissement
515|Cartes bancaires à encaisser
518|Autres valeurs à l'encaissement
52|BANQUES
521|Banques locales
522|Banques autres États de la région
523|Banques autres États de la zone monétaire
524|Banques hors zone monétaire
525|Banques, dépôt à terme
526|Banques, intérêts courus
53|ÉTABLISSEMENTS FINANCIERS ET ASSIMILÉS
531|Chèques postaux
532|Trésor
533|Sociétés de gestion et d'intermédiation
536|Intérêts courus
538|Autres organismes financiers
54|INSTRUMENTS DE TRÉSORERIE
541|Options de taux d'intérêt
542|Options de taux de change
543|Options de taux boursiers
544|Instruments de marchés à terme
545|Avoirs d'or et autres métaux précieux
56|BANQUES, CRÉDITS DE TRÉSORERIE ET D'ESCOMPTE
561|Crédits de trésorerie
564|Escompte de crédits de campagne
565|Escompte de crédits ordinaires
566|Banques, crédits de trésorerie
57|CAISSE
571|Caisse siège social
572|Caisse succursale (ou usine) A
573|Caisse succursale (ou usine) B
5711|Caisse principale de l'école
5712|Mobile money (Orange Money, Moov Money, Wave…)
58|RÉGIES D'AVANCES, ACCRÉDITIFS ET VIREMENTS INTERNES
581|Régies d'avances
582|Accréditifs
585|Virements de fonds
588|Autres virements internes
59|DÉPRÉCIATIONS ET PROVISIONS POUR RISQUE À COURT TERME (TRÉSORERIE)
590|Dépréciations des titres de placement
591|Dépréciations des titres et valeurs à encaisser
592|Dépréciations des comptes banques
593|Dépréciations des comptes établissements financiers et assimilés
594|Dépréciations des instruments de trésorerie
599|Provisions pour risque à court terme à caractère financier
6|CHARGES DES ACTIVITÉS ORDINAIRES
60|ACHATS ET VARIATIONS DE STOCKS
601|Achats de marchandises
602|Achats de matières premières et fournitures liées
603|Variations des stocks de biens achetés
6031|Variations des stocks de marchandises
6032|Variations des stocks de matières premières et fournitures liées
6033|Variations des stocks d'autres approvisionnements
604|Achats stockés de matières et fournitures consommables
6041|Matières consommables
6042|Matières combustibles
6043|Produits d'entretien
6044|Fournitures d'atelier et d'usine
6045|Frais sur achats
6046|Fournitures de magasin
6047|Fournitures de bureau
6048|Emballages
605|Autres achats
6051|Fournitures non stockables — eau
6052|Fournitures non stockables — électricité
6053|Fournitures non stockables — autres énergies
6054|Fournitures d'entretien non stockables
6055|Fournitures de bureau non stockables
6056|Achats de petit matériel et outillage
6057|Achats d'études et prestations de services
6058|Achats de travaux, matériels et équipements
6059|Rabais, remises et ristournes obtenus sur autres achats
608|Achats d'emballages
61|TRANSPORTS
611|Transports sur achats
612|Transports sur ventes
613|Transports pour le compte de tiers
614|Transports du personnel
616|Transports de plis
618|Autres frais de transport
6181|Voyages et déplacements
6182|Transports entre établissements ou chantiers
6183|Transports administratifs
62|SERVICES EXTÉRIEURS A
621|Sous-traitance générale
622|Locations et charges locatives
6222|Locations de bâtiments
623|Redevances de location-acquisition
624|Entretien, réparations, remise en état et maintenance
625|Primes d'assurances
626|Études, recherches et documentation
627|Publicité, publications, relations publiques
628|Frais de télécommunications
63|SERVICES EXTÉRIEURS B
631|Frais bancaires
632|Rémunérations d'intermédiaires et de conseils
633|Frais de formation du personnel
634|Redevances pour brevets, licences, logiciels, concessions et droits similaires
635|Cotisations
636|Rémunérations de personnel extérieur à l'entité
637|Rémunérations du personnel détaché ou prêté
638|Autres charges externes
64|IMPÔTS ET TAXES
641|Impôts et taxes directs
6411|Impôts fonciers et taxes annexes
6412|Patentes, licences et taxes annexes
6413|Taxes sur appointements et salaires
6414|Taxes d'apprentissage
6415|Formation professionnelle continue
6418|Autres impôts et taxes directs
645|Impôts et taxes indirects
646|Droits d'enregistrement
647|Pénalités et amendes fiscales
648|Autres impôts et taxes
65|AUTRES CHARGES
651|Pertes sur créances clients et autres débiteurs
652|Quote-part de résultat sur opérations faites en commun
654|Valeurs comptables des cessions courantes d'immobilisations
658|Charges diverses
659|Charges pour dépréciations et provisions pour risques à court terme d'exploitation
66|CHARGES DE PERSONNEL
661|Rémunérations directes versées au personnel national
6611|Appointements, salaires et commissions
6612|Primes et gratifications
6613|Congés payés
6614|Indemnités de préavis, de licenciement et de recherche d'embauche
6615|Indemnités de maladie versées aux travailleurs
6616|Supplément familial
6617|Avantages en nature
6618|Autres rémunérations directes
662|Rémunérations directes versées au personnel non national
663|Indemnités forfaitaires versées au personnel
664|Charges sociales
6641|Charges sociales sur rémunérations du personnel national
6642|Charges sociales sur rémunérations du personnel non national
666|Rémunérations et charges sociales de l'exploitant individuel
667|Rémunération transférée de personnel extérieur
668|Autres charges sociales
67|FRAIS FINANCIERS ET CHARGES ASSIMILÉES
671|Intérêts des emprunts
672|Intérêts dans loyers de location-acquisition
673|Escomptes accordés
674|Autres intérêts
675|Escomptes des effets de commerce
676|Pertes de change financières
677|Pertes sur titres de placement
678|Pertes et charges sur risques financiers
68|DOTATIONS AUX AMORTISSEMENTS
681|Dotations aux amortissements d'exploitation
6812|Dotations aux amortissements des immobilisations incorporelles
6813|Dotations aux amortissements des immobilisations corporelles
69|DOTATIONS AUX PROVISIONS ET AUX DÉPRÉCIATIONS
691|Dotations aux provisions et dépréciations d'exploitation
697|Dotations aux provisions et dépréciations financières
7|PRODUITS DES ACTIVITÉS ORDINAIRES
70|VENTES
701|Ventes de marchandises
702|Ventes de produits finis
703|Ventes de produits intermédiaires
704|Ventes de produits résiduels
705|Travaux facturés
706|Services vendus
7061|Frais de scolarité
7062|Droits d'inscription et de réinscription
7063|Frais d'examens et d'évaluation
7064|Cantine scolaire
7065|Transport scolaire
7066|Garderie et crèche
7067|Fournitures, tenues et livres vendus
7068|Autres services éducatifs et activités périscolaires
707|Produits accessoires
709|Rabais, remises et ristournes accordés
7096|Remises, bourses et exonérations accordées sur services
71|SUBVENTIONS D'EXPLOITATION
711|Sur produits à l'exportation
712|Sur produits à l'importation
713|Sur produits de grande consommation
718|Autres subventions d'exploitation
72|PRODUCTION IMMOBILISÉE
721|Immobilisations incorporelles
722|Immobilisations corporelles
723|Production auto-consommée
724|Immobilisations financières
73|VARIATIONS DE STOCKS DE BIENS ET DE SERVICES PRODUITS
734|Variations des stocks de produits en cours
735|Variations des stocks de services en cours
736|Variations des stocks de produits finis
737|Variations des stocks de produits intermédiaires et résiduels
75|AUTRES PRODUITS
751|Profits sur créances clients et autres débiteurs
752|Quote-part de résultat sur opérations faites en commun
754|Produits des cessions courantes d'immobilisations
758|Produits divers
759|Reprises de charges pour dépréciations et provisions pour risques à court terme d'exploitation
77|REVENUS FINANCIERS ET PRODUITS ASSIMILÉS
771|Intérêts de prêts et créances diverses
772|Revenus de participations et autres titres immobilisés
773|Escomptes obtenus
774|Revenus de placement
775|Intérêts dans loyers de location-financement
776|Gains de change financiers
777|Gains sur cessions de titres de placement
778|Gains sur risques financiers
78|TRANSFERTS DE CHARGES
781|Transferts de charges d'exploitation
787|Transferts de charges financières
79|REPRISES DE PROVISIONS, DE DÉPRÉCIATIONS ET AUTRES
791|Reprises de provisions et dépréciations d'exploitation
797|Reprises de provisions et dépréciations financières
798|Reprises d'amortissements
799|Reprises de subventions d'investissement
8|AUTRES CHARGES ET AUTRES PRODUITS (HORS ACTIVITÉS ORDINAIRES)
81|VALEURS COMPTABLES DES CESSIONS D'IMMOBILISATIONS
811|Immobilisations incorporelles
812|Immobilisations corporelles
816|Immobilisations financières
82|PRODUITS DES CESSIONS D'IMMOBILISATIONS
821|Immobilisations incorporelles
822|Immobilisations corporelles
826|Immobilisations financières
83|CHARGES HORS ACTIVITÉS ORDINAIRES
831|Charges HAO constatées
833|Charges HAO liées aux opérations de restructuration
834|Pertes sur créances HAO
835|Dons et libéralités accordés
836|Abandons de créances consentis
837|Charges liées aux opérations de liquidation
838|Autres charges HAO
84|PRODUITS HORS ACTIVITÉS ORDINAIRES
841|Produits HAO constatés
843|Produits liés aux opérations de restructuration
844|Indemnités et subventions HAO
845|Dons et libéralités obtenus
846|Abandons de créances obtenus
847|Produits liés aux opérations de liquidation
848|Transferts de charges HAO
85|DOTATIONS HORS ACTIVITÉS ORDINAIRES
851|Dotations aux provisions réglementées
852|Dotations aux amortissements HAO
853|Dotations aux dépréciations HAO
854|Dotations aux provisions pour risques et charges HAO
858|Autres dotations HAO
86|REPRISES HORS ACTIVITÉS ORDINAIRES
861|Reprises de provisions réglementées
862|Reprises d'amortissements HAO
863|Reprises de dépréciations HAO
864|Reprises de provisions pour risques et charges HAO
868|Autres reprises HAO
87|PARTICIPATION DES TRAVAILLEURS
871|Participation légale aux bénéfices
872|Participation contractuelle aux bénéfices
878|Autres participations
88|SUBVENTIONS ET PRODUITS HAO
881|Subventions d'équilibre
884|Subventions d'investissement virées au résultat
888|Autres subventions et produits HAO
89|IMPÔTS SUR LE RÉSULTAT
891|Impôts sur les bénéfices de l'exercice
892|Rappel d'impôts sur résultats antérieurs
895|Impôt minimum forfaitaire (IMF)
899|Dégrèvements d'impôts sur résultats antérieurs
9|COMPTABILITÉ ANALYTIQUE DE GESTION (FACULTATIVE)
90|Comptes réfléchis
91|Comptes de reclassement
92|Comptes de coûts
93|Comptes de stocks
94|Comptes d'écarts sur coûts préétablis
95|Comptes de résultats analytiques
97|Comptes de différences de traitement comptable
98|Comptes de liaison internes
`;

/* Plan de départ générique pour les autres référentiels (structure par classes) — à compléter par import. */
const CPT_PLAN_PCG = `
1|COMPTES DE CAPITAUX
10|Capital et réserves
101|Capital
106|Réserves
11|Report à nouveau
12|Résultat de l'exercice
13|Subventions d'investissement
16|Emprunts et dettes assimilées
2|COMPTES D'IMMOBILISATIONS
20|Immobilisations incorporelles
21|Immobilisations corporelles
26|Participations
27|Autres immobilisations financières
28|Amortissements des immobilisations
29|Dépréciations des immobilisations
3|COMPTES DE STOCKS ET EN-COURS
31|Matières premières
37|Stocks de marchandises
39|Dépréciations des stocks
4|COMPTES DE TIERS
40|Fournisseurs et comptes rattachés
401|Fournisseurs
41|Clients et comptes rattachés
411|Clients
42|Personnel et comptes rattachés
421|Personnel — rémunérations dues
43|Sécurité sociale et autres organismes sociaux
44|État et collectivités publiques
4456|TVA déductible
4457|TVA collectée
5|COMPTES FINANCIERS
51|Banques, établissements financiers
512|Banque
53|Caisse
530|Caisse
6|COMPTES DE CHARGES
60|Achats
61|Services extérieurs
62|Autres services extérieurs
63|Impôts, taxes et versements assimilés
64|Charges de personnel
65|Autres charges de gestion courante
66|Charges financières
67|Charges exceptionnelles
68|Dotations aux amortissements et provisions
69|Participation des salariés, impôts sur les bénéfices
7|COMPTES DE PRODUITS
70|Ventes de produits, prestations de services
706|Prestations de services
74|Subventions d'exploitation
75|Autres produits de gestion courante
76|Produits financiers
77|Produits exceptionnels
78|Reprises sur amortissements et provisions
`;
const CPT_PLAN_IFRS = `
1|ACTIFS NON COURANTS
10|Immobilisations corporelles
11|Immobilisations incorporelles
12|Actifs financiers non courants
2|ACTIFS COURANTS
20|Stocks
21|Créances clients
22|Autres créances
23|Trésorerie et équivalents de trésorerie
3|CAPITAUX PROPRES
30|Capital
31|Réserves
32|Résultats non distribués
4|PASSIFS NON COURANTS
40|Emprunts à long terme
41|Provisions
5|PASSIFS COURANTS
50|Dettes fournisseurs
51|Dettes fiscales et sociales
52|Autres dettes
6|PRODUITS
60|Produits des activités ordinaires
61|Autres produits
7|CHARGES
70|Coût des ventes
71|Charges de personnel
72|Dotations aux amortissements
73|Autres charges d'exploitation
74|Charges financières
75|Impôt sur le résultat
`;

/* ---------------- Modèles d'états financiers ----------------
   Ligne d'ACTIF  : { r:réf, l:libellé, n:note, d:[préfixes de comptes], k:1 (ne retenir que les soldes débiteurs compte par compte), tot:[réfs à additionner] }
                    amortissements/dépréciations déduits automatiquement : comptes parallèles 28x / 29x (28+d.slice(1), 29+d.slice(1)) sauf si  a:[…]  est précisé.
   Ligne de PASSIF: { r, l, n, c:[préfixes], k:1 (soldes créditeurs seulement), res:1 (résultat de l'exercice), tot:[…] }
   Ligne de RÉSULTAT: { r, l, n, p:[préfixes] (produit : crédit − débit)  |  c:[préfixes] (charge : −(débit − crédit))  |  f:"XA=TA+RA+RB" (solde intermédiaire) }
   Les codes (AD, BB, TA, XB…) sont ceux du modèle type du Guide d'application du SYSCOHADA révisé (Application 127). */
const CPT_TPL_OHADA = {
  actif: [
    { r: "AD", l: "IMMOBILISATIONS INCORPORELLES", n: "3", tot: ["AE", "AF", "AG", "AH"], g: 1 },
    { r: "AE", l: "Frais de développement et de prospection", d: ["211"] },
    { r: "AF", l: "Brevets, licences, logiciels et droits similaires", d: ["212", "213", "214"] },
    { r: "AG", l: "Fonds commercial et droit au bail", d: ["215", "216"] },
    { r: "AH", l: "Autres immobilisations incorporelles", d: ["217", "218", "219"] },
    { r: "AI", l: "IMMOBILISATIONS CORPORELLES", n: "3", tot: ["AJ", "AK", "AL", "AM", "AN"], g: 1 },
    { r: "AJ", l: "Terrains", d: ["22"] },
    { r: "AK", l: "Bâtiments", d: ["231", "232", "233", "237", "239"] },
    { r: "AL", l: "Aménagements, agencements et installations", d: ["234", "235", "238"] },
    { r: "AM", l: "Matériel, mobilier et actifs biologiques", d: ["241", "242", "243", "244", "246", "247", "248", "249"] },
    { r: "AN", l: "Matériel de transport", d: ["245"] },
    { r: "AP", l: "AVANCES ET ACOMPTES VERSÉS SUR IMMOBILISATIONS", n: "3", d: ["25"], g: 1 },
    { r: "AQ", l: "IMMOBILISATIONS FINANCIÈRES", n: "4", tot: ["AR", "AS"], g: 1 },
    { r: "AR", l: "Titres de participation", d: ["26"] },
    { r: "AS", l: "Autres immobilisations financières", d: ["27"] },
    { r: "AZ", l: "TOTAL ACTIF IMMOBILISÉ", tot: ["AD", "AI", "AP", "AQ"], t: 1 },
    { r: "BA", l: "ACTIF CIRCULANT HAO", n: "5", d: ["485", "486", "488"], a: ["498"], k: 1, g: 1 },
    { r: "BB", l: "STOCKS ET ENCOURS", n: "6", d: ["31", "32", "33", "34", "35", "36", "37", "38"], a: ["39"], g: 1 },
    { r: "BG", l: "CRÉANCES ET EMPLOIS ASSIMILÉS", tot: ["BH", "BI", "BJ"], g: 1 },
    { r: "BH", l: "Fournisseurs avances versées", n: "17", d: ["409"], a: ["490"], k: 1 },
    { r: "BI", l: "Clients", n: "7", d: ["411", "412", "413", "415", "416", "418"], a: ["491"], k: 1 },
    { r: "BJ", l: "Autres créances", n: "8", d: ["414", "42", "43", "44", "45", "46", "471", "472", "473", "474", "475", "476", "477"], a: ["492", "493", "494", "495", "496", "497"], k: 1 },
    { r: "BK", l: "TOTAL ACTIF CIRCULANT", tot: ["BA", "BB", "BG"], t: 1 },
    { r: "BQ", l: "Titres de placement", n: "9", d: ["50"], a: ["590"], k: 1 },
    { r: "BR", l: "Valeurs à encaisser", n: "10", d: ["51"], a: ["591"], k: 1 },
    { r: "BS", l: "Banques, chèques postaux, caisse et assimilés", n: "11", d: ["52", "53", "54", "57", "58"], a: ["592", "593", "594"], k: 1 },
    { r: "BT", l: "TOTAL TRÉSORERIE-ACTIF", tot: ["BQ", "BR", "BS"], t: 1 },
    { r: "BU", l: "Écart de conversion-Actif", n: "12", d: ["478"], k: 1 },
    { r: "BZ", l: "TOTAL GÉNÉRAL", tot: ["AZ", "BK", "BT", "BU"], t: 1 }],
  passif: [
    { r: "CA", l: "Capital", n: "13", c: ["101", "102", "103", "104"] },
    { r: "CB", l: "Apporteurs capital non appelé (-)", n: "13", c: ["109"] },
    { r: "CC", l: "Primes liées au capital social", n: "14", c: ["105"] },
    { r: "CD", l: "Écarts de réévaluation", n: "3E", c: ["106"] },
    { r: "CE", l: "Réserves indisponibles", n: "14", c: ["111", "112", "113"] },
    { r: "CE2", l: "Réserves libres", n: "14", c: ["118"] },
    { r: "CF", l: "Report à nouveau (+ ou -)", n: "14", c: ["12"], rn: 1 },
    { r: "CG", l: "Résultat net de l'exercice (bénéfice + ou perte -)", res: 1 },
    { r: "CH", l: "Subventions d'investissement", n: "15", c: ["14"] },
    { r: "CJ", l: "Provisions réglementées", n: "15", c: ["15"] },
    { r: "CP", l: "TOTAL CAPITAUX PROPRES ET RESSOURCES ASSIMILÉES", tot: ["CA", "CB", "CC", "CD", "CE", "CE2", "CF", "CG", "CH", "CJ"], t: 1 },
    { r: "DA", l: "Emprunts et dettes financières diverses", n: "16", c: ["16", "181", "182", "183"], k: 1 },
    { r: "DB", l: "Dettes de location-acquisition", n: "16", c: ["17"], k: 1 },
    { r: "DC", l: "Provisions pour risques et charges", n: "16", c: ["19"], k: 1 },
    { r: "DD", l: "TOTAL DETTES FINANCIÈRES ET RESSOURCES ASSIMILÉES", tot: ["DA", "DB", "DC"], t: 1 },
    { r: "DF", l: "TOTAL RESSOURCES STABLES", tot: ["CP", "DD"], t: 1 },
    { r: "DH", l: "Dettes circulantes HAO", n: "5", c: ["404", "481", "482", "483", "484"], k: 1 },
    { r: "DI", l: "Clients, avances reçues", n: "7", c: ["419", "411", "412", "413", "415", "416", "418"], k: 1 },
    { r: "DJ", l: "Fournisseurs d'exploitation", n: "17", c: ["401", "402", "405", "408"], k: 1 },
    { r: "DK", l: "Dettes fiscales et sociales", n: "18", c: ["42", "43", "44"], k: 1 },
    { r: "DM", l: "Autres dettes", n: "19", c: ["45", "46", "471", "472", "473", "474", "475", "477"], k: 1 },
    { r: "DN", l: "Provisions pour risques à court terme", n: "19", c: ["499", "599"], k: 1 },
    { r: "DP", l: "TOTAL PASSIF CIRCULANT", tot: ["DH", "DI", "DJ", "DK", "DM", "DN"], t: 1 },
    { r: "DQ", l: "Banques, crédits d'escompte", n: "20", c: ["564", "565"], k: 1 },
    { r: "DR", l: "Banques, établissements financiers et crédits de trésorerie", n: "20", c: ["561", "566", "52", "53", "57", "58"], k: 1 },
    { r: "DT", l: "TOTAL TRÉSORERIE-PASSIF", tot: ["DQ", "DR"], t: 1 },
    { r: "DV", l: "Écart de conversion-Passif", n: "12", c: ["479"], k: 1 },
    { r: "DZ", l: "TOTAL GÉNÉRAL", tot: ["DF", "DP", "DT", "DV"], t: 1 }],
  resultat: [
    { r: "TA", l: "Ventes de marchandises", n: "21", p: ["701"] },
    { r: "RA", l: "Achats de marchandises", n: "22", c: ["601"] },
    { r: "RB", l: "Variation de stocks de marchandises", n: "6", c: ["6031"] },
    { r: "XA", l: "MARGE COMMERCIALE (Somme TA à RB)", f: "TA+RA+RB", t: 1 },
    { r: "TB", l: "Ventes de produits fabriqués", n: "21", p: ["702", "703", "704"] },
    { r: "TC", l: "Travaux, services vendus", n: "21", p: ["705", "706"] },
    { r: "TD", l: "Produits accessoires", n: "21", p: ["707"] },
    { r: "XB", l: "CHIFFRE D'AFFAIRES (A + B + C + D)", f: "TA+TB+TC+TD", t: 1 },
    { r: "TE", l: "Production stockée (ou déstockage)", n: "6", p: ["73"] },
    { r: "TF", l: "Production immobilisée", n: "21", p: ["72"] },
    { r: "TG", l: "Subventions d'exploitation", n: "21", p: ["71"] },
    { r: "TH", l: "Autres produits", n: "21", p: ["75"] },
    { r: "TI", l: "Transferts de charges d'exploitation", n: "12", p: ["781"] },
    { r: "RC", l: "Achats de matières premières et fournitures liées", n: "22", c: ["602"] },
    { r: "RD", l: "Variation de stocks de matières premières et fournitures liées", n: "6", c: ["6032"] },
    { r: "RE", l: "Autres achats", n: "22", c: ["604", "605", "608"] },
    { r: "RF", l: "Variation de stocks d'autres approvisionnements", n: "6", c: ["6033"] },
    { r: "RG", l: "Transports", n: "23", c: ["61"] },
    { r: "RH", l: "Services extérieurs", n: "24", c: ["62", "63"] },
    { r: "RI", l: "Impôts et taxes", n: "25", c: ["64"] },
    { r: "RJ", l: "Autres charges", n: "26", c: ["65"] },
    { r: "XC", l: "VALEUR AJOUTÉE (XB + RA + RB) + (somme TE à RJ)", f: "XB+RA+RB+TE+TF+TG+TH+TI+RC+RD+RE+RF+RG+RH+RI+RJ", t: 1 },
    { r: "RK", l: "Charges de personnel", n: "27", c: ["66"] },
    { r: "XD", l: "EXCÉDENT BRUT D'EXPLOITATION (XC + RK)", f: "XC+RK", t: 1 },
    { r: "TJ", l: "Reprises d'amortissements, de provisions et dépréciations d'exploitation", n: "28", p: ["791", "798", "799"] },
    { r: "RL", l: "Dotations aux amortissements, aux provisions et dépréciations d'exploitation", n: "3C&28", c: ["681", "691"] },
    { r: "XE", l: "RÉSULTAT D'EXPLOITATION (XD + TJ + RL)", f: "XD+TJ+RL", t: 1 },
    { r: "TK", l: "Revenus financiers et assimilés", n: "29", p: ["77"] },
    { r: "TL", l: "Reprises de provisions et dépréciations financières", n: "28", p: ["797"] },
    { r: "TM", l: "Transferts de charges financières", n: "12", p: ["787"] },
    { r: "RM", l: "Frais financiers et charges assimilées", n: "29", c: ["67"] },
    { r: "RN", l: "Dotations aux provisions et aux dépréciations financières", n: "28", c: ["697"] },
    { r: "XF", l: "RÉSULTAT FINANCIER (somme TK à RN)", f: "TK+TL+TM+RM+RN", t: 1 },
    { r: "XG", l: "RÉSULTAT DES ACTIVITÉS ORDINAIRES (XE + XF)", f: "XE+XF", t: 1 },
    { r: "TN", l: "Produits des cessions d'immobilisations", n: "3D", p: ["82"] },
    { r: "TO", l: "Autres produits HAO", n: "30", p: ["84", "86", "88"] },
    { r: "RO", l: "Valeurs comptables des cessions d'immobilisations", n: "3D", c: ["81"] },
    { r: "RP", l: "Autres charges HAO", n: "30", c: ["83", "85"] },
    { r: "XH", l: "RÉSULTAT HORS ACTIVITÉS ORDINAIRES (somme TN à RP)", f: "TN+TO+RO+RP", t: 1 },
    { r: "RQ", l: "Participation des travailleurs", n: "30", c: ["87"] },
    { r: "RS", l: "Impôts sur le résultat", n: "30", c: ["89"] },
    { r: "XI", l: "RÉSULTAT NET (XG + XH + RQ + RS)", f: "XG+XH+RQ+RS", t: 1 }],
  flux: [["ZA", "Trésorerie nette au 1er janvier (Trésorerie actif N-1 − Trésorerie passif N-1)"], ["FA", "Capacité d'autofinancement globale (CAFG)"], ["FB", "− Variation de l'actif circulant HAO"], ["FC", "− Variation des stocks"], ["FD", "− Variation des créances et emplois assimilés"], ["FE", "+ Variation du passif circulant"], ["ZB", "Flux de trésorerie provenant des activités opérationnelles (somme FA à FE)"],
    ["FF", "− Décaissements liés aux acquisitions d'immobilisations incorporelles"], ["FG", "− Décaissements liés aux acquisitions d'immobilisations corporelles"], ["FH", "− Décaissements liés aux acquisitions d'immobilisations financières"], ["FI", "+ Encaissements liés aux cessions d'immobilisations incorporelles et corporelles"], ["FJ", "+ Encaissements liés aux cessions d'immobilisations financières"], ["ZC", "Flux de trésorerie provenant des opérations d'investissement (somme FF à FJ)"],
    ["FK", "+ Augmentations de capital par apports nouveaux"], ["FL", "+ Subventions d'investissement reçues"], ["FM", "+ Prélèvements sur le capital"], ["FN", "− Distribution de dividendes"], ["ZD", "Flux de trésorerie provenant des capitaux propres (somme FK à FN)"],
    ["FO", "+ Emprunts"], ["FP", "+ Autres dettes financières"], ["FQ", "− Remboursements des emprunts et autres dettes financières"], ["ZE", "Flux de trésorerie provenant des capitaux étrangers (somme FO à FQ)"], ["ZF", "Flux de trésorerie provenant des activités de financement (D + E)"],
    ["ZG", "VARIATION DE LA TRÉSORERIE NETTE DE LA PÉRIODE (B + C + F)"], ["ZH", "Trésorerie nette au 31 décembre (G + A)"]]
};

/* Modèle simplifié et neutre (autres zones) : s'appuie uniquement sur les classes du plan. À remplacer par un import. */
const CPT_TPL_GENERIQUE = {
  actif: [
    { r: "A1", l: "Actif immobilisé", d: ["2"], a: ["28", "29"], g: 1 }, { r: "A2", l: "Stocks", d: ["3"], a: ["39"], g: 1 }, { r: "A3", l: "Créances (clients, tiers)", d: ["4"], k: 1, g: 1 }, { r: "A4", l: "Trésorerie et équivalents", d: ["5"], k: 1, g: 1 },
    { r: "AT", l: "TOTAL ACTIF", tot: ["A1", "A2", "A3", "A4"], t: 1 }],
  passif: [
    { r: "P1", l: "Capitaux propres (hors résultat de l'exercice)", c: ["10", "11", "12", "14", "15", "16", "17", "18", "19"], rn: 1 }, { r: "P2", l: "Résultat de l'exercice", res: 1 }, { r: "P3", l: "Dettes (fournisseurs, fiscales, sociales, autres)", c: ["4"], k: 1 }, { r: "P4", l: "Dettes de trésorerie", c: ["56", "52"], k: 1 },
    { r: "PT", l: "TOTAL PASSIF", tot: ["P1", "P2", "P3", "P4"], t: 1 }],
  resultat: [
    { r: "G1", l: "Produits d'exploitation", p: ["7"] }, { r: "G2", l: "Charges d'exploitation", c: ["6"] }, { r: "G3", l: "Produits et charges exceptionnels, impôt", c: ["8"] },
    { r: "GN", l: "RÉSULTAT NET", f: "G1+G2+G3", t: 1 }],
  flux: []
};

/* ---------------- Fiscalité : paramètres par défaut du Mali (tous modifiables) ----------------
   « verif » = élément à confirmer par la DGI / un expert-comptable avant usage (sources divergentes ou non vérifiées dans le texte officiel). */
const CPT_FISC_ML = {
  taux: [
    { code: "TVA_N", l: "TVA — taux normal", v: 18, u: "%", src: "CGI Mali, art. 229", actif: true },
    { code: "TVA_SEUIL", l: "Seuil du régime du réel (assujettissement à la TVA)", v: 50000000, u: "FCFA de CA", src: "CGI Mali (régime réel : CA ≥ 50 millions)", actif: true },
    { code: "IS", l: "Impôt sur les sociétés (IS) / BIC — taux normal", v: 30, u: "%", src: "CGI Mali", actif: true },
    { code: "IMF", l: "Impôt minimum forfaitaire (IMF) — % du chiffre d'affaires", v: 1, u: "% du CA", src: "CGI Mali", actif: true, verif: "Plancher de 300 000 FCFA signalé par certaines sources : à confirmer." },
    { code: "IMF_MIN", l: "IMF — montant minimum", v: 300000, u: "FCFA", src: "À confirmer (CGI Mali)", actif: true, verif: "À confirmer avec la DGI." },
    { code: "SYNTH", l: "Impôt synthétique (petites entreprises, CA < 50 millions)", v: 3, u: "% du CA", src: "DGI Mali — régime synthétique", actif: false, verif: "Barème par tranches : à vérifier selon le CA." },
    { code: "INPS_SAL", l: "INPS — cotisation salariale (pensions)", v: 3.6, u: "% du brut", src: "Code de prévoyance sociale — INPS", actif: true },
    { code: "INPS_RET", l: "INPS — cotisation patronale (pensions)", v: 5.4, u: "% du brut", src: "Code de prévoyance sociale — INPS", actif: true },
    { code: "INPS_PF", l: "INPS — prestations familiales (employeur)", v: 8, u: "% du brut", src: "Code de prévoyance sociale — INPS", actif: true },
    { code: "INPS_AT", l: "INPS — accidents du travail (employeur)", v: 2, u: "% du brut", src: "Code de prévoyance sociale — INPS (1 à 4 % selon le risque)", actif: true, verif: "Taux selon la classe de risque de l'école." },
    { code: "AMO_SAL", l: "AMO — part salariale", v: 3.06, u: "% du brut", src: "Assurance maladie obligatoire (INPS)", actif: true, verif: "À confirmer." },
    { code: "AMO_PAT", l: "AMO — part patronale", v: 3.5, u: "% du brut", src: "Assurance maladie obligatoire (INPS)", actif: true, verif: "À confirmer." },
    { code: "CFE", l: "Contribution forfaitaire à la charge des employeurs (CFE)", v: 3.5, u: "% du brut", src: "CGI Mali", actif: true },
    { code: "TFP", l: "Taxe de formation professionnelle (TFP)", v: 2, u: "% du brut", src: "CGI Mali, art. 184", actif: true, verif: "Certaines sources signalent une suspension depuis 2019 : à confirmer." },
    { code: "TEJ", l: "Taxe emploi-jeunes", v: 2, u: "% du brut", src: "CGI Mali (ancienne taxe)", actif: false, verif: "Signalée supprimée depuis 2019 par certaines sources." },
    { code: "TLOG", l: "Taxe logement", v: 1, u: "% du brut", src: "CGI Mali", actif: false, verif: "À confirmer." }],
  its: { abattement: 0, deductInps: true, verif: "Barème annuel (7 tranches) : 0 % jusqu'à 175 000 ; 5 % ; 13 % ; 20 % ; 28 % ; 34 % ; 40 % au-delà de 3 500 000. Abattements et charges de famille non intégrés : à paramétrer.",
    tranches: [[0, 175000, 0], [175000, 600000, 5], [600000, 1200000, 13], [1200000, 1800000, 20], [1800000, 2400000, 28], [2400000, 3500000, 34], [3500000, 1e15, 40]] },
  echeances: [
    { code: "TVA", l: "Déclaration et paiement de la TVA (mois précédent)", p: "M", j: 15, src: "CGI / LPF Mali" },
    { code: "ITS", l: "Déclaration et paiement ITS, CFE, TFP (mois précédent)", p: "M", j: 15, src: "DGI Mali" },
    { code: "INPS", l: "Déclaration et paiement INPS et AMO (mois précédent)", p: "M", j: 15, src: "INPS" },
    { code: "SYNTH", l: "Déclaration de l'impôt synthétique", p: "A", mois: 3, j: 31, src: "DGI Mali" },
    { code: "ETATS", l: "Dépôt des états financiers (SYSCOHADA) et déclaration annuelle de résultat", p: "A", mois: 4, j: 30, src: "DGI Mali (réel : 30 avril)" }],
  exonerations: [{ code: "ENSEIGN", l: "Recettes de l'activité d'enseignement dispensé dans des établissements agréés", tva: "EXO", src: "CGI Mali (exonérations de TVA)", verif: "Vérifier l'agrément de l'établissement et le traitement des services annexes (cantine, transport, vente de fournitures)." }]
};
const CPT_FISC_VIDE = { taux: [{ code: "TVA_N", l: "TVA / taxe sur les ventes — taux normal", v: 0, u: "%", src: "À renseigner", actif: false }, { code: "IS", l: "Impôt sur les sociétés — taux normal", v: 0, u: "%", src: "À renseigner", actif: false }], its: { abattement: 0, deductInps: false, tranches: [] }, echeances: [], exonerations: [] };

/* ---------------- Zones comptables ---------------- */
const CPT_ZONES = {
  OHADA_ML: { id: "OHADA_ML", nom: "OHADA — Mali (SYSCOHADA révisé)", pays: "Mali", devise: "XOF", symbole: "FCFA", dec: 0, norme: "SYSCOHADA révisé — Acte uniforme OHADA relatif au droit comptable et à l'information financière (2017), applicable depuis le 1er janvier 2018", plan: CPT_PLAN_OHADA, tpl: CPT_TPL_OHADA, fisc: CPT_FISC_ML, tvaCol: "4431", tvaCol2: "4432", tvaDed: "4452", tvaDue: "4441", tvaCredit: "4449", res: ["131", "139"], rn: "12", amort: ["681", "281"], pays_ohada: true },
  OHADA: { id: "OHADA", nom: "OHADA — Autre pays membre (SYSCOHADA révisé)", pays: "Pays OHADA", devise: "XOF", symbole: "FCFA", dec: 0, norme: "SYSCOHADA révisé (Acte uniforme OHADA, 2017)", plan: CPT_PLAN_OHADA, tpl: CPT_TPL_OHADA, fisc: CPT_FISC_VIDE, tvaCol: "4431", tvaCol2: "4432", tvaDed: "4452", tvaDue: "4441", tvaCredit: "4449", res: ["131", "139"], rn: "12", amort: ["681", "281"], pays_ohada: true },
  FR_PCG: { id: "FR_PCG", nom: "France — Plan comptable général (modèle de départ)", pays: "France", devise: "EUR", symbole: "€", dec: 2, norme: "Plan comptable général (règlement ANC 2014-03) — modèle simplifié à compléter", plan: CPT_PLAN_PCG, tpl: CPT_TPL_GENERIQUE, fisc: CPT_FISC_VIDE, tvaCol: "4457", tvaDed: "4456", tvaDue: "44551", tvaCredit: "44567", res: ["120", "129"], rn: "11", amort: ["681", "281"] },
  IFRS: { id: "IFRS", nom: "International — IFRS (modèle de départ)", pays: "International", devise: "USD", symbole: "$", dec: 2, norme: "Normes IFRS — plan de comptes de départ à adapter", plan: CPT_PLAN_IFRS, tpl: CPT_TPL_GENERIQUE, fisc: CPT_FISC_VIDE, tvaCol: "", tvaDed: "", res: ["32"], rn: "32", amort: ["72", "10"] },
  PERSO: { id: "PERSO", nom: "Référentiel personnalisé (à définir par import)", pays: "Au choix", devise: "XOF", symbole: "FCFA", dec: 0, norme: "Défini par l'utilisateur : plan, modèle d'états financiers et taux importés ou saisis", plan: "", tpl: CPT_TPL_GENERIQUE, fisc: CPT_FISC_VIDE, tvaCol: "", tvaDed: "", res: ["12"], rn: "11", amort: ["68", "28"] }
};

/* Journaux par défaut (modifiables) */
const CPT_JOURNAUX_DEF = [
  { c: "ACH", l: "Journal des achats", t: "ACH" }, { c: "VTE", l: "Journal des ventes (frais scolaires)", t: "VTE" }, { c: "CAI", l: "Journal de caisse", t: "CAI", cpt: "571" }, { c: "BQ", l: "Journal de banque et mobile money", t: "BQ", cpt: "521" },
  { c: "PAI", l: "Journal de paie", t: "OD" }, { c: "OD", l: "Journal des opérations diverses", t: "OD" }, { c: "AN", l: "Journal des à-nouveaux", t: "AN" }, { c: "CLO", l: "Journal de clôture", t: "OD" }, { c: "IMM", l: "Journal des immobilisations (dotations, cessions)", t: "OD" }
];

/* Imputations automatiques par défaut (opération → compte). L'école peut tout modifier dans Paramètres comptables. */
const CPT_IMPUT_DEF = {
  "Encaissements": "7061", "Frais d'inscription": "7062", "Cantine": "7064", "Transport scolaire": "7065", "Garderie / crèche": "7066", "Fournitures et tenues": "7067", "Remises et bourses": "7096", "Créances élèves (clients)": "4111",
  "Loyer": "6222", "Eau / électricité": "6052", "Fournitures": "6047", "Entretien": "624", "Transport": "618", "Communication": "628", "Impôts et taxes": "64", "Salaires (autres)": "6611", "Salaires (automatique)": "6611", "Dépenses (finances)": "658", "Autre": "658",
  "Personnel — rémunérations dues": "422", "Personnel — avances": "421", "Retenues sur salaires": "431",
  "Caisse": "5711", "Banque": "521", "Mobile money": "5712", "Régie / virements internes": "585"
};

/* Imputations, trésorerie et niveau minimal d'imputation propres à chaque référentiel (modifiables dans Paramètres comptables) */
Object.assign(CPT_ZONES.FR_PCG, { minNiv: 2, tres: { Caisse: "530", Banque: "512" }, imput: { "Encaissements": "706", "Frais d'inscription": "706", "Cantine": "706", "Transport scolaire": "706", "Garderie / crèche": "706", "Fournitures et tenues": "706", "Remises et bourses": "706", "Créances élèves (clients)": "411", "Loyer": "61", "Eau / électricité": "60", "Fournitures": "60", "Entretien": "61", "Transport": "62", "Communication": "62", "Impôts et taxes": "63", "Salaires (autres)": "64", "Salaires (automatique)": "64", "Dépenses (finances)": "65", "Autre": "65", "Personnel — rémunérations dues": "421", "Personnel — avances": "421", "Retenues sur salaires": "43", "Caisse": "530", "Banque": "512", "Mobile money": "512", "Régie / virements internes": "512" } });
Object.assign(CPT_ZONES.IFRS, { minNiv: 2, tres: { Caisse: "23", Banque: "23" }, imput: { "Encaissements": "60", "Frais d'inscription": "60", "Cantine": "60", "Transport scolaire": "60", "Garderie / crèche": "60", "Fournitures et tenues": "60", "Remises et bourses": "60", "Créances élèves (clients)": "21", "Loyer": "73", "Eau / électricité": "73", "Fournitures": "73", "Entretien": "73", "Transport": "73", "Communication": "73", "Impôts et taxes": "73", "Salaires (autres)": "71", "Salaires (automatique)": "71", "Dépenses (finances)": "73", "Autre": "73", "Personnel — rémunérations dues": "51", "Personnel — avances": "22", "Retenues sur salaires": "51", "Caisse": "23", "Banque": "23", "Mobile money": "23", "Régie / virements internes": "23" } });
CPT_ZONES.PERSO.minNiv = 1;
