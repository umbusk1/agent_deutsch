import { ETIQUETAS_VEREDICTO } from "./etiquetas";
import type { Explicacion, Veredicto } from "./types";

/**
 * La palabra del resultado (Firme, Parcialmente firme, Frágil, Sin poner a prueba todavía) la pone el código, no el
 * modelo que redacta. El redactor escribe la marca [[RESULTADO]] donde nombra el resultado de la explicación de su
 * sección, y aquí se cambia por la etiqueta que calculó el código. Motivo (dic 2026): con el resultado a la vista, el
 * redactor igual escribió "Firme" para dos explicaciones que el código había dejado en "Parcialmente firme" (el
 * ladrón en "El Poder de Decir No"; el estudio del NBER en la columna de celulares, que en el mismo párrafo decía
 * "Firme" y luego "Parcialmente firme").
 */
export const MARCA_RESULTADO = "[[RESULTADO]]";
const MARCA_RE = /\[\[\s*resultado\s*\]\]/gi;

export type SeccionRedactada = { explicacionId: string; titulo: string; texto: string };

// De la más larga a la más corta, para que "Parcialmente firme" no se lea como "firme".
const ETIQUETAS = [
  ETIQUETAS_VEREDICTO.SinSustitutoGenuino,
  ETIQUETAS_VEREDICTO.Mixta,
  ETIQUETAS_VEREDICTO.FacilDeVariar,
  ETIQUETAS_VEREDICTO.DificilDeVariar,
];
const escapar = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ALTERNATIVAS = ETIQUETAS.map(escapar).join("|");
// Una etiqueta en negrita (**Firme**), o escrita con mayúscula a mitad de frase ("resulta Firme"): así la escribe el
// redactor cuando nombra un resultado. En minúscula y sin negrita ("una base firme", "no puede calificarse como
// firme") se deja quieta, porque suele ser prosa común o el resultado de otra explicación.
const ETIQUETA_RE = new RegExp(`(\\*\\*)\\s*(${ALTERNATIVAS})\\s*(\\*\\*)|(${ALTERNATIVAS})(?![\\p{L}])`, "giu");

function esInicioDeFrase(texto: string, pos: number): boolean {
  const antes = texto.slice(0, pos).replace(/[\s"“«(—–-]+$/, "");
  return antes === "" || /[.!?:\n]$/.test(antes);
}

/**
 * Pone la etiqueta del código en el texto de una sección: cambia cada marca [[RESULTADO]] y, como segunda red,
 * corrige una etiqueta que el redactor haya escrito por su cuenta (en negrita, o con mayúscula a mitad de frase) si
 * no coincide con la del código. Devuelve el texto y cuántas etiquetas tuvo que corregir.
 */
export function ponerResultado(texto: string, etiqueta: string | null): { texto: string; corregidas: number } {
  let corregidas = 0;
  let salida = texto.replace(MARCA_RE, etiqueta ? `**${etiqueta}**` : "sin resultado todavía");
  if (!etiqueta) return { texto: salida, corregidas };
  salida = salida.replace(ETIQUETA_RE, (todo, ab, enNegrita, ci, suelta, pos: number) => {
    const escrita = (enNegrita ?? suelta) as string;
    if (escrita.toLowerCase() === etiqueta.toLowerCase()) return todo;
    if (!ab) {
      // Sin negrita, solo cuenta si va con mayúscula y no abre la frase.
      if (escrita[0] !== escrita[0].toUpperCase() || escrita[0] === escrita[0].toLowerCase()) return todo;
      if (esInicioDeFrase(salida, pos)) return todo;
    }
    corregidas++;
    return ab ? `**${etiqueta}**` : etiqueta;
  });
  return { texto: salida, corregidas };
}

/**
 * Arma la sección principal del reporte a partir de las secciones que redactó el modelo, una por explicación, en el
 * orden de las explicaciones. Devuelve también qué explicaciones no trajeron sección, para reintentar.
 */
export function armarSeccionPrincipal(
  secciones: SeccionRedactada[],
  notaFinal: string | undefined,
  explicaciones: Explicacion[],
  veredictos: Veredicto[]
): { texto: string; faltan: string[]; corregidas: number } {
  const validas = (Array.isArray(secciones) ? secciones : []).filter(
    (s) => s && typeof s.texto === "string" && s.texto.trim() && typeof s.explicacionId === "string"
  );
  const usadas = new Set<SeccionRedactada>();
  const partes: string[] = [];
  const faltan: string[] = [];
  let corregidas = 0;

  const agregar = (s: SeccionRedactada, etiqueta: string | null) => {
    const r = ponerResultado(s.texto.trim(), etiqueta);
    corregidas += r.corregidas;
    const titulo = (s.titulo ?? "").replace(/^#+\s*/, "").trim();
    partes.push(titulo ? `## ${titulo}\n\n${r.texto}` : r.texto);
  };

  for (const e of explicaciones) {
    const s = validas.find((x) => x.explicacionId.trim().toUpperCase() === e.id.toUpperCase() && !usadas.has(x));
    if (!s) {
      faltan.push(e.id);
      continue;
    }
    usadas.add(s);
    const v = veredictos.find((x) => x.explicacionId === e.id);
    agregar(s, v ? ETIQUETAS_VEREDICTO[v.veredicto] : null);
  }
  // Una sección con un id que no es de ninguna explicación no se pierde, pero no recibe etiqueta.
  for (const s of validas) if (!usadas.has(s)) agregar(s, null);

  if (typeof notaFinal === "string" && notaFinal.trim()) partes.push(notaFinal.replace(MARCA_RE, "").trim());
  return { texto: partes.join("\n\n"), faltan, corregidas };
}
