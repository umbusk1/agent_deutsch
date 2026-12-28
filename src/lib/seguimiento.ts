import { Redis } from "@upstash/redis";
import type { Seguimiento } from "./seguimiento-tipos";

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

// Clave nueva y aditiva, una por análisis (igual que el borrador de taller.ts): nada de lo que ya existe se toca.
function seguimientoKey(analisisId: string): string {
  return `agente-deutsch:taller:seguimiento:${analisisId}`;
}

export async function obtenerSeguimiento(analisisId: string): Promise<Seguimiento> {
  const guardado = await getRedis().get<Seguimiento>(seguimientoKey(analisisId));
  return guardado ?? { rondas: [], resultados: {} };
}

export async function guardarSeguimiento(analisisId: string, seguimiento: Seguimiento): Promise<void> {
  await getRedis().set(seguimientoKey(analisisId), seguimiento);
}

/** Lo revisado de varios análisis en una sola lectura (para la Biblioteca). */
export async function obtenerSeguimientos(analisisIds: string[]): Promise<Map<string, Seguimiento>> {
  const res = new Map<string, Seguimiento>();
  if (analisisIds.length === 0) return res;
  const guardados = await getRedis().mget<(Seguimiento | null)[]>(...analisisIds.map(seguimientoKey));
  analisisIds.forEach((id, i) => {
    const g = guardados[i];
    if (g) res.set(id, g);
  });
  return res;
}

// Cuántas veces se evaluó cada tarjeta de un texto con «Evaluar el cambio» (dic 2026, regla de Moisés «5 x 5 x 5»:
// quien no es admin tiene 5 evaluaciones por tarjeta en cada texto). Se cuenta por texto (su raíz), en todas sus
// versiones. Clave nueva y aditiva.
export const MAX_EVALUACIONES_POR_TARJETA = 5;

function evaluacionesKey(raizId: string): string {
  return `agente-deutsch:taller:evaluaciones:${raizId}`;
}

export async function obtenerEvaluaciones(raizId: string): Promise<Record<string, number>> {
  const guardado = await getRedis().hgetall<Record<string, number | string>>(evaluacionesKey(raizId));
  const res: Record<string, number> = {};
  for (const [clave, valor] of Object.entries(guardado ?? {})) res[clave] = Number(valor) || 0;
  return res;
}

export async function sumarEvaluacion(raizId: string, clave: string): Promise<number> {
  return getRedis().hincrby(evaluacionesKey(raizId), clave, 1);
}
