// @ts-check
// Lot A — Fondation transactionnelle IndexedDB (la-vestale-state), Zero Data Loss, concurrence multi-onglets,
// migration non destructive, miroir v79 à double empreinte, tombstones et limites Carnet / Écoute.
const { test, expect } = require('@playwright/test');

const LS = 'vestale-studio-v1';
const JOURNAL_LS = 'vestale-journal-v1';
const SNAP = 'vestale-copies-v1';

async function waitReady(page) {
  await page.evaluate(() => window.__STATE_READY);
}

test('LA-1. A1 — Limites Carnet du prof (PROF_MAX_C=200, PROF_MAX_O=300) : refus avant mutation, zéro éviction et zéro consigne orpheline', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 10, 0, 0) }); // mercredi
  await page.goto('./');
  await waitReady(page);

  // Peupler exactement 200 cours + 1 consigne liée au cours le plus ancien (pc-0)
  await page.evaluate(async () => {
    const cours = Array.from({ length: 200 }, (_, i) => {
      const d = new Date(2025, 0, 1 + i);
      const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      return { id: 'pc-' + i, date: k, next: '', notes: 'Cours #' + i, u: 1000 + i };
    }).reverse();
    S.prof.cours = cours;
    S.prof.obj = [{ id: 'po-oldest', c: 'pc-0', piece: 'fontaine', a: 1, b: 2, bpm: 60, asp: [], t: 'Liée au plus ancien', st: 0, ord: 1, ts: 1000, vts: 0, u: 1000 }];
    S.dp.week[3] = 'cours'; S.dp.weekU[3] = 5000;
    await saveLocal();
    renderAll();
  });

  // 1. Tentative d'ajout du 201e cours via Aujourd'hui (#dp-prof-save) -> refus explicite avant mutation
  await page.locator('#dp-prof-text').fill('Cours 201 refusé');
  await page.locator('#dp-prof-save').click();
  await expect(page.locator('.toast', { hasText: 'Carnet plein (200 cours' }).last()).toBeVisible();
  await expect(page.locator('.toast', { hasText: 'Cours enregistré' })).toHaveCount(0);

  // 2. Tentative via Carnet du prof (#pf-save-cours) -> refus explicite également
  await page.goto('./#carnet');
  await page.locator('#pf-date').fill('2026-05-13');
  await page.locator('#pf-notes').fill('Cours 201 Carnet');
  await page.locator('#pf-save-cours').click();
  await expect(page.locator('.toast', { hasText: 'Carnet plein (200 cours' }).last()).toBeVisible();

  await page.reload();
  await waitReady(page);
  const check200 = await page.evaluate(() => ({
    count: S.prof.cours.length,
    oldestPresent: S.prof.cours.some(c => c.id === 'pc-0'),
    orphanObj: S.prof.obj.some(g => g.c && !S.prof.cours.some(c => c.id === g.c)),
  }));
  expect(check200).toEqual({ count: 200, oldestPresent: true, orphanObj: false });

  // 3. Fusion 120 locaux + 120 importés distincts (> 200) -> refus avant mutation, 120 locaux préservés après reload
  await page.evaluate(async () => {
    S.prof.cours = S.prof.cours.slice(0, 120);
    await saveLocal();
  });
  const imp120 = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, exported: '2026-05-13T12:00:00Z',
    data: {
      seances: [{ id: 's-should-not-enter', ts: 1778700000000, date: '2026-05-13', piece: 'libre', min: 15, pass: '', bpm: null, feel: 4, note: 'ne doit pas entrer' }],
      prof: {
        cours: Array.from({ length: 120 }, (_, i) => ({ id: 'pimp-' + i, date: '2024-01-01', next: '', notes: 'Imp ' + i, u: 9000 + i })),
        obj: [],
      },
    },
  }));
  await page.goto('./#journal');
  await page.locator('#bk-file').setInputFiles({ name: 'imp120.json', mimeType: 'application/json', buffer: imp120 });
  await expect(page.locator('.toast', { hasText: 'plus de 200 cours' }).last()).toBeVisible();
  await expect(page.locator('#dlg')).toBeHidden();
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => ({ cours: S.prof.cours.length, seances: S.seances.length }))).toEqual({ cours: 120, seances: 0 });
});

test('LA-2. A2 — Listes d’écoute (DP_LISTEN_MAX=1000) : TOCTOU pendant confirmation bloqué et 1 000 doublons + 1 distinct préservés', async ({ page }) => {
  await page.goto('./');
  await waitReady(page);

  // 1. Scénario Sol Max : 1 000 occurrences du même id suivies d'un élément distinct -> déduplication AVANT comptage (2 uniques gardés)
  const dupList = Array.from({ length: 1000 }, (_, i) => ({ id: 'dup-same', t: 'Version ' + i, u: 1000 + i }));
  dupList.push({ id: 'distinct-1001', t: 'Élément distinct 1001', u: 99999 });
  const bufDup = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
    data: { seances: [], dp: { week: ['piano','piano','piano','piano','piano','piano','piano'], blocks: { warmup:'a',piece:'b',sight:'c',fun:'d' }, nop: 'ecoute', listen: dupList } },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'dup.json', mimeType: 'application/json', buffer: bufDup });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  const afterDup = await page.evaluate(() => S.dp.listen);
  expect(afterDup).toEqual([
    { id: 'dup-same', t: 'Version 999', u: 1999 },
    { id: 'distinct-1001', t: 'Élément distinct 1001', u: 99999 },
  ]);

  // 2. Scénario Sol Max TOCTOU : 999 locaux, ouverture import (+1), ajout concurrent d'un 1000e pendant la confirmation -> refus transactionnel sans mutation
  await page.evaluate(async () => {
    S.dp.listen = Array.from({ length: 999 }, (_, i) => ({ id: 'loc-' + i, t: 'Loc ' + i, u: 1000 + i }));
    S.dp.listenDel = {};
    await saveLocal();
    renderAll();
  });
  const bufToctou = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T11:00:00Z',
    data: {
      seances: [{ id: 's-toctou', ts: 1778700000000, date: '2026-05-13', piece: 'libre', min: 15, pass: '', bpm: null, feel: 4, note: 'ne doit pas entrer' }],
      dp: { week: ['piano','piano','piano','piano','piano','piano','piano'], blocks: { warmup:'a',piece:'b',sight:'c',fun:'d' }, nop: 'ecoute', listen: [{ id: 'imp-1001', t: 'Import 1001', u: 50000 }] },
    },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'toctou.json', mimeType: 'application/json', buffer: bufToctou });
  await expect(page.locator('#dlg')).toBeVisible();
  // Mutation concurrente pendant que la boîte de confirmation est ouverte (porte l'état disque à 1 000 éléments)
  await page.evaluate(async () => {
    await stateCommit(disk => { disk.dp.listen.push({ id: 'loc-999', t: 'Ajout concurrent 1000', u: 60000 }); return disk; });
  });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'plus de 1000 éléments' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  const afterToctou = await page.evaluate(() => ({
    len: S.dp.listen.length,
    hasLoc999: S.dp.listen.some(x => x.id === 'loc-999'),
    hasImp1001: S.dp.listen.some(x => x.id === 'imp-1001'),
    seancesLen: S.seances.length,
  }));
  expect(afterToctou).toEqual({ len: 1000, hasLoc999: true, hasImp1001: false, seancesLen: 0 });
});

test('LA-3. A3 — Atomicité, quota IDB, quota localStorage après commit IDB, mode sûr et conservation de la dernière copie', async ({ page }) => {
  await page.goto('./');
  await waitReady(page);

  await page.evaluate(async () => {
    await updateJournal(() => [{ id: 'base-1', ts: 1700000000000, date: '2026-05-10', piece: 'libre', min: 15, pass: '', bpm: null, feel: 3, note: 'Base' }]);
    await snapshot('suppression');
  });

  // 1. Quota IndexedDB dépassé pendant importData -> AUCUN « Import réussi », AUCUNE mutation partielle, dernière copie intacte
  await page.evaluate(() => {
    const P = IDBObjectStore.prototype;
    // @ts-ignore
    window.__origPut = P.put;
    P.put = function (...args) {
      if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
      // @ts-ignore
      return window.__origPut.apply(this, args);
    };
  });
  const impBuf = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
    data: {
      seances: [{ id: 'imp-fail', ts: 1700000100000, date: '2026-05-12', piece: 'libre', min: 20, pass: '', bpm: null, feel: 4, note: 'Ne doit pas passer' }],
      dp: { week: ['piano','piano','piano','piano','piano','piano','piano'], blocks: { warmup:'a',piece:'b',sight:'c',fun:'d' }, nop: 'ecoute', listen: [{ id: 'l-fail', t: 'Écoute refusée', u: 9000 }] },
    },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'quota.json', mimeType: 'application/json', buffer: impBuf });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Stockage plein' }).last()).toBeVisible();
  const toasts = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent));
  expect(toasts.some(t => /Import réussi/.test(t))).toBe(false);
  await page.evaluate(() => {
    // @ts-ignore
    IDBObjectStore.prototype.put = window.__origPut;
  });
  await page.reload();
  await waitReady(page);
  const afterQuota = await page.evaluate(() => ({
    seances: S.seances.map(s => s.id),
    listen: S.dp.listen.length,
    snaps: loadSnaps().length,
  }));
  expect(afterQuota.seances).toEqual(['base-1']);
  expect(afterQuota.listen).toBe(0);
  expect(afterQuota.snaps).toBeGreaterThanOrEqual(1);

  // 2. Quota localStorage plein APRÈS commit IDB réussi -> données durables dans IDB, survit au reload, miroir auto-réparé, copie conservée
  await page.evaluate(() => {
    const P = Storage.prototype;
    // @ts-ignore
    window.__origSet = P.setItem;
    P.setItem = function () { throw new DOMException('plein', 'QuotaExceededError'); };
  });
  const okAfterLsFull = await page.evaluate(async () => {
    return await updateJournal(entries => [{ id: 'idb-durable', ts: 1700000200000, date: '2026-05-12', piece: 'libre', min: 25, pass: '', bpm: null, feel: 4, note: 'Durable IDB' }, ...entries]);
  });
  expect(okAfterLsFull).toBe(true);
  await page.evaluate(() => {
    // @ts-ignore
    Storage.prototype.setItem = window.__origSet;
  });
  await page.reload();
  await waitReady(page);
  const afterRepair = await page.evaluate(() => ({
    idbHasIt: S.seances.some(s => s.id === 'idb-durable'),
    lsRepaired: JSON.parse(localStorage.getItem(JOURNAL_LS) || '[]').some(s => s.id === 'idb-durable'),
    snaps: loadSnaps().length,
  }));
  expect(afterRepair.idbHasIt).toBe(true);
  expect(afterRepair.lsRepaired).toBe(true);
  expect(afterRepair.snaps).toBeGreaterThanOrEqual(1);

  // 3. Échec d'ouverture IndexedDB -> mode lecture seule sûr explicite, refus d'écriture sans corruption du miroir localStorage
  await page.addInitScript(() => {
    const origOpen = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (name, ver) {
      if (name === 'la-vestale-state') throw new DOMException('IDB bloqué', 'UnknownError');
      return origOpen.call(this, name, ver);
    };
  });
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#safe-mode-bar')).toBeVisible();
  const safeRes = await page.evaluate(async () => {
    const ok = await saveLocal();
    return { ok, stillReadable: S.seances.some(s => s.id === 'idb-durable') };
  });
  expect(safeRes).toEqual({ ok: false, stillReadable: true });
});

test('LA-4. A4 — Concurrence réelle multi-onglets (cours, planning, écoutes, préférences, Journal) même sans navigator.locks', async ({ browser }) => {
  const ctx = await browser.newContext();
  const pageA = await ctx.newPage();
  const pageB = await ctx.newPage();
  try {
    await pageA.goto('./');
    await pageB.goto('./');
    await waitReady(pageA);
    await waitReady(pageB);

    // Désactiver navigator.locks dans les 2 onglets pour démontrer la sérialisation native IndexedDB
    await pageA.evaluate(() => { Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }); });
    await pageB.evaluate(() => { Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true }); });

    // Écritures réellement parallèles (Promise.all) sur les 2 onglets : cours + planning + écoutes + préférences + Journal
    const [resA, resB] = await Promise.all([
      pageA.evaluate(async () => {
        const out = [];
        for (let i = 0; i < 6; i++) {
          const r = await stateCommit(disk => {
            disk.prof.cours.push({ id: 'ca-' + i, date: '2026-05-' + String(10 + i).padStart(2, '0'), next: '', notes: 'Cours A' + i, u: 2000 + i });
            disk.dp.week[1] = 'cours'; disk.dp.weekU[1] = 3000 + i;
            disk.dp.blocks.piece = 'Morceau onglet A'; disk.dp.blocksU.piece = 3000 + i;
            return disk;
          });
          out.push(r.ok);
        }
        return out;
      }),
      pageB.evaluate(async () => {
        const out = [];
        for (let i = 0; i < 6; i++) {
          const r = await stateCommit(disk => {
            disk.dp.listen.push({ id: 'lb-' + i, t: 'Écoute B' + i, u: 4000 + i });
            disk.dp.week[5] = 'sans'; disk.dp.weekU[5] = 4000 + i;
            disk.dp.nop = 'ecoute'; disk.dp.nopU = 4000 + i;
            disk.seances.push({ id: 'sb-' + i, ts: 1778700000000 + i, date: '2026-05-12', piece: 'libre', min: 10, pass: '', bpm: null, feel: 4, note: 'Onglet B' + i });
            return disk;
          });
          out.push(r.ok);
        }
        return out;
      }),
    ]);
    expect(resA.every(Boolean)).toBe(true);
    expect(resB.every(Boolean)).toBe(true);

    // Rechargement complet : zéro écrasement, toutes les écritures des 2 onglets sont persistées
    await pageA.reload();
    await waitReady(pageA);
    const merged = await pageA.evaluate(() => ({
      coursA: S.prof.cours.filter(c => c.id.startsWith('ca-')).length,
      listenB: S.dp.listen.filter(x => x.id.startsWith('lb-')).length,
      seancesB: S.seances.filter(s => s.id.startsWith('sb-')).length,
      mon: S.dp.week[1],
      fri: S.dp.week[5],
      piece: S.dp.blocks.piece,
      nop: S.dp.nop,
    }));
    expect(merged).toEqual({
      coursA: 6, listenB: 6, seancesB: 6,
      mon: 'cours', fri: 'sans', piece: 'Morceau onglet A', nop: 'ecoute',
    });
  } finally {
    await ctx.close();
  }
});

