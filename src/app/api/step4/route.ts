import { callTool } from "@/lib/anthropic";
import { describirEslabonDebil, pasoDebilDeApoyos } from "@/lib/mapa";
import { step4Prompt } from "@/lib/prompts";
import { asArray } from "@/lib/safe-array";
import { crearRespuestaSse } from "@/lib/sse-stream";
import type {
  Explicacion,
  IdentificacionExplicacion,
  MapaDependencias,
  Problema,
  ResultadoVariante,
  VarianteAceptada,
  Veredicto,
} from "@/lib/types";
import { resolverVeredicto } from "@/lib/variantes";

// 230s (subido de 200, 2026-09-30): el peor caso ya era 200s con el timeoutMs default de callTool (50s) —
// la primera llamada (2×50s con su propio reintento por marcador mal formado) más, si la forma resulta
// inválida, una segunda llamada completa (otros 2×50s) — y 200 == 200 no deja ningún margen real frente al
// maxDuration anterior. 230s corrige eso sin tocar ningún timeoutMs, y queda bien por debajo de los 300s
// documentados en el plan Hobby con Fluid Compute.
export const maxDuration = 230;

type ResultadoVeredictoBruto = {
  resultadosVariantes: ResultadoVariante[];
  veredicto: "DificilDeVariar" | "FacilDeVariar" | "Mixta";
  justificacion: string;
  resisteConocimientoNuevo?: { resultado: "rompe" | "sobrevive"; justificacion: string };
};

/** Confirmado en un registro real de producción (análisis "Así no, Mister Trump", explicación E3,
 * 2026-09-29): resultadosVariantes venía vacío pese a un veredicto que no es SinSustitutoGenuino (ese valor
 * ni siquiera es una salida posible del modelo acá — solo lo asigna esta ruta cuando variantes.length es 0,
 * ANTES de llamar a callTool — así que si llegamos hasta acá, resultadosVariantes vacío es siempre inválido),
 * y resisteConocimientoNuevo era un string suelto con sintaxis de tool-call filtrada, no el objeto esperado.
 * callTool ya filtra los tres marcadores de tool-call mal formado en cualquier string (ver anthropic.ts) —
 * esto valida además la FORMA específica de este paso, que esa capa genérica no puede conocer. */
function formaInvalidaDe(result: ResultadoVeredictoBruto): string | null {
  if (asArray(result.resultadosVariantes).length === 0) {
    return "resultadosVariantes vacío con un veredicto que no es SinSustitutoGenuino";
  }
  if (result.resisteConocimientoNuevo != null) {
    const r = result.resisteConocimientoNuevo;
    const formaValida =
      typeof r === "object" &&
      r !== null &&
      (r.resultado === "rompe" || r.resultado === "sobrevive") &&
      typeof r.justificacion === "string" &&
      r.justificacion.trim().length > 0;
    if (!formaValida) return "resisteConocimientoNuevo con forma inválida";
  }
  return null;
}

