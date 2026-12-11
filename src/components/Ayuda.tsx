"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { GLOSARIO, type ClaveGlosario } from "@/lib/glosario";

const ANCHO_GLOBO = 300;
const MARGEN = 8;
/** Por debajo de este ancho de pantalla, la ayuda se abre como una hoja abajo de la pantalla (ver globals.css). */
const ANCHO_MOVIL = 600;

/**
 * Ícono "?" junto a un término: al tocarlo abre su explicación en palabras llanas, con un ejemplo, sacada del
 * glosario único (lib/glosario.ts). Funciona con un toque (no depende de pasar el mouse), así que sirve igual
 * en el teléfono. Se cierra con otro toque, tocando fuera, con Escape o al desplazar la página.
 */
export function Ayuda({ clave }: { clave: ClaveGlosario }) {
  const entrada = GLOSARIO[clave];
  const [abierta, setAbierta] = useState(false);
  const [posicion, setPosicion] = useState<CSSProperties | null>(null);
  const contenedor = useRef<HTMLSpanElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const id = useId();

  function abrir() {
    const r = boton.current?.getBoundingClientRect();
    if (!r || window.innerWidth < ANCHO_MOVIL) {
      setPosicion(null);
    } else {
      // En escritorio, el globo se pone debajo del "?" sin salirse de los bordes de la ventana; si no cabe
      // debajo, va arriba.
      const left = Math.min(
        Math.max(r.left + r.width / 2 - ANCHO_GLOBO / 2, MARGEN),
        window.innerWidth - ANCHO_GLOBO - MARGEN
      );
      const cabeAbajo = r.bottom + 260 < window.innerHeight;
      setPosicion(
        cabeAbajo
          ? { left, top: r.bottom + 6, width: ANCHO_GLOBO }
          : { left, bottom: window.innerHeight - r.top + 6, width: ANCHO_GLOBO }
      );
    }
    setAbierta(true);
  }

  useEffect(() => {
    if (!abierta) return;
    const tocarFuera = (e: PointerEvent) => {
      if (contenedor.current && !contenedor.current.contains(e.target as Node)) setAbierta(false);
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAbierta(false);
        boton.current?.focus();
      }
    };
    const cerrar = () => setAbierta(false);
    // Desplazar la página cierra el globo (quedaría flotando lejos de su "?"), pero no desplazarse dentro de él.
    const desplazar = (e: Event) => {
      if (!(contenedor.current && e.target instanceof Node && contenedor.current.contains(e.target))) cerrar();
    };
    document.addEventListener("pointerdown", tocarFuera);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", desplazar, true);
    window.addEventListener("resize", cerrar);
    return () => {
      document.removeEventListener("pointerdown", tocarFuera);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("scroll", desplazar, true);
      window.removeEventListener("resize", cerrar);
    };
  }, [abierta]);

  return (
    <span className="ayuda" ref={contenedor}>
      <button
        ref={boton}
        type="button"
        className="ayuda-boton"
        aria-label={`Qué quiere decir «${entrada.termino}»`}
        aria-expanded={abierta}
        aria-controls={abierta ? id : undefined}
        onClick={(e) => {
          // El "?" puede estar dentro de un rótulo o de una fila que reacciona al clic: que no lo active.
          e.preventDefault();
          e.stopPropagation();
          if (abierta) setAbierta(false);
          else abrir();
        }}
      >
        ?
      </button>
      {abierta && (
        <span
          className={`ayuda-globo${posicion ? "" : " ayuda-globo-hoja"}`}
          id={id}
          role="dialog"
          aria-label={entrada.termino}
          style={posicion ?? undefined}
        >
          <span className="ayuda-titulo">
            <strong>{entrada.termino}</strong>
            <button type="button" className="ayuda-cerrar" aria-label="Cerrar" onClick={() => setAbierta(false)}>
              ×
            </button>
          </span>
          <span className="ayuda-texto">{entrada.explicacion}</span>
          {"puntos" in entrada &&
            entrada.puntos.map((p) => (
              <span className="ayuda-punto" key={p}>
                {p}
              </span>
            ))}
          <span className="ayuda-ejemplo">
            <em>Ejemplo:</em> {entrada.ejemplo}
          </span>
        </span>
      )}
    </span>
  );
}
