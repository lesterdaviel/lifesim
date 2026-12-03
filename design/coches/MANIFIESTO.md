# VEH-REF — manifiesto de modelos de calle

Fecha: 2 de diciembre de 2026. Datos en `src/data/vehicles.ts` (campo `model`), pintor en `src/world/VehicleArt.ts`,
comprobación en `scripts/check-car-models.ts`.

## Uso de las fotos

Las 25 fotos de esta carpeta son de Wikimedia Commons (CC BY 4.0, CC BY-SA 4.0, CC BY-SA 3.0 DE o CC0; autor y
licencia en `fuentes.csv`). Se usan sólo como **estudio** de proporciones y rasgos. Ningún píxel de una foto entra
en el juego, ni logos, emblemas, matrículas o rotulación: cada coche se dibuja por código (`VehicleArt.car`) con la
paleta del proyecto. Los ids de modelo son genéricos, sin marca.

## Modelos seleccionados (8 de 25)

| Ref | Modelo de juego | Silueta / familia | Rasgos traducidos | Largo × alto (px) | Peso |
|---|---|---|---|---|---|
| 18_fiat_500_blanco.jpg | `urbano-burbuja` | city · urbano | tres puertas, techo redondo, morro corto, faros redondos, rueda pequeña | 33 × 19 | 5 |
| 03_volkswagen_golf_gris.jpg | `compacto-clasico` | hatch · compacto | dos volúmenes, montante C grueso y casi vertical | 38 × 19 | 5 |
| 06_toyota_corolla_gris.jpg | `compacto-deportivo` | hatch · compacto | bajo, portón inclinado, capó largo, rueda grande | 40 × 19 | 3 |
| 09_seat_arona_gris.jpg | `crossover-urbano` | suv-compact · suv | crossover pequeño, techo recto, barras, molduras negras | 39 × 21 | 2 |
| 14_toyota_c_hr_blanco.jpg | `crossover-cupe` | suv-compact · suv | techo negro de contraste, luneta pequeña muy tumbada, molduras (rueda de serie: con una más grande, paso y moldura se comían el morro a 21 px de alto) | 41 × 21 | 2 |
| 16_citroen_c4_blanco.jpg | `crossover-fastback` | suv-compact · suv | largo, caída de techo larga hasta la trasera, molduras | 42 × 21 | 2 |
| 08_hyundai_tucson_blanco.jpg | `suv-medio` | suv · suv | anguloso, tres ventanillas, barras, molduras | 44 × 23 | 1,8 |
| 22_dacia_duster_gris.jpg | `suv-rustico` | suv · suv | cuadrado, techo largo, barras, molduras, trasera más alta | 42 × 23 | 1,2 |

Los pesos salen de los genéricos de la misma silueta (urbano 14→9, compacto 22→14, SUV compacto 12→6, SUV 5→2):
cada familia pesa lo mismo que antes y el reparto del tráfico no cambia.

Revisión estética: aprobada por el usuario el 2 de diciembre de 2026, sobre la hoja de contacto v2 (SUV con más
chapa y menos cristal y trasera distinta entre medio y rústico; cupé de luneta corta frente al fastback de caída larga).

## Orientaciones

El renderer de tráfico (`world/TrafficView.ts`) pinta los coches de perfil en 3/4 hacia el sur, mirando al este, y
hacia el oeste voltea el mismo sprite (`setFlipX`). No hay carriles verticales en ningún barrio: unas vistas norte y
sur no tendrían quién las use, así que **no se generan** (serían arte sin afordancia). Cada modelo tiene, por tanto,
este (dibujado) y oeste (espejo): las dos que el juego muestra.

## Paleta

Común a los 8 modelos (`MODEL_COLORS`, `MODEL_COLOR_WEIGHT`): negro `#1f2126`, blanco `#e6e2da`, gris oscuro
`#4a4f57`, plata `#9aa0a6`, gris claro `#c9ccd0` (75 % entre los cinco) y azul `#2f4f8a`, rojo `#a8262c`, verde
oscuro `#2f5a3e` (25 % entre los tres). Sólo cambia la chapa: cristal, faros, pilotos, ruedas, molduras, barras y techo
de contraste no se repintan. Una textura por modelo y color (`veh-<id>-<color>`); el espejo no crea otra. Anticlones,
modelos recientes, taxis, VTC, patrulla y autobuses: la lógica de siempre (`systems/Traffic.spawn`), sin cambios.

## Referencias no usadas en esta tanda

01 Sandero, 02 Ibiza, 04 Clio, 05 León, 07 MG ZS, 10 Mégane, 11 Focus, 12 e-208, 13 Qashqai, 15 2008, 17 Yaris Cross,
19 Yaris, 20 Sportage, 21 Corsa, 23 i20, 24 Polo y 25 Clase A. Son compactos, urbanos, crossover y SUV que repetirían
siluetas de los ocho de arriba; quedan para una segunda tanda.

## Categorías sin referencia (no se rellenan)

No hay en esta carpeta ninguna berlina de tres volúmenes, familiar, deportivo ni furgoneta. Esas siluetas siguen
siendo las genéricas de antes (`sedan`, `wagon`, `coupe`, `van`). Fotos que faltarían para ampliarlas: una berlina,
un familiar, un deportivo y una furgoneta, en 3/4 frontal y con licencia libre.
