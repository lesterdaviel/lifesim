// Sin Phaser: lo usan GameState, SaveSystem, title.ts, main.ts, scenes/Menus y scripts/check-biography.ts.
/**
 * VID-14 · Cierre biográfico. En «Vida completa» el avance de etapa que llega a END_AGE cierra la vida; en «Vida libre»
 * la edad nunca la cierra. No hay muerte por accidente. La biografía sólo lee el estado: nada se inventa ni se puntúa.
 * El archivo de biografías es una lista global aparte (no por ranura): empezar una partida nueva no lo toca.
 */

import { SAVE_KEY } from '../config/constants.ts';
import type { CreditState } from './Credit.ts';
import { sortedEntries, type Diary, type NewDiaryEntry } from './Diary.ts';
import { owed, type HouseholdState } from './Household.ts';
import type { JobProgress } from './Jobs.ts';
import { projectCatalog, type LifeProjectsState } from './LifeProjects.ts';
import type { LifeStageState } from './LifeStage.ts';
import { stageOf } from './LifeStage.ts';
import type { SaveStorage } from './SaveSystem.ts';
import { relationshipState, type SocialState } from './Social.ts';

export type LifeMode = 'full' | 'free';
export const LIFE_MODE_LABEL: Readonly<Record<LifeMode, string>> = { full: 'Vida completa', free: 'Vida libre' };
export const LIFE_MODE_TEXT: Readonly<Record<LifeMode, string>> = {
  full: 'La vida termina a los 90 años: al cumplirlos se cierra la partida y queda su biografía.',
  free: 'La edad no termina la partida: sigues jugando sin final por edad.',
};
export const DEFAULT_LIFE_MODE: LifeMode = 'free';
export const WARN_AGE = 80;
export const END_AGE = 90;
export const END_WARNING = 'Final de etapa: en modo Vida completa la vida termina a los 90.';

/** Sin la clave o con otra cosa: 'free' (una partida anterior nunca termina por edad). */
export const parseLifeMode = (v: unknown): LifeMode => (v === 'full' ? 'full' : 'free');
/** ¿Esta edad, recién cumplida, cierra la vida? */
export const endsAtAge = (mode: LifeMode, age: number): boolean => mode === 'full' && age >= END_AGE;
/** ¿Se avisa en el calendario? Sólo en 'full' y desde WARN_AGE (la edad actual o la siguiente). */
export const warnsAtAge = (mode: LifeMode, age: number): boolean => mode === 'full' && age + 1 >= WARN_AGE;

export const lifeEndEntryId = (age: number): string => `fin:${age}`;
export const lifeEndEntry = (age: number, at: number): NewDiaryEntry => ({ id: lifeEndEntryId(age), type: 'life-end', at, title: `Tu vida terminó a los ${age} años`, npcs: [], data: { age } });

export interface Milestone { id: string; at: number; title: string }
export interface Relation { id: string; name: string; state: string }
export interface Biography {
  v: 1;
  id: string;
  name: string;
  age: number;
  birthDay: number;
  endedDay: number;
  mode: LifeMode;
  stage: string;
  jobs: string[];
  projects: { title: string; status: string }[];
  relations: Relation[];
  netWorth: number;
  milestones: Milestone[];
}

export interface BiographyInput {
  identity?: { name?: string };
  day?: number;
  lifeStage?: LifeStageState;
  lifeMode?: LifeMode;
  diary?: Diary;
  job?: JobProgress | null;
  lifeProjects?: LifeProjectsState;
  social?: SocialState;
  money?: number;
  cards?: Record<string, number>;
  household?: HouseholdState;
  credit?: CreditState;
}

export const MILESTONES_MAX = 12;
export const RELATIONS_MAX = 8;
/** Estados de Social.relationshipState que cuentan como relación de la vida: amistad o más. */
const CLOSE = ['FRIEND', 'CLOSE_FRIEND', 'ATTRACTION', 'ROMANTIC_INTEREST', 'PARTNER'];
const STATUS: Readonly<Record<string, string>> = { active: 'en curso', paused: 'en pausa', completed: 'cumplido', cancelled: 'cancelado' };
const cents = (n: number): number => Math.round(n * 100) / 100;
const num = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? n : 0);

/** Lo pendiente de los préstamos activos: lo que falta por generar de principal + coste, más las cuotas generadas sin pagar (con recargo). */
function loansPending(c: CreditState | undefined): number {
  let s = 0;
  for (const l of c?.loans ?? []) {
    if (l.status !== 'active') continue;
    const obs = l.obligations ?? [];
    s += num(l.principal) + num(l.cost) - obs.reduce((a, o) => a + num(o.amount), 0);
    s += obs.filter((o) => o.paid === undefined).reduce((a, o) => a + num(o.amount) + num(o.fee), 0);
  }
  return s;
}

/**
 * Patrimonio neto, sólo lectura: money + Σ saldos de cards − Household.owed (recibos sin pagar) − préstamos pendientes
 * (loansPending). Sin alguna parte, cuenta 0.
 */
