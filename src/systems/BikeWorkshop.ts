// DEC-WKS-01 · el taller de bicis de Decathlon (data/decathlon.ts, el lateral derecho bajo ciclismo). Puro: sin Phaser,
// sin Math.random ni Date.now; los minutos son absolutos de juego (GameState.absMinute). Imports .ts para los scripts.
//
// Un encargo a la vez. La bici sigue siendo la misma de state.bikes (nunca se quita ni se crea otra: ensurePlayerBike no
// la duplica): al dejarla pasa al banco del taller, dentro de la tienda, y no se monta (workshopBikeBlocker) ni se muda
// con la casa; al recogerla vuelve exactamente a donde estaba aparcada. Se paga al recogerla, una vez (movementId).
import { TILE } from '../config/constants.ts';
import { weekIndex } from './Calendar.ts';
import { euros } from './Commerce.ts';
import { moveBike, playerBike, type BikeState, type BikesState, type Spot } from './Cycling.ts';

export interface WorkshopService { id: string; label: string; price: number; minutes: number; what: string }

/**
 * Lo que se hace en el mostrador, con su precio y su tiempo de taller (minutos con el taller abierto). Los dos últimos,
 * con los precios de la pantalla de la foto (design/Decathlon/taller.jpeg: 34,99 y 59,99).
 */
export const WORKSHOP_SERVICES: readonly WorkshopService[] = [
  { id: 'pinchazo', label: 'Reparación de pinchazo', price: 9.99, minutes: 30, what: 'cámara nueva, montaje y presión' },
  { id: 'frenos-cambios', label: 'Ajuste de frenos y cambios', price: 19.99, minutes: 60, what: 'zapatas o pastillas centradas, cables tensados y cambios finos' },
  { id: 'cadena', label: 'Cambio de cadena', price: 24.99, minutes: 90, what: 'cadena nueva incluida, medida y engrasada' },
  { id: 'mantenimiento', label: 'Mantenimiento general', price: 34.99, minutes: 180, what: 'limpieza, engrase, frenos, cambios, ruedas y presiones' },
  { id: 'revision', label: 'Revisión completa', price: 59.99, minutes: 300, what: 'el mantenimiento más dirección, pedalier y radios, con informe' },
];
export const getWorkshopService = (id: string): WorkshopService | undefined => WORKSHOP_SERVICES.find((s) => s.id === id);

/** Dónde está y cuándo atiende: de lunes a sábado de 10:00 a 20:00 (los mecánicos, data/decathlon.ts). */
export const WORKSHOP = {
  location: 'decathlon-tienda',
  /** Se trae aparcada en la explanada de la fachada (data/poligonoNorte.ts): no se entra en bici en la tienda. */
  dropZone: 'poligono-norte',
  days: [0, 1, 2, 3, 4, 5] as readonly number[],
  hours: [10, 20] as const,
  /** El banco de espera del taller, dentro de la zona técnica (data/decathlon.ts WORKSHOP_BENCH). */
  bench: { location: 'decathlon-tienda', x: 64 * TILE + TILE / 2, y: 37 * TILE, facing: 'right' } as Spot,
};

export interface WorkshopJob {
  id: string;
  service: string;
  price: number;
  droppedAt: number;
  readyAt: number;
  /** Donde estaba aparcada al dejarla: ahí vuelve al recogerla. */
  from: Spot;
  /** Ya se avisó al móvil de que está lista. */
  notified: boolean;
}
export interface WorkshopState { v: 1; job?: WorkshopJob; lastId?: string }

export const emptyWorkshop = (): WorkshopState => ({ v: 1 });

const dayOf = (abs: number): number => Math.floor(abs / 1440) + 1;
const minOf = (abs: number): number => ((abs % 1440) + 1440) % 1440;

/** ¿Atiende el taller en ese minuto? */
export function workshopOpen(abs: number): boolean {
  const m = minOf(abs);
  return WORKSHOP.days.includes(weekIndex(dayOf(abs))) && m >= WORKSHOP.hours[0] * 60 && m < WORKSHOP.hours[1] * 60;
}

