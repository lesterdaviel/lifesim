// AGENT-V2-07 · autobús urbano (data/busLines.ts, systems/Bus.ts): `node scripts/check-bus.ts`.
// B1 paradas en el mundo (una por barrio), B2 línea circular, B3 más lento que el metro, B4 horario, B5 cobro y metro intacto.
import assert from 'node:assert/strict';
import { BUS_LINES } from '../src/data/busLines.ts';
import { busServiceOpen, busSpawnId, destinationsFrom, firstBus, nextDeparture, prepareBusRide, rideMinutes, tripMinutes } from '../src/systems/Bus.ts';
import { getLocation, isWalkable, ROADWAY, validate } from '../src/systems/LocationSystem.ts';
import { routeBetween } from '../src/systems/Transit.ts';
import { LINES } from '../src/data/transit.ts';
import { METRO_FARE, METRO_MINUTES } from '../src/config/constants.ts';
import type { Wallet } from '../src/systems/Commerce.ts';

const hm = (h: number, m: number): number => h * 60 + m;
const b1 = BUS_LINES.find((l) => l.id === 'B1')!;
assert.ok(b1, 'falta la B1');
const stop = (id: string) => {
  const s = b1.stops.find((x) => x.id === id);
  assert.ok(s, `falta la parada ${id}`);
  return s;
};

// B1: cada parada, en un point transitable fuera de la calzada, colgado del grafo y con su spawn de llegada; un barrio, al menos una.
const BARRIOS = ['campo-alto', 'arena', 'puerta-central', 'velaria', 'cuatro-rios', 'district', 'ribera', 'poligono-norte', 'casco-antiguo', 'luna'];
for (const line of BUS_LINES) {
  assert.equal(line.minutes.length, line.stops.length, `${line.id}: un tramo por parada (circular)`);
  assert.ok(line.minutes.every((m) => Number.isInteger(m) && m > 0), `${line.id}: tramos positivos`);
  assert.equal(new Set(line.stops.map((s) => s.id)).size, line.stops.length, `${line.id}: ids únicos`);
  for (const s of line.stops) {
    const loc = getLocation(s.location);
    validate(loc);
    const pt = loc.points?.[s.point];
    assert.ok(pt, `${s.id}: falta ${s.point}`);
    assert.match(s.point, /BUS_/, `${s.id}: point *BUS_*`);
    assert.ok(isWalkable(loc, pt.tx, pt.ty), `${s.id}: no transitable`);
    assert.ok(!ROADWAY.has(loc.ground[pt.ty][pt.tx]), `${s.id}: en la calzada`);
    assert.ok((loc.links ?? []).some(([a, b]) => a === s.point || b === s.point), `${s.id}: sin tramo al grafo`);
    const sp = loc.spawns[busSpawnId(s)];
    // Quien llega aparece junto a la parada, nunca encima de ella ni de ningún otro point (check-navigation).
    assert.ok(sp, `${s.id}: falta el spawn de llegada`);
    assert.equal(Math.max(Math.abs(sp.tx - pt.tx), Math.abs(sp.ty - pt.ty)), 1, `${s.id}: spawn de llegada adyacente al point`);
    assert.ok(isWalkable(loc, sp.tx, sp.ty), `${s.id}: spawn de llegada no transitable`);
    assert.ok(!ROADWAY.has(loc.ground[sp.ty][sp.tx]), `${s.id}: spawn de llegada en la calzada`);
    const on = Object.entries(loc.points ?? {}).find(([, p]) => p.tx === sp.tx && p.ty === sp.ty);
    assert.equal(on, undefined, `${s.id}: spawn de llegada encima de ${on?.[0]}`);
  }
}
for (const b of BARRIOS) assert.ok(b1.stops.some((s) => s.location === b), `B1: sin parada en ${b}`);
assert.equal(b1.stops.length, 12, 'B1: 12 paradas');

// B2: circular. Desde cada parada, las otras n-1 en orden con la vuelta; ida + vuelta = una vuelta entera.
const n = b1.stops.length;
const total = b1.minutes.reduce((a, b) => a + b, 0);
for (let i = 0; i < n; i++) {
  const from = b1.stops[i];
  const dests = destinationsFrom(b1, from);
  assert.deepEqual(dests.map((s) => s.id), Array.from({ length: n - 1 }, (_, k) => b1.stops[(i + 1 + k) % n].id), `${from.id}: destinos en orden`);
  assert.equal(rideMinutes(b1, from, b1.stops[(i + 1) % n]), b1.minutes[i], `${from.id}: tramo a la siguiente`);
  assert.equal(rideMinutes(b1, from, from), null, `${from.id}: mismo sitio`);
  let acc = 0;
  for (let k = 0; k < n - 1; k++) {
    acc += b1.minutes[(i + k) % n];
    assert.equal(rideMinutes(b1, from, dests[k]), acc, `${from.id} → ${dests[k].id}: acumulado`);
  }
  for (const to of dests) {
    assert.equal(rideMinutes(b1, from, to)! + rideMinutes(b1, to, from)!, total, `${from.id} ↔ ${to.id}: ida + vuelta = ${total}`);
    const next = nextDeparture(b1, from, hm(9, 0))!;
    assert.equal(tripMinutes(b1, from, to, hm(9, 0)), next - hm(9, 0) + rideMinutes(b1, from, to)!, `${from.id} → ${to.id}: espera + viaje`);
  }
}

