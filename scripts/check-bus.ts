// AGENT-V2-07 · autobús urbano (data/busLines.ts, systems/Bus.ts): `node scripts/check-bus.ts`.
// B1 paradas en el mundo (una por barrio), B2 línea circular, B3 más lento que el metro, B4 horario, B5 cobro y metro intacto.
import assert from 'node:assert/strict';
import { BUS_LINES } from '../src/data/busLines.ts';
import { busAtStop, busPhase, busPosition, busRow, busServiceOpen, busSpotIn, busSpawnId, destinationsFrom, firstBus, nextDeparture, prepareBusRide, rideMinutes, tripMinutes } from '../src/systems/Bus.ts';
import { getLocation, isWalkable, ROADWAY, solidMask, validate } from '../src/systems/LocationSystem.ts';
import { tilePath } from '../src/systems/Navigation.ts';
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

// B5 (BUS-FIX-01): sólo se sube con el bus parado en la parada; cobro exacto una vez con la tarjeta; sin tarjeta o sin
// saldo no cobra; antes de que llegue o después de irse, no sube (se espera al siguiente); mismo sitio rechazado.
const wallet = (card?: number): Wallet => ({ money: 50, inventory: {}, cards: card === undefined ? {} : { transport: card } });
const from = stop('b1-avenida-sur');
const to = stop('b1-ribera-oeste');
const here = nextDeparture(b1, from, hm(9, 0))!;
const aboard = here + 0.5;
const w = wallet(10);
const ok = prepareBusRide(w, b1, from, to, aboard);
assert.ok(ok.ok, 'con el bus parado se sube');
assert.equal(ok.wallet.cards.transport, 8.5, '€1,50 exactos');
assert.equal(ok.wallet.money, 50, 'la tarjeta, no el efectivo');
assert.equal(w.cards.transport, 10, 'preparar no toca la cartera');
assert.equal(ok.minutes, Math.round(here + rideMinutes(b1, from, to)! - aboard), 'el viaje acaba cuando ese bus llega al destino');
assert.equal(busAtStop(b1, to, aboard + ok.minutes) !== null, true, 'al llegar, el bus está parado en el destino');
const early = wallet(10);
const before = prepareBusRide(early, b1, from, to, here - 1);
assert.ok(!before.ok && /no está en la parada/.test(before.message), 'antes de que llegue no se sube');
assert.equal(early.cards.transport, 10, 'esperando no se cobra');
const missed = prepareBusRide(wallet(10), b1, from, to, here + b1.dwellMin + 0.1);
assert.ok(!missed.ok, 'el bus se ha ido: no se sube');
assert.ok(prepareBusRide(wallet(10), b1, from, to, here + b1.headwayMin + 0.5).ok, 'el siguiente, a su hora');
const poor = wallet(1);
assert.ok(!prepareBusRide(poor, b1, from, to, aboard).ok, 'sin saldo');
assert.equal(poor.cards.transport, 1);
assert.ok(!prepareBusRide(wallet(), b1, from, to, aboard).ok, 'sin tarjeta');
const back = nextDeparture(b1, to, hm(9, 0))! + 0.5;
assert.ok(prepareBusRide(wallet(10), b1, to, from, back).ok, 'circular: la vuelta también vale');
assert.ok(!prepareBusRide(wallet(10), b1, from, from, aboard).ok, 'mismo sitio');
const closed = wallet(10);
assert.ok(!prepareBusRide(closed, b1, head, b1.stops[1], hm(23, 30)).ok, 'cabecera sin servicio');
assert.equal(closed.cards.transport, 10);
const lateAt = hm(22, 45) + b1.minutes[0] + b1.minutes[1] + 0.5;
const late = prepareBusRide(wallet(10), b1, third, b1.stops[3], lateAt);
assert.ok(late.ok, 'el salido de cabecera a las 22:45 aún recoge en la tercera pasadas las 23:00');

// B6 (BUS-FIX-01): el bus va solo, por horario. En cada parada, a lo largo del día, se acerca, para `dwellMin` y se va,
// una vez por salida de cabecera; parado, `busAtStop` lo dice; la parada de llegada del destino, con el bus a la hora.
for (const s of b1.stops) {
  let stops = 0;
  let prev: string | null = null;
  for (let m = 0; m < 1440; m += 0.25) {
    const ph = busPhase(b1, s, m)?.phase ?? null;
    if (ph === 'dwell' && prev !== 'dwell') stops++;
    if (ph === 'dwell') assert.notEqual(busAtStop(b1, s, m), null, `${s.id} ${m}: parado y busAtStop no lo ve`);
    else assert.equal(busAtStop(b1, s, m), null, `${s.id} ${m}: no está parado y busAtStop lo ve`);
    if (prev === 'approach') assert.ok(ph === 'approach' || ph === 'dwell', `${s.id} ${m}: de acercarse pasa a ${ph}`);
    if (prev === 'dwell') assert.ok(ph === 'dwell' || ph === 'leave', `${s.id} ${m}: de parado pasa a ${ph}`);
    prev = ph;
  }
  const runs = (b1.hours[1] - b1.hours[0]) * 60 / b1.headwayMin;
  assert.ok(stops >= runs - 1 && stops <= runs + 1, `${s.id}: ${stops} paradas al día (${runs} salidas)`);
}
assert.ok(b1.dwellMin < Math.min(...b1.minutes), 'el bus para menos que el tramo más corto');

