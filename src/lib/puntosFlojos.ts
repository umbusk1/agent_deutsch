// Puntos flojos del Taller de mejora (Sprint 5, dic 2026). Junta en una sola lista, en el orden del texto, lo que
// el análisis ya encontró: explicaciones Frágiles o Parcialmente firmes, pasajes que cierran el argumento, y del
// mapa los detalles sueltos, los saltos y los pasos flojos. No llama al modelo: todo viene del análisis guardado.
// Sin imports de servidor: lo usa la página del Taller en el navegador.

import { eslabonMasDebil } from "./mapa";
import { etiquetaAfirmacion, limpiarCodigos } from "./codigos";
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
  /** Por qué está flojo, en palabras para el lector. */
  porQue: string;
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
        porQue: limpio(h.razonFragil),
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
        porQue: limpio(h.razonDespojo),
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
      titulo: `Detalle suelto (${etiquetaAfirmacion(a.id)})`,
      cita: a.cita,
      citasAlternativas: [],
      porQue: limpio(d.razon) || "Ninguna otra afirmación la necesita y no lleva a lo que el texto quiere explicar.",
      sugerencia: sugerencia(`detalle suelto ${a.id}`),
      detalle: `Dice: ${frase(a.enunciado)}`,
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
      titulo: `Salto antes de la ${etiquetaAfirmacion(a.id).toLowerCase()}`,
      cita: a.cita,
      citasAlternativas: [],
      porQue: limpio(s.razon),
      sugerencia: sugerencia(`salto antes de ${a.id}`),
      detalle: s.piezaFaltante ? `Falta decir: ${frase(s.piezaFaltante)}` : null,
      revisarPrimero: esMismoEslabon(debil, "salto", "", a.id),
      hallazgo: null,
    });
  }

  // Pasos flojos: las flechas flojas y los eslabones sin razón o de solo datos, una sola tarjeta por flecha.
  const pasos = new Map<string, PuntoFlojo>();
  const nombrePaso = (desde: string, hacia: string) =>
    `de la ${etiquetaAfirmacion(desde).toLowerCase()} a la ${etiquetaAfirmacion(hacia).toLowerCase()}`;
  for (const e of mapa.eslabones ?? []) {
    if (e.tipo === "explicada") continue;
    const a = porId.get(e.hacia);
    if (!a) continue;
    const clave = `${e.desde}>${e.hacia}`;
    pasos.set(clave, {
      clave: `paso:${clave}`,
      clase: "paso",
      titulo:
        e.tipo === "sin_razon"
          ? `Paso sin razón, ${nombrePaso(e.desde, e.hacia)}`
          : `Paso apoyado solo en datos, ${nombrePaso(e.desde, e.hacia)}`,
      cita: a.cita,
      citasAlternativas: [],
      porQue: limpio(e.razon),
      sugerencia: sugerencia(`eslabon ${e.desde}-${e.hacia}`) ?? sugerencia(`flecha ${e.desde}-${e.hacia}`),
      detalle: e.comoProbarla ? `Cómo ponerlo a prueba: ${frase(e.comoProbarla)}` : null,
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
      titulo: `Flecha floja, ${nombrePaso(f.desde, f.hacia)}`,
      cita: a.cita,
      citasAlternativas: [],
      porQue: "El texto une estas dos afirmaciones, pero la primera se podría cambiar y la segunda seguiría en pie.",
      sugerencia: sugerencia(`flecha ${f.desde}-${f.hacia}`),
      detalle: ejemplo,
      revisarPrimero: esMismoEslabon(debil, "paso", f.desde, f.hacia),
      hallazgo: null,
    });
  }
  puntos.push(...pasos.values());

  return puntos;
}

/** Dónde está un punto en el borrador: la primera aparición de su cita (o de una alternativa), o null. */
export function ubicarPunto(texto: string, punto: PuntoFlojo): { inicio: number; fin: number } | null {
  for (const c of [punto.cita, ...punto.citasAlternativas]) {
    const t = c?.trim();
    if (!t) continue;
    const i = texto.indexOf(t);
    if (i !== -1) return { inicio: i, fin: i + t.length };
  }
  return null;
}

/** Ordena los puntos por su lugar en el borrador; los que ya no se encuentran van al final, en su orden. */
export function ordenarPorPosicion(texto: string, puntos: PuntoFlojo[]): PuntoFlojo[] {
  const conPos = puntos.map((p, i) => ({ p, i, pos: ubicarPunto(texto, p)?.inicio ?? Number.POSITIVE_INFINITY }));
  conPos.sort((a, b) => a.pos - b.pos || a.i - b.i);
  return conPos.map((x) => x.p);
}

/** Reemplaza una frase del borrador por el arreglo. Busca primero la frase original y después el arreglo que ya
 * estaba aplicado; si no la encuentra exactamente una vez, devuelve null (no se adivina dónde va). */
export function reemplazarEnBorrador(texto: string, candidatas: string[], nuevo: string): string | null {
  for (const c of candidatas) {
    const t = c?.trim();
    if (!t) continue;
    const i = texto.indexOf(t);
    if (i === -1) continue;
    if (texto.indexOf(t, i + 1) !== -1) return null;
    return texto.slice(0, i) + nuevo.trim() + texto.slice(i + t.length);
  }
  return null;
}
