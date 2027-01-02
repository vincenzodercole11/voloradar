// Decides when a price drop is worth a notification. Plain JS so the Node tests can import it.

// Same identity used by itemKey() in public/js/core/trip.js
export const keyOf = (kind, i) =>
  kind === "flight"
    ? [i.flightNumber, i.outbound?.departureTime, i.inbound?.departureTime].join("|")
    : String(i.id || i.name);

export const isDirect = (i) => i.outbound?.stops === 0 && (!i.inbound || i.inbound.stops === 0);

// The offer the app shows for this trip: the chosen one, or the cheapest (direct, if requested).
// "items" is sorted by price.
export function followed(kind, job, items) {
  if (job.pin) return items.find((i) => keyOf(kind, i) === job.pin) || null;
  return (kind === "flight" && job.direct ? items.find(isDirect) : items[0]) || null;
}

// "ref" is the price to beat: the last one notified or seen in the app, raised when prices go up,
// so several small drops add up to one notification.
export function comparePrice(kind, job, items, ref, now = Date.now()) {
  const price = followed(kind, job, items)?.price;
  if (!price) return { ref: ref || null, drop: null };
  const key = JSON.stringify([job.sig, job.pin || null, Boolean(job.direct)]);
  const mine = ref?.key === key ? ref : null;
  const seen = Number(job.price) > 0 && !(mine && mine.at >= Number(job.at || 0));
  const base = seen ? Number(job.price) : mine?.price ?? null;
  if (base !== null && base - price >= Math.max(5, base * 0.02)) {
    return { ref: { key, price, at: now }, drop: { kind, price, by: base - price } };
  }
  return { ref: { key, price: Math.max(base ?? price, price), at: now }, drop: null };
}

const euro = (n) => `€\u00a0${Math.round(n).toLocaleString("it-IT", { useGrouping: "always" })}`;

export function dropMessage(tripId, city, drops) {
  const where = String(city || "").slice(0, 60);
  const [d] = drops;
  const title = drops.length > 1
    ? `${where || "Il tuo viaggio"}: volo e hotel sono scesi`
    : d.kind === "flight"
      ? `Il volo${where ? ` per ${where}` : ""} è sceso a ${euro(d.price)}`
      : `L’hotel${where ? ` a ${where}` : ""} è sceso a ${euro(d.price)}`;
  const body = drops.length > 1
    ? drops.map((x) => `${x.kind === "flight" ? "Volo" : "Hotel"} ${euro(x.price)} (−${euro(x.by)})`).join(", ")
    : `${euro(d.by)} in meno. Tocca per aprire il viaggio.`;
  return { title, body, tag: `trip-${tripId}`, url: `#/t/${tripId}` };
}
