// @ts-check
// Mission v80 — La Vestale : Simplicité & Plaisir de jouer.
// Vérifie l'accueil « Aujourd'hui », les 3 types de journée, « Ma semaine », le minuteur,
// l'enregistrement unique, le compteur hebdomadaire, les consignes du prof, le menu « Plus »,
// le Zero Data Loss (v80 + rétrocompatibilité/fusion v79), les formats iPhone 375×667 & 390×844,
// le hors-ligne et le démarrage en moins de 3 secondes.
const { test, expect } = require('@playwright/test');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const SW_VERSION = /const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'))[1];

test('V80-1. ouverture directe sur Aujourd’hui, planning neutre par défaut, démarrage en moins de 3 secondes', async ({ page }) => {
  const errors = [];
  const foreign = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));
  page.on('request', r => { const u = new URL(r.url()); if (!['localhost', '127.0.0.1'].includes(u.hostname) && u.protocol.startsWith('http')) foreign.push(r.url()); });

  const t0 = Date.now();
  await page.goto('./');
  await expect(page.locator('#v-seance')).toBeVisible();
  await expect(page.locator('#dp-title')).toHaveText('Aujourd’hui');
  await expect(page.locator('#plus-btn')).toBeVisible();
  await expect(page.locator('#dp-week-btn')).toBeVisible();
  // Pas de barre complexe ni de tableau de bord à l'ouverture
  await expect(page.locator('#tabs')).toBeHidden();
  await expect(page.locator('#subtabs')).toBeHidden();
  await expect(page.locator('#sync')).toBeHidden();
  await expect(page.locator('#dp-strip .dp-day')).toHaveCount(7);
  await expect(page.locator('#dp-strip .dp-day span')).toHaveText(['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']);
  // Planning neutre par défaut (aucun planning personnel écrit en dur)
  // @ts-ignore
  const week = await page.evaluate(() => S.dp.week);
  expect(week).toEqual(['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano']);

  // Démarrage en moins de 3 secondes
  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer')).toBeVisible();
  const elapsedMs = Date.now() - t0;
  expect(elapsedMs).toBeLessThan(3000);

  // Alias #aujourdhui fonctionne aussi
  await page.goto('./#aujourdhui');
  await expect(page.locator('#v-seance')).toBeVisible();
  await expect(page.locator('#dp-title')).toHaveText('Aujourd’hui');
  expect(errors).toEqual([]);
  expect(foreign).toEqual([]);
});

test('V80-2. Jour PIANO (30 min) : 4 blocs exacts, consigne mains séparées, édition inline persistante', async ({ page }) => {
  await page.goto('./');
  await expect(page.locator('#dp-sub')).toHaveText('Jour PIANO · 30 min');
  const cards = page.locator('#dp-cards .dp-card');
  await expect(cards).toHaveCount(4);
  await expect(cards.locator('.dp-card-t span')).toHaveText([
    'Échauffement accords',
    'Morceau du moment',
    'Déchiffrage',
    'Plaisir',
  ]);
  await expect(cards.locator('.dp-dur')).toHaveText(['5 min', '15 min', '5 min', '5 min']);
  await expect(page.locator('.dp-card[data-dp-block="piece"] .dp-cue')).toHaveText('Lentement, mains séparées d’abord.');

  // Modification inline au crayon de chaque bloc
  const edits = [
    ['warmup', 'Cadence Do – Fa – Sol'],
    ['piece', 'Étude en Ut majeur'],
    ['sight', 'Mesures 9 et 10'],
    ['fun', 'Valse lente'],
  ];
  for (const [key, value] of edits) {
    await page.locator(`.dp-card[data-dp-block="${key}"] .dp-pen`).click();
    const inp = page.locator(`input[data-dp-in="${key}"]`);
    await expect(inp).toBeVisible();
    await inp.fill(value);
    await inp.press('Enter');
    await expect(page.locator(`.dp-card[data-dp-block="${key}"] .dp-val-btn`)).toHaveText(value);
  }

  // Persistance après rechargement
  await page.reload();
  for (const [key, value] of edits) {
    await expect(page.locator(`.dp-card[data-dp-block="${key}"] .dp-val-btn`)).toHaveText(value);
  }
});

