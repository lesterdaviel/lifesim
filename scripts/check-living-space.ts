// FUN-06 · La casa propia (data/housing.ts + systems/Housing): muebles que sustituyen a los de la casa (cama, sofá,
// escritorio, estantería), sustituir y guardar en el trastero, lo que se ve y se choca, que todo vuelva al cargar y que
// quien viene de visita comente cada cosa una vez. Falla si no.
import assert from 'node:assert/strict';
import { HOMES, UPGRADES, getHome, getUpgrade } from '../src/data/housing.ts';
import { getActivity } from '../src/data/activities.ts';
import { STORIES } from '../src/data/saraStory.ts';
import { buy, buyBlocker, installAll, installedIn, layout, occupant, optionsOf, parseHousing, putAway, reaches, replace, startHousing, storedIn, type HousingState } from '../src/systems/Housing.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { createStory, noteEvent, openerFor, seenEvent, type StoryNow } from '../src/systems/Story.ts';
import { createSocialProfile } from '../src/systems/Social.ts';
import { collectionRows, shelfLines } from '../src/systems/Collection.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const FURNITURE = ['cama-nordica', 'sofa-terciopelo', 'escritorio-roble', 'estanteria-coleccion'];
const at = (home: string, owned: string[], extra: Partial<HousingState> = {}): HousingState => ({ home, owned, ...extra });
const has = (loc: ReturnType<typeof getLocation>, kind: string, tx: number, ty: number, variant?: number): boolean =>
  loc.props.some((p) => p.kind === kind && p.tx === tx && p.ty === ty && p.variant === variant);
let blocks = 0;

// A · Catálogo: sofá, cama, escritorio, iluminación, plantas, cuadros, estanterías y colección; cada mueble nuevo con su
// actividad (efecto moderado) o su vitrina, a la venta en casa y en Velarde.
{
  const kinds = new Set(UPGRADES.flatMap((u) => Object.values(u.placements).flatMap((p) => ('slot' in p ? [p] : p)).flatMap((p) => p.props.map((q) => q.kind))));
  for (const k of ['sofa', 'bed', 'desk', 'floor-lamp', 'plant', 'painting', 'shelf']) assert.ok(kinds.has(k as never), `falta en el catálogo: ${k}`);
  for (const id of FURNITURE) {
    const u = getUpgrade(id);
    assert.ok(u.sold?.includes('casa') && u.sold.includes('velarde'), `${id}: no se vende en casa y en Velarde`);
    assert.ok(u.guest?.length, `${id}: sin reacción de visita`);
    for (const p of optionsOf(u, 'olmo7')) assert.ok(p.replaces?.length, `${id}: no sustituye al de la casa`);
  }
  for (const a of ['read-bed', 'sofa-velvet', 'desk-plan'].map(getActivity)) {
    assert.ok((a.effects.mood ?? 0) > 0 && (a.effects.mood ?? 0) <= 5 && Math.abs(a.effects.energy ?? 0) <= 12, `${a.id}: efecto desmedido`);
  }
  assert.ok(getActivity('sofa-velvet').effects.energy! > getActivity('sofa-rest').effects.energy!, 'el sofá nuevo no descansa más');
  assert.ok(HOMES.every((h) => optionsOf(getUpgrade('cama-nordica'), h.id).length === 1), 'la cama no cabe en todas las casas');
  blocks++;
}

