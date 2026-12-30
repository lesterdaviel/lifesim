# GFX-00 · Línea base de rendimiento gráfico

Medido el 30-12-2026 sobre `3169cf3`, sin cambiar nada de `src/`. Datos por pasada: `docs/gfx-00-baseline.json`.

**En una frase:** en este escritorio los seis escenarios van a 60 FPS estables; con la CPU frenada 4× no siempre se
sostienen 30. El mayor coste de GPU no es la lluvia ni la gente: es `world/LightDepth`, también a mediodía. Y entrar en un barrio
congela la imagen entre 0,4 y 1,6 s.

## Cómo repetirlo

```bash
npm run bench:gfx                                   # los dos perfiles, 3 pasadas de 10 s por escenario
npm run bench:gfx -- --profile=desktop --only=lluvia --runs=1
npm run bench:gfx -- --profile=desktop --ab         # además, el coste de cada capa apagándola
```

`scripts/qa/gfx-bench.mjs` abre el juego de desarrollo en Chrome con la GPU real y un perfil temporal. Fija día, hora, tiempo y semilla
del azar, y anda con teclas reales. Engancha los eventos de Phaser, las llamadas WebGL y `lifesim.perf()` desde fuera. Conviene no
usar el equipo mientras mide.

| Escenario | Sitio y salida | Momento |
|---|---|---|
| Vallesco al mediodía | `district` (41,46) | miércoles 12:00, despejado |
| Vallesco de noche con lluvia | `district` (41,46) | miércoles 22:00, lluvia 0,95 |
| Metro en hora punta | `vallesco-station` (14,9) | miércoles 8:15 |
| Decathlon con alta ocupación | `decathlon-tienda`, entrada | sábado 18:00 (su franja más alta) |
| Ribera junto al canal | `ribera` (28,23) | miércoles 17:00 |
| Calle comercial al anochecer | `district` (92,50), Calle del Carmen | viernes 20:00 |

**Definiciones.** FPS medios: fotogramas entre tiempo. 1 % low: los FPS de la media del 1 % de fotogramas más lentos. Update: de
`prestep` a `poststep`. Render: CPU de `poststep` a `postrender`, con `LightDepth` dentro. GPU: `EXT_disjoint_timer_query`. Estable a 60:
media ≥ 59, p95 ≤ 17,5 ms y ≤ 1 % de fotogramas por encima de 25 ms. Estable a 30: media ≥ 30, p99 ≤ 34 ms y ninguno por encima de 50 ms.

**Equipo.** Ryzen 5 5500, 16 GB, Radeon RX 6600 (ANGLE D3D11), Windows 11, Chrome 159. Los FPS están topados a 60 por el refresco:
el margen se lee en los milisegundos, no en los FPS.

## Escritorio · 1920×1080, calidad high

Mediana de tres pasadas, en ms salvo FPS. Update y render: media / p99.

| Escenario | FPS | 1 % low | p50 | p95 | p99 | Máx. | Update | Render | GPU | Draws | Estable |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|:-:|
| Vallesco al mediodía | 59,9 | 38,9 | 16,7 | 16,9 | 17,2 | 59,1 | 1,3 / 3,8 | 1,0 / 1,9 | 4,6 | 30 | 3/3 |
| Vallesco, noche y lluvia | 59,9 | 58,1 | 16,7 | 16,9 | 17,1 | 17,9 | 1,3 / 5,3 | 2,0 / 3,1 | 10,2 | 83 | 3/3 |
| Metro en hora punta | 59,9 | 58,3 | 16,7 | 16,9 | 17,1 | 17,3 | 0,6 / 4,4 | 0,3 / 0,6 | 0,4 | 8 | 3/3 |
| Decathlon | 59,9 | 58,1 | 16,7 | 16,9 | 17,1 | 17,5 | 0,8 / 2,2 | 0,6 / 1,0 | 0,4 | 16 | 3/3 |
| Ribera, canal | 59,9 | 55,0 | 16,7 | 16,9 | 17,2 | 23,3 | 1,1 / 5,0 | 0,7 / 1,2 | 2,5 | 23 | 3/3 |
| Carmen al anochecer | 59,9 | 58,0 | 16,7 | 16,9 | 17,1 | 18,2 | 1,4 / 6,4 | 1,5 / 2,6 | 7,0 | 54 | 3/3 |

