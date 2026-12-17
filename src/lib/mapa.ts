import { asArray } from "./safe-array";
import { verificarCita } from "./versiones-citas";
import type { AfirmacionMapa, EslabonDebil, EslabonMapa, MapaDependencias, TipoEslabon } from "./types";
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
  detallesSueltos?: { afirmacionId?: string; razon?: string; sugerencia?: string }[];
  saltos?: { afirmacionId?: string; piezaFaltante?: string; razon?: string; sugerencia?: string }[];
  flechasFlojas?: { desde?: string; hacia?: string; ejemploCambio?: string; sugerencia?: string }[];
  eslabones?: { desde?: string; hacia?: string; tipo?: string; razon?: string; comoProbarla?: string; sugerencia?: string }[];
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

  // Eslabones: uno por flecha que exista en el mapa (el primero que el modelo dio para esa flecha). Un tipo
  // desconocido se descarta en vez de adivinarlo.
  const TIPOS: TipoEslabon[] = ["explicada", "solo_datos", "sin_razon"];
  const eslabonesVistos = new Set<string>();
  const eslabones: EslabonMapa[] = asArray(bruto.eslabones)
    .map((e) => ({
      desde: limpio(e?.desde),
      hacia: limpio(e?.hacia),
      tipo: limpio(e?.tipo) as TipoEslabon,
      razon: limpio(e?.razon),
      comoProbarla: limpio(e?.comoProbarla),
    }))
    .filter((e) => {
      const clave = `${e.desde}>${e.hacia}`;
      const existe = (necesitaDe.get(e.hacia) ?? []).includes(e.desde);
      if (!existe) console.error(`[mapa] eslabón ${clave} descartado: esa flecha no está en el mapa.`);
      if (!existe || !TIPOS.includes(e.tipo) || eslabonesVistos.has(clave)) return false;
      eslabonesVistos.add(clave);
      return true;
    });

  const riesgoCita = limpio(bruto.riesgo?.cita);
  return corregirSugerencias({
    queSeExplica: {
      enunciado: limpio(bruto.queSeExplica?.enunciado),
      inferido: bruto.queSeExplica?.inferido === true,
    },
    esPregunta: bruto.esPregunta === true,
    afirmaciones,
    detallesSueltos,
    saltos,
    flechasFlojas,
    eslabones,
    alcance: asArray(bruto.alcance).map(limpio).filter(Boolean),
    riesgo: {
      presente: bruto.riesgo?.presente === true,
      descripcion: limpio(bruto.riesgo?.descripcion),
      cita: riesgoCita,
      afirmacionId: riesgoId,
    },
    sugerencias: sugerenciasDePiezas(bruto, { detallesSueltos, saltos, flechasFlojas, eslabones }),
  });
}

/**
 * "Cómo mejorar el texto" (dic 2026, banco de pruebas): antes el modelo escribía cada sugerencia aparte y la
 * numeraba a mano ("salto antes de A6"), y a veces apuntaba mal ("El Poder de Decir No" decía 6 y 16 en vez de
 * 11 y 19). Ahora cada sugerencia viene dentro de la pieza del mapa que corrige, y el rótulo lo arma el código a
 * partir de esa pieza, así el número no puede quedar mal. Solo pasan las sugerencias de piezas que sobrevivieron
 * a la limpieza: si el modelo llamó suelta a una afirmación que algo necesita, su sugerencia no entra.
 * Orden: por la afirmación a la que llega cada pieza (en el orden del texto); después riesgo y alcance.
 */
