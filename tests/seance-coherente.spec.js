// @ts-check
// Aujourd'hui (v79 consolidée) : programme pédagogique hebdomadaire PLAN préservé, source de vérité unique
// (coachFocus + nextPracticeBars + sessionPractice) pour l'accueil, le sélecteur, les 3 formats de séance (15/30/35 min),
// le bouton Coach et la carte « Travailler un morceau », avec distinction explicite entre PLAN et choix manuel,
// consignes du prof, reprise après interruption et mode « Depuis le début » quand le morceau est entièrement déchiffré.
const { test, expect } = require('@playwright/test');
const { attendreStable } = require('./stable');

const LUNDI = new Date('2026-12-07T10:00:00');      // plan : À la claire fontaine (partition dans l'app)
const MARDI = new Date('2026-12-08T10:00:00');      // plan : Accords C, F, G, Am → Hymne à la joie
const MERCREDI = new Date('2026-12-09T10:00:00');   // plan : Cancan, tout détaché → Cancan
const JEUDI = new Date('2026-12-10T10:00:00');      // plan : Divertissement en croches (hors app)
const VENDREDI = new Date('2026-12-11T10:00:00');   // plan : Jour de cours (15 min, Questions pour le cours) → Fontaine
const SAMEDI = new Date('2026-12-12T10:00:00');     // plan : Orientale (hors app)
const DIMANCHE = new Date('2026-12-13T10:00:00');   // plan : Tambourin, Poney ou Chant modal (hors app)

const LS = 'vestale-studio-v1';

/** Une progression déjà là : Les 4 accords travaillés au Coach en dernier, Hymne arrêté à la mesure 8. */
const avecProgression = page => page.addInitScript(key => {
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key, JSON.stringify({
    seances: [], rep: { hymne: { stage: 0, m: 7 } },
    coach: {
      q4do: { b: { 0: [1, 1, 1, 0] }, c: {}, t: Date.parse('2026-12-08T18:00:00') },
      hymne: { b: { 7: [1, 0, 1, 0] }, c: {}, t: Date.parse('2026-12-07T18:00:00') },
    },
  }));
}, LS);

const programme = page => page.locator('#blocks li').allTextContents();

