// Sin Phaser: lo usan main.ts, state/GameState.ts y scripts/check-economy.ts y check-save-torture.ts.
import { INITIAL_CLOCK, INITIAL_ENERGY, INITIAL_MONEY, SAVE_KEY, SAVE_VERSION, TILE } from '../config/constants.ts';
import type { EventMemory, Facing, GameStateData, SaveFile } from '../types/game.ts';
import { emptyMemory } from './MetroEventManager.ts';
import { BROWS, BUILDS, EYE_IDS, FACIAL_HAIR, HAIR_COLOR_IDS, HAIR_IDS, HEIGHTS, JAWS, SKIN_IDS, type Appearance, type Brows, type Build, type FacialHair, type HairStyle, type Height, type Jaw, type TattooMark } from '../data/appearance.ts';
import { parseIdentity, startIdentity } from './PlayerIdentity.ts';
import { GARMENT_IDS, getGarment } from '../data/retail.ts';
import { ITEMS } from '../data/items.ts';
import { DESIGN_IDS, ZONE_IDS } from '../data/tattoos.ts';
import { parseFitness, START_FITNESS } from './Fitness.ts';
import { LOCATIONS, NEW_GAME_LOCATION, NEW_GAME_SPAWN, START_SPAWN } from '../data/locations.ts';
import { getLocation, hasLocation, isWalkable, safePosition } from './LocationSystem.ts';
import { mayStay, parseTickets, venueOf } from './Tickets.ts';
import { parsePolice } from './Police.ts';
import { parseFightEntry } from './StreetFight.ts';
import { parseAlley } from './AlleyErrand.ts';
import { parseNeeds } from './Needs.ts';
import { parseSocialState } from './Social.ts';
import { parseStories } from './Story.ts';
import { createPhone, parsePhone } from './Phone.ts';
import { parseJob } from './Jobs.ts';
import { parseHousehold, parseLedger, startHousehold } from './Household.ts';
import { emptyCredit, parseCredit } from './Credit.ts';
import { parseRastro } from './Rastro.ts';
import { parsePlayerStall } from './PlayerStall.ts';
import { parseLeague } from './League.ts';
import { emptyStudy, parseStudy } from './Study.ts';
import { emptyParish, parseParish } from './Parish.ts';
import { emptyPregnancy, parsePregnancy } from './Pregnancy.ts';
import { parseHospital } from './Hospital.ts';
import { parseInjury } from './VehicleHit.ts';
import { parseHealth } from './Health.ts';
import { ONBOARD_MARK, parseAgenda, startAgenda } from './Agenda.ts';
import { parseMetroJourney } from './Transit.ts';
import { parseReputation } from './Reputation.ts';
import { emptyConsequences, parseConsequences } from './Consequences.ts';
import { emptyLifeProjects, parseLifeProjects } from './LifeProjects.ts';
import { emptySocialGraph, parseSocialGraph } from './SocialGraph.ts';
import { emptyMicroStories, parseMicroStories } from './MicroStories.ts';
import { emptySocialEvents, parseSocialEvents } from './SocialEvents.ts';
import { emptyNeighborhood, parseNeighborhood } from './Neighborhood.ts';
import { parseWellbeing, startWellbeing } from './Wellbeing.ts';
import { parseDelivery } from './Delivery.ts';
import { parseWorkshop } from './BikeWorkshop.ts';
import { parseBikes } from './Cycling.ts';
import { parseDiary } from './Diary.ts';
import { parseSecrets } from './UrbanSecrets.ts';
import { parseArcade } from './ArcadeLeague.ts';
import { parseOutfits } from './Outfits.ts';
import { parseSports } from './SportsLeague.ts';
import { parsePhotos } from './Photos.ts';
import { parseRapSave } from './RapCareer.ts';
import { parseCircles } from './Circles.ts';
import { parseLifeStage, startLifeStage } from './LifeStage.ts';
import { parseLifeMode } from './Biography.ts';
import { parseNpcLife } from './NpcAging.ts';
import { homeDoor, installAll, parseHousing, reaches, startHousing } from './Housing.ts';
import { parseRoommate } from './Roommate.ts';

/**
 * Qué se guarda y qué no (política de lo pasajero). Se guarda lo que es del
 * jugador: dinero, energía, reloj, dónde está, objetos, tarjetas, aspecto,
 * ropa, forma física y la memoria de lo que ha vivido en el metro (incluidas
 * las personas que ha conocido y lo que eligió).
 *
 * NO se guarda, a propósito, y al cargar empieza limpio: los sucesos en curso
 * (peleas de patio, trapicheo, carteristas: sus enfriamientos son de la sesión),
 * la gente de los locales y de la calle (sale del reloj y de su semilla), los
 * vigilantes que acudían, las charlas abiertas, los retrasos de los personajes
 * con nombre por pararse a hablar (vuelven a su horario) y el tiempo, que sale
 * del día. Sólo se carga al arrancar, así que nada de eso puede quedar a medias.
 */

/** Partida nueva: en el portal de casa, a la hora de empezar. */
/** Un spawn con nombre, en coordenadas de mundo (los pies en el borde de abajo del tile). */
function spawnAt(locationId: string, name: string): Pick<GameStateData, 'locationId' | 'position' | 'facing'> {
  const loc = LOCATIONS.find((l) => l.id === locationId);
  if (!loc) throw new Error(`Localizacion inicial desconocida: ${locationId}`);
  const spawn = loc.spawns[name];
  if (!spawn) throw new Error(`Spawn inicial desconocido: ${name} en ${locationId}`);
  return { locationId: loc.id, position: { x: spawn.tx * TILE + TILE / 2, y: spawn.ty * TILE + TILE }, facing: spawn.facing };
}

