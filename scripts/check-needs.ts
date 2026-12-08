// LIFE-02 · M1 · hambre y bienestar (systems/Needs) y su guardado: `node scripts/check-needs.ts`.
// Control positivo: si settle no fuera idempotente, (b) baja dos veces; si el aviso no guardara el cruce, (d) avisa dos
// veces; si addMood no mirara la clave, (e) suma dos veces; si parse no recortara, (f) deja -5/150/NaN.
import assert from 'node:assert/strict';
import { SAVE_KEY, SAVE_VERSION } from '../src/config/constants.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import {
  addMood, addMoodEvent, eat, foodHunger, HUNGER_START, MEAL_HUNGER, MOOD_START, needWarnings, parseNeeds, settleNeeds, SNACK_HUNGER, startNeeds,
  type NeedsState,
  HUNGER_EVERY_MIN,
} from '../src/systems/Needs.ts';
import { getItem } from '../src/data/items.ts';
import { getActivity } from '../src/data/activities.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import { applyOutcome, bagFood, blocker, moodKey, perform } from '../src/systems/Activities.ts';
import { HUNGRY_TO_TRAIN, KIND_OF, MIN_HUNGER_TO_TRAIN, quote, START_FITNESS } from '../src/systems/Fitness.ts';
import { getStation } from '../src/data/stations.ts';
import { FIGHT, signUp } from '../src/systems/StreetFight.ts';
import { STREET_EVENTS } from '../src/data/streetEvents.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { planNight } from '../src/systems/StreetEvents.ts';

function memory(): { store: Map<string, string>; save: SaveSystem } {
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  return { store, save: new SaveSystem(storage) };
}
const at = (hunger: number, minute = 0): NeedsState => ({ ...startNeeds(minute, 100), hunger });

// a · iniciales
{
  const n = startNeeds(500, 100);
  assert.equal(n.hunger, HUNGER_START);
  assert.equal(n.mood, MOOD_START);
  assert.equal(n.lastMinute, 500);
  assert.deepEqual(n.warned, { hunger: false, tired: false, starving: false });
  // LIFE-02-FIX (punto 5): una partida que empieza ya por debajo de un umbral (antigua con poca energía) avisa una vez
  // en el primer instante, y no más. Antes esta línea exigía lo contrario (warned.tired true al empezar): era el fallo.
  const tired = needWarnings(startNeeds(0, 10), 10);
  assert.deepEqual(tired.warn, ['tired'], 'una partida que carga ya cansada no avisa');
  assert.deepEqual(needWarnings(tired.state, 10).warn, [], 'el aviso de carga se repite');
  assert.deepEqual(needWarnings(parseNeeds(undefined, 0, 10), 10).warn, ['tired'], 'una partida antigua (sin needs) cansada no avisa al cargar');
}

// b · −5/h (BUG-010; antes −6/h), sólo tramos enteros de 12 min, sin doble descuento
{
  const n0 = startNeeds(0, 100);
  const h1 = settleNeeds(n0, 60);
  assert.equal(h1.hunger, 75, '80 → +60 min → 75');
  assert.equal(settleNeeds(h1, 60), h1, 'repetir el mismo minuto vuelve a descontar');
  assert.equal(settleNeeds(n0, 8 * 60).hunger, 40, '8 h de sueño = −40');
  assert.equal(settleNeeds(settleNeeds(n0, 7), 12).hunger, 79, 'trocear el tiempo pierde o duplica minutos');
  assert.equal(settleNeeds(h1, 30), h1, 'minutos hacia atrás cambian el hambre');
  assert.equal(settleNeeds(h1, Number.NaN), h1, 'NaN cambia el hambre');
  assert.equal(settleNeeds(at(3), 1440).hunger, 0, 'baja de 0');
}

// c · comer desde la Bolsa: +40 comida, +15 tentempié, 0 bebida y lo demás; tope 100
{
  assert.equal(foodHunger(getItem('home-meal')), MEAL_HUNGER);
  assert.equal(foodHunger(getItem('ready-meal')), MEAL_HUNGER);
  assert.equal(foodHunger(getItem('sandwich')), MEAL_HUNGER);
  assert.equal(foodHunger(getItem('tapa-bravas')), MEAL_HUNGER);
  assert.equal(foodHunger(getItem('chocolate')), SNACK_HUNGER);
  assert.equal(foodHunger(getItem('groceries')), 0, 'la compra es ingrediente');
  assert.equal(foodHunger(getItem('coffee')), 0);
  assert.equal(foodHunger(getItem('energy-drink')), 0);
  assert.equal(foodHunger(getItem('food-burger-classic')), MEAL_HUNGER, 'hamburguesa (hunger 50) es comida');
  assert.equal(foodHunger(getItem('food-pizza-slice')), SNACK_HUNGER, 'porción (hunger 20) es tentempié');
  assert.equal(eat(at(50), MEAL_HUNGER).hunger, 90);
  assert.equal(eat(at(80), MEAL_HUNGER).hunger, 100, 'pasa de 100');
  assert.equal(eat(at(50), Number.NaN).hunger, 50);
}

