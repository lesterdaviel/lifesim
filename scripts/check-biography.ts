// VID-14 · Cierre biográfico (systems/Biography): regla de final, cierre una vez, aviso, biografía tolerante, archivo global
// y guardado. GameState necesita Phaser y no se carga en node: su cableado se mira en el código (como check-lifestage).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  archiveBiography, BIOGRAPHIES_KEY, BIOGRAPHIES_MAX, buildBiography, END_AGE, END_WARNING, endsAtAge, lifeEndEntry, lifeEndEntryId,
  MILESTONES_MAX, netWorthOf, parseLifeMode, readBiographies, warnsAtAge, type LifeMode,
} from '../src/systems/Biography.ts';
import { addEntries, addEntry, DIARY_TYPE_LABEL, emptyDiary, parseDiary, type Diary } from '../src/systems/Diary.ts';
import { advance, canAdvance, lifeStageEntry, startLifeStage, type AdvanceContext, type LifeStageState } from '../src/systems/LifeStage.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { newGameState } from '../src/systems/CharacterCreator.ts';
import { BASE_DRAFT } from '../src/systems/CharacterCreator.ts';
import type { GameStateData } from '../src/types/game.ts';

function memory(): { store: Map<string, string>; storage: SaveStorage; save: SaveSystem } {
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  return { store, storage, save: new SaveSystem(storage) };
}
const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
const body = (file: string, sig: string): string => {
  const s = src(file);
  const i = s.indexOf(sig);
  assert.ok(i >= 0, `${file}: falta ${sig}`);
  return s.slice(i, s.indexOf('\n  }\n', i));
};
const ctx = (day: number, over: Partial<AdvanceContext> = {}): AdvanceContext => ({
  day, now: (day - 1) * 1440 + 600, metro: false, offMap: false, shift: false, delivery: false, errand: false,
  fight: false, gathering: false, hospital: false, commitments: [], ...over,
});

/** Réplica pura de GameState.advanceLifeStage (cuyo cuerpo se comprueba abajo): revalida, avanza, y cierra en 'full'. */
interface Sim { ls: LifeStageState; mode: LifeMode; ended: boolean; diary: Diary }
function simAdvance(s: Sim, fromAge: number, c: AdvanceContext): boolean {
  if (s.ended || canAdvance(s.ls, c)) return false;
  const next = advance(s.ls, fromAge, c.day);
  if (!next) return false;
  s.ls = next;
  s.diary = addEntries(s.diary, [lifeStageEntry(next.age, c.now)]);
  if (endsAtAge(s.mode, next.age)) {
    s.ended = true;
    s.diary = addEntries(s.diary, [lifeEndEntry(next.age, c.now)]);
  }
  return true;
}
const at = (age: number, mode: LifeMode): Sim => ({ ls: { ...startLifeStage(1), age, sinceDay: 1 }, mode, ended: false, diary: emptyDiary() });

// A1 · regla.
assert.equal(endsAtAge('full', 90), true);
assert.equal(endsAtAge('full', 89), false);
assert.equal(endsAtAge('free', 90), false);
assert.equal(endsAtAge('free', 120), false);
for (const [age, mode, ends] of [[89, 'full', true], [88, 'full', false], [89, 'free', false], [119, 'free', false]] as const) {
  const s = at(age, mode);
  assert.equal(simAdvance(s, age, ctx(8)), true, `${mode} ${age} avanza`);
  assert.equal(s.ended, ends, `${mode} ${age}→${age + 1}`);
}
console.log('A1 ok: full 89→90 cierra; full 88→89, free 89→90 y free 119→120 no');

