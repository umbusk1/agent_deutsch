/**
 * Supervisor del reporte (2026-12). Después de que el reporte está armado, un segundo modelo (Opus, ver
 * SUPERVISOR_MODEL en anthropic.ts) lo lee contra el texto original y el mapa, y devuelve una lista de arreglos
 * puntuales: frase exacta que está mal, frase nueva y motivo. El código aplica los reemplazos (aplicarArreglos,
 * abajo) y el lector solo ve el reporte corregido. La lista se guarda aparte y solo la ve un admin.
 *
 * Archivo sin dependencias de servidor: lo usan la ruta /api/supervisor, las páginas (para mostrar la lista al
 * admin) y las pruebas.
 */

import { ETIQUETAS_VEREDICTO } from "./etiquetas";

export const TIPOS_ARREGLO = [
  "numero",
  "detalle_suelto",
  "veredicto_vs_mapa",
  "lectura_del_autor",
  "relacion",
  "consejo_repetido",
  "otro_idioma",
  "incoherencia",
] as const;

export type TipoArreglo = (typeof TIPOS_ARREGLO)[number];

/** Cómo se muestra cada tipo en la lista del admin. */
export const NOMBRE_TIPO_ARREGLO: Record<TipoArreglo, string> = {
  numero: "Número equivocado",
  detalle_suelto: "Detalle suelto usado como pieza",
  veredicto_vs_mapa: "Contradice el mapa o el resultado",
  lectura_del_autor: "Lee mal al autor",
  relacion: "Relación absurda",
  consejo_repetido: "Consejo repetido",
  otro_idioma: "Palabra en otro idioma",
  incoherencia: "El reporte se contradice",
};

export type ArregloSupervisor = {
  tipo: TipoArreglo;
  original: string;
  reemplazo: string;
  motivo: string;
};

export type ArregloDescartado = ArregloSupervisor & { porQue: string };

/** Lo que se guarda con el análisis. Solo lo ve un admin (la ruta GET lo quita para los demás). */
export type Supervision = {
  aplicados: ArregloSupervisor[];
  descartados: ArregloDescartado[];
  /** Presente si el supervisor no pudo correr (error, rechazo del modelo) y el reporte quedó como estaba. */
  nota?: string;
};

export const MAX_ARREGLOS = 20;

/** Esquema de la respuesta (salida estructurada: todos los campos obligatorios y sin campos extra). */
export const ESQUEMA_SUPERVISOR = {
  type: "object",
  additionalProperties: false,
  required: ["arreglos"],
  properties: {
    arreglos: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["tipo", "original", "reemplazo", "motivo"],
        properties: {
          tipo: { type: "string", enum: [...TIPOS_ARREGLO] },
          original: { type: "string" },
          reemplazo: { type: "string" },
          motivo: { type: "string" },
        },
      },
    },
  },
} as const;

