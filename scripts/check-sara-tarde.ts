// SOCIAL-02 · Una tarde con Sara (data/saraStory.ts, plan 'tarde' y microevento 'tarde-invita'; systems/Story.ts).
// Sin Phaser: las mismas funciones que usa WorldScene, con reloj de prueba. Falla si algo no se cumple.
import assert from 'node:assert/strict';
import { CHARACTERS } from '../src/data/characters.ts';
import { SARA_STORY as def } from '../src/data/saraStory.ts';
import { JOBS } from '../src/data/jobs.ts';
import { shiftClash } from '../src/systems/Agenda.ts';
import { committedAt, routineFor } from '../src/systems/Characters.ts';
import { hire } from '../src/systems/Jobs.ts';
import { pron } from '../src/systems/PlayerIdentity.ts';
import { phoneOptions, createPhone as createPhoneState } from '../src/systems/Phone.ts';
import { createSocialProfile, type SocialProfile } from '../src/systems/Social.ts';
import {
  beatAfterTalk, chooseBeat, createStory, dayStart, keepTalk, offerBeat, parseStory, phoneStory, presentBeat, talkNow, watchPlan,
  type NamedStory, type ReadyBeat, type StoryNow,
} from '../src/systems/Story.ts';

const sara = CHARACTERS.find((c) => c.npc === 'sara')!;
const at = (day: number, hhmm: string, busy: readonly number[] = []): StoryNow => ({
  day, minute: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)),
  // Ella está ocupada los días de `busy`; los demás, libre.
  sheFree: (_npc, d) => !busy.includes(d),
});
// Con algo de relación: los cambios no se recortan en 0.
const known = (): SocialProfile => ({ ...createSocialProfile(), contactExchanged: true, encounters: 2, friendship: 30, trust: 30 });
const met = (): NamedStory => ({ ...createStory(def), flags: { sara_met: 1 }, dayDone: 1 });
const send = (s: NamedStory, p: SocialProfile, now: StoryNow) => phoneStory(s, def, p, now, now.day);
const offer = (s: NamedStory, now: StoryNow): ReadyBeat => offerBeat(s, def, now, now.day)!;
const INVITE = '¡Ey! ¿Te apetece tomar algo mañana a las siete? Hace tiempo que no hablamos tranquilos.';
let blocks = 0;

// A · Activación: primera semana, desde las 16:00, ya la conoce, por el móvil y una vez.
{
  const p = known();
  assert.equal(send(met(), p, at(2, '15:59')), null, 'antes de las 16:00 no escribe');
  const sent = send(met(), p, at(2, '16:00'));
  assert.ok(sent, 'a las 16:00 escribe');
  assert.equal(sent.text, INVITE);
  assert.equal(sent.story.offer?.beat, 'tarde-invita');
  assert.equal(sent.story.offer?.sent, true);
  // El reloj saltó por encima de las 16:00: escribe igual en cuanto mira (22:00 del mismo día).
  assert.ok(send(met(), p, at(2, '22:00')), 'tras un salto del reloj, escribe igual');
  // No reenvía: con la propuesta enviada, nada; contestada o caducada, el microevento ya salió (once).
  assert.equal(send(sent.story, p, at(2, '17:00')), null, 'no reenvía la invitación');
  const later = { ...sent.story, offer: null };
  assert.notEqual(send(later, p, at(3, '16:30'))?.text, INVITE, 'una vez por partida');
  // Recargar: la propuesta y el «ya salió» se guardan.
  const loaded = parseStory(JSON.parse(JSON.stringify(sent.story)), def.baseMood);
  assert.deepEqual(loaded.offer, sent.story.offer);
  assert.equal(send(loaded, p, at(2, '18:00')), null, 'tras recargar no reenvía');
  // Sin conocerla, nada. Fuera de los siete primeros días, nada (no hay mensaje retroactivo).
  assert.equal(send({ ...createStory(def), dayDone: 1 }, p, at(2, '16:00')), null, 'sin conocerla no invita');
  assert.equal(send(met(), p, at(8, '16:00')), null, 'el día 8 ya no invita');
  assert.ok(send(met(), p, at(7, '16:00')), 'el día 7 todavía sí');
  // Con un plan quedado o una propuesta suya pendiente, no.
  assert.equal(send({ ...met(), plan: { id: 'plaza', day: 3, status: 'pending' } }, p, at(2, '16:00'))?.text === INVITE, false, 'con otro plan no');
  // Si mañana a las 19:00 ella ya tiene compromiso, no lo propone ese día.
  assert.equal(send(met(), p, at(2, '16:00', [3])), null, 'no invita a un día en que ella no puede');
  // Sin vuestros números no escribe: lo dirá en persona al acabar una charla (el mismo microevento).
  const inPerson = beatAfterTalk(met(), def, createSocialProfile(), at(2, '16:10'), 2);
  assert.equal(inPerson?.id, 'tarde-invita');
  blocks++;
}

