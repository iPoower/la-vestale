// @ts-check
// Feuille « Accords Do Maj / la min » en entier au Coach (24 mesures, trois positions).
// Contrôles calculés ici, sans reprendre les données de l'app : accords imprimés (réécrits d'après la photo), notes de chaque accord
// en classes de hauteur, forme de la main droite (deux notes, puis une plus basse), basses en octave, registres des trois sections.
const { test, expect, devices } = require('@playwright/test');

// Accords imprimés au-dessus de chaque mesure (photo de la feuille) ; « cad » = C – F/C – C plaqués.
const GRILLE = ['C', 'G', 'Em', 'Am', 'Dm', 'F', 'G', 'cad'];
const IMPRIME = [...GRILLE, ...GRILLE, 'C', 'C', 'Em', 'Am', 'Dm', 'F', 'G', 'cad'];   // la mesure 18 est imprimée « C »
const PC = { C: [0, 4, 7], G: [7, 11, 2], Em: [4, 7, 11], Am: [9, 0, 4], Dm: [2, 5, 9], F: [5, 9, 0], 'F/C': [5, 9, 0] };
const RACINE = { C: 0, G: 7, Em: 4, Am: 9, Dm: 2, F: 5 };

// Lecture de la photo, mesure par mesure, faite à part (relecture indépendante) : main droite « deux notes / note basse »
// (ou les trois accords de la cadence), main gauche en rondes. Notes écrites en toutes lettres, converties ici en MIDI.
const LU = [
  'Mi4 Sol4 / Do4 | Do2 Do3', 'Ré4 Sol4 / Si3 | Sol2 Sol3', 'Mi4 Sol4 / Si3 | Mi2 Mi3', 'Mi4 La4 / Do4 | La2 La3',
  'Fa4 La4 / Ré4 | Ré2 Ré3', 'Fa4 La4 / Do4 | Fa2 Fa3', 'Ré4 Sol4 / Si3 | Sol2 Sol3', 'Do4 Mi4 Sol4 - Do4 Fa4 La4 - Do4 Mi4 Sol4 | Do2 Do3',
  'Sol4 Do5 / Mi4 | Do2 Do3', 'Si4 Ré5 / Sol4 | Sol2 Sol3', 'Si4 Mi5 / Sol4 | Mi2 Mi3', 'La4 Do5 / Mi4 | La2 La3',
  'La4 Ré5 / Fa4 | Ré2 Ré3', 'La4 Do5 / Fa4 | Fa2 Fa3', 'Si4 Ré5 / Sol4 | Sol2 Sol3', 'Mi4 Sol4 Do5 - Fa4 La4 Do5 - Mi4 Sol4 Do5 | Do2 Do3',
  'Do4 Mi4 / Sol3 | Do2 Do3', 'Si3 Ré4 / Sol3 | Sol2 Sol3', 'Si3 Mi4 / Sol3 | Mi2 Mi3', 'Do4 Mi4 / La3 | La2 La3',
  'Ré4 Fa4 / La3 | Ré2 Ré3', 'Do4 Fa4 / La3 | Fa2 Fa3', 'Ré4 Sol4 / Si3 | Sol2 Sol3', 'Do4 Mi4 Sol4 - Do4 Fa4 La4 - Do4 Mi4 Sol4 | Do2 Do3',
];
const NOTE = { Do: 0, Ré: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
const midi = t => { const m = /^(Do|Ré|Mi|Fa|Sol|La|Si)(\d)$/.exec(t); if (!m) throw new Error(t); return 12 * (+m[2] + 1) + NOTE[m[1]]; };
const notes = t => t.trim().split(/\s+/).map(midi);

// @ts-ignore
const mesures = page => page.evaluate(() => workBars('accdo').map(b => ({ rh: b.rh.map(e => [e[3], e[0], e[1], e[2]]), lh: b.lh.map(e => [e[0], e[1], e[2]]) })));
const moy = ns => ns.reduce((a, b) => a + b, 0) / ns.length;

test('AF1. 24 mesures : les accords de la feuille, la main droite en croches « deux notes puis une plus basse », les basses en octave', async ({ page }) => {
  await page.goto('./#coach');
  const b = await mesures(page);
  expect(b.length).toBe(24);
  const reg = [[], [], []];
  b.forEach((m, i) => {
    const n = i + 1, k = IMPRIME[i];
    if (k === 'cad') {
      expect(m.rh.map(e => [e[0], e[2]]), `mesure ${n}`).toEqual([['C', 1], ['F/C', 1], ['C', 2]]);
      for (const [c, notes] of m.rh) for (const x of notes) expect(PC[c]).toContain(x % 12);
      expect(m.lh).toEqual([[[36, 48], 4, [5, 1]]]);                     // Do2 + Do3 en rondes
      return;
    }
    // la mesure 18 : imprimée « C », notes de G (Si–Ré sur Sol, basse Sol) → signalée, nommée G
    const accord = n === 18 ? 'G' : k;
    expect(m.rh.length, `mesure ${n} : 8 croches`).toBe(8);
    m.rh.forEach((e, j) => {
      expect(e[2]).toBe(0.5);
      expect(e[0], `mesure ${n} : nom`).toBe(accord);
      expect(e[1].length, `mesure ${n}, croche ${j + 1}`).toBe(j % 2 ? 1 : 2);
      for (const x of e[1]) expect(PC[accord], `mesure ${n} : ${x} dans ${accord}`).toContain(x % 12);
      if (j % 2) expect(e[1][0], `mesure ${n} : la note seule est plus basse`).toBeLessThan(Math.min(...m.rh[j - 1][1]));
    });
    // les 4 groupes de la mesure sont identiques (même position)
    for (let j = 2; j < 8; j++) expect(m.rh[j][1]).toEqual(m.rh[j % 2][1]);
    // les 3 notes de la position forment l'accord entier
    expect(new Set([...m.rh[0][1], m.rh[1][1][0]].map(x => x % 12))).toEqual(new Set(PC[accord]));
    // main gauche : la racine et son octave, en ronde
    expect(m.lh.length).toBe(1);
    const [[lo, hi], d] = m.lh[0];
    expect([d, hi - lo, lo % 12], `mesure ${n} : basse`).toEqual([4, 12, RACINE[accord]]);
    reg[Math.floor(i / 8)].push(...m.rh.flatMap(e => e[1]));
  });
  // notes exactes, mesure par mesure, contre la lecture faite à part
  LU.forEach((l, i) => {
    const [d, g] = l.split('|'), n = i + 1;
    expect(b[i].lh[0][0], `mesure ${n} : main gauche`).toEqual(notes(g));
    if (d.includes(' - ')) expect(b[i].rh.map(e => e[1]), `mesure ${n} : cadence`).toEqual(d.split(' - ').map(notes));
    else { const [deux, basse] = d.split('/'); expect([b[i].rh[0][1], b[i].rh[1][1]], `mesure ${n} : main droite`).toEqual([notes(deux), notes(basse)]); }
  });
  // trois positions : les mesures 9 à 16 plus haut que 1 à 8, les mesures 17 à 24 plus bas
  expect(moy(reg[1])).toBeGreaterThan(moy(reg[0]) + 3);
  expect(moy(reg[2])).toBeLessThan(moy(reg[0]) - 2);
  // la mesure 18 n'est pas un C : ses notes ne rentrent pas dans Do–Mi–Sol
  expect(b[17].rh.flatMap(e => e[1]).some(x => !PC.C.includes(x % 12))).toBe(true);
  // source : tonalité écrite, mesure 18 signalée, crayon à part, rien d'inventé (tempo, doigtés)
  // @ts-ignore
  const w = await page.evaluate(() => [WORK.accdo.src, dcKey('accdo').name, dcKey('accdo').sig.length]);
  expect(w.slice(1)).toEqual(['Do majeur', 0]);
  for (const t of ['mesure 18', 'Mesures 18 et 20', 'Au crayon', 'Aucun tempo imprimé', 'doigts proposés par l’app']) expect(w[0]).toContain(t);
});

test('AF2. « Écouter la mesure » 18 : l’app joue les notes imprimées (G : Si, Ré, Sol ; basse Sol)', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-ignore
    window.__n = []; document.addEventListener('DOMContentLoaded', () => { const o = window.playNote; window.playNote = function (...a) { window.__n.push(a[0]); return o.apply(this, a); }; });
  });
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { wkSelect('accdo'); wkGo(17); });
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 18/24');
  await page.locator('#wk-play').click();
  // 4 × (2 + 1) notes à la main droite + 2 à la main gauche
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => window.__n.length), { timeout: 10000 }).toBeGreaterThanOrEqual(14);
  // @ts-ignore
  const n = await page.evaluate(() => window.__n.slice(0, 14));
  expect(new Set(n.map(x => x % 12))).toEqual(new Set([7, 11, 2]));
  expect(n).toContain(43);                                                          // basse Sol2 (Sol3 est aussi à la main droite)
  await expect(page.locator('#wk-info')).toContainText('accord G');
});

test('AF3. la feuille est rangée au Niveau 1 et signalée depuis la grille d’Enchaînements', async ({ page }) => {
  await page.goto('./#clavier');
  // @ts-ignore
  const r = await page.evaluate(() => [GROUPS[0][1].includes('accdo'), PROG.grille.src]);
  expect(r[0]).toBe(true);
  expect(r[1]).toContain('la feuille entière');
});

test.describe('iPhone', () => {
  const { defaultBrowserType, ...iphone } = devices['iPhone 11 Pro Max'];
  test.use(iphone);
  test('AF4. la feuille au Coach sur iPhone : rien ne déborde, la mesure 9 (nouvelle position) se lit', async ({ page }) => {
    await page.goto('./#coach');
    // @ts-ignore
    await page.evaluate(() => { wkSelect('accdo'); wkGo(8); });
    await expect(page.locator('#wk-pos')).toHaveText('Mesure 9/24');
    await expect(page.locator('#wk-info')).toContainText('Sol4 + Do5');
    // @ts-ignore
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});
