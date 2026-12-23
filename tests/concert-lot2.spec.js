// @ts-check
// Mode « Concert », lot 2 : boucle des mesures 56 à 59, option « Imprévu », carte « Suis-je prêt ? ». Dates fictives uniquement.
// Les attentes sont recalculées ici (grille de la feuille, jours, durées), sans reprendre les calculs de l'app.
const { test, expect, devices } = require('@playwright/test');

test.use({ timezoneId: 'Europe/Paris' });
const LSK = 'vestale-studio-v1';
// @ts-ignore
const etat = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), LSK);
/** Pose des données fictives dans le téléphone avant le chargement. */
const poser = (page, cc, stats) => page.addInitScript(([k, cc, stats]) => {
  if (sessionStorage.getItem('pose')) return; sessionStorage.setItem('pose', '1');
  localStorage.setItem(k, JSON.stringify({ seances: [], stats: Object.assign({ lecture: {}, oreille: {} }, stats || {}), ...(cc ? { cc } : {}) }));
}, [LSK, cc, stats || null]);
// Espion : clics joués (temps de l'horloge audio, type).
const ESPION = () => {
  // @ts-ignore
  window.__k = [];
  document.addEventListener('DOMContentLoaded', () => {
    // @ts-ignore
    const c = window.click;
    // @ts-ignore
    window.click = function (...a) { window.__k.push([a[0], a[1]]); return c.apply(this, a); };
  });
};
/** L'affichage du filage lit l'horloge du son ; dans le test, on la remplace par l'horloge simulée de page.clock. */
// @ts-ignore
const horlogeSimulee = (page, pas = 100) => page.evaluate(pas => { window.ccNow = () => performance.now() / 1000; window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), pas); }, pas);
// Grille de la feuille, réécrite ici : intro Em, puis Em C G D dix-sept fois (mesures 2 à 69), croches dès la 58.
const GRILLE = ['Em', ...Array(17).fill(['Em', 'C', 'G', 'D']).flat()];
const ts = iso => new Date(iso).getTime();

test('B1. boucle 56–59 : tempo fixe, tours affichés, retour à la mesure 56, annonce des croches ; bilan au Stop, borné aux tours joués', async ({ page }) => {
  test.slow();
  await page.addInitScript(ESPION);
  await page.clock.install({ time: new Date('2030-03-21T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page);
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-loop="1"]').click();
  await expect(page.locator('#cc-start button[data-loop="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cc-start button[data-s="58"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#cc-loop-t')).toBeVisible();
  await page.locator('#cc-tempo').fill('80');
  await page.locator('#cc-play').click();
  await page.clock.runFor(300);
  await expect(page.locator('#cc-next')).toContainText('boucle des mesures 56 à 59');
  await page.clock.runFor(3400);                                                    // milieu du 1er temps de la mesure 56
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 56/69 · tour 1');
  await expect(page.locator('#cc-ch')).toHaveText(GRILLE[55]);
  await expect(page.locator('#cc-next')).toHaveText('puis ' + GRILLE[56]);
  await expect(page.locator('#cc-ann')).toHaveText('Croches dans 2 mesures');
  await page.clock.runFor(2 * 3000);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 58/69 · tour 1');
  await expect(page.locator('#cc-ann')).toHaveText('Croches');
  await page.clock.runFor(3000);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 59/69 · tour 1');
  await expect(page.locator('#cc-next')).toHaveText('puis ' + GRILLE[55]);        // la boucle repart à la 56
  await page.clock.runFor(3000);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 56/69 · tour 2');
  await page.clock.runFor(8 * 3000);                                                // tour 4 commencé : 3 tours entiers joués
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 56/69 · tour 4');
  // tempo fixe : tous les clics à 0,75 s d'écart, décompte compris
  // @ts-ignore
  const ecarts = await page.evaluate(() => window.__k.map((k, i, a) => i ? +(k[0] - a[i - 1][0]).toFixed(3) : null).slice(1));
  expect(new Set(ecarts)).toEqual(new Set([0.75]));
  await page.locator('#cc-stop').click();
  await expect(page.locator('#cc-p-boucle')).toBeVisible();
  expect(await page.locator('#cc-tours button:disabled').count()).toBe(0);
  await page.locator('#cc-tours button[data-t="3"]').click();
  await expect(page.locator('#cc-fil')).toBeHidden();
  const b = (await etat(page)).cc.b;
  expect(b.map(x => x.slice(1))).toEqual([[3, 80]]);                                // [tours de suite, tempo]
  expect((await etat(page)).cc.f).toEqual([]);                                      // une boucle n'est pas un filage
  // un seul tour entier : on ne peut pas déclarer 2 ou 3 tours
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-loop="1"]').click();
  await page.locator('#cc-tempo').fill('80');                                       // l'étape propose 70 : on garde 80 pour le calcul
  await page.locator('#cc-play').click();
  await page.clock.runFor(300 + 3400 + 4 * 3000);
  await page.locator('#cc-stop').click();
  await expect(page.locator('#cc-p-boucle')).toBeVisible();
  // @ts-ignore
  expect(await page.locator('#cc-tours button').evaluateAll(bs => bs.map(x => x.disabled))).toEqual([false, false, true, true]);
  await page.locator('#cc-nonote2').click();
  // arrêtée pendant le décompte : rien à noter
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-loop="1"]').click();
  await page.locator('#cc-play').click();
  await page.clock.runFor(1000);
  await page.locator('#cc-stop').click();
  await expect(page.locator('#cc-p-set')).toBeVisible();
  await expect(page.locator('.toast', { hasText: 'avant la fin du premier tour' })).toBeVisible();
  expect((await etat(page)).cc.b.length).toBe(1);
});

