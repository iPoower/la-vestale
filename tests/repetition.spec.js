// @ts-check
// Répétition (Plus › Tempo) : la grille d'Il y a ton sourire, mesure par mesure, calée sur le clic.
// Œuvre protégée : l'app ne contient que les noms d'accords ; les repères sont saisis par l'élève et restent sur l'appareil.
const { test, expect } = require('@playwright/test');
const { aller } = require('./aller');

/** Compte les clics du métronome par sorte (acc, beat, sub). @param {import('@playwright/test').Page} page */
async function compterClics(page) {
  await page.evaluate(() => {
    // @ts-ignore
    window.__k = { acc: 0, beat: 0, sub: 0 }; if (window.__o) return;                // compteur remis à zéro, un seul enrobage
    const o = window.__o = window.click; window.click = function (t, kind, d) { window.__k[kind]++; return o.call(this, t, kind, d); };
  });
}

test('R1. la grille : 69 mesures numérotées comme la feuille, une ligne par tour, croches dès la mesure 58, accords seulement', async ({ page }) => {
  await page.goto('./#seance');
  await aller(page, 'tempo');
  const card = page.locator('#rp-card');
  await expect(card.locator('#rp-piece')).toHaveValue('sourire');
  const m = card.locator('#rp-grid .rp-m');
  await expect(m).toHaveCount(69);
  await expect(m.nth(0)).toHaveText('1Em');
  await expect(m.nth(1)).toHaveClass(/brk/);                                        // mesure 2 : début du premier tour Em C G D
  expect(await m.evaluateAll(b => b.slice(1, 5).map(x => x.getBoundingClientRect().top))).toEqual(Array(4).fill(await m.nth(1).evaluate(x => x.getBoundingClientRect().top)));
  await expect(m.nth(68)).toHaveText('69D');                                        // fin sur D
  await expect(card.locator('#rp-grid .rp-m.cro')).toHaveCount(12);                 // mesures 58 à 69
  await expect(m.nth(57)).toHaveClass(/cro/);
  await expect(m.nth(56)).not.toHaveClass(/cro/);
  await expect(card.locator('#rp-grid .rp-m.cue')).toHaveCount(0);                  // aucun repère livré avec l'app
  await expect(card.locator('#rp-note')).toContainText('80');
  await expect(card.locator('#rp-cro')).toHaveText('En croches (58–69)');
  // Ni mélodie ni paroles : la grille ne contient que des noms d'accords.
  // @ts-ignore
  expect(await page.evaluate(() => Object.values(RP_GRIDS).every(g => g.grid.every(c => /^[A-G][♯♭#b]?(m|7|m7|maj7|sus[24])?$/.test(c))))).toBe(true);
});

test('R2. décompte d’une mesure, puis les mesures choisies au clic ; croches audibles dès la 58 ; fin propre', async ({ page }) => {
  await page.goto('./#tempo');
  await compterClics(page);
  await page.locator('#rp-cro').click();                                             // 58 à 69
  await expect(page.locator('#rp-from')).toHaveValue('58');
  await page.locator('#rp-to').fill('58');
  await page.locator('#rp-to').dispatchEvent('change');
  await page.locator('#rp-full').click();                                            // tempo de la feuille : 80
  await expect(page.locator('#rp-bpm')).toHaveText('80');
  await page.locator('#rp-go').click();
  await expect(page.locator('#rp-go')).toHaveText('Arrêter');
  await expect(page.locator('#rp-where')).toContainText('Décompte');
  await expect(page.locator('#rp-where')).toHaveText('Mesure 58 / 69 · en croches', { timeout: 6000 });
  await expect(page.locator('#rp-chord')).toHaveText('Em');
  await expect(page.locator('#rp-grid .rp-m.now')).toHaveAttribute('data-m', '57');
  await expect(page.locator('#rp-next')).toHaveText('Dernière mesure');
  await expect(page.locator('#rp-msg')).toContainText('Terminé : mesures 58 à 58', { timeout: 6000 });
  await expect(page.locator('#rp-go')).toHaveText('Démarrer');
  // décompte (4 temps) + 1 mesure de 4 temps avec ses 4 croches intermédiaires
  // @ts-ignore
  expect(await page.evaluate(() => window.__k)).toEqual({ acc: 2, beat: 6, sub: 4 });
  // Sans « croches audibles » : seulement les temps.
  await page.locator('#rp-sub').uncheck();
  await compterClics(page);
  await page.locator('#rp-go').click();
  await expect(page.locator('#rp-msg')).toContainText('Terminé', { timeout: 10000 });
  // @ts-ignore
  expect(await page.evaluate(() => window.__k)).toEqual({ acc: 2, beat: 6, sub: 0 });
});

test('R7. tempo : du plus lent (30) jusqu’au tempo de la feuille (80), jamais au-dessus ; gardé d’une fois sur l’autre', async ({ page }) => {
  await page.goto('./#tempo');
  await expect(page.locator('#rp-bpm')).toHaveText('66');                            // départ plus lent que la feuille
  await expect(page.locator('#rp-gap')).toHaveText('14 sous la feuille');
  await expect(page.locator('#rp-full')).toHaveText('Feuille · 80');
  await expect(page.locator('#rp-slow')).toHaveText('Minimum · 30');
  for (let i = 0; i < 12; i++) await page.locator('#rp-plus').click({ force: true });
  await expect(page.locator('#rp-bpm')).toHaveText('80');
  await expect(page.locator('#rp-plus')).toBeDisabled();
  await expect(page.locator('#rp-gap')).toHaveText('au tempo de la feuille');
  await page.locator('#rp-slow').click();
  await expect(page.locator('#rp-bpm')).toHaveText('30');
  await expect(page.locator('#rp-minus')).toBeDisabled();
  await page.locator('#rp-tempo').evaluate(r => { /** @type {HTMLInputElement} */ (r).value = '72'; r.dispatchEvent(new Event('input')); r.dispatchEvent(new Event('change')); });
  await expect(page.locator('#rp-bpm')).toHaveText('72');
  expect(await page.locator('#rp-tempo').getAttribute('max')).toBe('80');
  await page.reload();
  await expect(page.locator('#rp-bpm')).toHaveText('72');
  // Un tempo enregistré au-dessus de la feuille est ramené à 80.
  await page.evaluate(() => localStorage.setItem('vestale-repet-v1', JSON.stringify({ v: 1, p: { sourire: { c: {}, bpm: 150 } } })));
  await page.reload();
  await expect(page.locator('#rp-bpm')).toHaveText('80');
});

test('R3. en boucle : la section repart au début sans décompte, jusqu’à « Arrêter »', async ({ page }) => {
  await page.goto('./#tempo');
  await page.locator('#rp-from').fill('68');
  await page.locator('#rp-from').dispatchEvent('change');
  await page.locator('#rp-full').click();
  await page.locator('#rp-loop').check();
  await page.locator('#rp-go').click();
  await expect(page.locator('#rp-where')).toHaveText('Mesure 69 / 69 · en croches', { timeout: 10000 });
  await expect(page.locator('#rp-next')).toContainText('Ensuite : G');               // repart à la mesure 68
  await expect(page.locator('#rp-where')).toHaveText('Mesure 68 / 69 · en croches', { timeout: 6000 });
  await expect(page.locator('#rp-go')).toHaveText('Arrêter');
  await page.locator('#rp-go').click();
  await expect(page.locator('#rp-msg')).toContainText('Arrêté à la mesure');
});

test('R4. repère : saisi au toucher, gardé sur l’appareil, jamais dans la sauvegarde ; « Partir d’ici »', async ({ page }) => {
  await page.goto('./#tempo');
  await page.locator('#rp-grid .rp-m[data-m="11"]').click();
  await expect(page.locator('#rp-ed-h')).toHaveText('Mesure 12 · G');
  await page.locator('#rp-ed-t').fill('repère test');
  await page.locator('#rp-ed-save').click();
  await expect(page.locator('#rp-ed')).toBeHidden();
  await expect(page.locator('#rp-grid .rp-m[data-m="11"]')).toHaveClass(/cue/);
  await page.reload();
  await expect(page.locator('#rp-grid .rp-m.cue')).toHaveCount(1);
  // @ts-ignore
  expect(await page.evaluate(() => JSON.stringify(snapData()).includes('repère test'))).toBe(false);
  expect(await page.evaluate(() => localStorage.getItem('vestale-repet-v1'))).toContain('repère test');
  // Le repère s'affiche quand la mesure arrive, et celui de la mesure suivante s'annonce.
  await page.locator('#rp-grid .rp-m[data-m="10"]').click();
  await page.locator('#rp-ed-from').click();
  await expect(page.locator('#rp-from')).toHaveValue('11');
  await expect(page.locator('#rp-next')).toHaveText('Ensuite : G · repère test');
  await page.locator('#rp-full').click();
  await page.locator('#rp-go').click();
  await expect(page.locator('#rp-cue')).toHaveText('repère test', { timeout: 9000 });
  await page.locator('#rp-go').click();
  // Effacer
  await page.locator('#rp-grid .rp-m[data-m="11"]').click();
  await expect(page.locator('#rp-ed-t')).toHaveValue('repère test');
  await page.locator('#rp-ed-del').click();
  await expect(page.locator('#rp-grid .rp-m.cue')).toHaveCount(0);
  // Une donnée abîmée ne passe pas : mesure hors grille, texte trop long coupé, autre morceau ignoré.
  await page.evaluate(() => localStorage.setItem('vestale-repet-v1', JSON.stringify({ v: 1, p: { sourire: { c: { 0: 'x', 70: 'y', '05': 'z', 3: 'a'.repeat(200) }, bpm: 999 }, autre: { c: { 1: 'w' } } } })));
  await page.reload();
  // @ts-ignore
  expect(await page.evaluate(() => RP_DATA)).toEqual({ sourire: { c: { 3: 'a'.repeat(60) } } });
});

test('R5. une seule source de clic : la répétition arrête le métronome (et l’inverse) ; quitter l’onglet l’arrête', async ({ page }) => {
  await page.goto('./#tempo');
  await page.locator('#mt-go').click();
  await expect(page.locator('#mt-go')).toHaveText('Arrêter');
  await page.locator('#rp-go').click();
  await expect(page.locator('#mt-go')).toHaveText('Démarrer');
  await expect(page.locator('#rp-go')).toHaveText('Arrêter');
  await page.locator('#mt-go').click();
  await expect(page.locator('#rp-go')).toHaveText('Démarrer');
  await page.locator('#mt-go').click();                                              // arrête le métronome
  await page.locator('#rp-go').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => RP.on)).toBe(true);
  await aller(page, 'morceaux');                                                     // changement d'onglet au doigt, sans recharger
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => RP.on)).toBe(false);
  await expect(page.locator('#rp-go')).toHaveText('Démarrer');
});

test('R6. depuis Morceaux, « Répéter » ouvre la répétition du morceau', async ({ page }) => {
  await page.goto('./#morceaux');
  const btn = page.locator('button[data-act="rp"][data-id="sourire"]');
  await page.evaluate(() => document.querySelectorAll('#pieces details.pc-grp').forEach(d => { /** @type {HTMLDetailsElement} */ (d).open = true; }));
  await btn.click();
  await expect(page.locator('#v-tempo')).toBeVisible();
  await expect(page.locator('#rp-piece')).toHaveValue('sourire');
  await expect(page.locator('#rp-card')).toBeInViewport();
  await expect(page.locator('button[data-act="rp"]')).toHaveCount(1);                // seuls les morceaux dont l'app a la grille
});
