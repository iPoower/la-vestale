// @ts-check
// « Grilles par cœur » (Apprendre › 4 accords) : réciter de mémoire les grilles des feuilles.
// Les grilles attendues sont réécrites ici d'après les feuilles (photos), pas reprises de l'app.
const { test, expect, devices } = require('@playwright/test');

const FEUILLES = {
  sourire: ['Em', 'C', 'G', 'D'],
  letitbe: ['C', 'G', 'Am', 'F7M', 'C', 'G', 'F', 'C'],
  imgcouplet: ['C', 'CM7', 'F'],
  imgpont: ['F', 'F/E', 'Dm7', 'F/C', 'G', 'C/G', 'G7'],
  imgrefrain: ['F', 'G', 'C', 'E7', 'F', 'G', 'C', 'E7', 'F', 'G', 'C', 'E7', 'F', 'G', 'C'],   // mesures 27 à 34
  accdo: ['C', 'G', 'Em', 'Am', 'Dm', 'F', 'G', 'C', 'F/C', 'C'],
};
// Notes de chaque accord (0 = Do … 11 = Si), pour contrôler l'écoute.
const PC = { Em: [4, 7, 11], C: [0, 4, 7], G: [7, 11, 2], D: [2, 6, 9] };

const tap = (page, c) => page.locator(`#gc-pal button[data-c="${c}"]`).click();
// @ts-ignore
const stats = page => page.evaluate(() => (JSON.parse(localStorage.getItem(LS)).stats.gc) || {});

test('GC1. chaque grille se récite dans l’ordre de la feuille ; la palette ne trahit pas l’ordre', async ({ page }) => {
  await page.goto('./#accords4');
  for (const [id, g] of Object.entries(FEUILLES)) {
    await page.locator(`#gc-sel button[data-g="${id}"]`).click();
    await expect(page.locator('#gc-grid li')).toHaveCount(g.length);
    await expect(page.locator('#gc-grid li', { hasText: '?' })).toHaveCount(g.length);       // tout est caché
    const pal = await page.locator('#gc-pal button').allTextContents();
    expect(new Set(pal)).toEqual(new Set(g));                                                  // exactement les accords de la grille
    expect(pal).toEqual([...pal].sort((a, b) => a.localeCompare(b)));                          // rangés par nom, pas dans l'ordre
    for (const c of g) await tap(page, c);
    await expect(page.locator('#gc-fb')).toHaveClass(/ok/);
    await expect(page.locator('#gc-grid li.ok')).toHaveText(g);
    await expect(page.locator('#gc-pal button:not([disabled])')).toHaveCount(0);
  }
  const s = await stats(page);
  for (const id of Object.keys(FEUILLES)) expect(s[id]).toEqual({ ok: 1, ko: 0, w: 0 });
});

test('GC2. erreurs : +2 par erreur, plafond 12 ; une récitation sans faute retire 1 ; avec « Voir la grille », rien ne compte', async ({ page }) => {
  await page.goto('./#accords4');
  await page.locator('#gc-sel button[data-g="imgpont"]').click();
  const g = FEUILLES.imgpont;
  // deux erreurs (G au lieu de F, puis Dm7 au lieu de F/E), puis la suite juste
  await tap(page, 'G'); await expect(page.locator('#gc-fb')).toHaveClass(/ko/);
  await tap(page, 'F'); await tap(page, 'Dm7'); for (const c of g.slice(1)) await tap(page, c);
  await expect(page.locator('#gc-fb')).toContainText('2 erreurs');
  expect((await stats(page)).imgpont).toEqual({ ok: 0, ko: 1, w: 4 });
  // plafond : 10 erreurs de plus
  await page.locator('#gc-again').click();
  for (let i = 0; i < 10; i++) await tap(page, 'G7');
  for (const c of g) await tap(page, c);
  expect((await stats(page)).imgpont).toEqual({ ok: 0, ko: 2, w: 12 });
  // sans faute : −1
  await page.locator('#gc-again').click();
  for (const c of g) await tap(page, c);
  expect((await stats(page)).imgpont).toEqual({ ok: 1, ko: 2, w: 11 });
  // avec l'aide : rien ne change
  await page.locator('#gc-again').click();
  await page.locator('#gc-show').click();
  await expect(page.locator('#gc-grid li.peek')).toHaveText(g);
  for (const c of g) await tap(page, c);
  await expect(page.locator('#gc-fb')).toContainText('avec l’aide');
  expect((await stats(page)).imgpont).toEqual({ ok: 1, ko: 2, w: 11 });
  await expect(page.locator('#gc-stat')).toHaveText('Par cœur sans faute : 1 fois · avec des erreurs : 2');
});

