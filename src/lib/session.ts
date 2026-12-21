import { createHash, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "santa_session";
const SESSION_TOKEN_REGEX = /^[A-Za-z0-9_-]{32,64}$/;
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 días

function parseCookieHeader(header: string | null, name: string): string | null {
  if (!header) return null;
  const parts = header.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key !== name) continue;
    const val = part.slice(idx + 1).trim();
    try {
      return decodeURIComponent(val);
    } catch {
      return null;
    }
  }
  return null;
}

export function esSessionIdValido(valor: string | null): valor is string {
  return typeof valor === "string" && SESSION_TOKEN_REGEX.test(valor);
}

/**
 * Lee y valida el identificador opaco de sesión desde la cookie HttpOnly.
 */
export function leerSessionId(req: Request): string | null {
  const token = parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  return esSessionIdValido(token) ? token : null;
}

/**
 * Obtiene el sessionId actual o genera uno criptográficamente aleatorio (192 bits).
 */
export function obtenerOCrearSessionId(req: Request): {
  sessionId: string;
  isNew: boolean;
} {
  const existente = leerSessionId(req);
  if (existente) {
    return { sessionId: existente, isNew: false };
  }
  return {
    sessionId: randomBytes(24).toString("base64url"),
    isNew: true,
  };
}

function esSolicitudHttps(req: Request): boolean {
  const forwarded = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  if (forwarded) return forwarded === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return process.env.NODE_ENV === "production";
  }
}

export function adjuntarCookieSesion(
  res: NextResponse,
  sessionId: string,
  req: Request
): void {
  res.cookies.set(SESSION_COOKIE_NAME, sessionId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: esSolicitudHttps(req),
  });
}

/**
 * Construye una clave opaca (hash SHA-256 truncado) para rate limiting sin almacenar IP en claro.
 */
export function obtenerClaveRateLimit(req: Request, sessionId: string | null): string {
  const base =
    sessionId ||
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "anonymous";
  return createHash("sha256").update(base).digest("hex").slice(0, 24);
}