// d · avisos: una vez por cruce, rearmado al volver por encima
{
  let n = at(31);
  let r = needWarnings(settleNeeds(n, 12), 100);
  assert.equal(r.state.hunger, 30);
  assert.deepEqual(r.warn, [], 'avisa en 30 (sólo por debajo)');
  r = needWarnings(settleNeeds(r.state, 24), 100);
  assert.deepEqual(r.warn, ['hunger']);
  n = r.state;
  r = needWarnings(settleNeeds(n, 60), 100);
  assert.deepEqual(r.warn, [], 'repite el aviso mientras sigue bajo');
  r = needWarnings(eat(r.state, MEAL_HUNGER), 100);
  assert.equal(r.state.warned.hunger, false, 'comer no rearma');
  r = needWarnings({ ...r.state, hunger: 20 }, 100);
  assert.deepEqual(r.warn, ['hunger'], 'el segundo cruce no avisa');
  // energía 26 → 24
  let e = needWarnings(at(80), 26);
  assert.deepEqual(e.warn, []);
  e = needWarnings(e.state, 24);
  assert.deepEqual(e.warn, ['tired']);
  e = needWarnings(e.state, 20);
  assert.deepEqual(e.warn, [], '«Estás cansado» se repite');
  e = needWarnings(e.state, 50);
  e = needWarnings(e.state, 24);
  assert.deepEqual(e.warn, ['tired'], 'no se rearma al descansar');
}

// e · addMood por clave
{
  const m1 = addMood(startNeeds(0, 100), 5, 'evento:1');
  assert.equal(m1.mood, 65);
  assert.equal(addMood(m1, 5, 'evento:1'), m1, 'la misma clave suma dos veces');
  assert.equal(addMood(m1, 5, 'evento:2').mood, 70);
  assert.equal(addMood({ ...m1, mood: 98 }, 5, 'x').mood, 100);
  let many = startNeeds(0, 100);
  for (let i = 0; i < 60; i++) many = addMood(many, 0, `k${i}`);
  assert.equal(many.done.length, 40, 'done crece sin tope');
  assert.equal(many.done[39], 'k59');
}

// f · guardado: partida antigua, basura, recorte y addMood tras recargar
{
  const minute = 2 * 1440 + 10 * 60 + 30;
  const old = { ...createInitialState(), day: 3, hour: 10, minute: 30 } as Record<string, unknown>;
  delete old.needs;
  const a = memory();
  a.store.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: old }));
  const loaded = a.save.load()!;
  assert.equal(loaded.needs, undefined, 'sin la clave debe cargar sin ella (GameState empieza en 80/60)');
  assert.deepEqual(parseNeeds(undefined, minute, 100), startNeeds(minute, 100));

  for (const [hunger, want] of [[-5, 0], [150, 100], [Number.NaN, HUNGER_START]] as const) {
    const b = memory();
    b.store.set(SAVE_KEY, JSON.stringify({ version: SAVE_VERSION, savedAt: 0, state: { ...old, needs: { v: 1, hunger, mood: 'x', lastMinute: 0, warned: {}, done: [1, 'a'] } } }));
    const n = b.save.load()!.needs!;
    assert.equal(n.hunger, want, `hambre ${hunger} no se recorta`);
    assert.equal(n.mood, MOOD_START);
    assert.deepEqual(n.done, ['a']);
    assert.ok(Number.isFinite(n.lastMinute) && n.lastMinute <= minute);
  }
  for (const junk of [null, 1, 'x', [], {}]) {
    const n = parseNeeds(junk, minute, 100);
    assert.ok([n.hunger, n.mood, n.lastMinute].every(Number.isFinite), 'basura deja NaN');
  }
  // El sello y la clave viajan con el guardado: recargar no descuenta otra vez ni repite el evento.
  const live = addMood(settleNeeds(startNeeds(minute - 60, 100), minute), 4, 'ev');
  assert.equal(live.hunger, 75);
  const c = memory();
  assert.ok(c.save.save({ ...(old as ReturnType<typeof createInitialState>), needs: live }));
  const back = c.save.load()!.needs!;
  assert.deepEqual(back, live, 'cargar cambia las necesidades');
  assert.equal(settleNeeds(back, minute), back, 'recargar vuelve a descontar');
  assert.equal(addMood(back, 4, 'ev'), back, 'addMood repite tras recargar');
}

