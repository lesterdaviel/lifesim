// Sin Phaser: lo usan systems/SaveSystem, systems/Agenda, WorldScene y scripts/check-cartel.ts.
import { ATTACKS, HOST, RAP_CAST, RIVALS, type Rival } from '../data/rap.ts';
import { AFTER_BATTLE, CALLBACK_RESULT, CALLBACKS, CARTEL_LINE, HOST_GREETS, RAP_PLACE, SESSION_LINES, SLOT_LINES, type HostWhat } from '../data/rapCareer.ts';
import { POPUPS } from '../data/popups.ts';
import { hashSeed } from './MetroDaily.ts';
import { whenLabel } from './Phone.ts';
import { upcoming } from './PopUps.ts';
import { attacksOf, BOUT, isCartel, nameAt, openBattle, pairOf, parseRap, RAP, resultOf, rivalOf, scoreOf, sidesOf, winnerOf, type Battle, type BattleKind, type RapState } from './Rap.ts';
import { HEAVY_RAIN } from './Weather.ts';

/**
 * De debutante a cabeza de cartel. Las semanas alternas, «A ras de suelo» tiene cartelera: corro abierto, preliminar a
 * las 20:00 y duelo principal a las 20:30 (systems/Rap.liveAt: si el jugador no está, la sacan adelante dos MC). Acabar
 * una batalla abre la puerta de la preliminar en la cartelera siguiente; ganarla, una plaza en el principal de la otra;
 * perder, la revancha, otra vez por la preliminar. Sin clasificación.
 *
 * Una plaza (`slot`) es una invitación: se acepta o se declina en persona o por el móvil, y es la misma en los dos sitios
 * (answerSlot sólo resuelve la que sigue sin contestar). Participar es otra cosa: queda en `editions`. Todo es puro y
 * cabe en `RapState.career`; lo que se guarda está acotado: una plaza, una sesión, un recuerdo por rival y uno de Vela.
 */

export type SlotKind = Exclude<BattleKind, 'abierto'>;

export interface Slot {
  day: number;
  kind: SlotKind;
  rival: Rival;
  status: 'offered' | 'accepted';
  /** El día en que se ofreció, y si ya se ha preguntado y recordado por el móvil. */
  made: number;
  asked?: true;
  reminded?: true;
  /** Cubre un hueco de última hora. */
  filler?: true;
}

/** Lo que recuerda un rival de la última vez: una réplica concreta, cómo acabó y cuándo. */
export interface RivalMemory {
  day: number;
  kind: BattleKind;
  result: 'won' | 'tied' | 'lost';
  attack: string;
  reply: number;
}

export interface Session {
  day: number;
  partner: Rival;
  status: 'offered' | 'accepted';
}

export interface Career {
  slot?: Slot;
  /** La puerta abierta cuando no hay plaza: a qué se vuelve, y pasado qué día se puede ofrecer. */
  next?: { kind: SlotKind; after: number };
  /** Con quién hay revancha pendiente. */
  rematch?: Rival;
  rivals: Partial<Record<Rival, RivalMemory>>;
  /** Con qué te recibirá Vela en la fecha siguiente; `said`, la noche en que ya lo dijo. */
  host?: { what: HostWhat; day: number; rival?: Rival; said?: number };
  session?: Session;
  /** Remates propios desbloqueados: `<ataque>:<réplica>`, de las que devolvieron algo. */
  finals: string[];
}

const DAY = 1440;
const def = POPUPS.find((p) => p.id === RAP.popup)!;
const OPEN = def.hours[0] * 60;
const CLOSE = def.hours[1] * 60;
/** Minutos desde que abre en que ya no se puede presentar: es cuando empieza ese combate en la cartelera. */
export const DEADLINE: Readonly<Record<SlotKind | 'sesion', number>> = { preliminar: 2 * BOUT.total, principal: 3 * BOUT.total, sesion: 2 * BOUT.total };
const MAX_FINALS = 12;

