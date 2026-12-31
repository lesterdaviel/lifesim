// GFX-06 · Emisión selectiva (data/emission.ts, systems/Emission.ts): cada local con su clase de luz, las temperaturas
// pedidas, la noche sin quemar ni teñir a la gente, y la alternativa económica. Sin Phaser. `node scripts/check-emission.ts`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMISSION, STYLE_EMISSION, TRAFFIC_EMISSION, type EmissionKind } from '../src/data/emission.ts';
import { emissionHalo, emissionLight, emissionOf, emissionPool } from '../src/systems/Emission.ts';
import { allLocations } from '../src/systems/LocationSystem.ts';
import { isOpen, placesOfType } from '../src/systems/Places.ts';
import { mix, multiply } from '../src/systems/Sunlight.ts';
import { NIGHT } from '../src/systems/ColorGrading.ts';

type Rgb = readonly [number, number, number];
const rgb = (c: number): Rgb => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const luma = ([r, g, b]: Rgb): number => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const kinds = Object.keys(EMISSION) as EmissionKind[];

// 1. Todo local con fachada tiene su clase: ninguno se queda con la luz de una casa por olvido.
const style = new Map(allLocations().flatMap((l) => (l.buildings ?? []).map((b) => [b.id, b.style] as const)));
const shops = placesOfType('business').filter((p) => p.building);
for (const p of shops) assert.ok(STYLE_EMISSION[style.get(p.building!)!], `${p.id}: su fachada (${style.get(p.building!)}) no tiene clase de luz`);

// 2. Temperaturas: cada familia, en su sitio.
for (const k of ['home', 'cafe', 'food', 'bar'] as const) {
  for (const c of EMISSION[k].light) {
    const [r, g, b] = rgb(Number.parseInt(c.slice(1), 16));
    assert.ok(r > g && g > b && r - b > 90, `${k} ${c}: debe ser ámbar`);
  }
}
assert.ok(new Set(EMISSION.home.light).size >= 3, 'las viviendas, cálidos variables');
for (const k of ['hospital', 'screen', 'vending'] as const) {
  const [r, , b] = rgb(emissionLight(k));
  assert.ok(b > r, `${k}: blanco frío`);
}
const sport = rgb(emissionLight('sport'));
assert.ok(Math.max(...sport) - Math.min(...sport) <= 10, 'deporte: blanco neutro');
const tube = rgb(emissionLight('metro'));
assert.ok(tube[1] >= tube[0] && tube[1] >= tube[2] && tube[1] - tube[0] < 30, 'metro: fluorescente, blanco con algo de verde');
const cross = rgb(emissionHalo('pharmacy')[0]);
assert.ok(cross[1] > cross[0] * 1.5 && cross[1] > cross[2] * 1.3, 'farmacia: la cruz, verde');
const [magenta, violet, blue] = [0, 1, 2].map((i) => rgb(emissionLight('club', i)));
assert.ok(magenta[0] > magenta[2] && magenta[2] > magenta[1], 'discoteca: magenta');
assert.ok(violet[2] > violet[0] && violet[0] > violet[1], 'discoteca: violeta');
assert.ok(blue[2] > blue[1] && blue[1] > blue[0], 'discoteca: azul');
assert.equal(emissionOf('cafe'), 'cafe');
assert.equal(emissionOf('res-brick'), 'home');

// 3. Nadie sale teñido: la luz que llega al suelo (y a quien lo pisa) conserva los tres canales.
const LAMP = 0xffc27a;
for (const k of kinds) {
  for (let i = 0; i < 4; i++) {
    for (const accent of [1, 1.25]) {
      const c = rgb(emissionPool(k, LAMP, i, accent));
      assert.ok(Math.min(...c) >= 0.42 * Math.max(...c), `${k}/${i}: su charco tiñe a la gente (${c})`);
    }
  }
}

