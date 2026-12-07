// NPC-VITALITY-01 · identidad, bloques de rutina y LOD de simulación de los personajes con nombre: `node scripts/check-npc-vitality.ts`.
// Sin Phaser, con el mismo código que el juego. Falla si algo no se cumple. T01–T13 y T15 (T14: check-metro*).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import { CHARACTERS, type CharacterDef, type Routine } from '../src/data/characters.ts';
import { NAMED_PEOPLE } from '../src/data/namedPeople.ts';
import { adoptDef, catchUp, characterDay, dailyRoutine, DAY_STARTS, routineFor, tripsOf, whereabouts, whereaboutsIn, type Whereabouts } from '../src/systems/Characters.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { findPoint } from '../src/systems/Navigation.ts';
import { offCamera } from '../src/systems/Recovery.ts';
import { applyAdvance, emptyNpcLife } from '../src/systems/NpcAging.ts';
import { lifeStageEntryId } from '../src/systems/LifeStage.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { activeBlock, LOD_CONFIG, lodOf, profileOf, updateDue, type LodStamp, type SimLod } from '../src/systems/NpcVitality.ts';

const DAY = 24 * 60;
const at = (hm: string): number => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3));
const byId = (npc: string): CharacterDef => CHARACTERS.find((c) => c.npc === npc)!;
const routine = (def: CharacterDef, id: string): Routine => def.routines.find((r) => r.id === id)!;
const A = byId('noa'); // adulta que trabaja
const B = byId('ines'); // jubilada
const C = byId('sara'); // estudiante
assert.ok(A && B && C, 'faltan los perfiles A/B/C');

// ---------------------------------------------------------------- T01 · identidad única y estable
{
  const ids = CHARACTERS.map((c) => c.npc);
  assert.equal(new Set(ids).size, ids.length, 'T01: ids repetidos en CHARACTERS');
  for (const id of ids) {
    const p = profileOf(id)!;
    assert.ok(p, `T01: ${id} sin perfil`);
    assert.equal(p.id, id);
    assert.deepEqual(profileOf(id), p, `T01: el perfil de ${id} no es estable`);
    for (const k of ['name', 'age', 'stage', 'home', 'look'] as const) assert.ok(p[k] !== undefined && p[k] !== '', `T01: ${id} sin ${k}`);
    assert.ok(p.routines.length > 0);
  }
  for (const [p, work] of [[A, true], [B, true], [C, true]] as const) {
    const prof = profileOf(p.npc)!;
    assert.equal(!!prof.workplace, work, `T01: ${p.npc} sin trabajo/estudio`);
    assert.ok(findPoint(prof.workplace!), `T01: ${p.npc} trabajo desconocido`);
    assert.ok(prof.occupation && prof.personality, `T01: ${p.npc} sin ocupación o personalidad`);
  }
  assert.equal(profileOf('ines')!.age, NAMED_PEOPLE.ines.age);
  assert.ok(profileOf('ines')!.age >= 65 && profileOf('noa')!.age < 65 && profileOf('sara')!.age < 30, 'T01: edades de A/B/C');
}

// ---------------------------------------------------------------- T02 · NPC sin perfil
assert.equal(profileOf('dani'), undefined, 'T02: un NPC fijo no tiene perfil');
assert.equal(profileOf('nadie'), undefined, 'T02: id desconocido');
assert.equal(profileOf('nilo'), undefined, 'T02: el personal no tiene perfil');

