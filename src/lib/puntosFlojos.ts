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
          ? "Ojo: «Probar mi arreglo» pone a prueba la explicación, no el mapa. Si el problema es el paso del mapa que hay que reforzar, eso se comprueba con «Revisar mis cambios»."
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
      titulo: "Unión por reforzar",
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

/** Texto normalizado y, para cada letra suya, su posición en el texto original. Solo quedan letras y números, en
 * minúscula y sin tildes, separados por un espacio: así no importan las comillas, la puntuación, los saltos de línea
 * ni si una tilde viene escrita como una letra o como dos signos (pasa con textos copiados de un PDF o de una Mac). */
function normalizarConMapa(s: string): { norm: string; pos: number[] } {
  let norm = "";
  const pos: number[] = [];
  let separar = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (/\p{M}/u.test(c)) continue; // tilde suelta: pertenece a la letra de antes
    const base = c.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
    if (!/^[\p{L}\p{N}]+$/u.test(base)) {
      separar = norm.length > 0;
      continue;
    }
    if (separar) {
      norm += " ";
      pos.push(i);
      separar = false;
    }
    for (const letra of base) {
      norm += letra;
      pos.push(i);
    }
  }
  return { norm, pos };
}

function normalizar(s: string): string {
  return normalizarConMapa(s).norm.trim();
}

