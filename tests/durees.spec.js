// @ts-check
// Mesure par mesure : ligne « Compte » et explication « Pourquoi ces durées ? ».
const { test, expect } = require('@playwright/test');
const { niveaux } = require('./aller');

async function cancan(page) {
  await page.goto('./#morceaux');
  await niveaux(page);
  await page.locator('article.piece', { hasText: 'Cancan' }).locator('button[data-act="wk"]').click();
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 1/16');
}

test('D1. Cancan mesure 1 : la ronde se compte 1 2 3 4 et l’app explique pourquoi', async ({ page }) => {
  await cancan(page);
  // deux mains (mode par défaut) : une ligne de compte par main
  await expect(page.locator('#wk-info .wk-count')).toHaveText(['Compte main droite : Do4 (1 2 3 4)', 'Compte main gauche : accord C (Do–Mi) (1 2 3 4)']);
  const why = page.locator('#wk-info .wk-why');
  await why.locator('summary').click();
  await expect(why).toContainText('Chaque mesure contient 4 temps : c’est le chiffre du haut du chiffrage (4/4 ; un C au début de la partition veut dire la même chose)');
  await expect(why).toContainText('Ici : 4 = 4, la mesure est complète.');
  await expect(why).toContainText('Ronde : tête blanche, sans hampe. Elle dure 4 temps.');
  // le libellé existant ne change pas
  await expect(page.locator('#wk-info')).toContainText('Do4 · doigt 1 (ronde)');
});

test('D2. Cancan mesures 2 et 3 : noires puis blanches, l’explication reste ouverte d’une mesure à l’autre', async ({ page }) => {
  await cancan(page);
  await page.locator('#wk-info .wk-why summary').click();
  await page.locator('#wk-next').click();
  await expect(page.locator('#wk-info .wk-count').first()).toHaveText('Compte main droite : Ré4 (1) · Fa4 (2) · Mi4 (3) · Ré4 (4)');
  await expect(page.locator('#wk-info .wk-why')).toHaveAttribute('open', '');
  await expect(page.locator('#wk-info .wk-why')).toContainText('Ici : 1 + 1 + 1 + 1 = 4');
  await page.locator('#wk-next').click();
  await expect(page.locator('#wk-info .wk-count').first()).toHaveText('Compte main droite : Sol4 (1 2) · Sol4 (3 4)');
  await expect(page.locator('#wk-info .wk-why')).toContainText('Blanche : tête blanche avec une hampe. Elle dure 2 temps.');
});

test('D3. main gauche seule : le compte suit les accords', async ({ page }) => {
  await cancan(page);
  await page.locator('#wk-hands button[data-h="lh"]').click();
  await expect(page.locator('#wk-info .wk-count')).toHaveText('Compte : accord C (Do–Mi) (1 2 3 4)');
});

test('D4. mesures composées (Clair de lune 9/8, Chanson de la folle 6/8) : le temps est la noire pointée, durées comptées en ces temps', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'clairlune'; WK.bar = 0; WK.hands = 'both'; WK.why = true; renderWork(); });
  const info = page.locator('#wk-info');
  await expect(info.locator('.wk-count')).toHaveCount(0);
  await expect(info).not.toContainText('la noire vaut 1 temps');
  await expect(info).toContainText('En 9/8, le temps est la noire pointée, soit trois croches : chaque mesure contient 3 temps.');
  await expect(info).toContainText('Noire pointée : noire suivie d’un point : le point ajoute la moitié de sa valeur. Elle dure 1 temps.');
  // la durée 4 vient de notes liées : pas de « Ronde » en 9/8
  await expect(info).not.toContainText('Ronde');
  await expect(info).toContainText('Note tenue');
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'alkan8'; WK.bar = 1; renderWork(); });
  await expect(info).toContainText('En 6/8, le temps est la noire pointée, soit trois croches : chaque mesure contient 2 temps.');
  await expect(info).toContainText('Blanche pointée : blanche suivie d’un point : le point ajoute la moitié de sa valeur. Elle dure 2 temps.');
  await expect(info).toContainText('Croche : noire avec un crochet, ou reliée à sa voisine par une barre. Elle dure ⅓ de temps : trois croches par temps.');
  await expect(info).not.toContainText('1 temps et demi');
  await expect(info).not.toContainText('« 1 et »');
});

test('D5. toutes les partitions ont le volet ; doubles croches et triolets : compte par temps', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  // toutes les mesures de toutes les partitions, dans les 3 modes de mains : le volet est toujours là
  // @ts-ignore
  const sansVolet = await page.evaluate(() => { const out = []; for (const id of Object.keys(WORK)) for (const hd of ['both', 'rh', 'lh']) workBars(id).forEach((_, i) => {
    WK.id = id; WK.bar = i; WK.hands = hd; renderWork(); if (!document.querySelector('#wk-info .wk-why')) out.push(`${id} m.${i + 1} ${hd}`); }); return out; });
  expect(sansVolet).toEqual([]);
  // @ts-ignore
  const r = await page.evaluate(() => Object.keys(WORK).map(id => { WK.id = id; WK.bar = 0; WK.hands = 'both'; renderWork(); const w = WORK[id];
    return { id, simple: !w.beat && Number.isInteger(w.bpb), count: !!document.querySelector('#wk-info .wk-count'), why: !!document.querySelector('#wk-info .wk-why'), txt: document.querySelector('#wk-info').textContent }; }));
  expect(r.filter(x => x.simple && !x.count).map(x => x.id)).toEqual([]);
  const alkan = r.find(x => x.id === 'alkan311');
  expect(alkan && alkan.txt).toContain('temps 2 :');
  expect(alkan && alkan.txt).toContain('Triolet');
  expect(alkan && alkan.txt).not.toContain('0,333');
});

