import type Phaser from 'phaser';
import { PALETTE, TILE } from '../config/constants';
import { LAYER } from './Layers';

/**
 * Los gritos de la calle (StreetLife.shoutsNow: «¡Mi cartera!»): un texto corto sobre quien lo dice mientras dura.
 * Un puñado fijo de textos, el mismo estilo que el de AlleyDealView; nada permanente.
 */
export class ShoutView {
  private readonly pool: Phaser.GameObjects.Text[] = [];

  constructor(scene: Phaser.Scene) {
    const style = { fontFamily: 'monospace', fontSize: '7px', color: PALETTE.pavementLit, stroke: PALETTE.ink, strokeThickness: 2, padding: { x: 1, y: 1 }, align: 'center', wordWrap: { width: 120 } };
    for (let i = 0; i < 3; i++) this.pool.push(scene.add.text(0, 0, '', style).setOrigin(0.5, 1).setResolution(3).setDepth(LAYER.light + 2).setVisible(false));
  }

  sync(shouts: readonly { who: { x: number; y: number }; text: string }[]): void {
    this.pool.forEach((t, i) => {
      const s = shouts[i];
      if (!s) {
        if (t.visible) t.setVisible(false);
        return;
      }
      t.setText(s.text).setPosition(s.who.x * TILE + TILE / 2, Math.max(14, s.who.y * TILE - 18)).setVisible(true);
    });
  }
}
