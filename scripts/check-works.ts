// Obras temporales (data/works.ts, systems/Works.ts) sin Phaser, con el reloj a mano: fases por reloj, vallas = huella
// sólida en todo momento, saltos de tiempo, ocupación (espera y cancela), validación fallida, conflicto con otro
// cierre, desvío por acera y que el ciclo repetido no acumula. `node scripts/check-works.ts`.
import assert from 'node:assert/strict';
import { WORKS, type WorksDef } from '../src/data/works.ts';
import { getLocation, isWalkable, ROADWAY } from '../src/systems/LocationSystem.ts';
import { tilePath } from '../src/systems/Navigation.ts';
import { barrierTiles, footprintTiles, phaseAt, planDay, tilesOf, validateWorks, Works, type WorksWorld } from '../src/systems/Works.ts';
import type { GameStateData, TilePoint } from '../src/types/game.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import { parseWorks, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { PROPS } from '../src/world/tiles.ts';

const def = WORKS[0];
assert.ok(def, 'sin obras en data/works.ts');
const loc = getLocation(def.location);
const fp = footprintTiles(def);
const free: WorksWorld = { loc, occupied: [], others: [] };
const k = (p: TilePoint): string => `${p.tx},${p.ty}`;
const sorted = (s: Iterable<string>): string[] => [...s].sort();

/** Lo que se ve es lo sólido: la huella de ahora son exactamente los tiles de las vallas puestas, dentro de la de los datos. */
function same(w: Works, t: number, what: string): void {
  const shown = tilesOf(w.barriers(t));
  assert.deepEqual(sorted(w.footprint(t)), sorted(shown), `${what}: huella ≠ vallas en ${t}`);
  for (const s of shown) assert.ok(fp.has(s), `${what}: valla fuera de la huella en ${s}`);
}

// ---------------------------------------------------------------- datos
assert.equal(PROPS.barrier.tilesWide, 2, 'la valla ya no mide 2×1');
for (const t of fp) {
  const [x, y] = t.split(',').map(Number);
  assert.ok(isWalkable(loc, x, y), `huella ${t} no es suelo libre`);
  assert.ok(['c', ','].includes(loc.ground[y][x]), `huella ${t} no es acera ni adoquín («${loc.ground[y][x]}»)`);
}
assert.deepEqual(sorted(tilesOf(barrierTiles(def))), sorted(fp), 'las vallas no cubren justo la huella');
for (const id of [...def.sides, ...def.keep]) assert.ok(loc.points?.[id], `punto ${id} no existe en ${def.location}`);
// Ningún punto con nombre (destino de NPC) ni spawn dentro de la huella.
for (const [id, p] of Object.entries(loc.points ?? {})) assert.ok(!fp.has(k(p)), `punto ${id} dentro de la huella`);
for (const [id, p] of Object.entries(loc.spawns)) assert.ok(!fp.has(k(p)), `spawn ${id} dentro de la huella`);
for (const b of loc.buildings ?? []) if (b.doorX !== undefined) assert.ok(![...fp].some((t) => t.startsWith(`${b.doorX},`) && Math.abs(Number(t.split(',')[1]) - b.ty) <= b.h), `puerta de ${b.id} en la huella`);
// Un cuerpo (jugador 10×8, NPC 12×8 px) cabe en un tile de 16: basta con una columna libre al lado.
assert.ok(def.active[0] > def.maxWait, 'maxWait se come toda la obra');
assert.ok(def.setup > def.maxWait, 'maxWait más largo que el montaje');
assert.deepEqual(validateWorks(def, free), { ok: true }, 'sin nadie ni otros cierres la obra tiene que poder cerrar');