// B3: por superficie siempre más lento que el metro entre esos barrios.
const metroOf: Record<string, string> = { district: 'vallesco', 'poligono-norte': 'decathlon' };
const metroStop = (location: string): string => metroOf[location] ?? location;
for (const a of b1.stops) for (const b of b1.stops) {
  if (a.location === b.location) continue;
  const metro = routeBetween(metroStop(a.location), metroStop(b.location));
  assert.ok(metro, `metro ${a.location} → ${b.location}`);
  const ride = rideMinutes(b1, a, b)!;
  assert.ok(ride > metro.minutes, `${a.id} → ${b.id}: bus ${ride} > metro ${metro.minutes}`);
}

// B4: horario de cabecera [06:00, 23:00) cada headwayMin; abierto ⇔ queda bus; un viaje empezado antes de las 23:00 se completa.
for (const s of b1.stops) {
  for (let m = 0; m < 1440; m++) {
    const next = nextDeparture(b1, s, m);
    assert.equal(busServiceOpen(b1, s, m), next !== null, `${s.id} ${m}: abierto ⇔ próximo bus`);
    if (next !== null) assert.ok(next >= m, `${s.id} ${m}: el bus no llega antes de ahora`);
  }
  assert.notEqual(nextDeparture(b1, s, hm(5, 59)), null, `${s.id}: 05:59 hay bus`);
}
const head = b1.stops[0];
assert.equal(nextDeparture(b1, head, hm(5, 59)), hm(6, 0), '05:59 en cabecera → primera 06:00');
assert.equal(firstBus(b1, head), hm(6, 0));
assert.equal(nextDeparture(b1, head, hm(6, 7)), hm(6, 15), '06:07 → 06:15');
assert.equal(nextDeparture(b1, head, hm(22, 45)), hm(22, 45), '22:45 → la última');
assert.equal(nextDeparture(b1, head, hm(22, 59)), null, '22:59 en cabecera → ya no sale ninguno');
assert.equal(nextDeparture(b1, head, hm(23, 0)), null, '23:00 en cabecera → null');
assert.equal(busServiceOpen(b1, head, hm(23, 0)), false);
const luna = stop('b1-luna');
const offLuna = total - b1.minutes[n - 1];
// El de las 22:45 de cabecera llega a Luna pasada la medianoche: de madrugada aún se coge.
const lateArrival = hm(22, 45) + offLuna - 1440;
assert.ok(lateArrival > 0, 'el último llega a Luna de madrugada');
assert.equal(nextDeparture(b1, luna, lateArrival - 1), lateArrival, 'de madrugada, el salido ayer a las 22:45');
assert.equal(nextDeparture(b1, luna, lateArrival + 1), hm(6, 0) + offLuna, 'pasado ése, el primero del día');
assert.notEqual(nextDeparture(b1, luna, hm(23, 59)), null, '23:59 en Luna: aún llegan los salidos antes de las 23:00');
const third = b1.stops[2];
assert.equal(nextDeparture(b1, third, hm(6, 7)), hm(6, 0) + b1.minutes[0] + b1.minutes[1], 'desfase por parada');

// B5: cobro exacto una vez con la tarjeta; sin tarjeta o sin saldo no cobra; mismo sitio y sin servicio rechazados.
const wallet = (card?: number): Wallet => ({ money: 50, inventory: {}, cards: card === undefined ? {} : { transport: card } });
const from = stop('b1-avenida-sur');
const to = stop('b1-ribera-oeste');
const w = wallet(10);
const ok = prepareBusRide(w, b1, from, to, hm(9, 0));
assert.ok(ok.ok);
assert.equal(ok.wallet.cards.transport, 8.5, '€1,50 exactos');
assert.equal(ok.wallet.money, 50, 'la tarjeta, no el efectivo');
assert.equal(w.cards.transport, 10, 'preparar no toca la cartera');
assert.equal(ok.minutes, tripMinutes(b1, from, to, hm(9, 0)));
const poor = wallet(1);
assert.ok(!prepareBusRide(poor, b1, from, to, hm(9, 0)).ok, 'sin saldo');
assert.equal(poor.cards.transport, 1);
assert.ok(!prepareBusRide(wallet(), b1, from, to, hm(9, 0)).ok, 'sin tarjeta');
assert.ok(prepareBusRide(wallet(10), b1, to, from, hm(9, 0)).ok, 'circular: la vuelta también vale');
assert.ok(!prepareBusRide(wallet(10), b1, from, from, hm(9, 0)).ok, 'mismo sitio');
const closed = wallet(10);
assert.ok(!prepareBusRide(closed, b1, head, b1.stops[1], hm(23, 30)).ok, 'cabecera sin servicio');
assert.equal(closed.cards.transport, 10);
const late = prepareBusRide(wallet(10), b1, third, b1.stops[3], hm(22, 59));
assert.ok(late.ok, 'a las 22:59 aún pasa el bus salido de cabecera antes de las 23:00');
assert.ok(hm(22, 59) + late.minutes > hm(23, 0), 'llega pasadas las 23:00');

// El metro, como estaba.
assert.equal(METRO_FARE, 2);
assert.equal(METRO_MINUTES, 15);
assert.ok(LINES.every((l) => l.fare === METRO_FARE && l.minutesPerStop === METRO_MINUTES));

console.log(`check-bus OK · ${BUS_LINES.length} línea(s), ${BUS_LINES.reduce((k, l) => k + l.stops.length, 0)} paradas, vuelta ${total} min`);
