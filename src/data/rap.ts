/**
 * «A ras de suelo», el corro de rimas del Parque del Olmo: los miércoles de 19 a 21 (data/popups.ts 'a-ras-de-suelo').
 * Aquí, sólo lo que se dice; las reglas están en systems/Rap.ts, quién va y dónde se pone en data/streetActs.ts
 * ('corro-olmo') y cómo se mueve en world/CorroView.ts. Nombres, textos y base son propios del juego.
 */

/** Los sitios del centro, en el orden de StreetAct.pitch: presentadora y dos MC. Del cuarto en adelante, público. */
export const HOST = 0;
export const MCS = [1, 2] as const;
/** Quién lleva el corro, en el orden de StreetAct.crew.cast: Vela y los tres MC, que se turnan de dos en dos (StreetActs.castAt). */
export const RAP_CAST = ['Vela', 'Tiza', 'Errata', 'Nudo'] as const;
export const RIVALS = ['Tiza', 'Errata', 'Nudo'] as const;
export type Rival = (typeof RIVALS)[number];

/** Donde espera el MC que cede su sitio en el centro (punto de data/vallesco.ts). */
export const CORRO_CEDE = 'CORRO_CEDE';

/** Con qué se contesta. Cambiar de uno a otro suma desde el segundo turno. */
export type Resource = 'vuelta' | 'doble' | 'detalle';
export const RESOURCES: Readonly<Record<Resource, string>> = { vuelta: 'darle la vuelta', doble: 'el doble sentido', detalle: 'el detalle de aquí' };

export interface Reply {
  text: string;
  /** Cuánto devuelve lo que le han dicho: 2, entero; 1, a medias; 0, contesta pero no devuelve nada. */
  points: 0 | 1 | 2;
  /** Sin él, contesta a secas. */
  resource?: Resource;
  /** Qué referencia devuelve, o por qué no: lo dice Vela después. */
  note: string;
}

export interface Attack {
  id: string;
  by: Rival;
  text: string;
  replies: readonly [Reply, Reply, Reply];
  /** Lo que dice el rival de esa réplica antes de seguir: si se la han devuelto entera y si no. */
  after: { good: string; bad: string };
}

/** Cómo es cada rival y la marca que pone (de 11): se dice antes de empezar y no se mueve. */
export const RIVAL_STYLE: Readonly<Record<Rival, { mark: 5 | 6 | 7; line: string }>> = {
  Tiza: { mark: 5, line: 'Tiza se fija en todo lo que hay alrededor y lo usa contra ti.' },
  Errata: { mark: 6, line: 'Errata juega con palabras que quieren decir dos cosas.' },
  Nudo: { mark: 7, line: 'Nudo aprieta con el ritmo para que contestes con prisa.' },
};

