import type { Metadata } from "next";
import { localizeHref, type PublicLocale } from "@/i18n/locales";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { Clock } from "lucide-react";
import OrderConfirmationClient from "@/components/orders/OrderConfirmationClient";
import { getWhatsAppContact, getOwnedLegacyTransferBankAccount } from "@/lib/public-data";
import { createClient } from "@/utils/supabase/server";
import { checkRateLimit } from "@/lib/rate-limit";
import { getSafeMidtransRedirectUrl } from "@/lib/payments/midtransInitialization";
import { getOwnedOrderTrackingUrl } from "@/lib/shipping/tracking-data";
import { isAbandonedSnapExpired } from "@/lib/payments/orderExpirySweeper";
import { reconcileSingleOrderIfNeeded } from "@/lib/payments/orderExpiryRunner";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ code: string; locale: PublicLocale }>;
  searchParams: Promise<{ payment?: string | string[] }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  return {
    title: `Pesanan ${code} | PT Autentik Karya Analitika`,
    description: "Detail status pesanan dan instruksi pembayaran.",
  };
}

async function maybeLazyExpirePendingOrder(rawOrder: {
  id: string;
  order_code: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  midtrans_order_id: string | null;
  midtrans_init_state: string;
  total: number;
  created_at: string;
  payment_expires_at: string | null;
}): Promise<boolean> {
  if (
    rawOrder.status !== "pending" ||
    rawOrder.payment_status !== "pending" ||
    rawOrder.payment_method !== "midtrans" ||
    rawOrder.midtrans_init_state !== "ready" ||
    rawOrder.midtrans_order_id !== rawOrder.order_code ||
    !isAbandonedSnapExpired(rawOrder, Date.now(), { bufferMs: 0 })
  ) {
    return false;
  }

  const outcome = await reconcileSingleOrderIfNeeded(
    {
      id: rawOrder.id,
      order_code: rawOrder.order_code,
      status: rawOrder.status,
      payment_status: rawOrder.payment_status,
      payment_method: rawOrder.payment_method,
      midtrans_order_id: rawOrder.midtrans_order_id,
      midtrans_init_state: rawOrder.midtrans_init_state,
      total: rawOrder.total,
      created_at: rawOrder.created_at,
      payment_expires_at: rawOrder.payment_expires_at,
      deleted_at: null,
    },
    { abandonedBufferMs: 0 },
  );

  return (
    outcome === "expired_and_restored" ||
    outcome === "abandoned_snap_expired" ||
    outcome === "recovered_paid"
  );
}

