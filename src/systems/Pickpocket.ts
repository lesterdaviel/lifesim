// Sin Phaser: lo lleva StreetLife (la gente de la calle), lo cuenta el ciclo común de sucesos (systems/WorldEvents), lo mueve el
// gancho de consola de main.ts (lifesim.events, lifesim.crime) y lo recorre scripts/check-pickpocket.ts.
import { METRO_CONFIG } from '../config/metro.ts';
import type { ZoneDef, ZoneType } from '../data/zones.ts';
import type { TilePoint } from '../types/game.ts';
import { seededRng, type Rng } from './MetroDaily.ts';
import { eventId, type EventInfo, type Lifecycle } from './WorldEvents.ts';
import type { WitnessChoice } from './Police.ts';

/**
 * El carterista en la calle: el mismo suceso que el del metro (MetroSystem.startPickpocket: un papel del momento entre la gente,
 * acercarse, el tirón, que salga bien o mal, que la víctima lo note, la huida, y el mismo ciclo de vida de WorldEvents) y las
 * mismas cifras (METRO_CONFIG.pickpocket: probabilidades de éxito y de que se note, efectivo, tiempos). Lo que cambia es dónde:
 * en el metro hay un andén lleno y un vigilante; en la calle, gente de StreetLife, sin más vigilancia que los demás.
 *
 * Sólo sale donde hay gente de verdad: se cuenta quién hay alrededor de cada persona (`radius`) y hace falta un mínimo
 * (`minCrowd`) en una zona que lo permita (plazas, calles de tiendas, el metro, la noche, un evento). Una calle de barrio con
 * poca gente, nunca; la probabilidad crece con la densidad hasta `fullCrowd`. Y es raro: en la práctica unas cinco veces menos
 * que en el andén más lleno, con un descanso largo después de cada uno.
 *
 * Quién hace de carterista sale al azar entre quien anda por la calle: un papel del momento, nunca del aspecto, el
 * género, la ropa, el color de piel ni el origen. Quien responde: la patrulla de la calle (systems/Police, por `report`),
 * la que esté cerca o una que sale de la comisaría o de un borde; la vigilancia del metro no sale de su estación.
 */

const P = METRO_CONFIG.pickpocket;

export const STREET_PICKPOCKET = {
  /** A cuántos tiles se cuenta la gente de alrededor, cuántos hacen falta como mínimo y a cuántos la probabilidad es la plena. */
  radius: 6,
  minCrowd: 6,
  fullCrowd: 14,
  /** CITY-02: donde la gente se cruza de paso (plazas, calles de tiendas, el metro) basta menos gente; el resto, minCrowd/fullCrowd. */
  busyCrowd: { plaza: [4, 10], commercial: [4, 10], metro: [4, 10] } as Readonly<Partial<Record<ZoneType, readonly [number, number]>>>,
  /** CITY-02: la víctima que lo nota se queda mirando al carterista (ms activos) y un curioso cercano mira a la víctima. */
  noticeMs: 2_000,
  witnessMs: 3_000,
  witnessRange: 5,
  /** Cuánto permite cada tipo de zona (0 o sin entrada: nunca). Sale de la zona (data/zones.ts), no de un nombre de barrio. */
  zoneWeight: { plaza: 1, commercial: 1, metro: 1.2, nightlife: 0.8, special_event_area: 0.6 } as Readonly<Partial<Record<ZoneType, number>>>,
  /**
   * Probabilidad por segundo con la densidad plena en una zona de peso 1: la del andén de hora punta. La media real sale unas cinco
   * veces menor que la del metro (mucha menos gente junta: un grupo así existe un cuarto del tiempo y rara vez a densidad plena).
   */
  perSecond: P.perSecond.RUSH_HOUR,
  /** Descanso tras cada uno (ms): tres veces el del metro. */
  cooldownMs: P.cooldownMs * 3,
  /** Hasta dónde llega el jugador para contar como víctima posible (tiles) y qué parte de los robos de un grupo va a por él. */
  playerRange: 5,
  playerShare: P.playerShare,
  /** Cuánto dura el tirón (ms) y cuánto se tarda como mucho en llegar a la víctima. */
  attemptMs: 2_000,
  approachTimeoutMs: P.approachTimeoutMs,
  maxDurationMs: P.maxDurationMs,
} as const;

