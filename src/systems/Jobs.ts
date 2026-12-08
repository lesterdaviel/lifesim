// Sin Phaser: lo usan Menus, el móvil, SaveSystem y scripts/check-jobs.ts.
import { getJob, JOBS, type JobChoice, type JobDef, type JobLevel, type JobSituation } from '../data/jobs.ts';
import { getSkill } from '../data/study.ts';
import { getActivity } from '../data/activities.ts';
import type { Movement } from './Household.ts';
import { WEEKDAY_LABEL, weekdayOf, weekIndex } from './Calendar.ts';
import { euros } from './Commerce.ts';
import { bonusAfterTension, type TensionBand } from './Wellbeing.ts';

/**
 * Un empleo con contrato: horario, asistencia, cobro, ascenso. Todo son
 * funciones puras sobre el progreso guardado (GameStateData.job); quien las
 * usa aplica el resultado al estado y adelanta el reloj.
 *
 * Un turno es el del día en que empieza (su identidad: empleo + día). Se cobra
 * una vez: su registro en `shifts` lo cierra. Las faltas se cuentan al repasar
 * el calendario (`settle`) hasta `checked`, así que repasar dos veces, recargar
 * o saltar varios días no las cuenta de nuevo.
 *
 * Minutos absolutos: (día−1)·1440 + hora·60 + minuto (systems/Handoff.absMinute).
 */

export type ShiftResult = 'done' | 'late' | 'missed';

export interface ShiftRecord {
  result: ShiftResult;
  /** Rendimiento: asistencia (+1 puntual) más la decisión (−1 … +1). Una falta es −2. */
  score: number;
  pay: number;
}

export interface JobProgress {
  job: string;
  status: 'active' | 'quit' | 'fired';
  level: number;
  /** Día desde el que cuentan los turnos del nivel actual (el siguiente al de firmar o ascender). */
  from: number;
  /** Último día repasado: sus faltas ya están contadas. */
  checked: number;
  /** Turnos buenos desde que entraste en el nivel (o rechazaste el ascenso). */
  good: number;
  /** Faltas sin recuperar. */
  strikes: number;
  /** Turnos buenos seguidos desde la última falta o retraso. */
  streak: number;
  /** Día en que se cerró el contrato (dejarlo o despido). */
  ended?: number;
  /** Último despido por empresa: se conserva al firmar otro contrato. Ausente en partidas antiguas. */
  dismissals?: Record<string, number>;
  /** día → cómo fue el turno. Sólo los últimos días: lo anterior ya está repasado. */
  shifts: Record<string, ShiftRecord>;
  /**
   * WORK-02 · el turno fichado y aún sin cerrar (sólo empleos con `tasks`): la decisión del día ya tomada y las tareas.
   * Se cierra en el fichaje o a la hora de salida (finishShift): entonces se cobra y se apunta en `shifts`, una vez.
   */
  open?: OpenShift;
}

/** WORK-02 · una tarea en curso del turno abierto. Ids: `<empleo>:<día>:restock` y `<empleo>:<día>:runner`. */
export interface ShiftTasks {
  /** offered: el responsable la ha pedido; later: aplazada; active: aceptada. Lo colocado cuenta al cerrar el turno. */
  restock: { status: 'offered' | 'later' | 'active'; items: string[]; holding?: string; placed: string[] };
  /** El cliente de running: una atención por turno (`done`), con su nota (−1 … +1). */
  runner: { done: boolean; score: number };
}

export interface OpenShift {
  day: number;
  /** Minuto en que se fichó: decide si se llegó tarde y lo trabajado (como el fichaje instantáneo de siempre). */
  at: number;
  choice: JobChoice;
  /** Minutos de más del minijuego de atención (la paciencia), que pasan al cerrar. */
  extra: number;
  /** CHAIN-01a · energía al fichar (pesa en el rendimiento al cerrar). Ausente en guardados antiguos: sin efecto. */
  energy?: number;
  tasks: ShiftTasks;
}

export type ShiftStatus = 'none' | 'upcoming' | 'open' | ShiftResult;

