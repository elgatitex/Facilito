import { NextResponse, connection } from "next/server";
import { firestoreCartaRepository } from "@/lib/firestore";
import { generarRespuesta } from "@/lib/santa";
import {
  adjuntarCookieSesion,
  esJsonContentType,
  esOrigenPermitido,
  leerSessionId,
  obtenerClavesRateLimit,
  obtenerOCrearSessionId,
} from "@/lib/session";
import {
  verificarLimiteEscritura,
  verificarLimiteLectura,
} from "@/lib/rate-limit";
import {
  procesarEnvioCarta,
  validarEntradaCarta,
} from "@/lib/carta-service";

const MAX_BODY_BYTES = 4_096;

export async function GET(req: Request) {
  await connection();

  const { claveIp } = obtenerClavesRateLimit(req, null);
  const limiteLectura = verificarLimiteLectura({ claveIp });
  if (!limiteLectura.permitido) {
    return NextResponse.json(
      {
        error:
          "Has consultado el buzón muy seguido. Espera unos segundos antes de actualizar.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limiteLectura.retryAfterSeconds),
        },
      }
    );
  }

  const existingSessionId = leerSessionId(req);
  if (!existingSessionId) {
    // Visitante nuevo: emitimos cookie HttpOnly y evitamos consultar Firestore innecesariamente
    const { sessionId } = obtenerOCrearSessionId(req);
    const res = NextResponse.json(
      { cartas: [], total: 0 },
      { headers: { "Cache-Control": "no-store" } }
    );
    adjuntarCookieSesion(res, sessionId, req);
    return res;
  }

  try {
    const cartas = await firestoreCartaRepository.listarCartasDeSesion(
      existingSessionId,
      20
    );
    return NextResponse.json(
      { cartas, total: cartas.length },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    console.error("Error al listar cartas de sesión en Firestore");
    return NextResponse.json(
      {
        error:
          "No pudimos leer tu buzón en este momento. Intenta actualizar en unos segundos.",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function POST(req: Request) {
  if (!esOrigenPermitido(req)) {
    return NextResponse.json(
      { saved: false, error: "Origen de solicitud no permitido." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!esJsonContentType(req)) {
    return NextResponse.json(
      {
        saved: false,
        error: "Tipo de contenido no soportado. Envía la carta en formato JSON.",
      },
      { status: 415, headers: { "Cache-Control": "no-store" } }
    );
  }

  const existingSessionId = leerSessionId(req);
  const { claveIp, claveSesion } = obtenerClavesRateLimit(req, existingSessionId);
  const limite = verificarLimiteEscritura({ claveIp, claveSesion });
  if (!limite.permitido) {
    return NextResponse.json(
      {
        saved: false,
        error:
          "Los elfos recibieron muchas cartas seguidas. Espera unos segundos antes de volver a enviar.",
      },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limite.retryAfterSeconds),
        },
      }
    );
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { saved: false, error: "La solicitud es demasiado grande." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: unknown;
  try {
    const rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json(
        { saved: false, error: "La solicitud es demasiado grande." },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      );
    }
    body = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { saved: false, error: "El cuerpo de la solicitud debe ser JSON válido." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const validacion = validarEntradaCarta(body);
  if (!validacion.ok) {
    return NextResponse.json(
      { saved: false, error: validacion.error },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { sessionId } = existingSessionId
    ? { sessionId: existingSessionId }
    : obtenerOCrearSessionId(req);

  const outcome = await procesarEnvioCarta({
    repo: firestoreCartaRepository,
    responder: generarRespuesta,
    sessionId,
    input: validacion.data,
  });

  const res = NextResponse.json(outcome.body, {
    status: outcome.httpStatus,
    headers: { "Cache-Control": "no-store" },
  });
  adjuntarCookieSesion(res, sessionId, req);
  return res;
}
