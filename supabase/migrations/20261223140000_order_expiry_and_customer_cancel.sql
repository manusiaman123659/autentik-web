-- ==============================================================================
-- Migration: 20261223140000_order_expiry_and_customer_cancel.sql
-- Purpose:
--   1. Tambah kolom payment_expires_at, cancelled_at, stock_restored_at, snap_token
--      pada public.orders + indeks parsial untuk penyapuan pesanan pending.
--   2. Backfill stock_restored_at & cancelled_at untuk pesanan lama berstatus cancelled.
--   3. Perkuat restore_order_inventory_internal agar idempoten berbasis stock_restored_at
--      dan batasi eksekusinya hanya untuk service_role / fungsi internal.
--   4. DROP & recreate finalize_midtrans_initialization (tanpa overload) untuk menyimpan
--      payment_expires_at dan snap_token.
--   5. Perbarui handle_midtrans_notification & rbac_internal.cancel_order agar mencatat
--      cancelled_at.
--   6. Tambah RPC cancel_customer_pending_order (service_role only) untuk pembatalan
--      pesanan pending oleh pelanggan secara atomik dan idempoten.
-- ==============================================================================

-- 1. Kolom baru pada public.orders
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_expires_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS cancelled_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS stock_restored_at timestamp with time zone,
  ADD COLUMN IF NOT EXISTS snap_token text;

COMMENT ON COLUMN public.orders.payment_expires_at IS 'Batas waktu pembayaran Midtrans Snap (diselaraskan dengan expiry & page_expiry).';
COMMENT ON COLUMN public.orders.cancelled_at IS 'Waktu saat pesanan berubah menjadi cancelled.';
COMMENT ON COLUMN public.orders.stock_restored_at IS 'Penanda atomik bahwa stok item pesanan sudah dikembalikan (mencegah double restock).';
COMMENT ON COLUMN public.orders.snap_token IS 'Token Snap Midtrans opsional untuk kelanjutan pembayaran.';

-- 2. Backfill pesanan lama berstatus cancelled agar proteksi idempotensi konsisten
UPDATE public.orders
   SET stock_restored_at = COALESCE(stock_restored_at, updated_at, created_at),
       cancelled_at = COALESCE(cancelled_at, updated_at, created_at)
 WHERE status = 'cancelled'
   AND (stock_restored_at IS NULL OR cancelled_at IS NULL);

-- 3. Indeks parsial untuk query pesanan pending Midtrans yang kedaluwarsa
CREATE INDEX IF NOT EXISTS idx_orders_pending_midtrans_expiry
  ON public.orders (payment_expires_at, created_at)
  WHERE payment_method = 'midtrans'
    AND status = 'pending'
    AND payment_status = 'pending'
    AND deleted_at IS NULL;