const KEEP = 21;
/**
 * CHAIN-01a · bajo esta energía al fichar se rinde peor: −1 al turno (el sueldo no cambia). Entre el mínimo para
 * fichar más alto (30) y descansado; con el turno gastando ~40, fichar bajo la mitad es ir justo.
 * ponytail: umbral fijo único, escala por empleo si algún trabajo la pide.
 */
export const TIRED_BELOW = 50;
/** Días sin poder volver a firmar tras un despido. */
export const REHIRE_DAYS = 7;

const at = (day: number, hour: number): number => (day - 1) * 1440 + hour * 60;
const hh = (h: number): string => `${String(h).padStart(2, '0')}:00`;
export const dayOf = (now: number): number => Math.floor(now / 1440) + 1;

export const levelOf = (p: JobProgress): JobLevel => getJob(p.job).levels[p.level];

/** ¿Tiene turno ese día con su nivel actual? */
export function scheduled(p: JobProgress, day: number): boolean {
  return p.status === 'active' && day >= p.from && levelOf(p).days.includes(weekIndex(day));
}

/** Cuándo se puede fichar ese día: desde `open`; puntual hasta start+grace; tarde hasta `close`; sale a `end`. */
function window(def: JobDef, lvl: JobLevel, day: number): { open: number; start: number; close: number; end: number } {
  const start = at(day, lvl.start);
  return { open: start - def.early, start, close: start + def.late, end: start + lvl.hours * 60 };
}

export function statusOf(p: JobProgress, day: number, now: number): ShiftStatus {
  const rec = p.shifts[day];
  if (rec) return rec.result;
  // WORK-02: fichado y trabajando (sin cerrar): sigue abierto aunque pase el margen de llegar.
  if (p.open?.day === day) return 'open';
  if (!scheduled(p, day)) return 'none';
  const w = window(getJob(p.job), levelOf(p), day);
  if (now >= w.close) return 'missed';
  return now >= w.open ? 'open' : 'upcoming';
}

/** El próximo turno por hacer (hoy si aún se llega), o null sin contrato. */
export function nextShift(p: JobProgress, now: number): { day: number; status: ShiftStatus } | null {
  if (p.status !== 'active') return null;
  const first = Math.max(dayOf(now), p.from);
  for (let d = first; d < first + 8; d++) {
    const s = statusOf(p, d, now);
    if (s === 'open' || s === 'upcoming') return { day: d, status: s };
  }
  return null;
}

/** Historial conservado, incluyendo el último despido de una partida anterior a este campo. */
function dismissalsOf(p: JobProgress | null): Record<string, number> {
  const days = { ...p?.dismissals };
  if (p?.status === 'fired' && p.ended !== undefined) days[p.job] = Math.max(days[p.job] ?? 0, p.ended);
  return days;
}

/** Sin despidos el campo no se escribe: un guardado sin historial vuelve idéntico (check-regression). */
function withDismissals(days: Record<string, number>): { dismissals?: Record<string, number> } {
  return Object.keys(days).length ? { dismissals: days } : {};
}

/** Contrato nuevo: los turnos empiezan mañana; los despidos anteriores siguen vigentes. */
export function hire(job: JobDef, today: number, previous: JobProgress | null = null): JobProgress {
  return { job: job.id, status: 'active', level: 0, from: today + 1, checked: today, good: 0, strikes: 0, streak: 0, shifts: {}, ...withDismissals(dismissalsOf(previous)) };
}

/** Por qué no se puede firmar ahora la oferta de ese empleo, o null. */
export function hireBlocker(job: JobDef, p: JobProgress | null, today: number): string | null {
  if (p?.job === job.id && p.status === 'active') return 'Ya trabajas aquí.';
  // Un contrato a la vez (LV-03): para firmar otro hay que dejar antes el que se tiene, en su fichaje.
  if (p?.status === 'active') return `Ya tienes contrato en ${getJob(p.job).employer}: déjalo antes en su fichaje.`;
  const dismissed = dismissalsOf(p)[job.id];
  const back = (dismissed ?? 0) + REHIRE_DAYS;
  if (dismissed !== undefined && today < back) return `Después del despido, no te vuelven a contratar hasta el ${WEEKDAY_LABEL[weekdayOf(back)]}.`;
  return null;
}

export interface ApplicationItem {
  label: string;
  ok: boolean;
  why?: string;
}