test('B2. boucle jouée jusqu’au bout (20 tours) : le bilan s’ouvre ; départ normal ensuite : plus de boucle', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-21T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page, 1000);
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-loop="1"]').click();
  await page.locator('#cc-tempo').fill('90');
  await page.locator('#cc-play').click();
  await page.clock.runFor((4 + 20 * 16) * (60000 / 90) + 2500);
  await expect(page.locator('#cc-p-boucle')).toBeVisible();
  expect(await page.locator('#cc-tours button:disabled').count()).toBe(0);
  await page.locator('#cc-tours button[data-t="2"]').click();
  expect((await etat(page)).cc.b.map(x => x.slice(1))).toEqual([[2, 90]]);
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-s="1"]').click();
  await expect(page.locator('#cc-start button[data-loop="1"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#cc-loop-t')).toBeHidden();
});

test('B3. Imprévu : l’accord disparaît 1 mesure, la pulsation et le clic continuent, l’accord revient au temps 1 ; le filage est noté « avec Imprévu »', async ({ page }) => {
  test.slow();
  await page.addInitScript(ESPION);
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page);
  // @ts-ignore
  await page.evaluate(() => { CC.rand = () => 0; });                               // tirage fixé : 1re mesure cachée = la 5e
  await page.locator('#cc-go').click();
  await page.locator('#cc-imp').check();
  await page.locator('#cc-play').click();
  await page.clock.runFor(300 + 3400);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 1/69');
  await page.clock.runFor(3 * 3000);
  await expect(page.locator('#cc-ch')).toHaveText(GRILLE[3]);                      // mesure 4 visible
  await page.clock.runFor(3000);                                                    // mesure 5 : cachée
  await expect(page.locator('#cc-ch')).toHaveText('');
  await expect(page.locator('#cc-bar')).toHaveText('');
  await expect(page.locator('#cc-next')).toHaveText('Imprévu : continue, l’accord revient au temps 1');
  await expect(page.locator('#cc-p-play')).toHaveClass(/cc-imp/);
  await expect(page.locator('#cc-beats i.on')).toHaveText('1');                    // la pulsation reste
  await page.clock.runFor(1500);
  await expect(page.locator('#cc-beats i.on')).toHaveText('3');
  await page.clock.runFor(1500);                                                    // mesure 6, temps 1 : l'accord revient
  await expect(page.locator('#cc-ch')).toHaveText(GRILLE[5]);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 6/69');
  await expect(page.locator('#cc-p-play')).not.toHaveClass(/cc-imp/);
  // le clic n'a jamais manqué un temps pendant la mesure cachée
  // @ts-ignore
  const n5 = await page.evaluate(() => { const t0 = window.__k[0][0], spb = 0.75; return window.__k.filter(k => k[0] >= t0 + (4 + 16) * spb - 1e-6 && k[0] < t0 + (4 + 20) * spb - 1e-6).length; });
  expect(n5).toBe(4);
  await page.clock.runFor((69 - 5) * 3000 + 2000);                                  // jusqu'après la mesure 69
  await page.locator('#cc-arr button[data-a="0"]').click();
  const f = (await etat(page)).cc.f;
  expect(f.map(x => x.slice(1))).toEqual([[0, 0, 80, 0, 0, 1]]);                   // 7e valeur : avec Imprévu
});

