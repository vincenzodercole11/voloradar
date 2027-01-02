// Le cose da fare prima di partire, proposte in base ai Paesi del viaggio. Si possono spuntare, togliere e aggiungere.
import { isoOf } from './airports.js';
import { countryNamed } from './countries.js';
import { stopsOf } from './core/trip.js';

// Unione Europea e area Schengen: si viaggia con la carta d'identità e vale la tessera sanitaria
const EUROPE = new Set('AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS NO CH LI'.split(' '));
const EURO = new Set('AT BE BG HR CY EE FI FR DE GR IE IT LV LT LU MT NL PT SK SI ES AD MC SM VA ME XK'.split(' '));

// Codici dei Paesi visitati; null = Paese non riconosciuto (trattato come fuori Europa)
export function countriesOf(trip) {
  return [...new Set(stopsOf(trip).map((s) => (s.country && countryNamed(s.country)?.iso) || isoOf(s.gate?.iata || s.iata) || null))];
}

export function isAbroad(trip) {
  const home = isoOf(trip.origin.iata);
  return countriesOf(trip).some((c) => c !== home);
}

export function defaultTodos(trip) {
  const list = countriesOf(trip);
  const far = list.some((c) => !EUROPE.has(c));
  const todo = (id, text) => ({ id, text, done: false });
  if (!isAbroad(trip)) return [todo('doc', 'Documento d’identità valido'), todo('book', 'Prenotazioni salvate sul telefono')];
  return [
    far ? todo('doc', 'Passaporto valido per tutto il viaggio') : todo('doc', 'Carta d’identità valida per l’espatrio o passaporto'),
    far && todo('visa', 'Visto o autorizzazione d’ingresso, se richiesti'),
    far ? todo('health', 'Assicurazione sanitaria di viaggio') : todo('health', 'Tessera sanitaria europea'),
    list.some((c) => !EURO.has(c)) && todo('money', 'Valuta locale o carta senza commissioni'),
    far && todo('net', 'Internet all’estero: roaming o SIM'),
    todo('book', 'Prenotazioni salvate sul telefono')
  ].filter(Boolean);
}

export const todosOf = (trip) => (Array.isArray(trip.todos) ? trip.todos : defaultTodos(trip));
