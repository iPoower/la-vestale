// @ts-check
// Mode « Concert » pour « Il y a ton sourire » (lot 1). Dates fictives uniquement.
// Les durées et les étapes attendues sont recalculées ici, sans reprendre les données de l'app.
const { test, expect, devices } = require('@playwright/test');

test.use({ timezoneId: 'Europe/Paris' });
const LSK = 'vestale-studio-v1';
// @ts-ignore
const etat = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) || '{}'), LSK);
/** Pose un concert fictif dans les données du téléphone avant le chargement. */
const poser = (page, cc) => page.addInitScript(([k, cc]) => {
  if (sessionStorage.getItem('pose')) return; sessionStorage.setItem('pose', '1');
  localStorage.setItem(k, JSON.stringify({ seances: [], stats: { lecture: {}, oreille: {} }, cc }));
}, [LSK, cc]);
// Espions : clics du métronome et notes jouées (temps de l'horloge audio).
const ESPION = () => {
  // @ts-ignore
  window.__k = []; window.__n = [];
  document.addEventListener('DOMContentLoaded', () => {
    // @ts-ignore
    const c = window.click, p = window.playNote;
    // @ts-ignore
    window.click = function (...a) { window.__k.push([a[0], a[1]]); return c.apply(this, a); };
    // @ts-ignore
    window.playNote = function (...a) { window.__n.push(a[0]); return p.apply(this, a); };
  });
};
// Grille de la feuille, réécrite ici : intro Em, puis Em C G D dix-sept fois (mesures 2 à 69), croches dès la 58.
/** L'affichage du filage lit l'horloge du son ; dans le test, on la remplace par l'horloge simulée de page.clock. */
// @ts-ignore
// Les images (requestAnimationFrame) passent à 10 par seconde (pas : 100 ms) : même logique d'affichage, test 6 fois plus rapide.
// Les tests qui n'attendent que la fin du morceau prennent une image par seconde (pas : 1000 ms) : la CI reste sous sa limite de durée.
const horlogeSimulee = (page, pas = 100) => page.evaluate(pas => { window.ccNow = () => performance.now() / 1000; window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), pas); }, pas);
const GRILLE = ['Em', ...Array(17).fill(['Em', 'C', 'G', 'D']).flat()];

test('CC1. sans concert : aucune carte, rien d’enregistré, sauvegarde inchangée', async ({ page }) => {
  await page.goto('./#seance');
  await expect(page.locator('#cc-card')).toBeHidden();
  await page.goto('./#morceaux');
  await page.goto('./#seance');
  expect('cc' in (await etat(page))).toBe(false);
  // @ts-ignore
  expect(await page.evaluate(() => ['cc' in snapData(), 'cc' in backupContent()])).toEqual([false, false]);
});

test('CC2. Morceaux › Il y a ton sourire › « Préparer un concert » : date et tempo (40 à 90), puis la carte « Mon concert » sur Aujourd’hui', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-03-10T12:00:00Z'));
  await page.goto('./#morceaux');
  await page.evaluate(() => document.querySelectorAll('#v-morceaux details').forEach(d => { /** @type {HTMLDetailsElement} */ (d).open = true; }));
  const card = page.locator('article.piece', { hasText: 'Il y a ton sourire' });
  await card.locator('button[data-act="concert"]').click();
  await expect(page.locator('#cc-cfg')).toBeVisible();
  await page.locator('#cc-date').fill('2030-04-05');
  await page.locator('#cc-bpm').fill('95');
  await page.locator('#cc-cfg-ok').click();
  await expect(page.locator('#cc-err')).toContainText('40 à 90');
  await page.locator('#cc-bpm').fill('76');
  await page.locator('#cc-cfg-ok').click();
  await expect(page.locator('#cc-cfg')).toBeHidden();
  expect((await etat(page)).cc).toEqual({ d: '2030-04-05', bpm: 76, f: [] });
  await page.goto('./#seance');
  await expect(page.locator('#cc-card')).toBeVisible();
  await expect(page.locator('#cc-j')).toHaveText('J-26');                       // 10 mars → 5 avril
  await expect(page.locator('#cc-step')).toHaveText('Les 4 accords sans regarder');
  await expect(page.locator('#cc-card button:visible')).toHaveCount(1);           // un seul gros bouton
  await expect(page.locator('#cc-go')).toHaveText('▶ Filer le morceau');
  // aucun nouvel onglet
  // @ts-ignore
  expect(await page.evaluate(() => VIEWS.includes('concert'))).toBe(false);
});

