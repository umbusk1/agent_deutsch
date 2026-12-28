import Anthropic from "@anthropic-ai/sdk";
import { anotarUso } from "./consumo-servidor";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    if (!apiKey) {
      throw new Error("ANTHROPIC_API_KEY no está configurada en el servidor.");
    }
    client = new Anthropic({ apiKey });
  }
  return client;
}

// Dic 2026, pedido de Moisés: Claude Sonnet 5.6 (antes claude-sonnet-5). Mismo precio por token ($2 / $10 por
// millón). Cambios que pide este modelo y que se resuelven abajo: no acepta tool_choice forzado (se usa "auto" con
// la instrucción de llamar a la herramienta y un reintento si no la llama), su esfuerzo por defecto es "medium"
// (Sonnet 5 usaba "high": se fija "high" donde una llamada no dice nada, para no cambiar cuánto razona), y una
// salida con esquema puede terminar en stop_reason "schema_enforcement_failed" (se reintenta una vez). Además va
// con el respaldo del servidor ante una negativa por seguridad (fallbacks "default").
export const MODEL = "claude-sonnet-5-6";

/** Esfuerzo cuando una llamada no lo indica: el que Sonnet 5 usaba por defecto. */
const ESFUERZO_POR_DEFECTO = "high" as const;

/** Respaldo del servidor: si el modelo se niega por una regla de seguridad, el servidor prueba con otro modelo
 * dentro de la misma llamada. */
const BETAS_RESPALDO = ["server-side-fallback-2026-07-01"];

/** Dic 28: «Subir el SMI no provoca paro» se negó una vez y pasó en la corrida siguiente con el mismo texto. El
 * respaldo "default" de Sonnet 5.6 no reintenta todas las categorías (por ejemplo "general_harms"), así que ante
 * una negativa el código reintenta por su cuenta: primero con el mismo modelo y después con Sonnet 5.5. */
const MODELOS_ANTE_NEGATIVA = [MODEL, MODEL, "claude-sonnet-5-5"] as const;

const MENSAJE_NEGATIVA =
  "Claude se negó a responder este paso por una regla de seguridad, incluso después de reintentarlo tres veces. Pulsa «Reintentar este paso»; si vuelve a pasar, avísame con el nombre del texto.";

function anotarNegativa(donde: string, modelo: string, intento: number, response: { stop_details?: unknown }) {
  console.error(
    `[negativa] ${donde} con ${modelo} (intento ${intento}): ${JSON.stringify(response.stop_details ?? null)}`
  );
}

/** Modelo del supervisor del reporte (ver supervisor.ts): un modelo más capaz que relee el trabajo de MODEL. */
export const SUPERVISOR_MODEL = "claude-opus-5-5";

/**
 * Llamada al supervisor con salida estructurada (output_config.format). Opus 5.5 no acepta tool_choice forzado,
 * por eso no usa callTool. Va en streaming para que una respuesta larga no choque con el límite de tiempo de las
 * llamadas sin streaming. Devuelve null si el modelo se negó a responder (stop_reason "refusal"): quien llama
 * deja el reporte como estaba.
 */
export async function callSupervisorJson<T>(params: {
  system: string;
  user: string;
  schema: Record<string, unknown>;
  maxTokens?: number;
  timeoutMs?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
}): Promise<T | null> {
  let response;
  try {
    response = await getClient()
      .messages.stream(
        {
          model: SUPERVISOR_MODEL,
          max_tokens: params.maxTokens ?? 16_000,
          system: params.system,
          messages: [{ role: "user", content: params.user }],
          output_config: {
            effort: params.effort ?? "medium",
            format: { type: "json_schema", schema: params.schema },
          },
        },
        { timeout: params.timeoutMs ?? 240_000 }
      )
      .finalMessage();
  } catch (error) {
    throw new Error(friendlyClaudeErrorMessage(error));
  }
  anotarUso(response.usage);
  if (response.stop_reason === "refusal") return null;
  if (response.stop_reason === "max_tokens") {
    throw new Error("El supervisor se quedó sin espacio antes de terminar su revisión.");
  }
  const texto = response.content
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  try {
    return JSON.parse(texto) as T;
  } catch {
    throw new Error("El supervisor no devolvió una lista de arreglos legible.");
  }
}

