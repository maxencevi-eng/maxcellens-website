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

const { monthRange, monthlyStats } = load('lib/monthlyStats.ts');
const stats = load('lib/analyticsStats.ts');
const { PAGE_SIZE, readAll } = stats;
const { addDays, resolvePeriod, startOfDay } = load('lib/analyticsPeriod.ts');
const { isPublicPath } = load('lib/analyticsShared.ts');
const { monthlyHistory, purgeBefore } = load('lib/analyticsArchive.ts');
const { hashIp } = load('lib/analytics.ts');

// Minuit à Paris : 23 h UTC la veille, en hiver
const RANGE = { since: '2026-10-31T23:00:00.000Z', until: '2026-11-30T23:00:00.000Z' };
const FILTER = { excludeBots: true, excludeHashes: [], includeHashes: null };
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

/** Jeu de données prêt à calculer. */
const dataset = (sessions, events) => {
  const bySession = new Map();
  for (const event of events) bySession.set(event.session_id, [...(bySession.get(event.session_id) ?? []), event]);
  return { sessions, events: bySession };
};
const event = (session_id, seconds, values) =>
  row({
    session_id, event_type: 'pageview', path: '/', element_id: null, duration: null,
    created_at: new Date(Date.parse('2026-11-08T10:00:00Z') + seconds * 1000).toISOString(),
    ...values,
  });