// ---------------------------------------------------------------- T03 · actividad según la hora (A, B, C)
{
  const expect = (def: CharacterDef, r: string, hm: string, point: string, moving?: boolean): void => {
    const w = whereaboutsIn(def, routine(def, r), at(hm));
    assert.equal(w.stop.point, point, `T03: ${def.npc}/${r} ${hm} en ${w.stop.point}, no en ${point}`);
    if (moving !== undefined) assert.equal(w.moving, moving, `T03: ${def.npc}/${r} ${hm} moving=${w.moving}`);
  };
  // A: casa → camino → trabajo (metro) → plaza → casa.
  expect(A, 'cole', '07:00', A.home, false);
  expect(A, 'cole', '12:00', 'METRO_ENTRANCE', false);
  expect(A, 'cole', '17:05', 'PLAZA_BENCH_06', false);
  expect(A, 'cole', '07:59', 'METRO_ENTRANCE', true);
  expect(A, 'cole', '22:00', A.home, false);
  // B: casa → plaza → parque → descanso.
  expect(B, 'ines-parque', '07:00', B.home, false);
  expect(B, 'ines-parque', '10:20', 'PLAZA_BENCH_07', false);
  expect(B, 'ines-parque', '12:30', 'PARK_BENCH_02', false);
  expect(B, 'ines-parque', '16:00', B.home, false);
  // C: casa → facultad (metro) → comida → casa.
  expect(C, 'facultad', '07:00', C.home, false);
  expect(C, 'facultad', '11:00', 'METRO_ENTRANCE', false);
  expect(C, 'facultad', '14:50', 'RESTAURANT_TABLE_04', false);
  // Al avanzar el reloj, el bloque activo es siempre el de la parada a la que va o en la que está.
  for (const def of [A, B, C]) for (const r of def.routines) {
    for (let m = DAY_STARTS; m < DAY_STARTS + DAY; m += 1) {
      const b = activeBlock(r, m);
      assert.equal(r.stops[b.index].point, whereaboutsIn(def, r, m).stop.point, `T03: ${def.npc}/${r.id} ${m}: bloque y paradero no cuadran ${JSON.stringify(b)} ${JSON.stringify(tripsOf(r).map((t) => [t.stop.point, t.arrive, t.travel]))}`);
    }
  }
}

// ---------------------------------------------------------------- T04 · días y semanas (8 semanas)
{
  const WEEKS = 8;
  for (const def of [A, B, C]) {
    const weekday = new Set<string>();
    const weekend = new Set<string>();
    for (let day = 1; day <= WEEKS * 7; day++) {
      (weekIndex(day) >= 5 ? weekend : weekday).add(routineFor(def, day).id);
      // A las 06:00 de cada día, en casa: sin salto entre días.
      const dawn = whereabouts(def, (day - 1) * DAY + DAY_STARTS);
      assert.equal(dawn.stop.point, def.home, `T04: ${def.npc} día ${day} a las 06:00 fuera de casa`);
      assert.ok(!dawn.moving);
    }
    assert.notDeepEqual([...weekday].sort(), [...weekend].sort(), `T04: ${def.npc} igual entre semana y en finde`);
  }
  assert.ok(![...Array(56).keys()].some((i) => weekIndex(i + 1) >= 5 && routineFor(A, i + 1).id === 'cole'), 'T04: Noa va al cole en finde');
}

// ---------------------------------------------------------------- T05 · después de medianoche
{
  const jeff = byId('jeff');
  const r = routine(jeff, 'jeff-semana');
  const late = r.stops.findIndex((s) => s.at === '00:30');
  assert.ok(late >= 0);
  const m = DAY + at('00:40');
  assert.equal(activeBlock(r, m).index, late, 'T05: la parada de las 00:30 no es la activa a las 00:40');
  assert.equal(whereaboutsIn(jeff, r, m).stop.point, r.stops[late].point);
  assert.equal(characterDay(3 * DAY + at('01:00')), 3, 'T05: la 01:00 es del día anterior');
  assert.equal(characterDay(3 * DAY + DAY_STARTS), 4);
  assert.equal(whereaboutsIn(jeff, r, DAY + DAY_STARTS).stop.point, jeff.home, 'T05: a las 06:00 en casa');
  // Los bloques dan la vuelta al día sin huecos: cada minuto tiene uno y los límites encadenan.
  for (const def of [A, B, C, jeff]) for (const x of def.routines) {
    const n = x.stops.length;
    let b = activeBlock(x, 0);
    for (let i = 0; i < n; i++) {
      const next = activeBlock(x, b.to + 0.01);
      if (n > 1) assert.equal(next.index, (b.index + 1) % n, `T05: ${def.npc}/${x.id} bloques que no encadenan`);
      b = next;
    }
  }
}

