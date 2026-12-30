import type Phaser from 'phaser';
import { PALETTE } from '../config/constants';
import type { LocationDef } from '../types/game';
import { PIECES, urbanPlan, type Cable, type Piece } from '../systems/UrbanDetail';
import { LAYER } from './Layers';
import { make, px, shade, type Ctx } from './paint';

/**
 * GFX-01 · El dibujo de systems/UrbanDetail. Todas las piezas viven en un atlas (`urban-detail`) y se hornean con el
 * suelo al entrar: por fotograma no cuestan nada, ni crean un objeto. Sólo los cables que cruzan por encima de la gente
 * son imágenes, una por sector del mapa. Luz del noroeste y PALETTE, como todo (ART_BIBLE).
 */
const ATLAS = 'urban-detail';
const ATLAS_W = 128;
const INK = PALETTE.ink;

const ink = (ctx: Ctx, a: number, x: number, y: number, w: number, h: number): void => {
  ctx.globalAlpha = a;
  px(ctx, INK, x, y, w, h);
  ctx.globalAlpha = 1;
};
const dots = (ctx: Ctx, color: string, at: readonly (readonly [number, number])[]): void => at.forEach(([x, y]) => px(ctx, color, x, y));

const DRAW: Readonly<Record<Piece, (ctx: Ctx, v: number) => void>> = {
  // Aparato de aire: uno nuevo, uno amarillento con su goteo y uno con la rejilla de lamas.
  ac: (ctx, v) => {
    const c = ['#d9d7d0', '#cfc4a4', '#b9bcc0'][v];
    ink(ctx, 0.28, 1, 8, 9, 1);
    px(ctx, c, 0, 0, 9, 7);
    px(ctx, shade(c, 0.1), 0, 0, 9, 1);
    px(ctx, shade(c, -0.18), 8, 1, 1, 6);
    px(ctx, shade(c, -0.22), 0, 6, 9, 1);
    if (v === 2) for (let y = 2; y < 6; y += 2) px(ctx, '#5b5e65', 1, y, 6, 1);
    else {
      px(ctx, '#4b4e55', 1, 2, 4, 4);
      dots(ctx, '#7a7d85', [[2, 3], [3, 4]]);
    }
    px(ctx, PALETTE.iron, 1, 7, 1, 2);
    px(ctx, PALETTE.iron, 7, 7, 1, 2);
    if (v === 1) ink(ctx, 0.16, 3, 8, 1, 2);
  },
  // Parabólica: el plato al sol, el brazo y su soporte.
  dish: (ctx, v) => {
    const c = v ? '#a9adb2' : '#dcd9d0';
    ink(ctx, 0.2, 3, 8, 5, 1);
    px(ctx, c, 2, 0, 4, 1);
    px(ctx, c, 1, 1, 6, 1);
    px(ctx, c, 0, 2, 7, 3);
    px(ctx, c, 1, 5, 5, 1);
    px(ctx, shade(c, 0.1), 1, 1, 2, 2);
    px(ctx, shade(c, -0.18), 5, 3, 2, 2);
    px(ctx, shade(c, -0.24), 2, 5, 4, 1);
    dots(ctx, PALETTE.iron, [[4, 4], [5, 5], [6, 6], [7, 5], [6, 7], [7, 8]]);
  },
  // Tiesto colgado del muro, cada uno con su planta.
  pot: (ctx, v) => {
    const clay = '#a8553a';
    ink(ctx, 0.24, 2, 8, 6, 1);
    px(ctx, clay, 1, 5, 6, 3);
    px(ctx, shade(clay, 0.14), 1, 5, 6, 1);
    px(ctx, shade(clay, -0.2), 6, 6, 1, 2);
    px(ctx, '#2e4d25', 0, 2, 8, 3);
    px(ctx, '#4f7a38', 1, 1, 5, 3);
    dots(ctx, '#7fa94f', [[2, 1], [4, 2], [1, 3]]);
    if (v === 1) dots(ctx, '#d8574a', [[1, 2], [4, 1], [6, 3]]);
    if (v === 2) { px(ctx, '#4f7a38', 0, 5, 1, 4); px(ctx, '#4f7a38', 5, 5, 1, 3); dots(ctx, '#7fa94f', [[0, 6], [5, 7]]); }
  },
  grille: (ctx, v) => {
    px(ctx, shade(PALETTE.metal, v ? -0.1 : 0.12), 0, 0, 6, 5);
    for (let y = 1; y < 4; y += 2) px(ctx, '#3a3c43', 1, y, 4, 1);
    ink(ctx, 0.2, 0, 4, 6, 1);
  },
  // Contadores: el armario gris con su cerradura, o la puertecita del gas.
  meter: (ctx, v) => {
    const c = v ? '#c9b25a' : '#a9adb0';
    ink(ctx, 0.24, 1, 10, 7, 1);
    px(ctx, shade(c, -0.2), 0, 0, 8, 10);
    px(ctx, c, 0, 0, 7, 9);
    px(ctx, shade(c, 0.12), 0, 0, 7, 1);
    if (v) px(ctx, shade(c, -0.25), 1, 7, 5, 1);
    else { px(ctx, '#3a3c43', 1, 2, 2, 2); px(ctx, '#3a3c43', 4, 2, 2, 2); }
    px(ctx, PALETTE.iron, 5, 5, 1, 2);
  },
  // Buzones del portal: la batería de cuatro, o dos de colores.
  mail: (ctx, v) => {
    ink(ctx, 0.24, 1, 7, 8, 1);
    for (const [i, x] of [0, 4].entries()) for (const y of [0, 4]) {
      const c = v ? (i ? '#3f6f78' : '#8e4a50') : '#9a9ca2';
      px(ctx, shade(c, -0.22), x, y, 4, 3);
      px(ctx, c, x, y, 3, 3);
      px(ctx, INK, x, y + 1, 2, 1);
    }
  },
  // Carteles pegados: concierto, rebajas, se alquila, clases y uno medio arrancado.
  bill: (ctx, v) => {
    const [paper, mark] = ([['#e6dcc0', '#c0493f'], ['#d8b04a', '#3a2f28'], ['#e6e0d4', '#3f63a8'], ['#9fb7a4', '#2f4a3c'], ['#d9cdb4', '#6a6d75']] as const)[v];
    ink(ctx, 0.2, 1, 1, 8, 11);
    px(ctx, paper, 0, 0, 8, 11);
    px(ctx, shade(paper, 0.08), 0, 0, 8, 1);
    px(ctx, mark, 1, 1, 6, v === 1 ? 2 : 4);
    if (v === 0) dots(ctx, paper, [[2, 2], [4, 3], [5, 2]]);
    if (v === 1) { px(ctx, mark, 1, 4, 3, 4); px(ctx, mark, 5, 5, 2, 1); }
    for (const [y, w] of [[7, 6], [9, 4]]) px(ctx, shade(paper, -0.3), 1, y, w, 1);
    if (v === 3) for (const x of [1, 3, 5]) px(ctx, shade(paper, -0.2), x, 10, 1, 1);
    if (v === 4) { ctx.clearRect(5, 0, 4, 3); ctx.clearRect(6, 3, 3, 2); ctx.clearRect(0, 10, 3, 2); }
  },
  box: (ctx) => {
    px(ctx, '#7d8086', 0, 0, 5, 5);
    px(ctx, '#a3a6ab', 0, 0, 5, 1);
    px(ctx, '#55585e', 4, 1, 1, 4);
    ink(ctx, 0.25, 0, 5, 5, 1);
  },
  // Arqueta del agua: fundición cuadrada o redonda, con su marco.
  water: (ctx, v) => {
    const c = '#5c5f63';
    if (v) { px(ctx, '#3f4246', 1, 0, 4, 6); px(ctx, '#3f4246', 0, 1, 6, 4); px(ctx, c, 1, 1, 4, 4); }
    else { px(ctx, '#3f4246', 0, 0, 6, 6); px(ctx, c, 1, 1, 4, 4); }
    dots(ctx, shade(c, 0.14), [[1, 1], [3, 1], [2, 3], [4, 3]]);
  },
  // Registro de telefonía: dos tapas de hormigón o de fundición en un marco.
  telecom: (ctx, v) => {
    const c = v ? '#6a6c6f' : '#a39d90';
    px(ctx, shade(c, -0.24), 0, 0, 15, 9);
    for (const x of [1, 8]) {
      px(ctx, c, x, 1, 6, 7);
      px(ctx, shade(c, 0.09), x, 1, 6, 1);
      px(ctx, shade(c, -0.1), x, 7, 6, 1);
      px(ctx, shade(c, -0.34), x + 2, 4, 2, 1);
      if (v) for (let y = 2; y < 7; y += 2) for (let k = 0; k < 6; k += 2) px(ctx, shade(c, 0.1), x + k, y);
    }
  },
  // Losa repuesta, más clara que las suyas, o un remiendo de mortero.
  slab: (ctx, v) => {
    ctx.globalAlpha = v ? 0.5 : 0.4;
    px(ctx, v ? '#7f7b74' : '#cfc8b8', 0, 0, 14, 10);
    ctx.globalAlpha = 1;
    ink(ctx, 0.2, 0, 9, 14, 1);
    ink(ctx, 0.2, 13, 0, 1, 9);
  },
  crack: (ctx, v) => {
    const lines: readonly (readonly (readonly [number, number])[])[] = [
      [[0, 2], [1, 3], [2, 3], [3, 4], [4, 4], [5, 5], [6, 4], [7, 5], [8, 6], [9, 6], [10, 7], [6, 6], [6, 7]],
      [[3, 0], [3, 1], [4, 2], [4, 3], [5, 4], [5, 5], [6, 6], [7, 7], [7, 8], [6, 3], [7, 3], [8, 2]],
      [[0, 7], [1, 6], [2, 6], [3, 5], [4, 5], [5, 4], [6, 3], [7, 3], [8, 2], [9, 1], [10, 1], [11, 0], [8, 4], [9, 5]],
      [[2, 4], [3, 4], [4, 3], [5, 3], [6, 4], [7, 4], [8, 3], [9, 3], [10, 4], [11, 5], [12, 5]],
    ];
    ctx.globalAlpha = 0.42;
    dots(ctx, INK, lines[v]);
    ctx.globalAlpha = 0.2;
    dots(ctx, '#ffffff', lines[v].map(([x, y]) => [x, y + 1] as const).filter(([, y]) => y < 9));
    ctx.globalAlpha = 1;
  },
  roadcrack: (ctx, v) => {
    // Sellado con betún: la línea negra y gorda que deja el riego, o la piel de cocodrilo.
    ctx.globalAlpha = 0.34;
    if (v < 2) for (let x = 0; x < 15; x++) px(ctx, '#0e0c12', x, Math.round(3 + 2 * Math.sin(x * (v ? 0.5 : 0.9) + v * 2)), 1, 2);
    else dots(ctx, '#0e0c12', [[2, 1], [3, 2], [4, 2], [5, 1], [6, 2], [7, 3], [3, 3], [3, 4], [4, 5], [5, 5], [6, 4], [7, 5], [8, 6], [9, 4], [10, 3], [8, 2], [9, 1]]);
    ctx.globalAlpha = 1;
  },
  trench: (ctx) => {
    ctx.globalAlpha = 0.3;
    px(ctx, '#0e0c12', 0, 0, 6, 16);
    ctx.globalAlpha = 0.28;
    px(ctx, '#0e0c12', 0, 0, 1, 16);
    px(ctx, '#0e0c12', 5, 0, 1, 16);
    ctx.globalAlpha = 1;
  },
  weed: (ctx, v) => {
    dots(ctx, '#3d6430', [[1, 5], [2, 4], [2, 5], [3, 5], [4, 4], [0, 4]]);
    dots(ctx, '#7fa94f', v ? [[1, 3], [3, 3], [4, 3]] : [[2, 3], [0, 3], [5, 4]]);
    if (v === 2) dots(ctx, '#d9b43a', [[2, 2], [4, 2]]);
  },
  tuft: (ctx, v) => {
    const [a, b] = v === 2 ? ['#7a8a3a', '#a9b25a'] : ['#3d6b2f', '#7fae52'];
    for (const [x, h] of [[0, 3], [1, 5], [3, 4], [4, 6], [6, 4], [7, 2]]) px(ctx, a, x, 6 - h, 1, h);
    dots(ctx, b, [[1, 1], [4, 0], [6, 2], [3, 2]]);
  },
  daisies: (ctx, v) => {
    const c = ['#f0ece4', '#e8c84a', '#d9a0c0'][v];
    for (const [x, y] of [[1, 1], [5, 0], [8, 3], [3, 4], [9, 6]]) { px(ctx, '#3d6b2f', x, y + 1, 1, 1); px(ctx, c, x, y, 2, 1); }
    if (v === 0) dots(ctx, '#e8c84a', [[2, 1], [6, 0]]);
  },
};