export default async function OrderConfirmationPage({ params, searchParams }: Props) {
  const [{ code, locale }, query] = await Promise.all([params, searchParams]);
  const paymentReturn = query.payment === "return";

  // --- Server-side auth check ---
  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    const orderPath = localizeHref(`/store/orders/${encodeURIComponent(code)}${paymentReturn ? "?payment=return" : ""}`, locale);
    redirect(localizeHref(`/auth/login?next=${encodeURIComponent(orderPath)}`, locale));
  }

  // --- Rate limit check (per IP, max 20 lookups/menit) ---
  const hdrs = await headers();
  const ip = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim()
    ?? hdrs.get("x-real-ip")
    ?? "unknown";
  const rl = checkRateLimit(`order-lookup:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center" style={{ backgroundColor: "var(--bg-primary)" }}>
        <div className="text-center space-y-3 max-w-sm">
          <div className="w-10 h-10 mx-auto rounded-full bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center">
            <Clock size={20} className="text-amber-600 dark:text-amber-400" />
          </div>
          <h3 className="text-sm font-bold" style={{ color: "var(--text-primary)" }}>
            Terlalu banyak permintaan
          </h3>
          <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
            Anda telah melakukan terlalu banyak pencarian pesanan. Silakan coba lagi beberapa saat.
          </p>
        </div>
      </div>
    );
  }

  const ppicContact = await getWhatsAppContact("aka_order_support");
  type RawOrder = {
    id: string;
    order_code: string;
    customer_name: string;
    status: string;
    payment_status: string;
    tracking_courier: string | null;
    tracking_number: string | null;
    payment_method: string | null;
    subtotal: number;
    shipping_cost: number;
    shipping_total_weight_g: number | null;
    shipping_zone_id: string | null;
    shipping_rate_id: string | null;
    total: number;
    paid_at: string | null;
    midtrans_redirect_url: string | null;
    midtrans_order_id: string | null;
    midtrans_init_state: string;
    payment_expires_at: string | null;
    cancelled_at: string | null;
    cancel_reason: string | null;
    created_at: string;
    order_items: {
      product_name: string;
      sku: string | null;
      unit_price: number;
      quantity: number;
      product_id: string | null;
      variant_label: string | null;
    }[];
  };

  const { data, error: orderError } = await supabase
    .from("orders")
    .select("id, order_code, customer_name, status, payment_status, tracking_courier, tracking_number, payment_method, subtotal, shipping_cost, shipping_total_weight_g, shipping_zone_id, shipping_rate_id, total, paid_at, midtrans_redirect_url, midtrans_order_id, midtrans_init_state, payment_expires_at, cancelled_at, cancel_reason, created_at, order_items(product_name, sku, unit_price, quantity, product_id, variant_label)")
    .eq("order_code", code)
    .eq("user_id", user.id)
    .is("deleted_at", null)
    .maybeSingle();
  let rawOrder = data as RawOrder | null;

  if (orderError || !rawOrder) notFound();

  if (await maybeLazyExpirePendingOrder(rawOrder)) {
    const { data: refreshed } = await supabase
      .from("orders")
      .select("status, payment_status, paid_at, cancelled_at, cancel_reason")
      .eq("id", rawOrder.id)
      .eq("user_id", user.id)
      .maybeSingle();
    if (refreshed) {
      rawOrder = {
        ...rawOrder,
        status: refreshed.status,
        payment_status: refreshed.payment_status,
        paid_at: refreshed.paid_at,
        cancelled_at: refreshed.cancelled_at,
        cancel_reason: refreshed.cancel_reason,
      };
    }
  }

  const trackingUrl = await getOwnedOrderTrackingUrl(code);

  const paymentFlow =
    rawOrder?.payment_method === "transfer"
      ? "manual_transfer"
      : rawOrder?.payment_method === "cod"
        ? "manual_cod"
        : "midtrans";
  const bankAccount = paymentFlow === "manual_transfer"
    ? await getOwnedLegacyTransferBankAccount(code)
    : null;
  const safeMidtransRedirectUrl = rawOrder.midtrans_init_state === "ready"
    && rawOrder.midtrans_order_id === rawOrder.order_code
    ? getSafeMidtransRedirectUrl(
        rawOrder.midtrans_redirect_url,
        process.env.MIDTRANS_IS_PRODUCTION === "true",
      )
    : null;
  const dbOrderSafe = {
    order_code: rawOrder.order_code,
    customer_name: rawOrder.customer_name,
    status: rawOrder.status,
    payment_status: rawOrder.payment_status,
    tracking_courier: rawOrder.tracking_courier,
    tracking_number: rawOrder.tracking_number,
    tracking_url: trackingUrl,
    payment_method: rawOrder.payment_method,
    subtotal: rawOrder.subtotal,
    shipping_cost: rawOrder.shipping_cost,
    shipping_total_weight_g: rawOrder.shipping_total_weight_g,
    shipping_zone_id: rawOrder.shipping_zone_id,
    shipping_rate_id: rawOrder.shipping_rate_id,
    total: rawOrder.total,
    paid_at: rawOrder.paid_at,
    midtrans_redirect_url: safeMidtransRedirectUrl,
    midtrans_order_id: rawOrder.midtrans_order_id,
    midtrans_init_state: rawOrder.midtrans_init_state,
    payment_expires_at: rawOrder.payment_expires_at,
    cancelled_at: rawOrder.cancelled_at,
    cancel_reason: rawOrder.cancel_reason,
    created_at: rawOrder.created_at,
    order_items: rawOrder.order_items,
  };

  return (
    <OrderConfirmationClient
      code={code}
      waNumber={ppicContact?.number ?? null}
      bankAccount={bankAccount}
      dbOrder={dbOrderSafe}
      paymentFlow={paymentFlow}
      paymentReturn={paymentReturn}
    />
  );
}