test('V80-3. Jour SANS PIANO (10 min) : sélecteur Solfège / Écoute active et liste personnelle modifiable', async ({ page }) => {
  await page.goto('./');
  // Configurer le jour courant en SANS PIANO via « Ma semaine »
  const dow = await page.evaluate(() => new Date().getDay());
  await page.locator('#dp-week-btn').click();
  await page.locator(`#week-rows .week-row[data-wdow="${dow}"] button[data-wtype="sans"]`).click();
  await page.locator('#week-done').click();

  await expect(page.locator('#dp-sub')).toHaveText('Jour SANS PIANO · 10 min');
  await expect(page.locator('#dp-nop-sel button')).toHaveText(['Solfège', 'Écoute active']);
  await expect(page.locator('#dp-sans-card')).toContainText('Solfège');
  await expect(page.locator('#dp-sans-card')).toContainText('10 min');
  await expect(page.locator('#dp-sans-card a[href="#solfege"]')).toBeVisible();

  // Bascule vers Écoute active : liste vide par défaut (aucun catalogue imposé)
  await page.locator('#dp-nop-sel button[data-nop="ecoute"]').click();
  await expect(page.locator('#dp-sans-card')).toContainText('Écoute active');
  await expect(page.locator('#dp-listen-list')).toHaveCount(0);
  await expect(page.locator('#dp-sans-card a[href^="http"]')).toHaveCount(0);

  // Ajout, modification et suppression d'éléments personnels
  await page.locator('#dp-listen-in').fill('Prélude n° 1 — enregistrement de référence');
  await page.locator('#dp-listen-add').click();
  await page.locator('#dp-listen-in').fill('Sonatine en Sol — mouvement lent');
  await page.locator('#dp-listen-add').click();
  await expect(page.locator('#dp-listen-list li')).toHaveCount(2);

  // Modification inline du premier élément
  await page.locator('#dp-listen-list li').first().locator('button[data-listen-edit]').click();
  const editIn = page.locator('#dp-listen-list input.dp-listen-edit-in');
  await editIn.fill('Prélude n° 1 — écoute de la basse');
  await editIn.press('Enter');
  await expect(page.locator('#dp-listen-list li').first()).toContainText('Prélude n° 1 — écoute de la basse');

  // Rechargement : persistance
  await page.reload();
  await expect(page.locator('#dp-nop-sel button[data-nop="ecoute"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('#dp-listen-list li')).toHaveCount(2);
  await expect(page.locator('#dp-listen-list li').first()).toContainText('Prélude n° 1 — écoute de la basse');

  // Suppression du second élément
  await page.locator('#dp-listen-list li').nth(1).locator('button[data-listen-del]').click();
  await expect(page.locator('#dp-listen-list li')).toHaveCount(1);
});

test('V80-4. Jour COURS : pas de minuteur, 2 cartes texte libre, historique préservé et transmission vers Jour PIANO', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 10, 0, 0) }); // mercredi
  await page.goto('./');
  // Pré-peupler un cours antérieur synthétique pour vérifier la préservation de l'historique
  await page.evaluate(() => {
    // @ts-ignore
    S.prof.cours.push({ id: 'p-prev-1', date: '2026-05-06', next: '', notes: 'Ancienne consigne conservée', u: 1000 });
    // @ts-ignore
    saveLocal();
  });

  // Mercredi = COURS, Jeudi = PIANO
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="cours"]').click();
  await page.locator('#week-rows .week-row[data-wdow="4"] button[data-wtype="piano"]').click();
  await page.locator('#week-done').click();

  await expect(page.locator('#dp-sub')).toHaveText('Jour COURS');
  await expect(page.locator('#dp-start')).toBeHidden();
  await expect(page.locator('#dp-timer')).toBeHidden();
  await expect(page.locator('#dp-cours-before')).toContainText('Avant le cours — Mes questions pour le prof');
  await expect(page.locator('#dp-cours-after')).toContainText('Après le cours — Ce que le prof m’a dit');

  // Saisie des questions avant cours et consignes après cours
  const qTxt = 'Doigté mesure 7 main gauche et vitesse cible ?';
  const profTxt = 'Isoler les mesures 5 à 8 mains séparées à noire = 58, poignet souple.';
  await page.locator('#dp-q-text').fill(qTxt);
  await page.locator('#dp-q-save').click();
  await page.locator('#dp-prof-text').fill(profTxt);
  await page.locator('#dp-prof-save').click();

  // Persistance après rechargement
  await page.reload();
  await expect(page.locator('#dp-q-text')).toHaveValue(qTxt);
  await expect(page.locator('#dp-prof-text')).toHaveValue(profTxt);

  // Vérification dans Jour PIANO (jeudi) : consignes transmises dans Morceau du moment
  await page.locator('#dp-strip button[data-dow="4"]').click();
  await expect(page.locator('.dp-card[data-dp-block="piece"] .dp-cue')).toHaveText('Lentement, mains séparées d’abord.');
  await expect(page.locator('#dp-prof-box')).toBeVisible();
  await expect(page.locator('#dp-prof-box')).toContainText(profTxt);

  // Historique complet préservé dans le Carnet du prof (#carnet) et notes visibles dans le Journal (#journal)
  await page.goto('./#carnet');
  await expect(page.locator('#pf-hist')).toContainText(profTxt);
  await expect(page.locator('#pf-hist')).toContainText('Ancienne consigne conservée');
  await page.goto('./#journal');
  await expect(page.locator('#q-note-box')).toContainText(qTxt);
});

