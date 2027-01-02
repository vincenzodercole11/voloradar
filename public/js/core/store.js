// Viaggi e profilo: salvati sempre in locale, sincronizzati col cloud quando c'è un account.
import { DEFAULT_GROUPS, isValidTrip, normalizeGroup } from './trip.js';

const TRIPS_KEY = 'voloradar_trips_v2';
const PROFILE_KEY = 'voloradar_traveler_profile_v1';

export function createStore(storage) {
  const listeners = new Set();
  let data;
  let profile;

  const read = (key) => {
    try {
      return JSON.parse(storage.getItem(key) || 'null');
    } catch {
      return null;
    }
  };
  const write = (key, value) => {
    try {
      storage.setItem(key, JSON.stringify(value));
    } catch (err) {
      console.error('Salvataggio locale non riuscito:', err);
    }
  };
  const emit = () => listeners.forEach((cb) => cb());
  const save = () => {
    write(TRIPS_KEY, data);
    emit();
  };

  function load() {
    const raw = read(TRIPS_KEY) || {};
    data = {
      trips: Object.fromEntries(Object.entries(raw.trips || {}).filter(([, t]) => isValidTrip(t))),
      synced: raw.synced || {}, // id -> updatedAt dell'ultima versione presente nel cloud
      deleted: raw.deleted || [] // da eliminare dal cloud
    };
    const p = read(PROFILE_KEY) || {};
    const groups = (Array.isArray(p.groups) && p.groups.length ? p.groups : DEFAULT_GROUPS).map(normalizeGroup);
    profile = {
      defaultOrigin: p.defaultOrigin || 'ROM',
      defaultOriginLabel: p.defaultOriginLabel || 'Roma (ROM)',
      activeGroupId: p.activeGroupId || groups[0].id,
      groups
    };
  }
  load();

  return {
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    reload() {
      load();
      emit();
    },
    get: (id) => data.trips[id] || null,
    list: () => Object.values(data.trips).sort((a, b) => a.dep.localeCompare(b.dep)),
    add(trip) {
      data.trips[trip.id] = trip;
      data.deleted = data.deleted.filter((id) => id !== trip.id);
      save();
      return trip;
    },
    update(id, fn) {
      const prev = data.trips[id];
      if (!prev) return null;
      const next = fn(prev);
      if (next === prev) return prev;
      data.trips[id] = { ...next, updatedAt: Math.max(Date.now(), prev.updatedAt + 1) };
      save();
      return data.trips[id];
    },
    remove(id) {
      const trip = data.trips[id];
      delete data.trips[id];
      // Sempre in lista: un caricamento potrebbe essere ancora in corso
      delete data.synced[id];
      if (!data.deleted.includes(id)) data.deleted.push(id);
      save();
      return trip;
    },
    profile: () => profile,
    setProfile(patch) {
      profile = { ...profile, ...patch };
      write(PROFILE_KEY, profile);
      emit();
      return profile;
    },

    // ---- sincronizzazione ----
    pendingDeletes: () => [...data.deleted],
    deleteDone(id) {
      data.deleted = data.deleted.filter((x) => x !== id);
      write(TRIPS_KEY, data);
    },
    dirty: () => Object.values(data.trips).filter((t) => data.synced[t.id] !== t.updatedAt),
    markSynced(id, updatedAt) {
      if (!data.trips[id]) return;
      data.synced[id] = updatedAt;
      write(TRIPS_KEY, data);
    },
    mergeCloud(cloudTrips, cloudIds = cloudTrips.map((t) => t.id)) {
      for (const t of cloudTrips) {
        if (data.deleted.includes(t.id)) continue;
        const local = data.trips[t.id];
        if (!local || t.updatedAt > local.updatedAt) {
          data.trips[t.id] = t;
          data.synced[t.id] = t.updatedAt;
        }
      }
      const inCloud = new Set(cloudIds);
      for (const id of Object.keys(data.trips)) {
        // Era nel cloud e non c'è più: eliminato da un altro dispositivo, salvo modifiche locali
        if (!inCloud.has(id) && data.synced[id] === data.trips[id].updatedAt) {
          delete data.trips[id];
          delete data.synced[id];
        }
      }
      save();
    },
    forgetSynced() {
      for (const id of Object.keys(data.trips)) {
        if (data.synced[id] === data.trips[id].updatedAt) delete data.trips[id];
      }
      data.synced = {};
      data.deleted = [];
      save();
    }
  };
}
