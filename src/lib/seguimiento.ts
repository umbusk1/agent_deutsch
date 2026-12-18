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
