// Constantes de tope de intentos para Mejora — separadas de mejora.ts a propósito: ese módulo importa el
// cliente de Redis, y mejora/page.tsx (cliente) necesita estos números sin arrastrar ese import a un bundle de
// cliente. Única fuente de verdad para ambos lados (servidor y cliente) — no duplicar este valor en ningún
// otro archivo.
export const MAX_INTENTOS_EXPLICACION = 5;
export const MAX_INTENTOS_PASAJE = 3;

/** Qué resultados de una explicación se pueden poner a prueba en Mejora / el Taller: Frágil y, desde el Sprint 5
 * (dic 2026), también Parcialmente firme. Firme y "sin poner a prueba" no. */
export function esMejorable(veredicto: string): boolean {
  return veredicto === "FacilDeVariar" || veredicto === "Mixta";
}
