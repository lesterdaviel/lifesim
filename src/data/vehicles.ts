/**
 * Vehículos de la calle. Un tipo nuevo es una entrada aquí: el tráfico
 * (systems/Traffic.ts) sólo lee su largo, su ritmo y sus pesos, y el arte
 * (world/VehicleArt.ts) su silueta. Ni una línea de lógica por tipo.
 *
 * Escala de calzada comprimida, la misma de siempre: un turismo ocupa 2 tiles
 * de carril; el resto va en proporción (un autobús, dos coches y medio).
 * De perfil y en 3/4 hacia el sur: se ve el costado sur y un filo de techo.
 */

/** Silueta: cómo se reparte el perfil entre capó, cabina y caja. */
export type VehicleShape = 'city' | 'hatch' | 'sedan' | 'coupe' | 'wagon' | 'suv-compact' | 'suv' | 'van' | 'bus' | 'coach' | 'box-truck' | 'garbage' | 'pickup';

/**
 * Las cinco familias de turismo que se reconocen en la calle, por silueta: lo que el ojo agrupa a zoom normal
 * (corto y alto, dos volúmenes, alto y cuadrado, caja con cristal sólo delante, largo y bajo). El resto de
 * carrocerías (autobús, camión, servicio) no es un turismo y no tiene familia.
 */
export type CarArchetype = 'urbano' | 'compacto' | 'suv' | 'furgoneta' | 'berlina';
export const ARCHETYPE_OF: Partial<Record<VehicleShape, CarArchetype>> = {
  city: 'urbano',
  hatch: 'compacto', wagon: 'compacto',
  'suv-compact': 'suv', suv: 'suv',
  van: 'furgoneta',
  sedan: 'berlina', coupe: 'berlina',
};

/** Franjas del día con tráfico distinto. */
export type TrafficBand = 'dawn' | 'morning' | 'midday' | 'evening' | 'night';

/** Tipo de vía: una avenida lleva autobuses y camiones; una calle de barrio, poco más que coches. */
export type RoadKind = 'avenue' | 'residential';

/**
 * Lo único que systems/Traffic.ts sabe de quien va por un carril: cuánto ocupa,
 * a qué ritmo va y cuánto abunda. Coches y bicis (data/bikes.ts) lo extienden
 * con su arte; la lógica de carril es la misma para todos.
 */
export interface MoverType {
  id: string;
  /** Largo en px: lo que ocupa en el carril, de parachoques a parachoques (o de rueda a rueda). */
  length: number;
  /** Ritmo de crucero relativo: un camión va más despacio que un utilitario. */
  pace: number;
  /** Colores posibles; cada uno sale con uno. */
  colors: readonly string[];
  /** Peso base en el tráfico. */
  weight: number;
  /**
   * Sólo sale donde el barrio lo permite de forma explícita (el carril lo trae en `mix`: systems/Districts.withDistrictLanes,
   * data/districtIdentity.ts). Sin eso, nunca: un tipo nuevo no aparece en ningún sitio por descuido.
   */
  gated?: boolean;
  /** A la vez en una calle, como mucho (systems/Traffic lo cuenta antes de sacar otro): el coche patrulla, uno. */
  max?: number;
  /** Multiplicador por franja (1 si no se dice). */
  bands?: Partial<Record<TrafficBand, number>>;
  /** Multiplicador en fin de semana. */
  weekend?: number;
  /** Multiplicador por tipo de vía. */
  roads?: Partial<Record<RoadKind, number>>;
}

/**
 * Perfil de una carrocería de turismo (world/VehicleArt): fracciones del largo desde la trasera (x) y px desde arriba
 * medidos para 16 px de alto (y). La cabina va de `rearBase` (base de la luneta) a `wsBase` (base del parabrisas); el
 * techo, de `roofRear` a `roofFront`.
 */
export interface CarProfile {
  rearBase: number;
  roofRear: number;
  roofFront: number;
  wsBase: number;
  roof: number;
  belt: number;
  hood: number;
  deck: number;
  /** Montantes entre ventanillas (fracciones): B, y C en un familiar. */
  pillars: readonly number[];
  /** Ejes (fracciones). */
  wheels: readonly [number, number];
  /** Desde dónde hay cristal en el costado: una furgoneta sólo lo lleva en la cabina. */
  glassFrom?: number;
}

/**
 * VEH-REF: un modelo de calle estudiado de una foto de design/coches (sólo referencia: proporciones y rasgos traducidos a
 * pixel art propio, sin logos ni píxeles de la foto). Su perfil sustituye al de su silueta; lo demás son rasgos que el
 * pintor sabe dibujar. design/coches/MANIFIESTO.md lleva la tabla referencia → modelo.
 */
