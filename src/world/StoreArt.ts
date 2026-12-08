import type Phaser from 'phaser';
import { PALETTE, TILE } from '../config/constants';
import { make, px, shade, sprinkle, type Ctx } from './paint';
import { drawParkedBike } from './CyclistArt';

/**
 * Mobiliario de la gran superficie de deporte (data/decathlon.ts, Alpha-08): suelo de nave, pista de pádel de prueba,
 * tiendas de campaña montadas, bicis en su soporte (como la pared de Segunda Vida de design/Decathlon/), muro de
 * mochilas, kayaks, jaula de balones, cañas, bolsas de golf, columnas de la nave y los carteles colgados de cada
 * sección. Mismo idioma que PropArt: frente de tres cuartos, base oscura abajo, luz arriba a la izquierda.
 */

/** Azul de la marca en la señalética (el del chaleco, data/npcs.ts). */
const SIGN_BLUE = '#3643ba';

/**
 * Familias de sección, con el color de la leyenda del plano (design/Decathlon/217426dc…png). El orden es el índice
 * de variante de `dept-sign` (data/decathlon.ts `FAMILY`). Cada una con su pictograma de 7 × 5.
 */
export const SIGN_FAMILIES: readonly { color: string; icon: readonly string[] }[] = [
  // 0 · montaña: dos picos.
  { color: '#3fae49', icon: ['...X...', '..XXX.X', '.XXXXXX', 'XXXXXXX', 'XXXXXXX'] },
  // 1 · fitness: mancuerna.
  { color: '#e05aa8', icon: ['X.....X', 'XX...XX', 'XXXXXXX', 'XX...XX', 'X.....X'] },
  // 2 · ciclismo: dos ruedas.
  { color: '#5a6ad8', icon: ['...X...', '.XX.XX.', 'X.XX..X', 'X..X..X', '.X...X.'] },
  // 3 · agua: ola.
  { color: '#2fb8c8', icon: ['.......', '.XX..XX', 'X..XX..', '.......', 'XXXXXXX'] },
  // 4 · raqueta: pala y pelota.
  { color: '#e08a2a', icon: ['.XXX...', 'XXXXX..', '.XXX..X', '..X....', '..X....'] },
  // 5 · running: zapatilla.
  { color: '#d8383a', icon: ['XX.....', 'XXX....', 'XXXXX..', 'XXXXXXX', '.......'] },
  // 6 · camping: tienda.
  { color: '#2f8a3a', icon: ['...X...', '..X.X..', '.X.X.X.', 'X..X..X', 'XXXXXXX'] },
  // 7 · salud: cruz.
  { color: '#8a3fc8', icon: ['..XXX..', 'XXXXXXX', 'XXXXXXX', '..XXX..', '.......'] },
  // 8 · material de fitness: pesa rusa.
  { color: '#c09a2a', icon: ['.XXXXX.', '.X...X.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.'] },
  // 9 · deportes colectivos: balón.
  { color: '#e0d83a', icon: ['.XXXXX.', 'XX.X.XX', 'X.XXX.X', 'XX.X.XX', '.XXXXX.'] },
  // 10 · naturaleza (caza y pesca): pez.
  { color: '#9a6a3f', icon: ['.......', 'X.XXXX.', 'XXXXX.X', 'X.XXXX.', '.......'] },
  // 11 · golf: bandera en el hoyo.
  { color: '#b8b8b8', icon: ['XXXX...', 'X.XX...', 'X......', 'X......', 'XXXXX..'] },
];

/** Hormigón pulido de nave: gris frío, alguna mota y, en una de cada dos, la junta de dilatación. */
function drawHallFloor(ctx: Ctx, v: number): void {
  const base = '#c4c8cc';
  px(ctx, base, 0, 0, TILE, TILE);
  sprinkle(ctx, shade(base, 0.04), TILE, TILE, 31 + v, 6);
  sprinkle(ctx, shade(base, -0.05), TILE, TILE, 47 + v, 4);
  if (v === 1) px(ctx, shade(base, -0.1), 0, 0, TILE, 1);
}

/**
 * Cola de caja (DEC-02): el hormigón pulido de la nave sin junta y algo más gastado por el paso. La delimitan los postes
 * negros con cinta (prop `stanchion`, data/decathlon.ts), como en cajas.jpeg; ya no lleva cinta amarilla pintada.
 */
function drawQueueFloor(ctx: Ctx, v: number): void {
  const base = '#c4c8cc';
  px(ctx, base, 0, 0, TILE, TILE);
  sprinkle(ctx, shade(base, 0.04), TILE, TILE, 61 + v * 13, 6);
  sprinkle(ctx, shade(base, -0.05), TILE, TILE, 83 + v * 11, 7);
}

/** Pista de pádel de prueba, 6 × 12 tiles, pintada en el suelo: césped azul, líneas blancas y el vidrio del fondo. */
function drawPadelCourt(ctx: Ctx): void {
  const w = TILE * 6;
  const h = TILE * 12;
  const turf = '#2f62a0';
  px(ctx, shade(turf, -0.25), 0, 0, w, h);
  px(ctx, turf, 3, 3, w - 6, h - 6);
  sprinkle(ctx, shade(turf, 0.06), w, h, 5, 120);
  const line = shade(PALETTE.white, -0.05);
  // Fondo y laterales, la línea de saque a cada lado de la red y la central entre ellas.
  px(ctx, line, 3, 3, w - 6, 1);
  px(ctx, line, 3, h - 4, w - 6, 1);
  px(ctx, line, 3, 3, 1, h - 6);
  px(ctx, line, w - 4, 3, 1, h - 6);
  const service = [Math.round(h * 0.2), Math.round(h * 0.8)];
  for (const y of service) px(ctx, line, 3, y, w - 6, 1);
  px(ctx, line, w / 2, service[0], 1, service[1] - service[0]);
  // El cristal del fondo y la malla de los laterales: un borde frío con sus postes.
  for (const y of [0, h - 3]) {
    px(ctx, shade(PALETTE.glassLit, 0.1), 0, y, w, 3);
    for (let x = 0; x < w; x += 16) px(ctx, PALETTE.metal, x, y, 2, 3);
  }
  for (const x of [0, w - 3]) for (let y = 0; y < h; y += 16) px(ctx, PALETTE.metal, x, y, 3, 2);
}

/** La red de la pista, de poste a poste: banda oscura de malla con la cinta blanca arriba. */
function drawPadelNet(ctx: Ctx): void {
  const w = TILE * 6;
  px(ctx, 'rgba(0,0,0,0.25)', 2, 13, w - 4, 2);
  for (let x = 4; x < w - 4; x++) for (let y = 7; y < 13; y++) if ((x + y) % 2 === 0) px(ctx, '#23262e', x, y);
  px(ctx, PALETTE.white, 3, 6, w - 6, 1);
  for (const x of [1, w - 4]) {
    px(ctx, PALETTE.metal, x, 3, 3, 11);
    px(ctx, PALETTE.metalLit, x, 3, 1, 11);
  }
}

/** Tienda de campaña montada en la exposición, 3 × 2: cúpula, lado en sombra, puerta con cremallera y vientos. */
function drawCampingTent(ctx: Ctx, v: number): void {
  // La tercera, blanca con el doble techo gris oscuro: la de la foto de camping (design/Decathlon/97bd2945…png).
  const body = ['#4f8a3a', '#d8803a', '#e4e8ea'][v];
  const fly = ['#2f5a2a', '#a8582a', '#3f464f'][v];
  const w = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 3, 28, w - 6, 3);
  // Cúpula en filas: cada fila un poco más ancha hasta la base; la mitad derecha, en sombra.
  for (let y = 6; y < 29; y++) {
    const half = Math.min(21, 6 + Math.round((y - 6) * 0.9));
    const x0 = 24 - half;
    px(ctx, body, x0, y, half * 2, 1);
    px(ctx, shade(body, -0.18), 24, y, half, 1);
    px(ctx, PALETTE.outline, x0 - 1, y, 1, 1);
    px(ctx, PALETTE.outline, x0 + half * 2, y, 1, 1);
  }
  px(ctx, PALETTE.outline, 18, 5, 12, 1);
  px(ctx, shade(body, 0.16), 19, 6, 6, 1);
  // Varillas cruzadas del doble techo.
  for (let y = 7; y < 28; y++) {
    px(ctx, fly, 24 - Math.round((y - 7) * 0.45), y, 1, 1);
    px(ctx, fly, 24 + Math.round((y - 7) * 0.45), y, 1, 1);
  }
  // Puerta en arco, oscura, con la cremallera clara.
  for (let y = 16; y < 28; y++) {
    const half = Math.min(7, 2 + (y - 16));
    px(ctx, '#1c1e22', 24 - half, y, half * 2, 1);
  }
  px(ctx, shade(PALETTE.white, -0.2), 24, 16, 1, 12);
  // Piquetas y el cartel de precio al pie.
  px(ctx, shade(PALETTE.white, -0.3), 1, 27, 2, 1);
  px(ctx, shade(PALETTE.white, -0.3), w - 3, 27, 2, 1);
  px(ctx, '#ffd84a', 34, 25, 7, 4);
  px(ctx, PALETTE.ink, 35, 27, 5, 1);
}

/** Soporte de bicis, 3 × 2: tres bicis de perfil sobre su riel, una de cada color (como la foto de Segunda Vida). */
function drawBikeStand(ctx: Ctx, v: number): void {
  const sets = [['#c0393a', '#2f6fa8', '#4fae49'], ['#e6e0d4', '#1c1e22', '#d8803a'], ['#5a6ad8', '#c8d84a', '#8a3fc8']][v];
  const w = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, w - 2, 3);
  px(ctx, PALETTE.metal, 1, 28, w - 2, 2);
  px(ctx, PALETTE.metalLit, 1, 28, w - 2, 1);
  sets.forEach((color, i) => drawParkedBike(ctx, 1 + i * 15, 28 - (i % 2) * 2, color, 5, 12));
  // Etiqueta de precio colgada del primer manillar.
  px(ctx, PALETTE.white, 14, 12, 4, 3);
}

/** Muro de mochilas, 2 × 2: panel perforado y dos filas de mochilas colgadas, por litros. */
function drawBackpackWall(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, shade(PALETTE.wallLit, -0.1), 0, 0, w, 30);
  for (let y = 2; y < 29; y += 3) for (let x = 2; x < w - 1; x += 3) px(ctx, shade(PALETTE.wallLit, -0.22), x, y);
  const bags = ['#2f5a2a', '#3643ba', '#c0393a', '#d8803a', '#4a4f57', '#2fb8c8'];
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 3; i++) {
      const c = bags[(i + r * 3) % bags.length];
      const x = 2 + i * 10;
      const y = 3 + r * 13;
      px(ctx, PALETTE.outline, x, y, 8, 11);
      px(ctx, c, x + 1, y + 1, 6, 9);
      px(ctx, shade(c, 0.15), x + 1, y + 1, 6, 1);
      px(ctx, shade(c, -0.2), x + 2, y + 6, 4, 3);
      px(ctx, PALETTE.ink, x + 3, y, 2, 1);
    }
  }
  px(ctx, PALETTE.metal, 0, 30, w, 2);
}

/** Kayak sobre sus caballetes, 3 × 1: casco alargado, bañera oscura y la línea de luz del lomo. */
function drawKayak(ctx: Ctx, v: number): void {
  const hull = ['#e0c83a', '#d8383a'][v];
  const w = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 4, 13, w - 8, 3);
  for (const x of [10, 36]) px(ctx, PALETTE.woodDark, x, 9, 3, 6);
  for (let x = 2; x < w - 2; x++) {
    const t = Math.abs(x - w / 2) / (w / 2 - 2);
    const half = Math.max(1, Math.round(4 * (1 - t * t)));
    px(ctx, PALETTE.outline, x, 8 - half - 1, 1, half * 2 + 2);
    px(ctx, hull, x, 8 - half, 1, half * 2);
    px(ctx, shade(hull, -0.2), x, 8, 1, half);
  }
  px(ctx, shade(hull, 0.25), 8, 5, w - 16, 1);
  px(ctx, '#1c1e22', 20, 6, 8, 4);
  px(ctx, PALETTE.metal, 19, 5, 10, 1);
}

/** Cartel colgado del techo, 3 × 2: dos cables, banda azul de la marca, la franja y el pictograma de la sección. */
function drawDeptSign(ctx: Ctx, v: number): void {
  const fam = SIGN_FAMILIES[v];
  const w = TILE * 3;
  px(ctx, PALETTE.metal, 8, 0, 1, 6);
  px(ctx, PALETTE.metal, w - 9, 0, 1, 6);
  px(ctx, PALETTE.outline, 2, 6, w - 4, 14);
  px(ctx, SIGN_BLUE, 3, 7, w - 6, 9);
  px(ctx, shade(SIGN_BLUE, 0.2), 3, 7, w - 6, 1);
  px(ctx, fam.color, 3, 16, w - 6, 3);
  px(ctx, shade(fam.color, -0.25), 3, 18, w - 6, 1);
  fam.icon.forEach((row, y) => [...row].forEach((c, x) => c === 'X' && px(ctx, PALETTE.white, 20 + x, 9 + y)));
}

/** Jaula de balones, 1 × 2: rejilla metálica con balones de fútbol, baloncesto y voleibol asomando. */
function drawBallCage(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, 14, 3);
  const balls = ['#f2f2f2', '#d8803a', '#e0d83a', '#2f6fa8', '#f2f2f2', '#c0393a'];
  balls.forEach((c, i) => {
    const x = 2 + (i % 3) * 4;
    const y = 10 + Math.floor(i / 3) * 8 + (i % 2) * 2;
    px(ctx, c, x, y, 4, 4);
    px(ctx, shade(c, -0.25), x + 2, y + 2, 2, 2);
    if (c === '#f2f2f2') px(ctx, PALETTE.ink, x + 1, y + 1, 2, 1);
  });
  for (let x = 1; x < 15; x += 3) px(ctx, PALETTE.metal, x, 7, 1, 23);
  for (let y = 7; y < 30; y += 5) px(ctx, PALETTE.metal, 1, y, 14, 1);
  px(ctx, PALETTE.metalLit, 1, 7, 14, 1);
}

