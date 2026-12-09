// HEALTH-01 · salud del jugador (0–100), pura y sin Phaser: estado, modificadores, hábitos diarios, agotamiento,
// sueño reparador, lesión por sobreesfuerzo y avisos de umbral. GameState la guarda y la avanza con el reloj.

export const HEALTH = {
  max: 100,
  /** Umbrales inferiores de cada estado: saludable ≥70, debilitado ≥40, crítico ≥1, inconsciente 0. */
  healthy: 70,
  weak: 40,
  critical: 1,
  speed: { healthy: 1, weak: 0.9, critical: 0.7, unconscious: 0.7 },
  salary: { healthy: 1, weak: 0.9, critical: 0.9, unconscious: 0.9 },
  energyMax: { healthy: 100, weak: 100, critical: 50, unconscious: 50 },
  /** Minutos de sueño al día para no perder salud. */
  sleepGood: 300,
  /** Un sueño de al menos estos minutos recupera `sleepGain`, una vez por día. */
  sleepRestorative: 480,
  sleepGain: 2,
  /** Despierto con energía 0: −1 por cada tramo entero. */
  exhaustionEvery: 60,
  /** Entrenar con menos energía que esto sortea una lesión con esta probabilidad; la lesión deja la salud en `injuryCap`. */
  injuryEnergy: 20,
  injuryChance: 0.1,
  injuryCap: 60,
  /**
   * BUG-010 · Ayuno: con el hambre a 0 durante más de `zeroGrace` min seguidos (Needs.zeroSince), −1 por cada
   * `starvationEvery` min, dormido o despierto. En los mismos minutos no se suma el agotamiento. Comer lo corta.
   */
  zeroGrace: 12 * 60,
  starvationEvery: 60,
  /**
   * BUG-010 · por debajo de `hungerLow` el cuerpo rinde menos, en proporción, hasta `starving` con el hambre a 0. Se toma
   * el mínimo con los modificadores de la salud: nunca se multiplican.
   */
  hungerLow: 20,
  starving: { speed: 0.9, salary: 0.9, energyMax: 60 },
  /**
   * SLEEP-01 · La cama (sueño largo) pide necesidad: energía por debajo de `needEnergy` o `needAwake` min despierto desde
   * el último sueño largo. La siesta, si no estás descansado del todo. Recuperan con rendimientos decrecientes.
   */
  sleep: { needEnergy: 60, needAwake: 14 * 60, fullAwake: 16 * 60, minFactor: 0.4, napMaxEnergy: 90, napRested: 70 },
} as const;

export type HealthStatus = 'healthy' | 'weak' | 'critical' | 'unconscious';
/** HEALTH-02 · cómo se lee cada estado en la Bolsa. */
export const HEALTH_STATUS_TEXT: Record<HealthStatus, string> = { healthy: 'bien', weak: 'débil', critical: 'crítica', unconscious: 'sin fuerzas' };

export interface HealthState {
  value: number;
  injury?: { type: 'exercise' | 'vehicle'; at: number };
  sleepMinutesToday: number;
  hasEatenToday: boolean;
  exhaustedAwakeMinutes: number;
  /** Último día cerrado (hábitos aplicados). El día en que empieza a contar no penaliza. */
  lastProcessedHealthDay: number;
  /** Día del último +2 por sueño reparador. */
  lastRecoveryDay: number;
  /** BUG-010 · hoy ya ha restado el ayuno: el cierre del día no cobra además el «no comió». */
  starvedToday?: boolean;
  /** BUG-010 · resto de ayuno (< starvationEvery) aún sin descontar; comer lo pone a 0. */
  starvedMinutes?: number;
  /** SLEEP-01 · minuto absoluto en que acabó el último sueño en la cama; sin dato, como si hiciera mucho. */
  lastSleepEnd?: number;
}

export interface HealthChange {
  state: HealthState;
  prev: number;
  next: number;
}

export interface Notice {
  title: string;
  body: string;
}

export const HEALTH_TEXT = {
  weak: { title: 'Cuida tu salud', body: 'Tu estado físico está empeorando. Descansa y cuida tu alimentación.' },
  critical: { title: 'Estado de salud crítico', body: 'Tu estado físico es preocupante. Evita esfuerzos y acude al hospital.' },
  injury: { title: 'Lesión por sobreesfuerzo', body: 'Te has lesionado al entrenar sin suficiente energía. Necesitas atención médica.' },
  tooWeak: 'Estoy demasiado débil. Necesito recuperarme',
  /** HEALTH-02 · lo que dice la médica tras tratarte (treatAtHospital). */
  treated: 'Le he tratado y le dejo en observación un rato. Ya está mejor; descanse y coma bien estos días.',
} as const;

