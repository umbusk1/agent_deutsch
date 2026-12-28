import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { callTool } from "@/lib/anthropic";
import { guardarVersionSeguimiento, obtenerAnalisis, type AnalisisGuardado } from "@/lib/analisis";
import { registrarVersion, resolverVersionNueva } from "@/lib/versiones";
import { limpiarRangos } from "@/lib/taller";
import { findUser } from "@/lib/users";
import { crearRespuestaSse } from "@/lib/sse-stream";
import { consumoEnCurso } from "@/lib/consumo-servidor";
import { desbloquearTextoMejora, MEJORA_TEXTOS_LIMIT_SEMANAL } from "@/lib/usage";
import { MAX_CARACTERES_BORRADOR } from "@/lib/taller";
import {
  guardarSeguimiento,
  MAX_EVALUACIONES_POR_TARJETA,
  obtenerEvaluaciones,
  obtenerSeguimiento,
  sumarEvaluacion,
} from "@/lib/seguimiento";
import { seguimientoSchema, seguimientoSystem, seguimientoUser } from "@/lib/prompts-seguimiento";
import {
  MAX_OBSERVACIONES_POR_RONDA,
  reporteDeSeguimiento,
  type EstadoEnVersion,
  type ObservacionDeVersion,
  type EstadoSeguimiento,
  type ObservacionParaRevisar,
  type ResultadoSeguimiento,
  type Seguimiento,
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
      // Tres párrafos pueden pasar del tope de un campo; se guarda entera para compararla después tal cual.
      zonaActual: typeof r.zonaActual === "string" && r.zonaActual ? r.zonaActual.slice(0, 3 * MAX_CAMPO) : undefined,
      estadoAnterior: ESTADOS.includes(r.estadoAnterior as EstadoSeguimiento)
        ? (r.estadoAnterior as EstadoSeguimiento)
        : null,
      comentarioAnterior: texto(r.comentarioAnterior),
      forzado: r.forzado === true,
    });
  }
  return res;
}

const ESTADOS_VERSION: (EstadoEnVersion | "por_revisar")[] = ["resuelto", "a_medias", "pendiente", "sin_cambios", "por_revisar"];

type FilaLista = Omit<ObservacionDeVersion, "estado" | "revisadaAhora"> & { estado: EstadoEnVersion | "por_revisar" };

/** La lista completa de observaciones tal como la ve la página, para guardarla en la versión nueva. */
function limpiarLista(valor: unknown): FilaLista[] {
  if (!Array.isArray(valor)) return [];
  const vistas = new Set<string>();
  const res: FilaLista[] = [];
  for (const o of valor.slice(0, 200)) {
    if (!o || typeof o !== "object") continue;
    const r = o as Record<string, unknown>;
    const clave = texto(r.clave).slice(0, 200);
    if (!clave || vistas.has(clave)) continue;
    vistas.add(clave);
    const estado = ESTADOS_VERSION.includes(r.estado as EstadoEnVersion) ? (r.estado as FilaLista["estado"]) : "sin_cambios";
    res.push({
      clave,
      titulo: texto(r.titulo),
      resumen: texto(r.resumen),
      sugerencia: texto(r.sugerencia) || null,
      fraseOriginal: texto(r.fraseOriginal),
      fraseActual: texto(r.fraseActual),
      estado,
      comentario: texto(r.comentario),
      ejemplo: texto(r.ejemplo),
    });
  }
  return res;
}

function limpiarOriginales(valor: unknown): Record<string, { frase: string; parrafo: string }> {
  const res: Record<string, { frase: string; parrafo: string }> = {};
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return res;
  for (const [clave, v] of Object.entries(valor as Record<string, unknown>).slice(0, 200)) {
    if (!v || typeof v !== "object") continue;
    const { frase, parrafo } = v as Record<string, unknown>;
    res[clave.slice(0, 200)] = { frase: texto(frase), parrafo: texto(parrafo) };
  }
  return res;
}

