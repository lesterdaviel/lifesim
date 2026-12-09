// ESTILOS-01 · Una semana interna (días 1–7, lunes a domingo) con tres estilos desde la misma partida nueva:
// carrera/ahorro, relaciones/ocio y exploración/aprendizaje. Usa los reductores de verdad (Jobs, Story, Study,
// Opportunities, Agenda, Diary, SaveSystem): ni sistemas nuevos ni historias nuevas. Comprueba que cada estilo abre
// oportunidades distintas, cambia compromisos distintos y deja su propio recuerdo; que ninguno avanza repitiendo una
// sola acción; y que cada tropiezo (turno perdido, plantón, clase perdida, encargo caducado) tiene salida.
import assert from 'node:assert/strict';
import { JOBS, getJob } from '../src/data/jobs.ts';
import { COURSES, GIGS, PRACTICE_SITES } from '../src/data/study.ts';
import { STORIES } from '../src/data/saraStory.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { casualBlocker, hire, settle, situationFor, work } from '../src/systems/Jobs.ts';
import { acceptGig, attend, enroll, gigStatus, nextSession, practice, practiceGain } from '../src/systems/Study.ts';
import { createStory, minuteOf, planForInvite, watchPlan } from '../src/systems/Story.ts';
import { createSocialProfile } from '../src/systems/Social.ts';
import { commitments } from '../src/systems/Agenda.ts';
import { forToday, opportunities, opportunityInput } from '../src/systems/Opportunities.ts';
import { diaryFromJobChange } from '../src/systems/Diary.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import type { Movement } from '../src/systems/Household.ts';
import type { GameStateData } from '../src/types/game.ts';

const t = (day: number, h: number, m = 0): number => (day - 1) * 1440 + h * 60 + m;
const ids = (s: GameStateData, now: number): string[] => opportunities(opportunityInput(s, now)).map((o) => o.id);
/** Lo que se ve en Hoy (ui/Phone: cinco filas). */
const shown = (s: GameStateData, now: number): string[] => forToday(opportunities(opportunityInput(s, now)), 5).map((o) => o.id);
const kinds = (s: GameStateData, now: number): string[] =>
  [...new Set(commitments({ now, job: s.job ?? null, study: s.study!, household: s.household!, phone: s.phone!, stories: s.stories ?? {}, tickets: [] }).map((c) => c.kind))];
const base = createInitialState();
assert.equal(weekIndex(1), 0, 'el día 1 es lunes');
const decathlon = JOBS[0];
const sara = STORIES.sara;
const foto = COURSES.find((c) => c.id === 'foto-basica')!;
const casualLabel = 'Turno suelto de reposición';
const roundtrip = (s: GameStateData): GameStateData => {
  const files = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => files.get(k) ?? null, write: (k, v) => { files.set(k, v); }, remove: (k) => { files.delete(k); } };
  const save = new SaveSystem(storage);
  assert.ok(save.save(s));
  return save.load()!;
};

interface Run { s: GameStateData; actions: string[]; log: string[] }
const start = (): Run => ({ s: structuredClone(base), actions: [], log: [] });
const did = (r: Run, action: string, note: string): void => { r.actions.push(action); r.log.push(note); };

// ------------------------------------------------------------------ A · carrera/ahorro
const A = start();
{
  const s = A.s;
  s.cards = { ...s.cards, transport: 10 }; s.money -= 12.5;
  did(A, 'tarjeta', 'día 1: tarjeta de metro (−€12,50)');
  const before = s.job ?? null;
  s.job = hire(decathlon, 1);
  const entry = diaryFromJobChange(before, s.job, t(1, 9), (id) => ({ employer: getJob(id).employer, title: getJob(id).levels[0].title }));
  assert.ok(entry && entry.type === 'job-hired', 'firmar deja recuerdo en el diario');
  did(A, 'firmar', `día 1: contrato en ${decathlon.employer} (empieza el día ${s.job.from})`);
  s.household = { ...s.household!, goal: 'abrigo' };
  did(A, 'meta', 'día 1: meta de ahorro');
  const ledger: Movement[] = [];
  for (let d = 2; d <= 7; d++) {
    const lvl = decathlon.levels[0];
    if (lvl.days.includes(weekIndex(d))) {
      const now = t(d, lvl.start);
      const job = settle(s.job!, now).progress;
      const out = work(job, now, situationFor(job, d).choices[0]);
      s.job = out.progress; s.money += out.money;
      did(A, 'turno', `día ${d}: turno (+${out.money} €)`);
    } else if (weekIndex(d) <= 5 && !casualBlocker(s.job!, t(d, 9), 360, ledger)) {
      ledger.push({ movementId: `c${d}`, day: d, hour: 15, minute: 0, label: casualLabel, amount: 54, type: 'income', source: 'wallet', status: 'done' } as Movement);
      s.money += 54;
      assert.ok(casualBlocker(s.job!, t(d, 15), 360, ledger), 'un segundo suelto el mismo día no cabe');
      did(A, 'suelto', `día ${d}: turno suelto en día libre (+54 €)`);
    }
  }
  s.day = 7;
}

