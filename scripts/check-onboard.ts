// ONBOARD-01 · arranque orgánico: tramo inicial de la guía (systems/Agenda), mapa por descubrir (systems/WorldMap),
// arranque en el piso (SaveSystem) y mensajes del principio. `node scripts/check-onboard.ts`.
import assert from 'node:assert/strict';
import { INITIAL_MONEY, SAVE_VERSION } from '../src/config/constants.ts';
import { NEW_GAME_LOCATION, NEW_GAME_SPAWN, START_LOCATION } from '../src/data/locations.ts';
import { ONBOARD_START_PLACES } from '../src/data/tour.ts';
import { getActivity } from '../src/data/activities.ts';
import { JOBS } from '../src/data/jobs.ts';
import { createInitialState, inspectRaw, restore } from '../src/systems/SaveSystem.ts';
import {
  earnedWage, firstPayTip, foundMarkOf, guideInputOf, landlordMessage, onboardMarkOf, onboardMarks, onboardProgress, onboardStage,
  type GuideInput,
} from '../src/systems/Agenda.ts';
import { pay, sync } from '../src/systems/Household.ts';
import { hire } from '../src/systems/Jobs.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { newlyFound, visibleMarkers, worldMapFor } from '../src/systems/WorldMap.ts';
import type { GameStateData } from '../src/types/game.ts';

const fresh = (): GameStateData => {
  const s = createInitialState();
  // Como al arrancar (main.ts syncHousehold): el primer periodo de alquiler, creado y anunciado el día 1.
  return { ...s, household: sync(s.household!, s.day).household };
};
const input = (s: GameStateData, patch: Partial<GuideInput> = {}): GuideInput => ({ ...guideInputOf(s), ...patch });
const goal = (s: GameStateData, id: string, patch: Partial<GuideInput> = {}): boolean => onboardProgress(input(s, patch)).goals.find((g) => g.id === id)!.done;
const casual = getActivity(JOBS[0].casual!).name.replace(/ \(.*\)$/, '');
/** Guardar y volver a leer, como hace SaveSystem con localStorage. */
const roundTrip = (state: object): GameStateData => {
  const r = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }));
  assert.ok(r.status === 'ok', `el guardado no se lee: ${r.status}`);
  return r.state;
};

// 1 · Partida nueva: dentro del piso, en un tile transitable, con el saldo de siempre y el tramo inicial abierto.
{
  const s = createInitialState();
  assert.equal(s.locationId, NEW_GAME_LOCATION);
  const spawn = getLocation(NEW_GAME_LOCATION).spawns[NEW_GAME_SPAWN];
  assert.ok(spawn && isWalkable(getLocation(NEW_GAME_LOCATION), spawn.tx, spawn.ty), 'el spawn de despertar no es transitable');
  assert.ok(getLocation(NEW_GAME_LOCATION).home, 'la partida nueva no empieza en una vivienda');
  assert.equal(s.money, INITIAL_MONEY, 'el saldo inicial cambió');
  assert.equal(onboardStage(s.agenda!.marks), 'active');
  // Recargar no reinicia nada: el guardado vuelve igual (saldo, reloj, sitio, marcas).
  const back = roundTrip({ ...s, money: 37.5, hour: 11, agenda: { ...s.agenda!, marks: { ...s.agenda!.marks, [onboardMarkOf('landlord')]: '5' } } });
  assert.equal(back.money, 37.5);
  assert.equal(back.hour, 11);
  assert.equal(back.locationId, NEW_GAME_LOCATION);
  assert.equal(back.agenda!.marks[onboardMarkOf('landlord')], '5', 'el mensaje del casero se repetiría al recargar');
}

