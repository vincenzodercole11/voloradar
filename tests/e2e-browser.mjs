import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dropMessage } from '../supabase/functions/price-watch/drops.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/opt/pw-browsers/chromium'
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function startStaticServer() {
  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    let pathname = reqUrl.pathname;
    if (pathname.startsWith('/voloradar/')) {
      pathname = pathname.slice('/voloradar'.length);
    }
    if (pathname === '/' || pathname === '/voloradar') pathname = '/index.html';

    if (pathname === '/js/env.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(
        `window.__VOLORADAR_ENV__ = { SUPABASE_URL: "https://mock.supabase.co", SUPABASE_ANON_KEY: "sb_publishable_mock_key" };`
      );
      return;
    }

    const safePath = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(PUBLIC_DIR, safePath);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
    res.end(fs.readFileSync(filePath));
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${port}/voloradar/` });
    });
  });
}

function launchHeadlessChrome(chromeBin, userDataDir) {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      chromeBin,
      [
        '--headless=new',
        '--no-sandbox',
        '--disable-gpu',
        '--disable-dev-shm-usage',
        '--disable-extensions',
        '--disable-background-networking',
        '--disable-sync',
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${userDataDir}`,
        '--remote-debugging-port=0',
        'about:blank'
      ],
      { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, DBUS_SESSION_BUS_ADDRESS: '/dev/null' } }
    );

    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. Stderr: ${stderr}`));
    }, 30000);

    proc.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const match = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timer);
        const wsUrl = match[1];
        const portMatch = wsUrl.match(/:(\d+)\//);
        resolve({ proc, debugPort: Number(portMatch[1]) });
      }
    });

    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function connectCdpPage(debugPort) {
  const listRes = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
  const targets = await listRes.json();
  const pageTarget = targets.find((t) => t.type === 'page');
  assert.ok(pageTarget, 'Expected a Chrome page target');

  const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const exceptions = [];
  const consoleErrors = [];

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
      return;
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const details = msg.params?.exceptionDetails;
      const text = details?.exception?.description || details?.text || 'Unknown runtime exception';
      exceptions.push(text);
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
      if (!text.includes('fonts.googleapis.com') && !text.includes('ERR_NAME_NOT_RESOLVED')) {
        consoleErrors.push(text);
      }
    }
  });

  function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function evaluate(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(
        `Evaluation failed: ${res.exceptionDetails.exception?.description || res.exceptionDetails.text}`
      );
    }
    return res.result?.value;
  }

  await send('Page.enable');
  await send('Runtime.enable');

  return { ws, send, evaluate, exceptions, consoleErrors };
}

// Supabase e API prezzi simulati, comandabili dal test tramite window.__mock
const MOCK_SCRIPT = `
(() => {
  if (location.protocol === 'about:') return; // pagina vuota tra una navigazione e l'altra: niente localStorage
  const DB = '__mock_db__', SESSION = '__mock_session__';
  const readDb = () => JSON.parse(localStorage.getItem(DB) || '{"trips":{},"traveler_profiles":{},"price_checks":{},"push_subscriptions":{}}');
  const mock = window.__mock = { mode: 'ok', bump: 0, calls: [], ground: [], votes: {}, readDb, writeDb: (db) => localStorage.setItem(DB, JSON.stringify(db)) };
  window.__VOLORADAR_CREATE_SUPABASE_CLIENT__ = () => {
    const session = () => JSON.parse(localStorage.getItem(SESSION) || 'null');
    return {
      auth: {
        getSession: async () => ({ data: { session: session() } }),
        getUser: async () => ({ data: { user: session()?.user || null } }),
        onAuthStateChange: () => ({}),
        signInWithPassword: async ({ email, password }) => {
          if (password === 'sbagliata') return { data: {}, error: new Error('Invalid login credentials') };
          const s = { user: { id: 'u1', email, user_metadata: {} } };
          localStorage.setItem(SESSION, JSON.stringify(s));
          return { data: { user: s.user, session: s }, error: null };
        },
        signOut: async () => { localStorage.removeItem(SESSION); return {}; }
      },
      rpc: async (name, { trip }) => {
        const db = readDb(), row = db.trips[trip];
        if (!row) return { data: null, error: null };
        row.share_token = name === 'share_trip' ? row.share_token || 'ab'.repeat(16) : null;
        localStorage.setItem(DB, JSON.stringify(db));
        return { data: row.share_token, error: null };
      },
      from(table) {
        const pk = { trips: 'id', push_subscriptions: 'endpoint' }[table] || 'user_id';
        const filters = []; let op = 'select', row;
        const run = () => {
          const db = readDb();
          const hit = Object.values(db[table]).filter((r) => filters.every(([k, v]) => r[k] === v));
          if (op === 'upsert') db[table][row[pk]] = { ...db[table][row[pk]], ...row };
          if (op === 'delete') hit.forEach((r) => delete db[table][r[pk]]);
          if (op !== 'select') localStorage.setItem(DB, JSON.stringify(db));
          return hit;
        };
        const q = {
          select: () => q, order: () => q, limit: () => q, eq: (k, v) => (filters.push([k, v]), q),
          upsert: (r) => (op = 'upsert', row = r, q), delete: () => (op = 'delete', q),
          maybeSingle: async () => ({ data: run()[0] || null, error: null }),
          single: async () => ({ data: run()[0] || row, error: null }),
          then: (ok, ko) => Promise.resolve({ data: run(), error: null }).then(ok, ko)
        };
        return q;
      }
    };
  };
  // Il servizio di notifiche del browser richiede Internet: qui è simulato
  let permission = localStorage.getItem('__mock_perm__') || 'default', sub = null;
  Object.defineProperty(Notification, 'permission', { get: () => permission });
  Notification.requestPermission = async () => { permission = mock.answer || 'granted'; localStorage.setItem('__mock_perm__', permission); return permission; };
  PushManager.prototype.getSubscription = async () => sub;
  PushManager.prototype.subscribe = async ({ applicationServerKey }) => {
    const endpoint = 'https://fcm.googleapis.com/fcm/send/' + Math.random();
    return sub = { endpoint, options: { applicationServerKey: applicationServerKey.buffer }, toJSON: () => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: async () => { sub = null; return true; } };
  };
  const realFetch = window.fetch;
  window.fetch = async (url, opts) => {
    if (String(url).includes('price-watch')) return new Response('{"publicKey":"BAAB"}');
    if (String(url).includes('mymemory') && String(url).includes('Sold')) return new Response('{"responseStatus":429}', { status: 429 });
    if (String(url).includes('mymemory')) return new Response(JSON.stringify({ responseStatus: 200, responseData: { translatedText: new URL(url).searchParams.get('q').split('\\n').map((l) => 'IT ' + l).join('\\n') } }));
    if (String(url).includes('api.transitous.org')) {
      const u = new URL(url), q = u.searchParams;
      mock.ground.push(Object.fromEntries(q));
      if (u.pathname.endsWith('geocode')) return new Response(JSON.stringify(['JP', 'KR'].map((country) => ({ type: 'PLACE', name: q.get('text'), country, lat: 35, lon: country === 'JP' ? 135 : 127 }))));
      const p = { tz: 'Asia/Tokyo' }, t = (h) => q.get('time').slice(0, 8) + '23T0' + h + ':00Z';
      return new Response(JSON.stringify(q.get('directModes') ? { direct: [{ duration: 16200, legs: [{ distance: 456000 }] }] } : q.get('transitModes').startsWith('BUS') ? { itineraries: [] } : { itineraries: [
        { legs: [{ mode: 'HIGHSPEED_RAIL', displayName: 'のぞみ15号', agencyName: 'JR', from: p, to: p, startTime: t('0:12'), endTime: t('2:23'), duration: 7860 }] }] }));
    }
    if (String(url).includes('open-meteo')) return new Response(JSON.stringify({ daily: { temperature_2m_max: [18, 20], temperature_2m_min: [9, 11], precipitation_sum: [0, 4] } }));
    if (String(url).includes('rpc/shared_votes')) return new Response(JSON.stringify(Object.fromEntries(Object.entries(mock.votes).filter(([, on]) => on).map(([id]) => [id, { n: 1, mine: true }]))));
    if (String(url).includes('rpc/vote_item')) { const v = JSON.parse(opts.body); mock.votes[v.item] = v.liked; return new Response(null, { status: 204 }); }
    if (String(url).includes('rpc/shared_trip')) {
      const row = Object.values(readDb().trips).find((r) => r.share_token === JSON.parse(opts.body).token);
      return new Response(JSON.stringify(row ? { ...row.days_json, jobs: undefined, id: row.id } : null));
    }
    if (!String(url).includes('routestack-proxy')) return realFetch(url, opts);
    const { action, params } = JSON.parse(opts.body);
    mock.calls.push({ action, params });
    await new Promise((r) => setTimeout(r, 15));
    if (mock.mode === 'error') return new Response('{"ok":false,"error":"boom"}');
    if (mock.mode === 'empty') return new Response('{"ok":true,"items":[]}');
    const day = Number(params.departureDate?.slice(8) || 0);
    const leg = (o, d, stops) => ({ origin: o, destination: d, departureTime: '09:00', arrivalTime: '12:10', durationMinutes: 190 + stops * 120, stops, layovers: stops ? ['FRA', 'MUC'] : [] });
    const flight = (code, name, price, stops) => ({ id: code, airlineCode: code, airlineName: name, flightNumber: code + ' 1', price: price + mock.bump, outbound: { ...leg('ROM', 'LIS', stops), overnight: stops > 0 }, inbound: params.returnDate ? leg('LIS', 'ROM', stops) : null });
    const acts = (n, from) => Array.from({ length: n }, (_, i) => ({ id: 'p' + (from + i), title: 'Tour ' + (from + i), price: 10 }));
    const items = params.text === 'tanti' ? (params.page === 2 ? acts(5, 24) : acts(24, 0)) : {
      flights: [flight('AZ', 'ITA Airways', 300 + (day % 7) * 20, 0), flight('LH', '<b>Lufthansa</b>', 200 + (day % 7) * 20, 2)],
      hotels: [{ id: 'h1', name: 'Casa Alfama', area: 'Alfama', stars: 3, rating: 4.4, totalPrice: 500 + mock.bump }, { id: 'h2', name: 'Hotel Baixa', area: 'Baixa', stars: 4, rating: 4.6, breakfastIncluded: true, totalPrice: 700 }],
      cars: [{ id: 'c1', name: 'Fiat 500 or similar', company: 'Avis', seats: 4, automatic: false, price: 120, freeCancellation: true }],
      activities: [{ id: 'a1', title: 'Giro in tram 28', description: 'Hill tour.\\nAudio <b>guide</b>', price: 20, durationHours: 1.5 }, { id: 'a2', title: 'Oceanario', description: 'Sold out text', price: null }]
    }[action];
    return new Response(JSON.stringify({ ok: true, items }));
  };
  window.$ = (s) => document.querySelector(s);
  window.$$ = (s) => [...document.querySelectorAll(s)];
  window.wait = async (test, what, tries = 200) => {
    for (let i = 0; i < tries; i++) { if (test()) return; await new Promise((r) => setTimeout(r, 20)); }
    throw new Error('Attesa scaduta: ' + what + ' | ' + document.body.innerText.slice(0, 600));
  };
  window.tap = async (s) => { const el = typeof s === 'string' ? $(s) : s; if (!el) throw new Error('Manca ' + s); if (el.disabled) throw new Error('Disabilitato ' + s); el.click(); await new Promise((r) => setTimeout(r, 0)); };
  window.type = (s, v) => { const el = $(s); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.key = (s, k) => $(s).dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  window.total = () => Number($('.total-value').textContent.replace(/[^0-9]/g, ''));
  window.idle = () => wait(() => !$('.loading') && !$('.bar.is-loading'), 'fine ricerche');
  window.noOverflow = () => document.documentElement.scrollWidth <= innerWidth;
})();
`;

async function runBrowserE2ETests() {
  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    if (process.env.CI) throw new Error('Chrome non trovato: in CI i test del browser sono obbligatori');
    console.warn('Test del browser saltati: Chrome non trovato (imposta CHROME_BIN)');
    return;
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voloradar-e2e-'));
  const { server, baseUrl } = await startStaticServer();
  let chrome = null;
  let cdp = null;

  try {
    chrome = await launchHeadlessChrome(chromeBin, userDataDir);
    cdp = await connectCdpPage(chrome.debugPort);

    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK_SCRIPT });
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true });

    const go = async (url) => {
      await cdp.send('Page.navigate', { url: 'about:blank' });
      await cdp.send('Page.navigate', { url });
      for (let i = 0; i < 100; i++) {
        if (await cdp.evaluate(`Boolean(document.querySelector('#app main'))`).catch(() => false)) return;
        await new Promise((r) => setTimeout(r, 50));
      }
      throw new Error(`Pagina non avviata: ${cdp.exceptions.join('; ')}`);
    };
    const step = async (name, body) => {
      let out;
      try {
        out = await cdp.evaluate(`(async () => { ${body} })()`);
      } catch (err) {
        throw new Error(`[${name}] ${err.message}`);
      }
      assert.deepEqual(cdp.exceptions, [], `[${name}] eccezioni nella pagina`);
      assert.deepEqual(cdp.consoleErrors, [], `[${name}] errori in console`);
      return out;
    };

    await go(baseUrl);
    const created = await step('nuovo viaggio', `
      await tap('[data-do="new-trip"]');
      type('#placeInput', 'lisbona'); key('#placeInput', 'Enter');
      await tap('[data-month="1"]'); await tap('[data-month="1"]');
      const days = $$('[data-iso]');
      const dep = days[9].dataset.iso;
      await tap(days[9]); await tap($$('[data-iso]')[14]);
      await tap('#datesOk');
      await tap('[data-pick="coppia"]');
      await wait(() => $('.trip'), 'pagina viaggio');
      await wait(() => $$('.row-price').length >= 2 && $$('.row-price')[1].textContent, 'prezzi'); await idle();
      const flights = __mock.calls.filter((c) => c.action === 'flights');
      return { dep, title: $('h1').innerText, total: total(), sheet: $('#sheet').open, bars: $$('.date').length,
        flightCalls: flights.length, unique: new Set(flights.map((c) => c.params.departureDate)).size,
        adults: flights[0].params.passengers, bold: $$('.row b').length, sub: $('.row-sub').textContent, fits: noOverflow() };`);
    const dayPrice = (iso) => 200 + (Number(iso.slice(8)) % 7) * 20;
    assert.equal(created.title, 'Lisbona');
    assert.equal(created.total, dayPrice(created.dep) + 500, 'totale = volo più economico + hotel più economico');
    assert.equal(created.sheet, false);
    assert.equal(created.bars, 7);
    assert.equal(created.flightCalls, 7, 'una sola ricerca per data');
    assert.equal(created.unique, 7);
    assert.equal(created.adults, 2);
    assert.equal(created.bold, 0, 'i testi dell’API non diventano HTML');
    assert.match(created.sub, /2 scali \(FRA, MUC\)/);
    assert.equal(created.fits, true, 'nessuno scorrimento orizzontale a 360px');

    const moved = await step('cambio data dal grafico', `
      const before = __mock.calls.length;
      await tap('.date.is-min'); await wait(() => total() > 500, 'totale nuova data'); await idle();
      const d = $('.date.is-on').dataset.arg;
      return { d, total: total(), calls: __mock.calls.slice(before).map((c) => c.action), bars: $$('.date').length, hint: Boolean($('.hint')) };`);
    assert.equal(moved.total, dayPrice(moved.d) + 500);
    assert.deepEqual(moved.calls, ['hotels'], 'il volo di quella data è già noto');
    assert.equal(moved.bars, 7, 'la finestra di date resta ferma');
    assert.equal(moved.hint, false);

    const tracked = await step('scelta volo, diretti e andamento', `
      await tap('[data-do="open-flight"]'); await wait(() => $('[data-opt]'), 'opzioni volo');
      const all = $$('[data-opt]').length;
      await tap('.filters summary'); await tap('[data-seg="stops"][data-val="0"]'); const direct = $$('[data-opt]').length;
      await tap('[data-opt]');
      const pinned = total();
      __mock.bump = -30; await tap('[data-do="refresh"]'); await wait(() => $('.status .down'), 'calo prezzo'); await idle();
      return { all, direct, pinned, after: total(), trend: $('.status .down').textContent, sheet: $('#sheet').open };`);
    assert.equal(tracked.all, 2);
    assert.equal(tracked.direct, 1);
    assert.equal(tracked.pinned, dayPrice(moved.d) + 100 + 500);
    assert.equal(tracked.after, tracked.pinned - 60);
    assert.match(tracked.trend, /60/);

    const hotelFilters = await step('filtri hotel', `
      const before = total(), open = async () => { await tap('[data-do="open-hotel"]'); await wait(() => $('[data-opt]'), 'hotel'); await tap('.filters summary'); };
      await open(); await tap('[data-seg="hstars"][data-val="4"]');
      const shown = $$('[data-opt]').length, text = $('.filters summary .muted').textContent, fits = $('#sheet').scrollWidth <= innerWidth;
      await tap('[data-close]'); await wait(() => total() === before + 230, 'hotel con 4 stelle'); await idle();
      const name = $('[data-do="open-hotel"] .row-title').textContent;
      await open(); await tap('[data-seg="hrefund"][data-val="true"]'); const none = /Nessun hotel con questi filtri/.test($('#sheet').innerText);
      await tap('#noFilters'); await tap('[data-close]'); await wait(() => total() === before, 'senza filtri'); await idle();
      return { shown, text, fits, name, none };`);
    assert.deepEqual(hotelFilters, { shown: 1, text: '4 stelle o più', fits: true, name: 'Hotel Baixa', none: true });

    const costsUI = await step('attività, spese, budget, prenotazione', `
      const start = total();
      await tap('[data-do="add-item"]'); await wait(() => $('[data-add="a1"]'), 'attività');
      type('#actText', 'tram'); $('#actSearch').requestSubmit(); await wait(() => __mock.calls.at(-1).params.text === 'tram' && /IT Giro in tram 28/.test($('#sheet').innerText), 'ricerca attività tradotta');
      type('#actText', 'tanti'); $('#actSearch').requestSubmit(); await wait(() => $('#moreActs'), 'prima pagina');
      const firstPage = $$('[data-add]').length; await tap('#moreActs'); await wait(() => $$('[data-add]').length === 29, 'seconda pagina');
      const pages = [firstPage, $$('[data-add]').length, Boolean($('#moreActs'))];
      type('#actText', 'tram'); $('#actSearch').requestSubmit(); await wait(() => $('[data-open="a1"]') && !$('[data-add="p0"]'), 'di nuovo tram');
      await tap('[data-open="a1"]'); await wait(() => /IT Hill tour\./.test($('[data-desc]')?.innerText), 'descrizione tradotta');
      const desc = $('[data-desc] p').textContent;
      await tap('[data-open="a2"]'); await wait(() => $('[data-desc] a'), 'ripiego su Google Traduttore');
      const fallback = $('[data-desc]').innerText + $('[data-desc] a').href; await tap('[data-open="a2"]');
      const links = $$('#sheet a').map((a) => a.hostname), actFits = $('#sheet').scrollWidth <= innerWidth;
      $('#actDay').value = '1'; $('#actDay').dispatchEvent(new Event('change', { bubbles: true }));
      await tap('[data-add="a1"]');
      const afterActivity = total();
      await tap('[data-val="own"]');
      await tap('#itemForm [type=submit]'); const error = $('.field-error').textContent;
      type('#itemTitle', 'Treno <i>x</i>'); type('#itemPrice', '45,50'); $('#itemPer').value = 'group'; $('#itemDay').value = '1';
      await tap('#itemForm [type=submit]');
      const afterManual = total();
      await tap('[data-do="edit-budget"]'); type('#budgetInput', '1.000'); await tap('#budgetForm [type=submit]');
      const budget = $('.budget').innerText;
      await tap('[data-do="open-hotel"]'); await wait(() => $('#pay'), 'hotel'); await tap('#pay'); type('#payInput', '450'); await tap('#payForm [type=submit]');
      const hotelTag = $$('.row-tag')[1].textContent;
      const calls = __mock.calls.length; await tap('[data-do="refresh"]'); await idle();
      const hotelCalls = __mock.calls.slice(calls).filter((c) => c.action === 'hotels').length;
      let shared = ''; Object.defineProperty(navigator, 'share', { configurable: true, value: async (d) => { shared = d.text; } });
      await tap('[data-do="share"]'); const needsAccount = Boolean($('#shareLogin')); await tap('#shareText'); await wait(() => shared && !$('#sheet').open, 'condivisione'); if (!needsAccount) throw new Error('senza account non si crea un link');
      const parts = $$('.breakdown dt').map((d) => d.textContent);
      return { pages, fallback, desc, shared, parts, links, actFits, start, afterActivity, afterManual, error, budget, hotelTag, hotelCalls, end: total(), italics: $$('.row i').length, fits: noOverflow() };`);
    assert.match(costsUI.shared, /^Lisbona, .*\n2 adulti\n\nVolo [\s\S]*Casa Alfama[\s\S]*IT Giro in tram 28[\s\S]*Totale/);
    assert.match(costsUI.fallback, /^Sold out text[\s\S]*tl=it.*text=Sold%20out%20text$/);
    assert.deepEqual(costsUI.pages, [24, 29, false], 'altre attività in coda, poi basta');
    assert.equal(costsUI.desc, 'IT Hill tour.\nIT Audio <b>guide</b>');
    assert.deepEqual(costsUI.parts, ['Volo', 'Hotel', 'Attività']);
    assert.deepEqual([costsUI.links, costsUI.actFits], [['www.getyourguide.com', 'www.viator.com'], true]);
    assert.equal(costsUI.afterActivity, costsUI.start + 40, '20 € a persona per 2');
    assert.ok(Math.abs(costsUI.afterManual - costsUI.afterActivity - 45.5) <= 1);
    assert.match(costsUI.error, /Scrivi/);
    assert.match(costsUI.budget, /1\.000/);
    assert.equal(costsUI.hotelTag, 'Prenotato');
    assert.equal(costsUI.hotelCalls, 0, 'un hotel prenotato non viene più cercato');
    assert.ok(Math.abs(costsUI.end - (costsUI.afterManual - 20)) <= 1);
    assert.equal(costsUI.italics, 0);
    assert.equal(costsUI.fits, true);

    const extras = await step('calendario e copia', `
      const blobs = [], make = URL.createObjectURL;
      URL.createObjectURL = (b) => { blobs.push(b); return make.call(URL, b); };
      await tap('[data-do="calendar"]'); await wait(() => blobs.length, 'calendario');
      const ics = await blobs[0].text(); URL.createObjectURL = make;
      const here = location.hash, before = total();
      await tap('[data-do="copy-trip"]'); await wait(() => location.hash !== here && /versione 2/.test($('h1').innerText), 'copia');
      const copy = { title: $('h1').innerText, total: total(), items: $$('[data-do="edit-item"]').length, fits: noOverflow() };
      await tap('[data-do="delete-trip"]'); await wait(() => $('.home'), 'elenco'); const rows = $$('.trip-row').length;
      location.hash = here; await wait(() => $('.trip'), 'ritorno al viaggio');
      return { events: ics.match(/BEGIN:VEVENT/g).length, hotel: /SUMMARY:Casa Alfama/.test(ics), copy, same: copy.total === before, rows };`);
    assert.deepEqual(extras, { events: 5, hotel: true, copy: { title: 'Lisbona (versione 2)', total: extras.copy.total, items: 2, fits: true }, same: true, rows: 1 });

    const extra2 = await step('versioni, lista, clima, aeroporto dell’auto', `
      await wait(() => /Nel \\d{4}, in questi giorni: da 10° a 19°, pioggia un giorno su 2/.test($('.trip').innerText), 'clima');
      const here = location.hash, todos = $$('[data-do="todo"]').length;
      await tap('[data-do="todo"]'); const done = /1 di /.test($('.trip').innerText) && $('[data-do="todo"]').getAttribute('aria-checked');
      await tap('[data-do="add-todo"]'); type('#todoText', 'Prenotare il parcheggio'); await tap('#todoForm [type=submit]');
      await tap('[data-do="drop-todo"]'); const left = $$('[data-do="todo"]').map((b) => b.innerText.trim());
      const single = !$('[data-do="compare"]');
      await tap('[data-do="copy-trip"]'); await wait(() => location.hash !== here, 'copia'); await tap('[data-do="compare"]');
      const versions = $$('[data-version]').map((a) => a.innerText.replace(/\\s+/g, ' ')), sheetFits = $('#sheet').scrollWidth <= innerWidth;
      await tap('[data-version]'); await wait(() => location.hash === here && !$('#sheet').open, 'apre la versione scelta');
      await tap('[data-do="compare"]'); await tap($$('[data-version]')[1]); await wait(() => location.hash !== here, 'copia aperta'); await tap('[data-do="delete-trip"]'); await wait(() => $('.home'), 'elenco');
      location.hash = here; await wait(() => $('.trip'), 'ritorno');
      await tap('[data-do="add-item"]'); await tap('[data-seg="tab"][data-val="car"]'); await wait(() => $('[data-car]'), 'auto');
      await tap('[data-carpick="from"]'); type('#carText', 'porto'); await wait(() => $('[data-apt="OPO"]'), 'aeroporti'); await tap('[data-apt="OPO"]');
      await wait(() => __mock.calls.at(-1).params.pickup === 'OPO' && $('[data-car]'), 'auto da Porto');
      const car = __mock.calls.at(-1).params; await tap('[data-carpick="from"]'); type('#carText', 'lisbona'); await tap('[data-apt="LIS"]'); await wait(() => $('#sheet').innerText.includes('(LIS)') && $('[data-car]'), 'auto da Lisbona'); await tap('[data-close]');
      return { todos, done, left, single, versions, sheetFits, car: [car.pickup, car.dropoff], fits: noOverflow() };`);
    assert.equal(extra2.done, 'true');
    assert.ok(extra2.todos >= 2 && extra2.left.length === extra2.todos && extra2.left.at(-1) === 'Prenotare il parcheggio', 'una tolta, una aggiunta');
    assert.equal(extra2.single, true, 'una versione sola: niente confronto');
    assert.equal(extra2.versions.length, 2);
    assert.match(extra2.versions[0], /^Lisbona € .*(La più economica|Stesso prezzo)/);
    assert.match(extra2.versions[1], /^Lisbona \(versione 2\).*aperta ora$/);
    assert.deepEqual([extra2.car, extra2.sheetFits, extra2.fits], [['OPO', 'OPO'], true, true]);

    const more = await step('auto, orario, budget a persona', `
      const before = total();
      await tap('[data-do="add-item"]'); await tap('[data-seg="tab"][data-val="car"]'); await wait(() => $('[data-car]'), 'auto');
      const car = $('.activity').innerText, call = __mock.calls.at(-1), sheetFits = $('#sheet').scrollWidth <= innerWidth;
      await tap('[data-car]'); await tap('[data-close]'); await wait(() => total() === before + 120, 'auto nel totale');
      await tap($$('[data-do="edit-item"]').find((b) => /Auto a noleggio: Fiat 500 o simile/.test(b.innerText))); await tap('#itemDelete'); await wait(() => total() === before, 'auto tolta');
      await tap('[data-do="edit-item"]'); $('#itemDay').value = '1'; type('#itemTime', '18:30'); await tap('#itemForm [type=submit]'); await wait(() => /18:30/.test($('.trip').innerText), 'orario');
      const hadBudget = Boolean($('.budget'));
      await tap('[data-do="edit-budget"]'); await tap('[data-seg="per"][data-val="person"]'); type('#budgetInput', '100'); await tap('#budgetForm [type=submit]'); await wait(() => $('.budget-why'), 'budget superato');
      const budget = $('.budget').innerText;
      await tap('[data-do="edit-budget"]'); await tap('[data-seg="per"][data-val="group"]'); type('#budgetInput', '1.000'); await tap(hadBudget ? '#budgetForm [type=submit]' : '#budgetClear');
      return { car, action: call.action, pickup: call.params.pickup, sheetFits, budget, fits: noOverflow() };`);
    assert.match(more.car, /Fiat 500 o simile[\s\S]*Avis[\s\S]*120/);
    assert.deepEqual([more.action, more.sheetFits, more.fits], ['cars', true, true]);
    assert.match(more.budget, /a persona oltre il budget[\s\S]*Pesa di più/);

    const regroup = await step('nuovo gruppo', `
      await tap('[data-do="edit-group"]'); await tap('[data-edit="new"]');
      type('#groupName', 'Amici'); await tap('[data-step="adults"][data-by="1"]'); await tap('[data-step="kids"][data-by="1"]');
      $('[data-age]').value = '9'; $('[data-age]').dispatchEvent(new Event('change', { bubbles: true }));
      await tap('#groupForm [type=submit]'); await idle();
      const last = __mock.calls.filter((c) => c.action === 'flights').at(-1).params;
      return { text: $('.sentence').innerText, adults: last.passengers, ages: last.childrenAges };`);
    assert.match(regroup.text, /Amici/);
    assert.equal(regroup.adults, 3);
    assert.deepEqual(regroup.ages, [9]);

    const url = await cdp.evaluate('location.href');
    const before = await cdp.evaluate('total()');
    await go(url);
    const reloaded = await step('ricarica', `await idle(); return { total: total(), calls: __mock.calls.length, items: $$('[data-do="edit-item"]').length };`);
    assert.equal(reloaded.total, before, 'dopo la ricarica resta tutto');
    assert.equal(reloaded.calls, 0, 'prezzi recenti: nessuna nuova ricerca');
    assert.equal(reloaded.items, 2);

    const login = await step('accesso e cloud', `
      await tap('[data-do="watch"]'); // senza account chiede l'accesso
      const submit = (p) => { type('#email', 'mario@example.com'); type('#password', p); $('#authForm').requestSubmit(); };
      submit('sbagliata'); await wait(() => $('.notice'), 'errore accesso'); const wrong = $('.notice').textContent;
      submit('corretta'); await wait(() => !$('#sheet').open, 'accesso');
      await wait(() => Object.keys(__mock.readDb().trips).length === 1, 'viaggio nel cloud');
      await wait(() => __mock.readDb().traveler_profiles.u1, 'profilo nel cloud');
      return { wrong, name: $('[data-do="account"]').textContent, groups: __mock.readDb().traveler_profiles.u1.groups_json.map((g) => g.name) };`);
    assert.equal(login.wrong, 'Email o password non corrette.');
    assert.equal(login.name, 'mario');
    assert.ok(login.groups.includes('Amici'));

    const link = await step('link condiviso', `
      const mine = location.hash, before = total();
      await tap('[data-do="share"]'); await tap('#shareMake'); await wait(() => $('#shareUrl'), 'link creato');
      const url = $('#shareUrl').value; await tap('[data-close]');
      location.hash = '#/s/' + url.split('#/s/')[1]; await wait(() => $('.shared'), 'viaggio condiviso');
      await tap('[data-do="like"]'); await wait(() => /Ti piace/.test($('.shared').innerText) && Object.values(__mock.votes)[0] === true, 'voto salvato');
      const view = { title: $('h1').innerText, same: total() === before, actions: [...new Set($$('.shared [data-do]').map((b) => b.dataset.do))].join(), fits: noOverflow() };
      location.hash = '#/s/' + '0'.repeat(32); await wait(() => /Link non valido/.test(document.body.innerText), 'link sbagliato');
      location.hash = mine; await wait(() => $('[data-do="share"]'), 'ritorno al viaggio'); await wait(() => /1 voto dal gruppo/.test($('.trip').innerText), 'voti visti da chi ha creato il viaggio');
      await tap('[data-do="share"]'); await wait(() => $('#shareStop'), 'link presente'); await tap('#shareStop'); await wait(() => $('#shareMake'), 'link tolto'); await tap('[data-close]');
      return { token: url.split('#/s/')[1], view, left: Object.values(__mock.readDb().trips)[0].share_token };`);
    assert.deepEqual(link, { token: 'ab'.repeat(16), view: { title: link.view.title, same: true, actions: 'like,import-shared,reload-shared', fits: true }, left: null });
    assert.match(link.view.title, /Lisbona/);

    const watched = await step('prezzi controllati ad app chiusa', `
      const saved = () => Object.values(__mock.readDb().trips)[0].days_json;
      await wait(() => saved().watch && saved().jobs, 'viaggio seguito nel cloud');
      const text = $('.watch').innerText, before = total(), { jobs } = saved(), db = __mock.readDb();
      const old = saved().flight.item;
      db.price_checks.c1 = { id: 'c1', user_id: 'u1', trip_id: saved().id, kind: 'flight', sig: jobs.flight.sig, checked_at: new Date(Date.now() + 1000).toISOString(), items: [{ ...old, price: old.price - 40 }] };
      __mock.writeDb(db);
      document.dispatchEvent(new Event('visibilitychange'));
      await wait(() => total() === before - 40, 'nuovo prezzo dal server');
      await tap('[data-do="open-flight"]'); const chart = Boolean($('.history polyline')); await tap('[data-close]');
      const waiting = /dal secondo giorno/.test($('.trip').innerText);
      for (const k of Object.keys(localStorage)) { let d; try { d = JSON.parse(localStorage[k]); } catch { continue; } if (!d?.trips) continue;
        for (const t of Object.values(d.trips)) for (const q of [t.flight, t.hotel]) if (q?.item) q.history = [3, 2, 1, 0].map((n) => ({ at: Date.now() - n * 864e5, price: q.item.price + n * 10 }));
        localStorage[k] = JSON.stringify(d); window.dispatchEvent(new StorageEvent('storage', { key: k })); }
      await wait(() => $('.plot'), 'grafico del prezzo');
      const box = $('.plot').getBoundingClientRect(), at = (x) => { $('.plot').dispatchEvent(new PointerEvent('pointermove', { bubbles: true, clientX: x, clientY: box.top + 20 })); const r = $('.tip.is-active').getBoundingClientRect(); return { text: $('.tip.is-active').innerText.replace(/\\s+/g, ' '), inside: r.left >= 0 && r.right <= innerWidth }; };
      const left = at(box.left + 2), right = at(box.right - 2);
      return { text, chart, hotelJob: jobs.hotel, waiting, left, right, points: $$('.point').length, rows: $$('.price-chart tbody tr').length, now: total(), fits: noOverflow() };`);
    assert.deepEqual([watched.waiting, watched.points, watched.rows, watched.left.inside, watched.right.inside, watched.fits], [true, 4, 4, true, true, true]);
    assert.ok(watched.right.text.includes(new Intl.NumberFormat('it-IT', { useGrouping: 'always' }).format(watched.now)), 'l’ultimo punto è il totale di adesso');
    assert.match(watched.text, /controllati ogni giorno/);
    assert.equal(watched.chart, true);
    assert.equal(watched.hotelJob, null, 'hotel prenotato: nulla da controllare');

    const alerts = await step('attivazione avvisi', `
      const subs = () => Object.values(__mock.readDb().push_subscriptions);
      const before = subs().length;
      __mock.answer = 'default'; await tap('[data-do="push"]'); await new Promise((r) => setTimeout(r, 50));
      const stillAsked = Boolean($('[data-do="push"]'));
      __mock.answer = 'granted'; await tap('[data-do="push"]');
      await wait(() => subs().length === 1 && !$('[data-do="push"]'), 'avvisi attivi');
      return { before, stillAsked, owner: subs()[0].user_id, text: $('.watch').innerText, fits: noOverflow() };`);
    assert.deepEqual([alerts.before, alerts.stillAsked, alerts.owner, alerts.fits], [0, true, 'u1', true]);
    assert.match(alerts.text, /avviso quando scendono/);

    // Notifica vera, consegnata al service worker
    await cdp.send('Browser.grantPermissions', { origin: new URL(baseUrl).origin, permissions: ['notifications'] });
    const registration = new Promise((resolve) => {
      cdp.ws.addEventListener('message', (e) => {
        const m = JSON.parse(e.data);
        const reg = m.method === 'ServiceWorker.workerRegistrationUpdated' && m.params.registrations.find((r) => r.scopeURL === baseUrl);
        if (reg) resolve(reg.registrationId);
      });
    });
    await cdp.send('ServiceWorker.enable');
    await cdp.send('ServiceWorker.deliverPushMessage', {
      origin: new URL(baseUrl).origin,
      registrationId: await registration,
      data: JSON.stringify(dropMessage('x1', 'Lisbona', [{ kind: 'flight', city: 'Lisbona', price: 228, by: 45 }]))
    });
    const shown = await step('notifica ricevuta', `
      const reg = await navigator.serviceWorker.ready; let n = [];
      for (let i = 0; i < 100 && !n.length; i++) { n = await reg.getNotifications(); await new Promise((r) => setTimeout(r, 30)); }
      const icons = await Promise.all(['icon-192.png', 'badge.png'].map(async (f) => (await fetch(f)).ok));
      return { title: n[0]?.title, url: n[0]?.data.url, icons };`);
    assert.match(shown.title || '', /Il volo per Lisbona è sceso a/);
    assert.equal(shown.url, '#/t/x1');
    assert.deepEqual(shown.icons, [true, true]);

    const out = await step('uscita e rientro', `
      await tap('[data-do="account"]'); await tap('#signOut'); await wait(() => $('.empty'), 'home vuota dopo uscita');
      await wait(() => Object.keys(__mock.readDb().push_subscriptions).length === 0, 'dispositivo rimosso');
      await tap('[data-do="account"]'); type('#email', 'mario@example.com'); type('#password', 'corretta'); $('#authForm').requestSubmit();
      await wait(() => $('.trip-row'), 'viaggio dal cloud');
      return $('.trip-row').innerText;`);
    assert.match(out, /Lisbona/);

    const removed = await step('eliminazione e annulla', `
      await tap('.trip-row'); await wait(() => $('.trip'), 'viaggio');
      await tap('[data-do="delete-trip"]'); await wait(() => $('.empty'), 'eliminato');
      await tap('#toast button'); await wait(() => $('.trip-row'), 'ripristinato');
      await tap('.trip-row'); await wait(() => $('.trip'), 'viaggio');
      await tap('[data-do="delete-trip"]');
      await wait(() => Object.keys(__mock.readDb().trips).length === 0, 'eliminato dal cloud'); return true;`);
    assert.equal(removed, true);

    const tour = await step('itinerario in più Paesi', `
      await tap('[data-do="new-trip"]');
      const countries = $$('#placeList .option').length;
      type('#placeInput', 'giappone'); key('#placeInput', 'Enter');
      const pick = (name) => tap($$('[data-city]').find((b) => b.querySelector('.row-title').textContent === name));
      await pick('Tokyo'); await pick('Kyoto');
      await tap('#addCountry'); type('#placeInput', 'corea del s'); key('#placeInput', 'Enter');
      await pick('Seul');
      const order = $$('#cityList .is-active').map((b) => b.innerText.replace(/\\s+/g, ' ').trim());
      await tap('#citiesOk');
      await tap('[data-month="1"]'); await tap($$('[data-iso]')[9]); await tap($$('[data-iso]')[11]);
      const tooShort = $('#datesOk').disabled;
      await tap($$('[data-iso]')[9]); await tap($$('[data-iso]')[17]); await tap('#datesOk');
      const from = __mock.calls.length;
      await tap('[data-pick="coppia"]'); await wait(() => $('.trip'), 'viaggio');
      const hotels = (n) => wait(() => $$('[data-do="open-hotel"] .row-price').filter((p) => p.textContent).length === n && $$('[data-do="open-hotel"]').length === n, n + ' hotel');
      await hotels(3); await idle();
      const calls = __mock.calls.slice(from), f = calls.find((c) => c.action === 'flights').params;
      const cities = () => $$('.stop').map((s) => s.firstElementChild.textContent + ' ' + s.lastElementChild.textContent.split(' · ')[1]);
      const out = { countries, order, tooShort, title: $('h1').innerText, stops: cities(), arrive: f.destination, back: f.returnOrigin,
        hotels: calls.filter((c) => c.action === 'hotels').map((c) => c.params.cityName), total: total(), flight: $('[data-do="open-flight"] .row-price').textContent, fits: noOverflow() };
      // Spostamenti: treno a mano, volo dalla ricerca
      await tap('[data-do="open-leg"][data-arg="1"]'); await wait(() => $('[data-ride]'), 'treni'); out.maps = $('.sheet-body a').href; out.ride = $('[data-ride]').innerText.replace(/\\s+/g, ' ');
      await tap('[data-seg="mode"][data-val="bus"]'); await wait(() => /non c’è un bus/.test($('#sheet').innerText), 'nessun bus'); await tap('#tryTrain'); await wait(() => $('[data-ride]'), 'treni al posto del bus');
      await tap('[data-seg="mode"][data-val="car"]'); await wait(() => $('[data-ride]'), 'auto'); out.car = $('[data-ride]').innerText.replace(/\\s+/g, ' ');
      await tap('[data-seg="mode"][data-val="train"]'); await wait(() => $('[data-ride]'), 'treni'); await tap('[data-ride]'); out.guess = $('#legPrice').value; out.legFits = $('#sheet').scrollWidth <= innerWidth;
      type('#legPrice', '240'); await tap('#legForm [type=submit]'); out.train = total() - out.total;
      await tap('[data-do="open-leg"][data-arg="2"]'); await wait(() => $('[data-opt]'), 'voli interni');
      const leg = __mock.calls.at(-1).params; out.leg = [leg.origin, leg.destination, leg.returnDate || null];
      await tap('[data-opt]'); out.withFlight = total() > out.total + 240; out.legs = $$('.leg .row-title').map((x) => x.textContent);
      await tap('.stop [data-do="edit-stops"]');
      await tap('[data-step="n1"][data-by="1"]'); await tap('[data-drop="2"]');
      out.sheetFits = $('#sheet').scrollWidth <= innerWidth;
      await tap('#routeOk'); await hotels(2); await idle();
      out.sameFlight = $('.trip').innerText.includes('8 notti');
      out.edited = cities(); out.newTitle = $('h1').innerText;
      await tap('[data-do="open-flight"]'); await wait(() => $('[data-opt]'), 'voli');
      await tap('.filters summary'); await tap('[data-seg="nightOut"][data-val="true"]');
      out.night = $$('[data-opt]').length; out.summary = $('.filters summary .muted').textContent;
      $('#hours').value = '4'; $('#hours').dispatchEvent(new Event('change', { bubbles: true }));
      out.none = Boolean($('#noFilters')); await tap('#noFilters'); out.all = $$('[data-opt]').length;
      await tap('[data-close]'); await tap('[data-do="delete-trip"]');
      return out;`);
    assert.equal(tour.countries, 8, 'Paesi proposti subito');
    assert.deepEqual(tour.order.map((x) => x.match(/^\S+/)[0]), ['Tokyo', 'Kyoto', 'Seul']);
    assert.equal(tour.tooShort, true, 'tre città richiedono almeno tre notti');
    assert.equal(tour.title, 'Giappone e Corea del Sud');
    assert.deepEqual(tour.stops, ['Tokyo 3 notti', 'Kyoto 3 notti', 'Seul 2 notti']);
    assert.deepEqual([tour.arrive, tour.back], ['TYO', 'SEL']);
    assert.deepEqual(tour.hotels, ['Tokyo, Japan', 'Kyoto, Japan', 'Seoul, South Korea']);
    assert.equal(tour.total, 1500 + Number(tour.flight.replace(/\D/g, '')));
    assert.match(tour.maps, /origin=Tokyo.*destination=Kyoto.*travelmode=transit/);
    assert.equal(tour.train, 240);
    assert.deepEqual(tour.leg, ['OSA', 'SEL', null]);
    assert.equal(tour.withFlight, true);
    assert.deepEqual(tour.legs, ['Nozomi 15', 'Volo']);
    assert.match(tour.ride, /^Nozomi 15 circa € 164 09:12–11:23 · 2h 11m · diretto$/);
    assert.match(tour.car, /^Auto 4h 30m · 456 km$/);
    assert.deepEqual([tour.guess, tour.legFits], ['164', true]);
    assert.deepEqual([tour.fits, tour.sheetFits], [true, true]);
    assert.deepEqual(tour.edited, ['Tokyo 3 notti', 'Kyoto 5 notti']);
    assert.equal(tour.sameFlight, true, 'le date del viaggio restano quelle');
    assert.equal(tour.newTitle, 'Giappone');
    assert.deepEqual([tour.night, tour.none, tour.all], [1, true, 2]);
    assert.match(tour.summary, /andata di notte/);

    const offline = await step('servizio non disponibile', `
      __mock.mode = 'error';
      await tap('[data-do="new-trip"]'); type('#placeInput', 'parigi'); key('#placeInput', 'Enter');
      await tap('[data-month="1"]'); await tap($$('[data-iso]')[9]); await tap($$('[data-iso]')[12]); await tap('#datesOk'); await tap('[data-pick="solo"]');
      await wait(() => $('.trip'), 'viaggio'); await wait(() => /non riuscita/.test(document.body.innerText) && !document.querySelector('.is-loading'), 'errore visibile', 1000);
      const calls = __mock.calls.length; await new Promise((r) => setTimeout(r, 200)); const loops = __mock.calls.length - calls;
      await tap('[data-do="open-flight"]'); await wait(() => $('#retry'), 'riprova');
      __mock.mode = 'ok'; await tap('#retry'); await wait(() => $('[data-opt]'), 'offerte'); await tap('[data-close]');
      await wait(() => total() > 0, 'totale recuperato');
      return { loops };`);
    assert.equal(offline.loops, 0, 'dopo un errore non si riprova all’infinito');
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.proc?.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

runBrowserE2ETests().then(
  () => { console.log('ok   percorso completo nel browser'); process.exit(0); },
  (err) => { console.error(`FAIL percorso completo nel browser\n${err.stack}`); process.exit(1); }
);
