// @ts-check
// Séance guidée et liens « Ouvrir » : après une action qui change d'onglet (« Commencer ma séance », « Suivant », « Ouvrir »,
// liens du programme), la page et la barre de séance bougent encore un peu plus tard. Le changement d'onglet (au hashchange)
// affiche ou masque les sous-onglets et remet la page en haut ; puis le défilement vers la carte utile part à +60/+120 ms.
// Un clic visé pendant ce temps tombe à côté (échecs intermittents sous WebKit, surtout sous charge).
// attendreStable attend que l'onglet affiché soit celui de l'adresse, puis que la barre et la page ne bougent plus pendant 400 ms,
// ce qui couvre la plus longue chaîne de minuteurs (60 + 120 + 30 ms). Comme une personne qui regarde avant de toucher.
// Ne pas utiliser avec une horloge figée (clock.pauseAt) : les minuteurs n'y avancent pas.
const { expect } = require('@playwright/test');

/** @param {import('@playwright/test').Page} page */
async function attendreStable(page) {
  await expect.poll(() => page.evaluate(() => new Promise(res => {
    const pos = () => {
      const b = document.getElementById('run-bar');
      return [scrollY, b && !b.hidden ? Math.round(b.getBoundingClientRect().top) : -1].join('/');
    };
    const vue = 'v-' + (location.hash.slice(1) || 'seance'), on = document.querySelector('.view.on');
    const a = pos();
    setTimeout(() => res(!on || on.id === vue || !document.getElementById(vue) ? (pos() === a ? 'stable' : 'bouge') : 'onglet en cours'), 400);
  })), { intervals: [0], timeout: 8000 }).toBe('stable');
}

module.exports = { attendreStable };
