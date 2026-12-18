"use client";

import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef } from "react";
import type { ClasePunto } from "@/lib/puntosFlojos";

export type Marca = { clave: string; clase: ClasePunto; inicio: number; fin: number; resuelta?: boolean };

export type EditorMarcadoHandle = {
  /** Lleva la vista a la marca de un punto y selecciona su frase en el texto. */
  ubicar: (clave: string) => boolean;
  /** Altura (en píxeles, desde el borde de arriba del editor) donde empieza la frase de cada punto. */
  alturas: () => Record<string, number>;
};

type Props = {
  valor: string;
  onCambio: (texto: string) => void;
  marcas: Marca[];
  activa: string | null;
  /** Se llama cuando el cursor cae dentro de una frase marcada (para resaltar su tarjeta). */
  onCursorEnMarca: (clave: string | null) => void;
};

// Orden de preferencia cuando dos marcas se pisan: se pinta la más importante.
const PRIORIDAD: Record<ClasePunto, number> = { explicacion: 0, pasaje: 1, salto: 2, paso: 3, suelto: 4 };

type Tramo = { desde: number; hasta: number; marca: Marca | null; activa: boolean };

function tramosDe(texto: string, marcas: Marca[], activa: string | null): Tramo[] {
  const cortes = new Set<number>([0, texto.length]);
  for (const m of marcas) {
    cortes.add(m.inicio);
    cortes.add(m.fin);
  }
  const lista = [...cortes].filter((n) => n >= 0 && n <= texto.length).sort((a, b) => a - b);
  const tramos: Tramo[] = [];
  for (let i = 0; i < lista.length - 1; i++) {
    const desde = lista[i];
    const hasta = lista[i + 1];
    if (desde === hasta) continue;
    const encima = marcas.filter((m) => m.inicio <= desde && m.fin >= hasta);
    const activaAqui = encima.find((m) => m.clave === activa) ?? null;
    const marca = activaAqui ?? [...encima].sort((a, b) => PRIORIDAD[a.clase] - PRIORIDAD[b.clase])[0] ?? null;
    tramos.push({ desde, hasta, marca, activa: Boolean(activaAqui) });
  }
  return tramos;
}

/**
 * Caja de texto con frases marcadas en color. Un textarea no puede pintar partes de su texto, así que detrás va
 * una copia invisible del mismo texto con las marcas, alineada letra por letra; el textarea queda encima, con
 * fondo transparente. La caja crece con el texto (sin barra propia) para que las dos capas no se desalineen.
 */
export const EditorMarcado = forwardRef<EditorMarcadoHandle, Props>(function EditorMarcado(
  { valor, onCambio, marcas, activa, onCursorEnMarca },
  ref
) {
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const fondoRef = useRef<HTMLDivElement>(null);
  const tramos = useMemo(() => tramosDe(valor, marcas, activa), [valor, marcas, activa]);

  // La caja crece con el texto. Se mide de nuevo cuando cambia el texto y cuando cambia el ancho de la ventana
  // (con otro ancho, las líneas se parten distinto y el texto ocupa más o menos alto).
  useLayoutEffect(() => {
    const el = areaRef.current;
    if (!el) return;
    const medir = () => {
      // Para medir hay que achicar la caja un instante; si la página se acorta, el navegador la desplaza y el texto
      // "salta". Por eso se guarda dónde estaba la página y se vuelve ahí.
      const x = window.scrollX;
      const y = window.scrollY;
      el.style.height = "auto";
      el.style.height = `${el.scrollHeight + 2}px`;
      if (window.scrollY !== y || window.scrollX !== x) window.scrollTo(x, y);
    };
    medir();
    window.addEventListener("resize", medir);
    return () => window.removeEventListener("resize", medir);
  }, [valor]);

  useImperativeHandle(ref, () => ({
    ubicar(clave: string) {
      const m = marcas.find((x) => x.clave === clave);
      const area = areaRef.current;
      if (!m || !area) return false;
      const marcaEl = fondoRef.current?.querySelector<HTMLElement>(`[data-desde="${m.inicio}"]`);
      marcaEl?.scrollIntoView({ block: "center", behavior: "smooth" });
      area.focus({ preventScroll: true });
      area.setSelectionRange(m.inicio, m.fin);
      return true;
    },
    alturas() {
      const fondo = fondoRef.current;
      const res: Record<string, number> = {};
      if (!fondo) return res;
      for (const m of marcas) {
        // Cada tramo lleva data-desde, y toda marca empieza justo donde empieza un tramo.
        const el = fondo.querySelector<HTMLElement>(`[data-desde="${m.inicio}"]`);
        if (el) res[m.clave] = el.offsetTop;
      }
      return res;
    },
  }));

  function revisarCursor() {
    const el = areaRef.current;
    if (!el) return;
    const pos = el.selectionStart;
    const encima = marcas
      .filter((m) => m.inicio <= pos && m.fin >= pos)
      .sort((a, b) => PRIORIDAD[a.clase] - PRIORIDAD[b.clase]);
    onCursorEnMarca(encima[0]?.clave ?? null);
  }

  return (
    <div className="editor-marcado">
      <div className="editor-marcado-fondo" ref={fondoRef} aria-hidden="true">
        {tramos.map((t) =>
          t.marca ? (
            <mark
              key={t.desde}
              data-desde={t.desde}
              className={`marca-${t.marca.clase}${t.marca.resuelta ? " marca-resuelta" : ""}${t.activa ? " marca-activa" : ""}`}
            >
              {valor.slice(t.desde, t.hasta)}
            </mark>
          ) : (
            <span key={t.desde} data-desde={t.desde}>
              {valor.slice(t.desde, t.hasta)}
            </span>
          )
        )}
        {/* Un salto de línea al final no ocupa espacio si no lleva algo detrás. */}
        {"\n "}
      </div>
      <textarea
        ref={areaRef}
        className="editor-marcado-area"
        value={valor}
        spellCheck
        onChange={(e) => onCambio(e.target.value)}
        onClick={revisarCursor}
        onKeyUp={revisarCursor}
      />
    </div>
  );
});