// A2 · cierre una vez; el resto del estado no se toca (GameState.advanceLifeStage no escribe money/ledger/cards/household/credit).
{
  const s = at(89, 'full');
  assert.equal(simAdvance(s, 89, ctx(8)), true);
  assert.equal(simAdvance(s, 90, ctx(20)), false, 'segunda llamada');
  assert.equal(s.diary.entries.filter((e) => e.id === lifeEndEntryId(END_AGE)).length, 1);
  assert.equal(s.ls.age, 90);
  assert.equal(DIARY_TYPE_LABEL['life-end'], 'Final');
  assert.equal(parseDiary(JSON.parse(JSON.stringify(s.diary))).entries.some((e) => e.type === 'life-end'), true, 'el Diario relee life-end');
  const adv = body('state/GameState.ts', 'advanceLifeStage(fromAge');
  assert.match(adv, /if \(this\._ended \|\| this\.lifeStageBlock\(commitments\)\) return false;/);
  assert.match(adv, /endsAtAge\(this\._lifeMode, next\.age\)/);
  assert.match(adv, /lifeEndEntry\(next\.age/);
  assert.match(adv, /emit\('lifeEnded'/);
  for (const k of ['_money', '_ledger', '_cards', '_household', '_credit']) assert.ok(!adv.includes(`this.${k} =`) && !adv.includes(`this.${k}.`), `no toca ${k}`);
  // netWorth se calcula sin mutar: deepEqual antes/después.
  const fx = { money: 10, cards: { a: 5 }, household: { since: 1, generated: {}, obligations: [], goal: null }, credit: { loans: [], cooldownUntil: 0 } };
  const before = structuredClone(fx);
  buildBiography(fx);
  assert.deepEqual(fx, before);
}
console.log('A2 ok: un único fin:90, segunda llamada false, nada más cambia');

// A3 · evento en curso a los 89 en full: ni sube ni cierra; liberado, cierra. Aviso sólo en full desde 80.
for (const busy of ['metro', 'shift', 'delivery', 'errand', 'fight', 'gathering', 'hospital', 'offMap'] as const) {
  const s = at(89, 'full');
  assert.equal(simAdvance(s, 89, ctx(8, { [busy]: true })), false, busy);
  assert.equal(s.ls.age, 89);
  assert.equal(s.ended, false);
  assert.equal(simAdvance(s, 89, ctx(8)), true);
  assert.equal(s.ended, true);
}
assert.equal(warnsAtAge('full', 79), true, 'la siguiente es 80');
assert.equal(warnsAtAge('full', 85), true);
assert.equal(warnsAtAge('full', 78), false);
assert.equal(warnsAtAge('free', 85), false);
assert.equal(END_WARNING, 'Final de etapa: en modo Vida completa la vida termina a los 90.');
{
  const menu = body('scenes/Menus.ts', 'openLifeStage(name: string)');
  assert.match(menu, /warnsAtAge\(mode, ls\.age\) \? `\\n\$\{END_WARNING\}`/);
  assert.match(menu, /Confirmar el cambio/);
  assert.match(menu, /if \(state\.ended\)/);
}
console.log('A3 ok: con evento no cierra ni sube; liberado cierra; aviso a 80 sólo en full');

// A4 · biografía tolerante, 12 hitos más recientes en orden, patrimonio.
{
  const empty = buildBiography({});
  assert.deepEqual([empty.jobs, empty.projects, empty.relations, empty.milestones], [[], [], [], []]);
  assert.equal(empty.netWorth, 0);
  assert.equal(empty.mode, 'free');
  let d = emptyDiary();
  for (let i = 1; i <= 20; i++) d = addEntry(d, { id: `etapa:${i}`, type: 'life-stage', at: i * 1440, title: `h${i}`, npcs: [] });
  d = addEntry(d, { id: 'empleo:bar:3', type: 'job-hired', at: 0, title: 'Firmaste', npcs: [], data: { job: 'bar', employer: 'Bar Sol', title: 'Camarero', from: 3 } });
  const b = buildBiography({ diary: d, job: { job: 'bar', from: 3, status: 'active' } as never });
  assert.equal(b.milestones.length, MILESTONES_MAX);
  assert.deepEqual(b.milestones.map((m) => m.id), Array.from({ length: 12 }, (_, i) => `etapa:${i + 9}`));
  assert.ok(b.milestones.every((m) => d.entries.some((e) => e.id === m.id && e.title === m.title && e.at === m.at)));
  assert.deepEqual(b.jobs, ['Camarero · Bar Sol'], 'el trabajo activo ya apuntado no se repite');
  // money 100 + cards (20 + 5) − recibo 28+2 sin pagar (el pagado no cuenta) − préstamo activo: 90+10 de principal+coste
  // − 50 ya generados + cuota sin pagar 25+2 de recargo = 77 → 100 + 25 − 30 − 77 = 18.
  const fx = {
    money: 100, cards: { a: 20, b: 5 },
    household: { since: 1, generated: {}, goal: null, obligations: [{ bill: 'luz', amount: 28, fee: 2, due: 5 }, { bill: 'agua', amount: 40, fee: 0, due: 3, paid: 3 }] },
    credit: { cooldownUntil: 0, loans: [
      { id: 'c1', since: 1, principal: 90, cost: 10, installments: 4, every: 7, generated: 2, status: 'active', obligations: [{ n: 1, due: 8, amount: 25, fee: 0, paid: 8 }, { n: 2, due: 15, amount: 25, fee: 2 }] },
      { id: 'c0', since: 1, principal: 50, cost: 5, installments: 2, every: 7, generated: 2, status: 'repaid', obligations: [] },
    ] },
  };
  assert.equal(netWorthOf(fx as never), 18);
}
console.log('A4 ok: biografía vacía sin lanzar; 12 hitos recientes en orden; patrimonio 18 en el fixture');

// A5 · guardado y archivo.
{
  const m = memory();
  const data: GameStateData = { ...createInitialState(), lifeMode: 'full', ended: true };
  assert.ok(m.save.save(data));
  const back = m.save.load()!;
  assert.equal(back.lifeMode, 'full');
  assert.equal(back.ended, true);
  const old = createInitialState();
  delete (old as Partial<GameStateData>).lifeMode;
  assert.ok(m.save.save(old));
  assert.equal(parseLifeMode(m.save.load()!.lifeMode), 'free', 'save antiguo → free');
  assert.equal(m.save.load()!.ended, undefined);
  assert.equal(newGameState(BASE_DRAFT, 'full').lifeMode, 'full');
  assert.equal(parseLifeMode(newGameState(BASE_DRAFT).lifeMode), 'free');
  // Archivo global: sobrevive a startNew + una vida nueva guardada, y un segundo cierre añade sin pisar.
  const b1 = buildBiography({ identity: { name: 'Ana' }, day: 500, lifeStage: { v: 1, age: 90, birthDay: -26000, sinceDay: 500 }, lifeMode: 'full' });
  assert.ok(archiveBiography(m.storage, b1));
  assert.ok(archiveBiography(m.storage, b1), 'dedupe');
  m.save.startNew(true);
  assert.ok(m.save.save(newGameState(BASE_DRAFT)));
  assert.equal(readBiographies(m.storage).length, 1);
  const b2 = { ...b1, id: 'otra', name: 'Bea' };
  assert.ok(archiveBiography(m.storage, b2));
  assert.deepEqual(readBiographies(m.storage).map((b) => b.name), ['Ana', 'Bea']);
  // Entrada corrupta: se descarta sin lanzar; JSON roto: lista vacía.
  m.store.set(BIOGRAPHIES_KEY, JSON.stringify([{ v: 1, id: 3 }, 'x', null, b1]));
  assert.deepEqual(readBiographies(m.storage).map((b) => b.id), [b1.id]);
  m.store.set(BIOGRAPHIES_KEY, '{roto');
  assert.deepEqual(readBiographies(m.storage), []);
  for (let i = 0; i < BIOGRAPHIES_MAX + 3; i++) archiveBiography(m.storage, { ...b1, id: `v${i}` });
  assert.equal(readBiographies(m.storage).length, BIOGRAPHIES_MAX);
  assert.ok(BIOGRAPHIES_KEY !== 'lifesim' && BIOGRAPHIES_KEY.endsWith('.biographies'));
  // Escritura que falla: false, no lanza.
  assert.equal(archiveBiography({ read: () => null, write: () => { throw new Error('lleno'); }, remove: () => undefined }, b1), false);
  // Un save ended cargado no avanza: GameState lee `ended` y advanceLifeStage sale con él; el título no arranca el mundo.
  assert.match(src('state/GameState.ts'), /this\._ended = initial\.ended === true;/);
  const title = src('title.ts');
  assert.match(title, /if \(!s\.ended\) return void boot\(\);/);
  assert.match(src('main.ts'), /state\.on\('lifeEnded', \(bio: Biography\) => void archiveBiography\(storage, bio\)\)/);
}
console.log('A5 ok: round-trip lifeMode/ended, antiguo → free, archivo global sobrevive y añade, corrupto descartado');
console.log('check-biography: OK');