function sugerenciasDePiezas(
  bruto: MapaBruto,
  piezas: Pick<MapaDependencias, "detallesSueltos" | "saltos" | "flechasFlojas" | "eslabones">
): { sobre: string; sugerencia: string }[] {
  const pos = (id: string) => Number(id.match(/\d+/)?.[0] ?? 0);
  const deSuelto = new Map(asArray(bruto.detallesSueltos).map((d) => [limpio(d?.afirmacionId), limpio(d?.sugerencia)] as const));
  const deSalto = new Map(asArray(bruto.saltos).map((s) => [limpio(s?.afirmacionId), limpio(s?.sugerencia)] as const));
  const clave = (d: string, h: string) => `${d}>${h}`;
  const deFloja = new Map(asArray(bruto.flechasFlojas).map((f) => [clave(limpio(f?.desde), limpio(f?.hacia)), limpio(f?.sugerencia)] as const));
  const deEslabon = new Map(asArray(bruto.eslabones).map((e) => [clave(limpio(e?.desde), limpio(e?.hacia)), limpio(e?.sugerencia)] as const));

  const lista: { orden: number; sobre: string; sugerencia: string }[] = [];
  const conSalto = new Set<string>();
  for (const s of piezas.saltos) {
    const t = deSalto.get(s.afirmacionId);
    if (!t) continue;
    if (conSalto.has(s.afirmacionId)) continue;
    conSalto.add(s.afirmacionId);
    lista.push({ orden: pos(s.afirmacionId), sobre: `salto antes de ${s.afirmacionId}`, sugerencia: t });
  }
  const conFloja = new Set<string>();
  for (const f of piezas.flechasFlojas) {
    const t = deFloja.get(clave(f.desde, f.hacia));
    if (!t) continue;
    conFloja.add(clave(f.desde, f.hacia));
    lista.push({ orden: pos(f.hacia), sobre: `flecha ${f.desde}-${f.hacia}`, sugerencia: t });
  }
  for (const e of piezas.eslabones ?? []) {
    if (e.tipo === "explicada") continue;
    const t = deEslabon.get(clave(e.desde, e.hacia));
    // Una sola sugerencia por paso: si ya la tiene su flecha floja o el salto de la afirmación a la que llega, esta sobra.
    if (!t || conFloja.has(clave(e.desde, e.hacia)) || conSalto.has(e.hacia)) continue;
    lista.push({ orden: pos(e.hacia), sobre: `eslabon ${e.desde}-${e.hacia}`, sugerencia: t });
  }
  for (const d of piezas.detallesSueltos) {
    const t = deSuelto.get(d.afirmacionId);
    if (t) lista.push({ orden: pos(d.afirmacionId), sobre: `detalle suelto ${d.afirmacionId}`, sugerencia: t });
  }
  lista.sort((x, y) => x.orden - y.orden);
  const finales = asArray(bruto.sugerencias)
    .map((s) => ({ sobre: limpio(s?.sobre).toLowerCase(), sugerencia: limpio(s?.sugerencia) }))
    .filter((s) => s.sugerencia && (s.sobre === "riesgo" || s.sobre === "alcance"));
  return [...lista.map(({ sobre, sugerencia }) => ({ sobre, sugerencia })), ...finales];
}

/** Nivel de cada afirmación: 0 si no necesita a ninguna; si no, 1 + el nivel más alto de lo que necesita. Sirve
 * para saber qué tan cerca de la conclusión está cada pieza. */
function nivelesDe(mapa: MapaDependencias): Map<string, number> {
  const nivel = new Map<string, number>();
  const porId = new Map(mapa.afirmaciones.map((a) => [a.id, a]));
  function calcular(id: string): number {
    if (nivel.has(id)) return nivel.get(id)!;
    const deps = porId.get(id)?.necesita ?? [];
    const n = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(calcular));
    nivel.set(id, n);
    return n;
  }
  mapa.afirmaciones.forEach((a) => calcular(a.id));
  return nivel;
}

/**
 * El eslabón que conviene revisar primero (tarjeta 27 del Sprint 4, dic 2026). Lo elige el programa con una regla
 * fija, nunca el modelo, para que el mismo mapa dé siempre el mismo resultado:
 *   1. un salto (una pieza que el texto no dice);
 *   2. una flecha sin razón;
 *   3. una flecha que se apoya solo en datos;
 *   4. una flecha floja.
 * Dentro de cada clase gana la que está más cerca de lo que el texto quiere explicar (primero las que llegan a
 * ello, después la de nivel más alto); si empatan, la primera en el orden del texto.
 */
