// FUN-01 · El salón recreativo como sitio al que volver. Puro: sin Phaser; lo usan Menus, WorldScene y
// scripts/check-arcade.ts. Las partidas son las de siempre del motor de clases (systems/Taekwondo: la máquina de ritmo,
// el tablero de pasos; la de lucha, golpes y guardia a tiempo): aquí sólo se puntúan y se recuerdan.
import { hashSeed, seededRng } from './MetroDaily.ts';
import { weekIndex } from './Calendar.ts';
import type { DrillSet, DrillSummary } from './Taekwondo.ts';

export type ArcadeGame = 'rhythm' | 'fight';
export type ArcadeMode = 'free' | 'challenge' | 'tournament';

export interface ArcadeGameDef {
  name: string;
  /** El motor de clases que la juega y el puesto (data/stations.ts) donde se planta el jugador. */
  drill: DrillSet;
  station: 'rhythm' | 'arcade';
  /** La actividad de siempre (data/activities.ts) que ahora abre el juego: precio por partida. */
  activity: string;
  /** Puntos de récord por cada nivel de la máquina: se acelera a medida que mejoras. */
  levelStep: number;
}

export const ARCADE_GAMES: Readonly<Record<ArcadeGame, ArcadeGameDef>> = {
  rhythm: { name: 'Máquina de ritmo', drill: 'steps', station: 'rhythm', activity: 'arcade-rhythm', levelStep: 450 },
  fight: { name: 'Máquina de lucha', drill: 'punches', station: 'arcade', activity: 'arcade-fight', levelStep: 350 },
};

export const MAX_LEVEL = 6;
/** Cada nivel de la máquina son cuatro del motor de clases: se nota el compás. */
export const DRILL_LEVEL_PER = 4;
const POINTS = { perfect: 100, good: 60 } as const;

/** Los habituales (data/namedPeople.ts, con «gaming» entre lo que les gusta): su récord base y lo que mejoran. */
export interface Regular { npc: string; tag: string; base: Readonly<Record<ArcadeGame, number>>; perWeek: number }
export const REGULARS: readonly Regular[] = [
  { npc: 'dani', tag: 'DAN', base: { rhythm: 1500, fight: 1050 }, perWeek: 40 },
  { npc: 'iker', tag: 'IKR', base: { rhythm: 1000, fight: 1400 }, perWeek: 35 },
];
/** Lo que aprietan la semana siguiente por cada vez que les pasaste por encima. */
export const PIQUE = 220;

/** El torneo: los sábados de 18 a 21, una inscripción por semana; los habituales vienen con su mejor día. */
export const TOURNAMENT = { day: 5, hours: [18, 21] as const, fee: 3, prizes: [15, 6] as const, edge: 200 };

export interface ArcadeState {
  v: 1;
  best: Partial<Record<ArcadeGame, number>>;
  plays: Partial<Record<ArcadeGame, number>>;
  /** `${npc}:${game}` → cuántas semanas les has superado y la última (no cuenta dos veces la misma semana). */
  beaten: Record<string, { n: number; week: number }>;
  /** `${npc}:${game}:${week}` → cómo acabó el reto (uno por semana y rival). */
  challenges: Record<string, 'won' | 'lost'>;
  /** Semana → la inscripción del torneo y cómo quedaste. */
  tournaments: Record<string, { game: ArcadeGame; score: number; place: number }>;
}

export const emptyArcade = (): ArcadeState => ({ v: 1, best: {}, plays: {}, beaten: {}, challenges: {}, tournaments: {} });
export const weekOf = (day: number): number => Math.floor((day - 1) / 7);

/** Nivel de la máquina: sube con tu récord, hasta MAX_LEVEL. En el torneo, el más alto que hayas alcanzado + 1. */
export function levelFor(s: ArcadeState, game: ArcadeGame, mode: ArcadeMode = 'free'): number {
  const base = Math.min(MAX_LEVEL, Math.floor((s.best[game] ?? 0) / ARCADE_GAMES[game].levelStep));
  return mode === 'tournament' ? Math.min(MAX_LEVEL, base + 1) : base;
}

/** Los puntos: 100 por perfecto, 60 por bueno, por el multiplicador del nivel. Sin azar: sólo lo que se hizo a tiempo. */
export function scoreOf(s: Pick<DrillSummary, 'perfect' | 'good'>, level: number): number {
  return Math.round((s.perfect * POINTS.perfect + s.good * POINTS.good) * (1 + 0.25 * level));
}

/** Su récord esta semana: base + lo que mejora + un poco de su día (con semilla) + el pique de las veces que le ganaste. */
export function regularScore(r: Regular, game: ArcadeGame, week: number, s: ArcadeState): number {
  const day = Math.floor(seededRng(hashSeed('arcade', r.npc, game, week))() * 150);
  const b = s.beaten[`${r.npc}:${game}`];
  const pique = b ? (b.week < week ? b.n : b.n - 1) * PIQUE : 0;
  return r.base[game] + r.perWeek * week + day + Math.max(0, pique);
}

export interface BoardRow { name: string; npc?: string; score: number; you?: true }

/** La clasificación local de esa máquina esta semana: los habituales y tu récord, de mayor a menor. */
export function boardOf(s: ArcadeState, game: ArcadeGame, week: number): BoardRow[] {
  const rows: BoardRow[] = REGULARS.map((r) => ({ name: r.tag, npc: r.npc, score: regularScore(r, game, week, s) }));
  if (s.best[game] !== undefined) rows.push({ name: 'TÚ', score: s.best[game]!, you: true });
  return rows.sort((a, b) => b.score - a.score);
}

export function inTournament(day: number, minute: number): boolean {
  const h = minute / 60;
  return weekIndex(day) === TOURNAMENT.day && h >= TOURNAMENT.hours[0] && h < TOURNAMENT.hours[1];
}