test('LA-5. A5 — restoreSnap() UI réel + reload (copie v80 neutre vs v79), fusion granulaire indépendante et tombstones', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 4, 13, 10, 0, 0) });
  await page.goto('./');
  await waitReady(page);

  // 1. État initial avec 1 séance et dp NEUTRE -> copie v80 -> personnalisation -> restauration par l'interface #snap-restore + reload
  await page.evaluate(async () => {
    await updateJournal(() => [{ id: 's-neutre', ts: 1700000000000, date: '2026-05-10', piece: 'libre', min: 15, pass: '', bpm: null, feel: 3, note: 'neutre' }]);
    await snapshot('suppression');
  });
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="1"] button[data-wtype="cours"]').click();
  await page.locator('#week-done').click();
  expect(await page.evaluate(() => S.dp.week[1])).toBe('cours');

  await page.goto('./#journal');
  await page.locator('#snap-sel').selectOption('0');
  await page.locator('#snap-restore').click();
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Copie restaurée' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => S.dp.week[1])).toBe('piano');

  // 2. Fusion indépendante : ajouter une écoute sur B ne doit JAMAIS écraser le planning modifié sur A
  await page.goto('./#seance');
  await waitReady(page);
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="2"] button[data-wtype="cours"]').click();
  await page.locator('#week-done').click();
  const deviceBOnlyListen = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T12:00:00Z',
    data: {
      seances: [],
      dp: {
        week: ['piano','piano','piano','piano','piano','piano','piano'],
        weekU: [0,0,0,0,0,0,0],
        blocks: { warmup:'Accords et enchaînements', piece:'Morceau en cours', sight:'Deux nouvelles mesures', fun:'Morceau au choix' },
        blocksU: { warmup:0, piece:0, sight:0, fun:0 },
        nop: 'solfege', nopU: 0,
        listen: [{ id: 'l-only-b', t: 'Écoute appareil B', u: new Date(2026, 4, 13, 10, 0, 10).getTime() }],
        listenDel: {},
      },
    },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'b-listen.json', mimeType: 'application/json', buffer: deviceBOnlyListen });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  expect(await page.evaluate(() => ({ tue: S.dp.week[2], listenIds: S.dp.listen.map(x => x.id) }))).toEqual({
    tue: 'cours', listenIds: ['l-only-b'],
  });

  // 3. Tombstones : suppression explicite d'une écoute -> réimport d'une sauvegarde plus ancienne ne la ressuscite PAS !
  await page.evaluate(async () => {
    await stateCommit(disk => {
      disk.dp.week[3] = 'sans'; disk.dp.weekU[3] = Date.now();
      disk.dp.nop = 'ecoute'; disk.dp.nopU = Date.now();
      return disk;
    });
    renderAll();
  });
  await page.clock.fastForward(60_000);
  await page.locator('#dp-listen-list button[data-listen-del="l-only-b"]').click();
  await expect.poll(() => page.evaluate(() => S.dp.listen.length)).toBe(0);
  // Réimporter l'ancienne sauvegarde contenant l-only-b (horodatage antérieur au tombstone) -> reste supprimé !
  await page.locator('#bk-file').setInputFiles({ name: 'old-b.json', mimeType: 'application/json', buffer: deviceBOnlyListen });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => S.dp.listen.length)).toBe(0);

  // 4. Champ explicitement vidé (questions.note) -> une ancienne sauvegarde ne ressuscite PAS le texte effacé
  await page.evaluate(async () => {
    S.dp.week[3] = 'cours'; S.dp.weekU[3] = Date.now();
    await saveLocal(); renderAll();
  });
  await page.locator('#dp-q-text').fill('Question initiale');
  await page.locator('#dp-q-save').click();
  const oldQTs = await page.evaluate(() => S.questions.noteU);
  await page.clock.fastForward(10_000);
  await page.locator('#dp-q-text').fill('');
  await page.locator('#dp-q-save').click();
  const oldQBackup = Buffer.from(JSON.stringify({
    app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
    data: { seances: [], questions: { done: {}, items: [], note: 'Question initiale', noteU: oldQTs } },
  }));
  await page.locator('#bk-file').setInputFiles({ name: 'old-q.json', mimeType: 'application/json', buffer: oldQBackup });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => S.questions.note || '')).toBe('');
});

test('LA-6. A6 — Migration v79->v80, miroir partiel vs modification v79 réelle, détection onglet v79, périmètre JSON et démarrage < 3 s', async ({ page }) => {
  // 1. Migration non destructive v79 -> v80 (données v79 préservées + mesure démarrage < 3 s)
  await page.goto('./');
  await waitReady(page);
  await page.evaluate(() => {
    localStorage.setItem(LS, JSON.stringify({
      seances: [{ id: 's-v79-init', ts: 1700000000000, date: '2026-05-09', piece: 'hymne', min: 20, pass: '', bpm: 72, feel: 4, note: 'Séance v79 initiale' }],
      rep: { hymne: { stage: 2, bpm: 72 } },
      stats: { lecture: {}, oreille: {} },
      questions: { done: {}, items: [{ id: 'qv79', t: 'Question v79', done: false }] },
      mine: [], coach: {}, solf: { les: {}, best: {}, hist: [], w: {}, lv: {} },
      prof: { cours: [{ id: 'pv79', date: '2026-05-08', next: '', notes: 'Cours v79', u: 1700000000000 }], obj: [] },
      ak: {}, meta: {},
    }));
  });
  const t0 = Date.now();
  await page.reload();
  await waitReady(page);
  await expect(page.locator('#dp-start')).toBeVisible();
  const elapsedMs = Date.now() - t0;
  const bootMs = await page.evaluate(() => window.__V80_BOOT_MS);
  expect(elapsedMs).toBeLessThan(3000);
  expect(bootMs).toBeLessThan(1500);
  expect(await page.evaluate(() => [S.seances.some(s => s.id === 's-v79-init'), S.prof.cours.some(c => c.id === 'pv79')])).toEqual([true, true]);

  // 2. Personnaliser v80 (planning + écoute + questions.note)
  await page.locator('#dp-week-btn').click();
  await page.locator('#week-rows .week-row[data-wdow="3"] button[data-wtype="cours"]').click();
  await page.locator('#week-done').click();
  await page.evaluate(async () => {
    await stateCommit(disk => {
      disk.dp.listen.push({ id: 'lv80-1', t: 'Écoute v80', u: Date.now() });
      disk.questions.note = 'Note v80 avant retour v79';
      disk.questions.noteU = Date.now();
      return disk;
    });
  });

  // 3. Simuler un miroir partiellement écrit (LS écrit, JOURNAL_LS échoue) -> rechargement répare sans perdre la séance v80
  await page.evaluate(() => {
    const P = Storage.prototype;
    // @ts-ignore
    window.__origSet2 = P.setItem;
    P.setItem = function (k, v) {
      if (k === JOURNAL_LS) throw new DOMException('interrompu', 'QuotaExceededError');
      // @ts-ignore
      return window.__origSet2.call(this, k, v);
    };
  });
  await page.evaluate(async () => {
    await updateJournal(entries => [{ id: 's-v80-partial-mirror', ts: 1700000500000, date: '2026-05-11', piece: 'libre', min: 15, pass: '', bpm: null, feel: 4, note: 'Miroir partiel' }, ...entries]);
  });
  await page.evaluate(() => {
    // @ts-ignore
    Storage.prototype.setItem = window.__origSet2;
  });
  await page.reload();
  await waitReady(page);
  expect(await page.evaluate(() => [
    S.seances.some(s => s.id === 's-v80-partial-mirror'),
    JSON.parse(localStorage.getItem(JOURNAL_LS) || '[]').some(s => s.id === 's-v80-partial-mirror'),
  ])).toEqual([true, true]);

  // 4. Simulation exacte d'une écriture v79 (v79 cleanData supprime dp & questions.note dans LS et ajoute une séance + un cours dans LS/JOURNAL_LS sans toucher IDB)
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem(LS) || '{}');
    delete raw.dp;
    if (raw.questions) { delete raw.questions.note; delete raw.questions.noteU; }
    raw.seances.unshift({ id: 's-written-by-v79', ts: 1700000900000, date: '2026-05-12', piece: 'hymne', min: 30, pass: '', bpm: 74, feel: 5, note: 'Ajoutée en v79' });
    raw.prof.cours.unshift({ id: 'c-written-by-v79', date: '2026-05-12', next: '', notes: 'Cours ajouté en v79', u: 1700000900000 });
    localStorage.setItem(LS, JSON.stringify(raw));
    localStorage.setItem(JOURNAL_LS, JSON.stringify(raw.seances));
  });
  await page.reload();
  await waitReady(page);
  const afterRoundTrip = await page.evaluate(() => ({
    v79Seance: S.seances.some(s => s.id === 's-written-by-v79'),
    v79Cours: S.prof.cours.some(c => c.id === 'c-written-by-v79'),
    v80Seance: S.seances.some(s => s.id === 's-v80-partial-mirror'),
    v80Week: S.dp.week[3],
    v80Listen: S.dp.listen.some(x => x.id === 'lv80-1'),
    v80QNote: S.questions.note,
  }));
  expect(afterRoundTrip).toEqual({
    v79Seance: true, v79Cours: true, v80Seance: true,
    v80Week: 'cours', v80Listen: true, v80QNote: 'Note v80 avant retour v79',
  });

  // 5. Détection d'un onglet v79 concurrent modifiant localStorage -> avertissement explicite
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem(LS) || '{}');
    raw.meta = Object.assign({}, raw.meta, { a4: 442 });
    const nextRaw = JSON.stringify(raw);
    localStorage.setItem(LS, nextRaw);
    window.dispatchEvent(new StorageEvent('storage', { key: LS, newValue: nextRaw }));
  });
  await expect(page.locator('.toast', { hasText: 'ancienne version' }).last()).toBeVisible();

  // 6. Périmètre des sauvegardes & avertissement JSON non chiffré visibles dans l'UI
  await page.goto('./#journal');
  await expect(page.locator('#bk-scope')).toContainText('non chiffré');
  await expect(page.locator('#bk-scope')).toContainText('enregistrements audio');
});

test('LA-7. Initialisation au démarrage (S1) : aucun état obsolète présenté comme définitif et copie auto persistée après rechargement', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-11-10T09:00:00') });
  await page.goto('./#journal');
  await waitReady(page);

  // Écrire une séance autoritaire dans IndexedDB, puis désynchroniser volontairement le miroir localStorage (état obsolète)
  await page.evaluate(async () => {
    await updateJournal(() => [
      { id: 'idb-auth-1', ts: Date.parse('2026-11-09T18:00:00'), date: '2026-11-09', piece: 'hymne', min: 20, pass: '', bpm: null, feel: 4, note: 'Séance autoritaire IDB 1' },
      { id: 'idb-auth-2', ts: Date.parse('2026-11-10T08:00:00'), date: '2026-11-10', piece: 'hymne', min: 15, pass: '', bpm: null, feel: 4, note: 'Séance autoritaire IDB 2' },
    ]);
  });
  // Simuler un miroir localStorage obsolète (ex. quota atteint lors du commit précédent) en passant mirrorPending=true dans IDB
  await page.evaluate(async () => {
    const stale = JSON.parse(localStorage.getItem('vestale-studio-v1') || '{}');
    stale.seances = [{ id: 'stale-only', ts: Date.parse('2026-11-08T10:00:00'), date: '2026-11-08', piece: 'libre', min: 10, pass: '', bpm: null, feel: 3, note: 'Miroir obsolète' }];
    localStorage.setItem('vestale-studio-v1', JSON.stringify(stale));
    localStorage.setItem('vestale-journal-v1', JSON.stringify(stale.seances));
    const db = await openStateDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(['meta'], 'readwrite');
      const st = tx.objectStore('meta');
      const g = st.get('sync');
      g.onsuccess = () => {
        const cur = g.result || {};
        cur.mirrorPending = true;
        cur.prevMirroredV79Hash = readLsV79().v79Hash;
        st.put(cur, 'sync');
      };
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  });

  // Retarder l'ouverture IndexedDB de 250 ms au rechargement pour observer la phase d'initialisation réelle
  await page.addInitScript(() => {
    const origOpen = IDBFactory.prototype.open;
    let delayedOnce = false;
    IDBFactory.prototype.open = function (name, ver) {
      const realReq = origOpen.call(this, name, ver);
      if (name !== 'la-vestale-state' || delayedOnce) return realReq;
      delayedOnce = true;
      const fake = { result: null, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      realReq.onupgradeneeded = ev => { fake.result = realReq.result; if (fake.onupgradeneeded) fake.onupgradeneeded(ev); };
      realReq.onblocked = ev => { if (fake.onblocked) fake.onblocked(ev); };
      realReq.onerror = ev => { fake.error = realReq.error; if (fake.onerror) fake.onerror(ev); };
      realReq.onsuccess = ev => {
        fake.result = realReq.result;
        window.__RELEASE_INIT_IDB = () => { if (fake.onsuccess) fake.onsuccess(ev); };
      };
      return fake;
    };
  });

  await page.clock.setSystemTime(new Date('2026-11-11T09:00:00'));
  await page.reload();

  // Pendant l'initialisation : l'UI signale explicitement la vérification et n'expose pas l'état obsolète comme définitif
  const duringInit = await page.evaluate(() => ({
    stateInit: document.documentElement.dataset.stateInit,
    ariaBusy: document.querySelector('main')?.getAttribute('aria-busy'),
    saveState: document.querySelector('#save-state')?.dataset.saveState,
    saveText: document.querySelector('#save-state')?.textContent,
  }));
  expect(duringInit).toEqual({
    stateInit: 'loading',
    ariaBusy: 'true',
    saveState: 'loading',
    saveText: 'Vérification…',
  });

  // Libérer l'ouverture IndexedDB : l'état autoritaire remplace le miroir obsolète et la copie auto quotidienne est persistée
  await page.evaluate(() => window.__RELEASE_INIT_IDB && window.__RELEASE_INIT_IDB());
  await waitReady(page);
  await expect(page.locator('html')).toHaveAttribute('data-state-init', 'ready');
  await expect(page.locator('main')).not.toHaveAttribute('aria-busy', 'true');
  await expect(page.locator('#entries')).toContainText('Séance autoritaire IDB 1');
  await expect(page.locator('#entries')).toContainText('Séance autoritaire IDB 2');
  await expect(page.locator('#entries')).not.toContainText('Miroir obsolète');

  // Rechargement le lendemain pour créer la copie auto quotidienne, puis nouveau rechargement pour prouver sa persistance
  await page.reload();
  await page.evaluate(() => window.__RELEASE_INIT_IDB && window.__RELEASE_INIT_IDB());
  await waitReady(page);
  const snapsDay2 = await page.evaluate(() => ({
    idb: loadSnaps().map(s => [s.why, s.n]),
    ls: JSON.parse(localStorage.getItem('vestale-copies-v1') || '[]').map(s => [s.why, s.n]),
  }));
  expect(snapsDay2.idb[0]).toEqual(['auto', 2]);
  expect(snapsDay2.ls[0]).toEqual(['auto', 2]);
});

