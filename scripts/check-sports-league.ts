// FUN-03 · Competiciones de barrio (systems/SportsLeague) sobre la canasta (systems/Basketball) y los penaltis
// (systems/Futsal): rivales distintos, retos, concursos por división, pizarra, reconocimiento, premios una vez, la
// ventaja de entrenar sin ganar sola, el cansancio y su recuperación, y el guardado. Falla si no.
import assert from 'node:assert/strict';
import { getNpc } from '../src/data/npcs.ts';
import { REPUTATION_TRIGGERS } from '../src/data/reputation.ts';
import { chanceOf } from '../src/systems/Basketball.ts';
import { FUTSAL, kickOutcome } from '../src/systems/Futsal.ts';
import { settle, START_FITNESS } from '../src/systems/Fitness.ts';
import { apply as applyReputation } from '../src/systems/Reputation.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import {
  canChallenge, contestDone, DIVISIONS, emptySports, fame, fatigueBlocker, inContest, MAX_FATIGUE, parseSports, playerSkill, RIVALS, rivalGreeting,
  rivalOdds, rivalRound, rivalsOf, ROUND_FATIGUE, settleRound, SPORTS, weekOf, type SportsState,
} from '../src/systems/SportsLeague.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const SUN = 7; // día 7 = domingo (día 1 = lunes)
const SAT = 6;
let blocks = 0;

// A · Participantes con habilidades diferenciadas; las divisiones aprietan cada vez más.
{
  for (const sport of ['basket', 'penaltis'] as const) {
    const rs = rivalsOf(sport);
    assert.ok(rs.length >= 3, `${sport}: menos de tres rivales`);
    for (const r of rs) assert.ok(getNpc(r.npc).name, `${r.npc}: no existe`);
    const odds = rs.map((r) => rivalOdds(r, sport, emptySports()));
    assert.equal(new Set(odds).size, rs.length, `${sport}: rivales con la misma mano`);
    for (const r of rs) {
      assert.ok(rivalOdds(r, sport, emptySports(), 'barrio') < rivalOdds(r, sport, emptySports(), 'abierta'), 'barrio no es más fácil');
      assert.ok(rivalOdds(r, sport, emptySports(), 'abierta') < rivalOdds(r, sport, emptySports(), 'fuerte'), 'fuerte no es más difícil');
      assert.equal(rivalRound(r, sport, emptySports(), 3), rivalRound(r, sport, emptySports(), 3), 'la ronda de la semana cambia');
    }
    // Media de muchas semanas: el bueno mete más que el flojo.
    const avg = (npc: string): number => Array.from({ length: 200 }, (_, w) => rivalRound(RIVALS.find((x) => x.npc === npc)!, sport, emptySports(), w)).reduce((a, b) => a + b, 0) / 200;
    const sorted = [...rs].sort((a, b) => b.skill[sport]! - a.skill[sport]!);
    assert.ok(avg(sorted[0].npc) > avg(sorted.at(-1)!.npc) + 0.5, `${sport}: el mejor no mete más`);
  }
  for (const d of Object.values(DIVISIONS)) assert.ok(d.prizes[0] <= 20 && d.fee <= 5, 'premio o inscripción desmedidos');
  blocks++;
}

