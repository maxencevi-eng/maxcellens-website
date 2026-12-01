/**
 * Calcul unique des statistiques : écran principal, /view, historique et Bernard.
 * Toute règle (qui compte, ce qu'est une page vue…) se change ici, et seulement ici.
 *
 * Une visite appartient à la période où elle commence : les jours s'additionnent
 * donc exactement pour donner le total.
 */
import { hashedIpList, parseIpFilter } from './analytics';
import { isLikelyBot, isLikelyDatacenterIp } from './bot-detection';
import type { Range } from './analyticsPeriod';
import { parisDay } from './analyticsPeriod';
import {
  HUMAN_EVENT, LEAVE_EVENT, MAX_PAGE_SECONDS, isPublicPath, isUsefulAction, normalizePath,
} from './analyticsShared';

/** Sans interaction connue, une visite plus courte n'est pas comptée. */
const MIN_DURATION_MS = 1500;
/** Supabase coupe une réponse à 1000 lignes : tout est lu page par page. */
export const PAGE_SIZE = 1000;
/** Nombre de sessions demandées à la fois (longueur de l'adresse). */
const BATCH = 100;
const PARALLEL = 5;

export type SessionRow = {
  id: string;
  session_id: string;
  created_at: string;
  ip_hash?: string | null;
  ip?: string | null;
  user_agent?: string | null;
  is_bot?: boolean | null;
  is_authenticated?: boolean | null;
  country?: string | null;
  city?: string | null;
  referrer?: string | null;
};

export type EventRow = {
  session_id: string;
  event_type: string;
  path: string | null;
  element_id: string | null;
  duration?: number | null;
  created_at: string;
};

export type StatsFilter = {
  excludeBots: boolean;
  excludeHashes: string[];
  includeHashes: string[] | null;
};

export type Dataset = { sessions: SessionRow[]; events: Map<string, EventRow[]> };
export type ContactKind = 'form' | 'email' | 'phone';
export type Visit = {
  session: SessionRow;
  /** Personne estimée : l'empreinte de l'adresse IP. */
  visitor: string;
  durationMs: number;
  views: { path: string; seconds: number }[];
  clicks: { path: string; element: string }[];
  contacts: Set<ContactKind>;
};

/* ── Lecture ──────────────────────────────────────────────────────────── */

type Answer<Row> = { data: Row[] | null; error: { message: string } | null };

/** Toutes les lignes d'une requête, page par page. Une erreur arrête tout : jamais un total partiel. */
export async function readAll<Row>(page: (from: number, to: number) => PromiseLike<Answer<Row>>): Promise<Row[]> {
  const rows: Row[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...(data ?? []));
    if ((data ?? []).length < PAGE_SIZE) return rows;
  }
}

export function chunks<T>(items: T[], size = BATCH): T[][] {
  const out: T[][] = [];
  for (let at = 0; at < items.length; at += size) out.push(items.slice(at, at + size));
  return out;
}