// B · Colocar: el mueble nuevo sustituye al de la casa en la misma casilla (se ve la variante, no hay dos), su sitio
// sustituye al de siempre, y se llega a todo lo esencial. Guardarlo devuelve el de la casa.
{
  for (const home of HOMES) {
    for (const id of FURNITURE) {
      for (const p of optionsOf(getUpgrade(id), home.id)) {
        installAll(at(home.id, [id]));
        const loc = getLocation(home.location);
        for (const q of p.props) {
          assert.ok(has(loc, q.kind, q.tx, q.ty, q.variant), `${home.id}/${id}: no se ve`);
          assert.ok(!has(loc, q.kind, q.tx, q.ty, undefined), `${home.id}/${id}: el de la casa sigue debajo`);
          assert.ok(!isWalkable(loc, q.tx, q.ty), `${home.id}/${id}: no choca`);
        }
        for (const r of p.replaces ?? []) assert.ok((loc.spots ?? []).filter((s) => s.tx === r.tx && s.ty === r.ty).every((s) => p.spots?.includes(s)), `${home.id}/${id}: queda el sitio de antes`);
        const from = loc.spawns.entry;
        for (const [pid, pt] of Object.entries(loc.points ?? {})) if (/_(EXIT|BED|KITCHEN|WARDROBE|SHOWER|SOFA|SOFA_02|GUEST|TABLE_02)$/.test(pid)) assert.ok(reaches(loc, from, pt), `${home.id}/${id}: no se llega a ${pid}`);
        for (const s of loc.spots ?? []) assert.ok(reaches(loc, from, s), `${home.id}/${id}: no se llega a ${s.name}`);
        for (const i of p.inspects ?? []) assert.ok(reaches(loc, from, i), `${home.id}/${id}: no se llega a ${i.name}`);
        // La cama nueva sigue siendo para dormir.
        if (id === 'cama-nordica') assert.ok(loc.spots?.some((s) => s.activities.includes('sleep')), `${home.id}: sin cama para dormir`);
      }
    }
  }
  installAll(at('olmo7', ['cama-nordica'], { stored: ['cama-nordica'] }));
  assert.ok(has(getLocation('home'), 'bed', 19, 3, undefined), 'guardada, no vuelve la cama de la casa');
  installAll(startHousing());
  assert.ok(has(getLocation('home'), 'bed', 19, 3, undefined) && !has(getLocation('home'), 'bed', 19, 3, 1), 'sin comprar, la cama de siempre');
  blocks++;
}

// C · Comprar una vez y sustituir: comprar en una ranura ocupada pasa por el trastero (sin cobrar de más ni duplicar);
// sacar algo del trastero sustituye a lo que haya; mover y guardar no cobran.
{
  let h = at('olmo7', ['lampara-pie']);
  const b = buy(putAway(h, occupant(h, 'esquina-salon')!).housing, 'monstera', 100, 'esquina-salon');
  assert.ok(b.ok && b.money === 61, 'comprar sustituyendo');
  h = b.housing;
  assert.equal(occupant(h, 'esquina-salon'), 'monstera');
  assert.deepEqual(storedIn(h), ['lampara-pie'], 'lo sustituido no va al trastero');
  assert.ok(!buy(h, 'lampara-pie', 100).ok, 'lo guardado se vuelve a comprar');
  const back = replace(h, 'lampara-pie', 'esquina-salon');
  assert.ok(back.ok && occupant(back.housing, 'esquina-salon') === 'lampara-pie' && storedIn(back.housing).includes('monstera'), 'sacar del trastero no sustituye');
  assert.equal(back.housing.owned.length, 2, 'sustituir duplica');
  assert.ok(!replace(back.housing, 'lampara-pie', 'esquina-salon').ok, 'sustituirse a sí misma');
  assert.ok(!replace(back.housing, 'lampara-pie', 'cama').ok, 'una lámpara en el sitio de la cama');
  assert.ok(!replace(back.housing, 'sofa-terciopelo', 'sofa').ok, 'poner algo que no es tuyo');
  const moved = replace(back.housing, 'monstera', 'salon-lectura');
  assert.ok(moved.ok && installedIn(moved.housing).includes('monstera') && !moved.housing.stored, 'sacar a una ranura libre');
  const away = putAway(moved.housing, 'monstera');
  assert.ok(away.ok && storedIn(away.housing).includes('monstera') && !layout(away.housing).has('salon-lectura'));
  assert.ok(!putAway(away.housing, 'monstera').ok, 'guardar dos veces');
  assert.match(buyBlocker(away.housing, 'monstera', 100)!, /trastero/, 'lo guardado se dice');
  // Mudarse: lo guardado sigue guardado; lo puesto que cabe, se pone.
  const moved2 = { ...away.housing, home: 'estudio' };
  assert.ok(storedIn(moved2).includes('monstera') && installedIn(moved2).includes('lampara-pie'));
  blocks++;
}

