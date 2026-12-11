// @ts-check
// Lot B — Fiabilité fonctionnelle et ergonomie :
// B1 reprise après minuit & date de début & WakeLock, B2 journal fidèle aux minutes réellement jouées & idempotence 2 onglets,
// B3 brouillons de cours datés & conservation des conflits de fusion, export/restauration séance interrompue (activeRun),
// B4 ergonomie mobile (375×667 & 390×844 consigne longue), focus trap + inert et parcours historiques complets.
const { test, expect } = require('@playwright/test');
const fs = require('fs');

async function waitReady(page) {
  await page.evaluate(() => window.__STATE_READY);
}

test('LB-1. B1 — Reprise après minuit, attribution à la date de début (dimanche), identifiant stable et WakeLock', async ({ page }) => {
  await page.addInitScript(() => {
    window.__WAKE_CALLS = 0;
    const fakeLock = {
      released: false,
      addEventListener() {},
      release: async () => { fakeLock.released = true; },
    };
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: { request: async () => { window.__WAKE_CALLS++; return fakeLock; } },
    });
  });

  // Dimanche 10 mai 2026 à 23h59
  await page.clock.install({ time: new Date(2026, 4, 10, 23, 59, 0) });
  await page.clock.pauseAt(new Date(2026, 4, 10, 23, 59, 0));
  await page.goto('./');
  await waitReady(page);

  await page.locator('#dp-start').click();
  await expect(page.locator('#dp-timer')).toBeVisible();
  const startInfo = await page.evaluate(() => ({ sid: RUN.sid, startDate: RUN.startDate, wake: window.__WAKE_CALLS }));
  expect(startInfo.sid).toMatch(/^dp-/);
  expect(startInfo.startDate).toBe('2026-05-10');
  expect(startInfo.wake).toBeGreaterThanOrEqual(1);

  // Mise en pause puis passage après minuit (lundi 11 mai 00h05) + rechargement complet
  await page.locator('#dp-pause').click();
  await page.clock.pauseAt(new Date(2026, 4, 11, 0, 5, 0));
  await page.reload();
  await waitReady(page);

  // La séance interrompue avant minuit reste accessible et reprenable le lendemain
  await expect(page.locator('#dp-timer')).toBeVisible();
  await expect(page.locator('#dp-pause')).toHaveText('Reprendre');
  expect(await page.evaluate(() => ({ sid: RUN.sid, startDate: RUN.startDate }))).toEqual({
    sid: startInfo.sid,
    startDate: '2026-05-10',
  });

  // Reprendre 6 min (réacquiert WakeLock), terminer, recharger : séance attribuée au dimanche 2026-05-10 avec sid stable
  await page.locator('#dp-pause').click();
  expect(await page.evaluate(() => window.__WAKE_CALLS)).toBeGreaterThanOrEqual(1);
  await page.clock.fastForward(360_000);
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-timer')).toBeHidden();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');

  await page.reload();
  await waitReady(page);
  const saved = await page.evaluate(() => S.seances.map(s => ({ id: s.id, date: s.date, min: s.min })));
  expect(saved).toEqual([{ id: startInfo.sid, date: '2026-05-10', min: 6 }]);
});

