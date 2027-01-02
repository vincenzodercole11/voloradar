// Decides when a price drop is worth a notification. Plain JS so the Node tests can import it.

// Same identity used by itemKey() in public/js/core/trip.js
export const keyOf = (kind, i) =>
  kind === "flight"
    ? [i.flightNumber, i.outbound?.departureTime, i.inbound?.departureTime].join("|")
    : String(i.id || i.name);

// Same rules as eligible() in public/js/core/trip.js
const isNight = (leg) => leg.overnight ?? Boolean(leg.nextDay || leg.departureTime < "05:00");
export function matches(filters, i) {
  const f = filters || {};
  const on = (v) => v !== null && v !== undefined;
  const legs = [i.outbound, i.inbound].filter(Boolean);
  return (!on(f.stops) || legs.every((l) => (l.stops || 0) <= f.stops)) &&
    (!on(f.hours) || legs.every((l) => l.durationMinutes && l.durationMinutes <= f.hours * 60)) &&
    (!on(f.nightOut) || isNight(i.outbound) === f.nightOut) &&
    (!on(f.nightBack) || !i.inbound || isNight(i.inbound) === f.nightBack);
}

// Same rules as passesHotel() in public/js/core/trip.js
export function matchesHotel(filters, h) {
  const f = filters || {};
  const on = (v) => v !== null && v !== undefined;
  return (!on(f.stars) || (h.stars || 0) >= f.stars) &&
    (!on(f.rating) || (h.rating || 0) >= f.rating) &&
    (!f.breakfast || Boolean(h.breakfastIncluded)) &&
    (!f.refund || Boolean(h.freeCancellation));
}

// The offer the app shows for this trip: the chosen one, or the cheapest that passes the filters.
// "items" is sorted by price.
export function followed(kind, job, items) {
  if (job.pin) return items.find((i) => keyOf(kind, i) === job.pin) || null;
  return (kind === "flight" ? items.find((i) => matches(job.filters || (job.direct && { stops: 0 }), i)) : items.find((i) => matchesHotel(job.filters, i))) || null;
}

// "ref" is the price to beat: the last one notified or seen in the app, raised when prices go up,
// so several small drops add up to one notification.
export function comparePrice(kind, job, items, ref, now = Date.now()) {
  const price = followed(kind, job, items)?.price;
  if (!price) return { ref: ref || null, drop: null };
  const key = JSON.stringify([job.sig, job.pin || null, job.filters || null]);
  const mine = ref?.key === key ? ref : null;
  const seen = Number(job.price) > 0 && !(mine && mine.at >= Number(job.at || 0));
  const base = seen ? Number(job.price) : mine?.price ?? null;
  if (base !== null && base - price >= Math.max(5, base * 0.02)) {
    return { ref: { key, price, at: now }, drop: { kind, city: job.city, price, by: base - price } };
  }
  return { ref: { key, price: Math.max(base ?? price, price), at: now }, drop: null };
}

// Tells when the trip total crosses the budget. "prices" holds the new price of each checked kind;
// "prev" is the side it was on at the last check ("over" / "under").
export function budgetChange(jobs, prices, prev) {
  const limit = Number(jobs?.budget?.limit);
  if (!(limit > 0)) return { state: null, note: null };
  let total = Number(jobs.budget.fixed) || 0;
  let seen = total;
  for (const [kind, job] of Object.entries(jobs)) {
    if (!job?.action) continue;
    const price = prices[kind] ?? job.price;
    if (!price || !job.price) return { state: prev || null, note: null }; // incomplete total: nothing to say
    total += price;
    seen += job.price;
  }
  const side = (n) => (n > limit ? "over" : "under");
  const state = side(total);
  return { state, note: state !== (prev || side(seen)) ? { over: state === "over", total, limit } : null };
}

const euro = (n) => `€\u00a0${Math.round(n).toLocaleString("it-IT", { useGrouping: "always" })}`;

export function dropMessage(tripId, name, drops) {
  const cut = (s) => String(s || "").slice(0, 60);
  const [d] = drops;
  const flights = drops.filter((x) => x.kind === "flight").length;
  const title = drops.length > 1
    ? `${cut(name) || "Il tuo viaggio"}: ${flights ? "volo e hotel" : "gli hotel"} sono scesi`
    : flights
      ? `Il volo${d.city ? ` per ${cut(d.city)}` : ""} è sceso a ${euro(d.price)}`
      : `L’hotel${d.city ? ` a ${cut(d.city)}` : ""} è sceso a ${euro(d.price)}`;
  const label = (x) => (x.kind === "flight" ? "Volo" : `Hotel${drops.length - flights > 1 ? ` ${cut(x.city)}` : ""}`);
  const body = drops.length > 1
    ? drops.map((x) => `${label(x)} ${euro(x.price)} (−${euro(x.by)})`).join(", ")
    : `${euro(d.by)} in meno. Tocca per aprire il viaggio.`;
  return { title, body, tag: `trip-${tripId}`, url: `#/t/${tripId}` };
}

export function budgetMessage(tripId, name, note) {
  const trip = String(name || "Il tuo viaggio").slice(0, 60);
  return {
    title: note.over ? `${trip}: il totale ha superato il budget` : `${trip}: il totale è tornato nel budget`,
    body: `Ora ${euro(note.total)} su ${euro(note.limit)}. Tocca per aprire il viaggio.`,
    tag: `budget-${tripId}`,
    url: `#/t/${tripId}`,
  };
}
