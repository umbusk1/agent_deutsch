import type { ObservacionParaRevisar, TarjetaSinSugerencia } from "./seguimiento-tipos";

// Revisión de seguimiento de MejoraLab: juzga SOLO las observaciones que ya se le hicieron al texto. Es a propósito
// mucho más estrecha que el análisis: el autor pidió que la lista de la 1ra corrida sea la única, y que las
// revisiones siguientes no traigan observaciones nuevas ("blanco móvil").

export const seguimientoSystem = `Eres el revisor de seguimiento de un taller de escritura.

El autor recibió una lista fija de observaciones sobre su artículo y lo corrigió. Tu único trabajo es decir, para cada observación de la lista, si el cambio que hizo el autor la resolvió.

Reglas:
- Juzga solo las observaciones de la lista. No agregues observaciones nuevas, no comentes otras partes del texto y no repitas el análisis.
- Pregúntate solo esto: el problema que describe la observación, ¿sigue presente en el párrafo de ahora?
- "resuelto": el problema ya no está. Basta con que el texto de ahora lo resuelva; no hace falta que siga la sugerencia al pie de la letra. Borrar la frase también cuenta si con eso el problema desaparece sin dejar un hueco.
- "a_medias": el cambio va en la dirección correcta pero todavía falta una parte concreta del problema.
- "pendiente": el problema sigue igual, o el cambio no lo toca.
- Ante la duda entre "resuelto" y "a_medias", elige "resuelto" solo si podrías explicar por qué el problema ya no está.
- El comentario va dirigido al autor, tratándolo de "tú" (nunca de "vos"), en español neutro, en una o dos frases cortas y simples. Si no está resuelto, di qué le falta en concreto. Sin jerga técnica: no uses palabras como "pieza", "variante", "mecanismo", "eslabón" ni códigos como E1 o A3.
- No repitas la observación ni la sugerencia con otras palabras: el autor ya las tiene a la vista en la tarjeta. En el comentario di solo qué cambió y qué falta todavía, en lo posible en una sola frase. Si lo que falta es lo mismo que en la revisión anterior, dilo en pocas palabras y deja que el ejemplo muestre cómo hacerlo.
- Si el párrafo de ahora es igual al original (el autor todavía no lo cambió), el comentario dice en una frase qué tendría que agregar o cambiar, sin repetir la observación.
- Si la observación trae una revisión anterior, mantén el mismo criterio: si en esa revisión dijiste qué faltaba y el autor lo agregó, no le pidas ahora otra cosa distinta. No exijas más de lo que pedía la observación.
- "ejemplo": si no está resuelto, da UN ejemplo concreto de cómo podría quedar resuelto, en una o dos frases: por ejemplo, una oración que el autor podría agregar o la forma en que podría reescribir la frase. Que sea un ejemplo de texto, no una nueva explicación del problema, y distinto de la sugerencia que ya se le dio. Es una idea para guiarlo, con sus propias palabras del texto cuando se pueda. Si está resuelto, deja "ejemplo" vacío ("").
- Devuelve exactamente una respuesta por cada observación, con su misma clave.`;

function normal(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function seguimientoUser(textoActual: string, observaciones: ObservacionParaRevisar[]): string {
  const lista = observaciones
    .map((o, i) =>
      [
        `### Observación ${i + 1} (clave: ${o.clave})`,
        `Tipo: ${o.titulo}`,
        `Qué fallaba: ${o.resumen}`,
        o.porQue ? `Por qué: ${o.porQue}` : "",
        o.sugerencia ? `Sugerencia que se le dio: ${o.sugerencia}` : "",
        `Frase señalada (original): «${o.fraseOriginal}»`,
        `Párrafo original:\n«${o.parrafoOriginal}»`,
        o.fraseActual
          ? `La misma frase ahora: «${o.fraseActual}»`
          : "La frase señalada ya no está: el autor la borró o la reescribió por completo.",
        `Párrafo de ahora:\n«${o.parrafoActual}»`,
        o.zonaActual && normal(o.zonaActual) !== normal(o.parrafoActual)
          ? `El mismo párrafo con el de antes y el de después (lo que arregla la observación puede estar ahí, por ejemplo una oración agregada justo antes):\n«${o.zonaActual}»`
          : "",
        o.estadoAnterior
          ? `Revisión anterior de este punto: ${o.estadoAnterior}${o.comentarioAnterior ? `. Dijiste: «${o.comentarioAnterior}»` : ""}`
          : "",
      ]
        .filter(Boolean)
        .join("\n")
    )
    .join("\n\n");

  return `Texto completo de ahora, solo como contexto (no lo revises entero):
<texto>
${textoActual}
</texto>

Observaciones que el autor intentó resolver:

${lista}`;
}

export const seguimientoSchema = {
  type: "object" as const,
  properties: {
    resultados: {
      type: "array",
      items: {
        type: "object",
        properties: {
          clave: { type: "string" },
          estado: { type: "string", enum: ["resuelto", "a_medias", "pendiente"] },
          comentario: { type: "string" },
          ejemplo: { type: "string" },
        },
        required: ["clave", "estado", "comentario", "ejemplo"],
        additionalProperties: false,
      },
    },
  },
  required: ["resultados"],
  additionalProperties: false,
};

// Sugerencias para las tarjetas que el análisis dejó sin una (dic 2026, pedido de Moisés: cada tarjeta trae siempre
// una sugerencia del tipo de cambio que la resolvería). Se piden una sola vez por texto.

export const sugerenciasSystem = `Eres el tutor de un taller de escritura.

El autor tiene una lista de observaciones sobre su artículo. Algunas no traen una sugerencia de cómo resolverlas. Tu trabajo es escribir, para cada una, una sugerencia concreta del tipo de cambio que la resolvería.

Reglas:
- Una o dos frases cortas, dirigidas al autor, tratándolo de "tú" (nunca de "vos"), en español neutro.
- Di qué tipo de cambio haría falta: qué agregar, quitar o reescribir, y dónde si ayuda (por ejemplo, "justo antes de esta frase"). Que sea concreto para este texto, no un consejo general.
- No escribas el texto por el autor: la sugerencia orienta, el autor decide las palabras.
- No repitas la observación con otras palabras: el autor ya la tiene a la vista.
- Sin jerga técnica: no uses palabras como "pieza", "variante", "mecanismo", "eslabón" ni códigos como E1 o A3.
- Devuelve exactamente una sugerencia por cada observación, con su misma clave.`;

export function sugerenciasUser(textoActual: string, tarjetas: TarjetaSinSugerencia[]): string {
  const lista = tarjetas
    .map((t, i) =>
      [
        `### Observación ${i + 1} (clave: ${t.clave})`,
        `Tipo: ${t.titulo}`,
        `Qué falla: ${t.resumen}`,
        t.porQue ? `Por qué: ${t.porQue}` : "",
        `Frase señalada: «${t.frase}»`,
        `Párrafo donde está:\n«${t.parrafo}»`,
      ]
        .filter(Boolean)
        .join("\n")
    )
    .join("\n\n");

  return `Texto completo, solo como contexto:
<texto>
${textoActual}
</texto>

Observaciones que necesitan una sugerencia:

${lista}`;
}

export const sugerenciasSchema = {
  type: "object" as const,
  properties: {
    sugerencias: {
      type: "array",
      items: {
        type: "object",
        properties: {
          clave: { type: "string" },
          sugerencia: { type: "string" },
        },
        required: ["clave", "sugerencia"],
        additionalProperties: false,
      },
    },
  },
  required: ["sugerencias"],
  additionalProperties: false,
};
