# URB-01 · Obras temporales en la calle

**URB-01: FAIL (cerrado). URB-01b: BLOCKED. URB-01b-2: FAIL (pendiente URB-01c).** El gate URB-01-2 da FAIL, el evaluator da FAIL y se agotaron las 2 correcciones permitidas. El
usuario decidió conservar el código; lo pendiente pasa al ticket URB-01b.

## 1. Auditoría y tramo

| Capacidad | Archivo / función | Evidencia | Carencia | Decisión |
|---|---|---|---|---|
| Suceso sin estado, derivado del reloj | `src/systems/Protest.ts` planDay / phaseAt / lifecycle | minutos absolutos y semilla por día (MetroDaily hashSeed/seededRng) | — | Se copia la forma, no la lógica |
| Vocabulario de sucesos | `src/systems/WorldEvents.ts` Lifecycle, WorldEventType, eventId | unión de tipos | no existía `'works'` | Se añade `'works'` |
| Colisión del jugador | `src/systems/LocationSystem.ts` solidMask | máscara estática | no admite sólidos temporales | Se usan cuerpos aparte (fila siguiente) |
| Cuerpos temporales | `src/world/PopUpView.ts` | Zone estática, `body.enable`, collider del jugador | — | Mismo patrón en `WorksView` |
| Rutas con obstáculos | `src/systems/Navigation.ts` tilePath(…, avoid) | `avoid: Set<'tx,ty'>` | — | Se reutiliza para validar el desvío y para los rodeos |
| Rutas por grafo | `Navigation.ts` route / graphRoute | sin `avoid` | la arista tintoreros-n–av-23 cruza la huella | Se resuelve en StreetLife: rodeo por tilePath al toparse con la valla o cuando cambia la huella |
| Atascos de NPC | `src/systems/Recovery.ts` aheadBlocked; `StreetLife` avoid / detour | escalera de recuperación | — | La huella entra en avoid y standable |
| Valla | `src/world/StreetArt.ts` drawBarrier (textura `prop-barrier`, :307); `src/world/tiles.ts:372` barrier 2×1 | prop existente | — | Sin arte nuevo |
| Guardado | `src/config/constants.ts:63` SAVE_VERSION 12; `SaveSystem.ts` campos opcionales (VID-10) y safePosition | lista blanca de claves al cargar | un campo nuevo se perdía al cargar | Campo opcional `works` con parse propio, sin bump |

**Tramo.** Calle Tintoreros, localización `district`. La calzada peatonal está pintada con `['c', 22, 19, 3, 10]` en
`src/data/vallesco.ts:88`, es decir, x22–24 e y19–28. La huella final es x23–24, y25–26. El planner proponía y25–27,
pero se redujo porque `src/systems/Dressing.ts:alleyMouths` pone bolardos en (22,28) y (24,28). El desvío va por la
columna x22 y, en la fila 28, por el hueco de x23 entre los dos bolardos.

## 2. Contrato y fases

`src/data/works.ts`, obra `tintoreros-zanja`:

- Días: de lunes a viernes, con probabilidad 0,35.
- Franja: de 8 a 14 h.
- Duración: montaje 30 min, obra entre 120 y 180 min, retirada 30 min.
- Espera máxima (maxWait): 20 min.

Las fases son `none → setup → active → teardown → done`.

**Regla «valla visible = sólida».** `footprint(t) = tilesOf(barriers(t))`: los dos salen del mismo estado. El montaje y
la retirada van por filas (una valla por fila) y son pasos discretos, no una animación. Una fila sólo se coloca si no hay
nadie dentro.

## 3. Activación, conflicto, fallback y persistencia

- **Activación.** Cada fila se coloca a su hora si `validateWorks` da ok: la huella es suelo libre, no hay nadie en la
  fila, no pisa otro cierre, el desvío por acera cuesta como mucho 4 pasos de más y los puntos de `keep` siguen
  alcanzables. Se intenta como mucho una vez por minuto de juego.
- **Conflicto.** La obra siempre cede: si comparte tiles con otro cierre, o si los demás cierres le quitan el desvío, no
  coloca vallas.
- **Fallback.** Si la validación falla, no se pone ninguna valla y queda registrado el motivo (`reason`). Pasado maxWait,
  la obra se cancela ese día y se retiran todas las vallas.
- **Persistencia.** Sólo se guarda `cancelled` del día en curso, en `GameStateData.works` (campo opcional, sin bump de
  versión). `placed` no se guarda: se recalcula y se recoloca sólo en las filas libres. Una partida antigua sin el campo
  tiene la fase que marque el reloj y nada se aplica hacia atrás.

