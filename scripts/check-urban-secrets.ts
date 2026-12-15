// FUN-05 · Secretos del barrio (systems/UrbanSecrets, data/urbanSecrets.ts): que están en sitios reales que ya se
// miran, que salen sólo en su momento, una vez, con resultado según el contexto, y que se guardan. Falla si no.
import assert from 'node:assert/strict';
import { SAVE_KEY } from '../src/config/constants.ts';
import { CHARACTERS } from '../src/data/characters.ts';
import { URBAN_SECRETS } from '../src/data/urbanSecrets.ts';
import { getLocation } from '../src/systems/LocationSystem.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';
import { fits, parseSecrets, secretAt, secretEntry, type SecretCtx, type SecretSpot } from '../src/systems/UrbanSecrets.ts';

const D = URBAN_SECRETS;
// Día 1 = lunes (Calendar.weekIndex): 5 = viernes, 7 = domingo.
const at = (day: number, hhmm: string, o: Partial<SecretCtx> = {}): SecretCtx =>
  ({ day, minute: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)), rainy: false, found: {}, ...o });
const spotOf = (id: string): SecretSpot => D.find((d) => d.id === id)!.spot;
const found = (...ids: string[]): Record<string, number> => Object.fromEntries(ids.map((id) => [id, 1]));
let blocks = 0;

// A · Entre cinco y ocho, ids únicos, cada uno en algo que ya existe y se mira con E (o en alguien con nombre),
// ninguno da dinero, al menos uno deja nota, otro bienestar y otro un recuerdo con alguien.
{
  assert.ok(D.length >= 5 && D.length <= 8, `${D.length} secretos`);
  assert.equal(new Set(D.map((d) => d.id)).size, D.length);
  for (const d of D) {
    const s = d.spot;
    if ('npc' in s) assert.ok(CHARACTERS.some((c) => c.npc === s.npc), `${d.id}: ${s.npc} no es un personaje`);
    else {
      const loc = getLocation(s.location);
      const looks = [
        ...(loc.inspects ?? []).map((i) => ({ name: i.name, tx: i.tx })),
        ...(loc.buildings ?? []).filter((b) => b.inspect && b.doorX !== undefined && !b.enter).map((b) => ({ name: b.name, tx: b.doorX! })),
      ];
      assert.ok(looks.some((l) => l.name === s.name && (s.tx === undefined || l.tx === s.tx)), `${d.id}: «${s.name}» no se puede mirar en ${s.location}`);
    }
    assert.ok(d.variants.length >= 1 && d.variants.every((v) => v.lines.length > 0 && v.title));
    assert.ok(d.variants.every((v) => !('money' in (v.reward ?? {}))), `${d.id}: da dinero`);
    for (const need of [d.when?.found ?? [], ...d.variants.map((v) => v.when?.found ?? [])].flat()) assert.ok(D.some((x) => x.id === need), `${d.id}: pista ${need} no existe`);
  }
  const rewards = D.flatMap((d) => d.variants.map((v) => v.reward ?? {}));
  assert.ok(rewards.some((r) => r.note) && rewards.some((r) => r.mood) && rewards.some((r) => r.memory), 'tipos de hallazgo');
  assert.ok(D.some((d) => d.variants.every((v) => !v.reward?.mood && !v.reward?.memory)), 'alguno sólo deja algo que saber');
  blocks++;
}

// B · Sólo en su momento: fuera de hora, otro día o en otro sitio, nada.
{
  assert.equal(secretAt(spotOf('fuente-alba'), at(3, '07:00'), D)?.def.id, 'fuente-alba');
  assert.equal(secretAt(spotOf('fuente-alba'), at(3, '12:00'), D), null, 'la fuente a mediodía es la de siempre');
  assert.equal(secretAt({ location: 'district', name: 'Quiosco' }, at(3, '12:00'), D), null);
  assert.equal(secretAt(spotOf('surco-caja'), at(7, '17:30'), D), null, 'Surco cierra el domingo');
  assert.equal(secretAt(spotOf('surco-caja'), at(2, '17:30'), D)?.def.id, 'surco-caja');
  // La otra columna de carteles del Carmen (x 80) no esconde nada.
  assert.equal(secretAt({ location: 'district', name: 'Columna de carteles', tx: 80 }, at(3, '23:30'), D), null);
  assert.equal(secretAt(spotOf('carteles-azotea'), at(3, '23:30'), D)?.def.id, 'carteles-azotea');
  assert.equal(secretAt(spotOf('carteles-azotea'), at(3, '01:30'), D)?.def.id, 'carteles-azotea', 'cruza la medianoche');
  assert.equal(secretAt(spotOf('carteles-azotea'), at(3, '04:00'), D), null);
  blocks++;
}

