// @ts-check
// Le morceau de la séance suit le plan du jour (lundi Fontaine, mardi Hymne, mercredi Cancan…) : un test qui travaille
// l'Hymne sans le choisir doit fixer le jour, sinon il dépend du jour où la suite tourne.
// unMardi : le navigateur se croit un mardi (plan : Hymne à la joie). L'heure avance normalement, les minuteurs aussi
// (setSystemTime sans clock.install). Un clock.setFixedTime posé ensuite par le test l'emporte.
// hymneChoisi : l'Hymne choisi à la main dans « Morceau de ta séance du jour », quel que soit le jour (gardé au rechargement).
const MARDI = new Date('2026-12-08T10:00:00');
/** @param {import('@playwright/test').Page} page */
const unMardi = page => page.clock.setSystemTime(MARDI);
/** @param {import('@playwright/test').Page} page */
const hymneChoisi = page => page.addInitScript(() => {
  if (!localStorage.getItem('vestale-studio-v1')) localStorage.setItem('vestale-studio-v1', JSON.stringify({ meta: { focus: 'hymne' } }));
});
module.exports = { MARDI, unMardi, hymneChoisi };
