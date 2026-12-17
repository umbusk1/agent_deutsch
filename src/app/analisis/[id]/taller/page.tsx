"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnalisisGuardado } from "@/lib/analisis";
import { inicioDeFrase } from "@/lib/codigos";
import {
  armarPuntosFlojos,
  ordenarPorPosicion,
  reemplazarEnBorrador,
  ubicarPunto,
  type ClasePunto,
  type Hallazgo,
  type PuntoFlojo,
} from "@/lib/puntosFlojos";
import type { MejoraSesionExplicacion, MejoraSesionPasaje } from "@/lib/types";
import { EditorMarcado, type EditorMarcadoHandle, type Marca } from "@/components/taller/EditorMarcado";
import { PruebaArreglo, type Cupo } from "@/components/taller/PruebaArreglo";
import { CambiosDeVersion } from "@/components/taller/CambiosDeVersion";

type DatosTaller = {
  textoAnalizado: string;
  textoV2: string | null;
  borrador: { texto: string; actualizadoEn: string } | null;
  versiones: { id: string; numero: number }[];
};

const LEYENDA: { clase: ClasePunto; nombre: string }[] = [
  { clase: "explicacion", nombre: "Explicación frágil o parcialmente firme" },
  { clase: "pasaje", nombre: "Pasaje que cierra el argumento" },
  { clase: "salto", nombre: "Salto" },
  { clase: "paso", nombre: "Paso o flecha floja" },
  { clase: "suelto", nombre: "Detalle suelto" },
];

function aplicadoDe(h: Hallazgo): string | null {
  const id = h.sesion?.aplicadoIntentoId;
  if (!id) return null;
  return (h.sesion?.intentos as { id: string; texto: string }[]).find((i) => i.id === id)?.texto ?? null;
}