// C · Cadenas: sin la pista no hay nada; con ella, sí. La noche del viernes sigue de madrugada.
{
  assert.equal(secretAt({ npc: 'ines' }, at(3, '11:00'), D), null, 'sin la postal, Inés no cuenta nada');
  assert.equal(secretAt({ npc: 'ines' }, at(3, '11:00', { found: found('buzon-postal') }), D)?.def.id, 'ines-postal');
  assert.equal(secretAt(spotOf('gaviota-patio'), at(5, '23:00'), D), null, 'sin el cartel no hay patio');
  assert.equal(secretAt(spotOf('gaviota-patio'), at(5, '23:00', { found: found('carteles-azotea') }), D)?.def.id, 'gaviota-patio');
  assert.equal(secretAt(spotOf('gaviota-patio'), at(6, '01:00', { found: found('carteles-azotea') }), D)?.def.id, 'gaviota-patio', 'sábado 01:00 es noche de viernes');
  assert.equal(secretAt(spotOf('gaviota-patio'), at(4, '23:00', { found: found('carteles-azotea') }), D), null, 'el jueves, no');
  blocks++;
}

// D · Resultados distintos según el contexto: tiempo, día de la semana y lo que ya sabes.
{
  const title = (id: string, c: SecretCtx): string | undefined => secretAt(spotOf(id), c, D)?.variant.title;
  assert.notEqual(title('fuente-alba', at(3, '07:00')), title('fuente-alba', at(3, '07:00', { rainy: true })), 'con lluvia, otra cosa');
  assert.notEqual(title('quiosco-cromos', at(3, '08:00')), title('quiosco-cromos', at(7, '08:00')), 'el domingo, otra cosa');
  assert.notEqual(title('surco-caja', at(2, '17:30')), title('surco-caja', at(2, '17:30', { found: found('carteles-azotea') })), 'con la pista, otra cosa');
  assert.ok(fits(undefined, at(1, '00:00')));
  blocks++;
}

// E · Una vez: encontrado, el sitio vuelve a lo de siempre; el diario y el guardado lo recuerdan.
{
  // (GameState.discover, que apunta una vez, no carga en node: se comprueba en el navegador.)
  const hit = secretAt(spotOf('fuente-alba'), at(3, '07:00'), D)!;
  const entry = secretEntry(hit.def, hit.variant, 3000);
  assert.equal(entry.type, 'discovery');
  assert.equal(entry.id, 'secreto:fuente-alba', 'id fijo: el diario no lo apunta dos veces');
  assert.equal(entry.id, secretEntry(hit.def, secretAt(spotOf('fuente-alba'), at(3, '07:00', { rainy: true }), D)!.variant, 9).id, 'una entrada por secreto, sea cual sea la variante');
  assert.deepEqual(secretEntry(D.find((d) => d.id === 'ines-postal')!, D.find((d) => d.id === 'ines-postal')!.variants[0], 1).npcs, ['ines']);
  // Encontrado (se guarda aparte del diario, que olvida lo más viejo), no vuelve a salir.
  assert.equal(secretAt(spotOf('fuente-alba'), at(4, '07:00', { found: { 'fuente-alba': 1 } }), D), null, 'otro día, ya no sale');
  // Guardar y cargar.
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), secrets: { 'fuente-alba': 3000 } }));
  assert.deepEqual(save.load()!.secrets, { 'fuente-alba': 3000 });
  // Partida anterior: sin la clave; rota: vacía. Ninguna tumba la carga.
  assert.equal('secrets' in createInitialState(), false);
  assert.deepEqual(parseSecrets('roto'), {});
  assert.deepEqual(parseSecrets({ a: 5, b: 'x' }), { a: 5 });
  store.set(SAVE_KEY, JSON.stringify({ ...JSON.parse(store.get(SAVE_KEY)!), state: { ...JSON.parse(store.get(SAVE_KEY)!).state, secrets: [1, 2] } }));
  assert.deepEqual(save.load()?.secrets, {}, 'secretos rotos → ninguno, la partida carga');
  blocks++;
}

console.log(`check-urban-secrets: OK (${blocks} bloques, ${D.length} secretos)`);