export interface CarModel {
  /** Archivo de referencia en design/coches. */
  ref: string;
  /** Lo que es, en palabras: «crossover cupé», «SUV rústico»… */
  family: string;
  profile: CarProfile;
  /** Plástico negro en pasos de rueda y bajos (crossover, SUV). */
  cladding?: boolean;
  /** Techo de otro color (no la carrocería: no cambia con la pintura). */
  roofTone?: string;
  /** Barras de techo. */
  rails?: boolean;
  /** Faros redondos en vez de alargados. */
  roundLamps?: boolean;
  /** Radio de rueda relativo al de su alto (1 por defecto). */
  wheel?: number;
}

export interface VehicleType extends MoverType {
  shape: VehicleShape;
  /** VEH-REF: modelo estudiado de una referencia; sin él, la silueta genérica de `shape`. */
  model?: CarModel;
  /**
   * Peso de cada color de `colors` (en el mismo orden): lo corriente de una calle de Madrid son blancos, negros y
   * grises (hasta un 80 %), y azules, rojos y verdes sólo de vez en cuando. Sin él, todos los colores pesan igual.
   * Cada color es una textura (veh-<id>-<índice>): añadir uno es pintar un coche más, no otra lógica.
   */
  colorWeight?: readonly number[];
  /** Alto del sprite en px, del techo a las ruedas. */
  height: number;
  /** Lo que lo distingue: la franja del taxi, la caja del camión, la rotativa del servicio. */
  /** `badge`: el distintivo de servicio pegado en la puerta delantera (el VTC; ficticio, sin marca). */
  /** `band`: la franja recta a lo largo del costado (el coche patrulla). */
  trim?: { stripe?: string; box?: string; roof?: 'taxi' | 'beacon' | 'sign' | 'police'; badge?: string; band?: string };
  /** Autobuses: la línea que lleva el letrero de cada variante (una por color, en orden). */
  routes?: readonly string[];
}

/**
 * VEH-REF: la paleta común de los modelos de referencia, en este orden: negro, blanco, gris oscuro, plata, gris claro
 * (los neutros, 75 % entre los cinco) y azul, rojo y verde oscuro (25 % entre los tres). Sólo cambia la chapa: cristal,
 * luces, ruedas, plásticos y techo de contraste no se repintan.
 */
export const MODEL_COLORS: readonly string[] = ['#1f2126', '#e6e2da', '#4a4f57', '#9aa0a6', '#c9ccd0', '#2f4f8a', '#a8262c', '#2f5a3e'];
export const MODEL_COLOR_WEIGHT: readonly number[] = [15, 15, 15, 15, 15, 25 / 3, 25 / 3, 25 / 3];
const MODEL_PAINT = { colors: MODEL_COLORS, colorWeight: MODEL_COLOR_WEIGHT };

/** Banda y horario del taxi: más de madrugada y de noche, menos por calles de barrio. */
const TAXI = { colors: ['#f2f0ea'], trim: { stripe: '#c8202a', roof: 'taxi' as const }, bands: { dawn: 3, night: 2.5, evening: 1.4, morning: 0.8 }, roads: { residential: 0.6 } };

