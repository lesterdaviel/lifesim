// CITY-FIX-01 · nadie aparece ni desaparece a la vista en la calle: `node scripts/check-edge-continuity.ts`.
// Simula cada barrio con bordes (STREET_PROFILES) un sábado a las 19:00 y un laborable a las 08:00 con el jugador paseando, y
// mira dónde se pinta cada paseante (posición más Agent.outside, como world/CrowdView) el primer y el último fotograma en que
// existe. Sólo vale nacer o borrarse:
//   · fuera del mapa (la calle sigue por el borde y la cámara no pasa de él), o
//   · en una puerta, la boca de metro o un portal (entra o sale de un sitio), o subido a un coche (systems/Rides).
// La gente que ya está al cargar la escena (populate) no cuenta: aparece con la escena, no delante del jugador.
// NPC-LIFE-01: además, quien se queda sin camino a mitad de la acera y a la vista (vanish con path vacío) no se borra ahí.
import assert from 'node:assert/strict';
import { STREET_PROFILES } from '../src/data/streets.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { hashSeed, seededRng, weekday } from '../src/systems/MetroDaily.ts';
import { route } from '../src/systems/Navigation.ts';
import { offCamera } from '../src/systems/Recovery.ts';
import { OFF_MAP, StreetLife } from '../src/systems/StreetLife.ts';
import type { LocationDef, TilePoint } from '../src/types/game.ts';

/** Tiles donde se entra o se sale de algo: puntos de entrada y salida, spawns de vuelta de una puerta, portales. */
function accesses(loc: LocationDef): Set<string> {
  const out = new Set<string>();
  const add = (t: TilePoint): void => { for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) out.add(`${t.tx + dx},${t.ty + dy}`); };
  for (const p of Object.values(loc.points ?? {})) if (p.kind === 'entrance' || p.kind === 'exit' || p.access) add(p);
  for (const s of Object.values(loc.spawns)) add(s);
  for (const p of loc.portals) add(p);
  return out;
}

type Street = StreetLife;
type StreetAgent = Street['agents'][number];
const drawn = (a: StreetAgent): TilePoint => ({ tx: a.x + (a.outside ? a.outside.dx * a.outside.k : 0), ty: a.y + (a.outside ? a.outside.dy * a.outside.k : 0) });
const isOffMap = (loc: LocationDef, t: TilePoint): boolean => t.tx <= -1 || t.ty <= -1 || t.tx >= loc.ground[0].length || t.ty >= loc.ground.length;

/** El paseo del jugador: de un borde al opuesto y vuelta, como check-navigation. */
function walkOf(loc: LocationDef): TilePoint[] {
  const edges = Object.entries(loc.points ?? {}).filter(([, p]) => p.kind === 'edge').map(([e]) => e);
  let walk: TilePoint[] = [];
  for (const a of edges) for (const b of edges) if (a < b) { const r = route(a, b); if (r && r.length > walk.length) walk = r; }
  return [...walk, ...[...walk].reverse()];
}

function run(id: string, day: number, hour: number): void {
  const loc = getLocation(id);
  const profile = STREET_PROFILES.find((p) => p.location === id)!;
  const doors = accesses(loc);
  const walk = walkOf(loc);
  const tag = `${id} ${weekday(day)} ${hour}:00`;
  const street = new StreetLife(loc, profile, seededRng(day === 6 && hour === 19 ? hashSeed('edge', id) : hashSeed('edge', id, day, hour)));
  let clock = { day, hour, minute: 0 };
  street.populate(clock, walk[0]);
  const old = new Set(street.agents.map((a) => a.id));
  const offMap = (t: TilePoint): boolean => isOffMap(loc, t);
  const fine = (t: TilePoint, a: StreetAgent): boolean => offMap(t) || doors.has(`${Math.round(t.tx)},${Math.round(t.ty)}`) || !!a.riding;
  const last = new Map<number, { t: TilePoint; ok: boolean }>();
  const bad: string[] = [];
  let born = 0;
  let gone = 0;
  let edgeExits = 0;
  let wi = 0;
  // 90 minutos de juego: en Vallesco (110 de ancho) se tarda en llegar andando a un borde.
  for (let ms = 0; ms < 90 * 500; ms += 100) {
    wi = Math.min(walk.length - 1, wi + (ms % 250 === 0 ? 1 : 0));
    if (wi === walk.length - 1) wi = 0;
    street.update(100, clock, walk[wi]);
    if (ms % 500 === 400) {
      const t = clock.hour * 60 + clock.minute + 1;
      clock = { day, hour: Math.floor(t / 60) % 24, minute: t % 60 };
    }
    const now = new Set(street.agents.map((a) => a.id));
    for (const a of street.agents) {
      if (!last.has(a.id) && !old.has(a.id)) {
        born++;
        const t = drawn(a);
        if (!fine(t, a)) bad.push(`nace a la vista: ${a.role} en ${t.tx.toFixed(1)},${t.ty.toFixed(1)}`);
      }
      last.set(a.id, { t: drawn(a), ok: fine(drawn(a), a) });
    }
    for (const [aid, l] of last) {
      if (now.has(aid)) continue;
      gone++;
      if (offMap(l.t)) edgeExits++;
      if (!l.ok) bad.push(`se borra a la vista en ${l.t.tx.toFixed(1)},${l.t.ty.toFixed(1)}`);
      last.delete(aid);
    }
  }
  // Luna vive de noche (data/streets.ts: «De día, casi nadie»; sin bandas antes de las 17): un laborable a las 8:00 sólo
  // pasan los vecinos camino del metro y en 90 min entran y salen 3. Ahí basta con que alguien entre y salga; el resto de casos sigue exigiendo más de 5.
  const least = id === 'luna' && day !== 6 && hour === 8 ? 2 : 5;
  assert.ok(born > least && gone > least, `${tag}: casi nadie entra (${born}) o sale (${gone}) en la simulación`);
  assert.ok(edgeExits > 0, `${tag}: nadie se va andando por un borde`);
  assert.deepEqual(bad, [], `${tag}: ${bad.length} apariciones o desapariciones a la vista`);
  console.log(`${tag}: ${born} llegan y ${gone} se van (${edgeExits} por la calle de fuera, ${OFF_MAP} tiles más allá del borde); ninguno a la vista`);
}

