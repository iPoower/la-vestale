// @ts-check
// Imagine (arrangement du cours) : accompagnement en accords d'après la feuille, exercice « 4 accords main droite + basse »,
// grilles du pont et du refrain, basses. Œuvre protégée : accords seulement, ni mélodie ni paroles.
// La grille attendue est réécrite ici à la main, d'après la photo de la feuille (pas reprise de l'app), et chaque accord joué
// est contrôlé par ses notes (classes de hauteur calculées ici).
const { test, expect, devices } = require('@playwright/test');

// Feuille, lue mesure par mesure sur la photo : accords [nom, temps]. Reprise |: 15 … 34 :|.
// Mesure 13 : C/G sur la croche « to- » (4e temps), G7 sur la dernière croche « day », lié à la mesure 14.
const FEUILLE = [
  /* 1 */ [['C', 3], ['CM7', 1]], /* 2 */ [['F', 4]], /* 3 */ [['C', 3], ['CM7', 1]], /* 4 */ [['F', 4]],
  /* 5 */ [['C', 3], ['CM7', 1]], /* 6 */ [['F', 4]], /* 7 */ [['C', 3], ['CM7', 1]], /* 8 */ [['F', 4]],
  /* 9 */ [['C', 3], ['CM7', 1]], /* 10 */ [['F', 4]],
  /* 11 */ [['F', 2], ['F/E', 2]], /* 12 */ [['Dm7', 2], ['F/C', 2]], /* 13 */ [['G', 3], ['C/G', 0.5], ['G7', 0.5]], /* 14 */ [['G7', 4]],
  /* 15 */ [['C', 3], ['CM7', 1]], /* 16 */ [['F', 4]], /* 17 */ [['C', 3], ['CM7', 1]], /* 18 */ [['F', 4]],
  /* 19 */ [['C', 3], ['CM7', 1]], /* 20 */ [['F', 4]], /* 21 */ [['C', 3], ['CM7', 1]], /* 22 */ [['F', 4]],
  /* 23 */ [['F', 2], ['F/E', 2]], /* 24 */ [['Dm7', 2], ['F/C', 2]], /* 25 */ [['G', 3], ['C/G', 1]], /* 26 */ [['G7', 4]],
  /* 27 */ [['F', 2], ['G', 2]], /* 28 */ [['C', 2], ['E7', 2]], /* 29 */ [['F', 2], ['G', 2]], /* 30 */ [['C', 2], ['E7', 2]],
  /* 31 */ [['F', 2], ['G', 2]], /* 32 */ [['C', 2], ['E7', 2]], /* 33 */ [['F', 2], ['G', 2]], /* 34 */ [['C', 4]],
];
const PONT = [['F', 2], ['F/E', 2], ['Dm7', 2], ['F/C', 2], ['G', 3], ['C/G', 0.5], ['G7', 4.5]];
const FG = [['F', 2], ['G', 2]], CE = [['C', 2], ['E7', 2]];
// Notes de chaque accord (0 = Do … 11 = Si) et basse attendue ; « tout » = l'ensemble exact main droite + basse
// (CM7 sans Mi, comme dans l'intro de la feuille : Do, puis Sol–Si).
const ACC = {
  C: { pc: [0, 4, 7], basse: 0, tout: [0, 4, 7] }, CM7: { pc: [0, 4, 7, 11], basse: 0, tout: [0, 7, 11] }, F: { pc: [5, 9, 0], basse: 5, tout: [0, 5, 9] },
  'F/E': { pc: [5, 9, 0], basse: 4, tout: [0, 4, 5, 9] }, Dm7: { pc: [2, 5, 9, 0], basse: 2, tout: [0, 2, 5, 9] }, 'F/C': { pc: [5, 9, 0], basse: 0, tout: [0, 5, 9] },
  G: { pc: [7, 11, 2], basse: 7, tout: [2, 7, 11] }, 'C/G': { pc: [0, 4, 7], basse: 7, tout: [0, 4, 7] }, G7: { pc: [7, 11, 2, 5], basse: 7, tout: [2, 5, 7, 11] },
  E7: { pc: [4, 8, 11, 2], basse: 4, tout: [2, 4, 8, 11] },
};
const tri = a => [...new Set(a)].sort((x, y) => x - y);

/** Accords réellement posés : [[accord main droite, notes, durée, doigts], …] et basses [[notes, durée, doigts], …] par mesure. */
// @ts-ignore
const mesures = (page, id) => page.evaluate(id => workBars(id).map(b => ({ rh: b.rh.map(e => [e[3], e[0], e[1], e[2]]), lh: b.lh.map(e => [e[0], e[1], e[2]]) })), id);