export function netWorthOf(i: BiographyInput): number {
  const cards = Object.values(i.cards ?? {}).reduce((a, v) => a + num(v), 0);
  let bills = 0;
  try {
    bills = i.household ? owed(i.household) : 0;
  } catch {
    bills = 0;
  }
  return cents(num(i.money) + cards - bills - loansPending(i.credit));
}

/** La biografía de una vida. Tolerante: sin diario, social, proyectos, trabajo o crédito, listas vacías y ceros. */
export function buildBiography(i: BiographyInput, nameOf: (npc: string) => string = (n) => n): Biography {
  const age = num(i.lifeStage?.age);
  const birthDay = num(i.lifeStage?.birthDay);
  const endedDay = num(i.day);
  const name = i.identity?.name ?? '';
  const entries = i.diary?.entries ? sortedEntries(i.diary) : [];
  const jobs = entries.filter((e) => e.type === 'job-hired').reverse().map((e) => {
    const d = e.data ?? {};
    return typeof d.title === 'string' && typeof d.employer === 'string' ? `${d.title} · ${d.employer}` : e.title;
  });
  const job = i.job;
  if (job?.status === 'active' && !entries.some((e) => e.type === 'job-hired' && e.data?.job === job.job && e.data?.from === job.from)) jobs.push(job.job);
  const projects = (i.lifeProjects?.items ?? []).map((p) => ({ title: projectCatalog[p.type]?.title ?? p.type, status: STATUS[p.status] ?? p.status }));
  const relations = Object.entries(i.social ?? {})
    .map(([id, p]) => {
      let state = 'STRANGER';
      try {
        state = relationshipState(p);
      } catch {
        state = 'STRANGER';
      }
      return { id, p, state };
    })
    .filter((r) => CLOSE.includes(r.state))
    .sort((a, b) => num(b.p.friendship) - num(a.p.friendship))
    .slice(0, RELATIONS_MAX)
    .map((r) => ({ id: r.id, name: nameOf(r.id), state: r.state }));
  const milestones = entries.slice(0, MILESTONES_MAX).reverse().map((e) => ({ id: e.id, at: e.at, title: e.title }));
  return {
    v: 1, id: `${name}:${birthDay}:${endedDay}:${age}`, name, age, birthDay, endedDay, mode: i.lifeMode ?? DEFAULT_LIFE_MODE,
    stage: stageOf(age).label, jobs, projects, relations, netWorth: netWorthOf(i), milestones,
  };
}

// ------------------------------------------------------------ archivo global de biografías

export const BIOGRAPHIES_KEY = `${SAVE_KEY}.biographies`;
export const BIOGRAPHIES_MAX = 10;

const isStr = (v: unknown): v is string => typeof v === 'string';
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter(isStr) : []);

/** Una entrada del archivo, o null si está dañada (se descarta, no lanza). */
export function parseBiography(v: unknown): Biography | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const r = v as Record<string, unknown>;
  if (r.v !== 1 || !isStr(r.id) || !isStr(r.name) || !isNum(r.age) || !isNum(r.birthDay) || !isNum(r.endedDay) || !isNum(r.netWorth)) return null;
  const objs = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter((o): o is Record<string, unknown> => typeof o === 'object' && o !== null) : []);
  return {
    v: 1, id: r.id, name: r.name, age: r.age, birthDay: r.birthDay, endedDay: r.endedDay, mode: parseLifeMode(r.mode),
    stage: isStr(r.stage) ? r.stage : stageOf(r.age).label, jobs: strs(r.jobs),
    projects: objs(r.projects).filter((p) => isStr(p.title) && isStr(p.status)).map((p) => ({ title: p.title as string, status: p.status as string })),
    relations: objs(r.relations).filter((p) => isStr(p.id) && isStr(p.name) && isStr(p.state)).map((p) => ({ id: p.id as string, name: p.name as string, state: p.state as string })),
    netWorth: r.netWorth,
    milestones: objs(r.milestones).filter((m) => isStr(m.id) && isNum(m.at) && isStr(m.title)).map((m) => ({ id: m.id as string, at: m.at as number, title: m.title as string })),
  };
}

/** El archivo, de más antigua a más reciente. Ilegible o dañado: lo que se pueda leer (nunca lanza). */
export function readBiographies(storage: SaveStorage): Biography[] {
  try {
    const raw = storage.read(BIOGRAPHIES_KEY);
    const list: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.map(parseBiography).filter((b): b is Biography => b !== null) : [];
  } catch {
    return [];
  }
}

/** Archiva una vida (una vez por id; pasado BIOGRAPHIES_MAX se van las más antiguas). false si no se pudo escribir. */
export function archiveBiography(storage: SaveStorage, bio: Biography): boolean {
  const list = readBiographies(storage);
  if (list.some((b) => b.id === bio.id)) return true;
  try {
    storage.write(BIOGRAPHIES_KEY, JSON.stringify([...list, bio].slice(-BIOGRAPHIES_MAX)));
    return true;
  } catch {
    return false;
  }
}
