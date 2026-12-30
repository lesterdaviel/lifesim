// GFX-00 · Las cuentas del banco gráfico (scripts/qa/gfx-stats.mjs), con listas de las que se sabe el resultado.
import assert from 'node:assert/strict';
import { costStats, frameStats, meets, medianOf, percentile } from './qa/gfx-stats.mjs';

const seq = Array.from({ length: 100 }, (_, i) => i + 1);
assert.deepEqual([50, 95, 99, 100].map((p) => percentile(seq, p)), [50, 95, 99, 100]);
assert.equal(percentile([7], 1), 7);

// 198 fotogramas a 60 y 2 tirones de 100 ms: la media apenas baja; el 1 % low (esos dos) lo delata.
const hitch = frameStats([...Array(198).fill(1000 / 60), 100, 100])!;
assert.ok(hitch.fps > 57 && hitch.fps < 57.2 && hitch.low1 === 10 && hitch.p95 === 16.67 && hitch.over50 === 2, JSON.stringify(hitch));
assert.equal(meets(60, hitch), false);
assert.equal(meets(30, hitch), false, 'dos tirones de 100 ms no son 30 estables');
const smooth = frameStats(Array(600).fill(1000 / 60))!;
assert.deepEqual([smooth.fps, smooth.low1, meets(60, smooth), meets(30, smooth)], [60, 60, true, true]);
assert.equal(meets(60, frameStats(Array(300).fill(1000 / 30))!), false);
assert.equal(meets(30, frameStats(Array(300).fill(1000 / 30))!), true);

// Lo que no se midió es null, no cero.
assert.equal(frameStats([]), null);
assert.equal(costStats([]), null);
assert.equal(meets(60, null), null);
assert.equal(costStats([1, 3])!.avg, 2);
assert.deepEqual(medianOf([{ a: 1, b: null }, { a: 9, b: null }, { a: 3, b: { c: 5 } }]), { a: 3, b: { c: 5 } });
console.log('check-gfx-stats: OK');
