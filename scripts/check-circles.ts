// A quién conoces (data/circles.ts, systems/Circles, historia de Sara, NpcAging.outingStatus): a quién se le abre cada
// oportunidad y por qué, qué pasa al rehusar o faltar, y los dos que quedan sin el jugador. Falla si algo no se cumple.
import assert from 'node:assert/strict';
import { CIRCLES, INTRO, PAIR_PLANS } from '../src/data/circles.ts';
import { CHARACTERS } from '../src/data/characters.ts';
import { STORIES } from '../src/data/saraStory.ts';
import { getNpc } from '../src/data/npcs.ts';
import { commitments } from '../src/systems/Agenda.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { outingOn, rainyDay, routineFor, whereabouts } from '../src/systems/Characters.ts';
import {
  answerReserve, cancelReserve, emptyCircles, factsOf, FACT_DAYS, forgive, greetText, nightLine, offerText, parseCircles, reserveDate, reserveToday,
  settleNights, settleReserve, type CirclesEnv, type CirclesState,
} from '../src/systems/Circles.ts';
import { findPoint } from '../src/systems/Navigation.ts';
import { AGING_NPCS, forcedFor, outingStatus, type NpcLifeState } from '../src/systems/NpcAging.ts';
import { answer, emptyRap, settleBattle, startBattle, type RapState } from '../src/systems/Rap.ts';
import { rapDates } from '../src/systems/RapCareer.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import { SaveSystem } from '../src/systems/SaveSystem.ts';
import { createSocialProfile, type SocialProfile } from '../src/systems/Social.ts';
import { EXCLUDED_NPCS } from '../src/systems/SocialGraph.ts';
import { chooseBeat, createStory, dayStart, keepTalk, minuteOf, offerBeat, phoneStory, type NamedStory, type StoryNow } from '../src/systems/Story.ts';

const abs = (day: number, hour: number, minute = 0): number => (day - 1) * 1440 + hour * 60 + minute;
const dry = (): number => 0;
const env = (rap: RapState, o: Partial<CirclesEnv> = {}): CirclesEnv => ({ rap, contact: true, trust: 4, free: () => true, rain: dry, ...o });
/** Un turno acabado ese día, con el motor real. */
function played(day: number, s: RapState = emptyRap()): RapState {
  let b = startBattle(day);
  for (let i = 0; i < 4; i++) b = answer(b, 0, true);
  return settleBattle(s, b).state;
}
const W = 10; // miércoles
const NEXT = 17;

// 0 · Los datos: dos contactos o más que existen, un punto que existe, dos hechos y una oportunidad.
for (const c of Object.values(CIRCLES)) {
  assert.ok(c.contacts.length >= 2 && new Set(c.contacts).size === c.contacts.length);
  for (const n of c.contacts) assert.equal(getNpc(n).id, n);
  assert.ok(findPoint(c.point), c.point);
  assert.equal(c.facts.length, 2);
}
assert.ok(STORIES.sara.plans[CIRCLES.nocturno.opportunity]?.talk, 'la oportunidad nocturna no se puede jugar');

