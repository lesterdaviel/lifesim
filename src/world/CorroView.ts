import Phaser from 'phaser';
import { BEAT_MS } from '../audio/beat';
import { TILE } from '../config/constants';
import { HOST } from '../data/rap';
import type { StreetAct } from '../data/streetActs';
import { liveAt } from '../systems/Rap';
import type { Agent } from '../systems/Crowd';
import type { Walker } from '../systems/StreetLife';
import type { AmbientPlacement } from '../entities/Character';
import type { LocationDef } from '../types/game';
import type { Pose } from './HumanArt';
import type { StandHook } from './CrowdView';

/** Quien habla da un paso adelante y quien acaba, uno atrás (px); lo que tarda en darlo. */
const STEP_IN = 5;
const STEP_BACK = -3;
const EASE_MS = 140;
/** Brazo en alto (world/HumanArt). */
const ARM_UP: Pose = 7;
/** Los dos brazos arriba: sólo cuando estalla el corro. */
const ARMS_UP: Pose = 21;

/** Lo que pasa ahora en el corro: quién habla (índice de StreetAct.pitch; 'player' si es el jugador), qué dice y si se celebra. */
export interface Stage {
  who: number | 'player' | null;
  text?: string;
  /** Cuánto lleva de su frase (0–1): alguien se inclina justo antes del remate. */
  u: number;
  /** Cómo responde el público, de 0 a 3 (systems/Rap.crowdOf): cuántos levantan el brazo; en el 3, todos y saltando. */
  cheer: number;
  /** Comentan entre ellos: el murmullo que deja una réplica floja. */
  murmur?: boolean;
}

/**
 * Cómo se mueve el corro de rimas (data/streetActs.ts `crew`): cada persona sigue siendo un agente de StreetLife que
 * pinta CrowdView; aquí sólo se decide su gesto (las cabezas al compás, cada una a su tiempo; el brazo del MC; el
 * remate) y el paso adelante o atrás. Sin el jugador, lo que pasa sale del reloj (systems/Rap.liveAt); en su turno lo
 * manda WorldScene con `duel`. No crea sprites ni cuerpos: cuando la gente se va, no queda nada.
 */
export class CorroView implements StandHook {
  readonly act: StreetAct;
  /** El recuadro del corro, para encuadrarlo (px). */
  readonly ringRect: Phaser.Geom.Rectangle;
  /** El turno del jugador, mientras dura. */
  duel: Stage | null = null;
  /** Hasta cuándo jalea el público porque el jugador ha animado (ms de la escena). */
  cheerUntil = 0;
  private stage: Stage = { who: null, u: 0, cheer: 0 };
  private readonly still: boolean;
  private readonly offset = new Map<number, number>();
  private last = 0;
  private blend = 1;

  constructor(def: LocationDef, act: StreetAct, reducedMotion: boolean) {
    this.act = act;
    this.still = reducedMotion;
    const at = act.pitch.map((id) => def.points![id]);
    const x0 = Math.min(...at.map((p) => p.tx));
    const y0 = Math.min(...at.map((p) => p.ty)) - 1;
    const x1 = Math.max(...at.map((p) => p.tx)) + 1;
    const y1 = Math.max(...at.map((p) => p.ty)) + 1;
    this.ringRect = new Phaser.Geom.Rectangle(x0 * TILE, y0 * TILE, (x1 - x0) * TILE, (y1 - y0) * TILE);
  }

  /** Cada fotograma, antes de pintar a la gente. `minutes`: desde que abrió; null si no está en marcha. */
  update(time: number, day: number, minutes: number | null): void {
    this.blend = 1 - Math.exp(-Math.max(0, time - this.last) / EASE_MS);
    this.last = time;
    if (minutes === null) this.stage = { who: null, u: 0, cheer: 0 };
    else if (this.duel) this.stage = this.duel;
    else {
      const b = liveAt(day, minutes);
      this.stage = { who: b.who, text: b.text, u: b.u, cheer: time < this.cheerUntil || b.kind === 'verdict' ? 3 : b.kind === 'reply' && b.u > 0.8 ? 2 : 0 };
    }
  }

  /** Lo que se lee sobre quien habla (world/ShoutView): una sola frase a la vez, y sólo si ya está en su sitio. */
  line(agents: readonly Walker[], player: { x: number; y: number }): { who: { x: number; y: number }; text: string }[] {
    const { who, text } = this.stage;
    if (!text || who === null) return [];
    if (who === 'player') return [{ who: player, text }];
    const a = agents.find((w) => w.gig?.def === this.act && w.gig.member === who && w.staying && !w.vanish && w.state === 'PERFORM');
    return a ? [{ who: a, text }] : [];
  }

  private memberOf(a: Agent): number | null {
    const w = a as Walker;
    return w.gig?.def === this.act && w.state === 'PERFORM' && w.staying ? w.gig.member : null;
  }

  /** Si esa persona del público se suma a una respuesta de ese tamaño: una de cada tres, dos o todas. */
  private cheers(m: number, cheer: number): boolean {
    const { audience } = this.act.crew!;
    return m >= audience && (m - audience) % 3 < cheer;
  }

  react(a: Agent, time: number): AmbientPlacement | undefined {
    const m = this.memberOf(a);
    if (m === null) return undefined;
    const { who, cheer } = this.stage;
    const beat = Math.floor((time + m * 137) / BEAT_MS);
    let up = false;
    // Quien rima marca el compás con la mano; el público, sólo en el remate, y cada cual a su tiempo.
    if (m === who) up = beat % 2 === 0;
    else if (this.cheers(m, cheer)) up = this.still || Math.floor((time + m * 190) / 320) % 3 !== 0;
    const pose = !up ? undefined : m !== who && cheer === 3 ? ARMS_UP : ARM_UP;
    return { frame: { step: { name: 'corro', ms: [0, 0], ...(pose === undefined ? {} : { pose }) }, key: pose === undefined ? 'rest' : `up${pose}`, t: 0 }, start: 0 };
  }

  dress(): undefined {
    return undefined;
  }

  nudge(a: Agent, time: number): { dx: number; dy: number } | undefined {
    const m = this.memberOf(a);
    if (m === null) {
      this.offset.delete(a.id);
      return undefined;
    }
    const { audience } = this.act.crew!;
    const { who, u, cheer, murmur } = this.stage;
    const toward = a.dir === 'right' ? 1 : a.dir === 'left' ? -1 : 0;
    let dx = 0;
    if (m !== HOST && m < audience) dx = toward * (m === who ? STEP_IN : who === null ? 0 : STEP_BACK);
    // El primero del público se inclina hacia el centro justo antes del remate.
    else if (m === audience && who !== HOST && u > 0.65 && !cheer) dx = Math.sign(this.ringRect.centerX - (a.x * TILE + TILE / 2)) * 2;
    // Un murmullo: cada cual se vuelve un poco hacia quien tiene al lado.
    else if (murmur && m >= audience) dx = m % 2 ? 1 : -1;
    const now = this.offset.get(a.id) ?? 0;
    const next = this.still ? dx : now + (dx - now) * this.blend;
    this.offset.set(a.id, next);
    // La cabeza al compás, cada persona con su desfase: se ve también sin sonido.
    const bob = !this.still && ((time + m * 137) % BEAT_MS) / BEAT_MS < 0.4 ? 1 : 0;
    const hop = !this.still && cheer === 3 && this.cheers(m, cheer) && Math.floor((time + m * 190) / 160) % 2 === 0;
    return { dx: Math.round(next), dy: hop ? -2 : bob };
  }
}
