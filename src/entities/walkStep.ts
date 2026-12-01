// Sin Phaser: lo usan entities/Walker y scripts/check-walker-bounds.ts.
import type { Vec2 } from '../types/game';

/**
 * Dónde queda quien anda de `from` hacia `target` tras `deltaMs`, sin pasarse. El Walker se mueve sólo con
 * esto, en el frame en que su IA le hace dar el paso: nunca con una velocidad de física que siga corriendo
 * mientras la escena no actualiza a nadie (un menú, el mapa, un fundido). Esa velocidad residual es la que
 * llevaba a los pasajeros del andén al fondo negro y a la vía (QA-METRO).
 */
export function stepToward(from: Vec2, target: Vec2, speed: number, deltaMs: number, pace = 1): Vec2 {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const distance = Math.hypot(dx, dy);
  const reach = (speed * pace * Math.max(0, deltaMs)) / 1000;
  if (!(distance > 0) || reach >= distance) return { x: target.x, y: target.y };
  return { x: from.x + (dx / distance) * reach, y: from.y + (dy / distance) * reach };
}
