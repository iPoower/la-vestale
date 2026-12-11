# La Vestale

Studio de travail au piano, en application web installable (PWA) : séance guidée, clavier et accords, oreille, lecture de notes, métronome, morceaux, exercices de main gauche et journal.

- Un seul fichier `index.html` en HTML, CSS et JavaScript pur, sans bibliothèque ni dépendance.
- Fonctionne hors ligne dès le premier lancement : le service worker (`sw.js`) met en cache l'app, les icônes et les polices.
- Aucun appel à un tiers : les polices sont hébergées dans `fonts/`.
- Les données restent sur l'appareil (`localStorage`). Le bouton « Exporter » du Journal produit une sauvegarde JSON, et « Importer » la restaure.
- Copies automatiques sur l'appareil : une par jour et une avant chaque suppression, import ou restauration (10 au plus), restaurables depuis le Journal. Elles réparent une erreur mais ne remplacent pas l'export.
- Mes partitions (onglet Morceaux) : tu saisis toi-même la main droite d'une feuille que tu possèdes, mesure par mesure, avec en option la main gauche d'un morceau de l'app. Ces partitions restent sur l'appareil (et dans l'export) ; elles ne sont jamais envoyées ni publiées.
- Écoute au micro (Séance › Écoute-moi) : l'app reconnaît la note jouée au piano (autocorrélation, calcul sur l'appareil) et vérifie la main choisie, note par note, et chaque note d'un accord (spectre : saillance de chaque note attendue face à ses voisines à un demi-ton, vote sur trois instants) ; réglage sur le La du piano pour un instrument désaccordé. Le son du micro n'est ni enregistré ni envoyé.
- Sauvegarde hors du téléphone (Journal › Sauvegarde) : par défaut, après chaque séance notée et pas encore sauvegardée, un bandeau propose l'export en un toucher (sur iPhone : partage, « Enregistrer dans Fichiers », iCloud Drive). Réglages : après chaque séance, chaque semaine (si le dernier export date de plus de 7 jours, report possible de 24 h) ou jamais. Le Journal indique la date de la dernière sauvegarde et le nombre de séances pas encore sauvegardées.

## iPhone

L'app est réglée pour l'iPhone (testée au format iPhone 11 Pro Max, 414 × 896) : marges de l'encoche et de la barre du bas, champs en 16 px (pas de zoom automatique de Safari), cibles tactiles d'au moins 44 px, pas de zoom sur double appui. L'onglet Astuces donne une astuce par jour, une routine de 10 minutes et des conseils par thème.

## Installer sur iPhone

Ouvrir l'adresse de l'app dans Safari, toucher **Partager**, puis **Sur l'écran d'accueil**.

## La feuille du cours fait foi

Tout morceau tiré d'une feuille du cours est identique à la feuille (notes, mains, positions, doigtés imprimés, armure, altérations écrites). La tonalité et l'absence d'armure sont écrites dans la source du morceau, jamais devinées ; `tests/feuille.spec.js` le vérifie. Règles détaillées dans `CLAUDE.md`.

## Tests

Les tests Playwright tournent sous Chromium et WebKit, en 390 × 844, sur un serveur local `http://localhost` (aucune dépendance côté app ; Playwright est en devDependency).

```sh
npm install
npx playwright install chromium webkit   # si les navigateurs ne sont pas déjà installés
npm test
```

Ils vérifient : le chargement sans erreur ni requête externe, le manifeste et les icônes, le service worker et son cache, les polices locales, le rechargement hors ligne, le cycle séance → Export → Import, et la navigation dans les onglets. `tests/regressions.spec.js` contient un test par bug corrigé.

## Mise à jour

À chaque modification de l'app, changer la constante `VERSION` de `sw.js` pour que les appareils reçoivent la nouvelle version.

## Licences des polices

Atkinson Hyperlegible, Cormorant Garamond et Noto Music sont distribuées sous SIL Open Font License 1.1 (textes dans `fonts/`). Fichiers issus des paquets Fontsource 5.3.0 (sous-ensemble latin) ; Noto Music est en plus réduite aux deux clés musicales U+1D11E et U+1D122.

## Écran principal « Aujourd'hui » et menu « Plus » (v80)

