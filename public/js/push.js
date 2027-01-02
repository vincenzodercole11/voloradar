// Avvisi di ribasso su questo dispositivo (Web Push). Li invia la funzione "price-watch".
import { deletePushSubscription, savePushSubscription } from './supabaseClient.js';

const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

// 'unsupported' | 'install' (iPhone: solo da schermata Home) | 'denied' | 'granted' | 'off' (da chiedere)
export function pushStatus() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return isIos() && !navigator.standalone ? 'install' : 'unsupported';
  }
  return { granted: 'granted', denied: 'denied' }[Notification.permission] || 'off';
}

async function publicKey() {
  const url = (window.__VOLORADAR_ENV__?.SUPABASE_URL || '').trim().replace(/\/$/, '');
  const res = await fetch(`${url}/functions/v1/price-watch`, { signal: AbortSignal.timeout(15000) });
  const key = (await res.json().catch(() => null))?.publicKey;
  if (!res.ok || !key) throw new Error(`Chiave avvisi non disponibile (${res.status})`);
  return Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}

const sameKey = (sub, key) => {
  const old = sub.options?.applicationServerKey;
  return old && String(new Uint8Array(old)) === String(key);
};

// Il permesso va chiesto per primo: il browser lo accetta solo subito dopo un tocco
export async function enablePush(userId) {
  const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
  if (permission !== 'granted') return permission === 'denied' ? 'denied' : 'off';
  const [key, reg] = await Promise.all([publicKey(), navigator.serviceWorker.ready]);
  const options = { userVisibleOnly: true, applicationServerKey: key };
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ||= await reg.pushManager.subscribe(options);
  try {
    await savePushSubscription(userId, sub.toJSON());
  } catch {
    // Iscrizione rimasta da un altro account su questo dispositivo: se ne crea una nuova
    await sub.unsubscribe();
    sub = await reg.pushManager.subscribe(options);
    await savePushSubscription(userId, sub.toJSON());
  }
  return 'on';
}

export async function disablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await sub.unsubscribe();
  await deletePushSubscription(sub.endpoint);
}
