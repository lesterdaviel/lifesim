// Sin Phaser: lo usa scenes/WorldScene (frame a frame), ui/FightPanel (lo que se ve) y lo prueba
// scripts/check-street-fight.ts con estados controlados.
import { hashSeed } from './MetroDaily.ts';
import { phaseAt, type Night } from './StreetEvents.ts';
import { HUNGRY_TO_TRAIN, MIN_HUNGER_TO_TRAIN } from './Fitness.ts';

/**
 * FIGHT-01 · el jugador se apunta a una pelea clandestina (data/streetEvents.ts, systems/StreetEvents). Aparte del
 * calendario: la noche no cambia (ni sus asaltos, ni su pareja, ni su aviso del vigía). La inscripción reserva el
 * siguiente asalto; al empezar, el jugador pelea contra el luchador azul de la noche mientras el mundo espera (como
 * el combate de academia, systems/Sparring) y, acabado, el asalto de la pareja de la noche sigue como siempre.
 *
 * Resistencia del combate (100 cada uno) aparte de la energía del personaje. Todo el estado es serializable: el azar
 * sale de la semilla y un contador de tiradas que se guarda (recargar no repite una tirada) y cada desenlace se liquida
 * una sola vez (`settled`).
 */

export const FIGHT = {
  stamina: 100,
  hit: 12,
  blocked: 3,
  cooldownMs: 800,
  rivalMs: 1_200,
  rivalBlock: 0.3,
  maxMs: 45_000,
  minEnergy: 40,
  prize: 20,
  /** Distancia (tiles, en la línea del corro) a la que llega un golpe. */
  reach: 1.3,
  /** Lo más cerca que se ponen (no se atraviesan) y la distancia que busca el rival. */
  closest: 0.7,
  keep: 1.0,
  /** Paso en guardia, tiles por segundo: el jugador y el rival. */
  step: 2,
  rivalStep: 1.4,
  /** Ms de la pose de golpe y de encajar (sólo para verlo). */
  showMs: 260,
} as const;

/** Energía del personaje que cuesta cada desenlace; la interrupción por redada no cuesta nada. */
export const ENERGY_COST: Readonly<Record<Outcome, number>> = { won: 20, lost: 25, retired: 10, draw: 10, interrupted: 0 };

export type Outcome = 'won' | 'lost' | 'retired' | 'draw' | 'interrupted';

export interface Bout {
  /** Ms activos de combate (sólo corre con el juego en marcha). */
  t: number;
  /** Resistencias. */
  p: number;
  o: number;
  /** Posición en la línea del corro (tiles, x). */
  px: number;
  ox: number;
  /** Límites de la línea: los tiles del corro. */
  min: number;
  max: number;
  /** Cuándo puede volver a golpear cada uno. */
  nextP: number;
  nextO: number;
  guard: boolean;
  seed: number;
  rolls: number;
  /** Último golpe de cada uno (para la pose): cuándo y si se paró. */
  lastP: number | null;
  lastO: number | null;
  end: Outcome | null;
}

export interface FightEntry {
  /** La noche (Night.day) y el asalto reservado (índice en Night.rounds). */
  day: number;
  round: number;
  status: 'signed' | 'fighting' | Outcome;
  bout?: Bout;
  /** Premio y energía ya aplicados: nunca dos veces. */
  settled: boolean;
}

export interface FightInput {
  /** -1 atrás, 0 quieto, 1 adelante (hacia el rival). */
  move: -1 | 0 | 1;
  attack: boolean;
  guard: boolean;
  retire: boolean;
  /** Energía del personaje ahora: a 0, derrota. */
  energy: number;
  /** Entre los dos no hay nada que lo impida (tiles transitables). */
  clear: boolean;
}

export type FightEvent =
  | { kind: 'hit'; who: 'p' | 'o'; blocked: boolean; damage: number }
  | { kind: 'far' }
  | { kind: 'end'; outcome: Outcome };

/** El siguiente asalto que aún no ha empezado; -1 si ya no queda ninguno. */
export function nextRound(n: Night, t: number): number {
  return n.rounds.findIndex(([a]) => a > t);
}

/** La redada (el aviso del vigía) ya ha sonado. */
export const raided = (n: Night, t: number): boolean => n.raidAt !== null && t >= n.raidAt;

