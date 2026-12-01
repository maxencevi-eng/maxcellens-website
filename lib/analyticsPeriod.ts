/** Périodes des statistiques, en jours de Paris. Les fins de période sont exclues. */

export type Range = { since: string; until: string };
export type Period = Range & { days: string[]; previous: Range };

const DAY_MS = 24 * 60 * 60 * 1000;
const PARIS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Jour de Paris (AAAA-MM-JJ) d'un instant. */
export function parisDay(at: Date | string | number): string {
  const parts = Object.fromEntries(PARIS.formatToParts(new Date(at)).map((p) => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Minuit à Paris : deux heures (été) ou une heure (hiver) avant minuit UTC. */
export function startOfDay(day: string): Date {
  const utc = Date.parse(`${day}T00:00:00Z`);
  const summer = new Date(utc - 2 * 60 * 60 * 1000);
  return parisDay(summer) === day ? summer : new Date(utc - 60 * 60 * 1000);
}

/** Décale un mois « AAAA-MM ». */
export function addMonths(month: string, count: number): string {
  const [year, index] = month.split('-').map(Number);
  return new Date(Date.UTC(year, index - 1 + count, 1)).toISOString().slice(0, 7);
}

/** Bornes d'un mois ; null s'il n'est pas valable ou pas encore commencé. */
export function monthRange(month: string | null, now: Date = new Date()): Range | null {
  if (!month || !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return null;
  const since = startOfDay(`${month}-01`);
  if (since.getTime() > now.getTime()) return null;
  return { since: since.toISOString(), until: startOfDay(`${addMonths(month, 1)}-01`).toISOString() };
}

function isRealDay(day: string | null): day is string {
  if (!day || !/^20\d{2}-\d{2}-\d{2}$/.test(day)) return false;
  const at = Date.parse(`${day}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === day;
}

/**
 * Période demandée (?date=, ?period= ou ?days=) et période précédente.
 * Si la période est en cours, la précédente s'arrête à la même heure : on ne
 * compare pas une journée entamée à une journée entière.
 */
export function resolvePeriod(params: URLSearchParams, now: Date = new Date()): Period {
  const today = parisDay(now);
  const month = today.slice(0, 7);
  const asked = params.get('period');
  const date = params.get('date');

  let first: string;
  let last = today;
  let previousFirst: string;
  if (isRealDay(date)) {
    first = date;
    last = date;
    previousFirst = addDays(date, -1);
  } else if (asked === 'current_month') {
    first = `${month}-01`;
    previousFirst = `${addMonths(month, -1)}-01`;
  } else if (asked === 'last_month') {
    first = `${addMonths(month, -1)}-01`;
    last = addDays(`${month}-01`, -1);
    previousFirst = `${addMonths(month, -2)}-01`;
  } else {
    const count = Math.min(90, Math.max(1, parseInt(params.get('days') || '30', 10) || 30));
    first = addDays(today, 1 - count);
    previousFirst = addDays(first, -count);
  }

  const since = startOfDay(first);
  let previousUntil = since.getTime();
  if (last === today) {
    const elapsedDays = Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS);
    const sameDay = startOfDay(addDays(previousFirst, elapsedDays)).getTime();
    previousUntil = Math.min(previousUntil, sameDay + now.getTime() - startOfDay(today).getTime());
  }

  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) days.push(day);
  return {
    since: since.toISOString(),
    until: startOfDay(addDays(last, 1)).toISOString(),
    days,
    previous: { since: startOfDay(previousFirst).toISOString(), until: new Date(previousUntil).toISOString() },
  };
}
