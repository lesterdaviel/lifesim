// BIO-03a · Los personajes con nombre envejecen con el jugador (systems/NpcAging): un año por avance confirmado, una sola
// vez; sólo AGING_NPCS; guardado tolerante; aspecto con withAge (sólo canas, arrugas y postura). GameState, TextureFactory
// y BootScene necesitan Phaser y no se cargan en node: sus enganches se miran en el código (como check-lifestage).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NAMED_PEOPLE } from '../src/data/namedPeople.ts';
import { ageLook, withAge } from '../src/systems/Appearance.ts';
import { advance, lifeStageEntryId, startLifeStage, type LifeStageState } from '../src/systems/LifeStage.ts';
import {
  ADULT_DEFAULT_AGE, ageOf, AGING_NPCS, APPLIED_KEEP, applyAdvance, baseAge, baseId, parseNpcLife, type NpcLifeState,
  advanceNpcs, effectiveDef, forcedFor, movableHomes, retiredRoutine, type NpcLifeEntry,
} from '../src/systems/NpcAging.ts';
import { CHARACTERS } from '../src/data/characters.ts';
import { homesFor } from '../src/data/npcHomes.ts';
import { HOMES } from '../src/data/housing.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import { findPoint } from '../src/systems/Navigation.ts';
import { adoptDef, rainyDay, routineFor, whereabouts } from '../src/systems/Characters.ts';
import { createPhone, statusOf } from '../src/systems/Phone.ts';
import { nowAt, opportunityInput, whereNow } from '../src/systems/Opportunities.ts';
import { addEntries, emptyDiary, parseDiary } from '../src/systems/Diary.ts';
import type { NamedStory } from '../src/systems/Story.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import type { HumanColors } from '../src/world/HumanArt.ts';

const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const body = (file: string, sig: string): string => {
  const s = src(file);
  const i = s.indexOf(sig);
  assert.ok(i >= 0, `${file}: falta ${sig}`);
  return s.slice(i, s.indexOf('\n  }\n', i));
};
function memory(): SaveSystem {
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  return new SaveSystem(storage);
}
/** Lo mismo que GameState.advanceLifeStage en lo que toca a los NPC: sólo si el avance del jugador vale. */
function confirm(stage: LifeStageState, npc: NpcLifeState | undefined, fromAge: number, day: number): [LifeStageState, NpcLifeState | undefined] {
  const next = advance(stage, fromAge, day);
  if (!next) return [stage, npc];
  return [next, applyAdvance(npc, lifeStageEntryId(next.age))];
}

// Quién envejece: los cuatro, con edad en NAMED_PEOPLE; fuera kevin (Roommate) y las embarazadas (rutinas `stage`).
assert.deepEqual([...AGING_NPCS], ['sara', 'ada', 'jeff', 'angel']);
for (const id of ['kevin', 'noa', 'amaia', 'yasmin']) assert.ok(!AGING_NPCS.includes(id), `${id} no debe envejecer`);
for (const id of AGING_NPCS) assert.equal(baseAge(id), NAMED_PEOPLE[id]!.age, `${id}: edad base`);
assert.equal(baseAge('nadie-con-nombre'), ADULT_DEFAULT_AGE);
assert.equal(ageOf(undefined, 'sara'), NAMED_PEOPLE.sara!.age);

// A1 · tres confirmaciones: base+3; repetir el mismo id o un fromAge viejo no suma.
{
  let stage = startLifeStage(1);
  let npc: NpcLifeState | undefined;
  for (let i = 0; i < 3; i++) [stage, npc] = confirm(stage, npc, stage.age, 8 + i * 7);
  assert.equal(stage.age, 21);
  for (const id of AGING_NPCS) assert.equal(ageOf(npc, id), baseAge(id) + 3, `${id}: base+3`);
  const again = applyAdvance(npc, lifeStageEntryId(21));
  assert.equal(again, npc, 'reaplicar el mismo id cambia el estado');
  const [stage2, npc2] = confirm(stage, npc, 20, 40);
  assert.equal(stage2, stage, 'fromAge viejo avanzó al jugador');
  assert.equal(npc2, npc, 'fromAge viejo envejeció a los NPC');
  // Control positivo: un id nuevo sí suma.
  assert.equal(ageOf(applyAdvance(npc, lifeStageEntryId(22)), 'sara'), baseAge('sara') + 4);
  // Recargar no suma: roundtrip y mismo id otra vez.
  const save = memory();
  assert.ok(save.save({ ...createInitialState(), lifeStage: stage, npcLife: npc }));
  const loaded = save.load()!;
  assert.deepEqual(loaded.npcLife, npc, 'roundtrip npcLife');
  assert.deepEqual(applyAdvance(loaded.npcLife, lifeStageEntryId(21)), npc, 'tras recargar, el mismo avance sumó');
}