// ------------------------------------------------------------------ B · relaciones/ocio
const B = start();
{
  const s = B.s;
  assert.ok(ids(s, t(1, 9)).includes('sara-conocer'));
  s.social = { ...s.social, sara: { ...createSocialProfile(), encounters: 2 } };
  did(B, 'conocer', 'día 1: conoces a Sara');
  assert.ok(ids(s, t(1, 12)).includes('sara-numero'));
  s.social.sara = { ...s.social.sara, encounters: 4, friendship: 20, contactExchanged: true };
  did(B, 'numero', 'día 2: te da su número');
  assert.ok(ids(s, t(2, 12)).includes('sara-plan'));
  const inv = planForInvite(createStory(sara), sara, 2, () => true)!;
  assert.ok(inv, 'con el número y libre, hay plan');
  s.stories = { ...s.stories, sara: inv.story };
  did(B, 'quedar', `día 2: quedáis (${inv.id}, día ${inv.day})`);
  assert.ok(!ids(s, t(2, 13)).includes('sara-plan'), 'con plan quedado no se ofrece otro');
  assert.ok(kinds(s, t(2, 13)).includes('visit'), 'la quedada entra en la agenda');
  assert.equal(planForInvite(inv.story, sara, 2, () => true), null, 'no se pueden encadenar dos planes a la vez');
  const p = sara.plans[inv.id];
  const kept = watchPlan(inv.story, s.social.sara, sara, { day: inv.day, minute: minuteOf(p.from) + 5 }, true)!;
  assert.ok(kept.kept);
  s.stories.sara = kept.story; s.social.sara = kept.profile;
  did(B, 'ir', `día ${inv.day}: vas al plan (${p.place})`);
  // Ada: conocerla deja un siguiente paso (antes de ESTILOS-01, nada entre conocerla y tener su número).
  s.social.ada = { ...createSocialProfile(), encounters: 1 };
  did(B, 'conocer-ada', 'día 4: conoces a Ada');
  const adaNow = ids(s, t(4, 18));
  assert.ok(adaNow.includes('ada-numero') && !adaNow.includes('ada-conocer'), `conocida Ada, falta el siguiente paso: ${adaNow}`);
  s.money -= 1.5 + 2.5;
  did(B, 'ocio', 'día 6: recreativos y una caña (−€4)');
  s.day = 7;
}

// ------------------------------------------------------------------ C · exploración/aprendizaje
const C = start();
let missedRecovery = '';
{
  const s = C.s;
  assert.ok(ids(s, t(1, 9)).includes('curso'));
  s.study = enroll(foto, s.study!, 1); s.money -= foto.fee;
  did(C, 'matricula', `día 1: matrícula en ${foto.name.split(' · ')[0]} (−€${foto.fee}); clases los días ${s.study.course!.lessons.join(', ')}`);
  assert.ok(ids(s, t(1, 10)).includes('practica') && !ids(s, t(1, 10)).includes('curso'));
  const first = s.study.course!.lessons[0];
  s.study = attend(foto, s.study, t(first, foto.start)).study;
  did(C, 'clase', `día ${first}: clase 1`);
  const [fuente, carmen] = PRACTICE_SITES;
  const g1 = practiceGain(fuente, s.study, 3);
  s.study = practice(fuente, s.study, fuente.choices[0], t(3, 10)).study;
  const g2 = practiceGain(fuente, s.study, 3);
  assert.ok(g2 < g1, `repetir el mismo sitio el mismo día rinde menos (${g1} → ${g2})`);
  assert.equal(practiceGain(carmen, s.study, 3), g1, 'otro sitio rinde entero');
  s.study = practice(carmen, s.study, carmen.choices[0], t(3, 12)).study;
  did(C, 'practica', 'día 3: práctica en la fuente y en el Carmen');
  // Se pierde la segunda clase: la tutoría del fin de semana la recupera.
  const second = s.study.course!.lessons[1];
  const next = nextSession(foto, s.study.course!, t(second, 21));
  assert.ok(next && next.kind === 'recovery' && [5, 6].includes(weekIndex(next.day)), 'una clase perdida se recupera el fin de semana');
  missedRecovery = `del día ${second} perdida → tutoría el día ${next.day} a las ${next.hour}:00`;
  s.study = attend(foto, s.study, t(next.day, next.hour)).study;
  did(C, 'tutoria', `día ${next.day}: tutoría (recupera la clase 2)`);
  s.day = 7;
}

