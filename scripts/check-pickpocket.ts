// El carterista de la calle (systems/Pickpocket, sobre StreetLife): sólo con mucha gente alrededor y en zonas que lo permitan;
// rechazado en una calle de barrio vacía; víctima NPC o el jugador; el mismo ciclo de vida que el del metro; descanso y limpieza.
// La misma lógica que el juego, sin Phaser. Llamado desde la cadena `check` de package.json. `node scripts/check-pickpocket.ts`.
import assert from 'node:assert/strict';
import { METRO_CONFIG } from '../src/config/metro.ts';
import { ZONES, type ZoneType } from '../src/data/zones.ts';
import type { Clock } from '../src/systems/Crowd.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { crowdFactor, STREET_PICKPOCKET, StreetPickpocket, WITNESS, type Robbery } from '../src/systems/Pickpocket.ts';
import { StreetLife, streetProfileFor, type Walker } from '../src/systems/StreetLife.ts';
import { pickBystanders, REACT } from '../src/systems/Bystanders.ts';
import { incidentById, isPolice, parsePolice, POLICE, policeMemory, reachLimit, restoreIncidents } from '../src/systems/Police.ts';
import { apply as applyReputation, zoneOf } from '../src/systems/Reputation.ts';
import { REPUTATION_TRIGGERS } from '../src/data/reputation.ts';

const SAT = 6;
const TUE = 2;
const MS = 500; // ms reales por minuto de juego
const loc = getLocation('district');
const profile = streetProfileFor('district')!;
const player = { tx: 90, ty: 49 }; // la calle del Carmen

const at = (day: number, minutes: number): Clock => ({ day: day + Math.floor(minutes / 1440), hour: Math.floor((minutes % 1440) / 60), minute: minutes % 60 });

/** Una calle poblada a esa hora, lista para avanzar en pasos de 100 ms. */
function street(day: number, hour: number, seed: number, who = player): { life: StreetLife; step: (ms: number) => void } {
  const life = new StreetLife(loc, profile, seededRng(seed));
  life.pickpocket.seed(seed + 1000);
  let minutes = Math.round(hour * 60);
  let acc = 0;
  life.populate(at(day, minutes), who);
  return {
    life,
    step: (ms: number) => {
      for (let t = 0; t < ms; t += 100) {
        acc += 100;
        if (acc >= MS) {
          acc -= MS;
          minutes++;
        }
        life.update(100, at(day, minutes), who);
      }
    },
  };
}

// --------------------------------------------------- 1. la regla: sólo donde hay gente y en zonas que lo permiten
{
  // Zonas: plazas, tiendas, el metro, la noche y los eventos sí; barrio, parque, avenida, gimnasio y terrazas, no.
  const types = new Set<ZoneType>(ZONES.map((z) => z.type));
  for (const t of ['residential', 'park', 'main_road', 'gym_area', 'restaurant_area'] as const) assert.ok(types.has(t) && !STREET_PICKPOCKET.zoneWeight[t], `${t}: no debería permitir robos`);
  for (const t of ['plaza', 'commercial', 'metro', 'nightlife', 'special_event_area'] as const) assert.ok((STREET_PICKPOCKET.zoneWeight[t] ?? 0) > 0, `${t}: debería permitirlos`);
  // La densidad: nada con pocos, plena con muchos.
  assert.equal(crowdFactor(STREET_PICKPOCKET.minCrowd - 1), 0);
  assert.ok(crowdFactor(STREET_PICKPOCKET.minCrowd) > 0 && crowdFactor(STREET_PICKPOCKET.minCrowd) < 0.3);
  assert.equal(crowdFactor(STREET_PICKPOCKET.fullCrowd), 1);
  // Raro: ni con la densidad plena pasa de la probabilidad del andén de hora punta, y el descanso es más largo que el del metro.
  assert.ok(STREET_PICKPOCKET.perSecond <= METRO_CONFIG.pickpocket.perSecond.RUSH_HOUR, 'la calle no es más rara que el metro');
  assert.ok(STREET_PICKPOCKET.cooldownMs >= METRO_CONFIG.pickpocket.cooldownMs * 2, 'el descanso de la calle no es más largo');
}

