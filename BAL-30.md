# BAL-30 · Economía en 30 días: tres rutinas, una estrategia dominante y una mala semana

Rama `vid-12-guia` sobre `9555e69`. No se reimplementa nada: alquiler (`Household`), empleo (`Jobs`), necesidades
(`Needs`), salud (`Health`), crédito (`Credit`) y proyectos siguen como estaban. Cambia una regla (`Jobs.casualBlocker`) y
se añade una simulación de 30 días a `scripts/simulate-budget.ts`.

Contraste con lo anterior:
- **LV-04 (estimaciones de agenda)** y **LV-10 (BALANCE/ECONOMIA)**: el bucle de Decathlon nivel 0 daba −€59 en 4 semanas.
- **LIFE-02**: hambre y comidas.
- **HEALTH-01**: salud y sueldo.
- **SIM-04**: consecuencias.
- **INTEG-01** (H-017): cierra la serie STAB. «STAB-09/10» y «evolución 02» no existen con ese nombre en el repo.

## 1. Lo medido (valores reales de `src/data` y `src/systems`)

| Qué | Valor | Fuente |
|---|---|---|
| Saldo inicial | €120; tras la tarjeta de metro, €107,50 | `INITIAL_MONEY`, `transport-machine` |
| Casa | alquiler €45 + suministros €10 cada 7 días; recargo único de €5 con 7 días de margen | `data/household.ts` |
| Contrato Decathlon nivel 0 | L·X·V de 10 a 16, €60/turno, −35 de energía; ascenso a «Responsable» (M·J·S, €84, −38) tras 4 turnos buenos | `data/jobs.ts` |
| Turno suelto | €54, 6 h, −35 de energía; se empieza de 8 a 16, de lunes a sábado, con energía ≥ 30 | `data/activities.ts` `work-decathlon` |
| Metro | €2 por trayecto con tarjeta (Vallesco ↔ Polígono Norte, 30 min) | `Transit` |
| Hambre | −6 por hora (−144 al día); comida completa +40, picoteo +15 | `Needs.ts` |
| Comida más barata | sándwich del súper, €2,20 (comida completa, +12 de energía); plato preparado, €3,20 (+16); cocinar: compra €9 + pan €0,90 → 2 platos caseros (+15), 45 min | `data/catalogs.ts`, `data/items.ts`, `cook` |
| Salud | −1 al día si no comes nada o duermes menos de 5 h; el hambre baja la salud sólo por no haber comido nada en el día | `Health.processDay` |
| Recuperación | dormir 8 h: +70 de energía; siesta 1 h: +14 | `sleep`, `nap` |
| Ocio | cena en Casa Tomás €22 (+36 de energía), caña €2,50 | `restaurant-dinner`, `bar-cana` |

**Juego real** (GPI-01, una partida jugada a mano en el día 1):
- El turno suelto pagó €54 y la tarjeta costó €12,50.
- El viaje en metro duró unos 40 minutos de juego.
- La comida pasó el hambre de 0 a 40 y la energía de 65 a 81.
- Los valores de la tabla se observaron así en partida.

## 2. Hallazgos

1. **Estrategia dominante (corregida): dos turnos sueltos al día.**
   - El suelto no tenía tope diario: a las 8:00 y a las 14:00 cabían dos.
   - Eso da 12 h de trabajo y €108 al día, seis días a la semana.
   - La energía lo aguanta: −70 de los turnos, +70 al dormir y +48 de tres comidas.
   - Sin contrato, 72,8 h/semana daban **€2.092 de ahorro en 30 días**, frente a €312 de la vida equilibrada con contrato.
   - Ganaba quien trabajaba cada hora.
2. **Bloqueo económico (corregido): con contrato, el turno suelto se cerraba del todo.**
   - El nivel 0 son 18 h y €180 a la semana, sin forma de añadir horas.
   - Una mala semana (enfermedad, faltas, despido) sólo se rehacía esperando a volver a firmar.
   - En la simulación, la rutina de recuperación terminaba el mes con +€96 frente a +€269 con la regla nueva.
3. **Cocinar está dominado por precio (no se toca, se documenta).**
   - Dos platos caseros cuestan €9,90 y 45 minutos; dos platos preparados, €6,40 y sin tiempo.
   - Cocinar da un plato que se comparte en las quedadas en casa (VID-09); cambiarlo es una decisión de diseño, no de balance.
4. **LV-10 corregido en un punto.**
   - El −€59 del nivel 0 suponía que nunca había ascenso.
   - Con la respuesta neutra, el ascenso llega dentro del mes (4 turnos buenos).
   - La vida equilibrada ahorra +€312 incluso con la regla anterior.
   - El −€59 sigue siendo cierto para quien no asciende, por ejemplo por llegar tarde o por fichar cansado (CHAIN-01).
5. **Espera:** el suelto se puede empezar a las 8:00, pero la tienda abre a las 9:00. Es una hora sin efecto; no se toca.
6. **Sin dinero ni para el metro no se puede ir a trabajar.**
   - Aparece en la simulación si se sigue comiendo y saliendo como si nada.
   - Comiendo lo más barato (un sándwich al día, €2,20) siempre queda para el metro.
   - No se ha añadido nada: la salida existe y la indica el aviso de Cuentas.

## 3. Cambio (parámetro de regla, no de precio)

`Jobs.casualBlocker(contrato, ahora, minutos, ledger)` lo usan los dos sitios del menú que ofrecían el suelto (`Menus`):

