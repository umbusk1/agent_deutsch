/**
 * Reconocer de qué afirmación del mapa nace una explicación candidata (paso 2). Archivo sin dependencias de
 * servidor, para poder probarlo aparte.
 */

/** Palabras de cuatro letras o más, en minúsculas y sin tildes, para comparar dos pasajes. */
function palabras(t: string | undefined): Set<string> {
  const limpio = (t ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9ñ\s]/g, " ");
  return new Set(limpio.split(/\s+/).filter((w) => w.length >= 4));
}

/** Qué parte del pasaje más corto aparece en el otro (0 a 1). Con menos de 4 palabras no se compara. */
function parecido(a: Set<string>, b: Set<string>): number {
  const menor = Math.min(a.size, b.size);
  if (menor < 4) return 0;
  let comunes = 0;
  for (const w of a) if (b.has(w)) comunes++;
  return comunes / menor;
}

const UMBRAL_ORIGEN = 0.5;

/**
 * La afirmación del mapa de la que nace una candidata: la que más se parece a su cita (contra la cita de la
 * afirmación) o a su resumen (contra el enunciado). null si ninguna se parece lo suficiente.
 */
export function afirmacionDeOrigen(
  c: { cita: string; resumen: string },
  anclas: { id: string; enunciado: string; cita?: string }[]
): { id: string; parecido: number } | null {
  const cita = palabras(c.cita);
  const resumen = palabras(c.resumen);
  let mejor: { id: string; parecido: number } | null = null;
  for (const a of anclas) {
    const p = Math.max(parecido(cita, palabras(a.cita)), parecido(resumen, palabras(a.enunciado)));
    if (!mejor || p > mejor.parecido) mejor = { id: a.id, parecido: p };
  }
  return mejor && mejor.parecido >= UMBRAL_ORIGEN ? mejor : null;
}
