// Transitabilidad de todos los mapas con la regla única de colisión (systems/LocationSystem.solidMask: la misma que
// construye los cuerpos del jugador en world/LocationBuilder y la que usan las rutas de los NPC): `npm run check`.
// Falla si un spawn está en algo sólido, si un portal no tiene un tile libre al lado (no se le puede usar), si un
// portal lleva a un spawn que no existe o es sólido, si desde algún spawn no se llega a ninguna salida (atrapado), o si
// un punto con nombre (destino de NPC) o un NPC fijo está sobre algo sólido. Comprueba también que detecta un fallo.
import assert from 'node:assert/strict';
import { allLocations, getLocation, isStandable, isWalkable } from '../src/systems/LocationSystem.ts';
import type { LocationDef } from '../src/types/game.ts';

const DIRS = [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]] as const;
const key = (tx: number, ty: number): string => `${tx},${ty}`;

/** Tiles pisables alcanzables desde (tx, ty) en cuatro direcciones. */
function flood(loc: LocationDef, tx: number, ty: number): Set<string> {
  const seen = new Set([key(tx, ty)]);
  const queue: [number, number][] = [[tx, ty]];
  while (queue.length) {
    const [x, y] = queue.pop()!;
    for (const [dx, dy] of DIRS) {
      const k = key(x + dx, y + dy);
      if (seen.has(k) || !isWalkable(loc, x + dx, y + dy)) continue;
      seen.add(k);
      queue.push([x + dx, y + dy]);
    }
  }
  return seen;
}

function problems(loc: LocationDef): string[] {
  const out: string[] = [];
  for (const [id, s] of Object.entries(loc.spawns)) if (!isWalkable(loc, s.tx, s.ty)) out.push(`spawn ${id} (${s.tx},${s.ty}) sobre sólido`);
  // Un portal se usa desde su tile o uno vecino: alguno tiene que poder pisarse. El tren sube desde el borde del andén.
  const usable = loc.portals.filter((p) => !p.train);
  const exits = new Set<string>();
  for (const p of usable) {
    const near = DIRS.map(([dx, dy]) => [p.tx + dx, p.ty + dy] as const).filter(([x, y]) => isWalkable(loc, x, y));
    if (!near.length) out.push(`portal ${p.id} (${p.tx},${p.ty}) sin tile libre al lado`);
    for (const [x, y] of near) exits.add(key(x, y));
    if (p.offMap) continue;
    const to = getLocation(p.to.location).spawns[p.to.spawn];
    if (!to) out.push(`portal ${p.id} → ${p.to.location}:${p.to.spawn}, que no existe`);
  }
  for (const p of loc.portals.filter((q) => q.train)) exits.add(key(p.tx, p.ty));
  // Desde cada spawn se llega a alguna salida (portal o tren). Un mapa sin salidas (sólo se entra) no se mira.
  if (exits.size) {
    for (const [id, s] of Object.entries(loc.spawns)) {
      if (!isWalkable(loc, s.tx, s.ty)) continue;
      const reach = flood(loc, s.tx, s.ty);
      if (![...exits].some((k) => reach.has(k))) out.push(`spawn ${id} (${s.tx},${s.ty}): no se llega a ninguna salida`);
    }
  }
  const portalTiles = new Set(loc.portals.map((p) => key(p.tx, p.ty)));
  for (const [id, p] of Object.entries(loc.points ?? {})) if (!isStandable(loc, p.tx, p.ty) && !portalTiles.has(key(p.tx, p.ty))) out.push(`punto ${id} (${p.tx},${p.ty}) sobre sólido`);
  for (const n of loc.npcs) if (!isStandable(loc, n.tx, n.ty)) out.push(`NPC fijo ${n.id} (${n.tx},${n.ty}) sobre sólido`);
  return out;
}

const locations = allLocations();
let portals = 0;
let spawns = 0;
const found: string[] = [];
for (const loc of locations) {
  portals += loc.portals.length;
  spawns += Object.keys(loc.spawns).length;
  for (const p of problems(loc)) found.push(`[${loc.id}] ${p}`);
}
assert.deepEqual(found, [], `transitabilidad rota:\n  ${found.join('\n  ')}`);

// La comprobación detecta un fallo de verdad: un spawn encima de una pared.
{
  const base = getLocation('cafe');
  const wall = (() => {
    for (let y = 0; y < base.ground.length; y++) for (let x = 0; x < base.ground[y].length; x++) if (!isWalkable(base, x, y)) return { tx: x, ty: y };
    throw new Error('el café no tiene ni un tile sólido');
  })();
  const broken: LocationDef = { ...base, id: 'check-walkability-roto', spawns: { ...base.spawns, roto: { ...wall, facing: 'down' } } };
  assert.ok(problems(broken).some((p) => p.startsWith('spawn roto')), 'no detecta un spawn en un sólido');
}

console.log(`check-walkability: OK (${locations.length} mapas, ${spawns} spawns, ${portals} portales: todo pisable, usable y con salida)`);
