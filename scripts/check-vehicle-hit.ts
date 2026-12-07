// VEH-HIT-01 · atropellos (systems/VehicleHit.ts y Traffic.ts): barrido sin efecto túnel, severidad, un accidente por
// contacto, invulnerabilidad, lesión del jugador y su guardado. `node scripts/check-vehicle-hit.ts`.
import assert from 'node:assert/strict';
import { SAVE_VERSION, TILE } from '../src/config/constants.ts';
import { BIKES } from '../src/data/bikes.ts';
import { VEHICLES } from '../src/data/vehicles.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { createInitialState, inspectRaw } from '../src/systems/SaveSystem.ts';
import { CYCLE_MS, signalAt } from '../src/systems/Signals.ts';
import { Traffic, type Vehicle } from '../src/systems/Traffic.ts';
import { HitLog, INVULNERABLE_MS, hitSweep, injure, injuryPace, severity, type Feet } from '../src/systems/VehicleHit.ts';
import type { LaneFlow } from '../src/types/game.ts';

const ROW = 5;
const TOP = ROW * TILE;
const inLane = (x: number): Feet => ({ x, y: TOP + 10, key: 'player' });
const car = VEHICLES.find((t) => t.id === 'compact') ?? VEHICLES[0];

// A1 · en el carril, sí; en la acera (la fila de al lado), no.
assert.deepEqual(hitSweep(100, 102, car.length, TOP, [inLane(100)]), [0], 'A1: contacto en el carril sin detectar');
assert.deepEqual(hitSweep(100, 102, car.length, TOP, [{ x: 100, y: TOP + TILE + 6 }]), [], 'A1: atropella en la acera de abajo');
assert.deepEqual(hitSweep(100, 102, car.length, TOP, [{ x: 100, y: TOP - 2 }]), [], 'A1: atropella en la acera de arriba');

// A2 · a 400 px/s con dt 100 ms avanza 40 px por paso: con un vehículo de 10 px, quien queda entre la posición de antes
// y la de después (fuera de las dos) también cuenta. Y en sentido contrario.
const xNow = 400 * 0.1;
assert.deepEqual(hitSweep(0, xNow, 10, TOP, [inLane(20)]), [0], 'A2: efecto túnel');
assert.deepEqual(hitSweep(xNow, 0, 10, TOP, [inLane(20)]), [0], 'A2: efecto túnel hacia el oeste');
assert.deepEqual(hitSweep(0, xNow, 10, TOP, [inLane(xNow + 6)]), [], 'A2: barre más allá del parachoques');

// A3 · severidad normalizada, con las fronteras dentro de «moderado».
assert.equal(severity(0.1, 1), 'leve');
assert.equal(severity(0.4, 1), 'moderado');
assert.equal(severity(0.8, 1), 'grave');
assert.equal(severity(0.25, 1), 'moderado', 'A3: frontera 0.25');
assert.equal(severity(0.65, 1), 'moderado', 'A3: frontera 0.65');

// A4 · un ID por accidente; sin 3 s y sin separarse no hay otro; con las dos cosas, sí.
const log = new HitLog();
const first = log.contact('player', 0);
assert.ok(first !== undefined, 'A4: el primer contacto no cuenta');
log.separate(new Set(['player']), 100);
assert.equal(log.contact('player', 1_000), undefined, 'A4: repite accidente antes de 3 s');
log.separate(new Set(['player']), 3_500);
assert.equal(log.contact('player', 3_500), undefined, 'A4: repite accidente sin separarse');
log.separate(new Set(), 3_600);
const again = log.contact('player', 3_700);
assert.ok(again !== undefined && again !== first, 'A4: tras 3 s y separación no hay accidente nuevo con otro ID');
const log2 = new HitLog();
log2.contact('a', 0);
log2.separate(new Set(), 100);
assert.equal(log2.contact('a', INVULNERABLE_MS - 1), undefined, 'A4: separado pero antes de 3 s');

