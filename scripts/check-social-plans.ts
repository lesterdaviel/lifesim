// FUN-08 · Planes espontáneos (data/socialPlans.ts sobre systems/Story.ts): invitación, respuestas, encuentro, final y
// recuerdo, con las mismas funciones que usa WorldScene y un reloj de prueba. Falla si algo no se cumple.
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.ts';
import { STORIES } from '../src/data/saraStory.ts';
import { PREFIX, QUIET, SOCIAL_PLANS, type SocialPlan } from '../src/data/socialPlans.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { tripsOf } from '../src/systems/Characters.ts';
import { createPhone, phoneOptions } from '../src/systems/Phone.ts';
import { upcoming } from '../src/systems/PopUps.ts';
import { createSocialProfile, relationshipState, type SocialProfile } from '../src/systems/Social.ts';
import {
  chooseBeat, createStory, dayStart, keepTalk, minuteOf, offerBeat, openerFor, parseStory, phoneStory, talkNow,
  type NamedStory, type StoryDef, type StoryNow,
} from '../src/systems/Story.ts';

const DAY = 24 * 60;
const FLAGS: Record<string, { met: string; friend: string; conflict: string }> = {
  sara: { met: 'sara_met', friend: 'sara_friend', conflict: 'sara_conflict' },
  ada: { met: 'ada_met', friend: 'ada_friend', conflict: 'ada_conflict' },
  amaia: { met: 'amaia_met', friend: 'amaia_friend', conflict: 'amaia_conflict' },
};
const id = (p: SocialPlan): string => `${PREFIX}${p.id}`;
/** Sólo sus invitaciones de salida: así ningún hito de su arco se adelanta en la prueba (el motor es el mismo). */
const only = (def: StoryDef): StoryDef => ({ ...def, beats: def.beats.filter((b) => b.id.startsWith(PREFIX)) });
const at = (day: number, hhmm: string, o: { busy?: number[]; booked?: number[] } = {}): StoryNow => ({
  day, minute: minuteOf(hhmm),
  sheFree: (_npc, d) => !(o.busy ?? []).includes(d),
  booked: (_npc, d) => (o.booked ?? []).includes(d),
});
const friend = (): SocialProfile => ({ ...createSocialProfile(), contactExchanged: true, encounters: 4, friendship: 40, trust: 25 });
const acquaintance = (): SocialProfile => ({ ...createSocialProfile(), contactExchanged: true, encounters: 2, friendship: 10, trust: 10 });
const story = (npc: string): NamedStory => ({ ...createStory(STORIES[npc]), flags: { [FLAGS[npc].met]: 1, [FLAGS[npc].friend]: 1 }, dayDone: 1 });
const canDay = (p: SocialPlan, d: number): boolean => p.days.includes(weekIndex(d)) && (p.on?.(d) ?? true);

/** El primer día (≥ 2) en que esa salida, y sólo ella, se propone por el móvil. */
function inviteDay(p: SocialPlan): { day: number; sent: NonNullable<ReturnType<typeof phoneStory>> } {
  const def = { ...only(STORIES[p.npc]), beats: only(STORIES[p.npc]).beats.filter((b) => b.id === id(p)) };
  for (let d = 2; d < 200; d++) {
    const sent = phoneStory(story(p.npc), def, friend(), at(d, '12:00'), d);
    if (sent) return { day: d, sent };
  }
  throw new Error(`${p.id}: nunca se propone`);
}
let blocks = 0;

