import { asArray } from "./safe-array";
import { verificarCita } from "./versiones-citas";
import type { AfirmacionMapa, MapaDependencias } from "./types";
import { etiquetaAfirmacion, limpiarCodigos } from "./codigos";

/** Lo que devuelve el modelo, antes de limpiarlo (ver mapaDependenciasPrompt en prompts-mapa.ts). */
export type MapaBruto = {
  queSeExplica?: { enunciado?: string; inferido?: boolean };
  esPregunta?: boolean;
  afirmaciones?: {
    id?: string;
    enunciado?: string;
    cita?: string;
    necesita?: string[];
    llegaALoQueSeExplica?: boolean;
  }[];
  detallesSueltos?: { afirmacionId?: string; razon?: string }[];
  saltos?: { afirmacionId?: string; piezaFaltante?: string; razon?: string }[];
  flechasFlojas?: { desde?: string; hacia?: string; ejemploCambio?: string }[];
  alcance?: string[];
  riesgo?: { presente?: boolean; descripcion?: string; cita?: string; afirmacionId?: string };
  sugerencias?: { sobre?: string; sugerencia?: string }[];
};

const RAZON_SUELTO_POR_DEFECTO =
  "Ninguna otra afirmación la necesita y no llega a lo que el texto quiere explicar: si se quitara, el resto quedaría igual.";

function limpio(s: unknown): string {
  return typeof s === "string" ? s.trim() : "";
}

/** true si `desde` necesita (directa o indirectamente) a `buscado`, siguiendo las flechas ya aceptadas. */
function alcanza(necesitaDe: Map<string, string[]>, desde: string, buscado: string): boolean {
  const pila = [desde];
  const vistos = new Set<string>();
  while (pila.length > 0) {
    const actual = pila.pop()!;
    if (actual === buscado) return true;
    if (vistos.has(actual)) continue;
    vistos.add(actual);
    pila.push(...(necesitaDe.get(actual) ?? []));
  }
  return false;
}

/**
 * Convierte la salida del modelo en un mapa confiable. Nada de lo que se calcula acá se le pide decidir al
 * modelo: las citas se verifican contra el texto, las flechas se limpian (ids inexistentes, autorreferencias,
 * ciclos) y los detalles sueltos se derivan de las flechas — mismo principio que el mecanismo de Persuasión,
 * que se calcula del desglose por oración en vez de tomarlo tal cual.
 */
