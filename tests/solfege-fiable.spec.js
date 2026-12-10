// @ts-check
// Solfège fiable : six constats de la passe de test (LV-001 à 005 et 011), un test par constat.
// Données de test fictives ; aucun profil réel.
const { test, expect } = require('@playwright/test');

/** Répond à la question en cours : juste (ou faux si `faux`). */
const repondre = async (page, faux = false) => {
  // @ts-ignore
  const a = await page.evaluate(() => SF.cur.ans);
  // @ts-ignore
  const n = await page.evaluate(() => SF.cur.choices.length);
  await page.locator(`#sf-ans button[data-i="${faux ? (a + 1) % n : a}"]`).click();
};

test('SF1 (LV-001). portée : Sol3 (clé de sol) et Si1 (clé de fa) entières, comme les notes les plus aiguës ; taille de la portée inchangée', async ({ page }) => {
  await page.goto('./#solfege');
  await page.locator('#sf-type button[data-t="sol"]').click();
  await page.locator('#sf-go').click();                       // Clé de sol, niveau ouvert : la portée devient visible
  await expect(page.locator('#sf-staff')).toBeVisible();
  // @ts-ignore
  const r = await page.evaluate(() => {
    const svg = document.getElementById('sf-staff'), out = [];
    const mesure = nom => {
      const box = svg.getBoundingClientRect();
      // Tout ce que la portée dessine : notes, lignes, hampes, silences, clés, armures, altérations.
      const parts = [...svg.querySelectorAll('ellipse, line, rect, path, polygon, text')].map(e => e.getBoundingClientRect());
      const worst = Math.max(...parts.map(b => Math.max(box.top - b.top, b.bottom - box.bottom)));
      out.push({ nom, worst: Math.round(worst * 10) / 10 });
    };
    for (const [clef, d] of [['sol', 25], ['sol', 43], ['fa', 13], ['fa', 31]]) {
      // @ts-ignore
      sfDraw({ clef, notes: [{ d }] });
      mesure(`${clef} ${d}`);
    }
    // Et les questions de tous les thèmes, au niveau Avancé (armures à 7 altérations, accords de septième, silences…).
    for (const t of ['sol', 'fa', 'durees', 'tons', 'alt', 'armure', 'interv', 'accords'])
      for (let i = 0; i < 40; i++) {
        // @ts-ignore
        const q = SF_GEN[t](3);
        // @ts-ignore
        sfDraw(q.draw);
        mesure(`${t} ${JSON.stringify(q.draw)}`);
      }
    // @ts-ignore
    const vb = svg.viewBox.baseVal;
    return { out, w: vb.width, h: vb.height };
  });
  expect(r.w).toBe(320);
  expect(r.h).toBe(150);                                       // même proportion : rien ne bouge sous la portée
  for (const x of r.out) expect(x.worst, x.nom).toBeLessThanOrEqual(0);
});