test('LB-2. B2 — Journal fidèle aux minutes jouées (5 min ≠ 30 min), bloc Déchiffrage sauté exclu, cartes figées et idempotence 2 onglets', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const page2 = await ctx.newPage();
  try {
    await page.clock.install({ time: new Date(2026, 4, 13, 14, 0, 0) });
    await page.clock.pauseAt(new Date(2026, 4, 13, 14, 0, 0));
    await page.goto('./');
    await waitReady(page);

    // 1. Sauter les 3 premiers blocs (0 s), jouer 5 min 05 s sur le 4e bloc Plaisir -> 5 min réelles, pass vide (Déchiffrage sauté)
    await page.locator('#dp-start').click();
    await page.locator('#dp-next').click();
    await page.locator('#dp-next').click();
    await page.locator('#dp-next').click();
    await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 4/4 · Plaisir');
    await page.clock.fastForward(305_000);
    await expect(page.locator('#dp-timer-sub')).toContainText('Séance terminée');
    await page.locator('#dp-finish').click();
    await expect(page.locator('#dp-timer')).toBeHidden();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');

    await page.reload();
    await waitReady(page);
    const e1 = await page.evaluate(() => S.seances[0]);
    expect(e1.min).toBe(5);
    expect(e1.pass).toBe('');
    expect(e1.note).toContain('5 min / 30 min prévues');

    // 2. Deux onglets ouvrent la même séance en cours et cliquent « Fini » simultanément -> 1 seule entrée ajoutée (idempotence par sid)
    await page.locator('#dp-start').click();
    await expect(page.locator('#dp-timer')).toBeVisible();
    await page2.clock.install({ time: new Date(2026, 4, 13, 14, 15, 0) });
    await page2.goto('./');
    await waitReady(page2);
    await expect(page2.locator('#dp-timer')).toBeVisible();

    await Promise.all([
      page.evaluate(() => document.querySelector('#dp-finish')?.click()),
      page2.evaluate(() => document.querySelector('#dp-finish')?.click()),
    ]);
    await expect(page.locator('#dp-timer')).toBeHidden();
    await expect(page2.locator('#dp-timer')).toBeHidden();
    await page.evaluate(() => STATE_QUEUE);
    await page2.evaluate(() => STATE_QUEUE);

    await page.reload();
    await waitReady(page);
    const afterTwoTabs = await page.evaluate(() => ({
      totalIdb: S.seances.length,
      totalLs: JSON.parse(localStorage.getItem('vestale-journal-v1') || '[]').length,
    }));
    expect(afterTwoTabs).toEqual({ totalIdb: 2, totalLs: 2 });
  } finally {
    await ctx.close();
  }
});

test('LB-3. B3 — Brouillons de cours datés (immunité au debounce minuit), validation explicite et conservation des conflits de fusion', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 23, 59, 59, 900) }); // mercredi 23h59:59.9
  await page.clock.pauseAt(new Date(2026, 4, 13, 23, 59, 59, 900));
  await page.goto('./');
  await waitReady(page);

  await page.evaluate(async () => {
    await stateCommit(disk => {
      disk.dp.week[3] = 'cours'; disk.dp.weekU[3] = Date.now();
      disk.dp.week[4] = 'cours'; disk.dp.weekU[4] = Date.now();
      disk.dp.week[5] = 'piano'; disk.dp.weekU[5] = Date.now();
      return disk;
    });
    renderAll();
  });

  // 1. Saisie mercredi 23h59:59.9 -> debounce 250 ms franchit minuit (jeudi 00h00:00.2) SANS clic sur « Enregistrer mon cours »
  await page.locator('#dp-prof-text').fill('Note saisie mercredi 23h59');
  await page.clock.fastForward(400);
  await page.evaluate(() => STATE_QUEUE);

  const afterDebounce = await page.evaluate(() => ({
    coursCount: S.prof.cours.length,
    draftWed: S.dp.drafts['2026-05-13']?.text || '',
    draftThu: S.dp.drafts['2026-05-14']?.text || '',
    weekCount: document.querySelector('#dp-week-count')?.textContent,
    status: document.querySelector('#dp-prof-status')?.textContent,
  }));
  expect(afterDebounce).toEqual({
    coursCount: 0,
    draftWed: 'Note saisie mercredi 23h59',
    draftThu: '',
    weekCount: '0/7 séances',
    status: 'Brouillon enregistré · mercredi 13 mai (non validé)',
  });

  // Rechargement le jeudi : naviguer sur mercredi retrouve le brouillon intact, toujours non validé
  await page.reload();
  await waitReady(page);
  await page.locator('#dp-strip button[data-dow="3"]').click();
  await expect(page.locator('#dp-prof-text')).toHaveValue('Note saisie mercredi 23h59');
  expect(await page.evaluate(() => S.prof.cours.length)).toBe(0);

  // Validation explicite sur mercredi -> crée exactement 1 cours daté mercredi 2026-05-13, efface le brouillon, 1/7 séances
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('.toast', { hasText: 'Cours enregistré' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  const afterValidate = await page.evaluate(() => ({
    cours: S.prof.cours.map(c => ({ date: c.date, notes: c.notes })),
    draftWed: S.dp.drafts['2026-05-13'] || null,
  }));
  expect(afterValidate).toEqual({
    cours: [{ date: '2026-05-13', notes: 'Note saisie mercredi 23h59' }],
    draftWed: null,
  });

  // 2. Conservation des conflits de fusion : 2 cours distincts à la même date + 2 questions.note distinctes
  await page.locator('#dp-strip button[data-dow="3"]').click();
  await page.locator('#dp-q-text').fill('Question locale téléphone A');
  await page.locator('#dp-q-save').click();
  await page.evaluate(() => STATE_QUEUE);

  const conflictBackup = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-14T08:00:00Z',
    data: {
      seances: [],
      questions: { done: {}, items: [], note: 'Question concurrente téléphone B', noteU: new Date(2026, 4, 14, 8, 0, 0).getTime() },
      prof: {
        cours: [{ id: 'pc-conflict-b', date: '2026-05-13', next: '', notes: 'Autre note de cours fusionnée', u: new Date(2026, 4, 13, 19, 0, 0).getTime() }],
        obj: [],
      },
    },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'conflict.json', mimeType: 'application/json', buffer: conflictBackup });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();

  // Sur Jour COURS (mercredi) : les deux notes sont conservées et visibles (#dp-prof-conflicts) + questions.note conserve les deux textes
  await page.locator('#dp-strip button[data-dow="3"]').click();
  await expect(page.locator('#dp-prof-conflicts')).toBeVisible();
  const conflictView = await page.evaluate(() => ({
    primary: document.querySelector('#dp-prof-text')?.value,
    conflicts: document.querySelector('#dp-prof-conflicts')?.textContent,
    qNote: S.questions.note,
  }));
  expect(conflictView.primary + ' | ' + conflictView.conflicts).toContain('Note saisie mercredi 23h59');
  expect(conflictView.primary + ' | ' + conflictView.conflicts).toContain('Autre note de cours fusionnée');
  expect(conflictView.qNote).toContain('Question locale téléphone A');
  expect(conflictView.qNote).toContain('Question concurrente téléphone B');

  // Sur Jour PIANO (vendredi) : dpTeacherNotes agrège les deux notes fusionnées du même jour
  await page.locator('#dp-strip button[data-dow="5"]').click();
  await expect(page.locator('#dp-prof-box')).toContainText('Note saisie mercredi 23h59');
  await expect(page.locator('#dp-prof-box')).toContainText('Autre note de cours fusionnée');
});

