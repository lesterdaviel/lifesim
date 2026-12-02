/**
 * BIO-03b · Viviendas a las que se puede mudar un personaje que envejece (systems/NpcAging). Sólo datos: portales
 * residenciales que ya existen en el barrio (data/vallesco.ts, data/velaria.ts), sin edificios nuevos ni mercado.
 * Fuera, a propósito: las viviendas del jugador (data/housing.ts HOMES.door) y las casas de CHARACTERS.
 */

/** Criterio económico: lo que se puede pagar. */
export type HomeTier = 'modesta' | 'media' | 'alta';

export interface NpcHome {
  /** Portal (punto 'entrance' existente): su casa nueva. */
  point: string;
  label: string;
  tier: HomeTier;
  /** Criterio familiar: cuántos personajes con nombre (cada uno vive solo) caben a la vez. */
  capacity: number;
}

/** Bloque de pisos (tres alturas): caben dos hogares con nombre. */
const BLOCK = 2;
/** Portal pequeño: uno. */
const SINGLE = 1;

/**
 * Criterio económico y laboral: Sara (estudiante, contenido) y Ada (opositora) se quedan en Vallesco, en lo modesto o
 * medio; Jeff hace la vida en Velaria y sólo cambia de portal allí. Ángel vive fuera (llega en metro): ninguna.
 */
export const NPC_HOME_TIERS: Readonly<Record<string, readonly HomeTier[]>> = {
  sara: ['modesta', 'media'],
  ada: ['modesta', 'media'],
  jeff: ['alta'],
  angel: [],
};

/** Por barrio: un personaje sólo se muda dentro del suyo (no cambia de distrito ni de rutina de fondo). */
const VALLESCO: readonly NpcHome[] = [
    { point: 'RES_MAYOR_9_ENTRANCE', label: 'Mayor 9', tier: 'media', capacity: BLOCK },
    { point: 'RES_MAYOR_19_ENTRANCE', label: 'Mayor 19', tier: 'media', capacity: BLOCK },
    { point: 'RES_MAYOR_20_ENTRANCE', label: 'Mayor 20', tier: 'modesta', capacity: SINGLE },
    { point: 'RES_MAYOR_22_ENTRANCE', label: 'Mayor 22', tier: 'modesta', capacity: SINGLE },
    { point: 'RES_AVENIDA_20_ENTRANCE', label: 'Avenida 20', tier: 'modesta', capacity: SINGLE },
    { point: 'RES_OLMO_6_ENTRANCE', label: 'Olmo 6', tier: 'modesta', capacity: SINGLE },
];

/** Sara y Ada viven en Vallesco: mismas viviendas (compiten por la capacidad). */
export const NPC_HOMES: Readonly<Record<string, readonly NpcHome[]>> = {
  sara: VALLESCO,
  ada: VALLESCO,
  jeff: [
    { point: 'VL_MQ_2_ENTRANCE', label: 'Calle Marqués 2', tier: 'alta', capacity: SINGLE },
    { point: 'VL_MQ_4_ENTRANCE', label: 'Calle Marqués 4', tier: 'alta', capacity: SINGLE },
    { point: 'VL_MQ_10_ENTRANCE', label: 'Calle Marqués 10', tier: 'alta', capacity: SINGLE },
    { point: 'VL_MQ_12_ENTRANCE', label: 'Calle Marqués 12', tier: 'alta', capacity: SINGLE },
    { point: 'VL_MQ_14_ENTRANCE', label: 'Calle Marqués 14', tier: 'alta', capacity: SINGLE },
    { point: 'VL_MQ_16_ENTRANCE', label: 'Calle Marqués 16', tier: 'alta', capacity: SINGLE },
    { point: 'VL_DORADA_1_ENTRANCE', label: 'Avenida Dorada 1', tier: 'alta', capacity: SINGLE },
    { point: 'VL_DORADA_14_ENTRANCE', label: 'Avenida Dorada 14', tier: 'alta', capacity: BLOCK },
  ],
};

/** Las viviendas compatibles con ese personaje (barrio y criterio económico). */
export const homesFor = (npc: string): readonly NpcHome[] => (NPC_HOMES[npc] ?? []).filter((h) => (NPC_HOME_TIERS[npc] ?? []).includes(h.tier));
