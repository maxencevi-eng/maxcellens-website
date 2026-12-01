/**
 * Totaux d'un mois, lus par Bernard (GET /api/stats/monthly).
 *
 * Mêmes règles que les écrans de statistiques :
 * - visitors   = « Visiteurs uniques » de l'admin        (app/api/admin/analytics/route.ts)
 * - viewVisits = « Visites totales » de la page /view    (app/api/admin/view-stats/route.ts)
 * - linkClicks = clics vers l'extérieur depuis /view, pour ces mêmes visites
 * Si un filtre change dans ces écrans, le changer aussi ici.
 *
 * Seuls des totaux sortent d'ici : aucune IP, aucune session.
 */
import { hashedIpList, parseIpFilter } from './analytics';
import { isLikelyBot, isLikelyDatacenterIp } from './bot-detection';

/** Une visite plus courte n'est pas comptée (comme dans les écrans). */
const MIN_DURATION_MS = 1500;
/** Supabase coupe une réponse à 1000 lignes : tout est lu page par page. */
export const PAGE_SIZE = 1000;
/** Nombre de sessions demandées à la fois (longueur de l'adresse). */
const BATCH = 100;
const EXTERNAL_LINK = 'lien externe|';

export type SessionRow = {
  session_id: string;
  ip_hash?: string | null;
  ip?: string | null;
  user_agent?: string | null;
  is_bot?: boolean | null;
  is_authenticated?: boolean | null;
};

export type EventRow = {
  session_id: string;
  event_type: string;
  path: string | null;
  element_id: string | null;
  created_at: string;
};

export type StatsFilter = {
  excludeBots: boolean;
  excludeHashes: string[];
  includeHashes: string[] | null;
  /** IP de l'appelant : écartée des chiffres de /view seulement, comme dans son écran. */
  callerHash: string | null;
};

export type MonthlyStats = {
  month: string;
  /** false : des visites de ce mois ont pu être purgées, les totaux ne sont pas fiables. */
  complete: boolean;
  visitors: number;
  viewVisits: number;
  linkClicks: number;
};

/** Début du mois et du suivant (UTC, comme les écrans) ; null si le mois n'est pas valable. */
export function monthRange(month: string | null, now: Date = new Date()): { since: string; until: string } | null {
  const found = /^(20\d{2})-(0[1-9]|1[0-2])$/.exec(month ?? '');
  if (!found) return null;
  const year = Number(found[1]);
  const index = Number(found[2]) - 1;
  const since = new Date(Date.UTC(year, index, 1));
  if (since.getTime() > now.getTime()) return null;
  return { since: since.toISOString(), until: new Date(Date.UTC(year, index + 1, 1)).toISOString() };
}

const isView = (event: EventRow) => event.path === '/view' || event.path === '/view/';

/**
 * @param monthSessions sessions commencées dans le mois
 * @param viewSessions  sessions qui ont vu /view dans le mois (même commencées avant)
 * @param events        tous les événements de ces sessions, sans limite de date
 */
