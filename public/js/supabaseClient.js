const LOCAL_SB_URL = 'voloradar_supabase_url';
const LOCAL_SB_KEY = 'voloradar_supabase_anon_key';

let supabase = null;
let supabaseConfig = { configured: false, url: '', anonKey: '' };
let initPromise = null;
let authSubBound = false;
const authListeners = new Set();

function notifyAuthListeners(user) {
  for (const cb of authListeners) {
    try {
      cb(user);
    } catch (err) {
      console.error('Errore listener auth:', err);
    }
  }
}

function bindAuthSubscription() {
  if (!supabase || authSubBound) return;
  authSubBound = true;
  supabase.auth.onAuthStateChange((_event, session) => {
    notifyAuthListeners(session?.user || null);
  });
}

async function resolveCurrentUser(client) {
  if (!client) return null;
  try {
    const { data: sessionData } = await client.auth.getSession();
    if (sessionData?.session?.user) {
      return sessionData.session.user;
    }
  } catch {
    // ignore and fallback to getUser
  }
  try {
    const { data } = await client.auth.getUser();
    return data?.user || null;
  } catch {
    return null;
  }
}

function cleanOAuthParamsFromUrl() {
  if (typeof window === 'undefined' || !window.location?.search) return;
  if (!window.location.search.includes('code=')) return;
  try {
    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('code');
    cleanUrl.searchParams.delete('state');
    window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
  } catch {
    // ignore
  }
}

async function loadCreateClient() {
  if (typeof window !== 'undefined' && typeof window.__VOLORADAR_CREATE_SUPABASE_CLIENT__ === 'function') {
    return window.__VOLORADAR_CREATE_SUPABASE_CLIENT__;
  }
  const cdns = [
    'https://esm.sh/@supabase/supabase-js@2',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'
  ];
  let lastErr = null;
  for (const src of cdns) {
    try {
      const mod = await import(src);
      if (typeof mod?.createClient === 'function') return mod.createClient;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Impossibile caricare il client Supabase.');
}

export async function initSupabase() {
  if (supabase && supabaseConfig.configured) {
    bindAuthSubscription();
    const user = await resolveCurrentUser(supabase);
    return { configured: true, user };
  }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const envCfg = (typeof window !== 'undefined' && window.__VOLORADAR_ENV__) || {};
    let url = (envCfg.SUPABASE_URL || '').trim();
    let anonKey = (envCfg.SUPABASE_ANON_KEY || '').trim();

    if (!url || !anonKey) {
      try {
        url = (localStorage.getItem(LOCAL_SB_URL) || '').trim();
        anonKey = (localStorage.getItem(LOCAL_SB_KEY) || '').trim();
      } catch {
        // ignore
      }
    }

    if (!url || !anonKey) {
      supabaseConfig = { configured: false, url: '', anonKey: '' };
      return { configured: false, user: null };
    }

    try {
      const createClient = await loadCreateClient();
      supabase = createClient(url, anonKey, {
        auth: {
          flowType: 'pkce',
          detectSessionInUrl: true,
          persistSession: true,
          autoRefreshToken: true
        }
      });
      supabaseConfig = { configured: true, url, anonKey };
      authSubBound = false;
      bindAuthSubscription();
    } catch {
      supabase = null;
      authSubBound = false;
      supabaseConfig = { configured: false, url: '', anonKey: '' };
      return { configured: false, user: null };
    }

    const user = await resolveCurrentUser(supabase);
    cleanOAuthParamsFromUrl();
    return { configured: true, user };
  })();

  try {
    return await initPromise;
  } finally {
    initPromise = null;
  }
}

async function ensureSupabase() {
  if (!supabase) {
    await initSupabase();
  }
  if (!supabase) {
    throw new Error('Servizio account temporaneamente non raggiungibile. Riprova tra qualche secondo.');
  }
  bindAuthSubscription();
  return supabase;
}

export function onAuthStateChange(callback) {
  if (typeof callback !== 'function') return () => {};
  authListeners.add(callback);
  bindAuthSubscription();
  return () => {
    authListeners.delete(callback);
  };
}

