import { upcoming } from '../systems/PopUps.ts';
import type { Beat, Opener, PlanDef, StoryMessage } from '../systems/Story.ts';
import type { RelationshipState, SocialDelta } from '../systems/Social.ts';
import type { Routine, Stop } from './characters.ts';

/**
 * FUN-08 · Planes espontáneos: seis salidas que proponen Sara, Ada y Amaia según lo que les gusta
 * (data/namedPeople.ts, interests), su rutina (systems/Story.offerFits: ella libre a esa hora) y vuestra relación
 * (`minState`). Nada de sistema nuevo: cada salida es un plan con charla de su historia (SOCIAL-02, PlanDef.talk), un
 * microevento que la propone por el móvil o en persona, sus rutinas de ese día (data/characters.ts) y lo que recuerda
 * después (openers y un mensaje al día siguiente).
 *
 * Responder: aceptar (mañana), aplazar (el primer día posible desde pasado mañana), proponer otra de sus salidas o decir
 * que no. Decir que no apenas cuesta (su ánimo, −1; la relación, nada). Faltar sí es un plantón, como cualquier plan.
 * Una invitación de éstas como mucho cada QUIET días por persona, y sólo si mañana a esa hora no tenéis otro plan.
 */

export interface PlanTalkChoice {
  /** Lo que se recuerda (Effect.decision `salir-<id>-charla`). */
  key: string;
  label: string;
  reply: readonly string[];
  social: Partial<SocialDelta>;
  wellbeing?: number;
  /** Lo que dice la próxima vez que os veis (unos días). */
  after: string;
}

export interface SocialPlan {
  id: string;
  npc: string;
  /** Lo que es, dicho para proponerlo en lugar de otro: «ir de compras a Hilo». */
  what: string;
  minState: RelationshipState;
  point: string;
  from: string;
  until: string;
  place: string;
  days: readonly number[];
  outdoor?: true;
  /** PlanDef.on: sólo los días en que pasa (un pop-up). */
  on?: (day: number) => boolean;
  /** Otra de sus salidas, la que propone si le dices «mejor otra cosa». Sin otra, no hay esa respuesta. */
  alt?: string;
  invite: string;
  yes: string;
  later: string;
  no: string;
  talk: { ask: string; minutes: number; cost: number; choices: readonly PlanTalkChoice[] };
  /** Por el móvil, al día siguiente. */
  message: string;
  /** Su día: lo que dice mientras espera, de camino y al irse. */
  here: string;
  going: string;
  bye: string;
}

const ANY_DAY = [0, 1, 2, 3, 4, 5, 6];
/** Días entre dos invitaciones de éstas de la misma persona. */
export const QUIET = 4;
/** Probabilidad de proponer una salida el día que todo encaja (tirada con semilla por día). */
const CHANCE = 0.35;
export const PREFIX = 'salir-';

