// Puntos flojos del Taller de mejora (Sprint 5, dic 2026). Junta en una sola lista, en el orden del texto, lo que
// el análisis ya encontró: explicaciones Frágiles o Parcialmente firmes, pasajes que cierran el argumento, y del
// mapa los detalles sueltos, los saltos y los pasos flojos. No llama al modelo: todo viene del análisis guardado.
// Sin imports de servidor: lo usa la página del Taller en el navegador.

import { eslabonMasDebil } from "./mapa";
import { etiquetaAfirmacion, inicioDeFrase, limpiarCodigos } from "./codigos";
import type {
  EslabonDebil,
  MapaDependencias,
  MejoraSesionExplicacion,
  MejoraSesionPasaje,
  Veredicto,
} from "./types";

export type HallazgoExplicacion = {
  tipoHallazgo: "explicacion";
  id: string;
  cita: string;
  mecanismoGeneral: string;
  razonFragil: string;
  /** Opcional: una respuesta vieja de Mejora no lo traía (solo cubría Frágiles). */
  veredicto?: Veredicto["veredicto"];
  limitadoPorMapa?: string | null;
  sesion: MejoraSesionExplicacion | null;
};

export type HallazgoPasaje = {
  tipoHallazgo: "pasaje";
  id: string;
  cita: string;
  tecnicasOriginales: string[];
  razonDespojo: string;
  analisisPorOracion?: { oracion: string; sobreviveDespojo: boolean; razon: string }[];
  sesion: MejoraSesionPasaje | null;
};

export type Hallazgo = HallazgoExplicacion | HallazgoPasaje;

export type ClasePunto = "explicacion" | "pasaje" | "suelto" | "salto" | "paso";

export type PuntoFlojo = {
  /** Único dentro del Taller: "explicacion:E1", "salto:A6", "paso:A3>A7"... */
  clave: string;
  clase: ClasePunto;
  /** Nombre corto del tipo de punto, para la etiqueta de la tarjeta. */
  titulo: string;
  /** La frase del texto que se marca en color. Puede no estar ya en el borrador si se cambió. */
  cita: string;
  /** Otras frases que también valen para ubicar el punto (por ejemplo, el arreglo ya aplicado). */
  citasAlternativas: string[];
  /** Qué falla, en una o dos frases simples y fijas por tipo de punto (lo primero que se lee en la tarjeta). */
  resumen: string;
  /** Por qué está flojo en este texto, tal como lo dijo el análisis. */
  porQue: string;
  /** true si porQue trae jerga del análisis (piezas, variantes): se muestra solo en "Ver el detalle". */
  porQueTecnico: boolean;
  /** Lo que propone el mapa, si propone algo. */
  sugerencia: string | null;
  /** Línea extra de contexto (la pieza que falta, cómo ponerlo a prueba...). */
  detalle: string | null;
  /** El eslabón que el mapa manda revisar primero. */
  revisarPrimero: boolean;
  /** Solo en explicaciones y pasajes: el hallazgo de Mejora con el que se puede probar un arreglo. */
  hallazgo: Hallazgo | null;
};

function nombresDe(mapa: MapaDependencias | undefined): Record<string, string> {
  const nombres: Record<string, string> = {};
  for (const a of mapa?.afirmaciones ?? []) nombres[a.id] = etiquetaAfirmacion(a.id);
  return nombres;
}

function textoAplicado(h: Hallazgo): string | null {
  const id = h.sesion?.aplicadoIntentoId;
  if (!id) return null;
  const intento = (h.sesion?.intentos as { id: string; texto: string }[] | undefined)?.find((i) => i.id === id);
  return intento?.texto ?? null;
}

function esMismoEslabon(d: EslabonDebil | null, clase: ClasePunto, desde: string, hacia: string): boolean {
  if (!d) return false;
  if (d.clase === "salto") return clase === "salto" && hacia === d.afirmacionId;
  return clase === "paso" && d.desde === desde && d.hacia === hacia;
}

