import { checkRateLimitAsync } from "@/lib/rate-limit";

export interface HeaderReader {
  headers: {
    get(name: string): string | null;
  };
}

export interface PublicRateLimitConfig {
  namespace: string;
  ipLimit: number;
  ipWindowMs: number;
  globalLimit?: number;
  globalWindowMs?: number;
}

export interface PublicRateLimitOutcome {
  allowed: boolean;
  retryAfterSeconds: number;
}

const VALID_IP_PATTERN = /^[a-fA-F0-9:.]{2,64}$/;
export const HONEYPOT_FIELD_NAMES = ["website_url", "website"] as const;

/**
 * Mengekstrak IP pengunjung dari header reverse-proxy standar dengan validasi
 * karakter ketat agar tidak bisa menginjeksi key Redis/in-memory.
 */
export function getClientIp(request: HeaderReader): string {
  const candidates = [
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim(),
    request.headers.get("cf-connecting-ip")?.trim(),
    request.headers.get("x-real-ip")?.trim(),
  ];

  for (const raw of candidates) {
    if (
      raw &&
      VALID_IP_PATTERN.test(raw) &&
      (raw.includes(".") || raw.includes(":")) &&
      !raw.includes("..")
    ) {
      return raw.toLowerCase();
    }
  }

  return "unknown";
}

/**
 * Memeriksa rate limit berbasis IP (utama) + batas pengaman global (opsional)
 * memakai checkRateLimitAsync (Upstash Redis jika tersedia, fallback in-memory).
 */
export async function checkPublicRateLimit(
  request: HeaderReader,
  config: PublicRateLimitConfig,
): Promise<PublicRateLimitOutcome> {
  const ip = getClientIp(request);
  const ipKey = `${config.namespace}:ip:${ip}`;
  const ipResult = await checkRateLimitAsync(
    ipKey,
    config.ipLimit,
    config.ipWindowMs,
  );

  if (!ipResult.allowed) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(config.ipWindowMs / 1000)),
    };
  }

  if (
    typeof config.globalLimit === "number" &&
    typeof config.globalWindowMs === "number"
  ) {
    const globalResult = await checkRateLimitAsync(
      `${config.namespace}:global`,
      config.globalLimit,
      config.globalWindowMs,
    );
    if (!globalResult.allowed) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil(config.globalWindowMs / 1000)),
      };
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

/**
 * Mengecek apakah field jebakan bot (honeypot) diisi pada payload JSON.
 */
export function isHoneypotTriggered(body: unknown): boolean {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return false;
  }

  const record = body as Record<string, unknown>;
  for (const field of HONEYPOT_FIELD_NAMES) {
    if (!(field in record)) continue;
    const val = record[field];
    if (val === undefined || val === null) continue;
    if (typeof val === "string") {
      if (val.trim().length > 0) return true;
    } else {
      return true;
    }
  }

  return false;
}

/**
 * Menyertakan field honeypot ke JSON body hanya bila terisi (bot), sehingga
 * payload pengunjung manusia tetap identik 100%.
 */
export function withHoneypotPayload<T extends object>(
  payload: T,
  honeypotValue: string,
): T | (T & { website_url: string }) {
  if (!honeypotValue || honeypotValue.trim().length === 0) {
    return payload;
  }
  return { ...payload, website_url: honeypotValue };
}