// Una calle de prueba: un carril hacia el este, sin semáforos y sin coches que entren solos.
const flow: LaneFlow = { road: 'residential', perLane: 0, lanes: [{ row: ROW, dir: 1 }] };
const clock = { day: 3, minuteOfDay: 600 };
function street<T extends (typeof VEHICLES)[number] | (typeof BIKES)[number]>(type: T, speed: number, extra: Partial<Vehicle> = {}): { t: Traffic; v: Vehicle } {
  const t = new Traffic(flow, [type] as never, [], 2_000, seededRng(1));
  const v: Vehicle = { id: 1, type, color: 0, seed: 0, row: ROW, dir: 1, x: 200, speed, cruise: 46, braking: false, stuckMs: 0, ...extra };
  t.vehicles.push(v);
  return { t, v };
}

// A5 · parado, con recogida o en bici no atropella.
{
  const { t } = street(car, 0);
  t.update(16, clock, [inLane(200)]);
  assert.equal(t.accidents.length, 0, 'A5: un coche parado atropella');
}
{
  const { t } = street(car, 40, { stopAt: 220 });
  t.update(16, clock, [inLane(200 + car.length / 2)]);
  assert.equal(t.accidents.length, 0, 'A5: un coche con recogida atropella');
}
{
  const bike = BIKES[0];
  const { t } = street(bike, 40);
  t.hits = false;
  t.update(16, clock, [inLane(200 + bike.length / 2)]);
  assert.equal(t.accidents.length, 0, 'A5: una bici atropella');
}

// A4 + A7 · un coche en marcha: un accidente, frena a 0; con el peatón allí no hay otro ni avanza; al irse, reanuda.
{
  const { t, v } = street(car, 46);
  t.update(16, clock, [inLane(200 + car.length / 2 + 0.5)]);
  assert.equal(t.accidents.length, 1, 'A7: el contacto en marcha no da accidente');
  assert.equal(t.accidents[0].victim, 'player');
  assert.equal(t.accidents[0].severity, 'grave');
  assert.equal(v.speed, 0, 'A7: no se queda a 0 tras el impacto');
  assert.ok(v.braking, 'A7: sin luces de freno tras el impacto');
  const x = v.x;
  let more = 0;
  for (let ms = 0; ms < 5_000; ms += 16) {
    t.update(16, clock, [inLane(200 + car.length / 2 + 0.5)]);
    more += t.accidents.length;
  }
  assert.equal(more, 0, 'A4: daño por frame: otro accidente con el peatón aún delante');
  assert.equal(v.x, x, 'A7: arranca con el peatón delante');
  let ms = 0;
  while (v.speed < 1 && ms < 60_000) {
    t.update(16, clock, []);
    ms += 16;
  }
  assert.ok(v.speed >= 1 && ms < 60_000, `A7: no reanuda al despejar (${ms} ms)`);
  assert.equal(v.stuckMs, 0, 'A7: sigue contado como atascado');
}

// A6 · leve: −10 de energía (sin bajar de 0) y paso 0.9 durante 15 min de juego.
{
  const hurt = injure({ energy: 50 }, { id: 7, severity: 'leve' }, 1_000);
  assert.equal(hurt.energy, 40);
  assert.deepEqual(hurt.injury, { id: 7, severity: 'leve', untilMin: 1_015 });
  assert.equal(injure({ energy: 4 }, { id: 8, severity: 'leve' }, 0).energy, 0, 'A6: energía bajo 0');
  assert.equal(injuryPace(hurt.injury, 1_000), 0.9);
  assert.equal(injuryPace(hurt.injury, 1_014.9), 0.9);
  assert.equal(injuryPace(hurt.injury, 1_015), 1, 'A6: no caduca a los 15 min');
  assert.equal(injuryPace(undefined, 1_000), 1);

  // A8 (y A6 tras recargar) · el guardado devuelve la lesión; uno sin el campo carga sin ella.
  const base = createInitialState();
  const saved = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state: { ...base, injury: hurt.injury } }));
  assert.equal(saved.status, 'ok');
  assert.deepEqual(saved.status === 'ok' && saved.state.injury, hurt.injury, 'A8: la lesión no sobrevive al guardado');
  assert.equal(injuryPace(saved.status === 'ok' ? saved.state.injury : undefined, 1_010), 0.9, 'A6: la marcha no sobrevive a la recarga');
  const plain = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state: base }));
  assert.ok(plain.status === 'ok' && plain.state.injury === undefined && !('injury' in plain.state), 'A8: sin campo carga con lesión');
  const bad = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state: { ...base, injury: { id: 'x', severity: 'fatal' } } }));
  assert.ok(bad.status === 'ok' && bad.state.injury === undefined, 'A8: una lesión dañada no se descarta');
}

