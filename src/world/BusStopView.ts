import Phaser from 'phaser';
import { PALETTE, TILE } from '../config/constants';
import type { LocationDef, PointDef } from '../types/game';
import { drawWord, make, px } from './paint';

/** AGENT-V2-07 · el autobús de una parada (textura de world/VehicleArt) y el poste con el rótulo de su línea. */
const BUS_KEY = 'veh-bus-0';
const DRIVE_MS = 1300;
const SPAN = TILE * 14;

/** El poste de la parada, con su línea pintada (sólo B y dígitos: la fuente de paint.ts). */
export function busPole(scene: Phaser.Scene, pt: PointDef, line: string): void {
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

/** Fila del carril bus más cercano a la parada (4 filas como mucho); sin carril, la calle de delante. */
function busRow(loc: LocationDef, pt: PointDef): number {
  for (let d = 1; d <= 4; d++) for (const r of [pt.ty + d, pt.ty - d]) if (loc.ground[r]?.[pt.tx] === 'u') return r;
  return pt.ty + 2;
}

/**
 * Llega, se para `dwellMs`, sube el jugador (`onBoard`) y arranca hasta salir del encuadre (`onGone`). `parked`: ya está
 * parado (se acaba de bajar el jugador) y sólo se marcha. Por la derecha: al norte de la parada va hacia el oeste.
 */
export function runBus(scene: Phaser.Scene, loc: LocationDef, pt: PointDef, dwellMs: number, onBoard: () => void, onGone: () => void, parked = false): void {
  const row = busRow(loc, pt);
  const dir = row > pt.ty ? -1 : 1;
  const x = pt.tx * TILE + TILE / 2;
  const bottom = row * TILE + TILE;
  const bus = scene.add.image(parked ? x : x - dir * SPAN, bottom, BUS_KEY).setOrigin(0.5, 1).setFlipX(dir < 0).setDepth(bottom);
  const leave = (): void => {
    onBoard();
    scene.tweens.add({ targets: bus, x: x + dir * SPAN, duration: DRIVE_MS, ease: 'Cubic.easeIn', onComplete: () => { bus.destroy(); onGone(); } });
  };
  if (parked) scene.time.delayedCall(dwellMs, leave);
  else scene.tweens.add({ targets: bus, x, duration: DRIVE_MS, ease: 'Cubic.easeOut', onComplete: () => scene.time.delayedCall(dwellMs, leave) });
}
