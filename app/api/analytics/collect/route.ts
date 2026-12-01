import { NextResponse } from 'next/server';
import { supabaseAdmin } from '../../../../lib/supabaseAdmin';
import { hashIp, getClientIp, getGeoFromHeaders } from '../../../../lib/analytics';
import { HUMAN_EVENT, LEAVE_EVENT, MAX_PAGE_SECONDS, isPublicPath, normalizePath } from '../../../../lib/analyticsShared';
import { isBotByServer } from '../../../../lib/bot-detection';
import { rateLimit } from '../../../../lib/rateLimit';

export const dynamic = 'force-dynamic';

const EVENT_TYPES = ['pageview', 'click', 'custom'];

/** Texte reçu du navigateur : jamais de confiance, toujours une longueur limitée. */
const text = (value: unknown, max: number): string | null =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : null;

/** Le site local et les aperçus Vercel partagent la base du vrai site : ils n'y écrivent pas. */
const isLiveSite = () =>
  process.env.NODE_ENV === 'production' && (!process.env.VERCEL_ENV || process.env.VERCEL_ENV === 'production');

function isOtherSite(headers: Headers): boolean {
  const origin = headers.get('origin');
  if (!origin) return false;
  try {
    return new URL(origin).host !== (headers.get('x-forwarded-host') || headers.get('host'));
  } catch {
    return true;
  }
}

/** POST /api/analytics/collect — enregistre une page vue, un clic ou le temps passé. */
export async function POST(req: Request) {
  if (!isLiveSite()) return NextResponse.json({ ok: true });
  if (!supabaseAdmin) return NextResponse.json({ ok: false }, { status: 503 });
  if (isOtherSite(req.headers)) return NextResponse.json({ ok: false }, { status: 403 });

  try {
    const body = await req.json().catch(() => null);
    // Ancienne version du site encore ouverte : sa validation « humaine » n'est pas fiable
    if (body?.human_validated === true) return NextResponse.json({ ok: true });

    const session_id = text(body?.session_id, 80);
    const rawPath = text(body?.path, 500);
    if (!session_id || !/^s_\w+$/.test(session_id) || !EVENT_TYPES.includes(body.event_type)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    if (body.is_authenticated === true || !isPublicPath(rawPath)) return NextResponse.json({ ok: true });

    const ip = getClientIp(req.headers);
    if (!rateLimit(`analytics:${ip}`, 240, 60_000)) return NextResponse.json({ ok: false }, { status: 429 });

    const path = normalizePath(rawPath);
    const seconds = typeof body.duration === 'number' && Number.isFinite(body.duration)
      ? Math.max(0, Math.min(Math.floor(body.duration), MAX_PAGE_SECONDS))
      : null;
    // L'ancienne version envoyait un départ comme une page vue avec une durée
    const oldLeave = body.event_type === 'pageview' && seconds !== null;
    const event_type: string = oldLeave ? 'custom' : body.event_type;
    const element_id = oldLeave ? LEAVE_EVENT : text(body.element_id, 200);
    const duration = element_id === LEAVE_EVENT ? seconds : null;

    const userAgent = text(req.headers.get('user-agent'), 500);
    const { error: sessionError } = await supabaseAdmin.from('analytics_sessions').upsert(
      {
        session_id,
        ip,
        ip_hash: hashIp(ip),
        ...getGeoFromHeaders(req.headers),
        device: text(body.session?.device, 40),
        os: text(body.session?.os, 40),
        browser: text(body.session?.browser, 40),
        user_agent: userAgent,
        is_bot: isBotByServer(userAgent, ip),
        is_authenticated: false,
        updated_at: new Date().toISOString(),
        // Absent du reste du temps : un événement suivant ne doit pas l'effacer
        ...(event_type === 'custom' && element_id === HUMAN_EVENT ? { human_validated: true } : {}),
      },
      { onConflict: 'session_id' },
    );
    if (sessionError) throw new Error(sessionError.message);

    // La première provenance connue de la visite est conservée
    const referrer = event_type === 'pageview' ? text(body.referrer, 500) : null;
    if (referrer) {
      const { error } = await supabaseAdmin
        .from('analytics_sessions')
        .update({ referrer })
        .eq('session_id', session_id)
        .is('referrer', null);
      if (error) console.error('analytics collect referrer', error.message);
    }

    const { error: eventError } = await supabaseAdmin
      .from('analytics_events')
      .insert({ session_id, event_type, path, element_id, duration, metadata: {} });
    if (eventError) throw new Error(eventError.message);

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('analytics collect error', error);
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
