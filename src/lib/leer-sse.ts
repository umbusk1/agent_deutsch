// Lee un stream SSE de un solo evento final (mismo formato que usan las demás rutas largas).
export async function leerSse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new Error(data?.error ?? "Error inesperado.");
  }
  if (!res.body) throw new Error("El servidor no devolvió una respuesta.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const raw = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      const linea = raw.split("\n").find((l) => l.startsWith("data:"));
      if (!linea) continue; // heartbeat
      const payload = JSON.parse(linea.slice(5).trim());
      if (payload.error) throw new Error(payload.error);
      return payload as T;
    }
  }
  throw new Error("El servidor terminó la conexión sin enviar ningún resultado. Intenta de nuevo.");
}

