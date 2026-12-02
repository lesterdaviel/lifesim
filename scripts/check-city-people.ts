// OPEN-01B C4c1: los personajes con nombre se ven en la ciudad compuesta en su posición global, sin cambiar su
// simulación (rutina en local del barrio; CityCompose.framed/offsetIn sólo la traducen). node scripts/check-city-people.ts
import assert from 'node:assert/strict';
import { CITY_LAYOUT } from '../src/data/cityLayout.ts';
import { CHARACTERS, type CharacterDef } from '../src/data/characters.ts';
import { CITY_ID, framed, offsetIn, registerCity } from '../src/systems/CityCompose.ts';
import { catchUp, whereabouts, type Whereabouts } from '../src/systems/Characters.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';

registerCity();
const city = getLocation(CITY_ID);
const DAY = 24 * 60;
const START = 6 * 60; // día 1, 06:00 (characterDay)

// A1 · muestras cada 10 min durante 7 días
const perSector = new Map<string, number>();
const stopped: { def: CharacterDef; t: number; w: Whereabouts }[] = [];
let exact = 0;
for (const def of CHARACTERS)
  for (let t = START; t < START + 7 * DAY; t += 10) {
    const w = whereabouts(def, t);
    const off = CITY_LAYOUT[w.location];
    if (!off || w.inside) continue;
    const o = offsetIn(CITY_ID, w.location);
    assert.ok(o, `offsetIn(city, ${w.location})`);
    const f = framed(CITY_ID, w);
    assert.equal(f.location, CITY_ID);
    assert.equal(f.tx, w.tx + o.ox);
    assert.equal(f.ty, w.ty + o.oy);
    assert.equal(f.inside, w.inside);
    assert.equal(f.stop, w.stop);
    perSector.set(w.location, (perSector.get(w.location) ?? 0) + 1);
    const p = city.points?.[w.stop.point];
    if (!w.moving && p) {
      assert.equal(f.tx, p.tx, `${def.npc} ${t} en ${w.stop.point}: tx`);
      assert.equal(f.ty, p.ty, `${def.npc} ${t} en ${w.stop.point}: ty`);
      exact++;
      stopped.push({ def, t, w });
    }
  }
for (const [id, n] of perSector) assert.ok(n >= 1, id);
console.log('muestras por sector:', Object.fromEntries(perSector), `· paradas exactas: ${exact}`);
assert.ok(perSector.size >= 1 && exact >= 1, 'hay muestras en sectores y paradas exactas');

// A2 · negativas
for (const s of stopped) assert.equal(framed('district', s.w), s.w);
let interiors = 0;
let roma = 0;
for (const def of CHARACTERS)
  for (let t = START; t < START + 7 * DAY; t += 10) {
    const w = whereabouts(def, t);
    if (getLocation(w.location).kind === 'interior' || w.location === 'roma-colosseo') {
      assert.equal(framed(CITY_ID, w), w, `${w.location} no se traduce`);
      if (w.location === 'roma-colosseo') roma++;
      else interiors++;
    }
  }
console.log(`interiores sin traducir: ${interiors} · roma-colosseo: ${roma}`);
assert.ok(interiors >= 1, 'hay muestras en interiores');
assert.equal(offsetIn(CITY_ID, 'roma-colosseo'), null);
assert.deepEqual(offsetIn('district', 'district'), { ox: 0, oy: 0 });
assert.deepEqual(offsetIn(CITY_ID, CITY_ID), { ox: 0, oy: 0 });
assert.equal(offsetIn('no-existe', 'district'), null);
assert.equal(getLocation('district').sectors, undefined);
assert.deepEqual(
  [...(city.sectors ?? [])].map((s) => s.id).sort(),
  Object.keys(CITY_LAYOUT).sort(),
  'city.sectors son los de CITY_LAYOUT',
);

// A3 · catchUp desde la ciudad = desde su barrio; el predicado antiguo no lo veía
const CATCH_UP = 3;
const oldCatchUp = (def: CharacterDef, now: number, lag: number, minutes: number, here: string): number => {
  const seen = (w: Whereabouts): boolean => w.location === here && !w.inside;
  const was = whereabouts(def, now - lag);
  if (seen(was) && was.moving) return lag;
  const still = (w: Whereabouts): boolean => (seen(w) ? !w.moving && seen(was) && w.stop.point === was.stop.point : !seen(was));
  if (still(whereabouts(def, now))) return 0;
  const next = Math.max(0, lag - CATCH_UP * minutes);
  return still(whereabouts(def, now - next)) ? next : lag;
};
let diffs = 0;
for (const { def, t, w } of stopped)
  for (const lag of [5, 30]) {
    const now = t + lag;
    const local = catchUp(def, now, lag, 1, w.location);
    assert.equal(catchUp(def, now, lag, 1, CITY_ID), local, `${def.npc} ${t} lag ${lag}`);
    assert.equal(oldCatchUp(def, now, lag, 1, w.location), local, 'el antiguo coincide en local');
    if (oldCatchUp(def, now, lag, 1, CITY_ID) !== local) diffs++;
  }
console.log(`catchUp: ${stopped.length * 2} casos iguales · el predicado antiguo difiere en ${diffs}`);
assert.ok(diffs >= 1, 'autoprueba: el predicado antiguo da otro resultado en la ciudad');

console.log('check-city-people OK');