export function eslabonMasDebil(mapa: MapaDependencias): EslabonDebil | null {
  const nivel = nivelesDe(mapa);
  const llega = new Set(mapa.afirmaciones.filter((a) => a.llegaALoQueSeExplica).map((a) => a.id));
  const orden = new Map(mapa.afirmaciones.map((a, i) => [a.id, i]));
  const cercania = (id: string) => [llega.has(id) ? 1 : 0, nivel.get(id) ?? 0, -(orden.get(id) ?? 0)];
  const mejor = <T>(lista: T[], destino: (x: T) => string): T | undefined =>
    [...lista].sort((x, y) => {
      const a = cercania(destino(x));
      const b = cercania(destino(y));
      for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return b[i] - a[i];
      return 0;
    })[0];

  const salto = mejor(mapa.saltos, (s) => s.afirmacionId);
  if (salto) return { clase: "salto", afirmacionId: salto.afirmacionId, saltoId: salto.id };
  const eslabones = mapa.eslabones ?? [];
  for (const clase of ["sin_razon", "solo_datos"] as const) {
    const e = mejor(eslabones.filter((x) => x.tipo === clase), (x) => x.hacia);
    if (e) return { clase, desde: e.desde, hacia: e.hacia };
  }
  const floja = mejor(mapa.flechasFlojas, (f) => f.hacia);
  if (floja) return { clase: "floja", desde: floja.desde, hacia: floja.hacia };
  return null;
}

/**
 * El paso más débil DENTRO de las afirmaciones en que se apoya una explicación (dic 2026). Usa la misma regla fija
 * que eslabonMasDebil, pero solo mira lo que toca a esa explicación: saltos antes de una de sus afirmaciones, y
 * flechas flojas o eslabones sin razón o de solo datos entre dos de sus afirmaciones. Sirve para que el veredicto
 * no contradiga al mapa: una explicación con un paso así no puede quedar como Firme (ver step4).
 */
export function pasoDebilDeApoyos(mapa: MapaDependencias, apoyos: string[] | undefined): EslabonDebil | null {
  const dentro = new Set(apoyos ?? []);
  if (dentro.size === 0) return null;
  const entre = (desde: string, hacia: string) => dentro.has(desde) && dentro.has(hacia);
  return eslabonMasDebil({
    ...mapa,
    saltos: mapa.saltos.filter((x) => dentro.has(x.afirmacionId)),
    flechasFlojas: mapa.flechasFlojas.filter((f) => entre(f.desde, f.hacia)),
    eslabones: (mapa.eslabones ?? []).filter((e) => e.tipo !== "explicada" && entre(e.desde, e.hacia)),
  });
}

/**
 * Corrige el "sobre" de una sugerencia cuando no coincide con lo que el mapa calculó (dic 2026: un reporte llamó
 * "detalle suelto" a la afirmación 10, que en el mapa era el comienzo de una flecha floja). Los detalles sueltos
 * los calcula el código, no el modelo, así que el rótulo tiene que seguir al código:
 *   - "detalle suelto A10" sin ese detalle suelto: pasa a la flecha floja o al eslabón débil que sale de A10, o
 *     queda como "A10";
 *   - "salto antes de A6" sin ese salto: queda como "A6".
 * Se aplica al armar el mapa y también al leer un mapa guardado, que pudo guardarse antes de este arreglo.
 */