export function createInitialState(): GameStateData {
  // ONBOARD-01: se despierta en el piso (data/locations.ts NEW_GAME_*), con el tramo inicial de la guía por hacer.
  const start = spawnAt(NEW_GAME_LOCATION, NEW_GAME_SPAWN);
  const agenda = startAgenda();

  return {
    metroJourney: null,
    reputation: {},
    money: INITIAL_MONEY,
    energy: INITIAL_ENERGY,
    day: INITIAL_CLOCK.day,
    hour: INITIAL_CLOCK.hour,
    minute: INITIAL_CLOCK.minute,
    ...start,
    events: emptyMemory(),
    // Se empieza sin tarjeta de transporte: se compra en la máquina del metro.
    inventory: {},
    cards: {},
    appearance: {},
    wardrobe: [],
    paid: {},
    fitness: { ...START_FITNESS },
    // Una partida nueva todavía no conoce a nadie (systems/Social, Prompt 57).
    social: {},
    stories: {},
    phone: createPhone(),
    tickets: [],
    job: null,
    household: startHousehold(INITIAL_CLOCK.day),
    ledger: [],
    credit: emptyCredit(),
    study: emptyStudy(),
    housing: startHousing(),
    agenda: { ...agenda, marks: { ...agenda.marks, [ONBOARD_MARK]: 'active' } },
    parish: emptyParish(),
    pregnancy: emptyPregnancy(),
    identity: startIdentity(),
    lifeStage: startLifeStage(INITIAL_CLOCK.day),
  };
}

/**
 * De lo cargado (o de nada) a la partida con la que se arranca. Un sitio que ya
 * no existe (renombrado o quitado) manda a casa (donde empieza una partida nueva), pero conserva todo
 * lo demás; una posición que ahora cae dentro de algo va al tile libre más
 * cercano (systems/LocationSystem.safePosition).
 */
export function restore(loaded: GameStateData | null): GameStateData {
  if (!loaded) return createInitialState();
  loaded = { ...loaded, metroJourney: parseMetroJourney(loaded.metroJourney, loaded.locationId) };
  if (!hasLocation(loaded.locationId)) return { ...loaded, ...spawnAt(NEW_GAME_LOCATION, NEW_GAME_SPAWN) };
  // Dentro de un recinto con entrada (el estadio) sin derecho a estar (cerrado, partido acabado, sin entrada usada):
  // se aparece en su salida, a la calle. Nada más cambia: ni el dinero ni las entradas.
  const venue = venueOf(getLocation(loaded.locationId).venue);
  if (venue && !mayStay(venue, loaded.tickets ?? [], loaded)) {
    const spawn = getLocation(venue.exit.location).spawns[venue.exit.spawn];
    if (spawn) return { ...loaded, locationId: venue.exit.location, position: { x: spawn.tx * TILE + TILE / 2, y: spawn.ty * TILE + TILE }, facing: spawn.facing };
  }
  // Las mejoras instaladas cambian las colisiones: se ponen antes de mirar si la posición guardada sigue libre.
  const housing = loaded.housing ?? startHousing();
  installAll(housing);
  const here = getLocation(loaded.locationId);
  // Dentro de una vivienda que ya no es la tuya: «volver a casa» se resuelve por los datos (data/housing.ts), a la puerta de la que vives.
  if (here.home && here.home !== housing.home) {
    const door = homeDoor(housing);
    const spawn = getLocation(door.location).spawns[door.spawn];
    return { ...loaded, locationId: door.location, position: { x: spawn.tx * TILE + TILE / 2, y: spawn.ty * TILE + TILE }, facing: spawn.facing };
  }
  // Política LV-07: estación segura, nunca una puerta de tren a medio animar. No altera saldo ni reloj.
  if (here.metro) {
    const tx = Math.floor(loaded.position.x / TILE);
    const ty = Math.floor((loaded.position.y - 1) / TILE);
    if (Number.isFinite(tx) && Number.isFinite(ty) && ty >= here.metro.walkRow && isWalkable(here, tx, ty)) return loaded;
    const spawn = here.spawns[loaded.metroJourney ? 'train' : 'entry'];
    return { ...loaded, position: { x: spawn.tx * TILE + TILE / 2, y: spawn.ty * TILE + TILE }, facing: spawn.facing };
  }
  const position = safePosition(loaded.locationId, loaded.position, START_SPAWN);
  // Un interior con la posición en un rincón al que ya no se llega (un mueble nuevo la encierra): a la entrada.
  const entry = here.kind === 'interior' ? here.spawns.entry : undefined;
  if (entry && !reaches(here, { tx: entry.tx, ty: entry.ty }, { tx: Math.floor(position.x / TILE), ty: Math.floor((position.y - 1) / TILE) })) {
    return { ...loaded, position: { x: entry.tx * TILE + TILE / 2, y: entry.ty * TILE + TILE }, facing: entry.facing };
  }
  return { ...loaded, position };
}

/** Clave donde se aparta una partida que no se puede leer (rota o de una versión más nueva) antes de que el autoguardado la pise. */
export const UNREADABLE_KEY = `${SAVE_KEY}.unreadable`;
/** Clave donde «Nueva partida» deja la partida anterior (sólo la última). */
export const BACKUP_KEY = `${SAVE_KEY}.backup`;

/** Lo que hay guardado: nada, una partida que arranca, o algo que no se puede leer (roto o de una versión más nueva). */
export type SaveInfo =
  | { status: 'none' }
  | { status: 'ok'; state: GameStateData; savedAt: number | null; raw: string; version: number }
  | { status: 'unreadable'; reason: 'corrupt' | 'newer' | 'foreign'; raw: string };

/**
 * Backend de persistencia.
 *
 * localStorage es la implementación actual.
 */
export interface SaveStorage {
  read(
    key: string,
  ): string | null;

  write(
    key: string,
    value: string,
  ): void;