/**
 * SIM-04: los requisitos de una candidatura, cada uno con si se cumple. Pura: no toca `p` ni `skills`.
 * La disponibilidad es hireBlocker tal cual; el conocimiento, `job.hireRequires` contra `skills` (systems/Study).
 */
export function applicationCheck(job: JobDef, p: JobProgress | null, today: number, skills: Readonly<Record<string, number>>): ApplicationItem[] {
  const blocked = hireBlocker(job, p, today);
  const out: ApplicationItem[] = [{ label: 'Disponibilidad', ok: !blocked, ...(blocked ? { why: blocked } : {}) }];
  const req = job.hireRequires;
  if (req) {
    const have = skills[req.skill] ?? 0;
    const ok = have >= req.min;
    out.push({ label: `${getSkill(req.skill).name} ${have} de ${req.min}`, ok, ...(ok ? {} : { why: `Hacen falta ${req.label}.` }) });
  }
  return out;
}

export const applicationResult = (checks: readonly ApplicationItem[]): boolean => checks.every((c) => c.ok);

/** Margen de descanso entre algo que se hace y un turno del contrato (LV-03). */
export const SHIFT_REST_MIN = 30;

/** Cómo apunta el ledger el cobro de un turno suelto: el nombre de la actividad sin «(6 h)» (scenes/Menus.run). */
export const CASUAL_LABELS: ReadonlySet<string> = new Set(JOBS.flatMap((j) => (j.casual ? [getActivity(j.casual).name.replace(/ \(.*\)$/, '')] : [])));

/** Un sueldo en el ledger: el de un turno con contrato («Sueldo · …», Menus.clockIn y GameState) o un turno suelto. */
export const isWage = (m: { label: string; amount: number }): boolean => m.amount > 0 && (m.label.startsWith('Sueldo · ') || CASUAL_LABELS.has(m.label));

/**
 * BAL-30 · por qué no se puede hacer ahora un turno suelto, o null. Dos reglas, sobre lo que ya existe:
 * - uno al día: con dos (8:00 y 14:00) salían 12 h y €108 diarios, seis días a la semana; trabajar cada hora ganaba a todo.
 * - con contrato, sí en los días sin turno (shiftClash ya impide pisar uno): antes se cerraba del todo y el nivel 0 quedaba
 *   en 18 h y €180 a la semana, sin forma de rehacer una mala semana (BALANCE-LV10: −€59 al mes). Se cobra a su tarifa
 *   de suelto, menor que la del contrato: no regala nada.
 */
export function casualBlocker(p: JobProgress | null, now: number, minutes: number, ledger: readonly Movement[] = []): string | null {
  const today = dayOf(now);
  if (ledger.some((m) => m.day === today && m.amount > 0 && CASUAL_LABELS.has(m.label))) return 'Hoy ya has hecho un turno suelto: vuelve mañana.';
  return shiftClash(p, now, minutes);
}

/**
 * Si hacer algo de `minutes` desde `now` pisa un turno del contrato (con SHIFT_REST_MIN de margen a cada lado), por
 * qué no; si no, null. Así un turno suelto en otro sitio no se come uno del contrato (que contaría como falta).
 */
export function shiftClash(p: JobProgress | null, now: number, minutes: number): string | null {
  if (!p || p.status !== 'active') return null;
  const def = getJob(p.job);
  const lvl = levelOf(p);
  const end = now + minutes;
  for (let d = Math.max(dayOf(now), p.from); d <= dayOf(end); d++) {
    if (!scheduled(p, d) || p.shifts[d]) continue;
    const w = window(def, lvl, d);
    if (now < w.end + SHIFT_REST_MIN && end > w.start - SHIFT_REST_MIN) {
      return `Pisa tu turno en ${def.employer} (${WEEKDAY_LABEL[weekdayOf(d)]} a las ${String(lvl.start).padStart(2, '0')}:00).`;
    }
  }
  return null;
}

/**
 * Repasa el calendario hasta ahora: cada turno programado cuyo margen para
 * llegar ya pasó sin fichar es una falta (una vez). Con `maxStrikes` faltas, despido.
 */
