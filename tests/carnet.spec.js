// @ts-check
// Carnet du prof : cours, consignes, priorité sur la séance du jour, progression calculée, validation, sauvegarde et import.
const { readFile } = require('node:fs/promises');
const { test, expect } = require('@playwright/test');
const { aller } = require('./aller');

// Un mercredi : la séance du jour de 30 minutes est proposée par défaut.
const MERCREDI = new Date('2026-01-07T10:00:00');

/** Note un cours puis ajoute une consigne, au doigt, dans Plus › Carnet du prof. */
async function noterCours(page, { date = '2026-01-07', next = '2026-01-14', notes = 'Poignet trop haut mesure 3' } = {}) {
  await aller(page, 'carnet');
  await page.locator('#pf-date').fill(date);
  if (next) await page.locator('#pf-next').fill(next);
  await page.locator('#pf-notes').fill(notes);
  await page.locator('#pf-save-cours').click();
}
async function ajouterConsigne(page, { piece = 'fontaine', a = '3', b = '6', bpm = '72', asp = ['Doigté', 'Nuances'], t = 'Legato, doigté 1-2-3, piano puis forte' } = {}) {
  await page.locator('#pf-piece').selectOption(piece);
  await page.locator('#pf-a').fill(a);
  await page.locator('#pf-b').fill(b);
  await page.locator('#pf-bpm').fill(bpm);
  for (const x of asp) await page.locator('#pf-asp button', { hasText: x }).click();
  await page.locator('#pf-t').fill(t);
  await page.locator('#pf-add').click();
}
async function exporter(page) {
  await page.goto('./#journal');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#bk-export').click()]);
  return JSON.parse(await readFile(await dl.path(), 'utf8'));
}
async function importer(page, data) {
  await page.goto('./#journal');
  await page.locator('#bk-file').setInputFiles({ name: 'la-vestale.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Import réussi' }).last()).toBeVisible();
}

