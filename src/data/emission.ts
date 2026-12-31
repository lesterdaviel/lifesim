import type { BuildingStyle } from '../types/game.ts';

/**
 * GFX-06 · Emisión selectiva: de qué color y con cuánta fuerza brilla cada clase de fuente. Una fuente tiene hasta cinco
 * partes, y cada una vive en la capa que ya existía para ella:
 *
 *   núcleo      la textura que brilla (`emissive`): el rótulo, la pantalla, el faro. Nunca se repinta encima.
 *   halo        el brillo pegado a la fuente (`glow`, suma), con texturas compartidas por tamaño.
 *   dispersión  lo que tiñe el muro de alrededor (mapa de luz).
 *   superficie  el charco en la acera de delante (mapa de luz).
 *   reflejo     la raya en el suelo mojado: sólo si llueve o acaba de llover.
 *
 * Quién enciende cada fuente no se decide aquí: un local, su horario (data/places.ts); la calle, la noche.
 * Los colores y los límites, explicados en design/ART_BIBLE.md §18 y comprobados en scripts/check-emission.ts.
 */
export type EmissionKind =
  | 'home' | 'cafe' | 'food' | 'shop' | 'cool' | 'sport' | 'pharmacy' | 'hospital' | 'civic' | 'club' | 'bar' | 'neon' | 'pink' | 'metro' | 'screen' | 'vending';

export interface Emission {
  /** Color de su luz en el suelo y en el cristal. Con varios, cada hueco lleva siempre el mismo (por su número). */
  light: readonly string[];
  /** Cuánto manda ese color sobre el de la farola del barrio en el suelo (0–1). Los saturados, poco: ahí hay gente, y su piel y su ropa no se tiñen. */
  purity: number;
  /** El rótulo o la pantalla: color de su halo y su fuerza a noche cerrada. 0: no tiene halo (una placa, no un neón). */
  halo: readonly [string, number];
  /** Fuerza de lo que tiñe el muro de alrededor (mapa de luz). */
  spill: number;
  /** Cuánto se repite en el mojado, sobre lo que ya daba su fuerza: un neón se ve entero en el charco; una bombilla, menos. */
  reflect: number;
}

export const EMISSION: Readonly<Record<EmissionKind, Emission>> = {
  // Viviendas: la misma familia cálida en cuatro bombillas distintas; cada ventana, siempre la suya.
  home: { light: ['#e09848', '#e8a85e', '#d8843a', '#ecba7c'], purity: 0.2, halo: ['#e09848', 0], spill: 0, reflect: 0.8 },
  cafe: { light: ['#ffb45c'], purity: 0.35, halo: ['#ffb45c', 0.55], spill: 0.34, reflect: 1 },
  food: { light: ['#ffbe74'], purity: 0.7, halo: ['#ffae62', 0.5], spill: 0.3, reflect: 1 },
  shop: { light: ['#ffe2b8'], purity: 0.65, halo: ['#ffdca8', 0.42], spill: 0.26, reflect: 1 },
  cool: { light: ['#d4ecff'], purity: 0.7, halo: ['#a8dcff', 0.45], spill: 0.28, reflect: 1 },
  // Deporte: blanco neutro, ni cálido ni frío.
  sport: { light: ['#f4f2ee'], purity: 0.85, halo: ['#f4f2ee', 0.42], spill: 0.28, reflect: 1 },
  // La cruz es verde; la botica de dentro, blanca.
  pharmacy: { light: ['#eaf8f0'], purity: 0.85, halo: ['#5cf09a', 0.62], spill: 0.42, reflect: 1.25 },
  hospital: { light: ['#dcecff'], purity: 0.95, halo: ['#dcecff', 0.4], spill: 0.3, reflect: 1 },
  civic: { light: ['#e6ecf0'], purity: 0.65, halo: ['#dfe8f0', 0.34], spill: 0.22, reflect: 0.9 },
  // Discoteca: magenta, violeta y azul, uno por hueco.
  club: { light: ['#ff4fb4', '#a06cff', '#5a86ff'], purity: 0.5, halo: ['#ff5ab8', 0.68], spill: 0.5, reflect: 1.4 },
  // Bar de copas: ámbar hondo con el rótulo rojizo.
  bar: { light: ['#ff9f58'], purity: 0.3, halo: ['#ff7c56', 0.58], spill: 0.38, reflect: 1.2 },
  neon: { light: ['#6fe0ff'], purity: 0.6, halo: ['#6fe0ff', 0.58], spill: 0.4, reflect: 1.3 },
  pink: { light: ['#ff6cc0', '#b07aff'], purity: 0.5, halo: ['#ff6cc0', 0.6], spill: 0.42, reflect: 1.3 },
  // Fluorescente: blanco con una pizca de verde, el de los tubos del andén (data/stationLighting.ts).
  metro: { light: ['#e6f6ee'], purity: 0.8, halo: ['#a8d8ff', 0.5], spill: 0, reflect: 1.1 },
  screen: { light: ['#cfe4ff'], purity: 1, halo: ['#cfe4ff', 0.34], spill: 0, reflect: 1.1 },
  vending: { light: ['#d8f0ff'], purity: 1, halo: ['#bfe8ff', 0.34], spill: 0, reflect: 1 },
};

/** Qué clase de luz tiene cada fachada con rótulo. Una vivienda o un estilo que no está aquí lleva la de casa. */
export const STYLE_EMISSION: Readonly<Partial<Record<BuildingStyle, EmissionKind>>> = {
  cafe: 'cafe', coffee: 'cafe', bakery: 'cafe',
  restaurant: 'food', fine: 'food', gourmet: 'food', fruit: 'food',
  wine: 'bar', bar: 'bar',
  club: 'club',
  phone: 'neon', streetwear: 'neon', piercing: 'neon', arcade: 'pink', tattoo: 'pink',
  gym: 'sport', sports: 'sport', 'team-store': 'sport', megastore: 'sport', stadium: 'sport', 'boxing-club': 'sport', 'mma-gym': 'sport', dojang: 'sport',
  pharmacy: 'pharmacy',
  hospital: 'hospital', clinic: 'hospital',
  metro: 'metro',
  office: 'cool', bank: 'cool', laundry: 'cool', super: 'cool',
  police: 'civic', fire: 'civic', civic: 'civic', study: 'civic',
  fashion: 'shop', hair: 'shop', hardware: 'shop', vintage: 'shop', thrift: 'shop', records: 'shop', sneaker: 'shop', budget: 'shop', department: 'shop',
  grocer: 'shop', boutique: 'shop', jewel: 'shop', hotel: 'shop', gallery: 'shop', salon: 'shop', souvenir: 'shop', 'dance-school': 'shop',
};

/** Vehículos y semáforos: lo que se mueve o cambia no entra en el mapa de luz; todo suma, y poco. */
export const TRAFFIC_EMISSION = {
  /** El brillo del faro en su cristal. */
  headHalo: 0.5,
  /** El haz en el asfalto: seco y lo que gana mojado. */
  beam: 0.5,
  beamWet: 0.22,
  /** Piloto de posición y freno: frenar se ve de lejos. */
  tailHalo: 0.26,
  brakeHalo: 0.85,
  /** El semáforo: su halo y lo que tiñe el suelo al pie. */
  signalHalo: 0.7,
  signalPool: 0.3,
  signalReflect: 0.34,
} as const;