À l'ouverture (`./`, `#seance` ou `#aujourdhui`), l'application présente directement l'écran minimaliste **« Aujourd'hui »** : bandeau compact de la semaine (`Lun` à `Dim`) sans défilement horizontal, bouton **« Ma semaine »** pour choisir librement chaque journée (`PIANO`, `SANS PIANO`, `COURS`, réglage neutre par défaut sans aucun planning personnel dans le dépôt), grand bouton doré **« Commencer »** et compteur hebdomadaire discret (`séances réalisées / prévues`, sans double comptage sur une même journée).

- **Jour PIANO (30 min)** : quatre blocs modifiables directement au crayon (`Échauffement accords · 5 min`, `Morceau du moment · 15 min` avec le rappel *« Lentement, mains séparées d'abord. »* et les consignes du dernier cours, `Déchiffrage · 5 min`, `Plaisir · 5 min`).
- **Jour SANS PIANO (10 min)** : sélecteur simple entre **Solfège** (réutilise les outils existants) et **Écoute active** (liste personnelle modifiable localement, vide par défaut, sans catalogue imposé ni streaming).
- **Jour COURS** : aucun minuteur ; deux cartes en texte libre — *Avant le cours — Mes questions pour le prof* (reliée au Journal, toujours éditable) et *Après le cours — Ce que le prof m'a dit* (les saisies intermédiaires sont conservées en brouillon daté `dp.drafts` sans jamais créer de cours par erreur au passage de minuit ; seul le clic sur « Enregistrer mon cours » valide le cours à la date réelle dans le Carnet du prof, consultable/modifiable pour les cours passés, désactivée pour une date future, et réaffichée automatiquement dans *Morceau du moment* les jours PIANO suivants, y compris en cas de plusieurs notes fusionnées à la même date).
- **Compteur hebdomadaire (Option B)** : valide chaque journée unique accomplie de la semaine (`PIANO` ou `SANS PIANO` après enregistrement de la séance, `COURS` après « Enregistrer mon cours »), sans double comptage sur une même journée et sans jamais retirer une journée déjà accomplie lorsqu'on modifie `Ma semaine`. Le bouton « Commencer » reste réservé au jour réel.
- **Minuteur** : réutilise le moteur existant (`vestale-seance-v1`, v3) avec identifiant stable (`sid`), date de démarrage figée (`startDate`), enchaînement automatique des blocs, pause/reprise, `Bloc suivant`, reprise après rechargement ou passage de minuit, suivi par bloc réellement travaillé (`blockSpent` / `blockSkipped`), et enregistrement idempotent sur **« Fini »** fidèle au programme démarré (`DAYPLAN`) et aux minutes réellement travaillées.
- **Menu « Plus »** : tous les outils historiques de la v79 restent conservés et accessibles depuis `≡ Plus` (Coach, Déchiffrage, Solfège, Lecture & Rythme, Oreille, 4 accords, Alkan, Morceaux & Mes partitions, Clavier & Accords, Métronome, Main gauche, Carnet du prof, Journal, Enregistrements, Astuces, Sauvegardes, ainsi que la **Séance guidée détaillée** sur `#programme`). Toutes les routes historiques (`#coach`, `#solfege`, `#journal`, `#carnet`, etc.) et la rétrocompatibilité des sauvegardes v79 sont préservées.
- **Stockage transactionnel & périmètre des sauvegardes** : en v80, l'état de référence et les copies automatiques vivent dans une base **IndexedDB** dédiée (`la-vestale-state`, stores `state`, `snaps` et `meta`, `durability: "strict"` lorsque disponible, indépendante de la base audio `la-vestale-rec`), avec miroir `localStorage` compatible v79 vérifié par double empreinte, état de sauvegarde discret (`Enregistrement…` → `Enregistré` uniquement après `tx.oncomplete`) et conservation garantie d'au moins une copie exploitable. Le fichier JSON exporté (`la-vestale-sauvegarde.json`, **non chiffré**, `schema: 80`) protège les séances, la progression, le Coach, le Solfège, l'Oreille, la Lecture, Mes partitions, le Carnet du prof, les questions, les réglages/brouillons v80 (`Ma semaine`, blocs, liste d'écoute et suppressions explicites) ainsi qu'une éventuelle séance interrompue (`activeRun`, restaurée en pause sans jamais écraser une séance locale active) ; il **n'inclut pas** les enregistrements audio IndexedDB (téléchargeables individuellement dans *Enregistrements › Télécharger*).
- **Retour arrière contrôlé (`v80 → v79 → v80`)** : exporter d'abord une sauvegarde JSON, fermer les anciens onglets ouverts (ne pas faire coexister des écritures simultanées v79/v80), puis recharger la version souhaitée. Au retour en v80, la réconciliation par double empreinte fusionne les séances et progrès ajoutés en v79 tout en préservant les réglages v80 stockés dans IndexedDB. Note : une fermeture brutale du navigateur avant `tx.oncomplete` annule proprement la transaction en cours (dernier état valide intact, aucune fausse confirmation) ; un rechargement rapide du même onglet bénéficie d'une reprise transitoire best-effort rejouée via IndexedDB.

