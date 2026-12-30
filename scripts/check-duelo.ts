// «A ras de suelo» · el duelo: la respuesta y el compás (data/rap.ts, systems/Rap, audio/beat). Falla si un ataque no tiene
// sus tres réplicas explicadas, si se repite en el duelo, si un botón fijo gana siempre, si la suma no da 11, si la
// ventana del cuarto pulso no es de ±180 ms, si un doble toque o una pausa puntúan, si el empate no se resuelve por
// contenido, si sin compás no se llega a lo mismo, o si recargar cambia rival, marca o puntos. Sin Phaser.
// Llamado desde la cadena `check` de package.json. `node scripts/check-duelo.ts`.
import assert from 'node:assert/strict';
import { barAfter, BAR_BEATS, BEAT_MS } from '../src/audio/beat.ts';
import { ATTACKS, LIVE_BARS, RIVALS, RIVAL_STYLE } from '../src/data/rap.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import { PlayerInput } from '../src/systems/PlayerInput.ts';
import {
  answer, attacksOf, COUNT, crowdOf, emptyRap, exchange, explainTurn, hitsOf, isExtra, isOver, markOf, onBeat, openBattle, parseRap, pointsOf, pulsesAt, RAP,
  resultOf, rivalOf, scoreOf, settleBattle, startBattle, stepCount, tapOffset, verdictOf, type Battle,
} from '../src/systems/Rap.ts';
import { SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

/** Los miércoles de tres años. */
const DAYS = Array.from({ length: 156 }, (_, w) => w * 7 + 3);
/** Todos los turnos posibles de una edición, contestando con esos botones. */
const play = (day: number, picks: readonly number[], beat = true): Battle => picks.reduce((b, p) => answer(b, p, beat), startBattle(day));
const slotOf = (b: Battle, points: number): number => exchange(b)!.options.findIndex((o) => o.points === points);
/** Contesta con esos contenidos (0–2) y remates. */
const script = (day: number, turns: readonly (readonly [number, boolean])[]): Battle => turns.reduce((b, [points, beat]) => answer(b, slotOf(b, points), beat), startBattle(day));

// ------------------------------------------------ 1. el repertorio: 12 ataques, tres voces, tres réplicas y su porqué
assert.ok(ATTACKS.length >= 12);
for (const r of RIVALS) assert.ok(ATTACKS.filter((a) => a.by === r).length > RAP.exchanges, `${r}: sin ataque para el desempate`);
assert.equal(new Set(ATTACKS.map((a) => a.id)).size, ATTACKS.length);
const said = ATTACKS.flatMap((a) => [a.text, a.after.good, a.after.bad, ...a.replies.flatMap((r) => [r.text, r.note])]);
assert.equal(new Set([...said, ...LIVE_BARS.flatMap((b) => [b.attack, b.hit])]).size, said.length + LIVE_BARS.length * 2, 'un texto repetido');
for (const a of ATTACKS) {
  assert.deepEqual(a.replies.map((r) => r.points).sort(), [0, 1, 2], `${a.id}: las réplicas no se distinguen`);
  assert.ok(a.replies.find((r) => r.points === 2)!.resource, `${a.id}: la buena no usa ningún recurso`);
  for (const t of [a.text, ...a.replies.map((r) => r.text)]) assert.ok(t.length <= 85, `«${t}» es largo (${t.length})`);
  for (const r of a.replies) assert.ok(r.note.length >= 30 && r.note.length <= 110, `${a.id}: «${r.note}»`);
}
assert.ok(new Set(ATTACKS.flatMap((a) => a.replies.filter((r) => r.points === 2).map((r) => r.resource))).size === 3, 'siempre gana el mismo recurso');

// ------------------------------------------------ 2. cada edición: rival y marca estables, sin repetir ataque
const met = new Set<string>();
for (const day of DAYS) {
  const four = attacksOf(day);
  assert.equal(new Set(four.map((a) => a.id)).size, RAP.exchanges + 1, `día ${day}: ataque repetido`);
  assert.ok(four.every((a) => a.by === rivalOf(day)), `día ${day}: un ataque de otro`);
  assert.equal(markOf(day), RIVAL_STYLE[rivalOf(day)].mark);
  assert.notEqual(rivalOf(day), rivalOf(day + 7), 'dos semanas seguidas el mismo rival');
  met.add(`${rivalOf(day)} ${markOf(day)}`);
}
assert.deepEqual([...met].sort(), ['Errata 6', 'Nudo 7', 'Tiza 5']);
assert.ok(new Set(DAYS.filter((d) => rivalOf(d) === 'Tiza').map((d) => attacksOf(d).map((a) => a.id).join())).size > 5, 'la semilla no cambia el orden');

// ------------------------------------------------ 3. puntos: 0–2, 0–1 y 0–1; como mucho 11
let top = 0;
const reached = new Set<string>();
for (const day of DAYS.slice(0, 12)) {
  for (let n = 0; n < 27; n++) {
    const picks = [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9)];
    const b = play(day, picks);
    const s = [0, 1, 2].map((i) => scoreOf(b, i));
    assert.equal(s[0].change, 0, 'el primero no puede cambiar de recurso');
    for (const x of s) assert.ok(x.content <= 2 && x.change <= 1 && x.beat === 1 && x.total === x.content + x.change + x.beat && x.total <= x.max);
    assert.equal(pointsOf(b), s.reduce((t, x) => t + x.total, 0));
    assert.ok(pointsOf(b) <= RAP.max);
    top = Math.max(top, pointsOf(b));
    // Sin acertar un pulso, exactamente tres menos.
    assert.equal(pointsOf(play(day, picks, false)), pointsOf(b) - 3);
    reached.add(resultOf(b) ?? 'extra');
  }
}
assert.equal(top, RAP.max, `lo más que se saca es ${top}`);
assert.deepEqual([...reached].sort(), ['extra', 'lost', 'won']);
// Repetir recurso no suma y cambiar sí: con sus propias réplicas.
{
  let seen = { same: false, other: false, plain: false };
  for (const day of DAYS.slice(0, 12)) for (let n = 0; n < 9; n++) {
    const b = play(day, [n % 3, Math.floor(n / 3)]);
    const [r0, r1] = [0, 1].map((i) => attacksOf(day)[i].replies[b.turns[i].reply].resource);
    assert.equal(scoreOf(b, 1).change, r1 !== undefined && r1 !== r0 ? 1 : 0);
    const why = explainTurn(b, 1).join(' ');
    if (!r1) { seen.plain = true; assert.match(why, /a secas/); } else if (r1 === r0) { seen.same = true; assert.match(why, /Repites/); } else { seen.other = true; assert.match(why, /Cambias de recurso.*\+1/); }
  }
  assert.deepEqual(seen, { same: true, other: true, plain: true });
}