// D · Guardar y cargar: lo guardado y las ranuras vuelven igual; lo roto no tumba la partida; una partida antigua, intacta.
{
  const h = at('olmo7', ['cama-nordica', 'lampara-pie', 'monstera'], { slots: { 'cama-nordica': 'cama', 'lampara-pie': 'esquina-salon', monstera: 'esquina-salon' }, stored: ['monstera'] });
  assert.deepEqual(parseHousing(JSON.parse(JSON.stringify(h))), h);
  assert.deepEqual(parseHousing({ home: 'olmo7', owned: ['monstera'], stored: ['monstera', 'nada', 3, 'lampara-pie'] }).stored, ['monstera'], 'trastero basura');
  assert.deepEqual(parseHousing({ home: 'olmo7', owned: ['cuadro-carmen'] }), { home: 'olmo7', owned: ['cuadro-carmen'] }, 'partida antigua');
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), housing: h }));
  assert.deepEqual(save.load()!.housing, h, 'la casa no vuelve al cargar');
  blocks++;
}

// E · Visitas: cada cosa se comenta una vez por persona, la primera aún no vista en cada visita; vista toda, la frase de
// siempre; al día siguiente, lo que vio la víspera.
{
  const def = STORIES.sara;
  const profile = createSocialProfile();
  const owned = installedIn(at('olmo7', ['sofa-lectura', 'monstera', 'cama-nordica']));
  const said: string[] = [];
  let s = createStory(def);
  for (let day = 10; day <= 16; day += 2) {
    const now: StoryNow = { day, minute: 20 * 60, home: 'olmo7', owned };
    noteEvent(s, 'visita', now);
    let seen: string | undefined;
    const line = openerFor(s, def, profile, now, day, (u) => (seen = u));
    assert.ok(line, `día ${day}: no dice nada de la casa`);
    if (seen) noteEvent(s, seenEvent(seen), now);
    said.push(seen ?? 'plain');
    if (seen) {
      const next = openerFor(s, def, profile, { ...now, day: day + 1 }, day + 1);
      assert.ok(next, `día ${day + 1}: no recuerda la visita`);
    }
    s = structuredClone(s);
  }
  assert.deepEqual(said, ['sofa-lectura', 'monstera', 'cama-nordica', 'plain'], `orden de lo que comenta: ${said}`);
  // Lo guardado (no puesto) no se comenta.
  const fresh = createStory(def);
  const now: StoryNow = { day: 30, minute: 20 * 60, home: 'olmo7', owned: [] };
  noteEvent(fresh, 'visita', now);
  let seen: string | undefined;
  openerFor(fresh, def, profile, now, 30, (u) => (seen = u));
  assert.equal(seen, undefined, 'comenta algo que no está puesto');
  blocks++;
}

// F · La estantería enseña lo que tienes de la Colección.
{
  const rows = collectionRows({ inventory: { 'rastro-wristwatch': 1 }, paidItems: {}, wardrobe: [], paid: {} });
  assert.match(shelfLines(rows, ['vacía']).join(' '), /reloj/i, 'la estantería no enseña el reloj');
  assert.equal(shelfLines(collectionRows({ inventory: {}, paidItems: {}, wardrobe: [], paid: {} }), ['vacía'])[0], 'vacía');
  assert.ok(getHome('olmo7').guestSeat, 'control');
  blocks++;
}

installAll(startHousing());
console.log(`check-living-space: OK (${blocks} bloques)`);
