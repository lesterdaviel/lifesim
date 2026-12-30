// Sin Phaser: qué es cada superficie y cómo se comporta. Lo pinta world/MaterialView; lo comprueba scripts/check-materials.ts.
import type { LocationDef } from '../types/game.ts';
import { TILE } from '../config/constants.ts';

export function hash(a: number, b = 0, c = 0): number {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x1b873593, 0x27d4eb2f);
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d);
  h ^= h >>> 12;
  return (h >>> 0) / 4294967296;
}

/** Ruido de valor suave: tandas amplias de tono, no motas. */
export function batch(x: number, y: number, cell: number, seed: number): number {
  const gx = x / cell;
  const gy = y / cell;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);
  const fx = gx - ix;
  const fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const v = (i: number, j: number): number => hash(i, j, seed);
  const top = v(ix, iy) + (v(ix + 1, iy) - v(ix, iy)) * sx;
  const bottom = v(ix, iy + 1) + (v(ix + 1, iy + 1) - v(ix, iy + 1)) * sx;
  return (top + (bottom - top) * sy) * 2 - 1;
}

export type MaterialId = 'asphalt' | 'granite' | 'concrete' | 'brick' | 'glass' | 'steel' | 'aluminium' | 'wood' | 'ceramic' | 'vegetation' | 'water' | 'fabric';

export interface MaterialProps {
  /** Color del brillo: el de base llevado hacia el cielo. El color base del material es el del arte que ya hay debajo. */
  base: string;
  /** Rugosidad simulada, 0–1: rompe el reflejo y lo hace corto. */
  rough: number;
  /** Cuánto refleja, 0–1. */
  reflect: number;
  /** Cuánto oscurece empapado, 0–1 (alfa del velo de mojado). */
  wet: number;
  /** Fuerza de su brillo al sol, 0–1. */
  shine: number;
  /** Fuerza de su relieve propio, 0–1. */
  variation: number;
  /** Parte del brillo que queda sin sol directo, con la luz del cielo, 0–1. */
  ambient: number;
  /** Relieve en ese píxel del mundo, de −1 (hondo) a 1 (al sol): un dibujo distinto por material, no un ruido común. */
  relief: (x: number, y: number) => number;
  /** Dónde brilla, de 0 a 1; `step`, por dónde va el sol (el brillo se corre con él). */
  gloss: (x: number, y: number, step: number) => number;
}

const mod = (n: number, m: number): number => ((n % m) + m) % m;
const none = (): number => 0;

