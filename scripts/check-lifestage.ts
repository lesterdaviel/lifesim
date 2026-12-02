// VID-13 · Edad y etapa (systems/LifeStage): partida nueva, partida antigua, bloqueo, avance único, límites y que avanzar
// no toque nada más. GameState necesita Phaser y no se carga en node: lo suyo se mira en el código (como check-character).
// Control positivo: cada bloqueo se comprueba antes desbloqueado, para que un «bloquea» no pase por vacío.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SAVE_KEY } from '../src/config/constants.ts';
import { dateOf } from '../src/systems/Calendar.ts';
import { addEntry, DIARY_TYPE_LABEL, emptyDiary, parseDiary } from '../src/systems/Diary.ts';
import {
  ADVANCE_DAYS, advance, canAdvance, COMMITMENT_WINDOW_MIN, daysToAdvance, LEGACY_AGE, lifeStageEntry, lifeStageEntryId, MAX_AGE,
  parseLifeStage, scaleRecovery, stageOf, START_AGE, type AdvanceContext, type LifeStageState,
} from '../src/systems/LifeStage.ts';
import { allLocations } from '../src/systems/LocationSystem.ts';
import { ageLook, withAge } from '../src/systems/Appearance.ts';
import type { HumanColors } from '../src/world/HumanArt.ts';

const PLAYER_BASE: HumanColors = { cloth: '#e07a2f', clothDark: '#b85f20', hair: '#2a1d17', skin: '#c58c63', trousers: '#2c3446', shoes: '#1e1e22', eyes: '#3a2a20', build: 'average' };
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import type { GameStateData } from '../src/types/game.ts';

function memory(): { store: Map<string, string>; save: SaveSystem } {
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  return { store, save: new SaveSystem(storage) };
}
const src = (p: string): string => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
/** El cuerpo de un método (desde su firma hasta la siguiente línea que cierra a dos espacios). */
const body = (file: string, sig: string): string => {
  const s = src(file);
  const i = s.indexOf(sig);
  assert.ok(i >= 0, `${file}: falta ${sig}`);
  return s.slice(i, s.indexOf('\n  }\n', i));
};
const free = (s: LifeStageState, day: number, over: Partial<AdvanceContext> = {}): AdvanceContext => ({
  day, now: (day - 1) * 1440 + 10 * 60, metro: false, offMap: false, shift: false, delivery: false, errand: false,
  fight: false, gathering: false, hospital: false, commitments: [], ...over,
});

// A1 · partida nueva: 18 años, etapa 18–25, nacimiento 18 años antes del día 1, round-trip.
{
  const s = createInitialState();
  assert.ok(s.lifeStage, 'partida nueva sin lifeStage');
  assert.equal(s.lifeStage.age, START_AGE);
  assert.equal(stageOf(s.lifeStage.age).min, 18);
  assert.equal(stageOf(s.lifeStage.age).max, 25);
  assert.equal(s.lifeStage.sinceDay, s.day);
  const born = dateOf(s.lifeStage.birthDay);
  const today = dateOf(s.day);
  assert.deepEqual([born.year, born.month, born.dom], [today.year - 18, today.month, today.dom], 'nacimiento incoherente');
  const { save } = memory();
  assert.ok(save.save(s));
  assert.deepEqual(save.load()!.lifeStage, s.lifeStage, 'round-trip');
}

