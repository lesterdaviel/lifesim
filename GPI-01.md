# GPI-01 · Partida normal en Vallesco: fricciones de la primera sesión

Rama `vid-12-guia` sobre `b15d1da`. Repo `C:\Users\glest\Documents\lifesim`.

## Requisitos previos

- **STAB-14:** no existe con ese nombre. Se buscó en `git log --all`, en las ramas, en los `.md` y en `docs/`. La serie de estabilización (METRO-, TRAFFIC-, WORK-, ECON-, SOCIAL- y UI-STAB-01) la cierra INTEG-01 (H-017, `docs/AGENT-HARNESS.md`): sin P0 ni P1. Su punto NO VERIFICADO, «una partida jugada a mano», es el alcance de este ticket.
- **Rama:** `vid-12-guia`, que sigue a `origin/vid-12-guia`, con el árbol limpio al empezar.
  - `main` va 56 commits por detrás.
  - `claude-lab/base` y sus ramas `fx-*` son fixtures del arnés y no se tocan.
- **Se reutiliza:**
  - el piloto de LV-01 (`scripts/qa/pilot.mjs`: teclas reales y perfil aislado);
  - la guía de VID-12 y el arranque de ONBOARD-01;
  - los checks existentes.

## Recorrido reproducible (baseline)

**Condiciones**
- `npx vite --port 5199`, luego `node scripts/qa/pilot.mjs start desktop` (Chrome headless en SwiftShader, 1440×900, viewport 1424×805).
- Solo teclado y clics. Sin teleport, `setClock`, saldo ni marcas.
- Se leyó el estado con una sonda CDP de solo lectura. Las coordenadas de puertas se sacaron de `data/` y `lifesim.route()`: con ellas se dirigió la marcha, pero no se movió al jugador.
- Ayudas, declaradas:
  - `lifesim.quality('low')` a las 20:58, el equivalente a Ajustes, por los 9 fps de SwiftShader;
  - un `scrollTop` del creador, el equivalente a la rueda del ratón.

| # | Paso (partida nueva, ranura 1, «Empezar con guía») | Juego | Real |
|---|---|---|---|
| 1 | Despertar en el piso. El diálogo «Tus primeros días» aparece a los ~7 s; tecla 1 | D1 08:30→08:37 | 16:40:11 |
| 2 | Salir: puerta del piso (10,14), E. Kevin avisa al salir | 09:08 | 16:43:08 |
| 3 | Metro Vallesco (31,47), E. Máquina (14,11): tarjeta, de €120 a €107,50 | 09:31→09:35 | 16:45:32 |
| 4 | Tornos: hueco x=9 o x=11. Andén (11,5), E, opción 8 Polígono Norte. Tarjeta de €10 a €8, rides 1 | 09:57→10:36 | 16:48:52 |
| 5 | Salida (11,13), E. Polígono Norte: puerta de Decathlon en x=38 | 10:50→11:25 | 16:50:09→16:53:16 |
| 6 | Fichaje · sala de personal (72,41), E, opción 2 «Turno suelto». +€54 = €161,50, energía 65, hambre 24 | 11:57→17:57 | 16:56:34 |
| 7 | Móvil (P) → Cuentas → Alquiler → Confirmar: de €161,50 a €116,50. Objetivos `trabajo` y `alquiler` marcados | 18:26 | 16:58:25 |
| 8 | Vuelta: Decathlon, metro (espera ~12 s reales al tren), opción 7 Vallesco. Tarjeta €6, rides 2 | 18:45→20:05 | 17:02:44 |
| 9 | Súper Rosales (6,18), por el callejón x=23 hasta y=17 y luego al oeste. Caja: plato preparado, de €116,50 a €113,31. Comerlo (I): hambre 0→40, energía 65→81 | 21:43→21:56 | 17:16:57 |
| 10 | Ocio y social: la guía manda a Sara a Casa Tomás (29,18). Hay que esperar a que se vaya el camarero; E entra. Sara ya está en casa | 23:07→23:48 | 17:21:32 |
| 11 | Regreso: portal Olmo 7 (41,51), E | D2 00:58 | 17:25:50 |

