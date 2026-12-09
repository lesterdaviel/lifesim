# Lanzamiento Alpha en Itch.io · checklist GO/NO-GO

**Veredicto: NO-GO (BLOCKED).** No se ha subido nada a Itch.io, no se ha desplegado nada y no se ha cambiado ninguna visibilidad.
Bloquean:

1. **P1 legal (sin resolver):** la marca registrada **Decathlon** está dentro del juego.
2. **Prueba indispensable sin ejecutar:** la revisión humana de feedback y GPI-07 no existen todavía.

El resto está verificado o tiene una ruta clara (§2).

## 1. Qué se verificó y sobre qué

- **Repo y commit de código:** `C:\Users\glest\Documents\lifesim`, rama `vid-12-guia`, `ec7da15ae7aa3b5165bc3878c6cf040e8db6eb04`.
- **Paquete y herramientas:** `lifesim` `0.1.0-alpha.1`, Node `v24.19.0`, npm `11.17.0`, `package-lock.json` presente.
- **Dependencias del juego:** `phaser` ^3.90 (MIT).
- **Dependencias de desarrollo:** `vite` ^8.3 (MIT), `typescript` ~6.0 (Apache-2.0), `ws` ^8.22 (MIT, solo para el servidor online de desarrollo).
- **Entorno de prueba:** Windows 11 y Chrome sin pantalla con SwiftShader (sin GPU), a 1440×900 y en emulación táctil a 390×844. Sin teléfono físico.
- **Referencias reutilizadas:**
  - INTEG-01 (H-017): sin P0 ni P1, y 4 e2e FAIL preexistentes clasificados como P2/P3.
  - GPI-01: el recorrido de 0 a 120 min.
  - `PRUEBA-EXTERNA.md`: el protocolo con voluntarios, todavía sin ejecutar.
  - `QA.md`.
  - ALPHA-01 (título, partidas y creador) y la serie STAB.
- **Referencias no encontradas:**
  - **ALPHA-02, «53» y «87»:** son prompts archivados en Notion, no archivos del repositorio; no se han buscado más.
  - **GPI-07:** no existe en el repo.

## 2. Checklist GO/NO-GO

