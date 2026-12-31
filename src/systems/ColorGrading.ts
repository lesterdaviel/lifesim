// Sin Phaser: el color de la luz de la calle a cada hora, con el tiempo, la estación y el barrio. Lo pinta
// world/Lighting en su mapa de luz y lo comprueba scripts/check-color-grading.ts.
import { DISTRICT_GRADING, NEUTRAL_GRADING, PHASE_SCRIPT, SEASON_SCRIPT, type DayPhase, type DistrictGrading } from '../data/colorGrading.ts';
import { LOCATION_DISTRICT } from '../data/districtIdentity.ts';
import type { LocationDef } from '../types/game.ts';
import { dateOf } from './Calendar.ts';
import { hex } from './Districts.ts';
import { mix, multiply } from './Sunlight.ts';
import type { Weather } from './Weather.ts';

const WHITE = 0xffffff;

/** [hora, color del cielo]. Entre dos puntos se interpola. */
/** Noche azul pizarra, no añil: la sombra deja leer el suelo y la gente (design/visual-reference). */
// HD-03: un punto más clara que antes (0x4c5686): de noche se juega, la calle y la gente se leen sin linterna.
export const NIGHT = 0x56609a;
/**
 * HD-03: cinco tramos con carácter propio. Hora azul y amanecer rosado; mañana cálida que se
 * neutraliza hacia el mediodía (blanco: el arte con sus colores); tarde que se dora; la puesta
 * en naranja y rosa; malva y hora azul antes de la noche. El verde manda en nightAt: las
 * farolas se siguen encendiendo hacia las 18 h, como antes (verde ≤ 247).
 */
const SKY: readonly (readonly [number, number])[] = [
  [0, NIGHT],
  [5.3, NIGHT],
  [6.2, 0x7c7aa8],
  [7.0, 0xe8b9a6],
  [8.0, 0xffe6cf],
  [10, 0xfffaf0],
  [14, 0xffffff],
  [17, 0xfffbe6],
  [18.6, 0xffe8b8],
  [19.6, 0xffc488],
  [20.3, 0xe8977a],
  [20.9, 0xa07896],
  [21.5, 0x6c6aa2],
  [22.3, NIGHT],
  [24, NIGHT],
];

/** El color de un guion [posición, color] en `at`, interpolado entre sus dos anclas. */
function sample(script: readonly (readonly [number, number])[], at: number): number {
  for (let i = 1; i < script.length; i++) {
    const [h1, c1] = script[i];
    const [h0, c0] = script[i - 1];
    if (at <= h1) return mix(c0, c1, (at - h0) / (h1 - h0));
  }
  return script[script.length - 1][1];
}

/** El cielo de la hora, sin tiempo ni barrio. */
export const skyAt = (hour: number): number => sample(SKY, hour);

/** El cielo con el tiempo que hace: las nubes y la lluvia lo agrisan y lo enfrían, de día y de noche. */
export function weatherSky(sky: number, w: Weather): number {
  const grey = multiply(sky, mix(WHITE, 0x8a93aa, Math.min(1, w.cloud * 0.42 + w.rain * 0.3)));
  // MAP-08: la tormenta oscurece un poco más y la niebla apaga el color hacia un gris claro. Leve: el velo de
  // world/WeatherView pone el resto. skyAt (la noche, QA-06) no se toca; el andén del metro tampoco pasa por aquí.
  const storm = multiply(grey, mix(WHITE, 0x6a7088, (w.gust ?? 0) * 0.18));
  return mix(storm, 0xc4c8cf, (w.fog ?? 0) * 0.22);
}

/** Suelo mojado: más oscuro y algo más frío que el seco; los tejados, no (ya los agrisa el cielo). */
export const wetGround = (sky: number, wet: number): number => multiply(sky, mix(WHITE, 0xa9b1c2, wet * 0.55));

// ----------------------------------------------------------- el barrio

/** Un perfil con sus colores ya leídos y su guion por horas: se calcula una vez por barrio, no en cada repintado. */
export interface Grading {
  script: readonly (readonly [number, number])[];
  shade?: readonly [number, number];
  lamp?: readonly [number, number];
  reflect?: readonly [number, number];
  rain: number;
  wash?: readonly [string, number];
  accent: number;
}

const pair = (p?: readonly [string, number]): readonly [number, number] | undefined => p && [hex(p[0]), p[1]];

function compile(g: DistrictGrading): Grading {
  return {
    script: PHASE_SCRIPT.map(([hour, phase]: readonly [number, DayPhase]) => [hour, hex(g.light[phase])] as const),
    shade: pair(g.shade), lamp: pair(g.lamp), reflect: pair(g.reflect),
    rain: hex(g.rain ?? '#ffffff'), wash: g.wash, accent: g.accent ?? 1,
  };
}

const NEUTRAL = compile(NEUTRAL_GRADING);
const COMPILED = new Map(Object.entries(DISTRICT_GRADING).map(([id, g]) => [id, compile(g)] as const));

/** El color del barrio de ese sitio. Dentro (tiendas, casas, andenes) manda la luz del local: neutro. */
export const gradingOf = (def: Pick<LocationDef, 'id' | 'kind'>): Grading =>
  (def.kind === 'exterior' && COMPILED.get(LOCATION_DISTRICT[def.id] ?? '')) || NEUTRAL;

/** El tinte de la estación en ese día del año: el año es un círculo y entre dos mitades de estación se interpola. */
const YEAR = 365.25;
const SEASONS: readonly (readonly [number, number])[] = (() => {
  const s = SEASON_SCRIPT.map(([doy, c]) => [doy, hex(c)] as const);
  const [first, last] = [s[0], s[s.length - 1]];
  return [[last[0] - YEAR, last[1]], ...s, [first[0] + YEAR, first[1]]];
})();
export const seasonTint = (day: number): number => sample(SEASONS, dateOf(day).doy);

/** Con el cielo cerrado o con niebla, los barrios se parecen más: cuánto se diluye su tinte y el de la estación. */
export const veilOf = (w: Weather): number => Math.min(0.55, w.cloud * 0.3 + (w.fog ?? 0) * 0.35 + (w.gust ?? 0) * 0.15);

/** La luz del cielo en la calle: hora × tiempo × (barrio × estación, diluidos por las nubes) × lluvia del barrio. */
export function streetSky(g: Grading, day: number, hour: number, w: Weather): number {
  const own = mix(multiply(sample(g.script, hour), seasonTint(day)), WHITE, veilOf(w));
  return multiply(multiply(weatherSky(skyAt(hour), w), own), mix(WHITE, g.rain, w.rain));
}

/** Farola o escaparate de una zona, llevado hacia el del barrio. */
export const districtLamp = (g: Grading, zone: number): number => (g.lamp ? mix(zone, g.lamp[0], g.lamp[1]) : zone);

/** Reflejo en el suelo mojado de una luz de ese color. */
export const districtReflection = (g: Grading, light: number): number => (g.reflect ? mix(light, g.reflect[0], g.reflect[1]) : light);