// --------------------------------------------------- 2. rechazado: poca gente (madrugada) y zona de barrio
{
  const quiet = street(TUE, 4, 3);
  quiet.step(30_000);
  const r = quiet.life.pickpocket.force(player);
  assert.equal(r.ok, false, 'un robo forzado de madrugada con la calle vacía');
  assert.match(r.reason, /rechazado/);
  assert.equal(quiet.life.pickpocket.lifecycle().lifecycle, 'ELIGIBLE');
  assert.ok(quiet.life.pickpocket.stats.rejected >= 1 && quiet.life.pickpocket.stats.started === 0);
  // Y por mucha gente que haya en una zona que no lo permite (el barrio), tampoco.
  const busy = street(SAT, 19, 4);
  busy.step(20_000);
  const resid = ZONES.find((z) => z.id === 'vallesco-residencial')!;
  const only = busy.life.agents.filter((a) => a.kind === 'visitor');
  const saved = only.map((a) => [a.x, a.y] as const);
  only.forEach((a, i) => {
    a.x = resid.rects[0].tx + (i % 5);
    a.y = resid.rects[0].ty + Math.floor(i / 5);
  });
  assert.equal(busy.life.pickpocket.force(player).ok, false, 'robo forzado en una calle de barrio llena de gente');
  only.forEach((a, i) => {
    a.x = saved[i][0];
    a.y = saved[i][1];
  });
}

// --------------------------------------------------- 3. gente de sobra en una zona que lo permite: un robo de principio a fin
function runIncident(seed: number, onPlayer: boolean): { life: StreetLife; phases: string[]; robbed: Robbery[] } {
  const s = street(SAT, 19, seed);
  const robbed: Robbery[] = [];
  s.life.pickpocket.onRobbed = (r) => {
    robbed.push(r);
  };
  // Se espera a que haya un grupo de verdad (una oleada del metro, una cola): la regla es la misma que sin forzar.
  let r = { ok: false, reason: '' };
  for (let wait = 0; wait < 300 && !r.ok; wait++) {
    r = onPlayer ? s.life.pickpocket.forceOnPlayer(player) : s.life.pickpocket.force({ tx: -999, ty: -999 });
    if (!r.ok) s.step(2_000);
  }
  assert.ok(r.ok, `forzado: ${r.reason}`);
  // La fase con la que nace, antes del primer paso: si el carterista ya está al lado, ese paso lo pasa al tirón.
  const born = s.life.pickpocket.lifecycle();
  const phases: string[] = [`${born.lifecycle}/${born.phase}`];
  for (let i = 0; i < 1_800 && s.life.pickpocket.active; i++) {
    s.step(100);
    const e = s.life.pickpocket.lifecycle();
    if (phases[phases.length - 1] !== `${e.lifecycle}/${e.phase}`) phases.push(`${e.lifecycle}/${e.phase}`);
  }
  s.step(60_000); // que se vaya y se limpie
  return { life: s.life, phases, robbed };
}
{
  let completed = 0, noticedCount = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const r = runIncident(seed, false);
    assert.ok(!r.life.pickpocket.active, `seed ${seed}: el robo no se cerró (${r.phases.join(' > ')})`);
    assert.ok(r.life.agents.every((a) => !a.incident), `seed ${seed}: queda alguien marcado en el robo`);
    assert.ok(r.life.agents.every((a) => a.delay < 60_000), `seed ${seed}: alguien se queda parado para siempre`);
    assert.equal(r.life.pathFailures, 0);
    assert.equal(r.life.pickpocket.lifecycle().lifecycle, 'COOLDOWN', `seed ${seed}: sin descanso tras el robo`);
    assert.ok(r.life.pickpocket.lifecycle().cooldownLeft > 0);
    const seq = r.phases.join(' > ');
    assert.ok(seq.startsWith('SPAWNING/APPROACH'), `seed ${seed}: empieza por ${seq}`);
    if (seq.includes('ACTIVE/ATTEMPT')) {
      completed++;
      if (seq.includes('RESOLUTION/FLEE')) noticedCount++;
      else assert.ok(seq.includes('CLEANUP/LEAVE'), `seed ${seed}: ${seq}`);
    }
  }
  assert.ok(completed >= 12, `muy pocos robos llegan al tirón (${completed} de 24)`);
  assert.ok(noticedCount >= 3 && noticedCount < completed, `lo notan ${noticedCount} de ${completed}`);
  console.log(`  NPC: ${completed} de 24 llegan al tirón, ${noticedCount} descubiertos (huyen corriendo); todos acaban limpios y en descanso`);
}

