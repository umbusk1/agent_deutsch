import { NOMBRE_TIPO_ARREGLO, type ArregloSupervisor, type Supervision } from "@/lib/supervisor";

function Arreglo({ a, porQue }: { a: ArregloSupervisor; porQue?: string }) {
  return (
    <li style={{ marginBottom: "0.75rem" }}>
      <strong>{NOMBRE_TIPO_ARREGLO[a.tipo] ?? a.tipo}.</strong> {a.motivo}
      <br />
      <span style={{ textDecoration: "line-through" }}>{a.original}</span>
      <br />
      {a.reemplazo ? <span>{a.reemplazo}</span> : <em>(se borró)</em>}
      {porQue && (
        <>
          <br />
          <em>No se aplicó: {porQue}.</em>
        </>
      )}
    </li>
  );
}

/**
 * Lista de arreglos del supervisor (ver lib/supervisor.ts). Es una herramienta interna para el admin: el lector
 * del reporte nunca la ve, ni en pantalla ni en las descargas.
 */
export function SupervisionAdmin({ supervision }: { supervision: Supervision }) {
  const { aplicados, descartados, nota } = supervision;
  const resumen = nota
    ? nota
    : aplicados.length === 0 && descartados.length === 0
      ? "El supervisor no encontró nada que corregir."
      : `El supervisor aplicó ${aplicados.length} ${aplicados.length === 1 ? "arreglo" : "arreglos"}` +
        (descartados.length > 0 ? ` y descartó ${descartados.length}.` : ".");
  return (
    <details className="quote" style={{ marginTop: "1rem" }}>
      <summary>Revisión del supervisor (solo la ves tú, como admin): {resumen}</summary>
      {aplicados.length > 0 && (
        <>
          <p>Arreglos aplicados al reporte:</p>
          <ol>
            {aplicados.map((a, i) => (
              <Arreglo key={`a${i}`} a={a} />
            ))}
          </ol>
        </>
      )}
      {descartados.length > 0 && (
        <>
          <p>Arreglos descartados (el reporte quedó como estaba en esos puntos):</p>
          <ol>
            {descartados.map((d, i) => (
              <Arreglo key={`d${i}`} a={d} porQue={d.porQue} />
            ))}
          </ol>
        </>
      )}
    </details>
  );
}
