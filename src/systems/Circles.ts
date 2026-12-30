// Sin Phaser: lo usan WorldScene, GameState, SaveSystem, Agenda y scripts/check-circles.ts.
import { CIRCLES, PAIR_PLANS, RESERVE_LINES, type CircleId, type NightStatus, type VelaDelta } from '../data/circles.ts';
import { POPUPS } from '../data/popups.ts';
import { outingStatus, type NpcLifeState } from './NpcAging.ts';
import { whenLabel } from './Phone.ts';
import { upcoming } from './PopUps.ts';
import { RAP, type RapState } from './Rap.ts';
import { editionFrom, pastDate, rainedOut, type CareerEnv } from './RapCareer.ts';
import type { StoryState } from './Story.ts';

/**
 * A quién conoces (data/circles.ts). Se entra en un círculo por hechos que ya guarda su sistema: haber cogido turno o
 * animado en «A ras de suelo» (GameState.rap) y lo decidido en las quedadas de Sara en la Órbita (GameState.stories).
 * Aquí sólo se guarda lo que no está en otro sitio: el turno que Vela te tiene guardado, si la dejaste plantada y las
 * últimas noches de los que quedan sin ti. El nocturno entero (invitar, rehusar, faltar, reconciliarse) es de la
 * historia de Sara: por eso una falta en uno no toca el otro.
 */

export interface Reserve {
  day: number;
  status: 'offered' | 'accepted';
  /** El día en que se ofreció. */
  made: number;
  asked?: true;
  reminded?: true;
  /** Viene de una edición que se llevó la lluvia. */
  rained?: true;
}

/** Una noche en que dos habían quedado, y cómo acabó. */
export interface Night {
  day: number;
  outing: string;
  status: NightStatus;
}

export interface CirclesState {
  v: 1;
  reserve?: Reserve;
  /** Hasta ese día (incluido) no te vuelve a ofrecer turno. */
  after?: number;
  /** El día en que la dejaste plantada, hasta que le pidas perdón. */
  missed?: number;
  nights: Night[];
  /** El último día (de personaje) ya repasado. */
  nightDay: number;
  /** Quién ha contado ya qué noche: npc → día de la noche. */
  told: Record<string, number>;
}

const DAY = 1440;
const def = POPUPS.find((p) => p.id === RAP.popup)!;
const OPEN = def.hours[0] * 60;
/** Lo más tarde que se puede empezar un turno (WorldScene.talkCorro). */
const LAST = def.hours[1] * 60 - RAP.minutes;
const UNTIL = `${Math.floor(LAST / 60)}:${String(LAST % 60).padStart(2, '0')}`;
/** Cuánto se acuerda Vela de lo que hiciste. */
export const FACT_DAYS = 28;
/** Confianza mínima con ella: tras un plantón no se llega sin hablarlo. */
export const MIN_TRUST = 2;
const MAX_NIGHTS = 4;
/** Hasta cuándo se cuenta una noche, y cuántas se repasan tras un salto de días. */
const NIGHT_DAYS = 7;

export const emptyCircles = (): CirclesState => ({ v: 1, nights: [], nightDay: 0, told: {} });

const fill = (text: string, vars: Readonly<Record<string, string>>): string => {
  const out = text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
  return out.charAt(0).toUpperCase() + out.slice(1);
};

// ------------------------------------------------------------ hechos

export interface Fact {
  id: string;
  /** Sin fecha si su sistema no la guarda. */
  day?: number;
}

/** Los hechos de un círculo que cumple esta partida, en el orden de data/circles.ts. Vacío: no eres de ahí. */
export function factsOf(circle: CircleId, rap: RapState, stories: StoryState): Fact[] {
  if (circle === 'nocturno') return CIRCLES.nocturno.facts.filter((id) => Object.hasOwn(stories.sara?.decisions ?? {}, id)).map((id) => ({ id }));
  const played = Math.max(0, ...Object.keys(rap.editions).map(Number));
  const days: Record<string, number> = { turno: played, animo: rap.cheered ?? 0 };
  return CIRCLES.underground.facts.filter((id) => days[id] > 0).map((id) => ({ id, day: days[id] }));
}

/** Lo que Vela nombra al invitarte: un hecho reciente de una edición anterior a `before`. */
export function reserveFact(rap: RapState, before: number): Fact | undefined {
  return factsOf('underground', rap, {}).find((f) => f.day! < before && before - f.day! <= FACT_DAYS);
}

function why(rap: RapState, before: number): string {
  const f = reserveFact(rap, before);
  if (!f) return 'eres de los de siempre';
  const text = fill(RESERVE_LINES.why[f.id as keyof typeof RESERVE_LINES.why], { fecha: pastDate(f.day!) });
  return text.charAt(0).toLowerCase() + text.slice(1);
}

