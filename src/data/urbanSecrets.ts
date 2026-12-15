import type { SecretDef } from '../systems/UrbanSecrets.ts';

/**
 * FUN-05 · Los secretos de Vallesco y el Carmen (systems/UrbanSecrets). Están en cosas que ya se miran con E (data/
 * vallesco.ts: `inspects` y el `inspect` de las fachadas) o en alguien con nombre, nunca marcados: los insinúan las
 * líneas de siempre («al amanecer…», «abrimos cuando llegamos») y se encuentran yendo a la hora buena. Dos son cadena
 * (la postal lleva a Inés; el cartel, a la trastienda del Gaviota). Ninguno da dinero.
 */
const V = 'district';
const FRIDAY = [4];

export const URBAN_SECRETS: readonly SecretDef[] = [
  {
    // Un rincón con vistas: la plaza vacía, al amanecer. Con lluvia, otra cosa.
    id: 'fuente-alba', spot: { location: V, name: 'Fuente' }, when: { hours: [6, 8] },
    variants: [
      {
        when: { rainy: false }, title: 'La plaza al amanecer, desde la fuente',
        lines: ['Sin coches ni terrazas, desde el borde de la fuente se ve la torre de San Blas entera, reflejada en el agua.', 'Dura lo que tarda en abrir el quiosco. Luego la plaza vuelve a ser de todos.'],
        reward: { mood: 4 },
      },
      {
        when: { rainy: true }, title: 'Las campanas, bajo la lluvia',
        lines: ['La lluvia rompe el reflejo, pero con la plaza vacía se oyen las campanas de San Blas como si sonaran aquí al lado.', 'Te quedas hasta el último toque, con los pies mojados.'],
        reward: { mood: 3 },
      },
    ],
  },
  {
    // Un encuentro a una hora: el quiosquero abre y ordena. Entre semana, el álbum; el domingo, el cambio de cromos.
    id: 'quiosco-cromos', spot: { location: V, name: 'Quiosco' }, when: { hours: [7, 9] },
    variants: [
      {
        when: { days: [6] }, title: 'El cambio de cromos del domingo',
        lines: ['Domingo temprano: dos críos y un señor de setenta cambian cromos en el mostrador. «Repe, repe, falta».', 'El quiosquero te guiña un ojo: «El de 1994 que le falta a él no lo tiene nadie».'],
        reward: { mood: 3, note: { title: 'Quiosco · domingo', body: 'Los domingos a primera hora se cambian cromos en el quiosco de la plaza. Al señor del álbum del 94 le falta uno.' } },
      },
      {
        title: 'El álbum del quiosquero',
        lines: ['El quiosquero ordena los periódicos y, debajo del mostrador, saca un álbum de cromos de la liga del 94. «Me falta uno. Treinta años buscándolo».', '«Los domingos viene gente a cambiar. Si te va, pásate».'],
        reward: { note: { title: 'Quiosco · el cromo', body: 'Al quiosquero de la plaza le falta un cromo de la liga del 94. Los domingos temprano se cambian.' } },
      },
    ],
  },
  {
    // Un objeto singular: lo que asoma del buzón que nadie vacía, al caer la tarde (la luz del portal se enciende).
    id: 'buzon-postal', spot: { location: V, name: 'Mayor 9' }, when: { hours: [19, 23] },
    variants: [{
      title: 'Una postal en el buzón de Mayor 9',
      lines: ['Con la luz del portal encendida se ve lo que asoma entre la publicidad: una postal de Lisboa, de 1987, sin sellar.', '«Para Inés, Mayor 9, 3.º izquierda. Este verano tampoco te olvido. M.»', 'La guardas. Aquí no va a llegar a nadie.'],
      reward: { note: { title: 'Postal para Inés', body: 'Lisboa, 1987. «Para Inés, Mayor 9, 3.º izquierda. Este verano tampoco te olvido. M.» Estaba en el buzón que nadie vacía.' } },
    }],
  },
  {
    // Un personaje que conoce la historia: Inés, con la postal (de mañana en la plaza o en el parque).
    id: 'ines-postal', spot: { npc: 'ines' }, when: { found: ['buzon-postal'], hours: [9, 20] },
    variants: [{
      title: 'Inés y la postal de Lisboa',
      lines: ['Le enseñas la postal. Se queda callada un rato largo.', '«Mayor 9. Viví allí veinte años. M. era Manuela, mi amiga de la mercería. Cada verano se iba a Lisboa y me escribía».', '«Esta no llegó. Gracias por traérmela. Ahora ya sé que tampoco se olvidó ese año».'],
      reward: { mood: 3, memory: { npc: 'ines', text: 'le trajiste la postal de Lisboa que Manuela le escribió en 1987', friendship: 4, trust: 3 } },
    }],
  },
  {
    // Una pista ambiental: de madrugada, el cartel arrancado de la columna del Carmen deja ver el de debajo.
    id: 'carteles-azotea', spot: { location: V, name: 'Columna de carteles', tx: 95 }, when: { hours: [22, 3] },
    variants: [{
      title: 'El cartel de debajo',
      lines: ['Con la farola de cerca se lee el cartel que quedó debajo de las pegatinas: «Viernes, cuando el Gaviota cierra la cocina. Patio de atrás. Acústico. Pregunta por el patio».', 'No pone grupo ni precio.'],
      reward: { note: { title: 'Patio del Gaviota', body: 'Viernes por la noche, cuando el Gaviota cierra la cocina: acústico en el patio de atrás. Hay que preguntar por el patio.' } },
    }],
  },
  {
    // Una actividad que sólo se abre con la pista: el viernes por la noche, en la puerta del Gaviota.
    id: 'gaviota-patio', spot: { location: V, name: 'Bar Gaviota' }, when: { found: ['carteles-azotea'], days: FRIDAY, hours: [22, 2] },
    variants: [
      {
        when: { rainy: true }, title: 'El acústico del patio, con lluvia',
        lines: ['Preguntas por el patio. La camarera mira el cielo: «Con agua lo hacemos dentro, en la trastienda».', 'Una guitarra, un cajón y veinte personas entre cajas de botellines. Nadie habla mientras tocan.'],
        reward: { mood: 6 },
      },
      {
        title: 'El acústico del patio del Gaviota',
        lines: ['Preguntas por el patio. La camarera sonríe y abre la puerta de atrás: guirnaldas, una guitarra y un cajón.', 'Tocan canciones que nadie ha grabado. Al acabar, pasan una gorra; nadie mira cuánto echa el de al lado.'],
        reward: { mood: 6 },
      },
    ],
  },
  {
    // Un comercio con algo poco habitual: la caja de «no se vende» de Surco, cuando acaban de abrir. Si ya sabes lo del
    // patio, el disco te suena.
    id: 'surco-caja', spot: { location: V, name: 'Discos Surco' }, when: { days: [1, 2, 3, 4, 5], hours: [17, 18] },
    variants: [
      {
        when: { found: ['carteles-azotea'] }, title: 'El single del patio',
        lines: ['Acaban de abrir. Bajo el mostrador hay una caja con un cartel: «No se vende». Dentro, un single de 1983 de una banda del barrio.', 'En la funda, una foto del patio del Gaviota con las mismas guirnaldas. «Empezaron allí», dice el dueño. «Siguen tocando, los viernes».'],
        reward: { mood: 2, note: { title: 'Surco · el single de 1983', body: 'La caja de «no se vende» de Discos Surco: un single de 1983 de una banda que empezó en el patio del Gaviota.' } },
      },
      {
        title: 'La caja de «no se vende»',
        lines: ['Acaban de abrir. Bajo el mostrador hay una caja con un cartel: «No se vende». Dentro, singles de bandas del barrio que nunca salieron de aquí.', '«Se escuchan, no se venden», dice el dueño, y te pone uno. Suena a garaje y a verano.'],
        reward: { mood: 2, note: { title: 'Surco · no se vende', body: 'Discos Surco guarda bajo el mostrador singles de bandas del barrio. Se escuchan, no se venden.' } },
      },
    ],
  },
];
