import { createHash } from "node:crypto";
import { FieldValue, Firestore, Timestamp } from "@google-cloud/firestore";
import type {
  CartaPublica,
  CartaRepository,
  ClaimReplyResult,
  CreateCartaParams,
  EstadoCarta,
} from "@/lib/types";

export const COLECCION_CARTAS = "cartas";
const MENSAJE_ERROR_RESPUESTA =
  "Santa no pudo terminar su postal en este momento, pero tu carta sí quedó guardada. Puedes reintentar la respuesta sin reenviarla.";

const globalForFirestore = globalThis as typeof globalThis & {
  __santaFirestoreClient?: Firestore;
};

function getFirestoreClient(): Firestore {
  if (globalForFirestore.__santaFirestoreClient) {
    return globalForFirestore.__santaFirestoreClient;
  }

  const projectId = process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (!projectId && !process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Falta configurar GOOGLE_CLOUD_PROJECT para conectar con Cloud Firestore.");
  }

  const databaseId = process.env.FIRESTORE_DATABASE_ID?.trim() || "(default)";

  const client = new Firestore({
    ...(projectId ? { projectId } : {}),
    databaseId,
    ignoreUndefinedProperties: true,
  });

  globalForFirestore.__santaFirestoreClient = client;
  return client;
}

/**
 * Calcula un identificador de documento opaco y determinístico por (sesión, envío lógico)
 * para garantizar idempotencia atómica sin exponer datos personales.
 */
export function calcularCartaId(sessionId: string, clientRequestId: string): string {
  return createHash("sha256")
    .update(`${sessionId}:${clientRequestId}`)
    .digest("hex");
}

function convertirFechaIso(valor: unknown, fallbackMs: number): string {
  if (valor instanceof Timestamp) {
    return valor.toDate().toISOString();
  }
  if (typeof valor === "string") {
    const parsed = Date.parse(valor);
    if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  }
  return new Date(fallbackMs).toISOString();
}

function convertirMs(valor: unknown): number | null {
  if (valor instanceof Timestamp) return valor.toMillis();
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  return null;
}

function mapearCartaPublica(
  id: string,
  data: Record<string, unknown>,
  ahoraMs = Date.now()
): CartaPublica {
  const statusRaw = data.status;
  const status: EstadoCarta =
    statusRaw === "replied" || statusRaw === "reply_failed"
      ? statusRaw
      : "pending_reply";

  return {
    id,
    nombre: typeof data.nombre === "string" ? data.nombre : "",
    ciudad: typeof data.ciudad === "string" ? data.ciudad : "",
    carta: typeof data.carta === "string" ? data.carta : "",
    status,
    respuesta: typeof data.respuesta === "string" ? data.respuesta : null,
    replyErrorMessage: status === "reply_failed" ? MENSAJE_ERROR_RESPUESTA : null,
    createdAt: convertirFechaIso(data.createdAt, ahoraMs),
    updatedAt: convertirFechaIso(data.updatedAt, ahoraMs),
  };
}

function esErrorYaExiste(error: unknown): boolean {
  const err = error as { code?: number | string; message?: string };
  if (err?.code === 6 || err?.code === "ALREADY_EXISTS") return true;
  return typeof err?.message === "string" && err.message.includes("ALREADY_EXISTS");
}