export function settle(p: JobProgress, now: number): { progress: JobProgress; missed: number[]; fired: boolean } {
  if (p.status !== 'active') return { progress: p, missed: [], fired: false };
  const def = getJob(p.job);
  const out: JobProgress = structuredClone(p);
  const missed: number[] = [];
  for (let d = out.checked + 1; window(def, levelOf(out), d).close <= now; d++) {
    out.checked = d;
    // WORK-02: el turno fichado y sin cerrar no es una falta: se cierra con finishShift.
    if (!scheduled(out, d) || out.shifts[d] || out.open?.day === d) continue;
    out.shifts[d] = { result: 'missed', score: -2, pay: 0 };
    out.strikes += 1;
    out.streak = 0;
    missed.push(d);
    if (out.strikes >= def.maxStrikes) {
      out.status = 'fired';
      out.ended = d;
      out.dismissals = { ...out.dismissals, [out.job]: d };
      break;
    }
  }
  prune(out);
  return { progress: out, missed, fired: out.status === 'fired' };
}

/** Lo que dice el jefe de las faltas nuevas de un repaso (settle): el despido o el aviso. Sin faltas, ''. */
export function missedNotice(progress: JobProgress, missed: readonly number[]): string {
  if (!missed.length) return '';
  const def = getJob(progress.job);
  const days = missed.map((d) => WEEKDAY_LABEL[weekdayOf(d)]).join(', ');
  const boss = def.manager.split(',')[0];
  if (progress.status === 'fired') return `${boss} te espera en la puerta: con tantas faltas (${days}), el contrato se acaba aquí.`;
  return `Faltaste al turno del ${days}. ${boss} lo tiene apuntado: ${progress.strikes} de ${def.maxStrikes}. Dos buenos turnos seguidos lo arreglan.`;
}

/** Por qué no se puede fichar ahora, o null. `p` ya repasado. */
/**
 * Con el uniforme puesto: contrato activo de ese empleo y el turno de hoy abierto (desde que se puede fichar hasta
 * hacerlo). Hecho el turno, o perdido, ya no: vuelve la ropa de siempre. No toca la apariencia guardada.
 */
export function onShift(p: JobProgress | null, jobId: string, day: number, now: number): boolean {
  return !!p && p.status === 'active' && p.job === jobId && statusOf(p, day, now) === 'open';
}

export function clockInBlocker(p: JobProgress, now: number, energy: number): string | null {
  if (p.status !== 'active') return 'No tienes contrato.';
  if (p.open) return 'Ya has fichado: el turno se cierra aquí, en «Terminar el turno».';
  const def = getJob(p.job);
  const today = dayOf(now);
  const s = statusOf(p, today, now);
  const next = nextShift(p, now);
  const nextText = next && next.day !== today ? ` El siguiente: ${WEEKDAY_LABEL[weekdayOf(next.day)]} a las ${hh(levelOf(p).start)}.` : '';
  if (s === 'none') return `Hoy no tienes turno.${nextText}`;
  if (s === 'done' || s === 'late') return `El turno de hoy ya está hecho.${nextText}`;
  if (s === 'missed') return `Ya no llegas: el turno de hoy cuenta como falta.${nextText}`;
  if (s === 'upcoming') return `Entras a las ${hh(levelOf(p).start)}; se ficha desde las ${clockIn(def, levelOf(p))} y se espera ${waitAt(def)}.`;
  if (energy < def.minEnergy) return 'Estás demasiado {cansado|cansada|cansade} para aguantar el turno: come algo o descansa antes.';
  return null;
}

/** La situación del turno de ese día: fija para ese turno, aunque se cancele y se vuelva. */
export function situationFor(p: JobProgress, day: number): JobSituation {
  const list = getJob(p.job).situations;
  return list[(day * 7 + p.level * 3) % list.length];
}

export interface ShiftOutcome {
  progress: JobProgress;
  /** Minutos que pasan: la espera si llegas antes, más lo que queda de turno. */
  minutes: number;
  money: number;
  energy: number;
  lines: string[];
  late: boolean;
}

/**
 * Hacer el turno de hoy con la decisión tomada. Llegar antes espera a la hora;
 * llegar tarde (pasado el margen) cobra sólo lo trabajado, sale a la misma hora
 * y no cuenta como turno bueno. No toca el estado: devuelve el resultado.
 */
