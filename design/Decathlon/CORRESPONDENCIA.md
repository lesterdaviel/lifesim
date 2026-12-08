# Decathlon · correspondencia plano → juego (Alpha-08)

Fuentes que se han abierto de verdad (en esta carpeta):

| Archivo | Qué es | Para qué se usa |
|---|---|---|
| `217426dc-49c3-4ac3-8bbf-39a1f0f320f1.png` | Plano por secciones de Decathlon San Sebastián de los Reyes, con leyenda de colores | **Fuente principal**: distribución, adyacencias, pasillos, entrada y colores de familia de los carteles (`world/StoreArt` `SIGN_FAMILIES`) |
| `08556bb0-b853-4ef1-aca3-85134542b140.png` | Foto de la pared de bicis de Segunda Vida | Soportes de bicis de colores (`bike-stand`) y el pro shop de arriba a la derecha |
| `b0844631-862f-4426-932b-9fb0ee2dc9cc.png` | Foto de un mural de textil doblado («clima cálido», 9,99) | Mural de Sportswear (texto del `look`) y densidad de las baldas |
| `31edf852-d902-4cd5-a69f-b6379e47d7d0.png` | Foto de raqueta y textil: murales densos, expositor azul y cubo amarillo de promoción | Cubos `promo-bin` al borde del pasillo |
| `8b6496bb-10c4-4a32-98d1-d8938f97c296.png` | Foto de la fachada: listones de madera, franja azul y logotipo | **Aplicada en Alpha-09**: la calle Polígono Norte (`data/poligonoNorte.ts`), con la nave de listones, el rótulo blanco, la franja azul y la planta baja de cristal (`world/StoreArt` `drawMegastore`) |
| `97bd2945-76b3-4804-be43-c805731ff522.png` | Foto de camping: tienda blanca y gris montada en el suelo, techo oscuro con líneas de luz | Tercera variante de `camping-tent` (blanca con doble techo gris); tubos de luz en hilera sobre los pasillos |
| `9cb4e2ad-43b9-4b0d-83ed-3db1ae7a0898.png` | Foto de un pasillo de góndolas largas y llenas, suelo de hormigón claro | Góndolas `shelf-run` / `shelf-front` en tramos continuos, con producto denso y una gama por familia; suelo de pasillo `h` |
| `fm.jpeg`, `fm (3).jpeg`, `fm (4).jpeg` | Fotos de material de fitness: cintas de perfil sobre esteras grises, fila de bicis y elípticas ante mamparas blancas, torre de lubricantes, atril «Zona test», caja de esterillas DF920, cesta; camino de tarima clara | **DEC-FIT-01**: sección `fitness-mat` (esquina inferior izquierda): `fit-treadmill`, `fit-bike`, `fit-partition`, `fit-oil-stand`, `fit-test-sign`, `fit-mat-box`, `shop-basket` y el suelo `j` (world/StoreArt) |
| `fm (2).jpeg` | Foto de la estantería gris perforada de kits de musculación («Primer Precio Técnico 29,99», KIT BAR 20 KG) y la góndola de combas y gomas (2,99) | **DEC-FIT-01**: `fit-kit-shelf` y `fit-rope-gondola` |
| `cic.jpeg` | Foto de ciclismo de carretera: podio de techo negro y zócalo gris con maniquí agachado en bici (casco blanco, chaleco amarillo, mangas azules), panel retroiluminado de bosque, etiqueta roja 4499, textil ciclista al fondo (lama perforada, cartel amarillo «Deporte de calidad a precio accesible», banderola azul «Ciclismo») | **DEC-CYC-01**: sección `ciclismo`: `cyc-podium`, `cyc-apparel` (0 barra de maillots con maniquí, 1 lama con cartel amarillo) y el cartel colgado de la sección |
| `cic (2).jpeg` | Foto del pasillo de ciclismo: peana blanca perforada con la bici de frente y su 3999 rojo, pared de cascos con «Primer Precio Técnico 24,99», tarimas bajas con bicis de perfil (269/399), rodillo con cartel rojo y atril con tableta, torre de gafas y cajas de bici | **DEC-CYC-01**: `cyc-plinth` (con el terminal de compra de la bici en su etiqueta), `cyc-helmet-wall`, `cyc-bike-deck`, `cyc-trainer`, `cyc-tablet-stand`, `cyc-glasses-tower`, `cyc-box-stack` |
| `taller.jpeg` | Foto del **exterior** del taller de bicis (sólo lo que se ve desde la tienda): suelo de vinilo azul, mostradores azules de tapa gris (portátil, carteles de temporada, QR), atril «Clientes con cita previa», mamparas blancas perforadas con la pantalla de «Mantenimiento y reparación» (34,99 / 59,99) y el contador «El mes pasado cuidamos 310020 productos», soporte de reparación gris, isla azul, bicis en soportes azules, contenedores de reciclaje con cesta, cartel colgado «Taller» azul y verde | **DEC-WKS-01**: taller en x 63–74, filas 34–39 (bajo ciclismo, frente a I2, junto al punto de información de I1): suelo `i`, `wks-counter`, `wks-lectern`, `wks-partition`, `wks-stand`, `wks-bike-rack`, `wks-recycle`, `wks-sign`. **El interior no sale en la foto**: banco de trabajo (`wks-bench`), soportes con bici montada y estantería de repuestos (`wks-parts`) son una distribución propia, funcional, no la real. Sistema: `systems/BikeWorkshop.ts` |
| `caf.jpeg` | Foto de la cafetería al fondo del pasillo de la entrada: frente de listones de madera con el rótulo negro «Bistro café sport», persiana metálica de la barra y tele negra; mesas redondas blancas con sillas de plástico menta; mesas altas de tapa de madera con taburetes metálicos menta junto a una jardinera; plantas en macetas; suelo de hormigón; a la derecha, el muro azul de «¡Bienvenidos!» con el círculo verde de «Recogida de pedidos» | **DEC-03**: Bistro café sport en x 68–74, filas 44–49 (abajo a la derecha, bajo el taller): `caf-counter` (cafetera, caja, vitrina), `caf-sign` colgado sobre el pasillo, `caf-panel` con la tele, `caf-table` + `caf-chair-left/right`, `caf-high-table` + `caf-stool`, `plant`, y `caf-welcome` junto al paso de la puerta. La barra se pide en la caja (para llevar, catálogo `bistro-decathlon`); sentado, servicio de mesa (systems/TableService, carta `bistro-decathlon`) |
| `../references/uniforms/*.webp` | Fotos del uniforme (Alpha-07) | Chaleco del personal, sin cambios |

