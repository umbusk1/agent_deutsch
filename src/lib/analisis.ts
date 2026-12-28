import { randomUUID } from "crypto";
import { Redis } from "@upstash/redis";
import type {
  Problema,
  Explicacion,
  Veredicto,
  ProblemaNuevo,
  Relacion,
  Alcance,
  PasajePersuasivo,
  IdentificacionExplicacion,
  MapaDependencias,
} from "./types";
import type { ConsumoAnalisis } from "./consumo";
import type { Supervision } from "./supervisor";
import { findUser } from "./users";
import { obtenerMejoraSesionesExplicacion, obtenerMejoraSesionesPasaje } from "./mejora";
import { tieneCambioAplicado } from "./textoV2";
import { esMejorable } from "./mejora-limites";
import type { DatosVersionSeguimiento, Seguimiento } from "./seguimiento-tipos";
import { obtenerSeguimientos } from "./seguimiento";

let redis: Redis | null = null;

function getRedis(): Redis {
  if (!redis) {
    const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.UPSTASH_REDIS_REST_KV_REST_API_URL;
    const token =
      process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.UPSTASH_REDIS_REST_KV_REST_API_TOKEN;
    if (!url || !token) {
      throw new Error("No se encontraron las credenciales REST de Upstash Redis en las variables de entorno.");
    }
    redis = new Redis({ url, token });
  }
  return redis;
}

const INDEX_KEY = "agente-deutsch:analisis:index";

function analisisKey(id: string): string {
  return `agente-deutsch:analisis:${id}`;
}

export type AnalisisGuardado = {
  id: string;
  metaFecha: string;
  metaAutor: string;
  metaMedio: string;
  metaTitulo: string;
  usuario: string;
  reporte: string;
  tripletas: string;
  totalProblemas: number;
  problemasConExplicacion: number;
  creadoEn: string;
  /** Solo presentes si alguien editó la metadata después de guardar — sin historial, solo el último editor. */
  editadoPor?: string;
  editadoEn?: string;
  /**
   * Datos completos de la corrida, para poder regenerar el reporte (Paso 7) sin volver a correr todo el
   * análisis. Opcionales y ausentes en los registros guardados antes de este campo (ej. corridas de Ronda 2) —
   * cualquier lectura de estos campos debe asumir que pueden faltar, nunca que siempre están presentes. Se
   * guardan los tipos completos ya existentes (no una forma recortada a lo que step7 usa hoy) para no quedar
   * desincronizados si el consumo de estos datos cambia más adelante.
   */
  texto?: string;
  problemas?: Problema[];
  explicaciones?: Explicacion[];
  veredictos?: Veredicto[];
  problemasNuevos?: ProblemaNuevo[];
  relaciones?: Relacion[];
  alcances?: Alcance[];
  pasajesPersuasivos?: PasajePersuasivo[];
  /** Cuántos pasajes descartó step1b por no reconstruir su propia cita tras el reintento (ver
   * step1b/route.ts) — un rastro de auditoría, no un dato que la UI de Biblioteca use hoy. Opcional: ausente
   * en análisis guardados antes de este campo, y también en corridas donde simplemente no pasó nada. */
  pasajesDescartados?: number;
  /** Identificación (tipo/elementoFijo/ingredienteVariable/dominio) de cada explicación, calculada en
   * step3/route.ts y antes descartada después de construir el prompt de variantes — ver el comentario junto
   * a IdentificacionExplicacion en types.ts. Opcional y ausente en todo registro guardado antes de este
   * campo; no se retroalimenta a análisis viejos. */
  identificaciones?: IdentificacionExplicacion[];
  /** Mapa de dependencias (2026-11, ver MapaDependencias en types.ts). Opcional: ausente en todo análisis
   * guardado antes de este campo, y en corridas donde el mapa falló. */
  mapa?: MapaDependencias;
  /** Tokens y llamadas a Claude de cada paso corrido (2026-12, ver consumo.ts). Opcional: ausente en análisis
   * guardados antes de este campo. Lo suma el navegador, así que es una cifra informativa, no contable. */
  consumo?: ConsumoAnalisis;
  /** Arreglos que el supervisor aplicó al reporte (2026-12, ver supervisor.ts). Solo lo ve un admin: la ruta
   * GET /api/analisis/[id] lo quita para los demás. Ausente en análisis guardados antes de este campo. */
  supervision?: Supervision;
  /** Versiones (2026-10): solo presentes en análisis creados con "Editar y volver a analizar". La raíz es el
   * análisis original (versión 1, que NO tiene estos campos); versionNumero cuenta cronológicamente dentro de
   * la lista de su texto. Ausentes en todo análisis anterior — nada se migra. */
  versionRaizId?: string;
  versionNumero?: number;
  versionAnteriorId?: string;
  /** Solo en versiones creadas con «Revisar mis cambios» de MejoraLab (dic 2026): no son un análisis nuevo, sino
   * el texto corregido con el estado de cada observación de la lista fija. Los datos del análisis (explicaciones,
   * mapa...) son copia de la versión que sí se analizó completa, para que MejoraLab siga funcionando igual. */
  seguimiento?: DatosVersionSeguimiento;
};

