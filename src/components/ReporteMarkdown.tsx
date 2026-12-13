"use client";

import { Fragment, type ReactNode } from "react";
import { DibujoMapa } from "@/components/MapaDependencias";
import type { MapaDependencias } from "@/lib/types";

// Muestra el reporte (que se guarda y se descarga en Markdown) como texto con formato: títulos y negritas de
// verdad en vez de ## y **. Solo entiende lo que el reporte usa: títulos, párrafos, listas, citas, negrita y
// cursiva. Se arma con elementos de React, nunca con HTML crudo, así que un texto raro no puede inyectar nada.
//
// Si llega el mapa, su dibujo va dentro del mismo texto corrido, justo debajo de "Lo que quiere explicar",
// en vez de quedar en un recuadro aparte al final. La lista de afirmaciones que traen los reportes viejos se
// salta: el dibujo ya muestra cada afirmación con su número.

type Bloque =
  | { tipo: "titulo"; nivel: number; texto: string }
  | { tipo: "parrafo"; lineas: string[] }
  | { tipo: "lista"; ordenada: boolean; items: string[] }
  | { tipo: "cita"; lineas: string[] }
  | { tipo: "separador" };

const RE_TITULO = /^(#{1,6})\s+(.*)$/;
const RE_VINETA = /^\s*[-*•]\s+(.*)$/;
const RE_NUMERO = /^\s*\d+[.)]\s+(.*)$/;
const RE_CITA = /^\s*>\s?(.*)$/;
const RE_SEPARADOR = /^\s*(-{3,}|\*{3,}|_{3,})\s*$/;

function partirEnBloques(md: string): Bloque[] {
  const bloques: Bloque[] = [];
  for (const linea of md.replace(/\r\n?/g, "\n").split("\n")) {
    const ultimo = bloques[bloques.length - 1];
    if (!linea.trim()) {
      bloques.push({ tipo: "parrafo", lineas: [] }); // corta el bloque en curso
      continue;
    }
    let m: RegExpMatchArray | null;
    if (RE_SEPARADOR.test(linea)) bloques.push({ tipo: "separador" });
    else if ((m = linea.match(RE_TITULO))) bloques.push({ tipo: "titulo", nivel: m[1].length, texto: m[2].trim() });
    else if ((m = linea.match(RE_VINETA)) || (m = linea.match(RE_NUMERO))) {
      const ordenada = RE_NUMERO.test(linea) && !RE_VINETA.test(linea);
      if (ultimo?.tipo === "lista" && ultimo.ordenada === ordenada) ultimo.items.push(m[1]);
      else bloques.push({ tipo: "lista", ordenada, items: [m[1]] });
    } else if ((m = linea.match(RE_CITA))) {
      if (ultimo?.tipo === "cita") ultimo.lineas.push(m[1]);
      else bloques.push({ tipo: "cita", lineas: [m[1]] });
    } else if (ultimo?.tipo === "lista" && /^\s{2,}\S/.test(linea)) {
      // Continuación de un punto de la lista.
      ultimo.items[ultimo.items.length - 1] += " " + linea.trim();
    } else if (ultimo?.tipo === "parrafo" && ultimo.lineas.length > 0) ultimo.lineas.push(linea);
    else bloques.push({ tipo: "parrafo", lineas: [linea] });
  }
  return bloques.filter((b) => b.tipo !== "parrafo" || b.lineas.length > 0);
}

/** Negrita (**x** o __x__) y cursiva (*x* o _x_) dentro de una línea. */
function enLinea(texto: string, clave: string): ReactNode[] {
  const partes: ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|__(.+?)__|\*(?!\s)(.+?)\*|(?<![\p{L}\p{N}])_(?!\s)(.+?)_(?![\p{L}\p{N}])/gu;
  let desde = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(texto))) {
    if (m.index > desde) partes.push(texto.slice(desde, m.index));
    const k = `${clave}-${i++}`;
    if (m[1] !== undefined || m[2] !== undefined) partes.push(<strong key={k}>{enLinea(m[1] ?? m[2], k)}</strong>);
    else partes.push(<em key={k}>{enLinea(m[3] ?? m[4], k)}</em>);
    desde = m.index + m[0].length;
  }
  if (desde < texto.length) partes.push(texto.slice(desde));
  return partes;
}

function sinMarcas(texto: string): string {
  return texto.replace(/\*\*|__/g, "").replace(/:\s*$/, "").trim().toLowerCase();
}

