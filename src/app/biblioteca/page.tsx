"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { AnalisisResumen } from "@/lib/analisis";

type Identidad = { username: string; fullName?: string; isAdmin: boolean };

type Quota = {
  unlimited: boolean;
  limit?: number;
  used?: number;
  remaining?: number;
};

type Grupo<T> = { key: string; label: string; items: T[] };

function monthKeyDe(fechaPreferida: string | undefined, fechaRespaldo: string): string {
  const fecha = fechaPreferida?.trim();
  const parsed = fecha && !Number.isNaN(Date.parse(fecha)) ? new Date(fecha) : new Date(fechaRespaldo);
  return `${parsed.getUTCFullYear()}-${String(parsed.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabelDe(key: string): string {
  const [year, month] = key.split("-").map(Number);
  const fecha = new Date(Date.UTC(year, month - 1, 1));
  const label = new Intl.DateTimeFormat("es", { month: "long", year: "numeric", timeZone: "UTC" }).format(fecha);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function agruparPorMes<T>(items: T[], getKey: (item: T) => string): Grupo<T>[] {
  const grupos = new Map<string, Grupo<T>>();
  for (const item of items) {
    const key = getKey(item);
    if (!grupos.has(key)) {
      grupos.set(key, { key, label: monthLabelDe(key), items: [] });
    }
    grupos.get(key)!.items.push(item);
  }
  return [...grupos.values()];
}

export default function Biblioteca() {
  const [analisis, setAnalisis] = useState<AnalisisResumen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [identidad, setIdentidad] = useState<Identidad | null>(null);
  const [cupoAnalisis, setCupoAnalisis] = useState<Quota | null>(null);

  const [expandedMonths, setExpandedMonths] = useState<Set<string> | null>(null);
  const [deletingAnalisisId, setDeletingAnalisisId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Comparaciones viejas (dic 2026): la función se quitó; el admin ve cuántas quedan guardadas y puede borrarlas.
  const [comparacionesViejas, setComparacionesViejas] = useState<{ total: number; autores: string[] } | null>(null);
  const [borrandoComparaciones, setBorrandoComparaciones] = useState(false);
  const [avisoComparaciones, setAvisoComparaciones] = useState<string | null>(null);

  // Sesiones por usuario (dic 2026): cada persona ve lo suyo; un admin puede ver lo de todos con un botón.
  const [verTodos, setVerTodos] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ metaFecha: "", metaAutor: "", metaMedio: "", metaTitulo: "" });
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  function cargarAnalisis(todos = verTodos) {
    return fetch(todos ? "/api/analisis?todos=1" : "/api/analisis")
      .then((res) => res.json())
      .then((data) => {
        if (data.error) setError(data.error);
        else setAnalisis(data.analisis);
      })
      .catch(() => setError("No se pudo cargar la biblioteca."));
  }


  function alternarVerTodos() {
    const nuevo = !verTodos;
    setVerTodos(nuevo);
    setAnalisis(null);
    cargarAnalisis(nuevo);
  }

  // Solo al abrir la página; después, «Ver los de todos» vuelve a cargar las listas.
  useEffect(() => {
    cargarAnalisis(false);

    fetch("/api/usage")
      .then((res) => res.json())
      .then((data) => {
        if (!data.error) {
          setIdentidad({ username: data.username, fullName: data.fullName, isAdmin: Boolean(data.isAdmin) });
          setCupoAnalisis(data);
        }
      })
      .catch(() => {});

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // De más a menos reciente según cuándo se analizó (dic 2026, pedido de Moisés). Antes se ordenaba por la fecha de
  // publicación, que es un campo escrito a mano y a veces no se reconoce como fecha: eso desordenaba la lista.
  const gruposAnalisis = useMemo(
    () =>
      analisis
        ? agruparPorMes(
            [...analisis].sort((x, y) => Date.parse(y.creadoEn) - Date.parse(x.creadoEn)),
            (item) => monthKeyDe(undefined, item.creadoEn)
          )
        : [],
    [analisis]
  );
  const grupos = gruposAnalisis;

  function toggleMonth(key: string) {
    setExpandedMonths((prev) => {
      // Sin tocar todavía: el default es solo el mes más reciente expandido, calculado acá (no en un
      // efecto) para no disparar un setState en cascada al montar.
      const base = prev ?? (grupos[0] ? new Set([grupos[0].key]) : new Set<string>());
      const next = new Set(base);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  // Solo para el admin: cuántas comparaciones quedan guardadas y de quién son.
  useEffect(() => {
    if (!identidad?.isAdmin) return;
    fetch("/api/comparacion?todos=1")
      .then((res) => res.json())
      .then((data) => {
        if (!Array.isArray(data.comparaciones)) {
          setAvisoComparaciones(data.error ?? "No pude revisar si quedan comparaciones guardadas.");
          return;
        }
        const lista = data.comparaciones as { creadoPor: string }[];
        setComparacionesViejas({ total: lista.length, autores: [...new Set(lista.map((c) => c.creadoPor))] });
      })
      .catch(() => setAvisoComparaciones("No pude revisar si quedan comparaciones guardadas."));
  }, [identidad?.isAdmin]);

  async function borrarComparacionesViejas() {
    if (!comparacionesViejas) return;
    if (
      !window.confirm(
        `¿Borrar las ${comparacionesViejas.total} comparaciones guardadas? Solo se borran las comparaciones, no los análisis ni sus versiones. No se puede deshacer.`
      )
    ) {
      return;
    }
    setBorrandoComparaciones(true);
    try {
      const res = await fetch("/api/comparacion", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "No se pudieron borrar las comparaciones.");
      setAvisoComparaciones(`Listo: borré ${data.borradas} ${data.borradas === 1 ? "comparación" : "comparaciones"}.`);
      setComparacionesViejas({ total: 0, autores: [] });
    } catch (e) {
      setAvisoComparaciones(e instanceof Error ? e.message : "No se pudieron borrar las comparaciones.");
    } finally {
      setBorrandoComparaciones(false);
    }
  }

  async function confirmarEliminarAnalisis(id: string) {
    setDeleteError(null);
    try {
      const res = await fetch(`/api/analisis/${id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error inesperado.");
      setAnalisis((prev) => (prev ? prev.filter((a) => a.id !== id) : prev));
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "No se pudo eliminar el análisis.");
    } finally {
      setDeletingAnalisisId(null);
    }
  }


  function puedeEditar(item: AnalisisResumen): boolean {
    return Boolean(identidad && (identidad.username === item.usuario || identidad.isAdmin));
  }

  // A diferencia de puedeEditar, sin excepción para admin: Mejora es un espacio de trabajo personal del
  // autor sobre su propio texto, no una tarea administrativa — un admin puede ver/editar cualquier análisis,
  // pero no le corresponde poner a prueba reformulaciones de un texto ajeno. El servidor hace cumplir esto
  // mismo en cada ruta de Mejora (lista, evaluar, aplicar); este chequeo es solo para no ofrecer un botón que
  // de todos modos terminaría en 403.
  function puedeMejorar(item: AnalisisResumen): boolean {
    return Boolean(identidad && identidad.username === item.usuario);
  }

  function comenzarEdicion(item: AnalisisResumen) {
    setEditingId(item.id);
    setEditForm({
      metaFecha: item.metaFecha,
      metaAutor: item.metaAutor,
      metaMedio: item.metaMedio,
      metaTitulo: item.metaTitulo,
    });
    setEditError(null);
  }

  async function guardarEdicion(id: string) {
    if (!editForm.metaTitulo.trim()) {
      setEditError("El título es obligatorio.");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      const res = await fetch(`/api/analisis/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editForm),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Error inesperado.");
      await cargarAnalisis();
      setEditingId(null);
    } catch (e) {
      setEditError(e instanceof Error ? e.message : "No se pudo guardar la edición.");
    } finally {
      setEditSaving(false);
    }
  }


  const analisisAgotado = cupoAnalisis && !cupoAnalisis.unlimited && (cupoAnalisis.remaining ?? 0) <= 0;

  const cargando = analisis === null;
  const vacio = analisis?.length === 0;

  return (
    <div className="container" style={{ paddingTop: "0.75rem" }}>
      <p className="loading" style={{ marginBottom: "1.5rem" }}>Biblioteca: los análisis que ya se hicieron.</p>

      <div className="actions" style={{ justifyContent: "space-between", marginBottom: "1.5rem" }}>
        {analisisAgotado ? (
          <button className="primary" disabled title="Ya usaste todo tu cupo de análisis de esta semana.">
            + Nuevo análisis
          </button>
        ) : (
          <Link href="/nuevo">
            <button className="primary">+ Nuevo análisis</button>
          </Link>
        )}
        <span style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
          {cupoAnalisis && !cupoAnalisis.unlimited && (
            <span className="loading">
              {analisisAgotado
                ? `Ya usaste tus ${cupoAnalisis.limit} análisis de esta semana.`
                : `Te quedan ${cupoAnalisis.remaining} de ${cupoAnalisis.limit} análisis esta semana.`}
            </span>
          )}
          {/* Sesiones por usuario: un admin puede ver también los análisis de los demás. */}
          {identidad?.isAdmin && (
            <button type="button" onClick={alternarVerTodos}>
              {verTodos ? "Ver solo los míos" : "Ver los de todos"}
            </button>
          )}
        </span>
      </div>


      {identidad?.isAdmin && comparacionesViejas && comparacionesViejas.total > 0 && (
        <div className="card">
          <p style={{ marginTop: 0 }}>
            Quedan guardadas {comparacionesViejas.total}{" "}
            {comparacionesViejas.total === 1 ? "comparación" : "comparaciones"} de cuando la app las tenía (hechas por:{" "}
            {comparacionesViejas.autores.join(", ")}). Ya no se pueden abrir desde la app.
          </p>
          <button onClick={borrarComparacionesViejas} disabled={borrandoComparaciones}>
            {borrandoComparaciones ? "Borrando..." : "Borrar las comparaciones guardadas"}
          </button>
        </div>
      )}
      {identidad?.isAdmin && comparacionesViejas && comparacionesViejas.total === 0 && !avisoComparaciones && (
        <p className="loading">No quedan comparaciones guardadas.</p>
      )}
      {avisoComparaciones && <p className="warning-note">{avisoComparaciones}</p>}
      {error && <div className="error-banner">{error}</div>}
      {deleteError && <div className="error-banner">{deleteError}</div>}

      {cargando && !error && <p className="loading">Cargando biblioteca...</p>}
      {!cargando && vacio && (
        <div className="card">
          <p>Todavía no hay análisis guardados.</p>
        </div>
      )}

      {grupos.map((grupo) => {
        const expandido = expandedMonths ? expandedMonths.has(grupo.key) : grupo.key === grupos[0]?.key;
        return (
          <div key={grupo.key} className="card">
            <button
              onClick={() => toggleMonth(grupo.key)}
              className="biblioteca-mes"
              aria-expanded={expandido}
            >
              <span>{expandido ? "▾" : "▸"} {grupo.label}</span>
              <span className="badge">{grupo.items.length}</span>
            </button>

            {expandido &&
              (grupo.items as AnalisisResumen[]).map((item) =>
                editingId === item.id ? (
                  <div key={item.id} className="item">
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                        gap: "0.5rem",
                        marginBottom: "0.5rem",
                      }}
                    >
                      <input
                        type="text"
                        value={editForm.metaTitulo}
                        onChange={(e) => setEditForm((f) => ({ ...f, metaTitulo: e.target.value }))}
                        placeholder="Título corto"
                      />
                      <input
                        type="text"
                        value={editForm.metaAutor}
                        onChange={(e) => setEditForm((f) => ({ ...f, metaAutor: e.target.value }))}
                        placeholder="Autor (opcional)"
                      />
                      <input
                        type="text"
                        value={editForm.metaMedio}
                        onChange={(e) => setEditForm((f) => ({ ...f, metaMedio: e.target.value }))}
                        placeholder="Medio (opcional)"
                      />
                      <input
                        type={!editForm.metaFecha || /^\d{4}-\d{2}-\d{2}$/.test(editForm.metaFecha) ? "date" : "text"}
                        aria-label="Fecha del artículo (opcional)"
                        value={editForm.metaFecha}
                        onChange={(e) => setEditForm((f) => ({ ...f, metaFecha: e.target.value }))}
                        placeholder="Fecha (opcional)"
                      />
                    </div>
                    {editError && <div className="error-banner">{editError}</div>}
                    <div className="actions" style={{ marginTop: 0 }}>
                      <button onClick={() => setEditingId(null)} disabled={editSaving}>Cancelar</button>
                      <button className="primary" onClick={() => guardarEdicion(item.id)} disabled={editSaving}>
                        {editSaving ? "Guardando..." : "Guardar"}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div key={item.id} className="item biblioteca-fila">
                    <span className="avatar" title={item.usuario}>{item.iniciales}</span>
                    <div className="biblioteca-fila-info">
                      {/* Título y, a su lado, las estadísticas del texto (dic 2026, pedido de Moisés). */}
                      <div className="biblioteca-fila-titulo">
                        <span>{item.metaTitulo || "(sin título)"}</span>
                        <span className="badge">
                          {item.totalProblemas} {item.totalProblemas === 1 ? "problema" : "problemas"},{" "}
                          {item.problemasConExplicacion} con explicación
                        </span>
                        {item.versionNumero && (
                          <span className="badge">
                            Versión {item.versionNumero}
                            {item.seguimiento ? " · seguimiento" : ""}
                          </span>
                        )}
                        {item.seguimiento && (
                          <span className="badge">
                            {item.seguimiento.resueltas} de {item.seguimiento.total} resueltas
                          </span>
                        )}
                      </div>
                      <div className="item-label" style={{ marginBottom: 0 }}>
                        <span>
                          {[item.metaAutor, item.metaMedio, item.metaFecha].filter(Boolean).join(" · ") || "Sin metadatos"}
                        </span>
                      </div>
                      {item.editadoPor && (
                        <div className="item-label" style={{ marginBottom: 0 }}>
                          <span>Editado por {item.editadoPor} · {new Date(item.editadoEn!).toLocaleString("es")}</span>
                        </div>
                      )}
                    </div>
                    {/* Debajo, todos los botones en una misma línea, también el de eliminar. */}
                    <div className="biblioteca-fila-botones">
                      {/* Orden pedido por Moisés (dic 2026): Original, Datos básicos, Reporte inicial, MejoraLab, Eliminar. */}
                      <Link href={`/analisis/${item.id}/original`} title="Leer el primer texto que se analizó">
                        <button>Original</button>
                      </Link>
                      {puedeEditar(item) && (
                        <button onClick={() => comenzarEdicion(item)} title="Cambiar el título, el autor, el medio o la fecha">
                          Datos básicos
                        </button>
                      )}
                      <Link href={`/analisis/${item.reporteId}`} title="El reporte del análisis completo">
                        <button>Reporte inicial</button>
                      </Link>
                      {/* MejoraLab (Sprint 5): reúne Mejora, el texto con cambios y las versiones. */}
                      {puedeMejorar(item) && (
                        <Link href={`/analisis/${item.id}/mejoralab`} title="Corregir el texto con sus puntos de mejora a la vista">
                          <button>MejoraLab</button>
                        </Link>
                      )}
                      {identidad?.isAdmin &&
                        (deletingAnalisisId === item.id ? (
                          <>
                            <button onClick={() => setDeletingAnalisisId(null)}>Cancelar</button>
                            <button onClick={() => confirmarEliminarAnalisis(item.id)}>Confirmar</button>
                          </>
                        ) : (
                          <button onClick={() => setDeletingAnalisisId(item.id)} aria-label="Eliminar" title="Eliminar">
                            🗑
                          </button>
                        ))}
                    </div>
                  </div>
                )
              )}

          </div>
        );
      })}

    </div>
  );
}
