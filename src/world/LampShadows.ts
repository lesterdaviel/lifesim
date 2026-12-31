import Phaser from 'phaser';
import { CAST_PER_PX, shadowTip, type Sun } from '../systems/Sunlight';

/**
 * Sombra de farola: de noche, quien pasa cerca de una farola encendida echa
 * una sombra larga y tenue hacia el lado contrario, más corta y marcada cuanto
 * más cerca está. world/Lighting publica aquí las farolas y cuánto de noche
 * es (y el color del cielo, para teñir el primer plano: world/Foreground); los
 * personajes (entities/Character, entities/Player) la leen al moverse.
 * De día, la misma imagen es la sombra del sol, con el lado y el largo de las del mapa de luz.
 * Una imagen por persona y una búsqueda entre las farolas del sitio: barato.
 */
export const LAMP_LIGHT: {
  night: number;
  lamps: { x: number; y: number }[];
  sky: number;
  /** El sol con el que está pintado el mapa de luz; null de noche, dentro y con el cielo cerrado. */
  sun: Sun | null;
  /** Cuánto de mojado está el suelo (0–1); dentro, seco. */
  wet: number;
  /** Si ese punto ya está a la sombra de un edificio. */
  shaded: (x: number, y: number) => boolean;
} = { night: 0, lamps: [], sky: 0xffffff, sun: null, wet: 0, shaded: () => false };

/** Alto de una persona dibujada, en px. */
const PERSON = 24;
/** Largo de la textura fx-shadow-long. */
const LONG = 20;

/** La sombra del sol de quien tiene los pies en (x, y), con la imagen de la de farola. */
function sunShadow(img: Phaser.GameObjects.Image, x: number, y: number): void {
  const sun = LAMP_LIGHT.sun;
  const alpha = sun ? 0.7 * sun.strength * (1 - LAMP_LIGHT.night) : 0;
  if (!sun || alpha < 0.05 || LAMP_LIGHT.shaded(x, y)) {
    img.setVisible(false);
    return;
  }
  const [ox, oy] = shadowTip(PERSON * CAST_PER_PX, sun);
  // La textura se deshace hacia la punta: algo más larga para que se lea hasta donde llega.
  img.setVisible(true).setPosition(x, y - 1).setDepth(y - 1).setRotation(Math.atan2(oy, ox)).setScale((Math.hypot(ox, oy) * 1.5) / LONG, 1).setAlpha(alpha);
}

/** Hasta dónde llega la sombra de una farola, en px de mundo. */
const REACH = 72;

/** Coloca la sombra de farola de quien tiene los pies en (x, y); sin farola cerca o de día, la del sol. */
export function lampShadow(img: Phaser.GameObjects.Image, x: number, y: number, visible = true): void {
  if (!visible) {
    img.setVisible(false);
    return;
  }
  if (LAMP_LIGHT.night < 0.25) return sunShadow(img, x, y);
  let best: { x: number; y: number } | undefined;
  let bestD = REACH;
  for (const l of LAMP_LIGHT.lamps) {
    const d = Math.hypot(x - l.x, y - l.y);
    if (d < bestD) {
      bestD = d;
      best = l;
    }
  }
  if (!best || bestD < 3) return sunShadow(img, x, y);
  const near = 1 - bestD / REACH;
  img
    .setVisible(true)
    .setPosition(x, y - 1)
    .setDepth(y - 1)
    .setRotation(Math.atan2(y - best.y, x - best.x))
    .setScale(0.7 + (1 - near) * 0.8, 1)
    .setAlpha(Math.min(1, near * 1.4) * LAMP_LIGHT.night * 0.55);
}