test('SC1. mercredi : Cancan partout, du titre à la carte « Travailler un morceau » et au bouton Coach', async ({ page }) => {
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#programme');
  await expect(page.locator('#today-title')).toHaveText('Cancan, tout détaché');
  await expect(page.locator('#today-focus')).toHaveText('Séance du jour : Cancan (travail préparatoire) · mesures 1 et 2');
  await expect(page.locator('#today-piece')).toHaveValue('');
  await expect(page.locator('#today-piece option').first()).toHaveText('Auto · Cancan (travail préparatoire)');
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  await expect(page.locator('#wk-resume')).toBeHidden();
  const blocs = (await programme(page)).join(' ');
  expect(blocs).toContain('Cancan (travail préparatoire) : mesures 1 et 2');
  expect(blocs).not.toContain('Hymne');
  await page.locator('#today-actions a', { hasText: 'Travailler au Coach' }).click();
  await attendreStable(page);
  await expect(page).toHaveURL(/#coach$/);
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 1/16');
  await expect(page.locator('#wk-span button[data-n="2"]')).toHaveClass(/\bon\b/);
});

test('SC2. mercredi, avec une progression ailleurs : Cancan reste le morceau du jour, l’autre se propose en « Reprendre »', async ({ page }) => {
  await avecProgression(page);
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#programme');
  await expect(page.locator('#today-piece option').first()).toContainText('Cancan');
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  const reprendre = page.locator('#wk-resume');
  await expect(reprendre).toBeVisible();
  await expect(reprendre).toHaveText('↩ Reprendre Les 4 accords en Do (I V vi IV) · mesure 1');
  await reprendre.click();
  await expect(page.locator('#wk-piece')).toHaveValue('q4do');
  await expect(reprendre).toBeHidden();
  // Le morceau du jour, lui, ne change pas : il faut un choix explicite dans le sélecteur.
  await expect(page.locator('#today-piece option').first()).toContainText('Cancan');
  await expect(page.locator('#today-focus')).toContainText('Cancan');
});

test('SC3. les 7 jours de la semaine : PLAN préservé et cohérence partout (dont vendredi 15 min et Questions pour le cours)', async ({ page }) => {
  await avecProgression(page);
  const jours = [
    { date: LUNDI, titre: 'À la claire fontaine', focus: 'Séance du jour : À la claire fontaine · mesures 1 et 2', piece: 'fontaine', lien: 'Mélodie pas à pas', min: 30 },
    { date: MARDI, titre: 'Accords C, F, G, Am', focus: 'Séance du jour : Hymne à la joie · mesures 1 et 2', piece: 'hymne', lien: 'Accords', min: 30 },
    { date: MERCREDI, titre: 'Cancan, tout détaché', focus: 'Séance du jour : Cancan (travail préparatoire) · mesures 1 et 2', piece: 'cancan', lien: 'Métronome', min: 30 },
    { date: JEUDI, titre: 'Divertissement en croches', focus: 'Séance du jour (reprise auto) : Les 4 accords en Do (I V vi IV) · mesures 1 et 2', piece: 'q4do', lien: 'Métronome croches', min: 30 },
    { date: VENDREDI, titre: 'Jour de cours', focus: 'Séance du jour : À la claire fontaine · mesures 1 et 2', piece: 'fontaine', lien: 'Questions pour le cours', min: 15 },
    { date: SAMEDI, titre: 'Orientale', focus: 'Séance du jour (reprise auto) : Les 4 accords en Do (I V vi IV) · mesures 1 et 2', piece: 'q4do', lien: 'Morceaux', min: 30 },
    { date: DIMANCHE, titre: 'Tambourin, Poney ou Chant modal', focus: 'Séance du jour (reprise auto) : Les 4 accords en Do (I V vi IV) · mesures 1 et 2', piece: 'q4do', lien: 'Métronome', min: 30 },
  ];
  for (let i = 0; i < jours.length; i++) {
    const j = jours[i];
    await page.clock.setFixedTime(j.date);
    if (i === 0) await page.goto('./#programme'); else await page.reload();
    await expect(page.locator('#today-title')).toHaveText(j.titre);
    await expect(page.locator('#today-focus')).toHaveText(j.focus);
    await expect(page.locator('#wk-piece')).toHaveValue(j.piece);
    await expect(page.locator('#go-seance')).toContainText(`${j.min} min`);
    await expect(page.locator('#today-actions a', { hasText: 'Travailler au Coach' })).toHaveCount(1);
    await expect(page.locator('#today-actions a', { hasText: j.lien })).toBeVisible();
    const blocPassage = j.min === 15 ? page.locator('#blocks li', { hasText: 'Un passage' }) : page.locator('#blocks li', { hasText: 'Déchiffrer 2 mesures' });
    await expect(blocPassage).toContainText('mesures 1 et 2');
  }
  // Vendredi : le bouton « Questions pour le cours » ouvre la liste des questions du Journal.
  await page.clock.setFixedTime(VENDREDI);
  await page.reload();
  await page.locator('#today-actions a', { hasText: 'Questions pour le cours' }).click();
  await attendreStable(page);
  await expect(page).toHaveURL(/#journal$/);
  await expect(page.locator('#v-journal')).toBeVisible();
  await expect(page.locator('#q-list')).toBeVisible();
});

test('SC4. distinction explicite entre programme du jour (PLAN) et choix manuel ; appliqué aux 3 formats et gardé au rechargement', async ({ page }) => {
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#programme');
  await page.locator('#today-piece').selectOption('hymne');
  // Le programme pédagogique du mercredi reste visible, tandis que le choix personnel est explicite.
  await expect(page.locator('#today-title')).toHaveText('Cancan, tout détaché');
  await expect(page.locator('#today-focus')).toHaveText('Ton choix : Hymne à la joie · mesures 1 et 2');
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  for (const [fmt, titre] of [['jour', 'Déchiffrer 2 mesures'], ['court', 'Un passage'], ['std', 'Passage difficile']]) {
    await page.locator(`#fmt button[data-f="${fmt}"]`).click();
    await expect(page.locator('#blocks li', { hasText: titre })).toContainText('Hymne à la joie : mesures 1 et 2');
  }
  await page.locator('#fmt button[data-f="jour"]').click();
  await page.reload();
  await expect(page.locator('#today-piece')).toHaveValue('hymne');
  await expect(page.locator('#today-focus')).toHaveText('Ton choix : Hymne à la joie · mesures 1 et 2');
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  await page.locator('#today-actions a', { hasText: 'Travailler au Coach' }).click();
  await attendreStable(page);
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 1/16');
  // Retour au mode automatique : Cancan revient partout.
  await page.goto('./#programme');
  await page.locator('#today-piece').selectOption('');
  await expect(page.locator('#today-focus')).toHaveText('Séance du jour : Cancan (travail préparatoire) · mesures 1 et 2');
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  expect((await programme(page)).join(' ')).toContain('Cancan');
});

test('SC5. consigne du professeur : prime sur le plan du jour dans tous les formats, mais un choix manuel reste respecté', async ({ page }) => {
  await page.clock.setFixedTime(MERCREDI);
  await page.addInitScript(key => {
    if (localStorage.getItem(key)) return;
    localStorage.setItem(key, JSON.stringify({
      prof: {
        cours: [{ id: 'c1', date: '2026-12-04', next: '2026-12-11', notes: '', u: 1 }],
        obj: [{ id: 'g1', c: 'c1', piece: 'gurlitt', a: 3, b: 4, bpm: 72, asp: ['rythme'], t: 'Tenir les rondes', st: 0, ord: 0, ts: 1, vts: 0, u: 1 }],
      },
    }));
  }, LS);
  await page.goto('./#programme');
  await expect(page.locator('#today-title')).toHaveText('Cancan, tout détaché');
  await expect(page.locator('#today-piece option').first()).toHaveText('Consigne du prof (Deux études — Gurlitt)');
  await expect(page.locator('#today-focus')).toHaveText('Consigne du prof : Deux études — Gurlitt · mesures 1 et 2');
  await expect(page.locator('#wk-piece')).toHaveValue('gurlitt');
  await expect(page.locator('#blocks li', { hasText: 'Consigne du prof' })).toContainText('Deux études — Gurlitt : mesures 3 à 4');
  for (const [fmt, titre] of [['court', 'Un passage'], ['std', 'Passage difficile']]) {
    await page.locator(`#fmt button[data-f="${fmt}"]`).click();
    const bloc = page.locator('#blocks li', { hasText: titre });
    await expect(bloc).toContainText('Deux études — Gurlitt : mesures 1 et 2');
    await expect(bloc).toContainText('Consigne du prof');
  }
  // Un choix manuel passe ensuite devant la consigne.
  await page.locator('#today-piece').selectOption('hymne');
  await expect(page.locator('#today-focus')).toHaveText('Ton choix : Hymne à la joie · mesures 1 et 2');
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
});

test('SC6. avancement des mesures : 2 mesures, dernière mesure seule, puis « morceau en entier » en mode Depuis le début', async ({ page }) => {
  await page.clock.setFixedTime(MARDI);
  // 1) Mesures 1 et 2 déchiffrées → propose mesures 3 et 4 (empan 2 mesures)
  await page.goto('./#programme');
  await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ coach: { hymne: { d: { 0: 1, 1: 1 } } } })), LS);
  await page.reload();
  await expect(page.locator('#today-focus')).toHaveText('Séance du jour : Hymne à la joie · mesures 3 et 4');
  await expect(page.locator('#blocks li', { hasText: 'Déchiffrer 2 mesures' })).toContainText('Hymne à la joie : mesures 3 et 4');
  await page.locator('#today-actions a', { hasText: 'Travailler au Coach' }).click();
  await attendreStable(page);
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 3/16');
  await expect(page.locator('#wk-span button[data-n="2"]')).toHaveClass(/\bon\b/);

  // 2) Mesures 1 à 15 déchiffrées → propose la dernière mesure seule (empan 1 mesure)
  await page.goto('./#programme');
  await page.evaluate(key => {
    const d = {}; for (let i = 0; i < 15; i++) d[i] = 1;
    localStorage.setItem(key, JSON.stringify({ coach: { hymne: { d } } }));
  }, LS);
  await page.reload();
  await expect(page.locator('#today-focus')).toHaveText('Séance du jour : Hymne à la joie · mesure 16');
  await expect(page.locator('#blocks li', { hasText: 'Déchiffrer 1 mesure' })).toContainText('Hymne à la joie : mesure 16');
  await page.locator('#today-actions a', { hasText: 'Travailler au Coach' }).click();
  await attendreStable(page);
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 16/16');
  await expect(page.locator('#wk-span button[data-n="1"]')).toHaveClass(/\bon\b/);

  // 3) Toutes les 16 mesures déchiffrées → « morceau en entier » ouvre le Coach en mode « Depuis le début » (1 → 16)
  await page.goto('./#programme');
  await page.evaluate(key => {
    const d = {}; for (let i = 0; i < 16; i++) d[i] = 1;
    localStorage.setItem(key, JSON.stringify({ coach: { hymne: { d } } }));
  }, LS);
  await page.reload();
  await expect(page.locator('#today-focus')).toHaveText('Séance du jour : Hymne à la joie · morceau en entier');
  await expect(page.locator('#blocks li', { hasText: 'Enchaîner' })).toContainText('Hymne à la joie : morceau en entier');
  await page.locator('#today-actions a', { hasText: 'Travailler au Coach' }).click();
  await attendreStable(page);
  await expect(page.locator('#wk-span button[data-n="0"]')).toHaveClass(/\bon\b/);
  await expect(page.locator('#wk-play')).toHaveText('Écouter 1 → 16');
  await expect(page.locator('#wk-thru')).toBeVisible();
  await expect(page.locator('#wk-thru')).toHaveText('🎤 Rejouer 1 → 16 au micro');
});

