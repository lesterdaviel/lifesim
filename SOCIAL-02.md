# SOCIAL-02 · Una tarde con Sara · PASS (con límites anotados)

Ejecución directa, sin agentes. Rama `vid-12-guia`, HEAD `74deaad`. El árbol también tiene ALLEY-01, LIFE-02, WORK-02 y
`CLAUDE.md` sin commit, ajenos a este ticket.

## Sistemas reutilizados

- **`systems/Story.ts` + `data/saraStory.ts`:** microevento con propuesta (`offer`), planes con rutina fija, plantón
  (`StoryDef.missed`), mensajes del día siguiente (`messages`), frases de apertura (`openers`), decisiones y flags.
- **`Social.ts`:** amistad y confianza con `applyDelta`, y el recuerdo compartido (`planMemory` →
  `noteSocialMemory`).
- **`Phone.ts`:** la propuesta llega y se contesta en el hilo de Sara.
- **`Agenda.ts`:** la quedada sale como «Quedada con Sara» en Próximo/Hoy, sin código nuevo para la entrada.
- **`Characters.ts`:** su rutina de calendario y una rutina de historia nueva.
- **Ciudad:** la cafetería Pausa (`cafe`, asiento `CAFE_TABLE_05`).
- **LIFE-02:** `GameState.addMood` para el bienestar, con clave idempotente.
- **Resto:** el reloj (`clock.advanceMinutes`), el libro de cuentas (`state.as`), `DialogueSystem.ask` y la
  interacción de siempre (E o botón táctil).
- **`Consequences.ts`:** no hizo falta; las consecuencias de la historia ya pasan por `Story.applyEffect`.

No hay NPC, sitio, relación, agenda ni mensajería nuevos. El arco del lookbook no se ha tocado: sus microeventos van
antes en la lista y la tarde no se propone mientras haya otro plan pendiente.

## Archivos modificados

| Archivo | Cambio |
|---|---|
| `src/systems/Story.ts` | Extensiones genéricas: `Cond.maxDay` y `after`, `Beat.offerIn` y `ttl`, `Choice.inDays` y `busy`, `StoryOffer.until`, `PlanDef.talk` (`TalkDef`), `StoryNow.sheFree`, `talkNow`, `keepTalk`. `watchPlan` no da por cumplida una quedada con charla solo por estar cerca. |
| `src/data/saraStory.ts` | Flag `sara_tarde`, plan `tarde` (Pausa, 19:00–19:30, charla), microevento `tarde-invita`, mensaje `tarde` y tres frases de apertura que recuerdan la respuesta. |
| `src/data/characters.ts` | Rutina de historia `plan-tarde`: Sara en el Pausa de 18:50 a 20:15. |
| `src/systems/Characters.ts` | `committedAt`: si a esa hora tiene un plan con otros o está fuera del barrio según su rutina real. |
| `src/systems/Agenda.ts` | `shiftClash`: si el turno pisa la franja. Solo avisa. |
| `src/systems/Phone.ts` | Acción `later-invite`: la respuesta del medio de una propuesta de tres. |
| `src/scenes/WorldScene.ts` | `sheFree` en `storyNow`; tres opciones en el móvil; aviso de turno antes de confirmar, en persona y en el móvil; `startDateTalk` con E; `watchStoryPlan` no corre con la charla abierta. |
| `scripts/check-sara-tarde.ts` | Nuevo: 9 bloques (A–I). |
| `package.json` | `check-sara-tarde` en la cadena `check`. |
| `scripts/qa/e2e.mjs` | Casos `sara-tarde` y `sara-tarde-mobile`. |

## Historia y decisiones

**Activación** (`tarde-invita`)
- Se dispara una vez por partida (`once`) cuando se cumple todo esto:
  - es uno de los días 1–7 (`maxDay: 7`) y son las 16:00 o más tarde (`after`);
  - el jugador ya conoce a Sara (`sara_met`);
  - no hay plan pendiente (`plan: 'none'`) ni propuesta abierta;
  - Sara no está dolida (`sara_conflict`);
  - mañana a las 19:00 está libre según su rutina (`offerIn: 1` + `sheFree`).
- Llega por el móvil (`storyPhone`, entre 9:00 y 23:00) con el texto exacto.
- Si el reloj salta por encima de las 16:00, el check de cada minuto la manda en cuanto puede ese mismo día; si ya
  no es ese día, al siguiente dentro de la semana. Pasado el día 7, nada.
- Sin vuestros números, la saca en persona al acabar una charla. Es el mismo microevento y la misma propuesta.

**Respuestas**
- Se contesta ese mismo día de Sara (`ttl: 0`, hasta las 06:00); después la propuesta se olvida sin efectos.
- **«Claro, nos vemos mañana»:** plan `tarde` mañana a las 19:00 en el Pausa. Es un solo `story.plan`, así que hay
  una sola entrada en la agenda. No cambia la relación.