export const MATERIALS: Readonly<Record<MaterialId, MaterialProps>> = {
  // Árido suelto en granos de dos píxeles y tramos pulidos por las ruedas.
  asphalt: {
    base: '#8fa0b8', rough: 0.55, reflect: 0.5, wet: 0.3, shine: 0, variation: 0.1, ambient: 0,
    relief: (x, y) => {
      const h = hash(x >> 1, y, 401);
      return h < 0.05 ? -1 : h > 0.965 ? 0.9 : batch(x, y, 34, 402) > 0.4 ? 0.25 : 0;
    },
    gloss: none,
  },
  // Cristales: manchas de feldespato de forma irregular, y mica suelta que destella.
  granite: {
    base: '#fff4e0', rough: 0.35, reflect: 0.6, wet: 0.09, shine: 0.4, variation: 0.12, ambient: 0.2,
    relief: (x, y) => {
      const b = batch(x, y, 3.3, 411);
      return b > 0.52 ? 0.7 : b < -0.52 ? -0.75 : 0;
    },
    gloss: (x, y, step) => (hash(x, y, 412 + step) > 0.996 ? 1 : 0),
  },
  // Poros con su labio de luz debajo, y desgaste en zonas amplias.
  concrete: {
    base: '#b9c4d2', rough: 0.8, reflect: 0.22, wet: 0.17, shine: 0, variation: 0.12, ambient: 0,
    relief: (x, y) => {
      const [cx, cy] = [Math.floor(x / 7), Math.floor(y / 6)];
      if (hash(cx, cy, 421) < 0.42) {
        const [px, py] = [cx * 7 + 1 + Math.floor(hash(cx, cy, 422) * 5), cy * 6 + 1 + Math.floor(hash(cx, cy, 423) * 4)];
        if (y === py && (x === px || (x === px + 1 && hash(cx, cy, 424) < 0.5))) return -1;
        if (y === py + 1 && x === px) return 0.6;
      }
      const wear = batch(x, y, 26, 425);
      return wear > 0.45 ? 0.35 : wear < -0.45 ? -0.35 : 0;
    },
    gloss: none,
  },
  // Cada pieza se coció a su manera: el tono cambia de ladrillo a ladrillo (4 × 3, a matajunta).
  brick: {
    base: '#c9a090', rough: 0.9, reflect: 0.08, wet: 0.16, shine: 0, variation: 0.14, ambient: 0,
    relief: (x, y) => {
      const row = Math.floor(y / 3);
      if (mod(y, 3) === 2) return 0;
      const h = hash(Math.floor((x + mod(row, 2) * 2) / 4), row, 431);
      return h < 0.14 ? -1 : h > 0.88 ? 0.8 : 0;
    },
    gloss: none,
  },
  // Liso: sólo el cielo en diagonal, una banda ancha y su eco, que cruzan de una luna a la siguiente. Entre ellas se ve dentro.
  glass: {
    base: '#dcecff', rough: 0.03, reflect: 0.9, wet: 0, shine: 0.34, variation: 0, ambient: 0.45,
    relief: none,
    gloss: (x, y, step) => {
      const d = mod(x + Math.floor(y / 2) - step * 2, 34);
      return d < 4 ? 1 : d === 6 || d === 7 ? 0.55 : 0;
    },
  },
  // Cepillado: vetas horizontales de largo desigual y un destello corto que baja o sube con el sol.
  steel: {
    base: '#ffffff', rough: 0.2, reflect: 0.7, wet: 0.04, shine: 0.6, variation: 0.14, ambient: 0.3,
    relief: (x, y) => {
      const h = hash(Math.floor((x + Math.floor(hash(y, 441) * 9)) / 9), y, 442);
      return h < 0.2 ? -0.7 : h > 0.8 ? 0.7 : 0;
    },
    gloss: (_x, y, step) => [1, 0.6, 0.3][mod(y - step, 15)] ?? 0,
  },
  // Perfil extruido: líneas verticales finas y puntos de luz espaciados a lo largo.
  aluminium: {
    base: '#f4f8ff', rough: 0.3, reflect: 0.55, wet: 0.03, shine: 0.45, variation: 0.1, ambient: 0.3,
    relief: (x) => (mod(x, 5) === 0 ? 0.6 : mod(x, 5) === 3 ? -0.5 : 0),
    gloss: (x, y, step) => (mod(x + y - step, 13) < 2 ? 1 : 0),
  },
  // Veta larga a lo alto de la tabla, que ondula, y algún nudo.
  wood: {
    base: '#e8cfa8', rough: 0.7, reflect: 0.12, wet: 0.2, shine: 0, variation: 0.15, ambient: 0,
    relief: (x, y) => {
      const v = x + Math.round(Math.sin(y / 6 + Math.floor(x / 5)) * 0.8);
      const h = hash(v, y >> 4, 451);
      return h < 0.24 ? -0.8 : h > 0.84 ? 0.6 : 0;
    },
    gloss: none,
  },
  // Pieza vidriada de 8 × 6: tono por pieza y un punto de esmalte en su esquina alta.
  ceramic: {
    base: '#fff0dc', rough: 0.3, reflect: 0.4, wet: 0.08, shine: 0.3, variation: 0.1, ambient: 0.25,
    relief: (x, y) => {
      const h = hash(Math.floor(x / 8), Math.floor(y / 6), 461);
      return h < 0.2 ? -0.7 : h > 0.82 ? 0.7 : 0;
    },
    gloss: (x, y) => (mod(x, 8) === 2 && mod(y, 6) === 1 && hash(Math.floor(x / 8), Math.floor(y / 6), 462) > 0.6 ? 1 : 0),
  },
  // Matas: masas de cinco píxeles con la punta al sol y el pie en sombra.
  vegetation: {
    base: '#cfe6b0', rough: 0.85, reflect: 0.1, wet: 0.12, shine: 0, variation: 0.11, ambient: 0,
    relief: (x, y) => {
      const [here, above] = [batch(x, y, 5, 471) > 0.25, batch(x, y - 1, 5, 471) > 0.25];
      return here && !above ? 0.9 : !here && above ? -0.9 : 0;
    },
    gloss: none,
  },
  // Lámina quieta: rayas de cielo horizontales que se quiebran.
  water: {
    base: '#b4cae6', rough: 0.05, reflect: 0.95, wet: 0.32, shine: 0.5, variation: 0.1, ambient: 0.6,
    relief: (x, y) => (mod(y + Math.round(Math.sin(x / 7)), 6) === 0 ? 0.6 : 0),
    gloss: (x, y) => (mod(y + Math.round(Math.sin(x / 7) * 1.4), 5) === 0 && hash(x >> 2, y, 481) > 0.35 ? 1 : 0),
  },
  // Lona: pliegues a lo alto cada ocho píxeles y la trama, apenas, en el lomo.
  fabric: {
    base: '#ffffff', rough: 0.95, reflect: 0.03, wet: 0.22, shine: 0, variation: 0.16, ambient: 0,
    relief: (x, y) => [0.7, mod(y, 2) ? 0.3 : 0, 0, 0, 0, -0.35, -0.9, 0][mod(x, 8)],
    gloss: none,
  },
};

