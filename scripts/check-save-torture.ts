// Guardar y cargar a la fuerza (systems/SaveSystem.ts) con los mismos datos y sistemas que el juego: `npm run check`.
// Doce situaciones (calle, interior, compra, metro, noche, lluvia, relaciones, personaje en otro sitio, tras una
// actividad, con un suceso en marcha, guardar→cargar→guardar y partidas viejas o tocadas). Tras cargar: mismo
// dinero, objetos, sitio y reloj; posición pisable (ni pared ni vía); interiores con salida; personajes con nombre
// una vez y en su sitio; locales sin gente repetida; sucesos sin estado a medias. Falla si algo no vuelve igual.
import assert from 'node:assert/strict';
import { SAVE_KEY, SAVE_VERSION, TILE } from '../src/config/constants.ts';
import { getCatalog } from '../src/data/catalogs.ts';
import { getActivity } from '../src/data/activities.ts';
import { CHARACTERS } from '../src/data/characters.ts';
import { GARMENTS } from '../src/data/retail.ts';
import { getItem } from '../src/data/items.ts';
import { STREET_EVENTS } from '../src/data/streetEvents.ts';
import { ALLEY_SPOTS } from '../src/data/alleyDeals.ts';
import { createInitialState, inspectRaw, restore, SaveSystem, UNREADABLE_KEY, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { placeInfo } from '../src/systems/Places.ts';
import { purchase, payFare } from '../src/systems/Commerce.ts';
import { perform } from '../src/systems/Activities.ts';
import { whereabouts } from '../src/systems/Characters.ts';
import { weatherAt } from '../src/systems/Weather.ts';
import { Crowd, profileFor } from '../src/systems/Crowd.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { StreetEvent } from '../src/systems/StreetEvents.ts';
import { AlleyDeal } from '../src/systems/AlleyDeals.ts';
import type { GameStateData } from '../src/types/game.ts';
import { JOBS } from '../src/data/jobs.ts';
import { hire, openShift } from '../src/systems/Jobs.ts';
import { DISTRICT_IDENTITIES } from '../src/data/districtIdentity.ts';
import { LEAGUES } from '../src/data/campoAltoLeague.ts';
import { ITEMS } from '../src/data/items.ts';
import { PLAYER_STALL } from '../src/data/playerStall.ts';
import { RARE_BY_VENDOR } from '../src/systems/Rastro.ts';
import { createSocialProfile } from '../src/systems/Social.ts';
import { coworkerPairs, edgeIdOf } from '../src/systems/SocialGraph.ts';
import { MATES } from '../src/data/roommate.ts';
import { HOMES } from '../src/data/housing.ts';
import { BILLS } from '../src/data/household.ts';
import { DELIVERIES } from '../src/data/deliveries.ts';
import { startHousehold, sync } from '../src/systems/Household.ts';
import { recordIncident, restoreIncidents } from '../src/systems/Police.ts';

const store = new Map<string, string>();
const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
const save = new SaveSystem(storage);
const abs = (s: GameStateData): number => (s.day - 1) * 1440 + s.hour * 60 + s.minute;
const tileOf = (s: GameStateData): { tx: number; ty: number } => ({ tx: Math.floor(s.position.x / TILE), ty: Math.floor((s.position.y - 1) / TILE) });
const at = (base: GameStateData, locationId: string, spawn: string, patch: Partial<GameStateData> = {}): GameStateData => {
  const s = getLocation(locationId).spawns[spawn];
  assert.ok(s, `${locationId} sin spawn ${spawn}`);
  return { ...base, locationId, position: { x: s.tx * TILE + TILE / 2, y: s.ty * TILE + TILE }, facing: s.facing, ...patch };
};
const PLACES_WITH_ROOMS = ['cafe', 'gym', 'restaurant', 'supermarket', 'clothing-store', 'club', 'barber'];
const placeOfInterior = (locationId: string): string | undefined => PLACES_WITH_ROOMS.find((p) => placeInfo(p)?.interior === locationId);

/** Lo que tiene que cumplir cualquier partida cargada, sea de donde sea. */
function valid(label: string, s: GameStateData): void {
  const loc = getLocation(s.locationId);
  const t = tileOf(s);
  assert.ok(isWalkable(loc, t.tx, t.ty), `${label}: aparece dentro de algo en ${s.locationId} ${t.tx},${t.ty}`);
  if (loc.metro) assert.ok(t.ty >= loc.metro.edgeRow, `${label}: aparece en la vía`);
  if (loc.kind === 'interior') assert.ok(loc.portals.some((p) => !p.train && getLocation(p.to.location).spawns[p.to.spawn]), `${label}: interior sin salida válida`);
  assert.ok(s.energy >= 0 && s.energy <= 100, `${label}: energía ${s.energy}`);
  assert.ok(s.day >= 1 && s.hour >= 0 && s.hour < 24 && s.minute >= 0 && s.minute < 60, `${label}: reloj ${s.day} ${s.hour}:${s.minute}`);
  // Personajes con nombre: salen del reloj, uno por personaje, siempre en un sitio que existe.
  const ids = CHARACTERS.map((c) => c.npc);
  assert.equal(new Set(ids).size, ids.length, `${label}: personaje con nombre repetido`);
  for (const c of CHARACTERS) assert.ok(getLocation(whereabouts(c, abs(s)).location), `${label}: ${c.npc} en un sitio que no existe`);
  // El local donde se carga: la gente que sale no se repite (un puesto, una persona).
  const place = placeOfInterior(s.locationId);
  const profile = place && profileFor(place);
  if (place && profile) {
    const crowd = new Crowd(loc, placeInfo(place)!, profile, seededRng(abs(s)));
    crowd.populate({ day: s.day, hour: s.hour, minute: s.minute }, t);
    assert.equal(new Set(crowd.agents.map((a) => a.id)).size, crowd.agents.length, `${label}: gente repetida en ${place}`);
    const named = crowd.agents.filter((a) => a.npc).map((a) => a.npc);
    assert.equal(new Set(named).size, named.length, `${label}: personal con nombre repetido en ${place}`);
  }
}

/** Guardar → cargar → comprobar → guardar otra vez → cargar: lo mismo las dos veces. */
function roundtrip(label: string, before: GameStateData): GameStateData {
  assert.ok(save.save(before), `${label}: no guarda`);
  const after = restore(save.load());
  for (const k of ['money', 'energy', 'day', 'hour', 'minute', 'locationId', 'facing'] as const) assert.equal(after[k], before[k], `${label}: ${k} cambia al cargar`);
  assert.deepEqual(after.position, before.position, `${label}: la posición cambia al cargar`);
  for (const k of ['inventory', 'cards', 'appearance', 'wardrobe', 'fitness', 'events', 'social'] as const) assert.deepEqual(after[k], before[k], `${label}: ${k} cambia al cargar`);
  valid(label, after);
  save.save(after);
  assert.deepEqual(restore(save.load()), after, `${label}: guardar→cargar→guardar no es estable`);
  return after;
}

const base = createInitialState();
const results: string[] = [];
const ok = (label: string): number => results.push(label);

// 1. Calle, quieto.
roundtrip('1 calle', base);
ok('calle');

// 2. Dentro de un local.
const cafe = placeInfo('cafe')!.interior!;
roundtrip('2 interior', at(base, cafe, Object.keys(getLocation(cafe).spawns)[0]));
ok('interior');

// 3. Tras comprar.
const product = getCatalog('cafe-counter').products[0];
const bought = purchase({ money: 50, inventory: {}, cards: {} }, product);
assert.ok(bought.ok);
roundtrip('3 compra', { ...base, ...bought.wallet });
ok(`compra (${product.id}, €${bought.wallet.money})`);

// 4. Tras viajar en metro: en el andén de llegada, con la tarjeta pagada y el viaje contado.
const paid = payFare({ money: 20, inventory: {}, cards: { transport: 10 } }, 'transport', 1.5);
assert.ok(paid.ok);
const rode = roundtrip('4 metro', at({ ...base, ...paid.wallet, events: { ...base.events, rides: 3, lastEventRide: 2 } }, 'ribera-station', 'train'));
ok(`metro (tarjeta €${rode.cards.transport})`);

// 5. De noche.
roundtrip('5 noche', { ...base, day: 6, hour: 2, minute: 40 });
ok('noche');

// 6. Con lluvia (el tiempo sale del día: tras cargar llueve igual).
let rainy = { day: 1, hour: 0 };
outer: for (let d = 1; d < 60; d++) {
  for (let h = 0; h < 24; h++) {
    if (weatherAt(d, h).rain > 0.55) {
      rainy = { day: d, hour: h };
      break outer;
    }
  }
}
const wet = roundtrip('6 lluvia', { ...base, day: rainy.day, hour: rainy.hour, minute: 15 });
assert.deepEqual(weatherAt(wet.day, wet.hour + wet.minute / 60), weatherAt(rainy.day, rainy.hour + 0.25), 'la lluvia no es la misma tras cargar');
ok(`lluvia (día ${rainy.day} ${rainy.hour} h)`);

// 7. Relaciones y lo que se ha hablado/elegido; aspecto y ropa.
const top = GARMENTS.find((g) => g.slot === 'top')!;
roundtrip('7 relaciones', {
  ...base,
  events: {
    ...base.events,
    importantNPCsMet: { sara: { name: 'Sara', firstDay: 2, lastDay: 5, encounters: 3, affinity: 2 } },
    choicesMade: [{ day: 5, event: 'metro-musician', choice: 'tip' }],
    eventFlags: { 'met-sara': 2 },
    eventsSeen: { 'metro-musician': [5] },
    eventCooldowns: { 'metro-musician': 9000 },
    scheduled: [{ event: 'sara-again', from: 8000, until: 9000 }],
  },
  appearance: { player: { hair: 'buzz', top: top.id } },
  wardrobe: [top.id],
});
ok('relaciones y aspecto');

// 8. Un personaje con nombre que a esa hora está en otro sitio: vuelve a estar ahí (sale del reloj) y una sola vez.
const who = CHARACTERS[0];
let moved = base;
for (let m = 8 * 60; m < 22 * 60; m += 15) {
  const s = { ...base, day: 3, hour: Math.floor(m / 60), minute: m % 60 };
  if (whereabouts(who, abs(s)).location !== whereabouts(who, abs(base)).location) {
    moved = s;
    break;
  }
}
const before8 = whereabouts(who, abs(moved));
const after8 = roundtrip('8 personaje', moved);
assert.deepEqual(whereabouts(who, abs(after8)), before8, `${who.npc} no está donde estaba tras cargar`);
ok(`personaje ${who.npc} en ${before8.location}`);

// 9. Justo tras una actividad con tiempo (dormir): reloj, energía y dinero tal cual quedaron.
const sleep = perform(getActivity('sleep'));
const t9 = abs(base) + sleep.minutes;
const homeSpawn = Object.keys(getLocation('home').spawns)[0];
roundtrip('9 actividad', at({ ...base, day: Math.floor(t9 / 1440) + 1, hour: Math.floor((t9 % 1440) / 60), minute: t9 % 60, energy: Math.min(100, base.energy + sleep.energy), money: base.money + sleep.money }, 'home', homeSpawn));
ok(`tras dormir (+${sleep.minutes} min)`);

// 10. Con un suceso en marcha: la pelea sale del reloj (vuelve igual); el trapicheo cortado empieza limpio (pasajero).
const fight = STREET_EVENTS[0];
let ev = new StreetEvent(fight, getLocation(fight.location));
let d10 = 10;
while (!ev.night(d10).happens) d10++;
const t10 = ev.night(d10).fightAt + 2;
const s10 = { ...base, day: Math.floor(t10 / 1440) + 1, hour: Math.floor((t10 % 1440) / 60), minute: Math.floor(t10 % 60) };
const life = ev.lifecycle(abs(s10));
assert.equal(life.lifecycle, 'ACTIVE', 'la pelea no está en marcha a esa hora');
const spot = ALLEY_SPOTS[0];
const deal = new AlleyDeal(spot, getLocation(spot.location));
deal.devForce(abs(s10));
deal.interrupt(abs(s10) + 20, 'player');
const after10 = roundtrip('10 suceso', s10);
// "Recarga": el estado de módulo de los sucesos es de la sesión; se simula una sesión nueva.
deal.devReset();
ev.devReset();
ev = new StreetEvent(fight, getLocation(fight.location));
const relife = ev.lifecycle(abs(after10));
assert.equal(relife.lifecycle, 'ACTIVE', 'la pelea no vuelve igual tras cargar');
assert.deepEqual(relife.participants, life.participants, 'la pelea vuelve con otra gente');
const alleyAfter = new AlleyDeal(spot, getLocation(spot.location)).lifecycle(abs(after10) + 21);
assert.ok(!alleyAfter.forced && alleyAfter.lifecycle !== 'RESOLUTION', `el trapicheo vuelve a medias: ${alleyAfter.lifecycle}`);
assert.equal(new Set(alleyAfter.participants.map((p) => p.id)).size, alleyAfter.participants.length);
ok('suceso en marcha (pelea igual, trapicheo limpio)');

// 11. Guardar → cargar → guardar → cargar, varias veces: el texto guardado de la partida no cambia.
save.save(rode);
const first = JSON.parse(store.get(SAVE_KEY)!).state;
for (let i = 0; i < 5; i++) save.save(restore(save.load()));
assert.deepEqual(JSON.parse(store.get(SAVE_KEY)!).state, first, 'la partida deriva al guardar y cargar seguido');
ok('guardar→cargar ×5 estable');

// 12. Partidas viejas, incompletas o tocadas: se cargan con valores seguros; las ilegibles se apartan, no se pisan.
const file = (state: unknown, version: unknown = SAVE_VERSION): void => void store.set(SAVE_KEY, JSON.stringify({ version, savedAt: 0, state }));
// Sin campo de versión (partidas de antes de versionar): se leen como la 1.
store.set(SAVE_KEY, JSON.stringify({ savedAt: 0, state: { ...base, money: 77 } }));
assert.equal(restore(save.load()).money, 77, 'sin versión no carga');
file({ money: 12, day: 4, hour: 9, minute: 5 });
const minimal = restore(save.load());
assert.equal(minimal.money, 12);
assert.equal(minimal.locationId, base.locationId);
assert.deepEqual(minimal.inventory, {});
valid('12 mínima', minimal);
file({ ...base, money: 31, inventory: { water: 2 }, locationId: 'mapa-viejo' });
const renamed = restore(save.load());
assert.equal(renamed.money, 31, 'un sitio que ya no existe tira la partida');
assert.deepEqual(renamed.inventory, { water: 2 });
assert.equal(renamed.locationId, base.locationId);
valid('12 sitio renombrado', renamed);
const room = getLocation(cafe);
let solid = { tx: 0, ty: 0 };
for (let y = 1; y < room.ground.length - 1 && !solid.tx; y++) {
  for (let x = 1; x < room.ground[0].length - 1; x++) {
    if (!isWalkable(room, x, y) && isWalkable(room, x + 1, y)) {
      solid = { tx: x, ty: y };
      break;
    }
  }
}
file({ ...base, locationId: cafe, position: { x: solid.tx * TILE + 8, y: solid.ty * TILE + TILE } });
const nudged = restore(save.load());
valid('12 dentro de una pared', nudged);
const nt = tileOf(nudged);
assert.ok(Math.abs(nt.tx - solid.tx) + Math.abs(nt.ty - solid.ty) <= 3, `dentro de una pared: aparece lejos (${nt.tx},${nt.ty}) en vez de al lado de ${solid.tx},${solid.ty}`);
const station = getLocation('vallesco-station');
file({ ...base, locationId: station.id, position: { x: 12 * TILE + 8, y: station.metro!.trackRow * TILE + TILE } });
valid('12 en la vía', restore(save.load()));
file({ ...base, energy: 250, hour: 25, minute: 70, facing: 'norte', position: { x: null, y: 3 } });
const odd = restore(save.load());
assert.deepEqual([odd.energy, odd.day, odd.hour, odd.minute, odd.facing], [100, base.day + 1, 2, 10, 'down']);
valid('12 valores raros', odd);
// Ilegibles: JSON roto y versión más nueva. No cargan, pero se apartan antes de que el autoguardado pise la buena.
for (const raw of ['{roto', JSON.stringify({ version: SAVE_VERSION + 1, savedAt: 0, state: { ...base, money: 999 } })]) {
  store.delete(UNREADABLE_KEY);
  store.set(SAVE_KEY, raw);
  assert.equal(save.load(), null);
  assert.equal(store.get(UNREADABLE_KEY), raw, 'una partida ilegible no se aparta');
  assert.equal(store.get(SAVE_KEY), raw, 'cargar no toca la partida');
}
// AUD-003/AUD-004 (CV-08): un id que ya no existe no rompe la bolsa; nada imposible entra al cargar.
file({
  ...base, money: -50,
  inventory: { water: 2, 'tarta-retirada': 1, coffee: 2.5, bread: 0 }, cards: { transport: 4.567, 'bono-viejo': 3 },
  wardrobe: ['camiseta-raya'], appearance: { player: { top: 'camiseta-raya', bottom: 'vaquero-70' } },
  parish: { attended: [{ id: 'coro-7', day: 7, stay: 'full', minutes: 87 }, { id: 'coro-7', day: 7, stay: 'full', minutes: 87 }] },
});
const tampered = restore(save.load());
assert.equal(tampered.money, 0, 'dinero negativo al cargar');
assert.deepEqual(tampered.inventory, { water: 2, coffee: 2 }, 'objetos desconocidos, fraccionarios o vacíos en la bolsa');
assert.deepEqual(tampered.cards, { transport: 4.57 }, 'tarjetas desconocidas o con céntimos sueltos');
for (const id of [...Object.keys(tampered.inventory), ...Object.keys(tampered.cards)]) assert.doesNotThrow(() => getItem(id), `la bolsa no abre con ${id}`);
assert.deepEqual(tampered.appearance.player, { top: 'camiseta-raya' }, 'puesta una prenda que no está en el armario');
assert.equal(tampered.parish!.attended.length, 1, 'el mismo ensayo contado dos veces');
// EST-001: la tarjeta que se quedó a €0 tras la vuelta del estadio sigue en la bolsa (se recarga, no se compra otra).
file({ ...base, cards: { transport: 0 } });
assert.deepEqual(restore(save.load()).cards, { transport: 0 }, 'la tarjeta a €0 desaparece al cargar');
file({ ...base, money: 12.3456 });
assert.equal(restore(save.load()).money, 12.35, 'dinero con fracciones de céntimo');
ok('partidas viejas, mínimas, renombradas, en pared, en vía, con valores raros, rotas y futuras');

// SAVE-AUDIT-01 · A1: cada sección opcional con valores no triviales vuelve igual (la bici montada, aparcada).
const day13 = 4;
const abs13 = (day13 - 1) * 1440 + 10 * 60;
const decathlon = JOBS.find((j) => j.id === 'decathlon')!;
const worked = { ...hire(decathlon, 2), checked: 3, good: 1, streak: 1, shifts: { 3: { result: 'done' as const, score: 1, pay: 40 } } };
const zone = Object.keys(DISTRICT_IDENTITIES)[0];
const team = Object.values(LEAGUES)[0].teams[0];
const gift = ITEMS.find((i) => (PLAYER_STALL.kinds as readonly string[]).includes(i.kind))!.id;
const rare = Object.values(RARE_BY_VENDOR).flat()[0];
const pair = coworkerPairs()[0];
const bike = { id: 'b1', owner: 'player' as const, location: 'home', x: 40, y: 56, facing: 'left' as const, frame: 'city' as const, color: 3 };
const rich: GameStateData = {
  ...base, day: day13, hour: 10, minute: 0, money: 321.5,
  reputation: { [zone]: { zoneId: zone, value: 7, lastUpdated: 3, reasons: [{ id: 'witness:2', delta: 3, day: 3 }, { id: 'help-1', delta: 4, day: 2 }] } },
  social: { sara: { ...createSocialProfile(), friendship: 14, trust: 6, encounters: 3, contactExchanged: true, datesAccepted: 1 } },
  socialGraph: {
    v: 1, lastTickDay: 3,
    edges: [{ edgeId: edgeIdOf(pair.a, pair.b), npcA: [pair.a, pair.b].sort()[0], npcB: [pair.a, pair.b].sort()[1], type: 'friend', weight: 40, lastChangedAt: 3, originEventIds: ['g1'] }],
    events: [{ id: 'g1', day: 3, edgeId: edgeIdOf(pair.a, pair.b), cause: 'cafe', delta: 5 }],
    memory: { [pair.a]: { cause: 'cafe', day: 3, spokenDay: 3 } },
  },
  needs: { v: 1, hunger: 47, mood: 72, lastMinute: abs13 - 30, warned: { hunger: true, tired: false, starving: false }, done: ['meal:3'] },
  health: { value: 83, injury: { type: 'vehicle', at: abs13 - 50 }, sleepMinutesToday: 120, hasEatenToday: true, exhaustedAwakeMinutes: 15, lastProcessedHealthDay: 3, lastRecoveryDay: 2 },
  injury: { id: 7, severity: 'moderado', untilMin: abs13 + 20 },
  hospital: { ticket: { id: 2, day: day13, issuedAt: abs13 - 15, status: 'waiting' }, lastVisitDay: 2 },
  roommate: { mate: MATES[0].id, home: HOMES.find((h) => h.mate)!.id, since: 2, from: 2, settled: { [`${BILLS[0].id}:0`]: 20 }, kept: 1, missed: 0 },
  alley: { v: 1, errand: { id: `alley:${ALLEY_SPOTS[0].id}@4000`, episode: `${ALLEY_SPOTS[0].id}@4000`, from: ALLEY_SPOTS[0].id, to: ALLEY_SPOTS[1].id, acceptedAt: 4000, deadline: 4 * 1440 - 1, status: 'active' }, blocked: { [ALLEY_SPOTS[1].id]: abs13 + 60 }, declined: ['x@1'], reported: [] },
  delivery: { v: 1, active: { runId: 'r2', defId: DELIVERIES[0].id, status: 'carrying', acceptedAt: abs13 - 20, pickedAt: abs13 - 10, deadline: abs13 - 10 + DELIVERIES[0].deadlineMin }, last: { runId: 'r1', defId: DELIVERIES[1].id, status: 'late', pay: 8, pct: 70, at: abs13 - 200, lateBy: 6, rep: -1 } },
  streetFight: { day: 3, round: 1, status: 'signed', settled: false },
  // DEC-WKS-01 · una bici en el taller, aún sin avisar, y el último encargo cobrado.
  workshop: { v: 1, job: { id: `cadena:${abs13 - 30}`, service: 'cadena', price: 24.99, droppedAt: abs13 - 30, readyAt: abs13 + 60, from: { location: 'poligono-norte', x: 300, y: 400, facing: 'left' }, notified: false }, lastId: 'pinchazo:100' },
  bikes: { v: 1, list: [{ ...bike, status: 'parked' }, { ...bike, id: 'b2', x: 72, status: 'ridden' }] },
  paidItems: { [gift]: [4, 6.5] },
  credit: { loans: [{ id: 'c2', since: 2, principal: 100, cost: 10, installments: 2, every: 7, generated: 1, obligations: [{ n: 1, due: 9, amount: 55, fee: 0 }], status: 'active' }], cooldownUntil: 0 },
  playerStall: { day: 7, fee: 8, listings: [{ itemId: gift, price: 12 }], sales: [{ opId: 'op1', itemId: gift, price: 10, net: 9 }], declined: ['op0'], opened: true },
  league: { team, played: { 'x:1:1:1': { hg: 2, ag: 1 } } },
  rastro: { edition: 7, sold: [rare], haggled: { [rare]: 3.5 } },
  npcLife: { v: 1, npcs: { sara: { age: 31, applied: ['adv:1'] }, ada: { age: 40, applied: [], withdrawn: true } } },
  lifeStage: { v: 1, age: 27, birthDay: -3000, sinceDay: 2 },
  diary: { v: 1, seq: 2, entries: [{ id: 'empleo:decathlon:3', type: 'job-hired', at: 3000, seq: 1, title: 'Primer día', npcs: ['sara'], place: 'home', data: { pay: 40 } }] },
  wellbeing: { v: 1, tension: 33, lastMinute: abs13 - 60, sources: { day: day13, work: 8, walk: 2, sport: 0, social: 3, npcs: ['sara'] } },
  police: { incidents: [{ id: 3, kind: 'pickpocket', location: 'street', zone: 'Centro', at: abs13 - 300, victim: 'player', amount: 12.5, attended: true, reported: false, witness: 'police' }], nextId: 4 },
  job: openShift(worked, abs13 - 90, { label: 'Atender', line: 'Bien.', score: 0.5 }),
  household: sync(startHousehold(1), day13).household,
};
assert.ok(rich.job?.open && rich.household!.obligations.length, 'A1: el estado de partida no tiene turno abierto ni recibos');
const text13 = JSON.stringify({ version: SAVE_VERSION, savedAt: Date.now(), state: rich });
const viaInspect = inspectRaw(text13);
assert.equal(viaInspect.status, 'ok', 'A1: la partida completa no se lee');
store.set(SAVE_KEY, text13);
const viaLoad = save.load()!;
const KEYS13 = ['reputation', 'social', 'socialGraph', 'needs', 'health', 'injury', 'hospital', 'roommate', 'alley', 'delivery', 'workshop', 'streetFight', 'bikes', 'paidItems', 'credit', 'playerStall', 'league', 'rastro', 'npcLife', 'lifeStage', 'diary', 'wellbeing', 'police', 'job', 'household'] as const;
const expected13 = { ...rich, bikes: { v: 1 as const, list: rich.bikes!.list.map((b) => ({ ...b, status: 'parked' as const })) } };
for (const s of [viaInspect.status === 'ok' ? viaInspect.state : null, viaLoad]) {
  for (const k of KEYS13) assert.deepEqual(s![k], expected13[k], `A1: ${k} no vuelve igual`);
}
ok(`ida y vuelta de ${KEYS13.length} secciones opcionales (bici montada → aparcada)`);

// A2: un turno ya cobrado con un `open` del mismo día carga sin `open`; guardar y cargar dos veces no cobra.
const paidDay = rich.job!.open!.day;
store.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: { ...rich, job: { ...rich.job, shifts: { ...rich.job!.shifts, [paidDay]: { result: 'done', score: 1, pay: 40 } } } } }));
const reopened = restore(save.load());
assert.equal(reopened.job!.open, undefined, 'A2: un turno ya cobrado vuelve abierto');
assert.equal(reopened.job!.shifts[paidDay].pay, 40);
for (let i = 0; i < 2; i++) save.save(restore(save.load()));
const twice = restore(save.load());
assert.equal(twice.money, rich.money, 'A2: guardar y cargar cambia el dinero');
assert.equal(twice.job!.open, undefined, 'A2: el turno cobrado se reabre');
ok('turno cobrado: sin reabrir ni cobrar dos veces');