export function countMonth(
  monthSessions: SessionRow[],
  viewSessions: SessionRow[],
  events: EventRow[],
  range: { since: string; until: string },
  filter: StatsFilter,
): { visitors: number; viewVisits: number; linkClicks: number } {
  const bounds = new Map<string, { first: number; last: number }>();
  for (const event of events) {
    const at = new Date(event.created_at).getTime();
    const known = bounds.get(event.session_id);
    if (!known) bounds.set(event.session_id, { first: at, last: at });
    else {
      known.first = Math.min(known.first, at);
      known.last = Math.max(known.last, at);
    }
  }
  const keeps = (session: SessionRow) => {
    if (session.is_authenticated === true) return false;
    if (filter.excludeBots) {
      const bound = bounds.get(session.session_id);
      if (!bound || bound.last - bound.first < MIN_DURATION_MS) return false;
      if (session.is_bot === true) return false;
      if (isLikelyBot(session.user_agent)) return false;
      if (isLikelyDatacenterIp(session.ip ?? null)) return false;
    }
    if (session.ip_hash && filter.excludeHashes.includes(session.ip_hash)) return false;
    if (filter.includeHashes?.length) return !!session.ip_hash && filter.includeHashes.includes(session.ip_hash);
    return true;
  };

  const since = new Date(range.since).getTime();
  const until = new Date(range.until).getTime();
  const inMonth = (event: EventRow) => {
    const at = new Date(event.created_at).getTime();
    return at >= since && at < until;
  };
  const viewers = new Set(
    viewSessions
      .filter((session) => keeps(session) && !(filter.callerHash && session.ip_hash === filter.callerHash))
      .map((session) => session.session_id),
  );
  const onView = events.filter((event) => isView(event) && inMonth(event) && viewers.has(event.session_id));
  return {
    visitors: new Set(monthSessions.filter(keeps).map((session) => session.session_id)).size,
    viewVisits: new Set(onView.filter((event) => event.event_type === 'pageview').map((event) => event.session_id)).size,
    linkClicks: onView.filter((event) => event.event_type === 'click' && event.element_id?.startsWith(EXTERNAL_LINK)).length,
  };
}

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

async function readSetting(db: any, key: string): Promise<unknown> {
  const { data, error } = await db.from('site_settings').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error(error.message);
  return data?.value;
}

/** Les lignes d'une table pour ces sessions, par lots. */
async function readFor<Row>(db: any, table: string, columns: string, sessionIds: string[]): Promise<Row[]> {
  const rows: Row[] = [];
  for (let at = 0; at < sessionIds.length; at += BATCH) {
    const chunk = sessionIds.slice(at, at + BATCH);
    rows.push(
      ...(await readAll<Row>((from, to) =>
        db.from(table).select(columns).in('session_id', chunk).order('id', { ascending: true }).range(from, to),
      )),
    );
  }
  return rows;
}

export async function monthlyStats(
  db: any,
  month: string,
  range: { since: string; until: string },
  callerHash: string | null,
): Promise<MonthlyStats> {
  const [ipFilter, bots] = await Promise.all([
    readSetting(db, 'analytics_ip_filter'),
    readSetting(db, 'analytics_exclude_bots'),
  ]);
  const parsed = parseIpFilter(ipFilter);
  const filter: StatsFilter = {
    excludeBots: bots !== 'false' && bots !== '0',
    excludeHashes: [...hashedIpList(parsed.exclude ?? []), ...(parsed.excludeHashes ?? [])].filter(Boolean),
    includeHashes: parsed.include?.length ? hashedIpList(parsed.include) : null,
    callerHash,
  };

  // Les purges effacent les plus anciennes visites d'abord : s'il en reste une d'avant le
  // mois, rien du mois n'a été effacé.
  const older = await db.from('analytics_sessions').select('id').lt('created_at', range.since).limit(1);
  if (older.error) throw new Error(older.error.message);

  // « * » : is_bot, ip et user_agent peuvent manquer selon les migrations appliquées.
  const monthSessions = await readAll<SessionRow>((from, to) =>
    db
      .from('analytics_sessions')
      .select('*')
      .gte('created_at', range.since)
      .lt('created_at', range.until)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const seen = await readAll<{ session_id: string }>((from, to) =>
    db
      .from('analytics_events')
      .select('session_id')
      .eq('event_type', 'pageview')
      .in('path', ['/view', '/view/'])
      .gte('created_at', range.since)
      .lt('created_at', range.until)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const viewIds = [...new Set(seen.map((event) => event.session_id))];
  const viewSessions = await readFor<SessionRow>(db, 'analytics_sessions', '*', viewIds);
  const allIds = [...new Set([...monthSessions.map((session) => session.session_id), ...viewIds])];
  const events = await readFor<EventRow>(
    db,
    'analytics_events',
    'session_id, event_type, path, element_id, created_at',
    allIds,
  );

  return {
    month,
    complete: (older.data ?? []).length > 0,
    ...countMonth(monthSessions, viewSessions, events, range, filter),
  };
}
