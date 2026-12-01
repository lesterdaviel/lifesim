# ALLEY-01 — El encargo del callejón · PASS

Sin commit. Rama `vid-12-guia`, HEAD `74deaad`. En el árbol también está la regla de autonomía de `CLAUDE.md`, sin commit
y ajena a este ticket, y un `.codex/config.toml` sin seguimiento que no es de este ticket.

## Sistemas reutilizados

- `AlleyDeals`: los ratos, el vendedor, `interrupt` (corte y dispersión de siempre), `devForce` en las pruebas.
- `StreetLife.dispatch` / `callPatrolCar` y `Police.recordIncident`: un aviso real con patrulla.
- `Reputation` (`addReputation`, deduplicada por clave): `alley-report:<rato>`.
- El ledger de `GameState` (`as`, `movementId`) para el cobro.
- `SaveSystem`: un campo opcional sin migración, como `delivery` o `streetFight`.
- `Interaction` (un objetivo más, como el `witness` de CRIME-01), `DialogueSystem.ask` y la Bolsa (`Menus.openBag`).

## Decisiones tomadas de forma autónoma

- **El paquete lo custodia el estado del encargo y se ve en la Bolsa.** No es un `ItemDef` suelto. Es el patrón de
  `Delivery` y `Neighborhood`: un único origen de verdad, así que no puede duplicarse ni quedar huérfano al recargar.
  En la Bolsa sale como «Paquete cerrado» (activo, sólo lectura) o «Paquete cerrado · vencido» (al elegirlo, se tira).
- **No se reutiliza `Delivery`.** Sus reglas no encajan con el ticket: un mostrador de un local con horario, un plazo
  desde la recogida y −1 de reputación al vencer, cuando el ticket pide «sin penalizaciones». `systems/AlleyErrand.ts`
  es puro, pequeño y sólo guarda lo que el ticket exige.
- **Ids persistentes.** El rato es `episodeKey = sitio@minuto de inicio`, que sale de la semilla del día y es el mismo
  al recargar. El encargo es `alley:<rato>`. El bloqueo va por sitio (el «vendedor original» es el sitio, no una
  persona del rato). No se guarda ninguna referencia a NPC.
- **Punto de entrega.** Los ratos son aleatorios (≈55 % de las noches) y no garantizan un receptor antes del plazo, así
  que el ticket permitía un punto discreto. Es el sitio del vendedor del callejón de destino, con «Entregar paquete».
  Está siempre disponible hasta las 23:59 del plazo, haya rato o no. Es suelo pisable y se llega andando desde las dos
  bocas (`check-alley-errand` E). No se ha dibujado nada nuevo (no se toca el pixel art).
- **Patrulla aceptada = `dispatch` devuelve true**, es decir, una patrulla real va hacia quien llama. Sólo entonces se
  da +3. Sin nadie libre: «queda apuntado» y no hay reputación.
- **Bloqueo de 3 días contado desde el vencimiento** (`deadline + 1`), no desde que el juego lo nota: recargar más
  tarde no lo cambia.
- **Mientras el vendedor ofrece, quedarse cerca no corta el rato.** El mundo sigue con el diálogo abierto, y la regla
  de «quedarse mirando» (5 min de juego a ≤2,6 tiles) lo cortaba a mitad de conversación. `AlleyDeal.observe` recibe un
  `engaged` opcional (por defecto `false`: las reglas para los NPC no cambian; `check-alley-errand` N y
  `check-alley-deals` OK).

## Funcionalidad

- **Activación:** rato en marcha, sin cortar y sin compra en curso (`phase === 'waiting'`), vendedor quieto a ≤3 tiles,
  y rato no aceptado, rechazado ni denunciado. Se abre con E o con el botón de acción táctil («Hablar»). Texto y 4
  opciones exactos.
- **¿Qué tengo que hacer?** Muestra el texto del encargo con «Aceptar encargo» / «Rechazar». Aceptar crea un encargo
  (uno a la vez): destino el otro callejón, 60 €, plazo a las 23:59 del día siguiente. Se guarda en el momento.