/** Lo que el carterista necesita saber de quien anda por la calle (StreetLife.Walker lo cumple). */
export interface Person {
  id: number;
  kind: 'staff' | 'visitor' | 'street';
  x: number;
  y: number;
  path: readonly TilePoint[];
  vanish: boolean;
  staying: boolean;
  settled: boolean;
  moving: boolean;
  leader?: unknown;
  delay: number;
  line: string;
  incident?: 'thief' | 'victim';
}

/** Lo que StreetLife pone a su disposición: la gente, las zonas y cómo se mueve alguien sin romper su viaje. */
export interface PickpocketHost {
  location: string;
  people(): readonly Person[];
  zoneAt(tx: number, ty: number): ZoneDef | undefined;
  /** Camino hasta un tile junto a `at` (sin pisar la calzada ni obstáculos); false si no hay. */
  approach(thief: Person, at: TilePoint): boolean;
  /** Se va por el borde más cercano (andando, o corriendo si `run`) y desaparece. */
  leave(thief: Person, run: boolean): boolean;
  /** Se ve su grito: lo que dice quien lo ve. */
  shout?(who: Person, text: string): void;
  /** Quien acude a la calle: los agentes que van o están atendiendo (systems/Police, StreetLife). */
  responders?(): string[];
  /**
   * Alguien lo ha visto (la víctima lo nota): se avisa a quien responde, con lo que se llevó (0 si no pudo). Devuelve el
   * número de denuncia (systems/Police); con `record` (ya avisado, p. ej. por el jugador), actualiza ese en vez de abrir otro.
   */
  report?(victim: Person | 'player', amount: number, record?: number): number | void;
  /** La víctima NPC lo ha notado (ya avisado y con el carterista en marcha): se vuelve hacia él y alguien cerca la mira. */
  noticed?(victim: Person, thief: Person): void;
}

type Phase = 'APPROACH' | 'ATTEMPT' | 'FLEE' | 'LEAVE';
interface Incident {
  thief: Person;
  victim: Person | 'player';
  phase: Phase;
  since: number;
  phaseAt: number;
  noticed: boolean;
  success: boolean;
  /** Con cuánta gente alrededor se decidió, y cuándo se volvió a apuntar al que anda (ms). */
  crowd: number;
  aimAt: number;
  forced: boolean;
  /** Lo que se llevó (0 hasta el tirón o si falló). */
  amount: number;
  /** CRIME-01: cuándo acabó el tirón (ms de `elapsed`); desde ahí el jugador tiene WITNESS.windowMs para intervenir. */
  endedAt?: number;
  /** Número de denuncia (systems/Police): la identidad estable del robo, la que se guarda. */
  record?: number;
  /** Lo que decidió el jugador: una sola vez por robo. */
  decided?: WitnessChoice;
  /** Avisada a tiempo: el carterista se fue sin tirón. */
  foiled?: boolean;
  /** No queda nada pendiente con ella: el aviso llegó, o se abandonó (acercamiento cortado, sin camino, sin tiempo). */
  settled?: boolean;
}

/** CRIME-01: intervenir al ver un robo a otra persona. Tiles hasta la víctima, ventana tras el tirón (ms activos), contacto. */
export const WITNESS = { range: 4, windowMs: 10_000, contact: 1.5, thanksMs: 2_000 } as const;

/** Lo que el jugador tiene delante para decidir. */
export interface WitnessOffer {
  victim: Person;
  thief: Person | null;
  /** Ya hubo tirón (con éxito o no): avisar ya no lo evita. */
  consummated: boolean;
  amount: number;
  record?: number;
}

export interface Robbery {
  amount: number;
  noticed: boolean;
}

const dist = (a: { x: number; y: number }, b: TilePoint): number => Math.hypot(a.x - b.tx, a.y - b.ty);

/** Densidad 0–1 de un grupo de `n` personas en una zona `type`: nada por debajo del mínimo, plena a `fullCrowd` (busyCrowd si la zona lo tiene). */
export const crowdFactor = (n: number, type?: ZoneType): number => {
  const [min, full] = (type && STREET_PICKPOCKET.busyCrowd[type]) || [STREET_PICKPOCKET.minCrowd, STREET_PICKPOCKET.fullCrowd];
  return Math.max(0, Math.min(1, (n - min + 1) / (full - min + 1)));
};