  /** Escritura conocida como archivo de partida. Permite que adaptadores escriban también índices derivados sin reparsear. */
  writeSave?: (
    key: string,
    value: string,
    info: Extract<SaveInfo, { status: 'ok' }>,
  ) => void;

  remove(
    key: string,
  ): void;
}

export class LocalStorageAdapter
  implements SaveStorage {
  read(
    key: string,
  ): string | null {
    try {
      return window.localStorage.getItem(
        key,
      );
    } catch {
      return null;
    }
  }

  write(
    key: string,
    value: string,
  ): void {
    try {
      window.localStorage.setItem(
        key,
        value,
      );
    } catch (error) {
      // SaveSystem.save debe informar false: nunca confirmar una escritura que no ocurrió.
      throw error;
    }
  }

  remove(
    key: string,
  ): void {
    try {
      window.localStorage.removeItem(
        key,
      );
    } catch {
      // Ignorado.
    }
  }
}

const FACINGS =
  new Set<string>([
    'up',
    'down',
    'left',
    'right',
  ]);

function isNumber(
  value: unknown,
): value is number {
  return (
    typeof value ===
      'number' &&
    Number.isFinite(
      value,
    )
  );
}

/** URB-01 · `{ id: { day, cancelled: true } }`; cualquier otra cosa no cuenta. Vacío o dañado: undefined (sin clave). */
export function parseWorks(v: unknown): Record<string, { day: number; cancelled: true }> | undefined {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return undefined;
  const out: Record<string, { day: number; cancelled: true }> = {};
  for (const [id, e] of Object.entries(v)) {
    const day = (e as { day?: unknown } | null)?.day;
    if ((e as { cancelled?: unknown } | null)?.cancelled === true && Number.isInteger(day) && (day as number) >= 0) out[id] = { day: day as number, cancelled: true };
  }
  return Object.keys(out).length ? out : undefined;
}

const isRecord = (
  value: unknown,
): value is Record<
  string,
  unknown
> =>
  typeof value ===
    'object' &&
  value !== null &&
  !Array.isArray(
    value,
  );

// ================================================================
// EVENTOS
// ================================================================

/**
 * Memoria narrativa del metro.
 *
 * Una partida antigua que no la tenga empieza vacía.
 */
function parseEvents(
  value: unknown,
): EventMemory {
  const empty =
    emptyMemory();

  if (!isRecord(value)) {
    return empty;
  }

  return {
    rides:
      isNumber(
        value.rides,
      )
        ? value.rides
        : empty.rides,

    eventsSeen:
      isRecord(
        value.eventsSeen,
      )
        ? (
            value.eventsSeen as EventMemory['eventsSeen']
          )
        : {},

    choicesMade:
      Array.isArray(
        value.choicesMade,
      )
        ? (
            value.choicesMade as EventMemory['choicesMade']
          )
        : [],

    importantNPCsMet:
      isRecord(
        value.importantNPCsMet,
      )
        ? (
            value.importantNPCsMet as EventMemory['importantNPCsMet']
          )
        : {},

    eventFlags:
      isRecord(
        value.eventFlags,
      )
        ? (
            value.eventFlags as EventMemory['eventFlags']
          )
        : {},

    eventCooldowns:
      isRecord(
        value.eventCooldowns,
      )
        ? (
            value.eventCooldowns as EventMemory['eventCooldowns']
          )
        : {},

    scheduled:
      Array.isArray(
        value.scheduled,
      )
        ? (
            value.scheduled as EventMemory['scheduled']
          )
        : [],

    lastEventRide:
      isNumber(
        value.lastEventRide,
      )
        ? value.lastEventRide
        : empty.lastEventRide,

    lastNarrativeAt:
      isNumber(
        value.lastNarrativeAt,
      )
        ? value.lastNarrativeAt
        : empty.lastNarrativeAt,
  };
}

/**
 * Lo imprescindible es el dinero y el reloj: sin eso no es una partida. Lo
 * demás tiene un valor seguro si falta o viene mal (partidas antiguas o
 * tocadas a mano): energía acotada a 0–100, hora y minuto normalizados, sin
 * orientación mira abajo, sin sitio o sin posición va al portal de casa
 * (restore). Nada de eso tira la partida entera.
 */
