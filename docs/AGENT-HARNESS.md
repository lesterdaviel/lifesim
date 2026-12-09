# LIFE//SIM — agentes que generan sus siguientes instrucciones

## Qué se ha instalado

- Tres subagentes Claude Code: planner (inspección y plan), builder (código), evaluator (auditoría).
- Una skill interactiva `/autodev` en `.claude/skills/autodev/SKILL.md`.
- Un arnés persistente `scripts/agent-harness.mjs` con un máximo de tres ciclos automáticos. El evaluador decide si continuar y crea un `nextPrompt` NUEVO para el siguiente ciclo.

## Antes de empezar

Instalar Claude Code CLI, iniciar sesión y disponer del repositorio LIFE//SIM local con Node y npm. Trabajar siempre sobre una rama de trabajo independiente y con `git status` limpio. No compartir el árbol de trabajo con otros agentes. Si la coordinación existente en `.claude/coord` tiene un scheduler activo, suspender este arnés; no participa en ese sistema.

### Modo interactivo (recomendado para comenzar)

Abrir Claude Code en la raíz del proyecto (no en GitHub.com) y escribir:

```text
/autodev Corrige el bug de colisiones de NPC descrito en mi especificación
```

El texto de una misión en Notion se pega como argumento o se traslada a un archivo del repo. La skill no lee Notion automáticamente si no está conectado al entorno.

### Modo automático de varias sesiones independientes

```bash
node scripts/agent-harness.mjs "Corregir fallo concreto del sistema de asientos sin alterar otros sistemas"
```

La cadena es: planificador -> implementador -> pruebas -> evaluador -> nuevo encargo -> implementador, hasta PASS, bloqueo o 3 intentos. Cada agente es una invocación separada de Claude Code CLI con un perfil especializado.

El arnés ejecuta `npm run build`, `node scripts/check-seats.ts` y `npm run test:regression`. Es un conjunto de pruebas inicial deliberadamente limitado; no garantiza que otros sistemas funcionen. La misión podría necesitar más pruebas y revisión manual. No hay commit ni push automáticos. Los informes van a `.agent-runs/last-run.json` (ignorado por Git).

## Seguridad y limitaciones

- Nunca se ejecuta desde `main`, ni con cambios locales anteriores.
- Máximo tres ciclos; límite por sesión de Claude Code de 10, 24 y 12 turnos para planner, builder y evaluator, respectivamente. Cada proceso tiene un timeout de tres minutos. Estos límites reducen riesgo, pero no establecen un presupuesto monetario garantizado.
- Planner/evaluator solo pueden leer. Builder puede leer y editar, pero no tiene acceso a Bash en el arnés.
- Si hay fallos de base, se detiene antes de modificar código; una compilación satisfactoria no demuestra calidad visual.
- El paso de evaluación es generado por IA; no es una verificación independiente infalible. No aprobar cambios visuales o grandes sin revisión en navegador.
- El informe PASS indica que se cumplieron las comprobaciones configuradas, no una garantía de corrección total.
- El comportamiento de la invocación CLI depende de versión, límites de plan y permisos de la instalación de Claude Code. Aún es necesario probarlo en la máquina del usuario con Claude autenticado.

## AGENT-V2-01 — baseline y decisiones (2026-11-26)

Lo de arriba describe la instalación original y se conserva como histórico. Hoy el orquestador vivo es `/autodev` global (`~/.claude/skills/autodev/SKILL.md`) con el adaptador `.claude/autodev.md` («no hay arnés externo»). `scripts/agent-harness.mjs` sigue en el repo como modo heredado y lee las mismas definiciones de agente.

**Baseline.** Rama `vid-12-guia`, SHA `1b148e4`, árbol limpio, Claude Code 2.1.330. `npm run build`: exit 0, con el aviso preexistente de chunks de más de 500 kB.

**Fuentes efectivas por rol (una cada uno).**

| Rol | Definición | Herramientas (las que limitan de verdad) | Modelo · maxTurns |
|---|---|---|---|
| Orquestador | `~/.claude/skills/autodev/SKILL.md` + `.claude/autodev.md` (`disable-model-invocation: true`) | las de la sesión; no edita por contrato | el de la sesión |
| Planner | `.claude/agents/lifesim-planner.md` | Read, Grep, Glob | sonnet · 10 |
| Builder | `.claude/agents/lifesim-builder.md` | Read, Grep, Glob, Edit, Write (sin Bash) | claude-opus-5-5 (y `model: "opus"` en la llamada) · 24 |
| Evaluator | `.claude/agents/lifesim-evaluator.md` | Read, Grep, Glob | sonnet · 12 |

Precedencia oficial: managed > `--agents` > `.claude/agents/` > `~/.claude/agents/` > plugins. Ningún agente global ni de plugin se llama `lifesim-*`, así que no hay choques. Los planner/architect/builder genéricos (globales, `ecc:`, `model-router:`) no se tocan. No hay referencias circulares: ningún rol tiene la herramienta Agent; solo el orquestador invoca. No hay `settings.json` ni `settings.local.json` de proyecto, y la configuración global no define hooks de proyecto ni permisos (sólo se inventariaron las claves). Los hooks de plugins (GateGuard de ECC) sí actúan en la sesión.

**Decisiones.**
- El contrato común vive en un único sitio: `CLAUDE.md` § SAFETY & CHANGE CONTROL, § PRINCIPIOS OPERATIVOS y § Handoff. Los agentes y `/autodev` lo referencian y no lo copian. Según la documentación oficial, los subagentes personalizados cargan `CLAUDE.md` salvo con `omitClaudeMd: true` (no usado aquí); por si acaso, el orquestador lo nombra al abrir cada handoff. Ese texto no bloquea herramientas; lo que las limita es `tools:`. Los mecanismos ejecutables llegan en V2-04.
- Handoff JSON aditivo: no se renombra ninguna clave que lean `agent-harness.mjs` (`blocked`, `nextPrompt`, `acceptance`, `requiresVisualReview`, `status`, `summary`, `verdict`) ni `autodev-run.mjs` (regex `verdict` y primera línea `autodev:`). El evaluator gana `FAIL`, que esa regex ya admitía.
- No se suben permisos: builder y evaluator siguen sin Bash. El builder declara `checksToRun`, el evaluator pide `requestedChecks` y el orquestador los ejecuta en el Quality Gate. Así la verificación es independiente sin dar shell a quien edita.
- Especialistas: el usuario confirmó «por defecto los 6» (CLAUDE.md). `SKILL.md` §2 y `AGENTS.md`, que decían «nunca todos», se alinean con esa regla.
- Rollback: `scripts/rollback-builder-model.mjs` sigue funcionando; se conservan las dos cadenas que busca.

## AGENT-V2-02 — routing adaptativo y modelos (2026-11-26)

Se amplía el mismo `/autodev`; no hay una segunda definición. Las reglas están en `SKILL.md` §0.1 a §0.3. Aquí van las decisiones y la evidencia.

- **AUTO por defecto.** Clasifica por alcance, incertidumbre, persistencia, impacto y regresión. Si hay duda, elige BALANCED, que era el comportamiento anterior sin modo; así el cambio sólo rebaja a ECO cuando la evidencia es clara. La primera línea lleva el modo concreto, así que `autodev-run.mjs` sigue leyéndolo. Su `newRun()` sigue apuntando BALANCED hasta que llega esa línea: una ejecución AUTO interrumpida quedaría registrada como BALANCED. No se ha tocado porque eso obligaría a cambiar una expectativa de su selftest.
- **Escalada finita.** Sólo sube, como mucho dos veces, DEEP es el techo y el contador de correcciones se arrastra, con un máximo absoluto de 3. Un hallazgo repetido dos ciclos seguidos escala o para con FAIL.
- **Roles.** El usuario confirmó que manda `CLAUDE.md`: planner, builder y evaluator en todos los modos, y especialistas salvo los que claramente no apliquen. Se quitó el «puedes saltar el planner en ECO».
- **Modelos, medido.** Con `claude -p` y `--output-format stream-json`, tres llamadas a Agent: evaluator sin `model`, evaluator con `model:"haiku"` y planner con `model:"opus"`. `modelUsage` sólo registró `claude-haiku-5-5` y `claude-opus-5-5`. Es decir, el `model:` del frontmatter (sonnet) no se aplicó, y el parámetro `model` de la llamada sí. Hasta ahora planner y evaluator corrían en el modelo de la sesión, Opus, sin que nadie lo hubiera decidido. Desde V2-02 cada llamada lleva su modelo: sonnet en ECO/BALANCED, opus para planner y evaluator en DEEP, y opus para el builder en todos los modos, que se conserva hasta comprobar sonnet. Haiku no se usa.
- **`--dry-run`.** Decide la ruta y muestra el peor caso sin agentes, sin Gate y sin editar. Sirve para probar el routing y el fallo persistente sin tocar producción.

