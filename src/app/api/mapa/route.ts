import { callTool } from "@/lib/anthropic";
import { mapaDependenciasPrompt } from "@/lib/prompts-mapa";
import { corregirSugerencias, normalizarMapa, type MapaBruto } from "@/lib/mapa";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { guardarMapa, leerMapaGuardado } from "@/lib/mapa-guardado";

// 230s: una sola llamada (con el reintento interno de callTool por marcador mal formado), con timeout propio
// de 110s — peor caso 2×110s = 220s, por debajo de este techo y de los 300s del plan Hobby con Fluid Compute.
// OJO: 230 y no 240 a propósito. Vercel agrupa en una sola función las rutas con la misma configuración, y el
// plan Hobby admite 12 funciones por despliegue: un maxDuration nuevo (240) creó una función más y el despliegue
// de la vista previa falló (dic 2026). Al cambiar un maxDuration, usa uno de los valores que ya existen.
// Subido de 120s/55s (dic 2026): con los eslabones (una línea por flecha) la respuesta es más larga, y en la
// vista previa el mapa del texto del salario mínimo no llegó al reporte, lo más probable por el límite de 55s.
export const maxDuration = 230;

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

    // Si este mismo texto ya tiene un mapa guardado, se reusa (ver mapa-guardado.ts): así el mapa, y con él el
    // eslabón más débil y el anclaje de las explicaciones, sale igual en cada análisis del mismo texto.
    const guardado = await leerMapaGuardado(texto);
    if (guardado) {
      // corregirSugerencias otra vez: el mapa pudo guardarse antes de ese arreglo.
      enviar({ mapa: corregirSugerencias(guardado), reusado: true });
      return;
    }

    const prompt = mapaDependenciasPrompt(texto);
    // strict:true para que "required" se cumpla de verdad (ver el TODO en anthropic.ts). effort "medium" como
    // los demás pasos que razonan sobre el texto entero; maxTokens 12000 porque un texto largo puede dar 15
    // afirmaciones con su cita, una línea por flecha, más la revisión y las sugerencias.
    const bruto = await callTool<MapaBruto>({
      ...prompt,
      strict: true,
      effort: "medium",
      maxTokens: 12_000,
      timeoutMs: 110_000,
    });
    const mapa = normalizarMapa(bruto, texto);

    if (mapa.afirmaciones.length === 0) {
      enviar({ error: "No se pudo armar el mapa de dependencias de este texto." });
      return;
    }
    await guardarMapa(texto, mapa);
    enviar({ mapa });
  });
}
