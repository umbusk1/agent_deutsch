"use client";

import { use, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { AnalisisGuardado } from "@/lib/analisis";
import {
  armarPuntosFlojos,
  mismoTextoSalvoEspacios,
  ordenarPorPosicion,
  reemplazarEnBorrador,
  ubicarPunto,
  unirCortesDeLinea,
  type Hallazgo,
  type PuntoFlojo,
} from "@/lib/puntosFlojos";
import type { MejoraSesionExplicacion, MejoraSesionPasaje } from "@/lib/types";
import { EditorMarcado, type EditorMarcadoHandle, type Marca } from "@/components/taller/EditorMarcado";
import { PruebaArreglo, type Cupo } from "@/components/taller/PruebaArreglo";
import { CambiosDeVersion } from "@/components/taller/CambiosDeVersion";
import { AyudaMejoraLab } from "@/components/taller/AyudaMejoraLab";

type DatosTaller = {
  textoAnalizado: string;
  textoV2: string | null;
  borrador: { texto: string; actualizadoEn: string } | null;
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

/**
 * MejoraLab (Sprint 5, dic 2026): una sola mesa de trabajo con dos columnas y el scroll normal del navegador. A la
 * derecha el texto, que se edita ahí mismo y crece hacia abajo; a la izquierda, cada punto flojo a la altura de su
 * frase, como los comentarios al margen de un documento. Si dos frases están muy juntas, la segunda tarjeta baja.
 */
export default function MejoraLabPage({ params }: { params: Promise<{ id: string }> }) {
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
  const [lineasUnidas, setLineasUnidas] = useState(0);

  const [activa, setActiva] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [pruebas, setPruebas] = useState<Set<string>>(new Set());
  const [cambiosAbiertos, setCambiosAbiertos] = useState(false);

  const editorRef = useRef<EditorMarcadoHandle>(null);
  const editorCajaRef = useRef<HTMLDivElement>(null);
  const margenRef = useRef<HTMLDivElement>(null);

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
        if (t.borrador?.texto) {
          // Un borrador guardado se respeta tal cual.
          setTexto(t.borrador.texto);
          setGuardadoTexto(t.borrador.texto);
          setGuardadoEn(t.borrador.actualizadoEn ?? null);
        } else {
          // Primera vez: se unen las líneas cortadas a mitad de frase (texto pegado de un PDF o una web).
          const unido = unirCortesDeLinea(t.textoV2 ?? t.textoAnalizado);
          setTexto(unido.texto);
          setGuardadoTexto(unido.texto);
          setLineasUnidas(unido.unidos);
        }
        await cargarMejora();
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo abrir MejoraLab.");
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
  const porClave = useMemo(() => new Map(marcas.map((m) => [m.clave, m])), [marcas]);
  const ubicados = puntos.filter((p) => porClave.has(p.clave));
  const sinLugar = puntos.filter((p) => !porClave.has(p.clave));

  // Pone cada tarjeta del margen a la altura de su frase; si se pisaría con la de arriba, la baja.
  const acomodar = useCallback(() => {
    const margen = margenRef.current;
    const alturas = editorRef.current?.alturas();
    if (!margen || !alturas) return;
    const tarjetas = Array.from(margen.querySelectorAll<HTMLElement>(":scope > [data-clave]"))
      .map((el) => ({ el, y: alturas[el.dataset.clave ?? ""] ?? 0 }))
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

  async function pasarAlTexto(h: Hallazgo, intentoId: string, arreglo: string): Promise<string | null> {
    const candidatas = [h.cita, aplicadoDe(h)].filter((c): c is string => Boolean(c));
    const nuevo = reemplazarEnBorrador(texto, candidatas, arreglo);
    if (nuevo === null) {
      return "No pude ubicar la frase original una sola vez en tu texto (quizá ya la cambiaste a mano, o aparece repetida). Copia tu arreglo y pégalo donde va.";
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
    setTexto(unirCortesDeLinea(datos.textoAnalizado).texto);
  }

  async function analizarVersionNueva() {
    if (sinGuardar && !(await guardar())) return;
    router.push(`/nuevo?version=${id}`);
  }

  const versionActual = datos?.versiones.find((v) => v.id === id)?.numero ?? 1;
  const igualAlAnalizado = datos ? mismoTextoSalvoEspacios(texto, datos.textoAnalizado) : true;

  function tarjeta(p: PuntoFlojo, enMargen: boolean) {
    const m = porClave.get(p.clave);
    const fraseActual = m ? texto.slice(m.inicio, m.fin) : p.hallazgo ? aplicadoDe(p.hallazgo) ?? "" : "";
    return (
      <TarjetaPunto
        key={p.clave}
        punto={p}
        enMargen={enMargen}
        activa={activa === p.clave}
        abierta={abierta === p.clave}
        ubicada={Boolean(m)}
        pruebaAbierta={pruebas.has(p.clave)}
        onAlternar={() => alternarTarjeta(p.clave)}
        onUbicar={() => {
          setActiva(p.clave);
          editorRef.current?.ubicar(p.clave);
        }}
        onAlternarPrueba={() => alternarPrueba(p.clave)}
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
            onPasarAlTexto={pasarAlTexto}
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
        <Link href={`/analisis/${id}`} className="badge-link" style={{ marginLeft: "auto" }}>
          Ver el reporte de esta versión
        </Link>
      </div>

      <p style={{ margin: "0.75rem 0" }}>
        {puntos.length === 0
          ? "El análisis no encontró puntos flojos en este texto. Puedes corregirlo igual a la derecha."
          : `El análisis encontró ${puntos.length} ${puntos.length === 1 ? "punto flojo" : "puntos flojos"}. Corrige tu texto a la derecha; a la izquierda, a la altura de cada frase en color, está lo que falla. Toca una tarjeta para abrirla.`}
      </p>
      {lineasUnidas > 0 && (
        <p className="loading" style={{ fontSize: "0.85rem" }}>
          Uní {lineasUnidas} {lineasUnidas === 1 ? "línea que estaba cortada" : "líneas que estaban cortadas"} a mitad
          de frase, para que el texto se lea en párrafos. Se guarda cuando guardes el borrador.
        </p>
      )}
      {!registro.mapa && (
        <p className="loading" style={{ fontSize: "0.85rem" }}>
          Este análisis no tiene mapa de dependencias, así que solo aparecen las explicaciones y los pasajes.
        </p>
      )}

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

      {sinLugar.length > 0 && (
        <div className="mlab-sin-lugar">
          <p className="item-label" style={{ marginBottom: "0.5rem" }}>
            No encontré {sinLugar.length === 1 ? "esta frase" : "estas frases"} en tu texto (quizá las cambiaste, o el
            análisis las citó de otra forma). Puedes leer{sinLugar.length === 1 ? "la" : "las"} igual:
          </p>
          <div className="mlab-sin-lugar-lista">{sinLugar.map((p) => tarjeta(p, false))}</div>
        </div>
      )}

      <div className="mlab-mesa">
        <div className="mlab-margen" ref={margenRef}>
          {ubicados.map((p) => tarjeta(p, true))}
        </div>
        <div ref={editorCajaRef}>
          <EditorMarcado
            ref={editorRef}
            valor={texto}
            onCambio={setTexto}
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
  );
}

function TarjetaPunto({
  punto,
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
  return (
    <div
      className={`taller-punto punto-${punto.clase}${enMargen ? " mlab-tarjeta" : ""}${activa ? " activa" : ""}`}
      data-clave={enMargen ? punto.clave : undefined}
    >
      <button type="button" className="mlab-tarjeta-cabeza" onClick={onAlternar} aria-expanded={abierta}>
        <span className="item-label" style={{ margin: 0 }}>
          <span className={`badge badge-${punto.clase}`}>{punto.titulo}</span>
          {punto.revisarPrimero && <span className="badge">Revisar primero</span>}
          {punto.hallazgo?.sesion?.aplicadoIntentoId && <span className="badge">Arreglo en tu texto</span>}
        </span>
        <span className={abierta ? "mlab-resumen" : "mlab-resumen mlab-resumen-corto"}>{punto.resumen}</span>
      </button>

      {abierta && (
        <div className="mlab-tarjeta-cuerpo">
          {!punto.porQueTecnico && punto.porQue && <p>{punto.porQue}</p>}
          {punto.sugerencia && (
            <p>
              <strong>Sugerencia:</strong> {punto.sugerencia}
            </p>
          )}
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
          <div className="actions" style={{ marginTop: "0.5rem" }}>
            {ubicada && <button onClick={onUbicar}>Seleccionar la frase</button>}
            {punto.hallazgo && (
              <button className={pruebaAbierta ? undefined : "primary"} onClick={onAlternarPrueba}>
                {pruebaAbierta ? "Cerrar la prueba" : "Probar mi arreglo"}
              </button>
            )}
          </div>
          {children}
        </div>
      )}
    </div>
  );
}
