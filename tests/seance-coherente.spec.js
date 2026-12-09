// @ts-check
// Aujourd'hui : un seul morceau du jour. Le titre du plan, le sélecteur « Morceau de ta séance du jour »,
// le programme de 30 min et la carte « Travailler un morceau » montrent le même morceau.
// Le dernier morceau travaillé au Coach, s'il est différent, se propose à part (« Reprendre … »).
const { test, expect } = require('@playwright/test');

const MERCREDI = new Date('2026-12-09T10:00:00');   // plan : Cancan, tout détaché
const LUNDI = new Date('2026-12-07T10:00:00');      // plan : À la claire fontaine
const SAMEDI = new Date('2026-12-12T10:00:00');     // plan : Orientale (pas de partition dans l'app)

/** Une progression déjà là : Les 4 accords travaillés au Coach en dernier, Hymne arrêté à la mesure 8. */
const avecProgression = page => page.addInitScript(() => {
  if (localStorage.getItem('vestale-studio-v1')) return;
  localStorage.setItem('vestale-studio-v1', JSON.stringify({
    seances: [], rep: { hymne: { stage: 0, m: 7 } },
    coach: { q4do: { b: { 0: [1, 1, 1, 0] }, c: {}, t: Date.parse('2026-12-08T18:00:00') },
             hymne: { b: { 7: [1, 0, 1, 0] }, c: {}, t: Date.parse('2026-12-07T18:00:00') } },
  }));
});

const programme = page => page.locator('#blocks li').allTextContents();

test('SC1. mercredi : Cancan partout, du titre à la carte « Travailler un morceau »', async ({ page }) => {
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#seance');
  await expect(page.locator('#today-title')).toHaveText('Cancan, tout détaché');
  await expect(page.locator('#today-piece')).toHaveValue('');
  await expect(page.locator('#today-piece option').first()).toHaveText('Auto · Cancan (travail préparatoire)');
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  await expect(page.locator('#wk-resume')).toBeHidden();
  const blocs = (await programme(page)).join(' ');
  expect(blocs).toContain('Cancan');
  expect(blocs).not.toContain('Hymne');
});

test('SC2. mercredi, avec une progression ailleurs : Cancan reste le morceau du jour, l\'autre se propose en « Reprendre »', async ({ page }) => {
  await avecProgression(page);
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#seance');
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
});

test('SC3. lundi : À la claire fontaine partout (et plus l\'Hymne par défaut)', async ({ page }) => {
  await page.clock.setFixedTime(LUNDI);
  await page.goto('./#seance');
  await expect(page.locator('#today-title')).toHaveText('À la claire fontaine');
  await expect(page.locator('#today-piece option').first()).toHaveText('Auto · À la claire fontaine');
  await expect(page.locator('#wk-piece')).toHaveValue('fontaine');
  expect((await programme(page)).join(' ')).toContain('À la claire fontaine');
});

test('SC4. samedi (morceau du plan absent de l\'app) : le dernier travaillé au Coach, partout', async ({ page }) => {
  await avecProgression(page);
  await page.clock.setFixedTime(SAMEDI);
  await page.goto('./#seance');
  await expect(page.locator('#today-piece option').first()).toHaveText('Auto · Les 4 accords en Do (I V vi IV)');
  await expect(page.locator('#wk-piece')).toHaveValue('q4do');
  await expect(page.locator('#wk-resume')).toBeHidden();
});

test('SC5. un choix manuel du morceau du jour emmène la carte « Travailler un morceau » et le programme', async ({ page }) => {
  await page.clock.setFixedTime(MERCREDI);
  await page.goto('./#seance');
  await page.locator('#today-piece').selectOption('hymne');
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  expect((await programme(page)).join(' ')).toContain('Hymne à la joie');
  await page.reload();
  await expect(page.locator('#today-piece')).toHaveValue('hymne');
  await expect(page.locator('#wk-piece')).toHaveValue('hymne');
  // Retour au mode automatique : Cancan revient partout.
  await page.locator('#today-piece').selectOption('');
  await expect(page.locator('#wk-piece')).toHaveValue('cancan');
  expect((await programme(page)).join(' ')).toContain('Cancan');
});