function parseState(value: unknown): GameStateData | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Record<string, unknown>;
  const pos = isRecord(s.position) ? s.position : undefined;

  if (!isNumber(s.money) || !isNumber(s.day) || !isNumber(s.hour) || !isNumber(s.minute)) return null;

  // Reloj: un minuto absoluto válido (día ≥ 1, 00:00–23:59), aunque venga con 24:00 o minutos de más.
  const total = Math.max(0, Math.floor((Math.max(1, Math.floor(s.day)) - 1) * 1440 + Math.floor(s.hour) * 60 + Math.floor(s.minute)));
  const fresh = createInitialState();
  const located = typeof s.locationId === 'string' && pos && isNumber(pos.x) && isNumber(pos.y);
  const wardrobe = Array.isArray(s.wardrobe) ? [...new Set(s.wardrobe.filter((g): g is string => typeof g === 'string' && GARMENT_IDS.has(g)))] : [];

  return {
    metroJourney: parseMetroJourney(s.metroJourney, located ? s.locationId as string : fresh.locationId),
    reputation: parseReputation(s.reputation),
    // AUD-004: ni saldo negativo ni fracciones de céntimo, aunque el archivo los traiga.
    money: Math.max(0, cents(s.money)),
    energy: isNumber(s.energy) ? Math.min(100, Math.max(0, s.energy)) : INITIAL_ENERGY,
    day: Math.floor(total / 1440) + 1,
    hour: Math.floor((total % 1440) / 60),
    minute: total % 60,
    locationId: located ? (s.locationId as string) : fresh.locationId,
    position: located ? { x: pos.x as number, y: pos.y as number } : fresh.position,
    facing: typeof s.facing === 'string' && FACINGS.has(s.facing) ? (s.facing as Facing) : 'down',
    events: parseEvents(s.events),
    // AUD-003: un objeto que ya no existe en data/items.ts no entra (la bolsa no se abriría); las unidades son enteras.
    inventory: parseCounts(s.inventory, (id) => ITEM_IDS.has(id), Math.floor),
    cards: parseCounts(s.cards, (id) => CARD_IDS.has(id), cents, true),
    // La ropa puesta del jugador sale de su armario (una prueba en el probador no se queda al cargar).
    appearance: ownOutfit(parseAppearance(s.appearance), wardrobe),
    wardrobe,
    // Una partida anterior a la reventa carga sin precios (y sin la clave: vuelve igual que se guardó): su ropa no se puede revender.
    ...(s.paid === undefined ? {} : { paid: parsePaid(s.paid, wardrobe) }),
    fitness: parseFitness(s.fitness),
    // Prompt 57: una partida anterior al sistema social carga sin nadie conocido (parseSocialState(undefined) = {}).
    social: parseSocialState(s.social),
    // Una partida anterior a las historias (systems/Story) carga sin ninguna.
    stories: parseStories(s.stories),
    // Una partida anterior al móvil carga con el móvil vacío.
    phone: parsePhone(s.phone),
    // Una partida anterior a las entradas del estadio carga sin ninguna.
    tickets: parseTickets(s.tickets),
    // Una partida anterior a la memoria de la comisaría carga sin robos que denunciar.
    ...((police) => (police ? { police } : {}))(parsePolice(s.police)),
    // Una partida anterior al empleo carga sin contrato; el turno suelto de Decathlon sigue abierto.
    job: parseJob(s.job),
    // Una partida anterior a los gastos de casa empieza sus periodos el día que se carga: nada de alquiler atrasado.
    household: parseHousehold(s.household, Math.floor(total / 1440) + 1),
    // SIM-01 · sin registro (partida v6 que aún no lo escribió) carga sin la clave; una v5 llega aquí con el vacío de migrate.
    ...(s.consequences === undefined ? {} : { consequences: parseConsequences(s.consequences) }),
    // VID-01 · sin proyectos guardados (v7 que aún no los escribió) carga sin la clave; una v6 llega con el vacío de migrate.
    ...(s.lifeProjects === undefined ? {} : { lifeProjects: parseLifeProjects(s.lifeProjects) }),
    // VID-02 · sin grafo guardado carga sin la clave; una v7 llega con el vacío de migrate.
    ...(s.socialGraph === undefined ? {} : { socialGraph: parseSocialGraph(s.socialGraph) }),
    // VID-03 · sin microhistorias guardadas carga sin la clave; una v8 llega con el vacío de migrate.
    ...(s.microStories === undefined ? {} : { microStories: parseMicroStories(s.microStories) }),
    // VID-05 · sin quedadas guardadas carga sin la clave; una v9 llega con el vacío de migrate.
    ...(s.socialEvents === undefined ? {} : { socialEvents: parseSocialEvents(s.socialEvents) }),
    // VID-06 · sin vecindario guardado carga sin la clave; una v10 llega con el vacío de migrate.
    ...(s.neighborhood === undefined ? {} : { neighborhood: parseNeighborhood(s.neighborhood) }),
    // VID-07 · sin tensión guardada carga sin la clave; una v11 llega con el estado inicial de migrate.
    ...(s.wellbeing === undefined ? {} : { wellbeing: parseWellbeing(s.wellbeing, total) }),
    // VID-10 · sin reparto guardado carga sin la clave (SAVE_VERSION sigue en 12: campo opcional, sin migración).
    ...(s.delivery === undefined ? {} : { delivery: parseDelivery(s.delivery) }),
    ...(s.workshop === undefined ? {} : { workshop: parseWorkshop(s.workshop) }),
    // URB-01 · sin obras canceladas guardadas carga sin la clave (sin migración); lo mal formado se descarta.
    ...((works) => (works ? { works } : {}))(parseWorks(s.works)),
    // FIGHT-01 · sin inscripción guardada carga sin la clave; una dañada se descarta.
    ...((streetFight) => (streetFight ? { streetFight } : {}))(parseFightEntry(s.streetFight)),
    // ALLEY-01 · sin encargo guardado carga sin la clave (sin migración); lo mal formado se descarta.
    ...(s.alley === undefined ? {} : { alley: parseAlley(s.alley) }),
    // LIFE-02 · sin necesidades guardadas carga sin la clave (GameState empieza en 80/60 en el minuto cargado); lo mal formado se recorta.
    ...(s.needs === undefined ? {} : { needs: parseNeeds(s.needs, total, isNumber(s.energy) ? s.energy : INITIAL_ENERGY) }),
    // BIKE-01 · sin bicis guardadas carga sin la clave; una montada vuelve aparcada (se carga a pie).
    ...(s.bikes === undefined ? {} : { bikes: parseBikes(s.bikes) }),
    // VID-11 · sin diario guardado carga sin la clave; uno dañado se lee vacío (systems/Diary.parseDiary).
    ...(s.diary === undefined ? {} : { diary: parseDiary(s.diary) }),
    // FUN-05 · sin secretos guardados carga sin la clave; lo mal formado se descarta (systems/UrbanSecrets.parseSecrets).
    ...(s.secrets === undefined ? {} : { secrets: parseSecrets(s.secrets) }),
    // FUN-01 · sin salón guardado carga sin la clave; lo mal formado se descarta (systems/ArcadeLeague.parseArcade).
    ...(s.arcade === undefined ? {} : { arcade: parseArcade(s.arcade) }),
    // FUN-07 · sin conjuntos guardados carga sin la clave (systems/Outfits.parseOutfits).
    ...(s.outfits === undefined ? {} : { outfits: parseOutfits(s.outfits) }),
    // FUN-03 · sin competiciones guardadas carga sin la clave (systems/SportsLeague.parseSports).
    ...(s.sports === undefined ? {} : { sports: parseSports(s.sports) }),
    // FUN-09 · sin álbum carga sin la clave; lo que no cumple los límites se descarta (systems/Photos.parsePhotos).
    ...(s.photos === undefined ? {} : { photos: parsePhotos(s.photos) }),
    // «A ras de suelo» · sin haber participado carga sin la clave; lo mal formado se descarta (systems/Rap.parseRap).
    ...(s.rap === undefined ? {} : { rap: parseRapSave(s.rap) }),
    // A quién conoces · una partida anterior carga sin la clave; lo dañado se descarta pieza a pieza (Circles.parseCircles).
    ...(s.circles === undefined ? {} : { circles: parseCircles(s.circles, Math.floor(total / 1440) + 1) }),
    // VID-13 · sin la clave (SAVE_VERSION sigue en 12) carga sin ella: vuelve igual y GameState pone 25 años desde el día
    // cargado. Una dañada se lee como 25 años, contando los 7 días desde el día cargado.
    ...(s.lifeStage === undefined ? {} : { lifeStage: parseLifeStage(s.lifeStage, Math.floor(total / 1440) + 1) }),
    // VID-14 · sin la clave carga sin ella ('free', systems/Biography.parseLifeMode); `ended` sólo si es true.
    ...(s.lifeMode === undefined ? {} : { lifeMode: parseLifeMode(s.lifeMode) }),
    ...(s.ended === true ? { ended: true as const } : {}),
    // BIO-03a · sin la clave carga sin ella (edades de NAMED_PEOPLE); dañada, sólo lo válido de AGING_NPCS (NpcAging.parseNpcLife).
    ...(s.npcLife === undefined ? {} : { npcLife: parseNpcLife(s.npcLife) }),
    ledger: parseLedger(s.ledger),
    // Sin préstamo guardado (partida anterior a la Fase 3a, SAVE_VERSION sigue en 4) carga sin la clave, como `paid`:
    // vuelve igual que se guardó y GameState empieza sin préstamo. Uno dañado se lee como «sin préstamo».
    ...(s.credit === undefined ? {} : { credit: parseCredit(s.credit, Math.floor(total / 1440) + 1) }),
    // CAS-04 · sin registro del Rastro (partida anterior) carga sin la clave: ninguna rareza vendida.
    ...(s.rastro === undefined ? {} : { rastro: parseRastro(s.rastro) }),
    // CAS-05 · sin tiques de objetos (partida anterior) carga sin la clave: nada se revende.
    ...(s.paidItems === undefined ? {} : { paidItems: parsePaidItems(s.paidItems) }),
    // CAS-09 · sin puesto (partida anterior o dañado) carga sin la clave: sin reserva.
    ...((stall) => (stall ? { playerStall: stall } : {}))(parsePlayerStall(s.playerStall)),
    ...((l) => (l ? { league: l } : {}))(parseLeague(s.league)),
    // Una partida anterior a los estudios carga sin curso ni habilidades.
    study: parseStudy(s.study),
    // Una partida anterior a las mejoras conserva su piso y sus cosas: sin cobrar ni quitar nada.
    housing: parseHousing(s.housing),
    // SIM-05 · sin convivencia guardada (partida anterior o dañada) carga sin la clave: sin compañero ni aportaciones.
    ...((r) => (r ? { roommate: r } : {}))(parseRoommate(s.roommate)),
    // HOSP-01 · sin turno guardado (partida anterior o dañado) carga sin la clave: sin turno.
    ...((h) => (h ? { hospital: h } : {}))(parseHospital(s.hospital)),
    // VEH-HIT-01 · sin lesión guardada (partida anterior o dañada) carga sin la clave: sin lesión.
    ...((j) => (j ? { injury: j } : {}))(parseInjury(s.injury)),
    // HEALTH-01 · sin salud guardada (partida anterior) carga sin la clave: GameState empieza en 100 sin penalizar hoy.
    ...(s.health === undefined ? {} : { health: parseHealth(s.health, Math.floor(total / 1440) + 1) }),
    // Una partida anterior a la agenda no ve la guía del principio ni avisos de lo que ya pasó.
    agenda: parseAgenda(s.agenda),
    // Una partida anterior a la parroquia carga sin ensayos: el próximo sábado se puede ir como cualquiera.
    parish: parseParish(s.parish),
    // Una partida anterior a los embarazos carga sin registros: main.ts los empieza el día que se carga.
    pregnancy: parsePregnancy(s.pregnancy),
    // Versión 2 (Alpha-04): una partida anterior al creador de personaje carga con el nombre por defecto.
    identity: parseIdentity(s.identity),
  };
}

