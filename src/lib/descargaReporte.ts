// Descarga del reporte con su mapa: un solo archivo .html que se abre en cualquier navegador, sin internet, con
// los títulos en negrita y el dibujo del mapa tal como se ve en pantalla. Desde el navegador se puede imprimir o
// guardar como PDF. Se arma copiando lo que ya está en pantalla (el texto con formato y el dibujo, que es SVG),
// así que dice exactamente lo mismo que la vista.

const ESTILOS = `
:root {
  --background: #ffffff; --foreground: #171717; --card: #f7f7f8; --border: #dcdce0;
  --accent: #4740c4; --muted: #6b6b76; --danger: #b3261e; --warning: #9a6700;
}
* { box-sizing: border-box; }
body {
  margin: 0; background: var(--background); color: var(--foreground);
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
}
main { max-width: 760px; margin: 0 auto; padding: 2rem 1.25rem 3rem; }
.reporte { font-size: 1rem; line-height: 1.6; }
.reporte p, .reporte ul, .reporte ol, .reporte blockquote { margin: 0 0 0.75rem; }
.reporte ul, .reporte ol { padding-left: 1.25rem; }
.reporte li { margin-bottom: 0.35rem; }
.reporte-titulo { font-weight: 700; margin: 1.4rem 0 0.5rem; line-height: 1.3; }
h3.reporte-titulo { font-size: 1.25rem; }
h4.reporte-titulo { font-size: 1.1rem; }
h5.reporte-titulo, h6.reporte-titulo { font-size: 1rem; }
.reporte blockquote { border-left: 3px solid var(--border); padding-left: 0.75rem; color: var(--muted); }
.reporte hr { border: none; border-top: 1px solid var(--border); margin: 1.25rem 0; }
.reporte-dibujo { margin: 0.5rem 0 1rem; break-inside: avoid; }
.reporte-dibujo svg { max-width: 100% !important; height: auto; }
.loading { color: var(--muted); }
h2 { font-size: 1.5rem; margin: 0 0 0.25rem; }
.quote { color: var(--muted); font-style: italic; }
.pie { margin-top: 2rem; color: var(--muted); font-size: 0.85rem; }
@media print { main { padding: 0; } }
`;

function escapar(t: string): string {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Arma el archivo a partir del reporte que está en pantalla (el elemento que envuelve a ReporteMarkdown). */
export function descargarReporteHtml(contenedor: HTMLElement | null, titulo: string, nombreArchivo: string, pie = "") {
  if (!contenedor) return;
  const copia = contenedor.cloneNode(true) as HTMLElement;
  // Los botones de ayuda "?" no sirven fuera de la app.
  copia.querySelectorAll("button").forEach((b) => b.remove());
  // Un mapa ampliado con la lupa vuelve a su tamaño normal en el archivo.
  copia.querySelectorAll("svg[data-mapa-zoom]").forEach((svg) => {
    svg.setAttribute("width", "100%");
    svg.removeAttribute("style");
  });
  const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo || "Reporte del Agente Deutsch")}</title>
<style>${ESTILOS}</style>
</head>
<body>
<main>
${copia.innerHTML}
<p class="pie">Reporte del Agente Deutsch${pie ? ` · ${escapar(pie)}` : ""}</p>
</main>
</body>
</html>
`;
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