test('SF2 (LV-002). points faibles : une notion ratée 30 fois revient plus souvent en Tons, Altérations et Intervalles Avancé ; anciennes clés relues', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  const r = await page.evaluate(() => {
    const N = 3000, freq = (gen, k) => { let n = 0; for (let i = 0; i < N; i++) if (gen().k === k) n++; return n / N; };
    // 30 erreurs, avec la règle de l'app : +2 par erreur, plafond 40.
    const rater = key => { let w = 0; for (let i = 0; i < 30; i++) w = Math.min(40, w + 2); S.solf.w = { [key]: w }; };
    const cas = [['tons', 3, 'Mi-Fa'], ['alt', 3, 'kb'], ['interv', 3, '3maj']];
    return cas.map(([t, lv, k]) => {
      S.solf.w = {};
      // @ts-ignore
      const avant = freq(() => SF_GEN[t](lv), k);
      rater(t + ':' + k);
      // @ts-ignore
      const apres = freq(() => SF_GEN[t](lv), k);
      return { t, k, avant, apres };
    });
  });
  for (const x of r) {
    expect(x.avant, `${x.t} ${x.k} avant`).toBeGreaterThan(0.03);
    expect(x.apres, `${x.t} ${x.k} : ${x.avant} → ${x.apres}`).toBeGreaterThan(2.5 * x.avant);
    expect(x.apres, `${x.t} ${x.k} : pas d'envahissement`).toBeLessThan(0.9);
  }
  console.log('SF2 fréquences (avant → après 30 erreurs) : ' + r.map(x => `${x.t}:${x.k} ${(100 * x.avant).toFixed(1)} % → ${(100 * x.apres).toFixed(1)} %`).join(' ; '));

  // Une ancienne sauvegarde (clé « interv:3maj ») est relue après rechargement et pèse bien sur le tirage.
  // @ts-ignore
  await page.evaluate(() => { S.solf.w = { 'interv:3maj': 40 }; saveLocal(); });
  await page.reload();
  // @ts-ignore
  const relu = await page.evaluate(() => { let n = 0; for (let i = 0; i < 3000; i++) if (SF_GEN.interv(3).k === '3maj') n++; return { w: S.solf.w, f: n / 3000 }; });
  expect(relu.w).toEqual({ 'interv:3maj': 40 });
  expect(relu.f).toBeGreaterThan(0.15);

  // De bout en bout : une erreur en chrono enregistre une clé que le tirage relit.
  // @ts-ignore
  await page.evaluate(() => { S.solf.w = {}; S.solf.lv = { tons: 3 }; saveLocal(); });
  await page.reload();
  await page.locator('#sf-type button[data-t="tons"]').click();
  await page.locator('#sf-lvl button[data-l="3"]').click();
  await page.locator('#sf-go').click();
  // @ts-ignore
  const k = await page.evaluate(() => SF.cur.k);
  await repondre(page, true);
  // @ts-ignore
  expect(await page.evaluate(key => S.solf.w['tons:' + key], k)).toBe(2);
});

test('SF3 (LV-003). « Tes points faibles » distingue tierce majeure et tierce mineure', async ({ page }) => {
  await page.goto('./#solfege');
  // @ts-ignore
  await page.evaluate(() => { S.solf.w = { 'interv:3maj': 6, 'interv:3min': 4, 'interv:5': 2 }; saveLocal(); renderSolf(); });
  await expect(page.locator('#sf-weak li')).toHaveText(['Intervalles : tierce majeure', 'Intervalles : tierce mineure', 'Intervalles : quinte']);
});

test('SF4 (LV-004). chrono : un niveau 🔒 ne se lance pas (bouton désactivé, message) ; les leçons restent ouvertes', async ({ page }) => {
  await page.goto('./#solfege');
  await page.locator('#sf-type button[data-t="accords"]').click();
  await expect(page.locator('#sf-go')).toBeEnabled();
  await expect(page.locator('#sf-lock')).toBeHidden();
  await page.locator('#sf-lvl button[data-l="3"]').click();
  await expect(page.locator('#sf-lvl button.on')).toHaveText('Avancé 🔒');
  await expect(page.locator('#sf-go')).toBeDisabled();
  await expect(page.locator('#sf-lock')).toBeVisible();
  await expect(page.locator('#sf-lock')).toContainText('Réussis le niveau précédent');
  // Même appelé directement, le chrono verrouillé ne démarre pas.
  // @ts-ignore
  await page.evaluate(() => sfStart('chrono', 'accords', 1, 3));
  // @ts-ignore
  expect(await page.evaluate(() => SF.on)).toBe(false);
  await expect(page.locator('#sf-run')).toBeHidden();
  // @ts-ignore
  expect(await page.evaluate(() => Object.keys(S.solf.best))).toEqual([]);
  // Mélange : le niveau Intermédiaire est fermé tant que le niveau général est Débutant.
  await page.locator('#sf-type button[data-t="mix"]').click();
  await page.locator('#sf-lvl button[data-l="2"]').click();
  await expect(page.locator('#sf-go')).toBeDisabled();
  // Le message dit comment l'ouvrir en Mélange : par les leçons, pas par un chrono.
  await expect(page.locator('#sf-lock')).toContainText('toutes les leçons des niveaux précédents sont acquises');
  await expect(page.locator('#sf-lock')).not.toContainText('90 %');
  // Retour à un niveau ouvert : le chrono repart.
  await page.locator('#sf-lvl button[data-l="1"]').click();
  await expect(page.locator('#sf-go')).toBeEnabled();
  await expect(page.locator('#sf-lock')).toBeHidden();
  // Le parcours des leçons ne change pas : une leçon Avancé s'ouvre.
  await page.locator('#sf-lessons details[data-id="final"] summary').click();
  await page.locator('#sf-lessons button[data-les="final"]').click();
  await expect(page.locator('#sf-title')).toHaveText('Leçon · Examen final');
});

