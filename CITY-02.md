# CITY-02 — Actividad callejera visible · ESTADO: PASS (cerrado 2026-11-30)

Sin commit. Rama `vid-12-guia`, HEAD `1a8b688`. El árbol mezcla URB-01 / V2-08 (ajenos a este ticket).

## Hecho

| Req. | Estado | Dónde |
|---|---|---|
| 1. Carteristas: minCrowd/fullCrowd 4/10 solo en plaza, commercial y metro (resto 6/14) | PASS | `Pickpocket.ts` `busyCrowd`, `crowdFactor(n, type)` (sesión anterior) |
| 1. Víctima ~2 s quieta, mirando al carterista, «¡Mi cartera!» | PASS | `Pickpocket.ts` `noticeMs`, `StreetLife` `noticed`, `world/ShoutView.ts` |
| 1. Testigo ~3 s mirando a la víctima y luego sigue | PASS | `Bystanders.ts` `pickBystanders`, `witnessMs` |
| 1. El jugador no provoca robos | PASS | `check-pickpocket` §7 (mismo segundo con y sin jugador) |
| 1. Policía reutilizada: la víctima NPC espera a la patrulla (`respond.hold`) | PASS | `StreetLife.dispatch` (esta sesión). Sin esto, `check-police` fallaba con 4/10: la víctima se iba antes de que llegara la patrulla |
| 2. Pelea: `chance` 0.45 → 0.70; horario, días y lluvia sin tocar | PASS | `data/streetEvents.ts` |
| 2. Rumor a las 20:00 solo si hay pelea esa noche (planNight determinista), 1 vez al día | PASS | `def.rumor`, `StreetEvent.rumorDue/rumorSaid`, `StreetLife.rumor`, `WorldScene` |
| 3. Trapicheo: odds 0.10/0.55/0.45 en servicio-mayor y pasaje-reloj | PASS | `data/alleyDeals.ts` |
| 3. Ruta, orientación mutua, separación, vigía que alterna, dispersión ante autoridad, lluvia, exclusión con pelea, cooldown | PASS (ya existía) | `systems/AlleyDeals.ts` `memberAt`/`observe`/`planDay`; `check-alley-deals` |
| 4. Reacciones variadas: unos siguen, otros (máx. 2) se paran ~2 s y vuelven a su camino; nunca alguien ocupado | PASS | `REACT` en `Bystanders.ts`, `StreetLife.react`; tras un robo y al empezar cada asalto de la pelea (boca del callejón) |

## Probabilidades

- **Pelea patio-mayor:** `chance` 0.45 → 0.70. Es una tirada por noche (jueves a domingo), escalada por reputación e identidad del barrio.
- **Trapicheo servicio-mayor:** 0.05/0.35/0.40 → 0.10/0.55/0.45.
- **Trapicheo pasaje-reloj:** 0.03/0.30/0.35 → 0.10/0.55/0.45.
- En los dos callejones es una tirada por franja y día, ×1.5 viernes y sábado.

## Pruebas ejecutadas (todas en el árbol actual salvo la cadena completa)

- **`npm run build`:** OK.
- **`check-pickpocket`:** OK. El §8 nuevo da 24 sucesos: 4 personas se paran y 21 siguen.
- **`check-street-events`:** OK. Peleas el 37 % de 365 noches; rumor en 136 noches y en ninguna sin pelea.
- **`check-alley-deals`:** OK. 7.62 ratos por sitio y semana.
  - El techo de la prueba pasa de 7 a 10. Es justificado porque el ticket fija las probabilidades nuevas y la media teórica ya supera 7; el comentario está en la prueba.
- **`check-police`:** OK, tras el cambio de `hold`.
- **`node scripts/simulate-city-02.ts 30`** (mismas semillas, antes → después):
  - peleas: 10 → 13 noches;
  - servicio-mayor: 27 → 37 ratos;
  - pasaje-reloj: 25 → 36 ratos;
  - robos: 3 → 14.
