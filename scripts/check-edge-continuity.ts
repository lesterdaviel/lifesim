// CITY-FIX-01 · nadie aparece ni desaparece a la vista en la calle: `node scripts/check-edge-continuity.ts`.
// Simula Ribera, Vallesco y Luna a su hora punta con el jugador paseando, y mira dónde se pinta cada paseante (posición más
// Agent.outside, como world/CrowdView) el primer y el último fotograma en que existe. Sólo vale nacer o borrarse:
//   · fuera del mapa (la calle sigue por el borde y la cámara no pasa de él), o
//   · en una puerta, la boca de metro o un portal (entra o sale de un sitio), o subido a un coche (systems/Rides).
// La gente que ya está al cargar la escena (populate) no cuenta: aparece con la escena, no delante del jugador.
import assert from 'node:assert/strict';
import { STREET_PROFILES } from '../src/data/streets.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { hashSeed, seededRng } from '../src/systems/MetroDaily.ts';
import { route } from '../src/systems/Navigation.ts';
import { OFF_MAP, StreetLife } from '../src/systems/StreetLife.ts';
import type { LocationDef, TilePoint } from '../src/types/game.ts';

/** Tiles donde se entra o se sale de algo: puntos de entrada y salida, spawns de vuelta de una puerta, portales. */
function accesses(loc: LocationDef): Set<string> {
  const out = new Set<string>();
  const add = (t: TilePoint): void => { for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) out.add(`${t.tx + dx},${t.ty + dy}`); };
  for (const p of Object.values(loc.points ?? {})) if (p.kind === 'entrance' || p.kind === 'exit') add(p);
  for (const s of Object.values(loc.spawns)) add(s);
  for (const p of loc.portals) add(p);
  return out;
}

for (const id of ['ribera', 'district', 'luna']) {
  const loc = getLocation(id);
  const profile = STREET_PROFILES.find((p) => p.location === id)!;
  const w = loc.ground[0].length;
  const h = loc.ground.length;
  const doors = accesses(loc);
  // El paseo del jugador: de un borde al opuesto y vuelta, como check-navigation.
  const edges = Object.entries(loc.points ?? {}).filter(([, p]) => p.kind === 'edge').map(([e]) => e);
  let walk: TilePoint[] = [];
  for (const a of edges) for (const b of edges) if (a < b) { const r = route(a, b); if (r && r.length > walk.length) walk = r; }
  walk = [...walk, ...[...walk].reverse()];
  const street = new StreetLife(loc, profile, seededRng(hashSeed('edge', id)));
  let clock = { day: 6, hour: 19, minute: 0 };
  street.populate(clock, walk[0]);
  const old = new Set(street.agents.map((a) => a.id));
  const drawn = (a: (typeof street.agents)[number]): TilePoint => ({ tx: a.x + (a.outside ? a.outside.dx * a.outside.k : 0), ty: a.y + (a.outside ? a.outside.dy * a.outside.k : 0) });
  const offMap = (t: TilePoint): boolean => t.tx <= -1 || t.ty <= -1 || t.tx >= w || t.ty >= h;
  const fine = (t: TilePoint, a: (typeof street.agents)[number]): boolean => offMap(t) || doors.has(`${Math.round(t.tx)},${Math.round(t.ty)}`) || !!a.riding;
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
      clock = { day: 6, hour: Math.floor(t / 60) % 24, minute: t % 60 };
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
  assert.ok(born > 5 && gone > 5, `${id}: casi nadie entra (${born}) o sale (${gone}) en la simulación`);
  assert.ok(edgeExits > 0, `${id}: nadie se va andando por un borde`);
  assert.deepEqual(bad, [], `${id}: ${bad.length} apariciones o desapariciones a la vista`);
  console.log(`${id}: ${born} llegan y ${gone} se van (${edgeExits} por la calle de fuera, ${OFF_MAP} tiles más allá del borde); ninguno a la vista`);
}
console.log('check-edge-continuity: OK');