test('B4. Imprévu : jamais les 4 premières mesures ni la dernière, 1 ou 2 mesures de suite, puis au moins 6 mesures visibles', async ({ page }) => {
  await page.goto('./#seance');
  // @ts-ignore
  const r = await page.evaluate(() => {
    const out = [];
    for (const len of [69, 36, 12, 80]) for (let seed = 1; seed <= 400; seed++) {
      let x = seed; const rand = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
      const h = [...ccImp(len, rand)].sort((a, b) => a - b);
      let ok = h.every(i => i >= 4 && i <= len - 2), run = 1;
      for (let j = 1; j < h.length; j++) { const d = h[j] - h[j - 1]; if (d === 1) { run++; if (run > 2) ok = false; } else { run = 1; if (d < 7) ok = false; } }
      if (!ok) out.push([len, seed, h]);
      if (len === 69 && !h.length) out.push(['vide', seed]);
    }
    return out;
  });
  expect(r).toEqual([]);
});

test('B5. sans concert : pas de carte « Suis-je prêt ? » ; concert passé : carte cachée', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await poser(page, null);
  await page.goto('./#seance');
  await expect(page.locator('#cc-ready')).toBeHidden();
  // @ts-ignore
  expect(await page.evaluate(() => 'cc' in S)).toBe(false);
  // @ts-ignore
  await page.evaluate(() => { S.cc = { d: '2030-03-01', bpm: 80, f: [] }; renderConcert(); });
  await expect(page.locator('#cc-ready')).toBeHidden();
});

