import type Phaser from 'phaser';

/**
 * GFX-01 · Lo quieto que no se ve no se envía. Phaser 3 no descarta lo que cae fuera de la cámara: cada imagen visible
 * del mapa pasa por el renderer en cada fotograma. Aquí los props y los cables se reparten en sectores y la cámara sólo
 * pinta los sectores a la vista, con margen. Se hace con el filtro de cámara de cada objeto (camera.ignore), no con
 * `visible`: eso lo tocan otros sistemas (el viento, lo que se aparta para ver al jugador) y world/LightDepth lo lee.
 * Sólo trabaja cuando la vista cambia de sector; entre medias, una comparación.
 */
const SECTOR = 128;
/** Px de más alrededor: la cámara de este fotograma aún no se ha movido cuando se decide. */
const MARGIN = 48;

interface Box { l: number; t: number; r: number; b: number }

/** Los sectores que pisa una caja, como [x0, y0, x1, y1] incluidos. */
export const sectorsOf = (b: Box): [number, number, number, number] => [Math.floor(b.l / SECTOR), Math.floor(b.t / SECTOR), Math.floor(b.r / SECTOR), Math.floor(b.b / SECTOR)];

export class SectorCull {
  private readonly camera: Phaser.Cameras.Scene2D.Camera;
  private readonly items: { obj: Phaser.GameObjects.Image; at: [number, number, number, number]; on: boolean }[] = [];
  private seen = '';

  constructor(scene: Phaser.Scene, objects: readonly Phaser.GameObjects.Image[]) {
    this.camera = scene.cameras.main;
    for (const obj of objects) {
      const l = obj.x - obj.originX * obj.displayWidth;
      const t = obj.y - obj.originY * obj.displayHeight;
      const item = { obj, at: sectorsOf({ l, t, r: l + obj.displayWidth, b: t + obj.displayHeight }), on: true };
      this.items.push(item);
      obj.once('destroy', () => {
        const i = this.items.indexOf(item);
        if (i >= 0) this.items.splice(i, 1);
      });
    }
  }

  update(): void {
    const v = this.camera.worldView;
    // Antes del primer fotograma la cámara no tiene vista: todo encendido.
    if (!v.width) return;
    const [x0, y0, x1, y1] = sectorsOf({ l: v.x - MARGIN, t: v.y - MARGIN, r: v.right + MARGIN, b: v.bottom + MARGIN });
    const key = `${x0},${y0},${x1},${y1}`;
    if (key === this.seen) return;
    this.seen = key;
    for (const it of this.items) {
      const on = it.at[0] <= x1 && it.at[2] >= x0 && it.at[1] <= y1 && it.at[3] >= y0;
      if (on === it.on) continue;
      it.on = on;
      if (on) it.obj.cameraFilter &= ~this.camera.id;
      else it.obj.cameraFilter |= this.camera.id;
    }
  }
}