- **«¿Podemos dejarlo para pasado mañana?»:** se consulta `sheFree` para el día+2 a las 19:00, con la rutina real
  de calendario de Sara (`committedAt`).
  - Si está libre, la cita queda ese día.
  - Si tiene compromiso (la cena de los viernes con Ada, los recados en el centro), responde «Ese día no puedo.».
    La propuesta sigue abierta con las otras respuestas y no hay efectos.
  - Su rutina no se modifica para encajar la cita.
- **«Prefiero quedarme en casa»:** responde «Vale, ya quedaremos otro día.». Se cierra la propuesta, sin cita y sin
  tocar amistad, confianza ni su ánimo. La decisión se guarda (`tarde: no`). No pone `sara_conflict`, así que no
  bloquea nada.
- **Conflicto de turno:** si la cita pisa el turno (`shiftClash`), primero se avisa y se puede elegir.
  - En persona sale el diálogo «Agenda» con «Confirmar igualmente» / «Volver atrás», y volver atrás repite la
    pregunta.
  - En el móvil sale un aviso y los botones pasan a ser «Confirmar igualmente» / «Volver atrás».
  - El turno no se toca.

**La quedada**
- Sara está en el Pausa con la rutina `plan-tarde` solo el día de la cita.
- La charla se abre con E o el botón táctil delante de ella, de 19:00 a 19:30 (`talkNow`). No se puede desde otro
  mapa ni desde el móvil.
- Sara pregunta «¿Qué tal te está yendo todo últimamente?» y las tres respuestas son las exactas del ticket.
- Al contestar, y solo entonces (`keepTalk`):
  - se aplica únicamente lo de esa respuesta, no el «plan cumplido» genérico;
  - se guarda la decisión `tarde-charla` y el recuerdo compartido;
  - el bienestar pasa por `addMood` con la clave `social:story:sara:<día>`;
  - se cobran 5 € si llegan (sin saldo negativo; sin dinero se habla igual);
  - el reloj avanza 60 minutos.
- Todo ocurre una vez: el plan deja de estar pendiente.

| Respuesta | Amistad | Confianza | Bienestar |
|---|---|---|---|
| Estoy bastante agotado con el trabajo | +3 | — | +5 |
| Me están saliendo bien las cosas | +4 | +2 | — |
| La verdad es que necesito un consejo | — | +4 | +5 |

Ninguna toca la energía.

**Bienestar y LIFE-02:** las quedadas de la historia no tenían bonus de bienestar automático (solo las quedadas en
casa, con `social:<id>`). Por eso el único bienestar es el de la respuesta, con su propia clave.

**Plantón**
- Si a las 19:30 no ha hablado con ella, `watchPlan` aplica `missPlan` con el `StoryDef.missed` de siempre: flag
  `sara_conflict`, confianza −10, amistad −4 y su ánimo. Si el día no se juega, lo aplica `dayStart`. No hay una
  segunda penalización.
- Sara sigue su rutina del día y se va a casa a las 20:15.
- La explicación del día siguiente es el microevento existente `reconciliar`, en persona.

**Mensaje posterior**
- Si fue: «Me gustó lo de ayer. Tenemos que repetir.», una vez (`ago: 1` + `beats['msg:tarde']`).
- Si rechazó: nada.
- Si faltó: no existe un mensaje de plantón por el móvil en el código actual. Lo que existe es el plantón y la
  reconciliación en persona, y eso es lo que se reutiliza; no se ha inventado un mensaje.
- Lo que contó lo recuerda en persona durante 5 días, con una frase de apertura por respuesta.

## Pruebas