test('V80-5. Ma semaine & Option B : modifiable 7 jours, cours validable sans minuteur, aucune perte de journée accomplie après changement de planning', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 10, 0, 0) }); // mercredi 13 mai 2026
  await page.goto('./');

  // Ajouter 2 séances le même jour (lundi 11 mai) et 1 séance mardi 12 mai
  await page.evaluate(async () => {
    // @ts-ignore
    await updateJournal(() => [
      { id: 's1', ts: new Date(2026, 4, 11, 9, 0).getTime(), date: '2026-05-11', piece: 'libre', min: 30, pass: '', bpm: null, feel: 4, note: 'Matin' },
      { id: 's2', ts: new Date(2026, 4, 11, 18, 0).getTime(), date: '2026-05-11', piece: 'libre', min: 15, pass: '', bpm: null, feel: 4, note: 'Soir' },
      { id: 's3', ts: new Date(2026, 4, 12, 12, 0).getTime(), date: '2026-05-12', piece: 'libre', min: 10, pass: '', bpm: null, feel: 3, note: 'Solfège' },
    ]);
    // @ts-ignore
    renderAll();
  });

  // 2 journées uniques accomplies (lun, mar) malgré 3 séances
  await expect(page.locator('#dp-week-count')).toHaveText('2/7 séances');

  // Modifier les 7 jours dans Ma semaine : mercredi = COURS, mardi/jeudi = SANS PIANO, autres = PIANO
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="1"] button[data-wtype="piano"]').click();
  await page.locator('#week-rows .week-row[data-wdow="2"] button[data-wtype="sans"]').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="cours"]').click();
  await page.locator('#week-rows .week-row[data-wdow="4"] button[data-wtype="sans"]').click();
  await page.locator('#week-rows .week-row[data-wdow="5"] button[data-wtype="piano"]').click();
  await page.locator('#week-rows .week-row[data-wdow="6"] button[data-wtype="piano"]').click();
  await page.locator('#week-rows .week-row[data-wdow="0"] button[data-wtype="piano"]').click();
  await page.locator('#week-done').click();

  await expect(page.locator('#dp-week-count')).toHaveText('2/7 séances');

  // Valider le Jour COURS (mercredi) via « Enregistrer mon cours » (même sans note) -> 3/7 séances, sans doublon
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('#dp-week-count')).toHaveText('3/7 séances');
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('#dp-week-count')).toHaveText('3/7 séances');
  // @ts-ignore
  expect(await page.evaluate(() => S.prof.cours.filter(c => c.date === '2026-05-13').length)).toBe(1);

  // Persistance après rechargement + 3 séances conservées dans le Journal
  await page.reload();
  await expect(page.locator('#dp-week-count')).toHaveText('3/7 séances');
  // @ts-ignore
  expect(await page.evaluate(() => S.seances.length)).toBe(3);

  // Changer lundi en COURS et mercredi en PIANO ne retire JAMAIS les journées déjà accomplies et n'altère pas les séances
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="1"] button[data-wtype="cours"]').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="piano"]').click();
  await page.locator('#week-done').click();
  await expect(page.locator('#dp-week-count')).toHaveText('3/7 séances');
  // @ts-ignore
  const afterChange = await page.evaluate(() => S.seances.map(s => [s.id, s.date, s.min]));
  expect(afterChange).toEqual([['s1', '2026-05-11', 30], ['s2', '2026-05-11', 15], ['s3', '2026-05-12', 10]]);
});

test('V80-6. Minuteur : enchaînement auto, pause/reprise, Bloc suivant, reprise après rechargement et Fini sans double enregistrement', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 14, 0, 0) });
  await page.clock.pauseAt(new Date(2026, 4, 13, 14, 0, 0));
  await page.goto('./');

  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer')).toBeVisible();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 1/4 · Échauffement accords');
  await expect(page.locator('#dp-clock')).toHaveText('05:00');

  // Enchaînement automatique : avancer de 5 min 05 s -> passe automatiquement au bloc 2 (15 min -> 14:55)
  await page.clock.fastForward(305_000);
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 2/4 · Morceau du moment');
  await expect(page.locator('#dp-clock')).toHaveText('14:55');
  await expect(page.locator('.dp-card[data-dp-idx="0"]')).toHaveClass(/\bdone\b/);
  await expect(page.locator('.dp-card[data-dp-idx="1"]')).toHaveClass(/\bcur\b/);

  // Pause puis vérification que le temps ne défile plus
  await page.locator('#dp-pause').click();
  await expect(page.locator('#dp-pause')).toHaveText('Reprendre');
  await page.clock.fastForward(60_000);
  await expect(page.locator('#dp-clock')).toHaveText('14:55');

  // Reprise après rechargement (en pause : même bloc, même temps restant)
  await page.reload();
  await expect(page.locator('#dp-timer')).toBeVisible();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 2/4 · Morceau du moment');
  await expect(page.locator('#dp-clock')).toHaveText('14:55');
  await expect(page.locator('#dp-pause')).toHaveText('Reprendre');

  // Reprendre, avancer de 10 s, puis « Bloc suivant »
  await page.locator('#dp-pause').click();
  await expect(page.locator('#dp-pause')).toHaveText('Pause');
  await page.clock.fastForward(10_000);
  await expect(page.locator('#dp-clock')).toHaveText('14:45');

  await page.locator('#dp-next').click();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 3/4 · Déchiffrage');
  await expect(page.locator('#dp-clock')).toHaveText('05:00');

  // Passer au dernier bloc : le bouton « Bloc suivant » disparaît
  await page.locator('#dp-next').click();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 4/4 · Plaisir');
  await expect(page.locator('#dp-next')).toBeHidden();

  // Protection contre double enregistrement sur « Fini » (deux déclenchements simultanés)
  await page.evaluate(() => {
    const b = document.querySelector('#dp-finish');
    // @ts-ignore
    b.click(); b.click();
  });
  await expect(page.locator('#dp-timer')).toBeHidden();
  await expect(page.locator('#dp-week-count')).toHaveText('1/7 séances');
  // @ts-ignore
  const entries = await page.evaluate(() => S.seances);
  expect(entries).toHaveLength(1);
  expect(entries[0].date).toBe('2026-05-13');
  expect(entries[0].note).toContain('Jour PIANO');

  // Vérification également sur Jour SANS PIANO (10 min, 1 bloc)
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="sans"]').click();
  await page.locator('#week-done').click();
  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 1/1 · Solfège');
  await expect(page.locator('#dp-clock')).toHaveText('10:00');
  await expect(page.locator('#dp-next')).toBeHidden();
  await page.clock.fastForward(605_000);
  await expect(page.locator('#dp-clock')).toHaveText('00:00');
  await expect(page.locator('#dp-timer-sub')).toContainText('Séance terminée');
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-timer')).toBeHidden();
  // 2 séances ce même jour = toujours 1 journée unique comptée sur le compteur hebdomadaire, mais 2 séances au Journal
  await expect(page.locator('#dp-week-count')).toHaveText('1/7 séances');
  // @ts-ignore
  expect(await page.evaluate(() => S.seances.length)).toBe(2);
});

