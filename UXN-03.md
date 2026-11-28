# UXN-03 · Bloqueo antidoble toque contado desde el primer fotograma

Estado: **abierto, sin implementar.** Nace de UXN-02b (hallazgo H-5 de `UXN-02.md`), por decisión del usuario:
revisarlo en un ticket independiente.

## Problema

`WorldScene.create()` fija `readyAt = this.time.now + ARRIVAL_LOCK_MS` (450 ms) con el reloj de escena del
fotograma anterior a la carga. Si el `create()` del destino tarda más que el bloqueo, los 450 ms se consumen
durante la carga. Medido con GPU real: el `create()` de `district` bloquea el hilo ~690–870 ms. Con SwiftShader,
~5,4 s. Una E o un toque que quede encolado mientras tanto se procesa en el primer fotograma, con la acción ya
libre. Es justo el doble toque que el bloqueo debe impedir.

## Evidencia previa (UXN-02b)

- `npm run test:e2e -- --only=doors --gpu`, con el arreglo de H-4 y sin H-5: «A4 cafe salir #2: la acción no
  estaba bloqueada al recuperar el movimiento».
- Prueba de H-5 (`readyAt = Infinity` en `create()` y plazo fijado en el primer `update()`): el fallo pasó de la
  salida #2 a la #12 en `doors --gpu`, pero siguió en `doors-mobile --gpu` (#2). Además rompió
  `scripts/check-cross-system.ts:111`, que exige con una expresión regular que la asignación esté junto al
  `fadeIn` de `create()`. **Revertido.**
- Sin descartar: que la comprobación `lockedAtControl` del e2e lea tarde, porque el muestreador se ejecuta después
  del bloqueo del hilo. Puede ser un falso positivo de la prueba y no del juego.

## Alcance

1. Decidir con evidencia si el bloqueo debe contar desde el primer fotograma tras la llegada.
2. Si sí: cambiar a la vez la implementación (`WorldScene.ts`, `create`/`update`) y `check-cross-system.ts:111`,
   con revisión independiente del cambio de la prueba.
3. Rehacer `lockedAtControl` en `scripts/qa/e2e.mjs` con el reloj del juego (registrado por el propio juego en el
   primer fotograma), no con el instante en que lo lee el muestreador.
4. `doors` y `doors-mobile` con `--gpu` hasta PASS (20/5 ciclos por local), y `npm run check` en PASS.

## Fuera de alcance

El coste del `create()` de `district` (ticket de rendimiento aparte), `ARRIVAL_LOCK_MS`, `TRANSITION_MS`, la
cámara y el HUD.
