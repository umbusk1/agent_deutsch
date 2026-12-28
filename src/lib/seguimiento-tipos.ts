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
  /** El párrafo con el de antes y el de después, tal como estaban cuando se evaluó (dic 2026). «Evaluar el cambio»
   * aparece cuando esto cambia: a veces lo que arregla una tarjeta es agregar algo justo antes o después. */
  zonaRevisada?: string;
  /** Si no quedó resuelto: un ejemplo concreto de qué haría falta (dic 2026). */
  ejemplo?: string;
  /** true si el autor pidió a propósito volver a evaluarlo («Evaluarla de nuevo»). Solo entonces un
   * resultado nuevo puede quitarle el «Resuelto» que tuvo en una versión anterior. */
  forzado?: boolean;
  /** true si el «Resuelto» se recuperó de una versión anterior (ver conHistorial en la ruta). */
  recuperado?: boolean;
  revisadoEn: string;
};

export type RondaSeguimiento = { fecha: string; revisados: number };

export type Seguimiento = {
  rondas: RondaSeguimiento[];
  resultados: Record<string, ResultadoSeguimiento>;
  /** Sugerencias escritas aparte para las tarjetas que el análisis dejó sin una (dic 2026). Se piden una sola vez
   * por texto y pasan a cada versión nueva junto con lo demás. */
  sugerencias?: Record<string, string>;
  /** Solo en lo que devuelve la ruta: cuántas veces se evaluó cada tarjeta de este texto, y el tope (null: sin tope). */
  evaluaciones?: Record<string, number>;
  limiteEvaluaciones?: number | null;
};

/** Lo que la página manda por cada tarjeta que necesita una sugerencia. */
export type TarjetaSinSugerencia = {
  clave: string;
  titulo: string;
  resumen: string;
  porQue: string;
  frase: string;
  parrafo: string;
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
  /** El párrafo de ahora con el de antes y el de después. */
  zonaActual?: string;
  /** Lo que dijo la revisión anterior de este mismo punto, si la hubo: así no se contradice. */
  estadoAnterior?: EstadoSeguimiento | null;
  comentarioAnterior?: string;
  /** true si el autor pidió revisarlo otra vez a propósito. */
  forzado?: boolean;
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

/** El párrafo del rango junto con el párrafo de antes y el de después (los que existan). */
export function zonaEn(texto: string, inicio: number, fin: number): { inicio: number; fin: number } {
  const p = parrafoEn(texto, inicio, fin);
  const antes = p.inicio >= 2 ? parrafoEn(texto, p.inicio - 2, p.inicio - 2) : p;
  const despues = p.fin + 2 <= texto.length ? parrafoEn(texto, p.fin + 2, p.fin + 2) : p;
  return { inicio: Math.min(antes.inicio, p.inicio), fin: Math.max(despues.fin, p.fin) };
}

export function normalizarEspacios(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

/** Estado de una observación dentro de una versión de seguimiento. "sin_cambios": el autor no la tocó todavía. */
export type EstadoEnVersion = EstadoSeguimiento | "sin_cambios";

export type ObservacionDeVersion = {
  clave: string;
  titulo: string;
  resumen: string;
  sugerencia: string | null;
  fraseOriginal: string;
  fraseActual: string;
  estado: EstadoEnVersion;
  comentario: string;
  /** Si no quedó resuelto: un ejemplo concreto de qué haría falta. */
  ejemplo?: string;
  /** true si se revisó en la ronda que creó esta versión (las demás traen el estado de antes). */
  revisadaAhora: boolean;
};

/** Lo que guarda una versión creada por «Revisar mis cambios» (dic 2026). No es un análisis nuevo: usa la lista
 * fija de observaciones de la versión que sí se analizó completa (baseId), con el estado de cada una. */
export type DatosVersionSeguimiento = {
  baseId: string;
  fecha: string;
  observaciones: ObservacionDeVersion[];
  /** La frase y el párrafo originales de cada observación, tal como los vio el análisis completo. */
  originales: Record<string, { frase: string; parrafo: string }>;
  /** Dónde está cada frase marcada en el texto de esta versión. */
  rangos: Record<string, { inicio: number; fin: number }>;
};

export const ETIQUETAS_ESTADO_VERSION: Record<EstadoEnVersion, string> = {
  ...ETIQUETAS_SEGUIMIENTO,
  sin_cambios: "Sin cambios todavía",
};

export function contarEstados(observaciones: { estado: EstadoEnVersion }[]) {
  const c = { resuelto: 0, a_medias: 0, pendiente: 0, sin_cambios: 0 };
  for (const o of observaciones) c[o.estado]++;
  return c;
}

/** El resultado de una versión de seguimiento en Markdown, para descargarlo. */
export function reporteDeSeguimiento(numero: number, observaciones: ObservacionDeVersion[]): string {
  const c = contarEstados(observaciones);
  const total = observaciones.length;
  const grupos: [EstadoEnVersion, string][] = [
    ["resuelto", "Resueltas"],
    ["a_medias", "A medias"],
    ["pendiente", "Siguen pendientes"],
    ["sin_cambios", "Sin cambios todavía"],
  ];
  const partes = [
    `## Revisión de seguimiento (versión ${numero})`,
    "",
    `De las ${total} observaciones de la lista: ${c.resuelto} resueltas, ${c.a_medias} a medias, ${c.pendiente} pendientes y ${c.sin_cambios} sin cambios todavía.`,
  ];
  for (const [estado, titulo] of grupos) {
    const lista = observaciones.filter((o) => o.estado === estado);
    if (lista.length === 0) continue;
    partes.push("", `### ${titulo}`, "");
    for (const o of lista) {
      partes.push(`- **${o.titulo}:** ${o.resumen}${o.comentario ? ` Revisión: ${o.comentario}` : ""}`);
    }
  }
  return partes.join("\n");
}