**Totales**
- 45 min 39 s reales y 16 h 28 min de juego (08:30 → 00:58).
- El tiempo real lo inflan la orientación del piloto, las búsquedas en código y SwiftShader (8–9 fps en calle de noche y 16 fps en interiores).
- **No es una medida del jugador.** Para comparar tickets, usa el número de reintentos y los minutos de juego de cada tramo.

## Métricas de la sesión

| Métrica | Valor | Evidencia |
|---|---|---|
| Tiempo sin decisión (reloj del juego en una sola acción) | 6 h el turno suelto y ~30–40 min cada viaje en metro | Pasos 4, 6 y 8 |
| Bloqueos de paso (intentos de movimiento que no avanzan) | ~24 | Puerta del piso 3, boca del metro de Vallesco 5, tornos 3, Polígono hacia Decathlon 3, boca del metro de Polígono 3, calle del Súper 4, regreso 3 |
| Acciones repetitivas | Volver a alinear con portales al ±0,4 tile y doble Esc para cerrar el móvil | Pasos 2–5, 7 y 11 |
| Objetivos comprensibles | Alquiler: sí. Trabajo: **no** (antes del arreglo). Conocer: sí, pero el objetivo se mueve | Pasos 6 y 10 |
| Transiciones | 12 portales, 0 fallos de carga, 0 errores de JS observados | Todos |
| Recompensas | Cobro +€54 con aviso «Ya has cobrado…», hitos tachados y comida 0→40. La guía no regala nada | Pasos 6, 7 y 9 |
| Objetivos ONBOARD al final | `trabajo` ✓, `alquiler` ✓, `conocer` ✗ | Sonda, paso 11 |

## Tres fricciones principales

| # | Fricción | Tipo | Evidencia | Decisión |
|---|---|---|---|---|
| 1 | **La pista del trabajo manda a un sitio sin oferta.** Lo que dice cada texto: <br>· guía: «pregunta junto a las cajas»; <br>· Kevin: «cartel de la entrada»; <br>· Oportunidades y móvil: «el cartel está junto a las cajas»; <br>· el propio fichaje: «Junto a las cajas hay un cartel». <br>En realidad la oferta y el turno suelto solo se abren en «Fichaje · sala de personal» (72,41), 9 tiles al norte de la entrada. La Caja 1 solo vende | Bug de texto, que impide el recorrido | Caja 1 a las 11:35: menú de compra (camiseta…). Fichaje a las 11:55: «Leer el cartel…» y «Turno suelto». Texto anterior a la reconstrucción de Decathlon (`git log -S`: 4232cda) | **Corregido** (ver abajo) |
| 2 | **Moverse hasta los portales es costoso.** <br>· Las puertas piden ±0,4 tile y la pista solo sale entonces. <br>· Faroles, papeleras, bicis, tablón, bolardos, macetas y grupos de NPC cierran las bocas de metro y la calle del Súper. <br>· Parecía que el camarero (`uniforme-sala#4`) tapaba la puerta de Casa Tomás de 23:07 a ~23:30: espera en (28,18), al lado de la casilla de acceso (29,18). <br>· Parecía que la pista de la puerta decía «Máquina expendedora» mientras E entraba en Casa Tomás | Diseño/colisiones; los 2 «bugs» no se reproducen | ~24 bloqueos (tabla de métricas). Camarero en (28,5;18,7) durante 15 min de juego. Pista y E distintas en (29,48;18,55) mirando abajo, 23:46 | Reabiertos y revisados: **ninguno es un error del juego**. Ver «Seguimiento: PLAN-DOOR y H-009» |
| 3 | **«Conocer a alguien» persigue a un blanco que cambia y se cierra de noche.** El blanco de la pista, en orden: <br>· 18:58 «Amaia está por la calle», dicho en Polígono Norte cuando Amaia está en Vallesco; <br>· 20:15 «Sara va por la calle»; <br>· 20:23 «Plaza de la Fuente»; <br>· 20:58 «Cafetería Pausa», que cierra a las 22; <br>· 22:11 «Casa Tomás»; <br>· 23:48 «en casa». <br>Tras trabajo y compra no queda franja social el día 1 | Diseño/ritmo | Línea «Guía:» del HUD en cada paso. Objetivo `conocer` sin marcar al final | **Corregido** sin tocar horarios ni rutinas. Ver «Seguimiento: ritmo del primer día». Cierra también VID-12 riesgo 9 (pista sin barrio) |

