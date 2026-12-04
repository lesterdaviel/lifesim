# HEALTH-01 · Salud del jugador (iteración 1 de 3)

Salud 0–100 con estados, modificadores, hábitos diarios, agotamiento, sueño reparador, lesión por sobreesfuerzo y avisos
de umbral. Sin cambio de `SAVE_VERSION`.

## Archivos

| Archivo | Qué |
|---|---|
| `src/systems/Health.ts` (nuevo) | Lógica pura: `HEALTH`, `HealthState`, `startHealth`, `parseHealth`, `healthStatus`, `healthModifiers`, `payWithHealth`, `setHealth`/`applyDamage`/`heal`, `processElapsed`, `processDay`, `settleHealth`, `onFoodConsumed`, `onSleepCompleted`, `canExercise`, `onExerciseStarted`, `thresholdWarnings`, `HEALTH_TEXT` |
| `scripts/check-health.ts` (nuevo) | Casos numéricos A1–A10 con `node:assert/strict` |
| `src/types/game.ts` | `GameStateData.health?: HealthState` |
| `src/systems/SaveSystem.ts` | `parseState`: `health` sólo si existe la clave (`parseHealth`), patrón de `parseInjury`/`parseHospital` |
| `src/state/GameState.ts` | `_health`, `health`, `healthValue`, `applyHealth` (emite `health:changed` y el aviso por `needs-warning`), `sleepCompleted`, `exerciseBlocker`, `exerciseStarted` (sin aviso propio, F3), `sleeping`; `setClock` → `settleHealth`; setter de `energy` con tope; `eat` → `onFoodConsumed`; `healthPay` (sueldo × modificador) y `paidLines` (el diálogo con lo cobrado); `closeShift` → `healthPay`; `snapshot.health` |
| `src/scenes/Menus.ts` | `run`: `sleep`/`nap` avanzan el reloj con `state.sleeping`; sólo `sleep` llama a `sleepCompleted`; el turno suelto (`casual`) cobra con `healthPay`; `clockIn` cobra con `healthPay` (F1) |
| `src/scenes/WorldScene.ts` | Paso del jugador × `healthModifiers(healthValue).speed`; `openTraining`: bloqueo en crítico y sorteo de lesión por sesión (cubre máquinas y clases); `startSpar`: bloqueo y sorteo (F2); `startCourt`/`startPitch`: bloqueo (F2) |

## Sistemas reutilizados

- Reloj: `GameState.setClock` (junto a `settleNeeds`), minutos absolutos de `absNow()`.
- Avisos: el canal existente `needs-warning` (cadena «Título. Cuerpo»), que ya pinta `WorldScene`.
- Guardado: patrón opcional de `parseInjury`/`parseHospital`.
- Entrenamiento: `WorldScene.openTraining` → `Menus.openTraining`/`openKickClass` → `startWorkout`.

## Configuración (`HEALTH`)

Umbrales 70/40/1 · velocidad 1/0.9/0.7 · salario 1/0.9/0.9 · energía máx. 100/100/50 · sueño bueno 300 min · reparador
480 min (+2/día) · agotamiento −1/60 min con energía 0 despierto · lesión: energía <20, 10 %, salud = min(salud, 60).

## Decisiones

- El sueño cuenta para el día en que empieza (una noche 23:00–07:00 son 480 min de ese día); sin esto, cada noche partida
  en medianoche penalizaría.
- El día cargado sin clave `health` no penaliza (`lastProcessedHealthDay = día`); su medianoche sólo reinicia contadores.
- `thresholdWarnings(prev, next)` sin parámetro `armed`: el rearme es implícito (sólo avisa al cruzar desde ≥ umbral), y
  cargar no llama a nada, así que no avisa.
- El bloqueo y la lesión del gimnasio van en `WorldScene.openTraining` (un sitio cubre máquinas y clases), no en `Menus`.
- `closeShift` devuelve el `ShiftClose` con el sueldo ya modificado (lo que se cobró de verdad) y sus líneas con ese importe.
- F1 · sueldo: las tres rutas de sueldo de trabajo (`GameState.closeShift`, `Menus.clockIn` y el turno suelto `casual` de
  `Menus.run`) pasan por `GameState.healthPay`; el diálogo enseña lo cobrado (`paidLines` sustituye el importe). No se
  tocan `Menus.studied` (matrícula, práctica y el encargo de un curso: pago por un trabajo puntual de estudios, no un
  sueldo de empleo), regalos, transferencias ni el pago del recado del callejón.
- F2 · ejercicio: combate (`startSpar`), tiros a canasta (`startCourt`) y penaltis (`startPitch`) consultan
  `exerciseBlocker` al principio, con el texto en el diálogo del sitio. Sólo el combate sortea la lesión (una vez, con el
  ring libre y antes de cobrar la clase o la inscripción; si se lesiona, no empieza); tiros y penaltis son esfuerzo corto.