- **Entrega:** «Entregar paquete» en el destino. `GameState.deliverAlley` hace activo → entregado y abona 60 € en la
  misma llamada. Una segunda E o una recarga no encuentran encargo activo.
- **Vencimiento:** `settleAlley` en cada fotograma, en cualquier sitio (también al cargar). Pasa a vencido, sin cobro
  ni otra penalización. El paquete queda «vencido» y se tira desde la Bolsa. El sitio que encargó queda 3 días sin
  ofrecer.
- **No me interesa / Rechazar:** «Como quieras.» Sólo apunta el rato para que esa noche no se vuelva a ofrecer.
- **Voy a llamar a la policía:** el rato queda denunciado una vez. Se corta con `interrupt('player')`, que dispersa a
  todos. Se apunta un aviso `kind: 'alley'` en `Police`, que no se ofrece como denuncia de robo en recepción. Va una
  patrulla de verdad y +3 de reputación una vez, sólo si fue. Sin dinero.
- **Seguir mi camino:** cierra el diálogo y nada cambia. El rato sigue y el jugador anda al momento.

## Archivos

- Nuevos: `src/systems/AlleyErrand.ts`, `scripts/check-alley-errand.ts`, `ALLEY-01.md`.
- Modificados:
  - `src/state/GameState.ts`: `alley`, `setAlley`, `settleAlley`, `deliverAlley` y el snapshot.
  - `src/types/game.ts`, `src/systems/SaveSystem.ts`: el campo `alley`.
  - `src/data/reputation.ts`: `alley-report`.
  - `src/systems/Police.ts`: `kind: 'alley'`, su parse, su texto y `reportable` sólo para robos.
  - `src/systems/StreetLife.ts`: `reportAlley`.
  - `src/systems/AlleyDeals.ts`, `src/world/AlleyDealView.ts`: `engaged`.
  - `src/systems/Interaction.ts`: el tipo `alley`.
  - `src/scenes/WorldScene.ts`: objetivo, diálogos y vencimiento.
  - `src/scenes/Menus.ts`: la Bolsa.
  - `package.json`: `check-alley-errand` en `npm run check`.
  - `scripts/qa/e2e.mjs`: casos `alley-errand` y `alley-errand-mobile` y teclas 3 y 4.

## Pruebas (ejecutadas)

| # | Criterio | Resultado | Evidencia |
|---|---|---|---|
| 1 | Activación con rato válido | PASS | check-alley-errand A; e2e: E abre las 4 opciones exactas |
| 2 | Sin rato, sin interacción | PASS | check B (lejos, acabado, 10:00); e2e: a las 10:00 `target` null |
| 3 | Un único paquete al aceptar | PASS | check C (repetir, recargar, otro rato); e2e: 1 encargo, sin oferta repetida |
| 4 | Destino contrario | PASS | check C; e2e `→ pasaje-reloj` |
| 5 | Receptor accesible en plazo | PASS | check E (pisable, `alleyPath` desde las bocas, sólo destino y plazo); e2e: entrega en (57,48) |
| 6 | Entrega y pago único de 60 € | PASS | check F; e2e: 120 → 180, segunda E sin cobro, F5 igual |
| 7 | Rechazo sin consecuencias | PASS | check G; e2e: «Como quieras.», dinero y reputación iguales, sin nueva oferta |
| 8 | Denuncia y reputación única | PASS | check H (patrulla real con `respond`, sin patrulla `sent` false, +3 una vez); e2e: aviso `alley`, rato cortado, patrulla en camino, 0 → 3 |
| 9 | Ignorar sin alterar el rato | PASS | e2e: rato sin cortar, sin encargo, el jugador anda 15 px |
| 10 | Vencimiento | PASS | check J (23:59 sí, 00:00 no; vencido persistente); e2e: sin cobro |
| 11 | Descarte del vencido | PASS | check K; e2e: clic real en «Paquete cerrado · vencido» de la Bolsa |
| 12 | Bloqueo de tres días | PASS | check L; e2e: `servicio-mayor: 7200` (plazo + 1 + 3 días), sin oferta en un rato forzado, tras F5 igual |
| 13 | Recarga antes y después | PASS | check M (guardado, basura, plazo tocado, partida anterior); e2e: F5 tras aceptar, entregar y vencer |
| 14 | Sin duplicados ni regresiones NPC | PASS | check N; `check-alley-deals`, `check-police`, `check-reputation`, `check-interaction`, `check-save-torture` OK |
| 15 | Escritorio y móvil | PASS | e2e `alley-errand` (185 s) y `alley-errand-mobile` 390×844 táctil (61 s) |

