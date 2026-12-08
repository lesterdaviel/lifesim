# Prueba externa con jugadores voluntarios · protocolo

**Estado: NO VERIFICADO.** No hay participantes. Este documento no contacta a nadie, no inventa sesiones ni opiniones,
y no publica el juego. Lo ejecuta el propietario cuando tenga voluntarios (§9). Hasta entonces, cada resultado con
personas queda NO VERIFICADO; lo que sí se ha medido con pruebas propias está en §8, separado.

## 1. Qué se reutiliza (sin suite nueva)

| Referencia pedida | Qué es en el repo | Uso aquí |
|---|---|---|
| STAB-14 | No existe; ya documentado en `GPI-01.md` § Requisitos previos (la serie STAB la cierra INTEG-01, H-017) | Nada nuevo |
| 53 | PR #53 (`met-03-variaciones`) | Sin relación con la prueba; no se usa |
| 74 | Commit `a98233f` «Prompt 74»: imágenes de referencia en `design/` | Sin relación; no se usa |
| 87, ALPHA-02 | No aparecen en ramas, commits ni `.md` (hay `design/alpha01`, `alpha03`…, no `alpha02`) | NO VERIFICADO; si existen fuera del repo, que el propietario los enlace |
| LV-01 | `VERIFICATION-WEEK-LV01.md` y el piloto `scripts/qa/pilot.mjs` | Reproducir lo que informe un participante (§6) |
| Registro de hallazgos | `QA.md` (gravedad S0–S3) | Única fuente de incidencias: P0–P3 = S0–S3 (§5) |
| Recorrido de 2 h | `GPI-01.md` (0–60 y 60–120 min jugados con el piloto) | Umbral de salida (§7) |
| Pruebas automáticas | `npm run check` (179 comandos), `npm run test:e2e` (26 casos, 8 táctiles) | Métricas automáticas (§4.2) |

## 2. Versión exacta y entorno

- **Juego:** `lifesim` `0.1.0-alpha.1`, rama `vid-12-guia`, commit de código `b014014`. Este documento no cambia el
  juego. Si se prueba otro commit, se anota en cada hoja de sesión (§4.1).
- **Servidor, solo en la red local del propietario y sin publicar:**
  ```bash
  git checkout b014014           # o la rama vid-12-guia en ese commit
  npm ci
  npm run build                  # debe terminar sin errores
  npx vite preview --host --port 4173
  ```
  Los participantes abren `http://<IP del equipo>:4173` en la misma wifi. No se sube a itch ni a ningún hosting.
- **Navegadores:**
  - Escritorio: Chrome, Edge o Firefox actuales, a pantalla completa.
  - Móvil: Chrome en Android o Safari en iOS, en vertical.
- **Perfil limpio:** la partida se guarda en el navegador (`localStorage`, claves `lifesim.save*`).
  - Cada participante usa un navegador o perfil sin partidas previas.
  - No una ventana privada: al cerrarla se pierde el guardado y la tarea T5 no se puede hacer.
  - Al terminar, el propietario borra los datos del sitio de ese perfil.
- **Sonido:** el que el participante quiera (tecla N o el icono). Se anota si jugó con o sin sonido.

## 3. Participantes, consentimiento y datos

- **5 a 10 voluntarios**, reclutados por el propietario. Mezcla buscada:
  - al menos 2 en móvil y 2 en escritorio;
  - al menos 2 que no jueguen a simuladores de vida.
- **Código por persona:** `P01`…`P10`. No se apunta nada más que permita identificarla.
- **Consentimiento** (leer en voz alta o entregar; sin un «sí» explícito, no hay sesión):

  > Vas a probar una versión sin terminar de un juego. No evaluamos tu habilidad, sino el juego. Durante la sesión
  > alguien anotará lo que haces y lo que dices sobre el juego, y al final te haremos unas preguntas. No grabamos
  > vídeo, audio ni tu pantalla. Solo guardamos: un código (P01…), el tipo de dispositivo y navegador, el tiempo de
  > juego, lo que anotemos y tus respuestas. No guardamos tu nombre ni tu contacto con esas notas. Puedes parar
  > cuando quieras sin dar explicaciones, y pedir que se borren tus notas mientras no se hayan juntado con las demás.
  > El juego no envía nada a internet: lo que juegas se queda en este navegador y se borra al terminar.
  > ¿Estás de acuerdo?

- **Datos mínimos:**
  - **Sí:** código, fecha, tipo de dispositivo, sistema y navegador, sesión en minutos, notas, respuestas y métricas del guardado (§4.2).
  - **No:** nombre, correo, teléfono, edad exacta, fotos, grabaciones, el nombre que dé a su personaje ni su IP.
- La hoja de consentimiento firmada, si la hay, se guarda aparte de las notas y sin el código.

## 4. Sesión