export const SOCIAL_PLANS: readonly SocialPlan[] = [
  // ------------------------------------------------------------------ Sara: moda, fotos, música, noche
  {
    id: 'compras', npc: 'sara', what: 'ir de compras a Hilo', minState: 'ACQUAINTANCE',
    point: 'CLOTHING_STORE_MIRROR', from: '17:30', until: '18:00', place: 'Hilo', days: [0, 1, 2, 3, 4, 5], alt: 'mercadillo',
    invite: '¿Me acompañas {cuando} a Hilo? Necesito una segunda opinión, que yo sola me lo compro todo.',
    yes: 'Hecho: te espero {cuando} en Hilo, junto al espejo.',
    later: 'Vale, {cuando} entonces. Te espero en Hilo.',
    no: 'Vale, sin problema. Ya me arruino yo sola.',
    talk: {
      ask: 'Vale, dilema: ¿la chaqueta de pana o la de cuadros? No me digas «las dos».',
      minutes: 60, cost: 0,
      choices: [
        { key: 'pana', label: 'La de pana', reply: ['¿Verdad? Es la que tiene historia. Me la llevo.', 'Se la deja puesta para salir de la tienda.'], social: { friendship: 3 }, after: 'Llevo la chaqueta de pana que elegiste. Me paran por la calle, ¿eh?' },
        { key: 'cuadros', label: 'La de cuadros', reply: ['Arriesgado. Me gusta. Si alguien se ríe, le mando contigo.'], social: { friendship: 3 }, after: 'La de cuadros fue un acierto. Me la he puesto dos veces esta semana.' },
        { key: 'ninguna', label: 'Ninguna: ya tienes tres iguales', reply: ['...Tienes razón. Odio que tengas razón.', 'Deja las dos en la percha y te invita a un zumo con lo que se ha ahorrado.'], social: { trust: 4, friendship: 1 }, wellbeing: 2, after: 'Gracias por frenarme en Hilo. Mi cuenta del banco también te lo agradece.' },
      ],
    },
    message: 'Ayer me hiciste falta en Hilo. Repetimos cuando quieras.',
    here: 'Aquí, en Hilo. Ven, que no sé qué hacer con mi vida.', going: 'Voy a Hilo, que he quedado para mirar ropa.', bye: 'Me subo a casa a probármelo todo otra vez.',
  },
  {
    // El Mercadillo vintage del Carmen (data/popups.ts) no sale todos los fines de semana: sólo lo propone para un día
    // en que se monta de verdad (systems/PopUps.upcoming).
    id: 'mercadillo', npc: 'sara', what: 'ir al mercadillo vintage del Carmen', minState: 'FRIEND',
    point: 'CARMEN_HANG_03', from: '12:00', until: '12:30', place: 'el mercadillo vintage del Carmen', days: [5, 6], outdoor: true, alt: 'compras',
    on: (day) => upcoming('district', day, 1).some((e) => e.id === 'vintage-market'),
    invite: '¿Te vienes {cuando} al mercadillo vintage del Carmen? Montan puestos y busco chaquetas viejas para el proyecto.',
    yes: '¡Bien! Nos vemos {cuando} en el Carmen, entre los puestos.',
    later: 'Vale, {cuando} entonces, si vuelven a montarlo.',
    no: 'Vale, otro día. Te traigo algo raro.',
    talk: {
      ask: 'Mira esta cámara de carrete: treinta euros. ¿La regateo, la pago o la dejo?',
      minutes: 75, cost: 0,
      choices: [
        { key: 'regatear', label: 'Regatéala tú, que sabes', reply: ['Veinte y un llavero de regalo. ¿Has visto? Arte.', 'El del puesto se ríe y le da la mano.'], social: { friendship: 3, trust: 1 }, wellbeing: 2, after: 'La cámara del mercadillo funciona. Veinte euros, el mejor regateo de mi vida.' },
        { key: 'pagar', label: 'Págala: el puesto también tiene que vivir', reply: ['Tienes razón. Treinta, sin regatear. Me cae bien ese señor.'], social: { trust: 3 }, after: 'He revelado el primer carrete de la cámara del mercadillo. Sales en dos fotos.' },
        { key: 'dejar', label: 'Déjala: no la vas a usar', reply: ['...Ya. Tengo tres cámaras en un cajón. Vale, la dejo.'], social: { trust: 2, friendship: 1 }, after: 'Sigo pensando en la cámara del mercadillo. Pero hiciste bien en frenarme.' },
      ],
    },
    message: 'Lo del mercadillo de ayer: lo mejor de la semana. La próxima vez que lo monten, repetimos.',
    here: 'Aquí, entre los puestos. ¡Mira cuánto trasto bonito!', going: 'Voy al mercadillo del Carmen, que he quedado.', bye: 'Me vuelvo con el botín. ¡Gracias por venir!',
  },
  {
    id: 'fiesta', npc: 'sara', what: 'salir de fiesta a Órbita', minState: 'FRIEND',
    point: 'CLUB_BAR_02', from: '23:00', until: '23:30', place: 'Órbita', days: [3, 4, 5], alt: 'compras',
    invite: '¿Salimos {cuando}? Órbita, que pincha alguien que me gusta. No acepto un no. Bueno, sí.',
    yes: '¡Esa es la actitud! Te veo {cuando} en la barra de Órbita.',
    later: 'Vale, {cuando} entonces. Guárdate energía.',
    no: 'Vale, vale. Te lo pierdes. Mañana te cuento.',
    talk: {
      ask: '¿Pista o barra? Que yo vengo a bailar, pero también a hablar contigo.',
      minutes: 90, cost: 8,
      choices: [
        { key: 'bailar', label: 'A la pista', reply: ['¡Eso! Esta canción me la sé.', 'Bailáis tres canciones seguidas sin pensar en nada más.'], social: { friendship: 4 }, wellbeing: 6, after: 'Todavía me duelen los pies de Órbita. Bailas mejor de lo que dices.' },
        { key: 'barra', label: 'Barra y hablar', reply: ['Vale, pero gritando, que esto no es una biblioteca.', 'Entre canción y canción te cuenta cosas que no saca de día.'], social: { trust: 4, friendship: 1 }, wellbeing: 3, after: 'Lo que hablamos en la barra de Órbita... gracias por escucharme, en serio.' },
        { key: 'pronto', label: 'Una y me voy, que mañana madrugo', reply: ['Vale, persona responsable. Una, y te acompaño a la puerta.'], social: { friendship: 1 }, after: 'El otro día te fuiste pronto de Órbita, pero viniste. Eso cuenta.' },
      ],
    },
    message: 'Anoche en Órbita: diez de diez. Tengo voz de camionero.',
    here: 'Aquí, en la barra. ¡Ven, que esta canción es buenísima!', going: 'Me voy a Órbita, que he quedado.', bye: 'A casa, que no siento los pies.',
  },
  // ------------------------------------------------------------------ Ada: gimnasio y deporte
  {
    id: 'entrenar', npc: 'ada', what: 'entrenar en el Forja', minState: 'ACQUAINTANCE',
    point: 'GYM_MAT_02', from: '18:30', until: '19:00', place: 'el Gimnasio Forja', days: ANY_DAY, alt: 'partido',
    invite: '¿Entrenamos {cuando} en el Forja? Sola me salto las sentadillas.',
    yes: 'Bien. Nos vemos {cuando} en las esterillas del Forja. Trae agua.',
    later: 'Vale, {cuando}. No te escaquees.',
    no: 'Vale. Ya hago las sentadillas por las dos.',
    talk: {
      ask: '¿Me corriges la sentadilla, hacemos el circuito a tope o estiramos y hablamos?',
      minutes: 60, cost: 0,
      choices: [
        { key: 'corregir', label: 'Te corrijo la sentadilla', reply: ['¿La espalda así? ...Vale, ahora no me duele. ¿Dónde has aprendido esto?'], social: { trust: 4 }, after: 'He hecho las sentadillas como me dijiste. Ni una molestia.' },
        { key: 'circuito', label: 'Circuito a tope', reply: ['Vale. Tres rondas. Si paras, invitas tú.', 'Acabáis en la esterilla, sin aire y con la risa floja.'], social: { friendship: 4 }, wellbeing: 4, after: 'Todavía tengo agujetas del circuito. Revancha cuando quieras.' },
        { key: 'estirar', label: 'Estirar y hablar', reply: ['...Vale. Hoy me viene mejor eso.', 'Estiráis despacio. Te cuenta lo de la oposición sin que se lo preguntes.'], social: { trust: 3, friendship: 1 }, wellbeing: 3, after: 'Me sentó bien lo de estirar y hablar. Lo necesitaba más que las pesas.' },
      ],
    },
    message: 'Hoy tengo agujetas hasta en las cejas. Buen entreno el de ayer.',
    here: 'Aquí, en las esterillas. Calienta, que empezamos.', going: 'Voy al Forja, que he quedado para entrenar.', bye: 'A la ducha. Buen entreno.',
  },
  {
    // La tele del Bar El Rincón (data/vallesco.ts: «la tele con el fútbol por la noche»), desde la puerta.
    id: 'partido', npc: 'ada', what: 'ver el partido en El Rincón', minState: 'FRIEND',
    point: 'CORNER_BAR_SMOKE_01', from: '21:00', until: '21:30', place: 'la puerta del Bar El Rincón', days: ANY_DAY, outdoor: true, alt: 'entrenar',
    invite: 'Echan el partido en El Rincón {cuando}. ¿Lo vemos? Desde la puerta se ve la tele y no hay que gritar.',
    yes: 'Bien. Nos vemos {cuando} en la puerta de El Rincón.',
    later: 'Vale, {cuando}. También hay partido.',
    no: 'Vale. Te cuento quién gana.',
    talk: {
      ask: '¿Con quién vas? Yo con los de rojo, que van perdiendo.',
      minutes: 90, cost: 3,
      choices: [
        { key: 'rojo', label: 'Con los de rojo, contigo', reply: ['¡Eso! Los que van perdiendo son los míos.', 'Remontan en el descuento. Ada grita más que todo el bar.'], social: { friendship: 4 }, wellbeing: 4, after: 'Los de rojo remontaron. Quiero creer que fue por nuestros gritos.' },
        { key: 'apuesta', label: 'Con los otros: apostamos un café', reply: ['Traición. Me encanta. Hecho.', 'Ganan los otros. Ada paga la ronda sin rechistar.'], social: { friendship: 3, trust: 1 }, after: 'Te debo un café por lo del partido. Me lo cobras cuando quieras.' },
        { key: 'hablar', label: 'Me da igual el fútbol: cuéntame tú', reply: ['...¿En serio? Vale.', 'Con el partido de fondo, te cuenta lo del examen como no se lo ha contado a nadie.'], social: { trust: 4 }, wellbeing: 2, after: 'Lo del otro día en El Rincón... el partido ni lo vi. Gracias por preguntar.' },
      ],
    },
    message: 'Ayer en El Rincón me lo pasé mejor que en todo el mes. Y eso que el partido fue malo.',
    here: 'Aquí, en la puerta. Ya ha empezado.', going: 'Voy a El Rincón, que hay partido.', bye: 'Me voy a casa. Buen partido.',
  },
  // ------------------------------------------------------------------ Amaia: tecnología, lectura
  {
    id: 'cafe', npc: 'amaia', what: 'tomar un café en el Molinillo', minState: 'ACQUAINTANCE',
    point: 'MOLINILLO_TABLE_04', from: '17:30', until: '18:00', place: 'el Molinillo', days: ANY_DAY,
    invite: '¿Un café {cuando} en el Molinillo? Sin portátil. Lo prometo.',
    yes: 'Bien. Nos vemos {cuando} en el Molinillo. Sin portátil.',
    later: 'Vale, {cuando}. Me lo apunto en el calendario.',
    no: 'Vale. Otro día. Sin problema.',
    talk: {
      ask: 'Llevo semanas sin desconectar. Tú, ¿cómo lo haces?',
      minutes: 60, cost: 3,
      choices: [
        { key: 'truco', label: 'El móvil fuera de la mesa', reply: ['...Vale, lo pruebo ahora mismo.', 'Deja el móvil en el bolso. A los cinco minutos ya no lo mira.'], social: { trust: 3 }, wellbeing: 2, after: 'Sigo dejando el móvil fuera de la mesa. Funciona, el muy tonto.' },
        { key: 'reto', label: 'Un reto: nada de correo después de las siete', reply: ['Una semana. Si fallo, invito yo al siguiente café.'], social: { friendship: 3 }, after: 'Llevo días sin mirar el correo después de las siete. El reto va bien.' },
        { key: 'escuchar', label: 'Escucharla, sin consejos', reply: ['Habla un buen rato. Al final suspira.', 'Gracias. No necesitaba un consejo, necesitaba decirlo.'], social: { trust: 4 }, wellbeing: 3, after: 'Lo del Molinillo me vino bien. Gracias por escuchar sin arreglarme la vida.' },
      ],
    },
    message: 'Ayer cerré el portátil después del café y no se acabó el mundo. Repetimos.',
    here: 'Aquí, en el Molinillo. Sin portátil, mira.', going: 'Voy al Molinillo, que he quedado.', bye: 'Me voy a casa. Gracias por el rato.',
  },
  // Sin «jugar en el arcade»: los salones (Nova en Ribera, Delta en Cuatro Ríos) no se alcanzan a pie desde Vallesco y
  // las rutinas de quien tiene historia no cogen el metro (systems/Navigation.worldRoute). Proponerlo sería un plan falso.
];