export type AnalisisResumen = {
  id: string;
  metaFecha: string;
  metaAutor: string;
  metaMedio: string;
  metaTitulo: string;
  usuario: string;
  iniciales: string;
  totalProblemas: number;
  problemasConExplicacion: number;
  /** Explicaciones FacilDeVariar + pasajes AntiRacional de este análisis que todavía no tienen un intento de
   * Mejora aplicado — calculado en cada lectura de la lista (no en el guardado, a diferencia de 3P/3E) porque
   * depende de sesiones de Mejora que se crean después, potencialmente mucho después, de guardar el análisis.
   * No se muestra como número en Biblioteca por ahora, pero se mantiene calculado — ya está resuelto de camino
   * a hayAlgoMejorable, y es dato legítimo aunque la UI actual no lo use directamente. */
  totalMejorable: number;
  /** Atajo de totalMejorable > 0 — para el filtro `> 0` en Biblioteca sin repetirlo en cada sitio. */
  hayAlgoMejorable: boolean;
  /** Si al menos un hallazgo (explicación o pasaje) tiene un intento de Mejora aplicado — es decir, si TextoV2
   * existe para este análisis. Nunca se persiste aparte: se deriva de las mismas sesiones de Mejora que ya se
   * consultan para totalMejorable (ver ensamblarTextoV2/tieneCambioAplicado en textoV2.ts). */
  tieneTextoV2: boolean;
  creadoEn: string;
  editadoPor?: string;
  editadoEn?: string;
  /** Solo para versiones 2 en adelante (ver AnalisisGuardado.versionNumero). */
  versionNumero?: number;
  /** Solo en versiones de seguimiento: cuántas observaciones de la lista quedaron resueltas. */
  seguimiento?: { resueltas: number; total: number };
  /** Dónde está el reporte del análisis completo de esta fila («Reporte inicial»). En una versión de seguimiento es
   * el de la versión que sí se analizó completa; en las demás, el propio. */
  reporteId: string;
};

export function iniciales(nombreCompleto: string | undefined, fallback: string): string {
  const fuente = nombreCompleto?.trim() || fallback;
  const partes = fuente.split(/\s+/).filter(Boolean);
  const primera = partes[0]?.[0] ?? "";
  const ultima = partes.length > 1 ? partes[partes.length - 1][0] : "";
  return (primera + ultima).toUpperCase();
}

type GuardarAnalisisInput = {
  metaFecha: string;
  metaAutor: string;
  metaMedio: string;
  metaTitulo: string;
  usuario: string;
  reporte: string;
  tripletas: string;
  problemas: Problema[];
  explicaciones: Explicacion[];
  // Opcionales: el resto de los datos completos de la corrida (ver el comentario junto a estos mismos
  // campos en AnalisisGuardado). Si no vienen, el registro queda igual que antes de este cambio.
  texto?: string;
  veredictos?: Veredicto[];
  problemasNuevos?: ProblemaNuevo[];
  relaciones?: Relacion[];
  alcances?: Alcance[];
  pasajesPersuasivos?: PasajePersuasivo[];
  pasajesDescartados?: number;
  identificaciones?: IdentificacionExplicacion[];
  mapa?: MapaDependencias;
  consumo?: ConsumoAnalisis;
  supervision?: Supervision;
  versionRaizId?: string;
  versionNumero?: number;
  versionAnteriorId?: string;
};

