import type Phaser from 'phaser';
import { TILE } from '../config/constants';
import { QUALITY } from '../config/quality';
import type { LocationDef } from '../types/game';
import { film, groundMaterial, MATERIALS, pools, type MaterialId } from '../systems/Materials';
import { materialZones, type WindowSpot } from './BuildingArt';
import { LAMP_LIGHT } from './LampShadows';
import { LAYER } from './Layers';

/**
 * GFX-04 · Materiales en las zonas de LocationDef.materials. De cada zona sale un mapa con el material de cada píxel del
 * suelo y de las fachadas horneadas (primero el suelo; encima, muros, tejados, toldos, carpintería, cristal y puertas).
 * Con él se pintan tres cosas: el relieve, que se hornea y no cuesta nada; el velo de mojado, una imagen cuya
 * transparencia es la humedad; y los brillos, una imagen que sólo se rehace cuando el sol se mueve de paso.
 * Sin shaders: dos imágenes por zona ya lo resuelven. Todo a un píxel del arte y sin suavizar.
 */

const IDS = Object.keys(MATERIALS) as MaterialId[];
/** Px en los que la zona se funde con el resto del mapa: sin costura en mitad de una calle. */
const FADE = 32;

interface Zone {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Índice en IDS + 1 de cada píxel; 0, sin material. */
  map: Uint8Array;
}

const cache = new WeakMap<LocationDef, Zone[]>();

function zonesOf(def: LocationDef, windows: readonly WindowSpot[]): Zone[] {
  const known = cache.get(def);
  if (known) return known;
  const parts = (def.buildings ?? []).flatMap((b) => materialZones(b, windows));
  const solid = new Set<string>();
  for (const b of def.buildings ?? []) for (let y = b.ty; y < b.ty + b.h; y++) for (let x = b.tx; x < b.tx + b.w; x++) solid.add(`${x},${y}`);
  const zones = (def.materials ?? []).map((r): Zone => {
    const z: Zone = { x: r.tx * TILE, y: r.ty * TILE, w: r.w * TILE, h: r.h * TILE, map: new Uint8Array(r.w * r.h * TILE * TILE) };
    const fill = (m: MaterialId, x: number, y: number, w: number, h: number): void => {
      const [x0, x1] = [Math.max(0, x - z.x), Math.min(z.w, x + w - z.x)];
      if (x1 <= x0) return;
      for (let row = Math.max(0, y - z.y); row < Math.min(z.h, y + h - z.y); row++) z.map.fill(IDS.indexOf(m) + 1, row * z.w + x0, row * z.w + x1);
    };
    for (let ty = r.ty; ty < r.ty + r.h; ty++) for (let tx = r.tx; tx < r.tx + r.w; tx++) {
      const m = solid.has(`${tx},${ty}`) ? undefined : groundMaterial(def.ground[ty]?.[tx]);
      if (m) fill(m, tx * TILE, ty * TILE, TILE, TILE);
    }
    for (const p of parts) fill(p.m, p.x, p.y, p.w, p.h);
    return z;
  });
  cache.set(def, zones);
  return zones;
}

const rgb = (hex: string): readonly [number, number, number] => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as unknown as [number, number, number];
const TINT = new Map(IDS.map((id) => [id, rgb(MATERIALS[id].base)]));

/** Un píxel por píxel de la zona: color y transparencia (0–1), o nada. */
function paint(ctx: CanvasRenderingContext2D, z: Zone, at: (m: MaterialId, x: number, y: number) => readonly [readonly [number, number, number], number] | null): void {
  const img = ctx.createImageData(z.w, z.h);
  for (let y = 0, i = 0; y < z.h; y++) for (let x = 0; x < z.w; x++, i++) {
    if (!z.map[i]) continue;
    const p = at(IDS[z.map[i] - 1], z.x + x, z.y + y);
    if (!p) continue;
    const edge = Math.min(1, (Math.min(x, y, z.w - 1 - x, z.h - 1 - y) + 1) / FADE);
    [img.data[i * 4], img.data[i * 4 + 1], img.data[i * 4 + 2]] = p[0];
    img.data[i * 4 + 3] = Math.round(255 * p[1] * edge);
  }
  ctx.putImageData(img, 0, 0);
}

