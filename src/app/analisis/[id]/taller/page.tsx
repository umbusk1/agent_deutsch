import { redirect } from "next/navigation";

// El Taller de mejora pasó a llamarse MejoraLab (dic 2026); los enlaces viejos llevan a la página nueva.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/analisis/${id}/mejoralab`);
}
