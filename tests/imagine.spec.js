// @ts-check
// Imagine (arrangement du cours) : accompagnement en accords d'après la feuille, exercice « 4 accords main droite + basse »,
// grilles du pont et du refrain, basses. Œuvre protégée : accords seulement, ni mélodie ni paroles.
// La grille attendue est réécrite ici à la main, d'après la photo de la feuille (pas reprise de l'app), et chaque accord joué
// est contrôlé par ses notes (classes de hauteur calculées ici).
const { test, expect, devices } = require('@playwright/test');

// Feuille : mesure → accords [nom, temps]. Reprise |: 15 … 34 :|.
const CPL = [[['C', 3], ['CM7', 1]], [['F', 4]]];
const PONT = [[['F', 2], ['F/E', 2]], [['Dm7', 2], ['F/C', 2]], [['G', 3], ['C/G', 1]], [['G7', 4]]];
const FG = [['F', 2], ['G', 2]], CE = [['C', 2], ['E7', 2]];
const FEUILLE = [...CPL, ...CPL, ...CPL, ...CPL, ...CPL, ...PONT, ...CPL, ...CPL, ...CPL, ...CPL, ...PONT, FG, CE, FG, CE, FG, CE, FG, [['C', 4]]];
// Notes de chaque accord (0 = Do … 11 = Si) et basse attendue ; « signe » = la note qui fait l'accord (septième, Sol♯…).
const ACC = {
  C: { pc: [0, 4, 7], basse: 0 }, CM7: { pc: [0, 4, 7, 11], basse: 0, signe: 11 }, F: { pc: [5, 9, 0], basse: 5 },
  'F/E': { pc: [5, 9, 0], basse: 4 }, Dm7: { pc: [2, 5, 9, 0], basse: 2, signe: 0 }, 'F/C': { pc: [5, 9, 0], basse: 0 },
  G: { pc: [7, 11, 2], basse: 7 }, 'C/G': { pc: [0, 4, 7], basse: 7 }, G7: { pc: [7, 11, 2, 5], basse: 7, signe: 5 },
  E7: { pc: [4, 8, 11, 2], basse: 4, signe: 8 },
};

/** Accords réellement posés, temps par temps : [[accord main droite, notes], …] et basses [[note, durée], …] par mesure. */
// @ts-ignore
const mesures = (page, id) => page.evaluate(id => workBars(id).map(b => ({ rh: b.rh.map(e => [e[3], e[0], e[1], e[2]]), lh: b.lh.map(e => [e[0], e[1], e[2]]) })), id);

test('IM1. Imagine au Coach : 34 mesures, la grille de la feuille temps par temps, des accords justes et aucune mélodie', async ({ page }) => {
  await page.goto('./#coach');
  const b = await mesures(page, 'imagine');
  expect(b.length).toBe(34);
  expect(FEUILLE.length).toBe(34);
  b.forEach((m, i) => {
    const n = i + 1, attendu = FEUILLE[i].flatMap(([k, t]) => Array(t).fill(k));
    // main droite : un accord par noire, le bon accord à chaque temps
    expect(m.rh.map(e => e[2]), `mesure ${n} : noires`).toEqual(Array(4).fill(1));
    expect(m.rh.map(e => e[0]), `mesure ${n} : accords`).toEqual(attendu);
    for (const [k, notes] of m.rh) {
      expect(notes.length, `mesure ${n} : ${k} est un accord (pas une mélodie)`).toBeGreaterThanOrEqual(3);
      for (const x of notes) expect(ACC[k].pc, `mesure ${n} : ${k} contient ${x}`).toContain(x % 12);
      if (ACC[k].signe != null) expect(notes.map(x => x % 12), `mesure ${n} : ${k}`).toContain(ACC[k].signe);
    }
    // main gauche : une seule note à la fois, la basse de chaque accord, 4 temps en tout
    expect(m.lh.reduce((s, e) => s + e[1], 0), `mesure ${n} : 4 temps`).toBe(4);
    let t = 0;
    for (const [notes, d] of m.lh) {
      expect(notes.length).toBe(1);
      const k = attendu[t];
      expect(notes[0] % 12, `mesure ${n}, temps ${t + 1} : basse de ${k}`).toBe(ACC[k].basse);
      expect(notes[0]).toBeGreaterThanOrEqual(48); expect(notes[0]).toBeLessThanOrEqual(55);   // position Do3–Sol3
      t += d;
    }
  });
  // la descente du pont : Fa, Mi, Ré, Do (mesures 11-12 et 23-24)
  for (const i of [10, 22]) expect([...b[i].lh, ...b[i + 1].lh].map(e => e[0][0])).toEqual([53, 52, 50, 48]);
  // E7 : comme au crayon du prof, Ré (1), Sol♯ (2), Si (4), basse Mi
  const e7 = b[27].rh.find(e => e[0] === 'E7');
  expect([e7[1], e7[3]]).toEqual([[62, 68, 71], [1, 2, 4]]);
  // source : tonalité écrite, œuvre protégée dite
  // @ts-ignore
  const w = await page.evaluate(() => [WORK.imagine.src, dcKey('imagine').name, dcKey('imagine').sig.length, REAL.imagine.tempo, playOrder('imagine', 34).map(i => i + 1)]);
  expect(w[0]).toMatch(/protégés/);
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
  expect(p[0]).toEqual(PONT.flat());
  expect(p[1]).toEqual([...FG, ...CE, ...FG, ...CE, ...FG, ...CE, ...FG, ['C', 4]]);
  expect(p[2]).toEqual([53, 52, 50, 48]);
  expect(p[3]).toEqual([53, 52, 50, 48, 55]);
  expect(p[4].map(x => x % 12)).toEqual([5, 7, 0, 4]);
  await expect(page.locator('#prog-sel button[data-p="imaginePont"]')).toHaveText('Imagine (pont)');
  await expect(page.locator('#prog-sel button[data-p="imagineRefrain"]')).toHaveText('Imagine (refrain)');
  // chaque accord des grilles : notes justes (voicing + basse)
  // @ts-ignore
  const v = await page.evaluate(() => [...PROG.imaginePont.s, ...PROG.imagineRefrain.s].map(([k]) => [k, [CH[k].b, ...voicing(k, 0)]]));
  for (const [k, ns] of v) { for (const x of ns.slice(1)) expect(ACC[k].pc, k).toContain(x % 12); expect(ns[0] % 12, k + ' : basse').toBe(ACC[k].basse); }   // voicing, puis basse (F/E : Mi)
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