test('V80-7. Menu Plus : tous les outils historiques accessibles et toutes les routes historiques préservées', async ({ page }) => {
  const errors = [];
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(String(e)));

  await page.goto('./');
  await page.locator('#plus-btn').click();
  await expect(page.locator('#plus-drawer')).toBeVisible();

  const expectedLabels = [
    'Aujourd’hui', 'Coach', 'Déchiffrage', 'Morceaux', 'Séance guidée détaillée', 'Enregistrements',
    'Solfège', 'Lecture', 'Oreille', '4 accords', 'Alkan',
    'Clavier', 'Métronome', 'Main gauche',
    'Carnet du prof', 'Journal', 'Astuces',
  ];
  const drawerText = await page.locator('#plus-drawer').innerText();
  for (const label of expectedLabels) {
    expect(drawerText, label).toContain(label);
  }
  await expect(page.locator('#plus-bk-save')).toBeVisible();
  await expect(page.locator('#plus-bk-imp')).toBeVisible();

  // Ouvrir un outil via Plus (ex. Alkan) puis revenir via LA VESTALE
  await page.locator('#plus-drawer a[data-plus-v="alkan"]').click();
  await expect(page.locator('#plus-drawer')).toBeHidden();
  await expect(page.locator('#v-alkan')).toBeVisible();
  await expect(page.locator('#tabs')).toBeVisible();
  await page.locator('#brand-home').click();
  await expect(page.locator('#v-seance')).toBeVisible();

  // Toutes les routes historiques directes
  const routes = [
    ['#seance', '#v-seance'], ['#aujourdhui', '#v-seance'], ['#programme', '#v-programme'],
    ['#coach', '#v-coach'], ['#solfege', '#v-solfege'], ['#lecture', '#v-lecture'],
    ['#oreille', '#v-oreille'], ['#accords4', '#v-accords4'], ['#alkan', '#v-alkan'],
    ['#morceaux', '#v-morceaux'], ['#clavier', '#v-clavier'], ['#tempo', '#v-tempo'],
    ['#gauche', '#v-gauche'], ['#carnet', '#v-carnet'], ['#journal', '#v-journal'], ['#astuces', '#v-astuces'],
  ];
  for (const [hash, sel] of routes) {
    await page.goto('./' + hash);
    await expect(page.locator(sel), hash).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test('V80-8. Zero Data Loss : export v80 → effacement synthétique → restauration intégrale + restauration et fusion depuis sauvegarde v79', async ({ page }) => {
  await page.goto('./');
  // 1. Créer des données synthétiques représentatives v79 + v80
  await page.evaluate(async () => {
    // @ts-ignore
    await updateJournal(() => [
      { id: 'syn-1', ts: 1778000000000, date: '2026-05-10', piece: 'hymne', min: 30, pass: 'mesures 1 à 4', bpm: 64, feel: 4, note: 'Séance synthétique v80' },
    ]);
    // @ts-ignore
    S.rep = { hymne: { stage: 2, bpm: 64 } };
    // @ts-ignore
    S.coach = { hymne: { b: { 0: [0, 3, 4, 0] }, c: {}, d: { 0: 1 } } };
    // @ts-ignore
    S.solf.les = { sol: 10 };
    // @ts-ignore
    S.solf.lv = { sol: 2 };
    // @ts-ignore
    S.questions = { done: { pedales: true }, items: [{ id: 'u1', t: 'Question synthétique', done: false }], note: 'Notes libres avant le cours', noteU: 1778000001000 };
    // @ts-ignore
    S.prof = {
      cours: [
        { id: 'p-syn-2', date: '2026-05-11', next: '', notes: '', u: 1778000002500 },
        { id: 'p-syn-1', date: '2026-05-09', next: '2026-05-16', notes: 'Consigne synthétique du cours', u: 1778000002000 },
      ],
      obj: [{ id: 'p-obj-1', c: 'p-syn-1', piece: 'hymne', a: 1, b: 4, bpm: 68, asp: ['tempo'], t: 'Régulier', st: 0, ord: 1, ts: 1778000002000, vts: 0, u: 1778000002000 }],
    };
    // @ts-ignore
    S.ak = { op31: { s: 'ecouter', u: 1778000003000 } };
    // @ts-ignore
    S.dp = {
      week: ['piano', 'piano', 'sans', 'piano', 'sans', 'cours', 'piano'],
      blocks: { warmup: 'Accords C F G Am', piece: 'Étude synthétique', sight: 'Mesures 3 et 4', fun: 'Improvisation douce' },
      nop: 'ecoute',
      listen: [{ id: 'l-syn-1', t: 'Enregistrement synthétique A', u: 1778000004000 }],
      u: 1778000004000,
    };
    // @ts-ignore
    S.meta.a4 = 438.5;
    // @ts-ignore
    S.meta.bk = 'semaine';
    // @ts-ignore
    setNoms('both', true);
    // @ts-ignore
    saveLocal();
    // @ts-ignore
    renderAll();
  });

  // @ts-ignore
  const before = await page.evaluate(() => backupContent());

  // 2. Exporter une sauvegarde depuis le menu Plus
  await page.locator('#plus-btn').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#plus-bk-save').click()]);
  expect(download.suggestedFilename()).toBe('la-vestale-sauvegarde.json');
  const exportedBuf = fs.readFileSync(await download.path());

  // 3. Effacer uniquement les données synthétiques du contexte de test isolé
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  // @ts-ignore
  expect(await page.evaluate(() => S.seances.length)).toBe(0);
  // @ts-ignore
  expect(await page.evaluate(() => S.dp.listen.length)).toBe(0);

  // 4. Restaurer la sauvegarde via Plus › Importer
  await page.locator('#plus-btn').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser.setFiles({ name: 'la-vestale-sauvegarde.json', mimeType: 'application/json', buffer: exportedBuf });
  await expect(page.locator('#dlg')).toBeVisible();
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' })).toBeVisible();

  // 5-6. Comparaison intégrale avant / après restauration
  // @ts-ignore
  const after = await page.evaluate(() => backupContent());
  expect(after).toEqual(before);

  // 7. Tester restauration et fusion depuis une sauvegarde v79 (sans clé dp ni questions.note)
  const v79Backup = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-01T12:00:00.000Z',
    data: {
      seances: [{ id: 'v79-1', ts: 1777500000000, date: '2026-05-01', piece: 'fontaine', min: 25, pass: 'm. 1-2', bpm: 60, feel: 3, note: 'Import v79' }],
      rep: { fontaine: { stage: 1, bpm: 60 } },
      stats: { lecture: { 'sol:28': { ok: 12, ko: 1 } }, oreille: {} },
      questions: { done: {}, items: [{ id: 'qv79', t: 'Question v79', done: false }] },
      mine: [],
      coach: { fontaine: { b: { 0: [0, 2, 2, 0] }, c: {}, d: { 0: 1 } } },
      solf: { les: { fa: 9 }, best: {}, hist: [], w: {}, lv: { fa: 2 } },
      prof: { cours: [{ id: 'p-v79', date: '2026-04-28', next: '', notes: 'Cours v79', u: 1777000000000 }], obj: [] },
      ak: {},
      settings: { a4: 440, noms: 'fr', bk: 'seance' },
    },
  }));

  // 7a. Fusion v79 sur profil v80 existant : les données v79 s'ajoutent, S.dp local reste intact
  await page.locator('#plus-btn').click();
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser2.setFiles({ name: 'v79.json', mimeType: 'application/json', buffer: v79Backup });
  await page.locator('#dlg-ok').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.seances.length)).toBe(2);
  // @ts-ignore
  const merged = await page.evaluate(() => ({ ids: S.seances.map(s => s.id), dp: S.dp, qNote: S.questions.note, fa: S.solf.les.fa, cours: S.prof.cours.map(c => c.id) }));
  expect(merged.ids).toEqual(['syn-1', 'v79-1']);
  expect(merged.dp).toEqual(before.dp);
  expect(merged.qNote).toBe('Notes libres avant le cours');
  expect(merged.fa).toBe(9);
  expect(merged.cours).toEqual(['p-syn-2', 'p-syn-1', 'p-v79']);

  // 7b. Restauration v79 sur appareil vierge : valeurs v80 neutres par défaut, zéro erreur
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('#plus-btn').click();
  const [chooser3] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser3.setFiles({ name: 'v79.json', mimeType: 'application/json', buffer: v79Backup });
  await page.locator('#dlg-ok').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.seances.length)).toBe(1);
  // @ts-ignore
  const cleanV79 = await page.evaluate(() => ({ ids: S.seances.map(s => s.id), week: S.dp.week }));
  expect(cleanV79).toEqual({ ids: ['v79-1'], week: ['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano'] });
});

