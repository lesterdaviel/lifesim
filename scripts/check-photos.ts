// FUN-09 · La Cámara del móvil (systems/Photos): etiquetas de cada foto, los cinco retos (una vez), los límites del
// álbum (cuántas y cuánto ocupa cada miniatura), borrar, guardar y cargar, lo roto y el peso máximo en el guardado.
import assert from 'node:assert/strict';
import {
  addPhoto, BARRIOS_NEEDED, caption, CHALLENGES, deletePhoto, emptyPhotos, parsePhotos, PHOTO_LIMITS, progress, SERIES_NEEDED, tagsOf, thumbOk,
  type FrameContext, type PhotoState,
} from '../src/systems/Photos.ts';
import { createInitialState, SaveSystem, type SaveStorage } from '../src/systems/SaveSystem.ts';

const ctx = (c: Partial<FrameContext> = {}): FrameContext => ({ buildings: [], landmarks: [], people: [], hour: 12, outdoor: true, rain: false, ...c });
const shot = (s: PhotoState, c: Partial<FrameContext> = {}, extra: { district?: string; day?: number; thumb?: string } = {}) =>
  addPhoto(s, { day: extra.day ?? 3, minute: 12 * 60, location: 'district', ...(extra.district ? { district: extra.district } : { district: 'vallesco' }), place: 'Calle Mayor', weather: 'despejado', camera: 'móvil', context: ctx(c), ...(extra.thumb ? { thumb: extra.thumb } : {}) });
// Una miniatura JPEG de verdad (cabecera válida) de un tamaño dado.
const jpeg = (chars: number): string => 'data:image/jpeg;base64,' + 'A'.repeat(chars - 'data:image/jpeg;base64,'.length);
let blocks = 0;

// A · Etiquetas: lo que sale y el momento deciden; el atardecer, sólo en la calle y sin lluvia.
{
  assert.deepEqual(tagsOf(ctx({ buildings: ['Bar El Rincón'] })), ['arquitectura']);
  assert.ok(tagsOf(ctx({ hour: 20 })).includes('atardecer'));
  assert.ok(!tagsOf(ctx({ hour: 20, outdoor: false })).includes('atardecer'), 'atardecer dentro de casa');
  assert.ok(!tagsOf(ctx({ hour: 20, rain: true })).includes('atardecer'), 'atardecer con lluvia');
  assert.ok(!tagsOf(ctx({ hour: 18 })).includes('atardecer'), 'atardecer a las seis');
  assert.ok(tagsOf(ctx({ event: 'Protesta vecinal' })).includes('acontecimiento'));
  assert.ok(tagsOf(ctx({ people: ['Sara'] })).includes('gente'));
  assert.ok(tagsOf(ctx({ hour: 23 })).includes('noche') && tagsOf(ctx({ rain: true })).includes('lluvia'));
  assert.deepEqual(tagsOf(ctx()), [], 'una calle vacía a mediodía no tiene tema');
  blocks++;
}

// B · Los cinco retos, cada uno una vez y por lo que piden; borrar la foto no quita el reto.
{
  let s = emptyPhotos();
  let r = shot(s, { buildings: ['Casa Tomás'] });
  assert.deepEqual(r.completed, ['arquitectura']);
  s = r.state;
  assert.deepEqual(shot(s, { buildings: ['Casa Tomás'] }).completed, [], 'el mismo reto dos veces');
  r = shot(s, { hour: 20.2 });
  assert.deepEqual(r.completed, ['atardecer']);
  s = r.state;
  r = shot(s, { event: 'Emergencia en la Ronda' });
  assert.deepEqual(r.completed, ['acontecimiento']);
  s = r.state;
  // Barrios: hace falta algo concreto en el encuadre en cuatro barrios distintos (una calle vacía no cuenta).
  s = shot(s, {}, { district: 'ribera' }).state;
  for (const d of ['ribera', 'velaria']) s = shot(s, { people: ['Kevin'] }, { district: d }).state;
  assert.equal(s.done.barrios, undefined, 'con tres barrios ya cuenta');
  r = shot(s, { landmarks: ['el monumento'] }, { district: 'puerta-central' });
  assert.ok(r.completed.includes('barrios'), `barrios: ${r.completed}`);
  s = r.state;
  // Serie: cinco fotos del mismo tema.
  // (Las dos de Kevin ya eran «gente»: la serie se completa en la tercera de Ada, y una sola vez.)
  const serie: string[] = [];
  for (let i = 0; i < SERIES_NEEDED; i++) { const x = shot(s, { people: ['Ada'] }); s = x.state; serie.push(...x.completed); }
  assert.deepEqual(serie, ['coleccion'], 'cinco fotos de gente no son una serie (o cuenta dos veces)');
  assert.equal(s.photos.filter((p) => p.tags.includes('gente')).length >= SERIES_NEEDED, true);
  assert.equal(Object.keys(s.done).length, CHALLENGES.length);
  const gone = s.photos.reduce((acc, p) => deletePhoto(acc, p.id), s);
  assert.equal(gone.photos.length, 0);
  assert.equal(Object.keys(gone.done).length, CHALLENGES.length, 'borrar las fotos quita los retos');
  assert.ok(progress(gone).every((p) => p.done));
  assert.equal(BARRIOS_NEEDED, 4);
  blocks++;
}

