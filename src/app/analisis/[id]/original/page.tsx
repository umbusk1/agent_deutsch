"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { ordenarParrafos } from "@/lib/puntosFlojos";

type Original = {
  id: string;
  texto: string;
  metaTitulo?: string;
  metaAutor?: string;
  metaMedio?: string;
  metaFecha?: string;
  esSeguimiento: boolean;
  versionNumero: number;
  faltaLaPrimera: boolean;
};

/**
 * El texto original, solo para leerlo (dic 2026, pedido de Moisés): el primer texto que subió el usuario, desde
 * cualquier versión de la Biblioteca. Si la versión 1 ya no está guardada, muestra la más antigua que queda y lo dice.
 */
export default function TextoOriginalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [original, setOriginal] = useState<Original | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/analisis/${id}/original`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setOriginal(data as Original);
      })
      .catch(() => setError("No se pudo abrir el texto original."));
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
  if (!original) {
    return (
      <div className="container">
        <p className="loading">Abriendo el texto original...</p>
      </div>
    );
  }

  // Una versión de seguimiento ya trae los párrafos como los dejó el autor; las demás se ordenan igual que en MejoraLab.
  const texto = original.esSeguimiento ? original.texto : ordenarParrafos(original.texto).texto;
  const parrafos = texto.split(/\n[ \t]*\n+/).map((p) => p.trim()).filter(Boolean);
  const autorYMedio = [original.metaAutor, original.metaMedio, original.metaFecha].filter(Boolean).join(" · ");

  return (
    <div className="container">
      {original.faltaLaPrimera ? (
        <p className="warning-note">
          La versión 1 de este texto ya no está guardada (quizá se eliminó). Te muestro la versión más antigua que
          queda: la versión {original.versionNumero}.
        </p>
      ) : (
        <p className="loading" style={{ marginBottom: "0.5rem" }}>
          Texto original, tal como se analizó la primera vez.
        </p>
      )}
      <div className="card">
        <h1 style={{ marginBottom: "0.25rem" }}>{original.metaTitulo || "(sin título)"}</h1>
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
      </div>
    </div>
  );
}