// A9 · 10 min de la avenida con gente en las aceras y cruzando en verde: ningún atropello.
{
  const loc = getLocation('district');
  const def = loc.traffic!;
  const signals = loc.signals ?? [];
  const widthPx = loc.ground[0].length * TILE;
  const t = new Traffic(def, VEHICLES, signals, widthPx, seededRng(42));
  const rows = def.lanes.map((l) => l.row);
  const curbs = [Math.min(...rows) - 1, Math.max(...rows) + 1];
  const DT = 16;
  t.populate({ day: 3, minuteOfDay: 480 });
  const walkers = signals.map((sig) => ({ sig, y: -1 }));
  let accidents = 0;
  let crossings = 0;
  const trace: string[] = [];
  for (let ms = 0; ms < 10 * 60_000; ms += DT) {
    const minuteOfDay = 480 + ms / 500;
    const feet: Feet[] = [];
    // Por las aceras, de punta a punta.
    for (let k = 0; k < 8; k++) for (const r of curbs) feet.push({ x: ((ms / 25 + k * 300) % widthPx), y: r * TILE + 12, key: `acera${k}:${r}` });
    // Por cada paso: sale del bordillo al ponerse en verde y cruza a 40 px/s.
    walkers.forEach((w, i) => {
      const light = signalAt(w.sig, minuteOfDay).walk;
      const from = (w.sig.ty - 1) * TILE + 12;
      const to = (w.sig.ty + w.sig.h) * TILE + 12;
      // Y espera a que el paso quede libre: con 1 s de rojo total, un autobús que entró en ámbar aún puede estar
      // despejándolo al ponerse el verde peatonal (defecto abierto TRAFFIC-CLEAR-01, docs/AGENT-HARNESS.md).
      const cx = (w.sig.tx + w.sig.w / 2) * TILE;
      const clear = !t.vehicles.some((c) => c.row >= w.sig.ty && c.row < w.sig.ty + w.sig.h && Math.abs(c.x - cx) < c.type.length / 2 + (w.sig.w * TILE) / 2);
      if (w.y < 0 && light === 'walk' && clear) {
        w.y = from;
        crossings++;
      }
      if (w.y >= 0) {
        w.y += (40 * DT) / 1000;
        if (w.y > to) w.y = -1;
        else feet.push({ x: (w.sig.tx + w.sig.w / 2) * TILE, y: w.y, key: `paso${i}` });
      }
    });
    const before = new Map(t.vehicles.map((c) => [c.id, `${c.x.toFixed(1)}/${c.speed.toFixed(1)}`]));
    t.update(DT, { day: 3, minuteOfDay }, feet);
    accidents += t.accidents.length;
    for (const a of t.accidents) {
      const v = t.vehicles.find((c) => c.id === a.vehicle);
      const f = feet.find((p) => p.key === a.victim);
      const sig = signals.reduce((b, s) => (Math.abs((s.tx + s.w / 2) * TILE - (f?.x ?? 0)) < Math.abs((b.tx + b.w / 2) * TILE - (f?.x ?? 0)) ? s : b));
      trace.push(`ms=${ms} signal=${JSON.stringify(signalAt(sig, minuteOfDay))} victim=${a.victim}@${f?.x},${f?.y?.toFixed(1)} car x=${v?.x.toFixed(1)} speed=${v?.speed.toFixed(1)} row=${v?.row} dir=${v?.dir} crashed=${v?.crashed} before(x/speed)=${before.get(a.vehicle)} len=${v?.type.length} sig=${sig.tx},${sig.ty},${sig.w}x${sig.h}`);
    }
  }
  assert.ok(crossings > 10, `A9: casi nadie cruza (${crossings})`);
  assert.equal(accidents, 0, `A9: ${accidents} atropellos con todo el mundo en su sitio\n${trace.join('\n')}`);
}

