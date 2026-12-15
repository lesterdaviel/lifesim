// FUN-03 · Competiciones de barrio sobre dos deportes que ya se juegan de verdad: los tiros a canasta de la pista de
// Ribera (systems/Basketball, ShootingSession) y la tanda de penaltis de Campo Alto (systems/Futsal, PenaltySession).
// Puro: sin Phaser; lo usan Menus, WorldScene, SaveSystem y scripts/check-sports-league.ts. Aquí no se juega nada: se
// eligen rivales, se comparan rondas y se recuerda (récord, retos, concursos, títulos). Boxeo y taekwondo ya tienen su
// torneo de academia (systems/Tournaments) y el fútbol sala su liga (systems/League): no se duplican.
import { hashSeed, seededRng } from './MetroDaily.ts';
import { weekIndex } from './Calendar.ts';

export type Sport = 'basket' | 'penaltis';
export type Division = 'barrio' | 'abierta' | 'fuerte';
export type SportMode = 'free' | 'challenge' | 'contest';

export interface SportDef {
  name: string;
  /** Tiros de una ronda de reto o concurso. */
  shots: number;
  /** El concurso: día de la semana (Calendar.weekIndex, 0 lunes … 6 domingo) y horas [desde, hasta). */
  contest: { weekday: number; from: number; to: number; title: string };
  /** Probabilidad de meter de un rival: base + lo que suma su habilidad (0–1). */
  odds: { base: number; skill: number };
}

export const SPORTS: Readonly<Record<Sport, SportDef>> = {
  basket: { name: 'Canasta', shots: 10, contest: { weekday: 6, from: 11, to: 13, title: 'Concurso de tiro del domingo' }, odds: { base: 0.3, skill: 0.45 } },
  penaltis: { name: 'Penaltis', shots: 5, contest: { weekday: 5, from: 10, to: 13, title: 'Concurso de penaltis del sábado' }, odds: { base: 0.35, skill: 0.4 } },
};

/** Divisiones del concurso: lo que aprietan los rivales, la inscripción y los premios (moderados: nunca un sueldo). */
export const DIVISIONS: Readonly<Record<Division, { label: string; scale: number; fee: number; prizes: readonly [number, number] }>> = {
  barrio: { label: 'de barrio', scale: 0.8, fee: 2, prizes: [8, 3] },
  abierta: { label: 'abierta', scale: 1, fee: 3, prizes: [12, 5] },
  fuerte: { label: 'fuerte', scale: 1.2, fee: 4, prizes: [18, 8] },
};

/** Los del barrio que juegan, cada uno con su mano (data/namedPeople.ts: les gusta el deporte). Skill 0–1. */
export interface Rival { npc: string; skill: Readonly<Partial<Record<Sport, number>>> }
export const RIVALS: readonly Rival[] = [
  { npc: 'kevin', skill: { basket: 0.75, penaltis: 0.5 } },
  { npc: 'nerea', skill: { basket: 0.6 } },
  { npc: 'jeff', skill: { basket: 0.4 } },
  { npc: 'angel', skill: { penaltis: 0.8 } },
  { npc: 'tere', skill: { penaltis: 0.55 } },
  { npc: 'olmo', skill: { penaltis: 0.35 } },
];
export const rivalsOf = (sport: Sport): Rival[] => RIVALS.filter((r) => r.skill[sport] !== undefined);

/** Lo que aprieta un rival por cada semana que le ganaste el reto: se pica, sin pasarse. */
export const PIQUE = 0.05;
/** Con más cansancio que esto (Fitness.fatigue, 0–100) no te dejan apuntarte: descansa antes. */
export const MAX_FATIGUE = 70;
/** El cansancio que deja una ronda de competición (se recupera con las horas, systems/Fitness.settle). */
export const ROUND_FATIGUE = 6;

export interface SportsState {
  v: 1;
  best: Partial<Record<Sport, number>>;
  /** `${npc}:${sport}:${week}` → cómo acabó el reto (uno por rival, deporte y semana). */
  challenges: Record<string, 'won' | 'lost'>;
  /** `${npc}:${sport}` → retos ganados y perdidos contra esa persona (lo que recuerda). */
  record: Record<string, { won: number; lost: number }>;
  /**
   * `${sport}:${week}` → el concurso de esa semana: división, tantos, puesto y premio (uno por semana: un premio), y cómo
   * quedó cada rival (`field`, npc → tantos), para que la pizarra diga lo que pasó y no otra cosa.
   */
  contests: Record<string, { division: Division; score: number; place: number; prize: number; field?: Record<string, number> }>;
  /** Concursos ganados por deporte. */
  titles: Partial<Record<Sport, number>>;
}

