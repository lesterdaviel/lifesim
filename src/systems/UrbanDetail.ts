// Sin Phaser: lo usan world/UrbanDetailArt y scripts/check-urban-detail.ts.
import type { BuildingDef, BuildingStyle, LocationDef } from '../types/game.ts';
import { PROPS } from '../world/tiles.ts';
import { facadeRows, rowWidths, STOREY_ROWS } from './LocationSystem.ts';

/**
 * GFX-01 · Lo pequeño que falta en una calle de verdad, y por qué está donde está. Sale de los datos del barrio con
 * semilla: el mismo sitio, siempre lo mismo. Es un plan (qué pieza y en qué píxel), sin dibujo ni nada que choque: ni un
 * prop nuevo, así que colisiones, caminos, puertas y tramos del grafo son los de siempre.
 *
 *   - Fachada: sólo en los paños ciegos entre ventanas (world/BuildingArt deja los huecos en las columnas impares),
 *     nunca sobre un hueco, la puerta ni su rótulo. Arriba, lo de las casas (aparatos, parabólicas, tiestos, rejillas);
 *     abajo, lo de la calle (contadores, buzones, carteles). Y el cable grapado que recorre la fachada hasta su caja.
 *   - Suelo: arquetas de agua junto a los portales y registros de telefonía cada cierto tramo de acera; grietas donde
 *     una raíz levanta la losa; hierba al pie de los muros de los pasajes; zanjas parcheadas que cruzan la calzada hasta
 *     un portal; matas y margaritas en la hierba.
 *   - Aire: cables de lado a lado de un pasaje o de una calle estrecha, de fachada a fachada.
 */

/** Tamaño de cada pieza en px; `n`, cuántas versiones hay (world/UrbanDetailArt las dibuja en un solo atlas). */
export const PIECES = {
  ac: { w: 10, h: 10, n: 3 }, dish: { w: 9, h: 9, n: 2 }, pot: { w: 8, h: 9, n: 3 }, grille: { w: 6, h: 5, n: 2 },
  meter: { w: 8, h: 11, n: 2 }, mail: { w: 9, h: 8, n: 2 }, bill: { w: 9, h: 12, n: 5 }, box: { w: 5, h: 6, n: 1 },
  water: { w: 6, h: 6, n: 2 }, telecom: { w: 15, h: 9, n: 2 }, slab: { w: 14, h: 10, n: 2 },
  crack: { w: 14, h: 9, n: 4 }, roadcrack: { w: 15, h: 8, n: 3 }, trench: { w: 6, h: 16, n: 1 },
  weed: { w: 6, h: 6, n: 3 }, tuft: { w: 8, h: 6, n: 3 }, daisies: { w: 11, h: 7, n: 3 },
} as const;
export type Piece = keyof typeof PIECES;

export interface Decal {
  piece: Piece;
  /** Versión, de 0 a n − 1. */
  v: number;
  x: number;
  y: number;
}

/** Un cable colgado entre dos puntos (px de mundo); `sag`, cuánto cae en medio. */
export interface Cable {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  sag: number;
}

export interface UrbanPlan {
  ground: Decal[];
  walls: Decal[];
  /** Grapados a la fachada: van con ella, horneados. */
  clipped: Cable[];
  /** Por encima de la gente (LAYER.overhead). */
  aerial: Cable[];
}

const T = 16;
const WALK = new Set([',', 'P', 'c', '~']);
const ROAD = new Set(['.', 'u', 'l']);
/** Edificios pintados en una pieza o de cristal corrido: sin paños ciegos donde colgar nada. */
const NO_PIERS: ReadonlySet<BuildingStyle> = new Set<BuildingStyle>(['metro', 'church', 'hospital', 'megastore', 'stadium', 'office', 'gym', 'res-modern', 'department', 'arcade', 'gallery', 'mma-gym', 'streetwear', 'works', 'backdrop']);
/** Planta baja con ventanas alternas (Look.shop 'windows'): también tiene paños. */
const GROUND_PIERS: ReadonlySet<BuildingStyle> = new Set<BuildingStyle>(['res-brick', 'res-stone', 'res-plaster', 'res-historic', 'res-noble', 'cafe', 'coffee', 'hardware', 'restaurant']);
const HOUSE = /^(res-|home)/;
const TREES = new Set(['tree', 'plane-tree', 'bed-tree']);

