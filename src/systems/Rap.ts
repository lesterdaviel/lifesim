// Sin Phaser: lo usan WorldScene, world/CorroView, GameState, SaveSystem y scripts/check-corro.ts y check-duelo.ts.
import { BEAT_MS } from '../audio/beat.ts';
import { ATTACKS, HOST, LIVE_BARS, MCS, RAP_CAST, RESOURCES, RIVALS, RIVAL_STYLE, type Attack, type Reply, type Rival } from '../data/rap.ts';
import { hashSeed, seededRng } from './MetroDaily.ts';
import { STREET_ACTS } from '../data/streetActs.ts';
import type { Career } from './RapCareer.ts';
import { castAt, cartelWeek } from './StreetActs.ts';

/**
 * Las reglas de «A ras de suelo» (data/rap.ts). Una edición es el día en que se celebra. Entre los MC, las rondas salen
 * del reloj (liveAt: no guarda nada y sigue aunque nadie mire). El turno del jugador son tres intercambios contra la
 * marca del rival: devolver lo que te dicen (0–2), cambiar de recurso desde el segundo (0–1) y rematar en el cuarto
 * pulso (0–1; sin compás, va solo). Pasar la marca gana; igualarla pide una réplica más, sólo por contenido. Rival,
 * marca, ataques y orden salen del día; cada intercambio resuelto se guarda, y el turno acabado se apunta una vez.
 */
export const RAP = {
  popup: 'a-ras-de-suelo',
  act: 'corro-olmo',
  exchanges: 3,
  /** Lo más que se puede sacar: 3×2 de contenido, 2 de recurso y 3 de remate. */
  max: 11,
  /** Minutos de juego que cuesta un turno acabado: se suman al final, de una vez (el reloj espera mientras se lee). */
  minutes: 10,
  /** Ánimo por ganar y por empatar, una vez por edición. */
  mood: 6,
  tieMood: 3,
  /** Ms reales que se celebra (o no) cada réplica antes de seguir. */
  reactMs: 2_000,
} as const;

const CREW = STREET_ACTS.find((a) => a.id === RAP.act)!.crew!;
/** Cómo se llama quien está en ese sitio; `lead`, el rival fijado para esa noche (RapCareer.leadFor). */
export const nameAt = (day: number, member: number, lead?: Rival): string => RAP_CAST[castAt(CREW, member, day, lead && RAP_CAST.indexOf(lead)) ?? HOST];
/** Las noches con cartelera: preliminar y duelo principal, además del corro abierto. */
export const isCartel = (day: number): boolean => cartelWeek(CREW, day);

/** Quién se queda de rival esa semana y quién cede el sitio: índices de StreetAct.pitch. Cambian de lado cada miércoles. */
export function sidesOf(day: number): { rival: number; yields: number } {
  const k = Math.floor((day - 1) / 7) % 2;
  return { rival: MCS[k], yields: MCS[1 - k] };
}

export const rivalOf = (day: number): Rival => nameAt(day, sidesOf(day).rival) as Rival;
export const markOf = (day: number, rival: Rival = rivalOf(day)): number => RIVAL_STYLE[rival].mark;

// ------------------------------------------------------------ las rondas entre los MC, del reloj

/** Una ronda entre los MC, en minutos de juego: la presenta Vela, cuatro turnos y el veredicto. */
export const BOUT = { intro: 3, turn: 6, turns: 4, verdict: 3, total: 30 } as const;

export interface LiveBeat {
  bout: number;
  /** Quién habla (índice de StreetAct.pitch). */
  who: number;
  text: string;
  /** Cuánto lleva de su frase, de 0 a 1. */
  u: number;
  kind: 'intro' | 'attack' | 'reply' | 'verdict';
}

/** Lo mismo cada día, en otro orden. */
const shuffled = <T extends { id: string }>(salt: string, day: number, list: readonly T[]): T[] =>
  [...list].sort((a, b) => hashSeed(salt, day, a.id) - hashSeed(salt, day, b.id));

