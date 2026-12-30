// Sin Phaser: lo usan GameState, SaveSystem, scenes/BootScene y scripts/check-npc-aging.ts.
/**
 * BIO-03a · Los personajes con nombre envejecen con el jugador: cada avance confirmado de etapa
 * (GameState.advanceLifeStage, id `etapa:<edad>` de LifeStage.lifeStageEntryId) les suma un año, una sola vez.
 * Nada más los mueve: ni el reloj, ni cargar, ni cambiar de modo. La gente anónima (systems/Population) no envejece
 * por individuo ni se guarda.
 *
 * Modo: envejecen igual en 'full' y en 'free', y el retiro a partir de RETREAT_AGE (90) también vale en los dos.
 *
 * BIO-03b · En cada avance, como mucho UNA transición por personaje, elegida con semilla ('npc-life', npc, avance):
 * cambio de turno (otra rutina suya fija), jubilación (su rutina `retired`), mudanza (data/npcHomes.ts) o retiro.
 * Con un plan pendiente con el jugador o un día fijado por su historia, se aplaza (deferred) y se reintenta en el
 * avance siguiente. Qué rutina manda cada día lo decide un solo helper puro: forcedFor (historia > compañero > edad).
 */

import { NAMED_PEOPLE } from '../data/namedPeople.ts';
import { CHARACTERS, type CharacterDef, type Routine } from '../data/characters.ts';
import { homesFor, type NpcHome } from '../data/npcHomes.ts';
import { getNpc } from '../data/npcs.ts';
import { MAX_AGE } from './LifeStage.ts';
import { adoptDef, outingOn } from './Characters.ts';
import { weekIndex } from './Calendar.ts';
import { hashSeed, seededRng } from './MetroDaily.ts';
import { routineOn, type NamedStory, type StoryState } from './Story.ts';
import { routineId as mateRoutineId, type RoommateState } from './Roommate.ts';
import { activePlan, type PhoneState } from './Phone.ts';
import type { NewDiaryEntry } from './Diary.ts';

/**
 * Quién envejece. Fuera, por ahora: kevin (su vida la lleva systems/Roommate) y noa, amaia y yasmin (sus rutinas
 * de embarazo, data/pregnancy.ts y data/characters.ts `stage`, mandan en sus fases).
 */
export const AGING_NPCS: readonly string[] = ['sara', 'ada', 'jeff', 'angel'];

/** Edad de reserva si NAMED_PEOPLE no trae la del personaje. */
export const ADULT_DEFAULT_AGE = 30;

/** Ids de avance recordados por personaje: los avances sólo suben, así que basta con los últimos. */
export const APPLIED_KEEP = 6;

/** Desde esta edad se jubila (si tiene rutina `retired`). */
export const RETIRE_AGE = 65;
/** Desde esta edad se retira: deja de hacer vida por el barrio (en 'full' y en 'free'). */
export const RETREAT_AGE = 90;
/** Probabilidad de que un avance traiga un cambio de turno o una mudanza. */
export const CHANGE_CHANCE = 0.35;

export type NpcLifeKind = 'turno' | 'jubilacion' | 'mudanza' | 'retiro';
const KINDS: readonly NpcLifeKind[] = ['turno', 'jubilacion', 'mudanza', 'retiro'];

export interface NpcLifeEntry {
  age: number;
  applied: string[];
  /** Su portal si se ha mudado (data/npcHomes.ts). */
  home?: string;
  /** Rutina suya (Routine.id) que manda los días de su calendario. */
  turno?: string;
  retired?: true;
  /** Retirado: fuera del mundo, del móvil y de la agenda; su id, diario y relación se quedan. */
  withdrawn?: true;
  /** Transición aplazada y por qué; se reintenta en el avance siguiente. */
  deferred?: { reason: string; advance: string; kind: NpcLifeKind };
}

export interface NpcLifeState {
  v: 1;
  npcs: Record<string, NpcLifeEntry>;
}

export const emptyNpcLife = (): NpcLifeState => ({ v: 1, npcs: {} });

/** El personaje de una variante de aspecto (WeatherLooks: `sara~light`, `sara~p1`): todo lo que va antes de `~`. */
export const baseId = (id: string): string => id.replace(/~.*$/, '');

export const baseAge =(id: string): number => NAMED_PEOPLE[id]?.age ?? ADULT_DEFAULT_AGE;

