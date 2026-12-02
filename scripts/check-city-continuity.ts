// OPEN-01B C4: la ciudad continua (data/cityLayout.ts + systems/CityCompose.ts) con los 10 sectores y sus avenidas.
// A1 vecindades del plano ≤8 tiles (+ autoprueba), A2 tamaño, validate y regla de avenidas tile a tile, A3 BFS a pie
// desde la casa de Vallesco hasta los 10 sectores, A4 negativas (sin avenidas, avenida cortada, Luna cerrada, apertura
// inexistente), A5 ids únicos. `node scripts/check-city-continuity.ts`.
import assert from 'node:assert/strict';
import { CITY_AVENUE, CITY_OPEN, CITY_SEAMS, type CitySeam } from '../src/data/cityLayout.ts';
import { composeCity } from '../src/systems/CityCompose.ts';
import { sectors, toGlobal, type Sector } from '../src/systems/CityLayout.ts';
import { getLocation, solidMask, validate } from '../src/systems/LocationSystem.ts';
import type { LocationDef } from '../src/types/game.ts';

const list = sectors();
const IDS = list.map((s) => s.id);
const sec = (id: string) => list.find((s) => s.id === id)!; // existe: sectors() lo valida

// A1: vecinos del plano a ≤8 tiles (sus avenidas se juntan) y ningún par a <5.
const NEIGHBOURS: readonly (readonly [string, string])[] = [
  ['poligono-norte', 'luna'], ['poligono-norte', 'arena'], ['campo-alto', 'arena'], ['arena', 'luna'],
  ['arena', 'puerta-central'], ['cuatro-rios', 'puerta-central'], ['cuatro-rios', 'casco-antiguo'],
  ['casco-antiguo', 'puerta-central'], ['puerta-central', 'velaria'], ['puerta-central', 'ribera'],
  ['velaria', 'district'], ['luna', 'district'],
];
/** Hueco entre dos rectángulos: el mayor de los huecos por eje (negativo en el eje en que se solapan). */
const gap = (a: Sector, b: Sector): number =>
  Math.max(b.ox - (a.ox + a.w), a.ox - (b.ox + b.w), b.oy - (a.oy + a.h), a.oy - (b.oy + b.h));
const farNeighbours = (l: readonly Sector[]): string[] =>
  NEIGHBOURS.filter(([a, b]) => gap(l.find((s) => s.id === a)!, l.find((s) => s.id === b)!) > 8).map(([a, b]) => `${a}–${b}`);
assert.deepEqual(farNeighbours(list), [], 'A1: vecinos a más de 8 tiles');
for (let i = 0; i < list.length; i++)
  for (let j = i + 1; j < list.length; j++)
    assert.ok(gap(list[i], list[j]) >= 5, `A1: ${list[i].id}×${list[j].id} a menos de 5 tiles`);
const moved = list.map((s) => (s.id === 'ribera' ? { ...s, oy: s.oy + 20 } : s));
assert.deepEqual(farNeighbours(moved), ['puerta-central–ribera'], 'A1 autoprueba: sector movido 20 tiles no detectado');
console.log(`A1 ${NEIGHBOURS.length} vecindades ≤8: ${NEIGHBOURS.map(([a, b]) => `${a}–${b}=${gap(sec(a), sec(b))}`).join(' ')}; autoprueba OK`);

// A2: tamaño, validate y regla de avenidas fuera de los sectores.
const city = composeCity(IDS);
const W = city.ground[0].length;
const H = city.ground.length;
console.log(`A2 tamaño ${W}x${H}`);
validate(city);
const mask = solidMask(city);
const inSeam = (x: number, y: number) => CITY_SEAMS.some(([, sx, sy, sw, sh]) => x >= sx && x < sx + sw && y >= sy && y < sy + sh);
const cheb = (s: Sector, x: number, y: number) => Math.max(s.ox - x, x - (s.ox + s.w - 1), s.oy - y, y - (s.oy + s.h - 1), 0);
const tally: Record<string, number> = { ',': 0, '.': 0, V: 0 };
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = Math.min(...list.map((s) => cheb(s, x, y)));
    if (d === 0 || inSeam(x, y)) continue;
    const want = d === 1 ? ',' : d <= CITY_AVENUE ? '.' : 'V';
    assert.equal(city.ground[y][x], want, `A2: (${x},${y}) a ${d} de un sector es '${city.ground[y][x]}', no '${want}'`);
    assert.equal(mask[y][x], want === 'V', `A2: (${x},${y}) colisión ≠ suelo`);
    tally[want]++;
  }
console.log(`A2 validate(city) OK; avenidas tile a tile: ${tally[',']} acera, ${tally['.']} calzada, ${tally.V} 'V'`);

