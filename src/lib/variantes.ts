import type { IdentificacionVariante, PiezaMecanismo, ResultadoVariante, VarianteAceptada, Veredicto } from "./types";
import { asArray } from "./safe-array";

/**
 * Método por piezas (dic 2026). Antes, la prueba elegía UN "ingrediente variable" (un detalle concreto) y lo
 * sustituía por otros del mismo dominio. En la práctica ese detalle solía ser el ejemplo con que el texto
 * ilustra su idea (la pistola del asalto) o el ámbito donde la aplica (la presión social en las relaciones), y
 * como la idea seguía funcionando con otro ejemplo u otro ámbito, la explicación salía "fácil de variar". Eso
 * confunde dos cosas: que otra PIEZA del mecanismo pueda ocupar el lugar de la original (fragilidad real) y que
 * la misma idea sirva en muchos casos (alcance, una virtud). Además, el veredicto dependía de qué detalle se
 * eligiera en cada corrida.
 *
 * Ahora: el paso de identificación separa lo que se explica (fijo), las piezas del mecanismo (1 a 3) y las
 * ilustraciones (nunca se cambian); el paso de variantes arma UNA rival por pieza; y el resultado principal se
 * calcula en código a partir de los resultados de esas rivales.
 */

type IdentificacionBruta = Partial<IdentificacionVariante> & {
  queExplica?: string;
  piezas?: Partial<PiezaMecanismo>[];
  ilustraciones?: string[];
};

/** Limpia la salida del modelo y llena los campos antiguos (elementoFijo/ingredienteVariable/dominio) a partir
 * de los nuevos, para que el resto de la app y los análisis guardados sigan leyendo la misma forma. */
export function normalizarIdentificacion(raw: IdentificacionBruta): IdentificacionVariante {
  const tipo =
    raw.tipo === "actor_con_motivo" || raw.tipo === "cadena_causal" || raw.tipo === "hibrido"
      ? raw.tipo
      : "cadena_causal";
  const piezas: PiezaMecanismo[] = asArray(raw.piezas)
    .filter((p): p is PiezaMecanismo => typeof p?.pieza === "string" && p.pieza.trim().length > 0)
    .slice(0, 3)
    .map((p) => ({ pieza: p.pieza.trim(), papel: typeof p.papel === "string" ? p.papel.trim() : "" }));
  const ilustraciones = asArray(raw.ilustraciones)
    .filter((i): i is string => typeof i === "string" && i.trim().length > 0)
    .map((i) => i.trim());
  const queExplica = typeof raw.queExplica === "string" ? raw.queExplica.trim() : "";

  return {
    tipo,
    elementoFijo: queExplica || raw.elementoFijo || "",
    ingredienteVariable: piezas.length ? piezas.map((p) => p.pieza).join(" | ") : raw.ingredienteVariable || "",
    dominio: piezas.length ? "piezas del mecanismo" : raw.dominio || "",
    queExplica,
    piezas,
    ilustraciones,
  };
}

/** Variantes que cuentan para el resultado principal: rivales de una pieza (no la de conocimiento nuevo) que el
 * paso de resultados no marcó como "no es una rival de verdad". */
export function resultadosQueCuentan(
  resultados: ResultadoVariante[],
  variantes: VarianteAceptada[]
): ResultadoVariante[] {
  const idsSustitucion = new Set(variantes.filter((v) => v.tipo === "sustitucion_minima").map((v) => v.id));
  return asArray(resultados).filter((r) => idsSustitucion.has(r.varianteId) && r.cuenta !== false);
}

/**
 * Resultado principal calculado en código: cada pieza tuvo su rival, así que la regla es directa.
 * - Todas las rivales rompen: ninguna pieza se pudo reemplazar → Firme.
 * - Todas sobreviven: cada pieza se pudo reemplazar sin perder nada → Frágil.
 * - Mezcla: algunas piezas hacen un trabajo propio y otras no → Parcialmente firme.
 * - Ninguna cuenta: no hubo prueba real → Sin poner a prueba todavía.
 */
export function veredictoPorPiezas(cuentan: ResultadoVariante[]): Veredicto["veredicto"] {
  if (cuentan.length === 0) return "SinSustitutoGenuino";
  const sobreviven = cuentan.filter((r) => r.resultado === "sobrevive").length;
  if (sobreviven === 0) return "DificilDeVariar";
  if (sobreviven === cuentan.length) return "FacilDeVariar";
  return "Mixta";
}

/** Justificación de respaldo cuando el resultado calculado no coincide con el que escribió el modelo: así la
 * etiqueta y la frase que la acompaña nunca se contradicen. */
