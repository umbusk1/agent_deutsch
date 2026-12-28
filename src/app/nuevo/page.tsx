"use client";

import { AvisoMejoraLab, marcarAvisoMejoraLab } from "@/components/AvisoMejoraLab";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useSetAppChrome } from "@/lib/appChrome";
import { Loader } from "@/components/Loader";
import { Ayuda } from "@/components/Ayuda";
import { inicioDeFrase, limpiarCodigos, etiquetaAfirmacion } from "@/lib/codigos";
import { MapaDependencias as VistaMapa } from "@/components/MapaDependencias";
import { ReporteMarkdown } from "@/components/ReporteMarkdown";
import { descargarReporteHtml } from "@/lib/descargaReporte";
import { eslabonMasDebil, mapaAMarkdown, sugerenciasAMarkdown } from "@/lib/mapa";
import { describirConsumoPasos, type ConsumoPaso } from "@/lib/consumo";
import type { Supervision } from "@/lib/supervisor";
import { SupervisionAdmin } from "@/components/SupervisionAdmin";
import {
  ETIQUETA_CAMPO_VEREDICTO,
  ETIQUETAS_VEREDICTO,
  ETIQUETAS_MECANISMO,
  ETIQUETAS_TIPO_PROBLEMA,
  ETIQUETAS_RESULTADO_VARIANTE,
  ETIQUETA_NO_CUENTA,
  ETIQUETAS_RELACION,
  ETIQUETAS_DESCARTADA,
  ETIQUETAS_ALCANCE,
  ETIQUETA_ALGO_NUEVO,
} from "@/lib/etiquetas";
import type {
  Explicacion,
  Descartada,
  Problema,
  VarianteAceptada,
  VarianteDescartada,
  Veredicto,
  ProblemaNuevo,
  Relacion,
  PasajePersuasivo,
  Alcance,
  IdentificacionExplicacion,
  MapaDependencias,
  CandidatoProblema,
} from "@/lib/types";

const STEP_LABELS = ["Texto", "Problema", "Explicación", "Test", "Consecuencia", "Reporte"];

const MENSAJES_PROBLEMA = [
  "Buscando el conflicto que organiza el texto...",
  "Distinguiendo un tema de un problema real...",
  "Revisando si el autor deja preguntas sin resolver...",
];

const MENSAJES_EXPLICACION = [
  "Buscando explicaciones genuinas para cada problema...",
  "Separando narración de explicación...",
  "Chequeando si cada explicación conecta con el problema central...",
];

const MENSAJES_TEST_VARIANTES = [
  "Buscando pasajes que piden lealtad en vez de razones...",
  "Generando variantes de cada explicación...",
  "Cambiando motivos y mecanismos, uno a la vez...",
  "Separando ingenio de descalificación...",
  "Dibujando qué afirmación necesita a cuál...",
];

const MENSAJES_TEST_VEREDICTOS = [
  "Poniendo a prueba cada variante...",
  "Viendo si el problema sobrevive el cambio de detalles...",
  "Redactando los resultados...",
];

const MENSAJES_CONSECUENCIA = [
  "Buscando qué preguntas nuevas abre cada explicación firme...",
  "Evaluando si el alcance de la explicación es amplio o limitado...",
  "Comparando explicaciones entre sí...",
  "Buscando relaciones de competencia o complemento...",
];

const MENSAJES_REPORTE = [
  "Redactando la sección de explicaciones...",
  "Redactando la sección de persuasión...",
  "Ensamblando introducción y cierre...",
  "Guardando en la biblioteca...",
];

// ---- Modo guiado / modo experto (Sprint 3) ----
// Guiado: después de confirmar, los pasos corren solos uno tras otro y se ve una barra de avance con la explicación
// de cada etapa; al final aparece el reporte. Experto: el recorrido de siempre, con una pausa para revisar y editar
// después de cada paso. La elección se recuerda en este navegador.
type Modo = "guiado" | "experto";
const CLAVE_MODO = "agenteDeutsch.modo";
let modoEnMemoria: Modo = "guiado";
const oyentesModo = new Set<() => void>();
function leerModo(): Modo {
  try {
    const guardado = window.localStorage.getItem(CLAVE_MODO);
    if (guardado === "guiado" || guardado === "experto") return guardado;
  } catch {
    // Sin almacenamiento disponible (modo privado estricto): se usa lo elegido en esta visita.
  }
  return modoEnMemoria;
}
function guardarModo(modo: Modo) {
  modoEnMemoria = modo;
  try {
    window.localStorage.setItem(CLAVE_MODO, modo);
  } catch {
    // Igual queda en memoria para esta visita.
  }
  oyentesModo.forEach((avisar) => avisar());
}
function suscribirModo(avisar: () => void) {
  oyentesModo.add(avisar);
  return () => {
    oyentesModo.delete(avisar);
  };
}

// Las seis etapas que corren solas en modo guiado, en el orden en que corren. Cada una dice en palabras simples qué
// está haciendo el agente mientras se espera.
type Fase = "problema" | "explicacion" | "test" | "resultados" | "consecuencia" | "reporte";
const ETAPAS_GUIADAS: { fase: Fase; titulo: string; detalle: string }[] = [
  {
    fase: "problema",
    titulo: "Buscar la pregunta",
    detalle:
      "Lee el texto completo y busca la pregunta que intenta responder: algo que no cuadra entre lo que se esperaría y lo que pasa, o dos ideas que no pueden ser ciertas a la vez.",
  },
  {
    fase: "explicacion",
    titulo: "Encontrar las explicaciones",
    detalle:
      "Para cada pregunta, busca si el texto da una respuesta de verdad, y la separa de lo que solo narra, describe u opina.",
  },
  {
    fase: "test",
    titulo: "Poner a prueba",
    detalle:
      "Arma explicaciones rivales cambiando una pieza a la vez (la causa, el motivo o el eslabón que hace el trabajo, no el ejemplo). Al mismo tiempo busca pasajes que presionan al lector y dibuja qué afirmación necesita a cuál.",
  },
  {
    fase: "resultados",
    titulo: "Ver qué resiste",
    detalle:
      "Compara cada explicación con sus rivales. Si ninguna rival funciona igual de bien, la explicación queda firme; si cualquiera sirve igual, queda frágil.",
  },
  {
    fase: "consecuencia",
    titulo: "Mirar las consecuencias",
    detalle:
      "Para las explicaciones que resistieron, busca qué preguntas nuevas abren y hasta dónde llega la idea. También mira si las explicaciones compiten entre sí o se complementan.",
  },
  {
    fase: "reporte",
    titulo: "Escribir el reporte",
    detalle:
      "Redacta el reporte final en palabras sencillas, un segundo modelo lo relee contra el texto y el mapa para corregir errores, y lo guarda en la Biblioteca.",
  },
];

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

