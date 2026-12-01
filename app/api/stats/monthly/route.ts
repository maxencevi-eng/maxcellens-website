import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { getClientIp, hashIp } from '../../../../lib/analytics';
import { monthlyStats, monthRange } from '../../../../lib/monthlyStats';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

const MIN_KEY_LENGTH = 32;

function answer(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

const digest = (text: string) => createHash('sha256').update(text).digest();

/**
 * GET /api/stats/monthly?month=2026-11
 * Trois totaux du mois, pour Bernard. Lecture seule, aucune donnée de visiteur.
 * Protégé par sa propre clé : Authorization: Bearer BERNARD_STATS_KEY (jamais dans l'adresse).
 */
export async function GET(req: Request) {
  const expected = process.env.BERNARD_STATS_KEY?.trim() ?? '';
  if (expected.length < MIN_KEY_LENGTH || !supabaseAdmin) return answer({ error: 'Not configured' }, 503);

  const given = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ?? '';
  if (!timingSafeEqual(digest(given), digest(expected))) return answer({ error: 'Unauthorized' }, 401);

  const month = new URL(req.url).searchParams.get('month');
  const range = monthRange(month);
  if (!month || !range) return answer({ error: 'Invalid month' }, 400);

  try {
    return answer(await monthlyStats(supabaseAdmin, month, range, hashIp(getClientIp(req.headers))));
  } catch (error) {
    console.error('monthly stats error', error);
    return answer({ error: 'Statistics unavailable' }, 500);
  }
}