## 4. Recursos reutilizados

Se reutilizan el prop `barrier`, el patrón de cuerpos de PopUpView, tilePath con avoid, la escalera de Recovery y el
patrón de campos opcionales de SaveSystem. Además:

- Crowd no se ha tocado, porque sólo existe en interiores.
- No hay aviso de texto.
- No hay trabajadores.

## 5. Archivos

Según `git diff --stat`, hay 9 archivos seguidos modificados (+320/−6). Uno de ellos, `.claude/skills/autodev/SKILL.md`,
es un cambio ajeno anterior, pedido por el usuario. Motivo de cada uno:

- `src/systems/WorldEvents.ts`: añade el tipo `'works'`.
- `src/systems/StreetLife.ts`: `setWorks`; la huella entra en avoid y standable; rodeo al toparse con la valla; contador `worksReroutes`.
- `src/scenes/WorldScene.ts`: instancia las obras de la localización, `worksTick` (una vez por minuto de juego), `worksStatus()`, restaura y guarda la cancelación, y destruye todo en shutdown.
- `src/state/GameState.ts`: `_works`, `worksCancelled` / `cancelWorks` (con poda al día en curso) y el snapshot.
- `src/systems/SaveSystem.ts`: `parseWorks` y la clave opcional.
- `src/types/game.ts`: `GameStateData.works?`.
- `package.json`: añade `check-works` a `scripts.check`.
- `scripts/qa/e2e.mjs`: los casos `works-detour` y `works-save-load`.

Archivos nuevos:

- `src/data/works.ts`
- `src/systems/Works.ts`
- `src/world/WorksView.ts`
- `scripts/check-works.ts`

## 6. Pasos reproducibles

```bash
node scripts/check-works.ts
node scripts/check-navigation.ts
node scripts/check-prop-bodies.ts
node scripts/check-recovery.ts
node scripts/check-persistence.ts
node scripts/check-save-torture.ts
node scripts/check-save-slots.ts
npm run build
npm run test:e2e -- --only=works-detour
npm run test:e2e -- --only=works-save-load
```

## 7. Aceptación

Todo se ha ejecutado en escritorio headless (Chrome con SwiftShader). En móvil emulado y en dispositivo físico, NO
VERIFICADO.

| Criterio | Esperado | Observado | Estado | Evidencia |
|---|---|---|---|---|
| A1 | Sin obra no hay huella | fase none, huella vacía | PASS | check-works |
| A2 | Si hay alguien dentro, espera; luego cancela | ninguna valla sobre el ocupante; cancelación al pasar maxWait | PASS | check-works |
| A3 | Vallas visibles y sólidas en los mismos tiles | bodies = vallas y view.tiles = tiles | PASS parcial (sin revisión visual) | e2e works-detour, check-works |
| A4 | Rodear la obra por los dos lados con teclas | norte→sur correcto: pies en (23,29), 49 muestras sin pisar la huella. Sur→norte, tramo 3: bloqueado con el cuerpo en 349.9,400.0 contra la esquina de la Frutería. Hay una desalineación de ~5 px, el desvío mide 16 px para un cuerpo de 10 px y no hay deslizamiento en las esquinas | FAIL → resuelto en URB-01b (PASS) | e2e works-detour, exit 1 |
| A5/A6 | 10 o más pares con ruta, sin pisar la huella ni la calzada | correcto | PASS | check-works |
| A7 | Datos sin puntos ni puertas dentro de la huella | correcto | PASS (estático) | check-works |
| A8 | Determinismo | correcto | PASS | check-works |
| A9 | Recarga a mitad de obra | correcto | PASS | check-works, e2e works-save-load |
| A10 | Salto de tiempo | correcto | PASS | check-works |
| A11 | Guardar y cargar la cancelación; partida antigua sin campo | correcto | PASS | check-works, check-persistence, check-save-torture, check-save-slots |
| A12 | Conflicto con otro cierre: la obra cede | correcto | PASS | check-works |
| A13 | Sin duplicados tras recargar o volver | bodies = vallas | PASS | e2e works-save-load |
| A14 | Validación fallida: sin huella | correcto | PASS | check-works |
| A15 | Sin acumulación al repetir el ciclo | memoria de 4 entradas como mucho, estable | PASS en sistema; NO VERIFICADO en e2e | check-works |
| A16 | — | — | NO VERIFICADO | — |
| A17 | — | — | NO VERIFICADO | — |
| Puerta de Casa Tomás | Salir y entrar con E real | tiempo agotado esperando el interior; se usó el respaldo por teleport | NO VERIFICADO | e2e works-save-load |