type ToolCallParams = {
  system: string;
  user: string;
  toolName: string;
  toolDescription: string;
  inputSchema: Anthropic.Tool["input_schema"];
  maxTokens?: number;
  timeoutMs?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  // Hace cumplir "required" de verdad (sin esto, el modelo puede omitir un campo "obligatorio" sin que la API
  // lo rechace). Requiere additionalProperties:false en cada objeto del schema. Sonnet 5 lo soporta y es
  // compatible con tool_choice forzado y con effort (confirmado contra la documentación de la API de Claude).
  strict?: boolean;
};

// TODO (pendiente, no resolver en esta ronda; desde dic 2026 la herramienta ya no va forzada, ver unaLlamada): en las 7 llamadas
// de prompts.ts, pero ninguna declara `strict: true` en la tool — sin eso, "required" del input_schema no se
// aplica de verdad: el modelo puede omitir un campo "obligatorio" sin que la API lo rechace (lo confirmamos con
// razonamientoDiagnostico en el diagnóstico de Paso 1, que a veces venía completamente ausente pese a estar en
// "required"). Falta una auditoría de los 7 schemas en prompts.ts para ver si algún otro campo obligatorio se
// está perdiendo en silencio del mismo modo, sin que lo hayamos notado porque el código downstream no lo exige
// con la misma dureza que exigimos razonamientoDiagnostico en ese diagnóstico puntual.
//
// Patrón confirmado 3 veces en esta misma ronda: "el schema permite una salida vacía/trivial → bajo presión de
// generación, el modelo toma ese atajo en vez de hacer el trabajo real". Visto en razonamientoDiagnostico (Paso 1,
// arriba), en candidatosBrutos (Paso 3 — variantesAceptadas podía salir vacía con una sola llamada mezclando
// "identificar" y "generar"; se resolvió con el split de dos llamadas + candidatosBrutos como campo obligatorio de
// scaffolding) y en Relaciones (Paso 6 — relaciones podía salir [] aun con explicaciones que compartían
// problemaId; se resolvió reemplazando el array libre por una clave obligatoria por par, ver step6Prompt en
// prompts.ts). Vale la pena revisar los pasos restantes (2, 4, 5, 7) con esta misma pregunta antes de que aparezca
// un cuarto caso sin que lo hayamos anticipado.
// Confirmado en un registro real de producción (2026-09-29, análisis "Así no, Mister Trump", explicación E3):
// un fragmento de la sintaxis interna de tool-call ("<parameter name=\"resultado\">rompe") se filtró crudo a
// un campo de texto y se persistió sin que nada lo detectara. Estos tres marcadores son el síntoma de esa
// clase de falla (una respuesta que no terminó de resolverse como tool_use limpio) — si aparecen en CUALQUIER
// string del input parseado, el input no es confiable, sin importar qué campo puntual sea.
const MARCADORES_TOOL_CALL_MAL_FORMADO = ["<parameter", "</invoke", "antml"];

function marcadorMalFormadoEn(valor: unknown): string | null {
  if (typeof valor === "string") {
    for (const marcador of MARCADORES_TOOL_CALL_MAL_FORMADO) {
      if (valor.includes(marcador)) return marcador;
    }
    return null;
  }
  if (Array.isArray(valor)) {
    for (const item of valor) {
      const hallado = marcadorMalFormadoEn(item);
      if (hallado) return hallado;
    }
    return null;
  }
  if (valor && typeof valor === "object") {
    for (const v of Object.values(valor)) {
      const hallado = marcadorMalFormadoEn(v);
      if (hallado) return hallado;
    }
    return null;
  }
  return null;
}