// A · Igual dinero, distinto historial.
const start = newGameState(BASE_DRAFT);
const none = settleReserve(emptyCircles(), abs(W + 1, 12), env(start.rap ?? emptyRap()));
assert.deepEqual(none, { state: emptyCircles(), mail: [] }, 'sin haber ido, Vela ofrece algo');
const rap = played(W);
const got = settleReserve(emptyCircles(), abs(W + 1, 12), env(rap));
assert.deepEqual(got.state.reserve, { day: NEXT, status: 'offered', made: W + 1, asked: true });
assert.match(got.mail[0], /el miércoles \d+ cogiste turno.*de 19:00 a 20:50/, got.mail[0]);
assert.match(settleReserve(emptyCircles(), abs(W + 1, 12), env({ ...emptyRap(), cheered: W })).mail[0], /animaste al corro/);
assert.deepEqual(settleReserve(got.state, abs(W + 1, 12, 1), env(rap)), { state: got.state, mail: [] }, 'repite el mensaje');
// El mismo día no; sin confianza, sin número o con el hecho ya viejo, tampoco.
for (const [now, e] of [[abs(W, 21, 30), env(rap)], [abs(W + 1, 12), env(rap, { trust: 0 })], [abs(W + 1, 12), env(rap, { contact: false })], [abs(W + FACT_DAYS + 1, 12), env(rap)]] as const) {
  assert.equal(settleReserve(emptyCircles(), now, e).state.reserve, undefined);
}
// Sara: la misma relación en las dos; sólo a quien ya salió con ella a la Órbita le presenta a Ángel.
const friend = (): SocialProfile => ({ ...createSocialProfile(), contactExchanged: true, encounters: 5, friendship: 45, trust: 30 });
const base = (): NamedStory => ({ ...createStory(STORIES.sara), flags: { sara_met: 1, sara_friend: 1 }, dayDone: 1 });
const went = (): NamedStory => ({ ...base(), decisions: { 'salir-fiesta-charla': 'bailar' } });
const at = (day: number, hhmm: string, life?: NpcLifeState): StoryNow => ({ day, minute: minuteOf(hhmm), sheFree: () => true, booked: () => false, comes: (_n, d) => outingStatus('noche-orbita', d, life) === 'kept' });
const only = { ...STORIES.sara, beats: STORIES.sara.beats.filter((b) => b.id === INTRO.plan) };
const eve = Array.from({ length: 120 }, (_, i) => i + 8).find((d) => outingStatus('noche-orbita', d + 1, undefined) === 'kept')!;
let offers = 0;
for (let d = 8; d < 120; d++) {
  assert.equal(phoneStory(base(), only, friend(), at(d, '12:00'), d), null, `día ${d}: invita a quien no fue`);
  const sent = phoneStory(went(), only, friend(), at(d, '12:00'), d);
  assert.equal(!!sent, outingStatus('noche-orbita', d + 1, undefined) === 'kept', `día ${d}: invita a una noche en que Ángel no va, o se calla`);
  offers += sent ? 1 : 0;
}
assert.ok(offers > 10);
const sent = phoneStory(went(), only, friend(), at(eve, '12:00'), eve)!;
assert.match(sent.text, /Como ya saliste conmigo a Órbita/);
// Con todo lo demás que puede escribir (la visita a casa, sus salidas), la víspera manda ésta.
const arc = { sara_tarde: 1, sara_lookbook_asked: 1, sara_presentation_asked: 1, sara_arc_done: 1 };
assert.equal(phoneStory({ ...went(), flags: { ...went().flags, ...arc } }, STORIES.sara, friend(), { ...at(eve, '12:00'), home: 'flat' }, eve)?.story.offer?.beat, INTRO.plan);
const beat = offerBeat(sent.story, STORIES.sara, at(eve, '12:05'), eve)!;
const yes = chooseBeat(sent.story, sent.profile, STORIES.sara, beat, 0, at(eve, '12:05'));
assert.deepEqual(yes.story.plan, { id: INTRO.plan, day: eve + 1, status: 'pending' });
// Los tres están en la barra a esa hora.
const night = abs(eve + 1, 23, 10);
const angel = CHARACTERS.find((c) => c.npc === 'angel')!;
const vela = CHARACTERS.find((c) => c.npc === 'vela')!;
const sara = CHARACTERS.find((c) => c.npc === 'sara')!;
const saraAt = whereabouts(sara, night, (d) => routineFor(sara, d, { forced: yes.story.routines[String(d)] }));
assert.deepEqual([saraAt, whereabouts(angel, night), whereabouts(vela, night)].map((w) => [w.location, w.moving, w.stop.point]), [['club', false, 'CLUB_BAR_02'], ['club', false, 'CLUB_BAR_04'], ['club', false, 'CLUB_BAR_05']]);
STORIES.sara.plans[INTRO.plan].talk!.choices.forEach((_, i) => {
  const kept = keepTalk(yes.story, yes.profile, STORIES.sara, at(eve + 1, '23:10'), i)!;
  assert.ok('sara_noche' in kept.story.flags);
  assert.deepEqual(factsOf('nocturno', emptyRap(), { sara: kept.story }).map((f) => f.id), CIRCLES.nocturno.facts);
  assert.equal(phoneStory({ ...kept.story, beats: {} }, only, friend(), at(eve, '12:00'), eve), null, 'se lo presenta dos veces');
});
// Rehusar no es faltar; faltar se arregla con su historia de siempre y entonces vuelve a invitar.
const no = chooseBeat(sent.story, sent.profile, STORIES.sara, beat, 1, at(eve, '12:05'));
assert.ok(!('sara_conflict' in no.story.flags) && no.story.plan === null);
assert.deepEqual(no.profile, sent.profile);
const stood = dayStart(yes.story, yes.profile, STORIES.sara, { day: eve + 2, rainy: false, pick: () => 'x' });
assert.ok('sara_conflict' in stood.story.flags && stood.profile.trust < yes.profile.trust);
assert.ok(STORIES.sara.beats.some((b) => b.id === 'reconciliar'));
const { sara_conflict: _c, ...peace } = stood.story.flags;
assert.ok(phoneStory({ ...stood.story, flags: peace, beats: {} }, only, friend(), at(eve, '12:00'), eve), 'hechas las paces, no vuelve a invitar');

