# CRIME-01 — Intervenir en un robo · PASS

Sin commit. Rama `vid-12-guia`, HEAD `1a8b688`. El árbol lleva además URB-01, V2-08 y CITY-02, sin commit y ajenos a este ticket.

## Sistemas reutilizados

- **`systems/Pickpocket.ts` (StreetPickpocket):** el robo real. Fases APPROACH/ATTEMPT/FLEE/LEAVE y `leave(thief, run)` para la huida.
- **`systems/Police.ts`:** la denuncia (`IncidentRecord`), su `id` como **identidad estable** del robo, y la memoria que se guarda con la partida (`policeMemory`/`parsePolice`).
- **`systems/StreetLife.ts`:** patrulla real (`dispatch`), persecución (`chase`), atención (`ATTEND` → `attended`), la víctima que espera (`respond.hold`), coche patrulla y textos sobre NPC (`say`/ShoutView).
- **`systems/Reputation.ts`:** `apply`, que no cuenta dos veces el mismo `reasonId`, a través de `GameState.addReputation`. La clave es `witness:<denuncia>`.
- **`systems/Navigation.ts` (`tilePath`):** el camino del acercamiento automático, el mismo que usan los NPC.
- **`systems/Interaction.ts` + `DialogueSystem.ask`:** la E, el botón táctil de acción y las opciones numeradas.
- **`entities/Player.move`:** el acercamiento empuja al jugador como el joystick, con la misma física, colisiones y animación.

No hay sistema policial nuevo, ni arrestos, ni dinero devuelto.

## Archivos modificados

| Archivo | Motivo |
|---|---|
| `src/systems/Police.ts` | `IncidentRecord.witness?` (opcional) y su lectura; `WitnessChoice`; `reachLimit` (tiempo para llegar según el camino, mínimo `reachMs`) |
| `src/systems/Pickpocket.ts` | Estado del incidente (`amount`, `endedAt`, `record`, `decided`, `foiled`, `settled`, `recent`). API `witnessable`/`decide`/`decidedVictim`/`foil`/`delivered`/`dropWarning`/`setRecord`, y `WITNESS`. `report` devuelve y reutiliza la denuncia |
| `src/systems/StreetLife.ts` | `witnessOffer`, `intervene`, `tickWitness`, `onWitness` y `callPatrolCar`. `report` reutiliza la denuncia. `respond.limit` con `reachLimit` |
| `src/systems/Navigation.ts` | `PathApproach` (el seguidor sobre `tilePath`), `APPROACH` y `ApproachEnd` |
| `src/systems/Interaction.ts` | Tipo `witness` con prioridad -1, para ganar a una puerta contigua durante el robo |
| `src/data/reputation.ts` | Disparadores `witness-warn` (+2) y `witness-police` (+3) |
| `src/scenes/WorldScene.ts` | Oferta «Un robo · Intervenir» anclada en el jugador; diálogo `witnessRobbery`; reputación en `onWitness`; acercamiento automático en el bucle de movimiento (`approach`, `endApproach`, `approachState`) |
| `scripts/check-pickpocket.ts` | §9: los 10 casos del ticket, `reachLimit` y una patrulla lejana que llega |
| `scripts/check-navigation.ts` | `PathApproach`: llegada por tiles que se andan y los cuatro motivos de corte |
| `scripts/qa/e2e.mjs` | Casos `witness-approach` (teclado) y `witness-approach-mobile` (táctil); tecla `1` |

## Comportamiento

- **Cuándo se ofrece:** solo robos reales a un NPC, con el jugador a 4 tiles o menos de la víctima, durante el intento y hasta 10 s de tiempo activo tras el tirón.
  - Aparece «E · Intervenir» (o el botón táctil); no se abre nada sin que el jugador actúe.
  - Al elegir se vuelve a validar. Si ya no vale, aparece «Ya no hay nada que hacer…» sin consecuencias.
- **Avisar a la víctima:**
  - Si no está al lado, el jugador **va solo hasta ella** por un camino que se puede andar. El camino se rehace cada 0,5 s porque la víctima anda.
  - **El acercamiento se corta** si:
    - el jugador pulsa una dirección o mueve el joystick (le devuelve el control en ese mismo fotograma);
    - la víctima ya no está disponible;
    - no hay camino;
    - pasan 8 s activos.
  - Si se corta sin llegar, el aviso se abandona: sin reputación y sin volver a ofrecerse.
  - **Al llegar** (1,5 tiles o menos):
    - la víctima se para unos 2 s, mira alrededor y dice «Gracias por avisarme.»;
    - antes del tirón, el carterista huye sin robar; después, lo robado se queda robado;
    - reputación +2, una vez.
- **Llamar a la policía:**
  - Se registra la denuncia (o se reutiliza) y sale una patrulla real; si el carterista sigue cerca, hay persecución.
  - La patrulla tiene tiempo según su camino: 1,5 veces su recorrido más 5 s, con un mínimo de 40 s. Así llega también en calles grandes.
  - +3 solo cuando atiende a la víctima. Sin patrulla libre, el aviso queda apuntado y no se simula nada.