## 8. Resultados de comandos

| Comando | Exit |
|---|---|
| node scripts/check-works.ts | 0 |
| node scripts/check-event-lifecycle.ts | 0 |
| node scripts/check-navigation.ts | 0 |
| node scripts/check-prop-bodies.ts | 0 |
| node scripts/check-recovery.ts | 0 |
| node scripts/check-persistence.ts | 0 |
| node scripts/check-save-torture.ts | 0 |
| node scripts/check-save-slots.ts | 0 |
| npm run build | 0 |
| npm run test:e2e -- --only=works-save-load | 0 (122.5 s) |
| npm run test:e2e -- --only=works-detour | 1 (69.9 s) |
| gate check | 1 |
| npm run check (completo) | no ejecutado |

## 9. Grabación

NO VERIFICADO. Como evidencia alternativa hay capturas en `.autodev/e2e/2026-11-29T21-02-01-382Z` y
`.autodev/e2e/2026-11-29T21-14-13-627Z` (`works-detour/fallo.png`).

## 10. Rendimiento

NO VERIFICADO: el optimizer no se ejecutó. Lo que se sabe por el diseño:

- `worksTick` corre una vez por minuto de juego.
- `setWorks` no hace nada si la huella no cambia.
- En el e2e se rehízo 1 ruta.

## 11. Revisión DeepSeek

NOT EVALUATED.

## 12. Riesgos y pendientes (URB-01b)

- Alinear el tramo sur→norte del e2e.
- Decidir la holgura del desvío: reducir la huella a una sola columna o aceptar el paso de 16 px. No se toca el
  movimiento del jugador sin autorización.
- Pasar gameplay-qa (con la puerta de Casa Tomás), visual-qa y optimizer.
- Conectar `lifesim.works` en `main.ts` (archivo fuera del alcance de URB-01).
- La cancelación se pierde si se recarga antes del siguiente guardado periódico.

## URB-01b — verificación (2026-11-29)

### Cambios

Sólo `scripts/qa/e2e.mjs` (+193/−0 en total frente a HEAD):

- `works-detour`: alineación con el carril. El tramo hacia x22 para con `b.x + b.w ≤ 368`; si `x < 352`, se corrige con
  pulsos de D, y se comprueba `352 ≤ x` y `x + w ≤ 368`.
- `worksPlace` admite `minHour`: busca, en 60 días como mucho, un día en que la obra siga activa después de las 12:00.
- `works-save-load` cruza la puerta real de Casa Tomás sin respaldo por teleport.

Decisión sobre la holgura: se acepta el carril de 16 px. En x21, las filas 25–28 son hierba libre y la Frutería empieza
en la fila 24. Una valla de 1×1 exigiría arte nuevo.

### Criterios

| Criterio | Estado | Evidencia |
|---|---|---|
| B1 | PROBADO | `works-detour` exit 0 en 68,9 s: ambos sentidos, 98 muestras sin pisar la huella. Negativos: lateral x 363→363 y frontal y 400→400 en 800 ms. Cuerpos 2/2/2; rutas rehechas +0/+0 con 30 peatones |
| B2 | BLOQUEADO | SwiftShader: timeout de control por H-2 (el `create()` de district tarda 6,2–6,7 s); `doors` falla igual (UXN-02.md:285-287). GPU (`--gpu`, AMD RX 6600): falla en `cross(false)` por A4 `lockedAtControl`, igual que `doors --gpu` (UXN-02.md:206); 276 ms hasta recuperar el control frente a 265 de referencia. Guardar/F5: PROBADO |
| B3 | PARCIAL | Antes de entrar se comprueba que la obra está `active` y que son ≥12:00; al volver no se evaluó |
| B4 | PARCIAL | gameplay-qa: 2 cuerpos en d2 y d11, sin acumulación; tras el final, 0 cuerpos y tiles `[]`; la cancelación persiste en uso real. Un `setClock` dentro de la ventana con la huella ocupada cancela con reason `'occupied'` (política segura). La E en (29.5,18.16) abre la máquina expendedora pegada a la puerta. NO VERIFICADO: puerta manual, peatones y retirada fila a fila |
| B5 | PARCIAL | visual-qa: V1 vallas nítidas PASS; V4 HUD/cámara PASS; V2 FAIL menor (la zona de trabajo no se representa, sólo hay dos vallas sobre adoquín). NO VERIFICADO: V3 capas/sombras, V5 reapertura y V6 móvil |
| B6 | PROBADO con salvedad | optimizer, GPU a 1280×720: 59,94 FPS con y sin obra (100 %, con tope de vsync); hijos de escena ±2 y heap estables. Rutas rehechas: +1 en los 10 s tras la activación y 0 después, es decir, un rodeo por ruta y acotado (`StreetLife.setWorks` sale si la huella no cambia; `rerouteWorks` guarda `worksTried`); cumple el criterio. Perfil del `create`: NO VERIFICADO |
| B7 | PROBADO | `npm run build` exit 0. La cadena de `scripts.check`, comando a comando: 169/169 OK, 2824 líneas. `npm run check` se cuelga en esta máquina tras el primer comando |
| B8 | — | Este documento |
| B9 | — | El gate no da PASS |

