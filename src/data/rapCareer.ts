/**
 * La carrera en «A ras de suelo»: lo que dicen Vela, los rivales y quien te propone abrir una sesión, según lo que pasó
 * de verdad (systems/RapCareer). `{cuando}`, `{rival}`, `{hasta}` y compañía los rellena el sistema. Textos propios.
 */

/** Quién lleva las plazas: su contacto en el móvil (data/npcs.ts). */
export const HOST_NPC = 'vela';
export const RAP_PLACE = 'el Parque del Olmo, junto a la pista';

/** Lo que Vela recuerda de la última vez. */
export type HostWhat =
  | 'debut' | 'hueco-gano' | 'hueco-perdio' | 'prelim-gano' | 'prelim-perdio' | 'main-gano' | 'main-perdio'
  | 'falta' | 'declinada' | 'lluvia' | 'sesion' | 'sesion-clavada' | 'sesion-falta';

/** Con qué te recibe en la fecha siguiente, una noche. */
export const HOST_GREETS: Readonly<Record<HostWhat, string>> = {
  debut: 'Mira quién vuelve. El otro día fue tu primera vez en el centro, y aquí sigues.',
  'hueco-gano': 'El otro día me faltaba una voz y saliste tú sin pensarlo. Y encima ganaste.',
  'hueco-perdio': 'No se me olvida que el otro día cubriste el hueco a última hora. Perdiste, sí, pero hubo noche gracias a ti.',
  'prelim-gano': 'Aquí llega quien se llevó la preliminar. Hoy te miran de otra manera.',
  'prelim-perdio': 'La preliminar se te escapó, y has vuelto. Eso también cuenta aquí.',
  'main-gano': 'Cuidado, que entra quien ganó el duelo principal.',
  'main-perdio': 'Lo del duelo principal estuvo cerca de hacer ruido de verdad. Me alegro de verte.',
  falta: 'El otro día te esperamos y no viniste. Lo cubrimos, pero avísame la próxima vez.',
  declinada: 'Me dijiste que esa fecha no podías. Gracias por avisar: así da gusto montar un cartel.',
  lluvia: 'La lluvia nos dejó sin noche. Tu sitio no se ha mojado: sigue guardado.',
  sesion: 'Me gustó cómo abristeis. Os fuisteis un poco del compás, y a nadie le importó.',
  'sesion-clavada': 'Todavía me hablan de la sesión que abristeis: los dos remates, clavados. Hoy el saludo te lo da el corro.',
  'sesion-falta': 'Te esperábamos para abrir. {rival} salió igual, pero miraba a la entrada.',
};

/** Al acabar una batalla, según qué era y cómo fue. */
export const AFTER_BATTLE = {
  contact: 'Te paso mi número: así te aviso de las fechas sin gritar.',
  debut: 'Ya no eres alguien que mira. En las noches de cartel hay preliminar, y ahí hay sitio para ti.',
  'prelim-gano': 'La preliminar es tuya. Eso te abre una plaza, una sola, en el duelo principal de la próxima cartelera.',
  'prelim-perdio': 'Hoy no pasas al principal. La revancha se pide en otra fecha, y se entra otra vez por la preliminar.',
  'main-gano': 'Has ganado el duelo principal. Aquí no hay corona ni tabla: hay gente que se acordará.',
  'main-perdio': 'El principal se queda en casa. Haber llegado hasta aquí no te lo quita nadie.',
} as const;

export const SLOT_LINES = {
  kinds: { preliminar: 'la preliminar', principal: 'el duelo principal' },
  offer: { preliminar: 'Te guardo sitio en la preliminar, contra {rival}: {cuando}, en {lugar}. Preséntate entre las 19:00 y las {hasta}. ¿Cuento contigo?', principal: 'Tu plaza en el duelo principal, contra {rival}: {cuando}, en {lugar}. Preséntate entre las 19:00 y las {hasta}. ¿Vienes?' },
  /** La respuesta por el móvil o en persona: es la misma plaza. */
  accept: 'Cuenta conmigo',
  decline: 'Esta fecha no puedo',
  later: 'Déjame pensarlo',
  accepted: 'Apuntado. {cuando}, entre las 19:00 y las {hasta}. Si no puedes, dímelo: no pasa nada.',
  declined: { preliminar: 'Sin problema, y gracias por decirlo. Para otra cartelera te vuelvo a preguntar.', principal: 'Vale. La plaza era para esa noche, así que pasa a otra persona. Para volver, por la preliminar.' },
  laterReply: 'Piénsatelo. La plaza está a tu nombre hasta esa noche; me lo dices aquí o por el móvil.',
  laterNoPhone: 'Piénsatelo. La plaza está a tu nombre hasta esa noche: me lo dices aquí.',
  cancel: 'No voy a poder ir a lo del corro. Lo siento.',
  reminder: 'Hoy es {tipo}: contra {rival}, en {lugar}, entre las 19:00 y las {hasta}. Si llueve fuerte, se guarda para otra fecha.',
  missed: 'Te esperamos hasta las {hasta}. {a} y {b} sacaron adelante {tipo}; ganó {gana}. Para volver, por la preliminar.',
  rained: 'Con esta lluvia no hay corro. No es una falta: tu plaza en {tipo} pasa a {cuando}, a la misma hora. ¿Te viene bien?',
  /** Ya no queda nada que contestar (se contestó por otra vía o pasó la fecha). */
  settled: 'Eso ya está hablado.',
  summary: '{tipo}: {cuando}, de 19:00 a {hasta}, en {lugar}',
  play: { preliminar: 'Jugar la preliminar', principal: 'Jugar el duelo principal' },
  drop: 'Dejar la plaza',
} as const;