- **No involucrarme:** cierra el diálogo, el robo sigue su curso y nada cambia.
- **Una decisión por robo:** recargar o repetir no duplica nada.

## Pruebas (estado final)

| # | Caso | Resultado | Evidencia |
|---|---|---|---|
| 1 | Avisar antes del tirón | PASS | `check-pickpocket` §9: 2 robos evitados, +2 una vez, sin robo |
| 2 | Avisar después | PASS | §9 + e2e `witness-approach`: llega solo desde 3 tiles (34 px) a 1,00 tile, +2 una vez; el dinero robado se mantiene (navegador: 24,24 €) |
| 3 | Policía con patrulla | PASS | §9: sin saltos (<1 tile cada 100 ms), +3 solo con `attended`, una denuncia; patrulla con >40 s de camino que llega y atiende. Navegador: patrulla cercana atiende en 9 s, +3 |
| 4 | Policía sin patrullas | PASS | §9: `sent:false`, denuncia sin atender, sin reputación |
| 5 | Ignorar | PASS | §9 + navegador móvil: se cierra, sin reputación y sin volver a ofrecerse |
| 6 | Fuera de rango o de tiempo | PASS | §9; navegador: caducado con el menú abierto → «Ya no hay nada que hacer» |
| 7 | Repetir sobre el mismo robo | PASS | §9 |
| 8 | Cambiar de mapa y recargar | PASS | §9 (`parsePolice` conserva `witness`); navegador: F5 + Continuar sin duplicar |
| 9 | Sin duplicar reputación | PASS | §9 |
| 10 | Resolución autónoma | PASS | §9 |
| A1 | Acercamiento: llegada | PASS | e2e teclado y móvil: `arrived`, a ≤ 1,5 tiles, sin teclas ni dedo |
| A2 | Corte por dirección manual | PASS | e2e teclado (W) y móvil (joystick): `manual`, mira hacia donde se pulsa, en reposo a 0 px/s tras soltar, sin reputación |
| A3 | Corte sin víctima, sin camino o por tiempo | PASS | `check-navigation`: `gone`, `no-route`, `timeout` a los 8 s; nunca pisa un tile que no se anda |
| A4 | Sin bloqueos tras el acercamiento | PASS | e2e: tras llegar, el control manual mueve al jugador (alguna dirección libre > 6 px) |
| — | `npm run build` | PASS | sin errores |
| — | Cadena completa (`node scripts/run-checks.mjs`) | PASS | 169/169, 294 s (estado final de código) |
| — | e2e `boot-move`, `save`, `mobile`, `witness-approach-mobile` | PASS | 4 PASS · `.autodev/e2e/2026-11-30T19-24-08-190Z/` |
| — | e2e `witness-approach` | PASS | `.autodev/e2e/2026-11-30T20-06-16-062Z/`, tras corregir el fixture (abajo) |

**Corrección del fixture.** En la ejecución de las 19:24, `witness-approach` falló porque la víctima salió del rango antes de elegir. El juego respondió bien, pero el diálogo de respuesta quedó abierto y el fixture esperaba indefinidamente a que no hubiera ninguno. Ahora el fixture lo cierra antes de buscar otro robo. No se ha relajado ninguna aserción del juego.

## Guardado

Sin migración ni cambio de `SAVE_VERSION`. Se añade un campo opcional, `witness`, en las denuncias ya guardadas. El acercamiento no se guarda (es un estado de unos segundos) y no se guarda ninguna referencia a NPC. Las partidas anteriores cargan igual.

## Limitaciones y riesgos

- **Joystick con el diálogo abierto:** en móvil el joystick no cuenta mientras el diálogo está abierto (comportamiento existente). Solo corta el acercamiento después de elegir.
- **Prioridad de la E:** durante los segundos del robo, «Intervenir» gana a una puerta o a un NPC contiguos (prioridad -1). Sin eso no se podía atender un robo junto a una puerta.
- **Pruebas e2e y tiempos:** los e2e dependen de tiempos (un robo dura segundos y se llega en menos de 1 s). Los fixtures reintentan con otro robo cuando la carrera la pierde la prueba, nunca el juego.
- **Calles llenas:** la gente puede bloquear el paso o empujar unos píxeles al jugador. Por eso el corte se comprueba por la orientación y la velocidad, no por la distancia recorrida.

## git diff --stat (archivos tocados; StreetLife, Pickpocket, WorldScene, check-pickpocket y e2e.mjs llevan además hunks de CITY-02/URB-01)

```
 scripts/check-navigation.ts |  40 +++-
 scripts/check-pickpocket.ts | 360 ++++++++-
 scripts/qa/e2e.mjs          | 480 ++++++++++--
 src/data/reputation.ts      |   5 +-
 src/scenes/WorldScene.ts    | 185 ++++++-
 src/systems/Interaction.ts  |   5 +-
 src/systems/Navigation.ts   |  45 ++
 src/systems/Pickpocket.ts   | 150 ++++--
 src/systems/Police.ts       |  18 +-
 src/systems/StreetLife.ts   | 228 ++++--
 10 files changed, 1453 insertions(+), 63 deletions(-)
```
