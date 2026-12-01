const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

/** Charge un fichier TypeScript ; `fakes` remplace des modules (par fin de chemin). */
function load(file, fakes = {}, cache = new Map()) {
  const filename = path.resolve(file);
  if (cache.has(filename)) return cache.get(filename).exports;
  const module = { exports: {} };
  cache.set(filename, module);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  }).outputText;
  const local = (id) => {
    const fake = Object.keys(fakes).find((name) => id.endsWith(name));
    if (fake) return fakes[fake];
    return id.startsWith('.') ? load(path.resolve(path.dirname(filename), id) + '.ts', fakes, cache) : require(id);
  };
  new Function('module', 'exports', 'require', source)(module, module.exports, local);
  return module.exports;
}

const { countMonth, monthRange, monthlyStats, readAll, PAGE_SIZE } = load('lib/monthlyStats.ts');
const { hashIp } = load('lib/analytics.ts');

const RANGE = { since: '2026-11-01T00:00:00.000Z', until: '2026-12-01T00:00:00.000Z' };
const FILTER = { excludeBots: true, excludeHashes: [], includeHashes: null, callerHash: null };
const HUMAN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
let nextId = 0;
const row = (values) => ({ id: String(nextId++).padStart(8, '0'), ...values });
const session = (session_id, more = {}) =>
  row({ session_id, ip_hash: `h-${session_id}`, ip: null, user_agent: HUMAN, created_at: '2026-11-08T10:00:00Z', ...more });

/** Une visite de `seconds` secondes : une page au début, un clic à la fin. */
const visit = (session_id, { at = '2026-11-08T10:00:00Z', seconds = 5, page = '/', element = 'bouton|Voir' } = {}) => [
  row({ session_id, event_type: 'pageview', path: page, element_id: null, created_at: at }),
  row({
    session_id,
    event_type: 'click',
    path: page,
    element_id: element,
    created_at: new Date(Date.parse(at) + seconds * 1000).toISOString(),
  }),
];

test('un mois se lit en UTC, jamais à venir', () => {
  const now = new Date('2026-12-01T13:00:00Z');
  assert.deepEqual(monthRange('2026-11', now), RANGE);
  assert.equal(monthRange('2026-12', now).until, '2027-01-01T00:00:00.000Z');
  for (const wrong of ['2027-01', '2026-13', '2026-1', '', null, '2026-11-01']) {
    assert.equal(monthRange(wrong, now), null);
  }
});

test('les filtres sont ceux des écrans', () => {
  const sessions = [
    session('ok'),
    session('court'),
    session('sans-evenement'),
    session('marque', { is_bot: true }),
    session('robot', { user_agent: 'Googlebot/2.1' }),
    session('admin', { is_authenticated: true }),
    session('exclu'),
  ];
  const events = [
    ...visit('ok'),
    ...visit('court', { seconds: 1 }),
    ...visit('marque'),
    ...visit('robot'),
    ...visit('admin'),
    ...visit('exclu'),
  ];
  const count = (filter) => countMonth(sessions, [], events, RANGE, { ...FILTER, ...filter }).visitors;
  assert.equal(count({ excludeHashes: ['h-exclu'] }), 1);
  assert.equal(count({}), 2);
  assert.equal(count({ includeHashes: ['h-exclu'] }), 1);
  // Robots non exclus : tout compte, sauf les visites connectées.
  assert.equal(count({ excludeBots: false }), 6);
});

test('/view : une visite par session, et seulement les clics externes', () => {
  const link = { page: '/view', element: 'lien externe|Instagram' };
  const sessions = [session('a'), session('b'), session('moi')];
  const events = [
    ...visit('a', link),
    ...visit('a', { ...link, at: '2026-11-08T10:05:00Z' }),
    ...visit('b', { page: '/view/', element: 'lien interne|Contact' }),
    // Un clic externe depuis une autre page, et une visite du mois suivant.
    ...visit('b', { page: '/', element: 'lien externe|YouTube' }),
    ...visit('a', { ...link, at: '2026-12-01T00:00:00Z' }),
    ...visit('moi', link),
  ];
  const all = countMonth(sessions, sessions, events, RANGE, FILTER);
  assert.deepEqual(all, { visitors: 3, viewVisits: 3, linkClicks: 3 });
  // L'IP de l'appelant n'est écartée que des chiffres de /view.
  const mine = countMonth(sessions, sessions, events, RANGE, { ...FILTER, callerHash: 'h-moi' });
  assert.deepEqual(mine, { visitors: 3, viewVisits: 2, linkClicks: 2 });
});

