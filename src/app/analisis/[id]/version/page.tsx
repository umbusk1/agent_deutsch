import { redirect } from "next/navigation";

// Desde el Sprint 5 (dic 2026) esto vive dentro del Taller de mejora. La dirección vieja se mantiene para que
// los enlaces guardados sigan funcionando.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/analisis/${id}/taller#cambios`);
}
