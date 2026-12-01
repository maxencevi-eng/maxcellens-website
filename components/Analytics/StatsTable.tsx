'use client';

import React, { useState } from 'react';
import { AdminButton, AdminEmpty } from '../admin';
import styles from './StatisticsModal.module.css';

const FIRST_ROWS = 10;

export type StatsColumn<Row> = {
  title: string;
  render: (row: Row) => React.ReactNode;
  /** Nombre : aligné à droite. */
  numeric?: boolean;
};

/** Tableau des statistiques : les 10 premières lignes, puis toutes sur demande. */
export default function StatsTable<Row>({
  label,
  rows,
  columns,
  rowKey,
  empty = 'Aucune donnée sur cette période.',
}: {
  label: string;
  rows: Row[];
  columns: StatsColumn<Row>[];
  rowKey: (row: Row) => string;
  empty?: string;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <AdminEmpty>{empty}</AdminEmpty>;

  return (
    <>
      <div className={styles.tableWrap}>
        <table className={styles.table} aria-label={label}>
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column.title} scope="col" className={column.numeric ? styles.numeric : undefined}>
                  {column.title}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(all ? rows : rows.slice(0, FIRST_ROWS)).map((row) => (
              <tr key={rowKey(row)}>
                {columns.map((column) => (
                  <td key={column.title} className={column.numeric ? styles.numeric : undefined}>
                    {column.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > FIRST_ROWS ? (
        <div className={styles.more}>
          <AdminButton variant="ghost" size="sm" onClick={() => setAll(!all)}>
            {all ? 'Réduire' : `Tout afficher (${rows.length})`}
          </AdminButton>
        </div>
      ) : null}
    </>
  );
}
