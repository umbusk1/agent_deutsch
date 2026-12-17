import { callTool } from "@/lib/anthropic";
import { afirmacionDeOrigen } from "@/lib/anclaje";
import { explicacionPrompt, type AfirmacionAncla } from "@/lib/prompts";
import { asArray } from "@/lib/safe-array";
import { crearRespuestaSse } from "@/lib/sse-stream";
import type { Explicacion, Descartada, Problema } from "@/lib/types";

// 220s (subido de 120, 2026-09-30): dato real de /api/step-timings, un solo intento tardó 40,8s en un
// artículo largo (2245 palabras) — 82% del timeoutMs por defecto de callTool (50s). timeoutMs se sube acá a
// 90s (~2,2x ese dato real, margen para un artículo más largo todavía) y maxDuration tiene que cubrir el
// peor caso con el reintento por marcador mal formado ya incluido: 2×90s = 180s. 220s deja margen y queda
// bien por debajo de los 300s documentados en el plan Hobby con Fluid Compute.
export const maxDuration = 220;

// Streaming (Server-Sent Events) en vez de una sola respuesta al final: confirmado en producción con un
// artículo largo real (40,8s de duración real en /api/step-timings) — "Failed to fetch" / ERR_CONNECTION_CLOSED
// en el navegador con un 200 limpio en los logs de Vercel, el mismo síntoma ya resuelto en step1/step7. El
// heartbeat de crearRespuestaSse mantiene la conexión viva durante la llamada larga.
//
// TODA la lógica, incluida la validación de entrada, vive DENTRO del envoltorio — ver el mismo comentario en
// step1b/route.ts para el motivo (confirmado en producción con step6: una salida temprana por fuera de
// crearRespuestaSse rompe callApiStream del cliente con un error engañoso).
export async function POST(request: Request) {
  return crearRespuestaSse(request, "step2", async (enviar) => {
    const { texto, problemas, afirmaciones } = (await request.json()) as {
      texto: string;
      problemas: Problema[];
      /** Afirmaciones del mapa de dependencias, si ya está listo (ver anclaje en explicacionPrompt). */
      afirmaciones?: AfirmacionAncla[];
    };
    if (!texto || !texto.trim()) {
      enviar({ error: "Falta el texto a analizar." });
      return;
    }
    if (!problemas?.length) {
      enviar({ error: "No hay problemas activos (¿se excluyeron todos en el paso anterior?)." });
      return;
    }

    const anclas = Array.isArray(afirmaciones)
      ? afirmaciones
          .filter((a) => typeof a?.id === "string" && typeof a?.enunciado === "string")
          .map((a) => ({ ...a, llega: a.llega === true, suelta: a.suelta === true }))
      : [];
    const sueltas = new Set(anclas.filter((a) => a.suelta).map((a) => a.id));
    const prompt = explicacionPrompt(texto, problemas, anclas);
    const result = await callTool<{
      candidatas: {
        problemaId: string;
        apoyos?: string[];
        cita: string;
        resumen: string;
        mecanismoGeneral: string;
        puente: { laguna: boolean; justificacion: string };
        imagenCentral?: { presente: boolean; imagen: string | null; connotacionAñadida: string | null };
        premisaValorOculta?: { presente: boolean; justificacion: string | null };
      }[];
      descartadas: Descartada[];
    }>({ ...prompt, effort: "medium", timeoutMs: 90_000 });

    // Anclaje al mapa: solo ids que existen, en el orden del mapa, sin repetir. Después, el orden de la lista
    // sigue al mapa (primero la que se apoya en la afirmación más temprana) y dos candidatas con los mismos apoyos
    // para el mismo problema cuentan como una sola. Así la numeración E1, E2... depende del mapa y no del orden
    // en que el modelo las escribió. Sin mapa, todo queda como antes.
    const ordenMapa = new Map(anclas.map((a, i) => [a.id, i]));
    const candidatas = asArray(result.candidatas)
      .filter(
        (c) =>
          c.cita?.trim() &&
          c.resumen?.trim() &&
          c.mecanismoGeneral?.trim() &&
          problemas.some((p) => p.id === c.problemaId)
      )
      .map((c, i) => ({
        c,
        i,
        apoyos: [...new Set(asArray(c.apoyos).filter((id) => ordenMapa.has(id)))].sort(
          (a, b) => ordenMapa.get(a)! - ordenMapa.get(b)!
        ),
      }));
    // Una explicación que se apoya solo en detalles sueltos del mapa no sostiene nada de lo que el texto quiere
    // explicar (dic 2026: en el banco de pruebas, el agente juzgó como explicación la comparación con dibujar o
    // jugar en clase, que el mapa marcaba suelta). Se mueve a descartadas en código, por si el modelo no lo hizo.
    const descartadasPorSueltas: Descartada[] = [];
    const vistas = new Set<string>();
    const ancladas = (anclas.length ? [...candidatas].sort((x, y) => primerApoyo(x.apoyos) - primerApoyo(y.apoyos) || x.i - y.i) : candidatas)
      .filter(({ c, apoyos }) => {
        // Una candidata puede nacer de un detalle suelto aunque el modelo le sume otra afirmación en "apoyos" o lo
        // deje vacío (dic 2026: la escena del ladrón, marcada suelta, volvió a juzgarse). Se reconoce comparando
        // su cita y su resumen con las afirmaciones del mapa: si la más parecida es suelta, va a descartadas.
        const origen = afirmacionDeOrigen(c, anclas);
        if (origen && sueltas.has(origen.id)) {
          descartadasPorSueltas.push({
            cita: c.cita.trim(),
            tipo: "detalle_suelto",
            motivo: `Nace de la afirmación ${origen.id.replace(/^A/i, "")} del mapa, un detalle que el resto del texto no usa para llegar a lo que quiere explicar.`,
          });
          return false;
        }
        if (apoyos.length === 0) return true;
        if (apoyos.every((id) => sueltas.has(id))) {
          const cuales = apoyos.map((id) => `la afirmación ${id.replace(/^A/i, "")}`).join(" y ");
          descartadasPorSueltas.push({
            cita: c.cita.trim(),
            tipo: "detalle_suelto",
            motivo: `Se apoya solo en ${cuales} del mapa, un detalle que el resto del texto no usa para llegar a lo que quiere explicar.`,
          });
          return false;
        }
        const clave = `${c.problemaId}|${apoyos.join(",")}`;
        if (vistas.has(clave)) {
          console.error(`[step2] candidata repetida descartada (mismo problema y mismos apoyos: ${clave}).`);
          return false;
        }
        vistas.add(clave);
        return true;
      });
    function primerApoyo(apoyos: string[]): number {
      return apoyos.length ? ordenMapa.get(apoyos[0])! : Number.MAX_SAFE_INTEGER;
    }

    const explicaciones: Explicacion[] = ancladas
      .map(({ c, apoyos }, i) => ({
        id: `E${i + 1}`,
        problemaId: c.problemaId,
        ...(anclas.length ? { apoyos } : {}),
        cita: c.cita.trim(),
        resumen: c.resumen.trim(),
        mecanismoGeneral: c.mecanismoGeneral.trim(),
        puente: {
          laguna: Boolean(c.puente?.laguna),
          justificacion: c.puente?.justificacion?.trim() ?? "",
        },
        // Sin strict:true, "required" no se aplica de verdad — si el modelo omite el campo, asumimos
        // "no presente" en vez de dejarlo sin marcar.
        imagenCentral: {
          presente: Boolean(c.imagenCentral?.presente),
          imagen: c.imagenCentral?.presente ? (c.imagenCentral?.imagen?.trim() ?? null) : null,
          connotacionAñadida: c.imagenCentral?.presente ? (c.imagenCentral?.connotacionAñadida?.trim() ?? null) : null,
        },
        premisaValorOculta: {
          presente: Boolean(c.premisaValorOculta?.presente),
          justificacion: c.premisaValorOculta?.presente ? (c.premisaValorOculta?.justificacion?.trim() ?? null) : null,
        },
      }));

    const descartadas = [
      ...asArray(result.descartadas).filter((d) => d.cita?.trim() && d.motivo?.trim()),
      ...descartadasPorSueltas,
    ];

    enviar({ explicaciones, descartadas });
  });
}