test('IM1. Imagine au Coach : 34 mesures, la grille de la feuille croche par croche, des accords complets et aucune mélodie', async ({ page }) => {
  await page.goto('./#coach');
  const b = await mesures(page, 'imagine');
  expect(b.length).toBe(34);
  expect(FEUILLE.length).toBe(34);
  b.forEach((m, i) => {
    const n = i + 1, croche = FEUILLE[i].flatMap(([k, t]) => Array(t * 2).fill(k));   // l'accord attendu à chaque croche
    expect(croche.length, `feuille, mesure ${n}`).toBe(8);
    // main droite : accords plaqués, au plus une noire chacun ; à chaque croche, le bon accord
    let t = 0;
    for (const [k, notes, d] of m.rh) {
      expect(d, `mesure ${n} : durée`).toBeLessThanOrEqual(1);
      for (let c = 0; c < d * 2; c++) expect(k, `mesure ${n}, croche ${t * 2 + c + 1}`).toBe(croche[t * 2 + c]);
      expect(notes.length, `mesure ${n} : ${k} est un accord (pas une mélodie)`).toBeGreaterThanOrEqual(3);
      for (const x of notes) expect(ACC[k].pc, `mesure ${n} : ${k} contient ${x}`).toContain(x % 12);
      t += d;
    }
    expect(t, `mesure ${n} : 4 temps à droite`).toBe(4);
    // main gauche : une seule note à la fois, la basse de l'accord, position Do3–Sol3
    t = 0;
    for (const [notes, d] of m.lh) {
      expect(notes.length).toBe(1);
      const k = croche[t * 2];
      expect(notes[0] % 12, `mesure ${n}, temps ${t + 1} : basse de ${k}`).toBe(ACC[k].basse);
      expect(notes[0]).toBeGreaterThanOrEqual(48); expect(notes[0]).toBeLessThanOrEqual(55);
      t += d;
    }
    expect(t, `mesure ${n} : 4 temps à gauche`).toBe(4);
    // chaque accord complet : main droite + basse = exactement les notes attendues
    t = 0;
    for (const [k, notes, d] of m.rh) {
      let u = 0, basse = null;
      for (const [bn, bd] of m.lh) { if (t >= u && t < u + bd) basse = bn[0]; u += bd; }
      expect(tri([...notes, basse].map(x => x % 12)), `mesure ${n} : ${k} complet`).toEqual(ACC[k].tout);
      t += d;
    }
  });
  // mesure 13 : G trois temps, C/G une croche, G7 sur la dernière croche ; mesure 25 : C/G tout le 4e temps
  expect(b[12].rh.map(e => [e[0], e[2]])).toEqual([['G', 1], ['G', 1], ['G', 1], ['C/G', 0.5], ['G7', 0.5]]);
  expect(b[24].rh.map(e => [e[0], e[2]])).toEqual([['G', 1], ['G', 1], ['G', 1], ['C/G', 1]]);
  // positions de l'intro de la feuille : C = Do + Mi–Sol, CM7 = Do + Sol–Si, F = Do + Fa–La
  expect([b[0].rh[0][1], b[0].rh[3][1], b[1].rh[0][1]]).toEqual([[60, 64, 67], [60, 67, 71], [60, 65, 69]]);
  // la descente du pont : Fa, Mi, Ré, Do (mesures 11-12 et 23-24)
  for (const i of [10, 22]) expect([...b[i].lh, ...b[i + 1].lh].map(e => e[0][0])).toEqual([53, 52, 50, 48]);
  // E7 : comme au crayon du prof, Ré (1), Sol♯ (2), Si (4), basse Mi
  const e7 = b[27].rh.find(e => e[0] === 'E7');
  expect([e7[1], e7[3]]).toEqual([[62, 68, 71], [1, 2, 4]]);
  // source : tonalité écrite, œuvre protégée dite, crayon signalé à part
  // @ts-ignore
  const w = await page.evaluate(() => [WORK.imagine.src, dcKey('imagine').name, dcKey('imagine').sig.length, REAL.imagine.tempo, playOrder('imagine', 34).map(i => i + 1)]);
  expect(w[0]).toMatch(/protégés/);
  expect(w[0]).toContain('Au crayon de ton prof');
  expect(w[0]).toContain('La photo s’arrête après la mesure 34');
  expect(w.slice(1, 4)).toEqual(['Do majeur', 0, 72]);
  expect(w[4]).toEqual([...Array(34).keys()].map(i => i + 1).concat([...Array(20).keys()].map(i => i + 15)));   // 1 à 34, puis 15 à 34
});