// B · Las tres respuestas, exactas, también en el móvil (tres botones más despedirse).
const opened = send(met(), known(), at(2, '16:00'))!;
{
  const b = offer(opened.story, at(2, '16:05'));
  assert.deepEqual(b.choices!.map((c) => c.label), ['Claro, nos vemos mañana', '¿Podemos dejarlo para pasado mañana?', 'Prefiero quedarme en casa']);
  const opts = phoneOptions(createPhoneState(), 'sara', known(), 0, { accept: b.choices![0].label, later: b.choices![1].label, decline: b.choices![2].label });
  assert.deepEqual(opts.map((o) => o.id), ['accept-invite', 'later-invite', 'decline-invite', 'bye']);
  assert.deepEqual(opts.slice(0, 3).map((o) => o.label), b.choices!.map((c) => c.label));
  // Una propuesta de dos respuestas sigue igual que antes.
  assert.deepEqual(phoneOptions(createPhoneState(), 'sara', known(), 0, { accept: 'Sí', decline: 'No' }).map((o) => o.id), ['accept-invite', 'decline-invite', 'bye']);
  blocks++;
}

// C · Aceptar: una cita mañana a las 19:00 en el Pausa, una sola. Contestar otra vez no hace nada.
{
  const p = known();
  const now = at(2, '16:05');
  const r = chooseBeat(opened.story, p, def, offer(opened.story, now), 0, now);
  assert.deepEqual(r.story.plan, { id: 'tarde', day: 3, status: 'pending' });
  assert.equal(r.story.routines['3'], 'plan-tarde');
  assert.equal(r.story.offer, null);
  assert.equal(r.story.decisions.tarde, 'si');
  assert.match(r.reply.join(' '), /Mañana a las 19:00 en el Pausa/);
  assert.deepEqual(r.profile, p, 'aceptar no da puntos');
  const again = chooseBeat(r.story, r.profile, def, offer(opened.story, now), 0, now);
  assert.equal(again.story, r.story, 'una segunda respuesta no cambia nada');
  assert.equal(def.plans.tarde.place, 'el Pausa');
  blocks++;
}