| # | Criterio | Cómo se comprueba | Resultado |
|---|---|---|---|
| 1 | Build reproducible | `npm run build` dos veces y `sha256sum` de cada archivo de `dist/` | **PASS.** Dos builds dan `dist/` idéntico byte a byte, e igual al `dist/` que ya existía (hashes en §3) |
| 2 | Artefacto apto para Itch (rutas) | `vite.config.ts` fija `base: '/lifesim/'` (GitHub Pages): `dist/index.html` pide `/lifesim/assets/…`. En Itch, que sirve en `html5.itch.zone/html/<id>/`, saldría en blanco | **P0 de empaquetado, con arreglo verificado.** `npx vite build --base=./ --outDir <carpeta>` genera rutas `./assets/…`; servido en una subcarpeta (`/html/12345/`), carga, crea partida y continúa (§3). No se ha tocado `vite.config.ts` ni `dist/` |
| 3 | Arranque, nueva partida y continuar | Piloto sobre el artefacto de Itch: título → Nueva partida → creador → Empezar → jugar → recargar → Continuar | **PASS.** «Continuar» enseña «Día 1 · 09:09 · Tu piso · €120» y vuelve a ese punto |
| 4 | Compatibilidad de guardados | `npm run check` (incluye `check-save-torture`, `check-persistence`, `check-save-slots`, `check-title-save` y `check-regression` con migraciones v1→v3) y e2e `save` y `works-save-load` | **PASS:** cadena 179/179 sobre `ec7da15`; e2e en §3. P3 conocido: la tolerancia de hora del caso `save` (H-017) |
| 5 | Errores de consola | Captura de `console.error`/`warn`, `error` y `unhandledrejection` instalada antes de cargar, en todo el recorrido de escritorio (título, ajustes, créditos, controles, partida, ONLINE, móvil, mapa, Bolsa, recarga y Continuar) y en móvil | **PASS:** 0 errores y 0 avisos |
| 6 | Resolución y controles móviles | Artefacto a 390×844 táctil: sin desbordamiento horizontal (`scrollWidth` = ancho), HUD compacto, joystick y botón E visibles. e2e táctiles | **PASS en emulación.** Teléfono físico: NO VERIFICADO |
| 7 | Opciones de audio | Ajustes: sonido Apagado/Bajo/Medio/Alto; tecla N y botón en el HUD; `check-soundscape` | **PASS.** Sin audio antes del primer gesto (decisión documentada en `audio/CityAudio.ts`) |
| 8 | Instrucciones | Título → Controles (teclado y táctil) y la guía de la app Hoy | **PASS**, con un detalle: la lista de controles no incluye las teclas de minijuegos (pelea: F/Espacio). P3 |
| 9 | Créditos | Título → Créditos: autor, versión, «Alpha», guardado local, Phaser 3/TypeScript/Vite | **Incompleto (P2):** no hay aviso de licencias de terceros (§2, fila 11) |
| 10 | Procedencia de assets | El arte se dibuja por código (`design/ART_BIBLE.md`); sin fuentes externas (solo fuentes del sistema) | **P2:** `src/assets/characters/sara-hd.png` («Prompt 52», procedencia y licencia sin documentar) va dentro del build aunque no la usa ningún personaje (AUD-007). Hay que quitar su `preload` o documentar su licencia antes de publicar |
| 11 | Licencias de terceros | `grep -c "@license\|Copyright" dist/assets/*.js` | **P2:** 0 avisos en el bundle. La licencia MIT de Phaser exige incluir su aviso: añadir un `THIRD-PARTY-NOTICES.txt` al zip o el texto en Créditos |
| 12 | Marcas reales | `grep` de marcas en `src/` | **P1 legal, BLOCKED.** «Decathlon» aparece 237 veces en 41 archivos: tienda, empleador, estación de metro, bistró, horario y guía. Varias secciones se hicieron a partir de fotos de tiendas reales (`design/Decathlon/*.jpeg`). Sin permiso escrito, hay que renombrar a una marca ficticia. Es una decisión del propietario. Las demás coincidencias («seat», «orange», «apple») son palabras inglesas del código (asiento, color, icono de fruta), no marcas |
| 13 | Online | Sin `VITE_ONLINE_URL`, el panel dice «Esta versión no tiene servidor online…» y solo ofrece lo que funciona sin conexión | **PASS** (sin funcionalidad falsa) |
| 14 | Sin P0/P1 conocidos | `QA.md`, H-017 | **FAIL:** fila 12 (P1) abierta. La fila 2 se resuelve con el comando de build de Itch |
| 15 | Revisión humana de feedback (requisito del ticket) | `PRUEBA-EXTERNA.md` §7 con participantes | **NO VERIFICADO → BLOCKED.** No se ha hecho y no se simula |

**GO exige:**
- las filas 1–13 en PASS, o en P2/P3 aceptados por escrito;
- la fila 14 en PASS;
- la fila 15 hecha;
- la autorización explícita del propietario para subir.

## 3. Evidencia (comandos y resultados)

```bash
# Reproducibilidad (dist/ para GitHub Pages)
npm run build                       # exit 0, dos veces
(cd dist && find . -type f | sort | xargs sha256sum)
#   index.html                          80b61561…cfb
#   assets/index-DRZHdsoK.js            f5f5c848…fa29
#   assets/main-CcWpQexk.js             219037f6…bc71
#   assets/TextureFactory-yWOgthPZ.js   416d14fd…c52c
#   assets/CharacterCreator-cdFmHHKI.js cdd6525a…3250
#   assets/index-CUGcyfEZ.css           5f0fbad6…d4ab
#   assets/sara-hd-CoLjlrwR.png         dcc3811a…d06ad0c
#   favicon.svg                         61bc9a16…3a66
# Iguales en las dos builds y en el dist/ previo.

# Artefacto para Itch (rutas relativas), fuera del repo
npx vite build --base=./ --outDir <scratch>/dist-itch --emptyOutDir   # exit 0
#   index.html                          5001b943…18fe  (href="./favicon.svg", src="./assets/index-6_pYqRxD.js")
# Servido con un servidor estático en http://localhost:5199/html/12345/ (/ redirige allí): 302 · 200 · 200

# Recorridos en el artefacto de Itch: node scripts/qa/pilot.mjs start desktop|mobile
#   título, ajustes, créditos, controles, nueva partida, guía, ONLINE, recarga por CDP, Continuar, móvil, mapa y Bolsa
#   window.__errs (console.error/warn, error, unhandledrejection) = [] en escritorio y móvil

# Cadena y build del código (ec7da15)
node scripts/run-checks.mjs         # OK 179/179 (equivale a npm run check, H-010)
npm run build                       # exit 0

# e2e sobre ec7da15
npm run test:e2e -- --only=boot-move,save,works-save-load,mobile,needs,needs-mobile,doors-mobile
#   (resultado en §3.1)
```

