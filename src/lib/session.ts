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
 * Extrae la IP del cliente detrás de Cloud Run (Google Front End añade la IP real al final de X-Forwarded-For).
 * Tomar el último elemento no vacío evita que un cliente falsifique IPs anteponiendo valores a X-Forwarded-For.
 */
export function extraerIpCliente(req: Request): string {
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const partes = xff
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
    if (partes.length > 0) {
      return partes[partes.length - 1];
    }
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}

function hashearClave(prefijo: string, valor: string): string {
  return createHash("sha256")
    .update(`${prefijo}:${valor}`)
    .digest("hex")
    .slice(0, 24);
}

/**
 * Construye claves opacas (SHA-256 truncado) separadas por IP y por sesión existente
 * sin almacenar direcciones IP ni tokens en claro.
 */
export function obtenerClavesRateLimit(
  req: Request,
  existingSessionId: string | null
): { claveIp: string; claveSesion: string | null } {
  const ip = extraerIpCliente(req);
  return {
    claveIp: hashearClave("ip", ip),
    claveSesion: existingSessionId ? hashearClave("sess", existingSessionId) : null,
  };
}

function obtenerHostEsperado(req: Request): string | null {
  const forwardedHost = req.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  if (forwardedHost) return forwardedHost;

  const host = req.headers.get("host")?.trim().toLowerCase();
  if (host) return host;

  try {
    return new URL(req.url).host.toLowerCase();
  } catch {
    return null;
  }
}

/**
 * Bloquea solicitudes POST originadas desde otros sitios (protección CSRF y contra abuso cross-origin).
 */
export function esOrigenPermitido(req: Request): boolean {
  const fetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") {
    return false;
  }

  const origin = req.headers.get("origin")?.trim();
  if (!origin) {
    return true;
  }

  if (origin.toLowerCase() === "null") {
    return false;
  }

  let originUrl: URL;
  try {
    originUrl = new URL(origin);
  } catch {
    return false;
  }

  if (originUrl.protocol !== "https:" && originUrl.protocol !== "http:") {
    return false;
  }

  const hostEsperado = obtenerHostEsperado(req);
  if (!hostEsperado) {
    return false;
  }

  return originUrl.host.toLowerCase() === hostEsperado;
}

/**
 * Verifica que el Content-Type sea explícitamente application/json (evita POST cross-origin simple en text/plain).
 */
export function esJsonContentType(req: Request): boolean {
  const contentType = req.headers.get("content-type");
  if (!contentType) return false;
  const mediaType = contentType.split(";")[0]?.trim().toLowerCase();
  return mediaType === "application/json";
}