test.describe('Carnet du prof', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(MERCREDI); });

  test('CP1. un cours et sa consigne se notent au doigt, restent après rechargement et s’affichent sur Aujourd’hui', async ({ page }) => {
    await page.goto('./#programme');
    await expect(page.locator('#pf-today')).toBeHidden();
    await noterCours(page);
    await ajouterConsigne(page);
    const item = page.locator('#pf-list .pf-item');
    await expect(item).toHaveCount(1);
    await expect(item).toContainText('À la claire fontaine');
    await expect(item).toContainText('mesures 3 à 6 · noire = 72 · Doigté, Nuances');
    await expect(item).toContainText('Legato, doigté 1-2-3, piano puis forte');
    await expect(page.locator('#pf-hist')).toContainText('Cours du mercredi 7 janvier');
    await expect(page.locator('#pf-hist')).toContainText('Poignet trop haut mesure 3');
    await page.reload();
    await page.goto('./#programme');
    await expect(page.locator('#pf-today')).toBeVisible();
    await expect(page.locator('#pf-today-list')).toContainText('À la claire fontaine');
    await expect(page.locator('#pf-today-next')).toContainText('mercredi 14 janvier');
    // « Travailler » ouvre le Coach sur la première mesure de la consigne.
    await page.locator('#pf-today-list button[data-pfw]').click();
    await expect(page).toHaveURL(/#coach$/);
    await expect(page.locator('#wk-piece')).toHaveValue('fontaine');
    await expect(page.locator('#wk-pos')).toContainText('3');
  });

  test('CP2. la consigne du prof passe avant le choix automatique ; un nouveau choix manuel reste respecté', async ({ page }) => {
    await page.goto('./#programme');
    // Un ancien choix manuel (Hymne) : la nouvelle consigne du prof le remplace.
    await page.locator('#today-piece').selectOption('hymne');
    await noterCours(page);
    await ajouterConsigne(page);
    await expect(page.locator('.toast', { hasText: 'la consigne du prof passe en premier' })).toBeVisible();
    await page.goto('./#programme');
    await expect(page.locator('#today-piece')).toHaveValue('');
    await expect(page.locator('#today-piece option').first()).toHaveText('Consigne du prof (À la claire fontaine)');
    const blocs = page.locator('#blocks li');
    await expect(blocs.filter({ hasText: 'Consigne du prof' })).toContainText('À la claire fontaine : mesures 3 à 6, vers noire = 72. Legato');
    await expect(blocs.filter({ hasText: 'Consigne du prof' }).locator('.m')).toHaveText('6′');
    await expect(page.locator('#go-seance')).toContainText('30 min');
    // Le programme automatique garde sa forme : 30 minutes en tout.
    expect(await page.evaluate(() => plannedMinutes(blocks()))).toBe(30);
    // L'élève choisit ensuite un autre morceau : son choix est respecté.
    await page.locator('#today-piece').selectOption('hymne');
    await expect(blocs.filter({ hasText: 'Consigne du prof' })).toHaveCount(0);
    expect(await page.evaluate(() => coachFocus())).toBe('hymne');
  });

  test('CP3. technique sans morceau : elle remplace l’échauffement ; formats 15 et 35 minutes : le passage du jour devient la consigne', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page, { piece: '', a: '', b: '', bpm: '60', asp: ['Technique'], t: 'Gamme de Do, deux octaves, mains séparées' });
    await page.goto('./#programme');
    const premier = page.locator('#blocks li').first();
    await expect(premier).toContainText('Technique (consigne du prof)');
    await expect(premier).toContainText('Gamme de Do, deux octaves, mains séparées Noire = 60.');
    await expect(premier.locator('.m')).toHaveText('4′');
    for (const [f, titre] of [['court', 'Un passage'], ['std', 'Passage difficile']]) {
      await page.locator(`#fmt button[data-f="${f}"]`).click();
      await expect(page.locator('#blocks li').filter({ hasText: titre })).toContainText('Consigne du prof : Technique · tempo cible noire = 60. Gamme de Do');
    }
  });

  test('CP4. progression calculée depuis le Coach et les tempos notés ; « prête » puis validée en cours, gardée dans l’historique', async ({ page }) => {
    await page.goto('./#programme');
    // Avant la consigne, des passages déjà joués : ils ne comptent pas.
    await page.evaluate(() => { S.coach.fontaine = { b: { 2: [0, 5, 5, 0] }, c: {} }; saveLocal(); });
    await noterCours(page);
    await ajouterConsigne(page);
    const item = page.locator('#pf-list .pf-item');
    await expect(item).toContainText('pas encore jouée au Coach depuis la consigne');
    await expect(item).toContainText('tempo cible 72 pas encore noté');
    // Travail au Coach et tempo noté au journal, après la consigne.
    await page.evaluate(() => { S.coach.fontaine.b[2] = [0, 7, 8, 0]; S.coach.fontaine.b[3] = [0, 2, 2, 0]; S.rep.fontaine = { stage: 3, bpm: 72 }; saveLocal(); renderProf(); });
    await expect(item).toContainText('4 passages propres sur 5 au Coach depuis la consigne');
    await expect(item).toContainText('tempo noté noire = 72 (cible 72)');
    await expect(item).toContainText('Semble prête : montre-la à ton prof.');
    expect(await page.evaluate(() => S.prof.obj[0].b0)).toEqual([5, 5]);   // seul le point de départ est stocké
    await item.locator('button[data-pfr]').click();
    await expect(item).toContainText('Prêt pour le cours');
    await item.locator('button[data-pfv]').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(0);
    await expect(page.locator('#pf-hist')).toContainText('Acquis le mercredi 7 janvier');
    await expect(page.locator('#pf-bilan')).toContainText('Validé en cours depuis');
    // Plus de consigne ouverte : la séance du jour redevient automatique, sur le morceau du plan (mercredi : Cancan).
    expect(await page.evaluate(() => [profPiece(), coachFocus()])).toEqual([null, 'cancan']);
  });

  test('CP5. export, copie de sécurité et restauration : le carnet suit ; le témoin passe à « à sauvegarder » après une consigne', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page);
    const data = await exporter(page);
    expect(data.data.prof.cours).toHaveLength(1);
    expect(data.data.prof.obj[0]).toMatchObject({ piece: 'fontaine', a: 3, b: 6, bpm: 72, asp: ['doigte', 'nuances'], st: 0 });
    await expect(page.locator('#sync')).toHaveText('sauvegardé aujourd’hui');
    await aller(page, 'carnet');
    await ajouterConsigne(page, { piece: 'hymne', a: '1', b: '2', bpm: '', asp: [], t: 'Main gauche seule' });
    await expect(page.locator('#sync')).toHaveText('à sauvegarder');
    // Suppression d'une consigne : copie de sécurité, puis restauration.
    await page.locator('#pf-list .pf-item', { hasText: 'Hymne' }).locator('button[data-pfd]').click();
    await page.locator('#dlg-ok').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(1);
    await page.goto('./#journal');
    await page.locator('#snap-sel').selectOption({ index: 0 });
    await page.locator('#snap-restore').click();
    await page.locator('#dlg-ok').click();
    await expect(page.locator('.toast', { hasText: 'Copie restaurée' })).toBeVisible();
    expect(await page.evaluate(() => S.prof.obj.map(g => g.piece).sort())).toEqual(['fontaine', 'hymne']);
  });

  test('CP6. import : réunion par identifiant, la version la plus récente l’emporte, rien de ce qui est sur le téléphone n’est perdu', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page);
    const vieux = await exporter(page);
    // Depuis l'export (une heure plus tard) : la consigne est validée en cours et une seconde consigne est ajoutée sur le téléphone.
    await page.clock.setFixedTime(new Date('2026-01-07T11:00:00'));
    await aller(page, 'carnet');
    await page.locator('#pf-list .pf-item button[data-pfv]').click();
    await ajouterConsigne(page, { piece: 'hymne', a: '1', b: '4', bpm: '', asp: [], t: 'Mains ensemble' });
    // Un autre appareil a noté un cours plus ancien, et corrigé plus tard les notes du cours du jour.
    vieux.data.prof.cours.push({ id: 'pautre-1', date: '2025-12-17', next: '', notes: 'Autre appareil', u: 1 });
    vieux.data.prof.cours[0].notes = 'Corrigé sur l’autre appareil';
    vieux.data.prof.cours[0].u = new Date('2026-01-07T12:00:00').getTime();
    await importer(page, vieux);
    await importer(page, vieux);                                                       // deux imports = un seul
    const r = await page.evaluate(() => ({ cours: S.prof.cours.map(c => c.date), obj: S.prof.obj.map(g => [g.piece, g.st]) }));
    expect(r.cours).toEqual(['2026-01-07', '2025-12-17']);
    expect(await page.evaluate(() => S.prof.cours[0].notes)).toBe('Corrigé sur l’autre appareil');   // plus récent : il l'emporte
    expect(r.obj.sort()).toEqual([['fontaine', 2], ['hymne', 0]]);                    // la validation, plus récente, est gardée
    // Une sauvegarde d'une version sans carnet n'y touche pas.
    const ancien = { app: 'la-vestale', version: 1, exported: '2025-12-01T10:00:00.000Z', data: { seances: [] } };
    await importer(page, ancien);
    expect(await page.evaluate(() => [S.prof.cours.length, S.prof.obj.length])).toEqual([2, 2]);
  });

  test('CP7. assainissement : un fichier abîmé ou hostile n’entre pas tel quel, rien ne s’exécute, et un dépassement > 300 consignes est refusé sans perte', async ({ page }) => {
    await page.goto('./#programme');
    // 1. Assainissement XSS / bornes / dates / entrée vide sur un volume valide (≤ 300 consignes : 1 + 298 = 299 valides, 1 vide écartée)
    const bad = { app: 'la-vestale', version: 1, exported: '2026-01-01T00:00:00.000Z', data: { seances: [], prof: {
      cours: [{ id: '<img src=x onerror=alert(1)>', date: '2026-01-01' }, { id: 'pok', date: '2026-01-02', notes: '<b>gras</b>', next: 'demain' }, { id: 'pnodate' }],
      obj: [{ id: 'pg1', piece: 'fontaine', a: 9, b: 2, bpm: 999, asp: ['nuances', 'piratage', 'nuances'], t: '<script>window.PWN=1</script>', st: 7 },
        { id: 'pvide', piece: '', t: '   ' }, ...Array.from({ length: 298 }, (_, i) => ({ id: 'pm' + i, t: 'x' }))] } } };
    await importer(page, bad);
    const r = await page.evaluate(() => ({ cours: S.prof.cours, g: S.prof.obj.find(x => x.id === 'pg1'), n: S.prof.obj.length, vide: S.prof.obj.some(x => x.id === 'pvide'), pwn: window.PWN }));
    expect(r.cours).toEqual([{ id: 'pok', date: '2026-01-02', next: '', notes: '<b>gras</b>', u: 0 }]);
    expect(r.g).toMatchObject({ a: 9, b: 9, bpm: null, asp: ['nuances'], st: 0 });
    expect(r.n).toBe(299);                                                            // 299 valides conservées sans troncature, la vide écartée
    expect(r.vide).toBe(false);
    await aller(page, 'carnet');
    await expect(page.locator('#pf-hist')).toContainText('<b>gras</b>');               // affiché comme du texte
    await expect(page.locator('#pf-list')).toContainText('<script>window.PWN=1</script>');
    expect(await page.evaluate(() => window.PWN)).toBeUndefined();
    expect(r.pwn).toBeUndefined();
    // 2. Dépassement > 300 consignes : refus explicite avant mutation, aucune perte des 299 consignes existantes même après rechargement
    const overflow = { app: 'la-vestale', version: 1, exported: '2026-01-02T00:00:00.000Z', data: { seances: [], prof: {
      cours: [],
      obj: Array.from({ length: 400 }, (_, i) => ({ id: 'pover-' + i, t: 'excédent ' + i })) } } };
    await page.goto('./#journal');
    await page.locator('#bk-file').setInputFiles({ name: 'overflow.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(overflow)) });
    await expect(page.locator('.toast', { hasText: 'plus de 300 consignes' }).last()).toBeVisible();
    await expect(page.locator('#dlg')).toBeHidden();
    await page.reload();
    await page.evaluate(() => window.__STATE_READY);
    const afterReload = await page.evaluate(() => ({ n: S.prof.obj.length, hasPg1: S.prof.obj.some(x => x.id === 'pg1'), hasOver: S.prof.obj.some(x => x.id.startsWith('pover-')) }));
    expect(afterReload).toEqual({ n: 299, hasPg1: true, hasOver: false });
  });

  test('CP8. bilan avant le cours : pratique depuis le cours, consignes, questions ouvertes ; la veille, Aujourd’hui y mène', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page, { date: '2026-01-01', next: '2026-01-08' });
    await ajouterConsigne(page);
    await page.evaluate(() => { S.seances.unshift({ id: 'x1', ts: new Date('2026-01-05T18:00:00').getTime(), date: '2026-01-05', piece: 'fontaine', min: 25, pass: '', bpm: null, feel: 3, note: '' }); saveLocal(); renderProf(); });
    const bilan = page.locator('#pf-bilan');
    await expect(bilan).toContainText('Bilan depuis le cours du jeudi 1 janvier');
    await expect(bilan).toContainText('Pratique : 1 séance notée, 25 min.');
    await expect(bilan).toContainText('À la claire fontaine · mesures 3 à 6 · tempo cible noire = 72 : « Legato, doigté 1-2-3, piano puis forte » — à travailler');
    await expect(bilan).toContainText('À demander');
    await expect(bilan).toContainText('Prochain cours : jeudi 8 janvier.');
    await page.goto('./#programme');
    await expect(page.locator('#pf-today-next')).toContainText('voir le bilan');
    await page.locator('#pf-today-next a').click();
    await expect(page.locator('#v-carnet')).toBeVisible();
  });

  test('CP9. supprimer un cours retire ses consignes, après confirmation et copie de sécurité', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page);
    await page.locator('#pf-hist button[data-pfcd]').click();
    await expect(page.locator('#dlg-t')).toContainText('et sa consigne');
    await page.locator('#dlg-no').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(1);
    await page.locator('#pf-hist button[data-pfcd]').click();
    await page.locator('#dlg-ok').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(0);
    expect(await page.evaluate(() => loadSnaps()[0].data.prof.obj.length)).toBe(1);
  });

  test('CP10. modifier une consigne : le point de départ suit les nouvelles mesures ; saisies invalides refusées', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page, { a: '20', b: '22' });
    await expect(page.locator('.toast', { hasText: 'Ce morceau a 12 mesures dans l’app' })).toBeVisible();
    await page.locator('#pf-a').fill('5'); await page.locator('#pf-b').fill('2'); await page.locator('#pf-add').click();
    await expect(page.locator('.toast', { hasText: 'La dernière mesure doit suivre la première' })).toBeVisible();
    await page.locator('#pf-b').fill('6'); await page.locator('#pf-add').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(1);
    await page.evaluate(() => { S.coach.fontaine = { b: { 7: [0, 4, 4, 0] }, c: {} }; saveLocal(); });
    await page.locator('#pf-list button[data-pfe]').click();
    await expect(page.locator('#pf-form-h')).toHaveText('Modifier la consigne');
    await page.locator('#pf-a').fill('8'); await page.locator('#pf-b').fill('8');
    await page.locator('#pf-add').click();
    await expect(page.locator('#pf-list .pf-item')).toContainText('mesure 8');
    expect(await page.evaluate(() => [S.prof.obj.length, S.prof.obj[0].b0])).toEqual([1, [4, 4]]);
  });
});