// ================================================================
// APARIENCIA
// ================================================================

const garmentFor = (
  value: unknown,
  slot:
    | 'top'
    | 'bottom'
    | 'shoes'
    | 'glasses'
    | 'cap'
    | 'scarf',
): string | undefined =>
  typeof value ===
    'string' &&
  GARMENT_IDS.has(
    value,
  ) &&
  getGarment(
    value,
  ).slot === slot
    ? value
    : undefined;

/**
 * Apariencia persistente.
 */
function parseAppearance(
  value: unknown,
): Record<
  string,
  Appearance
> {
  if (!isRecord(value)) {
    return {};
  }

  const out:
    Record<
      string,
      Appearance
    > = {};

  for (
    const [
      id,
      a,
    ] of
    Object.entries(value)
  ) {
    if (!isRecord(a)) {
      continue;
    }

    const parsed:
      Appearance = {};

    if (
      typeof a.hair ===
        'string' &&
      HAIR_IDS.has(
        a.hair,
      )
    ) {
      parsed.hair =
        a.hair as HairStyle;
    }

    const top =
      garmentFor(
        a.top,
        'top',
      );

    const bottom =
      garmentFor(
        a.bottom,
        'bottom',
      );

    if (top) {
      parsed.top =
        top;
    }

    if (bottom) {
      parsed.bottom =
        bottom;
    }

    // Versión 2 (Alpha-04): colores del creador de personaje, por id. Un id que no existe se queda en el de fábrica.
    if (typeof a.skin === 'string' && SKIN_IDS.has(a.skin)) parsed.skin = a.skin;
    if (typeof a.hairColor === 'string' && HAIR_COLOR_IDS.has(a.hairColor)) parsed.hairColor = a.hairColor;
    if (typeof a.eyes === 'string' && EYE_IDS.has(a.eyes)) parsed.eyes = a.eyes;
    // CHAR-02: cuerpo y cara del creador. Lo que no está en la lista se queda en el de serie.
    if (BUILDS.includes(a.build as Build)) parsed.build = a.build as Build;
    if (HEIGHTS.includes(a.height as Height)) parsed.height = a.height as Height;
    if (FACIAL_HAIR.includes(a.facialHair as FacialHair)) parsed.facialHair = a.facialHair as FacialHair;
    if (BROWS.includes(a.brows as Brows)) parsed.brows = a.brows as Brows;
    if (JAWS.includes(a.jaw as Jaw)) parsed.jaw = a.jaw as Jaw;

    const shoes =
      garmentFor(
        a.shoes,
        'shoes',
      );

    if (shoes) {
      parsed.shoes =
        shoes;
    }

    // CV-08A: las gafas, como una prenda más (un id que no existe o que no es de gafas se descarta).
    const glasses = garmentFor(a.glasses, 'glasses');
    if (glasses) parsed.glasses = glasses;
    const cap = garmentFor(a.cap, 'cap');
    if (cap) parsed.cap = cap;
    const scarf = garmentFor(a.scarf, 'scarf');
    if (scarf) parsed.scarf = scarf;

    const tattoos =
      Array.isArray(
        a.tattoos,
      )
        ? a.tattoos.filter(
            (
              t,
            ): t is TattooMark =>
              isRecord(t) &&
              typeof t.zone ===
                'string' &&
              ZONE_IDS.has(
                t.zone,
              ) &&
              typeof t.design ===
                'string' &&
              DESIGN_IDS.has(
                t.design,
              ),
          )
        : [];

    if (
      tattoos.length > 0
    ) {
      parsed.tattoos =
        tattoos.map(
          (t) => ({
            zone:
              t.zone,

            design:
              t.design,
          }),
        );
    }

    if (
      Object.keys(
        parsed,
      ).length > 0
    ) {
      out[id] =
        parsed;
    }
  }

  return out;
}

