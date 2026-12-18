"use client";

import { useRef } from "react";
import type { ClasePunto } from "@/lib/puntosFlojos";

const COLORES: { clase: ClasePunto; nombre: string }[] = [
  { clase: "explicacion", nombre: "Explicación frágil o parcialmente firme" },
  { clase: "pasaje", nombre: "Pasaje que convence más por el tono que por las razones" },
  { clase: "salto", nombre: "Falta un paso antes de esta frase" },
  { clase: "paso", nombre: "Paso sin razón o unión entre dos frases que hay que reforzar" },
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
        <div className="mlab-ayuda-cabeza">
          <h2>Cómo usar MejoraLab</h2>
          <button onClick={() => ref.current?.close()} aria-label="Cerrar la ayuda">
            Cerrar
          </button>
        </div>
        <ol>
          <li>
            <strong>Tu texto está a la derecha.</strong> Lo corriges ahí mismo, como en cualquier editor. Todo se
            guarda solo mientras escribes.
          </li>
          <li>
            <strong>Las frases en color son los puntos de mejora.</strong> A la izquierda, a la misma altura, está la
            tarjeta que explica cada uno. Si corriges una frase, su tarjeta la sigue.
          </li>
          <li>
            <strong>Toca una tarjeta para abrirla</strong> (o toca la frase en color). Verás qué falla y una
            sugerencia.
          </li>
          <li>
            <strong>Si quieres, prueba un arreglo.</strong> En las explicaciones y los pasajes, «Probar mi arreglo»
            revisa cómo lo dirías (cuesta unos centavos) y «Pasar al texto» lo pone en el lugar de la frase.
          </li>
          <li>
            <strong>Después de corregir, pulsa «Revisar mis cambios».</strong> Mira solo las observaciones que
            tocaste, te dice cuáles quedaron resueltas y guarda tu texto como versión nueva en la Biblioteca (cuesta
            unos centavos). No agrega observaciones nuevas: la
            lista de la primera revisión es la única, así que solo puede achicarse.
          </li>
          <li>
            <strong>La «Revisión completa» es aparte.</strong> Analiza todo desde cero como versión nueva (unos
            US$0,50) y puede traer observaciones nuevas. Úsala solo cuando quieras una segunda mirada completa.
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