export function justificacionPorPiezas(cuentan: ResultadoVariante[]): string {
  if (cuentan.length === 0) {
    return "No quedó ninguna alternativa que compitiera de verdad por explicar lo mismo (las que se probaron solo cambiaban el ejemplo o llevaban la misma idea a otro caso), así que esta explicación no llegó a ponerse a prueba.";
  }
  const sobreviven = cuentan.filter((r) => r.resultado === "sobrevive").length;
  const rompen = cuentan.length - sobreviven;
  const total = cuentan.length;
  if (total === 1) {
    return sobreviven === 0
      ? "Se probó reemplazar la pieza central del mecanismo por una alternativa plausible, y la alternativa no explicó lo mismo igual de bien."
      : "Se probó reemplazar la pieza central del mecanismo por una alternativa plausible, y la alternativa explicó lo mismo igual de bien.";
  }
  if (sobreviven === 0) {
    return `Se probó reemplazar cada una de las ${total} piezas del mecanismo por una alternativa plausible, y ninguna alternativa explicó lo mismo igual de bien.`;
  }
  if (rompen === 0) {
    return `Se probó reemplazar cada una de las ${total} piezas del mecanismo por una alternativa plausible, y todas las alternativas explicaron lo mismo igual de bien.`;
  }
  const piezasQueRompen = rompen === 1 ? "una pieza no se pudo reemplazar" : `${rompen} piezas no se pudieron reemplazar`;
  const piezasQueSobreviven = sobreviven === 1 ? "otra sí" : `otras ${sobreviven} sí`;
  return `Se probó reemplazar cada una de las ${total} piezas del mecanismo: ${piezasQueRompen} sin perder algo, y ${piezasQueSobreviven}.`;
}

export type VarianteAceptadaBruta = {
  descripcion?: string;
  tipo?: "sustitucion_minima" | "conocimiento_nuevo";
  pieza?: string;
  elementoFijoVerificado?: string;
};

/** Deja a lo sumo UNA rival por pieza (y una de conocimiento nuevo), en el orden en que llegaron, para que una
 * pieza no pese más que otra en el resultado aunque el modelo le haya armado dos rivales. Sin ids todavía: cada
 * ruta los asigna con su propio contador. */
export function limpiarVariantesAceptadas(
  lista: VarianteAceptadaBruta[] | undefined,
  identificacion: IdentificacionVariante
): Omit<VarianteAceptada, "id" | "explicacionId">[] {
  const maxRivales = Math.max(1, identificacion.piezas?.length || 3);
  const piezasVistas = new Set<string>();
  let rivales = 0;
  let algoNuevo = false;
  const salida: Omit<VarianteAceptada, "id" | "explicacionId">[] = [];
  for (const v of asArray(lista)) {
    const descripcion = typeof v?.descripcion === "string" ? v.descripcion.trim() : "";
    if (!descripcion) continue;
    if (v.tipo === "conocimiento_nuevo") {
      if (algoNuevo) continue;
      algoNuevo = true;
      salida.push({
        descripcion,
        tipo: "conocimiento_nuevo",
        elementoFijoVerificado: v.elementoFijoVerificado?.trim() ?? "",
      });
      continue;
    }
    const pieza = typeof v.pieza === "string" ? v.pieza.trim() : "";
    const clave = pieza.toLowerCase();
    if (clave && piezasVistas.has(clave)) continue;
    if (rivales >= maxRivales) continue;
    if (clave) piezasVistas.add(clave);
    rivales += 1;
    salida.push({
      descripcion,
      tipo: "sustitucion_minima",
      elementoFijoVerificado: v.elementoFijoVerificado?.trim() ?? "",
      ...(pieza ? { pieza } : {}),
    });
  }
  return salida;
}

type ResultadoVeredictoModelo = {
  resultadosVariantes: ResultadoVariante[];
  veredicto: "DificilDeVariar" | "FacilDeVariar" | "Mixta";
  justificacion: string;
};

/** Resultado principal final: el calculado por piezas. Si el modelo escribió otro, se reemplaza también su
 * justificación por una frase calculada, para que la etiqueta y la frase digan lo mismo. */
export function resolverVeredicto(
  result: ResultadoVeredictoModelo,
  variantes: VarianteAceptada[]
): { veredicto: Veredicto["veredicto"]; justificacion: string; corregido: boolean } {
  const cuentan = resultadosQueCuentan(result.resultadosVariantes, variantes);
  const calculado = veredictoPorPiezas(cuentan);
  if (calculado === result.veredicto) {
    return { veredicto: calculado, justificacion: result.justificacion, corregido: false };
  }
  return { veredicto: calculado, justificacion: justificacionPorPiezas(cuentan), corregido: true };
}
