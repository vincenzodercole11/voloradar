import { createClient } from "jsr:@supabase/supabase-js@2";
import { comparePrice, dropMessage, isDirect, keyOf } from "./drops.js";
import { notifyUser, pushKeys } from "./push.ts";

// Daily price check for saved trips, started by pg_cron (see supabase/price-watch.sql).
// Safe to call by anyone: POST reads no input and only handles trips that are due,
// GET returns the public key that browsers need to subscribe to notifications.
const URL_ = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const db = createClient(URL_, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const MAX_TRIPS = 4;
const WORKERS = 2;
const HOUR = 3600_000;

async function search(action: string, params: unknown): Promise<any[]> {
  const res = await fetch(`${URL_}/functions/v1/routestack-proxy`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: ANON, Authorization: `Bearer ${ANON}` },
    body: JSON.stringify({ action, params }),
    signal: AbortSignal.timeout(85_000),
  });
  const data = await res.json();
  if (!data?.ok || !Array.isArray(data.items)) throw new Error(data?.error || `HTTP ${res.status}`);
  return data.items
    .map((i: any) => ({ ...i, price: Math.round(Number(action === "hotels" ? i.totalPrice : i.price)) }))
    .filter((i: any) => i.price > 0)
    .sort((a: any, b: any) => a.price - b.price);
}

// Returns the offers found, null if there is nothing to check, false if the check failed
async function checkKind(trip: any, kind: "flight" | "hotel"): Promise<any[] | null | false> {
  const job = trip.jobs?.[kind];
  if (!job) return null;
  try {
    const items = await search(kind === "flight" ? "flights" : "hotels", job.params);
    const direct = items.find(isDirect);
    const pinned = job.pin && items.find((i) => keyOf(kind, i) === job.pin);
    const keep = [...new Set([items[0], kind === "flight" ? direct : null, pinned].filter(Boolean))];
    const { error } = await db.from("price_checks").insert({
      trip_id: trip.trip_id,
      user_id: trip.user_id,
      kind,
      sig: String(job.sig),
      items: keep,
    });
    if (error) throw error;
    return items;
  } catch (err) {
    console.warn(`${kind} check failed for trip ${trip.trip_id}:`, (err as Error)?.message);
    return false;
  }
}

// Compares the new prices with the last known ones and notifies the trip's owner if they dropped
async function notifyDrops(trip: any, results: Record<string, any[] | null | false>) {
  const { data, error } = await db.from("price_watch_state").select("refs").eq("trip_id", trip.trip_id).single();
  if (error) throw error;
  const refs = { ...data.refs };
  const drops = [];
  for (const [kind, items] of Object.entries(results)) {
    if (!items) continue;
    const { ref, drop } = comparePrice(kind, trip.jobs[kind], items, refs[kind]);
    refs[kind] = ref;
    if (drop) drops.push(drop);
  }
  // If no device could be reached, keep the old prices: the next check tries again
  if (drops.length && !(await notifyUser(db, trip.user_id, dropMessage(trip.trip_id, trip.jobs.city, drops)))) return;
  const { error: failed } = await db.from("price_watch_state").update({ refs }).eq("trip_id", trip.trip_id);
  if (failed) throw failed;
}

async function run(trips: any[]) {
  const worker = async () => {
    for (let trip = trips.shift(); trip; trip = trips.shift()) {
      const [flight, hotel] = await Promise.all([checkKind(trip, "flight"), checkKind(trip, "hotel")]);
      await notifyDrops(trip, { flight, hotel })
        .catch((err) => console.warn(`notification failed for trip ${trip.trip_id}:`, err?.message));
      // On failure the claim already schedules a new attempt in 2 hours
      if (flight !== false && hotel !== false) {
        await db.from("price_watch_state")
          .update({ next_at: new Date(Date.now() + 23.5 * HOUR).toISOString() })
          .eq("trip_id", trip.trip_id);
      }
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
}

const CORS = { "Access-Control-Allow-Origin": "*" };

Deno.serve(async (req) => {
  if (req.method === "GET") {
    try {
      return Response.json({ publicKey: (await pushKeys(db)).public_key }, { headers: CORS });
    } catch (err) {
      console.error("push keys:", (err as Error)?.message);
      return Response.json({ ok: false }, { status: 500, headers: CORS });
    }
  }
  if (req.method !== "POST") return new Response(null, { status: 405 });
  const { data, error } = await db.rpc("claim_price_checks", { max_trips: MAX_TRIPS });
  if (error) {
    console.error("claim failed:", error.message);
    return Response.json({ ok: false }, { status: 500 });
  }
  // @ts-ignore EdgeRuntime is provided by Supabase
  EdgeRuntime.waitUntil(run([...data]));
  return Response.json({ ok: true, trips: data.length }, { status: 202 });
});
