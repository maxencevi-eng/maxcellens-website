import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../../lib/adminAuth';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/analytics/settings
 * Body: { excludeBots: boolean }
 * Enregistre le réglage analytics_exclude_bots dans site_settings.
 */
export async function POST(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;

  const body = await req.json().catch(() => null);
  if (typeof body?.excludeBots !== 'boolean') {
    return NextResponse.json({ error: 'Réglage invalide' }, { status: 400 });
  }
  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert({ key: 'analytics_exclude_bots', value: String(body.excludeBots) }, { onConflict: 'key' });
  if (error) {
    console.error('analytics settings error', error);
    return NextResponse.json({ error: 'Enregistrement impossible' }, { status: 500 });
  }
  return NextResponse.json({ ok: true, excludeBots: body.excludeBots });
}