// g · M2: acciones del piso como datos (Menus.run: reloj → settle, luego eat/addMood con moodKey). Sin Phaser.
{
  const ctx = { day: 1, hour: 12, minute: 0, money: 0, energy: 50 };
  // Lo que hace Menus.run, en puro: reloj primero (hambre por tiempo), luego lo que da la actividad.
  const runAt = (n: NeedsState, id: string, startMin: number, inventory: Record<string, number> = {}) => {
    const def = getActivity(id);
    const b = blocker(def, { ...ctx, inventory });
    if (b) return { n, inventory, minute: startMin, energy: 0, blocked: b };
    const out = perform(def, inventory);
    const r = applyOutcome({ money: 0, inventory: { ...inventory }, cards: {} }, out);
    assert.ok(r.ok, r.message);
    const end = startMin + out.minutes;
    let next = eat(settleNeeds(n, end), out.hunger);
    if (out.mood) next = addMood(next, out.mood, moodKey(def, Math.floor(end / 1440) + 1, end));
    return { n: next, inventory: r.wallet.inventory, minute: end, energy: out.energy, blocked: null };
  };
  const base = { ...startNeeds(0, 100), hunger: 40, mood: 50 };

  // Nevera: 1 unidad, 20 min (−1 por reloj a −5/h), +40; orden ITEMS determinista (chips antes que groceries).
  const f = runAt(base, 'fridge-meal', 0, { groceries: 1, chips: 2, water: 3 });
  assert.equal(f.blocked, null);
  assert.equal(f.minute, 20);
  assert.deepEqual(f.inventory, { groceries: 1, chips: 1, water: 3 }, 'la nevera no gasta exactamente 1 unidad de comida');
  assert.equal(f.n.hunger, 40 - 1 + 40);
  assert.equal(bagFood({ groceries: 1 }), 'groceries', 'un ingrediente vale');
  // Nevera sin alimento (vacía o sólo bebidas): blocker y nada cambia.
  for (const inv of [{}, { water: 2, coffee: 1 }, { 'shower-gel': 1 }]) {
    const e = runAt(base, 'fridge-meal', 0, inv);
    assert.ok(e.blocked, `nevera sin comida no bloquea: ${JSON.stringify(inv)}`);
    assert.equal(e.n, base);
    assert.equal(e.minute, 0);
    assert.deepEqual(e.inventory, inv);
  }

  // Sofá: 30 min, +8 energía, +3 mood, −2 hambre por reloj (−5/h).
  const s = runAt(base, 'sofa-rest', 0);
  assert.equal(s.minute, 30);
  assert.equal(s.energy, 8);
  assert.equal(s.n.mood, 53);
  assert.equal(s.n.hunger, 38);

  // Ducha (y con gel): 15 min, +5 mood; dos duchas distintas cuentan, la misma acción (misma clave) no.
  const sh = runAt(base, 'shower', 0);
  assert.equal(getActivity('shower').minutes, 15);
  assert.equal(sh.n.mood, 55);
  assert.equal(addMood(sh.n, 5, moodKey(getActivity('shower'), 1, 15)), sh.n, 'doble aplicación de la misma ducha suma dos veces');
  assert.equal(runAt(sh.n, 'shower', 60).n.mood, 60, 'otra ducha más tarde no cuenta');
  assert.equal(runAt(base, 'shower-gel', 0, { 'shower-gel': 1 }).n.mood, 55, 'la ducha con gel no suma igual');

  // Dormir: energía intacta (+70, 8 h), +5 una vez por noche (día de despertar), hambre −48 por reloj.
  const night = 22 * 60;
  const d1 = runAt(base, 'sleep', night);
  assert.equal(d1.energy, 70);
  assert.equal(d1.minute, night + 480);
  assert.equal(d1.n.mood, 55);
  assert.equal(d1.n.hunger, 0, '40 − 48 por reloj, tope 0');
  const d2 = runAt(d1.n, 'sleep', d1.minute);
  assert.equal(d2.n.mood, 55, 'dormir dos veces la misma noche suma dos veces');
  assert.equal(moodKey(getActivity('sleep'), 2, 0), 'sleep:2');
  // Siesta: sin mood.
  assert.equal(runAt(base, 'nap', 0).n.mood, 50, 'la siesta suma mood');

  // El piso ofrece nevera, ducha y cama en sus objetos reales, sin inspect duplicado en la nevera. El sofá, desde el
  // suelo de al lado (2,10): en (3,10) taparía el asiento HOME_SOFA (check-interaction). Ver h.
  const home = LOCATIONS.find((l) => l.id === 'home')!;
  const spot = (name: string) => home.spots?.find((x) => x.name === name);
  assert.deepEqual([spot('Nevera')?.tx, spot('Nevera')?.ty, spot('Nevera')?.activities], [6, 2, ['fridge-meal']]);
  assert.ok(spot('Cama')?.activities.includes('sleep') && spot('Ducha')?.activities.includes('shower'));
  assert.ok(!(home.inspects ?? []).some((i) => i.tx === 6 && i.ty === 2), 'la nevera sigue como inspect');
}

