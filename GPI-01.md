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
| 2 | **Moverse hasta los portales es costoso.** <br>· Las puertas piden ±0,4 tile y la pista solo sale entonces. <br>· Faroles, papeleras, bicis, tablón, bolardos, macetas y grupos de NPC cierran las bocas de metro y la calle del Súper. <br>· El camarero (`uniforme-sala#4`) ocupa la casilla de acceso (29,18) de Casa Tomás de 23:07 a ~23:30. <br>· La pista de la puerta dice «Máquina expendedora», pero E entra en Casa Tomás | Diseño/colisiones y 2 bugs | ~24 bloqueos (tabla de métricas). Camarero en (28,5;18,7) durante 15 min de juego. Pista y E distintas en (29,48;18,55) mirando abajo, 23:46 | No es pequeño ni local: se documenta. **Reabrir:** VID-12 riesgo 7 / PLAN-DOOR (NPC en la casilla de acceso) y H-009 / INTERACT-01 (la pista elige otra cosa que E) |
| 3 | **«Conocer a alguien» persigue a un blanco que cambia y se cierra de noche.** El blanco de la pista, en orden: <br>· 18:58 «Amaia está por la calle», dicho en Polígono Norte cuando Amaia está en Vallesco; <br>· 20:15 «Sara va por la calle»; <br>· 20:23 «Plaza de la Fuente»; <br>· 20:58 «Cafetería Pausa», que cierra a las 22; <br>· 22:11 «Casa Tomás»; <br>· 23:48 «en casa». <br>Tras trabajo y compra no queda franja social el día 1 | Diseño/ritmo | Línea «Guía:» del HUD en cada paso. Objetivo `conocer` sin marcar al final | No se toca (lo prohíben los sistemas y horarios). Va al siguiente ticket de diseño. VID-12 riesgo 9 (pista sin barrio) sigue abierto |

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
| Guardar/recargar | NO REPETIDO: en el piloto headless, F5 no recarga. Cubierto por INTEG-01 (H-017) |
| Partida con GPU real o en móvil real | NO VERIFICADO |