// A · El catálogo: seis salidas sobre tres historias, cada una con su plan con charla, su rutina y una decisión real.
{
  assert.deepEqual(SOCIAL_PLANS.map((p) => p.id).sort(), ['cafe', 'compras', 'entrenar', 'fiesta', 'mercadillo', 'partido']);
  for (const p of SOCIAL_PLANS) {
    const def = STORIES[p.npc];
    const plan = def.plans[id(p)];
    assert.ok(plan?.talk, `${p.id}: sin plan con charla`);
    assert.ok(plan.talk.choices.length >= 3, `${p.id}: la charla no da a elegir`);
    // Cada respuesta deja algo distinto que recordar.
    assert.equal(new Set(plan.talk.choices.map((c) => JSON.stringify(c.then.decision))).size, plan.talk.choices.length);
    const routine = CHARACTERS.find((c) => c.npc === p.npc)!.routines.find((r) => r.id === plan.routine);
    assert.ok(routine?.story, `${p.id}: sin rutina de historia`);
    // Está en el sitio a su hora y no se va hasta que acaba la franja de llegada (aunque viva lejos).
    const trips = tripsOf(routine);
    const i = trips.findIndex((t) => t.stop.point === p.point);
    assert.ok(i >= 0 && trips[i].arrive % DAY <= minuteOf(p.from), `${p.id}: no llega a ${p.from}`);
    const next = trips[(i + 1) % trips.length];
    const leaves = ((next.arrive - next.travel) % DAY + DAY) % DAY;
    assert.ok((leaves - minuteOf(p.until) + DAY) % DAY < 12 * 60, `${p.id}: se va a las ${leaves} antes de ${p.until}`);
    if (p.alt) assert.equal(SOCIAL_PLANS.find((x) => x.id === p.alt)?.npc, p.npc, `${p.id}: la alternativa es de otra persona`);
  }
  blocks++;
}

// B · La invitación: según la relación, su horario, el tuyo, los enfados y los planes que ya hay.
for (const p of SOCIAL_PLANS) {
  const def = { ...only(STORIES[p.npc]), beats: only(STORIES[p.npc]).beats.filter((b) => b.id === id(p)) };
  const { day, sent } = inviteDay(p);
  assert.ok(canDay(p, day + 1), `${p.id}: propone para un día en que no se hace`);
  assert.equal(sent.story.offer?.beat, id(p));
  assert.equal(sent.story.offer?.planDay, day + 1, `${p.id}: no es para mañana`);
  assert.match(sent.text, /mañana/, `${p.id}: «${sent.text}»`);
  // Ella ocupada mañana, o tú ya has quedado con otra persona a esa hora: no lo propone.
  assert.equal(phoneStory(story(p.npc), def, friend(), at(day, '12:00', { busy: [day + 1] }), day), null, `${p.id}: propone con ella ocupada`);
  assert.equal(phoneStory(story(p.npc), def, friend(), at(day, '12:00', { booked: [day + 1] }), day), null, `${p.id}: pisa otro plan tuyo`);
  // Enfadada, con otro plan pendiente, o antes de las diez: no.
  const angry = { ...story(p.npc), flags: { ...story(p.npc).flags, [FLAGS[p.npc].conflict]: 1 } };
  assert.equal(phoneStory(angry, def, friend(), at(day, '12:00'), day), null, `${p.id}: propone enfadada`);
  const busy: NamedStory = { ...story(p.npc), plan: { id: id(p), day: day + 3, status: 'pending' } };
  assert.equal(phoneStory(busy, def, friend(), at(day, '12:00'), day), null, `${p.id}: propone con otro plan`);
  assert.equal(phoneStory(story(p.npc), def, friend(), at(day, '09:30'), day), null, `${p.id}: escribe antes de las diez`);
  // La relación: las de amigos, no a quien sólo conoce de vista.
  const low = phoneStory(story(p.npc), def, acquaintance(), at(day, '12:00'), day);
  assert.equal(relationshipState(acquaintance()), 'ACQUAINTANCE');
  assert.equal(!!low, p.minState === 'ACQUAINTANCE', `${p.id}: minState ${p.minState}`);
  blocks++;
}

// C · Espaciadas: tras proponer una, ninguna otra de esa persona en QUIET días.
{
  const def = only(STORIES.sara);
  const sent = inviteDay(SOCIAL_PLANS.find((p) => p.id === 'compras')!);
  const after = { ...sent.sent.story, offer: null };
  for (let d = sent.day + 1; d < sent.day + QUIET; d++) assert.equal(phoneStory(after, def, friend(), at(d, '12:00'), d), null, `día ${d}: otra invitación demasiado pronto`);
  let again = false;
  for (let d = sent.day + QUIET; d < sent.day + QUIET + 30 && !again; d++) again = !!phoneStory(after, def, friend(), at(d, '12:00'), d);
  assert.ok(again, 'pasados QUIET días vuelve a proponer');
  blocks++;
}