const planId = (p: SocialPlan): string => `${PREFIX}${p.id}`;
const of = (npc: string): SocialPlan[] => SOCIAL_PLANS.filter((p) => p.npc === npc);
const byId = (id: string): SocialPlan => SOCIAL_PLANS.find((p) => p.id === id)!;
const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const hhmm = (m: number): string => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Sus planes de historia (StoryDef.plans): uno por salida, con su charla. */
export function socialPlanDefs(npc: string): Record<string, PlanDef> {
  return Object.fromEntries(of(npc).map((p): [string, PlanDef] => [planId(p), {
    routine: `plan-${planId(p)}`, point: p.point, from: p.from, until: p.until, place: p.place, days: p.days,
    ...(p.outdoor ? { outdoor: true as const } : {}),
    ...(p.on ? { on: p.on } : {}),
    talk: {
      ask: p.talk.ask, minutes: p.talk.minutes, cost: p.talk.cost,
      choices: p.talk.choices.map((c) => ({
        label: c.label, reply: c.reply,
        then: { social: c.social, event: planId(p), decision: [`${planId(p)}-charla`, c.key] as const },
        ...(c.wellbeing ? { wellbeing: c.wellbeing } : {}),
      })),
    },
  }]));
}

/**
 * Las invitaciones (StoryDef.beats): para mañana, si os conocéis lo bastante, sin enfado ni otro plan, ella libre y
 * tú sin otro plan a esa hora (Story.offerFits), y espaciadas (`quiet`). Se contestan ese mismo día, aquí o por el móvil.
 */
