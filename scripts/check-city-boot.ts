// OPEN-01B C5a: el arranque sobrevive a una ciudad compuesta que no se puede registrar (systems/CityCompose.safeRegisterCity)
// y main.ts la registra así antes de leer la partida. node scripts/check-city-boot.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CITY_ID, safeRegisterCity } from '../src/systems/CityCompose.ts';
import { hasLocation } from '../src/systems/LocationSystem.ts';
import { restore } from '../src/systems/SaveSystem.ts';
import type { LocationDef } from '../src/types/game.ts';

// A1 · si componer lanza: no se propaga, se informa una vez y no queda ciudad.
assert.equal(hasLocation(CITY_ID), false, 'proceso limpio: sin ciudad');
const reports: unknown[] = [];
const failed = safeRegisterCity(
  () => {
    throw new Error('x');
  },
  (_msg, err) => reports.push(err),
);
assert.equal(failed, false, 'devuelve false si la ciudad no se registra');
assert.equal(reports.length, 1, 'el error se informa exactamente una vez');
assert.equal(hasLocation(CITY_ID), false, 'no queda ciudad registrada');

// A2 · un guardado en 'city' sin ciudad cae al inicio sin perder el dinero; con ciudad se conserva.
const fresh = restore(null);
const saved = { ...fresh, locationId: CITY_ID, position: { x: 3600, y: 2064 }, money: 1234 };
const fallback = restore(saved);
assert.equal(fallback.locationId, fresh.locationId, 'sin ciudad: vuelve a la localización inicial');
assert.deepEqual(fallback.position, fresh.position, 'sin ciudad: posición inicial');
assert.equal(fallback.money, 1234, 'sin ciudad: el dinero se conserva');

assert.equal(safeRegisterCity(), true, 'la ciudad real se registra');
assert.ok(hasLocation(CITY_ID), 'la ciudad queda registrada');
const kept = restore(saved);
assert.equal(kept.locationId, CITY_ID, 'con ciudad: el guardado sigue en la ciudad');
assert.equal(kept.money, 1234, 'con ciudad: el dinero se conserva');

let composed = 0;
const again = safeRegisterCity((): LocationDef => {
  composed++;
  throw new Error('no debería componerse');
});
assert.equal(again, true, 'ya registrada: true');
assert.equal(composed, 0, 'ya registrada: no vuelve a componer');

// A3 · main.ts registra con safeRegisterCity antes de leer la ranura, y nunca con registerCity directo.
const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
const safeAt = main.indexOf('safeRegisterCity(');
const storageAt = main.indexOf('gameStorage()');
assert.ok(safeAt >= 0 && storageAt >= 0 && safeAt < storageAt, 'main.ts: safeRegisterCity( antes de gameStorage()');
assert.ok(!/(?<![\w.])registerCity\(/.test(main), 'main.ts: ninguna llamada directa a registerCity(');

console.log('check-city-boot OK');