async function unaLlamada<T>(params: ToolCallParams): Promise<T> {
  for (let n = 0; n < MODELOS_ANTE_NEGATIVA.length; n++) {
    const resultado = await unaLlamadaCon<T>(params, MODELOS_ANTE_NEGATIVA[n]);
    if (resultado.negativa) {
      anotarNegativa(`"${params.toolName}"`, MODELOS_ANTE_NEGATIVA[n], n + 1, resultado.negativa);
      continue;
    }
    return resultado.valor;
  }
  throw new Error(MENSAJE_NEGATIVA);
}

async function unaLlamadaCon<T>(
  params: ToolCallParams,
  modelo: string
): Promise<{ negativa: { stop_details?: unknown }; valor?: undefined } | { negativa: null; valor: T }> {
  // Sonnet 5.6 no acepta tool_choice forzado: se pide la herramienta en el prompt y, si la respuesta no la trae
  // (o el esquema no se cumplió), se intenta una vez más.
  const system = `${params.system}\n\nResponde siempre llamando a la herramienta "${params.toolName}" con tu respuesta completa. No escribas nada fuera de la herramienta.`;
  for (let intento = 1; intento <= 2; intento++) {
    let response;
    try {
      response = await getClient().beta.messages.create(
        {
          model: modelo,
          max_tokens: params.maxTokens ?? 8000,
          system,
          messages: [{ role: "user", content: params.user }],
          tools: [
            {
              name: params.toolName,
              description: params.toolDescription,
              input_schema: params.inputSchema as Anthropic.Beta.BetaTool["input_schema"],
              ...(params.strict ? { strict: true } : {}),
            },
          ],
          tool_choice: { type: "auto" },
          output_config: { effort: params.effort ?? ESFUERZO_POR_DEFECTO },
          betas: BETAS_RESPALDO,
          fallbacks: "default",
        },
        { timeout: params.timeoutMs ?? 50_000 }
      );
    } catch (error) {
      throw new Error(friendlyClaudeErrorMessage(error));
    }
    // Se anota antes de mirar el contenido: una respuesta mal formada también se cobra.
    anotarUso(response.usage as Anthropic.Usage);

    if (response.stop_reason === "refusal") return { negativa: response as { stop_details?: unknown } };
    // Si hubo respaldo, vale solo lo que vino después del último bloque "fallback".
    const ultimoRespaldo = response.content.map((b) => b.type).lastIndexOf("fallback");
    const toolUse = response.content
      .slice(ultimoRespaldo + 1)
      .find((block) => block.type === "tool_use" && block.name === params.toolName);
    // Solo se usa la herramienta cuando la respuesta terminó en ella (con "schema_enforcement_failed" el contenido no
    // es confiable).
    if (toolUse && toolUse.type === "tool_use" && response.stop_reason === "tool_use") {
      return { negativa: null, valor: toolUse.input as T };
    }
    console.error(
      `[callTool] "${params.toolName}" terminó sin la herramienta (stop_reason ${response.stop_reason}), intento ${intento}.`
    );
  }
  throw new Error("Claude no devolvió una respuesta estructurada válida para este paso. Intenta de nuevo.");
}

// Capa de validación de forma, aplicada a TODAS las llamadas con schema (no solo a Paso 4, que además tiene
// su propia validación de invariantes de negocio encima de esta — ver step4/route.ts): un solo reintento si
// aparece alguno de los marcadores de arriba, y si el reintento también sale mal formado, un error explícito
// en vez de devolver — y dejar persistir — contenido no confiable.
export async function callTool<T>(params: ToolCallParams): Promise<T> {
  const primerIntento = await unaLlamada<T>(params);
  const marcador = marcadorMalFormadoEn(primerIntento);
  if (!marcador) return primerIntento;

  console.error(
    `[callTool] "${params.toolName}" devolvió un marcador de tool-call mal formado ("${marcador}") filtrado en el contenido — reintentando una vez.`
  );
  const segundoIntento = await unaLlamada<T>(params);
  const marcador2 = marcadorMalFormadoEn(segundoIntento);
  if (marcador2) {
    throw new Error(
      `Claude devolvió una respuesta mal formada para este paso (marcador "${marcador2}" filtrado en el contenido), incluso después de reintentar. No se guardó nada — intenta de nuevo.`
    );
  }
  return segundoIntento;
}