for (const vp of [{ name: 'iPhone 375x667', width: 375, height: 667 }, { name: 'iPhone 390x844', width: 390, height: 844 }]) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true });
    test(`V80-9. ergonomie mobile ${vp.width}×${vp.height} : zéro débordement horizontal, bandeau 7 jours complet, cibles tactiles ≥ 44 px`, async ({ page }) => {
      await page.goto('./');
      // Jour PIANO
      const checkOverflow = () => page.evaluate(w => {
        const days = [...document.querySelectorAll('#dp-strip .dp-day')];
        const daysFit = days.length === 7 && days.every(d => { const r = d.getBoundingClientRect(); return r.left >= 0 && r.right <= w + 0.5 && r.height >= 44; });
        const targets = ['#plus-btn', '#dp-week-btn', '#dp-start', ...document.querySelectorAll('.dp-pen')];
        const min44 = targets.every(t => {
          const el = typeof t === 'string' ? document.querySelector(t) : t;
          if (!el || el.hidden) return true;
          const r = el.getBoundingClientRect();
          return r.height >= 44 && r.width >= 44;
        });
        return { overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, daysFit, min44 };
      }, vp.width);

      expect(await checkOverflow()).toEqual({ overflow: 0, daysFit: true, min44: true });
      if (vp.height >= 844) {
        // En conditions normales sur 390×844, le bouton Commencer reste visible sans défilement
        const startBottom = await page.locator('#dp-start').evaluate(el => el.getBoundingClientRect().bottom);
        expect(startBottom).toBeLessThanOrEqual(vp.height);
      }

      // Modale Ma semaine : zéro débordement et boutons >= 44 px
      await page.locator('#dp-week-btn').tap();
      await expect(page.locator('#week-modal')).toBeVisible();
      const weekCheck = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        btns: [...document.querySelectorAll('#week-rows button')].every(b => b.getBoundingClientRect().height >= 44),
      }));
      expect(weekCheck).toEqual({ overflow: 0, btns: true });
      await page.locator('#week-done').tap();

      // Tiroir Plus : zéro débordement et liens >= 44 px
      await page.locator('#plus-btn').tap();
      await expect(page.locator('#plus-drawer')).toBeVisible();
      const plusCheck = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        links: [...document.querySelectorAll('#plus-drawer .drawer-link')].every(a => a.getBoundingClientRect().height >= 44),
      }));
      expect(plusCheck).toEqual({ overflow: 0, links: true });
      await page.locator('#plus-close').tap();
    });
  });
}

