// Sin Phaser: la geometría y el color de la luz del sol y de la oclusión. Los pintan world/Lighting (lo que cambia con la
// hora) y world/LocationBuilder (lo fijo, horneado una vez); los comprueba scripts/check-sunlight.ts.
import { TILE } from '../config/constants.ts';
import type { LocationDef } from '../types/game.ts';
import type { Weather } from './Weather.ts';

/**
 * El sol del barrio: hacia dónde caen las sombras, cuánto se alargan y cuánto
 * se notan. Sale a las 6:30 por el este (sombras largas hacia el oeste), a
 * mediodía las deja cortas y un poco al sureste (la luz del noroeste de todo el
 * arte, ART_BIBLE §5) y se pone a las 20:30 con sombras largas hacia el este.
 * De noche, nada: la luz la ponen las farolas.
 */
export interface Sun {
  /** Dirección de la sombra (unitaria, en px de mundo). */
  dx: number;
  dy: number;
  /** Largo relativo: 1 a media mañana; más de 2 al amanecer y al atardecer. */
  length: number;
  /** Cuánto llega de luz directa, de 0 a 1: lo que quita la sombra. El resto es la luz del cielo. */
  strength: number;
  /** Altura del sol, de 0 (a ras) a 1 (mediodía): de ella sale el color de la sombra. */
  elevation: number;
}

const SUNRISE = 6.5;
const SUNSET = 20.5;
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** Con tiempo, las nubes y la niebla reparten la luz: queda poca directa y casi no hay sombra. */
export function sunAt(hour: number, w?: Pick<Weather, 'cloud' | 'fog'>): Sun {
  const t = (hour - SUNRISE) / (SUNSET - SUNRISE);
  if (t <= 0 || t >= 1) return { dx: 0, dy: 1, length: 0, strength: 0, elevation: 0 };
  const elevation = Math.sin(Math.PI * t);
  const x = -1 + 2.2 * t;
  const y = 0.35 + 0.35 * elevation;
  const n = Math.hypot(x, y);
  return {
    dx: x / n,
    dy: y / n,
    length: clamp(0.6 / Math.max(elevation, 0.05), 0.6, 2.6),
    // Con el sol a ras, la sombra se funde con la penumbra de la hora; HD-03: aguanta hasta casi la puesta,
    // que es cuando las sombras largas cuentan la hora.
    strength: clamp(elevation * 10, 0, 1) * (1 - (w?.cloud ?? 0) * 0.9) * (1 - (w?.fog ?? 0) * 0.8),
    elevation,
  };
}

// ------------------------------------------------------------------- color

