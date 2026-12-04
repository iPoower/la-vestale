// @ts-check
// Rythme 1er cycle : carte Rythme à 8 niveaux (doubles croches, triolets, syncopes et liaisons, 3/4 et 6/8, option 2 mesures),
// leçons « Les mesures » et « Mesures composées : le 6/8 ». Les contrôles recalculent tout de façon indépendante,
// en douzièmes de noire (entiers) : durée exacte de chaque mesure, dessin conforme aux valeurs, sons joués aux bons instants.
const { test, expect } = require('@playwright/test');
const { aller } = require('./aller');

const LS = 'vestale-studio-v1';
const TK = d => { const t = d * 12; if (Math.abs(t - Math.round(t)) > 1e-9) throw new Error('durée non exprimable : ' + d); return Math.round(t); };
// Valeurs permises par niveau (en noires), 4/4 ; niveau 8 : par mesure
const VAL = { 1: [1, 2], 2: [1, 2, 4], 3: [1, 2, 4, .5], 4: [1, 2, 4, .5, 1.5], 5: [1, 2, 4, .5, 1.5, .25], 6: [1, 2, 4, .5, 1.5, .25, 1 / 3], 7: [1, 2, 4, .5, 1.5, .25, 1 / 3] };
const BAR = { '4/4': 48, '3/4': 36, '2/4': 24, '6/8': 36 }, PULSE = { '4/4': 12, '3/4': 12, '2/4': 12, '6/8': 18 };

test('RC1. chaque mesure générée fait exactement sa durée, avec les valeurs du niveau et sa nouveauté ; niveau 8 en 3/4 et en 6/8', async ({ page }) => {
  test.setTimeout(120000);                                                           // milliers de rythmes générés et vérifiés
  await page.goto('./#lecture');
  // @ts-ignore
  const gen = await page.evaluate(() => { const out = {}; for (let lvl = 1; lvl <= 8; lvl++) { out[lvl] = []; for (let k = 0; k < 200; k++) { RY.lvl = lvl; RY.nb = 1 + (k % 2); ryNew(); out[lvl].push({ m: RY.m, nb: RY.nb, ev: RY.ev }); } } return out; });
  for (let lvl = 1; lvl <= 8; lvl++) {
    const meters = new Set();
    for (const { m, nb, ev } of gen[lvl]) {
      meters.add(m);
      expect(lvl < 8 ? m : 'ok').toBe(lvl < 8 ? '4/4' : 'ok');
      const tot = ev.reduce((a, e) => a + TK(e.d), 0);
      expect(tot, `niveau ${lvl} ${m}`).toBe(BAR[m] * nb);                         // durée exacte
      expect(ev.some(e => !e.r)).toBe(true);
      if (lvl < 8) for (const e of ev) expect(VAL[lvl].some(v => TK(v) === TK(e.d)) || (e.tie && lvl >= 7), `${lvl}:${e.d}`).toBe(true);
      // aucune note ne déborde d'une barre de mesure (une liaison reste dans la mesure)
      let t = 0; for (const e of ev) { const a = t, z = t + TK(e.d); expect(Math.floor(a / BAR[m])).toBe(Math.floor((z - 1) / BAR[m])); t = z; }
      // triolets : par 3, dans un même temps
      t = 0; const trip = []; for (const e of ev) { if (e.t) trip.push(t); t += TK(e.d); }
      expect(trip.length % 3).toBe(0);
      for (let i = 0; i < trip.length; i += 3) { expect(trip[i] % 12).toBe(0); expect(trip[i + 2] - trip[i]).toBe(8); }
      if (m === '6/8') for (const e of ev) expect([6, 12, 18, 36]).toContain(TK(e.d));  // croche, noire, noire pointée, blanche pointée
    }
    if (lvl === 8) expect([...meters].sort()).toEqual(['3/4', '6/8']);
  }
  // @ts-ignore
  expect(await page.evaluate(() => JSON.stringify([1, 2, 3, 4].map(l => RY_CELLS[l])))).toBe(JSON.stringify([[[1], [2]], [[1], [2], [4], ['r1'], ['r2']], [[1], [2], [4], ['r1'], ['r2'], [.5, .5]], [[1], [2], [4], ['r1'], ['r2'], [.5, .5], [1.5, .5]]]));
  for (const { m, ev } of gen[8]) if (m === '3/4') for (const e of ev) { expect([3, 6, 12, 18, 24, 36]).toContain(TK(e.d)); if (e.r) expect(TK(e.d)).toBe(12); }   // pas de demi-pause en 3/4
  const has = (lvl, f) => gen[lvl].every(({ ev }) => ev.some(f));
  expect(has(5, e => TK(e.d) === 3)).toBe(true);                                    // doubles croches
  expect(has(6, e => e.t)).toBe(true);                                              // triolet
  expect(has(7, e => e.sy || e.tie)).toBe(true);                                    // syncope ou liaison
});