// B · Entrenar ayuda sin ganar solo: con la forma física sube la probabilidad real de meter (canasta) y lo que se le
// escapa al portero (penaltis), poco; y aun en plena forma hay semanas en que un rival bueno gana el reto.
{
  const fresh = playerSkill(START_FITNESS);
  const fit = playerSkill({ ...START_FITNESS, fitness: 80, stamina: 75 });
  const tired = playerSkill({ ...START_FITNESS, fitness: 80, stamina: 75, fatigue: 90 });
  assert.ok(fit > fresh && tired < fit, `forma ${fresh} → ${fit}; cansado ${tired}`);
  const spot = { id: 'x', point: 'x', label: 'x', ideal: 0.5, base: 0.62 };
  const p0 = chanceOf(spot, 0.47, fresh).chance;
  const p1 = chanceOf(spot, 0.47, fit).chance;
  assert.ok(p1 > p0 && p1 - p0 < 0.05, `canasta: ${p0} → ${p1}`);
  const rate = (skill: number): number => {
    const rng = seededRng(7);
    let n = 0;
    for (let i = 0; i < 4000; i++) if (kickOutcome(0.2, 0.8, 0.25, rng, skill).scored) n++;
    return n / 4000;
  };
  assert.ok(rate(fit) > rate(fresh) && rate(fit) - rate(fresh) <= FUTSAL.skillSlip, `penaltis: ${rate(fresh)} → ${rate(fit)}`);
  assert.equal(kickOutcome(0.2, 0.8, 0.25, seededRng(1)).kind, kickOutcome(0.2, 0.8, 0.25, seededRng(1), 0).kind, 'sin skill, como antes');
  // En plena forma, tirando bien (p real de canasta con buena mano): contra Kevin se gana a veces, no siempre.
  const kevin = RIVALS.find((r) => r.npc === 'kevin')!;
  const pMe = chanceOf(spot, 0.5, fit).chance * 0.9;
  let wins = 0;
  for (let w = 0; w < 300; w++) {
    const rng = seededRng(1000 + w);
    let mine = 0;
    for (let i = 0; i < SPORTS.basket.shots; i++) if (rng() < pMe) mine++;
    if (mine > rivalRound(kevin, 'basket', emptySports(), w, 'abierta', 'reto', spot.base)) wins++;
  }
  assert.ok(wins > 30 && wins < 270, `con buena forma se gana ${wins}/300: ni nunca ni siempre`);
  blocks++;
}

// C · Retos: uno por rival, deporte y semana; quedan en el récord (y el rival se pica); una ronda cortada no cuenta.
{
  let s: SportsState = emptySports();
  const cut = settleRound(s, { sport: 'basket', mode: 'challenge', rival: 'jeff', day: 2, made: 9, attempts: 6 });
  assert.equal(cut.challenge, undefined, 'ronda cortada cuenta');
  assert.ok(canChallenge(cut.state, 'jeff', 'basket', 2));
  const won = settleRound(s, { sport: 'basket', mode: 'challenge', rival: 'jeff', day: 2, made: 10, attempts: 10 });
  assert.ok(won.challenge?.won && won.money === 0, 'un reto no paga');
  assert.deepEqual(won.challenge.record, { won: 1, lost: 0 });
  s = won.state;
  assert.equal(canChallenge(s, 'jeff', 'basket', 3), false, 'otra vez la misma semana');
  assert.equal(settleRound(s, { sport: 'basket', mode: 'challenge', rival: 'jeff', day: 3, made: 10, attempts: 10 }).challenge, undefined, 'el mismo reto dos veces');
  assert.ok(canChallenge(s, 'jeff', 'basket', 9) && canChallenge(s, 'nerea', 'basket', 3));
  const jeff = RIVALS.find((r) => r.npc === 'jeff')!;
  assert.ok(rivalOdds(jeff, 'basket', s) > rivalOdds(jeff, 'basket', emptySports()), 'ganarle no le pica');
  assert.match(rivalGreeting(s, 'jeff', 'basket'), /ganado 1 vez/, 'no recuerda que le ganaste');
  const lost = settleRound(s, { sport: 'basket', mode: 'challenge', rival: 'jeff', day: 9, made: 0, attempts: 10 });
  assert.deepEqual(lost.challenge?.record, { won: 1, lost: 1 });
  assert.match(rivalGreeting(lost.state, 'jeff', 'basket'), /empatados/);
  assert.match(rivalGreeting(emptySports(), 'jeff', 'basket'), /a ver/, 'sin historia, saludo neutro');
  assert.equal(settleRound(s, { sport: 'basket', mode: 'challenge', rival: 'angel', day: 2, made: 10, attempts: 10 }).challenge, undefined, 'Ángel no juega a canasta');
  blocks++;
}