export function corregirSugerencias(mapa: MapaDependencias): MapaDependencias {
  const sueltos = new Set(mapa.detallesSueltos.map((d) => d.afirmacionId));
  const conSalto = new Set(mapa.saltos.map((x) => x.afirmacionId));
  const sugerencias = mapa.sugerencias.map((s) => {
    const id = s.sobre.match(/\bA\d+\b/i)?.[0]?.toUpperCase();
    if (!id) return s;
    if (/detalle\s+suelto/i.test(s.sobre) && !sueltos.has(id)) {
      const floja = mapa.flechasFlojas.find((f) => f.desde === id);
      if (floja) return { ...s, sobre: `flecha ${floja.desde}-${floja.hacia}` };
      const debil = (mapa.eslabones ?? []).find((e) => e.desde === id && e.tipo !== "explicada");
      if (debil) return { ...s, sobre: `eslabon ${debil.desde}-${debil.hacia}` };
      return { ...s, sobre: id };
    }
    // Un salto que no existe en el mapa: mejor sin número que con uno falso (antes quedaba "Afirmación 6").
    if (/salto/i.test(s.sobre) && !conSalto.has(id)) return { ...s, sobre: "" };
    return s;
  });
  return { ...mapa, sugerencias };
}

/** El eslabón (con su tipo) de una flecha, si el mapa lo trae. */
export function eslabonDe(mapa: MapaDependencias, desde: string, hacia: string): EslabonMapa | undefined {
  return (mapa.eslabones ?? []).find((e) => e.desde === desde && e.hacia === hacia);
}

/** El eslabón más débil en una frase para el lector, con lo que lo pondría a prueba o lo que le falta. */
export function describirEslabonDebil(mapa: MapaDependencias, debil: EslabonDebil, nombres: Record<string, string> = {}): string {
  const limpiar = (t: string) => limpiarCodigos(t, nombres);
  const num = (id: string) => id.match(/\d+/)?.[0] ?? id;
  const terminar = (t: string) => (/[.!?…]$/.test(t) ? t : `${t}.`);
  if (debil.clase === "salto") {
    const s = mapa.saltos.find((x) => x.id === debil.saltoId);
    return terminar(`el salto antes de la afirmación ${num(debil.afirmacionId)}: el texto no dice "${limpiar(s?.piezaFaltante ?? "")}"`);
  }
  const tramo = `el paso de la afirmación ${num(debil.desde)} a la ${num(debil.hacia)}`;
  if (debil.clase === "floja") {
    const f = mapa.flechasFlojas.find((x) => x.desde === debil.desde && x.hacia === debil.hacia);
    return terminar(`${tramo}, una flecha floja: ${limpiar(f?.ejemploCambio ?? "")}`);
  }
  const e = eslabonDe(mapa, debil.desde, debil.hacia);
  const que = debil.clase === "solo_datos" ? "se apoya solo en datos" : "el texto lo da sin razón";
  const partes = [`${tramo}: ${que}`];
  if (e?.razon) partes.push(` (${limpiar(e.razon).replace(/[.]$/, "").replace(/^./, (c) => c.toLowerCase())})`);
  let frase = terminar(partes.join(""));
  if (e?.comoProbarla) frase += ` Se pondría a prueba así: ${terminar(limpiar(e.comoProbarla))}`;
  return frase;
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
  /** Recuadro "Falta" elegido como eslabón más débil. */
  masDebil?: boolean;
};