// B · Los dos a la vez, y una falta en uno no toca el otro.
const accepted = answerReserve(got.state, true, W + 1);
assert.match(accepted.reply, /Guardado: el miércoles/);
assert.equal(answerReserve(accepted.state, false, W + 1).state, accepted.state, 'contestar dos veces');
assert.equal(factsOf('underground', rap, {}).length, 1);
assert.equal(factsOf('nocturno', rap, { sara: went() }).length, 1);
const saraBefore = JSON.stringify(went());
const missed = settleReserve(accepted.state, abs(NEXT, 20, 50), env(rap));
assert.equal(missed.delta, 'missed');
assert.equal(missed.state.missed, NEXT);
assert.match(missed.mail[0], /no viniste ni avisaste/);
assert.equal(JSON.stringify(went()), saraBefore);
assert.ok(phoneStory(went(), only, friend(), at(eve, '12:00'), eve), 'el plantón a Vela cierra el nocturno');
const again = settleReserve(accepted.state, abs(W + 2, 12), env(rap));
assert.equal(again.state.reserve?.status, 'accepted', 'el turno guardado cambia solo');
// El plantón a Sara no toca lo de Vela: sus reglas no leen su historia (sólo rap y lo suyo).
assert.deepEqual(factsOf('underground', rap, { sara: stood.story }), factsOf('underground', rap, {}));
// Plantón: ni otro turno ni otro castigo hasta pedir perdón; después, sí.
for (const d of [NEXT, NEXT + 1, NEXT + 9]) assert.deepEqual(settleReserve(missed.state, abs(d, 21), env(rap)), { state: missed.state, mail: [] });
const sorry = forgive(missed.state, NEXT + 7);
assert.equal(sorry.delta, 'sorry');
assert.equal(forgive(sorry.state, NEXT + 7).delta, undefined, 'pide perdón dos veces');
assert.equal(settleReserve(sorry.state, abs(NEXT + 8, 12), env(rap)).state.reserve?.day, NEXT + 14);
// Rehusar y anular con tiempo: gratis; el mismo día, un poco; ninguno es plantón.
const declined = answerReserve(got.state, false, W + 1);
assert.ok(declined.delta === undefined && declined.state.missed === undefined && !declined.state.reserve);
assert.equal(settleReserve(declined.state, abs(NEXT, 12), env(rap)).state.reserve, undefined, 'insiste antes de esa edición');
assert.equal(settleReserve(declined.state, abs(NEXT + 1, 12), env(rap)).state.reserve?.day, NEXT + 7);
assert.equal(cancelReserve(accepted.state, NEXT - 1).delta, undefined);
assert.equal(cancelReserve(accepted.state, NEXT).delta, 'late');
// Ir: la noche se saluda con el hecho, se cumple una vez, y un turno a medias también cuenta.
assert.ok(reserveToday(accepted.state, NEXT) && !reserveToday(got.state, NEXT));
assert.match(greetText(accepted.state.reserve!, rap), /cogiste turno/);
const kept = settleReserve(accepted.state, abs(NEXT, 19, 40), env(played(NEXT, rap)));
assert.equal(kept.delta, 'kept');
assert.equal(settleReserve(kept.state, abs(NEXT, 19, 41), env(played(NEXT, rap))).delta, undefined, 'paga dos veces');
assert.equal(settleReserve(accepted.state, abs(NEXT, 21), env({ ...rap, open: { day: NEXT, turns: [] } })).delta, 'kept');
// La lluvia no es falta: pasa a otra edición y dice por qué. Sin contestar, tampoco.
const wet = settleReserve(accepted.state, abs(NEXT, 20, 50), env(rap, { rain: () => 1 }));
assert.ok(wet.delta === undefined && wet.state.missed === undefined && wet.state.reserve?.day === NEXT + 7 && /lluvia/.test(wet.mail[0]));
assert.match(offerText(wet.state.reserve!, rap, NEXT), /lluvia/);
const silent = settleReserve(got.state, abs(NEXT, 20, 50), env(rap));
assert.ok(silent.delta === undefined && silent.state.missed === undefined);
// Recordatorio el mismo día, una vez, y agenda.
const remind = settleReserve(accepted.state, abs(NEXT, 10), env(rap));
assert.match(remind.mail[0], /Hoy tienes turno guardado/);
assert.equal(settleReserve(remind.state, abs(NEXT, 11), env(rap)).mail.length, 0);
const agenda = commitments({ now: abs(NEXT, 9), job: null, study: start.study!, household: start.household!, phone: start.phone!, stories: {}, tickets: [], rap, circles: accepted.state });
assert.equal(agenda.filter(({ key }) => key === `rap:turno:${NEXT}`).length, 1);
assert.deepEqual(rapDates(rap), []);
assert.equal(reserveDate(got.state), null, 'lo que no has aceptado está en la agenda');