// titulo: si la página ya muestra el título y los datos del texto arriba, se pasa aquí para no repetirlos: el
// reporte guardado empieza con ese mismo encabezado ("**Título**" y la línea de autor · medio · fecha).
export function ReporteMarkdown({
  texto,
  mapa,
  titulo,
}: {
  texto: string;
  mapa?: MapaDependencias | null;
  titulo?: string;
}) {
  // El reporte guardado empieza con "**Título**" y una línea de autor · medio · fecha. Si la página ya los
  // muestra arriba, se quita ese encabezado. Un análisis sin título deja "****": esa línea nunca se muestra.
  let cuerpo = texto.replace(/\r\n?/g, "\n");
  const primeraLinea = cuerpo.split("\n", 1)[0].trim();
  if (titulo !== undefined && primeraLinea === `**${titulo.trim()}**`) {
    const fin = cuerpo.indexOf("\n\n");
    cuerpo = fin >= 0 ? cuerpo.slice(fin + 2) : "";
  } else if (primeraLinea === "****") {
    cuerpo = cuerpo.slice(cuerpo.indexOf("\n") + 1 || cuerpo.length);
  }
  const bloques = partirEnBloques(cuerpo);

  // Dónde va el dibujo del mapa: debajo de "Lo que quiere explicar" de la sección del mapa; si no está, debajo
  // del título de la sección; si tampoco, al final.
  const inicioMapa = bloques.findIndex((b) => b.tipo === "titulo" && /mapa de dependencias/i.test(b.texto));
  let posDibujo = -1;
  if (mapa) {
    if (inicioMapa >= 0) {
      const queExplica = bloques.findIndex(
        (b, i) => i > inicioMapa && b.tipo === "parrafo" && /^\*\*lo que quiere explicar/i.test(b.lineas[0])
      );
      posDibujo = queExplica >= 0 ? queExplica : inicioMapa;
    } else posDibujo = bloques.length - 1;
  }

  // Lista de afirmaciones de la sección del mapa (reportes guardados antes de este cambio): se salta.
  const saltar = new Set<number>();
  if (mapa && inicioMapa >= 0) {
    bloques.forEach((b, i) => {
      if (i > inicioMapa && b.tipo === "parrafo" && b.lineas.length === 1 && sinMarcas(b.lineas[0]) === "afirmaciones") {
        saltar.add(i);
        if (bloques[i + 1]?.tipo === "lista") saltar.add(i + 1);
      }
    });
  }

  return (
    <div className="reporte">
      {bloques.map((b, i) => {
        if (saltar.has(i)) return null;
        const k = `b${i}`;
        let el: ReactNode;
        switch (b.tipo) {
          case "titulo": {
            // El reporte va dentro de una tarjeta con su propio título: el # más alto queda como h3.
            const nivel = Math.min(6, b.nivel + 2);
            const Etiqueta = `h${nivel}` as "h3" | "h4" | "h5" | "h6";
            el = <Etiqueta className="reporte-titulo">{enLinea(b.texto, k)}</Etiqueta>;
            break;
          }
          case "parrafo": {
            // Una línea sola toda en negrita ("**Revisión**") hace de subtítulo dentro de una sección.
            const sub = b.lineas.length === 1 ? b.lineas[0].trim().match(/^\*\*([^*]+?)\*\*:?$/) : null;
            if (sub) {
              el = <h5 className="reporte-titulo">{sub[1].replace(/:$/, "")}</h5>;
              break;
            }
            el = (
              <p>
                {b.lineas.map((l, j) => (
                  <Fragment key={j}>
                    {j > 0 && <br />}
                    {enLinea(l, `${k}-${j}`)}
                  </Fragment>
                ))}
              </p>
            );
            break;
          }
          case "lista": {
            const Lista = b.ordenada ? "ol" : "ul";
            el = (
              <Lista>
                {b.items.map((it, j) => (
                  <li key={j}>{enLinea(it, `${k}-${j}`)}</li>
                ))}
              </Lista>
            );
            break;
          }
          case "cita":
            el = <blockquote>{enLinea(b.lineas.join(" "), k)}</blockquote>;
            break;
          case "separador":
            el = <hr />;
            break;
        }
        return (
          <Fragment key={k}>
            {el}
            {i === posDibujo && mapa && (
              <div className="reporte-dibujo">
                <DibujoMapa mapa={mapa} />
              </div>
            )}
          </Fragment>
        );
      })}
      {mapa && posDibujo < 0 && <DibujoMapa mapa={mapa} />}
    </div>
  );
}
