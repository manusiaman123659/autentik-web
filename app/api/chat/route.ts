import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { randomUUID } from "crypto";
import { chatSchema } from "@/lib/validations/chatSchema";
import { askCustomerAssistant, CUSTOMER_FALLBACK_REPLY } from "@/lib/ai/customer-assistant";
import { askAdminAssistant } from "@/lib/ai/admin-assistant";
import { getAdminUser } from "@/lib/admin";
import { createClient } from "@/utils/supabase/server";
import { LimitedJsonBodyError, readJsonBodyWithLimit } from "@/lib/limited-json-body";
import { checkPublicRateLimit, isHoneypotTriggered } from "@/lib/anti-spam";

export const runtime = "nodejs";
export const maxDuration = 30;

const SESSION_COOKIE = "autentik-chat-session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 hari
const RATE_LIMIT_WINDOW_MINUTES = 60;
const RATE_LIMIT_MAX_MESSAGES = 15;
const MAX_BODY_BYTES = 16 * 1024;

export async function POST(request: NextRequest) {
  try {
    const body = await readJsonBodyWithLimit(request, MAX_BODY_BYTES);

    // Jangan panggil Gemini API jika bot mengisi field honeypot.
    if (isHoneypotTriggered(body)) {
      return NextResponse.json({
        success: true,
        reply: CUSTOMER_FALLBACK_REPLY,
        limited: false,
      });
    }

    const parsed = chatSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message: "Data tidak valid",
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 },
      );
    }

    const { message, mode, history } = parsed.data;

    // Verifikasi sesi & RBAC server-side untuk mode admin (fail-closed: tolak 403).
    const verifiedAdmin = mode === "admin" ? await getAdminUser() : null;
    if (mode === "admin" && !verifiedAdmin) {
      return NextResponse.json(
        {
          success: false,
          message: "Akses ditolak. Mode admin memerlukan sesi staf yang terverifikasi.",
        },
        {
          status: 403,
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    }

    if (verifiedAdmin && mode === "admin") {
      // ── CABANG 1: AI AGENT ADMIN (terverifikasi sesi & RBAC) ──────────────
      const adminLimit = await checkPublicRateLimit(request, {
        namespace: `chat:admin:${verifiedAdmin.id}`,
        ipLimit: 25,
        ipWindowMs: 60_000,
        globalLimit: 200,
        globalWindowMs: 60_000,
      });
      if (!adminLimit.allowed) {
        return NextResponse.json(
          {
            success: false,
            message: "Terlalu banyak permintaan dalam 1 menit. Silakan tunggu sebentar.",
          },
          {
            status: 429,
            headers: {
              "Retry-After": String(adminLimit.retryAfterSeconds),
              "Cache-Control": "private, no-store",
            },
          },
        );
      }

      const reply = await askAdminAssistant(verifiedAdmin, message, history ?? []);
      return NextResponse.json(
        {
          success: true,
          reply,
          limited: false,
        },
        {
          headers: { "Cache-Control": "private, no-store" },
        },
      );
    } else {
      // ── CABANG 2: AI CHATBOT CUSTOMER (Publik / Pusat Bantuan) ────────────
      // Isolasi total: tidak pernah membaca data internal Supabase.
      const minuteLimit = await checkPublicRateLimit(request, {
        namespace: "chat:minute",
        ipLimit: 6,
        ipWindowMs: 60_000,
        globalLimit: 120,
        globalWindowMs: 60_000,
      });
      if (!minuteLimit.allowed) {
        return NextResponse.json(
          { success: false, message: "Terlalu banyak permintaan. Silakan coba lagi beberapa saat." },
          {
            status: 429,
            headers: { "Retry-After": String(minuteLimit.retryAfterSeconds) },
          },
        );
      }

      const hourLimit = await checkPublicRateLimit(request, {
        namespace: "chat:hour",
        ipLimit: 20,
        ipWindowMs: 60 * 60_000,
        globalLimit: 600,
        globalWindowMs: 60 * 60_000,
      });
      if (!hourLimit.allowed) {
        return NextResponse.json(
          { success: false, message: "Terlalu banyak permintaan. Silakan coba lagi beberapa saat." },
          {
            status: 429,
            headers: { "Retry-After": String(hourLimit.retryAfterSeconds) },
          },
        );
      }

      const cookieStore = await cookies();
      const sessionId = cookieStore.get(SESSION_COOKIE)?.value ?? randomUUID();

      const supabase = createClient(cookieStore);
      let tracking;
      try {
        tracking = await supabase.rpc("track_chat_message", {
          p_session_id: sessionId,
          p_window_minutes: RATE_LIMIT_WINDOW_MINUTES,
          p_max: RATE_LIMIT_MAX_MESSAGES,
        });
      } catch {
        console.error("[api/chat] chat.limiter_unavailable", { code: "request_failed" });
        return NextResponse.json(
          { success: false, message: "Layanan bantuan sementara tidak tersedia. Silakan coba lagi nanti." },
          { status: 503 },
        );
      }
      const { data: allowed, error } = tracking;

      if (error) {
        console.error("[api/chat] chat.limiter_unavailable", {
          code: /^[A-Z0-9]{5,8}$/.test(error.code ?? "") ? error.code : "unknown",
        });
        return NextResponse.json(
          { success: false, message: "Layanan bantuan sementara tidak tersedia. Silakan coba lagi nanti." },
          { status: 503 },
        );
      }

      if (allowed !== true && allowed !== false) {
        console.error("[api/chat] chat.limiter_unavailable", { code: "invalid_response" });
        return NextResponse.json(
          { success: false, message: "Layanan bantuan sementara tidak tersedia. Silakan coba lagi nanti." },
          { status: 503 },
        );
      }

      const limited = allowed === false;

      const reply = limited
        ? "Anda sudah mencapai batas pertanyaan untuk sesi ini. Silakan lanjutkan percakapan dengan tim kami melalui WhatsApp."
        : await askCustomerAssistant(message);

      const response = NextResponse.json({
        success: true,
        reply,
        limited,
      });

      response.cookies.set(SESSION_COOKIE, sessionId, {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: SESSION_MAX_AGE_SECONDS,
        path: "/",
      });

      return response;
    }
  } catch (error) {
    if (error instanceof LimitedJsonBodyError) {
      return NextResponse.json(
        {
          success: false,
          message:
            error.reason === "too_large"
              ? "Permintaan terlalu besar."
              : "Format JSON tidak valid.",
        },
        { status: error.reason === "too_large" ? 413 : 400 },
      );
    }
    console.error("[api/chat] chat.unexpected_error");
    return NextResponse.json(
      { success: false, message: "Terjadi kesalahan server" },
      { status: 500 },
    );
  }
}