// A1 · todos los barrios con bordes, en sábado por la tarde y en un laborable por la mañana.
const failures: string[] = [];
for (const { location } of STREET_PROFILES) {
  const loc = getLocation(location);
  if (!Object.values(loc.points ?? {}).some((p) => p.kind === 'edge')) {
    console.log(`${location}: sin bordes (points kind 'edge'), se salta`);
    continue;
  }
  for (const [day, hour] of [[6, 19], [3, 8]]) {
    try {
      run(location, day, hour);
    } catch (e) {
      // Se recorren todos antes de fallar: así se ve de una vez qué barrios y horas tienen el problema.
      failures.push((e as Error).message.split('\n')[0] + ((e as { actual?: unknown }).actual ? ` ${JSON.stringify((e as { actual?: unknown }).actual)}` : ''));
    }
  }
}

// A2 · un paseante a la vista que se queda sin camino (vanish con path vacío, el caso de ruta imposible) a mitad de la
// acera no se borra ahí: sigue en la calle y sólo se va por un borde, por una puerta o fuera de cámara.
{
  const loc = getLocation('district');
  const doors = accesses(loc);
  const edgeTiles = new Set(Object.values(loc.points ?? {}).filter((p) => p.kind === 'edge').map((p) => `${p.tx},${p.ty}`));
  const street = new StreetLife(loc, STREET_PROFILES.find((p) => p.location === 'district')!, seededRng(hashSeed('stranded')));
  let clock = { day: 6, hour: 19, minute: 0 };
  const walk = walkOf(loc);
  street.populate(clock, walk[0]);
  const at = (a: StreetAgent): string => `${Math.round(a.x)},${Math.round(a.y)}`;
  let a: StreetAgent | undefined;
  for (let ms = 0; !a && ms < 30 * 500; ms += 100) {
    street.update(100, clock, walk[0]);
    a = street.agents.find((x) => x.kind === 'visitor' && !x.vanish && !x.staying && !x.leader && !x.talking && !x.riding && !x.outside
      && x.path.length > 2 && x.delay <= 0 && !doors.has(at(x)) && !edgeTiles.has(at(x)));
  }
  assert.ok(a, 'stranded: nadie andando por la acera');
  // Negativo: alguien quieto sin camino y sin irse (parado en su sitio) no se toca.
  const still = street.agents.find((x) => x !== a && !x.vanish && x.path.length === 0 && !x.talking);
  const eye = { tx: Math.round(a.x), ty: Math.round(a.y) };
  a.vanish = true;
  a.path = [];
  a.delay = 0;
  a.timer = 0;
  street.update(100, clock, eye);
  assert.ok(street.agents.includes(a), `stranded: #${a.id} sin camino se borra a la vista en ${eye.tx},${eye.ty}`);
  if (still) assert.ok(street.agents.includes(still) || still.vanish, `stranded: #${still.id} quieto y sin irse desaparece`);
  let lastAt: TilePoint = drawn(a);
  for (let ms = 0; street.agents.includes(a) && ms < 120 * 500; ms += 100) {
    lastAt = drawn(a);
    street.update(100, clock, eye);
    if (ms % 500 === 400) {
      const t = clock.hour * 60 + clock.minute + 1;
      clock = { day: 6, hour: Math.floor(t / 60) % 24, minute: t % 60 };
    }
  }
  assert.ok(!street.agents.includes(a), `stranded: #${a.id} se queda varado para siempre en ${lastAt.tx.toFixed(1)},${lastAt.ty.toFixed(1)}`);
  const ok = isOffMap(loc, lastAt) || doors.has(`${Math.round(lastAt.tx)},${Math.round(lastAt.ty)}`) || offCamera(lastAt, eye);
  assert.ok(ok, `stranded: #${a.id} se borra a la vista en ${lastAt.tx.toFixed(1)},${lastAt.ty.toFixed(1)} (jugador en ${eye.tx},${eye.ty})`);
  console.log(`stranded: #${a.id} sin camino a la vista no se borra; sale en ${lastAt.tx.toFixed(1)},${lastAt.ty.toFixed(1)}`);
}
assert.deepEqual(failures, [], `A1: ${failures.length} barrios u horas con gente que nace o se borra a la vista`);
console.log('check-edge-continuity: OK');
