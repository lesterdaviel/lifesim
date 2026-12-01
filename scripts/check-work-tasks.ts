// WORK-02 · turno interactivo en Decathlon (systems/Jobs: openShift, tareas, finishShift) con fixtures, sin esperar una
// jornada real: `node scripts/check-work-tasks.ts`. GameState (Phaser) no carga en node: su closeShift sólo aplica el
// resultado de finishShift (el mismo que aquí); el recorrido con teclas se prueba en el navegador.
// Control positivo: si finishShift no quitara `open`, (F) cobra dos veces; si settle contara el turno abierto, (G) ve
// una falta; si parse no recortara lo colocado, (H) suma colocaciones; si place aceptara cualquier perchero, (C) pasa.
import assert from 'node:assert/strict';
import { getJob } from '../src/data/jobs.ts';
import { getGarment, getStore } from '../src/data/retail.ts';
import { DECATHLON_STORE } from '../src/data/decathlon.ts';
import { isWalkable } from '../src/systems/LocationSystem.ts';
import {
  answerRestock, clockInBlocker, finishShift, hire, nextRestock, openShift, parseJob, pickRestock, placeRestock, restockScore, scheduled, serveRunner,
  settle, shiftEnd, statusOf, work, type JobProgress,
} from '../src/systems/Jobs.ts';

const def = getJob('decathlon');
const tasks = def.tasks!;
const at = (day: number, h: number, m = 0): number => (day - 1) * 1440 + h * 60 + m;
const roundtrip = (p: JobProgress): JobProgress => parseJob(JSON.parse(JSON.stringify(p)))!;
const choice = def.situations[0].choices[1]; // score 0: el rendimiento sale de la asistencia y las tareas
let pass = 0;
const ok = (label: string): void => {
  pass++;
  console.log(`  ok ${label}`);
};
const step = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  assert.ok(r.ok, `paso rechazado: ${JSON.stringify(r)}`);
  return r as Extract<T, { ok: true }>;
};

// Un contrato y su primer día con turno.
const base = hire(def, 1);
let day = base.from;
while (!scheduled(base, day)) day++;
const start = def.levels[0].start;
const T0 = at(day, start, 0); // puntual

// (A) datos: tres productos del catálogo real, a percheros reales de la tienda y de su categoría; recogida y modelos.
{
  assert.equal(tasks.restock.length, 3);
  const store = getStore(tasks.store);
  for (const r of tasks.restock) {
    assert.ok(store.stock.some((s) => s.garment === r.garment), `${r.garment} no está en el catálogo de Decathlon`);
    const rack = DECATHLON_STORE.racks!.find((k) => k.name === r.rack);
    assert.ok(rack, `no hay perchero «${r.rack}»`);
    assert.ok(rack.categories.includes(getGarment(r.garment).category), `${r.garment} no es de la categoría de «${r.rack}»`);
    assert.ok(isWalkable(DECATHLON_STORE, rack.tx, rack.ty), `«${r.rack}» no se alcanza`);
  }
  const pickup = DECATHLON_STORE.spots!.find((s) => s.name === tasks.pickup);
  assert.ok(pickup?.job === 'decathlon', 'la recogida no es el fichaje');
  const shoes = store.stock.map((s) => getGarment(s.garment)).filter((g) => g.category === 'zapatillas');
  assert.ok(shoes.some((g) => g.startRunning) && shoes.some((g) => !g.startRunning), 'el catálogo no tiene una zapatilla para empezar y otra que no');
  ok('A · tres productos reales a sus percheros alcanzables; recogida en el fichaje; dos modelos distinguibles');
}

// (B) fichar abre el turno: no se cobra ni se apunta todavía; no se ficha dos veces; no se hacen tareas sin turno.
const opened = openShift(base, T0, choice);
{
  assert.equal(clockInBlocker(base, T0, 100), null, 'no se puede fichar en un turno válido');
  assert.ok(opened.open && !opened.shifts[day], 'fichar cobra o apunta el turno');
  assert.equal(statusOf(opened, day, T0 + 300), 'open');
  assert.match(clockInBlocker(opened, T0 + 5, 100) ?? '', /Ya has fichado/);
  assert.equal(pickRestock(base).ok, false, 'se recoge sin turno');
  assert.equal(placeRestock(base, 'Zapatillas').ok, false, 'se coloca sin turno');
  assert.equal(serveRunner(base, 1).ok, false, 'se atiende sin turno');
  assert.deepEqual(opened.open!.tasks.restock.items, tasks.restock.map((r) => r.garment));
  ok('B · fichar abre el turno sin cobrar; sin turno no hay tareas');
}