test('RC2. le dessin correspond aux valeurs : position, tête, point, liaison, triolet, crochets et ligatures', async ({ page }) => {
  test.setTimeout(120000);                                                           // milliers de rythmes générés et vérifiés
  await page.goto('./#lecture');
  for (let run = 0; run < 120; run++) {
    const lvl = 5 + (run % 4), nb = 1 + (run % 2);
    // @ts-ignore
    const r = await page.evaluate(([lvl, nb]) => { RY.lvl = lvl; RY.nb = nb; ryNew(); const svg = document.getElementById('ry-staff');
      return { m: RY.m, ev: RY.ev, vb: svg.getAttribute('viewBox'),
        heads: [...svg.querySelectorAll('.ry-n')].map(e => ({ o: +e.dataset.o, d: +e.dataset.d, b: +e.dataset.b, x: +e.getAttribute('cx'), hollow: e.getAttribute('fill') === 'none' })),
        rests: svg.querySelectorAll('.ry-r').length, dots: svg.querySelectorAll('.ry-dot').length, ties: svg.querySelectorAll('.ry-tie').length,
        trips: svg.querySelectorAll('.ry-3').length, flags: [...svg.querySelectorAll('.ry-fl')].map(f => f.getAttribute('d')),
        beams: [...svg.querySelectorAll('.ry-bm')].map(b => [+b.getAttribute('x'), +b.getAttribute('x') + +b.getAttribute('width'), +b.getAttribute('y')]),
        beams2: svg.querySelectorAll('.ry-bm2').length }; }, [lvl, nb]);
    // Développement indépendant : une figure par note (deux pour une note liée), positions en douzièmes
    const figs = []; let t = 0;
    for (const e of r.ev) for (const d of (e.tie || [e.d])) { figs.push({ t, d: TK(d), r: e.r, trip: !!e.t }); t += TK(d); }
    const notes = figs.filter(f => !f.r), bar = BAR[r.m], beat = 256 / (bar / 12);
    expect(r.vb).toBe(`0 0 320 ${110 * nb}`);
    expect(r.heads.length, JSON.stringify(r.ev)).toBe(notes.length);
    expect(r.rests).toBe(figs.length - notes.length);
    notes.forEach((f, i) => {
      const h = r.heads[i], o = (f.t % bar) / 12;
      expect(h.b).toBe(Math.floor(f.t / bar));
      expect(Math.abs(h.o - o)).toBeLessThan(1e-3);
      expect(Math.abs(h.x - (48 + o * beat))).toBeLessThan(1e-3);                     // abscisse proportionnelle au temps
      expect(Math.round(h.d * 12)).toBe(f.d);                                        // attribut arrondi à 4 décimales
      expect(h.hollow).toBe(f.d >= 24);                                               // blanche, blanche pointée, ronde : tête vide
    });
    expect(r.dots).toBe(notes.filter(f => f.d === 18 || f.d === 36).length);
    expect(r.ties).toBe(r.ev.filter(e => e.tie).length);
    expect(r.trips).toBe(notes.filter(f => f.trip).length / 3);
    // Chaque note de moins d'un temps a un crochet ou se trouve sous une ligature ; les doubles croches liées ont leur 2e ligature
    const short = r.heads.filter(h => Math.round(h.d * 12) < 12);
    const stemX = h => h.x + 7, under = h => r.beams.some(([a, z, y]) => stemX(h) >= a - 1e-6 && stemX(h) <= z + 1e-6 && Math.abs(y - (58 + h.b * 110 - 41)) < 1e-6);
    const flagged = short.filter(h => !under(h));
    expect(r.flags.length).toBe(flagged.reduce((a, h) => a + (Math.round(h.d * 12) === 3 ? 2 : 1), 0));
    if (notes.some((f, i) => f.d === 3 && notes[i + 1] && notes[i + 1].d === 3 && notes[i + 1].t === f.t + 3)) expect(r.beams2).toBeGreaterThan(0);
    // chaque ligature couvre des notes d'un seul temps
    for (const [a, z, y] of r.beams) { const hs = r.heads.filter(h => h.x + 7 >= a - 1e-6 && h.x + 7 <= z + 1e-6 && Math.abs(y - (58 + h.b * 110 - 41)) < 1e-6);
      expect(hs.length).toBeGreaterThanOrEqual(2); expect(new Set(hs.map(h => h.b + ':' + Math.floor(Math.round(h.o * 12) / PULSE[r.m]))).size).toBe(1); }
  }
});

