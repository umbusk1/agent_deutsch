import { NextResponse } from "next/server";
import { obtenerAnalisis } from "@/lib/analisis";
import { guardarOriginalPegado, listarVersiones, obtenerOriginalPegado } from "@/lib/versiones";
import { MAX_CARACTERES_BORRADOR } from "@/lib/taller";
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

    // Si falta la versión 1 y el autor ya pegó el original a mano, ese es el original.
    const pegado = numero !== 1 ? await obtenerOriginalPegado(raizId) : null;
    if (pegado) {
      return NextResponse.json({
        id: encontrado.id,
        texto: pegado.texto,
        metaTitulo: encontrado.metaTitulo,
        metaAutor: encontrado.metaAutor,
        metaMedio: encontrado.metaMedio,
        metaFecha: encontrado.metaFecha,
        esSeguimiento: false,
        versionNumero: 1,
        faltaLaPrimera: true,
        pegadoEn: pegado.guardadoEn,
        puedePegar: pedido.usuario === user.username,
      });
    }

    // «Original» nunca muestra otra versión (dic 2026, palabras de Moisés): si falta la versión 1 y no se pegó, no
    // se manda ningún texto, solo los datos del texto para el título.
    return NextResponse.json({
      id: encontrado.id,
      texto: numero === 1 ? encontrado.texto ?? "" : "",
      metaTitulo: encontrado.metaTitulo,
      metaAutor: encontrado.metaAutor,
      metaMedio: encontrado.metaMedio,
      metaFecha: encontrado.metaFecha,
      esSeguimiento: Boolean(encontrado.seguimiento),
      versionNumero: numero,
      // true si la versión 1 ya no está guardada y se muestra la más antigua que queda.
      faltaLaPrimera: numero !== 1,
      // Solo el autor puede pegar el original que falta.
      puedePegar: pedido.usuario === user.username,
    });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al leer el texto original." },
      { status: 500 }
    );
  }
}

/** Guarda el texto original que el autor pegó a mano, solo cuando la versión 1 de ese texto ya no está guardada. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = usuarioDelPedido(request);
    if (!user) return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });
    const pedido = await obtenerAnalisis(id);
    if (!pedido) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    if (pedido.usuario !== user.username) {
      return NextResponse.json({ error: "Solo quien analizó este texto puede pegar su original." }, { status: 403 });
    }
    const raizId = pedido.versionRaizId ?? pedido.id;
    if (await obtenerAnalisis(raizId)) {
      return NextResponse.json({ error: "La versión 1 de este texto sigue guardada: ese es su original." }, { status: 400 });
    }
    const body = (await request.json().catch(() => null)) as { texto?: unknown } | null;
    const texto = typeof body?.texto === "string" ? body.texto.replace(/\r\n?/g, "\n").trim() : "";
    if (!texto) return NextResponse.json({ error: "Pega el texto original antes de guardar." }, { status: 400 });
    if (texto.length > MAX_CARACTERES_BORRADOR) {
      return NextResponse.json({ error: "El texto es demasiado largo." }, { status: 400 });
    }
    const guardado = { texto, guardadoEn: new Date().toISOString(), guardadoPor: user.username };
    await guardarOriginalPegado(raizId, guardado);
    return NextResponse.json({ ok: true, pegadoEn: guardado.guardadoEn });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al guardar el texto original." },
      { status: 500 }
    );
  }
}