// D · Las respuestas, iguales en persona y en el móvil.
for (const p of SOCIAL_PLANS) {
  const def = STORIES[p.npc];
  const { day, sent } = inviteDay(p);
  const now = at(day, '12:05');
  const beat = offerBeat(sent.story, def, now, day)!;
  const labels = beat.choices!.map((c) => c.label);
  assert.equal(labels.length, p.alt ? 4 : 3, `${p.id}: respuestas ${labels.join(' / ')}`);
  // En el móvil, los mismos botones (WorldScene: aceptar, aplazar, otra cosa, no) y despedirse.
  const offer = p.alt ? { accept: labels[0], later: labels[1], alt: labels[2], decline: labels[3] } : { accept: labels[0], later: labels[1], decline: labels[2] };
  const opts = phoneOptions(createPhone(), p.npc, friend(), 0, offer);
  assert.deepEqual(opts.map((o) => o.id), [...(p.alt ? ['accept-invite', 'later-invite', 'alt-invite'] : ['accept-invite', 'later-invite']), 'decline-invite', 'bye']);
  assert.deepEqual(opts.slice(0, -1).map((o) => o.label), labels);

  // Aceptar: mañana, una vez; sin puntos por aceptar.
  const yes = chooseBeat(sent.story, friend(), def, beat, 0, now);
  assert.deepEqual(yes.story.plan, { id: id(p), day: day + 1, status: 'pending' });
  assert.equal(yes.story.routines[String(day + 1)], def.plans[id(p)].routine);
  assert.deepEqual(yes.profile, friend());
  assert.equal(chooseBeat(yes.story, yes.profile, def, beat, 0, now).story, yes.story, 'contestar dos veces no cambia nada');

  // Aplazar: el primer día posible desde pasado mañana (el mercadillo, cuando vuelve a montarse).
  const later = chooseBeat(sent.story, friend(), def, beat, 1, now);
  if (later.story.plan) {
    assert.ok(later.story.plan.day >= day + 2 && canDay(p, later.story.plan.day), `${p.id}: aplazado a ${later.story.plan.day}`);
  } else {
    assert.deepEqual(later.reply, ['Ese día no me cuadra. ¿Otro?']);
    assert.ok(later.story.offer, 'si no cuadra, la propuesta sigue abierta');
  }
  // Aplazar a un día en que ella no puede: lo dice y la propuesta sigue abierta.
  const laterDay = beat.choices![1].plan!.day;
  const blocked = chooseBeat(sent.story, friend(), def, beat, 1, at(day, '12:05', { busy: [laterDay] }));
  assert.equal(blocked.story, sent.story);

  // Otra salida suya en su lugar.
  if (p.alt) {
    const alt = chooseBeat(sent.story, friend(), def, beat, 2, now);
    const altPlan = SOCIAL_PLANS.find((x) => x.id === p.alt)!;
    if (alt.story.plan) {
      assert.equal(alt.story.plan.id, id(altPlan));
      assert.ok(canDay(altPlan, alt.story.plan.day), `${p.id}: alternativa en un día imposible`);
    } else assert.ok(alt.story.offer, 'alternativa imposible: sigue abierta');
  }

  // Decir que no: sin plantón ni castigo; su ánimo, apenas.
  const no = chooseBeat(sent.story, friend(), def, beat, labels.length - 1, now);
  assert.equal(no.story.plan, null);
  assert.equal(no.story.offer, null);
  assert.deepEqual(no.profile, friend(), `${p.id}: decir que no toca la relación`);
  assert.ok(sent.story.mood - no.story.mood <= 1, `${p.id}: decir que no baja el ánimo de más`);
  assert.ok(!(FLAGS[p.npc].conflict in no.story.flags));
  // Se olvida al día siguiente sin contestar (ttl 0).
  assert.equal(offerBeat(sent.story, def, at(day + 1, '12:00'), day + 1), null);
  blocks++;
}