/** Quién se enfrenta en cada combate de la cartelera si no va el jugador: el MC que mira contra el que cede, y los del centro. */
export const pairOf = (kind: 'preliminar' | 'principal', day: number): readonly [number, number] => (kind === 'preliminar' ? [CREW.audience, sidesOf(day).yields] : MCS);
/** Qué combate de la cartelera es esa ronda, si lo es: la tercera, la preliminar; la cuarta, el principal. */
const cardOf = (day: number, bout: number): 'preliminar' | 'principal' | undefined => (!isCartel(day) ? undefined : bout === 2 ? 'preliminar' : bout === 3 ? 'principal' : undefined);
/** Quién gana una ronda entre los MC: siempre lo mismo para ese día. */
export function winnerOf(day: number, bout: number, lead?: Rival): string {
  const card = cardOf(day, bout);
  return nameAt(day, (card ? pairOf(card, day) : MCS)[hashSeed('rap-live', day, bout) % 2], lead);
}

/** Qué pasa en el corro a los `minutes` de abrir, sin el jugador. `played`: el combate que ya ha hecho él esta noche. Puro. */
export function liveAt(day: number, minutes: number, lead?: Rival, played?: BattleKind): LiveBeat {
  const bout = Math.floor(minutes / BOUT.total);
  const t = minutes - bout * BOUT.total;
  const due = cardOf(day, bout);
  const card = due === played ? undefined : due;
  const pair = card ? pairOf(card, day) : MCS;
  if (t < BOUT.intro) return { bout, who: HOST, text: `${card === 'preliminar' ? 'Preliminar' : card ? 'Duelo principal' : `Ronda ${bout + 1}`}. ¡${nameAt(day, pair[0], lead)} contra ${nameAt(day, pair[1], lead)}!`, u: t / BOUT.intro, kind: 'intro' };
  const bars = shuffled('rap', day, LIVE_BARS);
  const turn = Math.floor((t - BOUT.intro) / BOUT.turn);
  // Empieza uno distinto cada ronda; quien contesta en el segundo intercambio es quien atacó en el primero.
  const first = bout % 2;
  if (turn < BOUT.turns) {
    const bar = bars[(bout * 2 + Math.floor(turn / 2)) % bars.length];
    const who = pair[(first + Math.floor((turn + 1) / 2)) % 2];
    return { bout, who, text: turn % 2 ? bar.hit : bar.attack, u: (t - BOUT.intro - turn * BOUT.turn) / BOUT.turn, kind: turn % 2 ? 'reply' : 'attack' };
  }
  const winner = card ? winnerOf(day, bout, lead) : nameAt(day, MCS[hashSeed('rap-live', day, bout) % 2], lead);
  return { bout, who: HOST, text: `¡Ruido! ${card === 'preliminar' ? 'La preliminar es' : card ? 'El principal es' : 'Ronda'} para ${winner}.`, u: (t - BOUT.total + BOUT.verdict) / BOUT.verdict, kind: 'verdict' };
}

// ------------------------------------------------------------ el turno del jugador

/** Un intercambio resuelto: qué réplica (su índice en data/rap.ts, no el botón) y si remató en su pulso. */
export interface Turn {
  reply: number;
  beat: boolean;
}

/** Corro abierto o un combate de la cartelera (systems/RapCareer). */
export type BattleKind = 'abierto' | 'preliminar' | 'principal';

/** El turno entero. Todo lo demás (marca, ataques, orden de las réplicas) sale del día y del rival, y no se puede mover. */
export interface Battle {
  day: number;
  turns: readonly Turn[];
  rival: Rival;
  kind: BattleKind;
}

export const startBattle = (day: number, turns: readonly Turn[] = [], rival: Rival = rivalOf(day), kind: BattleKind = 'abierto'): Battle => ({ day, turns, rival, kind });

/** Los cuatro ataques de esa edición, sin repetir: tres y el del desempate. */
export const attacksOf = (day: number, rival: Rival = rivalOf(day)): Attack[] => shuffled('rap-duel', day, ATTACKS.filter((a) => a.by === rival)).slice(0, RAP.exchanges + 1);

/** En qué orden se enseñan las réplicas del intercambio `i` (índices de Attack.replies). La mejor no cae tres veces en el mismo botón. */
function orderOf({ day, rival }: Battle, i: number): number[] {
  const attacks = attacksOf(day, rival);
  const raw = (k: number): number[] => {
    const rng = seededRng(hashSeed('rap-order', day, attacks[k].id));
    const order = [0, 1, 2];
    for (let n = 2; n > 0; n--) {
      const m = Math.floor(rng() * (n + 1));
      [order[n], order[m]] = [order[m], order[n]];
    }
    return order;
  };
  const best = (k: number): number => raw(k).findIndex((r) => attacks[k].replies[r].points === 2);
  const order = raw(i);
  if (i === RAP.exchanges - 1 && best(0) === best(1) && best(1) === best(i)) order.push(order.shift()!);
  return order;
}