test('LA-8. P1 & Coalescence — signal UI réel, 4 puis 20 saisies rapides, suppressions successives, concurrence multi-onglets et erreurs injectées', async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const pageB = await ctx.newPage();
  try {
    // 1. Signal fonctionnel réel (#save-state) sur 4 saisies rapides + rechargement complet
    await page.goto('./#morceaux');
    await waitReady(page);
    await page.locator('#my-title').fill('Quatre rapides');
    await page.locator('#my-acc').selectOption('sourire');
    await page.locator('#my-new').click();
    await expect(page.locator('#my-ed')).toBeVisible();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');

    const revBefore4 = Number(await page.locator('#save-state').getAttribute('data-save-rev'));
    for (const n of ['Mi4', 'Sol4', 'Si4', 'Sol4']) {
      await page.locator(`#kb-my .key[aria-label="${n}"]`).click();
    }
    // Attente via le véritable signal applicatif de confirmation de commit (et non STATE_QUEUE)
    await expect.poll(async () => ({
      st: await page.locator('#save-state').getAttribute('data-save-state'),
      rev: Number(await page.locator('#save-state').getAttribute('data-save-rev')),
    })).toMatchObject({ st: 'saved' });
    await expect.poll(async () => Number(await page.locator('#save-state').getAttribute('data-save-rev'))).toBeGreaterThan(revBefore4);

    await page.reload();
    await waitReady(page);
    const after4 = await page.evaluate(() => S.mine.find(x => x.t === 'Quatre rapides')?.bars[0].map(e => [e[0], e[1]]));
    expect(after4).toEqual([[64, 1], [67, 1], [71, 1], [67, 1]]);

    // 2. Série de 20 saisies rapides : ordre exact conservé, coalescence active et persistance après rechargement complet
    await page.locator('#my-title').fill('Vingt rapides');
    await page.locator('#my-new').click();
    await expect(page.locator('#my-ed')).toBeVisible();
    await expect(page.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');

    const notes20 = [
      ['Do4', 60], ['Ré4', 62], ['Mi4', 64], ['Fa4', 65],
      ['Sol4', 67], ['La4', 69], ['Si4', 71], ['Do5', 72],
      ['Si4', 71], ['La4', 69], ['Sol4', 67], ['Fa4', 65],
      ['Mi4', 64], ['Ré4', 62], ['Do4', 60], ['Mi4', 64],
      ['Sol4', 67], ['Do5', 72], ['Sol4', 67], ['Do4', 60],
    ];
    const txBefore20 = await page.evaluate(() => window.__V80_TX_COUNT || 0);
    const revBefore20 = Number(await page.locator('#save-state').getAttribute('data-save-rev'));
    // Déclencher les 20 saisies rapidement sans attendre chaque commit intermédiaire
    await page.evaluate(labels => {
      for (const l of labels) {
        const btn = document.querySelector(`#kb-my .key[aria-label="${l}"]`);
        if (btn) btn.click();
      }
    }, notes20.map(x => x[0]));
    await expect.poll(async () => ({
      st: await page.locator('#save-state').getAttribute('data-save-state'),
      rev: Number(await page.locator('#save-state').getAttribute('data-save-rev')),
    })).toMatchObject({ st: 'saved' });
    await expect.poll(async () => Number(await page.locator('#save-state').getAttribute('data-save-rev'))).toBeGreaterThan(revBefore20);
    const txDelta20 = await page.evaluate(b => (window.__V80_TX_COUNT || 0) - b, txBefore20);
    expect(txDelta20).toBeLessThan(20); // preuve de coalescence effective (typiquement 2 transactions au lieu de 20)

    await page.reload();
    await waitReady(page);
    const flat20 = await page.evaluate(() => {
      const p = S.mine.find(x => x.t === 'Vingt rapides');
      return p ? p.bars.flat().map(e => e[0]) : [];
    });
    expect(flat20).toEqual(notes20.map(x => x[1]));

    // 3. Suppressions successives + ajout suivi immédiatement d'une suppression pendant un commit en vol (zéro résurrection)
    await page.evaluate(async () => {
      S.questions.items = [
        { id: 'q-del-1', t: 'Q1', done: false },
        { id: 'q-del-2', t: 'Q2', done: false },
        { id: 'q-del-3', t: 'Q3', done: false },
        { id: 'q-keep', t: 'Keep', done: false },
      ];
      await saveLocal();
      // Rafale : suppression de q-del-1, q-del-2, q-del-3, puis ajout + suppression immédiate de q-flash
      S.questions.items = S.questions.items.filter(x => x.id !== 'q-del-1'); const p1 = saveLocal();
      S.questions.items = S.questions.items.filter(x => x.id !== 'q-del-2'); const p2 = saveLocal();
      S.questions.items.push({ id: 'q-flash', t: 'Éphémère', done: false }); const p3 = saveLocal();
      S.questions.items = S.questions.items.filter(x => x.id !== 'q-del-3' && x.id !== 'q-flash'); const p4 = saveLocal();
      const all = await Promise.all([p1, p2, p3, p4]);
      if (!all.every(Boolean)) throw new Error('Échec inattendu sur rafale de suppressions');
    });
    await page.reload();
    await waitReady(page);
    expect(await page.evaluate(() => S.questions.items.map(x => x.id))).toEqual(['q-keep']);

    // 4. Coalescence concurrente avec écriture d'un autre onglet (Page B) : aucune perte mutuelle
    await pageB.goto('./#journal');
    await waitReady(pageB);
    await Promise.all([
      page.evaluate(async () => {
        const ps = [];
        for (let i = 0; i < 8; i++) {
          S.questions.items.push({ id: 'qa-' + i, t: 'Q onglet A ' + i, done: false });
          ps.push(saveLocal());
        }
        const ok = await Promise.all(ps);
        if (!ok.every(Boolean)) throw new Error('Échec rafale onglet A');
      }),
      pageB.evaluate(async () => {
        const ok = await stateCommit(disk => {
          disk.dp.week[4] = 'cours'; disk.dp.weekU[4] = Date.now();
          disk.seances.push({ id: 'sb-coal', ts: 1778700001000, date: '2026-05-14', piece: 'libre', min: 20, pass: '', bpm: null, feel: 4, note: 'Onglet B concurrent' });
          return disk;
        });
        if (!ok.ok) throw new Error('Échec écriture onglet B');
      }),
    ]);
    await page.reload();
    await waitReady(page);
    const concurrentRes = await page.evaluate(() => ({
      qaCount: S.questions.items.filter(x => x.id.startsWith('qa-')).length,
      thu: S.dp.week[4],
      hasSb: S.seances.some(s => s.id === 'sb-coal'),
    }));
    expect(concurrentRes).toEqual({ qaCount: 8, thu: 'cours', hasSb: true });

    // 5. Erreur injectée dans un lot coalescé : propagation exacte à TOUS les appelants + état d'erreur + dernier état valide conservé
    const errResults = await page.evaluate(async () => {
      const P = IDBObjectStore.prototype;
      const origPut = P.put;
      let calls = 0;
      P.put = function (...args) {
        if (this.name === 'state') { calls++; throw new DOMException('plein', 'QuotaExceededError'); }
        return origPut.apply(this, args);
      };
      try {
        // Premier commit déclenche l'exécution, les 3 suivants se coalescent pendant le premier
        S.meta = Object.assign({}, S.meta, { a4: 441 }); const p1 = stateCommit(null, { silent: true });
        S.meta = Object.assign({}, S.meta, { a4: 442 }); const p2 = stateCommit(null, { silent: true });
        S.meta = Object.assign({}, S.meta, { a4: 443 }); const p3 = stateCommit(null, { silent: true });
        S.meta = Object.assign({}, S.meta, { a4: 444 }); const p4 = stateCommit(null, { silent: true });
        const rs = await Promise.all([p1, p2, p3, p4]);
        return {
          allFailed: rs.every(r => !r.ok && r.code === 'QuotaExceededError'),
          saveState: document.querySelector('#save-state')?.dataset.saveState,
          a4RolledBack: S.meta.a4 ?? null,
          calls,
        };
      } finally {
        P.put = origPut;
      }
    });
    expect(errResults.allFailed).toBe(true);
    expect(errResults.saveState).toBe('error');
    expect(errResults.a4RolledBack).toBeNull();
    await page.reload();
    await waitReady(page);
    expect(await page.evaluate(() => S.meta.a4 ?? null)).toBeNull();
  } finally {
    await ctx.close();
  }
});

test('LA-9. S9 & Cycle d’état de sauvegarde — Test A (confirmation réelle avant reload) et Test B (interruption brutale, échec explicite et reload rapide)', async ({ browser }) => {
  const ctx = await browser.newContext();
  try {
    // --- TEST A : Modification -> confirmation réelle du commit (tx.oncomplete) -> rechargement -> valeur persistée ---
    const pageA = await ctx.newPage();
    await pageA.goto('./#journal');
    await waitReady(pageA);
    await pageA.evaluate(async () => {
      await updateJournal(() => [{ id: 's-s9-base', ts: 1700000000000, date: '2026-05-10', piece: 'hymne', min: 20, pass: '', bpm: null, feel: 4, note: 'Séance valide de référence' }]);
    });
    await expect(pageA.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');

    // Retenir brièvement la transaction avant tx.oncomplete pour prouver que « Enregistré » n'apparaît JAMAIS avant confirmation réelle
    await pageA.evaluate(() => {
      const origTx = IDBDatabase.prototype.transaction;
      // @ts-ignore
      window.__origDbTx = origTx;
      IDBDatabase.prototype.transaction = function (stores, mode, opts) {
        const tx = origTx.call(this, stores, mode, opts);
        if (mode === 'readwrite' && Array.isArray(stores) && stores.includes('state') && window.__HOLD_NEXT_TX) {
          window.__HOLD_NEXT_TX = false;
          const origCompleteDesc = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, 'oncomplete');
          let savedCb = null, finished = false;
          Object.defineProperty(tx, 'oncomplete', {
            configurable: true,
            get() { return savedCb; },
            set(fn) {
              savedCb = fn;
              origCompleteDesc.set.call(tx, ev => {
                finished = true;
                // @ts-ignore
                window.__FINISH_HELD_TX = () => { if (savedCb) savedCb.call(tx, ev); };
              });
            },
          });
          // @ts-ignore
          window.__IS_TX_COMMITTED_WAITING_CB = () => finished;
        }
        return tx;
      };
      // @ts-ignore
      window.__HOLD_NEXT_TX = true;
    });

    await pageA.locator('#bk-mode button[data-b="jamais"]').click();
    await expect(pageA.locator('#save-state')).toHaveAttribute('data-save-state', 'saving');
    await expect(pageA.locator('#save-state')).toHaveText('Enregistrement…');
    // Avant confirmation : le miroir localStorage n'a PAS été écrit par anticipation
    expect(await pageA.evaluate(() => JSON.parse(localStorage.getItem('vestale-studio-v1') || '{}').meta?.bk ?? null)).toBeNull();

    // Relâcher le callback oncomplete : passage à « Enregistré » puis persistance confirmée après reload
    await expect.poll(() => pageA.evaluate(() => !!window.__FINISH_HELD_TX)).toBe(true);
    await pageA.evaluate(() => {
      // @ts-ignore
      IDBDatabase.prototype.transaction = window.__origDbTx;
      // @ts-ignore
      window.__FINISH_HELD_TX();
    });
    await expect(pageA.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');
    await expect(pageA.locator('#save-state')).toHaveText('Enregistré');

    await pageA.reload();
    await waitReady(pageA);
    await expect(pageA.locator('#bk-mode button.on')).toHaveText('Jamais');
    expect(await pageA.evaluate(() => S.meta.bk)).toBe('jamais');

    // --- TEST B1 : Interruption brutale AVANT confirmation (fermeture d'onglet / crash, sans sessionStorage) -> dernier état valide intact ---
    await pageA.evaluate(() => {
      // Maintenir une vraie transaction IndexedDB ouverte en vol avant tx.oncomplete (sans auto-commit W3C)
      const origGet = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        if (this.name === 'state' && window.__STALL_TX) {
          const store = this;
          const fake = { onsuccess: null, onerror: null, result: undefined };
          const keep = () => {
            if (!window.__STALL_TX) return;
            try { const r = origGet.call(store, '__stall_keepalive__'); r.onsuccess = keep; } catch (e) {}
          };
          keep();
          return fake;
        }
        return origGet.apply(this, args);
      };
      // @ts-ignore
      window.__STALL_TX = true;
    });
    await pageA.locator('#bk-mode button[data-b="semaine"]').click();
    await expect(pageA.locator('#save-state')).toHaveAttribute('data-save-state', 'saving');
    await expect(pageA.locator('#save-state')).toHaveText('Enregistrement…');
    // Vérifier qu'aucune fausse confirmation « Enregistré » n'est affichée et que le miroir garde 'jamais'
    await pageA.waitForTimeout(100);
    expect(await pageA.locator('#save-state').getAttribute('data-save-state')).toBe('saving');
    expect(await pageA.evaluate(() => JSON.parse(localStorage.getItem('vestale-studio-v1') || '{}').meta?.bk)).toBe('jamais');

    // Fermeture brutale de l'onglet (sessionStorage détruit avec l'onglet), puis réouverture de l'application
    await pageA.close();
    const pageRestart = await ctx.newPage();
    const errors = [];
    pageRestart.on('pageerror', e => errors.push(String(e)));
    await pageRestart.goto('./#journal');
    await waitReady(pageRestart);
    await expect(pageRestart.locator('#bk-mode button.on')).toHaveText('Jamais');
    expect(await pageRestart.evaluate(() => ({
      bk: S.meta.bk,
      seances: S.seances.map(s => s.id),
    }))).toEqual({ bk: 'jamais', seances: ['s-s9-base'] });
    expect(errors).toEqual([]);

    // --- TEST B2 : Échec explicite d'écriture -> état « Non enregistré » + conservation UI et disque du dernier état valide ---
    await pageRestart.evaluate(() => {
      const P = IDBObjectStore.prototype;
      // @ts-ignore
      window.__origPutB2 = P.put;
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        // @ts-ignore
        return window.__origPutB2.apply(this, args);
      };
    });
    await pageRestart.locator('#bk-mode button[data-b="seance"]').click();
    await expect(pageRestart.locator('#save-state')).toHaveAttribute('data-save-state', 'error');
    await expect(pageRestart.locator('#save-state')).toHaveText('Non enregistré');
    await expect(pageRestart.locator('#bk-mode button.on')).toHaveText('Jamais'); // rollback UI vers dernier état valide
    await pageRestart.evaluate(() => {
      // @ts-ignore
      IDBObjectStore.prototype.put = window.__origPutB2;
    });
    await pageRestart.reload();
    await waitReady(pageRestart);
    await expect(pageRestart.locator('#bk-mode button.on')).toHaveText('Jamais');

    // --- TEST B3 : Rechargement immédiat du même onglet pendant un commit en vol -> zéro écriture anticipée du miroir + reprise transactionnelle IDB ---
    await pageRestart.evaluate(() => {
      const origGet = IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get = function (...args) {
        if (this.name === 'state' && window.__STALL_BEFORE_RELOAD) {
          const store = this;
          const fake = { onsuccess: null, onerror: null, result: undefined };
          const keep = () => {
            if (!window.__STALL_BEFORE_RELOAD) return;
            try { const r = origGet.call(store, '__stall_keepalive__'); r.onsuccess = keep; } catch (e) {}
          };
          keep();
          return fake;
        }
        return origGet.apply(this, args);
      };
      // @ts-ignore
      window.__STALL_BEFORE_RELOAD = true;
    });
    await pageRestart.locator('#bk-mode button[data-b="semaine"]').click();
    await expect(pageRestart.locator('#save-state')).toHaveAttribute('data-save-state', 'saving');
    // Zéro écriture anticipée dans le miroir localStorage avant tx.oncomplete
    expect(await pageRestart.evaluate(() => JSON.parse(localStorage.getItem('vestale-studio-v1') || '{}').meta?.bk)).toBe('jamais');
    await pageRestart.reload();
    await waitReady(pageRestart);
    await expect(pageRestart.locator('#bk-mode button.on')).toHaveText('Chaque semaine');
    await expect(pageRestart.locator('#save-state')).toHaveAttribute('data-save-state', 'saved');
    // Vérifier que sessionStorage a bien été vidé et que la valeur est durable dans IndexedDB après un 2e rechargement
    expect(await pageRestart.evaluate(() => sessionStorage.getItem('vestale-pending-commit-v1'))).toBeNull();
    await pageRestart.reload();
    await waitReady(pageRestart);
    await expect(pageRestart.locator('#bk-mode button.on')).toHaveText('Chaque semaine');
  } finally {
    await ctx.close();
  }
});