const DARK = [16, 13, 26] as const;
const LIGHT = [255, 246, 228] as const;
const WET = [10, 14, 24] as const;

/** El relieve de cada material, horneado en el suelo. Una vez por visita. */
export function bakeMaterials(scene: Phaser.Scene, rt: Phaser.GameObjects.RenderTexture, def: LocationDef, windows: readonly WindowSpot[]): void {
  for (const z of zonesOf(def, windows)) {
    const key = '__materials';
    const texture = scene.textures.createCanvas(key, z.w, z.h);
    if (!texture) continue;
    paint(texture.getContext(), z, (m, x, y) => {
      const d = MATERIALS[m].relief(x, y);
      return d === 0 ? null : [d < 0 ? DARK : LIGHT, Math.abs(d) * MATERIALS[m].variation];
    });
    texture.refresh();
    rt.draw(key, z.x, z.y);
    scene.textures.remove(key);
  }
}

/** El velo de una zona empapada: cada material oscurece lo suyo, el agua se queda en lámina y sólo lo liso devuelve el cielo (film). */
function wetPixel(m: MaterialId, x: number, y: number): readonly [readonly [number, number, number], number] | null {
  const id = pools(m, x, y) ? 'water' : m;
  const { reflect, wet } = MATERIALS[id];
  if (film(id, x, y)) return [TINT.get(id)!, reflect * 0.38];
  return wet ? [WET, wet] : null;
}

export class MaterialView {
  private readonly wetFilms: Phaser.GameObjects.Image[] = [];
  private readonly shines: { zone: Zone; texture: Phaser.Textures.CanvasTexture; img: Phaser.GameObjects.Image }[] = [];
  private step = Number.NaN;

  constructor(scene: Phaser.Scene, def: LocationDef, windows: readonly WindowSpot[]) {
    // En calidad baja, sólo el relieve horneado.
    if (!QUALITY.reflections) return;
    zonesOf(def, windows).forEach((zone, i) => {
      const add = (kind: string): { texture: Phaser.Textures.CanvasTexture; fresh: boolean; img: Phaser.GameObjects.Image } => {
        const key = `materials-${kind}-${def.id}-${i}`;
        const fresh = !scene.textures.exists(key);
        const texture = (fresh ? scene.textures.createCanvas(key, zone.w, zone.h) : scene.textures.get(key)) as Phaser.Textures.CanvasTexture;
        return { texture, fresh, img: scene.add.image(zone.x, zone.y, key).setOrigin(0, 0).setDepth(LAYER.decal).setVisible(false) };
      };
      const film = add('wet');
      if (film.fresh) {
        paint(film.texture.getContext(), zone, wetPixel);
        film.texture.refresh();
      }
      this.wetFilms.push(film.img);
      this.shines.push({ zone, ...add('shine') });
    });
  }

  /** Cada fotograma: dos transparencias. Los brillos se repintan sólo si el sol ha cambiado de paso (unas quince veces al día). */
  update(wet: number): void {
    for (const f of this.wetFilms) f.setVisible(wet > 0.03).setAlpha(wet);
    if (!this.shines.length) return;
    const { sun, night } = LAMP_LIGHT;
    const step = sun ? Math.round(sun.dx * 8) : Number.isNaN(this.step) ? 0 : this.step;
    if (step !== this.step) {
      this.step = step;
      for (const s of this.shines) {
        paint(s.texture.getContext(), s.zone, (m, x, y) => {
          const { shine, gloss } = MATERIALS[m];
          const g = shine ? gloss(x, y, step) : 0;
          return g ? [TINT.get(m)!, g * shine] : null;
        });
        s.texture.refresh();
      }
    }
    // De noche mandan las farolas y el interior encendido.
    const alpha = (1 - night) * (0.4 + 0.6 * (sun?.strength ?? 0));
    for (const s of this.shines) s.img.setVisible(alpha > 0.03).setAlpha(alpha);
  }
}