// A10 · TRAFFIC-STAB-01 (H-012): el mismo tramo, pero el peatón sale en cuanto se pone 'walk', sin mirar. Un vehículo
// que entró en ámbar ha de haber despejado el paso antes: ningún atropello, ningún cuerpo en el paso con 'walk', nadie
// parado más de un ciclo y el tráfico sigue saliendo por los bordes. A varias horas del día.
for (const start of [180, 480, 780, 1380]) {
  const loc = getLocation('district');
  const def = loc.traffic!;
  const signals = loc.signals ?? [];
  const widthPx = loc.ground[0].length * TILE;
  const t = new Traffic(def, VEHICLES, signals, widthPx, seededRng(42));
  const DT = 16;
  t.populate({ day: 3, minuteOfDay: start });
  const walkers = signals.map((sig) => ({ sig, y: -1 }));
  let accidents = 0;
  let crossings = 0;
  let exits = 0;
  const inside: string[] = [];
  const stuck: string[] = [];
  const trace: string[] = [];
  for (let ms = 0; ms < 10 * 60_000; ms += DT) {
    const minuteOfDay = start + ms / 500;
    const feet: Feet[] = [];
    // Desde el primer instante (H-015): populate() no deja a nadie encima de un paso.
    walkers.forEach((w, i) => {
      if (w.y < 0 && signalAt(w.sig, minuteOfDay).walk === 'walk') {
        w.y = (w.sig.ty - 1) * TILE + 12;
        crossings++;
      }
      if (w.y >= 0) {
        w.y += (40 * DT) / 1000;
        if (w.y > (w.sig.ty + w.sig.h) * TILE + 12) w.y = -1;
        else feet.push({ x: (w.sig.tx + w.sig.w / 2) * TILE, y: w.y, key: `paso${i}` });
      }
    });
    const ids = new Set(t.vehicles.map((c) => c.id));
    t.update(DT, { day: 3, minuteOfDay }, feet);
    for (const c of t.vehicles) ids.delete(c.id);
    exits += ids.size;
    accidents += t.accidents.length;
    for (const a of t.accidents) trace.push(`ms=${ms} victim=${a.victim} vehicle=${a.vehicle}`);
    for (const sig of signals) {
      if (signalAt(sig, minuteOfDay).walk !== 'walk') continue;
      const x0 = sig.tx * TILE;
      const x1 = (sig.tx + sig.w) * TILE;
      for (const c of t.vehicles) {
        if (c.row < sig.ty || c.row >= sig.ty + sig.h) continue;
        if (c.x + c.type.length / 2 > x0 && c.x - c.type.length / 2 < x1 && inside.length < 20) inside.push(`ms=${ms} ${c.type.id} x=${c.x.toFixed(1)} speed=${c.speed.toFixed(1)} paso=${x0}-${x1}`);
      }
    }
    for (const c of t.vehicles) if (c.stuckMs > CYCLE_MS && stuck.length < 5) stuck.push(`ms=${ms} ${c.type.id} parado ${c.stuckMs} ms en x=${c.x.toFixed(1)}`);
  }
  assert.ok(crossings > 10, `A10 (${start}): casi nadie cruza (${crossings})`);
  assert.equal(accidents, 0, `A10 (${start}): ${accidents} atropellos al peatón que no mira\n${trace.join('\n')}\n${inside.join('\n')}`);
  assert.deepEqual(inside, [], `A2 (${start}): cuerpo en el paso con 'walk'`);
  assert.deepEqual(stuck, [], `A3 (${start}): atasco de más de un ciclo`);
  assert.ok(exits > 0, `A3 (${start}): no sale nadie por los bordes`);
}

console.log('check-vehicle-hit: OK (A1–A10)');
