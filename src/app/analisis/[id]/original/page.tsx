"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import type { AnalisisGuardado } from "@/lib/analisis";
import { ordenarParrafos } from "@/lib/puntosFlojos";

/**
 * El texto tal como se guardó en esta versión, solo para leerlo (dic 2026, pedido de Moisés: botón «Original» en la
 * Biblioteca). En una versión 2 o posterior, un enlace lleva al texto de la versión 1, el que se analizó primero.
 */
export default function TextoOriginalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [registro, setRegistro] = useState<AnalisisGuardado | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/analisis/${id}`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setRegistro(data as AnalisisGuardado);
      })
      .catch(() => setError("No se pudo abrir el texto."));
  }, [id]);

  if (error) {
    return (
      <div className="container">
        <div className="error-banner">{error}</div>
        <Link href="/biblioteca">
          <button>Volver a la Biblioteca</button>
        </Link>
      </div>
    );
  }
  if (!registro) {
    return (
      <div className="container">
        <p className="loading">Abriendo el texto...</p>
      </div>
    );
  }

  // Una versión de seguimiento ya trae los párrafos como los dejó el autor; las demás se ordenan igual que en MejoraLab.
  const texto = registro.seguimiento ? registro.texto ?? "" : ordenarParrafos(registro.texto ?? "").texto;
  const parrafos = texto.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  const autorYMedio = [registro.metaAutor, registro.metaMedio, registro.metaFecha].filter(Boolean).join(" · ");
  const numero = registro.versionNumero ?? 1;
  const raizId = registro.versionRaizId;

  return (
    <div className="container">
      <p className="loading" style={{ marginBottom: "0.5rem" }}>
        {numero > 1 ? `Texto de la versión ${numero}` : "Texto original, tal como se analizó"}
      </p>
      <div className="card">
        <h1 style={{ marginBottom: "0.25rem" }}>{registro.metaTitulo || "(sin título)"}</h1>
        {autorYMedio && <p className="quote">{autorYMedio}</p>}
        {parrafos.length === 0 ? (
          <p className="loading">Este análisis no guardó el texto.</p>
        ) : (
          parrafos.map((p, i) => (
            <p key={i} style={{ whiteSpace: "pre-wrap" }}>
              {p}
            </p>
          ))
        )}
      </div>
      <div className="actions">
        <Link href="/biblioteca">
          <button>Volver a la Biblioteca</button>
        </Link>
        {numero > 1 && raizId && raizId !== registro.id && (
          <Link href={`/analisis/${raizId}/original`}>
            <button>Ver el texto de la versión 1</button>
          </Link>
        )}
      </div>
    </div>
  );
}
