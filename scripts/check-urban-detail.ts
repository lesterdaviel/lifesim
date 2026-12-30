// GFX-01 · Detalle urbano (systems/UrbanDetail) y culling por sectores (world/SectorCull). Falla si una pieza tapa un hueco,
// una puerta, un paso o un prop, si el plan toca colisiones, si no es siempre el mismo, si dos vecinas se repiten, o si
// apagar un sector cambia algo más que lo que pinta la cámara.
import assert from 'node:assert/strict';
import { LOCATIONS } from '../src/data/locations.ts';
import { facadeRows, getLocation, rowWidths, solidMask } from '../src/systems/LocationSystem.ts';
import { PIECES, urbanPlan, type Decal } from '../src/systems/UrbanDetail.ts';
import { SectorCull, sectorsOf } from '../src/world/SectorCull.ts';
import { PROPS } from '../src/world/tiles.ts';

const def = getLocation('district');
const plan = urbanPlan(def);
const tile = (n: number): number => Math.floor(n / 16);

// Sólo el distrito piloto; los demás, vacíos.
const all = Object.values(LOCATIONS);
assert.deepEqual(all.filter((d) => d.urbanDetail).map((d) => d.id), ['district']);
for (const d of all) if (!d.urbanDetail) assert.ok(Object.values(urbanPlan(d)).every((l) => l.length === 0), d.id);
// Siempre el mismo, y sin tocar lo que se pisa: ni un prop de más, la misma máscara con y sin él.
assert.deepEqual(urbanPlan({ ...def }), plan);
const { urbanDetail: _off, ...bare } = def;
assert.deepEqual(solidMask(bare), solidMask(def));

for (const d of [...plan.ground, ...plan.walls]) assert.ok(d.v >= 0 && d.v < PIECES[d.piece].n && Number.isInteger(d.x) && Number.isInteger(d.y), JSON.stringify(d));

// Fachadas: dentro de una, en un paño (columna par) y nunca en la puerta, un hueco o la junta entre dos casas.
for (const w of plan.walls) {
  const { w: pw, h: ph } = PIECES[w.piece];
  const b = def.buildings!.find((x) => tile(w.x) >= x.tx && tile(w.x + pw - 1) < x.tx + x.w && w.y >= (x.ty + x.h - facadeRows(x)) * 16 && w.y + ph <= (x.ty + x.h) * 16);
  assert.ok(b && b.front === 's' && !b.volume, `fuera de una fachada: ${JSON.stringify(w)}`);
  if (w.piece === 'box') continue;
  const i = tile(w.x) - b.tx;
  assert.equal(tile(w.x + pw - 1), tile(w.x), `${w.piece} invade el hueco de al lado en ${b.id}`);
  assert.equal(i % 2, 0, `${w.piece} encima de una ventana de ${b.id}`);
  assert.ok(tile(w.x) !== b.doorX || w.y < (b.ty + b.h - 2) * 16, `${w.piece} en la puerta de ${b.id}`);
  if (/^(res-|home)/.test(b.style)) {
    let x = 0;
    for (const width of rowWidths(b)) { x += width; assert.ok(i !== x && i !== x - 1, `${w.piece} en la junta de ${b.id}`); }
  }
}

