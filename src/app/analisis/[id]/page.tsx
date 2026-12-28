"use client";

import { use, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { AnalisisGuardado } from "@/lib/analisis";
import { ReporteMarkdown } from "@/components/ReporteMarkdown";
import { descargarReporteHtml } from "@/lib/descargaReporte";
import { describirConsumoPasos } from "@/lib/consumo";
import { SupervisionAdmin } from "@/components/SupervisionAdmin";
import { ResultadoSeguimiento } from "@/components/taller/ResultadoSeguimiento";
import { AvisoMejoraLab, marcarAvisoMejoraLab } from "@/components/AvisoMejoraLab";

function download(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function VerAnalisis({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const [registro, setRegistro] = useState<AnalisisGuardado | null>(null);
  const reporteRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  // Solo el autor puede crear una versión nueva (el servidor lo vuelve a comprobar); acá solo se decide si se
  // muestra el botón.
  const [usuarioActual, setUsuarioActual] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/usage")
      .then((res) => res.json())
      .then((data) => setUsuarioActual(data.username ?? null))
      .catch(() => setUsuarioActual(null));
  }, []);

  useEffect(() => {
    fetch(`/api/analisis/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setRegistro(data);
      })
      .catch(() => setError("No se pudo cargar el análisis."));
  }, [id]);

  return (
    <div className="container">
      {/* La invitación a MejoraLab al salir del reporte: solo para el autor y en el reporte inicial (una versión
          de seguimiento ya viene de MejoraLab). */}
      <AvisoMejoraLab
        analisisId={registro?.id ?? null}
        activo={Boolean(registro?.texto && registro.usuario === usuarioActual && !registro.seguimiento)}
      />
      {error && <div className="error-banner">{error}</div>}
      {!registro && !error && <p className="loading">Cargando análisis...</p>}

      {registro && (
        <div className="card">
          {/* El título y los datos van dentro de lo que se descarga con mapa; el reporte guardado los repite al
              inicio, así que ReporteMarkdown los salta. */}
          <div ref={reporteRef}>
            <h2>{registro.metaTitulo || "(sin título)"}</h2>
            <p className="quote" style={{ marginBottom: "1rem" }}>
              {[registro.metaAutor, registro.metaMedio, registro.metaFecha].filter(Boolean).join(" · ") ||
                "Sin metadatos"}
            </p>
            {/* Una versión creada con «Revisar mis cambios» no es un análisis nuevo: muestra el estado de cada
                observación de la lista fija y el texto corregido. */}
            {registro.seguimiento ? (
              <ResultadoSeguimiento
                datos={registro.seguimiento}
                numero={registro.versionNumero}
                texto={registro.texto ?? ""}
              />
            ) : (
              <ReporteMarkdown texto={registro.reporte} mapa={registro.mapa} titulo={registro.metaTitulo ?? ""} />
            )}
          </div>
          {registro.consumo && registro.consumo.pasos.length > 0 && (
            <p className="quote" style={{ marginTop: "1rem" }}>
              Costo de {registro.seguimiento ? "esta revisión" : "este análisis"}:{" "}
              {describirConsumoPasos(registro.consumo.pasos)} (estimado con precios de lista).
            </p>
          )}
          {/* La ruta GET solo manda la lista del supervisor a un admin. */}
          {registro.supervision && <SupervisionAdmin supervision={registro.supervision} />}
          <div className="actions">
            <button
              onClick={() =>
                download(
                  `reporte-${registro.id}.md`,
                  `${[registro.metaFecha, registro.metaAutor, registro.metaMedio, registro.metaTitulo]
                    .filter(Boolean)
                    .join("\n")}\n\n---\n\n${registro.reporte}`
                )
              }
            >
              Descargar solo texto (.md)
            </button>
            <button
              onClick={() =>
                descargarReporteHtml(
                  reporteRef.current,
                  registro.metaTitulo,
                  `reporte-${registro.id}.html`,
                  registro.consumo && registro.consumo.pasos.length > 0
                    ? `Costo de este análisis: ${describirConsumoPasos(registro.consumo.pasos)}`
                    : ""
                )
              }
            >
              Descargar reporte con mapa
            </button>
            {/* MejoraLab (Sprint 5): corregir el texto con los puntos flojos a la vista, probar arreglos y
                analizarlo como versión nueva. Solo el autor (el servidor lo vuelve a comprobar). */}
            {registro.texto && registro.usuario === usuarioActual && (
              <button
                className="primary"
                onClick={() => {
                  marcarAvisoMejoraLab(registro.id);
                  router.push(`/analisis/${registro.id}/mejoralab`);
                }}
              >
                {registro.seguimiento ? "Seguir corrigiendo en MejoraLab" : "Abrir MejoraLab"}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
