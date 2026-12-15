// FUN-10 · Momentos urbanos: ocho situaciones breves en el motor de microhistorias de VID-03 (data/microStories.ts,
// systems/MicroStories), con condiciones del mundo (SIM-03: tiempo, partido, eventos de la ciudad), memoria social,
// diario (VID-11) y guardado. `npm run check`. Falla si una no puede nacer o nace cuando no cuadra, si no tiene dos
// respuestas de verdad y una para ignorar, si ignorar cuesta dinero, si sus consecuencias no llegan (relación,
// recuerdo, diario, la otra persona, la respuesta posterior), si se repite más de la cuenta o si no sobrevive a guardar.
import assert from 'node:assert/strict';
import { MICRO_STORIES, type MicroStoryDef } from '../src/data/microStories.ts';
import {
  chooseMicroStory, COOLDOWN_GLOBAL_DAYS, eligibleActor, emptyMicroStories, EXPIRE_OPTION, MAX_ACTIVE, momentSignal, offerFor,
  parseMicroStories, storyLineFor, tickMicroStories, type MicroCtx, type MicroEffect, type MicroStoriesState,
} from '../src/systems/MicroStories.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { matchOn } from '../src/systems/Match.ts';
import { weatherAt } from '../src/systems/Weather.ts';
import { addEntry, emptyDiary, parseDiary } from '../src/systems/Diary.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const MOMENTS = MICRO_STORIES.filter((d) => d.trigger.kind === 'moment');
const yes = (): boolean => true;
const no = (): boolean => false;
const FRIENDS: MicroCtx = { known: yes, asleep: no, busy: no, friendship: () => 50 };
const YEAR = 365;

// ------------------------------------------------ 1. catálogo: ocho, con gente que existe y respuestas de verdad
assert.equal(MOMENTS.length, 8, `${MOMENTS.length} momentos`);
assert.equal(new Set(MOMENTS.map((d) => d.id)).size, 8, 'ids repetidos');
for (const d of MOMENTS) {
  for (const a of d.actors) assert.ok(eligibleActor(a, FRIENDS), `${d.id}: ${a} no existe o está excluido`);
  assert.equal(d.trigger.kind === 'moment' && d.trigger.npc, d.actors[0], `${d.id}: lo dispara alguien que no la plantea`);
  const ignore = d.options.find((o) => o.id === EXPIRE_OPTION);
  assert.ok(ignore, `${d.id}: sin «ignore»`);
  assert.ok(!ignore.effects.money && !ignore.effects.gift, `${d.id}: ignorar cuesta algo material`);
  assert.ok(Object.values(ignore.effects.rel ?? {}).every((v) => v >= -2), `${d.id}: ignorar castiga demasiado`);
  const real = d.options.filter((o) => o.id !== EXPIRE_OPTION);
  assert.ok(real.length >= 2, `${d.id}: menos de dos respuestas`);
  assert.ok(real.every((o) => o.effects.rel || o.effects.memory), `${d.id}: una respuesta sin consecuencia`);
  assert.ok(real.some((o) => o.effects.diary), `${d.id}: nada para el diario`);
  assert.ok(d.cooldownDays >= 30, `${d.id}: enfriamiento corto (${d.cooldownDays})`);
  for (const o of real) assert.ok(!o.effects.money || (o.effects.money < 0 && o.effects.money >= -10), `${d.id}/${o.id}: dinero desproporcionado`);
}
// No todo es dinero: la mayoría no lo toca en ninguna respuesta.
const moneyless = MOMENTS.filter((d) => d.options.every((o) => !o.effects.money && !o.respond.money));
assert.ok(moneyless.length >= 6, `sólo ${moneyless.length} sin dinero`);
// Ninguna repite al alquiler de Nati (prestar y que te devuelvan).
for (const d of MOMENTS) assert.ok(d.options.every((o) => !o.respond.money), `${d.id}: devuelve dinero como el alquiler de Nati`);

// ------------------------------------------------ 2. activación: sólo cuando el día cuadra
const days = (d: MicroStoryDef, ctx: MicroCtx): number[] => {
  const t = d.trigger;
  if (t.kind !== 'moment') return [];
  return Array.from({ length: YEAR }, (_, i) => i + 1).filter((day) => momentSignal(t, day, ctx));
};
for (const d of MOMENTS) {
  const t = d.trigger;
  if (t.kind !== 'moment') continue;
  const on = days(d, FRIENDS);
  assert.ok(on.length >= 2, `${d.id}: sólo ${on.length} días posibles al año`);
  for (const day of on) {
    if (t.minDay) assert.ok(day >= t.minDay, `${d.id}: antes del día ${t.minDay}`);
    if (t.days) assert.ok(t.days.includes(weekIndex(day)), `${d.id}: día de la semana que no toca`);
    if (t.cycle) assert.ok(day % t.cycle[0] >= t.cycle[1] && day % t.cycle[0] <= t.cycle[2], `${d.id}: fuera de su aniversario`);
    if (t.match) assert.ok(matchOn(day), `${d.id}: sin partido el día ${day}`);
    if (t.rain) assert.ok(weatherAt(day, 17).rain >= 0.3, `${d.id}: sin lluvia el día ${day}`);
  }
  if (t.minFriendship) assert.equal(days(d, { ...FRIENDS, friendship: () => 0 }).length, 0, `${d.id}: nace sin amistad`);
}

