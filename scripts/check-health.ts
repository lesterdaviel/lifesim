// HEALTH-01 · salud del jugador (systems/Health.ts y su guardado en SaveSystem). `node scripts/check-health.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAVE_VERSION } from '../src/config/constants.ts';
import { createInitialState, inspectRaw } from '../src/systems/SaveSystem.ts';
import {
  HEALTH, HEALTH_TEXT, canExercise, healthModifiers, healthStatus, onExerciseStarted, onFoodConsumed, onSleepCompleted, parseHealth,
  payWithHealth, processDay, processElapsed, settleHealth, setHealth, startHealth, thresholdWarnings, treatAtHospital, type HealthState,
} from '../src/systems/Health.ts';
import { eat, parseNeeds, settleNeeds, startNeeds, type NeedsState } from '../src/systems/Needs.ts';

// Cuerpo de un método por su firma (hasta la siguiente declaración con la misma sangría), para las comprobaciones de cableado.
const read = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const WORLD = read('scenes/WorldScene.ts');
const MENUS = read('scenes/Menus.ts');
const GS = read('state/GameState.ts');
const method = (src: string, sig: string): string => {
  const i = src.indexOf(`\n  ${sig}`) >= 0 ? src.indexOf(`\n  ${sig}`) : src.indexOf(`\n  private ${sig}`);
  assert.ok(i >= 0, `no encuentro ${sig}`);
  const end = src.indexOf('\n  }\n', i);
  return src.slice(i, end);
};

const D = 5;
const at = (v: number, extra: Partial<HealthState> = {}): HealthState => ({ ...startHealth(D - 1), value: v, ...extra });
const awake = { energyZero: true, asleep: false };
const save = (state: object) => inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state }));

// A1 · partida antigua: sin clave carga sin ella; GameState usa parseHealth(undefined) = 100 y hoy no penaliza.
{
  const base = createInitialState();
  const old = save(base);
  assert.ok(old.status === 'ok' && !('health' in old.state), 'A1: una partida antigua inventa salud');
  const h = parseHealth(undefined, D);
  assert.equal(h.value, 100);
  assert.equal(h.lastProcessedHealthDay, D, 'A1: el primer día parcial penaliza');
  const firstNight = settleHealth(h, (D - 1) * 1440 + 600, D * 1440 + 60, { energyZero: false, asleep: false });
  assert.equal(firstNight.next, 100, 'A1: penaliza el día en que se cargó');
  assert.equal(firstNight.state.sleepMinutesToday, 0, 'A1: los contadores del primer día no se reinician');
  assert.equal(thresholdWarnings(100, h.value), null, 'A1/A8: aviso al cargar');
}

// A2 · 0 válido y persistente; basura saneada.
{
  const base = createInitialState();
  const zero = save({ ...base, health: at(0) });
  assert.ok(zero.status === 'ok' && zero.state.health?.value === 0, 'A2: 0 no sobrevive al guardado');
  assert.equal(parseHealth({ value: 0 }, D).value, 0, 'A2: 0 se toma por falta de valor');
  assert.equal(parseHealth({ value: NaN }, D).value, 100);
  assert.equal(parseHealth({ value: -5 }, D).value, 0);
  assert.equal(parseHealth({ value: 150 }, D).value, 100);
  assert.equal(parseHealth({ value: '50' }, D).value, 100, 'A2: una cadena pasa por número');
  const round = save({ ...base, health: at(42, { injury: { type: 'exercise', at: 99 }, hasEatenToday: true }) });
  assert.ok(round.status === 'ok');
  assert.deepEqual(round.status === 'ok' && round.state.health, at(42, { injury: { type: 'exercise', at: 99 }, hasEatenToday: true }));
}

// A3 · estados, modificadores sin acumular, tope de energía.
{
  assert.deepEqual([100, 70, 69, 40, 39, 1, 0].map(healthStatus), ['healthy', 'healthy', 'weak', 'weak', 'critical', 'critical', 'unconscious']);
  assert.deepEqual(healthModifiers(80), { speed: 1, salary: 1, energyMax: 100 });
  assert.deepEqual(healthModifiers(50), { speed: 0.9, salary: 0.9, energyMax: 100 });
  assert.deepEqual(healthModifiers(20), { speed: 0.7, salary: 0.9, energyMax: 50 }, 'A3: crítico acumula los de debilitado');
  // GameState recorta la energía a min(valor, energyMax) y no rellena al subir: el tope sólo es un máximo.
  assert.equal(Math.min(90, healthModifiers(20).energyMax), 50);
  assert.equal(Math.min(30, healthModifiers(80).energyMax), 30, 'A3: subir la salud rellena energía');
}