### Criterios de URB-01 actualizados

- A4: PROBADO (e2e).
- A15: PROBADO en el sistema y en e2e, salvo la puerta.
- A16: NO VERIFICADO; observación de una pasada normal, con 169 checks OK.
- A17: PROBADO en parte.

### Pendientes

- Ticket del antidoble de A4. Después, repetir `npm run test:e2e -- --only=works-save-load --gpu` sin cambiar el caso.
- Perfilar H-2 con y sin obra.
- Representar la zona de trabajo (V2) con utilería existente; exige tocar `src/`.
- V3, V5 y V6 en el navegador.
- Peatones y retirada fila a fila (A16).
- Solape de la puerta de Casa Tomás con la expendedora.
- Conectar `lifesim.works` en `main.ts`.
- La cancelación se pierde si se recarga antes del siguiente guardado.

### Métricas de la ejecución

Modo BALANCED explícito; correcciones 0/2. Agentes: planner (sonnet), builder (opus), evaluator (sonnet), gameplay-qa
(2 intentos), visual-qa y optimizer (sonnet). En paralelo: visual-qa (sin navegador) ∥ optimizer. Servidor de QA en
:5197, arrancado y detenido. Revisión DeepSeek: NOT EVALUATED.

## URB-01b-2 — antidoble y H-008 (2026-11-30)

**Resultado: FAIL.** Correcciones 2/2; gate FAIL. Se reanudó en una sesión nueva con la configuración V2-08
(ejecución URB-01b-2-v208, 21,0 min, 0 intervenciones).

### Cambios

- Producto: `WorldScene` re-arma el bloqueo de llegada en el primer `update()` (`arrivalPending`/`arrivedAt`).
  `scripts/check-cross-system.ts` lleva una aserción nueva y da exit 0; `npm run build` da exit 0.
- Prueba (`scripts/qa/e2e.mjs`), sin aserciones relajadas:
  - `lockedAtControl` se mide con el reloj del juego y `tReady` exige `arrivedAt`.
  - Hay reintento de la etiqueta A1 y de `waitArrive` si hay un diálogo abierto.
  - `worksPlace` prueba hasta 4 días.
  - `dismissGuide` elige la opción 2 de la guía «Tus primeros días» con tecla real.
  - El diagnóstico de A12 desglosa los hijos por tipo.

### Resultados

- `npm run test:e2e -- --only=doors --gpu`: exit 1. 1 de 81 transiciones recruza cafe→district→cafe (hops 2, sin
  diálogo, maxTickGap 730 ms, p95 930 ms).
- `npm run test:e2e -- --only=doors-mobile --gpu`: exit 1, con la misma firma en el cruce #22 (tReady 71665 > readyAt
  71360). La segunda acción se procesa cuando el bloqueo de 450 ms ya ha vencido. No se sabe si el fallo es del juego
  o de la latencia CDP del arnés.
- A12: los hijos que cambian son tráfico, peatones, terraza, bocadillos, ramas al viento y semáforos, en ambos
  sentidos. Es contenido dinámico, no una fuga. Con igualdad estricta, la aserción será intermitente; cambiarla exige
  revisión independiente.
- `npm run test:e2e -- --only=works-save-load --gpu`: exit 1. s0 y s1 dan PASS. En s2, al volver por la puerta a las
  12:50, no hay vallas; queda por comprobar en `Works.ts`/`data/works.ts` si la obra ya había terminado.
- NO VERIFICADO: capas junto a la valla, reapertura y móvil. Con el gate en rojo no se lanzaron los especialistas.

### Siguiente: URB-01c

- Medir el instante de la segunda pulsación frente a `readyAt`.
- Comprobar la hora de fin de la obra frente al tramo s2.
- Perfilar el `create()` de `district` con y sin obra.
