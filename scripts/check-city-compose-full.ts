// OPEN-01B C2: ciudad compuesta completa (systems/CityCompose.ts): contenido, grafo, zonas y campos únicos.
// A1 validate sobre la compuesta, A2 fidelidad del desplazamiento y recuentos (+ autoprueba), A3 ids únicos,
// A4 zonas y campos únicos (+ negativas), A5 'city' no registrada. `node scripts/check-city-compose-full.ts`.
import assert from 'node:assert/strict';
import { TILE } from '../src/config/constants.ts';
import { CITY_SEAMS } from '../src/data/cityLayout.ts';
import { composeCity } from '../src/systems/CityCompose.ts';
import { sectors } from '../src/systems/CityLayout.ts';
import { allLocations, getLocation, validate } from '../src/systems/LocationSystem.ts';
import type { LocationDef } from '../src/types/game.ts';

const IDS = ['district', 'ribera'] as const;
const list = sectors();
const sec = (id: string) => list.find((s) => s.id === id)!; // existe: sectors() lo valida
const city = composeCity(IDS);

// A1: la compuesta pasa la misma validación que cualquier sitio.
validate(city);
console.log(`A1 validate(city) OK: ${city.ground[0].length}x${city.ground.length}`);

// A2: cada elemento es el local más el desplazamiento del sector; recuentos iguales.
type XY = { tx: number; ty: number };
function diffs(c: LocationDef): string[] {
  const bad: string[] = [];
  const same = (what: string, g: XY | undefined, l: XY, ox: number, oy: number) => {
    if (!g || g.tx !== l.tx + ox || g.ty !== l.ty + oy) bad.push(what);
  };
  const cursor: Record<string, number> = {};
  const arr = (k: 'inspects' | 'terminals' | 'spots' | 'signals' | 'areas' | 'stallAnchors' | 'racks' | 'props' | 'npcs', id: string, ox: number, oy: number) => {
    const local = getLocation(id)[k] ?? [];
    const start = cursor[k] ?? 0;
    local.forEach((l, i) => same(`${k}[${start + i}] de ${id}`, (c[k] ?? [])[start + i], l, ox, oy));
    cursor[k] = start + local.length;
  };
  for (const id of IDS) {
    const { ox, oy } = sec(id);
    const loc = getLocation(id);
    for (const [k, p] of Object.entries(loc.points ?? {})) same(`punto ${k}`, c.points?.[k], p, ox, oy);
    for (const [k, p] of Object.entries(loc.spawns)) same(`spawn ${id}:${k}`, c.spawns[`${id}:${k}`], p, ox, oy);
    for (const p of loc.portals) {
      const g = c.portals.find((q) => q.id === `${id}:${p.id}`);
      same(`portal ${id}:${p.id}`, g, p, ox, oy);
      if (g && (g.to.location !== p.to.location || g.to.spawn !== p.to.spawn)) bad.push(`destino de ${g.id}`);
    }
    for (const t of loc.tables ?? []) same(`mesa ${t.id}`, c.tables?.find((q) => q.id === t.id)?.service, t.service, ox, oy);
    for (const k of ['inspects', 'terminals', 'spots', 'signals', 'areas', 'stallAnchors', 'racks', 'props', 'npcs'] as const) arr(k, id, ox, oy);
  }
  const sum = (f: (l: LocationDef) => number) => IDS.reduce((n, id) => n + f(getLocation(id)), 0);
  const counts: [string, number, number][] = [
    ['points', Object.keys(c.points ?? {}).length, sum((l) => Object.keys(l.points ?? {}).length)],
    ['spawns', Object.keys(c.spawns).length, sum((l) => Object.keys(l.spawns).length)],
    ['portals', c.portals.length, sum((l) => l.portals.length)],
    ['npcs', c.npcs.length, sum((l) => l.npcs.length)],
    ['links', c.links?.length ?? 0, sum((l) => l.links?.length ?? 0)],
    ['tables', c.tables?.length ?? 0, sum((l) => l.tables?.length ?? 0)],
    ['garlands', c.garlands?.length ?? 0, sum((l) => l.garlands?.length ?? 0)],
    ['foreground', c.foreground?.length ?? 0, sum((l) => l.foreground?.length ?? 0)],
  ];
  for (const [k, got, want] of counts) if (got !== want) bad.push(`recuento ${k} ${got}≠${want}`);
  return bad;
}
const bad = diffs(city);
assert.deepEqual(bad, [], `A2: ${bad.slice(0, 5).join('; ')}`);
// Guirnaldas y primer plano, en px.
for (const id of IDS) {
  const { ox, oy } = sec(id);
  const g0 = getLocation(id).garlands?.[0];
  if (g0) assert.ok(city.garlands?.some((g) => g.x0 === g0.x0 + ox * TILE && g.y1 === g0.y1 + oy * TILE), `A2: guirnalda de ${id} mal desplazada`);
  const f0 = getLocation(id).foreground?.[0];
  if (f0) assert.ok(city.foreground?.some((f) => f.x === f0.x + ox * TILE && f.y === f0.y + oy * TILE), `A2: primer plano de ${id} mal desplazado`);
}
const k0 = Object.keys(city.points ?? {})[0];
const corrupt: LocationDef = { ...city, points: { ...city.points, [k0]: { ...city.points![k0], tx: city.points![k0].tx + 1 } } };
assert.ok(diffs(corrupt).some((d) => d === `punto ${k0}`), 'A2 autoprueba: punto corrompido no detectado');
const tally = IDS.map((id) => {
  const l = getLocation(id);
  return `${id}: ${Object.keys(l.points ?? {}).length} puntos, ${l.npcs.length} NPC, ${l.portals.length} portales, ${Object.keys(l.spawns).length} spawns`;
});
console.log(`A2 desplazamiento fiel (${tally.join(' | ')}); autoprueba OK`);

