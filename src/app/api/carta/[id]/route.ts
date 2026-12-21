import { NextResponse, connection } from "next/server";
import { firestoreCartaRepository } from "@/lib/firestore";
import { esCartaIdValido } from "@/lib/carta-service";
import { leerSessionId } from "@/lib/session";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  await connection();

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
