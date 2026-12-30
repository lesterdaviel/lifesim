import Phaser from 'phaser';
import { ARENA_CLUB, ARENA_MATCHES } from '../data/cityEvents';
import { LOCATION_DISTRICT } from '../data/districtIdentity';
import { kickoffLabel, matchNow, matchOn } from '../systems/Match';
import { isPolice, patrolLines } from '../systems/Police';
import { socialLineFor } from '../systems/SocialGraph';
import { PLACES } from '../data/places';
import {
  AUTOSAVE_INTERVAL_MS,
  CAMERA_LERP,
  CAMERA_LOOK_UP,
  GAME_MINUTES_PER_REAL_SECOND,
  PALETTE,
  TILE,
  TRANSITION_MS,
} from '../config/constants';
import type { Facing, LocationDef, NpcDef, PortalDef, RackDef, SpawnDef, TerminalDef, TilePoint, Vec2 } from '../types/game';
import type { MetroEventDef, RideContext } from '../systems/MetroEventManager';
import { allLocations, doorRow, getLocation, getSpawn, isStandable, isWalkable, spawnToWorld } from '../systems/LocationSystem';
import { QUALITY, type QualityLevel } from '../config/quality';
import { comfortNow } from '../config/comfort';
import { BUDGETS, type Budget } from '../config/budgets';
import { Ambience } from '../world/Ambience';
import { PROPS } from '../world/tiles';
import { beatLevel, crowdLevel, metroLevel, mix, terraceEmitters, vehicleLevel, type Emitter } from '../systems/Soundscape';
import { ClosedSigns } from '../world/ClosedSigns';
import { Traffic } from '../systems/Traffic';
import { injure, injuryPace, type Feet } from '../systems/VehicleHit';
import { HEALTH_TEXT, healthModifiers } from '../systems/Health';
import { withDistrictLanes } from '../systems/Districts';
import { TrafficView } from '../world/TrafficView';
import { pruneRiderTextures } from '../world/CyclistArt';
import { CyclistView } from '../world/CyclistView';
import { VEHICLES, type VehicleType } from '../data/vehicles';
import { BIKES, type BikeType } from '../data/bikes';
import type { OfferId } from '../data/services';
import { identity } from '../systems/Service';
import { Lighting } from '../world/Lighting';
import { MetroSystem } from '../systems/MetroSystem';
import { METRO_CONFIG } from '../config/metro';
import { buildLocation } from '../world/LocationBuilder';
import { SectorCull } from '../world/SectorCull';
import { clampZoomStep, playerZoom } from '../world/PixelScale';
import { zoomPreference } from '../state/zoomPreference';
import { Player } from '../entities/Player';
import { atTable, seatAt, seatsIn, type Seat } from '../systems/Seating';
import { STATIONS, getStation, type StationId } from '../data/stations';
import { COURTS, type ShootingSpot } from '../data/courts';
import { SHOOTING, ShootingSession, type BallState, type Geometry, type Shot } from '../systems/Basketball';
import { PITCHES } from '../data/futsal';
import { FUTSAL, futsalWeek, isOpen as pitchOpen, PenaltySession, recordTanda, type Kick as PenaltyKick, type Pitch } from '../systems/Futsal';
import { LEAGUES, type LeagueDef } from '../data/campoAltoLeague';
import { HALF_SHOTS, MATCH_SHOTS, matchId, playedResult, playerFixture, recordPlayed, rivalGoals, type Fixture as LeagueFixture } from '../systems/League';
import { personFrame, personTexture, showPerson } from '../world/TextureFactory';
import { HUNGRY_TO_TRAIN, KIND_OF, MIN_HUNGER_TO_TRAIN, afterLine, buildOf, practiceMma, summary, train, quote, settle, type Intensity } from '../systems/Fitness';
import { ACADEMIES, getAcademy } from '../data/academies';
import { charge, NO_MEMBERSHIP, settlePlan } from '../systems/Academy';
import { formatDate, weekIndex } from '../systems/Calendar';
import { applyDrill, BELTS, coachLines, createDrill, drillDone, EXAM_PASS, KICK_ORDER, kickPhase, kickTotal, PUNCH_OF, START_TKD, STEP_ORDER, startKick, stepDrill, summarize, type Drill, type Kick, type Strike } from '../systems/Taekwondo';
import { kickPose } from '../world/HumanArt';
import { createBout, DRILL_LABEL, slotsOf, stepBout, type Bout, type Drill as MmaDrill, type MoveId, type Style } from '../systems/Sparring';
import { afterBout, hasTournament, register, rivalFor, status as tournamentStatus, TOURNAMENTS, NO_RECORD, type Entry } from '../systems/Tournaments';
import { SparringView, sparPose } from '../world/SparringView';

/** La clase de patadas en curso (systems/Taekwondo): el reloj de la clase, la patada elegida y la distancia al pao. */
interface KickState {
  drill: Drill;
  /** time de Phaser al empezar (en guardia, en su sitio); 0 mientras va hacia el puesto. */
  t0: number;
  /**
   * El reloj de la clase (ms): suma pasos cortos (KICK_MAX_STEP) y sólo con el juego en marcha. En pausa o con la
   * pestaña oculta no avanza, y al volver no salta: las órdenes no se pasan solas ni se acumulan.
   */
  t: number;
  last: number;
  hud: number;
  /** Tiles hacia el pao (+) o alejándose (−) desde el puesto. */
  offset: number;
  kick: Strike;
  dir: 1 | -1;
  /** Hacia el blanco (un paso adelante) y a cuántos tiles empieza. */
  axis: { x: number; y: number };
  base: number;
  facing: Facing;
  pad: { tx: number; ty: number } | null;
}

/** Un paso adelante en cada orientación. */
const FACING_AXIS: Readonly<Record<Facing, { x: number; y: number }>> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } };
/** Las teclas de adelante y atrás según hacia dónde se mira. */
const FORE_KEYS: Readonly<Record<Facing, readonly [string, string]>> = { up: ['up', 'upAlt'], down: ['down', 'downAlt'], left: ['left', 'leftAlt'], right: ['right', 'rightAlt'] };
const BACK_OF: Readonly<Record<Facing, Facing>> = { up: 'down', down: 'up', left: 'right', right: 'left' };
/** En el saco: poco hacia delante (está ahí mismo) y algo más hacia atrás. */
const PUNCH_STEP = { fore: 0.35, back: 0.8, speed: 1.6 } as const;

/** Cuánto puede acercarse y alejarse del pao (tiles) y a qué paso (tiles por segundo). */
const KICK_STEP = { fore: 1.2, back: 0.8, speed: 1.6 } as const;
/** Lo más que avanza la clase en un fotograma (ms): tras una pausa o una pestaña oculta, un paso normal y no un salto. */
const KICK_MAX_STEP = 50;
import { NPC } from '../entities/NPC';
import { Walker } from '../entities/Walker';
import { getNpc, PASSENGER_LOOKS, UNIFORM_LOOKS } from '../data/npcs';
import { getJob as jobDef } from '../data/jobs';
import { nextRestock, onShift, placeRestock as placeRestockTask, serveRunner as serveRunnerTask, type JobProgress } from '../systems/Jobs';
import { getGarment, getStore } from '../data/retail';
import { CHARACTERS, type CharacterDef } from '../data/characters';
import { catchUp, characterDay, committedAt, routineFor, whereabouts, type RoutinePicker, type Whereabouts } from '../systems/Characters';
import { effectiveDef, forcedFor, isWithdrawn, outingStatus, type NpcLifeState } from '../systems/NpcAging';
import { STORIES } from '../data/saraStory';
import { GUIDE, ONBOARD, TOUR } from '../data/tour';
import { foundMarkOf, freeBetween, onboardStage, shiftClash, type GuideMode } from '../systems/Agenda';
import { newlyFound } from '../systems/WorldMap';
import { homeEntry, installedIn } from '../systems/Housing';
import {
  applyEffect,
  beatAfterTalk,
  chatFlags,
  chatMood,
  chooseBeat,
  clockOf,
  dayStart,
  helloFor,
  migrateStory,
  noteEvent,
  offerBeat,
  openerFor,
  phoneStory,
  planSummary,
  planForInvite,
  cancelStoryPlan,
  presentBeat,
  watchPlan,
  planLineFresh,
  keepTalk,
  minuteOf,
  talkNow,
  seenEvent,
  type Effect,
  type NamedStory,
  type ReadyBeat,
  type StoryNow,
} from '../systems/Story';
import { cancelGathering, homeOffer, inviteHome, openGatheringOf, playerInGathering, tickGatherings } from '../systems/HomeGathering';
import { getHome, HOMES } from '../data/housing';
import { acceptFavor, canDeliverTo, declineFavor, deliverPackage, emptyNeighborhood, FAVOR_MINUTES, favorFor, favorOfferFor, offerFavor, pendingPackage, pickUpPackage, resolveFavor } from '../systems/Neighborhood';
import { emptySocialEvents } from '../systems/SocialEvents';
import { HUNGER_WARN_BELOW, MEAL_HUNGER, TIRED_WARN_BELOW, WARNING_TEXT } from '../systems/Needs';
import { offCamera, settleNamed, type StuckWatch } from '../systems/Recovery';
import { lodOf, updateDue, type LodStamp, type SimLod } from '../systems/NpcVitality';
import { pickTarget, tileAhead, wallBetween, type Candidate as PickCandidate } from '../systems/Interaction';
import { PlayerInput } from '../systems/PlayerInput';
import { activePopUp, eventClosedLine, eventGossip, posterLines, stallVendors } from '../systems/PopUps';
import { POPUPS } from '../data/popups';
import { CORRO_CEDE, HOST, RAP_CAST, RAP_LINES, RIVAL_STYLE } from '../data/rap';
import { answer, COUNT, crowdOf, exchange, explainTurn, isExtra, isOver, markOf, openBattle, pointsOf, pulsesAt, RAP, rivalOf, scoreOf, settleBattle, sidesOf, startBattle, stepCount, tapText, verdictOf, type Battle, type Count } from '../systems/Rap';
import { BEAT_MS } from '../audio/beat';
import { INTRO, RESERVE_LINES, VELA_DELTA, VELA_NOTES, type VelaDelta } from '../data/circles';
import { HOST_NPC } from '../data/rapCareer';
import { answerReserve, cancelReserve, forgive, greetText, nightLine, reserveDate, reserveToday, settleNights, settleReserve, summaryText } from '../systems/Circles';
import { CorroView } from '../world/CorroView';
import { isOpen as isStallOpen } from '../systems/PlayerStall';
import { PLAYER_STALL } from '../data/playerStall';
import { recordTransitionError } from '../systems/VenueAudit';
import { Character, activityAt } from '../entities/Character';
import { Crowd, profileFor, type Agent, type Clock } from '../systems/Crowd';
import { staffState } from '../systems/StoreKnowledge';
import { crowdBudget, StreetLife, streetProfileFor, type Walker as StreetWalker } from '../systems/StreetLife';
import { actsOf, working as workingAct } from '../systems/StreetActs';
import { chatLine, memoryKey, openingFor, thanksLine } from '../systems/StreetSurvival';
import { closedLines, isOpen, placeForInterior, placeInfo, placeOfPoint, REFUSED_LINE, type PlaceInfo } from '../systems/Places';
import { canEnter, valueIn, zoneOf as reputationZone } from '../systems/Reputation';
import { REPUTATION_TRIGGERS } from '../data/reputation';
import type { WitnessChoice } from '../systems/Police';
import { admit, heldSeat, mayStay, venueOf } from '../systems/Tickets';
import { fixtureAt, nextMoment, stageAt, stateAt, timelineOf, type Timeline } from '../systems/MatchPlay';
import { fanLine, fanMoment, kioskService, reactionTopic } from '../systems/Concourse';
import { FAN_TURNS, type FanTopic } from '../data/concourse';
import { MatchView } from '../world/MatchView';
import { chantAt, spectatorPose, standCues, standMood, supporterOf, type Chant, type StandMood } from '../systems/StandLife';
import { FULLTIME_EXIT, HALFTIME_ERRAND } from '../data/standLife';
import { StandView } from '../world/StandView';
import type { MenuOption } from '../ui/Menu';
import { AmbientDirector, ambientFrame, ambientSituation, facingTowards } from '../systems/AmbientActions';
import type { AmbientPlacement, Placement } from '../entities/Character';
import { PathApproach, tilePath, type ApproachEnd } from '../systems/Navigation';
import { stopAtStation, journeyAfterPortal } from '../systems/Transit';
import { Menus } from './Menus';
import { CrowdView, type StandHook } from '../world/CrowdView';
import { LitterView } from '../world/LitterView';
import { ServiceView } from '../world/ServiceView';
import type { PlayerCall, TableService } from '../systems/TableService';
import { say, type MenuItem, type MoreOption } from '../data/menus';
import { euros } from '../systems/Commerce';
import { WeatherView } from '../world/WeatherView';
import { MaterialView } from '../world/MaterialView';
import { awayFanLook, characterLook, pregnantLook, umbrellaFor } from '../world/WeatherLooks';
import { bumpOf, phaseOn, pregnancyLine } from '../systems/Pregnancy';
import { hashSeed, seededRng, type Rng } from '../systems/MetroDaily';
import { pickFitting } from '../systems/Retail';
import { Atmosphere } from '../world/Atmosphere';
import { StreetEventView } from '../world/StreetEventView';
import { AlleyDealView } from '../world/AlleyDealView';
import { ShoutView } from '../world/ShoutView';
import { alleySpotsOf } from '../systems/AlleyDeals';
import { ERRAND, accept as acceptErrand, decline as declineErrand, episodeKey, errandTarget, report as reportErrand } from '../systems/AlleyErrand';
import { ALLEY_SPOTS } from '../data/alleyDeals';
import { STREET_EVENTS } from '../data/streetEvents';
import { createBout as createStreetBout, endBout, FIGHT, raided, raidAfterMs, RULES as FIGHT_RULES, settle as settleFight, signUp as fightSignUp, stepBout as stepStreetBout, type Bout as StreetBout, type FightEvent, type Outcome } from '../systems/StreetFight';
import type { Night } from '../systems/StreetEvents';
import { EmergencyView } from '../world/EmergencyView';
import { EMERGENCIES } from '../data/emergencies';
import { ProtestView } from '../world/ProtestView';
import { PROTESTS } from '../data/protests';
import { callEmergency } from '../systems/Emergencies';
import { Occlusion } from '../world/Occlusion';
import { ZoneDebugView } from '../world/ZoneDebugView';
import { PopulationInspector } from '../world/PopulationInspector';
import { WaterView } from '../world/WaterView';
import { SkateParkView } from '../world/SkateParkView';
import { ForegroundView } from '../world/Foreground';
import { PopUpView } from '../world/PopUpView';
import { WORKS } from '../data/works';
import { Works } from '../systems/Works';
import { WorksView } from '../world/WorksView';
import { StringLightsView } from '../world/StringLights';
import { DEBUG } from '../config/debug';
import { isRainy, weatherAt, weatherEffects, weatherLabel } from '../systems/Weather';
import { hasCamera } from '../systems/Study';
import { addPhoto, caption, CHALLENGES, PHOTO_LIMITS, SKILL_PER_CHALLENGE, subjectsOf, thumbOk, type CameraKind, type FrameContext } from '../systems/Photos';
import { ChatLog, Conversation, placeOf, weatherKind, type ChatTurn } from '../systems/Chat';
import {
  applyDelta,
  namedRelationLevel,
  CONTACT_OFFER_NOTE,
  contactOfferChance,
  grantContact,
  noteSocialEncounter,
  noteSocialMemory,
  relationshipState,
  type SocialProfile,
} from '../systems/Social';
import { SOCIAL_RELIEF, SPORT_RELIEF, tensionBand, WALK_TILES_PER_POINT } from '../systems/Wellbeing';
import { NAMED_PEOPLE } from '../data/namedPeople';
import { NAMED_VOICES } from '../data/chatNamed';
import { getItem } from '../data/items';
import { giftBlocker, giftsIn, giveGift, MEAL, mealBlocker, shareMeal } from '../systems/Gifts';
import { secretAt, secretEntry, type SecretSpot } from '../systems/UrbanSecrets';
import { collectionRows, shelfLines } from '../systems/Collection';
import { lookRemark } from '../systems/Outfits';
import { DIVISIONS, fatigueBlocker, playerSkill, roundLabel, settleRound as settleSportRound, SPORTS, type SportRound } from '../systems/SportsLeague';
import { ARCADE_GAMES, DRILL_LEVEL_PER, levelFor, reactions, settlePlay, TOURNAMENT, type ArcadeGame, type ArcadeMode } from '../systems/ArcadeLeague';
import { getActivity } from '../data/activities';
import { URBAN_SECRETS } from '../data/urbanSecrets';
import { INIT_SLOT, activePlan, lineFor, markRead, saveNote, tierOf, phoneTick, planFromTalk, postMessage, sendMessage, statusOf, whenLabel, type NpcStatus, type PhoneActionId, type PhoneEnv, type PhoneNews, type PhoneResult } from '../systems/Phone';
import { zoneAt } from '../systems/Zones';
import { WildlifeView } from '../world/WildlifeView';
import { SignalView } from '../world/SignalView';
import { PLAYER_COLORS, PLAYER_H, pumpPeopleFine, setPlayerUniform } from '../world/TextureFactory';
import { withAge, withAppearance } from '../systems/Appearance';
import { RemotePlayers, zoneOf } from '../world/RemotePlayers';
import type { Services } from '../services';
import { LAYER } from '../world/Layers';

/** Lo que se le da a quien pide en la calle: una moneda. */
const SURVIVOR_COIN = 0.5;

export interface WorldSceneData {
  locationId: string;
  spawnId?: string;
  /** Posición exacta; la usa la carga de partida, que no entra por un spawn. */
  position?: Vec2;
  facing?: Facing;
  /** Se llega en tren: la estación arranca con el tren en el andén y las puertas abiertas. */
  byTrain?: boolean;
}

/**
 * Todo lo que responde a E pasa por aquí: personas, puertas y cosas que se
 * miran. Ningún sitio tiene su propio código de interacción; lo decide el dato.
 * Los NPC se leen en vivo: el vigilante camina y su punto de interacción con él.
 */
// BIKE-01 · la bici del jugador (systems/Cycling): con alias, para no chocar con lo importado arriba.
import * as RideSys from '../systems/Cycling';
import { CYCLING as RIDE_CFG } from '../config/cycling';
import { parkedBikeTexture, type RiderLook as BikeRiderLook } from '../world/CyclistArt';
import { collectCompanyBikes, companyBikeBlocker, returnsCompanyBike } from '../systems/Delivery';
import { workshopBikeBlocker } from '../systems/BikeWorkshop';
import { bikeParking } from '../systems/Housing';
import { ROADWAY as BIKE_ROADWAY } from '../systems/LocationSystem';
import { BIKE_SHARE_FARE, BIKE_SHARE_STATIONS, type BikeShareStation } from '../data/bikeShare';
import { bikeDockTexture } from '../world/CyclistArt';
import { BUS_LINES, type BusLine, type BusStop } from '../data/busLines';
import { busAtStop, busSpawnId, clockLabel, firstBus, nextDeparture, type BusRide } from '../systems/Bus';
import { BusStopView } from '../world/BusStopView';

type Interactable =
  | { kind: 'npc'; sprite: Phaser.GameObjects.Sprite; def: NpcDef; lines?: () => readonly string[] }
  | { kind: 'portal'; x: number; y: number; portal: PortalDef }
  // `stallDesk`: el tablón donde se alquila tu puesto del Rastro; `own`: tu puesto, mientras el Rastro está en marcha (CAS-09).
  | { kind: 'inspect'; x: number; y: number; name: string; lines: readonly string[]; board?: { tx: number; ty: number }; venue?: string; stallDesk?: string; own?: true; collection?: true; popup?: string }
  // `vendor`: el ancla de un puesto del rastro que vende (systems/PopUps.stallVendors, CAS-03); sólo mientras está en marcha.
  | { kind: 'terminal'; x: number; y: number; name: string; catalog: string; place?: string; serves?: TerminalDef['serves']; staff?: string; vendor?: string }
  | { kind: 'rack'; x: number; y: number; rack: RackDef; vendor?: string }
  | { kind: 'spot'; x: number; y: number; name: string; activities: readonly string[]; wardrobe?: true; study?: string; gathering?: string; housing?: true | string; lifeStage?: true; job?: string; lines?: readonly string[]; selfCheckout?: string; workshop?: true; fitting?: { point: string; store: string; all: readonly string[] } }
  | { kind: 'event'; x: number; y: number; view: StreetEventView }
  | { kind: 'emergency'; x: number; y: number; view: EmergencyView }
  // CRIME-01 · un robo a otra persona que el jugador tiene delante (StreetLife.witnessOffer), en la víctima.
  | { kind: 'witness'; x: number; y: number }
  // ALLEY-01 · el encargo del callejón (systems/AlleyErrand): la oferta del vendedor de un rato o la entrega en el destino.
  | { kind: 'alley'; x: number; y: number; view: AlleyDealView; action: 'offer' | 'drop' }
  | { kind: 'seat'; x: number; y: number; seat: Seat }
  // BIKE-01 · una bici aparcada que se puede montar (la tuya o la de la empresa), o la que llevas (para bajarte).
  | { kind: 'bike'; x: number; y: number; id: string }
  // Una estación de bici compartida (data/bikeShare.ts): coger (1 €) o devolver la pública.
  | { kind: 'dock'; x: number; y: number; dock: BikeShareStation; spot: RideSys.Spot }
  // AGENT-V2-07 · una parada de autobús (data/busLines.ts): elegir destino y subir.
  | { kind: 'busStop'; x: number; y: number; line: BusLine; stop: BusStop }
  | { kind: 'station'; x: number; y: number; point: string; station: StationId; facing: Facing }
  | { kind: 'court'; x: number; y: number; name: string; point: string; spot: ShootingSpot }
  | { kind: 'pitch'; x: number; y: number; name: string; point: string; pitch: Pitch };

/** CA-05b · el partido de liga que el jugador puede jugar ahora en la pista (systems/League playerFixture). */
type LeagueMatch = { def: LeagueDef; fixture: LeagueFixture; team: string; rival: string };

/** Lo que se dice de un penalti. */
function kickCue(kick: PenaltyKick): string {
  switch (kick.kind) {
    case 'goal': return '¡Gol!';
    case 'saved': return 'Parada del portero';
    case 'post': return '¡Al palo!';
    case 'wide': return 'Fuera';
    case 'weak': return 'Flojo: la recoge el portero';
  }
}

/** Lo que se dice de un tiro, sin más: dentro (limpio o rebotado) o fuera (y por dónde). */
/** FUN-09 · Lo que tiene nombre propio en una foto aunque no sea un edificio: monumentos, fuentes, quioscos… */
const LANDMARKS: Partial<Record<string, string>> = {
  fountain: 'la fuente', monument: 'el monumento', 'poster-column': 'la columna de carteles', kiosk: 'el quiosco',
  'ice-cream-kiosk': 'el quiosco de helados', neon: 'un neón', 'street-lamp-art': 'una farola de forja', altarpiece: 'el retablo',
  'flag-pole': 'el mástil del estadio', 'skate-ramp': 'la rampa de skate', 'flower-bed': 'un parterre de flores', 'bed-tree': 'un árbol de la plaza',
};

/**
 * FUN-09 · La miniatura de una foto: a PHOTO_LIMITS (96 × 64), sin suavizar, en JPEG; si aun así se pasa del tamaño
 * permitido, con menos calidad; y si tampoco, sin miniatura (la foto se guarda con sus datos igual).
 */
function thumbnailOf(img: HTMLImageElement): string | undefined {
  const canvas = document.createElement('canvas');
  canvas.width = PHOTO_LIMITS.thumbW;
  canvas.height = PHOTO_LIMITS.thumbH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return undefined;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const q of [0.7, 0.5, 0.35]) {
    const url = canvas.toDataURL('image/jpeg', q);
    if (thumbOk(url)) return url;
  }
  return undefined;
}

function shotCue(shot: Shot): string {
  switch (shot.kind) {
    case 'swish': return '¡Limpia!';
    case 'rim-in': return '¡Dentro, rebotando en el aro!';
    case 'board-in': return '¡Dentro, de tablero!';
    case 'short': return 'Corto';
    case 'long': return 'Largo';
    case 'left': return 'Se va a la izquierda';
    case 'right': return 'Se va a la derecha';
  }
}

/** Tras cambiar de escena, el fundido (TRANSITION_MS) y lo que tarda un doble toque: E / «acción» se gastan sin hacer nada. */
const ARRIVAL_LOCK_MS = 450;
/** Cada cuánto se recalcula lo que suena: los fundidos de audio/CityAudio rellenan lo de en medio. */
const SOUND_EVERY_MS = 250;
/**
 * Lo que se gasta cada frame horneando el acabado de quien aparece (world/HdCache; unos 24 ms cada aspecto): en
 * juego, poco (cabe en el frame, y quien llega por el borde se hornea antes de verse); al entrar en una escena (el
 * fundido y su primer segundo), mucho, para que quien ya está allí salga con su acabado enseguida.
 */
const FINE_BAKE_MS = 4;
const FINE_BAKE_ENTRY_MS = 40;
const FINE_ENTRY_MS = 1_200;

function anchor(item: Interactable): Vec2 {
  return item.kind === 'npc' ? { x: item.sprite.x, y: item.sprite.y - 10 } : item;
}

/** Lo que queda a la espalda de quien mira hacia un lado: sentado, no se gira hacia el respaldo. */
const BEHIND: Readonly<Record<Facing, Facing>> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Hacia dónde mira quien está en `from` para ver a quien está en `to`. */
function facingTo(from: Vec2, to: Vec2): Facing {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
}

type Keys = Record<string, Phaser.Input.Keyboard.Key>;
/** Las teclas que rematan en el corro (la E, y las que avanzan un diálogo); con el dedo, el botón de acción. */
const TAP_KEYS = ['interact', 'advance', 'advanceAlt'] as const;
const DIGITS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'] as const;

/** A dónde lleva un portal y, si lleva un rato, cuánto: se ve antes de cruzarlo. */
function describePortal(portal: PortalDef): string {
  const parts: string[] = [];
  if (portal.minutes) parts.push(`${portal.minutes} min`);
  return parts.length === 0 ? portal.label : `${portal.label} (${parts.join(', ')})`;
}

/**
 * Una sola Scene sirve cualquier localización: calle, piso o cafetería salen
 * del mismo constructor alimentado por datos. Añadir un sitio nuevo es añadir
 * una entrada en data/locations.ts, no una Scene.
 */
export class WorldScene extends Phaser.Scene {
  private player!: Player;
  private prompt!: Phaser.GameObjects.Image;
  private keys!: Keys;
  private interactables: Interactable[] = [];
  private activeTarget: Interactable | null = null;
  /** Id (systems/Interaction) de lo que se ofrece: el aviso sólo se anima al cambiar de objetivo, no en cada frame. */
  private activeId: string | null = null;
  private readonly npcSerial = new WeakMap<object, number>();
  private npcCount = 0;
  /** Hasta cuándo (reloj de la escena) no se acepta E / «acción» tras llegar: el fundido y un doble toque. */
  private readyAt = 0;
  /** UXN-03: create() pidió el bloqueo y el primer update() aún no lo ha re-armado; `arrivedAt`, cuándo lo hizo. */
  private arrivalPending = false;
  /** Público a propósito: sólo lo lee el e2e (scripts/qa/e2e.mjs installSampler); privado y sin lector, noUnusedLocals falla. */
  arrivedAt: number | null = null;
  private leaving = false;
  /** AGENT-V2-07 · el autobús llega y se va con el jugador dentro: sin control hasta el fundido. */
  private boarding = false;
  /** BUS-FIX-01 · el autobús de cada parada de este mapa, por id de parada. */
  private busViews = new Map<string, BusStopView>();
  /** BUS-FIX-01 · esperando en una parada (menú en vivo): al parar su bus, se abren los destinos. */
  private busWait: { line: BusLine; stop: BusStop } | null = null;
  /**
   * La puerta de calle por la que se entró al sitio de ahora. Un interior con dos puertas a la misma calle (las dos
   * bocas del metro de Puerta Central) devuelve por la de entrada, no por la que diga su salida. Sobrevive al
   * restart de la escena (es la misma instancia); el tren lo borra.
   */
  private cameIn: { from: string; door: string; into: string } | null = null;
  /** VID-06 · aviso del paquete recogido al salir de casa; sobrevive al restart, como cameIn. */
  private pendingNotice: string | null = null;
  private mapWidth = 0;
  /** El mapa de ahora es un interior (LocationDef.kind): la cámara reserva arriba lo que tapa el HUD (fitCamera). */
  private interiorMap = false;
  private mapHeight = 0;
  private metro: MetroSystem | null = null;

  /** Depuración (lifesim.npc): atascados ahora, peldaños intentados y recuperaciones de cada sistema. */
  recoveryStatus(): Record<string, unknown> {
    const sum = (w: StuckWatch | undefined) => w && { stuck: w.stuckCount(), recovered: w.stats.recovered, attempts: w.stats.attempts.slice(1), watching: [...w.entries].map(([k, e]) => ({ npc: k, level: e.level, stalledMs: Math.round(e.stall), forced: !!e.forced })) };
    return { crowd: sum(this.crowd?.watch), street: sum(this.street?.watch), metro: sum(this.metro?.watch), named: { ...this.namedRecovered }, obstacles: [...(this.crowd?.blocked ?? []), ...(this.street?.blocked ?? [])] };
  }

  /**
   * Obras (systems/Works): una vez por minuto de juego pone o quita vallas con quien está ahora en la calle, las
   * pinta y pasa la misma huella a la gente de la calle (systems/StreetLife.setWorks). Nada por localización: son
   * las WORKS cuyo `location` es el de aquí.
   */
  private worksTick(): void {
    const w = this.works;
    if (!w) return;
    const { day, hour, minute } = this.services.state;
    const t = day * 1440 + hour * 60 + minute;
    if (t === w.minute) return;
    w.minute = t;
    // Todos los tiles que toca el cuerpo del jugador y los de cada peatón (su posición puede estar entre dos tiles).
    const occupied: TilePoint[] = [];
    const b = this.player.body as Phaser.Physics.Arcade.Body | null;
    if (b) {
      for (let ty = Math.floor(b.y / TILE); ty <= Math.floor((b.bottom - 1) / TILE); ty++) {
        for (let tx = Math.floor(b.x / TILE); tx <= Math.floor((b.right - 1) / TILE); tx++) occupied.push({ tx, ty });
      }
    } else occupied.push(this.playerTile());
    for (const a of this.street?.agents ?? []) {
      for (const tx of new Set([Math.floor(a.x), Math.ceil(a.x)])) for (const ty of new Set([Math.floor(a.y), Math.ceil(a.y)])) occupied.push({ tx, ty });
    }
    const others = this.street?.blocked.size ? [{ id: 'recovery', tiles: this.street.blocked }] : [];
    const tiles = new Set<string>();
    for (const works of w.list) {
      works.update(t, { loc: w.loc, occupied, others });
      if (works.cancelledOn(day)) this.services.state.cancelWorks(works.def.id, day);
      for (const k of works.footprint(t)) tiles.add(k);
    }
    w.view.sync(t);
    this.street?.setWorks(tiles);
  }

  /** Depuración y e2e: fase de cada obra, tiles cerrados, cuerpos activos y rutas rehechas por las obras. */
  worksStatus(): Record<string, unknown> | null {
    const w = this.works;
    if (!w) return null;
    const t = w.minute;
    return {
      t,
      works: w.list.map((x) => ({ id: x.def.id, phase: x.phase(t), lifecycle: x.lifecycle(t).lifecycle, reason: x.reason(t), closed: x.closed(t), tiles: [...x.footprint(t)].sort() })),
      view: w.view.status(),
      reroutes: this.street?.worksReroutes ?? 0,
    };
  }

  /** Depuración (lifesim.npc.force): corta el paso al NPC que anda más cerca del jugador y lo da por atascado. */
  forceStuck(): string {
    const at = this.playerTile();
    const id = this.crowd?.devForceStuck(at) ?? this.street?.devForceStuck(at) ?? this.metro?.devForceStuck(this.player.x, this.player.y);
    return id === null || id === undefined ? 'nadie andando cerca' : `atascado a la fuerza: ${id}`;
  }

  /** Depuración (lifesim.npc.reset): quita obstáculos temporales y el estado de recuperación. */
  resetRecovery(): void {
    this.crowd?.devResetRecovery();
    this.street?.devResetRecovery();
    this.metro?.watch.reset();
  }

  /** El metro de la escena, para las órdenes de depuración (lifesim.crime). */
  get metroSystem(): MetroSystem | null {
    return this.metro;
  }
  /** La gente de la calle de aquí, si la hay (desarrollo: sus carteristas). */
  get streetSystem(): StreetLife | null {
    return this.street;
  }

  /**
   * Lo que cuesta el sitio ahora, contra su presupuesto (config/budgets.ts): lifesim.perf(). Sólo cuenta lo que hay;
   * los demás barrios no están en memoria (systems/World.ts los calcula del reloj).
   */
  perfStats(): { location: string; interior: boolean; fps: number; quality: QualityLevel; counts: Budget; over: string[]; far: number; budgetScale: number; named: { lod0: number; lod1: number; lod2: number; recomputes: number } } {
    // NPC-VITALITY-01 · personajes con nombre por nivel de simulación y recálculos de paradero por segundo desde la última lectura.
    const lods = [0, 0, 0];
    for (const c of this.characters) lods[c.lod]++;
    const secs = Math.max(0.001, (this.time.now - this.namedRecomputes.since) / 1000);
    const named = { lod0: lods[0], lod1: lods[1], lod2: lods[2], recomputes: Math.round((this.namedRecomputes.n / secs) * 10) / 10 };
    this.namedRecomputes = { n: 0, since: this.time.now };
    const p = this.playerTile();
    const people = [...(this.street?.agents ?? []), ...(this.crowd?.agents ?? [])];
    const near = people.filter((a) => Math.abs(a.x - p.tx) <= 30 && Math.abs(a.y - p.ty) <= 30).length;
    const def = getLocation(this.services.state.locationId);
    const counts: Budget = {
      agents: people.length + (this.metro?.onStage ?? 0),
      near: near + (this.metro?.onStage ?? 0),
      vehicles: (this.traffic?.vehicles.length ?? 0) + (this.bikes?.vehicles.length ?? 0),
      particles: this.atmosphere?.live ?? 0,
      tweens: this.tweens.getTweens().length,
      objects: this.children.length,
      interiors: def.kind === 'interior' ? 1 : 0,
    };
    const budget = BUDGETS[QUALITY.level];
    const over = (Object.keys(budget) as (keyof Budget)[]).filter((k) => counts[k] > budget[k]).map((k) => `${k} ${counts[k]}/${budget[k]}`);
    return { location: def.id, interior: def.kind === 'interior', fps: Math.round(this.game.loop.actualFps), quality: QUALITY.level, counts, over, far: people.length - near, budgetScale: this.street?.budget ?? 1, named };
  }
  private ambience: Ambience | null = null;
  /** Coches, furgonetas y autobuses de la calle (TrafficDef), y quien los pinta. */
  private traffic: Traffic<VehicleType> | null = null;
  /** Cuándo toca volver a decidir qué suena (updateSound) y las fuentes fijas de este sitio, una vez por escena. */
  private soundAt = 0;
  private soundSources: { fixed: Emitter[]; terraces: PlaceInfo[]; inside: PlaceInfo | null } | null = null;
  /** El partido que se ve en el césped de aquí (LocationDef.pitch), si lo hay. */
  private matchView: MatchView | null = null;
  /** La cámara está encuadrando el campo desde la grada (frameMatch). */
  private matchFramed = false;
  /** El resto del estadio por los lados (world/StandView), donde hay partido. */
  private standView: StandView | null = null;
  /** El humor de la grada en este fotograma (systems/StandLife), una vez para todos; null sin partido. */
  private standNow: { tl: Timeline; mood: StandMood; chant: Chant | null } | null = null;
  /** El último minuto mirado (standCues: cada aviso una vez) y el descanso cuyo recado ya se hizo. */
  private standLast: number | null = null;
  private errandFor = '';
  /** El saque del partido cuya salida en oleada ya se ha dado, el último t visto y el final pendiente de preguntar. */
  private exitFor = -1;
  private standLastT = -Infinity;
  private fulltimeAsk: Timeline | null = null;
  /** prefers-reduced-motion: la grada reacciona igual, pero quieta. */
  private reducedMotion = false;
  private trafficView: TrafficView | null = null;
  /** Bicis del carril bici (TrafficDef.bikes): la misma lógica de carril, otro catálogo. */
  private bikes: Traffic<BikeType> | null = null;
  private cyclistView: CyclistView | null = null;
  /** Pies de quien camina por aquí (jugador, personajes y gente): los coches frenan y las puertas se abren. */
  private readonly pedestrians: Feet[] = [];
  /** Personajes que van de un sitio a otro según la hora; se ven sólo si están aquí. */
  private characters: {
    def: CharacterDef;
    sprite: Character;
    now: Whereabouts | null;
    /** Minuto de su horario en que se paró a hablar: mientras dura la charla, no pasa de ahí. */
    heldAt: number | null;
    /** Minutos que va por detrás de su horario desde la última charla. */
    lag: number;
    /** BIO-03b · su definición de siempre (CHARACTERS) y la vida (NpcAging) con la que se calculó `def`. */
    base: CharacterDef;
    life: NpcLifeState | undefined;
    /** NPC-VITALITY-01 · nivel de simulación (systems/NpcVitality), cuándo se recalculó y los ms de juego que lleva sin hacerlo. */
    lod: SimLod;
    lodAt: LodStamp | null;
    skippedMs: number;
  }[] = [];
  /** NPC-VITALITY-01 · recálculos de paradero desde la última lectura de perfStats (lifesim.perf). */
  private namedRecomputes = { n: 0, since: 0 };
  /** BIO-03b · la vida de los que envejecen (GameState.npcLife), releída en cada avance. */
  private npcLife: NpcLifeState | undefined;
  /**
   * Historias de los personajes con nombre que la tienen (systems/Story, data/saraStory.ts), leídas de GameState
   * una vez y olvidadas cuando cambian ahí (evento 'story'): la rutina del día se consulta cada fotograma.
   */
  private readonly stories = new Map<string, NamedStory>();
  /** SOCIAL-02 · Con quién está abierta la charla de una quedada (PlanDef.talk). */
  private dateTalk: string | null = null;
  /** SOCIAL-02 · Una respuesta del móvil que pisa tu turno, esperando «Confirmar igualmente» o «Volver atrás». */
  private storyConfirm: { npc: string; index: number } | null = null;
  /** Lo que su historia tiene que decir (un microevento, un saludo, «¡has venido!»): sale en cuanto el jugador está libre. */
  private storyQueue: (() => void)[] = [];
  /** El móvil (systems/Phone): el último minuto y la última franja ya mirados. */
  private phoneMinute = -1;
  closedSigns: ClosedSigns | null = null;
  /** Si el local donde está el jugador estaba abierto la última vez que se miró (closingTick): avisa al cerrar. */
  private roomOpen = false;
  private phoneSlot = -1;
  /** Gestos de ambiente de los personajes con nombre (systems/AmbientActions), igual que la gente de CrowdView. */
  private characterAmbient: AmbientDirector | null = null;
  /** Suelta a quien atiende al jugador: al cerrar el diálogo vuelve a lo suyo. */
  private endTalk: (() => void) | null = null;
  /** Hay alguien de un local vuelto hacia el jugador mientras su menú está abierto (openOffer). */
  private offerTalk = false;
  /** Gente del local (data/population.ts), sólo en interiores con perfil y mientras el jugador está dentro. */
  private crowd: Crowd | null = null;
  /** Gente de la calle (data/streets.ts), sólo en exteriores con perfil. */
  private street: StreetLife | null = null;
  /** Los gritos de esa gente (StreetLife.shoutsNow), efímeros. */
  private shouts: ShoutView | null = null;
  /** CRIME-01 · El jugador va solo hacia la víctima a la que avisa (Navigation.PathApproach) y cómo acabó el último. */
  private approach: PathApproach | null = null;
  private approachEnded: ApproachEnd | null = null;
  /** Perros y palomas de la calle (sólo donde hay calle con gente). */
  private wildlife: WildlifeView | null = null;
  private signals: SignalView | null = null;
  /** Lluvia, charcos y vaho: sólo fuera. */
  private weatherView: WeatherView | null = null;
  /** El suelo y las fachadas del piloto que se mojan y brillan según de qué son (LocationDef.materials). */
  private materialView: MaterialView | null = null;
  /** Props y cables fuera de cámara, sin pintar (world/SectorCull). */
  private cull: SectorCull | null = null;
  private water: WaterView | null = null;
  private skatePark: SkateParkView | null = null;
  private atmosphere: Atmosphere | null = null;
  private streetEvents: StreetEventView[] = [];
  private protests: ProtestView[] = [];
  private alleyDeals: AlleyDealView[] = [];
  /** ALLEY-01 · el callejón cuyo vendedor te está ofreciendo el encargo (diálogo abierto), o null. */
  private alleyTalk: AlleyDealView | null = null;
  private ringBodies: Phaser.GameObjects.Zone[] = [];
  /** Emergencias del sitio (data/emergencies.ts) y el cuerpo sólido de la autobomba aparcada de cada una. */
  private emergencies: EmergencyView[] = [];
  private engineBodies: Phaser.GameObjects.Zone[] = [];
  /** Mirando un evento: la cámara encuadra el corro hasta que el jugador se mueve. */
  private watching = false;
  /** El corro de rimas de aquí (data/streetActs.ts `crew`), si lo hay, y si estaba en marcha el fotograma anterior. */
  private corro: CorroView | null = null;
  private corroOpen = false;
  /**
   * Tu turno en el corro (systems/Rap): quién ha cedido el sitio, desde dónde entraste y en qué punto va. `pick`: la
   * réplica elegida que espera su remate; `count`: la entrada en marcha, y `tap`, cuándo se tocó; `reactAt`: desde cuándo se
   * ve la respuesta del corro. `free`: sin compás.
   */
  private rap: { battle: Battle; free: boolean; yields: number; dir: number; from: Vec2; ready: boolean; pick: number | null; count: Count | null; tap: number | null; reactAt: number | null; releasing: boolean } | null = null;
  /** Sentado: en qué asiento (data/seating.ts) y desde dónde se sentó, que es a donde vuelve al levantarse. */
  private seatedOn: { seat: Seat; from: Vec2 } | null = null;
  /** Asientos que un personaje con nombre ocupa o a los que va ahora mismo: el jugador no se sienta ahí. */
  private charactersOn: ReadonlySet<string> = new Set();
  /** Con quién se habla ahora (startTalk): un personaje con nombre parado sin charla se suelta solo (systems/Recovery). */
  private talkSprite: Phaser.GameObjects.Sprite | null = null;
  /** Personajes con nombre recuperados (systems/Recovery.settleNamed): charlas colgadas soltadas y retrasos puestos al día. */
  private readonly namedRecovered = { released: 0, resynced: 0 };
  private lighting: Lighting | null = null;
  /** Lo alto que tapa al jugador se aclara mientras le tapa. */
  private occlusion: Occlusion | null = null;
  /** Copas en primer plano con paralaje (LocationDef.foreground). */
  private foreground: ForegroundView | null = null;
  /** Los eventos de la calle (data/popups.ts): puestos, carpa, cabina del DJ… según el calendario. */
  private popUps: PopUpView | null = null;
  /** Obras de aquí (data/works.ts, systems/Works): se decide y se pinta una vez por minuto de juego. */
  private works: { loc: LocationDef; list: Works[]; view: WorksView; minute: number } | null = null;
  /** Guirnaldas de bombillas (LocationDef.garlands). */
  private garlands: StringLightsView | null = null;
  /** Bordes y datos de las zonas (data/zones.ts): sólo con el modo depuración (config/debug.ts). */
  private zoneDebug: ZoneDebugView | null = null;
  /** Inspector de gente (world/PopulationInspector): también sólo con el modo depuración. */
  private inspector: PopulationInspector | null = null;
  private crowdViews: CrowdView[] = [];
  /**
   * Trabajo medio del frame (ms, de empezar el update a acabar de pintar), suavizado: decide el presupuesto de gente
   * de la calle (StreetLife.budget). No el tiempo entre frames: en una pantalla a 30 Hz (un móvil en ahorro de
   * batería) son 33 ms aunque el frame cueste 2, y la calle se vaciaba sin motivo.
   */
  private frameMs = 1000 / 60;
  private frameStart = 0;
  /** INTERACT-01 · inicio del update anterior y la última pulsación (timeDown) ya leída de cada tecla: ver pressedAny. */
  private prevFrameStart = 0;
  private readonly keyRead: Record<string, number> = {};
  private readonly measureFrame = (): void => {
    if (this.frameStart) this.frameMs += (Math.min(performance.now() - this.frameStart, 100) - this.frameMs) * 0.02;
  };
  private litterView: LitterView | null = null;
  /** Lo que hay en las mesas, el pase y la cocina de un local con servicio de mesa. */
  private serviceViews: ServiceView[] = [];
  /** Sentado a una mesa con servicio y ya apuntado en ella: el camarero sabe que está. */
  private dining = false;
  /** Lo que pidió el jugador desde la mesa (otra bebida, otra tapa...): por dónde se abre la carta cuando llega el camarero. */
  private nextOrder: MoreOption | null = null;
  /** El último vino pedido en esta visita: «otra copa» es otra de ese. */
  private lastWine: MenuItem | null = null;
  /** Lo que se ha dicho en las charlas de calle (systems/Chat): la gente anónima se olvida al cambiar de sitio; quien tiene nombre, no. */
  private readonly chatLog = new ChatLog();
  /** Cierra ya la charla de calle en curso (Esc o Q), sin pasar por ninguna respuesta. Sólo mientras hay una. */
  private chatEnd: (() => void) | null = null;
  /** VID-07: «día:npc» a quienes ya les has notado la tensión hoy. */
  private readonly tenseNoticed = new Set<string>();
  /** VID-07: tiles andados aún sin convertir en alivio, y la última posición (en memoria, no se guardan). */
  private walkTiles = 0;
  private walkX = NaN;
  private walkY = NaN;
  /** Lo último que se ha oído en la grada (talkSpectator), de lo más viejo a lo último: se repite lo que hace más que no se oye. */
  private fanRecent: string[] = [];
  /**
   * Lo que el jugador está entrenando ahora (systems/Fitness): el puesto es suyo desde que lo elige hasta que baja
   * de él (para la gente, `claimed`), aunque se corte antes. `releasing`: ya acabó y está bajando.
   */
  /** Tirando a canasta (systems/Basketball): una actividad propia, no un entrenamiento; sus cosas se crean al empezar y se destruyen al acabar. */
  /** Tirando penaltis (systems/Futsal): como la canasta, sus cosas se crean al empezar y se destruyen al acabar. */
  private pitch: {
    point: string;
    def: Pitch;
    session: PenaltySession;
    from: Vec2;
    ball: Phaser.GameObjects.Image;
    keeper: Phaser.GameObjects.Image;
    /** El aspecto de gente de la calle que hace de portero (data/npcs.PASSENGER_LOOKS). */
    look: string;
    meter: Phaser.GameObjects.Graphics;
    score: Phaser.GameObjects.Text;
    releasing: boolean;
    needRelease: boolean;
    /** La tanda ya está guardada: no se cuenta dos veces. */
    saved: boolean;
    cue: { text: string; until: number } | null;
    hintAt: number;
    /** CA-05b · partido de liga (systems/League): de MATCH_SHOTS tiros; `against`, los goles del rival hasta ahora. */
    league: (LeagueMatch & { against: number }) | null;
    /** FUN-03 · reto o concurso (systems/SportsLeague): se liquida al acabar, una vez. */
    round?: SportRound;
  } | null = null;
  private court: {
    point: string;
    spot: ShootingSpot;
    session: ShootingSession;
    geo: Geometry;
    from: Vec2;
    ball: Phaser.GameObjects.Image;
    meter: Phaser.GameObjects.Graphics;
    net: Phaser.GameObjects.Graphics;
    releasing: boolean;
    /** Hasta que se suelta la tecla con la que se empezó, no se carga un tiro. */
    needRelease: boolean;
    cue: { text: string; until: number } | null;
    hintAt: number;
    /** FUN-03 · reto o concurso (systems/SportsLeague): una ronda de SPORTS.basket.shots tiros. */
    round?: SportRound;
  } | null = null;
  /** FUN-09 · el visor de la cámara: el marco (centro en px del mundo) que se mueve sobre la calle; el jugador, quieto. */
  private viewfinder: { g: Phaser.GameObjects.Graphics; cx: number; cy: number; w: number; h: number; hintAt: number; shooting: boolean } | null = null;
  private academyFramed = false;
  /** El ring reservado para un combate (puestos de dentro), hasta `until` (minuto absoluto) o hasta acabar el combate. */
  private ringHold: { location: string; until: number; points: Set<string> } | null = null;
  private spar: { bout: Bout; selected: MoveId; view: SparringView | null; entry?: Entry; ready: boolean; from: Vec2; opponent: string; style: Style; last: number; hud: number; releasing: boolean } | null = null;
  /** FIGHT-01 · peleando en el patio (systems/StreetFight): el mundo espera, como en la academia. */
  private fight: { view: StreetEventView; night: Night; bout: StreetBout; raidMs: number | null; ready: boolean; from: Vec2; releasing: boolean; hud: number; rival: string; blocked: boolean } | null = null;
  /** FIGHT-01 · el acercamiento automático va a mirar la pelea (no a avisar a una víctima). */
  private approachTo: TilePoint | null = null;
  /** DEC-06 · el punto del probador en que está el jugador (va en `claimed`); null fuera. */
  private fittingRoom: string | null = null;
  private workout: { point: string; station: StationId; intensity: Intensity; minutes: number; startMinute: number; from: Vec2; releasing: boolean; hintAt: number; mates: Set<string>; kicks?: KickState; arcade?: { game: ArcadeGame; mode: ArcadeMode; rival?: string; level: number } } | null = null;
  /** Un interactuable estable por persona del local: el indicador de E no se reinicia cada frame. */
  private crowdTargets = new WeakMap<Character, Interactable>();
  /** Compras, bolsa, destino del tren y sitios sin mapa. */
  private menus!: Menus;

  private readonly services: Services;

  constructor(services: Services) {
    super({ key: 'World' });
    this.services = services;
  }

  create(data: WorldSceneData): void {
    const { state, clock, dialogue } = this.services;
    const def = getLocation(data.locationId);
    pruneRiderTextures(this);
    const built = buildLocation(this, def);
    this.cull = new SectorCull(this, built.statics);
    // Donde hay un campo, el partido del calendario jugándose en él (systems/MatchPlay): el mismo se mire o no.
    this.matchView = def.pitch ? new MatchView(this, def.pitch) : null;
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.standView = def.pitch ? new StandView(this, built.widthPx, this.reducedMotion) : null;
    // Llegar (o recargar) no repite avisos ni recados: se empieza a contar desde ahora.
    this.standNow = null;
    this.standLast = null;
    this.errandFor = '';
    this.exitFor = -1;
    this.standLastT = -Infinity;
    this.fulltimeAsk = null;

    this.leaving = false;
    this.activeTarget = null;
    this.activeId = null;
    this.endTalk = null;
    this.talkSprite = null;
    // Un mapa abierto es del sitio de antes: al llegar a otro, cerrado (se vuelve a abrir con M).
    this.services.map.close();
    this.interactables = [];
    this.seatedOn = null;
    // BIO-03b · los retirados (NpcAging) no están; los mudados, con su casa nueva.
    const life = (this.npcLife = this.services.state.npcLife);
    this.characters = CHARACTERS.flatMap((c, i) => {
      if (isWithdrawn(life, c.npc)) return [];
      const entry = { def: effectiveDef(c, life), sprite: new Character(this, getNpc(c.npc), i), now: null as Whereabouts | null, heldAt: null as number | null, lag: 0, base: c, life, lod: 0 as SimLod, lodAt: null as LodStamp | null, skippedMs: 0 };
      // Lo que dice depende de dónde está o a dónde va.
      const lines = (): readonly string[] => {
        const said = (entry.now?.moving ? entry.now.stop.going : entry.now?.stop.lines) ?? entry.sprite.def.lines;
        // Su embarazo (systems/Pregnancy): lo que cuenta en la fase de hoy, después de lo de su parada.
        const day = characterDay(this.absMinute());
        const extra = pregnancyLine(c.npc, phaseOn(c.npc, day), day);
        return extra ? [...said, extra] : said;
      };
      this.interactables.push({ kind: 'npc', sprite: entry.sprite, def: entry.sprite.def, lines });
      return [entry];
    });
    this.characterAmbient = new AmbientDirector(() => this.services.state.hour + this.services.state.minute / 60);

    let position: Vec2;
    let facing: Facing;
    if (data.position) {
      position = data.position;
      facing = data.facing ?? 'down';
    } else {
      const spawn = getSpawn(def, data.spawnId ?? 'entry');
      position = spawnToWorld(spawn);
      facing = spawn.facing;
    }

    this.mapWidth = built.widthPx;
    this.interiorMap = def.kind === 'interior';
    this.mapHeight = built.heightPx;
    this.physics.world.setBounds(0, 0, built.widthPx, built.heightPx);
    this.player = new Player(this, position.x, position.y, facing);

    for (const placement of def.npcs) {
      // NPC-VITALITY-01 · quien tiene rutina (CHARACTERS) va donde le toca: no se pinta además como NPC fijo.
      if (CHARACTERS.some((c) => c.npc === placement.id)) continue;
      const npc = new NPC(
        this,
        placement.tx * TILE + TILE / 2,
        placement.ty * TILE + TILE,
        getNpc(placement.id),
        placement.facing,
      );
      built.solids.add(npc);
      this.interactables.push({ kind: 'npc', sprite: npc, def: npc.def });
    }

    this.metro = def.metro
      ? new MetroSystem(
          this,
          def.id,
          def.metro,
          built.widthPx,
          METRO_CONFIG,
          state,
          {
            debug: this.services.metroDebug,
            announcer: this.services.announcer,
          },
          data.byTrain ?? false,
        )
      : null;
    if (this.metro) {
      // Sin collider con pasajeros ni guardias: un cuerpo inamovible en marcha arrastraba al jugador.
      // Ellos le ceden el paso (Walker.avoid); las paredes siguen chocando.
      for (const { sprite, def: npcDef } of this.metro.talkers) {
        this.interactables.push({ kind: 'npc', sprite, def: npcDef });
      }
    }

    for (const portal of def.portals) {
      // Subir al tren se ofrece en cada puerta; LocationSystem garantiza que hay metro.
      const xs = portal.train && this.metro
        ? this.metro.doorSpots.map((d) => d.x)
        : [portal.tx * TILE + TILE / 2];
      for (const x of xs) {
        this.interactables.push({ kind: 'portal', x, y: portal.ty * TILE + TILE / 2, portal });
      }
    }

    // Cosas que se miran: carteles sueltos y las puertas de los locales sin interior.
    for (const item of def.inspects ?? []) {
      // Encima de un tablón del barrio (PropDef.board) lo sirve su menú (Menus.openBoard: «Carteles», puesto).
      if (def.props.some((p) => p.tx === item.tx && p.ty === item.ty && PROPS[p.kind].board)) continue;
      this.interactables.push({ kind: 'inspect', x: item.tx * TILE + TILE / 2, y: item.ty * TILE + TILE / 2, name: item.name, lines: item.lines, venue: item.venue, stallDesk: item.stallDesk, collection: item.collection, popup: item.popup });
    }
    // Las papeleras (PropDef.waste), de cualquier tipo: se miran como un cartel.
    for (const p of def.props) {
      const waste = PROPS[p.kind].waste;
      if (waste) this.interactables.push({ kind: 'inspect', x: p.tx * TILE + ((PROPS[p.kind].tilesWide ?? 1) * TILE) / 2, y: p.ty * TILE + TILE / 2, name: waste.name, lines: waste.lines });
      // El tablón del barrio: lo que hay cerca y cuándo, calculado al consultarlo (systems/Boards).
      if (PROPS[p.kind].board) this.interactables.push({ kind: 'inspect', x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE / 2, name: 'Tablón del barrio', lines: [], board: { tx: p.tx, ty: p.ty } });
    }
    for (const b of def.buildings ?? []) {
      if (b.study && b.doorX !== undefined) {
        this.interactables.push({ kind: 'spot', x: b.doorX * TILE + TILE / 2, y: doorRow(b) * TILE + TILE / 2, name: b.name, activities: [], study: b.study, lines: b.inspect });
        continue;
      }
      if (!b.inspect || b.doorX === undefined) continue;
      this.interactables.push({ kind: 'inspect', x: b.doorX * TILE + TILE / 2, y: doorRow(b) * TILE + TILE / 2, name: b.name, lines: b.inspect });
    }
    // Percheros de las tiendas de ropa: se ve la prenda, se prueba y se compra.
    for (const rack of def.racks ?? []) {
      this.interactables.push({ kind: 'rack', x: rack.tx * TILE + TILE / 2, y: rack.ty * TILE + TILE / 2, rack });
    }
    // Donde se compra: máquinas y mostradores, cada uno con su catálogo.
    for (const t of def.terminals ?? []) {
      this.interactables.push({ kind: 'terminal', x: t.tx * TILE + TILE / 2, y: t.ty * TILE + TILE / 2, name: t.name, catalog: t.catalog, place: t.place, serves: t.serves, staff: t.staff });
    }
    // Donde se hace algo que lleva un rato: la cama, la cocina, una mesa.
    for (const s of def.spots ?? []) {
      this.interactables.push({ kind: 'spot', x: s.tx * TILE + TILE / 2, y: s.ty * TILE + TILE / 2, name: s.name, activities: s.activities, wardrobe: s.wardrobe, study: s.study, gathering: s.gathering, housing: s.housing, lifeStage: s.lifeStage, job: s.job, selfCheckout: s.selfCheckout, workshop: s.workshop });
    }
    // DEC-06 · cada probador, en el punto de delante de su cabina (data: LocationDef.fittings).
    const fittingPoints = (def.fittings ?? []).map((f) => f.point);
    for (const f of def.fittings ?? []) {
      const pt = def.points?.[f.point];
      if (pt) this.interactables.push({ kind: 'spot', x: pt.tx * TILE + TILE / 2, y: pt.ty * TILE + TILE / 2, name: f.name, activities: [], fitting: { point: f.point, store: f.store, all: fittingPoints } });
    }
    // Donde entrenar: los mismos puestos que usa la gente del gimnasio (data/stations.ts), cada uno en su punto.
    for (const [id, p] of Object.entries(def.points ?? {})) {
      // Ni la portería de los penaltis (systems/Futsal): su horario y su tanda, en data/futsal.ts.
      const pitch = PITCHES[def.id]?.[id];
      // Una canasta no es una máquina del gimnasio: tirar tiene su propia actividad (systems/Basketball).
      const spot = COURTS[def.id]?.[id];
      if (spot) this.interactables.push({ kind: 'court', x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE / 2, name: 'Canasta', point: id, spot });
      else if (pitch) this.interactables.push({ kind: 'pitch', x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE / 2, name: 'Portería', point: id, pitch });
      else if (p.use && KIND_OF[p.use]) this.interactables.push({ kind: 'station', x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE / 2, point: id, station: p.use as StationId, facing: p.facing ?? 'up' });
    }
    // Donde sentarse: los mismos asientos que usa la gente (bancos, sillas, sofás, el andén).
    for (const seat of seatsIn(def)) {
      this.interactables.push({ kind: 'seat', x: seat.tx * TILE + TILE / 2, y: seat.ty * TILE + TILE / 2, seat });
    }
    // BIKE-01 · la bici propia aparece delante de casa si se tiene y aún no existe (la del Taller Biciclo, o una partida
    // de antes). BICI-02: en el sitio de aparcar de la casa de ahora (systems/Housing.bikeParking). La comprada en
    // Decathlon ya se crea al pagarla (scenes/Menus), con su modelo y su color.
    const before = state.bikes;
    const after = RideSys.ensurePlayerBike(before, (state.wallet.inventory.bike ?? 0) >= 1, bikeParking(state.housing));
    if (after !== before) state.setBikes(after);
    // Sin turno de reparto, la bici de empresa que quedó aparcada la recoge el servicio (systems/Delivery).
    const collected = collectCompanyBikes(state.bikes, state.delivery);
    if (collected !== state.bikes) state.setBikes(collected);
    // Se llega montado sólo cruzando en bici entre exteriores (travel); si no, a pie.
    this.bikeViews.clear();
    this.rideEnergy = 0;
    const carried = state.ride;
    const riddenBike = carried.bikeId ? state.bikes.list.find((b) => b.id === carried.bikeId && b.status === 'ridden') : undefined;
    if (riddenBike && carried.phase !== 'ON_FOOT' && carried.phase !== 'DISMOUNTING') {
      state.ride = { ...carried, phase: 'CYCLING', speed: 0, since: this.time.now };
      this.player.setRiding(true, this.riderLookOf(riddenBike));
    } else state.ride = RideSys.onFoot();
    for (const b of state.bikes.list) if (b.location === def.id && b.status === 'parked') this.showBike(b);
    // Las estaciones de bici compartida de aquí (data/bikeShare.ts): un poste sin colisión y su interactable.
    for (const dock of BIKE_SHARE_STATIONS) {
      const pt = dock.location === def.id ? def.points?.[dock.point] : undefined;
      if (!pt) continue;
      const spot: RideSys.Spot = { location: def.id, x: pt.tx * TILE + TILE / 2, y: pt.ty * TILE + TILE, facing: pt.facing ?? 'down' };
      this.add.image(spot.x, spot.y, bikeDockTexture(this)).setOrigin(0.5, 1).setDepth(spot.y);
      this.interactables.push({ kind: 'dock', x: spot.x, y: spot.y - TILE / 2, dock, spot });
    }
    // AGENT-V2-07 · las paradas de autobús de aquí (data/busLines.ts): el poste con su línea y su interactable.
    // BUS-FIX-01: y su autobús, que pasa por horario (world/BusStopView): quien llega en él lo ve parado y marcharse.
    this.boarding = false;
    this.busWait = null;
    this.busViews = new Map();
    for (const line of BUS_LINES) for (const stop of line.stops) {
      const pt = stop.location === def.id ? def.points?.[stop.point] : undefined;
      if (!pt) continue;
      this.busViews.set(stop.id, new BusStopView(this, def, line, stop, pt));
      this.interactables.push({ kind: 'busStop', x: pt.tx * TILE + TILE / 2, y: pt.ty * TILE + TILE / 2, line, stop });
    }
    this.menus = new Menus(this.services, {
      // Si ese puesto está ocupado, otro libre del mismo ejercicio (los tres sacos de la academia); si no hay, se dice.
      trainAt: (point) => {
        const target = this.interactables.find(t => t.kind === 'station' && t.point === point);
        if (target?.kind !== 'station') return;
        const free = this.interactables.find(t => t.kind === 'station' && t.station === target.station && !this.stationBusy(t.point));
        this.openTraining(free?.kind === 'station' ? free : target);
      },
      fight: (style, tournament, drill) => this.startSpar(style, tournament, drill),
      canBoard: (locationId) => !this.leaving && this.services.state.locationId === locationId && !!this.metro?.train.doorsOpen,
      persist: () => this.persist(),
      arriveByTrain: (locationId, minutes) => this.arriveByTrain(locationId, minutes),
      enter: (locationId) => this.go(locationId, 'entry', false),
      takeBus: (line, from, to, ride) => this.takeBus(line, from, to, ride),
      waitBus: (line, stop) => { this.busWait = { line, stop }; },
      fadeOut: () => this.cameras.main.fadeOut(TRANSITION_MS, 0, 0, 0),
      refreshHome: () => this.refreshHome(),
      movedHome: () => this.movedHome(),
      syncBikes: () => this.syncBikes(),
      playArcade: (game, mode, rival) => this.playArcade(game, mode, rival),
    });

    this.physics.add.collider(this.player, built.solids);

    // Al entrar, la gente ya está a mitad de lo suyo: Crowd la reconstruye desde la hora.
    const place = placeForInterior(def.id);
    const profile = place ? profileFor(place.id) : undefined;
    this.crowd = place && profile ? new Crowd(def, place, profile) : null;
    const streetProfile = streetProfileFor(def.id);
    this.street = streetProfile ? new StreetLife(def, streetProfile) : null;
    // El presupuesto de la calidad (config/budgets.ts) es un tope de verdad, no sólo una medida.
    if (this.street) this.street.ceiling = BUDGETS[QUALITY.level].agents;
    this.shouts = this.street ? new ShoutView(this) : null;
    // Un carterista de la calle (systems/Pickpocket) va a por el jugador: se lleva efectivo, nunca más de lo que lleva.
    if (this.street) {
      // Devuelve lo que de verdad se llevó: es lo que consta si se avisa a la patrulla (systems/Police).
      this.street.pickpocket.onRobbed = ({ amount, noticed }): number => {
        const state = this.services.state;
        const took = Math.min(amount, Math.max(0, state.money));
        if (took > 0) {
          state.as('Te han robado', () => {
            state.money = Math.round((state.money - took) * 100) / 100;
          });
          // LIFE-02: un robo con pérdida real baja el ánimo una vez (clave por minuto de juego).
          state.addMoodEvent(-10, `robbed:${this.absMinute()}`);
          // Se guarda ya: cargar la partida en los segundos antes del autoguardado no devuelve el dinero.
          this.persist();
        }
        // Si lo nota, lo sabe en el momento (también si no se llevó nada); si no, lo verá en la cartera.
        if (noticed) this.services.dialogue.start('Tú', [took > 0 ? `¡Eh! ¡Alguien te ha metido la mano en el bolsillo! Te faltan ${euros(took)}.` : '¡Eh! Notas una mano en el bolsillo y te apartas a tiempo: no se lleva nada.']);
        return took;
      };
      // CRIME-01: lo que hizo el jugador al ver un robo ya cuenta (aviso entregado, patrulla que atendió): reputación del
      // barrio con la clave de la denuncia (Reputation.apply no la cuenta dos veces) y se guarda en el momento.
      this.street.onWitness = ({ kind, record }) => {
        if (kind === 'warned') this.endApproach('arrived');
        const state = this.services.state;
        state.addReputation(reputationZone(state.locationId), REPUTATION_TRIGGERS[kind === 'warned' ? 'witness-warn' : 'witness-police'].delta, `witness:${record}`);
        this.persist();
      };
    }
    // Los personajes, primero: nadie de la gente anónima aparece sentado en su sitio.
    this.placeCharacters();
    this.crowd?.populate(this.clockNow(), this.playerTile());
    // Servicio de mesa (systems/TableService): lo que hay en las mesas y lo que el camarero le dice al jugador.
    this.dining = false;
    this.chatLog.forgetCrowd();
    // Dentro, el servicio del comedor; fuera, el de la terraza (la calle lleva el suyo): el mismo TableService y el mismo flujo.
    const services = this.crowd?.service ? [this.crowd.service] : (this.street?.services ?? []);
    this.serviceViews = services.map((s) => new ServiceView(this, s, def, this.crowd?.service ? (profile?.tableService ?? null) : null));
    for (const s of services) s.onPlayer = (call) => this.tableCall(call);
    this.street?.populate(this.clockNow(), this.playerTile());
    const weather = (): ReturnType<typeof weatherAt> => weatherAt(this.services.state.day, this.services.state.hour + this.services.state.minute / 60);
    const hourNow = (): number => this.services.state.hour + this.services.state.minute / 60;
    // La basura de la calle: se rehace con la escena (StreetLife.populate), así que al volver no queda nada de la otra vez.
    this.litterView = this.street ? new LitterView(this, this.street.litter) : null;
    // Donde se juega un partido, la gente del local es la grada: reacciona a lo que pasa en el campo (systems/StandLife).
    const stand = this.matchView ? this.standHook() : null;
    // Un corro de rimas en la calle mueve a su gente por el mismo gancho (world/CorroView).
    const crew = this.street ? actsOf(def.id).find((a) => a.crew) : undefined;
    this.corro = crew ? new CorroView(def, crew, this.reducedMotion) : null;
    this.corroOpen = false;
    this.rap = null;
    this.below = 0;
    this.crowdViews = [this.crowd, this.street].filter((c) => c !== null).map((c) => new CrowdView(this, c, weather, c === this.street, hourNow, (x, y) => isStandable(def, x, y), c === this.crowd ? stand : this.corro));
    // Lo que pasa en sitios escondidos algunas noches (data/streetEvents.ts): su corro es gente como la de la calle.
    this.streetEvents = STREET_EVENTS.filter((e) => e.location === def.id).map((e) => new StreetEventView(this, def, e, weather));
    this.crowdViews.push(...this.streetEvents.map((e) => e.crowd));
    // Concentraciones vecinales en una plaza (data/protests.ts): su gente también es una CrowdView más.
    this.protests = PROTESTS.filter((p) => p.location === def.id).map((p) => new ProtestView(this, def, p, weather));
    this.crowdViews.push(...this.protests.map((p) => p.crowd));
    // Algún rato de trapicheo en un callejón escondido (data/alleyDeals.ts): gente de la calle, una CrowdView más.
    this.alleyDeals = alleySpotsOf(def.id).map((s) => new AlleyDealView(this, def, s, weather));
    this.alleyTalk = null;
    this.crowdViews.push(...this.alleyDeals.map((a) => a.crowd));
    // Emergencias del barrio (data/emergencies.ts): salen del reloj; la llamada al 112 del jugador va en EventMemory.
    this.emergencies = EMERGENCIES.filter((e) => e.location === def.id).map((e) => new EmergencyView(this, def, e, weather, () => this.services.state.events.eventFlags));
    this.crowdViews.push(...this.emergencies.map((e) => e.crowd));
    // La autobomba aparcada es sólida en su fila base (sólo mientras está); la puerta y su acera quedan libres.
    this.engineBodies = this.emergencies.map(() => {
      const zone = this.add.zone(0, 0, 4 * TILE, TILE - 6).setOrigin(0, 0);
      this.physics.add.existing(zone, true);
      this.physics.add.collider(this.player, zone);
      (zone.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      return zone;
    });
    // Donde pelean no se entra: un cuerpo sólido sobre el corro mientras pelean.
    this.ringBodies = this.streetEvents.map((e) => {
      const r = e.ringRect;
      const zone = this.add.zone(r.x, r.y, r.width, r.height).setOrigin(0, 0);
      this.physics.add.existing(zone, true);
      this.physics.add.collider(this.player, zone);
      (zone.body as Phaser.Physics.Arcade.StaticBody).enable = false;
      return zone;
    });
    this.watching = false;
    this.matchFramed = false;
    this.services.hud.setWatching(false);
    const now = this.clockNow();
    this.wildlife = this.street ? new WildlifeView(this, def, this.street, now.day, now.hour + now.minute / 60, this.playerTile()) : null;
    this.crowdTargets = new WeakMap();

    // La hora con la fracción del minuto en curso: los semáforos cambian a su segundo, no a saltos de minuto.
    this.ambience = new Ambience(this, def, () => this.pedestrians);
    const hour = (): number => this.services.clock.minuteOfDay / 60;
    // Con la semilla del lugar, el día y la media hora (como la gente de la calle y de los locales): salir y volver a
    // entrar en el mismo rato enseña el mismo tráfico, y otro día, otro.
    const slot = Math.floor(this.services.clock.minuteOfDay / 30);
    const trafficRng = (flow: string): Rng => seededRng(hashSeed('traffic', def.id, flow, state.day, slot));
    this.traffic = def.traffic ? new Traffic(withDistrictLanes(def, def.traffic), VEHICLES, def.signals ?? [], built.widthPx, trafficRng('cars')) : null;
    // Ningún coche aparece encima del jugador ni de quien ya está en la calle (al volver a la escena, tampoco).
    this.gatherPedestrians();
    this.bikes = def.traffic?.bikes ? new Traffic(withDistrictLanes(def, def.traffic.bikes), BIKES, def.signals ?? [], built.widthPx, trafficRng('bikes')) : null;
    // VEH-HIT-01 · los atropellos son de los coches: una bici sólo frena.
    if (this.bikes) this.bikes.hits = false;
    // Coches y bicis comparten BUDGETS.vehicles (cada Traffic sólo limita por carril): al poblar, el primero no se lo come
    // entero; a cada uno, su parte en proporción a lo que aguantan sus carriles (Traffic.capacity). Menos una plaza,
    // reservada para hail()/forceSpawn(), que no miran limit.
    const vehicleBudget = BUDGETS[QUALITY.level].vehicles - 1;
    if (this.traffic) {
      const bikeCap = this.bikes?.capacity ?? 0;
      this.traffic.limit = Math.round((vehicleBudget * this.traffic.capacity) / (this.traffic.capacity + bikeCap || 1));
    }
    this.traffic?.populate(this.trafficClock(), this.pedestrians);
    if (this.bikes) this.bikes.limit = vehicleBudget - (this.traffic?.vehicles.length ?? 0);
    // Las recogidas de taxi/VTC de la calle piden su coche a este tráfico (StreetLife.advanceRides, Traffic.hail).
    if (this.street) this.street.traffic = this.traffic;
    this.trafficView = this.traffic ? new TrafficView(this, this.traffic, hour, () => weatherAt(state.day, hour()).wet) : null;
    this.bikes?.populate(this.trafficClock(), this.pedestrians);
    this.cyclistView = this.bikes ? new CyclistView(this, this.bikes, hour) : null;
    this.signals = def.signals?.length ? new SignalView(this, def, () => this.services.clock.minuteOfDay) : null;
    this.occlusion = new Occlusion(this);
    this.foreground = new ForegroundView(this, def);
    this.garlands = new StringLightsView(this, def, () => state.hour + state.minute / 60);
    this.popUps = new PopUpView(this, def, this.player, () => this.clockNow(), () => state.hour + state.minute / 60);
    const works = WORKS.filter((w) => w.location === def.id).map((w) => new Works(w));
    // URB-01 · la de hoy, si se canceló antes de guardar o de cambiar de sitio, sigue cancelada.
    for (const w of works) if (state.worksCancelled(w.def.id, state.day)) w.restoreCancelled(state.day);
    this.works = works.length ? { loc: def, list: works, view: new WorksView(this, works, this.player), minute: -1 } : null;
    // Dentro no llueve: al entrar en un local el tiempo se queda en la calle, y el mundo sigue.
    this.weatherView = def.kind === 'exterior'
      ? new WeatherView(this, def, () => weatherAt(state.day, state.hour + state.minute / 60), () => state.hour + state.minute / 60, () => [...this.crowdViews.flatMap((v) => v.people), ...this.characters.map((c) => c.sprite)])
      : null;
    // El agua de un canal (destellos y, de noche, el reflejo de las farolas) y los patinadores de una zona de skate.
    this.water = def.kind === 'exterior' ? new WaterView(this, def, () => state.hour + state.minute / 60) : null;
    this.skatePark = def.skate ? new SkateParkView(this, def, () => state.hour + state.minute / 60) : null;
    // La hora se ve en la calle; dentro manda la luz del local.
    this.lighting = new Lighting(this, def, built, state);
    this.materialView = def.materials ? new MaterialView(this, def, built.windows) : null;
    // Y en la puerta de cada negocio, si está cerrado, su cartel (world/ClosedSigns): lo mismo que dice Places.isOpen.
    this.closedSigns = new ClosedSigns(this, def, state);
    // Lo pequeño que se mueve solo: hojas, vaho, vapor, polvo, humo, el aire del tren (world/Atmosphere).
    const edgeY = def.metro ? def.metro.edgeRow * TILE + 12 : 0;
    this.atmosphere = new Atmosphere(this, def, {
      weather: () => weatherAt(state.day, state.hour + state.minute / 60),
      hour: () => state.hour + state.minute / 60,
      day: () => state.day,
      traffic: () => this.traffic,
      train: () => (this.metro ? { train: this.metro.train, doors: this.metro.doorSpots, edgeY } : null),
    });

    const camera = this.cameras.main;
    camera.setBackgroundColor(PALETTE.ink);
    camera.setRoundPixels(true);
    camera.startFollow(this.player, true, CAMERA_LERP, CAMERA_LERP);
    camera.setFollowOffset(0, CAMERA_LOOK_UP);
    this.fitCamera();
    camera.fadeIn(TRANSITION_MS, 0, 0, 0);
    // Al llegar, un momento sin acción: un doble toque en la puerta no te vuelve a sacar (o meter) nada más entrar.
    this.readyAt = this.time.now + ARRIVAL_LOCK_MS;
    this.arrivalPending = true;
    this.arrivedAt = null;

    // Lo que pasó en el trayecto se cuenta al bajar, cuando ya se ve la estación.
    const ridden = data.byTrain ? this.services.metroEvents.takePending() : null;
    if (ridden) this.time.delayedCall(TRANSITION_MS + 250, () => this.presentRideEvent(ridden));

    const onResize = (): void => this.fitCamera();
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.bindZoomInput();

    this.prompt = this.add.image(0, 0, 'ui-prompt').setDepth(LAYER.prompt).setVisible(false);

    this.bindKeys();

    state.locationId = def.id;
    state.setOffMap(null);
    clock.setPaused(false);
    // En el barrio del estadio, el día de partido se anuncia al llegar (systems/Match): rival y hora del saque; empezado,
    // el marcador de ese momento (systems/MatchPlay, el mismo que en la grada); acabado, el resultado.
    const game = LOCATION_DISTRICT[def.id] === ARENA_MATCHES.district ? (matchNow(state) ?? matchOn(state.day)) : null;
    const live = game ? stateAt(timelineOf(game), this.absMinute()) : null;
    const score = live && live.stage !== 'pre' && game ? `${ARENA_CLUB.short} ${live.score[0]} – ${live.score[1]} ${game.rival}` : '';
    this.services.place.show(!game ? def.name : !score ? `${def.name} · hoy ${ARENA_CLUB.short} – ${game.rival}, ${kickoffLabel(game.kickoff)}` : live!.stage === 'full' ? `${def.name} · final: ${score}` : `${def.name} · ${score} (${live!.clock})`);

    // Hablar no para el mundo: sólo a quien atiende, que vuelve a lo suyo al despedirse.
    const onDialogueClose = (): void => {
      this.endTalk?.();
      this.endTalk = null;
      this.talkSprite = null;
      this.chatEnd = null;
      // SOCIAL-02 · Se cierra antes de aplicar lo elegido (DialogueSystem.choose), que usa el minuto en que empezó.
      this.dateTalk = null;
    };
    dialogue.on('close', onDialogueClose);
    // Una historia cambiada en GameState (aquí o desde la consola de desarrollo) se vuelve a leer.
    const onStory = (id: string): void => {
      this.stories.delete(id);
    };
    state.on('story', onStory);
    // LIFE-02 · «Tienes hambre» / «Estás cansado»: el cruce lo decide systems/Needs; aquí sólo la línea discreta.
    // En cola: si coincide con otro anuncio (metro, pelea), sale después en vez de perderse.
    // GPI-01 · si espera su turno y entretanto has comido o descansado, ya no sale.
    const onNeedsWarning = (text: string): void => this.services.announcer.queue(text, () =>
      text === WARNING_TEXT.hunger ? state.hunger < HUNGER_WARN_BELOW : text === WARNING_TEXT.tired ? state.energy < TIRED_WARN_BELOW
        : text === WARNING_TEXT.starving ? state.starving : true);
    state.on('needs-warning', onNeedsWarning);
    // BIO-03b · un avance de etapa puede cambiar la vida de los que envejecen: se relee (placeCharacters la aplica
    // cuando no se les ve) y, a quien tiene vínculo, la misma línea discreta.
    const onLifeStage = (): void => { this.npcLife = state.npcLife; };
    state.on('lifeStage', onLifeStage);
    state.on('npc-life', onNeedsWarning);
    // El uniforme de trabajo, ya al entrar (y fuera de su sitio, la ropa de siempre).
    this.dressForWork();
    this.services.phone.attach({
      now: () => Math.floor(this.absMinute()),
      status: (npc) => this.phoneEnv().status(npc, Math.floor(this.absMinute())),
      send: (npc, action) => this.sendPhone(npc, action),
      offer: (npc) => {
        const beat = this.storyOfferFor(npc);
        // SOCIAL-02 · Una respuesta que pisa tu turno: primero se confirma o se vuelve atrás.
        if (beat?.choices && this.storyConfirm?.npc === npc) return { accept: 'Confirmar igualmente', decline: 'Volver atrás' };
        if (beat?.choices) {
          const c = beat.choices;
          // FUN-08 · Con cuatro: aceptar, aplazar, otra salida y decir que no.
          if (c.length >= 4) return { accept: c[0].label, later: c[1].label, alt: c[2].label, decline: c[c.length - 1].label };
          return c.length >= 3 ? { accept: c[0].label, later: c[1].label, decline: c[c.length - 1].label } : { accept: c[0].label, decline: c[1].label };
        }
        const { state: st } = this.services;
        // El turno que te guarda Vela (systems/Circles): se contesta o se anula desde su hilo.
        const reserve = npc === HOST_NPC ? st.circles.reserve : undefined;
        if (reserve) return reserve.status === 'offered' ? { accept: RESERVE_LINES.accept, decline: RESERVE_LINES.decline } : { cancel: true };
        const home = homeOffer(npc, st.social[npc], HOMES.find((h) => h.id === st.housing.home), st.socialEvents);
        return { cancel: this.storyOf(npc)?.plan?.status === 'pending', ...home };
      },
      planLine: (npc) => {
        const { state: st } = this.services;
        const reserve = npc === HOST_NPC ? st.circles.reserve : undefined;
        if (reserve?.status === 'accepted') return summaryText(reserve, st.day);
        const story = this.storyOf(npc);
        const def = STORIES[npc];
        return story && def ? planSummary(story, def, this.services.state.day) ?? undefined : undefined;
      },
      read: (npc) => {
        const phone = this.services.state.phone;
        const read = markRead(phone, npc);
        if (read !== phone) this.services.state.setPhone(read);
      },
      persist: () => this.persist(),
      // FUN-09 · «Hacer una foto»: se cierra el móvil y sale el visor sobre la calle.
      takePhoto: () => this.openViewfinder(),
      // BICI-02 · «Mi bici»: el mapa del sitio donde la dejaste, centrado en ella.
      locateBike: () => {
        const bike = RideSys.playerBike(this.services.state.bikes);
        if (!bike) return;
        this.services.phone.close();
        this.services.map.open({ location: bike.location, x: bike.x, y: bike.y, label: bike.status === 'ridden' ? 'Tu bici (vas en ella)' : 'Tu bici' });
      },
      // Un campo del móvil con foco: Phaser no lee teclas ni les quita su efecto (WASD, Espacio, Intro se escriben);
      // al soltarlo, todo vuelve como estaba y sin teclas «pegadas» de antes.
      typing: (on) => {
        const keyboard = this.input.keyboard;
        if (!keyboard) return;
        keyboard.resetKeys();
        this.services.input.releaseAll();
        keyboard.enabled = !on;
        if (on) keyboard.disableGlobalCapture();
        else keyboard.enableGlobalCapture();
      },
    });

    // Partida nueva: la guía del principio, cuando ya se ve la calle (data/tour.ts). Una partida de antes no la ve.
    this.time.delayedCall(TRANSITION_MS + 500, () => this.offerTour());
    const notice = this.pendingNotice ?? this.collectDoorPackage();
    this.pendingNotice = null;
    if (notice) {
      this.persistSoon();
      this.storyQueue.push(() => this.openDialogue('Portal', [notice]));
    }
    // La pantalla de inicio (title.ts) se quita con la calle ya montada.
    this.game.events.emit('lifesim:world-ready');

    const autosave = this.time.addEvent({
      delay: AUTOSAVE_INTERVAL_MS,
      loop: true,
      callback: () => this.persist(),
    });

    this.game.events.on(Phaser.Core.Events.POST_RENDER, this.measureFrame);
    // Alpha-06: quien esté en la sala online y en esta zona, con su aspecto (ui/OnlinePanel guarda la sala entre escenas).
    const remotes = new RemotePlayers(this, () => zoneOf(state.locationId), this.services.online.isBlocked);
    this.services.online.bind(remotes);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.services.online.bind(null);
      remotes.clear();
      this.works?.view.destroy();
      this.works = null;
      this.game.events.off(Phaser.Core.Events.POST_RENDER, this.measureFrame);
      dialogue.off('close', onDialogueClose);
      state.off('story', onStory);
      state.off('needs-warning', onNeedsWarning);
      state.off('lifeStage', onLifeStage);
      state.off('npc-life', onNeedsWarning);
      this.services.phone.attach(null);
      // Lo que su historia iba a decir aquí se pierde con la escena: lo importante (flags, plan) ya está guardado.
      this.storyQueue = [];
      // Nada abierto se queda de la escena de antes: ni una charla (con quien hablaba, soltado) ni un menú, ni el aviso ni el botón táctil.
      this.endTalk?.();
      this.endTalk = null;
      this.talkSprite = null;
      this.chatEnd = null;
      dialogue.close();
      if (this.services.menu.isOpen) this.services.menu.close();
      this.services.attention.close();
      this.services.input.releaseAll();
      this.services.input.setContext({ action: null, back: false, busy: false });
      // Si se cambia de escena entrenando, lo hecho hasta ahora cuenta y el puesto se suelta.
      // FIGHT-01: peleando en el patio, salir del sitio es retirarse (una vez, antes de cambiar de escena).
      this.abandonStreetFight();
      this.destroySpar();
      this.abortTraining();
      this.savePitch();
      this.destroyPitch();
      this.destroyCourt();
      this.services.hint.hide();
      this.scale.off(Phaser.Scale.Events.RESIZE, onResize);
      autosave.remove();
      this.services.metroDebug?.hide();
      this.crowd?.rememberVisitors(this.clockNow());
      this.metro?.shutdown();
      // Lo que sonaba aquí se apaga con un fundido corto: el sitio nuevo sube lo suyo. Las capas son las mismas, no se crean otras.
      this.services.audio.silence();
      this.soundSources = null;
      this.matchView?.destroy();
      this.matchView = null;
      this.standView = null;
      this.standNow = null;
      this.litterView?.destroy();
      this.litterView = null;
      for (const p of this.protests) p.destroy();
      this.protests = [];
      this.zoneDebug?.destroy();
      this.zoneDebug = null;
      this.inspector?.destroy();
      this.inspector = null;
    });
    // Pausar o perder el foco en plena entrada del corro la vuelve a empezar, sin puntuar.
    this.focused = true;
    const onBlur = (): void => {
      this.focused = false;
      this.stopCount();
    };
    const onFocus = (): void => {
      this.focused = true;
    };
    this.game.events.on(Phaser.Core.Events.BLUR, onBlur);
    this.game.events.on(Phaser.Core.Events.FOCUS, onFocus);
    this.events.on(Phaser.Scenes.Events.PAUSE, this.stopCount, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off(Phaser.Core.Events.BLUR, onBlur);
      this.game.events.off(Phaser.Core.Events.FOCUS, onFocus);
      this.events.off(Phaser.Scenes.Events.PAUSE, this.stopCount, this);
      this.services.rapPanel.close();
    });
  }

  private dressedAt = 0;
  /** El último día en que se miraron las cuotas mensuales, y lo que hay que contar de ellas cuando nada esté abierto. */
  private plansDay = -1;
  private planNews: string[] = [];

  /**
   * En el lugar de trabajo (LocationDef.workplace) con el turno abierto (systems/Jobs.onShift), el uniforme del empleo
   * (data/jobs.ts `uniform`); hecho el turno o fuera de ahí, lo de siempre. No toca la apariencia guardada: es una
   * capa encima (world/TextureFactory.setPlayerUniform), y sólo repinta cuando cambia.
   */
  private dressForWork(): void {
    const { state } = this.services;
    const place = getLocation(state.locationId).workplace;
    const job = place ? jobDef(place) : null;
    const wearing = job?.uniform && onShift(state.job, job.id, state.day, Math.floor(this.absMinute())) ? (UNIFORM_LOOKS.find((l) => l.id === job.uniform) ?? null) : null;
    // En el dojang, el dobok con el cinturón de su grado (systems/Taekwondo): al aprobar un examen, cambia ahí mismo.
    const dobok = state.locationId === getAcademy('taekwondo')?.location ? (UNIFORM_LOOKS.find((l) => l.id === `dobok-${BELTS[state.fitness.taekwondo?.belt ?? 0].name}`) ?? null) : null;
    setPlayerUniform(this, wearing ?? dobok, state.appearanceOf('player'));
  }

  update(time: number, delta: number): void {
    this.prevFrameStart = this.frameStart;
    this.frameStart = performance.now();
    const { clock, dialogue, menu, map, input, phone } = this.services;
    input.beginFrame();
    // UXN-03: el bloqueo de llegada cuenta desde el primer fotograma con control, no desde el reloj del fotograma
    // anterior a create(): si la carga tarda más que ARRIVAL_LOCK_MS, una E encolada no debe cruzar de vuelta.
    if (this.arrivalPending) {
      this.arrivalPending = false;
      this.arrivedAt = time;
      this.readyAt = time + ARRIVAL_LOCK_MS;
    }
    // BUS-FIX-01 · los autobuses van a su hora, pase lo que pase en la escena; quien espera en la parada, sube al llegar.
    for (const bus of this.busViews.values()) bus.update(clock.minuteOfDay);
    if (this.busWait) {
      const { line, stop } = this.busWait;
      if (!menu.isOpen || !menu.isLive) this.busWait = null;
      else if (busAtStop(line, stop, clock.minuteOfDay) !== null) {
        this.busWait = null;
        this.menus.busStop(line, stop);
      }
    }
    // El combate reserva la sala: no nacen ni atraviesan el tatami otros alumnos. Sus dos minutos se liquidan al entrar.
    if (this.spar) { this.updateSpar(time, delta); return; }
    // FIGHT-01: peleando en el patio, igual: el reloj y el corro esperan a que acabe.
    if (this.fight) { this.updateFight(time, delta); return; }
    // El destino ya está confirmado: durante el fundido el mapa anterior no puede pisar su posición ni su reloj.
    if (this.leaving || this.boarding) { this.player.halt(); return; }
    // La sala online, cada fotograma: los demás se mueven y lo propio sale como mucho 10 veces por segundo.
    this.services.online.update(zoneOf(this.services.state.locationId), this.player.x, this.player.y, this.player.facing);
    // VID-07: andar relaja. Saltos de más de 3 tiles (teleport, carga) y ratos con diálogo o menú no cuentan; NaN tampoco.
    const walked = Math.hypot(this.player.x - this.walkX, this.player.y - this.walkY) / TILE;
    this.walkX = this.player.x;
    this.walkY = this.player.y;
    if (walked <= 3 && !dialogue.isOpen && !menu.isOpen) {
      this.walkTiles += walked;
      if (this.walkTiles >= WALK_TILES_PER_POINT) {
        this.walkTiles -= WALK_TILES_PER_POINT;
        this.services.state.wellbeingSource('walk', 1);
      }
    }
    if (time - this.dressedAt > 500) {
      this.dressedAt = time;
      this.dressForWork();
    }
    if (this.plansDay !== this.services.state.day) {
      this.plansDay = this.services.state.day;
      this.settlePlans();
    }
    if (this.planNews.length && !dialogue.isOpen && !menu.isOpen && !this.workout) dialogue.start('Cuotas', this.planNews.splice(0));
    this.updateSound(time);
    this.matchView?.update(this.absMinute(), time);
    this.updateStand(time);
    // El acabado de quien acaba de aparecer, a ratos (world/HdCache): más mientras la escena entra.
    pumpPeopleFine(this.cameras.main.fadeEffect.isRunning || time - this.time.startTime < FINE_ENTRY_MS ? FINE_BAKE_ENTRY_MS : FINE_BAKE_MS);

    this.cull?.update();
    // Tras un salto (dormir, un turno, el metro) el reloj espera a que se lea lo que ha pasado; sin nada abierto, sigue.
    // En tu turno del corro de rimas, también entre pregunta y pregunta.
    if (clock.isHeld && !dialogue.isOpen && !menu.isOpen && !this.leaving && !this.rap) clock.release();
    // Cerrado el menú de quien atiende (y sin nada más abierto), vuelve a lo suyo.
    if (this.offerTalk && !menu.isOpen && !dialogue.isOpen) {
      this.offerTalk = false;
      this.endTalk?.();
      this.endTalk = null;
      this.talkSprite = null;
    }
    // Junto a la hora se dice si corre: el mapa, un menú que no es «en vivo» y la lectura tras un salto lo paran; el móvil, no.
    const { attention } = this.services;
    const stopped = map.isOpen || attention.isOpen || clock.isHeld || clock.isPaused || (menu.isOpen && !menu.isLive && !dialogue.isOpen);
    this.services.hud.setClockMode(stopped ? 'paused' : phone.isOpen ? 'phone' : 'running');

    // VID-04 (ui/AttentionPanel): atendiendo a un cliente el mundo y el reloj esperan, como con un menú. Va antes que el
    // mapa, el móvil y la pausa para que M, P o Esc no se le adelanten: ◀ ▶ eligen, E entrega y Esc lo deja.
    if (attention.isOpen) {
      this.player.halt();
      this.prompt.setVisible(false);
      this.services.hint.hide();
      input.setContext({ action: null, back: false, busy: true });
      attention.tick(delta);
      if (this.pressedAny(['left', 'leftAlt', 'up', 'upAlt'])) attention.move(-1);
      else if (this.pressedAny(['right', 'rightAlt', 'down', 'downAlt'])) attention.move(1);
      else if (this.pressedAny(['interact', 'advance', 'advanceAlt'])) attention.deliverSelected();
      else if (this.pressedAny(['cancel', 'cancelAlt'])) attention.cancel();
      return;
    }

    // El mapa es un modo de interfaz, como el menú: el jugador se para, nada responde a la E y el
    // mundo espera (ni reloj ni gente) hasta cerrarlo. M o Esc lo cierran; su botón, también.
    if (map.isOpen) {
      this.player.halt();
      this.prompt.setVisible(false);
      this.services.hint.hide();
      input.setContext({ action: null, back: false, busy: true });
      if (this.pressedAny(['map', 'cancel', 'cancelAlt'])) map.close();
      return;
    }
    if (!menu.isOpen && !dialogue.isOpen && !phone.isOpen && this.pressedAny(['map'])) {
      this.player.halt();
      map.open();
      return;
    }

    // El móvil (ui/Phone): el jugador se para y el mundo sigue, así las respuestas llegan mientras mira. P lo
    // cierra; Esc vuelve atrás. Si algo abre un diálogo o un menú (un aviso del andén), el móvil se guarda.
    if (phone.isOpen && (dialogue.isOpen || menu.isOpen)) phone.close();
    if (phone.isOpen) {
      this.player.halt();
      this.prompt.setVisible(false);
      this.services.hint.hide();
      input.setContext({ action: 'Elegir', back: true, busy: true });
      if (phone.isTyping) {
        // Escribiendo en el móvil, las teclas son letras: ni cierra, ni elige, ni mueve (Phaser ya no lee el teclado).
      } else if (this.pressedAny(['phone'])) phone.close();
      else if (this.pressedAny(['cancel', 'cancelAlt'])) phone.back();
      else if (this.pressedAny(['up', 'upAlt', 'left', 'leftAlt'])) phone.move(-1);
      else if (this.pressedAny(['down', 'downAlt', 'right', 'rightAlt'])) phone.move(1);
      else if (this.pressedAny(['interact', 'advance', 'advanceAlt'])) phone.confirm();
      else {
        const digit = DIGITS.findIndex((name) => this.pressedAny([name]));
        if (digit >= 0) phone.pick(digit);
      }
    } else if (!menu.isOpen && !dialogue.isOpen && !this.court && !this.pitch && !this.workout && !this.player.isBusyTraining && this.time.now >= this.readyAt && this.pressedAny(['phone'])) {
      this.player.halt();
      phone.open();
    } else if (!menu.isOpen && !dialogue.isOpen && !this.court && !this.pitch && !this.workout && !this.player.isBusyTraining && !this.seatedOn && !this.player.isSeated && !this.leaving && this.time.now >= this.readyAt && this.pressedAny(['cancel', 'cancelAlt'])) {
      // Esc (o Q) sin nada que cerrar ni de lo que levantarse: la pausa (ui/PauseMenu, la monta main.ts).
      this.player.halt();
      this.game.events.emit('lifesim:pause');
      return;
    }

    // Un menú abierto para el mundo: se elige con W/S y E, o con 1–9. Uno «en vivo» (pedir en la
    // mesa, pagar la cuenta) deja al local seguir: el jugador se queda quieto y el resto, no.
    const liveMenu = menu.isOpen && !dialogue.isOpen && menu.isLive;
    if (menu.isOpen && !dialogue.isOpen) {
      this.player.halt();
      this.prompt.setVisible(false);
      this.services.hint.hide();
      input.setContext({ action: 'Elegir', back: true, busy: true });
      if (this.pressedAny(['up', 'upAlt'])) menu.move(-1);
      else if (this.pressedAny(['down', 'downAlt'])) menu.move(1);
      else if (this.pressedAny(['interact', 'advance', 'advanceAlt'])) menu.confirm();
      else if (this.pressedAny(['cancel', 'cancelAlt'])) menu.cancel();
      else {
        const digit = DIGITS.findIndex((name) => this.pressedAny([name]));
        if (digit >= 0) menu.confirm(digit);
      }
      // El mundo espera, pero quien atiende acaba de girarse hacia el jugador: sólo se pinta (no se simula), así la media
      // vuelta termina en vez de quedarse en el perfil mientras el menú esté abierto.
      if (!liveMenu && this.offerTalk) for (const view of this.crowdViews) view.sync(time);
      if (!liveMenu) return;
    }

    // Con un diálogo abierto el jugador escucha, quieto; el resto del mundo sigue a lo suyo.
    const talking = dialogue.isOpen;
    if (talking) {
      this.player.halt();
      this.prompt.setVisible(false);
      this.services.hint.hide();
      // Con opciones se elige tocándolas (ui/DialogueBox); si no, el botón de acción sigue.
      // «Volver» (Esc) también en el móvil, donde haya algo que cancelar: cerrar la charla o despedirse.
      input.setContext({ action: dialogue.choices.length > 0 ? null : 'Seguir', back: !!this.chatEnd || dialogue.canCancel, busy: true });
      // Cada respuesta tiene su número (la despedida es la última, y ya no se queda sin tecla). Esc o Q: la charla
      // de calle se cierra anotando que os visteis; cualquier otra se cierra, o elige su despedida si es una pregunta.
      const picked = DIGITS.findIndex((name) => this.pressedAny([name]));
      if (picked >= 0) dialogue.choose(picked);
      else if (this.pressedAny(['cancel', 'cancelAlt'])) {
        if (this.chatEnd) this.chatEnd();
        else dialogue.cancel();
      } else if (this.pressedAny(['interact', 'advance', 'advanceAlt'])) dialogue.advance();
    }

    clock.update(delta);
    this.phoneTick();
    this.closingTick();
    this.metro?.update(delta, time, this.player);
    this.placeCharacters(delta);
    this.crowd?.update(delta, this.clockNow(), this.playerTile());
    // LOD de gente: si los frames cuestan más, sale menos gente de paso; si sobra, vuelve (systems/StreetLife.crowdBudget).
    if (this.street) this.street.budget = crowdBudget(this.street.budget, this.frameMs);
    this.street?.update(delta, this.clockNow(), this.playerTile());
    this.worksTick();
    this.updateCorro(time);
    for (const view of this.crowdViews) view.sync(time);
    this.litterView?.sync();
    for (const view of this.serviceViews) view.sync(time);
    // Con el aviso de la E encima de alguien, la frase del corro sube un tile: no se pisan.
    const lift = this.prompt.visible ? 1 : 0;
    const said = this.corro?.line(this.street?.agents ?? [], { x: this.player.x / TILE - 0.5, y: this.player.y / TILE - 1 }) ?? [];
    if (this.street) this.shouts?.sync([...said.map((s) => ({ who: { x: s.who.x, y: s.who.y - lift }, text: s.text, verse: true })), ...this.street.shoutsNow()]);
    // Se acaba el turno (cierra el local, se va el camarero) con el jugador esperando a la mesa: nadie vendrá.
    // Se mira cada frame, también con el menú de la mesa abierto (es «en vivo»: el mundo sigue): se cierra ese
    // menú, se cierra su cuenta como al levantarse (lo comido se paga) y sigue sentado, sin servicio. Comiendo, acaba su plato.
    const tables = this.tableService;
    if (this.dining && tables && !tables.staffed && tables.playerTable?.state !== 'SERVED') {
      if (menu.isOpen && menu.isLive) menu.close();
      // Con la cuenta ya pagada no hay nada que contar: se acaba el servicio sin aviso.
      this.leaveTable(tables.playerTable?.state === 'PAID' ? undefined : 'Ya no queda nadie atendiendo.');
    }
    const { hour, minute } = this.services.state;
    this.wildlife?.update(delta, time, hour + minute / 60, this.playerTile(), (this.player.body as Phaser.Physics.Arcade.Body).speed > 1);
    this.gatherPedestrians();
    this.ambience?.update();
    // Lo que enseña la cámara: un atascado sólo se va fuera de ella (Traffic.update).
    const seen = this.cameras.main.worldView;
    const view = [seen.x, seen.right] as const;
    // El presupuesto de vehículos es de los dos flujos juntos: cada uno puede llenar lo que el otro deja libre. Una plaza
    // queda reservada para hail()/forceSpawn(), que no miran limit: con un taxi pedido, el total tampoco pasa del tope.
    const vehicleBudget = BUDGETS[QUALITY.level].vehicles - 1;
    if (this.traffic) this.traffic.limit = vehicleBudget - (this.bikes?.vehicles.length ?? 0);
    this.traffic?.update(delta, this.trafficClock(), this.pedestrians, view);
    // VEH-HIT-01 · atropello al jugador: la lesión en el estado. A un NPC, sólo se para el coche (Traffic).
    for (const hit of this.traffic?.accidents ?? []) {
      if (hit.victim !== 'player') continue;
      const state = this.services.state;
      const out = injure(state, hit, state.absMinute());
      state.energy = out.energy;
      state.injury = out.injury;
    }
    this.trafficView?.sync(time);
    // Después del update de los coches: con la cuenta de este frame, no con la de antes (si no, 17 + 8 = 25).
    if (this.bikes) this.bikes.limit = vehicleBudget - (this.traffic?.vehicles.length ?? 0);
    this.bikes?.update(delta, this.trafficClock(), this.pedestrians, view);
    this.cyclistView?.sync();
    this.signals?.update(time);
    this.weatherView?.update(delta);
    if (this.materialView) this.materialView.update(weatherAt(this.services.state.day, this.services.state.hour + this.services.state.minute / 60).wet);
    this.water?.update(time);
    this.skatePark?.update(time);
    this.atmosphere?.update(delta);
    // Los eventos de calle siguen su reloj aunque el jugador mire: minutos absolutos, los de systems/StreetEvents.
    const eventMinute = this.services.state.day * 1440 + this.services.clock.minuteOfDay;
    this.streetEvents.forEach((e, i) => {
      const was = e.phaseNow;
      e.update(eventMinute, time);
      // CITY-02: quien pasa por la boca del callejón se gira (o no) al empezar cada asalto; y a la hora del rumor, en una
      // noche con pelea, alguien de paso por allí lo comenta (una vez al día, la diga o no el jugador delante).
      const mouth = e.def.lookout ?? e.def.vantage;
      if (this.street && e.phaseNow === 'fight' && was !== 'fight') this.street.react({ x: mouth.tx, y: mouth.ty }, 6);
      const rumor = this.street ? e.event.rumorDue(eventMinute) : null;
      if (rumor && this.street?.rumor({ x: mouth.tx, y: mouth.ty }, 12, rumor)) e.event.rumorSaid(eventMinute);
      (this.ringBodies[i].body as Phaser.Physics.Arcade.StaticBody).enable = e.ringActive;
      // FIGHT-01: la inscripción de esta noche, si la hay: llega su asalto, suena el vigía o ya no se presentó.
      this.tickFightEntry(e, eventMinute);
    });
    this.protests.forEach((p) => {
      p.update(eventMinute, time);
      // El corte de calle (def.closure): de montaje a dispersión, coches y bicis paran ante él como ante un rojo fijo.
      // Se aplica cada fotograma y es idempotente: al recargar a mitad vuelve solo, sin guardarse, y en la limpieza se
      // reabre. Los peatones no cambian: StreetLife ya evita la calzada salvo el paso de cebra, y el tramo no lo pisa.
      if (!p.closure) return;
      for (const flow of [this.traffic, this.bikes]) {
        if (!flow) continue;
        if (p.closing) flow.close(p.closure);
        else flow.reopen(p.closure.id);
      }
    });
    // Trapicheo en callejones (systems/AlleyDeals): con el mismo reloj; se cortan si el jugador se queda mirando.
    // ALLEY-01: con la oferta delante o la conversación abierta, el vendedor te está hablando: no cuenta como quedarse mirando.
    const offering = this.alleyTalk ?? (this.activeTarget?.kind === 'alley' && this.activeTarget.action === 'offer' ? this.activeTarget.view : null);
    this.alleyDeals.forEach((a) => {
      a.update(eventMinute, this.playerTile(), [], a === offering);
    });
    // El plazo del encargo corre en cualquier sitio (también dormido o en el metro): vence en el primer fotograma después.
    if (this.services.state.settleAlley()) this.persist();
    // Emergencias: el mismo reloj. La autobomba sólo es sólida si el jugador no está ya encima (nunca queda encerrado).
    this.emergencies.forEach((e, i) => {
      e.update(eventMinute, time);
      const body = this.engineBodies[i].body as Phaser.Physics.Arcade.StaticBody;
      const r = e.engineRect;
      if (!r) {
        body.enable = false;
        return;
      }
      if (!body.enable && !r.contains(this.player.x, this.player.y - 2)) {
        this.engineBodies[i].setPosition(r.x, r.y).setSize(r.width, r.height);
        body.updateFromGameObject();
        body.enable = true;
      }
    });
    // Quien está en el corro, en el callejón o mirando un incendio no anda a la vez por la calle (la misma persona en dos sitios).
    if (this.street && (this.streetEvents.length || this.protests.length || this.alleyDeals.length || this.emergencies.length)) {
      this.street.claimLooks(new Set([...this.streetEvents.flatMap((e) => e.looks), ...this.protests.flatMap((p) => p.looks),...this.alleyDeals.flatMap((a) => a.agents.map((g) => g.look)), ...this.emergencies.flatMap((e) => e.looks)]));
    }
    // Mirando: en cuanto el jugador se mueve, la cámara vuelve a él.
    if (this.watching && (this.player.body as Phaser.Physics.Arcade.Body).speed > 1) this.stopWatching();
    this.lighting?.tick(time);
    this.occlusion?.update(this.player, delta);
    this.foreground?.update(this.player, delta);
    this.popUps?.update(time);
    this.garlands?.update(time);
    // Modo depuración (F3 en desarrollo): se crea al encenderlo y desaparece del todo al apagarlo.
    if (DEBUG.mode && !this.zoneDebug) this.zoneDebug = new ZoneDebugView(this, this.services.state.locationId);
    else if (!DEBUG.mode && this.zoneDebug) {
      this.zoneDebug.destroy();
      this.zoneDebug = null;
    }
    this.zoneDebug?.update(this.playerTile(), this.clockNow());
    if (DEBUG.mode && !this.inspector) this.inspector = new PopulationInspector();
    else if (!DEBUG.mode && this.inspector) {
      this.inspector.destroy();
      this.inspector = null;
    }
    this.inspector?.update(
      this.playerTile(),
      this.services.state.locationId,
      this.clockNow(),
      [...(this.street?.agents ?? []), ...(this.crowd?.agents ?? [])],
      { stuck: (this.street?.watch.stuckCount() ?? 0) + (this.crowd?.watch.stuckCount() ?? 0) + (this.metro?.watch.stuckCount() ?? 0), entry: (a) => (this.street?.agents.includes(a as StreetWalker) ? this.street.watch : this.crowd?.watch)?.entries.get(a.id) },
      // Los personajes con nombre: los que van por el barrio con su rutina y los que están en su puesto (la barra, el mostrador).
      [
        ...this.characters.filter((c) => c.sprite.visible).map((c) => c.sprite),
        ...this.interactables.flatMap((i) => (i.kind === 'npc' && i.sprite.visible ? [i.sprite] : [])),
      ].map((s) => ({ id: (s as Character).def.id, name: (s as Character).def.name, tx: s.x / TILE, ty: s.y / TILE })),
    );
    if (talking || liveMenu || phone.isOpen) {
      // Sentado, sigue respirando (y comiendo) mientras habla o elige.
      if (this.player.isSeated) this.player.seatedFrame(time, null, this.tableService?.playerEating ?? false);
      return;
    }
    if (this.player.isSeating) {
      this.updateSeated(time);
      return;
    }
    if (this.viewfinder) {
      this.updateViewfinder(time, delta);
      return;
    }
    if (this.rap) {
      this.updateRap(time);
      return;
    }
    if (this.court) {
      this.updateCourt(time, delta);
      return;
    }
    if (this.pitch) {
      this.updatePitch(time, delta);
      return;
    }
    if (this.player.isBusyTraining || this.workout) {
      this.updateTraining(time);
      return;
    }

    // MAP-08: fuera, el chaparrón, la tormenta o la niebla frenan el paso; bajo techo, nada.
    const paceState = this.services.state;
    this.player.weatherPace = (getLocation(paceState.locationId).kind === 'exterior' ? weatherEffects(weatherAt(paceState.day, paceState.hour + paceState.minute / 60)).walkPace : 1) * injuryPace(paceState.injury, paceState.absMinute()) * healthModifiers(paceState.healthValue, paceState.hunger).speed;
    // Teclas y joystick, al mismo movimiento: las teclas por su lado y el stick, analógico. En bici, la física de systems/Cycling.
    if (paceState.ride.phase !== 'ON_FOOT') this.rideFrame(delta);
    else {
      const keys = {
        up: this.keyHeld('up') || this.keyHeld('upAlt'),
        down: this.keyHeld('down') || this.keyHeld('downAlt'),
        left: this.keyHeld('left') || this.keyHeld('leftAlt'),
        right: this.keyHeld('right') || this.keyHeld('rightAlt'),
        analog: input.stick as { x: number; y: number },
      };
      // CRIME-01: yendo solo hacia la víctima a la que avisa, se empuja como el joystick (misma física y choques).
      // Cualquier dirección del jugador (tecla o stick) lo corta y manda la suya en este mismo frame.
      if (this.approach) {
        const manual = keys.up || keys.down || keys.left || keys.right || Math.hypot(keys.analog.x, keys.analog.y) > 0.15;
        const offer = this.approachTo ? null : this.street?.pickpocket.decidedVictim('warn');
        const me = { x: this.player.x / TILE - 0.5, y: (this.player.y - 1) / TILE - 0.5 };
        // FIGHT-01: o hacia el sitio libre junto al corro, para mirar la pelea.
        const goal = this.approachTo ? { x: this.approachTo.tx, y: this.approachTo.ty } : offer ? { x: offer.victim.x, y: offer.victim.y } : null;
        const r = this.approach.step(delta, me, goal, manual);
        if (r.end) this.endApproach(r.end);
        else if (this.approachTo && !r.dir) this.endApproach('arrived');
        else keys.analog = r.dir ?? { x: 0, y: 0 };
      }
      this.player.move(keys);
    }

    this.syncState();
    this.discoverAround();

    // Lo que su historia tiene que decir (systems/Story): de uno en uno y sólo con el jugador libre. Si no hay
    // nada pendiente, quizá le salude ella primero al cruzarse.
    if (!dialogue.isOpen && !menu.isOpen && this.time.now >= this.readyAt) {
      const next = this.storyQueue.shift();
      if (next) {
        next();
        return;
      }
      this.storyHello();
      if (dialogue.isOpen) return;
    }

    const target = this.nearestInteractable();
    this.updatePrompt(target);
    const arriving = this.time.now < this.readyAt;
    input.setContext({ action: arriving ? null : this.actionLabel(target), back: false, busy: false, riding: this.services.state.ride.phase !== 'ON_FOOT' });

    // Una sola cosa por pulsación: si algo abrió un diálogo o un menú en este mismo frame (un aviso del andén),
    // la pulsación se gasta sin abrir otro encima.
    const free = !dialogue.isOpen && !menu.isOpen && !arriving;
    if (this.pressedAny(['interact'])) {
      if (target && free) this.interact(target);
    } else if (this.pressedAny(['bag'])) {
      if (!free) return;
      this.player.halt();
      this.menus.openBag();
    }
  }

  /**
   * Un píxel del juego mide lo mismo en todas partes: el zoom sale de la
   * ventana (en enteros de píxel físico, al menos VIEW_WIDTH × VIEW_HEIGHT de mundo), no del sitio. Así
   * nadie cambia de tamaño al cruzar una puerta. Si el mapa no llena el
   * viewport, se ensanchan los límites de cámara para que quede centrado en
   * lugar de pegado a una esquina.
   */
  /** Zoom del jugador (pasos enteros, recortados al rango de la pantalla): rueda, + / − y pellizco (ui/PinchZoom). */
  private bindZoomInput(): void {
    const zoomBy = (delta: 1 | -1): void => {
      const { dialogue, menu, map, phone } = this.services;
      if (dialogue.isOpen || menu.isOpen || map.isOpen || phone.isOpen) return;
      const { width, height } = this.scale.gameSize;
      zoomPreference.set(clampZoomStep(width, height, zoomPreference.get() + delta));
    };
    let wheel = 0;
    let lastWheel = 0;
    const onWheel = (_p: unknown, _o: unknown, _dx: number, dy: number): void => {
      // Lo que llega durante la espera o en sentido contrario no se guarda para el gesto siguiente.
      if (this.time.now - lastWheel < 150) return;
      if (Math.sign(dy) !== Math.sign(wheel)) wheel = 0;
      wheel += dy;
      if (Math.abs(wheel) < 100) return;
      lastWheel = this.time.now;
      zoomBy(wheel < 0 ? 1 : -1);
      wheel = 0;
    };
    const onKey = (e: KeyboardEvent): void => {
      const t = e.target;
      if (e.ctrlKey || e.metaKey || e.altKey || (t instanceof Element && t.matches('input, textarea, select, [contenteditable]'))) return;
      if (e.key === '+' || e.key === '=' || e.key === 'Add') zoomBy(1);
      else if (e.key === '-' || e.key === 'Subtract') zoomBy(-1);
    };
    const onPinch = (e: Event): void => zoomBy((e as CustomEvent<1 | -1>).detail);
    this.input.on('wheel', onWheel);
    window.addEventListener('keydown', onKey);
    window.addEventListener('lifesim:zoom', onPinch);
    const offPref = zoomPreference.onChange(() => this.fitCamera());
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.input.off('wheel', onWheel);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('lifesim:zoom', onPinch);
      offPref();
    });
  }

  private fitCamera(): void {
    const camera = this.cameras.main;
    const { width, height } = this.scale.gameSize;
    // En vertical el encuadre gira (pixelZoom): si no, un móvil de pie ve el triple de mundo y la gente sale diminuta.
    // Escala de píxel entera (world/PixelScale): un píxel del mundo, siempre los mismos píxeles físicos.
    const zoom = playerZoom(width, height, zoomPreference.get());
    camera.setZoom(zoom);

    const boundsWidth = Math.max(this.mapWidth, width / zoom);
    const boundsHeight = Math.max(this.mapHeight, height / zoom);
    // Viendo el partido (frameMatch) y en cualquier interior (LocationDef.kind), la cámara puede subir por encima del mapa
    // lo que tapan el HUD y los botones: la fila de arriba de una sala (probadores, baldas del fondo) no queda debajo.
    // En un interior más pequeño que la pantalla, el margen de centrado ya cuenta: sólo se añade lo que falte, y sigue centrado.
    const above = this.matchFramed ? this.topReserve() : this.interiorMap ? Math.max(0, this.topReserve() - (boundsHeight - this.mapHeight) / 2) : 0;
    camera.setBounds(
      (this.mapWidth - boundsWidth) / 2,
      (this.mapHeight - boundsHeight) / 2 - above,
      boundsWidth,
      boundsHeight + above,
    );
    if (this.academyFramed) camera.useBounds = false;
  }

  /** Lo que tapan arriba el HUD y los botones de las esquinas (ui/HUD.topInset), en píxeles de mundo, con un margen. */
  private topReserve(): number {
    // CSS → píxeles de juego con el tamaño CSS real del lienzo: displaySize va en píxeles de dispositivo (DPR 3 en móvil).
    const rect = this.game.canvas.getBoundingClientRect();
    const ratio = this.scale.gameSize.width / Math.max(1, rect.width);
    const css = this.services.hud.topInset() - rect.top;
    return Math.max(0, css + 8) * ratio / this.cameras.main.zoom;
  }

  private bindKeys(): void {
    const keyboard = this.input.keyboard;
    if (!keyboard) throw new Error('LIFE//SIM necesita teclado.');
    this.keys = keyboard.addKeys({
      up: Phaser.Input.Keyboard.KeyCodes.W,
      down: Phaser.Input.Keyboard.KeyCodes.S,
      left: Phaser.Input.Keyboard.KeyCodes.A,
      right: Phaser.Input.Keyboard.KeyCodes.D,
      upAlt: Phaser.Input.Keyboard.KeyCodes.UP,
      downAlt: Phaser.Input.Keyboard.KeyCodes.DOWN,
      leftAlt: Phaser.Input.Keyboard.KeyCodes.LEFT,
      rightAlt: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      interact: Phaser.Input.Keyboard.KeyCodes.E,
      advance: Phaser.Input.Keyboard.KeyCodes.SPACE,
      advanceAlt: Phaser.Input.Keyboard.KeyCodes.ENTER,
      one: Phaser.Input.Keyboard.KeyCodes.ONE,
      two: Phaser.Input.Keyboard.KeyCodes.TWO,
      three: Phaser.Input.Keyboard.KeyCodes.THREE,
      four: Phaser.Input.Keyboard.KeyCodes.FOUR,
      five: Phaser.Input.Keyboard.KeyCodes.FIVE,
      six: Phaser.Input.Keyboard.KeyCodes.SIX,
      seven: Phaser.Input.Keyboard.KeyCodes.SEVEN,
      eight: Phaser.Input.Keyboard.KeyCodes.EIGHT,
      nine: Phaser.Input.Keyboard.KeyCodes.NINE,
      cancel: Phaser.Input.Keyboard.KeyCodes.ESC,
      cancelAlt: Phaser.Input.Keyboard.KeyCodes.Q,
      // Taekwondo (ui/KickDrill): patada con la pierna izquierda y con la derecha.
      guard: Phaser.Input.Keyboard.KeyCodes.L,
      kickLeft: Phaser.Input.Keyboard.KeyCodes.J,
      kickRight: Phaser.Input.Keyboard.KeyCodes.K,
      // MMA (systems/Sparring): la acción de lucha de la fase (clinch, derribo, fijación o escape).
      grab: Phaser.Input.Keyboard.KeyCodes.G,
      // FIGHT-01 (systems/StreetFight): golpear en la pelea del patio. Defender es Espacio ('advance'), retirarse Esc.
      fightHit: Phaser.Input.Keyboard.KeyCodes.F,
      bag: Phaser.Input.Keyboard.KeyCodes.I,
      map: Phaser.Input.Keyboard.KeyCodes.M,
      phone: Phaser.Input.Keyboard.KeyCodes.P,
    }) as Keys;
    // El remate del corro: la hora de la primera pulsación, no la del fotograma que la lee (systems/Rap.stepCount).
    for (const name of TAP_KEYS) this.keys[name].on('down', (key: Phaser.Input.Keyboard.Key) => this.tapCount(key.timeDown));
  }

  /** Sólo el teclado: andar con teclas (el stick entra aparte, analógico, en Player.move). */
  private keyHeld(name: string): boolean {
    return this.keys[name]?.isDown ?? false;
  }

  /** Teclado o controles táctiles (systems/PlayerInput): mismos nombres, misma acción. */
  private held(name: string): boolean {
    return this.keyHeld(name) || this.services.input.isHeld(name);
  }

  private pressedAny(names: string[]): boolean {
    return names.some((name) => {
      const key = this.keys[name];
      return (key ? this.keyPressed(name, key) : false) || this.services.input.consume(name);
    });
  }

  /** JustDown, más la pulsación entera que cayó en un parón del juego (H-013): systems/PlayerInput.freshKeyPress. */
  private keyPressed(name: string, key: Phaser.Input.Keyboard.Key): boolean {
    const fresh = PlayerInput.freshKeyPress(Phaser.Input.Keyboard.JustDown(key), key, this.prevFrameStart, this.keyRead[name] ?? 0);
    if (fresh) this.keyRead[name] = key.timeDown;
    return fresh;
  }

  /**
   * Qué hace ahora el botón táctil de acción, con lo que tiene cerca: el mismo
   * objetivo al que respondería la E. Un solo botón que cambia de nombre, no
   * uno por cada cosa.
   */
  private actionLabel(target: Interactable | null): string | null {
    if (!target) return null;
    switch (target.kind) {
      case 'npc': return this.vendorOf(target.sprite) ? 'Comprar' : 'Hablar';
      case 'portal': return target.portal.train ? 'Subir' : target.portal.id === 'transfer' ? 'Transbordar' : target.portal.label?.startsWith('Salir') ? 'Salir' : 'Entrar';
      case 'seat': return 'Sentarse';
      case 'bike': return this.services.state.ride.phase !== 'ON_FOOT' ? 'Bajar' : 'Montar';
      case 'dock': return this.dockReturns(target) ? 'Devolver bici' : `Coger bici (${euros(BIKE_SHARE_FARE)})`;
      case 'busStop': return busAtStop(target.line, target.stop, this.services.clock.minuteOfDay) !== null ? 'Subir al bus' : 'Esperar el bus';
      case 'station': return 'Entrenar';
      case 'court': return 'Tirar a canasta';
      case 'pitch': return this.leagueMatchHere() ? 'Jugar el partido de la liga' : this.pitchIsOpen(target.pitch) ? 'Chutar penaltis' : 'Mirar';
      case 'terminal': return 'Comprar';
      case 'rack': return 'Ver prenda';
      case 'spot': return target.wardrobe ? 'Cambiarse' : 'Usar';
      case 'inspect': return target.own ? 'Atender' : target.board || target.venue || target.stallDesk ? 'Consultar' : 'Mirar';
      case 'event': return 'Mirar';
      case 'emergency': return 'Mirar';
      case 'witness': return 'Intervenir';
      case 'alley': return target.action === 'offer' ? 'Hablar' : 'Entregar paquete';
    }
  }

  /**
   * Cada personaje con nombre, donde le toca a esta hora: aquí se ve; en otro
   * sitio o en casa, no. El sitio donde está parado es suyo: la gente del local
   * y de la calle no se sienta encima.
   */
  private placeCharacters(deltaMs = 0): void {
    const now = this.absMinute();
    const here = this.services.state.locationId;
    const outdoor = getLocation(here).kind === 'exterior';
    const weather = weatherAt(this.services.state.day, this.services.clock.minuteOfDay / 60);
    const claimed = new Set<string>();
    const heading = new Set<string>();
    const player = this.playerTile();
    const gone: typeof this.characters = [];
    for (const c of this.characters) {
      // Estado colgado (systems/Recovery): una charla que ya no existe o un retraso enorme donde no se le ve.
      const seenNow = c.now !== null && c.now.location === here && !c.now.inside && !offCamera(c.now, player);
      // BIO-03b · lo que cambió en un avance (casa, turno, jubilación, retiro) se aplica cuando no se le ve: sin saltos.
      if (c.life !== this.npcLife && !seenNow && this.talkSprite !== c.sprite) {
        c.life = this.npcLife;
        if (isWithdrawn(c.life, c.base.npc)) {
          gone.push(c);
          continue;
        }
        c.def = effectiveDef(c.base, c.life);
        c.lag = 0;
        c.heldAt = null;
      }
      // NPC-VITALITY-01 · LOD: lejos o en otro sitio, su paradero (función del reloj) se recalcula cada poco, no cada
      // fotograma; mientras, se queda con el último. Hablando o a la vista, siempre (LOD 0).
      const talking = this.talkSprite === c.sprite;
      const level = lodOf(c.lod, c.now, here, player, talking, c.heldAt !== null);
      const stamp = { ms: this.time.now, min: now };
      if (level !== 0 && c.now && !updateDue(level, c.lodAt, stamp)) {
        c.lod = level;
        c.skippedMs += deltaMs;
        const visibleThen = c.now.location === here && !c.now.inside;
        if (visibleThen && !c.now.moving) claimed.add(c.now.stop.point);
        if (visibleThen && seatAt(c.now.stop.point)) heading.add(c.now.stop.point);
        continue;
      }
      // Quien tiene historia empieza su día (una vez) y sigue la rutina que ese día le ha fijado.
      const pick = this.storyPicker(c.def, now, c.life);
      const fixed = settleNamed(c, now, talking, !seenNow);
      if (fixed) this.namedRecovered[fixed]++;
      if (c.heldAt === null && c.lag > 0) c.lag = catchUp(c.def, now, c.lag, (GAME_MINUTES_PER_REAL_SECOND * (deltaMs + c.skippedMs)) / 1000, here, pick);
      c.skippedMs = 0;
      const w = whereabouts(c.def, c.heldAt ?? now - c.lag, pick);
      c.now = w;
      // Recalculado en este mismo fotograma: al pasar a LOD 0 ya se coloca con lo de ahora, nunca con lo atrasado.
      c.lod = lodOf(level, w, here, player, talking, c.heldAt !== null);
      c.lodAt = stamp;
      this.namedRecomputes.n++;
      this.watchStoryPlan(c, w, player);
      const visible = w.location === here && !w.inside;
      const seed = hashSeed('weather', c.def.npc);
      // Con el vientre de su fase de hoy (systems/Pregnancy): sale de lo guardado, nunca de una tirada al entrar.
      const body = pregnantLook(c.sprite.def, bumpOf(phaseOn(c.def.npc, characterDay(now))));
      const look = outdoor ? characterLook(body, seed, weather) : body;
      c.sprite.setLook(look.id);
      c.sprite.umbrella = outdoor ? umbrellaFor(seed, weather, !!look.hood) : null;
      if (visible && !w.moving) claimed.add(w.stop.point);
      if (visible && seatAt(w.stop.point)) heading.add(w.stop.point);
      // Parado en un semáforo: de pie, sin la actividad del sitio al que va. Cada uno, su semilla y la altura de su asiento.
      const activity = w.waiting ? 'idle' : activityAt(w.stop.point, undefined, this.characters.indexOf(c));
      const where: Placement | null = visible ? { ...w, moving: w.moving && !w.waiting, activity, lift: w.moving ? 0 : seatAt(w.stop.point)?.lift } : null;
      if (where) where.ambient = this.characterAmbientOf(c.def.npc, where, w.stop.point, outdoor);
      else this.characterAmbient?.forget(c.def.npc);
      c.sprite.place(where, this.time.now);
    }
    for (const g of gone) {
      g.sprite.place(null, this.time.now);
      this.characterAmbient?.forget(g.base.npc);
    }
    if (gone.length) {
      this.characters = this.characters.filter((c) => !gone.includes(c));
      this.interactables = this.interactables.filter((t) => !(t.kind === 'npc' && gone.some((g) => g.sprite === t.sprite)));
    }
    this.charactersOn = heading;
    // Un personaje con nombre viene a su sitio de siempre y el jugador está sentado ahí: se levanta.
    if (this.seatedOn && this.player.isSeated && heading.has(this.seatedOn.seat.id)) this.standUp();
    // El asiento del jugador es suyo mientras esté sentado: la gente del local y de la calle no lo coge.
    if (this.seatedOn && !this.seatedOn.seat.id.startsWith('metro:')) claimed.add(this.seatedOn.seat.id);
    // El puesto de quien entrena es suyo: la gente del gimnasio no lo coge (y quien estuviera, ya se ha ido).
    if (this.workout) claimed.add(this.workout.point);
    // DEC-06 · la cabina del jugador mientras está en el probador.
    if (this.fittingRoom) claimed.add(this.fittingRoom);
    if (this.court) claimed.add(this.court.point);
    if (this.pitch) claimed.add(this.pitch.point);
    // El ring reservado para un combate (startSpar): ningún alumno coge sus puestos.
    if (this.ringHold && this.ringHold.location === this.services.state.locationId && (this.spar || this.ringHold.until >= this.absMinute())) for (const p of this.ringHold.points) claimed.add(p);
    // En un recinto con entrada, el asiento de la entrada del jugador (systems/Tickets): nadie de la grada lo coge.
    const ticketSeat = this.ticketSeat();
    if (ticketSeat) claimed.add(ticketSeat);
    this.crowd?.claim(claimed);
    this.street?.claim(claimed);
  }

  // ================================================================
  // HISTORIAS (systems/Story, data/saraStory.ts)
  // ================================================================

  /** Su historia (de la caché o de GameState). */
  // ================================================================
  // MÓVIL (systems/Phone, ui/Phone)
  // ================================================================

  /** Lo que el móvil necesita del mundo: qué hace cada uno (con la rutina que le fije su historia) y su ánimo. */
  private phoneEnv(): PhoneEnv {
    return {
      status: (npc, at): NpcStatus => {
        const life = this.npcLife;
        const base = isWithdrawn(life, npc) ? undefined : CHARACTERS.find((c) => c.npc === npc);
        return statusOf(npc, at, base ? this.storyPicker(effectiveDef(base, life), at, life) : undefined, life);
      },
      mood: (npc) => {
        const story = this.storyOf(npc);
        return story ? chatMood(story) : undefined;
      },
    };
  }

  /** Cada minuto de juego: contesta quien toque, se cierran los planes pasados y quizá alguien escribe primero. */
  private phoneTick(): void {
    const now = Math.floor(this.absMinute());
    if (now === this.phoneMinute) return;
    this.phoneMinute = now;
    this.gatheringTick(now);
    this.circleTick(now);
    const slot = Math.floor(now / INIT_SLOT);
    // Al llegar a la escena no se recuperan las franjas de antes: nadie escribe de golpe al cargar.
    if (this.phoneSlot < 0) this.phoneSlot = slot;
    const { state } = this.services;
    const phone = state.phone;
    const fresh = slot > this.phoneSlot;
    const result = phoneTick(phone, state.social, now, this.phoneSlot, this.phoneEnv());
    this.phoneSlot = slot;
    if (result.phone !== phone) this.applyPhone(result);
    if (fresh) this.storyPhone(now);
  }

  /** A quién conoces · una vez por minuto de juego (systems/Circles): el turno que guarda Vela y las noches ya pasadas de otros. */
  private circleTick(now: number): void {
    // Con tu turno del corro en marcha, al acabar.
    if (this.rap) return;
    const { state } = this.services;
    const before = state.circles;
    const { job, study } = state;
    const vela = state.socialOf(HOST_NPC);
    const out = settleReserve(before, now, {
      rap: state.rap, contact: vela.contactExchanged, trust: vela.trust,
      free: (day, from, until) => freeBetween(job, study, day, from, until) && !this.storyBooked(HOST_NPC, day, from, until),
      rain: (day, hour) => weatherAt(day, hour).rain,
    });
    const next = settleNights(out.state, characterDay(now), state.npcLife);
    if (next === before) return;
    state.circles = next;
    if (out.delta) this.velaNote(out.delta);
    for (const text of out.mail) state.setPhone(postMessage(state.phone, HOST_NPC, 'them', text, now), [{ npc: HOST_NPC, text, plan: true }]);
    this.persistSoon();
  }

  /** Lo que mueve tu relación con Vela, con su recuerdo. La primera vez que haces algo en el corro te da su número. */
  private velaNote(what: VelaDelta): void {
    const { state } = this.services;
    const moment = { day: state.day, hour: state.hour, minute: state.minute };
    const before = state.socialOf(HOST_NPC);
    const delta = VELA_DELTA[what];
    let after = applyDelta(before, { friendship: delta.friendship, attraction: 0, trust: delta.trust, romance: 0, mood: 0 });
    const note = VELA_NOTES[what];
    if (note) after = noteSocialMemory(after, { kind: 'SHARED_EVENT', outcome: what === 'missed' ? 'negative' : 'positive', ...moment, note });
    if (what === 'turno' || what === 'animo') after = grantContact({ ...after, encounters: after.encounters + 1 }, moment, 'te dio su número en el corro');
    state.setSocialProfile(HOST_NPC, after);
    if (!before.contactExchanged && after.contactExchanged) this.services.phone.notify(HOST_NPC, 'Vela te ha dado su número, para avisarte de otras ediciones.');
  }

  /** Contestar o anular el turno guardado desde el hilo de Vela. Devuelve si era eso. */
  private phoneReserve(action: PhoneActionId, now: number): boolean {
    const { state } = this.services;
    const reserve = state.circles.reserve;
    const cancel = action === 'cancel-plan' && reserve?.status === 'accepted';
    if (!cancel && !((action === 'accept-invite' || action === 'decline-invite') && reserve?.status === 'offered')) return false;
    const yes = action === 'accept-invite';
    const out = cancel ? cancelReserve(state.circles, state.day) : answerReserve(state.circles, yes, state.day);
    state.circles = out.state;
    if (out.delta) this.velaNote(out.delta);
    const mine = cancel ? RESERVE_LINES.cancel : yes ? RESERVE_LINES.accept : RESERVE_LINES.decline;
    state.setPhone(postMessage(postMessage(state.phone, HOST_NPC, 'me', mine, now), HOST_NPC, 'them', out.reply, now + 1), [{ npc: HOST_NPC, text: out.reply, plan: true }]);
    this.persistSoon();
    return true;
  }

  /** Quien te presentan en una quedada (data/circles.ts INTRO): su número y su recuerdo, una vez. Lo que dice, o null si no toca. */
  private introduce(by: string, plan: string): string | null {
    if (by !== INTRO.by || plan !== INTRO.plan) return null;
    const { state } = this.services;
    const w = this.characters.find((c) => c.def.npc === INTRO.npc)?.now;
    if (!w || w.inside || w.location !== state.locationId) return INTRO.absent;
    const moment = { day: state.day, hour: state.hour, minute: state.minute };
    const before = state.socialOf(INTRO.npc);
    const closer = noteSocialMemory(applyDelta({ ...before, encounters: before.encounters + 1 }, { ...INTRO.social, attraction: 0, romance: 0, mood: 0 }), { kind: 'SHARED_EVENT', outcome: 'positive', ...moment, note: INTRO.note });
    state.setSocialProfile(INTRO.npc, grantContact(closer, moment, INTRO.note));
    if (!before.contactExchanged) this.services.phone.notify(INTRO.npc, 'Te ha dado su número. Ya podéis escribiros.');
    return INTRO.hello;
  }

  /** VID-05 · Una vez por minuto de juego, sólo si hay quedadas abiertas o en marcha (systems/HomeGathering.tickGatherings). */
  private gatheringTick(now: number): void {
    const { state } = this.services;
    const events = state.socialEvents;
    if (!events?.events.some((e) => e.status === 'open' || e.status === 'running')) return;
    const stories: Record<string, NamedStory> = {};
    for (const ev of events.events) for (const inv of ev.invited) {
      const s = this.storyOf(inv.npc);
      if (s) stories[inv.npc] = s;
    }
    const out = tickGatherings(events, stories, state.social, state.locationId, now, this.storyNow());
    if (!out) return;
    for (const [npc, story] of Object.entries(out.stories)) this.saveStory(npc, story);
    for (const [npc, profile] of Object.entries(out.profiles)) state.setSocialProfile(npc, profile);
    // LIFE-02: una quedada que acaba de cerrarse con el jugador y al menos una invitada presentes: +8 ánimo, una vez.
    for (const ev of out.socialEvents.events) {
      const was = events.events.find((e) => e.id === ev.id)?.status;
      if (ev.status === 'closed' && (was === 'open' || was === 'running') && ev.playerPresence !== 'absent'
        && ev.invited.some((i) => i.status === 'accepted' && i.attendance !== 'absent')) state.addMood(8, `social:${ev.id}`);
    }
    if (out.socialEvents !== events) state.setSocialEvents(out.socialEvents);
    this.persistSoon();
  }

  /**
   * Lo que escribe por su historia (systems/Story.phoneStory): una propuesta, un hito o el seguimiento de lo vivido.
   * Con vuestros números, despierta y libre, sin mensajes suyos por leer: lo que se lea luego no se amontona.
   */
  private storyPhone(now: number): void {
    const { state } = this.services;
    const { minute } = clockOf(now);
    if (minute < 9 * 60 || minute >= 23 * 60) return;
    for (const npc of Object.keys(STORIES)) {
      const profile = state.social[npc];
      const thread = state.phone.threads[npc];
      if (!profile?.contactExchanged || thread?.pending || (thread?.unread ?? 0) > 0) continue;
      const status = this.phoneEnv().status(npc, now);
      if (status.state !== 'free' && status.state !== 'home') continue;
      const story = this.storyOf(npc);
      if (!story) continue;
      const out = phoneStory(story, STORIES[npc], profile, this.storyNow(), state.day);
      if (!out) continue;
      this.saveStory(npc, out.story, out.profile !== profile ? out.profile : undefined);
      state.setPhone(postMessage(state.phone, npc, 'them', out.text, now), [{ npc, text: out.text, plan: !!out.story.offer }]);
      this.persistSoon();
    }
  }

  /** Su propuesta pendiente, si ya la mandó por el móvil: el móvil la enseña con sus opciones. */
  private storyOfferFor(npc: string): ReadyBeat | null {
    const story = this.storyOf(npc);
    const def = STORIES[npc];
    if (!story?.offer?.sent || !def) return null;
    return offerBeat(story, def, this.storyNow(), this.services.state.day);
  }

  /** Lo que cambia el móvil va a la misma relación de siempre (GameState.setSocialProfile) y se guarda. */
  private applyPhone(result: PhoneResult): void {
    const { state } = this.services;
    for (const [npc, profile] of Object.entries(result.profiles)) state.setSocialProfile(npc, profile);
    state.setPhone(result.phone, result.news);
    this.bridgePlans();
    this.persistSoon();
  }

  /**
   * Un plan aceptado (por el móvil o en persona) con quien tiene historia pasa a ser uno de sus planes de siempre
   * (systems/Story.planForInvite): su rutina de ese día la lleva al sitio, y ir o faltar lo resuelve su historia (el
   * recuerdo, el ánimo y lo que escribe después). Ella lo dice por el móvil: dónde y cuándo. Si ya teníais otro plan
   * quedado, se queda ése. El plan del móvil se cierra: la agenda y Hoy enseñan el de su historia.
   */
  private bridgePlans(): void {
    const { state } = this.services;
    const now = Math.floor(this.absMinute());
    const today = this.storyNow().day;
    let phone = state.phone;
    const news: PhoneNews[] = [];
    for (const plan of state.phone.plans) {
      const def = STORIES[plan.npc];
      const story = plan.status === 'accepted' && def ? this.storyOf(plan.npc) : undefined;
      if (!story || !def) continue;
      const out = planForInvite(story, def, Math.max(plan.day, today + 1), this.storyNow().free);
      phone = structuredClone(phone);
      phone.plans.find((p) => p.id === plan.id)!.status = 'cancelled';
      let text: string;
      if (out) {
        this.saveStory(plan.npc, out.story);
        const p = def.plans[out.id];
        // Sitio no comparable: plan.place es un id de sitio y p.place, prosa de su historia; se comparan día y hora.
        text = out.day === plan.day && p.from === plan.at
          ? `Hecho. Te espero ${whenLabel(out.day, today)} en ${p.place} a las ${p.from}: allí suelo estar.`
          : `Cambio de planes: mejor ${whenLabel(out.day, today)} en ${p.place}, a las ${p.from}; allí suelo estar.`;
      } else if (story.plan?.status === 'pending') text = `Ya tenemos algo quedado: ${planSummary(story, def, today)}. Lo dejamos para entonces, ¿vale?`;
      else text = 'Esta semana no encuentro un hueco que nos cuadre a los dos. Propónmelo más adelante, ¿vale?';
      phone = postMessage(phone, plan.npc, 'them', text, now);
      news.push({ npc: plan.npc, text, plan: true });
    }
    if (news.length) {
      state.setPhone(phone, news);
      this.persistSoon();
    }
  }

  private sendPhone(npc: string, action: PhoneActionId): void {
    const { state } = this.services;
    const now = Math.floor(this.absMinute());
    if (action === 'invite-home' || action === 'cancel-gathering') return this.phoneGathering(npc, action, now);
    if (npc === HOST_NPC && this.phoneReserve(action, now)) return;
    // Cancelar por el móvil el plan quedado con su historia (una visita a casa): las mismas reglas que cancelar uno del móvil.
    if (action === 'cancel-plan' && !activePlan(state.phone, npc, now) && this.storyOf(npc)?.plan?.status === 'pending') {
      const profile = state.socialOf(npc);
      const late = this.storyOf(npc)?.plan?.day === this.storyNow().day;
      const out = cancelStoryPlan(this.storyOf(npc)!, profile, STORIES[npc], this.storyNow());
      if (out) {
        this.saveStory(npc, out.story, out.profile);
        const line = lineFor(late ? 'cancel:late' : 'cancel', npc, tierOf(relationshipState(profile)), seededRng(hashSeed('story-cancel', npc, now)));
        state.setPhone(postMessage(postMessage(state.phone, npc, 'me', 'Tengo que cancelar lo que teníamos quedado. Lo siento.', now), npc, 'them', line, now + 1), [{ npc, text: line, plan: true }]);
        this.persistSoon();
        return;
      }
    }
    // Contestar por el móvil a una propuesta de su historia es lo mismo que contestarla en persona (answerStory).
    const beat = action === 'accept-invite' || action === 'decline-invite' || action === 'later-invite' || action === 'alt-invite' ? this.storyOfferFor(npc) : null;
    if (beat?.choices) {
      // SOCIAL-02 · El aviso de turno pendiente: «Confirmar igualmente» sigue con lo elegido; «Volver atrás», a las opciones.
      const confirm = this.storyConfirm?.npc === npc ? this.storyConfirm : null;
      this.storyConfirm = null;
      // El hilo se vuelve a pintar con sus opciones (setPhone sin novedades no cambia nada más).
      if (confirm && action !== 'accept-invite') {
        state.setPhone(state.phone, []);
        return;
      }
      const i = confirm ? confirm.index : action === 'accept-invite' ? 0 : action === 'later-invite' ? 1 : action === 'alt-invite' ? 2 : beat.choices.length - 1;
      const clash = confirm ? null : this.storyClash(npc, beat, i);
      if (clash) {
        this.storyConfirm = { npc, index: i };
        this.services.phone.notify(npc, `${clash} ¿Confirmar igualmente?`);
        state.setPhone(state.phone, []);
        return;
      }
      const reply = this.answerStory(npc, beat, i).join(' ');
      const phone = postMessage(postMessage(state.phone, npc, 'me', beat.choices[i].label, now), npc, 'them', reply, now + 1);
      state.setPhone(phone, [{ npc, text: reply, plan: true }]);
      this.persistSoon();
      return;
    }
    this.applyPhone(sendMessage(state.phone, state.socialOf(npc), npc, action, now, this.phoneEnv().status(npc, now)));
  }

  /** VID-05 · Invitar a casa o anular la quedada desde su hilo (systems/HomeGathering): contesta al momento, con hora. */
  private phoneGathering(npc: string, action: 'invite-home' | 'cancel-gathering', now: number): void {
    const { state } = this.services;
    const events = state.socialEvents ?? emptySocialEvents();
    const stories: Record<string, NamedStory> = {};
    for (const ev of events.events) for (const inv of ev.invited) {
      const s = this.storyOf(inv.npc);
      if (s) stories[inv.npc] = s;
    }
    const own = this.storyOf(npc);
    if (own) stories[npc] = own;
    if (action === 'cancel-gathering') {
      const ev = openGatheringOf(events, npc);
      const out = ev ? cancelGathering(events, ev.id, stories, state.social, state.phone, this.storyNow(), now) : null;
      if (!out) return;
      for (const [who, story] of Object.entries(out.stories)) this.saveStory(who, story, out.profiles[who]);
      state.setSocialEvents(out.socialEvents);
      state.setPhone(out.phone);
      this.services.phone.notify(npc, 'Quedada en casa anulada. Ya se lo has dicho.');
      this.persistSoon();
      return;
    }
    const home = HOMES.find((h) => h.id === state.housing.home);
    if (!home) return;
    const storyNow = this.storyNow();
    const out = inviteHome({
      npc, home, events, stories, profile: state.socialOf(npc), phone: state.phone, now: storyNow, at: now,
      status: (abs) => this.phoneEnv().status(npc, abs).state,
    });
    const ask = `¿Te vienes a casa ${out.day ? whenLabel(out.day, storyNow.day) : 'un día de estos'}?${out.from ? ` A las ${out.from}.` : ''}`;
    for (const [who, story] of Object.entries(out.stories)) this.saveStory(who, story);
    if (out.socialEvents !== events) state.setSocialEvents(out.socialEvents);
    state.setPhone(postMessage(postMessage(state.phone, npc, 'me', ask, now), npc, 'them', out.reply, now + 1), [{ npc, text: out.reply, plan: out.accept }]);
    this.services.phone.notify(npc, out.reply);
    this.persistSoon();
  }

  /** Lo que pasa en persona llega al móvil: lo aceptado (un café, una cita) es un plan, y un número dado se avisa. */
  private phoneFromTalk(npc: string, before: SocialProfile, after: SocialProfile): void {
    const { state } = this.services;
    const known = new Set(before.memories.map((m) => m.id));
    const now = Math.floor(this.absMinute());
    const start = state.phone;
    let phone = start;
    for (const memory of after.memories) if (!known.has(memory.id)) phone = planFromTalk(phone, npc, memory, now);
    if (phone !== start) {
      state.setPhone(phone);
      this.bridgePlans();
    }
    if (!before.contactExchanged && after.contactExchanged) this.services.phone.notify(npc, 'Te ha dado su número. Ya podéis escribiros.');
  }

  private storyOf(npc: string): NamedStory | undefined {
    const def = STORIES[npc];
    if (!def) return undefined;
    let story = this.stories.get(npc);
    if (!story) {
      story = this.services.state.storyOf(npc, def.baseMood);
      // Una partida de antes de las historias en la que ya se conocían: no se vuelve a presentar.
      const met = this.services.state.events.importantNPCsMet[npc];
      if (met && def.metFlag && !(def.metFlag in story.flags)) story.flags[def.metFlag] = met.firstDay;
      // Una relación que ya existía no repite su presentación ni su «ya eres de mi gente».
      story = migrateStory(story, def, this.services.state.socialOf(npc), this.storyNow().day);
      this.stories.set(npc, story);
    }
    return story;
  }

  /** Guarda su historia (y su relación, si ha cambiado) en GameState. */
  private saveStory(npc: string, story: NamedStory, profile?: SocialProfile): void {
    const { state } = this.services;
    state.setStory(npc, story);
    this.stories.set(npc, story);
    if (profile) state.setSocialProfile(npc, profile);
  }

  /** Su día (empieza a las 06:00) y el minuto del reloj. */
  private storyNow(): StoryNow {
    const { housing, job, study } = this.services.state;
    return {
      day: characterDay(this.absMinute()), minute: Math.floor(this.services.clock.minuteOfDay), home: housing.home, owned: installedIn(housing),
      // Lo que proponga no cae encima de un turno ni de una clase (systems/Agenda.freeBetween), ni de otro plan quedado.
      free: (day, from, until) => freeBetween(job, study, day, from, until) && !this.storyBooked('', day, from, until),
      booked: (npc, day, from, until) => this.storyBooked(npc, day, from, until),
      // SOCIAL-02 · Su rutina de ese día (la del calendario) y sus compromisos: si a esa hora ya está con otros o fuera.
      sheFree: (npc, day, minute) => {
        const def = CHARACTERS.find((c) => c.npc === npc);
        return !def || !committedAt(def, day, minute, this.rainyDay(day));
      },
      comes: (npc, day) => {
        const { npcLife } = this.services.state;
        const outing = CHARACTERS.find((c) => c.npc === npc)?.routines.find((r) => r.outing && r.days.includes(weekIndex(day)))?.outing;
        return !!outing && outingStatus(outing, day, npcLife) === 'kept';
      },
    };
  }

  /**
   * FUN-08 · Si el jugador ya ha quedado ese día, entre `from` y `until`, con alguien que no es `npc` (sus planes de
   * historia pendientes, contando lo que dura la charla): dos planes no se pisan.
   */
  private storyBooked(npc: string, day: number, from: number, until: number): boolean {
    for (const [other, def] of Object.entries(STORIES)) {
      if (other === npc) continue;
      const plan = this.storyOf(other)?.plan;
      const p = plan?.status === 'pending' && plan.day === day ? def.plans[plan.id] : undefined;
      if (p && minuteOf(p.from) < until && from < minuteOf(p.until) + (p.talk?.minutes ?? 0)) return true;
    }
    // Ni encima del turno que te guarda Vela (systems/Circles).
    const reserve = npc === HOST_NPC ? null : reserveDate(this.services.state.circles);
    return !!reserve && reserve.day === day && reserve.from < until && from < reserve.until;
  }

  /** Si ese día llueve por la mañana: lo que decide una rutina de lluvia o cancelar un plan de fuera. */
  private rainyDay(day: number): boolean {
    return isRainy(weatherAt(day, 10).sky);
  }

  /**
   * La rutina de cada día para quien tiene historia: la que su historia fijó ese día; sin fijar (un día de antes
   * de la partida), la del calendario. Empieza su día si aún no ha empezado: una vez, al principio, para no
   * cambiarla nunca a medias.
   */
  private storyPicker(def: CharacterDef, now: number, npcLife: NpcLifeState | undefined = this.npcLife): RoutinePicker | undefined {
    const storyDef = STORIES[def.npc];
    let story = this.storyOf(def.npc);
    if (!storyDef || !story) {
      // SIM-05 · el compañero de piso: su rutina de convivencia, fijada por día (systems/Roommate.routineId).
      // BIO-03b · y, sin él, la de su edad (NpcAging.forcedFor); sin ninguno de los dos, la del calendario.
      const roommate = this.services.state.roommate;
      if (!roommate && !npcLife) return undefined;
      return (day) => routineFor(def, day, { rainy: this.rainyDay(day), forced: forcedFor(def.npc, day, { roommate, npcLife }) });
    }
    const today = characterDay(now);
    if (story.dayDone < today) {
      const rainy = this.rainyDay(today);
      const profile = this.services.state.socialOf(def.npc);
      const started = dayStart(story, profile, storyDef, { day: today, rainy, pick: (forced) => routineFor(def, today, { rainy, forced: forced ?? forcedFor(def.npc, today, { npcLife }) }).id });
      this.saveStory(def.npc, started.story, started.profile !== profile ? started.profile : undefined);
      story = started.story;
      this.persistSoon();
    }
    const fixed = story;
    return (day) => routineFor(def, day, { rainy: this.rainyDay(day), forced: forcedFor(def.npc, day, { story: fixed, npcLife }) });
  }

  /** Si hoy han quedado: el jugador a su lado en la hora del plan es que ha venido; pasada la hora, que no. */
  private watchStoryPlan(c: (typeof this.characters)[number], w: Whereabouts, player: TilePoint): void {
    const def = STORIES[c.def.npc];
    const story = this.storyOf(c.def.npc);
    if (!def || story?.plan?.status !== 'pending') return;
    // SOCIAL-02 · Con la charla de la quedada abierta, empezó a tiempo: la hora no corre en su contra hasta contestar.
    if (this.dateTalk === c.def.npc) return;
    const { locationId } = this.services.state;
    const near = Math.hypot(w.tx - player.tx, w.ty - player.ty) <= 3;
    // VID-05 · En una quedada basta con estar en casa en la franja (la misma regla que HomeGathering.gatheringFacts).
    const together = w.location === locationId && !w.inside
      && (near || playerInGathering(this.services.state.socialEvents, c.def.npc, locationId, Math.floor(this.absMinute())));
    const profile = this.services.state.socialOf(c.def.npc);
    const result = watchPlan(story, profile, def, this.storyNow(), together);
    if (!result) return;
    this.saveStory(c.def.npc, result.story, result.profile);
    this.persistSoon();
    const until = def.plans[story.plan.id]?.until;
    if (!result.kept || !until) return;
    const queued = { day: story.plan.day, until };
    this.storyQueue.push(() => {
      // Si la cola se vacía tarde (ya cerrada la quedada, otro día o ella en otro sitio), la frase se descarta.
      if (planLineFresh(queued, this.storyNow(), c.now?.location === this.services.state.locationId)) this.storyLines(c.sprite, result.say);
    });
  }

  /** Al cruzarse: si hoy le toca saludar primero, para al jugador ella. */
  private storyHello(): void {
    const here = this.services.state.locationId;
    const player = this.playerTile();
    for (const c of this.characters) {
      const def = STORIES[c.def.npc];
      const w = c.now;
      if (!def || !w || w.location !== here || w.inside || !c.sprite.visible) continue;
      if (Math.hypot(w.tx - player.tx, w.ty - player.ty) > def.hello.distance) continue;
      const story = this.storyOf(c.def.npc)!;
      const now = this.storyNow();
      const line = helloFor(story, def, this.services.state.socialOf(c.def.npc), now);
      if (!line) continue;
      this.saveStory(c.def.npc, { ...story, greetedDay: now.day });
      const name = c.sprite.def.name;
      this.player.halt();
      this.startTalk(c.sprite);
      this.services.dialogue.ask(name, [line], ['Pararse a hablar', 'Ahora no'], (i) => {
        if (i === 0) {
          // FUN-08 · Si hoy, aquí y ahora toca la charla de vuestra quedada (PlanDef.talk), es ésa: la de siempre la dejaría pasar.
          if (this.startDateTalk(c.def.npc, c.sprite)) return;
          this.startTalk(c.sprite);
          const talk = this.conversationWith(c.sprite);
          if (talk) this.say(name, c.sprite, talk, talk.open(), c.def.npc);
          return;
        }
        // No para: lo recuerda, sin más.
        const s = structuredClone(this.storyOf(c.def.npc)!);
        noteEvent(s, 'saludo-sin-parar', now, getLocation(here).name);
        this.saveStory(c.def.npc, s);
      });
      return;
    }
  }

  /** Dice algo de su historia, parándose a decirlo. */
  private storyLines(sprite: Character, lines: readonly string[]): void {
    this.player.halt();
    this.startTalk(sprite);
    this.services.dialogue.start(sprite.def.name, lines);
  }

  /** Aplica un efecto de su historia (flags, ánimo, lo vivido, decisión y relación) y lo guarda. */
  private applyStory(npc: string, effect: Effect, note?: string): void {
    const story = this.storyOf(npc);
    const def = STORIES[npc];
    if (!story || !def) return;
    const before = this.services.state.socialOf(npc);
    const { story: next, profile } = applyEffect(story, before, effect, this.storyNow(), note);
    this.saveStory(npc, next, profile);
    // Su historia también puede daros los números (Effect.contact): el móvil lo avisa.
    if (!before.contactExchanged && profile.contactExchanged) this.services.phone.notify(npc, 'Te ha dado su número. Ya podéis escribiros.');
  }

  /**
   * Al acabar una charla, quizá te ofrece su número sin pedírselo (systems/Social.contactOfferChance). Va a la
   * cola de su historia, de uno en uno y con el jugador libre; al llegar su turno se mira otra vez, por si su
   * historia ya os los dio. Decir que no es un «ahora no»: no rompe nada, y lo puedes pedir tú más adelante.
   */
  private contactOffer(npc: string, sprite: Character): void {
    const { state } = this.services;
    const profile = state.socialOf(npc);
    const chance = contactOfferChance(profile, NAMED_PEOPLE[npc]?.temperament ?? 'tranquilo', state.day);
    if (!chance || seededRng(hashSeed('contact-offer', npc, state.day, profile.encounters))() >= chance) return;
    this.storyQueue.push(() => {
      const current = state.socialOf(npc);
      if (current.contactExchanged || !sprite.visible) return;
      const rng = seededRng(hashSeed('contact-offer-line', npc, state.day, current.encounters));
      const line = (key: string): string => lineFor(key, npc, tierOf(relationshipState(current)), rng);
      const name = sprite.def.name;
      this.player.halt();
      this.startTalk(sprite);
      this.services.dialogue.ask(name, [line('offer')], ['Sí, pásamelo', 'Ahora no'], (i) => {
        const moment = { day: state.day, hour: state.hour, minute: state.minute };
        const before = state.socialOf(npc);
        const after =
          i === 0
            ? grantContact(before, moment, `${CONTACT_OFFER_NOTE} tras una charla`)
            : noteSocialMemory(applyDelta(before, { friendship: 0, attraction: 0, trust: 0, romance: 0, mood: -2 }), { kind: 'CONTACT_REQUEST', outcome: 'neutral', ...moment, note: `${CONTACT_OFFER_NOTE} y le dijiste que ahora no` });
        state.setSocialProfile(npc, after);
        if (i === 0) this.services.phone.notify(npc, 'Te ha dado su número. Ya podéis escribiros.');
        this.persist();
        this.startTalk(sprite);
        this.services.dialogue.start(name, [line(i === 0 ? 'offer-yes' : 'offer-no')]);
      });
    });
  }

  /** Un microevento al acabar una charla: lo dice y, si hay que elegir, aplica lo elegido. */
  private showStoryBeat(npc: string, sprite: Character, beat: ReadyBeat): void {
    const { dialogue } = this.services;
    const name = sprite.def.name;
    const note = getLocation(this.services.state.locationId).name;
    // Dicho: cuenta para `once` y, si propone un plan, queda como propuesta (la misma que el móvil) hasta contestar.
    this.saveStory(npc, presentBeat(this.storyOf(npc)!, beat, this.storyNow()));
    this.persist();
    this.player.halt();
    this.startTalk(sprite);
    if (!beat.choices?.length) {
      if (beat.then) this.applyStory(npc, beat.then, note);
      dialogue.start(name, beat.say);
      this.persist();
      return;
    }
    const choices = beat.choices;
    const answer = (i: number): void => {
      const reply = this.answerStory(npc, beat, i, note);
      this.startTalk(sprite);
      dialogue.start(name, reply);
    };
    dialogue.ask(name, [beat.say.join(' ')], choices.map((c) => c.label), (i) => {
      // SOCIAL-02 · Si pisa tu turno, se avisa antes de confirmar: confirmar sigue; volver atrás, a la misma pregunta.
      const clash = this.storyClash(npc, beat, i);
      if (!clash) return answer(i);
      this.startTalk(sprite);
      dialogue.ask('Agenda', [`${clash} La quedada es a la misma hora. El turno no se toca.`], ['Confirmar igualmente', 'Volver atrás'], (k) => {
        if (k === 0) return answer(i);
        this.showStoryBeat(npc, sprite, beat);
      }, 1);
    });
  }

  /**
   * SOCIAL-02 · Si la quedada que deja esa respuesta (con charla, PlanDef.talk) pisa el turno del jugador: el aviso. Si ella
   * no puede ese día, no hay aviso (lo dirá ella). Sólo avisa: el trabajo no se cancela ni se cambia.
   */
  private storyClash(npc: string, beat: ReadyBeat, index: number): string | null {
    const choice = beat.choices?.[index];
    const plan = choice?.plan && STORIES[npc]?.plans[choice.plan.id];
    if (!choice?.plan || !plan?.talk) return null;
    const from = minuteOf(plan.from);
    if (choice.busy && !(this.storyNow().sheFree?.(npc, choice.plan.day, from) ?? true)) return null;
    return shiftClash(this.services.state.job, choice.plan.day, from, from + plan.talk.minutes);
  }

  /**
   * SOCIAL-02 · La charla de la quedada (PlanDef.talk), al hablarle en su sitio y a su hora: E o el botón, nunca desde
   * el móvil ni desde otro sitio (hace falta tenerla delante). Sólo al contestar cuenta: el plan queda cumplido una vez
   * (systems/Story.keepTalk), se paga la consumición si llega el dinero, el bienestar va por LIFE-02 con su clave y pasa
   * el tiempo que dura. Devuelve si la ha abierto.
   */
  private startDateTalk(npc: string, sprite: Character): boolean {
    const def = STORIES[npc];
    const story = this.storyOf(npc);
    const at = this.storyNow();
    const talk = def && story ? talkNow(story, def, at) : null;
    if (!def || !talk || this.services.dialogue.isOpen) return false;
    const { dialogue, state } = this.services;
    const name = sprite.def.name;
    this.player.halt();
    this.startTalk(sprite);
    this.dateTalk = npc;
    dialogue.ask(name, [talk.ask], talk.choices.map((c) => c.label), (i) => {
      this.dateTalk = null;
      const before = state.socialOf(npc);
      const out = keepTalk(this.storyOf(npc)!, before, def, at, i);
      if (!out) return;
      this.saveStory(npc, out.story, out.profile);
      const met = this.introduce(npc, out.story.plan!.id);
      // Una clave por quedada: el bienestar no se suma dos veces (LIFE-02, GameState.addMood).
      if (out.wellbeing) state.addMood(out.wellbeing, `social:story:${npc}:${at.day}`);
      const paid = state.money >= talk.cost;
      // FUN-08 · Una salida sin consumición (entrenar, ir de tiendas) no cobra ni lo dice.
      if (paid && talk.cost > 0) state.as(`Consumición con ${name}`, () => { state.money = Math.round((state.money - talk.cost) * 100) / 100; });
      this.services.clock.advanceMinutes(talk.minutes);
      this.persist();
      this.startTalk(sprite);
      dialogue.start(name, [
        ...(met ? [met] : []),
        ...out.reply,
        talk.cost === 0 ? 'Se os pasa la hora sin daros cuenta.'
          : paid ? `Pagas la consumición: ${talk.cost} €. Se os pasa la hora sin daros cuenta.` : 'No te llega para tomar nada. No pasa nada: habláis igual y se os pasa la hora sin daros cuenta.',
      ]);
    });
    return true;
  }

  /**
   * Contestar a algo de su historia, en persona o por el móvil: el mismo cambio (systems/Story.chooseBeat), una
   * vez. Devuelve lo que contesta ella.
   */
  private answerStory(npc: string, beat: ReadyBeat, index: number, note?: string): string[] {
    const before = this.services.state.socialOf(npc);
    const result = chooseBeat(this.storyOf(npc)!, before, STORIES[npc], beat, index, this.storyNow(), note);
    this.saveStory(npc, result.story, result.profile);
    if (!before.contactExchanged && result.profile.contactExchanged) this.services.phone.notify(npc, 'Te ha dado su número. Ya podéis escribiros.');
    this.persist();
    return result.reply;
  }

  /** Guarda en cuanto acabe este fotograma: placeCharacters también corre mientras se monta la escena. */
  private persistSoon(): void {
    this.time.delayedCall(0, () => this.persist());
  }

  /** Para la consola de desarrollo (main.ts, lifesim.story): su historia, dónde está y qué rutina hace hoy. */
  debugStory(npc = 'sara'): { story: NamedStory | undefined; where: Whereabouts | null } {
    return { story: this.storyOf(npc), where: this.characters.find((c) => c.def.npc === npc)?.now ?? null };
  }

  /**
   * El gesto de ambiente de un personaje con nombre: el mismo sistema que la
   * gente de la calle, con su rasgo fijo (sale de su id) y su compañía (otro
   * personaje parado a su lado, p. ej. en la cena del viernes).
   */
  private characterAmbientOf(npc: string, where: Placement, point: string, outdoor: boolean): AmbientPlacement | undefined {
    const situation = this.characterAmbient && ambientSituation(where.activity ?? 'idle', undefined, where.moving);
    if (!situation || !this.characterAmbient) return undefined;
    const context = `${situation.posture}|${situation.context}|${where.moving ? '' : point}`;
    const choice = this.characterAmbient.at(npc, context, this.time.now, () => {
      const mate = where.moving
        ? undefined
        : this.characters.find((o) => o.def.npc !== npc && o.now && !o.now.moving && !o.now.inside && Math.hypot(o.now.tx - where.tx, o.now.ty - where.ty) < 2.6);
      return {
        ...situation,
        seed: hashSeed('ambient', npc),
        outdoor,
        tags: where.moving ? [] : (placeOfPoint(point)?.tags ?? []),
        companion: mate?.now ? facingTowards({ x: where.tx, y: where.ty }, { x: mate.now.tx, y: mate.now.ty }) : undefined,
      };
    });
    return choice && { frame: ambientFrame(choice, this.time.now), start: choice.start, companion: choice.companion, table: !where.moving && atTable(point) };
  }

  /** Día y minuto con la fracción en curso: el semáforo cambia a su segundo, no a saltos de minuto. */
  /**
   * Desarrollo (lifesim.scooter): saca un patinete eléctrico por el borde de un carril bici de aquí. Sólo si el barrio lo
   * permite (DistrictIdentity.scooters): en Vallesco, nunca; y dice cuántos hay ahora.
   */
  /**
   * Desarrollo (lifesim.crime.forceStreet / forceOnPlayer): un robo de calle ya, con las reglas de siempre (densidad y zona).
   * En un sitio sin calle de gente, o sin gente suficiente, lo rechaza y lo dice.
   */
  debugStreetPickpocket(onPlayer: boolean): { ok: boolean; reason: string } {
    if (!this.street) return { ok: false, reason: 'aquí no hay calle con gente' };
    const p = this.playerTile();
    return onPlayer ? this.street.pickpocket.forceOnPlayer(p) : this.street.pickpocket.force(p);
  }

  /**
   * Los servicios de mesa de aquí (lifesim.terrace.status()): de qué local es cada uno, su carta, si hay quien atienda,
   * cada mesa con su estado, quién la tiene, qué pide y el camarero que lo lleva; y la mesa del jugador.
   */
  debugTerrace(): object {
    const services = this.crowd?.service ? [this.crowd.service] : (this.street?.services ?? []);
    const agents = this.street?.agents ?? [];
    return {
      dining: this.dining,
      playerTable: this.tableService?.playerTable?.def.id ?? null,
      services: services.map((s) => ({
        place: this.street?.placeOf(s) ?? 'interior',
        menu: s.menu.id,
        staffed: s.staffed,
        waiters: agents.filter((a) => a.kind === 'staff' && a.post?.place === this.street?.placeOf(s)).map((a) => ({ id: a.id, state: s.waiterState(a.id) ?? 'IDLE', at: `${a.x.toFixed(1)},${a.y.toFixed(1)}` })),
        tables: s.tables.map((t) => ({ id: t.def.id, state: t.state, party: t.party === -1 ? 'jugador' : t.party, job: t.job, waiter: t.waiter, plates: t.plates.map((p) => p.item.id) })),
      })),
    };
  }

  /** Lleva al jugador al sitio del camarero junto a la mesa de ese asiento de terraza, en el sitio que la tenga. */
  debugTerraceGoto(seat: string): string {
    const loc = allLocations().find((l) => l.tables?.some((t) => t.seats.includes(seat)));
    const table = loc?.tables?.find((t) => t.seats.includes(seat));
    if (!loc || !table) return `ninguna mesa con el asiento ${seat}`;
    this.teleport(loc.id, table.service, 'up');
    return `${loc.id}: junto a ${table.id}`;
  }

  debugScooter():{ spawned: boolean; message: string; now: number } {
    const now = (): number => this.bikes?.vehicles.filter((v) => v.type.id === 'scooter').length ?? 0;
    if (!this.bikes) return { spawned: false, message: 'aquí no hay carril bici', now: 0 };
    const spawned = this.bikes.forceSpawn('scooter', this.trafficClock());
    return { spawned, message: spawned ? 'sale un patinete eléctrico por el borde del carril bici' : 'este barrio no admite patinetes eléctricos (o no hay hueco en la entrada)', now: now() };
  }

  private trafficClock(): { day: number; minuteOfDay: number } {
    return { day: this.services.state.day, minuteOfDay: this.services.clock.minuteOfDay };
  }

  /**
   * La guía del principio (data/tour.ts): cinco pasos cortos, cada uno con «Siguiente» o «Saltar la guía» (Esc
   * también la salta). Se apunta en la partida al acabar o al saltarla, así que no vuelve; el texto sigue en el
   * móvil (Hoy). Con algo abierto, espera a la próxima vez que se entre en un sitio.
   */
  private offerTour(): void {
    const { state, dialogue, menu } = this.services;
    if (state.agenda.tour !== 'new' || this.leaving) return;
    if (dialogue.isOpen || menu.isOpen || this.services.phone.isOpen || this.services.map.isOpen) return;
    // Leer la guía no gasta el día: el reloj espera hasta acabarla o saltarla (al cambiar de sitio, create lo suelta).
    this.services.clock.setPaused(true);
    if (state.agenda.guide) {
      this.tourStep(0);
      return;
    }
    // VID-12 · primero se elige, una vez por partida: con guía (los cuatro hitos, seguidos en Hoy) o a tu aire. Esc = libre.
    // ONBOARD-01 · en una partida nueva la guía empieza por su tramo inicial (tres objetivos) y no hay recorrido de
    // textos: se aprende jugando. Saltarla no cambia nada de la partida, sólo quita las pistas y enseña todo el mapa.
    const opening = onboardStage(state.agenda.marks) === 'active';
    const text = opening
      ? `Para empezar, tres objetivos: ${ONBOARD.map((g, i) => `${i + 1}. ${g.title}.`).join(' ')} Luego, los hitos de la primera semana. Todo se ve en el móvil (P) → Hoy, y allí se puede dejar o retomar la guía.`
      : `Puedes seguir cuatro hitos: ${GUIDE.map((g, i) => `${i + 1}. ${g.title}.`).join(' ')} Se ven en el móvil (P) → Hoy, y allí se puede retomar o dejar la guía.`;
    dialogue.ask('Tus primeros días', [text], ['Empezar con guía', opening ? 'Saltar introducción' : 'Explorar libremente'], (i) => {
      const mode: GuideMode = i === 0 ? 'guided' : 'free';
      const guide = { mode, chosenAt: Math.floor(this.absMinute()), baseRides: state.events.rides };
      if (mode === 'free' || opening) {
        this.services.clock.setPaused(false);
        state.setAgenda({ ...state.agenda, tour: mode === 'free' ? 'skipped' : 'done', guide });
        this.persist();
        return;
      }
      state.setAgenda({ ...state.agenda, guide });
      this.persist();
      this.tourStep(0);
    }, 1);
  }

  /** Un paso de TOUR; «Saltar la guía» deja la guía en 'skipped' (se retoma desde Hoy). */
  private tourStep(step: number): void {
    const { state, dialogue } = this.services;
    const finish = (tour: 'done' | 'skipped'): void => {
      this.services.clock.setPaused(false);
      const a = state.agenda;
      state.setAgenda(tour === 'skipped' && a.guide ? { ...a, tour, guide: { ...a.guide, mode: 'skipped' } } : { ...a, tour });
      this.persist();
    };
    const last = step === TOUR.length - 1;
    const s = TOUR[step];
    dialogue.ask(`Guía ${step + 1}/${TOUR.length} · ${s.title}`, [s.text], last ? ['Empezar'] : ['Siguiente', 'Saltar la guía'], (i) => {
      if (last) finish('done');
      else if (i === 0) this.tourStep(step + 1);
      else finish('skipped');
    }, last ? 0 : 1);
  }

  /** Minuto absoluto de la partida, con la fracción en curso: el que lee el horario de los personajes. */
  private absMinute(): number {
    return (this.services.state.day - 1) * 24 * 60 + this.services.clock.minuteOfDay;
  }

  /**
   * Quien atiende al jugador se para y le mira; el resto del mundo, no. Cada
   * clase de persona se para a su manera y `endTalk` la devuelve a lo suyo
   * desde donde está: la ruta que llevaba, o la que su sistema decida ahora.
   */
  private startTalk(sprite: Phaser.GameObjects.Sprite): void {
    this.endTalk?.();
    this.talkSprite = sprite;
    const dir = facingTo(sprite, this.player);
    if (sprite instanceof NPC) {
      sprite.look(dir);
      this.endTalk = () => sprite.look();
    } else if (sprite instanceof Walker) {
      sprite.talkTo(dir);
      this.endTalk = () => sprite.endTalk();
    } else if (sprite instanceof Character) {
      const named = this.characters.find((c) => c.sprite === sprite);
      const agent = named ? undefined : this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
      sprite.talkingTo = dir;
      if (named) named.heldAt ??= this.absMinute() - named.lag;
      if (agent) {
        agent.talking = true;
        // Quieto ya, no en el próximo tick (Crowd.advance): con el menú abierto no hay tick y `moving` quedaba en true.
        agent.moving = false;
        // Se vuelve ya: con un menú abierto el mundo no se mueve y, sin esto, seguiría de espaldas hasta cerrarlo.
        for (const view of this.crowdViews) view.sync(this.time.now);
      }
      this.endTalk = () => {
        sprite.talkingTo = null;
        if (agent) agent.talking = false;
        if (named && named.heldAt !== null) {
          named.lag = this.absMinute() - named.heldAt;
          named.heldAt = null;
        }
      };
    }
  }

  /** Pies de todo el que anda por aquí: los coches frenan por ellos igual que por el jugador. */
  private gatherPedestrians(): void {
    const feet = this.pedestrians;
    feet.length = 0;
    feet.push({ x: this.player.x, y: this.player.y, key: 'player' });
    for (const c of this.characters) if (c.sprite.visible) feet.push({ x: c.sprite.x, y: c.sprite.y });
    for (const view of this.crowdViews) for (const p of view.people) feet.push({ x: p.x, y: p.y });
  }

  private clockNow(): Clock {
    const { day, hour, minute } = this.services.state;
    return { day, hour, minute };
  }

  /** Tile de los pies del jugador: Crowd no aparece encima de él ni le tapa la puerta. */
  private playerTile(): TilePoint {
    return { tx: Math.floor(this.player.x / TILE), ty: Math.floor((this.player.y - 1) / TILE) };
  }

  /** Última casilla en la que se miró el descubrimiento: sólo se recalcula al cambiar de casilla o de sitio. */
  private discoveredAt = '';

  /**
   * ONBOARD-01: en una partida nueva, los lugares del mapa a pocos tiles de su entrada quedan descubiertos para siempre
   * (agenda.marks, systems/WorldMap.newlyFound). Una partida de antes no lo necesita: su mapa lo enseña todo.
   */
  private discoverAround(): void {
    const { state } = this.services;
    const tile = this.playerTile();
    const key = `${state.locationId}:${tile.tx}:${tile.ty}`;
    if (key === this.discoveredAt) return;
    this.discoveredAt = key;
    const agenda = state.agenda;
    if (!onboardStage(agenda.marks)) return;
    const found = newlyFound(state.locationId, tile, agenda.marks);
    if (!found.length) return;
    state.setAgenda({ ...agenda, marks: { ...agenda.marks, ...Object.fromEntries(found.map((id) => [foundMarkOf(id), String(state.absMinute())])) } });
  }

  /** Personas del local a las que se puede hablar, con su interactuable de siempre. */
  private crowdInteractables(): Interactable[] {
    return this.crowdViews.flatMap((view) => view.people).map((sprite) => {
      let item = this.crowdTargets.get(sprite);
      if (!item) {
        item = { kind: 'npc', sprite, def: sprite.def };
        this.crowdTargets.set(sprite, item);
      }
      // El sprite sale de un pozo: hoy es una persona y mañana otra.
      if (item.kind === 'npc') item.def = sprite.def;
      return item;
    });
  }

  private syncState(): void {
    const { state } = this.services;
    // Sentado se guarda donde estaba de pie: al volver a la partida se aparece ahí, no encima del banco.
    const at = this.seatedOn?.from ?? this.player;
    state.position.x = at.x;
    state.position.y = at.y;
    state.facing = this.player.facing;
  }

  /**
   * Sentado: las teclas de andar miran alrededor sin levantarse (nunca hacia el
   * respaldo); E habla con quien esté cerca o, si no hay nadie, levanta; Esc
   * también levanta. Mientras se sienta o se levanta, nada responde.
   */
  private updateSeated(time: number): void {
    this.syncState();
    const on = this.seatedOn;
    if (!on || !this.player.isSeated) {
      this.prompt.setVisible(false);
      this.services.hint.hide();
      return;
    }
    const held: [Facing, boolean][] = [
      ['left', this.held('left') || this.held('leftAlt')],
      ['right', this.held('right') || this.held('rightAlt')],
      ['up', this.held('up') || this.held('upAlt')],
      ['down', this.held('down') || this.held('downAlt')],
    ];
    const look = held.find(([dir, down]) => down && dir !== BEHIND[on.seat.facing])?.[0] ?? null;
    // A una mesa con servicio: se apunta en cuanto se ha sentado del todo (el camarero vendrá).
    const service = this.tableService;
    if (!this.dining && service?.tableOf(on.seat.id) && service.staffed) {
      service.seatPlayer(on.seat.id);
      // Sólo es comensal si la mesa es suya de verdad (si la cogió otro grupo, sigue sentado sin servicio y E le levanta).
      this.dining = service.playerTable !== undefined;
    }
    this.player.seatedFrame(time, look, service?.playerEating ?? false);

    // Viendo un partido (LocationDef.pitch): E abre el partido, no el asiento de al lado; con la gente se sigue hablando.
    const watching = this.matchOn();
    // Desde la grada la cámara mira al césped (si no, desde las filas de atrás sólo se ve la banda); al acabar, vuelve.
    if (watching !== this.matchFramed) this.frameMatch(watching);
    else if (this.matchFramed) this.followBall();
    const near = this.nearestInteractable();
    // Sentado a una mesa con servicio, E es siempre la mesa: el camarero o quien pase al lado no la roba.
    const target = this.dining || (watching && near?.kind !== 'npc') ? null : near;
    this.updatePrompt(target);
    if (!target) {
      // A la mesa, qué pasa con lo tuyo; viendo el partido, sus opciones; si no, sólo cómo levantarse.
      const status = this.dining ? this.tableService?.playerStatus() : null;
      this.services.hint.show(status ? `${status} · E: opciones · Esc: levantarse` : watching ? 'Viendo el partido · E: opciones · Esc: levantarse' : 'Levantarse');
      this.prompt.setPosition(this.player.x, this.player.y - PLAYER_H - 8).setVisible(comfortNow().hints === 'visible');
    }
    // Esc levanta: en el móvil, «Volver» hace lo mismo (el botón de acción puede estar ocupado hablando con alguien).
    this.services.input.setContext({ action: target ? this.actionLabel(target) : this.dining || watching ? 'Opciones' : 'Levantarse', back: true, busy: false });
    // Si algo abrió un diálogo o un menú en este mismo frame (un aviso del andén), la pulsación se gasta sin hacer nada: no se abren dos a la vez.
    const free = !this.services.dialogue.isOpen && !this.services.menu.isOpen && this.time.now >= this.readyAt;
    if (this.pressedAny(['interact'])) {
      if (!free) return;
      if (target) this.interact(target);
      else if (this.dining && service) this.tableOptions(service);
      else if (watching) this.matchOptions();
      else this.standUp();
    } else if (this.pressedAny(['cancel', 'cancelAlt'])) {
      if (free) this.standUp();
    } else if (this.pressedAny(['bag'])) {
      if (free) this.menus.openBag();
    }
  }

  /** Si aquí se juega un partido y aún no ha acabado (del calentamiento al final): lo que se ve desde la grada. */
  private matchOn(): boolean {
    if (!this.matchView) return false;
    const abs = this.absMinute();
    const tl = this.matchView.timeline(abs);
    return !!tl && nextMoment(tl, abs) !== null && abs >= tl.kickoff - 90;
  }

  /**
   * La grada a la hora del mundo (systems/StandLife): el humor de todos, una vez por fotograma; los fondos
   * (world/StandView); lo que suena y se lee al pasar cada cosa (silbatos, ocasiones, goles, cánticos), una vez cada
   * una y nunca al llegar; y el recado del descanso, si se ve empezar.
   */
  private updateStand(time: number): void {
    if (!this.matchView || !this.standView) return;
    const abs = this.absMinute();
    const tl = this.matchView.timeline(abs);
    if (!tl) {
      this.standNow = null;
      this.standLast = abs;
      this.standView.update({ kind: 'off', side: null, strength: 0, since: 0, id: 'off' }, null, '', time);
      return;
    }
    const t = abs - tl.kickoff;
    const before = this.standNow?.mood.id;
    const mood = standMood(tl, t);
    const chant = chantAt(tl, t);
    this.standNow = { tl, mood, chant };
    this.standView.update(mood, chant, tl.match.rival, time);
    for (const cue of standCues(tl, this.standLast, abs)) {
      this.services.audio.cue(cue.kind);
      if (cue.text) this.matchView.say(cue.text);
    }
    this.standLast = abs;
    // El descanso empieza mirando (no al llegar ni al recargar): unos pocos bajan al vestíbulo y luego vuelven.
    const halftime = mood.kind === 'break' && mood.id.endsWith(':half');
    if (halftime && before !== undefined && before !== mood.id && mood.since < HALFTIME_ERRAND.window && this.errandFor !== mood.id && this.crowd) {
      this.errandFor = mood.id;
      const [lo, hi] = HALFTIME_ERRAND.count;
      const n = lo + Math.floor(seededRng(hashSeed('halftime', mood.id))() * (hi - lo + 1));
      this.crowd.errand(n, HALFTIME_ERRAND.from, { state: 'WAIT', points: HALFTIME_ERRAND.points, minutes: HALFTIME_ERRAND.minutes }, { state: 'WATCH', points: [HALFTIME_ERRAND.from], minutes: HALFTIME_ERRAND.back });
    }
    // El pitido final: la mayoría se levanta en oleada hacia la puerta, una vez por partido (se vea o se llegue después).
    // Si se ve pitar, se pregunta si quedarse un rato o salir con la gente; con algo abierto, en cuanto se cierre.
    if (stageAt(t) === 'full' && this.crowd && this.exitFor !== tl.kickoff) {
      this.exitFor = tl.kickoff;
      const leaders = this.crowd.agents.filter((a) => a.kind === 'visitor' && !a.leader && a.point?.startsWith(FULLTIME_EXIT.from)).length;
      this.crowd.disperse(Math.ceil(leaders * FULLTIME_EXIT.share), FULLTIME_EXIT.from, FULLTIME_EXIT.stagger);
      if (before !== undefined && stageAt(this.standLastT) !== 'full') this.fulltimeAsk = tl;
    }
    this.standLastT = t;
    if (this.fulltimeAsk && !this.services.dialogue.isOpen && !this.services.menu.isOpen) this.offerFulltime(this.fulltimeAsk);
  }

  /** Al pitido final, visto desde dentro: quedarse un rato (hasta el cierre) o levantarse y salir andando con la gente. */
  private offerFulltime(tl: Timeline): void {
    this.fulltimeAsk = null;
    const s = stateAt(tl, this.absMinute());
    const venue = venueOf(getLocation(this.services.state.locationId).venue);
    const closes = venue ? ` El estadio cierra a las ${kickoffLabel((tl.kickoff + venue.closes) % 1440)}.` : '';
    this.services.dialogue.ask(`Final · ${ARENA_CLUB.short} ${s.score[0]} – ${s.score[1]} ${tl.match.rival}`, ['Pitido final. La gente empieza a recoger y a bajar hacia la salida.'], ['Quedarse un rato', 'Salir con la gente'], (i) => {
      if (i === 0) {
        this.openDialogue('Grada', [`Te quedas un rato ${this.player.isSeated ? 'en tu asiento' : 'en la grada'}.${closes}`]);
        return;
      }
      this.standUp();
      this.openDialogue('Grada', ['Escalera abajo y por la puerta del vestíbulo. Fuera, la explanada se llena y el metro del Arena va hasta arriba un buen rato.']);
    });
  }

  /** Lo que la grada le pide a la gente del local (world/CrowdView): cómo reacciona quien mira y con qué camiseta viene. */
  private standHook(): StandHook {
    return {
      react: (a, time) => {
        const s = this.standNow;
        if (!s || a.kind !== 'visitor' || a.state !== 'WATCH' || !a.point?.startsWith(HALFTIME_ERRAND.from)) return undefined;
        const pose = spectatorPose(s.mood, supporterOf(a.id, !!a.fan), a.id, time, this.reducedMotion, s.chant);
        if (pose === null) return undefined;
        return { frame: { step: { name: 'grada', ms: [0, 0], sitPose: pose }, key: `grada-${pose}`, t: 0 }, start: 0 };
      },
      dress: (a) => {
        if (supporterOf(a.id, !!a.fan) !== 'away') return undefined;
        const tl = this.matchView?.timeline(this.absMinute());
        const look = tl ? awayFanLook(a.id, tl.match.rival) : null;
        return look ? { look, line: `Venimos con el ${tl!.match.rival}. Aquí se nos oye, ¿eh?` } : undefined;
      },
    };
  }

  /**
   * Sentado viendo el partido: seguir mirando, levantarse o pasar el rato hasta el próximo momento (el saque, la
   * próxima ocasión, la segunda parte o el final; nunca más allá). El tiempo avanza por el reloj de siempre
   * (TimeSystem.advanceMinutes, como dormir o el metro), así que la ciudad y el calendario avanzan con él; el ritmo
   * del reloj no cambia. Se puede volver a elegir entre un momento y el siguiente, o irse.
   */
  private matchOptions(): void {
    const { clock, menu, dialogue } = this.services;
    if (dialogue.isOpen || menu.isOpen || !this.matchView) return;
    const abs = this.absMinute();
    const tl = this.matchView.timeline(abs);
    if (!tl) return;
    const s = stateAt(tl, abs);
    const next = nextMoment(tl, abs);
    const options: MenuOption[] = [
      next ? { label: `Ver hasta ${next.what}`, detail: `+${next.minutes} min` } : { label: 'Ver hasta el próximo momento', disabled: 'El partido ha terminado.' },
      { label: 'Seguir mirando' },
      { label: 'Levantarse' },
    ];
    const title = `${ARENA_CLUB.short} ${s.score[0]} – ${s.score[1]} ${tl.match.rival} · ${s.clock}`;
    menu.open(title, 'Pasar el rato adelanta el reloj, como cualquier rato: lo que pase mientras, pasa igual.', options, (i) => {
      menu.close();
      // El reloj sigue corriendo con el menú abierto: el salto se calcula al elegir, no al abrir, o se pasaría de largo.
      const jump = i === 0 ? nextMoment(tl, this.absMinute()) : null;
      if (jump) {
        // Lo mismo que cuando se pasa el rato en cualquier sitio: el reloj del mundo, y se guarda.
        clock.advanceMinutes(jump.minutes);
        this.persist();
      } else if (i === 2) this.standUp();
    });
  }

  /**
   * Encuadra el campo (LocationDef.pitch) desde el asiento, con el mismo followOffset que `watch`: el centro del
   * césped, sin que el jugador salga por abajo. `false` devuelve la cámara a su sitio.
   */
  private frameMatch(on: boolean): void {
    const pitch = getLocation(this.services.state.locationId).pitch;
    this.matchFramed = on && !!pitch;
    this.services.hud.setWatching(this.matchFramed);
    this.fitCamera();
    const cam = this.cameras.main;
    this.tweens.killTweensOf(cam.followOffset);
    if (!this.matchFramed || !pitch) {
      this.tweens.add({ targets: cam.followOffset, x: 0, y: CAMERA_LOOK_UP, duration: 350, ease: 'Sine.easeOut' });
      return;
    }
    const cx = (pitch.tx + pitch.w / 2) * TILE;
    // El césped, centrado si cabe bajo el HUD y los botones de arriba; si no, justo debajo de ellos (en una ventana
    // estrecha lo tapaban casi entero: ARENA 07). Sin que el jugador salga por abajo.
    const halfView = cam.height / cam.zoom / 2;
    const belowUi = pitch.ty * TILE - this.topReserve() + halfView;
    const cy = Math.max(Math.min((pitch.ty + pitch.h / 2) * TILE, belowUi), this.player.y - halfView + PLAYER_H);
    this.tweens.add({ targets: cam.followOffset, x: this.player.x - cx, y: this.player.y - cy, duration: 600, ease: 'Sine.easeInOut' });
  }

  /**
   * Con la pantalla más estrecha que el campo (un móvil de pie), el encuadre de la grada se desliza despacio hacia el
   * balón sin salirse del césped: la jugada no se va por un lado. Si cabe entero, no se mueve.
   */
  private followBall(): void {
    const pitch = getLocation(this.services.state.locationId).pitch;
    const cam = this.cameras.main;
    const viewW = cam.width / cam.zoom;
    const ball = this.matchView?.ballX ?? null;
    if (!pitch || ball === null || viewW >= pitch.w * TILE || this.tweens.isTweening(cam.followOffset)) return;
    const cx = Phaser.Math.Clamp(ball, pitch.tx * TILE + viewW / 2, (pitch.tx + pitch.w) * TILE - viewW / 2);
    const k = Math.min(1, this.game.loop.delta / 700);
    cam.followOffset.x += (this.player.x - cx - cam.followOffset.x) * k;
  }

  /** Desarrollo (lifesim.match): el partido de aquí, su estado, el coste de pintarlo y esconderlo para medir. */
  debugMatch(hide?: boolean): object | null {
    if (!this.matchView) return null;
    if (hide !== undefined) this.matchView.setHidden(hide);
    const abs = this.absMinute();
    const tl = this.matchView.timeline(abs);
    const s = tl ? stateAt(tl, abs) : null;
    return {
      ...this.matchView.stats,
      fixture: tl ? `${tl.match.day} ${tl.match.rival}` : null,
      stage: s?.stage, clock: s?.clock, score: s?.score, final: tl?.final,
      moments: tl?.moments.map((m) => `${m.minute} ${m.side} ${m.pattern.id}${m.goal ? ' GOL' : ''}`),
      next: tl ? nextMoment(tl, abs) : null,
      stand: this.standStats(),
    };
  }

  /** La grada ahora (lifesim.match().stand): humor, cuántos hay sentados, cuántos reaccionan y lo que pinta el resto. */
  private standStats(): object | null {
    const s = this.standNow;
    const agents = this.crowd?.agents ?? [];
    const seated = agents.filter((a) => a.kind === 'visitor' && a.state === 'WATCH' && !a.moving && a.point?.startsWith(HALFTIME_ERRAND.from));
    const now = this.time.now;
    return {
      mood: s ? `${s.mood.kind} ${s.mood.side ?? ''} ${s.mood.strength.toFixed(2)}`.trim() : 'off',
      id: s?.mood.id ?? null,
      chant: s?.chant?.line ?? null,
      agents: agents.length,
      seated: seated.length,
      reacting: s ? seated.filter((a) => spectatorPose(s.mood, supporterOf(a.id, !!a.fan), a.id, now, this.reducedMotion, s.chant) !== null).length : 0,
      away: agents.filter((a) => supporterOf(a.id, !!a.fan) === 'away').length,
      concourse: agents.filter((a) => a.point?.startsWith(HALFTIME_ERRAND.points[0])).length,
      decor: this.standView ? { objects: this.standView.objects, frame: this.standView.shown } : null,
    };
  }

  /**
   * Sentado a una mesa con servicio, sin levantarse: seguir pidiendo (lo que
   * ofrece el local: otra bebida, otra copa, otra tapa...), la cuenta o irse.
   * Pedir llama al camarero; si están todos ocupados, la mesa espera su turno.
   */
  private tableOptions(service: TableService): void {
    if (this.services.dialogue.isOpen || this.services.menu.isOpen) return;
    this.menus.openTableOptions(service.menu, service.playerStatus() ?? '', (choice) => {
      if (choice.kind === 'stand') return this.standUp();
      const why = service.playerAsk(choice.kind === 'bill' ? 'bill' : 'order');
      if (why) this.services.dialogue.start('Camarero', [why]);
      else if (choice.kind === 'order') this.nextOrder = choice.more;
    });
  }

  /** El servicio de mesa de donde está sentado el jugador: el del comedor si está dentro, el de su terraza si está en la calle. */
  private get tableService(): TableService | null {
    return this.serviceFor(this.seatedOn?.seat.id);
  }

  /** El servicio al que pertenece ese asiento: dentro, el del comedor; fuera, el de la terraza de ese local (cada una el suyo). */
  private serviceFor(seat: string | undefined): TableService | null {
    return this.crowd?.service ?? this.street?.serviceAt(seat) ?? null;
  }

  /** Encuadra cuerpos y blancos en la franja entre HUD y panel, sin cambiar la escala del mundo. Sólo al refrescar UI. */
  private frameAcademyPanel(panelTop: number, midpointX: number): void {
    const cam = this.cameras.main;
    const canvas = this.game.canvas.getBoundingClientRect();
    const top = Math.max(canvas.top + 16, this.services.hud.topInset() + 8);
    const bottom = Math.max(top + 48, panelTop - 8);
    const ratio = cam.height / Math.max(1, canvas.height);
    const feet = Math.min(bottom - 8, (top + bottom) / 2 + 12 * cam.zoom / ratio);
    const offset = ((feet - canvas.top) * ratio - cam.height / 2) / cam.zoom;
    this.academyFramed = true;
    cam.useBounds = false;
    cam.setFollowOffset(this.player.x - midpointX, offset);
    cam.centerOn(midpointX, this.player.y - offset);
  }

  private restoreAcademyFrame(): void {
    if (!this.academyFramed) return;
    this.academyFramed = false;
    this.cameras.main.setFollowOffset(0, CAMERA_LOOK_UP);
    this.fitCamera();
  }

  /** Admisión atómica: ruta y espacio antes del cobro; torneo interrumpido queda perdido en el guardado. */
  private startSpar(style: Style, tournament: boolean, drill: MmaDrill | null = null): void {
    const { state, dialogue, clock } = this.services;
    const a = getAcademy(style)!;
    const zone = a.spar;
    if (!zone || state.locationId !== a.location || this.spar || this.workout || this.court || this.pitch || this.player.isBusyTraining) return;
    const fail = (message: string): void => { dialogue.start(a.name, [message]); };
    // HEALTH-01: en crítico o inconsciente no se combate (como openTraining).
    const weak = state.exerciseBlocker();
    if (weak) return fail(weak);
    if (state.energy < 15 || state.fitness.fatigue >= 85) return fail('Descansa primero: hace falta energía 15 y cansancio menor de 85.');
    if (state.hunger < MIN_HUNGER_TO_TRAIN) return fail(HUNGRY_TO_TRAIN);
    if (state.hour < a.hours[0] || state.hour >= a.hours[1]) return fail('La academia está cerrada.');
    const loc = getLocation(a.location);
    const path = tilePath(loc, this.playerTile(), { tx: zone.tx, ty: zone.ty });
    if (!path || !Array.from({length: 6}, (_, i) => isWalkable(loc, zone.tx - 1 + i, zone.ty)).every(Boolean)) return fail('No hay ruta libre al espacio de combate.');
    // El ring se reserva entero para los dos: sus puestos quedan cogidos (placeCharacters) y quien esté dentro se va. Si aún
    // hay alguien, se espera a que salga; la reserva dura unos minutos o hasta acabar el combate.
    if (a.ring) {
      const r = a.ring;
      const inRing = (tx: number, ty: number): boolean => tx >= r.tx && tx < r.tx + r.w && ty >= r.ty && ty < r.ty + r.h;
      this.ringHold = { location: a.location, until: this.absMinute() + 10, points: new Set(Object.entries(loc.points ?? {}).filter(([, p]) => inRing(p.tx, p.ty)).map(([id]) => id)) };
      this.placeCharacters(0);
      if (this.crowd?.agents.some(g => inRing(Math.round(g.x), Math.round(g.y))) || this.characters.some(c => c.sprite.visible && inRing(Math.floor(c.sprite.x / TILE), Math.floor(c.sprite.y / TILE) - 1))) return fail('Despejamos el ring para vosotros: en cuanto salgan los que están dentro, pídelo otra vez.');
    }
    const inside = (x: number, y: number): boolean => Math.abs(y / TILE - (zone.ty + 1)) < 0.8 && x / TILE >= zone.tx - 1 && x / TILE <= zone.tx + 4.8;
    if (this.crowd?.agents.some(a => inside((a.x + 0.5) * TILE, (a.y + 1) * TILE)) || this.characters.some(c => c.sprite.visible && inside(c.sprite.x, c.sprite.y))) return fail('Espera a que quede libre el espacio de combate.');
    // HEALTH-01: un sorteo de lesión por sesión, ya con el ring libre y antes de cobrar; si se lesiona, no empieza.
    if (state.exerciseStarted(Math.random)) return fail(HEALTH_TEXT.injury.body);
    let entry: Entry | undefined;
    let opponent = 'Compañero de práctica';
    // El compañero: su nivel base (data/academies.ts spar.level) más lo que tú hayas progresado.
    let level = Math.min(0.65, (zone.level ?? 0.15) + (state.fitness.skills?.[style] ?? 0) / 100);
    let look = zone.look;
    if (tournament && hasTournament(style)) {
      const def = TOURNAMENTS[style];
      let e = state.fitness.tournaments?.[style];
      const s = tournamentStatus(def, e, state.day, state.hour * 60 + state.minute, state.fitness.skills?.[style] ?? 0);
      if (!s.can) return fail(s.reason);
      if (s.can === 'register') {
        const r = register(def, e, state.money, state.day, state.hour * 60 + state.minute, state.fitness.skills?.[style] ?? 0);
        if (!r.ok) return fail(r.message);
        state.as('Inscripción · ' + def.name, () => { state.money = r.money; });
        e = r.entry;
      }
      if (!e) return;
      entry = { ...e };
      const rival = rivalFor(def, e)!;
      opponent = rival.name; level = rival.level; look = rival.look;
      state.fitness = { ...state.fitness, tournaments: { ...state.fitness.tournaments, [style]: { day: e.day, stage: 'out' } } };
    } else {
      const r = charge(a, state.fitness.academies?.[style] ?? NO_MEMBERSHIP, state.money, this.absMinute());
      if (!r.ok) return fail(r.message);
      state.as('Clase · ' + a.name, () => { state.money = r.money; });
      state.fitness = { ...state.fitness, academies: { ...state.fitness.academies, [style]: r.membership } };
    }
    const from = { x: this.player.x, y: this.player.y };
    clock.advanceMinutes(2);
    state.energy -= 2;
    this.syncState(); this.persist();
    const bout = createBout(style, level, hashSeed(style, state.day, this.absMinute()), drill);
    const spar = { bout, selected: slotsOf(bout)[0] ?? ('clinch' as MoveId), view: null as SparringView | null, entry, ready: false, from, opponent, style, last: this.time.now, hud: 0, releasing: false };
    this.spar = spar;
    this.services.input.releaseAll();
    this.player.startTraining(zone.tx * TILE + TILE / 2, (zone.ty + 1) * TILE, 'right', 'boxing-guard', false, false,
      path.map(p => ({ x: p.tx * TILE + TILE / 2, y: (p.ty + 1) * TILE })), () => {
        if (this.spar !== spar) return;
        spar.view = new SparringView(this, zone.tx, zone.ty, look);
        spar.ready = true; spar.last = this.time.now;
        this.services.sparPanel.open(a.name + ' · ' + (bout.drill ? DRILL_LABEL[bout.drill] + ' con ' + opponent.toLowerCase() : opponent), bout);
      });
  }

  private updateSpar(time: number, delta: number): void {
    const s = this.spar;
    if (!s || !s.ready || s.releasing) return;
    this.services.input.setContext({ action: null, back: false, busy: false });
    this.prompt.setVisible(false);
    const dt = Math.min(50, Math.max(0, delta));
    s.last = time;
    if (this.services.clock.isPaused || document.hidden) return;
    const slots = slotsOf(s.bout);
    for (const [i, key] of ['one', 'two', 'three'].entries()) if (slots[i] && this.pressedAny([key])) s.selected = slots[i]!;
    const side = this.pressedAny(['kickLeft']) ? 'L' : this.pressedAny(['kickRight']) ? 'R' : null;
    const fore = this.heldAny('kickFore', 'right', 'rightAlt');
    const back = this.heldAny('kickBack', 'left', 'leftAlt');
    // La energía la juzga el combate (systems/Sparring): lo que no llega no empieza y se dice por qué.
    const events = stepBout(s.bout, dt, { move: fore === back ? 0 : fore ? 1 : -1, block: this.heldAny('guard'), attack: side ? { id: s.selected, side } : null,
      grab: this.pressedAny(['grab']), energy: this.services.state.energy });
    const pose = sparPose(s.bout, 'p', true);
    this.player.kickFrame(pose.pose, Math.round(s.bout.p.x * TILE), pose.dy);
    s.view?.render(s.bout);
    for (const e of events) if (e.text) this.services.sparPanel.say(e.text, (e.kind === 'hit' && e.who === 'p') || (e.kind === 'blocked' && e.who === 'o'));
    if (time - s.hud > 80) {
      this.services.sparPanel.render(s.bout, s.opponent, s.selected);
      this.frameAcademyPanel(this.services.sparPanel.top, this.player.x + (s.bout.o.x - s.bout.p.x) * TILE / 2);
      this.services.hud.setClockMode('paused');
      s.hud = time;
    }
    if (s.bout.ended) this.finishSpar(false);
    else if (this.pressedAny(['cancel', 'cancelAlt'])) this.finishSpar(true);
  }

  private finishSpar(abandoned: boolean): void {
    const s = this.spar;
    if (!s || s.releasing) return;
    s.releasing = true;
    const { state } = this.services;
    const won = !abandoned && s.bout.won === true;
    const before = state.fitness.fights?.[s.style] ?? NO_RECORD;
    const r = s.entry && hasTournament(s.style) ? afterBout(TOURNAMENTS[s.style], s.entry, won, before) : null;
    const record = r?.record ?? { ...before, bouts: before.bouts + 1, wins: before.wins + (won ? 1 : 0) };
    state.fitness = { ...state.fitness, fatigue: Math.min(100, state.fitness.fatigue + 5), fights: { ...state.fitness.fights, [s.style]: record },
      ...(r ? { tournaments: { ...state.fitness.tournaments, [s.style]: r.entry } } : {}) };
    state.energy = Math.max(0, state.energy - s.bout.p.energy);
    if (!abandoned) this.relieveSport();
    if (r?.prize && hasTournament(s.style)) state.as('Premio · ' + TOURNAMENTS[s.style].name, () => { state.money += r.prize; });
    // MMA: sube sólo lo que se practicó de verdad en el ejercicio (también si se abandona: lo hecho, hecho está).
    const t = s.bout.p.tech;
    let practiced: string[] = [];
    if (s.style === 'mma') {
      const out = practiceMma(state.fitness, t);
      state.fitness = out.next;
      practiced = ['Practicado: ' + t.punches + ' de puños, ' + t.kicks + ' de patadas y ' + t.grappling + ' de lucha.',
        ...(t.punches + t.kicks + t.grappling ? ['Progreso: puños +' + out.gained.punches.toFixed(2) + ', patadas +' + out.gained.kicks.toFixed(2) + ', lucha +' + out.gained.grappling.toFixed(2) + '.'] : ['Sin técnica a distancia, no hay progreso que apuntar.'])];
    }
    const head = s.style === 'mma' ? (abandoned ? 'Dejas el ejercicio.' : 'Fin del ejercicio: ' + s.bout.p.score + '–' + s.bout.o.score + '.')
      : abandoned ? 'Abandonas el combate.' : (won ? 'Ganas' : 'Pierdes') + ' ' + s.bout.p.score + '–' + s.bout.o.score + ' (' + s.bout.how + ').';
    const lines = [head, 'Acciones limpias: ' + s.bout.p.landed + '. Paradas: ' + s.bout.p.blocks + '.', ...practiced, ...(r ? [r.text] : [])];
    this.persist();
    this.restoreAcademyFrame();
    this.services.sparPanel.close(); s.view?.destroy(); s.view = null;
    this.services.input.releaseAll();
    this.player.kickFrame(8, 0);
    this.player.stopTraining(s.from.x, s.from.y, () => {
      this.spar = null;
      // Se suelta el ring: vuelve a ser de la clase.
      this.ringHold = null;
      this.placeCharacters(0);
      this.persist();
      this.services.dialogue.start(getAcademy(s.style)!.name, lines);
    });
  }

  private destroySpar(): void {
    this.restoreAcademyFrame();
    // Salir de la escena (recargar, cambiar de sitio) suelta también el tatami o el ring reservados.
    this.ringHold = null;
    this.spar?.view?.destroy();
    this.spar = null;
    this.services.sparPanel.close();
  }

  /** Si alguien tiene ese puesto: quien lo usa, quien va de camino, un personaje con nombre o el propio jugador. */
  private stationBusy(point: string): boolean {
    return this.charactersOn.has(point) || this.workout?.point === point || this.court?.point === point || this.pitch?.point === point || (this.crowd !== null && this.crowd.occupancy(point) !== 'FREE') || (this.street?.isTaken(point) ?? false);
  }

  /** Delante de una máquina del gimnasio: libre, se elige cuánto entrenar; ocupada, no. */
  private openTraining(target: Extract<Interactable, { kind: 'station' }>): void {
    this.player.halt();
    if (this.workout) return;
    if (this.stationBusy(target.point)) {
      this.services.dialogue.start(STATIONS[target.station].name, ['Está ocupada. Cuando se libere, o prueba con otra.']);
      return;
    }
    // HEALTH-01: en crítico o inconsciente no se entrena; con poca energía, un sorteo de lesión por sesión que la corta.
    const name = STATIONS[target.station].name;
    const weak = this.services.state.exerciseBlocker();
    if (weak) {
      this.services.dialogue.start(name, [weak]);
      return;
    }
    const begin = (start: () => void): void => {
      if (this.services.state.exerciseStarted(Math.random)) this.services.dialogue.start(name, [HEALTH_TEXT.injury.body]);
      else start();
    };
    if (getStation(target.station)?.drill) {
      this.menus.openKickClass(target.station, (exam) => begin(() => this.startWorkout(target, 'normal', 30, exam)));
      return;
    }
    this.menus.openTraining(target.station, (intensity, minutes) => begin(() => this.startWorkout(target, intensity, minutes)));
  }

  /** Reserva el puesto en el acto y echa a andar hacia él: desde aquí es del jugador. */
  private startWorkout(target: Extract<Interactable, { kind: 'station' }>, intensity: Intensity, minutes: number, exam = false): void {
    if (this.workout || this.stationBusy(target.point)) return;
    const def = getStation(target.station)!;
    const { state } = this.services;
    const at = this.absMinute();
    const q = quote(settle(state.fitness, at), target.station, intensity, state.energy, { money: state.money, hour: state.hour, minute: state.minute, at, hunger: state.hunger });
    if (q.blocked) { this.services.dialogue.start(def.name, [q.blocked]); return; }
    const loc = getLocation(state.locationId);
    const p = loc.points![target.point];
    const path = def.training ? tilePath(loc, this.playerTile(), p) : null;
    if (def.training && !path) { this.services.dialogue.start(def.name, ['No hay un camino libre hasta ese puesto.']); return; }
    // Clase de academia (systems/Academy): ya pagada, del bono o pagando la suelta; una vez por clase, con la misma cartera.
    const academy = getAcademy(def.training?.academy ?? '');
    if (academy) {
      const c = charge(academy, state.fitness.academies?.[academy.id] ?? NO_MEMBERSHIP, state.money, at);
      if (!c.ok) { this.services.dialogue.start(def.name, [c.message]); return; }
      if (c.via === 'fee') state.as('Sesión · ' + def.name, () => { state.money = c.money; });
      state.fitness = { ...state.fitness, academies: { ...state.fitness.academies, [academy.id]: c.membership } };
    }
    this.workout = { point: target.point, station: target.station, intensity, minutes, startMinute: this.absMinute(), from: { x: this.player.x, y: this.player.y }, releasing: false, hintAt: 0, mates: new Set() };
    if (def.drill) {
      // El blanco, en la dirección en que se mira: el pao a dos tiles (patadas) o el saco delante (golpes).
      // En la clase de pasos no hay blanco: sin pao ni distancia.
      const kicks = def.drill === 'kicks';
      const steps = def.drill === 'steps';
      const axis = FACING_AXIS[target.facing];
      const base = steps ? 0 : kicks ? 2 : 1;
      const pad = steps ? null : loc.props.find((pr) => pr.kind === (kicks ? 'kick-pad' : 'boxing-bag') && pr.tx === p.tx + base * axis.x && pr.ty === p.ty + base * axis.y) ?? null;
      const level = Math.floor((state.fitness.skills?.[def.training!.academy] ?? 0) / 4);
      this.workout.kicks = { drill: createDrill(hashSeed('kicks', state.day, at), level, exam, def.drill, target.station), t0: 0, t: 0, last: 0, hud: 0, offset: 0, kick: steps ? 'sway' : kicks ? 'front' : 'jab', dir: target.facing === 'left' ? -1 : 1, axis, base, facing: target.facing, pad };
    }
    if (academy) this.persist();
    // La gente lo sabe ya: quien iba de camino a ese puesto lo cancela, sin esperar al siguiente fotograma.
    this.placeCharacters(0);
    this.prompt.setVisible(false);
    this.player.startTraining(p.tx * TILE + TILE / 2, p.ty * TILE + TILE, target.facing, def.motion, def.settle === 'sit', !!def.sets,
      path?.map(p => ({ x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE })),
      () => {
        if (!def.training || this.workout?.point !== target.point) return;
        this.workout.startMinute = this.absMinute();
        // En su sitio y en guardia: empieza la cuenta de la instructora.
        if (this.workout.kicks) {
          this.workout.kicks.t0 = this.time.now;
          this.workout.kicks.last = this.time.now;
          const set = this.workout.kicks.drill.set;
          this.services.kickDrill.open(this.workout.kicks.drill.exam ? `Examen de cinturón · ${STATIONS[target.station].name}` : `${set === 'punches' ? 'Clase de saco' : set === 'steps' ? 'Clase de pasos' : 'Clase de patadas'} · ${STATIONS[target.station].name}`, set);
        }
      });
  }

  /**
   * FUN-01 · Una partida en una máquina del salón (systems/ArcadeLeague): se paga, el jugador se planta en el puesto
   * libre más cercano de esa máquina y se juega con el mismo motor y el mismo panel que las clases (systems/Taekwondo,
   * ui/KickDrill), al nivel de su récord. Lo liquida finishArcade.
   */
  private playArcade(game: ArcadeGame, mode: ArcadeMode, rival?: string): void {
    if (this.workout) return;
    const { state, dialogue } = this.services;
    const def = ARCADE_GAMES[game];
    const loc = getLocation(state.locationId);
    const me = this.playerTile();
    const free = Object.entries(loc.points ?? {})
      .filter(([id, p]) => p.use === def.station && !this.stationBusy(id))
      .sort(([, a], [, b]) => Math.hypot(a.tx - me.tx, a.ty - me.ty) - Math.hypot(b.tx - me.tx, b.ty - me.ty));
    const pick = free[0];
    if (!pick) { dialogue.start(def.name, ['Están todas ocupadas. Espera a que alguien acabe.']); return; }
    const [point, p] = pick;
    const path = tilePath(loc, me, p);
    if (!path) { dialogue.start(def.name, ['No hay un camino libre hasta la máquina.']); return; }
    const price = mode === 'tournament' ? TOURNAMENT.fee : getActivity(def.activity).cost ?? 0;
    if (state.money < price) { dialogue.start(def.name, [`No te llega: ${euros(price)}.`]); return; }
    if (price > 0) state.as(mode === 'tournament' ? 'Torneo del salón' : def.name, () => { state.money = Math.round((state.money - price) * 100) / 100; });
    const level = levelFor(state.arcade, game, mode);
    const facing = p.facing ?? 'up';
    const steps = def.drill === 'steps';
    const at = this.absMinute();
    this.workout = {
      point, station: def.station, intensity: 'normal', minutes: 15, startMinute: at, from: { x: this.player.x, y: this.player.y }, releasing: false, hintAt: 0, mates: new Set(),
      arcade: { game, mode, ...(rival ? { rival } : {}), level },
      kicks: { drill: createDrill(hashSeed('arcade', game, state.day, at), level * DRILL_LEVEL_PER, false, def.drill, 'arcade-rhythm'), t0: 0, t: 0, last: 0, hud: 0, offset: 0, kick: steps ? 'sway' : 'jab', dir: 1, axis: FACING_AXIS[facing], base: steps ? 0 : 1, facing, pad: null },
    };
    this.persist();
    this.placeCharacters(0);
    this.prompt.setVisible(false);
    const station = STATIONS[def.station];
    this.player.startTraining(p.tx * TILE + TILE / 2, p.ty * TILE + TILE, facing, station.motion, false, false,
      path.map((q) => ({ x: q.tx * TILE + TILE / 2, y: q.ty * TILE + TILE })),
      () => {
        const w = this.workout;
        if (w?.point !== point || !w.kicks) return;
        w.startMinute = this.absMinute();
        w.kicks.t0 = this.time.now;
        w.kicks.last = this.time.now;
        const what = mode === 'tournament' ? 'Torneo' : mode === 'challenge' && rival ? `Reto a ${getNpc(rival).name}` : `Nivel ${level + 1}`;
        this.services.kickDrill.open(`${def.name} · ${what}`, def.drill);
      });
  }

  /**
   * FUN-01 · Acaba la partida: se puntúa y se liquida una vez (systems/ArcadeLeague.settlePlay: récord, clasificación,
   * reto, torneo y premio), el rival se entera (recuerdo, y por el móvil si tenéis los números) y el salón reacciona.
   */
  private finishArcade(w: NonNullable<typeof this.workout>, k: KickState, s: ReturnType<typeof summarize>): void {
    const { state } = this.services;
    const a = w.arcade!;
    const def = ARCADE_GAMES[a.game];
    const r = settlePlay(state.arcade, { game: a.game, mode: a.mode, rival: a.rival, day: state.day, level: a.level, summary: s });
    state.arcade = r.state;
    state.energy = Math.max(0, state.energy - Math.round(k.drill.energy * 10) / 10);
    if (r.money > 0) state.as('Premio · torneo del salón', () => { state.money = Math.round((state.money + r.money) * 100) / 100; });
    const lines = [`${def.name}${s.done < 1 ? ' (cortada)' : ''}: ${s.perfect} perfectos, ${s.good} buenos y ${s.wrong + s.missed} fallos · nivel ${a.level + 1} · ${r.score} puntos${r.personalBest ? ' · ¡récord personal!' : '.'}`];
    if (r.challenge) {
      const name = getNpc(r.challenge.npc).name;
      const { won, target } = r.challenge;
      lines.push(won ? `Superas los ${target} de ${name}. Reto ganado.` : `Te quedas a ${target - r.score} puntos de ${name}. Reto perdido: la semana que viene, otro.`);
      const minute = Math.floor(this.services.clock.minuteOfDay);
      const moment = { day: state.day, hour: Math.floor(minute / 60), minute: minute % 60 };
      const before = state.socialOf(r.challenge.npc);
      const closer = applyDelta(before, { friendship: won ? 3 : 1, attraction: 0, trust: won ? 1 : 0, romance: 0, mood: 0 });
      state.setSocialProfile(r.challenge.npc, noteSocialMemory(closer, {
        kind: 'SHARED_EVENT', ...moment, outcome: won ? 'positive' : 'neutral',
        note: won ? `le ganaste el reto de la ${def.name.toLowerCase()}` : `te ganó el reto de la ${def.name.toLowerCase()}`,
      }));
      if (before.contactExchanged) {
        const text = won ? `He visto la tabla del Nova. ${r.score}… vale, esta semana es tuya. La que viene, no.` : `${target} sigue ahí arriba 😎 La semana que viene, revancha.`;
        state.setPhone(postMessage(state.phone, r.challenge.npc, 'them', text, Math.floor(this.absMinute())), [{ npc: r.challenge.npc, text }]);
      }
    } else if (a.mode === 'challenge' && s.done < 1) lines.push('Partida cortada: el reto no cuenta.');
    if (r.tournament) {
      const { place, prize, field } = r.tournament;
      lines.push(`Torneo: ${place}.º de ${field.length} (${field.map((f) => `${f.name} ${f.score}`).join(' · ')})${prize ? ` · premio ${euros(prize)}` : ''}.`);
    } else if (a.mode === 'tournament' && s.done < 1) lines.push('Partida cortada: en el torneo no cuenta.');
    lines.push(...reactions(r, (npc) => getNpc(npc).name));
    this.persist();
    this.player.stopTraining(w.from.x, w.from.y, () => {
      this.workout = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
      this.services.dialogue.start(def.name, lines);
    });
  }

  /** Cada fotograma entrenando: el movimiento, lo que queda, y E o Esc para terminar. */
  private updateTraining(time: number): void {
    this.syncState();
    const w = this.workout;
    if (!w) return;
    // Bajando de la máquina (o yendo a ella): sólo se espera.
    if (w.releasing || !this.player.isTraining) return;
    if (w.kicks) {
      this.updateKicks(w, w.kicks, time);
      return;
    }
    const def = getStation(w.station)!;
    this.player.trainingFrame(time, def.sets ? { work: (def.sets.work[0] + def.sets.work[1]) / 2, rest: (def.sets.rest[0] + def.sets.rest[1]) / 2 } : undefined);
    const done = this.absMinute() - w.startMinute;
    const left = Math.max(0, Math.ceil(w.minutes - done));
    if (time - w.hintAt > 400) {
      w.hintAt = time;
      this.services.hint.show(`Entrenando · ${def.name} · quedan ${left} min · terminar`);
    }
    this.services.input.setContext({ action: 'Terminar', back: false, busy: false });
    this.noteClassmates(w);
    if (done >= w.minutes) this.finishWorkout(1);
    else if (this.pressedAny(['interact', 'cancel', 'cancelAlt'])) this.finishWorkout(done / w.minutes);
  }

  /** Alguna de estas teclas mantenida (teclado, táctil o el botón del panel). */
  private heldAny(...names: string[]): boolean {
    return names.some((n) => this.held(n));
  }

  /**
   * La clase de patadas, cada fotograma (systems/Taekwondo): elegir patada (1/2/3), patear con la izquierda (J) o la
   * derecha (K), acercarse o alejarse del pao en guardia (A/D o ◀ ▶), y el contacto en su instante. El panel
   * (ui/KickDrill) lo cuenta; el pao encaja el golpe cuando de verdad llega. Esc termina antes.
   */
  private updateKicks(w: NonNullable<typeof this.workout>, k: KickState, time: number): void {
    if (!k.t0) return;
    const dt = Math.max(0, Math.min(KICK_MAX_STEP, time - k.last));
    k.last = time;
    // Reloj del juego parado (pausa, mapa, una lectura): la clase espera con él.
    if (this.services.clock.isPaused) return;
    k.t += dt;
    const t = k.t;
    const { input } = this.services;
    const punches = k.drill.set === 'punches';
    // Clase de pasos: 1/2/3 eligen el paso y J/K el pie de apoyo; sin blanco ni distancia.
    const steps = k.drill.set === 'steps';
    if (!punches) {
      const order = steps ? STEP_ORDER : KICK_ORDER;
      if (this.pressedAny(['one'])) k.kick = order[0];
      if (this.pressedAny(['two'])) k.kick = order[1];
      if (this.pressedAny(['three'])) k.kick = order[2];
    }
    const kicking = k.drill.current !== null && t < k.drill.current.start + kickTotal(k.drill.current.kick);
    // En guardia se ajusta la distancia; a mitad de golpe, no: el pie de apoyo no resbala.
    const step = punches ? PUNCH_STEP : KICK_STEP;
    if (!kicking && !steps) {
      const fore = this.heldAny('kickFore', ...FORE_KEYS[k.facing]);
      const back = this.heldAny('kickBack', ...FORE_KEYS[BACK_OF[k.facing]]);
      k.offset = Math.min(step.fore, Math.max(-step.back, k.offset + ((fore ? 1 : 0) - (back ? 1 : 0)) * step.speed * dt / 1000));
    }
    // Una pulsación, un golpe (mantener no repite: JustDown). En el saco, la mano decide: jab la izquierda, directo la derecha.
    const guard = punches && this.heldAny('guard');
    for (const [key, side] of [['kickLeft', 'L'], ['kickRight', 'R']] as const) {
      if (!this.pressedAny([key])) continue;
      if (punches) k.kick = PUNCH_OF[side];
      startKick(k.drill, k.kick, side, t);
    }
    // Distancia al blanco, en tiles.
    const distance = k.base - k.offset;
    const ev = stepDrill(k.drill, t, distance, guard);
    if (ev) {
      this.services.kickDrill.say(ev.text, ev.grade === 'perfect' || ev.grade === 'good');
      if (ev.contact && k.drill.current && !steps) this.flashPad(k.pad, punches);
    }
    const cur = k.drill.current;
    const phase = cur ? kickPhase(cur.kick, t - cur.start) : null;
    const dx = Math.round(k.offset * TILE * k.axis.x);
    const dy = Math.round(k.offset * TILE * k.axis.y);
    // El baile conserva las poses de pasos o brazos de su estación mientras se puntúa la clase.
    if (steps) {
      this.player.trainingFrame(time);
    } else if (punches) {
      // Golpe: el guante de esa mano sale en la extensión y vuelve; de perfil, si es la de cerca, se estira el brazo.
      const near = k.facing === 'right' ? 'R' : k.facing === 'left' ? 'L' : null;
      const out = cur && phase === 'extend' ? cur.leg : null;
      const glove = k.drill.guardSince >= 0 ? 'B' : out ?? 'G';
      this.player.kickFrame(out && out === near ? 9 : 8, dx, dy, `fx-glove-${k.facing}-${glove}`);
    } else {
      const pose = cur && phase ? kickPose(phase === 'extend' ? (cur.kick as Kick) : 'chamber', (cur.leg === 'R') === (k.facing === 'right')) : 8;
      this.player.kickFrame(pose, dx, dy);
    }
    if (time - k.hud > 80) {
      k.hud = time;
      this.frameAcademyPanel(this.services.kickDrill.top, k.pad ? (this.player.x + (k.pad.tx + 0.5) * TILE) / 2 : this.player.x);
      this.services.kickDrill.render(k.drill, t, k.kick, distance);
    }
    // El panel lleva sus botones (también «Terminar»): el «Volver» táctil no se superpone.
    input.setContext({ action: null, back: false, busy: true });
    if (drillDone(k.drill, t)) this.finishKicks(w, k);
    else if (this.pressedAny(['cancel', 'cancelAlt'])) this.finishKicks(w, k);
  }

  /** El pao encaja el golpe un instante: se va hacia atrás y salta el polvo de la goma (world/DojangArt). */
  private flashPad(pad: KickState['pad'], bag = false): void {
    if (!pad) return;
    // El saco se mece un píxel con el golpe; el pao se echa atrás y suelta el polvo de la goma.
    const img = this.add.image(pad.tx * TILE + TILE / 2 + (bag ? 1 : 0), (pad.ty + 1) * TILE, bag ? 'prop-boxing-bag' : 'prop-kick-pad-hit').setOrigin(0.5, 1).setDepth((pad.ty + 1) * TILE + 0.5);
    this.time.delayedCall(170, () => img.destroy());
  }

  /**
   * Acaba la clase de patadas (entera o cortada con Esc): se liquida una vez lo hecho (systems/Taekwondo.applyDrill y
   * Fitness.train con lo bien hecho), se gasta la energía de las patadas dadas y la instructora dice lo que vio.
   */
  private finishKicks(w: NonNullable<typeof this.workout>, k: KickState): void {
    if (w.releasing) return;
    w.releasing = true;
    this.restoreAcademyFrame();
    this.services.kickDrill.close();
    this.services.hint.hide();
    const { state } = this.services;
    const s = summarize(k.drill);
    // FUN-01 · una partida del salón: ni forma ni técnica, sólo su puntuación.
    if (w.arcade) return this.finishArcade(w, k, s);
    const out = train(state.fitness, w.station, 'normal', s.accuracy, this.absMinute(), state.day, state.energy);
    if (s.done >= 1) this.relieveSport();
    if (k.drill.set === 'punches') {
      // El saco (Doble Guardia): técnica de boxeo, forma y energía de los golpes dados; sin cinturones.
      state.fitness = out.next;
      state.energy = Math.max(0, state.energy - Math.round(k.drill.energy * 10) / 10);
      this.persist();
      const coachName = getAcademy('boxing')?.instructor ?? 'La entrenadora';
      const lines = [
        `Saco${s.done < 1 ? ' (cortado)' : ''}: ${s.perfect} limpios, ${s.good} buenos, ${s.wrong} con la mano o el golpe equivocado y ${s.missed} sin dar (${Math.round(s.accuracy * 100)}%).`,
        ...coachLines(k.drill, s, coachName),
        summary(out.next),
      ];
      this.player.kickFrame(8, 0);
      this.player.stopTraining(w.from.x, w.from.y, () => {
        this.workout = null;
        this.services.input.setContext({ action: null, back: false, busy: false });
        this.services.dialogue.start(STATIONS[w.station].name, lines);
      });
      return;
    }
    if (k.drill.set === 'steps') {
      // La clase de pasos (academia de baile): técnica de baile, forma y energía de los pasos; sin cinturones.
      state.fitness = out.next;
      state.energy = Math.max(0, state.energy - Math.round(k.drill.energy * 10) / 10);
      this.persist();
      const coachName = getAcademy('dance')?.instructor ?? 'La instructora';
      const lines = [
        `Clase de pasos${s.done < 1 ? ' (cortada)' : ''}: ${s.perfect} perfectos, ${s.good} buenos y ${s.wrong + s.missed} fallos (${Math.round(s.accuracy * 100)}%).`,
        ...coachLines(k.drill, s, coachName),
        summary(out.next),
      ];
      this.player.stopTraining(w.from.x, w.from.y, () => {
        this.workout = null;
        this.services.input.setContext({ action: null, back: false, busy: false });
        this.services.dialogue.start(STATIONS[w.station].name, lines);
      });
      return;
    }
    const technique = out.next.skills?.taekwondo ?? 0;
    const slot = state.fitness.academies?.taekwondo?.paid ?? -1;
    const p = applyDrill(state.fitness.taekwondo ?? START_TKD, k.drill, slot, state.day, technique);
    state.fitness = { ...out.next, taekwondo: p.next };
    state.energy = Math.max(0, state.energy - Math.round(k.drill.energy * 10) / 10);
    this.persist();
    const coach = getAcademy('taekwondo')?.instructor ?? 'La instructora';
    const lines = [
      `${k.drill.exam ? 'Examen' : 'Clase'} de patadas${s.done < 1 ? ' (cortada)' : ''}: ${s.perfect} limpias, ${s.good} buenas, ${s.wrong} con la pierna o la patada equivocada y ${s.missed} sin dar (${Math.round(s.accuracy * 100)}%).`,
      ...coachLines(k.drill, s, coach),
      `Técnica ${technique.toFixed(1)} · coordinación ${p.next.coordination.toFixed(1)} · flexibilidad ${p.next.flexibility.toFixed(1)} · equilibrio ${p.next.balance.toFixed(1)} · cinturón ${BELTS[p.next.belt].name} · ${p.next.attended} clases${p.counted ? ' (+1)' : ''}.`,
    ];
    if (p.promoted) lines.push(`${coach} te ata el cinturón ${p.promoted.name}. Aprobado.`);
    else if (k.drill.exam) lines.push(`Examen no superado: hace falta un ${EXAM_PASS * 100}% y has hecho un ${Math.round(s.accuracy * 100)}%.`);
    this.player.kickFrame(8, 0);
    this.player.stopTraining(w.from.x, w.from.y, () => {
      this.workout = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
      this.services.dialogue.start(STATIONS[w.station].name, lines);
    });
  }

  /** Acaba la sesión (entera o cortada): se aplica lo hecho, baja de la máquina y suelta el puesto. */
  private finishWorkout(fraction: number): void {
    const w = this.workout;
    if (!w || w.releasing) return;
    w.releasing = true;
    const lines = this.applyWorkout(w, fraction);
    this.services.hint.hide();
    this.player.stopTraining(w.from.x, w.from.y, () => {
      // De pie otra vez: el puesto vuelve a ser de todos.
      this.workout = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
      this.services.dialogue.start(STATIONS[w.station].name, lines);
    });
  }

  /**
   * Compañeros de clase (systems/Social): quien entrena en un puesto de esta misma academia mientras dura la clase,
   * aunque llegue tarde o se vaya antes (se anota en la clase, Workout.mates). Sólo personajes con nombre y voz.
   */
  private noteClassmates(w: NonNullable<typeof this.workout>): void {
    const academy = getStation(w.station)?.training?.academy;
    if (!academy) return;
    const here = this.services.state.locationId;
    const loc = getLocation(here);
    for (const c of this.characters) {
      const at = c.now;
      const use = at && at.location === here && !at.inside && !at.moving ? loc.points?.[at.stop.point]?.use : undefined;
      if (use && getStation(use)?.training?.academy === academy && NAMED_VOICES[c.def.npc]) w.mates.add(c.def.npc);
    }
  }

  /**
   * Al terminar la clase, con quien la ha compartido: cuenta como encuentro y, una vez al día por persona, suma un poco
   * de amistad, como una charla corta. Devuelve lo que se dice de cada uno.
   */
  private classmates(w: NonNullable<typeof this.workout>): string[] {
    this.noteClassmates(w);
    const { state } = this.services;
    const out: string[] = [];
    for (const c of this.characters) {
      if (!w.mates.has(c.def.npc)) continue;
      const before = state.socialOf(c.def.npc);
      const fresh = before.lastInteraction?.day !== state.day;
      const met = noteSocialEncounter(fresh ? applyDelta(before, { friendship: 2, attraction: 0, trust: 1, romance: 0, mood: 2 }) : before, { day: state.day, hour: state.hour, minute: state.minute });
      state.setSocialProfile(c.def.npc, met);
      out.push(fresh ? `${c.sprite.def.name} ha entrenado a tu lado: «Buena clase. ¿Repetimos la semana que viene?»` : `${c.sprite.def.name} también estaba en clase.`);
    }
    return out;
  }

  /** Lo que deja lo entrenado hasta ahora: forma física y energía (se guarda). Devuelve lo que se le dice al jugador. */
  private applyWorkout(w: NonNullable<typeof this.workout>, fraction: number): string[] {
    const { state } = this.services;
    const out = train(state.fitness, w.station, w.intensity, Math.min(1, Math.max(0, fraction)), this.absMinute(), state.day, state.energy);
    state.fitness = out.next;
    state.energy = state.energy - out.energy;
    if (fraction >= 0.99) this.relieveSport();
    const mates = fraction >= 0.5 ? this.classmates(w) : [];
    this.persist();
    if (fraction < 0.25) return ['Lo dejas por hoy.'];
    const lead = fraction >= 0.99 ? 'Sesión terminada.' : 'Lo dejas a medias.';
    if (mates.length) return [`${lead} ${afterLine(out.delta, w.station)}`, ...mates, summary(out.next)];
    return [`${lead} ${afterLine(out.delta, w.station)}`, summary(out.next)];
  }

  /**
   * FUN-03 · Antes de una ronda de competición: con mucho cansancio no te apuntan (Fitness.fatigue, systems/SportsLeague)
   * y el concurso se paga al empezar (una ronda cortada no cuenta y no devuelve). Un rato libre (sin `round`), nada.
   */
  private chargeRound(round?: SportRound): boolean {
    if (!round) return true;
    const { state, dialogue } = this.services;
    const title = SPORTS[round.sport].name;
    // La salud, antes de cobrar (HEALTH-01): sin fuerzas no se empieza, y la inscripción no se pierde.
    const weak = state.exerciseBlocker();
    if (weak) { dialogue.start(title, [weak]); return false; }
    const tired = fatigueBlocker(settle(state.fitness, this.absMinute()).fatigue);
    if (tired) { dialogue.start(title, [tired]); return false; }
    if (round.mode !== 'contest') return true;
    const fee = DIVISIONS[round.division ?? 'abierta'].fee;
    if (state.money < fee) { dialogue.start(title, [`No te llega para la inscripción: ${euros(fee)}.`]); return false; }
    state.as(`Inscripción · ${SPORTS[round.sport].contest.title}`, () => { state.money = Math.round((state.money - fee) * 100) / 100; });
    this.persist();
    return true;
  }

  /**
   * FUN-03 · Liquida una ronda una vez (systems/SportsLeague.settleRound): mejor marca, reto (relación y recuerdo con
   * el rival, y un mensaje si tenéis los números), concurso (premio moderado y, si lo ganas, reputación en el barrio) y
   * el cansancio que deja (Fitness.fatigue, que baja con las horas). Devuelve lo que se cuenta.
   */
  private settleRound(round: SportRound, made: number, attempts: number, spotBase?: number): string[] {
    const { state } = this.services;
    const def = SPORTS[round.sport];
    const r = settleSportRound(state.sports, { ...round, day: state.day, made, attempts, ...(spotBase === undefined ? {} : { spotBase }) });
    state.sports = r.state;
    const at = this.absMinute();
    const f = settle(state.fitness, at);
    if (r.fatigue) state.fitness = { ...f, fatigue: Math.min(100, f.fatigue + r.fatigue) };
    if (r.money > 0) state.as(`Premio · ${def.contest.title}`, () => { state.money = Math.round((state.money + r.money) * 100) / 100; });
    const lines = [`${def.name}: ${made} de ${attempts}${r.personalBest ? ' · ¡tu mejor ronda!' : '.'}`];
    if (r.challenge) {
      const name = getNpc(r.challenge.npc).name;
      const { won, theirs, record } = r.challenge;
      lines.push(won ? `${name} hizo ${theirs}. Reto ganado (vais ${record.won}–${record.lost}).` : `${name} hizo ${theirs}. Reto perdido (vais ${record.won}–${record.lost}); la semana que viene, revancha.`);
      const minute = Math.floor(this.services.clock.minuteOfDay);
      const moment = { day: state.day, hour: Math.floor(minute / 60), minute: minute % 60 };
      const before = state.socialOf(r.challenge.npc);
      const closer = applyDelta(before, { friendship: won ? 2 : 1, attraction: 0, trust: 1, romance: 0, mood: 0 });
      state.setSocialProfile(r.challenge.npc, noteSocialMemory(closer, {
        kind: 'SHARED_EVENT', ...moment, outcome: won ? 'positive' : 'neutral',
        note: won ? `le ganaste el reto de ${def.name.toLowerCase()} (${made}–${theirs})` : `te ganó el reto de ${def.name.toLowerCase()} (${theirs}–${made})`,
      }));
      if (before.contactExchanged) {
        const text = won ? `${made} a ${theirs}… vale, hoy eras tú. Pero entreno y vuelvo.` : `${theirs} a ${made} 😎 Cuando quieras, la revancha.`;
        state.setPhone(postMessage(state.phone, r.challenge.npc, 'them', text, Math.floor(at)), [{ npc: r.challenge.npc, text }]);
      }
    } else if (round.mode === 'challenge') lines.push('Ronda sin terminar: el reto no cuenta.');
    if (r.contest) {
      const { place, prize, field, title } = r.contest;
      lines.push(`${def.contest.title}: ${place}.º de ${field.length} (${field.map((x) => `${x.npc ? getNpc(x.npc).name : x.name} ${x.score}`).join(' · ')})${prize ? ` · premio ${euros(prize)}` : ''}.`);
      if (title) {
        state.addReputation(reputationZone(state.locationId), REPUTATION_TRIGGERS['contest-won'].delta, `contest:${round.sport}:${Math.floor((state.day - 1) / 7)}`);
        lines.push('La gente que miraba aplaude; esta semana el nombre de la pizarra es el tuyo.');
      }
    } else if (round.mode === 'contest') lines.push('Ronda sin terminar: en el concurso no cuenta.');
    if (r.fatigue) lines.push('Te deja cansancio en las piernas: descansa antes de la próxima.');
    this.persist();
    return lines;
  }

  /**
   * FUN-09 · El visor de la cámara: un marco 3:2 sobre lo que se ve, que se mueve con las flechas (o el joystick) sin
   * mover al jugador; E (o el botón de acción) dispara y Esc lo cierra. Andando y sin nada entre manos.
   */
  private openViewfinder(): void {
    const { state, dialogue, phone } = this.services;
    phone.close();
    if (this.viewfinder) return;
    if (this.court || this.pitch || this.workout || this.player.isSeating || this.player.isBusyTraining) {
      dialogue.start('Cámara', ['Ahora tienes las manos ocupadas.']);
      return;
    }
    if (state.ride.phase !== 'ON_FOOT') {
      dialogue.start('Cámara', ['Bájate antes: así sólo saldría movida.']);
      return;
    }
    this.player.halt();
    const view = this.cameras.main.worldView;
    const w = Math.round(Math.min(8 * TILE, view.width * 0.8));
    const h = Math.round(Math.min(w / 1.5, view.height * 0.7));
    const g = this.add.graphics().setDepth(LAYER.overhead + 1);
    this.viewfinder = { g, cx: this.player.x, cy: this.player.y - TILE, w, h, hintAt: 0, shooting: false };
    this.prompt.setVisible(false);
  }

  private closeViewfinder(): void {
    this.viewfinder?.g.destroy();
    this.viewfinder = null;
    this.services.hint.hide();
    this.services.input.setContext({ action: null, back: false, busy: false });
  }

  private updateViewfinder(time: number, delta: number): void {
    const v = this.viewfinder!;
    if (v.shooting) return;
    this.services.input.setContext({ action: 'Disparar', back: true, busy: false });
    if (this.pressedAny(['cancel', 'cancelAlt'])) return this.closeViewfinder();
    const dx = (this.held('right') || this.held('rightAlt') ? 1 : 0) - (this.held('left') || this.held('leftAlt') ? 1 : 0);
    const dy = (this.held('down') || this.held('downAlt') ? 1 : 0) - (this.held('up') || this.held('upAlt') ? 1 : 0);
    const view = this.cameras.main.worldView;
    const step = 0.16 * delta;
    v.cx = Phaser.Math.Clamp(v.cx + dx * step, view.x + v.w / 2, view.right - v.w / 2);
    v.cy = Phaser.Math.Clamp(v.cy + dy * step, view.y + v.h / 2, view.bottom - v.h / 2);
    const x = v.cx - v.w / 2;
    const y = v.cy - v.h / 2;
    // El marco: esquinas y la cruz del centro, en claro con sombra, sin tapar lo que se encuadra.
    const g = v.g.clear();
    const c = 10;
    for (const [color, o] of [[0x10141c, 1], [0xf2ecdc, 0]] as const) {
      g.lineStyle(2, color, 0.9);
      g.strokeRect(x + o, y + o, c, 0).strokeRect(x + o, y + o, 0, c);
      g.strokeRect(x + v.w - c + o, y + o, c, 0).strokeRect(x + v.w + o, y + o, 0, c);
      g.strokeRect(x + o, y + v.h + o, c, 0).strokeRect(x + o, y + v.h - c + o, 0, c);
      g.strokeRect(x + v.w - c + o, y + v.h + o, c, 0).strokeRect(x + v.w + o, y + v.h - c + o, 0, c);
      g.strokeRect(v.cx - 3 + o, v.cy + o, 6, 0).strokeRect(v.cx + o, v.cy - 3 + o, 0, 6);
    }
    if (time - v.hintAt > 200) {
      v.hintAt = time;
      const ctx = this.frameContext(v);
      const sees = subjectsOf(ctx);
      this.services.hint.show(`Cámara · ${sees.length ? sees.slice(0, 3).join(', ') : 'la calle'} · flechas encuadran · E dispara · Esc cerrar`);
    }
    if (this.pressedAny(['interact'])) this.shoot(v);
  }

  /** FUN-09 · Lo que hay en el marco ahora: edificios, sitios con nombre, gente con nombre y algo que esté pasando. */
  private frameContext(v: NonNullable<typeof this.viewfinder>): FrameContext {
    const { state } = this.services;
    const loc = getLocation(state.locationId);
    const r = new Phaser.Geom.Rectangle(v.cx - v.w / 2, v.cy - v.h / 2, v.w, v.h);
    const inTiles = (tx: number, ty: number, w = 1, h = 1): boolean => Phaser.Geom.Rectangle.Overlaps(r, new Phaser.Geom.Rectangle(tx * TILE, ty * TILE, w * TILE, h * TILE));
    const buildings = (loc.buildings ?? []).filter((b) => b.front && inTiles(b.tx, b.ty, b.w, b.h)).map((b) => b.name);
    const landmarks = [...new Set(loc.props.filter((p) => LANDMARKS[p.kind] && inTiles(p.tx, p.ty, PROPS[p.kind].tilesWide ?? 1, PROPS[p.kind].tilesHigh)).map((p) => LANDMARKS[p.kind]!))];
    const people = [...new Set([
      ...this.characters.filter((c) => c.sprite.visible && r.contains(c.sprite.x, c.sprite.y)).map((c) => getNpc(c.def.npc).name),
      ...this.interactables.flatMap((i) => (i.kind === 'npc' && i.sprite.visible && r.contains(i.sprite.x, i.sprite.y) ? [i.def.name] : [])),
    ])];
    const at = { tx: Math.floor(v.cx / TILE), ty: Math.floor(v.cy / TILE) };
    const event = this.streetEvents.find((e) => e.noticedFrom(at))?.def.name
      ?? this.emergencies.find((e) => e.noticedFrom(at))?.def.name
      ?? this.protests.find((p) => p.closing)?.def.name;
    const hour = state.hour + state.minute / 60;
    const district = LOCATION_DISTRICT[state.locationId];
    const outdoor = !!district && !state.locationId.endsWith('-station');
    return { buildings, landmarks, people, ...(event ? { event } : {}), hour, outdoor, rain: isRainy(weatherAt(state.day, hour).sky) };
  }

  /** FUN-09 · Disparar: la miniatura del marco (pequeña, JPEG), su contexto y los retos; un minuto de reloj. */
  private shoot(v: NonNullable<typeof this.viewfinder>): void {
    const { state, dialogue, clock } = this.services;
    v.shooting = true;
    const ctx = this.frameContext(v);
    const cam = this.cameras.main;
    const sx = Math.round((v.cx - v.w / 2 - cam.worldView.x) * cam.zoom + cam.x);
    const sy = Math.round((v.cy - v.h / 2 - cam.worldView.y) * cam.zoom + cam.y);
    v.g.setVisible(false);
    const done = (thumb?: string): void => {
      const minute = Math.floor(clock.minuteOfDay);
      const inv = state.wallet.inventory;
      const camera: CameraKind = (inv['rastro-camera-slr'] ?? 0) > 0 || hasCamera(state.study) ? 'réflex' : (inv['rastro-camera'] ?? 0) > 0 ? 'compacta' : 'móvil';
      const loc = getLocation(state.locationId);
      const r = addPhoto(state.photos, {
        day: state.day, minute, location: loc.id, ...(LOCATION_DISTRICT[loc.id] ? { district: LOCATION_DISTRICT[loc.id] } : {}),
        place: loc.name, weather: weatherLabel(weatherAt(state.day, minute / 60)), camera, context: ctx, ...(thumb ? { thumb } : {}),
      });
      this.closeViewfinder();
      if (!r.ok) return dialogue.start('Cámara', [r.message]);
      state.photos = r.state;
      clock.advanceMinutes(1);
      const lines = [`Clic. ${caption(r.photo!, formatDate)}.`];
      if (r.completed.length) {
        // Reconocimiento: el reto queda en el diario, se nota en el ánimo y se aprende algo de fotografía (systems/Study).
        const names = r.completed.map((id) => CHALLENGES.find((c) => c.id === id)!.name);
        lines.push(`Reto cumplido: ${names.join(', ')}.`);
        const study = state.study;
        const k = study.skills.foto ?? 0;
        state.setStudy({ ...study, skills: { ...study.skills, foto: Math.min(100, k + SKILL_PER_CHALLENGE * r.completed.length) } });
        state.addMood(2 * r.completed.length, `foto:${r.completed.join(',')}`);
        state.noteDiaryEntries(r.completed.map((id) => ({ id: `foto:${id}`, type: 'photo' as const, at: this.absMinute(), title: `Reto de fotografía: ${CHALLENGES.find((c) => c.id === id)!.name}`, npcs: [], place: loc.id })));
        if (Object.keys(r.state.done).length === CHALLENGES.length) lines.push('Los cinco retos: ya tienes ojo. Un curso de fotografía o un encargo te sacarían partido.');
      }
      this.persist();
      dialogue.start('Cámara', lines);
    };
    try {
      // Phaser copia esa zona de la pantalla en el siguiente render (sin el marco, ya oculto).
      this.game.renderer.snapshotArea(sx, sy, Math.round(v.w * cam.zoom), Math.round(v.h * cam.zoom), (img) => {
        done(img instanceof HTMLImageElement ? thumbnailOf(img) : undefined);
      });
    } catch (error) {
      console.error('[cámara] sin miniatura:', error);
      done();
    }
  }

  /** Delante de una canasta: libre, se empieza a tirar; ocupada o sin fuerzas, se dice. */
  private openCourt(target: Extract<Interactable, { kind: 'court' }>): void {
    this.player.halt();
    if (this.court || this.workout) return;
    if (this.stationBusy(target.point)) {
      this.services.dialogue.start('Canasta', ['Hay alguien tirando ahí. Espera o prueba otro sitio.']);
      return;
    }
    if (this.services.state.energy < SHOOTING.minEnergy) {
      this.services.dialogue.start('Canasta', ['No tienes fuerzas ni para levantar el balón. Descansa un rato.']);
      return;
    }
    // LIFE-02: con hambre < 15 no se empieza a hacer ejercicio (como el gimnasio y las academias).
    if (this.services.state.hunger < MIN_HUNGER_TO_TRAIN) {
      this.services.dialogue.start('Canasta', [HUNGRY_TO_TRAIN]);
      return;
    }
    // FUN-03 · antes de tirar: un rato libre, un reto a alguien del barrio o el concurso del domingo.
    this.menus.openSports('basket', (round) => this.beginCourt(target, round), target.spot.base);
  }

  private beginCourt(target: Extract<Interactable, { kind: 'court' }>, round?: SportRound): void {
    if (this.court || this.workout || !this.chargeRound(round)) return;
    try {
      this.startCourt(target, round);
    } catch (error) {
      // Sin balón o sin dibujo, un error claro y fuera: nunca se cae a un entrenamiento cualquiera.
      console.error('[basket] no se puede empezar:', error);
      this.destroyCourt();
      this.services.dialogue.start('Canasta', ['No se encuentra el balón.']);
    }
  }

  /** Reserva el sitio, va a él mirando a la canasta y crea lo que se ve: el balón, el medidor y la red. */
  private startCourt(target: Extract<Interactable, { kind: 'court' }>, round?: SportRound): void {
    if (!this.textures.exists('fx-ball')) throw new Error('falta el dibujo del balón (fx-ball)');
    // HEALTH-01: en crítico o inconsciente tampoco se tira a canasta.
    const weak = this.services.state.exerciseBlocker();
    if (weak) {
      this.services.dialogue.start('Canasta', [weak]);
      return;
    }
    const p = getLocation(this.services.state.locationId).points![target.point];
    const feet = { x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE };
    const hx = target.spot.hoop.tx * TILE + TILE / 2;
    const hy = (target.spot.hoop.ty + 1) * TILE;
    // El aro está a unos 22 px del suelo de su pie (world/PropArt, drawHoop); las manos, a la altura del pecho.
    const geo: Geometry = { hands: { x: feet.x + 3, y: feet.y - 13 }, rim: { x: hx, y: hy - 22 }, floor: { x: hx, y: hy }, feet };
    // FUN-03 · la forma física de verdad (systems/SportsLeague.playerSkill): ayuda un poco a meter, no gana sola.
    const session = new ShootingSession(target.spot, geo, Math.random, playerSkill(settle(this.services.state.fitness, this.absMinute())));
    const ball = this.add.image(geo.hands.x, geo.hands.y, 'fx-ball').setOrigin(0.5, 0.5).setVisible(false);
    const meter = this.add.graphics().setDepth(LAYER.overhead);
    const net = this.add.graphics().setDepth(hy + 0.3).setVisible(false);
    net.lineStyle(1, 0xe8eef2, 1);
    net.lineBetween(-4, 0, -2, 6).lineBetween(4, 0, 2, 6).lineBetween(-2, 6, 2, 6).lineBetween(-4, 0, 4, 0);
    net.setPosition(hx, hy - 22);
    this.court = { point: target.point, spot: target.spot, session, geo, from: { x: this.player.x, y: this.player.y }, ball, meter, net, releasing: false, needRelease: true, cue: null, hintAt: 0, ...(round ? { round } : {}) };
    this.placeCharacters(0);
    this.prompt.setVisible(false);
    this.player.startTraining(feet.x, feet.y, 'up', 'basket', false, false);
  }

  /** Cada fotograma tirando: el medidor, el balón, el jugador y lo que pasa con cada tiro. Esc o «volver», para acabar. */
  private updateCourt(time: number, delta: number): void {
    this.syncState();
    const c = this.court;
    if (!c || c.releasing || !this.player.isTraining) return;
    this.services.input.setContext({ action: 'Tirar', back: true, busy: false });
    if (this.pressedAny(['cancel', 'cancelAlt'])) {
      this.finishCourt();
      return;
    }
    let down = this.held('interact');
    if (c.needRelease) {
      if (down) down = false;
      else c.needRelease = false;
    }
    for (const event of c.session.update(delta, down)) {
      if (event.type === 'release') {
        this.services.state.energy = Math.max(0, this.services.state.energy - SHOOTING.energyPerShot);
        this.services.clock.advanceMinutes(SHOOTING.minutesPerShot);
      } else if (event.type === 'result') {
        c.cue = { text: shotCue(event.shot), until: time + 1_600 };
        if (event.shot.made) this.swayNet(c.net);
        this.persist();
        // FUN-03 · una ronda de competición acaba sola en el último tiro.
        if (c.round && c.session.attempts >= SPORTS.basket.shots) {
          this.finishCourt();
          return;
        }
      }
    }
    const pose = c.session.pose();
    this.player.courtFrame(pose.pose, pose.lift);
    this.drawBall(c, c.session.ball());
    this.drawMeter(c);
    if (time - c.hintAt > 150) {
      c.hintAt = time;
      const tally = c.round ? `${roundLabel(c.round)} · ${c.session.makes}/${c.session.attempts} de ${SPORTS.basket.shots}` : `${c.session.makes}/${c.session.attempts}`;
      const live = c.cue && c.cue.until > time ? c.cue.text : c.session.phase === 'charging' ? 'Suelta en la franja verde' : 'Mantén E para cargar y suéltalo para tirar';
      this.services.hint.show(`Canasta · ${c.spot.label} · ${tally} · ${live} · Esc terminar`);
    }
    // Sin fuerzas, se acabó por hoy.
    if (c.session.phase === 'ready' && this.services.state.energy < SHOOTING.minEnergy) this.finishCourt();
  }

  private drawBall(c: NonNullable<typeof this.court>, b: BallState | null): void {
    if (!b) {
      c.ball.setVisible(false);
      return;
    }
    const hoopY = c.geo.floor.y;
    // Por delante del jugador y del aro, salvo cuando pasa por detrás del tablero o rueda por el suelo.
    const depth = b.layer === 'behind' ? hoopY - 1 : b.layer === 'floor' ? Math.max(b.y + 2, c.geo.feet.y + 0.5) : 4_000 - 1;
    c.ball.setPosition(b.x, b.y).setScale(b.scale).setDepth(depth).setVisible(true);
  }

  /** El medidor sobre la cabeza: la franja buena de este sitio y lo que se ha cargado. */
  private drawMeter(c: NonNullable<typeof this.court>): void {
    const g = c.meter.clear();
    const { phase, power } = c.session;
    if (phase === 'flight' || phase === 'done') return;
    const w = 28;
    const x = this.player.x - w / 2;
    const y = this.player.y - 40;
    const good = SHOOTING.window * 0.4;
    g.fillStyle(0x10141c, 0.85).fillRect(x - 1, y - 1, w + 2, 6);
    g.fillStyle(0x4fae6a, 1).fillRect(x + Math.max(0, (c.spot.ideal - good) * w), y, Math.min(w, 2 * good * w), 4);
    g.fillStyle(0xf2ecdc, 1).fillRect(x, y + 1, power * w, 2);
    g.fillStyle(0xe05a47, 1).fillRect(x + power * w, y - 1, 1, 6);
  }

  /** La red se mece un momento cuando entra. */
  private swayNet(net: Phaser.GameObjects.Graphics): void {
    this.tweens.killTweensOf(net);
    net.setVisible(true).setScale(1, 1);
    this.tweens.add({ targets: net, scaleY: 1.5, scaleX: 0.85, duration: 110, yoyo: true, repeat: 1, onComplete: () => net.setVisible(false) });
  }

  /** Acaba la sesión: el balón y el medidor se van, el jugador vuelve a donde estaba y el sitio queda libre. */
  private finishCourt(): void {
    const c = this.court;
    if (!c || c.releasing) return;
    c.releasing = true;
    const { makes, attempts } = c.session;
    c.session.cancel();
    this.destroyCourt(true);
    this.services.hint.hide();
    // FUN-03 · un reto o un concurso se liquida aquí, una vez (c.releasing ya cierra la puerta a otra llamada).
    const lines = c.round && attempts > 0 ? this.settleRound(c.round, makes, attempts, c.spot.base) : null;
    this.persist();
    this.player.stopTraining(c.from.x, c.from.y, () => {
      this.court = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
      if (lines) this.services.dialogue.start('Canasta', lines);
      else if (attempts > 0) this.services.dialogue.start('Canasta', [`Has metido ${makes} de ${attempts}.`, makes * 2 >= attempts ? 'No está mal para un rato en la pista.' : 'Mañana saldrá mejor.']);
    });
  }

  /** Quita lo que se ve de la sesión; con `keep`, deja el registro (el jugador aún está volviendo). */
  private destroyCourt(keep = false): void {
    const c = this.court;
    if (!c) return;
    this.tweens.killTweensOf(c.net);
    c.ball.destroy();
    c.meter.destroy();
    c.net.destroy();
    if (!keep) this.court = null;
  }

  // ------------------------------------------------------------------ penaltis (systems/Futsal)

  /** Si ahora se juega en esa portería: el día de la semana y la hora del reloj del juego. */
  private pitchIsOpen(p: Pitch): boolean {
    return pitchOpen(p, this.services.state.day, this.services.clock.minuteOfDay / 60);
  }

  /**
   * CA-05b · el partido de liga de tu equipo que toca ahora aquí: la liga del sitio (LEAGUES), tu inscripción y
   * playerFixture (en su ventana, no aplazado ni suspendido, no jugado aún). Si no, undefined.
   */
  private leagueMatchHere(): LeagueMatch | undefined {
    const state = this.services.state;
    const def = LEAGUES[state.locationId];
    const ls = def ? state.league : undefined;
    if (!def || !ls) return undefined;
    const fixture = playerFixture(def, ls.team, (state.day - 1) * 1440 + this.services.clock.minuteOfDay, ls.played);
    return fixture && { def, fixture, team: ls.team, rival: fixture.home === ls.team ? fixture.away : fixture.home };
  }

  /** Delante de la portería: fuera de horario se dice cuándo; ocupada o sin fuerzas, también; si no, empieza la tanda (o el partido de liga). */
  private openPitch(target: Extract<Interactable, { kind: 'pitch' }>): void {
    this.player.halt();
    if (this.pitch || this.court || this.workout) return;
    const league = this.leagueMatchHere();
    if (!league && !this.pitchIsOpen(target.pitch)) {
      this.services.dialogue.start('Portería', ['Los sábados de 10 a 13 bajan los del barrio a tirar penaltis. Ahora no hay nadie en la portería.']);
      return;
    }
    if (this.stationBusy(target.point)) {
      this.services.dialogue.start('Portería', ['Hay alguien tirando ahí. Espera un momento.']);
      return;
    }
    if (this.services.state.energy < FUTSAL.minEnergy) {
      this.services.dialogue.start('Portería', ['No tienes fuerzas ni para chutar. Descansa un rato.']);
      return;
    }
    if (this.services.state.hunger < MIN_HUNGER_TO_TRAIN) {
      this.services.dialogue.start('Portería', [HUNGRY_TO_TRAIN]);
      return;
    }
    // Un partido de liga se juega tal cual; la tanda del sábado, antes, FUN-03: libre, reto o concurso.
    if (league) this.beginPitch(target, league);
    else this.menus.openSports('penaltis', (round) => this.beginPitch(target, undefined, round));
  }

  private beginPitch(target: Extract<Interactable, { kind: 'pitch' }>, league?: LeagueMatch, round?: SportRound): void {
    if (this.pitch || this.court || this.workout || !this.chargeRound(round)) return;
    try {
      this.startPitch(target, league, round);
    } catch (error) {
      console.error('[futsal] no se puede empezar:', error);
      this.destroyPitch();
      this.services.dialogue.start('Portería', ['No se encuentra el balón.']);
    }
  }

  /** Reserva el sitio, va a él mirando a la portería y crea lo que se ve: el balón, el portero, el medidor y el marcador. */
  private startPitch(target: Extract<Interactable, { kind: 'pitch' }>, league?: LeagueMatch, round?: SportRound): void {
    if (!this.textures.exists('fx-ball')) throw new Error('falta el dibujo del balón (fx-ball)');
    // HEALTH-01: en crítico o inconsciente tampoco se tiran penaltis.
    const weak = this.services.state.exerciseBlocker();
    if (weak) {
      this.services.dialogue.start('Portería', [weak]);
      return;
    }
    const p = getLocation(this.services.state.locationId).points![target.point];
    const feet = { x: p.tx * TILE + TILE / 2, y: p.ty * TILE + TILE };
    const g = target.pitch.goal;
    // La boca de la portería (world/PropArt, drawFutsalGoal): los palos en x = 2 del tile, de 20 px de fondo,
    // con su centro a 12 px del pie del tile base.
    const geo = { feet, goalCenter: { x: g.tx * TILE + 2, y: (g.ty + 1) * TILE - 12 }, goalHalfHeight: 10 };
    // FUN-03 · la forma física de verdad (systems/SportsLeague.playerSkill): ayuda un poco, no gana sola.
    const session = new PenaltySession(geo, Math.random, league ? MATCH_SHOTS : FUTSAL.shots, playerSkill(settle(this.services.state.fitness, this.absMinute())));
    const look = PASSENGER_LOOKS[0].id;
    showPerson(null, look);
    const keeper = this.add.image(geo.goalCenter.x - 4, session.keeperY(), personTexture(look), personFrame(look, 'left')).setOrigin(0.5, 1);
    const ball = this.add.image(feet.x, feet.y, 'fx-ball').setOrigin(0.5, 1).setVisible(false);
    const meter = this.add.graphics().setDepth(LAYER.overhead);
    const score = this.add.text(geo.goalCenter.x, geo.goalCenter.y - 34, '', { fontFamily: 'monospace', fontSize: '8px', color: '#f2ecdc', backgroundColor: '#10141cd9', padding: { x: 2, y: 1 } })
      .setOrigin(0.5, 1).setDepth(LAYER.overhead).setResolution(4);
    this.pitch = { point: target.point, def: target.pitch, session, from: { x: this.player.x, y: this.player.y }, ball, keeper, look, meter, score, releasing: false, needRelease: true, saved: false, cue: null, hintAt: 0, league: league ? { ...league, against: 0 } : null, ...(round ? { round } : {}) };
    this.placeCharacters(0);
    this.prompt.setVisible(false);
    this.player.startTraining(feet.x, feet.y, 'right', 'basket', false, false);
  }

  /** Cada fotograma de la tanda: apuntar, cargar, chutar, el portero, el balón y el marcador. Esc, para acabar. */
  private updatePitch(time: number, delta: number): void {
    this.syncState();
    const c = this.pitch;
    if (!c || c.releasing || !this.player.isTraining) return;
    this.services.input.setContext({ action: 'Chutar', back: true, busy: false });
    if (this.pressedAny(['cancel', 'cancelAlt'])) {
      this.finishPitch();
      return;
    }
    let down = this.held('interact');
    if (c.needRelease) {
      if (down) down = false;
      else c.needRelease = false;
    }
    const aim = this.held('up') || this.held('upAlt') ? -1 : this.held('down') || this.held('downAlt') ? 1 : 0;
    for (const event of c.session.update(delta, { aim, down })) {
      if (event.type === 'release') {
        this.services.state.energy = Math.max(0, this.services.state.energy - FUTSAL.energyPerShot);
        this.services.clock.advanceMinutes(FUTSAL.minutesPerShot);
      } else if (event.type === 'result') {
        // En liga, el rival responde a cada tiro tuyo con su secuencia determinista (rivalGoals por prefijos).
        let text = kickCue(event.kick);
        if (c.league) {
          const against = rivalGoals(c.league.def, c.league.fixture, c.session.taken);
          if (against > c.league.against) text += ` · Gol de ${c.league.rival}`;
          c.league.against = against;
        }
        c.cue = { text, until: time + 1_400 };
      } else if (event.type === 'over') {
        this.finishPitch();
        return;
      }
    }
    const { session } = c;
    this.player.courtFrame(session.phase === 'charging' ? 3 : 0, 0);
    const b = session.ball();
    if (b) c.ball.setPosition(b.x, b.y).setDepth(b.y + 1).setVisible(true);
    else c.ball.setVisible(false);
    const ky = session.keeperY();
    c.keeper.setTexture(personTexture(c.look), personFrame(c.look, 'left')).setY(ky).setDepth(ky);
    this.drawPitchMeter(c);
    const lg = c.league;
    // En liga: el tiro en curso (el que vuela, o el siguiente mientras se apunta) y su tiempo.
    const shot = Math.min(session.shots, session.taken + (session.phase === 'flight' ? 0 : 1));
    const half = shot <= HALF_SHOTS ? 'Primer tiempo' : 'Segundo tiempo';
    c.score.setText(lg ? `${half} · Tiro ${shot} de ${session.shots}\n${lg.team} ${session.goals} – ${lg.against} ${lg.rival}` : `${session.goals} / ${session.taken} · de ${session.shots}`);
    if (time - c.hintAt > 150) {
      c.hintAt = time;
      const live = c.cue && c.cue.until > time ? c.cue.text : session.phase === 'charging' ? 'Suelta para chutar' : 'Arriba/abajo apunta · mantén E para cargar';
      this.services.hint.show(lg
        ? `Liga · ${half} · Tiro ${shot} de ${session.shots} · ${live} · Esc abandonar (no cuenta)`
        : `Penaltis${c.round ? ` · ${roundLabel(c.round)}` : ''} · ${session.goals}/${session.taken} de ${session.shots} · ${live} · Esc terminar`);
    }
    if (session.phase === 'aim' && this.services.state.energy < FUTSAL.minEnergy) this.finishPitch();
  }

  /** La potencia sobre la cabeza y la marca de puntería en la boca de la portería. */
  private drawPitchMeter(c: NonNullable<typeof this.pitch>): void {
    const g = c.meter.clear();
    const { phase, power, aim } = c.session;
    if (phase !== 'aim' && phase !== 'charging') return;
    const w = 28;
    const x = this.player.x - w / 2;
    const y = this.player.y - 40;
    g.fillStyle(0x10141c, 0.85).fillRect(x - 1, y - 1, w + 2, 6);
    g.fillStyle(0xf2ecdc, 1).fillRect(x, y + 1, power * w, 2);
    // La marca de puntería, de palo a palo (la misma boca que en startPitch).
    const ay = (c.def.goal.ty + 1) * TILE - 12 + aim * 10;
    g.fillStyle(0xe05a47, 1).fillRect(c.keeper.x - 9, ay - 1, 4, 2);
  }

  /** Guarda la tanda una sola vez (si se chutó algo): el mejor de la semana y cuántas van. Sin dinero ni atributos. */
  private savePitch(): void {
    const c = this.pitch;
    // Un partido de liga no es una tanda: no toca la mejor marca (fitness.futsal); se apunta sólo en finishPitch.
    if (!c || c.saved || c.session.taken === 0 || c.league) return;
    c.saved = true;
    const state = this.services.state;
    state.fitness = { ...state.fitness, futsal: recordTanda(state.fitness.futsal, futsalWeek(state.day), c.session.goals) };
    this.persist();
  }

  /** Acaba la tanda: se guarda, se va lo que se ve, el jugador vuelve y se dice cómo ha ido. */
  private finishPitch(): void {
    const c = this.pitch;
    if (!c || c.releasing) return;
    c.releasing = true;
    this.savePitch();
    const { goals, taken } = c.session;
    // CA-05b · el partido de liga cuenta sólo entero: con los MATCH_SHOTS tiros se apunta una vez (recordPlayed es
    // idempotente por matchId); Esc o quedarse sin fuerzas antes, no se guarda nada.
    const lg = c.league;
    let leagueLine = '';
    if (lg) {
      const ls = this.services.state.league;
      if (taken === MATCH_SHOTS && ls) {
        const against = rivalGoals(lg.def, lg.fixture, MATCH_SHOTS);
        this.services.state.league = recordPlayed(ls, matchId(lg.def, lg.fixture), playedResult(lg.fixture, lg.team, goals, against));
        this.persist();
        const verdict = goals > against ? 'Ganáis' : goals === against ? 'Empate' : 'Perdéis';
        leagueLine = `Final: ${lg.team} ${goals} – ${against} ${lg.rival}. ${verdict}. Ya cuenta en la clasificación del tablón.`;
      } else leagueLine = 'Partido sin terminar: no cuenta.';
    }
    // FUN-03 · un reto o un concurso se liquida aquí, una vez (c.releasing ya cierra la puerta a otra llamada).
    const roundLines = c.round && taken > 0 ? this.settleRound(c.round, goals, taken) : null;
    c.session.cancel();
    this.destroyPitch(true);
    this.services.hint.hide();
    this.player.stopTraining(c.from.x, c.from.y, () => {
      this.pitch = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
      const best = this.services.state.fitness.futsal?.best ?? goals;
      if (lg) this.services.dialogue.start('Liga del barrio', [leagueLine]);
      else if (roundLines) this.services.dialogue.start('Portería', [...roundLines, `Mejor de la semana: ${best}.`]);
      else if (taken > 0) this.services.dialogue.start('Portería', [`Has marcado ${goals} de ${taken}. Mejor de la semana: ${best}.`]);
    });
  }

  /** Quita lo que se ve de la tanda; con `keep`, deja el registro (el jugador aún está volviendo). */
  private destroyPitch(keep = false): void {
    const c = this.pitch;
    if (!c) return;
    // Puede llegar dos veces (al acabar y al cambiar de escena mientras vuelve): la ropa se suelta una sola.
    if (c.keeper.active) {
      c.ball.destroy();
      c.keeper.destroy();
      showPerson(c.look, null);
      c.meter.destroy();
      c.score.destroy();
    }
    if (!keep) this.pitch = null;
  }

  /** Si se corta de golpe (cambio de escena): se cuenta lo hecho y se suelta el puesto, sin transición. */
  private abortTraining(): void {
    const w = this.workout;
    if (!w) return;
    // Una clase de patadas cortada de golpe no da nada: lo pagado sigue pagado (systems/Academy: esa misma clase no
    // se cobra otra vez) y se puede volver a hacer mientras dure.
    if (w.kicks) {
      this.restoreAcademyFrame();
      this.services.kickDrill.close();
      this.workout = null;
      return;
    }
    const done = (this.absMinute() - w.startMinute) / w.minutes;
    if (!w.releasing && this.player.isTraining) this.applyWorkout(w, done);
    this.workout = null;
  }

  /** El asiento de la entrada del jugador en este recinto, mientras vale (systems/Tickets.heldSeat). */
  private ticketSeat(): string | undefined {
    const venue = venueOf(getLocation(this.services.state.locationId).venue);
    return venue ? heldSeat(venue, this.services.state.tickets, this.services.state) : undefined;
  }

  /** Si alguien tiene ese asiento: la gente del local o de la calle (va o está), un personaje con nombre o, en el andén, un pasajero. */
  private seatTaken(seat: Seat): boolean {
    if (seat.id.startsWith('metro:')) return this.metro?.isSeatTaken(Number(seat.id.slice(6))) ?? true;
    // El asiento de su entrada es suyo: apartado para él, nunca ocupado por otro.
    if (seat.id === this.ticketSeat()) return false;
    // Una mesa con servicio es de un grupo hasta que se va y la recogen.
    const table = this.serviceFor(seat.id)?.tableOf(seat.id);
    if (table && (table.party !== null || table.state !== 'AVAILABLE')) return true;
    return this.charactersOn.has(seat.id) || (this.crowd !== null && this.crowd.occupancy(seat.id) !== 'FREE') || (this.street?.isTaken(seat.id) ?? false);
  }

  /** Se sienta: reserva el asiento donde lo reserva la gente, da los pasos hasta él y se sienta mirando hacia donde se mira ahí. */
  private sitDown(seat: Seat): void {
    if (this.seatTaken(seat)) return;
    // Una mesa con servicio se reserva al echar a andar hacia ella, no al acabar de sentarse: si no, un
    // grupo que entra en ese momento se la queda y el jugador acaba sentado sin camarero.
    const service = this.serviceFor(seat.id);
    // Sólo se es comensal si hay quien atienda ahora; si no, es una silla más (y se puede volver cuando abran).
    if (service?.tableOf(seat.id) && service.staffed) {
      service.seatPlayer(seat.id);
      this.dining = service.playerTable !== undefined;
    }
    this.seatedOn = { seat, from: { x: this.player.x, y: this.player.y } };
    if (seat.id.startsWith('metro:')) this.metro?.takeSeat(Number(seat.id.slice(6)));
    this.prompt.setVisible(false);
    this.services.hint.hide();
    this.player.sitOn(seat.tx * TILE + TILE / 2, seat.ty * TILE + TILE, seat.facing, seat.lift);
  }

  /**
   * Deja de ser comensal: lo pedido y no pagado se deja en la mesa (se cobra) y la mesa se libera. Al
   * levantarse, o si se acaba el servicio con el jugador esperando (`why`: se le dice por qué).
   */
  private leaveTable(why?: string): void {
    if (!this.dining) return;
    this.dining = false;
    this.nextOrder = null;
    this.lastWine = null;
    const owed = this.tableService?.playerStands() ?? 0;
    const lines: string[] = [];
    if (why) lines.push(why);
    if (owed > 0) {
      this.services.state.as('Cuenta en la mesa', () => {
        this.services.state.money -= owed;
      });
      this.persist();
      lines.push(why ? `Dejas ${euros(owed)} en la mesa por lo que has tomado.` : `Dejas ${euros(owed)} en la mesa y te levantas.`);
    }
    if (lines.length) this.services.dialogue.start('Casa', lines);
  }

  /** Se levanta, vuelve andando a donde estaba y suelta el asiento. */
  private standUp(): void {
    const on = this.seatedOn;
    if (!on || !this.player.isSeated) return;
    this.prompt.setVisible(false);
    this.services.hint.hide();
    // Levantarse de la mesa sin haber pagado es dejar el dinero encima: se cobra lo pedido.
    this.leaveTable();
    if (this.matchFramed) this.frameMatch(false);
    this.player.standTo(on.from.x, on.from.y, () => {
      if (on.seat.id.startsWith('metro:')) this.metro?.freeSeat(Number(on.seat.id.slice(6)));
      this.seatedOn = null;
    });
  }

  /**
   * El camarero llega a la mesa del jugador (systems/TableService): a tomar
   * nota, a servir, a cobrar; o se acaba lo que había en la mesa. Todo en
   * conversación y menús en vivo: el local sigue mientras tanto.
   */
  private tableCall(call: PlayerCall): void {
    const service = this.tableService;
    if (!service || !this.dining) return;
    const { state, dialogue } = this.services;
    const waiter = 'Camarero';
    // Lo que dice depende del local (data/menus.ts: la carta lleva sus frases), nunca de su nombre.
    const lines = service.menu.lines;
    const named = (i: MenuItem): string => (i.wine ? `${i.wine.serving === 'bottle' ? 'la botella' : 'la copa'} de ${i.name}` : i.name.toLowerCase());
    if (call.kind === 'order') {
      dialogue.start(waiter, [say(call.again ? lines.again : lines.greet)]);
      // Por dónde se abre la carta: lo que se pidió desde la mesa; «otra copa», el mismo vino si se sirve.
      const more = this.nextOrder;
      this.nextOrder = null;
      const wine = more?.sameWine && this.lastWine ? call.items.find((i) => i.id === this.lastWine?.id && i.wine?.serving === 'glass') ?? call.items.find((i) => i.wine?.wine === this.lastWine?.wine?.wine && i.wine?.serving === 'glass') : undefined;
      const category = more?.sameWine && this.lastWine && !wine ? this.lastWine.category : more?.category;
      dialogue.once('close', () =>
        this.menus.openOrder(service.menu, call.items, waiter, (picked) => {
          service.playerOrder(picked);
          const lastWine = [...picked].reverse().find((i) => i.wine);
          if (lastWine) this.lastWine = lastWine;
          dialogue.start(waiter, [picked.length > 0 ? `${picked.map(named).join(', ')}. ${say(lines.confirm)}` : say(lines.later)]);
        }, { wine, category }),
      );
    } else if (call.kind === 'served') {
      dialogue.start(waiter, [`${say(lines.serve)} ${call.plates.length > 0 ? `(${call.plates.map(named).join(', ')})` : ''}`.trim()]);
    } else if (call.kind === 'finished') {
      state.energy += call.energy;
      // LIFE-02: acabar un plato en la mesa (no una bebida) es una comida: +40 hambre y +5 ánimo, una vez por plato
      // (TableService.credited). Para llevar va a la bolsa por otro camino y no pasa por aquí.
      if (call.meal) {
        state.eat(MEAL_HUNGER);
        state.addMoodEvent(5, `meal:${this.absMinute()}`);
      }
      this.persist();
    } else if (call.kind === 'bill') {
      dialogue.start(waiter, [say(lines.bill)]);
      dialogue.once('close', () =>
        this.menus.openBill(call.total, (amount) => {
          if (amount === null) {
            service.playerPay(true);
            dialogue.start(waiter, [say(lines.later)]);
            return;
          }
          // playerPay sólo cobra una vez lo que quede sin pagar; si ya estaba pagado devuelve 0 y no se descuenta nada.
          if (service.playerPay() === 0) return;
          state.as('Cuenta en la mesa', () => {
            state.money -= amount;
          });
          this.persist();
          dialogue.start(waiter, [say(lines.thanks)]);
        }),
      );
    }
  }

  /** Id estable de cada cosa con la que se interactúa: desempata y evita que el aviso se reinicie por crearse el objeto otra vez. */
  /**
   * Qué suena aquí ahora (systems/Soundscape → audio/CityAudio), cuatro veces por segundo. Las fuentes salen de los
   * datos: los props que suenan (la fuente), los lugares con anclajes en la calle (una terraza, la cola de la sala)
   * según estén abiertos y con gente sentada o parada en ellos, el local en el que se está según su gente, los coches
   * que pasan según su velocidad, y el metro: su andén según el tren, y la boca desde la calle.
   */
  private updateSound(time: number): void {
    if (time < this.soundAt) return;
    this.soundAt = time + SOUND_EVERY_MS;
    const { state } = this.services;
    const here = state.locationId;
    if (!this.soundSources) {
      const def = getLocation(here);
      this.soundSources = {
        fixed: [
          ...def.props.flatMap((p) => {
            const s = PROPS[p.kind].sound;
            return s ? [{ layer: s.layer, x: p.tx + (PROPS[p.kind].tilesWide ?? 1) / 2, y: p.ty + 0.5, level: s.level }] : [];
          }),
          // La boca del metro se oye desde la calle, poco: el andén queda abajo.
          ...def.portals.filter((p) => getLocation(p.to.location).metro).map((p) => ({ layer: 'metro' as const, x: p.tx + 0.5, y: p.ty + 0.5, level: 0.35 })),
        ],
        terraces: PLACES.map((p) => placeInfo(p.id)!).filter((p) => p.locationId === here && p.anchors?.length && p.type === 'business'),
        inside: placeForInterior(here) ?? null,
      };
    }
    const { fixed, terraces, inside } = this.soundSources;
    const emitters: Emitter[] = [...fixed];
    const agents = this.street?.agents ?? [];
    for (const place of terraces) {
      const spots = place.anchors!.map((a) => getLocation(here).points?.[a]).filter((p): p is NonNullable<typeof p> => !!p);
      emitters.push(...terraceEmitters(spots, isOpen(place, state.day, state.hour, state.minute), agents));
    }
    // Dentro de un local: su gente, la que hay de verdad (Crowd), y sólo si está abierto.
    const crowd = this.crowd?.summary;
    if (inside && crowd) emitters.push({ layer: 'murmur', level: 0.8 * crowdLevel(crowd.open, crowd.visitors, inside.capacity) });
    for (const v of this.traffic?.vehicles ?? []) emitters.push({ layer: 'traffic', x: v.x / TILE, y: v.row + 0.5, level: vehicleLevel(v.speed, v.cruise) });
    if (this.metro) emitters.push({ layer: 'metro', level: metroLevel(this.metro.train.state) });
    this.services.audio.setMix(mix({ x: this.player.x / TILE, y: this.player.y / TILE }, emitters));
    // La base sale del altavoz del evento en marcha, si lo tiene (data/popups.ts 'speaker').
    const speaker = activePopUp(here, this.clockNow())?.props.find((p) => p.piece === 'speaker');
    this.services.audio.setBeat(speaker ? beatLevel(Math.hypot(speaker.tx + 0.5 - this.player.x / TILE, speaker.ty + 0.5 - this.player.y / TILE)) : 0);
  }

  private idOf(item: Interactable): string {
    const where = anchor(item);
    const at = `${Math.round(where.x)},${Math.round(where.y)}`;
    switch (item.kind) {
      case 'npc': {
        let n = this.npcSerial.get(item.sprite);
        if (n === undefined) this.npcSerial.set(item.sprite, (n = ++this.npcCount));
        return `npc:${n}`;
      }
      case 'portal': return `portal:${item.portal.id}@${at}`;
      case 'rack': return `rack:${item.rack.name}@${at}`;
      case 'seat': return `seat:${item.seat.id}`;
      case 'bike': return `bike:${item.id}`;
      case 'dock': return `dock:${item.dock.id}`;
      case 'busStop': return `busStop:${item.stop.id}`;
      case 'station': return `station:${item.point}`;
      case 'event': return `event:${item.view.def.id}`;
      case 'emergency': return `emergency:${item.view.def.id}`;
      case 'witness': return 'witness';
      case 'alley': return `alley:${item.view.spot.id}:${item.action}`;
      default: return `${item.kind}:${item.name}@${at}`;
    }
  }

  /**
   * Con quién se interactúa ahora (systems/Interaction): lo reúne todo y deja que
   * una sola regla decida (alcance, paredes, lo de delante, tipo, id), sin depender del orden de la lista.
   */
  private nearestInteractable(): Interactable | null {
    const origin = { x: this.player.x, y: this.player.y - 8 };
    const loc = getLocation(this.services.state.locationId);
    const riding = this.services.state.ride.phase !== 'ON_FOOT';

    // Un evento de calle se ofrece cuando ya lo tienes delante, sin marca que lo anuncie de lejos: en su
    // mirador (StreetEventDef.vantage), no pegado al jugador; dentro del patio mandan las cajas y la gente.
    const events: Interactable[] = this.streetEvents
      .filter((e) => e.noticedFrom(this.playerTile()))
      .map((e) => ({ kind: 'event', x: e.def.vantage.tx * TILE + TILE / 2, y: e.def.vantage.ty * TILE + TILE / 2, view: e }));
    // Una emergencia se ofrece al mirar hacia ella (hacia la fachada) desde cerca; mirando a otro lado, mandan las puertas y la gente.
    if (this.player.facing === 'up') {
      for (const e of this.emergencies) if (e.noticedFrom(this.playerTile())) events.push({ kind: 'emergency', x: this.player.x, y: this.player.y - TILE, view: e });
    }
    // CRIME-01: un robo a otra persona a WITNESS.range tiles o menos (lo decide witnessOffer, sin marca de lejos): se
    // ofrece en el propio jugador (la víctima puede estar más lejos que el alcance de la E, y una fachada delante no lo tapa).
    if (!riding && this.street?.witnessOffer(this.playerTile())) events.push({ kind: 'witness', x: this.player.x, y: this.player.y - 8 });
    // ALLEY-01: la oferta (a ≤3 tiles del vendedor, esperando) o la entrega (en el destino); en el jugador, como el robo.
    const errand = riding ? null : this.alleyTarget();
    if (errand) events.push({ kind: 'alley', x: this.player.x, y: this.player.y - 8, ...errand });
    // Quien atiende un local (personal: vende, da fichas, recibe denuncias): delante del jugador, gana al cliente que paga a su lado.
    // GPI-01 · con quien has quedado para hablar ahora (su quedada con charla, en su franja): mirándola, gana al de al lado.
    const now = this.storyNow();
    const expected = (id: string): boolean => {
      const def = STORIES[id];
      const story = def && this.storyOf(id);
      return !!def && !!story && talkNow(story, def, now) !== null;
    };
    const wrap = (item: Interactable): PickCandidate & { item: Interactable } => ({ id: this.idOf(item), kind: item.kind, ...anchor(item), serves: item.kind === 'npc' && this.attends(item.sprite), expected: item.kind === 'npc' && expected(item.def.id), item });
    // Los puestos del rastro que venden ahora (CAS-03): en el centro de su puesto (dos tiles desde el ancla). Fuera de horario, ninguno.
    const vendors: Interactable[] = stallVendors(loc.id, this.clockNow()).map((s) => {
      const x = (s.tx + 1) * TILE;
      const y = s.ty * TILE + TILE / 2;
      return s.vendor.store !== undefined
        ? { kind: 'rack', x, y, rack: { tx: s.tx, ty: s.ty, name: s.vendor.name, store: s.vendor.store }, vendor: s.id }
        : { kind: 'terminal', x, y, name: s.vendor.name, catalog: s.vendor.catalog, vendor: s.id };
    });
    // CAS-09 · tu puesto, en su ancla y en el mismo sitio que los de los vendedores; sólo con reserva para hoy y el Rastro en marcha.
    const own = loc.id === PLAYER_STALL.location && isStallOpen(this.services.state.playerStall, this.clockNow()) ? loc.stallAnchors?.find((a) => a.id === PLAYER_STALL.anchor) : undefined;
    if (own) vendors.push({ kind: 'inspect', x: (own.tx + 1) * TILE, y: own.ty * TILE + TILE / 2, name: 'Tu puesto', lines: [], own: true });
    const cands = [...this.interactables, ...this.crowdInteractables(), ...events, ...vendors]
      // Un asiento ocupado no se ofrece; las puertas del tren, sólo con las puertas abiertas; un NPC oculto, no existe.
      // BIKE-01 · montado, sólo las puertas (travel decide si se cruza en bici); sin puerta cerca, bajarse (abajo).
      .filter((item) => !(riding && item.kind !== 'portal' && !(item.kind === 'dock' && this.dockReturns(item))))
      .filter((item) => !(item.kind === 'seat' && this.seatTaken(item.seat)) && !(item.kind === 'portal' && item.portal.train && !this.metro?.train.doorsOpen) && !(item.kind === 'npc' && !item.sprite.visible))
      .map(wrap);
    const ahead = tileAhead(this.playerTile(), this.player.facing);
    const best = pickTarget(origin, cands, {
      facing: this.player.facing,
      ahead,
      // Delante, un mostrador (no se pisa): quien atiende al otro lado se alcanza por encima.
      across: isWalkable(loc, ahead.tx, ahead.ty) ? undefined : tileAhead(ahead, this.player.facing),
      current: this.activeTarget ? wrap(this.activeTarget) : null,
      // Sentado sólo se habla con quien esté cerca.
      allow: (c) => !(this.player.isSeating && c.kind !== 'npc'),
      blocked: (c) => wallBetween(loc, origin, c),
    });
    const rideId = this.services.state.ride.bikeId;
    return best?.item ?? (riding && rideId ? { kind: 'bike', x: this.player.x, y: this.player.y - 8, id: rideId } : null);
  }

  private updatePrompt(target: Interactable | null): void {
    if (!target) {
      this.prompt.setVisible(false);
      this.services.hint.hide();
      this.activeTarget = null;
      this.activeId = null;
      return;
    }

    // Todo lo que se ofrece dice qué es: una puerta, adónde lleva; una máquina, su nombre; una persona, quién es
    // (la gente sin nombre sólo se anuncia con «Hablar», en el botón).
    const toll =
      target.kind === 'portal' ? describePortal(target.portal) + (this.closedPlace(target.portal) ? ' · cerrado' : '')
      : target.kind === 'terminal' || target.kind === 'spot' ? target.name + (this.shutFor(target) || (target.kind === 'terminal' && this.stallClosed(target)) ? ' · cerrado' : '')
      : target.kind === 'inspect' ? target.name
      : target.kind === 'rack' ? target.rack.name
      : target.kind === 'event' || target.kind === 'emergency' ? target.view.def.name
      : target.kind === 'witness' ? 'Un robo'
      : target.kind === 'alley' ? (target.action === 'offer' ? 'Alguien esperando' : 'Entregar paquete')
      : target.kind === 'npc' ? target.def.name
      : target.kind === 'seat' ? `Sentarse · ${target.seat.def.name}`
      : target.kind === 'bike' ? (this.time.now < this.rideNoteUntil ? this.rideNote : this.services.state.ride.phase !== 'ON_FOOT' ? 'Bajar de la bici' : 'Montar en bicicleta')
      : target.kind === 'dock' ? (this.time.now < this.rideNoteUntil ? this.rideNote : `${target.dock.label} · ${this.dockReturns(target) ? 'Devolver bici' : `Coger bici (${euros(BIKE_SHARE_FARE)})`}`)
      : target.kind === 'busStop' ? this.busPrompt(target.line, target.stop)
      : target.kind === 'court' ? `Tirar a canasta · ${target.spot.label}${this.stationBusy(target.point) ? ' · ocupada' : ''}`
      : target.kind === 'pitch' ? ((lm) => (lm ? `Liga del barrio · ${lm.team} contra ${lm.rival}` : this.pitchIsOpen(target.pitch) ? 'Penaltis · sábados 10–13' : 'Penaltis · cerrado hasta el sábado a las 10'))(this.leagueMatchHere())
      : target.kind === 'station' ? `Entrenar · ${STATIONS[target.station].name}${this.stationBusy(target.point) ? ' · ocupada' : ''}`
      : '';
    if (toll) this.services.hint.show(toll);
    else this.services.hint.hide();

    // Por encima de lo más alto en juego: ni tapa al jugador cuando el objetivo
    // está bajo sus pies (una puerta) ni al NPC cuando lo tiene justo encima.
    const targetTop = target.kind === 'npc' ? target.sprite.y - PLAYER_H : target.y - 8;
    const top = Math.min(this.player.y - PLAYER_H, targetTop);
    const anchorX = target.kind === 'npc' ? target.sprite.x : this.player.x;
    this.prompt.setPosition(anchorX, top - 8).setVisible(comfortNow().hints === 'visible');
    // Por id, no por objeto: un evento de calle se crea de nuevo cada frame y reiniciaría la animación sin parar.
    this.activeTarget = target;
    const id = this.idOf(target);
    if (id === this.activeId) return;
    this.activeId = id;
    this.tweens.add({
      targets: this.prompt,
      scale: { from: 0.6, to: 1 },
      duration: 110,
      ease: 'Back.easeOut',
    });
  }

  /** DEC-06 · Entra en esa cabina o en la libre más cercana (systems/Retail.pickFitting); todas ocupadas, se dice. */
  private enterFitting(f: { point: string; store: string; all: readonly string[] }): void {
    const point = pickFitting(f.point, f.all, (p) => (p === this.fittingRoom ? 'IN_USE' : this.crowd?.occupancy(p) ?? 'FREE'));
    if (!point) {
      this.openDialogue('Probadores', ['Están todos ocupados, espera un momento.']);
      return;
    }
    this.fittingRoom = point;
    // El nombre de la cabina, de los datos (LocationDef.fittings): la numeración no siempre es la posición.
    const name = getLocation(this.services.state.locationId).fittings?.find((x) => x.point === point)?.name ?? `Probador ${f.all.indexOf(point) + 1}`;
    this.menus.openFittingRoom(f.store, name, () => {
      this.fittingRoom = null;
    });
  }

  /** `shopOnly`: ya se ofreció el reparto en este mostrador (VID-10) y se eligió «Comprar». */
  private interact(target: Interactable, shopOnly = false): void {
    if (target.kind === 'witness') {
      this.witnessRobbery();
      return;
    }
    if (target.kind === 'alley') {
      if (target.action === 'offer') this.alleyOffer(target.view);
      else this.alleyDrop(target.view);
      return;
    }
    if (target.kind === 'bike') {
      const { state } = this.services;
      if (state.ride.phase !== 'ON_FOOT') this.dismountBike();
      else {
        const bike = state.bikes.list.find((b) => b.id === target.id);
        if (bike) this.mountBike(bike);
      }
      return;
    }
    if (target.kind === 'dock') {
      this.useDock(target);
      return;
    }
    if (target.kind === 'busStop') {
      this.player.halt();
      this.menus.busStop(target.line, target.stop);
      return;
    }
    if (target.kind === 'seat') {
      this.sitDown(target.seat);
      return;
    }
    if (target.kind === 'station') {
      this.openTraining(target);
      return;
    }
    if (target.kind === 'court') {
      this.openCourt(target);
      return;
    }
    if (target.kind === 'pitch') {
      this.openPitch(target);
      return;
    }
    if (target.kind === 'portal') {
      this.travel(target.portal);
      return;
    }
    this.player.halt();
    // Un puesto del rastro (CAS-03): si ya no vende, por qué; si vende, el menú deja de cobrar en cuanto cierra.
    if ((target.kind === 'terminal' || target.kind === 'rack') && target.vendor) {
      const vendor = target.vendor;
      // `rastro`: su catálogo o tienda, para sus rarezas de la jornada (systems/Rastro, CAS-04).
      const stall = { closed: () => this.vendorClosed(vendor), rastro: target.kind === 'terminal' ? target.catalog : target.rack.store };
      const why = stall.closed();
      if (why) this.openDialogue(target.kind === 'terminal' ? target.name : target.rack.name, [why]);
      else if (target.kind === 'terminal') this.menus.openCatalog(target.name, target.catalog, '', 0, undefined, stall);
      else this.menus.openRack(target.rack, '', 0, stall);
      return;
    }
    // Un puesto que atiende a ratos del partido (el quiosco del estadio): cerrado, dice por qué y cuándo abre; abierto,
    // se compra con el partido en marcha (menú en vivo) y deja de cobrar si cierra con el menú abierto.
    if (target.kind === 'terminal' && target.serves) {
      const closed = this.stallClosed(target);
      if (closed) this.openDialogue(target.name, closed);
      else this.menus.openCatalog(target.name, target.catalog, '', 0, undefined, { closed: () => this.stallClosed(target)?.[0] ?? null });
      return;
    }
    // VID-10 · el mostrador del origen o del destino del encargo vivo ofrece el reparto (y «Comprar», que vuelve aquí).
    if (target.kind === 'terminal' && !shopOnly && this.menus.openDeliveryCounter(target.name, target.catalog, () => this.interact(target, true))) return;
    // Negocio cerrado (con el jugador aún dentro, o el mostrador de la calle): ni se compra ni se pide nada nuevo.
    const shut = this.shutFor(target);
    if (shut) {
      const { day, hour, minute } = this.services.state;
      this.openDialogue(shut.name, ['Ya no se atiende: no se cobra nada más.', ...closedLines(shut, day, hour, minute).slice(1)]);
      return;
    }
    if (target.kind === 'terminal') this.menus.openCatalog(target.name, target.catalog);
    else if (target.kind === 'rack') {
      // WORK-02: con una unidad de la reposición en la mano, el perchero es donde se coloca (o se dice que no va ahí).
      if (!this.placeRestock(target.rack.name)) this.menus.openRack(target.rack);
    }
    else if (target.kind === 'spot') {
      if (target.fitting) this.enterFitting(target.fitting);
      else if (target.wardrobe) this.menus.openWardrobe();
      else if (target.selfCheckout) this.menus.openSelfCheckout(target.selfCheckout, target.name);
      else if (target.workshop) this.menus.openWorkshop(target.name);
      else if (target.study) this.menus.openStudy(target.study, target.name, target.lines ?? []);
      else if (target.gathering) this.menus.openGathering(target.gathering, target.name);
      else if (target.job) this.menus.openJob(target.job, target.name);
      else if (target.housing) this.menus.openHousing(target.name, typeof target.housing === 'string' ? target.housing : undefined);
      else if (target.lifeStage) this.menus.openLifeStage(target.name);
      else this.menus.openSpot(target.name, target.activities);
    }
    else if (target.kind === 'event') this.approachEvent(target.view);
    // FIGHT-01: la persona de la libreta, mientras se forma el corro o entre asaltos, lleva las inscripciones.
    else if (target.kind === 'npc' && target.sprite instanceof Character && this.bookOf(target.sprite)) this.talkBookmaker(this.bookOf(target.sprite as Character)!);
    else if (target.kind === 'emergency') this.approachEmergency(target.view);
    else if (target.kind === 'npc' && this.runnerCustomer(target.sprite)) this.serveRunner(target.sprite);
    else if (target.kind === 'npc' && this.corroLead(target.sprite) !== null) this.talkCorro(target.sprite, this.corroLead(target.sprite)!, target.def.name, target.def.lines);
    else if (target.kind === 'npc') {
      // Personal con algo que ofrecer (la barbera, la barra): se le pide; el resto, se charla.
      const offer = this.offerOf(target.sprite);
      const survivor = this.survivorOf(target.sprite);
      const officer = this.officerOf(target.sprite);
      // VID-03 F4 · personal con nombre (Nati en la barbería): una microhistoria pendiente va antes que su menú.
      const micro = offer ? this.services.state.microOffer(target.def.id) : null;
      if (offer) {
        const sprite = target.sprite;
        // DEC-01 · el personal de sala contesta desde donde está y se gira hacia lo que indica (Menus.openStoreDesk).
        const agent = sprite instanceof Character ? this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined) : undefined;
        // DEC-05 · cómo estaba antes de pararse a hablar (startTalk lo detiene): de camino, cobrando, reponiendo o libre.
        const staffNow = staffState(agent?.staffRole, agent, this.crowd?.agents ?? []);
        this.startTalk(target.sprite);
        this.offerTalk = true;
        // Quien ofrece algo se vuelve hacia el jugador mientras pregunta o muestra su menú; lo suelta el bucle al cerrarse todo.
        const openStaffMenu = (): void => {
          // CV-08A · en una manta, el menú vale mientras el puesto siga montado: si recoge o se va, ya no cobra.
          const stall = this.vendorOf(sprite) ? { closed: (): string | null => (this.vendorOf(sprite) ? null : 'Está recogiendo: ya no vende.') } : undefined;
          const staff = agent?.staffRole && sprite instanceof Character ? {
            tile: { tx: Math.round(agent.x), ty: Math.round(agent.y) },
            role: agent.staffRole,
            state: staffNow,
            face: (to: Facing): void => {
              sprite.talkingTo = to;
              for (const view of this.crowdViews) view.sync(this.time.now);
            },
          } : undefined;
          // VID-03 F4 · la respuesta de hoy a una microhistoria, como nota del menú.
          this.menus.openOffer(offer, target.def.name, this.services.state.microLine(target.def.id) ?? '', 0, stall, staff);
        };
        // VID-03 · con una microhistoria pendiente, va antes; «Ahora no» (o Esc) abre el menú de siempre.
        if (micro) this.askMicroStory(target.def.name, micro, openStaffMenu);
        else openStaffMenu();
      }
      else if (officer) {
        // Un agente de patrulla: saludo, cómo está la calle ahora y el robo de hoy si lo hay (systems/Police). No charla.
        this.startTalk(target.sprite);
        const { state } = this.services;
        this.openDialogue(target.def.name, patrolLines(state.locationId, state, Math.floor(this.absMinute())));
      } else if (survivor) {
        this.startTalk(target.sprite);
        this.talkSurvivor(target.def.name, target.sprite, survivor);
      } else if (this.spectatorOf(target.sprite)) {
        this.startTalk(target.sprite);
        this.talkSpectator(target.def.name, target.sprite, this.spectatorOf(target.sprite)!);
      } else if (target.sprite instanceof Character && this.findSecret({ npc: target.def.id }, target.def.name, target.sprite)) {
        // FUN-05 · Lo que sabe del barrio, si traes la pista: una vez (systems/UrbanSecrets).
      } else if (target.sprite instanceof Character && STORIES[target.def.id] && this.startDateTalk(target.def.id, target.sprite)) {
        // SOCIAL-02 · Su quedada con charla, a su hora y en su sitio: va antes que la charla de siempre.
      } else {
        const talk = this.conversationWith(target.sprite);
        this.startTalk(target.sprite);
        // VID-02 F3 · una vez al día, quien tiene arista en el grafo social habla de su compañero en lugar del saludo.
        const { state } = this.services;
        // VID-03 F4 · una microhistoria pendiente con esta persona va antes que la línea social (y no la gasta).
        const name = target.def.name;
        const npcId = target.def.id;
        const sprite = target.sprite;
        const fallback = target.lines?.() ?? target.def.lines;
        const chat = (): void => {
          const offer = state.microOffer(npcId);
          const storyLine = offer ? null : state.microLine(npcId);
          const graph = state.socialGraph;
          // Lo que hizo la otra noche con alguien, sin ti (systems/Circles): una vez.
          const night = !offer && !storyLine ? nightLine(state.circles, npcId, characterDay(this.absMinute())) : null;
          const social = !offer && !storyLine && !night && graph ? socialLineFor(graph, npcId, state.day) : null;
          if (offer) this.askMicroStory(name, offer);
          else if (storyLine) this.openDialogue(name, [storyLine]);
          else if (night) {
            state.circles = night.state;
            this.persistSoon();
            this.openDialogue(name, [night.line]);
          }
          else if (social) {
            state.setSocialGraph(social.state);
            this.openDialogue(name, [social.line]);
          } else if (talk) this.say(name, sprite, talk, this.tenseOpening(talk.open(), npcId), npcId);
          else this.openDialogue(name, fallback);
        };
        // VID-06 · el paquete que te dejaron en el portal para esta persona o la compra que le prometiste
        // (systems/Neighborhood): dárselo, subírsela o charlar. Sin nada pendiente, quizá te pide un favor.
        const hood0 = state.neighborhood;
        const pkgFor = canDeliverTo(hood0, npcId);
        const favFor = favorFor(hood0, npcId)?.status === 'accepted';
        if (pkgFor || favFor) {
          const acts: Array<'pkg' | 'fav'> = [...(pkgFor ? ['pkg' as const] : []), ...(favFor ? ['fav' as const] : [])];
          const labels = acts.map((a) => (a === 'pkg' ? 'Darle el paquete' : `Subirle la compra (${FAVOR_MINUTES} min)`));
          this.services.dialogue.ask(name, ['¿Qué tal?'], [...labels, 'Charlar'], (i) => {
            const hood = state.neighborhood;
            const act = acts[i];
            if (!act || !hood) {
              chat();
              return;
            }
            if (act === 'pkg') {
              const r = deliverPackage(hood, npcId, state.day);
              state.setNeighborhood(r.state);
              state.applyNeighborEffects(r.effects);
              this.persist();
              this.startTalk(sprite);
              this.openDialogue(name, ['¡Mi paquete! Gracias por guardármelo.']);
              return;
            }
            const r = resolveFavor(hood, npcId, state.day);
            if (r.minutes === 0) {
              chat();
              return;
            }
            state.setNeighborhood(r.state);
            state.applyNeighborEffects(r.effects);
            this.services.clock.advanceMinutes(r.minutes);
            this.persist();
            this.startTalk(sprite);
            this.openDialogue(name, ['Gracias, de verdad. Te debo una.']);
          });
        } else if (!favorFor(hood0, npcId) && favorOfferFor(hood0 ?? emptyNeighborhood(), npcId, state.day, state.neighborCandidates().filter((n) => state.socialOf(n).encounters > 0))) {
          this.services.dialogue.ask(
            name,
            ['Oye, ¿me harías un favor? Me han dejado la compra abajo y voy con las manos llenas… ¿me la subes luego?'],
            ['Vale, luego te la subo', 'Hoy no puedo'],
            (i) => {
              const offered = offerFavor(state.neighborhood ?? emptyNeighborhood(), npcId, state.day).state;
              const r = i === 0 ? acceptFavor(offered, npcId, state.day) : declineFavor(offered, npcId, state.day);
              state.setNeighborhood(r.state);
              this.persist();
              this.startTalk(sprite);
              chat();
            },
            1,
          );
        } else chat();
      }
    }
    else if (target.popup) this.openDialogue(target.name, [...target.lines, ...posterLines(target.popup, this.clockNow())]);
    else if (target.board) this.menus.openBoard(this.services.state.locationId, target.board.tx, target.board.ty);
    else if (target.venue) this.menus.openTickets(target.venue);
    else if (target.own) this.menus.openPlayerStall();
    else if (target.stallDesk) this.menus.openStallBoard();
    // FUN-06 · La estantería de colección: lo que tienes de la Colección (systems/Collection), puesto en sus baldas.
    else if (target.collection) {
      const { state } = this.services;
      const rows = collectionRows({ inventory: state.wallet.inventory, paidItems: state.paidItems, wardrobe: state.wardrobe, paid: state.paid });
      this.openDialogue(target.name, shelfLines(rows, target.lines));
    }
    // FUN-05 · Un secreto en lo que miras, si es su momento; si no (o ya lo encontraste), lo de siempre.
    else if (!this.findSecret({ location: this.services.state.locationId, name: target.name, tx: Math.floor(target.x / TILE) }, target.name)) {
      this.openDialogue(target.name, target.lines);
    }
  }

  /**
   * FUN-05 · Encuentra el secreto de ese sitio o persona si ahora toca (systems/UrbanSecrets.secretAt): lo cuenta, lo
   * apunta una vez (GameState.discover: diario y guardado) y deja lo suyo (bienestar con clave propia, una nota, un
   * recuerdo con esa persona). Devuelve si había uno.
   */
  private findSecret(spot: SecretSpot, speaker: string, sprite?: Character): boolean {
    const { state } = this.services;
    const minute = Math.floor(this.services.clock.minuteOfDay);
    const found = secretAt(spot, { day: state.day, minute, rainy: isRainy(weatherAt(state.day, minute / 60).sky), found: state.secrets }, URBAN_SECRETS);
    if (!found) return false;
    const { def, variant } = found;
    const at = Math.floor(this.absMinute());
    if (!state.discover(def.id, secretEntry(def, variant, at))) return false;
    const r = variant.reward;
    if (r?.mood) state.addMood(r.mood, `secret:${def.id}`);
    if (r?.note) state.setPhone(saveNote(state.phone, { id: `secreto-${def.id}`, ...r.note }, at));
    if (r?.memory) {
      const m = r.memory;
      const moment = { day: state.day, hour: Math.floor(minute / 60), minute: minute % 60 };
      const closer = applyDelta(state.socialOf(m.npc), { friendship: m.friendship ?? 0, attraction: 0, trust: m.trust ?? 0, romance: 0, mood: 0 });
      state.setSocialProfile(m.npc, noteSocialMemory(closer, { kind: 'SHARED_EVENT', ...moment, outcome: 'positive', note: m.text }));
    }
    if (sprite) {
      this.player.halt();
      this.startTalk(sprite);
      this.services.dialogue.start(speaker, [...variant.lines]);
    } else this.openDialogue(speaker, variant.lines);
    this.persistSoon();
    return true;
  }

  // ------------------------------------------ «A ras de suelo»: el corro de rimas (systems/Rap, data/rap)

  /** Minutos desde que abrió el corro de aquí, o null si no está en marcha (ni montando, ni cerrado, ni con lluvia fuerte). */
  private corroMinutes(): number | null {
    const def = this.corro && activePopUp(this.services.state.locationId, this.clockNow());
    return def && def.id === this.corro!.act.popup ? this.services.clock.minuteOfDay - def.hours[0] * 60 : null;
  }

  /** Cada fotograma: qué se ve en el corro. Si lo corta la lluvia con el jugador cerca, se dice. */
  private updateCorro(time: number): void {
    if (!this.corro) return;
    const { state, announcer } = this.services;
    const minutes = this.corroMinutes();
    if (this.corroOpen && minutes === null) {
      const def = POPUPS.find((p) => p.id === this.corro!.act.popup)!;
      const r = this.corro.ringRect;
      if (state.hour >= def.hours[0] && state.hour < def.hours[1] && Math.hypot(this.player.x - r.centerX, this.player.y - r.centerY) < 16 * TILE) announcer.queue(RAP_LINES.rain);
    }
    this.corroOpen = minutes !== null;
    this.corro.update(time, state.day, minutes);
  }

  /** Quién del corro es este sprite (índice de StreetAct.pitch) si lo lleva: presentadora o MC. El público charla como cualquiera. */
  private corroLead(sprite: Phaser.GameObjects.Sprite): number | null {
    if (!this.corro || !(sprite instanceof Character)) return null;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined) as StreetWalker | undefined;
    const gig = agent?.gig;
    return gig?.def === this.corro.act && gig.member < gig.def.crew!.audience ? gig.member : null;
  }

  /** Hablar con quien lleva el corro. Vela ofrece mirar, animar o pedir turno; el reloj espera mientras se decide. */
  private talkCorro(sprite: Phaser.GameObjects.Sprite, member: number, name: string, line: readonly string[]): void {
    const { state, dialogue, clock } = this.services;
    this.startTalk(sprite);
    const reserve = reserveToday(state.circles, state.day);
    if (member !== HOST) return dialogue.start(name, reserve ? [RESERVE_LINES.rival, ...line] : line);
    const host = RAP_CAST[HOST];
    const minutes = this.corroMinutes();
    const def = POPUPS.find((p) => p.id === this.corro!.act.popup)!;
    // La otra noche en la Órbita, si salió (systems/Circles): lo cuenta una vez, antes de ir al grano.
    const night = nightLine(state.circles, HOST_NPC, characterDay(this.absMinute()));
    if (night) state.circles = night.state;
    const first = night ? [night.line] : [];
    if (minutes === null) return dialogue.start(host, [...first, state.hour < def.hours[0] ? RAP_LINES.before : RAP_LINES.after]);
    const hurt = state.circles.missed !== undefined;
    const { editions, cheered } = state.rap;
    const played = editions[state.day];
    const late = minutes + RAP.minutes > (def.hours[1] - def.hours[0]) * 60;
    const options = [
      ...(hurt ? [{ label: RESERVE_LINES.sorry, run: () => this.sayingSorry(sprite) }] : []),
      { label: 'Mirar una ronda', run: () => this.watch(this.corro!) },
      ...(cheered === state.day ? [] : [{ label: 'Animar al corro', run: () => this.cheerCorro() }]),
      ...(played || late ? [] : [{ label: openBattle(state.rap, state.day) ? 'Seguir tu turno' : reserve ? RESERVE_LINES.play : 'Pedir turno', run: () => this.offerRap() }]),
      { label: 'Seguir paseando', run: () => {} },
    ];
    const ask = played ? `Tu turno de hoy ya está: ${played.points ?? played.hits} contra una marca de ${played.mark ?? 2}, la de ${played.rival}. ¿Te quedas a mirar?` : hurt ? RESERVE_LINES.hurt : late ? RAP_LINES.late : reserve ? greetText(reserve, state.rap) : RAP_LINES.ask;
    clock.hold();
    dialogue.ask(host, [...first, ask], options.map((o) => o.label), (i) => options[i].run(), options.length - 1);
  }

  /** Pedirle perdón a Vela por el plantón, en persona: es lo que lo arregla (systems/Circles.forgive). */
  private sayingSorry(sprite: Phaser.GameObjects.Sprite): void {
    const { state, dialogue } = this.services;
    const out = forgive(state.circles, state.day);
    state.circles = out.state;
    if (out.delta) this.velaNote(out.delta);
    this.persist();
    this.startTalk(sprite);
    dialogue.start(RAP_CAST[HOST], [out.reply]);
  }

  /** Animar, una vez por edición: el público responde y Vela se queda con tu cara. No da nada más. */
  private cheerCorro(): void {
    const { state, announcer } = this.services;
    if (state.rap.cheered === state.day) return;
    state.rap = { ...state.rap, cheered: state.day };
    this.velaNote('animo');
    this.corro!.cheerUntil = this.time.now + 2_500;
    announcer.queue(`${RAP_CAST[HOST]}: «${RAP_LINES.cheer}»`);
    this.persist();
  }

  /** Antes de entrar: contra quién, qué marca pone, cómo se puntúa y si se remata al compás o sin él. */
  private offerRap(): void {
    const { state, dialogue, clock } = this.services;
    const { day } = state;
    const rival = rivalOf(day);
    const open = openBattle(state.rap, day);
    const lines = [
      `Contra ${rival}. ${RIVAL_STYLE[rival].line} Su marca es ${markOf(day)} de ${RAP.max}: hay que pasarla.${open ? ` Llevas ${pointsOf(open)} en ${open.turns.length} de ${RAP.exchanges}.` : ''}`,
      RAP_LINES.rules,
      RAP_LINES.how,
    ];
    clock.hold();
    dialogue.ask(RAP_CAST[HOST], lines, [RAP_LINES.onBeat, RAP_LINES.free, RAP_LINES.notNow], (i) => {
      if (i < 2) this.startRap(i === 1);
    }, 2);
  }

  /** Tu turno: un MC cede el sitio, entras andando frente al otro y el reloj espera hasta que acabes. */
  private startRap(free: boolean): void {
    const { state, dialogue, clock, input } = this.services;
    const { act } = this.corro!;
    const { rival, yields } = sidesOf(state.day);
    if (this.rap || !this.street?.gigAt(act.id, rival) || !this.street.gigAt(act.id, yields) || !this.street.moveGig(act.id, yields, CORRO_CEDE)) {
      dialogue.start(RAP_CAST[HOST], [RAP_LINES.missing]);
      return;
    }
    const loc = getLocation(state.locationId);
    const spot = loc.points![act.pitch[yields]];
    const rap = { battle: openBattle(state.rap, state.day) ?? startBattle(state.day), free, yields, dir: spot.facing === 'left' ? -1 : 1, from: { x: this.player.x, y: this.player.y }, ready: false, pick: null as number | null, count: null as Count | null, tap: null as number | null, reactAt: null as number | null, releasing: false };
    this.rap = rap;
    this.corro!.duel = { who: HOST, text: `¡Turno nuevo! Contra ${rivalOf(state.day)}.`, u: 0, cheer: 0 };
    clock.hold();
    input.releaseAll();
    this.prompt.setVisible(false);
    const path = tilePath(loc, this.playerTile(), spot) ?? [spot];
    this.player.startTraining(spot.tx * TILE + TILE / 2, (spot.ty + 1) * TILE, spot.facing ?? 'right', 'basket', false, false,
      path.map((p) => ({ x: p.tx * TILE + TILE / 2, y: (p.ty + 1) * TILE })), () => {
        if (this.rap !== rap) return;
        rap.ready = true;
        // En vertical el diálogo ocupa media pantalla: el corro se encuadra más arriba para que no lo tape, y como el parque
        // está al borde del mapa, la cámara puede asomarse por debajo mientras dura (esa franja la cubre el diálogo).
        const r = this.corro!.ringRect;
        const v = this.cameras.main.worldView;
        const up = v.height > v.width ? v.height * 0.12 : 0;
        if (up) this.lookBelow(Math.max(0, r.centerY + up + v.height / 2 - this.mapHeight));
        this.watch({ ringRect: new Phaser.Geom.Rectangle(r.x, r.y + up, r.width, r.height) });
      });
  }

  /** Cada fotograma de tu turno sin nada abierto: pregunta el siguiente ataque, lleva la entrada o deja ver cómo cae tu réplica. */
  private updateRap(time: number): void {
    const r = this.rap!;
    const { dialogue, input, rapPanel } = this.services;
    // Entrando o volviendo a su sitio, nada responde: son un par de segundos y acaba solo.
    if (r.releasing || !r.ready) return;
    const over = isOver(r.battle);
    input.setContext({ action: r.pick === null ? null : 'Rematar', back: !over, busy: true });
    if (!over && this.corroMinutes() === null) return this.endRap(RAP_LINES.cancelled);
    if (this.pressedAny(['cancel', 'cancelAlt']) && !over) return this.endRap(RAP_LINES.left);
    const corro = this.corro!;
    if (r.pick !== null) return this.countRap();
    const n = r.battle.turns.length;
    if (r.reactAt !== null) {
      // Tu réplica, ya rematada: el corro responde, del murmullo al estallido, y se acaba antes de la línea siguiente.
      const u = (time - r.reactAt) / RAP.reactMs;
      this.player.kickFrame(Math.floor((time - r.reactAt) / (BEAT_MS / 2)) % 2 ? 0 : 7, 5 * r.dir);
      corro.duel!.u = u;
      if (u < 1) return;
      r.reactAt = null;
      rapPanel.close();
      const s = scoreOf(r.battle, n - 1);
      const why = explainTurn(r.battle, n - 1);
      if (over) return this.closeRap(why);
      corro.duel = { who: HOST, u: 0, cheer: 0 };
      this.player.kickFrame(0, -3 * r.dir);
      const extra = isExtra(r.battle) ? [`Empate a ${markOf(r.battle.day)}. Una réplica más, sin compás: si la devuelves entera, ganas; a medias, empate.`] : [];
      return dialogue.start(`${RAP_CAST[HOST]} · turno ${n}: ${s.total} de ${s.max}`, [...why, ...extra]);
    }
    this.player.kickFrame(0, -3 * r.dir);
    // El ataque se lee en el diálogo, no también encima del MC: un solo texto a la vez, y sin prisa.
    const next = exchange(r.battle)!;
    const rival = rivalOf(r.battle.day);
    corro.duel = { who: sidesOf(r.battle.day).rival, u: 0, cheer: 0 };
    const turn = isExtra(r.battle) ? `desempate a ${markOf(r.battle.day)}` : `${n + 1} de ${RAP.exchanges} · llevas ${pointsOf(r.battle)}, marca ${markOf(r.battle.day)}`;
    dialogue.ask(`${rival} · ${turn}`, [...(next.before ? [next.before] : []), `«${next.attack.text}»`], [...next.options.map((o) => o.text), 'Dejar el centro'], (pick) => {
      if (pick === next.options.length) return this.endRap(RAP_LINES.left);
      r.pick = pick;
      corro.duel = { who: 'player', text: next.options[pick].text, u: 0, cheer: 0 };
      // El desempate es sólo por contenido; sin compás, el remate va solo.
      if (r.free || n >= RAP.exchanges) this.resolveRap(true, null, false);
    }, next.options.length);
  }

  /** La entrada: cuatro pulsos con la base (o con el reloj, si no suena) y un solo toque en el cuarto. */
  private countRap(): void {
    const r = this.rap!;
    const { input, audio, rapPanel } = this.services;
    const now = performance.now();
    if (!r.count) {
      // Sin foco no empieza: nadie la ve.
      if (!this.focused) return;
      const after = now + COUNT.leadMs;
      r.count = { start: audio.nextBar(after) ?? after, seen: now };
      r.tap = null;
      rapPanel.open(`Tu remate · ${r.battle.turns.length + 1} de ${RAP.exchanges}`, this.rapScore());
    }
    const touched = input.pressedAt('interact');
    if (touched !== null) this.tapCount(touched);
    // Gasta las pulsaciones leídas: que no cierren luego lo que diga Vela.
    for (const name of TAP_KEYS) this.pressedAny([name]);
    const step = stepCount(r.count, now, r.tap);
    if (step === 'restart') return this.stopCount();
    r.count.seen = now;
    if (step !== 'wait') return this.resolveRap(step.beat, step.offset, true);
    const { start } = r.count;
    rapPanel.beat(pulsesAt(start, now));
    // La mano marca cada pulso: el mismo compás que los cuadros y que la base.
    this.player.kickFrame(now >= start && ((now - start) % BEAT_MS) / BEAT_MS < 0.4 ? 7 : 0, 5 * r.dir);
    this.corro!.duel!.u = Math.max(0, Math.min(0.99, (now - start) / (COUNT.pulses * BEAT_MS)));
  }

  /** Un toque durante la entrada. Sólo cuenta el primero, y no antes del primer pulso. */
  private tapCount(at: number): void {
    const r = this.rap;
    if (r?.count && r.tap === null && at >= r.count.start) r.tap = at;
  }

  /** Corta la entrada sin puntuar: vuelve a empezar en cuanto se siga. */
  private stopCount(): void {
    if (this.rap) this.rap.count = this.rap.tap = null;
  }

  private rapScore(): string {
    const { battle } = this.rap!;
    return `Tú ${pointsOf(battle)} · marca de ${rivalOf(battle.day)}: ${markOf(battle.day)}`;
  }

  /** Resuelto un intercambio: se guarda en el momento y, si era el último, se apunta y se paga una sola vez. */
  private resolveRap(beat: boolean, offset: number | null, counted: boolean): void {
    const { state, clock, audio, rapPanel } = this.services;
    const r = this.rap!;
    r.battle = answer(r.battle, r.pick!, beat);
    r.pick = r.count = r.tap = null;
    const i = r.battle.turns.length - 1;
    const s = scoreOf(r.battle, i);
    const level = crowdOf(s);
    const settled = settleBattle(state.rap, r.battle);
    state.rap = settled.state;
    if (settled.first) {
      if (settled.result === 'won') {
        state.addMood(RAP.mood, `rap:${r.battle.day}`);
        state.addReputation(reputationZone(state.locationId), REPUTATION_TRIGGERS['contest-won'].delta, `contest:rap:${r.battle.day}`);
      } else if (settled.result === 'tied') state.addMood(RAP.tieMood, `rap:${r.battle.day}`);
      this.velaNote('turno');
      clock.advanceMinutes(RAP.minutes);
    }
    this.persist();
    Object.assign(this.corro!.duel!, { u: 0, cheer: level, murmur: level === 0 });
    audio.corro(level);
    r.reactAt = this.time.now;
    const parts = [`Respuesta ${s.content} de 2`, ...(i > 0 && i < RAP.exchanges ? [`recurso ${s.change} de 1`] : []), ...(i < RAP.exchanges ? [`remate ${s.beat} de 1`] : [])];
    rapPanel.result(i < RAP.exchanges ? `Turno ${i + 1}: ${s.total} de ${s.max}` : 'Desempate', this.rapScore(), `${parts.join(' · ')}. ${counted ? `${tapText(offset)} · ` : ''}${RAP_LINES.crowd[level]}`, level >= 2, counted);
  }

  /** Vela explica el último intercambio y el resultado. Ya está apuntado y pagado (resolveRap). */
  private closeRap(why: readonly string[]): void {
    const { battle } = this.rap!;
    const edition = this.services.state.rap.editions[battle.day];
    this.corro!.cheerUntil = edition?.won || edition?.tied ? this.time.now + 2_500 : 0;
    this.endRap(...why, verdictOf(battle), edition?.won ? RAP_LINES.won : edition?.tied ? RAP_LINES.tied : RAP_LINES.lost);
  }

  /** Se acaba tu turno (hecho, dejado o cortado): cada cual a su sitio, tú a donde estabas y con los controles sueltos. */
  private endRap(...lines: string[]): void {
    const r = this.rap!;
    r.releasing = true;
    const { act } = this.corro!;
    this.corro!.duel = null;
    this.street?.moveGig(act.id, r.yields, act.pitch[r.yields]);
    this.stopWatching();
    if (this.below) this.lookBelow(0);
    this.services.rapPanel.close();
    this.services.input.releaseAll();
    this.persist();
    this.player.stopTraining(r.from.x, r.from.y, () => {
      this.rap = null;
      this.services.input.setContext({ action: null, back: false, busy: false });
    });
    this.services.dialogue.start(RAP_CAST[HOST], lines);
  }

  /**
   * Delante de un evento de calle: lo que ve y qué hace. Mirar encuadra el
   * corro (sin parar nada: el reloj y la pelea siguen); hablar, con quien esté
   * más cerca; irse, nada. Participar no existe todavía: cuando haya combate,
   * será otra opción aquí.
   */
  private approachEvent(view: StreetEventView): void {
    const phase = view.phaseNow === 'none' ? 'dispersing' : view.phaseNow;
    this.services.dialogue.ask(view.def.name, [view.def.lines.arrive[phase]], ['Mirar', 'Hablar con alguien', 'Irse'], (pick) => {
      if (pick === 0) this.watch(view);
      else if (pick === 1) {
        const who = view.nearestPerson(this.player.x, this.player.y);
        if (!who) return;
        // FIGHT-01: si quien está más cerca es la persona de la libreta, y se apunta gente, lleva las inscripciones.
        if (this.bookOf(who)) return this.talkBookmaker(view);
        this.startTalk(who);
        this.openDialogue(who.def.name, who.def.lines);
      }
    }, 2);
  }

  /**
   * CRIME-01 · has visto cómo intentan robar a alguien: avisarle, llamar a la policía o no meterte. Lo decide
   * StreetLife.intervene, que lo vuelve a comprobar al elegir (si mientras tanto se fue o pasó el momento, no hay
   * consecuencias). Avisar no abre nada: vas tú hasta la víctima y, al llegar, cuenta.
   */
  private witnessRobbery(): void {
    const { dialogue } = this.services;
    const seen = this.street?.witnessOffer(this.playerTile());
    if (!seen) return;
    const options = ['Avisar a la víctima', 'Llamar a la policía', 'No involucrarme'];
    const choices: WitnessChoice[] = ['warn', 'police', 'ignore'];
    const what = seen.consummated ? 'Le acaban de meter la mano en el bolsillo a alguien y el que lo ha hecho se aleja.' : 'Alguien se acerca demasiado a una persona distraída, con la mano cerca de su bolsillo.';
    dialogue.ask('Un robo', [what], options, (pick) => {
      const choice = choices[pick];
      const r = this.street?.intervene(choice, this.playerTile());
      if (!r?.ok) {
        if (choice !== 'ignore') dialogue.start('Un robo', ['Ya no hay nada que hacer: se ha ido o ha pasado el momento.']);
        return;
      }
      if (choice === 'police') {
        dialogue.start('Tú', [r.sent ? 'Llamas a la policía y cuentas lo que has visto. Una patrulla va hacia allí.' : 'Llamas a la policía y cuentas lo que has visto. Ahora mismo no tienen a nadie libre: queda apuntado.']);
      } else if (choice === 'warn' && this.street?.pickpocket.decidedVictim('warn')) {
        // No la tocas aún: vas solo hacia ella (Navigation.PathApproach); cualquier dirección te devuelve el control.
        this.approach = new PathApproach(getLocation(this.services.state.locationId));
        this.approachEnded = null;
      }
      this.persist();
    }, 2);
  }

  // ------------------------------------------ WORK-02: tareas del turno de Decathlon (systems/Jobs)

  /** El turno abierto si el jugador está en su lugar de trabajo; si no, null (fuera del turno o de la tienda, nada). */
  private shiftHere(): JobProgress | null {
    const p = this.services.state.job;
    return p?.open && jobDef(p.job).tasks && getLocation(this.services.state.locationId).workplace === p.job ? p : null;
  }

  /** Con una unidad en la mano, el perchero la recibe (o dice adónde va). True si se ha tratado como reposición. */
  private placeRestock(rack: string): boolean {
    const { state, dialogue } = this.services;
    const p = this.shiftHere();
    if (!p?.open?.tasks.restock.holding) return false;
    const r = placeRestockTask(p, rack);
    if (!r.ok) {
      dialogue.start('Tú', [r.reason]);
      return true;
    }
    state.setJob(r.progress);
    this.persist();
    const o = r.progress.open!;
    const next = nextRestock(o);
    dialogue.start('Tú', [`Colocado en «${rack}». Llevas ${o.tasks.restock.placed.length} de ${o.tasks.restock.items.length}.`, next ? `Siguiente: ${getGarment(next).name}, en la sala de personal.` : 'Reposición terminada.']);
    return true;
  }

  /** El cliente de running: el primer cliente de la tienda (no el personal) al que hablas en turno, una vez por turno. */
  private runnerCustomer(sprite: Phaser.GameObjects.Sprite): boolean {
    const p = this.shiftHere();
    if (!p?.open || p.open.tasks.runner.done || !(sprite instanceof Character)) return false;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
    return !!agent && agent.kind === 'visitor' && !agent.npc && !agent.staffRole;
  }

  /** Las tres opciones exactas; asesorar enseña dos zapatillas del catálogo real (una para empezar). Sin venta ni dinero. */
  private serveRunner(sprite: Phaser.GameObjects.Sprite): void {
    const { state, dialogue } = this.services;
    const p = this.shiftHere();
    if (!p || !(sprite instanceof Character)) return;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
    const shoes = getStore(jobDef(p.job).tasks!.store).stock.map((s) => getGarment(s.garment)).filter((g) => g.category === 'zapatillas');
    const models = [shoes.find((g) => g.startRunning), shoes.find((g) => !g.startRunning)].filter((g): g is NonNullable<typeof g> => !!g);
    const done = (score: number, lines: string[]): void => {
      const fresh = state.job;
      const r = fresh?.open ? serveRunnerTask(fresh, score) : null;
      if (!r?.ok) return;
      state.setJob(r.progress);
      this.persist();
      dialogue.start('Cliente', lines);
    };
    dialogue.ask('Cliente', ['Necesito unas zapatillas para empezar a correr. ¿Qué me recomiendas?'], ['Preguntar por el uso y la frecuencia', 'Recomendar directamente las más caras', 'Decir que no puedes ayudarle'], (i) => {
      if (i === 0) {
        dialogue.ask('Cliente', ['Voy a correr dos veces por semana.'], models.map((m) => `Recomendar: ${m.name}`), (j) => {
          if (models[j].startRunning) done(1, ['Perfecto, justo lo que buscaba para empezar. ¡Gracias por la ayuda!']);
          else done(0, ['Mmm, no sé si son para correr. Lo pensaré.']);
        });
        return;
      }
      if (i === 1) return done(-1, ['Buscaba algo más sencillo.']);
      done(-1, ['Vaya. Ya preguntaré a otra persona.']);
      // Se va, como cualquier cliente que acaba su visita.
      if (agent) agent.leaveSoon = true;
    });
  }

  // ------------------------------------------ ALLEY-01: el encargo del callejón (systems/AlleyErrand)

  /** Lo que se ofrece ahora en algún callejón de aquí (oferta o entrega), con su vista. */
  private alleyTarget(): { view: AlleyDealView; action: 'offer' | 'drop' } | null {
    if (!this.alleyDeals.length) return null;
    const { state } = this.services;
    const r = errandTarget(this.alleyDeals.map((v) => v.deal), state.alley, this.eventMinute(), state.absMinute(), this.playerTile());
    const view = r && this.alleyDeals.find((v) => v.deal === r.deal);
    return view ? { view, action: r.action } : null;
  }

  /** El vendedor te habla. Cada respuesta se revalida al elegir (el rato puede haberse cortado mientras tanto). */
  private alleyOffer(view: AlleyDealView): void {
    const { dialogue } = this.services;
    const first = errandTarget([view.deal], this.services.state.alley, this.eventMinute(), this.services.state.absMinute(), this.playerTile());
    if (first?.action !== 'offer' || !first.episode) return;
    const episode = first.episode;
    const title = 'Alguien esperando';
    this.alleyTalk = view;
    dialogue.ask(title, ['¿Quieres ganar algo de dinero? Es un encargo sencillo. Sin preguntas.'], ['¿Qué tengo que hacer?', 'No me interesa', 'Voy a llamar a la policía', 'Seguir mi camino'], (pick) => {
      if (pick === 0) return this.alleyTerms(view, episode, title);
      this.alleyTalk = null;
      if (pick === 1) this.alleyDecline(episode, title);
      else if (pick === 2) this.alleyReport(view, episode);
      // «Seguir mi camino»: se cierra y nada cambia; el rato sigue y te puedes ir ya.
    }, 3);
  }

  private alleyTerms(view: AlleyDealView, episode: string, title: string): void {
    const { state, dialogue } = this.services;
    dialogue.ask(title, ['Lleva este paquete cerrado al otro callejón. Te darán 60 €. Tienes hasta mañana por la noche.'], ['Aceptar encargo', 'Rechazar'], (pick) => {
      this.alleyTalk = null;
      if (pick !== 0) return this.alleyDecline(episode, title);
      // El rato sigue ahí, sin cortar: si se fueron mientras tanto, no hay a quién aceptárselo.
      const still = view.deal.episodeAt(this.eventMinute());
      const o = still && !still.interrupted && episodeKey(view.spot.id, still.start) === episode ? acceptErrand(state.alley, view.spot.id, episode, state.absMinute()) : null;
      if (!o?.ok) {
        dialogue.start(title, ['Déjalo. Otro día.']);
        return;
      }
      state.setAlley(o.state);
      this.persist();
      const to = ALLEY_SPOTS.find((s) => s.id === o.state.errand!.to)?.name ?? 'el otro callejón';
      dialogue.start('Tú', [`Guardas el paquete cerrado. Hay que llevarlo a ${to} antes de mañana a las 23:59.`]);
    }, 1);
  }

  private alleyDecline(episode: string, title: string): void {
    const { state, dialogue } = this.services;
    state.setAlley(declineErrand(state.alley, episode));
    this.persist();
    dialogue.start(title, ['Como quieras.']);
  }

  /**
   * Avisar a la policía: el rato queda denunciado (una vez), se corta con la dispersión de siempre (AlleyDeals.interrupt)
   * y se avisa de verdad (StreetLife.reportAlley → Police). La reputación, sólo si una patrulla acepta el aviso.
   */
  private alleyReport(view: AlleyDealView, episode: string): void {
    const { state, dialogue } = this.services;
    const r = reportErrand(state.alley, episode);
    if (!r.first) return;
    state.setAlley(r.state);
    view.deal.interrupt(this.eventMinute(), 'player', this.playerTile());
    const call = this.street?.reportAlley(this.playerTile());
    if (call?.sent) state.addReputation(reputationZone(state.locationId), REPUTATION_TRIGGERS['alley-report'].delta, `alley-report:${episode}`);
    this.persist();
    dialogue.start('Tú', [call?.sent ? 'Llamas a la policía y cuentas lo que pasa en el callejón. Una patrulla viene hacia aquí.' : 'Llamas a la policía y cuentas lo que pasa en el callejón. Ahora mismo no tienen a nadie libre: queda apuntado.']);
  }

  /** Entregar en el destino: entrega y cobro en una sola transición (GameState.deliverAlley). */
  private alleyDrop(view: AlleyDealView): void {
    const { state, dialogue } = this.services;
    const r = state.deliverAlley(view.spot.id);
    if (!r.ok) {
      dialogue.start(view.spot.name, [r.reason ?? 'Aquí no hay nadie esperando nada.']);
      return;
    }
    this.persist();
    dialogue.start(view.spot.name, ['Alguien sale de la sombra, coge el paquete sin mirarlo y te pone unos billetes en la mano.', `Te pagan ${euros(ERRAND.pay)}.`]);
  }

  /** CRIME-01 · Se acaba el acercamiento automático (llegó, el jugador tomó el control, sin víctima, sin camino o sin tiempo). */
  private endApproach(why: ApproachEnd): void {
    if (!this.approach) return;
    this.approach = null;
    this.approachEnded = why;
    // Sin llegar (el jugador tomó el control, la víctima se fue, sin camino o sin tiempo): la interacción se cancela.
    // El aviso no se entrega ni cuenta, ni se vuelve a ofrecer (la decisión ya está tomada).
    if (why !== 'arrived' && !this.approachTo) this.street?.pickpocket.dropWarning();
    this.approachTo = null;
    // Con la dirección del jugador, este mismo frame ya manda la suya: no se le para.
    if (why !== 'manual') this.player.halt();
  }

  /** Para las pruebas (scripts/qa/e2e.mjs): si va solo hacia la víctima y cómo acabó el último. */
  get approachState(): { active: boolean; end: ApproachEnd | null } {
    return { active: this.approach !== null, end: this.approachEnded };
  }

  /**
   * Delante de una emergencia (systems/Emergencies): lo que se ve y qué hacer. Con humo y sin aviso, llamar al 112
   * adelanta la salida de la dotación (se guarda, una vez); con aviso, la llamada sólo lo confirma. Mirar encuadra la
   * fachada sin parar nada; hablar, con quien esté más cerca.
   */
  private approachEmergency(view: EmergencyView): void {
    const { state, dialogue } = this.services;
    const phase = view.phaseNow;
    if (phase === 'none') return;
    const options = phase === 'smoke' || phase === 'responding' ? ['Llamar al 112', 'Mirar', 'Hablar con alguien', 'Irse'] : ['Mirar', 'Hablar con alguien', 'Irse'];
    dialogue.ask(view.def.name, [view.def.lines.arrive[phase]], options, (pick) => {
      const choice = options[pick];
      if (choice === 'Llamar al 112') {
        const now = state.day * 1440 + this.services.clock.minuteOfDay;
        const call = callEmergency(view.def, now, state.events.eventFlags);
        if (call) {
          state.events.eventFlags[call.flag] = call.minute;
          this.persist();
        }
        dialogue.start(view.def.name, [call ? view.def.lines.call : view.def.lines.called]);
      } else if (choice === 'Mirar') this.watch(view);
      else if (choice === 'Hablar con alguien') {
        const who = view.nearestPerson(this.player.x, this.player.y);
        if (!who) return;
        this.startTalk(who);
        this.openDialogue(who.def.name, who.def.lines);
      }
    }, options.length - 1);
  }

  // ------------------------------------------------------------ FIGHT-01 · pelear en el patio

  /** Minutos absolutos de systems/StreetEvents (día × 1440 + minuto del día). */
  private eventMinute(): number {
    return this.services.state.day * 1440 + this.services.clock.minuteOfDay;
  }

  /** La pelea de la que este sprite es el organizador, si ahora se apunta gente (corro formándose o descanso). */
  private bookOf(sprite: Character): StreetEventView | undefined {
    return this.streetEvents.find((v) => (v.phaseNow === 'gathering' || v.phaseNow === 'break') && v.isBookmaker(sprite));
  }

  private talkBookmaker(view: StreetEventView): void {
    const { dialogue } = this.services;
    const night = view.event.nightAt(this.eventMinute());
    dialogue.ask('La persona de la libreta', [`Esta noche, ${night.fighters[0].nickname} contra ${night.fighters[1].nickname}. ¿Qué quieres?`],
      ['Ver la pelea', 'Apuntarme a la siguiente pelea', 'Preguntar por las reglas', 'Marcharme'], (pick) => {
        if (pick === 0) this.watchFight(view);
        else if (pick === 1) this.signUpFight(view);
        else if (pick === 2) dialogue.start('La persona de la libreta', FIGHT_RULES);
      }, 3);
  }

  /** Ver la pelea: el jugador va andando (Navigation.PathApproach) a un sitio libre junto al corro; cualquier dirección lo corta. */
  private watchFight(view: StreetEventView): void {
    const loc = getLocation(this.services.state.locationId);
    const spot = view.watchSpot(loc, this.playerTile());
    const night = view.event.nightAt(this.eventMinute());
    const names: Readonly<Record<string, string>> = { gathering: 'se forma el corro', fight: 'asalto en marcha', break: 'descanso entre asaltos', dispersing: 'se acaba', none: 'nada' };
    this.services.announcer.say(`${night.fighters[0].nickname} (rojo) contra ${night.fighters[1].nickname} (azul) · ${names[view.phaseNow]}`);
    if (!spot || !tilePath(loc, this.playerTile(), spot)) return;
    this.approach = new PathApproach(loc);
    this.approachTo = spot;
    this.approachEnded = null;
  }

  /** Lo que el jugador tiene a medias y no casa con pelear. */
  private fightBusy(): string | null {
    const { state } = this.services;
    if (this.spar || this.workout || this.court || this.pitch || this.player.isBusyTraining) return 'Ya estás con otra cosa.';
    if (state.ride.phase !== 'ON_FOOT') return 'Primero bájate de la bici.';
    if (state.delivery?.active) return 'Tienes un reparto a medias.';
    return null;
  }

  private signUpFight(view: StreetEventView): void {
    const { state, dialogue } = this.services;
    const t = this.eventMinute();
    const night = view.event.nightAt(t);
    // HEALTH-01: en estado crítico no se apunta a pelear, como en el gimnasio.
    const weak = state.exerciseBlocker();
    if (weak) return dialogue.start('La persona de la libreta', [weak]);
    const r = fightSignUp({ night, t, energy: state.energy, hunger: state.hunger, busy: this.fightBusy(), entry: state.streetFight });
    if (!r.ok) return dialogue.start('La persona de la libreta', [r.reason]);
    state.streetFight = r.entry;
    this.persist();
    dialogue.start('La persona de la libreta', [`Apuntado para el asalto ${r.entry.round + 1}, contra ${night.fighters[1].nickname}. No te alejes: te llamo al empezar.`]);
  }

  /**
   * Cada frame en el sitio de la pelea: la inscripción de esta noche. Llega su asalto (y el jugador está cerca): a
   * pelear. Suena el vigía o se retira la pelea: interrumpida. No está o la noche ya pasó: retirada. Peleando al
   * cargar la partida: el combate sigue donde se guardó (con sus tiradas ya hechas).
   */
  private tickFightEntry(view: StreetEventView, t: number): void {
    const e = this.services.state.streetFight;
    if (!e || this.fight || e.settled || (e.status !== 'signed' && e.status !== 'fighting')) return;
    const night = view.event.nightAt(t);
    if (night.day !== e.day) return this.settleStreetFight('retired', ['La noche de la pelea ya pasó y no te presentaste.']);
    if (!night.happens || raided(night, t)) return this.settleStreetFight('interrupted', ['Se acabó la pelea antes de tu asalto. Nadie cobra nada.']);
    if (e.status === 'signed' && t < night.rounds[e.round][0]) return;
    const me = this.playerTile();
    const a = view.def.area;
    const near = me.tx >= a.tx - 4 && me.tx <= a.tx + a.w + 4 && me.ty >= a.ty - 4 && me.ty <= a.ty + a.h + 4;
    if (e.status === 'signed' && (!near || this.fightBusy())) return this.settleStreetFight('retired', ['Te llamaron para tu asalto y no estabas. Cuenta como retirada.']);
    this.startStreetFight(view, night);
  }

  /** Liquida una vez (premio y energía) y lo guarda; lo que ya se liquidó no vuelve a pagar ni a cansar. */
  private settleStreetFight(outcome: Outcome, lines: readonly string[]): void {
    const { state } = this.services;
    const e = state.streetFight;
    const r = e && settleFight(e, outcome, state.energy);
    if (!r) return;
    state.streetFight = r.entry;
    if (r.money) state.as('Pelea · Patio de atrás', () => { state.money += r.money; });
    state.energy = r.energy;
    // LIFE-02: perder baja el ánimo una vez por inscripción. Retirarse, empatar o la redada no son derrota (StreetFight.Outcome).
    if (outcome === 'lost') state.addMood(-8, `fight:${r.entry.day}:${r.entry.round}`);
    this.persist();
    if (lines.length) this.services.dialogue.start('Patio de atrás', lines);
  }

  private startStreetFight(view: StreetEventView, night: Night): void {
    const { state, dialogue, menu, input } = this.services;
    const e = state.streetFight!;
    const [red, blue] = view.def.fighters;
    const ring = view.event.ring;
    const bout = e.bout ?? createStreetBout(hashSeed(view.def.id, night.day, e.round, 'player'), red.tx, blue.tx, ring[0].tx, ring[ring.length - 1].tx);
    state.streetFight = { ...e, status: 'fighting', bout };
    if (this.approach) this.endApproach('manual');
    dialogue.close();
    if (menu.isOpen) menu.close();
    const fight = { view, night, bout, raidMs: raidAfterMs(night, night.rounds[e.round][0], 1000 / GAME_MINUTES_PER_REAL_SECOND), ready: false, from: { x: this.player.x, y: this.player.y }, releasing: false, hud: 0, rival: night.fighters[1].nickname, blocked: false };
    this.fight = fight;
    input.releaseAll();
    this.persist();
    // Al corro andando, por tiles que se andan (como a la academia); sin camino, derecho a su sitio sin cruzar nada sólido.
    const loc = getLocation(state.locationId);
    const path = tilePath(loc, this.playerTile(), red) ?? [red];
    this.player.startTraining(red.tx * TILE + TILE / 2, (red.ty + 1) * TILE, 'right', 'boxing-guard', false, false,
      path.map((p) => ({ x: p.tx * TILE + TILE / 2, y: (p.ty + 1) * TILE })), () => {
        if (this.fight !== fight) return;
        fight.ready = true;
        this.services.fightPanel.open(`${view.def.name} · Tú contra ${fight.rival}`);
      });
  }

  private updateFight(time: number, delta: number): void {
    const f = this.fight;
    if (!f || f.releasing) return;
    const { state, input, fightPanel } = this.services;
    input.setContext({ action: null, back: false, busy: false });
    this.prompt.setVisible(false);
    this.services.hint.hide();
    const b = f.bout;
    const red = f.view.def.fighters[0];
    if (!f.ready || this.services.clock.isPaused || document.hidden) {
      f.view.renderDuel(f.night, b.ox, 8, 0, time);
      return;
    }
    const dt = Math.min(50, Math.max(0, delta));
    const loc = getLocation(state.locationId);
    // Entre los dos, sólo tiles que se andan: con algo sólido en medio no hay golpe.
    let clear = true;
    for (let tx = Math.floor(b.px); tx <= Math.ceil(b.ox); tx++) if (!isWalkable(loc, tx, red.ty)) clear = false;
    const fore = this.heldAny('kickFore', 'right', 'rightAlt');
    const back = this.heldAny('kickBack', 'left', 'leftAlt');
    const retire = this.pressedAny(['cancel', 'cancelAlt', 'fightQuit']);
    const attack = this.pressedAny(['fightHit']);
    // El aviso del vigía, en su momento del asalto (StreetFight.raidAfterMs): corta el combate antes que cualquier golpe.
    // También si alguien deshace el corro a mano (herramientas de desarrollo: StreetEvent.devResolve).
    const now = this.eventMinute();
    const raidNow = raided(f.view.event.nightAt(now), now);
    const events: FightEvent[] = (raidNow || (f.raidMs !== null && b.t + dt >= f.raidMs)) && !retire
      ? endBout(b, 'interrupted')
      : stepStreetBout(b, dt, { move: fore === back ? 0 : fore ? 1 : -1, attack, guard: this.heldAny('advance', 'fightGuard'), retire, energy: state.energy, clear });
    // Poses: las de la pelea de siempre (guardia 8, golpe 9; el rival, además, encaja 10 o se cubre 28).
    const recent = (at: number | null): boolean => at !== null && b.t - at < FIGHT.showMs;
    this.player.kickFrame(recent(b.lastP) ? 9 : 8, Math.round((b.px - red.tx) * TILE), b.guard ? 1 : 0);
    const hitBy = [...events].reverse().find((ev) => ev.kind === 'hit');
    if (hitBy?.kind === 'hit') f.blocked = hitBy.who === 'p' ? hitBy.blocked : f.blocked;
    f.view.renderDuel(f.night, b.ox, recent(b.lastO) ? 9 : recent(b.lastP) ? (f.blocked ? 28 : 10) : 8, recent(b.lastO) ? 4 : 0, time);
    for (const ev of events) {
      if (ev.kind === 'far') fightPanel.say('No llegas: acércate (D o ▶).', false);
      else if (ev.kind === 'hit') {
        fightPanel.say(ev.who === 'p' ? (ev.blocked ? `${f.rival} se cubre: −${ev.damage}.` : `¡Le das! −${ev.damage}.`) : ev.blocked ? `Te cubres a tiempo: −${ev.damage}.` : `Te alcanza: −${ev.damage}.`, ev.who === 'p' ? !ev.blocked : ev.blocked);
        this.persist();
      } else if (ev.kind === 'end') this.finishStreetFight(ev.outcome);
    }
    if (!f.releasing && time - f.hud > 80) {
      fightPanel.render(b, f.rival);
      this.services.hud.setClockMode('paused');
      f.hud = time;
    }
  }

  /** Fin del combate (una vez): liquida, suelta los controles y el jugador vuelve andando adonde estaba. */
  private finishStreetFight(outcome: Outcome): void {
    const f = this.fight;
    if (!f || f.releasing) return;
    f.releasing = true;
    const b = f.bout;
    const lines: Readonly<Record<Outcome, string>> = {
      won: `Ganas a ${f.rival} (${b.p}–${b.o}). La libreta paga ${FIGHT.prize} €.`,
      lost: `${f.rival} te gana (${b.p}–${b.o}). Sin premio, y lo notas.`,
      retired: 'Te retiras. Sin premio; el corro sigue a lo suyo.',
      draw: `Se acaba el tiempo igualados (${b.p}–${b.o}). Nadie gana.`,
      interrupted: '¡Silba el vigía! Se acaba todo: cada cual por su lado. Sin premio.',
    };
    this.settleStreetFight(outcome, []);
    // Con el aviso del vigía, el reloj llega hasta él: el corro se deshace como siempre (StreetEvents.scatter no se toca).
    if (outcome === 'interrupted' && f.night.raidAt !== null) this.services.clock.advanceMinutes(Math.max(0, f.night.raidAt - this.eventMinute()));
    this.services.fightPanel.close();
    this.services.input.releaseAll();
    this.player.kickFrame(8, Math.round((b.px - f.view.def.fighters[0].tx) * TILE));
    this.player.stopTraining(f.from.x, f.from.y, () => {
      this.fight = null;
      this.persist();
      this.services.dialogue.start('Patio de atrás', [lines[outcome]]);
    });
  }

  /** Salir de la escena peleando (cambiar de sitio): cuenta como retirada, una vez, antes de la transición. */
  private abandonStreetFight(): void {
    const f = this.fight;
    if (!f) return;
    this.fight = null;
    if (!f.releasing) this.settleStreetFight('retired', []);
    this.services.fightPanel.close();
  }

  private watch(view: { readonly ringRect: Phaser.Geom.Rectangle }): void {
    const r = view.ringRect;
    const cam = this.cameras.main;
    this.watching = true;
    // followOffset se resta al objetivo: para centrar el corro, la distancia del jugador al corro (con el mismo CAMERA_LOOK_UP de siempre).
    this.tweens.add({ targets: cam.followOffset, x: this.player.x - r.centerX, y: this.player.y - r.centerY + CAMERA_LOOK_UP, duration: 600, ease: 'Sine.easeInOut' });
  }

  /** Si la ventana tiene el foco: sin él, la entrada del corro no empieza. */
  private focused = true;

  /** Cuánto puede asomarse ahora la cámara por debajo del mapa (px): sólo en tu turno del corro, en vertical. */
  private below = 0;

  private lookBelow(px: number): void {
    const cam = this.cameras.main;
    this.tweens.add({
      targets: this, below: px, duration: 500, ease: 'Sine.easeInOut',
      onUpdate: () => {
        const b = cam.getBounds();
        cam.setBounds(b.x, b.y, b.width, this.mapHeight + (Math.max(this.mapHeight, cam.height / cam.zoom) - this.mapHeight) / 2 - b.y + this.below);
      },
    });
  }

  private stopWatching(): void {
    this.watching = false;
    this.tweens.killTweensOf(this.cameras.main.followOffset);
    this.tweens.add({ targets: this.cameras.main.followOffset, x: 0, y: CAMERA_LOOK_UP, duration: 350, ease: 'Sine.easeOut' });
  }

  /** Si esta persona vive en la calle (data/streetSurvival.ts): su agente, con quién es. */
  private survivorOf(sprite: Phaser.GameObjects.Sprite): StreetWalker | undefined {
    if (!(sprite instanceof Character)) return undefined;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined) as StreetWalker | undefined;
    return agent?.kind === 'street' && agent.survivor ? agent : undefined;
  }

  /**
   * Hablar con quien vive en la calle (systems/StreetSurvival): a veces no le
   * apetece; si no, saluda (como a alguien conocido si ya habéis hablado) y, si
   * está pidiendo, pide. Se puede charlar un poco, darle una moneda o seguir.
   * Lo que habéis hablado y las monedas se guardan (EventMemory, como con los
   * personajes con nombre): la próxima vez se acuerda y no repite lo mismo.
   */
  private talkSurvivor(speaker: string, sprite: Phaser.GameObjects.Sprite, agent: StreetWalker): void {
    const s = agent.survivor!;
    const { state, dialogue } = this.services;
    const key = memoryKey(s);
    const memory = state.events.importantNPCsMet[key];
    const opening = openingFor(s, agent.state, { day: state.day, hour: state.hour, minute: state.minute }, memory);
    if (opening.closed) {
      dialogue.start(speaker, opening.lines);
      return;
    }
    const remember = (coin: boolean): void => {
      const met = (state.events.importantNPCsMet[key] ??= { name: s.label, firstDay: state.day, lastDay: state.day, encounters: 0, affinity: 0 });
      met.encounters += 1;
      met.lastDay = state.day;
      if (coin) met.affinity += 1;
      this.persist();
    };
    const options = [
      { id: 'chat', label: 'Charlar un poco' },
      ...(state.money >= SURVIVOR_COIN ? [{ id: 'coin', label: `Darle una moneda (${SURVIVOR_COIN.toFixed(2).replace('.', ',')} €)` }] : []),
      { id: 'bye', label: 'Seguir mi camino' },
    ];
    dialogue.ask(speaker, [opening.lines.join(' ')], options.map((o) => o.label), (i) => {
      const pick = options[i].id;
      if (pick === 'bye') {
        remember(false);
        return;
      }
      this.startTalk(sprite);
      if (pick === 'coin') {
        state.as(`Moneda · ${s.label}`, () => { state.money = Math.round((state.money - SURVIVOR_COIN) * 100) / 100; });
        dialogue.start(speaker, [thanksLine(s, memory)]);
        remember(true);
      } else {
        dialogue.start(speaker, [chatLine(s, memory)]);
        remember(false);
      }
    });
    this.chatEnd = () => {
      remember(false);
      dialogue.close();
    };
  }

  /** Lo que ofrece esta persona si es personal de un local con servicio (data/services.ts). */
  private offerOf(sprite: Phaser.GameObjects.Sprite): OfferId | undefined {
    if (!(sprite instanceof Character)) return undefined;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
    if (agent?.staffRole) return identity(agent.staffRole).offers;
    // CV-08A · quien vende en una manta o una bandeja (data/streetActs.ts `offers`), sólo con el puesto montado.
    return this.vendorOf(sprite)?.gig?.def.offers;
  }

  /** CV-08A · el agente de la calle que vende ahora mismo en su puesto (montado, no llegando ni recogiendo), o undefined. */
  private vendorOf(sprite: Phaser.GameObjects.Sprite): StreetWalker | undefined {
    if (!(sprite instanceof Character) || !this.street) return undefined;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined) as StreetWalker | undefined;
    return agent && this.street.agents.includes(agent) && agent.gig?.def.offers && agent.staying && !agent.vanish && workingAct(agent.state) ? agent : undefined;
  }

  /** Personal de un local (tiene puesto): quien atiende el mostrador, venda algo o no. */
  private attends(sprite: Phaser.GameObjects.Sprite): boolean {
    if (!(sprite instanceof Character)) return false;
    return this.crowdViews.some((v) => !!v.agentOf(sprite)?.staffRole);
  }

  /** Un agente de policía de la calle (patrulla o puesto del partido, systems/Police), no personal de un local. */
  private officerOf(sprite: Phaser.GameObjects.Sprite): boolean {
    if (!(sprite instanceof Character)) return false;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
    return !!agent && !agent.staffRole && isPolice(agent.role);
  }

  private openDialogue(speaker: string, lines: readonly string[]): void {
    this.services.dialogue.start(speaker, lines);
  }

  /**
   * VID-03 F4 · la microhistoria pendiente: elegibles como opciones y «Ahora no» (cancelar, no la gasta). ask no tiene
   * opciones deshabilitadas, así que las bloqueadas no salen y su motivo va en una línea. `onLater`: lo que sigue a
   * «Ahora no» (el menú del personal); sin él, cierra.
   */
  private askMicroStory(name: string, offer: NonNullable<ReturnType<Services['state']['microOffer']>>, onLater?: () => void): void {
    const open = offer.options.filter((o) => o.blocked === null);
    const blocked = offer.options.filter((o) => o.blocked !== null).map((o) => `(${o.label}: ${o.blocked})`);
    this.services.dialogue.ask(name, [offer.pitch, ...(blocked.length ? [blocked.join(' ')] : [])], [...open.map((o) => o.label), 'Ahora no'], (i) => {
      if (i >= open.length) {
        onLater?.();
        return;
      }
      this.openDialogue(name, [this.services.state.chooseStory(offer.storyId, open[i].id).message]);
    }, open.length);
  }

  /**
   * La charla de calle con esta persona (systems/Chat): una persona anónima de la calle o de un local, o un personaje
   * con rutina que tiene voz propia (data/chatNamed.ts). Con el resto (personal con nombre, vigilantes...), no hay:
   * dicen lo suyo de siempre.
   */
    /**
   * La charla de calle con esta persona.
   *
   * Prompt 57:
   * los Named Characters reciben también su perfil social persistente.
   */
  private conversationWith(
    sprite: Phaser.GameObjects.Sprite,
  ): Conversation | null {
    if (
      !(sprite instanceof Character)
    ) {
      return null;
    }

    const {
      state,
    } = this.services;

    const w =
      weatherAt(
        state.day,
        state.hour +
          state.minute /
            60,
      );

    const when = {
      day:
        state.day,

      hour:
        state.hour,

      minute:
        state.minute,

      weather:
        weatherKind(
          w,
        ),
    };

    const tile = {
      tx:
        Math.floor(
          sprite.x /
            TILE,
        ),

      ty:
        Math.floor(
          sprite.y /
            TILE,
        ),
    };

    const place =
      placeOf(
        state.locationId,

        zoneAt(
          state.locationId,
          tile.tx,
          tile.ty,
        )?.type,
      );

    // ============================================================
    // NAMED CHARACTER
    // ============================================================

    const named =
      this.characters.find(
        (c) =>
          c.sprite ===
          sprite,
      );

    if (named) {
      const id =
        named.def.npc;

      /*
       * Por ahora sólo los personajes con una voz dinámica
       * definida en chatNamed utilizan Conversation.
       *
       * Esto conserva el comportamiento anterior.
       */
      if (
        !NAMED_VOICES[
          id
        ]
      ) {
        return null;
      }

      /*
       * Sistema antiguo.
       *
       * Lo mantenemos para compatibilidad con partidas anteriores.
       */
      const met =
        state.events
          .importantNPCsMet[
          id
        ];

      /*
       * Prompt 57.
       */
      const social =
        state.socialOf(
          id,
        );

      /*
       * Migración suave.
       *
       * Si esta partida ya conocía al personaje antes del Prompt 57,
       * conservamos como mínimo el número de encuentros anterior.
       *
       * No inventamos attraction, romance o trust.
       */
      if (
        met &&
        social.encounters <
          met.encounters
      ) {
        social.encounters =
          met.encounters;
      }

      // Con perfil social manda Social; importantNPCsMet sólo para partidas sin él (systems/Social.namedRelationLevel).
      const rel =
        namedRelationLevel(
          social,
          state.social[id] !== undefined,
          met,
        );

      // Su historia (systems/Story): lo vivido abre frases, su ánimo de hoy manda y quizá saca algo primero.
      const story =
        this.storyOf(
          id,
        );

      const storyDef =
        STORIES[
          id
        ];

      const told =
        story &&
        storyDef
          ? {
              flags:
                chatFlags(
                  story,
                ),

              mood:
                chatMood(
                  story,
                ),

              opener:
                openerFor(
                  story,
                  storyDef,
                  social,
                  this.storyNow(),
                  state.day,
                  // FUN-06 · Si comenta algo de tu casa, queda anotado: no lo repetirá en otra visita.
                  // Sobre la misma historia que sigue usando la charla, para que nada la pise después con una copia vieja.
                  (upgrade) => {
                    noteEvent(story, seenEvent(upgrade), this.storyNow());
                    this.saveStory(id, story);
                  },
                ),
            }
          : {};

      // FUN-07 · Si te ve con otra ropa (y hace días que no te la comenta), lo dice: por tu conjunto si el sitio y la
      // hora le pegan, o sólo el cambio. Delante de su charla, si su historia no tenía otra cosa que sacar.
      // Con algo de su historia que decir, la ropa espera a otra charla (no se anota como vista).
      let remark = {};
      if (!('opener' in told && told.opener)) {
        const look = lookRemark(state.outfits, id, state.appearanceOf('player'), { place, hour: state.hour, day: state.day });
        state.outfits = look.state;
        if (look.line) remark = { opener: look.line };
      }

      return new Conversation(
        {
          who:
            id,

          named:
            id,

          role:
            named.now?.moving
              ? 'stroller'
              : 'park-talk',

          place,

          group:
            false,

          rel,

          social,

          ...told,

          ...remark,

          ...when,
        },

        this.chatLog,
      );
    }

    // ============================================================
    // NPC ANÓNIMO
    // ============================================================

    const agent =
      this.crowdViews
        .map(
          (v) =>
            v.agentOf(
              sprite,
            ),
        )
        .find(
          (a) =>
            a !==
            undefined,
        );

    if (
      !agent ||
      agent.npc ||
      agent.staffRole ||
      // La gente de un trapicheo (world/AlleyDealView) no charla: dice su frase seca y se va.
      agent.role.startsWith('alley-')
    ) {
      return null;
    }

    const key =
      `c:${state.locationId}:${agent.id}`;

    const together =
      agent.leader !==
        undefined ||
      [
        ...(
          this.crowd
            ?.agents ??
          []
        ),

        ...(
          this.street
            ?.agents ??
          []
        ),
      ].some(
        (o) =>
          o.leader ===
          agent,
      );

    return new Conversation(
      {
        who:
          key,

        identity:
          agent.look,

        role:
          agent.role,

        state:
          agent.state,

        place,

        group:
          together,

        rel:
          this.chatLog.chatsWith(
            key,
          ) > 0
            ? 1
            : 0,

        // FUN-04 · a veces cuenta un evento de la ciudad de hoy o mañana (la primera vez que se le habla).
        news: eventGossip(key, this.chatLog.chatsWith(key) === 0, this.clockNow()),

        ...when,
      },

      this.chatLog,
    );
  }

  /**
   * Una vuelta de conversación.
   *
   * Prompt 57:
   * después de cada acción social sincronizamos el perfil con GameState,
   * para no perder un coqueteo, contacto o cita si el juego se cierra
   * antes de terminar toda la conversación.
   */
  private say(
    speaker: string,
    sprite: Phaser.GameObjects.Sprite,
    talk: Conversation,
    turn: ChatTurn,
    namedId?: string,
  ): void {
    const {
      dialogue,
    } = this.services;

    // ------------------------------------------------------------
    // FIN NATURAL DE LA CONVERSACIÓN
    // ------------------------------------------------------------

    if (
      turn.options.length ===
      0
    ) {
      dialogue.start(
        speaker,
        turn.lines,
      );

      this.noteMeeting(
        talk,
        namedId,
      );

      return;
    }

    // ------------------------------------------------------------
    // ELECCIÓN DEL JUGADOR
    // ------------------------------------------------------------

    // Un regalo de la bolsa (systems/Gifts), a alguien con nombre: una opción más, al final.
    const gifts = namedId && NAMED_VOICES[namedId] ? giftsIn(this.services.state.wallet) : [];
    // VID-09: con un plato casero en la bolsa y ella contigo en la quedada de tu casa (systems/HomeGathering).
    const meal = !!namedId && !!NAMED_VOICES[namedId] && (this.services.state.wallet.inventory[MEAL] ?? 0) > 0
      && playerInGathering(this.services.state.socialEvents, namedId, this.services.state.locationId, Math.floor(this.absMinute()));
    const extras = [...(gifts.length ? ['Dar un regalo'] : []), ...(meal ? ['Compartir comida'] : [])];

    dialogue.ask(
      speaker,

      [
        turn.lines.join(
          ' ',
        ),
      ],

      [...turn.options.map((o) => o.label), ...extras],

      (i) => {
        if (i >= turn.options.length) {
          if (extras[i - turn.options.length] === 'Compartir comida') this.offerMeal(speaker, sprite, talk, namedId!);
          else this.offerGift(speaker, sprite, talk, namedId!);
          return;
        }
        /*
         * Elegir una respuesta cierra DialogueSystem temporalmente.
         * Volvemos a parar al NPC antes de continuar.
         */
        this.startTalk(
          sprite,
        );

        const option =
          turn.options[
            i
          ];

        const nextTurn =
          talk.choose(
            option.id,
          );

        /*
         * Persistir inmediatamente los cambios sociales.
         */
        this.syncSocialProfile(
          talk,
          namedId,
        );

        this.say(
          speaker,
          sprite,
          talk,
          nextTurn,
          namedId,
        );
      },
    );

    // ------------------------------------------------------------
    // EL JUGADOR CIERRA MANUALMENTE CON ESC / Q
    // ------------------------------------------------------------

    this.chatEnd =
      () => {
        this.noteMeeting(
          talk,
          namedId,
        );

        dialogue.close();
      };
  }

  /**
   * Dar un regalo (systems/Gifts). La charla se da por terminada antes (noteMeeting la anota con lo hablado) y el regalo
   * va encima del perfil ya guardado: así la copia del perfil que llevaba la conversación no lo pisa al cerrar.
   */
  private offerGift(speaker: string, sprite: Phaser.GameObjects.Sprite, talk: Conversation, id: string): void {
    const { state, dialogue } = this.services;
    this.noteMeeting(talk, id);
    this.startTalk(sprite);
    // Esc ya no vuelve a anotar la charla: sólo cierra.
    this.chatEnd = () => dialogue.close();
    const blocked = giftBlocker(state.socialOf(id), state.day);
    if (blocked) {
      dialogue.start(speaker, [blocked]);
      return;
    }
    const gifts = giftsIn(state.wallet);
    dialogue.ask(speaker, ['¿Qué le das?'], [...gifts.map((g) => `${getItem(g.id).name} (llevas ${g.qty})`), 'Nada, otro día'], (i) => {
      this.startTalk(sprite);
      if (i >= gifts.length) return;
      const r = giveGift(state.socialOf(id), state.wallet, gifts[i].id, { day: state.day, hour: state.hour, minute: state.minute });
      if (r.ok) {
        state.wallet = r.wallet;
        state.setSocialProfile(id, r.profile);
        this.persist();
      }
      dialogue.start(speaker, r.ok ? [r.message, '¿Para mí? No hacía falta... Gracias, de verdad. Me lo quedo.'] : [r.message]);
    }, gifts.length);
  }

  /** VID-09 · Compartir comida (systems/Gifts.shareMeal), con el mismo cierre de charla que el regalo. */
  private offerMeal(speaker: string, sprite: Phaser.GameObjects.Sprite, talk: Conversation, id: string): void {
    const { state, dialogue } = this.services;
    this.noteMeeting(talk, id);
    this.startTalk(sprite);
    this.chatEnd = () => dialogue.close();
    const blocked = mealBlocker(state.socialOf(id), state.wallet, state.day);
    if (blocked) {
      dialogue.start(speaker, [blocked]);
      return;
    }
    const n = state.wallet.inventory[MEAL] ?? 0;
    const ask = n >= 2 ? `Llevas ${n} platos caseros. ¿Coméis juntos? (uno para cada uno)` : 'Llevas un plato casero. ¿Se lo das?';
    let done = false;
    dialogue.ask(speaker, [ask], ['Compartir', 'Ahora no'], (i) => {
      this.startTalk(sprite);
      if (i !== 0 || done) return;
      done = true;
      // Se revalida al aplicar: pudo cambiar la bolsa o el día mientras se elegía.
      const r = shareMeal(state.socialOf(id), state.wallet, { day: state.day, hour: state.hour, minute: state.minute });
      if (r.ok) {
        state.wallet = r.wallet;
        state.energy += r.energy;
        state.setSocialProfile(id, r.profile);
        this.persist();
      }
      dialogue.start(speaker, r.lines);
    }, 1);
  }

  /**
   * Copia al GameState el perfil social actual de la conversación.
   *
   * No incrementa encuentros: eso sólo ocurre una vez cuando la charla
   * termina en noteMeeting().
   */
  private syncSocialProfile(
    talk: Conversation,
    id?: string,
  ): void {
    if (
      !id ||
      !NAMED_VOICES[
        id
      ] ||
      !talk.socialChanged
    ) {
      return;
    }

    const profile =
      talk.social;

    if (!profile) {
      return;
    }

    const before =
      this.services.state.socialOf(
        id,
      );

    this.services.state
      .setSocialProfile(
        id,
        profile,
      );

    this.phoneFromTalk(
      id,
      before,
      profile,
    );

    /*
     * Una acción importante debe sobrevivir aunque el jugador
     * cierre LifeSim antes de que termine toda la conversación.
     */
    this.persist();
  }

  /**
   * Al terminar una charla con un Named Character:
   *
   * - mantiene importantNPCsMet para compatibilidad;
   * - suma exactamente un encuentro social;
   * - guarda las estadísticas del Prompt 57;
   * - persiste la partida.
   */
  private noteMeeting(
    talk: Conversation,
    id?: string,
  ): void {
    const named =
      this.characters.find(
        (c) =>
          c.def.npc ===
          id,
      );

    if (
      !named ||
      !id ||
      !NAMED_VOICES[
        id
      ]
    ) {
      return;
    }

    const {
      state,
    } = this.services;

    // ============================================================
    // SISTEMA LEGACY
    // ============================================================

    const met =
      (
        state.events
          .importantNPCsMet[
          id
        ] ??= {
          name:
            named.sprite
              .def.name,

          firstDay:
            state.day,

          lastDay:
            state.day,

          encounters:
            0,

          affinity:
            0,
        }
      );

    met.encounters +=
      1;

    met.lastDay =
      state.day;

    met.affinity +=
      talk.positives *
      0.25;

    // ============================================================
    // PROMPT 57
    // ============================================================

    /*
     * Si hubo acciones sociales, talk.social contiene el perfil nuevo.
     * Si fue una conversación normal, usamos el perfil actual del estado.
     */
    const base =
      talk.social ??
      state.socialOf(
        id,
      );

    const next =
      noteSocialEncounter(
        base,
        {
          day:
            state.day,

          hour:
            state.hour,

          minute:
            state.minute,
        },
      );

    state.setSocialProfile(
      id,
      next,
    );

    this.storyAfterTalk(
      id,
      named.sprite,
      next,
    );

    this.contactOffer(
      id,
      named.sprite,
    );

    // VID-07: charlar con alguien conocido y que no te tiene mala cara (ánimo neutro o mejor) relaja; una vez por NPC y día (Wellbeing).
    if (base.encounters > 0 && next.mood >= 50) state.wellbeingSource('social', SOCIAL_RELIEF, id);

    this.persist();
  }

  /** VID-07: con mucha tensión, quien te conoce lo nota al abrir la charla; una vez por NPC y día (en memoria, no se guarda). */
  private tenseOpening(turn: ChatTurn, npc: string): ChatTurn {
    const { state } = this.services;
    if (tensionBand(state.wellbeing) !== 'tense') return turn;
    const key = `${state.day}:${npc}`;
    if (this.tenseNoticed.has(key)) return turn;
    this.tenseNoticed.add(key);
    return { ...turn, lines: ['Pareces con mucha cosa encima hoy.', ...turn.lines] };
  }

  /** VID-07: una sesión de deporte terminada de verdad baja la tensión (tope diario en Wellbeing). */
  private relieveSport(): void {
    this.services.state.wellbeingSource('sport', SPORT_RELIEF);
  }

  /**
   * Su historia al acabar una charla: primero mira si tiene algo que sacar (con lo que había antes de esta
   * charla), luego anota la charla de hoy con el sitio, una vez al día, y que hoy ya no hace falta que salude.
   */
  private storyAfterTalk(
    id: string,
    sprite: Character,
    profile: SocialProfile,
  ): void {
    const def =
      STORIES[
        id
      ];

    const before =
      this.storyOf(
        id,
      );

    if (
      !def ||
      !before
    ) {
      return;
    }

    const now =
      this.storyNow();

    const beat =
      beatAfterTalk(
        before,
        def,
        profile,
        now,
        this.services.state.day,
      );

    const story =
      structuredClone(
        before,
      );

    if (
      !story.events.some(
        (e) =>
          e.id ===
            'charla' &&
          e.day ===
            now.day,
      )
    ) {
      noteEvent(
        story,
        'charla',
        now,
        getLocation(
          this.services.state.locationId,
        ).name,
      );
    }

    story.greetedDay =
      now.day;

    this.saveStory(
      id,
      story,
    );

    if (beat) {
      this.storyQueue.push(
        () =>
          this.showStoryBeat(
            id,
            sprite,
            beat,
          ),
      );
    }
  }

  // --- BIKE-01 · la bici del jugador (systems/Cycling) ---

  /** Las bicis aparcadas de aquí, una imagen por bici (se rehace con la escena). */
  private readonly bikeViews = new Map<string, Phaser.GameObjects.Image>();
  /** Energía gastada pedaleando aún sin aplicar: se descuenta a state.energy en bloques de 0,1, no cada frame. */
  private rideEnergy = 0;
  /** Una nota breve en la pista («Frena antes de bajarte»), hasta `rideNoteUntil`. */
  private rideNote = '';
  private rideNoteUntil = 0;

  /**
   * El jugador en bici, con su ropa y su complexión (como a pie: withAppearance + buildOf) y casco.
   * ponytail: los colores se fijan al montar; cambiarse de ropa montado no repinta hasta volver a montar.
   */
  private riderLookOf(b: RideSys.BikeState): BikeRiderLook {
    const { state } = this.services;
    const base = BIKES.find((t) => t.frame === b.frame) ?? BIKES[0];
    const hex = `#${b.color.toString(16).padStart(6, '0')}`;
    // Con turno de reparto activo: de uniforme y con la caja térmica, como las bicis de reparto de data/bikes.ts ('courier').
    const uniform = state.delivery?.active?.shift ? UNIFORM_LOOKS.find((l) => l.id === 'uniforme-reparto') : undefined;
    const courier = BIKES.find((t) => t.id === 'courier');
    if (uniform && courier) {
      return { look: uniform, bike: { ...courier, frame: b.frame, id: `own-${b.frame}-${hex.slice(1)}-reparto`, colors: [hex] }, color: 0, helmet: true, pack: false };
    }
    const look = state.appearanceOf('player');
    const colors = withAge({ ...withAppearance(PLAYER_COLORS, look), build: buildOf(state.fitness) ?? look.build }, state.lifeStage.age);
    // Sin la cesta de mimbre de la 'casual' de los NPC (de la que sale `base`): sobre el pecho y delante del manillar se leía como una bolsa.
    return { look: PASSENGER_LOOKS[0], colors, bike: { ...base, basket: false, id: `own-${b.frame}-${hex.slice(1)}`, colors: [hex] }, color: 0, helmet: true, pack: false };
  }

  private showBike(b: RideSys.BikeState): void {
    const img = this.bikeViews.get(b.id) ?? this.add.image(0, 0, parkedBikeTexture(this, b.color)).setOrigin(0.5, 1);
    this.bikeViews.set(b.id, img);
    // Profundidad por y, como los props: se pasa por detrás si se está más arriba.
    img.setPosition(Math.round(b.x), Math.round(b.y)).setFlipX(b.facing === 'left').setDepth(b.y).setVisible(true);
    // Se monta la tuya o la de la empresa: esas se ofrecen como cualquier otra cosa (nearestInteractable → pickTarget).
    this.dropBikeTarget(b.id);
    // La pública aparcada fuera de estación sigue siendo tu alquiler: se vuelve a montar sin pagar.
    if (b.owner === 'player' || b.owner === 'company' || b.owner === 'public') this.interactables.push({ kind: 'bike', x: b.x, y: b.y - TILE / 2, id: b.id });
  }

  /** Las bicis aparcadas aquí, otra vez desde state.bikes: quita las que ya no están (la de empresa recogida) y pinta las nuevas. */
  private syncBikes(): void {
    const { state } = this.services;
    const here = (id: string): boolean => state.bikes.list.some((b) => b.id === id && b.location === state.locationId && b.status === 'parked');
    for (const [id, img] of this.bikeViews) {
      if (here(id) || state.bikes.list.some((b) => b.id === id && b.status === 'ridden')) continue;
      img.destroy();
      this.bikeViews.delete(id);
      this.dropBikeTarget(id);
    }
    for (const b of state.bikes.list) if (b.location === state.locationId && b.status === 'parked') this.showBike(b);
  }

  private dropBikeTarget(id: string): void {
    this.interactables = this.interactables.filter((t) => !(t.kind === 'bike' && t.id === id));
  }

  private noteRide(text: string): void {
    this.rideNote = text;
    this.rideNoteUntil = this.time.now + 1_800;
  }

  /** Por la calzada (tiles ROADWAY), o un sitio sin carriles de coches ni de bicis: a toda velocidad; si no, la de la acera. */
  private onRoadHere(): boolean {
    const lanes = (this.traffic?.lanes.length ?? 0) + (this.bikes?.lanes.length ?? 0);
    if (lanes === 0) return true;
    const loc = getLocation(this.services.state.locationId);
    const tx = Math.floor(this.player.x / TILE);
    const ty = Math.floor((this.player.y - 1) / TILE);
    return BIKE_ROADWAY.has(loc.ground[ty]?.[tx] ?? '');
  }

  private mountBike(b: RideSys.BikeState): void {
    const { state } = this.services;
    const blocked = companyBikeBlocker(b, state.delivery) ?? workshopBikeBlocker(b, state.workshop);
    if (blocked) { this.noteRide(blocked); return; }
    const r = RideSys.mount(state.ride, b, this.time.now);
    if (!r.ok) { this.noteRide(r.reason); return; }
    state.ride = r.ride;
    state.setBikes({ v: 1, list: state.bikes.list.map((x) => (x.id === b.id ? r.bike : x)) });
    this.player.setRiding(true, this.riderLookOf(r.bike));
    this.bikeViews.get(b.id)?.setVisible(false);
    this.dropBikeTarget(b.id);
  }

  /** Con la pública: montado en ella, o aparcada a ≤1 tile de esta estación. Entonces la estación la recoge. */
  private dockReturns(t: Extract<Interactable, { kind: 'dock' }>): boolean {
    const { state } = this.services;
    const pub = RideSys.publicBike(state.bikes);
    if (!pub) return false;
    if (state.ride.phase !== 'ON_FOOT') return state.ride.bikeId === pub.id;
    const tile = (x: number, y: number): [number, number] => [Math.floor(x / TILE), Math.floor((y - 1) / TILE)];
    const [ax, ay] = tile(pub.x, pub.y);
    const [bx, by] = tile(t.spot.x, t.spot.y);
    return pub.status === 'parked' && pub.location === t.spot.location && Math.abs(ax - bx) <= 1 && Math.abs(ay - by) <= 1;
  }

  /** Coger (cobra BIKE_SHARE_FARE y se monta ya) o devolver la pública (sin dinero; montado, primero se baja). */
  private useDock(t: Extract<Interactable, { kind: 'dock' }>): void {
    const { state } = this.services;
    if (this.dockReturns(t)) {
      if (state.ride.phase !== 'ON_FOOT') this.dismountBike();
      const pub = RideSys.publicBike(state.bikes);
      if (!pub || pub.status !== 'parked') return; // no se ha podido bajar (iba rápido): ya lo dice la nota
      state.setBikes(RideSys.returnPublicBike(state.bikes, pub.id));
      this.syncBikes();
      this.noteRide('Devuelves la bici en la estación.');
      return;
    }
    const riding = state.ride.phase !== 'ON_FOOT';
    const blocked = RideSys.rentBlocker(state.bikes, state.money, BIKE_SHARE_FARE, !!state.delivery?.active?.shift, riding);
    if (blocked) { this.noteRide(blocked); return; }
    const id = RideSys.nextPublicBikeId(state.ledger, state.absMinute());
    if (!state.rentPublicBike(id, t.spot)) { this.noteRide('No se ha podido alquilar la bici.'); return; }
    const bike = state.bikes.list.find((b) => b.id === id);
    if (bike) this.mountBike(bike);
  }

  private dismountBike(): void {
    const { state } = this.services;
    const b = state.bikes.list.find((x) => x.id === state.ride.bikeId);
    if (!b) {
      state.ride = RideSys.onFoot();
      this.player.setRiding(false);
      return;
    }
    const r = RideSys.dismount(state.ride, b, { location: state.locationId, x: this.player.x, y: this.player.y, facing: this.player.facing }, this.time.now);
    state.ride = r.ride;
    if (!r.ok) { this.noteRide(r.reason); return; }
    state.setBikes({ v: 1, list: state.bikes.list.map((x) => (x.id === b.id ? r.bike : x)) });
    this.player.setRiding(false);
    // Turno terminado y bajado junto al bikePoint: la bici de empresa se devuelve y desaparece.
    if (returnsCompanyBike(r.bike, state.delivery)) {
      state.setBikes(RideSys.returnCompanyBike(state.bikes, r.bike.id));
      this.syncBikes();
      this.noteRide('Devuelves la bici de la empresa.');
      return;
    }
    this.showBike(r.bike);
  }

  /** Montado, cada frame: cierra las fases de subir y bajar, y pedalea con teclas o stick; Espacio frena. */
  private rideFrame(delta: number): void {
    const { state, input } = this.services;
    state.ride = RideSys.tick(state.ride, this.time.now);
    const phase = state.ride.phase;
    if (phase === 'ON_FOOT' || phase === 'MOUNTING' || phase === 'DISMOUNTING') {
      this.player.halt();
      return;
    }
    let x = (this.held('right') || this.held('rightAlt') ? 1 : 0) - (this.held('left') || this.held('leftAlt') ? 1 : 0);
    let y = (this.held('down') || this.held('downAlt') ? 1 : 0) - (this.held('up') || this.held('upAlt') ? 1 : 0);
    const stick = input.stick;
    if (x === 0 && y === 0 && stick) { x = stick.x; y = stick.y; }
    // Contra una pared, un mueble o una fachada en la dirección de la marcha: se para en seco (el cuerpo es el de a pie).
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    let ride = state.ride;
    const h = ride.heading;
    if ((h.x > 0 && body.blocked.right) || (h.x < 0 && body.blocked.left) || (h.y > 0 && body.blocked.down) || (h.y < 0 && body.blocked.up)) ride = { ...ride, speed: 0 };
    const r = RideSys.step(ride, { x, y, brake: this.held('advance') }, delta, { energy: state.energy, onRoad: this.onRoadHere() });
    state.ride = r.ride;
    this.rideEnergy += r.energyCost;
    if (this.rideEnergy >= 0.1) {
      const chunk = Math.floor(this.rideEnergy * 10) / 10;
      this.rideEnergy -= chunk;
      state.energy = Math.max(0, state.energy - chunk);
    }
    const d = r.ride.heading;
    const facing: Facing = d.x === 0 && d.y === 0 ? this.player.facing : Math.abs(d.x) >= Math.abs(d.y) ? (d.x > 0 ? 'right' : 'left') : d.y > 0 ? 'down' : 'up';
    this.player.ride(r.vx, r.vy, facing, r.ride.speed / RIDE_CFG.MAX_SPEED);
  }

  private travel(portal: PortalDef): void {
    if (this.leaving) return;
    this.player.halt();
    // BIKE-01 · en bici sólo se cruza de exterior a exterior y nunca por el metro (systems/Cycling.canRideThrough).
    if (this.services.state.ride.phase !== 'ON_FOOT') {
      const here = getLocation(this.services.state.locationId);
      const dest = portal.offMap ? null : getLocation(portal.to.location);
      if (!dest || !RideSys.canRideThrough(here.kind, dest.kind, !!portal.train || !!here.metro || !!dest.metro)) {
        this.openDialogue('Bici', ['Aparca la bici antes de entrar.']);
        return;
      }
    }

    // Salir a un sitio sin mapa (el aparcamiento de Decathlon): su menú, con el metro de vuelta (scenes/Menus.leaveTo).
    if (portal.offMap) {
      this.menus.leaveTo(portal.offMap);
      return;
    }

    // Subir al tren: se elige destino y paga la tarjeta (scenes/Menus.ts, systems/Transit.ts).
    if (portal.train) {
      const stop = stopAtStation(this.services.state.locationId);
      if (stop) this.menus.board(stop);
      return;
    }

    // La puerta de una vivienda que no es la tuya: se ofrece mudarse (coste, requisitos y consecuencias), no se entra.
    const homeId = getLocation(portal.to.location).home;
    if (homeId && homeId !== this.services.state.housing.home) {
      this.menus.openHomeOffer(homeId);
      return;
    }
    // Fuera de horario, la puerta está cerrada: se dice cuándo abre y no se entra.
    const closed = this.closedPlace(portal);
    if (closed) {
      const { day, hour, minute } = this.services.state;
      this.openDialogue(closed.name, closedLines(closed, day, hour, minute));
      return;
    }
    // MAP-07: un local con `minReputation` (data/places.ts) no te atiende si tu reputación en su barrio no llega.
    const repPlace = placeForInterior(portal.to.location);
    if (repPlace && !canEnter(valueIn(this.services.state.reputation, reputationZone(portal.to.location)), repPlace.minReputation)) {
      this.openDialogue(repPlace.name, [REFUSED_LINE]);
      return;
    }
    // Un recinto con entrada (data/stadium.ts): la puerta mira la entrada del partido de ahora (systems/Tickets). Sin
    // derecho a pasar, se dice por qué y se queda fuera; con él, se pasa al elegirlo, y sólo entonces cuenta como usada.
    const venue = venueOf(getLocation(portal.to.location).venue);
    if (venue) {
      const { state, dialogue } = this.services;
      const gate = admit(venue, state.tickets, state);
      if (!gate.ok) {
        this.openDialogue(venue.gate, gate.lines);
        return;
      }
      dialogue.ask(venue.gate, gate.lines, ['Pasar', 'Ahora no'], (i) => {
        if (i !== 0) return;
        const now = admit(venue, state.tickets, state);
        if (!now.ok) {
          this.openDialogue(venue.gate, now.lines);
          return;
        }
        state.setTickets(now.tickets);
        this.passThrough(portal);
      }, 1);
      return;
    }
    this.passThrough(portal);
  }

  /** Cruza la puerta: el rato que lleva, la vuelta por la misma puerta por la que se entró y el cambio de sitio. */
  private passThrough(portal: PortalDef): void {
    const here = this.services.state.locationId;
    const via = this.cameIn;
    const spawn = via && via.into === here && via.from === portal.to.location && getLocation(via.from).spawns[via.door] ? via.door : portal.to.spawn;
    this.cameIn = { from: here, door: portal.id, into: portal.to.location };
    // Aún en el origen: si sales de tu vivienda, recoges el paquete al pasar por el portal (go guarda).
    this.pendingNotice = this.collectDoorPackage();
    this.go(portal.to.location, spawn, false, portal.minutes ?? 0);
  }

  /** VID-06 · al estar en tu vivienda (llegues por donde llegues) recoges el paquete del portal; devuelve el aviso. */
  private collectDoorPackage(): string | null {
    const { state } = this.services;
    const hood = state.neighborhood;
    if (!hood || state.locationId !== getHome(state.housing.home).location) return null;
    const waiting = pendingPackage(hood);
    if (!waiting) return null;
    const r = pickUpPackage(hood, state.day);
    if (r.state === hood) return null;
    state.setNeighborhood(r.state);
    return `El repartidor ha dejado en tu portal un paquete para ${getNpc(waiting.recipient).name}. Tienes hasta el ${formatDate(waiting.deadlineDay)}.`;
  }

  /**
   * Desarrollo (lifesim.handoff): quién de la cola de traspasos (systems/Handoff) está ahora en esta sala o en el
   * metro, con su id de aquí dentro, dónde está y qué hace.
   */
  handoffOccupancy(): readonly { persona: string; id: number | string; ficha: string; estado: string; tile: string }[] {
    const crowd = this.crowd?.agents.filter((a) => a.handoff).map((a) => ({ persona: PASSENGER_LOOKS[a.look]?.id ?? '?', id: a.id, ficha: a.handoff!, estado: a.leaving ? 'saliendo' : a.state, tile: `${a.x.toFixed(1)},${a.y.toFixed(1)}` })) ?? [];
    const metro = this.metro?.handoffPassengers().map((p) => ({ persona: p.walker.look.id, id: 'metro', ficha: p.handoff!, estado: p.state, tile: `${(p.walker.x / TILE).toFixed(1)},${(p.walker.y / TILE).toFixed(1)}` })) ?? [];
    return [...crowd, ...metro];
  }

  /** Desarrollo: fuerza el microevento de carterista en la estación actual. */
  debugMetroPickpocket(): boolean {
    return this.metro?.debugPickpocket() ?? false;
  }

  /** AGENT-V2-07 · «B1 · en la parada», «B1 · próxima HH:MM (N min)», o sin servicio y a qué hora pasa el primero. */
  private busPrompt(line: BusLine, stop: BusStop): string {
    const now = this.services.clock.minuteOfDay;
    if (busAtStop(line, stop, now) !== null) return `${line.id} · en la parada · subir`;
    const next = nextDeparture(line, stop, now);
    return next !== null
      ? `${line.id} · circular · próxima ${clockLabel(next)} (${Math.max(1, Math.ceil(next - now))} min)`
      : `${line.id} · Sin servicio · primer bus ${clockLabel(firstBus(line, stop))}`;
  }

  /**
   * Destino elegido y pagado con el bus parado (Menus.busStop): el jugador sube, el bus se queda en la parada y, tras el
   * fundido, el cobro y el viaje en un solo paso (go guarda antes del fundido), para que recargar a mitad no cobre sin
   * viajar. El viaje dura hasta que ese mismo bus llega al destino por su horario: allí se le ve parado y marcharse.
   */
  private takeBus(_line: BusLine, from: BusStop, to: BusStop, ride: Extract<BusRide, { ok: true }>): void {
    const { state } = this.services;
    if (this.leaving || this.boarding || from.location !== state.locationId) return;
    this.boarding = true;
    this.busWait = null;
    for (const [id, view] of this.busViews) view.hold(id === from.id);
    this.player.halt();
    this.player.setVisible(false);
    this.prompt.setVisible(false);
    this.services.hint.hide();
    this.time.delayedCall(700, () => {
      this.boarding = false;
      state.wallet = ride.wallet;
      this.cameIn = null;
      this.go(to.location, busSpawnId(to), false, ride.minutes);
    });
  }

  /** Llega en tren a un andén: el tren sigue en la vía al bajar y el trayecto cuenta su evento. */
  private arriveByTrain(locationId: string, minutes = 0): void {
    this.go(locationId, 'train', true, minutes);
  }

  /**
   * Pone al jugador en un tile de una localización (herramientas de desarrollo:
   * lifesim.fight.goto()). En la misma, lo mueve; en otra, rehace la Scene con
   * esa posición, igual que al cargar una partida.
   */
  teleport(locationId: string, tile: TilePoint, facing: Facing = 'up'): void {
    const position = { x: tile.tx * TILE + TILE / 2, y: (tile.ty + 1) * TILE - 2 };
    const { state } = this.services;
    state.locationId = locationId;
    state.position.x = position.x;
    state.position.y = position.y;
    state.facing = facing;
    if ((this.scene.settings.data as WorldSceneData | undefined)?.locationId === locationId) {
      this.player.setPosition(position.x, position.y);
      this.cameras.main.centerOn(position.x, position.y);
      return;
    }
    this.scene.restart({ locationId, position, facing });
  }

  /** Se ha instalado algo en casa: guarda y rehace la Scene en el mismo sitio, con la casa ya como queda. */
  private refreshHome(): void {
    const { state } = this.services;
    this.persist();
    this.scene.restart({ locationId: state.locationId, position: { x: state.position.x, y: state.position.y }, facing: state.facing });
  }

  /** Mudanza hecha: a la entrada de la casa nueva (la vivienda de ahora, por los datos de systems/Housing). */
  private movedHome(): void {
    const entry = homeEntry(this.services.state.housing);
    this.go(entry.location, entry.spawn, false);
  }

  /** Cambia de localización: guarda, funde a negro y rehace la Scene a la hora que sea ya. */
  private go(locationId: string, spawnId: string, byTrain: boolean, minutes = 0): void {
    if (this.leaving) return;
    const { state, hint } = this.services;
    this.leaving = true;
    this.player.halt();
    this.prompt.setVisible(false);
    hint.hide();

    // Una puerta mal escrita (destino o spawn que no existen) no deja al jugador a medio salir: se queda donde
    // estaba, se le dice, y el auditor de desarrollo (lifesim.venues) lo apunta como último error de transición.
    let target: LocationDef;
    let spawn: SpawnDef;
    try {
      target = getLocation(locationId);
      spawn = getSpawn(target, spawnId);
    } catch (error) {
      recordTransitionError(`${this.services.state.locationId} → ${locationId}/${spawnId}`, error);
      this.leaving = false;
      this.openDialogue('Puerta', ['Por aquí no se puede pasar ahora.']);
      return;
    }
    if (byTrain) this.cameIn = null;
    else state.metroJourney = journeyAfterPortal(state.metroJourney ?? null, state.locationId, target.id);
    const position = spawnToWorld(spawn);
    state.locationId = target.id;
    state.position.x = position.x;
    state.position.y = position.y;
    state.facing = spawn.facing;
    // BIKE-01 · cruzando en bici (travel ya lo permitió), la bici va con el jugador a la llegada.
    const rideId = state.ride.phase !== 'ON_FOOT' ? state.ride.bikeId : undefined;
    if (rideId) state.setBikes(RideSys.moveBike(state.bikes, rideId, target.id, position.x, position.y));
    // Los observadores de medianoche también guardan: deben ver ya el destino y la tarifa confirmados.
    if (minutes) this.services.clock.advanceMinutes(minutes);
    this.persist();

    const camera = this.cameras.main;
    const restart = (): void => {
      this.scene.restart({ locationId: target.id, spawnId, byTrain });
    };
    // Si ya está a negro (un fadeOut completado: volviendo de un sitio sin mapa), no hay fundido que esperar. El fadeIn
    // de create() también queda isComplete, pero con direction false y la imagen visible: ese sí funde.
    if (camera.fadeEffect.isComplete && camera.fadeEffect.direction) restart();
    else {
      camera.fadeOut(TRANSITION_MS, 0, 0, 0);
      camera.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, restart);
    }
  }

  /**
   * El negocio cerrado al que pertenece lo que se compra o se pide ahí (mostrador, perchero, actividad, personal con
   * oferta): el del mostrador de la calle (TerminalDef.place) o el de este interior. Mirar o charlar, sí se puede.
   */
  private shutFor(target: Interactable): PlaceInfo | undefined {
    const commerce = target.kind === 'terminal' || target.kind === 'rack' || target.kind === 'spot' || (target.kind === 'npc' && !!this.offerOf(target.sprite));
    if (!commerce) return undefined;
    const place = target.kind === 'terminal' && target.place ? placeInfo(target.place) : placeForInterior(this.services.state.locationId);
    const { day, hour, minute } = this.services.state;
    return place?.type === 'business' && !isOpen(place, day, hour, minute) ? place : undefined;
  }

  /**
   * Quien ha venido a ver el partido que se juega aquí (gente anónima del local, nunca un personaje con nombre ni el
   * personal): con el partido en curso o recién acabado, se habla de él.
   */
  private spectatorOf(sprite: Phaser.GameObjects.Sprite): Agent | undefined {
    if (!this.matchView || !(sprite instanceof Character) || !fixtureAt(this.absMinute())) return undefined;
    const agent = this.crowdViews.map((v) => v.agentOf(sprite)).find((a) => a !== undefined);
    return agent?.kind === 'visitor' && !agent.npc ? agent : undefined;
  }

  /**
   * Charla en la grada (systems/Concourse, data/concourse.ts): de lo que pasa en el partido ahora, desde el lado de quien
   * habla, sin repetir lo que ya le ha dicho (la memoria de charla de siempre, ChatLog, que se olvida al salir). Se puede
   * animar, celebrar si hay algo que celebrar, seguir hablando unas vueltas o despedirse. Cada vuelta mira el partido
   * otra vez: si entra un gol a mitad de charla, se habla del gol. Nada de esto suma relación ni se guarda.
   */
  private talkSpectator(name: string, sprite: Phaser.GameObjects.Sprite, agent: Agent): void {
    const { dialogue } = this.services;
    const who = supporterOf(agent.id, !!agent.fan);
    const heard = this.chatLog.mem(`c:${this.services.state.locationId}:${agent.id}`).lines;
    const line = (topic?: FanTopic): string => {
      const abs = this.absMinute();
      const tl = fixtureAt(abs);
      if (!tl) return agent.line;
      const m = fanMoment(tl, abs, who);
      const l = fanLine(topic ?? m.topic, m, who, agent.id, heard, this.fanRecent);
      heard.push(l.id);
      if (heard.length > 40) heard.shift();
      this.fanRecent.push(l.id);
      if (this.fanRecent.length > 40) this.fanRecent.shift();
      return l.text;
    };
    let turns = 0;
    const step = (text: string): void => {
      const abs = this.absMinute();
      const tl = fixtureAt(abs);
      const m = tl ? fanMoment(tl, abs, who) : null;
      const options = [
        ...(m?.cheer ? [{ id: 'cheer', label: 'Animar' }] : []),
        ...(m?.celebrate ? [{ id: 'celebrate', label: 'Celebrar' }] : []),
        ...(turns < FAN_TURNS ? [{ id: 'talk', label: 'Hablar del partido' }] : []),
        { id: 'bye', label: 'Despedirse' },
      ] as const;
      dialogue.ask(name, [text], options.map((o) => o.label), (i) => {
        this.startTalk(sprite);
        const id = options[i].id;
        turns++;
        if (id === 'bye') dialogue.start(name, [line('bye')]);
        else step(id === 'talk' ? line() : line(reactionTopic(id as 'cheer' | 'celebrate', who)));
      });
      this.chatEnd = () => dialogue.close();
    };
    step(line());
  }

  /**
   * Por qué no atiende ahora un puesto que va con el partido (TerminalDef.serves: systems/Concourse.kioskService) o
   * que no tiene a nadie detrás (TerminalDef.staff), o null si atiende.
   */
  /**
   * Por qué ya no vende un puesto de un evento (systems/PopUps.stallVendors), o null si vende. FUN-04: una misma ancla
   * la usan varios eventos (el Rastro, el Mercadillo nocturno…): lo dice el de hoy (systems/PopUps.eventClosedLine).
   */
  private vendorClosed(anchorId: string): string | null {
    const c = this.clockNow();
    const loc = this.services.state.locationId;
    return stallVendors(loc, c).some((s) => s.id === anchorId) ? null : eventClosedLine(loc, anchorId, c);
  }

  private stallClosed(t: Extract<Interactable, { kind: 'terminal' }>): string[] | null {
    if (!t.serves) return null;
    const abs = this.absMinute();
    const service = kioskService(t.serves, fixtureAt(abs), abs);
    if (!service.open) return service.lines;
    const staffed = !t.staff || (this.crowd?.agents ?? []).some((a) => a.kind === 'staff' && !a.moving && !a.leaving && a.point?.startsWith(t.staff!));
    return staffed ? null : ['No hay nadie detrás del mostrador ahora mismo. Vuelve en un momento.'];
  }

  /**
   * Dentro de un negocio a la hora de cierre: se avisa una vez de que cierra y de que la puerta sigue abierta para
   * salir (closedPlace sólo cierra la entrada). El personal y la gente se van solos por sus turnos (Crowd).
   */
  private closingTick(): void {
    // Un recinto con entrada (el estadio): cuando se acaba el derecho a estar dentro, se avisa una vez; salir, siempre.
    const venue = venueOf(getLocation(this.services.state.locationId).venue);
    if (venue) {
      const stay = mayStay(venue, this.services.state.tickets, this.services.state);
      if (this.roomOpen && !stay) {
        if (this.services.dialogue.isOpen || this.services.menu.isOpen) return;
        this.openDialogue(venue.name, ['El estadio cierra: el partido ha terminado y se desaloja. La salida, por la Puerta 3.']);
      }
      this.roomOpen = stay;
      return;
    }
    const place = placeForInterior(this.services.state.locationId);
    if (place?.type !== 'business') return;
    const { day, hour, minute } = this.services.state;
    const open = isOpen(place, day, hour, minute);
    if (this.roomOpen && !open) {
      // Con algo abierto (hablando, un menú), el aviso espera a que se cierre; se da una sola vez.
      if (this.services.dialogue.isOpen || this.services.menu.isOpen) return;
      this.openDialogue(place.name, ['Vamos cerrando: ya no se cobra nada más. La puerta sigue abierta para salir.', ...closedLines(place, day, hour, minute).slice(1, 2)]);
    }
    this.roomOpen = open;
  }

  /** Lugar al que lleva el portal si ahora está cerrado. Salir siempre se puede. */
  private closedPlace(portal: PortalDef) {
    const place = placeForInterior(portal.to.location);
    const { day, hour, minute } = this.services.state;
    return place && !isOpen(place, day, hour, minute) ? place : undefined;
  }

  private rideContext(): RideContext {
    const { day, hour, minute, money, energy } = this.services.state;
    return { day, hour, minute, money, energy };
  }

  private presentRideEvent(ev: MetroEventDef): void {
    const { metroEvents, dialogue } = this.services;
    const speaker = ev.speaker ?? 'Línea 2';
    this.player.halt();

    const settle = (choiceId?: string): void => {
      const out = metroEvents.resolve(ev, this.rideContext(), choiceId);
      const { state, clock } = this.services;
      if (out.money) state.as(`Metro · ${ev.name}`, () => { state.money = Math.round((state.money + out.money) * 100) / 100; });
      if (out.energy) state.energy += out.energy;
      if (out.minutes) clock.advanceMinutes(out.minutes);
      this.persist();
      if (out.lines.length > 0) this.openDialogue(speaker, out.lines);
    };

    if (!ev.choices) {
      settle();
      this.openDialogue(speaker, ev.lines);
      return;
    }
    const choices = ev.choices;
    dialogue.ask(speaker, ev.lines, choices.map((c) => c.label), (i) => settle(choices[i].id));
  }

/**
   * Cuotas mensuales vencidas (systems/Academy.settlePlan): renovar las automáticas con saldo, dejar vencidas las demás, sin
   * deuda. Al cambiar de día y al cargar; repetirlo no cobra otra vez (cada periodo tiene su ficha).
   */
  private settlePlans(): void {
    const { state } = this.services;
    let changed = false;
    for (const a of Object.values(ACADEMIES)) {
      const m = state.fitness.academies?.[a.id];
      if (!a.monthly || !m?.plan) continue;
      const r = settlePlan(a, m, state.money, state.day);
      if (r.membership === m) continue;
      changed = true;
      if (r.money !== state.money) state.as(`Cuota mensual · ${a.name}`, () => { state.money = r.money; });
      state.fitness = { ...state.fitness, academies: { ...state.fitness.academies, [a.id]: r.membership } };
      for (const c of r.charged) this.planNews.push(`${a.name}: cuota renovada (${euros(c.amount)}), del ${formatDate(c.from, false)} al ${formatDate(c.until, false)}.`);
      if (r.lapsed) this.planNews.push(`${a.name}: la cuota ha vencido${m.plan.auto ? ' y no había saldo para renovarla; no queda nada a deber' : ''}. Se renueva hablando con ${a.instructor}.`);
    }
    if (changed) this.persist();
  }

  private persist(): void {
    const { save, state } = this.services;
    // Probándose una prenda, el snapshot ya lleva lo de antes, no la prueba (state/GameState.fitting).
    if (save.save(state.snapshot)) state.emit('saved');
  }
}
