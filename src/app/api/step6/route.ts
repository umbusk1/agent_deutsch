import { callTool } from "@/lib/anthropic";
import { step6Prompt, paresMismoProblema, claveRelacionMismoProblema } from "@/lib/prompts";
import { asArray } from "@/lib/safe-array";
import { crearRespuestaSse } from "@/lib/sse-stream";
import type { Explicacion, Problema, Relacion } from "@/lib/types";

// 120s: 1 sola llamada, sin reintento propio de aplicación — peor caso 2×50s = 100s (con el timeoutMs
// default de callTool, sin tocar), ya cubierto por este valor sin necesidad de subirlo (auditoría
// 2026-09-30). Bien por debajo de los 300s documentados en el plan Hobby con Fluid Compute.
export const maxDuration = 120;

type RelacionObligatoria = { tipo?: "compite_con" | "complementa"; justificacion?: string; contradiccion?: string };
type RelacionAdicional = {
  explicacionAId: string;
  explicacionBId: string;
  tipo: "compite_con" | "complementa";
  justificacion: string;
  contradiccion?: string;
};

// Dos explicaciones compiten solo si no pueden ser verdad a la vez (dic 2026, banco de pruebas: en el texto de los
// celulares, el doble rasero y el giro prohibicionista salían "compitiendo" con el estudio del NBER, aunque las tres
// pueden ser ciertas juntas). Si el modelo dice "compite_con" sin escribir la contradicción, se corrige en código.
const SIN_CONTRADICCION =
  "Las dos pueden ser verdad a la vez: aceptar una no obliga a que la otra sea falsa, así que se complementan.";
function aplicarPruebaDeCompetencia(
  a: string,
  b: string,
  tipo: "compite_con" | "complementa",
  justificacion: string,
  contradiccion: string | undefined
): Relacion {
  const c = contradiccion?.trim() ?? "";
  if (tipo === "compite_con" && !c) {
    console.error(`[step6] ${a} y ${b}: "compite_con" sin contradicción escrita — se cambia a "complementa".`);
    return { explicacionAId: a, explicacionBId: b, tipo: "complementa", justificacion: SIN_CONTRADICCION };
  }
  return tipo === "compite_con"
    ? { explicacionAId: a, explicacionBId: b, tipo, justificacion, contradiccion: c }
    : { explicacionAId: a, explicacionBId: b, tipo, justificacion };
}

// Streaming (Server-Sent Events) en vez de una sola respuesta al final — mismo riesgo de conexión inactiva ya
// confirmado en step2 con un artículo largo real; el esquema de esta ruta además crece combinatorio con pares
// que comparten problemaId (ver TODO junto a paresMismoProblema en prompts.ts).
//
// Esta ruta era la única de las seis con una salida temprana por FUERA del envoltorio (el caso de menos de dos
// explicaciones): un JSON plano de 200 que callApiStream no sabía leer (espera framing `data: ...`), confirmado
// como la causa raíz del bug de producción del 2026-10-01 ("La conexión se cerró antes de recibir el reporte
// completo." con una sola explicación). Ahora ese caso es un resultado vacío LEGÍTIMO enviado por el mismo
// camino que cualquier otro resultado, no una salida temprana.
export async function POST(request: Request) {
  return crearRespuestaSse(request, "step6", async (enviar) => {
    const { explicaciones, problemas } = (await request.json()) as {
      explicaciones: Explicacion[];
      problemas: Problema[];
    };
    if (!explicaciones || explicaciones.length < 2) {
      enviar({ relaciones: [] as Relacion[] });
      return;
    }

    const pares = paresMismoProblema(explicaciones);
    const prompt = step6Prompt(explicaciones, problemas);
    const result = await callTool<Record<string, unknown>>(prompt);

    const relaciones: Relacion[] = [];

    for (const [a, b] of pares) {
      // Sin strict:true la API no fuerza de verdad la presencia de esta clave — si el modelo la omite bajo
      // presión (mismo patrón que candidatosBrutos y razonamientoDiagnostico, ver TODO en anthropic.ts), no
      // inventamos una relación: el par se pierde de forma visible (ausente) en vez de aparecer con datos falsos.
      const entrada = result[claveRelacionMismoProblema(a.id, b.id)] as RelacionObligatoria | undefined;
      if (entrada?.tipo && entrada.justificacion?.trim()) {
        relaciones.push(aplicarPruebaDeCompetencia(a.id, b.id, entrada.tipo, entrada.justificacion.trim(), entrada.contradiccion));
      }
    }

    for (const r of asArray(result.relacionesAdicionales as RelacionAdicional[] | undefined)) {
      if (!r.explicacionAId?.trim() || !r.explicacionBId?.trim() || r.explicacionAId === r.explicacionBId) continue;
      relaciones.push(aplicarPruebaDeCompetencia(r.explicacionAId, r.explicacionBId, r.tipo, r.justificacion, r.contradiccion));
    }

    enviar({ relaciones });
  });
}