// D · Aplazar: con ella libre pasado mañana, cita ese día; ocupada, «Ese día no puedo» y la propuesta sigue abierta.
{
  const p = known();
  const free = at(2, '16:05');
  const ok = chooseBeat(opened.story, p, def, offer(opened.story, free), 1, free);
  assert.deepEqual(ok.story.plan, { id: 'tarde', day: 4, status: 'pending' });
  assert.equal(ok.story.decisions.tarde, 'pasado');
  const busy = at(2, '16:05', [4]);
  const no = chooseBeat(opened.story, p, def, offer(opened.story, busy), 1, busy);
  assert.deepEqual(no.reply, ['Ese día no puedo.']);
  assert.equal(no.story, opened.story, 'sin cambios: ni cita ni propuesta cerrada');
  assert.equal(no.profile, p);
  // Las otras respuestas siguen ahí: aceptar mañana funciona después del «no puedo».
  const then = chooseBeat(no.story, p, def, offer(no.story, busy), 0, busy);
  assert.deepEqual(then.story.plan, { id: 'tarde', day: 3, status: 'pending' });
  // La disponibilidad real: su rutina de calendario (los recados en el centro, la cena con Ada) la ocupa.
  let seenBusy = 0;
  let seenFree = 0;
  for (let day = 1; day <= 28; day++) {
    const r = routineFor(sara, day);
    const busyNow = committedAt(sara, day, 19 * 60);
    if (r.outing || r.id === 'recados') assert.ok(busyNow, `día ${day} (${r.id}): a las 19:00 tiene compromiso`);
    if (r.id === 'facultad' || r.id === 'domingo') assert.ok(!busyNow, `día ${day} (${r.id}): a las 19:00 está libre`);
    if (busyNow) seenBusy++;
    else seenFree++;
  }
  assert.ok(seenBusy > 0 && seenFree > 0, `hay días libres y ocupados (${seenFree}/${seenBusy})`);
  blocks++;
}

// E · Rechazar: sin cita, sin penalización y una sola vez. No bloquea lo demás (no pone conflicto).
{
  const p = known();
  const now = at(2, '16:05');
  const r = chooseBeat(opened.story, p, def, offer(opened.story, now), 2, now);
  assert.deepEqual(r.reply, ['Vale, ya quedaremos otro día.']);
  assert.equal(r.story.plan, null);
  assert.equal(r.story.offer, null);
  assert.equal(r.story.decisions.tarde, 'no');
  assert.equal(r.story.mood, opened.story.mood);
  assert.deepEqual(r.profile, p, 'sin bajar amistad ni confianza');
  assert.ok(!('sara_conflict' in r.story.flags));
  // Al día siguiente: ni mensaje de asistencia ni plantón.
  const next = dayStart(r.story, r.profile, def, { day: 3, rainy: false, pick: () => 'clase-online' });
  assert.ok(!next.story.events.some((e) => e.id === 'planton'));
  assert.notEqual(send(next.story, next.profile, at(3, '10:00'))?.text, 'Me gustó lo de ayer. Tenemos que repetir.');
  // La propuesta se contesta ese día; al siguiente (ttl 0) ya no se puede.
  assert.equal(offerBeat(opened.story, def, at(3, '10:00'), 3), null, 'la invitación caduca al acabar su día');
  blocks++;
}

// F · La quedada: sólo hablando con ella en la franja (19:00–19:30). Estar cerca no basta.
const accepted = chooseBeat(opened.story, known(), def, offer(opened.story, at(2, '16:05')), 0, at(2, '16:05'));
{
  const { story, profile } = accepted;
  assert.equal(talkNow(story, def, at(3, '18:59')), null, 'antes de las 19:00 no');
  assert.ok(talkNow(story, def, at(3, '19:00')), 'a las 19:00 sí');
  assert.ok(talkNow(story, def, at(3, '19:29')), 'a las 19:29 sí');
  assert.equal(talkNow(story, def, at(3, '19:30')), null, 'a las 19:30 ya no');
  assert.equal(talkNow(story, def, at(2, '19:10')), null, 'otro día no');
  assert.equal(watchPlan(story, profile, def, at(3, '19:10'), true), null, 'estar al lado no la cumple');
  assert.equal(def.plans.tarde.talk!.ask, '¿Qué tal te está yendo todo últimamente?');
  // CHAR-02: la respuesta va con los pronombres del jugador; sin elegirlos, el texto de siempre.
  assert.deepEqual(def.plans.tarde.talk!.choices.map((c) => pron(c.label)), ['Estoy bastante agotado con el trabajo', 'Me están saliendo bien las cosas', 'La verdad es que necesito un consejo']);
  blocks++;
}