const frameOf = (piece: Piece, v: number): string => `${piece}-${v}`;

/** El atlas, una vez: filas de piezas de izquierda a derecha, con un píxel de aire. */
function atlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const cells: { piece: Piece; v: number; x: number; y: number; w: number; h: number }[] = [];
  let [x, y, row] = [0, 0, 0];
  for (const piece of Object.keys(PIECES) as Piece[]) {
    const { w, h, n } = PIECES[piece];
    for (let v = 0; v < n; v++) {
      if (x + w > ATLAS_W) { x = 0; y += row + 1; row = 0; }
      cells.push({ piece, v, x, y, w, h });
      x += w + 1;
      row = Math.max(row, h);
    }
  }
  make(scene, ATLAS, ATLAS_W, y + row, (ctx) => {
    for (const c of cells) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.x, c.y, c.w, c.h);
      ctx.clip();
      ctx.translate(c.x, c.y);
      DRAW[c.piece](ctx, c.v);
      ctx.restore();
    }
  });
  const texture = scene.textures.get(ATLAS);
  for (const c of cells) texture.add(frameOf(c.piece, c.v), 0, c.x, c.y, c.w, c.h);
}

/** Los píxeles de un cable: una catenaria de uno de grueso, sin huecos. */
function trace(c: Cable, dot: (x: number, y: number) => void): void {
  const n = Math.max(1, Math.ceil(Math.max(Math.abs(c.x1 - c.x0), Math.abs(c.y1 - c.y0)) + c.sag));
  let was = '';
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const x = Math.round(c.x0 + (c.x1 - c.x0) * t);
    const y = Math.round(c.y0 + (c.y1 - c.y0) * t + 4 * c.sag * t * (1 - t));
    if (`${x},${y}` === was) continue;
    was = `${x},${y}`;
    dot(x, y);
  }
}