const replyOf = (b: Battle, i: number): Reply => attacksOf(b.day, b.rival)[i].replies[b.turns[i].reply];

export interface TurnScore {
  content: number;
  change: number;
  beat: number;
  total: number;
  max: number;
}

/** Lo que vale el intercambio `i`, ya resuelto. El del desempate, sólo su contenido. */
export function scoreOf(b: Battle, i: number): TurnScore {
  const reply = replyOf(b, i);
  const content = reply.points;
  if (i >= RAP.exchanges) return { content, change: 0, beat: 0, total: content, max: 2 };
  const change = i > 0 && reply.resource !== undefined && reply.resource !== replyOf(b, i - 1).resource ? 1 : 0;
  const beat = b.turns[i].beat ? 1 : 0;
  return { content, change, beat, total: content + change + beat, max: i > 0 ? 4 : 3 };
}

/** Los puntos contra la marca: los tres intercambios. El desempate no suma. */
export const pointsOf = (b: Battle): number => b.turns.slice(0, RAP.exchanges).reduce((n, _, i) => n + scoreOf(b, i).total, 0);
/** Cuántas veces devolvió el ataque entero. */
export const hitsOf = (b: Battle): number => b.turns.slice(0, RAP.exchanges).filter((_, i) => scoreOf(b, i).content === 2).length;
/** Si lo que toca es la réplica del desempate. */
export const isExtra = (b: Battle): boolean => b.turns.length === RAP.exchanges && pointsOf(b) === markOf(b.day, b.rival);
export const isOver = (b: Battle): boolean => b.turns.length > RAP.exchanges || (b.turns.length === RAP.exchanges && !isExtra(b));

/** Cómo ha acabado; null si no ha acabado. En el desempate, devolverlo entero gana, a medias sigue el empate y si no, pierde. */
export function resultOf(b: Battle): 'won' | 'tied' | 'lost' | null {
  if (!isOver(b)) return null;
  if (b.turns.length > RAP.exchanges) return (['lost', 'tied', 'won'] as const)[scoreOf(b, RAP.exchanges).content];
  return pointsOf(b) > markOf(b.day, b.rival) ? 'won' : 'lost';
}

/** El ataque de ahora, las réplicas en el orden de los botones y lo que dice el rival de la anterior; null si ya ha acabado. */
export function exchange(b: Battle): { attack: Attack; options: readonly Reply[]; before: string | null } | null {
  if (isOver(b)) return null;
  const i = b.turns.length;
  const attack = attacksOf(b.day, b.rival)[i];
  return { attack, options: orderOf(b, i).map((r) => attack.replies[r]), before: i ? afterOf(b, i - 1) : null };
}

/** Lo que contesta el rival a la réplica del intercambio `i`. */
export function afterOf(b: Battle, i: number): string {
  const { after } = attacksOf(b.day, b.rival)[i];
  return scoreOf(b, i).content === 2 ? after.good : after.bad;
}

/** Resuelve el intercambio de ahora con el botón `pick` (0–2). Acabado, o con otra cosa, no cambia nada. */
export function answer(b: Battle, pick: number, beat: boolean): Battle {
  if (isOver(b) || !(pick === 0 || pick === 1 || pick === 2)) return b;
  const i = b.turns.length;
  return { ...b, turns: [...b.turns, { reply: orderOf(b, i)[pick], beat: i < RAP.exchanges && beat }] };
}

/** Cómo responde el corro, de 0 (murmullo) a 3 (estallido). */
export function crowdOf(s: TurnScore): 0 | 1 | 2 | 3 {
  return s.total >= s.max ? 3 : s.total === s.max - 1 ? 2 : s.total > 0 ? 1 : 0;
}

/** Por qué vale lo que vale el intercambio `i`, como lo cuenta Vela: la referencia, el recurso y el remate. */
export function explainTurn(b: Battle, i: number): string[] {
  const s = scoreOf(b, i);
  const { note, resource } = replyOf(b, i);
  if (i >= RAP.exchanges) return [`${note} ${s.content} de 2.`];
  const change = i === 0 ? '' : s.change ? `Cambias de recurso, a ${RESOURCES[resource!]}: +1.` : resource ? `Repites ${RESOURCES[resource]}: ahí no sumas.` : 'Contestas a secas, sin recurso: ahí no sumas.';
  const beat = s.beat ? 'Remate en su pulso: +1.' : 'El remate se va del cuarto pulso.';
  return [`${note} ${s.content} de 2.`, [change, beat, `Llevas ${pointsOf({ ...b, turns: b.turns.slice(0, i + 1) })}; la marca es ${markOf(b.day, b.rival)}.`].filter(Boolean).join(' ')];
}

