// Sin Phaser: lo usan WorldScene y scripts/check-npc-vitality.ts.
import type { TilePoint } from '../types/game.ts';
import { CHARACTERS, type Routine } from '../data/characters.ts';
import { getNpc } from '../data/npcs.ts';
import { NAMED_PEOPLE } from '../data/namedPeople.ts';
import { characterDay, tripsOf, type Whereabouts } from './Characters.ts';
import { stageOf } from './LifeStage.ts';
import { ageOf, effectiveDef, type NpcLifeState } from './NpcAging.ts';
import { RECOVERY } from './Recovery.ts';

/**
 * NPC-VITALITY-01 · Identidad y nivel de simulación de los personajes con nombre.
 *
 * El perfil no se guarda: es una vista de lo que ya hay (CHARACTERS, data/npcs, NAMED_PEOPLE, NpcAging). La
 * ubicación sigue siendo una función del reloj (Characters.whereabouts); el LOD sólo decide cada cuánto se vuelve a
 * calcular para quien nadie ve.
 */

const DAY = 24 * 60;

export interface NpcProfile {
  id: string;
  name: string;
  age: number;
  /** LifeStage.stageOf(age).id */
  stage: string;
  occupation?: string;
  personality?: string;
  /** Portal donde duerme (con la mudanza de NpcAging aplicada). */
  home: string;
  /** Punto de su trabajo o estudio (CharacterDef.workplace), si lo tiene. */
  workplace?: string;
  /** Id de aspecto de data/npcs.ts. */
  look: string;
  routines: readonly Routine[];
}

/** El perfil de un personaje con rutina; undefined para el resto (multitud, NPC fijos). */
export function profileOf(npc: string, life?: NpcLifeState): NpcProfile | undefined {
  const base = CHARACTERS.find((c) => c.npc === npc);
  if (!base) return undefined;
  const def = effectiveDef(base, life);
  const who = NAMED_PEOPLE[npc];
  const look = getNpc(npc);
  const age = ageOf(life, npc);
  return { id: npc, name: look.name, age, stage: stageOf(age).id, occupation: who?.work, personality: who?.temperament, home: def.home, workplace: def.workplace, look: look.id, routines: def.routines };
}

/**
 * El bloque de la rutina activo a ese minuto: el de la parada `index`, desde que sale hacia ella (`from`, exclusivo)
 * hasta que sale hacia la siguiente (`to`, inclusivo), en minutos del día. Los bloques cubren el día entero sin huecos ni solapes (los de
 * madrugada dan la vuelta a medianoche), así que siempre hay uno.
 */
export function activeBlock(routine: Routine, absMinute: number): { index: number; from: number; to: number } {
  const trips = tripsOf(routine);
  const t = ((absMinute % DAY) + DAY) % DAY;
  const starts = trips.map((tr) => (((tr.arrive - tr.travel) % DAY) + DAY) % DAY);
  let index = 0;
  let best = Infinity;
  starts.forEach((s, i) => {
    // Justo al minuto de salir aún está en la parada anterior (como Characters.locate): el bloque es (from, to].
    const since = (t - s + DAY) % DAY || DAY;
    if (since < best) {
      best = since;
      index = i;
    }
  });
  return { index, from: starts[index], to: starts[(index + 1) % starts.length] };
}

export type SimLod = 0 | 1 | 2;

/**
 * Umbrales del LOD. Ajustados en scripts/check-npc-vitality.ts, no definitivos:
 * - enter0: margen (tiles) sobre RECOVERY.view para pasar a LOD 0; siempre fuera de cámara, así que nadie cambia de
 *   nivel a la vista.
 * - hysteresis: tiles de más para salir de LOD 0 (evita el vaivén en el borde).
 * - lod1Ms / lod2GameMin: cada cuánto se recalcula en LOD 1 (ms reales) y en LOD 2 (minutos de juego). Con 2 min
 *   de juego por segundo y ~2 tiles/min, ambos dejan la posición como mucho ~1 tile atrasada (< 1,5: no se lee
 *   como salto al volver a LOD 0, que recalcula en el mismo fotograma).
 */
export const LOD_CONFIG = { enter0: 4, hysteresis: 4, lod1Ms: 250, lod2GameMin: 0.5 } as const;

const within = (at: TilePoint, player: TilePoint, margin: number): boolean =>
  Math.abs(at.tx - player.tx) <= RECOVERY.view.tx + margin && Math.abs(at.ty - player.ty) <= RECOVERY.view.ty + margin;

/**
 * Nivel de simulación. 0: aquí, a la vista o cerca (también dentro de un portal cuya puerta está cerca: puede salir
 * por ella a la vista); 1: aquí pero lejos, dentro o fuera; 2: en otro sitio. Hablando o parado por una charla
 * (`held`), siempre 0. Entre enter0 y enter0 + hysteresis se queda en el que estaba (de 2, pasa a 1).
 */
export function lodOf(prev: SimLod, w: Whereabouts | null, here: string, player: TilePoint, talking: boolean, held = false): SimLod {
  if (talking || held || !w) return 0;
  if (w.location !== here) return 2;
  // Dentro de un portal cuenta su puerta: si está cerca, LOD 0, para que al salir se le vea en el umbral y no ya fuera.
  if (within(w, player, LOD_CONFIG.enter0)) return 0;
  if (!within(w, player, LOD_CONFIG.enter0 + LOD_CONFIG.hysteresis)) return 1;
  return prev === 2 ? 1 : prev;
}

export interface LodStamp {
  /** Ms reales (scene.time.now). */
  ms: number;
  /** Minuto absoluto de partida. */
  min: number;
}

/** ¿Toca recalcular? LOD 0, siempre; 1, cada lod1Ms; 2, cada lod2GameMin de juego o al cambiar de día. Un salto de reloj (dormir, recargar), siempre. */
export function updateDue(level: SimLod, last: LodStamp | null, now: LodStamp): boolean {
  if (level === 0 || !last) return true;
  const gameMin = now.min - last.min;
  if (gameMin < 0 || gameMin >= LOD_CONFIG.lod2GameMin || characterDay(now.min) !== characterDay(last.min)) return true;
  return level === 1 && now.ms - last.ms >= LOD_CONFIG.lod1Ms;
}
