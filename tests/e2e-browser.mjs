import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '../public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml'
};

function findChromeBinary() {
  const candidates = [
    process.env.CHROME_BIN,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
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
        '--no-first-run',
        '--no-default-browser-check',
        `--user-data-dir=${userDataDir}`,
        '--remote-debugging-port=0',
        'about:blank'
      ],
      { stdio: ['ignore', 'pipe', 'pipe'] }
    );

    let stderr = '';
    const timer = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. Stderr: ${stderr}`));
    }, 10000);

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

const MOCK_SUPABASE_SCRIPT = `
  window.__VOLORADAR_CREATE_SUPABASE_CLIENT__ = function createMockSupabase() {
    if (sessionStorage.getItem('__SIMULATE_FIRST_INIT_FAIL__') === '1') {
      sessionStorage.removeItem('__SIMULATE_FIRST_INIT_FAIL__');
      throw new Error('Simulated transient CDN failure on initial boot');
    }
    const STORAGE_KEY = '__mock_sb_session__';
    const listeners = new Set();
    const readSession = () => {
      try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null'); } catch { return null; }
    };
    const writeSession = (sess) => {
      if (sess) localStorage.setItem(STORAGE_KEY, JSON.stringify(sess));
      else localStorage.removeItem(STORAGE_KEY);
    };

    return {
      auth: {
        async getSession() {
          return { data: { session: readSession() }, error: null };
        },
        async getUser() {
          const s = readSession();
          return { data: { user: s ? s.user : null }, error: null };
        },
        onAuthStateChange(cb) {
          listeners.add(cb);
          return { data: { subscription: { unsubscribe: () => listeners.delete(cb) } } };
        },
        async signInWithPassword({ email, password }) {
          if (password === 'wrongpass') {
            return { data: { user: null, session: null }, error: new Error('Invalid login credentials') };
          }
          const user = { id: 'user-123', email, user_metadata: {} };
          const session = { access_token: 'tok-123', user };
          writeSession(session);
          for (const cb of listeners) cb('SIGNED_IN', session);
          return { data: { user, session }, error: null };
        },
        async signUp({ email }) {
          const user = { id: 'user-123', email, user_metadata: {} };
          const session = { access_token: 'tok-123', user };
          writeSession(session);
          for (const cb of listeners) cb('SIGNED_IN', session);
          return { data: { user, session }, error: null };
        },
        async signOut() {
          writeSession(null);
          for (const cb of listeners) cb('SIGNED_OUT', null);
          return { error: null };
        }
      },
      from() {
        const chain = {
          select: () => chain,
          eq: () => chain,
          order: async () => ({ data: [], error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
          single: async () => ({ data: null, error: null }),
          upsert: () => chain,
          insert: () => chain,
          update: () => chain,
          delete: () => chain
        };
        return chain;
      }
    };
  };
`;

export async function runBrowserE2ETests() {
  const chromeBin = findChromeBinary();
  if (!chromeBin) {
    console.warn('Skipping headless Chrome E2E tests: Chrome binary not found');
    return;
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'voloradar-e2e-'));
  const { server, baseUrl } = await startStaticServer();
  let chrome = null;
  let cdp = null;

  try {
    chrome = await launchHeadlessChrome(chromeBin, userDataDir);
    cdp = await connectCdpPage(chrome.debugPort);

    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: MOCK_SUPABASE_SCRIPT });

    const navigateAndWait = async (url) => {
      await cdp.send('Page.navigate', { url });
      await new Promise((r) => setTimeout(r, 450));
    };

    // Set mobile viewport 360x800 to ensure zero horizontal overflow and zero overlapping controls
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 360,
      height: 800,
      deviceScaleFactor: 2,
      mobile: true
    });

    // 1. Clean initial boot: zero runtime exceptions, zero horizontal overflow, clean progressive form
    await navigateAndWait(baseUrl);
    assert.deepEqual(cdp.exceptions, [], `Uncaught page exceptions on boot: ${cdp.exceptions.join('; ')}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console errors on boot: ${cdp.consoleErrors.join('; ')}`);

    const initialUI = await cdp.evaluate(`({
      btnText: document.getElementById('openAuthModalBtn')?.textContent?.trim(),
      isLogged: document.getElementById('openAuthModalBtn')?.classList?.contains('is-logged'),
      defaultOriginWrapped: document.getElementById('defaultOriginInput')?.parentElement?.classList?.contains('autocomplete-input-wrap'),
      originClearBtn: Boolean(document.getElementById('originInput')?.parentElement?.querySelector('.autocomplete-clear-btn')),
      resultsHidden: document.getElementById('resultsSection')?.hidden,
      noOverflow: document.documentElement.scrollWidth <= window.innerWidth
    })`);

    assert.equal(initialUI.btnText, 'Accedi', 'Initial auth button must say Accedi');
    assert.equal(initialUI.isLogged, false, 'Initial auth button must not have is-logged class');
    assert.equal(initialUI.defaultOriginWrapped, true, 'defaultOriginInput must be wrapped without NotFoundError');
    assert.equal(initialUI.originClearBtn, true, 'originInput must have clear button');
    assert.equal(initialUI.resultsHidden, true, 'Results section must be completely hidden before search');
    assert.equal(initialUI.noOverflow, true, 'Mobile 360px viewport must have zero horizontal overflow');

    // 2. Progressive evolution: picking Bora Bora (BOB) automatically reveals the Italian calendar, and trip modes evolve CTA
    const progressiveState = await cdp.evaluate(`(() => {
      const destInput = document.getElementById('destinationInput');
      destInput.focus();
      destInput.value = 'bora bora';
      destInput.dispatchEvent(new Event('input', { bubbles: true }));
      const firstSuggestion = document.querySelector('#destinationSuggestions .suggestion-item');
      firstSuggestion.click();
      const pickedIata = destInput.dataset.iata;
      const pickedLabel = destInput.value;
      const calOpenedOnDest = !document.getElementById('inlineCalendarPanel').hidden;

      // Switch to oneway
      const onewayRadio = document.querySelector('input[name="tripType"][value="oneway"]');
      onewayRadio.checked = true;
      onewayRadio.dispatchEvent(new Event('change', { bubbles: true }));
      const onewayCta = document.getElementById('searchSubmitBtn').textContent.trim();

      // Switch to multicity and add a 3rd leg
      const multiRadio = document.querySelector('input[name="tripType"][value="multicity"]');
      multiRadio.checked = true;
      multiRadio.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('addMultiLegBtn').click();
      const multiCount = document.querySelectorAll('#multiCityLegsList .multi-leg-row').length;
      const multiCta = document.getElementById('searchSubmitBtn').textContent.trim();

      return { pickedIata, pickedLabel, calOpenedOnDest, onewayCta, multiCount, multiCta };
    })()`);
    assert.equal(progressiveState.pickedIata, 'BOB', 'Typing "bora bora" must select BOB');
    assert.equal(progressiveState.pickedLabel, 'Bora Bora (BOB)');
    assert.equal(progressiveState.calOpenedOnDest, true, 'Selecting destination should evolve form to open Italian calendar');
    assert.equal(progressiveState.onewayCta, 'Cerca voli solo andata');
    assert.equal(progressiveState.multiCount, 3, 'Clicking + Aggiungi tappa should render 3 legs');
    assert.equal(progressiveState.multiCta, 'Cerca 3 tratte');
    assert.deepEqual(cdp.exceptions, [], 'Progressive form interactions should throw zero exceptions');

    // 3. Login flow (standard): button MUST change from "Accedi" to "jova6971" (+ .is-logged) and modal must close
    const afterLoginUI = await cdp.evaluate(`(async () => {
      document.getElementById('openAuthModalBtn').click();
      const emailEl = document.getElementById('authEmailInput');
      const passEl = document.getElementById('authPasswordInput');
      emailEl.value = 'jova6971@gmail.com';
      passEl.value = 'validpass123';
      document.getElementById('authForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 150));
      const btn = document.getElementById('openAuthModalBtn');
      return {
        btnText: btn.textContent.trim(),
        isLogged: btn.classList.contains('is-logged'),
        modalOpen: document.getElementById('authModal').open,
        userViewHidden: document.getElementById('authUserView').hidden,
        loginViewHidden: document.getElementById('authLoginView').hidden
      };
    })()`);

    assert.equal(afterLoginUI.btnText, 'jova6971', 'Header button MUST update to username right after login');
    assert.equal(afterLoginUI.isLogged, true, 'Header button MUST gain is-logged indicator');
    assert.equal(afterLoginUI.modalOpen, false, 'Auth modal MUST close after successful login');
    assert.equal(afterLoginUI.userViewHidden, false, 'authUserView MUST be unhidden');
    assert.equal(afterLoginUI.loginViewHidden, true, 'authLoginView MUST be hidden');

    // 4. Reload persistence: reloading page must restore session and show "jova6971" (never stuck on "Accedi")
    await navigateAndWait(baseUrl);
    const afterReloadUI = await cdp.evaluate(`({
      btnText: document.getElementById('openAuthModalBtn').textContent.trim(),
      isLogged: document.getElementById('openAuthModalBtn').classList.contains('is-logged')
    })`);
    assert.equal(afterReloadUI.btnText, 'jova6971', 'Reloading page MUST preserve logged-in username in header');
    assert.equal(afterReloadUI.isLogged, true, 'Reloading page MUST preserve is-logged class');

    // 5. Logout flow: clicking Esci must revert header button to "Accedi"
    const afterLogoutUI = await cdp.evaluate(`(async () => {
      document.getElementById('openAuthModalBtn').click();
      document.getElementById('signOutBtn').click();
      await new Promise((r) => setTimeout(r, 120));
      return {
        btnText: document.getElementById('openAuthModalBtn').textContent.trim(),
        loginViewHidden: document.getElementById('authLoginView').hidden
      };
    })()`);
    assert.equal(afterLogoutUI.btnText, 'Accedi', 'After logout header button MUST revert to Accedi');
    assert.equal(afterLogoutUI.loginViewHidden, false, 'After logout login form MUST be visible again');

    // 6. Lazy-recovery scenario: initial boot CDN hiccup -> user logs in via modal -> UI STILL updates to "jova6971"!
    await cdp.evaluate(`sessionStorage.setItem('__SIMULATE_FIRST_INIT_FAIL__', '1')`);
    await navigateAndWait(baseUrl);
    const lazyLoginUI = await cdp.evaluate(`(async () => {
      document.getElementById('openAuthModalBtn').click();
      document.getElementById('authEmailInput').value = 'jova6971@gmail.com';
      document.getElementById('authPasswordInput').value = 'validpass123';
      document.getElementById('authForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 150));
      const btn = document.getElementById('openAuthModalBtn');
      return {
        btnText: btn.textContent.trim(),
        isLogged: btn.classList.contains('is-logged')
      };
    })()`);
    assert.equal(
      lazyLoginUI.btnText,
      'jova6971',
      'Even if initial boot CDN fails once, subsequent login MUST update header button to jova6971'
    );
    assert.equal(lazyLoginUI.isLogged, true);

    // 7. Search flow: errors vs empty results, valid return date, booking link, HTML escaping
    await navigateAndWait(baseUrl);
    const searchUI = await cdp.evaluate(`(async () => {
      const wait = () => new Promise((r) => setTimeout(r, 80));
      const $ = (id) => document.getElementById(id);
      const leg = { origin: 'ROM', destination: 'LON', departureTime: '09:00', arrivalTime: '13:00', durationMinutes: 240, stops: 2, layovers: ['FRA', 'MUC'] };
      const flight = { airlineCode: 'AZ', airlineName: '<b>ITA</b>', flightNumber: 'AZ 1', price: 100, cabinLabel: 'ECONOMY', outbound: leg, inbound: leg };
      let reply = { ok: false, error: 'boom' };
      let sent = null;
      window.fetch = async (_url, opts) => {
        sent = JSON.parse(opts.body).params;
        return new Response(JSON.stringify(reply), { status: 200 });
      };
      const dest = $('destinationInput');
      dest.value = 'londra';
      dest.dispatchEvent(new Event('input', { bubbles: true }));
      dest.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
      dest.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      const keyboardIata = dest.dataset.iata;

      // Only a new, later departure is picked: the old return date must not survive
      $('calNextMonthBtn').click();
      $('calNextMonthBtn').click();
      document.querySelectorAll('#calGrid .cal-day')[14].click();

      $('searchForm').requestSubmit();
      await wait();
      const errorText = $('inlineSearchStatus').textContent;
      reply = { ok: true, items: [] };
      $('searchForm').requestSubmit();
      await wait();
      const emptyText = $('inlineSearchStatus').textContent;
      reply = { ok: true, items: [flight] };
      $('searchForm').requestSubmit();
      await wait();
      return {
        keyboardIata, errorText, emptyText, sent,
        stops: document.querySelector('.leg-stops').textContent.trim(),
        airline: document.querySelector('.airline-title').textContent,
        href: document.querySelector('.flight-book-link').href,
        noOverflow: document.documentElement.scrollWidth <= window.innerWidth
      };
    })()`);
    assert.equal(searchUI.keyboardIata, 'LON', 'Arrow + Enter must pick the highlighted airport');
    assert.match(searchUI.errorText, /non è riuscita/, 'Service errors must not be reported as "no flights"');
    assert.match(searchUI.emptyText, /Nessun volo disponibile/);
    assert.ok(searchUI.sent.returnDate > searchUI.sent.departureDate, 'Return date must follow departure date');
    assert.equal(searchUI.stops, '2 scali (FRA, MUC)');
    assert.equal(searchUI.airline, '<b>ITA</b>', 'API text must be escaped, not rendered as HTML');
    assert.ok(decodeURIComponent(searchUI.href).includes(`on ${searchUI.sent.departureDate} through ${searchUI.sent.returnDate}`));
    assert.equal(searchUI.noOverflow, true);
    assert.deepEqual(cdp.exceptions, [], `Uncaught exceptions during E2E flow: ${cdp.exceptions.join('; ')}`);
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.proc?.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}