export const GAP_LINES = {
  ask: 'Me ha fallado quien abría la preliminar. Empieza en nada y me falta una voz. ¿La cubres?',
  cover: 'Cubrir el hueco',
} as const;

/** Lo que propone abrir juntos otro de los que estaban, al acabar el principal. */
export const SESSION_LINES = {
  ask: {
    Tiza: 'Me he fijado en cómo te miraban. ¿Abrimos tú y yo la sesión, {cuando}? Sin duelo: dos remates tuyos y la base.',
    Errata: 'Abrir tiene dos sentidos, y me valen los dos. ¿Lo hacemos, {cuando}? Dos remates tuyos, mi base y nada de puntos.',
    Nudo: 'Tú y yo. {cuando}. Abrimos. Dos remates, cuatro pulsos cada uno. ¿Sí?',
  },
  yes: 'Me apunto',
  no: 'Esta vez no',
  accepted: 'Hecho. {cuando}, entre las 19:00 y las {hasta}, en {lugar}. Trae pensados los dos remates.',
  declined: { Tiza: 'Vale. Me lo apunto para preguntártelo otro día.', Errata: 'Un «no» con todas sus letras. Lo respeto.', Nudo: 'Vale. Sigo yo.' },
  open: 'Abrir la sesión con {rival}',
  pick: ['¿Con qué remate empiezas?', '¿Y para cerrar?'],
  intro: '¡Hoy abren {rival} y quien ganó su sitio en el corro!',
  done: ['Se os fue el compás las dos veces y la gente siguió ahí. Para abrir una noche, vale.', 'Uno clavado y otro a su aire. La gente ya está dentro.', 'Los dos en su pulso. Así se abre una noche.'],
  missed: '{rival} abrió la sesión sin ti. Dice que la próxima vez le avises.',
  rained: 'Hoy no se abre nada con esta lluvia. {rival} y tú, {cuando}, a la misma hora. ¿Te viene bien?',
  title: 'Sesión con {rival}',
} as const;

/** El cartel de la entrada, en las noches con cartelera. */
export const CARTEL_LINE = '{cuando} hay cartel: corro abierto, preliminar a las 20:00 y duelo principal a las 20:30.';

/**
 * Con qué abre el rival la siguiente vez que os cruzáis: la réplica que le diste a ese ataque (se cita tal cual) y su
 * comentario, según si se la devolviste entera o no.
 */
export const CALLBACKS: Readonly<Record<string, { good: string; bad: string }>> = {
  cordon: { good: 'Aún llevo el nudo en la lengua.', bad: 'Hoy he mirado tus cordones antes que tu cara.' },
  farola: { good: 'La farola ya la han arreglado. A mí, todavía no.', bad: 'La farola sigue parpadeando, por si querías contestarle.' },
  banco: { good: 'He vuelto a ese banco. Nadie se levantó a aplaudirme.', bad: 'La señora de las pipas pregunta por ti. Bueno, no.' },
  altavoz: { good: 'Desde entonces miro hacia dónde apunta el altavoz.', bad: 'Hoy te he dejado el altavoz más lejos, a ver si se te oye.' },
  tren: { good: 'Sigo en tu andén, y ya me sé los horarios.', bad: 'Aquel tren sigue sin volver a pasar.' },
  tablas: { good: 'Hoy el número lo traigo desmontado, por si acaso.', bad: 'Tus tablas siguen en la caja donde las dejaste.' },
  corriente: { good: 'Vengo con guantes, por la corriente.', bad: 'He traído chaqueta: contigo siempre hay corriente.' },
  papel: { good: 'Todavía me estoy quitando el lazo.', bad: 'Aquel papel sigue sin envolver nada.' },
  cuenta: { good: 'Hoy cuento bajito, que me robas los números.', bad: 'Uno, dos, tres. Hoy te espero en el cuatro.' },
  vaso: { good: 'Aún no me he secado del todo.', bad: 'Te he traído un vaso. Más pequeño.' },
  puerta: { good: 'Hoy he dejado la puerta abierta. Total, ya estás dentro.', bad: 'He dejado la puerta abierta, para que no tengas que llamar.' },
  manos: { good: 'He contado las manos de hoy. Por si acaso.', bad: 'Hoy trae las manos libres. Te van a hacer falta.' },
};

/** Cómo acabó aquella vez, dicho por el rival. */
export const CALLBACK_RESULT = {
  won: 'Aquella noche ganaste tú. Hoy vengo con ganas.',
  tied: 'Aquello quedó en empate, y no me gustan las cosas a medias.',
  lost: 'Aquella noche me quedé yo el centro. A ver esa revancha.',
} as const;
