// QA-METRO: los pasajeros del andén no pisan el fondo negro ni la vía, en ninguna estación.
//
// El defecto: entities/Walker se movía con velocidad de física (Arcade). Cuando WorldScene.update sale antes de
// MetroSystem.update (menú de la máquina de billetes, mapa, panel de atención, fundido al irse), la física seguía
// integrando esa velocidad y el pasajero cruzaba paredes hasta salir del mapa. Reproducido en el navegador: con el
// menú abierto 8 s, pasajeros en x = 535, x = -173, y = -180 en un mapa de 352 × 240.
//
// Esta prueba, sin Phaser, separa los dos relojes del motor igual que el juego: la IA (PassengerAI.update →
// Walker.step) y el tic de física, que corre siempre. Con «pausas» de la escena intercaladas, recorre todas las
// estaciones con la IA y el tren reales y exige que cada posición visible sea suelo del andén (isStandable, y de la
// línea amarilla hacia abajo). Control positivo: el modelo antiguo (velocidad) sale del mapa en el mismo escenario.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { METRO_CONFIG, CROWD_PROFILES } from '../src/config/metro.ts';
import { TILE } from '../src/config/constants.ts';
import { allLocations, isStandable } from '../src/systems/LocationSystem.ts';
import { PassengerAI, type PassengerWorld, type StationLayout } from '../src/systems/PassengerAI.ts';
import { TrainSystem } from '../src/systems/TrainSystem.ts';
import { stepToward } from '../src/entities/walkStep.ts';
import type { Walker } from '../src/entities/Walker.ts';
import type { LocationDef, MetroDef, TilePoint, Vec2 } from '../src/types/game.ts';

// Geometría del tren (entities/Train + world/TextureFactory, que importan Phaser): 3 coches de 6 tiles, puertas a 24 y 72.
const CAR_W = TILE * 6;
const TRAIN_LENGTH = CAR_W * 3;
const DOOR_OFFSETS = [0, 1, 2].flatMap((car) => [24, 72].map((cx) => car * CAR_W + cx));

/** Igual que MetroSystem: pies del NPC dentro de un tile. */
const at = (p: TilePoint): Vec2 => ({ x: p.tx * TILE + TILE / 2, y: p.ty * TILE + 13 });

/** El Walker de verdad sin render: `legacy` es el modelo de antes (velocidad que integra el tic de física). */
class SimWalker {
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  visible = false;
  active = true;
  path: Vec2[] = [];
  speed = 0;
  readonly legacy: boolean;
  constructor(legacy: boolean) { this.legacy = legacy; }
  get moving(): boolean { return this.path.length > 0; }
  get destination(): Vec2 | undefined { return this.path.at(-1); }
  setLook(): void {}
  face(): void {}
  setIcon(): void {}
  say(): void {}
  sit(): void {}
  place(p: Vec2): void { this.x = p.x; this.y = p.y; this.vx = this.vy = 0; this.visible = true; }
  walk(path: Vec2[], speed: number): void { this.path = path.slice(); this.speed = speed; }
  halt(): void { this.path = []; this.vx = this.vy = 0; }
  hide(): void { this.halt(); this.visible = false; }
  step(deltaMs: number): boolean {
    const target = this.path[0];
    if (!target) return false;
    const d = Math.hypot(target.x - this.x, target.y - this.y);
    if (d <= Math.max(1, (this.speed * deltaMs) / 1000)) {
      this.x = target.x; this.y = target.y; this.vx = this.vy = 0;
      this.path.shift();
      return this.path.length === 0;
    }
    if (this.legacy) {
      this.vx = ((target.x - this.x) / d) * this.speed;
      this.vy = ((target.y - this.y) / d) * this.speed;
    } else {
      const next = stepToward(this, target, this.speed, deltaMs);
      this.x = next.x; this.y = next.y;
    }
    return false;
  }
  /** El tic de Arcade: corre cada frame, actualice la escena a los pasajeros o no. */
  physics(deltaMs: number): void {
    if (!this.visible) return;
    this.x += (this.vx * deltaMs) / 1000;
    this.y += (this.vy * deltaMs) / 1000;
  }
}

function layoutOf(metro: MetroDef, mapWidth: number): { layout: StationLayout; stopX: number } {
  const stopX = Math.round((mapWidth - TRAIN_LENGTH) / 2);
  const gateRow = metro.gates[0]?.ty ?? Infinity;
  return {
    stopX,
    layout: {
      entrance: at(metro.entrance),
      gates: metro.gates.map((g) => ({ gate: at(g), lobby: at({ tx: g.tx, ty: g.ty + 1 }) })),
      walkY: at({ tx: 0, ty: metro.walkRow }).y,
      edgeY: metro.edgeRow * TILE + 12,
      spots: metro.waitingSpots.map((p) => ({ at: at(p), front: p.ty === metro.walkRow })),
      seats: metro.seats.map((p) => ({ x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE })),
      signs: metro.signSpots.map((s) => ({ at: at(s), facing: s.facing, platform: s.ty < gateRow })),
      doorXs: DOOR_OFFSETS.map((o) => stopX + o),
    },
  };
}

/** Suelo del andén donde puede verse a alguien: transitable o su banco, y nunca por encima de la línea amarilla. */
function onFloor(loc: LocationDef, metro: MetroDef, p: Vec2): boolean {
  const tx = Math.floor(p.x / TILE);
  const ty = Math.floor((p.y - 1) / TILE);
  return ty >= metro.edgeRow && isStandable(loc, tx, ty);
}

