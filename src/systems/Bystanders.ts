// Sin Phaser: quién de la calle se para a mirar algo que pasa cerca (un robo, CITY-02). Lo usa StreetLife y lo recorre
// scripts/check-pickpocket.ts.

/**
 * Cómo reacciona la gente de paso (StreetLife.react): de los libres cerca, cada uno se para con probabilidad `stop`
 * (los demás siguen), como mucho `max`, durante `ms` de tiempo activo. `rumorMs`: lo que dura a la vista un comentario.
 */
export const REACT = { stop: 0.5, max: 2, ms: 2_000, rumorMs: 4_000 } as const;

/** Lo que hace falta saber de alguien para decidir si está libre para mirar (StreetLife.Walker lo cumple). */
export interface Bystander {
  kind: 'staff' | 'visitor' | 'street';
  x: number;
  y: number;
  vanish: boolean;
  staying: boolean;
  settled: boolean;
  delay: number;
  leader?: unknown;
  gait?: 'jog';
  talking?: boolean;
  incident?: unknown;
  respond?: unknown;
  riding?: unknown;
}

/**
 * Los `max` curiosos más cercanos a `at` (a `radius` tiles o menos) que están libres: de paso, sin papel en nada
 * (robo, aviso policial, taxi), sin hablar con el jugador, sin ir a irse, sin grupo, sin correr y sin estar ya parados.
 * Determinista: por distancia y, a igual distancia, por orden en la lista.
 */
export function pickBystanders<T extends Bystander>(people: readonly T[], at: { x: number; y: number }, radius: number, max: number): T[] {
  const leaders = new Set(people.map((p) => p.leader).filter(Boolean));
  const d = (p: T): number => Math.hypot(p.x - at.x, p.y - at.y);
  return people
    .filter((p) => p.kind === 'visitor' && !p.vanish && !p.staying && !p.settled && p.delay <= 0 && !p.leader && !leaders.has(p) && !p.gait && !p.talking && !p.incident && !p.respond && !p.riding && d(p) <= radius)
    .sort((a, b) => d(a) - d(b))
    .slice(0, max);
}
