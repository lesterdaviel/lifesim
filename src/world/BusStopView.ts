import Phaser from 'phaser';
import { PALETTE, TILE } from '../config/constants';
import type { BusLine, BusStop } from '../data/busLines';
import { busDirection, busPosition, busRow, busSpotIn, type BusSpot } from '../systems/Bus';
import type { LocationDef, PointDef } from '../types/game';
import { drawWord, make, px } from './paint';

/** AGENT-V2-07 · el autobús de una parada (textura de world/VehicleArt) y el poste con el rótulo de su línea. */
const BUS_KEY = 'veh-bus-0';

/** El poste de la parada, con su línea pintada (sólo B y dígitos: la fuente de paint.ts). */
function busPole(scene: Phaser.Scene, pt: PointDef, line: string): void {
  const key = `bus-pole-${line}`;
  make(scene, key, 15, 30, (ctx) => {
    px(ctx, PALETTE.outline, 6, 9, 3, 21);
    px(ctx, PALETTE.metal, 7, 10, 1, 20);
    px(ctx, PALETTE.outline, 0, 0, 15, 11);
    px(ctx, PALETTE.amber, 1, 1, 13, 9);
    drawWord(ctx, line, 2, 2, PALETTE.ink, 1);
  });
  const x = pt.tx * TILE + 3;
  const y = pt.ty * TILE + TILE;
  scene.add.image(x, y, key).setOrigin(0.5, 1).setDepth(y - 1);
}

/**
 * BUS-FIX-01 · El autobús de una parada, por horario (systems/Bus.busPhase): cada fotograma se coloca donde dice el reloj
 * (entrando por su calzada, parado en la parada o saliendo), sin estado propio ni nada que simular fuera de esta escena.
 * Al subir el jugador, se queda parado (`hold`) hasta el fundido.
 */
export class BusStopView {
  private readonly bus: Phaser.GameObjects.Image;
  private readonly x: number;
  private readonly dir: 1 | -1;
  private readonly line: BusLine;
  private readonly stop: BusStop;
  private readonly spot: (s: BusStop) => BusSpot | null;
  private held = false;

  constructor(scene: Phaser.Scene, loc: LocationDef, line: BusLine, stop: BusStop, pt: PointDef) {
    this.line = line;
    this.stop = stop;
    this.spot = (s) => busSpotIn(loc, s);
    busPole(scene, pt, line.id);
    const row = busRow(loc.ground, pt);
    if (row === null) throw new Error(`[${loc.id}] parada ${stop.id}: sin calzada para el bus junto a ${pt.tx},${pt.ty}`);
    this.dir = busDirection(row, pt);
    this.x = pt.tx * TILE + TILE / 2;
    const bottom = row * TILE + TILE;
    this.bus = scene.add.image(this.x, bottom, BUS_KEY).setOrigin(0.5, 1).setFlipX(this.dir < 0).setDepth(bottom).setVisible(false);
  }

  /**
   * El jugador ha subido: el bus sigue parado delante de la parada, pase lo que pase con el reloj (`visible`). Las demás
   * paradas del barrio se congelan sin bus (`visible` false): es el mismo, no se pinta otro mientras dura el fundido.
   */
  hold(visible = true): void {
    this.held = true;
    this.bus.setPosition(this.x, this.bus.y).setVisible(visible);
  }

  update(minuteOfDay: number): void {
    if (this.held) return;
    // Frena al llegar y arranca despacio al irse (systems/Bus.busPosition); una sola pasada aunque haya dos paradas aquí.
    const x = busPosition(this.line, this.stop, minuteOfDay, this.spot);
    this.bus.setVisible(x !== null);
    if (x !== null) this.bus.setPosition(x * TILE, this.bus.y);
  }
}
