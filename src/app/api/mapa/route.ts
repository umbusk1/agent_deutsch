import { callTool } from "@/lib/anthropic";
import { mapaDependenciasPrompt } from "@/lib/prompts-mapa";
import { normalizarMapa, type MapaBruto } from "@/lib/mapa";
import { crearRespuestaSse } from "@/lib/sse-stream";

// 120s: una sola llamada (con el reintento interno de callTool por marcador mal formado), con timeout propio
// de 55s — peor caso 2×55s = 110s, por debajo de este techo y de los 300s del plan Hobby con Fluid Compute.
export const maxDuration = 120;

// Mapa de dependencias: lectura aparte del texto entero, igual que Persuasión (step1b). Corre en paralelo con
// Persuasión y Variantes al entrar a "Test", y nunca alimenta el veredicto. Toda la lógica vive dentro del
// envoltorio SSE (ver el comentario de step1b/route.ts sobre las salidas tempranas).
export async function POST(request: Request) {
  return crearRespuestaSse(request, "mapa", async (enviar) => {
    const { texto } = (await request.json()) as { texto: string };
    if (!texto || !texto.trim()) {
      enviar({ error: "Falta el texto a mapear." });
      return;
    }

    const prompt = mapaDependenciasPrompt(texto);
    // strict:true para que "required" se cumpla de verdad (ver el TODO en anthropic.ts). effort "medium" como
    // los demás pasos que razonan sobre el texto entero; maxTokens 8192 porque un texto largo puede dar 15
    // afirmaciones con su cita, más la revisión y las sugerencias.
    const bruto = await callTool<MapaBruto>({
      ...prompt,
      strict: true,
      effort: "medium",
      maxTokens: 8192,
      timeoutMs: 55_000,
    });
    const mapa = normalizarMapa(bruto, texto);

    if (mapa.afirmaciones.length === 0) {
      enviar({ error: "No se pudo armar el mapa de dependencias de este texto." });
      return;
    }
    enviar({ mapa });
  });
}
