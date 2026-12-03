// @ts-check
// Alkan, lot 2 : carte « Ce qu'il faut pour jouer Alkan » (compétences par domaine, liens vers l'onglet qui l'entraîne et vers
// les œuvres du répertoire), leçons « La gamme chromatique », « Changer de mesure », « Modulations et tons voisins »,
// exercices de main gauche 9 (notes répétées) et 10 (sauts). Données de test fictives ; réponses recalculées de façon indépendante.
const { test, expect } = require('@playwright/test');
const { attendreStable } = require('./stable');

const PC = { Do: 0, Ré: 2, Mi: 4, Fa: 5, Sol: 7, La: 9, Si: 11 };
const pc = n => { const m = n.match(/^(Do|Ré|Mi|Fa|Sol|La|Si)(♯|♭)?/); return (PC[m[1]] + (m[2] === '♯' ? 1 : m[2] === '♭' ? -1 : 0) + 12) % 12; };
// Armure de chaque tonalité, calculée à part (dièses > 0, bémols < 0)
const MAJ = { 'Do': 0, 'Sol': 1, 'Ré': 2, 'La': 3, 'Mi': 4, 'Si': 5, 'Fa♯': 6, 'Do♯': 7, 'Fa': -1, 'Si♭': -2, 'Mi♭': -3, 'La♭': -4, 'Ré♭': -5, 'Sol♭': -6, 'Do♭': -7 };
const MIN = { 'La': 0, 'Mi': 1, 'Si': 2, 'Fa♯': 3, 'Do♯': 4, 'Sol♯': 5, 'Ré♯': 6, 'La♯': 7, 'Ré': -1, 'Sol': -2, 'Do': -3, 'Fa': -4, 'Si♭': -5, 'Mi♭': -6, 'La♭': -7 };
const sig = k => { const [, n, mode] = k.match(/^(.+) (majeur|mineur)$/); return [mode === 'majeur' ? MAJ[n] : MIN[n], mode]; };

test('AC1. carte « Ce qu’il faut pour jouer Alkan » : 4 domaines, chaque compétence relie un onglet et des œuvres qui existent ; mention « à valider avec ton prof »', async ({ page }) => {
  await page.goto('./#alkan');
  const card = page.locator('#ak-cur');
  await expect(card).toContainText('estimation de l’app, à valider avec ton prof');
  await expect(card.locator('h3')).toHaveText(['Solfège et lecture', 'Harmonie', 'Technique', 'Culture']);
  // @ts-ignore
  const C = await page.evaluate(() => ({ cur: AK_CUR, ids: AK_WORKS.map(w => w.id), views: VIEWS, les: SF_LES.map(x => x[0]), cul: SF_CULT.map(x => x[0]), ex: EX.map(x => x.id) }));
  const skills = C.cur.flatMap(d => d.s);
  expect(skills.length).toBeGreaterThanOrEqual(18);
  for (const k of skills) {
    expect(k.lv && k.du, k.t).toBeTruthy();
    expect(k.go.length).toBeGreaterThan(0);
    for (const [, h, x] of k.go) {
      expect(C.views).toContain(h.slice(1));
      const [a, b] = x.split(':');
      if (a === 'les') expect(C.les).toContain(b);
      if (a === 'cul') expect(C.cul).toContain(b);
      if (a === 'ex') expect(C.ex).toContain(b);
    }
    for (const id of k.w) expect(C.ids, k.t).toContain(id);
    if (k.w.length) expect(k.n, k.t).toBeTruthy();                                // une œuvre citée a toujours sa raison
  }
  for (const t of ['Clé de fa grave', 'Lignes supplémentaires', 'Armures jusqu’à 7 altérations', 'Rythmes complexes', 'Mesures à 5 et 7 temps, changements de mesure',
    'Accords et renversements', 'Accords de septième', 'Chromatisme', 'Modulations', 'Lire une grille d’accords',
    'Notes répétées', 'Octaves', 'Sauts de main gauche', 'Indépendance des mains', 'Endurance', 'Pédale',
    'L’époque romantique', 'Le Paris des années 1840', 'Chopin et Liszt', 'Le piano-pédalier']) expect(skills.map(k => k.t)).toContain(t);
  const chemin = skills.find(k => k.t === 'Notes répétées');
  expect(chemin.w).toEqual(['op27b']);
});

