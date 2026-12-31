import Phaser from 'phaser';
import { PALETTE, TILE, WIDEST_VIEW } from '../config/constants';
import type { LocationDef } from '../types/game';
import { isWall, PROPS, propKey, TILES, variantKey } from './tiles';
import { LAYER, seat, standing } from './Layers';
import { solidMask } from '../systems/LocationSystem';
import { bakeBuildings, type GlowSpot, type WindowSpot } from './BuildingArt';
import { painted, paintSurfaces } from './Surfaces';
import { hex, zonesOf } from '../systems/Districts';
import { gradingOf } from '../systems/ColorGrading';
import { METRO_GRADE } from '../data/stationLighting';
import { DISTRICTS } from '../data/districts';
import { bakeDetail } from './Detail';
import { finishKey, finished } from './UrbanFinish';
import { LightDepth } from './LightDepth';
import { addLandmarks } from './LandmarkArt';
import { addBuildingVolume } from './BuildingVolume';
import { ambientOcclusion, CAST_PER_PX, type Caster } from '../systems/Sunlight';
import { bakeMaterials } from './MaterialView';
import { addAerialCables, bakeUrbanDetail, detailKey } from './UrbanDetailArt';

/** Lado en px de la caja de colisión de un poste, al pie de su tile (PropDef.post). */
const POST_BODY = 6;

export interface BuiltLocation {
  widthPx: number;
  heightPx: number;
  solids: Phaser.Physics.Arcade.StaticGroup;
  /** Cristales de fachada: los enciende world/Lighting de noche. */
  windows: WindowSpot[];
  /** Partes de edificio que brillan de noche (rótulos, apliques). */
  glows: GlowSpot[];
  /** Imágenes que no se mueven de su sitio (props y cables): las que world/SectorCull deja de pintar fuera de cámara. */
  statics: Phaser.GameObjects.Image[];
  /** Lo que está en la calle y echa sombra al sol, con su huella dibujada (world/Lighting). */
  casters: Caster[];
}

/** Dónde apoya un dibujo: primera y última columna de sus tres filas de abajo, y su alto pintado. */
interface Foot { left: number; right: number; tall: number }
/** Por textura: el mismo dibujo apoya siempre igual, así que se mira una vez por partida. */
const feet = new Map<string, Foot>();

function footOf(scene: Phaser.Scene, key: string): Foot {
  const known = feet.get(key);
  if (known) return known;
  const texture = scene.textures.get(key);
  const { width: w, height: h } = texture.getSourceImage();
  const foot: Foot = { left: 0, right: w, tall: h };
  if (texture instanceof Phaser.Textures.CanvasTexture) {
    const { data } = texture.getContext().getImageData(0, 0, w, h);
    let [top, bottom, left, right] = [-1, -1, w, 0];
    for (let y = h - 1; y >= 0; y--) for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] < 128) continue;
      if (bottom < 0) bottom = y;
      top = y;
      if (bottom - y < 3) [left, right] = [Math.min(left, x), Math.max(right, x + 1)];
    }
    if (bottom >= 0) Object.assign(foot, { left, right, tall: bottom - top + 1 });
  }
  feet.set(key, foot);
  return foot;
}

/** La textura con la que se ve una colocación: la de siempre o, con el acabado del sitio (HD-03, world/UrbanFinish), la suya. */
function placedKey(scene: Phaser.Scene, def: LocationDef, p: LocationDef['props'][number]): string {
  return detailKey(scene, def, finishKey(scene, def, propKey(PROPS[p.kind], p.tx, p.ty, p.variant), p.tx, p.ty), p.tx, p.ty);
}

function addSolid(
  scene: Phaser.Scene,
  solids: Phaser.Physics.Arcade.StaticGroup,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const zone = scene.add.zone(x, y, w, h).setOrigin(0, 0);
  solids.add(zone);
  (zone.body as Phaser.Physics.Arcade.StaticBody).updateFromGameObject();
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * Rectángulos que cubren exactamente los tiles sólidos: tramos horizontales de
 * cada fila que se alargan hacia abajo mientras la fila siguiente repita el
 * mismo tramo. Menos cuerpos y menos juntas en las que engancharse al rozar.
 */
export function solidRects(mask: readonly (readonly boolean[])[]): Rect[] {
  const done: Rect[] = [];
  let open = new Map<string, Rect>();
  for (let y = 0; y <= mask.length; y++) {
    const row = mask[y] ?? [];
    const next = new Map<string, Rect>();
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      const start = x;
      while (x + 1 < row.length && row[x + 1]) x++;
      const key = `${start},${x - start + 1}`;
      const rect = open.get(key);
      if (rect) {
        rect.h += 1;
        open.delete(key);
        next.set(key, rect);
      } else next.set(key, { x: start, y, w: x - start + 1, h: 1 });
    }
    for (const rect of open.values()) done.push(rect);
    open = next;
  }
  return done;
}