test('V80-10. fonctionnement hors-ligne sur Aujourd’hui avec service worker v80 (serveur réellement arrêté)', async ({ page }, testInfo) => {
  const port = testInfo.project.name === 'webkit' ? 4177 : 4176;
  const base = `http://localhost:${port}/`;
  const srv = spawn(process.execPath, ['tests/serve.js'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    await new Promise((ok, ko) => { srv.stdout.once('data', ok); srv.once('error', ko); });
    await page.goto(base + '#seance');
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload();
      await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    }
    const keys = await page.evaluate(() => caches.keys());
    expect(keys).toEqual([SW_VERSION]);
  } finally {
    srv.kill();
  }
  await new Promise(r => (srv.exitCode !== null || srv.signalCode !== null) ? r() : srv.once('exit', r));
  expect((await page.request.get(base).catch(e => e)) instanceof Error).toBe(true);

  // Rechargement hors ligne sur Aujourd'hui + séance démarrée et enregistrée hors ligne
  await page.reload();
  await expect(page.locator('#dp-title')).toHaveText('Aujourd’hui');
  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer')).toBeVisible();
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-week-count')).toHaveText('1/7 séances');

  // Menu Plus fonctionnel hors ligne
  await page.locator('#plus-btn').click();
  await page.locator('#plus-drawer a[data-plus-v="journal"]').click();
  await expect(page.locator('#v-journal')).toBeVisible();
  await expect(page.locator('#entries')).toContainText('Jour PIANO');
});

test('V80-11. Source de vérité DAYPLAN : modification des réglages, bascule SANS PIANO, import et rechargement pendant une séance active', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 15, 0, 0) }); // mercredi 13 mai 2026
  await page.goto('./');

  // 1. Démarrer Jour PIANO avec des libellés précis
  await page.locator('.dp-card[data-dp-block="piece"] .dp-pen').click();
  await page.locator('input[data-dp-in="piece"]').fill('Morceau démarré');
  await page.locator('input[data-dp-in="piece"]').press('Enter');
  await page.locator('.dp-card[data-dp-block="sight"] .dp-pen').click();
  await page.locator('input[data-dp-in="sight"]').fill('Mesures 1 et 2');
  await page.locator('input[data-dp-in="sight"]').press('Enter');
  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer')).toBeVisible();

  // Pendant la séance active, l'édition inline des cartes est verrouillée et les cartes affichent DAYPLAN figé
  await expect(page.locator('.dp-card[data-dp-block="piece"] .dp-pen')).toHaveCount(0);
  await expect(page.locator('.dp-card[data-dp-block="piece"] .dp-val-locked')).toHaveText('Morceau démarré');

  // Importer une sauvegarde plus récente pendant la séance active
  const importDuringRun = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-13T16:00:00.000Z',
    data: {
      seances: [],
      dp: {
        week: ['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano'],
        blocks: { warmup: 'Échauffement importé', piece: 'Morceau importé', sight: 'Mesures importées', fun: 'Plaisir importé' },
        nop: 'ecoute',
        listen: [{ id: 'l-imp-1', t: 'Écoute importée pendant séance', u: 1778700000000 }],
        u: new Date(2026, 4, 13, 16, 0, 0).getTime(),
      },
    },
  }));
  await page.locator('#plus-btn').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser.setFiles({ name: 'during-run.json', mimeType: 'application/json', buffer: importDuringRun });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' })).toBeVisible();

  // Même après l'import concurrent, les cartes de la séance active restent fidèles à DAYPLAN figé
  await expect(page.locator('.dp-card[data-dp-block="piece"] .dp-val-locked')).toHaveText('Morceau démarré');

  // Travailler jusqu'au bloc Déchiffrage (bloc 3) puis recharger et terminer : DAYPLAN fidèle à ce qui a été travaillé
  await page.clock.fastForward(1230_000); // 20 min 30 s -> 30 s travaillées sur Déchiffrage
  await page.reload();
  await expect(page.locator('#dp-timer')).toBeVisible();
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-timer')).toBeHidden();
  // @ts-ignore
  const firstEntry = await page.evaluate(() => S.seances[0]);
  expect(firstEntry.note).toContain('Jour PIANO · Morceau démarré');
  expect(firstEntry.min).toBe(21);
  expect(firstEntry.pass).toBe('Mesures 1 et 2');
  expect(firstEntry.pieceTitle).toBe('Morceau démarré');

  // 2. Jour SANS PIANO démarré en Solfège puis basculé sur Écoute active pendant la séance -> enregistre Solfège
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="sans"]').click();
  await page.locator('#week-done').click();
  await page.locator('#dp-nop-sel button[data-nop="solfege"]').click();
  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 1/1 · Solfège');
  await page.locator('#dp-nop-sel button[data-nop="ecoute"]').click();
  // La carte active reste alignée sur Solfège (DAYPLAN figé)
  await expect(page.locator('#dp-sans-card')).toContainText('Solfège');
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-timer')).toBeHidden();
  // @ts-ignore
  const sansEntry = await page.evaluate(() => S.seances[0]);
  expect(sansEntry.note).toContain('Jour SANS PIANO · Solfège');
  expect(sansEntry.pass).toBe('Solfège');
});

