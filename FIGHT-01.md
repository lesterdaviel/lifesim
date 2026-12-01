# FIGHT-01 — Participación en peleas clandestinas · PASS (con e2e intermitentes documentados)

Sin commit. Rama `vid-12-guia`, HEAD `1a8b688`. El árbol lleva además URB-01, V2-08, CITY-02 y CRIME-01 sin commit, ajenos a este ticket. Varios archivos tienen hunks de esos tickets: ver § diff.

## Sistemas reutilizados

- **`systems/StreetEvents` (sin tocar):** la noche (`planNight`/`StreetEvent.night`), sus asaltos y descansos, la pareja emparejada y el aviso del vigía (`raidAt`).
  - La pelea NPC no cambia: el calendario, las poses (`fightFrame`) y la dispersión son los de siempre.
- **`world/StreetEventView`:**
  - el organizador es el agente `bookmaker` del corro;
  - el rival es el luchador azul de la noche, con sus poses de perfil horneadas (`bakeFighter`, `FIGHT_POSES`).
- **El combate de academia (`Sparring`, `SparPanel`, `startTraining`/`kickFrame`/`stopTraining`):** de ahí sale el patrón entero. El mundo espera durante el combate, el jugador entra y vuelve andando por tiles, el panel es DOM y sus botones son teclas.
  - Del panel se reutilizan el botón mantenido (`holdButton`, exportado de `SparPanel`) y las clases CSS `kick`/`spar`.
- **`Navigation.PathApproach` (CRIME-01):** el acercamiento de «Ver la pelea». Cualquier dirección lo corta.
- **`DialogueSystem.ask/start`:** el menú de 4 opciones, los motivos de rechazo y las reglas.
- **Otros:** `Announcer` (nombres y fase), `GameState.as` (cobro en el libro) y `hashSeed` (azar reproducible).

No hay arena ni un segundo sistema de peleas. Tampoco arrestos, antecedentes ni mecánicas policiales nuevas.

## Archivos

| Archivo | Cambio |
|---|---|
| `src/systems/StreetFight.ts` (nuevo) | La lógica pura, sin Phaser: `FIGHT`, `ENERGY_COST`, `signUp`, `createBout`/`stepBout`/`endBout`, `settle`, `raidAfterMs`, `RULES`, `parseFightEntry`/`fightMemory` |
| `src/ui/FightPanel.ts` (nuevo) | Panel: aguante de los dos, tiempo, distancia, último golpe, Atrás/Defender/Adelante, Golpear y Retirarse |
| `src/scenes/WorldScene.ts` | Menú del organizador, inscripción, `tickFightEntry`, combate (`startStreetFight`/`updateFight`/`finishStreetFight`), retirada al salir de escena, tecla F, «Ver la pelea» con `PathApproach` (`approachTo`) |
| `src/world/StreetEventView.ts` | `isBookmaker`, `watchSpot` (hueco libre junto al corro), `renderDuel` (rival durante el combate del jugador) |
| `src/state/GameState.ts`, `src/systems/SaveSystem.ts`, `src/types/game.ts` | Campo opcional `streetFight` |
| `src/ui/SparPanel.ts` | Extrae `holdButton` a una función exportada; el comportamiento del panel de academia no cambia |
| `src/main.ts`, `src/services.ts`, `index.html` | Monta `#fight-panel`. Mapa y móvil no se abren con el panel abierto |
| `scripts/check-street-fight.ts` (nuevo) + `package.json` | 56 comprobaciones con estados controlados, añadidas a la cadena `check` |
| `scripts/qa/e2e.mjs` | Casos `street-fight` y `street-fight-mobile`; teclas F y Espacio |

## Mecánicas

- **Organizador:** con el corro formándose o en el descanso, E o el botón táctil sobre la persona de la libreta abre: «Ver la pelea», «Apuntarme a la siguiente pelea», «Preguntar por las reglas», «Marcharme».
  - Si la E ofrece primero el patio, «Hablar con alguien» con el organizador lleva al mismo menú.
- **Ver la pelea:** el jugador va andando a un tile libre junto al corro (`watchSpot` + `PathApproach`), sin teletransporte. Sin ruta, se queda donde está.
  - Un aviso muestra los dos luchadores y la fase, y la etiqueta del corro ya existente los sigue mostrando.
  - Cualquier dirección devuelve el control. Ni el jugador queda inmovilizado ni la pelea se para.
- **Inscripción:**
  - **Requisitos:** energía ≥ 40, nada incompatible (otro entrenamiento, bici o reparto), una por noche (`Night.day`, liquidada o no), siguiente asalto sin empezar y sin aviso del vigía. Si falla, se dice el motivo.
  - **Reserva:** el siguiente asalto, sin tocar la pareja de la noche.
  - **Al empezar el asalto:**
    - si el jugador está cerca, entra andando al sitio del rojo y pelea contra el azul de la noche (el rojo se aparta); el mundo y el reloj esperan, como en la academia;
    - si no está, cuenta como retirada.