**Duración:** un bloque de 45 minutos, más una continuación opcional (en uno o varios días) hasta 120 minutos activos.
El observador no ayuda salvo bloqueo de más de 3 minutos; si ayuda, lo apunta como «ayuda» con el minuto.

**Tareas abiertas.** Se leen tal cual, sin pistas de dónde ni cómo:

| Id | Tarea |
|---|---|
| T1 | Empieza una vida nueva y haz lo que te parezca durante el primer día. |
| T2 | Consigue algo de dinero, como quieras. |
| T3 | Conoce a alguien del barrio y, si te apetece, queda con esa persona. |
| T4 | Cuida de tu personaje para que no acabe agotado ni hambriento. |
| T5 | Cierra el juego (pestaña o aplicación) y vuelve a tu partida. |
| T6 | Paga lo que tengas que pagar antes de que venza. |

### 4.1 Hoja de sesión (una por participante)

```
Participante: P__      Fecha: ____     Commit: b014014     Observador: (iniciales)
Dispositivo: escritorio / móvil     Sistema: ______     Navegador y versión: ______
Sonido: sí / no        Opciones de confort cambiadas: ______
Inicio: __:__   Fin: __:__   Tiempo activo (min, sin pausas): ___   Ayudas dadas: ___ (minutos: ___)

OBSERVACIONES (lo que se ve, sin interpretar; con el minuto)
min | tarea | qué hizo / dónde dudó / qué dijo en voz alta
____|_______|__________________________________________

TAREAS: por cada T1–T6, hecha / con ayuda / no hecha / no intentada, y el minuto en que la logró.

INCIDENCIAS: Id de QA.md de cada fallo visto (plantilla §5)
```

### 4.2 Métricas automáticas (del guardado, sin datos personales)

Al acabar, el propietario abre la consola del navegador del participante (escritorio: F12; móvil: depuración remota)
y pega esto. Solo lee; no cambia la partida:

```js
(() => { const e = JSON.parse(localStorage.getItem('lifesim.save') ?? 'null'); const s = e?.state; if (!s) return 'sin partida';
  const m = s.agenda?.marks ?? {};
  return { dia: s.day, hora: `${s.hour}:${String(s.minute).padStart(2, '0')}`, dinero: s.money, energia: Math.round(s.energy),
    hambre: s.needs?.hunger, salud: s.health?.value, onboard: m.onboard, objetivos: Object.keys(m).filter((k) => /^onboard:(trabajo|alquiler|conocer)$/.test(k)),
    trabajo: s.job?.status ?? 'ninguno', movimientos: (s.ledger ?? []).length, guardadoEl: e.savedAt && new Date(e.savedAt).toISOString() }; })()
```

Se copia el resultado en la hoja. No incluye el nombre del personaje.

### 4.3 Opiniones (cuestionario final, de 1 a 5, más texto libre)

```
Comprensión: ¿sabías qué podías hacer y para qué?            1 2 3 4 5
Disfrute: ¿te lo has pasado bien?                             1 2 3 4 5
Deseo de continuar: ¿seguirías jugando esta partida mañana?   1 2 3 4 5
¿Qué fue lo más confuso?  ______
¿Qué te dio ganas de seguir?  ______
¿Algo te pareció injusto o roto?  ______
```

Las respuestas se transcriben literalmente. No se resumen ni se completan.

### 4.4 Separación en el informe

Cada dato va en su columna y nunca se mezclan:

- **Observación:** lo que vio el observador.
- **Métrica automática:** el guardado de §4.2 o las pruebas de §8.
- **Opinión:** lo que dijo el participante.

Una opinión no cuenta como incidencia hasta que alguien la reproduce (§6).

## 5. Plantilla de incidencia (se añade a `QA.md`)

Prioridad, la misma escala de `QA.md`:

- **P0 = S0:** pérdida de partida o de guardado, cuelgue, bloqueo sin salida.
- **P1 = S1:** el recorrido principal roto (no se puede trabajar, pagar, viajar, guardar), o un exploit económico grave.
- **P2 = S2:** un fallo funcional del que se sale.
- **P3 = S3:** un fallo visual o de texto.

```
| BUG-0NN | P_ | Título corto
- Visto por: P__ (sesión del __/__), y en cuántas sesiones de las N.
- Dispositivo / sistema / navegador / commit:
- Tiempo activo al ocurrir: __ min. Día y hora del juego: __.
- Pasos para reproducirlo (desde partida nueva o desde el guardado exportado):
  1. …
- Esperado / obtenido:
- ¿Reproducido por el propietario o con el piloto (LV-01)? sí / no / NO VERIFICADO
- Impacto en comprensión / disfrute / deseo de continuar (si el participante lo dijo, cítalo):
- Estado: abierto / corregido en <commit> (con su prueba) / decisión de diseño
```

## 6. Del informe a la corrección

