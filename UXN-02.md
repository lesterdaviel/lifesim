# UXN-02 · Puertas de locales: entrar y salir sin fallos

Modo BALANCED. Rama `vid-12-guia`. Implementación: builder (UXN-02 y UXN-02b). El orquestador ejecuta los
comandos y los valida el evaluador; los resultados de abajo son los que el orquestador midió y le pasó al
builder. Estado final: **cerrado en FAIL** (UXN-02 y UXN-02b; Gate y evaluador independiente en FAIL).
Conservado: H-1 (fundido de salida real en las puertas). Con GPU real, 81 transiciones sin bloqueo. `doors` y
`doors-mobile` no llegan a PASS: falla de forma intermitente la comprobación `lockedAtControl` (A4) en las salidas
al barrio. H-5 se revirtió y pasa al ticket independiente `UXN-03.md`.

## 1. Auditoría y locales elegidos

| Local | Edificio (data/vallesco.ts) | Fachada | Portal en calle | Spawn de vuelta | Interior | Spawn interior | Salida | Horario (data/places.ts) |
|---|---|---|---|---|---|---|---|---|
| Cafetería Pausa | `cafe-door` (vallesco.ts:149) | `s` | (56,15) | (56,16) `down` | `cafe` (locations.ts:184) | `entry` (8,10) `up` | `exit` (8,11) → `district/cafe-door` (locations.ts:237) | 7–22 (places.ts:76) |
| Súper Rosales | `super-door` (vallesco.ts:151) | `n` | (6,19) | (6,18) `up` | `supermarket` (interiors.ts:263) | `entry` (5,11) `up` (exitTo, interiors.ts:31-35, h=14) | `exit` (5,12) → `district/super-door` (interiors.ts:278) | 9–22, domingo 10–15 (places.ts:83) |

Ninguno de los dos portales declara `minutes` ni hay `fare` en `PortalDef` (src/types/game.ts:18-38): cruzar
debe costar 0 € y 0 min (más el tic natural del reloj).

### Hallazgo H-1 (corrección 1, tras el Gate del ciclo 1): corte seco al cruzar una puerta

- **Evidencia.** En `src/scenes/WorldScene.ts:5253` (`go`), la condición era
  `camera.fadeEffect.isComplete && camera.fadeEffect.direction === false`. En
  `node_modules/phaser/src/cameras/2d/effects/Fade.js`, `direction` vale `true` en un fadeOut y `false` en un fadeIn.
  Cuando termina el fadeIn de `create()`, queda `isComplete = true`, `direction = false` y `alpha = 0`. Por eso,
  después de cualquier llegada, `go()` reiniciaba la escena sin fadeOut: un corte seco. El comentario decía que el
  caso buscado era «ya está a negro», es decir, un fadeOut completado.
- **Arreglo.** `if (camera.fadeEffect.isComplete && camera.fadeEffect.direction) restart();` y el comentario
  corregido. No se cambian `TRANSITION_MS`, la cámara ni nada más de `src/`.
- **Cómo se encontró.** El corte seco se dedujo leyendo el código. No se reprodujo antes del arreglo: el Gate
  falló por un falso positivo de la prueba, no por el corte.
- **Cambio de la prueba y por qué no la debilita.** La prueba tomaba `isComplete && direction === false` como
  «a negro», que es justo el estado con la imagen visible: falso positivo («A8 cafe entrar #1 … negro true» con el
  interior en la captura). Ahora `black = fadeEffect.alpha >= 0.99`. A8 sigue exigiendo `!leaving`, `ready` y
  `!black`, y además exige un fadeOut real: `maxAlpha >= 0.99` entre la acción y el cambio de sitio. Si alguien
  vuelve a meter el corte seco, la prueba falla. `metrics.json` guarda `maxAlpha` por transición. Si la guía de
  primeros días aparece tras un cruce, se anota en `extras.guia`.