// A2 · partida v12 sin la clave: 25 años, contando desde el día cargado; lo demás, igual. Edad guardada: se conserva.
{
  const base: GameStateData = { ...createInitialState(), day: 40, hour: 9, minute: 0, money: 321.5,
    ledger: [{ id: 'm1', day: 3, minute: 0, type: 'income', source: 'x', amount: 5, label: 'x' } as never],
    social: { sara: { encounters: 2 } as never }, diary: addEntry(emptyDiary(), { id: 'quedada:x', type: 'gathering', at: 100, title: 'Q', npcs: [] }) };
  delete base.lifeStage;
  const old = memory();
  old.store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: base }));
  const loaded = old.save.load()!;
  // Sin la clave carga sin ella (vuelve igual, check-regression); GameState pone parseLifeStage(undefined, día cargado).
  assert.equal(loaded.lifeStage, undefined, 'sin la clave: carga sin ella');
  assert.equal(loaded.day, 40, 'el día cargado es el guardado');
  const legacy = parseLifeStage(loaded.lifeStage, loaded.day);
  assert.equal(legacy.age, LEGACY_AGE, 'sin la clave: 25');
  assert.equal(legacy.sinceDay, 40, 'sin efectos retroactivos: cuenta desde el día cargado');
  assert.equal(dateOf(legacy.birthDay).year, dateOf(40).year - LEGACY_AGE);
  assert.match(src('state/GameState.ts'), /parseLifeStage\(initial\.lifeStage, initial\.day\)/, 'GameState no pone la edad por defecto');
  // Control: lo cargado sin lifeStage es lo de siempre.
  const ctrl = memory();
  ctrl.store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: base }));
  for (const k of ['money', 'ledger', 'social', 'diary', 'household', 'day', 'hour', 'minute'] as const) assert.deepEqual(loaded[k], ctrl.save.load()![k], k);
  assert.equal(loaded.money, 321.5);
  assert.deepEqual(loaded.diary, base.diary, 'el diario no cambia');
  const kept = memory();
  kept.store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: { ...base, lifeStage: { v: 1, age: 47, birthDay: -17000, sinceDay: 35 } } }));
  assert.deepEqual(kept.save.load()!.lifeStage, { v: 1, age: 47, birthDay: -17000, sinceDay: 35 }, 'edad existente conservada');
  for (const junk of ['x', 3, [], null, { age: 'viejo' }, { age: Number.NaN }, { age: 5 }, { age: 30.5 }]) {
    const b = memory();
    b.store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: { ...base, lifeStage: junk } }));
    const l = b.save.load();
    assert.ok(l, `dañado ${JSON.stringify(junk)}: la carga falla`);
    assert.equal(l.lifeStage?.age, LEGACY_AGE, `dañado ${JSON.stringify(junk)}`);
  }
  assert.equal(parseLifeStage({ v: 1, age: 500, birthDay: 0, sinceDay: 1 }, 10).age, MAX_AGE, 'edad acotada');
  assert.equal(parseLifeStage({ v: 1, age: 30, birthDay: 0, sinceDay: 99 }, 10).sinceDay, 10, 'sinceDay del futuro → hoy');
}

// A3 · bloqueos, cada uno con su motivo.
{
  const s: LifeStageState = { v: 1, age: 20, birthDay: -700, sinceDay: 10 };
  assert.match(canAdvance(s, free(s, 10 + ADVANCE_DAYS - 1)) ?? '', /faltan 1 día/, 'sinceDay+6 no bloquea');
  assert.equal(canAdvance(s, free(s, 10 + ADVANCE_DAYS)), null, 'control: sinceDay+7 desbloquea');
  const day = 10 + ADVANCE_DAYS;
  const reasons = new Set<string>();
  for (const [k, re] of [['metro', /metro/], ['offMap', /no estás/], ['shift', /turno de trabajo/], ['delivery', /reparto/], ['errand', /encargo/], ['fight', /pelea/], ['gathering', /quedada/], ['hospital', /hospital/]] as const) {
    const why = canAdvance(s, free(s, day, { [k]: true }));
    assert.ok(why && re.test(why), `${k}: ${why}`);
    reasons.add(why);
  }
  assert.equal(reasons.size, 8, 'cada bloqueo con su motivo');
  const now = free(s, day).now;
  const c = (start: number, deadline?: true) => ({ title: 'Turno en el Horno', start, close: start + 30, ...(deadline ? { deadline } : {}) });
  assert.match(canAdvance(s, free(s, day, { commitments: [c(now + COMMITMENT_WINDOW_MIN - 1)] })) ?? '', /Turno en el Horno/, 'compromiso en ventana');
  assert.equal(canAdvance(s, free(s, day, { commitments: [c(now + COMMITMENT_WINDOW_MIN)] })), null, 'control: fuera de la ventana no bloquea');
  assert.equal(canAdvance(s, free(s, day, { commitments: [c(now + 60, true)] })), null, 'un plazo (pagar) no bloquea');
  const once = advance(s, 20, day)!;
  assert.match(canAdvance(once, free(once, day)) ?? '', /faltan 7 días/, 'segundo avance inmediato');
  assert.match(canAdvance({ ...s, age: MAX_AGE }, free(s, day)) ?? '', /etapas/, 'en el tope no se avanza');
}