/** Aceras y calzada, por carácter de la rejilla: donde se tocan hay bordillo. */
const WALKWAY = new Set([',', '~', 'c', 'P', 'T', 'V']);
const ROADWAY = new Set(['.', ':', '=', 'b', 'u', 'l']);
const SHADOW = 0x140f1c;
/** Matices de copa: multiplican, así que blanco es el dibujo tal cual y los demás lo desvían un poco. */
const CANOPY_TINTS = [0xffffff, 0xf2faea, 0xfff4e4, 0xeef2ec, 0xf8fff2] as const;
/** Pavimentos de plaza con cenefa donde tocan otro suelo (ART_BIBLE §8); la franja podotáctil no la corta. */
const BORDERED = new Set(['P', '~']);
const BORDER_OK = new Set(['P', '~', 'T']);

/**
 * Lo que da volumen al suelo, horneado con él: bordillo de granito donde la
 * acera toca la calzada (los pasos de cebra quedan rebajados) y la sombra de
 * contacto al pie de cada edificio y de cada prop. La sombra que echa el sol
 * (larga al amanecer, corta a mediodía, hacia el otro lado al atardecer) no se
 * hornea: la pinta world/Lighting en el mapa de luz según la hora. Una vez por
 * visita; en cada frame no cuesta nada.
 */
