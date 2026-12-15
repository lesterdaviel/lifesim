// VID-03 F2 · Catálogo de microhistorias (systems/MicroStories las hace nacer, elegir y resolver).
// Una historia futura es otra entrada de MICRO_STORIES: systems/ no se toca. Sólo datos.
import type { MicroTrigger } from '../systems/MicroStories.ts';
import type { SocialDelta } from '../systems/Social.ts';

export interface MicroOptionEffects {
  /** Dinero al elegir (negativo: sale de la cartera). Para elegirla hace falta tenerlo libre. */
  money?: number;
  /** Sufijo del movementId del ledger: `ms:<storyId>:<movement>`. */
  movement?: string;
  rel?: Partial<SocialDelta>;
  /** Recuerdo social (noteSocialMemory en F4). */
  memory?: string;
  /** Se entrega un regalo de la bolsa (Gifts.giveGift en F4). Para elegirla hace falta tener alguno. */
  gift?: true;
  /** Concepto del cobro en Cuentas (si no, el label de la opción). */
  ledger?: string;
  /** FUN-10 · relación y recuerdo con las demás personas de la historia (actors[1..]). */
  others?: Partial<SocialDelta>;
  othersMemory?: string;
  /** FUN-10 · título de la entrada del diario (VID-11) que deja esta respuesta. */
  diary?: string;
}

export interface MicroOptionDef {
  id: string;
  label: string;
  effects: MicroOptionEffects;
  /** Días tras elegir hasta que el NPC responde. */
  responseInDays: number;
  /** La respuesta: lo que dice ese día y, si hay, el dinero que vuelve. */
  /** `ledger`: concepto del abono en Cuentas (si no, el label de la opción). */
  respond: { line: string; money?: number; movement?: string; ledger?: string };
  texts: {
    /** Lo que dices al elegir. */
    offer: string;
    /** Nota del móvil al resolver o expirar. {day}: día de la elección (o de la expiración). */
    recall: { title: string; body: string };
  };
}

export interface MicroStoryDef {
  id: string;
  priority: number;
  actors: readonly string[];
  trigger: MicroTrigger;
  cooldownDays: number;
  /** El planteamiento, en boca del actor (también el mensaje del móvil si hay contacto). */
  pitch: string;
  /** Debe incluir 'ignore': es la que se aplica si nadie elige a tiempo. */
  options: readonly MicroOptionDef[];
}

