'use client';

import React, { useEffect, useState } from 'react';
import { AdminButton, AdminNotice, AdminSection, TextField, ToggleField } from '../admin';
import { confirmDialog } from '../admin/dialog';
import StatsTable from './StatsTable';
import { adminFetch, formatCity, formatCountry, formatDuration, formatPage } from './statsFormat';
import styles from './StatisticsModal.module.css';

export type StatsVisitor = {
  ip: string | null;
  ip_hash: string | null;
  country: string;
  city: string;
  visits: number;
  lastVisit: string;
  source: string;
  userAgent: string | null;
  durationMs: number;
  clicks: number;
  pages: string[];
};

type IpFilter = { include: string[]; exclude: string[]; excludeHashes: string[] };
type Feedback = { tone: 'success' | 'danger'; text: string };

const list = (value: unknown): string[] => (Array.isArray(value) ? value.filter((one) => typeof one === 'string') : []);
const lines = (value: string) => value.split('\n').map((line) => line.trim());

function parseFilter(raw: string | undefined): IpFilter {
  try {
    const parsed = JSON.parse(raw || '{}');
    return { include: list(parsed.include), exclude: list(parsed.exclude), excludeHashes: list(parsed.excludeHashes) };
  } catch {
    return { include: [], exclude: [], excludeHashes: [] };
  }
}

/**
 * Onglets « Visiteurs » et « Réglages ». Un seul composant, gardé monté : un
 * visiteur ignoré dans la liste apparaît aussitôt dans les réglages.
 */