- `npm run build`: exit 0.
- `node scripts/run-checks.mjs` (la cadena `npm run check`): `run-checks: OK 171/171 · 295 s`.
- `node scripts/check-alley-errand.ts`: 12 bloques OK.
- `npm run test:e2e -- --only=alley-errand`: PASS (`.autodev/e2e/2026-11-30T23-48-13-437Z/`).
- `npm run test:e2e -- --only=alley-errand-mobile`: PASS (`.autodev/e2e/2026-11-30T23-51-23-075Z/`).

Correcciones durante el trabajo:

- Del juego: un `acceptedAt` fraccionario hacía que `parseAlley` descartara el encargo al recargar. Ahora `accept`
  redondea el minuto (detectado por check C).
- De la prueba, no del juego:
  - la ventana de 24 h de `recentIncidents` en el check;
  - en e2e, el callejón de 2 tiles tapado por el vigía (se prueba cualquier dirección libre);
  - la entrega colocada a 2 tiles, cuando el alcance es 1,5;
  - el fixture repetía la hora y con ella el mismo rato, ya denunciado.
- No se relajó ninguna aserción.

## Compatibilidad de guardado

`alley` es opcional y no cambia `SAVE_VERSION`. Una partida anterior carga sin la clave, con el estado vacío. Lo mal
formado se descarta. El plazo se rehace desde `acceptedAt`, así que un guardado tocado no lo estira. Un encargo activo
marcado como tirado conserva el paquete. Un vencido nunca vuelve a activo. Sin nada que recordar, el snapshot no lleva
la clave. `check-save-torture` OK.

## Limitaciones y riesgos

- **Pulsaciones perdidas en e2e de escritorio.** Con swiftshader se perdieron 7 pulsaciones de teclado en
  `alley-errand`. El caso reintenta hasta 3 veces, sólo si el diálogo no cambió y la oferta seguía delante; si no,
  falla. En táctil no se perdió ninguna. Es la misma intermitencia de CDP a pocos fps de FIGHT-01 y witness-approach;
  no es atribuible a este ticket, pero NO VERIFICADO con GPU real.
- **El corte del rato tras denunciar es de sesión** (el estado de `AlleyDeals` no se guarda, por diseño). Tras recargar
  el rato puede volver a verse, pero ya no ofrece nada (`reported`) y no suma otra vez.
- **Sin aviso al vencer.** El encargo vence en silencio; se ve en la Bolsa. El ticket no pedía aviso.
- **El punto de entrega no tiene dibujo propio**, sólo el aviso «Entregar paquete» al llegar.
- **Suite e2e entera no ejecutada** (no pedida). Las regresiones que se arrastran (`doors`, `works-save-load`) son
  anteriores y ajenas.

## git diff --stat

```
 CLAUDE.md                  |  11 +++   (regla de autonomía: no es de este ticket)
 package.json               |   2 +-
 scripts/qa/e2e.mjs         | 237 ++++++++++++++++++++++++++++++++++++++++++++-
 src/data/reputation.ts     |   4 +-
 src/scenes/Menus.ts        |  21 ++++
 src/scenes/WorldScene.ts   | 106 +++++++++++++++++++-
 src/state/GameState.ts     |  37 +++++++
 src/systems/AlleyDeals.ts  |   7 +-
 src/systems/Interaction.ts |   5 +-
 src/systems/Police.ts      |  13 +--
 src/systems/SaveSystem.ts  |   3 +
 src/systems/StreetLife.ts  |  12 +++
 src/types/game.ts          |   2 +
 src/world/AlleyDealView.ts |   5 +-
 14 files changed, 450 insertions(+), 15 deletions(-)
 + nuevos: src/systems/AlleyErrand.ts, scripts/check-alley-errand.ts, ALLEY-01.md
```