export interface CareerEnv {
  /** Si el jugador está libre ese día de `from` a `until` (minutos): turno, clase y otros planes (Agenda.freeBetween). */
  free: (day: number, from: number, until: number) => boolean;
  /** Lluvia a esa hora (systems/Weather). */
  rain: (day: number, hour: number) => number;
  /** Si tiene el número de Vela: sin él no se manda nada, y lo dice en persona. */
  contact: boolean;
}

export const careerOf = (s: RapState): Career => s.career ?? { rivals: {}, finals: [] };
const put = (s: RapState, career: Career): RapState => ({ ...s, career });
const hh = (m: number): string => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const untilOf = (kind: SlotKind | 'sesion'): string => hh(OPEN + DEADLINE[kind]);
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
/** Una noche ya pasada, con su fecha del calendario: «el miércoles 21». */
export const pastDate = (day: number): string => whenLabel(day, day - 7);
/** Rellena los huecos de un texto; tras un punto o al empezar, en mayúscula. */
const fill = (text: string, vars: Readonly<Record<string, string>>): string =>
  cap(text.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '')).replace(/([.!?] [¿¡]?)(\p{Ll})/gu, (_, a: string, c: string) => a + c.toUpperCase());

// ------------------------------------------------------------ fechas

/** La próxima edición desde `from` (incluido) que cumpla `ok`; si el jugador está ocupado en todas, la primera. */
export function editionFrom(from: number, free: CareerEnv['free'], ok: (day: number) => boolean): number {
  const days = upcoming(def.location, from, 12 * 7).filter((e) => e.id === def.id && ok(e.day)).map((e) => e.day);
  return days.find((d) => free(d, OPEN, CLOSE)) ?? days[0];
}

/** La próxima noche de cartel pasado `after`; `taken`, el día de la sesión, que no se pisa. */
export const nextCartel = (after: number, free: CareerEnv['free'], taken?: number): number => editionFrom(after + 1, free, (d) => isCartel(d) && d !== taken);

/** Si la lluvia fuerte cortó el corro antes de que se cerrara esa plaza. */
export function rainedOut(day: number, until: number, rain: CareerEnv['rain']): boolean {
  for (let m = OPEN; m < OPEN + until; m += 15) if (rain(day, m / 60) > HEAVY_RAIN) return true;
  return false;
}

// ------------------------------------------------------------ plazas

/** Con quién toca: la revancha pendiente o, si no, el rival de esa fecha. */
const foeFor = (c: Career, day: number): Rival => c.rematch ?? rivalOf(day);

/** Ofrece la plaza que toque si hay una puerta abierta y ninguna plaza viva. */
export function offerNext(s: RapState, today: number, env: Pick<CareerEnv, 'free'>): RapState {
  const c = careerOf(s);
  if (c.slot || !c.next || today < c.next.after) return s;
  const day = nextCartel(Math.max(today, c.next.after), env.free, c.session?.day);
  const { next, ...rest } = c;
  return put(s, { ...rest, slot: { day, kind: next.kind, rival: foeFor(c, day), status: 'offered', made: today } });
}

const slotVars = (slot: Slot, today: number): Record<string, string> => ({
  rival: slot.rival, cuando: whenLabel(slot.day, today), lugar: RAP_PLACE, hasta: untilOf(slot.kind), tipo: SLOT_LINES.kinds[slot.kind],
});
export const slotOffer = (slot: Slot, today: number): string => fill(SLOT_LINES.offer[slot.kind], slotVars(slot, today));
export const slotSummary = (slot: Slot, today: number): string => fill(SLOT_LINES.summary, slotVars(slot, today));

/**
 * Contesta a la plaza de `day`, por la vía que sea. Sólo vale si sigue sin contestar: una segunda respuesta (la otra vía,
 * un doble toque) no hace nada y devuelve el mismo estado.
 */