export const SUPERVISOR_SYSTEM = `Eres el supervisor del Agente Deutsch. Otro modelo escribió un reporte que audita un texto de opinión con las ideas de David Deutsch: los problemas que plantea el texto, sus explicaciones, si cada explicación resultó firme o frágil, cómo se relacionan, y un mapa de cómo se apoyan las afirmaciones entre sí. Tu trabajo es leer el reporte terminado contra el texto original y el mapa, y devolver una lista de arreglos puntuales antes de que lo vea el lector. No reescribes el reporte: cada arreglo es una frase exacta que está mal, la frase nueva que la reemplaza y el motivo.

Corrige SOLO lo que es un error comprobable, de estos tipos:
1. numero: un número de afirmación, una cifra, una fecha o un conteo que no coincide con el texto o con el mapa. Por ejemplo, un consejo que habla de la afirmación 6 cuando el salto del mapa está antes de la afirmación 11.
2. detalle_suelto: el reporte trata como pieza de una explicación algo que el mapa marca como suelto (que no lleva a la conclusión).
3. veredicto_vs_mapa: una frase que presenta como sólido un paso que el mapa marca como flojo o sin razón, o al revés. Nunca cambies las etiquetas de resultado (Firme, Frágil, Parcialmente firme, Sin poner a prueba todavía): las pone el código. Si una frase contradice la etiqueta, arregla la frase para que diga lo mismo que la etiqueta.
4. lectura_del_autor: el reporte le atribuye al autor algo que el texto no dice, o lo contrario de lo que dice.
5. relacion: una relación absurda entre explicaciones, por ejemplo decir que dos explicaciones compiten cuando las dos pueden ser verdad a la vez.
6. consejo_repetido: el mismo consejo aparece dos veces. Quita la repetición; para borrar una frase repetida completa, el reemplazo puede quedar vacío.
7. otro_idioma: palabras en un idioma que no es español, salvo nombres propios, títulos o citas textuales del texto.
8. incoherencia: el reporte se contradice a sí mismo en otra cosa concreta.

No corrijas por gusto: ni estilo, ni tono, ni longitud, ni opiniones razonables, ni juicios que solo podrían escribirse distinto. Si dudas, no lo incluyas. Un reporte sin errores devuelve una lista vacía, y eso está bien.

Reglas para cada arreglo:
- "original" se copia del REPORTE A REVISAR carácter por carácter, con sus asteriscos y signos, y debe aparecer una sola vez en él. Usa el trozo más corto que sea único: una frase o parte de una frase, nunca un párrafo entero. Para quitar una repetición, incluye un poco del texto vecino de la copia que sobra, para que el trozo sea único.
- "reemplazo" cambia solo lo necesario y encaja en el mismo lugar, con la misma gramática y el mismo formato. Escríbelo en español latinoamericano neutral, sin jerga técnica.
- No toques los encabezados de sección.
- "motivo" es una oración que dice qué dice el texto o el mapa.
- Como mucho ${MAX_ARREGLOS} arreglos, los más importantes primero.`;

export type ResultadoExplicacion = { id: string; resumen: string; etiqueta: string };

export function supervisorUser(texto: string, mapaMarkdown: string | null, resultados: ResultadoExplicacion[], reporte: string): string {
  const lineasResultados = resultados.length
    ? resultados.map((r) => `- ${r.id}: ${r.resumen} → ${r.etiqueta}`).join("\n")
    : "(no hay explicaciones con resultado)";
  return [
    "TEXTO ORIGINAL:",
    "<<<",
    texto,
    ">>>",
    "",
    "MAPA DE DEPENDENCIAS (lo armó el código; es la referencia para números de afirmación y para los pasos flojos o sueltos):",
    mapaMarkdown ?? "(este análisis no tiene mapa)",
    "",
    "RESULTADOS DE LAS EXPLICACIONES (los pone el código y no se cambian):",
    lineasResultados,
    "",
    "REPORTE A REVISAR:",
    "<<<",
    reporte,
    ">>>",
  ].join("\n");
}

function contar(haystack: string, needle: string): number {
  if (!needle) return 0;
  let n = 0;
  let i = haystack.indexOf(needle);
  while (i !== -1) {
    n++;
    i = haystack.indexOf(needle, i + needle.length);
  }
  return n;
}

const ETIQUETAS = Object.values(ETIQUETAS_VEREDICTO);

/** Cuántas veces aparece cada etiqueta de resultado. "Firme" está dentro de "Parcialmente firme" con otra
 * mayúscula, así que se cuenta con mayúscula exacta y cada etiqueta por separado. */
function huellaEtiquetas(t: string): string {
  return ETIQUETAS.map((e) => contar(t, e)).join(",");
}

const lineasEncabezado = (t: string) => t.split("\n").filter((l) => l.trimStart().startsWith("#")).length;

function esArregloValido(a: unknown): a is ArregloSupervisor {
  if (!a || typeof a !== "object") return false;
  const o = a as Record<string, unknown>;
  return (
    typeof o.original === "string" &&
    typeof o.reemplazo === "string" &&
    typeof o.motivo === "string" &&
    typeof o.tipo === "string" &&
    (TIPOS_ARREGLO as readonly string[]).includes(o.tipo)
  );
}