function bakeKerbsAndShadows(scene: Phaser.Scene, rt: Phaser.GameObjects.RenderTexture, def: LocationDef): void {
  const g = scene.make.graphics({}, false);
  // GFX-08: bajo los tubos del metro la sombra tira a verde; en el resto, la de siempre.
  const shadow = def.metro ? METRO_GRADE.shadow : SHADOW;
  const kerb = Phaser.Display.Color.HexStringToColor(PALETTE.kerb).color;
  const at = (x: number, y: number): string => def.ground[y]?.[x] ?? '';
  def.ground.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!WALKWAY.has(row[x])) continue;
      const px = x * TILE;
      const py = y * TILE;
      if (ROADWAY.has(at(x, y + 1))) {
        g.fillStyle(kerb, 1).fillRect(px, py + TILE - 2, TILE, 2);
        g.fillStyle(shadow, 0.35).fillRect(px, py + TILE, TILE, 1);
      }
      if (ROADWAY.has(at(x, y - 1))) {
        g.fillStyle(kerb, 1).fillRect(px, py, TILE, 2);
        g.fillStyle(shadow, 0.18).fillRect(px, py + 2, TILE, 1);
      }
      if (ROADWAY.has(at(x - 1, y))) g.fillStyle(kerb, 1).fillRect(px, py, 2, TILE);
      if (ROADWAY.has(at(x + 1, y))) {
        g.fillStyle(kerb, 1).fillRect(px + TILE - 2, py, 2, TILE);
        g.fillStyle(shadow, 0.3).fillRect(px + TILE, py, 1, TILE);
      }
    }
  });

  // Cenefa de granito oscuro donde el adoquín de plaza toca otro material.
  const border = Phaser.Display.Color.HexStringToColor(PALETTE.plaza).darken(22).color;
  def.ground.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!BORDERED.has(row[x])) continue;
      const px = x * TILE;
      const py = y * TILE;
      const edge = (dx: number, dy: number): boolean => !BORDER_OK.has(at(x + dx, y + dy));
      g.fillStyle(border, 1);
      if (edge(0, -1)) g.fillRect(px, py, TILE, 2);
      if (edge(0, 1)) g.fillRect(px, py + TILE - 2, TILE, 2);
      if (edge(-1, 0)) g.fillRect(px, py, 2, TILE);
      if (edge(1, 0)) g.fillRect(px + TILE - 2, py, 2, TILE);
    }
  });

  // Muros interiores: la última fila de muro enseña su cara hacia la sala, alicatada en hiladas
  // finas (en el metro se lee como el azulejo blanco de siempre), con zócalo y sombra al pie.
  const face = Phaser.Display.Color.HexStringToColor(PALETTE.wallFace).color;
  def.ground.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const below = at(x, y + 1);
      if (!isWall(row[x]) || isWall(below) || !TILES[below]) continue;
      const top = y * TILE + 3;
      // MET-01: un muro que pinta world/Surfaces (el del andén) trae su cara; aquí sólo la sombra.
      if (!painted(row[x])) {
        g.fillStyle(face, 1).fillRect(x * TILE, top, TILE, 13);
        g.fillStyle(shadow, 0.06);
        for (let k = top + 4; k < top + 12; k += 4) g.fillRect(x * TILE, k, TILE, 1);
      }
      g.fillStyle(shadow, 0.25).fillRect(x * TILE, (y + 1) * TILE - 2, TILE, 2);
      if (!TILES[below].solid) g.fillStyle(shadow, 0.3).fillRect(x * TILE, (y + 1) * TILE, TILE, 2);
    }
  });

  // Oclusión de la sala: el suelo se oscurece un poco al pie de cada muro, en degradado de cuatro
  // píxeles (a los lados, bajo la cara del fondo, que ya lleva dos, y antes del muro de delante), y
  // bajo lo sólido que está en el suelo (una barra, un mostrador). La sala deja de parecer un plano.
  if (def.kind === 'interior') {
    const floor = (x: number, y: number): boolean => !!TILES[at(x, y)] && !TILES[at(x, y)].solid;
    const wall = (x: number, y: number): boolean => isWall(at(x, y));
    const solid = (x: number, y: number): boolean => !!TILES[at(x, y)]?.solid;
    const FALL = [0.16, 0.1, 0.06, 0.03];
    def.ground.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!floor(x, y)) continue;
        const px = x * TILE;
        const py = y * TILE;
        if (wall(x - 1, y)) FALL.forEach((a, i) => g.fillStyle(shadow, a).fillRect(px + i, py, 1, TILE));
        if (wall(x + 1, y)) FALL.forEach((a, i) => g.fillStyle(shadow, a).fillRect(px + TILE - 1 - i, py, 1, TILE));
        if (wall(x, y - 1)) [0.12, 0.08, 0.05, 0.025].forEach((a, i) => g.fillStyle(shadow, a).fillRect(px, py + 2 + i, TILE, 1));
        else if (solid(x, y - 1)) [0.28, 0.14, 0.07, 0.03].forEach((a, i) => g.fillStyle(shadow, a).fillRect(px, py + i, TILE, 1));
        if (wall(x, y + 1)) [0.03, 0.06, 0.09].forEach((a, i) => g.fillStyle(shadow, a).fillRect(px, py + TILE - 3 + i, TILE, 1));
      }
    });
  }

  // Contacto: la línea oscura donde la fachada toca la acera y, debajo, la penumbra del alero que se
  // desvanece en cuatro filas (oclusión ambiental: no depende del sol, que va aparte en Lighting).
  for (const b of def.buildings ?? []) {
    const y = (b.ty + b.h) * TILE;
    // HD-02: el pie del muro asienta el edificio (antes 0,30 → 0,04 y no se leía a zoom de juego).
    g.fillStyle(shadow, 0.42).fillRect(b.tx * TILE, y, b.w * TILE, 1);
    [0.26, 0.17, 0.1, 0.05].forEach((a, i) => g.fillStyle(shadow, a).fillRect(b.tx * TILE + 1, y + 1 + i, b.w * TILE, 1));
  }

  for (const p of def.props) {
    const prop = PROPS[p.kind];
    // Lo que cuelga del techo o de la pared no toca el suelo; lo plano ya es suelo.
    if (prop.overhead || prop.flat || isWall(at(p.tx, p.ty))) continue;
    const width = (prop.tilesWide ?? 1) * TILE;
    // Lo alto echa además la sombra del sol, que cambia con la hora: la pinta Lighting.
    // Aquí sólo el contacto con el suelo, que no depende del sol.
    // Bajo una copa siempre hay penumbra, haga sol o no: el árbol no parece pegado encima del suelo.
    if (prop.castBlob) g.fillStyle(shadow, 0.16).fillEllipse(p.tx * TILE + width / 2, (p.ty + 1) * TILE - 5, prop.castBlob[0] * 0.75, prop.castBlob[1] * 0.8);
    // Sin medida propia, la del dibujo: lo que apoya de verdad, no el tile entero.
    const foot = footOf(scene, placedKey(scene, def, p));
    const [w, h] = prop.shadow ?? [Math.max(4, foot.right - foot.left), 4];
    const cx = p.tx * TILE + (prop.shadow ? width / 2 + 2 : (foot.left + foot.right) / 2);
    const cy = (p.ty + 1) * TILE - 2;
    // Penumbra abierta y núcleo de oclusión pegado a la base: el borde se funde en vez de cortar.
    // HD-02: más honda y corrida un píxel al sureste, del lado contrario a la luz del noroeste.
    g.fillStyle(shadow, 0.14).fillEllipse(cx + 2, cy + 1, w + 5, h + 3);
    g.fillStyle(shadow, 0.24).fillEllipse(cx + 1, cy, w, h);
    g.fillStyle(shadow, 0.26).fillEllipse(cx, cy - 1, Math.max(2, w - 6), Math.max(1, h - 2));
    // VIS-01: fuera, con el acabado, el contacto justo en la base (la penumbra de arriba queda casi toda tapada
    // por el pie del dibujo): una franja de 3 px corrida un píxel al sureste que asoma bajo la pieza.
    if (finished(def) && !prop.castBlob) g.fillStyle(shadow, 0.3).fillEllipse(p.tx * TILE + width / 2 + 1, (p.ty + 1) * TILE, Math.max(4, w - 2), 3);
    // Muebles y mostradores: el canto recto donde la caja toca el suelo, y su costado del este.
    else if (!prop.castBlob && !prop.shadow) g.fillStyle(shadow, 0.26).fillRect(p.tx * TILE + foot.left, (p.ty + 1) * TILE, foot.right - foot.left, 1).fillStyle(shadow, 0.16).fillRect(p.tx * TILE + foot.right, (p.ty + 1) * TILE - 5, 1, 5);
  }

  // Encuentros entre superficies: costados, espaldas, rincones y puertas. Fijo, cacheado por sitio y horneado aquí.
  for (const r of ambientOcclusion(def, (ch) => !ch || !TILES[ch] || TILES[ch].solid)) g.fillStyle(shadow, r.a).fillRect(r.x, r.y, r.w, r.h);

  rt.draw(g);
  g.destroy();
}

