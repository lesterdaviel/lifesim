# ONBOARD-02 · Los primeros 120 minutos: pistas, transiciones y siguiente paso

Rama `vid-12-guia` sobre `69ac90f`. Se reutiliza la guía única (ONBOARD-01 + VID-12), la app Hoy, el piloto de LV-01 y
los ajustes de UXN-01.

No hay onboarding nuevo, ni objetivos nuevos, ni tutorial obligatorio, ni recompensas. Se conservan:
- los tres objetivos iniciales (trabajo, alquiler, conocer);
- los cuatro hitos (vecino, metro, trabajo, social).

**No es una observación de usuarios.** Todo lo de abajo son pruebas propias con el piloto (Chrome sin pantalla, SwiftShader,
~9 fps en la calle) y checks automáticos. Ninguna persona ajena ha jugado.

## 1. Cómo se jugó

- **Escritorio** 1440×900 (ventana 1424×805):
  - partida nueva en la ranura 1, «Empezar con guía»;
  - sólo teclado y clics del piloto, sin teletransporte, `setClock`, dinero ni marcas;
  - la posición se leyó con una sonda CDP de solo lectura.
- **Tiempo activo:** se cuenta el tiempo real con el juego delante. Se descuentan las pausas para corregir código (la recarga en caliente devuelve al título; se siguió con «Continuar»).
- **Móvil** 390×844 táctil: partida nueva con «Saltar introducción», «Retomar la guía», Hoy y recarga.
- **Límite del entorno:** a 9 fps el piloto se pasa de las casillas (las órdenes mínimas avanzan ~0,3–0,6 casillas). Puertas, tornos y huecos entre mobiliario costaron muchos reintentos. Se anotan, pero no se atribuyen al juego sin pruebas (ver GPI-01, PLAN-DOOR).

## 2. Por tramos

| Tramo | Real | Juego | Propósito: ¿se entiende? | Acciones disponibles | Primer resultado | Elecciones | Razones para seguir |
|---|---|---|---|---|---|---|---|
| 0–10 min | 19:54:32 → 20:04:21 | D1 08:30 → 10:12 | Sí. Casero (alquiler €45, día 7) y «Tus primeros días» (3 objetivos), los dos antes del minuto 1 | Guía o saltar; salir; mapa (M) con metro, café, súper y Decathlon; Hoy | **Tarjeta de metro a los 9 min 49 s** (€120 → €107,50) | Guía o saltar | La pista dice qué y dónde; Kevin avisa al salir de casa del turno suelto |
| 10–30 min | → 20:24 | D1 10:12 → 23:54 | Sí. La pista pasa sola de trabajo a alquiler y a conocer | Metro (destinos con minutos y precio), suceso del metro, fichaje, móvil | **Primer cobro a los 17 min 34 s** (turno suelto +€54); **alquiler pagado a los 19 min 09 s** | Contrato o turno suelto; ayudar con la cartera en el metro | «Ya has cobrado…» con una idea (café) que no pone en riesgo el alquiler; Hoy tacha lo hecho |
| 30–60 min | 20:30 → 20:52 (+27:30) | D2 00:11 → 18:43 | Sí. «Mañana hacia las 15:00, Sara suele estar en Casa Tomás» y, al fallar, a quién y dónde | Dormir; Hoy con 5 caminos (Decathlon, Atalaya, curso, meta, conocer); curso; cafetería; súper | **Conocer a alguien a los ~48 min** (Ada en Súper Rosales, 18:25). Los tres objetivos hechos. Matrícula a las 13:05 (~38 min) | Curso o empleo, con quién hablar, qué decir | Siguiente hito «Quedar con alguien» nombrando con quién («sigue charlando con Ada»); clase el jueves en la agenda |
| 60–120 min | — | — | NO VERIFICADO jugando | — | — | — | Ver §5 |

Lo que costó más (escritorio):
- **Puertas a ±0,4 casillas y tornos:** unos 20 reintentos; el piloto a 9 fps es el responsable principal.
- **Casa Tomás:** a 15:05–15:35 la E eligió la máquina expendedora, luego el camarero y luego un cliente de la terraza. Sara se fue. Es el patrón de PLAN-DOOR: nadie bloquea (no hay colisión con NPC), pero en la casilla de acceso gana lo más cercano. **No se cambia** (alcance: sólo pistas y presentación).
- **Perseguir a quien anda:** con «búscala» sin destino no había por dónde empezar. Corregido (§3.4).

