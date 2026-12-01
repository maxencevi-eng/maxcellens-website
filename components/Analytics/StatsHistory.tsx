'use client';

import React, { useEffect, useState } from 'react';
import { AdminNotice, AdminSection } from '../admin';
import StatsTable from './StatsTable';
import { adminFetch, formatMonth, formatNumber } from './statsFormat';
import styles from './StatisticsModal.module.css';

type Month = {
  month: string;
  complete: boolean;
  visitors: number;
  visits: number;
  views: number;
  contacts: number;
};

/** Totaux anonymes mois par mois. Chargés seulement à l'ouverture de cette partie. */
export default function StatsHistory() {
  const [months, setMonths] = useState<Month[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    adminFetch<{ months: Month[] }>('/api/admin/analytics/history')
      .then((json) => { if (mounted) setMonths(json.months); })
      .catch((e: Error) => { if (mounted) setError(e.message); });
    return () => { mounted = false; };
  }, []);

  if (error) return <AdminNotice tone="danger">{error}</AdminNotice>;
  if (!months) return <p className={styles.muted} role="status">Chargement…</p>;

  const current = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' }).slice(0, 7);
  return (
    <AdminSection description="Ces totaux ne contiennent ni adresse IP ni détail des visites. Ils sont conservés quand les données de plus de 3 mois sont supprimées.">
      <StatsTable
        label="Totaux par mois"
        rows={months}
        rowKey={(row) => row.month}
        columns={[
          {
            title: 'Mois',
            render: (row) => (
              <>
                {formatMonth(row.month)}
                {row.month === current ? <span className={styles.tag}>en cours</span> : null}
                {row.complete ? null : <span className={styles.tag}>incomplet</span>}
              </>
            ),
          },
          { title: 'Visiteurs', numeric: true, render: (row) => formatNumber(row.visitors) },
          { title: 'Visites', numeric: true, render: (row) => formatNumber(row.visits) },
          { title: 'Pages vues', numeric: true, render: (row) => formatNumber(row.views) },
          { title: 'Contacts', numeric: true, render: (row) => formatNumber(row.contacts) },
        ]}
      />
    </AdminSection>
  );
}