/** Arma la lista de puntos flojos (sin ordenar: el orden depende del borrador, ver ordenarPorPosicion). */
export function armarPuntosFlojos(hallazgos: Hallazgo[], mapa: MapaDependencias | undefined): PuntoFlojo[] {
  const puntos: PuntoFlojo[] = [];
  const nombres = nombresDe(mapa);
  const limpio = (t: string | undefined) => limpiarCodigos(t ?? "", nombres).trim();
  // Para unir dos frases en una línea: termina con punto si no trae signo final.
  const frase = (t: string | undefined) => {
    const x = limpio(t);
    return x && !/[.!?…»"”)]$/.test(x) ? `${x}.` : x;
  };

  for (const h of hallazgos) {
    const aplicado = textoAplicado(h);
    if (h.tipoHallazgo === "explicacion") {
      const parcial = h.veredicto === "Mixta";
      puntos.push({
        clave: `explicacion:${h.id}`,
        clase: "explicacion",
        titulo: parcial ? "Explicación parcialmente firme" : "Explicación frágil",
        cita: h.cita,
        citasAlternativas: aplicado ? [aplicado] : [],
        resumen: parcial
          ? "Parte de esta explicación está bien atada a lo que el texto muestra, pero otra parte se podría cambiar por otra idea y el texto convencería igual."
          : "Esta explicación se podría cambiar por otra distinta y el texto convencería igual. Conviene atarla mejor a lo que el texto muestra.",
        porQue: limpio(h.razonFragil),
        porQueTecnico: true,
        sugerencia: null,
        detalle: h.limitadoPorMapa
          ? "Ojo: «Probar mi arreglo» pone a prueba la explicación, no el mapa. Si el problema es el paso flojo del mapa, eso se comprueba al analizar la versión nueva."
          : null,
        revisarPrimero: false,
        hallazgo: h,
      });
    } else {
      const oraciones = (h.analisisPorOracion ?? []).filter((o) => !o.sobreviveDespojo);
      puntos.push({
        clave: `pasaje:${h.id}`,
        clase: "pasaje",
        titulo: "Pasaje que cierra el argumento",
        cita: h.cita,
        citasAlternativas: aplicado ? [aplicado] : [],
        resumen:
          "Este pasaje convence más por el tono que por las razones: si se le quita el tono, dice poco. Prueba a decirlo con razones.",
        porQue: limpio(h.razonDespojo),
        porQueTecnico: true,
        sugerencia: null,
        detalle:
          oraciones.length > 0
            ? `La frase que no se sostiene sola: ${oraciones.map((o) => `«${o.oracion}» (${o.razon})`).join("; ")}`
            : null,
        revisarPrimero: false,
        hallazgo: h,
      });
    }
  }

  if (!mapa) return puntos;

  const porId = new Map(mapa.afirmaciones.map((a) => [a.id, a]));
  const debil = eslabonMasDebil(mapa);
  const sugerencia = (sobre: string) => {
    const s = mapa.sugerencias.find((x) => x.sobre.toLowerCase() === sobre.toLowerCase());
    return s ? limpio(s.sugerencia) : null;
  };

  for (const d of mapa.detallesSueltos) {
    const a = porId.get(d.afirmacionId);
    if (!a) continue;
    puntos.push({
      clave: `suelto:${a.id}`,
      clase: "suelto",
      titulo: "Detalle suelto",
      cita: a.cita,
      citasAlternativas: [],
      resumen:
        "Esta frase no sostiene a ninguna otra ni lleva a la conclusión: si se quitara, el argumento quedaría igual. Úsala para algo o quítala.",
      porQue: limpio(d.razon),
      porQueTecnico: false,
      sugerencia: sugerencia(`detalle suelto ${a.id}`),
      detalle: `En el mapa del reporte es la ${etiquetaAfirmacion(a.id).toLowerCase()}.`,
      revisarPrimero: false,
      hallazgo: null,
    });
  }

  for (const s of mapa.saltos) {
    const a = porId.get(s.afirmacionId);
    if (!a) continue;
    puntos.push({
      clave: `salto:${s.id}`,
      clase: "salto",
      titulo: "Falta un paso",
      cita: a.cita,
      citasAlternativas: [],
      resumen: s.piezaFaltante
        ? `El texto llega a esta frase sin decir algo que se necesita antes. Falta decir: ${frase(s.piezaFaltante)}`
        : "El texto llega a esta frase sin decir algo que se necesita antes.",
      porQue: limpio(s.razon),
      porQueTecnico: false,
      sugerencia: sugerencia(`salto antes de ${a.id}`),
      detalle: `En el mapa del reporte es el salto antes de la ${etiquetaAfirmacion(a.id).toLowerCase()}.`,
      revisarPrimero: esMismoEslabon(debil, "salto", "", a.id),
      hallazgo: null,
    });
  }

  // Pasos flojos: las flechas flojas y los eslabones sin razón o de solo datos, una sola tarjeta por flecha.
  const pasos = new Map<string, PuntoFlojo>();
  const nombrePaso = (desde: string, hacia: string) =>
    `En el mapa del reporte es el paso de la ${etiquetaAfirmacion(desde).toLowerCase()} a la ${etiquetaAfirmacion(hacia).toLowerCase()}.`;
  const vieneDe = (desde: string) => {
    const c = porId.get(desde)?.cita;
    return c ? `Viene de la frase «${inicioDeFrase(c, 12)}».` : "";
  };
  for (const e of mapa.eslabones ?? []) {
    if (e.tipo === "explicada") continue;
    const a = porId.get(e.hacia);
    if (!a) continue;
    const clave = `${e.desde}>${e.hacia}`;
    pasos.set(clave, {
      clave: `paso:${clave}`,
      clase: "paso",
      titulo: e.tipo === "sin_razon" ? "Paso sin razón" : "Paso apoyado solo en datos",
      cita: a.cita,
      citasAlternativas: [],
      resumen:
        e.tipo === "sin_razon"
          ? `El texto llega a esta frase desde otra sin decir por qué una lleva a la otra. ${vieneDe(e.desde)}`.trim()
          : `El texto llega a esta frase apoyado solo en datos, sin explicar por qué esos datos la sostienen. ${vieneDe(e.desde)}`.trim(),
      porQue: limpio(e.razon),
      porQueTecnico: false,
      sugerencia: sugerencia(`eslabon ${e.desde}-${e.hacia}`) ?? sugerencia(`flecha ${e.desde}-${e.hacia}`),
      detalle: [nombrePaso(e.desde, e.hacia), e.comoProbarla ? `Cómo ponerlo a prueba: ${frase(e.comoProbarla)}` : ""]
        .filter(Boolean)
        .join(" "),
      revisarPrimero: esMismoEslabon(debil, "paso", e.desde, e.hacia),
      hallazgo: null,
    });
  }
  for (const f of mapa.flechasFlojas) {
    const a = porId.get(f.hacia);
    if (!a) continue;
    const clave = `${f.desde}>${f.hacia}`;
    const existente = pasos.get(clave);
    const ejemplo = f.ejemploCambio ? `Se podría cambiar la primera pieza y la segunda seguiría igual: ${frase(f.ejemploCambio)}` : null;
    if (existente) {
      existente.detalle = [existente.detalle, ejemplo].filter(Boolean).join(" ") || null;
      existente.sugerencia = existente.sugerencia ?? sugerencia(`flecha ${f.desde}-${f.hacia}`);
      continue;
    }
    pasos.set(clave, {
      clave: `paso:${clave}`,
      clase: "paso",
      titulo: "Unión floja",
      cita: a.cita,
      citasAlternativas: [],
      resumen: `El texto une esta frase con otra, pero la otra se podría cambiar y esta seguiría en pie. ${vieneDe(f.desde)}`.trim(),
      porQue: "",
      porQueTecnico: false,
      sugerencia: sugerencia(`flecha ${f.desde}-${f.hacia}`),
      detalle: [nombrePaso(f.desde, f.hacia), ejemplo].filter(Boolean).join(" "),
      revisarPrimero: esMismoEslabon(debil, "paso", f.desde, f.hacia),
      hallazgo: null,
    });
  }
  puntos.push(...pasos.values());

  return puntos;
}

// ---------------------------------------------------------------------------------------------------------
// Buscar una frase del análisis en el borrador. Las citas del análisis no siempre son idénticas al texto:
// traen espacios donde el texto tiene saltos de línea, comillas de otro tipo, o juntan dos trozos con «…».
// Por eso se compara una versión "normalizada" (espacios seguidos = uno, minúsculas, comillas y guiones
// unificados) y se traduce la posición de vuelta al texto real.
// ---------------------------------------------------------------------------------------------------------

const EQUIVALENTES: Record<string, string> = {
  "“": '"', "”": '"', "«": '"', "»": '"', "„": '"',
  "‘": "'", "’": "'", "‚": "'",
  "—": "-", "–": "-", "‐": "-",
};

/** Texto normalizado y, para cada letra suya, su posición en el texto original. */
function normalizarConMapa(s: string): { norm: string; pos: number[] } {
  let norm = "";
  const pos: number[] = [];
  let espacio = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\s/.test(c)) {
      if (!espacio && norm.length > 0) {
        norm += " ";
        pos.push(i);
      }
      espacio = true;
      continue;
    }
    espacio = false;
    const eq = EQUIVALENTES[c] ?? c;
    const min = eq.toLowerCase();
    norm += min.length === 1 ? min : eq;
    pos.push(i);
  }
  return { norm, pos };
}

