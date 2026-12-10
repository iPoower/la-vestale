// @ts-check
// Barre de séance guidée : un toucher n'est jamais perdu.
// La barre est redessinée toutes les 500 ms. Si ce rafraîchissement réécrit le texte d'un bouton entre l'appui et le
// relâchement, Safari (WebKit) annule le clic : « Suivant », « Pause » ou « Terminer » restaient sans effet.
// Chaque cas appuie, laisse passer un rafraîchissement de la barre, puis relâche.
const { test, expect } = require('@playwright/test');
const { attendreStable } = require('./stable');

/** Appui long sur un bouton pendant qu'un rafraîchissement de la barre a lieu. */
async function pressDuringTick(page, sel) {
  const b = await page.locator(sel).boundingBox();
  if (!b) throw new Error('bouton invisible : ' + sel);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.clock.runFor(600);                                                  // au moins un tick (500 ms)
  await page.mouse.up();
  await page.clock.runFor(100);
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-25T10:00:00') });          // un mercredi
  await page.goto('./#programme');
  await page.locator('#go-seance').click();
  await page.clock.runFor(200);
  await expect(page.locator('#rb-t')).toHaveText(/^1\/\d · /);
});

test('TB1. « Suivant › » passe à l’étape 2 même si la barre se rafraîchit pendant l’appui', async ({ page }) => {
  await pressDuringTick(page, '#rb-next');
  await expect(page.locator('#rb-t')).toHaveText(/^2\/\d · /);
});

test('TB2. « Pause » met en pause même si la barre se rafraîchit pendant l’appui', async ({ page }) => {
  await pressDuringTick(page, '#rb-pause');
  await expect(page.locator('#rb-pause')).toHaveText('▶');
  await expect(page.locator('#rb-pause')).toHaveAttribute('aria-label', 'Reprendre');
  await pressDuringTick(page, '#rb-pause');
  await expect(page.locator('#rb-pause')).toHaveText('❚❚');
});

test('TB3. « Terminer » ouvre le bilan même si la barre se rafraîchit pendant l’appui', async ({ page }) => {
  for (let i = 0; i < 8 && (await page.locator('#rb-next').textContent()) !== 'Terminer'; i++) {
    await page.locator('#rb-next').click();
    await page.clock.runFor(200);
  }
  await expect(page.locator('#rb-next')).toHaveText('Terminer');
  await pressDuringTick(page, '#rb-next');
  await page.clock.runFor(300);
  await expect(page.locator('#logform')).toBeVisible();
});

test('TB4. la barre suit toujours le temps et la consigne (rien n’est figé)', async ({ page }) => {
  const c0 = await page.locator('#rb-c').textContent();
  await page.clock.runFor(61 * 1000);
  await expect(page.locator('#rb-c')).not.toHaveText(c0 || '');
  // Les deux décomptes lus au même instant : identiques.
  const [rb, tc] = await page.evaluate(() => [document.getElementById('rb-c')?.textContent, document.getElementById('t-clock')?.textContent]);
  expect(tc).toBe(rb);
  await page.clock.fastForward(30 * 60 * 1000);                                  // bloc dépassé
  await page.clock.runFor(600);
  await expect(page.locator('#rb-sub')).toContainText('Temps écoulé');
  await expect(page.locator('#rb-next')).toHaveClass(/due/);
});

test('TB5. après « Suivant », la barre et la page bougent encore un peu plus tard ; attendreStable attend qu’elles soient en place', async ({ page }) => {
  const pos = () => page.evaluate(() => [scrollY, Math.round(document.getElementById('rb-next').getBoundingClientRect().top)].join('/'));
  for (let i = 0; i < 4 && (await page.locator('#rb-next').textContent()) !== 'Terminer'; i++) {
    await page.locator('#rb-next').click();
    await attendreStable(page);
    const p0 = await pos();
    await page.waitForTimeout(500);                                                // plus que la plus longue chaîne de minuteurs
    expect(await pos()).toBe(p0);
  }
});