- **Uno al día.** Si el ledger ya tiene hoy un cobro con la etiqueta del turno suelto: «Hoy ya has hecho un turno suelto: vuelve mañana.».
- **Con contrato, se permite en los días sin turno.** La regla es la de siempre, `shiftClash`: no puede pisar un turno del contrato con el margen de descanso.
  - Se cobra a tarifa de suelto (€54), menos que el turno del contrato (€60/€84). No regala nada.
  - Los días de contrato sigue cerrado: «Pisa tu turno…».

Sin cambios de precios, sueldos, facturas, crédito ni guardado. Una partida antigua carga igual: no hay campos nuevos y el
ledger ya existía.

## 4. Antes / después (simulación acelerada, 30 días, `node scripts/simulate-budget.ts`)

La simulación es acelerada: el reloj salta de día en día, sin trayectos a pie ni esperas. Usa `Jobs.work/settle/hire`, `Household.sync/pay`, `casualBlocker`, `Activities.blocker` y los precios de `data/`.

Supuestos:
- Cada día: dormir 8 h y comer tres platos preparados. Si tras pagar la casa no quedan €20 libres, come un sándwich.
- Ocio el sábado sólo si quedan €40 libres tras pagar la casa.
- La ejecución es determinista: se corre dos veces y se compara.

| Rutina | Regla | Ahorro en 30 días | Saldo mínimo | h/semana | Sueltos | Días con la casa en `late` | Nivel final |
|---|---|---|---|---|---|---|---|
| Ahorro (contrato, mejor respuesta, suelto en cada día libre) | antes | €436,00 | €88,30 | 20,3 | 0 | 0 | Responsable |
| | después | €1.086,00 | €107,50 | 38,5 | 13 | 0 | Responsable |
| Equilibrada (contrato, respuesta neutra, suelto los sábados, cena + cañas el sábado, curso) | antes | €311,60 | €58,50 | 20,3 | 0 | 0 | Responsable |
| | después | €354,20 | €73,10 | 21,7 | 1 | 0 | Responsable |
| Recuperación (la equilibrada, pero falta del día 8 al 14 → despido el 12, vuelve a firmar el 19) | antes | €96,00 | €33,10 | 15,6 | 4 | 0 | Responsable |
| | después | €268,80 | €40,50 | 24,0 | 10 | 0 | Responsable |
| Sólo sueltos, dos al día (sin contrato) | antes | **€2.092,00** | €107,50 | **72,8** | 52 | 0 | — |
| | después | €792,00 | €107,50 | 36,4 | 26 | 0 | — |

Ahorro por hora trabajada (después):
- contrato + suelto en días libres: €6,58;
- sólo sueltos: €5,08;
- equilibrada: €3,81 (gasta en ocio y curso).

Firmar compensa frente a ir de suelto en suelto con las mismas horas. Ninguna rutina razonable deja facturas vencidas ni exige más de 48 h/semana.

Lo que el script exige (`assert`):
- con la regla nueva, ninguna rutina tiene la casa en `late` ni deudas vencidas;
- la equilibrada y la de recuperación ahorran;
- la de ahorro no pasa de 48 h/semana;
- dos sueltos al día ya no caben (como mucho, la mitad de horas que antes).

## 5. Pruebas

| Prueba | Resultado |
|---|---|
| `node scripts/simulate-budget.ts` | PASS (tabla de arriba; asserts de BAL-30 y de LV-10 sin cambios) |
| `node scripts/check-jobs.ts`, bloque BAL-30 | PASS. Sin contrato, sí; dos el mismo día, no; el de ayer no cuenta; otro cobro no cuenta; con contrato, día de turno no y día libre sí; la regla es la de `shiftClash`, sin otra |
| Mutación: quitar «uno al día» | `check-jobs` FAIL («dos el mismo día»); `simulate-budget` FAIL («dos sueltos al día siguen cabiendo»); restaurado → PASS |
| `check-economy`, `check-household`, `check-agenda`, `check-onboard`, `check-guia`, `check-work-tasks`, `check-consequences`, `check-regression`, `check-save-torture`, `check-save-slots` | PASS |
| `npm run build` | PASS |
| `node scripts/run-checks.mjs` (cadena completa; `npm run check` se cuelga aquí, H-010) | PASS: OK 178/178 en 441 s, 0 fallos |
| **Juego real en el navegador** (piloto, partida de prueba con `setClock` y el sitio fijado, permitido en QA) | PASS, en cuatro pasos (lista de abajo) |
| Cobros duplicados | No hay: un turno suelto deja una sola entrada en el ledger (`[2, "Turno suelto de reposición", 54]`), y el día de contrato el suelto no cabe |
| Partida antigua | Sin campos nuevos ni `SAVE_VERSION`; `check-save-torture` y `check-save-slots` pasan |

Juego real en el navegador, paso a paso:
1. Se firma el contrato desde el fichaje (Solicitar → Aceptar; empieza el día 2).
2. Día 2 (martes, sin turno), 9:30: «Turno suelto» habilitado. Se hace: €120 → €174 y energía 65.
3. Al volver al fichaje, deshabilitado con «Hoy ya has hecho un turno suelto: vuelve mañana.».
4. Día 3 (miércoles, con turno), 9:30: deshabilitado con «Pisa tu turno en Decathlon Polígono Norte (miércoles a las 10:00).»; «Fichar», habilitado.

## 6. Límites

- La simulación no modela trayectos a pie, esperas de metro (~12 s reales), colas ni el retraso de llegada. Mide dinero, horas y energía.
- No se ha jugado a mano un mes entero: el juego real cubre el día 1 (GPI-01) y la regla nueva en el navegador.
- Cocinar sigue dominado por precio (hallazgo 3): no se cambia sin decidir el diseño de las quedadas.
- Quien no asciende (siempre tarde o cansado) sigue en el −€59 de LV-10. Ahora puede compensarlo con sueltos en sus días libres.