// E · El encuentro, el final y el recuerdo: todo el ciclo con cada salida y cada respuesta de la charla.
for (const p of SOCIAL_PLANS) {
  const def = STORIES[p.npc];
  const { day, sent } = inviteDay(p);
  const accepted = chooseBeat(sent.story, friend(), def, offerBeat(sent.story, def, at(day, '12:05'), day)!, 0, at(day, '12:05'));
  const planDay = day + 1;
  // Guardar y cargar la partida no pierde el plan.
  const loaded = parseStory(JSON.parse(JSON.stringify(accepted.story)), def.baseMood);
  assert.deepEqual(loaded.plan, accepted.story.plan);
  assert.equal(talkNow(loaded, def, at(planDay, p.from)) !== null, true, `${p.id}: sin charla a su hora`);
  assert.equal(talkNow(loaded, def, at(planDay, p.until)), null, `${p.id}: charla fuera de hora`);
  p.talk.choices.forEach((c, i) => {
    const kept = keepTalk(loaded, accepted.profile, def, at(planDay, p.from), i)!;
    assert.ok(kept, `${p.id}/${c.key}: no se cumple`);
    assert.equal(kept.story.plan?.status, 'kept');
    assert.equal(kept.story.decisions[`${id(p)}-charla`], c.key);
    assert.ok(kept.profile.memories.some((m) => m.note === `estuvisteis en ${p.place}`), `${p.id}: sin recuerdo compartido`);
    for (const [k, v] of Object.entries(c.social)) assert.ok((kept.profile as unknown as Record<string, number>)[k] >= (accepted.profile as unknown as Record<string, number>)[k] + (v ?? 0) - 1e-9, `${p.id}/${c.key}: ${k}`);
    // Una sola vez.
    assert.equal(keepTalk(kept.story, kept.profile, def, at(planDay, p.from), i), null);
    // Al día siguiente: lo escribe por el móvil y, en persona, lo recuerda (unos días; luego, no).
    const next = dayStart(kept.story, kept.profile, def, { day: planDay + 1, rainy: false, pick: () => 'x' });
    const msg = phoneStory(next.story, only(def), next.profile, at(planDay + 1, '12:00'), planDay + 1);
    assert.equal(msg?.text, p.message, `${p.id}: mensaje del día siguiente`);
    assert.equal(openerFor(next.story, def, next.profile, at(planDay + 2, '12:00'), planDay + 2), c.after, `${p.id}/${c.key}: no lo recuerda`);
    assert.notEqual(openerFor(next.story, def, next.profile, at(planDay + 7, '12:00'), planDay + 7), c.after, `${p.id}/${c.key}: lo repite para siempre`);
  });
  // Faltar: el plantón de siempre (no es rechazar).
  const missed = dayStart(loaded, accepted.profile, def, { day: planDay + 1, rainy: false, pick: () => 'x' });
  assert.equal(missed.story.plan?.status, 'missed');
  assert.ok(FLAGS[p.npc].conflict in missed.story.flags, `${p.id}: faltar no cuenta`);
  blocks++;
}

// F · El mercadillo vintage sólo se propone para un día en que se monta (systems/PopUps).
{
  const p = SOCIAL_PLANS.find((x) => x.id === 'mercadillo')!;
  for (let d = 2; d < 120; d++) {
    const def = { ...only(STORIES.sara), beats: only(STORIES.sara).beats.filter((b) => b.id === id(p)) };
    const sent = phoneStory(story('sara'), def, friend(), at(d, '12:00'), d);
    if (sent) assert.ok(upcoming('district', d + 1, 1).some((e) => e.id === 'vintage-market'), `día ${d + 1}: sin mercadillo`);
  }
  blocks++;
}

console.log(`check-social-plans: OK (${blocks} bloques, ${SOCIAL_PLANS.length} salidas)`);