// h · M3: hambre < 15 impide empezar a entrenar y apuntarse a la pelea (15 sí); FIGHT.minEnergy intacto; sofá en (2,10).
{
  const station = Object.keys(KIND_OF).find((s) => !getStation(s)?.training?.academy)!;
  const ctxAt = (hunger?: number) => ({ money: 100, hour: 12, minute: 0, hunger });
  assert.equal(quote(START_FITNESS, station, 'normal', 100, ctxAt(15)).blocked, null, 'hambre 15 impide entrenar');
  assert.equal(quote(START_FITNESS, station, 'normal', 100, ctxAt(14)).blocked, HUNGRY_TO_TRAIN, 'hambre 14 deja entrenar');
  assert.equal(quote(START_FITNESS, station, 'normal', 100, ctxAt()).blocked, null, 'sin hambre en el contexto cambia el quote');
  assert.equal(MIN_HUNGER_TO_TRAIN, 15);

  const def = STREET_EVENTS.find((d) => d.id === 'patio-mayor')!;
  const start = 40 * 1440 + 22 * 60;
  const night = planNight(def, getLocation(def.location), 40, { start, rounds: 3 });
  const ok = { night, t: start + 5, energy: 80, hunger: 15, busy: null, entry: undefined };
  assert.ok(signUp(ok).ok, 'hambre 15 no deja apuntarse');
  const hungry = signUp({ ...ok, hunger: 14 });
  assert.ok(!hungry.ok && hungry.reason === HUNGRY_TO_TRAIN, 'hambre 14 deja apuntarse');
  assert.ok(!signUp({ ...ok, energy: FIGHT.minEnergy - 1 }).ok, 'energía 39 deja apuntarse');
  assert.ok(signUp({ ...ok, energy: FIGHT.minEnergy }).ok, 'energía 40 no deja apuntarse');
  assert.equal(FIGHT.minEnergy, 40);

  // Pelea perdida (clave por inscripción) −8 una vez; robo (clave por minuto) −10 una vez; comida en mesa +40/+5; quedada +8.
  const n = { ...startNeeds(0, 100), mood: 50, hunger: 30 };
  const lost = addMood(n, -8, 'fight:40:0');
  assert.equal(lost.mood, 42);
  assert.equal(addMood(lost, -8, 'fight:40:0'), lost, 'la misma pelea resta dos veces');
  const robbed = addMood(n, -10, 'robbed:1234');
  assert.equal(robbed.mood, 40);
  assert.equal(addMood(robbed, -10, 'robbed:1234'), robbed, 'el mismo robo resta dos veces');
  const meal = addMood(eat(n, MEAL_HUNGER), 5, 'meal:900');
  assert.deepEqual([meal.hunger, meal.mood], [70, 55]);
  assert.equal(addMood(n, 8, 'social:ev1').mood, 58);

  const home = LOCATIONS.find((l) => l.id === 'home')!;
  const sofa = home.spots?.find((x) => x.name === 'Sofá');
  assert.deepEqual([sofa?.tx, sofa?.ty, sofa?.activities], [2, 10, ['sofa-rest']], 'el sofá no ofrece descansar en (2,10)');
}