// A4 · agotamiento con el resto entre llamadas; dormir no agota.
{
  assert.equal(processElapsed(at(80), 59, awake).next, 80);
  assert.equal(processElapsed(at(80), 60, awake).next, 79);
  assert.equal(processElapsed(at(80), 180, awake).next, 77);
  const a = processElapsed(at(80), 30, awake);
  const b = processElapsed(a.state, 30, awake);
  assert.equal(b.next, 79, 'A4: se pierde el resto entre llamadas');
  assert.equal(processElapsed(at(80), 600, { energyZero: true, asleep: true }).next, 80, 'A4: dormir agota');
  assert.equal(processElapsed(a.state, 30, { energyZero: false, asleep: false }).state.exhaustedAwakeMinutes, 0, 'A4: con energía, el resto sigue');
}

// A5 · hábitos, una vez por día, saltos largos y medianoche.
{
  const fed = (s: HealthState) => onFoodConsumed(s, 10);
  assert.equal(processDay(fed(at(80, { sleepMinutesToday: 299 })), D).next, 79);
  assert.equal(processDay(fed(at(80, { sleepMinutesToday: 300 })), D).next, 80);
  assert.equal(processDay(at(80, { sleepMinutesToday: 300 }), D).next, 79, 'A5: no comer');
  assert.equal(processDay(at(80), D).next, 78, 'A5: ambos −2');
  assert.equal(onFoodConsumed(at(80), 0).hasEatenToday, false, 'A5: comprar o beber sin puntos cuenta');
  const once = processDay(at(80), D);
  assert.equal(processDay(once.state, D).next, once.next, 'A5: el mismo día dos veces');
  assert.equal(once.state.sleepMinutesToday + Number(once.state.hasEatenToday), 0, 'A5: contadores sin reiniciar');
  // 3 días cerrados de golpe (de D a D+3): 3 cierres de −2.
  const jump = settleHealth(at(80), (D - 1) * 1440 + 600, (D + 2) * 1440 + 600, { energyZero: false, asleep: false });
  assert.equal(jump.next, 74);
  assert.equal(jump.state.lastProcessedHealthDay, D + 2);
  assert.equal(settleHealth(jump.state, (D + 2) * 1440 + 600, (D + 2) * 1440 + 700, { energyZero: false, asleep: false }).next, 74);
  // Medianoche: el agotamiento de 23:30 a 00:30 se reparte, y el cierre cae entre medias con lo comido y dormido.
  const ok = at(80, { sleepMinutesToday: 480, hasEatenToday: true });
  const mid = settleHealth(ok, D * 1440 - 30, D * 1440 + 30, awake);
  assert.equal(mid.next, 79, 'A5: la partición en medianoche pierde el agotamiento');
  assert.equal(mid.state.lastProcessedHealthDay, D);
  // Una noche de 23:00 a 07:00 cuenta para el día en que empezó.
  const night = settleHealth(at(80, { hasEatenToday: true }), D * 1440 - 60, D * 1440 + 420, { energyZero: false, asleep: true });
  assert.equal(night.next, 80, 'A5: la noche partida penaliza');
}

// A6 · sueño reparador.
{
  const s = onSleepCompleted(at(80), 480, D);
  assert.equal(s.next, 82);
  assert.equal(onSleepCompleted(s.state, 480, D).next, 82, 'A6: +2 dos veces el mismo día');
  assert.equal(onSleepCompleted(s.state, 480, D + 1).next, 84);
  assert.equal(onSleepCompleted(at(99), 600, D).next, 100, 'A6: sin tope');
  assert.equal(onSleepCompleted(at(80), 479, D).next, 80);
  // La siesta (nap) sólo suma minutos: GameState no llama a onSleepCompleted para ella.
  assert.equal(processElapsed(at(80), 60, { energyZero: false, asleep: true }).state.sleepMinutesToday, 60);
}