/** Número fijo de 0 a 1 por sitio y motivo. */
export function roll(a: number, b: number, k: number): number {
  let h = Math.imul(a * 374761393 + b * 668265263 + k * 2246822519, 3266489917);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}
const pick = <P extends Piece>(piece: P, x: number, y: number, r: number): Decal => ({ piece, v: Math.floor(r * PIECES[piece].n), x: Math.round(x), y: Math.round(y) });

/** Lo que hay en cada tile de edificio. */
function footprint(def: LocationDef): Map<string, BuildingDef> {
  const out = new Map<string, BuildingDef>();
  for (const b of def.buildings ?? []) for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) out.set(`${x},${y}`, b);
  return out;
}

function facades(def: LocationDef, plan: UrbanPlan): void {
  for (const b of def.buildings ?? []) {
    // Las piezas volumétricas (BuildingDef.volume) pintan su fachada aparte, con su propia profundidad.
    if (b.front !== 's' || b.volume || NO_PIERS.has(b.style)) continue;
    const floors = b.floors ?? 1;
    const house = HOUSE.test(b.style);
    const groundTop = b.ty + b.h - STOREY_ROWS;
    const roof = b.ty + b.h - facadeRows(b);
    // Ni en la junta entre dos casas de la misma manzana, que lleva su pilastra o sus sillares.
    const joints = new Set<number>();
    if (house) rowWidths(b).reduce((x, w) => (joints.add(x + w - 1).add(x + w), x + w), 0);
    let last = '';
    // Sin los extremos: ahí van bajantes y sillares de esquina.
    for (let i = 2; i < b.w - 1; i += 2) {
      if (joints.has(i)) continue;
      const tx = b.tx + i;
      const x = tx * T;
      // El primer piso ya lleva su aparato en algún paño (world/ResidentialArt); aquí sólo la rejilla, en lo alto.
      if (floors > 1 && roll(tx, groundTop, 1) < 0.3) plan.walls.push(pick('grille', x + 5, (groundTop - STOREY_ROWS) * T + 4, roll(tx, groundTop, 2)));
      for (let f = 2; f < floors; f++) {
        const top = (groundTop - f * STOREY_ROWS) * T;
        const r = roll(tx, top, 3);
        // Nunca dos vecinos con lo mismo: se lee como un sello.
        const kind = r < 0.26 ? 'ac' : r < 0.4 ? 'dish' : r < 0.6 ? 'pot' : '';
        if (!kind || kind === last) {
          last = '';
          continue;
        }
        last = kind;
        plan.walls.push(pick(kind, x + 3, top + 11 + Math.floor(roll(tx, top, 4) * 4), roll(tx, top, 5)));
      }
      // A pie de calle, donde no estorbe a la puerta ni a la placa que lleva al lado.
      if (!GROUND_PIERS.has(b.style) || (b.doorX !== undefined && Math.abs(tx - b.doorX) <= 1)) continue;
      const near = b.doorX !== undefined && Math.abs(tx - b.doorX) <= 3;
      const r = roll(tx, groundTop, 6);
      const y = groundTop * T;
      // Junto al portal, contadores y buzones; lejos de él y en cualquier paño de un local, carteles.
      if (house && near && r < 0.75) plan.walls.push(r < 0.4 ? pick('meter', x + 4, y + 15, roll(tx, y, 7)) : pick('mail', x + 4, y + 16, roll(tx, y, 7)));
      else if ((!near || !house) && r < (house ? 0.6 : 0.9)) plan.walls.push(pick('bill', x + 4, y + 14, roll(tx, y, 8)));
    }
    // El cable de la luz y el teléfono, grapado bajo la imposta de la planta baja, y su caja.
    if (house && floors > 1 && roof < groundTop) {
      const y = groundTop * T + 1;
      for (let x = b.tx * T + 4; x < (b.tx + b.w) * T - 20; x += 32) plan.clipped.push({ x0: x, y0: y, x1: Math.min(x + 32, (b.tx + b.w) * T - 4), y1: y, sag: 2 });
      const side = roll(b.tx, b.ty, 9) < 0.5 ? b.tx * T + 6 : (b.tx + b.w) * T - 11;
      plan.walls.push(pick('box', side, y - 2, 0));
    }
  }
}