// 2 · Partida de antes (sin marcas): ni tramo inicial ni mapa oculto; no se mueve ni pierde nada.
{
  const old = { ...fresh(), agenda: undefined } as unknown as GameStateData;
  const loaded = restore(roundTrip({ ...old, locationId: START_LOCATION, position: { x: 100, y: 100 } }));
  assert.equal(onboardStage(loaded.agenda?.marks), undefined, 'una partida antigua no debe tener tramo inicial');
  const markers = worldMapFor(START_LOCATION).markers;
  assert.equal(visibleMarkers(markers, loaded.agenda?.marks ?? {}, true).length, markers.length, 'a una partida antigua se le ocultan lugares');
  // Un sitio guardado que ya no existe manda a casa (donde empieza una partida nueva) y conserva lo demás.
  const lost = restore({ ...fresh(), money: 31, locationId: 'no-existe' });
  assert.equal(lost.locationId, NEW_GAME_LOCATION);
  assert.equal(lost.money, 31);
}

// 3 · Exactamente tres objetivos, independientes.
{
  const s = fresh();
  const p = onboardProgress(input(s));
  assert.deepEqual(p.goals.map((g) => g.id), ['trabajo', 'alquiler', 'conocer']);
  assert.ok(p.goals.every((g) => !g.done) && !p.complete && p.next === 'trabajo');
}

// 4 · Trabajo: pedir o rechazar NO cuenta; contrato firmado o sueldo cobrado, sí.
{
  const s = fresh();
  for (const m of ['applied', 'declined', 'denied']) assert.equal(goal(s, 'trabajo', { marks: { ...s.agenda!.marks, 'guia:job': m } }), false, `trabajo con «${m}»`);
  assert.equal(goal(s, 'trabajo', { job: hire(JOBS[0], s.day) }), true, 'contrato firmado');
  assert.equal(goal(s, 'trabajo', { ledger: [{ label: casual, amount: 54 }] }), true, 'turno suelto cobrado');
  assert.equal(goal(s, 'trabajo', { ledger: [{ label: `Sueldo · ${JOBS[0].employer}`, amount: 60 }] }), true, 'sueldo de un turno');
  assert.equal(goal(s, 'trabajo', { ledger: [{ label: 'Encargo del callejón', amount: 60 }] }), false, 'otro ingreso no es un trabajo');
  assert.equal(earnedWage([{ label: casual, amount: 0 }]), false, 'sin cobro no hay sueldo');
}

// 5 · Alquiler: tener saldo no cuenta; pagarlo (Household.pay), sí. Sin saldo, el pago no pasa ni lo marca.
{
  const s = fresh();
  const rent = s.household!.obligations.find((o) => o.bill === 'rent')!;
  assert.equal(rent.due, 7, 'el primer alquiler debe vencer el día 7');
  assert.equal(goal(s, 'alquiler', { money: 500 }), false, 'saldo suficiente no es pagar');
  const short = pay(s.household!, 20, 'rent', 0, s.day);
  assert.equal(short.ok, false);
  assert.equal(goal(s, 'alquiler', { household: short.household, money: short.money }), false, 'pago insuficiente');
  assert.match(onboardProgress(input(s, { money: 20 })).goals[1].hint, /te faltan €25/, 'la pista no dice cuánto falta');
  const paid = pay(s.household!, 120, 'rent', 0, s.day);
  assert.equal(paid.ok, true);
  assert.equal(goal(s, 'alquiler', { household: paid.household, money: paid.money }), true, 'alquiler pagado');
}

// 6 · Conocer a alguien: presentarse o darse el número; hablar sin más, no.
{
  const s = fresh();
  assert.equal(goal(s, 'conocer', { social: { sara: { encounters: 3 } as never } }), false, 'cruzarse no es conocer');
  assert.equal(goal(s, 'conocer', { social: { sara: { contactExchanged: true, encounters: 3, friendship: 10 } as never } }), true, 'número dado');
  // SLEEP-01 · quedar no espera a trabajo y alquiler: en cuanto conoces a alguien, el hito «Quedar con alguien» (VID-12)
  // sale con su pista; el objetivo del HUD (next) sigue siendo uno.
  assert.equal(onboardProgress(input(s)).social, undefined, 'quedar sale antes de conocer a nadie');
  const met = onboardProgress(input(s, { social: { sara: { contactExchanged: true, encounters: 3, friendship: 10 } as never } }));
  assert.equal(met.next, 'trabajo', 'el objetivo del HUD cambia');
  assert.equal(met.social?.id, 'social', 'conocida Sara, quedar sigue esperando a trabajo y alquiler');
  assert.match(met.social!.hint, /Invita a un café/, 'con su número, la pista de quedar no dice cómo invitar');
}