// Étape attendue, écrite ici d'après la consigne, pour un nombre de jours n.
const ETAPE = n => n < 0 ? 'Concert passé' : n === 0 ? 'Jour J' : n <= 4 ? 'Rien de nouveau' : n <= 11 ? 'Tout jouer sans s’arrêter' : n <= 18 ? 'Les croches de la mesure 58' : n <= 25 ? 'Le morceau par sections' : 'Les 4 accords sans regarder';
for (const [jour, n] of [['2030-03-01', 35], ['2030-03-10', 26], ['2030-03-11', 25], ['2030-03-17', 19], ['2030-03-18', 18], ['2030-03-24', 12], ['2030-03-25', 11], ['2030-03-31', 5], ['2030-04-01', 4], ['2030-04-04', 1], ['2030-04-05', 0], ['2030-04-06', -1]]) {
  test(`CC3. étapes : le ${jour} (concert le 2030-04-05) → J-${n}, « ${ETAPE(n)} »`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${jour}T12:00:00Z`));
    await poser(page, { d: '2030-04-05', bpm: 76, f: [] });
    await page.goto('./#seance');
    await expect(page.locator('#cc-j')).toHaveText(n > 0 ? `J-${n}` : n === 0 ? 'Jour J' : 'Passé');
    await expect(page.locator('#cc-step')).toHaveText(ETAPE(n));
    if (n < 0) { await expect(page.locator('#cc-off')).toBeVisible(); await expect(page.locator('#cc-go')).toBeHidden(); }
  });
}

for (const [nom, avant, apres, concert, na, nb] of [
  // heures de Paris, décalage écrit (le navigateur est à Paris, le lanceur des tests peut être en UTC)
  ['Nouvel An', '2030-12-31T23:30:00+01:00', '2031-01-01T00:30:00+01:00', '2031-01-02', 2, 1],
  ['passage à l’heure d’été (31 mars 2030)', '2030-03-30T23:30:00+01:00', '2030-03-31T23:30:00+02:00', '2030-04-01', 2, 1],
  ['passage à l’heure d’hiver (27 octobre 2030)', '2030-10-26T23:30:00+02:00', '2030-10-27T23:30:00+01:00', '2030-10-28', 2, 1]]) {
  test(`CC4. J-n juste au ${nom}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(avant));
    await poser(page, { d: concert, bpm: 80, f: [] });
    await page.goto('./#seance');
    await expect(page.locator('#cc-j')).toHaveText(`J-${na}`);
    await page.clock.setFixedTime(new Date(apres));
    // @ts-ignore
    await page.evaluate(() => renderConcert());
    await expect(page.locator('#cc-j')).toHaveText(`J-${nb}`);
  });
}

test('CC5. durée sur le planning audio : 276 temps, 207 s à 80, 276 s à 60 ; aucun décalage à la mesure 58', async ({ page }) => {
  await page.goto('./#seance');
  for (const bpm of [80, 60]) {
    // @ts-ignore
    const p = await page.evaluate(b => ccPlan(1, b, 0, false), bpm);
    const spb = 60 / bpm, beats = p.beats.map(x => x[0]);
    expect(beats.length).toBe(276);
    expect(beats[0]).toBeCloseTo(4 * spb, 9);                                      // après une mesure de décompte
    expect(p.end - beats[0]).toBeCloseTo(276 * spb, 9);
    expect(p.end - beats[0]).toBeCloseTo(bpm === 80 ? 207 : 276, 9);
    beats.forEach((t, i) => expect(t).toBeCloseTo((4 + i) * spb, 9));               // pulsation régulière d'un bout à l'autre
    const m58 = p.beats.find(x => x[1] === 58 && x[2] === 1)[0];
    expect(m58 - beats[0]).toBeCloseTo(57 * 4 * spb, 9);                            // la mesure 58 tombe pile, tempo inchangé
    expect(p.ev.length).toBe(4 + 276);                                              // décompte + tous les temps
  }
  // @ts-ignore
  const m = await page.evaluate(() => [ccPlan(1, 80, 1, false).ev.length, ccPlan(1, 80, 2, false).ev.length, ccPlan(34, 80, 0, false).beats.length, ccPlan(58, 80, 0, false).beats[0].slice(1)]);
  expect(m).toEqual([4 + 69, 4, (69 - 33) * 4, [58, 1]]);
});

