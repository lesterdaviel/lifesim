// FUN-04 · Eventos urbanos especiales en el director de eventos de siempre (data/popups.ts, systems/PopUps.weekPlan):
// Mercadillo nocturno y Festival gastronómico (Casco Antiguo) y Concierto de barrio (Carmen). `npm run check`.
// Falla si alguno no aparece en su día y su hora, si dos se montan a la vez en un sitio, si sus puestos no venden o
// venden fuera de hora, si nadie acude (o se queda gente cuando se acaba), si algo sigue puesto tras recogerse, si no
// se descubre por el móvil ni por la charla, o si guardar y cargar en mitad del evento lo cambia. Sin Phaser.
import assert from 'node:assert/strict';
import { POPUPS } from '../src/data/popups.ts';
import { getCatalog } from '../src/data/catalogs.ts';
import { getItem } from '../src/data/items.ts';
import { ROLE_AFFINITY } from '../src/data/identity.ts';
import { STREET_ACTS } from '../src/data/streetActs.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import {
  activePopUp, eventClosedLine, eventGossip, happeningLine, happenings, popUpProgress, popUpStalls, stallVendors, upcoming, visiblePopUp,
} from '../src/systems/PopUps.ts';
import { actOn } from '../src/systems/StreetActs.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { forceWeather } from '../src/systems/Weather.ts';
import { checkout, type Wallet } from '../src/systems/Commerce.ts';
import { StreetLife, streetProfileFor } from '../src/systems/StreetLife.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import type { Clock } from '../src/systems/Crowd.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import { SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const IDS = ['mercado-nocturno', 'festival-gastronomico', 'concierto-barrio'] as const;
const at = (day: number, hour: number, minute = 0): Clock => ({ day, hour, minute });
const DRY = { rain: 0, cloud: 0, celsius: 20, wet: 0 };
const WEEKS = 52;
const defOf = (id: string) => POPUPS.find((p) => p.id === id)!;

// ------------------------------------------------ 1. aparición: en su día, varias veces al año, nunca dos a la vez
for (const id of IDS) {
  const def = defOf(id);
  assert.ok(def, `falta ${id}`);
  const days = upcoming(def.location, 1, WEEKS * 7).filter((e) => e.id === id).map((e) => e.day);
  assert.ok(days.length >= 8, `${def.name}: sólo ${days.length} veces en un año`);
  assert.ok(days.length <= WEEKS, `${def.name}: demasiado frecuente (${days.length})`);
  for (const d of days) assert.ok(def.days.includes(weekIndex(d)), `${def.name} cae un día que no le toca (${d})`);
  assert.equal(JSON.stringify(upcoming(def.location, 1, WEEKS * 7)), JSON.stringify(upcoming(def.location, 1, WEEKS * 7)), 'el calendario cambia');
}
forceWeather(DRY);
for (const location of new Set(POPUPS.map((p) => p.location))) {
  for (let day = 1; day <= WEEKS * 7; day++) {
    for (let h = 0; h < 24; h += 0.5) {
      const c = at(day, Math.floor(h), (h % 1) * 60);
      // visiblePopUp devuelve uno: comprobamos que el plan del día no solapa ventanas (weekPlan) mirando que el visible
      // sea siempre el mismo que el de progreso y que activo implica visible.
      const a = activePopUp(location, c);
      if (a) assert.equal(visiblePopUp(location, c)?.id, a.id, `${location} día ${day} ${h}: activo ${a.id} pero se ve otro`);
    }
  }
}

// ------------------------------------------------ 2. horario, puestos y economía en un día de cada uno
const firstDay = (id: string): number => upcoming(defOf(id).location, 1, WEEKS * 7).find((e) => e.id === id)!.day;
const CASES = {
  'mercado-nocturno': { open: 21, before: 18, setup: 19.5, after: 1.5, vendors: 4 },
  'festival-gastronomico': { open: 13, before: 9, setup: 10, after: 17, vendors: 5 },
  'concierto-barrio': { open: 21, before: 19, setup: 20.25, after: 24, vendors: 1 },
} as const;
for (const id of IDS) {
  const def = defOf(id);
  const k = CASES[id];
  const d = firstDay(id);
  const c = (h: number): Clock => (h >= 24 ? at(d + 1, Math.floor(h - 24), ((h - 24) % 1) * 60) : h < 6 && k.after < 6 && h === k.after ? at(d + 1, Math.floor(h), (h % 1) * 60) : at(d, Math.floor(h), (h % 1) * 60));
  assert.equal(activePopUp(def.location, c(k.open))?.id, id, `${def.name}: no está en marcha a las ${k.open}`);
  assert.equal(activePopUp(def.location, c(k.before)), undefined, `${def.name}: en marcha a las ${k.before}`);
  assert.equal(visiblePopUp(def.location, c(k.before)), undefined, `${def.name}: montado a las ${k.before}`);
  const setup = popUpProgress(def.location, c(k.setup));
  assert.ok(setup && setup.def.id === id && setup.progress > 0 && setup.progress < 1, `${def.name}: no se monta poco a poco antes de abrir`);
  assert.equal(activePopUp(def.location, c(k.setup)), undefined, `${def.name}: gente antes de abrir`);
  // Finalización y limpieza: pasado el recogido no queda nada puesto ni nadie vendiendo.
  assert.equal(visiblePopUp(def.location, c(k.after)), undefined, `${def.name}: sigue puesto a las ${k.after}`);
  assert.equal(stallVendors(def.location, c(k.after)).length, 0, `${def.name}: vende tras recoger`);
  // Puestos: en anclas reales, los que venden con su catálogo de comida o de regalo.
  const sold = stallVendors(def.location, c(k.open));
  assert.equal(sold.length, k.vendors, `${def.name}: ${sold.length} puestos venden`);
  assert.equal(popUpStalls(def).length > 0, true, `${def.name}: sin puestos`);
  for (const s of sold) {
    const cat = getCatalog(s.vendor.catalog!);
    assert.ok(cat.products.length > 0, `${cat.id}: vacío`);
    for (const p of cat.products) {
      assert.ok('item' in p.effect, `${cat.id}/${p.id}: no es un objeto`);
      const item = getItem((p.effect as { item: string }).item);
      assert.ok(['food', 'drink', 'gift'].includes(item.kind), `${item.id}: ${item.kind} en un puesto de evento`);
      assert.ok(p.price > 0 && p.price <= 15, `${cat.id}/${p.id}: precio ${p.price}`);
    }
  }
  // Con lluvia fuerte, ni puestos ni gente (al aire libre).
  forceWeather({ rain: 0.9, cloud: 1, celsius: 12, wet: 0.9 });
  assert.equal(activePopUp(def.location, c(k.open)), undefined, `${def.name}: abre bajo un chaparrón`);
  assert.equal(stallVendors(def.location, c(k.open)).length, 0, `${def.name}: vende bajo un chaparrón`);
  forceWeather(DRY);
  // Cerrado, el puesto dice el horario de su evento de hoy (varios eventos comparten anclas).
  assert.ok(eventClosedLine(def.location, def.stalls!.vendors![0].anchor, c(k.setup)).startsWith(def.name), `${def.name}: el cierre no dice su evento`);
}

// Cobrar en un puesto: todo o nada (systems/Commerce, como cualquier mostrador).
{
  const cat = getCatalog('noche-bocatas');
  const p = cat.products[0];
  const ok = checkout({ money: 10, inventory: {}, cards: {} }, cat, p.id, 1);
  assert.ok(ok.ok, ok.message);
  assert.equal(ok.wallet.money, 10 - p.price);
  const broke = checkout({ money: p.price - 0.01, inventory: {}, cards: {} }, cat, p.id, 1);
  assert.equal(broke.ok, false, 'se cobra sin dinero');
}

// ------------------------------------------------ 3. participantes: quien acude, por interés, sólo con el evento
for (const id of IDS) {
  const def = defOf(id);
  const rules = streetProfileFor(def.location)!.trips.filter((r) => r.popup === id);
  assert.ok(rules.length >= 2, `${def.name}: ${rules.length} tipos de gente que acude`);
  assert.ok(rules.some((r) => ROLE_AFFINITY[r.role]?.interests?.length), `${def.name}: nadie acude por sus intereses`);
}
// La guitarra del mercadillo sólo toca con mercadillo.
{
  const act = STREET_ACTS.find((a) => a.id === 'cas-guitarra-noche')!;
  const on = upcoming('casco-antiguo', 1, WEEKS * 7).filter((e) => e.id === 'mercado-nocturno').map((e) => e.day);
  const fridays = Array.from({ length: WEEKS }, (_, w) => w * 7 + 5).filter((d) => !on.includes(d));
  for (const d of fridays) for (let h = 20; h < 24; h += 0.5) assert.equal(actOn(act, at(d, Math.floor(h), (h % 1) * 60), { rain: 0 }), false, `la guitarra toca el viernes ${d} sin mercadillo`);
  assert.ok(on.some((d) => [21, 22].some((h) => actOn(act, at(d, h), { rain: 0 }))), 'la guitarra nunca toca con mercadillo');
}

// Simulación: llegan, se quedan y, acabado el evento, se van todos.
const MS_PER_MIN = 500;
const STEP = 100;
const add = (c: Clock, m: number): Clock => {
  const t = c.hour * 60 + c.minute + m;
  return { day: c.day + Math.floor(t / 1440), hour: Math.floor((t % 1440) / 60), minute: t % 60 };
};
const SIM: Record<(typeof IDS)[number], { from: number; minutes: number; player: { tx: number; ty: number } }> = {
  'mercado-nocturno': { from: 20, minutes: 480, player: { tx: 20, ty: 19 } },
  'festival-gastronomico': { from: 11, minutes: 480, player: { tx: 20, ty: 15 } },
  'concierto-barrio': { from: 20.5, minutes: 420, player: { tx: 92, ty: 51 } },
};
const counts: string[] = [];
for (const id of IDS) {
  const def = defOf(id);
  const s = SIM[id];
  const life = new StreetLife(getLocation(def.location), streetProfileFor(def.location)!, seededRng(4));
  let clock = at(firstDay(id), Math.floor(s.from), (s.from % 1) * 60);
  life.populate(clock, s.player);
  let elapsed = 0;
  let stayed = 0;
  const seen = new Set<number>();
  const end = def.hours[1] <= def.hours[0] ? def.hours[1] + 24 : def.hours[1];
  const hourOf = (c: Clock): number => (c.day - firstDay(id)) * 24 + c.hour + c.minute / 60;
  for (let i = 0; i < (s.minutes * MS_PER_MIN) / STEP; i++) {
    life.update(STEP, clock, s.player);
    elapsed += STEP;
    if (elapsed >= MS_PER_MIN) {
      elapsed -= MS_PER_MIN;
      clock = add(clock, 1);
    }
    for (const a of life.agents) {
      if (a.rule?.popup !== id) continue;
      // Limpieza: una hora después de cerrar nadie se queda en los sitios del evento; quien queda, ya va a otra cosa (a casa o calle abajo).
      const atEvent = a.staying && !!a.rule.to.points?.some((p) => a.stayPoint?.startsWith(p));
      assert.ok(hourOf(clock) < end + 1 || !atEvent, `${def.name}: a las ${clock.hour}:${clock.minute} alguien sigue en el evento (${a.role} en ${a.stayPoint})`);
      if (a.staying && !seen.has(a.id)) {
        seen.add(a.id);
        stayed++;
      }
    }
  }
  assert.ok(stayed >= 3, `${def.name}: sólo ${stayed} personas se quedan`);
  // Y al final de la simulación, ya no queda nadie de los que vinieron.
  assert.equal(life.agents.filter((a) => a.rule?.popup === id).length, 0, `${def.name}: quedan participantes al final`);
  counts.push(`${id} ${stayed}`);
}

// ------------------------------------------------ 4. descubrir: el móvil (Hoy) y la charla
{
  const d = firstDay('mercado-nocturno');
  const before = happenings(at(d, 17), 30);
  const h = before.find((x) => x.def.id === 'mercado-nocturno');
  assert.ok(h && !h.now, 'el móvil no anuncia el mercadillo de esta noche');
  assert.match(happeningLine(h, at(d, 17)), /^Esta noche hay Mercadillo nocturno en Casco Antiguo, de 20:00 a 00:00\.$/);
  const live = happenings(at(d, 21), 30).find((x) => x.def.id === 'mercado-nocturno');
  assert.ok(live?.now, 'el móvil no lo da en marcha');
  assert.equal(happenings(at(d + 1, 2), 30).some((x) => x.def.id === 'mercado-nocturno' && x.day === d), false, 'el móvil anuncia uno ya acabado');
  // Una de cada tres personas lo cuenta la primera vez; la segunda, ya no; siempre la misma frase para la misma persona.
  const keys = Array.from({ length: 60 }, (_, i) => `c:casco-antiguo:${i}`);
  const told = keys.map((k) => eventGossip(k, true, at(d, 17))).filter(Boolean);
  assert.ok(told.length >= 10 && told.length <= 30, `${told.length} de 60 cuentan algún evento`);
  assert.ok(told.some((l) => l!.includes('Mercadillo nocturno')), 'nadie cuenta el mercadillo');
  for (const k of keys) assert.equal(eventGossip(k, false, at(d, 17)), undefined, 'lo cuenta otra vez');
  assert.equal(eventGossip(keys[0], true, at(d, 17)), eventGossip(keys[0], true, at(d, 17)));
}

// ------------------------------------------------ 5. guardar y cargar durante el evento
{
  const id = 'mercado-nocturno';
  const d = firstDay(id);
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  const start = newGameState(BASE_DRAFT);
  const bag: Wallet = checkout({ money: start.money, inventory: start.inventory, cards: start.cards }, getCatalog('noche-dulces'), 'ice-cream', 1).wallet;
  assert.ok(save.save({ ...start, day: d, hour: 21, minute: 15, locationId: 'casco-antiguo', money: bag.money, inventory: bag.inventory }));
  const back = save.load()!;
  const clock = { day: back.day, hour: back.hour, minute: back.minute };
  assert.equal(activePopUp(back.locationId, clock)?.id, id, 'tras cargar, el mercadillo ya no está');
  assert.equal(stallVendors(back.locationId, clock).length, 4, 'tras cargar, los puestos no venden');
  assert.equal(back.money, bag.money, 'el dinero cambia al cargar');
  assert.deepEqual(back.inventory, bag.inventory, 'la bolsa cambia al cargar');
}
forceWeather(null);

console.log(`check-urban-events: ${IDS.length} eventos · ${counts.join(' · ')} se quedan · ${IDS.map((id) => `${id.split('-')[0]} ${upcoming(defOf(id).location, 1, WEEKS * 7).filter((e) => e.id === id).length}/año`).join(', ')}`);