// Un día con obra y uno sin ella.
let on = -1;
let off = -1;
for (let d = 1; d < 400 && (on < 0 || off < 0); d++) {
  if (planDay(def, d).happens) on = on < 0 ? d : on;
  else off = off < 0 ? d : off;
}
assert.ok(on > 0 && off > 0, 'en 400 días no hay día con obra o sin ella');
const p = planDay(def, on);
assert.ok(p.start >= on * 1440 + def.window[0] * 60 && p.end <= on * 1440 + def.window[1] * 60, 'la obra se sale de su franja');
assert.ok(p.end < (on + 1) * 1440, 'la obra cruza medianoche');
const n = def.barriers.length;

// ---------------------------------------------------------------- A1: sin obra, sin huella
{
  const w = new Works(def);
  for (const t of [off * 1440, off * 1440 + 600, off * 1440 + 1439]) {
    w.update(t, free);
    assert.equal(w.phase(t), 'none', `A1: día sin obra en fase ${w.phase(t)}`);
    assert.equal(w.footprint(t).size, 0, 'A1: día sin obra con huella');
  }
  w.update(p.start - 1, free);
  assert.equal(w.phase(p.start - 1), 'none', 'A1: antes del montaje no es none');
  assert.equal(w.footprint(p.start - 1).size, 0, 'A1: huella antes del montaje');
  assert.equal(w.lifecycle(p.start - 1).lifecycle, 'ELIGIBLE');
}

// ---------------------------------------------------------------- fases minuto a minuto: vallas = huella siempre
{
  const w = new Works(def);
  const seen = new Set<number>();
  for (let t = p.start - 5; t <= p.end + 5; t++) {
    w.update(t, free);
    same(w, t, 'ciclo');
    seen.add(w.barriers(t).length);
  }
  for (let i = 0; i <= n; i++) assert.ok(seen.has(i), `ciclo: nunca hay ${i} vallas (no va por etapas)`);
  const v = new Works(def);
  v.update(p.start, free);
  assert.equal(v.phase(p.start), 'setup');
  assert.equal(v.barriers(p.start).length, 1, 'montaje: la primera valla no se pone al empezar');
  assert.equal(v.footprint(p.start).size, 2, 'montaje: la primera valla no es sólida');
  assert.equal(v.lifecycle(p.start).lifecycle, 'SPAWNING');
  v.update(p.activeAt - 1, free);
  assert.equal(v.barriers(p.activeAt - 1).length, n, 'montaje: al final no están todas las vallas');
  v.update(p.activeAt, free);
  assert.ok(v.closed(p.activeAt), 'libre: no cierra al empezar la obra');
  assert.deepEqual(sorted(v.footprint(p.activeAt + 10)), sorted(fp), 'cerrada: la huella no es la de los datos');
  assert.equal(v.lifecycle(p.activeAt + 10).lifecycle, 'ACTIVE');
  assert.equal(v.phase(p.teardownAt), 'teardown');
  assert.equal(v.lifecycle(p.teardownAt).lifecycle, 'CLEANUP');
  // Retirada de una en una, también sin update (la consulta ya mira el reloj).
  assert.equal(v.barriers(p.end - 1).length, 1, 'retirada: no quita las vallas de una en una');
  same(v, p.end - 1, 'retirada');
  assert.equal(v.phase(p.end), 'done');
  assert.equal(v.barriers(p.end).length, 0, 'reabierta con vallas');
  assert.equal(v.footprint(p.end).size, 0, 'reabierta con huella');
  assert.equal(v.lifecycle(p.end).lifecycle, 'COOLDOWN');

  // A8/A9: el mismo reloj y el mismo mundo dan lo mismo en otra instancia; el plan no cambia.
  const again = new Works(def);
  for (let t = p.start - 5; t <= p.end + 5; t += 3) {
    again.update(t, free);
    assert.equal(again.phase(t), w.phase(t), `A8: ${t} da otra fase en otra instancia`);
  }
  assert.deepEqual(planDay(def, on), p, 'A9: el plan del día cambia');
  // Recargar a mitad de obra con el tramo libre: en la primera actualización vuelven todas las vallas.
  const reload = new Works(def);
  reload.update(p.activeAt + 60, free);
  assert.ok(reload.closed(p.activeAt + 60), 'A9: tras recargar a mitad, la obra no vuelve a cerrar');
  same(reload, p.activeAt + 60, 'recarga');

  // A10: saltar el reloj muy por delante no recorre minutos ni deja nada cerrado.
  const jump = new Works(def);
  jump.update(p.activeAt, free);
  const later = (on + 3) * 1440 + 1439; // al final de otro día, fuera de la franja
  jump.update(later, free);
  assert.equal(jump.footprint(later).size, 0, 'A10: tras el salto sigue cerrada');
  assert.equal(jump.phase(p.end + 1), 'done', 'A10: tras el final no queda reabierta');
  assert.ok(jump.memory() <= 4, `A10: el salto deja ${jump.memory()} entradas`);
}