// D · Concursos: sólo en su día y su hora; inscripción una vez por semana y premio sólo a los dos primeros; el título se
// recuerda (fama) y da reputación una vez por concurso.
{
  assert.ok(inContest('basket', SUN, 11) && !inContest('basket', SUN, 13) && !inContest('basket', SAT, 11));
  assert.ok(inContest('penaltis', SAT, 10) && !inContest('penaltis', SUN, 10));
  const s0 = emptySports();
  const win = settleRound(s0, { sport: 'penaltis', mode: 'contest', division: 'barrio', day: SAT, made: 5, attempts: 5 });
  assert.equal(win.contest?.place, 1);
  assert.equal(win.money, DIVISIONS.barrio.prizes[0]);
  assert.ok(contestDone(win.state, 'penaltis', SAT) && win.state.titles.penaltis === 1);
  // La pizarra guarda el concurso tal cual quedó (cada rival con sus tantos de ese día).
  assert.deepEqual(win.state.contests[`penaltis:${weekOf(SAT)}`].field, Object.fromEntries(win.contest!.field.filter((x) => x.npc).map((x) => [x.npc, x.score])));
  const twice = settleRound(win.state, { sport: 'penaltis', mode: 'contest', division: 'fuerte', day: SAT, made: 5, attempts: 5 });
  assert.equal(twice.money, 0, 'el mismo concurso paga dos veces');
  assert.equal(twice.state.titles.penaltis, 1, 'el mismo concurso da dos títulos');
  const last = settleRound(s0, { sport: 'penaltis', mode: 'contest', division: 'fuerte', day: SAT, made: 0, attempts: 5 });
  assert.equal(last.contest?.place, rivalsOf('penaltis').length + 1);
  assert.equal(last.money, 0, 'último, con premio');
  const cut = settleRound(s0, { sport: 'penaltis', mode: 'contest', division: 'barrio', day: SAT, made: 4, attempts: 4 });
  assert.ok(!cut.contest && !contestDone(cut.state, 'penaltis', SAT), 'una ronda cortada cuenta en el concurso');
  assert.match(fame(win.state, 'penaltis', SAT + 7), /semana pasada/, 'no se reconoce el título de la semana pasada');
  assert.match(rivalGreeting(win.state, 'tere', 'penaltis'), /ganó el concurso/);
  // Reputación: el mismo concurso dos veces, una.
  const key = `contest:penaltis:${weekOf(SAT)}`;
  const once = applyReputation({}, 'vallesco', REPUTATION_TRIGGERS['contest-won'].delta, key, SAT);
  assert.deepEqual(applyReputation(once, 'vallesco', REPUTATION_TRIGGERS['contest-won'].delta, key, SAT), once, 'reputación dos veces por el mismo concurso');
  blocks++;
}

// E · Recuperación física: cada ronda de competición deja cansancio; con mucho no te apuntan; con las horas se pasa.
{
  const r = settleRound(emptySports(), { sport: 'basket', mode: 'challenge', rival: 'nerea', day: 2, made: 5, attempts: 10 });
  assert.equal(r.fatigue, ROUND_FATIGUE);
  assert.equal(settleRound(emptySports(), { sport: 'basket', mode: 'free', day: 2, made: 5, attempts: 10 }).fatigue, 0, 'un rato libre cansa como una competición');
  const worn = { ...START_FITNESS, fatigue: MAX_FATIGUE + 5, at: 1000 };
  assert.ok(fatigueBlocker(worn.fatigue), 'reventado, te apuntan');
  const rested = settle(worn, 1000 + 8 * 60);
  assert.equal(fatigueBlocker(rested.fatigue), null, `tras ocho horas sigue sin poder (${rested.fatigue})`);
  blocks++;
}

// F · Guardar y cargar: récord, retos, concursos y títulos vuelven igual; lo roto no tumba la partida.
{
  let s = settleRound(emptySports(), { sport: 'basket', mode: 'challenge', rival: 'kevin', day: 3, made: 8, attempts: 10 }).state;
  s = settleRound(s, { sport: 'basket', mode: 'contest', division: 'abierta', day: SUN, made: 9, attempts: 10 }).state;
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), sports: s }));
  const back = save.load()!.sports!;
  assert.deepEqual(back, s);
  assert.equal(canChallenge(back, 'kevin', 'basket', 3), false, 'el reto hecho vuelve a estar libre');
  assert.equal(contestDone(back, 'basket', SUN), true, 'el concurso hecho vuelve a estar libre');
  assert.deepEqual(parseSports('roto'), emptySports());
  assert.deepEqual(parseSports({ contests: { 'basket:0': { division: 'otra', score: 1, place: 1, prize: 1 } }, best: { basket: -1 } }), emptySports());
  assert.equal('sports' in createInitialState(), false, 'partida nueva con la clave');
  blocks++;
}

console.log(`check-sports-league: OK (${blocks} bloques)`);
