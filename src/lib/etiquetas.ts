import type {
  Veredicto,
  PasajePersuasivo,
  TipoCambioVersion,
  EtiquetaTransicion,
  Problema,
  ResultadoVariante,
  Relacion,
  Descartada,
  Alcance,
} from "./types";

/**
 * Vocabulario de PRESENTACIÓN: cómo se muestran en pantalla los valores internos de veredicto/mecanismo.
 * Los nombres internos (valores de enum, claves de Redis, tripletas.txt) nunca cambian — solo lo que lee
 * el usuario. Único lugar a tocar si el tono vuelve a ajustarse — mismo principio que separar
 * REGLA_IDIOMA/REGLA_JERGA de CRITERIO_CENTRAL en prompts.ts.
 */

/** Etiqueta del campo "veredicto" en sí (encabezados, nombres de columna/sección). */
export const ETIQUETA_CAMPO_VEREDICTO = "Resultado";

export const ETIQUETAS_VEREDICTO: Record<Veredicto["veredicto"], string> = {
  DificilDeVariar: "Firme",
  FacilDeVariar: "Frágil",
  Mixta: "Parcialmente firme",
  SinSustitutoGenuino: "Sin poner a prueba todavía",
};

export const ETIQUETAS_MECANISMO: Record<PasajePersuasivo["mecanismo"], string> = {
  Racional: "Abre el argumento",
  AntiRacional: "Cierra el argumento",
  Mixto: "Parcialmente abre el argumento",
};

export const ETIQUETAS_TIPO_PROBLEMA: Record<Problema["tipo"], string> = {
  maestro: "Problema central",
  local: "Problema secundario",
};

/** Resultado de una variante: si cambiar ese detalle deja a la explicación sin funcionar o no. */
export const ETIQUETAS_RESULTADO_VARIANTE: Record<ResultadoVariante["resultado"], string> = {
  rompe: "El cambio la rompe",
  sobrevive: "Aguanta el cambio",
};

/** Una variante que el paso de resultados marcó como "no es una rival de verdad" (solo cambiaba el ejemplo o
 * llevaba la misma idea a otro caso): se muestra, pero no cuenta para el resultado principal. */
export const ETIQUETA_NO_CUENTA = "No cuenta: solo cambia el ejemplo o el caso";

/** Variantes de tipo conocimiento_nuevo: un hecho nuevo o imprevisto, evaluado aparte. */
export const ETIQUETA_ALGO_NUEVO = "Si surge algo nuevo";

export const ETIQUETAS_RELACION: Record<Relacion["tipo"], string> = {
  compite_con: "Compiten entre sí",
  complementa: "Se complementan",
};

export const ETIQUETAS_DESCARTADA: Record<Descartada["tipo"], string> = {
  narracion: "Narración",
  descripcion: "Descripción",
  juicio_normativo: "Juicio de valor",
  distincion_conceptual: "Definición o distinción",
  de_un_tercero: "Explicación de otra persona",
  detalle_suelto: "Se apoya solo en un detalle suelto",
};

export const ETIQUETAS_ALCANCE: Record<Alcance["tipo"], string> = {
  Amplio: "Amplio: sirve para otros casos",
  Limitado: "Limitado: solo para este caso",
};

/** Vocabulario de PRESENTACIÓN de la comparación entre versiones (los valores internos no cambian). */
export const ETIQUETAS_CAMBIO_VERSION: Record<TipoCambioVersion, string> = {
  cosmetico: "Solo redacción",
  problema: "Cambia el problema",
  explicacion_anadida: "Explicación añadida",
  explicacion_quitada: "Explicación quitada",
  contenido_sin_explicacion: "Contenido que no explica",
  afirmacion_modificada: "Afirmación modificada",
};

export const ETIQUETAS_TRANSICION: Record<EtiquetaTransicion, string> = {
  avance: "Avance: de Frágil a Firme",
  sin_cambio: "Sin cambio",
  cambio: "Cambió",
  no_comparable: "No comparable: cambió el problema",
  sin_pareja: "Sin pareja en la versión anterior",
};