test('V80-12. Dates des cours (dpSelectedDateKey) : consultation/édition d’un cours passé, blocage cours futur, Commencer réservé au jour réel', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 10, 0, 0) }); // mercredi 13 mai 2026
  await page.goto('./');

  // Planning : lundi (11 mai, passé) = COURS, mardi (12 mai, passé) = SANS PIANO, mercredi (13 mai, aujourd'hui) = PIANO, vendredi (15 mai, futur) = COURS
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="1"] button[data-wtype="cours"]').click();
  await page.locator('#week-rows .week-row[data-wdow="2"] button[data-wtype="sans"]').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="piano"]').click();
  await page.locator('#week-rows .week-row[data-wdow="5"] button[data-wtype="cours"]').click();
  await page.locator('#week-done').click();

  // Jour réel (mercredi, PIANO) : bouton Commencer visible
  await expect(page.locator('#dp-start')).toBeVisible();

  // Autre journée du bandeau (mardi, SANS PIANO passé) : consultable, mais Commencer masqué
  await page.locator('#dp-strip button[data-dow="2"]').click();
  await expect(page.locator('#dp-sub')).toContainText('Mardi · Jour SANS PIANO');
  await expect(page.locator('#dp-start')).toBeHidden();

  // Jour COURS passé (lundi 11 mai) : enregistrement à la vraie date 2026-05-11 + consultation/modification sans doublon
  await page.locator('#dp-strip button[data-dow="1"]').click();
  await expect(page.locator('#dp-prof-text')).toBeEnabled();
  await expect(page.locator('#dp-prof-save')).toBeVisible();
  await page.locator('#dp-prof-text').fill('Compte rendu lundi version 1');
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('#dp-week-count')).toHaveText('1/7 séances');
  // Modifier le même cours passé après un aller-retour : reste une seule entrée datée 2026-05-11
  await page.locator('#dp-strip button[data-dow="3"]').click();
  await page.locator('#dp-strip button[data-dow="1"]').click();
  await expect(page.locator('#dp-prof-text')).toHaveValue('Compte rendu lundi version 1');
  await page.locator('#dp-prof-text').fill('Compte rendu lundi corrigé');
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');
  // @ts-ignore
  const pastCourses = await page.evaluate(() => S.prof.cours.map(c => ({ date: c.date, notes: c.notes })));
  expect(pastCourses).toEqual([{ date: '2026-05-11', notes: 'Compte rendu lundi corrigé' }]);

  // Jour COURS futur (vendredi 15 mai) : saisie après cours interdite, questions préparatoires toujours éditables
  await page.locator('#dp-strip button[data-dow="5"]').click();
  await expect(page.locator('#dp-prof-text')).toBeDisabled();
  await expect(page.locator('#dp-prof-save')).toHaveCount(0);
  await expect(page.locator('#dp-prof-status')).toContainText('Disponible le vendredi 15 mai');
  // Même un appel direct à dpSaveProfNote() ne crée aucun cours futur
  // @ts-ignore
  await page.evaluate(() => dpSaveProfNote(false, true));
  // @ts-ignore
  expect(await page.evaluate(() => S.prof.cours.some(c => c.date === '2026-05-15'))).toBe(false);
  // Questions préparatoires préservées et éditables même pour un cours futur
  await page.locator('#dp-q-text').fill('Question préparée pour vendredi');
  await page.locator('#dp-q-save').click();
  await page.reload();
  await page.locator('#dp-strip button[data-dow="5"]').click();
  await expect(page.locator('#dp-q-text')).toHaveValue('Question préparée pour vendredi');

  // Revenir à aujourd'hui (mercredi) : Commencer réapparaît et affiche les consignes du cours de lundi
  await page.locator('#dp-back-today').click();
  await expect(page.locator('#dp-start')).toBeVisible();
  await expect(page.locator('#dp-prof-box')).toContainText('Compte rendu lundi corrigé');
});

