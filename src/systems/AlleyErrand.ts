// ALLEY-01 · el encargo del callejón. Puro: sin Phaser, sin Math.random ni Date.now; imports .ts para scripts/check-alley-errand.ts.
import { ALLEY_SPOTS } from '../data/alleyDeals.ts';
import type { AlleyDeal } from './AlleyDeals.ts';

/**
 * Un vendedor de un trapicheo en curso (systems/AlleyDeals) ofrece al jugador llevar un paquete cerrado al otro
 * callejón. Aquí sólo está lo que se guarda con la partida y sus reglas; el rato, la gente y la policía son los de
 * siempre (AlleyDeals, StreetLife, Police).
 *
 * La custodia del paquete es el encargo (como systems/Delivery): lo hay mientras el encargo está activo o vencido sin
 * tirar (`holding`). No hay objeto suelto en la bolsa que se pueda duplicar o quedar huérfano al recargar.
 *
 * Tiempos: minuto absoluto de GameState (absMinute: día 1 a las 00:00 = 0). Los ids son de episodio (sitio y minuto
 * de inicio del rato, que salen de la semilla del día) y de sitio: nunca de una persona del rato.
 */
export const ERRAND = {
  pay: 60,
  /** Días de juego sin ofertas del sitio que encargó, tras dejar vencer el encargo. */
  blockDays: 3,
  /** Tiles como mucho entre el jugador y el vendedor para que te lo ofrezca. */
  offerTiles: 3,
  /** Tiles como mucho al punto de entrega. */
  dropTiles: 1.5,
  /** Episodios rechazados o denunciados que se recuerdan (los más recientes). */
  memory: 20,
} as const;

export type ErrandStatus = 'active' | 'delivered' | 'expired';
export interface Errand {
  id: string;
  episode: string;
  /** Ids de ALLEY_SPOTS: quien lo encargó y adónde va. */
  from: string;
  to: string;
  acceptedAt: number;
  /** 23:59 del día siguiente al de aceptarlo. Pasado este minuto, vence. */
  deadline: number;
  status: ErrandStatus;
  settledAt?: number;
  /** Vencido y tirado desde la bolsa. */
  discarded?: true;
}
export interface AlleyState {
  v: 1;
  errand?: Errand;
  /** Sitio → minuto hasta el que no ofrece nada. */
  blocked: Record<string, number>;
  declined: string[];
  reported: string[];
}
export type Outcome = { ok: true; state: AlleyState } | { ok: false; state: AlleyState; reason: string };

export const emptyAlley = (): AlleyState => ({ v: 1, blocked: {}, declined: [], reported: [] });

/** Id estable de un rato: sitio y minuto de inicio (sale de la semilla del día; el mismo al recargar). */
export const episodeKey = (spotId: string, start: number): string => `${spotId}@${Math.round(start)}`;

/** El otro callejón (con dos sitios, el de enfrente). */
export const otherSpot = (spotId: string): string | undefined => ALLEY_SPOTS.find((s) => s.id !== spotId)?.id;

/** Lleva un paquete encima: activo, o vencido sin tirar. */
export const holding = (s: AlleyState | undefined): Errand | undefined =>
  s?.errand && (s.errand.status === 'active' || (s.errand.status === 'expired' && !s.errand.discarded)) ? s.errand : undefined;

const no = (state: AlleyState, reason: string): Outcome => ({ ok: false, state, reason });
const remember = (list: readonly string[], id: string): string[] => (list.includes(id) ? [...list] : [...list, id].slice(-ERRAND.memory));
const deadlineFor = (now: number): number => (Math.floor(now / 1440) + 2) * 1440 - 1;

/** Por qué este rato no ofrece el encargo (o null si lo ofrece). Una vez por rato, un encargo a la vez, nada con el sitio bloqueado. */
export function offerBlocker(s: AlleyState, spotId: string, episode: string, now: number): string | null {
  if (!otherSpot(spotId)) return 'sin destino';
  if (s.reported.includes(episode)) return 'denunciado';
  if (s.declined.includes(episode)) return 'rechazado';
  if (s.errand?.episode === episode) return 'ya aceptado';
  if (holding(s)) return 'ya llevas un paquete';
  if ((s.blocked[spotId] ?? -Infinity) > now) return 'bloqueado';
  return null;
}

/** Acepta: un encargo nuevo con id del rato, destino el otro callejón y plazo hasta las 23:59 de mañana. */
export function accept(s: AlleyState, spotId: string, episode: string, now: number): Outcome {
  const why = offerBlocker(s, spotId, episode, now);
  if (why) return no(s, why);
  const to = otherSpot(spotId)!;
  // Minutos enteros: es lo que se guarda (parseAlley) y de donde se rehace el plazo.
  const at = Math.floor(now);
  return { ok: true, state: { ...s, errand: { id: `alley:${episode}`, episode, from: spotId, to, acceptedAt: at, deadline: deadlineFor(at), status: 'active' } } };
}

/** Rechazar: ese rato ya no lo vuelve a ofrecer. Nada más cambia. */
export const decline = (s: AlleyState, episode: string): AlleyState => ({ ...s, declined: remember(s.declined, episode) });

/** Denunciar: el rato queda denunciado (una vez). `first`: es la primera vez (sólo entonces cuenta). */
export function report(s: AlleyState, episode: string): { state: AlleyState; first: boolean } {
  if (s.reported.includes(episode)) return { state: s, first: false };
  return { state: { ...s, reported: remember(s.reported, episode) }, first: true };
}

