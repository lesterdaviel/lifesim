# ESTILOS-01 · Tres estilos de juego en una semana interna

Rama `vid-12-guia` sobre `f5ad044`. No hay sistema nuevo, historia nueva, proyecto nuevo ni cambio de autonomía o de barrios.

Se cambian tres cosas de presentación y conexión:
- dos entradas de `data/opportunities.ts`;
- una condición y un reparto en `systems/Opportunities.ts`;
- un enlace en `ui/Phone.ts`.

Además se añade una prueba comparable, `scripts/check-styles.ts`, en la cadena de `npm run check`.

## 0. Lo que se pidió reutilizar y no existe

- **«¿Cubres el cierre?», «La cámara olvidada» y «reconocimiento del arcade»** no están en el repo. Se buscó en todas las ramas, en el historial y en `src/`. La única microhistoria en datos es «El alquiler de Nati» (VID-03).
  - Como el ticket dice «no crees nuevas historias por defecto», no se crean. Quedan como pendiente de diseño.
  - Lo más cercano que sí existe:
    - la cámara prestada del curso de fotografía (`data/study.ts camera`), que se devuelve al entregar el encargo;
    - los recreativos (`arcade-*`), que son actividades sueltas sin recompensa ni reconocimiento.
- **«Evolución 01–06»** tampoco existe con ese nombre (ya anotado en BAL-30).
- Se usa lo que hay:
  - VID-01, VID-03 (Nati), VID-04 y VID-11 (diario);
  - SIM-01 a SIM-05;
  - los arcos de Sara, Ada y Amaia (`data/*Story.ts`);
  - Opportunities, Agenda, Study, Jobs y LifeProjects.

## 1. Diseño de la prueba (`node scripts/check-styles.ts`)

Las tres corridas comparten la misma partida nueva (`createInitialState`), del día 1 (lunes) al 7, con los reductores de verdad.

| Estilo | Lo que hace en la semana |
|---|---|
| A · carrera/ahorro | Tarjeta, contrato en Decathlon, meta de ahorro, turnos L·X·V y un suelto en cada día libre |
| B · relaciones/ocio | Conoce a Sara, consigue su número, queda y va al plan; conoce a Ada; recreativos y una caña el sábado |
| C · exploración/aprendizaje | Matrícula en fotografía, clase 1, práctica en dos sitios, pierde la clase 2 y la recupera en tutoría |

Después se compara, el domingo a las 22:00:
- qué ofrece Hoy (lo calculado y lo que cabe en las cinco filas de la pantalla);
- qué hay en la agenda;
- el dinero;
- los recuerdos;
- que guardar y cargar no cambie nada.

## 2. Matriz de decisiones y consecuencias reales

| Decisión | Coste de oportunidad | Consecuencia observable | Recuerdo que deja |
|---|---|---|---|
| Firmar contrato (A) | 18 h/semana fijas; los días de turno no cabe el suelto | Agenda: turno; Hoy: se va «empleo»; día 10: «ascenso» | Diario: «Firmaste contrato en…» (`job-hired`) |
| Turno suelto en día libre (A) | 6 h y −35 de energía; uno al día | +€54 en Cuentas, una sola entrada en el ledger | Ledger |
| Quedar con Sara (B) | Un plan a la vez; tiene que caber sin pisar turno ni clase | Agenda: «Quedada con Sara»; Hoy: se va «sara-plan» | Memoria de Sara: «estuvisteis en la terraza del Pausa» |
| Conocer a Ada (B) | El rato de hablar | Hoy: «El número de Ada» (**nuevo**) | Encuentros con Ada |
| Recreativos y caña (B) | €4 | Sólo texto | Ninguno (ver §5) |
| Matricularse (C) | €30; sin otro curso hasta acabar y entregar el encargo | Agenda: clases; Hoy: se va «curso» y sale «practica» | Estudios: clases hechas, conocimiento |
| Practicar (C) | 1 h, −8 de energía; repetir el mismo sitio el mismo día rinde la mitad | Fotografía +11 en la fuente y +11 en el Carmen | Estudios |
| Aprobar (C) | Prueba final de 90 min | Hoy: «Encargo de la bolsa: Reme» (**nuevo**) | Estudios: «Aprobada» |