/** Expositor de cañas, 2 × 2: base de madera y las cañas de pie, cada una con su carrete. */
function drawFishingRods(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, w - 2, 3);
  px(ctx, PALETTE.woodDark, 1, 24, w - 2, 6);
  px(ctx, PALETTE.wood, 1, 24, w - 2, 1);
  const rods = ['#1c1e22', '#2f5a2a', '#9a6a3f', '#3643ba', '#1c1e22', '#c0393a', '#4a4f57'];
  rods.forEach((c, i) => {
    const x = 3 + i * 4;
    const top = 1 + (i % 3) * 2;
    px(ctx, c, x, top, 1, 24 - top);
    px(ctx, shade(c, 0.3), x, top, 1, 1);
    px(ctx, PALETTE.metal, x - 1, 18, 2, 2);
  });
}

/** Bolsa de golf, 1 × 2: la bolsa de pie y las cabezas de los palos asomando. */
function drawGolfBag(ctx: Ctx, v: number): void {
  const c = ['#2f5a2a', '#e6e0d4'][v];
  px(ctx, 'rgba(0,0,0,0.25)', 2, 29, 12, 3);
  px(ctx, PALETTE.outline, 4, 9, 8, 21);
  px(ctx, c, 5, 10, 6, 19);
  px(ctx, shade(c, 0.15), 5, 10, 2, 19);
  px(ctx, PALETTE.ink, 5, 20, 6, 2);
  for (const [x, y] of [[5, 4], [7, 2], [9, 5]] as const) {
    px(ctx, PALETTE.metal, x, y + 2, 1, 8 - y);
    px(ctx, PALETTE.metalLit, x, y, 2, 2);
  }
}

/**
 * Producto de góndola por familia: cajas y blísteres de colores apretados, como el pasillo de la foto
 * (design/Decathlon/9cb4e2ad…png). Cada variante, una gama (azules y negros, rojos, verdes, mezcla).
 */
const SHELF_SETS: readonly (readonly string[])[] = [
  ['#2f4fa8', '#1c1e22', '#5a8ad8', '#e6e8ea', '#3a3f48', '#2fb8c8'],
  ['#c0393a', '#e6e8ea', '#1c1e22', '#d8803a', '#8a2f2f', '#f2c84a'],
  ['#3fae49', '#2f5a2a', '#e6e8ea', '#9a6a3f', '#1c1e22', '#2f8a6a'],
  ['#e05aa8', '#2fb8c8', '#f2c84a', '#5a6ad8', '#e6e8ea', '#d8383a'],
];

/** Tramo de góndola visto desde arriba, 1 × 1 (para las filas norte-sur): espina de metal y producto denso a cada lado. */
function drawShelfRun(ctx: Ctx, v: number): void {
  const set = SHELF_SETS[v];
  px(ctx, PALETTE.outline, 0, 0, TILE, TILE);
  px(ctx, '#8a8f96', 1, 0, 14, TILE);
  px(ctx, '#b4b8bc', 7, 0, 2, TILE);
  // Cajas de fondos distintos a cada lado (suman 16 px): la junta entre tramos no se lee como una escalera repetida.
  const sides: readonly [number, readonly number[], number][] = [[1, [3, 2, 4, 2, 3, 2], v], [10, [2, 4, 3, 2, 2, 3], v * 3 + 2]];
  for (const [x, rows, start] of sides) {
    let y = 0;
    rows.forEach((h, i) => {
      const c = set[(i + start) % set.length];
      px(ctx, c, x, y, 5, h);
      px(ctx, shade(c, 0.18), x, y, 5, 1);
      if (h > 2) px(ctx, shade(c, -0.2), x, y + h - 1, 5, 1);
      y += h;
    });
  }
  px(ctx, 'rgba(0,0,0,0.25)', 6, 0, 1, TILE);
}

/** Góndola de frente, 1 × 2 (para las filas este-oeste): cuatro baldas llenas, el larguero y el zócalo. */
function drawShelfFront(ctx: Ctx, v: number): void {
  const set = SHELF_SETS[v];
  px(ctx, PALETTE.outline, 0, 2, TILE, 29);
  px(ctx, '#b4b8bc', 0, 2, TILE, 2);
  px(ctx, '#5a5f66', 1, 4, 14, 24);
  for (let s = 0; s < 4; s++) {
    const y = 5 + s * 6;
    for (let x = 1; x < 15; x += 3) {
      const c = set[(x + s * 2 + v) % set.length];
      const h = 4 - ((x + s) % 2);
      px(ctx, c, x, y + 4 - h, 3, h);
      px(ctx, shade(c, 0.2), x, y + 4 - h, 3, 1);
    }
    px(ctx, '#d8dadc', 1, y + 4, 14, 1);
  }
  px(ctx, '#3a3f48', 0, 28, TILE, 3);
  px(ctx, 'rgba(0,0,0,0.25)', 0, 31, TILE, 1);
}

/** Cubo de promoción amarillo, 1 × 2: lleno hasta arriba de producto blanco y con su cartel de precio (la foto de raqueta). */
function drawPromoBin(ctx: Ctx): void {
  const yellow = '#f2c84a';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, 15, 3);
  px(ctx, PALETTE.outline, 1, 14, 14, 17);
  px(ctx, yellow, 2, 15, 12, 15);
  px(ctx, shade(yellow, 0.15), 2, 15, 12, 1);
  px(ctx, shade(yellow, -0.2), 10, 16, 4, 14);
  for (let i = 0; i < 6; i++) px(ctx, i % 2 ? '#e6e8ea' : '#c8ccd0', 2 + (i % 3) * 4, 10 + Math.floor(i / 3) * 3, 4, 4);
  // Cartel: la cifra en negro sobre amarillo, en la cara del cubo.
  px(ctx, PALETTE.white, 4, 21, 8, 5);
  px(ctx, PALETTE.ink, 5, 23, 2, 2);
  px(ctx, PALETTE.ink, 8, 23, 3, 2);
}

/** Cifras de 3 × 5 de los paneles de los probadores (se pintan a 2 × 2: 6 × 10 px). */
const DIGITS: Readonly<Record<string, readonly string[]>> = {
  1: ['.X.', 'XX.', '.X.', '.X.', 'XXX'],
  2: ['XX.', '..X', '.X.', 'X..', 'XXX'],
  3: ['XX.', '..X', '.X.', '..X', 'XX.'],
  4: ['X.X', 'X.X', 'XXX', '..X', '..X'],
  5: ['XXX', 'X..', 'XX.', '..X', 'XX.'],
  6: ['.XX', 'X..', 'XXX', 'X.X', 'XXX'],
  7: ['XXX', '..X', '.X.', '.X.', '.X.'],
  8: ['XXX', 'X.X', 'XXX', 'X.X', 'XXX'],
  9: ['XXX', 'X.X', 'XXX', '..X', 'XX.'],
};

/** Pictograma de silla de ruedas, 8 × 8, en blanco sobre el cuadro azul. */
const WHEELCHAIR = ['..XX....', '..XX....', '...X....', '...XXX..', '.X.X..X.', 'X..XXXX.', 'X....X..', '.XXX..X.'];

/**
 * DEC-02 · Cabina de probador de Decathlon, 1 × 2 (design/Decathlon/proba.jpeg y probas.jpeg). Variante 1–9: el número
 * blanco en el panel negro; 10: la accesible, con el pictograma en su cuadro azul. Dentro, la foto deportiva en blanco
 * y negro (ruido distinto por variante), el espejo de marco blanco con su tira LED y el banco de madera clara; la
 * cortina oscura siempre recogida a un lado, el que toque por variante.
 */
function drawDecathlonFitting(ctx: Ctx, v: number): void {
  const black = '#1d2026';
  // Panel de arriba, con el canto de la pared azul marino de detrás.
  px(ctx, '#1d2340', 0, 0, TILE, 2);
  px(ctx, black, 0, 2, TILE, 11);
  px(ctx, shade(black, 0.08), 0, 2, TILE, 1);
  if (v === 10) {
    px(ctx, '#2f7fd8', 3, 3, 10, 10);
    WHEELCHAIR.forEach((row, ry) => [...row].forEach((c, rx) => c === 'X' && px(ctx, PALETTE.white, 4 + rx, 4 + ry)));
  } else {
    DIGITS[v]?.forEach((row, ry) => [...row].forEach((c, rx) => c === 'X' && px(ctx, PALETTE.white, 5 + rx * 2, 3 + ry * 2, 2, 2)));
  }
  // Tabique a la derecha, gris oscuro con su canto de luz (no negro: la cabina tiene que leerse a 16 px).
  px(ctx, '#2c2f36', 14, 13, 2, 17);
  px(ctx, '#4a4e56', 14, 13, 1, 17);
  // El interior, claro, con la cortina siempre abierta: a la izquierda en las impares y a la derecha en las pares
  // (dibujado en espejo) y más o menos recogida según la cabina. Nada cerrado ni casi negro.
  const flip = v % 2 === 0;
  ctx.save();
  if (flip) {
    ctx.translate(14, 0);
    ctx.scale(-1, 1);
  }
  px(ctx, '#efebe3', 0, 13, 14, 14);
  px(ctx, '#e2d8c4', 0, 27, 14, 3);
  // Foto en blanco y negro al fondo: gris claro, ruido determinista por cabina y una figura oscura que corre.
  px(ctx, '#3a3a3a', 3, 14, 7, 9);
  px(ctx, '#a4a4a4', 4, 15, 5, 7);
  ctx.save();
  ctx.translate(4, 15);
  sprinkle(ctx, '#d0d0d0', 5, 7, 101 + v * 17, 8);
  sprinkle(ctx, '#707070', 5, 7, 211 + v * 29, 5);
  px(ctx, '#202020', 1 + (v % 3), 2, 2, 4);
  px(ctx, '#202020', 1 + (v % 3), 1, 1, 1);
  ctx.restore();
  // Espejo: marco blanco, luna fría y la tira LED muy encendida en el canto.
  px(ctx, '#ffffff', 10, 13, 4, 15);
  px(ctx, '#9fb6c8', 11, 15, 2, 11);
  px(ctx, '#c8dae6', 11, 15, 1, 5);
  px(ctx, '#ffffff', 13, 13, 1, 15);
  px(ctx, '#bfe6ff', 12, 14, 1, 1);
  // Banco de madera clara con su canto y sus patas.
  px(ctx, '#7a5a34', 2, 24, 8, 4);
  px(ctx, '#e2c493', 2, 24, 8, 2);
  px(ctx, '#f0d8ac', 2, 24, 8, 1);
  // La barra y la cortina recogida: gris antracita con los pliegues claros.
  px(ctx, '#9aa0a6', 0, 13, 14, 1);
  const cw = 2 + (v % 3);
  px(ctx, '#2e3138', 0, 14, cw, 16);
  for (let x = 1; x < cw; x += 2) px(ctx, '#565b64', x, 14, 1, 16);
  px(ctx, '#565b64', cw - 1, 14, 1, 16);
  ctx.restore();
  // Zócalo y sombra al pie.
  px(ctx, PALETTE.outline, 0, 30, TILE, 1);
  px(ctx, 'rgba(0,0,0,0.25)', 0, 31, TILE, 1);
}

/** Azul de los módulos metálicos del control de probadores (probas.jpeg): más vivo que el de la señalética. */
const DESK_BLUE = '#2c56cf';
const LIGHT_WOOD = '#d9b98a';

/** Un renglón de rótulo diminuto: trazos blancos que se leen como letras a zoom de juego, con huecos entre palabras. */
function textLine(ctx: Ctx, x: number, y: number, w: number, seed: number, color: string = PALETTE.white): void {
  for (let i = 0; i < w; i++) if ((i * 7 + seed * 3) % 5 !== 0) px(ctx, color, x + i, y);
}

/**
 * DEC-02 · Módulo del control de probadores, 1 × 2 (probas.jpeg): metal azul con encimera de madera clara. 0: rótulo
 * «ENTRADA PROBADORES»; 1: puerta; 2: cajonera de dos cajones; 3: papelera de devolución con «SALIDA PROBADORES», sus dos
 * bocas negras y el cartel blanco de «Más productos, más tallas…».
 */
function drawFittingDesk(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.25)', 0, 29, TILE, 3);
  // Encimera (la de la papelera, gris claro con sus dos bocas, como en la foto).
  const top = v === 3 ? '#e6e8ea' : LIGHT_WOOD;
  px(ctx, PALETTE.outline, 0, 9, TILE, 21);
  px(ctx, top, 0, 10, TILE, 5);
  px(ctx, shade(top, 0.12), 0, 10, TILE, 1);
  px(ctx, shade(top, -0.2), 0, 14, TILE, 1);
  if (v === 3) {
    px(ctx, '#1a1c20', 2, 11, 5, 3);
    px(ctx, '#1a1c20', 9, 11, 5, 3);
  }
  // Frente azul, con la junta del módulo a la derecha y el zócalo.
  px(ctx, DESK_BLUE, 0, 15, TILE, 14);
  px(ctx, shade(DESK_BLUE, 0.12), 0, 15, TILE, 1);
  px(ctx, shade(DESK_BLUE, -0.18), 15, 15, 1, 14);
  px(ctx, shade(DESK_BLUE, -0.3), 0, 28, TILE, 1);
  if (v === 0) {
    // ENTRADA: flecha blanca gruesa hacia las cabinas (arriba).
    arrow(ctx, 8, 17, -1);
  } else if (v === 1) {
    px(ctx, shade(DESK_BLUE, -0.12), 1, 16, 14, 1);
    px(ctx, shade(DESK_BLUE, -0.12), 1, 16, 1, 12);
    px(ctx, shade(DESK_BLUE, 0.2), 12, 21, 1, 3);
  } else if (v === 2) {
    px(ctx, shade(DESK_BLUE, -0.15), 1, 21, 14, 1);
    px(ctx, shade(DESK_BLUE, 0.2), 6, 17, 4, 1);
    px(ctx, shade(DESK_BLUE, 0.2), 6, 23, 4, 1);
  } else {
    // SALIDA: flecha blanca gruesa hacia fuera (abajo), a la izquierda; a la derecha, el cartel blanco con el «+» azul.
    arrow(ctx, 4, 26, 1);
    px(ctx, PALETTE.white, 9, 17, 6, 9);
    px(ctx, DESK_BLUE, 11, 18, 2, 5);
    px(ctx, DESK_BLUE, 10, 19, 4, 2);
    textLine(ctx, 10, 24, 4, 5, DESK_BLUE);
  }
}

