import {
  contarEstados,
  ETIQUETAS_ESTADO_VERSION,
  type DatosVersionSeguimiento,
  type EstadoEnVersion,
} from "@/lib/seguimiento-tipos";

// Página de resultado de una versión creada con «Revisar mis cambios» (dic 2026): la lista fija de observaciones,
// cada una con su estado, y el texto de esta versión. No es un análisis nuevo, así que no hay reporte completo.

const GRUPOS: { estado: EstadoEnVersion; titulo: string }[] = [
  { estado: "resuelto", titulo: "Mejoraron: resueltas" },
  { estado: "a_medias", titulo: "Mejoraron a medias" },
  { estado: "pendiente", titulo: "Siguen igual" },
  { estado: "sin_cambios", titulo: "Todavía no las tocaste" },
];

export function ResultadoSeguimiento({
  datos,
  numero,
  texto,
}: {
  datos: DatosVersionSeguimiento;
  numero: number | undefined;
  texto: string;
}) {
  const c = contarEstados(datos.observaciones);
  const total = datos.observaciones.length;
  const revisadasAhora = datos.observaciones.filter((o) => o.revisadaAhora).length;
  return (
    <div className="seguimiento-resultado">
      <p className="item-label" style={{ marginTop: 0 }}>
        Versión {numero ?? "nueva"} · revisión de seguimiento
      </p>
      <p>
        Revisé {revisadasAhora} {revisadasAhora === 1 ? "observación que cambiaste" : "observaciones que cambiaste"}.
        La lista es la misma de la revisión completa: no se agregaron observaciones nuevas.
      </p>
      <div className="seguimiento-cifras">
        <span>
          <strong>{c.resuelto}</strong> de {total} resueltas
        </span>
        <span>
          <strong>{c.a_medias}</strong> a medias
        </span>
        <span>
          <strong>{c.pendiente}</strong> siguen igual
        </span>
        <span>
          <strong>{c.sin_cambios}</strong> sin tocar
        </span>
      </div>

      {GRUPOS.map(({ estado, titulo }) => {
        const lista = datos.observaciones.filter((o) => o.estado === estado);
        if (lista.length === 0) return null;
        return (
          <section key={estado}>
            <h3>
              {titulo} ({lista.length})
            </h3>
            {lista.map((o) => (
              <div key={o.clave} className={`seguimiento-item seguimiento-${estado}`}>
                <div className="item-label" style={{ margin: 0 }}>
                  <span className="badge">{o.titulo}</span>
                  <span className={`badge badge-seguimiento-${estado}`}>{ETIQUETAS_ESTADO_VERSION[estado]}</span>
                  {o.revisadaAhora && <span className="badge">Revisada en esta versión</span>}
                </div>
                <p style={{ margin: "0.35rem 0" }}>{o.resumen}</p>
                {o.comentario && (
                  <p className="mlab-revision" style={{ margin: "0.35rem 0" }}>
                    <strong>Revisión:</strong> {o.comentario}
                  </p>
                )}
                {o.ejemplo && o.estado !== "resuelto" && (
                  <p className="mlab-revision" style={{ margin: "0.35rem 0" }}>
                    <strong>Una forma de resolverlo:</strong> {o.ejemplo}
                  </p>
                )}
                {o.estado !== "sin_cambios" && o.fraseOriginal && (
                  <details>
                    <summary className="loading" style={{ cursor: "pointer" }}>
                      Ver la frase antes y ahora
                    </summary>
                    <p className="quote">Antes: {o.fraseOriginal}</p>
                    <p className="quote">Ahora: {o.fraseActual || "(la borraste)"}</p>
                  </details>
                )}
              </div>
            ))}
          </section>
        );
      })}

      <h3>Tu texto en esta versión</h3>
      <div className="seguimiento-texto">
        {texto.split(/\n[ \t]*\n/).map((parrafo, i) => (
          <p key={i}>{parrafo}</p>
        ))}
      </div>
    </div>
  );
}