// ---------------------------------------------------------------- A2: ocupada espera fila a fila y luego cancela
{
  const rows = barrierTiles(def);
  const inRow = (i: number): TilePoint => rows[i];
  const busy = (i: number): WorksWorld => ({ loc, occupied: [inRow(i)], others: [] });
  assert.deepEqual(validateWorks(def, busy(0)), { ok: false, reason: 'occupied' });
  // Nunca hay valla sobre quien está dentro.
  const w = new Works(def);
  for (let t = p.start; t < p.start + def.maxWait; t++) {
    w.update(t, busy(0));
    assert.equal(w.barriers(t).length, 0, `A2: valla con alguien en la fila en ${t}`);
    assert.ok(!w.footprint(t).has(k(inRow(0))), 'A2: huella sobre el ocupante');
    assert.equal(w.phase(t), 'setup', 'A2: esperando ya no está en montaje');
  }
  assert.equal(w.reason(p.start), 'occupied');
  // Sale antes del límite: la valla se pone.
  const late = new Works(def);
  late.update(p.start, busy(0));
  late.update(p.start + 5, free);
  assert.equal(late.barriers(p.start + 5).length, 1, 'A2: al quedar libre no se pone la valla');
  // Alguien en la segunda fila: la primera se pone, la segunda espera.
  const second = new Works(def);
  // Hasta maxWait desde que tocaba la segunda: no se cancela todavía.
  const due1 = p.start + Math.floor(def.setup / n);
  for (let t = p.start; t < due1 + def.maxWait; t++) {
    second.update(t, busy(1));
    assert.ok(!second.footprint(t).has(k(inRow(1))), 'A2: huella sobre el ocupante de la segunda fila');
    assert.equal(second.barriers(t).length, 1, `A2: en ${t} la fila libre no está puesta o la ocupada sí`);
  }
  // Sigue dentro al llegar al límite: cancelada, sin vallas ni huella, aunque luego se vaya.
  w.update(p.start + def.maxWait, busy(0));
  w.update(p.start + def.maxWait + 5, free);
  assert.equal(w.phase(p.start + def.maxWait + 5), 'done', 'A2: no se cancela al agotar maxWait');
  assert.equal(w.footprint(p.start + def.maxWait + 5).size, 0, 'A2: cancelada con huella');
  assert.equal(w.barriers(p.activeAt + 10).length, 0, 'A2: cancelada con vallas');
}

// ---------------------------------------------------------------- carga con el jugador dentro de la huella
// SaveSystem.safePosition puede dejarlo en un tile de la huella (se calcula sin obras): ninguna valla se pone sobre él
// y, como recargar a mitad de obra ya está fuera de plazo, se cancela al momento; nunca queda encerrado.
{
  for (const row of barrierTiles(def)) {
    for (const t of [p.start + 1, p.activeAt + 60]) {
      const w = new Works(def);
      w.update(t, { loc, occupied: [row], others: [] });
      assert.ok(!w.footprint(t).has(k(row)), `carga: valla sobre el jugador en ${k(row)} (${t})`);
      same(w, t, 'carga');
      w.update(t + def.maxWait + 1, { loc, occupied: [row], others: [] });
      assert.ok(!w.footprint(t + def.maxWait + 1).has(k(row)), `carga: valla sobre el jugador en ${k(row)} tras esperar`);
    }
    const mid = new Works(def);
    mid.update(p.activeAt + 60, { loc, occupied: [row], others: [] });
    assert.equal(mid.phase(p.activeAt + 60), 'done', `carga a mitad con el jugador en ${k(row)}: no se cancela`);
    assert.equal(mid.footprint(p.activeAt + 60).size, 0, 'carga a mitad: queda alguna valla');
  }
}