/**
 * Flecha blanca de 2 px de grueso, 8 de ancho y 9 de alto, con la punta en (cx, tipY): hacia arriba (`dir` −1) o hacia
 * abajo (1). Se lee a 16 px donde unas letras no caben.
 */
function arrow(ctx: Ctx, cx: number, tipY: number, dir: -1 | 1): void {
  for (let i = 0; i < 4; i++) px(ctx, PALETTE.white, cx - 1 - i, tipY - dir * i, 2 + i * 2, 1);
  px(ctx, PALETTE.white, cx - 1, tipY - dir * 4 - (dir > 0 ? 4 : 0), 2, 5);
}

/** Carro negro de perchas, 1 × 2: bastidor con ruedas y las perchas negras colgadas en fila. */
function drawHangerCart(ctx: Ctx): void {
  const frame = '#1c1e22';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, 14, 3);
  px(ctx, frame, 1, 4, 1, 25);
  px(ctx, frame, 14, 4, 1, 25);
  px(ctx, frame, 1, 4, 14, 1);
  px(ctx, frame, 1, 24, 14, 2);
  for (let x = 2; x < 14; x += 2) {
    px(ctx, '#3a3e46', x, 5, 1, 2);
    px(ctx, frame, x - 1, 7, 3, 1);
    px(ctx, shade(frame, 0.1 + ((x * 5) % 3) * 0.03), x, 8, 1, 9);
  }
  px(ctx, '#4a4e56', 2, 29, 2, 2);
  px(ctx, '#4a4e56', 12, 29, 2, 2);
  px(ctx, shade(frame, 0.18), 1, 4, 14, 1);
}

/** Mesa negra baja junto al carro, 1 × 1: tablero con su canto y las patas. */
function drawBlackTable(ctx: Ctx): void {
  const black = '#1c1e22';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 13, 15, 3);
  px(ctx, black, 0, 2, TILE, 7);
  px(ctx, shade(black, 0.12), 0, 2, TILE, 1);
  px(ctx, shade(black, 0.06), 0, 8, TILE, 1);
  px(ctx, black, 1, 9, 2, 5);
  px(ctx, black, 13, 9, 2, 5);
}

/**
 * Poste negro con cinta, 1 × 2: el pie redondo, el mástil y la cinta. 0: tendida hacia la derecha; 1: hacia arriba,
 * hasta el poste de la fila de encima (una cola de norte a sur); 2: sin cinta, el primero de la fila.
 */
function drawStanchion(ctx: Ctx, v: number): void {
  // 1 × 3: el poste ocupa las dos filas de abajo; la de arriba es para que la cinta llegue hasta la cabeza del poste de
  // la fila de encima (a 16 px de la suya), que el dibujo de 1 × 2 no alcanzaba.
  const black = '#1a1c20';
  const belt = '#30343c';
  const beltLit = '#6a707a';
  const oy = TILE;
  if (v === 1) {
    px(ctx, belt, 9, oy - 6, 3, 19);
    px(ctx, beltLit, 9, oy - 6, 1, 19);
  }
  px(ctx, 'rgba(0,0,0,0.25)', 3, oy + 29, 10, 3);
  px(ctx, black, 4, oy + 27, 8, 3);
  px(ctx, shade(black, 0.15), 4, oy + 27, 8, 1);
  px(ctx, black, 7, oy + 11, 2, 17);
  px(ctx, shade(black, 0.25), 7, oy + 11, 1, 17);
  px(ctx, black, 6, oy + 9, 4, 3);
  px(ctx, '#8a9098', 6, oy + 9, 4, 1);
  if (v === 0) {
    px(ctx, belt, 9, oy + 11, 7, 3);
    px(ctx, beltLit, 9, oy + 11, 7, 1);
  }
}

const GIFT_RED = '#d42a2f';

/** Frontal de caja de Decathlon (`counter` 1): encimera negra, frente rojo de «Regalos que nos unen» y la bolsa azul colgada. */
function drawGiftCounter(ctx: Ctx): void {
  // El frontal rojo ocupa el tile entero, con un canto negro arriba y el zócalo; la bolsa azul, grande, colgada a la derecha.
  px(ctx, GIFT_RED, 0, 0, TILE, TILE);
  px(ctx, '#1c1e22', 0, 0, TILE, 2);
  px(ctx, shade(GIFT_RED, 0.14), 0, 2, TILE, 1);
  px(ctx, shade(GIFT_RED, -0.22), 0, 14, TILE, 2);
  px(ctx, shade(GIFT_RED, -0.1), 15, 2, 1, 12);
  // «Regalos que nos unen», abajo a la izquierda: arriba va el puesto negro (`register` 1) en el mismo tile.
  textLine(ctx, 1, 11, 7, 6);
  textLine(ctx, 1, 13, 6, 7);
  px(ctx, '#0e1a50', 10, 3, 1, 3);
  px(ctx, '#0e1a50', 14, 3, 1, 3);
  px(ctx, '#0e1a50', 10, 3, 5, 1);
  px(ctx, SIGN_BLUE, 9, 6, 7, 8);
  px(ctx, shade(SIGN_BLUE, 0.18), 9, 6, 7, 1);
  px(ctx, shade(SIGN_BLUE, -0.18), 15, 6, 1, 8);
  px(ctx, PALETTE.white, 10, 9, 5, 2);
}

/**
 * Puesto negro de cobro (`register`): bloque macizo con la pantalla clara bien visible y el datáfono. 1: con cajero;
 * 2: autopago, con su franja azul de Decathlon encima de la pantalla.
 */
function drawTillStation(ctx: Ctx, self: boolean): void {
  const black = '#1a1c20';
  if (!self) {
    // Encima del frontal rojo: el puesto ocupa la mitad izquierda de arriba y deja ver el rojo, el texto y la bolsa.
    px(ctx, black, 0, 0, 9, 10);
    px(ctx, '#3a3e46', 0, 0, 9, 1);
    px(ctx, '#b8c8d8', 1, 1, 7, 5);
    px(ctx, '#dfe8f0', 1, 1, 7, 1);
    px(ctx, '#8aa0b4', 2, 3, 4, 1);
    px(ctx, '#4a4e56', 1, 7, 4, 2);
    px(ctx, '#4ab87a', 6, 8, 2, 1);
    return;
  }
  px(ctx, 'rgba(0,0,0,0.25)', 1, 14, 15, 2);
  px(ctx, black, 1, 1, 14, 14);
  px(ctx, '#3a3e46', 1, 1, 14, 1);
  if (self) {
    px(ctx, SIGN_BLUE, 1, 1, 14, 3);
    px(ctx, shade(SIGN_BLUE, 0.2), 1, 1, 14, 1);
    px(ctx, PALETTE.white, 6, 2, 4, 1);
  }
  const top = self ? 5 : 3;
  px(ctx, '#b8c8d8', 3, top, 10, 6);
  px(ctx, '#dfe8f0', 3, top, 10, 1);
  px(ctx, '#8aa0b4', 4, top + 3, 6, 1);
  px(ctx, '#4a4e56', 4, 12, 5, 2);
  px(ctx, '#4ab87a', 11, 12, 2, 1);
}

/** Pictograma de percha, 5 × 4, en blanco sobre la banderola. */
const HANGER = ['..X..', '.X.X.', 'X...X', 'XXXXX'];

/** Poste de caja, 1 × 2: mástil negro sobre el mostrador y la banderola azul con el número de la caja y la percha. */
function drawTillBanner(ctx: Ctx, n: number): void {
  const black = '#16181c';
  px(ctx, black, 7, 13, 2, 19);
  px(ctx, shade(black, 0.2), 7, 13, 1, 19);
  px(ctx, PALETTE.outline, 0, 0, TILE, 14);
  px(ctx, SIGN_BLUE, 1, 1, 14, 12);
  px(ctx, shade(SIGN_BLUE, 0.18), 1, 1, 14, 1);
  DIGITS[n]?.forEach((row, ry) => [...row].forEach((c, rx) => c === 'X' && px(ctx, PALETTE.white, 2 + rx * 2, 2 + ry * 2, 2, 2)));
  HANGER.forEach((row, ry) => [...row].forEach((c, rx) => c === 'X' && px(ctx, PALETTE.white, 9 + rx, 5 + ry)));
}

/** Expositor negro de bolsas kraft, 1 × 2: tres baldas de bolsas de papel con el logo azul. */
function drawKraftBags(ctx: Ctx): void {
  const black = '#1c1e22';
  const kraft = '#b8875a';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 29, 15, 3);
  px(ctx, black, 1, 4, 14, 26);
  for (let r = 0; r < 3; r++) {
    const y = 6 + r * 8;
    for (let b = 0; b < 3; b++) {
      const c = shade(kraft, ((b * 5 + r * 3) % 4) * 0.03 - 0.03);
      px(ctx, c, 2 + b * 4, y, 4, 6);
      px(ctx, shade(c, 0.12), 2 + b * 4, y, 4, 1);
      px(ctx, SIGN_BLUE, 3 + b * 4, y + 3, 2, 1);
    }
    px(ctx, shade(black, 0.15), 1, y + 6, 14, 1);
  }
}

/** Tótem de «Tarjeta regalo», 1 × 2: panel blanco con la franja azul, las tarjetas azules y rojas y su pie. */
function drawGiftCardTotem(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 2, 29, 12, 3);
  px(ctx, PALETTE.outline, 2, 1, 12, 29);
  px(ctx, '#f2f2f0', 3, 2, 10, 27);
  px(ctx, SIGN_BLUE, 3, 2, 10, 6);
  textLine(ctx, 4, 4, 8, 8);
  for (let r = 0; r < 3; r++) {
    px(ctx, r % 2 ? GIFT_RED : SIGN_BLUE, 4, 10 + r * 5, 3, 4);
    px(ctx, r % 2 ? SIGN_BLUE : GIFT_RED, 9, 10 + r * 5, 3, 4);
  }
  px(ctx, '#5a5f66', 4, 27, 8, 2);
}

/** Columna de la nave, 1 × 3: hormigón pintado, la franja azul a la altura de los ojos y el zócalo. */
function drawPillar(ctx: Ctx): void {
  const h = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 1, h - 3, 15, 3);
  px(ctx, PALETTE.outline, 2, 0, 12, h - 2);
  px(ctx, '#d8dadc', 3, 0, 10, h - 3);
  px(ctx, '#eef0f2', 3, 0, 3, h - 3);
  px(ctx, shade('#d8dadc', -0.12), 11, 0, 2, h - 3);
  px(ctx, SIGN_BLUE, 3, 18, 10, 5);
  px(ctx, shade(SIGN_BLUE, 0.2), 3, 18, 10, 1);
  px(ctx, '#7a7e84', 3, h - 7, 10, 4);
}

// ------------------------------------------------------------- DEC-FIT-01 · material de fitness (design/Decathlon/fm*.jpeg)

const FIT_BLACK = '#1c1e22';
const FIT_GREY = '#3a3e46';
const PANEL_WHITE = '#e6e8ea';
const KRAFT = '#c8a070';
const PPT_YELLOW = '#f2c84a';

/** Cifra de 3 × 5 a 1 px (las de los probadores, `DIGITS`), en el color que toque. */
function digits(ctx: Ctx, text: string, x: number, y: number, color: string): void {
  let cx = x;
  for (const ch of text) {
    if (ch === ',') px(ctx, color, cx, y + 4, 1, 2);
    else DIGITS[ch]?.forEach((row, ry) => [...row].forEach((c, rx) => c === 'X' && px(ctx, color, cx + rx, y + ry)));
    cx += ch === ',' ? 2 : 4;
  }
}

/**
 * Tarima laminada de roble claro (fm.jpeg): el camino de madera entre las máquinas. Tablas de 4 px a lo largo, con la
 * junta de testa en un sitio distinto por tabla y por variante (tres variantes: sin damero) y la veta en ruido.
 */
function drawLaminate(ctx: Ctx, v: number): void {
  const oak = '#d8c4a0';
  px(ctx, oak, 0, 0, TILE, TILE);
  sprinkle(ctx, shade(oak, 0.05), TILE, TILE, 13 + v * 19, 14);
  sprinkle(ctx, shade(oak, -0.06), TILE, TILE, 37 + v * 23, 10);
  for (let r = 0; r < 4; r++) {
    const y = r * 4;
    px(ctx, shade(oak, -0.1), 0, y + 3, TILE, 1);
    const joint = (r * 7 + v * 5 + 3) % TILE;
    px(ctx, shade(oak, -0.14), joint, y, 1, 3);
    px(ctx, shade(oak, ((r + v) % 3) * 0.02 - 0.02), 0, y, TILE, 1);
  }
}