Menores, sin arreglar:
- **«Continuar» del creador fuera de pantalla** a 1440×900: borde inferior en 853 de 805 px. Hace falta desplazar. UI.
- **Cuentas da «Cobrado esta semana: €0»** tras cobrar el turno suelto de €54. UI/balance.
- **La megafonía repite «Tienes hambre»** con hambre 40, recién comido. UI.
- **Esc en el móvil vuelve atrás y no lo cierra:** hay que pulsarlo dos veces. UI.
- **9 fps en la calle de noche con SwiftShader**, en high y en low; 16 fps en interior. Entorno, igual que H-016/H-017. Con GPU real: NO VERIFICADO.

## Corrección (fricción 1)

Una sola fuente: `JobDef.ask` (`src/data/jobs.ts`) dice dónde se pregunta. Para Decathlon: «en el fichaje de la sala de personal, a la derecha según entras». Para Atalaya: «en la recepción». La usan:

- `data/tour.ts`: TOUR «Trabajo», `GUIDE.trabajo.hints.ask` y `.closed`, y `ONBOARD_TEXT.nudge` (Kevin);
- `data/opportunities.ts` + `systems/Opportunities.ts`: marcador `{donde}`;
- `ui/Phone.ts`: pantalla Trabajo sin contrato.

`posting` de Decathlon pasa a «En el fichaje hay un cartel…». El comentario de `data/decathlon.ts` queda corregido.

No hay sistemas, misiones ni tutorial nuevos, y no cambia el guardado.

## Validación

| Prueba | Resultado |
|---|---|
| `node scripts/check-jobs.ts` (con el bloque GPI-01 nuevo) | PASS |
| Mutación: volver a poner «junto a las cajas» en `hints.ask` | FAIL esperado: «pista sin el sitio del fichaje…»; restaurado y PASS |
| `check-guia` 17/17, `check-onboard`, `check-consequences`, `check-phone-text` | PASS |
| `npm run build` (tsc + vite) | PASS |
| `node scripts/run-checks.mjs` (cadena completa) | PASS: OK 178/178 en 543 s, `fail 0` |
| Navegador: partida nueva con guía | PASS. HUD: «…y pregunta en el fichaje de la sala de personal, a la derecha según entras.» |
| Navegador: aviso de Kevin | Se dispara (`onboard:nudge` = 576). Su texto lo cubre check-jobs; el toast no se capturó en pantalla |
| Guardar/recargar | PASS (repetido). Partida nueva con guía, 08:42 en casa; recarga de la página (`location.reload()`, porque en el piloto F5 no recarga); Continuar. Día, hora, sitio, posición, dinero, energía, hambre, bolsa, modo de guía y marcas, idénticos |
| `git push` de `b5e691a` | PASS: `b15d1da..b5e691a vid-12-guia -> vid-12-guia` (sin force) |
| Partida con GPU real o en móvil real | NO VERIFICADO |

## Seguimiento: PLAN-DOOR y H-009

Reabiertos para corregirlos. La conclusión es que no hay nada que corregir en el juego.

- **El camarero no tapa la puerta.**
  - Solo chocan con el jugador los sólidos del mapa, la autobomba, el corro de una pelea, los puestos emergentes y las vallas de obra (`grep collider(` en `src`). Ninguna persona choca.
  - El camarero espera en `RESTAURANT_TERRACE_WAITER` (28,18), al lado de la casilla de acceso (29,18) y no en ella. El sprite se ancla al pie del tile, así que sus «18,7» medidos son el tile 18.
  - Lo que pasó en la sesión: llegué a x 28,85 y bajé, y la `walk w` anterior aún se estaba aplicando a 8 fps (el mismo retraso que en la calle del Súper). Acabé en x 28,30, fuera del alcance de la puerta (26 px). Ahí la E elige al camarero, que es lo más cercano, y eso es lo correcto.
