// VEH-REF: los modelos de calle estudiados de design/coches (data/vehicles.ts `model`). A1 cada uno apunta a una foto
// que existe y ninguna se repite (≤ 8); A2 paleta común de 8 colores, 75 % neutros y 25 % azul/rojo/verde; A3 siluetas
// distintas entre sí (perfil, largo y alto); A4 huella dentro de la de los turismos que ya había (ninguno más largo ni
// más alto: no invade más carril ni acera); A5 en el tráfico de verdad salen ≥ 30, todos los modelos, con colores
// variados, el reparto de pesos y sin clones a la vista. `node scripts/check-car-models.ts`.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { MODEL_COLORS, MODEL_COLOR_WEIGHT, VEHICLES, type VehicleType } from '../src/data/vehicles.ts';
import { withDistrictLanes } from '../src/systems/Districts.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { Traffic } from '../src/systems/Traffic.ts';

const MODELS = VEHICLES.filter((v) => v.model);
const DIR = new URL('../design/coches/', import.meta.url);

// A1: manifiesto → foto real, sin repetir.
assert.ok(MODELS.length >= 1 && MODELS.length <= 8, `modelos de referencia: ${MODELS.length}`);
assert.equal(new Set(MODELS.map((m) => m.model!.ref)).size, MODELS.length, 'dos modelos de la misma foto');
for (const m of MODELS) assert.ok(existsSync(new URL(m.model!.ref, DIR)), `${m.id}: falta design/coches/${m.model!.ref}`);
console.log(`A1 ${MODELS.length} modelos, cada uno con su foto en design/coches`);

// A2: la paleta común, en su orden y con sus pesos.
const neutral = (hex: string): boolean => {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return Math.max(...ch) - Math.min(...ch) <= 23;
};
assert.equal(MODEL_COLORS.length, 8);
assert.deepEqual(MODEL_COLORS.map(neutral), [true, true, true, true, true, false, false, false], 'negro, blanco, gris oscuro, plata y gris claro neutros; azul, rojo y verde no');
const total = MODEL_COLOR_WEIGHT.reduce((a, b) => a + b, 0);
const neutralShare = MODEL_COLOR_WEIGHT.slice(0, 5).reduce((a, b) => a + b, 0) / total;
assert.ok(Math.abs(neutralShare - 0.75) < 1e-9, `neutros ${neutralShare}`);
for (const m of MODELS) {
  assert.deepEqual(m.colors, MODEL_COLORS, `${m.id}: no usa la paleta común`);
  assert.deepEqual(m.colorWeight, MODEL_COLOR_WEIGHT, `${m.id}: no usa los pesos comunes`);
}
console.log(`A2 paleta de ${MODEL_COLORS.length} colores, ${Math.round(neutralShare * 100)} % neutros`);

// A3: siluetas distintas: ni dos perfiles iguales ni dos huellas (largo × alto × perfil) iguales.
const sig = (m: VehicleType) => JSON.stringify(m.model!.profile);
assert.equal(new Set(MODELS.map(sig)).size, MODELS.length, 'dos modelos con el mismo perfil');
for (let i = 0; i < MODELS.length; i++)
  for (let j = i + 1; j < MODELS.length; j++) {
    const [a, b] = [MODELS[i].model!.profile, MODELS[j].model!.profile];
    // Capó, cabina o maletero: al menos uno difiere de verdad (más de un 2 % del largo o un px de alto).
    const diff = Math.max(Math.abs(a.wsBase - b.wsBase), Math.abs(a.roofFront - b.roofFront), Math.abs(a.roofRear - b.roofRear), Math.abs(a.rearBase - b.rearBase));
    const tall = Math.abs(a.hood - b.hood) + Math.abs(a.belt - b.belt) + Math.abs(a.deck - b.deck) + Math.abs(MODELS[i].height - MODELS[j].height);
    assert.ok(diff > 0.02 || tall >= 1 || MODELS[i].length !== MODELS[j].length, `${MODELS[i].id} y ${MODELS[j].id} tienen la misma silueta`);
  }
