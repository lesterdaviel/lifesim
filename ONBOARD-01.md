# ONBOARD-01 · Arranque orgánico (primeros 10 minutos)

Rama `vid-12-guia` sobre `ba88d61`. Ejecución directa, con puerta de aprobación tras la fase 1.

## Fase 1 · auditoría y decisiones aprobadas

La auditoría completa se entregó en el chat. Resumen:

- **Partida nueva (antes):** calle de Vallesco, en el portal de casa (`START_LOCATION`/`start`). Día 1 a las 08:30, con 120 €, sin tarjeta ni contrato.
- **Alquiler:** ya existía con los valores del ticket: 45 € cada 7 días, que vencen al acabar el día 7 (`data/household.ts`, `systems/Household.ts`). El pago es manual, en la app Cuentas, y se puede adelantar.
- **Guía VID-12:** cuatro hitos calculados a partir de la partida (`systems/Agenda.guideProgress`) y un modo por ranura (`agenda.guide`: `guided`/`free`/`skipped`).
- **Empleo:** no hay empleo en la cafetería. El único cobro posible el mismo día es el turno suelto de Decathlon (54 €, 6 h, en metro desde Vallesco). Los contratos (Decathlon, Atalaya) empiezan al día siguiente (`Jobs.hire`: `from = hoy + 1`).

Decisiones del usuario:

| Id | Decisión |
|---|---|
| Semáforo | Revertir el cambio de `Signals.ts` y registrar el problema del autobús aparte (H-012 / TRAFFIC-CLEAR-01) |
| D1 | Saldo inicial: se mantiene en 120 € |
| D2 | Las partidas nuevas empiezan dentro del piso |
| D3 | Primera oportunidad laboral: el turno suelto de Decathlon |
| D4 | La pista del trabajo llega como mensaje de un NPC con nombre que justifica el contacto: **Kevin** (`data/roommate.ts`: «alguien de confianza») |

## Qué hace

- **Despertar:** la partida nueva aparece en el dormitorio del piso (`home`, spawn `wake` 17,5 junto a la cama). Las partidas cargadas no se mueven. Un sitio guardado que ya no existe manda al mismo punto.
- **Casero:** el primer alquiler llega una sola vez como mensaje del casero (`Casero · Vallesco`): «El alquiler son €45, vence el día 7 (Dom 18 Abr)…», con importe y fecha del periodo real. Indica cómo pagar (Cuentas) y dónde ver los objetivos (Hoy). Reutiliza el anuncio de periodos de `main.ts:syncHousehold`; no crea ningún alquiler nuevo.
- **Guía:** sigue habiendo una sola elección, por ranura. En una partida nueva, el diálogo «Tus primeros días» presenta los tres objetivos y ofrece «Empezar con guía» o «Saltar introducción». Ya no aparece el recorrido de textos (no hay tutorial modal).
- **App Hoy, tramo inicial:** exactamente tres objetivos: Encontrar trabajo, Pagar el alquiler y Conocer a alguien del barrio. Son independientes, el cumplido se tacha y no hay recompensas.
  - Trabajo: contrato firmado o sueldo cobrado (de un turno o de un turno suelto). Pedir el puesto o rechazarlo **no** cuenta.
  - Alquiler: un periodo pagado con `Household.pay`. Tener saldo o intentar pagar sin llegar **no** cuenta.
  - Conocer: el mismo hecho que el hito «vecino» de VID-12 (que alguien se presente o te dé su número). Cruzarse con alguien **no** cuenta.
  - Lo hecho se fija en `agenda.marks['onboard:<id>']` y no se desmarca aunque llegue otro alquiler o se pierda el contrato.
  - Con los tres hechos, `marks.onboard = 'done'`: Hoy y el HUD siguen con los hitos de VID-12 que falten, acreditados por hechos reales. Nada se reinicia ni se repite.
- **Pista de Kevin**, una vez por partida: «¿Buscas curro? En Decathlon Polígono Norte buscan gente…».
  - Llega al salir de casa por primera vez (un sitio sin `home`, según los datos) o tras 45 s reales sin moverse con el juego libre.
  - Sólo si hay guía y el trabajo está pendiente. Nunca con un diálogo, menú, móvil o mapa abierto.