// --------------------------------------------------- 4. la víctima es el jugador: se lleva efectivo (nunca más del que tiene)
{
  let robbedTimes = 0, noticed = 0, tries = 0, foiled = 0, min = Infinity, max = 0;
  for (let seed = 1; seed <= 40 && robbedTimes < 8; seed++) {
    const r = runIncident(seed, true);
    tries++;
    // Un aviso por robo como mucho: el dinero se quita una vez.
    assert.ok(r.robbed.length <= 1, `seed ${seed}: ${r.robbed.length} avisos en un robo`);
    for (const x of r.robbed) {
      // Falló y lo notó: se le dice, sin quitarle nada.
      if (x.amount === 0) {
        assert.ok(x.noticed, `seed ${seed}: aviso de un intento que no se notó`);
        foiled++;
        continue;
      }
      robbedTimes++;
      if (x.noticed) noticed++;
      min = Math.min(min, x.amount);
      max = Math.max(max, x.amount);
      assert.ok(x.amount >= METRO_CONFIG.pickpocket.cash[0] && x.amount <= METRO_CONFIG.pickpocket.cash[1], `efectivo fuera de rango: ${x.amount}`);
    }
    assert.ok(r.life.agents.every((a) => !a.incident));
  }
  assert.ok(robbedTimes >= 3, `pocos robos al jugador (${robbedTimes} en ${tries})`);
  assert.ok(foiled >= 1, 'ningún intento fallido avisa al jugador');
  console.log(`  jugador: ${robbedTimes} robos y ${foiled} intentos fallidos que nota, en ${tries} intentos (${noticed} robos notados), de ${min.toFixed(2)} a ${max.toFixed(2)} €`);
}

// --------------------------------------------------- 5. descanso: tras un robo no vuelve a salir solo hasta pasado su tiempo
{
  const s = street(SAT, 19, 7);
  let forced = false;
  for (let wait = 0; wait < 300 && !forced; wait++) {
    forced = s.life.pickpocket.force({ tx: -999, ty: -999 }).ok;
    if (!forced) s.step(2_000);
  }
  assert.ok(forced, 'nunca hubo un grupo suficiente');
  for (let i = 0; i < 1_800 && s.life.pickpocket.active; i++) s.step(100);
  const started = s.life.pickpocket.stats.started;
  s.step(STREET_PICKPOCKET.cooldownMs - 30_000);
  assert.equal(s.life.pickpocket.stats.started, started, 'otro robo antes de acabar el descanso');
  assert.equal(s.life.pickpocket.lifecycle().lifecycle, 'COOLDOWN');
  s.life.pickpocket.resetCooldown();
  assert.equal(s.life.pickpocket.lifecycle().lifecycle, 'ELIGIBLE');
  // El ciclo común: mismo id que el resto de sucesos (tipo:sitio) y sin vigilancia que acuda en la calle.
  assert.equal(s.life.pickpocket.lifecycle().id, 'pickpocket:district');
  assert.deepEqual(s.life.pickpocket.lifecycle().responders, [], 'en la calle no hay vigilancia que acuda');
}

// --------------------------------------------------- 6. por sí solo: raro, y algunas veces sí
{
  let total = 0, windows = 0, worst = 0;
  const WINDOW_MS = 20 * 60_000; // veinte minutos reales = 40 horas de juego
  // Veinte ventanas (semillas 51-70): con la tasa de ~0,2-0,3 robos por ventana (4 con la capa de ambiente y la basura, 6 sin ella, mismas
  // semillas), seis ventanas daban un 0 por puro azar una de cada cinco veces; con veinte, "nunca pasa" sólo salta si de verdad no pasa.
  for (let seed = 1; seed <= 20; seed++) {
    const s = street(SAT, 19, seed + 50);
    s.step(WINDOW_MS);
    const n = s.life.pickpocket.stats.started;
    total += n;
    worst = Math.max(worst, n);
    windows++;
    assert.ok(s.life.agents.every((a) => !a.incident || s.life.pickpocket.active), 'marcas sueltas de un robo ya cerrado');
  }
  // Unos pocos en veinte minutos reales, nunca uno tras otro: con el descanso, como mucho uno cada doce minutos.
  assert.ok(worst <= Math.ceil(WINDOW_MS / STREET_PICKPOCKET.cooldownMs) + 1, `${worst} robos en una ventana: demasiados`);
  assert.ok(total >= 1, `ningún robo en ${windows} ventanas de 20 min con la calle llena: nunca pasa`);
  assert.ok(total / windows < 2, `${(total / windows).toFixed(1)} robos por ventana: no son raros`);
  console.log(`  natural: ${total} robos en ${windows} ventanas de 20 min reales (máximo ${worst} en una) con la calle del Carmen llena`);
}

