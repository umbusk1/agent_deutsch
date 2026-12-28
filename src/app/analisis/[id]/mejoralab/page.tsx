"use client";

import { marcarAvisoMejoraLab } from "@/components/AvisoMejoraLab";
import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnalisisGuardado } from "@/lib/analisis";
import {
  armarPuntosFlojos,
  mismoTextoSalvoEspacios,
  moverRangos,
  ordenarParrafos,
  reubicarRangos,
  reemplazarEnBorrador,
  ubicarPunto,
  type Hallazgo,
  type PuntoFlojo,
} from "@/lib/puntosFlojos";
import type { MejoraSesionExplicacion, MejoraSesionPasaje } from "@/lib/types";
import { EditorMarcado, type EditorMarcadoHandle, type Marca } from "@/components/taller/EditorMarcado";
import { PruebaArreglo, type Cupo } from "@/components/taller/PruebaArreglo";
import { CambiosDeVersion } from "@/components/taller/CambiosDeVersion";
import { AyudaMejoraLab } from "@/components/taller/AyudaMejoraLab";
import { leerSse } from "@/lib/leer-sse";
import { costoDePasosUsd, costoEstimadoUsd, type Consumo } from "@/lib/consumo";
import {
  ETIQUETAS_SEGUIMIENTO,
  normalizarEspacios,
  parrafoEn,
  zonaEn,
  type ObservacionParaRevisar,
  type TarjetaSinSugerencia,
  type ResultadoSeguimiento,
  type Seguimiento,
} from "@/lib/seguimiento-tipos";

type DatosTaller = {
  textoAnalizado: string;
  textoV2: string | null;
  borrador: { texto: string; actualizadoEn: string; rangos?: Record<string, Rango> } | null;
  versiones: { id: string; numero: number }[];
};

function aplicadoDe(h: Hallazgo): string | null {
  const id = h.sesion?.aplicadoIntentoId;
  if (!id) return null;
  return (h.sesion?.intentos as { id: string; texto: string }[]).find((i) => i.id === id)?.texto ?? null;
}

function hora(iso: string): string {
  return new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}


const SEPARACION = 10; // píxeles entre dos tarjetas del margen
const ESPERA_GUARDADO = 1500; // milisegundos sin escribir antes de guardar solo

type Rango = { inicio: number; fin: number };

/** Lo que se compara para saber si cambió la zona de una tarjeta. Mismo tope que guarda el servidor. */
const TOPE_ZONA = 12_000;
function zonaComparable(s: string): string {
  return normalizarEspacios(s.slice(0, TOPE_ZONA));
}
type Respaldo = { texto: string; en: string; rangos?: Record<string, Rango> };

/** Cómo está cada observación respecto de la revisión de seguimiento. */
type EstadoPunto =
  | { tipo: "sin_cambios" }
  | { tipo: "revisado"; resultado: ResultadoSeguimiento; cambiadaDespues?: boolean }
  | { tipo: "por_revisar"; observacion: ObservacionParaRevisar; anterior?: ResultadoSeguimiento }
  | { tipo: "sin_base" };

/** Copia del borrador en este navegador: se escribe con cada cambio, antes de que llegue al servidor. */
function claveRespaldo(id: string) {
  return `mejoralab:respaldo:${id}`;
}
function leerRespaldo(id: string): Respaldo | null {
  try {
    const raw = window.localStorage.getItem(claveRespaldo(id));
    return raw ? (JSON.parse(raw) as Respaldo) : null;
  } catch {
    return null;
  }
}
function escribirRespaldo(id: string, texto: string, rangos: Record<string, Rango>) {
  try {
    window.localStorage.setItem(claveRespaldo(id), JSON.stringify({ texto, en: new Date().toISOString(), rangos }));
  } catch {
    // Sin espacio o en modo privado: queda el guardado en el servidor.
  }
}
function borrarRespaldo(id: string) {
  try {
    window.localStorage.removeItem(claveRespaldo(id));
  } catch {}
}

/** Solo los rangos que caben en el texto (por si una copia vieja no coincide). */
function rangosValidos(r: Record<string, Rango> | undefined, largo: number): Record<string, Rango> {
  const res: Record<string, Rango> = {};
  for (const [clave, v] of Object.entries(r ?? {})) {
    if (v && Number.isInteger(v.inicio) && Number.isInteger(v.fin) && v.inicio >= 0 && v.fin >= v.inicio && v.fin <= largo) {
      res[clave] = { inicio: v.inicio, fin: v.fin };
    }
  }
  return res;
}

/** El texto con que se abre MejoraLab, con los párrafos ordenados, y cuántas líneas se unieron. Un borrador que ya
 * tiene líneas en blanco ya pasó por aquí: se respeta tal cual, con los saltos de línea que hayas puesto tú. */
function textoInicial(t: string, esBorrador = false): { texto: string; unidos: number } {
  if (esBorrador && /\n[ \t]*\n/.test(t)) return { texto: t, unidos: 0 };
  const o = ordenarParrafos(t);
  return o.texto === t ? { texto: t, unidos: 0 } : o;
}

/**
 * MejoraLab (Sprint 5, dic 2026): una sola mesa de trabajo con dos columnas y el scroll normal del navegador. A la
 * derecha el texto, que se edita ahí mismo y crece hacia abajo; a la izquierda, cada punto flojo a la altura de su
 * frase, como los comentarios al margen de un documento. Si dos frases están muy juntas, la segunda tarjeta baja.
 * Cada frase marcada se sigue mientras se edita (se corre o se estira con lo escrito), y todo se guarda solo.
 */