export const ATTACKS: readonly Attack[] = [
  // ------------------------------------------------------------ Tiza: mira la calle y señala
  {
    id: 'cordon', by: 'Tiza', text: 'Llevas un cordón suelto desde la entrada: ni tus zapatos se quedan a escucharte.',
    replies: [
      { text: 'El cordón va suelto porque yo no me ato; tú llevas el nudo en la lengua.', points: 2, resource: 'vuelta', note: 'Recoges el cordón suelto y le dejas a Tiza el nudo en la lengua.' },
      { text: 'Con estos zapatos he cruzado el parque, y tú no te has movido del sitio.', points: 1, resource: 'detalle', note: 'Defiendes los zapatos, pero el cordón suelto se queda sin contestar.' },
      { text: 'Vale, me lo ato. Dame un segundo, que así no hay quien rime.', points: 0, note: 'Te agachas a atarte el cordón: le has dado la razón.' },
    ],
    after: { good: 'El nudo me lo quedo yo. Bien visto, y eso que el que mira soy yo.', bad: 'El cordón sigue suelto. Y la respuesta, también.' },
  },
  {
    id: 'farola', by: 'Tiza', text: 'Esa farola lleva un rato parpadeando: es la única que te pide que pares.',
    replies: [
      { text: 'Parpadea porque anda corta de luces. Se le habrá pegado de tenerte cerca.', points: 2, resource: 'doble', note: '«Corta de luces» devuelve el parpadeo: vale para la farola y para quien se arrima a ella.' },
      { text: 'A mí me pide que pare. A ti ni te mira: no le has dado motivo.', points: 1, resource: 'vuelta', note: 'Le devuelves el «que pares», pero el parpadeo se queda sin respuesta.' },
      { text: 'Será el cable. Habría que avisar para que vengan a cambiarla.', points: 0, note: 'Explicas la avería de la farola y dejas la pulla donde estaba.' },
    ],
    after: { good: 'Corta de luces. Esa me la apunto en la libreta.', bad: 'Hasta la farola esperaba más de ti.' },
  },
  {
    id: 'banco', by: 'Tiza', text: 'Te he visto ensayar en ese banco: se levantó hasta la señora de las pipas.',
    replies: [
      { text: 'En ese banco tengo yo crédito, y sin pagar intereses.', points: 1, resource: 'doble', note: 'Buen doble sentido con «banco», pero la señora que se levantó sigue sin respuesta.' },
      { text: 'Se levantó para aplaudir. Tú que tanto miras, ¿justo ahí parpadeaste?', points: 2, resource: 'vuelta', note: 'Conviertes el «se levantó» en un aplauso, y el que no se fijó es él.' },
      { text: 'Es que ese banco está frío, y a ciertas horas no apetece quedarse.', points: 0, note: 'Disculpas a la señora por levantarse: le das la razón a Tiza.' },
    ],
    after: { good: 'Pues sí que parpadeé. Tendré que mirar mejor.', bad: 'Y la señora, que yo sepa, no ha vuelto.' },
  },
  {
    id: 'altavoz', by: 'Tiza', text: 'Te arrimas al altavoz para que la base tape lo que dices.',
    replies: [
      { text: 'Es que en la base se está bien. Desde ahí se construye todo.', points: 0, resource: 'doble', note: 'Juegas con «base», pero reconoces que te escondes detrás de ella.' },
      { text: 'Mira hacia dónde apunta el altavoz: a quien está tapando es a ti.', points: 2, resource: 'detalle', note: 'Señalas a dónde apunta el altavoz: el tapado pasa a ser él.' },
      { text: 'A mí se me oye hasta en la pista. A ti hay que leerte los labios.', points: 1, resource: 'vuelta', note: 'Defiendes tu voz y te metes con la suya, pero del altavoz no dices nada.' },
    ],
    after: { good: 'Es verdad, me da de frente. Ni me había fijado.', bad: 'Perdona, ¿decías algo? Sólo oigo la base.' },
  },
  // ------------------------------------------------------------ Errata: una palabra, dos sentidos
  {
    id: 'tren', by: 'Errata', text: 'Llegas tarde hasta al bombo: se te fue el último tren.',
    replies: [
      { text: 'Se me fue el último tren, pero tú sigues en mi andén.', points: 2, resource: 'vuelta', note: 'Recoges el tren perdido y la dejas a ella esperando en tu andén.' },
      { text: 'Tarde no: a las siete ya estaba en el cartel, leyendo tu nombre.', points: 1, resource: 'detalle', note: 'Contestas a lo de llegar tarde, pero dejas pasar el tren.' },
      { text: 'Ya, siempre me pasa. Otro día salgo antes de casa.', points: 0, note: 'Pides perdón por el retraso: ni tren, ni andén, ni respuesta.' },
    ],
    after: { good: 'En tu andén, dice. Y sin un banco donde sentarme.', bad: 'Nada, que por aquí hoy no para ninguno.' },
  },
  {
    id: 'tablas', by: 'Errata', text: 'Tablas tienes, sí: las de la mudanza, y todavía sin montar.',
    replies: [
      { text: 'Aquí no hay tablas, se rima en el suelo. Lo pone hasta en el cartel.', points: 0, note: 'Corriges el dato de las tablas y la broma se queda sin contestar.' },
      { text: 'Tablas me faltarán, pero la que busca dónde agarrarse eres tú.', points: 1, resource: 'vuelta', note: 'Te quedas con las tablas, pero lo de montarlas no lo devuelves.' },
      { text: 'Sin montar, de acuerdo. El número, en cambio, lo has montado tú.', points: 2, resource: 'doble', note: 'Juegas con «montar»: tus tablas por montar y su numerito ya montado.' },
    ],
    after: { good: 'Montar el número… Me has pisado la especialidad.', bad: 'Las tablas siguen en la caja, por lo que oigo.' },
  },
  {
    id: 'corriente', by: 'Errata', text: 'Eres muy corriente: pasas tú y la gente se sube la cremallera.',
    replies: [
      { text: 'Pues a ti se te ha helado la sonrisa, y eso que acabo de llegar.', points: 1, resource: 'vuelta', note: 'Le devuelves el frío, pero «corriente», que era la palabra, se te escapa.' },
      { text: 'Corriente, sí: de la que da calambre. Prueba a tocarme otra vez.', points: 2, resource: 'doble', note: 'Cambias la corriente de aire por la eléctrica: la misma palabra, a tu favor.' },
      { text: 'De corriente nada. Quien me conoce dice que soy bastante especial.', points: 0, note: 'Te tomas «corriente» al pie de la letra y el juego se lo queda ella.' },
    ],
    after: { good: 'Au. Esa ha dado calambre.', bad: 'Que alguien cierre, que sigue entrando aire.' },
  },
  {
    id: 'papel', by: 'Errata', text: 'En esta función te han dado un papel: el de envolver.',
    replies: [
      { text: 'Pues acércate, que te envuelvo: la que se va a casa empaquetada eres tú.', points: 2, resource: 'vuelta', note: 'Aceptas el papel de envolver y la empaquetada es ella.' },
      { text: 'Papel no traigo, me lo sé de memoria. Mira, las manos vacías.', points: 0, note: 'Enseñas las manos, pero nadie hablaba de chuletas: contestas a otro papel.' },
      { text: 'Papel tengo. Lo que no pienso hacer es perder los papeles contigo.', points: 1, resource: 'doble', note: 'Doble sentido con «papel», pero lo de envolver se queda en el aire.' },
    ],
    after: { good: 'Empaquetada y con lazo. Te lo reconozco.', bad: 'De momento no has envuelto a nadie.' },
  },
  // ------------------------------------------------------------ Nudo: frases cortas, sin dejar hueco
  {
    id: 'cuenta', by: 'Nudo', text: 'Uno, dos, tres y cuatro. Ya he acabado. Y tú, buscando el zapato.',
    replies: [
      { text: 'Acabas pronto porque traes poco. A mí me queda media noche.', points: 1, resource: 'vuelta', note: 'Le devuelves la prisa, pero su cuenta la dejas pasar.' },
      { text: 'Espera, espera, que vas muy rápido. ¿Me repites la última?', points: 0, note: 'Le pides tiempo justo a quien te quiere meter prisa.' },
      { text: 'Uno, dos, tres y cuatro: los que se han girado a mirarme mientras contabas.', points: 2, resource: 'detalle', note: 'Le coges la cuenta y la usas para contar a la gente que te mira a ti.' },
    ],
    after: { good: 'Me has robado la cuenta. Bien robada.', bad: 'Uno. Dos. ¿Sigues ahí?' },
  },
  {
    id: 'vaso', by: 'Nudo', text: 'Más rápido. ¿No llegas? Más rápido. ¿Te paras? Te ahogas en un vaso.',
    replies: [
      { text: 'En un vaso no me ahogo: a ti te tengo calado desde la primera gota.', points: 2, resource: 'doble', note: '«Calado» es empapado y es descubierto: el vaso le cae encima a él.' },
      { text: 'Es que así no hay quien respire. Déjame un momento y sigo.', points: 0, note: 'Reconoces que te falta el aire, que es lo que quería oír.' },
      { text: 'Corre tú, que así llegas antes a ninguna parte. Yo voy a mi paso.', points: 1, resource: 'vuelta', note: 'Contestas a la prisa, pero el vaso se queda encima de la mesa.' },
    ],
    after: { good: 'Calado. Hasta los huesos.', bad: 'Te oigo respirar desde aquí.' },
  },
  {
    id: 'puerta', by: 'Nudo', text: 'Pum, la caja. Pum, el bombo. Llamas tú, y ya han cerrado.',
    replies: [
      { text: 'La caja la llevo yo: esta noche hago caja y tú pones el cambio.', points: 1, resource: 'doble', note: 'Buen juego con «caja», pero la puerta cerrada sigue sin contestar.' },
      { text: 'Han cerrado, sí: el corro. Mira alrededor. Y yo estoy dentro.', points: 2, resource: 'detalle', note: 'Conviertes el «han cerrado» en el corro que te rodea: cerrado, y contigo dentro.' },
      { text: 'Es que nadie me ha dicho a qué hora había que entrar.', points: 0, note: 'Te excusas con la hora y la puerta se queda cerrada.' },
    ],
    after: { good: 'Vale. Dentro estás.', bad: 'Toc, toc. Nada. No contesta nadie.' },
  },
  {
    id: 'manos', by: 'Nudo', text: 'Toma una. Toma dos. Te doy tres, y no te sobran manos para taparte.',
    replies: [
      { text: 'Pues yo te doy cuatro, y luego cinco, y luego las que hagan falta.', points: 0, note: 'Subes la cuenta y no dices nada con ella: es hacer ruido.' },
      { text: 'Das tres y no das una. Cuenta otra vez, despacio.', points: 1, resource: 'doble', note: '«No das una» le devuelve la cuenta, pero lo de taparte lo dejas correr.' },
      { text: 'Manos hay de sobra: míralas alrededor, y ninguna se levanta por ti.', points: 2, resource: 'detalle', note: 'Cambias las manos de taparse por las del público, y no son para él.' },
    ],
    after: { good: 'Ninguna por mí. Ya las veo.', bad: 'Te sigues tapando, y ni te he dado.' },
  },
];

