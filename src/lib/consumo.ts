/**
 * Consumo de la API de Claude (tokens y costo estimado). Archivo sin dependencias de servidor: lo usan tanto
 * las rutas (que miden cada paso, ver consumo-servidor.ts) como las páginas (que suman los pasos de un análisis
 * y muestran el total).
 *
 * El costo es una ESTIMACIÓN hecha con los precios de lista de abajo: si Anthropic cambia sus precios o el
 * modelo cambia (MODEL en anthropic.ts), hay que actualizar estos números. La cifra exacta está siempre en la
 * consola de Anthropic; esta sirve para comparar análisis entre sí y tener un orden de magnitud.
 */

/** Precios de lista de Claude Sonnet 5.6 (los mismos que Sonnet 5), en dólares por millón de tokens (diciembre 2026). */
export const PRECIOS_USD_POR_MILLON = {
  entrada: 2,
  salida: 10,
  // Escribir en caché (5 minutos) cuesta 1,25 veces la entrada; leer de caché, una décima parte.
  cacheEscritura: 2.5,
  cacheLectura: 0.2,
} as const;

/** Precios de lista de Claude Opus 5.5, que usa solo el supervisor del reporte (ver supervisor.ts). */
export const PRECIOS_SUPERVISOR_USD_POR_MILLON = {
  entrada: 4,
  salida: 20,
  cacheEscritura: 5,
  cacheLectura: 0.2,
} as const;

/** Nombre del paso del supervisor, tal como lo anota su ruta (ver crearRespuestaSse). */
export const PASO_SUPERVISOR = "supervisor";

type Precios = { entrada: number; salida: number; cacheEscritura: number; cacheLectura: number };

export type Consumo = {
  /** Llamadas a Claude hechas (un reintento cuenta como otra llamada, porque se cobra igual). */
  llamadas: number;
  /** Tokens de entrada sin caché. */
  entrada: number;
  salida: number;
  cacheEscritura: number;
  cacheLectura: number;
};

/** Consumo de un paso del análisis, tal como lo devuelve su ruta. */
export type ConsumoPaso = Consumo & { paso: string };

/** Lo que se guarda con cada análisis: cada paso corrido (incluidas las repeticiones, que también se pagan). */
export type ConsumoAnalisis = {
  pasos: ConsumoPaso[];
};

export function consumoVacio(): Consumo {
  return { llamadas: 0, entrada: 0, salida: 0, cacheEscritura: 0, cacheLectura: 0 };
}

export function sumarConsumos(lista: Consumo[]): Consumo {
  return lista.reduce<Consumo>(
    (acc, c) => ({
      llamadas: acc.llamadas + c.llamadas,
      entrada: acc.entrada + c.entrada,
      salida: acc.salida + c.salida,
      cacheEscritura: acc.cacheEscritura + c.cacheEscritura,
      cacheLectura: acc.cacheLectura + c.cacheLectura,
    }),
    consumoVacio()
  );
}

export function costoEstimadoUsd(c: Consumo, p: Precios = PRECIOS_USD_POR_MILLON): number {
  return (
    (c.entrada * p.entrada +
      c.salida * p.salida +
      c.cacheEscritura * p.cacheEscritura +
      c.cacheLectura * p.cacheLectura) /
    1_000_000
  );
}

export function totalTokens(c: Consumo): number {
  return c.entrada + c.salida + c.cacheEscritura + c.cacheLectura;
}

/** Valida lo que llega del navegador antes de guardarlo: solo números enteros no negativos y un nombre corto. */
export function normalizarConsumoAnalisis(valor: unknown): ConsumoAnalisis | undefined {
  if (!valor || typeof valor !== "object") return undefined;
  const pasos = (valor as { pasos?: unknown }).pasos;
  if (!Array.isArray(pasos)) return undefined;
  const numero = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.round(n) : 0);
  const limpios: ConsumoPaso[] = pasos.slice(0, 100).flatMap((p) => {
    if (!p || typeof p !== "object") return [];
    const o = p as Record<string, unknown>;
    if (typeof o.paso !== "string") return [];
    return [
      {
        paso: o.paso.slice(0, 60),
        llamadas: numero(o.llamadas),
        entrada: numero(o.entrada),
        salida: numero(o.salida),
        cacheEscritura: numero(o.cacheEscritura),
        cacheLectura: numero(o.cacheLectura),
      },
    ];
  });
  return limpios.length > 0 ? { pasos: limpios } : undefined;
}

/** Una línea legible, por ejemplo: "23 llamadas a Claude · 312.400 tokens · unos US$ 0,94". */
export function describirConsumo(c: Consumo): string {
  const miles = new Intl.NumberFormat("es");
  const dinero = new Intl.NumberFormat("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const llamadas = `${c.llamadas} ${c.llamadas === 1 ? "llamada" : "llamadas"} a Claude`;
  return `${llamadas} · ${miles.format(totalTokens(c))} tokens · unos US$ ${dinero.format(costoEstimadoUsd(c))}`;
}

function preciosDelPaso(paso: string): Precios {
  return paso === PASO_SUPERVISOR ? PRECIOS_SUPERVISOR_USD_POR_MILLON : PRECIOS_USD_POR_MILLON;
}

/** Costo de una lista de pasos, cada uno con los precios de su modelo. */
export function costoDePasosUsd(pasos: ConsumoPaso[]): number {
  return pasos.reduce((total, p) => total + costoEstimadoUsd(p, preciosDelPaso(p.paso)), 0);
}

function lineaConsumo(c: Consumo, costo: number): string {
  const miles = new Intl.NumberFormat("es");
  const dinero = new Intl.NumberFormat("es", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const llamadas = `${c.llamadas} ${c.llamadas === 1 ? "llamada" : "llamadas"} a Claude`;
  return `${llamadas} · ${miles.format(totalTokens(c))} tokens · unos US$ ${dinero.format(costo)}`;
}

/**
 * Línea del pie del reporte a partir de los pasos: el total (cada paso con el precio de su modelo) y, si corrió
 * el supervisor, lo suyo por separado. Ejemplo: "18 llamadas a Claude · 150.200 tokens · unos US$ 0,61. De eso,
 * el supervisor (Opus): 1 llamada · 18.000 tokens · unos US$ 0,15".
 */
export function describirConsumoPasos(pasos: ConsumoPaso[]): string {
  const total = lineaConsumo(sumarConsumos(pasos), costoDePasosUsd(pasos));
  const delSupervisor = pasos.filter((p) => p.paso === PASO_SUPERVISOR);
  if (delSupervisor.length === 0) return total;
  const sup = lineaConsumo(sumarConsumos(delSupervisor), costoDePasosUsd(delSupervisor));
  return `${total}. De eso, el supervisor (Opus): ${sup}`;
}