test('GC3. les grilles sont celles des enchaînements et du Coach (une seule vérité)', async ({ page }) => {
  await page.goto('./#accords4');
  // @ts-ignore
  const r = await page.evaluate(() => ({ gc: Object.fromEntries(Object.entries(GC).map(([k, x]) => [k, x.g])), prog: Object.fromEntries(Object.entries(PROG).map(([k, x]) => [k, x.s.map(c => c[0])])) }));
  expect(r.gc).toEqual(FEUILLES);
  expect(r.prog.sourire.slice(0, 4)).toEqual(FEUILLES.sourire);
  expect(r.prog.letitbe).toEqual(FEUILLES.letitbe);
  expect(r.prog.imagine.slice(0, 3)).toEqual(['C', 'C7M', 'F']);                     // CM7 sur la feuille d'Imagine = C7M dans l'app
  expect(r.prog.imaginePont).toEqual(FEUILLES.imgpont);
  expect(r.prog.imagineRefrain).toEqual(FEUILLES.imgrefrain);
  expect(r.prog.grille).toEqual(FEUILLES.accdo);
});

test('GC3b. la grille reste cachée : aucune consigne de la carte ne donne un accord de la grille ; le bouton choisi est annoncé', async ({ page }) => {
  await page.goto('./#accords4');
  for (const [id, g] of Object.entries(FEUILLES)) {
    await page.locator(`#gc-sel button[data-g="${id}"]`).click();
    await expect(page.locator(`#gc-sel button[data-g="${id}"]`)).toHaveAttribute('aria-pressed', 'true');
    const mots = ((await page.locator('#gc-note').textContent()) + ' ' + (await page.locator('#gc-fb').textContent())).split(/[^A-Za-z0-9/]+/);
    for (const c of new Set(g)) expect(mots, `${id} : « ${c} » écrit dans la consigne`).not.toContain(c);
  }
  await expect(page.locator('#gc-sel button[aria-pressed="true"]')).toHaveCount(1);
});

test('GC4. « Au hasard » : une grille au plafond sort plus souvent (≈ 4 / 9), jamais seule', async ({ page }) => {
  await page.goto('./#accords4');
  // @ts-ignore
  const n = await page.evaluate(() => { S.stats.gc = { imgpont: { ok: 0, ko: 3, w: 12 } }; const c = {}; for (let i = 0; i < 6000; i++) { const k = gcPick(); c[k] = (c[k] || 0) + 1; } return c; });
  expect(Object.keys(n).sort()).toEqual(Object.keys(FEUILLES).sort());
  // part attendue : 4 / (4 + 5 × 1) ≈ 44 %
  expect(n.imgpont / 6000).toBeGreaterThan(0.40); expect(n.imgpont / 6000).toBeLessThan(0.49);
});

test('GC4b. une première récitation avec « Voir la grille » n’enregistre rien (pas de clé vide dans la sauvegarde) ; une erreur répétée se relit', async ({ page }) => {
  await page.goto('./#accords4');
  await page.locator('#gc-sel button[data-g="letitbe"]').click();
  await tap(page, 'G'); await expect(page.locator('#gc-fb')).toContainText('essai 1');
  await tap(page, 'G'); await expect(page.locator('#gc-fb')).toContainText('essai 2');
  await page.locator('#gc-show').click();
  for (const c of FEUILLES.letitbe) await tap(page, c);
  await expect(page.locator('#gc-fb')).toContainText('avec l’aide');
  // @ts-ignore
  expect(await page.evaluate(() => [JSON.parse(localStorage.getItem(LS) || '{}').stats?.gc, 'gc' in S.stats])).toEqual([undefined, false]);
});