test('V80-13. Fusion des listes personnelles d’écoute (S.dp.listen) : aucune disparition silencieuse entre sauvegardes', async ({ page }) => {
  await page.goto('./');
  // Appareil A : 2 éléments (dont un partagé plus ancien)
  await page.evaluate(() => {
    // @ts-ignore
    S.dp = {
      week: ['piano', 'sans', 'piano', 'sans', 'cours', 'piano', 'piano'],
      blocks: { warmup: 'A1', piece: 'A2', sight: 'A3', fun: 'A4' },
      nop: 'ecoute',
      listen: [
        { id: 'l-a1', t: 'Œuvre appareil A uniquement', u: 1778000001000 },
        { id: 'l-shared', t: 'Œuvre partagée (ancienne version)', u: 1778000002000 },
      ],
      u: 1778000002000,
    };
    // @ts-ignore
    saveLocal();
    // @ts-ignore
    renderAll();
  });

  // Sauvegarde de l'appareil B : 1 nouvel élément + version plus récente de l'élément partagé + dp.u plus récent
  const backupB = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-12T10:00:00.000Z',
    data: {
      seances: [],
      dp: {
        week: ['piano', 'sans', 'piano', 'sans', 'cours', 'piano', 'piano'],
        blocks: { warmup: 'B1', piece: 'B2', sight: 'B3', fun: 'B4' },
        nop: 'ecoute',
        listen: [
          { id: 'l-shared', t: 'Œuvre partagée (version mise à jour)', u: 1778000005000 },
          { id: 'l-b1', t: 'Œuvre appareil B uniquement', u: 1778000006000 },
        ],
        u: 1778000006000,
      },
    },
  }));

  await page.locator('#plus-btn').click();
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser.setFiles({ name: 'device-b.json', mimeType: 'application/json', buffer: backupB });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' })).toBeVisible();

  // Les 3 éléments doivent être présents : A conservé, shared mis à jour, B ajouté
  // @ts-ignore
  const listen = await page.evaluate(() => S.dp.listen);
  expect(listen).toEqual([
    { id: 'l-a1', t: 'Œuvre appareil A uniquement', u: 1778000001000 },
    { id: 'l-shared', t: 'Œuvre partagée (version mise à jour)', u: 1778000005000 },
    { id: 'l-b1', t: 'Œuvre appareil B uniquement', u: 1778000006000 },
  ]);

  // Une seconde fusion depuis un appareil C ayant listen: [] (mais dp.u encore plus récent) ne doit jamais vider listen
  const backupC = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-13T10:00:00.000Z',
    data: {
      seances: [],
      dp: {
        week: ['piano', 'piano', 'piano', 'piano', 'cours', 'piano', 'piano'],
        blocks: { warmup: 'C1', piece: 'C2', sight: 'C3', fun: 'C4' },
        nop: 'solfege',
        listen: [],
        u: 1778000009000,
      },
    },
  }));
  await page.locator('#plus-btn').click();
  const [chooser2] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser2.setFiles({ name: 'device-c.json', mimeType: 'application/json', buffer: backupC });
  await page.locator('#dlg-ok').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.dp.blocks.warmup)).toBe('C1');
  // @ts-ignore
  const listenAfterC = await page.evaluate(() => S.dp.listen);
  expect(listenAfterC).toHaveLength(3);
  expect(listenAfterC.map(x => x.id)).toEqual(['l-a1', 'l-shared', 'l-b1']);

  // Fusion dépassant 200 éléments (120 locaux + 120 importés = 240) : aucune troncature silencieuse, puis export → effacement → restauration
  await page.evaluate(() => {
    // @ts-ignore
    S.dp.listen = Array.from({ length: 120 }, (_, i) => ({ id: `la-${i}`, t: `Écoute locale ${i}`, u: 1778100000000 + i }));
    // @ts-ignore
    S.dp.u = 1778100000500;
    // @ts-ignore
    saveLocal();
  });
  const backup240 = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-14T10:00:00.000Z',
    data: {
      seances: [],
      dp: {
        week: ['piano', 'piano', 'piano', 'piano', 'cours', 'piano', 'piano'],
        blocks: { warmup: 'C1', piece: 'C2', sight: 'C3', fun: 'C4' },
        nop: 'ecoute',
        listen: Array.from({ length: 120 }, (_, i) => ({ id: `lb-${i}`, t: `Écoute distante ${i}`, u: 1778200000000 + i })),
        u: 1778200000500,
      },
    },
  }));
  await page.locator('#plus-btn').click();
  const [chooser3] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser3.setFiles({ name: 'merge-240.json', mimeType: 'application/json', buffer: backup240 });
  await page.locator('#dlg-ok').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.dp.listen.length)).toBe(240);
  // Export, effacement synthétique, restauration : les 240 éléments reviennent intacts
  await page.locator('#plus-btn').click();
  const [dl240] = await Promise.all([page.waitForEvent('download'), page.locator('#plus-bk-save').click()]);
  const buf240 = fs.readFileSync(await dl240.path());
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.locator('#plus-btn').click();
  const [chooser4] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser4.setFiles({ name: 'la-vestale-sauvegarde.json', mimeType: 'application/json', buffer: buf240 });
  await page.locator('#dlg-ok').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.dp.listen.length)).toBe(240);

  // Import dépassant 1 000 éléments après fusion (240 locaux + 800 distants = 1 040) : refusé avant toute mutation
  const backupOver1000 = Buffer.from(JSON.stringify({
    app: 'la-vestale',
    version: 1,
    exported: '2026-05-15T10:00:00.000Z',
    data: {
      seances: [{ id: 'should-not-import', ts: 1778300000000, date: '2026-05-15', piece: 'libre', min: 15, pass: '', bpm: null, feel: 3, note: 'Ne doit pas être importée' }],
      dp: {
        week: ['cours', 'cours', 'cours', 'cours', 'cours', 'cours', 'cours'],
        blocks: { warmup: 'X', piece: 'X', sight: 'X', fun: 'X' },
        nop: 'solfege',
        listen: Array.from({ length: 800 }, (_, i) => ({ id: `lo-${i}`, t: `Écoute excédentaire ${i}`, u: 1778300000000 + i })),
        u: 1778300000500,
      },
    },
  }));
  await page.locator('#plus-btn').click();
  const [chooser5] = await Promise.all([page.waitForEvent('filechooser'), page.locator('#plus-bk-imp').click()]);
  await chooser5.setFiles({ name: 'over-1000.json', mimeType: 'application/json', buffer: backupOver1000 });
  await expect(page.locator('.toast', { hasText: 'import refusé sans modification' })).toBeVisible();
  await expect(page.locator('#dlg')).toBeHidden();
  // Aucune mutation : toujours exactement 240 éléments, 0 séance importée, blocs inchangés
  // @ts-ignore
  const unchanged = await page.evaluate(() => ({ listenLen: S.dp.listen.length, seances: S.seances.length, warmup: S.dp.blocks.warmup }));
  expect(unchanged).toEqual({ listenLen: 240, seances: 0, warmup: 'C1' });
});
