import { NextResponse } from "next/server";
import { callTool } from "@/lib/anthropic";
import { obtenerAnalisis } from "@/lib/analisis";
import { findUser } from "@/lib/users";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { estaTextoDesbloqueado } from "@/lib/usage";
import { MAX_CARACTERES_BORRADOR } from "@/lib/taller";
import { guardarSeguimiento, obtenerSeguimiento } from "@/lib/seguimiento";
import { sugerenciasSchema, sugerenciasSystem, sugerenciasUser } from "@/lib/prompts-seguimiento";
import { MAX_OBSERVACIONES_POR_RONDA, type TarjetaSinSugerencia } from "@/lib/seguimiento-tipos";

// Sugerencias para las tarjetas de MejoraLab que el análisis dejó sin una (dic 2026). Una sola llamada al modelo, la
// primera vez que se abre MejoraLab con el texto; después quedan guardadas junto con la revisión de seguimiento.
// 300s es un valor que ya usan otras rutas (en Vercel Hobby cada valor distinto de maxDuration cuenta aparte).
export const maxDuration = 300;

const MAX_CAMPO = 4_000;

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.slice(0, MAX_CAMPO) : "";
}

function limpiarTarjetas(valor: unknown): TarjetaSinSugerencia[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const res: TarjetaSinSugerencia[] = [];
  for (const o of valor) {
    if (!o || typeof o !== "object") continue;
    const r = o as Record<string, unknown>;
    const clave = texto(r.clave).slice(0, 200);
    if (!clave || vistas.has(clave)) continue;
    vistas.add(clave);
    res.push({
      clave,
      titulo: texto(r.titulo),
      resumen: texto(r.resumen),
      porQue: texto(r.porQue),
      frase: texto(r.frase),
      parrafo: texto(r.parrafo),
    });
  }
  return res;
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const raw = request.headers.get("x-au-user");
  const user = raw ? findUser(decodeURIComponent(raw)) : undefined;
  if (!user) return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });
  const analisis = await obtenerAnalisis(id);
  if (!analisis) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
  if (analisis.usuario !== user.username) {
    return NextResponse.json({ error: "MejoraLab es solo para quien analizó este texto." }, { status: 403 });
  }

  const body = (await request.json().catch(() => null)) as { texto?: unknown; tarjetas?: unknown } | null;
  const textoActual = typeof body?.texto === "string" ? body.texto.slice(0, MAX_CARACTERES_BORRADOR) : "";
  const actual = await obtenerSeguimiento(id);
  const yaTiene = actual.sugerencias ?? {};
  const tarjetas = limpiarTarjetas(body?.tarjetas)
    .filter((t) => !yaTiene[t.clave])
    .slice(0, MAX_OBSERVACIONES_POR_RONDA);
  // Nada que pedir (ya las tiene todas): se devuelve lo guardado, sin llamar al modelo.
  if (tarjetas.length === 0 || !textoActual.trim()) return NextResponse.json({ sugerencias: yaTiene });
  // Quien no es admin solo gasta en un texto que ya usa MejoraLab esta semana: abrir la página no consume cupo.
  if (user.role !== "admin" && !(await estaTextoDesbloqueado(user.username, id))) {
    return NextResponse.json({ sugerencias: yaTiene });
  }

  return crearRespuestaSse(request, "sugerencias", async (enviar) => {
    const crudo = await callTool<{ sugerencias?: unknown }>({
      system: sugerenciasSystem,
      user: sugerenciasUser(textoActual, tarjetas),
      toolName: "registrar_sugerencias",
      toolDescription: "Registra una sugerencia concreta para cada observación de la lista.",
      inputSchema: sugerenciasSchema,
      strict: true,
      maxTokens: 6000,
      timeoutMs: 120_000,
      effort: "medium",
    });
    const validas = new Set(tarjetas.map((t) => t.clave));
    const nuevas: Record<string, string> = {};
    for (const r of Array.isArray(crudo.sugerencias) ? crudo.sugerencias : []) {
      if (!r || typeof r !== "object") continue;
      const { clave, sugerencia } = r as Record<string, unknown>;
      if (typeof clave !== "string" || !validas.has(clave)) continue;
      if (typeof sugerencia !== "string" || !sugerencia.trim()) continue;
      nuevas[clave] = sugerencia.trim().slice(0, 1_000);
    }
    // Se vuelve a leer justo antes de guardar, por si una revisión terminó mientras tanto.
    const fresco = await obtenerSeguimiento(id);
    fresco.sugerencias = { ...(fresco.sugerencias ?? {}), ...nuevas };
    await guardarSeguimiento(id, fresco);
    enviar({ sugerencias: fresco.sugerencias });
  });
}
