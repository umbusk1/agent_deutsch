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
export type BorradorTaller = {
  texto: string;
  actualizadoEn: string;
  usuario: string;
  /** Dónde quedó cada frase marcada en este texto (dic 2026). Así una frase que el autor ya cambió se sigue
   * reconociendo al volver otro día, y se puede revisar si su observación quedó resuelta. */
  rangos?: Record<string, { inicio: number; fin: number }>;
};

// Clave nueva y aditiva: nada de lo que ya existe en Redis se toca.
function borradorKey(analisisId: string): string {
  return `agente-deutsch:taller:borrador:${analisisId}`;
}

/** Tope del borrador: muy por encima de un artículo de opinión, para que nadie llene Redis por error. */
export const MAX_CARACTERES_BORRADOR = 60_000;

export async function obtenerBorrador(analisisId: string): Promise<BorradorTaller | null> {
  return getRedis().get<BorradorTaller>(borradorKey(analisisId));
}

/** Deja solo rangos con forma válida y dentro del texto. */
export function limpiarRangos(valor: unknown, largo: number): Record<string, { inicio: number; fin: number }> {
  const res: Record<string, { inicio: number; fin: number }> = {};
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return res;
  let n = 0;
  for (const [clave, r] of Object.entries(valor as Record<string, unknown>)) {
    if (n >= 200 || clave.length > 200 || !r || typeof r !== "object") continue;
    const { inicio, fin } = r as { inicio?: unknown; fin?: unknown };
    if (!Number.isInteger(inicio) || !Number.isInteger(fin)) continue;
    const i = inicio as number;
    const f = fin as number;
    if (i < 0 || f < i || f > largo) continue;
    res[clave] = { inicio: i, fin: f };
    n++;
  }
  return res;
}

export async function guardarBorrador(
  analisisId: string,
  texto: string,
  usuario: string,
  rangos?: Record<string, { inicio: number; fin: number }>
): Promise<BorradorTaller> {
  const borrador: BorradorTaller = { texto, actualizadoEn: new Date().toISOString(), usuario, rangos };
  await getRedis().set(borradorKey(analisisId), borrador);
  return borrador;
}
