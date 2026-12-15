// FUN-02 · Colección (data/collection.ts, systems/Collection.ts) sobre el Rastro, la bolsa, el armario y Segunda Vuelta
// que ya existen: descubrir una pieza (sólo algunos domingos), comprarla, consultarla, conservarla tras guardar y
// revenderla con la regla de siempre. Falla si algo no se cumple.
import assert from 'node:assert/strict';
import { CATALOGS, getCatalog } from '../src/data/catalogs.ts';
import { COLLECTION } from '../src/data/collection.ts';
import { ITEMS } from '../src/data/items.ts';
import { getGarment, STORES } from '../src/data/retail.ts';
import { checkout } from '../src/systems/Commerce.ts';
import { collectionRows, VALUE_RULE } from '../src/systems/Collection.ts';
import { ledgerFor, markSold, RARE_BY_VENDOR, rareStatus, weekStock } from '../src/systems/Rastro.ts';
import { resaleValue, sellGarment, sellItem } from '../src/systems/Retail.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const SUNDAYS = Array.from({ length: 52 }, (_, i) => 7 + 7 * i);
let blocks = 0;

// A · El catálogo: seis categorías, piezas que ya existen y se venden en un puesto del Rastro; las rarezas, en
// RARE_BY_VENDOR (salen según el domingo); nada de cajas de botín: precio fijo en su catálogo o tienda.
{
  assert.deepEqual([...new Set(COLLECTION.map((p) => p.category))].sort(), ['Cámaras', 'La ciudad', 'Libros', 'Relojes', 'Vinilos', 'Zapatillas']);
  assert.equal(new Set(COLLECTION.map((p) => p.id)).size, COLLECTION.length);
  for (const p of COLLECTION) {
    if (p.kind === 'item') {
      assert.ok(ITEMS.some((i) => i.id === p.id), `${p.id}: no es un objeto`);
      assert.ok(CATALOGS.some((c) => c.id.startsWith('rastro-') && c.products.some((x) => x.id === p.id && x.price > 0)), `${p.id}: no se vende en el Rastro`);
    } else {
      assert.ok(getGarment(p.id), `${p.id}: no es una prenda`);
      assert.ok(STORES.some((s) => s.id.startsWith('rastro-') && s.stock.some((x) => x.garment === p.id && x.price > 0)), `${p.id}: no se vende en el Rastro`);
    }
    const listed = Object.values(RARE_BY_VENDOR).flat().includes(p.id);
    assert.equal(listed, p.rare, `${p.id}: rare=${p.rare} pero RARE_BY_VENDOR dice ${listed}`);
    assert.ok(p.where.length > 0);
  }
  assert.match(VALUE_RULE, /40 %/);
  blocks++;
}

// B · Descubrir: una rareza sale unos domingos y otros no, y sólo en su puesto.
const WATCH = 'rastro-wristwatch';
const DAY = SUNDAYS.find((d) => weekStock('rastro-antiguedades', d).includes(WATCH))!;
{
  assert.ok(DAY, 'el reloj de pulsera no sale nunca');
  assert.ok(SUNDAYS.some((d) => !weekStock('rastro-antiguedades', d).includes(WATCH)), 'sale todos los domingos');
  assert.equal(rareStatus('rastro-antiguedades', WATCH, DAY, undefined, true), 'available');
  assert.equal(rareStatus('rastro-antiguedades', WATCH, DAY, undefined, false), 'hidden', 'fuera del puesto, nada');
  for (const id of ['rastro-tram-plate', 'rastro-metro-ticket']) assert.ok(SUNDAYS.some((d) => weekStock('rastro-antiguedades', d).includes(id)), `${id}: no sale nunca`);
  blocks++;
}