export function answerSlot(s: RapState, day: number, yes: boolean, today: number): { state: RapState; reply: string; done: boolean } {
  const c = careerOf(s);
  if (c.slot?.day !== day || c.slot.status !== 'offered') return { state: s, reply: SLOT_LINES.settled, done: false };
  if (!yes) return dropSlot(s, day);
  return { state: put(s, { ...c, slot: { ...c.slot, status: 'accepted' } }), reply: fill(SLOT_LINES.accepted, slotVars(c.slot, today)), done: true };
}

/** Deja la plaza, contestada o no: avisar no es faltar. Se vuelve por la preliminar, pasada esa fecha. */
export function dropSlot(s: RapState, day: number): { state: RapState; reply: string; done: boolean } {
  const { slot, ...c } = careerOf(s);
  if (slot?.day !== day) return { state: s, reply: SLOT_LINES.settled, done: false };
  return {
    state: put(s, { ...c, next: { kind: 'preliminar', after: day }, host: { what: 'declinada', day } }),
    reply: SLOT_LINES.declined[slot.kind], done: true,
  };
}

/** La plaza de hoy si aún se puede jugar: `minutes`, desde que abrió. */
export function slotNow(s: RapState, day: number, minutes: number): Slot | null {
  const { slot } = careerOf(s);
  if (slot?.day !== day || String(day) in s.editions) return null;
  return minutes < DEADLINE[slot.kind] || openBattle(s, day)?.kind === slot.kind ? slot : null;
}

/** Noches de cartel en las que falla quien abría la preliminar: una de cada tres, siempre las mismas. */
export const gapOn = (day: number): boolean => isCartel(day) && hashSeed('rap-gap', day) % 3 === 0;
/** Si Vela puede pedirte ahora que cubras el hueco: nadie más tiene esa plaza, ni tú otra. */
export const canCover = (s: RapState, day: number, minutes: number): boolean =>
  gapOn(day) && minutes < DEADLINE.preliminar && !careerOf(s).slot && !openBattle(s, day) && !(String(day) in s.editions);

export function coverGap(s: RapState, day: number): RapState {
  const { next: _, ...c } = careerOf(s);
  return put(s, { ...c, slot: { day, kind: 'preliminar', rival: rivalOf(day), status: 'accepted', made: day, filler: true } });
}

// ------------------------------------------------------------ después de una batalla

const finalId = (attack: string, reply: number): string => `${attack}:${reply}`;

/** El remate que se queda en la memoria: el mejor que diste o, si no devolviste nada, el último. */
function remarkable(b: Battle): number {
  const pts = b.turns.map((_, i) => scoreOf(b, i).content);
  const best = Math.max(...pts);
  return best > 0 ? pts.indexOf(best) : pts.length - 1;
}