// --------------------------------------------------- 7. CITY-02: menos gente en plazas, tiendas y metro; reacciones de víctima y curioso
{
  // M1-A1: plazas, tiendas y metro, de 4 a 10; la noche y los eventos, como siempre (6 a 14).
  for (const t of ['plaza', 'commercial', 'metro'] as const) {
    assert.equal(crowdFactor(3, t), 0, `${t}: con 3`);
    assert.ok(crowdFactor(4, t) > 0, `${t}: con 4`);
    assert.equal(crowdFactor(10, t), 1, `${t}: con 10`);
  }
  for (const t of ['nightlife', 'special_event_area'] as const) {
    assert.equal(crowdFactor(5, t), 0, `${t}: con 5`);
    assert.equal(crowdFactor(14, t), 1, `${t}: con 14`);
  }

  // M1-A4 (negativo): el curioso sale de quien está libre; ocupado (robo, aviso, taxi, hablando, yéndose, en grupo, corriendo,
  // parado, personal), nunca; uno como mucho, el más cercano.
  const free = { kind: 'visitor' as const, x: 0, y: 0, vanish: false, staying: false, settled: false, delay: 0 };
  const lead = { ...free, x: 0.5 };
  const busy = [
    { ...free, incident: 'thief' }, { ...free, respond: {} }, { ...free, riding: {} }, { ...free, talking: true }, { ...free, vanish: true },
    { ...free, leader: lead }, lead, { ...free, gait: 'jog' as const }, { ...free, delay: 500 }, { ...free, kind: 'staff' as const },
  ];
  assert.deepEqual(pickBystanders(busy, { x: 0, y: 0 }, 5, 1), [], 'un curioso ocupado');
  const near = { ...free, x: 2 }, far = { ...free, x: 4 }, out = { ...free, x: 9 };
  assert.deepEqual(pickBystanders([...busy, far, out, near], { x: 0, y: 0 }, 5, 1), [near], 'el curioso libre más cercano');

  // M1-A6: el jugador no lo provoca. La misma gente quieta en una plaza y la misma semilla, con el jugador en medio o lejos:
  // el primer robo sale en el mismo segundo; y con poca gente, nunca, por mucho que el jugador esté encima.
  const plaza = ZONES.find((z) => z.type === 'plaza')!;
  const firstAt = (crowd: number, who: { tx: number; ty: number }): number => {
    const people = Array.from({ length: crowd }, (_, i) => ({ id: i, kind: 'visitor' as const, x: plaza.rects[0].tx + (i % 3), y: plaza.rects[0].ty + Math.floor(i / 3), path: [], vanish: false, staying: true, settled: false, moving: false, delay: 0, line: '' }));
    const pp = new StreetPickpocket({ location: 'test', people: () => people, zoneAt: () => plaza, approach: () => true, leave: () => true }, seededRng(81));
    for (let t = 0; t < 4 * 60 * 60_000; t += 1_000) {
      pp.update(1_000, who);
      if (pp.stats.started > 0) return t;
    }
    return -1;
  };
  const inPlaza = { tx: plaza.rects[0].tx + 1, ty: plaza.rects[0].ty + 1 };
  const near0 = firstAt(6, inPlaza), far0 = firstAt(6, { tx: -999, ty: -999 });
  assert.ok(near0 > 0 && near0 === far0, `el jugador cambia cuándo sale el robo (${near0} con él, ${far0} sin él)`);
  assert.equal(firstAt(3, inPlaza), -1, 'robo con 3 personas porque el jugador está en la plaza');
  console.log(`  jugador: primer robo a ${near0 / 1000} s con el jugador en la plaza y a ${far0 / 1000} s sin él; con 3 personas, ninguno`);

  // M1-A3/A4/A5/A7: robos vistos de principio a fin con step(): la víctima quieta ~2 s mirando al carterista y gritando,
  // un curioso libre mirándola ~3 s que luego sigue su camino, la patrulla avisada, y nada suelto al acabar.
  let seen = 0, witnessed = 0;
  // Hasta ver algunos con curioso: si no hay nadie libre cerca (sólo grupos o gente yéndose), no mira nadie, y está bien.
  for (let seed = 1; seed <= 40 && (seen < 4 || witnessed < 2); seed++) {
    const s = street(SAT, 19, seed);
    let r = { ok: false, reason: '' };
    for (let wait = 0; wait < 300 && !r.ok; wait++) {
      r = s.life.pickpocket.force({ tx: -999, ty: -999 });
      if (!r.ok) s.step(2_000);
    }
    assert.ok(r.ok, `seed ${seed}: ${r.reason}`);
    let before = new Map(s.life.agents.map((a) => [a, a.delay] as const));
    for (let i = 0; i < 1_800 && s.life.pickpocket.active && s.life.pickpocket.stats.noticed === 0; i++) {
      before = new Map(s.life.agents.map((a) => [a, a.delay] as const));
      s.step(100);
    }
    if (s.life.pickpocket.stats.noticed === 0) continue;
    seen++;
    const victim = s.life.agents.find((a) => a.incident === 'victim');
    const thief = s.life.agents.find((a) => a.incident === 'thief');
    if (victim && thief) {
      assert.ok(victim.delay > 1_500 && victim.delay <= STREET_PICKPOCKET.noticeMs, `seed ${seed}: la víctima quieta ${victim.delay} ms`);
      const dx = thief.x - victim.x, dy = thief.y - victim.y;
      const want = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
      assert.ok(victim.dir === want || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.5, `seed ${seed}: la víctima mira ${victim.dir}, el carterista está ${want}`);
      assert.ok(s.life.shoutsNow().some((x) => x.who === victim && x.text === '¡Mi cartera!'), `seed ${seed}: sin «¡Mi cartera!»`);
    }
    // M1-A5: avisada la patrulla (responders) por la misma vía de siempre.
    assert.ok(s.life.pickpocket.lifecycle().responders.length > 0 || s.life.agents.every((a) => !a.respond), `seed ${seed}: aviso sin responders`);
    const watchers = s.life.agents.filter((a) => !a.incident && !a.respond && a.delay > 2_500 && (before.get(a) ?? 0) <= 0);
    assert.ok(watchers.length <= 1, `seed ${seed}: ${watchers.length} curiosos`);
    const w = watchers[0];
    if (w) {
      witnessed++;
      assert.ok(w.delay <= STREET_PICKPOCKET.witnessMs, `seed ${seed}: el curioso quieto ${w.delay} ms`);
      const path = w.path, left = w.path.length, state = w.state;
      s.step(STREET_PICKPOCKET.witnessMs - 600);
      if (s.life.agents.includes(w)) {
        assert.ok(w.delay > 0 && w.path === path && w.path.length === left && w.state === state, `seed ${seed}: el curioso no esperó con su camino`);
        s.step(1_000);
        assert.ok(w.delay <= 0, `seed ${seed}: el curioso sigue parado (${w.delay} ms)`);
      }
    }
    for (let i = 0; i < 1_800 && s.life.pickpocket.active; i++) s.step(100);
    s.step(5_000);
    assert.ok(!s.life.pickpocket.active, `seed ${seed}: el robo no se cerró`);
    assert.ok(s.life.agents.every((a) => !a.incident), `seed ${seed}: marcas sueltas`);
    assert.ok(s.life.agents.every((a) => a.delay <= POLICE.attendMs), `seed ${seed}: alguien parado de más`);
    assert.ok(s.life.shoutsNow().length === 0, `seed ${seed}: grito que no se apaga`);
  }
  assert.ok(seen >= 3, `pocos robos vistos (${seen})`);
  assert.ok(witnessed >= 1, `ningún curioso en ${seen} robos vistos`);
  console.log(`  CITY-02: ${seen} robos vistos con la víctima quieta mirando y gritando; ${witnessed} con un curioso que mira y sigue`);
}

