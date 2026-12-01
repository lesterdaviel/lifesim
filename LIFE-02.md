# LIFE-02 · Necesidades y vida diaria · PASS

Sin commit. Rama `vid-12-guia`, HEAD `74deaad`. El árbol también lleva ALLEY-01 (sin commit, ajeno) y la regla de autonomía de `CLAUDE.md`.

Ejecución: `/autodev` BALANCED explícito. 4 microtareas (M1 núcleo, M2 vivienda, M3 ciudad y límites, M4 e2e), un builder por microtarea. Correcciones 0/2. Especialistas omitidos: gameplay-qa (los e2e con entradas reales cubren el recorrido) y visual-qa (sólo líneas de texto en la Bolsa existente). Presupuesto de 45 min superado (inicio 01:00; pausa a petición del usuario para liberar el equipo).

## Sistemas reutilizados

`GameState.setClock`/`TimeSystem.advanceMinutes` (única fuente temporal), energía actual, sistema de actividades (`data/activities`, `Activities.perform`/`blocker`, `Menus.run` con cerrojo `running`), Bolsa (`Commerce.consume`), piso HOME (cama, ducha, nevera y sofá reales), `TableService` (comida en mesa), quedadas (`gatheringTick`), `StreetFight.signUp`/`settle`, `Fitness.quote`, `onRobbed` de Pickpocket, `Announcer` para avisos y patrón de guardado opcional.

## Decisiones

- Bienestar = valor nuevo `mood` (0–100): `systems/Wellbeing` es tensión que baja sola, incompatible con «sin pérdida por tiempo» e inicio 60.
- Hambre −1 cada 10 min (−6/h); el sello avanza sólo lo consumido: proporcional, sin pérdida ni doble descuento.
- Comida completa = `ItemDef.meal` (sándwich, plato casero, plato preparado, bravas, takeaway con hunger ≥35) +40; resto de comida +15; bebidas 0.
- La nevera acepta kind `food` o `ingredient` (la primera en el orden del catálogo).
- Sofá: spot en (2,10), junto al sofá; en (3,10) tapaba el asiento `HOME_SOFA` (check-interaction exit 1).
- Retirarse de una pelea no es derrota: sólo el outcome `'lost'` resta −8.

## Implementado (archivos)

- `src/systems/Needs.ts` (nuevo)
- `src/state/GameState.ts`
- `src/types/game.ts`
- `src/systems/SaveSystem.ts`
- `src/data/items.ts`
- `src/data/foodItems.ts`
- `src/data/activities.ts`: `fridge-meal`, `sofa-rest`, mood en sleep/shower/shower-gel
- `src/systems/Activities.ts`: `bagFood`, `moodKey`
- `src/data/locations.ts`: spot Nevera (6,2); Sofá (2,10)
- `src/scenes/Menus.ts`: Bolsa (comer y líneas Hambre/Bienestar); `run` aplica efectos tras el reloj; quote con hambre
- `src/systems/Fitness.ts`: `MIN_HUNGER_TO_TRAIN` 15
- `src/systems/StreetFight.ts`: hambre en `signUp`; `minEnergy` 40 intacto
- `src/systems/TableService.ts`: `finished.meal`
- `src/scenes/WorldScene.ts`: avisos, −8 pelea, −10 robo con `took>0`, hambre en `startWorkout`/`startSpar`, restaurante +40/+5, social +8 al cerrar una quedada con el jugador presente
- `scripts/check-needs.ts` (nuevo)
- `package.json`: check-needs en la cadena (autorizado)
- `scripts/qa/e2e.mjs`: casos `needs` y `needs-mobile` (autorizado)

## Pruebas (ejecutadas)

Criterios A1–A11, todos PASS:

| Id | Criterio |
|----|----------|
| A1 | Valores iniciales y partidas antiguas |
| A2 | −6/h sin doble descuento |
| A3 | +40/+15/0 y avisos por cruce |
| A4 | Hambre <15 bloquea ejercicio/pelea; nunca andar, comprar, transporte ni casa |
| A5 | Energía ≥40 en pelea |
| A6 | −8/−10 una vez; sin pérdida por tiempo |
| A7 | Dormir +5 una vez por noche |
| A8 | Ducha, nevera, sofá |
| A9 | Sin dobles |
| A10 | Restaurante +40/+5, social +8, súper sin cambios |
| A11 | Bolsa legible, HUD intacto |

- `npm run build`: exit 0.
- `node scripts/run-checks.mjs`: OK 172/172 · 308 s (incluye check-needs).
- `npm run test:e2e -- --only=needs`: PASS 72 s (sin comida nada cambia; nevera +20 min, pan 2→1, hambre 40→78; ducha +15 min, bienestar +5; sofá +30 min, energía +8, bienestar +3; dormir +480 min, energía 100, bienestar +5 una vez; F5 sin repetir; Bolsa con Hambre/Bienestar; el jugador anda).
- `npm run test:e2e -- --only=needs-mobile`: PASS 42 s (nevera táctil, Bolsa por toque, joystick).
- Evaluator independiente: PASS en A1–A11.

## Guardado

Campo opcional `needs` sin subir `SAVE_VERSION`. Partida antigua: hambre 80, bienestar 60, sello en el minuto cargado, energía intacta. Valores fuera de 0–100 o NaN se recortan. Avisos y claves de eventos guardados: recargar no repite. check-save-torture, check-save-slots y check-persistence OK.

## LIFE-02-FIX · correcciones (ejecución directa, sin agentes)