const clampValue = (n: number): number => Math.min(HEALTH.max, Math.max(0, n));
const finite = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

export function startHealth(day: number): HealthState {
  return { value: HEALTH.max, sleepMinutesToday: 0, hasEatenToday: false, exhaustedAwakeMinutes: 0, lastProcessedHealthDay: day, lastRecoveryDay: 0 };
}

/** Sin clave (partida anterior): 100 y el día actual sin penalizar. Valores no numéricos, al defecto; fuera de rango, recortados. */
export function parseHealth(raw: unknown, day: number): HealthState {
  const base = startHealth(day);
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return base;
  const r = raw as Record<string, unknown>;
  const inj = r.injury as { type?: unknown; at?: unknown } | undefined;
  const type = inj?.type === 'exercise' || inj?.type === 'vehicle' ? inj.type : undefined;
  const injury: HealthState['injury'] = type && Number.isFinite(inj?.at) ? { type, at: inj?.at as number } : undefined;
  return {
    value: clampValue(finite(r.value, base.value)),
    ...(injury ? { injury } : {}),
    sleepMinutesToday: Math.max(0, finite(r.sleepMinutesToday, 0)),
    hasEatenToday: r.hasEatenToday === true,
    exhaustedAwakeMinutes: Math.max(0, finite(r.exhaustedAwakeMinutes, 0)),
    lastProcessedHealthDay: finite(r.lastProcessedHealthDay, base.lastProcessedHealthDay),
    lastRecoveryDay: finite(r.lastRecoveryDay, 0),
    ...(r.starvedToday === true ? { starvedToday: true } : {}),
    ...(finite(r.starvedMinutes, 0) > 0 ? { starvedMinutes: Math.min(HEALTH.starvationEvery - 1, finite(r.starvedMinutes, 0)) } : {}),
    ...(Number.isFinite(r.lastSleepEnd) ? { lastSleepEnd: r.lastSleepEnd as number } : {}),
  };
}

export function healthStatus(value: number): HealthStatus {
  if (value >= HEALTH.healthy) return 'healthy';
  if (value >= HEALTH.weak) return 'weak';
  if (value >= HEALTH.critical) return 'critical';
  return 'unconscious';
}

/**
 * BUG-010 · `hunger` (0–100): por debajo de HEALTH.hungerLow, en proporción hasta HEALTH.starving con el hambre a 0.
 * El mínimo de cada modificador con los de la salud; nunca se multiplican.
 */
export function healthModifiers(value: number, hunger = 100): { speed: number; salary: number; energyMax: number } {
  const s = healthStatus(value);
  const k = Math.min(1, Math.max(0, (HEALTH.hungerLow - hunger) / HEALTH.hungerLow));
  const h = HEALTH.starving;
  const f = { speed: 1 - (1 - h.speed) * k, salary: 1 - (1 - h.salary) * k, energyMax: Math.round(100 - (100 - h.energyMax) * k) };
  return { speed: Math.min(HEALTH.speed[s], f.speed), salary: Math.min(HEALTH.salary[s], f.salary), energyMax: Math.min(HEALTH.energyMax[s], f.energyMax) };
}

/** El sueldo real de un turno con el modificador de la salud (y del hambre), a céntimos. */
export const payWithHealth = (money: number, value: number, hunger = 100): number => Math.round(money * healthModifiers(value, hunger).salary * 100) / 100;

export function setHealth(state: HealthState, value: number): HealthChange {
  const next = clampValue(finite(value, state.value));
  return { state: next === state.value ? state : { ...state, value: next }, prev: state.value, next };
}

export const applyDamage = (state: HealthState, amount: number): HealthChange => setHealth(state, state.value - Math.max(0, amount));
export const heal = (state: HealthState, amount: number): HealthChange => setHealth(state, state.value + Math.max(0, amount));

/** Minutos que pasan: dormido suman sueño (y no agotan); despierto con energía 0, −1 por cada 60 min con el resto guardado. */
export function processElapsed(state: HealthState, minutes: number, opts: { energyZero: boolean; asleep: boolean }): HealthChange {
  if (!(minutes > 0)) return { state, prev: state.value, next: state.value };
  if (opts.asleep) return { state: { ...state, sleepMinutesToday: state.sleepMinutesToday + minutes }, prev: state.value, next: state.value };
  if (!opts.energyZero) {
    const s = state.exhaustedAwakeMinutes === 0 ? state : { ...state, exhaustedAwakeMinutes: 0 };
    return { state: s, prev: state.value, next: state.value };
  }
  const total = state.exhaustedAwakeMinutes + minutes;
  const hits = Math.floor(total / HEALTH.exhaustionEvery);
  return applyDamage({ ...state, exhaustedAwakeMinutes: total - hits * HEALTH.exhaustionEvery }, hits);
}

