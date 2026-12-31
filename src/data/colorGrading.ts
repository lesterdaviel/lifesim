/**
 * GFX-08 · Dirección de color por barrio (design/ART_BIBLE.md §17). La capa de encima de data/districts.ts: allí cada
 * ZONA empuja un poco su suelo y su luz; aquí el BARRIO entero (data/districtIdentity.LOCATION_DISTRICT) tiene su luz a
 * cada hora, el color de su sombra, el de sus farolas y el de su lluvia. Lo aplica systems/ColorGrading en el mapa de luz
 * que ya pinta world/Lighting: ni filtros de pantalla ni otra paleta, y el HUD (HTML) queda fuera.
 *
 * Todo multiplica, así que un perfil sólo quita: los tintes van cerca del blanco (límites en scripts/check-color-grading.ts)
 * para que la ropa, la piel, las señales y lo interactivo sigan siendo del color que son. La identidad fuerte va donde no
 * hay nadie: en el suelo (`wash`), en la sombra y en la luz de noche.
 */

/** Las siete horas del guion, en orden. */
export const DAY_PHASES = ['dawn', 'morning', 'noon', 'golden', 'blue', 'night', 'small'] as const;
/** `small`: la madrugada, de las dos a las cinco. */
export type DayPhase = (typeof DAY_PHASES)[number];

/** [hora, fase]: entre dos anclas se interpola. Siguen a SKY (systems/ColorGrading). */
export const PHASE_SCRIPT: readonly (readonly [number, DayPhase])[] = [
  [0, 'night'],
  [2, 'small'],
  [5, 'small'],
  [6.7, 'dawn'],
  [9, 'morning'],
  [12.5, 'noon'],
  [16, 'noon'],
  [19.2, 'golden'],
  [21.2, 'blue'],
  [22.5, 'night'],
  [24, 'night'],
];

export interface DistrictGrading {
  /** Tinte de la luz del cielo en cada fase. */
  light: Readonly<Record<DayPhase, string>>;
  /** Color hacia el que cae la sombra del sol y cuánto pesa (1 = la de todos). */
  shade?: readonly [string, number];
  /** Farola y escaparate: hacia qué color cálido se lleva el de la zona, y cuánto (0–1). */
  lamp?: readonly [string, number];
  /** Tinte de la luz mientras llueve. */
  rain?: string;
  /** Velo de todo el suelo del barrio, debajo del de cada zona. */
  wash?: readonly [string, number];
  /** Reflejo del suelo mojado: hacia qué color se lleva, y cuánto (0–1). */
  reflect?: readonly [string, number];
  /** Cuánto manda el color propio de cada escaparate en su luz (1 = lo de siempre). */
  accent?: number;
}

/** Un barrio sin perfil: la luz de la ciudad, con su madrugada un punto más fría. */
export const NEUTRAL_GRADING: DistrictGrading = {
  light: { dawn: '#ffffff', morning: '#ffffff', noon: '#ffffff', golden: '#ffffff', blue: '#ffffff', night: '#ffffff', small: '#f0f4fc' },
};

/** Por barrio (DistrictIdentity, no por sitio): un barrio nuevo es una entrada más. */
export const DISTRICT_GRADING: Readonly<Record<string, DistrictGrading>> = {
  // Ladrillo, hormigón y ocre; la sombra azulada y el ámbar de casa.
  vallesco: {
    light: { dawn: '#fff0ea', morning: '#fff4e6', noon: '#fffaf0', golden: '#fff3e4', blue: '#f0f2ff', night: '#f6f6ff', small: '#eef2fc' },
    shade: ['#5468ac', 1],
    lamp: ['#ffb866', 0.5],
    rain: '#f7f8fd',
    wash: ['#b08a5c', 0.04],
  },
  // Azul y verde apagados. El atardecer, suave: se le quita rojo al naranja del cielo en vez de sumarle nada.
  ribera: {
    light: { dawn: '#f0f4fc', morning: '#ebf6f8', noon: '#eff9f8', golden: '#f0f4ff', blue: '#e8f4ff', night: '#ecf8fc', small: '#e8f4fa' },
    shade: ['#4c7c98', 0.95],
    lamp: ['#ffe2ba', 0.4],
    rain: '#f0f9fd',
    wash: ['#6a9492', 0.045],
    reflect: ['#9cd8f0', 0.45],
  },
  // Terracota, piedra vieja y dorado; la sombra, la más honda de la ciudad.
  'casco-antiguo': {
    light: { dawn: '#ffeee4', morning: '#fff2e4', noon: '#fff5e6', golden: '#ffefdc', blue: '#fbe9ee', night: '#fdf0ee', small: '#f4edf3' },
    shade: ['#5c4468', 1.15],
    lamp: ['#ffb45a', 0.5],
    rain: '#fdf8f2',
    wash: ['#b5694a', 0.05],
  },
  // Verde y tierra a cielo abierto: poca altura alrededor, sombra ligera y farola más blanca.
  'campo-alto': {
    light: { dawn: '#f6fbf0', morning: '#f4fcec', noon: '#f8fef0', golden: '#fff8de', blue: '#eef8f8', night: '#f0faf6', small: '#ecf6f4' },
    shade: ['#5e8070', 0.86],
    lamp: ['#fff0d0', 0.5],
    rain: '#f6fbf6',
    wash: ['#7e8a52', 0.05],
  },
  // Blanco limpio y sombra marcada: el color lo ponen los escaparates y los anuncios.
  'puerta-central': {
    light: { dawn: '#fbf8fa', morning: '#fefdfb', noon: '#ffffff', golden: '#fff6ec', blue: '#f4f3ff', night: '#fbf8ff', small: '#f2f3fb' },
    shade: ['#565a80', 1.1],
    lamp: ['#fff4e4', 0.6],
    rain: '#f8fafd',
    wash: ['#dcd8d0', 0.04],
    accent: 1.25,
  },
};

/** Estaciones: [día del año a mitad de cada una, tinte]. Se funden de una a otra; nunca cambian de golpe. */
export const SEASON_SCRIPT: readonly (readonly [number, string])[] = [
  [36, '#f5f8ff'], // invierno: luz fría y baja
  [125, '#fbfff8'], // primavera: limpia, con algo de verde
  [218, '#fffbf0'], // verano: blanca tirando a oro
  [309, '#fff6e8'], // otoño: miel
];