/** Mampara blanca de exposición, 1 × 2 (fm.jpeg): panel de melamina con canto de aluminio; 1, con la ficha azul A4. */
function drawFitPartition(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.2)', 0, 30, TILE, 2);
  px(ctx, '#9aa0a6', 0, 4, TILE, 27);
  px(ctx, PANEL_WHITE, 0, 5, 15, 24);
  px(ctx, '#f4f5f6', 0, 5, 15, 1);
  px(ctx, shade(PANEL_WHITE, -0.08), 0, 22, 15, 7);
  px(ctx, '#b4b8bc', 15, 4, 1, 27);
  px(ctx, '#7a7e84', 0, 29, TILE, 2);
  if (v === 1) {
    // La ficha del producto: cartulina azul con el renglón blanco y la etiqueta de precio debajo.
    px(ctx, '#2f4fa8', 4, 8, 7, 9);
    textLine(ctx, 5, 10, 5, 3);
    textLine(ctx, 5, 12, 4, 9);
    px(ctx, PALETTE.white, 5, 18, 5, 3);
    px(ctx, PPT_YELLOW, 8, 18, 2, 3);
  }
}

/**
 * Bici de exposición vista de perfil, 1 × 2, negra con su detalle azul (fm.jpeg, fm (3).jpeg): 0 estática vertical, 1
 * elíptica con los brazos largos, 2 reclinada con respaldo de malla, 3 plegable en X. Etiqueta de precio en la consola.
 */
function drawFitBike(ctx: Ctx, v: number): void {
  const blue = '#2f7fd8';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, 14, 2);
  // Pies: la barra del suelo con sus tacos.
  px(ctx, FIT_BLACK, 1, 29, 14, 2);
  px(ctx, FIT_GREY, 1, 29, 14, 1);
  if (v === 0) {
    px(ctx, FIT_BLACK, 2, 18, 7, 10);
    px(ctx, FIT_BLACK, 3, 17, 5, 1);
    px(ctx, FIT_GREY, 3, 18, 2, 8);
    px(ctx, blue, 6, 22, 2, 2);
    px(ctx, FIT_BLACK, 4, 6, 2, 12);
    px(ctx, FIT_BLACK, 9, 13, 2, 15);
    px(ctx, FIT_BLACK, 8, 11, 6, 2);
    px(ctx, FIT_GREY, 8, 11, 6, 1);
    px(ctx, FIT_BLACK, 2, 4, 6, 3);
    px(ctx, '#5aa8e0', 3, 5, 3, 1);
  } else if (v === 1) {
    // Elíptica: volante delante, raíles largos, dos brazos hasta arriba y la consola en medio.
    px(ctx, FIT_BLACK, 1, 20, 6, 8);
    px(ctx, FIT_GREY, 2, 21, 2, 6);
    px(ctx, FIT_BLACK, 6, 26, 9, 2);
    px(ctx, FIT_BLACK, 3, 2, 1, 19);
    px(ctx, FIT_GREY, 3, 2, 1, 6);
    px(ctx, FIT_BLACK, 7, 4, 1, 22);
    px(ctx, FIT_BLACK, 10, 22, 4, 2);
    px(ctx, FIT_BLACK, 4, 9, 4, 3);
    px(ctx, '#5aa8e0', 5, 10, 2, 1);
    px(ctx, blue, 11, 23, 2, 1);
  } else if (v === 2) {
    // Reclinada: respaldo alto de malla negra, asiento bajo y el volante delante, a ras de suelo.
    px(ctx, FIT_BLACK, 1, 21, 5, 7);
    px(ctx, FIT_BLACK, 2, 12, 2, 9);
    px(ctx, FIT_BLACK, 1, 10, 4, 3);
    px(ctx, FIT_BLACK, 5, 25, 9, 2);
    px(ctx, FIT_BLACK, 6, 20, 6, 3);
    for (let y = 8; y < 21; y++) for (let x = 9; x < 15; x++) if ((x + y) % 2 === 0) px(ctx, FIT_BLACK, x, y);
    px(ctx, FIT_GREY, 9, 8, 6, 1);
    px(ctx, FIT_BLACK, 8, 8, 1, 14);
    px(ctx, blue, 2, 23, 2, 1);
  } else {
    // Plegable en X: dos tubos cruzados, el volante plateado y un respaldo pequeño.
    for (let i = 0; i < 18; i++) {
      px(ctx, FIT_BLACK, 2 + Math.round(i * 0.6), 11 + i, 2, 1);
      px(ctx, FIT_BLACK, 13 - Math.round(i * 0.6), 11 + i, 2, 1);
    }
    px(ctx, '#9aa0a6', 4, 20, 6, 6);
    px(ctx, '#c8ccd0', 5, 21, 2, 2);
    px(ctx, FIT_BLACK, 9, 9, 5, 2);
    px(ctx, FIT_BLACK, 11, 4, 3, 6);
    px(ctx, FIT_BLACK, 1, 7, 4, 2);
  }
  px(ctx, PPT_YELLOW, 11, 1, 4, 3);
  px(ctx, FIT_BLACK, 12, 2, 2, 1);
}

/**
 * Cinta de correr de exposición de perfil, 2 × 2 (fm.jpeg, fm (4).jpeg): la banda larga sobre su chasis, el motor
 * delante y la consola. 0, la grande con la consola alta y los botones de colores; 1, la compacta de consola baja.
 */
function drawFitTreadmill(ctx: Ctx, v: number): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 2, 29, w - 3, 3);
  px(ctx, FIT_BLACK, 3, 23, w - 4, 6);
  px(ctx, '#2a2d33', 9, 23, w - 11, 2);
  px(ctx, shade('#2a2d33', 0.15), 9, 23, w - 11, 1);
  px(ctx, FIT_GREY, 3, 26, w - 4, 1);
  px(ctx, '#4a4e56', w - 3, 24, 2, 3);
  px(ctx, '#d8383a', 5, 28, 2, 1);
  // Carenado del motor.
  px(ctx, FIT_BLACK, 2, 19, 9, 8);
  px(ctx, FIT_GREY, 3, 19, 7, 1);
  const top = v === 0 ? 3 : 11;
  px(ctx, FIT_BLACK, 6, top + 6, 2, 21 - top);
  px(ctx, FIT_BLACK, 6, top + 8, 11, 2);
  px(ctx, FIT_GREY, 6, top + 8, 11, 1);
  px(ctx, PALETTE.outline, 0, top, 15, v === 0 ? 8 : 6);
  px(ctx, '#23262e', 1, top + 1, 13, v === 0 ? 6 : 4);
  px(ctx, '#5aa8e0', 3, top + 2, 6, 2);
  px(ctx, shade('#5aa8e0', 0.25), 3, top + 2, 3, 1);
  if (v === 0) {
    px(ctx, '#d8383a', 2, top + 5, 2, 1);
    px(ctx, PPT_YELLOW, 5, top + 5, 2, 1);
    px(ctx, '#4ab87a', 8, top + 5, 2, 1);
  }
  px(ctx, PPT_YELLOW, 11, top + 1, 4, 3);
}

/** Torre perforada de lubricantes, 1 × 2 (fm.jpeg): tres baldas de botes negros con tapón amarillo y el cartel azul. */
function drawFitOilStand(ctx: Ctx): void {
  const grey = '#a8adb2';
  px(ctx, 'rgba(0,0,0,0.25)', 2, 29, 12, 3);
  px(ctx, '#7a7e84', 3, 8, 10, 22);
  px(ctx, grey, 4, 8, 8, 21);
  for (let y = 10; y < 28; y += 3) for (let x = 5; x < 12; x += 2) px(ctx, shade(grey, -0.18), x, y);
  for (const y of [13, 19, 25]) {
    px(ctx, '#c8ccd0', 3, y + 3, 10, 1);
    for (const x of [5, 8]) {
      px(ctx, FIT_BLACK, x, y, 2, 3);
      px(ctx, PPT_YELLOW, x, y - 1, 2, 1);
    }
  }
  px(ctx, '#2f4fa8', 4, 1, 8, 7);
  px(ctx, '#9fb6d8', 5, 2, 3, 3);
  textLine(ctx, 5, 6, 6, 4);
}

/** Atril de metacrilato de «Zona test», 1 × 2 (fm.jpeg): la hoja blanca en su marco transparente y el pie. */
function drawFitTestSign(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.2)', 3, 30, 10, 2);
  px(ctx, '#c8ccd0', 4, 29, 8, 1);
  px(ctx, '#b4c0c8', 7, 16, 1, 13);
  px(ctx, '#c8d4dc', 2, 3, 12, 14);
  px(ctx, PALETTE.white, 3, 4, 10, 12);
  px(ctx, PALETTE.ink, 4, 5, 5, 1);
  textLine(ctx, 4, 8, 8, 2, '#5a5f66');
  textLine(ctx, 4, 10, 7, 6, '#5a5f66');
  textLine(ctx, 4, 12, 8, 1, '#5a5f66');
}

/** Caja de esterillas puzle DF920, 1 × 1 (fm.jpeg): la caja blanca abierta con las losetas negras asomando. */
function drawFitMatBox(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 1, 14, 15, 2);
  for (let i = 0; i < 3; i++) {
    const x = 2 + i * 2;
    px(ctx, '#2a2d33', x, 1 + i, 9, 7);
    for (let t = x; t < x + 9; t += 2) px(ctx, '#2a2d33', t, i, 1, 1);
    px(ctx, '#3e434c', x, 1 + i, 9, 1);
  }
  px(ctx, '#9aa0a6', 1, 6, 14, 9);
  px(ctx, '#f2f2f0', 2, 6, 12, 8);
  px(ctx, PALETTE.ink, 3, 8, 3, 3);
  px(ctx, '#9aa0a6', 4, 9, 1, 1);
  textLine(ctx, 7, 8, 5, 3, PALETTE.ink);
  px(ctx, PPT_YELLOW, 10, 11, 3, 2);
}

/** Cesta de la compra con ruedas, 1 × 1 (fm.jpeg): cuerpo negro calado, el aro azul de la marca y el asa. */
function drawShopBasket(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 2, 14, 13, 2);
  px(ctx, FIT_BLACK, 3, 5, 10, 9);
  for (let y = 7; y < 13; y += 2) for (let x = 4 + (y % 4 === 1 ? 1 : 0); x < 12; x += 2) px(ctx, '#3a3e46', x, y);
  px(ctx, SIGN_BLUE, 2, 4, 12, 2);
  px(ctx, shade(SIGN_BLUE, 0.25), 2, 4, 12, 1);
  px(ctx, FIT_BLACK, 4, 1, 1, 3);
  px(ctx, FIT_BLACK, 11, 1, 1, 3);
  px(ctx, FIT_BLACK, 4, 1, 8, 1);
  px(ctx, '#4a4e56', 4, 14, 2, 1);
  px(ctx, '#4a4e56', 10, 14, 2, 1);
}

/** El cartel «Primer Precio Técnico»: amarillo con tres renglones y, al lado, la cifra en blanco. */
function pptSign(ctx: Ctx, x: number, y: number, price: string): void {
  px(ctx, PPT_YELLOW, x, y, 7, 7);
  textLine(ctx, x + 1, y + 1, 5, 1, PALETTE.ink);
  textLine(ctx, x + 1, y + 3, 4, 2, PALETTE.ink);
  textLine(ctx, x + 1, y + 5, 5, 3, PALETTE.ink);
  const w = price.replace(',', '').length * 4 + 2;
  px(ctx, PALETTE.white, x + 7, y, w + 1, 7);
  digits(ctx, price, x + 8, y + 1, PALETTE.ink);
}

/**
 * Estantería metálica gris perforada con los kits de musculación, 2 × 2 (fm (2).jpeg): arriba, la tapa de cartón
 * inclinada con los discos dibujados y el precio; dentro, cajas kraft de discos, cajas de «KIT BAR» blancas y negras y la
 * caja larga del kit de 50 kg. 0, la de 29,99 (kit de 10 kg); 1, la de maletines del kit de 20 kg, con el cartel azul
 * de «Te ayudamos».
 */
function drawFitKitShelf(ctx: Ctx, v: number): void {
  const w = TILE * 2;
  const grey = '#9aa0a6';
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#6a6f76', 1, 9, w - 2, 22);
  px(ctx, grey, 2, 10, w - 4, 20);
  for (let y = 11; y < 29; y += 2) for (let x = 3; x < w - 3; x += 3) px(ctx, shade(grey, -0.15), x, y);
  // Tapa de cartón con los discos y la barra dibujados.
  px(ctx, shade(KRAFT, -0.2), 2, 5, 20, 5);
  px(ctx, KRAFT, 2, 4, 20, 5);
  px(ctx, shade(KRAFT, -0.3), 5, 5, 4, 3);
  px(ctx, shade(KRAFT, -0.3), 12, 5, 4, 3);
  px(ctx, shade(KRAFT, -0.3), 4, 8, 14, 1);
  if (v === 0) pptSign(ctx, 4, 0, '29,99');
  else {
    px(ctx, '#2f4fa8', 22, 1, 8, 8);
    textLine(ctx, 23, 3, 6, 4);
    textLine(ctx, 23, 5, 5, 8);
  }
  // Tres baldas.
  for (const y of [15, 21, 28]) px(ctx, '#c8ccd0', 2, y, w - 4, 1);
  for (let i = 0; i < 4; i++) {
    const c = shade(KRAFT, (i % 3) * 0.04 - 0.04);
    px(ctx, c, 3 + i * 7, 11, 6, 4);
    px(ctx, shade(c, 0.12), 3 + i * 7, 11, 6, 1);
  }
  if (v === 0) {
    for (let i = 0; i < 2; i++) {
      const x = 3 + i * 13;
      px(ctx, PALETTE.white, x, 17, 12, 4);
      px(ctx, FIT_BLACK, x, 17, 5, 4);
      px(ctx, PALETTE.white, x + 1, 18, 3, 1);
      px(ctx, FIT_BLACK, x + 8, 18, 2, 2);
    }
    px(ctx, KRAFT, 4, 23, 24, 5);
    px(ctx, PALETTE.white, 8, 24, 14, 3);
    px(ctx, FIT_BLACK, 12, 25, 2, 1);
    px(ctx, FIT_BLACK, 17, 25, 2, 1);
  } else {
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
      const x = 3 + i * 9;
      const y = 17 + r * 7;
      px(ctx, FIT_BLACK, x, y, 8, 4);
      px(ctx, '#3a3e46', x, y, 8, 1);
      px(ctx, '#6a6f76', x + 3, y + 2, 2, 1);
    }
  }
  // Etiquetas electrónicas de las baldas.
  for (const y of [15, 21]) px(ctx, PALETTE.white, 24, y, 4, 2);
}