export interface SignUpCheck {
  night: Night;
  t: number;
  energy: number;
  /** LIFE-02: hambre del jugador (0–100); sin ella no se comprueba. */
  hunger?: number;
  /** Lo que tiene a medias el jugador y no casa con pelear (null si nada). */
  busy: string | null;
  entry: FightEntry | undefined;
}

/** Si puede apuntarse ahora y, si no, por qué (el texto se enseña tal cual). */
export function signUp(c: SignUpCheck): { ok: true; entry: FightEntry } | { ok: false; reason: string } {
  const { night: n, t } = c;
  const phase = phaseAt(n, t);
  if (raided(n, t)) return { ok: false, reason: 'Ha silbado el vigía. Hoy ya no se apunta nadie.' };
  if (c.entry && c.entry.day === n.day) return { ok: false, reason: 'Ya te has apuntado esta noche. Una por cabeza.' };
  if (phase !== 'gathering' && phase !== 'break') return { ok: false, reason: 'Ahora no: el asalto ya ha empezado. Espera al descanso.' };
  const round = nextRound(n, t);
  if (round < 0) return { ok: false, reason: 'No quedan más asaltos esta noche.' };
  if (c.busy) return { ok: false, reason: c.busy };
  if (c.energy < FIGHT.minEnergy) return { ok: false, reason: `Así no peleas: hace falta energía ${FIGHT.minEnergy} y tienes ${Math.floor(c.energy)}.` };
  if (c.hunger !== undefined && c.hunger < MIN_HUNGER_TO_TRAIN) return { ok: false, reason: HUNGRY_TO_TRAIN };
  return { ok: true, entry: { day: n.day, round, status: 'signed', settled: false } };
}

/** Un combate nuevo: el jugador en `px` y el rival en `ox`, en la línea [min, max]. */
export function createBout(seed: number, px: number, ox: number, min: number, max: number): Bout {
  return { t: 0, p: FIGHT.stamina, o: FIGHT.stamina, px, ox, min, max, nextP: 0, nextO: FIGHT.rivalMs, guard: false, seed, rolls: 0, lastP: null, lastO: null, end: null };
}

/** Una tirada reproducible: la misma semilla y el mismo contador, el mismo resultado (también tras recargar). */
function roll(b: Bout): number {
  return (hashSeed(b.seed, 'roll', b.rolls++) % 10_000) / 10_000;
}

/** Cierra el combate: el primer desenlace manda; los demás, aunque coincidan, no hacen nada. */
export function endBout(b: Bout, outcome: Outcome): FightEvent[] {
  if (b.end) return [];
  b.end = outcome;
  b.guard = false;
  return [{ kind: 'end', outcome }];
}

/** Un paso de `dt` ms activos (el juego en pausa no llama). */
export function stepBout(b: Bout, dt: number, input: FightInput): FightEvent[] {
  if (b.end) return [];
  if (input.retire) return endBout(b, 'retired');
  if (input.energy <= 0) return endBout(b, 'lost');
  const out: FightEvent[] = [];
  b.t += Math.max(0, dt);
  b.guard = input.guard;
  // Distancia en guardia: el jugador se mueve; el rival busca la suya. Nunca se atraviesan ni salen del corro.
  const s = dt / 1000;
  if (input.move && !b.guard) b.px = Math.max(b.min, Math.min(b.ox - FIGHT.closest, b.px + input.move * FIGHT.step * s));
  const gap = b.ox - b.px;
  if (gap > FIGHT.keep + 0.05) b.ox = Math.max(b.px + FIGHT.closest, b.ox - FIGHT.rivalStep * s);
  else if (gap < FIGHT.keep - 0.15) b.ox = Math.min(b.max, b.ox + FIGHT.rivalStep * s);
  const inReach = b.ox - b.px <= FIGHT.reach && input.clear;
  // El golpe del jugador: con la guardia arriba no se golpea; fuera de alcance, no sale (ni gasta el tiempo de espera).
  if (input.attack && !b.guard && b.t >= b.nextP) {
    if (!inReach) out.push({ kind: 'far' });
    else {
      b.nextP = b.t + FIGHT.cooldownMs;
      const blocked = roll(b) < FIGHT.rivalBlock;
      const damage = blocked ? FIGHT.blocked : FIGHT.hit;
      b.o = Math.max(0, b.o - damage);
      b.lastP = b.t;
      out.push({ kind: 'hit', who: 'p', blocked, damage });
    }
  }
  // El rival: cada 1,2 s, si llega. Si no llega, se acerca y golpea en cuanto llega.
  if (b.o > 0 && b.t >= b.nextO && inReach) {
    b.nextO = b.t + FIGHT.rivalMs;
    const damage = b.guard ? FIGHT.blocked : FIGHT.hit;
    b.p = Math.max(0, b.p - damage);
    b.lastO = b.t;
    out.push({ kind: 'hit', who: 'o', blocked: b.guard, damage });
  }
  if (b.o <= 0) out.push(...endBout(b, 'won'));
  else if (b.p <= 0) out.push(...endBout(b, 'lost'));
  else if (b.t >= FIGHT.maxMs) out.push(...endBout(b, b.p > b.o ? 'won' : b.o > b.p ? 'lost' : 'draw'));
  return out;
}