export async function readSetting(db: any, key: string): Promise<string | null> {
  const { data, error } = await db.from('site_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.value ?? null;
}

export async function readFilter(db: any): Promise<StatsFilter> {
  const [ips, bots] = await Promise.all([
    readSetting(db, 'analytics_ip_filter'),
    readSetting(db, 'analytics_exclude_bots'),
  ]);
  const parsed = parseIpFilter(ips);
  return {
    excludeBots: bots !== 'false' && bots !== '0',
    excludeHashes: [...hashedIpList(parsed.exclude ?? []), ...(parsed.excludeHashes ?? [])].filter(Boolean),
    includeHashes: parsed.include?.length ? hashedIpList(parsed.include) : null,
  };
}

/** Les visites commencées dans la période, avec tous leurs événements. */
export async function loadDataset(db: any, range: Range): Promise<Dataset> {
  const sessions = await readAll<SessionRow>((from, to) =>
    db
      .from('analytics_sessions')
      .select('id, session_id, created_at, ip_hash, ip, user_agent, is_bot, is_authenticated, country, city, referrer')
      .gte('created_at', range.since)
      .lt('created_at', range.until)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const events = new Map<string, EventRow[]>();
  for (const group of chunks(chunks(sessions.map((s) => s.session_id)), PARALLEL)) {
    const answers = await Promise.all(
      group.map((ids) =>
        readAll<EventRow>((from, to) =>
          db
            .from('analytics_events')
            .select('session_id, event_type, path, element_id, duration, created_at')
            .in('session_id', ids)
            .order('id', { ascending: true })
            .range(from, to),
        ),
      ),
    );
    for (const row of answers.flat()) {
      const known = events.get(row.session_id);
      if (known) known.push(row);
      else events.set(row.session_id, [row]);
    }
  }
  for (const list of events.values()) list.sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  return { sessions, events };
}

export function sliceDataset(data: Dataset, range: Range): Dataset {
  const since = Date.parse(range.since);
  const until = Date.parse(range.until);
  return {
    events: data.events,
    sessions: data.sessions.filter((s) => {
      const at = Date.parse(s.created_at);
      return at >= since && at < until;
    }),
  };
}

/** D'anciennes purges ont effacé des événements sans leur visite : ces périodes sont sous-évaluées. */
export function hasLostEvents({ sessions, events }: Dataset): boolean {
  return sessions.filter((s) => !events.has(s.session_id)).length > sessions.length * 0.02;
}

/** Vrai s'il reste des visites plus anciennes : les purges par date n'ont pas touché la période. */
export async function hasOlderSessions(db: any, since: string): Promise<boolean> {
  const { data, error } = await db.from('analytics_sessions').select('id').lt('created_at', since).limit(1);
  if (error) throw new Error(error.message);
  return (data ?? []).length > 0;
}

/* ── Qui compte ───────────────────────────────────────────────────────── */

/**
 * Robot connu. Le verdict enregistré à l'époque ne sert que s'il est impossible
 * de le refaire : les règles ont été corrigées depuis.
 */
export function isBotSession(session: Pick<SessionRow, 'user_agent' | 'ip' | 'is_bot'>): boolean {
  if (isLikelyBot(session.user_agent) || isLikelyDatacenterIp(session.ip)) return true;
  return session.is_bot === true && !(session.user_agent && session.ip);
}

const CONTACTS: [RegExp, ContactKind][] = [
  [/^contact\|formulaire$/i, 'form'],
  [/^(contact\|email$|lien externe\|email( —|$)|mailto:)/i, 'email'],
  // Les anciens clics sur le téléphone étaient des « liens externes » nommés par le numéro.
  [/^(contact\|téléphone$|lien externe\|\s*\+?[\d\s.]{8,}$|tel:)/i, 'phone'],
];

export function contactKind(elementId: string | null | undefined): ContactKind | null {
  return CONTACTS.find(([pattern]) => pattern.test(elementId ?? ''))?.[1] ?? null;
}

export function buildVisits({ sessions, events }: Dataset, filter: StatsFilter): Visit[] {
  const visits: Visit[] = [];
  const excluded = new Set(filter.excludeHashes);
  for (const session of sessions) {
    if (session.is_authenticated === true) continue;
    if (session.ip_hash && excluded.has(session.ip_hash)) continue;
    if (filter.includeHashes && !(session.ip_hash && filter.includeHashes.includes(session.ip_hash))) continue;

    const rows = (events.get(session.session_id) ?? []).filter((e) => isPublicPath(e.path));
    if (!rows.length) continue;
    const durationMs = Date.parse(rows[rows.length - 1].created_at) - Date.parse(rows[0].created_at);
    if (filter.excludeBots) {
      if (isBotSession(session)) continue;
      const interacted = rows.some((e) => e.event_type === 'custom' && e.element_id === HUMAN_EVENT);
      if (!interacted && durationMs < MIN_DURATION_MS) continue;
    }

    const visit: Visit = {
      session,
      visitor: session.ip_hash ?? session.session_id,
      durationMs,
      views: [],
      clicks: [],
      contacts: new Set(),
    };
    for (const event of rows) {
      const path = normalizePath(event.path);
      const timed = event.duration != null;
      const isView = event.event_type === 'pageview';
      if (isView && !timed) {
        visit.views.push({ path, seconds: 0 });
      } else if (isView || (event.event_type === 'custom' && event.element_id === LEAVE_EVENT)) {
        // Départ. Avant la correction, il était enregistré comme une page vue avec une durée.
        // Les départs successifs d'une même page sont cumulés : on garde le plus long.
        const view = [...visit.views].reverse().find((one) => one.path === path);
        if (view) view.seconds = Math.max(view.seconds, Math.min(event.duration ?? 0, MAX_PAGE_SECONDS));
      } else {
        const contact = contactKind(event.element_id);
        if (contact) visit.contacts.add(contact);
        if (event.event_type === 'click') visit.clicks.push({ path, element: event.element_id ?? '' });
      }
    }
    if (visit.views.length) visits.push(visit);
  }
  return visits;
}

/* ── Provenance ───────────────────────────────────────────────────────── */

const OWN_HOST = /(^|\.)maxcellens\.com$/;
export const DIRECT = 'Accès direct ou inconnu';

const SOURCES: [string, RegExp][] = [
  ['E-mail', /^(mail\.|outlook\.)|^com\.google\.android\.gm$/],
  ['Google', /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$|^com\.google\.android\.googlequicksearchbox$/],
  ['Bing', /(^|\.)bing\.com$/],
  ['Yahoo', /(^|\.)yahoo\.[a-z.]+$/],
  ['DuckDuckGo', /(^|\.)duckduckgo\.com$/],
  ['Ecosia', /(^|\.)ecosia\.org$/],
  ['Qwant', /(^|\.)qwant\.com$/],
  ['ChatGPT', /(^|\.)(chatgpt|openai)\.com$/],
  ['Instagram', /(^|\.)instagram\.com$|^com\.instagram\.android$/],
  ['Facebook', /(^|\.)(facebook|fb)\.(com|me)$|^com\.facebook\./],
  ['LinkedIn', /(^|\.)(linkedin\.com|lnkd\.in)$|^com\.linkedin\.android$/],
  ['YouTube', /(^|\.)(youtube\.com|youtu\.be)$/],
  ['TikTok', /(^|\.)tiktok\.com$/],
  ['Pinterest', /(^|\.)(pinterest\.[a-z.]+|pin\.it)$/],
  ['Twitter / X', /(^|\.)(twitter\.com|x\.com|t\.co)$/],
];
const CAMPAIGNS: Record<string, string> = {
  ig: 'Instagram', fb: 'Facebook', x: 'Twitter / X', twitter: 'Twitter / X',
  email: 'E-mail', mail: 'E-mail', newsletter: 'E-mail',
};

const fromHost = (host: string) => SOURCES.find(([, pattern]) => pattern.test(host))?.[0];

/** Nom lisible de la provenance (adresse du site d'origine, ou « utm:nom » d'un lien de campagne). */
export function sourceLabel(referrer: string | null | undefined): string {
  const value = (referrer ?? '').trim().toLowerCase();
  if (!value) return DIRECT;
  if (value.startsWith('utm:')) {
    const name = value.slice(4).trim();
    const known = CAMPAIGNS[name] ?? SOURCES.find(([label]) => label.toLowerCase() === name)?.[0] ?? fromHost(name);
    return known ?? (name ? `Campagne « ${name} »` : DIRECT);
  }
  try {
    const host = new URL(value).hostname;
    if (!host || OWN_HOST.test(host) || host === 'localhost' || host.startsWith('127.')) return DIRECT;
    return fromHost(host) ?? host.replace(/^www\./, '');
  } catch {
    return DIRECT;
  }
}

/* ── Totaux ───────────────────────────────────────────────────────────── */

export const countryCode = (visit: Visit): string => visit.session.country?.trim() || '';
const cityName = (visit: Visit): string => visit.session.city?.trim() || '';

function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return Math.round(sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2);
}

export type Totals = { visitors: number; visits: number; views: number; contacts: number };

/** Une visite compte au plus une fois par moyen de contact : trois clics sur l'e-mail restent un contact. */
export function countTotals(visits: Visit[]): Totals {
  return {
    visitors: new Set(visits.map((visit) => visit.visitor)).size,
    visits: visits.length,
    views: visits.reduce((sum, visit) => sum + visit.views.length, 0),
    contacts: visits.reduce((sum, visit) => sum + visit.contacts.size, 0),
  };
}

/** Nombre de visites par jour de Paris, jours vides compris. */
export function countByDay(visits: Visit[], days: string[]) {
  const daily = new Map(days.map((date) => [date, { date, visits: 0, views: 0 }]));
  for (const visit of visits) {
    const day = daily.get(parisDay(visit.session.created_at));
    if (!day) continue;
    day.visits += 1;
    day.views += visit.views.length;
  }
  return [...daily.values()];
}

/** Regroupe les visites selon une clé, de la plus fréquente à la moins fréquente. */
function groupVisits(visits: Visit[], keyOf: (visit: Visit) => string): { key: string; list: Visit[] }[] {
  const groups = new Map<string, Visit[]>();
  for (const visit of visits) {
    const key = keyOf(visit);
    const known = groups.get(key);
    if (known) known.push(visit);
    else groups.set(key, [visit]);
  }
  return [...groups].map(([key, list]) => ({ key, list })).sort((a, b) => b.list.length - a.list.length);
}

export function countBySource(visits: Visit[]) {
  return groupVisits(visits, (visit) => sourceLabel(visit.session.referrer)).map(({ key, list }) => ({
    source: key,
    visits: list.length,
    contacts: list.reduce((sum, visit) => sum + visit.contacts.size, 0),
  }));
}

export function countByCountry(visits: Visit[]) {
  return groupVisits(visits, countryCode).map(({ key, list }) => ({ country: key, visits: list.length }));
}

export function summarize(visits: Visit[], days: string[]) {
  const pages = new Map<string, { path: string; views: number; visits: number; seconds: number[] }>();
  const actions = new Map<string, { path: string; element: string; count: number }>();
  const contactDetail: Record<ContactKind, number> = { form: 0, email: 0, phone: 0 };
  const times: number[] = [];

  for (const visit of visits) {
    const seen = new Set<string>();
    for (const { path, seconds } of visit.views) {
      const page = pages.get(path) ?? { path, views: 0, visits: 0, seconds: [] };
      page.views += 1;
      if (!seen.has(path)) page.visits += 1;
      seen.add(path);
      if (seconds > 0) {
        page.seconds.push(seconds);
        times.push(seconds);
      }
      pages.set(path, page);
    }
    for (const kind of visit.contacts) contactDetail[kind] += 1;
    for (const { path, element } of visit.clicks) {
      // Les contacts ont leur propre chiffre ; le reste est trié avant d'être limité.
      if (!isUsefulAction(element) || contactKind(element)) continue;
      const key = `${path}\t${element}`;
      const action = actions.get(key) ?? { path, element, count: 0 };
      action.count += 1;
      actions.set(key, action);
    }
  }

  const totals = countTotals(visits);
  return {
    totals,
    contactDetail,
    details: {
      pagesPerVisit: visits.length ? Math.round((totals.views / visits.length) * 10) / 10 : null,
      medianSeconds: median(times),
      singlePagePercent: visits.length
        ? Math.round((visits.filter((visit) => visit.views.length === 1).length / visits.length) * 100)
        : null,
    },
    daily: countByDay(visits, days),
    pages: [...pages.values()]
      .sort((a, b) => b.views - a.views)
      .map(({ seconds, ...page }) => ({ ...page, medianSeconds: median(seconds) })),
    sources: countBySource(visits),
    countries: countByCountry(visits),
    cities: groupVisits(visits, (visit) => `${countryCode(visit)}\t${cityName(visit)}`).map(({ key, list }) => {
      const [country, city] = key.split('\t');
      return { country, city, visits: list.length };
    }),
    actions: [...actions.values()].sort((a, b) => b.count - a.count).slice(0, 100),
  };
}

/** Détail par visiteur, réservé à l'admin. */
export function listVisitors(visits: Visit[]) {
  return groupVisits(visits, (visit) => visit.visitor).map(({ list }) => {
    const latest = list.reduce((a, b) =>
      Date.parse(b.session.created_at) > Date.parse(a.session.created_at) ? b : a,
    );
    return {
      ip: latest.session.ip ?? null,
      ip_hash: latest.session.ip_hash ?? null,
      country: countryCode(latest),
      city: cityName(latest),
      visits: list.length,
      lastVisit: latest.session.created_at,
      source: sourceLabel(latest.session.referrer),
      userAgent: latest.session.user_agent ?? null,
      durationMs: Math.max(...list.map((visit) => visit.durationMs)),
      clicks: list.reduce((sum, visit) => sum + visit.clicks.length, 0),
      pages: [...new Set(list.flatMap((visit) => visit.views.map((view) => view.path)))],
    };
  });
}

/* ── Page /view ───────────────────────────────────────────────────────── */

const VIEW_PAGE = '/view';

/** @param callerHash IP de la personne qui consulte : ses propres visites de /view sont écartées. */
export function viewPageVisits(visits: Visit[], callerHash: string | null): Visit[] {
  return visits.filter(
    (visit) =>
      !(callerHash && visit.session.ip_hash === callerHash) && visit.views.some((view) => view.path === VIEW_PAGE),
  );
}

/** Clics depuis /view vers l'extérieur, e-mail et téléphone compris. */
export function countLinkClicks(visits: Visit[]): number {
  return visits
    .flatMap((visit) => visit.clicks)
    .filter(({ path, element }) => path === VIEW_PAGE && (element.startsWith('lien externe|') || contactKind(element)))
    .length;
}