export const emptySports = (): SportsState => ({ v: 1, best: {}, challenges: {}, record: {}, contests: {}, titles: {} });
export const weekOf = (day: number): number => Math.floor((day - 1) / 7);

/**
 * La ventaja de entrenar (Fitness, 0–100): la forma física ayuda y el cansancio resta. De 0 a 1, para pasársela a la
 * sesión (systems/Basketball.chanceOf `skill`, systems/Futsal.kickOutcome `skill`): suma poco, no gana sola.
 */
export function playerSkill(f: { fitness: number; stamina: number; fatigue: number }): number {
  const form = (f.fitness * 0.6 + f.stamina * 0.4) / 100;
  return Math.max(0, Math.min(1, form * (1 - f.fatigue / 200)));
}

/** La probabilidad de meter de un rival esa semana: su mano, la división y su pique por las veces que le ganaste. */
export function rivalOdds(r: Rival, sport: Sport, s: SportsState, division: Division = 'abierta', spotBase = 1): number {
  const def = SPORTS[sport];
  const rec = s.record[`${r.npc}:${sport}`];
  const pique = Math.min(3, rec?.won ?? 0) * PIQUE;
  const p = (def.odds.base + def.odds.skill * (r.skill[sport] ?? 0) + pique) * DIVISIONS[division].scale * spotBase;
  return Math.max(0.05, Math.min(0.95, p));
}

/** Su ronda de esa semana (siempre la misma: tiene su día), tiro a tiro con su probabilidad. */
export function rivalRound(r: Rival, sport: Sport, s: SportsState, week: number, division: Division = 'abierta', salt = 'reto', spotBase = 1): number {
  const p = rivalOdds(r, sport, s, division, spotBase);
  const rng = seededRng(hashSeed('sports', sport, r.npc, week, division, salt));
  let made = 0;
  for (let i = 0; i < SPORTS[sport].shots; i++) if (rng() < p) made++;
  return made;
}

export function inContest(sport: Sport, day: number, hour: number): boolean {
  const c = SPORTS[sport].contest;
  return weekIndex(day) === c.weekday && hour >= c.from && hour < c.to;
}

export const canChallenge = (s: SportsState, npc: string, sport: Sport, day: number): boolean => !(`${npc}:${sport}:${weekOf(day)}` in s.challenges);
export const contestDone = (s: SportsState, sport: Sport, day: number): boolean => `${sport}:${weekOf(day)}` in s.contests;

/** Por qué no te dejan competir ahora (cansancio), o null. La salud ya la mira quien llama (GameState.exerciseBlocker). */
export const fatigueBlocker = (fatigue: number): string | null =>
  fatigue > MAX_FATIGUE ? 'Vas reventado de entrenar: descansa unas horas y vuelve. Así no te apuntan.' : null;

/** Lo que se juega al empezar (el menú de la pista o de la portería): un reto a alguien o el concurso de una división. */
export interface SportRound { sport: Sport; mode: Exclude<SportMode, 'free'>; rival?: string; division?: Division }
export const roundLabel = (r: SportRound): string => (r.mode === 'contest' ? `Concurso ${DIVISIONS[r.division ?? 'abierta'].label}` : 'Reto');

export interface RoundInput { sport: Sport; mode: SportMode; rival?: string; division?: Division; day: number; made: number; attempts: number; spotBase?: number }

export interface RoundResult {
  state: SportsState;
  personalBest: boolean;
  challenge?: { npc: string; theirs: number; won: boolean; record: { won: number; lost: number } };
  contest?: { place: number; prize: number; field: { name: string; npc?: string; score: number; you?: true }[]; title: boolean };
  money: number;
  /** El cansancio que deja (Fitness.fatigue). */
  fatigue: number;
}

/**
 * Liquida una ronda una sola vez: mejor marca, el reto (contra su ronda de esa semana; empate, gana quien defiende) y
 * el concurso (contra los de esa división; premio a los dos primeros, una vez por semana). Una ronda sin acabar
 * (menos tiros que `shots`) cuenta para la marca, pero no para reto ni concurso.
 */
