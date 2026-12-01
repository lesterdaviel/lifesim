// Sin Phaser: lo usan WorldScene, world/WorksView.ts y scripts/check-works.ts.
import type { WorksDef } from '../data/works.ts';
import type { LocationDef, TilePoint } from '../types/game.ts';
import { PROPS } from '../world/tiles.ts';
import { weekIndex } from './Calendar.ts';
import { isWalkable, ROADWAY } from './LocationSystem.ts';
import { hashSeed, seededRng } from './MetroDaily.ts';
import { tilePath } from './Navigation.ts';
import { eventId, type EventInfo, type Lifecycle } from './WorldEvents.ts';

/**
 * Obras temporales (data/works.ts), calcadas en forma de systems/Protest: el calendario sale del reloj (minutos
 * absolutos: día × 1440 + minuto) y de una semilla por día.
 *
 *   montaje (setup) → obra (active) → retirada (teardown) → reabierta (done)
 *
 * Una valla a la vista nunca se atraviesa: lo sólido es siempre exactamente la unión de las vallas puestas. En el
 * montaje cada valla (una fila de la huella) se pone a su hora sólo si su fila está libre, no pisa otro cierre y el
 * desvío existe; si no, espera, y pasados `maxWait` minutos la obra se cancela y se quitan todas. En la retirada se
 * quitan de una en una. Cuántas hay puestas (`gates`) vive en memoria y no se guarda: tras recargar se vuelven a poner.
 */

export type WorksPhase = 'none' | 'setup' | 'active' | 'teardown' | 'done';
export type WorksWhy = 'ok' | 'weekday' | 'chance';
export type WorksFail = 'data' | 'occupied' | 'conflict' | 'detour';

export interface WorksDay {
  day: number;
  happens: boolean;
  why: WorksWhy;
  start: number;
  activeAt: number;
  teardownAt: number;
  end: number;
}

/** Otro cierre vigente (otra obra, un corte, un obstáculo de systems/Recovery): sus tiles, 'tx,ty'. */
export interface Closure {
  id: string;
  tiles: ReadonlySet<string>;
}

/** Lo que hay ahora en la localización: tiles ocupados por el jugador y los NPC, y otros cierres. */
export interface WorksWorld {
  loc: LocationDef;
  occupied: readonly TilePoint[];
  others: readonly Closure[];
}

export type WorksCheck = { ok: true } | { ok: false; reason: WorksFail };

const key = (tx: number, ty: number): string => `${tx},${ty}`;
/** Ancho de la valla (prop `barrier`): sólo colisiona su fila base, entera. */
const BARRIER_W = PROPS.barrier.tilesWide ?? 1;

/** Los tiles de la huella. */
export function footprintTiles(def: WorksDef): Set<string> {
  const out = new Set<string>();
  for (const r of def.footprint) for (let y = r.ty; y < r.ty + r.h; y++) for (let x = r.tx; x < r.tx + r.w; x++) out.add(key(x, y));
  return out;
}

/** Dónde van las vallas (su tile izquierdo; el prop ocupa BARRIER_W), en orden de montaje. */
export function barrierTiles(def: WorksDef): TilePoint[] {
  const o = def.footprint[0];
  return def.barriers.map((b) => ({ tx: o.tx + b.dx, ty: o.ty + b.dy }));
}

/** Los tiles que ocupan esas vallas. */
export function tilesOf(barriers: readonly TilePoint[]): Set<string> {
  const out = new Set<string>();
  for (const b of barriers) for (let x = b.tx; x < b.tx + BARRIER_W; x++) out.add(key(x, b.ty));
  return out;
}

export function planDay(def: WorksDef, day: number): WorksDay {
  const rng = seededRng(hashSeed(def.id, day));
  const active = def.active[0] + Math.floor(rng() * (def.active[1] - def.active[0] + 1));
  const total = def.setup + active + def.teardown;
  const from = day * 1440 + def.window[0] * 60;
  const to = day * 1440 + def.window[1] * 60;
  const start = from + Math.floor(rng() * Math.max(0, to - from - total));
  const roll = rng();
  const why: WorksWhy = !def.days.includes(weekIndex(day)) ? 'weekday' : roll >= def.chance ? 'chance' : 'ok';
  const activeAt = start + def.setup;
  const teardownAt = activeAt + active;
  return { day, happens: why === 'ok', why, start, activeAt, teardownAt, end: teardownAt + def.teardown };
}