// A3: BFS 4-conexo sobre lo transitable desde la casa (spawn start de Vallesco).
function bfs(m: boolean[][], from: { tx: number; ty: number }): (x: number, y: number) => number {
  const w = m[0].length;
  const h = m.length;
  const dist = new Int32Array(w * h).fill(-1);
  const q = [from.ty * w + from.tx];
  dist[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    const x = c % w;
    const y = (c - x) / w;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= w || ny >= h || m[ny][nx] || dist[ny * w + nx] >= 0) continue;
      dist[ny * w + nx] = dist[c] + 1;
      q.push(ny * w + nx);
    }
  }
  return (x, y) => (x >= 0 && y >= 0 && x < w && y < h ? dist[y * w + x] : -1);
}
const startLocal = getLocation('district').spawns.start;
assert.ok(startLocal, 'A3: Vallesco sin spawn start');
const start = toGlobal('district', startLocal, list);
assert.equal(mask[start.ty][start.tx], false, 'A3: el origen es sólido');
/** Distancia mínima a pie hasta una spawn del sector (o un punto edge si no tiene), -1 si no se llega. */
function reach(c: LocationDef, d: (x: number, y: number) => number, id: string): number {
  const own = Object.entries(c.spawns).filter(([k]) => k.startsWith(`${id}:`)).map(([, p]) => p);
  const s = sec(id);
  const targets = own.length
    ? own
    : Object.values(getLocation(id).points ?? {}).filter((p) => p.kind === 'edge').map((p) => ({ tx: p.tx + s.ox, ty: p.ty + s.oy }));
  const ds = targets.map((p) => d(p.tx, p.ty)).filter((n) => n >= 0);
  return ds.length ? Math.min(...ds) : -1;
}
const reached = (c: LocationDef) => {
  const d = bfs(solidMask(c), start);
  return IDS.filter((id) => reach(c, d, id) >= 0);
};
const d0 = bfs(mask, start);
console.log('sector | alcanzado | distancia | transitables N/S/O/E');
for (const s of list) {
  const r = reach(city, d0, s.id);
  const free = (xs: number[], ys: number[]) => ys.reduce((n, y) => n + xs.reduce((m, x) => m + Number(!mask[y][x]), 0), 0);
  const xs = Array.from({ length: s.w }, (_, i) => s.ox + i);
  const ys = Array.from({ length: s.h }, (_, i) => s.oy + i);
  const edges = [free(xs, [s.oy]), free(xs, [s.oy + s.h - 1]), free([s.ox], ys), free([s.ox + s.w - 1], ys)];
  console.log(`${s.id} | ${r >= 0 ? 'sí' : 'NO'} | ${r} | ${edges.join('/')}`);
}
assert.deepEqual(IDS.filter((id) => reach(city, d0, id) < 0), [], 'A3: sectores inalcanzables a pie');
console.log(`A3 BFS desde (${start.tx},${start.ty}): ${IDS.length}/${IDS.length} sectores alcanzados`);

// A4: negativas (ids propios para no compartir la caché de colisiones de 'city').
const neg = (n: number, c: LocationDef): LocationDef => ({ ...c, id: `city-neg-${n}` });
assert.deepEqual(reached(neg(1, composeCity(IDS, CITY_SEAMS, list, getLocation, CITY_OPEN, 0))), ['district'], 'A4: sin avenidas se llega a otro sector');
const cut: CitySeam[] = [['V', 96, 134, 48, 8]];
assert.deepEqual(
  IDS.filter((id) => !reached(neg(2, composeCity(IDS, cut, list, getLocation, CITY_OPEN))).includes(id)),
  ['ribera'],
  'A4: cortar la avenida bajo Puerta Central no deja fuera sólo a Ribera',
);
assert.deepEqual(
  IDS.filter((id) => !reached(neg(3, composeCity(IDS, CITY_SEAMS, list, getLocation, {}))).includes(id)),
  ['luna'],
  'A4: con la medianera oeste de Luna se sigue llegando a Luna',
);
assert.throws(() => composeCity(IDS, CITY_SEAMS, list, getLocation, { luna: ['no-existe'] }), /edificio 'no-existe'/, 'A4: apertura inexistente no lanza');
console.log('A4 negativas 4/4 (sin avenidas sólo district; corte → cae ribera; sin apertura → cae luna; apertura inexistente lanza)');

// A5: ids únicos en la compuesta.
for (const [what, ids] of [
  ['puntos', Object.keys(city.points ?? {})],
  ['npcs', city.npcs.map((n) => n.id)],
  ['mesas', (city.tables ?? []).map((t) => t.id)],
  ['portales', city.portals.map((p) => p.id)],
  ['spawns', Object.keys(city.spawns)],
  ['semáforos', (city.signals ?? []).map((s) => s.id)],
  ['edificios', (city.buildings ?? []).map((b) => b.id)],
  ['anclas', (city.stallAnchors ?? []).map((s) => s.id)],
] as const) assert.equal(new Set(ids).size, ids.length, `A5: ${what} repetidos`);
console.log('A5 ids únicos en 8 colecciones');
console.log('check-city-continuity OK');