export async function signInWithEmail(email, password) {
  const client = await ensureSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  const user = data?.user || data?.session?.user || null;
  if (user) notifyAuthListeners(user);
  return user;
}

export async function signUpWithEmail(email, password) {
  const client = await ensureSupabase();
  const emailRedirectTo = `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { emailRedirectTo }
  });
  if (error) throw error;
  if (data?.session?.user) notifyAuthListeners(data.session.user);
  return data;
}

export async function signInWithGoogle() {
  const client = await ensureSupabase();
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await client.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo }
  });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  if (!supabase) return;
  await supabase.auth.signOut();
  notifyAuthListeners(null);
}

export async function fetchTrips(userId) {
  const client = await ensureSupabase();
  const { data, error } = await client.from('trips').select('*').eq('user_id', userId);
  if (error) throw error;
  return data || [];
}

// Prezzi rilevati dal controllo giornaliero
export async function fetchChecks(userId) {
  const client = await ensureSupabase();
  const { data, error } = await client
    .from('price_checks')
    .select('trip_id, kind, sig, checked_at, items')
    .eq('user_id', userId)
    .order('checked_at', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data || []).map((c) => ({ tripId: c.trip_id, kind: c.kind, sig: c.sig, at: Date.parse(c.checked_at), items: c.items }));
}

// Dispositivi che ricevono gli avvisi di ribasso
export async function savePushSubscription(userId, { endpoint, keys }) {
  const client = await ensureSupabase();
  const { error } = await client.from('push_subscriptions')
    .upsert({ endpoint, user_id: userId, p256dh: keys.p256dh, auth: keys.auth, updated_at: new Date().toISOString() }, { onConflict: 'endpoint' });
  if (error) throw error;
}

export async function deletePushSubscription(endpoint) {
  const client = await ensureSupabase();
  const { error } = await client.from('push_subscriptions').delete().eq('endpoint', endpoint);
  if (error) throw error;
}

export async function upsertTrip(row) {
  const client = await ensureSupabase();
  const { error } = await client.from('trips').upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

// Link di sola lettura: il codice segreto lo crea il database
export async function shareTrip(id) {
  const client = await ensureSupabase();
  const { data, error } = await client.rpc('share_trip', { trip: id });
  if (error) throw error;
  return data || null;
}

export async function unshareTrip(id) {
  const client = await ensureSupabase();
  const { error } = await client.rpc('unshare_trip', { trip: id });
  if (error) throw error;
}

// Chi apre un link non ha un account: basta la chiave pubblica
async function publicRpc(name, body) {
  const env = window.__VOLORADAR_ENV__ || {};
  const url = (env.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const key = (env.SUPABASE_ANON_KEY || '').trim();
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000)
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.status === 204 ? null : res.json();
}
// null = link non più valido
export const fetchShared = (token) => publicRpc('shared_trip', { token });
// { idAttività: { n: voti, mine: ho votato io } }
export const fetchVotes = (token, who) => publicRpc('shared_votes', { token, who });
export const voteItem = (token, item, who, liked) => publicRpc('vote_item', { token, item, who, liked });

export async function deleteTrip(userId, id) {
  const client = await ensureSupabase();
  const { error } = await client.from('trips').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

export async function fetchTravelerProfile(userId) {
  if (!supabase || !userId) return null;
  const { data, error } = await supabase
    .from('traveler_profiles')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function saveTravelerProfile(userId, profile) {
  if (!supabase || !userId) return null;
  const payload = {
    user_id: userId,
    default_origin: profile.defaultOrigin || 'ROM',
    default_origin_label: profile.defaultOriginLabel || 'Roma (ROM)',
    active_group_id: profile.activeGroupId || null,
    groups_json: Array.isArray(profile.groups) ? profile.groups : []
  };
  const { data, error } = await supabase
    .from('traveler_profiles')
    .upsert(payload, { onConflict: 'user_id' })
    .select()
    .single();
  if (error) throw error;
  return data;
}