// A3: los recibos ya creados no se vuelven a crear tras guardar y cargar.
save.save(rich);
const h3 = restore(save.load()).household!;
const again = sync(h3, day13);
assert.deepEqual(again.news, [], 'A3: cargar regenera un recibo ya creado');
assert.deepEqual(again.household.obligations, rich.household!.obligations, 'A3: los recibos cambian al cargar');
ok(`recibos: ${h3.obligations.length} sin duplicar`);

// A4: la comisaría no repite número de denuncia y la reputación conserva sus claves witness:*.
save.save(rich);
const s4 = restore(save.load());
restoreIncidents(s4.police);
const fresh4 = recordIncident({ location: 'street', zone: 'Centro', at: abs13, victim: 'npc', amount: 0 });
assert.ok(!rich.police!.incidents.some((r) => r.id === fresh4.id) && fresh4.id >= rich.police!.nextId, `A4: denuncia repetida (${fresh4.id})`);
assert.ok(s4.reputation![zone].reasons.some((r) => r.id === 'witness:2'), 'A4: se pierde la clave witness:* al cargar');
ok(`comisaría: denuncia nueva ${fresh4.id}, witness:* conservado`);

// A5: una sección imposible no tira la partida ni se pierde en silencio: carga y el texto original queda apartado.
for (const [label, patch] of [['job.level', { job: { ...rich.job, level: 99 } }], ['needs con texto', { needs: { ...rich.needs, hunger: 'mucha', mood: 'bien' } }]] as const) {
  store.delete(UNREADABLE_KEY);
  const raw5 = JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: { ...rich, ...patch } });
  store.set(SAVE_KEY, raw5);
  assert.equal(inspectRaw(raw5).status, 'ok', `A5 ${label}: no carga`);
  const s5 = save.load()!;
  assert.equal(s5.money, rich.money, `A5 ${label}: pierde el dinero`);
  for (const k of KEYS13.filter((k) => !(k in patch) && k !== 'bikes')) assert.deepEqual(s5[k], rich[k], `A5 ${label}: ${k} no se conserva`);
  if (label === 'job.level') {
    assert.equal(s5.job, null, 'A5: el contrato imposible no se descarta');
    assert.equal(store.get(UNREADABLE_KEY), raw5, 'A5: la sección descartada se pierde al autoguardar (no queda copia)');
    save.save(s5);
    assert.equal(store.get(UNREADABLE_KEY), raw5, 'A5: el autoguardado pisa la copia');
  }
}
// Una partida que se lee entera no deja copia.
store.delete(UNREADABLE_KEY);
save.save(rich);
save.load();
assert.equal(store.get(UNREADABLE_KEY), undefined, 'A5: una partida sana deja copia de rescate');
// Una copia apartada antes (una partida ilegible) no se pisa.
store.set(UNREADABLE_KEY, '{roto');
store.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: { ...rich, job: { ...rich.job, level: 99 } } }));
save.load();
assert.equal(store.get(UNREADABLE_KEY), '{roto', 'A5: la copia de rescate pisa una partida ilegible apartada');
ok('sección imposible: carga, conserva el resto y aparta el original');

console.log(results.map((r, i) => `${String(i + 1).padStart(2)}. ${r}`).join('\n'));
console.log('\nOK: todo vuelve igual tras cargar, nada a medias, nada en una pared ni en la vía, nada se pisa.');
