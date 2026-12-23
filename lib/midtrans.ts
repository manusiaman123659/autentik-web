import midtransClient from "midtrans-client";
import { getCanonicalOrigin } from "@/lib/auth-redirect";
import {
  getSafeMidtransRedirectUrl,
  MidtransCreatePreflightError,
  MidtransCreateResponseError,
} from "@/lib/payments/midtransInitialization";

const isProduction = process.env.MIDTRANS_IS_PRODUCTION === "true";
const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();
const clientKey = (process.env.NEXT_PUBLIC_MIDTRANS_CLIENT_KEY || "").trim();

const snap = new midtransClient.Snap({
  isProduction,
  serverKey,
  clientKey,
});

export interface MidtransConfigurationStatus {
  isProduction: boolean;
  hasServerKey: boolean;
  hasClientKey: boolean;
  isComplete: boolean;
}

export function getMidtransConfigurationStatus(): MidtransConfigurationStatus {
  const hasServerKey = serverKey.length > 0;
  const hasClientKey = clientKey.length > 0;
  return {
    isProduction,
    hasServerKey,
    hasClientKey,
    isComplete: hasServerKey && hasClientKey,
  };
}

export const MIDTRANS_PAYMENT_EXPIRY_MINUTES = 120;
const MIDTRANS_CANCEL_TIMEOUT_MS = 10_000;

/**
 * Format Date ke format waktu Midtrans Snap: "YYYY-MM-DD HH:mm:ss +0700" (WIB).
 */
export function formatMidtransStartTime(date: Date): string {
  const wib = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  const yyyy = wib.getUTCFullYear();
  const mm = pad(wib.getUTCMonth() + 1);
  const dd = pad(wib.getUTCDate());
  const hh = pad(wib.getUTCHours());
  const mi = pad(wib.getUTCMinutes());
  const ss = pad(wib.getUTCSeconds());
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss} +0700`;
}

export interface MidtransTransactionParams {
  orderCode: string;
  amount: number;
  customerEmail: string;
  customerName: string;
  customerPhone?: string;
}

export interface MidtransTransactionResult {
  redirect_url: string;
  token: string | null;
  expires_at: string;
}

export async function createMidtransTransaction(
  params: MidtransTransactionParams,
): Promise<MidtransTransactionResult> {
  if (!getMidtransConfigurationStatus().isComplete) {
    throw new MidtransCreatePreflightError("Konfigurasi Midtrans belum lengkap di environment server.");
  }
  let finishUrl: URL;
  try {
    finishUrl = new URL(
      `/store/orders/${encodeURIComponent(params.orderCode)}`,
      getCanonicalOrigin(),
    );
  } catch {
    throw new MidtransCreatePreflightError("Origin callback pembayaran tidak valid.");
  }
  finishUrl.searchParams.set("payment", "return");

  const now = new Date();
  const expiresAt = new Date(
    now.getTime() + MIDTRANS_PAYMENT_EXPIRY_MINUTES * 60 * 1000,
  ).toISOString();

  const parameter = {
    transaction_details: {
      order_id: params.orderCode,
      gross_amount: params.amount,
    },
    customer_details: {
      first_name: params.customerName,
      email: params.customerEmail || undefined,
      phone: params.customerPhone || undefined,
    },
    expiry: {
      start_time: formatMidtransStartTime(now),
      unit: "minutes",
      duration: MIDTRANS_PAYMENT_EXPIRY_MINUTES,
    },
    page_expiry: {
      duration: MIDTRANS_PAYMENT_EXPIRY_MINUTES,
      unit: "minutes",
    },
    callbacks: {
      finish: finishUrl.toString(),
    },
  };

  const transaction = await snap.createTransaction(parameter);
  const redirectUrl = getSafeMidtransRedirectUrl(
    transaction.redirect_url,
    isProduction,
  );
  if (!redirectUrl) {
    throw new MidtransCreateResponseError("Midtrans tidak mengembalikan URL pembayaran yang valid.");
  }
  const token =
    typeof transaction.token === "string" && transaction.token.trim().length > 0
      ? transaction.token.trim()
      : null;

  return {
    redirect_url: redirectUrl,
    token,
    expires_at: expiresAt,
  };
}

export async function getMidtransStatus(orderId: string) {
  if (!serverKey) {
    throw new Error("MIDTRANS_SERVER_KEY belum dikonfigurasi di environment server.");
  }
  return snap.transaction.status(orderId);
}

export type MidtransCancelOutcome =
  | "cancelled"
  | "not_found"
  | "precondition_failed"
  | "transient_error";

/**
 * Memanggil Midtrans Cancel API (POST /v2/{order_id}/cancel) dengan timeout
 * terbatas (AbortController) dan klasifikasi hasil yang aman.
 */
export async function cancelMidtransTransaction(
  orderId: string,
): Promise<{ outcome: MidtransCancelOutcome; httpStatus: number | null }> {
  if (!serverKey) {
    return { outcome: "transient_error", httpStatus: null };
  }

  const baseUrl = isProduction
    ? "https://api.midtrans.com"
    : "https://api.sandbox.midtrans.com";
  const url = `${baseUrl}/v2/${encodeURIComponent(orderId)}/cancel`;
  const authToken = Buffer.from(`${serverKey}:`).toString("base64");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), MIDTRANS_CANCEL_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Basic ${authToken}`,
      },
      signal: controller.signal,
      cache: "no-store",
    });

    const httpStatus = response.status;
    let bodyStatusCode: number | null = null;
    try {
      const json = (await response.json()) as { status_code?: unknown };
      const parsed = Number(json?.status_code);
      if (Number.isFinite(parsed)) bodyStatusCode = parsed;
    } catch {
      // ignore non-JSON body
    }

    const effectiveStatus = bodyStatusCode ?? httpStatus;
    if (effectiveStatus === 200) {
      return { outcome: "cancelled", httpStatus: effectiveStatus };
    }
    if (effectiveStatus === 404) {
      return { outcome: "not_found", httpStatus: 404 };
    }
    if (effectiveStatus === 412) {
      return { outcome: "precondition_failed", httpStatus: 412 };
    }
    return { outcome: "transient_error", httpStatus: effectiveStatus };
  } catch {
    return { outcome: "transient_error", httpStatus: null };
  } finally {
    clearTimeout(timeout);
  }
}