// A3: ids únicos; sector repetido y duplicado inyectado lanzan.
for (const [what, ids] of [
  ['puntos', Object.keys(city.points ?? {})],
  ['npcs', city.npcs.map((n) => n.id)],
  ['portales', city.portals.map((p) => p.id)],
  ['spawns', Object.keys(city.spawns)],
  ['edificios', (city.buildings ?? []).map((b) => b.id)],
  ['mesas', (city.tables ?? []).map((t) => t.id)],
  ['semáforos', (city.signals ?? []).map((s) => s.id)],
  ['anclas', (city.stallAnchors ?? []).map((s) => s.id)],
] as const) assert.equal(new Set(ids).size, ids.length, `A3: ${what} repetidos`);
assert.throws(() => composeCity(['ribera', 'ribera']), /sector 'ribera' repetido/, 'A3: sector repetido no lanza');
const dPoint = Object.entries(getLocation('district').points ?? {})[0];
const dupGet = (id: string): LocationDef => {
  const l = getLocation(id);
  return id === 'ribera' ? { ...l, points: { ...l.points, [dPoint[0]]: dPoint[1] } } : l;
};
assert.throws(() => composeCity(IDS, CITY_SEAMS, list, dupGet), new RegExp(`punto '${dPoint[0]}' repetido`), 'A3: punto duplicado no lanza');
console.log('A3 ids únicos; negativas 2/2');

// A4: zonas por sector con su district delante; sin district ni tráfico en la compuesta.
let zi = 0;
for (const id of IDS) {
  const s = sec(id);
  const l = getLocation(id);
  if (l.district) {
    assert.deepEqual(city.zones?.[zi], { profile: l.district, tx: s.ox, ty: s.oy, w: s.w, h: s.h }, `A4: zona base de ${id}`);
    zi++;
  }
  for (const z of l.zones ?? []) {
    assert.deepEqual(city.zones?.[zi], { ...z, tx: z.tx + s.ox, ty: z.ty + s.oy }, `A4: zona de ${id}`);
    zi++;
  }
}
assert.equal(city.zones?.length, zi, 'A4: zonas de más');
assert.equal(city.district, undefined, 'A4: la compuesta tiene district');
assert.equal(city.traffic, undefined, 'A4: la compuesta tiene traffic');
const rect = { tx: 0, ty: 0, w: 1, h: 1 };
assert.throws(() => composeCity(IDS, CITY_SEAMS, list, (id) => ({ ...getLocation(id), showcase: rect })), /'showcase' en varios sectores/, 'A4: showcase doble no lanza');
assert.throws(
  () => composeCity(IDS, CITY_SEAMS, list, (id) => ({ ...getLocation(id), bogus: 1 }) as LocationDef),
  /campo no soportado 'bogus' en 'district'/,
  'A4: clave desconocida no lanza',
);
const inSeam = (x: number, y: number) => CITY_SEAMS.some(([, sx, sy, sw, sh]) => x >= sx && x < sx + sw && y >= sy && y < sy + sh);
let fill: XY | undefined;
for (let y = 0; y < city.ground.length && !fill; y++)
  for (let x = 0; x < city.ground[0].length && !fill; x++)
    if (!list.some((s) => IDS.includes(s.id as (typeof IDS)[number]) && x >= s.ox && x < s.ox + s.w && y >= s.oy && y < s.oy + s.h) && !inSeam(x, y) && city.ground[y][x] === 'V') fill = { tx: x, ty: y }; // relleno, no avenida
assert.ok(fill, 'A4: no hay relleno');
const neg: LocationDef = { ...city, id: 'city-neg-1', spawns: { ...city.spawns, relleno: { ...fill, facing: 'down' } } };
assert.throws(() => validate(neg), /spawn "relleno"/, 'A4: spawn en el relleno no lanza');
console.log(`A4 ${zi} zonas; district y traffic sin definir; negativas 3/3`);

// A5: regresión, la compuesta no está registrada.
assert.ok(!allLocations().some((l) => l.id === 'city'), "A5: 'city' registrada en LocationSystem");
console.log('A5 city no registrada');
console.log('check-city-compose-full OK');
