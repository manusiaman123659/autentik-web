import { NextRequest, NextResponse } from "next/server";
import { checkPublicRateLimit } from "@/lib/anti-spam";
import { verifyCronBearerToken } from "@/lib/payments/orderExpirySweeper";
import { runProductionOrderExpirySweep } from "@/lib/payments/orderExpiryRunner";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Authorization",
};

function getConfiguredCronSecret(): string {
  return (
    process.env.CRON_SECRET?.trim() ||
    process.env.MIKA_INTEGRATION_SECRET?.trim() ||
    ""
  );
}

async function handleReconcileRequest(request: NextRequest) {
  const rateLimit = await checkPublicRateLimit(request, {
    namespace: "cron:reconcile-orders",
    ipLimit: 10,
    ipWindowMs: 60_000,
    globalLimit: 30,
    globalWindowMs: 60_000,
  });

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { success: false, message: "Terlalu banyak permintaan." },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  const secret = getConfiguredCronSecret();
  if (secret.length < 16) {
    return NextResponse.json(
      {
        success: false,
        message: "Endpoint rekonsiliasi belum dikonfigurasi pada server.",
      },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const authHeader = request.headers.get("authorization");
  if (!verifyCronBearerToken(authHeader, secret)) {
    return NextResponse.json(
      { success: false, message: "Tidak diizinkan." },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const summary = await runProductionOrderExpirySweep();
    return NextResponse.json(
      {
        success: true,
        message: "Rekonsiliasi pesanan belum dibayar selesai dijalankan.",
        summary,
      },
      { status: 200, headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        ts: new Date().toISOString(),
        event: "cron.reconcile_orders_failed",
        errorType: error instanceof Error ? error.name : "UnknownError",
      }),
    );
    return NextResponse.json(
      {
        success: false,
        message: "Gagal menjalankan rekonsiliasi pesanan.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: NextRequest) {
  return handleReconcileRequest(request);
}

export async function GET(request: NextRequest) {
  return handleReconcileRequest(request);
}