export class StreetPickpocket {
  private readonly host: PickpocketHost;
  private rng: Rng;
  private incident: Incident | null = null;
  /** El último robo ya cerrado, mientras dura su ventana para que el jugador intervenga (CRIME-01). */
  private recent: Incident | null = null;
  private elapsed = 0;
  private tick = 0;
  private cooldownUntil = 0;
  /** El jugador ha sido robado: la escena le quita el dinero, se lo dice y devuelve lo que de verdad se llevó. */
  onRobbed: ((r: Robbery) => number | void) | null = null;
  /** Cuántos ha habido: intentos, robos con éxito, vistos, al jugador, rechazados y sin llegar (consola y pruebas). */
  readonly stats = { started: 0, rejected: 0, stolen: 0, noticed: 0, player: 0, aborted: 0, foiled: 0 };

  constructor(host: PickpocketHost, rng: Rng = Math.random) {
    this.host = host;
    this.rng = rng;
  }

  /** Cambiar la semilla (las pruebas: el mismo reloj, el mismo suceso). */
  seed(n: number): void {
    this.rng = seededRng(n);
  }

  /** Gente alrededor de un punto (quien anda por la calle, sin el personal ni quien vive en ella). */
  private around(tx: number, ty: number): Person[] {
    return this.host.people().filter((p) => p.kind === 'visitor' && !p.vanish && Math.hypot(p.x - tx, p.y - ty) <= STREET_PICKPOCKET.radius);
  }

  /** El peso de la zona de ese punto: fuera de toda zona (o en una calle de barrio o un parque), 0. */
  private zoneOk(tx: number, ty: number): { w: number; type?: ZoneType } {
    const z = this.host.zoneAt(tx, ty);
    return z ? { w: STREET_PICKPOCKET.zoneWeight[z.type] ?? 0, type: z.type } : { w: 0 };
  }

  /** El mejor sitio para un robo ahora: el punto con más gente alrededor en una zona que lo permita (densidad × peso de zona). */
  private best(near?: TilePoint): { at: TilePoint; crowd: number; score: number } | null {
    let best: { at: TilePoint; crowd: number; score: number } | null = null;
    for (const p of this.host.people()) {
      if (p.kind !== 'visitor' || p.vanish || p.leader) continue;
      // Sólo los grupos junto al jugador, si se pide (el robo es a él).
      if (near && dist(p, near) > STREET_PICKPOCKET.playerRange + STREET_PICKPOCKET.radius / 2) continue;
      const { w, type } = this.zoneOk(Math.round(p.x), Math.round(p.y));
      if (w <= 0) continue;
      const n = this.around(p.x, p.y).length;
      const score = crowdFactor(n, type) * w;
      if (score > 0 && (!best || score > best.score)) best = { at: { tx: Math.round(p.x), ty: Math.round(p.y) }, crowd: n, score };
    }
    return best;
  }

  update(deltaMs: number, player: TilePoint): void {
    this.elapsed += deltaMs;
    const inc = this.incident;
    if (inc) {
      this.advance(inc, player);
      return;
    }
    if (this.elapsed < this.cooldownUntil) return;
    // Una tirada por segundo: nunca por frame.
    this.tick -= deltaMs;
    if (this.tick > 0) return;
    this.tick = 1_000;
    const spot = this.best();
    if (!spot) return;
    if (this.rng() < STREET_PICKPOCKET.perSecond * spot.score) this.start(spot, player, false);
  }

  /** Desarrollo: lo fuerza en el mejor sitio, pero con las mismas reglas de densidad y de zona. */
  force(player: TilePoint, nearPlayer = false): { ok: boolean; reason: string } {
    if (this.incident) return { ok: false, reason: 'ya hay un robo en curso' };
    const spot = this.best(nearPlayer ? player : undefined);
    if (!spot) {
      this.stats.rejected++;
      const n = Math.max(0, ...this.host.people().filter((p) => p.kind === 'visitor').map((p) => this.around(p.x, p.y).length));
      return { ok: false, reason: `rechazado: sin gente suficiente${nearPlayer ? ' junto a ti' : ''} en una zona que lo permita (máximo ${n} alrededor de alguien; hacen falta ${STREET_PICKPOCKET.minCrowd})` };
    }
    this.cooldownUntil = 0;
    return this.start(spot, player, true) ? { ok: true, reason: `en marcha con ${spot.crowd} personas alrededor` } : { ok: false, reason: 'nadie libre para robar o ser robado' };
  }

  /** Desarrollo: lo fuerza yendo a por el jugador (si hay gente suficiente cerca de él). */
  forceOnPlayer(player: TilePoint): { ok: boolean; reason: string } {
    const saved = this.rng;
    this.rng = () => 0; // la tirada de «a por el jugador» (playerShare) sale siempre
    const r = this.force(player, true);
    this.rng = saved;
    return r;
  }