/** Hornea en el suelo lo que va pegado a él y a las fachadas. Una vez por visita. */
export function bakeUrbanDetail(scene: Phaser.Scene, rt: Phaser.GameObjects.RenderTexture, def: LocationDef): void {
  const plan = urbanPlan(def);
  if (!plan.ground.length && !plan.walls.length) return;
  atlas(scene);
  const g = scene.make.graphics({}, false);
  for (const c of plan.clipped) {
    trace(c, (x, y) => g.fillStyle(0x140f1c, 0.22).fillRect(x, y + 1, 1, 1).fillStyle(0x26242c, 0.9).fillRect(x, y, 1, 1));
    g.fillStyle(0x8a8c92, 1).fillRect(c.x0, c.y0 - 1, 1, 2);
  }
  rt.beginDraw();
  for (const d of plan.ground) rt.batchDrawFrame(ATLAS, frameOf(d.piece, d.v), d.x, d.y);
  rt.batchDraw(g);
  for (const d of plan.walls) rt.batchDrawFrame(ATLAS, frameOf(d.piece, d.v), d.x, d.y);
  rt.endDraw();
  g.destroy();
}

/** Lado del sector en el que se juntan los cables en una imagen. */
const SECTOR = 256;

/** Los cables que pasan por encima: una imagen por sector con alguno, recortada a lo que ocupan. */
export function addAerialCables(scene: Phaser.Scene, def: LocationDef): Phaser.GameObjects.Image[] {
  const sectors = new Map<string, Cable[]>();
  for (const c of urbanPlan(def).aerial) {
    const key = `${Math.floor((c.x0 + c.x1) / 2 / SECTOR)}-${Math.floor((c.y0 + c.y1) / 2 / SECTOR)}`;
    sectors.set(key, [...(sectors.get(key) ?? []), c]);
  }
  return [...sectors].map(([id, cables]) => {
    const l = Math.min(...cables.flatMap((c) => [c.x0, c.x1])) - 1;
    const t = Math.min(...cables.flatMap((c) => [c.y0, c.y1])) - 1;
    const r = Math.max(...cables.flatMap((c) => [c.x0, c.x1])) + 2;
    const b = Math.max(...cables.map((c) => Math.max(c.y0, c.y1) + c.sag)) + 2;
    const key = `urban-cables-${def.id}-${id}`;
    make(scene, key, r - l, b - t, (ctx) => {
      ctx.globalAlpha = 0.7;
      for (const c of cables) trace(c, (x, y) => px(ctx, '#1f1d24', x - l, y - t));
      ctx.globalAlpha = 1;
    });
    return scene.add.image(l, t, key).setOrigin(0, 0).setDepth(LAYER.overhead);
  });
}

