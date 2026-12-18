import { NextResponse } from "next/server";
import { callTool } from "@/lib/anthropic";
import { obtenerAnalisis } from "@/lib/analisis";
import { findUser } from "@/lib/users";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { desbloquearTextoMejora, MEJORA_TEXTOS_LIMIT_SEMANAL } from "@/lib/usage";
import { MAX_CARACTERES_BORRADOR } from "@/lib/taller";
import { guardarSeguimiento, obtenerSeguimiento } from "@/lib/seguimiento";
import { seguimientoSchema, seguimientoSystem, seguimientoUser } from "@/lib/prompts-seguimiento";
import {
  MAX_OBSERVACIONES_POR_RONDA,
  type EstadoSeguimiento,
  type ObservacionParaRevisar,
  type ResultadoSeguimiento,
} from "@/lib/seguimiento-tipos";

// Una sola llamada al modelo (con a lo sumo un reintento por marcador mal formado, ver callTool). 300s es un valor
// que ya usan otras rutas: en Vercel Hobby cada valor distinto de maxDuration cuenta como una función más.
export const maxDuration = 300;

const ESTADOS: EstadoSeguimiento[] = ["resuelto", "a_medias", "pendiente"];
const MAX_CAMPO = 4_000;

function usuarioDe(request: Request) {
  const raw = request.headers.get("x-au-user");
  return raw ? findUser(decodeURIComponent(raw)) : undefined;
}

async function cargarYAutorizar(request: Request, id: string) {
  const user = usuarioDe(request);
  if (!user) return { error: NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 }) };
  const analisis = await obtenerAnalisis(id);
  if (!analisis) return { error: NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 }) };
  // Mismo permiso que el resto de MejoraLab: solo el autor, sin excepción para admin.
  if (analisis.usuario !== user.username) {
    return { error: NextResponse.json({ error: "MejoraLab es solo para quien analizó este texto." }, { status: 403 }) };
  }
  return { user, analisis };
}

function texto(valor: unknown): string {
  return typeof valor === "string" ? valor.slice(0, MAX_CAMPO) : "";
}

function limpiarObservaciones(valor: unknown): ObservacionParaRevisar[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const res: ObservacionParaRevisar[] = [];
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
      sugerencia: texto(r.sugerencia) || null,
      fraseOriginal: texto(r.fraseOriginal),
      parrafoOriginal: texto(r.parrafoOriginal),
      fraseActual: texto(r.fraseActual),
      parrafoActual: texto(r.parrafoActual),
    });
  }
  return res;
}

/** Lo ya revisado de este análisis. No llama al modelo. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const cargado = await cargarYAutorizar(request, id);
    if ("error" in cargado) return cargado.error;
    return NextResponse.json(await obtenerSeguimiento(id));
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al leer la revisión." },
      { status: 500 }
    );
  }
}

/**
 * Revisa si las observaciones que el autor cambió quedaron resueltas. Solo juzga esas: nunca agrega observaciones
 * nuevas. La página manda únicamente las que cambiaron desde la última revisión, así que volver a pulsar sin
 * cambiar nada no gasta.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const cargado = await cargarYAutorizar(request, id);
  if ("error" in cargado) return cargado.error;
  const { user } = cargado;

  const body = (await request.json().catch(() => null)) as { texto?: unknown; observaciones?: unknown } | null;
  const textoActual = typeof body?.texto === "string" ? body.texto : "";
  if (!textoActual.trim()) return NextResponse.json({ error: "El texto está vacío." }, { status: 400 });
  if (textoActual.length > MAX_CARACTERES_BORRADOR) {
    return NextResponse.json({ error: "El texto es demasiado largo para revisarlo." }, { status: 400 });
  }
  const observaciones = limpiarObservaciones(body?.observaciones);
  if (observaciones.length === 0) {
    return NextResponse.json({ error: "No hay cambios nuevos que revisar." }, { status: 400 });
  }
  if (observaciones.length > MAX_OBSERVACIONES_POR_RONDA) {
    return NextResponse.json(
      { error: `Son demasiadas observaciones para una sola revisión (más de ${MAX_OBSERVACIONES_POR_RONDA}).` },
      { status: 400 }
    );
  }

  // Mismo cupo que Mejora: un texto desbloqueado esta semana se puede revisar las veces que haga falta; los admin
  // no tocan el cupo.
  if (user.role !== "admin") {
    const { desbloqueado } = await desbloquearTextoMejora(user.username, id);
    if (!desbloqueado) {
      return NextResponse.json(
        { error: `Ya usaste MejoraLab con ${MEJORA_TEXTOS_LIMIT_SEMANAL} textos esta semana.` },
        { status: 429 }
      );
    }
  }

  return crearRespuestaSse(request, "seguimiento", async (enviar) => {
    const crudo = await callTool<{ resultados?: unknown }>({
      system: seguimientoSystem,
      user: seguimientoUser(textoActual, observaciones),
      toolName: "registrar_revision",
      toolDescription: "Registra, para cada observación de la lista, si el cambio del autor la resolvió.",
      inputSchema: seguimientoSchema,
      strict: true,
      maxTokens: 6000,
      timeoutMs: 120_000,
    });

    const porClave = new Map(observaciones.map((o) => [o.clave, o]));
    const ahora = new Date().toISOString();
    const nuevos: ResultadoSeguimiento[] = [];
    for (const r of Array.isArray(crudo.resultados) ? crudo.resultados : []) {
      if (!r || typeof r !== "object") continue;
      const { clave, estado, comentario } = r as Record<string, unknown>;
      const o = typeof clave === "string" ? porClave.get(clave) : undefined;
      if (!o || !ESTADOS.includes(estado as EstadoSeguimiento)) continue;
      porClave.delete(o.clave);
      nuevos.push({
        clave: o.clave,
        estado: estado as EstadoSeguimiento,
        comentario: typeof comentario === "string" ? comentario.trim() : "",
        parrafoRevisado: o.parrafoActual,
        fraseRevisada: o.fraseActual,
        revisadoEn: ahora,
      });
    }
    if (nuevos.length === 0) {
      throw new Error("La revisión no devolvió resultados válidos. No se guardó nada; intenta de nuevo.");
    }

    const seguimiento = await obtenerSeguimiento(id);
    for (const n of nuevos) seguimiento.resultados[n.clave] = n;
    seguimiento.rondas.push({ fecha: ahora, revisados: nuevos.length });
    await guardarSeguimiento(id, seguimiento);
    // Las que el modelo no devolvió quedan como "cambiadas, sin revisar" y se pueden mandar otra vez.
    enviar({ seguimiento, faltaron: [...porClave.keys()] });
  });
}