// C · Límites: como mucho PHOTO_LIMITS.max fotos (llena, no hace y lo dice); la miniatura sólo si es un JPEG que cabe;
// sin ella, la foto se guarda igual; los ids no se repiten aunque se borre.
{
  let s = emptyPhotos();
  for (let i = 0; i < PHOTO_LIMITS.max; i++) s = shot(s, {}, { thumb: jpeg(PHOTO_LIMITS.thumbChars) }).state;
  const full = shot(s);
  assert.ok(!full.ok && /lleno/.test(full.message) && full.state === s, 'con el álbum lleno se hace la foto');
  assert.ok(thumbOk(jpeg(PHOTO_LIMITS.thumbChars)) && !thumbOk(jpeg(PHOTO_LIMITS.thumbChars + 1)) && !thumbOk('data:image/png;base64,AAAA'));
  const big = shot(emptyPhotos(), {}, { thumb: jpeg(PHOTO_LIMITS.thumbChars * 4) });
  assert.ok(big.ok && big.photo!.thumb === undefined, 'una miniatura enorme entra en el álbum');
  const one = s.photos[3].id;
  const after = shot(deletePhoto(s, one));
  assert.ok(after.ok && !after.state.photos.some((p, i, a) => a.findIndex((q) => q.id === p.id) !== i), 'ids repetidos tras borrar');
  // Peso: el álbum lleno, con todas las miniaturas al máximo, cabe holgado en el guardado.
  const bytes = JSON.stringify(s).length;
  assert.ok(bytes < 260_000, `el álbum lleno ocupa ${bytes} caracteres`);
  console.log(`  álbum lleno: ${PHOTO_LIMITS.max} fotos, ${Math.round(bytes / 1024)} KB como mucho en el guardado`);
  blocks++;
}

// D · Cada foto guarda dónde, cuándo y en qué contexto, y se lee así.
{
  const p = shot(emptyPhotos(), { buildings: ['Horno San Blas'], people: ['Sara'], hour: 20 }).photo!;
  assert.equal(p.location, 'district');
  assert.equal(p.district, 'vallesco');
  assert.deepEqual(p.subjects, ['Horno San Blas', 'Sara']);
  const text = caption(p, (d) => `día ${d}`);
  for (const bit of ['Calle Mayor', 'día 3', '12:00', 'despejado', 'Horno San Blas', 'atardecer', 'móvil']) assert.ok(text.includes(bit), `falta «${bit}» en «${text}»`);
  blocks++;
}

// E · Guardar y cargar: el álbum, los retos y el contador vuelven igual; lo roto o pasado de tamaño se descarta.
{
  let s = shot(emptyPhotos(), { buildings: ['Casa Tomás'] }, { thumb: jpeg(2000) }).state;
  s = shot(s, { people: ['Ada'] }).state;
  const store = new Map<string, string>();
  const storage: SaveStorage = { read: (k) => store.get(k) ?? null, write: (k, v) => void store.set(k, v), remove: (k) => void store.delete(k) };
  const save = new SaveSystem(storage);
  assert.ok(save.save({ ...createInitialState(), photos: s }));
  assert.deepEqual(save.load()!.photos, s);
  assert.deepEqual(parsePhotos('roto'), emptyPhotos());
  const bad = parsePhotos({ photos: [{ id: 'x', day: 1, minute: 9999, location: 'district', place: 'P', tags: ['arquitectura', 'raro'], thumb: jpeg(PHOTO_LIMITS.thumbChars + 10), camera: 'polaroid' }, { nada: 1 }], seq: 0 });
  assert.equal(bad.photos.length, 1);
  assert.equal(bad.photos[0].minute, 1439);
  assert.deepEqual(bad.photos[0].tags, ['arquitectura']);
  assert.equal(bad.photos[0].thumb, undefined, 'una miniatura de más se carga');
  assert.equal(bad.photos[0].camera, 'móvil');
  assert.equal(bad.seq, 1, 'el contador por debajo de las fotos cargadas');
  const many = parsePhotos({ photos: Array.from({ length: 40 }, (_, i) => ({ id: `f${i}`, day: 1, minute: 0, location: 'd', place: 'P' })) });
  assert.equal(many.photos.length, PHOTO_LIMITS.max, 'un guardado con más fotos del máximo');
  assert.equal('photos' in createInitialState(), false, 'partida nueva con la clave');
  blocks++;
}

console.log(`check-photos: OK (${blocks} bloques)`);
