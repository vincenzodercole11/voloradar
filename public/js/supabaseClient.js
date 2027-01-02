const LOCAL_SB_URL = 'voloradar_supabase_url';
const LOCAL_SB_KEY = 'voloradar_supabase_anon_key';

let supabase = null;
let supabaseConfig = { configured: false, url: '', anonKey: '' };

export async function initSupabase() {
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
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    supabase = createClient(url, anonKey, {
      auth: {
        flowType: 'pkce',
        detectSessionInUrl: true,
        persistSession: true,
        autoRefreshToken: true
      }
    });
    supabaseConfig = { configured: true, url, anonKey };
    const { data } = await supabase.auth.getUser();
    return { configured: true, user: data?.user || null };
  } catch {
    supabaseConfig = { configured: false, url: '', anonKey: '' };
    return { configured: false, user: null };
  }
}

export function getSupabaseStatus() {
  return { ...supabaseConfig, clientReady: Boolean(supabase) };
}

export function saveLocalSupabaseConfig(url, anonKey) {
  localStorage.setItem(LOCAL_SB_URL, (url || '').trim());
  localStorage.setItem(LOCAL_SB_KEY, (anonKey || '').trim());
}

export function onAuthStateChange(callback) {
  if (!supabase) return () => {};
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session?.user || null);
  });
  return () => data?.subscription?.unsubscribe();
}

export async function signInWithEmail(email, password) {
  if (!supabase) throw new Error('Supabase non configurato.');
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signUpWithEmail(email, password) {
  if (!supabase) throw new Error('Supabase non configurato.');
  const emailRedirectTo = `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo }
  });
  if (error) throw error;
  return data;
}

export async function signInWithGoogle() {
  if (!supabase) throw new Error('Supabase non configurato.');
  const redirectTo = `${window.location.origin}${window.location.pathname}`;
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo }
  });
  if (error) throw error;
  return data;
}

export async function signOutUser() {
  if (!supabase) return;
  await supabase.auth.signOut();
}

export async function fetchUserTrips(userId) {
  if (!supabase || !userId) return [];
  const { data, error } = await supabase
    .from('trips')
    .select('*')
    .eq('user_id', userId)
    .order('updated_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

export async function saveTripToCloud(userId, trip) {
  if (!supabase || !userId) return null;
  const payload = {
    user_id: userId,
    title: trip.title || 'Il mio Viaggio',
    origin: trip.origin || null,
    destination: trip.destination || null,
    departure_date: trip.departureDate || null,
    return_date: trip.returnDate || null,
    flight_json: trip.flight || null,
    hotel_json: trip.hotel || null,
    days_json: trip.days || []
  };

  if (trip.cloudId) {
    const { data, error } = await supabase
      .from('trips')
      .update(payload)
      .eq('id', trip.cloudId)
      .eq('user_id', userId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const { data, error } = await supabase
    .from('trips')
    .insert(payload)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteTripFromCloud(userId, cloudId) {
  if (!supabase || !userId || !cloudId) return;
  const { error } = await supabase
    .from('trips')
    .delete()
    .eq('id', cloudId)
    .eq('user_id', userId);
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