export const MICRO_STORIES: readonly MicroStoryDef[] = [
  {
    id: 'rent-nati',
    priority: 1,
    actors: ['nati'],
    trigger: { kind: 'npc-shortfall', npc: 'nati' },
    cooldownDays: 14,
    pitch: 'Fin de mes y no me cuadra el alquiler del local. Me faltan treinta. Veinte años y todavía pasa.',
    options: [
      {
        id: 'lend',
        label: 'Prestarle 30 €',
        effects: { money: -30, movement: 'lend', rel: { friendship: 6, trust: 4 }, memory: 'te echó una mano con el alquiler', ledger: 'Préstamo a Nati' },
        responseInDays: 1,
        respond: { line: 'Toma, los treinta y algo más. No se me olvida.', money: 36, movement: 'repay', ledger: 'Nati te devuelve el préstamo' },
        texts: {
          offer: 'Toma, treinta. Ya me los devolverás.',
          recall: { title: 'Le presté 30 € a Nati para el alquiler', body: 'Día {day}: le dejé 30 € para el local. Me devolvió 36 €.' },
        },
      },
      {
        id: 'gift',
        label: 'Llevarle algo de la bolsa',
        effects: { gift: true },
        responseInDays: 2,
        respond: { line: 'Al final cuadró el mes. Y lo que me trajiste lo tengo en el espejo.' },
        texts: {
          offer: 'No llevo dinero, pero esto es para ti. Para animar el local.',
          recall: { title: 'Le llevé algo a Nati por lo del alquiler', body: 'Día {day}: le di un regalo de la bolsa. Cuadró el mes.' },
        },
      },
      {
        id: 'ignore',
        label: 'Ahora no puedo',
        effects: { rel: { mood: -4, trust: -2 }, memory: 'no le dijiste nada del alquiler' },
        responseInDays: 2,
        respond: { line: 'Ya salió lo del alquiler. Sin ayuda, pero salió.' },
        texts: {
          offer: 'Ahora no puedo, Nati. Lo siento.',
          recall: { title: 'No ayudé a Nati con el alquiler', body: 'Día {day}: no le eché una mano. Se le notó.' },
        },
      },
    ],
  },
  // ------------------------------------------------------------ FUN-10 · momentos urbanos
  // Ocho situaciones breves con gente que ya conoces (`known`: hay que haber hablado antes). Nacen por azar
  // determinista sólo si el día cuadra (tiempo, partido, eventos de la ciudad, amistad, aniversario) y respetan los
  // enfriamientos de VID-03 (una activa a la vez, 3 días entre historias, 10 por persona, `cooldownDays` por historia).
  // Ignorarlas es siempre posible: si no contestas en tres días se aplica 'ignore', que en casi todas no cuesta nada.
  // Frente a lo que ya había, no repiten «prestar dinero» (el alquiler de Nati) ni las quedadas (SocialEvents) ni las
  // oportunidades del móvil: la celebración improvisada y la noche de varias oportunidades se cambian por el
  // aniversario de un local y la foto antigua del barrio.
  {
    // Un antiguo compañero que aparece de repente: Ángel, de los años de clase, de vuelta en el barrio.
    id: 'reencuentro-angel',
    priority: 0,
    actors: ['angel'],
    trigger: { kind: 'moment', npc: 'angel', p: 0.08, minDay: 8 },
    cooldownDays: 60,
    pitch: '¡No me lo creo! ¿Te acuerdas de mí? Del instituto, la última fila. Estoy de vuelta una temporada. ¿Un café un día y nos ponemos al día?',
    options: [
      {
        id: 'cafe',
        label: 'Quedar para ponerse al día',
        effects: { rel: { friendship: 8, trust: 3 }, memory: 'os pusisteis al día después de años', diary: 'Me reencontré con Ángel, del instituto' },
        responseInDays: 1,
        respond: { line: 'Qué bien lo de ayer. Ni me acordaba de lo del viaje de fin de curso. Hay que repetir.' },
        texts: { offer: 'Claro que me acuerdo. Mañana mismo, si te va.', recall: { title: 'Me reencontré con Ángel', body: 'Día {day}: un compañero del instituto, de vuelta en el barrio. Nos pusimos al día.' } },
      },
      {
        id: 'later',
        label: 'Saludar y quedar «un día de estos»',
        effects: { rel: { friendship: 2 } },
        responseInDays: 3,
        respond: { line: 'Lo del café sigue en pie, ¿eh? Cuando tú digas.' },
        texts: { offer: 'Qué alegría. Un día de estos lo hablamos.', recall: { title: 'Ángel ha vuelto al barrio', body: 'Día {day}: me saludó un compañero del instituto. Quedamos en vernos «un día de estos».' } },
      },
      {
        id: 'ignore',
        label: 'Ahora no tengo tiempo',
        effects: {},
        responseInDays: 2,
        respond: { line: 'Te vi con prisa el otro día. Otra vez será.' },
        texts: { offer: 'Perdona, voy fatal de tiempo.', recall: { title: 'Ángel me saludó con prisa', body: 'Día {day}: no me paré con Ángel. Otra vez será.' } },
      },
    ],
  },
  {
    // Un músico callejero buscando ayuda: Dani toca en la calle el día que hay evento en la ciudad y le falta un cable.
    id: 'musico-dani',
    priority: 0,
    actors: ['dani'],
    trigger: { kind: 'moment', npc: 'dani', p: 0.25, event: true, minDay: 5 },
    cooldownDays: 30,
    pitch: 'Hoy hay gente en la calle y tengo la actuación montada… y se me ha roto el cable del altavoz. ¿Me echas un cable? Literalmente.',
    options: [
      {
        id: 'cable',
        label: 'Pagarle un cable (8 €)',
        effects: { money: -8, movement: 'cable', rel: { friendship: 5, trust: 3 }, memory: 'le pagaste el cable para tocar', ledger: 'Cable para la actuación de Dani', diary: 'Dani tocó gracias a un cable de ocho euros' },
        responseInDays: 1,
        respond: { line: 'Anoche cerré con la canción que te gustaba. La gente pidió otra. Te debo una de verdad.' },
        texts: { offer: 'Toma, compra uno. Que suene.', recall: { title: 'Le pagué el cable a Dani', body: 'Día {day}: 8 € de cable y Dani pudo tocar. La gente pidió otra.' } },
      },
      {
        id: 'hat',
        label: 'Quedarse a pasar la gorra',
        effects: { rel: { friendship: 4, mood: 3 }, memory: 'le pasaste la gorra en la actuación', diary: 'Pasé la gorra en la actuación de Dani' },
        responseInDays: 1,
        respond: { line: 'Con un altavoz de prestado y tú con la gorra, sacamos para cenar los dos. Eso es un equipo.' },
        texts: { offer: 'Yo te paso la gorra y pedimos un altavoz a los de al lado.', recall: { title: 'Pasé la gorra con Dani', body: 'Día {day}: Dani tocó con un altavoz prestado y yo pasé la gorra.' } },
      },
      {
        id: 'ignore',
        label: 'No puedo ayudarte',
        effects: {},
        responseInDays: 2,
        respond: { line: 'Al final toqué a capela. Salió raro, pero salió.' },
        texts: { offer: 'Lo siento, hoy no puedo.', recall: { title: 'Dani se quedó sin cable', body: 'Día {day}: no ayudé a Dani. Tocó a capela.' } },
      },
    ],
  },
  {
    // Una conversación inesperada en el metro: un día de lluvia, Rocío (seguridad del metro) en su descanso, en el andén.
    id: 'anden-rocio',
    priority: 0,
    actors: ['rocio'],
    trigger: { kind: 'moment', npc: 'rocio', p: 0.3, rain: true, minDay: 4 },
    cooldownDays: 30,
    pitch: 'Con esta lluvia el andén está lleno y el tren viene con retraso. Me toca descanso: ¿te importa si espero contigo? Hoy necesito hablar con alguien que no lleve uniforme.',
    options: [
      {
        id: 'share',
        label: 'Contarle algo tuyo',
        effects: { rel: { trust: 6, friendship: 3 }, memory: 'os contasteis cosas esperando el tren', diary: 'Una conversación con Rocío esperando el metro' },
        responseInDays: 2,
        respond: { line: 'Me quedé pensando en lo que me contaste en el andén. Gracias por la confianza.' },
        texts: { offer: 'Claro. Te cuento lo mío y tú me cuentas lo tuyo.', recall: { title: 'Hablé con Rocío en el andén', body: 'Día {day}: el tren tardó y Rocío y yo nos contamos cosas. Me quitó un peso de encima.' } },
      },
      {
        id: 'listen',
        label: 'Escucharla',
        effects: { rel: { friendship: 4, mood: 4 }, memory: 'la escuchaste en su descanso' },
        responseInDays: 2,
        respond: { line: 'Ya estoy mejor. A veces basta con que alguien te escuche diez minutos en un andén.' },
        texts: { offer: 'Cuéntame. Tenemos hasta que llegue el tren.', recall: { title: 'Escuché a Rocío en el andén', body: 'Día {day}: Rocío necesitaba hablar. La escuché hasta que llegó el tren.' } },
      },
      {
        id: 'ignore',
        label: 'Prefiero esperar a solas',
        effects: {},
        responseInDays: 2,
        respond: { line: 'Qué día el de la lluvia, ¿eh? Ya pasó.' },
        texts: { offer: 'Hoy prefiero ir a lo mío, perdona.', recall: { title: 'Un día de lluvia en el andén', body: 'Día {day}: esperé el tren a solas.' } },
      },
    ],
  },
  {
    // Un comercio habitual que celebra su aniversario: Casa Tomás, una vez por temporada, abre la puerta a los de siempre.
    id: 'aniversario-tomas',
    priority: 0,
    actors: ['tomas'],
    trigger: { kind: 'moment', npc: 'tomas', p: 0.6, cycle: [90, 30, 33] },
    cooldownDays: 80,
    pitch: 'Esta semana Casa Tomás cumple años: mi padre abrió un día como este. Hacemos un brindis con los de siempre después de cerrar. ¿Te pasas?',
    options: [
      {
        id: 'toast',
        label: 'Ir al brindis',
        effects: { rel: { friendship: 6, mood: 5 }, memory: 'brindaste en el aniversario de Casa Tomás', diary: 'Brindé en el aniversario de Casa Tomás' },
        responseInDays: 1,
        respond: { line: 'Mi padre preguntó quién eras. Le dije que de los de siempre. Le hizo ilusión.' },
        texts: { offer: 'Allí estaré. ¿Llevo algo?', recall: { title: 'El aniversario de Casa Tomás', body: 'Día {day}: brindis después de cerrar con los de siempre. El padre de Tomás contó cómo empezó todo.' } },
      },
      {
        id: 'gift',
        label: 'Llevarle algo de la bolsa',
        effects: { gift: true, rel: { trust: 3 }, memory: 'le llevaste un detalle por el aniversario', diary: 'Le llevé un detalle a Tomás por el aniversario' },
        responseInDays: 1,
        respond: { line: 'Lo que me trajiste lo hemos puesto en la barra, al lado de la foto de la inauguración.' },
        texts: { offer: 'No me quedo al brindis, pero toma esto para el local.', recall: { title: 'Un detalle para Casa Tomás', body: 'Día {day}: le llevé un regalo a Tomás por el aniversario del restaurante.' } },
      },
      {
        id: 'ignore',
        label: 'Esta vez no puedo',
        effects: {},
        responseInDays: 2,
        respond: { line: 'El brindis salió bien. El año que viene te guardo sitio.' },
        texts: { offer: 'Esta vez no llego, Tomás. Felicidades.', recall: { title: 'No fui al aniversario de Casa Tomás', body: 'Día {day}: no me pasé por el brindis.' } },
      },
    ],
  },
  {
    // Una amiga que necesita compañía después de un mal día: Paula, sólo si ya hay amistad de verdad.
    id: 'mal-dia-paula',
    priority: 0,
    actors: ['paula'],
    trigger: { kind: 'moment', npc: 'paula', p: 0.12, minFriendship: 20, days: [0, 1, 2, 3, 4] },
    cooldownDays: 45,
    pitch: 'Hoy ha sido de esos días. En el trabajo, todo mal. No quiero hablar de ello… pero tampoco quiero estar sola. ¿Damos una vuelta?',
    options: [
      {
        id: 'walk',
        label: 'Acompañarla un rato',
        effects: { rel: { trust: 8, friendship: 5, mood: 6 }, memory: 'la acompañaste en un mal día', diary: 'Acompañé a Paula después de un mal día' },
        responseInDays: 1,
        respond: { line: 'Gracias por lo de ayer. No dijimos casi nada y fue justo lo que necesitaba.' },
        texts: { offer: 'Vamos. No hace falta hablar.', recall: { title: 'Una vuelta con Paula', body: 'Día {day}: Paula tuvo un mal día. Dimos una vuelta casi sin hablar.' } },
      },
      {
        id: 'message',
        label: 'Ahora no, pero escribirle luego',
        effects: { rel: { trust: 2, mood: 2 } },
        responseInDays: 1,
        respond: { line: 'Me vino bien tu mensaje de anoche. Ya estoy mejor.' },
        texts: { offer: 'Ahora no puedo, pero luego te escribo. Prometido.', recall: { title: 'Le escribí a Paula', body: 'Día {day}: no pude acompañarla, pero le escribí por la noche.' } },
      },
      {
        id: 'ignore',
        label: 'No es buen momento',
        effects: { rel: { trust: -2 }, memory: 'no estuviste en su mal día' },
        responseInDays: 2,
        respond: { line: 'Ya pasó lo del otro día. No te preocupes, de verdad.' },
        texts: { offer: 'Hoy no es buen momento, lo siento.', recall: { title: 'No acompañé a Paula', body: 'Día {day}: Paula me pidió compañía y no estuve.' } },
      },
    ],
  },
  {
    // Un objeto perdido que conecta a dos personajes: Sira encuentra en el archivo una cartera con fotos de Gus.
    id: 'cartera-sira-gus',
    priority: 0,
    actors: ['sira', 'gus'],
    trigger: { kind: 'moment', npc: 'sira', p: 0.1, minDay: 10 },
    cooldownDays: 90,
    pitch: 'Alguien se dejó esto en la sala del archivo: una cartera vieja con fotos de mercadillos de todas partes. Creo que es de Gus, el de Retales, la tienda vintage del Rastro. Tú le conoces, ¿no?',
    options: [
      {
        id: 'return',
        label: 'Llevársela a Gus',
        effects: {
          rel: { friendship: 4, trust: 4 }, memory: 'le devolvisteis la cartera a Gus entre los dos',
          others: { friendship: 6, trust: 5 }, othersMemory: 'le devolviste la cartera con las fotos', diary: 'Devolví a Gus la cartera que encontró Sira',
        },
        responseInDays: 2,
        respond: { line: 'Gus vino al archivo a darme las gracias. Hemos quedado para escanear sus fotos de mercadillos. Qué cosas.' },
        texts: { offer: 'Dámela, se la llevo yo.', recall: { title: 'La cartera de Gus', body: 'Día {day}: Sira encontró la cartera de Gus y se la llevé. Ahora van a escanear juntos sus fotos de mercadillos.' } },
      },
      {
        id: 'tell',
        label: 'Decirle a Sira dónde encontrarlo',
        effects: { rel: { friendship: 2 }, memory: 'le dijiste dónde encontrar a Gus' },
        responseInDays: 2,
        respond: { line: 'Fui a buscar a Gus con la cartera. Casi llora. Gracias por decirme dónde.' },
        texts: { offer: 'Tiene Retales, la tienda vintage del Rastro. Pásate tú.', recall: { title: 'La cartera de Gus', body: 'Día {day}: le dije a Sira dónde encontrar a Gus para devolvérsela.' } },
      },
      {
        id: 'ignore',
        label: 'Ni idea, la verdad',
        effects: {},
        responseInDays: 3,
        respond: { line: 'La cartera está en objetos perdidos. Alguien vendrá a por ella.' },
        texts: { offer: 'Ni idea, lo siento.', recall: { title: 'Una cartera en el archivo', body: 'Día {day}: Sira encontró una cartera. No supe ayudarla.' } },
      },
    ],
  },
  {
    // Un descubrimiento: Inés, jubilada, enseña una foto del barrio de hace cincuenta años (sin dinero de por medio).
    id: 'foto-ines',
    priority: 0,
    actors: ['ines'],
    trigger: { kind: 'moment', npc: 'ines', p: 0.1, minDay: 6 },
    cooldownDays: 90,
    pitch: 'Mira lo que he encontrado ordenando: el barrio en el setenta y tantos. Esa esquina era una vaquería. ¿A que no lo sabías?',
    options: [
      {
        id: 'story',
        label: 'Pedirle que te cuente la historia',
        effects: { rel: { friendship: 5, mood: 4 }, memory: 'te contó cómo era el barrio', diary: 'Inés me enseñó cómo era el barrio hace cincuenta años' },
        responseInDays: 2,
        respond: { line: 'He encontrado más fotos. La de la verbena de la plaza te la guardo, que te va a gustar.' },
        texts: { offer: 'Cuéntamelo todo. ¿Qué había donde está el metro?', recall: { title: 'El barrio de Inés', body: 'Día {day}: Inés me contó que donde está el metro había una vaquería y que la plaza tenía verbena cada agosto.' } },
      },
      {
        id: 'photo',
        label: 'Hacerle una foto a la foto',
        effects: { rel: { friendship: 2 }, memory: 'te dejó fotografiar su foto antigua' },
        responseInDays: 2,
        respond: { line: '¿Sigues teniendo la foto en el móvil? Enséñasela a alguien joven, que se sorprenden.' },
        texts: { offer: '¿Me dejas hacerle una foto? Para tenerla.', recall: { title: 'Una foto del barrio antiguo', body: 'Día {day}: guardé en el móvil la foto de Inés del barrio en los setenta.' } },
      },
      {
        id: 'ignore',
        label: 'Otro día me la enseñas',
        effects: {},
        responseInDays: 2,
        respond: { line: 'La foto sigue en el cajón, cuando quieras.' },
        texts: { offer: 'Otro día me la enseñas con calma.', recall: { title: 'La foto de Inés', body: 'Día {day}: Inés quería enseñarme una foto antigua. Quedó para otro día.' } },
      },
    ],
  },
  {
    // Día de partido: Tere guarda un taburete en la barra del Bar Ribera para ver juntos al Halcón (SIM-03, el partido).
    id: 'partido-tere',
    priority: 0,
    actors: ['tere'],
    trigger: { kind: 'moment', npc: 'tere', p: 0.35, match: true, minDay: 3 },
    cooldownDays: 30,
    pitch: 'Hoy juega el Halcón. Te guardo un taburete en la barra, que con el partido esto se llena. Y si ganamos, la primera ronda la pongo yo.',
    options: [
      {
        id: 'watch',
        label: 'Ver el partido en la barra',
        effects: { rel: { friendship: 6, mood: 5 }, memory: 'visteis juntos el partido del Halcón', diary: 'Vi el partido del Halcón en la barra de Tere' },
        responseInDays: 1,
        respond: { line: 'Qué partido el de ayer. Tu taburete ya es tuyo, que lo sepas.' },
        texts: { offer: 'Guárdamelo. Llevo la bufanda.', recall: { title: 'El partido en el Bar Ribera', body: 'Día {day}: vi el partido del Halcón en la barra de Tere, con medio barrio gritando.' } },
      },
      {
        id: 'halftime',
        label: 'Pasarse en el descanso',
        effects: { rel: { friendship: 2 } },
        responseInDays: 1,
        respond: { line: 'Te fuiste en lo mejor, ¿eh? La segunda parte fue otra cosa.' },
        texts: { offer: 'Me paso en el descanso, que antes no llego.', recall: { title: 'Un rato del partido con Tere', body: 'Día {day}: me pasé por el Bar Ribera en el descanso.' } },
      },
      {
        id: 'ignore',
        label: 'Hoy no veo el partido',
        effects: {},
        responseInDays: 1,
        respond: { line: 'El partido, ni te lo cuento. Ya vendrás otro día.' },
        texts: { offer: 'Hoy paso del fútbol, Tere.', recall: { title: 'Día de partido', body: 'Día {day}: no fui a ver el partido al bar de Tere.' } },
      },
    ],
  },
];
