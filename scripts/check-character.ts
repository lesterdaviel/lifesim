// Creador de personaje (Alpha-04): `npm run check`. Nombre limpio; opciones que existen y se dibujan; la partida
// nueva no hereda nada; aspecto e identidad vuelven iguales tras guardar y cargar (también por GameState); una
// partida de la versión 1 carga con los valores de serie sin perder nada; ids rotos no entran; al azar es
// reproducible, siempre válido y nunca con el pelo fundido en la cara; y sólo cambia colores, nunca el cuerpo.
import assert from 'node:assert/strict';
import { SAVE_KEY } from '../src/config/constants.ts';
import { EYE_COLORS, EYE_IDS, HAIR_COLOR_IDS, HAIR_COLORS, HAIRSTYLES, SKIN_IDS, SKIN_TONES } from '../src/data/appearance.ts';
import { getGarment } from '../src/data/retail.ts';
import { withAge, withAppearance } from '../src/systems/Appearance.ts';
import { BASE_DRAFT, CATEGORIES, cycle, draftAppearance, newGameState, OPTIONS, randomDraft, readable, withGender, type CreatorDraft } from '../src/systems/CharacterCreator.ts';
import { cleanName, DEFAULT_NAME, LABEL_MAX, NAME_MAX, parseIdentity, pron, usePronouns } from '../src/systems/PlayerIdentity.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { readdirSync, readFileSync } from 'node:fs';
import type { HumanColors } from '../src/world/HumanArt.ts';

const memory = (): { store: Map<string, string>; save: SaveSystem } => {
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  return { store, save: new SaveSystem(storage) };
};

// 1 · Nombre: sin control, sin marcas, espacios juntos, tope de longitud y uno por defecto si no queda nada.
assert.equal(cleanName('  Nerea  '), 'Nerea');
assert.equal(cleanName('Ana\u0000​ María'), 'Ana María');
assert.equal(cleanName('<b>Lu</b>'), 'bLub');
assert.equal(cleanName('Íñigo O’Neill-Ruiz'), 'Íñigo O’Neill-Ru');
assert.equal([...cleanName('x'.repeat(40))].length, NAME_MAX);
for (const empty of ['', '   ', '1234', '🙂🙂', '...', undefined, 42, null]) assert.equal(cleanName(empty), DEFAULT_NAME, `«${String(empty)}»`);