export const ageOf = (state: NpcLifeState | undefined, id: string): number => state?.npcs[id]?.age ?? baseAge(id);

/** Un año más a cada AGING_NPCS por el avance `advanceId`; si ya lo tenía, nada (devuelve el mismo estado). */
export function applyAdvance(state: NpcLifeState | undefined, advanceId: string): NpcLifeState {
  const cur = state ?? emptyNpcLife();
  if (AGING_NPCS.every((id) => cur.npcs[id]?.applied.includes(advanceId))) return cur;
  const npcs = { ...cur.npcs };
  for (const id of AGING_NPCS) {
    const prev = npcs[id];
    if (prev?.applied.includes(advanceId)) continue;
    npcs[id] = { ...prev, age: Math.min(MAX_AGE, ageOf(cur, id) + 1), applied: [...(prev?.applied ?? []), advanceId].slice(-APPLIED_KEEP) };
  }
  return { v: 1, npcs };
}

// ---------------------------------------------------------------- rutinas y casa efectivas

const baseDef = (npc: string): CharacterDef | undefined => CHARACTERS.find((c) => c.npc === npc);

/** Su rutina de jubilado (Routine.retired), si tiene. */
export const retiredRoutine = (npc: string): Routine | undefined => baseDef(npc)?.routines.find((r) => r.retired);

/** Rutinas que pueden ser su turno: suyas, sueltas y sin lluvia, historia, embarazo, plan ni jubilación. */
export const turnoOptions = (npc: string): Routine[] =>
  baseDef(npc)?.routines.filter((r) => !r.story && !r.stage && !r.outing && !r.rain && !r.retired) ?? [];

const EFFECTIVE = new Map<string, CharacterDef | null>();

/** La misma definición con otra casa: sus paradas en casa pasan al portal nuevo. Planeada (adoptDef); lanza si no cuadra. */
function moved(def: CharacterDef, home: string): CharacterDef {
  const swap = (r: Routine): Routine => ({ ...r, stops: r.stops.map((s) => (s.point === def.home ? { ...s, point: home } : s)) });
  const next: CharacterDef = { ...def, home, routines: def.routines.map(swap) };
  adoptDef(next);
  return next;
}

/** La definición con la que vive hoy (con su casa nueva si se mudó). Memoizada; si no cuadra, la de siempre. */
export function effectiveDef(def: CharacterDef, life: NpcLifeState | undefined): CharacterDef {
  const home = life?.npcs[def.npc]?.home;
  if (!home || home === def.home) return def;
  const key = `${def.npc}|${home}`;
  if (!EFFECTIVE.has(key)) {
    try {
      EFFECTIVE.set(key, moved(def, home));
    } catch {
      EFFECTIVE.set(key, null);
    }
  }
  return EFFECTIVE.get(key) ?? def;
}

export const isWithdrawn = (life: NpcLifeState | undefined, npc: string): boolean => !!life?.npcs[npc]?.withdrawn;

export interface ForcedContext {
  story?: NamedStory;
  roommate?: RoommateState | null;
  npcLife?: NpcLifeState;
}

/**
 * La rutina que manda ese día, la misma para el mundo (WorldScene.storyPicker), la agenda y el móvil
 * (Opportunities.whereNow): su historia; si no tiene, la del compañero de piso; si no, la de su edad (jubilado, o su
 * turno los días de su calendario). Sin nada, undefined: la del calendario.
 */
export function forcedFor(npc: string, day: number, ctx: ForcedContext): string | undefined {
  const fixed = ctx.story ? routineOn(ctx.story, day) : mateRoutineId(ctx.roommate, npc, day);
  if (fixed !== undefined) return fixed;
  const own = ageRoutine(npc, day, ctx.npcLife);
  if (own !== undefined || !ctx.npcLife || ctx.story) return own;
  // Había quedado con alguien que hoy no puede: nadie va solo a un plan de dos.
  const outing = baseDef(npc)?.routines.find((r) => r.outing && r.days.includes(weekIndex(day)))?.outing;
  if (!outing || outingOn(outing, day) !== 'kept' || outingStatus(outing, day, ctx.npcLife) === 'kept') return undefined;
  return turnoOptions(npc).find((r) => r.days.includes(weekIndex(day)))?.id;
}