// ---------------------------------------------------------------- T06 · rutinas inválidas (fallan al cargar)
{
  const base = routine(A, 'cole');
  const bad = (why: string, def: CharacterDef): void => assert.throws(() => adoptDef(def), Error, `T06: ${why} no falla`);
  const clone = (routines: Routine[], extra: Partial<CharacterDef> = {}): CharacterDef => ({ ...A, npc: 'prueba', routines: [...routines, ...A.routines.filter((r) => r !== base)], ...extra });
  bad('punto desconocido', clone([{ ...base, stops: [...base.stops.slice(0, 1), { ...base.stops[1], point: 'NO_EXISTE' }, ...base.stops.slice(2)] }]));
  bad('solape / sin tiempo', clone([{ ...base, stops: [{ ...base.stops[1], at: '17:00' }, { ...base.stops[0], at: '17:02' }, ...base.stops.slice(3)] }]));
  bad('fuera de casa a las 06:00', clone([{ ...base, stops: base.stops.slice(0, 2) }]));
  bad('sin rutina un día', { ...A, npc: 'prueba', routines: [routine(A, 'cole')] });
  bad('trabajo desconocido', { ...A, npc: 'prueba', workplace: 'NO_EXISTE' });
  adoptDef({ ...A, npc: 'prueba' });
}

// ---------------------------------------------------------------- T07 · saltos de reloj (dormir)
{
  for (const def of [A, B, C]) {
    for (const start of [2 * DAY + at('23:00'), 4 * DAY + at('09:10')]) {
      for (const jump of [8 * 60, 30 * 60]) {
        // LOD 2 con su caché: tras el salto toca recalcular y sale lo mismo que avanzando minuto a minuto.
        let last: LodStamp = { ms: 0, min: start };
        let cached = whereabouts(def, start);
        let stepped = cached;
        for (let m = start + 1; m <= start + jump; m++) stepped = whereabouts(def, m);
        const now = { ms: 16, min: start + jump };
        assert.ok(updateDue(2, last, now), `T07: ${def.npc} +${jump} sin recalcular`);
        cached = whereabouts(def, now.min);
        last = now;
        assert.deepEqual(cached, stepped, `T07: ${def.npc} +${jump} distinto de minuto a minuto`);
      }
    }
  }
}

// ---------------------------------------------------------------- T08 · sitios inválidos o cerrados
{
  const ada = byId('ada');
  const academia = routine(ada, 'academia');
  const trap: Routine = { ...academia, id: 'prueba-cerrado', stops: [...academia.stops.slice(0, 3), { at: '21:50', point: 'PLAZA_BENCH_02', alt: ['CAFE_TABLE_05'], lines: ['x'], going: ['x'] }, { at: '23:30', point: ada.home, lines: [], going: ['x'] }] };
  adoptDef({ ...ada, npc: 'prueba-ada', routines: [trap, ...ada.routines] });
  const wet = dailyRoutine(ada, trap, 3, true);
  assert.ok(!wet.stops.some((s) => s.point === 'CAFE_TABLE_05'), 'T08: la manda a un sitio que cierra');
  assert.ok(wet.stops.some((s) => s.point === 'PLAZA_BENCH_02'), 'T08: no vuelve a lo de siempre');
  // Un punto que no existe no llega al juego: falla al cargar (T06).
}