/** La fase sólo por el reloj (sin mirar si se canceló). */
export function phaseAt(p: WorksDay, t: number): WorksPhase {
  if (!p.happens || t < p.start) return 'none';
  return t < p.activeAt ? 'setup' : t < p.teardownAt ? 'active' : t < p.end ? 'teardown' : 'done';
}

/** A qué hora toca poner la valla `i` (la primera al empezar el montaje). */
const dueAt = (def: WorksDef, p: WorksDay, i: number): number => p.start + Math.floor((i * def.setup) / def.barriers.length);

/** Cuántas vallas deberían estar puestas según el reloj (si nada lo impide). */
function wanted(def: WorksDef, p: WorksDay, t: number): number {
  const n = def.barriers.length;
  const ph = phaseAt(p, t);
  if (ph === 'setup') return def.barriers.filter((_, i) => dueAt(def, p, i) <= t).length;
  if (ph === 'active') return n;
  if (ph === 'teardown') return Math.max(0, n - Math.floor(((t - p.teardownAt) / def.teardown) * n));
  return 0;
}

/** Tiles de calzada (sin los pasos de cebra): el desvío no los pisa. */
const ROAD = new WeakMap<LocationDef, Set<string>>();
function roadOf(loc: LocationDef): Set<string> {
  let r = ROAD.get(loc);
  if (!r) {
    r = new Set();
    loc.ground.forEach((row, ty) => [...row].forEach((ch, tx) => ROADWAY.has(ch) && ch !== 'z' && r!.add(key(tx, ty))));
    ROAD.set(loc, r);
  }
  return r;
}

/**
 * ¿Se pueden poner las vallas de `rows` (por defecto, todas)? Falla si la huella no es suelo libre, si hay alguien en
 * esas filas, si la huella pisa otro cierre (la obra siempre cede) o si, con la huella y los otros cierres cortados,
 * los dos lados no se unen por acera en `maxDetour` pasos de más o algún punto de `keep` deja de alcanzarse.
 */
export function validateWorks(def: WorksDef, world: WorksWorld, rows: ReadonlySet<string> = footprintTiles(def)): WorksCheck {
  const { loc } = world;
  const fp = footprintTiles(def);
  const a = loc.points?.[def.sides[0]];
  const b = loc.points?.[def.sides[1]];
  if (loc.id !== def.location || !a || !b || [...fp].some((k) => !isWalkable(loc, ...(k.split(',').map(Number) as [number, number])))) return { ok: false, reason: 'data' };
  if (world.occupied.some((p) => rows.has(key(p.tx, p.ty)))) return { ok: false, reason: 'occupied' };
  const others = new Set(world.others.flatMap((c) => [...c.tiles]));
  if ([...fp].some((k) => others.has(k))) return { ok: false, reason: 'conflict' };
  const cut = new Set([...fp, ...others]);
  const road = roadOf(loc);
  const usual = tilePath(loc, a, b, road);
  const detour = tilePath(loc, a, b, new Set([...road, ...cut]));
  if (!usual || !detour || detour.length - usual.length > def.maxDetour) return { ok: false, reason: 'detour' };
  for (const id of def.keep) {
    const p = loc.points?.[id];
    if (!p || !tilePath(loc, a, p, cut) || !tilePath(loc, b, p, cut)) return { ok: false, reason: 'detour' };
  }
  return { ok: true };
}

interface Gate {
  /** Vallas puestas (las primeras de def.barriers). */
  placed: number;
  cancelled: boolean;
  lastTry: number;
  reason: WorksFail | null;
}

const LIFECYCLE: Readonly<Record<Exclude<WorksPhase, 'none' | 'done'>, Lifecycle>> = { setup: 'SPAWNING', active: 'ACTIVE', teardown: 'CLEANUP' };

export class Works {
  readonly def: WorksDef;
  private readonly days = new Map<number, WorksDay>();
  private readonly gates = new Map<number, Gate>();

  constructor(def: WorksDef) {
    this.def = def;
  }

  plan(day: number): WorksDay {
    let p = this.days.get(day);
    if (!p) {
      p = planDay(this.def, day);
      this.days.set(day, p);
      for (const d of this.days.keys()) if (d < day - 1) this.days.delete(d);
    }
    return p;
  }

  private dayAt(t: number): WorksDay {
    return this.plan(Math.floor(t / 1440));
  }

