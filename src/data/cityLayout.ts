// OPEN-01B C4: dónde cae cada exterior en el plano global de la ciudad, en tiles enteros. Plano 2D según
// design/barrios/Mapa general de la ciudad Vallesco.png (casco-antiguo es el Gran Rastro; roma-colosseo queda fuera,
// CITY_EXCLUDED). De norte a sur:
//   Polígono Norte, sobre Luna y Arena
//   Campo Alto · Arena · Luna
//   Cuatro Ríos · Puerta Central · Velaria · Vallesco (district)
//   Casco Antiguo · Ribera (bajo Puerta Central)
// Entre vecinos quedan 8 tiles: la avenida de cada lado (CITY_AVENUE, ver systems/CityCompose) se junta en una sola
// ronda. Concesiones del plano rectangular frente a la imagen: Vallesco (110 de ancho) sobresale al este de Luna;
// Ribera (40 de ancho) no toca Casco ni Vallesco y se une por la avenida bajo Puerta Central; Campo Alto–Cuatro Ríos
// (14 tiles) y Luna–Velaria (24) no comparten avenida (se rodea por la de sus vecinos).
// Sólo lo leen systems/CityLayout.ts y systems/CityCompose.ts; no mueve ni cambia ningún mapa.

export interface CityOffset {
  ox: number;
  oy: number;
}

export const CITY_LAYOUT: Readonly<Record<string, CityOffset>> = {
  'poligono-norte': { ox: 128, oy: 4 }, // 56×34
  'campo-alto': { ox: 4, oy: 46 }, // 48×34
  arena: { ox: 60, oy: 46 }, // 64×40
  luna: { ox: 132, oy: 46 }, // 64×24
  'cuatro-rios': { ox: 8, oy: 94 }, // 48×34
  'puerta-central': { ox: 64, oy: 94 }, // 56×40
  velaria: { ox: 128, oy: 94 }, // 48×38
  district: { ox: 184, oy: 78 }, // Vallesco, 110×79
  'casco-antiguo': { ox: 4, oy: 136 }, // 52×44
  ribera: { ox: 100, oy: 142 }, // 40×30
};

/** Tiles de avenida alrededor de cada sector: el primero, acera; el resto, calzada. */
export const CITY_AVENUE = 4;

/** Un tramo de suelo en tiles globales: [tile, x, y, ancho, alto]. */
export type CitySeam = readonly [string, number, number, number, number];

/**
 * Tramos especiales pintados encima de las avenidas (un paso, una plaza entre sectores). Sólo pueden caer fuera de
 * los sectores (systems/CityCompose lo comprueba). Hoy ninguno: las avenidas ya unen a todos los vecinos.
 */
export const CITY_SEAMS: readonly CitySeam[] = [];

/**
 * Edificios de un sector que no entran en la ciudad continua porque cerraban un borde que ahora da a la avenida.
 * Luna: la medianera oeste da a la avenida de Arena.
 */
export const CITY_OPEN: Readonly<Record<string, readonly string[]>> = { luna: ['lu-cierre-o'] };

/** Exteriores que no entran en la ciudad continua, con su motivo. Ni desplazamiento ni sector. */
export const CITY_EXCLUDED: Readonly<Record<string, string>> = {
  'roma-colosseo':
    'otra ciudad (Roma); se llega desde casco-antiguo por su interior de acceso, fuera de la ciudad continua por decisión del usuario',
};
