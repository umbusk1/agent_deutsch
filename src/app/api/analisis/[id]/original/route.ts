import { NextResponse } from "next/server";
import { obtenerAnalisis } from "@/lib/analisis";
import { listarVersiones } from "@/lib/versiones";
import { puedeVer, usuarioDelPedido } from "@/lib/users";

export const maxDuration = 15;

/**
 * El texto original de un análisis (dic 2026, pedido de Moisés: «Original» es el primer texto que subió el usuario,
 * en cualquier versión). Se busca la versión 1 del texto; si ya no existe (por ejemplo, porque se eliminó), se
 * devuelve la versión más antigua que queda y se avisa. No llama al modelo.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = usuarioDelPedido(request);
    if (!user) return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });
    const pedido = await obtenerAnalisis(id);
    if (!pedido) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    if (!puedeVer(user, pedido.usuario)) {
      return NextResponse.json({ error: "Este análisis es de otra persona." }, { status: 403 });
    }

    const raizId = pedido.versionRaizId ?? pedido.id;
    const ids = await listarVersiones(raizId);
    let encontrado = null;
    let numero = 0;
    for (let i = 0; i < ids.length && !encontrado; i++) {
      const r = ids[i] === pedido.id ? pedido : await obtenerAnalisis(ids[i]);
      if (r && r.usuario === pedido.usuario && r.texto) {
        encontrado = r;
        numero = r.versionNumero ?? i + 1;
      }
    }
    // Sin lista de versiones que sirva, queda el propio análisis.
    if (!encontrado) {
      encontrado = pedido;
      numero = pedido.versionNumero ?? 1;
    }

    return NextResponse.json({
      id: encontrado.id,
      texto: encontrado.texto ?? "",
      metaTitulo: encontrado.metaTitulo,
      metaAutor: encontrado.metaAutor,
      metaMedio: encontrado.metaMedio,
      metaFecha: encontrado.metaFecha,
      esSeguimiento: Boolean(encontrado.seguimiento),
      versionNumero: numero,
      // true si la versión 1 ya no está guardada y se muestra la más antigua que queda.
      faltaLaPrimera: numero !== 1,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al leer el texto original." },
      { status: 500 }
    );
  }
}