// A7 · lesión y bloqueo.
{
  let calls = 0;
  const rng = (v: number) => () => { calls++; return v; };
  assert.equal(onExerciseStarted(at(90), 10, rng(0.09), 1).next, 60);
  assert.equal(onExerciseStarted(at(30), 10, rng(0.09), 1).next, 30);
  assert.equal(onExerciseStarted(at(30), 10, rng(0.09), 1).injured, true);
  calls = 0;
  assert.equal(onExerciseStarted(at(90), 20, rng(0), 1).injured, false);
  assert.equal(calls, 0, 'A7: con energía 20 hay sorteo');
  calls = 0;
  assert.equal(onExerciseStarted(at(90), 10, rng(0.10), 1).injured, false);
  assert.equal(calls, 1, 'A7: más de un sorteo');
  const hurt = onExerciseStarted(at(90), 10, rng(0.01), 1);
  assert.deepEqual(hurt.state.injury, { type: 'exercise', at: 1 });
  assert.equal(onExerciseStarted(hurt.state, 10, rng(0.01), 2).injured, false, 'A7: la misma lesión se acumula');
  assert.deepEqual(canExercise(39), { ok: false, reason: 'Estoy demasiado débil. Necesito recuperarme' });
  assert.deepEqual(canExercise(0), { ok: false, reason: HEALTH_TEXT.tooWeak });
  assert.deepEqual(canExercise(30), { ok: false, reason: HEALTH_TEXT.tooWeak });
  assert.deepEqual(canExercise(40), { ok: true });
  // F2: todas las entradas de ejercicio del mundo consultan el bloqueo; el combate, además, el sorteo de lesión.
  for (const fn of ['startSpar(', 'startCourt(', 'startPitch(', 'openTraining(', 'signUpFight(']) {
    const body = method(WORLD, fn);
    assert.match(body, /exerciseBlocker\(\)/, `A7: ${fn} no consulta exerciseBlocker`);
  }
  assert.match(method(WORLD, 'startSpar('), /exerciseStarted\(Math\.random\)/, 'A7: el combate no sortea la lesión');
}

// A8 · avisos de umbral.
{
  assert.deepEqual(thresholdWarnings(70, 69), HEALTH_TEXT.weak);
  assert.equal(HEALTH_TEXT.weak.title, 'Cuida tu salud');
  assert.equal(HEALTH_TEXT.critical.body, 'Tu estado físico es preocupante. Evita esfuerzos y acude al hospital.');
  assert.equal(thresholdWarnings(69, 68), null, 'A8: se repite dentro de la franja');
  assert.deepEqual(thresholdWarnings(40, 39), HEALTH_TEXT.critical);
  assert.equal(thresholdWarnings(39, 1), null);
  assert.equal(thresholdWarnings(1, 0), null);
  assert.equal(thresholdWarnings(69, 70), null);
  assert.deepEqual(thresholdWarnings(70, 69), HEALTH_TEXT.weak, 'A8: sin rearme al volver a 70');
  assert.deepEqual(thresholdWarnings(80, 30), HEALTH_TEXT.critical, 'A8: prioridad del más grave');
  assert.deepEqual(setHealth(at(70), 69).next, 69);
}

// A9 · salario: sólo el sueldo real con el modificador.
{
  assert.equal(payWithHealth(50, 80), 50);
  assert.equal(payWithHealth(50, 50), 45);
  assert.equal(payWithHealth(0, 20), 0);
  assert.equal(payWithHealth(100, 50), 90, 'A9: debilitado cobra el 90 %');
  assert.equal(payWithHealth(100, 20), 90, 'A9: crítico cobra el 90 %');
  // F1: las tres rutas de sueldo de trabajo pasan por GameState.healthPay.
  assert.match(method(GS, 'closeShift('), /this\.healthPay\(out\.money\)/, 'A9: closeShift sin modificador');
  assert.match(method(MENUS, 'private clockIn('), /state\.healthPay\(out\.money\)/, 'A9: Menus.clockIn sin modificador');
  assert.match(method(MENUS, 'private run('), /state\.healthPay\(base\.money\)/, 'A9: el turno suelto sin modificador');
}

