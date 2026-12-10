// @ts-check
// v70 : réunion de la v69 (stockage plein, séances bornées) et du journal à clé séparée (audit v68).
const { test, expect } = require('@playwright/test');

test.describe('Fusion v70 : journal séparé et protections de stockage', () => {
  test('FV1. stockage plein à l’enregistrement d’une séance : les copies cèdent la place, la séance est gardée', async ({ page }) => {
    await page.goto('./#programme');
    await page.evaluate(() => {
      localStorage.setItem('vestale-copies-v1', JSON.stringify([{ ts: 1, why: 'auto', data: { seances: [] } }]));
      const P = Storage.prototype, orig = P.setItem;
      // Le journal ne s'écrit qu'une fois les copies de sécurité libérées, comme sur un téléphone plein.
      P.setItem = function (k, v) { if (k === JOURNAL_LS && this.getItem('vestale-copies-v1') !== null) throw new DOMException('plein', 'QuotaExceededError'); return orig.call(this, k, v); };
    });
    await page.locator('#quicklog').click();
    await page.locator('#f-note').fill('Note FV1');
    await page.locator('#f-save').click();
    await expect(page.locator('.toast').last()).toContainText('Séance enregistrée');
    const r = await page.evaluate(() => ({
      journal: JSON.parse(localStorage.getItem(JOURNAL_LS) || '[]').map(s => s.note),
      etat: (JSON.parse(localStorage.getItem(LS) || '{}').seances || []).map(s => s.note),
      copies: localStorage.getItem('vestale-copies-v1'),
    }));
    expect(r.journal).toContain('Note FV1');
    expect(r.etat).toContain('Note FV1');
    expect(r.copies).toBeNull();
  });

  test('FV2. le journal à clé séparée reste borné à 5000 séances, les plus récentes gardées', async ({ page }) => {
    await page.goto('./#programme');
    await page.evaluate(() => {
      const a = [];
      for (let i = 0; i < 5003; i++) a.push({ id: 'b' + i, ts: 1700000000000 + i * 1000, date: '2026-01-01', piece: 'libre', min: 5, pass: '', bpm: null, feel: 3, note: '' });
      localStorage.setItem(JOURNAL_LS, JSON.stringify(a));
    });
    await page.reload();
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

  test('FV3. une sauvegarde d’exercice ne fait pas disparaître la séance notée dans un autre onglet', async ({ page }) => {
    await page.goto('./#programme');
    const r = await page.evaluate(() => {
      // Un autre onglet a noté une séance dans le journal : ce onglet-ci ne l'a pas encore lue.
      const other = [{ id: 'autre-onglet', ts: Date.now(), date: dkey(new Date()), piece: 'libre', min: 10, pass: '', bpm: null, feel: 3, note: 'autre onglet' }];
      localStorage.setItem(JOURNAL_LS, JSON.stringify(other));
      const ret = saveLocal();
      return { ret, etat: (JSON.parse(localStorage.getItem(LS) || '{}').seances || []).map(s => s.id) };
    });
    expect(r.ret).toBe(true);
    expect(r.etat).toContain('autre-onglet');
  });
});