// A4 · confirmar se aplica una vez; guardar, recargar y repetir no duplica; cancelar no muta.
{
  const start = { ...createInitialState(), day: 1 + ADVANCE_DAYS };
  const before = structuredClone(start);
  // Cancelar: no se llama a nada; lo leído no muta.
  canAdvance(start.lifeStage!, free(start.lifeStage!, start.day));
  stageOf(start.lifeStage!.age);
  assert.deepEqual(start, before, 'cancelar (leer) muta');
  const ls = start.lifeStage!;
  assert.equal(canAdvance(ls, free(ls, start.day)), null, 'control: se puede');
  const next = advance(ls, ls.age, start.day)!;
  assert.deepEqual(ls, before.lifeStage, 'advance muta la entrada');
  assert.equal(next.age, 19);
  assert.equal(next.sinceDay, start.day);
  assert.equal(next.birthDay, ls.birthDay, 'el nacimiento no cambia');
  const at = (start.day - 1) * 1440 + 600;
  const diary = addEntry(emptyDiary(), lifeStageEntry(next.age, at));
  assert.equal(diary.entries[0].id, lifeStageEntryId(19));
  assert.equal(diary.entries[0].id, 'etapa:19');
  assert.equal(DIARY_TYPE_LABEL['life-stage'], 'Etapa');
  assert.equal(advance(next, ls.age, start.day), null, 'confirmar otra vez (misma edad vista) no suma');
  const { save } = memory();
  assert.ok(save.save({ ...start, lifeStage: next, diary }));
  const back = save.load()!;
  assert.deepEqual(back.lifeStage, next, 'round-trip de la edad');
  assert.deepEqual(parseDiary(back.diary), diary, 'la entrada de etapa sobrevive al guardado');
  assert.ok(canAdvance(back.lifeStage!, free(back.lifeStage!, back.day)), 'tras recargar, bloqueado');
  assert.equal(advance(back.lifeStage!, ls.age, back.day), null, 'tras recargar, la edad vista ya no vale');
  assert.equal(addEntry(back.diary!, lifeStageEntry(19, at + 5)), back.diary, 'la entrada no se duplica');
}

// A5 · límites, multiplicadores y scaleRecovery.
{
  const want: [number, string, number][] = [
    [18, 'youth', 1], [25, 'youth', 1], [26, 'adult', 1], [44, 'adult', 1], [45, 'middle', 0.95], [64, 'middle', 0.95],
    [65, 'senior', 0.85], [79, 'senior', 0.85], [80, 'elder', 0.75], [99, 'elder', 0.75], [MAX_AGE, 'elder', 0.75],
  ];
  for (const [age, id, r] of want) {
    assert.equal(stageOf(age).id, id, `${age}`);
    assert.equal(stageOf(age).recovery, r, `${age}`);
  }
  assert.deepEqual([25, 26, 45, 65, 80].map((a) => scaleRecovery(70, a)), [70, 70, 67, 60, 53]);
  for (const a of [18, 45, 65, 80]) {
    assert.equal(scaleRecovery(-20, a), -20, `coste a los ${a}`);
    assert.equal(scaleRecovery(0, a), 0);
  }
  assert.equal(daysToAdvance({ v: 1, age: 30, birthDay: 0, sinceDay: 5 }, 9), 3);
  assert.equal(daysToAdvance({ v: 1, age: 30, birthDay: 0, sinceDay: 5 }, 30), 0);
}