- **Defectos del instrumento (no del juego), resueltos en la corrección 2 sin relajar umbrales:**
  1. Condición de negro invertida: `isComplete && direction === false` es el fadeIn terminado, con la imagen
     visible. Desde la corrección 1, `black = alpha >= 0.99`.
  2. Muestreo cortado por el cambio de sitio: el observador sólo miraba alpha antes del primer cambio de sitio,
     pero `go()` escribe `state.locationId` (WorldScene.ts:5237) antes del fadeOut (:5255). Por eso se quedaba con
     el alpha inicial de Fade.js:223 (`maxAlpha 5e-324`). Ahora se muestrea mientras `W.leaving`. El final del fadeOut
     se engancha con `camerafadeoutcomplete` (`fadeOutDone`), que fija `maxAlpha = 1`. `fadeOutSamples` cuenta los
     tics con `leaving`. La aserción `maxAlpha >= 0.99` no cambia.

- **Corrección 3, ajuste del fixture.** Al llegar al café se abre un diálogo que pausa el reloj. `settle` lo cerraba
  pero no soltaba el reloj, y `closeTalk` sí lo hace. Ahora `settle` también lo suelta, `cross` espera (máx. 1 s) a
  que no haya diálogo ni menú antes de la acción, y si se agota el tiempo de `waitArrive`, el error incluye el estado
  de la escena, el fundido y el reloj. Es preparación del fixture, no la acción probada; no cambia ninguna aserción,
  umbral ni tiempo de espera.

Fallo demostrado por lectura de código en el ciclo 1: ninguno. En la corrección 1: H-1.

## 2. Contrato de transición y fuentes de posición

1. `interact` → `WorldScene.travel` (WorldScene.ts:5065): sale si `leaving`; valida bici, sitio sin mapa,
   tren, vivienda ajena, **horario** (`closedPlace` → diálogo `closedLines`, sin cambio), reputación y recinto.
2. `passThrough` (5136): spawn de llegada = la puerta por la que se entró (`cameIn.door`) si ese spawn existe
   en el destino; si no, `portal.to.spawn`.
3. `go` (5213): guardia `leaving`, `leaving = true`, `halt`, oculta indicación; `getLocation/getSpawn` en
   try/catch (error → se queda, aviso «Puerta», `recordTransitionError`); escribe `locationId`, `position`
   (`spawnToWorld`, LocationSystem.ts:350: centro del tile y borde inferior) y `facing`; `advanceMinutes(minutes)`
   **una vez**; `persist()`; `fadeOut(TRANSITION_MS=180)` → `scene.restart`.
4. `create()`: `leaving = false` (629), `readyAt = now + ARRIVAL_LOCK_MS (450)` (962), `setPaused(false)` (978).
5. SHUTDOWN (1057): suelta entradas, oculta la indicación, quita el autoguardado.

Fuente de posición: siempre los datos (`spawns` del destino). La prueba lee portal y spawn de `data/` por
`LocationSystem.getLocation`, nunca coordenadas escritas.

## 3. Input, cancelación y recuperación

- `pressedAny` usa JustDown/consume: una pulsación es una acción; mantener E no repite.
- Mientras `leaving`, `update` sólo hace `halt` (1133); `travel` y `go` vuelven sin hacer nada.
- Tras llegar, `readyAt` bloquea la acción 450 ms y el botón táctil no ofrece etiqueta (`action: null`, 1444).
- Etiqueta táctil: `actionLabel` (1596) → «Salir» si el label del portal empieza por «Salir», si no «Entrar».
- Cerrado: diálogo con el horario, sin `go`; nada de estado cambia.
- Error de datos: el jugador se queda con control y se le avisa.

## 4. Archivos modificados y motivo

| Archivo | Motivo |
|---|---|
| `src/scenes/WorldScene.ts` | H-1: `go` sólo se salta el fundido si ya hay un fadeOut completado (línea 5253). |
| `scripts/qa/e2e.mjs` | Casos `doors` y `doors-mobile` (CASES + RUN) con el arnés existente; `harness` devuelve `artifacts` para escribir `metrics.json`; `doors-mobile` usa el arnés móvil. UXN-02b: instrumentación del muestreador (ticks, lastError, lastCheck, maxTickGap), flag `--gpu` opcional (d3d11 en lugar de SwiftShader, con el renderer en la salida), «control» = `player && !leaving` (H-4), comprobación `lockedAtControl` y un reintento único si un diálogo de historia se queda con la E. |
| `UXN-02.md` | Este informe. |
| `UXN-03.md` | Ticket independiente del bloqueo antidoble toque (H-5), sin implementar. |