/** La rutina que manda por su edad (jubilado, o su turno los días de su calendario). */
function ageRoutine(npc: string, day: number, state: NpcLifeState | undefined): string | undefined {
  const life = state?.npcs[npc];
  if (!life || life.withdrawn) return undefined;
  if (life.retired) return retiredRoutine(npc)?.id;
  if (life.turno && turnoOptions(npc).find((r) => r.id === life.turno)?.days.includes(weekIndex(day))) return life.turno;
  return undefined;
}

/**
 * Cómo queda ese día un plan entre personajes: sale, lo anula la lluvia o a uno le han cambiado el turno. Null si ese día
 * no habían quedado, o si alguno ya no sale (jubilado o retirado): entonces no hay plan que contar.
 */
export function outingStatus(outing: string, day: number, life: NpcLifeState | undefined): 'kept' | 'lluvia' | 'turno' | null {
  const going = CHARACTERS.filter((c) => c.routines.some((r) => r.outing === outing && r.days.includes(weekIndex(day))));
  const on = going.length ? outingOn(outing, day) : null;
  if (!on || going.some((c) => life?.npcs[c.npc]?.withdrawn || life?.npcs[c.npc]?.retired)) return null;
  return on === 'kept' && going.some((c) => ageRoutine(c.npc, day, life) !== undefined) ? 'turno' : on;
}

// ---------------------------------------------------------------- el avance

export interface AdvanceNpcsContext {
  /** Día y minuto absoluto del avance. */
  day: number;
  now: number;
  stories: StoryState;
  phone: PhoneState;
}

export interface NpcNotice { npc: string; ref: string; text: string }

export interface AdvanceNpcsResult {
  state: NpcLifeState;
  entries: NewDiaryEntry[];
  notices: NpcNotice[];
}

export const npcLifeEntryId = (npc: string, kind: NpcLifeKind, advanceId: string): string => `vida:${npc}:${kind}:${advanceId}`;

/** Por qué no se puede tocar hoy su vida: un plan pendiente con el jugador o un día fijado por su historia. */
function blocker(npc: string, ctx: AdvanceNpcsContext): string | undefined {
  const story = ctx.stories[npc];
  if (story?.plan?.status === 'pending' || activePlan(ctx.phone, npc, ctx.now)) return 'plan pendiente';
  const today = story ? routineOn(story, ctx.day) : undefined;
  if (today && baseDef(npc)?.routines.find((r) => r.id === today)?.story) return 'día de su historia';
  return undefined;
}

/** Personajes con nombre que viven ya en ese portal (casa de siempre o la nueva, sin los retirados). */
function occupants(point: string, life: NpcLifeState): number {
  return CHARACTERS.filter((c) => !life.npcs[c.npc]?.withdrawn && (life.npcs[c.npc]?.home ?? c.home) === point).length;
}

/** Las viviendas a las que puede ir ahora: compatibles, no la suya, con sitio y donde su día cuadra. */
export function movableHomes(npc: string, life: NpcLifeState): NpcHome[] {
  const def = baseDef(npc);
  if (!def) return [];
  const current = life.npcs[npc]?.home ?? def.home;
  return homesFor(npc).filter((h) => {
    if (h.point === current || occupants(h.point, life) >= h.capacity) return false;
    const probe: NpcLifeState = { v: 1, npcs: { ...life.npcs, [npc]: { ...(life.npcs[npc] ?? { age: baseAge(npc), applied: [] }), home: h.point } } };
    return effectiveDef(def, probe).home === h.point;
  });
}

const pickOf = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))];

/** Qué le toca en este avance (sin mirar si se puede hoy). */
function choose(npc: string, e: NpcLifeEntry, rng: () => number): NpcLifeKind | undefined {
  if (e.age >= RETREAT_AGE) return 'retiro';
  if (!e.retired && e.age >= RETIRE_AGE && retiredRoutine(npc)) return 'jubilacion';
  if (e.deferred && e.deferred.kind !== 'retiro') return e.deferred.kind;
  if (rng() >= CHANGE_CHANCE) return undefined;
  const options: NpcLifeKind[] = [];
  if (!e.retired && turnoOptions(npc).some((r) => r.id !== e.turno)) options.push('turno');
  if (homesFor(npc).length) options.push('mudanza');
  return options.length ? pickOf(options, rng()) : undefined;
}

/**
 * El avance `advanceId` para los que envejecen: un año (applyAdvance) y, como mucho, una transición por personaje.
 * Puro y determinista: el mismo estado y avance dan lo mismo; un avance ya aplicado devuelve el mismo estado sin
 * entradas. Lo que no se puede hacer (sin vivienda libre, plan pendiente) se aplaza sin error.
 */