// C · La pareja: ni protegidos, ni duplicados; llega o cancela por un motivo real, y lo cuenta una vez.
for (const p of PAIR_PLANS) for (const n of p.npcs) {
  assert.ok(!EXCLUDED_NPCS.has(n), `${n} está protegido`);
  assert.equal(CHARACTERS.filter((c) => c.npc === n).length, 1);
}
const seen = { kept: 0, lluvia: 0, none: 0 };
for (let d = 1; d <= 400; d++) {
  const status = outingStatus('noche-orbita', d, undefined);
  seen[(status ?? 'none') as keyof typeof seen]++;
  for (const c of [angel, vela]) assert.equal(routineFor(c, d, { rainy: rainyDay(d) }).outing === 'noche-orbita', status === 'kept', `día ${d}: ${c.npc}`);
  if (status) assert.ok([3, 5].includes(weekIndex(d)));
  // Los miércoles Vela está en el corro: su rutina la tiene fuera del barrio.
  if (weekIndex(d) === 2) for (let m = 17; m < 23; m++) assert.ok(whereabouts(vela, abs(d, m)).inside, `día ${d}: dos Velas`);
}
assert.ok(seen.kept > 20 && seen.lluvia > 0, JSON.stringify(seen));
// A Ángel le cambian el turno, se jubila o se retira: Vela no va sola.
const thu = Array.from({ length: 200 }, (_, i) => i + 1).find((d) => weekIndex(d) === 3 && outingOn('noche-orbita', d) === 'kept')!;
const life = (x: object): NpcLifeState => ({ v: 1, npcs: { angel: { age: 27, applied: [], ...x } } });
assert.ok(AGING_NPCS.includes('angel'));
for (const [x, status] of [[{ turno: 'angel-semana' }, 'turno'], [{ retired: true }, null], [{ withdrawn: true }, null]] as const) {
  const l = life(x);
  assert.equal(outingStatus('noche-orbita', thu, l), status);
  const r = routineFor(vela, thu, { forced: forcedFor('vela', thu, { npcLife: l }) });
  assert.ok(!r.outing, `${status}: Vela va sola`);
}
assert.equal(forcedFor('vela', thu, { npcLife: life({}) }), undefined);
assert.equal(phoneStory(went(), only, friend(), at(thu - 1, '12:00', life({ turno: 'angel-semana' })), thu - 1), null, 'Sara promete a un Ángel que no va');
// Noches: una vez cada una, igual minuto a minuto que de un salto, con tope.
let steps: CirclesState = emptyCircles();
for (let d = 1; d <= 60; d++) steps = settleNights(steps, d, undefined);
const jump = settleNights(settleNights(emptyCircles(), 58, undefined), 60, undefined);
assert.equal(settleNights(steps, 60, undefined), steps, 'repasa dos veces');
assert.deepEqual(jump.nights.at(-1), steps.nights.at(-1));
assert.ok(steps.nights.length <= 4 && steps.nights.every((n) => n.day < 60));
assert.equal(new Set(steps.nights.map((n) => n.day)).size, steps.nights.length);
const last = steps.nights.at(-1)!;
for (const n of ['angel', 'vela']) {
  assert.equal(nightLine(steps, n, last.day), null, 'cuenta la noche antes de que acabe');
  const said = nightLine(steps, n, last.day + 1)!;
  assert.match(said.line, /^Anoche/);
  assert.equal(nightLine(said.state, n, last.day + 1), null, 'lo cuenta dos veces');
  assert.equal(nightLine(steps, n, last.day + 8), null, 'cuenta algo de hace más de una semana');
}
assert.equal(nightLine(steps, 'sara', last.day + 1), null);
const rainy: CirclesState = { ...emptyCircles(), nights: [{ day: 4, outing: 'noche-orbita', status: 'lluvia' }] };
assert.match(nightLine(rainy, 'angel', 6)!.line, /^El jueves \d+ iba a salir con Vela, pero con la que caía/);

