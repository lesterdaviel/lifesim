// OPEN-01B C1 (C4: plano 2D con avenidas): capa de colisión compuesta Vallesco + Velaria (systems/CityCompose.ts).
// A1 suelo por sector, A2 colisión global == local (con autoprueba), A3 BFS por la avenida entre los dos,
// A4 negativas, A5 fuera de sectores y costuras la regla de avenidas, A6 'city' no registrada.
// `node scripts/check-city-compose.ts`.
import assert from 'node:assert/strict';
import { CITY_AVENUE, CITY_OPEN, CITY_SEAMS } from '../src/data/cityLayout.ts';
import { composeCity } from '../src/systems/CityCompose.ts';
import { sectors, toGlobal } from '../src/systems/CityLayout.ts';
import { allLocations, getLocation, solidMask } from '../src/systems/LocationSystem.ts';
import type { LocationDef } from '../src/types/game.ts';

const IDS = ['district', 'velaria'] as const;
const list = sectors();
const sec = (id: string) => list.find((s) => s.id === id)!; // existe: sectors() lo valida
const city = composeCity(IDS);
const W = city.ground[0].length;
const H = city.ground.length;
const mask = solidMask(city);

// A1: suelo tile a tile.
for (const id of IDS) {
  const s = sec(id);
  getLocation(id).ground.forEach((row, y) =>
    assert.equal(city.ground[s.oy + y].slice(s.ox, s.ox + s.w), row, `A1: ${id} fila ${y} distinta`),
  );
}
console.log('A1 suelo igual tile a tile');

// A2: colisión global == local en todos los tiles de cada sector.
function maskDiffs(m: boolean[][]): number {
  let bad = 0;
  for (const id of IDS) {
    const s = sec(id);
    solidMask(getLocation(id)).forEach((row, y) => row.forEach((v, x) => (bad += Number(m[s.oy + y][s.ox + x] !== v))));
  }
  return bad;
}
assert.equal(maskDiffs(mask), 0, 'A2: colisión compuesta ≠ local');
const b0 = city.buildings![0];
const broken: LocationDef = { ...city, buildings: [{ ...b0, tx: b0.tx + 1 }, ...city.buildings!.slice(1)] };
assert.ok(maskDiffs(solidMask(broken)) > 0, 'A2 autoprueba: edificio mal desplazado no detectado');
console.log(`A2 colisión igual en ${IDS.map((id) => sec(id).w * sec(id).h).reduce((a, b) => a + b)} tiles (autoprueba OK)`);

// A3: BFS 4-conexo sobre tiles libres desde la salida oeste de la Calle Mayor (Velaria queda al oeste).
function bfs(m: boolean[][], from: { tx: number; ty: number }, W = m[0].length, H = m.length): Int32Array {
  const dist = new Int32Array(W * H).fill(-1);
  const q = [from.ty * W + from.tx];
  dist[q[0]] = 0;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    const x = c % W;
    const y = (c - x) / W;
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || m[ny][nx] || dist[ny * W + nx] >= 0) continue;
      dist[ny * W + nx] = dist[c] + 1;
      q.push(ny * W + nx);
    }
  }
  return dist;
}
const edge = getLocation('district').points?.EDGE_MAYOR_W;
assert.ok(edge, 'A3: falta EDGE_MAYOR_W en district');
const start = toGlobal('district', edge, list);
assert.equal(mask[start.ty][start.tx], false, 'A3: el origen es sólido');
const spawns = Object.entries(getLocation('velaria').spawns).map(([k, p]) => [k, toGlobal('velaria', p, list)] as const);
assert.ok(spawns.length > 0, 'A3: Velaria sin spawns');
const dist = bfs(mask, start);
const seen = dist.reduce((n, d) => n + Number(d >= 0), 0);
for (const [k, p] of spawns) assert.ok(dist[p.ty * W + p.tx] >= 0, `A3: spawn ${k} de Velaria inalcanzable`);
const lens = spawns.map(([k, p]) => `${k}=${dist[p.ty * W + p.tx]}`);
console.log(`A3 BFS desde (${start.tx},${start.ty}): ${seen} tiles recorridos; rutas ${lens.join(' ')}`);

// A4: negativas. Sin avenidas (avenue=0) no se llega; una costura que pisa Vallesco lanza.
const noAvenue = composeCity(IDS, CITY_SEAMS, list, getLocation, CITY_OPEN, 0);
const W0 = noAvenue.ground[0].length;
const closed = bfs(solidMask(noAvenue), start, W0, noAvenue.ground.length);
for (const [k, p] of spawns) assert.equal(closed[p.ty * W0 + p.tx], -1, `A4: sin avenidas se llega a ${k}`);
const d0 = sec('district');
assert.throws(() => composeCity(IDS, [['c', d0.ox + 6, d0.oy + 16, 8, 3]]), /pisa el sector 'district'/, 'A4: costura sobre Vallesco no lanza');
console.log('A4 negativas 2/2');

// A5: fuera de sectores y costuras, la regla de avenidas: a distancia (Chebyshev) 1 acera, 2..CITY_AVENUE calzada,
// más lejos 'V' sólido.
const inSeam = (x: number, y: number) => CITY_SEAMS.some(([, sx, sy, sw, sh]) => x >= sx && x < sx + sw && y >= sy && y < sy + sh);
const far = (x: number, y: number) =>
  Math.min(...IDS.map((id) => { const s = sec(id); return Math.max(s.ox - x, x - (s.ox + s.w - 1), s.oy - y, y - (s.oy + s.h - 1), 0); }));
const filler: Record<string, number> = { ',': 0, '.': 0, V: 0 };
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++) {
    const d = far(x, y);
    if (d === 0 || inSeam(x, y)) continue;
    const want = d === 1 ? ',' : d <= CITY_AVENUE ? '.' : 'V';
    assert.ok(city.ground[y][x] === want && mask[y][x] === (want === 'V'), `A5: (${x},${y}) a ${d} de un sector no es '${want}'`);
    filler[want]++;
  }
console.log(`A5 avenidas ${filler[',']} acera + ${filler['.']} calzada; relleno ${filler.V} tiles 'V' sólidos`);

// A6: la ciudad compuesta no está registrada.
assert.ok(!allLocations().some((l) => l.id === 'city'), "A6: 'city' registrada en LocationSystem");
console.log('A6 city no registrada');
console.log('check-city-compose OK');