test('CC6. filage réel : clics joués à intervalles réguliers (80), piano muet par défaut, écran allumé, aucun micro', async ({ page }) => {
  await page.addInitScript(ESPION);
  await page.addInitScript(() => { // @ts-ignore
    window.__mic = 0; if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = async () => { window.__mic++; throw new Error('non'); }; });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));              // J-8 : tout jouer, au tempo choisi
  await page.goto('./#seance');
  await page.locator('#cc-go').click();
  await expect(page.locator('#cc-tempo')).toHaveValue('80');
  await expect(page.locator('#cc-piano')).not.toBeChecked();
  await expect(page.locator('#cc-start button.on')).toHaveText('Mesure 1');
  await page.locator('#cc-play').click();
  await expect(page.locator('#cc-stop')).toBeVisible();
  // @ts-ignore
  const k = (await page.evaluate(() => window.__k.slice())).map(x => x[0]).sort((a, b) => a - b);
  expect(k.length).toBe(280);
  for (let i = 1; i < k.length; i++) expect(k[i] - k[i - 1]).toBeCloseTo(0.75, 6);
  expect(k[k.length - 1] - k[4] + 0.75).toBeCloseTo(207, 6);                     // du 1er temps de la mesure 1 à la fin
  // @ts-ignore
  expect(await page.evaluate(() => [window.__n.length, AWAKE.has('cc'), window.__mic])).toEqual([0, true, 0]);
  await page.locator('#cc-stop').click();                                          // le seul bouton : Stop
  await expect(page.locator('#cc-p-set')).toBeVisible();
  // @ts-ignore
  expect(await page.evaluate(() => AWAKE.has('cc'))).toBe(false);
  expect((await etat(page)).cc.f).toEqual([]);                                    // un filage arrêté ne compte pas
});

test('CC7. écran du filage : décompte, accord en grand, accord suivant, mesure n/69, temps 1 2 3 4, annonce des croches ; jusqu’au bout sans s’arrêter', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page);
  await page.locator('#cc-go').click();
  await page.locator('#cc-clic button[data-c="2"]').click();                       // sans clic : pulsation à l'écran
  await page.locator('#cc-play').click();
  await page.clock.runFor(300);
  await expect(page.locator('#cc-next')).toContainText('Décompte');
  await page.clock.runFor(3400);                                                    // décompte fini (4 × 0,75 s) : milieu du 1er temps
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 1/69');
  await expect(page.locator('#cc-ch')).toHaveText('Em');
  await expect(page.locator('#cc-next')).toHaveText('puis Em');
  await expect(page.locator('#cc-beats i.on')).toHaveText('1');
  // mesure 56, temps 1 : annonce ; tempo inchangé (même durée de mesure)
  await page.clock.runFor((55 * 4) * 750);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 56/69');
  await expect(page.locator('#cc-ch')).toHaveText(GRILLE[55]);
  await expect(page.locator('#cc-ann')).toHaveText('Croches dans 2 mesures');
  await page.clock.runFor(4 * 750);
  await expect(page.locator('#cc-ann')).toHaveText('Croches à la prochaine mesure');
  await page.clock.runFor(4 * 750);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 58/69');
  await expect(page.locator('#cc-ann')).toHaveText('Croches');
  await page.clock.runFor(11 * 4 * 750);
  await expect(page.locator('#cc-bar')).toHaveText('Mesure 69/69');
  await expect(page.locator('#cc-ch')).toHaveText('D');
  await expect(page.locator('#cc-next')).toHaveText('Dernière mesure');
  await page.clock.runFor(4 * 750 + 500);
  await expect(page.locator('#cc-p-bilan')).toBeVisible();                         // il n'a jamais coupé avant la fin
});

