// CITY-UNI M1: el plano global de la ciudad (data/cityLayout.ts + systems/CityLayout.ts).
// A1 cobertura derivada de LOCATIONS, A2 sin solapes ni contacto, A3 ida y vuelta
// local↔global, A4 tabla de sectores; y autopruebas negativas en memoria.
// `node scripts/check-city-layout.ts`.
import assert from 'node:assert/strict';
import { LOCATIONS } from '../src/data/locations.ts';
import { STOPS } from '../src/data/transit.ts';
import { CITY_EXCLUDED, CITY_LAYOUT } from '../src/data/cityLayout.ts';
import { allLocations } from '../src/systems/LocationSystem.ts';
import { sectors, sectorAt, toGlobal, toLocal, type Sector } from '../src/systems/CityLayout.ts';

const exteriors = LOCATIONS.filter((l) => l.kind === 'exterior');
// Portales resueltos (los edificios generan los suyos al cargar LocationSystem).
const byId = new Map(allLocations().map((l) => [l.id, l]));

/** Pares que se solapan o se tocan por borde (hueco < 1 tile en ambos ejes a la vez). */
function overlaps(list: readonly Sector[], gap = 1): string[] {
  const bad: string[] = [];
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i];
      const b = list[j];
      const apart = a.ox + a.w + gap <= b.ox || b.ox + b.w + gap <= a.ox || a.oy + a.h + gap <= b.oy || b.oy + b.h + gap <= a.oy;
      if (!apart) bad.push(`${a.id}×${b.id}`);
    }
  return bad;
}

// A1: un sector por exterior elegible (no excluido), ni más ni menos; cada exterior está en una sola tabla.
const list = sectors();
const eligible = exteriors.filter((l) => !(l.id in CITY_EXCLUDED)).map((l) => l.id).sort();
for (const l of exteriors) {
  const n = Number(l.id in CITY_LAYOUT) + Number(l.id in CITY_EXCLUDED);
  assert.equal(n, 1, `A1: ${l.id} tiene que estar en CITY_LAYOUT o en CITY_EXCLUDED, y sólo en una`);
}
for (const id of Object.keys(CITY_EXCLUDED)) assert.ok(exteriors.some((l) => l.id === id), `A1: excluido inexistente ${id}`);
assert.deepEqual(list.map((s) => s.id).sort(), eligible, 'A1: sectores ≠ exteriores elegibles');
assert.deepEqual(Object.keys(CITY_LAYOUT).sort(), eligible, 'A1: ids de cityLayout ≠ exteriores elegibles');
for (const l of exteriors) assert.ok(l.ground.every((r) => r.length === l.ground[0].length), `${l.id}: suelo no rectangular`);
// El tamaño del sector es el del mapa que se juega (resuelto), no otro.
for (const s of list) {
  const g = byId.get(s.id)?.ground ?? [];
  assert.deepEqual([g[0]?.length, g.length], [s.w, s.h], `A1: ${s.id} tamaño ≠ mapa resuelto`);
}
console.log(`A1 integrados ${list.length}/${eligible.length}`);
console.log(`excluidos: ${Object.entries(CITY_EXCLUDED).map(([id, why]) => `${id} (${why})`).join('; ') || '-'}`);

// A2: offsets enteros, sin solape ni contacto de borde; el hueco pedido (≥4) se informa aparte.
for (const s of list) assert.ok(Number.isInteger(s.ox) && Number.isInteger(s.oy), `A2: ${s.id} offset no entero`);
assert.deepEqual(overlaps(list), [], 'A2: sectores solapados o en contacto');
assert.deepEqual(overlaps(list, 5), [], 'A2: hueco < 4 tiles entre sectores');
console.log('A2 sin solapes (hueco ≥4)');

