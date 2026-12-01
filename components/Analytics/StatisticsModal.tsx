'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AdminModal, AdminNotice, SelectField, TextField } from '../admin';
import StatsAdvanced, { type StatsVisitor } from './StatsAdvanced';
import StatsHistory from './StatsHistory';
import StatsTable from './StatsTable';
import {
  adminFetch,
  formatAction,
  formatCity,
  formatCountry,
  formatDay,
  formatDuration,
  formatNumber,
  formatPage,
} from './statsFormat';
import styles from './StatisticsModal.module.css';

type Totals = { visitors: number; visits: number; views: number; contacts: number };
type Stats = {
  totals: Totals;
  previous: Totals | null;
  partial: boolean;
  contactDetail: { form: number; email: number; phone: number };
  details: { pagesPerVisit: number | null; medianSeconds: number | null; singlePagePercent: number | null };
  daily: { date: string; visits: number; views: number }[];
  pages: { path: string; views: number; visits: number; medianSeconds: number | null }[];
  sources: { source: string; visits: number; contacts: number }[];
  countries: { country: string; visits: number }[];
  cities: { country: string; city: string; visits: number }[];
  actions: { path: string; element: string; count: number }[];
  allCountries: string[];
  visitors: StatsVisitor[];
  excludeBots: boolean;
  onlyIncluded: boolean;
};

const PERIODS = [
  { value: '7', label: '7 derniers jours' },
  { value: '30', label: '30 derniers jours' },
  { value: '90', label: '90 derniers jours' },
  { value: 'current_month', label: 'Mois en cours' },
  { value: 'last_month', label: 'Mois dernier' },
  { value: 'date', label: 'Une journée précise' },
];
const TABS = [
  { id: 'summary', label: 'Résumé' },
  { id: 'pages', label: 'Pages' },
  { id: 'sources', label: 'Provenance' },
  { id: 'places', label: 'Lieux' },
  { id: 'actions', label: 'Actions' },
  { id: 'visitors', label: 'Visiteurs' },
  { id: 'history', label: 'Historique' },
  { id: 'settings', label: 'Réglages' },
];
const ALL_COUNTRIES = 'all';
/** Couleurs vérifiées pour les personnes daltoniennes, sur fond blanc. */
const CHART = { visits: '#2a78d6', views: '#c2621b' };

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Paris' });

function Kpi({ label, value, before, hint }: { label: string; value: number; before?: number; hint: string }) {
  const change = before === undefined ? null : value - before;
  return (
    <div className={styles.kpi}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{formatNumber(value)}</span>
      {change !== null ? (
        <span className={styles.kpiChange}>
          {change === 0 ? '= ' : change > 0 ? `▲ +${formatNumber(change)} ` : `▼ −${formatNumber(-change)} `}
          <span className={styles.muted}>({formatNumber(before ?? 0)} avant)</span>
        </span>
      ) : null}
      <span className={styles.kpiHint}>{hint}</span>
    </div>
  );
}

function Detail({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>
        <strong>{value}</strong> <span className={styles.muted}>{hint}</span>
      </dd>
    </div>
  );
}

function Page({ path }: { path: string }) {
  return (
    <>
      <span className={styles.main}>{formatPage(path)}</span>
      <span className={styles.sub}>{path}</span>
    </>
  );
}