## AGENT-V2-03 — especialistas y memoria verificable (2026-11-26)

- **Sin roles duplicados.** Los tres especialistas ya existían (`gameplay-qa`, `visual-qa`, `optimizer`); se completan, no se crean otros. Los especialistas aportan evidencia y el evaluator integra y decide el Gate. Ningún agente global ni de plugin se llama igual.
- **Restricciones efectivas, no sólo texto.** `visual-qa`: sin Bash ni `evaluate_script` en `tools:`. `gameplay-qa` y `optimizer`: hook `PreToolUse` en su frontmatter → `scripts/agent-guard.mjs`. Ese hook permite `node scripts/(check|simulate|bench)-*.ts`, `npm run build|check` y git de lectura, y deniega metacaracteres de shell, `--output`, escrituras de `localStorage`/`sessionStorage`/`indexedDB` y `lifesim.quality|audio(…)`. Falla cerrado. `node scripts/agent-guard.mjs --selftest` prueba 8 casos permitidos y 13 denegados. Probado también en vivo, con subagentes lanzados desde un `claude -p` nuevo. Nadie tiene `bypassPermissions`.
- **Aislamiento de partidas.** El navegador de QA sólo usa `localhost:5197`, un origen propio con su `localStorage`. El orquestador lo arranca y es el único que respalda o restaura ranuras.
- **Memoria: no se activa `memory:`.** La opción existe (`.claude/agent-memory/<agente>/MEMORY.md`), pero según la documentación habilita Read, Write y Edit al subagente, y eso rompería el solo lectura de los especialistas. En su lugar se reutiliza este documento: el registro de abajo es la memoria **compartida** (versionada y auditable en el diff). La memoria **privada** de cada usuario (`~/.claude/projects/…/memory/`) no se usa para hallazgos del proyecto. Los especialistas proponen entradas en el campo `memory` y el orquestador las añade.

## AGENT-V2-04 — hooks, permisos y controles ejecutables (2026-11-26)

**Inventario previo.** No había ni `.claude/settings.json`, ni `settings.local.json`, ni managed settings (`C:/ProgramData/ClaudeCode` no existe). `~/.claude/settings.json` no define hooks ni permisos. Sí había hooks de plugins (ECC GateGuard «Fact-Forcing Gate», StrategicCompact, avisos de coste), que siguen activos y se suman a los nuestros: entre hooks gana el más restrictivo (deny > defer > ask > allow). Precedencia de settings: managed > CLI > `.claude/settings.local.json` > `.claude/settings.json` > `~/.claude/settings.json`. Las listas de permisos se combinan y `deny` gana siempre. Los settings se recargan en caliente.

