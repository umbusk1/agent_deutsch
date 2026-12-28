import { NextResponse } from "next/server";
import { obtenerAnalisis } from "@/lib/analisis";
import { obtenerMejoraSesionesExplicacion, obtenerMejoraSesionesPasaje } from "@/lib/mejora";
import { ensamblarTextoV2 } from "@/lib/textoV2";
import { guardarBorrador, limpiarRangos, obtenerBorrador, MAX_CARACTERES_BORRADOR } from "@/lib/taller";
import { listarVersiones } from "@/lib/versiones";
import { findUser } from "@/lib/users";

// Mismo valor que otras rutas cortas: en Vercel Hobby cada valor distinto de maxDuration cuenta como una función
// más, y el límite es 12 (ver mapa/route.ts).
export const maxDuration = 15;

function usuarioDe(request: Request) {
  const raw = request.headers.get("x-au-user");
  return raw ? findUser(decodeURIComponent(raw)) : undefined;
}

/**
 * Lo que el Taller necesita además del análisis y de Mejora: el borrador guardado (si hay), el texto con los
 * arreglos ya aplicados en la Mejora de antes (TextoV2, si hay) y la lista de versiones del texto. Solo lectura:
 * nunca llama al modelo. Mismo permiso que Mejora: solo el autor, sin excepción para admin.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = usuarioDe(request);
    if (!user) return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });

    const { id } = await params;
    const analisis = await obtenerAnalisis(id);
    if (!analisis) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    if (analisis.usuario !== user.username) {
      return NextResponse.json(
        { error: "El taller es solo para quien analizó este texto." },
        { status: 403 }
      );
    }
    if (!analisis.texto) {
      return NextResponse.json(
        { error: "Este análisis no tiene el texto guardado, así que no se puede abrir en el taller." },
        { status: 400 }
      );
    }

    let textoV2: string | null = null;
    if (analisis.explicaciones) {
      const [sesionesExplicacion, sesionesPasaje] = await Promise.all([
        obtenerMejoraSesionesExplicacion(id, analisis.explicaciones.map((e) => e.id)),
        obtenerMejoraSesionesPasaje(id, (analisis.pasajesPersuasivos ?? []).map((p) => p.id)),
      ]);
      const v2 = ensamblarTextoV2(
        analisis.texto,
        analisis.explicaciones,
        sesionesExplicacion,
        analisis.pasajesPersuasivos ?? [],
        sesionesPasaje
      );
      textoV2 = v2.errores.length === 0 ? v2.texto : null;
    }

    const raizId = analisis.versionRaizId ?? analisis.id;
    const ids = await listarVersiones(raizId);
    const versiones = ids.map((vid, i) => ({ id: vid, numero: i + 1 }));

    const borrador = await obtenerBorrador(id);
    return NextResponse.json({ textoAnalizado: analisis.texto, textoV2, borrador, versiones });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al abrir el taller." },
      { status: 500 }
    );
  }
}

/** Guarda el borrador. No llama al modelo ni gasta cupo. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = usuarioDe(request);
    if (!user) return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });

    const { id } = await params;
    const analisis = await obtenerAnalisis(id);
    if (!analisis) return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    if (analisis.usuario !== user.username) {
      return NextResponse.json({ error: "El taller es solo para quien analizó este texto." }, { status: 403 });
    }

    const body = (await request.json().catch(() => null)) as { texto?: unknown; rangos?: unknown } | null;
    const texto = typeof body?.texto === "string" ? body.texto : "";
    if (!texto.trim()) {
      return NextResponse.json({ error: "El borrador está vacío." }, { status: 400 });
    }
    if (texto.length > MAX_CARACTERES_BORRADOR) {
      return NextResponse.json(
        { error: `El borrador es demasiado largo (más de ${MAX_CARACTERES_BORRADOR} caracteres).` },
        { status: 400 }
      );
    }

    const borrador = await guardarBorrador(id, texto, user.username, limpiarRangos(body?.rangos, texto.length));
    return NextResponse.json({ borrador });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al guardar el borrador." },
      { status: 500 }
    );
  }
}
