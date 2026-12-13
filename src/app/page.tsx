import Link from "next/link";
import { ETIQUETAS_VEREDICTO } from "@/lib/etiquetas";

// Portada (Sprint 3, dic 2026): la primera pantalla de quien llega sin conocer la app ni las ideas de Deutsch.
// Tres frases sobre qué hace, un ejemplo corto y un botón para empezar. La Biblioteca se movió a /biblioteca.
// El ejemplo es el mismo del glosario de "Acerca de" (alquileres y turistas), para que se reconozca después.
export default function Portada() {
  return (
    <div className="container">
      <div className="card portada">
        <h1>Pon a prueba las explicaciones de un texto</h1>

        <p className="portada-frase">
          Pegas un artículo o ensayo de opinión, y el agente busca la pregunta que ese texto intenta responder.
        </p>
        <p className="portada-frase">
          Después pone a prueba cada explicación que da el texto: le cambia una pieza a la vez y mira si la
          explicación se sostiene o si cualquier otra pieza serviría igual de bien.
        </p>
        <p className="portada-frase">
          Al final te entrega un reporte en palabras sencillas: qué partes del argumento están bien amarradas, cuáles
          están flojas y dónde el texto presiona al lector en vez de darle razones.
        </p>

        <div className="actions portada-acciones">
          <Link href="/nuevo">
            <button className="primary portada-boton">Empezar un análisis</button>
          </Link>
        </div>
        <p className="loading portada-nota">
          El agente hace todos los pasos solo y te muestra el avance. Si prefieres revisar y corregir cada paso,
          puedes cambiar al modo experto antes de empezar.
        </p>
      </div>

      <div className="card">
        <h2 className="portada-subtitulo">Un ejemplo</h2>
        <div className="quote">
          &ldquo;Los alquileres de la ciudad subieron mucho porque los dueños prefieren alquilar los apartamentos a
          turistas por días.&rdquo;
        </div>
        <ol className="portada-ejemplo">
          <li>
            <strong>La pregunta que responde:</strong> ¿por qué subieron tanto los alquileres?
          </li>
          <li>
            <strong>La explicación que da:</strong> alquilar a turistas paga más, así que quedan menos apartamentos
            para quienes viven en la ciudad.
          </li>
          <li>
            <strong>La prueba:</strong> el agente cambia una pieza. ¿Y si en vez de turistas fueran estudiantes los
            que ocupan los apartamentos? Si la explicación funciona igual de bien, la pieza &ldquo;turistas&rdquo; no
            estaba haciendo falta: la explicación resulta <strong>{ETIQUETAS_VEREDICTO.FacilDeVariar}</strong>. Si
            el texto da algo que solo encaja con los turistas (por ejemplo, que los apartamentos se llenan en
            temporada alta y quedan vacíos el resto del año), resulta <strong>{ETIQUETAS_VEREDICTO.DificilDeVariar}</strong>.
          </li>
        </ol>
        <p className="loading" style={{ marginBottom: 0 }}>
          El agente no dice si el texto tiene razón sobre el mundo: dice si sus propios argumentos están bien
          construidos. <Link href="/acerca">Leer más sobre cómo funciona</Link> ·{" "}
          <Link href="/biblioteca">Ver los análisis ya hechos</Link>
        </p>
      </div>
    </div>
  );
}