console.log('A3 siluetas distintas (capó, cabina, maletero o tamaño)');

// A4: huella dentro de la de los turismos de antes (los de silueta genérica, sin librea).
const OLD = VEHICLES.filter((v) => !v.model && !v.trim && ['city', 'hatch', 'sedan', 'coupe', 'wagon', 'suv-compact', 'suv'].includes(v.shape));
const maxL = Math.max(...OLD.map((v) => v.length));
const maxH = Math.max(...OLD.map((v) => v.height));
for (const m of MODELS) {
  assert.ok(m.length <= maxL && m.height <= maxH, `${m.id}: ${m.length}×${m.height} se sale de la huella de los turismos (${maxL}×${maxH})`);
  const p = m.model!.profile;
  assert.ok(p.rearBase < p.roofRear && p.roofRear < p.roofFront && p.roofFront < p.wsBase && p.wsBase < 1, `${m.id}: perfil desordenado`);
  assert.ok(p.wheels[0] > 0.1 && p.wheels[1] < 0.9, `${m.id}: ruedas fuera de la carrocería`);
}
console.log(`A4 huella ≤ ${maxL}×${maxH} px (la de los turismos que ya había)`);

// A5: el tráfico de verdad (avenida y calle de barrio de Vallesco), varios días.
const district = getLocation('district');
const width = district.ground[0].length * 16;
const ids = new Set(MODELS.map((m) => m.id));
const seen = new Set<number>();
const byModel = new Map<string, number>();
const combos = new Set<string>();
let spawns = 0;
let neutralSpawns = 0;
let clones = 0;
for (const [road, seed] of [['avenue', 21], ['residential', 22]] as const) {
  const t = new Traffic({ ...withDistrictLanes(district, district.traffic!), road }, VEHICLES, [], width, seededRng(seed));
  for (let day = 2; day < 5; day++)
    for (let min = 0; min < 24 * 60; min++) {
      t.update(1_000, { day, minuteOfDay: min }, []);
      for (const v of t.vehicles) {
        if (seen.has(v.id + (road === 'avenue' ? 0 : 1e9))) continue;
        seen.add(v.id + (road === 'avenue' ? 0 : 1e9));
        if (!ids.has(v.type.id)) continue;
        spawns++;
        byModel.set(v.type.id, (byModel.get(v.type.id) ?? 0) + 1);
        combos.add(`${v.type.id}:${v.color}`);
        if (v.color < 5) neutralSpawns++;
        if (t.vehicles.some((o) => o !== v && o.type === v.type && o.color === v.color && Math.abs(o.x - v.x) < 320)) clones++;
      }
    }
}
assert.ok(spawns >= 30, `sólo ${spawns} coches de referencia`);
assert.equal(byModel.size, MODELS.length, `no salen todos los modelos: ${[...byModel.keys()].join(', ')}`);
// El reparto sigue los pesos: el más pesado sale más que el más ligero.
const heavy = MODELS.reduce((a, b) => (b.weight > a.weight ? b : a));
const light = MODELS.reduce((a, b) => (b.weight < a.weight ? b : a));
assert.ok(byModel.get(heavy.id)! > byModel.get(light.id)!, `${heavy.id} (peso ${heavy.weight}) no sale más que ${light.id} (${light.weight})`);
const share = neutralSpawns / spawns;
assert.ok(share > 0.65 && share < 0.85, `neutros en la calle: ${Math.round(share * 100)} %`);
assert.ok(combos.size >= 30, `variantes distintas: ${combos.size}`);
assert.ok(clones / spawns <= 0.03, `${clones} clones de ${spawns}`);
console.log(`A5 ${spawns} coches de referencia en 3 días (${[...byModel].map(([k, n]) => `${k} ${n}`).join(', ')}); ${Math.round(share * 100)} % neutros; ${combos.size} variantes modelo×color; ${clones} clones`);
console.log('check-car-models OK');