function hora(iso: string): string {
  return new Date(iso).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export default function TallerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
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

  const [activa, setActiva] = useState<string | null>(null);
  const [abiertas, setAbiertas] = useState<Set<string>>(new Set());
  const [cambiosAbiertos, setCambiosAbiertos] = useState(false);

  const editorRef = useRef<EditorMarcadoHandle>(null);
  const listaRef = useRef<HTMLDivElement>(null);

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
        const [resA, resT] = await Promise.all([fetch(`/api/analisis/${id}`), fetch(`/api/analisis/${id}/taller`)]);
        // Llegar con #cambios (desde la antigua página de versiones o tras guardar una versión) abre la comparación.
        setCambiosAbiertos(window.location.hash === "#cambios");
        const a = await resA.json();
        if (a.error) throw new Error(a.error);
        const t = await resT.json();
        if (t.error) throw new Error(t.error);
        setRegistro(a);
        setDatos(t);
        const inicial: string = t.borrador?.texto ?? t.textoV2 ?? t.textoAnalizado;
        setTexto(inicial);
        setGuardadoTexto(t.borrador?.texto ?? inicial);
        setGuardadoEn(t.borrador?.actualizadoEn ?? null);
        await cargarMejora();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo abrir el taller.");
      } finally {
        setCargando(false);
      }
    })();
  }, [id, cargarMejora]);

  const sinGuardar = texto !== guardadoTexto;

  useEffect(() => {
    if (!sinGuardar) return;
    const avisar = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", avisar);
    return () => window.removeEventListener("beforeunload", avisar);
  }, [sinGuardar]);

  const puntosBase = useMemo(() => armarPuntosFlojos(hallazgos, registro?.mapa), [hallazgos, registro?.mapa]);
  const puntos = useMemo(() => ordenarPorPosicion(texto, puntosBase), [texto, puntosBase]);
  const marcas = useMemo<Marca[]>(
    () =>
      puntos
        .map((p) => {
          const pos = ubicarPunto(texto, p);
          return pos ? { clave: p.clave, clase: p.clase, ...pos } : null;
        })
        .filter((m): m is Marca => m !== null),
    [puntos, texto]
  );
  const ubicadas = useMemo(() => new Set(marcas.map((m) => m.clave)), [marcas]);

  async function guardar(t: string = texto): Promise<boolean> {
    setGuardando(true);
    setAviso(null);
    try {
      const res = await fetch(`/api/analisis/${id}/taller`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: t }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar el borrador.");
      setGuardadoTexto(t);
      setGuardadoEn(data.borrador.actualizadoEn);
      return true;
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "No se pudo guardar el borrador.");
      return false;
    } finally {
      setGuardando(false);
    }
  }

  function enfocar(clave: string, desdeTexto: boolean) {
    setActiva(clave);
    if (desdeTexto) {
      const lista = listaRef.current;
      const tarjeta = lista?.querySelector<HTMLElement>(`[data-clave="${CSS.escape(clave)}"]`);
      if (lista && tarjeta) lista.scrollTo({ top: tarjeta.offsetTop - 12, behavior: "smooth" });
    } else {
      editorRef.current?.ubicar(clave);
    }
  }

  function alternarPrueba(clave: string) {
    setAbiertas((prev) => {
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

  async function pasarAlTexto(h: Hallazgo, intentoId: string, arreglo: string): Promise<string | null> {
    const candidatas = [h.cita, aplicadoDe(h)].filter((c): c is string => Boolean(c));
    const nuevo = reemplazarEnBorrador(texto, candidatas, arreglo);
    if (nuevo === null) {
      return "No encontré la frase original una sola vez y tal cual en tu texto (quizá ya la cambiaste a mano). Copia el arreglo y pégalo donde va.";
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
    setTexto(nuevo);
    await guardar(nuevo);
    return null;
  }

  function volverAlAnalizado() {
    if (!datos) return;
    if (!window.confirm("¿Volver al texto tal como se analizó? Perderás los cambios de este borrador cuando lo guardes.")) {
      return;
    }
    setTexto(datos.textoAnalizado);
  }

  async function analizarVersionNueva() {
    if (sinGuardar && !(await guardar())) return;
    router.push(`/nuevo?version=${id}`);
  }

  const versionActual = datos?.versiones.find((v) => v.id === id)?.numero ?? 1;
  const igualAlAnalizado = datos ? texto.trim() === datos.textoAnalizado.trim() : true;

  if (cargando) {
    return (
      <div className="container">
        <p className="loading">Abriendo el taller...</p>
      </div>
    );
  }

  if (error || !registro || !datos) {
    return (
      <div className="container">
        <h1 style={{ marginBottom: "1rem" }}>Taller de mejora</h1>
        <div className="error-banner">{error ?? "No se pudo abrir el taller."}</div>
        <Link href={`/analisis/${id}`}>
          <button>Ver el reporte</button>
        </Link>
      </div>
    );
  }

  return (
    <div className="container taller-container">
      <h1 style={{ marginBottom: "0.25rem" }}>Taller de mejora</h1>
      <p className="quote" style={{ marginBottom: "0.75rem" }}>
        {registro.metaTitulo || "(sin título)"} · versión {versionActual}
      </p>

      <div className="taller-versiones">
        <span className="loading">Versiones de este texto:</span>
        {datos.versiones.map((v) =>
          v.id === id ? (
            <span key={v.id} className="mejora-tab activa">
              v{v.numero}
            </span>
          ) : (
            <Link key={v.id} href={`/analisis/${v.id}/taller`} className="mejora-tab">
              v{v.numero}
            </Link>
          )
        )}
        <Link href={`/analisis/${id}`} className="badge-link" style={{ marginLeft: "auto" }}>
          Ver el reporte de esta versión
        </Link>
      </div>

      <p style={{ margin: "0.75rem 0" }}>
        Corrige el texto a la izquierda. A la derecha están los puntos flojos que encontró el análisis, en el orden del
        texto; cada uno está marcado en color. Nada se vuelve a analizar hasta que lo pidas.
      </p>

      {registro.versionAnteriorId && (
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

      <div className="taller-leyenda">
        {LEYENDA.map((l) => (
          <span key={l.clase}>
            <mark className={`marca-${l.clase}`}>&nbsp;&nbsp;&nbsp;</mark> {l.nombre}
          </span>
        ))}
      </div>

      <div className="taller-columnas">
        <div>
          <EditorMarcado
            ref={editorRef}
            valor={texto}
            onCambio={setTexto}
            marcas={marcas}
            activa={activa}
            onCursorEnMarca={(clave) => clave && enfocar(clave, true)}
          />

          <div className="taller-barra">
            <span className="loading">
              {guardando
                ? "Guardando..."
                : sinGuardar
                ? "Hay cambios sin guardar."
                : guardadoEn
                ? `Borrador guardado (${hora(guardadoEn)}).`
                : datos.textoV2
                ? "Es el texto analizado con los arreglos que ya habías aplicado."
                : "Es el texto tal como se analizó."}
            </span>
            <div className="actions" style={{ margin: 0 }}>
              <button disabled={igualAlAnalizado} onClick={volverAlAnalizado}>
                Volver al texto analizado
              </button>
              <button disabled={!sinGuardar || guardando} onClick={() => guardar()}>
                Guardar borrador
              </button>
              <button className="primary" disabled={igualAlAnalizado || guardando} onClick={analizarVersionNueva}>
                Analizar como versión nueva
              </button>
            </div>
            <span className="loading" style={{ fontSize: "0.8rem" }}>
              {igualAlAnalizado
                ? "Todavía no cambiaste nada del texto analizado."
                : "Analizar la versión nueva lo revisa todo desde cero (unos US$0,50 a 0,60); al terminar verás qué cambió."}
            </span>
            {aviso && <p className="warning-note">{aviso}</p>}
          </div>
        </div>

        <aside className="taller-puntos" ref={listaRef}>
          <h3 style={{ marginTop: 0 }}>
            Puntos flojos ({puntos.length})
          </h3>
          {!registro.mapa && (
            <p className="loading">
              Este análisis no tiene mapa de dependencias, así que aquí solo aparecen las explicaciones y los pasajes.
            </p>
          )}
          {puntos.length === 0 && <p>El análisis no encontró puntos flojos en este texto.</p>}
          {puntos.map((p) => (
            <TarjetaPunto
              key={p.clave}
              punto={p}
              activa={activa === p.clave}
              ubicada={ubicadas.has(p.clave)}
              abierta={abiertas.has(p.clave)}
              onUbicar={() => enfocar(p.clave, false)}
              onAlternarPrueba={() => alternarPrueba(p.clave)}
            >
              {p.hallazgo && abiertas.has(p.clave) && (
                <PruebaArreglo
                  analisisId={id}
                  hallazgo={p.hallazgo}
                  cupo={cupo}
                  fraseActual={aplicadoDe(p.hallazgo)}
                  onSesion={(s) => actualizarSesion(p.hallazgo!, s)}
                  onCupoGastado={() => {
                    cargarMejora().catch(() => {});
                  }}
                  onPasarAlTexto={pasarAlTexto}
                />
              )}
            </TarjetaPunto>
          ))}
        </aside>
      </div>
    </div>
  );
}

function TarjetaPunto({
  punto,
  activa,
  ubicada,
  abierta,
  onUbicar,
  onAlternarPrueba,
  children,
}: {
  punto: PuntoFlojo;
  activa: boolean;
  ubicada: boolean;
  abierta: boolean;
  onUbicar: () => void;
  onAlternarPrueba: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div className={`taller-punto punto-${punto.clase}${activa ? " activa" : ""}`} data-clave={punto.clave}>
      <div className="item-label">
        <span className={`badge badge-${punto.clase}`}>{punto.titulo}</span>
        {punto.revisarPrimero && <span className="badge">Revisar primero</span>}
        {punto.hallazgo?.sesion?.aplicadoIntentoId && <span className="badge">Arreglo en tu texto</span>}
      </div>
      {ubicada ? (
        <p className="quote">{inicioDeFrase(punto.cita, 16)}</p>
      ) : (
        <p className="loading">Esta frase ya no está tal cual en tu texto: la cambiaste.</p>
      )}
      {punto.porQue && <p style={{ fontSize: "0.9rem" }}>{punto.porQue}</p>}
      {punto.detalle && (
        <p className="loading" style={{ fontSize: "0.85rem" }}>
          {punto.detalle}
        </p>
      )}
      {punto.sugerencia && (
        <p style={{ fontSize: "0.9rem" }}>
          <strong>Sugerencia del mapa:</strong> {punto.sugerencia}
        </p>
      )}
      <div className="actions" style={{ marginTop: "0.5rem" }}>
        <button disabled={!ubicada} onClick={onUbicar}>
          Ubicar en el texto
        </button>
        {punto.hallazgo && (
          <button className={abierta ? undefined : "primary"} onClick={onAlternarPrueba}>
            {abierta ? "Cerrar la prueba" : "Probar mi arreglo"}
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
