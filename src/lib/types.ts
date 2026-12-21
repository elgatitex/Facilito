export type EstadoCarta = "pending_reply" | "replied" | "reply_failed";

export type EstadoVisualSobre =
  | "borrador"
  | "enviando"
  | "guardada"
  | "respondida"
  | "error_guardado"
  | "error_respuesta";

export interface CartaInput {
  nombre: string;
  ciudad: string;
  carta: string;
}

/**
 * Datos públicos de una carta expuestos únicamente a la sesión propietaria.
 * No incluye sessionId, clientRequestId ni detalles internos de errores.
 */
export interface CartaPublica extends CartaInput {
  id: string;
  status: EstadoCarta;
  respuesta: string | null;
  replyErrorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CartaInterna extends CartaPublica {
  sessionId: string;
  clientRequestId: string;
  replyErrorCode: string | null;
  replyAttemptAtMs: number | null;
}

export interface CreateCartaParams extends CartaInput {
  sessionId: string;
  clientRequestId: string;
}

export type ClaimReplyResult =
  | { kind: "not_found" }
  | { kind: "forbidden" }
  | { kind: "already_replied"; carta: CartaPublica }
  | { kind: "in_progress"; carta: CartaPublica }
  | { kind: "claimed"; carta: CartaPublica };

export interface CartaRepository {
  crearCartaAtomica(
    params: CreateCartaParams,
    ahoraMs: number
  ): Promise<{ carta: CartaPublica; created: boolean }>;
  reclamarIntentoRespuesta(
    id: string,
    sessionId: string,
    ahoraMs: number,
    ventanaLockMs: number
  ): Promise<ClaimReplyResult>;
  guardarRespuestaExitosa(
    id: string,
    sessionId: string,
    respuesta: string,
    ahoraMs: number
  ): Promise<CartaPublica>;
  marcarRespuestaFallida(
    id: string,
    sessionId: string,
    errorCode: string,
    ahoraMs: number
  ): Promise<CartaPublica>;
  obtenerCartaDeSesion(
    id: string,
    sessionId: string
  ): Promise<CartaPublica | null>;
  listarCartasDeSesion(
    sessionId: string,
    limite?: number
  ): Promise<CartaPublica[]>;
}
