// FUN-07 · Conjuntos guardados y lo que comenta la gente (systems/Outfits) sobre la ropa de siempre (data/retail.ts,
// systems/Retail, world/HumanArt). Falla si guardar, ponerse, cambiar de conjunto, el dibujo en movimiento con cualquier
// cuerpo, los comentarios o el guardado no se cumplen.
import assert from 'node:assert/strict';
import type { Appearance } from '../src/data/appearance.ts';
import { GARMENTS, getGarment, STORES } from '../src/data/retail.ts';
import { withAppearance } from '../src/systems/Appearance.ts';
import type { Wallet } from '../src/systems/Commerce.ts';
import { applyOutfit, emptyOutfits, lookKey, lookOf, lookRemark, OUTFIT_STYLES, parseOutfits, REMARK_GAP, saveOutfit, wornStyle, type OutfitState } from '../src/systems/Outfits.ts';
import { buyGarment } from '../src/systems/Retail.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import type { Facing } from '../src/types/game.ts';
import { drawHuman, type HumanColors, type Pose } from '../src/world/HumanArt.ts';
import type { Ctx } from '../src/world/paint.ts';

const W = 16;
const H = 24;
const BASE: HumanColors = { cloth: '#c9743f', clothDark: '#9d5730', trousers: '#3c4152', shoes: '#23262f', hair: '#2a2430', skin: '#e3b692' };

/** Contexto falso 16 × 24 RGBA (el de scripts/check-avatar.ts): se prueba el dibujo de world/HumanArt. */
function render(facing: Facing, colors: HumanColors, pose: Pose): string {
  const data = new Uint8ClampedArray(W * H * 4);
  let t = { tx: 0, ty: 0, sx: 1, sy: 1 };
  const stack: (typeof t)[] = [];
  let fill = '#000000';
  const paint = (x: number, y: number, w: number, h: number, rgba: readonly number[] | null): void => {
    const [ax, bx] = [t.tx + t.sx * x, t.tx + t.sx * (x + w)];
    const [ay, by] = [t.ty + t.sy * y, t.ty + t.sy * (y + h)];
    for (let py = Math.min(ay, by); py < Math.max(ay, by); py++) {
      for (let px = Math.min(ax, bx); px < Math.max(ax, bx); px++) if (px >= 0 && py >= 0 && px < W && py < H) data.set(rgba ?? [0, 0, 0, 0], (py * W + px) * 4);
    }
  };
  const rgba = (hex: string): number[] => {
    const n = Number.parseInt(hex.slice(1, 7), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 255];
  };
  const ctx = {
    canvas: { width: W, height: H },
    get fillStyle(): string { return fill; },
    set fillStyle(v: string) { fill = v; },
    fillRect: (x: number, y: number, w: number, h: number): void => paint(x, y, w, h, rgba(fill)),
    clearRect: (x: number, y: number, w: number, h: number): void => paint(x, y, w, h, null),
    save: (): void => void stack.push({ ...t }),
    restore: (): void => { t = stack.pop()!; },
    translate: (x: number, y: number): void => { t.tx += t.sx * x; t.ty += t.sy * y; },
    scale: (x: number, y: number): void => { t.sx *= x; t.sy *= y; },
    getImageData: (_x: number, _y: number, width: number, height: number) => ({ data: data.slice(), width, height }),
    putImageData: (img: { data: Uint8ClampedArray }): void => data.set(img.data),
  };
  drawHuman(ctx as unknown as Ctx, facing, pose, colors);
  return Buffer.from(data).toString('base64');
}

const pick = (slot: string, n = 0) => GARMENTS.filter((g) => g.slot === slot)[n].id;
let blocks = 0;

// A · Guardar y ponerse: cada etiqueta la elige el jugador; ponerse un conjunto deja cada hueco como se guardó (lo de
// siempre incluido), no toca pelo ni tatuajes, y lo que ya no tienes no se pone.
const sport: Appearance = { hair: 'buzz', top: pick('top', 0), bottom: pick('bottom', 1), shoes: pick('shoes', 0), cap: pick('cap') };
const night: Appearance = { hair: 'buzz', top: pick('top', 3), bottom: pick('bottom', 0), shoes: pick('shoes', 1), glasses: pick('glasses') };
const wardrobe = [sport.top!, sport.bottom!, sport.shoes!, sport.cap!, night.top!, night.bottom!, night.shoes!, night.glasses!];
{
  let s = saveOutfit(emptyOutfits(), 'deportivo', sport);
  s = saveOutfit(s, 'noche', night);
  assert.equal(wornStyle(s, sport), 'deportivo');
  assert.equal(wornStyle(s, { ...sport, cap: undefined }), undefined, 'otro conjunto cuenta como el guardado');
  const on = applyOutfit({ ...sport, tattoos: [], skin: 'x' }, s.saved.noche!, wardrobe);
  assert.deepEqual(lookOf(on.appearance), lookOf(night), 'cambiar de conjunto no deja cada hueco como se guardó');
  assert.equal(on.appearance.cap, undefined, 'la gorra del otro conjunto se queda puesta');
  assert.equal(on.appearance.hair, 'buzz');
  assert.equal(on.appearance.skin, 'x', 'ponerse un conjunto cambia el cuerpo');
  assert.deepEqual(on.missing, []);
  const sold = applyOutfit(sport, s.saved.noche!, wardrobe.filter((g) => g !== night.top));
  assert.deepEqual(sold.missing, [night.top], 'lo vendido se pone igual');
  assert.equal(sold.appearance.top, sport.top, 'lo vendido deja el hueco vacío en vez de como estaba');
  // Guardar con la misma etiqueta sustituye.
  assert.equal(lookKey(saveOutfit(s, 'deportivo', night).saved.deportivo!), lookKey(lookOf(night)));
  assert.deepEqual(Object.keys(OUTFIT_STYLES), ['casual', 'deportivo', 'formal', 'noche']);
  blocks++;
}