// ---------------------------------------------------------------- guardar y cargar (SaveSystem en memoria, sin localStorage)
{
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (key) => store.get(key) ?? null, write: (key, v) => void store.set(key, v), remove: (key) => void store.delete(key) };
  const save = new SaveSystem(storage);
  const base: GameStateData = { ...newGameState({ ...BASE_DRAFT, name: 'Obras' }), day: on, hour: 11, minute: 0 };
  // Cancelada hoy: vuelve igual y la obra de ese día no se reactiva ni pone vallas, aunque la calle esté libre.
  assert.ok(save.save({ ...base, works: { [def.id]: { day: on, cancelled: true } } }));
  const back = save.load();
  assert.deepEqual(back?.works, { [def.id]: { day: on, cancelled: true } }, 'carga: la cancelación no vuelve');
  const w = new Works(def);
  if (back?.works?.[def.id]?.day === on) w.restoreCancelled(on);
  for (const t of [p.start, p.activeAt + 5, p.teardownAt + 1]) {
    w.update(t, free);
    assert.equal(w.phase(t), 'done', `carga: la cancelada se reactiva en ${t}`);
    assert.equal(w.footprint(t).size, 0, 'carga: la cancelada tiene huella');
  }
  // Partida antigua (sin la clave): carga sin ella y la obra sale del reloj, sin nada hacia atrás.
  assert.ok(save.save(base));
  assert.equal(save.load()?.works, undefined, 'carga: aparece works en una partida sin obras');
  const fresh = new Works(def);
  fresh.update(p.activeAt, free);
  assert.ok(fresh.closed(p.activeAt), 'partida sin campo: la obra de hoy no cierra');
  // Lo dañado se descarta: ni rompe la carga ni cancela nada.
  assert.equal(parseWorks({ x: { day: 'hoy', cancelled: true }, y: { day: 3 }, z: null }), undefined);
  assert.equal(parseWorks([1, 2]), undefined);
  assert.deepEqual(parseWorks({ a: { day: 4, cancelled: true }, b: 7 }), { a: { day: 4, cancelled: true } });
}

// ---------------------------------------------------------------- A14: validación fallida → huella vacía
{
  // Cortar la columna libre (x22) a la altura de la huella: sin desvío corto.
  const ys = [...new Set([...fp].map((t) => Number(t.split(',')[1])))];
  const left = Math.min(...[...fp].map((t) => Number(t.split(',')[0]))) - 1;
  const wall: WorksWorld = { loc, occupied: [], others: [{ id: 'test-wall', tiles: new Set(ys.map((r) => `${left},${r}`)) }] };
  assert.deepEqual(validateWorks(def, wall), { ok: false, reason: 'detour' }, 'A14: sin columna libre la obra sigue valiendo');
  const w = new Works(def);
  w.update(p.start, wall);
  assert.equal(w.footprint(p.start).size, 0, 'A14: sin desvío hay huella');
  assert.equal(w.reason(p.start), 'detour');
  w.update(p.start + def.maxWait, wall);
  assert.equal(w.phase(p.start + def.maxWait), 'done', 'A14: sin desvío no se cancela');
  // Datos malos (la huella encima de un edificio): nunca cierra.
  const shop = loc.buildings!.find((b) => b.id === 'restaurant-door')!;
  const bad: WorksDef = { ...def, footprint: [{ tx: shop.tx + 1, ty: shop.ty + 1, w: 2, h: 2 }] };
  assert.deepEqual(validateWorks(bad, free), { ok: false, reason: 'data' }, 'A14: huella sobre un edificio vale');
  const wb = new Works(bad);
  wb.update(p.start, free);
  assert.equal(wb.footprint(p.start).size, 0, 'A14: datos malos con huella');
}