### 3.1 e2e sobre `ec7da15`

| Caso | Resultado | Nota |
|---|---|---|
| `boot-move` | PASS (31,1 s) | |
| `save` | PASS (44,6 s) | |
| `mobile` | PASS (26,0 s) | |
| `needs` | PASS (76,5 s), tras corregir la prueba | Nevera: 20 min, pan 2 → 1, hambre 40 → 78 (−2 del rato, +40). Cama: energía 40 → 68 (+28, unas 2 h despierto) y +5 de bienestar una vez; F5 no lo repite |
| `needs-mobile` | PASS (34,0 s), tras corregir la prueba | |
| `works-save-load` | FAIL | Firma conocida (H-017, P3): «esperando control en district» con SwiftShader. Con GPU no se ha repetido aquí |
| `doors-mobile` | FAIL | Firma conocida (H-017, P2/P3): llegada a `cafe` tras 174 s con SwiftShader. Pendiente de atribuir: juego o latencia de CDP |

**Corrección de la prueba (`scripts/qa/e2e.mjs`, caso `needs`):**
- La primera ejecución falló en `needs` y `needs-mobile` porque la prueba tenía escrito el ritmo antiguo del hambre (`/ 10`, −6/h) y +70 fijo al dormir.
- Ahora lee las reglas reales: `HUNGER_EVERY_MIN` de `Needs` y `sleepGain` de `Health`. Y deja la energía a 40 antes de la cama, porque desde SLEEP-01 la cama pide cansancio.
- Sigue exigiendo los valores exactos del juego. El juego no fallaba: la nevera tardaba 20 min y gastaba una barra.

## 4. Ruta de reversión

Itch.io guarda los archivos subidos. Si se publica y algo falla:

1. **Ocultar sin borrar:** en el panel de Itch, cambiar la visibilidad del proyecto a *Draft* o *Restricted*. La página
   deja de ser pública al momento y los archivos se conservan.
2. **Volver a la versión anterior:** en *Edit game → Uploads*, desmarcar *This file will be played in the browser* en
   el zip nuevo y marcarlo en el anterior; o subir el zip anterior, guardado aparte con su hash.
   Con butler: `butler push <zip-anterior> <usuario>/<juego>:html5`.
3. **Código:** el commit publicado queda anotado arriba. Se vuelve a él con `git checkout <commit>` y se reconstruye con
   el mismo comando de build de Itch (la build es reproducible: sale el mismo zip).
4. **Partidas de los jugadores:** se guardan en `localStorage` del dominio de Itch y la migración de guardados es
   hacia delante (v1→v3). Volver a una versión anterior puede no leer una partida guardada por una posterior. Hay
   que avisarlo en la página antes de revertir; las ranuras se pueden exportar desde «Partidas».

## 5. Para Itch.io (borrador; no publicar hasta GO)

### Descripción honesta de la Alpha

> **LIFE//SIM — una vida en la ciudad** (Alpha 0.1)
>
> Un simulador de vida urbana en pixel art, en el navegador. Empiezas en un piso con €120, un alquiler que vence el
> domingo y un barrio que sigue su día: vecinos con horarios, metro y autobús, tiendas, trabajo por turnos, estudios,
> cuentas de casa, hambre, sueño y salud. Nada te obliga a un camino: puedes trabajar y ahorrar, hacer amigos y quedar,
> o perderte por la ciudad.
>
> **Es una Alpha.** Hay fallos, partes sin terminar y cambiarán cosas de balance. La partida se guarda solo en este
> navegador: si borras los datos del sitio, o usas modo privado, se pierde (puedes exportarla desde «Partidas»).
> Funciona con teclado o en pantalla táctil. Sin cuenta, sin anuncios y sin conexión a ningún servidor.

### Controles

| Teclado | Acción |
|---|---|
| W A S D / flechas | Caminar |
| E | Hablar, entrar, usar |
| Espacio / Intro | Avanzar diálogo |
| 1–9 | Elegir opción |
| Esc / Q | Volver o cerrar; sin nada abierto, pausa |
| M · P · I · N | Mapa · Móvil · Bolsa · Sonido |

**Táctil:** joystick abajo a la izquierda, botón de acción a la derecha; las opciones se tocan.

### Limitaciones conocidas