- F3 · un solo canal para la lesión: el diálogo del sitio que corta la sesión. `exerciseStarted` ya no emite
  `needs-warning` (el cambio de salud sigue avisando por `applyHealth` si cruza un umbral).

## Verificación

| Comando | Exit | Línea clave |
|---|---|---|
| `npm run build` (corrección 1) | 0 | `✓ built in 1.74s` |
| `node scripts/check-health.ts` (corrección 1) | 0 | `check-health: OK` |
| `node scripts/check-jobs.ts` (corrección 1) | 0 | `empleo: Decathlon Polígono Norte · … · ok` |
| `node scripts/check-fitness.ts` (corrección 1) | 0 | `entrenar OK: 8 puestos entrenables, …` |
| `npm run build` | 0 | `✓ built in 1.06s` |
| `node scripts/check-health.ts` | 0 | `check-health: OK` |
| `node scripts/check-needs.ts` | 0 | `check-needs: OK` |
| `node scripts/check-fitness.ts` | 0 | `entrenar OK: …` |
| `node scripts/check-jobs.ts` | 0 | `empleo: … · ok` |
| `node scripts/check-hospital.ts` | 0 | `OK: hospital …` |
| `node scripts/check-vehicle-hit.ts` | 0 | `check-vehicle-hit: OK (A1–A9)` |
| `node scripts/check-save-torture.ts` | 0 | `OK: todo vuelve igual tras cargar…` |
| `node scripts/check-save-slots.ts` | 0 | `check-save-slots: OK …` |
| `node scripts/check-persistence.ts` | 0 | `check-persistence: OK …` |

| Criterio | Esperado | Observado | Estado |
|---|---|---|---|
| A1 | antigua = 100, sin aviso ni penalización | check-health A1 | PASS (pura) |
| A2 | 0 válido y persistente; NaN/−5/150/'50' saneados | check-health A2 | PASS |
| A3 | estados, modificadores, tope sin relleno | check-health A3 (pura); setter de `energy` | PASS pura; GameState NO VERIFICADO en ejecución |
| A4 | 59/60/180 → 0/−1/−3, resto; dormir no agota | check-health A4 | PASS |
| A5 | −1/−1/−2, points 0 no cuenta, una vez/día, saltos y medianoche | check-health A5 | PASS |
| A6 | +2 una vez/día, tope 100, siesta no | check-health A6 | PASS |
| A7 | lesión con RNG, 90→60, 30→30, energía 20 sin sorteo, bloqueo con texto | check-health A7: `canExercise` 0/30/39 bloquean, 40 no; cableado por texto en `startSpar`/`startCourt`/`startPitch`/`openTraining` | PASS pura y de cableado; UI NO VERIFICADO |
| A8 | cruces, rearme, prioridad, sin avisos al cargar | check-health A8 | PASS |
| A9 | velocidad y sueldo real; NPC y vehículos intactos | `payWithHealth` (50 → 90 %, 20 → 90 %) en check-health; `healthPay` en `closeShift`, `clockIn` y `run` por texto; el paso sólo en `this.player.weatherPace` | PASS pura y de cableado; navegador NO VERIFICADO |
| A10 | `injury` de VEH-HIT-01 convive; checks existentes PASS | check-health A10 y la tabla de arriba | PASS |

Navegador: NO VERIFICADO. `check-health.ts` se escribió junto con `Health.ts` y pasó al primer intento: no hay ejecución
en rojo registrada. GameState importa Phaser y no se ejecuta en node: su cableado sólo lo cubre `tsc`.

## Riesgos

- `snapshot` siempre incluye `health`: una partida guardada con esta versión ya no es «sin clave».
- `paidLines` sustituye el importe por texto (`euros(base)` → `euros(pay)`): si un texto de turno escribiera el sueldo de
  otra forma, enseñaría el bruto (el cobro sigue siendo el correcto).
- Las peleas del patio de atrás (`WorldScene`, «La persona de la libreta») no consultan `exerciseBlocker`; fuera de F2.
- Con lesión en el combate, la reserva del ring (`ringHold`, 10 min) queda puesta, igual que en los demás `fail` de ahí.

## Iteraciones siguientes (fuera de esta)

- **Iteración 2:** ingreso hospitalario de 24 h con factura, deuda médica y fases idempotentes; inconsciencia a 0 con
  controles bloqueados y traslado al hospital.
- **Iteración 3:** sección «Mi salud» del teléfono; avisos de lesión y de alta del hospital; unificar el `injury` de
  VEH-HIT-01 (`GameState.injury`) con `HealthState.injury`.
