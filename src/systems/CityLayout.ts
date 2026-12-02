// CITY-UNI M1: coloca cada exterior de data/locations.ts en un plano global de tiles
// según data/cityLayout.ts. Puro (sin Phaser) y, por ahora, sin uso en el runtime:
// sólo lo lee scripts/check-city-layout.ts. Sin condicionales por id.
import { LOCATIONS } from '../data/locations.ts';
import { CITY_EXCLUDED, CITY_LAYOUT, type CityOffset } from '../data/cityLayout.ts';
import type { LocationDef } from '../types/game.ts';

export interface Sector {
  id: string;
  name: string;
  w: number;
  h: number;
  ox: number;
  oy: number;
}

export interface TilePos {
  tx: number;
  ty: number;
}

const EXTERIORS = LOCATIONS.filter((l) => l.kind === 'exterior');

/**
 * Un sector por exterior elegible (los de `excluded` no entran). Falla si un exterior no está
 * ni en `layout` ni en `excluded`, si está en ambos, o si alguno de los dos nombra algo que no es un exterior.
 */
export function sectors(
  layout: Readonly<Record<string, CityOffset>> = CITY_LAYOUT,
  excluded: Readonly<Record<string, string>> = CITY_EXCLUDED,
  exteriors: readonly LocationDef[] = EXTERIORS,
): Sector[] {
  const ids = new Set(exteriors.map((l) => l.id));
  for (const id of Object.keys(layout)) if (!ids.has(id)) throw new Error(`cityLayout: '${id}' no es un exterior`);
  for (const id of Object.keys(excluded)) {
    if (!ids.has(id)) throw new Error(`cityLayout: excluido '${id}' no es un exterior`);
    if (layout[id]) throw new Error(`cityLayout: '${id}' está a la vez en CITY_LAYOUT y en CITY_EXCLUDED`);
  }
  return exteriors.filter((l) => !(l.id in excluded)).map((l) => {
    const off = layout[l.id];
    if (!off) throw new Error(`cityLayout: al exterior '${l.id}' le falta desplazamiento (ni en CITY_LAYOUT ni en CITY_EXCLUDED)`);
    return { id: l.id, name: l.name, w: l.ground[0].length, h: l.ground.length, ox: off.ox, oy: off.oy };
  });
}

function sector(id: string, list: readonly Sector[]): Sector {
  const s = list.find((x) => x.id === id);
  if (!s) throw new Error(`cityLayout: sector desconocido '${id}'`);
  return s;
}

const inside = (s: Sector, p: TilePos): boolean =>
  p.tx >= s.ox && p.tx < s.ox + s.w && p.ty >= s.oy && p.ty < s.oy + s.h;

export function toGlobal(id: string, p: TilePos, list: readonly Sector[] = sectors()): TilePos {
  const s = sector(id, list);
  return { tx: s.ox + p.tx, ty: s.oy + p.ty };
}

export function toLocal(p: TilePos, list: readonly Sector[] = sectors()): { id: string; tx: number; ty: number } | null {
  const s = list.find((x) => inside(x, p));
  return s ? { id: s.id, tx: p.tx - s.ox, ty: p.ty - s.oy } : null;
}

export function sectorAt(p: TilePos, list: readonly Sector[] = sectors()): string | null {
  return toLocal(p, list)?.id ?? null;
}

