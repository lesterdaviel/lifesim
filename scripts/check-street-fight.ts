// FIGHT-01 · pelear en el patio (systems/StreetFight): inscripción, combate, desenlaces, liquidación, redada,
// recarga y que la pelea de la noche (NPC) no cambia. Con estados controlados: noches forzadas y combates a mano,
// sin depender de tiradas de calendario. `node scripts/check-street-fight.ts`.
import assert from 'node:assert/strict';
import { STREET_EVENTS } from '../src/data/streetEvents.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { BREAK, ROUND, fightFrame, phaseAt, planNight, type Night } from '../src/systems/StreetEvents.ts';
import { ENERGY_COST, FIGHT, createBout, endBout, fightMemory, parseFightEntry, raidAfterMs, settle, signUp, stepBout, type Bout, type FightEntry, type FightInput } from '../src/systems/StreetFight.ts';

const def = STREET_EVENTS.find((d) => d.id === 'patio-mayor')!;
const loc = getLocation(def.location);
const DAY = 40;
const START = DAY * 1440 + 22 * 60;
const night: Night = planNight(def, loc, DAY, { start: START, rounds: 3 });
assert.ok(night.happens && night.raidAt === null, 'noche forzada sin aviso');
const [r0, r1, r2] = night.rounds;
const ok = { night, t: START + 5, energy: 80, busy: null, entry: undefined };
const idle: FightInput = { move: 0, attack: false, guard: false, retire: false, energy: 80, clear: true };
let checks = 0;
const check = (cond: unknown, msg: string): void => { assert.ok(cond, msg); checks++; };

// 1 · inscripción
{
  const r = signUp(ok);
  check(r.ok && r.entry.round === 0 && r.entry.day === DAY && r.entry.status === 'signed', 'corro formándose: se apunta al primer asalto');
  check(phaseAt(night, START + 5) === 'gathering', 'fase de corro');
  const low = signUp({ ...ok, energy: FIGHT.minEnergy - 1 });
  check(!low.ok && /energía 40/.test(low.reason), 'energía 39: no, y dice por qué');
  check(signUp({ ...ok, energy: FIGHT.minEnergy }).ok, 'energía 40: sí');
  const again = signUp({ ...ok, entry: { day: DAY, round: 0, status: 'won', settled: true } });
  check(!again.ok && /Ya te has apuntado/.test(again.reason), 'una inscripción por noche (también ya liquidada)');
  check(signUp({ ...ok, entry: { day: DAY - 1, round: 0, status: 'won', settled: true } }).ok, 'la de otra noche no cuenta');
  const during = signUp({ ...ok, t: r0[0] + 1 });
  check(!during.ok && /ya ha empezado/.test(during.reason), 'con el asalto en marcha, no');
  const brk = signUp({ ...ok, t: r0[1] + 1 });
  check(brk.ok && brk.entry.round === 1, 'en el descanso: el siguiente asalto');
  check(!signUp({ ...ok, t: r2[1] + 1 }).ok, 'acabada la noche, no');
  const busy = signUp({ ...ok, busy: 'Ya estás con otra cosa.' });
  check(!busy.ok && busy.reason === 'Ya estás con otra cosa.', 'evento incompatible, no');
  const raid = signUp({ ...ok, night: { ...night, raidAt: START + 2 } });
  check(!raid.ok && /vigía/.test(raid.reason), 'con redada, no');
  check(r1[0] - r0[1] === BREAK && r0[1] - r0[0] === ROUND, 'calendario de asaltos intacto');
}

const fresh = (seed = 7): Bout => createBout(seed, 79, 81, 78, 82);
const run = (b: Bout, ms: number, input: Partial<FightInput> = {}): ReturnType<typeof stepBout> => {
  const out: ReturnType<typeof stepBout> = [];
  for (let t = 0; t < ms; t += 16) out.push(...stepBout(b, 16, { ...idle, ...input }));
  return out;
};

// 2 · alcance y tiempo de espera
{
  const b = fresh();
  const far = stepBout(b, 16, { ...idle, attack: true });
  check(far.length === 1 && far[0].kind === 'far' && b.o === 100 && b.nextP === 0, 'lejos (2 tiles): no sale el golpe ni gasta la espera');
  run(b, 600, { move: 1 });
  check(b.ox - b.px <= FIGHT.reach && b.ox - b.px >= FIGHT.closest - 1e-9, 'se acercan sin atravesarse');
  check(b.px >= b.min && b.ox <= b.max, 'dentro del corro');
  const t0 = b.t;
  const e1 = stepBout(b, 16, { ...idle, attack: true });
  const hit = e1.find((e) => e.kind === 'hit' && e.who === 'p');
  check(hit && hit.kind === 'hit' && (hit.damage === (hit.blocked ? FIGHT.blocked : FIGHT.hit)), 'golpe: 12 limpio o 3 parado');
  const after = b.o;
  stepBout(b, 16, { ...idle, attack: true });
  check(b.o === after, 'dentro de los 0,8 s no hay segundo golpe');
  run(b, FIGHT.cooldownMs - (b.t - t0) + 16);
  const e2 = stepBout(b, 16, { ...idle, attack: true });
  check(e2.some((e) => e.kind === 'hit' && e.who === 'p'), 'pasados 0,8 s, sí');
  const wall = fresh();
  run(wall, 600, { move: 1 });
  const blockedWall = stepBout(wall, 16, { ...idle, attack: true, clear: false });
  check(blockedWall.every((e) => e.kind !== 'hit') && wall.o === 100, 'algo sólido en medio: sin daño');
  run(wall, 3000, { clear: false });
  check(wall.p === 100, 'el rival tampoco atraviesa obstáculos');
}