/**
 * Góndola de combas y gomas, 2 × 2 (fm (2).jpeg): el cartel amarillo de «Primer Precio Técnico 2,99», combas colgadas
 * en sus ganchos (amarillo flúor, turquesa, lila, azul y la de madera) y, debajo, las gomas planas de colores.
 */
function drawFitRopeGondola(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#6a6f76', 1, 8, w - 2, 23);
  px(ctx, '#d8dadc', 2, 9, w - 4, 20);
  px(ctx, '#3a3e46', 1, 28, w - 2, 3);
  pptSign(ctx, 1, 1, '2,99');
  const ropes = ['#c8f03a', '#3fd8b8', '#b89ae8', '#2f5ad8', '#a8784a', '#c8f03a'];
  ropes.forEach((c, i) => {
    const x = 3 + i * 5;
    px(ctx, '#7a7e84', x + 1, 10, 1, 2);
    px(ctx, PPT_YELLOW, x, 9, 3, 1);
    px(ctx, c, x, 12, 4, 6);
    px(ctx, '#d8dadc', x + 1, 13, 2, 4);
    px(ctx, shade(c, -0.25), x + 3, 13, 1, 5);
  });
  const bands = ['#f2c84a', '#d8803a', '#c0393a', '#2f4fa8', '#3fae49', '#e05aa8', '#5a3fa8'];
  bands.forEach((c, i) => {
    const x = 3 + i * 4;
    px(ctx, c, x, 20, 3, 7);
    px(ctx, shade(c, 0.2), x, 20, 3, 1);
    px(ctx, PALETTE.white, x, 19, 3, 1);
  });
}

// ------------------------------------------------------------- DEC-CYC-01 · ciclismo (design/Decathlon/cic*.jpeg)

const CYC_DECK = '#2a2d33';
const CYC_SKIRT = '#c8ccd0';
const PRICE_RED = '#d42a2f';
const NEON = '#d8ee3a';
const CYC_BLUE = '#2f5ad8';

/** Etiqueta electrónica roja de precio (cic.jpeg, cic (2).jpeg): marco blanco, banda roja con la cifra en blanco. */
function redTag(ctx: Ctx, x: number, y: number, price: string, compact = false): void {
  // Compacta (la peana, un tile de ancho): sin margen, cuatro cifras en 16 px.
  const pad = compact ? 0 : 1;
  const w = price.length * 4 + 1 + pad * 2;
  px(ctx, PALETTE.white, x, y, w, 9);
  px(ctx, PRICE_RED, x + pad, y + 3, w - pad * 2, 6);
  digits(ctx, price, x + pad + 1, y + 4, PALETTE.white);
  textLine(ctx, x + 1, y + 1, w - 3, 5, '#5a5f66');
}

/**
 * El podio de la entrada (cic.jpeg), 3 × 3: tarima de techo negro y zócalo gris claro con la placa negra de la marca, un
 * maniquí agachado sobre una bici de carretera negra (casco blanco, chaleco amarillo, mangas azules, culote negro y
 * zapatillas blancas), la etiqueta roja de 4499 y, detrás a la derecha, el panel alto retroiluminado del bosque con la
 * carretera de curvas.
 */
function drawCycPodium(ctx: Ctx): void {
  const w = TILE * 3;
  const h = TILE * 3;
  // Panel de luz: marco de aluminio, cielo, abetos oscuros y la carretera que serpentea.
  px(ctx, '#9aa0a6', 31, 0, 16, 40);
  px(ctx, '#bfe0f4', 32, 1, 14, 12);
  px(ctx, '#e8f4fa', 33, 3, 6, 2);
  for (let i = 0; i < 4; i++) {
    const tx = 33 + i * 3;
    for (let y = 6 + (i % 2) * 2; y < 30; y++) {
      const half = Math.min(2, Math.floor((y - 6) / 5));
      px(ctx, i % 2 ? '#2f5a3a' : '#24472e', tx - half, y, 1 + half * 2, 1);
    }
  }
  px(ctx, '#4f8a3a', 32, 24, 14, 14);
  for (let i = 0; i < 30; i++) px(ctx, '#3a6e2e', 32 + ((i * 7) % 14), 24 + ((i * 5 + i * i) % 14));
  for (let y = 26; y < 38; y++) px(ctx, '#8a9096', 34 + Math.round(Math.sin(y * 0.6) * 3) + 4, y, 2, 1);
  textLine(ctx, 35, 5, 7, 2, PALETTE.white);
  // Tarima: sombra, techo negro, zócalo claro y la placa negra con la marca en blanco.
  px(ctx, 'rgba(0,0,0,0.25)', 1, h - 3, w - 2, 3);
  px(ctx, CYC_DECK, 1, 34, w - 2, 6);
  px(ctx, shade(CYC_DECK, 0.12), 1, 34, w - 2, 1);
  px(ctx, CYC_SKIRT, 1, 40, w - 2, 6);
  px(ctx, shade(CYC_SKIRT, 0.1), 1, 40, w - 2, 1);
  px(ctx, '#7a7e84', 16, 40, 1, 6);
  px(ctx, '#7a7e84', 32, 40, 1, 6);
  px(ctx, FIT_BLACK, 4, 40, 13, 6);
  textLine(ctx, 5, 42, 10, 7, PALETTE.white);
  // La bici, de perfil hacia la izquierda, negra con las llantas altas.
  drawParkedBike(ctx, 5, 36, FIT_BLACK, 6, 17);
  // El maniquí: zapatilla en el pedal, pierna, torso agachado sobre el manillar y el casco blanco.
  px(ctx, PALETTE.white, 15, 31, 3, 2);
  px(ctx, FIT_BLACK, 16, 24, 3, 8);
  px(ctx, FIT_BLACK, 17, 21, 5, 4);
  px(ctx, '#e8d84a', 11, 18, 10, 5);
  px(ctx, shade('#e8d84a', 0.15), 12, 18, 6, 1);
  px(ctx, CYC_BLUE, 8, 21, 5, 2);
  px(ctx, CYC_BLUE, 7, 22, 2, 4);
  px(ctx, '#d8dadc', 7, 25, 2, 2);
  px(ctx, '#d8dadc', 8, 15, 4, 4);
  px(ctx, PALETTE.white, 7, 14, 6, 3);
  px(ctx, '#9aa0a6', 8, 15, 4, 1);
  redTag(ctx, 22, 37, '4499');
}

/**
 * Peana blanca de tapa perforada con la bici vista de frente (cic (2).jpeg), un tile por tramo: 0, el de delante, con la
 * rueda y el manillar de cabras; 1, el cuadro plateado y el sillín; 2, la rueda de atrás y la etiqueta roja de 3999.
 */
function drawCycPlinth(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.2)', 2, 14, 12, 2);
  px(ctx, '#b4b8bc', 2, 12, 12, 3);
  px(ctx, '#eef0f2', 2, v === 0 ? 3 : 0, 12, v === 0 ? 10 : 13);
  if (v === 0) px(ctx, PALETTE.white, 2, 3, 12, 1);
  for (let y = v === 0 ? 5 : 2; y < 12; y += 4) for (const x of [4, 11]) px(ctx, '#7a7e84', x, y);
  // La rueda, de canto: una línea negra a lo largo de la peana.
  px(ctx, FIT_BLACK, 7, v === 0 ? 4 : 0, 2, v === 0 ? 9 : 12);
  if (v === 0) {
    px(ctx, FIT_BLACK, 3, 1, 10, 2);
    px(ctx, FIT_BLACK, 3, 3, 2, 3);
    px(ctx, FIT_BLACK, 11, 3, 2, 3);
    px(ctx, '#4a4e56', 6, 0, 4, 2);
  } else if (v === 1) {
    px(ctx, '#c8ccd0', 6, 1, 4, 9);
    px(ctx, '#e8eaec', 6, 1, 2, 9);
    px(ctx, FIT_BLACK, 5, 0, 6, 2);
  } else {
    px(ctx, '#a8adb2', 6, 0, 4, 3);
    redTag(ctx, 0, 3, '3999', true);
  }
}

/** Un casco de 5 × 4 de frente: cúpula del color, las rejillas oscuras y el canto de abajo. */
function helmet(ctx: Ctx, x: number, y: number, c: string): void {
  px(ctx, c, x + 1, y, 3, 1);
  px(ctx, c, x, y + 1, 5, 3);
  px(ctx, shade(c, c === FIT_BLACK ? 0.2 : -0.25), x + 1, y + 1, 1, 1);
  px(ctx, shade(c, c === FIT_BLACK ? 0.2 : -0.25), x + 3, y + 1, 1, 1);
  px(ctx, shade(c, -0.35), x, y + 3, 5, 1);
}

/**
 * Pared de cascos (cic (2).jpeg), 2 × 2: lama gris con tres baldas de cascos blancos y negros (alguno azul, verde oliva
 * o con visera) y sus etiquetas. 0, con el cartel amarillo de «Primer Precio Técnico 24,99»; 1, con
 * las cabezas grises de maniquí arriba y las cajas kraft de los cascos abajo.
 */
function drawCycHelmetWall(ctx: Ctx, v: number): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#8a9096', 0, 3, w, 28);
  px(ctx, '#d8dadc', 1, 4, w - 2, 25);
  for (let y = 6; y < 28; y += 3) px(ctx, shade('#d8dadc', -0.08), 1, y, w - 2, 1);
  px(ctx, '#eef0f2', 0, 28, w, 3);
  const rows = v === 0 ? [13, 20] : [6, 13, 20];
  const sets = [[PALETTE.white, FIT_BLACK, PALETTE.white, '#5a6a3a', PALETTE.white], [FIT_BLACK, PALETTE.white, CYC_BLUE, FIT_BLACK, PALETTE.white], [PALETTE.white, PALETTE.white, FIT_BLACK, PALETTE.white, FIT_BLACK]];
  rows.forEach((y, r) => {
    px(ctx, '#b4b8bc', 1, y + 4, w - 2, 1);
    sets[(r + v) % 3].forEach((c, i) => {
      if (v === 1 && r === 0) {
        // Cabezas de maniquí con el casco puesto.
        px(ctx, '#9aa0a6', 2 + i * 6, y + 2, 4, 3);
        helmet(ctx, 2 + i * 6 - 0, y - 1, c);
      } else helmet(ctx, 2 + i * 6, y, c);
      px(ctx, PALETTE.white, 3 + i * 6, y + 5, 3, 1);
    });
  });
  if (v === 0) {
    // El cartel con su cifra ocupa casi todo el ancho del módulo: la pantalla de la foto no cabe sin taparla.
    pptSign(ctx, 1, 4, '24,99');
  } else {
    for (let i = 0; i < 4; i++) {
      px(ctx, shade(KRAFT, (i % 2) * 0.06 - 0.03), 2 + i * 7, 24, 6, 4);
      px(ctx, shade(KRAFT, 0.12), 2 + i * 7, 24, 6, 1);
    }
  }
}

/**
 * Textil de ciclismo (cic.jpeg), 2 × 2. 0: la barra de maillots, culotes y chaquetas (negro, amarillo flúor, azul,
 * blanco) con un maniquí con casco a la izquierda; 1: el módulo de lama perforada con guantes y culotes negros en sus
 * ganchos, la banderola azul de «Ciclismo» y el cartel amarillo de «Deporte de calidad a precio accesible».
 */
function drawCycApparel(ctx: Ctx, v: number): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  if (v === 0) {
    px(ctx, '#9aa0a6', 9, 5, w - 10, 1);
    px(ctx, '#7a7e84', 9, 5, 1, 26);
    px(ctx, '#7a7e84', w - 2, 5, 1, 26);
    const cloth = [FIT_BLACK, NEON, FIT_BLACK, CYC_BLUE, PALETTE.white, FIT_BLACK, NEON];
    cloth.forEach((c, i) => {
      const x = 11 + i * 3;
      px(ctx, '#5a5f66', x + 1, 6, 1, 1);
      px(ctx, c, x, 7, 3, i % 3 === 1 ? 12 : 15);
      px(ctx, shade(c, c === FIT_BLACK ? 0.15 : -0.15), x + 2, 8, 1, 10);
    });
    // Maniquí negro con casco blanco.
    px(ctx, '#b4b8bc', 3, 28, 5, 2);
    px(ctx, FIT_BLACK, 4, 8, 4, 20);
    px(ctx, FIT_BLACK, 3, 9, 6, 8);
    px(ctx, '#3a3e46', 4, 9, 1, 7);
    px(ctx, '#d8dadc', 4, 4, 4, 4);
    px(ctx, PALETTE.white, 3, 3, 6, 3);
  } else {
    px(ctx, '#7a7e84', 0, 6, w, 25);
    px(ctx, '#e6e8ea', 1, 7, w - 2, 22);
    for (let y = 9; y < 28; y += 3) for (let x = 3; x < w - 2; x += 3) px(ctx, '#b4b8bc', x, y);
    px(ctx, SIGN_BLUE, 0, 0, 14, 6);
    textLine(ctx, 2, 2, 9, 3, PALETTE.white);
    px(ctx, PPT_YELLOW, 18, 8, 12, 11);
    textLine(ctx, 19, 10, 9, 2, PALETTE.ink);
    textLine(ctx, 19, 12, 8, 6, PALETTE.ink);
    textLine(ctx, 19, 14, 9, 1, PALETTE.ink);
    for (let r = 0; r < 2; r++) for (let i = 0; i < 3; i++) {
      const x = 3 + i * 5;
      const y = 9 + r * 9;
      px(ctx, '#5a5f66', x + 1, y, 1, 1);
      px(ctx, FIT_BLACK, x, y + 1, 3, r === 0 ? 4 : 6);
      px(ctx, PALETTE.white, x, y + (r === 0 ? 5 : 7), 3, 1);
    }
    for (let i = 0; i < 4; i++) {
      px(ctx, FIT_BLACK, 18 + i * 3, 21, 2, 5);
      px(ctx, NEON, 18 + i * 3, 21, 2, 1);
    }
    px(ctx, '#3a3e46', 0, 28, w, 3);
  }
}