## Navigation secondaire : 5 onglets

Sur tous les outils secondaires, la barre à 5 onglets reste disponible : Aujourd'hui, Jouer (Coach), Apprendre (Solfège, Lecture, Oreille, 4 accords, Alkan), Morceaux, Plus (Séance guidée, Carnet du prof, Clavier, Tempo, Main gauche, Astuces, Journal). Apprendre et Plus ont des sous-onglets et rouvrent la dernière section visitée ; les adresses (`#coach`, `#lecture`, `#programme`…) fonctionnent directement. Une visite guidée de 5 étapes reste accessible via Plus › Astuces › Revoir la visite.

## Sauvegarde en un toucher

Le badge en haut à droite (« à sauvegarder », « sauvegardé aujourd'hui »…) s'ouvre sur deux choix : « Sauvegarder » (fichier JSON de toute la progression ; sur iPhone, « Enregistrer dans Fichiers ») et « Importer » (reprend ce fichier, avec confirmation et copie de sécurité avant import). Les mêmes boutons restent dans Journal. Sur ordinateur, la sauvegarde se télécharge toujours directement (dossier Téléchargements) : la feuille de partage n'est utilisée que sur téléphone, et si elle échoue, le fichier se télécharge. Le fichier porte toujours le même nom, `la-vestale-sauvegarde.json` (la date est à l'intérieur) : sur iPhone, « Enregistrer dans Fichiers » dans le même dossier propose « Remplacer », et il ne reste qu'une sauvegarde. Contenu compact (sans indentation).

Importer **fusionne** : pour chaque exercice, on garde le meilleur des deux (compteurs, niveaux, records, leçons acquises, mesures déchiffrées et révisions), les listes sont réunies, rien de ce qui est sur le téléphone n'est perdu ; un bilan s'affiche ensuite. La sauvegarde contient aussi les résultats de « Do Ré Mi ⇄ C D E », les sprints de lecture et les réglages (calibrage du La, Do Ré Mi / C D E, rappel), appliqués seulement s'ils manquent sur l'appareil.

## Coach

L'onglet Coach reprend « Travailler un morceau » avec l'écoute au micro : chaque mesure jouée avec une faute se rejoue jusqu'à ce qu'elle soit propre, un conseil s'affiche à chaque erreur (demi-ton, note voisine, octave, doigté, accord incomplet), et l'app retient, par morceau, les mesures difficiles, les hésitations (plus de 4 s) et les confusions fréquentes. Ce suivi reste sur l'appareil et dans l'export.

### Depuis le début

Sous la portée, « 1 mesure / 2 mesures / Depuis le début ». « Depuis le début » garde les mesures déjà vues affichées en petit au-dessus de la mesure en cours, et « Écouter 1 → N » les joue d'un coup. « Rejouer 1 → N au micro » repart de la mesure 1 et écoute jusqu'à la mesure en cours, d'affilée : une faute ne fait pas rejouer la mesure, le bilan donne à la fin les mesures à reprendre ; tout propre, on passe à la mesure suivante. Le choix est gardé d'une séance à l'autre.

### S'enregistrer et se réécouter

Bouton « Enregistrer » sous « Écoute-moi » (Séance et Coach), en même temps que l'écoute ou seul ; 5 minutes au plus. Les enregistrements restent sur l'appareil (IndexedDB), ne sont jamais envoyés ni inclus dans l'export JSON ; les 12 derniers sont gardés, ★ pour en garder un plus longtemps, « Télécharger » pour le conserver ailleurs. Chacun se réécoute et se compare au « modèle » (la mesure jouée par l'app).

### Réglage sur le piano (La)

« Régler sur mon piano » : l'app écoute le La4 et attend dix lectures d'affilée concordantes (à 12 cents près) avant de retenir leur médiane ; les premières trames du micro ne sont pas lues (0,8 s pour le réglage, 0,4 s pour le jeu : stabilisation du système audio). On peut aussi saisir l'accord à la main (400 à 466 Hz, par exemple 438).