export function socialPlanBeats(npc: string, flags: { met: string; conflict: string }): Beat[] {
  return of(npc).map((p): Beat => {
    const id = planId(p);
    const alt = p.alt ? byId(p.alt) : undefined;
    return {
      id, phone: true, offer: id, offerIn: 1, ttl: 0,
      when: { flags: [flags.met], notFlags: [flags.conflict], minState: p.minState, plan: 'none', quiet: { prefix: PREFIX, days: QUIET }, chance: CHANCE, after: '10:00' },
      say: [p.invite],
      choices: [
        { label: 'Vale, allí estaré', inDays: 1, reply: [p.yes], then: { decision: [id, 'si'], event: `${id}-quedada` } },
        { label: 'Mejor otro día', inDays: 2, busy: ['Ese día no me cuadra. ¿Otro?'], reply: [p.later], then: { decision: [id, 'aplazado'], event: `${id}-quedada` } },
        ...(alt ? [{
          label: `¿Y si mejor ${alt.what}?`, plan: planId(alt), busy: ['Ese día no me cuadra. ¿Otro?'],
          reply: [`Hecho: ${alt.what}, {cuando} en {lugar}.`], then: { decision: [id, 'otro'] as const, event: `${planId(alt)}-quedada` },
        }] : []),
        // Sin efecto social: decir que no a un plan no es un desaire.
        { label: 'Esta vez paso', reply: [p.no], then: { decision: [id, 'no'], mood: -1, event: `${PREFIX}rechazada` } },
      ],
    };
  });
}