test('LB-4. Export et restauration d’une séance interrompue (activeRun) avec protection contre les conflits', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 15, 0, 0) });
  await page.clock.pauseAt(new Date(2026, 4, 13, 15, 0, 0));
  await page.goto('./');
  await waitReady(page);

  // Démarrer une séance, avancer au bloc 2 (5 min 30 s), mettre en pause et exporter
  await page.locator('#dp-start').click();
  await page.clock.fastForward(330_000);
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 2/4 · Morceau du moment');
  await expect(page.locator('#dp-clock')).toHaveText('14:30');
  await page.locator('#dp-pause').click();
  const exportedSid = await page.evaluate(() => RUN.sid);

  await page.locator('#plus-btn').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.locator('#plus-bk-save').click()]);
  const body = fs.readFileSync(await download.path(), 'utf8');
  const parsed = JSON.parse(body);
  expect(parsed.schema).toBe(80);
  expect(parsed.data.activeRun).toBeTruthy();
  expect(parsed.data.activeRun.sid).toBe(exportedSid);
  expect(parsed.data.activeRun.on).toBe(false);
  expect(parsed.data.activeRun.idx).toBe(1);

  // Effacer l'appareil, recharger, puis importer : la séance interrompue revient en pause au bloc 2 (14:30)
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#dp-timer')).toBeHidden();

  await page.locator('#bk-file').setInputFiles({ name: 'la-vestale-sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  await expect(page.locator('#dp-timer')).toBeVisible();
  await expect(page.locator('#dp-timer-step')).toHaveText('Bloc 2/4 · Morceau du moment');
  await expect(page.locator('#dp-clock')).toHaveText('14:30');
  await expect(page.locator('#dp-pause')).toHaveText('Reprendre');

  // Protection contre conflit : importer une autre séance interrompue pendant qu'une séance est active localement ne l'écrase JAMAIS
  const otherRunBackup = JSON.parse(body);
  otherRunBackup.data.activeRun.sid = 'dp-other-device-999';
  otherRunBackup.data.activeRun.idx = 3;
  await page.locator('#bk-file').setInputFiles({ name: 'other-run.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(otherRunBackup)) });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Séance en cours conservée' }).last()).toBeVisible();
  expect(await page.evaluate(() => RUN.sid)).toBe(exportedSid);

  // Protection contre résurrection : une fois la séance terminée, réimporter le JSON ne relance PAS le minuteur
  await page.locator('#dp-finish').click();
  await expect(page.locator('#dp-timer')).toBeHidden();
  await page.locator('#bk-file').setInputFiles({ name: 'la-vestale-sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(body) });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  await expect(page.locator('#dp-timer')).toBeHidden();
});

test('LB-5. B4 — Ergonomie mobile (Commencer visible 375×667 et 390×844 consigne longue), focus trap + inert et parcours historiques', async ({ page }) => {
  // 1. iPhone SE 375×667 : bouton Commencer entièrement visible sans défilement, 0 débordement, cibles >= 44 px
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('./');
  await waitReady(page);
  const check375 = await page.evaluate(() => {
    const start = document.querySelector('#dp-start').getBoundingClientRect();
    const targets = ['#plus-btn', '#dp-week-btn', '#dp-start', ...document.querySelectorAll('#dp-strip .dp-day'), ...document.querySelectorAll('.dp-pen')];
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      startBottom: Math.round(start.bottom),
      min44: targets.every(t => {
        const el = typeof t === 'string' ? document.querySelector(t) : t;
        const r = el.getBoundingClientRect();
        return r.height >= 44 && r.width >= 44;
      }),
    };
  });
  expect(check375.overflow).toBe(0);
  expect(check375.startBottom).toBeLessThanOrEqual(667);
  expect(check375.min44).toBe(true);

  // 2. iPhone 390×844 avec consigne très longue (~900 car.) : repliée par défaut, bouton Voir tout >= 44 px, Commencer visible <= 844 px
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(async () => {
    await stateCommit(disk => {
      disk.prof.cours.unshift({ id: 'p-long-b4', date: '2026-05-12', next: '', notes: 'Consigne détaillée du professeur pour le travail mains séparées. '.repeat(14), u: 9000 });
      return disk;
    });
    renderAll();
  });
  const check390 = await page.evaluate(() => {
    const start = document.querySelector('#dp-start').getBoundingClientRect();
    const toggle = document.querySelector('#dp-prof-toggle');
    const toggleRect = toggle ? toggle.getBoundingClientRect() : null;
    return {
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      startBottom: Math.round(start.bottom),
      hasCollapsed: document.querySelector('#dp-prof-box p')?.classList.contains('collapsed'),
      toggleExpanded: toggle?.getAttribute('aria-expanded'),
      toggleMin44: toggleRect ? toggleRect.height >= 44 : false,
    };
  });
  expect(check390.overflow).toBe(0);
  expect(check390.startBottom).toBeLessThanOrEqual(844);
  expect(check390.hasCollapsed).toBe(true);
  expect(check390.toggleExpanded).toBe('false');
  expect(check390.toggleMin44).toBe(true);
  await page.locator('#dp-prof-toggle').click();
  await expect(page.locator('#dp-prof-toggle')).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#dp-prof-toggle')).toHaveText('Replier');
  await page.locator('#dp-prof-toggle').click();
  await expect(page.locator('#dp-prof-toggle')).toHaveAttribute('aria-expanded', 'false');

  // 3. Focus trap + inert sur #plus-drawer (Shift+Tab ne s'échappe JAMAIS vers #dp-start)
  await page.locator('#plus-btn').click();
  await expect(page.locator('#plus-drawer')).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('main').inert === true)).toBe(true);
  await page.keyboard.press('Shift+Tab');
  const insidePlus = await page.evaluate(() => {
    const d = document.querySelector('#plus-drawer');
    return { inside: d.contains(document.activeElement), activeId: document.activeElement?.id || '' };
  });
  expect(insidePlus.inside).toBe(true);
  expect(insidePlus.activeId).not.toBe('dp-start');
  await page.keyboard.press('Escape');
  await expect(page.locator('#plus-drawer')).toBeHidden();
  expect(await page.evaluate(() => document.querySelector('main').inert === false)).toBe(true);
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('plus-btn');

  // 4. Focus trap + inert sur #week-modal
  await page.locator('#dp-week-btn').click();
  await expect(page.locator('#week-modal')).toBeVisible();
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.querySelector('#week-modal').contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#week-modal')).toBeHidden();
  expect(await page.evaluate(() => document.activeElement?.id)).toBe('dp-week-btn');

  // 5. Focus trap + role="dialog" + aria-modal="true" sur #dlg
  const askProm = page.evaluate(() => ask('Confirmation de test'));
  await expect(page.locator('#dlg')).toBeVisible();
  await expect(page.locator('#dlg')).toHaveAttribute('role', 'dialog');
  await expect(page.locator('#dlg')).toHaveAttribute('aria-modal', 'true');
  await page.keyboard.press('Shift+Tab');
  expect(await page.evaluate(() => document.querySelector('#dlg').contains(document.activeElement))).toBe(true);
  await page.keyboard.press('Escape');
  expect(await askProm).toBe(false);

  // 6. Parcours complet depuis l'accueil vers la visite guidée (#programme) et préservation des routes historiques
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.locator('#plus-btn').click();
  await page.locator('#plus-drawer a[href="#programme"]').click();
  await expect(page.locator('#v-programme')).toBeVisible();
  await expect(page.locator('#tour')).toBeVisible();
  for (const hash of ['#coach', '#solfege', '#morceaux', '#clavier', '#tempo', '#journal', '#carnet', '#alkan', '#seance']) {
    await page.goto('./' + hash);
    await waitReady(page);
  }
  await expect(page.locator('#v-seance')).toBeVisible();
  expect(errors).toEqual([]);
});