/**
 * Guarda un análisis completo y devuelve su registro (incluyendo el id estable asignado).
 * La caracterización "3P/3E" se calcula aquí, una sola vez, no en cada lectura posterior.
 */
export async function guardarAnalisis(input: GuardarAnalisisInput): Promise<AnalisisGuardado> {
  const totalProblemas = input.problemas.length;
  const problemasConId = new Set(input.problemas.map((p) => p.id));
  const problemasConExplicacion = new Set(
    input.explicaciones.map((e) => e.problemaId).filter((id) => problemasConId.has(id))
  ).size;

  const registro: AnalisisGuardado = {
    id: randomUUID(),
    metaFecha: input.metaFecha.trim(),
    metaAutor: input.metaAutor.trim(),
    metaMedio: input.metaMedio.trim(),
    metaTitulo: input.metaTitulo.trim(),
    usuario: input.usuario,
    reporte: input.reporte,
    tripletas: input.tripletas,
    totalProblemas,
    problemasConExplicacion,
    creadoEn: new Date().toISOString(),
    ...(input.texto !== undefined ? { texto: input.texto } : {}),
    problemas: input.problemas,
    explicaciones: input.explicaciones,
    ...(input.veredictos !== undefined ? { veredictos: input.veredictos } : {}),
    ...(input.problemasNuevos !== undefined ? { problemasNuevos: input.problemasNuevos } : {}),
    ...(input.relaciones !== undefined ? { relaciones: input.relaciones } : {}),
    ...(input.alcances !== undefined ? { alcances: input.alcances } : {}),
    ...(input.pasajesPersuasivos !== undefined ? { pasajesPersuasivos: input.pasajesPersuasivos } : {}),
    ...(input.pasajesDescartados !== undefined ? { pasajesDescartados: input.pasajesDescartados } : {}),
    ...(input.identificaciones !== undefined ? { identificaciones: input.identificaciones } : {}),
    ...(input.mapa !== undefined ? { mapa: input.mapa } : {}),
    ...(input.consumo !== undefined ? { consumo: input.consumo } : {}),
    ...(input.supervision !== undefined ? { supervision: input.supervision } : {}),
    ...(input.versionRaizId !== undefined ? { versionRaizId: input.versionRaizId } : {}),
    ...(input.versionNumero !== undefined ? { versionNumero: input.versionNumero } : {}),
    ...(input.versionAnteriorId !== undefined ? { versionAnteriorId: input.versionAnteriorId } : {}),
  };

  await getRedis().set(analisisKey(registro.id), registro);
  // El acordeón de la Biblioteca agrupa por mes de PUBLICACIÓN (metaFecha), no por cuándo se corrió el
  // análisis — así que el índice ordena por esa fecha. metaFecha es un campo manual opcional y de texto
  // libre; si falta o no es una fecha reconocible, se usa creadoEn como respaldo para no perder el registro
  // del índice, pero quedará agrupado por la fecha de análisis en vez de la de publicación en ese caso.
  const fechaPublicacion = Date.parse(registro.metaFecha);
  const score = Number.isNaN(fechaPublicacion) ? Date.parse(registro.creadoEn) : fechaPublicacion;
  await getRedis().zadd(INDEX_KEY, { score, member: registro.id });

  return registro;
}

/** Lista para la Biblioteca: más reciente primero por fecha de PUBLICACIÓN (mismo criterio que el índice
 * de guardarAnalisis), sin los campos pesados (reporte/tripletas) que solo hacen falta al ver el detalle. */