test('RC3. jeu : décompte d’une mesure puis le rythme ; en 6/8, deux clics par mesure et tempo à la noire pointée', async ({ page }) => {
  await page.goto('./#lecture');
  // @ts-ignore
  const r = await page.evaluate(() => {
    const clicks = [], notes = [], oc = window.click, op = window.playNote;
    window.click = (t, kind, bus) => { clicks.push([t, kind]); return oc(t, kind, bus); };
    window.playNote = (m, t, d, v, bus) => { if (m === 72) notes.push(t); return op(m, t, d, v, bus); };
    document.getElementById('ry-bpm').value = '60';
    RY.lvl = 8; RY.nb = 2; RY.m = '6/8';
    RY.ev = [{ d: .5, r: false }, { d: .5, r: false }, { d: .5, r: false }, { d: 1.5, r: false }, { d: 1, r: false }, { d: .5, r: false }, { d: 1.5, r: false }];
    ryDraw(); ryPlay(false);
    const out = { clicks: clicks.map(c => [+(c[0] - clicks[0][0]).toFixed(4), c[1]]), notes: notes.map(t => +(t - RY.barStart).toFixed(4)), unit: document.getElementById('ry-unit').textContent };
    ryStop(); window.click = oc; window.playNote = op; return out; });
  // Noire pointée = 60 → 1 s par temps ; décompte de 2 temps, puis 2 mesures de 2 temps
  expect(r.clicks).toEqual([[0, 'acc'], [1, 'beat'], [2, 'acc'], [3, 'beat'], [4, 'acc'], [5, 'beat']]);
  // Croche = 1/3 s : attaques à 0, ⅓, ⅔, 1, 2, 2⅔, 3
  const want = [0, 1 / 3, 2 / 3, 1, 2, 8 / 3, 3];
  r.notes.forEach((t, i) => expect(Math.abs(t - want[i])).toBeLessThan(2e-3));
  expect(r.notes.length).toBe(7);
});

test('RC4. frappe juste sur deux mesures de doubles croches et de triolet : « Réussi »', async ({ page }) => {
  await page.goto('./#lecture');
  await page.locator('#ry-bpm').fill('50');
  await page.locator('#ry-lvl button[data-l="6"]').click();
  await page.locator('#ry-two').check();
  await page.evaluate(() => {
    // @ts-ignore
    RY.ev = [{ d: .5, r: false }, { d: .25, r: false }, { d: .25, r: false }, { d: 1 / 3, r: false, t: 1 }, { d: 1 / 3, r: false, t: 1 }, { d: 1 / 3, r: false, t: 1 }, { d: 2, r: false }, { d: 4, r: false }];
    // @ts-ignore
    RY.exp = ryOnsets(RY.ev); ryDraw();
  });
  await expect(page.locator('#ry-staff')).toHaveAttribute('viewBox', '0 0 320 220');
  await page.locator('#ry-go').click();
  await expect(page.locator('#ry-fb')).toContainText('Décompte : 1, 2, 3, 4');
  await page.evaluate(async beats => {
    // @ts-ignore
    const st = RY.barStart, spb = 60 / +document.querySelector('#ry-bpm').value, sleep = ms => new Promise(r => setTimeout(r, ms));
    // @ts-ignore
    for (const b of beats) { while (AC.currentTime < st + b * spb) await sleep(2); document.querySelector('#ry-tap').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }
  }, [0, .5, .75, 1, 4 / 3, 5 / 3, 2, 4]);
  await expect(page.locator('#ry-fb')).toContainText('Réussi', { timeout: 15000 });
});