// --------------------------------------------------- 8. CITY-02: reacciones variadas de quien pasa (StreetLife.react)
{
  let stopped = 0, kept = 0, calls = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const s = street(SAT, 19, seed + 200);
    s.step(3_000);
    for (const a of [...s.life.agents]) {
      const free = pickBystanders(s.life.agents, a, 10, 99).filter((w) => w !== a);
      if (free.length < 1) continue;
      calls++;
      const busyBefore = new Set(s.life.agents.filter((w) => w.incident || w.respond || w.gait || w.talking));
      a.delay = 1; // como la víctima: ella ya está parada (no es su propia curiosa)
      const out = s.life.react(a, 10);
      assert.ok(out.length <= REACT.max, `seed ${seed}: ${out.length} se paran a la vez`);
      for (const w of out) {
        assert.ok(!busyBefore.has(w), `seed ${seed}: reacciona alguien ocupado`);
        assert.equal(w.delay, REACT.ms, `seed ${seed}: parado ${w.delay} ms`);
        const dx = a.x - w.x, dy = a.y - w.y;
        const want = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down';
        assert.ok(w.dir === want || Math.abs(Math.abs(dx) - Math.abs(dy)) < 0.5 || Math.hypot(dx, dy) < 0.5, `seed ${seed}: mira ${w.dir}, el suceso está ${want}`);
      }
      stopped += out.length;
      kept += free.length - out.length;
      // Recuperan: con su camino intacto, a los ~2 s vuelven a andar; nadie se queda parado.
      const paths = out.map((w) => [w, w.path, w.path.length] as const);
      s.step(REACT.ms + 200);
      for (const [w, path, left] of paths) {
        if (!s.life.agents.includes(w)) continue;
        assert.ok(w.delay <= 0, `seed ${seed}: sigue parado (${w.delay} ms)`);
        assert.ok(w.path === path && w.path.length <= left, `seed ${seed}: perdió su camino al mirar`);
      }
    }
  }
  assert.ok(calls >= 10 && stopped > 0 && kept > 0, `reacciones sin variedad: ${stopped} se paran, ${kept} siguen en ${calls} sucesos`);
  console.log(`  reacciones: en ${calls} sucesos, ${stopped} se paran ~${REACT.ms / 1000} s a mirar y ${kept} siguen su camino`);
}