- **Primer cobro**, una vez: «Ya has cobrado. Puedes ahorrar para el alquiler o darte un pequeño capricho.» Sugiere el café de la Pausa (1,80 €) sólo si, pagándolo, aún llega para lo pendiente de casa; si no, «Mejor guárdalo». No compra nada.
- **Mapa:** con la guía, una partida nueva ve desde el principio:
  - casa, metro, autobús, servicios públicos y puertas;
  - la Cafetería Pausa, el Súper Rosales y Decathlon.

  El resto aparece al pasar a 3 tiles o menos de su entrada; lo descubierto se guarda y no se pierde. Sin guía, o en una partida antigua, el mapa se ve entero. Sólo se ocultan iconos: calles, edificios, colisiones y viajes no cambian.
- **Saltar:** «Saltar introducción» al empezar, o «Dejar la guía» en Hoy. Quita las pistas y enseña todo el mapa. No regala dinero, no marca objetivos ni cancela nada. «Retomar la guía» recalcula desde el estado real.

## Fuentes canónicas reutilizadas

| Necesidad | Fuente |
|---|---|
| Alquiler, vencimiento y pago | `data/household.ts` BILLS, `Household.sync`/`pay`/`total`/`owed` |
| Empleo | `data/jobs.ts` (Decathlon y su turno suelto), `Jobs.hire`, ledger «Sueldo · …» y turno suelto |
| Conocer a alguien | `Agenda.guideProgress` hito «vecino» (`metSomeone`) |
| Pistas de trabajo y de gente | las de VID-12 (`data/tour.ts` GUIDE: horario del local, quién está a la vista) |
| Guía por ranura | `agenda.guide` y `agenda.marks` (ya se guardan y se validan en `parseAgenda`) |
| Avisos | `PhoneScreen.notice` (toast que abre Hoy) |
| Mapa | `WorldMap.worldMapFor` (marcadores con id de lugar) |
| Precio del café | `data/catalogs.ts` `cafe-counter` |

No hay campos nuevos en el guardado ni cambio de `SAVE_VERSION`: todo va en `agenda.marks`, que ya existía. Una partida de antes no tiene `marks.onboard`: no ve el tramo inicial ni el mapa oculto, y su saldo, alquiler, posición y progreso no cambian.

## Archivos

- `src/data/tour.ts`: textos y constantes de ONBOARD (objetivos, mensajes, 45 s, lugares iniciales, radio).
- `src/systems/Agenda.ts`: `onboardProgress`, `onboardMarks`, `onboardStage`, `earnedWage`, `landlordMessage`, `firstPayTip`, y `household` en `GuideInput`.
- `src/systems/WorldMap.ts`: `visibleMarkers` y `newlyFound`.
- `src/ui/MapScreen.ts`: pinta sólo lo visible (iconos y «Estás junto a…»).
- `src/ui/Phone.ts` y `src/style.css`: Hoy enseña el tramo inicial, con lo hecho tachado.
- `src/main.ts`: mensaje del casero, coordinador del tramo en `reviewAgenda` (marcas, primer cobro, pista al salir) y el contador de 45 s.
- `src/scenes/WorldScene.ts`: registro del descubrimiento al cambiar de casilla, y diálogo de la guía con «Saltar introducción» y sin recorrido de textos en partidas nuevas.
- `src/data/locations.ts`: spawn `wake` y `NEW_GAME_LOCATION`/`NEW_GAME_SPAWN`.
- `src/systems/SaveSystem.ts`: la partida nueva empieza en el piso con `marks.onboard = 'active'`; un sitio que ya no existe manda a casa.
- `src/title.ts`: «Empezar como … en tu piso».
- `scripts/check-onboard.ts` (nuevo): 9 bloques de pruebas.
- `scripts/check-regression.ts`: el fixture de guardado usa el spawn de la calle, porque la partida nueva ya no empieza ahí, y se comprueba el spawn `wake`. Las aserciones no cambian.

## Pruebas (resultados)

