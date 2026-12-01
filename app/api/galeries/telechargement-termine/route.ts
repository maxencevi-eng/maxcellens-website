import { NextResponse } from 'next/server';
import { bump, db } from '@/lib/clientGalleries/db';
import { ipHash, readDownloadTicket } from '@/lib/clientGalleries/security';

export const dynamic = 'force-dynamic';

/**
 * POST { ticket } — le navigateur a fini de créer le ZIP : on l'inscrit au journal.
 *
 * Le ticket signé est remis avec les liens des fichiers : impossible d'inscrire
 * un téléchargement non autorisé. Un même ticket n'est inscrit qu'une fois.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const ticket = readDownloadTicket(body?.ticket);
  if (!ticket) return NextResponse.json({ error: 'Ticket invalide' }, { status: 400 });
  if (!db) return NextResponse.json({ error: 'Journal indisponible' }, { status: 503 });

  const known = await db
    .from('client_gallery_events')
    .select('id')
    .eq('gallery_id', ticket.entries[0].gallery_id)
    .eq('type', 'download_zip')
    .eq('meta->>ticket', ticket.id)
    .limit(1);
  if (known.error) {
    console.error('download ticket', known.error);
    return NextResponse.json({ error: 'Journal indisponible' }, { status: 500 });
  }
  if (known.data?.length) return NextResponse.json({ ok: true });

  const ip = ipHash(req);
  const { error } = await db.from('client_gallery_events').insert(
    ticket.entries.map((entry) => ({
      gallery_id: entry.gallery_id,
      type: 'download_zip',
      visitor_id: entry.visitor_id,
      ip_hash: ip,
      meta: { ...entry.meta, ticket: ticket.id },
    })),
  );
  if (error) {
    console.error('download ticket insert', error);
    return NextResponse.json({ error: 'Journal indisponible' }, { status: 500 });
  }
  // Dossier partagé : inscrit au journal, mais pas dans le compteur de chaque galerie
  await Promise.all(
    ticket.entries.filter((entry) => entry.meta.scope !== 'folder').map((entry) => bump(entry.gallery_id, 0, 1)),
  );
  return NextResponse.json({ ok: true });
}
