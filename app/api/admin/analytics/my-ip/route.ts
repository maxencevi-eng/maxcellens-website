import { NextResponse } from 'next/server';
import { requireAdmin } from '../../../../../lib/adminAuth';
import { getClientIp } from '../../../../../lib/analytics';

export const dynamic = 'force-dynamic';

/**
 * GET /api/admin/analytics/my-ip
 * Retourne l'IP de l'admin telle que vue par le serveur (celle utilisée à la collecte),
 * pour l'ajouter aux IP exclues.
 */
export async function GET(req: Request) {
  const denied = await requireAdmin(req);
  if (denied) return denied;
  return NextResponse.json({ ip: getClientIp(req.headers) });
}
