// GFX-00 · Las cuentas de scripts/qa/gfx-bench.mjs, sin navegador: las prueba scripts/check-gfx-stats.ts.

/** Percentil por rango más cercano de una lista ya ordenada de menor a mayor. */
export const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))];

const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Resumen de los intervalos entre fotogramas (ms). FPS medios: fotogramas entre tiempo, no la media de los FPS.
 * 1 % low: los FPS de la media del 1 % de fotogramas más lentos (al menos uno).
 */
export function frameStats(intervals) {
  if (!intervals.length) return null;
  const s = [...intervals].sort((a, b) => a - b);
  const total = s.reduce((a, b) => a + b, 0);
  const worst = s.slice(-Math.max(1, Math.ceil(s.length / 100)));
  return {
    frames: s.length, seconds: r2(total / 1000), fps: r2((s.length * 1000) / total),
    low1: r2((worst.length * 1000) / worst.reduce((a, b) => a + b, 0)),
    p50: r2(percentile(s, 50)), p95: r2(percentile(s, 95)), p99: r2(percentile(s, 99)), max: r2(s[s.length - 1]),
    over25: s.filter((x) => x > 25).length, over50: s.filter((x) => x > 50).length,
  };
}

/** Media y percentiles de un coste (ms por fotograma). Null si no se pudo medir. */
export function costStats(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  return { avg: r2(s.reduce((a, b) => a + b, 0) / s.length), p95: r2(percentile(s, 95)), p99: r2(percentile(s, 99)), max: r2(s[s.length - 1]) };
}

/**
 * «Estable» con números. 60: media ≥ 59, p95 ≤ 17,5 ms y como mucho un 1 % de fotogramas perdidos (> 25 ms).
 * 30: media ≥ 30, p99 ≤ 34 ms y ninguno por encima de 50 ms.
 */
export function meets(target, f) {
  if (!f) return null;
  return target === 60 ? f.fps >= 59 && f.p95 <= 17.5 && f.over25 / f.frames <= 0.01 : f.fps >= 30 && f.p99 <= 34 && f.over50 === 0;
}

/** Mediana de varias pasadas, campo a campo; los null no cuentan. */
export function medianOf(list) {
  const ok = list.filter((x) => x !== null && x !== undefined);
  if (!ok.length) return null;
  if (typeof ok[0] === 'number') {
    const s = [...ok].sort((a, b) => a - b);
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : r2((s[m - 1] + s[m]) / 2);
  }
  if (typeof ok[0] !== 'object' || Array.isArray(ok[0])) return ok[0];
  return Object.fromEntries([...new Set(ok.flatMap(Object.keys))].map((k) => [k, medianOf(ok.map((x) => x[k]))]));
}