/**
 * El suelo de más allá del borde de un exterior. Un barrio más estrecho que la vista (Ribera mide 640 px y un portátil
 * 1366 × 768 ve 683, world/PixelScale) enseñaría el lienzo vacío: la ciudad sigue, cada tile el del borde más cercano,
 * pintado como el del mapa (world/Surfaces), hasta la vista más grande (WIDEST_VIEW). Cuatro franjas, sólo las que
 * hacen falta; sin colisión: el mundo acaba en el mapa.
 */
export function outskirtsTiles(def: LocationDef): { ox: number; oy: number } {
  if (def.kind !== 'exterior') return { ox: 0, oy: 0 };
  return {
    ox: Math.max(0, Math.ceil((WIDEST_VIEW.width / TILE - def.ground[0].length) / 2)),
    oy: Math.max(0, Math.ceil((WIDEST_VIEW.height / TILE - def.ground.length) / 2)),
  };
}

function bakeOutskirts(scene: Phaser.Scene, def: LocationDef): void {
  const cols = def.ground[0].length;
  const rows = def.ground.length;
  const { ox, oy } = outskirtsTiles(def);
  const at = (tx: number, ty: number): string => def.ground[Math.min(rows - 1, Math.max(0, ty))][Math.min(cols - 1, Math.max(0, tx))];
  const strips: [number, number, number, number][] = [[-ox, -oy, cols + 2 * ox, oy], [-ox, rows, cols + 2 * ox, oy], [-ox, 0, ox, rows], [cols, 0, ox, rows]];
  for (const [x0, y0, w, h] of strips) {
    if (!w || !h) continue;
    const ground = Array.from({ length: h }, (_, ty) => Array.from({ length: w }, (_, tx) => at(x0 + tx, y0 + ty)).join(''));
    const rt = scene.add.renderTexture(x0 * TILE, y0 * TILE, w * TILE, h * TILE).setOrigin(0, 0).setDepth(LAYER.ground);
    paintSurfaces(scene, rt, { ground, props: [], buildings: [], showcase: undefined, finish: finished(def) });
    rt.beginDraw();
    ground.forEach((row, ty) => {
      for (let tx = 0; tx < w; tx++) {
        const tile = TILES[row[tx]];
        if (tile && !painted(row[tx])) rt.batchDraw(variantKey(tile, x0 + tx, y0 + ty), tx * TILE, ty * TILE);
      }
    });
    rt.endDraw();
  }
}