/**
 * Tarima baja blanca con dos bicis de perfil (cic (2).jpeg, al fondo), 3 × 2: 0, la de carretera azul y una gravel
 * negra, con las etiquetas amarilla y blanca de 269 y 399; 1, una eléctrica verde oliva y otra plateada.
 */
function drawCycBikeDeck(ctx: Ctx, v: number): void {
  const w = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#b4b8bc', 1, 27, w - 2, 4);
  px(ctx, '#eef0f2', 1, 25, w - 2, 3);
  px(ctx, PALETTE.white, 1, 25, w - 2, 1);
  const [a, b] = v === 0 ? [CYC_BLUE, FIT_BLACK] : ['#6a7a4a', '#b4b8bc'];
  drawParkedBike(ctx, 2, 25, a, 6, 13);
  drawParkedBike(ctx, 24, 25, b, 6, 13);
  if (v === 1) {
    px(ctx, FIT_BLACK, 8, 18, 5, 2);
    px(ctx, '#3a3e46', 30, 18, 5, 2);
  }
  px(ctx, PPT_YELLOW, 4, 27, 9, 4);
  digits(ctx, v === 0 ? '269' : '899', 5, 27, PALETTE.ink);
  px(ctx, PALETTE.white, 26, 27, 13, 4);
  digits(ctx, v === 0 ? '399' : '1299', 27, 27, PALETTE.ink);
}

/**
 * Zona de rodillo (cic (2).jpeg), 2 × 2: estera negra, bici de carretera azul con la rueda de atrás quitada sobre el
 * rodillo inteligente negro y, detrás a la derecha, el cartel vertical rojo de «Listo para rodar» con su foto oscura.
 */
function drawCycTrainer(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, CYC_DECK, 0, 24, w, 8);
  px(ctx, shade(CYC_DECK, 0.1), 0, 24, w, 1);
  // Cartel rojo vertical.
  px(ctx, '#7a7e84', 23, 0, 1, 24);
  px(ctx, PRICE_RED, 24, 0, 8, 22);
  textLine(ctx, 25, 2, 6, 3, PALETTE.white);
  textLine(ctx, 25, 4, 5, 7, PALETTE.white);
  px(ctx, '#23262e', 25, 8, 6, 8);
  px(ctx, CYC_BLUE, 26, 11, 2, 3);
  px(ctx, '#4ab87a', 28, 12, 2, 2);
  textLine(ctx, 25, 18, 6, 4, PALETTE.white);
  // Rodillo: la caja negra con el volante, donde iría la rueda de atrás.
  px(ctx, FIT_BLACK, 2, 20, 8, 7);
  px(ctx, '#3a3e46', 3, 21, 6, 1);
  px(ctx, '#5a5f66', 5, 23, 2, 2);
  px(ctx, FIT_BLACK, 1, 27, 10, 2);
  drawParkedBike(ctx, 2, 27, CYC_BLUE, 6, 13);
}

/** Atril alto con tableta (cic (2).jpeg), 1 × 2: tres patas negras finas y la tableta inclinada con la pantalla encendida. */
function drawCycTabletStand(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.2)', 3, 30, 10, 2);
  px(ctx, FIT_BLACK, 4, 14, 1, 17);
  px(ctx, FIT_BLACK, 11, 14, 1, 17);
  px(ctx, FIT_BLACK, 7, 14, 2, 15);
  px(ctx, FIT_BLACK, 3, 12, 10, 3);
  px(ctx, FIT_BLACK, 2, 6, 11, 7);
  px(ctx, '#3a6ad8', 3, 7, 9, 5);
  px(ctx, '#9fc4f4', 4, 8, 4, 1);
  textLine(ctx, 4, 10, 6, 3, '#d8e4f4');
}

/** Torre negra de gafas de ciclismo (cic (2).jpeg), 1 × 2: cinco filas de gafas con lentes de colores y su cabecera. */
function drawCycGlassesTower(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 2, 30, 12, 2);
  px(ctx, FIT_BLACK, 3, 2, 10, 29);
  px(ctx, '#3a3e46', 3, 2, 10, 1);
  px(ctx, PALETTE.white, 4, 3, 8, 2);
  const lenses = ['#e8883a', '#3fd8b8', FIT_BLACK, '#e05aa8', '#5aa8e0'];
  lenses.forEach((c, i) => {
    const y = 7 + i * 4;
    px(ctx, '#5a5f66', 4, y + 2, 8, 1);
    px(ctx, c, 5, y, 2, 2);
    px(ctx, c, 9, y, 2, 2);
    px(ctx, PALETTE.white, 7, y, 2, 1);
  });
}

/** Cajas kraft de bici apiladas (cic (2).jpeg), 1 × 1: dos cajas con la bici dibujada en negro y la cinta. */
function drawCycBoxStack(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 1, 14, 15, 2);
  px(ctx, shade(KRAFT, -0.06), 1, 7, 14, 8);
  px(ctx, KRAFT, 2, 1, 12, 7);
  px(ctx, shade(KRAFT, 0.12), 2, 1, 12, 1);
  px(ctx, shade(KRAFT, -0.25), 1, 7, 14, 1);
  for (const [x, y] of [[4, 9], [5, 3]] as const) {
    px(ctx, FIT_BLACK, x, y + 2, 2, 2);
    px(ctx, FIT_BLACK, x + 5, y + 2, 2, 2);
    px(ctx, FIT_BLACK, x + 1, y + 1, 5, 1);
  }
  px(ctx, '#e8dcc0', 7, 1, 2, 14);
}

// ------------------------------------------------------------- DEC-WKS-01 · taller de bicis (design/Decathlon/taller.jpeg)

const WKS_BLUE = '#2a4fd0';
const WKS_TOP = '#d8dadc';
const WKS_GREEN = '#2fb87a';

/** Vinilo azul de la recepción (taller.jpeg): azul intenso con motas claras y oscuras; tres variantes de ruido. */
function drawWorkshopFloor(ctx: Ctx, v: number): void {
  const base = '#2f50c8';
  px(ctx, base, 0, 0, TILE, TILE);
  sprinkle(ctx, shade(base, 0.22), TILE, TILE, 11 + v * 17, 7);
  sprinkle(ctx, shade(base, -0.12), TILE, TILE, 29 + v * 13, 6);
}

/**
 * Módulo de mostrador azul con tapa gris clara, 1 × 2 (taller.jpeg): puertas azules con tirador y patas. 0, con el
 * portátil abierto; 1, con el cartel de temporada (el esquiador) y la hoja verde de «Cuidamos de tu bicicleta»; 2, con
 * el QR de la cita previa.
 */
function drawWksCounter(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.25)', 0, 30, TILE, 2);
  px(ctx, shade(WKS_TOP, -0.2), 0, 13, TILE, 2);
  px(ctx, WKS_TOP, 0, 10, TILE, 4);
  px(ctx, '#eef0f2', 0, 10, TILE, 1);
  px(ctx, WKS_BLUE, 0, 15, TILE, 14);
  px(ctx, shade(WKS_BLUE, -0.18), 15, 15, 1, 14);
  px(ctx, shade(WKS_BLUE, 0.12), 0, 15, TILE, 1);
  px(ctx, '#7a7e84', 1, 29, 2, 2);
  px(ctx, '#7a7e84', 13, 29, 2, 2);
  if (v === 0) {
    px(ctx, '#3a3e46', 3, 7, 9, 4);
    px(ctx, '#23262e', 4, 8, 7, 2);
    px(ctx, '#4a4e56', 2, 11, 11, 1);
    px(ctx, shade(WKS_BLUE, -0.25), 7, 18, 2, 1);
  } else if (v === 1) {
    px(ctx, PALETTE.white, 2, 17, 6, 8);
    px(ctx, '#bfe0f4', 3, 18, 4, 3);
    px(ctx, '#d42a2f', 4, 19, 2, 2);
    textLine(ctx, 3, 22, 4, 3, PALETTE.ink);
    px(ctx, PALETTE.white, 9, 17, 5, 8);
    px(ctx, WKS_GREEN, 9, 17, 5, 2);
    textLine(ctx, 10, 20, 3, 5, PALETTE.ink);
  } else {
    px(ctx, PALETTE.white, 4, 17, 8, 8);
    for (let y = 18; y < 24; y++) for (let x = 5; x < 11; x++) if (((x * 3 + y * 7) % 5) < 2) px(ctx, PALETTE.ink, x, y);
  }
}

/** Atril azul inclinado de «Clientes con cita previa», 1 × 2 (taller.jpeg): el panel con el texto y la flecha, el pie. */
function drawWksLectern(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.2)', 3, 30, 10, 2);
  px(ctx, shade(WKS_BLUE, -0.15), 4, 28, 9, 3);
  for (let y = 8; y < 28; y++) px(ctx, y < 18 ? WKS_BLUE : shade(WKS_BLUE, -0.1), 5 + Math.round((y - 8) * 0.12), y, 7, 1);
  px(ctx, shade(WKS_BLUE, 0.2), 5, 8, 7, 1);
  textLine(ctx, 6, 10, 5, 2, PALETTE.white);
  textLine(ctx, 6, 12, 4, 6, PALETTE.white);
  textLine(ctx, 6, 14, 5, 3, PALETTE.white);
  px(ctx, PALETTE.white, 9, 16, 1, 3);
  px(ctx, PALETTE.white, 8, 18, 3, 1);
}

/**
 * Mampara blanca perforada del taller, 1 × 2 (taller.jpeg). 0, lisa; 1, con la pantalla de «Mantenimiento y
 * reparación» y sus dos precios verdes (34,99 y 59,99); 2, con el cartel azul del contador «El mes pasado cuidamos».
 */
function drawWksPartition(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.2)', 0, 30, TILE, 2);
  px(ctx, '#b4b8bc', 0, 0, TILE, 31);
  px(ctx, '#f2f3f4', 0, 1, 15, 28);
  for (let y = 3; y < 20; y += 3) for (let x = 2; x < 15; x += 3) px(ctx, '#c8ccd0', x, y);
  px(ctx, '#e4e6e8', 0, 20, 15, 9);
  px(ctx, '#c8ccd0', 0, 20, 15, 1);
  px(ctx, '#8a9096', 0, 29, TILE, 2);
  if (v === 1) {
    px(ctx, FIT_BLACK, 2, 2, 12, 17);
    px(ctx, '#2a4fd0', 3, 3, 10, 15);
    textLine(ctx, 4, 4, 7, 3, PALETTE.white);
    px(ctx, '#e8eefa', 4, 7, 8, 4);
    px(ctx, WKS_GREEN, 9, 8, 3, 2);
    px(ctx, '#e8eefa', 4, 12, 8, 4);
    px(ctx, WKS_GREEN, 9, 13, 3, 2);
  } else if (v === 2) {
    px(ctx, '#23358a', 2, 6, 12, 10);
    textLine(ctx, 3, 7, 8, 2, PALETTE.white);
    for (let i = 0; i < 5; i++) {
      px(ctx, '#3fb8b0', 3 + i * 2, 11, 1, 3);
    }
    textLine(ctx, 3, 15, 5, 4, PALETTE.white);
  }
}

/** Soporte de reparación, 1 × 2 (el gris de taller.jpeg): columna con la pinza arriba y una bici colgada por el tubo. */
function drawWksStand(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 2, 30, 12, 2);
  px(ctx, '#7a7e84', 2, 28, 12, 3);
  // Columna gris con la etiqueta de la marca arriba y el brazo negro de la pinza saliendo a la izquierda.
  px(ctx, '#9aa0a6', 10, 2, 3, 27);
  px(ctx, '#c8ccd0', 10, 2, 1, 27);
  px(ctx, '#6a6f76', 10, 2, 3, 3);
  px(ctx, FIT_BLACK, 3, 9, 9, 2);
  px(ctx, FIT_BLACK, 3, 9, 2, 4);
  // La bici, sujeta por el tubo del sillín, a media altura: las ruedas no tocan el suelo.
  drawParkedBike(ctx, 0, 24, '#c0393a', 4, 7);
}