export function work(p: JobProgress, now: number, choice: JobChoice, band?: TensionBand, taskScore = 0, energy?: number): ShiftOutcome {
  const def = getJob(p.job);
  const lvl = levelOf(p);
  const today = dayOf(now);
  const w = window(def, lvl, today);
  const lateBy = Math.max(0, now - w.start);
  const late = lateBy > def.grace;
  const worked = lvl.hours * 60 - (late ? lateBy : 0);
  const share = worked / (lvl.hours * 60);
  // VID-07: con tensión alta el plus rinde menos; sin banda (o con otra) el plus queda igual.
  const tense = band === 'tense';
  const bonus = tense ? bonusAfterTension(choice.bonus ?? 0, 'tense') : (choice.bonus ?? 0);
  const pay = Math.round((lvl.wage * share + bonus) * 100) / 100;
  // WORK-02: las tareas del turno (reposición y cliente) suman al mismo rendimiento, en el mismo registro.
  // CHAIN-01a: fichar cansado (energía conocida y bajo TIRED_BELOW) resta 1; tarde ya no cuenta como bueno.
  const tired = energy !== undefined && energy < TIRED_BELOW && !late;
  const score = (late ? 0 : 1) + choice.score + taskScore - (tired ? 1 : 0);
  const good = !late && score >= 1;

  const out: JobProgress = structuredClone(p);
  delete out.open;
  out.shifts[today] = { result: late ? 'late' : 'done', score, pay };
  out.good += good ? 1 : 0;
  out.streak = good ? out.streak + 1 : 0;
  // Dos turnos buenos seguidos perdonan una falta: un tropiezo no cierra el camino.
  if (out.strikes > 0 && out.streak >= 2) {
    out.strikes -= 1;
    out.streak = 0;
  }
  prune(out);

  // Quien manda y dónde se espera salen del empleo (LV-03: en la oficina, Lucía y tu mesa).
  const boss = def.manager.split(',')[0];
  const lines = [choice.line];
  if (late) lines.push(`Llegas ${lateBy} min tarde. ${boss} lo apunta y te paga lo trabajado: ${euros(pay)}.`);
  else lines.push(`${now < w.start ? `Esperas ${waitAt(def)} hasta las ${hh(lvl.start)}. ` : ''}Turno cerrado: te pagan ${euros(pay)}.`);
  if (tired) lines.push(`${boss} te ve {cansado|cansada|cansade}: hoy se te escapan cosas que otros días no.`);
  if (!good && !late) lines.push(`${boss} no dice nada, pero no lo cuenta como un buen turno.`);
  if (out.strikes < p.strikes) lines.push(`${boss} te da una palmada: «Así sí. Lo del otro día, olvidado».`);
  if (tense) lines.push('Hoy me cuesta concentrarme.');
  return { progress: out, minutes: w.end - now, money: pay, energy: Math.round(lvl.energy * share) + (choice.energy ?? 0), lines, late };
}

// ------------------------------------------------------------ WORK-02 · turno con tareas

/** Hora de salida (minuto absoluto) del turno de ese día. */
export const shiftEnd = (p: JobProgress, day: number): number => window(getJob(p.job), levelOf(p), day).end;

/** Rendimiento de la reposición por lo colocado: 3 → +1; 1–2 → 0; 0 → −1. */
export const restockScore = (placed: number): number => (placed >= 3 ? 1 : placed >= 1 ? 0 : -1);

/** Fichar en un empleo con tareas: se abre el turno con la decisión del día (cobro y puntos, al cerrarlo). */
export function openShift(p: JobProgress, now: number, choice: JobChoice, extra = 0, energy?: number): JobProgress {
  const def = getJob(p.job);
  const items = (def.tasks?.restock ?? []).map((r) => r.garment);
  return { ...structuredClone(p), open: { day: dayOf(now), at: now, choice: { ...choice }, extra, ...(energy !== undefined ? { energy } : {}), tasks: { restock: { status: 'offered', items, placed: [] }, runner: { done: false, score: 0 } } } };
}

/** El siguiente producto por colocar (en el orden de la lista), o undefined con los tres colocados. */
export const nextRestock = (o: OpenShift): string | undefined => o.tasks.restock.items.find((g) => !o.tasks.restock.placed.includes(g));