/**
 * Candado hacia atrás (dic 2026, pedido de Moisés): si un punto quedó «Resuelto» en esta versión o en cualquiera de
 * las anteriores del mismo texto, cuenta como resuelto, salvo que después el autor haya pedido a propósito volver a
 * revisarlo. Antes del candado, una revisión podía quitarle el «Resuelto» a un punto solo porque se tocó su párrafo.
 */
async function conHistorial(analisis: AnalisisGuardado, seguimiento: Seguimiento): Promise<Seguimiento> {
  const resultados = { ...seguimiento.resultados };
  let actual: AnalisisGuardado | null = analisis;
  const vistos = new Set<string>();
  while (actual && !vistos.has(actual.id) && vistos.size < 100) {
    vistos.add(actual.id);
    for (const o of actual.seguimiento?.observaciones ?? []) {
      if (o.estado !== "resuelto") continue;
      const hoy = resultados[o.clave];
      if (hoy?.estado === "resuelto" || hoy?.forzado) continue;
      resultados[o.clave] = {
        clave: o.clave,
        estado: "resuelto",
        comentario: o.comentario,
        parrafoRevisado: "",
        fraseRevisada: o.fraseActual,
        recuperado: true,
        revisadoEn: actual.seguimiento?.fecha ?? actual.creadoEn,
      };
    }
    actual = actual.versionAnteriorId ? await obtenerAnalisis(actual.versionAnteriorId) : null;
  }
  return { ...seguimiento, resultados };
}

/** Una llamada al modelo para las observaciones dadas. Devuelve los resultados válidos y las que no volvieron. */
async function pedirRevision(textoActual: string, observaciones: ObservacionParaRevisar[], ahora: string) {
  const porClave = new Map(observaciones.map((o) => [o.clave, o]));
  const nuevos: ResultadoSeguimiento[] = [];
  if (observaciones.length === 0) return { nuevos, porClave };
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
  for (const r of Array.isArray(crudo.resultados) ? crudo.resultados : []) {
    if (!r || typeof r !== "object") continue;
    const { clave, estado, comentario, ejemplo } = r as Record<string, unknown>;
    const o = typeof clave === "string" ? porClave.get(clave) : undefined;
    if (!o || !ESTADOS.includes(estado as EstadoSeguimiento)) continue;
    porClave.delete(o.clave);
    nuevos.push({
      clave: o.clave,
      estado: estado as EstadoSeguimiento,
      comentario: typeof comentario === "string" ? comentario.trim() : "",
      ejemplo: estado !== "resuelto" && typeof ejemplo === "string" ? ejemplo.trim() : "",
      parrafoRevisado: o.parrafoActual,
      fraseRevisada: o.fraseActual,
      ...(o.zonaActual ? { zonaRevisada: o.zonaActual } : {}),
      ...(o.forzado ? { forzado: true } : {}),
      revisadoEn: ahora,
    });
  }
  if (nuevos.length === 0) {
    throw new Error("La revisión no devolvió resultados válidos. No se guardó nada; intenta de nuevo.");
  }
  return { nuevos, porClave };
}