// ------------------------------------------------------------ el turno guardado

export const offerText = (r: Reserve, rap: RapState, today: number): string =>
  fill(r.rained ? RESERVE_LINES.rained : RESERVE_LINES.offer, { por: why(rap, r.made), cuando: whenLabel(r.day, today), hasta: UNTIL });
export const greetText = (r: Reserve, rap: RapState): string => fill(RESERVE_LINES.greet, { por: why(rap, r.day) });
export const summaryText = (r: Reserve, today: number): string => fill(RESERVE_LINES.summary, { cuando: whenLabel(r.day, today), hasta: UNTIL });
/** El turno que hay guardado para hoy, aceptado. */
export const reserveToday = (c: CirclesState, day: number): Reserve | null => (c.reserve?.day === day && c.reserve.status === 'accepted' ? c.reserve : null);

export interface Answered {
  state: CirclesState;
  reply: string;
  /** Lo que mueve con Vela, si algo. */
  delta?: VelaDelta;
}

/** Contesta a la oferta. Una segunda respuesta (doble toque, tarde) no cambia nada. */
export function answerReserve(c: CirclesState, yes: boolean, today: number): Answered {
  const { reserve, ...rest } = c;
  if (reserve?.status !== 'offered') return { state: c, reply: RESERVE_LINES.settled };
  if (!yes) return { state: { ...rest, after: reserve.day }, reply: RESERVE_LINES.declined };
  return { state: { ...rest, reserve: { ...reserve, status: 'accepted' } }, reply: fill(RESERVE_LINES.accepted, { cuando: whenLabel(reserve.day, today), hasta: UNTIL }) };
}

/** Deja un turno ya aceptado. Con tiempo no cuesta nada; el mismo día, un poco. Nunca es un plantón. */
export function cancelReserve(c: CirclesState, today: number): Answered {
  const { reserve, ...rest } = c;
  if (reserve?.status !== 'accepted') return { state: c, reply: RESERVE_LINES.settled };
  const late = reserve.day <= today;
  return { state: { ...rest, after: reserve.day }, reply: late ? RESERVE_LINES.cancelledLate : RESERVE_LINES.cancelled, ...(late ? { delta: 'late' as const } : {}) };
}

/** Pedirle perdón, en persona: vuelve a ofrecerte turno desde mañana. */
export function forgive(c: CirclesState, today: number): Answered {
  const { missed, ...rest } = c;
  if (missed === undefined) return { state: c, reply: RESERVE_LINES.settled };
  return { state: { ...rest, after: today }, reply: RESERVE_LINES.forgiven, delta: 'sorry' };
}

export interface CirclesEnv {
  rap: RapState;
  /** Su número y la confianza que te tiene. */
  contact: boolean;
  trust: number;
  free: CareerEnv['free'];
  rain: CareerEnv['rain'];
}

export interface Settled {
  state: CirclesState;
  mail: string[];
  delta?: 'kept' | 'missed';
}

/**
 * Un minuto, o un salto de días: cierra el turno guardado al que ya no se llega (ocupado, plantón, o la lluvia, que lo
 * pasa a otra fecha), ofrece el siguiente si toca y dice lo que Vela manda al móvil. Repetirlo no repite nada.
 */
export function settleReserve(c: CirclesState, now: number, env: CirclesEnv): Settled {
  const today = Math.floor(now / DAY) + 1;
  const minute = now % DAY;
  const mail: string[] = [];
  let out = c;
  let delta: Settled['delta'];
  const r = c.reserve;
  if (r) {
    const { reserve: _, ...rest } = c;
    const came = String(r.day) in env.rap.editions;
    if (came || now >= (r.day - 1) * DAY + LAST) {
      // Un turno a medias también es haber ido.
      const here = came || env.rap.open?.day === r.day;
      if (here || r.status === 'offered') {
        out = { ...rest, after: r.day };
        if (here && r.status === 'accepted') delta = 'kept';
      } else if (rainedOut(r.day, LAST - OPEN, env.rain)) {
        const day = editionFrom(Math.max(r.day, today - 1) + 1, env.free, () => true);
        out = { ...rest, reserve: { day, status: 'offered', made: r.made, rained: true } };
      } else {
        out = { ...rest, missed: r.day };
        delta = 'missed';
        mail.push(fill(RESERVE_LINES.missed, { hasta: UNTIL }));
      }
    }
  }
  if (!out.reserve && out.missed === undefined && env.contact && env.trust >= MIN_TRUST && today > (out.after ?? 0) && reserveFact(env.rap, today)) {
    out = { ...out, reserve: { day: editionFrom(today + 1, env.free, () => true), status: 'offered', made: today } };
  }
  const live = out.reserve;
  if (live && env.contact && minute >= 10 * 60 && minute < 22 * 60) {
    if (live.status === 'offered' && !live.asked) {
      mail.push(offerText(live, env.rap, today));
      out = { ...out, reserve: { ...live, asked: true } };
    } else if (live.status === 'accepted' && live.day === today && !live.reminded && minute < LAST) {
      mail.push(fill(RESERVE_LINES.reminder, { hasta: UNTIL }));
      out = { ...out, reserve: { ...live, reminded: true } };
    }
  }
  return { state: out, mail: env.contact ? mail : [], ...(delta ? { delta } : {}) };
}

