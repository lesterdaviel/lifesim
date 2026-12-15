// FUN-01 · El salón recreativo (systems/ArcadeLeague sobre el motor de clases, systems/Taekwondo): jugar, mejorar el
// récord, entrar en la clasificación, retar, el torneo de los sábados y que todo vuelva igual al cargar. Falla si no.
import assert from 'node:assert/strict';
import {
  ARCADE_GAMES, boardOf, canChallenge, DRILL_LEVEL_PER, emptyArcade, inTournament, levelFor, MAX_LEVEL, parseArcade, PIQUE,
  reactions, regularScore, REGULARS, scoreOf, settlePlay, TOURNAMENT, tournamentDone, weekOf, type ArcadeGame, type ArcadeState,
} from '../src/systems/ArcadeLeague.ts';
import { contactDelay, createDrill, drillDone, startKick, stepDrill, summarize, type Drill } from '../src/systems/Taekwondo.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

/** Juega una partida entera con el motor real: cada orden pulsada `late` ms tarde (0 = a tiempo); `skip` deja sin pulsar 1 de cada n. */
function play(game: ArcadeGame, level: number, late: number, skip = 0): ReturnType<typeof summarize> {
  const d: Drill = createDrill(1234, level * DRILL_LEVEL_PER, false, ARCADE_GAMES[game].drill, 'arcade-rhythm');
  const cues = d.cues.map((c) => ({ ...c }));
  let i = 0;
  for (let t = 0; t < 60_000 && !drillDone(d, t); t += 10) {
    const c = cues[i];
    if (c && t >= c.at - contactDelay(c.kick) + late) {
      if (!(skip && i % skip === 0) && c.kick !== 'guard') startKick(d, c.kick, c.leg, t);
      i++;
    }
    const guard = !!c && c.kick === 'guard' && t >= c.at - 60 && t <= c.at + 200;
    stepDrill(d, t, ARCADE_GAMES[game].drill === 'steps' ? 0 : 1, guard);
  }
  return summarize(d);
}
const gaps = (game: ArcadeGame, level: number): number => {
  const d = createDrill(1, level * DRILL_LEVEL_PER, false, ARCADE_GAMES[game].drill, 'arcade-rhythm');
  return d.cues[d.cues.length - 1].at - d.cues[0].at;
};
const SAT = 6; // Día 6 = sábado (día 1 = lunes).
let blocks = 0;

// A · Habilidad, no azar: con el motor real, a tiempo puntúa más que tarde y que saltándose órdenes; la misma partida
// jugada igual da lo mismo. Y la máquina se acelera con el nivel.
for (const game of ['rhythm', 'fight'] as const) {
  const good = play(game, 0, 0);
  const late = play(game, 0, 260);
  const lazy = play(game, 0, 0, 2);
  assert.ok(good.perfect > 0, `${game}: control, a tiempo hace perfectos`);
  assert.ok(scoreOf(good, 0) > scoreOf(late, 0), `${game}: tarde puntúa igual que a tiempo`);
  assert.ok(scoreOf(good, 0) > scoreOf(lazy, 0), `${game}: saltarse órdenes no cuesta`);
  assert.deepEqual(play(game, 0, 0), good, `${game}: la misma partida, el mismo resultado`);
  assert.ok(gaps(game, MAX_LEVEL) < gaps(game, 0), `${game}: el nivel alto no es más rápido`);
  assert.ok(scoreOf(good, 3) > scoreOf(good, 0), `${game}: el nivel no multiplica`);
  blocks++;
}

// B · Mejorar el récord sube el nivel; la clasificación pone tu récord entre los habituales.
{
  let s: ArcadeState = emptyArcade();
  assert.equal(levelFor(s, 'rhythm'), 0);
  assert.deepEqual(boardOf(s, 'rhythm', 0).map((r) => r.name).sort(), REGULARS.map((r) => r.tag).sort(), 'sin jugar, sólo los habituales');
  const first = settlePlay(s, { game: 'rhythm', mode: 'free', day: 2, level: 0, summary: { perfect: 6, good: 4, done: 1 } });
  assert.equal(first.score, 840);
  assert.ok(first.personalBest);
  s = first.state;
  assert.equal(s.best.rhythm, 840);
  assert.equal(s.plays.rhythm, 1);
  assert.equal(levelFor(s, 'rhythm'), 1, 'el récord sube el nivel');
  const worse = settlePlay(s, { game: 'rhythm', mode: 'free', day: 2, level: 1, summary: { perfect: 1, good: 0, done: 1 } });
  assert.equal(worse.personalBest, false);
  assert.equal(worse.state.best.rhythm, 840, 'una peor no baja el récord');
  assert.ok(boardOf(s, 'rhythm', 0).some((r) => r.you && r.score === 840), 'apareces en la clasificación');
  // Pasar a todos: «top» y la reacción del salón; a quién has superado, su pique la semana siguiente.
  const big = settlePlay(s, { game: 'rhythm', mode: 'free', day: 3, level: 6, summary: { perfect: 12, good: 0, done: 1 } });
  assert.ok(big.top && big.passed.length === REGULARS.length);
  assert.equal(boardOf(big.state, 'rhythm', 0)[0].you, true, 'primero de la tabla');
  assert.ok(reactions(big, (n) => n).length >= 1 + REGULARS.length);
  const dani = REGULARS.find((r) => r.npc === 'dani')!;
  assert.equal(regularScore(dani, 'rhythm', 0, big.state), regularScore(dani, 'rhythm', 0, s), 'el pique no cambia su récord de esta semana');
  assert.equal(regularScore(dani, 'rhythm', 1, big.state) - regularScore(dani, 'rhythm', 1, s), PIQUE, 'la semana siguiente aprieta');
  // Superarle dos veces la misma semana cuenta una.
  const again = settlePlay(big.state, { game: 'rhythm', mode: 'free', day: 4, level: 6, summary: { perfect: 12, good: 0, done: 1 } });
  assert.deepEqual(again.passed, []);
  blocks++;
}