- **Combate:** con resistencia propia (100/100), aparte de la energía del personaje.
  - Golpe −12, o −3 si lo para.
  - Espera de 0,8 s para el jugador; el rival golpea cada 1,2 s.
  - El rival para el 30 % de los golpes, con semilla y contador de tiradas guardado.
  - Máximo 45 s de tiempo activo; en pausa no corre.
  - **Alcance:** 1,3 tiles en la línea del corro, sin atravesarse (0,7 mínimo). Con un tile no transitable entre los dos, nadie hace daño.
  - **Controles:** F o «Golpear»; Espacio o «Defender», mantenido (al soltar baja); A/D o ◀ ▶ para la distancia; Esc o «Retirarse». Con la guardia arriba no se golpea.
- **Desenlaces:**

  | Desenlace | Dinero | Energía |
  |---|---|---|
  | Victoria | +20 € | −20 |
  | Derrota | — | −25 |
  | Retirada | — | −10 |
  | Al tiempo | gana quien conserve más aguante | — |
  | Empate | sin premio | −10 |
  | Energía del personaje a 0 | derrota | −25 |

  - La energía nunca baja de 0.
  - `endBout` y `settle` actúan una sola vez: un segundo desencadenante no hace nada.
- **Redada:** si el aviso del vigía cae dentro del combate (`raidAfterMs`, minuto a minuto), o alguien deshace el corro a mano:
  - el combate se interrumpe, sin premio ni penalización;
  - el reloj llega hasta el aviso y el corro se dispersa como siempre;
  - la inscripción de esa noche queda gastada.
  - Si suena antes del asalto reservado, la inscripción queda interrumpida.
- **Salir del mapa durante el combate:** retirada, liquidada antes de cambiar de escena (`abandonStreetFight` en el shutdown).
- **Recarga:**
  - durante el combate: sigue el mismo combate (aguante, tiempo y tiradas), que se guarda en cada golpe;
  - después: no se repite nada.

## Pruebas

| # | Caso | Resultado | Evidencia |
|---|---|---|---|
| 1 | Acceso como espectador | PASS | `watchFight` con `PathApproach` (corte manual y sin ruta ya cubiertos en `check-navigation`). El menú de 4 opciones exacto, en e2e. El acercamiento hasta el sitio: NO VERIFICADO en e2e (ver limitaciones) |
| 2 | Inscripción válida | PASS | `check-street-fight` §1; e2e teclado y móvil: `signed`, asalto 1 |
| 3 | Energía insuficiente | PASS | §1: 39 rechaza con motivo, 40 acepta |
| 4 | Golpes normales y defendidos | PASS | §2–3; e2e: 4 golpes → rival 61 (12+12+12+3), jugador 52; con guardia, 3 por golpe (52→49 teclado, 64→61 móvil) |
| 5 | Espera y alcance | PASS | §2; e2e: F a 1,9 tiles no hace daño |
| 6 | Bloqueo reproducible | PASS | §4: misma semilla, mismas paradas; 30 % ±3 en 4000; recargar no da otra tirada |
| 7 | Victoria, derrota y retirada | PASS | §5; navegador: derrota 90→65, sin dinero; e2e: retirada 90→80, dinero igual |
| 8 | Tiempo y empate | PASS | §6 |
| 9 | Redada durante el combate | PASS | §7 (`raidAfterMs`, interrumpido una vez); §5: sin premio ni energía, noche gastada |
| 10 | Abandono del mapa | PASS (código) | `abandonStreetFight` en el shutdown liquida la retirada una vez. NO VERIFICADO en navegador |
| 11 | Recarga durante y después | PASS | §4; e2e: F5 a mitad → 49/70 y 4 tiradas idénticas; F5 tras retirarse → nada cambia |
| 12 | Una inscripción y una liquidación por noche | PASS | §1, §5; e2e: la segunda inscripción, rechazada |
| 13 | Escritorio y móvil | PASS | e2e `street-fight` (E, 2, F, D, Espacio, Esc, F5) y `street-fight-mobile` (botón de acción, toques, Defender mantenido, Retirarse, joystick después) |
| 14 | Sin regresión en la pelea NPC | PASS | §9: noche y 200 fotogramas de `fightFrame` idénticos; `check-street-events` en la cadena |
| — | `npm run build` / `tsc --noEmit` | PASS | sin errores |
| — | Cadena completa | PASS | `node scripts/run-checks.mjs` → `OK 170/170 · 319 s` |
| — | e2e `street-fight` | PASS | `.autodev/e2e/2026-11-30T22-38-57-898Z/` |
| — | e2e `street-fight-mobile` | PASS | `.autodev/e2e/2026-11-30T22-44-00-349Z/` |
| — | Suite e2e entera | 10 PASS · 5 FAIL · 2 NO VERIFICADO (no obligatorios) | `.autodev/e2e/2026-11-30T22-54-16-107Z/` (detalle abajo) |