test('CC8. bilan en 2 touches ; un départ à la mesure 34 ne compte pas ; 0 arrêt = une seule touche', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 90, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page, 1000);                                                 // seule la fin compte ici
  const filer = async (depart) => {
    await page.locator('#cc-go').click();
    await page.locator(`#cc-start button[data-s="${depart}"]`).click();
    await page.locator('#cc-play').click();
    await page.clock.runFor(((69 - depart + 1) * 4 + 4) * (60000 / 90) + 1500);
  };
  await filer(34);
  await expect(page.locator('#cc-p-set')).toBeVisible();                           // pas de bilan
  await page.locator('#cc-close').click();
  expect((await etat(page)).cc.f).toEqual([]);
  await filer(1);
  await page.locator('#cc-arr button[data-a="1"]').click();                        // 1re touche
  await expect(page.locator('#cc-zones')).toBeVisible();
  await page.locator('#cc-zones button[data-z="4"]').click();                      // 2e touche
  await expect(page.locator('#cc-fil')).toBeHidden();
  await filer(1);
  await page.locator('#cc-arr button[data-a="0"]').click();                        // 0 arrêt : une touche suffit
  const f = (await etat(page)).cc.f;
  expect(f.map(x => x.slice(1))).toEqual([[1, 4, 90, 0, 0], [0, 0, 90, 0, 0]]);   // [arrêts, endroit, tempo, clic, piano]
  await expect(page.locator('#cc-res')).toHaveText('Filages complets : 2 · sans arrêt : 1');
});

test('CC9. piano en option : l’app joue les accords de la feuille seulement si on le demande', async ({ page }) => {
  await page.addInitScript(ESPION);
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await page.goto('./#seance');
  await page.locator('#cc-go').click();
  await page.locator('#cc-start button[data-s="58"]').click();
  await page.locator('#cc-piano').check();
  await page.locator('#cc-play').click();
  // @ts-ignore
  const n = await page.evaluate(() => window.__n.slice());
  // mesures 58 à 69 : croches (8 accords de 3 notes) + une basse par mesure
  expect(n.length).toBe(12 * (8 * 3 + 1));
  await page.locator('#cc-stop').click();
});

test('CC10. après le concert : retirer la carte garde les filages', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-07T12:00:00Z'));
  await poser(page, { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]] });
  await page.goto('./#seance');
  await page.locator('#cc-off').click();
  await expect(page.locator('#cc-card')).toBeHidden();
  expect((await etat(page)).cc).toEqual({ d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]], off: 1 });
});

