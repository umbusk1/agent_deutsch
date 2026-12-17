import { Redis } from "@upstash/redis";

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

/** Borrador del Taller de mejora (Sprint 5, dic 2026): el texto que el autor va corrigiendo sobre un análisis,
 * antes de pedir que se analice como versión nueva. Guardarlo no llama al modelo. Uno por análisis: cada versión
 * tiene su propio Taller y su propio borrador. */
export type BorradorTaller = { texto: string; actualizadoEn: string; usuario: string };

// Clave nueva y aditiva: nada de lo que ya existe en Redis se toca.
function borradorKey(analisisId: string): string {
  return `agente-deutsch:taller:borrador:${analisisId}`;
}

/** Tope del borrador: muy por encima de un artículo de opinión, para que nadie llene Redis por error. */
export const MAX_CARACTERES_BORRADOR = 60_000;

export async function obtenerBorrador(analisisId: string): Promise<BorradorTaller | null> {
  return getRedis().get<BorradorTaller>(borradorKey(analisisId));
}

export async function guardarBorrador(analisisId: string, texto: string, usuario: string): Promise<BorradorTaller> {
  const borrador: BorradorTaller = { texto, actualizadoEn: new Date().toISOString(), usuario };
  await getRedis().set(borradorKey(analisisId), borrador);
  return borrador;
}
