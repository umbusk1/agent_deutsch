// Revisión de seguimiento de MejoraLab (dic 2026). La 1ra corrida del análisis fija la lista de observaciones;
// después, "Revisar mis cambios" solo mira si cada observación que el autor tocó quedó resuelta. Nunca agrega
// observaciones nuevas, así la lista solo puede achicarse. Este archivo no importa nada del servidor: lo usan la
// página (en el navegador) y la ruta.

export type EstadoSeguimiento = "resuelto" | "a_medias" | "pendiente";

export type ResultadoSeguimiento = {
  clave: string;
  estado: EstadoSeguimiento;
  /** Una o dos frases simples para el autor: por qué quedó así y, si falta algo, qué. */
  comentario: string;
  /** El párrafo tal como estaba cuando se revisó. Si el autor no lo vuelve a tocar, el resultado sigue valiendo. */
  parrafoRevisado: string;
  /** La frase tal como estaba cuando se revisó. Una observación resuelta sigue resuelta mientras su frase no cambie,
   * aunque se toque otra parte del mismo párrafo. */
  fraseRevisada?: string;
  revisadoEn: string;
};

export type RondaSeguimiento = { fecha: string; revisados: number };

export type Seguimiento = {
  rondas: RondaSeguimiento[];
  resultados: Record<string, ResultadoSeguimiento>;
};

/** Lo que la página manda por cada observación que cambió desde la última revisión. */
export type ObservacionParaRevisar = {
  clave: string;
  titulo: string;
  resumen: string;
  porQue: string;
  sugerencia: string | null;
  /** La frase que señaló el análisis, tal como estaba. */
  fraseOriginal: string;
  /** El párrafo original donde estaba la frase. */
  parrafoOriginal: string;
  /** La frase en el texto de ahora (vacía si el autor la borró). */
  fraseActual: string;
  /** El párrafo de ahora donde está (o estaba) la frase. */
  parrafoActual: string;
};

export const ETIQUETAS_SEGUIMIENTO: Record<EstadoSeguimiento, string> = {
  resuelto: "Resuelto",
  a_medias: "A medias",
  pendiente: "Sigue pendiente",
};

/** Tope de observaciones por ronda, para que una ronda nunca se dispare de costo. */
export const MAX_OBSERVACIONES_POR_RONDA = 40;

/** El párrafo (entre líneas en blanco) que contiene el rango. Sirve para notar cambios cerca de la frase, como
 * una oración nueva agregada justo antes, que también puede resolver una observación. */
export function parrafoEn(texto: string, inicio: number, fin: number): { inicio: number; fin: number } {
  const antes = texto.lastIndexOf("\n\n", Math.max(0, inicio - 1));
  const desde = antes === -1 ? 0 : antes + 2;
  const despues = texto.indexOf("\n\n", fin);
  const hasta = despues === -1 ? texto.length : despues;
  return { inicio: desde, fin: Math.max(desde, hasta) };
}

export function normalizarEspacios(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