/** Lo que deja una batalla acabada, una vez (quien llama sólo pasa por aquí la primera: Rap.settleBattle `first`). */
export function afterBattle(s: RapState, b: Battle): { state: RapState; lines: string[] } {
  const result = resultOf(b);
  if (!result) return { state: s, lines: [] };
  const c = careerOf(s);
  const attacks = attacksOf(b.day, b.rival);
  const i = remarkable(b);
  // Los remates que devolvieron algo, sin repetir ataque: manda el mejor.
  const finals = [...c.finals];
  b.turns.forEach((t, k) => {
    const points = scoreOf(b, k).content;
    if (points === 0) return;
    const at = finals.findIndex((f) => f.startsWith(`${attacks[k].id}:`));
    if (at < 0) finals.push(finalId(attacks[k].id, t.reply));
    else if (finalOf(finals[at])!.points < points) finals[at] = finalId(attacks[k].id, t.reply);
  });
  const won = result === 'won';
  const { slot, rematch, ...rest } = c;
  const mine = slot?.day === b.day ? slot : undefined;
  const again = won ? (rematch === b.rival ? undefined : rematch) : b.rival;
  const what: HostWhat = b.kind === 'abierto' ? 'debut' : mine?.filler ? (won ? 'hueco-gano' : 'hueco-perdio') : b.kind === 'preliminar' ? (won ? 'prelim-gano' : 'prelim-perdio') : won ? 'main-gano' : 'main-perdio';
  // Quien ya tiene plaza u otra puerta abierta y juega el corro abierto no la pierde.
  const next = b.kind === 'abierto' ? c.next ?? (slot ? undefined : { kind: 'preliminar' as const, after: b.day }) : { kind: b.kind === 'preliminar' && won ? ('principal' as const) : ('preliminar' as const), after: b.day };
  const first = b.kind === 'abierto' && Object.keys(c.rivals).length === 0;
  const career: Career = {
    ...rest,
    ...(slot && !mine ? { slot } : {}),
    ...(again ? { rematch: again } : {}),
    rivals: { ...c.rivals, [b.rival]: { day: b.day, kind: b.kind, result, attack: attacks[i].id, reply: b.turns[i].reply } },
    finals: finals.slice(-MAX_FINALS),
    // Un corro abierto cualquiera no borra un recuerdo más fuerte de Vela.
    ...(b.kind !== 'abierto' || first ? { host: { what, day: b.day } } : {}),
  };
  if (next) career.next = next;
  else delete career.next;
  const line = b.kind === 'abierto' ? (first ? [AFTER_BATTLE.debut] : []) : [AFTER_BATTLE[what === 'hueco-gano' ? 'prelim-gano' : what === 'hueco-perdio' ? 'prelim-perdio' : (what as 'prelim-gano')]];
  return { state: put(s, career), lines: line };
}

/** Con qué abre el rival si os habéis cruzado antes: cita la réplica que le diste, su comentario y cómo acabó. Null si no. */
export function callbackOf(s: RapState, b: Pick<Battle, 'day' | 'rival'>): string[] | null {
  const m = careerOf(s).rivals[b.rival];
  if (!m || m.day >= b.day) return null;
  const attack = ATTACKS.find((a) => a.id === m.attack)!;
  const reply = attack.replies[m.reply];
  return [`${cap(pastDate(m.day))} me soltaste: «${reply.text}» ${CALLBACKS[m.attack][reply.points === 2 ? 'good' : 'bad']}`, CALLBACK_RESULT[m.result]];
}

/** Con qué te recibe Vela esta noche, si hay algo que recordar de otra fecha. Lo dice una noche. */
export function greeting(s: RapState, day: number): { state: RapState; text: string } | null {
  const c = careerOf(s);
  const h = c.host;
  if (!h || h.day >= day || (h.said !== undefined && h.said !== day)) return null;
  return { state: put(s, { ...c, host: { ...h, said: day } }), text: fill(HOST_GREETS[h.what], { rival: h.rival ?? '' }) };
}

// ------------------------------------------------------------ la sesión compartida

/** Tras el principal, quien cedió el sitio te propone abrir juntos la siguiente edición que no pise tu plaza. */
export function proposeSession(s: RapState, day: number, partner: Rival, env: Pick<CareerEnv, 'free'>): RapState {
  const c = careerOf(s);
  if (c.session) return s;
  return put(s, { ...c, session: { day: editionFrom(day + 1, env.free, (d) => d !== c.slot?.day), partner, status: 'offered' } });
}

const sessionVars = (x: Session, today: number): Record<string, string> => ({ rival: x.partner, cuando: whenLabel(x.day, today), lugar: RAP_PLACE, hasta: untilOf('sesion') });
export const sessionAsk = (x: Session, today: number): string => fill(SESSION_LINES.ask[x.partner], sessionVars(x, today));

export function answerSession(s: RapState, day: number, yes: boolean, today: number): { state: RapState; reply: string; done: boolean } {
  const { session, ...c } = careerOf(s);
  if (session?.day !== day || session.status !== 'offered') return { state: s, reply: SLOT_LINES.settled, done: false };
  if (!yes) return { state: put(s, c), reply: SESSION_LINES.declined[session.partner], done: true };
  return { state: put(s, { ...c, session: { ...session, status: 'accepted' } }), reply: fill(SESSION_LINES.accepted, sessionVars(session, today)), done: true };
}