test('AC2. les liens mènent au bon endroit : leçon ouverte, exercice choisi, œuvre surlignée, filtre du répertoire', async ({ page }) => {
  await page.goto('./#alkan');
  await page.locator('#ak-cur li', { hasText: 'Chromatisme' }).locator('a', { hasText: 'La gamme chromatique' }).click();
  await attendreStable(page);
  await expect(page.locator('#v-solfege')).toBeVisible();
  await expect(page.locator('#sf-lessons details[data-id="chroma"]')).toHaveJSProperty('open', true);
  await page.goto('./#alkan');
  await page.locator('#ak-cur li', { hasText: 'Notes répétées' }).locator('a').click();
  await attendreStable(page);
  await expect(page.locator('#v-gauche')).toBeVisible();
  await expect(page.locator('#ex-list article.ex-pick h3')).toHaveText('9 · Notes répétées : vers Le Chemin de fer');
  await page.goto('./#alkan');
  await page.locator('#ak-cur button[data-akgo="op27b"]').first().click();
  await expect(page.locator('#ak-rep li[data-akw="op27b"]')).toHaveClass(/flash/);
  await expect(page.locator('#ak-rep li[data-akw="op27b"]')).toBeInViewport();
  await page.goto('./#alkan');
  await page.locator('#ak-cur li', { hasText: 'L’époque romantique' }).locator('a').click();
  await attendreStable(page);
  await expect(page.locator('#sf-cult details[data-id="cromant"]')).toHaveJSProperty('open', true);
  // « Rythme, niveaux 5 à 8 » affiche le niveau 5 sans changer le niveau enregistré
  await page.goto('./#alkan');
  await page.locator('#ak-cur li', { hasText: 'Rythmes complexes' }).locator('a').click();
  await attendreStable(page);
  await expect(page.locator('#ry-tag')).toHaveText('Niveau 5');
  // @ts-ignore
  expect(await page.evaluate(() => (S.stats.rythme && S.stats.rythme.lvl) || 1)).toBe(1);
  await page.goto('./#alkan');
  await page.locator('#ak-cur li', { hasText: 'Le piano-pédalier' }).locator('a').click();
  await attendreStable(page);
  await expect(page.locator('#ak-fi')).toHaveValue('pedalier');
  for (const t of await page.locator('#ak-rep > li[data-akw]').evaluateAll(ls => ls.map(l => l.querySelector('p.muted').textContent))) expect(t).toContain('Piano-pédalier');
});

test('AC3. leçon « La gamme chromatique » : chaque réponse recalculée en demi-tons', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  const qs = await page.evaluate(() => Array.from({ length: 600 }, () => sfChromaQ()));
  const kinds = new Set();
  for (const q of qs) {
    kinds.add(q.k.replace(/\d.*$/, ''));
    expect(new Set(q.choices).size).toBe(q.choices.length);
    const right = q.choices[q.ans];
    if (q.k === 'n12') expect(right).toBe('12');
    if (q.k === 'semi') expect(right).toBe('un demi-ton');
    if (/^(up|dn)/.test(q.k)) {
      const up = q.k.startsWith('up'), from = q.q.match(/après (.+) \?$/)[1];
      expect((pc(right) - pc(from) + 12) % 12).toBe(up ? 1 : 11);                    // un demi-ton plus haut, ou plus bas
      expect(right).toMatch(up ? /^[^♭]+$/ : /^[^♯]+$/);                              // dièses en montant, bémols en descendant
      for (const c of q.choices) if (c !== right) expect(pc(c)).not.toBe(pc(right)); // jamais un leurre de même son
      expect((q.play[1] - q.play[0] + 12) % 12).toBe(up ? 1 : 11);
    }
  }
  for (const k of ['n', 'semi', 'up', 'dn']) expect(kinds.has(k), k).toBe(true);
});

test('AC4. leçon « Modulations et tons voisins » : voisins recalculés par l’armure', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  const qs = await page.evaluate(() => Array.from({ length: 800 }, () => sfModQ()));
  for (const q of qs) {
    expect(new Set(q.choices).size).toBe(q.choices.length);
    const right = q.choices[q.ans];
    if (q.k === 'def') expect(right).toBe('une modulation');
    if (q.k === 'n5') expect(right).toBe('5');
    if (/^(v|rel)/.test(q.k)) {
      const X = q.q.match(/(?:voisin de|armure que) (.+ (?:majeur|mineur)) \?$/)[1], [s, mode] = sig(X);
      const voisin = k => { const [t, m] = sig(k); return (t === s && m !== mode) || (Math.abs(t - s) === 1); };
      if (q.k.startsWith('rel')) {                                                    // même armure : le relatif, et lui seul
        for (const c of q.choices) expect(sig(c)[0] === s && sig(c)[1] !== mode, `${X} / ${c}`).toBe(c === right);
      } else for (const c of q.choices) expect(voisin(c), `${X} / ${c}`).toBe(c === right);   // exactement un ton voisin
    }
  }
});

