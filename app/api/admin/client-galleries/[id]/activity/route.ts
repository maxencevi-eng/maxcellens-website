import { NextResponse } from 'next/server';
import { readAll } from '@/lib/analyticsStats';
import { db, guardAdmin, jsonError } from '@/lib/clientGalleries/db';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

/** GET — journal, visiteurs et favoris (avec noms de fichiers pour la retouche). */
export async function GET(req: Request, ctx: Ctx) {
  const denied = await guardAdmin(req);
  if (denied) return denied;
  const { id } = await ctx.params;

  const [types, ev, vis, fav, photos] = await Promise.all([
    // Tous les événements pour les compteurs ; le journal affiché se limite aux 400 derniers
    readAll<{ type: string }>((from, to) =>
      db.from('client_gallery_events').select('type').eq('gallery_id', id).order('id').range(from, to)
    ).catch((e: Error) => e),
    db.from('client_gallery_events').select('*').eq('gallery_id', id).order('created_at', { ascending: false }).limit(400),
    db.from('client_gallery_visitors').select('*').eq('gallery_id', id).order('created_at', { ascending: false }),
    db.from('client_gallery_favorites').select('visitor_id, photo_id, created_at').eq('gallery_id', id),
    db.from('client_gallery_photos').select('id, filename').eq('gallery_id', id),
  ]);

  if (types instanceof Error) return jsonError(types.message, 500);
  if (ev.error) return jsonError(ev.error.message, 500);

  const names = new Map((photos.data || []).map((p: any) => [p.id, p.filename]));
  const favByVisitor: Record<string, string[]> = {};
  for (const f of fav.data || []) {
    (favByVisitor[f.visitor_id] ||= []).push(names.get(f.photo_id) || f.photo_id);
  }
  const counts: Record<string, number> = {};
  for (const e of types) counts[e.type] = (counts[e.type] || 0) + 1;

  return NextResponse.json({
    events: (ev.data || []).map((e: any) => ({ ...e, filename: e.photo_id ? names.get(e.photo_id) : null })),
    visitors: (vis.data || []).map((v: any) => ({ ...v, favorites: (favByVisitor[v.id] || []).sort() })),
    counts,
  });
}