// Guardado: anterior, a mitad, dañado y ediciones de más.
{
  const mem = new Map<string, string>();
  const save = new SaveSystem({ read: (k) => mem.get(k) ?? null, write: (k, v) => void mem.set(k, v), remove: (k) => void mem.delete(k) });
  assert.ok(save.save(start));
  assert.equal(save.load()!.circles, undefined, 'una partida anterior gana la clave');
  const mid: CirclesState = { ...accepted.state, nights: [{ day: 4, outing: 'noche-orbita', status: 'kept' }], nightDay: W, told: { angel: 4 } };
  assert.ok(save.save({ ...start, day: W + 1, hour: 12, minute: 0, rap, circles: mid }));
  assert.deepEqual(save.load()!.circles, mid);
}
assert.deepEqual(settleReserve(emptyCircles(), abs(20, 12), env({ ...emptyRap(), editions: { 17: { rival: 'Tiza', hits: 2, won: true } } })).state.reserve?.day, 24, 'una partida de antes, con su edición, no abre nada');
for (const bad of [null, 7, [], 'x', { reserve: { day: 18, status: 'accepted', made: 11 } }, { reserve: { day: NEXT, status: 'jugado', made: 11 } }, { reserve: { day: 1e9, status: 'offered', made: 11 } }, { nightDay: 1e9, after: 1e9, missed: -3 }, { nights: [{ day: 4, outing: 'otra', status: 'kept' }, { day: 4, outing: 'noche-orbita', status: 'x' }, 3] }, { told: { sara: 4, __proto__: { angel: 3 }, vela: 'x' } }]) {
  assert.deepEqual(parseCircles(bad, 12), emptyCircles(), JSON.stringify(bad));
}
let long: RapState = emptyRap();
for (let k = 0; k < 60; k++) long = played(W + 7 * k, long);
const end = W + 7 * 59;
assert.equal(Object.keys(long.editions).length, 12);
assert.equal(settleReserve(emptyCircles(), abs(end + 1, 12), env(long)).state.reserve?.day, end + 7, 'el tope de ediciones borra el hecho');

console.log(`check-circles: OK · Ángel y Vela en 400 días: ${seen.kept} noches, ${seen.lluvia} anuladas por lluvia · ${offers} noches con invitación de Sara a quien fue, 0 a quien no`);