const ACCENT_MAP: Record<string, string> = {
  á: "a", é: "e", í: "i", ó: "o", ú: "u", ü: "u", ñ: "n",
  Á: "a", É: "e", Í: "i", Ó: "o", Ú: "u", Ü: "u", Ñ: "n",
};

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Home() {
  const [step, setStep] = useState(0);
  const [furthestStep, setFurthestStep] = useState(0);
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [metaFecha, setMetaFecha] = useState("");
  const [metaAutor, setMetaAutor] = useState("");
  const [metaMedio, setMetaMedio] = useState("");
  const [metaTitulo, setMetaTitulo] = useState("");

  const [quota, setQuota] = useState<{
    isAdmin?: boolean;
    unlimited: boolean;
    limit?: number;
    remaining?: number;
  } | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);

  // Modo "versión nueva" (Editar y volver a analizar): llega con ?version=<id del análisis a editar>. El texto
  // de esa versión se carga acá y se edita en la misma caja de siempre; todo el resto del flujo es el mismo
  // de un análisis nuevo. Se lee de window.location en un efecto (no con useSearchParams) para no necesitar
  // un límite de Suspense en toda la página.
  const [versionDeId, setVersionDeId] = useState<string | null>(null);
  const [versionTextoBase, setVersionTextoBase] = useState("");
  const [guardadoId, setGuardadoId] = useState<string | null>(null);

  // Analizar el mismo texto desde cero, como uno nuevo (dic 2026, pedido de Moisés): deja de ser una versión del
  // análisis de antes. Sirve, por ejemplo, para volver a analizar un texto cuyas versiones se eliminaron.
  function analizarComoTextoNuevo() {
    setVersionDeId(null);
    setVersionTextoBase("");
    window.history.replaceState(null, "", "/nuevo");
  }
  const [guardadoVersionNumero, setGuardadoVersionNumero] = useState<number | null>(null);

  // Sin pregunta clara: si el Paso 1 no acepta ningún problema genuino, el análisis se detiene ahí, pero ya no
  // como un rechazo seco (Sprint 3): se muestra lo que el agente sí encontró (las preguntas que consideró y por qué
  // las descartó), y se puede seguir con una de ellas o con una pregunta propia, o apelar.
  const [rejected, setRejected] = useState(false);
  const [candidatos, setCandidatos] = useState<CandidatoProblema[]>([]);
  const [preguntaElegida, setPreguntaElegida] = useState<number | "propia" | null>(null);
  const [preguntaPropia, setPreguntaPropia] = useState("");

  const modoElegido = useSyncExternalStore<Modo>(suscribirModo, leerModo, () => "guiado");
  // El selector Guiado / Experto es solo para el admin (dic 2026, pedido de Moisés); los demás usan siempre el modo
  // guiado, aunque en este navegador haya quedado guardado otro.
  const modo: Modo = quota?.isAdmin ? modoElegido : "guiado";
  // Qué etapa falló por última vez, para ofrecer reintentar solo esa (lo ya hecho se conserva).
  const [faseFallida, setFaseFallida] = useState<Fase | null>(null);
  // Resultados ya recibidos de las llamadas que corren en paralelo (Test y Consecuencia): si una falla y la otra
  // no, el reintento solo repite la que falló. Se usan únicamente al reintentar; una corrida normal pide todo de nuevo.
  const resultadosPreviosRef = useRef<Map<string, unknown>>(new Map());
  // Modo guiado: la última posición (paso + fase de Test) desde la que se lanzó sola la etapa siguiente, para no
  // lanzarla dos veces.
  const ultimaAutoRef = useRef<string | null>(null);
  const [apelacionTexto, setApelacionTexto] = useState("");
  const [apelacionEnviando, setApelacionEnviando] = useState(false);
  const [apelacionEnviada, setApelacionEnviada] = useState(false);
  const [apelacionError, setApelacionError] = useState<string | null>(null);

  useEffect(() => {
    const idVersion = new URLSearchParams(window.location.search).get("version");
    if (!idVersion) return;
    fetch(`/api/analisis/${idVersion}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error || !data.texto) {
          setError(data.error ?? "Ese análisis no tiene el texto guardado, así que no se puede editar.");
          return;
        }
        setVersionDeId(idVersion);
        setVersionTextoBase(data.texto);
        setTexto(data.texto);
        // Si viene de MejoraLab, parte del borrador guardado allí (Sprint 5).
        fetch(`/api/analisis/${idVersion}/taller`)
          .then((res) => res.json())
          .then((t) => {
            if (typeof t?.borrador?.texto === "string" && t.borrador.texto.trim()) setTexto(t.borrador.texto);
          })
          .catch(() => {});
        setMetaFecha(data.metaFecha ?? "");
        setMetaAutor(data.metaAutor ?? "");
        setMetaMedio(data.metaMedio ?? "");
        setMetaTitulo(data.metaTitulo ?? "");
      })
      .catch(() => setError("No se pudo cargar el análisis que quieres editar."));
  }, []);

  useEffect(() => {
    fetch("/api/usage")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) setQuota(data);
      })
      .catch(() => {
        // Sin cuota visible, el límite real igual se aplica del lado del servidor.
      });
  }, []);

  const [explicaciones, setExplicaciones] = useState<Explicacion[]>([]);
  const [descartadas, setDescartadas] = useState<Descartada[]>([]);
  const [excluidas, setExcluidas] = useState<Set<string>>(new Set());

  const [pasajesPersuasivos, setPasajesPersuasivos] = useState<PasajePersuasivo[]>([]);
  const [pasajesExcluidos, setPasajesExcluidos] = useState<Set<string>>(new Set());
  // Pasajes que step1b no pudo clasificar con confianza (desglose que no reconstruía su cita) y excluyó — ver
  // step1b/route.ts. Se muestra en el checkpoint Test y viaja a step7/guardado para que la sección de
  // persuasión no afirme "no se encontraron pasajes" cuando en realidad algo quedó sin revisar.
  const [pasajesDescartados, setPasajesDescartados] = useState(0);

  // Mapa de dependencias: lectura aparte del texto entero (ver api/mapa/route.ts). Si falla, el resto del
  // análisis sigue igual: se guarda el error para decirlo en la pantalla Test en vez de tirar todo el paso.
  const [mapa, setMapa] = useState<MapaDependencias | null>(null);
  const [mapaError, setMapaError] = useState<string | null>(null);

  const [problemas, setProblemas] = useState<Problema[]>([]);
  const [problemasExcluidos, setProblemasExcluidos] = useState<Set<string>>(new Set());

  const [variantesAceptadas, setVariantesAceptadas] = useState<VarianteAceptada[]>([]);
  const [variantesDescartadas, setVariantesDescartadas] = useState<VarianteDescartada[]>([]);
  const [variantesExcluidas, setVariantesExcluidas] = useState<Set<string>>(new Set());
  // Antes se descartaba después de construir el prompt de variantes (ver IdentificacionExplicacion en
  // types.ts) — ahora viaja hasta el guardado final, como campo opcional nuevo del análisis.
  const [identificaciones, setIdentificaciones] = useState<IdentificacionExplicacion[]>([]);

  const [veredictos, setVeredictos] = useState<Veredicto[]>([]);
  // Dentro de "Test", separa la fase de revisar variantes (antes de pedir veredictos, el único corte
  // que protege gasto real) de la fase donde los veredictos ya están listos para revisar.
  const [veredictosCalculados, setVeredictosCalculados] = useState(false);

  const [problemasNuevos, setProblemasNuevos] = useState<ProblemaNuevo[]>([]);
  const [problemasNuevosExcluidos, setProblemasNuevosExcluidos] = useState<Set<string>>(new Set());
  const [alcances, setAlcances] = useState<Alcance[]>([]);

  const [relaciones, setRelaciones] = useState<Relacion[]>([]);
  const [reporte, setReporte] = useState("");
  // Envuelve el reporte en pantalla: la descarga con mapa copia de aquí el texto con formato y el dibujo.
  const reporteRef = useRef<HTMLDivElement>(null);
  const [guardadoEstado, setGuardadoEstado] = useState<"guardando" | "ok" | "error" | null>(null);

  // Consumo de Claude de este análisis: cada paso corrido, incluidas las repeticiones (también se pagan). Se
  // lleva en un ref para poder guardarlo al final sin esperar a que React actualice el estado; el estado solo
  // sirve para mostrar el total en pantalla.
  const consumosRef = useRef<ConsumoPaso[]>([]);
  const [consumoPasos, setConsumoPasos] = useState<ConsumoPaso[]>([]);
  // Arreglos que el supervisor aplicó al reporte (ver supervisor.ts). Solo se muestran si quien analiza es admin.
  const [supervision, setSupervision] = useState<Supervision | null>(null);

  async function callApi<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error ?? "Error inesperado.");
    return data as T;
  }

  // Los Pasos 1 y 7 responden con Server-Sent Events (heartbeats + un evento final) en vez de JSON
  // directo, para mantener la conexión viva durante las llamadas largas a Claude.
  async function callApiStream<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const data = await res.json().catch(() => null);
      throw new Error(data?.error ?? "Error inesperado.");
    }
    if (!res.body) {
      throw new Error("El servidor no devolvió una respuesta.");
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    // Distingue un fallo real de red (reader.read() rechaza) de un stream que terminó limpio (done:true) sin
    // haber entregado nunca un payload válido — antes ambos casos caían en el mismo mensaje genérico
    // ("La conexión se cerró..."), que confundía una desconexión real con un handler que responde sin llamar
    // a enviar() (ver el bug de producción de step6, 2026-10-01: ahí no había fallo de red alguno).
    let recibioBytes = false;

    for (;;) {
      let done: boolean;
      let value: Uint8Array | undefined;
      try {
        ({ done, value } = await reader.read());
      } catch {
        throw new Error(
          recibioBytes
            ? "Se perdió la conexión con el servidor mientras se recibía el reporte. Intenta de nuevo."
            : "No se pudo conectar con el servidor. Intenta de nuevo."
        );
      }
      if (done) break;
      recibioBytes = true;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex: number;
      while ((sepIndex = buffer.indexOf("\n\n")) !== -1) {
        const rawEvent = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);

        const dataLine = rawEvent.split("\n").find((line) => line.startsWith("data:"));
        if (!dataLine) continue; // heartbeat ": ping" u otro comentario, ignorar

        const payload = JSON.parse(dataLine.slice(5).trim());
        if (payload.error) throw new Error(payload.error);
        if (payload.consumo && typeof payload.consumo === "object") {
          consumosRef.current = [...consumosRef.current, payload.consumo as ConsumoPaso];
          setConsumoPasos(consumosRef.current);
        }
        return payload as T;
      }
    }

    throw new Error("El servidor terminó la conexión sin enviar ningún resultado. Intenta de nuevo.");
  }

  function toggleSet(set: Set<string>, id: string, setter: (s: Set<string>) => void) {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setter(next);
  }

  // Al empezar cualquier etapa: limpia el error anterior y la marca de etapa fallida.
  function comenzarFase() {
    setLoading(true);
    setError(null);
    setFaseFallida(null);
    ultimaAutoRef.current = null;
  }

  function fallarFase(fase: Fase, e: unknown) {
    setError(e instanceof Error ? e.message : "Error inesperado.");
    setFaseFallida(fase);
  }

  // Llama a la ruta o, si es un reintento y esa misma llamada (mismos datos) ya había salido bien, reusa su
  // resultado. Toda llamada que sale bien queda guardada para un posible reintento.
  async function conPrevio<T>(clave: string, reintento: boolean, llamar: () => Promise<T>): Promise<T> {
    const previos = resultadosPreviosRef.current;
    if (reintento && previos.has(clave)) return previos.get(clave) as T;
    const resultado = await llamar();
    previos.set(clave, resultado);
    return resultado;
  }

  // Mapa de dependencias (dic 2026): se pide apenas hay problemas, mientras el lector los revisa, porque el paso
  // de explicaciones se ancla a sus afirmaciones (ver explicacionPrompt). Se guarda la promesa por texto: el paso
  // de explicaciones y la entrada a "Test" usan el mismo mapa, sin pagarlo dos veces. Si falla, se olvida, para
  // que un reintento lo vuelva a pedir; el análisis sigue sin él.
  const mapaPedidoRef = useRef<{ texto: string; promesa: Promise<{ mapa: MapaDependencias | null; error: string | null }> } | null>(null);
  function pedirMapa(textoMapa: string) {
    if (mapaPedidoRef.current?.texto === textoMapa) return mapaPedidoRef.current.promesa;
    const promesa = callApiStream<{ mapa: MapaDependencias }>("/api/mapa", { texto: textoMapa }).then(
      (d) => ({ mapa: d.mapa, error: null as string | null }),
      (e: unknown) => {
        if (mapaPedidoRef.current?.promesa === promesa) mapaPedidoRef.current = null;
        return { mapa: null, error: e instanceof Error ? e.message : "Error inesperado." };
      }
    );
    mapaPedidoRef.current = { texto: textoMapa, promesa };
    return promesa;
  }

  // Espera a que terminen todas las llamadas en paralelo (así las que salen bien quedan guardadas aunque otra
  // falle) y recién entonces informa el primer error, si lo hubo.
  async function todas<T extends readonly unknown[]>(promesas: { [K in keyof T]: Promise<T[K]> }): Promise<T> {
    const resultados = await Promise.allSettled(promesas);
    const fallo = resultados.find((r) => r.status === "rejected");
    if (fallo && fallo.status === "rejected") throw fallo.reason;
    return resultados.map((r) => (r as PromiseFulfilledResult<unknown>).value) as unknown as T;
  }

  // Deja todo listo para seguir desde estos problemas: invalida lo que dependía de una corrida anterior.
  function seguirDesdeProblemas(nuevos: Problema[]) {
    // El mapa no depende de los problemas, solo del texto: se pide ya (o se reusa si es el mismo texto).
    void pedirMapa(texto);
    setProblemas(nuevos);
    setProblemasExcluidos(new Set());
    setExplicaciones([]);
    setDescartadas([]);
    setExcluidas(new Set());
    setMapa(null);
    setMapaError(null);
    setPasajesPersuasivos([]);
    setPasajesExcluidos(new Set());
    setVariantesAceptadas([]);
    setVariantesDescartadas([]);
    setVeredictos([]);
    setVeredictosCalculados(false);
    setProblemasNuevos([]);
    setAlcances([]);
    setRelaciones([]);
    setReporte("");
    setStep(1);
    setFurthestStep(1);
  }

  async function runStep1() {
    if (!texto.trim()) return;
    comenzarFase();
    // Un Paso 1 nuevo es un análisis nuevo: el conteo de consumo empieza de cero, y no hay resultados previos que
    // reusar.
    consumosRef.current = [];
    setConsumoPasos([]);
    setSupervision(null);
    resultadosPreviosRef.current = new Map();
    try {
      const data = await callApiStream<{ problemas: Problema[]; candidatos?: CandidatoProblema[] }>(
        "/api/step1",
        versionDeId ? { texto, versionDeId } : { texto }
      );
      // La llamada ya se hizo y ya consumió cupo real, haya o no problema — se refleja siempre. Una versión
      // nueva no gasta el cupo de análisis (gasta el de Mejora, que se descuenta en el servidor).
      if (!versionDeId) {
        setQuota((prev) =>
          prev && !prev.unlimited && typeof prev.remaining === "number"
            ? { ...prev, remaining: Math.max(0, prev.remaining - 1) }
            : prev
        );
      }

      if (data.problemas.length === 0) {
        setCandidatos(data.candidatos ?? []);
        setPreguntaElegida(data.candidatos && data.candidatos.length > 0 ? 0 : "propia");
        setRejected(true);
        return;
      }

      seguirDesdeProblemas(data.problemas);
    } catch (e) {
      fallarFase("problema", e);
    } finally {
      setLoading(false);
    }
  }

  async function enviarApelacion() {
    if (!apelacionTexto.trim()) return;
    setApelacionEnviando(true);
    setApelacionError(null);
    try {
      await callApi("/api/apelar", { texto, justificacion: apelacionTexto });
      setApelacionEnviada(true);
    } catch (e) {
      setApelacionError(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setApelacionEnviando(false);
    }
  }

  // "Seguir de todos modos": el lector elige una de las preguntas que el agente consideró, o escribe la suya, y el
  // análisis sigue desde ahí como si el Paso 1 la hubiera encontrado. No gasta otro análisis del cupo.
  const preguntaParaSeguir =
    preguntaElegida === "propia"
      ? preguntaPropia.trim()
      : preguntaElegida !== null
      ? candidatos[preguntaElegida]?.enunciado ?? ""
      : "";

  function seguirConPregunta() {
    if (!preguntaParaSeguir) return;
    setRejected(false);
    setError(null);
    setFaseFallida(null);
    seguirDesdeProblemas([{ id: "PR1", tipo: "maestro", enunciado: preguntaParaSeguir }]);
  }

  async function runStep2() {
    const problemasActivos = problemas.filter((p) => !problemasExcluidos.has(p.id));
    comenzarFase();
    try {
      // Las explicaciones se anclan al mapa; si el mapa falló, se buscan sin él, como antes.
      const mapaData = await pedirMapa(texto);
      const sueltas = new Set(mapaData.mapa?.detallesSueltos.map((d) => d.afirmacionId) ?? []);
      const afirmaciones = mapaData.mapa?.afirmaciones.map((a) => ({
        id: a.id,
        enunciado: a.enunciado,
        necesita: a.necesita,
        llega: a.llegaALoQueSeExplica,
        suelta: sueltas.has(a.id),
        cita: a.cita,
      }));
      const data = await callApiStream<{ explicaciones: Explicacion[]; descartadas: Descartada[] }>(
        "/api/step2",
        afirmaciones?.length ? { texto, problemas: problemasActivos, afirmaciones } : { texto, problemas: problemasActivos }
      );
      setProblemas(problemasActivos);
      setExplicaciones(data.explicaciones);
      setDescartadas(data.descartadas);
      setExcluidas(new Set());
      setMapa(mapaData.mapa);
      setMapaError(mapaData.error);
      setPasajesPersuasivos([]);
      setPasajesExcluidos(new Set());
      setVariantesAceptadas([]);
      setVariantesDescartadas([]);
      setVeredictos([]);
      setVeredictosCalculados(false);
      setProblemasNuevos([]);
      setAlcances([]);
      setRelaciones([]);
      setReporte("");
      setStep(2);
      setFurthestStep(2);
    } catch (e) {
      fallarFase("explicacion", e);
    } finally {
      setLoading(false);
    }
  }

  // Entrada a "Test": Persuasión (independiente del texto, no depende de qué explicaciones queden
  // activas) y Variantes (sí depende de las explicaciones activas) no dependen una de la otra —
  // corren en paralelo. El motor sigue haciendo las mismas dos llamadas de siempre; lo que cambia es
  // que el usuario ve una sola pantalla ("Test") en vez de dos.
  async function runTest(reintento = false) {
    const explicacionesActivas = explicaciones.filter((e) => !excluidas.has(e.id));
    if (explicacionesActivas.length === 0) return; // sin explicaciones no hay nada que poner a prueba (ver pantalla 2)
    comenzarFase();
    try {
      // El mapa corre en paralelo con los otros dos, pero su error se atrapa aparte: un mapa que falla no
      // debe impedir ver la persuasión ni las variantes.
      // El mismo mapa que usó el paso de explicaciones (si falló, pedirMapa lo vuelve a intentar).
      const mapaPromesa = pedirMapa(texto);
      const [pasajesData, variantesData, mapaData] = await todas([
        conPrevio(`step1b|${texto}`, reintento, () =>
          callApiStream<{ pasajesPersuasivos: PasajePersuasivo[]; pasajesDescartados?: number }>("/api/step1b", { texto })
        ),
        conPrevio(`step3|${JSON.stringify({ texto, explicacionesActivas, problemas })}`, reintento, () =>
          callApiStream<{
            variantesAceptadas: VarianteAceptada[];
            variantesDescartadas: VarianteDescartada[];
            identificaciones: IdentificacionExplicacion[];
          }>("/api/step3", { texto, explicaciones: explicacionesActivas, problemas })
        ),
        mapaPromesa,
      ] as const);
      setMapa(mapaData.mapa);
      setMapaError(mapaData.error);
      setExplicaciones(explicacionesActivas);
      setPasajesPersuasivos(pasajesData.pasajesPersuasivos);
      setPasajesExcluidos(new Set());
      setPasajesDescartados(pasajesData.pasajesDescartados ?? 0);
      setVariantesAceptadas(variantesData.variantesAceptadas);
      setVariantesDescartadas(variantesData.variantesDescartadas);
      setIdentificaciones(variantesData.identificaciones);
      setVariantesExcluidas(new Set());
      setVeredictos([]);
      setVeredictosCalculados(false);
      setProblemasNuevos([]);
      setAlcances([]);
      setRelaciones([]);
      setReporte("");
      setStep(3);
      setFurthestStep(3);
    } catch (e) {
      fallarFase("test", e);
    } finally {
      setLoading(false);
    }
  }

  // Segunda fase, dentro de "Test": el único corte manual que se conserva — las variantes excluidas
  // aquí nunca llegan a pedir veredicto (a diferencia de las demás exclusiones de la app, que solo se
  // aplican, de forma cosmética, al armar el reporte final).
  async function runVeredictos() {
    const activas = variantesAceptadas.filter((v) => !variantesExcluidas.has(v.id));
    comenzarFase();
    try {
      const data = await callApiStream<{ veredictos: Veredicto[] }>("/api/step4", {
        texto,
        explicaciones,
        problemas,
        variantesAceptadas: activas,
        identificaciones,
        // Con el mapa, un veredicto Firme baja a Parcialmente firme si el mapa marca un paso débil dentro de las
        // afirmaciones en que se apoya la explicación (ver step4/route.ts).
        ...(mapa ? { mapa } : {}),
      });
      setVariantesAceptadas(activas);
      setVeredictos(data.veredictos);
      setVeredictosCalculados(true);
      setProblemasNuevos([]);
      setAlcances([]);
      setRelaciones([]);
      setReporte("");
    } catch (e) {
      fallarFase("resultados", e);
    } finally {
      setLoading(false);
    }
  }

  // Entrada a "Consecuencia": Preguntas nuevas/Alcance y Relaciones no se necesitan entre sí (Relaciones
  // solo usa explicaciones y problemas), así que corren en paralelo, igual que Persuasión+Variantes.
  async function runConsecuencia(reintento = false) {
    comenzarFase();
    try {
      const [nuevosData, relacionesData] = await todas([
        conPrevio(`step5|${JSON.stringify({ texto, explicaciones, problemas, veredictos })}`, reintento, () =>
          callApiStream<{ problemasNuevos: ProblemaNuevo[]; alcances: Alcance[] }>("/api/step5", {
            texto,
            explicaciones,
            problemas,
            veredictos,
          })
        ),
        conPrevio(`step6|${JSON.stringify({ explicaciones, problemas })}`, reintento, () =>
          callApiStream<{ relaciones: Relacion[] }>("/api/step6", { explicaciones, problemas })
        ),
      ] as const);
      setProblemasNuevos(nuevosData.problemasNuevos);
      setProblemasNuevosExcluidos(new Set());
      setAlcances(nuevosData.alcances);
      setRelaciones(relacionesData.relaciones);
      setReporte("");
      setStep(4);
      setFurthestStep(4);
    } catch (e) {
      fallarFase("consecuencia", e);
    } finally {
      setLoading(false);
    }
  }

  async function runStep7() {
    const pasajesActivos = pasajesPersuasivos.filter((p) => !pasajesExcluidos.has(p.id));
    const problemasNuevosActivos = problemasNuevos.filter((p) => !problemasNuevosExcluidos.has(p.id));
    comenzarFase();
    try {
      const data = await callApiStream<{
        reporte: string;
        sugerenciasAdicionales?: { sobre: string; sugerencia: string }[];
      }>("/api/step7", {
        texto,
        explicaciones,
        problemas,
        veredictos,
        problemasNuevos: problemasNuevosActivos,
        relaciones,
        pasajesPersuasivos: pasajesActivos,
        alcances,
        pasajesDescartados,
        variantesDescartadas,
        // El cierre lee la sección del mapa para que "Cómo mejorar el texto" cubra también los hallazgos de las
        // otras secciones (ver step7EnsamblajePrompt).
        seccionMapa: mapa ? mapaAMarkdown(mapa) : null,
      });
      // Título en negrita + demás metadata (si hay) antes del resumen neutral que ya trae el reporte —
      // se hornea acá, una sola vez, para que se vea igual en la vista en vivo, en Biblioteca y al
      // descargar, sin repetir esta lógica en cada lugar donde se muestra el reporte.
      const metaLinea = [metaAutor, metaMedio, metaFecha].filter((v) => v.trim()).join(" · ");
      // La sección del mapa se agrega en código, sin otra llamada a Claude, para que diga lo mismo que el dibujo.
      // Su lista "Cómo mejorar el texto" suma las sugerencias que el cierre agregó para hallazgos sin cubrir.
      const adicionales = data.sugerenciasAdicionales ?? [];
      const seccionFinal = mapa ? mapaAMarkdown(mapa, adicionales, false) : sugerenciasAMarkdown(adicionales);
      const seccionMapa = seccionFinal ? `\n\n${seccionFinal}` : "";
      // Supervisor (ver supervisor.ts): un segundo modelo relee el cuerpo del reporte contra el texto y el mapa y
      // el código aplica sus arreglos puntuales. Si falla, el reporte sigue tal cual: nunca bloquea el reporte.
      const cuerpo = `${data.reporte}${seccionMapa}`;
      let cuerpoFinal = cuerpo;
      let supervisionFinal: Supervision;
      try {
        const revisado = await callApiStream<{ reporte: string; supervision?: Supervision }>("/api/supervisor", {
          texto,
          reporte: cuerpo,
          mapa,
          explicaciones,
          veredictos,
        });
        if (revisado.reporte?.trim()) cuerpoFinal = revisado.reporte;
        supervisionFinal = revisado.supervision ?? { aplicados: [], descartados: [] };
      } catch (e) {
        supervisionFinal = {
          aplicados: [],
          descartados: [],
          nota: `El supervisor no pudo revisar el reporte: ${e instanceof Error ? e.message : "error desconocido"}`,
        };
      }
      setSupervision(supervisionFinal);
      const reporteConEncabezado = `**${metaTitulo.trim()}**${metaLinea ? `\n${metaLinea}` : ""}\n\n${cuerpoFinal}`;
      setPasajesPersuasivos(pasajesActivos);
      setProblemasNuevos(problemasNuevosActivos);
      setReporte(reporteConEncabezado);
      setStep(5);
      setFurthestStep(5);

      // Guardado en la biblioteca compartida: no bloquea ni revierte la vista del reporte si falla —
      // el usuario ya tiene su reporte y puede descargarlo igual; el estado se refleja de forma discreta.
      setGuardadoEstado("guardando");
      try {
        const guardado = await callApi<{ id: string; versionNumero?: number }>("/api/analisis", {
          ...(versionDeId ? { versionAnteriorId: versionDeId } : {}),
          metaFecha,
          metaAutor,
          metaMedio,
          metaTitulo,
          reporte: reporteConEncabezado,
          tripletas: buildTripletas(),
          problemas,
          explicaciones,
          texto,
          veredictos,
          problemasNuevos: problemasNuevosActivos,
          relaciones,
          alcances,
          pasajesPersuasivos: pasajesActivos,
          pasajesDescartados,
          identificaciones,
          ...(mapa ? { mapa } : {}),
          ...(consumosRef.current.length > 0 ? { consumo: { pasos: consumosRef.current } } : {}),
          supervision: supervisionFinal,
        });
        setGuardadoId(guardado.id);
        setGuardadoVersionNumero(guardado.versionNumero ?? null);
        setGuardadoEstado("ok");
      } catch {
        setGuardadoEstado("error");
      }
    } catch (e) {
      fallarFase("reporte", e);
    } finally {
      setLoading(false);
    }
  }

  function slugify(value: string): string {
    return value
      .split("")
      .map((ch) => ACCENT_MAP[ch] ?? ch)
      .join("")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40);
  }

  function buildFilenameBase(): string {
    const parts = [metaFecha, metaAutor, metaMedio, metaTitulo].map(slugify).filter(Boolean);
    return parts.length > 0 ? parts.join("-") : "analisis";
  }

  function buildMetaHeader(): string {
    const lines: string[] = [];
    if (metaFecha.trim()) lines.push(`Fecha: ${metaFecha.trim()}`);
    if (metaAutor.trim()) lines.push(`Autor: ${metaAutor.trim()}`);
    if (metaMedio.trim()) lines.push(`Medio: ${metaMedio.trim()}`);
    if (metaTitulo.trim()) lines.push(`Título: ${metaTitulo.trim()}`);
    return lines.length > 0 ? lines.join("\n") + "\n\n---\n\n" : "";
  }

  function buildTripletas(): string {
    const lines: string[] = ["# Glosario", ""];
    for (const p of problemas) lines.push(`${p.id} (${p.tipo}): ${p.enunciado}`);
    for (const e of explicaciones) lines.push(`${e.id}: ${e.resumen}`);
    for (const e of explicaciones) lines.push(`${e.id} (mecanismo general): ${e.mecanismoGeneral}`);
    for (const e of explicaciones) {
      if (e.puente.laguna) lines.push(`${e.id} (laguna de puente): ${e.puente.justificacion}`);
    }
    for (const v of variantesAceptadas) lines.push(`${v.id} (${v.tipo}): ${v.descripcion}`);
    for (const n of problemasNuevos) lines.push(`${n.id}: ${n.enunciado}`);
    for (const a of alcances) lines.push(`${a.explicacionId} (alcance): ${a.justificacion}`);
    for (const m of pasajesPersuasivos) lines.push(`${m.id}: ${m.cita}`);

    lines.push("", "# Tripletas", "");
    for (const m of pasajesPersuasivos) {
      lines.push(`${m.id} --usa_mecanismo--> ${m.mecanismo}`);
      for (const t of m.tecnicas) lines.push(`${m.id} --tecnica--> ${t}`);
    }
    for (const e of explicaciones) {
      const p = problemas.find((p) => p.id === e.problemaId);
      if (p) lines.push(`${e.id} --resuelve--> ${p.id}`);
      if (e.puente.laguna) lines.push(`${e.id} --tiene_laguna_de_puente--> true`);
    }
    for (const v of variantesAceptadas) {
      lines.push(`${v.id} --es_variante_de--> ${v.explicacionId}`);
      const veredicto = veredictos.find((ve) => ve.explicacionId === v.explicacionId);
      const resultado = veredicto?.resultadosVariantes.find((r) => r.varianteId === v.id);
      const explicacionDeVariante = explicaciones.find((e) => e.id === v.explicacionId);
      const problema = explicacionDeVariante
        ? problemas.find((p) => p.id === explicacionDeVariante.problemaId)
        : undefined;
      if (resultado && problema) {
        lines.push(`${v.id} --${resultado.resultado}--> ${problema.id}`);
      }
    }
    for (const ve of veredictos) {
      lines.push(`${ve.explicacionId} --tiene_veredicto--> ${ve.veredicto}`);
      if (ve.resisteConocimientoNuevo) {
        lines.push(`${ve.explicacionId} --resiste_conocimiento_nuevo--> ${ve.resisteConocimientoNuevo.resultado}`);
      }
    }
    for (const a of alcances) {
      lines.push(`${a.explicacionId} --tiene_alcance--> ${a.tipo}`);
    }
    for (const n of problemasNuevos) {
      lines.push(`${n.explicacionId} --genera--> ${n.id}`);
      lines.push(`${n.id} --reconocido_por_autor--> ${n.reconocidoPorAutor}`);
    }
    for (const r of relaciones) {
      lines.push(`${r.explicacionAId} --${r.tipo}--> ${r.explicacionBId}`);
    }
    if (mapa) {
      lines.push("", "# Mapa de dependencias", "");
      for (const a of mapa.afirmaciones) lines.push(`${a.id}: ${a.enunciado}`);
      for (const a of mapa.afirmaciones) {
        for (const dep of a.necesita) lines.push(`${dep} --hace_falta_para--> ${a.id}`);
        if (a.llegaALoQueSeExplica) lines.push(`${a.id} --llega_a--> lo_que_se_explica`);
      }
      for (const d of mapa.detallesSueltos) lines.push(`${d.afirmacionId} --es--> detalle_suelto`);
      for (const s of mapa.saltos) lines.push(`${s.afirmacionId} --le_falta--> ${s.piezaFaltante}`);
      for (const f of mapa.flechasFlojas) lines.push(`${f.desde} --flecha_floja--> ${f.hacia}`);
      for (const e of mapa.eslabones ?? []) lines.push(`${e.desde} --eslabon_${e.tipo}--> ${e.hacia}`);
      for (const ex of explicaciones) for (const a of ex.apoyos ?? []) lines.push(`${ex.id} --se_apoya_en--> ${a}`);
      const debil = eslabonMasDebil(mapa);
      if (debil) {
        lines.push(
          debil.clase === "salto"
            ? `${debil.saltoId} --eslabon_mas_debil--> ${debil.afirmacionId}`
            : `${debil.desde} --eslabon_mas_debil--> ${debil.hacia}`
        );
      }
    }
    return lines.join("\n");
  }

  const wordCount = texto.trim() ? texto.trim().split(/\s+/).length : 0;

  // Cómo se nombra en pantalla cada código interno de este análisis (PR1, E2, V3...): por el inicio de su frase.
  const nombres = useMemo(() => {
    const n: Record<string, string> = {};
    for (const p of problemas) n[p.id] = inicioDeFrase(p.enunciado);
    for (const e of explicaciones) n[e.id] = inicioDeFrase(e.resumen);
    for (const v of variantesAceptadas) n[v.id] = inicioDeFrase(v.descripcion);
    for (const m of pasajesPersuasivos) n[m.id] = inicioDeFrase(m.cita);
    for (const q of problemasNuevos) n[q.id] = inicioDeFrase(q.enunciado);
    for (const a of mapa?.afirmaciones ?? []) n[a.id] = etiquetaAfirmacion(a.id).toLowerCase();
    return n;
  }, [problemas, explicaciones, variantesAceptadas, pasajesPersuasivos, problemasNuevos, mapa]);
  const sinCodigos = (texto: string) => limpiarCodigos(texto, nombres);

  const explicacionesActivasCount = explicaciones.filter((e) => !excluidas.has(e.id)).length;
  // El texto plantea preguntas, pero no da ninguna explicación que se pueda poner a prueba (o se excluyeron
  // todas): se señala en la pantalla 2 en vez de seguir hacia un error.
  const sinExplicaciones = step === 2 && explicacionesActivasCount === 0;

  // Modo guiado en marcha: se está en la etapa más avanzada (no revisando una anterior), el análisis ya empezó y
  // todavía no hay reporte. En ese estado se muestra la pantalla de avance en vez de las de revisión.
  const guiadoActivo =
    modo === "guiado" &&
    !rejected &&
    !sinExplicaciones &&
    step < 5 &&
    step === furthestStep &&
    (furthestStep >= 1 || (step === 0 && loading));

  // Índice (0-5) de la etapa que está corriendo o por correr, según en qué paso se está.
  const etapaActual = step === 0 ? 0 : step === 1 ? 1 : step === 2 ? 2 : step === 3 ? (veredictosCalculados ? 4 : 3) : step === 4 ? 5 : 6;

  const correrFase: Record<Fase, (reintento?: boolean) => void> = {
    problema: () => runStep1(),
    explicacion: () => runStep2(),
    test: (reintento) => runTest(reintento),
    resultados: () => runVeredictos(),
    consecuencia: (reintento) => runConsecuencia(reintento),
    reporte: () => runStep7(),
  };

  function reintentar() {
    if (faseFallida) correrFase[faseFallida](true);
  }

  // Modo guiado: cuando una etapa termina bien, lanza sola la siguiente. Se lanza fuera del render (setTimeout) y
  // una sola vez por posición; si una etapa falla, se detiene hasta que se reintente.
  useEffect(() => {
    if (!guiadoActivo || loading || error || step === 0) return;
    const posicion = `${step}-${veredictosCalculados}`;
    if (ultimaAutoRef.current === posicion) return;
    const fase = ETAPAS_GUIADAS[etapaActual]?.fase;
    if (!fase) return;
    ultimaAutoRef.current = posicion;
    setTimeout(() => correrFase[fase](false), 0);
  });

  // Hay trabajo en curso desde que arranca el Paso 1 hasta que aparece el reporte: cerrar la pestaña o salir de la
  // página lo pierde, así que se avisa antes.
  // (Un texto sin explicaciones termina en la pantalla 2: ahí ya no hay nada en curso que perder.)
  const textoSinExplicaciones = furthestStep === 2 && explicaciones.length === 0 && !loading;
  const trabajoEnCurso = !rejected && !textoSinExplicaciones && reporte === "" && (loading || furthestStep >= 1);
  useEffect(() => {
    if (!trabajoEnCurso) return;
    function avisar(e: BeforeUnloadEvent) {
      e.preventDefault();
      // Algunos navegadores todavía piden esto para mostrar el aviso.
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [trabajoEnCurso]);

  const mensajesProcesando =
    step === 0
      ? MENSAJES_PROBLEMA
      : step === 1
      ? MENSAJES_EXPLICACION
      : step === 2
      ? MENSAJES_TEST_VARIANTES
      : step === 3 && !veredictosCalculados
      ? MENSAJES_TEST_VEREDICTOS
      : step === 3
      ? MENSAJES_CONSECUENCIA
      : MENSAJES_REPORTE;

  useSetAppChrome(
    {
      steps: STEP_LABELS,
      activeIndex: step,
      furthestIndex: furthestStep,
      loading: loading || (guiadoActivo && !error),
      onStepClick: (i) => {
        setError(null);
        setFaseFallida(null);
        setStep(i);
      },
    },
    rejected
      ? null
      : guiadoActivo
      ? loading
        ? { mode: "procesando", messages: mensajesProcesando }
        : null
      : loading
      ? step === 3 && !veredictosCalculados
        ? null // step 3 antes de veredictosCalculados: ese loading queda inline, ver más abajo
        : { mode: "procesando", messages: mensajesProcesando }
      : step === 0
      ? {
          mode: "esperando",
          label: "Comenzar análisis",
          onClick: () => setShowConfirm(true),
          disabled:
            !texto.trim() ||
            !metaTitulo.trim() ||
            (versionDeId ? texto.trim() === versionTextoBase.trim() : quota?.remaining === 0),
        }
      : step === 1
      ? { mode: "esperando", label: "Continuar", onClick: () => runStep2() }
      : step === 2
      ? { mode: "esperando", label: "Continuar", onClick: () => runTest(), disabled: explicacionesActivasCount === 0 }
      : step === 3 && veredictosCalculados
      ? { mode: "esperando", label: "Continuar", onClick: () => runConsecuencia() }
      : step === 4
      ? { mode: "esperando", label: "Generar reporte final", onClick: () => runStep7() }
      : null,
    trabajoEnCurso
  );

  // Interruptor entre los dos modos. Cambiar a experto en plena marcha deja terminar la etapa en curso y se detiene
  // ahí para revisar; cambiar a guiado desde una pantalla de revisión sigue solo desde ese punto.
  const interruptorModo = (
    <div className="modo-interruptor">
      <span className="modo-botones" role="group" aria-label="Modo de análisis">
        <button type="button" aria-pressed={modo === "guiado"} onClick={() => guardarModo("guiado")}>
          Guiado
        </button>
        <button type="button" aria-pressed={modo === "experto"} onClick={() => guardarModo("experto")}>
          Experto
        </button>
      </span>
      <span className="modo-descripcion">
        {modo === "guiado"
          ? "El agente hace todos los pasos solo y te muestra el avance. Al final ves el reporte, y puedes volver a mirar cada paso."
          : "Al terminar cada paso, el agente se detiene para que revises, corrijas o excluyas lo que no te interese antes de seguir."}
      </span>
    </div>
  );

  const avisoReintento = error && faseFallida && (
    <div className="error-banner">
      <p style={{ marginBottom: "0.6rem" }}>{error}</p>
      <p style={{ marginBottom: "0.6rem" }}>
        Lo que ya estaba hecho se conserva: puedes reintentar solo este paso, sin empezar el análisis de nuevo.
      </p>
      <div className="actions" style={{ marginTop: 0, justifyContent: "flex-start" }}>
        <button className="primary" disabled={loading} onClick={reintentar}>
          Reintentar este paso
        </button>
      </div>
    </div>
  );

  if (rejected) {
    return (
      <div className="container">
        <div className="card">
          <h2>Este texto no tiene una pregunta clara para analizar</h2>
          <p>
            El agente no encontró en el texto una pregunta que intente responder: algo que no cuadre entre lo que se
            esperaría y lo que pasa, o dos ideas que no puedan ser ciertas a la vez. Sin una pregunta así, no hay
            explicaciones que poner a prueba. Eso no quiere decir que el texto esté mal: puede ser una narración, una
            descripción o una opinión sin un &ldquo;por qué&rdquo; detrás.
          </p>

          {candidatos.length > 0 && (
            <>
              <h3>Lo que el agente sí encontró</h3>
              <p className="loading" style={{ marginBottom: "0.75rem" }}>
                Estas son las preguntas que consideró y por qué no las tomó como la pregunta del texto. Si crees que
                una sí lo es, elígela y sigue con ella.
              </p>
            </>
          )}
          {candidatos.map((c, i) => (
            <label className="item checkbox-row" key={i} style={{ alignItems: "flex-start", color: "inherit" }}>
              <input
                type="radio"
                name="pregunta"
                checked={preguntaElegida === i}
                onChange={() => setPreguntaElegida(i)}
                style={{ marginTop: "0.3rem" }}
              />
              <span>
                <span style={{ display: "block" }}>{c.enunciado}</span>
                {c.motivo && (
                  <span className="loading" style={{ display: "block", fontSize: "0.85rem" }}>
                    Por qué no la tomó: {c.motivo}
                  </span>
                )}
              </span>
            </label>
          ))}
          <label className="item checkbox-row" style={{ alignItems: "flex-start", color: "inherit" }}>
            <input
              type="radio"
              name="pregunta"
              checked={preguntaElegida === "propia"}
              onChange={() => setPreguntaElegida("propia")}
              style={{ marginTop: "0.3rem" }}
            />
            <span style={{ flex: 1 }}>
              <span style={{ display: "block" }}>Escribir la pregunta yo</span>
              {preguntaElegida === "propia" && (
                <textarea
                  value={preguntaPropia}
                  onChange={(e) => setPreguntaPropia(e.target.value)}
                  placeholder="ej. ¿Por qué subieron tanto los alquileres si los sueldos casi no subieron?"
                  style={{ marginTop: "0.4rem" }}
                />
              )}
            </span>
          </label>
          <div className="actions">
            <button onClick={() => window.location.reload()}>Analizar otro texto</button>
            <button className="primary" disabled={!preguntaParaSeguir} onClick={seguirConPregunta}>
              Seguir con esta pregunta
            </button>
          </div>
          <p className="loading" style={{ marginTop: "0.5rem" }}>
            Seguir no gasta otro análisis de tu cupo: el agente busca las explicaciones que el texto da para esa
            pregunta y continúa como siempre.
          </p>

          <h3 style={{ marginTop: "1.5rem" }}>¿Crees que el agente se equivocó?</h3>
          {!apelacionEnviada ? (
            <>
              <p className="loading" style={{ marginBottom: "0.5rem" }}>
                Puedes apelar: cuéntanos qué pregunta crees que el texto sí plantea. Si la apelación se acepta, se te
                devuelve el análisis que se usó.
              </p>
              <textarea
                value={apelacionTexto}
                onChange={(e) => setApelacionTexto(e.target.value)}
                placeholder="Explica qué conflicto o pregunta crees que el texto sí plantea..."
              />
              {apelacionError && <div className="error-banner">{apelacionError}</div>}
              <div className="actions">
                <button disabled={apelacionEnviando || !apelacionTexto.trim()} onClick={enviarApelacion}>
                  {apelacionEnviando ? "Enviando..." : "Enviar apelación"}
                </button>
              </div>
            </>
          ) : (
            <p>
              Tu apelación fue enviada. Si se acepta, se te avisará por correo y se te devolverá el análisis que se
              usó.
            </p>
          )}
        </div>
      </div>
    );
  }

  // Modo guiado en marcha: una sola pantalla con la barra de avance y la explicación de cada etapa.
  if (guiadoActivo) {
    const hechas = Math.min(etapaActual, ETAPAS_GUIADAS.length);
    const porcentaje = Math.round(((hechas + (error ? 0 : 0.5)) / ETAPAS_GUIADAS.length) * 100);
    const maestro = problemas.find((p) => p.tipo === "maestro") ?? problemas[0];
    const cuenta = (clave: Veredicto["veredicto"]) => veredictos.filter((v) => v.veredicto === clave).length;
    const resumenResultados = (["DificilDeVariar", "Mixta", "FacilDeVariar", "SinSustitutoGenuino"] as const)
      .filter((clave) => cuenta(clave) > 0)
      .map((clave) => `${cuenta(clave)} ${ETIQUETAS_VEREDICTO[clave].toLowerCase()}`)
      .join(", ");
    const lograda: Record<Fase, string> = {
      problema: maestro
        ? `${plural(problemas.length, "pregunta encontrada", "preguntas encontradas")}. La central: “${maestro.enunciado}”`
        : "",
      explicacion: `${plural(explicaciones.length, "explicación", "explicaciones")} para poner a prueba${
        descartadas.length > 0 ? `; ${plural(descartadas.length, "pasaje quedó aparte", "pasajes quedaron aparte")} porque no explica` : ""
      }.`,
      test: `${plural(variantesAceptadas.length, "explicación rival armada", "explicaciones rivales armadas")} y ${plural(
        pasajesPersuasivos.length,
        "pasaje que presiona al lector",
        "pasajes que presionan al lector"
      )}.`,
      resultados: resumenResultados ? `Resultados: ${resumenResultados}.` : "",
      consecuencia: `${plural(problemasNuevos.length, "pregunta nueva", "preguntas nuevas")} y ${plural(
        relaciones.length,
        "relación",
        "relaciones"
      )} entre explicaciones.`,
      reporte: "",
    };

    return (
      <div className="container">
        {quota?.isAdmin && interruptorModo}
        <div className="card">
          <h2 style={{ marginTop: 0 }}>{metaTitulo.trim() || "Análisis en curso"}</h2>
          <p className="loading" style={{ marginBottom: "0.25rem" }}>
            {error
              ? `Se detuvo en la etapa ${Math.min(etapaActual + 1, ETAPAS_GUIADAS.length)} de ${ETAPAS_GUIADAS.length}.`
              : `Etapa ${Math.min(etapaActual + 1, ETAPAS_GUIADAS.length)} de ${ETAPAS_GUIADAS.length}. Puede tardar varios minutos; deja esta pestaña abierta mientras tanto.`}
          </p>
          <div
            className="avance-barra"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={porcentaje}
            aria-label="Avance del análisis"
          >
            <div className="avance-barra-relleno" style={{ width: `${porcentaje}%` }} />
          </div>

          {avisoReintento}

          <ol className="avance-etapas">
            {ETAPAS_GUIADAS.map((etapa, i) => {
              const estado = i < etapaActual ? "hecha" : i === etapaActual ? "actual" : "pendiente";
              return (
                <li key={etapa.fase} className={`avance-etapa avance-etapa-${estado}`}>
                  <span className="avance-marca" aria-hidden="true">
                    {estado === "hecha" ? "✓" : i + 1}
                  </span>
                  <span>
                    <span className="avance-etapa-titulo">{etapa.titulo}</span>
                    {estado === "actual" && <span className="avance-etapa-detalle">{etapa.detalle}</span>}
                    {estado === "hecha" && lograda[etapa.fase] && (
                      <span className="avance-etapa-detalle">{sinCodigos(lograda[etapa.fase])}</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>

          <p className="loading" style={{ marginTop: "0.5rem", marginBottom: 0 }}>
            ¿Prefieres revisar lo que encontró antes de seguir? Cambia a <strong>Experto</strong> arriba: el agente
            termina la etapa en curso y se detiene ahí.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      {quota?.isAdmin && (step === 0 || (step < 5 && step === furthestStep && !loading)) && interruptorModo}
      {avisoReintento || (error && <div className="error-banner">{error}</div>)}

      {step === 0 && (
        <div className="card">
          <h2>{versionDeId ? "Edita el texto y vuelve a analizarlo" : "Pega el texto de opinión a analizar"}</h2>
          {versionDeId && (
            <p className="loading" style={{ marginBottom: "0.75rem" }}>
              Estás creando una versión nueva de este texto. Cambia lo que quieras (el título o la pregunta, una
              explicación, una frase). El análisis se hace completo, desde cero, y al final podrás compararlo con la
              versión anterior.
            </p>
          )}
          <textarea
            className="big"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Pega aquí el artículo o ensayo..."
          />
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
              gap: "0.6rem",
              marginTop: "1rem",
            }}
          >
            <div>
              <div className="item-label">
                <span>Fecha del artículo (opcional)</span>
              </div>
              {/* Selector de fecha: guarda AAAA-MM-DD, que es lo que usa la Biblioteca para agrupar por mes. Una
                  fecha vieja escrita a mano en otro formato se sigue mostrando como texto para no perderla. */}
              <input
                type={!metaFecha || /^\d{4}-\d{2}-\d{2}$/.test(metaFecha) ? "date" : "text"}
                value={metaFecha}
                onChange={(e) => setMetaFecha(e.target.value)}
              />
            </div>
            <div>
              <div className="item-label">
                <span>Autor (opcional)</span>
              </div>
              <input
                type="text"
                value={metaAutor}
                onChange={(e) => setMetaAutor(e.target.value)}
                placeholder="ej. Ana García"
              />
            </div>
            <div>
              <div className="item-label">
                <span>Medio (opcional)</span>
              </div>
              <input
                type="text"
                value={metaMedio}
                onChange={(e) => setMetaMedio(e.target.value)}
                placeholder="ej. El País"
              />
            </div>
            <div>
              <div className="item-label">
                <span>Título corto</span>
              </div>
              <input
                type="text"
                value={metaTitulo}
                onChange={(e) => setMetaTitulo(e.target.value)}
                placeholder="ej. La crisis migratoria"
              />
            </div>
          </div>
          {/* Obligatorio: la Biblioteca es compartida entre los 3 usuarios, y un "(sin título)" ahí genera
              confusión real para los otros dos, no solo para quien corrió el análisis. */}
          {!metaTitulo.trim() && (
            <p className="loading" style={{ marginTop: "0.5rem" }}>
              El título es obligatorio — la Biblioteca lo usa para identificar el análisis frente a los demás usuarios.
            </p>
          )}
          {versionDeId && texto.trim() === versionTextoBase.trim() && (
            <div style={{ marginTop: "0.5rem" }}>
              <p className="loading" style={{ marginBottom: "0.5rem" }}>
                Todavía no has cambiado nada del texto: no hay una versión nueva que analizar. Si quieres analizar
                este mismo texto desde cero, como uno nuevo, puedes hacerlo (cuenta como un análisis de tu cupo).
              </p>
              <button type="button" onClick={analizarComoTextoNuevo}>
                Analizarlo como texto nuevo
              </button>
            </div>
          )}
          {!versionDeId && quota && !quota.unlimited && (
            <p className="loading" style={{ marginTop: "0.75rem" }}>
              {quota.remaining === 0
                ? `Ya usaste tus ${quota.limit} análisis de esta semana. El cupo se reinicia el próximo lunes.`
                : `Te quedan ${quota.remaining} de ${quota.limit} análisis esta semana.`}
            </p>
          )}
          {showConfirm && !loading && (
            <div className="card" style={{ marginTop: "1rem", borderColor: "var(--accent)" }}>
              <h3>Confirma antes de empezar</h3>
              <p style={{ color: "var(--muted)", fontSize: "0.85rem", marginBottom: "0.5rem" }}>
                Tu texto tiene aproximadamente <strong>{wordCount}</strong> palabras. El análisis
                funciona mejor con artículos de hasta ~1,900 palabras; con textos más largos puede
                tardar más y costar más.
              </p>
              <p style={{ marginBottom: "1rem" }}>
                {versionDeId
                  ? "Vas a crear una versión nueva de este texto. Cuenta contra tu cupo de Mejora (no contra el de análisis), y reabrir el mismo texto esta semana no vuelve a gastarlo — ¿es la versión que quieres analizar?"
                  : quota && !quota.unlimited
                  ? `Te quedan ${quota.remaining} de ${quota.limit} análisis esta semana. Vas a usar uno con este texto — ¿es el que quieres analizar?`
                  : "Vas a iniciar un análisis con este texto — ¿es el que quieres analizar?"}
              </p>
              <div className="actions">
                <button onClick={() => setShowConfirm(false)}>Cancelar</button>
                <button
                  className="primary"
                  disabled={loading}
                  onClick={() => {
                    setShowConfirm(false);
                    runStep1();
                  }}
                >
                  Confirmar y analizar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {step === 1 && (
        <div className="card">
          <h2>
            Problema que plantea el texto
            <Ayuda clave="problema" />
          </h2>
          <p className="loading" style={{ marginBottom: "1rem" }}>
            Detectado antes de buscar ninguna explicación. Poda o edita los que no te interesen — el
            siguiente paso solo busca explicaciones para los problemas que queden activos.
          </p>
          {problemas.map((p) => (
            <div className="item" key={p.id} style={{ opacity: problemasExcluidos.has(p.id) ? 0.5 : 1 }}>
              <div className="item-label">
                <span>
                  <span className="badge">{ETIQUETAS_TIPO_PROBLEMA[p.tipo]}</span>
                  <Ayuda clave="tipoProblema" />
                </span>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={problemasExcluidos.has(p.id)}
                    onChange={() => toggleSet(problemasExcluidos, p.id, setProblemasExcluidos)}
                  />
                  Excluir
                </label>
              </div>
              <textarea
                value={p.enunciado}
                disabled={problemasExcluidos.has(p.id)}
                onChange={(ev) =>
                  setProblemas((prev) =>
                    prev.map((x) => (x.id === p.id ? { ...x, enunciado: ev.target.value } : x))
                  )
                }
              />
            </div>
          ))}
        </div>
      )}

      {step === 2 && (
        <div className="card">
          <h2>
            Explicaciones candidatas
            <Ayuda clave="explicacion" />
          </h2>
          {explicaciones.length === 0 ? (
            <div className="warning-note">
              <p style={{ marginBottom: "0.5rem" }}>
                El texto plantea {problemas.length === 1 ? "una pregunta" : "preguntas"}, pero no da ninguna explicación
                que se pueda poner a prueba: no ofrece un &ldquo;por qué&rdquo; con piezas que se puedan cambiar.
                {descartadas.length > 0 && " Abajo está lo que parecía explicación y por qué quedó aparte."}
              </p>
              <p style={{ marginBottom: "0.5rem" }}>
                Eso ya es un hallazgo sobre el texto: deja su pregunta sin responder. Sin explicaciones, el agente no
                puede seguir con la prueba ni armar el reporte.
              </p>
              <div className="actions" style={{ marginTop: 0, justifyContent: "flex-start" }}>
                <button onClick={() => window.location.reload()}>Analizar otro texto</button>
              </div>
            </div>
          ) : (
            explicacionesActivasCount === 0 && (
              <p className="warning-note">
                Excluiste todas las explicaciones. Deja al menos una activa para poder seguir con la prueba.
              </p>
            )
          )}
          {explicaciones.map((e) => {
            const problema = problemas.find((p) => p.id === e.problemaId);
            return (
              <div className="item" key={e.id}>
                <div className="item-label">
                  <span className="loading">Responde al problema:</span>
                  <label className="checkbox-row">
                    <input
                      type="checkbox"
                      checked={excluidas.has(e.id)}
                      onChange={() => toggleSet(excluidas, e.id, setExcluidas)}
                    />
                    Excluir del análisis
                  </label>
                </div>
                {problema && <div className="quote">&ldquo;{problema.enunciado}&rdquo;</div>}
                <div className="quote">&ldquo;{e.cita}&rdquo;</div>
                <div className="item-label" style={{ marginTop: "0.5rem" }}>
                  <span>
                    La regla que usa
                    <Ayuda clave="regla" />
                  </span>
                </div>
                <textarea
                  value={e.mecanismoGeneral}
                  onChange={(ev) =>
                    setExplicaciones((prev) =>
                      prev.map((x) => (x.id === e.id ? { ...x, mecanismoGeneral: ev.target.value } : x))
                    )
                  }
                />
                <div className="item-label" style={{ marginTop: "0.5rem" }}>
                  <span>
                    Cómo la aplica aquí
                    <Ayuda clave="aplicacion" />
                  </span>
                </div>
                <textarea
                  value={e.resumen}
                  onChange={(ev) =>
                    setExplicaciones((prev) =>
                      prev.map((x) => (x.id === e.id ? { ...x, resumen: ev.target.value } : x))
                    )
                  }
                />
                {e.puente.laguna && (
                  <p className="warning-note" style={{ marginTop: "0.5rem" }}>
                    Conexión sin argumentar
                    <Ayuda clave="conexionSinArgumentar" />: {sinCodigos(e.puente.justificacion)}
                  </p>
                )}
              </div>
            );
          })}

          {descartadas.length > 0 && (
            <div className="discarded-list">
              <h3>
                Descartado (no son explicaciones)
                <Ayuda clave="descartado" />
              </h3>
              {descartadas.map((d, i) => (
                <div className="item" key={i}>
                  <div className="quote">&ldquo;{d.cita}&rdquo;</div>
                  <div>
                    <span className="badge">{ETIQUETAS_DESCARTADA[d.tipo] ?? d.tipo}</span> {sinCodigos(d.motivo)}
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      )}

      {step === 3 && (
        <div className="card">
          <h2>
            Test: persuasión, variantes y resultados
            <Ayuda clave="pasoTest" />
          </h2>

          <h3>
            Pasajes que presionan al lector
            <Ayuda clave="persuasion" />
          </h3>
          <p className="loading" style={{ marginBottom: "1rem" }}>
            Lectura aparte de los problemas y las explicaciones: busca pasajes que le piden al lector dejar de cuestionar
            una afirmación (por lealtad, urgencia, autoridad, tabú o vergüenza anticipada), y si esa carga
            reemplaza al argumento o solo lo acompaña.
          </p>
          {pasajesPersuasivos.length === 0 && (
            <p className="loading">No se encontraron pasajes que presionen al lector de esta manera.</p>
          )}
          {pasajesDescartados > 0 && (
            <p className="warning-note">
              {pasajesDescartados === 1
                ? "1 pasaje no se pudo clasificar con confianza y quedó fuera de esta revisión."
                : `${pasajesDescartados} pasajes no se pudieron clasificar con confianza y quedaron fuera de esta revisión.`}
            </p>
          )}
          {pasajesPersuasivos.map((m) => (
            <div className="item" key={m.id} style={{ opacity: pasajesExcluidos.has(m.id) ? 0.5 : 1 }}>
              <div className="item-label">
                <span />
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={pasajesExcluidos.has(m.id)}
                    onChange={() => toggleSet(pasajesExcluidos, m.id, setPasajesExcluidos)}
                  />
                  Excluir del análisis
                </label>
              </div>
              <div className="quote">&ldquo;{m.cita}&rdquo;</div>
              <div className="item-label" style={{ marginTop: "0.5rem" }}>
                <span>
                  Qué hace con el argumento
                  <Ayuda clave="abreCierra" />
                </span>
              </div>
              <select
                value={m.mecanismo}
                disabled={pasajesExcluidos.has(m.id)}
                onChange={(ev) =>
                  setPasajesPersuasivos((prev) =>
                    prev.map((x) =>
                      x.id === m.id
                        ? { ...x, mecanismo: ev.target.value as PasajePersuasivo["mecanismo"] }
                        : x
                    )
                  )
                }
              >
                <option value="Racional">{ETIQUETAS_MECANISMO.Racional}</option>
                <option value="Mixto">{ETIQUETAS_MECANISMO.Mixto}</option>
                <option value="AntiRacional">{ETIQUETAS_MECANISMO.AntiRacional}</option>
              </select>
              <div className="item-label" style={{ marginTop: "0.5rem" }}>
                <span>
                  Técnicas (una por línea)
                  <Ayuda clave="tecnicas" />
                </span>
              </div>
              <textarea
                value={m.tecnicas.join("\n")}
                disabled={pasajesExcluidos.has(m.id)}
                onChange={(ev) =>
                  setPasajesPersuasivos((prev) =>
                    prev.map((x) =>
                      x.id === m.id
                        ? { ...x, tecnicas: ev.target.value.split("\n") }
                        : x
                    )
                  )
                }
              />
              <textarea
                value={sinCodigos(m.justificacion)}
                disabled={pasajesExcluidos.has(m.id)}
                onChange={(ev) =>
                  setPasajesPersuasivos((prev) =>
                    prev.map((x) => (x.id === m.id ? { ...x, justificacion: ev.target.value } : x))
                  )
                }
              />
            </div>
          ))}

          <h3 style={{ marginTop: "1.5rem" }}>
            Mapa de dependencias
            <Ayuda clave="mapa" />
          </h3>
          <p className="loading" style={{ marginBottom: "1rem" }}>
            Lectura aparte del texto entero: qué afirmación necesita a cuál para llegar a lo que el texto quiere
            explicar. No cambia el resultado de las variantes; sirve para ver dónde la cadena está amarrada y dónde
            no.
          </p>
          {mapaError && (
            <p className="warning-note">No se pudo armar el mapa de dependencias: {mapaError}</p>
          )}
          {mapa && <VistaMapa mapa={mapa} />}

          <h3 style={{ marginTop: "1.5rem" }}>
            Variantes por explicación
            <Ayuda clave="variante" />
          </h3>
          {explicaciones.map((e) => {
            const aceptadas = variantesAceptadas.filter((v) => v.explicacionId === e.id);
            const descartadasE = variantesDescartadas.filter((v) => v.explicacionId === e.id);
            if (aceptadas.length === 0 && descartadasE.length === 0) return null;
            return (
              <div className="item" key={e.id}>
                <h3>{e.resumen}</h3>
                {aceptadas.map((v) => (
                  <div key={v.id} style={{ marginBottom: "0.6rem" }}>
                    <div className="item-label">
                      {v.tipo === "conocimiento_nuevo" ? (
                        <span>
                          <span className="badge">{ETIQUETA_ALGO_NUEVO}</span>
                          <Ayuda clave="algoNuevo" />
                        </span>
                      ) : v.pieza ? (
                        <span>Cambia: {sinCodigos(v.pieza)}</span>
                      ) : (
                        <span />
                      )}
                      <label className="checkbox-row">
                        <input
                          type="checkbox"
                          checked={variantesExcluidas.has(v.id)}
                          disabled={veredictosCalculados}
                          onChange={() => toggleSet(variantesExcluidas, v.id, setVariantesExcluidas)}
                        />
                        Excluir
                      </label>
                    </div>
                    <textarea
                      value={v.descripcion}
                      disabled={veredictosCalculados}
                      onChange={(ev) =>
                        setVariantesAceptadas((prev) =>
                          prev.map((x) => (x.id === v.id ? { ...x, descripcion: ev.target.value } : x))
                        )
                      }
                    />
                  </div>
                ))}
                {descartadasE.length > 0 && (
                  <div className="discarded-list">
                    {descartadasE.map((d, i) => (
                      <div key={i}>
                        {d.descripcion} — <em>{sinCodigos(d.motivo)}</em>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {!veredictosCalculados && (
            <p className="warning-note" style={{ marginTop: "1rem" }}>
              Excluye aquí las variantes que no quieras evaluar — a diferencia de las demás exclusiones
              de esta app, estas sí cambian qué se le pide al modelo. Excluir algunas abarata la
              evaluación de esa explicación (menos variantes que revisar en la misma llamada); para
              saltarte por completo el costo de una explicación, excluye todas sus variantes. Una vez
              que continúes, esta lista queda fija.
            </p>
          )}

          {!veredictosCalculados ? (
            loading ? (
              <Loader messages={MENSAJES_TEST_VEREDICTOS} />
            ) : (
              <div className="actions">
                <button className="primary" disabled={loading} onClick={runVeredictos}>
                  Pedir resultados de las variantes activas
                </button>
              </div>
            )
          ) : (
            <>
              <h3 style={{ marginTop: "1.5rem" }}>
                Resultados
                <Ayuda clave="resultadoVariante" />
              </h3>
              {veredictos.map((ve) => {
                const e = explicaciones.find((x) => x.id === ve.explicacionId);
                return (
                  <div className="item" key={ve.explicacionId}>
                    <h3>{e?.resumen}</h3>
                    {ve.veredicto === "SinSustitutoGenuino" && (
                      <p className="warning-note">
                        El paso anterior no logró generar ninguna variante que compitiera genuinamente por
                        el mismo problema — esta explicación no fue puesta a prueba. No es lo mismo que un
                        resultado &ldquo;{ETIQUETAS_VEREDICTO.DificilDeVariar}&rdquo;.
                      </p>
                    )}
                    {ve.resultadosVariantes.map((r) => {
                      const v = variantesAceptadas.find((x) => x.id === r.varianteId);
                      return (
                        <div key={r.varianteId} style={{ marginBottom: "0.4rem", fontSize: "0.85rem" }}>
                          {r.cuenta === false ? (
                            <span className="badge">{ETIQUETA_NO_CUENTA}</span>
                          ) : (
                            <span className="badge">{ETIQUETAS_RESULTADO_VARIANTE[r.resultado]}</span>
                          )}{" "}
                          {v?.tipo === "conocimiento_nuevo" && <span className="badge">{ETIQUETA_ALGO_NUEVO}</span>}{" "}
                          {v?.descripcion}
                          <div style={{ color: "var(--muted)" }}>{sinCodigos(r.justificacion)}</div>
                        </div>
                      );
                    })}
                    {ve.resisteConocimientoNuevo && (
                      <p className="warning-note" style={{ marginTop: "0.5rem" }}>
                        {ETIQUETA_ALGO_NUEVO} (aparte del {ETIQUETA_CAMPO_VEREDICTO.toLowerCase()} principal)
                        <Ayuda clave="algoNuevo" />:{" "}
                        <span className="badge">{ETIQUETAS_RESULTADO_VARIANTE[ve.resisteConocimientoNuevo.resultado]}</span>{" "}
                        {sinCodigos(ve.resisteConocimientoNuevo.justificacion)}
                      </p>
                    )}
                    <div className="item-label" style={{ marginTop: "0.6rem" }}>
                      <span>
                        {ETIQUETA_CAMPO_VEREDICTO} principal
                        <Ayuda clave="resultado" />
                      </span>
                    </div>
                    <select
                      value={ve.veredicto}
                      onChange={(ev) =>
                        setVeredictos((prev) =>
                          prev.map((x) =>
                            x.explicacionId === ve.explicacionId
                              ? { ...x, veredicto: ev.target.value as Veredicto["veredicto"] }
                              : x
                          )
                        )
                      }
                    >
                      <option value="DificilDeVariar">{ETIQUETAS_VEREDICTO.DificilDeVariar}</option>
                      <option value="FacilDeVariar">{ETIQUETAS_VEREDICTO.FacilDeVariar}</option>
                      <option value="Mixta">{ETIQUETAS_VEREDICTO.Mixta}</option>
                      <option value="SinSustitutoGenuino">{ETIQUETAS_VEREDICTO.SinSustitutoGenuino}</option>
                    </select>
                    <textarea
                      value={sinCodigos(ve.justificacion)}
                      onChange={(ev) =>
                        setVeredictos((prev) =>
                          prev.map((x) =>
                            x.explicacionId === ve.explicacionId ? { ...x, justificacion: ev.target.value } : x
                          )
                        )
                      }
                    />
                  </div>
                );
              })}

            </>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="card">
          <h2>
            Consecuencia: preguntas nuevas y relaciones
            <Ayuda clave="pasoConsecuencia" />
          </h2>

          <h3>
            Preguntas nuevas que abren las explicaciones firmes
            <Ayuda clave="preguntasNuevas" />
          </h3>
          {problemasNuevos.length === 0 && <p className="loading">No se generaron preguntas nuevas.</p>}
          {problemasNuevos.map((n) => (
            <div className="item" key={n.id}>
              <div className="item-label">
                <span className="loading">Sale de la explicación {nombres[n.explicacionId] ?? ""}</span>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={problemasNuevosExcluidos.has(n.id)}
                    onChange={() => toggleSet(problemasNuevosExcluidos, n.id, setProblemasNuevosExcluidos)}
                  />
                  Excluir
                </label>
              </div>
              <textarea
                value={n.enunciado}
                onChange={(ev) =>
                  setProblemasNuevos((prev) =>
                    prev.map((x) => (x.id === n.id ? { ...x, enunciado: ev.target.value } : x))
                  )
                }
              />
              <div className="item-label" style={{ marginTop: "0.4rem" }}>
                <span>
                  ¿El autor la reconoce?
                  <Ayuda clave="autorReconoce" />{" "}
                  <span className="badge">{n.reconocidoPorAutor === "Si" ? "Sí" : "No"}</span>
                </span>
              </div>
              <div style={{ color: "var(--muted)", fontSize: "0.85rem" }}>{sinCodigos(n.justificacion)}</div>
            </div>
          ))}

          {alcances.length > 0 && (
            <div className="discarded-list">
              <h3>
                Alcance de las explicaciones firmes
                <Ayuda clave="alcance" />
              </h3>
              {alcances.map((a) => (
                <div className="item" key={a.explicacionId}>
                  <div className="item-label">
                    <span>{nombres[a.explicacionId] ?? "Explicación"}</span>
                  </div>
                  <select
                    value={a.tipo}
                    onChange={(ev) =>
                      setAlcances((prev) =>
                        prev.map((x) =>
                          x.explicacionId === a.explicacionId
                            ? { ...x, tipo: ev.target.value as Alcance["tipo"] }
                            : x
                        )
                      )
                    }
                  >
                    <option value="Amplio">{ETIQUETAS_ALCANCE.Amplio}</option>
                    <option value="Limitado">{ETIQUETAS_ALCANCE.Limitado}</option>
                  </select>
                  <textarea
                    value={sinCodigos(a.justificacion)}
                    onChange={(ev) =>
                      setAlcances((prev) =>
                        prev.map((x) =>
                          x.explicacionId === a.explicacionId ? { ...x, justificacion: ev.target.value } : x
                        )
                      )
                    }
                  />
                </div>
              ))}
            </div>
          )}

          <h3 style={{ marginTop: "1.5rem" }}>
            Relaciones entre explicaciones
            <Ayuda clave="relacion" />
          </h3>
          {relaciones.length === 0 && (
            <p className="loading">No se encontraron explicaciones comparables entre sí.</p>
          )}
          {relaciones.map((r, i) => (
            <div className="item" key={i}>
              <div className="item-label">
                <span>
                  {nombres[r.explicacionAId] ?? "Explicación"} y {nombres[r.explicacionBId] ?? "explicación"}
                </span>
              </div>
              <select
                value={r.tipo}
                onChange={(ev) =>
                  setRelaciones((prev) =>
                    prev.map((x, idx) =>
                      idx === i ? { ...x, tipo: ev.target.value as Relacion["tipo"] } : x
                    )
                  )
                }
              >
                <option value="compite_con">{ETIQUETAS_RELACION.compite_con}</option>
                <option value="complementa">{ETIQUETAS_RELACION.complementa}</option>
              </select>
              <textarea
                value={sinCodigos(r.justificacion)}
                onChange={(ev) =>
                  setRelaciones((prev) =>
                    prev.map((x, idx) => (idx === i ? { ...x, justificacion: ev.target.value } : x))
                  )
                }
              />
            </div>
          ))}

        </div>
      )}

      {step === 5 && (
        <div className="card">
          <h2>Reporte final</h2>
          {guardadoEstado === "guardando" && <p className="loading">Guardando en la biblioteca...</p>}
          {guardadoEstado === "error" && (
            <div className="error-banner">
              No se pudo guardar este análisis en la biblioteca compartida (puedes descargarlo igual abajo).
            </div>
          )}
          <div ref={reporteRef}>
            <ReporteMarkdown texto={reporte} mapa={mapa} />
          </div>
          {consumoPasos.length > 0 && (
            <p className="quote" style={{ marginTop: "1rem" }}>
              Costo de este análisis: {describirConsumoPasos(consumoPasos)} (estimado con precios de lista).
            </p>
          )}
          {quota?.isAdmin && supervision && <SupervisionAdmin supervision={supervision} />}
          <div className="actions">
            {versionDeId && guardadoId && (
              <button
                className="primary"
                onClick={() => router.push(`/analisis/${guardadoId}/mejoralab#cambios`)}
              >
                Ver qué cambió, en MejoraLab
                {guardadoVersionNumero ? ` (versión ${guardadoVersionNumero})` : ""}
              </button>
            )}
            <button onClick={() => window.location.reload()}>Analizar otro texto</button>
            <button
              onClick={() => download(`tripletas-${buildFilenameBase()}.txt`, buildMetaHeader() + buildTripletas())}
            >
              Descargar tripletas.txt
            </button>
            <button onClick={() => download(`reporte-${buildFilenameBase()}.md`, reporte)}>
              Descargar solo texto (.md)
            </button>
            <button
              className={versionDeId || !guardadoId ? "primary" : undefined}
              onClick={() =>
                descargarReporteHtml(
                  reporteRef.current,
                  metaTitulo.trim(),
                  `reporte-${buildFilenameBase()}.html`,
                  consumoPasos.length > 0 ? `Costo de este análisis: ${describirConsumoPasos(consumoPasos)}` : ""
                )
              }
            >
              Descargar reporte con mapa
            </button>
            {!versionDeId && guardadoId && (
              <button
                className="primary"
                onClick={() => {
                  marcarAvisoMejoraLab(guardadoId);
                  router.push(`/analisis/${guardadoId}/mejoralab`);
                }}
              >
                Abrir MejoraLab
              </button>
            )}
          </div>
          <AvisoMejoraLab analisisId={guardadoId} activo={!versionDeId && Boolean(guardadoId)} />
        </div>
      )}
    </div>
  );
}