No hay foto de zapatillas ni de la pista de pádel: el calzado y la pista salen sólo del plano.

Ninguna imagen se usa como textura: todo se dibuja por código.

## Rejilla

Nave de 83 × 52 tiles (`data/decathlon.ts`; 76 × 46 hasta DEC-02, que añade debajo la línea de cajas: filas 0–43 sin
cambios, 44–49 nave sólo en x 41..74, 50 puerta, 51 muro; DEC-04 amplía de la fila 40 abajo siete columnas a la
derecha, x 75–81, para la cafetería; encima de esa franja, muro). Distribución en datos: `data/decathlonLayout.ts`. El plano mide ~1230 × 685 px: 1 tile ≈ 16 px de plano en horizontal y
≈ 15 px en vertical. Las coordenadas son una lectura del plano, no una medida: se ha respetado primero el orden y la
adyacencia de las secciones y la posición de pasillos y entrada.

## Secciones

| Plano | Sector (`SECTORS`) | Tiles (x0,y0–x1,y1) |
|---|---|---|
| Raqueta (arriba izq., con el rectángulo alto) | `raqueta-padel` + pista de pádel 6 × 12 | 1,2–8,16 |
| Running | `running` | 9,2–17,10 |
| Probadores (proba.jpeg, probas.jpeg) | `probadores` (11 cabinas: 1–5, 1, accesible, 6–9; `fittingRooms` de decathlonLayout.ts, cabinas en x 19–29, fila 3) | 18,2–30,6 |
| Sportswear | `sportswear` (DEC-02: bajo los probadores) | 18,7–23,10 |
| Montaña JR | `montana-jr` (DEC-02: bajo los probadores) | 24,7–30,10 |
| Montaña mujer / Hombre | `montana-mujer`, `montana-hombre` | 31–44, 2–10 |
| Camping (arriba) | `camping` (DEC-02: se queda el hueco de mochilas y fútbol, sin muebles nuevos) | 45,2–60,10 |
| Pro shop de segunda vida | `segunda-vida` | 63,2–74,12 |
| Ciclismo | `ciclismo` | 63,15–74,33 |
| Raqueta (banda central) | `raqueta` | 11,14–20,20 |
| Dep. Agua | `agua` | 21,14–29,20 |
| ESCALADA | `escalada` | 32,14–33,20 |
| Calzado Mujer / Hombre | `calzado-mujer`, `calzado-hombre` | 34–44, 14–20 |
| Camping (banda central) | `camping-2` | 47,14–53,20 |
| mochilas | `mochilas` (DEC-02: antes 55,2–58,10) | 54,14–56,20 |
| accesorios | `accesorios` (DEC-02: comparte el bloque con mochilas) | 57,14–60,20 |
| Kids / Underwear | `kids` | 11,23–20,28 |
| Roller | `roller` | 21,23–24,28 |
| Baloncesto | `baloncesto` | 25,23–29,25 |
| Fútbol | `futbol` (DEC-02: antes 59,2–60,10; junto a roller y baloncesto) | 25,26–29,28 |
| Minoritarios | `minoritarios` | 32,23–38,28 |
| Caza | `caza` | 39,23–44,28 |
| Pesca | `pesca` | 47,23–53,28 |
| Colectivos (bloque derecho) | `colectivos` | 54,23–60,28 |
| Fitness mujer | `fitness-mujer` | 1,18–8,32 |
| Fitness Mat | `fitness-mat` (suelo de goma) | 1,34–8,40 |
| Fitness Hombre | `fitness-hombre` | 11,33–19,40 |
| Barco + kayak | `kayak` | 20,33–25,40 |
| Golf / Golf Textil | `golf` | 28,33–35,40 |
| Equitación | `equitacion` | 36,33–39,40 |
| Salud y accesorios | `salud` | 40,33–47,40 |
| SWIM PRO | `natacion` | 51,33–60,40 |
| Cajas (abajo der., flechas I1/I2 del plano) | DEC-02: 6 con cajero (cliente c, mostrador c+1, cajero c+2, c = 47…62, fila 46; cola c,44–45) y 2 de autopago (42 y 44, máquina en la fila 47) | 41–66, 44–49 |
| Taller (sin rótulo propio en el plano: el hueco del lateral derecho frente a I2) | DEC-WKS-01: servicio, no sección de venta (sin `SECTORS`, como las cajas): recepción filas 37–39 con suelo azul, zona técnica 34–36 tras las mamparas, paso de personal x 71–72 | 63,34–74,39 |
| Cafetería (sin rótulo en el plano: la esquina de abajo a la derecha, tras I1, a la derecha de SWIM PRO y bajo el taller) | DEC-03: Bistro café sport, servicio (sin `SECTORS`): barra arriba (barista en la fila 44, mostrador en la 45), tres mesas de dos y la mesa alta del descanso del personal. DEC-04: la nave se amplía a la derecha de la fila 40 abajo (x 75–81, 83 de ancho) y la cafetería, igual, pasa ahí; el muro de «¡Bienvenidos!», las bolsas kraft y el tótem van contra el muro de arriba de la ampliación | 75,44–81,49 |
| Vestíbulo de la puerta | DEC-04: entre la caja 6 (quien cobra en x 64) y la cafetería, sin muebles; el pasillo `salida` llega hasta x 74 | 65,44–74,49 |
| Salida y puerta | pasillo `salida` 45,47–66,49; puerta 67,50 (entrada y salida); taquilla 72,40, información 66–67,40 | 45–74, 40–50 |

## Interpretaciones y diferencias

- **Pista de pádel:** el plano no la rotula. Se lee como el rectángulo alto dentro de Raqueta, arriba a la izquierda.
- **Golf Textil** se ha juntado con Golf, y la **Equitación** de la banda central, con la de abajo: en el plano son
  tiras muy estrechas que a 1 tile por persona no caben como sección propia.
- **Fútbol** (DEC-02) baja a la banda central, junto a roller y baloncesto; **mochilas**, al bloque de accesorios.
- **Pasillo sur:** en el plano está a ~0,75 de la altura; aquí, a ~0,65, para dar a la banda de abajo sitio para
  máquinas de fitness y kayaks.
- **Entrada:** abajo a la derecha, como en el plano. La fila inferior del plano es el pasillo de cajas, de punta a punta
  (`cajas-acceso`, 1,41–74,43); debajo, desde DEC-02, la línea de cajas y la salida. Una sola puerta, de entrada y de
  salida: la segunda puerta del plano queda fuera de alcance.
