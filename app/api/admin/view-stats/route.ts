import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../lib/adminAuth';
import { getClientIp, hashIp } from '../../../../lib/analytics';
import { resolvePeriod } from '../../../../lib/analyticsPeriod';
import {
  DIRECT, buildVisits, countByDay, countBySource, countTotals, listVisitors, loadDataset, readFilter, viewPageVisits,
} from '../../../../lib/analyticsStats';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** GET /api/admin/view-stats — statistiques de la page /view, sans les visites de l'admin qui consulte. */
export async function GET(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const period = resolvePeriod(new URL(req.url).searchParams);
    const [filter, data] = await Promise.all([readFilter(supabaseAdmin), loadDataset(supabaseAdmin, period)]);
    const visits = viewPageVisits(buildVisits(data, filter), hashIp(getClientIp(req.headers)));
    const totals = countTotals(visits);
    const bySource = countBySource(visits).map(({ source, visits: count }) => ({ source, count }));

    return NextResponse.json({
      totalViews: totals.visits,
      uniqueVisitors: totals.visitors,
      directVisits: bySource.find((one) => one.source === DIRECT)?.count ?? 0,
      bySource,
      dailyVisits: countByDay(visits, period.days).map(({ date, visits: count }) => ({ date, count })),
      visitors: listVisitors(visits).map((one, index) => ({
        ...one,
        ip_hash: one.ip_hash ?? `inconnu-${index}`,
        country: one.country || '—',
        city: one.city || '—',
      })),
    });
  } catch (error) {
    console.error('view stats error', error);
    return NextResponse.json({ error: 'Lecture des statistiques impossible' }, { status: 500 });
  }
}