test('IM2. « Écouter la mesure » joue bien les notes de la feuille (mesure 28 : C puis E7)', async ({ page }) => {
  await page.addInitScript(() => {
    // @ts-ignore
    window.__n = []; document.addEventListener('DOMContentLoaded', () => { const o = window.playNote; window.playNote = function (...a) { window.__n.push(a[0]); return o.apply(this, a); }; });
  });
  await page.goto('./#coach');
  // @ts-ignore
  await page.evaluate(() => { wkSelect('imagine'); wkGo(27); });
  await expect(page.locator('#wk-pos')).toHaveText('Mesure 28/34');
  await page.locator('#wk-play').click();
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => window.__n.length), { timeout: 10000 }).toBeGreaterThanOrEqual(14);
  // @ts-ignore
  const n = await page.evaluate(() => window.__n.slice(0, 14));
  const pc = n.map(x => x % 12).sort((a, b) => a - b);
  // 2 × C (Do Mi Sol) + 2 × E7 (Ré Sol♯ Si) + basses Do et Mi
  expect(pc).toEqual([0, 0, 0, 2, 2, 4, 4, 4, 7, 7, 8, 8, 11, 11]);
  await expect(page.locator('#wk-info')).toContainText('Sol♯');
});

test('IM3. le devoir « 4 accords main droite + basse » : F G | C E7 | F G | C, en blanches', async ({ page }) => {
  await page.goto('./#coach');
  const b = await mesures(page, 'imagineRef');
  expect(b.map(m => m.rh.map(e => e[0]))).toEqual([['F', 'G'], ['C', 'E7'], ['F', 'G'], ['C', 'C']]);
  expect(b.map(m => m.rh.map(e => e[2]))).toEqual([[2, 2], [2, 2], [2, 2], [2, 2]]);
  expect(b.map(m => m.lh.map(e => e[0][0] % 12))).toEqual([[5, 7], [0, 4], [5, 7], [0]]);
  for (const m of b) for (const [k, notes] of m.rh) for (const x of notes) expect(ACC[k].pc).toContain(x % 12);
  // @ts-ignore
  await page.evaluate(() => wkSelect('imagineRef'));
  await expect(page.locator('#wk-src')).toContainText('Ré (1), Sol♯ (2), Si (4)');
});

test('IM4. Enchaînements : pont et refrain d’Imagine, basses qui descendent Fa Mi Ré Do', async ({ page }) => {
  await page.goto('./#clavier');
  // @ts-ignore
  const p = await page.evaluate(() => [PROG.imaginePont.s, PROG.imagineRefrain.s, ['F', 'F/E', 'Dm7', 'F/C'].map(k => CH[k].b), MG.imaginePont.pos.map(x => x[1]), MG.imagineRef.pos.map(x => x[1])]);
  expect(p[0]).toEqual(PONT);
  expect(p[1]).toEqual([...FG, ...CE, ...FG, ...CE, ...FG, ...CE, ...FG, ['C', 4]]);
  expect(p[2]).toEqual([53, 52, 50, 48]);
  expect(p[3]).toEqual([53, 52, 50, 48, 55]);
  expect(p[4].map(x => x % 12)).toEqual([5, 7, 0, 4]);
  await expect(page.locator('#prog-sel button[data-p="imaginePont"]')).toHaveText('Imagine (pont)');
  await expect(page.locator('#prog-sel button[data-p="imagineRefrain"]')).toHaveText('Imagine (refrain)');
  // chaque accord des grilles : notes justes (voicing + basse)
  // @ts-ignore
  const v = await page.evaluate(() => [...PROG.imaginePont.s, ...PROG.imagineRefrain.s].map(([k]) => [k, [CH[k].b, ...voicing(k, 0)]]));
  for (const [k, ns] of v) { for (const x of ns.slice(1)) expect(ACC[k === 'C7M' ? 'CM7' : k].pc, k).toContain(x % 12); expect(ns[0] % 12, k + ' : basse').toBe(ACC[k].basse); }   // voicing, puis basse (F/E : Mi)
});

test.describe('iPhone', () => {
  const { defaultBrowserType, ...iphone } = devices['iPhone 11 Pro Max'];
  test.use(iphone);
  test('IM5. Imagine au Coach sur iPhone : rien ne déborde, la mesure 13 se lit', async ({ page }) => {
    await page.goto('./#coach');
    // @ts-ignore
    await page.evaluate(() => { wkSelect('imagine'); wkGo(12); });
    await expect(page.locator('#wk-pos')).toHaveText('Mesure 13/34');
    await expect(page.locator('#wk-info')).toContainText('accord C/G');
    // @ts-ignore
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});