test('les mois et les jours suivent l’heure de Paris, été comme hiver', () => {
  const now = new Date('2026-12-01T13:00:00Z');
  assert.deepEqual(monthRange('2026-11', now), RANGE);
  assert.equal(monthRange('2026-10', now).since, '2026-09-30T22:00:00.000Z');
  for (const wrong of ['2027-01', '2026-13', '2026-1', '', null, '2026-11-01']) {
    assert.equal(monthRange(wrong, now), null);
  }
  // Jours de changement d'heure
  assert.equal(startOfDay('2026-03-29').toISOString(), '2026-03-28T23:00:00.000Z');
  assert.equal(startOfDay('2026-03-30').toISOString(), '2026-03-29T22:00:00.000Z');
  assert.equal(startOfDay('2026-10-25').toISOString(), '2026-10-24T22:00:00.000Z');
  assert.equal(startOfDay('2026-10-26').toISOString(), '2026-10-25T23:00:00.000Z');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

test('la période précédente s’arrête à la même heure, sans jamais chevaucher', () => {
  const now = new Date('2026-12-01T13:00:00Z');
  const ask = (query) => resolvePeriod(new URLSearchParams(query), now);
  const month = ask('days=30');
  assert.equal(month.days.length, 30);
  assert.equal(month.days[29], '2026-12-01');
  assert.deepEqual(month.previous, { since: '2026-10-02T22:00:00.000Z', until: '2026-11-01T13:00:00.000Z' });
  assert.deepEqual(ask('period=current_month').previous, {
    since: '2026-10-31T23:00:00.000Z', until: '2026-11-01T13:00:00.000Z',
  });
  const last = ask('period=last_month');
  assert.deepEqual([last.since, last.until, last.previous.until], [RANGE.since, RANGE.until, RANGE.since]);
  assert.deepEqual(ask('date=2026-11-10').days, ['2026-11-10']);
  assert.equal(ask('date=2026-02-31').days.length, 30);
});

test('seul le site public compte', () => {
  for (const path of ['/', '/galeries', '/galeries/mariage', '/animation', '/animation/', '/view', '/clients']) {
    assert.equal(isPublicPath(path), true, path);
  }
  for (const path of ['/admin', '/admin/galeries', '/client/a', '/partage/b?x=1', '/bac', '/animation/technique', '/Client/a']) {
    assert.equal(isPublicPath(path), false, path);
  }
  const visits = stats.buildVisits(
    dataset([session('a'), session('b')], [...visit('a', { page: '/partage/x' }), ...visit('b'), ...visit('b', { page: '/client/y' })]),
    FILTER,
  );
  assert.deepEqual(stats.countTotals(visits), { visitors: 1, visits: 1, views: 1, contacts: 0 });
});

test('un départ n’est pas une page vue, et son temps ne compte qu’une fois', () => {
  const data = dataset([session('ancien'), session('nouveau')], [
    // Ancienne collecte : départs enregistrés comme des pages vues, en double
    event('ancien', 0, {}),
    event('ancien', 20, { duration: 20 }),
    event('ancien', 20, { duration: 20 }),
    event('ancien', 21, { path: '/contact/' }),
    event('ancien', 9000, { path: '/contact', duration: 8979 }),
    // Nouvelle collecte
    event('nouveau', 0, {}),
    event('nouveau', 5, { event_type: 'custom', element_id: 'leave', duration: 5 }),
    event('nouveau', 60, { event_type: 'custom', element_id: 'leave', duration: 12 }),
  ]);
  const [old, recent] = stats.buildVisits(data, FILTER);
  assert.deepEqual(old.views, [{ path: '/', seconds: 20 }, { path: '/contact', seconds: 1800 }]);
  assert.deepEqual(recent.views, [{ path: '/', seconds: 12 }]);
  const summary = stats.summarize([old, recent], ['2026-11-08', '2026-11-09']);
  assert.deepEqual(summary.details, { pagesPerVisit: 1.5, medianSeconds: 20, singlePagePercent: 50 });
  assert.deepEqual(summary.daily, [
    { date: '2026-11-08', visits: 2, views: 3 },
    { date: '2026-11-09', visits: 0, views: 0 },
  ]);
});

test('robots, visites courtes et IP exclues sont écartés, pas les vrais visiteurs', () => {
  const sessions = [
    session('ok'),
    session('court'),
    session('court-humain'),
    session('sans-evenement'),
    session('marque', { is_bot: true }),
    session('automate', { user_agent: `${HUMAN} HeadlessChrome/120.0` }),
    // Marqué robot par l'ancienne règle Facebook, aujourd'hui reconnu comme visiteur
    session('facebook', { is_bot: true, ip: '82.1.2.3', user_agent: `${HUMAN} [FB_IAB/FB4A;FBAV/400]` }),
    session('admin', { is_authenticated: true }),
    session('exclu'),
  ];
  const events = [
    ...visit('ok'),
    ...visit('court', { seconds: 1 }),
    event('court-humain', 0, {}),
    event('court-humain', 1, { event_type: 'custom', element_id: 'human' }),
    ...['marque', 'automate', 'facebook', 'admin', 'exclu'].flatMap((id) => visit(id)),
  ];
  const kept = (filter) =>
    stats.buildVisits(dataset(sessions, events), { ...FILTER, ...filter }).map((one) => one.session.session_id);
  assert.deepEqual(kept({ excludeHashes: ['h-exclu'] }), ['ok', 'court-humain', 'facebook']);
  assert.deepEqual(kept({ includeHashes: ['h-exclu'] }), ['exclu']);
  assert.equal(kept({ excludeBots: false }).length, 7);
});

test('une personne revenue deux fois : un visiteur, deux visites, des contacts sans doublon', () => {
  const click = (element_id) => event('a', 10, { event_type: 'click', element_id });
  const data = dataset([session('a', { ip_hash: 'x' }), session('b', { ip_hash: 'x' })], [
    event('a', 0, {}),
    click('contact|email'),
    click('lien externe|email — Écrire'),
    click('lien externe|06 74 96 64 58'),
    click('élément|Texte'),
    click('id|Accueil|CTA Contact'),
    event('a', 12, { event_type: 'custom', element_id: 'contact|formulaire' }),
    ...visit('b', { element: 'menu mobile|' }),
  ]);
  const summary = stats.summarize(stats.buildVisits(data, FILTER), ['2026-11-08']);
  assert.deepEqual(summary.totals, { visitors: 1, visits: 2, views: 2, contacts: 3 });
  assert.deepEqual(summary.contactDetail, { form: 1, email: 1, phone: 1 });
  assert.deepEqual(summary.actions, [{ path: '/', element: 'id|Accueil|CTA Contact', count: 1 }]);
});

test('chaque provenance a le bon nom', () => {
  const expected = {
    '': stats.DIRECT,
    'https://www.maxcellens.com/contact': stats.DIRECT,
    'https://www.google.com/': 'Google',
    'https://www.google.co.uk/': 'Google',
    'https://mail.google.com/': 'E-mail',
    'https://l.instagram.com/': 'Instagram',
    'https://fr.pinterest.com/': 'Pinterest',
    'https://t.co/abc': 'Twitter / X',
    'https://www.netflix.com/': 'netflix.com',
    'android-app://com.linkedin.android/': 'LinkedIn',
    'utm:ig': 'Instagram',
    'utm:LinkedIn': 'LinkedIn',
    'utm:salon-2026': 'Campagne « salon-2026 »',
  };
  for (const [from, label] of Object.entries(expected)) assert.equal(stats.sourceLabel(from), label, from);
});

test('/view : une visite par session, et seulement les clics vers l’extérieur', () => {
  const link = { page: '/view', element: 'lien externe|Instagram' };
  const data = dataset([session('a'), session('b'), session('moi')], [
    ...visit('a', link),
    ...visit('a', { ...link, at: '2026-11-08T10:05:00Z' }),
    ...visit('b', { page: '/view/', element: 'lien interne|Contact' }),
    ...visit('b', { page: '/', element: 'lien externe|YouTube' }),
    ...visit('moi', { ...link, element: 'contact|email' }),
  ]);
  const visits = stats.buildVisits(data, FILTER);
  const count = (caller) => {
    const onView = stats.viewPageVisits(visits, caller);
    return [onView.length, stats.countLinkClicks(onView)];
  };
  assert.deepEqual(count(null), [3, 3]);
  assert.deepEqual(count('h-moi'), [2, 2]);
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
function fakeDb(tables, failing = '', failingDelete = '') {
  return {
    from(table) {
      let rows = [...(tables[table] ?? [])];
      let from = 0;
      let to = PAGE_SIZE - 1;
      let removing = false;
      const keep = (wanted) => {
        rows = rows.filter(wanted);
        return query;
      };
      const result = () => {
        if (table === failing || (removing && table === failingDelete)) {
          return { data: null, error: { message: 'en panne' } };
        }
        if (removing) {
          const gone = new Set(rows);
          tables[table] = tables[table].filter((one) => !gone.has(one));
          return { data: null, error: null };
        }
        return { data: rows.slice(from, Math.min(to + 1, from + PAGE_SIZE)), error: null };
      };
      const query = {
        select: () => query,
        delete: () => {
          removing = true;
          return query;
        },
        upsert: async (value, options = {}) => {
          if (table === failing) return { error: { message: 'en panne' } };
          if (options.ignoreDuplicates && tables[table]?.some((one) => one.key === value.key)) return { error: null };
          tables[table] = [...(tables[table] ?? []).filter((one) => one.key !== value.key), value];
          return { error: null };
        },
        like: (name, pattern) => keep((one) => String(one[name]).startsWith(pattern.replace('%', ''))),
        eq: (name, value) => keep((one) => one[name] === value),
        in: (name, values) => {
          assert.ok(values.length <= 100, 'une liste trop longue serait refusée par Supabase');
          return keep((one) => values.includes(one[name]));
        },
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
      session('avant', { created_at: '2026-10-31T22:58:00Z' }),
      ...ids.map((id) => session(id)),
      session('exclu', { ip_hash: hashIp('1.2.3.4') }),
    ],
    analytics_events: [
      // Commencée le 31 octobre à 23 h 58, heure de Paris : elle compte en octobre.
      ...visit('avant', { at: '2026-10-31T22:58:00Z', page: '/view', element: 'lien externe|Instagram' }),
      ...visit(ids[0], { page: '/view', element: 'lien externe|Instagram' }),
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

test('une purge archive d’abord le mois, puis supprime ; l’archive ne change plus', async () => {
  const data = tables();
  const now = new Date('2026-12-20T12:00:00Z');
  const first = await purgeBefore(fakeDb(data), '2026-11-08T09:00:00.000Z', now);
  assert.deepEqual(first, { deleted: 1, archived: ['2026-10'] });

  // La coupure tombe au milieu de novembre : tout novembre est archivé avant
  const before = await monthlyStats(fakeDb(data), '2026-11', RANGE, null);
  const second = await purgeBefore(fakeDb(data), '2026-11-08T11:00:00.000Z', now);
  assert.deepEqual(second, { deleted: 1201, archived: ['2026-11'] });
  assert.equal(data.analytics_sessions.length, 0);
  assert.equal(data.analytics_events.length, 0);
  assert.equal(before.complete, true);
  assert.deepEqual(await monthlyStats(fakeDb(data), '2026-11', RANGE, null), before);

  assert.deepEqual(await purgeBefore(fakeDb(data), '2026-11-30T00:00:00.000Z', now), { deleted: 0, archived: [] });
  const history = await monthlyHistory(fakeDb(data), now);
  assert.deepEqual(history.map((one) => [one.month, one.visits, one.complete]), [
    ['2026-11', 1200, true],
    ['2026-10', 1, false],
  ]);
  const saved = data.site_settings.filter((one) => one.key.startsWith('analytics_month_'));
  assert.ok(saved.every((one) => !/ip|hash|session|agent/i.test(one.value)));
});

test('si l’archivage échoue, rien n’est supprimé ; une suppression interrompue peut reprendre', async () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const data = tables();
  const total = data.analytics_sessions.length;
  await assert.rejects(purgeBefore(fakeDb(data, 'site_settings'), RANGE.until, now), /en panne/);
  assert.equal(data.analytics_sessions.length, total);

  await assert.rejects(purgeBefore(fakeDb(data, '', 'analytics_sessions'), RANGE.until, now), /en panne/);
  const archived = await monthlyStats(fakeDb(data), '2026-11', RANGE, null);
  assert.equal(archived.visitors, 1200);
  assert.equal((await purgeBefore(fakeDb(data), RANGE.until, now)).deleted, total);
  assert.deepEqual(await monthlyStats(fakeDb(data), '2026-11', RANGE, null), archived);
});

test('une purge lancée deux fois ne remplace jamais un total déjà enregistré', async () => {
  const now = new Date('2026-12-20T12:00:00Z');
  const data = tables();
  const expected = await monthlyStats(fakeDb(data), '2026-11', RANGE, null);

  // La seconde purge n'a pas vu l'archive, puis calcule novembre alors que tout est déjà supprimé
  const late = structuredClone(data);
  await purgeBefore(fakeDb(data), RANGE.until, now);
  const saved = data.site_settings;
  late.analytics_sessions = late.analytics_sessions.slice(0, 5);
  const db = fakeDb(late);
  const slow = {
    from: (table) => {
      const query = db.from(table);
      const upsert = query.upsert;
      query.upsert = async (...args) => {
        late.site_settings = [...saved];
        return upsert(...args);
      };
      return query;
    },
  };
  await purgeBefore(slow, RANGE.until, now);
  assert.deepEqual(await monthlyStats(fakeDb(late), '2026-11', RANGE, null), expected);
});

test('un ticket de ZIP ne peut être ni inventé ni modifié', () => {
  process.env.GALLERY_SECRET ??= 'x'.repeat(40);
  const { makeDownloadTicket, readDownloadTicket } = load('lib/clientGalleries/security.ts');
  const entries = [{ gallery_id: 'g1', visitor_id: null, meta: { scope: 'all' } }];
  const ticket = makeDownloadTicket(entries);
  assert.deepEqual(readDownloadTicket(ticket).entries, entries);
  assert.notEqual(readDownloadTicket(makeDownloadTicket(entries)).id, readDownloadTicket(ticket).id);
  const forged = Buffer.from(JSON.stringify({ id: 'a', exp: 9e9, entries })).toString('base64url');
  for (const wrong of [null, 5, '', 'a.b', `${forged}.${ticket.split('.')[1]}`]) {
    assert.equal(readDownloadTicket(wrong), null);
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
