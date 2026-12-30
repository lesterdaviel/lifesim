# GFX-01 · Detalle urbano procedural y batching

Piloto en Vallesco (`urbanDetail: true` en `data/vallesco.ts`). Otro distrito se enciende con la misma marca.

## Cómo funciona

- `systems/UrbanDetail.ts` decide qué va dónde, con semilla por posición y sin Phaser. Cada pieza sigue una regla: arqueta de
  agua junto al portal, cámara de telecomunicaciones en el bordillo, contadores y buzones junto al portal, carteles en los
  locales, grietas cerca de los árboles, maleza en los callejones.
- `world/UrbanDetailArt.ts` dibuja un solo atlas y lo hornea en el suelo ya existente: ningún GameObject por detalle. Sólo
  los cables aéreos son imágenes propias (una por sector de 256 px), porque pasan por encima de la gente. El mobiliario
  repetido (papeleras, bancos, mesas de terraza, aparcabicis, contenedores) alterna variantes de su textura.
- `world/SectorCull.ts` deja de pintar props y cables fuera de cámara, por sectores de 128 px. Usa `cameraFilter` y no
  `visible`, que leen otros sistemas y `LightDepth`. Vale para todos los sitios, no sólo para Vallesco.
- No cambian props, colisiones, portales, puntos ni medidas del mapa (`scripts/check-urban-detail.ts`).

## Rendimiento

Commit anterior (`d77fb8e`) contra este cambio, en tandas alternadas en la misma máquina: mediana de 4 pasadas por lado.
Se comparan así, y no con la tabla de GFX-00, porque entre sesiones la máquina varía más que el cambio.

| Escenario | FPS | Render ms | GPU ms | Draws | Objetos fuera de cámara | Carga ms |
|---|--:|--:|--:|--:|--:|--:|
| Escritorio · mediodía | 59,9 → 59,9 | 0,84 → 0,85 | 3,7 → 2,3 | 30 → 24 | 611 → 416 | 928 → 997 |
| Escritorio · lluvia de noche | 59,9 → 59,9 | 1,61 → 1,92 | 9,5 → 8,2 | 82 → 77 | 725 → 520 | 720 → 768 |
| Escritorio · anochecer | 59,9 → 59,9 | 1,37 → 1,07 | 6,7 → 4,7 | 54 → 46 | 605 → 378 | 749 → 817 |
| Móvil emulado · mediodía | 46 → 52 | 7,8 → 6,0 | 7,0 → 5,2 | 31 → 26 | 620 → 442 | 5194 → 5804 |
| Móvil emulado · lluvia de noche | 40 → 41 | 12,9 → 12,5 | 13,4 → 12,7 | 82 → 78 | 696 → 527 | 4299 → 3544 |
| Móvil emulado · anochecer | 40 → 53 | 11,2 → 7,9 | 12,7 → 9,3 | 67 → 58 | 607 → 410 | 4454 → 3731 |

- Firme: menos draws y unos 170–230 objetos menos fuera de cámara, en los seis casos.
- Orientativo: los ms. La GPU cambia de reloj y el móvil es Chrome con la CPU ×4, no un teléfono.
- Coste: unas 20–24 texturas y menos de 1 MB más; en escritorio, 0,1–0,2 ms más de `update` y 50–70 ms más de carga.
- Sin resolver: el móvil emulado sigue sin ser estable a 30 FPS (0–1 de 4 pasadas). Lo que pesa es `LightDepth`,
  prioridad 1 de GFX-00, que aquí no se toca.

## Fuera de este piloto

Persianas, balcones, copas de árbol y señales de tráfico ya variaban (`ResidentialArt`, `UrbanFinish`) y no se han rehecho.
Los edificios con volumen (`volume`) y los que miran al norte no reciben piezas de fachada.