/** Banco de trabajo, 2 × 2: panel perforado con llaves y herramientas colgadas, tablero gris, tornillo y armario azul. */
function drawWksBench(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#9aa0a6', 1, 0, w - 2, 13);
  px(ctx, '#d8dadc', 2, 1, w - 4, 11);
  for (let y = 2; y < 11; y += 2) for (let x = 3; x < w - 3; x += 2) px(ctx, '#b4b8bc', x, y);
  const tools = ['#d42a2f', '#5a5f66', '#2a4fd0', '#5a5f66', '#e8883a', '#5a5f66', '#2fb87a'];
  tools.forEach((c, i) => {
    const x = 4 + i * 3;
    px(ctx, c, x, 3, 1, 6 + (i % 3));
    px(ctx, c, x - 1, 3, 3, 1);
  });
  px(ctx, '#7a7e84', 0, 13, w, 4);
  px(ctx, '#a8adb2', 0, 13, w, 1);
  px(ctx, FIT_BLACK, 4, 10, 5, 3);
  px(ctx, '#4a4e56', 5, 9, 3, 1);
  px(ctx, WKS_BLUE, 1, 17, w - 2, 12);
  px(ctx, shade(WKS_BLUE, -0.2), 16, 17, 1, 12);
  px(ctx, shade(WKS_BLUE, -0.25), 7, 20, 3, 1);
  px(ctx, shade(WKS_BLUE, -0.25), 22, 20, 3, 1);
  px(ctx, '#d8dadc', 20, 11, 6, 2);
}

/** Estantería de repuestos, 2 × 2: cubiertas negras en fila, cajas de cámaras, cadenas y botes. */
function drawWksParts(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#6a6f76', 1, 1, w - 2, 30);
  px(ctx, '#9aa0a6', 2, 2, w - 4, 28);
  for (const y of [10, 19, 28]) px(ctx, '#c8ccd0', 2, y, w - 4, 1);
  for (let i = 0; i < 5; i++) {
    const x = 3 + i * 5;
    px(ctx, FIT_BLACK, x, 3, 4, 7);
    px(ctx, '#9aa0a6', x + 1, 5, 2, 3);
  }
  for (let i = 0; i < 4; i++) {
    px(ctx, i % 2 ? WKS_BLUE : KRAFT, 3 + i * 7, 13, 6, 6);
    px(ctx, PALETTE.white, 4 + i * 7, 15, 3, 1);
  }
  for (let i = 0; i < 3; i++) {
    for (let y = 21; y < 27; y += 2) px(ctx, '#5a5f66', 4 + i * 9, y, 5, 1);
    px(ctx, PPT_YELLOW, 6 + i * 9, 26, 2, 2);
  }
}

/**
 * Soportes azules con bicis (taller.jpeg, junto al mostrador), 3 × 2. 0, las que esperan turno en la zona técnica,
 * con la ficha colgada del manillar; 1, las ya reparadas que esperan a su dueño, con la etiqueta verde.
 */
function drawWksBikeRack(ctx: Ctx, v: number): void {
  const w = TILE * 3;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, WKS_BLUE, 1, 27, w - 2, 3);
  px(ctx, shade(WKS_BLUE, 0.15), 1, 27, w - 2, 1);
  const colors = v === 0 ? ['#d8dadc', '#c0393a', FIT_BLACK] : [FIT_BLACK, '#e6e8ea', '#5a6ad8'];
  colors.forEach((c, i) => {
    const x = 2 + i * 15;
    px(ctx, shade(WKS_BLUE, -0.1), x + 6, 18, 2, 10);
    drawParkedBike(ctx, x, 28 - (i % 2), c, 5, 10);
    px(ctx, v === 0 ? PALETTE.white : WKS_GREEN, x + 12, 13, 3, 4);
  });
}

/** Contenedores de reciclaje del taller, 2 × 2 (taller.jpeg): textil y aparatos con pilas, tapa negra, y la cesta delante. */
function drawWksRecycle(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  for (const x of [1, 16]) {
    px(ctx, '#c8ccd0', x, 9, 15, 21);
    px(ctx, '#f2f3f4', x + 1, 10, 13, 19);
    px(ctx, FIT_BLACK, x, 7, 15, 3);
    textLine(ctx, x + 2, 12, 9, x, PALETTE.ink);
    px(ctx, WKS_BLUE, x + 9, 23, 4, 4);
  }
  // La cesta negra de la tienda, delante.
  px(ctx, FIT_BLACK, 9, 23, 13, 8);
  for (let y = 25; y < 30; y += 2) for (let x = 10; x < 21; x += 2) px(ctx, '#3a3e46', x, y);
  px(ctx, SIGN_BLUE, 8, 22, 15, 2);
}

/** El cartel colgado «Taller» (taller.jpeg), 3 × 2: banda azul con la palabra y debajo, en verde, tres líneas con su icono. */
function drawWksSign(ctx: Ctx): void {
  const w = TILE * 3;
  px(ctx, '#5a5f66', 10, 0, 1, 4);
  px(ctx, '#5a5f66', 37, 0, 1, 4);
  px(ctx, PALETTE.outline, 4, 3, w - 8, 26);
  px(ctx, '#2a4fd0', 5, 4, w - 10, 10);
  textLine(ctx, 8, 7, 14, 2, PALETTE.white);
  textLine(ctx, 8, 9, 12, 5, PALETTE.white);
  px(ctx, WKS_GREEN, 5, 14, w - 10, 14);
  for (let i = 0; i < 3; i++) {
    const y = 16 + i * 4;
    px(ctx, PALETTE.white, 8, y, 2, 2);
    textLine(ctx, 12, y, 18 + (i % 2) * 6, 3 + i, PALETTE.white);
  }
}

// ------------------------------------------------------------- DEC-03 · Bistro café sport (caf.jpeg)

const CAF_WOOD = '#c99a62';
const CAF_WOOD_DARK = '#9c7044';
const CAF_STEEL = '#b4b8bc';

/** Listones verticales de madera clara (el frente de la cafetería de la foto): `w` × `h` px desde (x, y). */
function slats(ctx: Ctx, x: number, y: number, w: number, h: number): void {
  px(ctx, CAF_WOOD, x, y, w, h);
  for (let i = x + 1; i < x + w; i += 3) px(ctx, CAF_WOOD_DARK, i, y, 1, h);
  for (let i = x; i < x + w; i += 3) px(ctx, shade(CAF_WOOD, 0.15), i, y, 1, 1);
}

/**
 * Módulo del mostrador, 1 × 2: frente de listones de madera y tapa gris. 0, la cafetera de dos grupos con sus tazas;
 * 1, la caja con la pantalla y el datáfono (aquí se pide para llevar); 2, la vitrina de cristal con bollería y bocadillos.
 */
function drawCafCounter(ctx: Ctx, v: number): void {
  px(ctx, 'rgba(0,0,0,0.25)', 0, 30, TILE, 2);
  slats(ctx, 0, 15, TILE, 15);
  px(ctx, '#8a8e94', 0, 13, TILE, 2);
  px(ctx, '#d8dadc', 0, 11, TILE, 2);
  px(ctx, '#eef0f2', 0, 11, TILE, 1);
  if (v === 0) {
    px(ctx, CAF_STEEL, 2, 3, 12, 8);
    px(ctx, '#e4e6e8', 2, 3, 12, 1);
    px(ctx, FIT_BLACK, 3, 8, 3, 2);
    px(ctx, FIT_BLACK, 9, 8, 3, 2);
    px(ctx, '#d42a2f', 7, 5, 2, 1);
    for (const x of [3, 6, 10]) px(ctx, PALETTE.white, x, 1, 2, 2);
  } else if (v === 1) {
    px(ctx, FIT_BLACK, 4, 3, 8, 6);
    px(ctx, '#3a7a6a', 5, 4, 6, 4);
    px(ctx, '#4a4e56', 7, 9, 2, 2);
    px(ctx, FIT_BLACK, 12, 8, 3, 3);
    px(ctx, '#2fb87a', 13, 9, 1, 1);
  } else {
    px(ctx, '#9fc4d0', 1, 3, 14, 8);
    px(ctx, '#d8eef4', 1, 3, 14, 1);
    const food = ['#d8a24a', '#e8c070', '#c07a3a', '#e8d6a8', '#d8a24a'];
    food.forEach((c, i) => px(ctx, c, 2 + i * 3 - (i % 2), i % 2 ? 8 : 5, 2, 2));
  }
}

/** El rótulo colgado de la fachada de madera, 3 × 2: tablón de listones con «Bistro café sport» en negro. */
function drawCafSign(ctx: Ctx): void {
  const w = TILE * 3;
  px(ctx, '#5a5f66', 10, 0, 1, 6);
  px(ctx, '#5a5f66', 37, 0, 1, 6);
  slats(ctx, 3, 6, w - 6, 16);
  px(ctx, CAF_WOOD_DARK, 3, 21, w - 6, 1);
  textLine(ctx, 7, 12, 12, 2, FIT_BLACK);
  textLine(ctx, 21, 12, 8, 5, FIT_BLACK);
  textLine(ctx, 31, 12, 10, 3, FIT_BLACK);
  px(ctx, FIT_BLACK, 7, 11, 1, 3);
}

/** Panel de listones que cierra la barra por la izquierda, 1 × 2, con la tele negra apagada arriba (caf.jpeg). */
function drawCafPanel(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.25)', 0, 30, TILE, 2);
  slats(ctx, 1, 1, 14, 29);
  px(ctx, FIT_BLACK, 2, 5, 12, 7);
  px(ctx, '#2a2d33', 3, 6, 10, 5);
}

/** Mesa redonda blanca de pie central (caf.jpeg): tablero visto desde arriba y la base. */
function drawCafTable(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.2)', 4, 13, 8, 2);
  px(ctx, '#c8ccd0', 7, 8, 2, 6);
  px(ctx, '#c8ccd0', 5, 13, 6, 1);
  px(ctx, '#d8dadc', 3, 3, 10, 6);
  px(ctx, '#f6f7f8', 2, 4, 12, 4);
  px(ctx, '#f6f7f8', 4, 2, 8, 6);
  px(ctx, '#2fb87a', 7, 4, 2, 2);
}

/** Mesa alta de tapa de madera y patas blancas, 1 × 2 (caf.jpeg, junto a las jardineras). */
function drawCafHighTable(ctx: Ctx): void {
  px(ctx, 'rgba(0,0,0,0.2)', 2, 30, 12, 2);
  px(ctx, '#e6e8ea', 3, 14, 2, 16);
  px(ctx, '#e6e8ea', 11, 14, 2, 16);
  px(ctx, '#c8ccd0', 3, 24, 10, 1);
  px(ctx, CAF_WOOD, 1, 10, 14, 4);
  px(ctx, shade(CAF_WOOD, 0.15), 1, 10, 14, 1);
  px(ctx, CAF_WOOD_DARK, 1, 13, 14, 1);
}

/** El muro azul de policarbonato de la entrada, 2 × 2 (caf.jpeg): «¡Bienvenidos!» y el círculo verde de «Recogida de pedidos». */
function drawCafWelcome(ctx: Ctx): void {
  const w = TILE * 2;
  px(ctx, 'rgba(0,0,0,0.25)', 1, 30, w - 2, 2);
  px(ctx, '#2f7ae0', 0, 1, w, 30);
  px(ctx, '#1c3fae', 2, 3, w - 4, 26);
  for (let x = 4; x < w - 2; x += 5) px(ctx, '#2a52c4', x, 3, 2, 26);
  textLine(ctx, 4, 9, 14, 2, PALETTE.white);
  px(ctx, '#7fd67a', 22, 6, 6, 6);
  px(ctx, '#1c3fae', 24, 7, 2, 3);
  textLine(ctx, 20, 15, 9, 4, PALETTE.white);
  textLine(ctx, 20, 18, 8, 6, PALETTE.white);
}

// ------------------------------------------------------------- la nave por fuera (Alpha-09)