// C · Comprar, consultar, conservar tras guardar y revender.
{
  const cat = getCatalog('rastro-antiguedades');
  const price = cat.products.find((p) => p.id === WATCH)!.price;
  const bought = checkout({ money: 200, inventory: {}, cards: {} }, cat, WATCH, 1);
  assert.ok(bought.ok, 'no se compra');
  const wallet = bought.wallet;
  // El tique, como lo apunta Menus al comprar en el Rastro.
  const paidItems = { [WATCH]: [price] };
  const ledger = markSold(undefined, DAY, WATCH);
  assert.equal(rareStatus('rastro-antiguedades', WATCH, DAY, ledger, true), 'sold', 'comprada, no vuelve esa jornada');

  const view = (inv: Record<string, number>, tiques: Record<string, number[]>, wardrobe: string[] = [], paid: Record<string, number> = {}) =>
    collectionRows({ inventory: inv, paidItems: tiques, wardrobe, paid });
  const before = view({}, {}).find((r) => r.piece.id === WATCH)!;
  assert.equal(before.owned, false, 'control: antes de comprar no la tienes');
  const row = view(wallet.inventory, paidItems).find((r) => r.piece.id === WATCH)!;
  assert.equal(row.owned, true);
  assert.equal(row.paid, price);
  assert.equal(row.resale, resaleValue(price), 'la reventa es la regla de siempre (40 % de lo pagado, con tope)');
  assert.equal(row.resale, 28);

  // Guardar y cargar: bolsa, tiques y jornada del Rastro vuelven igual; la colección también.
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), money: wallet.money, inventory: wallet.inventory, paidItems, rastro: ledger }));
  const back = save.load()!;
  assert.deepEqual(view(back.inventory, back.paidItems ?? {}), view(wallet.inventory, paidItems), 'tras cargar, la colección cambia');
  assert.equal(rareStatus('rastro-antiguedades', WATCH, DAY, ledgerFor(back.rastro, DAY), true), 'sold');

  // Revender en Segunda Vuelta: cobra lo que la colección decía y la pieza deja de estar.
  const sale = sellItem({ money: back.money, inventory: back.inventory, cards: back.cards }, back.paidItems ?? {}, 'vuelta', WATCH);
  assert.ok(sale.ok, sale.ok ? '' : sale.message);
  assert.equal(sale.amount, row.resale);
  assert.equal(view(sale.wallet.inventory, sale.paidItems).find((r) => r.piece.id === WATCH)!.owned, false);
  assert.equal(rareStatus('rastro-antiguedades', WATCH, DAY, ledger, true), 'sold', 'revenderla no la devuelve al puesto');
  // Sin tique (regalada o de una partida antigua): la tienes, pero no la compran.
  const gift = view({ [WATCH]: 1 }, {}).find((r) => r.piece.id === WATCH)!;
  assert.equal(gift.owned, true);
  assert.equal(gift.paid, undefined);
  assert.equal(gift.resale, 0);
  blocks++;
}

// D · Las zapatillas de edición limitada: en el armario, con su tique; se revenden como cualquier prenda.
{
  const SHOE = 'zapatilla-edicion';
  const row = collectionRows({ inventory: {}, paidItems: {}, wardrobe: [SHOE], paid: { [SHOE]: 60 } }).find((r) => r.piece.id === SHOE)!;
  assert.equal(row.owned, true);
  assert.equal(row.resale, resaleValue(60));
  const vuelta = STORES.find((s) => s.buysBack)!;
  const sold = sellGarment({ money: 0, inventory: {}, cards: {} }, [SHOE], createInitialState().appearance, { [SHOE]: 60 }, vuelta.id, SHOE);
  assert.ok(sold.ok, sold.message);
  assert.equal(sold.amount, row.resale);
  assert.equal(collectionRows({ inventory: {}, paidItems: {}, wardrobe: [...sold.wardrobe], paid: sold.paid }).find((r) => r.piece.id === SHOE)!.owned, false);
  blocks++;
}

console.log(`check-collection: OK (${blocks} bloques, ${COLLECTION.length} piezas)`);
