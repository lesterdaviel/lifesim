// OPEN-01B ciudad compuesta: compone varios exteriores en una sola LocationDef global (data/cityLayout.ts) con sus
// costuras de calle, la registra en LocationSystem (registerCity) y redirige a ella las salidas de los interiores
// (cityExit). Puro (sin Phaser). Sin condicionales por id.
import { TILE } from '../config/constants.ts';
import { CITY_AVENUE, CITY_LAYOUT, CITY_OPEN, CITY_SEAMS, type CitySeam } from '../data/cityLayout.ts';
import type { DistrictZone, LocationDef } from '../types/game.ts';
import type { Whereabouts } from './Characters.ts';
import { sectorAt, sectors, type Sector } from './CityLayout.ts';
import { getLocation, hasLocation, registerLocation } from './LocationSystem.ts';
import { terraceEmitters, type Emitter } from './Soundscape.ts';

export const CITY_ID = 'city';

/** Registra la ciudad compuesta de todos los barrios de CITY_LAYOUT; sin efecto si ya lo está. */
export function registerCity(): void {
  if (!hasLocation(CITY_ID)) registerLocation(composeCity(Object.keys(CITY_LAYOUT)));
}

/**
 * registerCity para el arranque: si componer o registrar lanza, lo informa y el juego sigue sin la ciudad (un
 * guardado en 'city' cae entonces al inicio por restore). true si la ciudad queda registrada.
 */
export function safeRegisterCity(
  compose: () => LocationDef = () => composeCity(Object.keys(CITY_LAYOUT)),
  report: (msg: string, err: unknown) => void = console.error,
): boolean {
  if (hasLocation(CITY_ID)) return true;
  try {
    registerLocation(compose());
    return true;
  } catch (e) {
    report('[city] la ciudad compuesta no se pudo registrar; se sigue sin ella', e);
    return false;
  }
}

/**
 * Destino real de una salida: si se entró desde la ciudad y la ciudad tiene el spawn `<barrio>:<spawn>` del destino,
 * se sale a la ciudad; si no, al destino tal cual.
 */
export function cityExit(lastExterior: string, to: { location: string; spawn: string }): { location: string; spawn: string } {
  if (lastExterior !== CITY_ID || !hasLocation(CITY_ID)) return to;
  const spawn = `${to.location}:${to.spawn}`;
  return getLocation(CITY_ID).spawns[spawn] ? { location: CITY_ID, spawn } : to;
}

/**
 * Desplazamiento en tiles de `location` vista desde `here`: {0,0} si es la misma; el de su sector si `here` es una
 * localización compuesta que la contiene; null si desde `here` no se ve (o `here` no existe).
 */
export function offsetIn(here: string, location: string): { ox: number; oy: number } | null {
  if (here === location) return { ox: 0, oy: 0 };
  if (!hasLocation(here)) return null;
  const s = getLocation(here).sectors?.find((x) => x.id === location);
  return s ? { ox: s.ox, oy: s.oy } : null;
}

/** El paradero `w` en coordenadas de `here`: el mismo si ya está en `here` o no se ve desde allí. */
export function framed(here: string, w: Whereabouts): Whereabouts {
  if (w.location === here) return w;
  const o = offsetIn(here, w.location);
  return o ? { ...w, location: here, tx: w.tx + o.ox, ty: w.ty + o.oy } : w;
}

/** Un exterior dentro de la escena: el propio sitio con {0,0}, o un sector de una localización compuesta. */
export interface Slot {
  id: string;
  def: LocationDef;
  ox: number;
  oy: number;
}

/** Los huecos de `def`: sus sectores, o él mismo en {0,0} si no es compuesta. */
export function slotsOf(def: LocationDef): Slot[] {
  return def.sectors?.map((s) => ({ id: s.id, def: getLocation(s.id), ox: s.ox, oy: s.oy })) ?? [{ id: def.id, def, ox: 0, oy: 0 }];
}

/** ¿El rect del hueco (con su suelo), ampliado `pad` tiles, corta [x0,x1)×[y0,y1)? */
const meets = (s: Slot, x0: number, y0: number, x1: number, y1: number, pad = 0): boolean =>
  s.ox - pad < x1 && s.ox + (s.def.ground[0]?.length ?? 0) + pad > x0 && s.oy - pad < y1 && s.oy + s.def.ground.length + pad > y0;