  private start(spot: { at: TilePoint; crowd: number }, player: TilePoint, forced: boolean): boolean {
    const near = this.around(spot.at.tx, spot.at.ty).filter((p) => !p.leader && p.delay <= 0 && !p.incident);
    if (near.length < 2) return false;
    // A por el jugador, si está cerca del grupo y le toca; si no, a por alguien que esté quieto.
    const playerNear = dist({ x: spot.at.tx, y: spot.at.ty }, player) <= STREET_PICKPOCKET.playerRange + STREET_PICKPOCKET.radius / 2;
    const toPlayer = playerNear && this.rng() < STREET_PICKPOCKET.playerShare;
    // Quien está quieto (en una cola, un banco, un escaparate) y, si no hay nadie quieto, quien anda: el carterista le sale al paso.
    const still = near.filter((p) => !p.moving && p.path.length === 0);
    const walking = near.filter((p) => p.path.length > 0 && !p.incident);
    const pool0 = still.length > 0 ? still : walking;
    const victim: Person | 'player' | undefined = toPlayer ? 'player' : pool0[Math.floor(this.rng() * pool0.length)];
    if (!victim) return false;
    const pool = near.filter((p) => p !== victim);
    const thief = pool[Math.floor(this.rng() * pool.length)];
    if (!thief) return false;
    // A quien anda se le sale al paso: al siguiente tile de su camino, no al que deja atrás.
    const target = victim === 'player' ? player : victim.path.length > 0 ? victim.path[0] : { tx: Math.round(victim.x), ty: Math.round(victim.y) };
    if (!this.host.approach(thief, target)) return false;
    thief.incident = 'thief';
    if (victim !== 'player') victim.incident = 'victim';
    this.incident = { thief, victim, phase: 'APPROACH', since: this.elapsed, phaseAt: this.elapsed, noticed: false, success: false, crowd: spot.crowd, aimAt: this.elapsed, forced, amount: 0 };
    this.stats.started++;
    return true;
  }

  private advance(inc: Incident, player: TilePoint): void {
    const alive = this.host.people().includes(inc.thief);
    // Pase lo que pase, en este tiempo el incidente está cerrado y recogido.
    if (this.elapsed - inc.since > STREET_PICKPOCKET.maxDurationMs || !alive) {
      this.finish(inc);
      return;
    }
    const target = inc.victim === 'player' ? player : { tx: inc.victim.x, ty: inc.victim.y };
    if (inc.phase === 'APPROACH') {
      if (inc.victim !== 'player' && !this.host.people().includes(inc.victim)) return this.abort(inc);
      if (dist(inc.thief, target) <= 1.5) {
        inc.phase = 'ATTEMPT';
        inc.phaseAt = this.elapsed;
        // Los dos se quedan quietos el tirón (la víctima NPC); el jugador sigue a lo suyo.
        inc.thief.delay = STREET_PICKPOCKET.attemptMs;
        if (inc.victim !== 'player') inc.victim.delay = STREET_PICKPOCKET.attemptMs;
      } else if (this.elapsed - inc.phaseAt > STREET_PICKPOCKET.approachTimeoutMs) {
        return this.abort(inc);
      } else if (inc.victim === 'player' && inc.thief.path.length === 0) {
        // El jugador se ha movido: vuelve a ir hacia él.
        if (!this.host.approach(inc.thief, player)) return this.abort(inc);
      } else if (inc.victim !== 'player' && inc.victim.path.length > 0 && this.elapsed - inc.aimAt > 1_500) {
        // Quien anda sigue andando: se le vuelve a salir al paso, al siguiente tile de su camino.
        inc.aimAt = this.elapsed;
        if (!this.host.approach(inc.thief, inc.victim.path[0])) return this.abort(inc);
      }
      return;
    }
    if (inc.phase === 'ATTEMPT') {
      if (this.elapsed - inc.phaseAt < STREET_PICKPOCKET.attemptMs) return;
      inc.success = this.rng() < P.success;
      // La víctima lo nota aun saliendo bien (P.victimNotices); si sale mal, se nota siempre.
      inc.noticed = !inc.success || this.rng() < P.victimNotices;
      if (inc.success) this.stats.stolen++;
      if (inc.noticed) this.stats.noticed++;
      let amount = 0;
      if (inc.victim === 'player') {
        this.stats.player++;
        // También si falla: lo ha notado y tiene que saber qué ha pasado (amount 0: no se llevó nada).
        const cash = inc.success ? this.cash() : 0;
        if (inc.success || inc.noticed) amount = this.onRobbed?.({ amount: cash, noticed: inc.noticed }) ?? cash;
      } else {
        if (inc.success) amount = this.cash();
        if (inc.noticed) {
          inc.victim.line = '¡Mi cartera!';
          this.host.shout?.(inc.victim, '¡Mi cartera!');
          // Se queda quieta mirando (tiempo activo, Walker.delay); con la atención policial, la más larga, sin sumarse.
          inc.victim.delay = Math.max(inc.victim.delay, STREET_PICKPOCKET.noticeMs);
        }
      }
      inc.amount = amount;
      inc.endedAt = this.elapsed;
      // Lo han visto: se avisa a la patrulla (systems/Police). Lo que no ve nadie no lo atiende nadie. Si el jugador ya
      // avisó (CRIME-01), es la misma denuncia: se le pone lo que se llevó, sin abrir otra.
      if (inc.noticed || inc.record !== undefined) inc.record = this.host.report?.(inc.victim, amount, inc.record) ?? inc.record;
      // Lo han visto: huye corriendo. Si no, se aleja como cualquiera.
      inc.phase = inc.noticed ? 'FLEE' : 'LEAVE';
      inc.phaseAt = this.elapsed;
      if (!this.host.leave(inc.thief, inc.noticed)) this.finish(inc);
      else if (inc.noticed && inc.victim !== 'player') this.host.noticed?.(inc.victim, inc.thief);
    }
    // FLEE / LEAVE: hasta que sale del mapa (lo detecta `alive`).
  }