test('LA-10. Calibration E2 — état en cours, échec IDB / rejet sans fausse confirmation, et préservation en rafale', async ({ page }) => {
  await page.goto('./#programme');
  await waitReady(page);
  await page.locator('#ec-cal summary').click();

  // 1. Pendant une écriture IDB en vol : « Enregistrement du réglage… » (jamais de confirmation anticipée)
  await page.evaluate(() => {
    const origGet = IDBObjectStore.prototype.get;
    // @ts-ignore
    window.__origGetCal = origGet;
    // @ts-ignore
    window.__HOLD_CAL = true;
    // @ts-ignore
    window.__CAL_HELD = false;
    let release = false;
    // @ts-ignore
    window.__RELEASE_CAL = () => { release = true; };
    IDBObjectStore.prototype.get = function (...args) {
      if (this.name === 'state' && window.__HOLD_CAL) {
        window.__HOLD_CAL = false;
        const store = this;
        const realReq = origGet.apply(store, args);
        const fake = { onsuccess: null, onerror: null, result: undefined };
        let savedEv = null;
        const keep = () => {
          try {
            const r = origGet.call(store, '__cal_keepalive__');
            r.onsuccess = () => {
              if (release) { if (fake.onsuccess) fake.onsuccess(savedEv); }
              else keep();
            };
          } catch (e) {}
        };
        realReq.onsuccess = e => {
          fake.result = e.target.result;
          savedEv = e;
          // @ts-ignore
          window.__CAL_HELD = true;
          if (release) { if (fake.onsuccess) fake.onsuccess(e); }
          else keep();
        };
        return fake;
      }
      return origGet.apply(this, args);
    };
  });
  try {
    await page.locator('#ec-cal-hz').fill('438');
    await page.locator('#ec-cal-set').click();
    await page.waitForFunction(() => window.__CAL_HELD === true);
    await expect(page.locator('#ec-cal-msg')).toHaveText('Enregistrement du réglage…');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('vestale-studio-v1') || '{}').meta?.a4)).toBeUndefined();
  } finally {
    await page.evaluate(() => {
      // @ts-ignore
      if (window.__origGetCal) IDBObjectStore.prototype.get = window.__origGetCal;
      // @ts-ignore
      if (window.__RELEASE_CAL) window.__RELEASE_CAL();
    });
  }
  await expect(page.locator('#ec-cal-msg')).toContainText('Réglage actuel : La = 438 Hz');
  await page.reload();
  await waitReady(page);
  await page.locator('#ec-cal summary').click();
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 438 Hz');

  // 2. Échec IndexedDB (QuotaExceededError) pendant une calibration micro : échec signalé + dernier réglage persisté (438 Hz) affiché
  const hasWebAudio = await page.evaluate(() => typeof AudioContext !== 'undefined' || typeof webkitAudioContext !== 'undefined');
  await page.evaluate(withAudio => {
    if (withAudio) {
      const fakeMic = async () => {
        // @ts-ignore
        const d = ac().createMediaStreamDestination();
        // @ts-ignore
        window.__destCal = d;
        return d.stream;
      };
      if (window.MediaDevices && navigator.mediaDevices) MediaDevices.prototype.getUserMedia = fakeMic;
      else Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: fakeMic }, configurable: true });
    }
    const P = IDBObjectStore.prototype;
    // @ts-ignore
    window.__origPutCal = P.put;
    P.put = function (...args) {
      if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
      // @ts-ignore
      return window.__origPutCal.apply(this, args);
    };
  }, hasWebAudio);
  if (hasWebAudio) {
    await page.locator('#ec-cal-go').click();
  } else {
    // WebKit Windows ne compile pas WebAudio : activer directement le mode calibration pour exercer ecFeed -> ecStop('', true) -> ecSaveCal
    await page.evaluate(() => {
      // @ts-ignore
      EC.on = true; EC.mode = 'cal'; EC.cal = []; EC.stream = { getTracks: () => [] }; EC.src = { disconnect: () => {} };
      const el = document.querySelector('#ec-cal-msg');
      if (el) el.textContent = 'J’écoute… Joue le La4 et laisse-le sonner.';
    });
  }
  await expect(page.locator('#ec-cal-msg')).toContainText('J’écoute');
  const a4Low = 440 * Math.pow(2, -45 / 1200);
  await page.evaluate(f => {
    const sr = 48000, n = 4096;
    for (let k = 0; k < 12; k++) {
      const buf = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const t = i / sr;
        buf[i] = 0.25 * Math.sin(2 * Math.PI * f * t) + 0.1 * Math.sin(2 * Math.PI * 2 * f * t);
      }
      // @ts-ignore
      ecFeed(buf, sr);
    }
  }, a4Low);
  await expect(page.locator('#ec-cal-msg')).toContainText('Échec de l’enregistrement du réglage.');
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 438 Hz');
  await expect(page.locator('#ec-cal-msg')).not.toContainText('428');
  expect(await page.evaluate(() => ({ on: EC.on, a4: a4() }))).toEqual({ on: false, a4: 438 });
  await page.evaluate(() => {
    // @ts-ignore
    IDBObjectStore.prototype.put = window.__origPutCal;
  });
  await page.reload();
  await waitReady(page);
  await page.locator('#ec-cal summary').click();
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 438 Hz');

  // 3. Promesse rejetée sur saveLocal() : même signalement d'échec et conservation du dernier réglage persisté
  await page.evaluate(() => {
    // @ts-ignore
    window.__origSaveLocalCal = saveLocal;
    // @ts-ignore
    saveLocal = () => Promise.reject(new Error('IO_ERR'));
  });
  await page.locator('#ec-cal-hz').fill('435');
  await page.locator('#ec-cal-set').click();
  await expect(page.locator('#ec-cal-msg')).toContainText('Échec de l’enregistrement du réglage.');
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 438 Hz');
  expect(await page.evaluate(() => a4())).toBe(438);
  await page.evaluate(() => {
    // @ts-ignore
    saveLocal = window.__origSaveLocalCal;
  });

  // 4. Calibrations rapides successives : 1re (436 Hz) réussit, 2e (432 Hz) échoue -> dernier réglage valide (436 Hz) préservé
  await page.evaluate(() => {
    const P = IDBObjectStore.prototype;
    // @ts-ignore
    window.__origPutBurst = P.put;
    let statePuts = 0;
    P.put = function (...args) {
      if (this.name === 'state') {
        statePuts++;
        if (statePuts >= 2) throw new DOMException('plein', 'QuotaExceededError');
      }
      // @ts-ignore
      return window.__origPutBurst.apply(this, args);
    };
    // @ts-ignore
    ecSaveCal(436);
    // @ts-ignore
    ecSaveCal(432);
  });
  await expect(page.locator('#ec-cal-msg')).toContainText('Échec de l’enregistrement du réglage.');
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 436 Hz');
  expect(await page.evaluate(() => a4())).toBe(436);
  await page.evaluate(() => {
    // @ts-ignore
    IDBObjectStore.prototype.put = window.__origPutBurst;
  });
  await page.reload();
  await waitReady(page);
  await page.locator('#ec-cal summary').click();
  await expect(page.locator('#ec-cal-msg')).toContainText('La = 436 Hz');
});

test('LA-11. Remédiations contre-audit Sol Max (P1-1 à P1-7 & P2-1 à P2-3)', async ({ browser }) => {
  const ctx = await browser.newContext();
  const pageA = await ctx.newPage();
  const pageB = await ctx.newPage();
  try {
    // 1. P1-2 : Fusion granulaire stats.lecture et coach entre 2 onglets désynchronisés (aucune perte)
    await pageA.goto('./#lecture');
    await pageB.goto('./#lecture');
    await waitReady(pageA);
    await waitReady(pageB);
    await pageB.evaluate(() => { if (typeof STATE_BC !== 'undefined' && STATE_BC) STATE_BC.onmessage = null; syncFromIDB = async () => false; });
    await pageA.evaluate(async () => {
      S.stats.lecture['sol:30'] = { ok: 1, ko: 0 };
      S.coach.hymne = { b: { 0: [0, 1, 1, 0] }, c: {}, d: { 0: 1 } };
      await saveLocal();
    });
    await pageB.evaluate(async () => {
      S.stats.lecture['sol:32'] = { ok: 1, ko: 0 };
      S.coach.hymne = { b: { 1: [0, 2, 2, 0] }, c: {}, d: { 1: 1 } };
      await saveLocal();
    });
    await pageA.reload();
    await waitReady(pageA);
    const mergedTabs = await pageA.evaluate(() => ({
      lec: S.stats.lecture,
      bars: S.coach.hymne && Object.keys(S.coach.hymne.b).sort(),
      d: S.coach.hymne && S.coach.hymne.d,
    }));
    expect(mergedTabs.lec['sol:30']).toEqual({ ok: 1, ko: 0 });
    expect(mergedTabs.lec['sol:32']).toEqual({ ok: 1, ko: 0 });
    expect(mergedTabs.bars).toEqual(['0', '1']);
    expect(mergedTabs.d).toEqual({ 0: 1, 1: 1 });

    // 2. P1-7 : Calibration échouée (432 Hz) + écriture indépendante en file (#bk-mode) -> 432 Hz JAMAIS persisté
    await pageA.goto('./#programme');
    await waitReady(pageA);
    await pageA.locator('#ec-cal summary').click();
    await pageA.locator('#ec-cal-hz').fill('438');
    await pageA.locator('#ec-cal-set').click();
    await expect(pageA.locator('#ec-cal-msg')).toContainText('La = 438 Hz');
    await pageA.evaluate(async () => {
      const P = IDBObjectStore.prototype;
      // @ts-ignore
      window.__origPutP17 = P.put;
      let n = 0;
      P.put = function (...args) {
        if (this.name === 'state') {
          n++;
          if (n === 1) throw new DOMException('quota cal', 'QuotaExceededError');
        }
        // @ts-ignore
        return window.__origPutP17.apply(this, args);
      };
      // Lancer calibration 432 Hz (qui va échouer) puis immédiatement un changement indépendant S.meta.bk='semaine'
      // @ts-ignore
      const p1 = ecSaveCal(432);
      S.meta = Object.assign({}, S.meta, { bk: 'semaine' });
      const p2 = saveLocal();
      await Promise.all([p1, p2]);
      // @ts-ignore
      IDBObjectStore.prototype.put = window.__origPutP17;
    });
    await pageA.reload();
    await waitReady(pageA);
    expect(await pageA.evaluate(() => ({ a4: S.meta.a4, bk: S.meta.bk }))).toEqual({ a4: 438, bk: 'semaine' });

    // 3. P1-4 : Suppression d'une écoute à horodatage futur (clock skew) -> réimport ne la ressuscite jamais
    const futureTs = Date.now() + 7_200_000;
    await pageA.goto('./#seance');
    await waitReady(pageA);
    await pageA.evaluate(async u => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['sans', 'sans', 'sans', 'sans', 'sans', 'sans', 'sans'];
        disk.dp.weekU = [u, u, u, u, u, u, u];
        disk.dp.nop = 'ecoute';
        disk.dp.nopU = u;
        disk.dp.listen = [{ id: 'l-future', t: 'Horloge en avance', u }];
        return disk;
      });
      renderDp();
    }, futureTs);
    await pageA.locator('button[data-listen-del="l-future"]').click();
    await expect(pageA.locator('#dp-listen-list')).toHaveCount(0);
    // Réimporter le même item futur
    const reimp = Buffer.from(JSON.stringify({
      app: 'la-vestale', version: 1, exported: '2026-06-01T10:00:00Z',
      data: { seances: [], dp: { listen: [{ id: 'l-future', t: 'Horloge en avance', u: futureTs }] } },
    }));
    await pageA.goto('./#journal');
    await pageA.locator('#bk-file').setInputFiles({ name: 'reimp.json', mimeType: 'application/json', buffer: reimp });
    await pageA.locator('#dlg-ok').click();
    await expect(pageA.locator('.toast', { hasText: 'Import réussi' })).toBeVisible();
    expect(await pageA.evaluate(() => S.dp.listen.some(x => x.id === 'l-future'))).toBe(false);

    // 4. P1-5 & P2-1 : Conflits de textes longs (1500/1000 car.) sans troncature, cours même id divergent conservé, consigne orpheline rejetée
    const longA = 'A'.repeat(1400), longB = 'B'.repeat(1400);
    const draftA = 'D'.repeat(900), draftB = 'E'.repeat(900);
    await pageA.evaluate(async ({ la, da }) => {
      await stateCommit(disk => {
        disk.questions.note = la; disk.questions.noteU = 1000;
        disk.dp.drafts = { '2026-05-12': { text: da, u: 1000 } };
        disk.prof.cours = [{ id: 'c-same', date: '2026-05-11', next: '', notes: 'Version locale du cours', u: 1000 }];
        return disk;
      });
    }, { la: longA, da: draftA });
    const confFile = Buffer.from(JSON.stringify({
      app: 'la-vestale', version: 1, exported: '2026-06-02T10:00:00Z',
      data: {
        seances: [],
        questions: { done: {}, items: [], note: longB, noteU: 2000 },
        dp: { drafts: { '2026-05-12': { text: draftB, u: 2000 } } },
        prof: {
          cours: [{ id: 'c-same', date: '2026-05-11', next: '', notes: 'Version distante divergente', u: 2000 }],
          obj: [{ id: 'o-orph', c: 'cours-absent', t: 'Consigne orpheline' }],
        },
      },
    }));
    await pageA.locator('#bk-file').setInputFiles({ name: 'conf.json', mimeType: 'application/json', buffer: confFile });
    await pageA.locator('#dlg-ok').click();
    await expect.poll(() => pageA.evaluate(() => S.questions.note?.startsWith('B'))).toBe(true);
    const afterConf = await pageA.evaluate(() => ({
      qNote: S.questions.note,
      qNoteLen: S.questions.note.length,
      qConfs: S.questions.noteConflicts,
      draftLen: S.dp.drafts['2026-05-12']?.text.length,
      draftConfs: S.dp.draftConflicts?.['2026-05-12'],
      coursNote: S.prof.cours.find(c => c.id === 'c-same')?.notes,
      coursConfs: S.prof.cours.find(c => c.id === 'c-same')?.conflicts,
      hasOrphan: S.prof.obj.some(o => o.id === 'o-orph'),
    }));
    expect(afterConf.qNote).toBe(longB);
    expect(afterConf.qNoteLen).toBe(1400);
    expect(afterConf.qConfs).toEqual([longA]);
    expect(afterConf.draftLen).toBe(900);
    expect(afterConf.draftConfs).toEqual([draftA]);
    expect(afterConf.coursNote).toBe('Version distante divergente');
    expect(afterConf.coursConfs).toEqual(['Version locale du cours']);
    expect(afterConf.hasOrphan).toBe(false);

    // 5. P1-1A & P1-1B : Retour v79 au plafond Carnet (200 cours) ne détruit pas le miroir v79 + miroir partiel avec vraie écriture v79 sur LS réconcilie
    const ctx2 = await browser.newContext();
    const pV = await ctx2.newPage();
    try {
      await pV.goto('./#journal');
      await waitReady(pV);
      await pV.evaluate(async () => {
        await stateCommit(disk => {
          disk.prof.cours = Array.from({ length: 200 }, (_, i) => ({ id: 'cv' + i, date: '2026-01-01', next: '', notes: 'c' + i, u: i + 1 }));
          return disk;
        });
        // Simuler une écriture v79 externe ajoutant un 201e cours dans localStorage
        const j = JSON.parse(localStorage.getItem(LS));
        j.prof.cours.push({ id: 'c-v79-201', date: '2026-01-02', next: '', notes: 'Cours ajouté en v79', u: 999999 });
        localStorage.setItem(LS, JSON.stringify(j));
      });
      await pV.reload();
      const initR = await pV.evaluate(() => window.__STATE_READY);
      expect(initR.ok).toBe(false);
      expect(initR.code).toBe('PROF_MAX_C');
      await expect(pV.locator('#safe-mode-bar')).toBeVisible();
      // Le miroir v79 dans localStorage est resté 100 % intact (le 201e cours n'a PAS été écrasé)
      expect(await pV.evaluate(() => JSON.parse(localStorage.getItem(LS)).prof.cours.some(c => c.id === 'c-v79-201'))).toBe(true);
    } finally {
      await ctx2.close();
    }

    // 6. P2-1 & P2-3 : Profil Solfège seul déclenche une copie auto ; export vierge n'impose pas 'fr' sur Lecture éclair
    const ctx3 = await browser.newContext();
    const pS = await ctx3.newPage();
    try {
      await pS.goto('./#solfege');
      await waitReady(pS);
      const virginSettings = await pS.evaluate(() => backupContent().settings);
      expect(virginSettings.noms).toBeUndefined();
      await pS.evaluate(async () => {
        S.solf.les = { sol: 10 };
        await saveLocal();
      });
      expect(await pS.evaluate(() => isStateEmpty(fullStateFromS(S)))).toBe(false);
    } finally {
      await ctx3.close();
    }
  } finally {
    await ctx.close();
  }
});