// A3: ida y vuelta en esquinas y en 200 tiles deterministas por sector; huecos sin sector.
let seed = 12345;
const rnd = (n: number): number => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed % n;
};
let trips = 0;
for (const s of list) {
  const pts = [
    { tx: 0, ty: 0 }, { tx: s.w - 1, ty: 0 }, { tx: 0, ty: s.h - 1 }, { tx: s.w - 1, ty: s.h - 1 },
    ...Array.from({ length: 200 }, () => ({ tx: rnd(s.w), ty: rnd(s.h) })),
  ];
  for (const p of pts) {
    const g = toGlobal(s.id, p, list);
    assert.deepEqual(toLocal(g, list), { id: s.id, ...p }, `A3: ${s.id} (${p.tx},${p.ty}) no vuelve`);
    assert.equal(sectorAt(g, list), s.id);
    trips++;
  }
  // Justo fuera de cada borde es hueco (hay ≥4 tiles entre vecinos).
  for (const p of [{ tx: s.ox - 1, ty: s.oy }, { tx: s.ox + s.w, ty: s.oy }, { tx: s.ox, ty: s.oy - 1 }, { tx: s.ox, ty: s.oy + s.h }]) {
    assert.equal(sectorAt(p, list), null, `A3: ${s.id} borde (${p.tx},${p.ty}) cae en otro sector`);
  }
}
assert.equal(toLocal({ tx: -999999, ty: -999999 }, list), null);
console.log(`A3 ida y vuelta ${trips} tiles`);

// A4: tabla. Estaciones: paradas cuyo andén es destino de un portal del sector.
// Alcanzable a pie: sólo si algún portal lleva de este exterior a otro exterior.
const rows = list.map((s) => {
  const portals = byId.get(s.id)?.portals ?? [];
  const targets = new Set(portals.map((p) => p.to.location));
  const stops = STOPS.filter((st) => st.station && targets.has(st.station)).map((st) => st.id);
  const walk = portals.some((p) => byId.get(p.to.location)?.kind === 'exterior');
  return [s.id, s.name, `${s.w}×${s.h}`, `${s.ox},${s.oy}`, String(portals.length), stops.join(' ') || '-', walk ? 'alcanzable' : 'desconectado'];
});
const head = ['id', 'nombre', 'w×h', 'ox,oy', 'portales', 'estaciones', 'a pie'];
console.log(head.join(' | '));
for (const r of rows) console.log(r.join(' | '));

// Autopruebas negativas en memoria: cada fallo inyectado tiene que detectarse.
const [firstId, ...restIds] = Object.keys(CITY_LAYOUT);
const missing = Object.fromEntries(restIds.map((id) => [id, CITY_LAYOUT[id]]));
assert.throws(() => sectors(missing), /le falta desplazamiento/, 'neg: falta un sector y no se detecta');
assert.throws(() => sectors({ ...CITY_LAYOUT, 'no-existe': { ox: 0, oy: 0 } }), /no es un exterior/, 'neg: id sobrante');
// Exclusión: un exterior en ninguna tabla, en ambas, o un excluido inexistente.
const [exId] = Object.keys(CITY_EXCLUDED);
assert.throws(() => sectors(CITY_LAYOUT, {}), /le falta desplazamiento/, 'neg: excluido sin tabla no detectado');
assert.throws(() => sectors({ ...CITY_LAYOUT, [exId]: { ox: 9000, oy: 9000 } }), /a la vez/, 'neg: en ambas tablas');
assert.throws(() => sectors(CITY_LAYOUT, { ...CITY_EXCLUDED, 'no-existe': 'x' }), /excluido 'no-existe'/, 'neg: excluido inexistente');
const clash = list.map((s, i) => (i === 1 ? { ...s, ox: list[0].ox, oy: list[0].oy } : s));
assert.ok(overlaps(clash).length > 0, 'neg: solape inyectado no detectado');
const touch = list.map((s, i) => (i === 1 ? { ...s, ox: list[0].ox + list[0].w, oy: list[0].oy } : s));
assert.ok(overlaps(touch).length > 0, 'neg: contacto de borde no detectado');
assert.throws(() => toGlobal('no-existe', { tx: 0, ty: 0 }, list), /desconocido/, 'neg: id inexistente');
assert.ok(firstId);
console.log('negativas 8/8 detectadas');
console.log('check-city-layout OK');
