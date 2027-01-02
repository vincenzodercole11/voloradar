// Link a Google Voli già compilato. La ricerca sta nel parametro "tfs": un messaggio protobuf in base64.
const varint = (n) => (n > 127 ? [(n & 127) | 128, ...varint(n >> 7)] : [n]);
const num = (field, n) => [...varint(field << 3), ...varint(n)];
const bytes = (field, body) => [...varint((field << 3) | 2), ...varint(body.length), ...body];
const text = (field, s) => bytes(field, [...s].map((c) => c.charCodeAt(0)));
const airport = (field, iata) => bytes(field, [...num(1, 1), ...text(2, iata)]);
const CABINS = { ECONOMY: 1, PREMIUM_ECONOMY: 2, BUSINESS: 3, FIRST: 4 };

// legs: [[data, da, a], …]
export function googleFlightsUrl({ legs, adults, children, cabin }) {
  const [[, a, b], back] = legs;
  const kind = !back ? 2 : back[1] === b && back[2] === a ? 1 : 3; // sola andata, andata e ritorno, più tratte
  const body = [
    ...num(1, 28), ...num(2, 2),
    ...legs.flatMap(([day, from, to]) => bytes(3, [...text(2, day), ...airport(13, from), ...airport(14, to)])),
    ...Array.from({ length: adults }, () => num(8, 1)).flat(),
    ...Array.from({ length: children }, () => num(8, 2)).flat(),
    ...num(9, CABINS[cabin] || 1), ...num(19, kind)
  ];
  const tfs = btoa(String.fromCharCode(...body)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `https://www.google.com/travel/flights/search?tfs=${tfs}&curr=EUR&hl=it`;
}