test('LA-12. Remédiation Sol Max Passe 2 — miroir intermédiaire, Solfège/Coach, clear post-quota, sid vide, u=9e12, conflits, activeRun quota et g.c invalide', async ({ browser }) => {
  // 1. P1-1B : Échecs miroir en chaîne (JOURNAL_LS puis LS) -> miroir intermédiaire ne régresse JAMAIS Alkan
  const ctx1 = await browser.newContext();
  const p1 = await ctx1.newPage();
  try {
    await p1.goto('./#alkan');
    await waitReady(p1);
    await p1.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      S.ak['op63'] = { s: 'travail', u: 1000 };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = function (k, v) {
        if (k === JOURNAL_LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      S.ak['op63'] = { s: 'ecoutee', u: 2000 };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = function (k, v) {
        if (k === LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      S.ak['op63'] = { s: 'objectif', u: 3000 };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = origSet;
    });
    await p1.reload();
    await waitReady(p1);
    const akRes = await p1.evaluate(() => ({
      mem: S.ak['op63']?.s,
      ls: JSON.parse(localStorage.getItem(LS) || '{}').ak?.['op63']?.s,
    }));
    expect(akRes).toEqual({ mem: 'objectif', ls: 'objectif' });

    // P1-3A : Effacement explicite localStorage.clear() APRÈS mirrorQuotaFailed -> aucune résurrection
    await p1.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function () { throw new DOMException('plein', 'QuotaExceededError'); };
      S.ak['op63'] = { s: 'travail', u: 4000 };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = origSet;
      localStorage.clear();
    });
    await p1.reload();
    const initClear = await p1.evaluate(() => window.__STATE_READY);
    expect(initClear.action).toBe('cleared_via_ls');
    expect(await p1.evaluate(() => Object.keys(S.ak).length)).toBe(0);
  } finally {
    await ctx1.close();
  }

  // 2. P1-2, P1-3B, P1-5A : Multi-onglets Solfège + Coach.c + onglet B inactif #fmt + dpSaveQNote 1400 car.
  const ctx2 = await browser.newContext();
  const pageA = await ctx2.newPage();
  const pageB = await ctx2.newPage();
  try {
    await pageA.goto('./#seance');
    await waitReady(pageA);
    await pageB.goto('./#seance');
    await waitReady(pageB);

    // P1-2 : Désynchroniser B (empêcher syncFromIDB pendant le save de A), finir sol dans A et fa dans B, incrémenter coach.c['60>61'] dans les deux
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      window.__origSync = syncFromIDB;
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    await pageA.evaluate(async () => {
      S.solf.les = Object.assign({}, S.solf.les, { sol: 9 });
      S.solf.hist = [...(S.solf.hist || []), [1700000001000, 'sol', 60, 9, 1]];
      S.coach.tabac = { b: { 0: [1, 0, 1, 0] }, c: { '60>61': 1 } };
      await saveLocal({ noCoalesce: true });
    });
    await pageB.evaluate(async () => {
      S.solf.les = Object.assign({}, S.solf.les, { fa: 8 });
      S.solf.hist = [...(S.solf.hist || []), [1700000002000, 'fa', 60, 8, 2]];
      S.coach.tabac = { b: { 0: [1, 0, 1, 0] }, c: { '60>61': 1 } };
      await saveLocal({ noCoalesce: true });
      // @ts-ignore
      syncFromIDB = window.__origSync;
    });
    await pageA.reload();
    await waitReady(pageA);
    const mergedP12 = await pageA.evaluate(() => ({
      les: S.solf.les,
      histTypes: S.solf.hist.map(h => h[1]).sort(),
      coachC: S.coach.tabac?.c?.['60>61'],
    }));
    expect(mergedP12.les.sol).toBe(9);
    expect(mergedP12.les.fa).toBe(8);
    expect(mergedP12.histTypes).toEqual(['fa', 'sol']);
    expect(mergedP12.coachC).toBe(2);

    // P1-3B : Ouvrir B au repos (#programme) avant que A ne démarre une séance, puis changer #fmt dans B -> A intact
    await pageB.goto('./#programme');
    await waitReady(pageB);
    await pageA.goto('./#programme');
    await waitReady(pageA);
    await pageA.locator('#t-start').click();
    const sidA = await pageA.evaluate(() => RUN.sid);
    expect(sidA).toBeTruthy();
    await pageB.evaluate(() => {
      const btn = [...document.querySelectorAll('#fmt button')].find(b => !b.classList.contains('on'));
      if (btn) btn.click();
    });
    await pageA.waitForTimeout(150);
    const afterFmtB = await pageA.evaluate(() => ({
      active: runActive(),
      on: RUN.on,
      sid: RUN.sid,
      lsSid: JSON.parse(localStorage.getItem(RUN_LS) || 'null')?.sid,
    }));
    expect(afterFmtB).toEqual({ active: true, on: true, sid: sidA, lsSid: sidA });
    await pageA.evaluate(() => runReset());

    // P1-5A : Deux textes de 1400 caractères dans « Mes questions » depuis 2 onglets désynchronisés -> aucune perte
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['cours', 'cours', 'cours', 'cours', 'cours', 'cours', 'cours'];
        disk.dp.weekU = [100, 100, 100, 100, 100, 100, 100];
        return disk;
      });
    });
    await pageA.goto('./#seance');
    await pageA.reload();
    await waitReady(pageA);
    await pageB.goto('./#seance');
    await pageB.reload();
    await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    const qA = 'A'.repeat(1400);
    const qB = 'B'.repeat(1400);
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, qA);
    await pageB.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, qB);
    await pageA.reload();
    await waitReady(pageA);
    const qAfter = await pageA.evaluate(() => ({ note: S.questions.note, conflicts: S.questions.noteConflicts || [] }));
    expect([qAfter.note, ...qAfter.conflicts].sort()).toEqual([qA, qB].sort());
  } finally {
    await ctx2.close();
  }

  // 3. P1-4 (u=9e12), P1-5B (11 conflits conservés + refus > 50), P1-6 (activeRun sous quota RUN_LS), P2-1 (g.c invalide)
  const ctx3 = await browser.newContext();
  const p3 = await ctx3.newPage();
  try {
    await p3.goto('./#seance');
    await waitReady(p3);

    // P2-1 : Consigne avec g.c non vide au format invalide rejetée
    const gcRejected = await p3.evaluate(() => {
      const cleaned = cleanProf({
        cours: [{ id: 'c1', date: '2026-05-10', next: '', notes: 'ok', u: 1 }],
        obj: [
          { id: 'o-bad', c: '<bad>', piece: 'tabac', t: 'Invalide', u: 1 },
          { id: 'o-free', c: '', piece: 'tabac', t: 'Libre', u: 1 },
        ],
      });
      return cleaned.obj.map(o => o.id);
    });
    expect(gcRejected).toEqual(['o-free']);

    // P1-4 : Écoute avec u = 9e12 -> suppression -> réimport -> ne réapparaît pas
    await p3.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['sans', 'sans', 'sans', 'sans', 'sans', 'sans', 'sans'];
        disk.dp.nop = 'ecoute';
        disk.dp.nopU = 1000;
        return disk;
      });
      renderDp();
    });
    const listenBuf = Buffer.from(JSON.stringify({
      app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
      data: {
        seances: [],
        dp: { week: ['sans','sans','sans','sans','sans','sans','sans'], nop: 'ecoute', nopU: 1000, listen: [{ id: 'l-max', t: 'Alkan Op. 39', u: 9000000000000 }] },
      },
    }));
    await p3.locator('#bk-file').setInputFiles({ name: 'listen9e12.json', mimeType: 'application/json', buffer: listenBuf });
    await p3.locator('#dlg-ok').click();
    await expect.poll(() => p3.evaluate(() => S.dp.listen.some(x => x.id === 'l-max'))).toBe(true);
    await p3.locator('button[data-listen-del="l-max"]').click();
    await expect.poll(() => p3.evaluate(() => S.dp.listen.length)).toBe(0);
    await p3.locator('#bk-file').setInputFiles({ name: 'listen9e12.json', mimeType: 'application/json', buffer: listenBuf });
    await p3.locator('#dlg-ok').click();
    await expect(p3.locator('.toast', { hasText: /Import|fusionné|rien/i }).last()).toBeVisible();
    const afterReimport = await p3.evaluate(() => ({ len: S.dp.listen.length, delTs: S.dp.listenDel['l-max'] }));
    expect(afterReimport).toEqual({ len: 0, delTs: 9000000000000 });

    // P1-5B : 11 conflits successifs de 1400 car. conservés sans éviction ; > 50 refusé proprement sans perte
    const confRes = await p3.evaluate(() => {
      let st = fullStateFromS(S);
      st.questions.note = 'V00-' + 'x'.repeat(1396);
      st.questions.noteU = 100;
      for (let i = 1; i <= 11; i++) {
        const inc = cleanData({ seances: [], questions: { done: {}, items: [], note: `V${String(i).padStart(2, '0')}-` + 'y'.repeat(1396), noteU: 100 + i } });
        const r = mergeIntoState(st, inc, ['questions']);
        if (!r.ok) return { ok: false, step: i, code: r.code };
        st = r.state;
      }
      const count11 = 1 + (st.questions.noteConflicts || []).length;
      const huge = cleanData({
        seances: [],
        questions: {
          done: {}, items: [],
          note: 'OVER-' + 'z'.repeat(1395), noteU: 99999,
          noteConflicts: Array.from({ length: 55 }, (_, i) => `C${i}-` + 'q'.repeat(1390)),
        },
      });
      const over = mergeIntoState(st, huge, ['questions']);
      return { ok: true, count11, overOk: over.ok, overCode: over.code };
    });
    expect(confRes).toEqual({ ok: true, count11: 12, overOk: false, overCode: 'CONFLICTS_MAX' });

    // P1-6 : Import activeRun avec quota RUN_LS -> reprise + tick périodique ne remet PAS à zéro + export l'inclut
    const todayIso = await p3.evaluate(() => dkey(new Date()));
    const sid40 = 's'.repeat(40);
    await p3.evaluate(() => {
      const origSet = Storage.prototype.setItem;
      // @ts-ignore
      window.__origSetRun = origSet;
      Storage.prototype.setItem = function (k, v) {
        if (k === RUN_LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
    });
    const runBuf = Buffer.from(JSON.stringify({
      app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
      data: {
        seances: [],
        activeRun: { v: 3, sid: sid40, startDate: todayIso, startedAt: Date.now() - 400000, day: todayIso, fmt: 'dp-piano', idx: 0, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() },
      },
    }));
    await p3.locator('#bk-file').setInputFiles({ name: 'run-quota.json', mimeType: 'application/json', buffer: runBuf });
    await p3.locator('#dlg-ok').click();
    await expect.poll(() => p3.evaluate(() => runActive() && RUN.sid === 's'.repeat(40))).toBe(true);
    const p16 = await p3.evaluate(() => {
      // Reprendre puis simuler un tick périodique runSave(true) alors que RUN_LS est absent (quota)
      dpPauseToggle();
      runSave(true);
      const exported = readActiveRunForBackup();
      // @ts-ignore
      Storage.prototype.setItem = window.__origSetRun;
      return {
        lsRaw: localStorage.getItem(RUN_LS),
        active: runActive(),
        sid: RUN.sid,
        acc: Math.floor(runElapsed()),
        expSid: exported && exported.sid,
        expAcc: exported && Math.floor(exported.acc),
      };
    });
    expect(p16.lsRaw).toBeNull();
    expect(p16.active).toBe(true);
    expect(p16.sid).toBe(sid40);
    expect(p16.acc).toBeGreaterThanOrEqual(330);
    expect(p16.expSid).toBe(sid40);
    expect(p16.expAcc).toBeGreaterThanOrEqual(330);
  } finally {
    await ctx3.close();
  }
});

