import Phaser from 'phaser';
import { TILE } from '../config/constants';
import { barrierTiles, tilesOf, type Works } from '../systems/Works';
import { standing } from './Layers';
import { PROPS } from './tiles';

/**
 * Las vallas de las obras (systems/Works): el prop `barrier` de siempre (world/StreetArt drawBarrier) y, debajo de
 * cada una, un cuerpo estático con el collider del jugador, como los puestos de world/PopUpView. Se ve y choca a la
 * vez, sólo lo que Works.barriers dice: una valla a la vista nunca se atraviesa. Works no pone una valla sobre nadie
 * (la escena le pasa los tiles que pisa el cuerpo del jugador), así que aquí no hay que esperar a que se aparte.
 */

const W = PROPS.barrier.tilesWide ?? 1;

interface Piece {
  img: Phaser.GameObjects.Image;
  body: Phaser.GameObjects.Zone;
  collider: Phaser.Physics.Arcade.Collider;
}

export class WorksView {
  private readonly sites: { works: Works; pieces: Piece[]; shown: number }[];

  constructor(scene: Phaser.Scene, works: readonly Works[], player: Phaser.GameObjects.GameObject) {
    this.sites = works.map((w) => ({
      works: w,
      shown: 0,
      pieces: barrierTiles(w.def).map((b) => {
        const baseY = (b.ty + 1) * TILE;
        const img = scene.add.image(b.tx * TILE + (W * TILE) / 2, baseY, PROPS.barrier.key).setOrigin(0.5, 1).setDepth(standing(baseY)).setVisible(false);
        const body = scene.add.zone(b.tx * TILE, b.ty * TILE, W * TILE, TILE).setOrigin(0, 0);
        scene.physics.add.existing(body, true);
        const collider = scene.physics.add.collider(player, body);
        (body.body as Phaser.Physics.Arcade.StaticBody).enable = false;
        return { img, body, collider };
      }),
    }));
  }

  /** Enseña y activa las vallas puestas ahora (minuto absoluto `t`); sólo toca las que cambian. */
  sync(t: number): void {
    for (const s of this.sites) {
      const k = s.works.barriers(t).length;
      if (k === s.shown) continue;
      s.pieces.forEach((p, i) => {
        p.img.setVisible(i < k);
        (p.body.body as Phaser.Physics.Arcade.StaticBody).enable = i < k;
      });
      s.shown = k;
    }
  }

  /** Cuerpos activos ahora y los tiles que cubren (depuración y e2e: tienen que ser la huella de Works). */
  status(): { bodies: number; tiles: string[] } {
    const placed = this.sites.flatMap((s) => barrierTiles(s.works.def).slice(0, s.shown));
    const bodies = this.sites.reduce((n, s) => n + s.pieces.filter((p) => (p.body.body as Phaser.Physics.Arcade.StaticBody).enable).length, 0);
    return { bodies, tiles: [...tilesOf(placed)].sort() };
  }

  destroy(): void {
    for (const s of this.sites) for (const p of s.pieces) {
      p.collider.destroy();
      p.img.destroy();
      p.body.destroy();
    }
    this.sites.length = 0;
  }
}