- **Cadena completa (`node scripts/run-checks.mjs`):**
  - Primer intento: el paso 90 (`check-police`) falló y se corrigió con `hold`.
  - Pasada final sobre el árbol definitivo: **OK 169/169**, 382 s. Incluye `check-save-torture`, `check-save-slots` y `check-persistence`.
- **E2E (`npm run test:e2e -- --only=npc-tracks,save,boot-move`):** **3 PASS**. Evidencia en `.autodev/e2e/2026-11-30T11-49-05-757Z/`.
- **Guardado:** no hay campos nuevos que se guarden (el rumor y las reacciones son efímeros). El e2e `save` y los checks de guardado pasan.
- **Navegador** (contexto aislado, partida nueva, :5197; ninguna partida real):
  - El rumor aparece a las 20:01–20:02 en un peatón junto a la boca del callejón.
  - El texto, a 18 px sobre la cabeza y repartido en 3 líneas, se lee bien (captura).
  - El robo forzado da «¡Mi cartera!» y deja a la víctima parada (1849 ms) y girada hacia el carterista.
  - La reacción al empezar un asalto salta una sola vez al pasar de descanso a asalto, y se paró 1 peatón.
  - Si en la boca del callejón no hay nadie libre, no reacciona nadie ni se dice el rumor. Es lo correcto: la ciudad no habla sola.
  - Ningún error en la consola.

## Limitaciones y riesgos

- **El rumor puede no oírse:** solo lo dice alguien libre a 12 tiles o menos de la boca del callejón durante 20:00–20:30. Si a esa hora no pasa nadie, esa noche no lo dice nadie, sin forzarlo.
- **`reactRng` en simulación:** con un RNG con semilla, cada calle nueva repite la misma secuencia, así que en los checks la proporción de quien se para sale menor (4/25). En el juego usa `Math.random` (≈50 %).
- **Robo sin captura en cámara:** el robo forzado salió fuera de la cámara; la víctima se comprobó por script, no por captura.
- **Trapicheo y rumor sin reacción del entorno:** el trapicheo sigue sin provocar reacciones de los peatones, a propósito: es discreto. Los mirones salen tras un robo y en cada asalto de la pelea.

## Archivos de CITY-02

- **Sesión anterior:** `Pickpocket.ts`, `check-pickpocket.ts` (§7), `Bystanders.ts` (nuevo), `ShoutView.ts` (nuevo), y los hunks del grito en StreetLife y WorldScene.
- **Esta sesión:**
  - datos: `data/streetEvents.ts`, `data/alleyDeals.ts`;
  - sistemas: `StreetEvents.ts` (`rumorDue`/`rumorSaid`), `StreetLife.ts` (`say`, `react`, `rumor`, `reactRng`, `hold` en `dispatch`), `Bystanders.ts` (`REACT`);
  - vista y escena: `ShoutView.ts` (ajuste de línea, -18), `WorldScene.ts` (rumor y reacción en el bucle de eventos de calle);
  - pruebas: `check-pickpocket.ts` (§8), `check-street-events.ts` (rumor), `check-alley-deals.ts` (techo), `scripts/simulate-city-02.ts` (nuevo).

## git diff --stat (archivos de CITY-02; algunos llevan además hunks de URB-01)

```
 scripts/check-alley-deals.ts   |   3 +-
 scripts/check-pickpocket.ts    | 140 +++++++++-
 scripts/check-street-events.ts |  18 ++
 src/data/alleyDeals.ts         |   4 +-
 src/data/streetEvents.ts       |   7 +-
 src/scenes/WorldScene.ts       |  84 ++++++  (incluye URB-01)
 src/systems/Pickpocket.ts      |  30 ++-
 src/systems/StreetEvents.ts    |  21 ++
 src/systems/StreetLife.ts      | 114 +++++++-  (incluye URB-01)
 9 files changed, 402 insertions(+), 19 deletions(-)
 nuevos: src/systems/Bystanders.ts (39), src/world/ShoutView.ts (27), scripts/simulate-city-02.ts (65)
```

**Rollback:** se deshacen a mano solo esos hunks; StreetLife y WorldScene también tienen hunks de URB-01, que no hay que tocar.