## 3. Diferencias observadas (salida de `check-styles`)

| | A · carrera | B · relaciones | C · aprendizaje |
|---|---|---|---|
| Dinero el domingo | **€389,50** | €116,00 | €90,00 |
| Acciones distintas | 5 (tarjeta, firmar, meta, turno, suelto) | 6 | 4 |
| Hoy, lo que se ofrece | curso, sara-conocer, ada-conocer, mejora | empleo, empleo-oficina, tarjeta, curso, meta, **sara-plan, ada-numero**, mejora | empleo, empleo-oficina, tarjeta, **practica**, meta, sara-conocer, ada-conocer, mejora |
| Hoy, en pantalla (5 filas) | curso, sara-conocer, ada-conocer, mejora | empleo, tarjeta, curso, meta, **sara-plan** | empleo, tarjeta, **practica**, meta, sara-conocer |
| Agenda | **turno**, coro | coro (la quedada ya se hizo) | **clase**, coro |
| Primera oportunidad propia | «ascenso», día 10 (4 turnos buenos) | sara-plan, ada-numero (semana 1) | practica (día 1); encargo (al aprobar) |

Lo que exige la prueba:
- los tres Hoy son distintos dos a dos;
- B y C tienen oportunidades que los otros no;
- el turno sólo está en la agenda de A y la clase sólo en la de C;
- A ahorra más;
- sólo B deja recuerdo con Sara y sólo C sube fotografía;
- cada estilo usa al menos tres acciones distintas.

Ningún estilo avanza repitiendo una sola acción:
- el suelto es uno al día (BAL-30);
- la práctica en el mismo sitio el mismo día rinde la mitad;
- con un plan quedado no se puede encadenar otro;
- el curso no se repite.

**Observación (sin cambio):** la carrera no abre ninguna oportunidad propia en la primera semana.
- La mejora más barata (€35) está al alcance de todos desde el día 1.
- El ascenso llega el día 10.
- Su progreso se ve en la agenda (turnos), en Cuentas y en el proyecto «Conseguir un ascenso».

## 4. Lo que se corrigió (presentación y conexión, localizado)

1. **Hoy escondía a la gente.** `ui/Phone.ts` enseñaba las cinco primeras oportunidades en el orden de los datos. Las de personas van detrás de empleo, oficina, tarjeta, curso y meta.
   - Una partida nueva no veía «Conocer a Sara».
   - El estilo relaciones no veía su siguiente paso («sara-plan» y «ada-numero» quedaban 6.ª y 7.ª).
   - Arreglo: `Opportunities.forToday(list, 5)` llena las cinco filas con una de cada familia (trabajo, transporte, estudios, dinero, gente), luego las siguientes, siempre en el orden de los datos.
   - El HUD no cambia: sigue enseñando sólo la primera idea cuando no hay compromisos.
2. **Ada no tenía siguiente paso entre conocerla y tener su número.** Sara sí («sara-numero»). Se añade «ada-numero», con el mismo texto y el paradero real («Ahora: en Centro de estudios»).
3. **Al aprobar fotografía, Hoy se quedaba en blanco** justo cuando llega la recompensa. Además, el encargo sin entregar bloquea cualquier otro curso.
   - Se añade «encargo» con la condición `{ gig: 'pending' }`: encargo ofrecido o caducado. Son los dos estados que la agenda no enseña; el aceptado ya sale en la agenda con su plazo.
   - Al tocarlo se abre Estudios, como «curso» y «practica».

Sin cambios en guardado, precios, sueldos, autonomía de NPC ni barrios. Todo es derivado: las oportunidades no se guardan.

## 5. Recompensas invisibles, rutas sin salida y repetición: lo encontrado