/** Lo aceptado, para la agenda y para que ningún otro plan caiga encima. */
export function reserveDate(c: CirclesState | undefined): { key: string; day: number; from: number; until: number; title: string } | null {
  const r = c?.reserve;
  return r?.status === 'accepted' ? { key: `rap:turno:${r.day}`, day: r.day, from: OPEN, until: LAST, title: RESERVE_LINES.title } : null;
}

// ------------------------------------------------------------ los que quedan sin ti

/** Apunta cómo acabaron las noches ya pasadas (`today`, día de personaje), las últimas tras un salto. Una vez cada una. */
export function settleNights(c: CirclesState, today: number, life: NpcLifeState | undefined): CirclesState {
  if (today - 1 <= c.nightDay) return c;
  const nights = [...c.nights];
  for (let day = Math.max(1, c.nightDay + 1, today - NIGHT_DAYS); day < today; day++) {
    for (const { outing } of PAIR_PLANS) {
      const status = outingStatus(outing, day, life);
      if (status) nights.push({ day, outing, status });
    }
  }
  return { ...c, nights: nights.slice(-MAX_NIGHTS), nightDay: today - 1 };
}

/** Lo que cuenta `npc` de su última noche, una vez. Null si no hay nada reciente o ya lo contó. */
export function nightLine(c: CirclesState, npc: string, today: number): { line: string; state: CirclesState } | null {
  const night = [...c.nights].reverse().find((n) => PAIR_PLANS.some((p) => p.outing === n.outing && p.npcs.includes(npc)));
  if (!night || night.day >= today || today - night.day > NIGHT_DAYS || (c.told[npc] ?? 0) >= night.day) return null;
  const says = PAIR_PLANS.find((p) => p.outing === night.outing)!.says[npc][night.status];
  return { line: fill(says, { cuando: night.day === today - 1 ? 'anoche' : pastDate(night.day) }), state: { ...c, told: { ...c.told, [npc]: night.day } } };
}

// ------------------------------------------------------------ guardado

const obj = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});

/** Lo guardado, pieza a pieza: lo que no se entiende, o es de un futuro imposible, se descarta sin tirar lo demás. */
export function parseCircles(v: unknown, today: number): CirclesState {
  const raw = obj(v);
  const out = emptyCircles();
  const past = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= today;
  const soon = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= today + 90;
  const r = obj(raw.reserve);
  if (soon(r.day) && past(r.made) && (r.status === 'offered' || r.status === 'accepted') && upcoming(def.location, r.day, 1).some((e) => e.id === def.id)) {
    out.reserve = { day: r.day, status: r.status, made: r.made, ...(r.asked === true ? { asked: true as const } : {}), ...(r.reminded === true ? { reminded: true as const } : {}), ...(r.rained === true ? { rained: true as const } : {}) };
  }
  if (soon(raw.after)) out.after = raw.after;
  if (past(raw.missed) && !out.reserve) out.missed = raw.missed;
  if (past(raw.nightDay)) out.nightDay = raw.nightDay;
  for (const n of Array.isArray(raw.nights) ? raw.nights.map(obj) : []) {
    const plan = PAIR_PLANS.find((p) => p.outing === n.outing);
    if (plan && past(n.day) && (n.status === 'kept' || n.status === 'lluvia' || n.status === 'turno') && n.day > (out.nights.at(-1)?.day ?? 0)) {
      out.nights.push({ day: n.day, outing: plan.outing, status: n.status });
    }
  }
  out.nights = out.nights.slice(-MAX_NIGHTS);
  const told = obj(raw.told);
  for (const npc of PAIR_PLANS.flatMap((p) => p.npcs)) if (Object.hasOwn(told, npc) && past(told[npc])) out.told[npc] = told[npc] as number;
  return out;
}