/** Lo ya revisado de este análisis. No llama al modelo. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const cargado = await cargarYAutorizar(request, id);
    if ("error" in cargado) return cargado.error;
    const seguimiento = await conHistorial(cargado.analisis, await obtenerSeguimiento(id));
    // Cuántas veces se evaluó cada tarjeta de este texto, y el tope (sin tope para un admin).
    const raizId = cargado.analisis.versionRaizId ?? cargado.analisis.id;
    const evaluaciones = await obtenerEvaluaciones(raizId);
    const limiteEvaluaciones = cargado.user.role === "admin" ? null : MAX_EVALUACIONES_POR_TARJETA;
    return NextResponse.json({ ...seguimiento, evaluaciones, limiteEvaluaciones });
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

  const body = (await request.json().catch(() => null)) as {
    texto?: unknown;
    observaciones?: unknown;
    lista?: unknown;
    originales?: unknown;
    rangos?: unknown;
    soloUna?: unknown;
  } | null;
  const textoActual = typeof body?.texto === "string" ? body.texto : "";
  if (!textoActual.trim()) return NextResponse.json({ error: "El texto está vacío." }, { status: 400 });
  if (textoActual.length > MAX_CARACTERES_BORRADOR) {
    return NextResponse.json({ error: "El texto es demasiado largo para revisarlo." }, { status: 400 });
  }
  const observaciones = limpiarObservaciones(body?.observaciones);
  if (observaciones.length > MAX_OBSERVACIONES_POR_RONDA) {
    return NextResponse.json(
      { error: `Son demasiadas observaciones para una sola revisión (más de ${MAX_OBSERVACIONES_POR_RONDA}).` },
      { status: 400 }
    );
  }

  // «Evaluar el cambio» / «Evaluarla de nuevo» (dic 2026): evalúa UNA tarjeta enseguida, sin crear
  // versión nueva. El resultado queda guardado en esta misma versión.
  if (body?.soloUna === true) {
    if (observaciones.length !== 1) {
      return NextResponse.json({ error: "Falta la tarjeta que hay que revisar." }, { status: 400 });
    }
    // Regla «5 x 5 x 5» (dic 2026): quien no es admin tiene 5 evaluaciones por tarjeta en cada texto.
    const raizId = cargado.analisis.versionRaizId ?? cargado.analisis.id;
    const clave = observaciones[0].clave;
    if (user.role !== "admin") {
      const usadas = (await obtenerEvaluaciones(raizId))[clave] ?? 0;
      if (usadas >= MAX_EVALUACIONES_POR_TARJETA) {
        return NextResponse.json(
          {
            error: `Ya usaste las ${MAX_EVALUACIONES_POR_TARJETA} evaluaciones de esta tarjeta en este texto. Puedes seguir corrigiendo y usar «Revisar mis cambios».`,
          },
          { status: 429 }
        );
      }
    }
    if (user.role !== "admin") {
      const { desbloqueado } = await desbloquearTextoMejora(user.username, id);
      if (!desbloqueado) {
        return NextResponse.json(
          { error: `Ya usaste MejoraLab con ${MEJORA_TEXTOS_LIMIT_SEMANAL} textos esta semana.` },
          { status: 429 }
        );
      }
    }
    return crearRespuestaSse(request, "seguimiento-una", async (enviar) => {
      const ahora = new Date().toISOString();
      const { nuevos } = await pedirRevision(textoActual, observaciones, ahora);
      const seguimiento = await conHistorial(cargado.analisis, await obtenerSeguimiento(id));
      for (const n of nuevos) seguimiento.resultados[n.clave] = n;
      seguimiento.rondas.push({ fecha: ahora, revisados: nuevos.length });
      await guardarSeguimiento(id, seguimiento);
      // Se cuenta solo una evaluación que sí devolvió resultado.
      await sumarEvaluacion(raizId, clave);
      const evaluaciones = await obtenerEvaluaciones(raizId);
      enviar({ seguimiento: { ...seguimiento, evaluaciones } });
    });
  }

  // Cada revisión deja una versión nueva del texto en la Biblioteca: mismas reglas que una versión analizada
  // completa (solo el autor, tope de versiones salvo para admin). Se comprueba antes de gastar nada.
  const resolucion = await resolverVersionNueva(id, user.username, user.role === "admin");
  if (!resolucion.ok) return NextResponse.json({ error: resolucion.error }, { status: resolucion.status });
  const { anterior, raizId, numero } = resolucion;
  const lista = limpiarLista(body?.lista);
  const originales = limpiarOriginales(body?.originales);
  const rangos = limpiarRangos(body?.rangos, textoActual.length);
  // Sin observaciones nuevas que revisar (todo lo que cambiaste ya se revisó antes), se guarda la versión igual,
  // sin llamar al modelo.
  if (observaciones.length === 0 && lista.length === 0) {
    return NextResponse.json({ error: "No hay nada que guardar." }, { status: 400 });
  }
  if (textoActual === anterior.texto) {
    return NextResponse.json({ error: "El texto es igual al de esta versión: no hay versión nueva que guardar." }, { status: 400 });
  }

  // Mismo cupo que Mejora: un texto desbloqueado esta semana se puede revisar las veces que haga falta; los admin
  // no tocan el cupo.
  if (user.role !== "admin" && observaciones.length > 0) {
    const { desbloqueado } = await desbloquearTextoMejora(user.username, id);
    if (!desbloqueado) {
      return NextResponse.json(
        { error: `Ya usaste MejoraLab con ${MEJORA_TEXTOS_LIMIT_SEMANAL} textos esta semana.` },
        { status: 429 }
      );
    }
  }

  return crearRespuestaSse(request, "seguimiento", async (enviar) => {
    const ahora = new Date().toISOString();
    const { nuevos, porClave } = await pedirRevision(textoActual, observaciones, ahora);

    const seguimiento = await conHistorial(anterior, await obtenerSeguimiento(id));
    for (const n of nuevos) seguimiento.resultados[n.clave] = n;
    if (nuevos.length > 0) seguimiento.rondas.push({ fecha: ahora, revisados: nuevos.length });

    // La lista de la versión nueva: cada observación con su estado. Las revisadas ahora toman el resultado nuevo;
    // las que el modelo no devolvió quedan pendientes y se pueden volver a revisar desde la versión nueva.
    const porClaveNuevo = new Map(nuevos.map((n) => [n.clave, n]));
    const observacionesVersion: ObservacionDeVersion[] = lista.map((f) => {
      const n = porClaveNuevo.get(f.clave);
      if (n) return { ...f, estado: n.estado, comentario: n.comentario, ejemplo: n.ejemplo, revisadaAhora: true };
      if (f.estado === "por_revisar") {
        return {
          ...f,
          estado: "pendiente",
          comentario: "No alcancé a revisarla esta vez; puedes volver a pulsar «Revisar mis cambios».",
          revisadaAhora: false,
        };
      }
      return { ...f, estado: f.estado, revisadaAhora: false };
    });

    // Copia del análisis de antes, sin lo que es propio de esa corrida (costo, supervisor, ediciones).
    const segAnterior = anterior.seguimiento;
    const datosDelAnalisis: Partial<AnalisisGuardado> = { ...anterior };
    for (const campo of ["consumo", "supervision", "editadoPor", "editadoEn", "seguimiento"] as const) {
      delete datosDelAnalisis[campo];
    }
    const version: AnalisisGuardado = {
      ...(datosDelAnalisis as AnalisisGuardado),
      id: randomUUID(),
      creadoEn: ahora,
      texto: textoActual,
      reporte: reporteDeSeguimiento(numero, observacionesVersion),
      tripletas: "",
      ...(consumoEnCurso() ? { consumo: { pasos: [{ paso: "seguimiento", ...consumoEnCurso()! }] } } : {}),
      versionRaizId: raizId,
      versionNumero: numero,
      versionAnteriorId: anterior.id,
      seguimiento: {
        baseId: segAnterior?.baseId ?? anterior.id,
        fecha: ahora,
        observaciones: observacionesVersion,
        originales,
        rangos,
      },
    };
    await guardarVersionSeguimiento(version);
    await registrarVersion(raizId, version.id);
    // La versión nueva arranca con todo lo ya revisado, así MejoraLab muestra los mismos estados ahí. Lo guardado en
    // la versión de antes no se toca: así cada versión conserva sus propios resultados.
    await guardarSeguimiento(version.id, seguimiento);
    enviar({ seguimiento, faltaron: [...porClave.keys()], versionId: version.id, versionNumero: numero });
  });
}
