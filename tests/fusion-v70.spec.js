// @ts-check
// v70 : réunion de la v69 (stockage plein, séances bornées) et du journal à clé séparée (audit v68).
const { test, expect } = require('@playwright/test');

test.describe('Fusion v70 : journal séparé et protections de stockage', () => {
  test('FV1. quota localStorage à l’enregistrement d’une séance : la séance est durable dans IndexedDB et la dernière copie de sécurité est conservée', async ({ page }) => {
    await page.goto('./#programme');
    await page.evaluate(async () => {
      await window.__STATE_READY;
      localStorage.setItem('vestale-copies-v1', JSON.stringify([{ ts: 1, why: 'auto', n: 0, data: { seances: [] } }]));
      const P = Storage.prototype, orig = P.setItem;
      // localStorage plein : le miroir échoue, mais la transaction IndexedDB reste durable sans jamais détruire la dernière copie.
      P.setItem = function (k, v) { if (k === JOURNAL_LS || k === LS) throw new DOMException('plein', 'QuotaExceededError'); return orig.call(this, k, v); };
    });
    await page.locator('#quicklog').click();
    await page.locator('#f-note').fill('Note FV1');
    await page.locator('#f-save').click();
    await expect(page.locator('.toast').last()).toContainText('Séance enregistrée');
    // La dernière copie de sécurité n'est JAMAIS sacrifiée et la séance survit au rechargement complet (IndexedDB autoritaire).
    expect(await page.evaluate(() => localStorage.getItem('vestale-copies-v1'))).not.toBeNull();
    await page.reload();
    await page.evaluate(() => window.__STATE_READY);
    const r = await page.evaluate(() => ({
      seances: S.seances.map(s => s.note),
      journal: JSON.parse(localStorage.getItem(JOURNAL_LS) || '[]').map(s => s.note),
      etat: (JSON.parse(localStorage.getItem(LS) || '{}').seances || []).map(s => s.note),
    }));
    expect(r.seances).toContain('Note FV1');
    expect(r.journal).toContain('Note FV1');
    expect(r.etat).toContain('Note FV1');
  });

  test('FV2. le journal à clé séparée reste borné à 5000 séances, les plus récentes gardées', async ({ page }) => {
    await page.goto('./#programme');
    await page.evaluate(() => {
      const a = [];
      for (let i = 0; i < 5003; i++) a.push({ id: 'b' + i, ts: 1700000000000 + i * 1000, date: '2026-01-01', piece: 'libre', min: 5, pass: '', bpm: null, feel: 3, note: '' });
      localStorage.setItem(JOURNAL_LS, JSON.stringify(a));
    });
    await page.reload();
    await page.evaluate(() => window.__STATE_READY);
    const r = await page.evaluate(() => ({ n: S.seances.length, newest: S.seances[0].id, oldest: S.seances[S.seances.length - 1].id }));
    expect(r.n).toBe(5000);
    expect(r.newest).toBe('b5002');
    expect(r.oldest).toBe('b3');
    // Une nouvelle séance garde la borne.
    await page.locator('#quicklog').click();
    await page.locator('#f-save').click();
    await expect(page.locator('.toast').last()).toContainText('Séance enregistrée');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem(JOURNAL_LS) || '[]').length)).toBe(5000);
  });

  test('FV3. une sauvegarde d’exercice ne fait pas disparaître la séance notée dans un autre onglet', async ({ browser }) => {
    const ctx = await browser.newContext();
    const pageA = await ctx.newPage();
    const pageB = await ctx.newPage();
    try {
      await pageA.goto('./#programme');
      await pageB.goto('./#programme');
      await pageA.evaluate(() => window.__STATE_READY);
      await pageB.evaluate(() => window.__STATE_READY);
      // Désactiver la resynchronisation sur Onglet B pour prouver la fusion 3 voies depuis un état réellement périmé
      await pageB.evaluate(() => { if (typeof STATE_BC !== 'undefined' && STATE_BC) STATE_BC.onmessage = null; syncFromIDB = async () => false; });
      await pageA.evaluate(async () => {
        await updateJournal(entries => [{ id: 'autre-onglet', ts: Date.now(), date: dkey(new Date()), piece: 'libre', min: 10, pass: '', bpm: null, feel: 3, note: 'autre onglet' }, ...entries]);
      });
      // Prouver qu'Onglet B ignore encore la séance de A avant son saveLocal()
      expect(await pageB.evaluate(() => S.seances.length)).toBe(0);
      const r = await pageB.evaluate(async () => {
        S.solf.les = { sol: 10 };
        const ret = await saveLocal();
        return { ret, etat: (JSON.parse(localStorage.getItem(LS) || '{}').seances || []).map(s => s.id), les: S.solf.les.sol };
      });
      expect(r.ret).toBe(true);
      expect(r.etat).toContain('autre-onglet');
      expect(r.les).toBe(10);
      await pageA.reload();
      await pageA.evaluate(() => window.__STATE_READY);
      expect(await pageA.evaluate(() => [S.seances.some(s => s.id === 'autre-onglet'), S.solf.les.sol])).toEqual([true, 10]);
    } finally {
      await ctx.close();
    }
  });
});