- **La pista y la E no discrepan.**
  - Reproducción con el piloto: escena reiniciada en (28,30;18,0), `walk e 280` y `walk s 200`. Justo después, el HUD dice «Máquina expendedora».
  - `nearestInteractable()` ya devolvía la puerta. Lo que se ve es el `activeTarget` del último fotograma antes de que el piloto pausara, que aún miraba a la derecha.
  - Tras 600 ms de juego, la pista pasa a «Casa Tomás · cerrado».
  - La E y la pista salen del mismo `nearestInteractable()` en el mismo fotograma (`WorldScene.ts:1686` y `:2778`). Es un artefacto del piloto, no del juego.
- **Inventario para quien retome el tema.** Hay 7 camareros de terraza a un tile de la casilla de acceso de su puerta: CAFE, RESTAURANT y MOLINILLO en Vallesco, tres en Ribera y uno en Velaria. Es el diseño de PLAN-DOOR («al lado de la puerta, no en ella»). Como no hay colisión, no bloquean. No se mueven.

## Seguimiento: ritmo del primer día

**Problema.** La pista de «Conocer a alguien» nombraba a la primera vecina parada de una lista fija y se recalculaba cada minuto. Saltaba de una a otra y mandaba a la Pausa sin avisar de que cierra a las 22:00. Además, desde otro barrio decía «por la calle» sin decir cuál.

**Arreglo, solo en `systems/Agenda.ts`** (sin tocar horarios, rutinas ni guardado):

- **`guideInputOf`** consulta la rutina real de cada una (`whereNow`) a +15, +30, +45 y +60 min y añade tres datos:
  - `stays`: sigue en el mismo sitio dentro de una hora;
  - `until`: la hora a la que se va, si es antes;
  - `area`: el barrio (`World.districtAt` + `DISTRICT_IDENTITIES`), solo si no es el del jugador.
- **`guideProgress`** elige, por este orden:
  1. quien se queda y está en tu barrio;
  2. quien se queda;
  3. quien está en tu barrio;
  4. la primera parada;
  5. la primera que anda.
  
  La pista dice `{sitio} ({barrio}) hasta las HH:MM`.

**Resultado con las rutinas reales** (partida nueva, día 1; misma sesión):

| Hora | Antes | Ahora |
|---|---|---|
| 18:58 (Polígono Norte) | «Amaia está por la calle» | «Amaia está por la calle (Barrio Vallesco)» |
| 20:23 | «Sara está en Plaza de la Fuente» | «… en Plaza de la Fuente hasta las 20:53» |
| 20:58 | «Sara está en Cafetería Pausa» | «… en Cafetería Pausa hasta las 21:58» |
| 21:30 | «Sara está en Cafetería Pausa» | «… en Cafetería Pausa hasta las 22:00» |
| 22:11 | «Sara está en Casa Tomás» | «Sara está en Casa Tomás» (se queda) |
| 23:07 | «Sara está en Casa Tomás» | «… en Casa Tomás hasta las 23:37» |
| 23:48 | «Mañana hacia las 15:00, Sara suele estar en Casa Tomás» | «… en Casa Tomás hasta las 15:45» |

**Rectificación.** A las 23:07, cuando estuve ante Casa Tomás, Sara estaba en su terraza según su rutina. El día 1 sí se podía completar; en la sesión no se hizo porque hablé con el camarero.

**Navegador.** En el móvil → Hoy, a las 13:55, la pista dice «Sara está en Casa Tomás hasta las 14:55: háblale (E) hasta que se presente.».

**Coste.** Peor caso (nadie a la vista, 24 h de búsqueda) 1,4 ms por llamada; de día, 0,03 ms. Se llama como mucho una vez por minuto de juego (`ponytail` en el código).

