import { NextResponse, connection } from "next/server";
import { firestoreCartaRepository } from "@/lib/firestore";
import { generarRespuesta } from "@/lib/santa";
import {
  adjuntarCookieSesion,
  leerSessionId,
  obtenerClaveRateLimit,
  obtenerOCrearSessionId,
} from "@/lib/session";
import { verificarRateLimit } from "@/lib/rate-limit";
import {
  procesarEnvioCarta,
  validarEntradaCarta,
} from "@/lib/carta-service";

const MAX_BODY_BYTES = 4_096;

export async function GET(req: Request) {
  await connection();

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
  const { sessionId, isNew } = obtenerOCrearSessionId(req);

  const limite = verificarRateLimit(obtenerClaveRateLimit(req, sessionId));
  if (!limite.permitido) {
    const res = NextResponse.json(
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
    if (isNew) adjuntarCookieSesion(res, sessionId, req);
    return res;
  }

  const contentLength = Number(req.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    const res = NextResponse.json(
      { saved: false, error: "La solicitud es demasiado grande." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) adjuntarCookieSesion(res, sessionId, req);
    return res;
  }

  let body: unknown;
  try {
    const rawText = await req.text();
    if (rawText.length > MAX_BODY_BYTES) {
      const res = NextResponse.json(
        { saved: false, error: "La solicitud es demasiado grande." },
        { status: 413, headers: { "Cache-Control": "no-store" } }
      );
      if (isNew) adjuntarCookieSesion(res, sessionId, req);
      return res;
    }
    body = JSON.parse(rawText);
  } catch {
    const res = NextResponse.json(
      { saved: false, error: "El cuerpo de la solicitud debe ser JSON válido." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) adjuntarCookieSesion(res, sessionId, req);
    return res;
  }

  const validacion = validarEntradaCarta(body);
  if (!validacion.ok) {
    const res = NextResponse.json(
      { saved: false, error: validacion.error },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
    if (isNew) adjuntarCookieSesion(res, sessionId, req);
    return res;
  }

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
