/**
 * Signale au serveur qu'un ZIP est terminé (côté navigateur). Trois essais au
 * maximum : le serveur ignore un ticket déjà inscrit.
 */
export async function confirmDownload(ticket: string | null | undefined): Promise<void> {
  // Pas de ticket : aperçu admin, jamais inscrit au journal
  if (!ticket) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    const res = await fetch('/api/galeries/telechargement-termine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ticket }),
      // Limite des navigateurs pour un envoi qui survit à la fermeture de la page : 64 Ko
      keepalive: ticket.length < 60_000,
    }).catch(() => null);
    if (res && res.status < 500) return;
  }
}