for (const cfg of [
  { fmt: 'court', duree: '15 min', bloc2: '2/3 · Un passage' },
  { fmt: 'jour', duree: '30 min', bloc2: '2/5 · Déchiffrer 2 mesures' },
  { fmt: 'std', duree: '35 min', bloc2: '2/4 · Passage difficile' },
]) {
  test(`SC7 (${cfg.duree}). reprise après interruption et rechargement garde la séance figée même si le prochain morceau change`, async ({ page }) => {
    await page.clock.install({ time: VENDREDI });
    await page.goto('./#programme');
    await page.locator(`#fmt button[data-f="${cfg.fmt}"]`).click();
    await page.locator('#today-piece').selectOption('cancan');
    await page.locator('#t-start').click();
    await page.locator('#t-skip').click();
    await page.clock.fastForward(45_000);
    await page.locator('#t-start').click();                                      // pause (sauvegarde)
    await expect(page.locator('#today-piece-label')).toHaveText('Morceau de la prochaine séance');
    await page.locator('#today-piece').selectOption('hymne');                    // change le prochain morceau
    await expect(page.locator('#today-focus')).toHaveText('Séance en cours : Cancan (travail préparatoire) · mesures 1 et 2');

    await page.reload();
    await expect(page.locator('#fmt button[aria-pressed="true"]')).toContainText(cfg.duree);
    await expect(page.locator('#rb-t')).toHaveText(cfg.bloc2);
    await expect(page.locator('#rb-sub')).toContainText('Cancan');
    await expect(page.locator('#today-focus')).toHaveText('Séance en cours : Cancan (travail préparatoire) · mesures 1 et 2');
    await expect(page.locator('#today-piece-label')).toHaveText('Morceau de la prochaine séance');
    await expect(page.locator('#wk-piece')).toHaveValue('cancan');

    await page.locator('#t-end').click();
    await expect(page.locator('#logform')).toBeVisible();
    await expect(page.locator('#f-piece')).toHaveValue('cancan');
    // Une fois la séance terminée, l'accueil bascule sur le morceau choisi pour la suivante.
    await expect(page.locator('#today-piece-label')).toHaveText('Morceau de ta séance du jour');
    await expect(page.locator('#today-focus')).toHaveText('Ton choix : Hymne à la joie · mesures 1 et 2');
    await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  });
}

test.describe('sur iPhone (375×667)', () => {
  test.use({ viewport: { width: 375, height: 667 }, hasTouch: true });
  test('SC8. accueil vendredi et lundi sans débordement horizontal, avec focus, boutons et Reprendre', async ({ page }) => {
    await avecProgression(page);
    for (let i = 0; i < 2; i++) {
      await page.clock.setFixedTime(i === 0 ? VENDREDI : LUNDI);
      if (i === 0) await page.goto('./#programme'); else await page.reload();
      await expect(page.locator('#today-focus')).toBeVisible();
      await expect(page.locator('#wk-resume')).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow).toBe(0);
    }
  });
});