**Pruebas.**
- `check-guia` 18/18. El caso nuevo es «quien se queda y en tu barrio gana; otro barrio se nombra».
- Mutación «siempre la primera parada»: 1 fallo, como se esperaba; restaurado.
- `check-agenda` y `check-onboard`: OK.

## Cierre (tras ONBOARD-02)

Las fricciones abiertas de esta sesión, una a una. Lo hecho en ONBOARD-02 (`c62f681`) y en este cierre:

| Fricción de la tabla | Estado | Qué se hizo | Prueba |
|---|---|---|---|
| 1 · La pista del trabajo manda a las cajas | Cerrada (`b5e691a`) | `JobDef.ask`, una sola fuente | `check-jobs` |
| 2 · Puertas: la E elige al camarero, la máquina o un comensal | **Cerrada** | `Interaction.pickTarget`: una puerta que miras, en la fila de delante y a ≤ ¾ de tile de tu centro, cuenta como «delante» aunque tu centro caiga en la casilla de al lado (x 28,97 ante la puerta de la 29). No es una prioridad global: sólo puertas, sólo mirándolas; de lado, más lejos o mirando a otra cosa, todo igual. El alcance sigue siendo el de siempre | `check-interaction`: el caso jugado (28,97; 18,32) y (28,97; 18,6) da la puerta; mirando a la izquierda o 1,2 tiles al lado, no. Quitando la regla: «la E elige camarero». Navegador escritorio (E) y móvil (botón «Entrar (E)»): se entra en Casa Tomás |
| 2 · ~24 bloqueos con mobiliario | Sin cambio | Colisiones del mapa; con el piloto a 9 fps se exageran. Fuera de alcance de una corrección de pistas | — |
| 3 · «Conocer a alguien» persigue a un blanco que cambia | Cerrada (`b0a4133`, ONBOARD-02) | Quien se queda, hasta cuándo (cada 5 min), si llegas a tiempo, adónde va y si vuelve a casa | `check-guia` 24/24 |
| Menor · «Continuar» del creador fuera de pantalla | Cerrada (ONBOARD-02) | Fila fija abajo | Navegador escritorio y móvil |
| Menor · Cuentas «Cobrado esta semana: €0» | Cerrada (ONBOARD-02) | Cuentan los sueldos (`Jobs.isWage`) | `check-jobs`, navegador |
| Menor · «Tienes hambre» recién comido | **Cerrada** | El aviso esperaba turno tras otro anuncio y salía aunque ya hubieras comido. `Announcer.queue(texto, sigueSiendoVerdad)`: al llegarle el turno, si ya no es verdad, no sale | `check-needs` (encolado, se come, no sale; el siguiente sí) |
| Menor · Esc en el móvil vuelve atrás y hay que pulsarlo dos veces | **Sin cambio, decidido** | Se probó que Esc cerrara: rompe `check-interaction` («todo lo que lee Esc lee también Q») y, en táctil, el botón «Volver» envía el mismo `cancel`: cerraría el móvil en vez de volver. Se mantiene el diseño: P y ✕ cierran de una vez; Esc, Q y ‹ vuelven | `check-interaction` |
| Menor · 9 fps en SwiftShader | Entorno | — | GPU real: NO VERIFICADO |

Además, la guía en móvil: el objetivo activo («Guía · Encontrar trabajo») va en una línea compacta bajo los iconos, siempre a la vista. La pista entera sigue en el desplegable ▾.
- En escritorio no cambia nada: la placa ya lo enseña todo.
- La línea no recoge toques.
- Los avisos y el rótulo del sitio se colocan debajo de ella (`--top-inset` la cuenta).
- Navegador móvil: línea en 106–125 px, rótulo del sitio en 133, desplegable abierto desde 131.

**Pendiente, NO VERIFICADO:** GPU real y móvil real.

## Tramo de 60 a 120 minutos jugado: hasta «Quedar con alguien»