export default function StatsAdvanced({
  section,
  visitors,
  excludeBots,
  loading,
  onChanged,
  onDirtyChange,
}: {
  /** null : un autre onglet est affiché, les changements en cours sont gardés. */
  section: 'visitors' | 'settings' | null;
  /** null tant que les statistiques ne sont pas chargées. */
  visitors: StatsVisitor[] | null;
  excludeBots: boolean | null;
  loading: boolean;
  /** Recharge les statistiques après un changement de réglage. */
  onChanged: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [filter, setFilter] = useState<IpFilter | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [myIp, setMyIp] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    adminFetch<{ settings: Record<string, string> }>('/api/admin/site-settings?keys=analytics_ip_filter')
      .then((json) => {
        if (mounted) setFilter(parseFilter(json.settings.analytics_ip_filter));
      })
      .catch((e: Error) => {
        if (mounted) setFeedback({ tone: 'danger', text: e.message });
      });
    adminFetch<{ ip: string | null }>('/api/admin/analytics/my-ip')
      .then((json) => {
        if (mounted) setMyIp(json.ip);
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  async function run(action: () => Promise<string>) {
    setBusy(true);
    setFeedback(null);
    try {
      setFeedback({ tone: 'success', text: await action() });
      onChanged();
    } catch (e) {
      setFeedback({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  function change(next: IpFilter) {
    setFilter(next);
    setDirty(true);
    setFeedback(null);
  }

  async function writeFilter(next: IpFilter) {
    const clean: IpFilter = {
      include: next.include.filter(Boolean),
      exclude: next.exclude.filter(Boolean),
      excludeHashes: next.excludeHashes.filter(Boolean),
    };
    await adminFetch('/api/admin/site-settings', {
      method: 'POST',
      body: JSON.stringify({ key: 'analytics_ip_filter', value: JSON.stringify(clean) }),
    });
    setFilter(clean);
    setDirty(false);
  }

  function ignore(visitor: StatsVisitor) {
    if (!filter) return;
    if (visitor.ip) change({ ...filter, exclude: [...new Set([...filter.exclude, visitor.ip])] });
    else if (visitor.ip_hash) {
      change({ ...filter, excludeHashes: [...new Set([...filter.excludeHashes, visitor.ip_hash])] });
    }
  }

  const isIgnored = (visitor: StatsVisitor) =>
    !!filter &&
    ((!!visitor.ip && filter.exclude.includes(visitor.ip)) ||
      (!!visitor.ip_hash && filter.excludeHashes.includes(visitor.ip_hash)));

  async function deleteIgnored() {
    if (!filter) return;
    const hashes = filter.excludeHashes.filter(Boolean);
    const ok = await confirmDialog({
      title: `Supprimer les visites de ${hashes.length} visiteur(s) ?`,
      message: 'Leurs visites seront supprimées définitivement, et ils quitteront la liste des visiteurs ignorés.',
      confirmLabel: 'Supprimer',
      tone: 'danger',
    });
    if (!ok) return;
    await run(async () => {
      const { deleted } = await adminFetch<{ deleted: number }>('/api/admin/analytics/purge', {
        method: 'POST',
        body: JSON.stringify({ hashes }),
      });
      await writeFilter({ ...filter, excludeHashes: [] });
      return `${deleted} visite(s) supprimée(s).`;
    });
  }

  if (!section) return null;

  // Visible dans les deux onglets : on peut enregistrer là où l'on vient d'agir
  const saveBar = (
    <>
      {dirty && filter ? (
        <div className={styles.saveBar}>
          <span>Changements non enregistrés</span>
          <AdminButton
            variant="primary"
            size="sm"
            loading={busy}
            onClick={() =>
              run(async () => {
                await writeFilter(filter);
                return 'Réglages enregistrés.';
              })
            }
          >
            Enregistrer
          </AdminButton>
        </div>
      ) : null}
      {feedback ? <AdminNotice tone={feedback.tone}>{feedback.text}</AdminNotice> : null}
    </>
  );

  if (section === 'settings')
    return (
      <div className={styles.stack}>
        {saveBar}
        <AdminSection title="Robots">
          <ToggleField
            label="Ne pas compter les robots"
            hint="Retire les robots connus, ainsi que les visites de moins de 1,5 seconde sans aucune interaction."
            checked={excludeBots ?? true}
            disabled={busy || excludeBots === null}
            onChange={(next) =>
              run(async () => {
                await adminFetch('/api/admin/analytics/settings', {
                  method: 'POST',
                  body: JSON.stringify({ excludeBots: next }),
                });
                return next ? 'Les robots ne sont plus comptés.' : 'Les robots sont maintenant comptés.';
              })
            }
          />
        </AdminSection>

        <AdminSection
          title="Visites à ignorer"
          description="Vos visites ne sont pas comptées quand vous êtes connecté à l’admin. Ajoutez votre adresse IP pour les ignorer aussi quand vous ne l’êtes pas."
          actions={
            myIp && filter && !filter.exclude.includes(myIp) ? (
              <AdminButton
                size="sm"
                onClick={() => change({ ...filter, exclude: [...filter.exclude.filter(Boolean), myIp] })}
              >
                Ignorer mon adresse IP
              </AdminButton>
            ) : undefined
          }
        >
          {filter ? (
            <>
              <TextField
                label="Adresses IP à ignorer"
                hint="Une adresse par ligne."
                multiline={4}
                value={filter.exclude.join('\n')}
                onChange={(value) => change({ ...filter, exclude: lines(value) })}
              />
              <TextField
                label="Compter uniquement ces adresses IP"
                hint="À laisser vide, sauf pour un test. Les totaux mensuels conservés n’en tiennent pas compte."
                multiline={2}
                value={filter.include.join('\n')}
                onChange={(value) => change({ ...filter, include: lines(value) })}
              />
              {filter.excludeHashes.length ? (
                <div className={styles.actions}>
                  <span className={styles.muted}>
                    {filter.excludeHashes.length} visiteur(s) sans adresse IP connue ignoré(s)
                  </span>
                  <AdminButton size="sm" disabled={busy} onClick={() => change({ ...filter, excludeHashes: [] })}>
                    Ne plus les ignorer
                  </AdminButton>
                  <AdminButton size="sm" variant="dangerGhost" disabled={busy || dirty} onClick={deleteIgnored}>
                    Supprimer leurs visites
                  </AdminButton>
                </div>
              ) : null}
            </>
          ) : null}
        </AdminSection>
      </div>
    );

  if (!visitors) return null;

  return (
    <div className={`${styles.stack} ${loading ? styles.refreshing : ''}`} aria-busy={loading}>
      {saveBar}
      <AdminSection description="Un visiteur correspond à une adresse IP. « Ignorer » retire ses visites des statistiques, une fois le changement enregistré.">
        <StatsTable
          label="Détail des visiteurs"
          rows={visitors}
          rowKey={(row) => row.ip_hash ?? `${row.lastVisit}-${row.userAgent}`}
          columns={[
            {
              title: 'Visiteur',
              render: (row) => (
                <details className={styles.visitor}>
                  <summary>{row.ip ?? 'Adresse IP inconnue'}</summary>
                  <p>Pages : {row.pages.map(formatPage).join(', ')}</p>
                  <p>
                    Plus longue visite : {formatDuration(Math.round(row.durationMs / 1000))} · Clics : {row.clicks}
                  </p>
                  <p>Navigateur : {row.userAgent ?? 'inconnu'}</p>
                </details>
              ),
            },
            { title: 'Lieu', render: (row) => `${formatCity(row.city)} (${formatCountry(row.country)})` },
            { title: 'Provenance', render: (row) => row.source },
            { title: 'Visites', numeric: true, render: (row) => row.visits },
            {
              title: 'Dernière visite',
              render: (row) =>
                new Date(row.lastVisit).toLocaleString('fr-FR', {
                  timeZone: 'Europe/Paris',
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                }),
            },
            {
              title: 'Action',
              render: (row) => (
                <AdminButton
                  size="sm"
                  variant="ghost"
                  disabled={!filter || isIgnored(row) || (!row.ip && !row.ip_hash)}
                  onClick={() => ignore(row)}
                >
                  {isIgnored(row) ? 'Ignoré' : 'Ignorer'}
                </AdminButton>
              ),
            },
          ]}
        />
      </AdminSection>
    </div>
  );
}
