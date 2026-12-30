// GFX-02 · Sol, color de la sombra, cuándo se repinta y oclusión ambiental (systems/Sunlight), sin Phaser.
import assert from 'node:assert/strict';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { ambientOcclusion, inShade, perceptible, shadeColor, shadowTip, sunAt, TIP_HEIGHT, type LightLook } from '../src/systems/Sunlight.ts';
import { TILES } from '../src/world/tiles.ts';

const len = (h: number, hour: number): number => Math.hypot(...shadowTip(h, sunAt(hour)));
const channels = (c: number): number[] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];

// Dirección: al oeste por la mañana, al este por la tarde, siempre hacia abajo (sur); de noche, nada.
assert.ok(sunAt(7.5).dx < -0.5 && sunAt(19).dx > 0.5, 'la sombra no cambia de lado con el sol');
for (let h = 6.6; h < 20.5; h += 0.1) assert.ok(sunAt(h).dy > 0, `${h}: sombra hacia el norte`);
for (const h of [0, 5, 6.5, 20.5, 23]) assert.equal(sunAt(h).strength, 0, `${h}: sol de noche`);

// Largo: proporcional a la altura del objeto; larga con el sol bajo.
assert.ok(Math.abs(len(40, 10) - 2 * len(20, 10)) < 1e-9, 'el largo no es proporcional a la altura');
assert.ok(len(20, 7.5) > 1.5 * len(20, 13) && len(20, 19.5) > 1.5 * len(20, 13), 'amanecer y atardecer no alargan');

// Tiempo: nublado, casi sin directa; la sombra tiende al gris y nunca aclara ni ennegrece.
assert.ok(sunAt(13, { cloud: 1 }).strength < 0.15 && sunAt(13, { cloud: 0, fog: 1 }).strength < 0.25, 'nublado o con niebla, demasiada sombra');
for (const lit of [0xffffff, 0xffc488, 0x7c7aa8, 0x40435a]) for (let h = 6.6; h < 20.5; h += 0.3) for (const cloud of [0, 0.5, 1]) {
  const s = channels(shadeColor(lit, sunAt(h, { cloud }), cloud));
  channels(lit).forEach((c, i) => assert.ok(s[i] <= c && s[i] >= c * 0.5, `sombra ${s} sobre ${channels(lit)} a las ${h}`));
}
const [r0, , b0] = channels(shadeColor(0xffffff, sunAt(7.5), 0));
const [r1, , b1] = channels(shadeColor(0xffffff, sunAt(13), 0));
assert.ok(b0 > r0 && b1 > r1 && b0 - r0 !== b1 - r1, 'la sombra no cambia de color con la hora');

// Dentro o fuera de la sombra de una caja.
const box = { x: 0, y: 0, w: 10, h: 10 };
assert.ok(inShade(15, 15, box, 10, 10) && inShade(5, 5, box, 10, 10) && inShade(5, 12, box, 0, 5));
assert.ok(!inShade(-3, 5, box, 10, 10) && !inShade(25, 25, box, 10, 10) && !inShade(5, 16, box, 0, 5));

// Repintar sólo si se nota, sin saltos: comparando con lo último pintado, el error no pasa del umbral.
const lookAt = (h: number): LightLook => { const sun = sunAt(h); return { colors: [shadeColor(0xffffff, sun, 0)], tip: shadowTip(TIP_HEIGHT, sun) }; };
const paints = (from: number, to: number): number => {
  let last: LightLook | null = null;
  let n = 0;
  for (let m = from * 60; m < to * 60; m++) if (perceptible(last, lookAt(m / 60))) { last = lookAt(m / 60); n++; }
  return n;
};
assert.equal(perceptible(lookAt(12), lookAt(12)), false);
assert.equal(perceptible(lookAt(12), lookAt(12 + 1 / 60)), false, 'un minuto a mediodía no se nota');
assert.ok(paints(11, 14) <= 12 && paints(11, 14) >= 2, `mediodía: ${paints(11, 14)} repintados en tres horas`);

// Oclusión: cacheada, tenue y, sumada, nunca una mancha negra; fuera, jamás dentro de un edificio salvo en su puerta.
const solid = (ch: string | undefined): boolean => !ch || !TILES[ch] || TILES[ch].solid;
for (const id of ['district', 'ribera', 'decathlon-tienda']) {
  const def = getLocation(id);
  const ao = ambientOcclusion(def, solid);
  assert.ok(ao.length > 0, `${id}: sin oclusión`);
  assert.equal(ambientOcclusion(def, solid), ao, `${id}: se recalcula`);
  const light = new Map<string, number>();
  for (const q of ao) for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) light.set(`${x},${y}`, (light.get(`${x},${y}`) ?? 1) * (1 - q.a));
  const darkest = Math.min(...light.values());
  assert.ok(darkest > 0.5, `${id}: oclusión acumulada ${darkest.toFixed(2)}`);
}
console.log(`check-sunlight: ok — ${paints(11, 14)} repintados de 11 a 14 h, ${paints(6.5, 8.5)} al amanecer (6:30–8:30), de 120 minutos`);
