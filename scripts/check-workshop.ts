// DEC-WKS-01 · el taller de bicis de Decathlon sin navegador: `node scripts/check-workshop.ts` (también lo lanza
// check-bici.ts, que está en la cadena). Horario y plazos, dejar / presupuesto / avisar / pagar / recoger / llevársela
// sin reparar, una sola bici (nunca dos ni ninguna), el cobro una vez, el guardado y el sitio en la nave.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAVE_VERSION } from '../src/config/constants.ts';
import { DECATHLON_PROFILE, DECATHLON_STORE } from '../src/data/decathlon.ts';
import {
  cancelJob, dropBlocker, dropOff, emptyWorkshop, inWorkshop, parseWorkshop, pickUp, readyAfter, readyNotice, workshopBikeBlocker, workshopOpen,
  WORKSHOP, WORKSHOP_SERVICES, type WorkshopState,
} from '../src/systems/BikeWorkshop.ts';
import { ensurePlayerBike, playerBike, type BikesState } from '../src/systems/Cycling.ts';
import { isWalkable } from '../src/systems/LocationSystem.ts';
import { createInitialState, inspectRaw } from '../src/systems/SaveSystem.ts';
import { TILE } from '../src/config/constants.ts';

const at = (day: number, h: number, m = 0): number => (day - 1) * 1440 + h * 60 + m;
const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  assert.ok(r.ok, `esperaba ok: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};
const no = (r: { ok: boolean; reason?: string }, re: RegExp, why: string): void => {
  assert.ok(!r.ok && re.test(r.reason ?? ''), `${why}: ${JSON.stringify(r)}`);
};

// 1 · Horario: lunes (día 1) a sábado de 10 a 20; el domingo (día 7) cerrado. El plazo cuenta sólo con el taller abierto.
assert.ok(workshopOpen(at(1, 10)) && !workshopOpen(at(1, 9, 59)) && !workshopOpen(at(1, 20)) && !workshopOpen(at(7, 12)), 'horario del taller');
assert.equal(readyAfter(at(1, 10), 30), at(1, 10, 30), 'un pinchazo a las 10:00, listo a las 10:30');
assert.equal(readyAfter(at(1, 8), 30), at(1, 10, 30), 'antes de abrir, cuenta desde las 10:00');
assert.equal(readyAfter(at(1, 19, 45), 60), at(2, 10, 45), 'lo que no cabe hoy sigue mañana');
assert.equal(readyAfter(at(6, 19, 30), 60), at(8, 10, 30), 'del sábado al lunes: el domingo no cuenta');
assert.equal(readyAfter(at(1, 12), 300), at(1, 17), 'la revisión completa, cinco horas');
assert.deepEqual(WORKSHOP_SERVICES.map((s) => s.id), ['pinchazo', 'frenos-cambios', 'cadena', 'mantenimiento', 'revision']);
assert.ok(WORKSHOP_SERVICES.every((s, i, a) => i === 0 || (s.price > a[i - 1].price && s.minutes > a[i - 1].minutes)), 'precios y tiempos distintos y crecientes');

// 2 · Dejar la bici: sólo la propia, aparcada en la explanada de la tienda y con el taller abierto.
const explanada = { location: WORKSHOP.dropZone, x: 300, y: 400, facing: 'left' as const };
const owned: BikesState = ensurePlayerBike({ v: 1, list: [{ id: 'company-bike', owner: 'company', location: 'district', x: 1, y: 1, facing: 'up', status: 'parked', frame: 'road', color: 1 }] }, true, explanada);
const home: BikesState = ensurePlayerBike({ v: 1, list: [] }, true, { location: 'district', x: 10, y: 10, facing: 'down' });
const ws0 = emptyWorkshop();
no(dropOff(ws0, owned, 'pinchazo', at(7, 12)), /lunes a sábado/, 'domingo');
no(dropOff(ws0, { v: 1, list: [] }, 'pinchazo', at(1, 12)), /No tienes bici/, 'sin bici');
no(dropOff(ws0, home, 'pinchazo', at(1, 12)), /explanada/, 'la bici en casa');
no(dropOff(ws0, owned, 'no-existe', at(1, 12)), /no existe/, 'servicio desconocido');
const dropped = ok(dropOff(ws0, owned, 'cadena', at(1, 12)));
assert.equal(dropped.charge, 0, 'dejarla no cobra');
assert.equal(dropped.bikes.list.length, owned.list.length, 'no aparece ni desaparece ninguna bici');
const benched = playerBike(dropped.bikes)!;
assert.deepEqual([benched.location, benched.x, benched.y], [WORKSHOP.bench.location, WORKSHOP.bench.x, WORKSHOP.bench.y], 'la bici pasa al banco del taller');
assert.equal(dropped.bikes.list.find((b) => b.owner === 'company')!.location, 'district', 'la de empresa no se toca');
assert.equal(dropped.job.readyAt, at(1, 13, 30), 'cadena: hora y media');
const ws1: WorkshopState = dropped.workshop;
no(dropOff(ws1, dropped.bikes, 'pinchazo', at(1, 12, 5)), /Ya tienes una bici/, 'dos encargos');
assert.match(dropBlocker(ws1, dropped.bikes, at(1, 12, 5)) ?? '', /Ya tienes/);
// En el taller no se duplica (la bici sigue siendo la misma) ni se monta.
assert.equal(ensurePlayerBike(dropped.bikes, true, { location: 'district', x: 0, y: 0, facing: 'down' }), dropped.bikes, 'ensurePlayerBike crea otra con la bici en el taller');
assert.ok(inWorkshop(ws1, benched) && workshopBikeBlocker(benched, ws1), 'la del taller se puede montar');

// 3 · Antes de estar: no se recoge pagando; llevársela sin reparar es gratis y vuelve a su sitio exacto.
no(pickUp(ws1, dropped.bikes, 100, at(1, 13)), /Aún no está/, 'recoger antes de tiempo');
const cancelled = ok(cancelJob(ws1, dropped.bikes, at(1, 13)));
assert.equal(cancelled.charge, 0, 'cancelar no cobra');
const back = playerBike(cancelled.bikes)!;
assert.deepEqual([back.location, back.x, back.y, back.facing], [explanada.location, explanada.x, explanada.y, explanada.facing], 'cancelada, vuelve a donde estaba');
assert.ok(!cancelled.workshop.job && !workshopBikeBlocker(back, cancelled.workshop), 'cancelada, se monta');
no(cancelJob(cancelled.workshop, cancelled.bikes, at(1, 13)), /ninguna bici/, 'cancelar dos veces');

// 4 · Ciclo completo: dejar, aviso al móvil una vez al estar lista, pagar con saldo y recoger; el cobro tiene id fijo.
const again = ok(dropOff(cancelled.workshop, cancelled.bikes, 'mantenimiento', at(2, 18)));
assert.equal(again.job.readyAt, at(3, 11), 'mantenimiento a las 18:00: dos horas hoy y una mañana');
assert.equal(readyNotice(again.workshop, at(3, 10, 59)), null, 'aviso antes de tiempo');
const notice = readyNotice(again.workshop, at(3, 11))!;
assert.ok(notice && /lista/.test(notice.text) && /34,99/.test(notice.text), 'el aviso dice que está lista y lo que cuesta');
assert.equal(readyNotice(notice.workshop, at(3, 12)), null, 'el aviso sale dos veces');
no(cancelJob(notice.workshop, again.bikes, at(3, 12)), /Ya está reparada/, 'cancelar ya reparada');
no(pickUp(notice.workshop, again.bikes, 10, at(3, 12)), /34,99/, 'sin dinero');
no(pickUp(notice.workshop, again.bikes, 100, at(7, 12)), /lunes a sábado/, 'recoger en domingo');
const paid = ok(pickUp(notice.workshop, again.bikes, 100, at(3, 12)));
assert.equal(paid.charge, 34.99, 'cobra el precio del servicio');
assert.equal(paid.movementId, `workshop:${again.job.id}`, 'cobro con id fijo');
assert.deepEqual(paid.workshop, { v: 1, lastId: again.job.id }, 'el encargo se cierra');
assert.deepEqual([playerBike(paid.bikes)!.location, playerBike(paid.bikes)!.x], [explanada.location, explanada.x], 'recogida, vuelve a la explanada');
assert.equal(paid.bikes.list.filter((b) => b.owner === 'player').length, 1, 'una bici propia, ni dos ni cero');
no(pickUp(paid.workshop, paid.bikes, 100, at(3, 12)), /ninguna bici/, 'recoger dos veces');
// GameState.applyWorkshop no cobra dos veces el mismo id (el ledger lo guarda): se fija aquí que lo mira.
const gs = readFileSync(new URL('../src/state/GameState.ts', import.meta.url), 'utf8');
assert.match(gs, /applyWorkshop[\s\S]{0,400}this\._ledger\.some\(\(l\) => l\.movementId === o\.movementId\)/, 'applyWorkshop no comprueba el cobro en el ledger');
assert.match(readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8'), /state\.workshopReady\(\)[\s\S]{0,120}phone\.notice\('Taller Decathlon'/, 'sin aviso al móvil');

// 5 · Guardado: ida y vuelta exacta; lo roto se descarta; el precio sale siempre del servicio.
const snap = { ...createInitialState(), bikes: again.bikes, workshop: notice.workshop };
const info = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: snap }));
assert.equal(info.status, 'ok');
assert.deepEqual(info.status === 'ok' && info.state.workshop, notice.workshop, 'el taller no vuelve igual tras guardar');
assert.deepEqual(parseWorkshop('basura'), emptyWorkshop());
assert.deepEqual(parseWorkshop({ v: 1, job: { ...again.job, service: 'teletransporte' } }), emptyWorkshop(), 'servicio desconocido');
assert.equal(parseWorkshop({ v: 1, job: { ...again.job, price: 0.01 } }).job?.price, 34.99, 'una partida tocada cambia el precio');
assert.deepEqual(parseWorkshop({ v: 1, job: { ...again.job, from: { location: '', x: 1, y: 1, facing: 'up' } } }), emptyWorkshop(), 'sin sitio de vuelta');

// 6 · En la nave: el mostrador con su punto de servicio, el banco pisable, y el personal del taller con su horario.
const loc = DECATHLON_STORE;
const desk = loc.spots?.find((s) => s.workshop);
assert.ok(desk && loc.props.some((p) => p.kind === 'wks-counter' && p.tx === desk.tx && p.ty === desk.ty), 'el mostrador del taller sin su mueble');
assert.ok(isWalkable(loc, desk!.tx, desk!.ty + 1), 'no se llega al mostrador desde la recepción');
const bench = { tx: Math.floor(WORKSHOP.bench.x / TILE), ty: Math.floor((WORKSHOP.bench.y - 1) / TILE) };
assert.ok(isWalkable(loc, bench.tx, bench.ty), 'el banco de la bici cae dentro de un mueble');
const crew = DECATHLON_PROFILE.staff.filter((r) => r.points.some((p) => p.includes('_WKS_')));
assert.equal(crew.length, 3, 'recepción y dos mecánicos');
assert.ok(crew.every((r) => r.hours?.[0] === WORKSHOP.hours[0] && r.hours?.[1] === WORKSHOP.hours[1] && r.days?.join() === WORKSHOP.days.join()), 'el personal del taller fuera de su horario');
assert.ok(crew.every((r) => r.points.every((p) => loc.points![p])), 'un puesto del taller sin punto');
assert.ok(DECATHLON_PROFILE.visitors.some((v) => v.plan.some((s) => s.points.some((p) => p.includes('_WKS_CLIENT_')))), 'nadie viene al taller');

console.log(`check-workshop: OK · ${WORKSHOP_SERVICES.length} servicios, horario, dejar/avisar/pagar/recoger/cancelar, una sola bici, cobro único, guardado y sitio en la nave`);
