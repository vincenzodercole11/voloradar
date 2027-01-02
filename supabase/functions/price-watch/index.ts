import { createClient } from "jsr:@supabase/supabase-js@2";

// Daily price check for saved trips, started by pg_cron (see supabase/price-watch.sql).
// Safe to call by anyone: it reads no input and only handles trips that are due.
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

// Same identity used by itemKey() in public/js/core/trip.js
const keyOf = (kind: string, i: any) =>
  kind === "flight"
    ? [i.flightNumber, i.outbound?.departureTime, i.inbound?.departureTime].join("|")
    : String(i.id || i.name);

async function checkKind(trip: any, kind: "flight" | "hotel"): Promise<boolean> {
  const job = trip.jobs?.[kind];
  if (!job) return true;
  try {
    const items = await search(kind === "flight" ? "flights" : "hotels", job.params);
    const direct = items.find((i) => i.outbound?.stops === 0 && (!i.inbound || i.inbound.stops === 0));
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
    return true;
  } catch (err) {
    console.warn(`${kind} check failed for trip ${trip.trip_id}:`, (err as Error)?.message);
    return false;
  }
}

async function run(trips: any[]) {
  const worker = async () => {
    for (let trip = trips.shift(); trip; trip = trips.shift()) {
      const done = await Promise.all([checkKind(trip, "flight"), checkKind(trip, "hotel")]);
      // On failure the claim already schedules a new attempt in 2 hours
      if (done.every(Boolean)) {
        await db.from("price_watch_state")
          .update({ next_at: new Date(Date.now() + 23.5 * HOUR).toISOString() })
          .eq("trip_id", trip.trip_id);
      }
    }
  };
  await Promise.all(Array.from({ length: WORKERS }, worker));
}

Deno.serve(async () => {
  const { data, error } = await db.rpc("claim_price_checks", { max_trips: MAX_TRIPS });
  if (error) {
    console.error("claim failed:", error.message);
    return Response.json({ ok: false }, { status: 500 });
  }
  // @ts-ignore EdgeRuntime is provided by Supabase
  EdgeRuntime.waitUntil(run([...data]));
  return Response.json({ ok: true, trips: data.length }, { status: 202 });
});
