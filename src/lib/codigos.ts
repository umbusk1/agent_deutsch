/**
 * Los análisis usan códigos internos para enlazar sus piezas (PR1 = problema 1, E2 = explicación 2, V3 = variante 3,
 * M1 = pasaje, N1 = pregunta nueva, A4 = afirmación del mapa, F1 = salto, I1 = intento de mejora). Esos códigos
 * siguen guardándose igual (los usa el archivo de datos y el reporte), pero en pantalla no le dicen nada a quien
 * lee. Estas funciones los cambian, solo al mostrar, por el inicio de la frase a la que apuntan.
 */

/** Primeras palabras de una frase, entre comillas españolas, para nombrar un elemento sin su código. */
export function inicioDeFrase(texto: string | undefined, palabras = 7): string {
  const limpio = (texto ?? "").replace(/\s+/g, " ").trim().replace(/^[«"“]+|[»"”]+$/g, "");
  if (!limpio) return "«…»";
  const partes = limpio.split(" ");
  if (partes.length <= palabras) return `«${limpio.replace(/[.;:,]+$/, "")}»`;
  return `«${partes.slice(0, palabras).join(" ").replace(/[.;:,]+$/, "")}…»`;
}

/** "Afirmación 4" a partir de "A4" (en el mapa las cajas necesitan un número para poder encontrarlas). */
export function etiquetaAfirmacion(id: string): string {
  const n = id.match(/\d+/)?.[0];
  return n ? `Afirmación ${n}` : id;
}

/** "Intento 1" a partir de "I1". */
export function etiquetaIntento(id: string): string {
  const n = id.match(/\d+/)?.[0];
  return n ? `Intento ${n}` : id;
}

/**
 * En un texto libre que escribió el modelo (una justificación, una sugerencia), cambia cada código conocido por
 * cómo se llama en pantalla. Solo toca códigos que están en `nombres` (los de este análisis), así que una sigla
 * cualquiera del artículo no se altera.
 */
export function limpiarCodigos(texto: string | undefined, nombres: Record<string, string>): string {
  if (!texto) return texto ?? "";
  return texto.replace(/\b([A-Z]{1,2}\d{1,3})\b/g, (codigo) => nombres[codigo] ?? codigo);
}