// C · El reto: uno por rival, máquina y semana; ganarlo o perderlo queda apuntado; una partida cortada no cuenta.
{
  const s = emptyArcade();
  const iker = REGULARS.find((r) => r.npc === 'iker')!;
  const target = regularScore(iker, 'fight', 0, s);
  const cut = settlePlay(s, { game: 'fight', mode: 'challenge', rival: 'iker', day: 2, level: 0, summary: { perfect: 9, good: 0, done: 0.5 } });
  assert.equal(cut.challenge, undefined, 'cortada no cuenta');
  assert.ok(canChallenge(cut.state, 'iker', 'fight', 2));
  const lost = settlePlay(s, { game: 'fight', mode: 'challenge', rival: 'iker', day: 2, level: 0, summary: { perfect: 2, good: 0, done: 1 } });
  assert.deepEqual(lost.challenge, { npc: 'iker', target, won: false });
  assert.equal(canChallenge(lost.state, 'iker', 'fight', 3), false, 'otra vez la misma semana, no');
  assert.ok(canChallenge(lost.state, 'iker', 'fight', 9), 'la semana siguiente, sí');
  assert.ok(canChallenge(lost.state, 'dani', 'fight', 3), 'a otro rival, sí');
  const won = settlePlay(s, { game: 'fight', mode: 'challenge', rival: 'iker', day: 2, level: 6, summary: { perfect: 9, good: 0, done: 1 } });
  assert.equal(won.challenge?.won, true);
  assert.equal(won.money, 0, 'un reto no paga');
  blocks++;
}

// D · El torneo: sábados de 18 a 21, una vez por semana; premio moderado por puesto y sólo si acabas la partida.
{
  assert.equal(inTournament(SAT, 18 * 60 + 30), true);
  assert.equal(inTournament(SAT, 17 * 60 + 59), false);
  assert.equal(inTournament(SAT - 1, 19 * 60), false, 'el viernes, no');
  const s = emptyArcade();
  const win = settlePlay(s, { game: 'fight', mode: 'tournament', day: SAT, level: 6, summary: { perfect: 9, good: 0, done: 1 } });
  assert.equal(win.tournament?.place, 1);
  assert.equal(win.money, TOURNAMENT.prizes[0]);
  assert.ok(TOURNAMENT.prizes[0] <= 20, 'premio moderado');
  assert.ok(tournamentDone(win.state, SAT));
  const twice = settlePlay(win.state, { game: 'fight', mode: 'tournament', day: SAT, level: 6, summary: { perfect: 9, good: 0, done: 1 } });
  assert.equal(twice.money, 0, 'el mismo sábado no paga dos veces');
  const last = settlePlay(s, { game: 'fight', mode: 'tournament', day: SAT, level: 0, summary: { perfect: 1, good: 0, done: 1 } });
  assert.equal(last.tournament?.place, REGULARS.length + 1);
  assert.equal(last.money, 0, 'último, sin premio');
  assert.equal(levelFor(s, 'fight', 'tournament'), levelFor(s, 'fight') + 1, 'el torneo va un nivel por encima');
  blocks++;
}

// E · Guardar y cargar: récords, retos, piques y torneos vuelven igual; lo roto no tumba la partida.
{
  let s = settlePlay(emptyArcade(), { game: 'rhythm', mode: 'free', day: 3, level: 6, summary: { perfect: 12, good: 0, done: 1 } }).state;
  s = settlePlay(s, { game: 'fight', mode: 'challenge', rival: 'dani', day: 3, level: 0, summary: { perfect: 3, good: 1, done: 1 } }).state;
  s = settlePlay(s, { game: 'fight', mode: 'tournament', day: SAT, level: 0, summary: { perfect: 5, good: 2, done: 1 } }).state;
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), arcade: s }));
  const back = save.load()!.arcade!;
  assert.deepEqual(back, s);
  assert.deepEqual(boardOf(back, 'rhythm', weekOf(10)), boardOf(s, 'rhythm', weekOf(10)), 'la clasificación tras cargar');
  assert.equal(canChallenge(back, 'dani', 'fight', 3), false, 'el reto hecho sigue hecho');
  assert.deepEqual(parseArcade('roto'), emptyArcade());
  assert.deepEqual(parseArcade({ best: { rhythm: -5, fight: 900 }, challenges: { x: 'quizá' } }).best, { fight: 900 });
  assert.equal('arcade' in createInitialState(), false, 'partida nueva sin la clave');
  blocks++;
}

console.log(`check-arcade: OK (${blocks} bloques)`);
