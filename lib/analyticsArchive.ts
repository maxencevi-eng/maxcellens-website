/**
 * Totaux mensuels anonymes, gardés quand le détail des visites est supprimé.
 * Un réglage par mois (`analytics_month_AAAA-MM`) : uniquement des nombres,
 * aucune IP, aucune session. Le préfixe `analytics_` les réserve à l'admin.
 */
import type { Range } from './analyticsPeriod';
import { addMonths, monthRange, parisDay } from './analyticsPeriod';
import type { Dataset, StatsFilter, Totals } from './analyticsStats';
import {
  buildVisits, chunks, countLinkClicks, countTotals, hasLostEvents, hasOlderSessions, loadDataset, readAll,
  readFilter, readSetting, sliceDataset, viewPageVisits,
} from './analyticsStats';

export type MonthTotals = Totals & {
  month: string;
  /** false : une partie des visites de ce mois manque. */
  complete: boolean;
  viewVisits: number;
  linkClicks: number;
};

const PREFIX = 'analytics_month_';
/** Dernière remise à zéro : un mois déjà commencé à cette date est incomplet. */
export const RESET_KEY = 'analytics_reset_at';
/** Durée annoncée dans la politique de confidentialité (3 mois). */
export const RETENTION_DAYS = 90;

type Ids = { id: string; session_id: string };

export function totalsOf(
  month: string,
  data: Dataset,
  filter: StatsFilter,
  whole: boolean,
  callerHash: string | null = null,
): MonthTotals {
  const visits = buildVisits(data, filter);
  const onView = viewPageVisits(visits, callerHash);
  return {
    month,
    complete: whole && !hasLostEvents(data),
    ...countTotals(visits),
    viewVisits: onView.length,
    linkClicks: countLinkClicks(onView),
  };
}

export async function readArchives(db: any): Promise<MonthTotals[]> {
  const rows = await readAll<{ key: string; value: string }>((from, to) =>
    db
      .from('site_settings')
      .select('key, value')
      .like('key', `${PREFIX}%`)
      .order('key', { ascending: true })
      .range(from, to),
  );
  return rows.map((row) => JSON.parse(row.value) as MonthTotals);
}

/**
 * Rien du mois n'a été purgé : il reste des visites plus anciennes, ou un mois
 * plus ancien est archivé (une purge archive toujours un mois avant d'y toucher).
 */
export async function isMonthWhole(db: any, month: string, range: Range, archives: MonthTotals[]): Promise<boolean> {
  const resetAt = await readSetting(db, RESET_KEY);
  if (resetAt && Date.parse(resetAt) > Date.parse(range.since)) return false;
  return archives.some((one) => one.month < month) || hasOlderSessions(db, range.since);
}

/**
 * Filtre des totaux conservés : toujours sans robots ni IP exclues, mais sans
 * « inclure uniquement », qui ne sert qu'à une consultation ponctuelle.
 */
async function archiveFilter(db: any): Promise<StatsFilter> {
  return { ...(await readFilter(db)), excludeBots: true, includeHashes: null };
}

/** Enregistre les mois terminés qu'une suppression va toucher, sans remplacer un mois déjà archivé. */
async function archiveBefore(db: any, cutoff: string, now: Date): Promise<string[]> {
  const rows = await readAll<{ created_at: string }>((from, to) =>
    db
      .from('analytics_sessions')
      .select('id, created_at')
      .lt('created_at', cutoff)
      .order('id', { ascending: true })
      .range(from, to),
  );
  const archives = await readArchives(db);
  const done = new Set(archives.map((one) => one.month));
  const current = parisDay(now).slice(0, 7);
  const months = [...new Set(rows.map((row) => parisDay(row.created_at).slice(0, 7)))]
    .filter((month) => month < current && !done.has(month))
    .sort();
  const filter = await archiveFilter(db);
  for (const month of months) {
    const range = monthRange(month, now);
    if (!range) throw new Error(`Mois illisible : ${month}`);
    const whole = await isMonthWhole(db, month, range, archives);
    const totals = totalsOf(month, await loadDataset(db, range), filter, whole);
    // Deux purges en même temps : le premier total enregistré reste, car il est forcément calculé avant toute suppression
    const { error } = await db
      .from('site_settings')
      .upsert({ key: `${PREFIX}${month}`, value: JSON.stringify(totals) }, { onConflict: 'key', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    archives.push(totals);
  }
  return months;
}

/**
 * Supprime des visites par petits lots. Chaque lot est terminé (événements puis
 * visites) avant le suivant ; une erreur arrête tout et une relance reprend.
 */
export async function deleteSessions(db: any, sessions: Ids[]): Promise<number> {
  let deleted = 0;
  for (const batch of chunks(sessions)) {
    const events = await db.from('analytics_events').delete().in('session_id', batch.map((s) => s.session_id));
    if (events.error) throw new Error(events.error.message);
    const removed = await db.from('analytics_sessions').delete().in('id', batch.map((s) => s.id));
    if (removed.error) throw new Error(removed.error.message);
    deleted += batch.length;
  }
  return deleted;
}

/** Archive les mois concernés, PUIS supprime les visites antérieures à `cutoff`. */
export async function purgeBefore(
  db: any,
  cutoff: string,
  now: Date = new Date(),
): Promise<{ deleted: number; archived: string[] }> {
  const archived = await archiveBefore(db, cutoff, now);
  const sessions = await readAll<Ids>((from, to) =>
    db
      .from('analytics_sessions')
      .select('id, session_id')
      .lt('created_at', cutoff)
      .order('id', { ascending: true })
      .range(from, to),
  );
  return { deleted: await deleteSessions(db, sessions), archived };
}

/** Tous les mois connus, du plus récent au plus ancien : archives, puis calcul direct pour les autres. */
export async function monthlyHistory(db: any, now: Date = new Date()): Promise<MonthTotals[]> {
  const archives = await readArchives(db);
  const done = new Set(archives.map((one) => one.month));
  const { data, error } = await db
    .from('analytics_sessions')
    .select('created_at')
    .order('created_at', { ascending: true })
    .limit(1);
  if (error) throw new Error(error.message);

  const months = [...archives];
  if (data?.[0]) {
    const current = parisDay(now).slice(0, 7);
    let first = parisDay(data[0].created_at).slice(0, 7);
    while (first < current && done.has(first)) first = addMonths(first, 1);
    const start = monthRange(first, now);
    const end = monthRange(current, now);
    if (start && end) {
      const all = await loadDataset(db, { since: start.since, until: end.until });
      const filter = await archiveFilter(db);
      for (let month = first; month <= current; month = addMonths(month, 1)) {
        const range = monthRange(month, now);
        if (!range || done.has(month)) continue;
        const whole = await isMonthWhole(db, month, range, archives);
        months.push(totalsOf(month, sliceDataset(all, range), filter, whole));
      }
    }
  }
  return months.sort((a, b) => b.month.localeCompare(a.month));
}