/** El veredicto, en una frase. */
export function verdictOf(b: Battle): string {
  const [points, mark, rival] = [pointsOf(b), markOf(b.day, b.rival), b.rival];
  const extra = b.turns.length > RAP.exchanges;
  switch (resultOf(b)) {
    case 'won': return extra ? `Empate a ${mark}, y la última la devuelves entera: el turno es tuyo.` : `${points} contra una marca de ${mark}: el turno es tuyo.`;
    case 'tied': return `Empate a ${mark}, y la última la devuelves a medias: seguís empatados.`;
    default: return extra ? `Empate a ${mark}, pero la última se queda sin devolver: ${rival} se queda el centro.` : `${points} contra una marca de ${mark}: ${points === mark - 1 ? 'te ha faltado 1 para empatar' : `te han faltado ${mark - points} para empatar`}. ${rival} se queda el centro.`;
  }
}

// ------------------------------------------------------------ el remate, en el cuarto pulso

export const COUNT = {
  pulses: 4,
  /** Cuánto se puede uno desviar del cuarto pulso, por delante o por detrás (ms, incluido). */
  windowMs: 180,
  /** Aire entre elegir la réplica y el primer pulso, como poco. */
  leadMs: 900,
  /** Pasado el cuarto pulso, cuánto se espera a un toque que venga tarde antes de darlo por perdido. */
  lateMs: 420,
  /** Un parón mayor entre fotogramas (pausa, mapa, un tirón): la entrada vuelve a empezar sin puntuar. */
  stallMs: 500,
} as const;

/** Una entrada en marcha: cuándo cae su primer pulso y cuándo se miró por última vez (performance.now()). */
export interface Count {
  start: number;
  seen: number;
}

/** Cuánto se desvía un toque del cuarto pulso (ms; negativo, antes), a la décima. */
export const tapOffset = (start: number, at: number): number => Math.round((at - start - (COUNT.pulses - 1) * BEAT_MS) * 10) / 10;
export const onBeat = (offset: number): boolean => Math.abs(offset) <= COUNT.windowMs;
/** Cuántos pulsos han caído ya (0–4). */
export const pulsesAt = (start: number, now: number): number => (now < start ? 0 : Math.min(COUNT.pulses, Math.floor((now - start) / BEAT_MS) + 1));

/**
 * Un fotograma de la entrada. `tap`: cuándo fue el primer toque sin leer (su event.timeStamp), o null. Lo que decide es
 * la hora del toque, no el fotograma que lo lee. Antes del primer pulso no cuenta; después, el primero vale y no hay otro.
 */
export function stepCount(c: Count, now: number, tap: number | null): 'wait' | 'restart' | { beat: boolean; offset: number | null } {
  if (now - c.seen > COUNT.stallMs) return 'restart';
  if (tap !== null && tap >= c.start) {
    const offset = tapOffset(c.start, tap);
    return { beat: onBeat(offset), offset };
  }
  return tapOffset(c.start, now) > COUNT.lateMs ? { beat: false, offset: null } : 'wait';
}

/** Lo que se lee del remate. */
export const tapText = (offset: number | null): string =>
  offset === null ? 'Sin remate: se pasa el cuarto pulso' : onBeat(offset) ? '¡En su pulso!' : offset < 0 ? `Te adelantas ${Math.round(-offset)} ms` : `Llegas ${Math.round(offset)} ms tarde`;

// ------------------------------------------------------------ lo que se guarda

export interface RapEdition {
  rival: string;
  /** Cuántos ataques devolvió enteros. */
  hits: number;
  won: boolean;
  /** Los puntos y la marca. Una edición de antes de que los hubiera no los lleva, y ganaba con dos devueltos. */
  points?: number;
  mark?: number;
  tied?: true;
  /** Sin él, corro abierto. */
  kind?: Exclude<BattleKind, 'abierto'>;
}