// ------------------------------------------------ 4. ningún botón garantiza ganar, ni con el remate regalado
const rates: string[] = [];
for (const p of [0, 1, 2]) {
  const wins = DAYS.filter((day) => resultOf(play(day, [p, p, p, p])) === 'won').length;
  assert.ok(wins > 0 && wins < DAYS.length * 0.75, `el botón ${p + 1} gana ${wins} de ${DAYS.length}`);
  for (const r of RIVALS) assert.ok(DAYS.some((d) => rivalOf(d) === r && resultOf(play(d, [p, p, p, p])) !== 'won'), `el botón ${p + 1} siempre gana a ${r}`);
  rates.push(`${Math.round((wins / DAYS.length) * 100)} %`);
}
for (const day of DAYS) {
  const slots: number[] = [];
  let b = startBattle(day);
  while (b.turns.length < 3) { slots.push(slotOf(b, 2)); b = answer(b, slotOf(b, 2), true); }
  assert.ok(new Set(slots).size > 1, `día ${day}: la buena siempre en el mismo botón`);
  assert.equal(resultOf(b), 'won', `día ${day}: devolverlo todo a tiempo no gana`);
}

// ------------------------------------------------ 5. el cuarto pulso: ±179, ±180 y ±181 ms, a 90 pulsaciones
assert.equal(60_000 / BEAT_MS, 90);
const FOURTH = 3 * BEAT_MS;
for (const start of [0, 1234.5, 98_765.4321]) {
  const tap = (offset: number) => stepCount({ start, seen: start + FOURTH - 10 }, start + FOURTH + 200, start + FOURTH + offset);
  for (const [ms, ok] of [[0, true], [179, true], [-179, true], [180, true], [-180, true], [181, false], [-181, false]] as const) {
    assert.deepEqual(tap(ms), { beat: ok, offset: ms }, `${ms} ms`);
    assert.equal(onBeat(tapOffset(start, start + FOURTH + ms)), ok);
  }
  // Manda la hora del toque, no el fotograma que lo lee: a 60 y a 5 fotogramas por segundo, lo mismo.
  for (const fps of [60, 5]) {
    let seen = start;
    let got: unknown = 'wait';
    const at = start + FOURTH + 175;
    for (let now = start; got === 'wait'; now += 1000 / fps) { got = stepCount({ start, seen }, now, now >= at ? at : null); seen = now; }
    assert.deepEqual(got, { beat: true, offset: 175 }, `${fps} fps`);
  }
  // Antes del primer pulso no cuenta (es el toque con el que se elige); durante la entrada, adelantarse gasta el único toque.
  assert.equal(stepCount({ start, seen: start }, start + 10, start - 5), 'wait');
  assert.deepEqual(stepCount({ start, seen: start + BEAT_MS }, start + BEAT_MS + 5, start + BEAT_MS), { beat: false, offset: Math.round(-2 * BEAT_MS * 10) / 10 });
  // Sin tocar: se espera, y luego se pierde el remate.
  assert.equal(stepCount({ start, seen: start + FOURTH + 380 }, start + FOURTH + COUNT.lateMs - 1, null), 'wait');
  assert.deepEqual(stepCount({ start, seen: start + FOURTH + 380 }, start + FOURTH + COUNT.lateMs + 1, null), { beat: false, offset: null });
  // Un parón (pausa, pestaña oculta) vuelve a empezar, aunque entre medias haya caído un toque.
  assert.equal(stepCount({ start, seen: start }, start + COUNT.stallMs + 1, null), 'restart');
  assert.equal(stepCount({ start, seen: start }, start + 60_000, start + FOURTH), 'restart');
}
assert.deepEqual([-1, 0, BEAT_MS - 1, BEAT_MS, FOURTH - 1, FOURTH, 9e9].map((t) => pulsesAt(0, t)), [0, 1, 1, 2, 3, 4, 4]);
assert.ok(COUNT.lateMs > COUNT.windowMs && COUNT.pulses === BAR_BEATS);
// La entrada cae en un compás de la base que suena.
for (const [origin, after] of [[0, 1], [500, 100_000], [7, 7]]) {
  const at = barAfter(origin, after);
  assert.ok(at >= after && at - after < BAR_BEATS * BEAT_MS);
  const bars = (at - origin) / (BAR_BEATS * BEAT_MS);
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-6);
}
// Doble toque: manda la hora del primero, y el segundo no puntúa otra vez.
{
  const input = new PlayerInput();
  input.press('interact', 1000); input.release('interact'); input.press('interact', 1090);
  assert.equal(input.pressedAt('interact'), 1000);
  assert.ok(input.consume('interact'));
  assert.equal(input.pressedAt('interact'), null);
  input.release('interact'); input.press('interact', 2000);
  assert.equal(input.pressedAt('interact'), 2000, 'la hora de antes se queda pegada');
  input.releaseAll();
  assert.equal(input.pressedAt('interact'), null, 'al perder el foco queda un toque guardado');
}