export function normalizarMapa(bruto: MapaBruto, texto: string): MapaDependencias {
  // Afirmaciones con id y enunciado; ids repetidos se descartan (se queda la primera).
  const vistas = new Set<string>();
  const crudas = asArray(bruto.afirmaciones).filter((a) => {
    const id = limpio(a?.id);
    if (!id || !limpio(a?.enunciado) || vistas.has(id)) return false;
    vistas.add(id);
    return true;
  });
  const ids = new Set(crudas.map((a) => limpio(a.id)));

  // Flechas: se aceptan en orden, saltando las que apunten a ids inexistentes, a sí mismas o que cerrarían un
  // ciclo (un mapa con ciclos no se puede leer de arriba abajo, y casi siempre es un error de lectura).
  const necesitaDe = new Map<string, string[]>();
  for (const a of crudas) {
    const id = limpio(a.id);
    const aceptadas: string[] = [];
    necesitaDe.set(id, aceptadas);
    for (const dep of asArray(a.necesita).map(limpio)) {
      if (!dep || dep === id || !ids.has(dep) || aceptadas.includes(dep)) continue;
      if (alcanza(necesitaDe, dep, id)) {
        console.error(`[mapa] flecha ${dep} -> ${id} descartada: cerraría un ciclo.`);
        continue;
      }
      aceptadas.push(dep);
    }
  }

  const afirmaciones: AfirmacionMapa[] = crudas.map((a) => {
    const cita = limpio(a.cita);
    const verificada = verificarCita(cita, texto);
    return {
      id: limpio(a.id),
      enunciado: limpio(a.enunciado),
      cita,
      citaVerificada: verificada.valida === true,
      necesita: necesitaDe.get(limpio(a.id)) ?? [],
      llegaALoQueSeExplica: a.llegaALoQueSeExplica === true,
    };
  });

  // La afirmación que dice cómo se pondría a prueba el texto no es un paso de la cadena, pero tampoco adorno.
  const riesgoId = bruto.riesgo?.presente === true && ids.has(limpio(bruto.riesgo?.afirmacionId)) ? limpio(bruto.riesgo?.afirmacionId) : "";

  // Detalles sueltos: calculados de las flechas. La razón del modelo se usa si la dio para ese id.
  const necesitadas = new Set(afirmaciones.flatMap((a) => a.necesita));
  const razonesModelo = new Map(
    asArray(bruto.detallesSueltos)
      .filter((d) => limpio(d?.afirmacionId) && limpio(d?.razon))
      .map((d) => [limpio(d.afirmacionId), limpio(d.razon)] as const)
  );
  const detallesSueltos = afirmaciones
    .filter((a) => !a.llegaALoQueSeExplica && !necesitadas.has(a.id) && a.id !== riesgoId)
    .map((a) => ({ afirmacionId: a.id, razon: razonesModelo.get(a.id) ?? RAZON_SUELTO_POR_DEFECTO }));
  for (const id of razonesModelo.keys()) {
    if (!detallesSueltos.some((d) => d.afirmacionId === id)) {
      console.error(`[mapa] el modelo marcó ${id} como detalle suelto, pero las flechas dicen que algo la necesita o llega a lo que se explica — se ignora.`);
    }
  }

  const saltos = asArray(bruto.saltos)
    .filter((s) => ids.has(limpio(s?.afirmacionId)) && limpio(s?.piezaFaltante))
    .map((s, i) => ({
      id: `F${i + 1}`,
      afirmacionId: limpio(s.afirmacionId),
      piezaFaltante: limpio(s.piezaFaltante),
      razon: limpio(s.razon),
    }));

  const flechasFlojas = asArray(bruto.flechasFlojas)
    .map((f) => ({ desde: limpio(f?.desde), hacia: limpio(f?.hacia), ejemploCambio: limpio(f?.ejemploCambio) }))
    .filter((f) => {
      const existe = (necesitaDe.get(f.hacia) ?? []).includes(f.desde);
      if (!existe) console.error(`[mapa] flecha floja ${f.desde} -> ${f.hacia} descartada: esa flecha no está en el mapa.`);
      return existe && f.ejemploCambio;
    });

  const riesgoCita = limpio(bruto.riesgo?.cita);
  return {
    queSeExplica: {
      enunciado: limpio(bruto.queSeExplica?.enunciado),
      inferido: bruto.queSeExplica?.inferido === true,
    },
    esPregunta: bruto.esPregunta === true,
    afirmaciones,
    detallesSueltos,
    saltos,
    flechasFlojas,
    alcance: asArray(bruto.alcance).map(limpio).filter(Boolean),
    riesgo: {
      presente: bruto.riesgo?.presente === true,
      descripcion: limpio(bruto.riesgo?.descripcion),
      cita: riesgoCita,
      afirmacionId: riesgoId,
    },
    sugerencias: asArray(bruto.sugerencias)
      .map((s) => ({ sobre: limpio(s?.sobre), sugerencia: limpio(s?.sugerencia) }))
      .filter((s) => s.sugerencia),
  };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Dibujo: el mapa se lee de arriba abajo. Arriba van las afirmaciones que no necesitan a ninguna otra; cada
// flecha baja hacia lo que se apoya en ella; abajo del todo, lo que el texto quiere explicar.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export const ID_OBJETIVO = "OBJ";

export type NodoDibujo = {
  id: string;
  tipo: "afirmacion" | "falta" | "objetivo";
  texto: string;
  nivel: number;
  suelto: boolean;
  riesgo: boolean;
};

export type FlechaDibujo = { desde: string; hacia: string; floja: boolean; tipo: "normal" | "falta" | "objetivo" };

export function armarDibujo(mapa: MapaDependencias): { nodos: NodoDibujo[]; flechas: FlechaDibujo[]; niveles: number } {
  const nivel = new Map<string, number>();
  const porId = new Map(mapa.afirmaciones.map((a) => [a.id, a]));
  const conFalta = new Set(mapa.saltos.map((s) => s.afirmacionId));

  // Nivel = 1 + el nivel más bajo de lo que necesita. Una afirmación con un salto baja al menos a 1, para que
  // el recuadro "Falta" quede encima. Sin ciclos (normalizarMapa ya los quitó), esta recursión termina.
  function calcular(id: string): number {
    if (nivel.has(id)) return nivel.get(id)!;
    const a = porId.get(id);
    const deps = a?.necesita ?? [];
    let n = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(calcular));
    if (conFalta.has(id)) n = Math.max(n, 1);
    nivel.set(id, n);
    return n;
  }
  mapa.afirmaciones.forEach((a) => calcular(a.id));

  const sueltos = new Set(mapa.detallesSueltos.map((d) => d.afirmacionId));
  const flojas = new Set(mapa.flechasFlojas.map((f) => `${f.desde}>${f.hacia}`));

  const nodos: NodoDibujo[] = mapa.afirmaciones.map((a) => ({
    id: a.id,
    tipo: "afirmacion",
    texto: a.enunciado,
    nivel: nivel.get(a.id) ?? 0,
    suelto: sueltos.has(a.id),
    riesgo: a.id === mapa.riesgo.afirmacionId,
  }));
  const flechas: FlechaDibujo[] = mapa.afirmaciones.flatMap((a) =>
    a.necesita.map((dep) => ({ desde: dep, hacia: a.id, floja: flojas.has(`${dep}>${a.id}`), tipo: "normal" as const }))
  );

  for (const s of mapa.saltos) {
    nodos.push({
      id: s.id,
      tipo: "falta",
      texto: s.piezaFaltante,
      nivel: (nivel.get(s.afirmacionId) ?? 1) - 1,
      suelto: false,
      riesgo: false,
    });
    flechas.push({ desde: s.id, hacia: s.afirmacionId, floja: false, tipo: "falta" });
  }

  const maximo = nodos.reduce((m, n) => Math.max(m, n.nivel), 0);
  nodos.push({
    id: ID_OBJETIVO,
    tipo: "objetivo",
    texto: mapa.queSeExplica.enunciado || "Lo que el texto quiere explicar",
    nivel: maximo + 1,
    suelto: false,
    riesgo: false,
  });
  // Al recuadro final solo bajan las afirmaciones que llegan a lo que se explica y que ninguna otra de las que
  // también llegan necesita: si A11 necesita a A10 y ambas llegan, basta la flecha de A11 (la de A10 ya pasa
  // por A11). Es solo para el dibujo; la lista de afirmaciones conserva el dato completo.
  const llegan = mapa.afirmaciones.filter((a) => a.llegaALoQueSeExplica);
  for (const a of llegan) {
    const necesitadaPorOtraQueLlega = llegan.some((b) => b.necesita.includes(a.id));
    if (!necesitadaPorOtraQueLlega) flechas.push({ desde: a.id, hacia: ID_OBJETIVO, floja: false, tipo: "objetivo" });
  }

  return { nodos, flechas, niveles: maximo + 2 };
}

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Texto: la sección que se agrega al final del reporte (y a reporte.md). Se arma en código, sin otra llamada
// a Claude, para que diga exactamente lo mismo que el dibujo.
// ─────────────────────────────────────────────────────────────────────────────────────────────────────────