type Tasked = { ok: true; progress: JobProgress } | { ok: false; reason: string };
const withTasks = (p: JobProgress, f: (t: ShiftTasks) => void): JobProgress => {
  const out = structuredClone(p);
  f(out.open!.tasks);
  return out;
};

/** Aceptar (`active`) o aplazar (`later`) la reposición. Ya aceptada, aplazar no la deshace. */
export function answerRestock(p: JobProgress, accept: boolean): Tasked {
  if (!p.open) return { ok: false, reason: 'No estás en turno.' };
  if (p.open.tasks.restock.status === 'active') return { ok: true, progress: p };
  return { ok: true, progress: withTasks(p, (t) => { t.restock.status = accept ? 'active' : 'later'; }) };
}

/** Recoger en el punto de recogida la siguiente unidad: una a la vez, sólo con la tarea aceptada y algo pendiente. */
export function pickRestock(p: JobProgress): Tasked {
  const o = p.open;
  if (!o) return { ok: false, reason: 'No estás en turno.' };
  if (o.tasks.restock.status !== 'active') return { ok: false, reason: 'Primero acepta la reposición.' };
  if (o.tasks.restock.holding) return { ok: false, reason: 'Ya llevas un producto: colócalo antes.' };
  const next = nextRestock(o);
  if (!next) return { ok: false, reason: 'Ya está todo repuesto.' };
  return { ok: true, progress: withTasks(p, (t) => { t.restock.holding = next; }) };
}

/** Colocar lo que se lleva en el perchero `rack` (RackDef.name). En otro perchero, no: sigue en la mano. */
export function placeRestock(p: JobProgress, rack: string): Tasked {
  const o = p.open;
  const holding = o?.tasks.restock.holding;
  if (!o || !holding) return { ok: false, reason: 'No llevas nada que colocar.' };
  const want = getJob(p.job).tasks?.restock.find((r) => r.garment === holding)?.rack;
  if (want !== rack) return { ok: false, reason: `Esto no va aquí: va en «${want}».` };
  return { ok: true, progress: withTasks(p, (t) => { t.restock.placed.push(holding); delete t.restock.holding; }) };
}

/** El cliente de running, una vez por turno: la nota (−1 … +1) se apunta y ya no cambia. */
export function serveRunner(p: JobProgress, score: number): Tasked {
  if (!p.open) return { ok: false, reason: 'No estás en turno.' };
  if (p.open.tasks.runner.done) return { ok: false, reason: 'Ya le has atendido.' };
  return { ok: true, progress: withTasks(p, (t) => { t.runner = { done: true, score: Math.max(-1, Math.min(1, Math.round(score))) }; }) };
}

/**
 * Cerrar el turno abierto: el fichaje de siempre (work, desde el minuto en que se fichó: tarde o puntual, lo trabajado
 * y el sueldo no cambian) con las tareas sumadas al rendimiento. Lo recogido y no colocado no cuenta. Pasa el tiempo
 * hasta la salida (nada si ya pasó). Un turno sin abrir: null.
 */
export function finishShift(p: JobProgress, now: number, band?: TensionBand): (ShiftOutcome & { tasks: number }) | null {
  const o = p.open;
  if (!o) return null;
  const restock = restockScore(o.tasks.restock.placed.length);
  const tasks = restock + o.tasks.runner.score;
  const out = work(p, o.at, o.choice, band, tasks, o.energy);
  const end = shiftEnd(p, o.day);
  const placed = o.tasks.restock.placed.length;
  out.lines.splice(1, 0, `Reposición: ${placed} de ${o.tasks.restock.items.length} colocados (${restock >= 0 ? '+' : ''}${restock}). Cliente de running: ${o.tasks.runner.done ? `${o.tasks.runner.score >= 0 ? '+' : ''}${o.tasks.runner.score}` : 'sin atender'}.`);
  return { ...out, minutes: Math.max(0, end - now) + (now < end ? o.extra : 0), tasks };
}

export interface PromotionCheck {
  label: string;
  ok: boolean;
}