export default function MejoraLabPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  // Con MejoraLab abierto, la invitación al salir del reporte ya no hace falta.
  useEffect(() => marcarAvisoMejoraLab(id), [id]);
  const router = useRouter();

  const [registro, setRegistro] = useState<AnalisisGuardado | null>(null);
  const [datos, setDatos] = useState<DatosTaller | null>(null);
  const [hallazgos, setHallazgos] = useState<Hallazgo[]>([]);
  const [cupo, setCupo] = useState<Cupo>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const [texto, setTexto] = useState("");
  const [guardadoTexto, setGuardadoTexto] = useState("");
  const [guardadoEn, setGuardadoEn] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [recuperado, setRecuperado] = useState(false);

  // Dónde está cada frase marcada en el texto de ahora. Se ubican buscando la cita la primera vez; después se
  // siguen con cada edición, aunque la frase cambie.
  const [rangos, setRangos] = useState<Record<string, Rango>>({});

  const [activa, setActiva] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pruebas, setPruebas] = useState<Set<string>>(new Set());
  // La tarjeta que se está evaluando sola («Evaluar el cambio» / «Evaluarla de nuevo»).
  const [revisandoUna, setRevisandoUna] = useState<string | null>(null);
  const [errorUna, setErrorUna] = useState<{ clave: string; texto: string } | null>(null);
  const [cambiosAbiertos, setCambiosAbiertos] = useState(false);
  const [seguimiento, setSeguimiento] = useState<Seguimiento>({ rondas: [], resultados: {} });
  const [revisando, setRevisando] = useState(false);
  // true si se llega aquí justo después de «Revisar mis cambios» (la revisión creó esta versión).
  const [recienRevisada, setRecienRevisada] = useState(false);
  const [avisoRevision, setAvisoRevision] = useState<string | null>(null);
  // Sugerencias que se están escribiendo para las tarjetas que no traían una.
  const [escribiendoSugerencias, setEscribiendoSugerencias] = useState(false);
  const sugerenciasPedidas = useRef(false);

  const editorRef = useRef<EditorMarcadoHandle>(null);
  const editorCajaRef = useRef<HTMLDivElement>(null);
  const margenRef = useRef<HTMLDivElement>(null);
  const textoRef = useRef("");
  const guardadoRef = useRef("");
  const rangosRef = useRef<Record<string, Rango>>({});

  const cargarMejora = useCallback(async () => {
    const res = await fetch(`/api/analisis/${id}/mejora`);
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    setHallazgos(data.hallazgos ?? []);
    setCupo(data.cupo ?? null);
  }, [id]);

  useEffect(() => {
    (async () => {
      try {
        const [resA, resT, resS] = await Promise.all([
          fetch(`/api/analisis/${id}`),
          fetch(`/api/analisis/${id}/taller`),
          fetch(`/api/analisis/${id}/taller/seguimiento`),
        ]);
        // Llegar con #cambios (desde la antigua página de versiones o tras guardar una versión) abre la comparación.
        setCambiosAbiertos(window.location.hash === "#cambios");
        setRecienRevisada(new URLSearchParams(window.location.search).has("revisada"));
        const a = await resA.json();
        if (a.error) throw new Error(a.error);
        const t: DatosTaller = await resT.json();
        if ((t as unknown as { error?: string }).error) throw new Error((t as unknown as { error: string }).error);
        setRegistro(a);
        setDatos(t);
        // Si la revisión de seguimiento no se puede leer, MejoraLab abre igual, sin resultados.
        const sg = await resS.json().catch(() => null);
        if (sg && !sg.error && Array.isArray(sg.rondas)) setSeguimiento(sg as Seguimiento);

        const servidor = t.borrador?.texto ?? null;
        // Una versión de seguimiento ya trae el texto con sus párrafos tal como los dejaste: no se vuelven a ordenar.
        const seg: AnalisisGuardado["seguimiento"] = a.seguimiento;
        const base = textoInicial(servidor ?? t.textoV2 ?? t.textoAnalizado, servidor !== null || Boolean(seg));
        let inicial = base.texto;
        // Punto de partida "sin cambios": lo guardado en el servidor o, si no hay borrador, el texto de partida. Si
        // hubo que ordenar los párrafos de un borrador viejo, ese texto ordenado todavía no está guardado.
        let partida: string | null = servidor !== null && inicial !== servidor ? null : inicial;
        // Dónde quedó cada frase la última vez. Sirve solo si el texto es exactamente el que se guardó con ellos.
        let rangosIniciales: Record<string, Rango> =
          servidor !== null && inicial === servidor
            ? rangosValidos(t.borrador?.rangos, inicial.length)
            : servidor === null && seg && inicial === t.textoAnalizado
            ? rangosValidos(seg.rangos, inicial.length)
            : {};
        // Si este navegador tiene una copia más nueva que la del servidor (por ejemplo, se cerró la página antes de
        // que llegara), se recupera y se guarda enseguida.
        const respaldo = leerRespaldo(id);
        const servidorEn = t.borrador?.actualizadoEn ?? "";
        if (respaldo && respaldo.texto !== inicial && respaldo.en > servidorEn) {
          inicial = respaldo.texto;
          rangosIniciales = rangosValidos(respaldo.rangos, inicial.length);
          partida = null;
          setRecuperado(true);
        }
        setTexto(inicial);
        textoRef.current = inicial;
        setRangos(rangosIniciales);
        rangosRef.current = rangosIniciales;
        setGuardadoTexto(partida ?? "");
        guardadoRef.current = partida ?? "";
        setGuardadoEn(servidor !== null && partida !== null ? servidorEn : null);
        await cargarMejora();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo abrir MejoraLab.");
      } finally {
        setCargando(false);
      }
    })();
  }, [id, cargarMejora]);

  const guardar = useCallback(
    async (t: string): Promise<boolean> => {
      setGuardando(true);
      try {
        const res = await fetch(`/api/analisis/${id}/taller`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto: t, rangos: rangosRef.current }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "No se pudo guardar el borrador.");
        guardadoRef.current = t;
        setGuardadoTexto(t);
        setGuardadoEn(data.borrador.actualizadoEn);
        setAviso(null);
        if (textoRef.current === t) borrarRespaldo(id);
        return true;
      } catch (e) {
        setAviso(
          `${e instanceof Error ? e.message : "No se pudo guardar el borrador."} Tus cambios siguen guardados en este navegador; vuelvo a intentarlo cuando escribas de nuevo.`
        );
        return false;
      } finally {
        setGuardando(false);
      }
    },
    [id]
  );

  const sinGuardar = !cargando && texto !== guardadoTexto;

  // Guardado automático: un momento después de la última tecla.
  useEffect(() => {
    if (!sinGuardar) return;
    const t = setTimeout(() => {
      guardar(textoRef.current);
    }, ESPERA_GUARDADO);
    return () => clearTimeout(t);
  }, [texto, sinGuardar, guardar]);

  // Si se sale de la página (otra pestaña, el botón de atrás, cerrar), lo pendiente se manda igual.
  useEffect(() => {
    const mandarPendiente = () => {
      const t = textoRef.current;
      if (!t || t === guardadoRef.current) return;
      fetch(`/api/analisis/${id}/taller`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: t, rangos: rangosRef.current }),
        keepalive: true,
      }).catch(() => {});
    };
    const alOcultar = () => {
      if (document.visibilityState === "hidden") mandarPendiente();
    };
    document.addEventListener("visibilitychange", alOcultar);
    window.addEventListener("pagehide", mandarPendiente);
    return () => {
      document.removeEventListener("visibilitychange", alOcultar);
      window.removeEventListener("pagehide", mandarPendiente);
      mandarPendiente(); // también al ir a otra página de la app
    };
  }, [id]);

  useEffect(() => {
    if (!sinGuardar) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sinGuardar]);

  // Cada tarjeta trae siempre una sugerencia (dic 2026): la del análisis o, si no tenía, la que se escribió aparte.
  const sugerenciasExtra = seguimiento.sugerencias;
  const puntosBase = useMemo(
    () =>
      armarPuntosFlojos(hallazgos, registro?.mapa).map((p) =>
        p.sugerencia || !sugerenciasExtra?.[p.clave] ? p : { ...p, sugerencia: sugerenciasExtra[p.clave] }
      ),
    [hallazgos, registro?.mapa, sugerenciasExtra]
  );

  // Rango de cada punto: el que se viene siguiendo o, si todavía no tiene, el que da la búsqueda de su cita.
  const rangosEfectivos = useMemo(() => {
    const res: Record<string, Rango> = {};
    for (const p of puntosBase) {
      const r = rangos[p.clave] ?? ubicarPunto(texto, p);
      if (r) res[p.clave] = r;
    }
    return res;
  }, [puntosBase, rangos, texto]);

  const puntos = useMemo(() => {
    const conPos = puntosBase.map((p, i) => ({ p, i, pos: rangosEfectivos[p.clave]?.inicio ?? Infinity }));
    conPos.sort((a, b) => a.pos - b.pos || a.i - b.i);
    return conPos.map((x) => x.p);
  }, [puntosBase, rangosEfectivos]);

  // El texto tal como lo vio el análisis, con los párrafos ordenados igual que el borrador: contra él se mide qué
  // cambió el autor.
  const datosSeguimiento = registro?.seguimiento ?? null;
  const textoBase = useMemo(
    () => (datos ? textoInicial(datos.textoAnalizado, Boolean(datosSeguimiento)).texto : ""),
    [datos, datosSeguimiento]
  );

  /** Dónde estaba cada frase en el texto de partida de esta versión (en una versión de seguimiento, lo guardado). */
  const rangoBase = useCallback(
    (p: PuntoFlojo) => {
      const guardado = datosSeguimiento?.rangos[p.clave];
      if (guardado && guardado.fin <= textoBase.length) return guardado;
      return ubicarPunto(textoBase, p);
    },
    [datosSeguimiento, textoBase]
  );

  /** Lo que se manda a revisar de una observación: la frase y el párrafo de antes (los que vio el análisis
   * completo) y los de ahora, con lo que dijo la revisión anterior. null si la frase no se pudo ubicar. */
  const observacionDe = useCallback(
    (p: PuntoFlojo, forzado = false): ObservacionParaRevisar | null => {
      const rBase = rangoBase(p);
      const r = rangosEfectivos[p.clave];
      if (!rBase || !r) return null;
      const pb = parrafoEn(textoBase, rBase.inicio, rBase.fin);
      const pa = parrafoEn(texto, r.inicio, r.fin);
      const za = zonaEn(texto, r.inicio, r.fin);
      const guardado = seguimiento.resultados[p.clave];
      return {
        estadoAnterior: guardado?.estado ?? null,
        comentarioAnterior: guardado?.comentario ?? "",
        forzado,
        clave: p.clave,
        titulo: p.titulo,
        resumen: p.resumen,
        porQue: p.porQue,
        sugerencia: p.sugerencia,
        // Siempre la frase y el párrafo que vio el análisis completo, aunque esta sea una versión de seguimiento.
        fraseOriginal: datosSeguimiento?.originales[p.clave]?.frase ?? textoBase.slice(rBase.inicio, rBase.fin),
        parrafoOriginal: datosSeguimiento?.originales[p.clave]?.parrafo ?? textoBase.slice(pb.inicio, pb.fin),
        fraseActual: texto.slice(r.inicio, r.fin),
        parrafoActual: texto.slice(pa.inicio, pa.fin),
        zonaActual: texto.slice(za.inicio, za.fin).slice(0, TOPE_ZONA),
      };
    },
    [rangoBase, rangosEfectivos, textoBase, texto, seguimiento, datosSeguimiento]
  );

  // Revisión de seguimiento: la lista de observaciones es la de esta corrida y no crece. Cada observación está sin
  // cambios, ya evaluada (y no se volvió a tocar cerca), o cambiada y por evaluar. "Cerca" es su párrafo con el de antes
  // y el de después (dic 2026): a veces lo que arregla una tarjeta es una oración agregada justo antes o después.
  const estados = useMemo(() => {
    const res: Record<string, EstadoPunto> = {};
    for (const p of puntosBase) {
      const rBase = rangoBase(p);
      const r = rangosEfectivos[p.clave];
      if (!rBase || !r) {
        res[p.clave] = { tipo: "sin_base" };
        continue;
      }
      const pa = parrafoEn(texto, r.inicio, r.fin);
      const za = zonaEn(texto, r.inicio, r.fin);
      const zb = zonaEn(textoBase, rBase.inicio, rBase.fin);
      const parrafoActual = texto.slice(pa.inicio, pa.fin);
      const zonaActual = zonaComparable(texto.slice(za.inicio, za.fin));
      const guardado = seguimiento.resultados[p.clave];
      const fraseActual = texto.slice(r.inicio, r.fin);
      if (guardado?.estado === "resuelto") {
        // Candado: lo resuelto queda resuelto aunque cambies su párrafo o su frase. Solo se evalúa otra vez si lo
        // pides con «Evaluarla de nuevo».
        res[p.clave] = {
          tipo: "revisado",
          resultado: guardado,
          cambiadaDespues:
            guardado.fraseRevisada !== undefined &&
            fraseActual.trim() !== "" &&
            normalizarEspacios(guardado.fraseRevisada) !== normalizarEspacios(fraseActual),
        };
        continue;
      }
      if (guardado) {
        // Una evaluación vieja (antes de dic 2026) solo guardó el párrafo: se compara con él.
        const igual =
          guardado.zonaRevisada !== undefined
            ? zonaComparable(guardado.zonaRevisada) === zonaActual
            : normalizarEspacios(guardado.parrafoRevisado) === normalizarEspacios(parrafoActual);
        res[p.clave] = igual
          ? { tipo: "revisado", resultado: guardado }
          : { tipo: "por_revisar", observacion: observacionDe(p)!, anterior: guardado };
        continue;
      }
      res[p.clave] =
        zonaComparable(textoBase.slice(zb.inicio, zb.fin)) === zonaActual
          ? { tipo: "sin_cambios" }
          : { tipo: "por_revisar", observacion: observacionDe(p)! };
    }
    return res;
  }, [puntosBase, texto, rangosEfectivos, seguimiento, rangoBase, textoBase, observacionDe]);

  // Sugerencias para las tarjetas que el análisis dejó sin una: se piden una sola vez, al abrir MejoraLab.
  useEffect(() => {
    if (cargando || sugerenciasPedidas.current || !datos) return;
    const faltan: TarjetaSinSugerencia[] = puntosBase
      .filter((p) => !p.sugerencia)
      .map((p) => {
        const rBase = rangoBase(p);
        const pb = rBase ? parrafoEn(textoBase, rBase.inicio, rBase.fin) : null;
        return {
          clave: p.clave,
          titulo: p.titulo,
          resumen: p.resumen,
          porQue: p.porQue,
          frase: datosSeguimiento?.originales[p.clave]?.frase ?? (rBase ? textoBase.slice(rBase.inicio, rBase.fin) : p.cita),
          parrafo: datosSeguimiento?.originales[p.clave]?.parrafo ?? (pb ? textoBase.slice(pb.inicio, pb.fin) : ""),
        };
      });
    if (faltan.length === 0) return;
    sugerenciasPedidas.current = true;
    (async () => {
      setEscribiendoSugerencias(true);
      try {
        const res = await fetch(`/api/analisis/${id}/taller/sugerencias`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ texto: textoBase, tarjetas: faltan }),
        });
        const data = (res.headers.get("content-type") ?? "").includes("application/json")
          ? await res.json()
          : await leerSse<{ sugerencias: Record<string, string> }>(res);
        if (data?.sugerencias) setSeguimiento((prev) => ({ ...prev, sugerencias: { ...prev.sugerencias, ...data.sugerencias } }));
      } catch {
        // Sin sugerencia la tarjeta funciona igual; se vuelve a intentar la próxima vez que abras MejoraLab.
      } finally {
        setEscribiendoSugerencias(false);
      }
    })();
  }, [cargando, datos, puntosBase, rangoBase, textoBase, datosSeguimiento, id]);

  /** La lista completa, con el estado de cada observación, para guardarla en la versión que crea la revisión. */
  function listaParaVersion() {
    const originales: Record<string, { frase: string; parrafo: string }> = {};
    const lista = puntos.map((p) => {
      const e = estados[p.clave];
      const rBase = rangoBase(p);
      const r = rangosEfectivos[p.clave];
      const heredado = datosSeguimiento?.originales[p.clave];
      if (heredado) originales[p.clave] = heredado;
      else if (rBase) {
        const pb = parrafoEn(textoBase, rBase.inicio, rBase.fin);
        originales[p.clave] = {
          frase: textoBase.slice(rBase.inicio, rBase.fin),
          parrafo: textoBase.slice(pb.inicio, pb.fin),
        };
      }
      return {
        clave: p.clave,
        titulo: p.titulo,
        resumen: p.resumen,
        sugerencia: p.sugerencia,
        fraseOriginal: originales[p.clave]?.frase ?? p.cita,
        fraseActual: r ? texto.slice(r.inicio, r.fin) : "",
        estado: e?.tipo === "revisado" ? e.resultado.estado : e?.tipo === "por_revisar" ? "por_revisar" : "sin_cambios",
        comentario: e?.tipo === "revisado" ? e.resultado.comentario : "",
        ejemplo: e?.tipo === "revisado" ? e.resultado.ejemplo ?? "" : "",
      };
    });
    return { lista, originales };
  }

  const conteo = useMemo(() => {
    const c = { resuelto: 0, a_medias: 0, pendiente: 0, porRevisar: 0 };
    for (const e of Object.values(estados)) {
      if (e.tipo === "revisado") c[e.resultado.estado]++;
      else if (e.tipo === "por_revisar") c.porRevisar++;
      else c.pendiente++;
    }
    return c;
  }, [estados]);

  const marcas = useMemo<Marca[]>(
    () =>
      puntos
        .filter((p) => rangosEfectivos[p.clave])
        .map((p) => {
          const e = estados[p.clave];
          return {
            clave: p.clave,
            clase: p.clase,
            ...rangosEfectivos[p.clave],
            resuelta: e?.tipo === "revisado" && e.resultado.estado === "resuelto",
          };
        }),
    [puntos, rangosEfectivos, estados]
  );
  const ubicados = puntos.filter((p) => rangosEfectivos[p.clave]);
  const sinLugar = puntos.filter((p) => !rangosEfectivos[p.clave]);

  /** Cambia el texto y lleva cada marca a su nuevo lugar. */
  function cambiarTexto(nuevo: string, rangosNuevos?: Record<string, Rango>) {
    const viejo = textoRef.current;
    const r = rangosNuevos ?? reubicarRangos(viejo, nuevo, rangosEfectivos, moverRangos(viejo, nuevo, rangosEfectivos));
    setRangos(r);
    rangosRef.current = r;
    textoRef.current = nuevo;
    setTexto(nuevo);
    escribirRespaldo(id, nuevo, r);
  }

  // Pone cada tarjeta del margen a la altura de su frase; si se pisaría con la de arriba, la baja.
  const acomodar = useCallback(() => {
    const margen = margenRef.current;
    const caja = editorCajaRef.current;
    const alturas = editorRef.current?.alturas();
    if (!margen || !caja || !alturas) return;
    // El texto puede no empezar a la misma altura que el margen (arriba va el título).
    const corrimiento = caja.getBoundingClientRect().top - margen.getBoundingClientRect().top;
    const tarjetas = Array.from(margen.querySelectorAll<HTMLElement>(":scope > [data-clave]"))
      .map((el) => ({ el, y: (alturas[el.dataset.clave ?? ""] ?? 0) + corrimiento }))
      .sort((a, b) => a.y - b.y);
    let libreDesde = 0;
    for (const t of tarjetas) {
      const top = Math.max(t.y - 6, libreDesde);
      t.el.style.top = `${top}px`;
      libreDesde = top + t.el.offsetHeight + SEPARACION;
    }
    margen.style.minHeight = `${libreDesde}px`;
  }, []);

  // Después de cada cambio en pantalla (texto, tarjeta abierta...) se vuelven a acomodar las tarjetas.
  useLayoutEffect(() => {
    acomodar();
  });

  // Y también cuando algo cambia de tamaño sin que React lo sepa (ventana, letra que termina de cargar, una
  // prueba de arreglo que muestra su resultado).
  useEffect(() => {
    if (cargando) return;
    const obs = new ResizeObserver(() => acomodar());
    if (editorCajaRef.current) obs.observe(editorCajaRef.current);
    margenRef.current?.querySelectorAll<HTMLElement>(":scope > [data-clave]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, [cargando, acomodar, ubicados.length, abierta, pruebas]);

  function alternarTarjeta(clave: string) {
    setActiva(clave);
    setAbierta((prev) => (prev === clave ? null : clave));
  }

  function alternarPrueba(clave: string) {
    setPruebas((prev) => {
      const next = new Set(prev);
      if (next.has(clave)) next.delete(clave);
      else next.add(clave);
      return next;
    });
  }

  function actualizarSesion(h: Hallazgo, sesion: MejoraSesionExplicacion | MejoraSesionPasaje) {
    setHallazgos((prev) =>
      prev.map((x) => (x.tipoHallazgo === h.tipoHallazgo && x.id === h.id ? ({ ...x, sesion } as Hallazgo) : x))
    );
  }

  async function pasarAlTexto(clave: string, h: Hallazgo, intentoId: string, arreglo: string): Promise<string | null> {
    const actual = textoRef.current;
    const r = rangosEfectivos[clave];
    let nuevo: string | null = null;
    if (r && r.fin > r.inicio) {
      // La frase que se viene siguiendo, aunque ya la hayas retocado.
      nuevo = actual.slice(0, r.inicio) + arreglo.trim() + actual.slice(r.fin);
    } else {
      const candidatas = [h.cita, aplicadoDe(h)].filter((c): c is string => Boolean(c));
      nuevo = reemplazarEnBorrador(actual, candidatas, arreglo);
    }
    if (nuevo === null) {
      return "No pude ubicar la frase en tu texto (quizá la borraste). Copia tu arreglo y pégalo donde va.";
    }
    const ruta =
      h.tipoHallazgo === "explicacion"
        ? `/api/analisis/${id}/mejora/${h.id}/aplicar`
        : `/api/analisis/${id}/mejora/pasaje/${h.id}/aplicar`;
    const res = await fetch(ruta, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intentoId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return data.error ?? "No se pudo marcar el arreglo.";
    actualizarSesion(h, data.sesion);
    const movidos = moverRangos(actual, nuevo, rangosEfectivos);
    if (r && r.fin > r.inicio) movidos[clave] = { inicio: r.inicio, fin: r.inicio + arreglo.trim().length };
    cambiarTexto(nuevo, movidos);
    return null;
  }

  function volverAlAnalizado() {
    if (!datos) return;
    if (
      !window.confirm(
        "¿Volver al texto tal como se analizó? Se borran todas tus correcciones de este borrador, y eso no se puede deshacer."
      )
    ) {
      return;
    }
    cambiarTexto(textoInicial(datos.textoAnalizado).texto, {});
  }

  async function analizarVersionNueva() {
    if (
      !window.confirm(
        "La revisión completa analiza tu texto desde cero como una versión nueva (unos US$0,50 a 0,60). Puede traer observaciones nuevas, también sobre frases que no tocaste. ¿Seguir?"
      )
    ) {
      return;
    }
    if (texto !== guardadoRef.current && !(await guardar(texto))) return;
    router.push(`/nuevo?version=${id}`);
  }

  /** Revisa UNA tarjeta enseguida y guarda el resultado en esta versión, sin crear una versión nueva. */
  async function revisarUna(p: PuntoFlojo) {
    if (revisandoUna) return;
    const e = estados[p.clave];
    const forzado = e?.tipo === "revisado" && e.resultado.estado === "resuelto";
    const observacion = observacionDe(p, forzado);
    if (!observacion) {
      setErrorUna({ clave: p.clave, texto: "No encuentro esta frase en tu texto, así que no la puedo evaluar." });
      return;
    }
    setRevisandoUna(p.clave);
    setErrorUna(null);
    try {
      if (textoRef.current !== guardadoRef.current) await guardar(textoRef.current);
      const res = await fetch(`/api/analisis/${id}/taller/seguimiento`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: textoRef.current, observaciones: [observacion], soloUna: true }),
      });
      const data = await leerSse<{ seguimiento: Seguimiento }>(res);
      setSeguimiento((prev) => ({ ...data.seguimiento, limiteEvaluaciones: prev.limiteEvaluaciones }));
    } catch (err) {
      setErrorUna({
        clave: p.clave,
        texto: err instanceof Error ? err.message : "No se pudo evaluar esta tarjeta. Intenta de nuevo.",
      });
    } finally {
      setRevisandoUna(null);
    }
  }

  /** Revisa solo las observaciones que cambiaste desde la última revisión. Nunca agrega observaciones nuevas. */
  async function revisarCambios() {
    const observaciones = Object.values(estados).flatMap((e) => (e.tipo === "por_revisar" ? [e.observacion] : []));
    if (revisando || (observaciones.length === 0 && igualAlAnalizado)) return;
    setRevisando(true);
    setAvisoRevision(null);
    try {
      if (textoRef.current !== guardadoRef.current) await guardar(textoRef.current);
      const res = await fetch(`/api/analisis/${id}/taller/seguimiento`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          texto: textoRef.current,
          observaciones,
          ...listaParaVersion(),
          rangos: rangosEfectivos,
        }),
      });
      const data = await leerSse<{
        seguimiento: Seguimiento;
        faltaron?: string[];
        consumo?: Consumo;
        versionId?: string;
      }>(res);
      setSeguimiento((prev) => ({
        ...data.seguimiento,
        evaluaciones: prev.evaluaciones,
        limiteEvaluaciones: prev.limiteEvaluaciones,
      }));
      // La revisión dejó una versión nueva en la Biblioteca: se abre en MejoraLab, con el resultado en cada tarjeta.
      if (data.versionId) {
        router.push(`/analisis/${data.versionId}/mejoralab?revisada=1`);
        return;
      }
      const revisadas = observaciones.length - (data.faltaron?.length ?? 0);
      const costo = data.consumo
        ? ` Costó unos US$${costoEstimadoUsd(data.consumo).toFixed(2).replace(".", ",")}.`
        : "";
      const faltaron = data.faltaron?.length
        ? ` ${data.faltaron.length === 1 ? "Una quedó" : `${data.faltaron.length} quedaron`} sin revisar; puedes volver a pulsar el botón.`
        : "";
      setAvisoRevision(
        `Revisé ${revisadas} ${revisadas === 1 ? "observación" : "observaciones"} que cambiaste.${costo}${faltaron}`
      );
    } catch (e) {
      setAvisoRevision(e instanceof Error ? e.message : "No se pudo hacer la revisión. Intenta de nuevo.");
    } finally {
      setRevisando(false);
    }
  }

  const versionActual = datos?.versiones.find((v) => v.id === id)?.numero ?? 1;
  const igualAlAnalizado = datos ? mismoTextoSalvoEspacios(texto, datos.textoAnalizado) : true;

  function tarjeta(p: PuntoFlojo, enMargen: boolean) {
    const r = rangosEfectivos[p.clave];
    const fraseActual = r ? texto.slice(r.inicio, r.fin) : p.hallazgo ? aplicadoDe(p.hallazgo) ?? "" : "";
    return (
      <TarjetaPunto
        key={p.clave}
        punto={p}
        estado={estados[p.clave]}
        enMargen={enMargen}
        activa={activa === p.clave}
        abierta={abierta === p.clave}
        ubicada={Boolean(r && r.fin > r.inicio)}
        pruebaAbierta={pruebas.has(p.clave)}
        onAlternar={() => alternarTarjeta(p.clave)}
        onUbicar={() => {
          setActiva(p.clave);
          editorRef.current?.ubicar(p.clave);
        }}
        onAlternarPrueba={() => alternarPrueba(p.clave)}
        revisandoEsta={revisandoUna === p.clave}
        errorRevision={errorUna?.clave === p.clave ? errorUna.texto : null}
        onRevisarUna={() => revisarUna(p)}
        escribiendoSugerencia={escribiendoSugerencias}
        evaluacionesRestantes={
          seguimiento.limiteEvaluaciones == null
            ? null
            : Math.max(0, seguimiento.limiteEvaluaciones - (seguimiento.evaluaciones?.[p.clave] ?? 0))
        }
      >
        {p.hallazgo && pruebas.has(p.clave) && (
          <PruebaArreglo
            analisisId={id}
            hallazgo={p.hallazgo}
            cupo={cupo}
            fraseActual={fraseActual}
            onSesion={(s) => actualizarSesion(p.hallazgo!, s)}
            onCupoGastado={() => {
              cargarMejora().catch(() => {});
            }}
            onPasarAlTexto={(h, intentoId, arreglo) => pasarAlTexto(p.clave, h, intentoId, arreglo)}
          />
        )}
      </TarjetaPunto>
    );
  }

  if (cargando) {
    return (
      <div className="container">
        <p className="loading">Abriendo MejoraLab...</p>
      </div>
    );
  }

  if (error || !registro || !datos) {
    return (
      <div className="container">
        <h1 style={{ marginBottom: "1rem" }}>MejoraLab</h1>
        <div className="error-banner">{error ?? "No se pudo abrir MejoraLab."}</div>
        <Link href={`/analisis/${id}`}>
          <button>Ver el reporte</button>
        </Link>
      </div>
    );
  }

  const autorYMedio = [registro.metaAutor, registro.metaMedio, registro.metaFecha].filter(Boolean).join(" · ");

  return (
    <div className="container taller-container">
      <div className="mlab-encabezado">
        <div>
          <h1 style={{ marginBottom: "0.25rem" }}>MejoraLab</h1>
          <p className="quote" style={{ margin: 0 }}>
            {registro.metaTitulo || "(sin título)"} · versión {versionActual}
          </p>
        </div>
        <AyudaMejoraLab />
      </div>

      <div className="taller-versiones">
        {datos.versiones.length > 1 && (
          <>
            <span className="loading">Versiones de este texto:</span>
            {datos.versiones.map((v) =>
              v.id === id ? (
                <span key={v.id} className="mejora-tab activa">
                  v{v.numero}
                </span>
              ) : (
                <Link key={v.id} href={`/analisis/${v.id}/mejoralab`} className="mejora-tab">
                  v{v.numero}
                </Link>
              )
            )}
          </>
        )}
        <a
          href={`/analisis/${id}`}
          target="_blank"
          rel="noopener"
          className="badge-link"
          style={{ marginLeft: "auto" }}
        >
          Ver el reporte de esta versión
        </a>
      </div>

      <p style={{ margin: "0.75rem 0" }}>
        {puntos.length === 0
          ? "El análisis no encontró puntos de mejora en este texto. Puedes corregirlo igual a la derecha."
          : `El análisis encontró ${puntos.length} ${puntos.length === 1 ? "punto de mejora" : "puntos de mejora"}. Esta lista es fija. Toca una tarjeta para ver su sugerencia y corrige tu texto a la derecha: el agente nunca lo cambia por ti. Cuando cambies algo cerca de una tarjeta, aparece en ella «Evaluar el cambio». Todo se guarda solo mientras escribes.`}
      </p>
      {puntos.length > 0 && (
        <p className="mlab-conteo">
          <strong>{conteo.resuelto}</strong> de {puntos.length} {conteo.resuelto === 1 ? "resuelto" : "resueltos"}
          {conteo.a_medias > 0 && ` · ${conteo.a_medias} a medias`}
          {` · ${conteo.pendiente} ${conteo.pendiente === 1 ? "pendiente" : "pendientes"}`}
          {conteo.porRevisar > 0 &&
            ` · ${conteo.porRevisar} ${conteo.porRevisar === 1 ? "cambio" : "cambios"} sin revisar`}
        </p>
      )}
      {registro.seguimiento && (
        <div className="mlab-aviso-version">
          <p style={{ margin: 0 }}>
            {recienRevisada
              ? `Listo: guardé tu texto como versión ${versionActual}. Revisé ${
                  registro.seguimiento.observaciones.filter((o) => o.revisadaAhora).length
                } ${
                  registro.seguimiento.observaciones.filter((o) => o.revisadaAhora).length === 1
                    ? "punto de mejora que cambiaste"
                    : "puntos de mejora que cambiaste"
                }${
                  registro.consumo && registro.consumo.pasos.length > 0
                    ? ` (costó unos US$${costoDePasosUsd(registro.consumo.pasos).toFixed(2).replace(".", ",")})`
                    : ""
                }.`
              : `Esta es la versión ${versionActual}, guardada con una revisión de tus cambios (${hora(
                  registro.seguimiento.fecha
                )}).`}{" "}
            Cada tarjeta muestra si tu cambio resolvió ese punto. Puedes seguir corrigiendo aquí: la lista es la misma.
          </p>
        </div>
      )}
      {recuperado && (
        <p className="warning-note">
          Recuperé cambios que habías hecho en este navegador y que no habían llegado a guardarse. Ya están en el texto.
        </p>
      )}
      {!registro.mapa && (
        <p className="loading" style={{ fontSize: "0.85rem" }}>
          Este análisis no tiene mapa de dependencias, así que solo aparecen las explicaciones y los pasajes.
        </p>
      )}

      {registro.versionAnteriorId && !registro.seguimiento && (
        <details
          className="card"
          id="cambios"
          open={cambiosAbiertos}
          onToggle={(e) => setCambiosAbiertos((e.target as HTMLDetailsElement).open)}
        >
          <summary className="taller-summary">Qué cambió respecto a la versión anterior</summary>
          {cambiosAbiertos && <CambiosDeVersion id={id} />}
        </details>
      )}

      {sinLugar.length > 0 && (
        <div className="mlab-sin-lugar">
          <p className="item-label" style={{ marginBottom: "0.5rem" }}>
            No encontré {sinLugar.length === 1 ? "esta frase" : "estas frases"} en tu texto (el análisis
            {sinLugar.length === 1 ? " la" : " las"} citó con otras palabras). Puedes leer
            {sinLugar.length === 1 ? "la" : "las"} igual:
          </p>
          <div className="mlab-sin-lugar-lista">{sinLugar.map((p) => tarjeta(p, false))}</div>
        </div>
      )}

      <div className="mlab-mesa">
        <div className="mlab-margen" ref={margenRef}>
          {ubicados.map((p) => tarjeta(p, true))}
        </div>
        <div>
          <div className="mlab-documento-cabeza">
            <h2>{registro.metaTitulo || "(sin título)"}</h2>
            {autorYMedio && <p className="quote">{autorYMedio}</p>}
          </div>
          <div ref={editorCajaRef}>
            <EditorMarcado
              ref={editorRef}
              valor={texto}
              onCambio={(t) => cambiarTexto(t)}
              marcas={marcas}
              activa={activa}
              onCursorEnMarca={(clave) => {
                if (!clave) return;
                setActiva(clave);
                setAbierta(clave);
              }}
            />
          </div>
        </div>
      </div>

      <div className="taller-barra">
        <span className="loading">
          {guardando
            ? "Guardando..."
            : sinGuardar
            ? "Guardando en un momento..."
            : guardadoEn
            ? `Todo guardado (${hora(guardadoEn)}).`
            : datos.textoV2
            ? "Es el texto analizado con los arreglos que ya habías aplicado."
            : "Es el texto tal como se analizó."}
        </span>
        <div className="actions" style={{ margin: 0 }}>
          <button disabled={igualAlAnalizado} onClick={volverAlAnalizado}>
            Volver al texto analizado
          </button>
          <button disabled={igualAlAnalizado || guardando || revisando} onClick={analizarVersionNueva}>
            Revisión completa
          </button>
          <button
            className="primary"
            disabled={(conteo.porRevisar === 0 && igualAlAnalizado) || revisando}
            onClick={revisarCambios}
          >
            {revisando ? "Revisando..." : "Revisar mis cambios"}
          </button>
        </div>
        <span className="loading" style={{ fontSize: "0.8rem" }}>
          {conteo.porRevisar > 0
            ? "«Revisar mis cambios» evalúa de una vez todas las tarjetas donde cambiaste algo, no agrega nuevas y guarda tu texto como versión nueva (unos US$0,05 a 0,15)."
            : igualAlAnalizado
            ? registro.seguimiento
              ? "No has cambiado nada desde que se guardó esta versión."
              : "Todavía no cambiaste nada del texto analizado."
            : "Lo que cambiaste ya está revisado: «Revisar mis cambios» solo guarda tu texto como versión nueva, sin costo."}
        </span>
        {avisoRevision && <p className="warning-note">{avisoRevision}</p>}
        {aviso && <p className="warning-note">{aviso}</p>}
      </div>
    </div>
  );
}