function pavement(def: LocationDef, built: Map<string, BuildingDef>, plan: UrbanPlan): void {
  const at = (x: number, y: number): string => (built.has(`${x},${y}`) ? '#' : def.ground[y]?.[x] ?? '');
  // Donde ya hay algo (también las marcas planas), delante de una puerta y en los pasos y sus bordes, nada.
  const taken = new Set<string>();
  for (const p of def.props) for (let k = 0; k < (PROPS[p.kind].tilesWide ?? 1); k++) taken.add(`${p.tx + k},${p.ty}`);
  for (const b of def.buildings ?? []) if (b.doorX !== undefined) for (let k = -1; k <= 1; k++) taken.add(`${b.doorX + k},${b.front === 'n' ? b.ty - 1 : b.ty + b.h}`);
  def.ground.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === 'z' || row[x] === 'T') for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) taken.add(`${x + dx},${y + dy}`);
  });
  const put = (piece: Piece, tx: number, ty: number, k: number): void => {
    const { w, h } = PIECES[piece];
    taken.add(`${tx},${ty}`);
    plan.ground.push(pick(piece, tx * T + Math.floor(roll(tx, ty, k) * (T - w + 1)), ty * T + Math.floor(roll(tx, ty, k + 1) * (T - h + 1)), roll(tx, ty, k + 2)));
  };
  const free = (x: number, y: number, set: ReadonlySet<string>): boolean => set.has(at(x, y)) && !taken.has(`${x},${y}`);

  // La acometida de cada portal: la arqueta del agua a dos tiles de la puerta y, en alguno, la zanja hasta la calzada.
  for (const b of def.buildings ?? []) {
    if (b.doorX === undefined || !b.front) continue;
    const dir = b.front === 'n' ? -1 : 1;
    const y = b.front === 'n' ? b.ty - 1 : b.ty + b.h;
    const x = b.doorX + (roll(b.tx, b.ty, 20) < 0.5 ? 2 : -2);
    if (free(x, y, WALK)) put('water', x, y, 21);
    if (roll(b.tx, b.ty, 24) >= 0.35) continue;
    let ry = y;
    while (WALK.has(at(x, ry))) ry += dir;
    // De bordillo a bordillo, por la calzada (el carril bici, pintado, se queda como está).
    for (let n = 0; n < 4 && (ROAD.has(at(x, ry)) || at(x, ry) === 'b'); n++, ry += dir) {
      if (!free(x, ry, ROAD)) continue;
      taken.add(`${x},${ry}`);
      plan.ground.push({ piece: 'trench', v: 0, x: x * T + 5, y: ry * T });
    }
  }
  const trees = def.props.filter((p) => TREES.has(p.kind));
  for (let y = 0; y < def.ground.length; y++) {
    let since = 9;
    for (let x = 0; x < def.ground[0].length; x++, since++) {
      if (free(x, y, WALK)) {
        const kerb = ROAD.has(at(x, y + 1)) || ROAD.has(at(x, y - 1)) || at(x, y + 1) === 'b' || at(x, y - 1) === 'b';
        const alley = at(x, y) === 'c' && (at(x - 1, y) === '#' || at(x + 1, y) === '#');
        const rooted = trees.some((p) => Math.abs(p.tx - x) <= 2 && Math.abs(p.ty - y) <= 1);
        const r = roll(x, y, 30);
        // Los registros van en línea por el lado del bordillo, a tramos largos y desiguales.
        if (kerb && at(x, y) !== 'c' && since > 17 + roll(x, y, 31) * 14) {
          put('telecom', x, y, 32);
          since = 0;
        } else if (alley && r < 0.3) {
          const left = at(x - 1, y) === '#';
          plan.ground.push(pick('weed', left ? x * T : (x + 1) * T - 6, y * T + Math.floor(roll(x, y, 33) * 10), roll(x, y, 34)));
          taken.add(`${x},${y}`);
        } else if (r < (rooted ? 0.3 : 0.018)) put('crack', x, y, 35);
        else if (r > 0.988 && at(x, y) !== 'c') put('slab', x, y, 38);
      } else if (free(x, y, ROAD) && roll(x, y, 41) < 0.045) put('roadcrack', x, y, 42);
      else if (free(x, y, new Set(['g']))) {
        // Matas junto a lo que no se siega (un muro, un árbol, el borde); margaritas, en corros sueltos.
        const edge = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== 'g');
        const r = roll(x, y, 45);
        if (r < (edge ? 0.2 : 0.04)) put('tuft', x, y, 46);
        else if (r > 0.965) put('daisies', x, y, 49);
      }
    }
  }
}