type FreeformCallParams = {
  system: string;
  user: string;
  maxTokens?: number;
  timeoutMs?: number;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
};

// Llamada de texto libre, sin tools ni tool_choice forzado: para pasos donde el modelo debe razonar en prosa
// abierta antes de que otra llamada (con callTool) estructure esa conclusión ya escrita. Separar "pensar" de
// "estructurar" evita que el modelo, bajo la presión de producir ya una respuesta con schema, tome el atajo más
// barato (relleno genérico) en vez de razonar de verdad — visto en el Paso 1 incluso con tool_choice forzado +
// strict:true + una instrucción explícita prohibiendo el relleno.
export async function callFreeform(params: FreeformCallParams): Promise<string> {
  for (let n = 0; n < MODELOS_ANTE_NEGATIVA.length; n++) {
    const texto = await unTextoLibre(params, MODELOS_ANTE_NEGATIVA[n], n + 1);
    if (texto !== null) return texto;
  }
  throw new Error(MENSAJE_NEGATIVA);
}

async function unTextoLibre(params: FreeformCallParams, modelo: string, intento: number): Promise<string | null> {
  let response;
  try {
    response = await getClient().beta.messages.create(
      {
        model: modelo,
        max_tokens: params.maxTokens ?? 8000,
        system: params.system,
        messages: [{ role: "user", content: params.user }],
        output_config: { effort: params.effort ?? ESFUERZO_POR_DEFECTO },
        betas: BETAS_RESPALDO,
        fallbacks: "default",
      },
      { timeout: params.timeoutMs ?? 50_000 }
    );
  } catch (error) {
    throw new Error(friendlyClaudeErrorMessage(error));
  }
  anotarUso(response.usage as Anthropic.Usage);
  if (response.stop_reason === "refusal") {
    anotarNegativa("texto libre", modelo, intento, response as { stop_details?: unknown });
    return null;
  }

  // Con el respaldo del servidor, lo que escribió un modelo que después se negó queda antes del bloque "fallback":
  // vale solo el texto que viene después del último.
  const ultimoRespaldo = response.content.map((b) => b.type).lastIndexOf("fallback");
  const texto = response.content
    .slice(ultimoRespaldo + 1)
    .map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  if (!texto.trim()) {
    throw new Error("Claude no devolvió texto en este paso.");
  }

  return texto;
}

export function friendlyClaudeErrorMessage(error: unknown): string {
  if (error instanceof Anthropic.APIConnectionTimeoutError) {
    return "Se agotó el tiempo de espera al conectar con Claude. Intenta de nuevo.";
  }
  if (error instanceof Anthropic.APIConnectionError) {
    return "Falla de conexión con Claude. Revisa tu conexión e intenta de nuevo en unos segundos.";
  }
  if (error instanceof Anthropic.RateLimitError) {
    return "Se alcanzó el límite de solicitudes de la API de Claude. Espera un momento y reintenta.";
  }
  if (error instanceof Anthropic.AuthenticationError) {
    return "La API key de Anthropic no es válida o no está configurada. Contacta al administrador de la app.";
  }
  if (error instanceof Anthropic.InternalServerError) {
    return "El servicio de Claude está teniendo problemas internos. Intenta de nuevo en unos minutos.";
  }
  if (error instanceof Anthropic.APIError) {
    return `Error de la API de Claude (${error.status ?? "desconocido"}): ${error.message}`;
  }
  if (error instanceof Error) return error.message;
  return "Error desconocido al comunicarse con Claude.";
}
