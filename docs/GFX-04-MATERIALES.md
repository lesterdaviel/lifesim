# GFX-04 · Materiales

Piloto en Vallesco: la plazuela del metro con su trozo de avenida y la Calle del Carmen (`materials` en `data/vallesco.ts`).
Otra zona se enciende añadiendo su rectángulo.

## Cómo funciona

- `systems/Materials.ts` (sin Phaser) tiene la tabla de 12 materiales: color del brillo, rugosidad, reflectividad, respuesta a
  la humedad, brillo, variación y luz ambiental. Cada uno trae además su propio relieve y su propio sitio donde brilla. El
  color base es el del arte que ya había debajo.
- `BuildingArt.materialZones` dice de qué es cada parte de un edificio: tejado, muro, toldo, perfil, cristal y puerta.
- `world/MaterialView.ts` hace, por zona, un mapa con el material de cada píxel, y con él pinta:

| Capa | Qué | Coste |
|---|---|---|
| Relieve | Horneado en el suelo al entrar | Ninguno por fotograma |
| Mojado | Una imagen cuya transparencia es la humedad | Un quad |
| Brillo | Una imagen; se repinta cuando el sol cambia de paso | Un quad |

- **Mojado.** El asfalto oscurece más y coge cielo a rayas; el granito, en rodales; la teja, en su esmalte. Hormigón, ladrillo,
  lona y madera oscurecen y no brillan. De noche, el reflejo de cada farola depende del suelo que tiene debajo.
- **Cristal.** Una banda de cielo en diagonal que cruza de una luna a otra; tapa menos de un cuarto y deja ver el interior.
- **Café Molinillo** pasa a ladrillo visto (`mat: 'brick'`): vale para todos los locales de estilo `coffee`, no sólo el piloto.
- En calidad baja sólo queda el relieve.
- Sin shaders: dos imágenes por zona dan el resultado sin coste medible.

## Rendimiento

`npm run bench:gfx`, el mismo código sin materiales contra este cambio, tandas alternadas, mediana de 4 pasadas de 8 s por lado.

| Escenario | FPS | Render ms | GPU ms | Draws | Carga ms | Textura MB |
|---|--:|--:|--:|--:|--:|--:|
| Escritorio · mediodía | 59,9 → 60,0 | 1,00 → 0,86 | 2,0 → 2,1 | 22 → 22 | 1253 → 1312 | 417 → 420 |
| Escritorio · lluvia de noche | 59,9 → 59,9 | 2,20 → 1,73 | 7,9 → 7,9 | 75 → 76 | 1004 → 808 | 418 → 421 |
| Escritorio · anochecer | 59,9 → 59,9 | 1,39 → 1,18 | 5,2 → 5,2 | 45 → 46 | 1014 → 782 | 419 → 422 |
| Móvil emulado · mediodía | 58 → 57 | 4,5 → 5,0 | 4,0 → 4,2 | 25 → 25 | 4489 → 4555 | 486 → 489 |
| Móvil emulado · lluvia de noche | 51 → 52 | 10,5 → 9,8 | 11,3 → 10,5 | 76 → 79 | 2815 → 3356 | 487 → 491 |
| Móvil emulado · anochecer | 56 → 58 | 6,8 → 6,7 | 7,9 → 7,3 | 54 → 55 | 3559 → 3420 | 488 → 492 |

- Firme: los mismos FPS y 3–4 MB más de textura.
- Las bajadas de render y de carga son ruido del equipo, no una mejora: este cambio sólo añade trabajo.
- El móvil es Chrome con la CPU ×4, no un teléfono: en uno real, sin verificar. Sigue sin ser estable a 30.

## Límites

- El mobiliario, los vehículos y los edificios con volumen (Olmo 3, 7 y 11) son piezas aparte: no reciben relieve, velo ni brillo.
- El agua del piloto son las láminas del suelo mojado. El canal de Ribera sigue con `world/WaterView`.
- El revoco pintado no está entre los doce: esos muros se quedan como estaban.