/** El hueco que contiene el tile global; fuera de todos (avenida, relleno), `prev`. */
export function activeSlot(slots: readonly Slot[], tile: { tx: number; ty: number }, prev: number): number {
  const i = slots.findIndex((s) => meets(s, tile.tx, tile.ty, tile.tx + 1, tile.ty + 1));
  return i >= 0 ? i : prev;
}

/** Los huecos cuyo rect corta la vista (en tiles) ampliada 4 tiles, más el activo. */
export function liveSlots(slots: readonly Slot[], view: { x: number; y: number; w: number; h: number }, active: number): number[] {
  return slots.flatMap((s, i) => (i === active || meets(s, view.x, view.y, view.x + view.w, view.y + view.h, 4) ? [i] : []));
}

/** El tope de gente de cada calle viva: el presupuesto de la calidad repartido entre `live` calles, al menos 1. */
export const budgetShare = (total: number, live: number): number => Math.max(1, Math.floor(total / Math.max(1, live)));

/**
 * El murmullo de las terrazas de `slot` (lugares de `places` con su locationId) con la gente de su calle, ambas en
 * tiles del hueco, devuelto en tiles de la escena (+ ox, oy). En un sitio suelto, lo de siempre.
 */
export function slotTerraceEmitters<P extends { locationId: string; anchors?: readonly string[] }>(
  slot: Slot,
  places: readonly P[],
  open: (place: P) => boolean,
  agents: readonly { x: number; y: number; moving: boolean }[],
): Emitter[] {
  return places
    .filter((p) => p.locationId === slot.id)
    .flatMap((p) => {
      const spots = (p.anchors ?? []).map((a) => slot.def.points?.[a]).filter((s): s is NonNullable<typeof s> => !!s);
      return terraceEmitters(spots, open(p), agents);
    })
    .map((e) => (e.x !== undefined && e.y !== undefined ? { ...e, x: e.x + slot.ox, y: e.y + slot.oy } : e));
}

/** Campos de LocationDef que composeCity sabe componer; cualquier otro con valor hace lanzar. */
const HANDLED: ReadonlySet<string> = new Set([
  'id', 'name', 'kind', 'ground', 'props', 'buildings', 'landmarks', 'portals', 'npcs', 'spawns', 'points', 'links',
  'tables', 'zones', 'district', 'inspects', 'terminals', 'spots', 'signals', 'areas', 'skate', 'showcase',
  'garlands', 'foreground', 'stallAnchors', 'racks', 'fittings', 'finish', 'traffic', 'rides', 'metro', 'pitch',
  'strobe', 'venue', 'ambient', 'workplace', 'home',
] satisfies readonly (keyof LocationDef)[]);

function unique(what: string, ids: readonly string[]): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) throw new Error(`cityCompose: ${what} '${id}' repetido`);
    seen.add(id);
  }
}

/** Distancia de Chebyshev del tile (x,y) al rectángulo del sector; 0 dentro. */
const cheb = (s: Sector, x: number, y: number): number =>
  Math.max(s.ox - x, x - (s.ox + s.w - 1), s.oy - y, y - (s.oy + s.h - 1), 0);

/**
 * La ciudad compuesta de `ids`: suelo, colisión, contenido y grafo de cada sector desplazados a tiles globales
 * (px en guirnaldas y primer plano). Fuera de los sectores, a distancia d (Chebyshev) del más cercano: d=1 acera
 * (','), 2..`avenue` calzada ('.'), más lejos 'V'; dos sectores a ≤2·`avenue` comparten avenida. Encima, las costuras.
 * Los edificios de `open` no entran (abren su borde a la avenida). Portales, spawns, edificios y semáforos llevan el
 * prefijo `<sector>:`; puntos, NPC, mesas y anclas conservan su id y deben ser únicos. La registra
 * registerCity() y va sin tráfico. Lanza si un id se repite, si una costura pisa un sector, si `open` nombra un
 * edificio que no existe, si un sector trae un campo no soportado o si un campo único (escaparate, skate, campo,
 * recinto…) aparece en dos sectores.
 */
