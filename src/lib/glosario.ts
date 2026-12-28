/**
 * Glosario único de la interfaz: cada término que el usuario ve en pantalla y que no se entiende solo, explicado
 * en palabras llanas y con un ejemplo de una línea. Lo usan el ícono "?" (components/Ayuda.tsx) y la sección de
 * glosario de "Acerca de", así que una explicación se corrige en un solo lugar.
 *
 * Todos los ejemplos usan el mismo caso inventado, para que se puedan leer seguidos: un artículo dice que los
 * alquileres de una ciudad subieron mucho porque los dueños prefieren alquilar los apartamentos a turistas por días.
 *
 * Solo es texto de PRESENTACIÓN: no cambia ningún valor interno ni lo que se le pide al modelo.
 */

export type EntradaGlosario = {
  termino: string;
  explicacion: string;
  /** Para términos con varios valores (por ejemplo, los cuatro resultados posibles). */
  puntos?: string[];
  ejemplo: string;
};

export const GLOSARIO = {
  problema: {
    termino: "Problema",
    explicacion:
      "Algo que no cuadra y que el texto intenta resolver: un choque entre lo que se esperaría y lo que pasa, o dos ideas que no pueden ser ciertas a la vez.",
    ejemplo: "¿Por qué los alquileres subieron tanto en dos años si los sueldos casi no subieron?",
  },
  tipoProblema: {
    termino: "Problema central y problema secundario",
    explicacion: "El texto puede plantear más de un problema.",
    puntos: [
      "Problema central: el principal, el que organiza todo el texto.",
      "Problema secundario: uno más pequeño que el texto resuelve en el camino hacia el central.",
    ],
    ejemplo: "Central: ¿por qué subieron los alquileres? Secundario: ¿por qué hay menos apartamentos libres si no se derribó ninguno?",
  },
  explicacion: {
    termino: "Explicación",
    explicacion:
      "La respuesta que el texto da a un problema. Dice por qué pasa algo, no solo qué pasa.",
    ejemplo: "Los alquileres suben porque los dueños prefieren alquilar a turistas por días.",
  },
  regla: {
    termino: "La regla que usa",
    explicacion:
      "La idea general que hay detrás de la explicación, dicha sin nombres ni datos de este caso, de modo que serviría para otros casos.",
    ejemplo: "Cuando un uso de un bien paga más, los dueños lo dedican a ese uso y queda menos para los demás.",
  },
  aplicacion: {
    termino: "Cómo la aplica aquí",
    explicacion: "Esa misma regla, aplicada a los hechos concretos del texto.",
    ejemplo: "Alquilar a turistas paga más, así que quedan menos apartamentos para quienes viven en la ciudad.",
  },
  conexionSinArgumentar: {
    termino: "Conexión sin argumentar",
    explicacion:
      "La explicación resuelve un problema secundario, pero el texto no dice cómo eso ayuda a resolver el problema central. Lo da por hecho.",
    ejemplo: "Explica por qué hay menos apartamentos libres, pero no por qué eso basta para que los precios se dupliquen.",
  },
  descartado: {
    termino: "Descartado",
    explicacion: "Frases que parecen explicar algo, pero no lo hacen:",
    puntos: [
      "Narración: cuenta hechos, uno detrás de otro.",
      "Descripción: dice cómo es algo.",
      "Juicio de valor: dice qué está bien o mal.",
      "Definición o distinción: dice qué es algo o en qué se diferencia de otra cosa, sin explicar por qué ocurre nada.",
    ],
    ejemplo: "«Estos precios son una vergüenza» es un juicio de valor, no una explicación.",
  },
  persuasion: {
    termino: "Pasaje que presiona al lector",
    explicacion:
      "Una parte del texto que le pide al lector dejar de cuestionar algo. En vez de dar razones, apela a la lealtad, la urgencia, la autoridad, un tabú o la vergüenza.",
    ejemplo: "«Nadie decente puede defender a los dueños de apartamentos turísticos.»",
  },
  abreCierra: {
    termino: "Abre o cierra el argumento",
    explicacion: "Qué hace el pasaje con el lector que quiere revisar lo que se dice.",
    puntos: [
      "Abre el argumento: da razones que el lector puede revisar.",
      "Cierra el argumento: usa presión en lugar de razones.",
      "Parcialmente abre el argumento: una parte da razones y otra solo presiona.",
    ],
    ejemplo: "«Quien lo dude es cómplice» cierra el argumento: castiga la duda en vez de responderla.",
  },
  tecnicas: {
    termino: "Técnicas",
    explicacion: "Los recursos concretos que usa un pasaje para presionar al lector.",
    ejemplo: "Apelar a la autoridad: «Todos los expertos están de acuerdo».",
  },
  variante: {
    termino: "Variante",
    explicacion:
      "Una explicación rival: la misma, pero con una pieza de su mecanismo (la causa, el motivo o el eslabón que hace el trabajo) cambiada por otra, para ver si la pieza original de verdad hacía falta. Cambiar solo el ejemplo, o llevar la misma idea a otro caso, no cuenta como variante.",
    ejemplo: "¿Y si en vez de turistas fueran estudiantes los que ocupan los apartamentos?",
  },
  resultadoVariante: {
    termino: "El cambio la rompe o aguanta el cambio",
    explicacion: "Qué pasa con la explicación cuando se le cambia una pieza del mecanismo.",
    puntos: [
      "El cambio la rompe: con la pieza cambiada ya no explica lo mismo tan bien. La pieza original sí hacía falta.",
      "Aguanta el cambio: con la pieza cambiada explica igual de bien. Esa pieza se podía cambiar sin perder nada.",
    ],
    ejemplo: "Si con «estudiantes» se explica igual de bien la subida, la pieza «turistas» no estaba haciendo falta.",
  },
  algoNuevo: {
    termino: "Si surge algo nuevo",
    explicacion:
      "Una prueba aparte: se imagina un hecho nuevo o imprevisto (un invento, una ley, un cambio de costumbres) y se mira si la explicación lo resiste. No cuenta para el resultado principal.",
    ejemplo: "¿Y si una ley nueva limita los alquileres a turistas?",
  },
  resultado: {
    termino: "Resultado",
    explicacion: "Qué tan bien resistió la explicación cuando se cambió, una por una, cada pieza de su mecanismo.",
    puntos: [
      "Firme: ningún cambio funcionó igual de bien. Es una buena señal, no una prueba definitiva.",
      "Frágil: todos los cambios funcionaron igual de bien, así que sus piezas eran intercambiables.",
      "Parcialmente firme: algunas piezas no se pudieron cambiar y otras sí.",
      "Sin poner a prueba todavía: no se logró armar ningún cambio que compitiera de verdad. No es lo mismo que Firme.",
    ],
    ejemplo: "Firme: ni «estudiantes» ni «oficinas» explican la subida tan bien como «turistas».",
  },
  preguntasNuevas: {
    termino: "Preguntas nuevas",
    explicacion:
      "Preguntas que aparecen si se acepta una explicación firme. El texto puede responderlas o dejarlas abiertas.",
    ejemplo: "Si los dueños prefieren a los turistas, ¿por qué no pasó lo mismo en la ciudad vecina?",
  },
  autorReconoce: {
    termino: "¿El autor la reconoce?",
    explicacion: "Si el propio texto menciona esa pregunta nueva (Sí) o la deja de lado (No).",
    ejemplo: "No: el artículo nunca habla de la ciudad vecina.",
  },
  alcance: {
    termino: "Alcance",
    explicacion:
      "Hasta dónde llega una explicación: si sirve también para casos que el texto no menciona (amplio) o solo para este (limitado). Servir para muchos casos es una virtud, no una señal de fragilidad.",
    ejemplo: "Amplio: la misma idea explicaría la subida de alquileres en otras ciudades con mucho turismo.",
  },
  relacion: {
    termino: "Compiten entre sí o se complementan",
    explicacion: "Cómo se llevan dos explicaciones del mismo texto.",
    puntos: [
      "Compiten entre sí: responden al mismo problema y no pueden ser ciertas las dos a la vez.",
      "Se complementan: cada una explica una parte y pueden ser ciertas juntas.",
    ],
    ejemplo: "«Hay más turistas» y «se construyen pocas viviendas» se complementan: ambas pueden ser ciertas.",
  },
  mapa: {
    termino: "Mapa de dependencias",
    explicacion:
      "Un dibujo de qué afirmación del texto necesita a cuál para llegar a lo que el texto quiere explicar. Cada flecha quiere decir «esto hace falta para lo siguiente».",
    ejemplo: "«Hay menos apartamentos libres» necesita a «los dueños alquilan a turistas» para sostenerse.",
  },
  queSeExplica: {
    termino: "Lo que quiere explicar",
    explicacion:
      "El hecho o la pregunta a la que el texto quiere llegar. Si el texto no lo dice con claridad, el Agente escribe su propia lectura y lo avisa.",
    ejemplo: "Por qué los alquileres de la ciudad subieron tanto en dos años.",
  },
  afirmacion: {
    termino: "Afirmación",
    explicacion: "Una frase del texto que dice algo que puede ser cierto o falso. En el mapa van numeradas.",
    ejemplo: "«Muchos dueños alquilan ahora a turistas por días.»",
  },
  detalleSuelto: {
    termino: "Detalle suelto",
    explicacion:
      "Una afirmación que ninguna otra necesita y que tampoco lleva a lo que el texto quiere explicar. Puede ser un adorno o una idea sin conectar.",
    ejemplo: "«La ciudad tiene un puerto muy bonito.»",
  },
  salto: {
    termino: "Salto",
    explicacion:
      "Un lugar donde una afirmación depende de algo que el texto no dice. En el dibujo, esa pieza que falta aparece en rojo.",
    ejemplo: "Falta decir que un turista paga más por semana que un vecino por mes.",
  },
  flechaFloja: {
    termino: "Flecha floja",
    explicacion:
      "Una conexión entre dos afirmaciones que no está bien amarrada: la primera se podría cambiar por otra y la segunda seguiría igual.",
    ejemplo: "Si «turistas» se cambia por «estudiantes» y la conclusión no cambia, esa flecha es floja.",
  },
  eslabon: {
    termino: "Eslabón (tipo de paso)",
    explicacion:
      "Cada flecha del mapa es un paso de una afirmación a otra. El paso puede estar explicado (el texto dice por qué una lleva a la otra), apoyarse solo en datos (una cifra, una encuesta, una comparación entre países o la falta de pruebas de lo contrario, sin decir por qué pasa) o no tener razón (el texto lo da por hecho).",
    ejemplo:
      "«En 79 países subir el salario mínimo no aumentó el paro, así que aquí tampoco lo hará» se apoya solo en datos: falta decir por qué aquí pasaría lo mismo.",
  },
  eslabonMasDebil: {
    termino: "Eslabón más débil",
    explicacion:
      "El paso del argumento que conviene revisar primero. Lo elige el programa con una regla fija, para que el mismo mapa siempre dé el mismo: primero una pieza que falta, después un paso sin razón, después uno que se apoya solo en datos y por último una flecha floja; entre iguales, el más cercano a la conclusión.",
    ejemplo: "Si el texto salta de «hay menos celulares» a «aprenden más» sin decir por qué, ese es el eslabón más débil.",
  },
  riesgo: {
    termino: "Riesgo a la vista o sin decir",
    explicacion: "Si el texto dice qué hecho lo desmentiría o cómo se podría comprobar.",
    puntos: [
      "Riesgo a la vista: el texto lo dice.",
      "Riesgo sin decir: el texto no lo dice.",
    ],
    ejemplo: "«Si se limitan los apartamentos turísticos y los alquileres no bajan, esta explicación estaría equivocada.»",
  },
  argumentoHilado: {
    termino: "Cómo está hilado el argumento",
    explicacion:
      "Si el razonamiento de un texto llega a su conclusión sin huecos, o si tiene saltos o explicaciones frágiles que lo debilitan. No dice cuál texto tiene razón.",
    ejemplo: "Bien hilado: cada paso del artículo de los alquileres se apoya en el anterior.",
  },
  pasoTest: {
    termino: "Test",
    explicacion:
      "El paso donde se ponen a prueba las explicaciones: se les cambia un detalle y se mira si siguen funcionando. Aquí también se revisan los pasajes que presionan al lector y se dibuja el mapa.",
    ejemplo: "Se prueba si la explicación de los alquileres sigue funcionando con «estudiantes» en lugar de «turistas».",
  },
  pasoConsecuencia: {
    termino: "Consecuencia",
    explicacion:
      "El paso donde se mira qué se sigue de las explicaciones firmes: qué preguntas nuevas abren, hasta dónde llegan y cómo se llevan entre sí.",
    ejemplo: "Si la explicación de los turistas es firme, ¿qué pasa en las ciudades sin turismo?",
  },
  tripletas: {
    termino: "Datos del análisis (tripletas.txt)",
    explicacion:
      "Un archivo de texto con todo lo que encontró el análisis, escrito línea por línea como «esto → se relaciona con → aquello». Sirve para guardarlo o pasarlo a otros programas; para leer, está el reporte.",
    ejemplo: "E1 --resuelve--> PR1 (la explicación 1 responde al problema 1).",
  },
} satisfies Record<string, EntradaGlosario>;

export type ClaveGlosario = keyof typeof GLOSARIO;

/** Orden en que se listan en "Acerca de": el del recorrido de la pantalla. */
export const ORDEN_GLOSARIO: ClaveGlosario[] = [
  "problema",
  "tipoProblema",
  "explicacion",
  "regla",
  "aplicacion",
  "conexionSinArgumentar",
  "descartado",
  "pasoTest",
  "persuasion",
  "abreCierra",
  "tecnicas",
  "mapa",
  "queSeExplica",
  "afirmacion",
  "detalleSuelto",
  "salto",
  "flechaFloja",
  "eslabon",
  "eslabonMasDebil",
  "riesgo",
  "variante",
  "resultadoVariante",
  "algoNuevo",
  "resultado",
  "pasoConsecuencia",
  "preguntasNuevas",
  "autorReconoce",
  "alcance",
  "relacion",
  "argumentoHilado",
  "tripletas",
];