test('B6. « Suis-je prêt ? » : note sur 6, jamais « prêt » tant qu’une preuve manque, et la première qui manque est désignée', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  const score = page.locator('#cc-score'), verdict = page.locator('#cc-verdict');
  await expect(page.locator('#cc-ready')).toBeVisible();
  const voir = async (n, manque) => {
    await expect(score).toHaveText(`${n}/6`);
    if (manque) { await expect(verdict).not.toContainText(/prêt/i); await expect(verdict).toContainText('À travailler d’abord : ' + manque); }
    else await expect(verdict).toContainText('Prêt');
  };
  // @ts-ignore
  const maj = (fn, arg) => page.evaluate(fn, arg).then(() => page.evaluate(() => renderConcert()));
  await voir(0, 'la grille par cœur');
  // 1. la grille par cœur : 2 fois ne suffit pas, 3 fois oui
  // @ts-ignore
  await maj(() => { S.stats.gc = { sourire: { ok: 2, ko: 4, w: 0 } }; });
  await voir(0, 'la grille par cœur');
  // @ts-ignore
  await maj(() => { S.stats.gc.sourire.ok = 3; });
  await voir(1, 'le contrôle du Fa♯ propre à 80');
  // 2. le Fa♯ : toutes les mesures du contrôle propres à 80 ou plus
  // @ts-ignore
  const nFa = await page.evaluate(() => workBars('sourireFa').length);
  // @ts-ignore
  await maj(n => { S.cc.fa = {}; for (let i = 0; i < n; i++) S.cc.fa[i] = 84; S.cc.fa[0] = 76; }, nFa);
  await voir(1, 'le contrôle du Fa♯ propre à 80');
  // @ts-ignore
  await maj(() => { S.cc.fa[0] = 80; });
  await voir(2, 'les mesures 56 à 59');
  // 3. la boucle : une série de 3, au tempo choisi ou plus, sans les accords de l'app
  // @ts-ignore
  await maj(([a, b]) => { S.cc.b = [[a, 2, 80], [b, 3, 70]]; }, [ts('2030-03-20T10:00:00+01:00'), ts('2030-03-21T10:00:00+01:00')]);
  await voir(2, 'les mesures 56 à 59 tenues 3 fois de suite, à 80');                 // 3 de suite, mais à 70
  // @ts-ignore
  await maj(t => { S.cc.b.push([t, 3, 84, 1]); }, ts('2030-03-22T10:00:00+01:00'));
  await voir(2, 'les mesures 56 à 59');                                             // l'app jouait les accords
  // @ts-ignore
  await maj(t => { S.cc.b.push([t, 3, 84]); }, ts('2030-03-23T10:00:00+01:00'));
  await voir(3, '3 filages sans arrêt à 80, sur 3 jours différents');
  // 4. trois jours différents (jour de Paris), sans arrêt, au tempo choisi ou plus
  const f = [
    [ts('2030-03-20T10:00:00+01:00'), 0, 0, 80, 0, 0], [ts('2030-03-20T20:00:00+01:00'), 0, 0, 84, 0, 0],   // même jour : 1
    [ts('2030-03-21T23:30:00+01:00'), 0, 0, 80, 0, 0],                                                       // 21 mars, 23 h 30 à Paris : 2e jour
    [ts('2030-03-23T10:00:00+01:00'), 0, 0, 70, 0, 0],                                                       // trop lent
    [ts('2030-03-24T10:00:00+01:00'), 1, 4, 80, 0, 0],                                                       // un arrêt
    [ts('2030-03-19T10:00:00+01:00'), 0, 0, 80, 0, 1],                                                       // l'app jouait les accords
  ];
  // @ts-ignore
  await maj(f => { S.cc.f = f; }, f);
  await voir(3, '3 filages sans arrêt à 80');
  await expect(page.locator('#cc-crit li[data-k="fil"]')).toContainText('2/3 jours');
  // @ts-ignore
  await maj(t => { S.cc.f.push([t, 0, 0, 80, 0, 0]); }, ts('2030-03-22T00:30:00+01:00'));   // juste après minuit à Paris : un 3e jour
  await voir(4, '1 filage sans arrêt et sans clic');
  // 5. sans clic : un arrêt ne compte pas, ni un filage où l'app jouait les accords
  // @ts-ignore
  await maj(t => { S.cc.f.push([t, 1, 0, 60, 2, 0]); }, ts('2030-03-25T10:00:00+01:00'));
  await voir(4, '1 filage sans arrêt et sans clic');
  // @ts-ignore
  await maj(t => { S.cc.f.push([t, 0, 0, 60, 2, 1]); }, ts('2030-03-25T12:00:00+01:00'));
  await voir(4, '1 filage sans arrêt et sans clic');
  // @ts-ignore
  await maj(t => { S.cc.f.push([t, 0, 0, 60, 2, 0]); }, ts('2030-03-26T10:00:00+01:00'));
  await voir(5, '2 répétitions avec la voix');
  await expect(page.locator('#cc-first')).toBeEmpty();                              // la voix se coche sur la carte
  // 6. la voix : deux coches
  await page.locator('#cc-voix').click();
  await voir(5, '2 répétitions avec la voix');
  await page.locator('#cc-voix').click();
  await voir(6, null);
  await expect(page.locator('#cc-voix')).toHaveText('J’ai répété avec la voix (2)');
  expect((await etat(page)).cc.v.length).toBe(2);
  // une preuve retirée : plus « prêt »
  await page.locator('#cc-voix-undo').click();
  await voir(5, '2 répétitions avec la voix');
  await page.locator('#cc-voix-undo').click();
  await expect(page.locator('#cc-voix-undo')).toBeHidden();
  expect('v' in (await etat(page)).cc).toBe(false);
  // le détail : six lignes, faites ou à faire
  await page.locator('#cc-det summary').click();
  await expect(page.locator('#cc-crit li')).toHaveCount(6);
  await expect(page.locator('#cc-crit li.ok')).toHaveCount(5);
  await expect(page.locator('#cc-crit li[data-k="voix"]')).toContainText('À faire · 0/2');
});