test('CC11. données : valeurs abîmées rejetées, export, import et fusion, ancienne sauvegarde sans perte, copie automatique', async ({ page }) => {
  await page.addInitScript(k => {
    if (sessionStorage.getItem('pose')) return; sessionStorage.setItem('pose', '1');
    localStorage.setItem(k, JSON.stringify({ seances: [{ id: 's1', ts: 1900000000000, date: '2030-03-01', piece: 'sourire', min: 20 }], stats: { lecture: { 'sol:30': { ok: 3, ko: 1 } }, oreille: {} },
      cc: { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0], [5, 0, 0, 80, 0], [1900000001000, 7, 0, 80, 0], 'x'] } }));
  }, LSK);
  await page.goto('./#journal');
  // @ts-ignore
  expect(await page.evaluate(() => S.cc)).toEqual({ d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]] });
  // @ts-ignore
  expect(await page.evaluate(() => backupContent().cc)).toEqual({ d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]] });
  // @ts-ignore
  expect(await page.evaluate(() => [cleanCc({ d: '2030-02-30', bpm: 80 }), cleanCc({ d: '2030-04-05', bpm: 120 }), cleanCc(null)])).toEqual([{}, {}, {}]);
  const importer = async data => {
    await page.locator('#bk-file').setInputFiles({ name: 'la-vestale.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ app: 'la-vestale', version: 1, exported: '2030-01-01T10:00:00Z', data })) });
    await page.locator('#dlg-ok').click();
    await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  };
  // ancienne sauvegarde (v81, sans concert, avec une autre séance) : rien n'est perdu, ni d'un côté ni de l'autre
  await importer({ seances: [{ id: 's2', ts: 1900003600000, date: '2030-03-02', piece: 'hymne', min: 15 }], stats: { lecture: { 'sol:31': { ok: 2, ko: 0 } }, oreille: {} } });
  // @ts-ignore
  expect(await page.evaluate(() => [S.cc.f.length, S.seances.map(x => x.id).sort(), Object.keys(S.stats.lecture).sort()])).toEqual([1, ['s1', 's2'], ['sol:30', 'sol:31']]);
  // sauvegarde d'un autre appareil : filages réunis, la date et le tempo du téléphone restent
  await importer({ seances: [], stats: { lecture: {}, oreille: {} }, cc: { d: '2030-05-01', bpm: 60, f: [[1900000000000, 0, 0, 80, 0], [1900000500000, 2, 3, 60, 1]] } });
  // @ts-ignore
  await expect.poll(() => page.evaluate(() => S.cc)).toEqual({ d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0], [1900000500000, 2, 3, 60, 1, 0]] });
  // copie automatique : le concert est dedans
  // @ts-ignore
  expect(await page.evaluate(() => { snapshot('import'); return loadSnaps()[0].data.cc.f.length; })).toBe(2);
});

test('CC12. hors ligne : le filage marche sans réseau', async ({ page, context }) => {
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await page.goto('./#seance');
  await context.setOffline(true);                                                   // le filage ne demande rien au réseau
  await page.locator('#cc-go').click();
  await page.locator('#cc-play').click();
  await expect(page.locator('#cc-stop')).toBeVisible();
  await page.locator('#cc-stop').click();
  await context.setOffline(false);
});

for (const [nom, vp] of [['390 × 844', { width: 390, height: 844 }], ['414 × 896', devices['iPhone 11 Pro Max'].viewport]]) {
  test(`CC13. ${nom} : carte, réglages et écran du filage lisibles, cibles ≥ 44 px, rien ne déborde`, async ({ page }) => {
    await page.setViewportSize(vp);
    await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
    await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
    await page.goto('./#seance');
    const mesure = () => page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      petits: [...document.querySelectorAll('#cc-card button, #cc-card a, #cc-fil button')].filter(e => /** @type {HTMLElement} */ (e).offsetParent !== null)
        .map(e => [e.textContent, Math.round(e.getBoundingClientRect().height)]).filter(([, h]) => +h < 44) }));
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    // étape « croches » : le lien vers la Répétition est visible, et lisible
    await page.clock.setFixedTime(new Date('2030-03-21T12:00:00Z'));
    // @ts-ignore
    await page.evaluate(() => renderConcert());
    await expect(page.locator('#cc-rp')).toBeVisible();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    await page.locator('#cc-go').click();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    await page.locator('#cc-play').click();
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
    const ch = await page.locator('#cc-ch').boundingBox(), stop = await page.locator('#cc-stop').boundingBox();
    expect(ch && ch.width).toBeLessThanOrEqual(vp.width);
    expect(stop && stop.y + stop.height).toBeLessThanOrEqual(vp.height);              // Stop visible sans défiler
    // @ts-ignore
    expect(await page.evaluate(() => { const s = document.getElementById('cc-p-play'); return s.scrollHeight - s.clientHeight; })).toBeLessThanOrEqual(0);
    await page.locator('#cc-stop').click();
    // le bilan : boutons lisibles
    // @ts-ignore
    await page.evaluate(() => { CC.last = { start: 1, bpm: 80, clic: 0, piano: 0 }; ccMode('bilan'); document.getElementById('cc-zones').hidden = false; });
    expect(await mesure()).toEqual({ scroll: 0, petits: [] });
  });
}