// A1 · en GameState sólo advanceLifeStage envejece, tras validar el avance y el Diario y antes del aviso y del cierre.
{
  const gs = src('state/GameState.ts');
  const adv = body('state/GameState.ts', 'advanceLifeStage(fromAge: number');
  // BIO-03b: el envejecimiento va ahora dentro de advanceNpcs (applyAdvance + transiciones); el punto único de escritura
  // y el orden (tras validar y el Diario del jugador, antes de 'lifeStage' y del cierre) se mantienen.
  assert.ok(adv.includes('advanceNpcs(this._npcLife, lifeStageEntryId(next.age)'), 'advanceLifeStage no llama a advanceNpcs');
  const hook = adv.indexOf('this._npcLife = life.state');
  assert.ok(hook > 0, 'advanceLifeStage no envejece a los NPC');
  assert.ok(adv.indexOf('if (!next) return false') < hook, 'envejece antes de validar el avance');
  assert.ok(adv.indexOf('lifeStageEntry(next.age') < hook, 'envejece antes del Diario');
  assert.ok(hook < adv.indexOf("this.emit('lifeStage')"), 'el aviso sale antes de envejecer (BootScene leería la edad vieja)');
  assert.ok(hook < adv.indexOf('endsAtAge('), 'envejece después del cierre');
  assert.equal(gs.split('this._npcLife = ').length - 1, 2, 'npcLife se asigna fuera del constructor y del avance');
  assert.ok(!body('state/GameState.ts', 'setLifeMode(mode: LifeMode)').includes('npcLife'), 'setLifeMode toca npcLife');
  assert.ok(/\.\.\.\(this\._npcLife === undefined \? \{\} : \{ npcLife: structuredClone\(this\._npcLife\) \}\)/.test(gs), 'snapshot sin npcLife');
}

// A2 · sólo AGING_NPCS; nadie de la gente anónima; acotado.
{
  let npc: NpcLifeState | undefined;
  for (let age = 19; age <= 40; age++) npc = applyAdvance(npc, lifeStageEntryId(age));
  assert.deepEqual(Object.keys(npc!.npcs).sort(), [...AGING_NPCS].sort());
  for (const id of AGING_NPCS) {
    assert.ok(npc!.npcs[id]!.applied.length <= APPLIED_KEEP, `${id}: applied sin acotar`);
    assert.equal(npc!.npcs[id]!.age, baseAge(id) + 22);
  }
  assert.ok(!src('systems/Population.ts').includes('NpcAging'), 'Population depende de NpcAging');
}

// A3 · guardado tolerante: sin clave, base; dañado, sin lanzar; ids ajenos fuera; identidad intacta.
{
  const save = memory();
  const base = createInitialState();
  delete base.npcLife;
  assert.ok(save.save(base));
  const plain = save.load()!;
  assert.equal(plain.npcLife, undefined, 'sin la clave aparece npcLife');
  for (const id of AGING_NPCS) assert.equal(ageOf(plain.npcLife, id), baseAge(id));
  for (const bad of ['x', 3, [], null, { npcs: 5 }, { npcs: [] }, { npcs: { sara: 'a', ada: { age: 'b' }, jeff: { age: -1 } } }]) {
    const p = parseNpcLife(bad);
    assert.deepEqual(p.npcs, {}, `dañado ${JSON.stringify(bad)}`);
    for (const id of AGING_NPCS) assert.equal(ageOf(p, id), baseAge(id));
  }
  const mixed = parseNpcLife({ v: 1, npcs: { ada: { age: 22, applied: [1, 'etapa:19', 'etapa:20', 'etapa:21', 'etapa:22', 'etapa:23', 'etapa:24', 'etapa:25'] }, juan: { age: 40, applied: [] }, kevin: { age: 32, applied: [] } } });
  assert.deepEqual(Object.keys(mixed.npcs), ['ada'], 'ids fuera de AGING_NPCS se cuelan');
  assert.equal(mixed.npcs.ada!.age, 22);
  assert.equal(mixed.npcs.ada!.applied.length, APPLIED_KEEP);
  const id0 = { ...base.identity };
  const save2 = memory();
  assert.ok(save2.save({ ...base, npcLife: { npcs: { juan: { age: 9 } }, basura: true } as never }));
  const back = save2.load()!;
  assert.deepEqual(back.npcLife, { v: 1, npcs: {} });
  assert.deepEqual(back.identity, id0, 'identidad tocada');
}