  private gate(day: number, create: boolean): Gate | undefined {
    let g = this.gates.get(day);
    if (!g && create) {
      g = { placed: 0, cancelled: false, lastTry: -Infinity, reason: null };
      this.gates.set(day, g);
      for (const d of this.gates.keys()) if (d < day - 1) this.gates.delete(d);
    }
    return g;
  }

  /**
   * Pone las vallas que tocan (como mucho un intento por minuto de juego: la comprobación del desvío es cara) y
   * quita las de la retirada. Llamarlo con el mundo de ahora: quién está en qué tile y qué más hay cortado.
   */
  update(t: number, world: WorksWorld): void {
    const p = this.dayAt(t);
    const ph = phaseAt(p, t);
    if (ph === 'none' || ph === 'done') return;
    const g = this.gate(p.day, true)!;
    if (g.cancelled) return;
    const want = wanted(this.def, p, t);
    if (ph === 'teardown') {
      g.placed = Math.min(g.placed, want);
      return;
    }
    if (g.placed >= want || Math.floor(t) === g.lastTry) return;
    g.lastTry = Math.floor(t);
    const all = barrierTiles(this.def);
    while (g.placed < want) {
      const v = validateWorks(this.def, world, tilesOf([all[g.placed]]));
      g.reason = v.ok ? null : v.reason;
      if (v.ok) {
        g.placed++;
        continue;
      }
      if (t - dueAt(this.def, p, g.placed) >= this.def.maxWait) {
        g.cancelled = true;
        g.placed = 0;
      }
      return;
    }
  }

  /** Una cancelación guardada (GameState.works): ese día no se pone ninguna valla más. */
  restoreCancelled(day: number): void {
    const g = this.gate(day, true)!;
    g.cancelled = true;
    g.placed = 0;
  }

  /** Si la de ese día se canceló (para guardarlo). */
  cancelledOn(day: number): boolean {
    return this.gate(day, false)?.cancelled ?? false;
  }

  /** La fase de ahora; una obra cancelada queda reabierta. */
  phase(t: number): WorksPhase {
    const p = this.dayAt(t);
    const ph = phaseAt(p, t);
    return ph !== 'none' && ph !== 'done' && this.gate(p.day, false)?.cancelled ? 'done' : ph;
  }

  /** Por qué falta alguna valla (o se canceló); null si están las que tocan o no se ha intentado. */
  reason(t: number): WorksFail | null {
    return this.gate(Math.floor(t / 1440), false)?.reason ?? null;
  }

  /** Vallas puestas ahora (su tile izquierdo). La única fuente de lo que se ve y de lo que es sólido. */
  barriers(t: number): TilePoint[] {
    const p = this.dayAt(t);
    const g = this.gate(p.day, false);
    if (!g || g.cancelled) return [];
    const ph = phaseAt(p, t);
    const n = ph === 'setup' || ph === 'active' ? g.placed : ph === 'teardown' ? Math.min(g.placed, wanted(this.def, p, t)) : 0;
    return barrierTiles(this.def).slice(0, n);
  }

  /** Lo que no se pisa ahora: exactamente los tiles de las vallas puestas. */
  footprint(t: number): Set<string> {
    return tilesOf(this.barriers(t));
  }

  /** Tramo cerrado del todo: todas las vallas puestas. */
  closed(t: number): boolean {
    return this.barriers(t).length === this.def.barriers.length;
  }

  lifecycle(t: number): EventInfo {
    const p = this.dayAt(t);
    const phase = this.phase(t);
    const live = phase === 'setup' || phase === 'active' || phase === 'teardown';
    const o = this.def.footprint[0];
    return {
      id: eventId('works', this.def.id),
      type: 'works',
      location: this.def.location,
      anchor: { tx: o.tx, ty: o.ty },
      lifecycle: live ? LIFECYCLE[phase] : phase === 'done' ? 'COOLDOWN' : 'ELIGIBLE',
      phase,
      age: live ? t - p.start : null,
      maxLeft: live ? p.end - t : null,
      unit: 'min',
      participants: [],
      responders: [],
      cooldownLeft: phase === 'done' ? (p.day + 1) * 1440 - t : 0,
      forced: false,
    };
  }

  /** Tamaño de lo que se recuerda (días y vallas puestas): no crece con los días (check-works A15). */
  memory(): number {
    return this.days.size + this.gates.size;
  }
}
