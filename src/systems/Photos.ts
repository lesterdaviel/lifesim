// FUN-09 · Fotografía urbana: el álbum de la Cámara del móvil, lo que guarda cada foto y los retos. Puro: sin Phaser;
// lo usan WorldScene (el visor), ui/Phone (el álbum), SaveSystem y scripts/check-photos.ts. Lo que se ve en el encuadre
// lo decide la escena (edificios, sitios con nombre, gente, un acontecimiento); aquí se etiqueta, se guarda y se cuenta.

/** Límites del álbum: cuántas, de qué tamaño la miniatura y cuánto puede ocupar cada una en el guardado. */
export const PHOTO_LIMITS = { max: 24, thumbW: 96, thumbH: 64, thumbChars: 9_000, subjects: 6 } as const;

export type PhotoTag = 'arquitectura' | 'atardecer' | 'acontecimiento' | 'gente' | 'noche' | 'lluvia';
export const TAG_LABEL: Readonly<Record<PhotoTag, string>> = {
  arquitectura: 'arquitectura', atardecer: 'atardecer', acontecimiento: 'acontecimiento', gente: 'gente', noche: 'noche', lluvia: 'lluvia',
};
export type CameraKind = 'móvil' | 'compacta' | 'réflex';

export interface Photo {
  id: string;
  /** Día de partida y minuto del día (0–1439). */
  day: number;
  minute: number;
  /** Dónde: la localización, su barrio (data/districtIdentity) y cómo se llama el sitio. */
  location: string;
  district?: string;
  place: string;
  /** El tiempo que hacía (systems/Weather, en palabras). */
  weather: string;
  /** Lo que sale en el encuadre, por su nombre («Fuente de la plaza», «Sara»…). */
  subjects: string[];
  tags: PhotoTag[];
  camera: CameraKind;
  /** Miniatura JPEG (data URL), o nada si no se pudo sacar o no cabía. */
  thumb?: string;
}

export type ChallengeId = 'arquitectura' | 'atardecer' | 'acontecimiento' | 'barrios' | 'coleccion';
export interface ChallengeDef { id: ChallengeId; name: string; how: string }
export const CHALLENGES: readonly ChallengeDef[] = [
  { id: 'arquitectura', name: 'Fachadas', how: 'Una foto con un edificio o un monumento en el encuadre.' },
  { id: 'atardecer', name: 'Hora dorada', how: 'Una foto en la calle entre las 19:30 y las 21:00, sin lluvia.' },
  { id: 'acontecimiento', name: 'Lo que pasa', how: 'Una foto de algo que esté pasando en la calle: una pelea en el patio, una protesta, una emergencia.' },
  { id: 'barrios', name: 'Cuatro barrios', how: 'Fotos con algo concreto en el encuadre en cuatro barrios distintos.' },
  { id: 'coleccion', name: 'Serie', how: 'Cinco fotos del álbum con un mismo tema (arquitectura, gente, noche…).' },
];
export const BARRIOS_NEEDED = 4;
export const SERIES_NEEDED = 5;
/** Lo que se aprende de fotografía (systems/Study, skill 'foto') con cada reto cumplido, una vez: un poco. */
export const SKILL_PER_CHALLENGE = 3;

export interface PhotoState {
  v: 1;
  photos: Photo[];
  /** Reto → día en que se cumplió (se queda aunque luego se borre la foto). */
  done: Partial<Record<ChallengeId, number>>;
  /** Contador para los ids (nunca se repite, aunque se borre). */
  seq: number;
}

export const emptyPhotos = (): PhotoState => ({ v: 1, photos: [], done: {}, seq: 0 });

/** Lo que la escena ve en el encuadre y el momento: de aquí salen las etiquetas. */
export interface FrameContext {
  buildings: readonly string[];
  landmarks: readonly string[];
  people: readonly string[];
  event?: string;
  /** Hora decimal (20.5 = 20:30), si es en la calle (no en un interior ni en un andén) y si llueve. */
  hour: number;
  outdoor: boolean;
  rain: boolean;
}

export function tagsOf(c: FrameContext): PhotoTag[] {
  const tags: PhotoTag[] = [];
  if (c.buildings.length || c.landmarks.length) tags.push('arquitectura');
  if (c.outdoor && !c.rain && c.hour >= 19.5 && c.hour < 21) tags.push('atardecer');
  if (c.event) tags.push('acontecimiento');
  if (c.people.length) tags.push('gente');
  if (c.outdoor && (c.hour >= 21.5 || c.hour < 6)) tags.push('noche');
  if (c.rain) tags.push('lluvia');
  return tags;
}

export const subjectsOf = (c: FrameContext): string[] =>
  [...new Set([...(c.event ? [c.event] : []), ...c.landmarks, ...c.buildings, ...c.people])].slice(0, PHOTO_LIMITS.subjects);

/** Una miniatura vale si es un JPEG en data URL y no se pasa de tamaño; si no, la foto se guarda sin ella. */
export const thumbOk = (t: unknown): t is string => typeof t === 'string' && t.startsWith('data:image/jpeg;base64,') && t.length <= PHOTO_LIMITS.thumbChars;

