#!/usr/bin/env node
// Ejecuta la cadena de `scripts.check` de package.json comando a comando, sin npm (H-010: `npm run check` se cuelga
// en algunas máquinas tras el primer comando). Para en el primer exit ≠ 0 y termina con una línea de resumen y el tiempo.
//   node scripts/run-checks.mjs              → toda la cadena
//   node scripts/run-checks.mjs --from=N     → reanuda desde el comando N (1-based)
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const chain = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts.check
  .split('&&').map((s) => s.trim()).filter(Boolean);
const from = Number(process.argv.find((a) => a.startsWith('--from='))?.slice(7) ?? 1);
const t0 = Date.now();
for (let i = from; i <= chain.length; i++) {
  const [bin, ...args] = chain[i - 1].split(/\s+/);
  const res = spawnSync(bin === 'node' ? process.execPath : bin, args, { stdio: 'inherit', shell: bin !== 'node' });
  if (res.status !== 0) {
    console.log(`run-checks: FAIL en ${i}/${chain.length}: ${chain[i - 1]} (exit ${res.status}) · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    process.exit(res.status || 1);
  }
}
console.log(`run-checks: OK ${chain.length - from + 1}/${chain.length} · ${((Date.now() - t0) / 1000).toFixed(0)} s`);