// B · Se ven distintos, no sólo por el nombre: dos conjuntos dan otro dibujo en las cuatro direcciones, parado y andando,
// con cualquier cuerpo y pelo (CHAR-02: nada ata cuerpo y género).
{
  const bodies: Partial<HumanColors>[] = [{ build: 'average', hairStyle: 'buzz' }, { build: 'curvy', hairStyle: 'long' }, { build: 'muscular', hairStyle: 'short' }, { build: 'thin', hairStyle: 'bun' }] as never;
  let frames = 0;
  for (const body of bodies) {
    for (const facing of ['down', 'up', 'left', 'right'] as const) {
      for (const pose of [0, 1, 2, 3] as Pose[]) {
        const a = render(facing, { ...withAppearance(BASE, sport), ...body }, pose);
        const b = render(facing, { ...withAppearance(BASE, night), ...body }, pose);
        assert.notEqual(a, b, `${body.build}/${facing}/pose ${pose}: los dos conjuntos se dibujan igual`);
        frames++;
      }
    }
  }
  // Cada prenda que se vende cambia el dibujo respecto a lo de siempre (en alguna dirección).
  for (const g of GARMENTS.filter((x) => x.slot)) {
    const changed = (['down', 'up', 'left', 'right'] as const).some((f) => render(f, withAppearance(BASE, { [g.slot!]: g.id }), 0) !== render(f, BASE, 0));
    assert.ok(changed, `${g.id}: no se distingue de la ropa de siempre`);
  }
  console.log(`  dibujo: ${frames} fotogramas con dos conjuntos distintos; ${GARMENTS.filter((x) => x.slot).length} prendas visibles`);
  blocks++;
}

// C · Comprar y luego guardarlo como conjunto: la compra es la de siempre (systems/Retail.buyGarment, una vez).
{
  const wallet: Wallet = { money: 200, inventory: {}, cards: {} };
  const g = getGarment(pick('top', 2));
  const store = STORES.find((x) => x.stock.some((l) => l.garment === g.id))?.id ?? '';
  assert.ok(store, `${g.id}: ninguna tienda la vende`);
  const r = buyGarment(wallet, [], {}, store, g.id);
  assert.ok(r.ok && r.wardrobe.includes(g.id) && r.appearance.top === g.id, 'comprar no la pone');
  const s = saveOutfit(emptyOutfits(), 'casual', r.appearance);
  assert.equal(applyOutfit({}, s.saved.casual!, r.wardrobe).appearance.top, g.id);
  blocks++;
}

// D · Lo que dice la gente: sólo si te vio antes con otra cosa; una vez por cambio y no más de una cada REMARK_GAP días;
// por tu etiqueta si el sitio le pega, si no sólo el cambio; nunca mira el precio.
{
  const ctx = (day: number, place: 'gym' | 'street' | 'nightlife' = 'gym', hour = 18) => ({ day, place, hour });
  let s: OutfitState = saveOutfit(emptyOutfits(), 'deportivo', sport);
  let r = lookRemark(s, 'sara', night, ctx(1));
  assert.equal(r.line, undefined, 'la primera vez no sabe qué llevabas antes');
  s = r.state;
  r = lookRemark(s, 'sara', night, ctx(5));
  assert.equal(r.line, undefined, 'comenta lo mismo que ya vio');
  r = lookRemark(s, 'sara', sport, ctx(5));
  assert.ok(r.line && /entrenar|sudar/.test(r.line), `en el gimnasio con el deportivo: «${r.line}»`);
  s = r.state;
  const again = lookRemark(s, 'sara', night, ctx(6));
  assert.equal(again.line, undefined, 'comenta otra vez antes de REMARK_GAP días');
  const later = lookRemark(again.state, 'sara', sport, ctx(6 + REMARK_GAP));
  assert.ok(later.line, 'pasados los días, un cambio se comenta');
  const street = lookRemark(s, 'ada', sport, ctx(1, 'street'));
  const street2 = lookRemark(street.state, 'ada', night, ctx(9, 'street', 12));
  assert.ok(street2.line && !/entrenar|sudar|salir|adónde vas/.test(street2.line), `sin etiqueta que pegue, sólo el cambio: «${street2.line}»`);
  // El precio no entra (lookRemark sólo recibe la ropa, el sitio, la hora y el día) y no hay efecto en la relación: sólo una frase.
  assert.deepEqual(Object.keys(later).sort(), ['line', 'state']);
  blocks++;
}

// E · Guardar y cargar: los conjuntos y lo visto vuelven igual; lo roto no tumba la partida; sin conjuntos, sin clave.
{
  const s = lookRemark(saveOutfit(saveOutfit(emptyOutfits(), 'formal', night), 'casual', {}), 'sara', sport, { day: 3, place: 'street', hour: 10 }).state;
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), outfits: s }));
  assert.deepEqual(save.load()!.outfits, s);
  assert.deepEqual(parseOutfits('roto'), emptyOutfits());
  assert.deepEqual(parseOutfits({ saved: { formal: { top: 3, bottom: 'x' }, raro: {} }, seen: { a: { key: 1 } } }), { v: 1, saved: { formal: { bottom: 'x' } }, seen: {} });
  assert.equal('outfits' in createInitialState(), false, 'partida nueva con la clave');
  blocks++;
}

console.log(`check-outfits: OK (${blocks} bloques)`);
