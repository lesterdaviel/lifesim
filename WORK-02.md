# WORK-02 · Turno interactivo en Decathlon · PASS

Sin commit. Rama `vid-12-guia`, HEAD `74deaad`. En el árbol también están ALLEY-01, LIFE-02 y la regla de autonomía de
`CLAUDE.md`, todos sin commit y ajenos a este ticket. Ejecución directa, sin agentes.

## Decisión de arquitectura (informada)

Hasta ahora fichar era instantáneo: `Menus.clockIn` → `Jobs.work` cobraba, puntuaba y adelantaba el reloj hasta la
salida, así que no existía un «turno activo» en el que hacer tareas. Para Decathlon (y sólo para empleos con `tasks`)
el turno pasa a tener dos fases, con los modelos que ya había:

- **Fichar:** el mismo `clockInBlocker` y la misma decisión del día (o el minijuego de atención) abren el turno en
  `JobProgress.open`. Ahí se guardan el minuto de fichar, la decisión y las tareas. No se cobra ni se apunta nada.
- **Cerrar:** «Terminar el turno» en el fichaje, o solo al llegar la hora de salida (`GameState.settleJob`, que ya
  corre cada minuto). Las dos vías pasan por `Jobs.finishShift`, que llama al `Jobs.work` de siempre desde el minuto en
  que se fichó y con la puntuación de las tareas sumada al rendimiento. La aplicación es `GameState.closeShift`:
  sueldo, energía, tensión y reputación, lo mismo que hacía `Menus.clockIn`, una vez. El reloj avanza hasta la salida
  (nada si ya pasó).
- **Lo que no cambia:** sueldo, horarios, margen de llegada, tarde/puntual, faltas, ascensos, minijuego y Atalaya (sin
  `tasks`, su fichaje sigue siendo instantáneo). No hay un segundo reloj: el fichado-y-trabajando es el turno de
  `statusOf` en `'open'`, y `settle` no lo cuenta como falta.

## Sistemas reutilizados

`Jobs` (`work`, `clockInBlocker`, `settle`, `statusOf`, `parseJob`), `JobProgress` como modelo guardado, el catálogo
real (`data/retail.ts`, tienda `decathlon`), los percheros (`RackDef`) y el fichaje (`spot` con `job`) de la tienda,
la gente de la tienda (`Crowd`, visitantes) como cliente, `DialogueSystem.ask`, `Menu`, la interacción de siempre
(E / botón táctil) y `GameState.settleJob`.

## Tareas

**Reposición**
- Al fichar, Marta dice «Necesitamos reponer algunos productos antes de que llegue más gente.» con «Hacer la
  reposición» / «Dejarla para después».
- **Aplazada:** queda en el fichaje («Reposición: hacerla ahora») hasta el cierre.
- **Productos:** tres del catálogo real, cada uno a su perchero real y de su categoría (`data/jobs.ts` `tasks`):
  - Zapatillas de trail → «Zapatillas»;
  - Camiseta técnica → «Camisetas y sudaderas»;
  - Chaqueta cortavientos → «Chaquetas de montaña».
- **Recogida:** la tienda no tiene almacén, así que se recoge en el fichaje (la sala de personal), sin remodelar
  nada. Una unidad a la vez, en orden, y el nombre del siguiente sale en el menú del fichaje y en los avisos.
- **Colocación:** con E o el botón en su perchero; el alcance es el de cualquier interacción. En otro perchero:
  «Esto no va aquí: va en «…»» y sigue en la mano. Sin nada en la mano, el perchero abre la tienda como siempre.
- **Puntuación al cerrar:** 3 colocados → +1; 1–2 → 0; 0 (también si no se aceptó) → −1. Lo recogido y no colocado
  no cuenta. Las unidades son de la tarea: no entran en la bolsa ni en el stock.

**Cliente de running**
- **Quién es:** el primer cliente de la tienda (visitante, no personal) al que hablas con el turno abierto, una vez
  por turno: «Necesito unas zapatillas para empezar a correr. ¿Qué me recomiendas?».