// G · Las tres respuestas y sus consecuencias, una vez. Recuerda la respuesta y al día siguiente escribe una vez.
{
  const { story, profile } = accepted;
  const expect = [
    { friendship: 3, trust: 0, wellbeing: 5, decision: 'trabajo' },
    { friendship: 4, trust: 2, wellbeing: 0, decision: 'proyectos' },
    { friendship: 0, trust: 4, wellbeing: 5, decision: 'consejo' },
  ];
  expect.forEach((e, i) => {
    const r = keepTalk(story, profile, def, at(3, '19:12'), i)!;
    assert.ok(r, `respuesta ${i}`);
    assert.equal(r.profile.friendship - profile.friendship, e.friendship, `amistad ${i}`);
    assert.equal(r.profile.trust - profile.trust, e.trust, `confianza ${i}`);
    assert.equal(r.profile.romance, profile.romance);
    assert.equal(r.wellbeing, e.wellbeing, `bienestar ${i}`);
    assert.equal(r.story.plan?.status, 'kept');
    assert.equal(r.story.decisions['tarde-charla'], e.decision);
    assert.ok('sara_tarde' in r.story.flags);
    assert.equal(r.talk.minutes, 60);
    assert.equal(r.talk.cost, 5);
    assert.ok(r.profile.memories.length > profile.memories.length, 'la relación lo recuerda');
    // Contestar otra vez (reabrir, recargar): nada.
    assert.equal(keepTalk(r.story, r.profile, def, at(3, '19:12'), i), null, 'sin repetir recompensas');
    const reloaded = parseStory(JSON.parse(JSON.stringify(r.story)), def.baseMood);
    assert.equal(keepTalk(reloaded, r.profile, def, at(3, '19:12'), i), null, 'tampoco tras recargar');
    // Pasada la hora, el plan cumplido no se vuelve plantón.
    assert.equal(watchPlan(r.story, r.profile, def, at(3, '19:45'), false), null);
  });
  // El tercero: la frase del jugador y la de Sara, exactas.
  const advice = keepTalk(story, profile, def, at(3, '19:12'), 2)!;
  assert.ok(advice.reply.some((l) => l.includes('Estoy intentando organizar mejor mi vida')));
  assert.ok(advice.reply.includes('Pues empieza por guardar tiempo para ti.'));
  // El día siguiente: el mensaje, una vez (ni recargando ni avanzando el reloj).
  const kept = keepTalk(story, profile, def, at(3, '19:12'), 1)!;
  const d4 = dayStart(kept.story, kept.profile, def, { day: 4, rainy: false, pick: () => 'clase-online' });
  const msg = send(d4.story, d4.profile, at(4, '10:00'));
  assert.equal(msg?.text, 'Me gustó lo de ayer. Tenemos que repetir.');
  assert.notEqual(send(msg!.story, d4.profile, at(4, '12:00'))?.text, msg!.text, 'no lo repite ese día');
  const r4 = parseStory(JSON.parse(JSON.stringify(msg!.story)), def.baseMood);
  assert.notEqual(send(r4, d4.profile, at(4, '13:00'))?.text, msg!.text, 'ni tras recargar');
  assert.notEqual(send(r4, d4.profile, at(5, '10:00'))?.text, msg!.text, 'ni al otro día');
  // Y lo recuerda en persona.
  const opener = def.openers.find((o) => o.when.decision?.[0] === 'tarde-charla' && o.when.decision[1] === 'proyectos');
  assert.ok(opener, 'hay una frase que recuerda lo que contaste');
  blocks++;
}

