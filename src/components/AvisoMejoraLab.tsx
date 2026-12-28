"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// Dic 28 (pedido de Moisés): una invitación a mejorar el texto en MejoraLab cuando el autor sale del reporte hacia
// otra página de la app sin haberlo abierto. Sale una sola vez por texto (se recuerda en este navegador).

function claveAviso(analisisId: string): string {
  return `agente-deutsch:aviso-mejoralab:${analisisId}`;
}

/** Marca que este texto ya no necesita la invitación (se abrió MejoraLab o ya se mostró). */
export function marcarAvisoMejoraLab(analisisId: string) {
  try {
    localStorage.setItem(claveAviso(analisisId), "1");
  } catch {
    // Sin almacenamiento local, la invitación puede volver a salir: no es grave.
  }
}

function yaSeMostro(analisisId: string): boolean {
  try {
    return localStorage.getItem(claveAviso(analisisId)) === "1";
  } catch {
    return false;
  }
}

export function AvisoMejoraLab({ analisisId, activo }: { analisisId: string | null; activo: boolean }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  // A dónde iba cuando salió la invitación (una ref, para que el cierre lea siempre el valor de ahora).
  const destino = useRef<string | null>(null);

  useEffect(() => {
    if (!activo || !analisisId) return;
    const id = analisisId;
    function alHacerClic(e: MouseEvent) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const enlace = (e.target as Element | null)?.closest?.("a");
      if (!enlace || enlace.target === "_blank" || enlace.hasAttribute("download")) return;
      const url = new URL(enlace.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      // Un enlace dentro de la misma página (por ejemplo, un "#") no es salir del reporte.
      if (url.pathname === window.location.pathname) return;
      if (url.pathname.startsWith(`/analisis/${id}/mejoralab`)) return;
      if (yaSeMostro(id)) return;
      e.preventDefault();
      e.stopPropagation();
      marcarAvisoMejoraLab(id);
      destino.current = url.pathname + url.search + url.hash;
      ref.current?.showModal();
    }
    document.addEventListener("click", alHacerClic, true);
    return () => document.removeEventListener("click", alHacerClic, true);
  }, [activo, analisisId]);

  if (!activo || !analisisId) return null;

  return (
    <dialog
      ref={ref}
      className="mlab-ayuda"
      onClick={(e) => {
        if (e.target === ref.current) ref.current?.close();
      }}
      onClose={() => {
        // Cerrar sin elegir (Esc o clic afuera) deja ir a donde iba.
        const ir = destino.current;
        destino.current = null;
        if (ir) router.push(ir);
      }}
    >
      <div className="mlab-ayuda-cabeza">
        <h2>¿Quieres mejorar este texto?</h2>
      </div>
      <p>
        En MejoraLab ves tu texto al lado de sus puntos de mejora, cambias lo que quieras y el agente te dice si el
        cambio resolvió cada punto.
      </p>
      <div className="actions" style={{ marginTop: "1rem" }}>
        <button
          type="button"
          onClick={() => {
            ref.current?.close();
          }}
        >
          Ahora no
        </button>
        <button
          type="button"
          className="primary"
          onClick={() => {
            destino.current = `/analisis/${analisisId}/mejoralab`;
            ref.current?.close();
          }}
        >
          Abrir MejoraLab
        </button>
      </div>
    </dialog>
  );
}
