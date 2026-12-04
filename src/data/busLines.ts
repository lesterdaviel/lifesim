// AGENT-V2-07 · autobús urbano: líneas con horario real. Cada `point` es un point con nombre de su location
// (data/vallesco.ts, data/ribera.ts); WorldScene pone una parada por entrada, sin saber dónde está. Los parámetros
// del servicio (tarifa, horario, frecuencia, minutos entre paradas) sólo están aquí; las reglas, en systems/Bus.ts.

export interface BusStop { id: string; location: string; point: string; label: string }

export interface BusLine {
  id: string;
  name: string;
  /** La tarjeta con la que se paga: la del metro. */
  card: string;
  fare: number;
  /** Salidas de cabecera en [desde, hasta) horas. Un viaje empezado antes de `hasta` se completa. */
  hours: readonly [number, number];
  /** Minutos entre dos salidas de cabecera. */
  headwayMin: number;
  /** Minutos de juego que el bus se queda parado en cada parada (sube y baja la gente); menos que el tramo más corto. */
  dwellMin: number;
  /** En el orden en que el bus las recorre. La línea es circular: tras la última vuelve a la primera (la cabecera). */
  stops: readonly BusStop[];
  /** Minutos entre cada parada y la siguiente: `minutes[i]` va de `stops[i]` a `stops[(i + 1) % n]`. */
  minutes: readonly number[];
}

export const BUS_LINES: readonly BusLine[] = [
  {
    id: 'B1',
    name: 'B1 · Circular',
    card: 'transport',
    fare: 1.5,
    hours: [6, 23],
    headwayMin: 15,
    dwellMin: 2,
    stops: [
      { id: 'b1-campo-alto', location: 'campo-alto', point: 'BUS_CA', label: 'Campo Alto' },
      { id: 'b1-arena', location: 'arena', point: 'BUS_AR', label: 'Arena' },
      { id: 'b1-puerta-central', location: 'puerta-central', point: 'BUS_PC', label: 'Puerta Central' },
      { id: 'b1-velaria', location: 'velaria', point: 'BUS_VL', label: 'Velaria' },
      { id: 'b1-cuatro-rios', location: 'cuatro-rios', point: 'CR_BUS_STOP', label: 'Avenida de los Ríos' },
      { id: 'b1-avenida-norte', location: 'district', point: 'BUS_STOP', label: 'Avenida de Vallesco (norte)' },
      { id: 'b1-avenida-sur', location: 'district', point: 'BUS_AV_SUR', label: 'Avenida de Vallesco (sur)' },
      // BUS-FIX-01: por la Ribera va hacia el oeste (carril de la fila 11, con la acera norte a su derecha): primero la este.
      { id: 'b1-ribera-este', location: 'ribera', point: 'BUS_RB_ESTE', label: 'Calle de la Ribera (este)' },
      { id: 'b1-ribera-oeste', location: 'ribera', point: 'BUS_RB_OESTE', label: 'Calle de la Ribera (oeste)' },
      { id: 'b1-poligono-norte', location: 'poligono-norte', point: 'BUS_PN', label: 'Polígono Norte' },
      { id: 'b1-casco-antiguo', location: 'casco-antiguo', point: 'BUS_CAS', label: 'Casco Antiguo' },
      { id: 'b1-luna', location: 'luna', point: 'BUS_LU', label: 'Luna' },
    ],
    // Por superficie, siempre más que el metro (15 por parada); el último tramo cierra el círculo hasta la cabecera.
    minutes: [16, 16, 16, 16, 16, 4, 18, 3, 16, 16, 16, 90],
  },
];