/** Lo que cambia al liquidar: dinero y energía (nunca negativa). Una sola vez por inscripción: `settled`. */
export function settle(entry: FightEntry, outcome: Outcome, energy: number): { entry: FightEntry; money: number; energy: number } | null {
  if (entry.settled) return null;
  return {
    entry: { ...entry, status: outcome, settled: true, bout: undefined },
    money: outcome === 'won' ? FIGHT.prize : 0,
    energy: Math.max(0, energy - ENERGY_COST[outcome]),
  };
}

/** Si la redada llega durante el combate: a cuántos ms del combate (el asalto empieza en `start`, minutos de juego). */
export function raidAfterMs(n: Night, start: number, msPerMinute: number): number | null {
  if (n.raidAt === null) return null;
  const ms = Math.max(0, n.raidAt - start) * msPerMinute;
  return ms < FIGHT.maxMs ? ms : null;
}

/** Las reglas, como se cuentan en el patio. */
export const RULES: readonly string[] = [
  `Para pelear, energía ${FIGHT.minEnergy} como mínimo. Una inscripción por noche, para el siguiente asalto.`,
  'F (o «Golpear») para golpear si llegas; Espacio (o «Defender»), mantenido, para cubrirte. A/D para la distancia. Esc o «Retirarse» para irte.',
  `Cada uno empieza con ${FIGHT.stamina} de aguante. Un golpe limpio quita ${FIGHT.hit}; uno parado, ${FIGHT.blocked}. Como mucho ${FIGHT.maxMs / 1000} segundos.`,
  'Gana quien deja al otro sin aguante; al tiempo, quien conserve más. Igualados, nadie gana.',
  `Ganar paga ${FIGHT.prize} € y cansa ${ENERGY_COST.won} de energía. Perder cansa ${ENERGY_COST.lost}; retirarse o empatar, ${ENERGY_COST.retired}.`,
  'Si silba el vigía, se acaba todo: sin premio y sin más. Y la noche cuenta como gastada.',
];

const OUTCOMES: ReadonlySet<string> = new Set(['signed', 'fighting', 'won', 'lost', 'retired', 'draw', 'interrupted']);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** Desde el guardado: lo que no cuadra se descarta (sin inscripción). */
export function parseFightEntry(v: unknown): FightEntry | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const e = v as Record<string, unknown>;
  if (!Number.isInteger(e.day) || !Number.isInteger(e.round) || (e.round as number) < 0 || typeof e.status !== 'string' || !OUTCOMES.has(e.status)) return undefined;
  const entry: FightEntry = { day: e.day as number, round: e.round as number, status: e.status as FightEntry['status'], settled: e.settled === true };
  const b = e.bout as Record<string, unknown> | undefined;
  if (entry.status === 'fighting') {
    const keys = ['t', 'p', 'o', 'px', 'ox', 'min', 'max', 'nextP', 'nextO', 'seed', 'rolls'] as const;
    if (!b || !keys.every((k) => num(b[k]))) return { ...entry, status: 'retired' };
    entry.bout = {
      t: b.t as number, p: b.p as number, o: b.o as number, px: b.px as number, ox: b.ox as number, min: b.min as number, max: b.max as number,
      nextP: b.nextP as number, nextO: b.nextO as number, guard: false, seed: b.seed as number, rolls: b.rolls as number,
      lastP: null, lastO: null, end: null,
    };
  }
  return entry;
}

/** Para guardar: sin lo que sólo sirve para pintar. */
export function fightMemory(e: FightEntry): FightEntry {
  return e.bout ? { ...e, bout: { ...e.bout, guard: false, lastP: null, lastO: null } } : { ...e };
}
