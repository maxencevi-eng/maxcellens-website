/**
 * Totaux d'un mois, lus par Bernard (GET /api/stats/monthly).
 * Mêmes règles que les écrans : tout le calcul est dans analyticsStats.ts.
 *
 * - visitors   = « Visiteurs (estimation) » de l'admin
 * - viewVisits = « Visites totales » de la page /view
 * - linkClicks = clics vers l'extérieur depuis /view, pour ces mêmes visites
 *
 * Seuls des totaux sortent d'ici : aucune IP, aucune session.
 */
import { isMonthWhole, readArchives, totalsOf } from './analyticsArchive';
import type { Range } from './analyticsPeriod';
import { loadDataset, readFilter } from './analyticsStats';

export { monthRange } from './analyticsPeriod';

export type MonthlyStats = {
  month: string;
  /** false : des visites de ce mois manquent, les totaux ne sont pas fiables. */
  complete: boolean;
  visitors: number;
  viewVisits: number;
  linkClicks: number;
};

/** @param callerHash IP de l'appelant : écartée des chiffres de /view seulement, comme dans son écran. */
export async function monthlyStats(
  db: any,
  month: string,
  range: Range,
  callerHash: string | null,
): Promise<MonthlyStats> {
  const archives = await readArchives(db);
  // Un mois archivé a pu être supprimé en partie depuis : seuls ses totaux font foi.
  const totals =
    archives.find((one) => one.month === month) ??
    totalsOf(
      month,
      await loadDataset(db, range),
      await readFilter(db),
      await isMonthWhole(db, month, range, archives),
      callerHash,
    );
  const { complete, visitors, viewVisits, linkClicks } = totals;
  return { month, complete, visitors, viewVisits, linkClicks };
}