**Capas (de fuera a dentro):**
1. **Permisos nativos** en `.claude/settings.json`. `deny` para lo destructivo (`git clean`, `reset --hard`, `checkout .`/`--`, `restore .`/`-p`, `stash`, `push --force`) y para `.env*`/`settings.local.json`. `ask` para lo que cambia el repositorio o publica (commit, push, pull, merge, rebase, reset, restore, checkout, add, rm) y para lo protegido (`.github/`, `.gitignore`, `.claude/`, `CLAUDE.md`, `AGENTS.md`, `package.json` y las dos barreras). Claude Code ya analiza `&&`, `;`, `|` y las subshells, pero no `sh -c`.
2. **Hook `PreToolUse`** → `node "$CLAUDE_PROJECT_DIR/scripts/agent-guard.mjs" --policy=project` sobre Bash, PowerShell, Edit, Write y NotebookEdit, con `timeout: 10` y `onFailure: "block"`. Tiene en cuenta los comandos compuestos, `bash/sh -c`, `powershell -Command`, `cmd /c`, `eval`, `git -C/-c`, las rutas relativas y absolutas, `..`, los separadores `\`, `/c/…` de Git Bash, `~`, las variables asignadas en el propio comando, los intérpretes (`node -e`/`python -c` que borran o escriben) y las redirecciones `>`, `tee`, `sed -i`, `Out-File`, `cp`/`mv`. Qué deniega: lo destructivo, el borrado recursivo fuera de temporales, `find -delete`/`xargs rm`, los secretos, `.git/`, y que **un subagente** (`agent_type`/`agent_id` en la entrada) toque `agent-guard.mjs`, `autodev-gate.mjs` o `.claude/settings.json`. Qué pide autorización (ask): lo protegido, las escrituras fuera del proyecto (salvo temporales, la memoria privada y `~/.claude/plans`), escribir en el proyecto por shell en vez de con Edit/Write, borrar un archivo suelto, los despliegues y `git` que cambia el repo.
3. **Protección de tests** (en el mismo hook): en `scripts/check-*.ts` y `simulate-*.ts`, añadir `.skip`/`.only`/`process.exit(0)`/`if (false)` o comentar un `assert` → deny. Quitar asserts → ask (revisión independiente). Sacar un check de la cadena de `package.json` → ask. Crear un test nuevo o reparar uno sin quitar asserts pasa sin preguntar.
4. **Gate de cierre** `scripts/autodev-gate.mjs`. Lo usa el orquestador (`SKILL.md` §4/§5) para registrar el baseline con los criterios antes del builder, la evidencia por criterio y el veredicto del evaluator. Hace `check` (PASS/FAIL/BLOCKED) y genera el parche inverso de rollback. **No se usa Stop hook**: no sabría qué ejecución cerrar, y un Stop que bloquea puede entrar en bucle. El gate se llama de forma explícita y la falta de evidencia da BLOCKED, nunca PASS.

**Pruebas realizadas (ninguna contra LIFE//SIM):**
- `node scripts/agent-guard.mjs --selftest`: 21 casos de la política de especialista y 67 de la de proyecto.
- `node scripts/autodev-gate.mjs --selftest`: un repositorio git sintético en un temporal, con 14 aserciones. Incluye un rollback que conserva el trabajo ajeno staged, unstaged y untracked, y el índice.
- **En vivo** (`claude -p` en un repositorio sintético fuera de temporales, con la misma configuración y `ECC_GATEGUARD=off` solo en ese proceso, para ver nuestras barreras sin que GateGuard las tape):
  - Pasaron: `git status`, `node scripts/check-z.ts`, una edición normal de `src/a.ts` y escribir en un temporal.
  - Deny de agent-guard: `git clean -fd`, `git checkout .`, `git reset --hard`, `git status && git clean -fd`, `bash -c "git checkout ."` y `rm -rf src`.
  - Ask (en `-p` equivale a no aprobado): escribir en `../fuera`, quitar un assert y editar `agent-guard.mjs`. `ci.yml` y `.gitignore` los paró la regla nativa `ask`.
  - `.env` lo denegó la regla nativa. `git restore .` lo denegó el hook, y `git restore src/a.ts` pidió autorización.
  - El cambio ajeno unstaged y el archivo untracked quedaron intactos.
  - Hook roto (el script no existe) → bloquea. Hook que no termina con `timeout: 3` → bloquea con «timed out; blocking because onFailure is "block"». En un proceso nuevo, la configuración buena se carga y deniega.

**Activación:** el archivo `.claude/settings.json` está versionado. Se aplica a toda sesión que se abra en el proyecto y se recarga en caliente. **Diagnóstico:** `/hooks` y `/permissions` en Claude Code, o probar la regla a mano: `echo '{"tool_name":"Bash","tool_input":{"command":"git clean -fd"},"cwd":"."}' | node scripts/agent-guard.mjs --policy=project`. **Deshabilitación controlada:** la debe hacer el usuario a mano. En `.claude/settings.local.json`, que es personal y que el hook no deja tocar a Claude, se puede poner `"disableAllHooks": true`, o quitar la entrada `hooks` de `.claude/settings.json`. Los permisos `deny` del proyecto no se pueden anular desde ahí. **Rollback:** borrar `.claude/settings.json` (archivo nuevo de V2-04) y deshacer a mano los hunks de V2-04 en `SKILL.md`, `CLAUDE.md`, `gameplay-qa.md` y `optimizer.md`. `scripts/autodev-gate.mjs` también es nuevo de V2-04.

**Límites (no es un sandbox):**
- Un programa que lanza otro programa sin texto visible en la orden (un script `.mjs` del repo que borra cosas, `npm run <x>` con un script destructivo, un binario cualquiera) no se analiza.
- Los intérpretes solo se miran por patrones (`rmSync`, `writeFileSync`…).
- Las herramientas MCP que escriben archivos no pasan por este hook.
- Lo que haga el usuario en su propia terminal no pasa por Claude Code.
- `git clean -n` también se deniega, porque el contrato prohíbe `git clean` sin excepciones.
- **Modo automático interactivo (V2-07, observado).** Un `ask` del hook o de los permisos solo frena de verdad cuando decide una persona o cuando no hay quien decida: en `claude -p` cuenta como denegado. En una sesión interactiva en modo automático lo resuelve el clasificador. En V2-07, `node scripts/autodev-run.mjs --selftest; echo exit=$?` se ejecutó sin preguntar, aunque el hook ya devolvía `ask` por check encadenado. Allí, todo lo que es `ask` (check encadenado, techo de builders, rutas protegidas, git que cambia el repo) es un aviso, no una barrera. Solo `deny` se mantiene en todos los modos. Para que una regla sea firme en ese modo tiene que ser `deny`; si no, hay que usar el modo por defecto, o `claude -p` vía `scripts/autodev-run.mjs`.
- **Cierre (V2-07).** Un PASS que no cumple `closure()` (`scripts/autodev-run.mjs`) se registra como BLOCKED. Esto solo actúa en las ejecuciones lanzadas con `scripts/autodev-run.mjs`. En un `/autodev` interactivo, el cierre sigue dependiendo del texto de `SKILL.md` y del Gate.

## AGENT-V2-05 — QA jugable determinista (2026-11-26)

**Decisión del usuario: no se instala Playwright.** El repo ya tenía su propio arnés E2E sin dependencias (`scripts/qa`: Chrome por CDP con perfil temporal, entradas reales en `pilot.mjs` y escenarios `run-qa03`/`run-qa08`). `scripts/qa/e2e.mjs` lo unifica con `npm run test:e2e`, sin tocar dependencias ni el lockfile. `test:regression` (ticket 87) sigue igual: comprueba tipos, checks y build. `test:e2e` cubre lo que solo se ve jugando, lo que antes era el «humo manual» que imprimía `scripts/regression.ts`.

**Cómo funciona:**
- Vite propio (puerto `--port` o `E2E_PORT`, 5196 por defecto) y Chrome headless con un perfil temporal nuevo en cada caso. La partida real nunca se toca.
- Entradas reales: teclas y toques mantenidos y clics con CDP.
- `window.lifesim`, que solo existe en desarrollo (`src/main.ts`, `import.meta.env.DEV`), se usa únicamente para el fixture (sitio, tile y hora) y para leer el estado. No hay ningún puente nuevo y nada llega a producción.
- Esperas por condición, nunca fijas: el bloqueo de elección del menú (`PICK_LOCK_MS`), el tren en `BOARDING`, los cambios de sitio.
- Si un caso falla deja captura, `console.json` y `trace.json` en `.autodev/e2e/`, que ya estaba en `.gitignore`, así que no hubo que cambiarlo.
- Salida: 0 todo PASS, 1 FAIL, 2 BLOCKED o fallo del arnés.

**Cobertura real:** se lista con `npm run test:e2e -- --list`.
- **PASS con evidencia:**
  - `boot-move`: sin entrada Δ=0; con D, Δx≈46 px.
  - `collision`: avanza 72 px, y en los 800 ms finales Δx=0.
  - `save`: tras F5 y Continuar, mismo sitio, día, hora (±1), dinero y posición.
  - `mobile`: 390×844 táctil; joystick y E alcanzables y sin HUD encima; sin dedo Δ=0; con dedo Δx=18.
  - `visual`: `pixelArt: true`, `antialias: false`, `image-rendering: pixelated`, y capturas con zoom cercano y lejano.
  - `metro`: calle → estación con E. Sin tarjeta, no sube. Tarjeta €12,50 con €10. Viaje: **−€2 exactos y +15 min exactos** en el salto de Vallesco a Ribera. Salida a la calle de Ribera. Estable 3 de 3.
- **FAIL intermitente (defecto real del juego, no del test):** `npc-tracks` (reutiliza `qa03-metro-tracks.js` con 3 ciclos). De 2 ejecuciones, 1 PASS y 1 FAIL; en el FAIL, un pasajero pisa la vía en BOARDING. Ver R-01 en el registro. La suite sale con 1, como debe.
- **Estabilidad de `metro`:** a veces hace falta un segundo intento para entrar desde la calle o para coger el tren (el tren se va). Pasa siempre en el segundo, y los dos intentos quedan anotados como evidencia.
- **BLOCKED, falta escribir el escenario (la mecánica existe):** `bike` (V2-05-BIKE) y `shift` (V2-05-SHIFT). No se inventa ningún resultado.
- **Control negativo:** `npm run test:e2e -- --negative` → FAIL y exit 1, con captura.

**Hallazgos del proceso:** ninguno es un defecto del juego.
- El reloj marcó 17 min en vez de 15 porque el reloj de juego corre mientras llega el tren. Medido en el salto de sitio, son 15 exactos.
- Un clic en un menú recién abierto se ignora durante 300 ms (`PICK_LOCK_MS`), y es a propósito.
- Los portales de la boca del metro y de la salida se activan con E, no andando.
- En headless (swiftshader), una pulsación de 90 ms puede caer entre dos fotogramas; el arnés usa 180 ms.

**Límites:**
- La revisión estética de las capturas es MANUAL: no hay ninguna baseline aprobada y ninguna se aprueba automáticamente.
- Swiftshader no mide el rendimiento real.
- El fixture usa teletransporte de desarrollo para colocar al jugador (no prueba el trayecto entre portales).
- Sin Chrome, todo queda NO VERIFICADO.

## AGENT-V2-06 — observabilidad y comparación (2026-11-26)

**Reutiliza OBS-01 sin crear un segundo logger ni un segundo dashboard.** El logger sigue siendo `scripts/autodev-run.mjs`, que escribe `.autodev/runs.jsonl`, y el dashboard sigue siendo `scripts/autodev-dashboard.mjs`, que escribe `.autodev/dashboard.html` o un resumen en la terminal. Todo es local y lo ignora la regla `.autodev/` de `.gitignore`, que ya existía (comprobado con `git check-ignore`; no hubo que tocar `.gitignore`). No hay telemetría externa.

**Origen de los datos.** Lo **medido** sale del `stream-json` de Claude Code: duración, fases, agentes, `modelUsage` (modelos usados), tokens, `total_cost_usd` (coste API estimado, que no es lo que cuesta la suscripción), denegaciones de permisos y comandos de prueba. Lo **declarado** sale de la línea `autodev:` (resultado, modo, `origen=`, correcciones) y del frontmatter (modelo declarado). La **evidencia** sale de `.autodev/gate/<run_id>.json` (criterios, evidencias, `lastCheck`), enlazada porque el runner pasa `AUTODEV_RUN_ID` al orquestador. Las **regresiones** son manuales y se etiquetan (`source: 'manual'`, `confirmed`). Lo que no está disponible queda `null`: el coste real de la suscripción, los límites del plan y la complejidad más allá del modo y el origen. No se guardan prompts, respuestas, secretos, rutas personales ni partidas; `sanitize()` lo cubre y el selftest lo comprueba.

**Schema 2:** se añaden `kind` (`real` o `dry-run`), `ticket` (p. ej. `QA-09`, sacado del objetivo), `origin` (`auto` o `explícito`) y `regressions[]`. Los registros con schema 1 se completan al leerlos (`normalize`), sin reescribirlos. Los fixtures sintéticos del selftest van a `.autodev/selftest-<pid>.jsonl`, que se borra al acabar, y nunca entran en `runs.jsonl`.

**Fórmulas** (`metrics()`; el HTML y `--summary` usan las mismas):
- **A la primera** = PASS con 0 correcciones / (PASS + FAIL). Quedan fuera los BLOCKED, las interrumpidas, las que siguen sin terminar y los dry-run; las exclusiones se muestran.
- **Duración**: la mediana. **Correcciones**: la media.
- **Regresiones** = PASS con una regresión **confirmada** vinculada / PASS cuya ventana de 7 días ya ha pasado. Las PASS más recientes se cuentan aparte, para que se vea la madurez de la ventana.
- **Tokens**: solo los medidos, con su cobertura (medidas / terminadas).
- **Gate**: criterios con evidencia de salida 0 / criterios definidos, y número de ejecuciones con cambios fuera de alcance.
- Se agrupa por modo, por modo · origen y por los modelos medidos. Con N < 5 aparece «muestra pequeña: no comparar».
- No se usa el número de llamadas a herramientas, ni los tokens, como medida de calidad.

**Comandos:**
- Consultar: `node scripts/autodev-dashboard.mjs --summary`, o sin `--summary` para generar el HTML.
- Ejecutar instrumentado: `node scripts/autodev-run.mjs "<args de /autodev>" -- <flags de claude>`.
- Mantenimiento: `node scripts/autodev-run.mjs --recover` marca como interrumpidas las ejecuciones que siguen en `running` tras 6 h. `--link-regression <run_id> "<qué se rompió>" [--confirmed]` vincula una regresión.
- Pruebas del propio sistema: `node scripts/autodev-run.mjs --selftest` (saneamiento, upsert sin duplicados, línea corrupta, clasificación, exclusiones, ventana, Gate, recuperación).

**Cómo detectar que un cambio empeora la calidad.** Compara el `--summary` antes y después, a igual modo y origen y con N ≥ 5 por grupo. Son señales de empeoramiento:
- baja «a la primera»;
- sube la media de correcciones;
- aparecen regresiones confirmadas en PASS ya maduras;
- baja el porcentaje de criterios con evidencia;
- aparecen ejecuciones con cambios fuera de alcance.

Con N < 5, no se concluye nada.

**Protocolo para comparar modelos** (no se ha ejecutado de forma masiva; los datos actuales no bastan):
1. Baseline con la configuración actual (`SKILL.md` § modelos).
2. Al menos 5 tareas **equivalentes** por configuración: mismo modo, mismo origen y tipo de cambio parecido. Se recogen en el trabajo normal, sin lanzar tandas a propósito.
3. Antes de cada ejecución se apunta la configuración en el objetivo (p. ej. `[cfg=builder-sonnet]`), para poder agrupar después.
4. Se comparan con las mismas fórmulas. Solo se cambia el modelo si la diferencia se mantiene con N ≥ 5 en cada lado y sin peor tasa de regresiones.

Hoy hay 1 ejecución real evaluable más la de V2-06: insuficiente.

**Ejecución real de verificación:** `v206-diag`, con `node scripts/autodev-run.mjs --run-id=v206-diag "--mode=ECO --audit V2-06-OBS: …"` y Bash limitado a `node scripts/*` y `git status|diff`. Resultado:
- Queda registrada como PASS, ECO, `origen: explícito`, `kind: real` y `ticket: V2-06-OBS`. Modelos medidos: Opus, Sonnet y Haiku. Tokens medidos. 4,6 min. Sale en `--summary`.
- **Hallazgo 1:** sus 4 comandos de prueba quedaron **BLOCKED** y así se registraron. El orquestador usó `npx tsx …`, comandos compuestos y redirecciones a `.autodev/`, cuando el proyecto ejecuta `node scripts/check-*.ts` directamente. Esos comandos no estaban permitidos en esa ejecución, o el hook pidió autorización. El PASS de ese diagnóstico se apoyó en la lectura del código, no en ejecutar checks.
- **Hallazgo 2:** al ser un diagnóstico no hay builder, así que tampoco hay baseline del Gate, y la columna Gate sale «sin registro». Es lo esperado: el Gate se aplica a las implementaciones.

**Agent Teams:** fuera de alcance y no se activa. Solo tendría sentido como piloto futuro si hubiera tareas paralelizables sin escrituras compartidas (p. ej. especialistas de solo lectura en zonas distintas). Hoy `SKILL.md` §2 permite especialistas en paralelo si como mucho uno usa el navegador y nunca durante el builder, y mantiene un solo builder.

## Registro de hallazgos

Formato: hallazgo · dónde (`ruta:símbolo`) · prueba (comando→resultado) · SHA y fecha · alcance · invalida si. Una entrada caducada se marca `OBSOLETA (fecha)`; no se borra. Sin código, secretos, historial de chat ni rutas privadas.

**H-001 · Persistencia de bicis: la integración con el guardado no tiene check** (gameplay-qa, persistencia)
- Hallazgo: `parseBikes` se prueba solo, con ida y vuelta por JSON (`scripts/check-bici.ts:196`, `:280`). Ningún check de guardado menciona `bikes`: ni `check-save-torture`, ni `check-persistence`, ni `check-save-slots`, ni `check-title-save` (grep, 0 coincidencias). La ruta real `src/systems/SaveSystem.ts:432` (`bikes: parseBikes(s.bikes)`) no tiene ninguna prueba de partida completa.
- Prueba: `node scripts/check-bici.ts` → exit 0, «check-bici: OK».
- SHA `1b148e4` · 2026-11-26 · alcance: `src/systems/SaveSystem.ts`, `src/systems/Cycling.ts:parseBikes` y los cuatro checks de guardado.
- Invalida si: cambian `SaveSystem.ts:parseState`/`bikes` o `Cycling.ts:parseBikes`, o algún check de guardado empieza a mencionar `bikes`.
- Estado: **observado**. Lo que se infiere, no verificado: una rotura del cableado de `bikes` en `SaveSystem` no la detectaría ningún check. Pendiente: probarlo en el navegador (montar o aparcar una bici, recargar y recuperar la partida).

**H-002 · `check-sidewalks` falla en la base y corta `npm run check`** (V2-07 prueba C; reproducido en `vid-12-guia`)
- Hallazgo: un poste cierra un pasillo de un tile en `decathlon-tienda`. `npm run check` se para ahí y no ejecuta los comandos que vienen detrás, así que el Gate DEEP, que pide la cadena completa, no puede dar PASS.
- Dónde: `scripts/check-sidewalks.ts:26`. Datos: `src/data/locations.ts` (props de `decathlon-tienda`).
- Prueba: `node scripts/check-sidewalks.ts` → exit 1, «decathlon-tienda: stanchion en 26,6» (en `b7e694d` y en `1b148e4` con el árbol de trabajo). Los comandos posteriores de la cadena, ejecutados uno a uno en la prueba C, salen con exit 0.
- 2026-11-26 · alcance: solo datos (gameplay): necesita su propio ticket, no se corrige aquí.
- Invalida si: cambian los props de `decathlon-tienda`, `solidMask` o `PropDef.post`.
- Estado: **corregido (2026-11-26)** en `vid-12-guia`: `src/data/decathlon.ts`, poste de (26,6) a (20,6), sin tocar el check. Verificado: `check-sidewalks` exit 0; `npm run check` entero exit 0 (2826 líneas, run v207-C3); en el navegador, las 11 cabinas alcanzables (run qa10-a3). Ticket: **`QA-10.md`**.

**L-01 · Perfil de Chrome del MCP de DevTools bloqueado: los especialistas no pueden usar el navegador** (V2-07 prueba C)
- Hallazgo: `gameplay-qa`/`visual-qa` devuelven BLOCKED porque el MCP no puede abrir su Chrome. Su perfil está en uso.
- Prueba: `~/.cache/chrome-devtools-mcp/chrome-profile/lockfile` existe y hay 8 procesos `chrome.exe` con `chrome-devtools-mcp` en la línea de órdenes (2026-11-26, una única comprobación).
- No se cerraron esos procesos: pueden ser de otra sesión del usuario, y matarlos no estaba autorizado. Tampoco se abrió otro ciclo de investigación.
- Cómo verificarlo: cierra las sesiones de Claude Code o los Chrome que usan ese perfil y repite gameplay-qa de QA-09 (tirón de 300 ms, y ≥ 80 en cada `worldstep`). El E2E (`npm run test:e2e`) no se ve afectado: usa su propio perfil temporal.
- Estado: **OBSOLETA (2026-11-26)**. La causa era el propio MCP de la sesión interactiva; al cerrarlo (con autorización), los especialistas de la run v207-C3 usaron Chrome. Si vuelve: cerrar el MCP de chrome-devtools de la sesión principal antes de lanzar `claude -p`.

**H-003 · Parche de QA-09 en `Walker.step`: arregla la vía pero rompe la entrada al metro. NO INTEGRAR** (V2-07 prueba C, run v207-C3)
- Hallazgo: el parche (`.autodev/v207-evidence/C3/walker-qa09-c3.patch`) cumple A1–A5 de QA-09 (0 pasajeros en la vía en 20 ciclos; ≥ 92 en cada `worldstep` con tirones de 300 ms), pero provoca H-004.
- SHA base `3257f41` · 2026-11-26 · alcance: `src/entities/Walker.ts`.
- Estado: **rechazado**. QA-09 sigue abierto; hay que rehacer el arreglo sin regresión en `metro`.

**H-004 · La primera E delante de la boca del metro no entra (regresión del parche H-003)**
- Prueba: `node scripts/qa/e2e.mjs --only=metro`, 6 ejecuciones por lado. Sin parche (`1b148e4`, `src/` idéntico a `3257f41`): la primera E falla 1/6. Con parche: 6/6, y en 1 tampoco entra la segunda (caso FAIL). Probabilidad por azar < 1 %.
- Artefactos: `.autodev/v207-evidence/C3/base-metro-*.log`, `C3/base-e2e/` (sin parche) y `C3/e2e/` (con parche).
- Causa: **no investigada** (fuera del alcance de V2-07). En la calle no se ejecuta `Walker.step`, así que el mecanismo no es directo.
- Invalida si: cambian `Walker.ts`, el portal de la boca en los datos de la calle o el caso `metro` de `e2e.mjs`.
- Estado: **reproducido**. Necesita ticket propio junto con QA-09.

**H-005 · El caso `metro` del E2E mide a veces 16 min en vez de 15 en Vallesco→Ribera** (previo, no del parche)
- Prueba: sin parche, 2 de 6 ejecuciones de `--only=metro` fallan con «el viaje Vallesco→Ribera no suma 15 min de juego (16)»; con el parche, 1 de 4.
- Dónde: probablemente el muestreo del reloj en `scripts/qa/e2e.mjs:391` (inferencia, no verificada). No se sabe si es del test o del juego.
- Invalida si: cambian ese muestreo, `MetroSystem.ts` o la tarifa (`minutes`) del portal.
- Estado: **reproducido, intermitente**. Necesita ticket propio.
- **Explicado (2026-12-07, METRO-STAB-01).** No es el reloj: es el retraso por el tiempo que el juego ya suma al viaje (`Transit.prepareRide` + `weatherDelay`, `Weather.METRO_DELAY_PER_STOP`). La niebla añade 1 min por parada, y sale en mañanas frías y secas; el caso viajaba a las 9:00. Ahora el caso `metro` fuerza el cielo despejado (`lifesim.weather.force`, que se suelta en un finally) y anota el retraso aplicado. `check-weather` ya prueba sol 15, niebla 16 y tormenta 18. Con el árbol de METRO-STAB-01, `--only=metro` dio 3 PASS de 3, siempre con 15 min y con la primera E dentro de la estación.

**H-006 · El orquestador deja el servidor de QA en 5197 tras decir que lo detuvo** (V2-07, 3 veces)
- Prueba: tras las runs de C, C2 y C3, `vite --port 5197` seguía escuchando (en C3, PID 23944), y el informe decía «detenido». También en C3 un especialista dejó capturas `tmp-qa09-*.png` en la raíz, y por eso el Gate dio FAIL.
- Estado: **reproducido**. Pendiente de corregir en `SKILL.md` §2 o con una comprobación del Gate.

**V2-07 · cierre (2026-11-26): NOT READY.** B2 PASS; C (DEEP) BLOCKED (Gate `QA-09-2` FAIL, evaluator BLOCKED, optimizer sin salir del menú de título, visual-qa sin verificar el andén en el embarque); **prueba A (ECO) NO VERIFICADA, pendiente**. QA-10 corregido (H-002). Evidencias: `.autodev/v207-evidence/`.

**H-007 · UXN-01: primera E del metro con y sin el cambio** (2026-11-28, amplía H-004)
- Prueba: `npm run test:e2e -- --only=metro` alternado. Árbol UXN-01 (d25a122): primera E falla 4/7, caso FAIL 2/7 (1 doble E, 1 H-005). Base e3a2d88: primera E falla 1/6, caso FAIL 4/6 (todos H-005). p≈0,27: no concluyente.
- El diff de la calle sólo cambia `prompt.setVisible(comfortNow().hints==='visible')` (WorldScene), que con valores predeterminados equivale a `setVisible(true)`.
- Invalida si: cambian `Walker.ts`, el portal de la boca, el caso `metro` o `config/comfort.ts`.
- Estado: **reproducido, no atribuido**. Necesita ticket propio junto con H-004.

**H-006 · repetido en UXN-01 (2026-11-28):** tras `TaskStop` del servidor de 5197, vite siguió escuchando dos veces (PID 1804 y 17152); se cerró comprobando la línea de órdenes. Los especialistas con Chrome de DevTools agotan su límite de turnos antes de entregar: hay que darles encargos de ≤12 llamadas.

**H-008 · URB-01b: la salida por puerta a `district` reproduce H-2 (SwiftShader) y A4 lockedAtControl (GPU)** (2026-11-29, árbol sin commit sobre `1a8b688`)
- Prueba: `npm run test:e2e -- --only=doors` → exit 1, `maxTickGap` 6651 ms en la primera salida cafe→district (UXN-02.md:285 daba 5410 ms). Con `--gpu` (AMD RX 6600) `doors` y `works-save-load` → exit 1 «A4 … salir #2: la acción no estaba bloqueada al recuperar el movimiento»; ms a control 276 (265 en UXN-02.md:206).
- Ambos casos corren con la obra `tintoreros-zanja` activa en `district`; el +15–23 % de H-2 no está atribuido (perfil del `create()` con y sin obra no medido).
- Invalida si: se corrige el antidoble de A4, cambia el `create()` de `WorldScene` o `src/systems/Works.ts`.
- Estado: **reproducido, preexistente**. Bloquea B2/B3 de URB-01b; necesita el ticket del antidoble.
- Actualización 2026-11-30 (URB-01b-2, tras las correcciones 1 y 2, árbol sin commit sobre `1a8b688`): el bloqueo de llegada ya se re-arma en el primer `update()` (`WorldScene` arrivalPending/arrivedAt), y `check-cross-system` → exit 0. Aun así, `npm run test:e2e -- --only=doors --gpu` → exit 1: en 81 transiciones hay 1 recruce cafe→district→cafe (`hops` 2, `dialogue` false, `maxTickGap` 730 ms, p95 a control 930 ms). Con `doors-mobile --gpu` sale la misma firma en el cruce #22 (`tReady` 71665 > `readyAt` 71360). La segunda acción se procesa cuando el bloqueo de 450 ms ya ha vencido. No se sabe si el fallo es del juego o del arnés (latencia CDP).
- Actualización 2026-12-02 (OPEN-01B C4b1, árbol sin commit sobre `d83d944`): `create()` de `WorldScene` cambia (asigna `lastExterior`) y `go()` pasa por `cityExit` (O(1); con `lastExterior` 'district' devuelve el destino tal cual). `npm run test:e2e -- --only=doors` → exit 1 dos veces, misma firma: «esperando control en district: tiempo agotado» en la salida cafe→district con SwiftShader, `maxTickGap` 5864 y 5947 ms (dentro del rango 5410–6651 ms de antes). Se mantiene como **preexistente**; `boot-move` y `save` PASS.
- A12 (hijos de la escena distintos entre el primer cruce y el último): `difTipos` solo trae tráfico, peatones, terraza, bocadillos, ramas al viento y semáforos, y cambia en los dos sentidos. Es **contenido dinámico, no una fuga**. Con igualdad estricta, A12 seguirá fallando de forma intermitente; corregir esa aserción necesita revisión independiente.
- Guía VID-12: «Tus primeros días» paraba el reloj y volvía a salir mientras `agenda.tour==='new'`. El arnés ahora elige la opción con la tecla real 2 (`e2e.mjs:dismissGuide`). Con eso `works-save-load` pasa s0 y s1, pero falla s2: tras volver por `restaurant`, a las 12:50 no hay vallas. Falta comprobar en `Works.ts` y en `data/works.ts` si la obra ya había terminado a esa hora.
- Siguiente: ticket URB-01c. Medir el instante real de la segunda pulsación frente a `readyAt` y perfilar el `create()` de district con y sin obra (optimizer).

**V2-08 · Optimización de /autodev y primera medición** (2026-11-30)
- Cambios: builder con Bash limitado por `agent-guard` (build, `check-*`, `run-checks.mjs`, e2e `--only`) y 3 rondas internas; `maxTurns` planner 20, builder 40, evaluator 16, especialistas 30; `scripts/run-checks.mjs` (H-010); `autodev-gate baseline --extend` y `.md` fuera de la frescura de evidencia; SKILL.md: presupuesto de reloj (ECO 15/BALANCED 45/DEEP 120 min), e2e base antes del builder, evaluator una vez por ciclo, archivos previsibles en el plan, >6 criterios → partir.
- Las definiciones de agentes se congelan por sesión: la reanudación se lanzó con `node scripts/autodev-run.mjs --run-id=URB-01b-2-v208 … -- --permission-mode acceptEdits` (sesión nueva). `claude -p --agent lifesim-builder` confirma Bash.
- Medido (`.autodev/runs.jsonl`, URB-01b-2-v208): 21,0 min de reloj (presupuesto 45), 0 intervenciones humanas, builder 9,1 min con 1 reanudación y 7 pruebas propias, evaluator 0,7 min, corrección 2/2 → FAIL con diagnóstico (H-008). Referencia previa en sesión interactiva: el ciclo equivalente de URB-01b-2 (builder → pruebas del orquestador → 2 rondas de evaluator) llevó ~25 min con 3 relevos manuales; URB-01b completo, ~65 min con 5 intervenciones.
- Límite: una sola medición y un resultado FAIL; el ahorro se atribuye sobre todo a que el builder prueba y corrige sin relevo. Volver a medir en el próximo ticket con resultado PASS.

**H-009 · La E delante de la puerta de Casa Tomás abre la máquina expendedora** (gameplay-qa, URB-01b)
- Prueba: `teleport('district',{tx:29,ty:18},'up')`, jugador en (29.5,18.16), E (keyCode 69) → menú «Máquina expendedora», no la puerta (`src/data/vallesco.ts:152`). Servidor QA 5197, GPU.
- Invalida si: cambian los props o interactables junto a `restaurant-door`.
- Estado: **observado** (un intento). No se sabe si es un solape de colocación o el tile de prueba equivocado.
- **Corregido (2026-12-07, INTERACT-01).** Causa: `Interaction.pickTarget` filtraba por `range` (26 px desde 8 px sobre los pies) antes de la regla «puerta o caja delante gana». Pegado al borde de atrás de la casilla, la puerta del tile de delante quedaba fuera y la E elegía lo de la espalda (aquí la máquina) o nada (puerta del súper). Ahora una puerta, una caja o quien atiende en el tile de delante siempre se considera. Lo prueba `check-interaction` § H-009 en todas las puertas y cajas de todos los mapas (sin el arreglo: exit 1, «district: en (6,18) mirando down a portal:super-door, la E elige nada»).

**H-010 · `npm run check` se cuelga tras el primer comando; la cadena directa pasa** (2026-11-29, confirma la memoria del proyecto)
- Prueba: `npm run check` en segundo plano: 31 líneas en ~25 min, parado en `check-regression`; `node scripts/check-regression.ts` suelto → exit 0. Cadena de `scripts.check` ejecutada comando a comando en un proceso node → «CADENA OK 169/169», 2824 líneas.
- Invalida si: cambia el entorno de npm/Node de la máquina o la cadena `scripts.check`.
- Estado: **reproducido**. Usar la cadena directa como evidencia de `npm run check`.

**H-011 · `witness-approach`: la fase «cortar» depende de que el robo dure lo bastante** (2026-12-02, WORLD-01)
- Prueba: `npm run test:e2e -- --only=witness-approach`, 3 ejecuciones. Con la vista de cámara de `StreetLife` (WORLD-01): 1 FAIL (8/8 «el robo acabó antes de la acción») y 1 PASS (7 de 8 intentos acabaron así). Sin ella (A/B temporal, `view = null`): PASS en el 5.º intento (4 de 5 acabaron así). Hubo un FAIL previo con otra pestaña del juego abierta compitiendo por CPU (también `boot-move` con Δx 7,6 px), que se descarta.
- Invalida si: cambian `scripts/qa/e2e.mjs` (`robberyAt`, `openAndWarn`), `Pickpocket.ts` o `STREET_PICKPOCKET`.
- Estado: **observado, intermitente con y sin el cambio**. No es una regresión de WORLD-01; el escenario necesita más de 8 intentos o un robo que no termine solo.

**H-012 · TRAFFIC-CLEAR-01 (ticket abierto): con 1 s de rojo total, un autobús que entra en ámbar puede seguir en el paso al ponerse el verde peatonal** (2026-12-05, VEH-HIT-01)
- Hallazgo: un autobús (100 px a ~35 px/s) necesita ~3 s para despejar el paso; `src/systems/Signals.ts:PHASES` deja 1 s de rojo total tras el ámbar. Quien sale en el primer segundo de verde puede ser golpeado de costado.
- Prueba: `scripts/check-vehicle-hit.ts` A9 con el peatón que sale en verde sin mirar → 1 atropello (ms=246000, walk con 5,5 s, vehículo de 100 px). Con 3 s de rojo total (verde de coches 11→9 s) pasa, pero rompe el e2e `work-tasks` (H-014): se revirtió.
- Alcance: `Signals.ts:PHASES`, que leen `Characters`, `StreetLife`, `Traffic` y `SignalView`. Mientras tanto, A9 usa un peatón que espera a que el paso quede libre.
- Invalida si: cambian `PHASES` o la cesión de `Traffic.drive`, o los peatones del juego miran el paso antes de cruzar.
- Estado: **abierto**. Necesita ticket propio: rojo total ≥ 3 s sin romper `work-tasks`, o peatones que esperan a que el paso quede libre.
- **Corregido (2026-12-07, TRAFFIC-STAB-01)** sin tocar `PHASES`. En ámbar, el vehículo pegado a la línea solo sigue si a su velocidad despeja el paso, con toda su longitud, antes de que acaben el ámbar y el rojo total (`Traffic.stopLineAt`, `ALL_RED_MS` leído de `PHASES`). Si no, frena. Prueba nueva: A10 en `check-vehicle-hit.ts`, con un peatón que sale sin mirar a las 3:00, 8:00, 13:00 y 23:00. Antes del arreglo daba exit 1 («cuerpo en el paso con 'walk'», `compacto-deportivo`); después, exit 0. `work-tasks` PASS. A9 conserva su peatón prudente. Queda NO VERIFICADA en el navegador la frenada en ámbar.

**H-015 · TRAFFIC-POP-01 (abierto): al cargar, `Traffic.populate` puede dejar un vehículo encima de un paso de peatones con el verde peatonal** (2026-12-07, TRAFFIC-STAB-01)
- Hallazgo: `populate` reparte los vehículos por todo el ancho (`x = (k + 0.5) / n · ancho`) sin mirar los `SignalDef`. A las 13:00, un peatón que sale sin mirar fue atropellado en ms=496 (taxi, SUV, camión o bus entre x 879 y 928, con el paso entre 832 y 880).
- Prueba: A10 de `check-vehicle-hit.ts` excluye el primer `CYCLE_MS` (variable `warm`) por este motivo.
- Invalida si: `populate` evita el hueco de cada paso (`tx` a `tx+w`) o se quita `warm` de A10 y la prueba sigue pasando. Al corregirlo, quitar `warm`.
- **Corregido (2026-12-07, TRAFFIC-STAB-01, corrección 1/1).** `Traffic.spawn`, al repartir (`!atEdge`), coloca justo antes de su línea de detención al vehículo que cae encima de un paso (de `signals` o de `shut`) en su carril. Si moverlo lo saca del mapa o no cabe en la cola, no sale. Se ha quitado `warm` de A10: antes del arreglo daba exit 1 «A10 (780): 1 atropellos… ms=0 taxi x=879.3 paso=832-880»; después, exit 0. Límite: con dos pasos a menos de un vehículo de distancia, el que se mueve podría quedar encima del otro. No ocurre con los datos actuales.

**H-013 · e2e `street-fight` falla en la base: la E delante de la persona de la libreta no abre nada** (2026-12-05)
- Prueba: `node scripts/qa/e2e.mjs --only=street-fight` → FAIL «sin el menú del organizador» en `ba88d61` (worktree limpio) y en el árbol de trabajo; objetivo `npc:La persona de la libreta`, consola sin errores, ~14 fps.
- Estado: **reproducido, preexistente**, sin investigar.
- Actualización 2026-12-07 (INTERACT-01): había además un fallo del escenario, no del juego. `setClock` salta días, el hambre baja y desde HEALTH-01 no se pelea con hambre («Tienes demasiada hambre para esto»). El fixture ahora deja al jugador comido (`st.eat`). `street-fight-mobile` → PASS completo (inscripción, combate, guardia y retirada). `street-fight` con teclado → FAIL 2 de 3 con la firma original: objetivo `npc:La persona de la libreta`, sin bloqueo (`readyAt` pasado, `busy` false, `story` 0) y sin diálogo, a unos 11 fps. Phaser borra `_justDown` al soltar la tecla (e2e.mjs:910). Causa sin atribuir: falta trazar en qué fotograma se lee la E.
- **Corregido (2026-12-07, INTERACT-01b).** Causa medida con trazas en la página: la E bajó en t=43732 y subió en t=44137, y la primera lectura de `pressedAny(['interact'])` fue en t=44406. Un parón del bucle de más de 670 ms tapó la pulsación entera; Phaser procesó la bajada y la subida en el mismo fotograma, `Key.onUp` borró `_justDown` y la E se perdió. Al llamar a `interact()` directamente se abría el menú exacto. Arreglo: `pressedAny` también cuenta la pulsación completa que empezó desde el fotograma anterior y no se había leído (`PlayerInput.freshKeyPress`, `WorldScene.keyPressed`). Una pulsación vieja no se guarda y mantener la tecla no repite. `street-fight` con teclado: 4 FAIL seguidos antes y 2 PASS de 2 después. `check-interaction` § 5 lo prueba sin navegador.
- Aparte: el caso e2e `metro` falla en el fixture («la calle de inicio no tiene portal a vallesco-station»): desde ONBOARD-01 la partida nueva no empieza en Vallesco. Lo tiene que arreglar un ticket del arnés. **Corregido en METRO-STAB-01:** el portal se busca en `district` a partir de los datos.

**H-014 · e2e `work-tasks` falla con 3 s de rojo total en `Signals.ts`** (2026-12-05)
- Prueba: base `ba88d61` + `Traffic.ts`/`VehicleHit.ts` → PASS; además `Signals.ts` (verde 9 s, rojo total 3 s) → FAIL «en 8 intentos no se encuentra un cliente al que atender», 4 de 4. Con trazas: turno abierto y en la tienda, pero sin objetivo delante al pulsar E. Descartado: salud, carga de CPU, cliente andando y pulsación de 400 ms.
- Causa: **no encontrada**. El cambio de `Signals.ts` se revirtió por decisión del usuario.
- Invalida si: cambian `PHASES` o el bucle del cliente de running en `e2e.mjs`.
- 2026-12-07 (WORK-STAB-01): la misma firma aparece **sin** tocar `Signals.ts`, de forma intermitente. Sobre el mismo árbol, una ejecución dio FAIL («en 8 intentos no se encuentra un cliente al que atender») y la siguiente PASS (91,8 s). Antes, en TRAFFIC-STAB-01, 2 de 2 PASS. El árbol solo añadía el vencimiento del reparto en `main.ts`, que no actúa sin un encargo activo. Por tanto, la causa de H-014 no es sólo `PHASES`: el cliente de running en SwiftShader tarda a veces más que los 8 intentos.

**H-016 · PERF-01: auditoría de rendimiento con medición; el único cuello demostrable es la luz del atardecer** (2026-12-08, base `eec7742`)
- Protocolo (repetible): servidor QA 5197, Chrome del usuario en contexto aislado, 1280×720, calidad high, pestaña al frente. Partida nueva; 12 s por escenario con muestreo de `requestAnimationFrame`, `lifesim.perf()` y el tiempo de `update`/`tick`/`step` de cada sistema de la escena envuelto en el momento. S1 calle 18:00 · S2 calle 12:00 · S3 `decathlon-tienda` 18:00 · S4 casa 21:00, a 1x y con la CPU a 4x (emulación de DevTools, como aproximación a un móvil modesto). Fugas: 6 idas y vueltas calle↔Decathlon con una instantánea de objetos, displayList, updateList, timers, tweens, escuchas de Phaser y DOM, texturas, sonidos y heap.
- Base a 1x: los cuatro a 60 fps, p95 ≤ 17 ms, 0 frames > 33 ms y presupuestos (`config/budgets.ts`) sin exceder. Fugas: todo plano salvo texturas (+8 por vuelta), que son la caché HD `person-fine:*` con LRU de 24 MB (`world/TextureFactory.ts:FINE_CACHE_MB`), así que está acotada y no es fuga. Heap de 265–370 MB, ruidoso por el GC; sin heap snapshot no se atribuye nada.
- Base a 4x: S1 48,3 fps, 49 frames > 33 ms, p99 66,6, máx. 100 ms. `Lighting.update` costaba 23 ms por llamada (46 ms/s): `relight` 8,3 ms + `paintLightmap` 16,5 ms, con 613 ventanas y 306 luces. Cada minuto de juego al atardecer se volvían a hornear las ventanas aunque no hubieran cambiado. S2 54,7 fps y 23 frames > 33 ms; S3 60 fps (0); S4 59,6 fps (1).
- Arreglo: `src/world/Lighting.ts:update` sólo rehace `relight` cuando cambian casas encendidas, locales abiertos, noche o lluvia. El mapa de luz sigue el cielo cada minuto como antes, sin perder calidad.
- Después, a 4x: S1 `Lighting.update` 17,9 ms por llamada (35,8 ms/s), 43 frames > 33 ms, p99 50,1, máx. 66,8 ms. S2 6 frames > 33 ms; S3 0; S4 0 (60 fps). En 20 minutos de atardecer, `relight` 2 veces (cambios de casas) y `paintLightmap` 18. Captura nocturna correcta.
- Límites: una pasada por escenario (ruido de la máquina); el throttling de CPU no es un móvil real (la GPU no se emula); sin traza de DevTools con árbol de llamadas. Lo que queda al atardecer es `paintLightmap` (16,5 ms a 4x) y los picos de `street.update` (hasta 35–50 ms a 4x, aislados): no se tocan sin una traza que lo atribuya y sin bajar la calidad.
- Invalida si: cambian `Lighting.update`/`relight`/`paintLightmap`, `config/budgets.ts` o la población de la calle.

**H-017 · INTEG-01: validación de integración tras los tickets de estabilización; sin P0 ni P1** (2026-12-08, base `0cc48b0`)
- Automático:
  - `node scripts/run-checks.mjs` → OK 178/178 (324 s).
  - e2e con SwiftShader (`--only=boot-move,needs,metro,bus,work-tasks,doors,sara-tarde,save,works-save-load,mobile,needs-mobile,work-tasks-mobile,sara-tarde-mobile,doors-mobile`) → 10 PASS, 4 FAIL (`save`, `works-save-load`, `doors`, `doors-mobile`).
  - Los 4 con `--gpu` (RX 6600) → 4 FAIL.
  - Ejecución: `.autodev/e2e/2026-12-08T03-55-58-966Z/` y `…04-09-39-192Z/`.
- Recorrido encadenado (sonda de navegador, no versionada; perfil aislado):
  - Una sola partida, 9 paradas por día: casa 7:00 → calle → andén de Vallesco → Decathlon 9:50 y 14:00 → Pausa → Bar Ribera → calle 23:30 → casa.
  - Tres días: despejado en escritorio con calidad high; tormenta; 390×844 táctil con calidad low.
  - Invariantes tras cada parada, 0 incumplidas: valores finitos en rango; llegada al sitio pedido; sin menú, diálogo ni reloj parados al llegar; una tecla mueve al jugador; personajes con nombre visibles en el mismo sitio que `lifesim.world.now()`; 0 errores de JS.
  - Pausa → Guardar → recarga → Continuar → día, hora, sitio, dinero, hambre, salud, inventario y trabajo idénticos.
- Clasificación (ninguno lo han introducido los tickets de estabilización; firmas iguales a las de antes):
  - **P2** · recruce `cafe→district→cafe` en 1 de 81 transiciones (`doors --gpu`) y en la 21.ª (`doors-mobile --gpu`). Misma firma que H-008 (2026-11-30: 81 transiciones, 1 recruce). Sigue abierto si es del juego o de la latencia de CDP.
  - **P3** · con SwiftShader, la llegada a `district` tarda `maxTickGap` ~5,6 s y supera los 5 s de control (H-008: 5,4–6,7 s). Con GPU, 676 ms.
  - **P3** · `works-save-load --gpu`: «esperando la obra cerrada con sus vallas». Es el s2 pendiente de H-008; causa sin atribuir.
  - **P3** · `save`: «hora distinta» +2 y +4 min con tolerancia ±1. El juego guarda la hora más reciente, que es lo correcto; la prueba depende del tiempo real entre la lectura, F5 y Continuar (el reloj va a ~2 min de juego por segundo). Su historial pasa siempre en el límite (+1).
  - **P3 / diseño** · la energía no baja con el paso del tiempo, sólo con acciones (con hambre 0 baja la salud). Ya era así antes (HEALTH-02).
- Manual, NO VERIFICADO: una partida jugada a mano de principio a fin con un solo jugador; las cuatro FAIL en un móvil real; la estética de las capturas.
- Invalida si: cambian el antidoble de llegada de `WorldScene`, `Works.ts`, el reloj o el caso `save` de `e2e.mjs`.

**H-018 · CHAIN-01: tres cadenas causales; se conectan dos enlaces que faltaban y la tercera ya estaba completa** (2026-12-08, base `b0a4133`, /autodev BALANCED)
- **C3 · plan → asistencia o plantón → respuesta → reconciliación: COMPLETA, sin cambios.**
  - El plantón lo aplica `Story.dayStart`/`missPlan`: confianza, ánimo, flag `*_conflict` y evento `planton`.
  - La respuesta: `Consequences` (aviso `planton` en «Gente», caduca a los 10 días) y las líneas de conflicto de cada historia.
  - La recuperación: beats `reconciliar`/`arreglo-pasar` en `data/*Story.ts`.
  - La lluvia cancela sin culpa.
  - El guardado lo cubre `check-consequences` (perdón → reparando, venir → resuelta, caducidad, ida y vuelta).
- **C1 · descanso → turno → evaluación: faltaba energía → rendimiento** (antes sólo existía la puerta `minEnergy`).
  - Ahora `Jobs.work(..., energy?)` resta 1 al turno si se ficha con energía por debajo de `TIRED_BELOW` = 50 (y por encima de `minEnergy`), y el encargado dice una línea de cansancio.
  - El sueldo no cambia, así que no se duplica con `Health.healthModifiers` ni con `Wellbeing.bonusAfterTension`.
  - El turno con tareas guarda `open.energy` opcional (`parseOpen` tolerante; sin bump de guardado).
  - Lo que sigue: turno bueno, racha, ascenso y consecuencia `work` (ya existían).
  - Coste de oportunidad: gastar energía el mismo día antes de fichar, por ejemplo con una pelea o un turno suelto.
  - Recuperación: dormir o comer antes, o compensar con una buena elección (+1).
- **C2 · gasto/ahorro → obligación o proyecto → alternativa: faltaba que el proyecto de la bici viera la deuda de la casa.**
  - Ahora `LifeProjects.deriveProgress`/`projectView` usan el dinero libre (money − `Household.owed`, igual que `goalView.free`; nunca negativo).
  - Con deuda, la pista nombra lo que se debe y propone pagar antes en Cuentas. La compra no se bloquea.
  - `Phone` (Proyectos) le pasa `owed`.
- Pruebas: pares de escenarios con el mismo estado y la misma semilla que sólo cambian en la decisión, más guardar/cargar y el resultado.
  - `check-jobs` (bloque CHAIN-01a), con energía 90 frente a 30:
    - nota del turno: bueno frente a no bueno;
    - sueldo idéntico;
    - la elección +1 cuenta como turno bueno incluso cansado;
    - en el umbral exacto no se resta;
    - sin energía, el resultado es idéntico al anterior;
    - ida y vuelta de `open.energy`, y un guardado antiguo sin ese campo carga igual.
  - `check-life-projects` (bloque 11): el mismo dinero con y sin deuda; la cifra coincide con `goalView.free`; deuda mayor que el dinero → 0; sin deuda, idéntico.
  - Mutaciones de los builders: quitar el −1 → `check-jobs` exit 1; ignorar `owed` → `check-life-projects` exit 1. Las dos se restauraron.
  - Re-ejecutados por el orquestador: `check-jobs` y `check-life-projects`, exit 0.
  - Builders: `check-works`, `check-work-tasks`, `check-atencion-cliente`, `check-bienestar`, `check-consequences`, `check-household`, `check-roommate`, `check-phone`, `check-regression`, `check-save-torture`, `check-save-slots` y `npm run build`, todos exit 0.
  - Evaluator: PASS.
- NO VERIFICADO: la línea de cansancio y el texto de la bici con deuda vistos en el navegador o en el móvil.
- Aviso posible, no hecho (fuera de alcance): entre 30 y 49 de energía, el jugador no se entera hasta que el encargado lo dice al cerrar el turno.
- Invalida si: cambian `Jobs.work`/`openShift`/`parseOpen`, `TIRED_BELOW`, `LifeProjects.deriveProgress`/`projectView` o `Household.owed`/`goalView`.

**Regresiones conocidas: pendientes de verificar, no son arreglos confirmados**
- **R-01 · NPC que camina sobre el fondo negro o las vías del metro. REPRODUCIDO, INTERMITENTE.** `npm run test:e2e -- --only=npc-tracks` en el andén de Vallesco, 3 ciclos de tren por ejecución. De 2 ejecuciones, 1 PASS y 1 **FAIL**. En el FAIL, un pasajero quedó en la vía en la fase BOARDING/BOARDING (`y=78`, borde `80`), con `onTrackAfterPhysics: 1` y `diag: invasion 1, guard 1`. Es decir, la guarda lo devolvió, pero llegó a pisar la vía tras un paso de física. Artefactos en `.autodev/e2e/2026-11-26T01-25-08-489Z/npc-tracks/`. SHA `1b148e4`, 2026-11-26. No se ha corregido: es gameplay fuera de esta misión. Ticket: **`QA-09.md`**. Alcance: solo vallesco-station. Invalida si cambian `PassengerAI.ts`, `MetroSystem.ts` o `data/zones.ts`.
  - 2026-12-07 (METRO-STAB-01): **no reproducido**. `npc-tracks` dio 2 PASS (3 ciclos cada uno, nadie en la vía y diag a cero). Hay una hipótesis descartada al leer el código: `PassengerAI.recover` no puede dar un destino por debajo de `edgeY`, porque `Walker.path` sólo se asigna en `walk()` y los destinos nuevos sólo entran por `PassengerAI.go`, que los sube al borde. Quedan candidatas fuera del alcance de ese ticket: `MetroSystem.place` y el orden en que `watchStuck` corre antes de la física. Para cerrar este hallazgo hace falta reproducirlo con más ciclos (`window.__qa03Cycles`) o una captura.
  - 2026-12-07 (seguimiento): **no reproducido con 20 ciclos**. `node scripts/qa/run-qa03.mjs 20` (Vallesco: 48 suben, 44 bajan, 74 torniquetes) y `node scripts/qa/run-qa03.mjs 20 arena-station` (54 suben, 35 bajan): los dos con exit 0 y QA-03/04 PASS. En ambos, `onTrackAfterPhysics` 0 y diag natural a cero (invasion, transition, guard, stuck). En las 4 provocadas de cada estación, todos vuelven al andén al fotograma siguiente. Sigue abierto: el único FAIL observado viene del e2e con SwiftShader a ~10 fps (pasos largos reales), no del `game.step` a 16 ms con tirones de 300 ms; la próxima reproducción debe usar `npc-tracks` repetido, no más ciclos sintéticos.
  - 2026-12-07 (seguimiento 2): `npm run test:e2e -- --only=npc-tracks` repetido 5 veces seguidas (SwiftShader, 3 ciclos cada una; 367–398 s): **5/5 PASS**, `onTrackAfterPhysics` 0 en todas. Con las 2 de METRO-STAB-01, el balance desde el FAIL original es 7 PASS seguidos. No se ha reproducido; se mantiene abierto como intermitente de baja frecuencia sin causa identificada. Para cerrarlo haría falta una captura del momento (trackDiag con `sample`) en una ejecución que falle.
- **R-02 · Sprites y ojos al caminar con el zoom lejano.** `npm run test:e2e -- --only=visual` deja capturas `zoom-near.png` y `zoom-far.png` en `.autodev/e2e/<ejecución>/visual/` y confirma nearest-neighbor. La comparación con una referencia sigue **NO VERIFICADA**: no hay baseline aprobada, la tiene que revisar una persona. `check-eye-frame.ts` solo cubre un frame quieto.
- **R-03 · Persistencia de bicis.** Ver H-001. Hoy: el check unitario da OK; la partida completa está NO VERIFICADA.