| Hallazgo | Tipo | Decisión |
|---|---|---|
| Personas fuera de las 5 filas de Hoy | Recompensa invisible | **Corregido** (§4.1) |
| Ada: conocida y sin siguiente paso | Proyecto sin siguiente paso | **Corregido** (§4.2) |
| Aprobado sin el encargo en Hoy | Proyecto sin siguiente paso | **Corregido** (§4.3) |
| Encargo caducado | Posible ruta sin salida | No lo es: «pedir otro» reabre el plazo. Ahora también sale en Hoy |
| Recreativos, bar y restaurante no dan bienestar ni alivian tensión | Recompensa ausente | Documentado. El bienestar del jugador (`needs.mood`) sólo se enseña y no tiene efecto; darle valor es diseño |
| Las líneas de una actividad son las mismas cada vez | Repetición narrativa | Documentado; menor |
| Ofimática aprobada sin trabajar en Atalaya: su ventaja no se usa | Recompensa condicionada | Documentado. Ya lo dicen la oferta y el folleto |
| El diario (VID-11) apunta contratos, proyectos y quedadas en casa, pero no aprobar un curso ni cerrar un arco | Recuerdo asimétrico | Documentado. Estudios guarda «Aprobada» y el arco deja mensajes en el hilo; añadir tipos al diario es una decisión aparte |
| Los proyectos de vida sólo cubren la bici y el ascenso | Asimetría | No se crea un árbol de proyectos (fuera de alcance) |

## 6. Casos de recuperación (probados en `check-styles`, salvo donde se indica)

| Estilo | Tropiezo | Salida |
|---|---|---|
| Carrera | Falta al turno del miércoles | Falta 1/3; el viernes se ficha (+€60) y el sábado cabe un suelto. «ascenso-retrasado» y el olvido de la falta tras turnos buenos, en `check-consequences` y `check-jobs` |
| Relaciones | Plantón a Sara | Recuerdo negativo y plan «arreglo» en sus datos. El arco completo de reparación está en `check-arcs`; «planton-arreglo» en Hoy, en `check-consequences` |
| Aprendizaje | Clase del jueves perdida | Tutoría el sábado a las 11:00, que la recupera |
| Aprendizaje | Encargo caducado | Vuelve a Hoy («encargo»); pedir otro reabre el plazo; entregado, deja de salir |
| Economía | Mala semana | Suelto en días libres (BAL-30) |

## 7. Pruebas

| Prueba | Resultado |
|---|---|
| `node scripts/check-styles.ts` | PASS (tabla de §3) |
| Mutación: `forToday` = corte a secas | FAIL «relaciones no ve su siguiente paso en Hoy: empleo,empleo-oficina,tarjeta,curso,meta»; restaurado → PASS |
| `check-week`, `check-study`, `check-consequences`, `check-arcs`, `check-guia`, `check-onboard`, `check-micro-stories`, `check-diario` | PASS |
| `npm run build` | PASS |
| `node scripts/run-checks.mjs` (cadena completa; `npm run check` se cuelga aquí, H-010) | PASS: OK 179/179 (§7.1) |
| Navegador (piloto, partida de prueba; estado fijado con la API de depuración, permitido en QA) | PASS, en cinco pasos (§7.2) |

### 7.1 Cadena completa

`npm run build` exit 0 y `node scripts/run-checks.mjs`: **OK 179/179 en 467 s**, 0 fallos (178 de BAL-30 + `check-styles`).

### 7.2 Navegador

1. Partida nueva, Hoy → «Puedes hacer»: empleo, tarjeta, curso, meta y **Conocer a Sara**. Antes del cambio, la lista acababa en la meta.
2. Con Ada conocida y Sara con plan quedado: «**El número de Ada** · Ya os conocéis… Ahora: en Centro de estudios». La agenda muestra «Quedada con Sara el miércoles 20:00».
3. Con fotografía aprobada y el encargo sin aceptar: «**Encargo de la bolsa: Reme** · €60. Se acepta (o se pide otro) en la ventanilla…».
4. Al tocarlo se abre Estudios: «Prueba final · Aprobada · Encargo · Reme €60 · acéptalo en el centro».
5. Guardar y continuar desde el título conserva el encargo, el plan de Sara y Ada conocida.

## 8. Límites

- La semana es interna (reductores en node): no se ha jugado a mano una semana por estilo. En el navegador se comprobó lo que cambia (Hoy y el enlace).
- «No verificado»: táctil y móvil del Hoy nuevo (es la misma lista, con otro reparto de filas).
- Las tres microhistorias nombradas siguen sin existir.