**Suite e2e entera.**
- **PASS:** `boot-move`, `collision`, `metro`, `npc-tracks`, `save`, `works-detour`, `mobile`, `witness-approach-mobile`, `street-fight-mobile` y `visual`.
- **FAIL:**
  - `doors`, `doors-mobile` y `works-save-load`: «esperando control en district: tiempo agotado». El control llega unos 240 ms después de la espera, a 11–17 fps. `doors` ya fallaba con el mismo mensaje en las 7 ejecuciones registradas antes de este ticket (28 y 29 de noviembre), y `works-save-load` figura como intermitente en `URB-01.md`. Este ticket no toca `create`, las transiciones ni la cámara.
  - `witness-approach` (teclado): el acercamiento no empieza porque se pierde la tecla 1 a pocos fps. El mismo código de acercamiento pasa en `witness-approach-mobile`. NO VERIFICADO en teclado en esta ejecución.
  - `street-fight`: tras F5 el rival golpeaba legítimamente mientras el arnés devolvía el control (58 → 46, 2 × 12). Se corrigió la medición: mismas tiradas, mismo aguante del rival, el del jugador solo en golpes de 12 y tiempo de combate que no retrocede.
- **Relanzamiento de `street-fight`:** falló en la apertura: E con el organizador como objetivo, sin bloqueo, y el menú no se abrió. El caso completo pasó a las 22:38 con el mismo código de juego, así que la apertura queda como intermitencia de entrada, NO VERIFICADO en esa ejecución. No se relanzó más.

**Correcciones de las pruebas (justificadas).** Ninguna aserción del juego se ha relajado.
- **Teclas mantenidas 400 ms:** con SwiftShader (~10–12 fps), una tecla de 180 ms puede soltarse en el mismo fotograma en que se pulsa, y Phaser la pierde porque `Key.onUp` borra `_justDown`. Se reprodujo en el navegador.
- **Noche del calendario:** el fixture usa una noche del calendario en vez de una forzada, porque la forzada vive solo en memoria y no sobrevive a F5.
- **Guardia medida en tiempo de combate:** se mide desde que el juego ve la guardia arriba hasta antes de soltarla. El combate corre en tiempo activo, con pasos de 50 ms como el de academia, y a pocos fps avanza más despacio que el reloj real.

**Corrección del juego encontrada al probar.** La E podía ofrecer el patio en lugar del organizador. Ahora «Hablar con alguien» con la persona de la libreta abre el menú de pelea.

## Guardado

Sin migración ni cambio de `SAVE_VERSION`. Hay un campo opcional nuevo, `streetFight`:
- contenido: `{ day, round, status, settled, bout? }`, con `bout` solo mientras se pelea (números y contador de tiradas, sin referencias a la escena);
- `parseFightEntry` descarta lo dañado;
- «peleando» sin combate legible pasa a retirada y se liquida una vez;
- las partidas anteriores cargan sin la clave.

## Regresiones y limitaciones

- **El mundo espera durante el combate,** como en la academia: el corro se queda quieto. Tras el combate, el asalto de la pareja de la noche sigue en su sitio del calendario.
- **El rojo de la noche desaparece del corro durante el combate,** sin animación de salida.
- **Cámara:** el corro está en el borde superior del mapa.
  - En escritorio el duelo se ve arriba.
  - En móvil vertical, el HUD tapa el corro y solo se ve el panel.
  - El ticket prohíbe tocar la cámara: sin cambio, queda como limitación.
- **Abandono del mapa en el navegador:** no hay forma jugable de salir del mapa durante el combate (el jugador está en el ring, y mapa y móvil están bloqueados). La retirada al salir de escena solo está verificada en código.
- **Acercamiento de «Ver la pelea»:** reutiliza `PathApproach` (cubierto por `check-navigation`), pero el e2e no lo recorre.
- **Sin presentarse:** si el jugador no está cerca al empezar su asalto, cuenta como retirada (−10). Decisión de diseño, no estaba en el ticket.

## Fuera del ticket, en la misma sesión (pedido por el usuario)

Confirmaciones redundantes:
- **`agent-guard`:** `package.json` ya no pregunta siempre; pregunta solo si cambian dependencias o se saca un check de la cadena. Selftest OK, con 4 casos nuevos.
- **`settings.json`:** `package.json`, `index.html` y `*.md` pasan a `allow`. `CLAUDE.md` y `AGENTS.md` siguen en `ask`, que prevalece sobre `allow`.
- **`settings.local.json`:** no existe; no se ha creado.

## git diff --stat

Los archivos marcados con * llevan además hunks de URB-01, V2-08, CITY-02 o CRIME-01.

```
 .claude/settings.json        |   9 +-   *
 index.html                   |   1 +
 package.json                 |   2 +-   *
 scripts/agent-guard.mjs      |  11 +-   *
 scripts/qa/e2e.mjs           | 640 ++-   *
 src/main.ts                  |   6 +-
 src/scenes/WorldScene.ts     | 404 ++-   *
 src/services.ts              |   2 +
 src/state/GameState.ts       |  30 ++   *
 src/systems/SaveSystem.ts    |  16 ++   *
 src/types/game.ts            |   4 +    *
 src/ui/SparPanel.ts          |  53 ++--
 src/world/StreetEventView.ts |  46 +++-
nuevos: src/systems/StreetFight.ts (237), src/ui/FightPanel.ts (83), scripts/check-street-fight.ts (207)
```