// A10 · la lesión de VEH-HIT-01 y la salud conviven en el guardado.
{
  const base = createInitialState();
  const both = save({ ...base, health: at(65), injury: { id: 'h1', severity: 'leve', at: 10, until: 100 } });
  assert.ok(both.status === 'ok' && both.state.health?.value === 65);
}

// HEALTH-02 · A11 · la consulta del hospital trata: cura la lesión y sube a saludable; sana y sin lesión, nada.
{
  const hurt = treatAtHospital(at(35, { injury: { type: 'exercise', at: 5 } }));
  assert.ok(hurt.treated && hurt.next === HEALTH.healthy && hurt.state.injury === undefined, 'A11: la consulta no trata');
  const injuredButFine = treatAtHospital(at(85, { injury: { type: 'exercise', at: 5 } }));
  assert.ok(injuredButFine.treated && injuredButFine.next === 85 && injuredButFine.state.injury === undefined, 'A11: baja la salud o deja la lesión');
  const fine = treatAtHospital(at(90));
  assert.ok(!fine.treated && fine.next === 90, 'A11: trata a quien está bien');
  // Tratado, ya no hay nada que tratar: dos consultas no suman (y Hospital.attend sólo deja una al día).
  assert.ok(!treatAtHospital(hurt.state).treated, 'A11: el tratamiento se repite');
  // Tras la lesión curada, entrenar agotado vuelve a poder lesionar (antes la lesión no caducaba nunca).
  assert.ok(onExerciseStarted(hurt.state, 5, () => 0, 99).injured, 'A11: la lesión curada sigue protegiendo');
  const doctor = method(MENUS, 'private openHospitalDoctor(');
  assert.match(doctor, /attendHospital\([\s\S]*advanceMinutes[\s\S]*hospitalTreatment\(\)/, 'A11: la consulta no aplica el tratamiento tras la revisión');
  assert.match(method(GS, 'hospitalTreatment('), /treatAtHospital\(this\._health\)[\s\S]*applyHealth/, 'A11: el tratamiento no pasa por applyHealth');
  // La Bolsa enseña la salud del estado (antes sólo se sabía por los avisos).
  assert.match(MENUS, /label: `Salud \$\{Math\.round\(state\.healthValue\)\}/, 'A11: la Bolsa no enseña la salud');
}

// HEALTH-02 · A12 · siete días de tres rutinas con el mismo orden que GameState.setClock (hambre, luego salud) y lo que
// hacen las actividades (Menus.run: energía, reloj dormido, sueño completado, comida).
{
  interface Sim { abs: number; h: HealthState; n: NeedsState; energy: number; warned: string[]; min: number; max: number }
  const DAY = 1440;
  const fresh = (): Sim => ({ abs: 7 * 60, h: startHealth(1), n: startNeeds(7 * 60), energy: 80, warned: [], min: 100, max: 0 });
  const clampE = (s: Sim, e: number): number => Math.max(0, Math.min(healthModifiers(s.h.value).energyMax, e));
  const track = (s: Sim, prev: number): void => {
    const w = thresholdWarnings(prev, s.h.value);
    if (w) s.warned.push(w.title);
    s.min = Math.min(s.min, s.h.value, s.n.hunger, s.energy);
    s.max = Math.max(s.max, s.h.value, s.n.hunger, s.energy);
    s.energy = clampE(s, s.energy);
  };
  /** El reloj avanza `minutes` en saltos de `step` (1 = frame a frame; un número grande = un salto). */
  const pass = (s: Sim, minutes: number, step = minutes, asleep = false): void => {
    for (let done = 0; done < minutes; ) {
      const d = Math.min(step, minutes - done);
      const prev = s.h.value;
      s.n = settleNeeds(s.n, s.abs + d);
      s.h = settleHealth(s.h, s.abs, s.abs + d, { energyZero: s.energy <= 0, asleep }).state;
      s.abs += d;
      done += d;
      track(s, prev);
    }
  };
  const sleep = (s: Sim, minutes: number): void => {
    s.energy = clampE(s, s.energy + 70);
    pass(s, minutes, minutes, true);
    const prev = s.h.value;
    s.h = onSleepCompleted(s.h, minutes, Math.floor(s.abs / DAY) + 1).state;
    track(s, prev);
  };
  const meal = (s: Sim): void => {
    s.n = eat(s.n, 40);
    s.h = onFoodConsumed(s.h, 40);
    s.energy = clampE(s, s.energy + 10);
  };
  const work = (s: Sim, minutes: number, cost: number, step?: number): void => {
    s.energy = clampE(s, s.energy - cost);
    pass(s, minutes, step);
  };
  /** Hasta la hora `hh` del día en curso (o del siguiente si ya ha pasado). */
  const until = (s: Sim, hh: number, step?: number): void => {
    const target = Math.floor(s.abs / DAY) * DAY + hh * 60;
    pass(s, (target > s.abs ? target : target + DAY) - s.abs, step);
  };

  // Saludable: tres comidas, ocho horas de trabajo, a la cama a las 23 y ocho horas de sueño.
  const healthy = fresh();
  for (let d = 0; d < 7; d++) {
    meal(healthy); work(healthy, 240, 20); meal(healthy); work(healthy, 240, 20); until(healthy, 21); meal(healthy); until(healthy, 23); sleep(healthy, 480);
  }
  assert.equal(healthy.h.value, 100, 'A12: la rutina sana pierde salud');
  assert.deepEqual(healthy.warned, [], 'A12: la rutina sana da avisos');
  assert.ok(healthy.min >= 0 && healthy.max <= 100, 'A12: valores fuera de rango');

  // Sedentaria: se levanta a las 10, una comida, sofá y seis horas de sueño (no repara, pero llega a las cinco).
  const sedentary = fresh();
  until(sedentary, 10);
  for (let d = 0; d < 7; d++) { meal(sedentary); until(sedentary, 2); sleep(sedentary, 360); until(sedentary, 10); }
  assert.equal(sedentary.h.value, 100, 'A12: seis horas y una comida al día quitan salud');

  // Exigente: cuatro horas de sueño, sin comer y despierto con la energía a cero buena parte del día.
  const run = (step: number, roundTrip = false): Sim => {
    let s = fresh();
    for (let d = 0; d < 7; d++) {
      work(s, 600, 100, step); until(s, 3, step); sleep(s, 240);
      if (roundTrip && d === 3) {
        // Guardar y cargar a mitad de semana: lo cargado sigue igual que si no se hubiera guardado.
        const raw = JSON.parse(JSON.stringify({ h: s.h, n: s.n }));
        s = { ...s, h: parseHealth(raw.h, Math.floor(s.abs / DAY) + 1), n: parseNeeds(raw.n, s.abs, s.energy) };
      }
    }
    return s;
  };
  const hard = run(60);
  assert.ok(hard.h.value < HEALTH.weak, `A12: la rutina exigente no castiga (${hard.h.value})`);
  assert.deepEqual(hard.warned, [HEALTH_TEXT.weak.title, HEALTH_TEXT.critical.title], `A12: avisos repetidos o de menos: ${hard.warned.join(' · ')}`);
  assert.ok(hard.min >= 0 && hard.max <= 100, 'A12: valores fuera de rango');
  assert.ok(hard.energy <= healthModifiers(hard.h.value).energyMax, 'A12: energía por encima del tope de la salud');
  // Lo mismo frame a frame (pasos de un minuto) que a saltos de una hora o de golpe, y tras guardar y cargar.
  for (const other of [run(1), run(100_000), run(60, true)]) {
    assert.deepEqual([other.h.value, other.n.hunger, other.h.exhaustedAwakeMinutes], [hard.h.value, hard.n.hunger, hard.h.exhaustedAwakeMinutes], 'A12: el resultado depende del tamaño del paso o del guardado');
  }
  // Y de ahí, al hospital: vuelve a saludable una vez.
  const cured = treatAtHospital(hard.h);
  assert.ok(cured.treated && cured.next === HEALTH.healthy && !treatAtHospital(cured.state).treated, 'A12: el hospital no saca de crítico o trata dos veces');
  console.log(`check-health: 7 días · sana ${healthy.h.value} · sedentaria ${sedentary.h.value} · exigente ${hard.h.value} (${hard.warned.join(', ')}) → hospital ${cured.next}`);
}

console.log('check-health: OK');