export function composeCity(
  ids: readonly string[],
  seams: readonly CitySeam[] = CITY_SEAMS,
  list: readonly Sector[] = sectors(),
  get: (id: string) => LocationDef = getLocation,
  open: Readonly<Record<string, readonly string[]>> = CITY_OPEN,
  avenue: number = CITY_AVENUE,
): LocationDef {
  unique('sector', ids);
  const parts = ids.map((id) => {
    const s = list.find((x) => x.id === id);
    if (!s) throw new Error(`cityCompose: sector desconocido '${id}'`);
    const raw = get(id);
    for (const [k, v] of Object.entries(raw))
      if (v !== undefined && !HANDLED.has(k)) throw new Error(`cityCompose: campo no soportado '${k}' en '${id}'`);
    const shut = open[id] ?? [];
    for (const b of shut) {
      const def = (raw.buildings ?? []).find((x) => x.id === b);
      if (!def) throw new Error(`cityCompose: '${id}' no tiene el edificio '${b}' que abrir`);
      // Abrir un edificio con puerta o interior borraría una afordancia real.
      if (def.doorX !== undefined || def.enter !== undefined)
        throw new Error(`cityCompose: '${id}:${b}' tiene puerta o interior y no se puede abrir`);
    }
    const loc = shut.length ? { ...raw, buildings: raw.buildings?.filter((b) => !shut.includes(b.id)) } : raw;
    return { s, loc };
  });
  const W = Math.max(...parts.map(({ s }) => s.ox + s.w)) + avenue;
  const H = Math.max(...parts.map(({ s }) => s.oy + s.h)) + avenue;
  // ponytail: W·H·sectores (≈55k × 10); un barrido de distancias si la ciudad crece mucho.
  const grid = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x): string => {
      const d = Math.min(...parts.map(({ s }) => cheb(s, x, y)));
      return d === 1 && avenue >= 1 ? ',' : d >= 2 && d <= avenue ? '.' : 'V';
    }),
  );
  for (const { s, loc } of parts)
    loc.ground.forEach((row, y) => [...row].forEach((ch, x) => (grid[s.oy + y][s.ox + x] = ch)));
  for (const [ch, x0, y0, w, h] of seams)
    for (let y = y0; y < y0 + h; y++)
      for (let x = x0; x < x0 + w; x++) {
        const hit = sectorAt({ tx: x, ty: y }, list);
        if (hit !== null) throw new Error(`cityCompose: costura en (${x},${y}) pisa el sector '${hit}'`);
        if (grid[y]?.[x] !== undefined) grid[y][x] = ch;
      }

  const at = <T extends { tx: number; ty: number }>(p: T, s: Sector): T => ({ ...p, tx: p.tx + s.ox, ty: p.ty + s.oy });
  const all = <T extends { tx: number; ty: number }>(pick: (loc: LocationDef) => readonly T[] | undefined): T[] =>
    parts.flatMap(({ s, loc }) => (pick(loc) ?? []).map((p) => at(p, s)));
  /** Campo que sólo puede tener un sector: su dueño, o nada. */
  const owner = (k: keyof LocationDef) => {
    const has = parts.filter(({ loc }) => loc[k] !== undefined);
    if (has.length > 1) throw new Error(`cityCompose: '${k}' en varios sectores (${has.map(({ s }) => s.id).join(', ')})`);
    return has[0];
  };

  const points = Object.fromEntries(
    parts.flatMap(({ s, loc }) => Object.entries(loc.points ?? {}).map(([k, p]) => [k, at(p, s)] as const)),
  );
  const spawns = parts.flatMap(({ s, loc }) => Object.entries(loc.spawns).map(([k, p]) => [`${s.id}:${k}`, at(p, s)] as const));
  const portals = parts.flatMap(({ s, loc }) => loc.portals.map((p) => ({ ...at(p, s), id: `${s.id}:${p.id}` })));
  const npcs = all((loc) => loc.npcs);
  const tables = parts.flatMap(({ s, loc }) => (loc.tables ?? []).map((t) => ({ ...t, service: at(t.service, s) })));
  const signals = parts.flatMap(({ s, loc }) => (loc.signals ?? []).map((x) => ({ ...at(x, s), id: `${s.id}:${x.id}` })));
  const stallAnchors = all((loc) => loc.stallAnchors);
  const buildings = parts.flatMap(({ s, loc }) =>
    (loc.buildings ?? []).map((b) => ({
      ...at(b, s),
      id: `${s.id}:${b.id}`,
      ...(b.doorX !== undefined ? { doorX: b.doorX + s.ox } : {}),
    })),
  );
  unique('punto', parts.flatMap(({ loc }) => Object.keys(loc.points ?? {})));
  unique('NPC', npcs.map((n) => n.id));
  unique('mesa', tables.map((t) => t.id));
  unique('semáforo', signals.map((x) => x.id));
  unique('ancla', stallAnchors.map((x) => x.id));
  unique('edificio', buildings.map((b) => b.id));
  unique('portal', portals.map((p) => p.id));
  unique('spawn', spawns.map(([k]) => k));

  const zones: DistrictZone[] = parts.flatMap(({ s, loc }) => [
    ...(loc.district ? [{ profile: loc.district, tx: s.ox, ty: s.oy, w: s.w, h: s.h }] : []),
    ...(loc.zones ?? []).map((z) => at(z, s)),
  ]);
  const px = (s: Sector) => ({ dx: s.ox * TILE, dy: s.oy * TILE });
  const finishes = new Set(parts.map(({ loc }) => loc.finish));
  const showcase = owner('showcase');
  const skate = owner('skate');
  const pitch = owner('pitch');
  const strobe = owner('strobe');
  const scalar = (k: 'venue' | 'ambient' | 'workplace' | 'home') => owner(k)?.loc[k];

  return {
    id: 'city',
    name: 'Ciudad',
    kind: 'exterior',
    ground: grid.map((r) => r.join('')),
    buildings,
    props: all((loc) => loc.props),
    landmarks: parts.flatMap(({ s, loc }) =>
      (loc.landmarks ?? []).map((l) => ({ ...at(l, s), solid: l.solid.map((c) => at(c, s)) })),
    ),
    portals,
    npcs,
    spawns: Object.fromEntries(spawns),
    points,
    links: parts.flatMap(({ loc }) => loc.links ?? []),
    tables,
    zones,
    inspects: all((loc) => loc.inspects),
    terminals: all((loc) => loc.terminals),
    spots: all((loc) => loc.spots),
    signals,
    areas: all((loc) => loc.areas),
    stallAnchors,
    racks: all((loc) => loc.racks),
    fittings: parts.flatMap(({ loc }) => loc.fittings ?? []),
    garlands: parts.flatMap(({ s, loc }) => {
      const { dx, dy } = px(s);
      return (loc.garlands ?? []).map((g) => ({ ...g, x0: g.x0 + dx, y0: g.y0 + dy, x1: g.x1 + dx, y1: g.y1 + dy }));
    }),
    foreground: parts.flatMap(({ s, loc }) => {
      const { dx, dy } = px(s);
      return (loc.foreground ?? []).map((f) => ({ ...f, x: f.x + dx, y: f.y + dy }));
    }),
    // pitch y strobe también son rectángulos en tiles (types/game.ts): se desplazan como showcase.
    showcase: showcase?.loc.showcase && at(showcase.loc.showcase, showcase.s),
    skate: skate?.loc.skate && {
      ...skate.loc.skate,
      tx0: skate.loc.skate.tx0 + skate.s.ox,
      tx1: skate.loc.skate.tx1 + skate.s.ox,
      row: skate.loc.skate.row + skate.s.oy,
    },
    pitch: pitch?.loc.pitch && at(pitch.loc.pitch, pitch.s),
    strobe: strobe?.loc.strobe && at(strobe.loc.strobe, strobe.s),
    venue: scalar('venue'),
    ambient: scalar('ambient'),
    workplace: scalar('workplace'),
    home: scalar('home'),
    finish: finishes.size === 1 ? [...finishes][0] : undefined,
    sectors: parts.map(({ s }) => ({ id: s.id, ox: s.ox, oy: s.oy })),
    // ponytail: traffic, rides y metro no se componen: los carriles (traffic.lanes) sólo tienen fila, sin extensión
    // en x, y cruzarían toda la rejilla global; el tráfico por tramos llega en C6.
  };
}
