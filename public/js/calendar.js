// Il viaggio come file di calendario (.ics): voli, soggiorni, spostamenti e attività con una data.
import { addDaysIso } from './italianCalendar.js';
import { currentQuote, hotelKinds, legTo, stay, stopsOf, tripName } from './core/trip.js';
import { MODE_TEXT, airportName, legText, rideText } from './ui/views.js';

const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
// Le righe lunghe vanno spezzate, con uno spazio all'inizio del seguito
const fold = (line) => line.match(/.{1,60}/gu).join('\r\n ');
const stamp = (d) => d.toISOString().replace(/[-:]|\.\d+/g, '');
const allDay = (from, to = addDaysIso(from, 1)) =>
  [`DTSTART;VALUE=DATE:${from.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${to.replaceAll('-', '')}`];
// Senza fuso: l'orario di partenza è quello locale del posto
function timed(iso, time, minutes) {
  const start = new Date(`${iso}T${time}:00Z`);
  const end = new Date(start.getTime() + Math.max(minutes || 60, 1) * 60000);
  return [`DTSTART:${stamp(start).slice(0, 15)}`, `DTEND:${stamp(end).slice(0, 15)}`];
}
const isTime = (t) => /^\d\d:\d\d$/.test(t || '');

export function tripCalendar(trip, now = new Date()) {
  const events = [];
  const add = (key, when, summary, description = '') => events.push([
    'BEGIN:VEVENT', `UID:${trip.id}-${key}@ourtrip`, `DTSTAMP:${stamp(now)}`, ...when,
    `SUMMARY:${esc(summary)}`, description && `DESCRIPTION:${esc(description)}`, 'END:VEVENT'
  ].filter(Boolean));
  const fly = (key, leg, iso, airline) => {
    if (!leg) return;
    const date = leg.departureDate || iso;
    add(key, isTime(leg.departureTime) ? timed(date, leg.departureTime, leg.durationMinutes) : allDay(date),
      `Volo ${airportName(leg.origin)} → ${airportName(leg.destination)}`, [airline, legText(leg)].filter(Boolean).join('\n'));
  };

  const flight = currentQuote(trip, 'flight')?.item;
  fly('andata', flight?.outbound, trip.dep, flight?.airlineName);
  hotelKinds(trip).forEach((kind, i) => {
    const { stop, checkIn, checkOut } = stay(trip, kind);
    const leg = legTo(trip, i);
    if (leg?.flight) fly(`leg${i}`, leg.flight.outbound, checkIn, leg.flight.airlineName);
    else if (leg) {
      const ride = leg.day === checkIn ? leg.ride : null; // orari scelti per un'altra data: non valgono più
      add(`leg${i}`, isTime(ride?.dep) ? timed(checkIn, ride.dep, ride.minutes) : allDay(checkIn),
        `${ride?.name || MODE_TEXT[leg.mode]} ${stopsOf(trip)[i - 1].city} → ${stop.city}`, ride ? rideText(ride) : '');
    }
    const hotel = currentQuote(trip, kind)?.item?.name;
    add(kind, allDay(checkIn, checkOut), hotel ? `${hotel} (${stop.city})` : `Soggiorno a ${stop.city}`);
  });
  fly('ritorno', flight?.inbound, trip.ret, flight?.airlineName);
  for (const i of trip.items) {
    if (i.day === null) continue;
    const day = addDaysIso(trip.dep, i.day);
    add(`item-${i.id}`, isTime(i.time) ? timed(day, i.time, 60) : allDay(day), i.title);
  }

  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//OurTrip//IT', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(tripName(trip))}`, ...events.flat(), 'END:VCALENDAR'
  ].map(fold).join('\r\n') + '\r\n';
}
