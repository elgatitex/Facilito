import { NextResponse, connection } from "next/server";
import { firestoreCartaRepository } from "@/lib/firestore";
import { esCartaIdValido } from "@/lib/carta-service";
import { leerSessionId, obtenerClavesRateLimit } from "@/lib/session";
import { verificarLimiteLectura } from "@/lib/rate-limit";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

  const { claveIp } = obtenerClavesRateLimit(req, null);
  const limiteLectura = verificarLimiteLectura({ claveIp });
  if (!limiteLectura.permitido) {
    return NextResponse.json(
      { error: "Has realizado demasiadas consultas seguidas. Espera unos segundos." },
      {
        status: 429,
        headers: {
          "Cache-Control": "no-store",
          "Retry-After": String(limiteLectura.retryAfterSeconds),
        },
      }
    );
  }

  const sessionId = leerSessionId(req);
  if (!sessionId) {
    return NextResponse.json(
      { error: "No encontramos esa carta en tu buzón." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  const { id } = await context.params;
  if (!esCartaIdValido(id)) {
    return NextResponse.json(
      { error: "No encontramos esa carta en tu buzón." },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const carta = await firestoreCartaRepository.obtenerCartaDeSesion(
      id,
      sessionId
    );
    if (!carta) {
      return NextResponse.json(
        { error: "No encontramos esa carta en tu buzón." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      { carta, respuesta: carta.respuesta },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    console.error("Error al consultar carta individual en Firestore");
    return NextResponse.json(
      { error: "No pudimos consultar tu carta en este momento." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