/** Los retos que esta foto (con el álbum de ahora) cumple por primera vez. */
function newlyDone(s: PhotoState, p: Photo): ChallengeId[] {
  const out: ChallengeId[] = [];
  const todo = (id: ChallengeId): boolean => s.done[id] === undefined;
  if (todo('arquitectura') && p.tags.includes('arquitectura')) out.push('arquitectura');
  if (todo('atardecer') && p.tags.includes('atardecer')) out.push('atardecer');
  if (todo('acontecimiento') && p.tags.includes('acontecimiento')) out.push('acontecimiento');
  const all = [...s.photos, p];
  if (todo('barrios') && new Set(all.filter((x) => x.district && x.subjects.length).map((x) => x.district)).size >= BARRIOS_NEEDED) out.push('barrios');
  if (todo('coleccion') && p.tags.some((t) => all.filter((x) => x.tags.includes(t)).length >= SERIES_NEEDED)) out.push('coleccion');
  return out;
}

export interface ShotResult { ok: boolean; message: string; state: PhotoState; photo?: Photo; completed: ChallengeId[] }

/** Guardar una foto: con el álbum lleno no se hace (se dice y se puede borrar antes); la miniatura, sólo si cabe. */
export function addPhoto(s: PhotoState, p: Omit<Photo, 'id' | 'subjects' | 'tags'> & { context: FrameContext }): ShotResult {
  if (s.photos.length >= PHOTO_LIMITS.max) return { ok: false, message: `El álbum está lleno (${PHOTO_LIMITS.max} fotos). Borra alguna en la Cámara del móvil.`, state: s, completed: [] };
  const { context, thumb, ...rest } = p;
  const photo: Photo = { ...rest, id: `f${s.seq + 1}`, subjects: subjectsOf(context), tags: tagsOf(context), ...(thumbOk(thumb) ? { thumb } : {}) };
  const completed = newlyDone(s, photo);
  const next: PhotoState = { ...s, seq: s.seq + 1, photos: [...s.photos, photo], done: { ...s.done, ...Object.fromEntries(completed.map((c) => [c, p.day])) } };
  return { ok: true, message: 'Foto guardada en el álbum.', state: next, photo, completed };
}

export function deletePhoto(s: PhotoState, id: string): PhotoState {
  return { ...s, photos: s.photos.filter((p) => p.id !== id) };
}

/** Cómo se lee una foto en el álbum: sitio, fecha y hora, tiempo y lo que sale. */
export function caption(p: Photo, dateOf: (day: number) => string): string {
  const hh = String(Math.floor(p.minute / 60)).padStart(2, '0');
  const mm = String(p.minute % 60).padStart(2, '0');
  const what = p.subjects.length ? p.subjects.join(', ') : 'la calle, sin más';
  return `${p.place} · ${dateOf(p.day)}, ${hh}:${mm} · ${p.weather} · ${what}${p.tags.length ? ` · ${p.tags.map((t) => TAG_LABEL[t]).join(', ')}` : ''} · ${p.camera}`;
}

/** Cómo va cada reto con el álbum de ahora (para el móvil). */
export function progress(s: PhotoState): { def: ChallengeDef; done: boolean; note: string }[] {
  const districts = new Set(s.photos.filter((x) => x.district && x.subjects.length).map((x) => x.district)).size;
  const series = Math.max(0, ...(['arquitectura', 'gente', 'noche', 'atardecer', 'lluvia', 'acontecimiento'] as PhotoTag[]).map((t) => s.photos.filter((x) => x.tags.includes(t)).length));
  return CHALLENGES.map((def) => {
    const done = s.done[def.id] !== undefined;
    const note = done ? 'conseguido' : def.id === 'barrios' ? `${districts} de ${BARRIOS_NEEDED} barrios` : def.id === 'coleccion' ? `${series} de ${SERIES_NEEDED} del mismo tema` : 'pendiente';
    return { def, done, note };
  });
}

/** Lo guardado, validado: lo raro se descarta, el álbum no pasa del máximo y una miniatura que no cumple se quita. */
export function parsePhotos(v: unknown): PhotoState {
  const out = emptyPhotos();
  if (typeof v !== 'object' || v === null) return out;
  const r = v as Record<string, unknown>;
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x) && x >= 0;
  const strs = (x: unknown): string[] => (Array.isArray(x) ? x.filter((y): y is string => typeof y === 'string') : []);
  const TAGS = Object.keys(TAG_LABEL) as PhotoTag[];
  const CAMS: CameraKind[] = ['móvil', 'compacta', 'réflex'];
  if (Array.isArray(r.photos)) {
    for (const x of r.photos) {
      const o = x as Record<string, unknown>;
      if (typeof o?.id !== 'string' || !num(o.day) || !num(o.minute) || typeof o.location !== 'string' || typeof o.place !== 'string') continue;
      out.photos.push({
        id: o.id, day: o.day, minute: Math.min(1439, o.minute), location: o.location, place: o.place,
        ...(typeof o.district === 'string' ? { district: o.district } : {}),
        weather: typeof o.weather === 'string' ? o.weather : '',
        subjects: strs(o.subjects).slice(0, PHOTO_LIMITS.subjects),
        tags: strs(o.tags).filter((t): t is PhotoTag => (TAGS as string[]).includes(t)),
        camera: CAMS.includes(o.camera as CameraKind) ? (o.camera as CameraKind) : 'móvil',
        ...(thumbOk(o.thumb) ? { thumb: o.thumb } : {}),
      });
      if (out.photos.length >= PHOTO_LIMITS.max) break;
    }
  }
  if (typeof r.done === 'object' && r.done) for (const c of CHALLENGES) { const d = (r.done as Record<string, unknown>)[c.id]; if (num(d)) out.done[c.id] = d; }
  out.seq = num(r.seq) ? Math.max(r.seq, out.photos.length) : out.photos.length;
  return out;
}