/** Trozos buscables de una cita, partida donde trae «…» o "...". */
function trozosDeCita(cita: string): string[] {
  return cita
    .split(/…|\.\.\./)
    .map((t) => normalizar(t))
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

/** Grupos de n palabras seguidas de una lista, en orden. */
function gruposDe(palabras: string[], n: number): string[] {
  const res: string[] = [];
  for (let i = 0; i + n <= palabras.length; i++) res.push(palabras.slice(i, i + n).join(" "));
  return res;
}

/**
 * Busca una cita en el texto. Devuelve dónde empieza y termina (en el texto real) y cuántas veces aparece lo que
 * se usó para encontrarla. Si la cita junta varios trozos con «…», la marca va del primero al último (si están
 * cerca). Si la cita no aparece tal cual (el análisis a veces cambia una palabra o resume), busca grupos de
 * palabras seguidas de la cita y marca desde el primero que aparece hasta el último que aparece cerca.
 */
export function buscarCita(texto: string, cita: string | undefined | null): UbicacionCita | null {
  if (!cita?.trim()) return null;
  const trozos = trozosDeCita(cita);
  if (trozos.length === 0) return null;
  const { norm, pos } = normalizarConMapa(texto);
  const real = (desde: number, largo: number) => ({ inicio: pos[desde], fin: pos[desde + largo - 1] + 1 });
  const terminar = (u: UbicacionCita): UbicacionCita => {
    let fin = u.fin;
    // La marca incluye las tildes sueltas de la última letra y, si la cita termina con un punto o una comilla,
    // también esos signos.
    while (fin < texto.length && /\p{M}/u.test(texto[fin])) fin++;
    const cierre = cita.trim().match(/[.!?…;:»"”')\]]+$/)?.[0].length ?? 0;
    for (let k = 0; k < cierre + 1 && fin < texto.length && /[.!?…;:»"”')\]]/.test(texto[fin]); k++) fin++;
    return { ...u, fin };
  };

  // 1) La cita tal cual (sin contar puntuación ni espacios).
  const i = norm.indexOf(trozos[0]);
  if (i !== -1) {
    let fin = real(i, trozos[0].length).fin;
    if (trozos.length > 1) {
      const ultimo = trozos[trozos.length - 1];
      const j = norm.indexOf(ultimo, i + trozos[0].length);
      // Solo si el último trozo está cerca (unas dos líneas): si los trozos están lejos, marcar todo lo de en medio
      // abarcaría párrafos enteros que no son la explicación, y "Pasar al texto" los borraría. Basta el primero.
      if (j !== -1 && j - (i + trozos[0].length) <= 300) fin = real(j, ultimo.length).fin;
    }
    return terminar({ inicio: pos[i], fin, veces: contar(norm, trozos[0]) });
  }

  // 2) Grupos de palabras de la cita: de 6 palabras y, si no, de 4.
  const palabras = trozos.join(" ").split(" ");
  const largoCita = trozos.join(" ").length;
  for (const n of [6, 4]) {
    if (palabras.length < n) continue;
    const grupos = gruposDe(palabras, n);
    const a = grupos.findIndex((g) => norm.includes(g));
    if (a === -1) continue;
    const ini = norm.indexOf(grupos[a]);
    let finNorm = ini + grupos[a].length;
    for (let b = grupos.length - 1; b > a; b--) {
      const j = norm.indexOf(grupos[b], ini);
      if (j !== -1 && j + grupos[b].length - ini <= largoCita * 1.5 + 60) {
        finNorm = j + grupos[b].length;
        break;
      }
    }
    // Como la cita no está tal cual, la marca se lleva hasta el comienzo y el final de la frase donde cayó (si no
    // queda mucho más larga que la cita), para que no quede marcado solo un pedazo del medio.
    let inicio = pos[ini];
    let fin = pos[finNorm - 1] + 1;
    const tope = largoCita * 1.6 + 60;
    let desde = inicio;
    while (desde > 0 && !/[.!?…\n]/.test(texto[desde - 1])) desde--;
    while (desde < inicio && /\s/.test(texto[desde])) desde++;
    let hasta = fin;
    while (hasta < texto.length && !/[.!?…\n]/.test(texto[hasta])) hasta++;
    if (hasta < texto.length && texto[hasta] !== "\n") hasta++;
    if (hasta - desde <= tope) {
      inicio = desde;
      fin = hasta;
    }
    return terminar({ inicio, fin, veces: contar(norm, grupos[a]) });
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

const CIERRA_FRASE = /[.!?…:;»"”')\]]$/;

/**
 * Ordena los párrafos de un texto pegado de un PDF o de una página web, donde cada línea se cortó a un ancho fijo.
 * Une las líneas que siguen el mismo párrafo y deja una línea en blanco entre párrafos (y antes y después de cada
 * subtítulo). Para saber si un corte después de un punto era el final de un párrafo o solo el borde de la línea,
 * mira el largo: las líneas cortadas por el ancho miden casi lo mismo; la última de un párrafo suele ser más corta.
 */
export function ordenarParrafos(texto: string): { texto: string; unidos: number } {
  const bloques = texto
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n+/)
    .map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((b) => b.length > 0);

  // Ancho de corte: el largo típico de las líneas que se cortaron a mitad de frase (siguen con minúscula).
  const cortadas: number[] = [];
  for (const b of bloques) {
    for (let k = 0; k < b.length - 1; k++) {
      if (!CIERRA_FRASE.test(b[k]) && /^[\p{Ll}\d]/u.test(b[k + 1])) cortadas.push(b[k].length);
    }
  }
  cortadas.sort((x, y) => x - y);
  const ancho = cortadas.length >= 3 ? cortadas[Math.floor(cortadas.length / 2)] : 0;
  const larga = (l: string) => ancho > 0 && l.length >= ancho * 0.8;

  let unidos = 0;
  const parrafos: string[] = [];
  for (const b of bloques) {
    let actual = b[0];
    let ultimaLinea = b[0];
    for (let k = 1; k < b.length; k++) {
      const sig = b[k];
      const sigueFrase = !CIERRA_FRASE.test(ultimaLinea) && /^[\p{Ll}\d,;:)»”"]/u.test(sig);
      // Un subtítulo: línea corta, sin punto final, y lo que sigue empieza con mayúscula (o no sigue nada).
      const esSubtitulo = (l: string, despues: string | undefined) =>
        !CIERRA_FRASE.test(l) && !larga(l) && (despues === undefined || /^\p{Lu}/u.test(despues));
      const cortadaPorAncho =
        larga(ultimaLinea) && !esSubtitulo(ultimaLinea, sig) && !esSubtitulo(sig, b[k + 1]);
      if (sigueFrase || cortadaPorAncho) {
        actual += " " + sig;
        unidos++;
      } else {
        parrafos.push(actual);
        actual = sig;
      }
      ultimaLinea = sig;
    }
    parrafos.push(actual);
  }
  return { texto: parrafos.join("\n\n"), unidos };
}

/** Lleva cada rango de marcas de un texto viejo al texto nuevo después de una edición: lo de antes del cambio queda
 * igual, lo de después se corre, y una marca que se editó por dentro se estira o se encoge con lo escrito. */
export function moverRangos<T extends { inicio: number; fin: number }>(
  viejo: string,
  nuevo: string,
  rangos: Record<string, T>
): Record<string, T> {
  if (viejo === nuevo) return rangos;
  let p = 0;
  const max = Math.min(viejo.length, nuevo.length);
  while (p < max && viejo[p] === nuevo[p]) p++;
  let s = 0;
  while (s < max - p && viejo[viejo.length - 1 - s] === nuevo[nuevo.length - 1 - s]) s++;
  const finViejo = viejo.length - s; // lo cambiado del texto viejo es [p, finViejo)
  const finNuevo = nuevo.length - s; // y lo que quedó en su lugar es [p, finNuevo)
  const delta = finNuevo - finViejo;
  const res: Record<string, T> = {};
  for (const [clave, r] of Object.entries(rangos)) {
    // Lo que se escribe justo antes o justo después de una marca queda fuera de ella.
    const inicio = r.inicio >= finViejo ? r.inicio + delta : r.inicio <= p ? r.inicio : p;
    const fin = r.fin <= p ? r.fin : r.fin >= finViejo ? r.fin + delta : finNuevo;
    res[clave] = { ...r, inicio, fin: Math.max(inicio, fin) };
  }
  return res;
}

/** true si dos textos solo difieren en espacios y saltos de línea. */
/**
 * Después de mover los rangos con moverRangos, vuelve a buscar las frases que quedaron mal (dic 2026). Pasa sobre
 * todo al pegar el texto entero: toda marca que cae en la parte cambiada se estira hasta cubrir lo pegado. Si la
 * frase de antes sigue igual en el texto nuevo, se toma esa (la aparición más cercana); si no, y la marca quedó
 * mucho más larga que la frase, se busca con la búsqueda flexible. Si nada sirve, queda como la dejó moverRangos.
 */
export function reubicarRangos<T extends { inicio: number; fin: number }>(
  viejo: string,
  nuevo: string,
  antes: Record<string, T>,
  movidos: Record<string, T>
): Record<string, T> {
  const res: Record<string, T> = { ...movidos };
  for (const [clave, r] of Object.entries(movidos)) {
    const previo = antes[clave];
    if (!previo || previo.fin <= previo.inicio) continue;
    const frase = viejo.slice(previo.inicio, previo.fin);
    if (nuevo.slice(r.inicio, r.fin) === frase) continue;
    // ¿La misma frase sigue en el texto nuevo? Se elige la aparición más cercana a donde quedó la marca.
    let mejor = -1;
    let desde = nuevo.indexOf(frase);
    while (desde !== -1) {
      if (mejor === -1 || Math.abs(desde - r.inicio) < Math.abs(mejor - r.inicio)) mejor = desde;
      desde = nuevo.indexOf(frase, desde + 1);
    }
    if (mejor !== -1) {
      res[clave] = { ...r, inicio: mejor, fin: mejor + frase.length };
      continue;
    }
    // La frase cambió. Si la marca quedó desproporcionada (más del triple), se intenta la búsqueda flexible.
    const largoNuevo = r.fin - r.inicio;
    if (largoNuevo > frase.length * 3 + 100) {
      const u = buscarCita(nuevo, frase);
      if (u) res[clave] = { ...r, inicio: u.inicio, fin: u.fin };
    }
  }
  return res;
}

export function mismoTextoSalvoEspacios(a: string, b: string): boolean {
  return a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();
}
