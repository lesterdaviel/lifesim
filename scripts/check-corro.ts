// «A ras de suelo» · el corro de rimas del Parque del Olmo (data/rap.ts, systems/Rap, data/streetActs.ts 'corro-olmo').
// Falla si no hay corro todos los miércoles de 19 a 21, si se mueve otro evento, si alguien pisa la pista, un banco, la
// acera o el sitio de otro, si queda gente al cerrar o con lluvia fuerte, si el cartel miente, si quien está de rival no
// es quien dice el duelo, o si una partida anterior o dañada no carga. El duelo, en scripts/check-duelo.ts. Sin Phaser.
// Llamado desde la cadena `check` de package.json. `node scripts/check-corro.ts`.
import assert from 'node:assert/strict';
import { beatLoop, BEAT_MS, LOOP_BEATS } from '../src/audio/beat.ts';
import { BUDGETS } from '../src/config/budgets.ts';
import { POPUPS } from '../src/data/popups.ts';
import { CORRO_CEDE, HOST, MCS, RAP_CAST } from '../src/data/rap.ts';
import { IDENTITIES } from '../src/systems/People.ts';
import { STREET_ACTS } from '../src/data/streetActs.ts';
import { boardAt } from '../src/systems/Boards.ts';
import { weekIndex } from '../src/systems/Calendar.ts';
import { BASE_DRAFT, newGameState } from '../src/systems/CharacterCreator.ts';
import type { Clock } from '../src/systems/Crowd.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { tilePath } from '../src/systems/Navigation.ts';
import { activePopUp, happenings, popUpProgress, posterLines, upcoming, visiblePopUp } from '../src/systems/PopUps.ts';
import { attacksOf, BOUT, emptyRap, liveAt, parseRap, RAP, rivalOf, sidesOf } from '../src/systems/Rap.ts';
import { SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { BEAT_REACH, beatLevel } from '../src/systems/Soundscape.ts';
import { crewSize } from '../src/systems/StreetActs.ts';
import { StreetLife, streetProfileFor, type Walker } from '../src/systems/StreetLife.ts';
import { forceWeather, HEAVY_RAIN, weatherAt } from '../src/systems/Weather.ts';

const WEEKS = 52;
const DRY = { rain: 0, cloud: 0, celsius: 20, wet: 0 };
const STORM = { rain: 0.9, cloud: 1, celsius: 12, wet: 0.9 };
const at = (day: number, hour: number, minute = 0): Clock => ({ day, hour, minute });
const def = POPUPS.find((p) => p.id === RAP.popup)!;
const act = STREET_ACTS.find((a) => a.id === RAP.act)!;
const loc = getLocation(def.location);
const pts = loc.points!;

// ------------------------------------------------ 1. calendario: todos los miércoles, sin mover ningún otro evento
const all = upcoming(def.location, 1, WEEKS * 7);
const mine = all.filter((e) => e.id === def.id).map((e) => e.day);
assert.equal(mine.length, WEEKS, 'no hay corro todas las semanas');
for (const d of mine) assert.equal(weekIndex(d), 2, `día ${d}: no es miércoles`);
assert.equal(all.filter((e) => mine.includes(e.day) && e.id !== def.id).length, 0, 'otro evento de Vallesco cae en miércoles');
// Regresión: es el último de la lista, así que weekPlan nunca le quita la semana a otro; el concierto sigue en sus domingos.
assert.equal(POPUPS.at(-1)!.id, def.id, 'el corro va el último: no desplaza a nadie');
const concerts = all.filter((e) => e.id === 'concierto-barrio').map((e) => e.day);
assert.ok(concerts.length >= 8 && concerts.every((d) => weekIndex(d) === 6), 'el concierto del domingo ha cambiado');
forceWeather(DRY);
assert.equal(activePopUp('district', at(concerts[0], 21))?.id, 'concierto-barrio');
const WED = mine[1];
assert.equal(activePopUp('district', at(WED, 18, 59)), undefined);
assert.ok(popUpProgress('district', at(WED, 18, 30))!.progress < 1, 'antes de las siete se está montando');
assert.equal(activePopUp('district', at(WED, 19))?.id, def.id);
assert.equal(activePopUp('district', at(WED, 20, 59))?.id, def.id);
assert.equal(activePopUp('district', at(WED, 21)), undefined);
assert.equal(visiblePopUp('district', at(WED, 21, 30)), undefined, 'el altavoz sigue puesto a las 21:30');

// ------------------------------------------------ 2. el sitio: suelo libre, sitios únicos, miradas al centro y paso
const spots = [...act.pitch, CORRO_CEDE].map((id) => ({ id, ...pts[id] }));
const speaker = def.props[0];
const keys = [...spots, speaker].map((p) => `${p.tx},${p.ty}`);
assert.equal(new Set(keys).size, keys.length, 'dos comparten sitio');
for (const p of [...spots, speaker]) {
  const ch = loc.ground[p.ty][p.tx];
  assert.ok(isWalkable(loc, p.tx, p.ty), `(${p.tx},${p.ty}) no se puede pisar`);
  assert.ok(ch !== 'k' && ch !== ',', `(${p.tx},${p.ty}) está en la pista o en la acera`);
  assert.ok(!Object.entries(pts).some(([id, o]) => !id.startsWith('CORRO_') && o.tx === p.tx && o.ty === p.ty), `(${p.tx},${p.ty}) es de otro punto`);
}
const [host, a, b] = act.pitch.map((id) => pts[id]);
assert.ok(a.ty === b.ty && a.facing === 'right' && b.facing === 'left' && a.tx < b.tx, 'los MC no están frente a frente');
assert.ok(host.tx > b.tx, 'la presentadora no está a un lado');
// Nadie del público tapa los pies de un MC: justo debajo de cada uno, el paseo libre.
for (const mc of [a, b]) assert.ok(!keys.includes(`${mc.tx},${mc.ty + 1}`), 'alguien tapa los pies de un MC');
for (let i = act.crew!.audience; i < act.pitch.length; i++) {
  const p = pts[act.pitch[i]];
  assert.equal(p.facing, p.ty < a.ty ? 'down' : 'up', `${act.pitch[i]} no mira al centro`);
}
// Con todo el corro y el altavoz puestos, se cruza el paseo de punta a punta sin pisar a nadie.
const busy = new Set(keys);
for (let x = 40; x <= 72; x++) assert.ok(!busy.has(`${x},57`) && isWalkable(loc, x, 57), `el paseo se corta en x ${x}`);
assert.ok(tilePath(loc, { tx: 41, ty: 51 }, { tx: 57, ty: 57 }), 'no se llega andando desde casa');

// ------------------------------------------------ 3. la gente: llega, forma el corro, uno tarde, y al cerrar no queda nadie
const MS_PER_MIN = 500;
const STEP = 100;
const member = (life: StreetLife): Walker[] => life.agents.filter((w) => w.gig?.def === act);
const placed = (life: StreetLife): Walker[] => member(life).filter((w) => w.staying && w.state === 'PERFORM');
function run(from: Clock, minutes: number, ceiling: number, each: (life: StreetLife, c: Clock) => void, life = new StreetLife(loc, streetProfileFor(loc.id)!, seededRng(4))): StreetLife {
  life.ceiling = ceiling;
  let t = from.hour * 60 + from.minute;
  life.populate(from, { tx: 41, ty: 57 });
  for (let i = 0; i < (minutes * MS_PER_MIN) / STEP; i++) {
    const c = at(from.day, Math.floor(t / 60), Math.floor(t % 60));
    life.update(STEP, c, { tx: 41, ty: 57 });
    each(life, c);
    t += STEP / MS_PER_MIN;
  }
  return life;
}
const report: string[] = [];
for (const [level, people] of [['low', 6], ['medium', 8], ['high', 10]] as const) {
  assert.equal(crewSize(act, BUDGETS[level].agents), act.crew!.audience + people, `${level}: público previsto`);
  let peak = 0;
  let onTime = 0;
  let left = '';
  const life = run(at(WED, 17, 50), 280, BUDGETS[level].agents, (l, c) => {
    const here = placed(l);
    peak = Math.max(peak, here.length);
    if (c.hour === 19 && c.minute === 0) onTime = here.length;
    if (c.hour < 18) assert.equal(member(l).length, 0, 'hay corro antes de montarse');
    assert.equal(new Set(here.map((w) => w.point)).size, here.length, 'dos en el mismo sitio');
    assert.ok(l.agents.length <= BUDGETS[level].agents, `${level}: ${l.agents.length} personas en la calle`);
    if (!left && c.hour >= 21 && here.length === 0) left = `${c.hour}:${String(c.minute).padStart(2, '0')}`;
  });
  assert.equal(peak, act.crew!.audience + people, `${level}: el corro no se completa (${peak})`);
  assert.ok(onTime >= act.crew!.audience + people - 2 && onTime < peak, `${level}: a las siete hay ${onTime} de ${peak} (uno llega tarde)`);
  assert.equal(member(life).length, 0, `${level}: queda gente del corro al final`);
  assert.equal(life.pathFailures, 0, 'rutas imposibles');
  report.push(`${level} ${people} (${onTime}/${peak} a las 19:00, vacío ${left})`);
}
// Llegar (o recargar) a mitad: el corro ya está formado, con la presentadora mujer y nadie repetido.
{
  const life = new StreetLife(loc, streetProfileFor(loc.id)!, seededRng(9));
  life.populate(at(WED, 19, 40), { tx: 41, ty: 57 });
  assert.equal(placed(life).length, act.pitch.length, 'al llegar a mitad falta gente');
  assert.equal(IDENTITIES[life.gigAt(act.id, HOST)!.look].gender, 'woman');
  assert.equal(new Set(life.agents.map((w) => w.look)).size, life.agents.length, 'una persona repetida');
  // Ceder el sitio y volver.
  const { yields, rival } = sidesOf(WED);
  assert.ok(life.gigAt(act.id, rival) && life.moveGig(act.id, yields, CORRO_CEDE));
  for (let i = 0; i < 60; i++) life.update(STEP, at(WED, 19, 40), { tx: 41, ty: 57 });
  assert.equal(life.gigAt(act.id, yields)?.point, CORRO_CEDE, 'quien cede no llega a su sitio de espera');
  assert.ok(life.moveGig(act.id, yields, act.pitch[yields]));
  for (let i = 0; i < 60; i++) life.update(STEP, at(WED, 19, 40), { tx: 41, ty: 57 });
  assert.equal(life.gigAt(act.id, yields)?.point, act.pitch[yields], 'quien cede no vuelve');
  // Negativo: se pone a llover fuerte y se va todo el mundo; nadie cede ya nada.
  forceWeather(STORM);
  for (let i = 0; i < 200; i++) life.update(STEP, at(WED, 19, 45), { tx: 41, ty: 57 });
  assert.equal(placed(life).length, 0, 'el corro sigue bajo un chaparrón');
  assert.equal(life.moveGig(act.id, HOST, CORRO_CEDE), false);
  assert.equal(visiblePopUp('district', at(WED, 19, 45)), undefined, 'el altavoz sigue puesto bajo un chaparrón');
  const empty = new StreetLife(loc, streetProfileFor(loc.id)!, seededRng(9));
  empty.populate(at(WED, 19, 40), { tx: 41, ty: 57 });
  assert.equal(member(empty).length, 0, 'con lluvia fuerte aparece el corro');
  forceWeather(DRY);
}

// ------------------------------------------------ 4. se descubre: cartel, tablón y móvil, con la fecha de verdad
const poster = (c: Clock): string => posterLines(def.id, c).join(' ');
assert.match(poster(at(WED - 2, 10)), new RegExp(`Próxima cita: el miércoles, día ${WED}, de 19:00 a 21:00`));
assert.match(poster(at(WED - 1, 10)), /Próxima cita: mañana/);
assert.match(poster(at(WED, 10)), /Próxima cita: hoy/);
assert.match(poster(at(WED, 19, 30)), /Ahora mismo, hasta las 21:00/);
assert.match(poster(at(WED, 21, 5)), new RegExp(`día ${WED + 7}`));
assert.ok(loc.inspects!.some((i) => i.popup === def.id), 'no hay cartel en el parque');
const board = (c: Clock) => boardAt('district', 34, 47, c).sections.find((s) => s.id === 'events')!.entries.filter((e) => e.label === def.name);
assert.deepEqual(board(at(WED - 2, 10)).map((e) => e.detail), ['miércoles 19:00–21:00']);
assert.equal(boardAt('district', 34, 47, at(WED, 19, 30)).sections.find((s) => s.id === 'events')!.entries.filter((e) => e.state === 'active').length, 1, 'el tablón lo anuncia dos veces');
assert.ok(happenings(at(WED, 10)).some((h) => h.def.id === def.id && !h.now), 'el móvil no lo anuncia');
forceWeather(null);
// El calendario trae un miércoles con lluvia fuerte de verdad: se dice y se da la cita siguiente.
const wet = mine.find((d) => [19, 19.25, 19.5, 19.75, 20, 20.25, 20.5, 20.75].every((h) => weatherAt(d, h).rain > HEAVY_RAIN));
if (wet) {
  assert.match(poster(at(wet - 1, 10)), /suspendido mañana.*lluvia fuerte.*Próxima cita/);
  assert.equal(activePopUp('district', at(wet, 19, 30)), undefined);
}
forceWeather(STORM);
assert.match(poster(at(WED, 19, 30)), /suspendido hoy/);
assert.equal(board(at(WED, 19, 30))[0].state, 'cancelled');
forceWeather(null);

// ------------------------------------------------ 5. las rondas entre los MC: cuatro por noche, alternándose, sin huecos
for (const day of [WED, WED + 7]) {
  const said: string[] = [];
  for (let m = 0; m < 120; m += 0.5) {
    const x = liveAt(day, m);
    assert.ok(x.text && x.u >= 0 && x.u < 1, `minuto ${m}: ${JSON.stringify(x)}`);
    assert.equal(x.who === HOST, x.kind === 'intro' || x.kind === 'verdict');
    if (said.at(-1) !== `${x.who}|${x.text}`) said.push(`${x.who}|${x.text}`);
  }
  assert.equal(said.length, (120 / BOUT.total) * (BOUT.turns + 2), 'faltan o sobran frases');
  const mineBars = attacksOf(day).map((x) => x.text);
  assert.ok(!said.some((s) => mineBars.some((t) => s.endsWith(t))), 'los MC gastan los ataques del jugador');
  for (const n of [1, 7, 13, 19]) {
    const who = [0, 1, 2, 3].map((k) => said[n + k][0]);
    assert.ok(who[0] !== who[1] && who[1] === who[2] && who[2] !== who[3], `turnos mal repartidos: ${who.join('')}`);
  }
}

// ------------------------------------------------ 6. quién está: Vela siempre, dos de los tres MC y el rival que dice el duelo
forceWeather(DRY);
for (let w = 1; w <= 6; w++) {
  const day = mine[w];
  const life = new StreetLife(loc, streetProfileFor(loc.id)!, seededRng(w));
  life.populate(at(day, 19, 40), { tx: 41, ty: 57 });
  const { rival, yields } = sidesOf(day);
  const [host, foe, other] = [HOST, rival, yields].map((m) => life.gigAt(act.id, m)!);
  assert.match(host.label, /^Vela/);
  assert.ok(foe.label.startsWith(rivalOf(day)), `día ${day}: de rival está ${foe.label} y no ${rivalOf(day)}`);
  assert.notEqual(foe.label, other.label);
  for (const a of [host, foe, other]) assert.equal(IDENTITIES[a.look].gender, act.crew!.cast.find((c) => c.label === a.label)!.gender, a.label);
}
forceWeather(null);
assert.deepEqual(act.crew!.cast.map((c) => c.label.split(',')[0]), [...RAP_CAST]);
assert.equal(new Set([sidesOf(WED).rival, sidesOf(WED + 7).rival]).size, 2, 'el rival no cambia de lado');

// ------------------------------------------------ 7. guardar: anterior y dañada (a medias y sin pagar dos veces, en check-duelo)
{
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  const start = newGameState(BASE_DRAFT);
  assert.ok(save.save(start));
  assert.equal('rap' in save.load()!, false, 'una partida anterior gana una clave que no tenía');
  assert.ok(save.save({ ...start, day: WED, hour: 20, minute: 10, rap: { ...emptyRap(), cheered: WED } }));
  assert.deepEqual(save.load()!.rap, { ...emptyRap(), cheered: WED });
}
const good = { rival: RAP_CAST[MCS[0]], hits: 2, won: true };
assert.deepEqual(parseRap({ v: 1, editions: { 10: good }, cheered: 10 }), { v: 1, editions: { 10: good }, cheered: 10 });
for (const bad of [null, 7, 'x', [], { editions: [good] }, { editions: { x: good } }, { editions: { 0: good } }, { editions: { 10: null } }, { editions: { 10: { ...good, hits: 9 } } }, { editions: { 10: { ...good, won: false } } }, { editions: { 10: { ...good, rival: 'Otro' } } }, { cheered: 'ayer' }]) {
  assert.deepEqual(parseRap(bad), emptyRap(), `se cuela ${JSON.stringify(bad)}`);
}

// ------------------------------------------------ 8. la base: se oye al acercarse, no satura ni chasca
assert.equal(beatLevel(0), 1);
assert.ok(beatLevel(3) > beatLevel(8) && beatLevel(8) > 0 && beatLevel(BEAT_REACH) === 0);
const loop = beatLoop(22_050);
assert.equal(loop.length, Math.round((22_050 * BEAT_MS * LOOP_BEATS) / 1000));
const peak = loop.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
assert.ok(peak > 0.3 && peak < 1, `pico ${peak}`);
assert.ok(Math.abs(loop[0]) < 0.01 && Math.abs(loop.at(-1)!) < 0.01, 'la vuelta chasca');

console.log(`check-corro: ${mine.length} miércoles, ${concerts.length} conciertos intactos; público ${report.join(' · ')}; lluvia real el día ${wet ?? '—'}; reparto, guardado y base OK`);