## 3. Lo que se mejoró (todo derivado del estado real; sin sistemas nuevos)

| # | Antes (observado) | Ahora | Dónde |
|---|---|---|---|
| 1 | Con la guía, el HUD decía dos veces lo mismo: «Libre · Puedes: Trabajo en Decathlon… Más en el móvil (P) → Hoy. · Guía: Decathlon abre a las 09:00; mientras… ve a Decathlon…», en 9 líneas que tapaban la boca de metro | Con pista de guía, sólo «Libre · Guía: …». Sin guía, la idea libre como antes | `main.ts` `reviewAgenda` |
| 2 | Con Decathlon abierto y sin tarjeta: «Ve a Decathlon (parada Polígono Norte)…», pero en los tornos no se pasa sin tarjeta | «Entra en la boca de metro y saca la tarjeta en la máquina del vestíbulo (€12,50); luego, ve a Decathlon…». Sin saldo para un viaje, la recarga. Sin dinero para la tarjeta, la pista de siempre | `Agenda.guideProgress` (textos del hito metro) |
| 3 | «Sara está en Gimnasio Forja (Barrio Vallesco) hasta las 20:05», dicho a las 19:50 desde Polígono Norte (a 40+ min). Además «hasta las…» corría con el reloj (20:05 → 20:19 → …) porque se miraba cada 15 min | Se estima el viaje desde donde estás (`estimateTrip`, el de la agenda). Si llegas cuando ya se ha ido, no se la nombra y se dice dónde estará («Hacia las 20:30, Sara suele estar en Plaza de la Fuente…»). «Hasta las…» cada 5 min | `Agenda.guideInputOf` y `guideProgress` |
| 4 | «Amaia va por la calle ahora: búscala y háblale (E)» sin decir por dónde; y a quien volvía a su casa se la mandaba perseguir | «Amaia va por la calle hacia Cafetería Pausa: alcánzala por el camino…» (su destino de verdad). Quien va andando a su casa cuenta como «en casa» y la pista pasa a cuándo y dónde estará | `Agenda.guideInputOf` y `data/tour.ts` `walkingTo` |
| 5 | En la agenda y en Hoy: «Clase 1 · el jueves 18:00 · … · sal 17:40» un martes a las 17:57: parecía hoy, y ya pasada | «sal el jueves 17:40» / «sal mañana 10:10»; el mismo día, como antes | `Agenda.departureText` |
| 6 | «Aún no hay trato para invitar: sigue charlando con tu vecino» con una vecina recién conocida | «…sigue charlando con Ada…» (con quien más trato hay); sin nadie, «tu vecino» | `Agenda.guideProgress`, `data/tour.ts` |
| 7 | Cuentas: «Cobrado esta semana: €0» justo encima de «Turno suelto +€54» (ya anotado en GPI-01). Ningún sueldo contaba: sólo los movimientos de tipo `income` (recados, reparto) | Cuentan también los sueldos (contrato o turno suelto): «Cobrado esta semana: €54» | `Roommate.incomeOutlook` con `Jobs.isWage` (una sola regla; `Agenda.earnedWage` la usa también y desaparece una copia de las etiquetas del suelto) |
| 8 | Creador: «Continuar» 48 px por debajo de la pantalla a 1440×900 (ya anotado en GPI-01); había que bajar para encontrar cómo seguir | La fila Continuar/Cancelar se queda abajo, siempre visible (escritorio 685–729 de 805 px; móvil 629–673 de 749) | `style.css` `.creator .title__menu` |
| 9 | Hoy, sin guía: cada objetivo decía «Pendiente. Pendiente» (o «Hecho. ✓ Hecho») | El estado, una vez a la derecha; debajo, sólo la pista si hay guía | `ui/Phone.ts` |

Coste: `guideInputOf` tarda 0,34 ms (20:04), 0,03 ms (13:00) y 0,74 ms (23:50) por llamada, como mucho una vez por minuto de juego.

## 4. Skip, recarga y ayuda

