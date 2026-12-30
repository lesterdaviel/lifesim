/**
 * A quién conoces: los círculos en los que se entra por lo que se ha hecho con alguien (reglas en systems/Circles).
 * Cada uno dice quién lo forma, dónde se junta, los hechos que cuentan y la oportunidad de verdad que abre. No hay
 * puntos de círculo: pertenecer sale de los hechos guardados donde ya se guardan (el corro, la historia de Sara).
 * Un grupo nuevo se apunta aquí cuando tenga una actividad que se pueda jugar.
 */
export type CircleId = 'underground' | 'nocturno';

export interface Circle {
  id: CircleId;
  /** data/npcs.ts */
  contacts: readonly string[];
  /** Punto con nombre donde se junta (systems/Navigation.findPoint). */
  point: string;
  /** Los hechos, en orden: el primero que encaje es el que se nombra en la invitación. */
  facts: readonly string[];
  opportunity: string;
}

export const CIRCLES: Readonly<Record<CircleId, Circle>> = {
  // «A ras de suelo» (data/rap.ts): coger turno o animar en una edición.
  underground: { id: 'underground', contacts: ['vela', 'tiza', 'errata', 'nudo'], point: 'CORRO_HOST', facts: ['turno', 'animo'], opportunity: 'turno-guardado' },
  // La Órbita: las dos quedadas de Sara, por la decisión que dejan en su historia (Story.decisions).
  nocturno: { id: 'nocturno', contacts: ['sara', 'angel'], point: 'CLUB_BAR_02', facts: ['salir-fiesta-charla', 'circulo-noche-charla'], opportunity: 'circulo-noche' },
};

// ------------------------------------------------------------ underground: el turno que guarda Vela

export const RESERVE_LINES = {
  /** Por qué te lo guarda: el hecho, con su fecha. */
  why: { turno: '{fecha} cogiste turno', animo: '{fecha} animaste al corro' },
  offer: 'Me acuerdo de que {por}. Te guardo un turno {cuando} en «A ras de suelo», en el Parque del Olmo, de 19:00 a {hasta}. ¿Lo quieres?',
  accept: 'Guárdamelo',
  decline: 'Esta vez no puedo',
  accepted: 'Guardado: {cuando}, de 19:00 a {hasta}. Si no puedes, dímelo antes y no pasa nada.',
  declined: 'Gracias por decirlo con tiempo. Se lo doy a otra persona, y para otra edición te vuelvo a preguntar.',
  cancel: 'No voy a poder ir a mi turno. Lo siento.',
  cancelled: 'Vale, gracias por avisar con tiempo. Otra vez será.',
  cancelledLate: 'Hoy mismo me pillas justa, pero mejor saberlo. Busco a alguien.',
  reminder: 'Hoy tienes turno guardado en «A ras de suelo»: de 19:00 a {hasta}, en el Parque del Olmo.',
  missed: 'Te guardé el turno hasta las {hasta} y no viniste ni avisaste. Pásate un miércoles por el corro y lo hablamos.',
  rained: 'Con esta lluvia no hay corro, y no es culpa de nadie. Te paso el turno a {cuando}. ¿Lo quieres?',
  settled: 'Eso ya está hablado.',
  /** En el corro, esa noche. */
  greet: 'Aquí estás. Te tengo el turno guardado: {por}. ¿Entras ya?',
  play: 'Ocupar tu turno guardado',
  /** Tras un plantón: se arregla en persona. */
  hurt: 'Te guardé un turno y no viniste. Eso escuece un poco.',
  sorry: 'Pedirle perdón por el plantón',
  forgiven: 'Vale. Me lo dices a la cara, y eso cuenta. Para la próxima edición te vuelvo a guardar sitio.',
  /** Un MC, la noche en que tienes turno guardado. */
  rival: 'Vela te ha guardado turno. Aquí eso no lo hace con cualquiera.',
  summary: 'Turno guardado: {cuando}, de 19:00 a {hasta}, en el Parque del Olmo',
  title: 'Turno guardado en «A ras de suelo»',
} as const;

/** Lo que mueve la relación personal con Vela (Social.applyDelta). La reputación del barrio va aparte. */
export const VELA_DELTA = {
  turno: { friendship: 3, trust: 4 },
  animo: { friendship: 2, trust: 3 },
  kept: { friendship: 3, trust: 4 },
  late: { friendship: 0, trust: -2 },
  missed: { friendship: -3, trust: -8 },
  sorry: { friendship: 0, trust: 4 },
} as const;
export type VelaDelta = keyof typeof VELA_DELTA;

// Se leen tras su nombre: «Vela te guardó un turno y fuiste».
export const VELA_NOTES: Readonly<Partial<Record<VelaDelta, string>>> = {
  turno: 'te vio coger turno en «A ras de suelo»',
  animo: 'te oyó animar en «A ras de suelo»',
  kept: 'te guardó un turno y fuiste',
  missed: 'te guardó un turno y no fuiste',
  sorry: 'aceptó tus disculpas por el plantón',
};

// ------------------------------------------------------------ nocturno: a quién te presenta Sara

/** Quien se conoce en una quedada de historia: al contestar en su charla (WorldScene.startDateTalk). */
export const INTRO = {
  by: 'sara', plan: 'circulo-noche', npc: 'angel',
  note: 'te conoció en Órbita, con Sara',
  social: { friendship: 8, trust: 6 },
  hello: 'Ángel: «Así que eres tú. Sara me contó que te animaste a salir con ella. Toma mi número, y la próxima avisas».',
  absent: 'Ángel al final no ha podido venir. Os lo pasáis bien igual.',
} as const;

// ------------------------------------------------------------ dos que quedan sin el jugador

export type NightStatus = 'kept' | 'lluvia' | 'turno';

export interface PairPlan {
  /** Routine.outing de los dos (data/characters.ts). */
  outing: string;
  npcs: readonly [string, string];
  /** Lo que cuenta cada uno la próxima vez que se le habla; {cuando}: «anoche», «el jueves». */
  says: Readonly<Record<string, Readonly<Record<NightStatus, string>>>>;
}

export const PAIR_PLANS: readonly PairPlan[] = [
  {
    outing: 'noche-orbita', npcs: ['angel', 'vela'],
    says: {
      angel: {
        kept: '{cuando} estuve con Vela en Órbita. Se pasó media noche explicándome por qué sonaban mal los graves.',
        lluvia: '{cuando} iba a salir con Vela, pero con la que caía no volvía a casa. Lo dejamos.',
        turno: '{cuando} había quedado con Vela y me cambiaron el horario. Le debo una noche.',
      },
      vela: {
        kept: '{cuando} estuve en Órbita con Ángel. Baila mejor de lo que cuenta.',
        lluvia: '{cuando} había quedado con Ángel, pero llovía y vive lejos. Otra noche.',
        turno: '{cuando} Ángel no pudo venir a Órbita: le han cambiado el horario.',
      },
    },
  },
];