export const firestoreCartaRepository: CartaRepository = {
  async crearCartaAtomica(
    params: CreateCartaParams,
    ahoraMs: number
  ): Promise<{ carta: CartaPublica; created: boolean }> {
    const db = getFirestoreClient();
    const id = calcularCartaId(params.sessionId, params.clientRequestId);
    const docRef = db.collection(COLECCION_CARTAS).doc(id);

    try {
      await docRef.create({
        sessionId: params.sessionId,
        clientRequestId: params.clientRequestId,
        nombre: params.nombre,
        ciudad: params.ciudad,
        carta: params.carta,
        status: "pending_reply" satisfies EstadoCarta,
        respuesta: null,
        replyErrorCode: null,
        replyAttemptAt: Timestamp.fromMillis(ahoraMs),
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

      const snap = await docRef.get();
      const data = snap.data() as Record<string, unknown> | undefined;
      return {
        carta: mapearCartaPublica(
          id,
          data ?? {
            nombre: params.nombre,
            ciudad: params.ciudad,
            carta: params.carta,
            status: "pending_reply",
            respuesta: null,
          },
          ahoraMs
        ),
        created: true,
      };
    } catch (error) {
      if (!esErrorYaExiste(error)) {
        throw error;
      }

      const existente = await docRef.get();
      const data = existente.data() as Record<string, unknown> | undefined;
      if (!data || data.sessionId !== params.sessionId) {
        throw new Error("FORBIDDEN_SESSION_MISMATCH");
      }

      return {
        carta: mapearCartaPublica(id, data, ahoraMs),
        created: false,
      };
    }
  },

  async reclamarIntentoRespuesta(
    id: string,
    sessionId: string,
    ahoraMs: number,
    ventanaLockMs: number
  ): Promise<ClaimReplyResult> {
    const db = getFirestoreClient();
    const docRef = db.collection(COLECCION_CARTAS).doc(id);

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        return { kind: "not_found" } as const;
      }

      const data = (snap.data() ?? {}) as Record<string, unknown>;
      if (data.sessionId !== sessionId) {
        return { kind: "forbidden" } as const;
      }

      const actual = mapearCartaPublica(id, data, ahoraMs);
      if (actual.status === "replied" && actual.respuesta) {
        return { kind: "already_replied", carta: actual } as const;
      }

      if (actual.status === "pending_reply") {
        const intentoMs = convertirMs(data.replyAttemptAt);
        if (intentoMs !== null && ahoraMs - intentoMs < ventanaLockMs) {
          return { kind: "in_progress", carta: actual } as const;
        }
      }

      tx.update(docRef, {
        status: "pending_reply" satisfies EstadoCarta,
        replyErrorCode: null,
        replyAttemptAt: Timestamp.fromMillis(ahoraMs),
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        kind: "claimed",
        carta: {
          ...actual,
          status: "pending_reply",
          replyErrorMessage: null,
          updatedAt: new Date(ahoraMs).toISOString(),
        },
      } as const;
    });
  },

  async guardarRespuestaExitosa(
    id: string,
    sessionId: string,
    respuesta: string,
    ahoraMs: number
  ): Promise<CartaPublica> {
    const db = getFirestoreClient();
    const docRef = db.collection(COLECCION_CARTAS).doc(id);

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        throw new Error("NOT_FOUND");
      }
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      if (data.sessionId !== sessionId) {
        throw new Error("FORBIDDEN_SESSION_MISMATCH");
      }

      tx.update(docRef, {
        status: "replied" satisfies EstadoCarta,
        respuesta,
        replyErrorCode: null,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        ...mapearCartaPublica(id, data, ahoraMs),
        status: "replied",
        respuesta,
        replyErrorMessage: null,
        updatedAt: new Date(ahoraMs).toISOString(),
      };
    });
  },

  async marcarRespuestaFallida(
    id: string,
    sessionId: string,
    errorCode: string,
    ahoraMs: number
  ): Promise<CartaPublica> {
    const db = getFirestoreClient();
    const docRef = db.collection(COLECCION_CARTAS).doc(id);

    return db.runTransaction(async (tx) => {
      const snap = await tx.get(docRef);
      if (!snap.exists) {
        throw new Error("NOT_FOUND");
      }
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      if (data.sessionId !== sessionId) {
        throw new Error("FORBIDDEN_SESSION_MISMATCH");
      }

      // Nunca sobrescribir una respuesta ya guardada exitosamente
      if (data.status === "replied" && typeof data.respuesta === "string") {
        return mapearCartaPublica(id, data, ahoraMs);
      }

      const codeSeguro = errorCode.replace(/[^A-Z0-9_]/gi, "").slice(0, 40) || "GEMINI_ERROR";

      tx.update(docRef, {
        status: "reply_failed" satisfies EstadoCarta,
        replyErrorCode: codeSeguro,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        ...mapearCartaPublica(id, data, ahoraMs),
        status: "reply_failed",
        replyErrorMessage: MENSAJE_ERROR_RESPUESTA,
        updatedAt: new Date(ahoraMs).toISOString(),
      };
    });
  },

  async obtenerCartaDeSesion(
    id: string,
    sessionId: string
  ): Promise<CartaPublica | null> {
    const db = getFirestoreClient();
    const snap = await db.collection(COLECCION_CARTAS).doc(id).get();
    if (!snap.exists) return null;

    const data = (snap.data() ?? {}) as Record<string, unknown>;
    if (data.sessionId !== sessionId) return null;

    return mapearCartaPublica(id, data);
  },

  async listarCartasDeSesion(
    sessionId: string,
    limite = 20
  ): Promise<CartaPublica[]> {
    const db = getFirestoreClient();
    const topeConsulta = Math.min(Math.max(limite, 1), 50);

    // Filtro de igualdad en un solo campo: no requiere índice compuesto en Firestore
    const snapshot = await db
      .collection(COLECCION_CARTAS)
      .where("sessionId", "==", sessionId)
      .limit(50)
      .get();

    const cartas = snapshot.docs.map((doc) =>
      mapearCartaPublica(doc.id, doc.data() as Record<string, unknown>)
    );

    cartas.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    return cartas.slice(0, topeConsulta);
  },
};