// ------------------------------------------------------------ variantes de mobiliario

/** Dentro de la silueta de la pieza: una pegatina o un óxido no se salen de ella. */
const onBody = (ctx: Ctx, draw: () => void): void => {
  ctx.globalCompositeOperation = 'source-atop';
  draw();
  ctx.globalCompositeOperation = 'source-over';
};
const PAPER = '#e6e0d4';

/**
 * Cómo está cada una de las piezas que más se repiten: la primera es la de siempre y estas, las otras. Mismo tamaño y
 * mismo pie: ni colisión, ni asiento, ni sombra cambian. Todas las del mismo dibujo comparten textura.
 */
const LOOKS: Readonly<Record<string, readonly ((ctx: Ctx) => void)[]>> = {
  'prop-bin-hd03': [
    (ctx) => onBody(ctx, () => { px(ctx, PAPER, 7, 7, 3, 3); px(ctx, '#c0493f', 8, 8, 1, 1); ink(ctx, 0.18, 4, 12, 8, 2); }),
    // Rebosa: la bolsa asoma por la boca.
    (ctx) => { px(ctx, '#d8d4cc', 5, 3, 5, 2); px(ctx, '#f0ece4', 6, 2, 3, 1); px(ctx, '#c0493f', 9, 4, 2, 1); },
  ],
  'prop-bin-tall-hd03': [
    (ctx) => onBody(ctx, () => { px(ctx, '#d8b04a', 5, 15, 4, 3); px(ctx, INK, 6, 16, 2, 1); px(ctx, '#5ad8ff', 8, 23, 3, 2); }),
    (ctx) => { px(ctx, '#d8d4cc', 5, 9, 3, 3); px(ctx, '#8a5a32', 8, 10, 3, 2); },
  ],
  'prop-cafe-table': [
    // Dos cafés; una maceta con flor; la cuenta en su platillo y un vaso.
    (ctx) => { for (const [x, y] of [[6, 7], [9, 9]]) { px(ctx, PAPER, x, y, 2, 1); px(ctx, '#5a3a24', x, y - 1, 1, 1); } },
    (ctx) => { px(ctx, '#a8553a', 7, 6, 2, 2); px(ctx, '#4f7a38', 7, 4, 2, 2); px(ctx, '#d8574a', 8, 4, 1, 1); },
    (ctx) => { px(ctx, PAPER, 5, 8, 3, 2); px(ctx, '#9fd0d8', 9, 7, 1, 2); px(ctx, '#d8b04a', 9, 8, 1, 1); },
  ],
  'prop-bench-hd03': [
    (ctx) => onBody(ctx, () => { ink(ctx, 0.16, 0, 3, 16, 9); px(ctx, '#c9c2b4', 4, 9, 2, 1); }),
    // Un listón cambiado, más claro.
    (ctx) => onBody(ctx, () => { px(ctx, '#c79a5e', 0, 6, 16, 1); px(ctx, '#a87d45', 0, 7, 16, 1); }),
  ],
  'prop-bike-rack-hd03': [
    // Falta una rueda de alguien que no puso candado; y uno con cesta.
    (ctx) => { px(ctx, '#3a3c43', 25, 16, 4, 2); px(ctx, '#7a7d85', 26, 15, 2, 1); },
    (ctx) => { px(ctx, '#a87d45', 14, 7, 4, 3); px(ctx, '#c79a5e', 14, 7, 4, 1); px(ctx, '#7fa94f', 15, 6, 2, 1); },
  ],
  ...Object.fromEntries([0, 1, 3].map((v) => [`prop-container-${v}-hd03`, [
    (ctx: Ctx) => onBody(ctx, () => { px(ctx, '#ff6ab8', 3, 11, 5, 1); px(ctx, '#ff6ab8', 4, 12, 1, 2); px(ctx, '#ff6ab8', 7, 12, 1, 2); }),
    // Sin plegar, al lado de la tapa.
    (ctx: Ctx) => { px(ctx, '#a87d45', 9, 1, 6, 4); px(ctx, '#c79a5e', 9, 1, 6, 1); px(ctx, '#8a6334', 12, 2, 1, 3); },
  ]])),
};

/** La versión que le toca a una pieza en ese tile, o la misma si no tiene más o el sitio no lo pide. */
export function detailKey(scene: Phaser.Scene, def: LocationDef, key: string, tx: number, ty: number): string {
  const looks = def.urbanDetail ? LOOKS[key] : undefined;
  if (!looks) return key;
  // Paso primo con el ancho: dos vecinas seguidas no salen iguales.
  const v = (tx * 5 + ty * 3) % (looks.length + 1);
  if (v === 0) return key;
  const own = `${key}-ud${v}`;
  if (!scene.textures.exists(own)) {
    const base = scene.textures.get(key).getSourceImage() as HTMLCanvasElement;
    make(scene, own, base.width, base.height, (ctx) => {
      ctx.drawImage(base, 0, 0);
      looks[v - 1](ctx);
    });
  }
  return own;
}

