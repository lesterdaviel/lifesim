// CITY-02: frecuencias antes y después, con las mismas semillas y el mismo tiempo (planNight/planDay son deterministas;
// los robos, la misma calle simulada con y sin busyCrowd). Sólo mide e imprime. `node scripts/simulate-city-02.ts [días]`.
import { ALLEY_SPOTS } from '../src/data/alleyDeals.ts';
import { STREET_EVENTS } from '../src/data/streetEvents.ts';
import { planDay } from '../src/systems/AlleyDeals.ts';
import type { Clock } from '../src/systems/Crowd.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { STREET_PICKPOCKET } from '../src/systems/Pickpocket.ts';
import { planNight } from '../src/systems/StreetEvents.ts';
import { StreetLife, streetProfileFor } from '../src/systems/StreetLife.ts';

const DAYS = Number(process.argv[2] ?? 30);
const loc = getLocation('district');

// Peleas: una tirada por noche de jueves a domingo; antes 0.45.
for (const def of STREET_EVENTS) {
  const count = (chance: number): number => Array.from({ length: DAYS }, (_, d) => planNight({ ...def, chance }, loc, d + 1)).filter((n) => n.happens).length;
  console.log(`pelea ${def.id}: ${count(0.45)} → ${count(def.chance)} noches en ${DAYS} días (chance 0.45 → ${def.chance})`);
}

// Trapicheo: una tirada por franja y día (x1.5 viernes/sábado), con lluvia y pelea que la anulan.
const OLD: Record<string, { afternoon: number; evening: number; late: number }> = {
  'servicio-mayor': { afternoon: 0.05, evening: 0.35, late: 0.4 },
  'pasaje-reloj': { afternoon: 0.03, evening: 0.3, late: 0.35 },
};
for (const spot of ALLEY_SPOTS) {
  const tally = (odds: typeof spot.odds): string => {
    const c = { afternoon: 0, evening: 0, late: 0 };
    for (let d = 1; d <= DAYS; d++) for (const e of planDay({ ...spot, odds }, loc, d).episodes) c[e.slot]++;
    return `${c.afternoon}/${c.evening}/${c.late} (total ${c.afternoon + c.evening + c.late})`;
  };
  console.log(`trapicheo ${spot.id} tarde/noche/madrugada: ${tally(OLD[spot.id] ?? spot.odds)} → ${tally(spot.odds)}`);
}

// Carteristas: la calle del Carmen un sábado a las 19:00, en ventanas de 40 h de juego (20 min reales a 500 ms/min), hasta cubrir DAYS.
const MS = 500;
const at = (minutes: number): Clock => ({ day: 6 + Math.floor(minutes / 1440), hour: Math.floor((minutes % 1440) / 60), minute: minutes % 60 });
const robberies = (): number => {
  let total = 0;
  const windows = Math.ceil((DAYS * 24) / 40);
  for (let seed = 1; seed <= windows; seed++) {
    const life = new StreetLife(loc, streetProfileFor('district')!, seededRng(seed + 50));
    life.pickpocket.seed(seed + 1050);
    const who = { tx: 90, ty: 49 };
    let minutes = 19 * 60;
    life.populate(at(minutes), who);
    for (let t = 0, acc = 0; t < 20 * 60_000; t += 100) {
      acc += 100;
      if (acc >= MS) {
        acc -= MS;
        minutes++;
      }
      life.update(100, at(minutes), who);
    }
    total += life.pickpocket.stats.started;
  }
  return total;
};
const busy = STREET_PICKPOCKET.busyCrowd;
(STREET_PICKPOCKET as { busyCrowd: typeof busy }).busyCrowd = {};
const before = robberies();
(STREET_PICKPOCKET as { busyCrowd: typeof busy }).busyCrowd = busy;
const after = robberies();
console.log(`carteristas: ${before} → ${after} robos en ~${DAYS} días de juego (gente mínima/plena en plaza, tiendas y metro 6/14 → 4/10)`);