// (C) reposición: aplazar, aceptar, recoger de una en una, colocar sólo en su perchero.
let full: JobProgress;
{
  const later = step(answerRestock(opened, false)).progress;
  assert.equal(later.open!.tasks.restock.status, 'later');
  assert.equal(pickRestock(later).ok, false, 'aplazada se puede recoger');
  let p = step(answerRestock(later, true)).progress;
  assert.equal(step(answerRestock(p, false)).progress.open!.tasks.restock.status, 'active', 'aplazar deshace la aceptada');
  for (const r of tasks.restock) {
    assert.equal(placeRestock(p, r.rack).ok, false, 'se coloca sin haber recogido');
    p = step(pickRestock(p)).progress;
    assert.equal(p.open!.tasks.restock.holding, r.garment, 'no se recoge el siguiente de la lista');
    assert.equal(pickRestock(p).ok, false, 'se recogen dos a la vez');
    const wrong = tasks.restock.find((x) => x.rack !== r.rack)!.rack;
    const bad = placeRestock(p, wrong);
    assert.ok(!bad.ok && /no va aquí/.test(bad.reason), 'se coloca en un perchero equivocado');
    p = step(placeRestock(p, r.rack)).progress;
  }
  assert.equal(nextRestock(p.open!), undefined);
  assert.equal(pickRestock(p).ok, false, 'se recoge un cuarto producto');
  full = p;
  ok('C · aplazar/aceptar; recogida de una en una; perchero equivocado rechazado; tres colocaciones exactas');
}

// (D) puntuación por lo colocado (recogido y no colocado no cuenta) y cliente de running.
{
  assert.deepEqual([0, 1, 2, 3].map(restockScore), [-1, 0, 0, 1]);
  const withPlaced = (n: number, holding = false): JobProgress => {
    let p = step(answerRestock(opened, true)).progress;
    for (let i = 0; i < n; i++) p = step(placeRestock(step(pickRestock(p)).progress, tasks.restock[i].rack)).progress;
    if (holding) p = step(pickRestock(p)).progress;
    return p;
  };
  const scoreOf = (p: JobProgress): number => finishShift(p, T0 + 60)!.progress.shifts[day].score;
  // Puntual (+1) + decisión (0) + reposición + cliente sin atender (0).
  assert.deepEqual([0, 1, 2, 3].map((n) => scoreOf(withPlaced(n))), [0, 1, 1, 2], 'la reposición no puntúa −1/0/0/+1');
  assert.equal(scoreOf(withPlaced(2, true)), 1, 'lo recogido y no colocado cuenta');
  assert.equal(scoreOf(opened), 0, 'sin aceptar la reposición no cuenta como 0 colocados (−1)');
  const runner = (s: number): number => scoreOf(step(serveRunner(full, s)).progress);
  assert.deepEqual([1, 0, -1].map(runner), [3, 2, 1], 'el cliente no suma +1 / 0 / −1');
  const served = step(serveRunner(full, 1)).progress;
  assert.equal(serveRunner(served, -1).ok, false, 'se atiende dos veces al cliente');
  assert.equal(serveRunner(roundtrip(served), -1).ok, false, 'recargar permite atenderlo otra vez');
  ok('D · 0/1/2/3 colocados → −1/0/0/+1; cliente +1/0/−1 una vez; combinación sumada');
}

// (E) evaluación combinada en el registro real del turno; el sueldo y el tiempo son los de siempre.
{
  const served = step(serveRunner(full, 1)).progress;
  const now = T0 + 90;
  const out = finishShift(served, now)!;
  const plain = work(base, T0, choice);
  assert.equal(out.money, plain.money, 'las tareas cambian el sueldo');
  assert.equal(out.progress.shifts[day].score, plain.progress.shifts[day].score + 2, 'las tareas no suman al rendimiento del turno');
  assert.equal(out.progress.shifts[day].result, 'done');
  assert.equal(out.minutes, shiftEnd(base, day) - now, 'no pasa el tiempo hasta la salida');
  assert.equal(out.progress.open, undefined);
  ok('E · tareas en el rendimiento del turno; sueldo y salida sin cambios');
}