// ---------------------------------------------------------------- A12: conflicto con otro cierre → la obra cede
{
  const clash: WorksWorld = { loc, occupied: [], others: [{ id: 'test-clash', tiles: new Set([[...fp][0]]) }] };
  assert.deepEqual(validateWorks(def, clash), { ok: false, reason: 'conflict' });
  const w = new Works(def);
  w.update(p.start, clash);
  assert.equal(w.footprint(p.start).size, 0, 'A12: con otro cierre encima hay huella');
  assert.equal(w.reason(p.start), 'conflict');
}

// ---------------------------------------------------------------- A5/A6: rutas a los dos lados con la huella cortada
{
  const road = new Set<string>();
  loc.ground.forEach((row, ty) => [...row].forEach((ch, tx) => ROADWAY.has(ch) && ch !== 'z' && road.add(`${tx},${ty}`)));
  const ys = [...fp].map((t) => Number(t.split(',')[1]));
  const top = Math.min(...ys);
  const bottom = Math.max(...ys);
  const col = (y0: number, y1: number): TilePoint[] => {
    const out: TilePoint[] = [];
    for (let y = y0; y <= y1; y++) for (let x = 22; x <= 24; x++) if (isWalkable(loc, x, y) && !road.has(`${x},${y}`)) out.push({ tx: x, ty: y });
    return out;
  };
  const north = col(top - 5, top - 1);
  const south = col(bottom + 1, bottom + 4);
  const pairs = north.flatMap((a, i) => south.filter((_, j) => (i + j) % 3 === 0).map((b) => [a, b] as const));
  assert.ok(pairs.length >= 10, `A5: sólo ${pairs.length} pares`);
  const cut = new Set([...road, ...fp]);
  for (const [a, b] of pairs) {
    for (const [from, to] of [[a, b], [b, a]]) {
      const path = tilePath(loc, from, to, cut);
      assert.ok(path, `A5: sin ruta de ${k(from)} a ${k(to)} con la obra`);
      for (const s of path) {
        assert.ok(!fp.has(k(s)), `A6: ${k(from)}→${k(to)} pisa la huella en ${k(s)}`);
        assert.ok(!road.has(k(s)), `A6: ${k(from)}→${k(to)} pisa calzada en ${k(s)}`);
      }
    }
  }
  // Control: sin cortar la huella, alguna ruta la cruza (si no, la prueba no mira nada).
  assert.ok(pairs.some(([a, b]) => tilePath(loc, a, b, road)!.some((s) => fp.has(k(s)))), 'A5: control, ninguna ruta libre pasa por la huella');
}

// ---------------------------------------------------------------- A15: el ciclo repetido no acumula
{
  const w = new Works(def);
  let cycles = 0;
  let peak = 0;
  for (let d = on; d < on + 120; d++) {
    const q = w.plan(d);
    if (!q.happens) continue;
    w.update(q.activeAt, free);
    assert.ok(w.closed(q.activeAt + 1), `A15: día ${d} no cierra`);
    assert.equal(w.footprint(q.activeAt + 1).size, fp.size, `A15: día ${d} huella de otro tamaño`);
    w.update(q.end, free);
    assert.equal(w.phase(q.end), 'done');
    assert.equal(w.footprint(q.end).size, 0);
    assert.equal(phaseAt(q, q.end), 'done');
    peak = Math.max(peak, w.memory());
    cycles++;
  }
  assert.ok(cycles >= 10, `A15: sólo ${cycles} ciclos`);
  assert.ok(peak <= 4, `A15: la memoria crece hasta ${peak}`);
}

console.log(`check-works: ok (${def.id}: día ${on}, ${p.start % 1440}–${p.end % 1440} min, huella ${fp.size} tiles, ${n} vallas)`);