test('B7. « Suis-je prêt ? » : le bouton mène à la preuve qui manque', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await poser(page, { d: '2030-04-05', bpm: 76, f: [] });
  await page.goto('./#seance');
  const aller = () => page.locator('#cc-first button').click();
  await expect(page.locator('#cc-first button')).toHaveText('Réciter la grille ›');
  await aller();
  await expect(page).toHaveURL(/#accords4$/);
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => GCS.id)).toBe('sourire');
  await expect(page.locator('#gc-card')).toBeVisible();
  await page.goto('./#seance');
  // @ts-ignore
  await page.evaluate(() => { S.stats.gc = { sourire: { ok: 3, ko: 0, w: 0 } }; renderConcert(); });
  await expect(page.locator('#cc-first button')).toHaveText('Ouvrir le contrôle du Fa♯ ›');
  await aller();
  await expect(page).toHaveURL(/#coach$/);
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => WK.id)).toBe('sourireFa');
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => [WK.hands, $('#wk-bpm').value, $('#ec-rz').checked])).toEqual(['rh', '80', true]);
  await page.goto('./#seance');
  // @ts-ignore
  await page.evaluate(() => { const n = workBars('sourireFa').length; S.cc.fa = {}; for (let i = 0; i < n; i++)S.cc.fa[i] = 80; renderConcert(); });
  await aller();
  await expect(page.locator('#cc-fil')).toBeVisible();
  await expect(page.locator('#cc-start button[data-loop="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cc-tempo')).toHaveValue('76');                        // la boucle, au tempo du concert
  await page.locator('#cc-close').click();
  // @ts-ignore
  await page.evaluate(() => { S.cc.b = [[1900000000000, 3, 76]]; renderConcert(); });
  await aller();
  await expect(page.locator('#cc-start button[data-s="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cc-tempo')).toHaveValue('76');                        // le tempo choisi pour le concert
  await page.locator('#cc-close').click();
  // @ts-ignore
  await page.evaluate(() => { const d = [1900000000000, 1900090000000, 1900180000000]; S.cc.f = d.map(t => [t, 0, 0, 76, 0, 0]); renderConcert(); });
  await expect(page.locator('#cc-first button')).toHaveText('Filer sans clic ›');
  await aller();
  await expect(page.locator('#cc-clic button[data-c="2"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#cc-start button[data-s="1"]')).toHaveAttribute('aria-pressed', 'true');
  // ce choix ne vaut que pour ce départ : « Filer le morceau » rend le clic choisi par l'élève
  await page.locator('#cc-close').click();
  await page.locator('#cc-go').click();
  await expect(page.locator('#cc-clic button[data-c="0"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#cc-clic button[data-c="1"]').click();
  await page.locator('#cc-close').click();
  await page.locator('#cc-go').click();
  await expect(page.locator('#cc-clic button[data-c="1"]')).toHaveAttribute('aria-pressed', 'true');
});

