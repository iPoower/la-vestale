// @ts-check
// Oreille, formation musicale : intervalles, dictée rythmique, dictée mélodique (format iPhone, Chromium et WebKit).
// Chaque test relève ce que l'app JOUE vraiment (appels à playNote et aux clics du métronome), puis recalcule de son côté,
// sans lire l'état de l'app, la réponse attendue : demi-tons et nom de l'intervalle, rythme (attaques et durées), notes de la mélodie.
// C'est cette réponse calculée qui est donnée à l'app, qui doit la juger juste ; une réponse fausse doit être jugée fausse.
const { test, expect, devices } = require('@playwright/test');

const { defaultBrowserType, ...iphone } = devices['iPhone 11 Pro Max'];
test.use(iphone);

// Espion : chaque note jouée [midi, début (s), durée (s)] et chaque clic du métronome [début (s), sorte].
const ESPION = () => {
  // @ts-ignore
  window.__n = []; window.__k = [];
  document.addEventListener('DOMContentLoaded', () => {
    // @ts-ignore
    const pn = window.playNote, ck = window.click;
    // @ts-ignore
    window.playNote = function (...a) { window.__n.push([a[0], a[1], a[2]]); return pn.apply(this, a); };
    // @ts-ignore
    window.click = function (...a) { window.__k.push([a[0], a[1]]); return ck.apply(this, a); };
  });
};
test.beforeEach(async ({ page }) => { await page.addInitScript(ESPION); });

// @ts-ignore
const vider = page => page.evaluate(() => { window.__n = []; window.__k = []; });
// @ts-ignore
const notes = page => page.evaluate(() => window.__n.slice());
// @ts-ignore
const clics = page => page.evaluate(() => window.__k.slice());
const fb = page => page.locator('#ox-fb');
const mode = async (page, x) => { await page.locator(`#ox-mode button[data-x="${x}"]`).click(); await expect(page.locator('#ox-mode button.on')).toHaveAttribute('data-x', x); };
const niveau = async (page, l) => { await page.locator(`#ox-lvl button[data-l="${l}"]`).click(); await expect(page.locator('#ox-lvl button.on')).toHaveAttribute('data-l', String(l)); };
/** Nouvelle question (« Suivant » la joue) ; renvoie les notes jouées. */
const suivante = async (page, n) => {
  await vider(page); await page.locator('#ox-next').click();
  await expect.poll(async () => (await notes(page)).length).toBeGreaterThanOrEqual(n);
  await expect(fb(page)).toHaveText('');
  return notes(page);
};

// Noms attendus, écrits ici à la main (et non repris de l'app), par nombre de demi-tons.
const NOM1 = { 1: 'Seconde', 2: 'Seconde', 3: 'Tierce', 4: 'Tierce', 7: 'Quinte', 12: 'Octave' };
const NOM = { 1: 'Seconde mineure', 2: 'Seconde majeure', 3: 'Tierce mineure', 4: 'Tierce majeure', 5: 'Quarte juste', 6: 'Triton', 7: 'Quinte juste',
  8: 'Sixte mineure', 9: 'Sixte majeure', 10: 'Septième mineure', 11: 'Septième majeure', 12: 'Octave juste' };