// ================================================================
// INVENTARIO / TARJETAS
// ================================================================

const ITEM_IDS = new Set(ITEMS.filter((i) => i.kind !== 'card').map((i) => i.id));
const CARD_IDS = new Set(ITEMS.filter((i) => i.kind === 'card').map((i) => i.id));
const cents = (n: number): number => Math.round(n * 100) / 100;

/**
 * Cuentas por id: sólo ids que existen (`known`) y cantidades válidas tras `normalize`. Lo que queda en 0 no se guarda, salvo con
 * `keepZero`: una tarjeta a €0 sigue siendo la tarjeta y se recarga (EST-001).
 */
function parseCounts(
  value: unknown,
  known: (id: string) => boolean,
  normalize: (n: number) => number,
  keepZero = false,
): Record<string, number> {
  if (!isRecord(value)) {
    return {};
  }

  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(value)) {
    if (!known(id) || !isNumber(n) || n < 0) continue;
    const v = normalize(n);
    if (v > 0 || (keepZero && v === 0)) out[id] = v;
  }
  return out;
}

/** Lo pagado, sólo de prendas del armario y con importes posibles; lo demás se descarta. */
function parsePaid(value: unknown, wardrobe: readonly string[]): Record<string, number> {
  if (!isRecord(value)) return {};
  const out: Record<string, number> = {};
  for (const id of wardrobe) {
    const n = value[id];
    if (isNumber(n) && n <= 100000 && cents(n) > 0) out[id] = cents(n);
  }
  return out;
}

/** CAS-05 · tiques por objeto: sólo números finitos ≥ €0,01 (en céntimos), sin listas vacías. Nunca lanza. */
function parsePaidItems(value: unknown): Record<string, number[]> {
  if (!isRecord(value)) return {};
  const out: Record<string, number[]> = {};
  for (const [id, list] of Object.entries(value)) {
    if (!Array.isArray(list)) continue;
    const ok = list.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0.01).map(cents);
    if (ok.length > 0) out[id] = ok;
  }
  return out;
}

/** Lo puesto del jugador sólo con prendas de su armario; peinado, tatuajes y los demás personajes, tal cual. */
function ownOutfit(appearance: Record<string, Appearance>, wardrobe: readonly string[]): Record<string, Appearance> {
  const player = appearance.player;
  if (!player) return appearance;
  const own = { ...player };
  for (const slot of ['top', 'bottom', 'shoes', 'glasses', 'cap', 'scarf'] as const) if (own[slot] !== undefined && !wardrobe.includes(own[slot]!)) delete own[slot];
  return { ...appearance, player: own };
}

// ================================================================
// VERSIONES
// ================================================================