export function advanceNpcs(state: NpcLifeState | undefined, advanceId: string, ctx: AdvanceNpcsContext): AdvanceNpcsResult {
  const aged = applyAdvance(state, advanceId);
  if (aged === state) return { state: aged, entries: [], notices: [] };
  const life: NpcLifeState = { v: 1, npcs: { ...aged.npcs } };
  const entries: NewDiaryEntry[] = [];
  const notices: NpcNotice[] = [];
  for (const npc of AGING_NPCS) {
    if (state?.npcs[npc]?.applied.includes(advanceId)) continue;
    const e = life.npcs[npc];
    if (!e || e.withdrawn) continue;
    const rng = seededRng(hashSeed('npc-life', npc, advanceId));
    const kind = choose(npc, e, rng);
    if (!kind) continue;
    const { deferred: _old, ...rest } = e;
    void _old;
    const defer = (reason: string): void => void (life.npcs[npc] = { ...rest, deferred: { reason, advance: advanceId, kind } });
    const block = blocker(npc, ctx);
    if (block) { defer(block); continue; }
    const name = getNpc(npc).name;
    let next: NpcLifeEntry;
    let title: string;
    if (kind === 'retiro') {
      next = { ...rest, withdrawn: true };
      title = `${name} se ha retirado: ya no hace vida por el barrio`;
    } else if (kind === 'jubilacion') {
      const { turno: _t, ...noTurno } = rest;
      void _t;
      next = { ...noTurno, retired: true };
      title = `${name} se ha jubilado`;
    } else if (kind === 'turno') {
      const options = turnoOptions(npc).filter((r) => r.id !== rest.turno);
      if (!options.length) continue;
      next = { ...rest, turno: pickOf(options, rng()).id };
      title = `${name} ha cambiado de horario`;
    } else {
      const homes = movableHomes(npc, life);
      if (!homes.length) { defer('sin vivienda compatible'); continue; }
      const home = pickOf(homes, rng());
      next = { ...rest, home: home.point };
      title = `${name} se ha mudado a ${home.label}`;
    }
    life.npcs[npc] = next;
    const id = npcLifeEntryId(npc, kind, advanceId);
    entries.push({ id, type: 'npc-life', at: ctx.now, title, npcs: [npc], data: { kind } });
    notices.push({ npc, ref: id, text: title });
  }
  return { state: life, entries, notices };
}

// ---------------------------------------------------------------- guardado

const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);

/** Tolerante: ausente o dañado, vacío (edades de NAMED_PEOPLE); ids fuera de AGING_NPCS o entradas rotas, fuera. */
export function parseNpcLife(v: unknown): NpcLifeState {
  const out = emptyNpcLife();
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  const npcs = (v as Record<string, unknown>).npcs;
  if (typeof npcs !== 'object' || npcs === null || Array.isArray(npcs)) return out;
  for (const id of AGING_NPCS) {
    const e = (npcs as Record<string, unknown>)[id];
    if (typeof e !== 'object' || e === null) continue;
    const r = e as Record<string, unknown>;
    if (!isInt(r.age) || r.age < 0) continue;
    const applied = Array.isArray(r.applied) ? r.applied.filter((x): x is string => typeof x === 'string').slice(-APPLIED_KEEP) : [];
    const entry: NpcLifeEntry = { age: Math.min(MAX_AGE, r.age), applied };
    // BIO-03b · cada campo, sólo si vale contra los datos; lo demás se descarta sin lanzar.
    if (typeof r.home === 'string' && homesFor(id).some((h) => h.point === r.home)) entry.home = r.home;
    if (typeof r.turno === 'string' && turnoOptions(id).some((x) => x.id === r.turno)) entry.turno = r.turno;
    if (r.retired === true && retiredRoutine(id)) entry.retired = true;
    if (r.withdrawn === true) entry.withdrawn = true;
    const d = r.deferred as Record<string, unknown> | undefined;
    if (d && typeof d === 'object' && typeof d.reason === 'string' && typeof d.advance === 'string' && KINDS.includes(d.kind as NpcLifeKind)) {
      entry.deferred = { reason: d.reason, advance: d.advance, kind: d.kind as NpcLifeKind };
    }
    out.npcs[id] = entry;
  }
  return out;
}