| Comprobación | Resultado |
|---|---|
| «Saltar introducción» (móvil, con toque) | PASS: `agenda.guide.mode = 'free'`; el HUD sin «Guía», con la idea libre; Hoy con los tres objetivos sin pistas y «Retomar la guía». Mapa entero sin guía: `check-onboard` |
| «Retomar la guía» en Hoy | PASS: `mode: 'guided'`; la pista vuelve («Decathlon abre a las 09:00…»; «Amaia va por la calle hacia Cafetería Pausa…») |
| Recarga (escritorio: varias por la recarga en caliente; móvil: `location.reload()`) + Continuar | PASS: día, hora, sitio, dinero, modo de guía y marcas iguales. El diálogo de la guía vuelve a salir si aún no se había elegido |
| Elegir ranura (Partidas → Usar esta → Continuar) | PASS |
| Ayuda | PASS. Siempre a la vista: HUD con teclas (M mapa, P móvil, I bolsa, Esc menú) y en móvil botones con etiqueta accesible («Abrir el móvil (P)»). La guía y lo que se puede hacer, en Hoy. CONTROLES en el título. La pausa sólo tiene Seguir/Guardar/Volver: no se añade ayuda ahí |
| Teclas en táctil | «Elige con 1–2» y «W/S elegir…» se ocultan ya en táctil por CSS (`body.has-touch`). Quedan «(P)», «(E)» dentro de textos de datos (casero, guía): menor; no se cambia |

## 5. Lo que no se ha hecho (60–120 min) y lo que queda

- **60–120 min, NO VERIFICADO jugando.** Lo siguiente de la partida es el hito 4, «Quedar con alguien»: hace falta trato (amistad 15 o el número) y se gana en varias charlas en días distintos. Además, la clase del jueves y un contrato.
  - Las piezas están probadas por checks: arcos y planes (`check-arcs`, `check-week`, `check-styles`), clases y tutoría (`check-study`), contrato (`check-jobs`).
  - El ritmo real (cuántas charlas y días) no se ha medido a mano.
- **Móvil:** la línea de la guía va dentro del desplegable ▾ del HUD (en escritorio se ve siempre). Quien juega en móvil la ve en Hoy y en los avisos, pero no a primera vista. Cambiarlo es diseño del HUD, no una pista: queda propuesto.
- **Casa Tomás y vecinos de puerta** (PLAN-DOOR): sin cambio.
- **GPU real y móvil real:** NO VERIFICADO.

## 6. Pruebas

| Prueba | Resultado |
|---|---|
| `node scripts/check-guia.ts` | PASS 24/24. Nuevos: tarjeta primero; a quien se va antes de que llegues no se la manda; rutinas y viaje de verdad (Polígono Norte 20:04, Sara se va a las ~20:05: `late`; al lado del gimnasio, «hasta las 20:09»); andando, destino; volviendo a casa, no se persigue; social nombra a quien más trato hay |
| Mutaciones en `check-guia` | Quitar el filtro `late`: 2 fallos. Quitar `homeward`: 1 fallo. Restaurado: 0 |
| `node scripts/check-agenda.ts` | PASS (nuevo: «sal mañana 10:10», «sal el … 10:10») |
| `node scripts/check-jobs.ts` | PASS (nuevo: `isWage`) |
| `check-onboard`, `check-roommate` (19/0), `check-household` | PASS |
| `npx tsc --noEmit -p .` | PASS |
| `npm run build` y `node scripts/run-checks.mjs` | PASS: OK 179/179 (§6.1) |
| Navegador escritorio | PASS: HUD sin duplicado; pista de tarjeta a las 09:06; «Cobrado esta semana: €54»; «hasta las 15:35»; «sal el jueves 17:40»; «Sara va por la calle hacia Súper Rosales…»; «Hacia las 18:00, Ada suele estar en Súper Rosales…» y, allí, Ada se presenta; «sigue charlando con Ada»; creador con Continuar a la vista |
| Navegador móvil | PASS: creador (Continuar a la vista, sin filas asomando), saltar, Hoy, retomar, recarga |

### 6.1 Cadena completa

`npm run build` exit 0 y `node scripts/run-checks.mjs`: **OK 179/179 en 319 s**, 0 fallos.
