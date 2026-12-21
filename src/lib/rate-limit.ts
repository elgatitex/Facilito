interface Bucket {
  count: number;
  resetAtMs: number;
}

const WINDOW_MS = 60_000;
const MAX_REQUESTS_PER_WINDOW = 12;
const MAX_BUCKETS = 2_000;

const globalForRateLimit = globalThis as typeof globalThis & {
  __santaRateLimitBuckets?: Map<string, Bucket>;
};

function getBuckets(): Map<string, Bucket> {
  if (!globalForRateLimit.__santaRateLimitBuckets) {
    globalForRateLimit.__santaRateLimitBuckets = new Map<string, Bucket>();
  }
  return globalForRateLimit.__santaRateLimitBuckets;
}

/**
 * Límite básico en memoria por instancia para proteger cuota y presupuesto de IA.
 * En Cloud Run se complementa con el tope de instancias (--max).
 */
export function verificarRateLimit(
  clave: string,
  ahoraMs = Date.now()
): { permitido: boolean; retryAfterSeconds: number } {
  const buckets = getBuckets();

  if (buckets.size > MAX_BUCKETS) {
    for (const [k, b] of buckets.entries()) {
      if (b.resetAtMs <= ahoraMs) {
        buckets.delete(k);
      }
    }
    if (buckets.size > MAX_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey) buckets.delete(oldestKey);
    }
  }

  const actual = buckets.get(clave);
  if (!actual || actual.resetAtMs <= ahoraMs) {
    buckets.set(clave, { count: 1, resetAtMs: ahoraMs + WINDOW_MS });
    return { permitido: true, retryAfterSeconds: 0 };
  }

  if (actual.count >= MAX_REQUESTS_PER_WINDOW) {
    return {
      permitido: false,
      retryAfterSeconds: Math.max(1, Math.ceil((actual.resetAtMs - ahoraMs) / 1000)),
    };
  }

  actual.count += 1;
  return { permitido: true, retryAfterSeconds: 0 };
}
