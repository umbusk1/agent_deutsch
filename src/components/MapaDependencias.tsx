"use client";

import {
  armarDibujo,
  describirEslabonDebil,
  eslabonDe,
  eslabonMasDebil,
  rotuloSugerencia,
  type FlechaDibujo,
  type NodoDibujo,
} from "@/lib/mapa";
import type { MapaDependencias as Mapa, TipoEslabon } from "@/lib/types";
import { useState } from "react";

const ZOOMS = [1, 1.5, 2, 2.5, 3];
import { Ayuda } from "@/components/Ayuda";
import { etiquetaAfirmacion, limpiarCodigos } from "@/lib/codigos";

function primeraMayuscula(t: string): string {
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** "2", "2 y 3", "2, 3 y 4" a partir de A2, A3, A4. */
function numeros(ids: string[]): string {
  const n = ids.map((id) => id.match(/\d+/)?.[0] ?? id);
  return n.length <= 1 ? n.join("") : `${n.slice(0, -1).join(", ")} y ${n[n.length - 1]}`;
}

const ANCHO = 200;
const SEP_X = 24;
const SEP_Y = 52;
const ALTO_LINEA = 15;
const RELLENO = 10;
const CARACTERES_POR_LINEA = 30;
const MAX_LINEAS = 4;

function partirEnLineas(texto: string): string[] {
  const palabras = texto.split(/\s+/).filter(Boolean);
  const lineas: string[] = [];
  let actual = "";
  for (const p of palabras) {
    if ((actual + " " + p).trim().length > CARACTERES_POR_LINEA && actual) {
      lineas.push(actual);
      actual = p;
    } else {
      actual = (actual + " " + p).trim();
    }
  }
  if (actual) lineas.push(actual);
  if (lineas.length > MAX_LINEAS) {
    const recortadas = lineas.slice(0, MAX_LINEAS);
    recortadas[MAX_LINEAS - 1] = recortadas[MAX_LINEAS - 1].replace(/\s*\S*$/, "") + "…";
    return recortadas;
  }
  return lineas;
}

type NodoUbicado = NodoDibujo & { x: number; y: number; alto: number; lineas: string[] };

/** Un punto de paso invisible: una flecha que salta filas pasa por uno en cada fila intermedia, para rodear
 * los recuadros en vez de atravesarlos. */
type Paso = { clave: string; nivel: number; x: number; y: number; alto: number };

const ANCHO_PASO = 18;

function ubicar(nodos: NodoDibujo[], flechas: FlechaDibujo[], niveles: number) {
  const nivelDe = new Map(nodos.map((n) => [n.id, n.nivel]));

  // Cada flecha se parte en tramos de una fila: las que saltan filas reciben un punto de paso por fila.
  type Elemento = { clave: string; nodo?: NodoDibujo; ancho: number };
  const filas: Elemento[][] = Array.from({ length: niveles }, () => []);
  for (const n of nodos) filas[n.nivel].push({ clave: n.id, nodo: n, ancho: ANCHO });
  const recorridos = new Map<string, string[]>();
  const padresDe = new Map<string, string[]>();
  const agregarPadre = (hijo: string, padre: string) => padresDe.set(hijo, [...(padresDe.get(hijo) ?? []), padre]);
  for (const f of flechas) {
    const clave = `${f.desde}>${f.hacia}`;
    const desde = nivelDe.get(f.desde) ?? 0;
    const hacia = nivelDe.get(f.hacia) ?? 0;
    const camino = [f.desde];
    for (let nivel = desde + 1; nivel < hacia; nivel++) {
      const paso = `${clave}@${nivel}`;
      filas[nivel].push({ clave: paso, ancho: ANCHO_PASO });
      camino.push(paso);
    }
    camino.push(f.hacia);
    for (let i = 1; i < camino.length; i++) agregarPadre(camino[i], camino[i - 1]);
    recorridos.set(clave, camino);
  }

  // Altura de cada fila según el recuadro más alto; una fila con solo puntos de paso es baja.
  const lineasDe = new Map(nodos.map((n) => [n.id, partirEnLineas(n.texto)]));
  const altos = filas.map((fila) => {
    const reales = fila.filter((e) => e.nodo);
    return reales.length
      ? Math.max(...reales.map((e) => ((lineasDe.get(e.clave)?.length ?? 1) + 1) * ALTO_LINEA + RELLENO * 2))
      : 20;
  });
  const anchoFila = (fila: Elemento[]) => fila.reduce((t, e) => t + e.ancho, 0) + Math.max(0, fila.length - 1) * SEP_X;
  const anchoTotal = Math.max(...filas.map(anchoFila), ANCHO);

  // Orden dentro de cada fila: la primera en orden de aparición; las demás según el promedio de la posición
  // de lo que tienen encima, para que las flechas se crucen lo menos posible.
  const centroX = new Map<string, number>();
  const ubicados = new Map<string, NodoUbicado>();
  const pasos = new Map<string, Paso>();
  let y = 0;
  filas.forEach((fila, nivel) => {
    if (nivel > 0) {
      const promedio = (e: Elemento) => {
        const xs = (padresDe.get(e.clave) ?? []).map((p) => centroX.get(p)).filter((v): v is number => v !== undefined);
        return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : anchoTotal / 2;
      };
      fila.sort((a, b) => promedio(a) - promedio(b));
    }
    let x = (anchoTotal - anchoFila(fila)) / 2;
    for (const e of fila) {
      centroX.set(e.clave, x + e.ancho / 2);
      if (e.nodo) ubicados.set(e.clave, { ...e.nodo, x, y, alto: altos[nivel], lineas: lineasDe.get(e.clave) ?? [] });
      else pasos.set(e.clave, { clave: e.clave, nivel, x: x + e.ancho / 2, y, alto: altos[nivel] });
      x += e.ancho + SEP_X;
    }
    if (fila.length > 0) y += altos[nivel] + SEP_Y;
  });

  // Trazo de cada flecha: baja del recuadro de origen, cruza vertical cada fila intermedia por su punto de
  // paso y entra por arriba al recuadro de destino.
  const trazos = new Map<string, string>();
  for (const [clave, camino] of recorridos) {
    const origen = ubicados.get(camino[0]);
    const destino = ubicados.get(camino[camino.length - 1]);
    if (!origen || !destino) continue;
    let cx = origen.x + ANCHO / 2;
    let cy = origen.y + origen.alto;
    let d = `M${cx},${cy}`;
    const curvaHasta = (x2: number, y2: number) => {
      const medio = (cy + y2) / 2;
      d += ` C${cx},${medio} ${x2},${medio} ${x2},${y2}`;
      cx = x2;
      cy = y2;
    };
    for (const p of camino.slice(1, -1).map((k) => pasos.get(k)!)) {
      curvaHasta(p.x, p.y);
      d += ` L${p.x},${p.y + p.alto}`;
      cy = p.y + p.alto;
    }
    curvaHasta(destino.x + ANCHO / 2, destino.y - 2);
    trazos.set(clave, d);
  }

  return { ubicados, trazos, anchoTotal, altoTotal: y - SEP_Y };
}

const TEXTO_ESLABON: Record<TipoEslabon, string> = {
  explicada: "explicada",
  solo_datos: "solo datos",
  sin_razon: "sin razón",
};

function estiloNodo(n: NodoDibujo): { borde: string; trazo?: string; grosor: number; opacidad: number } {
  if (n.tipo === "objetivo") return { borde: "var(--accent)", grosor: 2, opacidad: 1 };
  if (n.tipo === "falta") return { borde: "var(--danger)", trazo: "5 4", grosor: n.masDebil ? 3 : 1.5, opacidad: 1 };
  if (n.suelto) return { borde: "var(--muted)", trazo: "3 3", grosor: 1, opacidad: 0.65 };
  return { borde: "var(--border)", grosor: 1, opacidad: 1 };
}

function etiquetaNodo(n: NodoDibujo): string {
  if (n.tipo === "objetivo") return "Lo que quiere explicar";
  if (n.tipo === "falta") return n.masDebil ? "Falta · eslabón más débil" : "Falta";
  const nombre = etiquetaAfirmacion(n.id);
  if (n.riesgo) return `${nombre} · cómo probarla`;
  return n.suelto ? `${nombre} · suelta` : nombre;
}

export function DibujoMapa({ mapa }: { mapa: Mapa }) {
  const { nodos, flechas, niveles } = armarDibujo(mapa);
  const hayDebil = eslabonMasDebil(mapa) !== null;
  const { ubicados, trazos, anchoTotal, altoTotal } = ubicar(nodos, flechas, niveles);
  const margen = 8;
  // Dic 28 (pedido de Moisés): una lupa para ampliar el mapa y poder leerlo. Ampliado, se recorre con la barra.
  const [nivel, setNivel] = useState(0);
  const zoom = ZOOMS[nivel];

  return (
    <div>
      <div className="mapa-lupa">
        <button
          type="button"
          onClick={() => setNivel((n) => Math.min(ZOOMS.length - 1, n + 1))}
          disabled={nivel === ZOOMS.length - 1}
          title="Ampliar el mapa"
          aria-label="Ampliar el mapa"
        >
          🔍 +
        </button>
        <button
          type="button"
          onClick={() => setNivel((n) => Math.max(0, n - 1))}
          disabled={nivel === 0}
          title="Reducir el mapa"
          aria-label="Reducir el mapa"
        >
          −
        </button>
        {nivel > 0 && (
          <span className="loading" style={{ fontSize: "0.8rem" }}>
            Ampliado {Math.round(zoom * 100)}%. Desliza para recorrerlo.
          </span>
        )}
      </div>
    <div style={{ overflow: "auto", maxHeight: nivel > 0 ? "80vh" : undefined }}>
      <svg
        data-mapa-zoom={nivel > 0 ? "si" : undefined}
        viewBox={`${-margen} ${-margen} ${anchoTotal + margen * 2} ${altoTotal + margen * 2}`}
        width={nivel > 0 ? `${zoom * 100}%` : "100%"}
        style={
          nivel > 0
            ? { display: "block", margin: "0 auto", maxWidth: "none" }
            : { maxWidth: anchoTotal + margen * 2, minWidth: Math.min(anchoTotal, 520), display: "block", margin: "0 auto" }
        }
        role="img"
        aria-label="Mapa de dependencias del texto"
      >
        <defs>
          {[
            ["punta", "var(--muted)"],
            ["punta-floja", "var(--warning)"],
            ["punta-falta", "var(--danger)"],
          ].map(([id, color]) => (
            <marker key={id} id={id} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M0,0 L10,5 L0,10 z" style={{ fill: color }} />
            </marker>
          ))}
        </defs>

        {flechas.map((f) => {
          const d = trazos.get(`${f.desde}>${f.hacia}`);
          if (!d) return null;
          // Floja (amarilla) y falta (roja) mandan; si no, un eslabón sin razón va en rojo y uno de solo datos
          // en puntos finos. El eslabón más débil se dibuja más grueso.
          const sinRazon = f.tipo === "normal" && !f.floja && f.eslabon === "sin_razon";
          const soloDatos = f.tipo === "normal" && !f.floja && f.eslabon === "solo_datos";
          const color = f.floja ? "var(--warning)" : f.tipo === "falta" || sinRazon ? "var(--danger)" : "var(--muted)";
          const punta = f.floja ? "punta-floja" : f.tipo === "falta" || sinRazon ? "punta-falta" : "punta";
          const trazo = f.floja || f.tipo === "falta" ? "5 4" : soloDatos ? "1.5 3" : undefined;
          const grosor = (f.floja || sinRazon ? 1.6 : soloDatos ? 1.5 : 1.2) * (f.masDebil ? 2 : 1);
          return (
            <path
              key={`${f.desde}>${f.hacia}`}
              d={d}
              style={{ fill: "none", stroke: color }}
              strokeWidth={grosor}
              strokeDasharray={trazo}
              strokeLinecap={soloDatos ? "round" : undefined}
              markerEnd={`url(#${punta})`}
            />
          );
        })}

        {[...ubicados.values()].map((n) => {
          const e = estiloNodo(n);
          return (
            <g key={n.id} opacity={e.opacidad}>
              <rect
                x={n.x}
                y={n.y}
                width={ANCHO}
                height={n.alto}
                rx={8}
                style={{ fill: "var(--card)", stroke: e.borde }}
                strokeWidth={e.grosor}
                strokeDasharray={e.trazo}
              />
              <text x={n.x + RELLENO} y={n.y + RELLENO + 11} style={{ fill: n.tipo === "falta" ? "var(--danger)" : "var(--accent)", fontSize: 11, fontWeight: 600 }}>
                {etiquetaNodo(n)}
              </text>
              <text x={n.x + RELLENO} y={n.y + RELLENO + 11 + ALTO_LINEA} style={{ fill: "var(--foreground)", fontSize: 12 }}>
                {n.lineas.map((linea, i) => (
                  <tspan key={i} x={n.x + RELLENO} dy={i === 0 ? 0 : ALTO_LINEA}>
                    {linea}
                  </tspan>
                ))}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
      <p className="loading" style={{ fontSize: "0.8rem", marginTop: "0.5rem" }}>
        Se lee de arriba abajo: cada flecha dice &ldquo;esto hace falta para lo siguiente&rdquo;. Punteado gris: detalle
        suelto. Punteado rojo: una pieza que el texto no dice. Flecha amarilla punteada: flecha floja.
        {mapa.eslabones && mapa.eslabones.length > 0 && (
          <> Flecha de puntitos: un paso que se apoya solo en datos. Flecha roja: un paso sin razón.</>
        )}
        {hayDebil && <> La línea más gruesa marca el eslabón más débil.</>}
      </p>
    </div>
  );
}

export function MapaDependencias({ mapa }: { mapa: Mapa }) {
  // El modelo a veces nombra afirmaciones por su código (A4) dentro de sus textos: se muestran como "afirmación 4".
  const nombres = Object.fromEntries(mapa.afirmaciones.map((a) => [a.id, etiquetaAfirmacion(a.id).toLowerCase()]));
  const limpiar = (t: string) => limpiarCodigos(t, nombres);
  const debil = eslabonMasDebil(mapa);
  // Los pasos de solo datos o sin razón van en la revisión, menos el más débil, que ya tiene su recuadro.
  const eslabonesDebiles = (mapa.eslabones ?? []).filter(
    (e) => e.tipo !== "explicada" && !(debil && debil.clase !== "salto" && debil.desde === e.desde && debil.hacia === e.hacia)
  );
  return (
    <div>
      {mapa.esPregunta && (
        <p className="loading" style={{ marginBottom: "0.75rem" }}>
          El texto plantea una pregunta más que una explicación, así que lo mapeado es el argumento que lleva a
          esa pregunta.
        </p>
      )}
      <p style={{ marginBottom: "1rem" }}>
        <strong>
          Lo que quiere explicar{mapa.queSeExplica.inferido ? " (lectura del Agente)" : ""}
          <Ayuda clave="queSeExplica" />:
        </strong>{" "}
        {limpiar(mapa.queSeExplica.enunciado)}
      </p>

      <DibujoMapa mapa={mapa} />

      {debil && (
        <div className="warning-note" style={{ marginTop: "1rem" }}>
          <strong>
            Eslabón más débil
            <Ayuda clave="eslabonMasDebil" />:
          </strong>{" "}
          {primeraMayuscula(describirEslabonDebil(mapa, debil, nombres))}
        </div>
      )}

      <h4 style={{ marginTop: "1.25rem" }}>
        Afirmaciones
        <Ayuda clave="afirmacion" />
      </h4>
      {mapa.afirmaciones.map((a) => (
        <div className="item" key={a.id}>
          <div className="item-label">
            <span className="badge">{etiquetaAfirmacion(a.id)}</span>
            {a.necesita.length > 0 && (
              <span>
                necesita {a.necesita.length === 1 ? "la afirmación" : "las afirmaciones"} {numeros(a.necesita)}
              </span>
            )}
            {a.llegaALoQueSeExplica && <span>llega a lo que se quiere explicar</span>}
          </div>
          <div>{limpiar(a.enunciado)}</div>
          {a.cita && <div className="quote">&ldquo;{a.cita}&rdquo;</div>}
          {a.necesita.map((dep) => {
            const e = eslabonDe(mapa, dep, a.id);
            if (!e) return null;
            return (
              <div key={dep} style={{ fontSize: "0.85rem", marginTop: "0.35rem" }}>
                <span className="loading">
                  Paso desde la {etiquetaAfirmacion(dep).toLowerCase()} ({TEXTO_ESLABON[e.tipo]}
                  <Ayuda clave="eslabon" />
                  ):
                </span>{" "}
                {limpiar(e.razon)}
                {e.comoProbarla && <> Se pondría a prueba así: {limpiar(e.comoProbarla)}</>}
              </div>
            );
          })}
          {!a.citaVerificada && (
            <p className="warning-note" style={{ marginTop: "0.4rem" }}>
              Esta cita no aparece tal cual en el texto: revísala antes de confiar en ella.
            </p>
          )}
        </div>
      ))}

      {(mapa.detallesSueltos.length > 0 ||
        mapa.saltos.length > 0 ||
        mapa.flechasFlojas.length > 0 ||
        eslabonesDebiles.length > 0 ||
        mapa.alcance.length > 0 ||
        mapa.riesgo.descripcion) && (
        <>
          <h4 style={{ marginTop: "1.25rem" }}>Revisión</h4>
          <ul>
            {mapa.detallesSueltos.map((d) => (
              <li key={`s-${d.afirmacionId}`}>
                <strong>
                  Detalle suelto, {etiquetaAfirmacion(d.afirmacionId).toLowerCase()}
                  <Ayuda clave="detalleSuelto" />:
                </strong>{" "}
                {limpiar(d.razon)}
              </li>
            ))}
            {mapa.saltos.map((s) => (
              <li key={s.id}>
                <strong>
                  Salto antes de la {etiquetaAfirmacion(s.afirmacionId).toLowerCase()}
                  <Ayuda clave="salto" />:
                </strong>{" "}
                falta &ldquo;{limpiar(s.piezaFaltante)}&rdquo;. {limpiar(s.razon)}
              </li>
            ))}
            {mapa.flechasFlojas.map((f) => (
              <li key={`f-${f.desde}-${f.hacia}`}>
                <strong>
                  Flecha floja de la {etiquetaAfirmacion(f.desde).toLowerCase()} a la {numeros([f.hacia])}
                  <Ayuda clave="flechaFloja" />:
                </strong>{" "}
                {limpiar(f.ejemploCambio)}
              </li>
            ))}
            {eslabonesDebiles.map((e) => (
              <li key={`e-${e.desde}-${e.hacia}`}>
                <strong>
                  Paso de la {etiquetaAfirmacion(e.desde).toLowerCase()} a la {numeros([e.hacia])},{" "}
                  {TEXTO_ESLABON[e.tipo]}
                  <Ayuda clave="eslabon" />:
                </strong>{" "}
                {limpiar(e.razon)}
                {e.comoProbarla && <> Se pondría a prueba así: {limpiar(e.comoProbarla)}</>}
              </li>
            ))}
            {mapa.alcance.map((c, i) => (
              <li key={`a-${i}`}>
                <strong>
                  Alcance
                  <Ayuda clave="alcance" />:
                </strong>{" "}
                {limpiar(c)}
              </li>
            ))}
            {mapa.riesgo.descripcion && (
              <li>
                <strong>
                  {mapa.riesgo.presente ? "Riesgo a la vista" : "Riesgo sin decir"}
                  <Ayuda clave="riesgo" />:
                </strong>{" "}
                {limpiar(mapa.riesgo.descripcion)}
              </li>
            )}
          </ul>
        </>
      )}

      {mapa.sugerencias.length > 0 && (
        <>
          <h4 style={{ marginTop: "1.25rem" }}>Cómo mejorar el texto</h4>
          <ul>
            {mapa.sugerencias.map((s, i) => (
              <li key={i}>
                {s.sobre && <strong>{rotuloSugerencia(s.sobre, nombres)}: </strong>}
                {limpiar(s.sugerencia)}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