/** De qué es cada suelo de la rejilla (world/tiles). Sin entrada, sin material: se queda como está. */
const GROUND: Readonly<Record<string, MaterialId>> = {
  '.': 'asphalt', ':': 'asphalt', '=': 'asphalt', z: 'asphalt', b: 'asphalt', u: 'asphalt', l: 'asphalt',
  P: 'granite', '~': 'granite', c: 'granite', ',': 'concrete', T: 'ceramic', g: 'vegetation', V: 'vegetation', a: 'water',
};
export const groundMaterial = (ch: string | undefined): MaterialId | undefined => (ch === undefined ? undefined : GROUND[ch]);

/** El material del suelo en ese punto (px de mundo), si cae en una zona con materiales (LocationDef.materials). */
export function materialAt(def: LocationDef, x: number, y: number): MaterialId | undefined {
  const [tx, ty] = [Math.floor(x / TILE), Math.floor(y / TILE)];
  return def.materials?.some((r) => tx >= r.tx && tx < r.tx + r.w && ty >= r.ty && ty < r.ty + r.h) ? groundMaterial(def.ground[ty]?.[tx]) : undefined;
}

/** Donde el suelo hace panza y el agua se queda en lámina: siempre los mismos sitios. */
export const pools = (m: MaterialId, x: number, y: number): boolean => (m === 'asphalt' || m === 'granite') && batch(x, y * 2, 26, 491) > 0.6;

/**
 * Dónde se ve el cielo en la película de agua, según de qué es lo mojado: el asfalto, a rayas largas y a rodales, donde lo
 * han pulido las ruedas; el granito, sólo en rodales sueltos y cortos; la teja vidriada, en su punto de esmalte; la lámina,
 * en sus ondas. Lo poroso (hormigón, ladrillo, lona, madera) se bebe el agua: oscurece y no brilla.
 */
export function film(m: MaterialId, x: number, y: number): boolean {
  if (m === 'water') return MATERIALS.water.gloss(x, y, 0) > 0;
  if (m === 'ceramic') return MATERIALS.ceramic.gloss(x, y, 0) > 0;
  if (m === 'asphalt') return batch(x, y * 3, 34, 512) > 0.05 && hash(Math.floor((x + (y * 5) % 11) / 11), y, 511) < 0.1;
  return m === 'granite' && batch(x, y * 3, 24, 513) > 0.5 && hash(Math.floor((x + (y * 3) % 6) / 6), y, 514) < 0.12;
}

/** El reflejo de una luz en el suelo mojado: tramos bajo ella, más largo y entero cuanto más liso y reflectante. */
export function streak(m: MaterialId, seed: number): readonly { dy: number; w: number; a: number }[] {
  const { rough, reflect } = MATERIALS[m];
  const n = Math.round(2 + reflect * 6);
  return Array.from({ length: n }, (_, i) => ({ dy: 2 + i * 4, w: 1 + Math.round(hash(seed, i, 501) * (1 + rough * 4)), a: reflect * (1 - i / n) }))
    .filter((_, i) => i === 0 || hash(seed, i, 502) > rough * 0.45);
}
