// OPEN-01B C4b1: la ciudad compuesta registrada en LocationSystem, su carga desde un guardado y las salidas de los
// interiores de vuelta a ella (systems/CityCompose.registerCity/cityExit). node scripts/check-city-runtime.ts
import assert from 'node:assert/strict';
import { TILE } from '../src/config/constants.ts';
import { CITY_AVENUE, CITY_LAYOUT } from '../src/data/cityLayout.ts';
import { CITY_ID, cityExit, composeCity, registerCity } from '../src/systems/CityCompose.ts';
import { sectors } from '../src/systems/CityLayout.ts';
import { allLocations, getLocation, hasLocation, isWalkable, registerLocation, spawnToWorld } from '../src/systems/LocationSystem.ts';
import { createInitialState, restore } from '../src/systems/SaveSystem.ts';

// A1 · registro
const before = allLocations().length;
assert.equal(hasLocation(CITY_ID), false, 'la ciudad no existe antes de registrarla');
registerCity();
assert.ok(hasLocation(CITY_ID), 'registerCity la registra');
registerCity(); // idempotente: no lanza
assert.equal(allLocations().length, before, 'allLocations no cambia de longitud');
assert.ok(!allLocations().some((l) => l.id === CITY_ID), 'la ciudad no está en allLocations');
assert.throws(() => registerLocation(getLocation(CITY_ID)), /ya registrada/, 'registrar dos veces el mismo id lanza');
assert.throws(() => registerLocation(getLocation('district')), /ya registrada/, 'registrar un id de datos lanza');

const city = getLocation(CITY_ID);
const tileOf = (p: { x: number; y: number }) => ({ tx: Math.floor(p.x / TILE), ty: Math.floor((p.y - 1) / TILE) });

// Guardado en la ciudad, en su spawn district:start: se conserva tal cual.
const start = city.spawns['district:start'];
assert.ok(start, 'la ciudad tiene el spawn district:start');
const at = spawnToWorld(start);
const kept = restore({ ...createInitialState(), locationId: CITY_ID, position: { ...at } });
assert.equal(kept.locationId, CITY_ID, 'restore conserva la ciudad');
assert.deepEqual(kept.position, at, 'restore conserva la posición del spawn');

// Guardado en relleno 'V' lejos de todo: safePosition sólo busca a 3 tiles y cae al primer spawn de la ciudad
// (no tiene 'start'); acaba en la ciudad, en un tile transitable, sin lanzar.
let far: { tx: number; ty: number } | null = null;
scan: for (let ty = 0; ty < city.ground.length; ty++)
  for (let tx = 0; tx < city.ground[ty].length; tx++) {
    if (city.ground[ty][tx] !== 'V') continue;
    let clear = true;
    for (let dy = -3; dy <= 3 && clear; dy++)
      for (let dx = -3; dx <= 3 && clear; dx++) if (isWalkable(city, tx + dx, ty + dy)) clear = false;
    if (clear) {
      far = { tx, ty };
      break scan;
    }
  }
assert.ok(far, 'hay relleno V a más de 3 tiles de cualquier tile transitable');
const moved = restore({ ...createInitialState(), locationId: CITY_ID, position: spawnToWorld({ ...far, facing: 'down' }) });
assert.equal(moved.locationId, CITY_ID, 'una posición en relleno sigue en la ciudad');
const mt = tileOf(moved.position);
assert.ok(isWalkable(city, mt.tx, mt.ty), `recolocado en un tile transitable (${mt.tx},${mt.ty})`);

// A2 · salidas de los interiores a la ciudad
let covered = 0;
for (const loc of allLocations()) {
  if (loc.kind !== 'interior') continue;
  for (const p of loc.portals) {
    if (p.train) continue;
    const back = cityExit('', p.to);
    assert.deepEqual(back, p.to, `${loc.id}:${p.id}: sin haber estado en la ciudad no cambia`);
    assert.deepEqual(cityExit('district', p.to), p.to, `${loc.id}:${p.id}: desde el barrio suelto no cambia`);
    if (!(p.to.location in CITY_LAYOUT)) {
      assert.deepEqual(cityExit(CITY_ID, p.to), p.to, `${loc.id}:${p.id}: destino fuera de la ciudad no cambia`);
      continue;
    }
    const spawn = `${p.to.location}:${p.to.spawn}`;
    assert.deepEqual(cityExit(CITY_ID, p.to), { location: CITY_ID, spawn }, `${loc.id}:${p.id} → ciudad`);
    const s = city.spawns[spawn];
    assert.ok(s, `${loc.id}:${p.id}: la ciudad tiene ${spawn}`);
    assert.ok(isWalkable(city, s.tx, s.ty), `${loc.id}:${p.id}: ${spawn} es transitable`);
    covered++;
  }
}
assert.ok(covered > 0, 'alguna salida de interior va a la ciudad');
for (const to of [{ location: 'roma-colosseo', spawn: 'start' }, { location: allLocations().find((l) => l.kind === 'interior')!.id, spawn: 'entry' }])
  assert.deepEqual(cityExit(CITY_ID, to), to, `${to.location}: no es un barrio de la ciudad, no cambia`);

// Negativas de composición: abrir un edificio con puerta lanza; los sectores dejan sitio a la avenida.
const [withDoor] = allLocations().flatMap((l) => (l.id in CITY_LAYOUT ? (l.buildings ?? []).filter((b) => b.doorX !== undefined).map((b) => [l.id, b.id] as const) : []));
assert.ok(withDoor, 'algún barrio tiene un edificio con puerta');
assert.throws(() => composeCity([withDoor[0]], [], sectors(), getLocation, { [withDoor[0]]: [withDoor[1]] }), /puerta o interior/);
const list = sectors();
assert.ok(Math.min(...list.map((s) => s.ox)) >= CITY_AVENUE && Math.min(...list.map((s) => s.oy)) >= CITY_AVENUE, 'min ox/oy ≥ CITY_AVENUE');

console.log(`salidas de interiores cubiertas: ${covered}`);
console.log('check-city-runtime OK');