// "sobre" de una sugerencia, convertido en un rótulo para el lector. El mapa lo pide en formas fijas ("A4",
// "salto antes de A6", "flecha A2-A3", "detalle suelto A3", "riesgo", "alcance"); sin esto el reporte mostraba
// rótulos crudos como "flecha afirmación 2-afirmación 3" o "riesgo:" (prueba de Moisés, dic 2026).
export function rotuloSugerencia(sobre: string | undefined, nombres: Record<string, string> = {}): string {
  const t = (sobre ?? "").trim();
  if (!t) return "";
  const n = (id: string | undefined) => id?.match(/\d+/)?.[0] ?? id ?? "";
  const ids = t.match(/\bA\d+\b/gi) ?? [];
  let rotulo: string;
  if (/^riesgo\b/i.test(t)) rotulo = "Cómo ponerlo a prueba";
  else if (/^alcance\b/i.test(t)) rotulo = "Alcance";
  else if (/flecha/i.test(t) && ids.length >= 2) rotulo = `Flecha floja de la afirmación ${n(ids[0])} a la ${n(ids[1])}`;
  else if (/salto/i.test(t) && ids.length >= 1) rotulo = `Salto antes de la afirmación ${n(ids[0])}`;
  else if (/detalle\s+suelto/i.test(t) && ids.length >= 1) rotulo = `Detalle suelto en la afirmación ${n(ids[0])}`;
  else if (/^A\d+$/i.test(t)) rotulo = `Afirmación ${n(t)}`;
  else if (/^(A\d+)(\s*(,|y)\s*A\d+)+$/i.test(t))
    rotulo = `Afirmaciones ${ids.slice(0, -1).map(n).join(", ")} y ${n(ids[ids.length - 1])}`;
  else rotulo = limpiarCodigos(t, nombres);
  return rotulo.charAt(0).toUpperCase() + rotulo.slice(1);
}

