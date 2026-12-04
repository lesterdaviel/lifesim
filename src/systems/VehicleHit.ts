// Sin Phaser: lo usan systems/Traffic.ts, WorldScene, SaveSystem y scripts/check-vehicle-hit.ts.
// VEH-HIT-01 · atropellos: contacto por barrido, severidad, un accidente por contacto y la lesión del jugador.
import { TILE } from '../config/constants.ts';
import type { Vec2 } from '../types/game.ts';

export type Severity = 'leve' | 'moderado' | 'grave';
const SEVERITIES: readonly Severity[] = ['leve', 'moderado', 'grave'];

/** Unos pies; `key` identifica a quién son entre frames ('player' es el jugador). Sin ella, su índice. */
export type Feet = Vec2 & { key?: string };

/** Ms reales en que la misma víctima no puede sufrir otro accidente (y además tiene que haberse separado). */
export const INVULNERABLE_MS = 3_000;
/** Lo que le cuesta al jugador: energía y paso más lento durante INJURY_MIN minutos de juego. */
export const INJURY_ENERGY = 10;
export const INJURY_PACE = 0.9;
export const INJURY_MIN = 15;

/** La lesión del jugador; `untilMin`, el minuto absoluto de juego en que se pasa. */
export interface Injury {
  id: number;
  severity: Severity;
  untilMin: number;
}

export interface Accident {
  id: number;
  /** Feet.key de la víctima (o su índice). */
  victim: string;
  severity: Severity;
  vehicle: number;
}

// El campo opcional del guardado vive con su sistema (como HousingState o RoommateState en types/game.ts).
declare module '../types/game.ts' {
  interface GameStateData {
    /** VEH-HIT-01 · lesión por atropello. Opcional: una partida anterior carga sin lesión. */
    injury?: Injury;
  }
}

/**
 * Índices de los pies que toca un vehículo de `length` px que ha ido de `xPrev` a `x` en el carril que empieza en
 * `rowTop`: todo el tramo barrido (sin efecto túnel a ninguna velocidad), con los pies dentro de la fila del carril.
 */
export function hitSweep(xPrev: number, x: number, length: number, rowTop: number, feet: readonly Vec2[]): number[] {
  const lo = Math.min(xPrev, x) - length / 2;
  const hi = Math.max(xPrev, x) + length / 2;
  const out: number[] = [];
  feet.forEach((p, i) => {
    if (p.y > rowTop && p.y <= rowTop + TILE && p.x >= lo && p.x <= hi) out.push(i);
  });
  return out;
}

/** Severidad por la velocidad del impacto frente a la máxima del vehículo: <0,25 leve, hasta 0,65 (incluida) moderado. */
export function severity(relSpeed: number, maxSpeed: number): Severity {
  const r = maxSpeed > 0 ? relSpeed / maxSpeed : 1;
  return r < 0.25 ? 'leve' : r <= 0.65 ? 'moderado' : 'grave';
}

/**
 * Registro de atropellos: un ID por accidente y, por víctima, el último (ms reales) y si se ha separado desde entonces.
 * Otra vez sólo pasados INVULNERABLE_MS y tras salir de todo barrido: nunca daño por frame.
 */
export class HitLog {
  /** De la sesión, no de cada calle: al cambiar de sitio no se repiten. */
  private static nextId = 1;
  private readonly victims = new Map<string, { lastMs: number; clear: boolean }>();

  /** Un contacto con `key`: el ID del accidente nuevo, o undefined si no cuenta. */
  contact(key: string, nowMs: number): number | undefined {
    const v = this.victims.get(key);
    if (v && (!v.clear || nowMs - v.lastMs < INVULNERABLE_MS)) return undefined;
    this.victims.set(key, { lastMs: nowMs, clear: false });
    return HitLog.nextId++;
  }

  /** Al final del frame: quien no está en `touching` se ha separado; lo ya elegible se olvida. */
  separate(touching: ReadonlySet<string>, nowMs: number): void {
    for (const [key, v] of this.victims) {
      if (!touching.has(key)) v.clear = true;
      if (v.clear && nowMs - v.lastMs >= INVULNERABLE_MS) this.victims.delete(key);
    }
  }
}

/**
 * Lo que le hace al jugador. Moderado y grave, de momento lo mismo que leve: su parte clínica (ingreso, ambulancia)
 * espera a HOSP-01; aquí sólo queda registrada la severidad.
 */
export function injure(state: { energy: number }, hit: { id: number; severity: Severity }, nowMin: number): { energy: number; injury: Injury } {
  return { energy: Math.max(0, state.energy - INJURY_ENERGY), injury: { id: hit.id, severity: hit.severity, untilMin: nowMin + INJURY_MIN } };
}

/** Multiplicador del paso: INJURY_PACE hasta que caduca la lesión; luego, 1. */
export function injuryPace(injury: Injury | undefined, nowMin: number): number {
  return injury && nowMin < injury.untilMin ? INJURY_PACE : 1;
}

/** Del guardado: una lesión válida o nada (sin campo o dañada, sin lesión). */
export function parseInjury(v: unknown): Injury | undefined {
  if (typeof v !== 'object' || v === null) return undefined;
  const { id, severity: s, untilMin } = v as Record<string, unknown>;
  if (typeof id !== 'number' || !Number.isFinite(id) || typeof untilMin !== 'number' || !Number.isFinite(untilMin)) return undefined;
  if (!SEVERITIES.includes(s as Severity)) return undefined;
  return { id, severity: s as Severity, untilMin };
}