function TarjetaPunto({
  punto,
  estado,
  revisandoEsta,
  errorRevision,
  onRevisarUna,
  escribiendoSugerencia,
  evaluacionesRestantes,
  enMargen,
  activa,
  abierta,
  ubicada,
  pruebaAbierta,
  onAlternar,
  onUbicar,
  onAlternarPrueba,
  children,
}: {
  punto: PuntoFlojo;
  estado: EstadoPunto | undefined;
  /** true mientras se evalúa esta tarjeta sola. */
  revisandoEsta: boolean;
  errorRevision: string | null;
  /** Evalúa esta tarjeta enseguida, sin crear versión nueva. */
  onRevisarUna: () => void;
  /** true mientras se escribe la sugerencia de una tarjeta que no traía una. */
  escribiendoSugerencia: boolean;
  /** Cuántas evaluaciones le quedan a esta tarjeta en este texto (null: sin tope, como para un admin). */
  evaluacionesRestantes: number | null;
  enMargen: boolean;
  activa: boolean;
  abierta: boolean;
  ubicada: boolean;
  pruebaAbierta: boolean;
  onAlternar: () => void;
  onUbicar: () => void;
  onAlternarPrueba: () => void;
  children?: React.ReactNode;
}) {
  const detalleTecnico = [punto.porQueTecnico ? punto.porQue : "", punto.detalle ?? ""].filter(Boolean);
  const revisado = estado?.tipo === "revisado" ? estado.resultado : null;
  const resuelto = revisado?.estado === "resuelto";
  const porEvaluar = estado?.tipo === "por_revisar";
  const sinEvaluaciones = evaluacionesRestantes !== null && evaluacionesRestantes <= 0;
  // La última evaluación que no lo dio por resuelto: la de ahora o, si cambiaste algo después, la de antes.
  const ultima = revisado && !resuelto ? revisado : estado?.tipo === "por_revisar" ? estado.anterior ?? null : null;
  // Con una evaluación que dice qué falta, eso es lo nuevo: va arriba, y la observación original queda plegada para no
  // leer lo mismo varias veces.
  const conRevisionNueva = Boolean(ultima && ultima.estado !== "resuelto" && ultima.comentario);

  const sugerencia = punto.sugerencia ? (
    <p>
      <strong>Sugerencia:</strong> {punto.sugerencia}
    </p>
  ) : escribiendoSugerencia ? (
    <p className="loading">Escribiendo una sugerencia para esta tarjeta...</p>
  ) : null;

  const observacionOriginal = (
    <>
      {conRevisionNueva && <p>{punto.resumen}</p>}
      {!punto.porQueTecnico && punto.porQue && <p>{punto.porQue}</p>}
      {sugerencia}
      {detalleTecnico.map((d, i) => (
        <p key={i} className="loading" style={{ fontSize: "0.85rem" }}>
          {d}
        </p>
      ))}
    </>
  );

  return (
    <div
      className={`taller-punto punto-${punto.clase}${enMargen ? " mlab-tarjeta" : ""}${activa ? " activa" : ""}${
        resuelto ? " mlab-resuelta" : ""
      }`}
      data-clave={enMargen ? punto.clave : undefined}
    >
      <button type="button" className="mlab-tarjeta-cabeza" onClick={onAlternar} aria-expanded={abierta}>
        <span className="item-label" style={{ margin: 0 }}>
          <span className={`badge badge-${punto.clase}`}>{punto.titulo}</span>
          {punto.revisarPrimero && <span className="badge">Revisar primero</span>}
          {punto.hallazgo?.sesion?.aplicadoIntentoId && <span className="badge">Arreglo en tu texto</span>}
          {revisado && (
            <span className={`badge badge-seguimiento-${revisado.estado}`}>
              {ETIQUETAS_SEGUIMIENTO[revisado.estado]}
            </span>
          )}
          {porEvaluar && <span className="badge">Cambiaste algo aquí</span>}
        </span>
        <span className={abierta ? "mlab-resumen" : "mlab-resumen mlab-resumen-corto"}>
          {conRevisionNueva ? ultima!.comentario : punto.resumen}
        </span>
      </button>

      {/* «Evaluar el cambio» se ve aunque la tarjeta esté cerrada: aparece apenas cambias su párrafo o los de al lado. */}
      {porEvaluar && sinEvaluaciones && (
        <p className="loading" style={{ margin: "0.5rem 0 0", fontSize: "0.85rem" }}>
          Ya usaste las evaluaciones de esta tarjeta en este texto. Puedes seguir corrigiendo y usar «Revisar mis
          cambios».
        </p>
      )}
      {porEvaluar && !sinEvaluaciones && (
        <div className="actions" style={{ margin: "0.5rem 0 0", alignItems: "center" }}>
          <button
            type="button"
            className="primary"
            disabled={revisandoEsta}
            onClick={onRevisarUna}
            title="Evalúa solo esta tarjeta ahora (1 o 2 centavos)"
          >
            {revisandoEsta ? "Evaluando..." : "Evaluar el cambio"}
          </button>
          {evaluacionesRestantes !== null && (
            <span className="loading" style={{ fontSize: "0.8rem" }}>
              {evaluacionesRestantes === 1 ? "Te queda 1 evaluación" : `Te quedan ${evaluacionesRestantes} evaluaciones`}{" "}
              en esta tarjeta
            </span>
          )}
        </div>
      )}
      {porEvaluar && errorRevision && <p className="warning-note">{errorRevision}</p>}

      {abierta && (
        <div className="mlab-tarjeta-cuerpo">
          {ultima?.ejemplo && ultima.estado !== "resuelto" && (
            <p className="mlab-revision">
              <strong>Una forma de resolverlo:</strong> {ultima.ejemplo}
            </p>
          )}
          {resuelto && (
            <>
              {revisado!.comentario && (
                <p className="mlab-revision">
                  <strong>Por qué quedó resuelto:</strong> {revisado!.comentario}
                </p>
              )}
              <p className="loading" style={{ fontSize: "0.85rem" }}>
                {revisado!.recuperado ? "Lo resolviste en una versión anterior. " : ""}
                {estado?.tipo === "revisado" && estado.cambiadaDespues
                  ? "Cambiaste esta frase después de resolverla. Sigue contando como resuelta."
                  : "Queda así aunque sigas corrigiendo otras partes."}
              </p>
            </>
          )}

          {conRevisionNueva ? (
            <details>
              <summary className="loading" style={{ cursor: "pointer" }}>
                Ver la observación original
              </summary>
              {observacionOriginal}
            </details>
          ) : (
            <>
              {!punto.porQueTecnico && punto.porQue && <p>{punto.porQue}</p>}
              {sugerencia}
              {detalleTecnico.length > 0 && (
                <details>
                  <summary className="loading" style={{ cursor: "pointer" }}>
                    Ver el detalle del análisis
                  </summary>
                  {detalleTecnico.map((d, i) => (
                    <p key={i} className="loading" style={{ fontSize: "0.85rem" }}>
                      {d}
                    </p>
                  ))}
                </details>
              )}
            </>
          )}

          {!porEvaluar && revisandoEsta && <p className="loading">Evaluando esta tarjeta...</p>}
          {!porEvaluar && errorRevision && <p className="warning-note">{errorRevision}</p>}

          <div className="actions" style={{ marginTop: "0.5rem" }}>
            {ubicada && <button onClick={onUbicar}>Seleccionar la frase</button>}
            {punto.hallazgo && (
              <button className={pruebaAbierta ? undefined : "primary"} onClick={onAlternarPrueba}>
                {pruebaAbierta ? "Cerrar la prueba" : "Probar mi arreglo"}
              </button>
            )}
          </div>
          {resuelto && !revisandoEsta && !sinEvaluaciones && (
            <button
              type="button"
              className="mlab-enlace"
              onClick={onRevisarUna}
              title="Evalúa solo esta tarjeta otra vez (1 o 2 centavos)"
            >
              ¿No estás de acuerdo? Evaluarla de nuevo
            </button>
          )}
          {children}
        </div>
      )}
    </div>
  );
}