/**
 * Migraciones de esquema, de cada versión a la siguiente y sin quitar nada (lo que no se entiende se queda en
 * el archivo de origen: el guardado bueno no se reescribe hasta que la partida se guarda otra vez).
 *
 *   sin versión, 1 → 2 (Alpha-04): aparece `identity` (el nombre; sin él, el de por defecto) y el aspecto del
 *   jugador puede llevar skin/hairColor/eyes. Ningún campo de la 1 cambia de sentido.
 *   3 → 4 (LV-10): ids, tipo, origen y estado en el ledger.
 *   4 → 5 (MAP-07): `reputation` por barrio; una v4 carga con {}.
 *   5 → 6 (SIM-01): `consequences` (registro de consecuencias); una v5 carga con el registro vacío.
 *   6 → 7 (VID-01): `lifeProjects` (proyectos de vida); una v6 carga con la lista vacía.
 *   7 → 8 (VID-02): `socialGraph` (relaciones entre NPC); una v7 carga con el grafo vacío.
 *   8 → 9 (VID-03): `microStories` (microhistorias); una v8 carga con la lista vacía.
 *   9 → 10 (VID-05): `socialEvents` (quedadas en casa); una v9 carga con la lista vacía.
 *   10 → 11 (VID-06): `neighborhood` (paquetes y favores de los vecinos); una v10 carga con el estado vacío.
 *   11 → 12 (VID-07): `wellbeing` (tensión); una v11 carga con la tensión inicial en el minuto del save.
 *
 * Una versión nueva añade aquí su paso; parseState sigue poniendo los valores seguros de lo que falte.
 */
function migrate(version: number, state: unknown): unknown {
  let s = state;
  if (version < 2 && isRecord(s) && s.identity === undefined) s = { ...s, identity: startIdentity() };
  if (version < 3 && isRecord(s)) s = { ...s, metroJourney: null };
  // 3 → 4 (LV-10): cada movimiento del ledger lleva movementId, type, source y status. Los de antes reciben
  // `legacy-<índice>`, 'other', 'legacy' y 'posted' (parseLedger, el mismo que lee una v4); no se pierde ninguno válido.
  if (version < 4 && isRecord(s)) s = { ...s, ledger: parseLedger(s.ledger) };
  // 4 → 5 (MAP-07): aparece `reputation` (por barrio); sin ella, nadie te conoce todavía.
  if (version < 5 && isRecord(s) && !('reputation' in s)) s = { ...s, reputation: {} };
  // 5 → 6 (SIM-01): aparece `consequences`, vacío: nada se rellena hacia atrás (REGISTER_WINDOW lo limita al cargar).
  if (version < 6 && isRecord(s) && !('consequences' in s)) s = { ...s, consequences: emptyConsequences() };
  // 6 → 7 (VID-01): aparece `lifeProjects`, vacío.
  if (version < 7 && isRecord(s) && !('lifeProjects' in s)) s = { ...s, lifeProjects: emptyLifeProjects() };
  // 7 → 8 (VID-02): aparece `socialGraph`, vacío.
  if (version < 8 && isRecord(s) && !('socialGraph' in s)) s = { ...s, socialGraph: emptySocialGraph() };
  // 8 → 9 (VID-03): aparece `microStories`, vacío.
  if (version < 9 && isRecord(s) && !('microStories' in s)) s = { ...s, microStories: emptyMicroStories() };
  // 9 → 10 (VID-05): aparece `socialEvents`, vacío.
  if (version < 10 && isRecord(s) && !('socialEvents' in s)) s = { ...s, socialEvents: emptySocialEvents() };
  // 10 → 11 (VID-06): aparece `neighborhood`, vacío.
  if (version < 11 && isRecord(s) && !('neighborhood' in s)) s = { ...s, neighborhood: emptyNeighborhood() };
  // 11 → 12 (VID-07): aparece `wellbeing`, en el minuto del save (no se inventan horas de decay). Mismo cálculo que parseState;
  // un reloj que no sea número da 0 y parseState rechaza el save igualmente.
  if (version < 12 && isRecord(s) && !('wellbeing' in s)) {
    const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
    const minute = Math.max(0, Math.floor((Math.max(1, Math.floor(num(s.day))) - 1) * 1440 + Math.floor(num(s.hour)) * 60 + Math.floor(num(s.minute))));
    s = { ...s, wellbeing: startWellbeing(minute) };
  }
  return s;
}

/** Antes de esto no había partidas de LIFE//SIM: un savedAt anterior es un archivo tocado a mano (0, 1…). */
const FIRST_SAVE_MS = Date.UTC(2020, 0, 1);

/** Cuándo se guardó, sólo si es una fecha posible (ni de antes del juego ni del futuro); si no, no se enseña. */
function plausibleDate(value: unknown): number | null {
  return isNumber(value) && value >= FIRST_SAVE_MS && value <= Date.now() + 86_400_000 ? value : null;
}

/** Tope de un archivo de partida (importar): una partida de verdad ocupa decenas de KB. */
export const SAVE_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Lee un texto de partida (lo guardado, la copia o un archivo importado) sin escribir nada: sólo es `ok` si es
 * una partida de esta versión o anterior, con dinero y reloj, que además arranca (restore() la coloca sin fallar).
 */
export function inspectRaw(raw: string | null): SaveInfo {
  if (!raw) return { status: 'none' };
  if (raw.length > SAVE_MAX_BYTES) return { status: 'unreadable', reason: 'corrupt', raw };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return { status: 'unreadable', reason: 'foreign', raw };
    const version = parsed.version === undefined ? 1 : parsed.version;
    if (!isNumber(version)) return { status: 'unreadable', reason: 'corrupt', raw };
    if (version > SAVE_VERSION) return { status: 'unreadable', reason: 'newer', raw };
    const state = parseState(migrate(version, parsed.state));
    if (!state) return { status: 'unreadable', reason: 'corrupt', raw };
    return { status: 'ok', state: restore(state), savedAt: plausibleDate(parsed.savedAt), raw, version };
  } catch {
    return { status: 'unreadable', reason: 'corrupt', raw };
  }
}