// H · Plantón: sin hablarle antes de las 19:30, el plantón de siempre (StoryDef.missed), nada más. Se arregla igual.
{
  const { story, profile } = accepted;
  const missed = watchPlan(story, profile, def, at(3, '19:30'), false)!;
  assert.equal(missed.kept, false);
  assert.equal(missed.story.plan?.status, 'missed');
  assert.ok('sara_conflict' in missed.story.flags);
  assert.equal(missed.profile.trust - profile.trust, def.missed.social!.trust!, 'la misma penalización de siempre');
  assert.equal(missed.profile.friendship - profile.friendship, def.missed.social!.friendship!);
  // El día no jugado (sin mirar el reloj a las 19:30) acaba igual: dayStart lo cuenta como plantón, una vez.
  const lateDay = dayStart(story, profile, def, { day: 4, rainy: false, pick: (f) => f ?? 'clase-online' });
  assert.equal(lateDay.story.plan?.status, 'missed');
  assert.equal(lateDay.profile.trust - profile.trust, def.missed.social!.trust!);
  // Ni mensaje de «me gustó» ni recompensa; la reconciliación es la de siempre (beat 'reconciliar').
  const d4 = dayStart(missed.story, missed.profile, def, { day: 4, rainy: false, pick: () => 'clase-online' });
  assert.notEqual(send(d4.story, d4.profile, at(4, '10:00'))?.text, 'Me gustó lo de ayer. Tenemos que repetir.');
  assert.equal(beatAfterTalk(d4.story, def, d4.profile, at(4, '12:00'), 4)?.id, 'reconciliar');
  assert.equal(keepTalk(missed.story, missed.profile, def, at(3, '19:31'), 0), null);
  blocks++;
}

// I · Trabajo: el aviso sale si el turno pisa la quedada, y nunca toca el turno. El lookbook no cambia.
{
  const job = hire(JOBS.find((j) => j.id === 'decathlon')!, 0);
  const before = JSON.stringify(job);
  // Decathlon, nivel 0: lunes, miércoles y viernes de 10 a 16. A las 19:00, sin choque; a mediodía, sí.
  const monday = [1, 2, 3, 4, 5, 6, 7].find((d) => (d - 1) % 7 === 0)!;
  assert.equal(shiftClash(job, monday, 19 * 60, 20 * 60), null);
  assert.match(shiftClash(job, monday, 12 * 60, 13 * 60) ?? '', /turno en Decathlon Polígono Norte de 10:00 a 16:00/);
  assert.equal(shiftClash(job, monday + 1, 12 * 60, 13 * 60), null, 'un día sin turno');
  assert.equal(shiftClash(null, monday, 12 * 60, 13 * 60), null);
  assert.equal(JSON.stringify(job), before, 'el turno no se toca');
  // El arco del lookbook: sus microeventos y planes siguen como estaban.
  for (const id of ['lookbook', 'lookbook-otra', 'portada', 'presentacion-invita', 'presentacion-sin-fotos', 'cierre-mural', 'cierre-bici', 'cierre-sin-fotos', 'cierre-sin-ir']) {
    assert.ok(def.beats.some((b) => b.id === id), `el lookbook conserva ${id}`);
  }
  assert.equal(def.plans.sesion.routine, 'plan-sesion');
  assert.equal(def.plans.presentacion.routine, 'plan-presentacion');
  // Con el lookbook pendiente (un plan quedado), la tarde no se propone encima.
  const busy = { ...met(), flags: { sara_met: 1, sara_friend: 1 }, plan: { id: 'sesion', day: 3, status: 'pending' as const } };
  assert.notEqual(send(busy, known(), at(2, '16:00'))?.text, INVITE);
  // Una propuesta guardada vieja (sin `until`) sigue cargando igual.
  const old = parseStory({ ...createStory(def), offer: { beat: 'lookbook', plan: 'sesion', day: 2 } }, def.baseMood);
  assert.deepEqual(old.offer, { beat: 'lookbook', plan: 'sesion', day: 2 });
  const junk = parseStory({ ...createStory(def), offer: { beat: 'tarde-invita', plan: 'tarde', day: 2, until: 'x' } }, def.baseMood);
  assert.equal(junk.offer?.until, undefined, 'un until roto se descarta');
  void presentBeat;
  blocks++;
}

console.log(`check-sara-tarde: ${blocks} bloques OK`);