export function sessionNow(s: RapState, day: number, minutes: number): Session | null {
  const { session } = careerOf(s);
  return session?.day === day && minutes < DEADLINE.sesion ? session : null;
}

export interface Final {
  id: string;
  text: string;
  points: number;
}

/** Un remate por su id; null si no existe o no devolvía nada. */
export function finalOf(id: string): Final | null {
  const [attack, reply] = id.split(':');
  const r = ATTACKS.find((a) => a.id === attack)?.replies[Number(reply)];
  return r && r.points > 0 ? { id, text: r.text, points: r.points } : null;
}

/** Los remates entre los que elegir, los últimos primero. Con menos de dos, quien abre contigo te presta los suyos. */
export function finalsFor(s: RapState, partner: Rival, taken: readonly string[] = []): Final[] {
  const own = careerOf(s).finals.map(finalOf).filter((f): f is Final => f !== null).reverse().slice(0, 6);
  const lent = own.length >= 2 ? [] : ATTACKS.filter((a) => a.by === partner).map((a) => finalOf(finalId(a.id, a.replies.findIndex((r) => r.points === 2)))!).filter((f) => own.every((o) => o.id !== f.id)).slice(0, 2);
  return [...own, ...lent].filter((f) => !taken.includes(f.id));
}

/** La sesión, hecha: `hits`, cuántos de los dos remates cayeron en su pulso. Cambia cómo te saluda Vela la próxima vez. */
export function finishSession(s: RapState, day: number, hits: number): { state: RapState; first: boolean } {
  const { session, ...c } = careerOf(s);
  if (session?.day !== day) return { state: s, first: false };
  return { state: put(s, { ...c, host: { what: hits >= 2 ? 'sesion-clavada' : 'sesion', day } }), first: true };
}

// ------------------------------------------------------------ el tiempo pasa

/** Quién saca adelante ese combate si no va el jugador, y quién gana. */
export function stoodIn(day: number, kind: SlotKind, rival: Rival): { a: string; b: string; winner: string } {
  const [a, b] = pairOf(kind, day).map((m) => nameAt(day, m, rival));
  return { a, b, winner: winnerOf(day, kind === 'preliminar' ? 2 : 3, rival) };
}

/**
 * Un minuto, o un salto de días: cierra las plazas y la sesión a las que ya no se llega (la lluvia las guarda para otra
 * fecha; faltar, no), ofrece la que toque y dice lo que Vela manda al móvil. Repetirlo no repite nada.
 */
