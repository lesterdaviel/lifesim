import Phaser from 'phaser';
import { TILE } from '../config/constants';
import type { VehicleType } from '../data/vehicles';
import type { Traffic, Vehicle } from '../systems/Traffic';
import { TRAFFIC_EMISSION } from '../data/emission';
import { EMISSIVE_DEPTH, haloTexture, nightAt } from './Lighting';
import { LightDepth } from './LightDepth';
import { lampsOf, vehicleKey } from './VehicleArt';
import { LAMP_LIGHT } from './LampShadows';
import { CAST_PER_PX, shadowTip } from '../systems/Sunlight';
import { QUALITY } from '../config/quality';

/** Media vuelta de la rotativa, en ms. */
const BEACON_MS = 420;

interface Parts {
  body: Phaser.GameObjects.Image;
  head: Phaser.GameObjects.Image;
  tail: Phaser.GameObjects.Image;
  roof: Phaser.GameObjects.Image;
  /** El brillo pegado al faro y al piloto; el del piloto crece al frenar. */
  headHalo: Phaser.GameObjects.Image;
  tailHalo: Phaser.GameObjects.Image;
  /** El haz de los faros en el suelo, de noche. */
  beam: Phaser.GameObjects.Image;
  /** Con el asfalto mojado, el faro y el piloto repetidos en el agua: una raya vertical tenue. */
  glint: Phaser.GameObjects.Image;
  tailGlint: Phaser.GameObjects.Image;
  /** La sombra del sol: la silueta del coche aplastada en el suelo, estirada hacia donde cae la sombra. */
  cast: Phaser.GameObjects.Image;
}

/**
 * Pinta systems/Traffic.ts, que no sabe de Phaser: un sprite por vehículo,
 * sacado de un pozo, y encima sus luces. Los faros y los pilotos se encienden
 * al caer la tarde; el freno, siempre que frena; la rotativa, girando.
 */
export class TrafficView {
  private readonly scene: Phaser.Scene;
  private readonly traffic: Traffic<VehicleType>;
  private readonly hour: () => number;
  private readonly parts = new Map<Vehicle<VehicleType>, Parts>();
  private readonly pool: Parts[] = [];
  /** Cuánto de mojado está el suelo (0–1): sin él, seco. */
  private readonly wet: () => number;

  constructor(scene: Phaser.Scene, traffic: Traffic<VehicleType>, hour: () => number, wet: () => number = () => 0) {
    this.scene = scene;
    this.traffic = traffic;
    this.hour = hour;
    this.wet = wet;
    this.sync(0);
  }

  sync(time: number): void {
    const night = nightAt(this.hour());
    const wet = this.wet();
    const glinting = night > 0.25 && wet > 0.25;
    const alive = new Set(this.traffic.vehicles);
    for (const [v, parts] of this.parts) {
      if (alive.has(v)) continue;
      for (const img of Object.values(parts)) img.setVisible(false);
      this.pool.push(parts);
      this.parts.delete(v);
    }
    for (const v of this.traffic.vehicles) {
      const p = this.parts.get(v) ?? this.take(v);
      const L = v.type.length;
      const flip = v.dir < 0;
      const bottom = v.row * TILE + TILE;
      const left = Math.round(v.x - L / 2);
      const top = bottom - v.type.height;
      // Un turismo cabecea al frenar; un autobús o un camión, más pesados, no se inmutan.
      const dip = v.braking && v.speed > 6 && L < 48 ? 1 : 0;
      p.body.setPosition(left, top + dip).setDepth(bottom).setVisible(true);
      const sun = QUALITY.shadowDetail >= 1 ? LAMP_LIGHT.sun : null;
      const sunny = !!sun && !LAMP_LIGHT.shaded(left + L / 2, bottom);
      p.cast.setVisible(sunny);
      if (sun && sunny) {
        const [ox, oy] = shadowTip(v.type.height * CAST_PER_PX, sun);
        // Se estira desde el coche hasta la punta: desplazada entera, con el sol bajo se despegaba de las ruedas.
        p.cast.setPosition(Math.round(left + Math.min(0, ox)), Math.round(bottom + oy / 2)).setScale((L + Math.abs(ox)) / L, 0.6).setDepth(bottom - 1).setAlpha(0.3 * sun.strength);
      }

      // Luces: en px del sprite mirando a la derecha; hacia el oeste, en espejo.
      const lamps = lampsOf(v.type);
      const at = ([lx, ly]: readonly [number, number], w: number): [number, number] => [left + (flip ? L - lx - w : lx), top + ly];
      const [hx, hy] = at(lamps.head, 1);
      const [tx, ty] = at(lamps.tail, 1);
      p.head.setPosition(hx, hy).setVisible(night > 0.25);
      p.tail.setPosition(tx, ty).setVisible(v.braking || night > 0.25).setAlpha(v.braking ? 1 : 0.6);
      const halos = night > 0.25 && QUALITY.halos > 0;
      p.headHalo.setPosition(hx, hy + 1).setVisible(halos).setAlpha(night * TRAFFIC_EMISSION.headHalo);
      p.tailHalo.setPosition(tx, ty + 1).setVisible(halos).setAlpha(night * (v.braking ? TRAFFIC_EMISSION.brakeHalo : TRAFFIC_EMISSION.tailHalo));
      p.beam.setPosition(hx + (flip ? 0 : 1), bottom - 4).setOrigin(flip ? 1 : 0, 0.5).setFlipX(flip).setVisible(night > 0.25).setAlpha(night * (TRAFFIC_EMISSION.beam + wet * TRAFFIC_EMISSION.beamWet));
      p.glint.setPosition(hx + v.dir * 3, bottom + 5).setVisible(glinting).setAlpha(night * wet * 0.55);
      p.tailGlint.setPosition(tx, bottom + 4).setVisible(glinting).setAlpha(night * wet * (v.braking ? 0.5 : 0.28));
      if (lamps.roof) {
        const [rx, ry] = at(lamps.roof, 2);
        // La rotativa gira siempre; el verde de libre del taxi, de noche.
        // El patrulla, sólo yendo a un aviso (Vehicle.alert), y más deprisa.
        const roof = v.type.trim?.roof;
        const on = roof === 'beacon' ? Math.floor((time + v.id * 97) / BEACON_MS) % 2 === 0 : roof === 'police' ? !!v.alert && Math.floor(time / (BEACON_MS / 2)) % 2 === 0 : night > 0.25;
        p.roof.setPosition(rx, ry).setVisible(on);
      } else p.roof.setVisible(false);
    }
  }