test('tout est lu au-delà de 1000 lignes, et une erreur arrête tout', async () => {
  const rows = Array.from({ length: PAGE_SIZE * 2 }, (_, index) => index);
  const read = await readAll(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
  assert.equal(read.length, rows.length);
  await assert.rejects(
    readAll(async (from) =>
      from === 0 ? { data: rows.slice(0, PAGE_SIZE), error: null } : { data: null, error: { message: 'en panne' } },
    ),
    /en panne/,
  );
});

/** Une fausse base Supabase : mêmes filtres, et la même limite de 1000 lignes. */
function fakeDb(tables, failing = '') {
  return {
    from(table) {
      let rows = [...(tables[table] ?? [])];
      let from = 0;
      let to = PAGE_SIZE - 1;
      const keep = (wanted) => {
        rows = rows.filter(wanted);
        return query;
      };
      const result = () =>
        table === failing
          ? { data: null, error: { message: 'en panne' } }
          : { data: rows.slice(from, Math.min(to + 1, from + PAGE_SIZE)), error: null };
      const query = {
        select: () => query,
        eq: (name, value) => keep((one) => one[name] === value),
        in: (name, values) => keep((one) => values.includes(one[name])),
        gte: (name, value) => keep((one) => Date.parse(one[name]) >= Date.parse(value)),
        lt: (name, value) => keep((one) => Date.parse(one[name]) < Date.parse(value)),
        order: (name) => {
          rows.sort((a, b) => String(a[name]).localeCompare(String(b[name])));
          return query;
        },
        range: (first, last) => {
          from = first;
          to = last;
          return query;
        },
        limit: (count) => {
          to = count - 1;
          return query;
        },
        maybeSingle: async () => ({ ...result(), data: result().data?.[0] ?? null }),
        then: (done, failed) => Promise.resolve(result()).then(done, failed),
      };
      return query;
    },
  };
}

function tables() {
  const ids = Array.from({ length: 1200 }, (_, index) => `s${index}`);
  return {
    site_settings: [{ key: 'analytics_ip_filter', value: JSON.stringify({ exclude: ['1.2.3.4'] }) }],
    analytics_sessions: [
      session('avant', { created_at: '2026-10-31T23:58:00Z' }),
      ...ids.map((id) => session(id)),
      session('exclu', { ip_hash: hashIp('1.2.3.4') }),
    ],
    analytics_events: [
      // Commencée en octobre, elle voit /view en novembre : une visite de /view seulement.
      ...visit('avant', { at: '2026-10-31T23:58:00Z', seconds: 1 }),
      ...visit('avant', { at: '2026-11-01T00:01:00Z', page: '/view', element: 'lien externe|Instagram' }),
      ...ids.flatMap((id) => visit(id)),
      ...visit('exclu', { page: '/view' }),
    ],
  };
}

test('un mois entier est compté, et on sait quand il est incomplet', async () => {
  const data = tables();
  assert.deepEqual(await monthlyStats(fakeDb(data), '2026-11', RANGE, null), {
    month: '2026-11',
    complete: true,
    visitors: 1200,
    viewVisits: 1,
    linkClicks: 1,
  });
  // Plus rien d'avant le mois : il a pu être purgé en partie.
  data.analytics_sessions = data.analytics_sessions.filter((one) => one.session_id !== 'avant');
  assert.equal((await monthlyStats(fakeDb(data), '2026-11', RANGE, null)).complete, false);
  for (const table of Object.keys(data)) {
    await assert.rejects(monthlyStats(fakeDb(data, table), '2026-11', RANGE, null), /en panne/);
  }
});

test('la route demande sa clé et ne rend que des totaux', async () => {
  const key = 'k'.repeat(43);
  const NextResponse = { json: (body, init) => new Response(JSON.stringify(body), init) };
  const route = (db) =>
    load('app/api/stats/monthly/route.ts', {
      'next/server': { NextResponse },
      supabaseAdmin: { supabaseAdmin: db },
    }).GET;
  const ask = (get, given, month = '2026-11') =>
    get(
      new Request(`https://site.test/api/stats/monthly?month=${month}`, {
        headers: given ? { authorization: `Bearer ${given}` } : {},
      }),
    );
  const previous = process.env.BERNARD_STATS_KEY;
  const log = console.error;
  console.error = () => {};
  try {
    const get = route(fakeDb(tables()));
    delete process.env.BERNARD_STATS_KEY;
    assert.equal((await ask(get, '')).status, 503);
    for (const short of ['', 'trop-court']) {
      process.env.BERNARD_STATS_KEY = short;
      assert.equal((await ask(get, short)).status, 503);
    }
    process.env.BERNARD_STATS_KEY = key;
    for (const wrong of ['', 'x', `${key}k`]) assert.equal((await ask(get, wrong)).status, 401);
    assert.equal((await ask(get, key, '2026-99')).status, 400);
    const found = await ask(get, key);
    assert.equal(found.status, 200);
    assert.equal(found.headers.get('cache-control'), 'no-store');
    assert.deepEqual(Object.keys(await found.json()).sort(), [
      'complete',
      'linkClicks',
      'month',
      'viewVisits',
      'visitors',
    ]);
    const broken = await ask(route(fakeDb(tables(), 'analytics_events')), key);
    assert.equal(broken.status, 500);
    assert.ok(!(await broken.text()).includes('en panne'));
  } finally {
    console.error = log;
    if (previous === undefined) delete process.env.BERNARD_STATS_KEY;
    else process.env.BERNARD_STATS_KEY = previous;
  }
});