| Escenario | Objetos en cámara / fuera / ocultos | Texturas de Phaser (WebGL, MB) | Ambiente + gotas + salpicaduras | Gente / vehículos | Heap MB | Primera carga / siguientes (ms) |
|---|--:|--:|--:|--:|--:|--:|
| Vallesco al mediodía | 181 / 607 / 631 | 3370 (3509, 428) | 13 + 0 + 0 | 37 / 23 | 283 | 1644 / 841 |
| Vallesco, noche y lluvia | 508 / 717 / 517 | 3372 (3511, 428) | 5 + 364 + 43 | 10 / 16 | 284 | 823 / 688 |
| Metro en hora punta | 80 / 0 / 161 | 3362 (3493, 382) | 0 | 12 / 0 | 281 | 77 / 28 |
| Decathlon | 228 / 474 / 184 | 3362 (3493, 390) | 0 | 25 / 0 | 282 | 78 / 81 |
| Ribera, canal | 227 / 118 / 262 | 3367 (3508, 414) | 4 + 0 + 0 | 27 / 6 | 283 | 528 / 436 |
| Carmen al anochecer | 183 / 607 / 575 | 3375 (3514, 429) | 5 + 0 + 0 | 35 / 20 | 285 | 822 / 839 |

Los contadores son una foto al final de la pasada. «Fuera» son objetos marcados para pintarse pero ajenos a la vista. Los MB de textura son
una estimación: ancho × alto × 4 de cada textura viva que pasó por `texImage2D`; no es la memoria que ocupa en la tarjeta. Ninguna
pasada se salió de `config/budgets.ts` ni recortó gente (`budgetScale` 1).

## Móvil emulado · 390×844 a 3x (1170×2532), calidad medium, CPU frenada 4×

**No es un móvil.** El freno aproxima una CPU modesta, pero la GPU sigue siendo la RX 6600. Sirve para comparar, no para prometer
FPS en un teléfono: el objetivo de 30 en un dispositivo real queda **NO VERIFICADO**.

| Escenario | FPS | 1 % low | p50 | p95 | p99 | Máx. | Update | Render | GPU | Draws | Estable a 30 |
|---|--:|--:|--:|--:|--:|--:|--:|--:|--:|--:|:-:|
| Vallesco al mediodía | 58,5 | 29,1 | 16,7 | 19,9 | 30,8 | 38,6 | 5,9 / 17,6 | 5,5 / 9,1 | 6,1 | 30 | 2/3 |
| Vallesco, noche y lluvia | 50,5 | 20,9 | 19,0 | 26,5 | 36,6 | 56,6 | 5,7 / 17,9 | 11,0 / 21,0 | 12,1 | 82 | 1/3 |
| Metro en hora punta | 59,9 | 55,0 | 16,7 | 17,2 | 17,7 | 20,4 | 2,1 / 7,2 | 1,3 / 2,4 | 0,5 | 8 | 2/3 |
| Decathlon | 59,9 | 48,9 | 16,7 | 17,1 | 17,7 | 32,0 | 2,8 / 8,9 | 2,9 / 4,7 | 0,6 | 16 | 3/3 |
| Ribera, canal | 59,5 | 30,1 | 16,7 | 18,1 | 30,9 | 35,1 | 5,8 / 22,3 | 3,8 / 5,9 | 5,9 | 24 | 2/3 |
| Carmen al anochecer | 51,7 | 16,4 | 16,9 | 28,5 | 50,9 | 77,8 | 6,6 / 35,8 | 8,5 / 15,8 | 10,5 | 65 | 0/3 |

La media supera 30 en las 18 pasadas; lo que falla son los tirones. Primera carga / siguientes: Vallesco 6,2 / 3,4 s, Carmen
3,9 / 3,7 s, Ribera 1,6 / 2,0 s, Decathlon 0,6 / 0,3 s, metro 0,2 / 0,1 s.

## Cuellos de botella

### 1. `LightDepth.compose`: casi toda la GPU de la calle

Con el jugador quieto y tres segundos por variante, ms de GPU por fotograma en escritorio (una pasada):

| Escenario | Todo | Sin `LightDepth` | Sin mapa de luz | Sin lluvia |
|---|--:|--:|--:|--:|
| Vallesco al mediodía | 3,8 | **0,5** | 4,0 | no aplica |
| Vallesco, noche y lluvia | 8,8 | **0,5** | 7,6 | 7,0 |
| Ribera, canal | 2,7 | **0,5** | 4,8 (ruido) | no aplica |
| Carmen al anochecer | 7,2 | **0,5** | 6,8 | no aplica |

