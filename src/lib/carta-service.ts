import type { CartaInput, CartaPublica, CartaRepository } from "@/lib/types";

export const MAX_NOMBRE_CHARS = 80;
export const MAX_CIUDAD_CHARS = 80;
export const MAX_CARTA_CHARS = 500;
export const DEFAULT_LOCK_WINDOW_MS = 30_000;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARTA_ID_REGEX = /^[a-f0-9]{64}$/;
const CONTROL_CHARS_INLINE_REGEX = /[\u0001-\u001F\u007F]+/g;
const CONTROL_CHARS_MULTILINE_REGEX = /[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]+/g;

function limpiarCampoUnaLinea(valor: string): string {
  return valor
    .replace(/[\r\n\t]+/g, " ")
    .replace(CONTROL_CHARS_INLINE_REGEX, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function limpiarTextoCarta(valor: string): string {
  return valor
    .replace(/\r\n?/g, "\n")
    .replace(CONTROL_CHARS_MULTILINE_REGEX, "")
    .trim();
}

export type ValidacionCartaResult =
  | {
      ok: true;
      data: CartaInput & { clientRequestId: string };
    }
  | {
      ok: false;
      error: string;
    };

export function validarEntradaCarta(body: unknown): ValidacionCartaResult {
  if (!body || typeof body !== "object") {
    return {
      ok: false,
      error: "Envía tu nombre o apodo, tu ciudad general y tu carta para Santa.",
    };
  }

  const raw = body as Record<string, unknown>;
  const nombreRaw = typeof raw.nombre === "string" ? raw.nombre : "";
  const ciudadRaw = typeof raw.ciudad === "string" ? raw.ciudad : "";
  const cartaRaw = typeof raw.carta === "string" ? raw.carta : "";
  const clientRequestId =
    typeof raw.clientRequestId === "string" ? raw.clientRequestId.trim() : "";

  if (
    nombreRaw.includes("\0") ||
    ciudadRaw.includes("\0") ||
    cartaRaw.includes("\0")
  ) {
    return {
      ok: false,
      error: "La carta contiene caracteres no permitidos.",
    };
  }

  const nombre = limpiarCampoUnaLinea(nombreRaw);
  const ciudad = limpiarCampoUnaLinea(ciudadRaw);
  const carta = limpiarTextoCarta(cartaRaw);

  if (!nombre || !ciudad || !carta) {
    return {
      ok: false,
      error:
        "Completa los tres campos: tu nombre o apodo, tu ciudad y tu carta para Santa.",
    };
  }

  if (nombre.length > MAX_NOMBRE_CHARS || ciudad.length > MAX_CIUDAD_CHARS) {
    return {
      ok: false,
      error: "El nombre y la ciudad deben tener máximo 80 caracteres.",
    };
  }

  if (carta.length > MAX_CARTA_CHARS) {
    return {
      ok: false,
      error: `Tu carta no puede superar los ${MAX_CARTA_CHARS} caracteres.`,
    };
  }

  if (!UUID_REGEX.test(clientRequestId)) {
    return {
      ok: false,
      error: "Identificador de envío inválido. Recarga la página e intenta de nuevo.",
    };
  }

  return {
    ok: true,
    data: { nombre, ciudad, carta, clientRequestId },
  };
}

export function esCartaIdValido(id: string): boolean {
  return CARTA_ID_REGEX.test(id);
}

export type ServiceOutcome = {
  httpStatus: number;
  body: {
    saved: boolean;
    duplicado?: boolean;
    inProgress?: boolean;
    respuesta?: string | null;
    carta?: CartaPublica;
    error?: string;
  };
};

type ResponderFn = (input: CartaInput) => Promise<string>;

function extraerCodigoSeguro(error: unknown): string {
  const err = error as { code?: string };
  if (typeof err?.code === "string" && err.code.length > 0) {
    return err.code.replace(/[^A-Z0-9_]/gi, "").slice(0, 40) || "GEMINI_ERROR";
  }
  return "GEMINI_ERROR";
}

async function ejecutarGeneracionConRecuperacion(params: {
  repo: CartaRepository;
  responder: ResponderFn;
  sessionId: string;
  carta: CartaPublica;
  duplicado: boolean;
  ahoraMs: number;
}): Promise<ServiceOutcome> {
  const { repo, responder, sessionId, carta, duplicado, ahoraMs } = params;

  let textoRespuesta: string;
  try {
    textoRespuesta = await responder({
      nombre: carta.nombre,
      ciudad: carta.ciudad,
      carta: carta.carta,
    });
  } catch (error) {
    const code = extraerCodigoSeguro(error);
    console.error("Fallo al generar respuesta de Santa", { code, cartaId: carta.id.slice(0, 12) });

    try {
      const fallida = await repo.marcarRespuestaFallida(
        carta.id,
        sessionId,
        code,
        ahoraMs
      );
      return {
        httpStatus: 202,
        body: {
          saved: true,
          duplicado,
          carta: fallida,
          respuesta: fallida.respuesta,
          error:
            fallida.replyErrorMessage ||
            "Tu carta quedó guardada en el Polo Norte, pero Santa no pudo responder aún.",
        },
      };
    } catch {
      console.error("No se pudo actualizar estado reply_failed", {
        cartaId: carta.id.slice(0, 12),
      });
      return {
        httpStatus: 202,
        body: {
          saved: true,
          duplicado,
          carta,
          respuesta: null,
          error:
            "Tu carta quedó guardada en el Polo Norte. Verifica tu buzón o reintenta la respuesta en unos segundos.",
        },
      };
    }
  }

  try {
    const actualizada = await repo.guardarRespuestaExitosa(
      carta.id,
      sessionId,
      textoRespuesta,
      ahoraMs
    );
    return {
      httpStatus: duplicado ? 200 : 201,
      body: {
        saved: true,
        duplicado,
        carta: actualizada,
        respuesta: actualizada.respuesta,
      },
    };
  } catch {
    console.error("No se pudo persistir la respuesta generada", {
      cartaId: carta.id.slice(0, 12),
    });
    return {
      httpStatus: 202,
      body: {
        saved: true,
        duplicado,
        carta,
        respuesta: null,
        error:
          "Tu carta quedó guardada, pero hubo un problema guardando la postal de Santa. Reintenta en unos segundos.",
      },
    };
  }
}

export async function procesarEnvioCarta(params: {
  repo: CartaRepository;
  responder: ResponderFn;
  sessionId: string;
  input: CartaInput & { clientRequestId: string };
  ahoraMs?: number;
  lockWindowMs?: number;
}): Promise<ServiceOutcome> {
  const {
    repo,
    responder,
    sessionId,
    input,
    ahoraMs = Date.now(),
    lockWindowMs = DEFAULT_LOCK_WINDOW_MS,
  } = params;

  let creacion: { carta: CartaPublica; created: boolean };
  try {
    creacion = await repo.crearCartaAtomica(
      {
        sessionId,
        clientRequestId: input.clientRequestId,
        nombre: input.nombre,
        ciudad: input.ciudad,
        carta: input.carta,
      },
      ahoraMs
    );
  } catch {
    console.error("Error al guardar carta en persistencia");
    return {
      httpStatus: 503,
      body: {
        saved: false,
        error:
          "No pudimos guardar tu carta en el buzón del Polo Norte. Tu borrador sigue intacto; intenta de nuevo en unos segundos.",
      },
    };
  }

  if (creacion.created) {
    return ejecutarGeneracionConRecuperacion({
      repo,
      responder,
      sessionId,
      carta: creacion.carta,
      duplicado: false,
      ahoraMs,
    });
  }

  // Envío duplicado (doble clic, reintento o recarga con el mismo clientRequestId)
  if (creacion.carta.status === "replied" && creacion.carta.respuesta) {
    return {
      httpStatus: 200,
      body: {
        saved: true,
        duplicado: true,
        carta: creacion.carta,
        respuesta: creacion.carta.respuesta,
      },
    };
  }

  let reclamo;
  try {
    reclamo = await repo.reclamarIntentoRespuesta(
      creacion.carta.id,
      sessionId,
      ahoraMs,
      lockWindowMs
    );
  } catch {
    console.error("Error al reclamar intento de respuesta para envío duplicado");
    return {
      httpStatus: 503,
      body: {
        saved: true,
        duplicado: true,
        carta: creacion.carta,
        respuesta: creacion.carta.respuesta,
        error:
          "Tu carta ya fue recibida, pero hubo un error temporal consultando su estado. Intenta de nuevo en unos segundos.",
      },
    };
  }

  if (reclamo.kind === "already_replied") {
    return {
      httpStatus: 200,
      body: {
        saved: true,
        duplicado: true,
        carta: reclamo.carta,
        respuesta: reclamo.carta.respuesta,
      },
    };
  }

  if (reclamo.kind === "in_progress") {
    return {
      httpStatus: 202,
      body: {
        saved: true,
        duplicado: true,
        inProgress: true,
        carta: reclamo.carta,
        respuesta: null,
      },
    };
  }

  if (reclamo.kind !== "claimed") {
    return {
      httpStatus: 404,
      body: {
        saved: false,
        error: "No encontramos esa carta en tu buzón.",
      },
    };
  }

  return ejecutarGeneracionConRecuperacion({
    repo,
    responder,
    sessionId,
    carta: reclamo.carta,
    duplicado: true,
    ahoraMs,
  });
}

export async function reintentarRespuestaCarta(params: {
  repo: CartaRepository;
  responder: ResponderFn;
  sessionId: string;
  cartaId: string;
  ahoraMs?: number;
  lockWindowMs?: number;
}): Promise<ServiceOutcome> {
  const {
    repo,
    responder,
    sessionId,
    cartaId,
    ahoraMs = Date.now(),
    lockWindowMs = DEFAULT_LOCK_WINDOW_MS,
  } = params;

  if (!esCartaIdValido(cartaId)) {
    return {
      httpStatus: 404,
      body: { saved: false, error: "No encontramos esa carta en tu buzón." },
    };
  }

  let reclamo;
  try {
    reclamo = await repo.reclamarIntentoRespuesta(
      cartaId,
      sessionId,
      ahoraMs,
      lockWindowMs
    );
  } catch {
    console.error("Error al consultar carta para reintento");
    return {
      httpStatus: 503,
      body: {
        saved: false,
        error: "No pudimos consultar tu carta en este momento. Intenta en unos segundos.",
      },
    };
  }

  if (reclamo.kind === "not_found" || reclamo.kind === "forbidden") {
    return {
      httpStatus: 404,
      body: { saved: false, error: "No encontramos esa carta en tu buzón." },
    };
  }

  if (reclamo.kind === "already_replied") {
    return {
      httpStatus: 200,
      body: {
        saved: true,
        carta: reclamo.carta,
        respuesta: reclamo.carta.respuesta,
      },
    };
  }

  if (reclamo.kind === "in_progress") {
    return {
      httpStatus: 202,
      body: {
        saved: true,
        inProgress: true,
        carta: reclamo.carta,
        respuesta: null,
      },
    };
  }

  return ejecutarGeneracionConRecuperacion({
    repo,
    responder,
    sessionId,
    carta: reclamo.carta,
    duplicado: true,
    ahoraMs,
  });
}