test('LA-13. Remédiation Sol Max Passe 3 — 17 échecs LS, focusout questions, brouillon vs validation, plafond 50+beta, activeRun 450s vs 330s, décrément ow', async ({ browser }) => {
  // 1. P1-1B (17 écritures LS en échec) + P1-5 plafond (50 conflits dont beta + import beta avec 2 conflits) + P1-2 décrément concurrent ow
  const ctx1 = await browser.newContext();
  const p1 = await ctx1.newPage();
  try {
    await p1.goto('./#seance');
    await waitReady(p1);
    await p1.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      S.coach.tabac = { b: { 0: [0, 1, 1, 0] }, c: {} };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = function (k, v) {
        if (k === JOURNAL_LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      S.coach.tabac = { b: { 0: [0, 2, 2, 0] }, c: {} };
      await saveLocal({ noCoalesce: true });
      Storage.prototype.setItem = function (k, v) {
        if (k === LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      for (let n = 3; n <= 19; n++) {
        S.coach.tabac = { b: { 0: [0, n, n, 0] }, c: {} };
        await saveLocal({ noCoalesce: true });
      }
      Storage.prototype.setItem = origSet;
    });
    await p1.reload();
    const initP1 = await p1.evaluate(() => window.__STATE_READY);
    expect(initP1.action).toBe('mirror_repaired');
    const coachRes = await p1.evaluate(() => ({
      mem: S.coach.tabac?.b?.[0]?.[1],
      ls: JSON.parse(localStorage.getItem(LS) || '{}').coach?.tabac?.b?.[0]?.[1],
    }));
    expect(coachRes).toEqual({ mem: 19, ls: 19 });

    // P1-5 plafond : 50 conflits incluant 'beta' + import note='beta' avec 2 nouveaux conflits -> 51 restants -> REFUSÉ (CONFLICTS_MAX)
    const capRes = await p1.evaluate(() => {
      const conf50 = ['beta', ...Array.from({ length: 49 }, (_, i) => `c${i + 2}`)];
      const mn = mergeNotesNoTrunc('alpha', 100, conf50, 'beta', 200, ['new1', 'new2'], 1500);
      // Même test via importData : note longue pour éviter concaténation alpha+beta
      const longAlpha = 'A'.repeat(1400);
      const longBeta = 'B'.repeat(1400);
      const longConf50 = [longBeta, ...Array.from({ length: 49 }, (_, i) => `C${i + 2}-` + 'x'.repeat(1390))];
      const mnLong = mergeNotesNoTrunc(longAlpha, 100, longConf50, longBeta, 200, ['N1-' + 'y'.repeat(1390), 'N2-' + 'z'.repeat(1390)], 1500);
      return {
        shortOk: mn.ok, shortCode: mn.code,
        longOk: mnLong.ok, longCode: mnLong.code, longTotal: mnLong.total,
      };
    });
    expect(capRes.shortOk).toBe(false);
    expect(capRes.shortCode).toBe('CONFLICTS_MAX');
    expect(capRes.longOk).toBe(false);
    expect(capRes.longCode).toBe('CONFLICTS_MAX');
    expect(capRes.longTotal).toBe(52);

    // P1-2 : Deux bonnes réponses concurrentes sur le même point faible (base 2 -> 1 et 2 -> 1) -> poids ramené à 0 (clé supprimée)
    const owRes = await p1.evaluate(() => {
      const m = mergeStats3Way(
        { lecture: {}, oreille: {}, ow: { i7: 1 } },
        { lecture: {}, oreille: {}, ow: { i7: 2 } },
        { lecture: {}, oreille: {}, ow: { i7: 1 } },
      );
      return { hasOw: !!m.ow, i7: m.ow && m.ow.i7 };
    });
    expect(owRes).toEqual({ hasOw: false, i7: undefined });

    // P1-6 : Import 330s écrit dans RUN_LS + IDB -> quota RUN_LS -> avance 120s (450s dans IDB) -> reload + export conserve 450s
    const todayIso = await p1.evaluate(() => dkey(new Date()));
    const sidRun = 'run-p16-pass3-' + Date.now();
    const runBuf = Buffer.from(JSON.stringify({
      app: 'la-vestale', version: 1, schema: 80, exported: '2026-05-13T10:00:00Z',
      data: {
        seances: [],
        activeRun: { v: 3, sid: sidRun, startDate: todayIso, startedAt: Date.now() - 400000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 10000 },
      },
    }));
    await p1.locator('#bk-file').setInputFiles({ name: 'run330.json', mimeType: 'application/json', buffer: runBuf });
    await p1.locator('#dlg-ok').click();
    await expect.poll(() => p1.evaluate(s => runActive() && RUN.sid === s, sidRun)).toBe(true);
    await p1.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === RUN_LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      RUN.acc = 450;
      RUN.blockAcc = 150;
      runSave();
      await new Promise(r => setTimeout(r, 80));
      Storage.prototype.setItem = origSet;
    });
    await p1.reload();
    await waitReady(p1);
    const p16After = await p1.evaluate(() => {
      const exp = readActiveRunForBackup();
      return {
        acc: Math.floor(runElapsed()),
        lsAcc: Math.floor(JSON.parse(localStorage.getItem(RUN_LS) || '{}').acc || 0),
        expAcc: exp ? Math.floor(exp.acc) : 0,
      };
    });
    expect(p16After).toEqual({ acc: 450, lsAcc: 450, expAcc: 450 });
  } finally {
    await ctx1.close();
  }

  // 2. P1-5 Questions (auto-save avec focus puis focusout) + P1-5 Brouillon de cours A vs validation B
  const ctx2 = await browser.newContext();
  const pageA = await ctx2.newPage();
  const pageB = await ctx2.newPage();
  try {
    await pageA.goto('./#seance');
    await waitReady(pageA);
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['cours', 'cours', 'cours', 'cours', 'cours', 'cours', 'cours'];
        disk.dp.weekU = [200, 200, 200, 200, 200, 200, 200];
        return disk;
      });
    });
    await pageA.reload();
    await waitReady(pageA);
    await pageB.goto('./#seance');
    await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });

    // 2a. Questions : A enregistre 'alpha', B garde le focus sur 'beta', auto-save fusionne, puis B quitte le champ (focusout)
    await pageA.evaluate(async () => { $('#dp-q-text').value = 'alpha'; await dpSaveQNote(false); });
    await pageB.locator('#dp-q-text').focus();
    await pageB.evaluate(async () => {
      $('#dp-q-text').value = 'beta';
      await dpSaveQNote(true);
    });
    // Quitter le champ (déclenche focusout -> dpSaveQNote(true))
    await pageB.locator('#dp-q-text').blur();
    await pageB.waitForTimeout(150);
    await pageB.evaluate(() => STATE_QUEUE);
    await pageA.reload();
    await waitReady(pageA);
    const qFocusOut = await pageA.evaluate(() => ({ note: S.questions.note, conflicts: S.questions.noteConflicts || [] }));
    expect(qFocusOut.note).toContain('alpha');
    expect(qFocusOut.note).toContain('beta');

    // 2b. Brouillon de cours A (959 car.) vs validation directe dans B sans auto-save -> aucune perte
    const draftA = 'D'.repeat(959);
    const textB = 'Cours validé par B';
    await pageB.reload();
    await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    await pageA.evaluate(async t => { $('#dp-prof-text').value = t; await dpSaveProfDraft(); }, draftA);
    await pageB.evaluate(async t => { $('#dp-prof-text').value = t; await dpSaveProfNote(false, true); }, textB);
    await pageA.reload();
    await waitReady(pageA);
    const coursMerged = await pageA.evaluate(() => {
      const c = S.prof.cours[0];
      return { notes: c && c.notes, conflicts: (c && c.conflicts) || [] };
    });
    const combined = [coursMerged.notes, ...coursMerged.conflicts].join('\n');
    expect(combined).toContain(textB);
    expect(combined).toContain(draftA);

    // 2c. Passe 4 P1 (Tab vers « Enregistrer » / « Enregistrer mon cours » après auto-save concurrent) + P2 (affichage conflit long au blur)
    await pageA.evaluate(async () => {
      await stateCommit(disk => { disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts; return disk; });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    await pageA.evaluate(async () => { $('#dp-q-text').value = 'alpha'; await dpSaveQNote(false); });
    await pageB.locator('#dp-q-text').focus();
    await pageB.evaluate(async () => { $('#dp-q-text').value = 'beta'; await dpSaveQNote(true); });
    // Clic direct sur #dp-q-save (saute la resynchronisation focusout -> mergeNotesNoTrunc doit préserver le sur-ensemble beta\n---\nalpha)
    await pageB.locator('#dp-q-save').click();
    await pageB.evaluate(() => STATE_QUEUE);
    await pageA.reload(); await waitReady(pageA);
    const qBtnAfter = await pageA.evaluate(() => S.questions.note);
    expect(qBtnAfter).toContain('alpha');
    expect(qBtnAfter).toContain('beta');

    // Conflit long (1400 car.) dans B pendant le focus -> l'indicateur #dp-q-conflicts s'affiche dès le blur
    const longA = 'A'.repeat(1400), longB = 'B'.repeat(1400);
    await pageA.evaluate(async () => {
      await stateCommit(disk => { disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts; return disk; });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, longA);
    await pageB.locator('#dp-q-text').focus();
    await pageB.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(true); }, longB);
    await pageB.locator('#dp-q-text').blur();
    await expect(pageB.locator('#dp-q-conflicts')).toBeVisible();

    // 2d. Passe 4 P2 : import de brouillon avec 50 conflits dont 'beta' + 1 nouveau conflit (51 avant retrait de 'beta', 50 après) -> ACCEPTÉ
    const draftCap50 = await pageA.evaluate(() => {
      const conf50 = ['beta', ...Array.from({ length: 49 }, (_, i) => `dc${i + 2}`)];
      const loc = { drafts: { '2026-05-12': { text: 'alpha', u: 100 } }, draftConflicts: { '2026-05-12': conf50 } };
      const inc = { drafts: { '2026-05-12': { text: 'beta', u: 200 } }, draftConflicts: { '2026-05-12': ['new-dc-51'] } };
      const r = mergeDpChecked(loc, inc);
      return { ok: r.ok, len: r.ok ? r.dp.draftConflicts['2026-05-12'].length : -1 };
    });
    expect(draftCap50).toEqual({ ok: true, len: 50 });

    // 2e. Passe 4 P1 Minuteur : A et B partagent la même séance à 330s ; A avance à 450s ; B à 330s passe en arrière-plan sous quota RUN_LS -> 450s conservé
    const todayIso = await pageA.evaluate(() => dkey(new Date()));
    const sidShared = 'shared-run-p4-' + Date.now();
    const runInit = { v: 3, sid: sidShared, startDate: todayIso, startedAt: Date.now() - 400000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 5000 };
    await pageA.evaluate(r => { localStorage.setItem(RUN_LS, JSON.stringify(r)); runRestore(r); }, runInit);
    await pageB.evaluate(r => { runRestore(r); }, runInit);
    // A avance à 450s et enregistre dans RUN_LS
    await pageA.evaluate(() => { RUN.acc = 450; RUN.blockAcc = 150; runSave(); });
    // B resté à 330s passe en arrière-plan pendant un quota RUN_LS
    await pageB.evaluate(async () => {
      const origSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        if (k === RUN_LS) throw new DOMException('plein', 'QuotaExceededError');
        return origSet.call(this, k, v);
      };
      runSaveOnHide();
      await new Promise(r => setTimeout(r, 80));
      Storage.prototype.setItem = origSet;
    });
    await pageA.reload(); await waitReady(pageA);
    const sharedAcc = await pageA.evaluate(() => ({
      acc: Math.floor(runElapsed()),
      lsAcc: Math.floor(JSON.parse(localStorage.getItem(RUN_LS) || '{}').acc || 0),
    }));
    expect(sharedAcc).toEqual({ acc: 450, lsAcc: 450 });
    await pageA.evaluate(() => runReset());

    // 3a. Passe 5 P1 #1 : Effacement concurrent dans B ne supprime PAS la nouvelle note enregistrée dans A
    await pageA.evaluate(async () => {
      await stateCommit(disk => { disk.questions.note = 'ancienne'; disk.questions.noteU = 100; delete disk.questions.noteConflicts; return disk; });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    await pageA.evaluate(async () => { $('#dp-q-text').value = 'nouvelle note A'; await dpSaveQNote(false); });
    await pageB.evaluate(async () => { $('#dp-q-text').value = ''; await dpSaveQNote(true); });
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(() => S.questions.note)).toBe('nouvelle note A');

    // 3b. Passe 5 P1 #2 : Onglet B en retard (330s) exporte 450s et clôture à 8 min (pas 6 min)
    const sidLate = 'late-tab-p5-' + Date.now();
    const runLate = { v: 3, sid: sidLate, startDate: todayIso, startedAt: Date.now() - 500000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 5000 };
    await pageA.evaluate(r => { localStorage.setItem(RUN_LS, JSON.stringify(r)); runRestore(r); }, runLate);
    await pageB.evaluate(r => { runRestore(r); }, runLate);
    await pageA.evaluate(() => { RUN.acc = 450; RUN.blockAcc = 150; RUN.blockSpent = [300, 150, 0, 0]; runSave(); });
    const lateExpAcc = await pageB.evaluate(() => Math.floor((readActiveRunForBackup() || {}).acc || 0));
    expect(lateExpAcc).toBe(450);
    await pageB.evaluate(async () => { await dpFinish(); });
    await pageA.reload(); await waitReady(pageA);
    const lateEntry = await pageA.evaluate(s => S.seances.find(x => x.id === s), sidLate);
    expect(lateEntry && lateEntry.min).toBe(8);

    // 3c. Passe 5 P1 #3 : Pause à 450s dans IDB sous quota vs miroir RUN_LS resté à 330s en marche (on:true) 60s plus tôt -> reload reste en pause à 450s (jamais 510s)
    const sidPause = 'pause-quota-p5-' + Date.now();
    await pageA.evaluate(async ([sid, d]) => {
      const now = Date.now();
      const staleLs = { v: 3, sid, startDate: d, startedAt: now - 510000, day: d, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: true, savedAt: now - 180000 };
      const pausedIdb = { v: 3, sid, startDate: d, startedAt: now - 510000, day: d, fmt: 'dp-piano', idx: 1, acc: 450, blockAcc: 150, blockSpent: [300, 150, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: now - 60000 };
      localStorage.setItem(RUN_LS, JSON.stringify(staleLs));
      const db = await openStateDB();
      await new Promise((res, rej) => {
        const tx = db.transaction(['meta'], 'readwrite');
        tx.objectStore('meta').put(pausedIdb, 'activeRun');
        tx.oncomplete = () => res();
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
    }, [sidPause, todayIso]);
    await pageA.reload(); await waitReady(pageA);
    const pauseAfter = await pageA.evaluate(() => ({ on: RUN.on, acc: Math.floor(runElapsed()) }));
    expect(pauseAfter).toEqual({ on: false, acc: 450 });

    // 3d. Passe 5 P2 #2 : 51 conflits dont un doublon du texte combiné « beta\n---\nalpha » -> 50 restants après fusion -> ACCEPTÉ
    const combCap = await pageA.evaluate(() => {
      const conf51 = ['beta\n---\nalpha', ...Array.from({ length: 50 }, (_, i) => `k${i + 1}`)];
      const r = mergeNotesNoTrunc('alpha', 100, conf51, 'beta', 200, null, 1500);
      return { ok: r.ok, len: r.ok ? r.conflicts.length : -1, note: r.note };
    });
    expect(combCap).toEqual({ ok: true, len: 50, note: 'beta\n---\nalpha' });

    // 4a. Passe 6 P1 #3 : Pause IDB 450s vs RUN_LS en marche (330s, bloc 2) vieux de 15 min (dépassement de bloc) -> reload reste à 450s en pause (jamais 1230s)
    const sidPause15 = 'pause-15m-p6-' + Date.now();
    await pageA.evaluate(async ([sid, d]) => {
      const now = Date.now();
      const staleLs = { v: 3, sid, startDate: d, startedAt: now - 1300000, day: d, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: true, savedAt: now - 900000 };
      const pausedIdb = { v: 3, sid, startDate: d, startedAt: now - 1300000, day: d, fmt: 'dp-piano', idx: 1, acc: 450, blockAcc: 150, blockSpent: [300, 150, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: now - 780000 };
      localStorage.setItem(RUN_LS, JSON.stringify(staleLs));
      const db = await openStateDB();
      await new Promise((res, rej) => {
        const tx = db.transaction(['meta'], 'readwrite');
        tx.objectStore('meta').put(pausedIdb, 'activeRun');
        tx.oncomplete = () => res();
        tx.onerror = tx.onabort = () => rej(tx.error);
      });
    }, [sidPause15, todayIso]);
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(() => ({ on: RUN.on, acc: Math.floor(runElapsed()) }))).toEqual({ on: false, acc: 450 });
    await pageA.evaluate(() => runReset());

    // 4b. Passe 6 P1 #2 : A à 450s bloc 2 vs B à 330s passé au bloc 3 -> B exporte 450s et clôture à 8 min (jamais 6 min)
    const sidSkip = 'skip-idx-p6-' + Date.now();
    const runSkipInit = { v: 3, sid: sidSkip, startDate: todayIso, startedAt: Date.now() - 500000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 5000 };
    await pageA.evaluate(r => { localStorage.setItem(RUN_LS, JSON.stringify(r)); runRestore(r); }, runSkipInit);
    await pageB.evaluate(r => { runRestore(r); }, runSkipInit);
    await pageA.evaluate(() => { RUN.acc = 450; RUN.blockAcc = 150; RUN.blockSpent = [300, 150, 0, 0]; runSave(); });
    await pageB.evaluate(() => { dpNextBlock(); });
    expect(await pageB.evaluate(() => Math.floor((readActiveRunForBackup() || {}).acc || 0))).toBe(450);
    await pageB.evaluate(async () => { await dpFinish(); });
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(s => S.seances.find(x => x.id === s)?.min, sidSkip)).toBe(8);

    // 4c. Passe 6 P1 #1 : Conflit long + retouche « + suite » + Tab vers #dp-q-save avant 250 ms + clic -> « + suite » et conflit conservés
    await pageA.evaluate(async () => {
      await stateCommit(disk => { disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts; return disk; });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    const lA = 'A'.repeat(1400), lB = 'B'.repeat(1400);
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, lA);
    await pageB.locator('#dp-q-text').focus();
    await pageB.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(true); }, lB);
    await pageB.evaluate(t => { $('#dp-q-text').value = t + ' + suite'; }, lB);
    await pageB.locator('#dp-q-save').focus();
    await pageB.locator('#dp-q-save').click();
    await pageB.evaluate(() => STATE_QUEUE);
    await pageA.reload(); await waitReady(pageA);
    const p6Note = await pageA.evaluate(() => ({ note: S.questions.note, confs: S.questions.noteConflicts || [] }));
    expect(p6Note.note).toBe(lB + ' + suite');
    expect(p6Note.confs).toContain(lA);

    // 4d. Passe 6 P2 #1 : Édition inline d'un bloc puis clic immédiat sur #dp-start (< 80 ms) -> nouveau libellé figé et persisté
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano'];
        disk.dp.weekU = [300, 300, 300, 300, 300, 300, 300];
        return disk;
      });
      renderDp();
    });
    await pageA.locator('.dp-card[data-dp-block="sight"] .dp-pen').click();
    await pageA.locator('input[data-dp-in="sight"]').fill('Déchiffrage immédiat P6');
    await pageA.locator('#dp-start').click();
    await expect(pageA.locator('#dp-timer')).toBeVisible();
    const p6Start = await pageA.evaluate(() => ({
      dayplanSight: DAYPLAN && DAYPLAN[2] && DAYPLAN[2][2],
      savedSight: S.dp.blocks.sight,
    }));
    expect(p6Start).toEqual({ dayplanSight: 'Déchiffrage immédiat P6', savedSight: 'Déchiffrage immédiat P6' });
    await pageA.evaluate(() => runReset());

    // 5a. Passe 7b #1 : A travaille +120s au bloc 2 (450s), B passe au bloc 3 et travaille +180s (510s) -> fusion CRDT 630s et 11 min au journal
    const sidCrdt = 'crdt-run-p7-' + Date.now();
    const runCrdtInit = { v: 3, sid: sidCrdt, startDate: todayIso, startedAt: Date.now() - 600000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 5000 };
    await pageA.evaluate(r => { localStorage.setItem(RUN_LS, JSON.stringify(r)); runRestore(r); }, runCrdtInit);
    await pageB.evaluate(r => { runRestore(r); }, runCrdtInit);
    await pageA.evaluate(() => { RUN.acc = 450; RUN.blockAcc = 150; RUN.blockSpent = [300, 150, 0, 0]; runSave(); });
    await pageB.evaluate(() => { dpNextBlock(); RUN.acc = 510; RUN.blockAcc = 180; RUN.blockSpent = [300, 30, 180, 0]; runSave(); });
    expect(await pageB.evaluate(() => Math.floor((readActiveRunForBackup() || {}).acc || 0))).toBe(630);
    await pageB.evaluate(async () => { await dpFinish(); });
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(s => S.seances.find(x => x.id === s)?.min, sidCrdt)).toBe(11);

    // 5b. Passe 7b #2 : Retouche « + suite » + Tab vers #dp-q-save PENDANT l'auto-save en vol -> focus et retouche conservés après la fin de l'auto-save
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['cours', 'cours', 'cours', 'cours', 'cours', 'cours', 'cours'];
        disk.dp.weekU = [400, 400, 400, 400, 400, 400, 400];
        disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts;
        return disk;
      });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    await pageB.evaluate(() => {
      if (STATE_BC) { STATE_BC.close(); STATE_BC = null; }
      // @ts-ignore
      syncFromIDB = async () => false;
    });
    const mA = 'M'.repeat(1400), mB = 'N'.repeat(1400);
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, mA);
    await pageB.locator('#dp-q-text').focus();
    await pageB.evaluate(async t => {
      $('#dp-q-text').value = t;
      const p = dpSaveQNote(true);
      // Pendant que la promesse stateCommit est en vol, ajouter ' + suite' et passer le focus au bouton #dp-q-save
      $('#dp-q-text').value = t + ' + suite';
      $('#dp-q-save').focus();
      await p;
    }, mB);
    const inFlightState = await pageB.evaluate(() => ({
      val: $('#dp-q-text').value,
      focusId: document.activeElement && document.activeElement.id,
      hasConfBox: !!$('#dp-q-conflicts'),
    }));
    expect(inFlightState).toEqual({ val: mB + ' + suite', focusId: 'dp-q-save', hasConfBox: true });
    await pageB.locator('#dp-q-save').click();
    await pageB.evaluate(() => STATE_QUEUE);
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(() => S.questions.note)).toBe(mB + ' + suite');

    // 5c. Passe 7b #3 : Édition de bloc + clic #dp-start avec QuotaExceededError -> champ conservé, séance NON démarrée avec l'ancien libellé
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano'];
        disk.dp.weekU = [500, 500, 500, 500, 500, 500, 500];
        return disk;
      });
      renderDp();
    });
    await pageA.locator('.dp-card[data-dp-block="sight"] .dp-pen').click();
    await pageA.locator('input[data-dp-in="sight"]').fill('Libellé bloqué par quota');
    await pageA.evaluate(() => {
      const P = IDBObjectStore.prototype;
      // @ts-ignore
      window.__origPutP7 = P.put;
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        // @ts-ignore
        return window.__origPutP7.apply(this, args);
      };
    });
    await pageA.locator('#dp-start').click();
    await pageA.evaluate(() => STATE_QUEUE);
    const p7Quota = await pageA.evaluate(() => {
      // @ts-ignore
      IDBObjectStore.prototype.put = window.__origPutP7;
      const inp = $('input[data-dp-in="sight"]');
      return { active: runActive(), editKey: dpEditKey, inpVal: inp && inp.value };
    });
    expect(p7Quota).toEqual({ active: false, editKey: 'sight', inpVal: 'Libellé bloqué par quota' });

    // 6a. Passe 8 #1 : Même séance en pause à 330 s dans A et B -> A +120 s sur bloc 2 puis pause -> B (non rechargé) reprend bloc 2 +60 s, pause et termine -> 510 s = 9 min au Journal (et non 8 min)
    const sidSameBlk = 'same-blk-p8-' + Date.now();
    const runSameInit = { v: 3, sid: sidSameBlk, startDate: todayIso, startedAt: Date.now() - 600000, day: todayIso, fmt: 'dp-piano', idx: 1, acc: 330, blockAcc: 30, blockSpent: [300, 30, 0, 0], blockSkipped: [false, false, false, false], on: false, savedAt: Date.now() - 5000 };
    await pageA.evaluate(r => { localStorage.setItem(RUN_LS, JSON.stringify(r)); runRestore(r); }, runSameInit);
    await pageB.evaluate(r => { runRestore(r); }, runSameInit);
    await pageA.evaluate(() => { RUN.acc = 450; RUN.blockAcc = 150; RUN.blockSpent = [300, 150, 0, 0]; runSave(); });
    await pageB.evaluate(async () => {
      dpPauseToggle(); // reprend sur bloc 2 -> doit resynchroniser blockAcc à 150 s (et acc à 450 s)
      RUN.start -= 60000;
      RUN.blockStart -= 60000;
      dpPauseToggle(); // pause après +60 s réels -> 510 s / blockSpent[1] = 210 s
      await dpFinish();
    });
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(s => S.seances.find(x => x.id === s)?.min, sidSameBlk)).toBe(9);

    // 6b. Passe 8 #2 : Synchronisation inter-onglets différée (syncFromIDB) pendant retouche « + suite » + Tab vers #dp-q-save et #dp-prof-save -> suffixe et focus conservés
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['cours', 'cours', 'cours', 'cours', 'cours', 'cours', 'cours'];
        disk.dp.weekU = [600, 600, 600, 600, 600, 600, 600];
        disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts;
        disk.dp.drafts = {}; delete disk.dp.draftConflicts;
        disk.prof.cours = [];
        return disk;
      });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    const qSyncA = 'Q'.repeat(1400), qSyncB = 'R'.repeat(1400);
    await pageB.evaluate(() => { window.__origSyncP8 = syncFromIDB; syncFromIDB = async () => false; });
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, qSyncA);
    await pageB.evaluate(async t => {
      syncFromIDB = window.__origSyncP8;
      // Simuler une synchro inter-onglets différée qui arrive PENDANT l'auto-sauvegarde en vol
      $('#dp-q-text').focus();
      $('#dp-q-text').value = t;
      const p = dpSaveQNote(true);
      STATE_SYNC_DEFERRED = true;
      $('#dp-q-text').value = t + ' + suite';
      $('#dp-q-save').focus();
      await p;
      // Laisser syncFromIDB() s'exécuter complètement
      await new Promise(r => setTimeout(r, 80));
      await syncFromIDB();
    }, qSyncB);
    expect(await pageB.evaluate(() => ({
      val: $('#dp-q-text').value,
      focusId: document.activeElement && document.activeElement.id,
      hasConf: !!$('#dp-q-conflicts'),
    }))).toEqual({ val: qSyncB + ' + suite', focusId: 'dp-q-save', hasConf: true });

    const pSyncA = 'S'.repeat(900), pSyncB = 'T'.repeat(900);
    await pageB.evaluate(() => { window.__origSyncP8 = syncFromIDB; syncFromIDB = async () => false; });
    await pageA.evaluate(async t => { $('#dp-prof-text').value = t; await dpSaveProfDraft(); }, pSyncA);
    await pageB.evaluate(async t => {
      syncFromIDB = window.__origSyncP8;
      $('#dp-prof-text').focus();
      $('#dp-prof-text').value = t;
      const p = dpSaveProfDraft();
      STATE_SYNC_DEFERRED = true;
      $('#dp-prof-text').value = t + ' + suite';
      $('#dp-prof-save').focus();
      await p;
      await new Promise(r => setTimeout(r, 80));
      await syncFromIDB();
    }, pSyncB);
    expect(await pageB.evaluate(() => ({
      val: $('#dp-prof-text').value,
      focusId: document.activeElement && document.activeElement.id,
      hasConf: !!$('#dp-draft-conflicts'),
    }))).toEqual({ val: pSyncB + ' + suite', focusId: 'dp-prof-save', hasConf: true });

    // 6c. Passe 8 #3 : Auto-sauvegarde de Questions avec conflit pendant saisie d'un brouillon dans Après le cours + Tab vers #dp-prof-save -> brouillon prof et focus préservés
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts;
        disk.dp.drafts = {}; delete disk.dp.draftConflicts;
        return disk;
      });
    });
    await pageA.reload(); await waitReady(pageA);
    await pageB.reload(); await waitReady(pageB);
    const cQA = 'U'.repeat(1400), cQB = 'V'.repeat(1400);
    await pageB.evaluate(() => { window.__origSyncP8 = syncFromIDB; syncFromIDB = async () => false; });
    await pageA.evaluate(async t => { $('#dp-q-text').value = t; await dpSaveQNote(false); }, cQA);
    await pageB.evaluate(async t => {
      syncFromIDB = window.__origSyncP8;
      $('#dp-q-text').focus();
      $('#dp-q-text').value = t;
      const p = dpSaveQNote(true);
      $('#dp-q-save').focus();
      $('#dp-prof-text').focus();
      $('#dp-prof-text').value = 'Brouillon prof précieux à ne pas effacer';
      $('#dp-prof-save').focus();
      await p;
    }, cQB);
    expect(await pageB.evaluate(() => ({
      profVal: $('#dp-prof-text').value,
      focusId: document.activeElement && document.activeElement.id,
      hasQConf: !!$('#dp-q-conflicts'),
    }))).toEqual({ profVal: 'Brouillon prof précieux à ne pas effacer', focusId: 'dp-prof-save', hasQConf: true });

    // 6d. Passe 8 #4 : QuotaExceededError sur auto-sauvegarde d'une question depuis un champ vide -> texte conservé dans le champ et état Non enregistré
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.questions.note = ''; disk.questions.noteU = 0; delete disk.questions.noteConflicts;
        return disk;
      });
      renderDp({ forceReset: true });
    });
    const qQuotaRes = await pageA.evaluate(async () => {
      const P = IDBObjectStore.prototype;
      const origPut = P.put;
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        return origPut.apply(this, args);
      };
      try {
        $('#dp-q-text').focus();
        $('#dp-q-text').value = 'Question à ne surtout pas effacer sous quota';
        await dpSaveQNote(true);
        return {
          val: $('#dp-q-text').value,
          saveState: $('#save-state').dataset.saveState,
          saveText: $('#save-state').textContent,
        };
      } finally {
        P.put = origPut;
      }
    });
    expect(qQuotaRes).toEqual({
      val: 'Question à ne surtout pas effacer sous quota',
      saveState: 'error',
      saveText: 'Non enregistré',
    });

    // 6e. Passe 8 #5 : Édition Déchiffrage -> clic #dp-start avec écriture retardée -> ouverture et édition Morceau du moment pendant l'attente -> séance démarre avec les DEUX nouveaux libellés
    await pageA.evaluate(async () => {
      await stateCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['piano', 'piano', 'piano', 'piano', 'piano', 'piano', 'piano'];
        disk.dp.weekU = [700, 700, 700, 700, 700, 700, 700];
        return disk;
      });
      renderDp({ forceReset: true });
    });
    // 6e. Passe 8/9/10 : Pendant dpStart() retardé, le changement vers un autre bloc est verrouillé (aucune saisie condamnée), et une retouche sur place du bloc ouvert (« Sight version two ») est validée avant le démarrage
    const twoBlkRes = await pageA.evaluate(async () => {
      document.querySelector('.dp-card[data-dp-block="sight"] .dp-pen').click();
      $('input[data-dp-in="sight"]').value = 'Sight version one';
      const origCommit = stateCommit;
      let releaseFirst;
      let intercepted = false;
      const waitGate = new Promise(r => { releaseFirst = r; });
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        if (!intercepted) {
          intercepted = true;
          await waitGate;
        }
        return origCommit(mut, opts);
      };
      try {
        const startP = dpStart();
        await Promise.resolve();
        // Tenter d'ouvrir Morceau du moment pendant DP_STARTING : refusé, Déchiffrage reste ouvert
        document.querySelector('.dp-card[data-dp-block="piece"] .dp-pen').click();
        const lockedDuringStart = dpEditKey === 'sight' && !$('input[data-dp-in="piece"]');
        // Retoucher Déchiffrage sur place pendant l'attente
        $('input[data-dp-in="sight"]').value = 'Sight version two';
        releaseFirst();
        await startP;
        return {
          lockedDuringStart,
          active: runActive(),
          dayplanSight: DAYPLAN && DAYPLAN[2] && DAYPLAN[2][2],
          storedSight: S.dp.blocks.sight,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
        runReset();
      }
    });
    expect(twoBlkRes).toEqual({
      lockedDuringStart: true,
      active: true,
      dayplanSight: 'Sight version two',
      storedSight: 'Sight version two',
    });
    await pageA.reload(); await waitReady(pageA);
    expect(await pageA.evaluate(() => S.dp.blocks.sight)).toBe('Sight version two');

    // 6f. Passe 10 : QuotaExceededError sur retouche pendant dpStart() + QuotaExceededError au changement de bloc hors dpStart() + réouverture d'un bloc en vol (DP_BLOCK_INFLIGHT)
    const p10Res = await pageA.evaluate(async () => {
      // (i) QuotaExceededError sur la 2e écriture (« Sight quota two ») pendant dpStart() : démarrage annulé, champ conservé, état Non enregistré
      renderDp({ forceReset: true });
      document.querySelector('.dp-card[data-dp-block="sight"] .dp-pen').click();
      $('input[data-dp-in="sight"]').value = 'Sight quota one';
      const origCommit = stateCommit;
      const P = IDBObjectStore.prototype;
      const origPut = P.put;
      let releaseFirst;
      let callCount = 0;
      const waitGate = new Promise(r => { releaseFirst = r; });
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        callCount++;
        if (callCount === 1) await waitGate;
        if (callCount === 2) {
          P.put = function (...args) {
            if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
            return origPut.apply(this, args);
          };
          try { return await origCommit(mut, opts); } finally { P.put = origPut; }
        }
        return origCommit(mut, opts);
      };
      let startQuota;
      try {
        const startP = dpStart();
        await Promise.resolve();
        $('input[data-dp-in="sight"]').value = 'Sight quota two';
        releaseFirst();
        await startP;
        startQuota = {
          active: runActive(),
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
          saveText: $('#save-state').textContent,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
        P.put = origPut;
      }

      // (ii) Hors dpStart() : changement de bloc vers Morceau du moment bloqué si la sauvegarde de Déchiffrage échoue sous quota
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        return origPut.apply(this, args);
      };
      let switchQuota;
      try {
        $('input[data-dp-in="sight"]').value = 'Sight bloqué changement';
        document.querySelector('.dp-card[data-dp-block="piece"] .dp-pen').click();
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        switchQuota = {
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
        };
      } finally {
        P.put = origPut;
      }

      // (iii) Passe 11 : Entrée sur Déchiffrage (écriture IDB en attente) + clic Morceau du moment + QuotaExceededError -> attend la promesse en vol, bloque la bascule et conserve la saisie
      let releaseEnter;
      const waitEnter = new Promise(r => { releaseEnter = r; });
      let enterIntercepted = false;
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        if (!enterIntercepted) {
          enterIntercepted = true;
          await waitEnter;
          P.put = function (...args) {
            if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
            return origPut.apply(this, args);
          };
          try { return await origCommit(mut, opts); } finally { P.put = origPut; }
        }
        return origCommit(mut, opts);
      };
      let enterSwitchQuota;
      try {
        $('input[data-dp-in="sight"]').value = 'Sight Entrée quota';
        $('input[data-dp-in="sight"]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        await Promise.resolve();
        // Pendant que l'écriture d'Entrée est en attente, cliquer sur Morceau du moment
        document.querySelector('.dp-card[data-dp-block="piece"] .dp-pen').click();
        await Promise.resolve();
        const stillSightBeforeRelease = dpEditKey === 'sight';
        releaseEnter();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        enterSwitchQuota = {
          stillSightBeforeRelease,
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
        P.put = origPut;
      }

      // (iv) Ordre « échec récent (seq 2), puis succès ancien (seq 1) » + affichage DP_BLOCK_INFLIGHT dans renderDp()
      let releaseOld;
      const waitOld = new Promise(r => { releaseOld = r; });
      let seqCall = 0;
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        seqCall++;
        if (seqCall === 1) {
          await waitOld;
          return origCommit(mut, opts);
        }
        P.put = function (...args) {
          if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
          return origPut.apply(this, args);
        };
        try { return await origCommit(mut, opts); } finally { P.put = origPut; }
      };
      let seqGuardRes;
      try {
        $('input[data-dp-in="sight"]').value = 'Sight ancien succès';
        const pOld = dpCommitBlock('sight', 'Sight ancien succès');
        await Promise.resolve();
        // Vérifier que renderDp() affiche bien la valeur en vol DP_BLOCK_INFLIGHT
        renderDp();
        const inflightShown = $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value;
        $('input[data-dp-in="sight"]').value = 'Sight récent échec';
        const pNewFail = dpCommitBlock('sight', 'Sight récent échec');
        const newOk = await pNewFail;
        releaseOld();
        const oldOk = await pOld;
        seqGuardRes = {
          inflightShown,
          newOk,
          oldOk,
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
          saveText: $('#save-state').textContent,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
        P.put = origPut;
      }
      // (v) Passe 12 : Après QuotaExceededError, clic #dp-strip et #dp-back-today conservent le brouillon sans fermer le champ ; une fois le quota levé, le clic valide le brouillon puis change de jour
      const startDow = dpCurDow();
      const otherDow = (startDow + 1) % 7;
      let stripBlocked, backTodayBlocked, afterClearSaved;
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        return origPut.apply(this, args);
      };
      try {
        $('input[data-dp-in="sight"]').value = 'Brouillon quota P12';
        await dpCommitBlock('sight', 'Brouillon quota P12');
        document.querySelector(`#dp-strip button[data-dow="${otherDow}"]`).click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        stripBlocked = {
          sameDow: dpCurDow() === startDow,
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
        };
      } finally {
        P.put = origPut;
      }
      // Lever le quota -> changer de jour valide 'Brouillon quota P12' et passe à otherDow
      document.querySelector(`#dp-strip button[data-dow="${otherDow}"]`).click();
      if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
      await STATE_QUEUE;
      await new Promise(r => setTimeout(r, 30));
      afterClearSaved = { switched: dpCurDow() === otherDow, storedSight: S.dp.blocks.sight };
      // Sur otherDow, tester #dp-back-today après QuotaExceededError
      document.querySelector('.dp-card[data-dp-block="sight"] .dp-pen').click();
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        return origPut.apply(this, args);
      };
      try {
        $('input[data-dp-in="sight"]').value = 'Brouillon backToday P12';
        await dpCommitBlock('sight', 'Brouillon backToday P12');
        $('#dp-back-today').click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        backTodayBlocked = {
          stayedOnOther: dpCurDow() === otherDow,
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
          saveState: $('#save-state').dataset.saveState,
        };
      } finally {
        P.put = origPut;
      }
      // (vi) Passe 13 #2 : 5+ retouches successives pendant dpFlushOpenBlock() ralenti -> la navigation est refusée tant qu'un brouillon non persisté subsiste (jamais effacé)
      let rapidEditGuardRes;
      let rapidStep = 0;
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        const res = await origCommit(mut, opts);
        if (rapidStep < 5) {
          rapidStep++;
          const inpNow = $('input[data-dp-in="sight"]');
          if (inpNow) inpNow.value = 'Lecture proposée ' + (rapidStep + 1);
        }
        return res;
      };
      try {
        $('input[data-dp-in="sight"]').value = 'Lecture proposée 1';
        $('#dp-back-today').click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        rapidEditGuardRes = {
          stayedOnOther: dpCurDow() === otherDow,
          editKey: dpEditKey,
          inpVal: $('input[data-dp-in="sight"]') && $('input[data-dp-in="sight"]').value,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
        dpEditKey = null;
      }

      // (vii) Passe 13 #1 : Brouillon d'écoute active (dpEditListenId) après QuotaExceededError -> #dp-strip, #dp-back-today et bascule Solfège/Écoute bloquent la perte ; après levée du quota, le brouillon est validé avant navigation
      await origCommit(disk => {
        disk.dp = cleanDp(disk.dp);
        disk.dp.week = ['sans', 'sans', 'sans', 'sans', 'sans', 'sans', 'sans'];
        disk.dp.weekU = [800, 800, 800, 800, 800, 800, 800];
        disk.dp.nop = 'ecoute';
        disk.dp.nopU = 800;
        disk.dp.listen = [{ id: 'l-p13-1', t: 'Titre initial P13', u: 800 }];
        return disk;
      });
      dpSelectedDow = otherDow;
      renderDp({ forceReset: true });
      document.querySelector('button[data-listen-edit="l-p13-1"]').click();
      let listenQuotaStrip, listenQuotaBack, listenQuotaNop, listenAfterClear;
      P.put = function (...args) {
        if (this.name === 'state') throw new DOMException('plein', 'QuotaExceededError');
        return origPut.apply(this, args);
      };
      try {
        $('input[data-listen-ein="l-p13-1"]').value = 'Titre brouillon quota P13';
        document.querySelector('button[data-listen-save="l-p13-1"]').click();
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 30));
        document.querySelector(`#dp-strip button[data-dow="${startDow}"]`).click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 20));
        listenQuotaStrip = {
          stayed: dpCurDow() === otherDow,
          editId: dpEditListenId,
          inpVal: $('input[data-listen-ein="l-p13-1"]') && $('input[data-listen-ein="l-p13-1"]').value,
          saveState: $('#save-state').dataset.saveState,
        };
        $('#dp-back-today').click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 20));
        listenQuotaBack = {
          stayed: dpCurDow() === otherDow,
          editId: dpEditListenId,
          inpVal: $('input[data-listen-ein="l-p13-1"]') && $('input[data-listen-ein="l-p13-1"]').value,
        };
        document.querySelector('button[data-nop="solfege"]').click();
        if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
        await STATE_QUEUE;
        await new Promise(r => setTimeout(r, 20));
        listenQuotaNop = {
          nop: S.dp.nop,
          editId: dpEditListenId,
          inpVal: $('input[data-listen-ein="l-p13-1"]') && $('input[data-listen-ein="l-p13-1"]').value,
        };
      } finally {
        P.put = origPut;
      }
      $('#dp-back-today').click();
      if (DP_EDIT_SWITCH_PROMISE) await DP_EDIT_SWITCH_PROMISE;
      await STATE_QUEUE;
      await new Promise(r => setTimeout(r, 30));
      listenAfterClear = {
        backToToday: dpCurDow() === new Date().getDay(),
        storedTitle: (S.dp.listen.find(x => x.id === 'l-p13-1') || {}).t,
      };
      // (viii) Passe 14 : Pendant la bascule asynchrone button[data-nop="solfege"], l'éditeur d'écoute est verrouillé (DP_NOP_SWITCHING) -> aucune saisie condamnée ne peut s'ouvrir
      let releaseNop;
      const waitNop = new Promise(r => { releaseNop = r; });
      let nopIntercepted = false;
      // @ts-ignore
      stateCommit = async function (mut, opts) {
        if (!nopIntercepted) {
          nopIntercepted = true;
          await waitNop;
        }
        return origCommit(mut, opts);
      };
      let nopLockRes;
      try {
        document.querySelector('button[data-nop="solfege"]').click();
        await Promise.resolve();
        // Tenter d'ouvrir l'éditeur pendant la bascule -> refusé
        const editBtn = document.querySelector('button[data-listen-edit="l-p13-1"]');
        if (editBtn) editBtn.click();
        const blockedDuringSwitch = DP_NOP_SWITCHING === true && dpEditListenId === null && !$('input[data-listen-ein="l-p13-1"]');
        const swDone = DP_NOP_SWITCH_PROMISE;
        releaseNop();
        if (swDone) await swDone;
        await STATE_QUEUE;
        // (ix) Passe 15 : Éditeur déjà ouvert sans modification -> clic Solfège retardé -> champ fermé immédiatement dans le DOM et #dp-listen-in désactivé pendant l'attente
        document.querySelector('button[data-nop="ecoute"]').click();
        if (DP_NOP_SWITCH_PROMISE) await DP_NOP_SWITCH_PROMISE;
        await STATE_QUEUE;
        document.querySelector('button[data-listen-edit="l-p13-1"]').click();
        let releaseNop2;
        const waitNop2 = new Promise(r => { releaseNop2 = r; });
        let nop2Intercepted = false;
        // @ts-ignore
        stateCommit = async function (mut, opts) {
          if (!nop2Intercepted) {
            nop2Intercepted = true;
            await waitNop2;
          }
          return origCommit(mut, opts);
        };
        document.querySelector('button[data-nop="solfege"]').click();
        await new Promise(r => setTimeout(r, 10));
        // Aller-retour #journal -> #seance (renderDp) pendant la bascule : #dp-listen-in et #dp-listen-add doivent RESTER désactivés
        renderDp();
        const closedInDomDuringSwitch = dpEditListenId === null && !$('input[data-listen-ein="l-p13-1"]') && !!($('#dp-listen-in') && $('#dp-listen-in').disabled) && !!($('#dp-listen-add') && $('#dp-listen-add').disabled);
        const swDone2 = DP_NOP_SWITCH_PROMISE;
        releaseNop2();
        if (swDone2) await swDone2;
        await STATE_QUEUE;
        // Passe 17 : Titre modifié avant clic Solfège retardé -> #dp-listen-in, #dp-listen-add et input[data-listen-ein] désactivés IMMÉDIATEMENT pendant dpFlushOpenListen()
        // @ts-ignore
        stateCommit = origCommit;
        document.querySelector('button[data-nop="ecoute"]').click();
        if (DP_NOP_SWITCH_PROMISE) await DP_NOP_SWITCH_PROMISE;
        await STATE_QUEUE;
        document.querySelector('button[data-listen-edit="l-p13-1"]').click();
        $('input[data-listen-ein="l-p13-1"]').value = 'Titre modifié P17';
        let releaseFlushP17;
        const waitFlushP17 = new Promise(r => { releaseFlushP17 = r; });
        let p17Intercepted = false;
        // @ts-ignore
        stateCommit = async function (mut, opts) {
          if (!p17Intercepted) {
            p17Intercepted = true;
            await waitFlushP17;
          }
          return origCommit(mut, opts);
        };
        document.querySelector('button[data-nop="solfege"]').click();
        const disabledDuringFlush = !!($('#dp-listen-in') && $('#dp-listen-in').disabled) && !!($('#dp-listen-add') && $('#dp-listen-add').disabled) && !!($('input[data-listen-ein="l-p13-1"]') && $('input[data-listen-ein="l-p13-1"]').disabled);
        const swDone3 = DP_NOP_SWITCH_PROMISE;
        releaseFlushP17();
        if (swDone3) await swDone3;
        await STATE_QUEUE;
        nopLockRes = {
          blockedDuringSwitch,
          closedInDomDuringSwitch,
          disabledDuringFlush,
          savedTitleP17: (S.dp.listen.find(x => x.id === 'l-p13-1') || {}).t,
          finalNop: S.dp.nop,
          modeSwitchingAfter: DP_NOP_SWITCHING,
        };
      } finally {
        // @ts-ignore
        stateCommit = origCommit;
      }
      return { startQuota, switchQuota, enterSwitchQuota, seqGuardRes, stripBlocked, afterClearSaved, backTodayBlocked, rapidEditGuardRes, listenQuotaStrip, listenQuotaBack, listenQuotaNop, listenAfterClear, nopLockRes };
    });
    expect(p10Res).toEqual({
      startQuota: {
        active: false,
        editKey: 'sight',
        inpVal: 'Sight quota two',
        saveState: 'error',
        saveText: 'Non enregistré',
      },
      switchQuota: {
        editKey: 'sight',
        inpVal: 'Sight bloqué changement',
        saveState: 'error',
      },
      enterSwitchQuota: {
        stillSightBeforeRelease: true,
        editKey: 'sight',
        inpVal: 'Sight Entrée quota',
        saveState: 'error',
      },
      seqGuardRes: {
        inflightShown: 'Sight ancien succès',
        newOk: false,
        oldOk: true,
        editKey: 'sight',
        inpVal: 'Sight récent échec',
        saveState: 'error',
        saveText: 'Non enregistré',
      },
      stripBlocked: {
        sameDow: true,
        editKey: 'sight',
        inpVal: 'Brouillon quota P12',
        saveState: 'error',
      },
      afterClearSaved: {
        switched: true,
        storedSight: 'Brouillon quota P12',
      },
      backTodayBlocked: {
        stayedOnOther: true,
        editKey: 'sight',
        inpVal: 'Brouillon backToday P12',
        saveState: 'error',
      },
      rapidEditGuardRes: {
        stayedOnOther: true,
        editKey: 'sight',
        inpVal: 'Lecture proposée 6',
      },
      listenQuotaStrip: {
        stayed: true,
        editId: 'l-p13-1',
        inpVal: 'Titre brouillon quota P13',
        saveState: 'error',
      },
      listenQuotaBack: {
        stayed: true,
        editId: 'l-p13-1',
        inpVal: 'Titre brouillon quota P13',
      },
      listenQuotaNop: {
        nop: 'ecoute',
        editId: 'l-p13-1',
        inpVal: 'Titre brouillon quota P13',
      },
      listenAfterClear: {
        backToToday: true,
        storedTitle: 'Titre brouillon quota P13',
      },
      nopLockRes: {
        blockedDuringSwitch: true,
        closedInDomDuringSwitch: true,
        disabledDuringFlush: true,
        savedTitleP17: 'Titre modifié P17',
        finalNop: 'solfege',
        modeSwitchingAfter: false,
      },
    });
  } finally {
    await ctx2.close();
  }
});