export interface PlayInput { game: ArcadeGame; mode: ArcadeMode; rival?: string; day: number; level: number; summary: Pick<DrillSummary, 'perfect' | 'good' | 'done'> }

export interface PlayResult {
  state: ArcadeState;
  score: number;
  personalBest: boolean;
  /** Primero de la clasificación (por encima de los habituales). */
  top: boolean;
  /** A quién has superado esta semana por primera vez. */
  passed: string[];
  challenge?: { npc: string; target: number; won: boolean };
  tournament?: { place: number; prize: number; field: BoardRow[] };
  /** Dinero del premio (sólo el torneo; nunca más que una partida de nada). */
  money: number;
}

/**
 * Liquida una partida una vez: puntos, récord, a quién superas (y su pique de la semana que viene), el reto y el torneo.
 * Una partida cortada (Esc antes de acabar) puntúa lo hecho, pero no cuenta para reto ni torneo.
 */
export function settlePlay(source: ArcadeState, p: PlayInput): PlayResult {
  const s: ArcadeState = structuredClone(source);
  const week = weekOf(p.day);
  const score = scoreOf(p.summary, p.level);
  const complete = p.summary.done >= 1;
  const before = boardOf(source, p.game, week);
  s.plays[p.game] = (s.plays[p.game] ?? 0) + 1;
  const personalBest = score > (s.best[p.game] ?? 0);
  if (personalBest) s.best[p.game] = score;
  const passed: string[] = [];
  for (const r of REGULARS) {
    const key = `${r.npc}:${p.game}`;
    if (score > regularScore(r, p.game, week, source) && s.beaten[key]?.week !== week) {
      s.beaten[key] = { n: (s.beaten[key]?.n ?? 0) + 1, week };
      passed.push(r.npc);
    }
  }
  const top = score > (before.find((x) => !x.you)?.score ?? 0);
  const out: PlayResult = { state: s, score, personalBest, top, passed, money: 0 };
  if (p.mode === 'challenge' && p.rival && complete) {
    const key = `${p.rival}:${p.game}:${week}`;
    const r = REGULARS.find((x) => x.npc === p.rival);
    if (r && !(key in s.challenges)) {
      const target = regularScore(r, p.game, week, source);
      s.challenges[key] = score > target ? 'won' : 'lost';
      out.challenge = { npc: r.npc, target, won: score > target };
    }
  }
  if (p.mode === 'tournament' && complete && !(String(week) in s.tournaments)) {
    const field: BoardRow[] = [
      ...REGULARS.map((r) => ({ name: r.tag, npc: r.npc, score: regularScore(r, p.game, week, source) + TOURNAMENT.edge })),
      { name: 'TÚ', score, you: true as const },
    ].sort((a, b) => b.score - a.score);
    const place = field.findIndex((x) => x.you) + 1;
    s.tournaments[String(week)] = { game: p.game, score, place };
    out.tournament = { place, prize: TOURNAMENT.prizes[place - 1] ?? 0, field };
    out.money = out.tournament.prize;
  }
  return out;
}

/** Lo que pasa en el salón con una buena partida: la gente que mira reacciona según lo que has hecho. */
export function reactions(r: PlayResult, nameOf: (npc: string) => string): string[] {
  const out: string[] = [];
  if (r.tournament?.place === 1) out.push('El salón entero aplaude. Alguien grita tu nombre de la tabla como si fuera un fichaje.');
  else if (r.top) out.push('Un chaval que miraba por encima de tu hombro se gira hacia sus amigos: «¡Ha pasado a todos!».');
  else if (r.personalBest) out.push('Detrás, alguien silba bajito. Tu récord sube en la pantalla.');
  for (const npc of r.passed) out.push(`Tu nombre queda por encima del de ${nameOf(npc)}. Eso no lo va a dejar así.`);
  return out;
}

/** Puede retar a ese habitual en esa máquina esta semana (uno por semana). */
export const canChallenge = (s: ArcadeState, npc: string, game: ArcadeGame, day: number): boolean => !(`${npc}:${game}:${weekOf(day)}` in s.challenges);
export const tournamentDone = (s: ArcadeState, day: number): boolean => String(weekOf(day)) in s.tournaments;

/** Lo guardado, validado: lo que no se entiende se descarta. */
export function parseArcade(v: unknown): ArcadeState {
  const out = emptyArcade();
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  const nums = (o: unknown): Partial<Record<ArcadeGame, number>> => {
    const x: Partial<Record<ArcadeGame, number>> = {};
    if (typeof o === 'object' && o) for (const g of ['rhythm', 'fight'] as const) { const n = (o as Record<string, unknown>)[g]; if (typeof n === 'number' && Number.isFinite(n) && n >= 0) x[g] = n; }
    return x;
  };
  out.best = nums(r.best);
  out.plays = nums(r.plays);
  if (typeof r.beaten === 'object' && r.beaten) for (const [k, b] of Object.entries(r.beaten)) {
    const o = b as Record<string, unknown>;
    if (typeof o?.n === 'number' && typeof o?.week === 'number') out.beaten[k] = { n: o.n, week: o.week };
  }
  if (typeof r.challenges === 'object' && r.challenges) for (const [k, c] of Object.entries(r.challenges)) if (c === 'won' || c === 'lost') out.challenges[k] = c;
  if (typeof r.tournaments === 'object' && r.tournaments) for (const [k, t] of Object.entries(r.tournaments)) {
    const o = t as Record<string, unknown>;
    if ((o?.game === 'rhythm' || o?.game === 'fight') && typeof o.score === 'number' && typeof o.place === 'number') out.tournaments[k] = { game: o.game, score: o.score, place: o.place };
  }
  return out;
}