// i · LIFE-02-FIX: dos sucesos distintos en el mismo minuto cuentan los dos (addMoodEvent); recargar no los repite.
{
  const n = { ...startNeeds(0, 100), mood: 60 };
  const two = addMoodEvent(addMoodEvent(n, -10, 'robbed:1234'), -10, 'robbed:1234');
  assert.equal(two.mood, 40, 'dos robos en el mismo minuto cuentan como uno');
  const meals = addMoodEvent(addMoodEvent(n, 5, 'meal:900'), 5, 'meal:900');
  assert.equal(meals.mood, 70, 'dos platos en el mismo minuto cuentan como uno');
  // Lo guardado vuelve igual: sus claves siguen ahí y nada se aplica solo al cargar.
  const back = parseNeeds(JSON.parse(JSON.stringify(two)), 0, 100);
  assert.deepEqual([back.mood, back.done], [40, two.done], 'recargar cambia el bienestar o sus claves');
  // Los sucesos con id propio siguen deduplicados por clave fija (dormir, pelea, quedada).
  assert.equal(addMood(addMood(n, -8, 'fight:3:1'), -8, 'fight:3:1').mood, 52);
}

// j · LIFE-02-FIX: el aviso de necesidades no se pierde si coincide con otro anuncio (Announcer.queue).
{
  const g = globalThis as unknown as { window?: unknown };
  const timers: (() => void)[] = [];
  g.window = { setTimeout: (f: () => void) => timers.push(f), clearTimeout: () => undefined };
  const classes = new Set<string>();
  const text = { textContent: '' };
  const root = { innerHTML: '', classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), contains: (c: string) => classes.has(c) }, querySelector: () => text };
  const { Announcer } = await import('../src/ui/Announcer.ts');
  const a = new Announcer(root as unknown as HTMLElement);
  a.say('Próxima estación: Ribera.');
  a.queue('Tienes hambre.');
  assert.equal(text.textContent, 'Próxima estación: Ribera.', 'el aviso pisa el anuncio en curso');
  a.queue('Tienes hambre.');
  timers.shift()!(); // se oculta el anuncio: sale el aviso
  assert.equal(text.textContent, 'Tienes hambre.', 'el aviso encolado se pierde');
  timers.shift()!();
  assert.equal(classes.has('is-visible'), false, 'el mismo aviso encolado dos veces sale dos veces');
  a.queue('Estás cansado.');
  assert.equal(text.textContent, 'Estás cansado.', 'sin anuncio a la vista el aviso no sale enseguida');
  // GPI-01 · si mientras espera has comido, ya no es verdad y no sale; lo siguiente que sí lo es, sí.
  let hungry = true;
  a.queue('Tienes hambre.', () => hungry);
  a.queue('Próxima estación: Vallesco.');
  hungry = false;
  timers.shift()!();
  assert.equal(text.textContent, 'Próxima estación: Vallesco.', `el aviso de hambre sale tras comer: ${text.textContent}`);
  delete g.window;
}

// BUG-010 · zeroSince: el minuto exacto en que el hambre toca 0, aunque un salto lo pase de largo; comer lo quita; viaja
// con el guardado y no se inventa sin el hambre a 0.
{
  const n = at(10, 0);
  assert.equal(settleNeeds(n, 60).zeroSince, undefined, 'con hambre aún no hay ayuno');
  const z = settleNeeds(n, 10 * 60);
  assert.equal(z.hunger, 0);
  assert.equal(z.zeroSince, 10 * HUNGER_EVERY_MIN, 'el salto apunta otro minuto que el del 0');
  assert.equal(settleNeeds(settleNeeds(n, 3 * 60), 10 * 60).zeroSince, z.zeroSince, 'trocear cambia el minuto del 0');
  assert.equal(settleNeeds(z, 20 * 60).zeroSince, z.zeroSince, 'seguir a 0 mueve el minuto');
  assert.equal(eat(z, MEAL_HUNGER).zeroSince, undefined, 'comer no corta el ayuno');
  assert.equal(eat(z, 0).zeroSince, z.zeroSince, 'beber sin puntos corta el ayuno');
  const raw = JSON.parse(JSON.stringify(z));
  assert.equal(parseNeeds(raw, 20 * 60, 100).zeroSince, z.zeroSince, 'el guardado pierde zeroSince');
  assert.equal(parseNeeds({ ...raw, hunger: 30 }, 20 * 60, 100).zeroSince, undefined, 'zeroSince sin el hambre a 0');
  assert.equal(parseNeeds(raw, 60, 100).zeroSince, 60, 'zeroSince por delante del minuto cargado');
}

console.log('check-needs: OK');