/**
 * Cierra el día `day` una vez: −1 si durmió poco, −1 si no comió (tope −2) y reinicia los contadores. Repetido, nada.
 * BUG-010 · si ese día ya restó el ayuno (hambre a 0), el «no comió» no se cobra otra vez.
 */
export function processDay(state: HealthState, day: number): HealthChange {
  if (day <= state.lastProcessedHealthDay) return { state, prev: state.value, next: state.value };
  const loss = Math.min(2, (state.sleepMinutesToday < HEALTH.sleepGood ? 1 : 0) + (state.hasEatenToday || state.starvedToday ? 0 : 1));
  return applyDamage(resetDay({ ...state, lastProcessedHealthDay: day }), loss);
}

/** Contadores del día a cero (el cierre, o el primer día que no penaliza). */
export const resetDay = (state: HealthState): HealthState => {
  const { starvedToday: _day, ...rest } = state;
  return { ...rest, sleepMinutesToday: 0, hasEatenToday: false };
};

/**
 * El reloj de `from` a `to` (minutos absolutos; el día d va de (d−1)·1440 a d·1440): parte el intervalo en cada medianoche
 * y cierra cada día una vez, también en saltos de varios días. Dormido, el sueño cuenta para el día en que se empezó.
 */
export function settleHealth(
  state: HealthState, from: number, to: number, opts: { energyZero: boolean; asleep: boolean; hungerZeroSince?: number },
): HealthChange {
  const prev = state.value;
  if (!(to > from)) return { state, prev, next: prev };
  // BUG-010 · ayuno: con el hambre a 0 desde `hungerZeroSince`, pasado zeroGrace cada minuto cuenta, dormido o no.
  const fast = opts.hungerZeroSince === undefined ? Infinity : opts.hungerZeroSince + HEALTH.zeroGrace;
  let s: HealthState = opts.hungerZeroSince === undefined && state.starvedMinutes ? { ...state, starvedMinutes: 0 } : state;
  // Dormido: todo el sueño al día en que empezó (una noche de 23:00 a 07:00 son 480 min de ese día); sin agotamiento.
  if (opts.asleep) s = processElapsed(s, to - from, opts).state;
  for (let t = from; t < to; ) {
    const midnight = (Math.floor(t / 1440) + 1) * 1440;
    const end = Math.min(to, midnight);
    // El ayuno por tramos de día: lo que resta cuenta para el «no comió» de ese día (processDay).
    const starved = Math.max(0, end - Math.max(t, fast));
    if (starved > 0) {
      const total = (s.starvedMinutes ?? 0) + starved;
      const hits = Math.floor(total / HEALTH.starvationEvery);
      s = applyDamage({ ...s, starvedMinutes: total - hits * HEALTH.starvationEvery, ...(hits > 0 ? { starvedToday: true } : {}) }, hits).state;
    }
    // Sin duplicar: los minutos de ayuno no agotan además (el agotamiento cuenta sólo hasta `fast`).
    if (!opts.asleep) s = processElapsed(s, Math.min(end, Math.max(t, fast)) - t, opts).state;
    if (end === midnight) {
      const day = midnight / 1440;
      // El día en que empezó a contar (partida nueva o anterior) no penaliza, pero sus contadores sí se reinician.
      s = day <= s.lastProcessedHealthDay ? resetDay(s) : processDay(s, day).state;
    }
    t = end;
  }
  return { state: s, prev, next: s.value };
}

/** Comida real (puntos de hambre > 0). Comprar o beber sin puntos no cuenta. */
export function onFoodConsumed(state: HealthState, points: number): HealthState {
  if (!(points > 0)) return state;
  // BUG-010 · comer corta el ayuno: su resto a 0 (Needs.eat quita zeroSince).
  return state.hasEatenToday && !state.starvedMinutes ? state : { ...state, hasEatenToday: true, ...(state.starvedMinutes ? { starvedMinutes: 0 } : {}) };
}

/**
 * Un sueño terminado de `minutes` en la cama: si es reparador, +2 una vez por día de finalización (tope 100). SLEEP-01:
 * con `at` (minuto absoluto del despertar) apunta el fin del sueño largo para sleepBlocker. La siesta no llama aquí.
 */
