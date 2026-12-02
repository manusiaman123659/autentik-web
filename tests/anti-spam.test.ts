import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { resetRateLimitStore } from "../lib/rate-limit";
import {
  checkPublicRateLimit,
  getClientIp,
  isHoneypotTriggered,
  withHoneypotPayload,
} from "../lib/anti-spam";

function mockHeaders(entries: Record<string, string>) {
  const lower = Object.fromEntries(
    Object.entries(entries).map(([k, v]) => [k.toLowerCase(), v]),
  );
  return {
    headers: {
      get(name: string): string | null {
        return lower[name.toLowerCase()] ?? null;
      },
    },
  };
}

describe("Anti-Spam & Per-IP Rate Limiter (lib/anti-spam)", () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it("mengekstrak IP pertama dari x-forwarded-for, fallback ke x-real-ip, dan menolak header berbahaya", () => {
    assert.equal(
      getClientIp(mockHeaders({ "x-forwarded-for": "203.0.113.10, 10.0.0.1" })),
      "203.0.113.10",
    );
    assert.equal(
      getClientIp(mockHeaders({ "x-real-ip": "2001:db8::1" })),
      "2001:db8::1",
    );
    assert.equal(
      getClientIp(mockHeaders({ "x-forwarded-for": "evil:key:injection\r\n" })),
      "unknown",
    );
    assert.equal(getClientIp(mockHeaders({})), "unknown");
  });

  it("mengisolasi rate limit per-IP sehingga 1 bot spam tidak memblokir pengunjung lain", async () => {
    const botReq = mockHeaders({ "x-forwarded-for": "203.0.113.99" });
    const realUserReq = mockHeaders({ "x-forwarded-for": "198.51.100.42" });

    for (let i = 0; i < 5; i++) {
      const res = await checkPublicRateLimit(botReq, {
        namespace: "contact",
        ipLimit: 5,
        ipWindowMs: 600_000,
        globalLimit: 300,
        globalWindowMs: 600_000,
      });
      assert.equal(res.allowed, true);
    }

    // Request ke-6 dari IP bot ditolak
    const blockedBot = await checkPublicRateLimit(botReq, {
      namespace: "contact",
      ipLimit: 5,
      ipWindowMs: 600_000,
      globalLimit: 300,
      globalWindowMs: 600_000,
    });
    assert.equal(blockedBot.allowed, false);
    assert.equal(blockedBot.retryAfterSeconds, 600);

    // Pengunjung asli dari IP berbeda tetap diizinkan (tidak ikut kena 429)
    const allowedHuman = await checkPublicRateLimit(realUserReq, {
      namespace: "contact",
      ipLimit: 5,
      ipWindowMs: 600_000,
      globalLimit: 300,
      globalWindowMs: 600_000,
    });
    assert.equal(allowedHuman.allowed, true);
  });

  it("mendeteksi honeypot terisi pada body request dan menjaga payload manusia tetap bersih", () => {
    assert.equal(isHoneypotTriggered({ fullName: "Budi", email: "budi@pt.co.id" }), false);
    assert.equal(
      isHoneypotTriggered({ fullName: "Budi", website_url: "   " }),
      false,
    );
    assert.equal(
      isHoneypotTriggered({ fullName: "SpamBot", website_url: "https://casino.example" }),
      true,
    );
    assert.equal(
      isHoneypotTriggered({ message: "Buy cheap links", website: "spam.biz" }),
      true,
    );

    // Payload manusia tidak ketambahan key ekstra saat honeypot kosong
    assert.deepEqual(
      withHoneypotPayload({ fullName: "Siti" }, ""),
      { fullName: "Siti" },
    );
    assert.deepEqual(
      withHoneypotPayload({ fullName: "Bot" }, "http://spam.test"),
      { fullName: "Bot", website_url: "http://spam.test" },
    );
  });
});
