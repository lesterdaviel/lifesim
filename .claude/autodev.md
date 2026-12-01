# Adaptador de /autodev — LIFE//SIM

Lo lee el `/autodev` global (`~/.claude/skills/autodev/SKILL.md`) y sustituye sus valores por defecto. Aquí solo va lo
propio de LIFE//SIM; el ciclo, los modos, las correcciones y el presupuesto son los del skill global.

## Roles
- planner `lifesim-planner` · builder `lifesim-builder` · evaluator `lifesim-evaluator` (`.claude/agents/`). Modelos: la tabla del skill global.
- Builder: Llámalo siempre con `model: "opus"`. Rollback a Sonnet: `node scripts/rollback-builder-model.mjs`.
- Cada prompt abre con «Obedece CLAUDE.md § SAFETY & CHANGE CONTROL y § PRINCIPIOS OPERATIVOS» y usa los campos de CLAUDE.md § Handoff.

## Gate
- `node scripts/autodev-gate.mjs` (mismos subcomandos que el Gate global; reglas de protección de `scripts/agent-guard.mjs`).
- Registro de hallazgos: `docs/AGENT-HARNESS.md` § Registro de hallazgos (el Gate ya lo excluye del alcance). Es la única escritura del orquestador; sin código, secretos ni rutas con el nombre de usuario; una entrada invalidada se marca `OBSOLETA` con fecha.
- `--run=` usa `$AUTODEV_RUN_ID` si existe. Instrumentación opcional: `node scripts/autodev-run.mjs "<args>"` (lee `modo=(\w+)` de la línea `autodev:`).

## Ejes de riesgo (§1.1)
- alcance: carpetas `src/systems/`, `src/state/`, `src/data/`, `src/world/`. Tocar 2 carpetas no basta por sí solo para DEEP.
- persistencia: `state/`, serialización, ranuras o versión del guardado. Un campo opcional nuevo que sigue un patrón existente, sin bump de versión, es BALANCED.
- ECO: cambio local en 1 archivo de datos, render o texto.

## Verificación
- Pruebas dirigidas: `node scripts/check-<área>.ts` (de uno en uno). Nada de `npx tsx`.
- **Básico (ECO):** `npm run build` + los `check-*` que nombró el planner + e2e dirigido solo si ningún `check-*` cubre el criterio jugable.
- **Estándar (BALANCED):** básico + `check-regression`; si toca estado o guardado, `check-save-torture` y `check-save-slots`; e2e de los casos afectados una vez (los ejecuta el builder; se reutiliza su evidencia).
- **Ampliado (DEEP):** estándar + cadena completa `node scripts/run-checks.mjs` (equivale a `npm run check`, que se cuelga aquí: H-010; ~170 comandos, ~8 min; en segundo plano, leer solo «run-checks: OK N/N» o «FAIL en i/N») + suite e2e entera con Gate estricto + evidencia de dos especialistas; si aplica, móvil 390×844, teclado/táctil y recargar partida. E2E base antes del builder.
- **E2E:** `npm run test:e2e -- --only=<id> [--gpu]` (`-- --list` para ver casos). Perfil temporal, servidor propio en 5196. Salida 1 = FAIL, 2 = BLOCKED o fallo del arnés, nunca PASS. Casos BLOCKED con ticket no cuentan como evidencia. Sin Chrome: NO VERIFICADO. Un caso que ya falla en la base es preexistente: se anota en el registro y no consume correcciones.
- Comandos literales tal como figuran en `.claude/settings.json`; un comando que el hook `agent-guard` bloquee cuenta como BLOCKED.

## Especialistas (solo lectura, solo por necesidad concreta)
- `gameplay-qa`: mecánicas (NPC, colisiones, economía, tiendas, metro, navegación, inventario, guardado).
- `visual-qa`: lo visible (pixel art, sprites, cámara, zoom, HUD, responsive, móvil). Se omite si no cambia nada visible. Sin Bash ni `evaluate_script`.
- `optimizer`: rendimiento (FPS, memoria, render, número de NPC, bundle).
- Comparten `localhost:5197` y su `localStorage`; `optimizer` mide FPS: como mucho uno con navegador a la vez.
- **Servidor QA:** lo arrancas tú con `npx vite --port 5197 --strictPort` y lo paras al terminar; solo partidas de prueba (teleport y `setClock` permitidos). Si no arranca, la parte de navegador es BLOCKED. Respaldar o restaurar ranuras lo haces tú (agent-guard se lo deniega a ellos).
- Si un especialista necesita otro comando, lo pide en `limits` y lo ejecutas tú si es de lectura o prueba.

## Extra
- Si `.claude/coord/lanes/lanes.json` tiene carriles, respeta las reglas y el scheduler de `.claude/coord`.
- Protegidos para el Gate: `.env*`, `.claude/`, `settings*.json`, `.gitignore`, `package.json`, lockfile, CI; asserts de `scripts/` no se quitan sin justificación.
