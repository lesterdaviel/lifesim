// «A ras de suelo» · de debutante a cabeza de cartel (data/rapCareer.ts, systems/RapCareer, systems/Rap). Falla si el
// cartel no se completa sin el jugador, si una victoria no abre una sola plaza, si una derrota no abre la revancha, si el
// rival recuerda algo que no pasó, si dos respuestas crean dos plazas, si la lluvia cuenta como faltar, si una plaza pisa
// un turno, si alguien del corro está a la vez en su trabajo, o si guardar a mitad cambia algo. Sin Phaser.
// Llamado desde la cadena `check` de package.json. `node scripts/check-cartel.ts`.
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.ts';
import { getNpc } from '../src/data/npcs.ts';
import { ATTACKS, RAP_CAST, RIVALS, type Rival } from '../src/data/rap.ts';
import { CALLBACKS, CALLBACK_RESULT, HOST_GREETS, SESSION_LINES, SLOT_LINES, type HostWhat } from '../src/data/rapCareer.ts';
import { STREET_ACTS } from '../src/data/streetActs.ts';
import { commitments } from '../src/systems/Agenda.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import { whereabouts } from '../src/systems/Characters.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { IDENTITIES } from '../src/systems/People.ts';
import { workingAt } from '../src/systems/Places.ts';
import { answer, attacksOf, BOUT, exchange, isCartel, isOver, liveAt, markOf, nameAt, openBattle, RAP, resultOf, rivalOf, settleBattle, startBattle, emptyRap, type Battle, type RapState } from '../src/systems/Rap.ts';
import {
  afterBattle, answerSession, answerSlot, callbackOf, canCover, careerOf, cartelLine, coverGap, DEADLINE, dropSlot, finalOf, finalsFor, finishSession, gapOn, greeting, leadFor, offerNext, parseCareer, parseRapSave,
  partnerOf, proposeSession, rapDates, sessionNow, settleCareer, slotNow, slotOffer, stoodIn, type CareerEnv, type SlotKind,
} from '../src/systems/RapCareer.ts';
import { SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { StreetLife, streetProfileFor } from '../src/systems/StreetLife.ts';
import { forceWeather } from '../src/systems/Weather.ts';

const env: CareerEnv = { free: () => true, rain: () => 0, contact: true };
const abs = (day: number, h: number, m = 0): number => (day - 1) * 1440 + h * 60 + m;
const store = new Map<string, string>();
const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
const save = new SaveSystem(storage);
const start = newGameState(BASE_DRAFT);
/** Guardar y cargar de verdad, con el guardado de la partida: nada cambia. */
function reload(s: RapState): RapState {
  assert.ok(save.save({ ...start, rap: s }));
  const back = save.load()!.rap!;
  assert.deepEqual(back, s, 'guardar a mitad cambia algo');
  return back;
}
/** Juega una batalla entera con el resultado pedido, guardando tras cada intercambio, y aplica lo que deja. */
function fight(s: RapState, day: number, want: 'won' | 'lost'): { state: RapState; battle: Battle; lines: string[] } {
  const slot = slotNow(s, day, 0);
  let b = openBattle(s, day) ?? (slot ? startBattle(day, [], slot.rival, slot.kind) : startBattle(day));
  let settled = settleBattle(s, b);
  while (!isOver(b)) {
    const { options } = exchange(b)!;
    b = answer(b, options.findIndex((o) => o.points === (want === 'won' ? 2 : 0)), want === 'won');
    settled = settleBattle(settled.state, b);
    settled = { ...settled, state: reload(settled.state) };
    if (!isOver(b)) assert.deepEqual(openBattle(settled.state, day), b, 'recargar a medias cambia rival, combate o puntos');
  }
  assert.ok(settled.first);
  assert.equal(resultOf(b), want);
  const done = afterBattle(settled.state, b);
  return { state: reload(done.state), battle: b, lines: done.lines };
}

// ------------------------------------------------ 1. la cartelera: semanas alternas, y completa sin el jugador
const WEDS = Array.from({ length: 52 }, (_, w) => w * 7 + 3);
const nights = WEDS.filter(isCartel);
assert.equal(nights.length, 26);
assert.deepEqual(nights.slice(0, 3), [10, 24, 38]);
for (const day of WEDS) {
  const intros = [0, 1, 2, 3].map((b) => liveAt(day, b * BOUT.total));
  assert.equal(intros.filter((x) => /^Preliminar\./.test(x.text)).length, isCartel(day) ? 1 : 0);
  assert.equal(intros.filter((x) => /^Duelo principal\./.test(x.text)).length, isCartel(day) ? 1 : 0);
  if (!isCartel(day)) continue;
  // Empiezan justo cuando deja de valer presentarse.
  assert.match(liveAt(day, DEADLINE.preliminar).text, /^Preliminar\./);
  assert.match(liveAt(day, DEADLINE.principal).text, /^Duelo principal\./);
  for (const kind of ['preliminar', 'principal'] as const) {
    const who = stoodIn(day, kind, rivalOf(day));
    assert.ok(who.a !== who.b && RIVALS.includes(who.a as Rival) && RIVALS.includes(who.b as Rival) && (who.winner === who.a || who.winner === who.b), JSON.stringify(who));
    const verdict = liveAt(day, DEADLINE[kind] + BOUT.total - 1).text;
    assert.ok(verdict.includes(who.winner), `lo que cuenta Vela (${who.winner}) no es lo que se vio: ${verdict}`);
  }
  // Los tres rivales están, y si el jugador ya ha hecho su combate, ese no se repite.
  assert.equal(new Set([1, 2, 3].map((m) => nameAt(day, m))).size, 3);
  assert.doesNotMatch(liveAt(day, DEADLINE.preliminar, undefined, 'preliminar').text, /Preliminar/);
}
assert.match(cartelLine(9, 12)!, /mañana.*preliminar a las 20:00.*principal a las 20:30/i);
assert.equal(cartelLine(16, 12), null, 'anuncia cartel una noche que no lo hay');

// ------------------------------------------------ 2. debut → preliminar → principal → sesión, en fechas distintas y guardando
let s = reload(emptyRap());
const debut = fight(s, 3, 'won');
s = debut.state;
assert.equal(careerOf(s).slot, undefined, 'participar no es estar invitado');
assert.deepEqual(careerOf(s).next, { kind: 'preliminar', after: 3 });
s = reload(offerNext(s, 3, env));
const first = careerOf(s).slot!;
assert.deepEqual([first.day, first.kind, first.status], [10, 'preliminar', 'offered']);
assert.match(slotOffer(first, 3), /: el miércoles 21, en el Parque del Olmo, junto a la pista\. Preséntate entre las 19:00 y las 20:00/);
assert.deepEqual(rapDates(s), [], 'una invitación sin contestar sale en la agenda');
s = reload(answerSlot(s, 10, true, 3).state);
assert.equal(rapDates(s)[0].title, `Preliminar contra ${first.rival}`);
// La agenda la dice con su sitio, y el rival de la plaza es quien está esa noche enfrente.
const agenda = commitments({ now: abs(9, 12), job: null, study: start.study!, household: start.household!, phone: start.phone!, stories: {}, tickets: [], rap: s }).find((x) => x.key === 'rap:preliminar:10')!;
assert.deepEqual([agenda.start, agenda.close, agenda.where && 'location' in agenda.where && agenda.where.location], [abs(10, 19), abs(10, 20), 'district']);
assert.equal(RAP_CAST[leadFor(s, 10)!], first.rival);
const prelim = fight(s, 10, 'won');
s = prelim.state;
assert.equal(s.editions[10].kind, 'preliminar');
assert.equal(careerOf(s).next?.kind, 'principal');
s = reload(offerNext(s, 10, env));
s = reload(offerNext(s, 10, env));
const main = careerOf(s).slot!;
assert.deepEqual([main.day, main.kind], [24, 'principal'], 'ganar la preliminar no abre el principal de la cartelera siguiente');
s = reload(answerSlot(s, 24, true, 10).state);
const final = fight(s, 24, 'won');
s = reload(offerNext(final.state, 24, env));
assert.equal(new Set([3, 10, 24]).size, Object.keys(s.editions).length);
// Otro participante, no el rival ni Vela, propone abrir juntos otra noche que no pisa la plaza nueva.
const partner = partnerOf(24, final.battle.rival);
assert.notEqual(partner, final.battle.rival);
s = reload(proposeSession(s, 24, partner, env));
const session = careerOf(s).session!;
assert.ok(session.day > 24 && session.day !== careerOf(s).slot!.day);
s = reload(answerSession(s, session.day, true, 24).state);
assert.equal(leadFor(s, session.day), RAP_CAST.indexOf(partner));
const picks = finalsFor(s, partner);
assert.ok(picks.length >= 2 && picks.length <= 6);
for (const f of picks) assert.ok([debut, prelim, final].some(({ battle: b }) => b.turns.some((t, i) => finalOf(`${attacksOf(b.day, b.rival)[i].id}:${t.reply}`)?.text === f.text)), `remate que nunca dijo: ${f.text}`);
assert.ok(finalsFor(s, partner, [picks[0].id]).every((f) => f.id !== picks[0].id), 'los dos remates pueden ser el mismo');
assert.equal(sessionNow(s, session.day, DEADLINE.sesion), null);
const before = greeting(s, session.day)!.text;
const played = finishSession(s, session.day, 2);
assert.ok(played.first && !finishSession(played.state, session.day, 2).first, 'la sesión se hace dos veces');
s = reload(played.state);
const after = greeting(s, session.day + 7)!;
assert.ok(after.text === HOST_GREETS['sesion-clavada'] && after.text !== before, 'la sesión no cambia el saludo de Vela');
assert.equal(greeting(s, session.day), null, 'recuerda la noche antes de que acabe');
assert.equal(greeting(after.state, session.day + 7)!.text, after.text);
assert.equal(greeting(after.state, session.day + 14), null, 'repite el mismo saludo todas las semanas');

// ------------------------------------------------ 3. derrota y revancha: se entra por la preliminar y la alusión es de verdad
let l = fight(emptyRap(), 10, 'lost');
const foe = l.battle.rival;
assert.equal(careerOf(l.state).rematch, foe);
let r = answerSlot(offerNext(l.state, 10, env), 24, true, 10).state;
assert.deepEqual([careerOf(r).slot!.kind, careerOf(r).slot!.rival], ['preliminar', foe], 'la revancha no es contra quien te ganó, o no entra por la preliminar');
assert.equal(callbackOf(r, { day: 10, rival: foe }), null, 'recuerda la noche en curso');
const said = callbackOf(r, { day: 24, rival: foe })!;
const m = careerOf(r).rivals[foe]!;
const real = l.battle.turns.map((t, i) => attacksOf(10, foe)[i].replies[t.reply].text);
assert.ok(real.some((t) => said[0].includes(`«${t}»`)), `alude a algo que no se dijo: ${said[0]}`);
assert.ok(said[0].startsWith('El miércoles 21 me soltaste') && said[0].endsWith(CALLBACKS[m.attack].bad) && said[1] === CALLBACK_RESULT.lost);
for (const other of RIVALS) if (other !== foe) assert.equal(callbackOf(r, { day: 24, rival: other }), null, `${other} recuerda algo que no vivió`);
r = fight(r, 24, 'won').state;
assert.equal(careerOf(r).rematch, undefined);
assert.equal(careerOf(r).next?.kind, 'principal');
assert.equal(callbackOf(r, { day: 38, rival: foe })![1], CALLBACK_RESULT.won);
// Perder el principal: revancha, y otra vez por la preliminar.
r = fight(answerSlot(offerNext(r, 24, env), 38, true, 24).state, 38, 'lost').state;
assert.deepEqual([careerOf(r).next?.kind, careerOf(r).rematch], ['preliminar', r.editions[38].rival]);
// Todo ataque tiene sus dos alusiones, y ninguna se repite.
const lines = ATTACKS.flatMap((a) => [CALLBACKS[a.id].good, CALLBACKS[a.id].bad]);
assert.equal(new Set(lines).size, ATTACKS.length * 2);

// ------------------------------------------------ 4. faltar, lluvia, declinar y el hueco: cosas distintas, con textos distintos
const invited = (): RapState => offerNext(fight(emptyRap(), 3, 'won').state, 3, env);
const accepted = (): RapState => answerSlot(invited(), 10, true, 3).state;
assert.equal(settleCareer(accepted(), abs(10, 19, 59), { ...env, contact: false }).state.career!.slot!.day, 10, 'la plaza se pierde antes de su hora');
const missed = settleCareer(accepted(), abs(10, 20), env);
assert.deepEqual([careerOf(missed.state).slot, careerOf(missed.state).host], [undefined, { what: 'falta', day: 10 }]);
const stand = stoodIn(10, 'preliminar', careerOf(accepted()).slot!.rival);
assert.ok(missed.mail[0].includes(stand.a) && missed.mail[0].includes(stand.b) && missed.mail[0].includes(`ganó ${stand.winner}`), missed.mail[0]);
assert.ok(!(10 in missed.state.editions), 'faltar se apunta como haber jugado');
// Con lluvia fuerte, la misma plaza pasa a otra fecha y nadie dice que faltaste.
const rainy: CareerEnv = { ...env, rain: (d) => (d === 10 ? 0.9 : 0) };
const wet = settleCareer(accepted(), abs(10, 20), rainy);
assert.deepEqual([careerOf(wet.state).slot!.day, careerOf(wet.state).slot!.kind, careerOf(wet.state).slot!.status, careerOf(wet.state).host!.what], [24, 'preliminar', 'offered', 'lluvia']);
assert.match(wet.mail[0], /No es una falta.*el miércoles 5/);
assert.deepEqual(settleCareer(wet.state, abs(10, 20, 1), rainy), { state: wet.state, mail: [] }, 'repetir el minuto repite el aviso');
// También el principal ganado y con el turno a medias cuando empezó a llover.
{
  const p = answerSlot(offerNext(fight(accepted(), 10, 'won').state, 10, env), 24, true, 10).state;
  const slot = careerOf(p).slot!;
  let b = startBattle(24, [], slot.rival, slot.kind);
  b = answer(b, 0, true);
  const half = settleBattle(p, b).state;
  assert.equal(careerOf(settleCareer(half, abs(24, 20, 45), env).state).slot!.day, 24, 'un turno empezado caduca antes de cerrar');
  const w = settleCareer(half, abs(24, 21), { ...env, rain: (d, h) => (d === 24 && h >= 20 ? 0.9 : 0) }).state;
  assert.deepEqual([careerOf(w).slot!.kind, careerOf(w).slot!.day, w.open], ['principal', 38, undefined], 'la lluvia se lleva la plaza del principal');
  assert.equal(careerOf(settleCareer(half, abs(24, 21), env).state).host!.what, 'falta');
}
// Un salto de semanas lo resuelve todo de una vez, sin duplicar plazas.
const jump = settleCareer(accepted(), abs(60, 12), env);
assert.ok(careerOf(jump.state).slot!.day > 60 && careerOf(jump.state).slot!.status === 'offered');
// Sin contestar caduca sin reproche; declinar o avisar tampoco es faltar.
assert.equal(careerOf(settleCareer(invited(), abs(10, 20), env).state).host!.what, 'debut');
for (const no of [answerSlot(invited(), 10, false, 5), dropSlot(accepted(), 10)]) {
  assert.ok(no.done);
  assert.deepEqual([careerOf(no.state).slot, careerOf(no.state).host!.what, careerOf(no.state).next], [undefined, 'declinada', { kind: 'preliminar', after: 10 }]);
  assert.equal(careerOf(settleCareer(no.state, abs(9, 12), env).state).slot, undefined, 'vuelve a ofrecer la fecha declinada');
  assert.equal(careerOf(settleCareer(no.state, abs(11, 12), env).state).slot!.day, 24);
}
// El hueco: sólo algunas noches de cartel, a quien no tiene plaza; se recuerda aunque se pierda.
const gap = nights.find(gapOn)!;
assert.ok(nights.filter(gapOn).length >= 4 && nights.filter(gapOn).length < nights.length);
assert.ok(canCover(emptyRap(), gap, 10) && !canCover(emptyRap(), gap, DEADLINE.preliminar) && !canCover(accepted(), gap, 10) && !canCover(emptyRap(), gap + 7, 10));
const covered = fight(coverGap(emptyRap(), gap), gap, 'lost').state;
assert.equal(careerOf(covered).host!.what, 'hueco-perdio');
assert.match(greeting(covered, gap + 7)!.text, /cubriste el hueco.*Perdiste/);
// Rechazar, faltar, perder y ganar no se dicen igual.
const words = Object.values(HOST_GREETS);
assert.equal(new Set(words).size, words.length);
assert.equal(new Set([...Object.values(SLOT_LINES.declined), SLOT_LINES.missed, SLOT_LINES.rained, SESSION_LINES.missed, SESSION_LINES.rained, ...Object.values(SESSION_LINES.declined)]).size, 9);

// ------------------------------------------------ 5. dos vías, una plaza; y sin pisar turnos ni otros planes
{
  const inv = invited();
  const phone = answerSlot(inv, 10, true, 4);
  const again = answerSlot(phone.state, 10, true, 4);
  assert.ok(phone.done && !again.done && again.state === phone.state, 'dos respuestas, dos plazas');
  assert.ok(!answerSlot(phone.state, 10, false, 4).done, 'la segunda vía cambia lo contestado');
  assert.ok(!answerSlot(inv, 24, true, 4).done, 'se acepta una fecha que nadie ofreció');
  assert.equal(offerNext(phone.state, 5, env), phone.state, 'con una plaza viva se ofrece otra');
  assert.equal(proposeSession(proposeSession(inv, 24, 'Tiza', env), 24, 'Nudo', env).career!.session!.partner, 'Tiza');
}
const busy = (days: number[]): CareerEnv => ({ ...env, free: (d) => !days.includes(d) });
assert.equal(careerOf(offerNext(fight(emptyRap(), 3, 'won').state, 3, busy([10]))).slot!.day, 24, 'propone una fecha con turno');
assert.equal(careerOf(settleCareer(accepted(), abs(10, 20), { ...busy([24]), rain: rainy.rain }).state).slot!.day, 38);
// El móvil: una pregunta al día siguiente, un recordatorio ese día, y nada sin su número.
{
  const inv = invited();
  assert.deepEqual(settleCareer(inv, abs(3, 21), env).mail, []);
  const ask = settleCareer(inv, abs(4, 10), env);
  assert.deepEqual(ask.mail, [slotOffer(careerOf(inv).slot!, 4)]);
  assert.deepEqual(settleCareer(reload(ask.state), abs(4, 11), env).mail, [], 'pregunta dos veces lo mismo');
  const remind = settleCareer(answerSlot(ask.state, 10, true, 4).state, abs(10, 10), env);
  assert.match(remind.mail[0], /^Hoy es la preliminar: contra .*Parque del Olmo.*19:00 y las 20:00/);
  assert.deepEqual(settleCareer(remind.state, abs(10, 11), env).mail, []);
  assert.deepEqual(settleCareer(inv, abs(4, 10), { ...env, contact: false }).mail, []);
}

// ------------------------------------------------ 6. la misma cara siempre, y nadie en el corro y en su trabajo a la vez
const act = STREET_ACTS.find((a) => a.id === RAP.act)!;
const crew = act.crew!;
for (const x of crew.cast) {
  assert.equal(getNpc(x.npc).name, x.label.split(',')[0]);
  // Quien además tenga rutina (Vela, las noches de la Órbita) está fuera del barrio cualquier tarde de corro.
  const other = CHARACTERS.find((c) => c.npc === x.npc);
  for (let day = 3; other && day < 200; day += 7) for (let h = 17; h < 23; h++) assert.ok(whereabouts(other, abs(day, h)).inside, `${x.npc} está dos veces el día ${day}`);
}
forceWeather({ rain: 0, cloud: 0, celsius: 20, wet: 0 });
const loc = getLocation('district');
for (const [i, day] of [10, 17, 24, 38].entries()) {
  const life = new StreetLife(loc, streetProfileFor(loc.id)!, seededRng(i));
  const lead = RAP_CAST.indexOf(RIVALS[i % 3]);
  life.lead = lead;
  life.populate({ day, hour: 19, minute: 20 }, { tx: 41, ty: 57 });
  const crowd = life.agents.filter((a) => a.gig?.def === act);
  const named = crowd.filter((a) => a.npc).map((a) => a.npc!);
  assert.deepEqual([...named].sort(), (isCartel(day) ? crew.cast : crew.cast.filter((x) => named.includes(x.npc))).map((x) => x.npc).sort(), `día ${day}: ${named}`);
  assert.equal(named.length, isCartel(day) ? 4 : 3);
  assert.equal(new Set(named).size, named.length, 'alguien repetido en el corro');
  assert.ok(named.includes(crew.cast[lead].npc), 'no está quien le toca al jugador');
  assert.equal(new Set(life.agents.map((a) => a.look)).size, life.agents.length);
  for (const a of crowd) for (let t = abs(day, 19, 20); t < abs(day, 21); t += 15) assert.ok(a.npc || !workingAt(IDENTITIES[a.look].work, t), `${a.look} está en el corro y en ${IDENTITIES[a.look].work}`);
}
forceWeather(null);

// ------------------------------------------------ 7. guardar: anterior, dañado y acotado
const old = { v: 1 as const, editions: { 10: { rival: 'Tiza', hits: 2, won: true } }, cheered: 10 };
assert.deepEqual(parseRapSave(old), old, 'una partida anterior gana o pierde algo');
assert.deepEqual(settleCareer(parseRapSave(old), abs(30, 12), env), { state: old, mail: [] });
const c = careerOf(s);
assert.deepEqual(parseCareer(JSON.parse(JSON.stringify(c))), c);
for (const bad of [null, 4, [], { slot: { ...first, day: 3 } }, { slot: { ...first, rival: 'Vela' } }, { slot: { ...first, status: 'jugada' } }, { next: { kind: 'final', after: 3 } }, { rivals: { Tiza: { ...m, attack: 'tren' } } }, { rivals: { Vela: m } }, { rivals: { [foe]: { ...m, reply: 7 } } }, { host: { what: 'rey', day: 3 } }, { session: { ...session, partner: 'Otro' } }, { finals: ['cordon:2', 'nada:0', 5] }]) {
  assert.equal(parseCareer(bad), undefined, `se cuela ${JSON.stringify(bad)}`);
}
assert.deepEqual(parseCareer({ ...c, host: { what: 'rey', day: 3 } }), (({ host: _, ...rest }) => rest)(c), 'un trozo roto se lleva lo demás');
// Tres años de miércoles: el guardado no crece.
let long = emptyRap();
let day = 0;
for (let n = 0; n < 60; n++) {
  day = WEDS[0] + n * 7;
  long = settleCareer(long, abs(day, 12), env).state;
  const slot = careerOf(long).slot;
  if (slot?.day === day && slot.status === 'offered') long = answerSlot(long, day, true, day).state;
  long = fight(long, day, n % 2 ? 'won' : 'lost').state;
}
const size = JSON.stringify(long).length;
assert.ok(Object.keys(long.editions).length === 12 && careerOf(long).finals.length <= 12 && Object.keys(careerOf(long).rivals).length <= 3 && size < 3_500, `${size} caracteres`);
assert.ok(new Set(Object.keys(HOST_GREETS)).has('lluvia' satisfies HostWhat));
void markOf;
void ({} as SlotKind);

console.log(`check-cartel: ${nights.length} carteleras en 52 semanas, completas sin el jugador; debut 3 → preliminar 10 → principal 24 → sesión ${session.day}; revancha con alusión real; lluvia, falta, no y hueco distintos; una plaza por dos vías; ${size} caracteres tras 60 semanas`);