// 3 · el rival: cada 1,2 s, 12 o 3 con guardia
{
  const b = fresh();
  run(b, 600, { move: 1 });
  const p0 = b.p;
  const hits = run(b, 2400).filter((e) => e.kind === 'hit' && e.who === 'o');
  check(hits.length === 2 && p0 - b.p === 24, `dos golpes limpios en 2,4 s (${hits.length}, ${p0 - b.p})`);
  const g = run(b, 1200, { guard: true }).filter((e) => e.kind === 'hit' && e.who === 'o');
  check(g.length === 1 && g[0].kind === 'hit' && g[0].blocked && g[0].damage === FIGHT.blocked, 'con guardia: 3');
  const pAt = b.p;
  const oAt = b.o;
  run(b, 1200, { guard: true, attack: true });
  check(b.o === oAt, 'con guardia no se golpea');
  check(b.p === pAt - FIGHT.blocked, 'guardia mantenida sigue parando');
  run(b, 16);
  check(!b.guard, 'soltar la guardia la baja: nada de defensa permanente');
}

// 4 · bloqueo del 30 %, reproducible y sin repetir tiradas al recargar
{
  const seq = (seed: number, n: number): boolean[] => {
    const b = createBout(seed, 79, 79.9, 78, 82);
    const out: boolean[] = [];
    while (out.length < n) {
      // Sólo cuentan las tiradas: aguante lleno, sin límite de tiempo ni golpes del rival.
      b.p = 100; b.o = 100; b.t = 0; b.nextP = 0;
      b.nextO = Infinity;
      for (const e of stepBout(b, FIGHT.cooldownMs, { ...idle, attack: true })) if (e.kind === 'hit' && e.who === 'p') out.push(e.blocked);
    }
    return out;
  };
  check(JSON.stringify(seq(11, 40)) === JSON.stringify(seq(11, 40)), 'misma semilla, mismas paradas');
  check(JSON.stringify(seq(11, 40)) !== JSON.stringify(seq(12, 40)), 'otra semilla, otras');
  const many = seq(3, 4000);
  const rate = many.filter(Boolean).length / many.length;
  check(rate > 0.27 && rate < 0.33, `para el ${Math.round(rate * 100)} % (≈30 %)`);
  // Recarga a mitad: la siguiente tirada es la misma que sin recargar.
  const a = createBout(99, 79, 79.9, 78, 82);
  for (let i = 0; i < 5; i++) stepBout(a, FIGHT.cooldownMs, { ...idle, attack: true });
  const entry: FightEntry = { day: DAY, round: 0, status: 'fighting', bout: a, settled: false };
  const loaded = parseFightEntry(JSON.parse(JSON.stringify(fightMemory(entry))))!;
  check(loaded.status === 'fighting' && loaded.bout!.rolls === a.rolls && loaded.bout!.p === a.p && loaded.bout!.o === a.o && loaded.bout!.t === a.t, 'recarga: el combate sigue donde iba');
  const x = stepBout(a, FIGHT.cooldownMs, { ...idle, attack: true });
  const y = stepBout(loaded.bout!, FIGHT.cooldownMs, { ...idle, attack: true });
  check(JSON.stringify(x) === JSON.stringify(y) && a.o === loaded.bout!.o, 'recargar no da otra tirada');
}