// B7 (BUS-FIX-01): cada parada da a una calle: el bus tiene calzada de punta a punta a 3 filas como mucho, sin nada
// sólido en su fila cerca de la parada; quien baja lo hace en la acera (ni calzada ni carril bici) y llega a pie al resto.
const SIDEWALK = new Set([',', 'P', 'T', 'c', '~']);
for (const s of b1.stops) {
  const loc = getLocation(s.location);
  const pt = loc.points![s.point];
  const row = busRow(loc.ground, pt);
  assert.notEqual(row, null, `${s.id}: la parada no da a ninguna calzada`);
  assert.ok(Math.abs(row! - pt.ty) <= 3, `${s.id}: el bus para lejos de la parada`);
  const mask = solidMask(loc);
  for (let x = Math.max(0, pt.tx - 3); x <= Math.min(loc.ground[0].length - 1, pt.tx + 3); x++) assert.ok(!mask[row!][x], `${s.id}: algo sólido en la calzada del bus en ${x},${row}`);
  assert.ok(SIDEWALK.has(loc.ground[pt.ty][pt.tx]), `${s.id}: la parada no está en la acera (${loc.ground[pt.ty][pt.tx]})`);
  const sp = loc.spawns[busSpawnId(s)];
  assert.ok(SIDEWALK.has(loc.ground[sp.ty][sp.tx]), `${s.id}: se baja en ${loc.ground[sp.ty][sp.tx]} (${sp.tx},${sp.ty}), no en la acera`);
  const far = Object.entries(loc.points!).find(([id, p]) => id !== s.point && p.kind !== 'edge' && Math.abs(p.tx - sp.tx) + Math.abs(p.ty - sp.ty) > 10);
  assert.ok(far && tilePath(loc, sp, far[1]), `${s.id}: desde donde se baja no se llega a pie al resto del barrio`);
}

// B8 (BUS-02): un solo bus a la vista por barrio, sin saltos. Ribera y Vallesco tienen dos paradas seguidas: antes se
// pintaban dos buses a la vez (357 y 289 min al día) y uno atravesaba al otro, parado. Cada minuto, como mucho una
// parada del barrio lo pinta; si se ve en dos instantes seguidos de la misma calzada, se ha movido poco (no salta); en
// la parada, a la hora de llegada, está parado delante.
for (const locId of new Set(b1.stops.map((s) => s.location))) {
  const loc = getLocation(locId);
  const spot = (s: (typeof b1.stops)[number]) => busSpotIn(loc, s);
  const here = b1.stops.filter((s) => s.location === locId);
  let prev: { row: number; x: number } | null = null;
  for (let m = 0; m < 1440 * 2; m += 0.05) {
    const seen = here.map((s) => ({ s, x: busPosition(b1, s, m % 1440, spot) })).filter((v) => v.x !== null);
    assert.ok(seen.length <= 1, `${locId} ${m.toFixed(2)}: ${seen.length} buses a la vez (${seen.map((v) => v.s.id).join(', ')})`);
    const now = seen[0] ? { row: spot(seen[0].s)!.row, x: seen[0].x! } : null;
    if (prev && now && prev.row === now.row) assert.ok(Math.abs(now.x - prev.x) < 3, `${locId} ${m.toFixed(2)}: el bus salta de ${prev.x.toFixed(1)} a ${now.x.toFixed(1)}`);
    prev = now;
  }
  for (const s of here) {
    const at = nextDeparture(b1, s, hm(9, 0))!;
    assert.equal(busPosition(b1, s, at + 0.5, spot), spot(s)!.x, `${s.id}: parado delante de la parada`);
  }
}

// El metro, como estaba.
assert.equal(METRO_FARE, 2);
assert.equal(METRO_MINUTES, 15);
assert.ok(LINES.every((l) => l.fare === METRO_FARE && l.minutesPerStop === METRO_MINUTES));

console.log(`check-bus OK · ${BUS_LINES.length} línea(s), ${BUS_LINES.reduce((k, l) => k + l.stops.length, 0)} paradas, vuelta ${total} min`);