Partida nueva en escritorio, con guía y por el camino de la gente. Se juega con el piloto (teclas, sin teletransporte, `setClock` ni marcas). El tiempo pasa sólo jugando: andar, esperar y dormir en la cama, que se puede usar a cualquier hora. No es una observación de usuarios.

Ritmo medido. El tiempo real va desde 21:47:50 y descuenta ~6,5 min de corrección de código.

| Real | Juego | Qué pasa |
|---|---|---|
| 4 min 30 s | D1 10:35 | Amaia se presenta en el Pausa: objetivo «conocer» ✓. Después, tres charlas fueron a un cliente de la mesa de al lado (estaba más cerca) |
| 18 min 39 s | D1 20:08 | Segunda charla con Sara (en el gimnasio): le pide el número (confianza 17) y ella invita: «¿tomar algo mañana a las siete?». Se acepta para pasado mañana |
| ~36 min | D3 19:30 | **Plantón sin haber faltado.** El jugador estaba en el Pausa desde las 18:20, a 1–2 casillas de Sara, pero esa quedada pide hablarle (PlanDef.talk). Nada lo decía, la E daba al cliente de la silla de al lado y el HUD ponía «sal ya · tarde» dentro del café. Corregido (abajo) |
| 43 min 50 s | D3 20:02 | Hoy («Arreglar lo del plantón») y un mensaje llevan a Sara. Perdón y quedada de arreglo: sábado 11:30 en el Molinillo |
| ~56 min | D6 12:29 | Segundo plantón, por 4 minutos. Se salió a la hora («sal 11:01»), pero el piloto a 9 fps tardó 87 min de juego en un trayecto estimado en 44 (columna de carteles, bordillos). Entorno, no juego |
| ~57 min | D6 12:51 | Perdón otra vez: miércoles 11:30. Amistad 17 («Invitar a un café» ya sale en la charla) |
| **~64 min 30 s** | **D10 11:30** | **Quedada cumplida**: «Has venido. Vale. Siéntate…». `sara_reconciled`, recuerdo «estuvisteis en el Molinillo». Hito 4 «Quedar con alguien» ✓ (recibir invitación, aceptarla e ir) |

Sin los dos plantones, el hito habría caído hacia el minuto 37 (día 3). El grueso es calendario: invita para el día siguiente o el otro. Lo demás son desplazamientos, que con el piloto cuestan el doble.

Corregido en este tramo (derivado del estado; sin prioridades globales):
- **La E con quien has quedado para hablar** (`Interaction.pickTarget`, `Candidate.expected`). En la franja de una quedada con charla, mirándola y a tu alcance, gana al de al lado. Fuera de la franja, de espaldas o lejos, todo igual. `check-interaction`: mirándola, ella; al otro lado, el cliente; sin quedada, el más cercano; lejos, nada. Quitando la regla: «la E da al cliente de al lado». En la partida, al acabar la franja, la E ya daba «Sara».
- **El título lo dice:** «Quedada con Sara (háblale al llegar)» si la quedada es para hablar (`Agenda.commitments`).
- **Ya en el sitio:** a un minuto o menos a pie dentro del mismo interior, el viaje es «ya estás aquí», sin «sal ya · tarde» (`Agenda.planTrip`, `departureText`). Más lejos dentro (Decathlon de punta a punta), la estimación de siempre. `check-agenda`.

Visto y sin cambio:
- Con la guía, el hito «Quedar con alguien» no se pista mientras falten trabajo y alquiler (diseño: un objetivo a la vez). Quien va primero a por la gente lo encuentra en Hoy: «Quedar con Sara», «Arreglar lo del plantón».
- Dormir 8 h se puede encadenar a cualquier hora. Dos días sin comer dejan el hambre en 0 sin bajar la salud: no se toca aquí (BAL/HEALTH).
- Bloqueos del piloto con mobiliario, bordillos y tornos (ver arriba).

Validación del cierre: `npm run build` exit 0 y `node scripts/run-checks.mjs` OK 179/179 (312 s; tras el tramo de 60–120, otra vez OK 179/179, 467 s).

GPI-01 queda cerrado con esas excepciones declaradas.