// 4. Sin quemar: en el muro más claro, con la dispersión y lo más fuerte del halo que asoma tras el rótulo, queda color.
const HALO_RING = 0.26;
const WALLS = { claro: 0xefece6, piedra: 0xb8b0a0, oscuro: 0x2a2640 };
let hottest = 0;
for (const k of kinds) {
  const [halo, a] = emissionHalo(k);
  assert.ok(a >= 0 && a <= 0.7 && EMISSION[k].spill <= 0.5 && EMISSION[k].reflect <= 1.4, `${k}: fuera de los límites`);
  for (const [name, wall] of Object.entries(WALLS)) {
    const [r, g, b] = rgb(multiply(wall, mix(NIGHT, halo, EMISSION[k].spill)));
    const [hr, hg, hb] = rgb(halo);
    const L = luma([r + hr * HALO_RING * a, g + hg * HALO_RING * a, b + hb * HALO_RING * a]);
    hottest = Math.max(hottest, L);
    assert.ok(L < 215, `${k} en muro ${name}: quemado (${L.toFixed(0)})`);
    if (a > 0) assert.ok(L > luma(rgb(multiply(wall, NIGHT))), `${k} en muro ${name}: el halo no se ve`);
  }
}

// 5. El horario manda: a las 4 de un martes, casi todo a oscuras; a las 20 h de un jueves, casi todo encendido.
const open = (day: number, h: number): number => shops.filter((p) => isOpen(p, day, h, 0)).length;
const late = open(2, 4);
const evening = open(4, 20);
assert.ok(late <= shops.length * 0.1 && evening >= shops.length * 0.7, `abiertos: ${late} de madrugada, ${evening} por la tarde, de ${shops.length}`);
const lighting = readFileSync(new URL('../src/world/Lighting.ts', import.meta.url), 'utf8');
assert.match(lighting, /const on = night > 0\.05 && \(!e\.place \|\| this\.opened\(e\.place\)\);[\s\S]{0,160}e\.halo\?\.[^\n]*setVisible\(on\)/, 'el halo se enciende y se apaga con su rótulo');
assert.match(lighting, /for \(const s of this\.signs\) \{\s*if \(!this\.opened\(s\.place\)\) continue;/, 'la dispersión de un rótulo, sólo con el local abierto');

// La composición suma de verdad: con el ADD de Phaser (ONE, DST_ALPHA) las pasadas sucesivas apagaban los halos.
const depth = readFileSync(new URL('../src/world/LightDepth.ts', import.meta.url), 'utf8');
assert.match(depth, /blendModes\[Phaser\.BlendModes\.ADD\]\.func = \[r\.gl\.ONE, r\.gl\.ONE\]/, 'LightDepth: mezcla aditiva sin alfa de destino');

// 6. Tráfico: frenar se distingue de ir con las luces puestas; nada pasa de 1.
assert.ok(TRAFFIC_EMISSION.brakeHalo >= TRAFFIC_EMISSION.tailHalo * 2.5, 'el freno se ve de lejos');
for (const [k, v] of Object.entries(TRAFFIC_EMISSION)) assert.ok(v > 0 && v <= 1, `${k}: ${v}`);
assert.ok(TRAFFIC_EMISSION.beam + TRAFFIC_EMISSION.beamWet <= 0.8, 'el haz no quema el asfalto');

// 7. Móvil: con calidad baja no hay halos ni dispersión; con media, sólo halos. El núcleo y el charco, en todas.
const quality = readFileSync(new URL('../src/config/quality.ts', import.meta.url), 'utf8');
for (const [level, halos] of [['high', 2], ['medium', 1], ['low', 0]] as const) assert.match(quality, new RegExp(`${level}: \\{[^}]*halos: ${halos}\\b`), `${level}: halos ${halos}`);

console.log(`check-emission: OK — ${kinds.length} clases, ${shops.length} locales (${evening} encendidos un jueves a las 20 h, ${late} un martes a las 4) · muro más iluminado ${hottest.toFixed(0)}/255`);
