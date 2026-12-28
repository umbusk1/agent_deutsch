import { NextResponse } from "next/server";
import { actualizarAnalisis, eliminarAnalisis, obtenerAnalisis } from "@/lib/analisis";
import { findUser, puedeVer } from "@/lib/users";

export const maxDuration = 30;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const registro = await obtenerAnalisis(id);
    if (!registro) {
      return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    }
    const rawUsername = request.headers.get("x-au-user");
    const user = rawUsername ? findUser(decodeURIComponent(rawUsername)) : undefined;
    // Sesiones por usuario: el reporte solo lo ve quien hizo el análisis, o un admin.
    if (!puedeVer(user, registro.usuario)) {
      return NextResponse.json({ error: "Este análisis es de otra persona." }, { status: 403 });
    }
    // La lista de arreglos del supervisor es una herramienta interna: solo la ve un admin.
    if (user?.role !== "admin") {
      const { supervision: _oculta, ...visible } = registro;
      void _oculta;
      return NextResponse.json(visible);
    }
    return NextResponse.json(registro);
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al leer el análisis." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rawUsername = request.headers.get("x-au-user");
    const username = rawUsername ? decodeURIComponent(rawUsername) : null;
    const user = username ? findUser(username) : undefined;
    if (!user) {
      return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });
    }

    const { id } = await params;
    const existente = await obtenerAnalisis(id);
    if (!existente) {
      return NextResponse.json({ error: "Análisis no encontrado." }, { status: 404 });
    }
    // Cada usuario edita sus propios análisis; un admin puede editar cualquiera.
    if (existente.usuario !== user.username && user.role !== "admin") {
      return NextResponse.json({ error: "Solo el autor del análisis o un admin puede editarlo." }, { status: 403 });
    }

    const body = (await request.json()) as {
      metaFecha?: string;
      metaAutor?: string;
      metaMedio?: string;
      metaTitulo?: string;
    };
    if (!body.metaTitulo?.trim()) {
      return NextResponse.json({ error: "El título es obligatorio." }, { status: 400 });
    }

    const registro = await actualizarAnalisis(
      id,
      {
        metaFecha: body.metaFecha ?? "",
        metaAutor: body.metaAutor ?? "",
        metaMedio: body.metaMedio ?? "",
        metaTitulo: body.metaTitulo,
      },
      user.username
    );

    return NextResponse.json(registro);
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al editar el análisis." },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const rawUsername = request.headers.get("x-au-user");
    const username = rawUsername ? decodeURIComponent(rawUsername) : null;
    const user = username ? findUser(username) : undefined;
    if (!user) {
      return NextResponse.json({ error: "No se pudo identificar al usuario." }, { status: 401 });
    }
    if (user.role !== "admin") {
      return NextResponse.json({ error: "Solo un admin puede eliminar análisis." }, { status: 403 });
    }

    const { id } = await params;
    await eliminarAnalisis(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error(error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Error desconocido al eliminar el análisis." },
      { status: 500 }
    );
  }
}