test('D6. Mes partitions : le compte apparaît aussi sur une partition saisie', async ({ page }) => {
  await page.goto('./#morceaux');
  await page.locator('#my-title').fill('Essai compte');
  await page.locator('#my-new').click();
  for (const n of ['Do4', 'Ré4', 'Mi4', 'Fa4']) await page.locator(`#kb-my .key[aria-label="${n}"]`).click();
  await page.locator('#my-done').click();
  await page.locator('#my-list button[data-myw]').click();
  await expect(page.locator('#wk-info .wk-count')).toHaveText('Compte : Do4 (1) · Ré4 (2) · Mi4 (3) · Fa4 (4)');
});

test.describe('iPhone', () => {
  const { devices } = require('@playwright/test');
  const { defaultBrowserType, ...iphone } = devices['iPhone 11 Pro Max'];
  test.use(iphone);
  test('D7. iPhone : compte et volet lisibles sur les nouvelles partitions (Il y a ton sourire, feuille d’accords, Imagine), rien ne déborde', async ({ page }) => {
    await page.goto('./#coach');
    for (const [id, bar, attendu] of [['sourire', 57, 'Compte'], ['accdo', 0, 'Compte'], ['imagine', 12, 'Compte']]) {
      // @ts-ignore
      await page.evaluate(([id, bar]) => { wkSelect(id); wkGo(bar); }, [id, bar]);
      await expect(page.locator('#wk-info .wk-count').first()).toContainText(attendu);
      if (await page.locator('#wk-info .wk-why').getAttribute('open') === null) await page.locator('#wk-info .wk-why summary').click();
      await expect(page.locator('#wk-info .wk-why')).toHaveAttribute('open', '');
      // @ts-ignore
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    }
    // mesure 58 d'Il y a ton sourire (croches) : « 1 et 2 et… »
    // @ts-ignore
    await page.evaluate(() => { wkSelect('sourire'); wkGo(57); });
    await expect(page.locator('#wk-info .wk-count').first()).toHaveText('Compte main droite : Em (1) · Em (et) · Em (2) · Em (et) · Em (3) · Em (et) · Em (4) · Em (et)');
  });
});

test('D8. mesures faites de triolets (Schumann, Liszt) : le volet explique le triolet', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'schumann1'; WK.bar = 0; WK.hands = 'rh'; WK.why = true; renderWork(); });
  await expect(page.locator('#wk-info .wk-why')).toContainText('Triolet : trois notes jouées à la place de deux');
  await expect(page.locator('#wk-info .wk-count')).toHaveText('Compte : temps 1 : Si4, Sol4 + Si4 · temps 2 : Sol5, Sol4 + Sol5');
  for (const hd of ['both', 'rh', 'lh']) {
    // @ts-ignore
    await page.evaluate(hd => { WK.id = 'liszt3'; WK.bar = 14; WK.hands = hd; renderWork(); }, hd);
    await expect(page.locator('#wk-info .wk-why')).toContainText('Triolet');
  }
});

test('D9. deux mains : chaque main a son compte, même quand la mélodie passe à la main gauche', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'twinkle'; WK.bar = 3; WK.hands = 'both'; renderWork(); });
  await expect(page.locator('#wk-info .wk-count')).toHaveText(['Compte main droite : silence (1 2 3 4)', 'Compte main gauche : La3 (1) · La3 (2) · Sol3 (3 4)']);
});

test('D10. compte par temps : un temps sans nouvelle note est dit « tenu »', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'liszt3'; WK.bar = 5; WK.hands = 'rh'; renderWork(); });
  await expect(page.locator('#wk-info .wk-count')).toHaveText('Compte : temps 1 : Ré♭5 · temps 2 : tenu · temps 3 : tenu · temps 4 : Fa5, Ré♭5, Si♭5');
});

test('D11. un nom d’accord détaillé n’est affiché que s’il décrit bien les notes jouées', async ({ page }) => {
  await page.goto('./#coach');
  // Les accords d'Alkan, mesure 9 : l'accord D est Ré3 + La3 + Ré4, sans Fa♯
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'alkan311g'; WK.bar = 8; WK.hands = 'lh'; renderWork(); });
  await expect(page.locator('#wk-info .wk-count')).toHaveText('Compte : accord A/C♯ (1 2) · accord D (3 4)');
  await expect(page.locator('#wk-info')).not.toContainText('Ré–Fa♯');
  // Hymne à la joie : l'accord D est bien Ré3 + Fa♯3, le nom détaillé reste
  // @ts-ignore
  await page.evaluate(() => { WK.id = 'hymne'; WK.bar = 12; WK.hands = 'lh'; renderWork(); });
  // @ts-ignore
  const dLabel = await page.evaluate(() => { const i = workBars('hymne').findIndex(b => b.lh.some(e => e[3] === 'D')); WK.bar = i; renderWork(); return document.querySelector('#wk-info').textContent; });
  expect(dLabel).toContain('D (Ré–Fa♯) : Ré3 + Fa♯3');
});