/** Lo que se dicen los MC en sus rondas (systems/Rap.liveAt): un ataque y su réplica. No salen en el turno del jugador. */
export const LIVE_BARS: readonly { id: string; attack: string; hit: string }[] = [
  { id: 'tarde', attack: 'Llegas tarde hasta a tu turno: cuando rimas, ya han recogido el parque.', hit: 'Llego tarde, como el postre: la gente se queda esperando a que lo saque.' },
  { id: 'zapatillas', attack: 'Tus zapatillas piden la jubilación: más charcos que escenarios.', hit: 'Las mías se gastan de venir; las tuyas brillan porque no saben llegar.' },
  { id: 'voz', attack: 'Hablas tan bajito que el altavoz te ha pedido que lo repitas.', hit: 'Hablo bajito y te callas para oírme: mira quién manda sin subir la voz.' },
  { id: 'lista', attack: 'Traes la rima en un papel doblado, como la lista de la compra.', hit: 'En mi lista de la compra vas tú: medio kilo de humo, y ya está pagado.' },
  { id: 'farola', attack: 'A tu lado, la farola tiene más luz y mejores respuestas.', hit: '¿La farola? Ponte debajo, a ver si a mi lado por fin se te ve.' },
  { id: 'metro', attack: 'Tu rima es el último metro: mucho correr y al final va vacío.', hit: 'Si soy el último metro, sube ya: detrás de mí te vuelves andando.' },
  { id: 'banco', attack: 'De lo que cantas no se acuerda nadie, ni el banco donde lo escribes.', hit: 'Dices que nadie se acuerda, y te sabes de memoria dónde lo escribo.' },
  { id: 'paraguas', attack: 'Eres un paraguas roto: mucho abrirte y al primer viento, del revés.', hit: 'Paraguas roto, vale; pero cuando truena, mira quién se mete debajo.' },
  { id: 'sal', attack: 'A tu verso le falta sal: lo pruebo y pido la cuenta.', hit: 'La sal la pones tú, que llevas toda la tarde llorando en el plato.' },
];