/** Lo que recuerda en persona: lo que elegiste en la salida (unos días) y, si le dijiste que no, sin rencor. */
export function socialPlanOpeners(npc: string): Opener[] {
  return [
    ...of(npc).flatMap((p) => p.talk.choices.map((c): Opener => ({ when: { decision: [`${planId(p)}-charla`, c.key], recent: { event: planId(p), days: 5 } }, text: [c.after] }))),
    { when: { ago: { event: `${PREFIX}rechazada`, days: 1 } }, text: ['Lo de ayer, tranquilidad. Ya saldrá otro plan.'] },
  ];
}

/** Lo que escribe al día siguiente de la salida. */
export function socialPlanMessages(npc: string): StoryMessage[] {
  return of(npc).map((p) => ({ id: planId(p), when: { ago: { event: planId(p), days: 1 } }, text: [p.message] }));
}

/** Sus rutinas de esos días (data/characters.ts): por la mañana a lo suyo, a su hora en el sitio y luego a casa. */
export function socialPlanRoutines(npc: string, home: string, morning: Pick<Stop, 'at' | 'point'>): Routine[] {
  return of(npc).map((p): Routine => {
    const from = minutes(p.from);
    const back = minutes(morning.at) + 70;
    // Una salida por la mañana (el Rastro) va antes que lo suyo: ese día no hay rato de mañana.
    const before: Stop[] = back < from - 60
      ? [
          { ...morning, lines: [`Hoy he quedado: ${p.what}.`], going: ['Voy a lo mío un rato, que luego he quedado.'] },
          { at: hhmm(back), point: home, lines: [], going: ['Me subo a casa un rato.'] },
        ]
      : [];
    return {
      id: `plan-${planId(p)}`, days: p.days, weight: 1, story: true,
      stops: [
        ...before,
        { at: hhmm(from - 10), point: p.point, lines: [p.here], going: [p.going] },
        // Llega a casa una hora después de la charla: sale tarde aunque viva lejos, nunca antes de que acabe la franja.
        { at: hhmm(minutes(p.until) + p.talk.minutes + 60), point: home, lines: [], going: [p.bye] },
      ],
    };
  });
}