// ------------------------------------------------ 6. empate: una réplica más, sólo por contenido
let ties = 0;
for (const day of DAYS.slice(0, 24)) for (let n = 0; n < 27; n++) for (let beats = 0; beats < 8; beats++) {
  const b = [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9)].reduce((x, p, i) => answer(x, p, !!(beats & (1 << i))), startBattle(day));
  if (pointsOf(b) !== markOf(day)) { assert.ok(isOver(b) && !isExtra(b)); assert.equal(answer(b, 0, true), b); continue; }
  ties++;
  assert.ok(isExtra(b) && !isOver(b) && resultOf(b) === null);
  for (const [points, result] of [[2, 'won'], [1, 'tied'], [0, 'lost']] as const) {
    const end = answer(b, slotOf(b, points), true);
    assert.ok(isOver(end) && !end.turns[3].beat, 'el desempate puntúa el pulso');
    assert.equal(resultOf(end), result);
    assert.equal(pointsOf(end), markOf(day), 'el desempate suma a la marca');
    assert.match(verdictOf(end), /^Empate a [567]/);
    const s = settleBattle(emptyRap(), end);
    assert.equal(s.state.editions[day].won, result === 'won');
    assert.equal(s.state.editions[day].tied, result === 'tied' ? true : undefined);
    assert.deepEqual(parseRap(JSON.parse(JSON.stringify(s.state))), s.state, 'un empate no se guarda bien');
  }
}
assert.ok(ties > 50, `${ties} empates`);
const W = DAYS[1];

// ------------------------------------------------ 7. se explica: referencia, recurso, remate y lo que faltó
const lost = script(W, [[0, false], [0, false], [0, false]]);
assert.equal(resultOf(lost), 'lost');
assert.match(verdictOf(lost), /contra una marca de \d: te han? faltado \d para empatar/);
for (let i = 0; i < 3; i++) {
  const why = explainTurn(lost, i);
  assert.ok(why[0].startsWith(attacksOf(W)[i].replies[lost.turns[i].reply].note) && why[0].endsWith('0 de 2.'));
  assert.match(why[1], /El remate se va del cuarto pulso\. Llevas \d; la marca es \d\./);
}
assert.deepEqual([[0, 3], [1, 3], [2, 3], [3, 3], [3, 4], [4, 4]].map(([total, max]) => crowdOf({ content: 0, change: 0, beat: 0, total, max })), [0, 1, 2, 3, 2, 3], 'la reacción no crece');
const half = script(W, [[2, true], [0, false]]);
assert.equal(exchange(startBattle(W))!.before, null);
assert.equal(exchange(script(W, [[2, true]]))!.before, attacksOf(W)[0].after.good);
assert.equal(exchange(half)!.before, attacksOf(W)[1].after.bad);

