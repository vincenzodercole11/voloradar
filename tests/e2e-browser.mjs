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

    // 1. Clean initial boot: zero runtime exceptions, all autocomplete clear buttons mounted, status "Cloud pronto"
    await navigateAndWait(baseUrl);
    assert.deepEqual(cdp.exceptions, [], `Uncaught page exceptions on boot: ${cdp.exceptions.join('; ')}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console errors on boot: ${cdp.consoleErrors.join('; ')}`);

    const initialUI = await cdp.evaluate(`({
      btnText: document.getElementById('openAuthModalBtn')?.textContent?.trim(),
      statusText: document.getElementById('providerStatusText')?.textContent?.trim(),
      defaultOriginWrapped: document.getElementById('defaultOriginInput')?.parentElement?.classList?.contains('autocomplete-input-wrap'),
      originClearBtn: Boolean(document.getElementById('originInput')?.parentElement?.querySelector('.autocomplete-clear-btn'))
    })`);

    assert.equal(initialUI.btnText, 'Accedi', 'Initial auth button must say Accedi');
    assert.equal(initialUI.statusText, 'Cloud pronto', 'Initial status pill must say Cloud pronto');
    assert.equal(initialUI.defaultOriginWrapped, true, 'defaultOriginInput must be wrapped without NotFoundError');
    assert.equal(initialUI.originClearBtn, true, 'originInput must have clear button');

    // 2. Multi-city toggle & autocomplete setup must produce zero exceptions
    const multiCount = await cdp.evaluate(`(() => {
      const multiRadio = document.querySelector('input[name="tripType"][value="multicity"]');
      multiRadio.checked = true;
      multiRadio.dispatchEvent(new Event('change', { bubbles: true }));
      document.getElementById('addMultiLegBtn').click();
      return document.querySelectorAll('#multiCityLegsList .multi-leg-row').length;
    })()`);
    assert.equal(multiCount, 3, 'Clicking + Aggiungi tratta should render 3 legs');
    assert.deepEqual(cdp.exceptions, [], 'Multi-city toggle should throw zero exceptions');

    // 3. Login flow (standard): button MUST change from "Accedi" to "jova6971" and modal must close
    const afterLoginUI = await cdp.evaluate(`(async () => {
      document.getElementById('openAuthModalBtn').click();
      const emailEl = document.getElementById('authEmailInput');
      const passEl = document.getElementById('authPasswordInput');
      emailEl.value = 'jova6971@gmail.com';
      passEl.value = 'validpass123';
      document.getElementById('authForm').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 150));
      return {
        btnText: document.getElementById('openAuthModalBtn').textContent.trim(),
        statusText: document.getElementById('providerStatusText').textContent.trim(),
        modalOpen: document.getElementById('authModal').open,
        userViewHidden: document.getElementById('authUserView').hidden,
        loginViewHidden: document.getElementById('authLoginView').hidden
      };
    })()`);

    assert.equal(afterLoginUI.btnText, 'jova6971', 'Header button MUST update to username right after login');
    assert.equal(afterLoginUI.statusText, 'Cloud attivo', 'Status pill MUST update to Cloud attivo');
    assert.equal(afterLoginUI.modalOpen, false, 'Auth modal MUST close after successful login');
    assert.equal(afterLoginUI.userViewHidden, false, 'authUserView MUST be unhidden');
    assert.equal(afterLoginUI.loginViewHidden, true, 'authLoginView MUST be hidden');

    // 4. Reload persistence: reloading page must restore session and show "jova6971" (never stuck on "Accedi")
    await navigateAndWait(baseUrl);
    const afterReloadUI = await cdp.evaluate(`({
      btnText: document.getElementById('openAuthModalBtn').textContent.trim(),
      statusText: document.getElementById('providerStatusText').textContent.trim()
    })`);
    assert.equal(afterReloadUI.btnText, 'jova6971', 'Reloading page MUST preserve logged-in username in header');
    assert.equal(afterReloadUI.statusText, 'Cloud attivo', 'Reloading page MUST preserve Cloud attivo status');

    // 5. Logout flow: clicking Esci dall'account must revert header button to "Accedi"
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
      return {
        btnText: document.getElementById('openAuthModalBtn').textContent.trim(),
        statusText: document.getElementById('providerStatusText').textContent.trim()
      };
    })()`);
    assert.equal(
      lazyLoginUI.btnText,
      'jova6971',
      'Even if initial boot CDN fails once, subsequent login MUST update header button to jova6971'
    );
    assert.equal(lazyLoginUI.statusText, 'Cloud attivo');
    assert.deepEqual(cdp.exceptions, [], `Uncaught exceptions during E2E flow: ${cdp.exceptions.join('; ')}`);
  } finally {
    try { cdp?.ws?.close(); } catch {}
    try { chrome?.proc?.kill('SIGKILL'); } catch {}
    try { server.close(); } catch {}
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}