test('OF1. intervalles : l’écart joué (en demi-tons) donne la bonne réponse, aux 3 niveaux ; une réponse fausse est refusée', async ({ page }) => {
  await page.goto('./#oreille');
  await expect(page.locator('#ox-mode button.on')).toHaveText('Intervalles');
  for (const lv of [1, 2, 3]) {
    await niveau(page, lv);
    const vus = new Set(), sens = new Set();
    for (let q = 0; q < 14; q++) {
      const n = await suivante(page, 2);
      expect(n.length).toBe(2);
      const [[a, ta], [b, tb]] = n, s = Math.abs(b - a);
      const dir = Math.abs(tb - ta) < 1e-6 ? 'ensemble' : b > a ? 'monte' : 'descend';
      sens.add(dir); vus.add(s);
      expect(s).toBeGreaterThanOrEqual(1); expect(s).toBeLessThanOrEqual(12);
      if (lv < 3) expect(dir).toBe('monte');
      if (lv === 1) expect([1, 2, 3, 4, 7, 12]).toContain(s);
      if (lv === 2) expect(s).not.toBe(6);
      await expect(page.locator('#ox-q')).toContainText(dir === 'ensemble' ? 'ensemble' : dir === 'monte' ? 'plus aiguë' : 'plus grave');
      const juste = (lv === 1 ? NOM1 : NOM)[s];
      if (q % 4 === 3) {                                                    // une réponse fausse sur quatre
        const faux = (await page.locator('#ox-ans button').allTextContents()).find(t => t !== juste);
        await page.locator('#ox-ans button', { hasText: new RegExp('^' + faux + '$') }).click();
        await expect(fb(page)).toHaveClass(/ko/);
        await expect(page.locator('#ox-ans button.ok')).toHaveText(juste);
      } else {
        await page.locator('#ox-ans button', { hasText: new RegExp('^' + juste + '$') }).click();
        await expect(fb(page)).toHaveClass(/ok/);
      }
      await expect(fb(page)).toContainText(`(${s} demi-ton${s > 1 ? 's' : ''})`);
    }
    expect(vus.size).toBeGreaterThanOrEqual(3);                             // ça varie
    if (lv === 3) expect(sens.size).toBeGreaterThanOrEqual(2);
  }
  // Scores par niveau, gardés dans le téléphone
  // @ts-ignore
  const sc = await page.evaluate(() => JSON.parse(localStorage.getItem(LS)).stats.oreille);
  for (const k of ['int1', 'int2', 'int3']) { expect(sc[k].ok + sc[k].ko).toBe(14); expect(sc[k].ko).toBe(3); }
});

// Rythme entendu → cellules à toucher. Calcul indépendant : attaques relevées par rapport au 5e clic (fin du décompte),
// durées relevées (la note dure 85 % de sa valeur), silences = les vides entre les notes, coupés à la barre de mesure.
const NOTE_CELL = { 1: 'Noire', 2: 'Blanche', 4: 'Ronde' };
function cellules(n, k, nb, demiPause) {
  const ks = k.map(x => x[0]).sort((a, b) => a - b), spq = ks[1] - ks[0], t0 = ks[4], r = x => Math.round(x * 4) / 4;
  expect(ks.length).toBe(4 + 4 * nb);                                     // décompte + un clic par temps
  const ev = n.map(([m, t, d]) => { expect(m).toBe(72); return { o: r((t - t0) / spq), d: r(d / (0.85 * spq)) }; }).sort((a, b) => a.o - b.o);
  const out = [], silence = (a, b) => {                                    // de a à b (en temps), sans franchir une barre
    for (let x = a; x < b - 1e-9;) { const fin = Math.min(b, Math.floor(x / 4) * 4 + 4), g = fin - x;
      if (demiPause && g >= 2 && Math.abs(x % 1) < 1e-9) { out.push('Demi-pause'); x += 2; } else { out.push('Soupir'); x += 1; } } };
  let t = 0;
  for (let i = 0; i < ev.length; i++) {
    const e = ev[i]; if (e.o > t) silence(t, e.o);
    if (e.d === 0.5) { expect(ev[i + 1].d).toBe(0.5); expect(e.o % 1).toBe(0); out.push('Deux croches'); t = ev[i + 1].o + 0.5; i++; continue; }
    if (e.d === 1.5) { expect(ev[i + 1].d).toBe(0.5); out.push('Noire pointée et croche'); t = ev[i + 1].o + 0.5; i++; continue; }
    expect(NOTE_CELL[e.d]).toBeTruthy(); out.push(NOTE_CELL[e.d]); t = e.o + e.d;
  }
  if (t < 4 * nb) silence(t, 4 * nb);
  return { out, ev };
}

