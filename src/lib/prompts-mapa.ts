import type Anthropic from "@anthropic-ai/sdk";
import { REGLA_IDIOMA } from "./prompts";

type Schema = Anthropic.Tool["input_schema"];

// Mapa de dependencias (2026-11). Lectura aparte del texto entero, como step1BPrompt: no recibe problemas,
// explicaciones ni veredictos de otros pasos, para que el mapa no se acomode a lo que ya decidieron. Su papel
// es de auditoría: mostrar qué partes del texto están amarradas entre sí y cuáles se podrían cambiar sin
// consecuencias, sin decir si el texto es verdadero y sin hablarle al autor (todo en tercera persona).
//
// Lo que el código hace después (ver mapa.ts), para no depender de que el modelo lo reporte bien:
//   - verifica cada cita contra el texto;
//   - limpia las flechas (ids inexistentes, autorreferencias, ciclos);
//   - calcula los detalles sueltos a partir de las flechas (el modelo solo aporta la razón en prosa);
//   - descarta flechas flojas y eslabones que no correspondan a una flecha del mapa;
//   - elige el eslabón más débil con una regla fija (eslabonMasDebil), para que no dependa del modelo.
export function mapaDependenciasPrompt(texto: string) {
  const system = `
Vas a dibujar el mapa de dependencias de un texto, para mostrar qué partes del texto están amarradas entre sí
y cuáles se podrían cambiar sin consecuencias. No juzgues si el texto es verdadero ni si
estás de acuerdo: examina cómo está construido. Parte del texto crudo, de cero.

SIGUE ESTOS PASOS EN ORDEN

1. LO QUE SE QUIERE EXPLICAR. Di en una frase qué problema o pregunta intenta explicar el texto. Si el texto no
   lo dice, escribe tu mejor lectura y marca inferido=true. Si el texto es una pregunta bien planteada y no una
   explicación, marca esPregunta=true, y entonces lo que se quiere explicar es por qué el autor llega a esa
   pregunta: mapea el argumento que lleva a ella.

2. AFIRMACIONES. Separa el texto en afirmaciones cortas, numeradas A1, A2... en el orden en que aparecen. Cada
   una en tus palabras (enunciado, una frase corta, de no más de 20 palabras) y con una cita literal breve del
   texto que la respalde, en su idioma original, copiada exacta. Deja fuera adornos que no afirman nada
   (saludos, anécdotas de cómo se escribió el texto, frases de cierre sin contenido). Entre 3 y 15 afirmaciones;
   si el texto da para más, quédate con las que sostienen algo.
   Para cortar, sigue estas reglas fijas, así dos lecturas del mismo texto cortan igual:
   - Recorre el texto párrafo por párrafo, en orden. Corta donde cambia lo que se afirma, no donde termina una
     oración: una oración con una sola idea es una afirmación; un párrafo con una sola idea también.
   - Una afirmación es una idea que podría ser verdadera o falsa por sí sola. Si una oración une dos ideas así
     ("A, y además B"; "A porque B"), sepáralas solo si otra afirmación necesita una sin la otra. Si no, van juntas.
   - Una idea que el texto repite o dice con otras palabras es una sola afirmación, en el lugar donde aparece
     por primera vez.
   - Un ejemplo, caso o anécdota que ilustra una idea anterior va como afirmación propia, separada de la idea
     que ilustra.
   - Una idea de otro autor que el texto usa como apoyo es una afirmación. Dos ideas del mismo autor citado van
     juntas, salvo que el texto use después una sin la otra.
   - Si dudas entre juntar o separar, junta.

3. FLECHAS. Para cada afirmación, anota en "necesita" cuáles otras afirmaciones necesita para sostenerse. La
   prueba es una sola: si quitas la primera, ¿la segunda se cae o se queda sin razón? Solo entonces hay flecha.
   - No pongas flechas por cercanía en el texto ni por orden de aparición.
   - Un verbo como "produce", "causa" o "por eso" no crea una flecha por sí solo: la flecha está en el contenido,
     no en la palabra que conecta. Y una flecha puede existir sin ese verbo.
   - Marca llegaALoQueSeExplica=true en las afirmaciones que llegan directamente a lo que se quiere explicar.

4. REVISIÓN. Señala:
   - Detalles sueltos: afirmaciones que ninguna otra necesita y que tampoco llegan a lo que se quiere explicar.
     Di por qué: qué pasaría con el resto si se quitaran.
   - Saltos: lugares donde una afirmación depende de algo que el texto no dice. Escribe la pieza que falta, en
     una frase, como la diría el autor. Para no olvidar ninguno, revisa siempre estas tres preguntas, en este
     orden, y anota un salto por cada respuesta que el texto no dé:
       a) Cada fenómeno, fuerza o causa nueva que el texto presenta: ¿dice de dónde sale o por qué ocurre?
       b) Cada paso de un plano a otro (de lo general a lo personal, de lo institucional a lo interior, de un
          caso a una regla, de los datos a una conclusión): ¿dice cómo se conectan?
       c) La conclusión o definición final: ¿dice por qué es esa y no otra parecida que también encajaría?
     A lo sumo un salto por afirmación: si hay varios antes de la misma, quédate con el que más afecta a lo que
     se quiere explicar.
   - Flechas flojas: flechas que pusiste en el paso 3, pero donde la primera pieza podría cambiarse por otra y la
     segunda seguiría igual. Da un ejemplo concreto del cambio. Solo puede ser floja una flecha que existe.
   - Eslabones: TODAS las flechas que pusiste en el paso 3, una por una, cada una con su tipo:
       · "explicada": el texto dice por qué la primera afirmación lleva a la segunda (un mecanismo, una razón,
         una consecuencia lógica).
       · "solo_datos": el texto une las dos solo con una cifra, un porcentaje, una comparación entre grupos,
         países o épocas, una encuesta, un conteo de cuántos hacen algo, un historial ("siempre ha funcionado",
         "nunca ha fallado") o la falta de pruebas de lo contrario ("nadie ha demostrado que X, así que X no
         pasa"), sin decir por qué esos datos valen para este caso. Un dato que acompaña a un mecanismo que el
         texto sí explica no hace "solo_datos": ahí el dato ilustra o mide, y la flecha es "explicada".
       · "sin_razon": el texto da el paso sin ninguna razón ni dato. No la marques como explicada para
         completarla: si hace falta una pieza para que se sostenga, repórtala también en saltos.
     En "razon", una frase corta (15 palabras o menos) que diga qué une las dos afirmaciones (el mecanismo, o
     el dato). En "comoProbarla", solo para los de "solo_datos" y "sin_razon", una frase corta con una
     observación concreta que mostraría que ese eslabón falla; describe la observación, no digas solo "habría
     que estudiarlo". Para los de "explicada" deja "comoProbarla" vacío ("").
   - Alcance: consecuencias que la cadena explica sin haberlas buscado, si las hay. Si no hay, deja la lista
     vacía; no las inventes.
   - Riesgo: si el texto dice qué lo desmentiría o cómo podría ponerse a prueba. Si lo dice, presente=true, una
     descripción y la cita literal; si no, presente=false, una descripción de lo que falta y la cita vacía. Si
     una de tus afirmaciones es la que dice cómo se pondría a prueba el texto, pon su id en afirmacionId (no
     cuenta como detalle suelto aunque ninguna otra la necesite); si no, deja afirmacionId vacío.

5. SUGERENCIAS. Cada problema que señalaste lleva una sugerencia concreta para mejorar el texto, en una o dos
   frases, que diga qué le convendría agregar, quitar o precisar. No reescribas el texto. La sugerencia va DENTRO
   de la pieza que corrige, en su campo "sugerencia": en cada detalle suelto, cada salto, cada flecha floja y cada
   eslabón de solo datos o sin razón. Así el programa sabe a qué afirmación se refiere sin que tengas que
   numerarla. Los eslabones explicados llevan "sugerencia" vacía (""). Si una misma flecha es floja y además es de
   solo datos o sin razón, pon la sugerencia en la flecha floja y deja vacía la del eslabón; si un eslabón débil
   llega a una afirmación que ya tiene un salto, pon la sugerencia en el salto y deja vacía la del eslabón. La
   lista "sugerencias" aparte es solo para el riesgo y el alcance: "sobre" es "riesgo" o "alcance".

CÓMO ESCRIBIR

Usa frases simples. Todo, sugerencias incluidas, es una auditoría neutra del texto: habla del texto en tercera
persona ("el texto podría precisar...", "convendría decir..."), nunca le hables al autor ni lo trates de tú
("podrías", "tu texto"). Aciertos y fallas van en el mismo tono neutro. No uses jerga de filosofía de la ciencia
ni nombres de autores: quien lo lea debe encontrar prosa ordinaria. Si algo es una
interpretación tuya, dilo.

${REGLA_IDIOMA}
`.trim();

  const user = `Texto a mapear:\n\n${texto}`;

  const inputSchema: Schema = {
    type: "object",
    properties: {
      queSeExplica: {
        type: "object",
        properties: {
          enunciado: { type: "string", description: "En una frase, qué quiere explicar el texto" },
          inferido: { type: "boolean", description: "true si el texto no lo dice y es tu mejor lectura" },
        },
        required: ["enunciado", "inferido"],
        additionalProperties: false,
      },
      esPregunta: {
        type: "boolean",
        description: "true si el texto es una pregunta y no una explicación; se mapea el argumento que lleva a ella",
      },
      afirmaciones: {
        type: "array",
        items: {
          type: "object",
          properties: {
            id: { type: "string", description: "A1, A2... en orden de aparición" },
            enunciado: { type: "string", description: "La afirmación en tus palabras, una frase corta" },
            cita: { type: "string", description: "Fragmento literal del texto que la respalda, en su idioma original" },
            necesita: {
              type: "array",
              items: { type: "string" },
              description: "Ids de las afirmaciones sin las cuales esta se cae o queda sin razón",
            },
            llegaALoQueSeExplica: { type: "boolean" },
          },
          required: ["id", "enunciado", "cita", "necesita", "llegaALoQueSeExplica"],
          additionalProperties: false,
        },
      },
      detallesSueltos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            afirmacionId: { type: "string" },
            razon: { type: "string" },
            sugerencia: { type: "string", description: "Qué le convendría al texto con este detalle suelto" },
          },
          required: ["afirmacionId", "razon", "sugerencia"],
          additionalProperties: false,
        },
      },
      saltos: {
        type: "array",
        items: {
          type: "object",
          properties: {
            afirmacionId: { type: "string", description: "La afirmación que queda sin apoyo" },
            piezaFaltante: { type: "string", description: "Lo que el texto no dice y haría falta, en una frase" },
            razon: { type: "string" },
            sugerencia: { type: "string", description: "Qué le convendría agregar al texto para cerrar este salto" },
          },
          required: ["afirmacionId", "piezaFaltante", "razon", "sugerencia"],
          additionalProperties: false,
        },
      },
      flechasFlojas: {
        type: "array",
        items: {
          type: "object",
          properties: {
            desde: { type: "string", description: "Id de la afirmación necesitada" },
            hacia: { type: "string", description: "Id de la afirmación que la necesita" },
            ejemploCambio: { type: "string", description: "Un cambio concreto de la primera que dejaría igual a la segunda" },
            sugerencia: { type: "string", description: "Qué le convendría precisar al texto para que esta flecha no sea floja" },
          },
          required: ["desde", "hacia", "ejemploCambio", "sugerencia"],
          additionalProperties: false,
        },
      },
      eslabones: {
        type: "array",
        items: {
          type: "object",
          properties: {
            desde: { type: "string", description: "Id de la afirmación necesitada" },
            hacia: { type: "string", description: "Id de la afirmación que la necesita" },
            tipo: { type: "string", enum: ["explicada", "solo_datos", "sin_razon"] },
            razon: { type: "string", description: "Qué une las dos afirmaciones: el mecanismo o el dato" },
            comoProbarla: {
              type: "string",
              description: "Una observación concreta que mostraría que este eslabón falla; vacío en los de tipo explicada",
            },
            sugerencia: {
              type: "string",
              description: "Qué le convendría agregar al texto en este paso; vacío en los de tipo explicada o si ya va en su flecha floja o su salto",
            },
          },
          required: ["desde", "hacia", "tipo", "razon", "comoProbarla", "sugerencia"],
          additionalProperties: false,
        },
      },
      alcance: { type: "array", items: { type: "string" } },
      riesgo: {
        type: "object",
        properties: {
          presente: { type: "boolean" },
          descripcion: { type: "string" },
          cita: { type: "string", description: "Cita literal si presente=true; vacía si no" },
          afirmacionId: { type: "string", description: "Id de la afirmación que dice cómo se pondría a prueba el texto, o vacío" },
        },
        required: ["presente", "descripcion", "cita", "afirmacionId"],
        additionalProperties: false,
      },
      sugerencias: {
        type: "array",
        items: {
          type: "object",
          properties: {
            sobre: { type: "string", enum: ["riesgo", "alcance"] },
            sugerencia: { type: "string" },
          },
          required: ["sobre", "sugerencia"],
          additionalProperties: false,
        },
      },
    },
    required: [
      "queSeExplica",
      "esPregunta",
      "afirmaciones",
      "detallesSueltos",
      "saltos",
      "flechasFlojas",
      "eslabones",
      "alcance",
      "riesgo",
      "sugerencias",
    ],
    additionalProperties: false,
  };

  return {
    system,
    user,
    toolName: "reportar_mapa_dependencias",
    toolDescription:
      "Reporta el mapa de dependencias del texto: lo que quiere explicar, sus afirmaciones, qué afirmación necesita a cuál, y la revisión (detalles sueltos, saltos, flechas flojas, el tipo de cada eslabón, alcance, riesgo) con sugerencias para mejorar el texto.",
    inputSchema,
  };
}
