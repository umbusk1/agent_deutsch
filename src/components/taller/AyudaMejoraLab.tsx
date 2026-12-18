"use client";

import { useRef } from "react";
import type { ClasePunto } from "@/lib/puntosFlojos";

const COLORES: { clase: ClasePunto; nombre: string }[] = [
  { clase: "explicacion", nombre: "Explicación frágil o parcialmente firme" },
  { clase: "pasaje", nombre: "Pasaje que convence más por el tono que por las razones" },
  { clase: "salto", nombre: "Falta un paso antes de esta frase" },
  { clase: "paso", nombre: "Paso sin razón o unión floja entre dos frases" },
  { clase: "suelto", nombre: "Detalle suelto: no sostiene nada" },
];

/** Botón "Ayuda" de MejoraLab: abre una ventana con los pasos a seguir y qué significa cada color. */
export function AyudaMejoraLab() {
  const ref = useRef<HTMLDialogElement>(null);

  return (
    <>
      <button onClick={() => ref.current?.showModal()}>Ayuda</button>
      <dialog
        ref={ref}
        className="mlab-ayuda"
        onClick={(e) => {
          // Un clic fuera del recuadro (sobre el fondo oscuro) también la cierra.
          if (e.target === ref.current) ref.current?.close();
        }}
      >
        <h2 style={{ marginTop: 0 }}>Cómo usar MejoraLab</h2>
        <ol>
          <li>
            <strong>Tu texto está a la derecha.</strong> Lo puedes corregir ahí mismo, como en cualquier editor.
          </li>
          <li>
            <strong>Las frases en color son los puntos flojos</strong> que encontró el análisis. A la izquierda, a la
            misma altura, está la tarjeta que explica cada uno.
          </li>
          <li>
            <strong>Toca una tarjeta para abrirla.</strong> Verás qué falla, una sugerencia y, si quieres, el detalle
            del análisis. También puedes tocar una frase en color en el texto.
          </li>
          <li>
            <strong>Prueba un arreglo, si quieres.</strong> En las explicaciones y los pasajes puedes escribir cómo lo
            dirías y pulsar «Probar mi arreglo» (cuesta unos centavos). Si el resultado te convence, «Pasar al texto»
            pone tu arreglo en el lugar de la frase.
          </li>
          <li>
            <strong>Guarda cuando quieras.</strong> «Guardar borrador» no cuesta nada y puedes volver otro día.
          </li>
          <li>
            <strong>Cuando el texto esté listo,</strong> pulsa «Analizar como versión nueva». Se analiza todo desde
            cero (unos US$0,50) y después puedes ver qué cambió respecto a esta versión.
          </li>
        </ol>
        <h3>Qué significa cada color</h3>
        <ul className="mlab-ayuda-colores">
          {COLORES.map((c) => (
            <li key={c.clase}>
              <mark className={`marca-${c.clase}`}>&nbsp;&nbsp;&nbsp;&nbsp;</mark> {c.nombre}
            </li>
          ))}
        </ul>
        <div className="actions">
          <button className="primary" onClick={() => ref.current?.close()}>
            Entendido
          </button>
        </div>
      </dialog>
    </>
  );
}