H-5 (`WorldScene.ts` `create`/`update`) se aplicó y **se revirtió**: en `src/` sólo queda H-1.

## 5. Pasos reproducibles

```bash
npm run test:e2e -- --list
npm run test:e2e -- --only=doors
npm run test:e2e -- --only=doors-mobile
npm run test:e2e -- --only=doors --gpu   # H-3: con GPU real
node scripts/check-venues.ts
node scripts/check-navigation.ts
node scripts/check-persistence.ts
npm run build
npm run test:e2e -- --only=metro,save,mobile,boot-move,collision
node scripts/check-save-torture.ts
node scripts/check-title-save.ts
node scripts/check-save-slots.ts
npm run check
```

Métricas: `.autodev/e2e/<ejecución>/doors/metrics.json` y `.../doors-mobile/metrics.json`; línea `resumen:` en la salida.

## 6. Resultados: 40 ciclos

**NO VERIFICADO.** Se completó 1 transición en escritorio y 2 en táctil, no las 80 + 20 previstas.

- `doors` (escritorio): **FAIL** en la primera salida cafe→district (tiempo de 5 s agotado en `waitArrive`). La
  entrada a cafe fue bien: control a 737–818 ms, maxAlpha 1, fadeOutDone, 13 muestras con `leaving`, hijos 228→228,
  npc 8→8, escenas 2→2. La captura del fallo muestra al jugador ya en district delante de la puerta del café,
  con el indicador E y el reloj en 11:05.
- `doors-mobile`: entrada con control a 916 ms y salida terminada con control a 5930 ms. A1 falla: la etiqueta
  táctil estaba vacía en la 2.ª entrada. Los hijos de district se mantienen en 1281.

### Hallazgo H-2: causa del tiempo agotado

- **Observación.** El volcado de UXN-02b, microtarea 1, muestra el observador vivo: 101 tics, 26 ms desde el
  último, `lastError` null. `lastCheck` tiene la condición ya cumplida (now 48650 ≥ readyAt 43828, leaving false),
  pero `tReady` se fija en 49333 (performance.now), justo después de que venza el plazo. En ese momento el juego
  va a 17 fps y el fadeIn sigue en alpha 0.592. Con GPU real (optimizer, :5197), el fundido dura ~220 ms y la
  llegada a district tiene un solo fotograma de 867 ms, el de `create()`; el resto va a 16,7 ms. Phaser
  `TimeStep.smoothDelta` (node_modules/phaser/src/core/TimeStep.js:569-574) recorta el delta a ≤ 16,7 ms tras
  `resetDelta` (:513, `_coolDown = 120`).
- **Inferencia (no confirmada).** En Chrome headless con SwiftShader (scripts/qa/e2e.mjs, `harness`), el `create()`
  de district (1281 hijos) bloquea el hilo principal unos 5 s. Durante ese bloqueo no corren ni el `setInterval`
  ni el `waitFor` por CDP, así que el plazo de 5 s se agota dentro del bloqueo. El alpha 0.592 es sólo el primer
  fotograma después. La medida `maxTickGap` (hueco máximo entre tics del observador, por transición, en
  `metrics.json` y en el error de `waitArrive`) lo confirmará o lo descartará.
- **Alcance.** Es un coste que la escena ya tenía (antes también se reiniciaba al cruzar), no un bloqueo que
  introduzca UXN-02. La etiqueta vacía de A1 sería la misma consecuencia: `actionLabel` da null mientras
  `arriving` (WorldScene.ts:1443), y MobileControls.ts:183 escribe '' hasta el siguiente fotograma tras el bloqueo.
- **H-1.** El arreglo de WorldScene.ts:5253 se conserva, y la regresión lo cubre: el fadeOut real se ve
  (maxAlpha 1, fadeOutDone).

### Hallazgo H-3: limitación del entorno e2e (SwiftShader)

Es una incidencia de rendimiento del entorno de pruebas, independiente de UXN-02 y fuera de su alcance. El
`create()` de district tarda unos 5 s con SwiftShader (inferido en H-2), frente a 867 ms con GPU real (optimizer).
No se toca `create()` ni la carga del barrio.