// ------------------------------------------------------------------ comparación al final del domingo
type K = 'A' | 'B' | 'C';
const END = t(7, 22);
const runs: Record<K, Run> = { A, B, C };
const keys = Object.keys(runs) as K[];
const opp = Object.fromEntries(keys.map((k) => [k, ids(runs[k].s, END)])) as Record<K, string[]>;
const com = Object.fromEntries(keys.map((k) => [k, kinds(runs[k].s, END)])) as Record<K, string[]>;
const only = (k: K): string[] => opp[k].filter((id) => keys.every((o) => o === k || !opp[o].includes(id)));
for (const k of ['B', 'C'] as const) assert.ok(only(k).length > 0, `${k}: ninguna oportunidad propia (${opp[k]})`);
// …y se ven: el siguiente paso de cada estilo cabe en las cinco filas de Hoy (antes, las de gente iban 6.ª y 7.ª).
const vis = Object.fromEntries(keys.map((k) => [k, shown(runs[k].s, END)])) as Record<K, string[]>;
assert.ok(vis.B.includes('sara-plan'), `relaciones no ve su siguiente paso en Hoy: ${vis.B}`);
assert.ok(vis.C.includes('practica'), `aprendizaje no ve su siguiente paso en Hoy: ${vis.C}`);
assert.ok(shown(base, t(1, 9)).includes('sara-conocer'), `partida nueva: Hoy no enseña a nadie a quien conocer: ${shown(base, t(1, 9))}`);
// Una de cada familia; si sobra sitio, más; nunca más de cinco y siempre en el orden de los datos.
for (const k of keys) {
  assert.ok(vis[k].length === Math.min(5, opp[k].length));
  assert.deepEqual(vis[k], opp[k].filter((id) => vis[k].includes(id)), 'orden de los datos');
}
assert.deepEqual(shown({ ...base, money: 0 }, t(1, 9)).length, 5);
for (const [x, y] of [['A', 'B'], ['A', 'C'], ['B', 'C']] as const) assert.notDeepEqual(opp[x], opp[y], `${x} y ${y} ven lo mismo en Hoy`);
// Carrera: su primera oportunidad propia es el ascenso (4 turnos buenos): se sigue la misma rutina hasta que sale.
let promoDay = 0;
{
  let job = A.s.job!;
  for (let d = 8; d <= 21 && !promoDay; d++) {
    const lvl = decathlon.levels[0];
    if (lvl.days.includes(weekIndex(d))) {
      const now = t(d, lvl.start);
      job = work(settle(job, now).progress, now, situationFor(settle(job, now).progress, d).choices[0]).progress;
    }
    if (shown({ ...A.s, job }, t(d, 22)).includes('ascenso')) promoDay = d;
  }
  assert.ok(promoDay > 7 && promoDay <= 14, `el ascenso sale en la segunda semana (día ${promoDay})`);
  assert.ok(!ids(B.s, t(promoDay, 22)).includes('ascenso') && !ids(C.s, t(promoDay, 22)).includes('ascenso'));
}
assert.ok(com.A.includes('job') && !com.B.includes('job') && !com.C.includes('job'), `turno sólo en carrera: ${JSON.stringify(com)}`);
assert.ok(com.C.includes('class') && !com.A.includes('class') && !com.B.includes('class'), `clase sólo en aprendizaje: ${JSON.stringify(com)}`);
// Coste de oportunidad: el dinero lo gana quien trabaja; los otros lo cambian por gente o por oficio.
assert.ok(A.s.money > B.s.money && A.s.money > C.s.money, 'carrera ahorra más');
assert.ok((B.s.social?.sara?.memories.length ?? 0) > 0 && !(A.s.social?.sara?.memories.length) && !(C.s.social?.sara?.memories.length), 'sólo relaciones deja recuerdo con Sara');
assert.ok((C.s.study!.skills.foto ?? 0) > 0 && !(A.s.study!.skills.foto) && !(B.s.study!.skills.foto), 'sólo aprendizaje sube fotografía');
// Ningún estilo avanza con una sola acción repetida.
for (const k of keys) assert.ok(new Set(runs[k].actions).size >= 3, `${k}: avanza con ${[...new Set(runs[k].actions)]}`);
// Recuerdos coherentes: lo que recuerda Sara nombra el sitio del plan.
const memo = B.s.social!.sara.memories.at(-1)!;
assert.ok(Object.values(sara.plans).some((p) => memo.note.includes(p.place)), `el recuerdo nombra el sitio: ${memo.note}`);
// Guardar y cargar no cambia lo que se ofrece ni lo que hay que hacer.
for (const k of keys) {
  const back = roundtrip(runs[k].s);
  assert.deepEqual(ids(back, END), opp[k], `${k}: oportunidades tras recargar`);
  assert.deepEqual(kinds(back, END), com[k], `${k}: compromisos tras recargar`);
}