test('SF5 (LV-005). « jours d’affilée » compte les jours avec au moins 60 s de solfège ; minutes de la semaine inchangées', async ({ page }) => {
  await page.goto('./#programme');
  await expect(page.locator('#k-streak')).toHaveText('0');
  // @ts-ignore
  await page.evaluate(() => {
    const at = j => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - j, 12).getTime(); };
    // Aujourd'hui 60 s ; hier 45 + 20 s ; avant-hier 30 s seulement (ne compte pas) ; il y a 3 jours 300 s.
    S.seances = [];
    S.solf.hist = [[at(0), 'sol', 60, 5, 0], [at(1), 'interv', 45, 3, 1], [at(1), 'tons', 20, 2, 0], [at(2), 'sol', 30, 1, 0], [at(3), 'mix', 300, 20, 2]];
    saveLocal();
  });
  await page.reload();
  await expect(page.locator('#k-streak')).toHaveText('2');
  await expect(page.locator('#k-week')).toHaveText('0');      // le solfège ne gonfle pas les minutes de la semaine
  // @ts-ignore
  expect(await page.evaluate(() => S.seances.length)).toBe(0);
  // 59 s aujourd'hui seulement : la série ne compte pas ce jour-là.
  // @ts-ignore
  await page.evaluate(() => { const d = new Date(); S.solf.hist = [[new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12).getTime(), 'sol', 59, 4, 0]]; saveLocal(); });
  await page.reload();
  await expect(page.locator('#k-streak')).toHaveText('0');
});

test('SF6 (LV-011). leçon 3 : silences, figures pointées et double croche toujours interrogés ; le chrono Durées niveau 1 ne change pas', async ({ page }) => {
  await page.clock.install();
  await page.goto('./#solfege');
  await page.locator('#sf-lessons details[data-id="durees"] summary').click();
  await page.locator('#sf-lessons button[data-les="durees"]').click();
  await expect(page.locator('#sf-title')).toHaveText('Leçon · Durées et silences');
  const vus = [];
  for (let i = 0; i < 10; i++) {
    await expect(page.locator('#sf-clock')).toHaveText(`Question ${i + 1}/10`);
    // @ts-ignore
    vus.push(await page.evaluate(() => +SF.cur.k));
    await repondre(page);
    await page.clock.runFor(800);
  }
  await expect(page.locator('#sf-sum')).toContainText('10 justes');
  expect(new Set(vus).size).toBe(10);                          // 10 figures différentes
  expect(vus).toContain(7);                                    // double croche
  expect(vus.filter(i => i >= 8).length).toBeGreaterThanOrEqual(3);   // au moins 3 silences
  expect(vus.some(i => i === 1 || i === 3)).toBe(true);        // une figure pointée
  expect(vus).not.toContain(5);                                // la croche pointée n'est pas enseignée dans la leçon
  // La règle tient sur de nombreux tirages.
  // @ts-ignore
  const ok = await page.evaluate(() => { for (let n = 0; n < 2000; n++) { const q = sfDurQueue(); if (q.length !== 10 || !q.includes(7) || q.filter(i => i >= 8).length < 3 || !(q.includes(1) || q.includes(3)) || q.includes(5)) return false; } return true; });
  expect(ok).toBe(true);
  // Chrono Durées niveau 1 : toujours ronde, blanche, noire, croche.
  // @ts-ignore
  const noms = await page.evaluate(() => { const s = new Set(); for (let i = 0; i < 500; i++) { const q = SF_GEN.durees(1); s.add(+q.k); } return [...s].sort((a, b) => a - b); });
  expect(noms).toEqual([0, 2, 4, 6]);
});