test('GC5. « Écouter » joue les accords de la grille, dans l’ordre (Il y a ton sourire : Em C G D)', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-ignore
    window.__n = []; document.addEventListener('DOMContentLoaded', () => { const o = window.playNote; window.playNote = function (...a) { window.__n.push([a[0], a[1]]); return o.apply(this, a); }; });
  });
  await page.goto('./#accords4');
  await page.locator('#gc-sel button[data-g="sourire"]').click();
  await page.locator('#gc-play').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => window.__n.length)).toBeGreaterThanOrEqual(16);
  // @ts-ignore
  const n = await page.evaluate(() => window.__n.slice());
  const t = [...new Set(n.map(x => x[1].toFixed(2)))].sort((a, b) => +a - +b);
  expect(t.length).toBe(4);
  t.forEach((ti, i) => { const pcs = n.filter(x => x[1].toFixed(2) === ti).map(x => x[0] % 12); for (const p of pcs) expect(PC[FEUILLES.sourire[i]]).toContain(p); });
});

test('GC5b. « Écouter » marche sur toutes les grilles (CM7, F/E, Dm7, C/G, E7…), sans erreur', async ({ page }) => {
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  await page.goto('./#accords4');
  for (const id of Object.keys(FEUILLES)) { await page.locator(`#gc-sel button[data-g="${id}"]`).click(); await page.locator('#gc-play').click(); }
  // @ts-ignore
  expect(await page.evaluate(() => Object.values(GC).flatMap(x => x.g).filter(k => !CH[GC_CH[k] || k]))).toEqual([]);
  expect(errs).toEqual([]);
});

test('GC6. données : clés et valeurs abîmées rejetées, sauvegarde, fusion à l’import, signature inchangée sans résultat', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('gc6')) return; sessionStorage.setItem('gc6', '1');
    localStorage.setItem('vestale-studio-v1', JSON.stringify({ seances: [], stats: { lecture: {}, oreille: {},
      gc: { sourire: { ok: 3, ko: 1, w: 2 }, imgpont: { ok: 'x', ko: 2, w: 40 }, bidon: { ok: 1, ko: 0, w: 0 }, accdo: { ok: 0, ko: 0, w: 0 } } } }));
  });
  await page.goto('./#accords4');
  // @ts-ignore
  expect(await page.evaluate(() => S.stats.gc)).toEqual({ sourire: { ok: 3, ko: 1, w: 2 }, imgpont: { ok: 0, ko: 2, w: 0 } });
  // @ts-ignore
  expect(await page.evaluate(() => backupContent().stats.gc)).toEqual({ sourire: { ok: 3, ko: 1, w: 2 }, imgpont: { ok: 0, ko: 2, w: 0 } });
  await page.goto('./#journal');
  await page.locator('#bk-file').setInputFiles({ name: 'la-vestale.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'la-vestale', version: 1, exported: '2026-12-01T10:00:00Z',
    data: { seances: [], stats: { lecture: {}, oreille: {}, gc: { sourire: { ok: 1, ko: 5, w: 6 }, letitbe: { ok: 2, ko: 0, w: 0 } } } } })) });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' })).toBeVisible();
  // @ts-ignore
  expect(await page.evaluate(() => S.stats.gc)).toEqual({ sourire: { ok: 3, ko: 5, w: 6 }, imgpont: { ok: 0, ko: 2, w: 0 }, letitbe: { ok: 2, ko: 0, w: 0 } });
  // @ts-ignore
  expect(await page.evaluate(() => backupSignature({ seances: [], stats: { lecture: {}, oreille: {} } }) === backupSignature({ seances: [], stats: { lecture: {}, oreille: {}, gc: {} } }))).toBe(true);
});

test.describe('iPhone', () => {
  const { defaultBrowserType, ...iphone } = devices['iPhone 11 Pro Max'];
  test.use(iphone);
  test('GC7. iPhone : cibles d’au moins 44 px, rien ne déborde', async ({ page }) => {
    await page.goto('./#accords4');
    for (const id of ['imgpont', 'accdo']) {
      await page.locator(`#gc-sel button[data-g="${id}"]`).click();
      const r = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        petits: [...document.querySelectorAll('#gc-card button, #gc-grid li')].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null)
          .map(e => [e.textContent, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => +h < 44) }));
      expect(r).toEqual({ scroll: 0, petits: [] });
    }
  });
});
