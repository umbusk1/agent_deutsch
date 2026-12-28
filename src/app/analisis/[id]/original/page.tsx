"use client";

import { use, useCallback, useEffect, useState } from "react";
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
  /** Cuándo se pegó a mano el original, si se pegó. */
  pegadoEn?: string;
  puedePegar: boolean;
};

/**
 * El texto original, solo para leerlo (dic 2026, pedido de Moisés): el primer texto que subió el usuario, desde
 * cualquier versión de la Biblioteca. Si la versión 1 ya no está guardada, muestra la más antigua que queda y lo dice.
 */
export default function TextoOriginalPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [original, setOriginal] = useState<Original | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Cuadro para pegar el original cuando falta la versión 1.
  const [pegando, setPegando] = useState("");
  const [cambiandoPegado, setCambiandoPegado] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [errorPegado, setErrorPegado] = useState<string | null>(null);

  const cargar = useCallback(() => {
    return fetch(`/api/analisis/${id}/original`)
      .then((res) => res.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setOriginal(data as Original);
      })
      .catch(() => setError("No se pudo abrir el texto original."));
  }, [id]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  async function guardarPegado() {
    setGuardando(true);
    setErrorPegado(null);
    try {
      const res = await fetch(`/api/analisis/${id}/original`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ texto: pegando }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "No se pudo guardar el texto original.");
      setCambiandoPegado(false);
      setPegando("");
      await cargar();
    } catch (e) {
      setErrorPegado(e instanceof Error ? e.message : "No se pudo guardar el texto original.");
    } finally {
      setGuardando(false);
    }
  }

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
      {original.pegadoEn ? (
        <p className="loading" style={{ marginBottom: "0.5rem" }}>
          Texto original que pegaste porque la versión 1 ya no estaba guardada.
        </p>
      ) : original.faltaLaPrimera ? (
        <p className="warning-note">
          El texto original de este análisis ya no está guardado (quizá se eliminó su versión 1).
          {original.puedePegar ? " Puedes pegarlo abajo para que quede guardado." : ""}
        </p>
      ) : (
        <p className="loading" style={{ marginBottom: "0.5rem" }}>
          Texto original, tal como se analizó la primera vez.
        </p>
      )}
      <div className="card">
        <h1 style={{ marginBottom: "0.25rem" }}>{original.metaTitulo || "(sin título)"}</h1>
        {autorYMedio && <p className="quote">{autorYMedio}</p>}
        {original.faltaLaPrimera && !original.pegadoEn ? null : parrafos.length === 0 ? (
          <p className="loading">Este análisis no guardó el texto.</p>
        ) : (
          parrafos.map((p, i) => (
            <p key={i} style={{ whiteSpace: "pre-wrap" }}>
              {p}
            </p>
          ))
        )}
      </div>
      {original.faltaLaPrimera && original.puedePegar && (
        <div className="card">
          {original.pegadoEn && !cambiandoPegado ? (
            <button type="button" onClick={() => setCambiandoPegado(true)}>
              Cambiar el texto original pegado
            </button>
          ) : (
            <>
              <p style={{ marginTop: 0 }}>
                <strong>Pega aquí el texto original</strong>, tal como lo analizaste la primera vez. Queda guardado
                como el original de este texto.
              </p>
              <textarea
                value={pegando}
                onChange={(e) => setPegando(e.target.value)}
                rows={12}
                style={{ width: "100%" }}
                placeholder="Pega el texto original aquí"
              />
              {errorPegado && <div className="error-banner">{errorPegado}</div>}
              <div className="actions">
                {original.pegadoEn && (
                  <button type="button" onClick={() => setCambiandoPegado(false)} disabled={guardando}>
                    Cancelar
                  </button>
                )}
                <button className="primary" onClick={guardarPegado} disabled={guardando || !pegando.trim()}>
                  {guardando ? "Guardando..." : "Guardar como original"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
      <div className="actions">
        <Link href="/biblioteca">
          <button>Volver a la Biblioteca</button>
        </Link>
      </div>
    </div>
  );
}
