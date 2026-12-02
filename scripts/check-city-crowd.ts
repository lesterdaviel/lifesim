// OPEN-01B C4c2a: la gente de calle en la ciudad compuesta, un StreetLife por sector en sus coordenadas y pintado con
// su desplazamiento (systems/CityCompose.slotsOf/activeSlot/liveSlots, world/CrowdView offset).
// node scripts/check-city-crowd.ts
import assert from 'node:assert/strict';
import { activeSlot, budgetShare, CITY_ID, liveSlots, registerCity, slotsOf, slotTerraceEmitters, type Slot } from '../src/systems/CityCompose.ts';
import { BUDGETS } from '../src/config/budgets.ts';
import { PLACES } from '../src/data/places.ts';
import { placeInfo } from '../src/systems/Places.ts';
import { getLocation, isStandable } from '../src/systems/LocationSystem.ts';
import { StreetLife, streetProfileFor } from '../src/systems/StreetLife.ts';
import type { Clock } from '../src/systems/Crowd.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';

registerCity();
const city = getLocation(CITY_ID);
const slots = slotsOf(city);
const indexOf = (id: string): number => slots.findIndex((s) => s.id === id);

const addMinutes = (c: Clock, m: number): Clock => {
  const total = c.hour * 60 + c.minute + m;
  return { day: c.day + Math.floor(total / 1440), hour: Math.floor((total % 1440) / 60), minute: total % 60 };
};

/** Corre una calle 600 pasos de 100 ms (el reloj avanza un minuto cada 500 ms) y devuelve sus agentes. */
function run(street: StreetLife, player: { tx: number; ty: number }) {
  let clock: Clock = { day: 3, hour: 18, minute: 10 };
  street.populate(clock, player);
  for (let i = 1; i <= 600; i++) {
    street.update(100, clock, player);
    if (i % 5 === 0) clock = addMinutes(clock, 1);
  }
  return street.agents.map((a) => ({ id: a.id, x: a.x, y: a.y, state: a.state }));
}

/** Agentes cuyo tile local es pisable pero, desplazado (ox, oy), no lo es en la ciudad. */
const misplaced = (slot: Slot, agents: readonly { x: number; y: number }[], ox: number, oy: number) =>
  agents.filter((a) => {
    const tx = Math.round(a.x);
    const ty = Math.round(a.y);
    return isStandable(slot.def, tx, ty) && !isStandable(city, tx + ox, ty + oy);
  });

// A1 · la calle de un sector es la del barrio suelto, y cada agente cae en suelo de la ciudad con su desplazamiento.
for (const id of ['district', 'ribera']) {
  const slot = slots[indexOf(id)];
  assert.ok(slot, `'${id}' es un sector de la ciudad`);
  const profile = streetProfileFor(id);
  assert.ok(profile, `'${id}' tiene perfil de calle`);
  const own = getLocation(id);
  const player = Object.values(own.spawns)[0];
  const inCity = run(new StreetLife(slot.def, profile, seededRng(7)), player);
  const alone = run(new StreetLife(own, profile, seededRng(7)), player);
  assert.ok(inCity.length > 0, `'${id}': hay gente`);
  assert.deepEqual(inCity, alone, `'${id}': mismos agentes en la ciudad que en el barrio suelto`);
  assert.deepEqual(misplaced(slot, inCity, slot.ox, slot.oy), [], `'${id}': todo agente cae en suelo pisable de la ciudad`);
  // Autoprueba: con el desplazamiento corrido un tile (en x o en y), alguien cae en algo no pisable.
  const shifted = misplaced(slot, inCity, slot.ox + 1, slot.oy).length + misplaced(slot, inCity, slot.ox, slot.oy + 1).length;
  assert.ok(shifted > 0, `'${id}': la comprobación detecta un desplazamiento mal puesto`);
}