### Accords graves

Chaque note d'un accord est comparée à ses deux voisines à un demi-ton : le pic de chaque harmonique est cherché à ±35 cents (les cordes graves d'un piano droit ont des harmoniques plus décalées), et pour chaque voisine on écarte les harmoniques que la note ou la voisine partagent avec les autres notes de l'accord. Si le réglage du La est à plus de 50 cents de 440 Hz, l'écoute le signale. Au Coach, une mesure se rejoue 5 fois au plus ; après 3 accords ratés, « Passer la note » avance sans compter de faute.

Un accord est jugé juste dès que chaque note est entendue sur deux lectures d'affilée (environ 0,26 s après l'attaque quand tout est net). Sinon l'app continue d'écouter jusqu'à environ 0,6 s, ou jusqu'au relâchement ou à l'accord suivant, avant de nommer la note manquante : juste après l'attaque, la fenêtre d'analyse contient encore l'accord d'avant (pédale, legato), et les notes graves n'y ressortent qu'un peu plus tard. `tests/accords-enchaines.spec.js` le vérifie avec les vrais sons de piano de l'app.

### Rythme (Apprendre › Lecture)

Lire, écouter, puis frapper le rythme sur le clic, après une mesure de décompte ; chaque attaque est jugée sur l'horloge audio. Huit niveaux : 1 noires et blanches ; 2 rondes et silences ; 3 croches ; 4 noire pointée et croche ; 5 doubles croches (quatre doubles, croche et deux doubles) ; 6 triolet de croches ; 7 syncope (croche – noire – croche) et la même écrite avec une liaison ; 8 mesures à 3/4 et à 6/8 (en 6/8, le tempo est celui de la noire pointée, deux clics par mesure). Option « Sur 2 mesures ». Tolérance de jugement : 0,18 s au plus, et jamais plus de 45 % du plus petit écart entre deux notes (un triolet joué « croche et deux doubles » est refusé). Les durées sont calculées en douzièmes de noire : chaque mesure fait exactement sa durée. Le niveau enregistré (1 à 8) ne recule pas.

### Rythme au micro