test('B8. contrôle du Fa♯ : noté seulement propre, avec le rythme vérifié, et si un concert est préparé ; le tempo le plus rapide reste', async ({ page }) => {
  await poser(page, null);
  await page.goto('./#coach');
  // @ts-ignore
  const jouer = (bpm, propre, rythme, main = 'rh', passee = false) => page.evaluate(([bpm, propre, rythme, main, passee]) => {
    // @ts-ignore
    wkSelect('sourireFa'); WK.hands = main; RZ.on = rythme; RZ.spb = 60 / bpm;
    // @ts-ignore
    for (let i = 0; i < workBars('sourireFa').length; i++) { WK.bar = i; EC.rzN = 4; EC.skip = passee; coachBar(propre); }
    // @ts-ignore
    RZ.on = false; EC.skip = false; return S.cc ? S.cc.fa || null : 'pas de concert';
  }, [bpm, propre, rythme, main, passee]);
  expect(await jouer(80, true, true)).toBe('pas de concert');                        // rien d'enregistré sans concert
  // @ts-ignore
  await page.evaluate(() => { S.cc = { d: '2030-04-05', bpm: 80, f: [] }; });
  expect(await jouer(84, true, false)).toBe(null);                                  // sans « Vérifier aussi le rythme »
  expect(await jouer(84, false, true)).toBe(null);                                  // pas propre
  expect(await jouer(84, true, true, 'lh')).toBe(null);                             // main gauche : jamais de Fa♯
  expect(await jouer(84, true, true, 'rh', true)).toBe(null);                       // une note passée
  // le bouton « Passer la note » marque bien la mesure
  // @ts-ignore
  expect(await page.evaluate(() => { ecPrep(); const a = EC.skip; EC.on = true; EC.mode = 'play'; EC.seq = [{ ms: [62], at: 0 }]; EC.i = 0; document.getElementById('ec-skip').click(); const b = EC.skip; EC.on = false; ecPrep(); return [a, b, EC.skip]; })).toEqual([false, true, false]);
  // @ts-ignore
  const n = await page.evaluate(() => workBars('sourireFa').length);
  const tous = v => Object.fromEntries(Array.from({ length: n }, (_, i) => [String(i), v]));
  expect(await jouer(72, true, true)).toEqual(tous(72));
  expect(await jouer(84, true, true)).toEqual(tous(84));
  expect(await jouer(76, true, true)).toEqual(tous(84));                            // un passage plus lent n'efface rien
  expect((await etat(page)).cc.fa).toEqual(tous(84));
});

test('B9. données du lot 2 : valeurs abîmées rejetées, export, import et fusion, ancienne sauvegarde sans perte, copie restaurée', async ({ page }) => {
  await page.addInitScript(k => {
    if (sessionStorage.getItem('pose')) return; sessionStorage.setItem('pose', '1');
    localStorage.setItem(k, JSON.stringify({ seances: [], stats: { lecture: {}, oreille: {} },
      cc: { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 2, 0, 1], [1900000001000, 0, 0, 80, 0, 0, 7]],
        b: [[1900000000000, 3, 70], [1900000001000, 9, 70], [5, 1, 70], 'x'], v: [1900000002000, 'x', -1], fa: { 0: 80, 1: 999, '02': 80, x: 80, 3: 66 } } }));
  }, LSK);
  await page.goto('./#journal');
  const propre = { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 2, 0, 1], [1900000001000, 0, 0, 80, 0, 0]], b: [[1900000000000, 3, 70]], v: [1900000002000], fa: { 0: 80, 3: 66 } };
  // @ts-ignore
  expect(await page.evaluate(() => S.cc)).toEqual(propre);
  // @ts-ignore
  expect(await page.evaluate(() => backupContent().cc)).toEqual(propre);
  const importer = async data => {
    await page.locator('#bk-file').setInputFiles({ name: 'la-vestale.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'la-vestale', version: 1, exported: '2030-01-01T10:00:00Z', data })) });
    await page.locator('#dlg-ok').click();
    await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  };
  // sauvegarde du lot 1 (sans boucle, ni voix, ni Fa♯) : rien n'est perdu
  await importer({ seances: [], stats: { lecture: {}, oreille: {} }, cc: { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 2, 0]] } });
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.cc)).toEqual(propre);
  // autre appareil : boucles et voix réunies, Fa♯ au plus rapide
  await importer({ seances: [], stats: { lecture: {}, oreille: {} }, cc: { d: '2030-05-01', bpm: 60, f: [], b: [[1900000000000, 3, 70], [1900000500000, 1, 80]], v: [1900000002000, 1900000600000], fa: { 0: 76, 1: 82, 3: 90 } } });
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.cc)).toEqual({ ...propre, b: [[1900000000000, 3, 70], [1900000500000, 1, 80]], v: [1900000002000, 1900000600000], fa: { 0: 80, 1: 82, 3: 90 } });
  // copie automatique, puis restauration : tout revient
  // @ts-ignore
  const r = await page.evaluate(() => { snapshot('import'); const c = loadSnaps()[0].data.cc; return [c.b.length, c.v.length, Object.keys(c.fa).length]; });
  expect(r).toEqual([2, 2, 3]);
});