test('OF2. dictée rythmique : le rythme joué, reconstruit à part, est jugé juste (niveaux 1 à 4, 1 et 2 mesures) ; un autre est jugé faux', async ({ page }) => {
  await page.goto('./#oreille');
  await mode(page, 'ryd');
  await expect(page.locator('#ox-staff')).toBeVisible();
  for (const [lv, deux] of [[1, false], [2, false], [3, false], [4, false], [2, true], [4, true]]) {
    await niveau(page, lv);
    if ((await page.locator('#ox-two').isChecked()) !== deux) await page.locator('#ox-two').click();
    const nb = deux ? 2 : 1;
    for (let q = 0; q < 4; q++) {
      await vider(page); await page.locator('#ox-next').click();
      await expect.poll(async () => (await clics(page)).length).toBe(4 + 4 * nb);
      const { out, ev } = cellules(await notes(page), await clics(page), nb, q % 2 === 1);
      if (lv === 1) expect(out.every(c => c === 'Noire' || c === 'Blanche')).toBe(true);
      const faux = q === 3;
      const rep = faux ? Array(4 * nb).fill('Noire') : out;
      if (faux && rep.join() === out.join()) rep.splice(0, 2, 'Blanche');
      await expect(page.locator('#ox-ok')).toBeDisabled();
      for (const c of rep) await page.locator(`#ox-ans button[aria-label="${c}"]`).click();
      await expect(page.locator('#ox-ok')).toBeEnabled();
      await expect(page.locator('#ox-ans button:not([disabled])')).toHaveCount(0);   // mesure(s) pleine(s) : plus rien ne rentre
      await page.locator('#ox-ok').click();
      await expect(fb(page)).toHaveClass(faux ? /ko/ : /ok/);
      await expect(page.locator('#ox-sol')).toBeVisible();
      await expect(page.locator('#ox-sol .ry-n')).toHaveCount(ev.length);   // la correction montre toutes les notes jouées
      if (faux) await expect(page.locator(`#ox-staff .ry-n[fill="#b4432c"], #ox-staff .ry-n[stroke="#b4432c"]`).first()).toBeVisible();
    }
  }
});

test('OF3. dictée rythmique : « Effacer » retire la dernière cellule ; une cellule qui déborde de la mesure est refusée', async ({ page }) => {
  await page.goto('./#oreille');
  await mode(page, 'ryd');
  await niveau(page, 2);
  const ronde = page.locator('#ox-ans button[aria-label="Ronde"]');
  await page.locator('#ox-ans button[aria-label="Noire"]').click();
  await expect(ronde).toBeDisabled();                                       // 3 temps restants : la ronde ne rentre plus
  await expect(page.locator('#ox-staff .ry-n')).toHaveCount(1);
  await page.locator('#ox-undo').click();
  await expect(page.locator('#ox-staff .ry-n')).toHaveCount(0);
  await expect(ronde).toBeEnabled();
  await expect(page.locator('#ox-undo')).toBeDisabled();
});

// Mélodie : MIDI → degré (Do4 = 28), calcul fait ici. Seules les touches blanches sont attendues (Do majeur).
const BLANCHES = [0, 2, 4, 5, 7, 9, 11], NOMS = ['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si'];
const degre = m => { const i = BLANCHES.indexOf(m % 12); expect(i).toBeGreaterThanOrEqual(0); return (Math.floor(m / 12) - 1) * 7 + i; };