- **Mecanismo, visto en el código.** `compose` ordena luces y siluetas por su pie y alterna `rt.draw` y `rt.erase`. En Phaser 3.90 cada
  una abre una captura del tamaño de la capa y la vuelca entera (`DynamicTexture.beginDraw`/`endDraw`). Son decenas de volcados de
  vista completa: 126 cambios de destino de render por fotograma con lluvia, frente a 1 en interiores.
- **También en CPU:** es el sistema más caro en los cuatro exteriores. Con la CPU a 4×, 5,3 ms de media y picos de 33 con lluvia.
- A mediodía sigue costando 3,3 ms, con las farolas apagadas. Qué luces quedan encendidas a esa hora está por comprobar.

### 2. Entrar en un barrio congela la imagen

El peor fotograma al entrar dura lo mismo que la carga: es un solo bloqueo. En escritorio, 0,7–1,6 s en Vallesco y 0,4–0,5 s en Ribera;
los interiores, menos de 0,1 s. Entre el 91 % y el 99 % de ese tiempo, en los exteriores, ocurre antes de acabar `create`. No está desglosado por dentro:
falta una traza que separe suelo, edificios, props y luz. Se mide con `teleport`; en el juego lo cubre un fundido, que no quita el parón.

### 3. El mapa de luz se repinta entero al anochecer

`Lighting.paintLightmap` corre cuando cambia el cielo, casi cada minuto de juego (un segundo real) a esa hora: hasta 4,5 ms en escritorio y 35 ms
con la CPU a 4×. Junto con `LightDepth` explica que Carmen no aguante ninguna pasada en el móvil emulado. Ya se vio en H-016
(`docs/AGENT-HARNESS.md`), donde se quitó el rehorneado de ventanas; esto es lo que quedó.

### 4. Picos sueltos al aparecer gente

Con la CPU a 4×, `HdCache.pump` llega a 41,6 ms, `crowd.update` a 24,6 y `street.update` a 22,5, muy por encima de su media (≤ 1,3). En escritorio no pasan
de 4,7 ms.

### Lo que no es un cuello

- **La lluvia:** 364 gotas cuestan 0,09 ms de CPU; apagarla ahorra 1,9 ms de GPU de 8,8.
- **Gente, tráfico y personajes:** ninguno llega a 0,25 ms de media en escritorio.
- **Interiores:** 0,4 ms de GPU y 8–16 draws.

### Sin causa atribuida

Vallesco al mediodía tuvo un fotograma suelto de 59 ms y otro de 100 en escritorio (pasadas 1 y 3). Ningún sistema medido pasó de 5 ms en
ese escenario, así que puede ser el recolector de memoria, el navegador o el equipo. Hace falta una traza para decirlo.

## Prioridades

| # | Qué | Por qué | Cómo se sabrá que funciona |
|--:|---|---|---|
| 1 | Agrupar los volcados de `LightDepth`, con la misma imagen | Hasta el 95 % de la GPU en la calle y lo primero en CPU | `lluvia` ≤ 3 ms de GPU y ≤ 20 cambios de destino; capturas idénticas |
| 2 | Trazar y trocear la carga de los barrios | Bloqueos de 0,4–1,6 s | Ningún fotograma > 100 ms al entrar en escritorio |
| 3 | Repartir o acotar `paintLightmap` | Picos cada segundo al anochecer | Pico ≤ 16 ms con la CPU a 4× |
| 4 | Limitar de verdad `HdCache.pump` y los picos de `street`/`crowd` | Tirones al andar | Picos ≤ 10 ms con la CPU a 4× |
| 5 | Medir en un móvil real | La GPU móvil no está medida | Los seis escenarios en un teléfono concreto |

Los umbrales son propuestas, no mediciones. Ninguna prioridad pide cambiar la dirección artística ni la nitidez: el zoom sigue siendo entero y las texturas, sin interpolar.
Conviene hacer la 1 antes de añadir ninguna luz nueva: hoy cada luz tapada por alguien puede sumar volcados.

## Límites

- Un solo equipo, tres pasadas y Chrome sin ventana. Hay variación entre pasadas, sobre todo en móvil: Carmen dio entre 42,5 y 57,8 FPS.
- Es la versión de desarrollo, sin minificar. La publicada no expone `window.lifesim` y no se ha medido.
- El azar tiene semilla, pero la simulación depende del ritmo de fotogramas: dos pasadas se parecen, no son idénticas.
- El tiempo de GPU depende también de la frecuencia a la que esté la tarjeta: vale para comparar en el mismo equipo.
- «Alta ocupación» es la máxima que el juego pone: 25 personas en Decathlon y 12 en el andén en ese momento. No se ha forzado más gente.