/** Entregar en `spotId`: activo, ese destino y dentro de plazo. Entrega y cobro son esta única transición: activo → entregado. */
export function deliver(s: AlleyState, spotId: string, now: number): Outcome {
  const e = s.errand;
  if (!e || e.status !== 'active') return no(s, 'No llevas ningún encargo.');
  if (e.to !== spotId) return no(s, 'Aquí no es.');
  if (now > e.deadline) return no(s, 'Se ha pasado el plazo.');
  return { ok: true, state: { ...s, errand: { ...e, status: 'delivered', settledAt: Math.floor(now) } } };
}

/** Pasadas las 23:59 del día del plazo: vencido (sin cobro) y el sitio que lo encargó, tres días sin ofrecer. Si no toca, el mismo estado. */
export function expire(s: AlleyState, now: number): AlleyState {
  const e = s.errand;
  if (!e || e.status !== 'active' || now <= e.deadline) return s;
  // Desde el vencimiento, no desde cuándo se nota: recargar más tarde no alarga ni acorta el bloqueo.
  const until = e.deadline + 1 + ERRAND.blockDays * 1440;
  return { ...s, errand: { ...e, status: 'expired', settledAt: e.deadline + 1 }, blocked: { ...s.blocked, [e.from]: Math.max(s.blocked[e.from] ?? -Infinity, until) } };
}

/** Tirar el paquete vencido (desde la bolsa). Sólo el vencido: el activo no se tira. */
export function discard(s: AlleyState): Outcome {
  const e = s.errand;
  if (!e || e.status !== 'expired' || e.discarded) return no(s, 'No hay nada que tirar.');
  return { ok: true, state: { ...s, errand: { ...e, discarded: true } } };
}

// ---------------------------------------------------------------- en el callejón

export interface ErrandTarget {
  deal: AlleyDeal;
  action: 'offer' | 'drop';
  /** Con 'offer': el rato que lo ofrece (episodeKey). */
  episode?: string;
}

/**
 * Lo que se le ofrece ahora al jugador en este callejón, o null. `t`: minuto del reloj de los ratos (AlleyDeals:
 * día × 1440 + minuto del día); `now`: GameState.absMinute; `player`: su tile.
 * - drop: lleva el encargo activo, este es el destino, sigue en plazo y está a ERRAND.dropTiles del sitio del vendedor
 *   (el punto de entrega del callejón: hay rato o no, siempre se puede llegar andando; check-alley-errand lo comprueba).
 * - offer: hay un rato en marcha sin cortar ni compra en curso, el vendedor está en su sitio a ERRAND.offerTiles y este
 *   rato aún no se ha aceptado, rechazado ni denunciado (offerBlocker).
 */
export function errandTarget(deals: readonly AlleyDeal[], s: AlleyState, t: number, now: number, player: { tx: number; ty: number }): ErrandTarget | null {
  const near = (p: { tx: number; ty: number }, r: number): boolean => Math.hypot(p.tx - player.tx, p.ty - player.ty) <= r;
  const e = s.errand;
  for (const deal of deals) {
    if (e?.status === 'active' && e.to === deal.spot.id && now <= e.deadline && near(deal.spot.seller, ERRAND.dropTiles)) return { deal, action: 'drop' };
  }
  for (const deal of deals) {
    const ep = deal.episodeAt(t);
    if (!ep || ep.interrupted || deal.phase(t) !== 'waiting') continue;
    const seller = deal.presentAt(t).find((p) => p.member.role === 'seller' && !p.moving);
    if (!seller || !near({ tx: seller.x, ty: seller.y }, ERRAND.offerTiles)) continue;
    const episode = episodeKey(deal.spot.id, ep.start);
    if (offerBlocker(s, deal.spot.id, episode, now)) continue;
    return { deal, action: 'offer', episode };
  }
  return null;
}

// ---------------------------------------------------------------- guardado

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const int = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const SPOTS = new Set(ALLEY_SPOTS.map((s) => s.id));
const STATUSES: readonly ErrandStatus[] = ['active', 'delivered', 'expired'];

function parseErrand(v: unknown): Errand | undefined {
  if (!isRecord(v) || !str(v.id) || !str(v.episode) || !str(v.from) || !str(v.to) || !SPOTS.has(v.from) || !SPOTS.has(v.to) || v.from === v.to) return undefined;
  if (!int(v.acceptedAt) || v.acceptedAt < 0 || !STATUSES.includes(v.status as ErrandStatus)) return undefined;
  // El plazo se rehace desde la aceptación: un guardado tocado no lo estira.
  const e: Errand = { id: `alley:${v.episode}`, episode: v.episode, from: v.from, to: v.to, acceptedAt: v.acceptedAt, deadline: deadlineFor(v.acceptedAt), status: v.status as ErrandStatus };
  if (int(v.settledAt)) e.settledAt = v.settledAt;
  if (e.status === 'expired' && v.discarded === true) e.discarded = true;
  return e;
}

/** Lo mal formado se descarta; sin la clave (partida anterior), vacío. */
export function parseAlley(v: unknown): AlleyState {
  if (!isRecord(v)) return emptyAlley();
  const errand = parseErrand(v.errand);
  const blocked: Record<string, number> = {};
  if (isRecord(v.blocked)) for (const [k, t] of Object.entries(v.blocked)) if (SPOTS.has(k) && int(t)) blocked[k] = t;
  const list = (x: unknown): string[] => (Array.isArray(x) ? x.filter(str).slice(-ERRAND.memory) : []);
  return { v: 1, ...(errand ? { errand } : {}), blocked, declined: list(v.declined), reported: list(v.reported) };
}

/** Sin nada que recordar, no se guarda la clave. */
export const isEmptyAlley = (s: AlleyState): boolean => !s.errand && !Object.keys(s.blocked).length && !s.declined.length && !s.reported.length;
