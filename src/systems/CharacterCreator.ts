// Sin Phaser: lo usan ui/CharacterCreator.ts y scripts/check-character.ts.
import {
  BROWS, BROWS_LABEL, BUILD_LABEL, BUILDS, EYE_COLORS, FACIAL_HAIR, FACIAL_HAIR_LABEL, HAIR_COLORS, HAIRSTYLES, HEIGHT_LABEL, HEIGHTS, JAW_LABEL, JAWS,
  SKIN_TONES, swatchColor, type Appearance, type Brows, type Build, type FacialHair, type HairStyle, type Height, type Jaw,
} from '../data/appearance.ts';
import { getGarment } from '../data/retail.ts';
import type { GameStateData } from '../types/game.ts';
import { createInitialState } from './SaveSystem.ts';
import { DEFAULT_LIFE_MODE, type LifeMode } from './Biography.ts';
import { DEFAULT_NAME, GENDER_LABEL, GENDERS, parseIdentity, PRONOUN_LABEL, PRONOUNS, type PlayerGender, type Pronouns } from './PlayerIdentity.ts';

/**
 * Creador de personaje (Alpha-04): aspecto y nombre; desde CHAR-02 también identidad, pronombres, cuerpo y cara. Nada de esto toca dinero, forma física, cuerpo para
 * chocar ni ninguna regla: el resultado es GameStateData.identity, appearance.player y la ropa del armario.
 *
 * La ropa sale del catálogo de siempre (data/retail.ts), no de otro: lo elegido entra en el armario como si
 * se hubiera comprado y se puede cambiar luego en casa o en las tiendas. `null` es la ropa de serie del
 * jugador (sudadera, vaquero y zapatillas: TextureFactory.PLAYER_COLORS).
 */

export interface CreatorDraft {
  name: string;
  /**
   * CHAR-02 · quién es: identidad, pronombres y si es trans, por separado (null/false: sin especificar). Elegir
   * Mujer u Hombre trae su aspecto de partida (GENDER_LOOK) en lo que no se haya tocado; pronombres y trans no cambian
   * el aspecto. «Al azar» y «De serie» no los tocan: no son aspecto.
   */
  gender: PlayerGender | null;
  /** Sólo cuenta con gender 'other'. */
  genderLabel: string;
  trans: boolean;
  pronouns: Pronouns | null;
  /** CHAR-02 · cuerpo y cara, para cualquier identidad. */
  build: Build;
  height: Height;
  brows: Brows | null;
  jaw: Jaw | null;
  facialHair: FacialHair | null;
  skin: string;
  hair: HairStyle;
  hairColor: string;
  eyes: string;
  top: string | null;
  bottom: string | null;
  shoes: string | null;
}

export type CreatorCategory = Exclude<keyof CreatorDraft, 'name' | 'genderLabel'>;
export const CATEGORIES: readonly CreatorCategory[] = [
  'gender', 'pronouns', 'trans',
  'build', 'height', 'skin', 'eyes', 'brows', 'jaw', 'facialHair',
  'hair', 'hairColor', 'top', 'bottom', 'shoes',
];

/** Prendas para empezar: básicas, de las que hay en las tiendas del barrio, ninguna pieza única. */
const START_TOPS = ['camiseta-basica', 'camiseta-grafica', 'camiseta-raya', 'camiseta-mostaza', 'camiseta-tirantes', 'sudadera-lila', 'sudadera-entreno', 'camisa-cuadros', 'rebeca-punto'];
const START_BOTTOMS = ['vaquero-gastado', 'pitillo-claro', 'cargo-negro', 'chandal-gris', 'jogger-verde', 'pana-marron'];
const START_SHOES = ['lona-blanca', 'zapatilla-retro', 'bota-cuero'];

/** Lo que se puede elegir en cada categoría, en orden. */
export const OPTIONS: { readonly [K in CreatorCategory]: readonly CreatorDraft[K][] } = {
  gender: [null, ...GENDERS],
  pronouns: [null, ...PRONOUNS],
  trans: [false, true],
  build: BUILDS,
  height: HEIGHTS,
  brows: [null, ...BROWS],
  jaw: [null, ...JAWS],
  facialHair: [null, ...FACIAL_HAIR],
  skin: SKIN_TONES.map((s) => s.id),
  hair: HAIRSTYLES.map((h) => h.id),
  hairColor: HAIR_COLORS.map((s) => s.id),
  eyes: EYE_COLORS.map((s) => s.id),
  top: [null, ...START_TOPS],
  bottom: [null, ...START_BOTTOMS],
  shoes: [null, ...START_SHOES],
};

