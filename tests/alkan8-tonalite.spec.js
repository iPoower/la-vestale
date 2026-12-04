// @ts-check
// Alkan, Prélude op. 31 n° 8 « La chanson de la folle au bord de la mer » : la♭ mineur, écrit avec 6 bémols à la clé.
// Sources : liste des œuvres (Wikipédia EN, « in A♭ minor ») ; édition Mutopia (Schlesinger, 1847) : \key ef \minor (6 bémols).
// Le test recalcule la tonalité à partir des notes mêmes de l'app, de façon indépendante.
const { test, expect } = require('@playwright/test');

test('T8. op. 31 n° 8 : nommé la♭ mineur, armure de l’édition (6 bémols) gardée ; les notes le confirment', async ({ page }) => {
  await page.goto('./#coach');
  // @ts-ignore
  const r = await page.evaluate(() => { const k = dcKey('alkan8'), bars = workBars('alkan8'), pc = {};
    bars.forEach(b => ['rh', 'lh'].forEach(h => b[h].forEach(e => e[0] && e[0].forEach(m => { pc[m % 12] = (pc[m % 12] || 0) + 1; }))));
    const last = bars[bars.length - 1], fin = last.lh.filter(e => e[0]).pop()[0];
    return { name: k.name, sig: k.sig, note: k.keyNote, pc, fin: [...new Set(fin.map(m => m % 12))].sort((a, b) => a - b), bass: Math.min(...fin) % 12 }; });
  expect(r.name).toBe('La♭ mineur');
  expect(r.sig).toEqual(['Si♭', 'Mi♭', 'La♭', 'Ré♭', 'Sol♭', 'Do♭']);                    // armure de l'édition : 6 bémols, pas de Fa♭
  expect(r.note).toContain('Fa♭');
  // Accord final : La♭ – Do♭ – Mi♭ (classes 8, 11, 3), La♭ à la basse
  expect(r.fin).toEqual([3, 8, 11]);
  expect(r.bass).toBe(8);
  // Sensible de la♭ mineur (Sol♮, classe 7) bien plus fréquente que celle de mi♭ mineur (Ré♮, classe 2) ;
  // tierce de la♭ mineur (Do♭, 11) bien plus fréquente que celle de mi♭ mineur (Sol♭, 6)
  expect(r.pc[7]).toBeGreaterThan(10 * (r.pc[2] || 0) + 1);
  expect(r.pc[11]).toBeGreaterThan(10 * (r.pc[6] || 0) + 1);
  // La leçon « Toutes les tonalités » cite la bonne sensible
  // @ts-ignore
  expect(await page.evaluate(() => SF_LES.find(x => x[0] === 'mineur')[2])).toContain('Sol♮ en La♭ mineur dans l’Alkan');
  await page.goto('./#alkan');
  await expect(page.locator('#ak-cur li', { hasText: 'Armures jusqu’à 7 altérations' })).toContainText('l’édition en écrit 6 à la clé');
});