// A6 · avanzar no mueve el reloj ni toca dinero, ledger, casa, relaciones ni grafo; ni emite medianoche.
{
  const s = { ...createInitialState(), day: 20 };
  const next = advance(s.lifeStage!, s.lifeStage!.age, s.day)!;
  const after = { ...structuredClone(s), lifeStage: next };
  for (const k of ['day', 'hour', 'minute', 'money', 'ledger', 'household', 'social', 'socialGraph', 'energy'] as const) assert.deepEqual(after[k], s[k], k);
  const gs = body('state/GameState.ts', 'advanceLifeStage(fromAge: number');
  assert.match(gs, /this\.lifeStageBlock\(/, 'no se revalida al confirmar');
  assert.match(gs, /lifeStageEntry\(/, 'no se apunta en el Diario');
  assert.match(gs, /emit\('lifeStage'\)/);
  for (const bad of [/advanceMinutes/, /midnight/, /_money|money\s*=/, /_ledger/, /_household/, /_social\b/, /_socialGraph/, /_day\s*=|_hour\s*=|_minute\s*=/]) assert.doesNotMatch(gs, bad, `GameState.advanceLifeStage: ${bad}`);
  const gsAll = src('state/GameState.ts');
  assert.match(gsAll, /lifeStage: \{ \.\.\.this\._lifeStage \}/, 'el snapshot no guarda la edad');
  assert.match(gsAll, /parseLifeStage\(initial\.lifeStage, initial\.day\)/, 'GameState no lee la edad tolerante');
  const menu = body('scenes/Menus.ts', 'openLifeStage(name: string)');
  assert.doesNotMatch(menu, /advanceMinutes|midnight/, 'el menú mueve el reloj');
  assert.match(menu, /'Confirmar'/);
  assert.match(menu, /'Cancelar'/);
  assert.match(menu, /'Cerrar'/);
  assert.match(menu, /No pasan días, no hay salario ni renta, el dinero y las relaciones no cambian/);
  const menus = src('scenes/Menus.ts');
  assert.match(menus, /state\.energy \+= scaleRecovery\(out\.energy, state\.lifeStage\.age\)/, 'las actividades no escalan la recuperación');
  assert.match(menus, /state\.energy \+= scaleRecovery\(result\.energy \?\? 0, state\.lifeStage\.age\)/, 'los consumibles no escalan la recuperación');
  const phone = body('ui/Phone.ts', 'private renderHome()');
  assert.match(phone, /daysToAdvance\(/, 'el móvil no dice cuándo es el próximo avance');
  assert.match(phone, /próximo avance/);
  assert.match(phone, /años · \$\{stageOf/);
  assert.match(src('scenes/WorldScene.ts'), /else if \(target\.lifeStage\) this\.menus\.openLifeStage\(target\.name\)/, 'el calendario no abre el menú');
}

// Cada casa tiene su calendario (dato, no condicional): un spot con lifeStage y sin actividades.
{
  const homes = allLocations().filter((l) => l.home);
  assert.ok(homes.length >= 4, `sólo ${homes.length} casas`);
  for (const h of homes) {
    const cal = h.spots?.filter((s) => s.lifeStage) ?? [];
    assert.equal(cal.length, 1, `${h.id}: ${cal.length} calendarios`);
    assert.deepEqual(cal[0].activities, []);
  }
  assert.ok(!allLocations().some((l) => !l.home && l.spots?.some((s) => s.lifeStage)), 'calendario fuera de casa');
  // Y se ve: en su tile hay un reloj o un calendario de pared (sin afordancia invisible).
  for (const h of homes) {
    const cal = h.spots!.find((s) => s.lifeStage)!;
    assert.ok(h.props?.some((p) => (p.kind === 'wall-calendar' || p.kind === 'clock') && p.tx === cal.tx && p.ty === cal.ty), `${h.id}: el calendario no tiene dibujo en ${cal.tx},${cal.ty}`);
  }
}

// Envejecimiento visual (systems/Appearance.withAge): canas progresivas, arrugas y postura; ropa y peinado intactos.
{
  const base = { ...PLAYER_BASE, hairStyle: 'short' as const, cloth: '#e07a2f' };
  assert.equal(withAge(base, 18), base, 'a los 18 no cambia nada');
  assert.equal(withAge(base, 25), base);
  const greys = [18, 26, 40, 45, 55, 65, 79, 80, 99, 120].map((a) => ageLook(a).grey);
  for (let i = 1; i < greys.length; i++) assert.ok(greys[i] >= greys[i - 1], `las canas bajan: ${greys}`);
  assert.ok(ageLook(45).grey > 0 && ageLook(65).grey > ageLook(45).grey && ageLook(80).grey > ageLook(65).grey, `canas sin progresión: ${greys}`);
  assert.ok(ageLook(120).grey <= 0.9);
  assert.equal(ageLook(44).wrinkles, 0);
  assert.equal(ageLook(45).wrinkles, 1);
  assert.equal(ageLook(64).wrinkles, 1);
  assert.equal(ageLook(65).wrinkles, 2);
  assert.equal(ageLook(79).stooped, false);
  assert.equal(ageLook(80).stooped, true);
  const old = withAge(base, 80);
  assert.notEqual(old.hair, base.hair, 'sin canas a los 80');
  assert.equal(old.posture, 'stooped');
  assert.equal(old.wrinkles, 2);
  for (const k of ['cloth', 'clothDark', 'trousers', 'shoes', 'skin', 'hairStyle', 'eyes', 'build'] as const) assert.equal(old[k], base[k], `la edad cambia ${k}`);
  assert.equal(ageLook(46).grey, ageLook(47).grey, 'repinta cada cumpleaños: el paso debe ser de 5 %');
  // El jugador se pinta con su edad y se repinta al avanzar (sólo si cambia lo que se ve).
  assert.match(src('world/TextureFactory.ts'), /withUniform\(withAge\(\{[\s\S]*?\}, playerAge\), playerUniform\)/, 'el jugador no se pinta con la edad');
  assert.match(src('scenes/BootScene.ts'), /state\.on\('lifeStage', \(\) => setPlayerAge\(/, 'no se repinta al avanzar de etapa');
}

console.log('check-lifestage: OK');