// (F) sin cobros dobles: cerrar dos veces, recargar tras cobrar, fichar otra vez el mismo día.
{
  const out = finishShift(full, T0 + 30)!;
  assert.equal(finishShift(out.progress, T0 + 31), null, 'se cierra dos veces');
  const back = roundtrip(out.progress);
  assert.equal(back.open, undefined);
  assert.equal(finishShift(back, T0 + 40), null, 'recargar tras cobrar permite cobrar otra vez');
  assert.match(clockInBlocker(back, T0 + 40, 100) ?? '', /ya está hecho/);
  // Un guardado con el turno abierto y ya cobrado (tocado a mano) no vuelve a abrirlo.
  const forged = { ...JSON.parse(JSON.stringify(out.progress)), open: JSON.parse(JSON.stringify(full.open)) };
  assert.equal(parseJob(forged)!.open, undefined, 'un turno cobrado vuelve abierto');
  ok('F · un cobro por turno: cerrar, recargar o fichar de nuevo no repiten');
}

// (G) turno abierto: no es falta aunque pase el margen; se puede terminar incompleto; tarde se paga lo trabajado.
{
  const late = settle(opened, at(day + 1, 0));
  assert.equal(late.missed.length, 0, 'el turno abierto cuenta como falta');
  assert.ok(late.progress.open, 'repasar el calendario cierra el turno sin cobrar');
  const incomplete = finishShift(opened, shiftEnd(base, day) + 30)!;
  assert.equal(incomplete.minutes, 0, 'pasada la salida, aún pasa tiempo');
  assert.equal(incomplete.progress.shifts[day].result, 'done');
  const lateAt = at(day, start, def.grace + 20);
  const lateOut = finishShift(openShift(base, lateAt, choice), lateAt + 10)!;
  assert.equal(lateOut.late, true);
  assert.equal(lateOut.money, work(base, lateAt, choice).money, 'tarde no se paga lo trabajado como siempre');
  assert.equal(lateOut.progress.shifts[day].result, 'late');
  ok('G · sin falta con el turno abierto; terminar incompleto; llegar tarde con sus reglas');
}

// (H) recargar a mitad: lo asignado, lo que llevas y lo colocado vuelven; nada se duplica ni se inventa.
{
  let p = step(answerRestock(opened, true)).progress;
  p = step(placeRestock(step(pickRestock(p)).progress, tasks.restock[0].rack)).progress;
  p = step(pickRestock(p)).progress;
  const back = roundtrip(p);
  assert.deepEqual(back.open, p.open, 'el turno abierto no vuelve igual');
  const dup = JSON.parse(JSON.stringify(p));
  dup.open.tasks.restock.placed = [tasks.restock[0].garment, tasks.restock[0].garment, 'inventado'];
  assert.deepEqual(parseJob(dup)!.open!.tasks.restock.placed, [tasks.restock[0].garment], 'recargar duplica o inventa colocaciones');
  ok('H · recarga a mitad: progreso parcial intacto, sin duplicados');
}

// (I) otro día: tareas nuevas, sin arrastrar lo de ayer; sin `open` en empleos sin tareas.
{
  const d1 = finishShift(full, T0 + 30)!.progress;
  let day2 = day + 1;
  while (!scheduled(d1, day2)) day2++;
  const next = openShift(d1, at(day2, start), choice);
  assert.deepEqual(next.open!.tasks.restock.placed, []);
  assert.equal(next.open!.tasks.runner.done, false);
  const out2 = finishShift(next, at(day2, start, 30))!;
  assert.ok(out2.progress.shifts[day] && out2.progress.shifts[day2], 'el segundo turno pisa el primero');
  assert.equal(getJob('atalaya').tasks, undefined, 'otro empleo cambia su fichaje');
  ok('I · días distintos, cada uno con sus tareas y su cobro');
}

console.log(`check-work-tasks: ${pass} bloques OK`);