test('OF4. dictée mélodique : les notes jouées, retrouvées à part, sont jugées justes ; octave automatique et ▲ ▼ ; une note fausse est refusée', async ({ page }) => {
  await page.goto('./#oreille');
  await mode(page, 'mel');
  for (const lv of [1, 2]) {
    await niveau(page, lv);
    let sauts = 0;
    for (let q = 0; q < 8; q++) {
      const n = await suivante(page, lv === 1 ? 4 : 5);
      const ds = n.map(x => degre(x[0]));
      expect(ds.length).toBe(lv === 1 ? 4 : 5);
      for (let i = 1; i < ds.length; i++) {
        const p = Math.abs(ds[i] - ds[i - 1]);
        if (lv === 1) expect(p).toBe(1); else { expect(p).toBeGreaterThanOrEqual(1); expect(p).toBeLessThanOrEqual(4); }
        if (p === 4) sauts++;
      }
      if (lv === 2) expect(ds.some((d, i) => i && Math.abs(d - ds[i - 1]) >= 2)).toBe(true);
      // La 1re note est donnée : dessinée et nommée
      await expect(page.locator('#ox-staff .ox-n')).toHaveCount(1);
      await expect(page.locator('#ox-staff .ox-n')).toHaveAttribute('data-d', String(ds[0]));
      await expect(page.locator('#ox-q')).toContainText(NOMS[ds[0] % 7]);
      const faux = q === 7;
      for (let i = 1; i < ds.length; i++) {
        let cible = ds[i];
        if (faux && i === ds.length - 1) cible += cible % 7 === 6 ? -1 : 1;  // dernière note : une touche à côté
        await page.locator('#ox-ans button', { hasText: new RegExp('^' + NOMS[cible % 7] + '$') }).click();
        const delta = ((cible - ds[i - 1]) % 7 + 7 + 3) % 7 - 3, place = ds[i - 1] + delta;   // la plus proche de la note d'avant
        await expect(page.locator('#ox-staff .ox-n').last()).toHaveAttribute('data-d', String(place));
        if (place !== cible) await page.locator(`#ox-oct button[data-k="${cible > place ? 1 : -1}"]`).click();
        await expect(page.locator('#ox-staff .ox-n').last()).toHaveAttribute('data-d', String(cible));
      }
      await page.locator('#ox-ok').click();
      await expect(fb(page)).toHaveClass(faux ? /ko/ : /ok/);
      for (const d of ds) await expect(fb(page)).toContainText(NOMS[d % 7]);
      await expect(page.locator('#ox-sol .ox-n')).toHaveCount(ds.length);
      if (faux) await expect(page.locator('#ox-staff .ox-n[fill="#b4432c"]')).toHaveCount(1);
    }
    if (lv === 2) test.info().annotations.push({ type: 'sauts de quinte', description: String(sauts) });
  }
});

test('OF5. points faibles : +2 par erreur, −1 par réussite, plafond 12 ; un intervalle très raté sort plus souvent, jamais seul', async ({ page }) => {
  await page.goto('./#oreille');
  // Une erreur sur l'intervalle joué : son poids monte de 2 (clé recalculée ici depuis les notes jouées)
  const [[a], [b]] = await suivante(page, 2), s = Math.abs(b - a);
  const faux = (await page.locator('#ox-ans button').allTextContents()).find(t => t !== NOM1[s]);
  await page.locator('#ox-ans button', { hasText: new RegExp('^' + faux + '$') }).click();
  await expect(fb(page)).toHaveClass(/ko/);
  // @ts-ignore
  const ow = () => page.evaluate(() => (JSON.parse(localStorage.getItem(LS)).stats.ow) || {});
  expect(await ow()).toEqual({ ['i' + s]: 2 });
  // Plafond : 10 erreurs de plus restent à 12 ; une réussite retire 1
  // @ts-ignore
  await page.evaluate(k => { for (let i = 0; i < 10; i++) oxWAdd([k], false); oxWAdd([k], true); saveStats(); }, 'i' + s);
  expect(await ow()).toEqual({ ['i' + s]: 11 });
  // Tirage : quinte au plafond (12), niveau 1 (6 écarts possibles). Part attendue de la quinte : 4 / (4 + 5) ≈ 44 % ; les autres sortent toutes.
  // @ts-ignore
  const n = await page.evaluate(() => { S.stats.ow = { i7: 12 }; const c = {}; for (let i = 0; i < 3000; i++) { oxNew(false); c[OX.cur.s] = (c[OX.cur.s] || 0) + 1; } return c; });
  expect(Object.keys(n).map(Number).sort((x, y) => x - y)).toEqual([1, 2, 3, 4, 7, 12]);
  expect(n[7] / 3000).toBeGreaterThan(0.38); expect(n[7] / 3000).toBeLessThan(0.50);
});