  /** Euros en efectivo que se lleva: entre el mínimo y el máximo de la configuración. */
  cash(): number {
    const [lo, hi] = P.cash;
    return Math.round((lo + this.rng() * (hi - lo)) * 100) / 100;
  }

  private abort(inc: Incident): void {
    this.stats.aborted++;
    this.finish(inc);
  }

  private finish(inc: Incident): void {
    this.release(inc);
    this.incident = null;
    // Acabado el robo, aún se puede intervenir durante su ventana (WITNESS.windowMs desde el tirón).
    this.recent = inc.endedAt !== undefined ? inc : null;
    // Uno en el que no llegó a nada descansa menos; uno de verdad, el descanso entero.
    this.cooldownUntil = this.elapsed + (inc.phase === 'APPROACH' ? STREET_PICKPOCKET.cooldownMs / 4 : STREET_PICKPOCKET.cooldownMs);
  }

  private release(inc: Incident): void {
    inc.thief.incident = undefined;
    inc.thief.delay = Math.min(inc.thief.delay, 0);
    if (inc.victim !== 'player') {
      inc.victim.incident = undefined;
      inc.victim.delay = Math.min(inc.victim.delay, 0);
    }
    // Si aún sigue en la calle sin camino (no llegó): se va como cualquiera, sin quedarse a medias.
    if (this.host.people().includes(inc.thief) && inc.thief.path.length === 0 && !inc.thief.vanish) this.host.leave(inc.thief, false);
  }

  /** Depuración: lo cierra ya y lo deja enfriar. */
  resolve(): string {
    if (!this.incident) return 'no hay robo en curso';
    this.finish(this.incident);
    return 'resuelto: el carterista se va y la víctima sigue a lo suyo';
  }

  cancel(): string {
    if (!this.incident) return 'no hay robo en curso';
    this.finish(this.incident);
    return 'cancelado';
  }

  /** Quita el descanso para poder forzar otro. */
  resetCooldown(): void {
    this.cooldownUntil = 0;
  }

  /** El robo en el ciclo común: acercándose (SPAWNING), el tirón (ACTIVE), huida si lo han visto (RESOLUTION), salida (CLEANUP), descanso (COOLDOWN). */
  lifecycle(): EventInfo {
    const c = this.incident;
    let lifecycle: Lifecycle = this.elapsed < this.cooldownUntil ? 'COOLDOWN' : 'ELIGIBLE';
    let phase = 'NONE';
    if (c) {
      [lifecycle, phase] = c.phase === 'APPROACH' ? ['SPAWNING', 'APPROACH'] : c.phase === 'ATTEMPT' ? ['ACTIVE', 'ATTEMPT'] : c.phase === 'FLEE' ? ['RESOLUTION', 'FLEE'] : ['CLEANUP', 'LEAVE'];
    }
    return {
      id: eventId('pickpocket', this.host.location),
      type: 'pickpocket',
      location: this.host.location,
      anchor: c ? { tx: Math.round(c.thief.x), ty: Math.round(c.thief.y) } : null,
      lifecycle,
      phase,
      age: c ? Math.round((this.elapsed - c.since) / 1000) : null,
      maxLeft: c ? Math.max(0, Math.round((STREET_PICKPOCKET.maxDurationMs - (this.elapsed - c.since)) / 1000)) : null,
      unit: 's',
      participants: c ? [{ id: `#${c.thief.id}`, role: 'carterista' }, { id: c.victim === 'player' ? 'jugador' : `#${c.victim.id}`, role: 'víctima' }] : [],
      responders: this.host.responders?.() ?? [],
      cooldownLeft: Math.max(0, Math.round((this.cooldownUntil - this.elapsed) / 1000)),
      forced: c?.forced ?? false,
    };
  }

