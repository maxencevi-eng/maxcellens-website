/**
 * Règles communes au navigateur (collecte) et au serveur (calculs).
 * Aucun import ici : ce fichier part aussi dans le JavaScript public.
 */

/**
 * Espaces jamais comptés : admin, galeries clients et Bureau à la carte.
 * `/galeries` (portfolio) et `/animation` (présentation) sont des pages publiques.
 */
const PRIVATE_ROOTS = ['/admin', '/client', '/partage', '/bac', '/api'];

/** Chemin sans paramètres ni barre finale. */
export function normalizePath(path: string | null | undefined): string {
  const clean = (path || '/').split(/[?#]/)[0].replace(/\/+$/, '');
  return clean || '/';
}

export function isPublicPath(path: string | null | undefined): boolean {
  const clean = normalizePath(path).toLowerCase();
  if (PRIVATE_ROOTS.some((root) => clean === root || clean.startsWith(`${root}/`))) return false;
  // Les écrans du Bureau à la carte sont servis sous /animation/…
  return !clean.startsWith('/animation/');
}

/** Événements « custom » : temps passé sur une page, et vraie interaction du visiteur. */
export const LEAVE_EVENT = 'leave';
export const HUMAN_EVENT = 'human';

/** Au-delà, la page était sans doute restée ouverte sans être lue. */
export const MAX_PAGE_SECONDS = 1800;

const USEFUL_ACTIONS = new Set([
  'contact', 'id', 'lien', 'lien interne', 'lien externe', 'menu', 'menu mobile',
  'bouton', 'vidéo galerie', 'photo galerie', 'image galerie',
]);

/** Un clic qui dit quelque chose (« type|détail »), par opposition à un clic dans le vide. */
export function isUsefulAction(elementId: string | null | undefined): boolean {
  const [type, ...detail] = (elementId || '').split('|');
  return USEFUL_ACTIONS.has(type.trim().toLowerCase()) && detail.join('|').trim() !== '';
}