test('OF6. données : clés propres gardées, valeurs abîmées rejetées ; sauvegarde, fusion à l’import et signature inchangée sans points faibles', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('of6')) return; sessionStorage.setItem('of6', '1');
    localStorage.setItem('vestale-studio-v1', JSON.stringify({ seances: [], stats: { lecture: {}, rythme: { lvl: 3, ok: 2, ko: 1 },
      oreille: { tension: { ok: 4, ko: 1 }, int2: { ok: 3, ko: 1 }, mel1: { ok: 1, ko: 0 }, bidon: { ok: 9, ko: 9 } },
      ow: { i7: 5, 'r:n0.5': 3, 'm:+2': 20, 'm:-3': 0, zz: 4, i13: 2, 'r:n3': 2 } } }));
  });
  await page.goto('./#oreille');
  // @ts-ignore
  const st = await page.evaluate(() => S.stats);
  expect(st.oreille).toEqual({ tension: { ok: 4, ko: 1 }, int2: { ok: 3, ko: 1 }, mel1: { ok: 1, ko: 0 } });
  expect(st.ow).toEqual({ i7: 5, 'r:n0.5': 3 });
  expect(st.rythme).toEqual({ lvl: 3, ok: 2, ko: 1 });                      // le reste ne bouge pas
  // Sauvegarde : les points faibles partent dans le fichier
  // @ts-ignore
  expect(await page.evaluate(() => backupContent().stats.ow)).toEqual({ i7: 5, 'r:n0.5': 3 });
  // Fusion : au plus haut, clé par clé ; une clé abîmée du fichier est ignorée
  // @ts-ignore
  await page.evaluate(() => mergeInto(cleanData({ seances: [], stats: { lecture: {}, oreille: { int2: { ok: 1, ko: 7 } }, ow: { i7: 2, 'm:+2': 6, x: 3 } } }), ['stats']));
  // @ts-ignore
  expect(await page.evaluate(() => [S.stats.ow, S.stats.oreille.int2])).toEqual([{ i7: 5, 'r:n0.5': 3, 'm:+2': 6 }, { ok: 3, ko: 7 }]);
  // Sans points faibles : même signature qu'avant (pas de fausse alerte « à sauvegarder » après la mise à jour)
  // @ts-ignore
  expect(await page.evaluate(() => backupSignature({ seances: [], stats: { lecture: {}, oreille: {} } }) === backupSignature({ seances: [], stats: { lecture: {}, oreille: {}, ow: {} } }))).toBe(true);
  // Le score affiché suit le niveau choisi
  await page.locator('#ox-lvl button[data-l="2"]').click();
  await expect(page.locator('#ox-rate')).toHaveText('30 % sur 10');
});

test('OF7. séance du jour : le bloc « Oreille » ouvre directement les intervalles', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-16T10:00:00'));          // jour où la séance propose l'oreille
  await page.goto('./#oreille');
  await mode(page, 'mel');
  await page.goto('./#seance');
  const li = page.locator('#blocks li', { hasText: 'Oreille' });
  await expect(li).toContainText('une série courte d’intervalles');
  await li.locator('a').click();
  await expect(page).toHaveURL(/#oreille$/);
  await expect(page.locator('#ox-mode button.on')).toHaveText('Intervalles');
  await expect(page.locator('#ox-card')).toBeInViewport();
});

test('OF8. iPhone : boutons d’au moins 44 px, rien ne déborde, dans les 3 exercices', async ({ page }) => {
  await page.goto('./#oreille');
  for (const x of ['int', 'ryd', 'mel']) {
    await mode(page, x);
    for (const l of x === 'int' ? [1, 3] : x === 'ryd' ? [4] : [2]) {
      await niveau(page, l);
      const r = await page.evaluate(() => ({
        scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        petits: [...document.querySelectorAll('#ox-card button')].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null)
          .map(e => [e.textContent, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => +h < 44),
        hors: [...document.querySelectorAll('#ox-card button, #ox-card svg')].filter(e => /** @type {HTMLElement} */ (e).getClientRects().length)
          .filter(e => { const b = e.getBoundingClientRect(); return b.left < 0 || b.right > innerWidth; }).length }));
      expect(r).toEqual({ scroll: 0, petits: [], hors: 0 });
    }
  }
});