test('AC5. leçon « Changer de mesure » : double barre, mesures à 5 et 7 temps, deux mesures dessinées', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  const qs = await page.evaluate(() => Array.from({ length: 400 }, () => sfChmQ()));
  const TK = d => Math.round(d * 12), BAR = { '2/4': 24, '3/4': 36, '4/4': 48, '5/4': 60, '7/4': 84 };
  let two = 0;
  for (const q of qs) {
    const right = q.choices[q.ans];
    expect(new Set(q.choices).size).toBe(q.choices.length);
    if (q.k === 'dbl') expect(right).toBe('Après une double barre de mesure');
    if (/^n[57]$/.test(q.k)) { const r = q.draw.rhythm; expect(right).toBe(q.k[1]); expect(r.count).toBe(false); expect(r.ev.reduce((a, e) => a + TK(e.d), 0)).toBe(BAR[r.m]); }
    if (/^two/.test(q.k)) { two++; const r = q.draw.rhythm; expect(r.m).not.toBe(r.m2); expect(right).toBe(r.m2[0]);
      expect(r.ev.reduce((a, e) => a + TK(e.d), 0)).toBe(BAR[r.m]); expect(r.ev2.reduce((a, e) => a + TK(e.d), 0)).toBe(BAR[r.m2]); }
    if (q.k === 'op32') expect(right).toBe('cinq et sept temps');
  }
  expect(two).toBeGreaterThan(50);
  // Dessin : deux lignes, deux chiffrages, double barre ; la portée revient à son format ensuite
  // @ts-ignore
  const r = await page.evaluate(() => { sfDraw({ rhythm: { m: '3/4', ev: ryGen(5, '3/4'), m2: '2/4', ev2: ryGen(5, '2/4') } }); const svg = document.getElementById('sf-staff');
    const out = [svg.getAttribute('viewBox'), [...svg.querySelectorAll('.ry-sig')].map(t => t.textContent).join(''), svg.querySelectorAll('.ry-dbl').length];
    sfDraw({ clef: 'sol', notes: [{ d: 30 }] }); out.push(svg.getAttribute('viewBox')); return out; });
  expect(r).toEqual(['0 0 320 230', '3424', 1, '0 6 320 150']);
});

test('AC6. exercices 9 et 10 de main gauche : mesures complètes, doigtés, hors de la rotation automatique de la séance', async ({ page }) => {
  await page.goto('./#gauche');
  await expect(page.locator('#ex-list article')).toHaveCount(10);
  // @ts-ignore
  const r = await page.evaluate(() => ['ex9', 'ex10'].map(id => { const x = EX.find(e => e.id === id), bars = exBars(x);
    return { adv: x.adv, bars: bars.map(b => b.lh.reduce((a, e) => a + e[1], 0)), fingers: bars.every(b => b.lh.every(e => e[2] && e[2].length === e[0].length)),
      reps: x.s.filter(e => e[1] === .5).length, low: Math.min(...x.s.flatMap(e => [].concat(e[0]))) }; }));
  for (const x of r) { expect(x.adv).toBe(true); expect(x.bars.every(b => b === 4)).toBe(true); expect(x.fingers).toBe(true); }
  expect(r[0].reps).toBe(24);                                                       // 24 croches répétées
  // Séance : les exercices proposés automatiquement restent ceux d'avant (1 à 8)
  // @ts-ignore
  const pool = new Set();
  for (let d = 0; d < 10; d++) {                                                     // dix jours de suite, tous les morceaux
    await page.clock.setFixedTime(new Date(2026, 0, 5 + d, 10));
    // @ts-ignore
    for (const id of await page.evaluate(() => { const out = []; S.meta = S.meta || {}; for (const id of Object.keys(WORK).filter(k => !WORK[k].ex && !WORK[k].mine)) { S.meta.focus = id;
      const b = dayPlan().find(x => String(x[4] || '').startsWith('ex:')); if (b) out.push(b[4].slice(3)); } delete S.meta.focus; return out; })) pool.add(id);
  }
  expect([...pool].sort()).toEqual(['ex1', 'ex2', 'ex3', 'ex4', 'ex5', 'ex6', 'ex7', 'ex8']);
});

test('AC7. aucun recul : le niveau enregistré est le plus haut atteint ; les leçons ajoutées ne font reculer personne', async ({ page }) => {
  await page.goto('./#solfege');
  // Élève de la v75 arrivé au niveau Avancé avec « Les mesures » et « Le 6/8 » (données fictives)
  // @ts-ignore
  await page.evaluate(() => { const v75 = ['sol', 'fa', 'durees', 'mesures', 'tons', 'termes', 'composees', 'alt', 'armure', 'interv', 'accords', 'mix'];
    S.solf.les = Object.fromEntries(v75.map(id => [id, 10])); S.solf.ov = 3; renderSolf(); });
  // @ts-ignore
  expect(await page.evaluate(() => sfOverall().lv)).toBe(3);                         // « La gamme chromatique » et « Changer de mesure » ne le font pas reculer
  await expect(page.locator('#sf-lessons details')).toHaveCount(20);
  // Nouvel élève : le niveau monte et ne redescend pas
  // @ts-ignore
  expect(await page.evaluate(() => { S.solf.les = { sol: 10, fa: 10, durees: 10, mesures: 10, tons: 10, termes: 10 }; S.solf.ov = 1; const a = sfOverall().lv; delete S.solf.les.sol; return [a, sfOverall().lv, S.solf.ov]; })).toEqual([2, 2, 2]);
});

test('AC8. format iPhone : carte lisible, liens à 44 px, aucun débordement', async ({ page }) => {
  await page.goto('./#alkan');
  await expect(page.locator('#ak-cur')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  for (const h of await page.locator('#ak-cur a.btn, #ak-cur button').evaluateAll(bs => bs.map(b => b.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
  const ok = await page.locator('#ak-cur').evaluate(c => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('li, a, button, p')].every(e => e.getBoundingClientRect().right <= r.right + 1); });
  expect(ok).toBe(true);
});