  get active(): boolean {
    return this.incident !== null;
  }

  // ------------------------------------------ CRIME-01: el jugador lo ve
  /** El robo a otra persona que aún admite una decisión: víctima en la calle, sin decidir y dentro de su ventana. */
  private open(): Incident | null {
    for (const inc of [this.incident, this.recent]) {
      if (!inc || inc.victim === 'player' || inc.decided) continue;
      if (!this.host.people().includes(inc.victim)) continue;
      if (inc.endedAt !== undefined && this.elapsed - inc.endedAt > WITNESS.windowMs) continue;
      return inc;
    }
    return null;
  }

  /** Lo que el jugador puede atender ahora desde `player` (a WITNESS.range tiles o menos de la víctima); null si nada. */
  witnessable(player: TilePoint): WitnessOffer | null {
    const inc = this.open();
    if (!inc || inc.victim === 'player' || dist(inc.victim, player) > WITNESS.range) return null;
    const thief = this.host.people().includes(inc.thief) ? inc.thief : null;
    return { victim: inc.victim, thief, consummated: inc.endedAt !== undefined, amount: inc.amount, record: inc.record };
  }

  /** Apunta la decisión (una sola vez): false si ya no se puede (decidido, caducado, sin víctima). */
  decide(choice: WitnessChoice): boolean {
    const inc = this.open();
    if (!inc) return false;
    inc.decided = choice;
    return true;
  }

  /** La víctima de la última decisión aún válida para entregarle el aviso (en la calle y dentro de la ventana). */
  decidedVictim(choice: WitnessChoice): WitnessOffer | null {
    for (const inc of [this.incident, this.recent]) {
      if (!inc || inc.victim === 'player' || inc.decided !== choice || inc.settled || !this.host.people().includes(inc.victim)) continue;
      if (inc.endedAt !== undefined && this.elapsed - inc.endedAt > WITNESS.windowMs) continue;
      const thief = this.host.people().includes(inc.thief) ? inc.thief : null;
      return { victim: inc.victim, thief, consummated: inc.endedAt !== undefined, amount: inc.amount, record: inc.record };
    }
    return null;
  }

  /** El aviso ya se entregó a esa víctima. */
  delivered(victim: Person): void {
    for (const inc of [this.incident, this.recent]) if (inc && inc.victim === victim) inc.settled = true;
  }

  /** El aviso pendiente se abandona (sin entregar, sin recompensa): la decisión queda tomada y no se vuelve a ofrecer. */
  dropWarning(): void {
    for (const inc of [this.incident, this.recent]) if (inc && inc.decided === 'warn') inc.settled = true;
  }

  /** El número de denuncia del robo con esa víctima (el que acaba de abrir quien avisa). */
  setRecord(victim: Person, record: number): void {
    for (const inc of [this.incident, this.recent]) if (inc && inc.victim === victim) inc.record = record;
  }

  /**
   * Avisada antes del tirón: el carterista lo deja y se va corriendo (leave, como al ser visto), sin robo ni denuncia
   * nueva. Después del tirón no cambia nada (lo robado, robado está). True si lo evitó.
   */
  foil(victim: Person): boolean {
    const inc = this.incident;
    if (!inc || inc.victim !== victim || inc.endedAt !== undefined) return false;
    inc.foiled = true;
    inc.endedAt = this.elapsed;
    inc.phase = 'FLEE';
    inc.phaseAt = this.elapsed;
    inc.thief.delay = 0;
    victim.delay = Math.min(victim.delay, 0);
    this.stats.foiled++;
    if (!this.host.leave(inc.thief, true)) this.finish(inc);
    return true;
  }
}
