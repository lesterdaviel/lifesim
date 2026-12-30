// Sin Phaser: lo usan systems/StreetLife.ts (quién llega, monta, trabaja, recoge y se va) y scripts/check-puerta-central.ts.
import { STREET_ACTS, type ActState, type StreetAct } from '../data/streetActs.ts';
import { weekIndex } from './Calendar.ts';
import { hashSeed, seededRng } from './MetroDaily.ts';
import { SHELTER_RAIN } from './StreetSurvival.ts';
import { matchPhase } from './Match.ts';
import { activePopUp, popUpProgress } from './PopUps.ts';
import { BUDGETS } from '../config/budgets.ts';
import type { Weather } from './Weather.ts';

/** Cuántos de `pitch` vienen con ese tope de gente (StreetLife.ceiling): quien lo lleva y, del público, del mínimo a todos. */
export function crewSize(act: StreetAct, ceiling: number): number {
  if (!act.crew) return act.pitch.length;
  const { audience, min } = act.crew;
  const [lo, hi] = [BUDGETS.low.agents, BUDGETS.high.agents];
  const k = Math.max(0, Math.min(1, (ceiling - lo) / (hi - lo)));
  return audience + Math.round(min + (act.pitch.length - audience - min) * k);
}

/** Si esa semana toca cartelera (`crew.cartel`): entonces vienen todos los MC. */
export const cartelWeek = (crew: NonNullable<StreetAct['crew']>, day: number): boolean => !!crew.cartel && Math.floor((day - 1) / 7) % crew.cartel.every === crew.cartel.from;

/**
 * Quién de `crew.cast` está en el sitio `member` ese día, o undefined si es público: el 0, siempre quien presenta; los demás
 * sitios del centro se los reparten los MC, que se turnan por semanas y cambian de lado. `lead` fija quién va primero (con
 * quien le toca al jugador). En las noches de cartel, el MC que queda está en el primer sitio del público.
 */
export function castAt(crew: NonNullable<StreetAct['crew']>, member: number, day: number, lead?: number): number | undefined {
  if (member === 0) return 0;
  const week = Math.floor((day - 1) / 7);
  const mcs = crew.cast.length - 1;
  const seats = crew.audience - 1;
  const nth = (k: number): number => 1 + (((lead ?? 1 + (week % mcs)) - 1 + k) % mcs);
  if (member < crew.audience) return nth((member - 1 + week) % seats);
  return member === crew.audience && cartelWeek(crew, day) ? nth(seats) : undefined;
}

/** Ms reales que tarda en extender la manta o sacar la guitarra, y en recogerlo todo. Con lluvia, la mitad. */
export const SETUP_MS: readonly [number, number] = [6_000, 10_000];
export const PACK_MS: readonly [number, number] = [5_000, 8_000];

export interface ActClock {
  day: number;
  hour: number;
  minute: number;
}

export function actsOf(location: string): readonly StreetAct[] {
  return STREET_ACTS.filter((a) => a.location === location);
}

/** Lo que hace en su sitio cuando ya ha montado: vender o actuar. */
export const workState = (act: StreetAct): ActState => (act.kind === 'vendor' ? 'SELL' : 'PERFORM');

/** Montado y trabajando (no montando ni recogiendo): sólo entonces se para la gente a comprar o a mirar. */
export const working = (state: string): boolean => state === 'SELL' || state === 'PERFORM';

/**
 * Si le toca estar ahora: viene ese día (misma semilla para todos, sin guardar nada), es uno de sus días, es su
 * tramo y no llueve. Cada día llega y se va un poco distinto: hasta media hora tarde y hasta un cuarto de hora antes.
 */
export function actOn(act: StreetAct, clock: ActClock, weather: Pick<Weather, 'rain'>, member = 0): boolean {
  // Un corro entero (`crew`): del montaje de su evento al cierre, cada uno cuando le toca salir. La lluvia que cuenta es
  // la que suspende el evento (popUpProgress), la misma que dicen el tablón y el cartel.
  if (act.crew) {
    const def = popUpProgress(act.location, clock)?.def;
    const h = clock.hour + clock.minute / 60;
    return def?.id === act.popup && h < def!.hours[1] && (h - def!.hours[0] + def!.setup) * 60 >= (act.crew.arrive[member] ?? 0);
  }
  if (act.days && !act.days.includes(weekIndex(clock.day))) return false;
  const rng = seededRng(hashSeed('street-act', act.id, clock.day));
  if (rng() >= act.presence) return false;
  if (weather.rain >= SHELTER_RAIN) return false;
  if (act.popup && activePopUp(act.location, clock)?.id !== act.popup) return false;
  if (act.match) {
    const phase = matchPhase(clock);
    return !!phase && act.match.includes(phase);
  }
  const late = rng() * 0.5;
  const early = rng() * 0.25;
  const h = clock.hour + clock.minute / 60;
  return act.shifts.some(([from, to]) => h >= from + late && h < to - early);
}
