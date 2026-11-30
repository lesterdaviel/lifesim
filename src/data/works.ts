/**
 * Obras temporales en la calle (URB-01): un tramo que se valla unas horas y se reabre. Sólo datos; la lógica es
 * systems/Works.ts. Todas las coordenadas de la obra salen de aquí: la huella, sus vallas (relativas a la huella)
 * y los puntos con nombre que el desvío tiene que seguir uniendo.
 */
export interface WorksRect {
  tx: number;
  ty: number;
  w: number;
  h: number;
}

export interface WorksDef {
  id: string;
  location: string;
  name: string;
  /** Lo que se cierra mientras la obra está activa. */
  footprint: readonly WorksRect[];
  /** Vallas (prop `barrier`, 2×1), relativas al primer rectángulo de la huella, en orden de montaje. */
  barriers: readonly { dx: number; dy: number }[];
  /** Puntos con nombre a cada lado del tramo: el desvío los une sin pisar calzada (salvo pasos de cebra). */
  sides: readonly [string, string];
  /** Cuántos pasos de más puede costar el desvío frente al camino de siempre. */
  maxDetour: number;
  /** Puntos con nombre que tienen que seguir alcanzables desde los dos lados. */
  keep: readonly string[];
  /** Días de la semana (Calendar.weekIndex) y probabilidad de que haya obra ese día. */
  days: readonly number[];
  chance: number;
  /** Franja en horas en la que cabe la obra entera (montaje, obra y retirada). */
  window: readonly [number, number];
  /** Minutos de juego: montaje, obra (entre los dos valores) y retirada. */
  setup: number;
  active: readonly [number, number];
  teardown: number;
  /** Si no se puede cerrar (alguien dentro, sin desvío), se reintenta hasta estos minutos; luego se cancela. */
  maxWait: number;
}

export const WORKS: readonly WorksDef[] = [
  {
    id: 'tintoreros-zanja',
    location: 'district',
    name: 'Obras · Calle Tintoreros',
    // Dos columnas de las tres del tramo peatonal; la 22 queda libre. No toca tintoreros-n (23,24) ni la boca de
    // bolardos de la fila 28 (systems/Dressing alleyMouths): el desvío sigue por el adoquín.
    footprint: [{ tx: 23, ty: 25, w: 2, h: 2 }],
    barriers: [{ dx: 0, dy: 0 }, { dx: 0, dy: 1 }],
    sides: ['tintoreros-n', 'av-23'],
    maxDetour: 4,
    keep: ['FRUIT_SHOP_ENTRANCE', 'RESTAURANT_ENTRANCE', 'HARDWARE_ENTRANCE', 'STREET_SOLAR', 'METRO_ENTRANCE'],
    days: [0, 1, 2, 3, 4],
    chance: 0.35,
    window: [8, 14],
    setup: 30,
    active: [120, 180],
    teardown: 30,
    maxWait: 20,
  },
];