// A4 · aspecto: withAge sólo cambia canas, arrugas y postura; repintar sólo cuando cambia ageLook.
{
  const look: HumanColors = { cloth: '#e07a2f', clothDark: '#b85f20', hair: '#2a1d17', skin: '#c58c63', trousers: '#2c3446', shoes: '#1e1e22', eyes: '#3a2a20', build: 'average' };
  for (const age of [45, 65, 80]) {
    const old = withAge(look, age);
    for (const k of Object.keys({ ...look, ...old }) as (keyof HumanColors)[]) {
      if (k === 'hair' || k === 'wrinkles' || k === 'posture') continue;
      assert.deepEqual(old[k], look[k], `${age}: cambia ${k}`);
    }
    assert.notEqual(old.hair, look.hair, `${age}: sin canas`);
  }
  assert.equal(withAge(look, 65).wrinkles, 2);
  assert.equal(withAge(look, 80).posture, 'stooped');
  assert.equal(withAge(look, 79).posture, look.posture);
  // Repintados de sara de 24 a 90: tantos como cambios de ageLook, menos que años.
  let prev = 0;
  let paints = 0;
  for (let age = 24; age <= 90; age++) {
    if (JSON.stringify(ageLook(age)) !== JSON.stringify(ageLook(prev))) paints++;
    prev = age;
  }
  assert.ok(paints > 0 && paints < 90 - 24, `repintados: ${paints}`);
  const tf = src('world/TextureFactory.ts');
  const set = body('world/TextureFactory.ts', 'export function setNpcAge(');
  assert.ok(set.includes('ageLook(age)') && set.includes('if (same) return;') && set.includes('repaintPerson(scene, id, changes)'), 'setNpcAge repinta sin mirar ageLook');
  // Variantes de clima (`${id}~capa`): heredan la edad del personaje y se repintan con él.
  assert.equal(baseId('sara~light'), 'sara');
  assert.equal(baseId('sara'), 'sara');
  assert.equal(baseId('sara~p1'), 'sara');
  assert.ok(set.includes('vid.startsWith(`${id}~`)') && set.includes('fineCache.repaint(vid)') && set.includes('repaintRow(atlas, vid, aged(vid, colorsOf(look)))'), 'setNpcAge no repinta las variantes');
  assert.ok(tf.includes('npcAges.get(baseId(id))'), 'aged no mira el personaje base');
  assert.ok(tf.includes('drawHuman(ctx, facing, pose, aged(id, colorsOf(look)))'), 'kickTexture sin edad');
  assert.ok(tf.includes('repaintRow(atlas, id, aged(id, withAppearance(colorsOf(look), changes)))'), 'fila del atlas sin edad');
  assert.ok(tf.includes('aged(id, changes ? withAppearance(colorsOf(look), changes) : colorsOf(look))'), 'acabado fino sin edad');
  const boot = src('scenes/BootScene.ts');
  assert.ok(boot.includes('for (const id of AGING_NPCS) setNpcAge(this, id, ageOf(state.npcLife, id), state.appearanceOf(id))'), 'BootScene no pinta la edad guardada');
  assert.ok(boot.indexOf('ageNpcs();') < boot.indexOf("this.scene.start('World'"), 'la edad se pinta tarde');
  assert.ok(boot.includes("state.on('lifeStage', ageNpcs)"), 'BootScene no repinta al avanzar');
}

