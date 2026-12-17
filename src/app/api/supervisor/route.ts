import { callSupervisorJson } from "@/lib/anthropic";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { ETIQUETAS_VEREDICTO } from "@/lib/etiquetas";
import { mapaAMarkdown } from "@/lib/mapa";
import { asArray } from "@/lib/safe-array";
import {
  ESQUEMA_SUPERVISOR,
  SUPERVISOR_SYSTEM,
  aplicarArreglos,
  supervisorUser,
  type Supervision,
} from "@/lib/supervisor";
import type { Explicacion, MapaDependencias, Veredicto } from "@/lib/types";

// Vercel Hobby permite 12 funciones como máximo, y cada valor distinto de maxDuration cuenta como otra. 300 ya
// lo usa step7, así que esta ruta no suma una función nueva.
export const maxDuration = 300;

/**
 * Supervisor del reporte (ver supervisor.ts): recibe el cuerpo del reporte ya armado y devuelve el cuerpo
 * corregido más la lista de arreglos aplicados y descartados. Si el supervisor falla o se niega a responder,
 * devuelve el reporte sin cambios y una nota: nunca bloquea el reporte.
 */
export async function POST(request: Request) {
  const body = (await request.json()) as {
    texto?: string;
    reporte?: string;
    mapa?: MapaDependencias | null;
    explicaciones?: Explicacion[];
    veredictos?: Veredicto[];
  };

  return crearRespuestaSse(request, "supervisor", async (enviar) => {
    const reporte = body.reporte ?? "";
    if (!reporte.trim() || !body.texto?.trim()) {
      enviar({ error: "Faltan el texto o el reporte a revisar." });
      return;
    }
    const veredictos = asArray(body.veredictos);
    const resultados = asArray(body.explicaciones).flatMap((e) => {
      const v = veredictos.find((x) => x.explicacionId === e.id);
      return v ? [{ id: e.id, resumen: e.resumen, etiqueta: ETIQUETAS_VEREDICTO[v.veredicto] }] : [];
    });

    let respuesta: { arreglos?: unknown } | null;
    try {
      respuesta = await callSupervisorJson<{ arreglos?: unknown }>({
        system: SUPERVISOR_SYSTEM,
        user: supervisorUser(body.texto, body.mapa ? mapaAMarkdown(body.mapa) : null, resultados, reporte),
        schema: ESQUEMA_SUPERVISOR as unknown as Record<string, unknown>,
      });
    } catch (error) {
      console.error("[supervisor]", error);
      const supervision: Supervision = {
        aplicados: [],
        descartados: [],
        nota: `El supervisor no pudo revisar el reporte: ${error instanceof Error ? error.message : "error desconocido"}`,
      };
      enviar({ reporte, supervision });
      return;
    }

    if (respuesta === null) {
      enviar({
        reporte,
        supervision: { aplicados: [], descartados: [], nota: "El supervisor no quiso revisar este reporte; quedó como estaba." },
      });
      return;
    }

    const arreglos = Array.isArray(respuesta.arreglos) ? respuesta.arreglos : [];
    const resultado = aplicarArreglos(reporte, arreglos, resultados);
    const supervision: Supervision = { aplicados: resultado.aplicados, descartados: resultado.descartados };
    enviar({ reporte: resultado.reporte, supervision });
  });
}
