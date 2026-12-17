import { NextResponse } from "next/server";
import { callTool } from "@/lib/anthropic";
import {
  step7PrincipalPrompt,
  step7PersuasionPrompt,
  step7EnsamblajePrompt,
  type BalanceDePruebas,
  type SugerenciaAdicional,
} from "@/lib/prompts";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { ETIQUETAS_VEREDICTO } from "@/lib/etiquetas";
import { asArray } from "@/lib/safe-array";
import { armarSeccionPrincipal, type SeccionRedactada } from "@/lib/veredictoEnTexto";
import type {
  Explicacion,
  Problema,
  Veredicto,
  ProblemaNuevo,
  Relacion,
  PasajePersuasivo,
  Alcance,
  VarianteDescartada,
} from "@/lib/types";

const NUMEROS = ["cero", "una", "dos", "tres", "cuatro", "cinco", "seis", "siete", "ocho", "nueve", "diez"];
const numero = (n: number) => NUMEROS[n] ?? String(n);

// Cómo se dice cada resultado en la frase del balance, en singular y plural.
const FRASE_RESULTADO: Record<Veredicto["veredicto"], [string, string]> = {
  DificilDeVariar: ["resultó firme", "resultaron firmes"],
  Mixta: ["resultó parcialmente firme", "resultaron parcialmente firmes"],
  FacilDeVariar: ["resultó frágil", "resultaron frágiles"],
  SinSustitutoGenuino: ["quedó sin poner a prueba todavía", "quedaron sin poner a prueba todavía"],
};

