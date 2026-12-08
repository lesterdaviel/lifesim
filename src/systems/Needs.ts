// LIFE-02 · Hambre y bienestar (mood) del jugador, 0–100, junto a la energía (que sigue en GameState). Puro: sin Phaser,
// sin reloj real ni azar. El minuto es el absoluto de la partida. No es la tensión de systems/Wellbeing: es otra cosa.
import type { ItemDef } from '../data/items.ts';
import { HEALTH } from './Health.ts';

export type NeedWarning = 'hunger' | 'tired' | 'starving';
export interface NeedsState {
  v: 1;
  hunger: number;
  mood: number;
  /** Hasta dónde se ha descontado ya el hambre: recargar, pausar o cambiar de mapa no vuelven a descontar. */
  lastMinute: number;
  /** Aviso ya dado en este cruce; se rearma al volver por encima del umbral. */
  warned: Record<NeedWarning, boolean>;
  /** Claves de eventos de bienestar ya aplicados (los más recientes): cada uno cuenta una vez. */
  done: string[];
  /** BUG-010 · minuto absoluto en que el hambre llegó a 0 y sigue ahí (Health lo descuenta); comer lo quita. */
  zeroSince?: number;
}

export const HUNGER_START = 80;
export const MOOD_START = 60;
/** −1 de hambre cada tantos minutos de juego: −5 por hora (BUG-010: con −6, tres comidas de 40 no llegaban). */
export const HUNGER_EVERY_MIN = 12;
export const HUNGER_WARN_BELOW = 30;
export const TIRED_WARN_BELOW = 25;
export const MEAL_HUNGER = 40;
export const SNACK_HUNGER = 15;
const MAX_DONE = 40;

export const WARNING_TEXT: Record<NeedWarning, string> = {
  hunger: 'Tienes hambre.',
  tired: 'Estás {cansado|cansada|cansade}.',
  // BUG-010 · por debajo de HEALTH.hungerLow rinde menos, poco a poco (Health.healthModifiers); a 0 un rato, la salud.
  starving: 'Te flojean las piernas de hambre: rindes menos hasta que comas, y sin comer la salud se resiente.',
};

const clamp = (n: number): number => Math.min(100, Math.max(0, n));
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * Partida nueva o anterior a LIFE-02: 80/60 sellados en este minuto. Ningún aviso dado aún: si ya empieza por debajo
 * de un umbral (p. ej. una partida antigua con poca energía), se avisa una vez en el primer instante (needWarnings).
 */
export function startNeeds(nowMinute: number, _energy?: number): NeedsState {
  return {
    v: 1,
    hunger: HUNGER_START,
    mood: MOOD_START,
    lastMinute: Math.max(0, Math.floor(num(nowMinute, 0))),
    warned: { hunger: false, tired: false, starving: false },
    done: [],
  };
}

/** Lo guardado, recortado; lo que no es un objeto de necesidades vuelve al inicio en `nowMinute`. */
export function parseNeeds(v: unknown, nowMinute: number, energy: number): NeedsState {
  const fresh = startNeeds(nowMinute, energy);
  if (!isRecord(v)) return fresh;
  const w = isRecord(v.warned) ? v.warned : {};
  return {
    v: 1,
    hunger: clamp(Math.round(num(v.hunger, fresh.hunger))),
    mood: clamp(Math.round(num(v.mood, fresh.mood))),
    // Un sello por delante del minuto cargado no congela el hambre: como mucho, el minuto cargado.
    lastMinute: Math.min(fresh.lastMinute, Math.max(0, Math.floor(num(v.lastMinute, fresh.lastMinute)))),
    warned: {
      hunger: typeof w.hunger === 'boolean' ? w.hunger : fresh.warned.hunger,
      tired: typeof w.tired === 'boolean' ? w.tired : fresh.warned.tired,
      starving: typeof w.starving === 'boolean' ? w.starving : fresh.warned.starving,
    },
    done: Array.isArray(v.done) ? v.done.filter((k): k is string => typeof k === 'string').slice(-MAX_DONE) : [],
    // Sólo con el hambre a 0 y nunca por delante del minuto cargado.
    ...(Number.isFinite(v.zeroSince) && Math.round(num(v.hunger, 1)) <= 0 ? { zeroSince: Math.min(fresh.lastMinute, v.zeroSince as number) } : {}),
  };
}

/**
 * −1 por cada HUNGER_EVERY_MIN enteros pasados; el sello avanza sólo lo consumido. Hacia atrás, NaN o 0: igual.
 * BUG-010 · al tocar 0 apunta el minuto exacto (`zeroSince`), aunque el salto lo pase de largo.
 */
export function settleNeeds(n: NeedsState, nowMinute: number): NeedsState {
  if (!Number.isFinite(nowMinute)) return n;
  const steps = Math.floor((nowMinute - n.lastMinute) / HUNGER_EVERY_MIN);
  if (steps <= 0) return n;
  const hunger = clamp(n.hunger - steps);
  const zeroSince = n.zeroSince ?? (hunger === 0 ? n.lastMinute + n.hunger * HUNGER_EVERY_MIN : undefined);
  return { ...n, hunger, lastMinute: n.lastMinute + steps * HUNGER_EVERY_MIN, ...(zeroSince === undefined ? {} : { zeroSince }) };
}

export function eat(n: NeedsState, points: number): NeedsState {
  if (!Number.isFinite(points) || points === 0) return n;
  const hunger = clamp(Math.round(n.hunger + points));
  if (hunger > 0) {
    const { zeroSince: _fed, ...rest } = n;
    return { ...rest, hunger };
  }
  return { ...n, hunger };
}

/** Un evento de bienestar por clave: la misma clave no vuelve a contar. */
export function addMood(n: NeedsState, delta: number, key: string): NeedsState {
  if (!Number.isFinite(delta) || n.done.includes(key)) return n;
  return { ...n, mood: clamp(Math.round(n.mood + delta)), done: [...n.done, key].slice(-MAX_DONE) };
}

/**
 * Un suceso distinto cada vez (un robo, un plato acabado): dos en el mismo minuto cuentan los dos, con la clave
 * `<base>#<n>`. Sólo para sucesos que el juego no vuelve a lanzar al recargar (se guardan al ocurrir).
 */
export function addMoodEvent(n: NeedsState, delta: number, base: string): NeedsState {
  const seen = n.done.filter((k) => k.startsWith(`${base}#`)).length;
  return addMood(n, delta, `${base}#${seen}`);
}

/** Lo que quita de hambre comerlo desde la Bolsa: comida +40, tentempié +15, lo demás nada. */
export function foodHunger(item: ItemDef): number {
  if (item.kind !== 'food') return 0;
  return item.meal ? MEAL_HUNGER : SNACK_HUNGER;
}

/** Los avisos de este instante: uno por cruce hacia abajo; volver por encima lo rearma. */
export function needWarnings(n: NeedsState, energy: number): { state: NeedsState; warn: NeedWarning[] } {
  const below: Record<NeedWarning, boolean> = { hunger: n.hunger < HUNGER_WARN_BELOW, tired: energy < TIRED_WARN_BELOW, starving: n.hunger < HEALTH.hungerLow };
  // SLEEP-01 · bajando de golpe hasta la crítica, sólo el aviso más grave.
  const warn = (Object.keys(below) as NeedWarning[]).filter((k) => below[k] && !n.warned[k] && !(k === 'hunger' && below.starving && !n.warned.starving));
  if (below.hunger === n.warned.hunger && below.tired === n.warned.tired && below.starving === n.warned.starving) return { state: n, warn };
  return { state: { ...n, warned: below }, warn };
}