export const CATEGORY_LABEL: Readonly<Record<CreatorCategory, string>> = {
  gender: 'Identidad',
  pronouns: 'Pronombres',
  trans: 'Trans',
  build: 'Constitución',
  height: 'Estatura',
  brows: 'Cejas',
  jaw: 'Mandíbula',
  facialHair: 'Vello facial',
  skin: 'Piel',
  hair: 'Peinado',
  hairColor: 'Color de pelo',
  eyes: 'Ojos',
  top: 'Arriba',
  bottom: 'Abajo',
  shoes: 'Calzado',
};

const SERIES: Readonly<Record<'top' | 'bottom' | 'shoes', string>> = { top: 'Sudadera naranja (de serie)', bottom: 'Vaquero oscuro (de serie)', shoes: 'Zapatillas negras (de serie)' };

/** El nombre de la opción elegida, para el botón y el lector de pantalla. */
export function optionLabel(category: CreatorCategory, value: string | boolean | null): string {
  if (category === 'gender') return value ? GENDER_LABEL[value as PlayerGender] : 'Sin especificar';
  if (category === 'pronouns') return value ? PRONOUN_LABEL[value as Pronouns] : 'Sin especificar';
  if (category === 'trans') return value ? 'Sí' : 'Sin indicar';
  if (category === 'build') return BUILD_LABEL[value as Build];
  if (category === 'height') return HEIGHT_LABEL[value as Height];
  if (category === 'brows') return value ? BROWS_LABEL[value as Brows] : 'Normales';
  if (category === 'jaw') return value ? JAW_LABEL[value as Jaw] : 'Normal';
  if (category === 'facialHair') return value ? FACIAL_HAIR_LABEL[value as FacialHair] : 'Sin vello';
  if (typeof value === 'boolean') return String(value);
  if (category === 'top' || category === 'bottom' || category === 'shoes') return value ? getGarment(value).name : SERIES[category];
  if (category === 'hair') return HAIRSTYLES.find((h) => h.id === value)?.name ?? String(value);
  const list = category === 'skin' ? SKIN_TONES : category === 'hairColor' ? HAIR_COLORS : EYE_COLORS;
  return list.find((s) => s.id === value)?.name ?? String(value);
}

/** La muestra de color de la opción (piel, pelo, ojos, prenda), o undefined si no es de color (el peinado). */
export function optionColor(category: CreatorCategory, value: string | boolean | null): string | undefined {
  if (typeof value === 'boolean') return undefined;
  if (category === 'skin') return swatchColor(SKIN_TONES, value ?? undefined);
  if (category === 'hairColor') return swatchColor(HAIR_COLORS, value ?? undefined);
  if (category === 'eyes') return swatchColor(EYE_COLORS, value ?? undefined);
  if (category === 'top') return value ? getGarment(value).color : '#c9743f';
  if (category === 'bottom') return value ? getGarment(value).color : '#3c4152';
  if (category === 'shoes') return value ? getGarment(value).color : '#23262f';
  return undefined;
}

/** El personaje de serie: el mismo que llevaba una partida nueva antes del creador. */
export const BASE_DRAFT: CreatorDraft = {
  name: DEFAULT_NAME, gender: null, genderLabel: '', trans: false, pronouns: null,
  build: 'average', height: 'average', brows: null, jaw: null, facialHair: null,
  skin: 'piel-4', hair: 'short', hairColor: 'negro', eyes: 'oscuro', top: null, bottom: null, shoes: null,
};

/** Lo que no es aspecto de `from` (nombre e identidad) sobre `d`. */
export function keepIdentity(d: CreatorDraft, from: CreatorDraft): CreatorDraft {
  const { name, gender, genderLabel, trans, pronouns } = from;
  return { ...d, name, gender, genderLabel, trans, pronouns };
}

/**
 * El aspecto de partida de cada identidad: la misma presentación con que se viste a la gente de la calle
 * (systems/Population: melena, curvas, cejas finas y sin vello; corte clásico y complexión media). Es un punto de
 * partida, no una regla: todo se puede cambiar después. No binario, otra o sin especificar no traen ninguno (no se
 * deduce un aspecto de ellas).
 */
export const GENDER_LOOK: Readonly<Partial<Record<PlayerGender, Partial<Pick<CreatorDraft, 'hair' | 'build' | 'brows' | 'jaw' | 'facialHair'>>>>> = {
  woman: { hair: 'long', build: 'curvy', brows: 'fine', jaw: 'narrow', facialHair: null },
  man: { hair: BASE_DRAFT.hair, build: BASE_DRAFT.build, brows: BASE_DRAFT.brows, jaw: BASE_DRAFT.jaw, facialHair: BASE_DRAFT.facialHair },
};

/** Con esa identidad: su aspecto de partida en lo que el jugador no ha elegido a mano (`touched`); lo elegido se queda. */
export function withGender(d: CreatorDraft, gender: PlayerGender | null, touched: ReadonlySet<CreatorCategory> = new Set()): CreatorDraft {
  const look = gender ? GENDER_LOOK[gender] : undefined;
  const next: CreatorDraft = { ...d, gender };
  if (!look) return next;
  for (const [k, v] of Object.entries(look) as [keyof typeof look, never][]) if (!touched.has(k)) next[k] = v;
  return next;
}