export const VEHICLES: readonly VehicleType[] = [
  // Turismos: muchos utilitarios y compactos, berlinas y familiares, SUV compactos; los grandes y los premium, pocos.
  {
    id: 'city', shape: 'city', length: 35, height: 19, pace: 0.95,
    // blanco, negro, plata, gris oscuro, gris claro · azul petróleo, granate, azul claro, mostaza
    colors: ['#e6e2da', '#1f2126', '#9aa0a6', '#4a4f57', '#c9ccd0', '#3f6f78', '#8a3f45', '#9ab0c4', '#c9b25a'],
    colorWeight: [18, 14, 16, 12, 10, 6, 5, 3, 2],
    // VEH-REF: 5 de su peso (14) pasan al urbano de referencia: la familia pesa lo mismo.
    weight: 9, bands: { morning: 1.1, evening: 1.1, night: 0.8, dawn: 0.5 }, weekend: 1.1, roads: { residential: 1.3 },
  },
  {
    id: 'compact', shape: 'hatch', length: 38, height: 19, pace: 1,
    colors: ['#e8e4dc', '#1f2126', '#6d7078', '#9aa0a6', '#c9ccd0', '#2a3550', '#3f6f78', '#8a3f45', '#c49a3a'],
    colorWeight: [18, 15, 13, 14, 9, 6, 5, 5, 2],
    // VEH-REF: 8 de su peso (22) pasan a los compactos de referencia.
    weight: 14, bands: { morning: 1.2, evening: 1.2, night: 0.8, dawn: 0.5 }, weekend: 1.1,
  },
  {
    id: 'sedan', shape: 'sedan', length: 42, height: 19, pace: 1.05,
    colors: ['#e6e2d8', '#1f2126', '#3a3f48', '#b8bcc2', '#b8b2a6', '#2f3f5e', '#7a4a52', '#3d5a45'],
    colorWeight: [16, 18, 14, 14, 8, 7, 3, 3],
    weight: 14, bands: { morning: 1.2, evening: 1.2, night: 0.9, dawn: 0.5 }, weekend: 1.1,
  },
  {
    id: 'wagon', shape: 'wagon', length: 43, height: 20, pace: 1.05,
    colors: ['#5a6470', '#2b2d33', '#b8b2a6', '#e6e2d8', '#9aa0a6', '#3a4f6e'],
    colorWeight: [12, 16, 10, 14, 12, 6],
    weight: 8, bands: { morning: 1.2, evening: 1.1, night: 0.7, dawn: 0.5 }, weekend: 1.2,
  },
  {
    id: 'suv-compact', shape: 'suv-compact', length: 40, height: 21, pace: 1,
    colors: ['#9aa0a6', '#e6e2d8', '#1f2126', '#4a4f57', '#c9c2b2', '#2f3f5e', '#7a2f30', '#5a6048'],
    colorWeight: [14, 16, 14, 12, 8, 6, 4, 4],
    // VEH-REF: 6 de su peso (12) pasan a los crossover de referencia.
    weight: 6, bands: { dawn: 0.5 }, weekend: 1.2,
  },
  {
    id: 'suv', shape: 'suv', length: 44, height: 23, pace: 1,
    colors: ['#2b2d33', '#9aa0a6', '#e6e2d8', '#4a4f57', '#5a6048'],
    colorWeight: [20, 16, 14, 14, 3],
    // VEH-REF: 3 de su peso (5) pasan a los SUV de referencia.
    weight: 2, bands: { dawn: 0.4 }, weekend: 1.3,
  },
  {
    id: 'premium', shape: 'sedan', length: 45, height: 19, pace: 1.1,
    colors: ['#14161a', '#3a3f48', '#e8e8ec', '#b8bcc2'],
    colorWeight: [4, 3, 3, 2],
    weight: 2.5, bands: { dawn: 0.5, night: 1.2 }, roads: { residential: 0.5 },
  },
  // VEH-REF (design/coches, MANIFIESTO.md): ocho modelos estudiados de fotos reales, cada uno con su perfil y la paleta
  // común. Toman el peso que dejan los genéricos de su silueta, con su mismo horario.
  {
    id: 'urbano-burbuja', shape: 'city', length: 33, height: 19, pace: 0.95, ...MODEL_PAINT,
    weight: 5, bands: { morning: 1.1, evening: 1.1, night: 0.8, dawn: 0.5 }, weekend: 1.1, roads: { residential: 1.3 },
    model: {
      ref: '18_fiat_500_blanco.jpg', family: 'urbano de tres puertas, redondo', roundLamps: true, wheel: 0.9,
      profile: { rearBase: 0.05, roofRear: 0.16, roofFront: 0.5, wsBase: 0.66, roof: 1, belt: 7, hood: 7, deck: 6, pillars: [], wheels: [0.17, 0.83] },
    },
  },
  {
    id: 'compacto-clasico', shape: 'hatch', length: 38, height: 19, pace: 1, ...MODEL_PAINT,
    weight: 5, bands: { morning: 1.2, evening: 1.2, night: 0.8, dawn: 0.5 }, weekend: 1.1,
    model: {
      ref: '03_volkswagen_golf_gris.jpg', family: 'compacto de dos volúmenes, montante C grueso',
      profile: { rearBase: 0.07, roofRear: 0.2, roofFront: 0.55, wsBase: 0.72, roof: 2, belt: 7, hood: 8, deck: 7, pillars: [0.4], wheels: [0.18, 0.81] },
    },
  },
  {
    id: 'compacto-deportivo', shape: 'hatch', length: 40, height: 19, pace: 1.02, ...MODEL_PAINT,
    weight: 3, bands: { morning: 1.2, evening: 1.2, night: 0.8, dawn: 0.5 }, weekend: 1.1,
    model: {
      ref: '06_toyota_corolla_gris.jpg', family: 'compacto bajo, portón inclinado y capó largo', wheel: 1.05,
      profile: { rearBase: 0.08, roofRear: 0.27, roofFront: 0.53, wsBase: 0.73, roof: 2, belt: 7, hood: 9, deck: 7, pillars: [0.42], wheels: [0.19, 0.8] },
    },
  },
  {
    id: 'crossover-urbano', shape: 'suv-compact', length: 39, height: 21, pace: 1, ...MODEL_PAINT,
    weight: 2, bands: { dawn: 0.5 }, weekend: 1.2,
    model: {
      ref: '09_seat_arona_gris.jpg', family: 'crossover pequeño, techo recto con barras', cladding: true, rails: true,
      profile: { rearBase: 0.05, roofRear: 0.12, roofFront: 0.55, wsBase: 0.7, roof: 1, belt: 6, hood: 8, deck: 7, pillars: [0.4], wheels: [0.19, 0.8] },
    },
  },
  {
    id: 'crossover-cupe', shape: 'suv-compact', length: 41, height: 21, pace: 1.02, ...MODEL_PAINT,
    weight: 2, bands: { dawn: 0.5 }, weekend: 1.2,
    model: {
      ref: '14_toyota_c_hr_blanco.jpg', family: 'crossover cupé, techo negro y luneta pequeña', cladding: true, roofTone: '#1d1f25',
      profile: { rearBase: 0.14, roofRear: 0.27, roofFront: 0.55, wsBase: 0.72, roof: 2, belt: 6, hood: 8, deck: 5, pillars: [0.45], wheels: [0.19, 0.8] },
    },
  },
  {
    id: 'crossover-fastback', shape: 'suv-compact', length: 42, height: 21, pace: 1, ...MODEL_PAINT,
    weight: 2, bands: { dawn: 0.5 }, weekend: 1.2,
    model: {
      ref: '16_citroen_c4_blanco.jpg', family: 'crossover alargado de caída de techo larga', cladding: true,
      profile: { rearBase: 0.03, roofRear: 0.44, roofFront: 0.62, wsBase: 0.76, roof: 2, belt: 6, hood: 8, deck: 7, pillars: [0.5], wheels: [0.18, 0.81] },
    },
  },
  {
    id: 'suv-medio', shape: 'suv', length: 44, height: 23, pace: 1, ...MODEL_PAINT,
    weight: 1.8, bands: { dawn: 0.4 }, weekend: 1.3,
    model: {
      ref: '08_hyundai_tucson_blanco.jpg', family: 'SUV medio, anguloso, tres ventanillas', cladding: true, rails: true, wheel: 0.9,
      profile: { rearBase: 0.06, roofRear: 0.17, roofFront: 0.6, wsBase: 0.74, roof: 1, belt: 6, hood: 8, deck: 7, pillars: [0.36, 0.53], wheels: [0.18, 0.8] },
    },
  },
  {
    id: 'suv-rustico', shape: 'suv', length: 42, height: 23, pace: 0.98, ...MODEL_PAINT,
    weight: 1.2, bands: { dawn: 0.4 }, weekend: 1.3,
    model: {
      ref: '22_dacia_duster_gris.jpg', family: 'SUV rústico, cuadrado y de techo largo', cladding: true, rails: true, wheel: 0.9,
      profile: { rearBase: 0.02, roofRear: 0.03, roofFront: 0.64, wsBase: 0.75, roof: 1, belt: 6, hood: 8, deck: 3, pillars: [0.3, 0.5], wheels: [0.17, 0.81] },
    },
  },
  // Deportivo: cupé de dos puertas, bajo, de capó largo y una sola ventanilla; pocos, más los fines de semana y de noche.
  {
    id: 'coupe', shape: 'coupe', length: 44, height: 18, pace: 1.12,
    colors: ['#1f2126', '#e6e2d8', '#9aa0a6', '#3a3f48', '#a8262c', '#2a4f8a'],
    colorWeight: [10, 8, 8, 6, 3, 2],
    weight: 2, bands: { dawn: 0.4, night: 1.3 }, weekend: 1.5, roads: { residential: 0.6 },
  },
  // VTC: berlina oscura de alquiler con conductor. Sólo donde el barrio la pide (Velaria): gated.
  {
    id: 'vtc', shape: 'sedan', length: 44, height: 19, pace: 1.05,
    colors: ['#14161a', '#22252b', '#3a3f48', '#4a4f57', '#b8bcc2'],
    colorWeight: [6, 3, 2, 1, 1],
    // El distintivo de servicio (ficticio): un cuadro turquesa en la puerta delantera, para distinguirlo de un coche particular.
    trim: { badge: '#3fc1b0' },
    weight: 2, gated: true, bands: { dawn: 1.4, night: 1.6, evening: 1.2 }, roads: { residential: 0.7 },
  },
  // Taxis de Madrid: blancos con la banda roja en diagonal y el piloto en el techo, sobre varias carrocerías.
  { ...TAXI, id: 'taxi', shape: 'sedan', length: 42, height: 19, pace: 1.1, weight: 4 },
  { ...TAXI, id: 'taxi-wagon', shape: 'wagon', length: 43, height: 20, pace: 1.1, weight: 2 },
  { ...TAXI, id: 'taxi-suv', shape: 'suv-compact', length: 40, height: 21, pace: 1.1, weight: 2 },
  { ...TAXI, id: 'taxi-hybrid', shape: 'hatch', length: 38, height: 19, pace: 1.1, weight: 2 },
  // Coche patrulla: blanco con la franja azul y el puente de luces, uno por calle como mucho. Pasa de vez en cuando; a un
  // robo visto lo llaman (StreetLife.report) y llega por el carril con las luces encendidas.
  {
    id: 'police', shape: 'sedan', length: 42, height: 19, pace: 1,
    colors: ['#f2f0ea'], colorWeight: [1], trim: { band: '#1f4f9e', roof: 'police' },
    weight: 0.6, max: 1, bands: { dawn: 0.6 }, roads: { residential: 0.8 },
  },
  {
    id: 'van', shape: 'van', length: 48, height: 25, pace: 0.95,
    colors: ['#dcd8cf', '#e8e6e0', '#9aa0a6', '#d9b13b', '#7b5a3c'], trim: { stripe: '#4c8a54' },
    colorWeight: [16, 14, 6, 3, 2],
    weight: 10, bands: { morning: 2.2, midday: 1.2, evening: 0.5, night: 0.1, dawn: 0.2 }, weekend: 0.4, roads: { residential: 1.2 },
  },
  // Autobús urbano azul, de piso bajo y tres puertas; un color por línea (el letrero lleva su número).
  {
    id: 'bus', shape: 'bus', length: 100, height: 32, pace: 0.8,
    colors: ['#1f5fae', '#1f5fae', '#1f5fae', '#1f5fae'], routes: ['27', '34', '58', '74'],
    weight: 4, bands: { dawn: 0.3, night: 0.6 }, weekend: 0.8, roads: { residential: 0 },
  },
  // Interurbano verde: sólo por la avenida (sale del barrio hacia la periferia), menos que el urbano.
  {
    id: 'interurban', shape: 'coach', length: 104, height: 33, pace: 0.85,
    colors: ['#2e9a48', '#2e9a48', '#2e9a48'], routes: ['521', '561', '652'],
    weight: 1.6, bands: { morning: 1.3, evening: 1.2, night: 0.5, dawn: 0.4 }, weekend: 0.7, roads: { residential: 0 },
  },
  {
    id: 'small-truck', shape: 'box-truck', length: 54, height: 26, pace: 0.9,
    colors: ['#dcd8cf', '#a8432f'], trim: { box: '#e8e4da' },
    weight: 5, bands: { morning: 1.6, evening: 0.4, night: 0.1, dawn: 0.1 }, weekend: 0.3, roads: { residential: 0.6 },
  },
  {
    id: 'delivery-truck', shape: 'box-truck', length: 66, height: 29, pace: 0.8,
    colors: ['#3a4f6e', '#dcd8cf'], trim: { box: '#d9d3c4', stripe: '#c0493f' },
    weight: 3, bands: { morning: 1.8, evening: 0.3, night: 0, dawn: 0.3 }, weekend: 0.3, roads: { residential: 0.3 },
  },
  {
    id: 'garbage', shape: 'garbage', length: 66, height: 29, pace: 0.7,
    colors: ['#e6e2d8'], trim: { stripe: '#4c8a54', box: '#e6e2d8' },
    weight: 1.5, bands: { dawn: 4, night: 3, morning: 0.5, midday: 0.2, evening: 0.2 },
  },
  {
    id: 'service', shape: 'pickup', length: 46, height: 21, pace: 0.9,
    colors: ['#e6e2d8'], trim: { stripe: '#e08a2c', roof: 'beacon' },
    weight: 2.5, bands: { morning: 1.3, midday: 1.2, night: 0.5, dawn: 0.3 }, weekend: 0.6,
  },
];

export function getVehicle(id: string): VehicleType {
  const v = VEHICLES.find((t) => t.id === id);
  if (!v) throw new Error(`Vehículo desconocido: ${id}`);
  return v;
}

export function bandAt(hour: number): TrafficBand {
  if (hour < 6.5) return 'dawn';
  if (hour < 11) return 'morning';
  if (hour < 17) return 'midday';
  if (hour < 21) return 'evening';
  return 'night';
}