/** Varios minutos de estación con la escena «parada» (menú, mapa) a ratos. Devuelve las posiciones fuera del suelo. */
function simulate(loc: LocationDef, legacy: boolean, seed: number): string[] {
  const metro = loc.metro!;
  const mapWidth = loc.ground[0].length * TILE;
  const { layout, stopX } = layoutOf(metro, mapWidth);
  let s = seed;
  const rnd = (): number => ((s = (s * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648);
  const realRandom = Math.random;
  Math.random = rnd;
  try {
    const train = new TrainSystem(METRO_CONFIG, { enterX: mapWidth + TILE, stopX, exitX: -TRAIN_LENGTH - TILE }, false);
    train.setWait(4_000);
    const spots = new Set<number>();
    const seats = new Set<number>();
    const passengers: PassengerAI[] = [];
    const world = {
      train, layout, cfg: METRO_CONFIG, profile: CROWD_PROFILES.RUSH_HOUR, mood: 'HECTIC',
      claimSpot: () => {
        const free = layout.spots.map((_, i) => i).filter((i) => !spots.has(i));
        const i = free.length ? free[Math.floor(rnd() * free.length)] : Math.floor(rnd() * layout.spots.length);
        spots.add(i);
        return i;
      },
      releaseSpot: (i: number) => spots.delete(i),
      claimSeat: () => {
        const i = layout.seats.findIndex((_, k) => !seats.has(k));
        if (i >= 0) seats.add(i);
        return i;
      },
      releaseSeat: (i: number) => seats.delete(i),
      canEnter: () => passengers.filter((p) => p.state !== 'OFFSTAGE').length < 11,
      newcomer: () => ({ archetype: (['CALM', 'RUSHED', 'DISTRACTED'] as const)[Math.floor(rnd() * 3)], look: { id: 'qa' } }),
      talkPartner: (asker: PassengerAI) => passengers.find((p) => p !== asker && p.idleWaiting) ?? null,
      exitingNear: () => false,
      note: () => {},
      flagTrack: () => {},
      stopId: () => null,
      trainHeading: () => 1,
    } as unknown as PassengerWorld;
    const walkers: SimWalker[] = [];
    for (let i = 0; i < METRO_CONFIG.passengerPool; i++) {
      const w = new SimWalker(legacy);
      walkers.push(w);
      const p = new PassengerAI(w as unknown as Walker, world);
      passengers.push(p);
      if (i < 5) p.startWaiting();
      else p.startOffstage(i < 10 ? rnd() * 6_000 : Infinity);
    }

    const bad: string[] = [];
    const dt = 16;
    for (let t = 0; t < 6 * 60_000; t += dt) {
      // La escena se para 3 s de cada 20 (un menú, el mapa): sólo corre la física.
      const sceneRuns = t % 20_000 >= 3_000;
      if (sceneRuns) {
        train.update(dt);
        if (train.doorsOpen) {
          const off = passengers.find((p) => p.waitingForTrain);
          if (off && rnd() < 0.05) off.alight(layout.doorXs[Math.floor(rnd() * layout.doorXs.length)]);
        }
        for (const p of passengers) p.update(dt);
      }
      for (const w of walkers) w.physics(dt);
      for (const [i, w] of walkers.entries()) {
        if (w.visible && !onFloor(loc, metro, w) && bad.length < 5) {
          bad.push(`${loc.id} t=${(t / 1000).toFixed(1)}s pasajero ${i} ${passengers[i].state} en (${Math.round(w.x)}, ${Math.round(w.y)})`);
        }
      }
    }
    return bad;
  } finally {
    Math.random = realRandom;
  }
}

const stations = allLocations().filter((l) => l.metro);
assert.ok(stations.length >= 2, 'hay varias estaciones');

// 1. stepToward: nunca se pasa ni se mueve sin tiempo.
assert.deepEqual(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, 50, 0), { x: 0, y: 0 });
assert.deepEqual(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, 50, 100), { x: 5, y: 0 });
assert.deepEqual(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, 50, 10_000), { x: 10, y: 0 });
assert.deepEqual(stepToward({ x: 0, y: 0 }, { x: 10, y: 0 }, 50, 100, 0), { x: 0, y: 0 });

// 2. Control positivo: el modelo de antes reproduce el defecto (alguien acaba fuera del suelo).
const legacyBad = stations.flatMap((loc) => simulate(loc, true, 7));
assert.ok(legacyBad.length > 0, 'el modelo de velocidad debía salirse del andén con la escena parada');
console.log(`control (modelo antiguo): ${legacyBad.length}+ posiciones fuera, p. ej. ${legacyBad[0]}`);

// 3. El modelo actual, en todas las estaciones y con varias semillas: siempre sobre el andén.
for (const loc of stations) {
  for (const seed of [1, 7, 42]) {
    const bad = simulate(loc, false, seed);
    assert.deepEqual(bad, [], `fuera del andén:\n${bad.join('\n')}`);
  }
}

// 4. El Walker real usa ese paso y no deja velocidad de física (la causa raíz).
const walkerSrc = readFileSync(new URL('../src/entities/Walker.ts', import.meta.url), 'utf8');
assert.ok(walkerSrc.includes('stepToward('), 'Walker.step debe mover con stepToward');
assert.ok(!/setVelocity\(/.test(walkerSrc), 'Walker no debe moverse con velocidad de física');

console.log(`walker-bounds ok: ${stations.length} estaciones × 3 semillas, 6 min con la escena parada a ratos, nadie fuera del andén`);
