// Sin Phaser: lo usan WorldScene, Menus, LocationSystem (spawns de llegada) y scripts/check-bus.ts.
import type { BusLine, BusStop } from '../data/busLines.ts';
import { BUS_LINES } from '../data/busLines.ts';
import { payFare, type Wallet } from './Commerce.ts';

const DAY = 1440;

/** Minutos desde la cabecera hasta esa parada (el desfase de su horario). */
function offsetOf(line: BusLine, stop: BusStop): number {
  const i = line.stops.findIndex((s) => s.id === stop.id);
  if (i < 0) throw new Error(`Parada ${stop.id} fuera de la línea ${line.id}`);
  return line.minutes.slice(0, i).reduce((a, b) => a + b, 0);
}

/** Minutos de una vuelta completa (la línea es circular). */
const loopMinutes = (line: BusLine): number => line.minutes.reduce((a, b) => a + b, 0);

/** Si a esa hora aún pasa algún bus por esa parada: el mismo criterio que `nextDeparture`. */
export function busServiceOpen(line: BusLine, stop: BusStop, minuteOfDay: number): boolean {
  return nextDeparture(line, stop, minuteOfDay) !== null;
}

/** La próxima llegada a la parada de los buses salidos de cabecera ese día, en minutos de ese día; null si no queda. */
function arrivalSameDay(line: BusLine, off: number, minute: number): number | null {
  const first = line.hours[0] * 60;
  const k = Math.max(0, Math.ceil((minute - off - first) / line.headwayMin));
  const start = first + k * line.headwayMin;
  return start < line.hours[1] * 60 ? start + off : null;
}

/**
 * Minuto en que llega a `stop` el próximo bus (salidas de cabecera cada `headwayMin` en [desde, hasta)); antes de la
 * primera, la primera; si ya no queda ninguno, null. Un bus salido antes de `hasta` sigue su recorrido aunque acabe
 * después: de madrugada aún se coge, en las paradas lejanas, el salido de cabecera la víspera. Puede pasar de 1440 (llega
 * pasada la medianoche).
 */
export function nextDeparture(line: BusLine, stop: BusStop, minuteOfDay: number): number | null {
  const off = offsetOf(line, stop);
  const yesterday = arrivalSameDay(line, off, minuteOfDay + DAY);
  if (yesterday !== null) return yesterday - DAY;
  return arrivalSameDay(line, off, minuteOfDay);
}

/** La primera llegada del día a esa parada («primer bus HH:MM»). */
export function firstBus(line: BusLine, stop: BusStop): number {
  return line.hours[0] * 60 + offsetOf(line, stop);
}

/** Todas las demás paradas, en el orden en que el bus llega a ellas desde esta (con la vuelta por la cabecera). */
export function destinationsFrom(line: BusLine, stop: BusStop): BusStop[] {
  const i = line.stops.findIndex((s) => s.id === stop.id);
  return i < 0 ? [] : [...line.stops.slice(i + 1), ...line.stops.slice(0, i)];
}

/** Minutos a bordo de `from` a `to`, sin la espera; null si no es un destino desde ahí. */
export function rideMinutes(line: BusLine, from: BusStop, to: BusStop): number | null {
  if (!destinationsFrom(line, from).some((s) => s.id === to.id)) return null;
  const a = offsetOf(line, from);
  const b = offsetOf(line, to);
  return b > a ? b - a : loopMinutes(line) - a + b;
}

/** Espera hasta el próximo bus más el trayecto; null si no hay bus o no es un destino desde ahí. */
export function tripMinutes(line: BusLine, from: BusStop, to: BusStop, minuteOfDay: number): number | null {
  const ride = rideMinutes(line, from, to);
  const next = nextDeparture(line, from, minuteOfDay);
  return ride === null || next === null ? null : next - minuteOfDay + ride;
}

export type BusRide = { ok: true; wallet: Wallet; minutes: number; departs: number } | { ok: false; message: string };

/** Sin efectos: valida horario y destino y cobra con la tarjeta; si algo falla, la cartera no cambia. */
export function prepareBusRide(wallet: Wallet, line: BusLine, from: BusStop, to: BusStop, minuteOfDay: number): BusRide {
  if (!destinationsFrom(line, from).some((s) => s.id === to.id)) return { ok: false, message: 'Este bus no va a esa parada desde aquí.' };
  const departs = nextDeparture(line, from, minuteOfDay);
  if (departs === null) return { ok: false, message: `Sin servicio. Primer bus a las ${clockLabel(firstBus(line, from))}.` };
  const paid = payFare(wallet, line.card, line.fare);
  if (!paid.ok) return { ok: false, message: paid.message };
  return { ok: true, wallet: paid.wallet, minutes: tripMinutes(line, from, to, minuteOfDay)!, departs };
}

export const clockLabel = (minuteOfDay: number): string => {
  const m = ((minuteOfDay % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** El spawn de llegada de una parada: lo genera LocationSystem a partir de su point. */
export const busSpawnId = (stop: BusStop): string => `bus:${stop.id}`;

export function busStopOfSpawn(spawnId: string | undefined): BusStop | undefined {
  for (const line of BUS_LINES) for (const s of line.stops) if (busSpawnId(s) === spawnId) return s;
  return undefined;
}