// ------------------------------------------------------------------ recuperación
const recovery: string[] = [];
{
  // Carrera: falta al miércoles; el contrato sigue, el viernes se ficha y el sábado cabe un suelto.
  const fri = 5;
  const job = settle(hire(decathlon, 1), t(fri, 10)).progress;
  assert.equal(job.status, 'active');
  assert.ok(job.strikes >= 1, 'faltar al turno deja una falta');
  const out = work(job, t(fri, 10), situationFor(job, fri).choices[0]);
  assert.ok(out.money > 0 && out.progress.status === 'active', 'tras una falta se sigue cobrando');
  assert.equal(casualBlocker(out.progress, t(6, 9), 360, []), null, 'y el sábado cabe un suelto');
  recovery.push(`turno del día 3 perdido → falta ${job.strikes}/3; el día 5 se ficha (+${out.money} €) y el sábado cabe un suelto`);
}
{
  // Relaciones: plantón → recuerdo negativo y un plan de arreglo en sus datos (lo recorre check-arcs).
  const inv = planForInvite(createStory(sara), sara, 2, () => true)!;
  const missed = watchPlan(inv.story, createSocialProfile(), sara, { day: inv.day, minute: minuteOf(sara.plans[inv.id].until) }, false)!;
  assert.ok(!missed.kept && missed.profile.memories.at(-1)!.outcome === 'negative');
  const fix = Object.keys(sara.plans).find((id) => /arreglo/.test(id));
  assert.ok(fix, 'Sara tiene un plan para arreglarlo');
  recovery.push(`plantón el día ${inv.day} → recuerdo negativo y plan «${fix}» (check-arcs); Hoy: «planton-arreglo» (check-consequences)`);
}
recovery.push(`clase ${missedRecovery}`);
{
  // Aprendizaje: aprobado, el encargo sale en Hoy; aceptado, pasa a la agenda; caducado, vuelve a Hoy para pedir otro.
  const g = GIGS[0];
  const passed: GameStateData = { ...C.s, study: { ...C.s.study!, course: { ...C.s.study!.course!, attended: [0, 1, 2, 3], passed: 11 }, unlocks: [`gig:${g.id}`], gig: { id: g.id } } };
  assert.ok(shown(passed, t(12, 9)).includes('encargo'), `aprobado: el encargo sale en Hoy: ${shown(passed, t(12, 9))}`);
  const o = opportunities(opportunityInput(passed, t(12, 9))).find((x) => x.id === 'encargo')!;
  assert.ok(o.title.includes('Reme') && o.text.includes('€60') && !/\{\w+\}/.test(o.title + o.text), `${o.title} · ${o.text}`);
  const active = { ...passed, study: acceptGig(g, passed.study!, 12) };
  assert.ok(!ids(active, t(12, 10)).includes('encargo') && kinds(active, t(12, 10)).includes('gig'), 'aceptado: sale de Hoy y entra en la agenda');
  const late = t(12 + g.days + 1, 9);
  assert.equal(gigStatus(g, active.study!, late), 'expired');
  assert.ok(ids(active, late).includes('encargo') && !kinds(active, late).includes('gig'), 'caducado: vuelve a Hoy para pedir otro');
  assert.equal(gigStatus(g, acceptGig(g, active.study!, 16), t(16, 9)), 'active', 'pedir otro reabre el plazo');
  const delivered = { ...active, study: { ...active.study!, gig: { ...active.study!.gig!, done: 13 } } };
  assert.ok(!ids(delivered, t(14, 9)).includes('encargo'), 'entregado: ya no sale');
  recovery.push('encargo caducado → vuelve a Hoy («encargo») y pedir otro reabre el plazo');
}

console.log('check-styles: semana interna, misma partida nueva');
for (const k of keys) {
  const r = runs[k];
  console.log(`  ${k} · €${r.s.money.toFixed(2)} · acciones: ${[...new Set(r.actions)].join(', ')}`);
  for (const l of r.log) console.log(`      ${l}`);
  console.log(`      Hoy (domingo 22:00): ${opp[k].join(', ')} · propias: ${only(k).join(', ')} · en pantalla: ${vis[k].join(', ')}`);
  console.log(`      agenda: ${com[k].join(', ')}`);
}
console.log(`  A · primera oportunidad propia: «ascenso», día ${promoDay} (4 turnos buenos)`);
for (const l of recovery) console.log(`  recuperación · ${l}`);
console.log('check-styles: ok');