| Prueba | Esperado | Observado | Estado |
|---|---|---|---|
| `npm run build` | sin errores | exit 0 | PASS |
| `node scripts/check-onboard.ts` | arranque en el piso; recargar no reinicia nada; partida antigua sin tramo; 3 objetivos; pedir o rechazar ≠ trabajo; contrato o sueldo = trabajo; pago insuficiente ≠ alquiler; pago real = alquiler; conocer por presentación o número; orden alternativo; marcas monótonas e idempotentes; mapa inicial, descubrimiento y sin guía; mensajes del casero y del primer cobro | «check-onboard: OK» | PASS |
| `node scripts/run-checks.mjs` (equivale a `npm run check`) | toda la cadena | «run-checks: OK 176/176 · 377 s» | PASS |
| `check-regression`, `check-save-torture`, `check-guia`, `check-agenda`, `check-household`, `check-map`, `check-phone`, `check-persistence`, `check-title-save`, `check-save-slots` | sin regresión | exit 0 | PASS |
| `check-health`, `check-vehicle-hit` | sin regresión | exit 0 | PASS |
| e2e `boot-move`, `save`, `mobile` | se mueve, recarga y móvil | 3 PASS; arranque en `home` | PASS |
| e2e `needs`, `work-tasks` | piso y turno de Decathlon | 2 PASS (`work-tasks` vuelve a pasar tras revertir `Signals.ts`) | PASS |
| Navegador, partida nueva (contexto aislado) | piso, 120 €, mensaje del casero una vez, diálogo con «Saltar introducción», sin recorrido de textos | `home`, 120 €, el casero una vez; al continuar no se repite ni se reinicia nada | PASS |
| Navegador, Hoy | 3 objetivos con pistas reales | Encontrar trabajo (horario de Decathlon), Pagar el alquiler (45 €, día 7), Conocer a alguien (quién está a la vista) | PASS |
| Navegador, salir de casa | pista de Kevin una vez; mapa reducido | la pista de Kevin sale; el mapa enseña 11 de 41 marcadores; la puerta de casa queda descubierta | PASS |
| Navegador, cumplir los objetivos (fixtures: sueldo en el ledger, `Household.pay`, contacto dado) | se tachan y fijan; primer cobro una vez; tramo cerrado → hitos de VID-12 | el aviso del primer cobro sugiere el café; las marcas quedan en `done`; Hoy pasa a los 4 hitos y el HUD sigue con «metro» | PASS |
| Móvil 390×844 | HUD sin cambios | e2e `mobile` PASS | PASS |
| Recorrido manual completo con controles normales, cronometrado | primer cobro en ≤ 10 min activos y el mismo día | no ejecutado (estimación más abajo) | NO VERIFICADO |
| e2e `street-fight` | — | falla también en la base (H-013), ajeno | preexistente |

Cambios en pruebas y su justificación:
- `check-regression`: su fixture de guardado tomaba la posición de la partida nueva y la usaba en la calle; ahora usa el spawn de la calle. Las aserciones no cambian.
- `e2e.mjs`: `dismissGuide` acepta la etiqueta nueva «Saltar introducción» (la misma tecla 2) y se añade `--mute-audio` a los Chrome de las pruebas, a petición del usuario.
- `check-vehicle-hit` A9: el peatón espera a que el paso esté libre mientras siga abierto H-012.

## Pendientes y límites

- **No verificado:** el recorrido manual completo con controles normales y sin trucos, cronometrado (casa → metro → Decathlon → turno → cobro → pagar → socializar). Estimación con datos reales:
  - El reloj va a 2 min de juego por segundo real. Metro Vallesco → Polígono Norte: 2 paradas = 30 min de juego (~15 s reales más la espera).
  - El turno suelto (6 h) es un salto de reloj y cobra 54 € al acabar.
  - Con salida a las ~08:35, el primer cobro llega el mismo día hacia las 15:30-16:30, en unos 3–6 minutos reales según lo que se ande.
- Si el mensaje del casero coincide con el aviso de suministros, el móvil los junta bajo el título «Avisos». Es el comportamiento que ya tenía con varios avisos a la vez; el texto del casero se mantiene.
- La pista de los 45 s cuenta el tiempo sin moverse (posición igual), no la ausencia de pulsaciones.
- La pista de Kevin y la del primer cobro son avisos efímeros del móvil, como los demás. El objetivo y su pista siguen en Hoy.
- La pista de trabajo de VID-12 dice «pregunta junto a las cajas»; el turno suelto está en el cartel de la entrada, y lo menciona el mensaje de Kevin.