Case « Vérifier aussi le rythme » (Séance et Coach) : un décompte d'une mesure au tempo choisi, puis une pulsation à l'écran (pas de clic pendant le jeu : le micro l'entendrait comme une note). L'app situe le début de chaque note dans le signal (blocs d'environ 5 ms) et le compare au temps attendu, en tenant compte de la latence de sortie : à l'heure (± 0,1 s, ou 1/5 de temps si plus large), un peu en avance ou en retard (jusqu'au double), sinon faute de rythme, comptée comme une faute de la mesure (le Coach la fait rejouer). Après une fausse note, le rythme n'est plus jugé jusqu'à la fin de la mesure. Les retards et avances fréquents s'affichent dans « Où tu bloques », avec un conseil.

### Contrôle des altérations

Dans « Jouer », les notes qui portent une altération écrite dans la mesure (♯, ♭ ou ♮ devant la note, hors armure) sont entourées en orange sur le clavier, avec un rappel « À contrôler : Fa♯4… ». Au micro, une note naturelle jouée à la place d'une note altérée donne un conseil précis (« Fa♯4, pas Fa4 : le ♯ vaut jusqu'à la barre. Touche noire juste à droite. »). Pour Il y a ton sourire (sans armure), l'exercice « contrôle du Fa♯ » enchaîne G → D → Em, là où le Fa♯ arrive et repart.

### Le clavier, accord par accord

Dans « Jouer », le clavier n'allume que ce qui se joue ensuite : au repos, l'accord en cours de la mesure (main droite en laiton, main gauche en vert, avec les doigtés), et « ◀ ▶ » passe d'un accord à l'autre (« Accord 2/7 ») ; les notes tenues ne se rallument pas. Pendant l'écoute et au micro, seule la note jouée ou attendue s'allume ; à l'arrêt, l'accord en cours revient.

### Les 4 accords

Apprendre › 4 accords : les accords I, IV, V et vi (en Do : C F G Am ; en Sol : G C D Em), base de la plupart des chansons de ton répertoire (Let It Be, Il y a ton sourire…). Quatre exercices jouables au micro (Do, Sol, Ré, Fa), en positions proches à la main droite et basse à la main gauche, deux accords par mesure ; tonalité et armure écrites (Sol : positions de la feuille d'Il y a ton sourire). Progression d'après les mesures jouées propres ; la première tonalité non acquise est recommandée. Oreille › « I, IV, V ou vi » : Do de référence, puis un accord à reconnaître.

### Alkan à ton niveau

Apprendre › Alkan : un parcours en six niveaux vers Alkan, du plus simple au texte original (écouter le Prélude op. 31 n° 1 ; ses accords de main gauche simplifiés, deux blanches par mesure ; la main gauche originale ; le chant ; mains ensemble ; La chanson de la folle). La progression vient du jeu au micro et du parcours A à Z ; le niveau recommandé est le premier non acquis. Les accords du Prélude sont nommés mesure par mesure (C/G, G7, E, Am, E7, A/C♯, D) et s'écoutent ; la version simplifiée se joue dans « Jouer » avec des doigtés proposés par l'app. Un chapitre de culture (avec quiz) présente Alkan ; il apparaît aussi dans Solfège › Culture.

**Répertoire de A à Z** : 109 œuvres d'Alkan d'après la liste de référence, qui laisse de côté les transcriptions (opus 1 à 76, œuvres sans numéro, œuvres perdues ; les arrangements perdus d'œuvres d'autres compositeurs ne sont pas repris), avec opus, titre, année de publication, genre, instrument et lien vers la partition IMSLP quand elle existe. Recherche, filtres (genre, instrument, difficulté, mon statut) et tri par opus, de A à Z ou par année. Source des titres et des années : Wikipédia (EN), « List of compositions by Charles-Valentin Alkan » ; quand une biographie ou Piano Classics donne une autre année, les deux sont affichées. Liens IMSLP vérifiés page par page.

- **Difficulté** : estimation de l'app (1 à 5), donnée seulement pour le piano et quand l'œuvre est assez connue, avec sa raison écrite ; « indicatif, à valider avec ton prof ». Les autres œuvres restent « non estimées ».
- **Mon statut** (à écouter, écoutée, en travail, objectif) : sur l'appareil seulement, dans l'état principal (aucune clé de stockage en plus), l'export JSON, les copies automatiques et la restauration. À l'import, pour une même œuvre, le plus récent gagne, effacement compris (un statut effacé garde sa date).
- **Retour arrière** : une version antérieure à la v74 ignore ces statuts et ne les conserve pas. Exporter une sauvegarde avant tout retour arrière ; le réimport en v74 ou plus les restaure.

**Ce qu'il faut pour jouer Alkan** (v76) : 20 compétences en quatre domaines (solfège et lecture, harmonie, technique, culture). Chacune renvoie vers l'onglet qui l'entraîne (leçon, chrono, exercice, chapitre de culture) et vers les œuvres du répertoire qui la demandent, seulement quand une source ou le titre de l'œuvre le dit. Niveau et durée indicatifs : estimation de l'app, à valider avec ton prof. Ajouts dans les onglets existants : leçons « La gamme chromatique », « Changer de mesure » et « Modulations et tons voisins » ; Main gauche 9 « Notes répétées » et 10 « Sauts de main gauche », hors de la rotation automatique de la séance.

Cartes « Son enfance », « Les Esquisses op. 63, ta porte d'entrée » et « Enregistrements de référence » (intégrale de Mark Viner chez Piano Classics, texte seulement). Le quiz « Alkan : vie et œuvres » (13 questions) est un chapitre à part de la culture musicale : le chapitre « Charles-Valentin Alkan » et son seuil ne changent pas.

### Solfège

Trois niveaux (Débutant, Intermédiaire, Avancé) : chaque thème a son niveau, débloqué en acquérant une leçon (9/10) ou par un chrono à 90 % sur 10 questions ou plus ; les questions se durcissent avec le niveau (lignes supplémentaires, silences et valeurs pointées, armures jusqu'à 7 altérations et relatives mineures, intervalles qualifiés, accords diminués, augmentés et de septième, termes avancés). 20 leçons : 6 en Débutant (dont « Les mesures » : 2/4, 3/4, 4/4, chiffrage, temps forts), 8 en Intermédiaire (dont « Mesures composées : le 6/8 », « La gamme chromatique » et « Changer de mesure »), 6 en Avancé (dont « Modulations et tons voisins »). Les questions de mesure sont générées et dessinées par le moteur de la carte Rythme. Les deux leçons ajoutées en v75 ne font reculer personne : le niveau enregistré est le plus haut jamais atteint (celui d'avant la v75 est repris une fois, aussi à l'import d'une ancienne sauvegarde) ; pour un nouvel élève, les nouvelles leçons comptent comme les autres. Il en va de même pour les leçons ajoutées en v76. Thème de chrono « Mesures » (le 6/8 à partir du niveau Intermédiaire). Culture musicale : 10 chapitres (noms des notes, piano, baroque, classique, Charles-Valentin Alkan, Alkan : vie et œuvres, romantique, de Debussy à aujourd'hui, formes, orchestre et diapason), chacun avec un quiz. Avant : un parcours en 10 leçons (clé de sol, clé de fa, durées et silences, tons et demi-tons, altérations, tonalités et armures, intervalles, accords, termes d'interprétation, mélange final), chacune avec sa théorie et 10 questions (acquise à 9/10) ; un chrono de 1, 2 ou 5 minutes par thème ou en mélange, avec records et bilan (justes, erreurs, temps par réponse, « à retenir ») ; les points faibles reviennent plus souvent (tirage pondéré) et sont listés. Le minuteur se met en pause quand l'app passe en arrière-plan. Dans la séance du jour, un jour sur deux, le bloc de 2 minutes devient un chrono de solfège sur le point faible.

### Morceaux

Le Cancan (Offenbach, travail préparatoire du cours) a ses 16 mesures dans « Mesure par mesure », d’après la feuille : mélodie et doigtés imprimés, main gauche imprimée Do–Mi (C) et Si–Sol (G) ; les notes ajoutées au crayon (Sol, Fa) sont signalées.

Good King Wenceslas suit la répartition des mains de la feuille : Sol–La–Si sous le Do central et les Do des mesures 4, 8, 12 et 17 (écrits en clé de fa) à la main gauche ; mesure 14, Si3 en blanche à la main gauche. La blanche de main gauche de la mesure 16 reste à vérifier.

Les morceaux sont rangés par niveau, chaque niveau replié : seuls les niveaux où un morceau est en cours s'ouvrent (le niveau 1 si rien n'est commencé). Un champ de recherche (titre, compositeur) et un sommaire par niveau mènent au bon morceau ; l'objectif, le piège et le tempo de chaque carte sont dans « Objectif, piège, tempo… ». « Étape suivante » demande confirmation.

### Séance du jour et révision espacée

Dans Aujourd’hui, « Voir le programme » permet de choisir 15, 30 ou 35 minutes. L’app propose 15 minutes le jour de cours et 30 minutes les autres jours. « Commencer ma séance » et « Démarrer » lancent tous deux le programme sélectionné. Le bouton de l’accueil indique sa durée et ouvre l’exercice en cours.

« Du jour · 30 min » compose la séance à partir du suivi. Elle comprend l’échauffement main gauche (4 min, un exercice différent chaque jour), la révision espacée (5 min), les mesures difficiles (6 min), le déchiffrage de 2 mesures (6 min), le jeu des mesures lues (5 min), l’oreille ou le solfège ou les accords (2 min) et un morceau pour le plaisir (2 min). Un bloc sans objet cède son temps à « Jouer ». Chaque bloc ouvre la bonne mesure au Coach.

Un seul morceau et un seul passage font foi pour toute la séance (ligne d’état sur l’accueil, sélecteur, programmes 15 / 30 / 35 min, bouton « Travailler au Coach » et carte « Travailler un morceau ») : le choix fait à la main (distingué par « Ton choix » du programme pédagogique du jour affiché au-dessus), sinon la consigne du prof, sinon le morceau du plan du jour s’il a sa partition dans l’app (lundi et vendredi À la claire fontaine, mardi Hymne à la joie, mercredi Cancan), sinon le dernier morceau travaillé au Coach. Si ce dernier est un autre morceau, la carte propose « ↩ Reprendre … · mesure n » sans changer le morceau du jour. Le programme choisi reste figé pendant toute séance en cours (15, 30 ou 35 min), y compris après pause et rechargement ; quand un morceau est entièrement déchiffré, le Coach s’ouvre directement en mode « Depuis le début » pour le jouer en entier.

Révision espacée : une mesure jouée propre au micro revient le lendemain ; propre du premier coup, elle revient à 3 jours, puis 7, 14 et 30 ; ratée, elle revient le lendemain. Seul le premier passage du jour compte.

En fin de séance, la note proposée reprend le temps réellement passé (au moins 1 min) et la barre de séance disparaît ; « Commencer ma séance » repart alors de zéro. « Pour le plaisir » ouvre un morceau déjà bien avancé (étape « Mémoire » ou plus), sinon le morceau en cours.

### Mon morceau, de A à Z

En tête de l'onglet Jouer, un parcours guide tout le morceau : écouter ; puis, par sections de 4 mesures : lire (déchiffrage), main droite et main gauche (au micro, chaque mesure propre), mains ensemble (jugé par l'élève, trois fois propre d'affilée), enchaîner avec la section précédente ; enfin le morceau en entier, au tempo, et s'enregistrer. Un bouton ouvre le bon outil à la bonne mesure ; l'écoute s'arrête en fin de section (acquise, ou ce qu'il reste à réussir) ; « Valider moi-même » débloque une étape si le micro n'entend pas ; « Tout le parcours » montre chaque étape et permet d'y revenir. La main affichée (droite, gauche, deux mains) suit l'étape en cours ; pendant l'écoute, un bouton ■ Stop l'arrête. La progression est gardée, exportée et fusionnée à l'import.

### Déchiffrer avant de jouer

Dans le Coach, l'étape « 1. Déchiffrer » donne la carte d'identité du morceau (tonalité et armure, mesure et comptage, tempo, étendue de chaque main, position de départ, mesures identiques, pièges repérés : grands sauts, altérations hors armure, passages chargés, mesures où l'on a déjà bloqué), puis guide la lecture d'une mesure note par note : nommer la note sur la portée, la trouver sur le clavier, l'écouter. La portée affiche la tonalité à la clé, comme sur une partition (armure dessinée après les clés ; une altération écrite vaut jusqu'à la barre ; bécarre pour l'annuler), et la tonalité est rappelée au-dessus de la portée. La page ne se déplace pas entre deux réponses. Une mesure lue sans erreur est retenue ; après 2 à 4 mesures, l'app propose de les jouer avec « Écoute-moi ».

## Écoute réaliste

Dans Clavier › Enchaînements, une partition entière se joue par défaut au tempo de la partition (valeur indicative), avec les nuances de l'édition Mutopia quand elle en a (Burgmüller op. 100 n° 1 et 2, Liszt), la pédale de l'édition (Liszt) ou une pédale automatique, levée à chaque mesure et à chaque nouvelle basse (Debussy, Alkan : approximation), les reprises et 1re / 2e fins (Burgmüller) et un ralenti final. Décocher « Écoute réaliste » revient à la lecture métronomique.

## Son du piano

Les notes sont jouées avec des enregistrements d'un piano Steinway & Sons modèle B, réalisés par l'University of Iowa Electronic Music Studios (Musical Instrument Samples, Lawrence Fritts, 2001), mis à disposition « for any projects, without restrictions » (https://theremin.music.uiowa.edu/MIS.html). Le dossier `samples/` contient une note sur trois, du Do1 au Do8, en mono et en MP3 (environ 750 Ko) ; les notes voisines sont obtenues en variant la vitesse de lecture. Les fichiers sont servis par l'app elle-même et mis en cache pour le hors-ligne ; si un son manque, le son de synthèse prend le relais. La Vestale n'est ni affiliée à Steinway & Sons ni approuvée par cette marque.

## Sources et licences des morceaux

- Exercices de main gauche (onglet « Main gauche ») : écrits pour l’app.
- Hymne à la joie, À la claire fontaine, J’ai du bon tabac, Au clair de la lune, Frère Jacques, Ah ! vous dirai-je maman (n° 54), Good King Wenceslas, Deux études de Cornelius Gurlitt (p. 17) : domaine public, alignés sur les feuilles du cours (accompagnements d’Au clair de la lune et Frère Jacques écrits pour l’app).
- Hedwige Chrétien (1859–1944), « Bébé s’endort » (6 Petits Préludes récréatifs n° 2) : domaine public ; notes relevées pour l’app, doigtés proposés par l’app.
- Bach, Menuet en la mineur BWV Anh. 120 : domaine public, notes d’après l’édition du Mutopia Project (Bach-Gesellschaft, 1894).
- Alkan, Préludes op. 31 n° 8 « La chanson de la folle au bord de la mer » (la♭ mineur, écrit avec 6 bémols à la clé, l’armure de mi♭ mineur, comme dans l’édition Schlesinger de 1847 transcrite par Mutopia) : notes d’après l’édition du Mutopia Project, licence Creative Commons Attribution-ShareAlike 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Les données de cette pièce dans `index.html` (constante `WORK.alkan8`) sont une adaptation partagée sous la même licence.
- Burgmüller, 25 Études faciles op. 100 n° 1 « La candeur » et n° 2 « L’arabesque » (Bas Wassink) ; Schumann, Scènes d’enfants op. 15 n° 1 (Ying-Chun Liu) ; Bach, Prélude BWV 846 (Tobias Erbsland) ; Debussy, Clair de lune (Keith OHara) : domaine public, notes d’après les éditions du Mutopia Project.
- Alkan, Préludes op. 31 n° 1 : édition du Mutopia Project (Karsten Hens), licence Creative Commons Attribution-ShareAlike 3.0 (https://creativecommons.org/licenses/by-sa/3.0/). Les données de cette pièce (`WORK.alkan311`) sont une adaptation partagée sous la même licence.
- Liszt, Consolation S. 172 n° 3 : édition du Mutopia Project (Ryan Prince), licence Creative Commons Attribution 3.0 (https://creativecommons.org/licenses/by/3.0/) ; données adaptées (`WORK.liszt3`).
- Les œuvres protégées (méthodes, Let It Be, Imagine, Il y a ton sourire, Odysseus, Orientale) ne figurent que par leur titre, leurs consignes et leurs grilles d’accords. Pour Il y a ton sourire, l’accompagnement suit la grille en accords plaqués, dans les positions de la partie piano de la feuille (Si-Mi-Sol, Do-Mi-Sol, Si-Ré-Sol, La-Ré-Fa♯ ; basse au 1er temps, silence en mesure 2), sur les 69 mesures de la feuille, en croches à partir de la mesure 58 ; la portée s’écrit sans armure, comme la feuille, le Fa♯ devant la note ; ni mélodie ni paroles.

## Carnet du prof

Plus › Carnet du prof prolonge les cours réels : ton prof donne la direction, l'app organise le travail quotidien, ton prof valide les acquis.

- **Noter un cours** : date, prochain cours, corrections et difficultés constatées.
- **Consignes** : morceau (de l'app ou de Mes partitions) ou technique seule, mesures (numérotées comme au Coach), tempo cible, ce qui est travaillé (notes, rythme, doigté, nuances, articulation, phrasé, pédale, technique) et la consigne avec les mots du prof.
- **Priorité** : les consignes ouvertes passent avant les choix automatiques. Séance du jour (30 min) : le morceau de la consigne devient celui de la séance, la consigne prend la place des « Mesures difficiles » (6 min) et une consigne de technique celle de l'échauffement (4 min) ; formats 15 et 35 min : le passage du jour devient la consigne. Un choix manuel du morceau reste respecté ; une nouvelle consigne sur un morceau remet le choix sur « Consigne du prof ».
- **Suivi** : rien n'est recopié. La progression se calcule depuis le Coach (passages propres depuis la consigne, mesures encore fragiles), les tempos notés et le journal. Seul le point de départ des compteurs est gardé avec la consigne.
- **Validation** : tu marques une consigne « Prête pour le cours » ; « Validée en cours » la range dans « Consignes acquises » et dans l'historique, avec sa date (« Rouvrir » si le toucher était trop rapide). L'app signale quand une consigne semble prête, sans jamais la valider seule.
- **Bilan avant le cours** : pratique depuis le dernier cours, état de chaque consigne, validations, questions ouvertes ; « Copier le bilan » pour le montrer au cours. La veille et le jour du prochain cours, Aujourd'hui y mène.
- **Données** : sur l'appareil seulement, dans l'état principal (aucune clé de stockage en plus), dans l'export JSON, les copies automatiques et la restauration. L'import réunit cours et consignes par identifiant ; pour un même élément, la version modifiée le plus récemment l'emporte ; comme pour le reste de l'app, réimporter une ancienne sauvegarde fait revenir ce qui a été supprimé depuis. Aucun nom n'est écrit dans l'app ni dans le dépôt.
- **Retour arrière** : une version antérieure à la v71 ignore le carnet et ne le conserve pas. Exporter une sauvegarde avant tout retour arrière ; le réimport en v71 ou plus le restaure.