test('RC4b. un mauvais rythme ne passe pas : croche et deux doubles au lieu d’un triolet ; en 6/8, croche – noire au lieu de noire – croche', async ({ page }) => {
  await page.goto('./#lecture');
  // @ts-ignore
  const r = await page.evaluate(() => { const out = [];
    for (const bpm of [60, 80, 100]) { const spb = 60 / bpm;
      out.push(ryJudge([0, 1 / 3, 2 / 3, 1], [0, .5, .75, 1].map(x => x * spb), spb).success);          // triolet joué « croche + 2 doubles »
      out.push(ryJudge([0, 1 / 3, 2 / 3, 1], [0, .25, .5, 1].map(x => x * spb), spb).success);          // « 2 doubles + croche »
      out.push(ryJudge([0, 1 / 3, 2 / 3, 1], [0, 1 / 3, 2 / 3, 1].map(x => x * spb), spb).success); }   // triolet juste
    const spq = 60 / 100 / 1.5;                                                                   // 6/8, noire pointée = 100
    out.push(ryJudge([0, 1, 1.5], [0, .5, 1.5].map(x => x * spq), spq).success, ryJudge([0, 1, 1.5], [0, 1, 1.5].map(x => x * spq), spq).success);
    return out; });
  expect(r).toEqual([false, false, true, false, false, true, false, false, true, false, true]);
});

