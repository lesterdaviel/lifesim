// Sin Web Audio: lo usan audio/CityAudio (lo mete en un búfer que se repite), world/CorroView (el compás) y scripts/check-corro.ts.

/** Un pulso de la base, en ms, a 90 pulsaciones. Los gestos del corro y el remate (systems/Rap.stepCount) van a este compás. */
export const BEAT_MS = 60_000 / 90;
/** Pulsos de un compás. El remate cae en el último. */
export const BAR_BEATS = 4;
/** Pulsos de una vuelta: dos compases. */
export const LOOP_BEATS = 8;

const KICKS = [0, 2.5, 4, 5.5, 6.5];
const SNARES = [1, 3, 5, 7];
/** Bajo: [pulso, Hz]. */
const BASS: readonly (readonly [number, number])[] = [[0, 55], [1.5, 55], [2.5, 65.4], [4, 49], [5.5, 49], [6.5, 58.3]];

/**
 * La base del corro, sintetizada: bombo, caja, platillo, bajo y una clave que marca los pulsos (más aguda, el cuarto). Una vuelta exacta en mono, de −1 a 1, siempre la misma;
 * cada golpe se apaga antes del final, así que la repetición no chasca.
 */
export function beatLoop(rate: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(Math.round((rate * BEAT_MS * LOOP_BEATS) / 1000));
  let seed = 0x5eed;
  const noise = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 2147483648 - 1;
  };
  const hit = (beat: number, seconds: number, wave: (t: number) => number): void => {
    const from = Math.round((rate * BEAT_MS * beat) / 1000);
    const n = Math.min(Math.round(rate * seconds), out.length - from);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      // Entra en 2 ms y sale del todo al acabar.
      out[from + i] += wave(t) * Math.min(1, t / 0.002) * (1 - i / n);
    }
  };
  for (const b of KICKS) hit(b, 0.28, (t) => 0.5 * Math.sin(2 * Math.PI * (48 * t + 4 * (1 - Math.exp(-t * 28)))) * Math.exp(-t * 9));
  for (const b of SNARES) hit(b, 0.16, (t) => (0.2 * noise() + 0.1 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t * 18));
  for (let b = 0; b < LOOP_BEATS; b += 0.5) hit(b, 0.04, (t) => (b % 1 ? 0.07 : 0.045) * noise() * Math.exp(-t * 60));
  for (let b = 0; b < LOOP_BEATS; b++) hit(b, 0.05, (t) => 0.13 * Math.sin(2 * Math.PI * (b % BAR_BEATS === BAR_BEATS - 1 ? 1320 : 880) * t) * Math.exp(-t * 70));
  for (const [b, hz] of BASS) hit(b, 0.5, (t) => 0.22 * (Math.sin(2 * Math.PI * hz * t) + 0.35 * Math.sin(4 * Math.PI * hz * t)) * Math.exp(-t * 3));
  for (let i = 0; i < out.length; i++) out[i] = Math.max(-1, Math.min(1, out[i]));
  return out;
}

/** El primer pulso de un compás que no cae antes de `after`, si uno cae en `origin` (ms del mismo reloj). */
export function barAfter(origin: number, after: number): number {
  const bar = BEAT_MS * BAR_BEATS;
  return origin + Math.ceil((after - origin) / bar) * bar;
}
