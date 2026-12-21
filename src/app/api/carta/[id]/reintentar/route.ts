import { NextResponse } from "next/server";
import { firestoreCartaRepository } from "@/lib/firestore";
import { generarRespuesta } from "@/lib/santa";
import {
  esOrigenPermitido,
  leerSessionId,
  obtenerClavesRateLimit,
} from "@/lib/session";
import { verificarLimiteEscritura } from "@/lib/rate-limit";
import { reintentarRespuestaCarta } from "@/lib/carta-service";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  if (!esOrigenPermitido(req)) {
    return NextResponse.json(
      { saved: false, error: "Origen de solicitud no permitido." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  const sessionId = leerSessionId(req);
  if (!sessionId) {
    return NextResponse.json(
      { saved: false, error: "No encontramos esa carta en tu buzón." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { claveIp, claveSesion } = obtenerClavesRateLimit(req, sessionId);
  const limite = verificarLimiteEscritura({ claveIp, claveSesion });
  if (!limite.permitido) {
    return NextResponse.json(
      {
        saved: true,
        error:
          "Espera unos segundos antes de volver a pedir la respuesta de Santa.",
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

  const { id } = await context.params;
  const outcome = await reintentarRespuestaCarta({
    repo: firestoreCartaRepository,
    responder: generarRespuesta,
    sessionId,
    cartaId: id,
  });

  return NextResponse.json(outcome.body, {
    status: outcome.httpStatus,
    headers: { "Cache-Control": "no-store" },
  });
}
