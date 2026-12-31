// GFX-08 · Color por barrio, hora, tiempo y estación (data/colorGrading, systems/ColorGrading), sin Phaser: los perfiles
// se distinguen, las transiciones no saltan, la calle se lee en cualquier combinación y la piel, la ropa y las señales
// siguen siendo del color que son. `node scripts/check-color-grading.ts`.
import assert from 'node:assert/strict';
import { DAY_PHASES, DISTRICT_GRADING, PHASE_SCRIPT, type DayPhase } from '../src/data/colorGrading.ts';
import { DISTRICTS } from '../src/data/districts.ts';
import { DISTRICT_IDENTITIES, LOCATION_DISTRICT } from '../src/data/districtIdentity.ts';
import { LOCATIONS } from '../src/data/locations.ts';
import { METRO_GRADE } from '../src/data/stationLighting.ts';
import { districtLamp, gradingOf, seasonTint, skyAt, streetSky, weatherSky, wetGround, type Grading } from '../src/systems/ColorGrading.ts';
import { gradeAt, hex, zonesOf } from '../src/systems/Districts.ts';
import { multiply, perceptible, shadeColor, shadowTip, sunAt, TIP_HEIGHT, type LightLook } from '../src/systems/Sunlight.ts';
import { weatherAt, type Weather } from '../src/systems/Weather.ts';

const ch = (c: number): [number, number, number] => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const lum = (c: number): number => { const [r, g, b] = ch(c); return 0.299 * r + 0.587 * g + 0.114 * b; };
const dist = (a: number, b: number): number => Math.hypot(...ch(a).map((v, i) => v - ch(b)[i]));
const step = (a: number, b: number): number => Math.max(...ch(a).map((v, i) => Math.abs(v - ch(b)[i])));
const CLEAR: Weather = { cloud: 0, rain: 0, wet: 0, celsius: 18, sky: 'clear', temp: 'mild' };
const NEUTRAL = gradingOf({ id: 'sin-barrio', kind: 'exterior' });

// Los cinco barrios pedidos, con sitio en el mapa; las siete fases, todas en el guion.
const IDS = ['vallesco', 'ribera', 'casco-antiguo', 'campo-alto', 'puerta-central'];
const SITE = new Map(IDS.map((id) => {
  const loc = LOCATIONS.find((l) => l.kind === 'exterior' && LOCATION_DISTRICT[l.id] === id);
  assert.ok(loc && DISTRICT_GRADING[id] && DISTRICT_IDENTITIES[id], `${id}: sin perfil o sin calle`);
  return [id, loc] as const;
}));
const G = new Map<string, Grading>([...SITE].map(([id, loc]) => [id, gradingOf(loc)]));
for (const p of DAY_PHASES) assert.ok(PHASE_SCRIPT.some(([, q]) => q === p), `la fase ${p} no sale en el guion`);
for (const l of LOCATIONS.filter((x) => x.kind === 'interior')) assert.equal(gradingOf(l), NEUTRAL, `${l.id}: un interior con luz de barrio`);

// Límites: de día casi blanco; nunca un filtro. Las farolas, cálidas (ART_BIBLE §6).
const FLOOR: Record<DayPhase, number> = { dawn: 0xe0, morning: 0xdc, noon: 0xe4, golden: 0xcc, blue: 0xe4, night: 0xea, small: 0xe4 };
for (const [id, g] of Object.entries(DISTRICT_GRADING)) {
  for (const p of DAY_PHASES) assert.ok(Math.min(...ch(hex(g.light[p]))) >= FLOOR[p], `${id}: ${p} (${g.light[p]}) tiñe demasiado`);
  assert.ok(!g.wash || g.wash[1] <= 0.05, `${id}: velo del suelo > 0,05`);
  const c = G.get(id)!;
  for (const z of Object.values(DISTRICTS)) {
    const [r, gr, b] = ch(districtLamp(c, hex(z.lamp[0])));
    assert.ok(r >= gr && gr >= b, `${id}: farola fría`);
  }
}

// Se distinguen: a mediodía (poco), al atardecer, de noche y en la sombra.
const at = (g: Grading, hour: number, w = CLEAR, day = 20): number => streetSky(g, day, hour, w);
for (const [i, a] of IDS.entries()) for (const b of IDS.slice(i + 1)) {
  const [ga, gb] = [G.get(a)!, G.get(b)!];
  const gaps = [9, 13, 19.2, 23].map((h) => dist(at(ga, h), at(gb, h)));
  assert.ok(Math.max(...gaps) >= 10, `${a} y ${b} no se distinguen: ${gaps.map((d) => d.toFixed(0)).join('/')}`);
}
const noon = sunAt(12);
const shadeOf = (id: string): number => shadeColor(0xffffff, noon, 0, G.get(id)!.shade);
const [vr, , vb] = ch(shadeOf('vallesco'));
assert.ok(vb - vr > 25, 'Vallesco: la sombra no es azulada');
assert.ok(IDS.every((id) => id === 'casco-antiguo' || lum(shadeOf(id)) > lum(shadeOf('casco-antiguo'))), 'Casco Antiguo: su sombra no es la más honda');
assert.ok(IDS.every((id) => id === 'campo-alto' || lum(shadeOf(id)) < lum(shadeOf('campo-alto'))), 'Campo Alto: su sombra no es la más ligera');
const [rr, , rb] = ch(at(G.get('ribera')!, 19.2));
const [nr, , nb] = ch(at(NEUTRAL, 19.2));
assert.ok(rr - rb < nr - nb, 'Ribera: el atardecer no es más suave que el de la ciudad');
const [sr, sg, sb] = ch(METRO_GRADE.shadow);
assert.ok(sg > sr && sg >= sb && sg < 0x28, 'metro: la sombra no es verdosa');