/** La opción siguiente (dir 1) o anterior (-1) de una categoría, dando la vuelta. La identidad trae su aspecto de partida. */
export function cycle(d: CreatorDraft, category: CreatorCategory, dir: 1 | -1, touched?: ReadonlySet<CreatorCategory>): CreatorDraft {
  const list = OPTIONS[category] as readonly (string | boolean | null)[];
  const at = Math.max(0, list.indexOf(d[category]));
  const value = list[(at + dir + list.length) % list.length];
  if (category === 'gender') return withGender(d, value as PlayerGender | null, touched);
  return { ...d, [category]: value };
}

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/**
 * ¿Se lee el pelo contra la cara? A 16 px, un pelo casi del color de la piel hace desaparecer la cabeza
 * (flequillo y frente se funden). Se mide la distancia de color, no sólo el brillo: un pelirrojo sobre piel
 * oscura se distingue por el tono aunque brillen parecido. Sin pelo no hay nada que leer.
 */
export function readable(d: CreatorDraft): boolean {
  if (d.hair === 'bald') return true;
  const [a, b] = [rgb(swatchColor(HAIR_COLORS, d.hairColor)!), rgb(swatchColor(SKIN_TONES, d.skin)!)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= 40;
}

/** Generador con semilla (mulberry32): la misma semilla, el mismo personaje. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Un aspecto al azar con esa semilla: nombre e identidad se conservan (no son aspecto) y el cuerpo y la cara salen
 * sin mirar el género. Nunca uno con el pelo fundido en la cara.
 */
export function randomDraft(seed: number, keep: Partial<CreatorDraft> = BASE_DRAFT): CreatorDraft {
  const from = { ...BASE_DRAFT, ...keep };
  const next = rng(seed);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(next() * list.length)];
  // Pocos intentos bastan (la mayoría de las combinaciones se leen) y siempre acaba: si no, el de serie.
  for (let i = 0; i < 12; i++) {
    const d: CreatorDraft = keepIdentity({
      ...BASE_DRAFT,
      build: pick(OPTIONS.build),
      height: pick(OPTIONS.height),
      brows: pick(OPTIONS.brows),
      jaw: pick(OPTIONS.jaw),
      facialHair: pick(OPTIONS.facialHair),
      skin: pick(OPTIONS.skin),
      hair: pick(OPTIONS.hair),
      // Los tintes (los dos últimos), sólo de vez en cuando.
      hairColor: pick(next() < 0.85 ? OPTIONS.hairColor.slice(0, -2) : OPTIONS.hairColor),
      eyes: pick(OPTIONS.eyes),
      top: pick(OPTIONS.top),
      bottom: pick(OPTIONS.bottom),
      shoes: pick(OPTIONS.shoes),
    }, from);
    if (readable(d)) return d;
  }
  return keepIdentity(BASE_DRAFT, from);
}

/** El aspecto que se guarda (appearance.player): ids, nunca colores ni objetos. Lo de serie no se escribe. */
export function draftAppearance(d: CreatorDraft): Appearance {
  const a: Appearance = { hair: d.hair, skin: d.skin, hairColor: d.hairColor, eyes: d.eyes };
  if (d.build !== 'average') a.build = d.build;
  if (d.height !== 'average') a.height = d.height;
  if (d.brows) a.brows = d.brows;
  if (d.jaw) a.jaw = d.jaw;
  if (d.facialHair) a.facialHair = d.facialHair;
  if (d.top) a.top = d.top;
  if (d.bottom) a.bottom = d.bottom;
  if (d.shoes) a.shoes = d.shoes;
  return a;
}

/**
 * La partida nueva de ese personaje: la inicial de siempre (dinero, reloj, sitio, nadie conocido) con su nombre,
 * su aspecto y lo que lleva puesto en el armario. Nada sale de una partida anterior.
 */
export function newGameState(d: CreatorDraft, lifeMode: LifeMode = DEFAULT_LIFE_MODE): GameStateData {
  const base = createInitialState();
  const worn = [d.top, d.bottom, d.shoes].filter((g): g is string => g !== null);
  // VID-14 · 'free' no se escribe (sin la clave se lee 'free').
  // La identidad pasa por el mismo filtro que al cargar: lo no elegido no se escribe.
  const identity = parseIdentity({ name: d.name, gender: d.gender, genderLabel: d.genderLabel, trans: d.trans, pronouns: d.pronouns });
  return { ...base, identity, appearance: { player: draftAppearance(d) }, wardrobe: worn, ...(lifeMode === 'full' ? { lifeMode } : {}) };
}