// 5 · desenlaces y liquidación, una sola vez
{
  const signed: FightEntry = { day: DAY, round: 0, status: 'fighting', settled: false };
  const won = settle(signed, 'won', 80)!;
  check(won.money === 20 && won.energy === 60 && won.entry.status === 'won' && won.entry.settled, 'victoria: +20 €, −20 de energía');
  check(settle(won.entry, 'won', 60) === null && settle(won.entry, 'lost', 60) === null, 'ya liquidada: nada más');
  const lost = settle(signed, 'lost', 80)!;
  check(lost.money === 0 && lost.energy === 55, 'derrota: sin dinero, −25');
  check(settle(signed, 'lost', 10)!.energy === 0, 'energía nunca negativa');
  const ret = settle(signed, 'retired', 80)!;
  check(ret.money === 0 && ret.energy === 70, 'retirada: −10');
  check(settle(signed, 'draw', 80)!.energy === 70 && settle(signed, 'draw', 80)!.money === 0, 'empate: sin premio, −10');
  const off = settle(signed, 'interrupted', 80)!;
  check(off.money === 0 && off.energy === 80 && off.entry.status === 'interrupted', 'redada: ni premio ni penalización; la noche queda gastada');
  check(!signUp({ ...ok, entry: off.entry }).ok, 'tras la redada no se vuelve a apuntar esa noche');
  check(ENERGY_COST.won === 20 && ENERGY_COST.lost === 25 && ENERGY_COST.retired === 10, 'costes del ticket');

  const w = fresh();
  w.o = 12; w.ox = 79.9;
  w.nextO = Infinity;
  let ev: ReturnType<typeof stepBout> = [];
  let guard = 0;
  while (!w.end && guard++ < 200) ev = stepBout(w, FIGHT.cooldownMs, { ...idle, attack: true });
  check(w.end === 'won' && ev.filter((e) => e.kind === 'end').length === 1, 'rival a 0: gana, un único fin');
  check(stepBout(w, 16, { ...idle, attack: true }).length === 0 && endBout(w, 'lost').length === 0, 'acabado: ni golpes ni otro desenlace');
  const l = fresh();
  l.p = 12; l.ox = 79.9; l.nextO = 0;
  run(l, 100);
  check(l.end === 'lost', 'jugador a 0: pierde');
  const r = fresh();
  check(stepBout(r, 16, { ...idle, retire: true, attack: true }).length === 1 && r.end === 'retired' && r.o === 100, 'retirarse acaba ya, sin golpe');
  const z = fresh();
  check(stepBout(z, 16, { ...idle, energy: 0 })[0]?.kind === 'end' && z.end === 'lost', 'energía del personaje a 0: derrota sin bloquear');
}

// 6 · al tiempo: gana quien conserve más; igualados, nadie
{
  const t = fresh();
  t.p = 50; t.o = 40; t.t = FIGHT.maxMs - 10; t.nextO = Infinity;
  stepBout(t, 16, idle);
  check(t.end === 'won', 'al tiempo con más aguante: gana');
  const l = fresh();
  l.p = 40; l.o = 50; l.t = FIGHT.maxMs - 10; l.nextO = Infinity;
  stepBout(l, 16, idle);
  check(l.end === 'lost', 'al tiempo con menos: pierde');
  const d = fresh();
  d.p = 64; d.o = 64; d.t = FIGHT.maxMs - 10; d.nextO = Infinity;
  stepBout(d, 16, idle);
  check(d.end === 'draw', 'igualados: empate');
}

// 7 · redada durante el combate (el aviso del vigía de la noche, en su minuto)
{
  const raidNight = { ...night, raidAt: r1[0] + 6 };
  check(raidAfterMs(raidNight, r1[0], 500) === 3000, 'aviso 6 min tras empezar el asalto: a los 3 s del combate');
  check(raidAfterMs(raidNight, r0[0], 500) === 20_000, 'aviso 40 min después: a los 20 s');
  check(raidAfterMs({ ...night, raidAt: r0[0] + 91 }, r0[0], 500) === null, 'aviso a más de 45 s de combate: no lo corta');
  check(raidAfterMs(night, r0[0], 500) === null, 'sin aviso, nada');
  const b = fresh();
  const ev = endBout(b, 'interrupted');
  check(ev.length === 1 && b.end === 'interrupted' && endBout(b, 'won').length === 0, 'interrumpido una vez; ningún desenlace después');
}

// 8 · guardado: lo dañado no entra; sin combate guardado, peleando cuenta como retirada
{
  check(parseFightEntry(undefined) === undefined && parseFightEntry({ day: 'x' }) === undefined && parseFightEntry({ day: 1, round: 0, status: 'raro' }) === undefined, 'guardado dañado: sin inscripción');
  check(parseFightEntry({ day: 1, round: 0, status: 'fighting' })!.status === 'retired', 'peleando sin combate guardado: retirada (se liquida una vez)');
  const s = parseFightEntry({ day: 1, round: 2, status: 'won', settled: true })!;
  check(s.status === 'won' && s.settled && !s.bout, 'liquidada vuelve liquidada');
}

// 9 · la pelea de la noche (NPC) no cambia: mismo calendario, mismas poses, misma pareja
{
  const before = JSON.stringify({ n: night, f: Array.from({ length: 200 }, (_, i) => fightFrame(night, START + i * 0.6)) });
  const b = fresh();
  run(b, 5000, { move: 1, attack: true });
  signUp(ok);
  settle({ day: DAY, round: 0, status: 'fighting', settled: false }, 'won', 80);
  const after = JSON.stringify({ n: night, f: Array.from({ length: 200 }, (_, i) => fightFrame(night, START + i * 0.6)) });
  check(before === after, 'combate del jugador y liquidación no tocan la noche ni sus poses');
}

console.log(`check-street-fight: OK · ${checks} comprobaciones`);