// ------------------------------------------------ 8. sin compás se llega a lo mismo
for (const day of DAYS.slice(0, 12)) {
  const free = script(day, [[2, true], [2, true], [2, true]]);
  assert.ok(resultOf(free) === 'won' && [0, 1, 2].every((i) => scoreOf(free, i).beat === 1));
}

// ------------------------------------------------ 9. recargar: mismo rival, marca y puntos; una edición paga una vez
const store = new Map<string, string>();
const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
const save = new SaveSystem(storage);
const start = newGameState(BASE_DRAFT);
{
  const s = settleBattle(emptyRap(), half);
  assert.ok(!s.first && s.result === null && Object.keys(s.state.editions).length === 0, 'un turno a medias se apunta como acabado');
  assert.ok(save.save({ ...start, day: W, hour: 19, minute: 30, rap: s.state }));
  const back = save.load()!.rap!;
  const again = openBattle(back, W)!;
  assert.deepEqual(again, half);
  assert.deepEqual([rivalOf(again.day), markOf(again.day), pointsOf(again)], [rivalOf(W), markOf(W), pointsOf(half)]);
  assert.deepEqual(exchange(again), exchange(half), 'tras recargar cambia el ataque o el orden de las réplicas');
  assert.equal(openBattle(back, W + 7), null, 'un turno a medias pasa a otra edición');
  // Acabado: se apunta, se paga una vez y ya no está a medias.
  const end = answer(again, slotOf(again, 2), true);
  const done = settleBattle(back, end);
  assert.ok(done.first && !('open' in done.state));
  const twice = settleBattle(done.state, end);
  assert.ok(!twice.first && twice.state === done.state, 'la misma edición paga dos veces');
  assert.equal(openBattle({ ...done.state, open: { day: W, turns: [] } }, W), null, 'se puede repetir una edición acabada');
  assert.deepEqual(done.state.editions[W], { rival: rivalOf(W), hits: hitsOf(end), won: resultOf(end) === 'won', points: pointsOf(end), mark: markOf(W) });
}
// Una partida de antes de la marca conserva lo que ganó; sin haber jugado, no gana la clave.
const old = { v: 1, editions: { 10: { rival: 'Tiza', hits: 2, won: true }, 17: { rival: 'Nudo', hits: 1, won: false } }, cheered: 17 };
assert.deepEqual(parseRap(old), old);
assert.ok(save.save({ ...start, rap: old as never }));
assert.deepEqual(save.load()!.rap, old);
assert.ok(save.save(start));
assert.equal('rap' in save.load()!, false);
// Dañado: fuera lo que no se entiende, sin perder lo demás.
const good = { rival: 'Errata', hits: 1, won: true, points: 8, mark: 6 };
assert.deepEqual(parseRap({ editions: { 10: good } }).editions, { 10: good });
for (const bad of [{ ...good, points: 12 }, { ...good, points: 5 }, { ...good, mark: 8 }, { ...good, won: false }, { ...good, tied: true }, { ...good, points: undefined }, { ...good, rival: 'Vela' }, { ...good, points: '8' }, { ...good, tied: 1, won: false, points: 6 }]) {
  assert.deepEqual(parseRap({ editions: { 10: bad, 17: good } }).editions, { 17: good }, `se cuela ${JSON.stringify(bad)}`);
}
for (const turns of [null, 'x', [{ reply: 3, beat: true }], [{ reply: 0 }], [null], Array(4).fill({ reply: 0, beat: true }), lost.turns]) {
  assert.equal(parseRap({ editions: { 17: good }, open: { day: W, turns } }).open, undefined, `turno a medias roto: ${JSON.stringify(turns)}`);
}
assert.equal(parseRap({ open: { day: 'ayer', turns: [] } }).open, undefined);

console.log(`check-duelo: ${ATTACKS.length} ataques, ${DAYS.length} ediciones sin repetir; tope ${top}; ±180 ms al 4.º pulso; ${ties} empates resueltos; un botón fijo sin fallar un pulso gana ${rates.join(' / ')}; guardado a medias, antiguo y dañado OK`);