/** Letras de 5 × 7 del rótulo de la fachada: sólo las de la palabra. */
const WORD: Readonly<Record<string, readonly string[]>> = {
  D: ['XXXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', 'XXXX.'],
  E: ['XXXXX', 'X....', 'X....', 'XXXX.', 'X....', 'X....', 'XXXXX'],
  C: ['.XXXX', 'X....', 'X....', 'X....', 'X....', 'X....', '.XXXX'],
  A: ['.XXX.', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  T: ['XXXXX', '..X..', '..X..', '..X..', '..X..', '..X..', '..X..'],
  H: ['X...X', 'X...X', 'X...X', 'XXXXX', 'X...X', 'X...X', 'X...X'],
  L: ['X....', 'X....', 'X....', 'X....', 'X....', 'X....', 'XXXXX'],
  O: ['.XXX.', 'X...X', 'X...X', 'X...X', 'X...X', 'X...X', '.XXX.'],
  N: ['X...X', 'XX..X', 'X.X.X', 'X..XX', 'X...X', 'X...X', 'X...X'],
};

/** La palabra a escala `s` (cada píxel de letra, s × s), con un píxel de sombra abajo a la derecha. */
function drawBrand(ctx: Ctx, word: string, x: number, y: number, s: number, color: string): void {
  let cx = x;
  for (const ch of word) {
    WORD[ch]?.forEach((row, ry) => [...row].forEach((c, rx) => {
      if (c !== 'X') return;
      px(ctx, 'rgba(0,0,0,0.25)', cx + rx * s + 1, y + ry * s + 1, s, s);
      px(ctx, color, cx + rx * s, y + ry * s, s, s);
    }));
    cx += 6 * s;
  }
}

/** Alto en px de la planta baja acristalada, contado desde abajo de la fachada. */
const GLAZING = 26;

/**
 * La nave de Decathlon entera, `w` × `h` px, como en la foto de la fachada (design/Decathlon/8b6496bb…png): cubierta
 * plana con lucernarios y máquinas; fachada de listones de madera con el rótulo blanco; la franja azul corrida encima
 * de la planta baja de cristal; y la puerta automática en `doorCol` (columna de tile). `rows`: filas de fachada.
 */
export function drawMegastore(ctx: Ctx, w: number, h: number, doorCol: number, rows: number): void {
  const fh = rows * TILE;
  const top = h - fh;
  // Cubierta: membrana gris, juntas, lucernarios en hilera y los equipos de clima.
  const roof = '#9aa0a6';
  px(ctx, roof, 0, 0, w, top);
  sprinkle(ctx, shade(roof, 0.04), w, top, 77, Math.floor((w * top) / 60));
  for (let y = 12; y < top - 4; y += 24) px(ctx, shade(roof, -0.08), 0, y, w, 1);
  // Lucernarios de policarbonato, pocos y en hilera larga: desde arriba no deben leerse como ventanas de oficina.
  const skylight = '#aab4bc';
  for (let y = 14; y < top - 14; y += 40) for (let x = 40; x < w - 60; x += 96) {
    px(ctx, shade(roof, -0.25), x - 1, y - 1, 50, 7);
    px(ctx, skylight, x, y, 48, 5);
    for (let r = x + 6; r < x + 48; r += 6) px(ctx, shade(skylight, -0.12), r, y, 1, 5);
    px(ctx, shade(skylight, 0.15), x, y, 48, 1);
  }
  for (const [x, y] of [[w * 0.22, top * 0.55], [w * 0.58, top * 0.3], [w * 0.8, top * 0.62]] as const) {
    const [ax, ay] = [Math.round(x), Math.round(y)];
    px(ctx, 'rgba(0,0,0,0.25)', ax + 2, ay + 2, 22, 14);
    px(ctx, '#c8ccd0', ax, ay, 22, 14);
    px(ctx, '#7a7e84', ax + 3, ay + 3, 7, 7);
    px(ctx, '#7a7e84', ax + 12, ay + 3, 7, 7);
    px(ctx, '#e6e8ea', ax, ay, 22, 1);
  }
  // Peto de la cubierta: el canto claro y su sombra sobre la fachada.
  px(ctx, '#d8dadc', 0, 0, w, 2);
  px(ctx, '#d8dadc', 0, 0, 2, top);
  px(ctx, shade('#d8dadc', -0.15), w - 2, 0, 2, top);
  px(ctx, '#e6e8ea', 0, top - 3, w, 2);
  px(ctx, '#5a5f66', 0, top - 1, w, 1);

  // Listones verticales de madera: tres tonos por listón, cada uno con su veta, de la cornisa a la franja azul.
  const bandY = h - GLAZING - 7;
  const wood = ['#c89a64', '#b8895a', '#d2a872'];
  for (let x = 0; x < w; x += 3) {
    const c = wood[(x * 7 + (x >> 4)) % 3];
    px(ctx, c, x, top, 2, bandY - top);
    px(ctx, shade(c, -0.28), x + 2, top, 1, bandY - top);
    px(ctx, shade(c, 0.12), x, top, 1, bandY - top);
  }
  px(ctx, 'rgba(0,0,0,0.18)', 0, top, w, 3);
  // El rótulo blanco, a la izquierda de la fachada, sobre la madera.
  const scale = fh >= 80 ? 3 : 2;
  drawBrand(ctx, 'DECATHLON', 24, top + Math.max(6, Math.round((bandY - top - 7 * scale) / 2)), scale, PALETTE.white);
  // La franja azul corrida, con su canto de luz y su sombra.
  px(ctx, '#2a3590', 0, bandY, w, 7);
  px(ctx, '#3643ba', 0, bandY, w, 5);
  px(ctx, shade('#3643ba', 0.22), 0, bandY, w, 1);
  // La planta baja de cristal: paños oscuros con su montante cada tile, el reflejo frío y el zócalo.
  const gy = h - GLAZING;
  px(ctx, '#1f2a36', 0, gy, w, GLAZING - 3);
  for (let x = 0; x < w; x += TILE) {
    px(ctx, '#4a525c', x, gy, 1, GLAZING - 3);
    px(ctx, shade(PALETTE.glassLit, -0.35), x + 3, gy + 2, 2, 10);
  }
  px(ctx, '#d8dadc', 0, h - 3, w, 3);
  px(ctx, '#7a7e84', 0, h - 1, w, 1);
  // La puerta automática: dos hojas de cristal claro con su marco y la marquesina encima.
  const dx = doorCol * TILE;
  px(ctx, PALETTE.outline, dx - 3, gy - 3, TILE + 6, GLAZING + 1);
  px(ctx, '#b4babe', dx - 2, gy - 2, TILE + 4, GLAZING - 1);
  px(ctx, shade(PALETTE.glassLit, -0.05), dx, gy, 7, GLAZING - 3);
  px(ctx, shade(PALETTE.glassLit, -0.05), dx + 9, gy, 7, GLAZING - 3);
  px(ctx, PALETTE.white, dx + 1, gy + 1, 1, 12);
  px(ctx, PALETTE.white, dx + 10, gy + 1, 1, 12);
  px(ctx, '#3643ba', dx - 8, gy - 9, TILE + 16, 5);
  px(ctx, shade('#3643ba', 0.22), dx - 8, gy - 9, TILE + 16, 1);
  px(ctx, 'rgba(0,0,0,0.3)', dx - 8, gy - 4, TILE + 16, 2);
}

/** Lo que se enciende de noche: la planta baja de cristal (luz fría de nave) y la puerta, más clara. */
export function drawMegastoreGlow(ctx: Ctx, w: number, h: number, doorCol: number): void {
  const gy = h - GLAZING;
  for (let x = 0; x < w; x += TILE) px(ctx, 'rgba(220,236,255,0.55)', x + 1, gy + 1, TILE - 2, GLAZING - 5);
  px(ctx, 'rgba(240,248,255,0.85)', doorCol * TILE, gy, TILE, GLAZING - 3);
}

export function buildStoreTextures(scene: Phaser.Scene): void {
  for (let v = 0; v < 2; v++) make(scene, `tile-floor-hall-${v}`, TILE, TILE, (ctx) => drawHallFloor(ctx, v));
  for (let v = 0; v < 3; v++) make(scene, `tile-floor-queue-${v}`, TILE, TILE, (ctx) => drawQueueFloor(ctx, v));
  make(scene, 'prop-padel-court', TILE * 6, TILE * 12, drawPadelCourt);
  make(scene, 'prop-padel-net', TILE * 6, TILE, drawPadelNet);
  for (let v = 0; v < 3; v++) make(scene, `prop-camping-tent-${v}`, TILE * 3, TILE * 2, (ctx) => drawCampingTent(ctx, v));
  for (let v = 0; v < 3; v++) make(scene, `prop-bike-stand-${v}`, TILE * 3, TILE * 2, (ctx) => drawBikeStand(ctx, v));
  make(scene, 'prop-backpack-wall', TILE * 2, TILE * 2, drawBackpackWall);
  for (let v = 0; v < 2; v++) make(scene, `prop-kayak-${v}`, TILE * 3, TILE, (ctx) => drawKayak(ctx, v));
  SIGN_FAMILIES.forEach((_, v) => make(scene, `prop-dept-sign-${v}`, TILE * 3, TILE * 2, (ctx) => drawDeptSign(ctx, v)));
  make(scene, 'prop-ball-cage', TILE, TILE * 2, drawBallCage);
  make(scene, 'prop-fishing-rods', TILE * 2, TILE * 2, drawFishingRods);
  for (let v = 0; v < 2; v++) make(scene, `prop-golf-bag-${v}`, TILE, TILE * 2, (ctx) => drawGolfBag(ctx, v));
  make(scene, 'prop-pillar', TILE, TILE * 3, drawPillar);
  SHELF_SETS.forEach((_, v) => {
    make(scene, `prop-shelf-run-${v}`, TILE, TILE, (ctx) => drawShelfRun(ctx, v));
    make(scene, `prop-shelf-front-${v}`, TILE, TILE * 2, (ctx) => drawShelfFront(ctx, v));
  });
  make(scene, 'prop-promo-bin', TILE, TILE * 2, drawPromoBin);
  // Las cabinas de Decathlon (tiles.ts `fitting-room` 1–10); la 0 es la de PropArt.
  for (let v = 1; v <= 10; v++) make(scene, `prop-fitting-room-${v}`, TILE, TILE * 2, (ctx) => drawDecathlonFitting(ctx, v));
  for (let v = 0; v < 4; v++) make(scene, `prop-fitting-desk-${v}`, TILE, TILE * 2, (ctx) => drawFittingDesk(ctx, v));
  make(scene, 'prop-hanger-cart', TILE, TILE * 2, drawHangerCart);
  make(scene, 'prop-black-table', TILE, TILE, drawBlackTable);
  for (let v = 0; v < 3; v++) make(scene, `prop-stanchion-${v}`, TILE, TILE * 3, (ctx) => drawStanchion(ctx, v));
  // Cajas (DEC-02): las variantes 1 de `counter` y `register`, la banderola de cada caja (1–6) y lo del pasillo.
  make(scene, 'prop-counter-1', TILE, TILE, drawGiftCounter);
  make(scene, 'prop-register-1', TILE, TILE, (ctx) => drawTillStation(ctx, false));
  make(scene, 'prop-register-2', TILE, TILE, (ctx) => drawTillStation(ctx, true));
  for (let v = 0; v < 6; v++) make(scene, `prop-till-banner-${v}`, TILE, TILE * 2, (ctx) => drawTillBanner(ctx, v + 1));
  make(scene, 'prop-kraft-bags', TILE, TILE * 2, drawKraftBags);
  make(scene, 'prop-gift-card-totem', TILE, TILE * 2, drawGiftCardTotem);
  // DEC-FIT-01 · material de fitness.
  for (let v = 0; v < 3; v++) make(scene, `tile-floor-laminate-${v}`, TILE, TILE, (ctx) => drawLaminate(ctx, v));
  for (let v = 0; v < 2; v++) make(scene, `prop-fit-partition-${v}`, TILE, TILE * 2, (ctx) => drawFitPartition(ctx, v));
  for (let v = 0; v < 4; v++) make(scene, `prop-fit-bike-${v}`, TILE, TILE * 2, (ctx) => drawFitBike(ctx, v));
  for (let v = 0; v < 2; v++) make(scene, `prop-fit-treadmill-${v}`, TILE * 2, TILE * 2, (ctx) => drawFitTreadmill(ctx, v));
  make(scene, 'prop-fit-oil-stand', TILE, TILE * 2, drawFitOilStand);
  make(scene, 'prop-fit-test-sign', TILE, TILE * 2, drawFitTestSign);
  make(scene, 'prop-fit-mat-box', TILE, TILE, drawFitMatBox);
  make(scene, 'prop-shop-basket', TILE, TILE, drawShopBasket);
  for (let v = 0; v < 2; v++) make(scene, `prop-fit-kit-shelf-${v}`, TILE * 2, TILE * 2, (ctx) => drawFitKitShelf(ctx, v));
  make(scene, 'prop-fit-rope-gondola', TILE * 2, TILE * 2, drawFitRopeGondola);
  // DEC-CYC-01 · ciclismo.
  make(scene, 'prop-cyc-podium', TILE * 3, TILE * 3, drawCycPodium);
  for (let v = 0; v < 3; v++) make(scene, `prop-cyc-plinth-${v}`, TILE, TILE, (ctx) => drawCycPlinth(ctx, v));
  for (let v = 0; v < 2; v++) make(scene, `prop-cyc-helmet-wall-${v}`, TILE * 2, TILE * 2, (ctx) => drawCycHelmetWall(ctx, v));
  for (let v = 0; v < 2; v++) make(scene, `prop-cyc-apparel-${v}`, TILE * 2, TILE * 2, (ctx) => drawCycApparel(ctx, v));
  for (let v = 0; v < 2; v++) make(scene, `prop-cyc-bike-deck-${v}`, TILE * 3, TILE * 2, (ctx) => drawCycBikeDeck(ctx, v));
  make(scene, 'prop-cyc-trainer', TILE * 2, TILE * 2, drawCycTrainer);
  make(scene, 'prop-cyc-tablet-stand', TILE, TILE * 2, drawCycTabletStand);
  make(scene, 'prop-cyc-glasses-tower', TILE, TILE * 2, drawCycGlassesTower);
  make(scene, 'prop-cyc-box-stack', TILE, TILE, drawCycBoxStack);
  // DEC-WKS-01 · taller de bicis.
  for (let v = 0; v < 3; v++) make(scene, `tile-floor-workshop-${v}`, TILE, TILE, (ctx) => drawWorkshopFloor(ctx, v));
  for (let v = 0; v < 3; v++) make(scene, `prop-wks-counter-${v}`, TILE, TILE * 2, (ctx) => drawWksCounter(ctx, v));
  make(scene, 'prop-wks-lectern', TILE, TILE * 2, drawWksLectern);
  for (let v = 0; v < 3; v++) make(scene, `prop-wks-partition-${v}`, TILE, TILE * 2, (ctx) => drawWksPartition(ctx, v));
  make(scene, 'prop-wks-stand', TILE, TILE * 2, drawWksStand);
  make(scene, 'prop-wks-bench', TILE * 2, TILE * 2, drawWksBench);
  make(scene, 'prop-wks-parts', TILE * 2, TILE * 2, drawWksParts);
  for (let v = 0; v < 2; v++) make(scene, `prop-wks-bike-rack-${v}`, TILE * 3, TILE * 2, (ctx) => drawWksBikeRack(ctx, v));
  make(scene, 'prop-wks-recycle', TILE * 2, TILE * 2, drawWksRecycle);
  make(scene, 'prop-wks-sign', TILE * 3, TILE * 2, drawWksSign);
  for (let v = 0; v < 3; v++) make(scene, `prop-caf-counter-${v}`, TILE, TILE * 2, (ctx) => drawCafCounter(ctx, v));
  make(scene, 'prop-caf-sign', TILE * 3, TILE * 2, drawCafSign);
  make(scene, 'prop-caf-panel', TILE, TILE * 2, drawCafPanel);
  make(scene, 'prop-caf-table', TILE, TILE, drawCafTable);
  make(scene, 'prop-caf-high-table', TILE, TILE * 2, drawCafHighTable);
  make(scene, 'prop-caf-welcome', TILE * 2, TILE * 2, drawCafWelcome);
}