function aerial(def: LocationDef, built: Map<string, BuildingDef>, plan: UrbanPlan): void {
  const at = (x: number, y: number): string => def.ground[y]?.[x] ?? '';
  const cols = def.ground[0].length;
  // La Calle del Carmen ya tiene sus guirnaldas.
  const festive = (x: number, y: number): boolean => (def.zones ?? []).some((z) => z.profile === 'vintage' && x >= z.tx && x < z.tx + z.w && y >= z.ty && y < z.ty + z.h);
  const wall = (x: number, y: number): BuildingDef | undefined => built.get(`${x},${y}`);
  // Pasajes: de pared a pared, a tramos.
  let lastRow = -9;
  for (let y = 1; y < def.ground.length; y++) {
    if (y - lastRow < 3) continue;
    for (let x = 1; x < cols - 2; x++) {
      if (at(x, y) !== 'c' || !wall(x - 1, y) || wall(x, y)) continue;
      let end = x;
      while (end + 1 < cols && at(end + 1, y) === 'c' && !wall(end + 1, y)) end++;
      const width = end - x + 1;
      if (width >= 2 && width <= 6 && wall(end + 1, y) && !festive(x, y) && roll(x, y, 60) < 0.6) {
        plan.aerial.push({ x0: x * T - 1, y0: y * T + Math.floor(roll(x, y, 61) * 8), x1: (end + 1) * T, y1: y * T + Math.floor(roll(x, y, 62) * 10), sag: 2 + width });
        lastRow = y;
      }
      x = end;
    }
  }
  // Calles estrechas: del cable de una fachada (en un paño, entre dos ventanas) al alero de enfrente. Pocos.
  for (const b of def.buildings ?? []) {
    if (b.front !== 's' || b.volume || (b.floors ?? 1) < 2 || NO_PIERS.has(b.style)) continue;
    const y0 = b.ty + b.h;
    for (let i = 4; i < b.w - 2; i += 22) {
      const x = b.tx + i;
      let y = y0;
      while (y < def.ground.length && !wall(x, y) && at(x, y) !== 'z' && y - y0 <= 5) y++;
      if (!wall(x, y) || y - y0 < 3 || festive(x, y0) || roll(x, y0, 63) >= 0.7) continue;
      const slant = roll(x, y0, 64) < 0.5 ? -4 : 4;
      const far = wall(x + slant, y);
      if (!far || NO_PIERS.has(far.style)) continue;
      plan.aerial.push({ x0: x * T + 8, y0: (y0 - STOREY_ROWS) * T + 2, x1: (x + slant) * T + 8, y1: y * T + 3, sag: 9 });
    }
  }
}

const plans = new WeakMap<LocationDef, UrbanPlan>();
/** El plan de un sitio con LocationDef.urbanDetail (sin él, vacío). Se calcula una vez. */
export function urbanPlan(def: LocationDef): UrbanPlan {
  const known = plans.get(def);
  if (known) return known;
  const plan: UrbanPlan = { ground: [], walls: [], clipped: [], aerial: [] };
  if (def.urbanDetail) {
    const built = footprint(def);
    facades(def, plan);
    pavement(def, built, plan);
    aerial(def, built, plan);
  }
  plans.set(def, plan);
  return plan;
}