test.describe('Carnet du prof : relecture indépendante', () => {
  test.beforeEach(async ({ page }) => { await page.clock.setFixedTime(MERCREDI); });

  test('CR1. un morceau dont l’identifiant a une majuscule (sourireFa) garde sa consigne après rechargement', async ({ page }) => {
    await page.goto('./#programme');
    await noterCours(page);
    await ajouterConsigne(page, { piece: 'sourireFa', a: '2', b: '2', bpm: '', asp: [], t: '' });
    await expect(page.locator('#pf-list .pf-item')).toContainText('Il y a ton sourire — contrôle du Fa♯');
    await page.reload();
    expect(await page.evaluate(() => S.prof.obj.map(g => [g.piece, g.a]))).toEqual([['sourireFa', 2]]);
    expect(await page.evaluate(() => coachFocus())).toBe('sourireFa');
    await page.goto('./#programme');
    await expect(page.locator('#blocks li').first()).toContainText('Échauffement main gauche');   // pas devenue une consigne de technique
    await expect(page.locator('#blocks li').filter({ hasText: 'Consigne du prof' })).toContainText('Il y a ton sourire — contrôle du Fa♯ : mesure 2');
  });

  test('CR2. une consigne validée trop vite se rouvre depuis « Consignes acquises », même sans cours noté', async ({ page }) => {
    await page.goto('./#programme');
    await aller(page, 'carnet');
    await ajouterConsigne(page);                                                        // avant tout cours noté
    await page.locator('#pf-list .pf-item button[data-pfv]').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(0);
    await expect(page.locator('#pf-done .pf-item')).toHaveCount(1);
    await expect(page.locator('#pf-done-n')).toHaveText('1');
    await page.locator('#pf-done button[data-pfr]').click();
    await expect(page.locator('#pf-list .pf-item')).toHaveCount(1);
    await expect(page.locator('#pf-list .pf-item')).toContainText('À travailler');
    // Une consigne acquise peut aussi être supprimée (la limite de 300 reste atteignable).
    await page.locator('#pf-list .pf-item button[data-pfv]').click();
    await page.locator('#pf-done button[data-pfd]').click();
    await page.locator('#dlg-ok').click();
    expect(await page.evaluate(() => S.prof.obj.length)).toBe(0);
  });

  test('CR3. une adresse ou un mot très long ne fait jamais défiler la page de côté (390 px)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('./#programme');
    const long = 'https://www.youtube.com/watch?v=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    await noterCours(page, { notes: long });
    await ajouterConsigne(page, { t: long });
    await ajouterConsigne(page, { piece: '', a: '', b: '', bpm: '', asp: [], t: long });
    for (const v of ['carnet', 'seance', 'programme']) {
      await page.goto('./#' + v);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    }
  });

  test('CR4. dates impossibles refusées à l’import ; modifier une consigne disparue ne prétend pas l’enregistrer', async ({ page }) => {
    await page.goto('./#programme');
    await page.evaluate(() => { S.prof = cleanProf({ cours: [{ id: 'pa', date: '2026-13-45' }, { id: 'pb', date: '2026-02-30' }, { id: 'pc', date: '2026-02-28', next: '2026-02-31' }], obj: [] }); saveLocal(); });
    expect(await page.evaluate(() => S.prof.cours.map(c => [c.id, c.next]))).toEqual([['pc', '']]);
    await aller(page, 'carnet');
    await ajouterConsigne(page);
    await page.locator('#pf-list button[data-pfe]').click();
    await page.evaluate(() => { S.prof.obj = []; });                                  // supprimée ailleurs (import, restauration)
    await page.locator('#pf-add').click();
    await expect(page.locator('.toast', { hasText: 'Cette consigne n’existe plus' })).toBeVisible();
    await expect(page.locator('#pf-form-h')).toHaveText('Ajouter une consigne');
  });
});