export function settleCareer(s: RapState, now: number, env: CareerEnv): { state: RapState; mail: string[] } {
  if (!s.career) return { state: s, mail: [] };
  const today = Math.floor(now / DAY) + 1;
  const at = (day: number, m: number): number => (day - 1) * DAY + m;
  const mail: string[] = [];
  let out = s;
  let c = careerOf(out);
  const slot = c.slot;
  if (slot) {
    // Con el turno empezado, hasta que cierra el corro: dejarlo a medias y no volver también es faltar.
    const half = out.open?.day === slot.day && out.open.kind === slot.kind;
    if (now >= at(slot.day, half ? CLOSE : OPEN + DEADLINE[slot.kind])) {
      const { slot: _, ...rest } = c;
      if (rainedOut(slot.day, half ? CLOSE - OPEN : DEADLINE[slot.kind], env.rain)) {
        const day = nextCartel(Math.max(slot.day, today - 1), env.free, c.session?.day);
        const { reminded: _r, filler: _f, ...kept } = slot;
        const moved: Slot = { ...kept, day, status: 'offered', made: today, ...(env.contact ? { asked: true as const } : {}) };
        out = put(out, { ...rest, slot: moved, host: { what: 'lluvia', day: slot.day } });
        mail.push(fill(SLOT_LINES.rained, slotVars(moved, today)));
      } else {
        const next = { kind: 'preliminar' as const, after: slot.day };
        // Sin contestar, caduca: no es una falta, pero la plaza era de esa noche.
        out = put(out, slot.status === 'accepted' ? { ...rest, next, host: { what: 'falta', day: slot.day } } : { ...rest, next });
        if (slot.status === 'accepted') {
          const who = stoodIn(slot.day, slot.kind, slot.rival);
          mail.push(fill(SLOT_LINES.missed, { ...slotVars(slot, today), a: who.a, b: who.b, gana: who.winner }));
        }
      }
      if (half) {
        const { open: _o, ...closed } = out;
        out = closed;
      }
    }
  }
  c = careerOf(out);
  const x = c.session;
  if (x && now >= at(x.day, OPEN + DEADLINE.sesion)) {
    const { session: _, ...rest } = c;
    if (x.status === 'offered') out = put(out, rest);
    else if (rainedOut(x.day, DEADLINE.sesion, env.rain)) {
      const moved: Session = { ...x, status: 'offered', day: editionFrom(Math.max(x.day, today - 1) + 1, env.free, (d) => d !== c.slot?.day) };
      out = put(out, { ...rest, session: moved, host: { what: 'lluvia', day: x.day } });
      mail.push(fill(SESSION_LINES.rained, sessionVars(moved, today)));
    } else {
      out = put(out, { ...rest, host: { what: 'sesion-falta', day: x.day, rival: x.partner } });
      mail.push(fill(SESSION_LINES.missed, { rival: x.partner }));
    }
  }
  // El mismo día de la batalla la ofrece en persona (WorldScene); si no se pudo, desde el día siguiente.
  if (careerOf(out).next && today > careerOf(out).next!.after) out = offerNext(out, today, env);
  if (env.contact) {
    c = careerOf(out);
    const m = now % DAY;
    const live = c.slot;
    if (live && m >= 10 * 60 && m < 22 * 60) {
      if (live.status === 'offered' && !live.asked && live.made < today) {
        mail.push(slotOffer(live, today));
        out = put(out, { ...c, slot: { ...live, asked: true } });
      } else if (live.status === 'accepted' && live.day === today && !live.reminded && !live.filler && m < OPEN + DEADLINE[live.kind]) {
        mail.push(fill(SLOT_LINES.reminder, slotVars(live, today)));
        out = put(out, { ...c, slot: { ...live, reminded: true } });
      }
    }
  }
  return { state: out, mail: env.contact ? mail : [] };
}

/** Quién tiene que estar esa noche frente al jugador (índice de RAP_CAST), o undefined si da igual. */
export function leadFor(s: RapState, day: number): number | undefined {
  const c = careerOf(s);
  const who = openBattle(s, day)?.rival ?? (c.slot?.day === day ? c.slot.rival : undefined) ?? (c.session?.day === day ? c.session.partner : undefined) ?? s.editions[day]?.rival;
  const i = who ? (RAP_CAST as readonly string[]).indexOf(who) : -1;
  return i > HOST ? i : undefined;
}

/** Lo aceptado, para la agenda: día, minuto de empezar, minuto en que se cierra y cómo se llama. */
export function rapDates(s: RapState | undefined): { key: string; day: number; from: number; until: number; title: string }[] {
  if (!s?.career) return [];
  const { slot, session } = s.career;
  return [
    ...(slot?.status === 'accepted' && !(String(slot.day) in s.editions) ? [{ key: `rap:${slot.kind}:${slot.day}`, day: slot.day, from: OPEN, until: OPEN + DEADLINE[slot.kind], title: `${cap(SLOT_LINES.kinds[slot.kind].replace(/^(la|el) /, ''))} contra ${slot.rival}` }] : []),
    ...(session?.status === 'accepted' ? [{ key: `rap:sesion:${session.day}`, day: session.day, from: OPEN, until: OPEN + DEADLINE.sesion, title: fill(SESSION_LINES.title, { rival: session.partner }) }] : []),
  ];
}