// --------------------------------------------------- 9. CRIME-01: el jugador ve un robo a otra persona y decide
{
  type Ev = { kind: 'warned' | 'attended'; record: number; foiled: boolean };
  /** Una calle con el jugador movible (`me`) y los avisos de lo que cuenta (onWitness). Fixture: robo forzado a un NPC. */
  const scene = (seed: number, noPatrols = false) => {
    const prof = noPatrols ? { ...profile, patrolCap: 0 } : profile;
    const life = new StreetLife(loc, prof, seededRng(seed));
    life.pickpocket.seed(seed + 1000);
    let minutes = 19 * 60, acc = 0;
    const me = { tx: -999, ty: -999 };
    life.populate(at(SAT, minutes), me);
    if (noPatrols) for (let i = life.agents.length - 1; i >= 0; i--) if (isPolice(life.agents[i].rule?.role)) life.agents.splice(i, 1);
    const events: Ev[] = [];
    life.onWitness = (e) => events.push(e);
    const step = (ms: number, each?: () => void): void => {
      for (let t = 0; t < ms; t += 100) {
        acc += 100;
        if (acc >= MS) {
          acc -= MS;
          minutes++;
        }
        life.update(100, at(SAT, minutes), me);
        each?.();
      }
    };
    let r = { ok: false, reason: '' };
    for (let wait = 0; wait < 300 && !r.ok; wait++) {
      r = life.pickpocket.force(me);
      if (!r.ok) step(2_000);
    }
    const victim = life.agents.find((a) => a.incident === 'victim') ?? null;
    return { life, me, events, step, victim, ok: r.ok && !!victim };
  };
  const onto = (me: { tx: number; ty: number }, v: Walker, dx = 0): void => {
    me.tx = v.x + dx;
    me.ty = v.y;
  };
  /** Hasta que el tirón ya ha pasado (consumado) con la víctima aún en la calle; false si se fue antes. */
  const untilAttempt = (s: ReturnType<typeof scene>): boolean => {
    for (let i = 0; i < 1_200; i++) {
      if (!s.victim || !s.life.agents.includes(s.victim)) return false;
      if (s.life.witnessOffer({ tx: s.victim.x, ty: s.victim.y })?.consummated) return true;
      s.step(100);
    }
    return false;
  };
  const counts = { before: 0, after: 0, police: 0, far: 0, noPatrol: 0, ignore: 0, late: 0 };
  // El límite para llegar crece con el camino y nunca baja de reachMs.
  assert.equal(reachLimit(5, 2), POLICE.reachMs, 'un aviso cerca tiene menos de reachMs');
  assert.ok(reachLimit(80, 2) > POLICE.reachMs && reachLimit(80, 2) >= (80 / 2) * 1000, 'desde lejos no le da tiempo a llegar a su paso');
  assert.ok(reachLimit(120, 2) > reachLimit(80, 2), 'el límite no crece con el camino');

  for (let seed = 1; seed <= 40; seed++) {
    // 1 · Avisar antes del tirón: al tocarla, el carterista lo deja y se va corriendo; +2 una vez, sin robo.
    if (counts.before < 2) {
      const s = scene(seed + 300);
      if (s.ok && s.victim) {
        const stolen = s.life.pickpocket.stats.stolen;
        // 6 · Fuera de rango, nada.
        onto(s.me, s.victim, WITNESS.range + 1.5);
        assert.equal(s.life.witnessOffer(s.me), null, 'se ofrece fuera de rango');
        assert.equal(s.life.intervene('warn', s.me).ok, false, 'decide fuera de rango');
        onto(s.me, s.victim);
        const offer = s.life.witnessOffer(s.me);
        if (offer && !offer.consummated) {
          assert.ok(s.life.intervene('warn', s.me).ok, 'avisar antes');
          assert.equal(s.events.length, 1, 'el aviso en contacto no cuenta al momento');
          const [e] = s.events;
          assert.ok(e.kind === 'warned' && e.foiled, 'avisada antes del tirón sin evitarlo');
          const rec = incidentById(e.record)!;
          assert.ok(rec.witness === 'warn' && rec.amount === 0 && rec.victim === 'npc', `denuncia del aviso: ${JSON.stringify(rec)}`);
          assert.ok(s.life.shoutsNow().some((x) => x.who === s.victim && x.text === 'Gracias por avisarme.'), 'sin «Gracias por avisarme»');
          assert.ok(s.victim.delay > 0, 'la víctima no se para');
          // 7 · Repetir: nada más.
          assert.equal(s.life.intervene('warn', s.me).ok, false, 'segunda decisión sobre el mismo robo');
          assert.equal(s.life.intervene('police', s.me).ok, false, 'otra decisión sobre el mismo robo');
          s.step(25_000);
          assert.equal(s.events.length, 1, 'el aviso cuenta dos veces');
          assert.equal(s.life.pickpocket.stats.stolen, stolen, 'robó pese al aviso a tiempo');
          assert.ok(!s.life.pickpocket.active, 'el robo evitado no se cierra');
          assert.equal(s.life.pickpocket.stats.foiled, 1);
          counts.before++;
        }
      }
    }

    // 2 · Avisar después: lo robado se queda robado; el aviso llega al tocarla (desde 3 tiles queda pendiente), +2 una vez.
    if (counts.after < 2) {
      const s = scene(seed + 400);
      if (s.ok && s.victim && untilAttempt(s)) {
        const v = s.victim;
        onto(s.me, v, 3);
        const offer = s.life.witnessOffer(s.me)!;
        assert.ok(offer.consummated);
        assert.ok(s.life.intervene('warn', s.me).ok, 'avisar después');
        assert.equal(s.events.length, 0, 'cuenta sin haber llegado a la víctima');
        s.step(300, () => s.life.agents.includes(v) && onto(s.me, v));
        if (s.events.length === 1) {
          const [e] = s.events;
          assert.ok(e.kind === 'warned' && !e.foiled, 'después del tirón no se evita nada');
          assert.equal(incidentById(e.record)!.amount, offer.amount, 'el dinero robado cambia al avisar');
          s.step(15_000);
          assert.equal(s.events.length, 1, 'el aviso tardío cuenta dos veces');
          counts.after++;
        }
      }
    }

    // 6 · Fuera de tiempo: avisar desde lejos y no llegar nunca: pasada la ventana, se pierde sin nada.
    if (counts.late < 1) {
      const s = scene(seed + 500);
      if (s.ok && s.victim && untilAttempt(s)) {
        onto(s.me, s.victim, 3);
        if (s.life.intervene('warn', s.me).ok) {
          s.me.tx = -999;
          s.step(WITNESS.windowMs + 1_000);
          if (s.life.agents.includes(s.victim)) onto(s.me, s.victim);
          s.step(500);
          assert.equal(s.events.length, 0, 'cuenta un aviso fuera de su ventana');
          assert.equal(s.life.witnessOffer(s.me), null, 'se ofrece pasada la ventana');
          counts.late++;
        }
      }
    }

    // 3 · Llamar con patrulla: se apunta, va una de verdad (sin teletransporte) y +3 sólo cuando atiende; una vez.
    if (counts.police < 1 || counts.far < 1) {
      const s = scene(seed + 600);
      if (s.ok && s.victim) {
        onto(s.me, s.victim);
        const r = s.life.intervene('police', s.me);
        assert.ok(r.ok && r.record !== undefined, 'llamar');
        const rec = incidentById(r.record!)!;
        assert.equal(rec.witness, 'police');
        if (r.sent) {
          const team = s.life.responding.filter((a) => a.respond?.incident === rec.id);
          const start = team.map((a) => ({ a, x: a.x, y: a.y }));
          let maxJump = 0;
          // El tiempo que se le da a cada agente: su camino a su paso con holgura (Police.reachLimit), no 40 s fijos.
          const limit = Math.max(POLICE.reachMs, ...team.map((a) => a.respond?.limit ?? 0));
          const far = limit > POLICE.reachMs;
          s.step(limit + POLICE.chaseMs + POLICE.detainMs + POLICE.attendMs + 5_000, () => {
            for (const p of start) {
              maxJump = Math.max(maxJump, Math.hypot(p.a.x - p.x, p.a.y - p.y));
              p.x = p.a.x;
              p.y = p.a.y;
            }
          });
          assert.ok(maxJump < 1, `la patrulla salta ${maxJump.toFixed(2)} tiles en 100 ms`);
          const attended = s.events.filter((e) => e.kind === 'attended');
          assert.ok(attended.length <= 1, 'la atención cuenta dos veces');
          assert.equal(attended.length === 1, rec.attended, 'reputación sin atención efectiva (o al revés)');
          // Un robo, una denuncia: el aviso de la víctima (si lo notó) no abre otra (con el descanso de 12 min no hay otro robo).
          assert.equal(policeMemory().incidents.filter((x) => x.id > rec.id).length, 0, 'el mismo robo abre otra denuncia');
          if (attended.length === 1) counts.police++;
          // Desde lejos (más camino del que cabe en 40 s): ahora llega y atiende.
          if (attended.length === 1 && far) counts.far++;
        }
      }
    }

    // 4 · Llamar sin patrullas: queda apuntado, sin simular nadie que vaya ni reputación.
    if (counts.noPatrol < 1) {
      const s = scene(seed + 700, true);
      if (s.ok && s.victim) {
        onto(s.me, s.victim);
        const r = s.life.intervene('police', s.me);
        assert.ok(r.ok && r.sent === false, `sin patrullas: ${JSON.stringify(r)}`);
        s.step(POLICE.reachMs + 5_000);
        assert.equal(s.events.length, 0, 'reputación sin patrulla');
        const rec = incidentById(r.record!)!;
        assert.ok(rec.witness === 'police' && !rec.attended, 'sin patrullas consta atendido');
        counts.noPatrol++;
      }
    }

    // 5 · No involucrarse: nada cambia; el robo sigue y se resuelve solo (10); no se vuelve a ofrecer.
    if (counts.ignore < 1) {
      const s = scene(seed + 800);
      if (s.ok && s.victim) {
        onto(s.me, s.victim);
        assert.ok(s.life.intervene('ignore', s.me).ok, 'ignorar');
        assert.equal(s.life.witnessOffer(s.me), null, 'se vuelve a ofrecer tras ignorarlo');
        const started = s.life.pickpocket.stats.started;
        s.step(30_000, () => s.life.agents.includes(s.victim!) && onto(s.me, s.victim!));
        assert.ok(!s.life.pickpocket.active, 'el robo ignorado no se resuelve solo');
        assert.equal(s.life.pickpocket.stats.foiled, 0, 'ignorar lo evitó');
        assert.equal(s.events.length, 0, 'ignorar da reputación');
        assert.equal(s.life.pickpocket.stats.started, started, 'otro robo en la misma calle');
        counts.ignore++;
      }
    }
    if (Object.values(counts).every((n) => n >= 1) && counts.before >= 2 && counts.after >= 2) break;
  }
  assert.ok(counts.before >= 1 && counts.after >= 1 && counts.police >= 1 && counts.far >= 1 && counts.noPatrol >= 1 && counts.ignore >= 1 && counts.late >= 1, `casos sin cubrir: ${JSON.stringify(counts)}`);

  // 8 · Guardar y cargar: la decisión va en la denuncia (systems/Police) y sobrevive; ninguna referencia a NPC.
  const mem = JSON.parse(JSON.stringify(policeMemory()));
  const decided = mem.incidents.filter((r: { witness?: string }) => r.witness);
  assert.ok(decided.length >= 3, 'no se guarda ninguna decisión');
  assert.ok(decided.every((r: Record<string, unknown>) => Object.values(r).every((x) => typeof x !== 'object')), 'una referencia viva en lo guardado');
  restoreIncidents(parsePolice(mem));
  for (const r of decided) assert.equal(incidentById(r.id)?.witness, r.witness, `denuncia ${r.id}: la decisión no sobrevive a la carga`);
  // Una partida de antes (sin `witness`) carga igual.
  assert.equal(parsePolice({ incidents: [{ id: 1, at: 5, amount: 0, location: 'district', zone: 'x', victim: 'npc' }], nextId: 2 })!.incidents[0].witness, undefined);
  // Cambiar de mapa: una calle nueva no trae robos de la anterior que ofrecer.
  const fresh = new StreetLife(loc, profile, seededRng(9));
  assert.equal(fresh.witnessOffer({ tx: 90, ty: 49 }), null, 'un robo de otra visita');
  // 9 · Sin duplicar reputación: la misma clave dos veces (recargar, volver a entrar) no suma otra vez.
  const zone = zoneOf('district');
  const once = applyReputation({}, zone, REPUTATION_TRIGGERS['witness-warn'].delta, 'witness:7', 1);
  const twice = applyReputation(once, zone, REPUTATION_TRIGGERS['witness-police'].delta, 'witness:7', 2);
  assert.ok(zone && twice[zone].value === REPUTATION_TRIGGERS['witness-warn'].delta, 'la misma denuncia da reputación dos veces');
  console.log(`  CRIME-01: avisar antes ${counts.before} (evitado, +2) · después ${counts.after} (+2, dinero robado) · fuera de tiempo ${counts.late} · policía con patrulla atendida ${counts.police} (+3 al atender; desde lejos, más de 40 s: ${counts.far}) · sin patrulla ${counts.noPatrol} · ignorar ${counts.ignore}; guardar/cargar y sin duplicar, OK`);
}

console.log('check-pickpocket: sólo con mucha gente y en zonas que lo permiten, rechazado donde no, víctima NPC o jugador, ciclo común, descanso y limpieza, OK');