Fallos corregidos:
1. **Hambre < 15 en todo el deporte.**
   - Baloncesto (`WorldScene.openCourt`) y futsal/penaltis y liga (`WorldScene.openPitch`) ahora lo comprueban, junto
     a su comprobación de energía y antes de empezar, con el mismo `HUNGRY_TO_TRAIN`.
   - El MMA ya estaba cubierto: entra por `startSpar`, que lo comprueba (`WorldScene.startSpar`, `practiceMma` sólo
     se usa al acabar).
2. **Dos sucesos en el mismo minuto.**
   - Nuevo `Needs.addMoodEvent` / `GameState.addMoodEvent`: clave `<base>#<n>`, de modo que dos robos o dos platos en
     el mismo minuto cuentan los dos.
   - Sólo se usa para sucesos que el juego no vuelve a lanzar al recargar (el robo se guarda al ocurrir; la mesa no
     se guarda).
   - Dormir, pelea y quedada siguen con su clave fija (`sleep:<día>`, `fight:<día>:<ronda>`, `social:<id>`), que es
     la que impide repetirlos tras recargar.
3. **Avisos que se perdían.**
   - `Announcer.queue`: si hay un anuncio a la vista, el aviso de hambre o cansancio sale cuando ese termina, sin
     repetirse si ya está en cola.
   - `say` (metro, pelea) no cambia. El aviso de `WorldScene` usa ahora `queue`.
4. **Partidas antiguas.** `startNeeds` empieza sin avisos dados: una partida que carga ya por debajo de un umbral
   (p. ej. antigua con energía < 25) avisa una vez en el primer instante, y no más.

Prueba cambiada, con justificación: en `check-needs` (a), la línea que exigía que empezar ya cansado *no* avisara
codificaba el fallo del punto 4. Se sustituye por su contrario: avisa una vez y no se repite.

Pruebas ejecutadas tras las correcciones (todas exit 0):
- `npm run build`.
- `node scripts/check-needs.ts`, con bloques nuevos:
  - (a) aviso al cargar ya cansado, también sin `needs`, una sola vez;
  - (i) dos robos o dos platos en el mismo minuto cuentan los dos, recargar no cambia nada y las claves fijas
    siguen deduplicando;
  - (j) `Announcer.queue` no pisa el anuncio en curso, sale después, no se duplica y sin anuncio sale al momento.
- `node scripts/check-basketball.ts`, `node scripts/check-campo-alto-futsal.ts`, `node scripts/check-league-play.ts`,
  `node scripts/check-regression.ts`.
- `node scripts/check-comfort.ts`: `Announcer` importa ahora `../config/comfort.ts`, con la extensión `.ts`, para
  poder cargarlo en node.

Archivos modificados en el FIX: `src/systems/Needs.ts`, `src/state/GameState.ts`, `src/scenes/WorldScene.ts`,
`src/ui/Announcer.ts`, `scripts/check-needs.ts`, `LIFE-02.md`.

## Limitaciones y pendientes

- **NO VERIFICADO en el juego:**
  - el bloqueo por hambre del baloncesto y el futsal (sólo build y revisión: son dos `if` junto a la comprobación de
    energía);
  - el bienestar de restaurante, robo, pelea perdida y quedada recorriendo el juego (punto 3 del FIX). Lo probado es
    la lógica pura y sus claves (`check-needs` h e i), y el enganche en `WorldScene` (`TableService` 'finished',
    `onRobbed`, `settleStreetFight` 'lost', `gatheringTick`) sólo por revisión de código. Un e2e para cada uno
    necesita forzar el suceso en el navegador y no cabía en el presupuesto del FIX.
- **Aviso en el primer instante:** sale con la primera actualización del reloj tras cargar. Si llega antes de que la
  escena registre el listener, se perdería. No se ha comprobado en el navegador.
- **Suite e2e entera:** no ejecutada. Los e2e `needs` y `needs-mobile` no se han relanzado: no cubren lo cambiado en
  el FIX.

## git diff --stat

```
 CLAUDE.md                   |  11 ++   (regla de autonomía, ajeno)
 package.json                |   2 +-
 scripts/qa/e2e.mjs          | 412 +++++++++++++++++++++++++++++++++++++++++++-
 src/data/activities.ts      |  32 +++-
 src/data/foodItems.ts       |   2 +
 src/data/items.ts           |  10 +-
 src/data/locations.ts       |   8 +-
 src/data/reputation.ts      |   4 +-   (ALLEY-01)
 src/scenes/Menus.ts         |  44 ++++-
 src/scenes/WorldScene.ts    | 134 +++++++++++++-
 src/state/GameState.ts      |  84 +++++++++
 src/systems/Activities.ts   |  24 ++-
 src/systems/AlleyDeals.ts   |   7 +-   (ALLEY-01)
 src/systems/Fitness.ts      |   7 +-
 src/systems/Interaction.ts  |   5 +-   (ALLEY-01)
 src/systems/Police.ts       |  13 +-   (ALLEY-01)
 src/systems/SaveSystem.ts   |   6 +
 src/systems/StreetFight.ts  |   4 +
 src/systems/StreetLife.ts   |  12 ++   (ALLEY-01)
 src/systems/TableService.ts |   6 +-
 src/types/game.ts           |   4 +
 src/world/AlleyDealView.ts  |   5 +-   (ALLEY-01)
 22 files changed, 793 insertions(+), 43 deletions(-)
 + nuevos: src/systems/Needs.ts, scripts/check-needs.ts, LIFE-02.md
```

Las cifras de `e2e.mjs`, `GameState`, `Menus`, `WorldScene`, `SaveSystem` y `types` incluyen también hunks de ALLEY-01.