/** Los análisis de la Biblioteca. Con `usuario`, solo los de esa persona (sesiones por usuario, dic 2026). */
export async function listarAnalisis(usuario?: string): Promise<AnalisisResumen[]> {
  const redis = getRedis();
  const ids = await redis.zrange<string[]>(INDEX_KEY, 0, -1, { rev: true });
  if (ids.length === 0) return [];

  const registros = await redis.mget<AnalisisGuardado[]>(...ids.map(analisisKey));
  const validos = registros.filter((r): r is AnalisisGuardado => r !== null);
  // Lo revisado después de guardar cada versión de seguimiento (con «Evaluar el cambio»), para que la Biblioteca
  // muestre cuántas están resueltas hoy y no solo al guardarse.
  const porId = new Map(validos.map((r) => [r.id, r]));
  const visibles = usuario === undefined ? validos : validos.filter((r) => r.usuario === usuario);
  const revisados = await obtenerSeguimientos(visibles.filter((r) => r.seguimiento).map((r) => r.id));

  return Promise.all(
    visibles.map(async (r) => {
      const fragilIds = (r.veredictos ?? [])
        .filter((v) => esMejorable(v.veredicto))
        .map((v) => v.explicacionId);
      // Mixto cuenta como mejorable igual que AntiRacional (ver el mismo filtro en mejora/route.ts) — el
      // nombre de la variable se quedó igual por historia, pero ya no es literalmente "los que cierran el
      // argumento", sino "los que tienen algo mejorable en su mecanismo".
      const cierranArgumentoIds = (r.pasajesPersuasivos ?? [])
        .filter((p) => p.mecanismo === "AntiRacional" || p.mecanismo === "Mixto")
        .map((p) => p.id);

      // Solo las explicaciones Frágiles / pasajes que cierran el argumento pueden tener alguna vez una sesión
      // de Mejora (las rutas de evaluar rechazan cualquier otro veredicto/mecanismo), así que consultar solo
      // estos IDs ya cubre TODAS las sesiones posibles de este análisis — no hace falta una consulta aparte
      // para tieneTextoV2. La consulta de pasajes es nueva y distinta de la de explicaciones (viven bajo
      // claves separadas) — no es una duplicación de la misma consulta, es una consulta legítima adicional
      // por el nuevo origen de datos, hecha en un solo mget batched igual que la de explicaciones.
      let totalMejorable = 0;
      let tieneTextoV2 = false;
      if (fragilIds.length > 0) {
        const sesiones = await obtenerMejoraSesionesExplicacion(r.id, fragilIds);
        totalMejorable += fragilIds.filter((id) => !sesiones.get(id)?.aplicadoIntentoId).length;
        tieneTextoV2 ||= tieneCambioAplicado(sesiones.values());
      }
      if (cierranArgumentoIds.length > 0) {
        const sesionesPasaje = await obtenerMejoraSesionesPasaje(r.id, cierranArgumentoIds);
        totalMejorable += cierranArgumentoIds.filter((id) => !sesionesPasaje.get(id)?.aplicadoIntentoId).length;
        tieneTextoV2 ||= tieneCambioAplicado(sesionesPasaje.values());
      }

      return {
        id: r.id,
        metaFecha: r.metaFecha,
        metaAutor: r.metaAutor,
        metaMedio: r.metaMedio,
        metaTitulo: r.metaTitulo,
        usuario: r.usuario,
        iniciales: iniciales(findUser(r.usuario)?.fullName, r.usuario),
        totalProblemas: r.totalProblemas,
        problemasConExplicacion: r.problemasConExplicacion,
        totalMejorable,
        hayAlgoMejorable: totalMejorable > 0,
        tieneTextoV2,
        creadoEn: r.creadoEn,
        editadoPor: r.editadoPor,
        editadoEn: r.editadoEn,
        reporteId: r.seguimiento?.baseId ?? r.id,
        ...(r.versionNumero !== undefined ? { versionNumero: r.versionNumero } : {}),
        ...(r.seguimiento
          ? {
              seguimiento: {
                resueltas: resueltasHoy(r, porId, revisados.get(r.id)),
                total: r.seguimiento.observaciones.length,
              },
            }
          : {}),
      };
    })
  );
}