export function onSleepCompleted(state: HealthState, minutes: number, day: number, at?: number): HealthChange {
  const s = at === undefined ? state : { ...state, lastSleepEnd: at };
  if (minutes < HEALTH.sleepRestorative || s.lastRecoveryDay === day) return { state: s, prev: s.value, next: s.value };
  return heal({ ...s, lastRecoveryDay: day }, HEALTH.sleepGain);
}

export type SleepKind = 'sleep' | 'nap';

/**
 * SLEEP-01 · Minutos despierto desde el último sueño largo. Sin dato (partida nueva o anterior), desde las 07:00 más
 * recientes: una partida que empieza a las 08:30 no deja encadenar 8 h de cama, y a las 23:00 sí.
 */
export const awakeFor = (state: Pick<HealthState, 'lastSleepEnd'>, now: number): number =>
  Math.max(0, now - (state.lastSleepEnd ?? Math.floor((now - 420) / 1440) * 1440 + 420));

/** SLEEP-01 · Por qué no hay sueño ahora, o null. A cualquier hora, si hay necesidad: cansancio o muchas horas despierto. */
export function sleepBlocker(kind: SleepKind, energy: number, awake: number): string | null {
  const c = HEALTH.sleep;
  if (kind === 'nap') return energy >= c.napMaxEnergy ? 'No tienes sueño: estás {descansado|descansada|descansade}.' : null;
  if (energy < c.needEnergy || awake >= c.needAwake) return null;
  const when = awake < 60 ? 'acabas de despertarte' : `dormiste hace ${Math.floor(awake / 60)} h`;
  return `No tienes sueño: ${when} y aún tienes energía.${energy < c.napMaxEnergy ? ' Una siesta, si acaso.' : ''}`;
}

/**
 * SLEEP-01 · Lo que recupera de verdad: la cama, en proporción a lo despierto (pleno desde `fullAwake`, nunca menos de
 * `minFactor`); la siesta, la mitad si ya estás descansado. Redondeado.
 */
export function sleepGain(kind: SleepKind, base: number, energy: number, awake: number): number {
  const c = HEALTH.sleep;
  const f = kind === 'sleep' ? Math.max(c.minFactor, Math.min(1, awake / c.fullAwake)) : energy >= c.napRested ? 0.5 : 1;
  return Math.round(base * f);
}

/**
 * HEALTH-02 · La consulta del hospital (systems/Hospital.attend, una al día): cura la lesión y deja la salud al menos en
 * el umbral de saludable. Los avisos de crítico y de lesión mandan al hospital; sin esto, la consulta no hacía nada.
 * Con buena salud y sin lesión, no cambia nada (no es un +N que se repita).
 */
export function treatAtHospital(state: HealthState): HealthChange & { treated: boolean } {
  const treated = state.injury !== undefined || state.value < HEALTH.healthy;
  if (!treated) return { state, prev: state.value, next: state.value, treated };
  const { injury: _cured, ...rest } = state;
  return { ...setHealth(rest, Math.max(state.value, HEALTH.healthy)), treated };
}

export function canExercise(value: number): { ok: true } | { ok: false; reason: string } {
  const s = healthStatus(value);
  return s === 'critical' || s === 'unconscious' ? { ok: false, reason: HEALTH_TEXT.tooWeak } : { ok: true };
}

/** Al empezar una sesión: con energía < 20, un único sorteo; rng() < 0.1 lesiona (salud ≤ 60). Sin acumular la misma lesión. */
export function onExerciseStarted(state: HealthState, energy: number, rng: () => number, at: number): HealthChange & { injured: boolean } {
  const none = { state, prev: state.value, next: state.value, injured: false };
  if (energy >= HEALTH.injuryEnergy) return none;
  if (rng() >= HEALTH.injuryChance) return none;
  if (state.injury?.type === 'exercise') return none;
  return { ...setHealth({ ...state, injury: { type: 'exercise', at } }, Math.min(state.value, HEALTH.injuryCap)), injured: true };
}

/** El aviso de un cruce descendente (sólo uno: el más grave). Subir y volver a bajar lo rearma; dentro de la franja, nada. */
export function thresholdWarnings(prev: number, next: number): Notice | null {
  if (next >= prev) return null;
  if (prev >= HEALTH.weak && next < HEALTH.weak) return HEALTH_TEXT.critical;
  if (prev >= HEALTH.healthy && next < HEALTH.healthy) return HEALTH_TEXT.weak;
  return null;
}