// La cuenta de resultados se hace en código, no la escribe el modelo: así la frase que ve el lector y la lista
// que recibe el cierre salen de los mismos veredictos que usó cada sección.
function balanceDePruebas(explicaciones: Explicacion[], veredictos: Veredicto[]): BalanceDePruebas | null {
  const conResultado = explicaciones
    .map((e) => ({ e, v: veredictos.find((x) => x.explicacionId === e.id) }))
    .filter((x): x is { e: Explicacion; v: Veredicto } => Boolean(x.v));
  if (conResultado.length === 0) return null;

  const orden: Veredicto["veredicto"][] = ["DificilDeVariar", "Mixta", "FacilDeVariar", "SinSustitutoGenuino"];
  const partes = orden
    .map((clave) => {
      const n = conResultado.filter((x) => x.v.veredicto === clave).length;
      return n > 0 ? `${numero(n)} ${FRASE_RESULTADO[clave][n === 1 ? 0 : 1]}` : null;
    })
    .filter((p): p is string => Boolean(p));
  const unir = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} y ${xs[xs.length - 1]}`);
  const total = conResultado.length;
  const inicio = total === 1 ? "La única explicación del texto" : `De las ${numero(total)} explicaciones del texto,`;
  const frase =
    total === 1
      ? `${inicio} ${FRASE_RESULTADO[conResultado[0].v.veredicto][0]}.`
      : `${inicio} ${unir(partes)}.`;

  return {
    frase,
    explicaciones: conResultado.map((x) => ({ explicacion: x.e.resumen, resultado: ETIQUETAS_VEREDICTO[x.v.veredicto] })),
  };
}

// Palabras de uso frecuente en inglés que no existen en español. Una de ellas suelta en la prosa del reporte es
// un desliz del modelo (caso real, dic 2026: "sino que also delimitan" en el resumen inicial). Se ignora lo que
// va entre comillas o en cursiva, porque una cita literal puede estar en el idioma original.
const INGLES_SUELTO =
  /\b(also|the|however|which|although|whereas|therefore|moreover|furthermore|because|without|between|through|would|should|could|these|those|while|where|whose)\b/i;

function tieneInglesSuelto(texto: string | undefined): boolean {
  if (!texto) return false;
  const sinCitas = texto
    .replace(/"[^"]*"/g, " ")
    .replace(/“[^”]*”/g, " ")
    .replace(/«[^»]*»/g, " ")
    .replace(/\*[^*]+\*/g, " ");
  return INGLES_SUELTO.test(sinCitas);
}

// El cierre a veces arranca repitiendo la frase de la cuenta, que ya se muestra justo encima. Si lo hace, se le
// quita esa repetición en código y el cierre empieza por lo que sigue.
function quitarCuentaRepetida(cierre: string, frase: string): string {
  const base = frase.replace(/\.\s*$/, "").trim();
  const texto = cierre.trim();
  if (!base || !texto.toLowerCase().startsWith(base.toLowerCase())) return cierre;
  const resto = texto.slice(base.length).replace(/^[\s:;,.—–-]+/, "");
  if (!resto) return cierre;
  return resto.charAt(0).toUpperCase() + resto.slice(1);
}

function limpiarSugerencias(bruto: unknown, maximo: number): SugerenciaAdicional[] {
  return asArray(bruto as SugerenciaAdicional[] | undefined)
    .filter((x) => typeof x?.sugerencia === "string" && x.sugerencia.trim())
    .map((x) => ({ sobre: typeof x.sobre === "string" ? x.sobre.trim() : "", sugerencia: x.sugerencia.trim() }))
    .slice(0, maximo);
}

// 300s (subido de 210, 2026-09-30 — auditoría de peor caso, comentario anterior desactualizado: decía
// "ronda los 200s" y no contaba el reintento de la fase 2 ni el de la fase 3b). Peor caso teórico real:
// fase 1 (2 llamadas en paralelo, cada una con su propio reintento por marcador mal formado) 2×50s=100s +
// fase 2 (reintento por parte vacía de cualquiera de las dos, en paralelo, cada una con su propio reintento
// por marcador) 2×50s=100s + fase 3a (ensamblaje) 2×50s=100s + fase 3b (reintento del ensamblaje si vino
// vacío) 2×50s=100s = 400s en total, con las cuatro fases secuenciales entre sí.
// BRECHA CONOCIDA: 400s de peor caso teórico supera los 300s documentados en el plan Hobby con Fluid
// Compute — fijamos el techo en 300s (el máximo posible) en vez de en el peor caso real, así que en el
// escenario extremo (3-4 llamadas fallando con marcador mal formado en su primer intento, nunca visto en
// producción) la función se cortaría antes de terminar. No se tocó la lógica de reintentos para cerrar esta
// brecha — decisión explícita, pendiente de revisar si alguna vez se observa en la práctica.
export const maxDuration = 300;

export async function POST(request: Request) {
  const {
    texto,
    explicaciones,
    problemas,
    veredictos,
    problemasNuevos,
    relaciones,
    pasajesPersuasivos,
    alcances,
    pasajesDescartados,
    variantesDescartadas,
    seccionMapa,
  } = (await request.json()) as {
    texto: string;
    explicaciones: Explicacion[];
    problemas: Problema[];
    veredictos: Veredicto[];
    problemasNuevos: ProblemaNuevo[];
    relaciones: Relacion[];
    pasajesPersuasivos: PasajePersuasivo[];
    alcances: Alcance[];
    // Pasajes que step1b no pudo clasificar con confianza (desglose que no reconstruía su cita) y excluyó —
    // ver step1b/route.ts. Sin esto, si terminaron siendo 0 pasajes reales, step7PersuasionPrompt afirmaría
    // "no se encontraron pasajes" aunque en realidad algo quedó sin revisar.
    pasajesDescartados?: number;
    // Para justificar "Sin poner a prueba todavía": qué alternativas se consideraron y por qué no contaban.
    variantesDescartadas?: VarianteDescartada[];
    // El texto de la sección del mapa (con sus sugerencias), tal como va al final del reporte. El cierre lo usa
    // para agregar a "Cómo mejorar el texto" lo que falte. null si el mapa falló en esta corrida.
    seccionMapa?: string | null;
  };

  if (!texto) {
    return NextResponse.json({ error: "Falta el texto original." }, { status: 400 });
  }
  if (!explicaciones?.length) {
    return NextResponse.json({ error: "No hay explicaciones activas." }, { status: 400 });
  }

  // Streaming (Server-Sent Events) en vez de una sola respuesta al final: si el navegador no recibe
  // ningún byte mientras esperamos a Claude, algún intermediario entre el cliente y Vercel corta la
  // conexión por inactividad aunque la función termine bien (ERR_CONNECTION_CLOSED con 200 en los logs).
  // El heartbeat cada 10s mantiene la conexión viva durante las llamadas largas.
  return crearRespuestaSse(request, "step7", async (enviar) => {
    const problemasNuevosPorExplicacion = new Map<
      string,
      { enunciado: string; reconocidoPorAutor: string }[]
    >();
    for (const pn of problemasNuevos ?? []) {
      const lista = problemasNuevosPorExplicacion.get(pn.explicacionId) ?? [];
      lista.push({ enunciado: pn.enunciado, reconocidoPorAutor: pn.reconocidoPorAutor });
      problemasNuevosPorExplicacion.set(pn.explicacionId, lista);
    }

    // Mixto entra acá también (no solo AntiRacional): el pasaje sostiene algo real en parte, pero al menos una
    // oración sigue sin sostenerse por mérito propio — sigue siendo un hallazgo de persuasión legítimo, solo
    // que step7PersuasionPrompt lo trata con matiz en vez de como si todo el pasaje cerrara el argumento.
    const pasajesConPresion = (pasajesPersuasivos ?? []).filter(
      (p) => p.mecanismo === "AntiRacional" || p.mecanismo === "Mixto"
    );

    const principalPrompt = step7PrincipalPrompt(
      texto,
      explicaciones,
      problemas,
      veredictos,
      problemasNuevosPorExplicacion,
      relaciones ?? [],
      alcances ?? [],
      asArray(variantesDescartadas)
    );
    const persuasionPrompt = step7PersuasionPrompt(pasajesConPresion, pasajesDescartados ?? 0);

    // La sección principal llega como una sección por explicación; el código la arma y pone la palabra del
    // resultado (ver lib/veredictoEnTexto.ts), así que lo que se reintenta y se usa es el texto ya armado.
    type ResultadoPrincipal = { secciones: SeccionRedactada[]; notaFinal?: string };
    const pedirPrincipal = async () => {
      const r = await callTool<ResultadoPrincipal>({ ...principalPrompt, effort: "medium" });
      const armado = armarSeccionPrincipal(asArray(r?.secciones), r?.notaFinal, explicaciones, veredictos ?? []);
      if (armado.corregidas > 0) {
        console.warn(`[step7] el redactor escribió ${armado.corregidas} etiqueta(s) de resultado distinta(s) de la del código; corregidas.`);
      }
      // Si falta la sección de alguna explicación, el texto armado cuenta como vacío para que se reintente.
      if (armado.faltan.length > 0) {
        console.error(`[step7] faltan secciones para ${armado.faltan.join(", ")}.`);
        return { seccionPrincipal: "", armado: armado.texto };
      }
      return { seccionPrincipal: armado.texto, armado: armado.texto };
    };

    let [principalResult, persuasionResult] = await Promise.all([
      pedirPrincipal(),
      callTool<{ seccionPersuasion: string }>({ ...persuasionPrompt, effort: "medium" }),
    ]);

    // Reintento puntual, una sola vez, SOLO de la llamada cuya parte obligatoria vino vacía — no de las
    // tres llamadas completas, y en paralelo entre sí si ambas lo necesitan (mismo motivo que el
    // Promise.all original: no hacer secuencial lo que puede ir junto). Caso real que motivó esto (Redis,
    // análisis "Liberalmente", 2026-09-22): el modelo completó resumenInicial y devolvió seccionPrincipal
    // vacío, sin ningún error. Antes esto se descartaba en silencio del reporte final (solo quedaba un
    // log); ahora se reintenta, y si sigue vacía tras el reintento, conAviso (más abajo) deja un aviso
    // visible en el reporte en vez de un hueco silencioso.
    async function reintentarSiVacia<K extends string, T extends Record<K, string>>(
      resultado: T,
      campo: K,
      llamar: () => Promise<T>
    ): Promise<T | null> {
      const valor = resultado[campo];
      if (valor?.trim() && !tieneInglesSuelto(valor)) return null;
      console.error(
        `[step7] "${campo}" vino ${valor?.trim() ? "con una palabra en inglés suelta" : "vacía"}, reintentando esa llamada una vez...`
      );
      return llamar();
    }

    const [principalReintento, persuasionReintento] = await Promise.all([
      reintentarSiVacia(principalResult, "seccionPrincipal", pedirPrincipal),
      reintentarSiVacia(persuasionResult, "seccionPersuasion", () =>
        callTool<{ seccionPersuasion: string }>({ ...persuasionPrompt, effort: "medium" })
      ),
    ]);
    if (principalReintento) principalResult = principalReintento;
    // Si el reintento tampoco trajo todas las secciones, se usa lo que sí llegó antes que dejar un hueco.
    if (!principalResult.seccionPrincipal.trim() && principalResult.armado.trim()) {
      principalResult = { ...principalResult, seccionPrincipal: principalResult.armado };
    }
    if (persuasionReintento) persuasionResult = persuasionReintento;

    // resumenInicial vive acá, no en principalPrompt: depende solo del texto crudo, nunca de los datos
    // estructurados (explicaciones/veredictos/etc.), así que es un trabajo independiente de seccionPrincipal.
    const balance = balanceDePruebas(explicaciones, veredictos ?? []);
    const mapaTexto = typeof seccionMapa === "string" && seccionMapa.trim() ? seccionMapa : null;
    const ensamblajePrompt = step7EnsamblajePrompt(
      texto,
      principalResult.seccionPrincipal,
      persuasionResult.seccionPersuasion,
      balance,
      mapaTexto
    );
    type ResultadoEnsamblaje = {
      resumenInicial: string;
      introduccion: string;
      transicion: string;
      cierre: string;
      sugerenciasAdicionales?: SugerenciaAdicional[];
    };
    let ensamblajeResult = await callTool<ResultadoEnsamblaje>({ ...ensamblajePrompt, effort: "medium" });

    // resumenInicial/introduccion/cierre salen de la misma llamada — no se puede reintentar un campo
    // suelto de ella, así que si alguno de los tres vino vacío se reintenta la llamada entera una vez
    // (transicion queda afuera de este chequeo: es opcional por diseño, el propio prompt permite dejarla
    // en blanco si las secciones ya fluyen bien solas).
    // También se reintenta si alguna de las piezas trae una palabra en inglés suelta (ver tieneInglesSuelto).
    const piezasEnsamblaje = (r: ResultadoEnsamblaje) => [r.resumenInicial, r.introduccion, r.transicion, r.cierre];
    if (
      ![ensamblajeResult.resumenInicial, ensamblajeResult.introduccion, ensamblajeResult.cierre].every((v) => v?.trim()) ||
      piezasEnsamblaje(ensamblajeResult).some(tieneInglesSuelto)
    ) {
      console.error("[step7] resumenInicial/introduccion/cierre vino vacío o con inglés suelto, reintentando el ensamblaje una vez...");
      ensamblajeResult = await callTool<ResultadoEnsamblaje>({ ...ensamblajePrompt, effort: "medium" });
    }

    // Si después del reintento la parte SIGUE vacía, no se descarta en silencio: se deja un aviso visible
    // en el propio reporte, además del log — un hueco sin explicación es peor que un aviso honesto.
    function conAviso(valor: string, nombre: string): string {
      if (valor?.trim()) return valor;
      console.error(`[step7] "${nombre}" sigue vacía después del reintento — se deja un aviso visible en el reporte.`);
      return "*Esta sección del reporte no se pudo generar correctamente en esta corrida — si te parece que falta algo importante, vuelve a generar el análisis.*";
    }

    const reporte = [
      conAviso(ensamblajeResult.resumenInicial, "resumenInicial"),
      conAviso(ensamblajeResult.introduccion, "introduccion"),
      conAviso(principalResult.seccionPrincipal, "seccionPrincipal"),
      ensamblajeResult.transicion?.trim() || null,
      conAviso(persuasionResult.seccionPersuasion, "seccionPersuasion"),
      balance ? `**Resultado de las pruebas:** ${balance.frase}` : null,
      conAviso(balance ? quitarCuentaRepetida(ensamblajeResult.cierre ?? "", balance.frase) : ensamblajeResult.cierre, "cierre"),
    ]
      .filter((parte): parte is string => Boolean(parte?.trim()))
      .join("\n\n");

    const sugerenciasAdicionales = limpiarSugerencias(ensamblajeResult.sugerenciasAdicionales, mapaTexto ? 4 : 5);

    enviar({ reporte, sugerenciasAdicionales });
  });
}