  private take(v: Vehicle<VehicleType>): Parts {
    const p = this.pool.pop() ?? this.make(v);
    p.body.setTexture(vehicleKey(v.type, v.color)).setFlipX(v.dir < 0);
    p.roof.setTexture(v.type.trim?.roof === 'beacon' ? 'veh-roof-beacon' : v.type.trim?.roof === 'police' ? 'veh-roof-police' : 'veh-roof-taxi');
    p.cast.setTexture(vehicleKey(v.type, v.color)).setFlipX(v.dir < 0);
    this.parts.set(v, p);
    return p;
  }

  /** Un vehículo nuevo del pozo: sus luces van detrás de quien cruza por delante y el coche tapa lo que tiene detrás (world/LightDepth). */
  private make(v: Vehicle<VehicleType>): Parts {
    const s = this.scene;
    const p: Parts = {
      body: s.add.image(0, 0, vehicleKey(v.type, v.color)).setOrigin(0, 0),
      head: s.add.image(0, 0, 'veh-head').setOrigin(0, 0).setDepth(EMISSIVE_DEPTH),
      tail: s.add.image(0, 0, 'veh-tail').setOrigin(0, 0).setDepth(EMISSIVE_DEPTH),
      roof: s.add.image(0, 0, 'veh-roof-taxi').setOrigin(0, 0).setDepth(EMISSIVE_DEPTH),
      headHalo: s.add.image(0, 0, haloTexture(s, 13)).setTint(0xfff0c8).setBlendMode(Phaser.BlendModes.ADD).setDepth(EMISSIVE_DEPTH - 1),
      tailHalo: s.add.image(0, 0, haloTexture(s, 13)).setTint(0xff4a34).setBlendMode(Phaser.BlendModes.ADD).setDepth(EMISSIVE_DEPTH - 1),
      beam: s.add.image(0, 0, 'fx-beam').setTint(0xfff0c8).setBlendMode(Phaser.BlendModes.ADD).setDepth(EMISSIVE_DEPTH - 1),
      glint: s.add.image(0, 0, 'fx-light').setScale(0.07, 0.42).setTint(0xfff0c8).setBlendMode(Phaser.BlendModes.ADD).setDepth(EMISSIVE_DEPTH - 1),
      tailGlint: s.add.image(0, 0, 'fx-light').setScale(0.06, 0.32).setTint(0xff5a44).setBlendMode(Phaser.BlendModes.ADD).setDepth(EMISSIVE_DEPTH - 1),
      cast: s.add.image(0, 0, vehicleKey(v.type, v.color)).setOrigin(0, 1).setScale(1, 0.6).setTintFill(0x140f1c).setVisible(false),
    };
    const depth = LightDepth.of(s);
    // Las luces del coche están a la altura de su pie; el haz y los reflejos, en el suelo de delante: los tapa quien está más cerca.
    for (const l of [p.head, p.tail, p.roof, p.headHalo, p.tailHalo, p.glint, p.tailGlint]) depth.light(l, () => p.body.depth);
    // El haz va un pelo por detrás: el coche de delante, en el mismo carril, lo tapa en vez de salir quemado.
    depth.light(p.beam, () => p.body.depth - 0.5);
    depth.occluder(p.body);
    return p;
  }
}
