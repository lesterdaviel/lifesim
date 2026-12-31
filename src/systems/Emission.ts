// Sin Phaser: lo usan world/Lighting y scripts/check-emission.ts.
import type { BuildingStyle } from '../types/game.ts';
import { EMISSION, STYLE_EMISSION, type EmissionKind } from '../data/emission.ts';
import { mix } from './Sunlight.ts';

const hex = (c: string): number => Number.parseInt(c.slice(1), 16);
const LIGHTS = Object.fromEntries(Object.entries(EMISSION).map(([k, e]) => [k, e.light.map(hex)])) as Record<EmissionKind, number[]>;

/** La clase de luz de una fachada; quien no tiene la suya es una casa. */
export const emissionOf = (style: BuildingStyle): EmissionKind => STYLE_EMISSION[style] ?? 'home';

/** El color de su luz. `i`, el número fijo del hueco: con varios colores, el mismo hueco lleva siempre el mismo. */
export const emissionLight = (kind: EmissionKind, i = 0): number => LIGHTS[kind][i % LIGHTS[kind].length];

/** La luz que llega al suelo de delante: la suya sobre la de la farola del barrio; `accent`, cuánto manda el comercio en ese barrio. */
export const emissionPool = (kind: EmissionKind, lamp: number, i = 0, accent = 1): number => mix(lamp, emissionLight(kind, i), Math.min(1, EMISSION[kind].purity * accent));

/** Color y fuerza del halo de un rótulo o una pantalla. */
export const emissionHalo = (kind: EmissionKind): readonly [number, number] => [hex(EMISSION[kind].halo[0]), EMISSION[kind].halo[1]];