// 7 · Orden alternativo y monotonía: alquiler primero; lo marcado no se desmarca; el tramo acaba con los tres.
{
  const s = fresh();
  const paid = pay(s.household!, 120, 'rent', 0, s.day);
  const p1 = onboardProgress(input(s, { household: paid.household }));
  assert.deepEqual(p1.goals.map((g) => g.done), [false, true, false]);
  assert.equal(p1.next, 'trabajo');
  const add1 = onboardMarks(s.agenda!.marks, p1);
  assert.deepEqual(add1, { [onboardMarkOf('alquiler')]: 'done' });
  const marks = { ...s.agenda!.marks, ...add1 };
  assert.deepEqual(onboardMarks(marks, p1), {}, 'no es idempotente');
  // Otro alquiler pendiente más tarde: sigue hecho porque quedó marcado.
  assert.equal(goal(s, 'alquiler', { marks }), true, 'el objetivo se desmarca');
  const all = onboardProgress(input(s, { marks, job: hire(JOBS[0], s.day), social: { sara: { contactExchanged: true, encounters: 1, friendship: 1 } as never } }));
  assert.equal(all.complete, true);
  assert.equal(onboardMarks(marks, all)[ 'onboard' ], 'done', 'el tramo no se cierra');
}

// 8 · Mapa: con la guía, casa/metro/cafetería/súper/trabajo y lo esencial; lo demás al acercarse; sin guía, todo.
{
  const s = fresh();
  const marks = s.agenda!.marks;
  const markers = worldMapFor(START_LOCATION).markers;
  const shown = visibleMarkers(markers, marks, true);
  assert.ok(shown.length < markers.length, 'con la guía no se oculta nada');
  for (const id of ['cafe', 'supermarket']) assert.ok(shown.some((m) => m.id === id), `falta ${id} al empezar`);
  assert.ok(shown.some((m) => m.category === 'home') && shown.some((m) => m.category === 'metro'), 'faltan casa o metro');
  assert.ok(ONBOARD_START_PLACES.includes('decathlon-tienda'));
  assert.equal(visibleMarkers(markers, marks, false).length, markers.length, 'sin guía se oculta algo');
  const hidden = markers.find((m) => !shown.includes(m))!;
  const near = { tx: Math.floor(hidden.x), ty: Math.floor(hidden.y) };
  const found = newlyFound(START_LOCATION, near, marks);
  assert.ok(found.includes(hidden.id), `${hidden.id} no se descubre a su lado`);
  const after = { ...marks, ...Object.fromEntries(found.map((id) => [foundMarkOf(id), '1'])) };
  assert.ok(visibleMarkers(markers, after, true).some((m) => m.id === hidden.id), 'lo descubierto no se ve');
  assert.deepEqual(newlyFound(START_LOCATION, near, after), [], 'se descubre dos veces');
  assert.deepEqual(newlyFound(START_LOCATION, { tx: near.tx + 40, ty: near.ty + 40 }, marks).filter((id) => id === hidden.id), [], 'se descubre de lejos');
}

// 9 · Mensajes: el casero con importe y fecha reales; el primer cobro sugiere café sólo si aún llega para el alquiler.
{
  const msg = landlordMessage(45, 7);
  assert.match(msg, /El alquiler son €45, vence el día 7/);
  assert.match(firstPayTip(70, 45, { name: 'Café con leche', price: 1.8 }), /café con leche \(€1,8/);
  assert.match(firstPayTip(46, 45, { name: 'Café con leche', price: 1.8 }), /guárdalo/);
  assert.match(firstPayTip(10, 0, { name: 'Café con leche', price: 1.8 }), /café con leche/);
}

console.log('check-onboard: OK');