// adicionales: sugerencias que el cierre del reporte agrega para hallazgos de las otras secciones que el mapa no
// cubre (ver step7EnsamblajePrompt). Se suman a la misma lista "Cómo mejorar el texto".
// conAfirmaciones: la lista de afirmaciones solo va en la versión que lee el cierre del reporte (para entender
// "afirmación 4"). En el reporte que ve el usuario sobra: el dibujo ya muestra cada afirmación con su número.
export function mapaAMarkdown(
  mapa: MapaDependencias,
  adicionales: { sobre: string; sugerencia: string }[] = [],
  conAfirmaciones = true
): string {
  // En el reporte las afirmaciones se nombran "Afirmación 4", no "A4" (ver lib/codigos.ts).
  const nombres = Object.fromEntries(mapa.afirmaciones.map((a) => [a.id, etiquetaAfirmacion(a.id).toLowerCase()]));
  const limpiar = (t: string) => limpiarCodigos(t, nombres);
  const num = (id: string) => id.match(/\d+/)?.[0] ?? id;
  const lista = (ids: string[]) => {
    const n = ids.map(num);
    return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
  };
  const l: string[] = [];
  l.push("## Mapa de dependencias", "");
  l.push(
    "Cómo se sostienen entre sí las afirmaciones del texto. Una flecha quiere decir \"esto hace falta para lo siguiente\": si se quita la primera afirmación, la segunda se cae o se queda sin razón.",
    ""
  );
  if (mapa.esPregunta) {
    l.push("El texto plantea una pregunta más que una explicación, así que lo mapeado es el argumento que lleva a esa pregunta.", "");
  }
  l.push(`**Lo que quiere explicar${mapa.queSeExplica.inferido ? " (lectura del Agente, el texto no lo dice)" : ""}:** ${limpiar(mapa.queSeExplica.enunciado)}`, "");

  if (conAfirmaciones) l.push("**Afirmaciones**", "");
  for (const a of conAfirmaciones ? mapa.afirmaciones : []) {
    const apoyo =
      a.necesita.length > 0
        ? ` (necesita ${a.necesita.length === 1 ? "la afirmación" : "las afirmaciones"} ${lista(a.necesita)})`
        : "";
    const llega = a.llegaALoQueSeExplica ? " → llega a lo que se quiere explicar" : "";
    const riesgo = a.id === mapa.riesgo.afirmacionId ? " (dice cómo ponerlo a prueba)" : "";
    l.push(`- ${etiquetaAfirmacion(a.id)}: ${limpiar(a.enunciado)}${apoyo}${llega}${riesgo}`);
  }
  if (conAfirmaciones) l.push("");

  const hayRevision =
    mapa.detallesSueltos.length + mapa.saltos.length + mapa.flechasFlojas.length + mapa.alcance.length > 0 ||
    mapa.riesgo.descripcion;
  if (hayRevision) {
    l.push("**Revisión**", "");
    for (const d of mapa.detallesSueltos) l.push(`- Detalle suelto, afirmación ${num(d.afirmacionId)}: ${limpiar(d.razon)}`);
    for (const s of mapa.saltos)
      l.push(`- Salto antes de la afirmación ${num(s.afirmacionId)}: falta "${limpiar(s.piezaFaltante)}". ${limpiar(s.razon)}`.trim());
    for (const f of mapa.flechasFlojas)
      l.push(`- Flecha floja de la afirmación ${num(f.desde)} a la ${num(f.hacia)}: ${limpiar(f.ejemploCambio)}`);
    for (const c of mapa.alcance) l.push(`- Alcance: ${limpiar(c)}`);
    if (mapa.riesgo.descripcion) {
      l.push(`- ${mapa.riesgo.presente ? "Riesgo a la vista" : "Riesgo sin decir"}: ${limpiar(mapa.riesgo.descripcion)}`);
    }
    l.push("");
  }

  const sugerencias = [...mapa.sugerencias, ...adicionales];
  if (sugerencias.length > 0) {
    l.push("**Cómo mejorar el texto**", "");
    for (const s of sugerencias) {
      const rotulo = rotuloSugerencia(s.sobre, nombres);
      l.push(`- ${rotulo ? `**${rotulo}:** ` : ""}${limpiar(s.sugerencia)}`);
    }
    l.push("");
  }
  return l.join("\n").trimEnd();
}

// Cuando el mapa falló en una corrida, las sugerencias del cierre van solas en su propia sección.
export function sugerenciasAMarkdown(sugerencias: { sobre: string; sugerencia: string }[]): string {
  if (sugerencias.length === 0) return "";
  const l = ["## Cómo mejorar el texto", ""];
  for (const s of sugerencias) {
    const rotulo = rotuloSugerencia(s.sobre);
    l.push(`- ${rotulo ? `**${rotulo}:** ` : ""}${s.sugerencia}`);
  }
  return l.join("\n");
}