- **Preguntar:** «Voy a correr dos veces por semana.» y dos modelos del catálogo real. La de trail es adecuada para
  empezar (dato mínimo añadido, `GarmentDef.startRunning`); la de fútbol sala no. La adecuada da +1 y «gracias»; la
  otra, 0.
- **Las más caras:** «Buscaba algo más sencillo.» → −1.
- **No ayudar:** −1, y el cliente se va con el comportamiento de siempre (`leaveSoon`).
- **Sin efectos económicos:** no hay venta ni dinero.

## Resultados de evaluación

Rendimiento del turno = asistencia (+1 puntual) + decisión del día + reposición + cliente, en `shifts[día].score`, el
registro de siempre. Así cuenta para «buen turno», la racha y el ascenso.

## Pruebas (ejecutadas)

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Fichar un turno válido | PASS | check-work-tasks B; e2e: abre sin cobrar |
| 2 | Rechazar/aplazar reposición | PASS | check C; e2e «Dejarla para después» → aplazada → «hacerla ahora» |
| 3 | Recoger y colocar los tres | PASS | check C; e2e escritorio: 3 colocados con E |
| 4 | Producto incorrecto / fuera de rango | PASS / NO VERIFICADO | check C y e2e: perchero equivocado «no va aquí». Fuera de rango: lo impide la interacción de siempre (check-interaction OK); sin caso propio |
| 5 | Cerrar con 0, 1, 2 y 3 colocados | PASS | check D (−1/0/0/+1); e2e: 3 → +1, móvil 1 → 0 |
| 6 | Asesorar bien | PASS | check D; e2e: trail → +1 |
| 7 | Modelo inadecuado | PASS | check D (0) |
| 8 | Las más caras | PASS | check D (−1) |
| 9 | No ayudar | PASS | check D (−1). El cliente que se va: NO VERIFICADO en el navegador |
| 10 | Evaluación combinada | PASS | check E; e2e: registro 4 = 1 + 1 + 1 + 1 |
| 11 | Turno incompleto | PASS | check G (cerrar sin terminar; pasada la salida, sin tiempo extra) |
| 12 | Llegar tarde | PASS | check G (tarde, se paga lo trabajado, como `work`) |
| 13 | Salir y volver a la tienda | PASS (lógica) | el estado vive en `JobProgress.open`. El e2e cambia de sitio dentro de la tienda; salir a la calle y volver: NO VERIFICADO |
| 14 | Recargar durante y tras el cobro | PASS | check F y H; e2e: F5 tras cobrar con el mismo dinero y registro, sin turno abierto |
| 15 | Días distintos | PASS | check I |
| 16 | Sin pagos, productos ni puntos duplicados | PASS | check C, D, F y H; e2e: +60 € una vez y la segunda vez no se ofrece cerrar |
| 17 | Cajas, compras, navegación | PASS (regresión) | check-decathlon, check-interaction, check-jobs, check-agenda y check-save-torture OK. Sin tareas, el perchero abre la tienda |

Comandos:
- `npm run build`: exit 0.
- `node scripts/check-work-tasks.ts`: 9 bloques OK (A–I).
- `node scripts/check-jobs.ts`, `check-decathlon.ts`, `check-save-torture.ts`, `check-agenda.ts`,
  `check-interaction.ts`: exit 0.
- `npm run test:e2e -- --only=work-tasks`: PASS, 101 s («cierre: dinero 120 → 180; registro
  {"result":"done","score":4,"pay":60}»).
- `npm run test:e2e -- --only=work-tasks-mobile`: PASS, 63 s (390×844 táctil; 1 colocado, score 2, +60 €; el joystick
  mueve).
- `node scripts/run-checks.mjs`: exit 0, «run-checks: OK 173/173 · 291 s».

Correcciones durante el trabajo:
- **Juego:** tras aceptar la reposición, el menú del fichaje se reabría y tras recoger no. Ahora en los dos casos se
  cierra y el jugador sigue.
