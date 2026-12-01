import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../../lib/adminAuth';
import { monthlyHistory } from '../../../../../lib/analyticsArchive';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** GET /api/admin/analytics/history — totaux anonymes de chaque mois, du plus récent au plus ancien. */
export async function GET(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  try {
    return NextResponse.json({ months: await monthlyHistory(supabaseAdmin) });
  } catch (error) {
    console.error('analytics history error', error);
    return NextResponse.json({ error: 'Lecture de l’historique impossible' }, { status: 500 });
  }
}