/** El minuto en que se cumplen `minutes` de taller abierto desde `abs` (lo que no cabe hoy, sigue el siguiente día de apertura). */
export function readyAfter(abs: number, minutes: number): number {
  let t = abs;
  let left = minutes;
  // ponytail: avanza por días enteros; como mucho una semana de búsqueda, de sobra para el servicio más largo.
  for (let guard = 0; guard < 14 && left > 0; guard++) {
    const day = dayOf(t);
    const open = (day - 1) * 1440 + WORKSHOP.hours[0] * 60;
    const close = (day - 1) * 1440 + WORKSHOP.hours[1] * 60;
    if (!WORKSHOP.days.includes(weekIndex(day)) || t >= close) {
      t = day * 1440 + WORKSHOP.hours[0] * 60;
      continue;
    }
    const start = Math.max(t, open);
    const take = Math.min(left, close - start);
    left -= take;
    t = start + take;
  }
  return t;
}

/** «hoy a las 13:30», «mañana a las 10:30» o «el día 14 a las 11:00». */
export function whenText(abs: number, now: number): string {
  const m = minOf(abs);
  const hh = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const d = dayOf(abs) - dayOf(now);
  return `${d === 0 ? 'hoy' : d === 1 ? 'mañana' : `el día ${dayOf(abs)}`} a las ${hh}`;
}

/** La bici que está ahora en el taller (la del jugador con encargo vivo). */
export const inWorkshop = (ws: WorkshopState | undefined, bike: BikeState): boolean => !!ws?.job && bike.owner === 'player';

/** Montarla con el encargo vivo, no: se recoge en el mostrador. null si se puede. */
export function workshopBikeBlocker(bike: BikeState, ws: WorkshopState | undefined): string | null {
  return inWorkshop(ws, bike) ? 'Está en el taller: se recoge en el mostrador del taller de Decathlon.' : null;
}

/** Por qué no se puede dejar la bici ahora (o null). */
export function dropBlocker(ws: WorkshopState, bikes: BikesState, abs: number): string | null {
  if (!workshopOpen(abs)) return `El taller atiende de lunes a sábado de ${WORKSHOP.hours[0]}:00 a ${WORKSHOP.hours[1]}:00.`;
  if (ws.job) return 'Ya tienes una bici en el taller: recógela antes de dejar otra.';
  const bike = playerBike(bikes);
  if (!bike) return 'No tienes bici propia. Las de alquiler y las de reparto no se reparan aquí.';
  if (bike.status !== 'parked' || bike.location !== WORKSHOP.dropZone) return 'Trae la bici: déjala aparcada en la explanada de la entrada y vuelve al mostrador.';
  return null;
}

export type WorkshopOutcome =
  | { ok: true; workshop: WorkshopState; bikes: BikesState; job: WorkshopJob; charge: number; movementId?: string }
  | { ok: false; reason: string };

/** Deja la bici para un servicio: pasa al banco del taller y queda apuntado el encargo con su precio y su hora de listo. */
export function dropOff(ws: WorkshopState, bikes: BikesState, serviceId: string, abs: number): WorkshopOutcome {
  const service = getWorkshopService(serviceId);
  if (!service) return { ok: false, reason: 'Ese servicio no existe.' };
  const blocked = dropBlocker(ws, bikes, abs);
  if (blocked) return { ok: false, reason: blocked };
  const bike = playerBike(bikes)!;
  const job: WorkshopJob = {
    id: `${service.id}:${abs}`, service: service.id, price: service.price, droppedAt: abs, readyAt: readyAfter(abs, service.minutes),
    from: { location: bike.location, x: bike.x, y: bike.y, facing: bike.facing }, notified: false,
  };
  const b = WORKSHOP.bench;
  const moved = moveBike(bikes, bike.id, b.location, b.x, b.y);
  const atBench: BikesState = { v: 1, list: moved.list.map((x) => (x.id === bike.id ? { ...x, facing: b.facing } : x)) };
  return { ok: true, workshop: { ...ws, job }, bikes: atBench, job, charge: 0 };
}

/** La bici vuelve a donde estaba aparcada y el encargo se cierra (en `lastId`, para no cobrarlo dos veces). */
function release(bikes: BikesState, job: WorkshopJob): { workshop: WorkshopState; bikes: BikesState } {
  const bike = playerBike(bikes);
  if (!bike) return { workshop: { v: 1, lastId: job.id }, bikes };
  const moved = moveBike(bikes, bike.id, job.from.location, job.from.x, job.from.y);
  return { workshop: { v: 1, lastId: job.id }, bikes: { v: 1, list: moved.list.map((x) => (x.id === bike.id ? { ...x, facing: job.from.facing } : x)) } };
}

