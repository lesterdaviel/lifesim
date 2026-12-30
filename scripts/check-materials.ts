// GFX-04 · La tabla de materiales (systems/Materials): cada uno con su propio dibujo, estable, sin mover la exposición, y con la
// respuesta a la humedad y al brillo en su orden. Y el piloto, sólo donde se dice.
import assert from 'node:assert/strict';
import { LOCATIONS } from '../src/data/locations.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { film, groundMaterial, materialAt, MATERIALS, streak, type MaterialId } from '../src/systems/Materials.ts';

const ids = Object.keys(MATERIALS) as MaterialId[];
assert.equal(ids.length, 12);
const N = 96;
const sample = (f: (x: number, y: number) => number): number[] => Array.from({ length: N * N }, (_, i) => f(i % N, Math.floor(i / N)));

const reliefs = new Map<MaterialId, number[]>();
for (const id of ids) {
  const m = MATERIALS[id];
  for (const k of ['rough', 'reflect', 'wet', 'shine', 'variation', 'ambient'] as const) assert.ok(m[k] >= 0 && m[k] <= 1, `${id}.${k}`);
  const r = sample(m.relief);
  assert.deepEqual(sample(m.relief), r, `${id}: el relieve cambia de una vez a otra`);
  assert.ok(r.every((v) => v >= -1 && v <= 1), `${id}: relieve fuera de −1…1`);
  // No aclara ni oscurece la calle: lo que suma por un lado lo quita por otro.
  const mean = (r.reduce((a, b) => a + b, 0) / r.length) * m.variation;
  assert.ok(Math.abs(mean) < 0.02, `${id}: media ${mean.toFixed(3)}`);
  if (m.variation) reliefs.set(id, r);
  assert.equal(m.shine > 0, sample((x, y) => m.gloss(x, y, 0)).some((v) => v > 0), `${id}: brillo sin dónde, o dónde sin brillo`);
}

// Ningún dibujo es otro con distinta fuerza.
const corr = (a: number[], b: number[]): number => {
  const [ma, mb] = [a, b].map((l) => l.reduce((x, y) => x + y, 0) / l.length);
  let [ab, aa, bb] = [0, 0, 0];
  a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; });
  return ab / Math.sqrt(aa * bb);
};
let worst = 0;
for (const [a, ra] of reliefs) for (const [b, rb] of reliefs) if (a < b) {
  const c = Math.abs(corr(ra, rb));
  worst = Math.max(worst, c);
  assert.ok(c < 0.2, `${a} y ${b} comparten dibujo (${c.toFixed(2)})`);
}

// Humedad: lo poroso oscurece y lo impermeable no. Brillo: el metal y el cristal se mueven con el sol.
const { asphalt, granite, concrete, glass, steel, aluminium, fabric, water } = MATERIALS;
assert.ok(asphalt.wet > concrete.wet && concrete.wet > granite.wet && granite.wet > steel.wet && glass.wet === 0 && fabric.wet > granite.wet);
assert.ok(water.reflect > granite.reflect && granite.reflect > concrete.reflect && concrete.reflect > fabric.reflect);
for (const m of [glass, steel, aluminium]) assert.notDeepEqual(sample((x, y) => m.gloss(x, y, 0)), sample((x, y) => m.gloss(x, y, 4)));
// Se ve el interior: el cielo tapa menos de un cuarto de la luna, y nunca del todo.
assert.ok(sample((x, y) => glass.gloss(x, y, 0)).filter((v) => v > 0).length / (N * N) < 0.25 && glass.shine < 0.5);
// Mojado: lo poroso no brilla; el asfalto devuelve más cielo que el granito y la lámina, más que nadie.
const sky = (m: MaterialId): number => sample((x, y) => +film(m, x, y)).filter(Boolean).length / (N * N);
for (const m of ['concrete', 'brick', 'fabric', 'wood', 'vegetation'] as const) assert.equal(sky(m), 0, `${m} brilla mojado`);
assert.ok(sky('water') > sky('asphalt') && sky('asphalt') > sky('granite'));
const reach = (m: MaterialId): number => Math.max(...streak(m, 7).map((s) => s.dy));
assert.ok(reach('water') > reach('asphalt') && reach('asphalt') > reach('concrete') && reach('concrete') > reach('fabric'));

// Piloto: sólo Vallesco, dentro del mapa, con la boca del metro y la Calle del Carmen dentro.
assert.deepEqual(Object.values(LOCATIONS).filter((d) => d.materials).map((d) => d.id), ['district']);
const def = getLocation('district');
for (const r of def.materials!) assert.ok(r.tx >= 0 && r.ty >= 0 && r.tx + r.w <= def.ground[0].length && r.ty + r.h <= def.ground.length);
for (const b of def.buildings!.filter((x) => x.id === 'metro-door' || x.id.startsWith('carmen-'))) assert.ok(def.materials!.some((r) => b.tx >= r.tx && b.tx + b.w <= r.tx + r.w && b.ty >= r.ty && b.ty + b.h <= r.ty + r.h), `${b.id} fuera del piloto`);
assert.equal(materialAt(def, 92 * 16, 50 * 16), 'granite');
assert.equal(materialAt(def, 5 * 16, 5 * 16), undefined);
assert.equal(groundMaterial('?'), undefined);
console.log(`check-materials: ok — ${ids.length} materiales, parecido máximo entre dibujos ${worst.toFixed(2)}`);