- Ejecutar con GPU real: `npm run test:e2e -- --only=doors --gpu`. El flag cambia
  `--use-angle=swiftshader --enable-unsafe-swiftshader` por
  `--use-angle=d3d11 --ignore-gpu-blocklist --enable-gpu-rasterization` y sigue con `--headless=new`. Sin
  `--gpu` no cambia nada.
- Cada caso imprime `renderer: …` (UNMASKED_RENDERER_WEBGL), y `metrics.json` lo guarda en `renderer`. Si se
  pide `--gpu` y el renderer resulta ser SwiftShader, el caso imprime «AVISO: --gpu pedido pero el renderer es
  SwiftShader», para que nadie tome ese resultado por GPU real.
- Resultado con GPU: ver la ejecución previa a H-4 más abajo y el informe del orquestador.

### Hallazgo H-4: qué cuenta como «control recuperado» (UXN-02b, corrección 2)

- **Desglose de latencias (GPU real, AMD RX 6600 D3D11).** Entradas: ~650 ms (fadeOut 180 + `create()` ~20 +
  `ARRIVAL_LOCK_MS` 450). Salidas a district: 885–1164 ms, por el `create()` del barrio, que no se toca. Con
  SwiftShader, el `create()` de district bloquea el hilo ~5,4 s (H-3).
- **Decisión del usuario.** Al llegar se bloquea sólo la acción, no el movimiento. **El código ya lo hace así:**
  el movimiento sólo lo para `leaving` (WorldScene.ts:1133), y `free`, que depende de `readyAt`, sólo controla
  interact y la bolsa (WorldScene.ts:1448-1454). No cambia nada en `src/`.
- **Qué fallaba.** La prueba definía el control como `!leaving && time.now >= readyAt`, así que sumaba a cada
  medida los 450 ms de bloqueo de la acción.
- **Cambio (sólo en scripts/qa/e2e.mjs).** Ahora control = poder moverse = `W.player && !W.leaving`, en el
  observador, `waitArrive`, `resume` y la comprobación de control de A10. Para no perder la protección contra el
  doble toque, al fijar el control se guarda `lockedAtControl = time.now < readyAt` y se exige
  («A4 <tag>: la acción no estaba bloqueada al recuperar el movimiento»). El dato queda en `metrics.json` por
  transición. A6 sigue pulsando E después de la ventana de 600 ms (> 450). Umbrales sin cambios.
- **Diálogo de historia.** Si tras la acción se abre un diálogo o un menú sin `leaving` ni cambio de sitio
  (≤ 2 s), se cierra (fixture, cuenta en `interrupciones`), se anota en `extras.reintentos` y la acción se repite
  una vez. No se hace en A7 (cerrado), donde el diálogo es el resultado esperado, ni en A10, donde esperar rompería
  los 90 ms deliberados.

### Hallazgo H-5: el bloqueo contra el doble toque caducaba durante la carga (UXN-02b, corrección 3)

- **Defecto.** `create()` fijaba `readyAt = time.now + ARRIVAL_LOCK_MS` (WorldScene.ts:962) con el reloj de escena
  del fotograma anterior. El `create()` de district dura ~700–870 ms con GPU, así que los 450 ms caducaban durante
  la carga, y una E encolada mientras tanto se procesaba en el primer fotograma con la acción ya libre.
  Evidencia: `--only=doors --gpu` falla con «A4 cafe salir #2: la acción no estaba bloqueada al recuperar el
  movimiento». Lo destapó la comprobación `lockedAtControl` de H-4.
- **Arreglo.** En `create()`, `readyAt = Number.POSITIVE_INFINITY`. Al principio de `update()`, antes de cualquier
  retorno temprano, si vale Infinity pasa a `time.now + ARRIVAL_LOCK_MS`. `ARRIVAL_LOCK_MS`, `TRANSITION_MS` y la
  carga no cambian. Todas las lecturas de `readyAt` (`>=` en :1226/:1229/:1431/:2380 y `<` en `arriving`) quedan
  en «bloqueado» mientras vale Infinity. No hay más asignaciones que la de la línea 353 (inicial, 0). La prueba
  no cambia.
