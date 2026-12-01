import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../lib/adminAuth';
import { resolvePeriod } from '../../../../lib/analyticsPeriod';
import {
  buildVisits, countByCountry, countTotals, countryCode, hasLostEvents, hasOlderSessions, listVisitors,
  loadDataset, readFilter, sliceDataset, summarize,
} from '../../../../lib/analyticsStats';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/admin/analytics?days=30 | period=current_month|last_month | date=AAAA-MM-JJ
 * `country` (code, ou vide pour un pays inconnu) limite tous les chiffres à un pays.
 */
export async function GET(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  try {
    const params = new URL(req.url).searchParams;
    const period = resolvePeriod(params);
    const country = params.get('country');
    const [filter, data, previousWhole] = await Promise.all([
      readFilter(supabaseAdmin),
      loadDataset(supabaseAdmin, { since: period.previous.since, until: period.until }),
      hasOlderSessions(supabaseAdmin, period.previous.since),
    ]);

    const inCountry = (visits: ReturnType<typeof buildVisits>) =>
      country === null ? visits : visits.filter((visit) => countryCode(visit) === country);
    const current = sliceDataset(data, period);
    const before = sliceDataset(data, period.previous);
    const everywhere = buildVisits(current, filter);
    const visits = inCountry(everywhere);

    return NextResponse.json({
      ...summarize(visits, period.days),
      // null : la période précédente a été purgée en partie, la comparer serait trompeur
      previous: previousWhole && !hasLostEvents(before) ? countTotals(inCountry(buildVisits(before, filter))) : null,
      partial: hasLostEvents(current),
      allCountries: countByCountry(everywhere).map((one) => one.country),
      visitors: listVisitors(visits),
      excludeBots: filter.excludeBots,
      onlyIncluded: filter.includeHashes !== null,
    });
  } catch (error) {
    console.error('admin analytics error', error);
    return NextResponse.json({ error: 'Lecture des statistiques impossible' }, { status: 500 });
  }
}