export interface RapState {
  v: 1;
  /** Día de la edición → cómo acabó el turno (uno por edición). */
  editions: Record<string, RapEdition>;
  /** La última edición en la que se animó al corro (una vez por edición). */
  cheered?: number;
  /** El turno a medias: lo ya resuelto. Al acabar pasa a `editions`; el de otro día ya no cuenta. */
  open?: { day: number; turns: Turn[]; rival?: Rival; kind?: BattleKind };
  /** Plazas, revanchas y recuerdos (systems/RapCareer). */
  career?: Career;
}

/** Ediciones que se guardan. */
const MAX_EDITIONS = 12;

export const emptyRap = (): RapState => ({ v: 1, editions: {} });

/** El turno a medias de esa edición, o null si no hay (o es de otra). */
export const openBattle = (s: RapState, day: number): Battle | null => (s.open?.day === day && !(String(day) in s.editions) ? startBattle(day, s.open.turns, s.open.rival, s.open.kind) : null);

/**
 * Guarda el turno tal como va. Acabado, se apunta una sola vez por edición y deja de estar a medias; `first`: es la
 * primera vez, así que lo ganado se paga ahora.
 */
export function settleBattle(s: RapState, b: Battle): { state: RapState; first: boolean; result: 'won' | 'tied' | 'lost' | null } {
  const result = resultOf(b);
  if (String(b.day) in s.editions) return { state: s, first: false, result };
  if (!result) return { state: { ...s, open: { day: b.day, turns: [...b.turns], ...(b.kind === 'abierto' ? {} : { rival: b.rival, kind: b.kind }) } }, first: false, result };
  const { open: _, ...rest } = s;
  const edition: RapEdition = { rival: b.rival, hits: hitsOf(b), won: result === 'won', points: pointsOf(b), mark: markOf(b.day, b.rival), ...(result === 'tied' ? { tied: true as const } : {}), ...(b.kind === 'abierto' ? {} : { kind: b.kind }) };
  // Sólo las últimas: lo que hay que recordar de antes está en `career`.
  const kept = Object.entries(s.editions).slice(-(MAX_EDITIONS - 1));
  return { state: { ...rest, editions: { ...Object.fromEntries(kept), [b.day]: edition } }, first: true, result };
}

const obj = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const int = (n: unknown, lo: number, hi: number): n is number => typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;

function parseEdition(raw: unknown): RapEdition | null {
  const { rival, hits, won, points, mark, tied, kind } = obj(raw);
  if (!RIVALS.some((r) => r === rival) || !int(hits, 0, RAP.exchanges) || typeof won !== 'boolean') return null;
  // De antes de la marca: ganaba con dos.
  if (points === undefined && mark === undefined && tied === undefined) return won === hits >= 2 ? { rival: rival as string, hits, won } : null;
  if (!int(points, 0, RAP.max) || !int(mark, 5, 7) || (tied !== undefined && tied !== true) || (tied && won)) return null;
  // Con la marca igualada decide el desempate: vale cualquiera de los tres finales.
  if (points !== mark && (tied || won !== points > mark)) return null;
  return { rival: rival as string, hits, won, points, mark, ...(tied ? { tied } : {}), ...(kind === 'preliminar' || kind === 'principal' ? { kind } : {}) };
}

/** Lo guardado, validado: una edición que no se entiende (o que se contradice) se descarta, y un turno a medias roto también. */
export function parseRap(v: unknown): RapState {
  const out = emptyRap();
  const r = obj(v);
  for (const [day, raw] of Object.entries(obj(r.editions))) {
    const e = /^[1-9]\d*$/.test(day) ? parseEdition(raw) : null;
    if (e) out.editions[day] = e;
  }
  if (int(r.cheered, 1, Infinity)) out.cheered = r.cheered;
  const { day, turns, rival: foe, kind } = obj(r.open);
  const rival = RIVALS.find((x) => x === foe);
  const card = rival && (kind === 'preliminar' || kind === 'principal') ? { rival, kind: kind as BattleKind } : undefined;
  if (int(day, 1, Infinity) && !(String(day) in out.editions) && Array.isArray(turns) && turns.length <= RAP.exchanges) {
    const clean = turns.map(obj).filter((t) => int(t.reply, 0, 2) && typeof t.beat === 'boolean').map((t) => ({ reply: t.reply as number, beat: t.beat as boolean }));
    if (clean.length === turns.length && (card || (foe === undefined && kind === undefined)) && !isOver(startBattle(day, clean, card?.rival, card?.kind))) out.open = { day, turns: clean, ...card };
  }
  return out;
}