/** Lo que añade el cartel del parque si la próxima cita tiene cartelera. */
export function cartelLine(today: number, hour: number): string | null {
  const day = upcoming(def.location, today, 14).find((e) => e.id === def.id && !(e.day === today && hour >= def.hours[1]))?.day;
  return day && isCartel(day) ? fill(CARTEL_LINE, { cuando: whenLabel(day, today) }) : null;
}

/** Quién propone la sesión: el MC que cedió el sitio esa noche. */
export const partnerOf = (day: number, rival: Rival): Rival => nameAt(day, sidesOf(day).yields, rival) as Rival;

// ------------------------------------------------------------ guardado

const obj = (x: unknown): Record<string, unknown> => (typeof x === 'object' && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : {});
const isDay = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 1;
const isRival = (r: unknown): r is Rival => RIVALS.some((x) => x === r);
const oneOf = <T extends string>(v: unknown, list: readonly T[]): v is T => (list as readonly unknown[]).includes(v);

/** Lo guardado, pieza a pieza: lo que no se entiende se descarta sin tirar lo demás. Undefined si no queda nada. */
export function parseCareer(v: unknown): Career | undefined {
  const r = obj(v);
  const c: Career = { rivals: {}, finals: [] };
  const s = obj(r.slot);
  // Una plaza sólo cabe en una noche con cartel.
  if (isDay(s.day) && isCartel(s.day) && isDay(s.made) && isRival(s.rival) && oneOf(s.kind, ['preliminar', 'principal'] as const) && oneOf(s.status, ['offered', 'accepted'] as const)) {
    c.slot = { day: s.day, kind: s.kind, rival: s.rival, status: s.status, made: s.made, ...(s.asked === true ? { asked: true as const } : {}), ...(s.reminded === true ? { reminded: true as const } : {}), ...(s.filler === true ? { filler: true as const } : {}) };
  }
  const n = obj(r.next);
  if (!c.slot && isDay(n.after) && oneOf(n.kind, ['preliminar', 'principal'] as const)) c.next = { kind: n.kind, after: n.after };
  if (isRival(r.rematch)) c.rematch = r.rematch;
  for (const [who, raw] of Object.entries(obj(r.rivals))) {
    const m = obj(raw);
    const attack = ATTACKS.find((a) => a.id === m.attack);
    if (!isRival(who) || attack?.by !== who || !isDay(m.day) || !oneOf(m.reply, [0, 1, 2] as never[]) || !oneOf(m.kind, ['abierto', 'preliminar', 'principal'] as const) || !oneOf(m.result, ['won', 'tied', 'lost'] as const)) continue;
    c.rivals[who] = { day: m.day, kind: m.kind, result: m.result, attack: attack.id, reply: m.reply as number };
  }
  const h = obj(r.host);
  if (isDay(h.day) && typeof h.what === 'string' && Object.hasOwn(HOST_GREETS, h.what)) c.host = { what: h.what as HostWhat, day: h.day, ...(isRival(h.rival) ? { rival: h.rival } : {}), ...(isDay(h.said) ? { said: h.said } : {}) };
  const x = obj(r.session);
  if (isDay(x.day) && x.day !== c.slot?.day && isRival(x.partner) && oneOf(x.status, ['offered', 'accepted'] as const)) c.session = { day: x.day, partner: x.partner, status: x.status };
  if (Array.isArray(r.finals)) c.finals = [...new Set(r.finals.filter((f): f is string => typeof f === 'string' && finalOf(f) !== null))].slice(-MAX_FINALS);
  const empty = !c.slot && !c.next && !c.rematch && !c.host && !c.session && !c.finals.length && !Object.keys(c.rivals).length;
  return empty ? undefined : c;
}

/** Todo lo guardado del corro (systems/Rap.parseRap) con la carrera. Una partida anterior carga sin ella. */
export function parseRapSave(v: unknown): RapState {
  const career = parseCareer(obj(v).career);
  return { ...parseRap(v), ...(career ? { career } : {}) };
}