// Suelo: cada pieza en su tile, sin nada encima, ni puerta, ni paso; y una por tile.
const props = new Set(def.props.flatMap((p) => Array.from({ length: PROPS[p.kind].tilesWide ?? 1 }, (_, k) => `${p.tx + k},${p.ty}`)));
const doors = new Set(def.buildings!.filter((b) => b.doorX !== undefined).map((b) => `${b.doorX},${b.front === 'n' ? b.ty - 1 : b.ty + b.h}`));
const inside = (x: number, y: number): boolean => def.buildings!.some((b) => x >= b.tx && x < b.tx + b.w && y >= b.ty && y < b.ty + b.h);
const used = new Set<string>();
const at = (d: Decal): [number, number] => [tile(d.x), tile(d.y)];
for (const d of plan.ground) {
  const [x, y] = at(d);
  const { w, h } = PIECES[d.piece];
  const key = `${x},${y}`;
  assert.ok(tile(d.x + w - 1) === x && tile(d.y + h - 1) === y, `${d.piece} se sale de ${key}`);
  assert.ok(!props.has(key) && !doors.has(key) && !inside(x, y) && !used.has(key), `${d.piece} estorba en ${key}`);
  used.add(key);
  const ch = def.ground[y][x];
  assert.ok(ch !== 'z' && ch !== 'T' && ch !== 'b', `${d.piece} sobre un paso o el carril bici en ${key}`);
  if (d.piece === 'tuft' || d.piece === 'daisies') assert.equal(ch, 'g');
  else if (d.piece === 'roadcrack' || d.piece === 'trench') assert.ok('.ul'.includes(ch));
  else assert.ok(',Pc~'.includes(ch), `${d.piece} en «${ch}»`);
}
// Variado, no ruidoso: hay de todo, menos de una pieza cada doce tiles de calle y nunca dos registros seguidos.
const kinds = new Set([...plan.ground, ...plan.walls].map((d) => d.piece));
for (const piece of Object.keys(PIECES) as (keyof typeof PIECES)[]) assert.ok(kinds.has(piece), `ningún ${piece} en todo el barrio`);
const street = def.ground.reduce((n, row, y) => n + [...row].filter((_, x) => !inside(x, y)).length, 0);
assert.ok(plan.ground.length < street / 12, `${plan.ground.length} piezas en ${street} tiles`);
for (const a of plan.ground) for (const b of plan.ground) if (a !== b && a.piece === 'telecom' && b.piece === 'telecom' && at(a)[1] === at(b)[1]) assert.ok(Math.abs(at(a)[0] - at(b)[0]) > 12);
for (const a of plan.walls) for (const b of plan.walls) if (a !== b && a.piece === b.piece && ['ac', 'dish', 'pot'].includes(a.piece) && Math.abs(a.y - b.y) < 6) assert.ok(Math.abs(a.x - b.x) > 30, `dos ${a.piece} seguidos`);

// Cables: de pared a pared, y pocos.
assert.ok(plan.aerial.length >= 5 && plan.aerial.length <= 24, `${plan.aerial.length} cables`);
for (const c of plan.aerial) assert.ok(inside(tile(c.x0), tile(c.y0)) && inside(tile(c.x1), tile(c.y1)), `cable al aire: ${JSON.stringify(c)}`);

// Culling: lo de cerca se pinta, lo de lejos no, y sólo cambia el bit de esta cámara.
{
  const view = { x: 0, y: 0, width: 640, height: 360, right: 640, bottom: 360 };
  const obj = (x: number, y: number, filter = 0) => ({ x, y, originX: 0.5, originY: 1, displayWidth: 16, displayHeight: 80, visible: true, cameraFilter: filter, once: () => {} });
  const near = obj(300, 200);
  const far = obj(1500, 200, 4);
  // Un árbol con el pie por debajo de la vista asoma la copa.
  const tall = obj(300, 420);
  const cull = new SectorCull({ cameras: { main: { id: 1, worldView: view } } } as never, [near, far, tall] as never);
  cull.update();
  assert.deepEqual([near, far, tall].map((o) => o.cameraFilter), [0, 5, 0]);
  Object.assign(view, { x: 1300, right: 1940 });
  cull.update();
  assert.deepEqual([near, far, tall].map((o) => o.cameraFilter), [1, 4, 1]);
  assert.ok([near, far, tall].every((o) => o.visible), 'el culling toca visible');
  assert.deepEqual(sectorsOf({ l: 0, t: 0, r: 127, b: 128 }), [0, 0, 0, 1]);
}
console.log(`check-urban-detail: OK · ${plan.ground.length} piezas de suelo en ${street} tiles, ${plan.walls.length} en fachadas, ${plan.clipped.length} tramos de cable grapado y ${plan.aerial.length} aéreos`);
