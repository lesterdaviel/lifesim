// Sin Phaser: lo usan GameState, SaveSystem, scenes/Menus, ui/Phone y scripts/check-lifestage.ts.
/**
 * VID-13 · Edad y etapa vital. Cumplir años es explícito: desde el calendario de casa, pasados ADVANCE_DAYS días
 * jugados desde el inicio o el último avance. Avanzar no mueve el reloj ni toca dinero, cuentas ni relaciones; sólo
 * cambia la edad y, con la etapa, cuánto recupera la energía (scaleRecovery). Todo puro: entra estado, sale estado.
 */

import { dateOf, dayOfDate } from './Calendar.ts';
import type { NewDiaryEntry } from './Diary.ts';

export interface LifeStageState {
  v: 1;
  age: number;
  /** Día de partida del nacimiento (≤ 0: antes del día 1). Biográfico: la edad no se deriva de él. */
  birthDay: number;
  /** Día del inicio o del último avance: desde él se cuentan los ADVANCE_DAYS. */
  sinceDay: number;
}

export const START_AGE = 18;
/** Una partida anterior a VID-13 carga con esta edad, sin efectos retroactivos. */
export const LEGACY_AGE = 25;
export const MAX_AGE = 120;
/** Días jugados entre un avance y el siguiente. */
export const ADVANCE_DAYS = 7;
/** Un compromiso que empieza antes de estas horas bloquea el avance: no se cumplen años con algo a punto de empezar. */
export const COMMITMENT_WINDOW_MIN = 12 * 60;

export interface Stage { id: string; label: string; min: number; max: number; recovery: number }

export const STAGES: readonly Stage[] = [
  { id: 'youth', label: 'Juventud', min: 18, max: 25, recovery: 1 },
  { id: 'adult', label: 'Adultez', min: 26, max: 44, recovery: 1 },
  { id: 'middle', label: 'Madurez', min: 45, max: 64, recovery: 0.95 },
  { id: 'senior', label: 'Tercera edad', min: 65, max: 79, recovery: 0.85 },
  { id: 'elder', label: 'Vejez', min: 80, max: MAX_AGE, recovery: 0.75 },
];

export const stageOf = (age: number): Stage => STAGES.find((s) => age <= s.max) ?? STAGES[STAGES.length - 1];
export const stageRange = (s: Stage): string => (s.max >= MAX_AGE ? `${s.min}+` : `${s.min}–${s.max}`);

/** Energía que se recupera: sólo lo positivo se escala; un coste (negativo o cero) pasa igual. */
export const scaleRecovery = (energy: number, age: number): number => (energy > 0 ? Math.round(energy * stageOf(age).recovery) : energy);

/** El nacimiento: la misma fecha del día `day`, `age` años antes (Calendar, gregoriano). */
export function birthDayFor(age: number, day: number): number {
  const d = dateOf(day);
  return dayOfDate(d.year - age, d.month, d.dom);
}

const make = (age: number, day: number): LifeStageState => ({ v: 1, age, birthDay: birthDayFor(age, day), sinceDay: day });
export const startLifeStage = (day: number): LifeStageState => make(START_AGE, day);
export const legacyLifeStage = (day: number): LifeStageState => make(LEGACY_AGE, day);

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Tolerante: sin la clave o con la edad dañada, LEGACY_AGE desde `day`; lo demás dañado se rehace desde la edad. */
export function parseLifeStage(v: unknown, day: number): LifeStageState {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return legacyLifeStage(day);
  const r = v as Record<string, unknown>;
  if (!isInt(r.age) || r.age < START_AGE) return legacyLifeStage(day);
  const age = Math.min(MAX_AGE, r.age);
  return {
    v: 1, age,
    birthDay: isInt(r.birthDay) ? r.birthDay : birthDayFor(age, day),
    sinceDay: isInt(r.sinceDay) && r.sinceDay >= 1 && r.sinceDay <= day ? r.sinceDay : day,
  };
}

/** Días que faltan para poder avanzar (0: ya se puede por tiempo). */
export const daysToAdvance = (s: LifeStageState, day: number): number => Math.max(0, s.sinceDay + ADVANCE_DAYS - day);

/** Lo que está en marcha y lo impide; quien llama lo lee del estado. */
export interface AdvanceContext {
  day: number;
  /** Minuto absoluto de juego. */
  now: number;
  metro: boolean;
  offMap: boolean;
  shift: boolean;
  delivery: boolean;
  errand: boolean;
  fight: boolean;
  gathering: boolean;
  hospital: boolean;
  commitments: readonly { title: string; start: number; close: number; deadline?: true }[];
}

const BUSY: readonly [keyof AdvanceContext, string][] = [
  ['metro', 'Estás de viaje en metro.'],
  ['offMap', 'Ahora no estás en casa.'],
  ['shift', 'Tienes un turno de trabajo abierto.'],
  ['delivery', 'Tienes un reparto en curso.'],
  ['errand', 'Tienes un encargo del callejón pendiente.'],
  ['fight', 'Tienes una pelea apuntada esta noche.'],
  ['gathering', 'Hay una quedada en marcha.'],
  ['hospital', 'Tienes un turno pendiente en el hospital.'],
];

/** null si se puede avanzar; si no, el motivo, legible. Se vuelve a mirar al confirmar. */
export function canAdvance(s: LifeStageState, c: AdvanceContext): string | null {
  if (s.age >= MAX_AGE) return 'Ya no quedan etapas por delante.';
  const left = daysToAdvance(s, c.day);
  if (left > 0) return `Aún no: faltan ${left} ${left === 1 ? 'día' : 'días'} (cada ${ADVANCE_DAYS} días jugados).`;
  for (const [k, why] of BUSY) if (c[k]) return why;
  // Un plazo (pagar, entregar) no tiene hora de estar: no cuenta.
  const soon = c.commitments.find((x) => !x.deadline && x.close > c.now && x.start - c.now < COMMITMENT_WINDOW_MIN);
  if (soon) return `Tienes algo en menos de ${COMMITMENT_WINDOW_MIN / 60} h: ${soon.title}.`;
  return null;
}

export const lifeStageEntryId = (age: number): string => `etapa:${age}`;

/**
 * Cumplir un año: sólo si la edad sigue siendo `fromAge` (lo que se confirmó), así que repetirlo no suma otra vez.
 * null si no aplica. Quien llama revalida antes con canAdvance.
 */
export function advance(s: LifeStageState, fromAge: number, day: number): LifeStageState | null {
  if (s.age !== fromAge || s.age >= MAX_AGE) return null;
  return { ...s, age: s.age + 1, sinceDay: day };
}

export function lifeStageEntry(age: number, at: number): NewDiaryEntry {
  const st = stageOf(age);
  return { id: lifeStageEntryId(age), type: 'life-stage', at, title: `Cumpliste ${age} años · ${st.label}`, npcs: [], data: { age, stage: st.id } };
}