// ---------------------------------------------------------------- T09 · histéresis y un sprite por personaje
{
  const player = { tx: 50, ty: 50 };
  const edge = 50 + 12 + LOD_CONFIG.enter0;
  const w = (tx: number): Whereabouts => ({ ...whereaboutsIn(A, routine(A, 'cole'), at('17:20')), location: 'vallesco', tx, ty: 50, inside: false });
  for (const centre of [edge, edge + LOD_CONFIG.hysteresis]) {
    let level: SimLod = 1;
    let changes = 0;
    for (let i = 0; i < 200; i++) {
      const next = lodOf(level, w(centre + (i % 2 ? 0.6 : -0.6)), 'vallesco', player, false);
      if (next !== level) changes++;
      level = next;
    }
    assert.ok(changes <= 2, `T09: ${changes} cambios de nivel oscilando en ${centre}`);
  }
  assert.equal(lodOf(0, w(edge + 1), 'vallesco', player, false), 0, 'T09: dentro de la banda se queda en 0');
  assert.equal(lodOf(1, w(edge + 1), 'vallesco', player, false), 1, 'T09: dentro de la banda se queda en 1');
  assert.equal(lodOf(0, w(edge + LOD_CONFIG.hysteresis + 1), 'vallesco', player, false), 1);
  assert.equal(lodOf(1, w(50), 'ribera', player, false), 2, 'T09: en otro sitio, LOD 2');
  // Un sprite por personaje: un id por CharacterDef y WorldScene no pinta como NPC fijo a quien tiene rutina (Inés en Ribera).
  const scene = readFileSync(new URL('../src/scenes/WorldScene.ts', import.meta.url), 'utf8');
  assert.ok(/for \(const placement of def\.npcs\) \{\s*\n\s*\/\/[^\n]*\n\s*if \(CHARACTERS\.some\(\(c\) => c\.npc === placement\.id\)\) continue;/.test(scene), 'T09: un NPC fijo con rutina se pintaría dos veces');
}

// ---------------------------------------------------------------- T10 + T13 · la simulación del bucle de WorldScene
/**
 * El bucle de WorldScene.placeCharacters con LOD: `whereabouts` sólo cuando toca. Devuelve llamadas por nivel y comprueba
 * que nadie aparece a la vista (primer LOD 0 fuera de cámara) y que lo atrasado nunca está a más de 1,5 tiles.
 */
function simulate(defs: readonly CharacterDef[], here: string, player: { tx: number; ty: number }, start: number, frames: number, frameMs: number, lod: boolean): { calls: number; byLevel: number[]; skippedLod2: number; ms: number[] } {
  const ents = defs.map((def) => ({ def, now: null as Whereabouts | null, lod: 0 as SimLod, at: null as LodStamp | null }));
  const byLevel = [0, 0, 0];
  let calls = 0;
  let skippedLod2 = 0;
  const ms: number[] = [];
  for (let f = 0; f < frames; f++) {
    const stamp = { ms: f * frameMs, min: start + (f * frameMs * 2) / 1000 };
    const t0 = performance.now();
    for (const e of ents) {
      const level = lod ? lodOf(e.lod, e.now, here, player, false) : 0;
      if (level !== 0 && !updateDue(level, e.at, stamp)) {
        e.lod = level;
        if (level === 2) skippedLod2++;
        continue;
      }
      const w = whereabouts(e.def, stamp.min);
      calls++;
      byLevel[level]++;
      const next = lod ? lodOf(level, w, here, player, false) : 0;
      if (lod && e.now && e.now.location === here && !e.now.inside && w.location === here && !w.inside) {
        // T10: lo atrasado está a menos de 1,5 tiles de lo de ahora; y pasar a LOD 0 siendo visible, siempre fuera de cámara.
        assert.ok(Math.hypot(w.tx - e.now.tx, w.ty - e.now.ty) < 1.5, `T10: ${e.def.npc} salta ${Math.hypot(w.tx - e.now.tx, w.ty - e.now.ty).toFixed(2)} tiles`);
        if (next === 0 && e.lod !== 0) assert.ok(offCamera(w, player), `T10: ${e.def.npc} pasa a LOD 0 a la vista`);
      }
      e.now = w;
      e.lod = next;
      e.at = stamp;
    }
    ms.push(performance.now() - t0);
  }
  return { calls, byLevel, skippedLod2, ms };
}
{
  // T10: A/B/C, dos días enteros a 8 fps (0,25 min de juego por fotograma), con el jugador quieto en cada parada de la calle.
  for (const def of [A, B, C]) {
    const spots = new Set(def.routines.flatMap((r) => r.stops.map((s) => s.point)).filter((p) => findPoint(p)!.kind !== 'entrance'));
    for (const p of [...spots].slice(0, 4)) {
      const pt = findPoint(p)!;
      simulate([def], pt.location, { tx: pt.tx, ty: pt.ty }, DAY + DAY_STARTS, 2 * DAY * 4, 125, true);
    }
  }
}
{
  // T10 · salir por una puerta a la vista: el jugador delante del portal de casa de A y de C y de la boca de metro, a 60 fps
  // durante dos días. El primer fotograma visible tras estar dentro está a lo sumo a ~2 fotogramas de paso de la puerta.
  const frameMs = 1000 / 60;
  let exits = 0;
  for (const def of [A, C]) for (const door of [def.home, 'METRO_ENTRANCE']) {
    const d = findPoint(door)!;
    const player = { tx: d.tx, ty: d.ty + 2 };
    const e = { now: null as Whereabouts | null, lod: 0 as SimLod, at: null as LodStamp | null };
    const start = DAY + DAY_STARTS;
    for (let f = 0; f < 2 * DAY * 30; f++) {
      const stamp = { ms: f * frameMs, min: start + (f * frameMs * 2) / 1000 };
      const level = lodOf(e.lod, e.now, d.location, player, false);
      if (level !== 0 && e.now && !updateDue(level, e.at, stamp)) {
        e.lod = level;
        continue;
      }
      const w = whereabouts(def, stamp.min);
      const was = e.now;
      if (was && was.inside && was.stop.point === door && w.location === d.location && !w.inside && !offCamera(d, player)) {
        exits++;
        const out = Math.hypot(w.tx - d.tx, w.ty - d.ty);
        assert.ok(out <= def.speed * ((2 * frameMs) / 1000) + 0.01, `T10: ${def.npc} sale por ${door} y aparece a ${out.toFixed(2)} tiles de la puerta`);
      }
      e.now = w;
      e.lod = lodOf(level, w, d.location, player, false);
      e.at = stamp;
    }
  }
  assert.ok(exits > 0, 'T10: nadie sale por una puerta a la vista');
}
{
  // T13: N clones sintéticos (los mismos A/B/C con otro id), 600 fotogramas a 60 fps desde la plaza a las 17:00.
  // Dos sitios para el jugador: la plaza de Vallesco (donde viven: LOD 0/1) y Ribera (otro barrio: todos en LOD 2).
  const spots = [findPoint('PLAZA_BENCH_06')!, findPoint('RB_BENCH_03')!];
  const p95 = (xs: number[]): number => [...xs].sort((a, b) => a - b)[Math.floor(xs.length * 0.95)];
  const mean = (xs: number[]): number => xs.reduce((s, x) => s + x, 0) / xs.length;
  console.log('T13  sitio      N   modo     llamadas/tick  media ms  p95 ms  recálculos LOD0/1/2');
  for (const spot of spots) for (const n of [20, 50, 100]) {
    const defs = Array.from({ length: n }, (_, i) => ({ ...[A, B, C][i % 3], npc: `${[A, B, C][i % 3].npc}#${i}` }));
    for (const lod of [false, true]) {
      const r = simulate(defs, spot.location, spot, 3 * DAY + at('17:00'), 600, 1000 / 60, lod);
      console.log(`     ${spot.location.padEnd(10)} ${String(n).padEnd(4)}${(lod ? 'LOD' : 'sin LOD').padEnd(9)}${(r.calls / 600).toFixed(2).padStart(13)}  ${mean(r.ms).toFixed(3).padStart(8)}  ${p95(r.ms).toFixed(3).padStart(6)}  ${r.byLevel.join('/')}`);
      if (!lod) assert.equal(r.calls, n * 600);
      else if (spot.location !== 'ribera') assert.ok(r.calls < n * 600, `T13: N=${n} el LOD no ahorra nada`);
      else {
        // Invariante estructural (no de ms): LOD 2 no recalcula en los fotogramas que no le tocan, y recalcula mucho menos.
        assert.ok(r.skippedLod2 > 0, `T13: N=${n} nadie en LOD 2 se salta un fotograma`);
        assert.ok(r.byLevel[2] * 4 < r.byLevel[2] + r.skippedLod2, `T13: N=${n} LOD 2 recalcula casi cada fotograma`);
        assert.ok(r.calls < n * 600, `T13: N=${n} el LOD no ahorra nada`);
      }
    }
  }
  // LOD 2: con el mismo minuto, nunca toca; LOD 0, siempre.
  assert.equal(updateDue(2, { ms: 0, min: 1000 }, { ms: 5000, min: 1000.1 }), false, 'T13: LOD 2 recalcula sin que toque');
  assert.equal(updateDue(1, { ms: 0, min: 1000 }, { ms: 100, min: 1000.1 }), false);
  assert.equal(updateDue(1, { ms: 0, min: 1000 }, { ms: LOD_CONFIG.lod1Ms, min: 1000.1 }), true);
  assert.equal(updateDue(0, { ms: 0, min: 1000 }, { ms: 0, min: 1000 }), true);
}

// ---------------------------------------------------------------- T11 + T12 · guardado y partidas antiguas
{
  const memory = (): SaveSystem => {
    const store = new Map<string, string>();
    const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
    return new SaveSystem(storage);
  };
  const life = applyAdvance(emptyNpcLife(), lifeStageEntryId(30));
  const save = memory();
  assert.ok(save.save({ ...createInitialState(), npcLife: life }));
  const loaded = save.load()!;
  assert.deepEqual(loaded.npcLife, life, 'T11: npcLife no sobrevive');
  for (const c of CHARACTERS) assert.deepEqual(profileOf(c.npc, loaded.npcLife), profileOf(c.npc, life), `T11: ${c.npc} cambia al recargar`);
  assert.equal(profileOf('sara', loaded.npcLife)!.age, NAMED_PEOPLE.sara.age + 1);
  // T12: una partida sin npcLife (anterior a BIO-03b) carga; cargar y guardar dos veces da lo mismo.
  const old = createInitialState();
  delete old.npcLife;
  const s2 = memory();
  assert.ok(s2.save(old));
  const once = s2.load()!;
  assert.ok(s2.save(once));
  const twice = s2.load()!;
  assert.deepEqual(twice, once, 'T12: recargar no es idempotente');
  for (const c of CHARACTERS) assert.equal(profileOf(c.npc, twice.npcLife)!.age, NAMED_PEOPLE[c.npc]?.age ?? 30, `T12: ${c.npc} cambia de edad`);
  // El formato no cambia: nada de NPC-VITALITY en lo guardado.
  assert.ok(!JSON.stringify(once).includes('lod'), 'T12: el LOD se guarda');
}

// ---------------------------------------------------------------- T15 · charlas
{
  const elsewhere: Whereabouts = { ...whereaboutsIn(A, routine(A, 'cole'), at('17:20')), location: 'ribera' };
  assert.equal(lodOf(2, elsewhere, 'vallesco', { tx: 0, ty: 0 }, true), 0, 'T15: hablando no baja de LOD 0');
  assert.equal(lodOf(2, elsewhere, 'vallesco', { tx: 0, ty: 0 }, false, true), 0, 'T15: parado por una charla no baja de LOD 0');
  // Tras la charla se pone al día sin saltos a la vista (como check-characters, para A/B/C).
  for (const def of [A, B, C]) {
    for (let now = DAY + at('10:00'); now < DAY + at('20:00'); now += 7) {
      const lag = 20;
      const was = whereabouts(def, now - lag);
      const left = catchUp(def, now, lag, 1 / 30, was.location);
      assert.ok(left >= 0 && left <= lag);
      if (left === lag || was.inside) continue;
      const is = whereabouts(def, now - left);
      assert.ok(is.location === was.location && is.tx === was.tx && is.ty === was.ty, `T15: ${def.npc} salta al ponerse al día`);
    }
  }
}

console.log(`OK: perfiles A=${A.npc} B=${B.npc} C=${C.npc}, bloques, días y semanas, medianoche, rutinas inválidas, saltos de reloj, sitios cerrados, histéresis, sin saltos al materializar, guardado y LOD (${JSON.stringify(LOD_CONFIG)}).`);