export type FlechaDibujo = {
  desde: string;
  hacia: string;
  floja: boolean;
  tipo: "normal" | "falta" | "objetivo";
  /** Tipo de eslabón de la flecha, si el mapa lo trae (solo en flechas "normal"). */
  eslabon?: TipoEslabon;
  /** La flecha (o el recuadro "Falta") que el programa eligió como eslabón más débil. */
  masDebil?: boolean;
};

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
  const debil = eslabonMasDebil(mapa);
  const flechaDebil = debil && debil.clase !== "salto" ? `${debil.desde}>${debil.hacia}` : "";
  const flechas: FlechaDibujo[] = mapa.afirmaciones.flatMap((a) =>
    a.necesita.map((dep) => ({
      desde: dep,
      hacia: a.id,
      floja: flojas.has(`${dep}>${a.id}`),
      tipo: "normal" as const,
      eslabon: eslabonDe(mapa, dep, a.id)?.tipo,
      masDebil: `${dep}>${a.id}` === flechaDebil,
    }))
  );

  for (const s of mapa.saltos) {
    const esDebil = debil?.clase === "salto" && debil.saltoId === s.id;
    nodos.push({
      id: s.id,
      tipo: "falta",
      texto: s.piezaFaltante,
      nivel: (nivel.get(s.afirmacionId) ?? 1) - 1,
      suelto: false,
      riesgo: false,
      masDebil: esDebil,
    });
    flechas.push({ desde: s.id, hacia: s.afirmacionId, floja: false, tipo: "falta", masDebil: esDebil });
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
  else if (/eslab[oó]n/i.test(t) && ids.length >= 2) rotulo = `Paso de la afirmación ${n(ids[0])} a la ${n(ids[1])}`;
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
    const tipoTexto: Record<TipoEslabon, string> = { explicada: "explicada", solo_datos: "solo datos", sin_razon: "sin razón" };
    const conTipo = a.necesita.map((dep) => {
      const e = eslabonDe(mapa, dep, a.id);
      return e ? `${num(dep)}, ${tipoTexto[e.tipo]}` : num(dep);
    });
    const apoyo =
      a.necesita.length > 0
        ? ` (necesita ${a.necesita.length === 1 ? "la afirmación" : "las afirmaciones"} ${
            !mapa.eslabones?.length
              ? lista(a.necesita)
              : conTipo.length <= 1
                ? conTipo.join("")
                : `${conTipo.slice(0, -1).join("; ")} y ${conTipo[conTipo.length - 1]}`
          })`
        : "";
    const llega = a.llegaALoQueSeExplica ? " → llega a lo que se quiere explicar" : "";
    const riesgo = a.id === mapa.riesgo.afirmacionId ? " (dice cómo ponerlo a prueba)" : "";
    l.push(`- ${etiquetaAfirmacion(a.id)}: ${limpiar(a.enunciado)}${apoyo}${llega}${riesgo}`);
  }
  if (conAfirmaciones) l.push("");

  // Eslabones débiles que no son saltos ni flechas flojas (esos ya tienen su línea): los de solo datos y sin razón.
  const debil = eslabonMasDebil(mapa);
  const eslabonesDebiles = (mapa.eslabones ?? []).filter(
    (e) => e.tipo !== "explicada" && !(debil && debil.clase !== "salto" && debil.desde === e.desde && debil.hacia === e.hacia)
  );
  const hayRevision =
    mapa.detallesSueltos.length + mapa.saltos.length + mapa.flechasFlojas.length + mapa.alcance.length + eslabonesDebiles.length > 0 ||
    mapa.riesgo.descripcion ||
    debil;
  if (hayRevision) {
    l.push("**Revisión**", "");
    if (debil) l.push(`- **Eslabón más débil:** ${describirEslabonDebil(mapa, debil, nombres).replace(/^./, (c) => c.toUpperCase())}`);
    for (const d of mapa.detallesSueltos) l.push(`- Detalle suelto, afirmación ${num(d.afirmacionId)}: ${limpiar(d.razon)}`);
    for (const s of mapa.saltos)
      l.push(`- Salto antes de la afirmación ${num(s.afirmacionId)}: falta "${limpiar(s.piezaFaltante)}". ${limpiar(s.razon)}`.trim());
    for (const f of mapa.flechasFlojas)
      l.push(`- Flecha floja de la afirmación ${num(f.desde)} a la ${num(f.hacia)}: ${limpiar(f.ejemploCambio)}`);
    for (const e of eslabonesDebiles) {
      const que = e.tipo === "solo_datos" ? "se apoya solo en datos" : "sin razón";
      const prueba = e.comoProbarla ? ` Se pondría a prueba así: ${limpiar(e.comoProbarla)}` : "";
      l.push(`- Paso de la afirmación ${num(e.desde)} a la ${num(e.hacia)}, ${que}: ${limpiar(e.razon)}${prueba}`.trim());
    }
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