/**
 * Aplica los arreglos en orden sobre el reporte. Cada uno se aplica solo si su frase original aparece
 * exactamente una vez en el reporte tal como va quedando; si no, se descarta y se anota por qué. También se
 * descartan los que cambiarían una etiqueta de resultado (esas las pone el código) o un encabezado.
 */
export function aplicarArreglos(
  reporte: string,
  arreglos: unknown[]
): { reporte: string; aplicados: ArregloSupervisor[]; descartados: ArregloDescartado[] } {
  let actual = reporte;
  const aplicados: ArregloSupervisor[] = [];
  const descartados: ArregloDescartado[] = [];

  for (const bruto of arreglos.slice(0, MAX_ARREGLOS)) {
    if (!esArregloValido(bruto)) continue;
    const a: ArregloSupervisor = {
      tipo: bruto.tipo,
      original: bruto.original,
      reemplazo: bruto.reemplazo,
      motivo: bruto.motivo.trim(),
    };
    const descartar = (porQue: string) => {
      descartados.push({ ...a, porQue });
      console.warn(`[supervisor] arreglo descartado (${porQue}): ${JSON.stringify(a.original).slice(0, 200)}`);
    };

    if (!a.original.trim()) {
      descartar("la frase original venía vacía");
      continue;
    }
    if (a.original === a.reemplazo) {
      descartar("el reemplazo era igual a la frase original");
      continue;
    }
    const veces = contar(actual, a.original);
    if (veces === 0) {
      descartar("la frase original no aparece tal cual en el reporte");
      continue;
    }
    if (veces > 1) {
      descartar(`la frase original aparece ${veces} veces en el reporte`);
      continue;
    }
    if (huellaEtiquetas(a.original) !== huellaEtiquetas(a.reemplazo)) {
      descartar("cambiaba una etiqueta de resultado, que pone el código");
      continue;
    }
    if (lineasEncabezado(a.original) !== lineasEncabezado(a.reemplazo)) {
      descartar("cambiaba un encabezado de sección");
      continue;
    }

    const i = actual.indexOf(a.original);
    let siguiente = actual.slice(0, i) + a.reemplazo + actual.slice(i + a.original.length);
    // Un borrado puede dejar espacios dobles o una línea de lista vacía.
    if (!a.reemplazo) {
      siguiente = siguiente.replace(/ {2,}/g, " ").replace(/\n[-*] *\n/g, "\n").replace(/\n{3,}/g, "\n\n");
    }
    actual = siguiente;
    aplicados.push(a);
  }

  return { reporte: actual, aplicados, descartados };
}

/** Valida lo que llega del navegador antes de guardarlo. */
export function normalizarSupervision(valor: unknown): Supervision | undefined {
  if (!valor || typeof valor !== "object") return undefined;
  const o = valor as Record<string, unknown>;
  const corto = (s: string, n: number) => s.slice(0, n);
  const limpiar = (a: unknown): ArregloSupervisor | null =>
    esArregloValido(a)
      ? { tipo: a.tipo, original: corto(a.original, 2000), reemplazo: corto(a.reemplazo, 2000), motivo: corto(a.motivo, 1000) }
      : null;
  const aplicados = (Array.isArray(o.aplicados) ? o.aplicados : [])
    .slice(0, MAX_ARREGLOS)
    .map(limpiar)
    .filter((a): a is ArregloSupervisor => a !== null);
  const descartados = (Array.isArray(o.descartados) ? o.descartados : [])
    .slice(0, MAX_ARREGLOS)
    .flatMap((d) => {
      const a = limpiar(d);
      const porQue = (d as { porQue?: unknown }).porQue;
      return a ? [{ ...a, porQue: typeof porQue === "string" ? corto(porQue, 200) : "" }] : [];
    });
  const nota = typeof o.nota === "string" && o.nota.trim() ? corto(o.nota, 300) : undefined;
  if (aplicados.length === 0 && descartados.length === 0 && !nota) return { aplicados: [], descartados: [] };
  return { aplicados, descartados, ...(nota ? { nota } : {}) };
}
