import { AsyncLocalStorage } from "node:async_hooks";
import type Anthropic from "@anthropic-ai/sdk";
import { consumoVacio, type Consumo } from "./consumo";

/**
 * Medición de tokens por paso, solo en el servidor. Cada ruta que responde por SSE (ver sse-stream.ts) corre su
 * trabajo dentro de `medirConsumo`; toda llamada a Claude hecha adentro (callTool, callFreeform, también las que
 * corren en paralelo o reintentan) suma su `usage` al mismo acumulador sin tener que pasarlo a mano por cada
 * función. Fuera de una medición (otras rutas), anotarUso no hace nada.
 */
const almacen = new AsyncLocalStorage<Consumo>();

export function medirConsumo<T>(acumulador: Consumo, fn: () => Promise<T>): Promise<T> {
  return almacen.run(acumulador, fn);
}

/** El consumo que se va sumando en la medición en curso (o null fuera de una). Copia, para guardarla. */
export function consumoEnCurso(): Consumo | null {
  const acc = almacen.getStore();
  return acc ? { ...acc } : null;
}

export function nuevoAcumulador(): Consumo {
  return consumoVacio();
}

export function anotarUso(usage: Anthropic.Usage | undefined | null): void {
  const acc = almacen.getStore();
  if (!acc || !usage) return;
  acc.llamadas += 1;
  acc.entrada += usage.input_tokens ?? 0;
  acc.salida += usage.output_tokens ?? 0;
  acc.cacheEscritura += usage.cache_creation_input_tokens ?? 0;
  acc.cacheLectura += usage.cache_read_input_tokens ?? 0;
}