test('CC14. au départ du filage : le métronome s’arrête (pas deux clics à la fois)', async ({ page }) => {
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await page.goto('./#tempo');
  await page.locator('#mt-go').click();
  // @ts-ignore
  expect(await page.evaluate(() => MT.on)).toBe(true);
  // @ts-ignore
  await page.evaluate(() => { location.hash = '#seance'; });
  await page.locator('#cc-go').click();
  await page.locator('#cc-play').click();
  // @ts-ignore
  expect(await page.evaluate(() => [MT.on, AWAKE.has('metro')])).toEqual([false, false]);
  await page.locator('#cc-stop').click();
});

test('CC15. Stop pendant le décompte : retour aux réglages, plus rien ne bouge ensuite, rien de noté', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page);
  await page.locator('#cc-go').click();
  await page.locator('#cc-play').click();
  await page.clock.runFor(1000);
  await expect(page.locator('#cc-next')).toContainText('Décompte… départ mesure 1 : Em');   // le 1er accord est annoncé
  await page.locator('#cc-stop').click();
  await expect(page.locator('#cc-p-set')).toBeVisible();
  await page.clock.runFor(220000);
  await expect(page.locator('#cc-p-set')).toBeVisible();
  await expect(page.locator('#cc-p-bilan')).toBeHidden();
  // @ts-ignore
  expect(await page.evaluate(() => [CC.run, AWAKE.has('cc')])).toEqual([null, false]);
  expect((await etat(page)).cc.f).toEqual([]);
});

test('CC16. le J-n se met à jour en revenant sur Aujourd’hui, sans recharger l’app', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-04T12:00:00Z'));
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.goto('./#seance');
  await expect(page.locator('#cc-j')).toHaveText('J-1');
  await page.clock.setFixedTime(new Date('2030-04-05T12:00:00Z'));
  await page.locator('nav a[data-v="morceaux"]').click();
  await page.locator('nav a[data-v="seance"]').click();
  await expect(page.locator('#cc-j')).toHaveText('Jour J');
  await expect(page.locator('#cc-step')).toHaveText('Jour J');
});

test('CC17. app quittée pendant le filage : il continue, mais il n’est pas noté', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 90, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page, 1000);                                                 // seule la fin compte ici
  await page.locator('#cc-go').click();
  await page.locator('#cc-play').click();
  await page.clock.runFor(20000);
  // @ts-ignore
  await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange'));
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await page.clock.runFor(167500);                                                  // juste après la fin (280 temps à 90, depuis le 1er clic)
  await expect(page.locator('#cc-p-bilan')).toBeHidden();
  await expect(page.locator('.toast', { hasText: 'interrompu' })).toBeVisible();
  expect((await etat(page)).cc.f).toEqual([]);
});

test('CC18. une copie restaurée rend aussi les filages du concert', async ({ page }) => {
  await poser(page, { d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0]] });
  await page.goto('./#journal');
  // @ts-ignore
  await page.evaluate(() => { snapshot('import'); S.cc.f = []; S.cc.bpm = 60; saveLocal(); renderSnaps(); });
  await page.locator('#snap-sel').selectOption('0');
  await page.locator('#snap-restore').click();
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Copie restaurée' })).toBeVisible();
  expect((await etat(page)).cc).toEqual({ d: '2030-04-05', bpm: 80, f: [[1900000000000, 0, 0, 80, 0, 0]] });
});

test('CC19. un filage avec le piano de l’app est noté comme tel ; « Ne pas noter » n’enregistre rien', async ({ page }) => {
  test.slow();
  await page.clock.install({ time: new Date('2030-03-28T12:00:00Z') });
  await poser(page, { d: '2030-04-05', bpm: 90, f: [] });
  await page.goto('./#seance');
  await horlogeSimulee(page, 1000);                                                 // seule la fin compte ici
  for (const [piano, noter] of [[true, true], [false, false]]) {
    await page.locator('#cc-go').click();
    await page.locator('#cc-piano').setChecked(piano);
    await page.locator('#cc-play').click();
    await page.clock.runFor((69 * 4 + 4) * (60000 / 90) + 1500);
    await expect(page.locator('#cc-p-bilan')).toBeVisible();
    if (noter) await page.locator('#cc-arr button[data-a="0"]').click(); else await page.locator('#cc-nonote').click();
    await expect(page.locator('#cc-fil')).toBeHidden();
  }
  expect((await etat(page)).cc.f.map(x => x.slice(1))).toEqual([[0, 0, 90, 0, 1]]);
});