- **Resultado: revertido.** Con H-5, `doors --gpu` pasó a fallar en la salida #12 en vez de la #2, pero
  `doors-mobile --gpu` siguió fallando (#2) y `npm run check` cayó con «el bloqueo no empieza al llegar»
  (`scripts/check-cross-system.ts:111`, que antes de H-5 pasaba con 31/31). El evaluador independiente recomendó
  revertir, y el usuario decidió revisarlo en un ticket aparte sin implementarlo ahora: `UXN-03.md`.

### Ejecución con GPU previa a H-4

`npm run test:e2e -- --only=doors --gpu` (renderer AMD RX 6600 D3D11): **FAIL**. 81 transiciones completas sin
bloqueo, npc 8→8, escenas 2→2. ms hasta el control: p50 679, p95 1076 (> 1000), máx. 1164. En los extras, un
diálogo de historia se quedó con la E de salida: tiempo agotado con
{loc: 'cafe', dialogue: true, clockPaused: true, lastCheck: null, maxTickGap: 704}.

### Ejecuciones finales con GPU (AMD RX 6600, D3D11)

| Ejecución | Resultado | Transiciones | Hasta el control (p50 / p95 / máx.) | Fallo |
|---|---|---|---|---|
| `doors --gpu` tras H-4 | FAIL | 1 | 265 / 265 / 265 ms | A4 cafe salir #2 (`lockedAtControl`) |
| `doors --gpu` con H-5 | FAIL | 11 | 265 / 980 / 980 ms | A4 cafe salir #12 |
| `doors-mobile --gpu` con H-5 | FAIL | 1 | 385 ms | A4 cafe salir #2 |

Salidas a district con H-5: `maxTickGap` de 690–786 ms (el bloqueo del `create()` del barrio). Las 5 salidas
registradas pasaron A4 y la #12 no. No está demostrado si la acción quedó realmente libre o si el muestreador
leyó tarde (ver `UXN-03.md`). Sin H-5 (estado final del código) no hay ejecución `--gpu` posterior a H-4 que
complete los ciclos.

Métricas: `.autodev/e2e/2026-11-28T21-12-48-404Z/` (81 transiciones, antes de H-4),
`2026-11-28T21-33-36-639Z/` (tras H-4), `2026-11-28T21-35-44-604Z/` y `2026-11-28T21-41-50-987Z/` (con H-5).

## 7. Aceptación

| Id | Pasos | Esperado | Observado | Estado | Evidencia |
|---|---|---|---|---|---|
Estado final. La evidencia principal es la ejecución con GPU anterior a H-4 (`2026-11-28T21-12-48-404Z`): 81
transiciones en las que cada cruce pasó por las comprobaciones de `cross`. Con SwiftShader no hay validez (H-3).

| Id | Pasos | Esperado | Observado | Estado | Evidencia |
|---|---|---|---|---|---|
| A1 | doors-mobile: antes de cada toque, leer `.touch__label` | «Entrar» fuera, «Salir» dentro | SwiftShader: vacía en la 2.ª entrada (efecto del bloqueo del hilo, H-2). GPU: el caso cae antes en A4 | NO VERIFICADO | doors-mobile, doors-mobile --gpu |
| A2 | Cada cruce | Llega a `district` / interior del portal | 80 cruces bien en los dos locales (GPU) | PASS | doors --gpu (81 transiciones) |
| A3 | Tras llegar | Tile = spawn, facing = spawn, cuerpo sin tiles no transitables | Cumple en los 80 cruces (GPU) | PASS | doors --gpu |
| A4 | Doble E/toque; E mantenida; acción bloqueada al recuperar el movimiento | 1 cambio de sitio; acción aún bloqueada | `lockedAtControl` falla intermitentemente en salidas a district (#2, #12; táctil #2) | FAIL | doors --gpu, doors-mobile --gpu; UXN-03.md |
| A5 | 600 ms sin entrada tras el control | Sin segundo cambio | Un solo cambio por cruce en los 80 (GPU) | PASS | doors --gpu |
| A6 | E en la salida | Vuelve a la calle | 40 salidas correctas (GPU) | PASS | doors --gpu |
| A7 | Súper a las 23:00, E | Aviso; sitio, posición, reloj y dinero intactos | La ejecución GPU de 81 transiciones cayó en los extras antes de A7 | NO VERIFICADO | — |
| A8 | Tras cada cruce | Sin negro fijo; el fundido de salida llega a negro (maxAlpha ≥ 0,99) | maxAlpha 1 y `fadeOutDone` en cada cruce; control recuperado | PASS | doors --gpu; H-1 |
| A9 | F5 + Continuar dentro y fuera | Mismo sitio y tile (±1) | Extras sin completar en e2e; `check-persistence`/`save-torture` OK | NO VERIFICADO | — |
| A10 | F5 90 ms tras la E | Origen o destino coherentes, sin cobro, sin negro | Sin completar | NO VERIFICADO | — |
| A11 | Cada cruce | Dinero igual; salto de reloj = minutes del portal (+1 tic) | Cumple en los 80 cruces (GPU) | PASS | doors --gpu |
| A12 | Primera y última vuelta | NPC con nombre y escenas estables; 1 World | NPC 8→8 y escenas 2→2 en los cuatro sentidos; los hijos varían con la multitud (super:in 214→244 con multitud 4→9) | PASS | doors --gpu |
| A13 | 80 transiciones | Ninguna > 5000 ms; p95 ≤ 1000 ms | 81 sin bloqueo (máx. 1164 ms), pero p95 1076 ms con la definición antigua de control. Tras H-4, p95 980 ms con sólo 11 transiciones | FAIL | doors --gpu; H-4 |
| A14 | Regresión (sección 5) | Todo PASS | Estado final: build OK, `npm run check` 31/31 OK y 5 e2e de regresión PASS | PASS | sección 9 |

## 8. Guardado y compatibilidad

No cambia el esquema de guardado. En `src/` sólo cambia H-1 (WorldScene.ts:5253), que no toca el guardado.
check-persistence, check-save-torture, check-title-save y check-save-slots: OK. e2e `save`: PASS. A9 y A10 en
navegador: NO VERIFICADO (`doors` no llegó). Todo se probó en un perfil temporal de Chrome, nunca en una partida real.

## 9. Build, check y tests

- `npm run build`: OK.
- `node scripts/check-venues.ts`, `check-navigation.ts`, `check-persistence.ts`, `check-save-torture.ts`,
  `check-title-save.ts`, `check-save-slots.ts`: OK.
- `npm run check`: OK (31 checks OK, 0 FAIL).
- `npm run test:e2e -- --only=metro,save,mobile,boot-move,collision`: 5 PASS. En metro, la tarjeta pasa de 120 a
  107,50 €, Vallesco→Ribera suma +15 min y la tarifa se cobra una vez.
- `--only=doors`: FAIL. `--only=doors-mobile`: FAIL (A1).
- UXN-02b:
  - `--only=doors --gpu`: FAIL (A4). `--only=doors-mobile --gpu`: FAIL (A4).
  - Regresión e2e con H-5: 5 PASS.
  - `npm run check` con H-5: FAIL (`check-cross-system.ts:111`).
- Estado final, tras revertir H-5: `npm run build` OK y `npm run check` OK (31 checks, 0 FAIL).

## 10. Vídeo o alternativa

Vídeo: NO VERIFICADO (el arnés no graba). Alternativa: `trace.json`, `console.json`, `metrics.json` y
`fallo.png` en `.autodev/e2e/<ejecución>/<caso>/`.

## 11. Latencia y rendimiento

Criterio de regresión fijado **antes** de medir: p95 de ms desde la acción hasta el control ≤ 1000 ms; ninguna
transición > 5000 ms; hijos de escena, NPC con nombre y escenas al final = al inicio (±0); ninguna excepción en
consola. El tiempo se mide en la página (observador cada 20 ms), desde justo antes de la acción hasta
`leaving=false` y `readyAt` pasado. Frame delta máx. se registra, no se exige (swiftshader).

Resultados:

| Medida | Escritorio (SwiftShader) | Táctil (SwiftShader) | GPU real (optimizer) |
|---|---|---|---|
| Hasta el control, entrada a cafe | 737–818 ms | 916 ms | ~0,9 s |
| Hasta el control, salida a district | > 5000 ms (tiempo agotado; `tReady` llega justo después) | 5930 ms | ~0,9 s; un fotograma de 867 ms en `create()` |
| fps tras llegar a district | 17 | — | 60 (16,7 ms) |

| Hasta el control, entrada (GPU, e2e) | — | — | ~650 ms antes de H-4; 265 ms tras H-4 (control = movimiento) |
| Hasta el control, salida a district (GPU, e2e) | — | — | 885–1164 ms antes de H-4; ≤ 980 ms tras H-4 |
| `maxTickGap` en la salida a district | 5410 ms | — | 690–786 ms |

H-2 confirmado: con SwiftShader, `maxTickGap` es de 5410 ms. El hilo queda bloqueado durante el `create()` de
district y la espera de 5 s se agota en ese tiempo. El criterio no se cumple con SwiftShader (H-3, limitación
del entorno). Con GPU, 81 transiciones sin bloqueo, pero p95 1076 ms (FAIL de A13).

## 12. Métricas AGENT-V2-07

- Modo: BALANCED explícito en UXN-02 y UXN-02b, sin escaladas.
- Correcciones: UXN-02 3/2 (la 3.ª autorizada por el usuario) y UXN-02b 3/2 (la 3.ª autorizada; es el techo absoluto).
- Agentes: planner ×2 (UXN-02 con 2 reanudaciones; UXN-02b ×1), builder ×1 (lo demás, reanudaciones),
  evaluador (5 veredictos), gameplay-qa ×1 y optimizer ×1. visual-qa no se ejecutó: el Gate básico no pasó.
- En paralelo: gameplay-qa a la vez que los checks sin navegador.
- Autorizaciones manuales: 2 por comandos encadenados (corregido en la tarea de `agent-guard`), las 3 correcciones
  por encima del límite y el `taskkill` del servidor de 5197 (H-006).
- Cuellos de botella: planner y builder agotaron sus turnos en UXN-02; 3 correcciones gastadas en defectos del
  propio instrumento (condición de negro invertida, muestreo cortado, definición de control); el builder no tiene
  shell, así que cada iteración necesita un viaje de ida y vuelta al orquestador; e2e con SwiftShader inválido
  para las puertas (H-3).
- Tiempo total y tokens de la sesión principal: NO DISPONIBLE.

## 13. DeepSeek

NOT EVALUATED.

## 14. git diff --stat

Archivos de UXN-02 (tras revertir H-5):

```
 scripts/qa/e2e.mjs        | 241 ++++++++++++++++++++++++++++-
 src/scenes/WorldScene.ts  |   5 +-
 UXN-02.md, UXN-03.md      | nuevos
```

El árbol también incluye cambios de tareas de orquestación ajenas a este ticket (`.claude/`, `CLAUDE.md`,
`docs/AGENT-HARNESS.md`, `scripts/autodev-run.mjs`). Sin commit.

## 15. Riesgos y pendientes

- Los hijos de escena incluyen la multitud, que varía con la hora: un FAIL de A12 en «hijos» con la multitud
  también distinta hay que juzgarlo antes de tomarlo por fuga.
- p95 ≤ 1000 ms con swiftshader puede quedar justo (180 fundido + restart + 450 de bloqueo).
- Entre ciclos se cierran por fixture los diálogos de historia que aparezcan; se cuentan en `interrupciones`.
- `doors-mobile` hace 5 ciclos por local, no 20.
- H-2 confirmado (`maxTickGap` 5410 ms con SwiftShader). El `create()` de district tarda ~700–870 ms incluso con
  GPU real: ticket aparte de rendimiento, fuera de UXN-02.
- `UXN-03.md`: bloqueo antidoble toque desde el primer fotograma, rediseño de `lockedAtControl` con el reloj
  del juego, y `doors`/`doors-mobile --gpu` hasta PASS.
- Pendiente en navegador: A1, A7, A9 y A10. Vídeo: NO VERIFICADO.
- El e2e por defecto (SwiftShader) no sirve para validar las puertas: usar `--gpu`.