// A2 · hueco activo y huecos vivos.
const district = indexOf('district');
const velaria = indexOf('velaria');
const casco = indexOf('casco-antiguo');
assert.equal(activeSlot(slots, city.spawns['district:start'], -1), district, 'district:start está en district');
// La avenida entre velaria (x<176) y district (x≥184): fuera de los sectores, se mantiene el anterior.
const avenue = { tx: 180, ty: 110 };
assert.equal(city.ground[avenue.ty][avenue.tx] !== 'V', true, 'el tile de prueba es avenida');
assert.equal(activeSlot(slots, avenue, velaria), velaria, 'en la avenida se mantiene el hueco anterior');
const fillY = city.ground.findIndex((r) => r.includes('V'));
const fill = { tx: city.ground[fillY].indexOf('V'), ty: fillY };
assert.equal(activeSlot(slots, fill, casco), casco, 'en el relleno se mantiene el hueco anterior');
const live = liveSlots(slots, { x: avenue.tx - 20, y: avenue.ty - 11, w: 40, h: 23 }, district);
assert.ok(live.includes(district) && live.includes(velaria), 'la vista de la avenida ve district y velaria');
assert.ok(!live.includes(casco), 'y no casco-antiguo');

// Una localización suelta: un hueco en {0,0}, siempre activo y vivo.
const alone = slotsOf(getLocation('district'));
assert.deepEqual(alone.map((s) => [s.id, s.ox, s.oy]), [['district', 0, 0]], 'el barrio suelto es un hueco en {0,0}');
assert.equal(activeSlot(alone, { tx: 5, ty: 5 }, 0), 0);
assert.equal(activeSlot(alone, { tx: 9999, ty: 9999 }, 0), 0);
assert.deepEqual(liveSlots(alone, { x: 0, y: 0, w: 40, h: 23 }, 0), [0]);
assert.deepEqual(liveSlots(alone, { x: 9000, y: 9000, w: 40, h: 23 }, 0), [0]);

// C4c2b · A1 · el presupuesto de gente repartido entre las calles vivas.
assert.equal(budgetShare(80, 1), 80);
assert.equal(budgetShare(80, 3), 26);
assert.equal(budgetShare(5, 9), 1);
assert.equal(budgetShare(80, 0), 80);
// En el barrio suelto hay un hueco vivo: su calle tiene el presupuesto entero, en cada calidad.
for (const [q, b] of Object.entries(BUDGETS))
  assert.equal(budgetShare(b.agents, liveSlots(alone, { x: 0, y: 0, w: 40, h: 23 }, 0).length), b.agents, `calidad ${q}: presupuesto entero`);

// C4c2b · A1 · las terrazas del hueco 'district' en la ciudad suenan donde las del barrio suelto, desplazadas.
const terraces = PLACES.map((p) => placeInfo(p.id)!).filter((p) => p.anchors?.length && p.type === 'business');
const own = getLocation('district');
const spots = terraces.filter((p) => p.locationId === 'district').flatMap((p) => p.anchors!.map((a) => own.points?.[a]).filter((s) => !!s));
assert.ok(spots.length > 0, "'district' tiene terrazas con anclajes");
// Alguien quieto en cada anclaje (tiles del barrio): así cada terraza abierta suena.
const sitters = spots.map((s) => ({ x: s!.tx, y: s!.ty, moving: false }));
const flatEm = slotTerraceEmitters(alone[0], terraces, () => true, sitters);
const slotD = slots[indexOf('district')];
const cityEm = slotTerraceEmitters(slotD, terraces, () => true, sitters);
assert.ok(flatEm.length > 0, 'las terrazas del barrio suelto suenan');
assert.deepEqual(cityEm, flatEm.map((e) => ({ ...e, x: e.x! + slotD.ox, y: e.y! + slotD.oy })), 'en la ciudad: mismas terrazas, mismo nivel, desplazadas (ox, oy)');
// Autoprueba: un desplazamiento mal puesto (un tile de más) no pasaría la comparación.
const wrong = flatEm.map((e) => ({ ...e, x: e.x! + slotD.ox + 1, y: e.y! + slotD.oy }));
assert.notDeepEqual(cityEm, wrong, 'la comprobación detecta un desplazamiento erróneo');
assert.deepEqual(slotTerraceEmitters(slotD, terraces, () => false, sitters), [], 'cerradas, no suenan');

console.log('check-city-crowd OK');
