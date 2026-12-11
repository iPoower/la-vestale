// @ts-check
// Alkan, lot 1 : répertoire de A à Z (catalogue, recherche, filtres, tri, statut sur l'appareil), cartes « Son enfance »,
// « Les Esquisses op. 63 » et « Enregistrements de référence », quiz « Alkan : vie et œuvres ». Données de test fictives.
const { test, expect } = require('@playwright/test');
const { readFile } = require('fs/promises');
const { attendreStable } = require('./stable');

// Numéros d'opus de la liste de référence (Wikipédia EN, « List of compositions by Charles-Valentin Alkan ») ;
// l'op. 8 renvoie aux « 12 morceaux caractéristiques », republiés complets en op. 74.
const OPUS = [1, 2, 3, 4, 5, 10, 12, 13, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 29, 30, 31, 32, 33, 34, 35, 37, 38, 39, 40, 41, 42, 45, 46, 47,
  50, 51, 52, 53, 54, 55, 57, 60, 61, 63, 64, 65, 66, 67, 69, 70, 72, 74, 75, 76];
const items = page => page.locator('#ak-rep > li[data-akw]');
const ids = page => items(page).evaluateAll(ls => ls.map(l => l.getAttribute('data-akw')));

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

test('AR1. catalogue complet et cohérent : opus 1 à 76, œuvres sans opus et perdues, liens IMSLP bien formés, difficulté toujours justifiée', async ({ page }) => {
  await page.goto('./#alkan');
  // @ts-ignore
  const W = await page.evaluate(() => AK_WORKS);
  expect(W.length).toBe(109);
  expect(new Set(W.map(w => w.id)).size).toBe(W.length);                          // identifiants uniques
  const ops = new Set(W.filter(w => w.op).map(w => parseInt(w.op, 10)));
  for (const n of OPUS) expect(ops.has(n), `op. ${n}`).toBe(true);
  expect([...ops].every(n => OPUS.includes(n))).toBe(true);                         // aucun opus inventé
  expect(W.filter(w => !w.op).length).toBeGreaterThan(40);                          // œuvres sans numéro d'opus
  expect(W.filter(w => w.x).length).toBe(9);                                        // œuvres perdues
  for (const w of W) {
    const y = +(String(w.y).match(/1[89]\d\d/) || [0])[0];
    expect(y >= 1828 && y <= 1881, `${w.id} ${w.y}`).toBe(true);
    if (w.d != null) {                                                              // difficulté : piano seulement, toujours avec sa raison
      expect([1, 2, 3, 4, 5]).toContain(w.d);
      expect(w.w, w.id).toBeTruthy();
      expect(w.i.some(i => i === 'piano' || i === 'piano4'), w.id).toBe(true);
    }
    if (w.x) expect(w.im, w.id).toBeUndefined();                                    // œuvre perdue : pas de partition
  }
  expect(W.find(w => w.t === 'Le Chemin de fer')).toMatchObject({ op: '27', y: '1844' });
  expect(W.find(w => w.id === 'op27a')).toMatchObject({ op: '27', t: 'Marche triomphale' });   // op. 27 en double
  expect(W.find(w => w.id === 'op63')).toMatchObject({ y: '1861', d: 2 });
  await expect(items(page)).toHaveCount(109);
  const hrefs = await page.locator('#ak-rep a[href*="imslp.org"]').evaluateAll(as => as.map(a => a.getAttribute('href')));
  expect(hrefs.length).toBe(93);
  for (const h of hrefs) expect(h).toMatch(/^https:\/\/imslp\.org\/wiki\/[^ ]+_\(Alkan%2C_Charles-Valentin\)$/);
  await expect(page.locator('li[data-akw="op63"] a')).toHaveAttribute('href', 'https://imslp.org/wiki/Esquisses%2C_Op.63_(Alkan%2C_Charles-Valentin)');
  await expect(page.locator('li[data-akw="op63"] a')).toHaveAttribute('target', '_blank');
  await expect(page.locator('li[data-akw="op27b"]')).toContainText('indicatif, à valider avec ton prof');
  await expect(page.locator('li[data-akw="op1"]')).toContainText('Difficulté non estimée');
  await expect(page.locator('li[data-akw="lost-symphonie"]')).toContainText('œuvre perdue');
  await expect(page.locator('li[data-akw="lost-symphonie"] select')).toHaveCount(0);   // pas de statut pour une œuvre perdue
  await expect(page.locator('#ak-rep-n')).toHaveText('109 œuvres');
});