- **Prueba (fixture):** el cliente se buscaba sólo entre los que estaban parados, y no había ninguno; ahora se busca
  cualquier visitante que no se esté yendo.
- **Prueba:** el menú del fichaje se cierra con «Volver»/Esc, que es su control real.

## Compatibilidad de guardado

`JobProgress.open` es opcional, sin cambio de versión. Una partida anterior carga sin turno abierto. `parseJob` valida
`open`:
- lo mal formado se descarta;
- de lo colocado sólo se aceptan productos de la tarea, sin repetir;
- lo que se lleva en la mano tiene que ser de la tarea y no estar colocado;
- la nota del cliente se recorta a −1…+1;
- un `open` de un día ya cobrado se ignora, así que no se cobra dos veces.

## Limitaciones y pendientes

- **Recogida:** es el fichaje (no hay almacén en la tienda). La recogida no se dibuja como objeto aparte.
- **El cliente de running:** es el primero al que se habla con el turno abierto, no uno que se acerque solo. Si no hay
  visitantes en la tienda, no hay a quién atender; la tarea queda sin hacer y cuenta 0.
- **Cierre automático:** a la hora de salida el turno se cierra solo y se cobra, sin un aviso en pantalla. Se ve en
  el móvil y en el registro.
- **Llegar tarde:** como siempre, cuenta desde el minuto de fichar, no desde que se cierra.
- **NO VERIFICADO en el navegador:** salir a la calle y volver con el turno abierto, el cliente que se va al no
  ayudarle, y el cierre automático a la hora de salida (cubierto sólo por `settle`/`finishShift` en el check).
- **Suite e2e entera:** no ejecutada.

## git diff --stat

```
 CLAUDE.md                   |  11 +    (ajeno)
 package.json                |   2 +-   (check-alley-errand, check-needs y check-work-tasks en la cadena)
 scripts/qa/e2e.mjs          | 581 +++  (ALLEY-01, LIFE-02 y WORK-02: work-tasks y work-tasks-mobile)
 src/data/activities.ts      |  32 ++-  (LIFE-02)
 src/data/foodItems.ts       |   2 +    (LIFE-02)
 src/data/items.ts           |  10 +-   (LIFE-02)
 src/data/jobs.ts            |  24 ++   (WORK-02)
 src/data/locations.ts       |   8 +-   (LIFE-02)
 src/data/reputation.ts      |   4 +-   (ALLEY-01)
 src/data/retail.ts          |   4 +-   (WORK-02)
 src/scenes/Menus.ts         | 126 +++  (ALLEY-01, LIFE-02 y WORK-02)
 src/scenes/WorldScene.ts    | 218 +++  (ALLEY-01, LIFE-02 y WORK-02)
 src/state/GameState.ts      | 126 +++  (ALLEY-01, LIFE-02 y WORK-02)
 src/systems/Activities.ts   |  24 +-   (LIFE-02)
 src/systems/AlleyDeals.ts   |   7 +-   (ALLEY-01)
 src/systems/Fitness.ts      |   7 +-   (LIFE-02)
 src/systems/Interaction.ts  |   5 +-   (ALLEY-01)
 src/systems/Jobs.ts         | 140 +++  (WORK-02)
 src/systems/Police.ts       |  13 +-   (ALLEY-01)
 src/systems/SaveSystem.ts   |   6 +    (ALLEY-01 y LIFE-02)
 src/systems/StreetFight.ts  |   4 +    (LIFE-02)
 src/systems/StreetLife.ts   |  12 +    (ALLEY-01)
 src/systems/TableService.ts |   6 +-   (LIFE-02)
 src/types/game.ts           |   4 +    (ALLEY-01 y LIFE-02)
 src/ui/Announcer.ts         |  17 +-   (LIFE-02-FIX)
 src/world/AlleyDealView.ts  |   5 +-   (ALLEY-01)
 26 files changed, 1344 insertions(+), 54 deletions(-)
 + nuevos de WORK-02: scripts/check-work-tasks.ts, WORK-02.md
```
