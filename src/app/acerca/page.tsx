import { ETIQUETA_CAMPO_VEREDICTO, ETIQUETAS_VEREDICTO, ETIQUETAS_MECANISMO } from "@/lib/etiquetas";
import { GLOSARIO, ORDEN_GLOSARIO, type EntradaGlosario } from "@/lib/glosario";

export default function AcercaDe() {
  return (
    <div className="container">
      <div className="card">
        <h1>Acerca del Agente Deutsch</h1>

        <p>
          El Agente Deutsch audita la calidad de las explicaciones que ofrece un texto, no si tiene razón
          sobre el mundo, sino si sus propios argumentos están bien construidos.
        </p>

        <p>
          <strong>En qué se basa.</strong> El criterio central viene de David Deutsch (
          <em>The Beginning of Infinity</em>): una buena explicación es <em>difícil de variar</em>, si le
          cambias los detalles y sigue &ldquo;explicando&rdquo; igual de bien, esos detalles nunca estaban
          haciendo un trabajo real. El agente pone a prueba cada explicación generando sustitutos y viendo
          si el argumento resiste. El criterio se nutre además de ideas de Karl Popper (sobre crítica
          racional y persuasión), y de Michel Meyer (sobre reconstruir la pregunta que un texto responde,
          aunque nunca la formule explícitamente).
        </p>

        <p>
          <strong>Lo que sí hace y lo que no.</strong> El agente mide coherencia interna, no verdad externa:
          no verifica si los hechos que cita un texto son ciertos, ni juzga quién tiene razón en un debate.
          Lo que evalúa es si el razonamiento se sostiene por sí mismo: si sus explicaciones están bien
          ancladas, si sus problemas quedan resueltos o silenciados, y si el texto invita al lector a pensar
          o le cierra el paso con presión emocional en vez de argumentos.
        </p>

        <p>
          <strong>Qué tipos de texto acepta.</strong> Funciona con cualquier texto que ofrezca explicaciones
          genuinas (un mecanismo que resuelve una tensión o un problema), sin importar si trata sobre el
          mundo real o un mundo construido por un autor. Eso incluye artículos de opinión, ensayos,
          no-ficción en general, y también fragmentos de ficción donde un personaje o narrador argumenta por
          qué algo ocurre dentro de las reglas de esa historia; el criterio evaluativo no exige que los
          hechos sean reales, solo que el argumento sea coherente en sus propios términos. Lo que el agente
          descarta, en ficción o no, es la simple narración de eventos sin ningún &ldquo;por qué&rdquo;
          detrás. Debería funcionar razonablemente con discursos y transcripciones de entrevistas también,
          aunque estos géneros están menos probados: un discurso suele tener más pasajes persuasivos que
          explicativos (lo cual el agente reporta correctamente, no como falla), y una entrevista involucra
          dos voces que el agente hoy no distingue explícitamente.
        </p>

        <h2>Cómo funciona: son seis pasos</h2>

        <p>
          Son los mismos seis pasos numerados que ves arriba de la pantalla mientras haces un análisis. Puedes
          hacerlos de dos maneras. En el <strong>modo guiado</strong> (el que viene elegido), el agente hace todos los
          pasos solo, te muestra el avance con una explicación de cada etapa y al final te entrega el reporte; después
          puedes volver a mirar cualquier paso. En el <strong>modo experto</strong>, el agente se detiene al terminar
          cada paso para que revises lo que encontró, lo corrijas o excluyas lo que no te interese antes de seguir.
          Puedes cambiar de modo antes de empezar o en medio del análisis. Si un paso falla, puedes reintentar solo ese
          paso sin empezar de nuevo. Si una palabra no te queda clara, toca el signo <strong>?</strong> que aparece junto a ella: abre
          una explicación corta con un ejemplo. Todas esas explicaciones están juntas en el glosario, al final de
          esta página.
        </p>

        <ol>
          <li>
            <strong>Texto:</strong> pegas el texto que quieres analizar y le pones un título corto, que es lo que
            verán los demás en la Biblioteca. El autor, el medio y la fecha son opcionales. Antes de empezar, el
            agente te dice cuántas palabras tiene el texto y te pide confirmar.
          </li>
          <li>
            <strong>Problema:</strong> antes de mirar ninguna explicación, el agente busca el problema real
            que el texto plantea: algo que no cuadra entre lo que se esperaría y lo que pasa, o dos ideas que
            no pueden ser ciertas a la vez. Distingue el problema central de los secundarios. Si no encuentra
            ninguno, te muestra las preguntas que consideró y por qué no las tomó. Puedes seguir con una de ellas o
            con una pregunta escrita por ti (sin gastar otro análisis), o apelar si crees que el agente se equivocó.
          </li>
          <li>
            <strong>Explicación:</strong> para cada problema, busca si el texto da una respuesta de verdad, y la
            separa en dos partes: <em>la regla que usa</em> (la idea general, sin nombres ni datos de este caso) y{" "}
            <em>cómo la aplica aquí</em>. Esa separación es la que después permite poner a prueba la regla sin
            quedar atado a los detalles del ejemplo. Lo que parece explicación pero solo narra, describe o
            juzga queda aparte, como descartado.
          </li>
          <li>
            <strong>Test:</strong> el paso central, con tres partes. Primero, el agente busca los pasajes que
            presionan al lector para que deje de cuestionar algo (apelando a la vergüenza, la lealtad, la
            urgencia, la autoridad o un tabú) en vez de darle razones, y dice si cada pasaje abre o cierra el
            argumento. Segundo, dibuja el mapa de dependencias: qué afirmación del texto necesita a cuál para
            llegar a lo que el texto quiere explicar, y dónde hay saltos o flechas flojas. Tercero, arma
            variantes de cada explicación: cambia, una a la vez, cada pieza de su mecanismo (la causa, el
            motivo o el eslabón que hace el trabajo, no el ejemplo con que se ilustra) y mira si la explicación
            rival funciona igual de bien. Que la misma idea sirva para otros casos no cuenta en contra: es su
            alcance. De ahí sale el {ETIQUETA_CAMPO_VEREDICTO.toLowerCase()}:{" "}
            <strong>{ETIQUETAS_VEREDICTO.DificilDeVariar}</strong> (ningún cambio funcionó igual de bien; es
            una buena señal, nunca una prueba definitiva, porque solo se probaron algunas alternativas),{" "}
            <strong>{ETIQUETAS_VEREDICTO.FacilDeVariar}</strong> (todos los cambios funcionaron igual, señal de
            que sus piezas eran intercambiables), <strong>{ETIQUETAS_VEREDICTO.Mixta}</strong> (algunas piezas no
            se pudieron cambiar y otras sí) o <strong>{ETIQUETAS_VEREDICTO.SinSustitutoGenuino}</strong> (no se logró armar ningún
            cambio que compitiera de verdad, algo distinto de &ldquo;{ETIQUETAS_VEREDICTO.DificilDeVariar}
            &rdquo;: simplemente no llegó a probarse).
          </li>
          <li>
            <strong>Consecuencia:</strong> para las explicaciones firmes, el agente pregunta qué preguntas
            nuevas abren y si el propio autor las reconoce o las deja de lado, y si la misma idea alcanzaría
            para explicar otros casos que el texto no menciona (su alcance). También revisa cómo se llevan las
            explicaciones entre sí: si compiten o se complementan.
          </li>
          <li>
            <strong>Reporte:</strong> el resumen final, en prosa ordinaria, sin tecnicismos ni nombres de
            método. Es una auditoría del texto, no una carta a quien lo escribió: abre con un resumen neutral
            de lo que plantea, revisa explicación por explicación qué tan bien construida está, qué preguntas
            deja abiertas y cómo trata al lector cuando podría cuestionarlo, e incluye el mapa de dependencias
            con ideas para mejorar el texto. El análisis se guarda en la Biblioteca y puedes descargar el
            reporte y los datos del análisis. Sirve tanto para leer con más cuidado el trabajo de otro como para
            revisar el propio.
          </li>
        </ol>

        <h2>Un ejemplo real</h2>

        <p>
          En un artículo, una de las explicaciones sostiene que &ldquo;quienes controlen la IA y los
          recursos, aunque mantengan a la gente sin exigirle trabajo, exigirán a cambio simpatía, belleza y
          buen comportamiento, igual que un dueño elige qué mascota conservar.&rdquo;
        </p>

        <p>
          El agente primero separa la regla que usa (quien sostiene económicamente a otro, sin obligarlo a
          producir, igual puede retirarle ese sostén, y lo usa para exigirle que se ajuste a sus gustos) de
          cómo la aplica aquí (la comparación con la mascota). Después, en
          el Test, cambia la pieza que dice qué se exige por otras: ¿y si en vez de exigir simpatía y belleza,
          exigieran lealtad ideológica? ¿O que produjeras datos útiles para sus sistemas? ¿O que consumieras
          lo que ellos mismos producen? En los tres casos, la explicación siguió funcionando exactamente
          igual: esa pieza resultó intercambiable, señal de que no estaba haciendo un trabajo
          necesario. {ETIQUETA_CAMPO_VEREDICTO}: {ETIQUETAS_VEREDICTO.FacilDeVariar}.
        </p>

        <p>
          Pero el agente encontró algo más, sin que se le pidiera: la propia imagen de la
          &ldquo;mascota&rdquo; carga connotaciones de subordinación e infantilización que el mecanismo
          lógico, despojado de esa imagen, no exige por sí solo; la fuerza persuasiva de la explicación vive
          más en la viveza de la analogía que en la necesidad del argumento. Y encontró una laguna distinta:
          el texto nunca argumenta por qué tener que agradar a quien te sostiene produciría malestar en vez
          de aceptarse con gusto; asume esa reacción, no la explica.
        </p>

        <p>
          Nada de esto significa que el argumento esté mal, o que la analogía sea un truco; significa que
          el reporte final puede decírtelo con esa precisión, en vez de simplemente &ldquo;esto no
          convence.&rdquo;
        </p>

        <p>
          <strong>Biblioteca y Comparación.</strong> Todos los análisis quedan guardados en una biblioteca
          compartida entre los usuarios de la aplicación. Desde ahí puedes elegir dos análisis y
          compararlos: el agente evalúa cuál de los dos textos argumenta con más rigor, sin declarar nunca
          cuál tiene razón sobre el fondo del asunto.
        </p>

        <p>
          <strong>Mejora.</strong> Cuando un análisis encuentra algo que se puede reforzar (una explicación{" "}
          {ETIQUETAS_VEREDICTO.FacilDeVariar} o un pasaje que {ETIQUETAS_MECANISMO.AntiRacional.toLowerCase()}
          ), Biblioteca muestra un botón &ldquo;X Mejoras&rdquo; junto a ese análisis, disponible solo para
          quien lo subió. Ahí editas el fragmento real de tu texto y el agente lo pone a prueba con el mismo
          mecanismo del Test. El agente nunca escribe por ti ni propone redacciones: evalúa lo que tú
          escribes, te dice qué sigue flojo y hacia dónde apuntar el siguiente intento. Cada explicación
          admite hasta 5 intentos y cada pasaje hasta 3, dentro de un cupo semanal de textos. Puedes aplicar
          cualquier intento, llegue o no a {ETIQUETAS_VEREDICTO.DificilDeVariar}, y el registro guarda
          siempre el resultado real de esa prueba, nunca uno supuesto.
        </p>

        <p>
          <strong>Texto con tus cambios.</strong> Los cambios que aplicas se colocan de forma mecánica sobre tu texto
          original: tu redacción reemplaza el fragmento exacto que trabajaste y todo lo demás queda igual.
          El agente no reescribe nada. Debajo del texto, la lista &ldquo;Cambios aplicados&rdquo; muestra el
          antes, el después y el resultado real de cada cambio, para que quede claro qué quedó{" "}
          {ETIQUETAS_VEREDICTO.DificilDeVariar} y qué no.
        </p>

        <h2 id="glosario">Glosario: las palabras que vas a ver</h2>
        <p>
          Todas usan el mismo ejemplo inventado: un artículo dice que los alquileres de una ciudad subieron mucho
          porque los dueños prefieren alquilar los apartamentos a turistas por días.
        </p>
        <dl className="glosario">
          {ORDEN_GLOSARIO.map((clave) => {
            const e: EntradaGlosario = GLOSARIO[clave];
            return (
              <div key={clave}>
                <dt>{e.termino}</dt>
                <dd>
                  {e.explicacion}
                  {e.puntos && (
                    <ul>
                      {e.puntos.map((p) => (
                        <li key={p}>{p}</li>
                      ))}
                    </ul>
                  )}
                  <span className="ayuda-ejemplo">
                    <em>Ejemplo:</em> {e.ejemplo}
                  </span>
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
    </div>
  );
}