1. Apuntar cada incidencia en `QA.md` con la plantilla. Las repetidas se cuentan, no se duplican.
2. Reproducirla con el piloto de LV-01:
   ```bash
   npx vite --port 5199
   node scripts/qa/pilot.mjs start desktop    # o mobile
   ```
   Si no se reproduce, queda abierta como NO VERIFICADO, no se cierra.
3. Se corrige solo lo reproducible y bloqueante (P0/P1), con una prueba que falle sin el arreglo. Lo demás se deja
   ordenado por prioridad y por cuántos participantes lo vieron.

## 7. Umbrales de salida (para dar la prueba por superada)

| Umbral | Cómo se comprueba | Estado hoy, sin participantes |
|---|---|---|
| Cero P0/P1 conocidos sin resolver | `QA.md`: ninguna fila P0/P1 abierta | **PASS en pruebas propias.** La última declaración de `QA.md` dice «Sin S0/S1 abiertos conocidos», y desde entonces no consta ningún S0/S1 nuevo (registro de esta entrega en `QA.md`). Con personas: NO VERIFICADO |
| Ninguna pérdida de guardado reproducida | `check-save-torture`, `check-persistence`, `check-save-slots`, `check-title-save` (en `npm run check`); e2e `save`, `works-save-load`; tarea T5 con personas | **PASS en pruebas propias** (§8). Con personas: NO VERIFICADO |
| Recorrido de dos horas | `GPI-01.md`: 0–60 y 60–120 min jugados con el piloto hasta «Quedar con alguien» | **PASS con el piloto** (pruebas propias, no personas). Con personas: NO VERIFICADO |
| Simulación de 30 días sin estados críticos en escenarios verificados | Economía: `simulate-budget` (28 días) y `simulate-metro-days 28`, en `npm run check`. Salud y hambre: la rutina sana de HEALTH-02 llevada a 30 días | **FAIL.** La salud queda en 100 en los 30 días, pero con tres comidas al día el hambre cae a crítica unas 7 h diarias (BUG-010 en `QA.md`). La economía cubre 28 días, no 30 |
| Móvil y escritorio comprobados | e2e de escritorio y táctil 390×844; con personas, al menos 2 y 2 | **PASS en emulación** (§8). Teléfono físico y GPU real: NO VERIFICADO |

La prueba externa solo se da por superada con los cinco umbrales en PASS **con participantes** y BUG-010 resuelto
o aceptado como decisión de diseño.

## 8. Evidencia propia de esta entrega (no son participantes)

| Comprobación | Comando | Resultado |
|---|---|---|
| Cadena completa | `node scripts/run-checks.mjs` (equivale a `npm run check`, H-010), sobre `b014014` | PASS 179/179 |
| Build | `npm run build` | PASS, exit 0 |
| e2e de escritorio | `npm run test:e2e -- --only=save,mobile,boot-move` | PASS 3/3: `boot-move` 27,8 s; `save` 44,5 s; `mobile` 25,6 s |
| e2e táctil con la Bolsa | `npm run test:e2e -- --only=needs-mobile` | PASS (34,5 s) |
| 30 días de rutina | Sonda con `Health`/`Needs` (orden de `GameState.setClock`), rutina A12 de HEALTH-02 | 2 comidas al día: 408 h de hambre crítica. 3 comidas: 208 h. 4 comidas: 0 h. Salud 100 en los tres casos |

## 9. Instrucciones para el propietario

1. Confirmar que el árbol está en `b014014` y que `npm run build` pasa.
2. Reclutar a 5–10 personas sin presión (amigos, compañeros). No usar este documento para contactar a nadie
   automáticamente.
3. Para cada sesión:
   - **Antes:** perfil limpio y leer el consentimiento (§3).
   - **Durante:** tareas T1–T6 (§4) con la hoja de sesión (§4.1).
   - **Al terminar:** métricas del guardado (§4.2), cuestionario (§4.3) y borrar los datos del sitio.
4. Pasar las incidencias a `QA.md` (§5), reproducir (§6) y actualizar la tabla de §7 con cifras reales:
   - cuántas personas completaron cada tarea;
   - la mediana de comprensión, disfrute y deseo de continuar;
   - las P0/P1 abiertas.
5. No publicar hasta que §7 esté en PASS con participantes.

## 10. Pendiente, por prioridad

| Prioridad | Qué | Siguiente paso |
|---|---|---|
| P2 | BUG-010: con tres comidas al día, horas diarias de hambre crítica (tope de energía 60, sueldo al 90 %) | Decisión de balance: el hambre baja 6 por hora y una comida sube 40. Opciones: bajar el ritmo a 5 por hora, que la comida suba 50, o aplicar la penalización solo con el hambre a 0. Después, la sonda de 30 días como prueba |
| — | Prueba con personas (todo §7) | NO VERIFICADO hasta ejecutar §9 |
| — | Teléfono físico y GPU real | NO VERIFICADO |
| — | Referencias 87 y ALPHA-02 | No están en el repo; que el propietario indique dónde están |
