"use client";

import { useState } from "react";
import { Loader } from "@/components/Loader";
import { etiquetaIntento } from "@/lib/codigos";
import { ETIQUETAS_VEREDICTO, ETIQUETAS_MECANISMO } from "@/lib/etiquetas";
import { MAX_INTENTOS_EXPLICACION, MAX_INTENTOS_PASAJE } from "@/lib/mejora-limites";
import type { Hallazgo } from "@/lib/puntosFlojos";
import type {
  IntentoMejoraExplicacion,
  IntentoMejoraPasaje,
  MejoraSesionExplicacion,
  MejoraSesionPasaje,
} from "@/lib/types";

export type Cupo = { desbloqueado: boolean; textosUsados: number; limite: number; unlimited: boolean } | null;

const MENSAJES_EXPLICACION = [
  "Viendo qué es fijo y qué es variable en tu arreglo...",
  "Buscando cambios de detalle que compitan con él...",
  "Poniendo a prueba tu arreglo...",
  "Redactando la nota...",
];

const MENSAJES_PASAJE = [
  "Quitándole al fragmento su envoltorio retórico...",
  "Viendo si queda una afirmación que se sostenga sola...",
  "Redactando la nota...",
];

// Probar un arreglo responde con Server-Sent Events (latidos + un evento final), igual que el análisis, porque
// encadena varias llamadas al modelo y una respuesta JSON directa podría cortarse.
async function llamarConEventos<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const res = await fetch(ruta, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? "Error inesperado.");
  }
  if (!res.body) throw new Error("El servidor no devolvió una respuesta.");
  const lector = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const crudo = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const linea = crudo.split("\n").find((l) => l.startsWith("data:"));
      if (!linea) continue;
      const payload = JSON.parse(linea.slice(5).trim());
      if (payload.error) throw new Error(payload.error);
      return payload as T;
    }
  }
  throw new Error("La conexión se cerró antes de recibir el resultado completo.");
}

type Props = {
  analisisId: string;
  hallazgo: Hallazgo;
  cupo: Cupo;
  /** Frase que hoy ocupa este punto en el borrador (para arrancar el campo con ella). */
  fraseActual: string | null;
  onSesion: (sesion: MejoraSesionExplicacion | MejoraSesionPasaje) => void;
  onCupoGastado: () => void;
  /** Pone el arreglo en el borrador; devuelve un aviso si no pudo. */
  onPasarAlTexto: (hallazgo: Hallazgo, intentoId: string, texto: string) => Promise<string | null>;
};

/** Probar un arreglo de una explicación o de un pasaje, dentro de su tarjeta del Taller (es la Mejora de antes). */
export function PruebaArreglo({ analisisId, hallazgo, cupo, fraseActual, onSesion, onCupoGastado, onPasarAlTexto }: Props) {
  const intentos = hallazgo.sesion?.intentos ?? [];
  const max = hallazgo.tipoHallazgo === "explicacion" ? MAX_INTENTOS_EXPLICACION : MAX_INTENTOS_PASAJE;
  const [texto, setTexto] = useState(
    () => (intentos.length > 0 ? intentos[intentos.length - 1].texto : fraseActual ?? hallazgo.cita)
  );
  const [probando, setProbando] = useState(false);
  const [pasando, setPasando] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cupoAgotado = Boolean(cupo && !cupo.unlimited && !cupo.desbloqueado && cupo.textosUsados >= cupo.limite);
  const agotado = intentos.length >= max;

  async function probar() {
    const t = texto.trim();
    if (!t) return;
    setAviso(null);
    setProbando(true);
    try {
      const ruta =
        hallazgo.tipoHallazgo === "explicacion"
          ? `/api/analisis/${analisisId}/mejora/${hallazgo.id}/evaluar`
          : `/api/analisis/${analisisId}/mejora/pasaje/${hallazgo.id}/evaluar`;
      const data = await llamarConEventos<{ sesion: MejoraSesionExplicacion | MejoraSesionPasaje }>(ruta, { texto: t });
      onSesion(data.sesion);
      onCupoGastado();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : "Error inesperado.");
    } finally {
      setProbando(false);
    }
  }

  async function pasar(intentoId: string, t: string) {
    setAviso(null);
    setPasando(intentoId);
    try {
      const problema = await onPasarAlTexto(hallazgo, intentoId, t);
      if (problema) setAviso(problema);
    } finally {
      setPasando(null);
    }
  }

  return (
    <div className="taller-prueba">
      <div className="item-label">
        <span>Tu arreglo de esta frase</span>
      </div>
      <textarea value={texto} rows={4} disabled={probando || agotado} onChange={(e) => setTexto(e.target.value)} />

      {probando ? (
        <Loader messages={hallazgo.tipoHallazgo === "explicacion" ? MENSAJES_EXPLICACION : MENSAJES_PASAJE} />
      ) : (
        <div className="actions" style={{ justifyContent: "space-between", alignItems: "center" }}>
          <span className="loading">
            Intento {Math.min(intentos.length + 1, max)} de {max} · cuesta unos US$
            {hallazgo.tipoHallazgo === "explicacion" ? "0,10" : "0,05"}
          </span>
          <button className="primary" disabled={agotado || !texto.trim() || cupoAgotado} onClick={probar}>
            Probar mi arreglo
          </button>
        </div>
      )}
      {agotado && <p className="warning-note">Ya usaste los {max} intentos de esta frase.</p>}
      {cupoAgotado && (
        <p className="warning-note">
          Alcanzaste tu cupo de {cupo?.limite} textos por semana para probar arreglos. Se reinicia el próximo lunes.
        </p>
      )}
      {aviso && <p className="warning-note">{aviso}</p>}

      {intentos.length > 0 && (
        <>
          <div className="item-label" style={{ marginTop: "1rem" }}>
            <span>Lo que salió de cada intento</span>
          </div>
          {[...intentos].reverse().map((intento) => {
            const aplicado = hallazgo.sesion?.aplicadoIntentoId === intento.id;
            const resultado =
              hallazgo.tipoHallazgo === "explicacion"
                ? ETIQUETAS_VEREDICTO[(intento as IntentoMejoraExplicacion).veredicto] ??
                  (intento as IntentoMejoraExplicacion).veredicto
                : ETIQUETAS_MECANISMO[(intento as IntentoMejoraPasaje).mecanismo] ??
                  (intento as IntentoMejoraPasaje).mecanismo;
            return (
              <div key={intento.id} className={`mejora-intento${aplicado ? " aplicado" : ""}`}>
                <div className="item-label">
                  <span className="badge">{etiquetaIntento(intento.id)}</span>
                  <span className="badge">{resultado}</span>
                  {aplicado && <span className="badge">Está en tu texto</span>}
                </div>
                <p className="quote">{intento.texto}</p>
                <p style={{ fontSize: "0.9rem" }}>{intento.notaMentor}</p>
                <div className="actions">
                  <button disabled={aplicado || pasando !== null} onClick={() => pasar(intento.id, intento.texto)}>
                    {aplicado ? "Ya está en tu texto" : pasando === intento.id ? "Pasando..." : "Pasar al texto"}
                  </button>
                </div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}