| # | Criterio | Estado | Evidencia |
|---|---|---|---|
| 1 | Activación en los 7 primeros días | PASS | check A: 15:59 no; 16:00 sí; salto a 22:00 sí; día 7 sí; día 8 no |
| 2 | Sin conocerla, no | PASS | check A |
| 3 | Invitación única | PASS | check A: no reenvía, una por partida, ni tras recargar |
| 4 | Aceptar y crear la cita | PASS | check C: un plan, la rutina, reply «Mañana a las 19:00 en el Pausa»; segunda respuesta sin efecto. e2e: el HUD muestra una sola «Quedada con Sara · hoy 19:00 · el Pausa» |
| 5 | Conflicto laboral y confirmar | PASS (lógica) / NO VERIFICADO (navegador) | check I: `shiftClash` avisa y no toca el turno. Con los empleos actuales (Decathlon 10–16 o 9–16, Atalaya hasta 14) ningún turno pisa las 19:00, así que en juego no puede salir; el diálogo de confirmación no se ha visto en el navegador |
| 6 | Aplazar con Sara libre | PASS | check D |
| 7 | Aplazar con Sara ocupada | PASS | check D: «Ese día no puedo.», propuesta abierta y aceptar después funciona; `committedAt` sobre 28 días reales |
| 8 | Rechazar sin penalización | PASS | check E |
| 9 | Llegar a Pausa en la ventana | PASS | check F (18:59 no, 19:00–19:29 sí, 19:30 no; estar cerca no basta). e2e escritorio y móvil: E abre la pregunta |
| 10 | Iniciar desde otro mapa | PASS | e2e: E en casa a las 19:05 no abre charla y el plan sigue pendiente |
| 11 | Tres respuestas y consecuencias | PASS | check G (las tres). e2e: opción 2 (+4/+2) y opción 3 (+4 confianza, bienestar 60→65) |
| 12 | Consumición con y sin dinero | PASS | e2e: 20→15 €; con 3 € se queda en 3 € |
| 13 | Cierre tras 60 minutos | PASS | e2e: 61 y 62 min (el minuto de juego que corre mientras se elige) |
| 14 | Plantón y reconciliación | PASS | check H: penalización igual a `missed`, también vía `dayStart`; al día siguiente, `reconciliar` |
| 15 | Mensaje posterior único | PASS | check G: una vez, ni recargando ni al otro día. Rechazo y plantón sin él (E, H) |
| 16 | Recarga antes y después | PASS | check A/G (`parseStory`); e2e: F5 tras la quedada, igual y sin repetir |
| 17 | Bienestar, trabajo, agenda y lookbook | PASS | checks I, story, needs, agenda, phone, jobs |
| 18 | Escritorio y móvil | PASS | e2e `sara-tarde` (68,8 s) y `sara-tarde-mobile` 390×844 táctil (68,9 s) |

Comandos:
- `npx tsc --noEmit` y `npm run build`: exit 0.
- `node scripts/check-sara-tarde.ts`: 9 bloques OK.
- `check-story`, `check-phone`, `check-phone-text`, `check-agenda` (3 pass, 0 fail), `check-characters`,
  `check-character` y `check-needs`: OK.
- `npm run test:e2e -- --only=sara-tarde`: PASS. «quedada: amistad 30→34, confianza 30→32, dinero 20→15, 61 min».
- `npm run test:e2e -- --only=sara-tarde-mobile`: PASS. «amistad 30→30, confianza 30→34, dinero 3→3, 62 min,
  bienestar 60→65».
- `node scripts/run-checks.mjs`: exit 0, «run-checks: OK 174/174 · 297 s» (incluye `check-sara-tarde`).

Corrección de prueba: la primera versión del check partía de una relación en 0, y la penalización del plantón se
recortaba en 0, así que no se veía. Ahora el perfil de prueba parte de 30. No cambia ninguna expectativa.

## Compatibilidad de guardado

Todo lo nuevo son campos opcionales del guardado de historias, sin cambio de versión:
- `StoryOffer.until` se valida en `parseOffer`; si no es un número, se descarta.
- La decisión `tarde`/`tarde-charla`, la flag `sara_tarde` y los eventos van por los campos de siempre.

Una partida anterior carga igual (check I), y una propuesta guardada sin `until` sigue como antes. El plan y su día
se guardan, nunca referencias a sprites.

## Riesgos y pendientes

- **NO VERIFICADO en el navegador:**
  - la invitación llegando por el móvil a las 16:00 y contestada con sus tres botones (`later-invite`), incluido el
    «Ese día no puedo.» en el hilo; la lógica y `phoneOptions` están cubiertos por el check;
  - el aviso de turno (ver #5);
  - el plantón en vivo a las 19:30.
- **Respuesta tardía:** la invitación caduca al acabar su día (06:00). Es una decisión de diseño para que «mañana»
  no deje de serlo.
- **Charla abierta:** mientras la pregunta está abierta, la hora no corre en su contra (`dateTalk`). Si se empezó a
  tiempo, cuenta.
- **Narración:** la frase del jugador («Estoy intentando organizar mejor mi vida») y la narración salen en el
  cuadro de diálogo de Sara, como las demás escenas de su historia. El diálogo no tiene un segundo hablante.
- **Plantón por el móvil:** no hay mensaje de plantón por el móvil (ver arriba).

## git diff --stat (archivos de SOCIAL-02; algunos llevan también cambios de tickets anteriores)

```
 package.json              |   2 +-
 scripts/qa/e2e.mjs        | 683 +++  (ALLEY-01, LIFE-02, WORK-02 y SOCIAL-02)
 src/data/characters.ts    |  13 +
 src/data/saraStory.ts     |  53 ++++
 src/scenes/WorldScene.ts  | 329 +++  (ALLEY-01, LIFE-02, WORK-02 y SOCIAL-02)
 src/systems/Agenda.ts     |  15 +
 src/systems/Characters.ts |  13 +
 src/systems/Phone.ts      |  15 +-
 src/systems/Story.ts      | 112 +++-
 + nuevos: scripts/check-sara-tarde.ts, SOCIAL-02.md
```
