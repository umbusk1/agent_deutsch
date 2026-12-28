import { createHash } from "crypto";
import { Redis } from "@upstash/redis";
import { MODEL } from "./anthropic";
import { mapaDependenciasPrompt } from "./prompts-mapa";
import type { MapaDependencias } from "./types";

// Mapa guardado por texto (Sprint 4, dic 2026). El modelo no da el mismo mapa en cada corrida: corta el texto
// en afirmaciones de forma distinta y anota saltos distintos, y entonces el eslabón más débil cambia de una
// corrida a otra (prueba de "El Poder de Decir No", 14 dic). No se puede bajar la temperatura de este modelo.
// Por eso el primer mapa bueno de un texto se guarda, y los análisis siguientes del mismo texto lo reusan.
// Una versión mejorada del texto es otro texto, así que tiene su propio mapa.
//
// La clave junta tres cosas, para que un mapa viejo no se cuele cuando algo cambia:
//   - el texto, con los espacios y saltos de línea normalizados (copiar y pegar no cambia el mapa);
//   - las instrucciones del mapa (si se cambia el prompt o el esquema, se arma un mapa nuevo);
//   - el modelo.
// Si Redis falla, el mapa se arma como antes: guardar es una ayuda, nunca un punto de falla del análisis.

const VERSION_CLAVE = "v1";
// 180 días: lo bastante para volver a analizar un texto, sin que la base crezca sin fin.
const DURACION_SEGUNDOS = 180 * 24 * 60 * 60;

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

export function normalizarTextoParaMapa(texto: string): string {
  return texto
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((linea) => linea.replace(/[ \t ]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

let huellaInstrucciones: string | null = null;

function huellaDeInstrucciones(): string {
  if (!huellaInstrucciones) {
    // El prompt armado con un texto vacío deja solo las instrucciones y el esquema.
    const soloInstrucciones = JSON.stringify(mapaDependenciasPrompt(""));
    huellaInstrucciones = createHash("sha256").update(soloInstrucciones).digest("hex").slice(0, 16);
  }
  return huellaInstrucciones;
}

export function claveMapa(texto: string): string {
  const huellaTexto = createHash("sha256").update(normalizarTextoParaMapa(texto)).digest("hex");
  return `agente-deutsch:mapa:${VERSION_CLAVE}:${MODEL}:${huellaDeInstrucciones()}:${huellaTexto}`;
}

export async function leerMapaGuardado(texto: string): Promise<MapaDependencias | null> {
  try {
    const mapa = await getRedis().get<MapaDependencias>(claveMapa(texto));
    if (mapa && Array.isArray(mapa.afirmaciones) && mapa.afirmaciones.length > 0) return mapa;
    return null;
  } catch (e) {
    console.error("No se pudo leer el mapa guardado; se arma uno nuevo.", e);
    return null;
  }
}

export async function guardarMapa(texto: string, mapa: MapaDependencias): Promise<void> {
  try {
    // nx: si dos análisis del mismo texto corren a la vez, se queda el primero que llegó.
    await getRedis().set(claveMapa(texto), mapa, { ex: DURACION_SEGUNDOS, nx: true });
  } catch (e) {
    console.error("No se pudo guardar el mapa; el análisis sigue igual.", e);
  }
}