/** Las condiciones del ascenso, una a una (la UI de proyectos las enseña). promotionReady es «todas cumplidas». */
export function promotionChecks(p: JobProgress, unlocks: readonly string[]): PromotionCheck[] {
  const def = getJob(p.job);
  const next = def.levels[p.level + 1];
  return [
    { label: 'Contrato en vigor', ok: p.status === 'active' },
    { label: 'Sin faltas pendientes', ok: p.strikes <= 0 },
    { label: `Turnos buenos: ${Math.min(p.good, def.promoteAfter)}/${def.promoteAfter}`, ok: p.good >= def.promoteAfter },
    { label: next ? `Puesto siguiente: ${next.title}` : 'Ya estás en el puesto más alto', ok: next !== undefined },
    ...(next?.requires ? [{ label: `Tener ${next.requires.label}`, ok: unlocks.includes(next.requires.unlock) }] : []),
  ];
}

/** ¿Toca proponerle el siguiente nivel? Con `requires`, también hace falta ese desbloqueo (`unlocks`). */
export function promotionReady(p: JobProgress, unlocks: readonly string[]): JobLevel | null {
  if (!promotionChecks(p, unlocks).every((c) => c.ok)) return null;
  return getJob(p.job).levels[p.level + 1] ?? null;
}

/** Lo que falta para el ascenso, si sólo falta el desbloqueo del siguiente nivel; si no, null. */
export function promotionBlocker(p: JobProgress, unlocks: readonly string[]): string | null {
  if (promotionReady(p, unlocks)) return null;
  const req = getJob(p.job).levels[p.level + 1]?.requires;
  if (!req || !promotionReady(p, [...unlocks, req.unlock])) return null;
  return `Te propone el ascenso cuando tengas ${req.label}.`;
}

/** Aceptar el ascenso: nivel nuevo con sus días desde mañana. */
export function promote(p: JobProgress, today: number): JobProgress {
  return { ...structuredClone(p), level: p.level + 1, from: today + 1, good: 0, streak: 0 };
}

/** Rechazarlo: se vuelve a proponer tras otros tantos turnos buenos. */
export const decline = (p: JobProgress): JobProgress => ({ ...structuredClone(p), good: 0 });

export const quit = (p: JobProgress, today: number): JobProgress => ({ ...structuredClone(p), status: 'quit', ended: today });

/** Horario y pago de un nivel. */
export function levelSummary(lvl: JobLevel): string {
  const days = lvl.days.map((d) => WEEKDAY_LABEL[weekdayOf(d + 1)]).join(', ');
  return `${lvl.title}: ${days} de ${hh(lvl.start)} a ${hh(lvl.start + lvl.hours)} · ${euros(lvl.wage)} por turno.`;
}