// ================================================================ BIO-03b
{
  const ctx = { day: 50, now: 50 * 1440 + 600, stories: {}, phone: createPhone() };
  const at = (ages: Record<string, number>, extra: Record<string, Partial<NpcLifeEntry>> = {}): NpcLifeState => ({
    v: 1, npcs: Object.fromEntries(AGING_NPCS.map((id) => [id, { age: ages[id] ?? baseAge(id), applied: [], ...extra[id] }])),
  });
  const kinds = (r: ReturnType<typeof advanceNpcs>): Record<string, string> => Object.fromEntries(r.entries.map((e) => [e.npcs[0], String(e.data?.kind)]));

  // B1 · determinismo y atomicidad: mismo resultado en N llamadas, una transición por NPC, reaplicar = mismo estado.
  let seen = 0;
  for (let n = 19; n <= 60; n++) {
    const id = lifeStageEntryId(n);
    const s0 = at({});
    const a = advanceNpcs(s0, id, ctx);
    for (let k = 0; k < 3; k++) assert.deepEqual(advanceNpcs(s0, id, ctx), a, `B1 ${id}: no determinista`);
    assert.equal(advanceNpcs(a.state, id, ctx).state, a.state, `B1 ${id}: reaplicar cambia el estado`);
    assert.equal(advanceNpcs(a.state, id, ctx).entries.length, 0, `B1 ${id}: reaplicar apunta`);
    const per = a.entries.map((e) => e.npcs[0]);
    assert.equal(new Set(per).size, per.length, `B1 ${id}: más de una transición por NPC`);
    seen += a.entries.length;
    const save = memory();
    assert.ok(save.save({ ...createInitialState(), npcLife: a.state }));
    assert.deepEqual(save.load()!.npcLife, a.state, `B1 ${id}: roundtrip`);
  }
  assert.ok(seen > 0, 'B1: ningún avance trae cambios');
  // Sin opción válida (Ángel no tiene vivienda ni sale de su rutina con un turno igual): sin error.
  assert.doesNotThrow(() => advanceNpcs(undefined, 'etapa:19', ctx));

  // B2 · turno = rutina suya válida; jubilación desde 65 (64 no).
  for (let n = 19; n <= 80; n++) {
    const r = advanceNpcs(at({}), lifeStageEntryId(n), ctx);
    for (const id of AGING_NPCS) {
      const t = r.state.npcs[id]!.turno;
      if (!t) continue;
      const routine = CHARACTERS.find((c) => c.npc === id)!.routines.find((x) => x.id === t);
      assert.ok(routine && !routine.story && !routine.stage && !routine.outing && !routine.rain && !routine.retired, `B2 ${id}: turno ${t} no válido`);
    }
  }
  for (const id of AGING_NPCS) {
    const r64 = advanceNpcs(at({ [id]: 63 }), 'etapa:40', ctx);
    assert.notEqual(kinds(r64)[id], 'jubilacion', `B2 ${id}: se jubila a los 64`);
    const r65 = advanceNpcs(at({ [id]: 64 }), 'etapa:40', ctx);
    assert.equal(kinds(r65)[id], 'jubilacion', `B2 ${id}: no se jubila a los 65`);
    assert.ok(r65.state.npcs[id]!.retired && !r65.state.npcs[id]!.turno);
    assert.equal(forcedFor(id, 10, { npcLife: r65.state }), retiredRoutine(id)!.id, `B2 ${id}: jubilado sin su rutina`);
  }

  // B3 · mudanza: de data/npcHomes, ni la suya, ni del jugador, ni llena; Ángel, ninguna. El mundo usa la casa nueva.
  const playerDoors = new Set(HOMES.map((h) => LOCATIONS.flatMap((l) => l.buildings ?? []).find((b) => b.id === h.door)?.point));
  for (const id of AGING_NPCS) for (const h of homesFor(id)) {
    assert.ok(findPoint(h.point), `B3 ${h.point} no existe`);
    assert.ok(!playerDoors.has(h.point) && !CHARACTERS.some((c) => c.home === h.point), `B3 ${h.point} es del jugador o de otro`);
  }
  assert.equal(homesFor('angel').length, 0);
  assert.deepEqual(movableHomes('angel', at({})), []);
  const single = homesFor('ada').find((h) => h.capacity === 1)!;
  const full = at({}, { ada: { home: single.point } });
  assert.ok(!movableHomes('sara', full).some((h) => h.point === single.point), 'B3: muda a una llena');
  assert.ok(!movableHomes('ada', full).some((h) => h.point === single.point), 'B3: muda a la suya');
  // Negativo «adoptDef lanza»: con su día de facultad (súper 15:50 → casa 16:40), a Sara no le da tiempo desde ningún
  // portal alternativo: ninguna vivienda le cuadra y su mudanza se aplaza sin error.
  {
    const d = CHARACTERS.find((c) => c.npc === 'sara')!;
    for (const h of homesFor('sara')) assert.throws(() => adoptDef({ ...d, home: h.point, routines: d.routines.map((r) => ({ ...r, stops: r.stops.map((s) => (s.point === d.home ? { ...s, point: h.point } : s)) })) }));
    assert.deepEqual(movableHomes('sara', at({})), []);
    const r = advanceNpcs(at({}, { sara: { deferred: { reason: 'x', advance: 'etapa:20', kind: 'mudanza' } } }), 'etapa:21', ctx);
    assert.equal(r.state.npcs.sara!.deferred?.reason, 'sin vivienda compatible', 'B3: sin vivienda no aplaza');
    assert.equal(r.state.npcs.sara!.home, undefined);
  }
  const mover = ['ada', 'jeff'].find((id) => movableHomes(id, at({})).length > 0);
  assert.ok(mover, 'B3: a nadie le cuadra ninguna vivienda');
  let movedTo: NpcLifeState | undefined;
  for (let n = 19; n <= 300 && !movedTo; n++) {
    const r = advanceNpcs(at({}), lifeStageEntryId(n), ctx);
    if (kinds(r)[mover!] === 'mudanza') movedTo = r.state;
  }
  assert.ok(movedTo, `B3: ${mover} nunca se muda`);
  const home = movedTo!.npcs[mover!]!.home!;
  assert.ok(movableHomes(mover!, at({})).some((h) => h.point === home));
  const base = CHARACTERS.find((c) => c.npc === mover)!;
  assert.equal(effectiveDef(base, movedTo).home, home);
  const night = 9 * 1440 + 3 * 60;
  const input = { ...opportunityInput(createInitialState(), night), npcLife: movedTo };
  const where = whereNow(mover!, input)!;
  assert.equal(where.def.home, home, 'B3: whereNow con la casa vieja');
  assert.equal(where.w.stop.point, home, 'B3: de madrugada no duerme en la nueva');
  assert.equal(statusOf(mover!, night, undefined, movedTo).state, 'asleep', 'B3: statusOf no le ve en casa');
  assert.equal(nowAt(mover!, input), 'durmiendo en su casa');
  const save = memory();
  assert.ok(save.save({ ...createInitialState(), npcLife: movedTo }));
  assert.deepEqual(save.load()!.npcLife, movedTo, 'B3: roundtrip');
  // Inválido al cargar (vivienda ajena, turno inventado): se descarta sin lanzar.
  const bad = parseNpcLife({ v: 1, npcs: { sara: { age: 30, applied: [], home: 'RES_MAYOR_3_ENTRANCE', turno: 'plan-terraza', retired: 'x' }, angel: { age: 30, applied: [], home: 'RES_MAYOR_9_ENTRANCE' } } });
  assert.deepEqual(bad.npcs.sara, { age: 30, applied: [] });
  assert.deepEqual(bad.npcs.angel, { age: 30, applied: [] });

  // B4 · retiro desde 90 (mismo en 'full' y 'free': advanceNpcs no mira el modo); aplazado con plan pendiente.
  assert.ok(!src('systems/NpcAging.ts').includes('lifeMode'), 'B4: el retiro depende del modo');
  const old = advanceNpcs(at({ jeff: 89 }), 'etapa:70', ctx);
  assert.equal(kinds(old).jeff, 'retiro');
  assert.ok(old.state.npcs.jeff!.withdrawn);
  assert.equal(whereNow('jeff', { ...input, npcLife: old.state }), undefined, 'B4: whereNow ve al retirado');
  assert.equal(forcedFor('jeff', 10, { npcLife: old.state }), undefined);
  const busy = { ...ctx, stories: { ada: { plan: { id: 'x', day: 52, status: 'pending' }, routines: {} } as unknown as NamedStory } };
  const held = advanceNpcs(at({ ada: 89 }), 'etapa:70', busy);
  assert.equal(held.state.npcs.ada!.withdrawn, undefined, 'B4: retira con plan pendiente');
  assert.deepEqual(held.state.npcs.ada!.deferred, { reason: 'plan pendiente', advance: 'etapa:70', kind: 'retiro' });
  assert.ok(!kinds(held).ada);
  const later = advanceNpcs(held.state, 'etapa:71', ctx);
  assert.ok(later.state.npcs.ada!.withdrawn && !later.state.npcs.ada!.deferred, 'B4: no se aplica en el avance siguiente');
  const greyDay = { ...ctx, stories: { sara: { routines: { [String(ctx.day)]: 'dia-gris' } } as unknown as NamedStory } };
  assert.equal(advanceNpcs(at({ sara: 64 }), 'etapa:70', greyDay).state.npcs.sara!.deferred?.reason, 'día de su historia');
  // Identidad, Diario y relación: advanceNpcs no los toca (sólo devuelve entradas); WorldScene los saca del mundo.
  const ws = src('scenes/WorldScene.ts');
  assert.ok(ws.includes('if (isWithdrawn(life, c.npc)) return [];'), 'B4: WorldScene crea al retirado');
  assert.ok(ws.includes('isWithdrawn(c.life, c.base.npc)'), 'B4: WorldScene no lo saca al avanzar');
  assert.ok(ws.includes('const base = isWithdrawn(life, npc) ? undefined'), 'B4: el móvil ve al retirado');

  // B5 · Diario idempotente por id; memoria y aviso sólo con vínculo; sin cambios, nada.
  const e = old.entries.find((x) => x.npcs[0] === 'jeff')!;
  assert.equal(e.id, 'vida:jeff:retiro:etapa:70');
  assert.equal(e.type, 'npc-life');
  const d1 = addEntries(emptyDiary(), old.entries);
  assert.equal(addEntries(d1, old.entries), d1, 'B5: Diario repetido');
  assert.equal(parseDiary(JSON.parse(JSON.stringify(d1))).entries.length, d1.entries.length, 'B5: el tipo no carga');
  const quiet = advanceNpcs(at({}, Object.fromEntries(AGING_NPCS.map((id) => [id, { withdrawn: true as const }]))), 'etapa:30', ctx);
  assert.deepEqual([quiet.entries, quiet.notices], [[], []]);
  const adv = body('state/GameState.ts', 'advanceLifeStage(fromAge: number');
  assert.ok(adv.includes('p.encounters <= 0 && !p.contactExchanged'), 'B5: aviso sin vínculo');
  assert.ok(adv.includes('this.socialOf('), 'B5: el vínculo no se lee con socialOf');
  assert.ok(!/applyNeighborEffects|setSocialProfile|_social\b/.test(adv), 'B5: el avance escribe relaciones');

  // B6 · precedencia: historia > compañero > edad; sin npcLife, lo de antes.
  const life = at({}, { ada: { retired: true } });
  const story = { routines: { '10': 'ada-dia-gris' } } as unknown as NamedStory;
  assert.equal(forcedFor('ada', 10, { story, npcLife: life }), 'ada-dia-gris');
  assert.equal(forcedFor('ada', 11, { story, npcLife: life }), 'ada-jubilada');
  assert.equal(forcedFor('ada', 11, {}), undefined);
  assert.equal(forcedFor('ada', 10, { story }), 'ada-dia-gris');
  const turned = at({}, { ada: { turno: 'academia' } });
  assert.equal(forcedFor('ada', 1, { npcLife: turned }), 'academia', 'B6: lunes sin su turno');
  assert.equal(forcedFor('ada', 6, { npcLife: turned }), undefined, 'B6: turno fuera de sus días');
  const opp = src('systems/Opportunities.ts');
  assert.ok(opp.includes('forced: forcedFor(npc, day, ctx)') && ws.includes('forcedFor(def.npc, day, { story: fixed, npcLife })') && ws.includes('forcedFor(def.npc, day, { roommate, npcLife })'), 'B6: storyPicker y whereNow sin el helper');
  // Sin npcLife, whereNow igual que la rutina del calendario.
  const plain = opportunityInput(createInitialState(), 12 * 1440 + 700);
  assert.deepEqual(whereNow('ada', plain)!.w, whereabouts(CHARACTERS.find((c) => c.npc === 'ada')!, 12 * 1440 + 700, (d) => routineFor(CHARACTERS.find((c) => c.npc === 'ada')!, d, { rainy: rainyDay(d) })));
}

console.log('check-npc-aging: OK');