function normalizar(s: string): string {
  return normalizarConMapa(s).norm.trim();
}

/** Trozos buscables de una cita: sin comillas de los bordes y partida donde trae «…» o "...". */
function trozosDeCita(cita: string): string[] {
  return cita
    .split(/…|\.\.\./)
    .map((t) => normalizar(t).replace(/^["'\s]+|["'\s]+$/g, ""))
    .filter((t) => t.length >= 6);
}

function contar(haystack: string, aguja: string): number {
  let n = 0;
  let i = haystack.indexOf(aguja);
  while (i !== -1) {
    n++;
    i = haystack.indexOf(aguja, i + 1);
  }
  return n;
}

export type UbicacionCita = { inicio: number; fin: number; veces: number };

/**
 * Busca una cita en el texto. Devuelve dónde empieza y termina (en el texto real) y cuántas veces aparece su primer
 * trozo. Si la cita junta varios trozos con «…», la marca va del primero al último. Si el primer trozo no aparece
 * entero, prueba con sus primeras y luego sus últimas 8 palabras (el análisis a veces retoca una palabra).
 */
export function buscarCita(texto: string, cita: string | undefined | null): UbicacionCita | null {
  if (!cita?.trim()) return null;
  const trozos = trozosDeCita(cita);
  if (trozos.length === 0) return null;
  const { norm, pos } = normalizarConMapa(texto);
  const real = (desde: number, largo: number) => ({ inicio: pos[desde], fin: pos[desde + largo - 1] + 1 });

  const intentos = [trozos[0]];
  const palabras = trozos[0].split(" ");
  if (palabras.length > 10) {
    intentos.push(palabras.slice(0, 8).join(" "), palabras.slice(-8).join(" "));
  }
  for (const aguja of intentos) {
    const i = norm.indexOf(aguja);
    if (i === -1) continue;
    const primero = real(i, aguja.length);
    let fin = primero.fin;
    if (aguja === trozos[0] && trozos.length > 1) {
      const ultimo = trozos[trozos.length - 1];
      const j = norm.indexOf(ultimo, i + aguja.length);
      // Solo si el último trozo está cerca (unas dos líneas): si los trozos están lejos, marcar todo lo de en medio
      // abarcaría párrafos enteros que no son la explicación, y "Pasar al texto" los borraría. Basta el primero.
      if (j !== -1 && j - (i + aguja.length) <= 300) fin = real(j, ultimo.length).fin;
    }
    return { inicio: primero.inicio, fin, veces: contar(norm, aguja) };
  }
  return null;
}

/** Dónde está un punto en el borrador: su cita o, si no, una alternativa (el arreglo ya aplicado). */
export function ubicarPunto(texto: string, punto: PuntoFlojo): { inicio: number; fin: number } | null {
  for (const c of [punto.cita, ...punto.citasAlternativas]) {
    const u = buscarCita(texto, c);
    if (u) return { inicio: u.inicio, fin: u.fin };
  }
  return null;
}

/** Ordena los puntos por su lugar en el borrador; los que no se encuentran van al final, en su orden. */
export function ordenarPorPosicion(texto: string, puntos: PuntoFlojo[]): PuntoFlojo[] {
  const conPos = puntos.map((p, i) => ({ p, i, pos: ubicarPunto(texto, p)?.inicio ?? Number.POSITIVE_INFINITY }));
  conPos.sort((a, b) => a.pos - b.pos || a.i - b.i);
  return conPos.map((x) => x.p);
}

/** Reemplaza una frase del borrador por el arreglo. Busca primero la frase original y después el arreglo que ya
 * estaba aplicado; si la frase aparece más de una vez o no aparece, devuelve null (no se adivina dónde va). */
export function reemplazarEnBorrador(texto: string, candidatas: string[], nuevo: string): string | null {
  for (const c of candidatas) {
    const u = buscarCita(texto, c);
    if (!u) continue;
    if (u.veces > 1) return null;
    return texto.slice(0, u.inicio) + nuevo.trim() + texto.slice(u.fin);
  }
  return null;
}

/**
 * Une los saltos de línea que cortan una frase por la mitad (texto pegado de un PDF o de una página web):
 * un salto que viene después de algo que no cierra la frase y antes de una minúscula se cambia por un espacio.
 * Los saltos entre párrafos y antes de un título (que empieza con mayúscula) se dejan como están.
 */
export function unirCortesDeLinea(texto: string): { texto: string; unidos: number } {
  let unidos = 0;
  const nuevo = texto.replace(/([^\s.!?:;»”")\]])[ \t]*\r?\n[ \t]*(?=[a-záéíóúüñ])/g, (_m, antes: string) => {
    unidos++;
    return `${antes} `;
  });
  return { texto: nuevo, unidos };
}

/** true si dos textos solo difieren en espacios y saltos de línea. */
export function mismoTextoSalvoEspacios(a: string, b: string): boolean {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
}