/**
 * Cuántas observaciones de una versión de seguimiento están resueltas hoy, con el mismo criterio que MejoraLab: lo que
 * quedó resuelto al guardar la versión, lo que se resolvió después en esa versión, y lo resuelto en cualquier versión
 * anterior del mismo texto (salvo que después se haya pedido evaluarlo de nuevo y ya no saliera resuelto).
 */
function resueltasHoy(
  r: AnalisisGuardado,
  porId: Map<string, AnalisisGuardado>,
  revisado: Seguimiento | undefined
): number {
  const claves = new Set((r.seguimiento?.observaciones ?? []).map((o) => o.clave));
  const resueltas = new Set<string>();
  const forzadas = new Set<string>();
  for (const [clave, res] of Object.entries(revisado?.resultados ?? {})) {
    if (!claves.has(clave)) continue;
    if (res.estado === "resuelto") resueltas.add(clave);
    else if (res.forzado) forzadas.add(clave);
  }
  let actual: AnalisisGuardado | undefined = r;
  const vistos = new Set<string>();
  while (actual && !vistos.has(actual.id) && vistos.size < 100) {
    vistos.add(actual.id);
    for (const o of actual.seguimiento?.observaciones ?? []) {
      if (o.estado === "resuelto" && claves.has(o.clave) && !forzadas.has(o.clave)) resueltas.add(o.clave);
    }
    actual = actual.versionAnteriorId ? porId.get(actual.versionAnteriorId) : undefined;
  }
  return resueltas.size;
}

/** Guarda una versión de seguimiento ya armada (ver la ruta de seguimiento de MejoraLab) y la pone en el índice
 * de la Biblioteca, con el mismo criterio de orden que guardarAnalisis. */
export async function guardarVersionSeguimiento(registro: AnalisisGuardado): Promise<void> {
  await getRedis().set(analisisKey(registro.id), registro);
  const fechaPublicacion = Date.parse(registro.metaFecha);
  const score = Number.isNaN(fechaPublicacion) ? Date.parse(registro.creadoEn) : fechaPublicacion;
  await getRedis().zadd(INDEX_KEY, { score, member: registro.id });
}

export async function obtenerAnalisis(id: string): Promise<AnalisisGuardado | null> {
  return getRedis().get<AnalisisGuardado>(analisisKey(id));
}

export async function eliminarAnalisis(id: string): Promise<void> {
  await getRedis().del(analisisKey(id));
  await getRedis().zrem(INDEX_KEY, id);
}

type ActualizarAnalisisInput = {
  metaFecha: string;
  metaAutor: string;
  metaMedio: string;
  metaTitulo: string;
};

/**
 * Edita metadata de un análisis ya guardado (no el reporte ni las explicaciones). Si metaFecha cambia, el
 * índice se reordena automáticamente: zadd con el mismo member actualiza su score en vez de duplicarlo, así
 * que el acordeón de Biblioteca reubica el análisis en su nuevo grupo de mes sin ningún paso adicional.
 */
export async function actualizarAnalisis(
  id: string,
  input: ActualizarAnalisisInput,
  editadoPor: string
): Promise<AnalisisGuardado | null> {
  const existente = await obtenerAnalisis(id);
  if (!existente) return null;

  const registro: AnalisisGuardado = {
    ...existente,
    metaFecha: input.metaFecha.trim(),
    metaAutor: input.metaAutor.trim(),
    metaMedio: input.metaMedio.trim(),
    metaTitulo: input.metaTitulo.trim(),
    editadoPor,
    editadoEn: new Date().toISOString(),
  };

  await getRedis().set(analisisKey(id), registro);

  const fechaPublicacion = Date.parse(registro.metaFecha);
  const score = Number.isNaN(fechaPublicacion) ? Date.parse(registro.creadoEn) : fechaPublicacion;
  await getRedis().zadd(INDEX_KEY, { score, member: id });

  return registro;
}