/**
 * Construye una localización a partir de sus datos: hornea suelo y edificios
 * en una sola RenderTexture, coloca los props ordenados por Y y genera los
 * cuerpos de colisión desde solidMask, la misma regla que valida el mundo.
 */
export function buildLocation(scene: Phaser.Scene, def: LocationDef): BuiltLocation {
  const cols = def.ground[0].length;
  const rows = def.ground.length;
  const widthPx = cols * TILE;
  const heightPx = rows * TILE;

  if (def.kind === 'exterior') bakeOutskirts(scene, def);
  const ground = scene.add.renderTexture(0, 0, widthPx, heightPx).setOrigin(0, 0).setDepth(LAYER.ground);
  const solids = scene.physics.add.staticGroup();

  // Losas, baldosa y asfalto se pintan en coordenadas de mundo (world/Surfaces); el resto, por tile.
  paintSurfaces(scene, ground, { ground: def.ground, props: def.props, buildings: def.buildings ?? [], showcase: def.showcase, finish: finished(def), hd04: finished(def) && def.finish === 'hd04' });
  ground.beginDraw();
  for (let ty = 0; ty < rows; ty++) {
    const row = def.ground[ty];
    for (let tx = 0; tx < cols; tx++) {
      const tile = TILES[row[tx]];
      if (tile && !painted(row[tx])) ground.batchDraw(variantKey(tile, tx, ty), tx * TILE, ty * TILE);
    }
  }
  // Lo plano (alcantarillas, rejillas, hojas) es suelo: horneado, sin colisión y debajo de todo.
  for (const placement of def.props) {
    const prop = PROPS[placement.kind];
    if (prop.flat) ground.batchDraw(finishKey(scene, def, propKey(prop, placement.tx, placement.ty, placement.variant), placement.tx, placement.ty), placement.tx * TILE, placement.ty * TILE);
  }
  // Velo de cada zona (data/districts.ts) sobre el suelo, debajo de edificios y props; el borde, fundido en tres tiles.
  ground.endDraw();
  // GFX-08: primero el del barrio entero (data/colorGrading.ts) o el del andén.
  const own = def.metro ? METRO_GRADE.wash : gradingOf(def).wash;
  const washes = [...(own ? [{ wash: own, tx: 0, ty: 0, w: cols, h: rows }] : []), ...zonesOf(def).map((z) => ({ ...z, wash: DISTRICTS[z.profile].wash }))];
  for (const z of washes) {
    const [color, alpha] = z.wash;
    // Tres capas de un tercio: en el centro, el velo entero.
    for (const inset of [0, 1, 2]) {
      ground.fill(hex(color), alpha / 3,(z.tx + inset) * TILE, (z.ty + inset) * TILE, (z.w - inset * 2) * TILE, (z.h - inset * 2) * TILE);
    }
  }
  ground.beginDraw();
  const glows: GlowSpot[] = [];
  const flatBuildings = (def.buildings ?? []).filter((b) => !b.volume);
  const windows = bakeBuildings(ground, flatBuildings, glows);
  // HD-04: la boca de metro de suelo (tiles M, con su puerta D dentro), en los exteriores, con la marquesina, la
  // escalera y el rótulo de las bocas de 3 × 3; de noche, su rótulo y sus apliques encendidos como en las demás.
  if (finished(def)) {
    def.ground.forEach((row, ty) => {
      for (let tx = 0; tx < cols; tx++) {
        if (row[tx] !== 'M' || row[tx - 1] === 'M' || def.ground[ty - 1]?.[tx] === 'M') continue;
        ground.batchDraw('bs-metro-entrance', tx * TILE, ty * TILE);
        glows.push({ key: 'bs-metro-entrance-glow', x: tx * TILE, y: ty * TILE });
      }
    });
  }
  ground.endDraw();
  bakeKerbsAndShadows(scene, ground, def);
  // Lo que hace que la calle parezca usada y las casas habitadas (world/Detail): cortinas, bajantes, desgaste.
  bakeDetail(scene, ground, { ...def, buildings: flatBuildings }, windows);
  // De qué es cada cosa se nota en su relieve; los carteles y las arquetas de después van limpios encima.
  bakeMaterials(scene, ground, def, windows);
  bakeUrbanDetail(scene, ground, def);
  const statics = addAerialCables(scene, def);
  for (const b of def.buildings ?? []) if (b.volume) windows.push(...addBuildingVolume(scene, b, glows));
  addLandmarks(scene, def.landmarks ?? [], glows);
  const casters: Caster[] = [];
  const inBuilding = (tx: number, ty: number): boolean => (def.buildings ?? []).some((b) => tx >= b.tx && tx < b.tx + b.w && ty >= b.ty && ty < b.ty + b.h);

  for (const placement of def.props) {
    const prop = PROPS[placement.kind];
    if (prop.flat) continue;
    const width = (prop.tilesWide ?? 1) * TILE;
    const baseY = placement.ty * TILE + TILE;
    // Lo del techo, por encima de la gente (y por debajo de la luz de world/Lighting).
    const key = placedKey(scene, def, placement);
    // Una sola densidad de píxel en todo el mundo (HD-03): nada a doble densidad a media escala junto al arte de 1×.
    const img = scene.add.image(placement.tx * TILE + width / 2, baseY, key).setOrigin(0.5, 1).setDepth(prop.overhead ? LAYER.overhead : prop.mount ? seat(baseY) : standing(baseY));
    statics.push(img);
    // Fuera, todo lo que está de pie echa sombra al sol, tan larga como alto es su dibujo (o su `cast`, si lo dice).
    if (def.kind === 'exterior' && !prop.overhead && !inBuilding(placement.tx, placement.ty)) {
      const foot = footOf(scene, key);
      const thin = prop.post || prop.castBlob;
      const w = thin ? 4 : foot.right - foot.left;
      const h = Math.min(10, Math.max(2, Math.round(w / 3)));
      casters.push({ x: thin ? placement.tx * TILE + width / 2 - 2 : placement.tx * TILE + foot.left, y: baseY - 1 - h, w, h, height: prop.cast ?? foot.tall * CAST_PER_PX, blob: prop.castBlob, ...(prop.cast ? {} : { minor: true as const }) });
    }
    // Árboles: además de su variante de dibujo, un matiz propio (más verde, más cálido, más apagado) por sitio.
    // Sin espejo: la luz del arte viene siempre del noroeste.
    // Lo alto (árboles, farolas, marquesinas) tapa la luz que tiene detrás (world/LightDepth).
    if (!prop.overhead && prop.tilesHigh >= 2) LightDepth.of(scene).occluder(img);
    if (prop.castBlob) img.setTint(CANOPY_TINTS[(placement.tx * 7 + placement.ty * 13) % CANOPY_TINTS.length]);
    // El respaldo que queda por delante de quien se sienta (una silla vista desde detrás) va encima de él.
    if (prop.front) statics.push(scene.add.image(placement.tx * TILE + width / 2, baseY, prop.front).setOrigin(0.5, 1).setDepth(standing(baseY) + 1));
  }

  // Dentro, el muro de delante (el que queda al sur de la sala) va por delante de la gente: su canto
  // tapa los pies de quien se arrima, como en una habitación vista desde arriba. La puerta, no.
  if (def.kind === 'interior') {
    const lip = scene.add.graphics().setDepth(LAYER.overhead);
    const top = Phaser.Display.Color.HexStringToColor(PALETTE.wallTop).color;
    def.ground.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        if (!isWall(row[x]) || !TILES[def.ground[y - 1]?.[x]] || TILES[def.ground[y - 1][x]].solid) continue;
        lip.fillStyle(top, 1).fillRect(x * TILE, y * TILE - 3, TILE, 4);
        lip.fillStyle(0xffffff, 0.08).fillRect(x * TILE, y * TILE - 3, TILE, 1);
      }
    });
  }

  // Terreno, edificios y muebles: el tile entero. Los postes (farolas, señales, bolardos): sólo su palo. Lo estrecho
  // con caja al pie (papelera, tótem: PropDef.foot), sólo esa caja.
  for (const r of solidRects(solidMask(def, true))) addSolid(scene, solids, r.x * TILE, r.y * TILE, r.w * TILE, r.h * TILE);
  for (const p of def.props) {
    if (PROPS[p.kind].post) addSolid(scene, solids, p.tx * TILE + (TILE - POST_BODY) / 2, p.ty * TILE + TILE - POST_BODY, POST_BODY, POST_BODY);
    const foot = PROPS[p.kind].foot;
    if (foot) addSolid(scene, solids, p.tx * TILE + (TILE - foot[0]) / 2, p.ty * TILE + TILE - foot[1], foot[0], foot[1]);
  }

  return { widthPx, heightPx, solids, windows, glows, statics, casters };
}