- **Una sola tienda con trabajo jugable;** las oficinas no ofrecen empleo.
- **Contenido limitado:** un curso, tres mejoras de casa y dos viviendas. Solo dos personajes tienen historia completa.
- **Mapas:** uno por barrio; las calles terminan en el límite. Algunos destinos del metro no tienen mapa.
- **Online:** solo intercambio de aspecto sin conexión; esta versión no tiene servidor.
- **Rendimiento:** sin GPU (gráficos por software) el juego va lento; en Ajustes se puede bajar la calidad.
- **Guardado:** solo en este navegador. En algunos navegadores (Safari) el almacenamiento dentro de Itch puede borrarse
  o no persistir. Exporta la partida si te importa.
- **Pruebas:** no se ha probado en un teléfono físico.

### Changelog (cambios reales de la rama, del más reciente al más antiguo)

- **Hambre, sueño y salud** (BUG-010, `4ccfd34`, `ec7da15`):
  - el hambre baja 5 por hora y por debajo de 20 se rinde menos, poco a poco;
  - tras 12 h con el hambre a 0, baja la salud;
  - la cama exige cansancio o muchas horas despierto: no se encadenan noches de 8 h;
  - la siesta rinde menos si ya estás descansado.
- **Comer** desde la Bolsa dice lo que cambia (hambre y energía) (`b014014`).
- **La guía:**
  - quedar con alguien ya no espera a tener trabajo y alquiler pagado;
  - pistas basadas en el estado real (a quién llegas a tiempo, la tarjeta antes que el trabajo);
  - la E da a quien te espera para hablar; el objetivo es visible en móvil
  (`4ccfd34`, `e4c8a21`, `3cce45b`, `c62f681`, `b0a4133`, `b5e691a`).
- **App Hoy:** una oportunidad de cada tipo (trabajo, transporte, estudios, gente, dinero) (`69ac90f`).
- **Economía:** un turno suelto al día y, con contrato, solo en los días sin turno (`f5ad044`).
  La energía al fichar pesa en el turno (`9555e69`).
- **Salud:** el hospital trata lesiones y salud baja; la Bolsa enseña la salud (`7cd30cd`).
- **Estabilidad** (`0341a66`…`eec7742`):
  - semáforos y pasos de peatones;
  - un autobús por barrio a la vista;
  - el trayecto de metro completo;
  - la E siempre alcanza la puerta o caja de delante;
  - el guardado ya no pierde en silencio una sección descartada;
  - los NPC no aparecen ni desaparecen a la vista;
  - la pausa y los diálogos táctiles.
- **Rendimiento:** al atardecer no se recalculan las ventanas sin cambios (`0cc48b0`); las partículas se ajustan a la
  calidad elegida (`1c57145`).
- **Tienda del Polígono Norte:** cafetería, taller de bicis, sección de ciclismo y de fitness, y un vestíbulo más amplio
  (`0455733`, `72ead40`, `650b103`, `7711a24`, `e344aeb`). Pendiente de renombrar: fila 12.
- **Calle:** actividad callejera, robos, peleas clandestinas y obras (`939c4fa`). Autobús circular por los 10 barrios
  (`1e6af32`, `bc10ca3`).
- **Arranque:** el primer rato guiado (ONBOARD-01), la salud y los atropellos (`25d153e`).

## 6. Qué falta para GO (por prioridad)

| Prioridad | Qué | Quién decide |
|---|---|---|
| P1 | Renombrar Decathlon a una marca ficticia (datos, textos, estación, guía y pruebas) o conseguir permiso escrito | Propietario |
| BLOCKED | Revisión humana de feedback (`PRUEBA-EXTERNA.md` §9) y GPI-07 | Propietario |
| P0 empaquetado | Publicar en Itch el build con `--base=./`, no el `dist/` de GitHub Pages. Se puede dejar como script `build:itch` en `package.json` si el propietario lo autoriza | Propietario (cambio en el manifiesto) |
| P2 | Aviso de licencias de terceros (Phaser MIT) en el zip o en Créditos | Implementable en cuanto se autorice |
| P2 | `sara-hd.png`: quitar su `preload` (no la usa nadie) o documentar su procedencia y licencia | Propietario (AUD-007) |
| P3 | Controles de minijuegos en la pantalla de Controles; tolerancia del caso e2e `save` | — |
| NO VERIFICADO | Teléfono físico, GPU real y Safari (almacenamiento dentro del iframe de Itch) | Propietario, en dispositivos reales |