for (const [nom, vp] of [['390 × 844', { width: 390, height: 844 }], ['414 × 896', devices['iPhone 11 Pro Max'].viewport]]) {
  test(`B10. ${nom} : carte « Suis-je prêt ? », réglages (boucle, Imprévu), écran caché et bilan de la boucle lisibles, cibles ≥ 44 px, rien ne déborde`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
    await poser(page, { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]], v: [1900000002000] });
    await page.goto('./#seance');
    const mesure = () => page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      petits: [...document.querySelectorAll('#cc-ready button, #cc-ready summary, #cc-fil button')].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null)
        .map(e => [e.textContent, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => +h < 44) }));
    await expect(page.locator('#cc-ready')).toBeVisible();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    await page.locator('#cc-det summary').click();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    await page.locator('#cc-go').click();
    await page.locator('#cc-start button[data-loop="1"]').click();
    await page.locator('#cc-imp').check();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    await page.locator('#cc-play').click();
    // @ts-ignore
    await page.evaluate(() => { CC.run = null; ccShow(57, 2, 58, true, 3); });       // écran caché par l'Imprévu (affichage figé pour la mesure)
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    const stop = await page.locator('#cc-stop').boundingBox();
    expect(stop && stop.y + stop.height).toBeLessThanOrEqual(vp.height);
    await page.locator('#cc-stop').click();
    // @ts-ignore
    await page.evaluate(() => ccLoopBilan({ bpm: 80 }, 5));
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
  });
}

test('B11. changer la date ou le tempo du concert garde toutes les preuves (filages, boucle, voix, Fa♯)', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  const cc = { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]], b: [[1900000000000, 3, 80]], v: [1900000002000, 1900090000000], fa: { 0: 84, 1: 84 }, off: 1 };
  await poser(page, cc);
  await page.goto('./#morceaux');
  // @ts-ignore
  await page.evaluate(() => ccOpenSet());
  await page.locator('#cc-date').fill('2030-04-12');
  await page.locator('#cc-bpm').fill('76');
  await page.locator('#cc-cfg-ok').click();
  const { off, ...garde } = cc;
  expect((await etat(page)).cc).toEqual({ ...garde, d: '2030-04-12', bpm: 76 });     // carte remise, preuves gardées
});

test('B12. boucle interrompue (app quittée) puis Stop : rien de noté, et l’app le dit', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-03-21T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page);
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-loop="1"]').click();
  await page.locator('#cc-tempo').fill('80');
  await page.locator('#cc-play').click();
  await page.clock.runFor(300 + 3400 + 5 * 3000);                                  // un tour entier joué
  // @ts-ignore
  await page.evaluate(() => { CC.run.broken = true; });                            // comme après un écran verrouillé
  await page.locator('#cc-stop').click();
  await expect(page.locator('#cc-p-set')).toBeVisible();
  await expect(page.locator('.toast', { hasText: 'Boucle interrompue' })).toBeVisible();
  expect('b' in (await etat(page)).cc).toBe(false);
});