test('AR2. recherche, filtres et tri : genre, instrument, difficulté, de A à Z, par année', async ({ page }) => {
  await page.goto('./#alkan');
  await page.locator('#ak-q').fill('chemin de fer');
  await expect(page.locator('li[data-akw="op27b"]')).toBeVisible();
  await page.locator('#ak-q').fill('esquisses 1861');
  await expect(items(page)).toHaveCount(1);
  await page.locator('#ak-q').fill('xyzzy');
  await expect(items(page)).toHaveCount(0);
  await expect(page.locator('#ak-rep')).toContainText('Aucune œuvre ne correspond');
  await page.locator('#ak-q').fill('');
  await page.locator('#ak-fi').selectOption('pedalier');
  const ped = await items(page).count();
  expect(ped).toBeGreaterThan(5);
  for (const t of await items(page).evaluateAll(ls => ls.map(l => l.querySelector('p.muted').textContent))) expect(t).toContain('Piano-pédalier');
  await expect(page.locator('#ak-rep-c')).toHaveText(`${ped} œuvres affichées`);
  await page.locator('#ak-fi').selectOption('');
  await page.locator('#ak-fg').selectOption('etude');
  await page.locator('#ak-fd').selectOption('5');
  expect((await ids(page)).sort()).toEqual(['op35', 'op39', 'op76']);
  await expect(items(page).locator('.ak-d').first()).toHaveText('★★★★★');
  await page.locator('#ak-fg').selectOption('');
  await page.locator('#ak-fd').selectOption('0');                                   // non estimée
  const sans = await ids(page);
  for (const id of ['op27b', 'op63', 'op31', 'op39']) expect(sans).not.toContain(id);
  for (const id of ['op54', 'wo-melodies', 'lost-journee']) expect(sans).not.toContain(id);   // pédalier, voix, perdue : pas concernés
  expect(sans).toContain('op1');
  await page.locator('#ak-fd').selectOption('');
  await page.locator('#ak-sort').selectOption('az');
  const az = await items(page).locator('.ak-h b').allTextContents();
  const cle = s => s.replace(/^[«»"\s]+/, '').replace(/^\d+\s+/, '');
  expect(az.map(cle)).toEqual([...az.map(cle)].sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' })));
  await page.locator('#ak-sort').selectOption('y');
  await expect(items(page).first()).toHaveAttribute('data-akw', 'op1');              // 1828 : son opus 1
  await expect(items(page).first().locator('.ak-s')).toHaveText('op. 1 · 1828');
});

test('AR3. mon statut : gardé sur l’appareil, filtrable, exporté, fusionné à l’import (le plus récent gagne), statut corrompu rejeté', async ({ page }) => {
  await page.goto('./#alkan');
  await page.locator('select[data-akst="op63"]').selectOption('travail');
  await page.locator('select[data-akst="op27b"]').selectOption('objectif');
  await expect(page.locator('li[data-akw="op63"]')).toHaveClass(/\bst\b/);
  await expect(page.locator('#ak-rep-c')).toContainText('2 avec ton statut');
  await page.reload();
  await expect(page.locator('select[data-akst="op63"]')).toHaveValue('travail');
  await page.locator('#ak-fs').selectOption('objectif');
  expect(await ids(page)).toEqual(['op27b']);
  await page.locator('#ak-fs').selectOption('none');
  await expect(items(page)).toHaveCount(107);                                       // 109 œuvres moins les 2 avec un statut
  await page.locator('#ak-fs').selectOption('');
  await page.locator('select[data-akst="op27b"]').selectOption('');                  // « Mon statut… » efface le statut
  await expect(page.locator('li[data-akw="op27b"]')).not.toHaveClass(/\bst\b/);
  await expect(page.locator('#ak-rep-c')).toContainText('1 avec ton statut');
  // @ts-ignore
  const avec = () => page.evaluate(() => Object.keys(S.ak).filter(k => S.ak[k].s).sort());
  expect(await avec()).toEqual(['op63']);
  // @ts-ignore
  expect(await page.evaluate(() => S.ak.op27b.s)).toBe('');                         // effacement daté, gardé pour l'import

  // Export : le statut et l'effacement sont dans la sauvegarde
  const data = await exporter(page);
  expect(data.data.ak.op63.s).toBe('travail');
  expect(data.data.ak.op27b.s).toBe('');
  const u = data.data.ak.op63.u, ue = data.data.ak.op27b.u;

  // Import : le plus récent gagne (effacement compris) ; statut inconnu, œuvre inconnue ou forme corrompue rejetés
  data.data.ak = {
    op63: { s: 'ecoutee', u: u - 1000 },                                            // plus ancien : ignoré
    op27b: { s: 'objectif', u: ue - 1000 },                                         // plus ancien que l'effacement : ignoré
    op39: { s: 'objectif', u: u + 1000 },                                           // nouveau : pris
    op31: { s: 'pirate', u: u + 1000 },                                             // statut inconnu : rejeté
    'inconnue': { s: 'travail', u: u + 1000 },                                      // œuvre inconnue : rejetée
    op1: 'objectif',                                                                // forme corrompue : rejetée
  };
  await importer(page, data);
  expect(await avec()).toEqual(['op39', 'op63']);
  // @ts-ignore
  const ak = await page.evaluate(() => S.ak);
  expect(ak.op63.s).toBe('travail');
  expect(ak.op39.s).toBe('objectif');
  expect(ak.op27b.s).toBe('');
  for (const k of ['op31', 'inconnue', 'op1']) expect(ak[k]).toBeUndefined();
  // Rechargement depuis le stockage : nettoyage sur l'état IndexedDB courant ET lors de la migration localStorage
  // @ts-ignore
  await page.evaluate(async () => {
    await window.__STATE_READY;
    await STATE_QUEUE;
    const db = await openStateDB();
    await new Promise((res, rej) => {
      const tx = db.transaction(['state'], 'readwrite');
      const st = tx.objectStore('state');
      st.get('current').onsuccess = e => {
        const cur = e.target.result || emptyDefaultState();
        cur.ak = { op1: { s: 'travail', u: 1 }, op2: { s: 1 }, x: null };
        st.put(cur, 'current');
      };
      tx.oncomplete = () => res();
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  });
  await page.reload();
  // @ts-ignore
  await page.evaluate(() => window.__STATE_READY);
  // @ts-ignore
  expect(await page.evaluate(() => Object.keys(S.ak).sort())).toEqual(['op1']);
  // @ts-ignore
  await page.evaluate(async () => {
    await window.__STATE_READY;
    await STATE_QUEUE;
    if (typeof STATE_DB !== 'undefined' && STATE_DB) { try { STATE_DB.close(); STATE_DB = null; } catch (e) {} }
    await new Promise(res => { const r = indexedDB.deleteDatabase('la-vestale-state'); r.onsuccess = r.onerror = () => res(); });
    const j = JSON.parse(localStorage.getItem(LS) || '{}');
    j.ak = { op1: { s: 'travail', u: 1 }, op2: { s: 1 }, x: null };
    localStorage.setItem(LS, JSON.stringify(j));
  });
  await page.reload();
  // @ts-ignore
  await page.evaluate(() => window.__STATE_READY);
  // @ts-ignore
  expect(await page.evaluate(() => Object.keys(S.ak).sort())).toEqual(['op1']);
});

test('AR4. cartes « Son enfance », « Les Esquisses op. 63 » et « Enregistrements de référence » : faits datés et liens', async ({ page }) => {
  await page.goto('./#alkan');
  const enfance = page.locator('#ak-child');
  for (const t of ['Charles-Valentin Morhange', '30 novembre 1813', 'rue de Braque', 'Marais', 'Metz', 'Alkan Morhange', 'six enfants', 'Céleste', 'Napoléon',
    '3 juillet 1819', 'Joseph Zimmerman', 'Bizet', 'Franck', 'Gounod', 'solfège à 7 ans', '1824', '1827', '1834', '1828', 'Le Chemin de fer', '1844'])
    await expect(enfance).toContainText(t);
  await expect(enfance).not.toContainText('1820');                                  // prix de solfège : « à 7 ans », l'année n'est pas confirmée
  const esq = page.locator('#ak-esq');
  for (const t of ['49 pièces', '1861', 'N° 4, Les Cloches', 'N° 18, Liedchen', 'N° 23, L’Homme aux sabots', 'N° 24, Contredanse', 'Niveau à valider avec ton prof'])
    await expect(esq).toContainText(t);
  await expect(esq.locator('a')).toHaveAttribute('href', 'https://imslp.org/wiki/Esquisses,_Op.63_(Alkan,_Charles-Valentin)');
  const rec = page.locator('#ak-rec');
  for (const t of ['Mark Viner', 'Piano Classics', 'Vol. 6', 'PCL10275', 'décembre 2023', 'Le Chemin de fer', 'Toccatina op. 75', 'PCL10358', 'PCL10185', 'Texte seulement'])
    await expect(rec).toContainText(t);
  await expect(page.locator('#v-alkan audio, #v-alkan source')).toHaveCount(0);      // aucun enregistrement protégé dans l'app
});

test('AR5. quiz « Alkan : vie et œuvres » : chapitre à part de 13 questions ; le chapitre Alkan et son seuil ne changent pas', async ({ page }) => {
  await page.goto('./#alkan');
  // @ts-ignore
  expect(await page.evaluate(() => [SF_CULT.length, SF_CULT.find(c => c[0] === 'calkan')[3].length, SF_CULT.find(c => c[0] === 'calkan2')[3].length])).toEqual([10, 6, 13]);
  await page.locator('#ak-quiz2').click();
  await attendreStable(page);
  await expect(page.locator('#v-solfege')).toBeVisible();
  await expect(page.locator('#sf-title')).toHaveText('Culture · Alkan : vie et œuvres');
  await expect(page.locator('#sf-clock')).toHaveText('Question 1/13');
  const seen = new Set();
  for (let i = 0; i < 13; i++) {
    await expect(page.locator('#sf-ans button:not([disabled])')).toHaveCount(4);
    seen.add(await page.locator('#sf-q').textContent());
    // @ts-ignore
    const a = await page.evaluate(() => SF.cur.ans);
    await page.locator(`#sf-ans button[data-i="${i < 2 ? (a + 1) % 4 : a}"]`).click();   // 2 erreurs, 11 justes
  }
  expect(seen.size).toBe(13);                                                       // les 13 questions, sans répétition
  await expect(page.locator('#sf-sum')).toContainText('11 justes, 2 erreurs');
  await expect(page.locator('#sf-sum')).toContainText('Chapitre acquis ✓');
  await expect(page.locator('#sf-cult details[data-id="calkan2"] summary')).toContainText('✓ 11/13');
  await expect(page.locator('#sf-cult details[data-id="calkan"] summary')).not.toContainText('✓');   // l'autre chapitre Alkan n'est pas touché
});

test('AR6. format iPhone : cartes lisibles, filtres sur deux colonnes, aucun débordement horizontal', async ({ page }) => {
  await page.goto('./#alkan');
  await expect(items(page)).toHaveCount(109);
  for (const sel of ['#ak-child', '#ak-rep-card', '#ak-esq', '#ak-rec']) await expect(page.locator(sel)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  const larg = await page.locator('#ak-rep-card').evaluate(c => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('li, select, input, a, p')].every(e => e.getBoundingClientRect().right <= r.right + 1); });
  expect(larg).toBe(true);
  const [a, b] = await page.locator('#ak-fg, #ak-fi').evaluateAll(s => s.map(x => Math.round(x.getBoundingClientRect().top)));
  expect(a).toBe(b);                                                                 // deux filtres par ligne
  for (const h of await page.locator('#ak-rep select, #ak-q, .ak-f select').evaluateAll(s => s.map(x => x.getBoundingClientRect().height))) expect(h).toBeGreaterThanOrEqual(44);
});

test('AR7. copie de sécurité et restauration : les statuts reviennent ; sans statut, la signature de sauvegarde reste celle de la v73', async ({ page }) => {
  await page.goto('./#alkan');
  // Sans statut Alkan : même signature qu'une sauvegarde de la v73 (pas de fausse alerte « à sauvegarder » après la mise à jour)
  // Signature calculée comme en v73 : même normalisation, sans la clé « ak » qui n'existait pas.
  const memeQueV73 = () => page.evaluate(() => {
    // @ts-ignore
    const d = backupContent(), n = { ...cleanData(d), settings: d.settings }; delete n.ak;
    // @ts-ignore
    const json = JSON.stringify(n, (_, v) => isObj(v) ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
    let h = 2166136261; for (let i = 0; i < json.length; i++) h = Math.imul(h ^ json.charCodeAt(i), 16777619);
    // @ts-ignore
    return backupSignature(d) === json.length + ':' + (h >>> 0).toString(16);
  });
  expect(await memeQueV73()).toBe(true);
  await page.locator('select[data-akst="op63"]').selectOption('travail');
  expect(await memeQueV73()).toBe(false);                                           // avec un statut : la sauvegarde change bien
  // Des statuts seuls suffisent à faire une copie de sécurité
  // @ts-ignore
  expect(await page.evaluate(() => { const ok = snapshot('suppression'); renderSnaps(); return ok; })).toBeTruthy();
  await page.locator('select[data-akst="op63"]').selectOption('ecoutee');
  await page.goto('./#journal');
  await page.locator('#snap-sel').selectOption({ index: 0 });
  await expect(page.locator('#snap-sel option').first()).toContainText('avant suppression');
  await page.locator('#snap-restore').click();
  await expect(page.locator('#dlg')).toBeVisible();
  await page.locator('#dlg-ok').click();
  await expect(page.locator('.toast', { hasText: 'Copie restaurée' }).last()).toBeVisible();
  // @ts-ignore
  expect(await page.evaluate(() => S.ak.op63.s)).toBe('travail');
  await page.goto('./#alkan');
  await expect(page.locator('select[data-akst="op63"]')).toHaveValue('travail');
});
