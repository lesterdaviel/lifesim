// Sin Phaser: lo usan systems/SaveSystem.ts, ui/CharacterCreator.ts y scripts/check-character.ts.
import type { PlayerIdentity } from '../types/game.ts';

/**
 * Quién es el jugador, aparte de cómo se ve (data/appearance) y de su cuerpo para chocar (entities/Player, que
 * no mira nada de esto): el nombre que se enseña y, desde CHAR-02, su identidad de género, sus pronombres y si
 * es trans. Son datos sueltos: ninguno fija otro, ninguno sale del aspecto y ninguno cambia reglas (dinero,
 * relaciones, quién puede ser pareja). Los pronombres sólo deciden cómo le hablan los textos (pron, abajo).
 */

export const NAME_MAX = 16;
/** Sin nombre válido: este, neutro. */
export const DEFAULT_NAME = 'Alex';

export type PlayerGender = 'woman' | 'man' | 'nonbinary' | 'other';
export type Pronouns = 'ella' | 'el' | 'elle';

export const GENDERS: readonly PlayerGender[] = ['woman', 'man', 'nonbinary', 'other'];
export const PRONOUNS: readonly Pronouns[] = ['ella', 'el', 'elle'];
export const GENDER_LABEL: Readonly<Record<PlayerGender, string>> = { woman: 'Mujer', man: 'Hombre', nonbinary: 'No binario', other: 'Otra identidad' };
export const PRONOUN_LABEL: Readonly<Record<Pronouns, string>> = { ella: 'Ella', el: 'Él', elle: 'Elle' };
/** Lo que se escribe en «Otra identidad». */
export const LABEL_MAX = 24;

/** Sólo letras, números, espacio, guion, apóstrofo y punto; espacios juntos y en los bordes fuera; hasta `max`. */
function clean(raw: string, max: number): string {
  const kept = raw
    .normalize('NFC')
    .replace(/[^\p{L}\p{M}\p{N} '’.\-]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [...kept].slice(0, max).join('').trim();
}

/**
 * El nombre tal como se guarda: sin caracteres de control ni invisibles, espacios juntos y en los bordes fuera,
 * sólo letras (de cualquier idioma, con tildes), números, espacio, guion, apóstrofo y punto, y como mucho
 * NAME_MAX caracteres. Si no queda nada con una letra, DEFAULT_NAME.
 */
export function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_NAME;
  const cut = clean(raw, NAME_MAX);
  return /\p{L}/u.test(cut) ? cut : DEFAULT_NAME;
}

export const startIdentity = (): PlayerIdentity => ({ name: DEFAULT_NAME });

/**
 * La identidad tal como se guarda. Lo que no es válido se queda sin especificar (no se cambia por otra cosa):
 * un género desconocido, unos pronombres desconocidos, `trans` que no sea `true` o el texto de «Otra identidad»
 * sin ese género o sin letras. Una partida anterior (versión 1, o sin estos campos) carga sólo con su nombre.
 */
export function parseIdentity(value: unknown): PlayerIdentity {
  const v = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const out: PlayerIdentity = { name: cleanName(v.name) };
  if (GENDERS.includes(v.gender as PlayerGender)) out.gender = v.gender as PlayerGender;
  if (out.gender === 'other' && typeof v.genderLabel === 'string') {
    const label = clean(v.genderLabel, LABEL_MAX);
    if (/\p{L}/u.test(label)) out.genderLabel = label;
  }
  if (v.trans === true) out.trans = true;
  if (PRONOUNS.includes(v.pronouns as Pronouns)) out.pronouns = v.pronouns as Pronouns;
  return out;
}

/** Para el móvil y la pausa: «Mujer trans · ella», «No binario · elle». Vacío si no se especificó nada. */
export function identityLine(i: PlayerIdentity): string {
  const gender = i.gender === 'other' ? (i.genderLabel ?? GENDER_LABEL.other) : i.gender ? GENDER_LABEL[i.gender] : '';
  const who = [gender, i.trans ? 'trans' : ''].filter(Boolean).join(' ');
  return [who, i.pronouns ? PRONOUN_LABEL[i.pronouns].toLowerCase() : ''].filter(Boolean).join(' · ');
}

// ------------------------------------------------------------- textos

// ponytail: los pronombres de la partida en curso, en una variable del módulo (como la edad en TextureFactory) para
// no pasar el estado a cada sistema que escribe un texto. Si algún día hay dos jugadores en la misma pantalla, va al estado.
let current: Pronouns | undefined;
/** Los pone GameState al cargar o crear la partida. */
export const usePronouns = (p: Pronouns | undefined): void => {
  current = p;
};

/**
 * Un texto dirigido al jugador con sus pronombres: cada `{él|ella|elle}` se cambia por la forma que toca
 * («Estás {cansado|cansada|cansade}»). Sin pronombres elegidos, la primera: el texto de siempre, sin deducir
 * nada. Lo aplican quienes pintan texto (Menu, DialogueBox, Announcer, Phone), así que vale en cualquier dato.
 */
export function pron(text: string): string {
  if (!text.includes('|')) return text;
  const at = current === 'ella' ? 2 : current === 'elle' ? 3 : 1;
  return text.replace(/\{([\p{L}]*)\|([\p{L}]*)\|([\p{L}]*)\}/gu, (...m: string[]) => m[at]);
}