// ------------------------------------------------ 3. un año entero: nacen todas, sin agobiar ni repetirse
let state: MicroStoriesState = emptyMicroStories();
const born: { id: string; day: number }[] = [];
for (let day = 1; day <= YEAR * 2; day++) {
  const r = tickMicroStories(state, day, FRIENDS);
  state = r.state;
  for (const e of r.effects) if (e.kind === 'offer') born.push({ id: e.storyId.split('#')[0], day });
  assert.ok(state.items.filter((s) => s.state === 'active').length <= MAX_ACTIVE, `día ${day}: más de una activa`);
}
for (let i = 1; i < born.length; i++) assert.ok(born[i].day - born[i - 1].day >= COOLDOWN_GLOBAL_DAYS, `dos historias seguidas (${born[i - 1].day}, ${born[i].day})`);
for (const d of MOMENTS) {
  const mine = born.filter((b) => b.id === d.id);
  assert.ok(mine.length >= 1, `${d.id}: no nace en dos años`);
  for (let i = 1; i < mine.length; i++) assert.ok(mine[i].day - mine[i - 1].day >= d.cooldownDays, `${d.id}: se repite antes de su enfriamiento`);
}
assert.ok(born.length <= (YEAR * 2) / COOLDOWN_GLOBAL_DAYS, 'demasiadas historias');

// ------------------------------------------------ 4. resolución, consecuencias y seguimiento
const ctxFull = { ...FRIENDS, hasGift: true, freeMoney: 100 };
for (const d of MOMENTS) {
  const t = d.trigger;
  if (t.kind !== 'moment') continue;
  const day = days(d, FRIENDS)[0];
  const s0 = tickMicroStories({ ...emptyMicroStories(), lastTickDay: day - 1 }, day, FRIENDS, [d]).state;
  const id = `${d.id}#${day}`;
  const offer = offerFor(s0, d.actors[0], day, true, 100, [d]);
  assert.ok(offer && offer.storyId === id, `${d.id}: no se plantea al hablar con ${d.actors[0]}`);
  for (const other of d.actors.slice(1)) assert.equal(offerFor(s0, other, day, true, 100, [d]), null, `${d.id}: ${other} también la plantea`);
  const o = d.options.find((x) => x.id !== EXPIRE_OPTION && x.effects.diary)!;
  const c = chooseMicroStory(s0, id, o.id, day, ctxFull, [d]);
  assert.ok(c.ok, `${d.id}: ${c.message}`);
  const kinds = c.effects.map((e) => e.kind);
  assert.ok(kinds.includes('rel') && kinds.includes('diary'), `${d.id}: faltan consecuencias (${kinds.join(',')})`);
  const diary = c.effects.find((e): e is Extract<MicroEffect, { kind: 'diary' }> => e.kind === 'diary')!;
  assert.equal(diary.id, `momento:${id}`);
  for (const other of d.actors.slice(1)) assert.ok(c.effects.some((e) => e.kind === 'rel' && e.npc === other), `${d.id}: ${other} no nota nada`);
  // Elegir dos veces no hace nada.
  assert.equal(chooseMicroStory(c.state, id, o.id, day, ctxFull, [d]).ok, false, `${d.id}: se elige dos veces`);
  // El seguimiento: su respuesta llega el día que toca, una vez, con nota en el móvil.
  const due = day + o.responseInDays;
  const r = tickMicroStories(c.state, due, FRIENDS, [d]);
  assert.ok(r.effects.some((e) => e.kind === 'line' && e.text === o.respond.line), `${d.id}: sin respuesta posterior`);
  assert.ok(r.effects.some((e) => e.kind === 'note'), `${d.id}: sin nota`);
  assert.equal(r.state.items[0].state, 'resolved');
  assert.equal(storyLineFor(r.state, d.actors[0], due, [d]), o.respond.line);
  assert.equal(tickMicroStories(r.state, due, FRIENDS, [d]).effects.length, 0, `${d.id}: la respuesta se repite`);
  // Ignorar (no contestar a tiempo): se aplica 'ignore', sin dinero, y la vida sigue.
  const late = tickMicroStories(s0, day + 4, FRIENDS, [d]);
  assert.equal(late.state.items[0].choice, EXPIRE_OPTION, `${d.id}: no expira`);
  assert.ok(!late.effects.some((e) => e.kind === 'money' || e.kind === 'diary'), `${d.id}: ignorar cobra o se apunta en el diario`);
}

// ------------------------------------------------ 5. persistencia: una historia activa y su entrada del diario
{
  const d = MOMENTS.find((x) => x.id === 'cartera-sira-gus')!;
  const day = days(d, FRIENDS)[0];
  const s0 = tickMicroStories({ ...emptyMicroStories(), lastTickDay: day - 1 }, day, FRIENDS, [d]).state;
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  const diary = addEntry(emptyDiary(), { id: `momento:${s0.items[0].id}`, type: 'moment', at: day * 1440, title: 'Devolví a Gus la cartera que encontró Sira', npcs: ['sira', 'gus'] });
  assert.ok(save.save({ ...createInitialState(), day, microStories: s0, diary }));
  const back = save.load()!;
  assert.deepEqual(back.microStories, s0, 'la historia cambia al cargar');
  assert.equal(back.microStories!.items[0].trigger.kind, 'moment');
  assert.deepEqual(parseDiary(back.diary).entries.map((e) => e.type), ['moment'], 'el diario pierde el momento');
  // Lo guardado de una historia que ya no existe se descarta sin romper nada.
  const ghost = parseMicroStories({ v: 1, lastTickDay: 3, items: [{ ...s0.items[0], id: 'x#1', defId: 'ya-no-existe' }] });
  assert.equal(ghost.items.length, 0);
}

console.log(`check-urban-moments: ${MOMENTS.length} momentos · ${born.length} en dos años (${MOMENTS.map((d) => `${d.id.split('-')[0]} ${born.filter((b) => b.id === d.id).length}`).join(', ')}) · ${moneyless.length} sin dinero`);