export function settleRound(source: SportsState, p: RoundInput): RoundResult {
  const s: SportsState = structuredClone(source);
  const def = SPORTS[p.sport];
  const week = weekOf(p.day);
  const complete = p.attempts >= def.shots;
  const personalBest = complete && p.made > (s.best[p.sport] ?? -1);
  if (personalBest) s.best[p.sport] = p.made;
  const out: RoundResult = { state: s, personalBest, money: 0, fatigue: p.mode === 'free' ? 0 : ROUND_FATIGUE };
  if (p.mode === 'challenge' && p.rival && complete) {
    const key = `${p.rival}:${p.sport}:${week}`;
    const r = RIVALS.find((x) => x.npc === p.rival && x.skill[p.sport] !== undefined);
    if (r && !(key in s.challenges)) {
      const theirs = rivalRound(r, p.sport, source, week, 'abierta', 'reto', p.spotBase);
      const won = p.made > theirs;
      s.challenges[key] = won ? 'won' : 'lost';
      const rk = `${r.npc}:${p.sport}`;
      const rec = { won: (s.record[rk]?.won ?? 0) + (won ? 1 : 0), lost: (s.record[rk]?.lost ?? 0) + (won ? 0 : 1) };
      s.record[rk] = rec;
      out.challenge = { npc: r.npc, theirs, won, record: rec };
    }
  }
  const ck = `${p.sport}:${week}`;
  if (p.mode === 'contest' && complete && !(ck in s.contests)) {
    const division = p.division ?? 'abierta';
    const field: { name: string; npc?: string; score: number; you?: true }[] = [
      ...rivalsOf(p.sport).map((r) => ({ name: r.npc, npc: r.npc, score: rivalRound(r, p.sport, source, week, division, 'concurso', p.spotBase) })),
      { name: 'TÚ', score: p.made, you: true as const },
    ];
    field.sort((a, b) => b.score - a.score || (a.you ? 1 : b.you ? -1 : 0));
    const place = field.findIndex((x) => x.you) + 1;
    const prize = DIVISIONS[division].prizes[place - 1] ?? 0;
    s.contests[ck] = { division, score: p.made, place, prize, field: Object.fromEntries(field.filter((x) => x.npc).map((x) => [x.npc!, x.score])) };
    if (place === 1) s.titles[p.sport] = (s.titles[p.sport] ?? 0) + 1;
    out.contest = { place, prize, field, title: place === 1 };
    out.money = prize;
  }
  return out;
}

/** Lo que te dice un rival antes del reto, según lo que ha pasado entre vosotros (reconocimiento de lo anterior). */
export function rivalGreeting(s: SportsState, npc: string, sport: Sport): string {
  const rec = s.record[`${npc}:${sport}`];
  const titles = s.titles[sport] ?? 0;
  if (rec && rec.won > rec.lost) return `«Otra vez tú. Ya me has ganado ${rec.won} ${rec.won === 1 ? 'vez' : 'veces'}; hoy no.»`;
  if (rec && rec.lost > rec.won) return `«¿Vienes a por la revancha? Vas ${rec.won}–${rec.lost}.»`;
  if (rec) return `«Vamos empatados a ${rec.won}. Ésta desempata.»`;
  if (titles > 0) return `«Así que tú eres quien ganó el concurso. A ver qué tal.»`;
  return '«Venga, a ver qué sabes hacer.»';
}

/** Cómo se sabe en el barrio: el campeón de la semana pasada y los títulos (en el menú y al acabar). */
export function fame(s: SportsState, sport: Sport, day: number): string {
  const last = s.contests[`${sport}:${weekOf(day) - 1}`];
  const titles = s.titles[sport] ?? 0;
  if (last?.place === 1) return `Ganaste el concurso de la semana pasada (${DIVISIONS[last.division].label}): te tienen fichado.`;
  if (titles) return `Llevas ${titles} ${titles === 1 ? 'concurso ganado' : 'concursos ganados'}.`;
  return '';
}

/** Lo guardado, validado: lo que no se entiende se descarta. */
export function parseSports(v: unknown): SportsState {
  const out = emptySports();
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  const obj = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {});
  for (const sp of ['basket', 'penaltis'] as const) {
    if (num(obj(r.best)[sp])) out.best[sp] = obj(r.best)[sp] as number;
    if (num(obj(r.titles)[sp])) out.titles[sp] = obj(r.titles)[sp] as number;
  }
  for (const [k, c] of Object.entries(obj(r.challenges))) if (c === 'won' || c === 'lost') out.challenges[k] = c;
  for (const [k, x] of Object.entries(obj(r.record))) { const o = obj(x); if (num(o.won) && num(o.lost)) out.record[k] = { won: o.won, lost: o.lost }; }
  for (const [k, x] of Object.entries(obj(r.contests))) {
    const o = obj(x);
    if (!((o.division === 'barrio' || o.division === 'abierta' || o.division === 'fuerte') && num(o.score) && num(o.place) && num(o.prize))) continue;
    const field = Object.fromEntries(Object.entries(obj(o.field)).filter((e): e is [string, number] => num(e[1])));
    out.contests[k] = { division: o.division, score: o.score, place: o.place, prize: o.prize, ...(Object.keys(field).length ? { field } : {}) };
  }
  return out;
}