export const RAP_LINES = {
  ask: '¿Vienes a mirar o te guardo el siguiente?',
  before: 'Estamos montando. A las siete se abre el corro; coge sitio, que es a ras de suelo.',
  after: 'Por hoy ya está. El miércoles que viene, aquí mismo, junto a la pista.',
  late: 'Ya no da tiempo a otro turno: a las nueve se recoge. Quédate a mirar, o ven el miércoles.',
  missing: 'Espera un momento, que falta gente por llegar al centro.',
  cheer: '¡Ese ruido lo quiero en cada ronda!',
  /** Las reglas, antes de elegir cómo se remata. */
  rules: 'Tres turnos. En cada uno, hasta 2 por devolver lo que te digan, 1 por cambiar de recurso desde el segundo y 1 por rematar en el cuarto pulso.',
  how: 'Recursos hay tres: darle la vuelta, el doble sentido o un detalle de aquí. ¿Cómo quieres el remate?',
  onBeat: 'Al compás: lo marco yo en el cuarto pulso',
  free: 'Sin compás: el punto del remate va solo',
  notNow: 'Ahora no',
  left: 'Sin problema. Tu turno se queda como está hasta las nueve: si vuelves, sigues por donde ibas.',
  cancelled: 'Se corta aquí, que nos quedamos sin noche. Hoy no gana nadie.',
  rain: 'Llueve fuerte: «A ras de suelo» se suspende y el corro recoge.',
  /** Lo que sigue a la explicación de la presentadora. */
  won: 'El corro es tuyo esta noche. Vuelve el miércoles, que alguien querrá quitártelo.',
  tied: 'Empate con todas las de la ley: ruido para los dos. Ganar, no gana nadie.',
  lost: 'Esta vez se va por el otro lado. Escucha con qué palabra te atacan y devuélvesela.',
  /** Cómo responde el corro a cada réplica, del murmullo al estallido: se lee también sin sonido. */
  crowd: ['Un murmullo en el corro', 'Algún «eh» suelto', 'El corro se mueve', '¡Estalla el corro!'],
} as const;