/** Valida texto de partida sin aplicar ubicación segura ni reinstalar mejoras; save() ya tiene el estado válido en memoria. */
function validateSaveText(raw: string): SaveInfo {
  if (raw.length > SAVE_MAX_BYTES) return { status: 'unreadable', reason: 'corrupt', raw };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed) || !isRecord(parsed.state)) return { status: 'unreadable', reason: 'foreign', raw };
    const version = parsed.version === undefined ? 1 : parsed.version;
    if (!isNumber(version)) return { status: 'unreadable', reason: 'corrupt', raw };
    if (version > SAVE_VERSION) return { status: 'unreadable', reason: 'newer', raw };
    const state = parseState(migrate(version, parsed.state));
    if (!state) return { status: 'unreadable', reason: 'corrupt', raw };
    return { status: 'ok', state, savedAt: plausibleDate(parsed.savedAt), raw, version };
  } catch {
    return { status: 'unreadable', reason: 'corrupt', raw };
  }
}

/** ¿Hay en el texto guardado una sección con contenido que la partida cargada ya no tiene (parseState la descartó)? */
function dropsSection(raw: string, state: GameStateData): boolean {
  const saved = (JSON.parse(raw) as { state: Record<string, unknown> }).state;
  const kept = state as unknown as Record<string, unknown>;
  return Object.entries(saved).some(([k, v]) => (kept[k] === undefined || kept[k] === null) && v !== null && v !== false && !(typeof v === 'object' && Object.keys(v).length === 0));
}

// ================================================================
// SAVE SYSTEM
// ================================================================

export class SaveSystem {
  private readonly storage:
    SaveStorage;

  constructor(
    storage:
      SaveStorage =
      new LocalStorageAdapter(),
  ) {
    this.storage =
      storage;
  }

  save(
    state: GameStateData,
  ): boolean {
    const file:
      SaveFile = {
      version:
        SAVE_VERSION,

      savedAt:
        Date.now(),

      state,
    };

    try {
      const text = JSON.stringify(file);
      // Una referencia circular o un estado esencial inválido se rechaza sin volver a ejecutar restore().
      // El texto y sus índices derivados se crean desde una sola lectura del JSON.
      const info = validateSaveText(text);
      if (info.status !== 'ok') return false;
      if (this.storage.writeSave) this.storage.writeSave(SAVE_KEY, text, info);
      else this.storage.write(SAVE_KEY, text);
      return true;
    } catch {
      return false;
    }
  }

  /** Qué hay guardado, sin escribir nada (la pantalla de inicio lo enseña antes de arrancar). */
  inspect(): SaveInfo {
    return inspectRaw(this.storage.read(SAVE_KEY));
  }

  /** La copia que dejó la última «Nueva partida», importación o recuperación (BACKUP_KEY). */
  inspectBackup(): SaveInfo {
    return inspectRaw(this.storage.read(BACKUP_KEY));
  }

  /**
   * Volver a la copia: sólo si es una partida que arranca. Lo que hubiera guardado (roto o no) se aparta antes a
   * UNREADABLE_KEY; si no cabe, no se toca nada. La copia se queda donde está.
   */
  restoreBackup(): boolean {
    const backup = this.inspectBackup();
    // Nunca encima de una partida que se puede jugar: la copia es para cuando no hay o no se lee.
    if (backup.status !== 'ok' || this.inspect().status === 'ok') return false;
    const current = this.storage.read(SAVE_KEY);
    try {
      if (current) this.storage.write(UNREADABLE_KEY, current);
      this.storage.write(SAVE_KEY, backup.raw);
    } catch {
      return false;
    }
    return this.storage.read(SAVE_KEY) === backup.raw;
  }

  /**
   * Una partida importada (un archivo exportado antes): sólo si arranca. Lo que hubiera se copia antes a
   * BACKUP_KEY, como en «Nueva partida» (y con la misma pregunta si la copia no cabe).
   */
  adopt(raw: string, withoutBackup = false): boolean {
    if (inspectRaw(raw).status !== 'ok' || !this.startNew(withoutBackup)) return false;
    try {
      this.storage.write(SAVE_KEY, raw);
    } catch {
      return false;
    }
    return this.storage.read(SAVE_KEY) === raw;
  }

  /**
   * La partida guardada, o null si no hay o no se puede leer. Una partida rota o de una versión más nueva
   * NO se pisa: se aparta a UNREADABLE_KEY antes de que el autoguardado de la partida nueva la sobrescriba.
   */
  load(): GameStateData | null {
    const info = this.inspect();
    if (info.status === 'unreadable') {
      try {
        this.storage.write(UNREADABLE_KEY, info.raw);
      } catch {
        // Sin sitio para apartarla: la pantalla de inicio ya ofreció descargarla antes de empezar de cero.
      }
    }
    // SAVE-AUDIT-01 · una sección con datos que parseState descarta (un contrato con nivel imposible…) no se pierde en
    // silencio: el texto original se aparta antes del autoguardado. Nunca encima de otra partida ya apartada.
    if (info.status === 'ok' && dropsSection(info.raw, info.state) && this.storage.read(UNREADABLE_KEY) === null) {
      try {
        this.storage.write(UNREADABLE_KEY, info.raw);
      } catch {
        // Sin sitio: la partida carga igual.
      }
    }
    return info.status === 'ok' ? info.state : null;
  }

  /**
   * Nueva partida: lo guardado (válido o no) se copia a BACKUP_KEY y se quita, así main.ts empieza de cero.
   * Si la copia no cabe, no se quita nada y devuelve false, salvo con `withoutBackup` (el jugador lo ha
   * confirmado). También false si lo guardado sigue ahí después de quitarlo: nunca se continúa a escondidas.
   */
  startNew(withoutBackup = false): boolean {
    const raw = this.storage.read(SAVE_KEY);
    if (raw) {
      try {
        this.storage.write(BACKUP_KEY, raw);
      } catch {
        if (!withoutBackup) return false;
      }
      this.storage.remove(SAVE_KEY);
    }
    return this.storage.read(SAVE_KEY) === null;
  }

  clear(): void {
    this.storage.remove(
      SAVE_KEY,
    );
  }
}