for (const [jour, etape, lien, de, a] of [['2030-03-16', 'sec', 'Travailler une section', '1', '69'], ['2030-03-21', 'cro', 'Les croches (mesures 58 à 69) en boucle', '58', '69'], ['2030-03-28', 'tout', null, null, null], ['2030-03-05', 'acc', null, null, null], ['2030-04-02', 'calme', null, null, null], ['2030-04-05', 'jour', null, null, null]]) {
  test(`CC20. lien vers la Répétition (Plus › Tempo) selon l’étape : ${etape}`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`${jour}T12:00:00Z`));
    await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
    const REPET = JSON.stringify({ v: 1, p: { sourire: { c: { 5: 'repère fictif' }, bpm: 72 } } });   // tempo et repère gardés dans la Répétition
    await page.addInitScript(r => { if (!localStorage.getItem('vestale-repet-v1')) localStorage.setItem('vestale-repet-v1', r); }, REPET);
    await page.goto('./#seance');
    await expect(page.locator('#cc-card button:visible')).toHaveCount(1);          // toujours un seul bouton
    if (!lien) { await expect(page.locator('#cc-rp')).toBeHidden(); return; }
    await expect(page.locator('#cc-rp')).toContainText(lien);
    await page.locator('#cc-rp').click();
    await expect(page).toHaveURL(/#tempo$/);
    await expect(page.locator('#rp-piece')).toHaveValue('sourire');
    await expect(page.locator('#rp-card')).toBeInViewport();                        // la page défile jusqu'à la Répétition
    await expect(page.locator('#rp-from')).toHaveValue(de); await expect(page.locator('#rp-to')).toHaveValue(a);
    if (etape === 'cro') await expect(page.locator('#rp-loop')).toBeChecked();      // « en boucle » : la boucle est cochée
    // @ts-ignore
    expect(await page.evaluate(() => localStorage.getItem('vestale-repet-v1'))).toBe(REPET);   // données de la Répétition intactes
  });
}

test('CC21. filage et Répétition ne jouent jamais ensemble', async ({ page }) => {
  await poser(page, { d: '2030-04-05', bpm: 80, f: [] });
  await page.clock.setFixedTime(new Date('2030-03-28T12:00:00Z'));
  await page.goto('./#seance');
  // une répétition en cours, puis « Démarrer » le filage : la répétition s'arrête
  // @ts-ignore
  await page.evaluate(() => rpStart());
  // @ts-ignore
  expect(await page.evaluate(() => RP.on)).toBe(true);
  await page.locator('#cc-go').click();
  await page.locator('#cc-play').click();
  // @ts-ignore
  expect(await page.evaluate(() => [RP.on, !!CC.run])).toEqual([false, true]);
  // et l'inverse : une répétition lancée pendant le filage l'arrête
  // @ts-ignore
  await page.evaluate(() => rpStart());
  // @ts-ignore
  expect(await page.evaluate(() => [RP.on, CC.run])).toEqual([true, null]);
  await expect(page.locator('#cc-p-set')).toBeVisible();
  // @ts-ignore
  await page.evaluate(() => rpStop(''));
  // le métronome aussi : lancé pendant le filage, il l'arrête
  await page.locator('#cc-play').click();
  // @ts-ignore
  expect(await page.evaluate(() => !!CC.run)).toBe(true);
  // @ts-ignore
  await page.evaluate(() => mtStart());
  // @ts-ignore
  expect(await page.evaluate(() => [MT.on, CC.run])).toEqual([true, null]);
  // @ts-ignore
  await page.evaluate(() => mtStop());
});