/** Desde qué hora se ficha: «07:00» (`early` minutos antes de entrar). */
const clockIn = (job: JobDef, lvl: JobLevel): string => {
  const m = lvl.start * 60 - job.early;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Dónde se espera si se ficha antes de la hora (data/jobs.ts `waitAt`). */
const waitAt = (job: JobDef): string => job.waitAt ?? 'en la sala de descanso';

/** La oferta entera, para leerla antes de firmar. */
export function offerText(job: JobDef): string {
  return `${levelSummary(job.levels[0])} El contrato empieza mañana. Requisitos: fichar desde las ${clockIn(job, job.levels[0])} (se espera a la hora ${waitAt(job)}) y no más de ${job.late} min tarde, con energía de al menos ${job.minEnergy}. Más de ${job.grace} min tarde se paga lo trabajado; no venir es una falta (con ${job.maxStrikes} sin recuperar, a la calle). Con ${job.promoteAfter} buenos turnos, ${job.manager.split(',')[0]} habla de ascensos.${job.hireRequires ? ` Para la candidatura: ${job.hireRequires.label} (${getSkill(job.hireRequires.skill).name} ${job.hireRequires.min} o más).` : ''}`;
}

function prune(p: JobProgress): void {
  for (const k of Object.keys(p.shifts)) if (Number(k) < p.checked - KEEP) delete p.shifts[k];
}

// ------------------------------------------------------------ guardado

/** WORK-02 · el turno abierto guardado; cualquier cosa rara se descarta (el turno queda sin fichar, sin cobrar). */
function parseOpen(v: unknown, def: JobDef): OpenShift | undefined {
  if (!def.tasks || typeof v !== 'object' || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const int = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
  const c = o.choice as Record<string, unknown> | null;
  if (!int(o.day) || o.day < 1 || !int(o.at) || o.at < 0 || !c || typeof c !== 'object') return undefined;
  if (typeof c.label !== 'string' || typeof c.line !== 'string' || typeof c.score !== 'number' || !Number.isFinite(c.score)) return undefined;
  const num = (x: unknown): number | undefined => (typeof x === 'number' && Number.isFinite(x) ? x : undefined);
  const choice: JobChoice = { label: c.label, line: c.line, score: Math.max(-1, Math.min(1, c.score)), ...(num(c.energy) !== undefined ? { energy: num(c.energy) } : {}), ...(num(c.bonus) !== undefined ? { bonus: num(c.bonus) } : {}) };
  const items = def.tasks.restock.map((r) => r.garment);
  const t = (o.tasks ?? {}) as Record<string, unknown>;
  const r = (t.restock ?? {}) as Record<string, unknown>;
  const ru = (t.runner ?? {}) as Record<string, unknown>;
  const status = r.status === 'active' || r.status === 'later' ? r.status : 'offered';
  // Lo colocado: sólo productos de la tarea, sin repetir (recargar no suma colocaciones).
  const placed = [...new Set(Array.isArray(r.placed) ? r.placed.filter((g): g is string => typeof g === 'string' && items.includes(g)) : [])];
  const holding = typeof r.holding === 'string' && items.includes(r.holding) && !placed.includes(r.holding) && status === 'active' ? r.holding : undefined;
  const done = ru.done === true;
  const energy = num(o.energy);
  return {
    day: o.day, at: o.at, choice, extra: int(o.extra) && o.extra > 0 ? o.extra : 0,
    ...(energy !== undefined && energy >= 0 && energy <= 100 ? { energy } : {}),
    tasks: { restock: { status, items, placed, ...(holding ? { holding } : {}) }, runner: { done, score: done && typeof ru.score === 'number' ? Math.max(-1, Math.min(1, Math.round(ru.score))) : 0 } },
  };
}

/** Lo guardado, validado; cualquier cosa rara es «sin contrato» (una partida antigua no lo tiene). */
export function parseJob(v: unknown): JobProgress | null {
  if (typeof v !== 'object' || v === null) return null;
  const o = v as Record<string, unknown>;
  const int = (x: unknown): x is number => typeof x === 'number' && Number.isInteger(x);
  const def = JOBS.find((j) => j.id === o.job);
  if (!def || !int(o.level) || o.level < 0 || o.level >= def.levels.length) return null;
  if (o.status !== 'active' && o.status !== 'quit' && o.status !== 'fired') return null;
  if (!int(o.from) || !int(o.checked) || !int(o.good) || !int(o.strikes) || !int(o.streak)) return null;
  const shifts: Record<string, ShiftRecord> = {};
  if (typeof o.shifts === 'object' && o.shifts !== null) {
    for (const [k, r] of Object.entries(o.shifts as Record<string, unknown>)) {
      const s = r as Record<string, unknown> | null;
      if (!int(Number(k)) || !s || !['done', 'late', 'missed'].includes(s.result as string) || typeof s.score !== 'number' || typeof s.pay !== 'number') continue;
      shifts[k] = { result: s.result as ShiftResult, score: s.score, pay: s.pay };
    }
  }
  const dismissals: Record<string, number> = {};
  if (typeof o.dismissals === 'object' && o.dismissals !== null) {
    for (const [id, day] of Object.entries(o.dismissals)) {
      if (JOBS.some((j) => j.id === id) && int(day) && day > 0) dismissals[id] = day;
    }
  }
  const open = o.status === 'active' ? parseOpen(o.open, def) : undefined;
  const progress: JobProgress = {
    job: def.id, status: o.status, level: o.level, from: o.from, checked: o.checked,
    good: Math.max(0, o.good), strikes: Math.max(0, o.strikes), streak: Math.max(0, o.streak),
    ...(int(o.ended) ? { ended: o.ended } : {}), shifts,
    // Un turno abierto de un día ya cobrado no vuelve: no se cobra dos veces.
    ...(open && !shifts[open.day] ? { open } : {}),
  };
  return { ...progress, ...withDismissals(dismissalsOf({ ...progress, dismissals })) };
}
