// BICI-02 · la bici propia: compra en Decathlon, aparcamiento junto a casa, aparcar donde te bajas, guardado, mudanza y
// bicis de reparto independientes. `node scripts/check-bici-propia.ts`.
import assert from 'node:assert/strict';
import { SAVE_VERSION } from '../src/config/constants.ts';
import { PLAYER_BIKE_MODELS } from '../src/data/bikes.ts';
import { getCatalog } from '../src/data/catalogs.ts';
import { HOMES } from '../src/data/housing.ts';
import { DECATHLON_STORE } from '../src/data/decathlon.ts';
import { purchase } from '../src/systems/Commerce.ts';
import {
  PLAYER_BIKE_ID, dismount, ensurePlayerBike, lendCompanyBike, mount, onFoot, parkPlayerBike, parseBikes, playerBike, returnCompanyBike, tick,
  type BikesState, type RideState,
} from '../src/systems/Cycling.ts';
import { CYCLING } from '../src/config/cycling.ts';
import { bikeParking, homeDoor, move } from '../src/systems/Housing.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { createInitialState, inspectRaw } from '../src/systems/SaveSystem.ts';
import { TILE } from '../src/config/constants.ts';

const empty: BikesState = { v: 1, list: [] };
const tileOf = (s: { x: number; y: number }) => ({ tx: Math.floor(s.x / TILE), ty: Math.floor((s.y - 1) / TILE) });

// 1 · Decathlon la vende (mostrador en la sección de ciclismo), con modelo y color; una por persona.
const catalog = getCatalog('decathlon-bicis');
assert.equal(catalog.products.length, PLAYER_BIKE_MODELS.length);
assert.ok((DECATHLON_STORE.terminals ?? []).some((t) => t.catalog === 'decathlon-bicis'), 'Decathlon no tiene dónde comprar la bici');
const road = catalog.products.find((p) => p.bike?.frame === 'road')!;
assert.ok(road && 'item' in road.effect && road.effect.item === 'bike', 'la bici de Decathlon no es la bici propia');
const wallet = { money: 500, inventory: {}, cards: {} };
const first = purchase(wallet, road);
assert.ok(first.ok, `no se compra: ${first.message}`);
const second = purchase(first.wallet, catalog.products[0]);
assert.equal(second.ok, false, 'se pueden comprar dos bicis');

// 2 · Aparece aparcada junto a la casa de ahora (nunca en Decathlon), con el modelo y el color comprados; sin duplicados.
const h0 = createInitialState().housing!;
const spot = bikeParking(h0);
assert.equal(spot.location, homeDoor(h0).location, 'la bici no está en la calle de casa');
assert.notEqual(spot.location, DECATHLON_STORE.id);
const bought = ensurePlayerBike(empty, true, spot, road.bike);
const bike = playerBike(bought)!;
assert.deepEqual({ frame: bike.frame, color: bike.color, x: bike.x, y: bike.y, location: bike.location, status: bike.status }, { frame: 'road', color: road.bike!.color, x: spot.x, y: spot.y, location: spot.location, status: 'parked' });
assert.equal(ensurePlayerBike(bought, true, { ...spot, x: 0 }, catalog.products[0].bike), bought, 'se crea una segunda bici');
// Sin modelo (Taller Biciclo, partidas de antes): la urbana de siempre.
assert.equal(playerBike(ensurePlayerBike(empty, true, spot))!.frame, 'city');

// 3 · El sitio de aparcar de cada vivienda: transitable, en su calle y sin pegarse a ninguna puerta.
for (const home of HOMES) {
  const h = { home: home.id, owned: [] };
  const at = bikeParking(h);
  const loc = getLocation(at.location);
  const t = tileOf(at);
  assert.ok(isWalkable(loc, t.tx, t.ty), `${home.id}: aparca en un tile sólido (${t.tx},${t.ty})`);
  assert.ok(!loc.portals.some((p) => Math.abs(p.tx - t.tx) <= 1 && Math.abs(p.ty - t.ty) <= 1), `${home.id}: aparca pegada a una puerta`);
}

// 4 · Montar, andar y bajarse: se queda exactamente donde te bajas.
{
  let ride: RideState = onFoot();
  const m = mount(ride, bike, 0);
  assert.ok(m.ok);
  ride = tick(m.ride, CYCLING.MOUNT_MS);
  const at = { location: 'district', x: 1234.5, y: 678, facing: 'left' as const };
  const d = dismount({ ...ride, speed: 0 }, m.bike, at, 5000);
  assert.ok(d.ok);
  assert.deepEqual({ x: d.bike.x, y: d.bike.y, location: d.bike.location, facing: d.bike.facing, status: d.bike.status }, { ...at, status: 'parked' });
}

// 5 · Guardar y cargar: propiedad, modelo, color y sitio vuelven igual (también por el guardado completo).
{
  const parked = { v: 1 as const, list: bought.list.map((b) => ({ ...b, x: 999, y: 444, location: 'district' })) };
  assert.deepEqual(parseBikes(JSON.parse(JSON.stringify(parked))), parked);
  const r = inspectRaw(JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: { ...createInitialState(), bikes: parked } }));
  assert.ok(r.status === 'ok');
  assert.deepEqual(r.state.bikes, parked, 'la bici no sobrevive al guardado');
}

// 6 · Mudarse: la bici aparcada va al sitio de la casa nueva; montada no se toca. Las de reparto no se mueven.
{
  const to = HOMES.find((x) => x.id !== h0.home && x.move)!;
  const moved = move(h0, to.id, 10_000, 10_000, false);
  assert.ok(moved.ok, `no se puede probar la mudanza: ${moved.message}`);
  const company = lendCompanyBike(bought, 'company-1', { location: 'campo-alto', x: 10, y: 20, facing: 'up' }, 'road', 0x2b2d33);
  const after = parkPlayerBike(company, bikeParking(moved.housing));
  const mine = playerBike(after)!;
  const target = bikeParking(moved.housing);
  assert.deepEqual({ location: mine.location, x: mine.x, y: mine.y }, { location: target.location, x: target.x, y: target.y }, 'la bici no se muda');
  assert.deepEqual(after.list.find((b) => b.id === 'company-1'), company.list.find((b) => b.id === 'company-1'), 'la bici de reparto se mueve');
  const ridden = { v: 1 as const, list: bought.list.map((b) => ({ ...b, status: 'ridden' as const })) };
  assert.equal(parkPlayerBike(ridden, target), ridden, 'una bici montada se teletransporta al mudarse');
  // Devolver la de reparto no toca la tuya; y la tuya sigue siendo una sola.
  const back = returnCompanyBike(after, 'company-1');
  assert.ok(playerBike(back) && back.list.filter((b) => b.owner === 'player').length === 1 && back.list.every((b) => b.id !== 'company-1' || b.status === 'returned'));
  assert.equal(after.list.filter((b) => b.id === PLAYER_BIKE_ID).length, 1);
}

console.log('check-bici-propia: OK (Decathlon, aparcar en casa, bajarse, guardado, mudanza, reparto aparte)');
