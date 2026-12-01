/** Mise en forme des statistiques : tout ce qui transforme une donnée en texte lisible. */
import { supabase } from '../../lib/supabase';

/** Appel d'une route d'admin ; lève une erreur lisible si elle échoue. */
export async function adminFetch<T>(url: string, init: RequestInit = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  if (!token) throw new Error('Non connecté');
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const res = await fetch(url, { ...init, headers });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json?.error || `Erreur ${res.status}`);
  return json as T;
}

export const formatNumber = (value: number) => value.toLocaleString('fr-FR');

export function formatDuration(seconds: number | null): string {
  if (seconds === null) return '—';
  if (seconds < 60) return `${seconds} s`;
  const rest = seconds % 60;
  return `${Math.floor(seconds / 60)} min${rest ? ` ${rest} s` : ''}`;
}

/** Jour « AAAA-MM-JJ », sans décalage de fuseau. */
export function formatDay(day: string, long = false): string {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    day: 'numeric',
    month: long ? 'long' : 'short',
    ...(long ? { weekday: 'long' } : {}),
  });
}

export function formatMonth(month: string): string {
  const label = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
  return capitalize(label);
}

export function formatCountry(code: string): string {
  if (!code) return 'Pays inconnu';
  try {
    return new Intl.DisplayNames(['fr'], { type: 'region' }).of(code) || code;
  } catch {
    return code;
  }
}

/** Les villes sont enregistrées encodées (« Saint-%C3%89tienne »). */
export function formatCity(city: string): string {
  if (!city) return 'Ville inconnue';
  try {
    return decodeURIComponent(city.replace(/\+/g, ' '));
  } catch {
    return city;
  }
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

const PAGES: Record<string, string> = {
  '/': 'Accueil',
  '/realisation': 'Réalisation',
  '/evenement': 'Événement',
  '/view': 'Page vitrine',
  '/mentions-legales': 'Mentions légales',
  '/politique-de-confidentialite': 'Politique de confidentialité',
};

/** Nom précis d'une page : « /galeries/mariage-lea » devient « Galeries › Mariage lea ». */
export function formatPage(path: string): string {
  if (PAGES[path]) return PAGES[path];
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return capitalize(decodeURIComponent(part).replace(/-/g, ' '));
      } catch {
        return part;
      }
    })
    .join(' › ');
}

const ACTIONS: Record<string, string> = {
  id: 'Clic',
  lien: 'Lien',
  'lien interne': 'Lien du site',
  'lien externe': 'Lien vers un autre site',
  bouton: 'Bouton',
  menu: 'Menu',
  'menu mobile': 'Menu mobile',
  'image galerie': 'Photo',
  'photo galerie': 'Photo',
  'vidéo galerie': 'Vidéo',
};

/** « lien externe|Instagram » devient « Instagram » (Lien vers un autre site). */
export function formatAction(element: string): { label: string; type: string } {
  const [type, ...detail] = element.split('|');
  return { label: detail.join(' › ').trim(), type: ACTIONS[type.trim().toLowerCase()] ?? capitalize(type) };
}
