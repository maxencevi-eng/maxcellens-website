import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../../lib/adminAuth';
import { hashedIpList } from '../../../../../lib/analytics';
import { RESET_KEY, RETENTION_DAYS, deleteSessions, purgeBefore } from '../../../../../lib/analyticsArchive';
import { addMonths, parisDay, startOfDay } from '../../../../../lib/analyticsPeriod';
import { chunks, isBotSession, readAll, type SessionRow } from '../../../../../lib/analyticsStats';
import { supabaseAdmin } from '../../../../../lib/supabaseAdmin';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const DAY_MS = 24 * 60 * 60 * 1000;
const digest = (value: string) => createHash('sha256').update(value).digest();

function isCron(req: Request): boolean {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) return false;
  const given =
    req.headers.get('x-cron-secret')?.trim() ||
    new URL(req.url).searchParams.get('secret')?.trim() ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '').trim() ||
    '';
  return timingSafeEqual(digest(given), digest(expected));
}

/** Purge automatique : au-delà de 3 mois, seuls les totaux mensuels anonymes restent. */
const purgeOld = () => purgeBefore(supabaseAdmin, new Date(Date.now() - RETENTION_DAYS * DAY_MS).toISOString());

async function purgeAll() {
  const month = parisDay(new Date()).slice(0, 7);
  const past = await purgeBefore(supabaseAdmin, startOfDay(`${month}-01`).toISOString());
  // Enregistré une fois les mois passés archivés, et avant d'entamer le mois en cours
  const { error } = await supabaseAdmin
    .from('site_settings')
    .upsert({ key: RESET_KEY, value: new Date().toISOString() }, { onConflict: 'key' });
  if (error) throw new Error(error.message);
  const rest = await purgeBefore(supabaseAdmin, new Date().toISOString());
  return { deleted: past.deleted + rest.deleted, archived: past.archived };
}

async function purgeBots() {
  const sessions = await readAll<SessionRow>((from, to) =>
    supabaseAdmin
      .from('analytics_sessions')
      .select('id, session_id, ip, user_agent, is_bot')
      .order('id', { ascending: true })
      .range(from, to),
  );
  return { deleted: await deleteSessions(supabaseAdmin, sessions.filter(isBotSession)) };
}

async function purgeVisitors(hashes: string[]) {
  const found: { id: string; session_id: string }[] = [];
  for (const batch of chunks([...new Set(hashes)], 50)) {
    found.push(
      ...(await readAll<{ id: string; session_id: string }>((from, to) =>
        supabaseAdmin
          .from('analytics_sessions')
          .select('id, session_id')
          .in('ip_hash', batch)
          .order('id', { ascending: true })
          .range(from, to),
      )),
    );
  }
  return { deleted: await deleteSessions(supabaseAdmin, found) };
}

async function answer(purge: () => Promise<{ deleted: number; archived?: string[] }>) {
  try {
    return NextResponse.json({ ok: true, ...(await purge()) });
  } catch (error) {
    console.error('analytics purge error', error);
    return NextResponse.json({ error: 'Purge interrompue. Vous pouvez la relancer sans risque.' }, { status: 500 });
  }
}

const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((one) => String(one).trim()).filter(Boolean) : [];

/** GET : réservé à la tâche planifiée (vercel.json), avec CRON_SECRET. Ne fait que la purge des 3 mois. */
export async function GET(req: Request) {
  if (!supabaseAdmin) return NextResponse.json({ error: 'Admin not configured' }, { status: 503 });
  if (!isCron(req)) return NextResponse.json({ error: 'Non autorisé' }, { status: 401 });
  return answer(purgeOld);
}

/**
 * POST : actions de l'admin.
 * Sans option : plus de 3 mois. `?olderThan=1month` : avant le 1er du mois dernier.
 * `?bots=1` : robots reconnus. `?all=1` : tout. Corps `{ ips }` ou `{ hashes }` : ces visiteurs.
 * Les totaux mensuels anonymes sont enregistrés avant toute suppression par date.
 */
export async function POST(req: Request) {
  const params = new URL(req.url).searchParams;
  const on = (name: string) => ['1', 'true'].includes(params.get(name) ?? '');
  if (supabaseAdmin && isCron(req)) return answer(purgeOld);
  const denied = await requireAdmin(req);
  if (denied) return denied;

  if (on('all')) return answer(purgeAll);
  if (on('bots')) return answer(purgeBots);
  if (params.has('olderThan')) {
    if (params.get('olderThan') !== '1month') return NextResponse.json({ error: 'Durée inconnue' }, { status: 400 });
    const lastMonth = addMonths(parisDay(new Date()).slice(0, 7), -1);
    return answer(() => purgeBefore(supabaseAdmin, startOfDay(`${lastMonth}-01`).toISOString()));
  }

  const raw = await req.text();
  if (raw) {
    // Une liste vide ou illisible ne doit jamais déclencher une autre purge
    let hashes: string[] = [];
    try {
      const body = JSON.parse(raw);
      hashes = [...strings(body?.hashes), ...hashedIpList(strings(body?.ips))];
    } catch {
      // traité juste après
    }
    if (!hashes.length) return NextResponse.json({ error: 'Aucun visiteur indiqué' }, { status: 400 });
    return answer(() => purgeVisitors(hashes));
  }
  return answer(purgeOld);
}