// 2 · Opciones: al menos seis peinados, ids estables que el guardado reconoce, y la ropa sale del catálogo de siempre.
assert.ok(OPTIONS.hair.length >= 6, 'menos de seis peinados');
assert.ok(SKIN_TONES.length >= 6 && HAIR_COLORS.length >= 6 && EYE_COLORS.length >= 4);
for (const slot of ['top', 'bottom', 'shoes'] as const) {
  assert.equal(OPTIONS[slot][0], null, `${slot}: la de serie primero`);
  for (const id of OPTIONS[slot].slice(1)) {
    const g = getGarment(id!);
    assert.equal(g.slot, slot, `${id} no es de ${slot}`);
    assert.ok(!g.unique, `${id} es pieza única: no puede salir gratis`);
  }
}
const colors = (list: readonly { color: string }[]): boolean => list.every((s) => /^#[0-9a-f]{6}$/.test(s.color));
assert.ok(colors(SKIN_TONES) && colors(HAIR_COLORS) && colors(EYE_COLORS));

// 3 · Dar la vuelta: ← y → recorren todas las opciones y vuelven a la primera.
for (const cat of CATEGORIES) {
  let d = BASE_DRAFT;
  for (let i = 0; i < OPTIONS[cat].length; i++) d = cycle(d, cat, 1);
  assert.equal(d[cat], BASE_DRAFT[cat], `${cat}: no da la vuelta`);
  assert.equal(cycle(cycle(BASE_DRAFT, cat, 1), cat, -1)[cat], BASE_DRAFT[cat]);
}

// 4 · Partida nueva: la inicial de siempre, con nombre, aspecto y su ropa en el armario. Nada más.
const nerea: CreatorDraft = { ...BASE_DRAFT, name: '  Nerea ', skin: 'piel-7', hair: 'afro', hairColor: 'pelirrojo', eyes: 'verde', top: 'camiseta-raya', bottom: null, shoes: 'bota-cuero' };
const fresh = newGameState(nerea);
const base = createInitialState();
assert.deepEqual({ ...fresh, identity: base.identity, appearance: base.appearance, wardrobe: base.wardrobe }, base, 'la partida nueva cambia algo más que el personaje');
assert.deepEqual(fresh.identity, { name: 'Nerea' });
assert.deepEqual(fresh.appearance, { player: { hair: 'afro', skin: 'piel-7', hairColor: 'pelirrojo', eyes: 'verde', top: 'camiseta-raya', shoes: 'bota-cuero' } });
assert.deepEqual(fresh.wardrobe, ['camiseta-raya', 'bota-cuero']);
assert.equal(fresh.money, base.money);
assert.deepEqual(fresh.social, {});

// 5 · Guardar y cargar: todo vuelve igual. GameState (cuyo snapshot guarda el autoguardado) no se carga en node: su
// snapshot se mira en el código, y la ida y vuelta de verdad, en el navegador.
{
  const { save } = memory();
  assert.ok(save.save(fresh));
  const back = save.load()!;
  assert.deepEqual(back.identity, fresh.identity);
  assert.deepEqual(back.appearance, fresh.appearance);
  assert.deepEqual(back.wardrobe, fresh.wardrobe);
  const gs = readFileSync(new URL('../src/state/GameState.ts', import.meta.url), 'utf8');
  assert.match(gs, /identity: { ...this._identity }/, 'GameState.snapshot no guarda la identidad');
  const snap = back;
  assert.deepEqual(snap.identity, fresh.identity, 'GameState pierde el nombre');
  assert.deepEqual(snap.appearance, fresh.appearance, 'GameState pierde el aspecto');
  assert.ok(save.save(snap));
  assert.deepEqual(save.load()!.identity, fresh.identity);
}

// 6 · Una partida de la versión 1 (sin identidad ni colores): carga con los de serie y conserva todo lo demás.
{
  const { store, save } = memory();
  const old: Record<string, unknown> = { ...createInitialState(), money: 987.65, day: 40, appearance: { player: { hair: 'buzz' } }, wardrobe: ['camiseta-basica'] };
  delete old.identity;
  store.set(SAVE_KEY, JSON.stringify({ version: 1, savedAt: 1, state: old }));
  const s = save.load()!;
  assert.equal(s.identity!.name, DEFAULT_NAME);
  assert.deepEqual(s.appearance, { player: { hair: 'buzz' } });
  assert.equal(s.money, 987.65);
  assert.equal(s.day, 40);
  assert.deepEqual(s.wardrobe, ['camiseta-basica']);
}

// 7 · Ids que no existen o de otro tipo (tocados a mano): no entran; lo demás del aspecto, sí.
{
  const { store, save } = memory();
  const bad = { ...createInitialState(), identity: { name: '\u0007' }, appearance: { player: { hair: 'afro', skin: 'verde-marciano', hairColor: 7, eyes: { x: 1 } } } };
  store.set(SAVE_KEY, JSON.stringify({ version: 2, savedAt: 1, state: bad }));
  const s = save.load()!;
  assert.deepEqual(s.appearance.player, { hair: 'afro' });
  assert.equal(s.identity!.name, DEFAULT_NAME);
}

// 8 · Al azar: la misma semilla da el mismo; 2000 semillas, siempre ids válidos, legible y con su nombre.
assert.deepEqual(randomDraft(1234), randomDraft(1234));
assert.notDeepEqual(randomDraft(1), randomDraft(2));
const seen = new Set<string>();
for (let seed = 0; seed < 2000; seed++) {
  const d = randomDraft(seed, { name: 'Nerea' });
  assert.equal(d.name, 'Nerea');
  assert.ok(SKIN_IDS.has(d.skin) && HAIR_COLOR_IDS.has(d.hairColor) && EYE_IDS.has(d.eyes) && HAIRSTYLES.some((h) => h.id === d.hair), `semilla ${seed}: id inválido`);
  for (const cat of CATEGORIES) assert.ok((OPTIONS[cat] as readonly (string | null)[]).includes(d[cat]), `semilla ${seed}: ${cat}`);
  assert.ok(readable(d), `semilla ${seed}: pelo fundido en la cara`);
  seen.add(d.hair);
}
assert.ok(seen.size >= 6, 'al azar casi no varía el peinado');

// 9 · Sólo colores: el cuerpo (complexión, estatura, postura) no cambia, y quien no tiene cambios queda igual.
const player: HumanColors = { cloth: '#c9743f', clothDark: '#9d5730', hair: '#2a2430', skin: '#d3a17c', trousers: '#3c4152', shoes: '#23262f', hairStyle: 'short', build: 'athletic' };
const dressed = withAppearance(player, draftAppearance(nerea));
assert.equal(dressed.skin, '#7a4f38');
assert.equal(dressed.hair, '#b4532c');
assert.equal(dressed.eyes, '#4f8a4f');
assert.equal(dressed.hairStyle, 'afro');
assert.equal(dressed.build, 'athletic', 'el aspecto cambia la complexión');
assert.equal(withAppearance(player, { hair: 'bun' }).eyes, undefined, 'ojos de serie: sin iris');
assert.equal(withAppearance(player, draftAppearance(BASE_DRAFT)).eyes, undefined, 'ojos oscuros: los del contorno');
assert.equal(withAppearance(player, undefined), player);
// Brazos al aire: siguen siendo de piel con la piel nueva.
const bare = withAppearance({ ...player, sleeves: player.skin }, { skin: 'piel-1' });
assert.equal(bare.sleeves, bare.skin);

// ------------------------------------------------------------------ CHAR-02
// 10 · Combinaciones: cada identidad con cada pronombre, trans o no, y cuerpos y caras sueltos. Todo vuelve igual tras
// guardar y cargar, y el aspecto no depende de la identidad (la misma cara con cualquier género).
let combos = 0;
for (const gender of OPTIONS.gender) for (const pronouns of OPTIONS.pronouns) for (const trans of OPTIONS.trans) {
  const body = randomDraft(combos * 7 + 3);
  const d: CreatorDraft = { ...body, name: 'Río', gender, pronouns, trans, genderLabel: gender === 'other' ? '  Género fluido ' : 'ignorado' };
  const g = newGameState(d);
  const expect: Record<string, unknown> = { name: 'Río' };
  if (gender) expect.gender = gender;
  if (gender === 'other') expect.genderLabel = 'Género fluido';
  if (trans) expect.trans = true;
  if (pronouns) expect.pronouns = pronouns;
  assert.deepEqual(g.identity, expect, `identidad ${gender}/${pronouns}/${trans}`);
  assert.deepEqual(g.appearance.player, draftAppearance(body), 'la identidad cambia el aspecto');
  const { save } = memory();
  assert.ok(save.save(g));
  const back = save.load()!;
  assert.deepEqual(back.identity, g.identity, 'la identidad no vuelve igual');
  assert.deepEqual(back.appearance.player, g.appearance.player, 'el cuerpo o la cara no vuelven igual');
  combos++;
}
assert.equal(combos, 5 * 4 * 2);
// Un cuerpo y una cara completos, con cualquier identidad.
const full: CreatorDraft = { ...BASE_DRAFT, gender: 'woman', trans: true, pronouns: 'ella', build: 'muscular', height: 'tall', brows: 'thick', jaw: 'square', facialHair: 'beard' };
assert.deepEqual(draftAppearance(full), { hair: 'short', skin: 'piel-4', hairColor: 'negro', eyes: 'oscuro', build: 'muscular', height: 'tall', brows: 'thick', jaw: 'square', facialHair: 'beard' });
assert.deepEqual(draftAppearance({ ...full, gender: 'man', trans: false, pronouns: 'el' }), draftAppearance(full), 'el género cambia el aspecto');
// Pronombres y trans no tocan el aspecto, y «Al azar» y «De serie» no tocan la identidad.
for (const cat of ['pronouns', 'trans'] as const) assert.deepEqual(draftAppearance(cycle(full, cat, 1)), draftAppearance(full), `${cat} cambia el aspecto`);
// La identidad trae su aspecto de partida (GENDER_LOOK) en lo no tocado: Hombre → Mujer → Hombre → Mujer cambia cada vez y vuelve igual.
{
  const toWoman = (d: CreatorDraft): CreatorDraft => { let x = d; do x = cycle(x, 'gender', 1); while (x.gender !== 'woman'); return x; };
  const toMan = (d: CreatorDraft): CreatorDraft => { let x = d; do x = cycle(x, 'gender', 1); while (x.gender !== 'man'); return x; };
  const man = toMan(BASE_DRAFT);
  const woman = toWoman(man);
  assert.notDeepEqual(draftAppearance(woman), draftAppearance(man), 'Mujer deja el mismo aspecto que Hombre');
  assert.deepEqual([woman.hair, woman.build, woman.facialHair], ['long', 'curvy', null], 'Mujer sin su aspecto de partida');
  let x = man;
  for (let i = 0; i < 4; i++) {
    const next = i % 2 ? toMan(x) : toWoman(x);
    assert.notDeepEqual(draftAppearance(next), draftAppearance(x), `vuelta ${i}: el aspecto no cambia`);
    assert.deepEqual(draftAppearance(next), draftAppearance(i % 2 ? man : woman), `vuelta ${i}: no vuelve al mismo aspecto`);
    x = next;
  }
  // Lo elegido a mano se queda; lo demás, a su valor de partida. Piel, ojos, color de pelo y ropa nunca cambian.
  const dressed: CreatorDraft = { ...man, hair: 'afro', facialHair: 'beard', skin: 'piel-7', top: 'camiseta-raya' };
  const kept = withGender(dressed, 'woman', new Set(['hair'] as const));
  assert.deepEqual([kept.hair, kept.facialHair, kept.build, kept.skin, kept.top], ['afro', null, 'curvy', 'piel-7', 'camiseta-raya']);
  // No binario, otra o sin especificar: no se deduce ningún aspecto.
  for (const g of ['nonbinary', 'other', null] as const) assert.deepEqual(draftAppearance(withGender(woman, g)), draftAppearance(woman), `${g} cambia el aspecto`);
  // La partida nueva lleva el aspecto que se ve, y vuelve igual tras guardar y cargar.
  const { save } = memory();
  assert.ok(save.save(newGameState(woman)));
  assert.deepEqual(save.load()!.appearance.player, draftAppearance(woman), 'la partida no lleva el aspecto de Mujer');
}
for (let seed = 0; seed < 200; seed++) {
  const r = randomDraft(seed, full);
  assert.deepEqual([r.gender, r.trans, r.pronouns, r.name], [full.gender, full.trans, full.pronouns, full.name], 'al azar cambia la identidad');
}
// Al azar salen cuerpos y caras de todo tipo (no sólo la de serie).
const bodies = new Set(Array.from({ length: 400 }, (_, s) => { const r = randomDraft(s); return `${r.build}/${r.facialHair}`; }));
assert.ok(bodies.size >= 15, 'al azar casi no varía el cuerpo');

// 11 · Partidas anteriores: nada se deduce. Sin los campos, la identidad es sólo el nombre; con valores rotos, se descartan.
assert.deepEqual(parseIdentity({ name: 'Alex' }), { name: 'Alex' });
assert.deepEqual(parseIdentity({ name: 'Alex', gender: 'robot', pronouns: 'they', trans: 'sí', genderLabel: 'X' }), { name: 'Alex' });
assert.deepEqual(parseIdentity({ name: 'Alex', gender: 'man', genderLabel: 'sólo con otra' }), { name: 'Alex', gender: 'man' });
assert.deepEqual(parseIdentity({ name: 'Alex', gender: 'other', genderLabel: '🙂 ' }), { name: 'Alex', gender: 'other' });
assert.deepEqual(parseIdentity({ name: 'Alex', trans: true }), { name: 'Alex', trans: true }, 'trans sin género se guarda tal cual');
assert.equal([...parseIdentity({ name: 'A', gender: 'other', genderLabel: 'x'.repeat(60) }).genderLabel!].length, LABEL_MAX);
{
  const { store, save } = memory();
  const old: Record<string, unknown> = { ...createInitialState(), identity: { name: 'Vera' }, appearance: { player: { hair: 'bob', build: 'ogro', facialHair: 'perilla', jaw: 'square' } } };
  store.set(SAVE_KEY, JSON.stringify({ version: 2, savedAt: 1, state: old }));
  const s = save.load()!;
  assert.deepEqual(s.identity, { name: 'Vera' }, 'una partida anterior gana identidad o pronombres');
  assert.deepEqual(s.appearance.player, { hair: 'bob', jaw: 'square' }, 'cuerpo o cara rotos entran');
}

// 12 · Pronombres en los textos: cada forma con los suyos; sin elegirlos, el texto de siempre.
const line = 'Estás {cansado|cansada|cansade}. ¡{Bienvenido|Bienvenida|Bienvenide}!';
usePronouns(undefined);
assert.equal(pron(line), 'Estás cansado. ¡Bienvenido!', 'sin pronombres cambia el texto de siempre');
usePronouns('el');
assert.equal(pron(line), 'Estás cansado. ¡Bienvenido!');
usePronouns('ella');
assert.equal(pron(line), 'Estás cansada. ¡Bienvenida!');
usePronouns('elle');
assert.equal(pron(line), 'Estás cansade. ¡Bienvenide!');
assert.equal(pron('Sin marcas | ni {llaves}.'), 'Sin marcas | ni {llaves}.', 'toca texto sin marcas');
usePronouns(undefined);
// Ningún texto del juego deja una marca mal cerrada (la vería el jugador tal cual).
{
  const files = readdirSync(new URL('../src/', import.meta.url), { recursive: true }).map(String).filter((f) => f.endsWith('.ts'));
  let marks = 0;
  for (const f of files) {
    const src = readFileSync(new URL(`../src/${f.replaceAll('\\', '/')}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\{([\p{L}]*)\|([\p{L}]*)\|([\p{L}]*)\}/gu)) {
      assert.ok(m[1] && m[2] && m[3], `${f}: marca de pronombres con una forma vacía: ${m[0]}`);
      marks++;
    }
    // Las relaciones (quién puede ser pareja) ni nada más deciden con el género del jugador: sólo se enseña
    // (PlayerIdentity.identityLine). Los pronombres sólo los lee GameState para los textos.
    assert.doesNotMatch(src, /identity\.(gender|genderLabel|trans)\b/, `${f} decide algo con la identidad del jugador`);
    if (!f.endsWith('GameState.ts')) assert.doesNotMatch(src, /identity\.pronouns\b/, `${f} lee los pronombres fuera de los textos`);
  }
  assert.ok(marks >= 15, `sólo ${marks} textos con pronombres`);
}

// 13 · Envejecimiento: canas, arrugas y postura encima del cuerpo y la cara elegidos, que no se pierden; la barba encanece con el pelo.
{
  const chosen = withAppearance(player, { build: 'heavy', height: 'short', facialHair: 'beard', brows: 'fine', jaw: 'narrow', hairColor: 'negro' });
  const old = withAge(chosen, 82);
  assert.deepEqual([old.build, old.height, old.facialHair, old.brows, old.jaw], ['heavy', 'short', 'beard', 'fine', 'narrow'], 'la edad borra el cuerpo o la cara');
  assert.equal(old.wrinkles, 2);
  assert.equal(old.posture, 'stooped');
  assert.notEqual(old.hair, chosen.hair, 'el pelo (y con él la barba) no encanece');
  assert.deepEqual(withAge(chosen, 20), chosen, 'a los 20 cambia algo');
  // Lo entrenado manda sobre la constitución elegida (como en TextureFactory.repaintPerson).
  const tf = readFileSync(new URL('../src/world/TextureFactory.ts', import.meta.url), 'utf8');
  assert.match(tf, /build: build \?\? changes\.build/, 'el sprite del jugador ignora la constitución elegida');
}

console.log(`check-character: OK (nombre, ${OPTIONS.hair.length} peinados, ${SKIN_TONES.length} pieles, ${HAIR_COLORS.length} pelos, ${EYE_COLORS.length} ojos, partida nueva limpia, ida y vuelta, versión 1, ids rotos, 2000 al azar; CHAR-02: ${combos} identidades, sin deducir, pronombres, edad)`);