-- 4. Perkuat restore_order_inventory_internal dengan guard atomik stock_restored_at
CREATE OR REPLACE FUNCTION public.restore_order_inventory_internal(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE
  v_item record;
  v_claimed uuid;
BEGIN
  UPDATE public.orders
     SET stock_restored_at = now()
   WHERE id = p_order_id
     AND stock_restored_at IS NULL
   RETURNING id INTO v_claimed;

  -- Idempoten: jika stok sudah pernah dikembalikan sebelumnya, tidak melakukan apa-apa
  IF v_claimed IS NULL THEN
    RETURN;
  END IF;

  FOR v_item IN
    SELECT id, product_id, variant_id, variant_label, quantity
      FROM public.order_items
     WHERE order_id = p_order_id
     ORDER BY product_id NULLS FIRST, variant_id NULLS FIRST, id
  LOOP
    IF v_item.product_id IS NULL THEN
      RAISE EXCEPTION 'Referensi produk pada item pesanan tidak tersedia.';
    END IF;

    IF v_item.variant_id IS NOT NULL THEN
      UPDATE public.product_variants
         SET stock = stock + v_item.quantity
       WHERE id = v_item.variant_id
         AND product_id = v_item.product_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referensi varian pada item pesanan tidak valid.';
      END IF;
    ELSIF v_item.variant_label IS NOT NULL THEN
      RAISE EXCEPTION 'Atribusi varian pada item pesanan tidak tersedia.';
    ELSE
      UPDATE public.products
         SET stock = stock + v_item.quantity
       WHERE id = v_item.product_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Referensi produk pada item pesanan tidak valid.';
      END IF;
    END IF;
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.restore_order_inventory_internal(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_order_inventory_internal(uuid) TO service_role;

-- 5. DROP signature lama finalize_midtrans_initialization lalu buat ulang tanpa overload
DROP FUNCTION IF EXISTS public.finalize_midtrans_initialization(text, uuid, uuid, text);

CREATE OR REPLACE FUNCTION public.finalize_midtrans_initialization(
  p_order_code text,
  p_user_id uuid,
  p_claim_id uuid,
  p_redirect_url text,
  p_payment_expires_at timestamp with time zone DEFAULT NULL,
  p_snap_token text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_url text := nullif(pg_catalog.btrim(p_redirect_url), '');
  v_token text := nullif(pg_catalog.btrim(p_snap_token), '');
BEGIN
  IF p_user_id IS NULL
     OR p_claim_id IS NULL
     OR p_order_code IS NULL
     OR pg_catalog.btrim(p_order_code) = ''
     OR v_url IS NULL
     OR pg_catalog.char_length(v_url) > 2048
     OR v_url !~ '^https://app([.]sandbox)?[.]midtrans[.]com/snap/'
     OR v_url ~ '[#[:cntrl:]]' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_token IS NOT NULL AND pg_catalog.char_length(v_token) > 256 THEN
    v_token := NULL;
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
   FOR UPDATE;

  IF NOT FOUND
     OR v_order.user_id IS DISTINCT FROM p_user_id THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_claim_id IS DISTINCT FROM p_claim_id THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'claim_mismatch');
  END IF;

  IF v_order.midtrans_init_state = 'ready'
     AND v_order.midtrans_order_id = v_order.order_code
     AND v_order.midtrans_redirect_url = v_url THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_finalized');
  END IF;

  IF v_order.deleted_at IS NOT NULL
     OR v_order.payment_method IS DISTINCT FROM 'midtrans'
     OR v_order.payment_status IS DISTINCT FROM 'pending'
     OR v_order.status IS DISTINCT FROM 'pending'
     OR v_order.midtrans_init_state NOT IN ('initializing', 'unknown')
     OR v_order.midtrans_order_id IS NOT NULL
     OR v_order.midtrans_redirect_url IS NOT NULL THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'ineligible');
  END IF;

  UPDATE public.orders
     SET midtrans_order_id = v_order.order_code,
         midtrans_redirect_url = v_url,
         payment_expires_at = COALESCE(p_payment_expires_at, payment_expires_at),
         snap_token = COALESCE(v_token, snap_token),
         midtrans_init_state = 'ready',
         midtrans_init_reason = NULL
   WHERE id = v_order.id;

  RETURN pg_catalog.jsonb_build_object('outcome', 'finalized');
END;
$$;

REVOKE ALL ON FUNCTION public.finalize_midtrans_initialization(text, uuid, uuid, text, timestamp with time zone, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_midtrans_initialization(text, uuid, uuid, text, timestamp with time zone, text) TO service_role;

-- 6. Perbarui handle_midtrans_notification agar mencatat cancelled_at
CREATE OR REPLACE FUNCTION public.handle_midtrans_notification(
  p_order_code text,
  p_midtrans_status text,
  p_payment_method text,
  p_paid_at timestamp with time zone,
  p_midtrans_payment_type text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_order record;
BEGIN
  SELECT id, status, payment_status, payment_method
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
     AND deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_order.payment_status IN ('paid', 'refunded') THEN
    RETURN true;
  END IF;

  IF p_midtrans_status IN ('capture', 'settlement') THEN
    UPDATE public.orders
       SET payment_status = 'paid',
           status = CASE
                      WHEN v_order.status = 'pending' THEN 'processing'
                      ELSE v_order.status
                    END,
           payment_method = COALESCE(p_payment_method, 'midtrans'),
           paid_at = p_paid_at,
           midtrans_payment_type = COALESCE(p_midtrans_payment_type, midtrans_payment_type),
           updated_at = now()
     WHERE id = v_order.id;
    RETURN true;
  END IF;

  IF p_midtrans_status IN ('deny', 'cancel', 'expire', 'failure') THEN
    -- Stored payment_method is authoritative. Legacy transfer/COD orders may
    -- carry Midtrans references and must never enter automatic stock release.
    IF v_order.payment_method <> 'midtrans'
       OR v_order.payment_method IS NULL THEN
      IF v_order.payment_status <> 'failed' THEN
        UPDATE public.orders
           SET payment_status = 'failed',
               updated_at = now()
         WHERE id = v_order.id;
      END IF;
      RETURN true;
    END IF;

    IF v_order.status IN ('shipped', 'completed') THEN
      RAISE EXCEPTION 'Kegagalan pembayaran Midtrans diterima untuk pesanan yang sudah masuk fulfillment terminal.'
        USING ERRCODE = '23514';
    END IF;

    IF v_order.status IN ('pending', 'processing') THEN
      PERFORM public.restore_order_inventory_internal(v_order.id);

      UPDATE public.orders
         SET payment_status = 'failed',
             status = 'cancelled',
             cancelled_at = COALESCE(cancelled_at, now()),
             updated_at = now()
       WHERE id = v_order.id;
      RETURN true;
    END IF;

    IF v_order.status = 'cancelled' THEN
      IF v_order.payment_status <> 'failed' OR v_order.status = 'cancelled' THEN
        UPDATE public.orders
           SET payment_status = 'failed',
               cancelled_at = COALESCE(cancelled_at, now()),
               updated_at = now()
         WHERE id = v_order.id
           AND (payment_status <> 'failed' OR cancelled_at IS NULL);
      END IF;
      RETURN true;
    END IF;

    RAISE EXCEPTION 'Status fulfillment pesanan tidak valid untuk kegagalan pembayaran Midtrans.'
      USING ERRCODE = '23514';
  END IF;

  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION public.handle_midtrans_notification(text, text, text, timestamp with time zone, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_midtrans_notification(text, text, text, timestamp with time zone, text) TO service_role;

-- 7. Perbarui rbac_internal.cancel_order agar mencatat cancelled_at
CREATE OR REPLACE FUNCTION rbac_internal.cancel_order(
  p_order_id uuid,
  p_cancel_reason text DEFAULT NULL
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_order record;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Hanya staf yang dapat membatalkan pesanan.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'ID pesanan wajib diisi.';
  END IF;

  SELECT id, status
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
     AND deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan atau sudah diarsipkan.';
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN false;
  END IF;

  IF v_order.status NOT IN ('pending', 'processing') THEN
    RAISE EXCEPTION 'Pesanan dengan status saat ini tidak dapat dibatalkan.';
  END IF;

  PERFORM public.restore_order_inventory_internal(p_order_id);

  UPDATE public.orders
     SET status = 'cancelled',
         cancelled_at = COALESCE(cancelled_at, now()),
         cancel_reason = COALESCE(p_cancel_reason, cancel_reason),
         updated_at = now()
   WHERE id = p_order_id;

  RETURN true;
END;
$$;

-- 8. RPC baru: cancel_customer_pending_order (khusus dipanggil server via service_role)
CREATE OR REPLACE FUNCTION public.cancel_customer_pending_order(
  p_order_code text,
  p_user_id uuid,
  p_cancel_reason text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_reason text := NULLIF(pg_catalog.btrim(p_cancel_reason), '');
BEGIN
  IF p_user_id IS NULL
     OR p_order_code IS NULL
     OR pg_catalog.btrim(p_order_code) = '' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'not_found');
  END IF;

  IF v_reason IS NOT NULL AND pg_catalog.char_length(v_reason) > 300 THEN
    v_reason := pg_catalog.left(v_reason, 300);
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
     AND user_id = p_user_id
     AND deleted_at IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'not_found');
  END IF;

  IF v_order.payment_status IN ('paid', 'refunded') THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_paid');
  END IF;

  IF v_order.status = 'cancelled' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'already_cancelled');
  END IF;

  IF v_order.status <> 'pending' OR v_order.payment_status <> 'pending' THEN
    RETURN pg_catalog.jsonb_build_object('outcome', 'not_cancellable');
  END IF;

  PERFORM public.restore_order_inventory_internal(v_order.id);

  UPDATE public.orders
     SET status = 'cancelled',
         payment_status = 'failed',
         cancelled_at = COALESCE(cancelled_at, now()),
         cancel_reason = COALESCE(v_reason, cancel_reason, 'Dibatalkan oleh pembeli.'),
         updated_at = now()
   WHERE id = v_order.id;

  RETURN pg_catalog.jsonb_build_object('outcome', 'cancelled');
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_customer_pending_order(text, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_customer_pending_order(text, uuid, text) TO service_role;