/** Recoger la bici reparada: con el taller abierto, lista y con dinero para pagarla. Se cobra una vez. */
export function pickUp(ws: WorkshopState, bikes: BikesState, money: number, abs: number): WorkshopOutcome {
  const job = ws.job;
  if (!job) return { ok: false, reason: 'No tienes ninguna bici en el taller.' };
  if (!workshopOpen(abs)) return { ok: false, reason: `El taller atiende de lunes a sábado de ${WORKSHOP.hours[0]}:00 a ${WORKSHOP.hours[1]}:00.` };
  if (abs < job.readyAt) return { ok: false, reason: `Aún no está: estará ${whenText(job.readyAt, abs)}.` };
  if (money + 1e-9 < job.price) return { ok: false, reason: `Son ${euros(job.price)} y llevas ${euros(money)}.` };
  const r = release(bikes, job);
  return { ok: true, ...r, job, charge: job.price, movementId: `workshop:${job.id}` };
}

/** Llevársela sin reparar, antes de que esté: sin coste. */
export function cancelJob(ws: WorkshopState, bikes: BikesState, abs: number): WorkshopOutcome {
  const job = ws.job;
  if (!job) return { ok: false, reason: 'No tienes ninguna bici en el taller.' };
  if (!workshopOpen(abs)) return { ok: false, reason: `El taller atiende de lunes a sábado de ${WORKSHOP.hours[0]}:00 a ${WORKSHOP.hours[1]}:00.` };
  if (abs >= job.readyAt) return { ok: false, reason: 'Ya está reparada: se recoge pagando el servicio.' };
  return { ok: true, ...release(bikes, job), job, charge: 0 };
}

/** El aviso al móvil: la primera vez que se pasa de `readyAt`. Devuelve el estado con `notified` o null si no toca. */
export function readyNotice(ws: WorkshopState | undefined, abs: number): { workshop: WorkshopState; text: string } | null {
  const job = ws?.job;
  if (!job || job.notified || abs < job.readyAt) return null;
  const s = getWorkshopService(job.service);
  return {
    workshop: { ...ws!, job: { ...job, notified: true } },
    text: `Tu bici está lista: ${s?.label.toLowerCase() ?? 'servicio'} hecho. Pásate por el taller de Decathlon Polígono Norte (lunes a sábado, ${WORKSHOP.hours[0]}:00–${WORKSHOP.hours[1]}:00); se paga al recogerla: ${euros(job.price)}.`,
  };
}

// ---------------------------------------------------------------- guardado

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isMin = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const FACINGS = new Set(['up', 'down', 'left', 'right']);

/** Lo mal formado se descarta: un encargo de un servicio desconocido o sin sitio de vuelta no se carga. Basura: vacío. */
export function parseWorkshop(v: unknown): WorkshopState {
  if (!isRecord(v)) return emptyWorkshop();
  const lastId = typeof v.lastId === 'string' && v.lastId ? v.lastId : undefined;
  const j = v.job;
  let job: WorkshopJob | undefined;
  if (isRecord(j) && typeof j.id === 'string' && j.id && typeof j.service === 'string' && getWorkshopService(j.service) && isMin(j.droppedAt) && isMin(j.readyAt) && j.readyAt >= j.droppedAt) {
    const f = j.from;
    if (isRecord(f) && typeof f.location === 'string' && f.location && fin(f.x) && fin(f.y) && typeof f.facing === 'string' && FACINGS.has(f.facing)) {
      // El precio es el del servicio: una partida tocada no cambia lo que se cobra.
      job = { id: j.id, service: j.service, price: getWorkshopService(j.service)!.price, droppedAt: j.droppedAt, readyAt: j.readyAt, from: { location: f.location, x: f.x, y: f.y, facing: f.facing as Spot['facing'] }, notified: j.notified === true };
    }
  }
  return { v: 1, ...(job ? { job } : {}), ...(lastId ? { lastId } : {}) };
}
