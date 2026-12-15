// FUN-07 · Conjuntos guardados y lo que comenta la gente de tu ropa. Puro: sin Phaser; lo usan Menus (el armario de
// casa), WorldScene (al hablar con alguien con nombre), SaveSystem y scripts/check-outfits.ts. La ropa es la de siempre
// (data/retail.ts, systems/Retail.wear/takeOff): aquí sólo se recuerda qué llevabas y se vuelve a poner.
import type { Appearance } from '../data/appearance.ts';
import type { Place } from '../data/chat.ts';
import type { GarmentSlot } from '../data/retail.ts';
import { hashSeed, seededRng } from './MetroDaily.ts';

/** Las etiquetas las pone el jugador: el juego no decide qué es «formal» ni si está bien. */
export const OUTFIT_STYLES = {
  casual: 'casual',
  deportivo: 'deportivo',
  formal: 'formal',
  noche: 'de noche',
} as const;
export type OutfitStyle = keyof typeof OUTFIT_STYLES;
const STYLE_IDS = Object.keys(OUTFIT_STYLES) as OutfitStyle[];

export const SLOTS: readonly GarmentSlot[] = ['top', 'bottom', 'shoes', 'glasses', 'cap', 'scarf'];
/** Lo que llevas en cada hueco; sin clave, lo de siempre (o nada, en gafas, gorra y bufanda). */
export type Look = Partial<Record<GarmentSlot, string>>;

export interface OutfitState {
  v: 1;
  saved: Partial<Record<OutfitStyle, Look>>;
  /** npc → cómo te vio la última vez y qué día lo comentó (sin comentario, -1). */
  seen: Record<string, { key: string; said: number }>;
}

export const emptyOutfits = (): OutfitState => ({ v: 1, saved: {}, seen: {} });

export function lookOf(a: Appearance): Look {
  const out: Look = {};
  for (const s of SLOTS) if (a[s]) out[s] = a[s];
  return out;
}

export const lookKey = (l: Look): string => SLOTS.map((s) => l[s] ?? '-').join('|');

/** Guardar lo que llevas con esa etiqueta (sustituye al que hubiera con la misma). */
export const saveOutfit = (s: OutfitState, style: OutfitStyle, a: Appearance): OutfitState => ({ ...s, saved: { ...s.saved, [style]: lookOf(a) } });

/**
 * Ponerse un conjunto: cada hueco como se guardó. Lo que ya no tienes (lo vendiste) se queda como estaba y se dice:
 * nada se pone sin ser tuyo. Lo demás del aspecto (pelo, piel, tatuajes) no se toca.
 */
export function applyOutfit(current: Appearance, look: Look, wardrobe: readonly string[]): { appearance: Appearance; missing: string[] } {
  const next: Appearance = { ...current };
  const missing: string[] = [];
  for (const s of SLOTS) {
    const g = look[s];
    if (g === undefined) delete next[s];
    else if (wardrobe.includes(g)) next[s] = g;
    else missing.push(g);
  }
  return { appearance: next, missing };
}

/** Qué conjunto tuyo llevas puesto ahora, si es exactamente uno de los guardados. */
export function wornStyle(s: OutfitState, a: Appearance): OutfitStyle | undefined {
  const key = lookKey(lookOf(a));
  return STYLE_IDS.find((st) => s.saved[st] && lookKey(s.saved[st]!) === key);
}

/** Dónde y cuándo pega cada etiqueta, para que un comentario venga a cuento (nunca para juzgar si está bien). */
function fits(style: OutfitStyle, place: Place, hour: number): boolean {
  const night = hour >= 21 || hour < 5;
  switch (style) {
    case 'deportivo': return place === 'gym' || place === 'park';
    case 'noche': return place === 'nightlife' || night;
    case 'formal': return place === 'food' || place === 'indoors' || place === 'plaza';
    case 'casual': return !night && ['street', 'plaza', 'park', 'shop', 'residential', 'food', 'metro'].includes(place);
  }
}

const LINES: Record<OutfitStyle | 'cambio', readonly string[]> = {
  deportivo: ['Vienes preparado para sudar, ¿eh?', '¿Hoy toca entrenar? Se te ve con ganas.'],
  noche: ['Huy, ¿y esta noche adónde vas así?', 'Vas de salir. Luego me cuentas.'],
  formal: ['Qué arreglado vienes hoy. ¿Alguna ocasión?', 'Hoy vas elegante, ¿eh? ¿Celebras algo?'],
  casual: ['Así, tranquilo, de diario. Me gusta.', 'Cómodo y a tu aire, como tiene que ser.'],
  cambio: ['¿Te has cambiado de ropa? Casi no te reconozco.', 'Anda, vas distinto hoy.', 'Ese cambio de ropa no me lo esperaba.'],
};

/** Cada cuántos días, como mucho, te comenta la ropa la misma persona. */
export const REMARK_GAP = 3;

/**
 * Lo que dice alguien con nombre de tu ropa al hablarle. Sólo si te ha visto antes con otra cosa (la primera vez no
 * sabe qué llevabas), una vez por cambio y no más de una cada REMARK_GAP días. Si llevas un conjunto tuyo y el sitio o
 * la hora le pegan, lo dice por la etiqueta; si no, sólo nota el cambio. No toca la relación ni mira el precio.
 */
export function lookRemark(s: OutfitState, npc: string, a: Appearance, ctx: { place: Place; hour: number; day: number }): { state: OutfitState; line?: string } {
  const key = lookKey(lookOf(a));
  const prev = s.seen[npc];
  if (prev?.key === key) return { state: s };
  const quiet = !prev || (prev.said >= 0 && ctx.day - prev.said < REMARK_GAP);
  const seen = (said: number): OutfitState => ({ ...s, seen: { ...s.seen, [npc]: { key, said } } });
  if (quiet) return { state: seen(prev?.said ?? -1) };
  const style = wornStyle(s, a);
  const pool = style && fits(style, ctx.place, ctx.hour) ? LINES[style] : LINES.cambio;
  const line = pool[Math.floor(seededRng(hashSeed('look', npc, key, ctx.day))() * pool.length)];
  return { state: seen(ctx.day), line };
}

/** Lo guardado, validado: lo que no se entiende se descarta (las prendas que ya no existen, al ponérselo). */
export function parseOutfits(v: unknown): OutfitState {
  const out = emptyOutfits();
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  if (typeof r.saved === 'object' && r.saved) {
    for (const st of STYLE_IDS) {
      const l = (r.saved as Record<string, unknown>)[st];
      if (typeof l !== 'object' || l === null) continue;
      const look: Look = {};
      for (const sl of SLOTS) { const g = (l as Record<string, unknown>)[sl]; if (typeof g === 'string') look[sl] = g; }
      out.saved[st] = look;
    }
  }
  if (typeof r.seen === 'object' && r.seen) {
    for (const [npc, x] of Object.entries(r.seen)) {
      const o = x as Record<string, unknown>;
      if (typeof o?.key === 'string' && typeof o.said === 'number') out.seen[npc] = { key: o.key, said: o.said };
    }
  }
  return out;
}