export default function StatisticsModal({ onClose }: { onClose: () => void }) {
  const [period, setPeriod] = useState('30');
  const [date, setDate] = useState(today);
  const [country, setCountry] = useState(ALL_COUNTRIES);
  const [tab, setTab] = useState('summary');
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  /** Onglets déjà ouverts : leur contenu est gardé (chargement, réglages non enregistrés). */
  const [opened, setOpened] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const topRef = useRef<HTMLDivElement | null>(null);
  const lastRequest = useRef(0);

  const load = useCallback(async () => {
    const request = ++lastRequest.current;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (period === 'date') params.set('date', date);
    else if (period.endsWith('month')) params.set('period', period);
    else params.set('days', period);
    if (country !== ALL_COUNTRIES) params.set('country', country);
    try {
      const json = await adminFetch<Stats>(`/api/admin/analytics?${params}`);
      if (request === lastRequest.current) setStats(json);
    } catch (e) {
      if (request !== lastRequest.current) return;
      // Ne jamais laisser les chiffres d'une autre période sous un nouveau filtre
      setStats(null);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (request === lastRequest.current) setLoading(false);
    }
  }, [period, date, country]);

  useEffect(() => {
    load();
  }, [load]);

  function openTab(id: string) {
    setTab(id);
    setOpened((ids) => (ids.includes(id) ? ids : [...ids, id]));
    // Chaque onglet s'affiche depuis le haut
    const body = topRef.current?.parentElement;
    if (body) body.scrollTop = 0;
  }

  // L'historique couvre tous les mois et les réglages valent pour tout : la période n'y change rien
  const usesFilters = tab !== 'history' && tab !== 'settings';
  // Le pays choisi reste dans la liste même sans visite sur la période
  const countryCodes = [...new Set([...(stats?.allCountries ?? []), ...(country === ALL_COUNTRIES ? [] : [country])])];
  const contact = stats?.contactDetail;

  return (
    <AdminModal
      title="Statistiques"
      subtitle="Site public uniquement : l’admin, les galeries clients et le Bureau à la carte ne sont pas comptés."
      size="xl"
      alignTop
      onClose={onClose}
      footer={null}
      tabs={TABS}
      activeTab={tab}
      onTabChange={openTab}
      dirty={dirty}
    >
      <div ref={topRef} />
      {usesFilters ? (
        <div className={styles.filters}>
          <SelectField label="Période" value={period} onChange={setPeriod} options={PERIODS} />
          {period === 'date' ? (
            <TextField label="Jour" type="date" value={date} onChange={(value) => setDate(value || today())} />
          ) : null}
          <SelectField
            label="Pays"
            value={country}
            onChange={setCountry}
            options={[
              { value: ALL_COUNTRIES, label: 'Tous les pays' },
              ...countryCodes.map((code) => ({ value: code, label: formatCountry(code) })),
            ]}
          />
        </div>
      ) : null}

      {error && tab !== 'history' ? <AdminNotice tone="danger">{error}</AdminNotice> : null}
      {!stats && loading && tab !== 'history' ? (
        <p className={styles.muted} role="status">
          Chargement…
        </p>
      ) : null}

      {stats && usesFilters ? (
        <div className={`${styles.stack} ${loading ? styles.refreshing : ''}`} aria-busy={loading}>
          {stats.partial ? (
            <AdminNotice tone="warning">
              Une partie des données de cette période a été effacée par une ancienne purge : les chiffres sont
              inférieurs à la réalité.
            </AdminNotice>
          ) : null}
          {stats.onlyIncluded ? (
            <AdminNotice tone="warning">
              Seules certaines adresses IP sont comptées. Pour tout compter, videz « Compter uniquement ces adresses IP
              » dans l’onglet Réglages.
            </AdminNotice>
          ) : null}

          {tab === 'summary' ? (
            <>
              <div>
                <div className={styles.kpis}>
                  <Kpi
                    label="Visiteurs (estimation)"
                    value={stats.totals.visitors}
                    before={stats.previous?.visitors}
                    hint="Personnes différentes, d’après l’adresse IP"
                  />
                  <Kpi
                    label="Visites"
                    value={stats.totals.visits}
                    before={stats.previous?.visits}
                    hint="Une personne peut venir plusieurs fois"
                  />
                  <Kpi
                    label="Pages vues"
                    value={stats.totals.views}
                    before={stats.previous?.views}
                    hint="Toutes les pages ouvertes"
                  />
                  <Kpi
                    label="Prises de contact"
                    value={stats.totals.contacts}
                    before={stats.previous?.contacts}
                    hint={
                      contact
                        ? `Formulaire : ${contact.form} · E-mail : ${contact.email} · Téléphone : ${contact.phone}`
                        : ''
                    }
                  />
                </div>
                <p className={styles.note}>
                  {stats.previous
                    ? '« Avant » : période précédente de même durée, ou mois précédent (arrêté au même moment si le mois est en cours).'
                    : 'Pas de comparaison : les données de la période précédente ne sont pas complètes.'}{' '}
                  Pour l’e-mail et le téléphone, ce sont les clics qui sont comptés.
                </p>
              </div>

              {stats.daily.length > 1 ? (
                <section>
                  <h3 className={styles.title}>Jour par jour</h3>
                  <div className={styles.chart}>
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={stats.daily} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
                        <CartesianGrid stroke="#eceae3" vertical={false} />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(day) => formatDay(String(day))}
                          minTickGap={28}
                          tick={{ fontSize: 12, fill: '#4a5a56' }}
                          axisLine={{ stroke: '#cfc9bb' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 12, fill: '#4a5a56' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip labelFormatter={(day) => formatDay(String(day), true)} />
                        <Legend formatter={(name) => <span className={styles.legend}>{name}</span>} />
                        <Line
                          dataKey="visits"
                          name="Visites"
                          stroke={CHART.visits}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4 }}
                          isAnimationActive={false}
                        />
                        <Line
                          dataKey="views"
                          name="Pages vues"
                          stroke={CHART.views}
                          strokeWidth={2}
                          dot={false}
                          activeDot={{ r: 4 }}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                  <details className={styles.fold}>
                    <summary>Voir les chiffres de chaque jour</summary>
                    <StatsTable
                      label="Chiffres par jour"
                      rows={[...stats.daily].reverse()}
                      rowKey={(row) => row.date}
                      columns={[
                        { title: 'Jour', render: (row) => formatDay(row.date, true) },
                        { title: 'Visites', numeric: true, render: (row) => row.visits },
                        { title: 'Pages vues', numeric: true, render: (row) => row.views },
                      ]}
                    />
                  </details>
                </section>
              ) : null}

              <section>
                <h3 className={styles.title}>Comportement des visiteurs</h3>
                <dl className={styles.details}>
                  <Detail
                    label="Pages par visite"
                    value={stats.details.pagesPerVisit === null ? '—' : formatNumber(stats.details.pagesPerVisit)}
                    hint="en moyenne"
                  />
                  <Detail
                    label="Temps habituel par page"
                    value={formatDuration(stats.details.medianSeconds)}
                    hint="la moitié des durées mesurées sont plus courtes, l’autre plus longues"
                  />
                  <Detail
                    label="Visites d’une seule page"
                    value={stats.details.singlePagePercent === null ? '—' : `${stats.details.singlePagePercent} %`}
                    hint="souvent normal : la personne a pu trouver ce qu’elle cherchait"
                  />
                </dl>
              </section>
            </>
          ) : null}

          {tab !== 'summary' && tab !== 'visitors' ? (
            <div>
              {tab === 'pages' ? (
                <StatsTable
                  key="pages"
                  label="Pages consultées"
                  rows={stats.pages}
                  rowKey={(row) => row.path}
                  columns={[
                    { title: 'Page', render: (row) => <Page path={row.path} /> },
                    { title: 'Pages vues', numeric: true, render: (row) => formatNumber(row.views) },
                    { title: 'Visites', numeric: true, render: (row) => formatNumber(row.visits) },
                    { title: 'Temps habituel', numeric: true, render: (row) => formatDuration(row.medianSeconds) },
                  ]}
                />
              ) : null}
              {tab === 'sources' ? (
                <>
                  <StatsTable
                    key="sources"
                    label="Provenance des visites"
                    rows={stats.sources}
                    rowKey={(row) => row.source}
                    columns={[
                      { title: 'Provenance', render: (row) => row.source },
                      { title: 'Visites', numeric: true, render: (row) => formatNumber(row.visits) },
                      { title: 'Contacts', numeric: true, render: (row) => formatNumber(row.contacts) },
                    ]}
                  />
                  <p className={styles.note}>
                    Pour suivre un lien que vous partagez, ajoutez <code>?utm_source=instagram</code> à la fin de son
                    adresse (remplacez « instagram » par le nom voulu).
                  </p>
                </>
              ) : null}
              {tab === 'places' ? (
                <div className={styles.columns}>
                  <StatsTable
                    key="countries"
                    label="Visites par pays"
                    rows={stats.countries}
                    rowKey={(row) => row.country}
                    columns={[
                      { title: 'Pays', render: (row) => formatCountry(row.country) },
                      { title: 'Visites', numeric: true, render: (row) => formatNumber(row.visits) },
                    ]}
                  />
                  <StatsTable
                    key="cities"
                    label="Visites par ville"
                    rows={stats.cities}
                    rowKey={(row) => `${row.country}|${row.city}`}
                    columns={[
                      {
                        title: 'Ville (approximative)',
                        render: (row) => `${formatCity(row.city)} (${formatCountry(row.country)})`,
                      },
                      { title: 'Visites', numeric: true, render: (row) => formatNumber(row.visits) },
                    ]}
                  />
                </div>
              ) : null}
              {tab === 'actions' ? (
                <StatsTable
                  key="actions"
                  label="Clics utiles"
                  rows={stats.actions}
                  rowKey={(row) => `${row.path}|${row.element}`}
                  empty="Aucun clic utile sur cette période."
                  columns={[
                    {
                      title: 'Clic sur',
                      render: (row) => {
                        const { label, type } = formatAction(row.element);
                        return (
                          <>
                            <span className={styles.main}>{label}</span>
                            <span className={styles.sub}>{type}</span>
                          </>
                        );
                      },
                    },
                    { title: 'Depuis la page', render: (row) => formatPage(row.path) },
                    { title: 'Clics', numeric: true, render: (row) => formatNumber(row.count) },
                  ]}
                />
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      {opened.includes('history') ? (
        <div hidden={tab !== 'history'}>
          <StatsHistory />
        </div>
      ) : null}

      {opened.includes('visitors') || opened.includes('settings') ? (
        <StatsAdvanced
          section={tab === 'visitors' || tab === 'settings' ? tab : null}
          visitors={stats?.visitors ?? null}
          excludeBots={stats?.excludeBots ?? null}
          loading={loading}
          onChanged={load}
          onDirtyChange={setDirty}
        />
      ) : null}
    </AdminModal>
  );
}
