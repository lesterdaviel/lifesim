# GFX-02 · Sol direccional y oclusión ambiental

## Cómo se reparte

| Qué | Dónde | Cuándo se calcula |
|---|---|---|
| Lado, largo, fuerza y color de la sombra | `systems/Sunlight` | Cada minuto de juego; barato |
| Sombras de edificios, mobiliario, árboles y vuelos de fachada | Mapa de luz (`world/Lighting.castShadows`) | Sólo si el cambio se nota (`perceptible`) |
| Oclusión: costados, espaldas, rincones y puertas | Horneada en el suelo (`ambientOcclusion`, cacheada por sitio) | Una vez por visita |
| Contacto de cada prop | Horneado, con la base medida en su dibujo (`LocationBuilder.footOf`) | Una vez por textura |
| Personas y vehículos en marcha | Una imagen propia por personaje o vehículo | Al moverse |

- **Directa e indirecta.** `sun.strength` es la luz directa: baja con nubes y niebla. La sombra es la luz del cielo sin ella:
  violeta con el sol bajo, azul a mediodía, gris con nubes. Nunca es más clara que lo iluminado.
- **Horneado contra dinámico.** Lo horneado es oclusión y no depende del sol. Los vuelos de fachada ya traían pintada su
  sombra: la del sol empieza donde acaba ésa.
- **Sin acumular.** Las sombras del mapa se pintan opacas, de clara a oscura: donde se cruzan manda la más oscura. Quien está a
  la sombra de un edificio no echa otra.
- **Cuándo se repinta.** Tres niveles de color o dos píxeles de sombra, comparado con lo último pintado.
- **`QUALITY.shadowDetail`.** 0: edificios y lo que lleva `cast`. 1: además mobiliario, fachadas y vehículos. 2: con penumbra.

## Rendimiento

`npm run bench:gfx`, `d57a678` contra este cambio, tandas alternadas, mediana de 4 pasadas de 8 s por lado.

| Escenario | FPS | Render ms | GPU ms | Draws | Carga ms | Repintados | Pico del mapa ms |
|---|--:|--:|--:|--:|--:|--:|--:|
| Escritorio · mediodía | 60,0 → 60,0 | 0,84 → 0,87 | 2,2 → 1,9 | 22 → 22 | 992 → 963 | 3 → 1 | 2,7 → 5,0 |
| Escritorio · lluvia de noche | 59,9 → 59,9 | 1,57 → 1,57 | 7,5 → 7,2 | 79 → 74 | 742 → 855 | 7 → 2 | 1,4 → 1,3 |
| Escritorio · canal | 59,9 → 60,0 | 0,53 → 0,58 | 2,4 → 2,3 | 21 → 21 | 418 → 441 | 9,5 → 4 | 2,2 → 2,9 |
| Escritorio · anochecer | 59,9 → 59,9 | 1,01 → 1,14 | 4,8 → 5,0 | 48 → 45 | 715 → 764 | 16 → 8 | 3,4 → 5,3 |
| Móvil emulado · mediodía | 57 → 58 | 4,3 → 4,3 | 3,6 → 4,0 | 25 → 25 | 3743 → 4487 | 3 → 1 | 15,7 → 17,0 |
| Móvil emulado · lluvia de noche | 58 → 57 | 8,7 → 8,0 | 9,9 → 8,6 | 79 → 78 | 2622 → 2639 | 4,5 → 2 | 8,9 → 7,8 |
| Móvil emulado · canal | 60 → 60 | 2,8 → 2,9 | 5,7 → 5,7 | 25 → 25 | 1513 → 1582 | 11 → 4 | 8,8 → 8,8 |
| Móvil emulado · anochecer | 59 → 59 | 5,8 → 5,8 | 6,9 → 7,5 | 58 → 54 | 2840 → 2853 | 16 → 9 | 17,8 → 18,2 |

- Firme: la mitad o menos de repintados del mapa de luz, y FPS iguales.
- Coste: cada repintado con sol es más caro (hasta unos 2 ms más de pico en escritorio) y `update` sube 0,03–0,15 ms allí.
- La carga varía entre pasadas más que la diferencia; en escritorio sube unos 20–110 ms en tres de cuatro escenarios.
- El móvil es Chrome con la CPU ×4, no un teléfono: en uno real, sin verificar.

## Límites

- Una sombra que cae sobre una fachada vecina se pinta como si fuera suelo: no sube por el muro.
- La nave de Decathlon, la parroquia y el hospital conservan sus sombras de fachada pintadas; no reciben la de los vuelos.
- Bicis en marcha y puestos de eventos sólo llevan su sombra de contacto de siempre.
- Los edificios con volumen no reciben la oclusión de la puerta: su fachada es una pieza aparte.