test('LB-6. Lecture éclair — sélecteur 3 modes (mixte par défaut), persistance IndexedDB, cohérence clavier/Sprint et Solfège intact', async ({ page }) => {
  await page.goto('./#lecture');
  await waitReady(page);

  // 1. En l'absence de préférence enregistrée, Lecture éclair démarre en mode mixte (Française + Internationale)
  await expect(page.locator('#lec-noms button.on')).toHaveText('Les deux');
  await expect(page.locator('#lec-noms button[data-n="both"]')).toHaveAttribute('aria-pressed', 'true');
  const ansDefault = await page.locator('#lec-ans button').allTextContents();
  expect(ansDefault).toEqual(['Do · C', 'Ré · D', 'Mi · E', 'Fa · F', 'Sol · G', 'La · A', 'Si · B']);
  expect(await page.locator('#kb-mini .key[data-m="60"] .kl').textContent()).toBe('Do4\nC4');

  // 2. Bascule entre les 3 modes + cohérence sur clavier virtuel, Lecture éclair et Sprint 20 notes
  await page.locator('#lec-noms button[data-n="fr"]').click();
  await expect(page.locator('#lec-noms button.on')).toHaveText('Française');
  expect(await page.locator('#lec-ans button').allTextContents()).toEqual(['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si']);
  expect(await page.locator('#kb-mini .key[data-m="60"] .kl').textContent()).toBe('Do4');

  await page.locator('#lec-noms button[data-n="en"]').click();
  await expect(page.locator('#lec-noms button.on')).toHaveText('Internationale');
  expect(await page.locator('#lec-ans button').allTextContents()).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
  expect(await page.locator('#kb-mini .key[data-m="60"] .kl').textContent()).toBe('C4');
  expect(await page.locator('#kb-main .key[data-m="60"] .kl').textContent()).toBe('C4');

  await page.locator('#lec-noms button[data-n="both"]').click();
  await expect(page.locator('#lec-noms button.on')).toHaveText('Les deux');
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');
  expect(await page.locator('#kb-main .key[data-m="60"] .kl').textContent()).toBe('Do4\nC4');

  // Démarrer un Sprint 20 notes en mode mixte : boutons et feedback cohérents
  await page.locator('#lec-sprint').click();
  await expect(page.locator('#lec-sprint-tag')).toHaveText('Sprint 0/20');
  const targetL = await page.evaluate(() => ((lecCur.d % 7) + 7) % 7);
  await page.locator(`#lec-ans button[data-l="${targetL}"]`).click();
  await expect(page.locator('#lec-sprint-tag')).toHaveText('Sprint 1/20');
  await expect(page.locator('#lec-fb')).toContainText(/Juste : (Do|Ré|Mi|Fa|Sol|La|Si)\d \([A-G]\d\)/);

  // 3. Persistance transactionnelle dans IndexedDB (survit au reload ET même si vestale-noms est absent de localStorage)
  await page.locator('#lec-noms button[data-n="fr"]').click();
  await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');
  await page.evaluate(() => localStorage.removeItem('vestale-noms'));
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#lec-noms button.on')).toHaveText('Française');
  expect(await page.locator('#lec-ans button').allTextContents()).toEqual(['Do', 'Ré', 'Mi', 'Fa', 'Sol', 'La', 'Si']);

  // 4. Module historique de solfège classique intégralement accessible et intact
  await page.goto('./#solfege');
  await waitReady(page);
  await expect(page.locator('#v-solfege')).toBeVisible();
  await expect(page.locator('#sf-go')).toBeVisible();
  expect(await page.locator('#sf-lessons details').count()).toBeGreaterThanOrEqual(20);
  expect(await page.locator('#sf-cult details').count()).toBeGreaterThanOrEqual(5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
});
