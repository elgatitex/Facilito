interface Bucket {
  count: number;
  resetAtMs: number;
}

interface ReglaRateLimit {
  clave: string;
  limite: number;
  ventanaMs: number;
}

const MINUTO_MS = 60_000;
const HORA_MS = 3_600_000;

export const LIMITE_ESCRITURA_IP_MINUTO = 10;
export const LIMITE_ESCRITURA_IP_HORA = 35;
export const LIMITE_ESCRITURA_SESION_MINUTO = 10;
export const LIMITE_LECTURA_IP_MINUTO = 60;

const MAX_BUCKETS = 4_000;

const globalForRateLimit = globalThis as typeof globalThis & {
  __santaRateLimitBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__santaRateLimitBuckets) {
    globalForRateLimit.__santaRateLimitBuckets = new Map<string, Bucket>();
  }
  return globalForRateLimit.__santaRateLimitBuckets;
}

function depurarBucketsSiLleno(buckets: Map<string, Bucket>, ahoraMs: number): void {
  if (buckets.size <= MAX_BUCKETS) return;
  for (const [k, b] of buckets.entries()) {
    if (b.resetAtMs <= ahoraMs) {
      buckets.delete(k);
    }
  }
  while (buckets.size > MAX_BUCKETS) {
    const oldestKey = buckets.keys().next().value;
    if (!oldestKey) break;
    buckets.delete(oldestKey);
  }
}

function verificarReglas(
  reglas: ReglaRateLimit[],
  ahoraMs: number
): { permitido: boolean; retryAfterSeconds: number } {
  const buckets = getBuckets();
  depurarBucketsSiLleno(buckets, ahoraMs);

  // Fase 1: comprobar todas las reglas antes de incrementar contadores
  let maxRetrySeconds = 0;
  for (const regla of reglas) {
    const actual = buckets.get(regla.clave);
    if (actual && actual.resetAtMs > ahoraMs && actual.count >= regla.limite) {
      const retry = Math.max(1, Math.ceil((actual.resetAtMs - ahoraMs) / 1000));
      if (retry > maxRetrySeconds) {
        maxRetrySeconds = retry;
      }
    }
  }

  if (maxRetrySeconds > 0) {
    return { permitido: false, retryAfterSeconds: maxRetrySeconds };
  }

  // Fase 2: aplicar incremento a todas las reglas activas
  for (const regla of reglas) {
    const actual = buckets.get(regla.clave);
    if (!actual || actual.resetAtMs <= ahoraMs) {
      buckets.set(regla.clave, { count: 1, resetAtMs: ahoraMs + regla.ventanaMs });
    } else {
      actual.count += 1;
    }
  }

  return { permitido: true, retryAfterSeconds: 0 };
}

/**
 * Protección dual por IP (ráfaga por minuto + tope horario) y por sesión existente
 * para endpoints que escriben en Firestore e invocan a Gemini.
 * Impide evadir el límite omitiendo cookies.
 */
export function verificarLimiteEscritura(params: {
  claveIp: string;
  claveSesion: string | null;
  ahoraMs?: number;
}): { permitido: boolean; retryAfterSeconds: number } {
  const { claveIp, claveSesion, ahoraMs = Date.now() } = params;
  const reglas: ReglaRateLimit[] = [
    {
      clave: `w:ip:m:${claveIp}`,
      limite: LIMITE_ESCRITURA_IP_MINUTO,
      ventanaMs: MINUTO_MS,
    },
    {
      clave: `w:ip:h:${claveIp}`,
      limite: LIMITE_ESCRITURA_IP_HORA,
      ventanaMs: HORA_MS,
    },
  ];

  if (claveSesion) {
    reglas.push({
      clave: `w:s:m:${claveSesion}`,
      limite: LIMITE_ESCRITURA_SESION_MINUTO,
      ventanaMs: MINUTO_MS,
    });
  }

  return verificarReglas(reglas, ahoraMs);
}

/**
 * Límite de lectura por IP para proteger la cuota gratuita de Firestore en endpoints GET.
 */
export function verificarLimiteLectura(params: {
  claveIp: string;
  ahoraMs?: number;
}): { permitido: boolean; retryAfterSeconds: number } {
  const { claveIp, ahoraMs = Date.now() } = params;
  return verificarReglas(
    [
      {
        clave: `r:ip:m:${claveIp}`,
        limite: LIMITE_LECTURA_IP_MINUTO,
        ventanaMs: MINUTO_MS,
      },
    ],
    ahoraMs
  );
}