export function mix(a: number, b: number, k: number): number {
  const ch = (shift: number): number => Math.round(((a >> shift) & 255) + ((((b >> shift) & 255) - ((a >> shift) & 255)) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Canal a canal: `a` por `b` (0xffffff no cambia nada). */
export function multiply(a: number, b: number): number {
  const ch = (s: number): number => Math.round((((a >> s) & 255) * ((b >> s) & 255)) / 255);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

/** Color de la sombra del sol: el azul del cielo, no negro. Con el sol bajo, violeta (el complementario del oro); nublado, gris. */
const SHADE_HIGH = 0x6a6f9a;
const SHADE_LOW = 0x5a4c8e;
const SHADE_GREY = 0x747a88;
/** Cuánto oscurece como mucho (sobre el blanco del mediodía). */
const SHADE_MAX = 0.46;

/** Cuánto lleva cada barrio la sombra hacia su color; el resto sigue siendo el de la hora. */
const SHADE_OWN = 0.6;

/**
 * Lo que alumbra a la sombra: `lit` (directa + cielo) sin la directa. Nunca más claro que `lit` en ningún canal.
 * `own`: color y peso de la sombra del barrio (data/colorGrading.ts).
 */
export function shadeColor(lit: number, sun: Sun, cloud: number, own?: readonly [number, number]): number {
  const low = Math.min(1, sun.elevation * 2.5);
  const hour = mix(SHADE_LOW, SHADE_HIGH, low);
  const tint = mix(own ? mix(hour, own[0], SHADE_OWN) : hour, SHADE_GREY, clamp(cloud, 0, 1));
  const shade = mix(lit, tint, SHADE_MAX * (own?.[1] ?? 1) * (1.25 - 0.25 * low) * sun.strength);
  const ch = (s: number): number => Math.min((lit >> s) & 255, (shade >> s) & 255) << s;
  return ch(16) | ch(8) | ch(0);
}

// --------------------------------------------------------------- geometría

/** Altura que echa sombra por cada px de alto dibujado: el dibujo enseña de frente y desde arriba a la vez. */
export const CAST_PER_PX = 0.34;

export interface Box { x: number; y: number; w: number; h: number }

/** Lo que echa sombra al sol: la huella de un edificio con su altura, o la base de algo que está en la calle. */
export interface Caster extends Box {
  /** Altura en px: lo que se alarga la sombra con el sol a media altura. */
  height: number;
  /** Mancha de copa al final de la sombra (árboles). */
  blob?: readonly [number, number];
  /** Mobiliario bajo: su sombra sólo se pinta con `QUALITY.shadowDetail` ≥ 1. */
  minor?: true;
}

/** Hasta dónde llega la sombra de algo de esa altura: proporcional a ella. */
export const shadowTip = (height: number, sun: Sun): readonly [number, number] => [sun.dx * height * sun.length, sun.dy * height * sun.length];

/** Si (x, y) cae en la sombra de la caja barrida hasta (ox, oy): mirando hacia el sol, la caja se cruza por medio. */
export function inShade(x: number, y: number, b: Box, ox: number, oy: number): boolean {
  let from = 0;
  let to = 1;
  for (const [p, d, lo, hi] of [[x, ox, b.x, b.x + b.w], [y, oy, b.y, b.y + b.h]] as const) {
    if (Math.abs(d) < 1e-6) {
      if (p < lo || p > hi) return false;
      continue;
    }
    const a = (p - lo) / d;
    const c = (p - hi) / d;
    from = Math.max(from, Math.min(a, c));
    to = Math.min(to, Math.max(a, c));
  }
  return from <= to;
}

// ------------------------------------------------------- cuándo se repinta

/** Lo que se ve del mapa de luz: sus colores (cielo, suelo, sombra, zonas) y dónde acaba la sombra de una casa. */
export interface LightLook {
  colors: readonly number[];
  tip: readonly [number, number];
}

/** Altura de referencia de `LightLook.tip`: una casa de dos plantas. */
export const TIP_HEIGHT = 43;
/** Menos de tres niveles de color o de dos píxeles de sombra no se notan: no se repinta. */
const COLOR_STEP = 3;
const TIP_STEP = 2;

/** Se compara con lo último PINTADO, no con el minuto anterior: los cambios lentos se acaban viendo. */
export function perceptible(a: LightLook | null, b: LightLook): boolean {
  if (!a || a.colors.length !== b.colors.length) return true;
  if (Math.hypot(a.tip[0] - b.tip[0], a.tip[1] - b.tip[1]) >= TIP_STEP) return true;
  return a.colors.some((c, i) => [16, 8, 0].some((s) => Math.abs(((c >> s) & 255) - ((b.colors[i] >> s) & 255)) >= COLOR_STEP));
}

// ------------------------------------------------------ oclusión ambiental

export interface AoRect extends Box { a: number }

/** Lado del rincón más oscuro entre dos muros, en px. */
const CORNER = 6;
/** Intensidad de toda la oclusión: que se lea a escala de juego. */
const AO_GAIN = 1.5;
const cache = new WeakMap<LocationDef, readonly AoRect[]>();

/**
 * Oclusión ambiental fija de un sitio: el cielo llega menos donde dos superficies se encuentran. Fuera, los costados y
 * la espalda de cada edificio (el pie de la fachada ya lo pone LocationBuilder), los rincones entre dos y el hueco de
 * cada puerta; dentro, los rincones de la sala. No depende del sol: se calcula una vez por sitio y se hornea en el suelo.
 */
export function ambientOcclusion(def: LocationDef, solidFloor: (ch: string | undefined) => boolean): readonly AoRect[] {
  const known = cache.get(def);
  if (known) return known;
  const out: AoRect[] = [];
  const outside = def.kind === 'exterior';
  const taken = new Set<string>();
  for (const b of def.buildings ?? []) for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) taken.add(`${x},${y}`);
  const wall = (x: number, y: number): boolean => (outside ? taken.has(`${x},${y}`) : solidFloor(def.ground[y]?.[x]));
  def.ground.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      if (wall(tx, ty)) continue;
      const [n, s, w, e] = [wall(tx, ty - 1), wall(tx, ty + 1), wall(tx - 1, ty), wall(tx + 1, ty)];
      const px = tx * TILE;
      const py = ty * TILE;
      if (outside) {
        if (w) [0.16, 0.1, 0.05].forEach((a, i) => out.push({ x: px + i, y: py, w: 1, h: TILE, a }));
        if (e) [0.16, 0.1, 0.05].forEach((a, i) => out.push({ x: px + TILE - 1 - i, y: py, w: 1, h: TILE, a }));
        if (s) [0.1, 0.05].forEach((a, i) => out.push({ x: px, y: py + TILE - 1 - i, w: TILE, h: 1, a }));
      }
      // Rincón: un triángulo en escalones de 2 px, tenue; suma a los dos muros sin llegar a mancha.
      for (const [onY, onX, down, right] of [[n, w, false, false], [n, e, false, true], [s, w, true, false], [s, e, true, true]] as const) {
        if (!onY || !onX) continue;
        for (let i = 0; i < CORNER; i += 2) {
          const len = CORNER - i;
          out.push({ x: right ? px + TILE - len : px, y: down ? py + TILE - 2 - i : py + i, w: len, h: 2, a: 0.08 });
        }
      }
    }
  });
  // La puerta va metida en el muro: las jambas y el umbral, en penumbra. Las de volumen se pintan en su propia pieza.
  if (outside) for (const b of def.buildings ?? []) {
    if (b.doorX === undefined || b.front !== 's' || b.volume || b.style === 'metro') continue;
    const x = b.doorX * TILE;
    const foot = (b.ty + b.h) * TILE;
    out.push({ x: x + 3, y: foot - 20, w: 1, h: 17, a: 0.16 }, { x: x + 12, y: foot - 20, w: 1, h: 17, a: 0.16 }, { x: x + 3, y: foot - 4, w: 10, h: 1, a: 0.18 });
  }
  for (const r of out) r.a *= AO_GAIN;
  cache.set(def, out);
  return out;
}