test('RC5. leçons « Les mesures » et « Le 6/8 » : chaque réponse est juste, recalculée sur la mesure dessinée', async ({ page }) => {
  await page.goto('./#solfege');
  await expect(page.locator('#sf-lessons details[data-id="mesures"]')).toContainText('Les mesures');
  await expect(page.locator('#sf-lessons details[data-id="composees"]')).toContainText('Mesures composées : le 6/8');
  // @ts-ignore
  const qs = await page.evaluate(() => { const out = []; for (let i = 0; i < 600; i++) out.push(sfMesQ()); for (let i = 0; i < 600; i++) out.push(sfComQ()); return out; });
  const kinds = new Set(), sixHuit = [];
  for (const q of qs) {
    kinds.add(q.k.replace(/\d.*$/, ''));
    expect(q.ans >= 0 && q.ans < q.choices.length, q.q).toBe(true);
    expect(new Set(q.choices).size).toBe(q.choices.length);
    const right = q.choices[q.ans], r = q.draw && q.draw.rhythm;
    const tot = r ? r.ev.reduce((a, e) => a + TK(e.d), 0) : 0;
    if (/^temps/.test(q.k)) { const m = q.q.match(/(\d)\/4/)[1]; expect(right).toBe(m); expect(tot).toBe(BAR[`${m}/4`]); expect(r.count).toBe(false); }
    if (q.k === 'cro' || q.k === 'tps') expect(r.count).toBe(false);                 // le comptage donnerait la réponse
    if (/^quelle/.test(q.k)) { expect(r.sig).toBe(false); expect(tot).toBe(BAR[right]); }
    if (/^comp\d/.test(q.k)) { const m = q.q.match(/(\d\/\d)/)[1], miss = { 'une noire': 12, 'une blanche': 24, 'une blanche pointée': 36, 'une ronde': 48 }[right]; expect(tot + miss).toBe(BAR[m]); }
    if (q.k === 'comp') { expect(right).toBe('une noire pointée'); expect(tot + 18).toBe(36); }
    if (/^q[63]/.test(q.k)) {
      // Groupement des croches recalculé : en 6/8 par temps de noire pointée (18), en 3/4 par temps de noire (12)
      expect(r.m).toBe(right); expect(tot).toBe(36); expect(r.sig).toBe(false);
      let t = 0; const groups = {}; for (const e of r.ev) { if (!e.r && TK(e.d) < 12) { const g = Math.floor(t / PULSE[right]); groups[g] = (groups[g] || 0) + 1; } t += TK(e.d); }
      expect(Object.values(groups).some(n => n >= 2)).toBe(true);                    // au moins une ligature visible
      // l'explication dit vrai : groupes de croches (pas de doubles) par trois en 6/8, par deux en 3/4
      let u = 0; const cro = {}; for (const e of r.ev) { if (!e.r && TK(e.d) === 6) { const g = Math.floor(u / PULSE[right]); cro[g] = (cro[g] || 0) + 1; } u += TK(e.d); }
      expect(Math.max(0, ...Object.values(cro))).toBe(right === '6/8' ? 3 : 2);
      expect(q.ex).toContain(right === '6/8' ? 'par trois' : 'par deux');
      sixHuit.push(right);
    }
    if (q.k === 'cro') expect(right).toBe('6');
    if (q.k === 'tps') expect(right).toBe('2');
    if (q.k === 'div') expect(right).toBe('3');
    if (q.k === 'unit') expect(right).toBe('La noire pointée');
    if (/^fort/.test(q.k)) expect(right).toBe('Le 1er');
    if (q.k === 'appui4') { expect(right).toBe('Le 3e'); expect(q.q).toContain('mi-fort'); }
  }
  for (const k of ['temps', 'haut', 'bas', 'fort', 'quelle', 'comp', 'cro', 'tps', 'unit', 'div', 'q']) expect(kinds.has(k), k).toBe(true);
  const p68 = sixHuit.filter(x => x === '6/8').length / sixHuit.length;
  expect(p68).toBeGreaterThan(.3); expect(p68).toBeLessThan(.7);                    // réponse équilibrée
  // Une leçon complète se joue (10 questions)
  await page.locator('#sf-lessons details[data-id="composees"] summary').click();
  await page.locator('#sf-lessons button[data-les="composees"]').click();
  await expect(page.locator('#sf-title')).toHaveText('Leçon · Mesures composées : le 6/8');
  for (let i = 0; i < 10; i++) {
    await expect(page.locator('#sf-clock')).toHaveText(`Question ${i + 1}/10`);
    await expect(page.locator('#sf-ans button:not([disabled])').first()).toBeVisible();
    // @ts-ignore
    const a = await page.evaluate(() => SF.cur.ans);
    await page.locator(`#sf-ans button[data-i="${a}"]`).click();
  }
  await expect(page.locator('#sf-sum')).toContainText('10 justes');
});

