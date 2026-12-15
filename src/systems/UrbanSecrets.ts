// FUN-05 · Secretos del barrio. Puro: sin Phaser; lo usan WorldScene y scripts/check-urban-secrets.ts.
import { weekIndex } from './Calendar.ts';
import type { NewDiaryEntry } from './Diary.ts';

/**
 * Un secreto no se marca en el mapa: está en algo que ya se puede mirar (un cartel, un portal, una fachada) o en una
 * persona con nombre, y sólo sale a ciertas horas, ciertos días, con cierto tiempo o después de otro secreto.
 * Se encuentra una vez (GameState.discover, guardado aparte del diario, que olvida lo más viejo); después, el sitio
 * vuelve a decir lo de siempre. Lo que se cuenta y lo que deja depende del contexto (`variants`, la primera que cuadre).
 */

/** Dónde está: algo que se mira (nombre y, si hay dos iguales en el sitio, su columna) o alguien con nombre. */
export type SecretSpot = { location: string; name: string; tx?: number } | { npc: string };

export interface SecretWhen {
  /** Horas del día [desde, hasta); si desde > hasta, cruza la medianoche ([22, 3]). */
  hours?: readonly [number, number];
  /** Días de la semana (0 lunes … 6 domingo); de madrugada, cuenta la noche anterior. */
  days?: readonly number[];
  /** Con lluvia (true) o sin ella (false). */
  rainy?: boolean;
  /** Ya encontraste estos otros. */
  found?: readonly string[];
}

export interface SecretReward {
  /** Bienestar del jugador (GameState.addMood, con clave propia: no se suma dos veces). */
  mood?: number;
  /** Una nota en el móvil (app Notas): lo que te llevas. */
  note?: { title: string; body: string };
  /** Lo que recuerda esa persona y lo que os acerca. */
  memory?: { npc: string; text: string; friendship?: number; trust?: number };
}

export interface SecretVariant {
  when?: SecretWhen;
  /** Título en el diario. */
  title: string;
  lines: readonly string[];
  reward?: SecretReward;
}

export interface SecretDef {
  id: string;
  spot: SecretSpot;
  /** Lo que hace falta siempre; cada variante añade lo suyo. */
  when?: SecretWhen;
  variants: readonly SecretVariant[];
}

export interface SecretCtx {
  /** Día de calendario (1 = lunes). */
  day: number;
  /** Minuto del día, 0–1439. */
  minute: number;
  rainy: boolean;
  /** Lo ya encontrado: id → minuto absoluto. */
  found: Readonly<Record<string, number>>;
}

const inHours = (h: number, [a, b]: readonly [number, number]): boolean => (a <= b ? h >= a && h < b : h >= a || h < b);

export function fits(w: SecretWhen | undefined, ctx: SecretCtx): boolean {
  if (!w) return true;
  const h = ctx.minute / 60;
  if (w.hours && !inHours(h, w.hours)) return false;
  // La madrugada de una franja que cruza la medianoche es de la noche anterior: el viernes a las 00:30 sigue siendo viernes.
  const late = !!w.hours && w.hours[0] > w.hours[1] && h < w.hours[1];
  if (w.days && !w.days.includes(weekIndex(late ? ctx.day - 1 : ctx.day))) return false;
  if (w.rainy !== undefined && w.rainy !== ctx.rainy) return false;
  if (w.found && !w.found.every((id) => id in ctx.found)) return false;
  return true;
}

const sameSpot = (a: SecretSpot, b: SecretSpot): boolean =>
  'npc' in a ? 'npc' in b && a.npc === b.npc
    : !('npc' in b) && a.location === b.location && a.name === b.name && (a.tx === undefined || a.tx === b.tx);

/** El secreto que ahora se encuentra aquí (aún sin encontrar) y la variante del momento, o null. */
export function secretAt(spot: SecretSpot, ctx: SecretCtx, defs: readonly SecretDef[]): { def: SecretDef; variant: SecretVariant } | null {
  for (const def of defs) {
    if (def.id in ctx.found || !sameSpot(def.spot, spot) || !fits(def.when, ctx)) continue;
    const variant = def.variants.find((v) => fits(v.when, ctx));
    if (variant) return { def, variant };
  }
  return null;
}

/** Su entrada del diario: una por secreto, con id fijo. */
export function secretEntry(def: SecretDef, variant: SecretVariant, at: number): NewDiaryEntry {
  const spot = def.spot;
  const npcs = 'npc' in spot ? [spot.npc] : variant.reward?.memory ? [variant.reward.memory.npc] : [];
  return { id: `secreto:${def.id}`, type: 'discovery', at, title: variant.title, npcs, ...('npc' in spot ? {} : { place: spot.location }) };
}

/** Lo guardado, validado: sólo ids con su minuto. */
export function parseSecrets(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    for (const [k, x] of Object.entries(v)) if (typeof x === 'number' && Number.isFinite(x)) out[k] = x;
  }
  return out;
}
