import { applyChecks, fromRow, toRow } from './trip.js';
import { watchJobs } from './quotes.js';

// Una sincronizzazione alla volta: scarica, unisce, elimina, carica.
export function createSync({ store, cloud, findPlace, onState = () => {} }) {
  let userId = null;
  let timer = null;
  let chain = Promise.resolve();

  async function run(pull) {
    const uid = userId;
    if (!uid) return;
    onState('syncing');
    try {
      if (pull) {
        const rows = await cloud.fetchTrips(uid);
        if (uid !== userId) return;
        store.mergeCloud(rows.map((r) => fromRow(r, findPlace)).filter(Boolean), rows.map((r) => r.id));
        const checks = await cloud.fetchChecks(uid);
        if (uid !== userId) return;
        for (const id of new Set(checks.map((c) => c.tripId))) {
          store.update(id, (t) => applyChecks(t, checks.filter((c) => c.tripId === id)));
        }
      }
      for (const id of store.pendingDeletes()) {
        await cloud.deleteTrip(uid, id);
        store.deleteDone(id);
      }
      for (const { id } of store.dirty()) {
        const trip = store.get(id);
        if (!trip) continue; // eliminato mentre si caricavano gli altri
        await cloud.upsertTrip(toRow(trip, uid, trip.watch ? watchJobs(trip) : null));
        store.markSynced(trip.id, trip.updatedAt);
      }
      onState('ok');
    } catch (err) {
      console.warn('Sincronizzazione non riuscita:', err?.message || err);
      onState('error');
    }
  }
  const enqueue = (pull) => (chain = chain.then(() => run(pull)));

  return {
    start(id) {
      userId = id;
      return enqueue(true);
    },
    schedule() {
      if (!userId || (!store.dirty().length && !store.pendingDeletes().length)) return;
      clearTimeout(timer);
      timer = setTimeout(() => enqueue(false), 1200);
    },
    async stop() {
      clearTimeout(timer);
      await enqueue(false);
      userId = null;
    },
    pull: () => enqueue(true),
    // Carica subito le modifiche in sospeso
    flush() {
      clearTimeout(timer);
      return enqueue(false);
    }
  };
}