test('RC6. aucun recul pour un élève d’avant la v75 ; un nouvel élève passe bien par les nouvelles leçons ; le niveau de rythme est gardé', async ({ page }) => {
  await page.goto('./#solfege');
  const OLD = ['sol', 'fa', 'durees', 'tons', 'termes', 'alt', 'armure', 'interv', 'accords', 'mix', 'lecture', 'intq', 'acc', 'mineur', 'final'];
  // Ancien élève : sauvegarde d'avant la v75 (pas de « ov »), les 15 leçons acquises ; rythme au niveau 4 (données fictives)
  await page.evaluate(([k, old]) => { const j = JSON.parse(localStorage.getItem(k) || '{}'); j.solf = { les: Object.fromEntries(old.map(id => [id, 10])), best: {}, hist: [], w: {}, lv: {} };
    j.stats = Object.assign({}, j.stats, { rythme: { lvl: 4, ok: 9, ko: 1 } }); localStorage.setItem(k, JSON.stringify(j)); }, [LS, OLD]);
  await page.reload();
  // @ts-ignore
  expect(await page.evaluate(() => [sfOverall().lv, sfOpen('mix', 3), S.solf.ov])).toEqual([4, true, 4]);
  await expect(page.locator('#sf-tag')).toHaveText('Avancé ✓');
  await expect(page.locator('#sf-level')).toContainText('À découvrir : « Les mesures », « Mesures composées : le 6/8 »');
  // Ancien élève au niveau Débutant terminé : il reste Intermédiaire
  await page.evaluate(([k]) => { const j = JSON.parse(localStorage.getItem(k)); j.solf.les = { sol: 10, fa: 9, durees: 10, tons: 9, termes: 10 }; delete j.solf.ov; localStorage.setItem(k, JSON.stringify(j)); }, [LS]);
  await page.reload();
  // @ts-ignore
  expect(await page.evaluate(() => sfOverall().lv)).toBe(2);
  // Nouvel élève (v75) : les 5 anciennes leçons Débutant ne suffisent pas, « Les mesures » est demandée
  // @ts-ignore
  await page.evaluate(() => { S.solf.les = { sol: 10, fa: 9, durees: 10, tons: 9, termes: 10 }; S.solf.ov = 1; renderSolf(); });
  await expect(page.locator('#sf-tag')).toHaveText('Débutant');
  await expect(page.locator('#sf-level')).toContainText('5/6 leçons de ce niveau acquises');
  // @ts-ignore
  await page.evaluate(() => { S.solf.les.mesures = 9; renderSolf(); });
  await expect(page.locator('#sf-tag')).toHaveText('Intermédiaire');
  // Le niveau enregistré est le plus haut atteint : une leçon perdue (ou ajoutée plus tard) ne le fait pas reculer
  // @ts-ignore
  expect(await page.evaluate(() => { const ov = S.solf.ov; delete S.solf.les.sol; return [ov, sfOverall().lv]; })).toEqual([2, 2]);
  // Import d'une sauvegarde d'avant la v75 : son niveau est repris
  // @ts-ignore
  expect(await page.evaluate(old => { S.solf.ov = 1; mergeInto({ solf: { les: Object.fromEntries(old.map(id => [id, 10])), best: {}, hist: [], w: {}, lv: {} } }, ['solf']); return S.solf.ov; }, OLD)).toBe(4);
  // Rythme : le niveau 4 enregistré reste le niveau 4 ; 7 est accepté ; 9 est rejeté
  await aller(page, 'lecture');
  await expect(page.locator('#ry-tag')).toHaveText('Niveau 4');
  // @ts-ignore
  expect(await page.evaluate(() => [cleanData({ seances: [], stats: { rythme: { lvl: 7 } } }).stats.rythme.lvl, cleanData({ seances: [], stats: { rythme: { lvl: 9 } } }).stats.rythme.lvl, cleanSolf({ ov: 3 }).ov, cleanSolf({ ov: 9 }).ov])).toEqual([7, 1, 3, undefined]);
});

test('RC7. format iPhone : 8 niveaux lisibles, option 2 mesures, aucun débordement', async ({ page }) => {
  await page.goto('./#lecture');
  await expect(page.locator('#ry-lvl button')).toHaveCount(8);
  await page.locator('#ry-lvl button[data-l="8"]').click();
  await expect(page.locator('#ry-tag')).toHaveText('Niveau 8');
  await page.locator('#ry-two').check();
  await expect(page.locator('#ry-staff')).toHaveAttribute('viewBox', '0 0 320 220');
  await expect(page.locator('#ry-unit')).toHaveText(/^noire( pointée)?$/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  for (const h of await page.locator('#ry-lvl button').evaluateAll(bs => bs.map(b => b.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
});

test('RC8. le comptage est vraiment masqué quand il donnerait la réponse', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  const n = await page.evaluate(() => { sfDraw({ rhythm: { m: '6/8', ev: ryGen(8, '6/8'), count: false } }); const a = document.querySelectorAll('#sf-staff text:not(.ry-sig)').length;
    sfDraw({ rhythm: { m: '6/8', ev: ryGen(8, '6/8') } }); return [a, document.querySelectorAll('#sf-staff text:not(.ry-sig)').length]; });
  expect(n[0]).toBe(0);
  expect(n[1]).toBeGreaterThan(0);
});