// Streaming (Server-Sent Events) en vez de una sola respuesta al final — mismo riesgo de conexión inactiva ya
// confirmado en step2 con un artículo largo real, agravado acá por el reintento propio de forma.
//
// TODA la lógica, incluida la validación de entrada, vive DENTRO del envoltorio — ver el mismo comentario en
// step1b/route.ts para el motivo (confirmado en producción con step6: una salida temprana por fuera de
// crearRespuestaSse rompe callApiStream del cliente con un error engañoso).
export async function POST(request: Request) {
  return crearRespuestaSse(request, "step4", async (enviar) => {
    const { texto, explicaciones, problemas, variantesAceptadas, identificaciones, mapa } = (await request.json()) as {
      texto: string;
      explicaciones: Explicacion[];
      problemas: Problema[];
      variantesAceptadas: VarianteAceptada[];
      /** Cómo se desarmó cada explicación en el paso de variantes (lo que explica, piezas, ilustraciones). Opcional
       * para no romper una pestaña abierta con una versión anterior de la página. */
      identificaciones?: IdentificacionExplicacion[];
      /** Mapa de dependencias del texto. Opcional: sin él, el veredicto sale solo de las variantes, como antes. */
      mapa?: MapaDependencias;
    };
    if (!texto) {
      enviar({ error: "Falta el texto original." });
      return;
    }
    if (!explicaciones?.length) {
      enviar({ error: "No hay explicaciones activas." });
      return;
    }
    if (!problemas?.length) {
      enviar({ error: "No hay problemas activos." });
      return;
    }

    const porExplicacion = await Promise.all(
      explicaciones.map(async (explicacion): Promise<Veredicto | null> => {
        const problema = problemas.find((p) => p.id === explicacion.problemaId);
        if (!problema) return null;

        const variantes = asArray(variantesAceptadas).filter((v) => v.explicacionId === explicacion.id);
        if (variantes.length === 0) {
          // El Paso 3 no logró generar ninguna variante que calificara como sustituto genuino (todas las que
          // propuso resultaron complementarias u otro motivo de descarte). Esto NO es evidencia de que la
          // explicación sea difícil de variar — solo significa que no se pudo poner a prueba. Asignarle
          // DificilDeVariar aquí la haría indistinguible de una explicación que sí sobrevivió pruebas reales,
          // así que se marca con su propio estado, sin someterla al veredicto binario.
          return {
            explicacionId: explicacion.id,
            resultadosVariantes: [],
            veredicto: "SinSustitutoGenuino" as const,
            justificacion:
              "El paso anterior no logró generar ninguna variante que compitiera genuinamente por resolver el mismo problema: cualquier cambio de detalles considerado terminaba resolviendo un problema distinto. Esta explicación no fue puesta a prueba — no hay base para llamarla difícil de variar.",
            resisteConocimientoNuevo: null,
          };
        }

        const identificacion = asArray(identificaciones).find((i) => i.explicacionId === explicacion.id)?.identificacion;
        const prompt = step4Prompt(texto, explicacion, problema, variantes, identificacion);
        let result = await callTool<ResultadoVeredictoBruto>(prompt);
        let problemaForma = formaInvalidaDe(result);
        if (problemaForma) {
          console.error(
            `[step4] respuesta con forma inválida (${problemaForma}) para la explicación ${explicacion.id} — reintentando una vez.`
          );
          result = await callTool<ResultadoVeredictoBruto>(prompt);
          problemaForma = formaInvalidaDe(result);
          if (problemaForma) {
            throw new Error(
              `No se pudo generar un veredicto con forma válida para la explicación ${explicacion.id} (${problemaForma}), incluso después de reintentar. No se guardó nada — intenta de nuevo.`
            );
          }
        }

        const resultadosVariantes = asArray(result.resultadosVariantes);
        // El resultado principal se calcula en código a partir de las rivales que cuentan (ver variantes.ts):
        // antes solo se registraba la diferencia con lo que decía el modelo; ahora se corrige, para que la
        // etiqueta siga siempre a los resultados de cada pieza y no al azar de cómo el modelo los resumió.
        const { veredicto, justificacion, corregido } = resolverVeredicto(
          { ...result, resultadosVariantes },
          variantes
        );
        if (corregido) {
          console.error(
            `[step4] veredicto del modelo ("${result.veredicto}") distinto del calculado por piezas ("${veredicto}") — explicación ${explicacion.id}. Se usa el calculado.`
          );
        }

        // Una explicación no puede salir Firme si el mapa marca un paso débil (salto, paso sin razón, paso que se
        // apoya solo en datos o flecha floja) entre las afirmaciones en que ella misma se apoya: ese paso es fácil
        // de variar o es un hueco, aunque las piezas resistan a las rivales. Dic 2026, banco de pruebas: la
        // explicación de 2008 en el texto del salario mínimo salió Firme aunque el mapa marcaba 10→11 sin razón.
        // Se baja a Mixta (Parcialmente firme) y se deja escrito qué paso lo impide.
        const debil = veredicto === "DificilDeVariar" && mapa ? pasoDebilDeApoyos(mapa, explicacion.apoyos) : null;
        if (debil && mapa) {
          const paso = describirEslabonDebil(mapa, debil);
          console.error(`[step4] explicación ${explicacion.id}: Firme limitado a Parcialmente firme por el mapa (${paso}).`);
          return {
            explicacionId: explicacion.id,
            resultadosVariantes,
            veredicto: "Mixta",
            justificacion: `${justificacion.trim()} Aun así, no queda firme del todo, porque el mapa marca como débil ${paso}`,
            resisteConocimientoNuevo: result.resisteConocimientoNuevo ?? null,
            limitadoPorMapa: paso,
          };
        }

        return {
          explicacionId: explicacion.id,
          resultadosVariantes,
          veredicto,
          justificacion,
          resisteConocimientoNuevo: result.resisteConocimientoNuevo ?? null,
        };
      })
    );

    const veredictos: Veredicto[] = porExplicacion.filter((v): v is Veredicto => v !== null);

    enviar({ veredictos });
  });
}
