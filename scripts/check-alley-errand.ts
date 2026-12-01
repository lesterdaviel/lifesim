// ALLEY-01 · el encargo del callejón (systems/AlleyErrand) con los ratos de siempre (systems/AlleyDeals), la policía de la
// calle (StreetLife.reportAlley → systems/Police) y el guardado: `node scripts/check-alley-errand.ts`.
// GameState (Phaser) no carga en node: el cobro único de GameState.deliverAlley (sólo paga si deliver pasa de activo a
// entregado) se prueba en el navegador; aquí, que la transición no se repite ni tras recargar.
// Control positivo: si accept no mirara `holding`, (C) crea un segundo paquete; si expire contara desde que se nota, (J)
// ve otro bloqueo; si parse no rehiciera el plazo, (M) ve el plazo estirado; si reportAlley no mandara patrulla, (H) falla.
import assert from 'node:assert/strict';
import { SAVE_KEY } from '../src/config/constants.ts';
import { ALLEY_SPOTS } from '../src/data/alleyDeals.ts';
import { REPUTATION_TRIGGERS } from '../src/data/reputation.ts';
import { getLocation, isWalkable } from '../src/systems/LocationSystem.ts';
import { AlleyDeal, alleyPath, tailOf, type Episode } from '../src/systems/AlleyDeals.ts';
import {
  accept, decline, deliver, discard, emptyAlley, episodeKey, ERRAND, errandTarget, expire, holding, isEmptyAlley, offerBlocker, otherSpot, parseAlley, report,
  type AlleyState,
} from '../src/systems/AlleyErrand.ts';
import { apply, zoneOf } from '../src/systems/Reputation.ts';
import { incidentById, recentIncidents, reportable, resetIncidents } from '../src/systems/Police.ts';
import { SaveSystem, createInitialState, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { PATROL, StreetLife, streetProfileFor } from '../src/systems/StreetLife.ts';
import { seededRng } from '../src/systems/MetroDaily.ts';
import { isPolice } from '../src/systems/Police.ts';

const loc = getLocation('district');
const [MAYOR, RELOJ] = ['servicio-mayor', 'pasaje-reloj'].map((id) => ALLEY_SPOTS.find((s) => s.id === id)!);
assert.ok(MAYOR && RELOJ, 'faltan los callejones servicio-mayor y pasaje-reloj');
const roundtrip = (s: AlleyState): AlleyState => parseAlley(JSON.parse(JSON.stringify(s)));
/** Reloj de los ratos (AlleyDeals: día × 1440) y de la partida (GameState.absMinute: (día − 1) × 1440): mismo instante. */
const toAbs = (t: number): number => t - 1440;
const packages = (s: AlleyState): number => (holding(s) ? 1 : 0);
let pass = 0;
const ok = (label: string): void => {
  pass++;
  console.log(`  ok ${label}`);
};

/** Un rato de servicio-mayor con un minuto en que el vendedor espera quieto y sin compra, y ese minuto. */
function findWaiting(deal: AlleyDeal, from = 1): { ep: Episode; t: number } {
  for (let day = from; day < from + 120; day++) {
    for (const ep of deal.plan(day).episodes) {
      for (let t = ep.start; t < ep.end; t += 0.5) {
        if (deal.phase(t) !== 'waiting') continue;
        const seller = deal.presentAt(t).find((p) => p.member.role === 'seller');
        if (seller && !seller.moving) return { ep, t };
      }
    }
  }
  throw new Error('ningún rato con el vendedor esperando en 120 días');
}

const deal = new AlleyDeal(MAYOR, loc);
const dest = new AlleyDeal(RELOJ, loc);
deal.devReset();
dest.devReset();
const { ep, t } = findWaiting(deal);
const key = episodeKey(MAYOR.id, ep.start);
const now = toAbs(t);
const beside = { tx: MAYOR.seller.tx + 1, ty: MAYOR.seller.ty };

// (A) activación: rato válido, vendedor esperando, a ≤3 tiles
{
  const r = errandTarget([deal, dest], emptyAlley(), t, now, beside);
  assert.equal(r?.action, 'offer', 'con el vendedor esperando a un tile no se ofrece');
  assert.equal(r?.episode, key);
  assert.equal(errandTarget([deal], emptyAlley(), t, now, { tx: MAYOR.seller.tx, ty: MAYOR.seller.ty + 3 })?.action, 'offer', 'a 3 tiles no se ofrece');
  ok('A · oferta con rato válido y vendedor a ≤3 tiles');
}
// (B) sin rato, lejos o con el rato acabado: nada
{
  assert.equal(errandTarget([deal], emptyAlley(), t, now, { tx: MAYOR.seller.tx, ty: MAYOR.seller.ty + 4 }), null, 'a 4 tiles se ofrece');
  assert.equal(errandTarget([deal], emptyAlley(), tailOf(ep) + 1, toAbs(tailOf(ep) + 1), beside), null, 'acabado el rato se sigue ofreciendo');
  const quiet = (ep.day + 0) * 1440 + 10 * 60; // las 10:00: nunca hay ratos por la mañana (AlleyDeals.SLOTS)
  assert.equal(errandTarget([deal], emptyAlley(), quiet, toAbs(quiet), beside), null, 'sin rato se ofrece');
  ok('B · sin episodio, lejos o acabado: sin interacción');
}
// (C) aceptar: un paquete, id del rato, destino el otro callejón, plazo 23:59 de mañana; idempotente
let accepted: AlleyState;
{
  const o = accept(emptyAlley(), MAYOR.id, key, now);
  assert.ok(o.ok);
  accepted = o.state;
  const e = accepted.errand!;
  assert.equal(packages(accepted), 1);
  assert.equal(e.id, `alley:${key}`);
  assert.equal(e.to, RELOJ.id, 'el destino no es el callejón contrario');
  assert.equal(otherSpot(RELOJ.id), MAYOR.id);
  assert.equal(e.deadline, (Math.floor(now / 1440) + 2) * 1440 - 1, 'el plazo no es las 23:59 del día siguiente');
  assert.equal(e.deadline % 1440, 1439);
  assert.equal(accept(accepted, MAYOR.id, key, now + 1).ok, false, 'repetir la aceptación crea otro encargo');
  assert.equal(accept(roundtrip(accepted), MAYOR.id, key, now + 1).ok, false, 'recargar y repetir crea otro encargo');
  assert.equal(accept(accepted, RELOJ.id, episodeKey(RELOJ.id, ep.start + 1), now + 2).ok, false, 'con un paquete encima se acepta otro');
  assert.equal(packages(roundtrip(accepted)), 1, 'recargar duplica o pierde el paquete');
  assert.equal(errandTarget([deal], accepted, t, now, beside), null, 'tras aceptar se vuelve a ofrecer');
  ok('C/D · un paquete, destino contrario, plazo 23:59 de mañana, aceptación idempotente');
}
// (E) receptor accesible: el punto de entrega es suelo pisable, se llega andando desde las bocas y se ofrece en plazo
{
  for (const s of [MAYOR, RELOJ]) {
    assert.ok(isWalkable(loc, s.seller.tx, s.seller.ty), `${s.id}: el punto de entrega no es pisable`);
    for (const e of s.entries) assert.ok(alleyPath(loc, e, s.seller), `${s.id}: no se llega andando al punto de entrega desde (${e.tx}, ${e.ty})`);
  }
  const at = { tx: RELOJ.seller.tx, ty: RELOJ.seller.ty + 1 };
  const e = accepted.errand!;
  // Haya rato en el destino o no (a las 10:00 nunca hay): la entrega está.
  const morning = (Math.floor(e.acceptedAt / 1440) + 1) * 1440 + 600;
  assert.equal(errandTarget([deal, dest], accepted, morning + 1440, morning, at)?.action, 'drop', 'sin rato en el destino no se puede entregar');
  assert.equal(errandTarget([deal, dest], accepted, e.deadline + 1440, e.deadline, at)?.action, 'drop', 'a las 23:59 del plazo no se puede entregar');
  assert.equal(errandTarget([deal, dest], accepted, e.deadline + 1441, e.deadline + 1, at), null, 'fuera de plazo se ofrece entregar');
  assert.equal(errandTarget([deal, dest], accepted, morning + 1440, morning, { tx: MAYOR.seller.tx, ty: MAYOR.seller.ty }), null, 'se ofrece entregar en el origen');
  ok('E · punto de entrega pisable, alcanzable y sólo en destino y plazo');
}
// (F) entrega: una vez, sin cobro repetido al repetir ni al recargar
{
  assert.equal(deliver(accepted, MAYOR.id, now + 30).ok, false, 'se entrega en el origen');
  const o = deliver(accepted, RELOJ.id, now + 30);
  assert.ok(o.ok);
  assert.equal(o.state.errand!.status, 'delivered');
  assert.equal(packages(o.state), 0, 'tras entregar sigue el paquete');
  assert.equal(deliver(o.state, RELOJ.id, now + 31).ok, false, 'se cobra dos veces');
  assert.equal(deliver(roundtrip(o.state), RELOJ.id, now + 31).ok, false, 'recargar permite cobrar otra vez');
  assert.equal(accept(o.state, MAYOR.id, key, now + 32).ok, false, 'el mismo rato vuelve a encargar tras entregar');
  assert.equal(ERRAND.pay, 60);
  ok('F · entrega única (activo → entregado) y 60 €');
}
// (G) rechazar: nada cambia salvo que ese rato no lo vuelve a ofrecer; otro rato sí
{
  const s = decline(emptyAlley(), key);
  assert.equal(packages(s), 0);
  assert.equal(s.errand, undefined);
  assert.deepEqual(s.blocked, {});
  assert.equal(offerBlocker(s, MAYOR.id, key, now), 'rechazado');
  assert.equal(offerBlocker(s, MAYOR.id, episodeKey(MAYOR.id, ep.start + 1440), now + 1440), null, 'rechazar bloquea otros ratos');
  assert.equal(errandTarget([deal], roundtrip(s), t, now, beside), null, 'tras rechazar (y recargar) se vuelve a ofrecer esa noche');
  ok('G · rechazo sin consecuencias, sólo ese rato');
}
// (H) denunciar: una vez; aviso real a la policía de la calle; reputación sólo si va una patrulla, y una vez
{
  const r1 = report(emptyAlley(), key);
  assert.ok(r1.first);
  assert.equal(report(r1.state, key).first, false, 'la denuncia cuenta dos veces');
  assert.equal(report(roundtrip(r1.state), key).first, false, 'recargar permite denunciar otra vez');
  assert.equal(offerBlocker(r1.state, MAYOR.id, key, now), 'denunciado');
  // Calle con patrulla: el aviso va de verdad (dispatch) y queda apuntado como 'alley', sin víctima que denunciar en recepción.
  resetIncidents();
  const life = new StreetLife(loc, streetProfileFor('district')!, seededRng(7));
  const clock = { day: ep.day, hour: 21, minute: 0 };
  life.populate(clock, beside);
  for (let i = 0; i < 20; i++) life.update(100, clock, beside);
  const call = life.reportAlley(beside);
  assert.ok(call.sent, 'el aviso no manda ninguna patrulla');
  assert.ok(life.agents.some((a) => a.role === PATROL && a.respond?.incident === call.record), 'ninguna patrulla va al aviso');
  const rec = incidentById(call.record);
  assert.equal(rec?.kind, 'alley');
  assert.ok(recentIncidents(rec!.at).some((x) => x.id === rec!.id), 'el aviso no consta en la policía');
  assert.equal(reportable(rec!.at), undefined, 'un aviso de trapicheo se ofrece como denuncia de robo');
  const zone = zoneOf('district');
  const trig = REPUTATION_TRIGGERS['alley-report'];
  const once = apply({}, zone, trig.delta, `alley-report:${key}`, 1);
  const twice = apply(once, zone, trig.delta, `alley-report:${key}`, 1);
  assert.equal(twice[zone!]?.value, 3, 'la reputación de la denuncia no es +3 una sola vez');
  // Sin nadie libre ni sitio para una patrulla nueva: queda apuntado y `sent` es false (la escena no da reputación).
  const empty = new StreetLife(loc, streetProfileFor('district')!, seededRng(8));
  empty.populate(clock, beside);
  for (let i = empty.agents.length - 1; i >= 0; i--) if (isPolice(empty.agents[i].role)) empty.agents.splice(i, 1);
  empty.ceiling = 0;
  assert.equal(empty.reportAlley(beside).sent, false, 'sin patrulla posible se da por aceptado el aviso');
  ok('H · denuncia única, patrulla real (o apuntada sin patrulla) y +3 una vez');
}
// (I) seguir mi camino: no hay transición; el rato sigue y se puede volver a ofrecer
{
  const s = emptyAlley();
  assert.equal(errandTarget([deal], s, t + 0.5, now + 0.5, beside)?.action === 'offer' || deal.phase(t + 0.5) !== 'waiting', true);
  assert.ok(isEmptyAlley(s));
  assert.equal(deal.episodeAt(t)?.interrupted, undefined, 'ignorar corta el rato');
  ok('I · ignorar no cambia nada');
}
// (J) vencimiento: pasadas las 23:59 del plazo, vencido, sin cobro, paquete vencido; el sitio, 3 días sin ofrecer
let expired: AlleyState;
{
  const e = accepted.errand!;
  assert.equal(expire(accepted, e.deadline), accepted, 'vence antes de pasar las 23:59');
  expired = expire(accepted, e.deadline + 1);
  assert.equal(expired.errand!.status, 'expired');
  assert.equal(packages(expired), 1, 'el paquete vencido desaparece');
  assert.equal(deliver(expired, RELOJ.id, e.deadline + 2).ok, false, 'se entrega vencido');
  const late = expire(accepted, e.deadline + 5000);
  assert.deepEqual(late.blocked, expired.blocked, 'el bloqueo depende de cuándo se nota el vencimiento');
  assert.equal(expire(expired, e.deadline + 9999), expired, 'vencer dos veces cambia algo');
  const back = roundtrip(expired);
  assert.equal(back.errand!.status, 'expired', 'el vencido vuelve activo al recargar');
  assert.equal(deliver(back, RELOJ.id, e.deadline + 2).ok, false);
  ok('J · vencimiento a las 23:59, sin cobro, paquete vencido persistente');
}
// (K) descartar el vencido (sólo el vencido) y (L) bloqueo de tres días del sitio que encargó
{
  assert.equal(discard(accepted).ok, false, 'se tira un paquete activo');
  const d = discard(expired);
  assert.ok(d.ok);
  assert.equal(packages(d.state), 0);
  assert.equal(discard(d.state).ok, false, 'se tira dos veces');
  assert.equal(packages(roundtrip(d.state)), 0, 'tras recargar vuelve el paquete tirado');
  const until = accepted.errand!.deadline + 1 + 3 * 1440;
  assert.equal(offerBlocker(d.state, MAYOR.id, 'x', until - 1), 'bloqueado');
  assert.equal(offerBlocker(roundtrip(d.state), MAYOR.id, 'x', until - 1), 'bloqueado', 'el bloqueo no sobrevive a recargar');
  assert.equal(offerBlocker(d.state, MAYOR.id, 'x', until), null, 'el bloqueo dura más de tres días');
  assert.equal(offerBlocker(d.state, RELOJ.id, 'x', until - 1), null, 'el bloqueo alcanza al otro callejón');
  // Con el vencido sin tirar, ninguno ofrece (un paquete a la vez); tirado, el otro sí.
  assert.equal(offerBlocker(expired, RELOJ.id, 'x', until - 1), 'ya llevas un paquete');
  ok('K/L · descarte del vencido y bloqueo de tres días del vendedor original');
}
// (M) guardado: compatibilidad, lo mal formado y lo tocado
{
  assert.deepEqual(parseAlley(undefined), emptyAlley());
  for (const junk of [null, 3, 'x', [], { errand: { id: 'a' } }, { errand: { ...accepted.errand, from: 'nope' } }, { errand: { ...accepted.errand, status: 'raro' } }]) {
    assert.equal(parseAlley(junk).errand, undefined, `basura aceptada: ${JSON.stringify(junk)}`);
  }
  const stretched = parseAlley({ ...accepted, errand: { ...accepted.errand, deadline: accepted.errand!.deadline + 99999 } });
  assert.equal(stretched.errand!.deadline, accepted.errand!.deadline, 'un plazo tocado en el guardado se estira');
  const discardedActive = parseAlley({ ...accepted, errand: { ...accepted.errand, discarded: true } });
  assert.equal(packages(discardedActive), 1, 'un activo marcado como tirado pierde el paquete');
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: createInitialState() }));
  assert.equal(save.load()?.alley, undefined, 'una partida anterior carga con encargo');
  for (const s of [accepted, expired, decline(emptyAlley(), key)]) {
    store.set(SAVE_KEY, JSON.stringify({ version: 12, savedAt: 0, state: { ...createInitialState(), alley: s } }));
    assert.deepEqual(save.load()?.alley, s, 'el encargo no vuelve igual del guardado');
  }
  ok('M · guardado compatible, robusto e idempotente');
}
// (N) los ratos siguen igual para los NPC: sin `engaged`, quedarse mirando corta; con él (la oferta abierta), no
{
  const a = new AlleyDeal(MAYOR, loc);
  a.devReset();
  const w = findWaiting(a);
  const close = { tx: MAYOR.seller.tx + 1, ty: MAYOR.seller.ty };
  for (let x = w.t; x < w.t + 8; x += 0.1) a.observe(x, close, [], true);
  assert.equal(a.episodeAt(w.t + 8)?.interrupted, undefined, 'con la oferta abierta el rato se corta por mirar');
  for (let x = w.t + 8; x < w.t + 16; x += 0.1) a.observe(x, close);
  assert.equal(a.episodeAt(w.t + 16)?.interrupted?.why, 'player', 'sin la oferta, quedarse mirando ya no corta el rato');
  a.devReset();
  ok('N · reglas originales de AlleyDeals intactas fuera de la oferta');
}
console.log(`check-alley-errand: ${pass} bloques OK`);