// Graduales: minuto a minuto (también al pasar de medianoche) y de un día al siguiente. El salto, sobre el del cielo de
// siempre: lo que añade el barrio no se ve entrar.
for (const g of [NEUTRAL, ...G.values()]) for (let m = 0; m < 1440; m++) {
  const next = ((m + 1) % 1440) / 60;
  const own = step(at(g, m / 60), at(g, next)) - step(skyAt(m / 60), skyAt(next));
  assert.ok(own <= 2, `salto de ${own} a las ${(m / 60).toFixed(2)}`);
}
for (let d = 1; d <= 740; d++) assert.ok(step(seasonTint(d), seasonTint(d + 1)) <= 1, `la estación salta el día ${d}`);
assert.ok(dist(seasonTint(100), seasonTint(290)) > 8, 'verano e invierno, iguales');

// Se lee: un año entero, cada media hora, con el tiempo de verdad y las zonas del sitio. Frente a la luz sin barrio no se
// pierde más de un 10 % de claridad, y ni la sombra baja al negro.
let worst = 1;
let darkest = 255;
let darkestBefore = 255;
const seen = new Set<string>();
for (let day = 1; day <= 365; day++) for (let h = 0; h < 24; h += 0.5) {
  const w = weatherAt(day, h);
  seen.add(w.sky);
  const base = weatherSky(skyAt(h), w);
  const s = sunAt(h, w);
  for (const [id, loc] of SITE) {
    const g = G.get(id)!;
    const sky = streetSky(g, day, h, w);
    worst = Math.min(worst, lum(sky) / lum(base));
    const ground = wetGround(sky, w.wet);
    const shade = shadeColor(ground, s, w.cloud, g.shade);
    ch(shade).forEach((v, i) => assert.ok(v <= ch(ground)[i] && v >= ch(ground)[i] * 0.45, `${id}, día ${day} ${h} h: sombra ${ch(shade)} sobre ${ch(ground)}`));
    const zones = zonesOf(loc).map((z) => gradeAt(DISTRICTS[z.profile], h));
    for (const c of [shade, ...zones.map((z) => multiply(ground, z))]) darkest = Math.min(darkest, lum(c));
    const before = wetGround(base, w.wet);
    for (const c of [shadeColor(before, s, w.cloud), ...zones.map((z) => multiply(before, z))]) darkestBefore = Math.min(darkestBefore, lum(c));
  }
}
for (const sky of ['clear', 'cloudy', 'fog', 'light-rain', 'heavy-rain', 'storm']) assert.ok(seen.has(sky), `el año no trae ${sky}: no se ha probado`);
assert.ok(worst >= 0.9, `un barrio quita ${((1 - worst) * 100).toFixed(1)} % de claridad`);
assert.ok(darkest >= darkestBefore * 0.9, `lo más oscuro del año, ${darkest.toFixed(0)} frente a ${darkestBefore.toFixed(0)}: negro empastado`);

// Los colores de identidad, bajo cada barrio y a toda hora: se mueven poco frente a la luz de la ciudad y,
// en la misma escena (la luz es la misma para todos), dos cualesquiera siguen igual de separados.
const KEEP = { 'piel clara': 0xf1c9a5, 'piel media': 0xc68642, 'piel oscura': 0x6b4226, rojo: 0xd23b3b, verde: 0x3fa35c, ámbar: 0xf0b030, azul: 0x3a6fc4, blanco: 0xf4f1ea };
let drift = 0;
let apart = 1;
for (const [id, g] of G) for (let h = 0; h < 24; h += 0.5) for (const [name, c] of Object.entries(KEEP)) {
  const mine = multiply(c, at(g, h));
  const d = dist(mine, multiply(c, at(NEUTRAL, h)));
  drift = Math.max(drift, d);
  assert.ok(d <= 32, `${id} a las ${h}: ${name} se mueve ${d.toFixed(0)}`);
  for (const [other, o] of Object.entries(KEEP)) if (other !== name) {
    const kept = dist(mine, multiply(o, at(g, h))) / dist(multiply(c, at(NEUTRAL, h)), multiply(o, at(NEUTRAL, h)));
    apart = Math.min(apart, kept);
    assert.ok(kept >= 0.85, `${id} a las ${h}: ${name} y ${other} se confunden (${kept.toFixed(2)})`);
  }
}

// Coste: cuántas veces se repinta el mapa de luz en un día despejado, frente a la ciudad sin barrio.
const paints = (g: Grading): number => {
  let last: LightLook | null = null;
  let n = 0;
  for (let m = 0; m < 1440; m++) {
    const s = sunAt(m / 60);
    const sky = at(g, m / 60);
    const look: LightLook = { colors: [sky, shadeColor(sky, s, 0, g.shade)], tip: s.strength > 0.02 ? shadowTip(TIP_HEIGHT, s) : [0, 0] };
    if (perceptible(last, look)) {
      last = look;
      n++;
    }
  }
  return n;
};
const city = paints(NEUTRAL);
const cost = [...G].map(([id, g]) => [id, paints(g)] as const);
for (const [id, n] of cost) assert.ok(n <= city * 1.25, `${id}: ${n} repintados al día frente a ${city}`);

console.log(`check-color-grading: ${G.size} barrios · claridad mínima ${(worst * 100).toFixed(1)} % · lo más oscuro ${darkest.toFixed(0)} (antes ${darkestBefore.toFixed(0)}) · color de identidad, hasta ${drift.toFixed(0)}, separación ≥ ${(apart * 100).toFixed(0)} % · repintados al día ${city} → ${cost.map(([, n]) => n).join('/')}`);
