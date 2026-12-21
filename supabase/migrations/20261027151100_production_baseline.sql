-- Production schema baseline captured on 2026-10-27.
--
-- This schema-only snapshot mirrors the live project before migration history
-- was introduced. On the existing production project, record this one version
-- as applied with `supabase migration repair`; never execute the baseline there.
-- Fresh/local databases replay it normally before later forward migrations.

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE SCHEMA IF NOT EXISTS "rbac_internal";


ALTER SCHEMA "rbac_internal" OWNER TO "postgres";


CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";






CREATE OR REPLACE FUNCTION "public"."advance_order_tracking_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.tracking_courier IS DISTINCT FROM OLD.tracking_courier
    OR NEW.tracking_number IS DISTINCT FROM OLD.tracking_number
    OR NEW.status IS DISTINCT FROM OLD.status THEN
    NEW.updated_at := GREATEST(pg_catalog.clock_timestamp(), OLD.updated_at + interval '1 microsecond');
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."advance_order_tracking_version"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."advance_product_translation_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.version := 1;
  ELSE
    NEW.version := OLD.version + 1;
    NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := pg_catalog.clock_timestamp();
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."advance_product_translation_version"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."advance_staff_access_version"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role OR NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    NEW.updated_at := GREATEST(pg_catalog.clock_timestamp(),
      COALESCE(OLD.updated_at + interval '1 microsecond', pg_catalog.clock_timestamp()));
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."advance_staff_access_version"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_manage_cms_media"("p_path" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
  SELECT public.is_super_admin() OR
    (split_part(p_path, '/', 1) IN ('products', 'brochures', 'models', 'documents')
      AND public.has_cms_capability('operations')) OR
    (split_part(p_path, '/', 1) IN ('brands', 'team', 'grup_kami', 'partners', 'distribution', 'compro')
      AND public.has_cms_capability('content')) OR
    (p_path ~ '^portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]*[.](jpg|jpeg|png|webp)$'
      AND public.has_cms_capability('content'));
$_$;


ALTER FUNCTION "public"."can_manage_cms_media"("p_path" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('operations') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.cancel_order(p_order_id, p_cancel_reason);
END;
$$;


ALTER FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_claim_id uuid;
BEGIN
  IF p_user_id IS NULL
     OR p_order_code IS NULL
     OR btrim(p_order_code) = '' THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
   FOR UPDATE;

  IF NOT FOUND
     OR v_order.user_id IS DISTINCT FROM p_user_id
     OR v_order.deleted_at IS NOT NULL
     OR v_order.payment_method IS DISTINCT FROM 'midtrans'
     OR v_order.payment_status IS DISTINCT FROM 'pending'
     OR v_order.status IS DISTINCT FROM 'pending' THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_state = 'ready'
     AND v_order.midtrans_order_id = v_order.order_code
     AND v_order.midtrans_redirect_url IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'ready');
  END IF;

  IF v_order.midtrans_init_state = 'initializing' THEN
    RETURN jsonb_build_object('outcome', 'in_progress');
  END IF;

  IF v_order.midtrans_init_state <> 'idle'
     OR v_order.midtrans_init_claim_id IS NOT NULL
     OR v_order.midtrans_order_id IS NOT NULL
     OR v_order.midtrans_redirect_url IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'needs_review');
  END IF;

  v_claim_id := pg_catalog.gen_random_uuid();

  UPDATE public.orders
     SET midtrans_init_state = 'initializing',
         midtrans_init_claim_id = v_claim_id,
         midtrans_init_claimed_at = clock_timestamp(),
         midtrans_init_reason = NULL
   WHERE id = v_order.id;

  RETURN jsonb_build_object(
    'outcome', 'claimed',
    'claim_id', v_claim_id
  );
END;
$$;


ALTER FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF p_user_id IS NULL
     OR p_claim_id IS NULL
     OR p_order_code IS NULL
     OR btrim(p_order_code) = ''
     OR p_reason IS NULL
     OR p_reason NOT IN (
       'local_preflight', 'amount_invalid', 'provider_rejected'
     ) THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
   FOR UPDATE;

  IF NOT FOUND
     OR v_order.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_claim_id IS DISTINCT FROM p_claim_id THEN
    RETURN jsonb_build_object('outcome', 'claim_mismatch');
  END IF;

  IF v_order.midtrans_init_state = 'compensated'
     AND v_order.status = 'cancelled' THEN
    RETURN jsonb_build_object('outcome', 'already_released');
  END IF;

  IF v_order.deleted_at IS NOT NULL
     OR v_order.payment_method IS DISTINCT FROM 'midtrans'
     OR v_order.payment_status IS DISTINCT FROM 'pending'
     OR v_order.status IS DISTINCT FROM 'pending'
     OR v_order.midtrans_init_state IS DISTINCT FROM 'initializing'
     OR v_order.midtrans_order_id IS NOT NULL
     OR v_order.midtrans_redirect_url IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  PERFORM public.restore_order_inventory_internal(v_order.id);

  UPDATE public.orders
     SET status = 'cancelled',
         payment_status = 'failed',
         midtrans_init_state = 'compensated',
         midtrans_init_reason = p_reason,
         cancel_reason = 'Inisialisasi pembayaran gagal'
   WHERE id = v_order.id;

  RETURN jsonb_build_object('outcome', 'released');
END;
$$;


ALTER FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text" DEFAULT NULL::"text", "p_customer_phone" "text" DEFAULT NULL::"text", "p_shipping_address" "jsonb" DEFAULT '{}'::"jsonb", "p_notes" "text" DEFAULT NULL::"text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_item                  jsonb;
  v_product_id            text;
  v_qty_text              text;
  v_qty                   integer;
  v_order_id              uuid;
  v_order_code            text;
  v_code                  text;
  v_subtotal              numeric(14,2) := 0;
  v_shipping_cost         numeric(14,2);
  v_total                 numeric(14,2);
  v_shipping_total_weight bigint;
  v_shipping_zone_id      uuid;
  v_shipping_rate_id      uuid;
  v_quote                 jsonb;
  v_prod                  record;
  v_user_id               uuid := auth.uid();
  v_variant_id_text       text;
  v_variant_id            uuid;
  v_variant               record;
  v_variant_label         text;
  v_has_active_variants   boolean;
  v_effective_price       numeric(14,2);
  v_checkout_item         record;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk membuat pesanan.'
      USING ERRCODE = '42501';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang tidak boleh kosong.';
  END IF;
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'Terlalu banyak item dalam satu checkout.';
  END IF;
  IF p_customer_name IS NULL OR btrim(p_customer_name) = '' THEN
    RAISE EXCEPTION 'Nama pembeli wajib diisi.';
  END IF;

  DROP TABLE IF EXISTS tmp_requested_items;
  CREATE TEMPORARY TABLE tmp_requested_items (
    product_id text NOT NULL,
    quantity   integer NOT NULL,
    variant_id uuid
  ) ON COMMIT DROP;

  DROP TABLE IF EXISTS tmp_checkout_items;
  CREATE TEMPORARY TABLE tmp_checkout_items (
    product_id    text,
    product_name  text,
    sku           text,
    unit_price    numeric(14,2),
    quantity      integer,
    weight_grams  integer,
    variant_id    uuid,
    variant_label text
  ) ON COMMIT DROP;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Salah satu item keranjang tidak valid.';
    END IF;

    v_product_id      := btrim(coalesce(v_item ->> 'product_id', ''));
    v_qty_text        := btrim(coalesce(v_item ->> 'quantity', ''));
    v_variant_id_text := nullif(btrim(v_item ->> 'variant_id'), '');
    v_variant_id      := NULL;

    IF v_product_id = '' THEN
      RAISE EXCEPTION 'Salah satu item tidak valid (ID produk kosong).';
    END IF;
    IF v_qty_text !~ '^[1-9][0-9]{0,2}$' THEN
      RAISE EXCEPTION 'Jumlah pesanan tidak valid.';
    END IF;
    v_qty := v_qty_text::integer;

    IF v_variant_id_text IS NOT NULL THEN
      IF v_variant_id_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Format variant_id tidak valid.';
      END IF;
      v_variant_id := v_variant_id_text::uuid;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM tmp_requested_items r
      WHERE r.product_id = v_product_id
        AND r.variant_id IS NOT DISTINCT FROM v_variant_id
    ) THEN
      RAISE EXCEPTION 'Item keranjang duplikat. Perbarui jumlah pada satu baris item.';
    END IF;

    INSERT INTO tmp_requested_items (product_id, quantity, variant_id)
    VALUES (v_product_id, v_qty, v_variant_id);
  END LOOP;

  -- Lock and validate every purchasable row before resolving shipping.
  FOR v_checkout_item IN SELECT * FROM tmp_requested_items
  LOOP
    v_variant       := NULL;
    v_variant_label := NULL;

    SELECT id, name, sku, price, weight_grams, stock, product_type, min_purchase_qty,
           is_active, is_store_visible, fulfillment_type
      INTO v_prod
      FROM public.products
     WHERE id = v_checkout_item.product_id
       AND deleted_at IS NULL
     FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Produk tidak ditemukan untuk salah satu item keranjang.';
    END IF;
    IF v_prod.is_active <> true OR v_prod.product_type <> 'sparepart' OR v_prod.is_store_visible <> true THEN
      RAISE EXCEPTION 'Produk "%" tidak dapat dibeli di halaman Store.', v_prod.name;
    END IF;
    IF v_prod.fulfillment_type <> 'ready_stock' THEN
      RAISE EXCEPTION 'Produk "%" tidak dapat dibeli langsung. Silakan ajukan kebutuhan atau hubungi tim kami.', v_prod.name;
    END IF;
    IF v_prod.price IS NULL THEN
      RAISE EXCEPTION 'Produk "%" belum memiliki harga jual.', v_prod.name;
    END IF;
    IF v_prod.weight_grams IS NULL OR v_prod.weight_grams <= 0 THEN
      RAISE EXCEPTION 'Ongkir untuk alamat atau pesanan ini perlu dikonfirmasi.'
        USING ERRCODE = 'P0001';
    END IF;

    SELECT EXISTS (
      SELECT 1
      FROM public.product_variants
      WHERE product_id = v_checkout_item.product_id
        AND is_active = true
        AND deleted_at IS NULL
    ) INTO v_has_active_variants;

    IF v_has_active_variants AND v_checkout_item.variant_id IS NULL THEN
      RAISE EXCEPTION 'Produk "%" memerlukan pemilihan varian.', v_prod.name;
    END IF;

    IF v_checkout_item.variant_id IS NOT NULL THEN
      SELECT id, label, stock, price_override
        INTO v_variant
        FROM public.product_variants
       WHERE id = v_checkout_item.variant_id
         AND product_id = v_checkout_item.product_id
         AND is_active = true
         AND deleted_at IS NULL
       FOR UPDATE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Varian tidak ditemukan atau tidak sesuai untuk produk "%".', v_prod.name;
      END IF;
      IF v_variant.stock < v_checkout_item.quantity THEN
        RAISE EXCEPTION 'Stok varian "% — %" tidak mencukupi (tersedia %, diminta %).',
          v_prod.name, v_variant.label, v_variant.stock, v_checkout_item.quantity;
      END IF;

      v_effective_price := coalesce(v_variant.price_override, v_prod.price);
      v_variant_label   := v_variant.label;
    ELSE
      IF v_prod.stock < v_checkout_item.quantity THEN
        RAISE EXCEPTION 'Stok "%" tidak mencukupi (tersedia %, diminta %).',
          v_prod.name, v_prod.stock, v_checkout_item.quantity;
      END IF;
      v_effective_price := v_prod.price;
    END IF;

    IF v_checkout_item.quantity < v_prod.min_purchase_qty THEN
      RAISE EXCEPTION 'product_minimum_purchase_not_met'
        USING ERRCODE = 'P1064';
    END IF;

    v_subtotal := v_subtotal + (v_effective_price * v_checkout_item.quantity);

    INSERT INTO tmp_checkout_items (
      product_id, product_name, sku, unit_price, quantity,
      weight_grams, variant_id, variant_label
    ) VALUES (
      v_prod.id, v_prod.name, v_prod.sku, v_effective_price,
      v_checkout_item.quantity, v_prod.weight_grams,
      v_checkout_item.variant_id, v_variant_label
    );
  END LOOP;

  v_quote := public.resolve_shipping_quote(p_items, p_shipping_address);
  IF v_quote ->> 'status' <> 'QUOTED'
     OR coalesce((v_quote ->> 'cost')::numeric, 0) <= 0 THEN
    RAISE EXCEPTION 'Ongkir untuk alamat atau pesanan ini perlu dikonfirmasi.'
      USING ERRCODE = 'P0001';
  END IF;

  v_shipping_cost         := (v_quote ->> 'cost')::numeric(14,2);
  v_shipping_total_weight := (v_quote ->> 'totalWeightG')::bigint;
  v_shipping_zone_id      := (v_quote ->> 'zoneId')::uuid;
  v_shipping_rate_id      := (v_quote ->> 'rateId')::uuid;
  v_total                 := v_subtotal + v_shipping_cost;

  -- Stock changes happen only after shipping is valid.
  FOR v_checkout_item IN SELECT * FROM tmp_checkout_items
  LOOP
    IF v_checkout_item.variant_id IS NOT NULL THEN
      UPDATE public.product_variants
         SET stock = stock - v_checkout_item.quantity
       WHERE id = v_checkout_item.variant_id
         AND stock >= v_checkout_item.quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Stok varian berubah saat checkout. Silakan coba lagi.';
      END IF;
    ELSE
      UPDATE public.products
         SET stock = stock - v_checkout_item.quantity
       WHERE id = v_checkout_item.product_id
         AND stock >= v_checkout_item.quantity;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Stok produk berubah saat checkout. Silakan coba lagi.';
      END IF;
    END IF;
  END LOOP;

  LOOP
    v_code := 'ORD-' || to_char(now(), 'YYYYMMDD') || '-' ||
              lpad(floor(random() * 9000 + 1000)::text, 4, '0');
    BEGIN
      v_order_id := gen_random_uuid();
      INSERT INTO public.orders (
        id, order_code, customer_name, customer_email, customer_phone,
        shipping_address, subtotal, shipping_cost, total,
        shipping_total_weight_g, shipping_zone_id, shipping_rate_id,
        payment_method, payment_status, status, notes, created_by, user_id
      ) VALUES (
        v_order_id, v_code, p_customer_name, p_customer_email, p_customer_phone,
        p_shipping_address, v_subtotal, v_shipping_cost, v_total,
        v_shipping_total_weight, v_shipping_zone_id, v_shipping_rate_id,
        'midtrans', 'pending', 'pending', p_notes, NULL, v_user_id
      );
      v_order_code := v_code;
      EXIT;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE;
    END;
  END LOOP;

  INSERT INTO public.order_items (
    order_id, product_id, product_name, sku, unit_price, quantity,
    weight_grams, variant_id, variant_label
  )
  SELECT
    v_order_id, product_id, product_name, sku, unit_price, quantity,
    weight_grams, variant_id, variant_label
  FROM tmp_checkout_items;

  DROP TABLE tmp_checkout_items;
  DROP TABLE tmp_requested_items;

  RETURN v_order_code;
END;
$_$;


ALTER FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text" DEFAULT NULL::"text", "p_customer_phone" "text" DEFAULT NULL::"text", "p_shipping_address" "jsonb" DEFAULT '{}'::"jsonb", "p_notes" "text" DEFAULT NULL::"text") RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_user_id uuid := auth.uid();
  v_item jsonb;
  v_items jsonb := '[]'::jsonb;
  v_product_id text;
  v_quantity_text text;
  v_variant_text text;
  v_variant_id uuid;
  v_payload jsonb;
  v_fingerprint text;
  v_existing record;
  v_order_code text;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk membuat pesanan.'
      USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Kunci checkout wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  IF p_items IS NULL
     OR pg_catalog.jsonb_typeof(p_items) <> 'array'
     OR pg_catalog.jsonb_array_length(p_items) NOT BETWEEN 1 AND 50 THEN
    RAISE EXCEPTION 'Keranjang tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_customer_name IS NULL OR pg_catalog.btrim(p_customer_name) = '' THEN
    RAISE EXCEPTION 'Nama pembeli wajib diisi.'
      USING ERRCODE = '22023';
  END IF;

  IF p_shipping_address IS NULL
     OR pg_catalog.jsonb_typeof(p_shipping_address) <> 'object' THEN
    RAISE EXCEPTION 'Alamat pengiriman tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  FOR v_item IN
    SELECT value FROM pg_catalog.jsonb_array_elements(p_items)
  LOOP
    IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Item keranjang tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    v_product_id := pg_catalog.btrim(COALESCE(v_item ->> 'product_id', ''));
    v_quantity_text := pg_catalog.btrim(COALESCE(v_item ->> 'quantity', ''));
    v_variant_text := NULLIF(pg_catalog.btrim(v_item ->> 'variant_id'), '');
    v_variant_id := NULL;

    IF v_product_id = ''
       OR v_quantity_text !~ '^[1-9][0-9]{0,2}$' THEN
      RAISE EXCEPTION 'Item keranjang tidak valid.'
        USING ERRCODE = '22023';
    END IF;

    IF v_variant_text IS NOT NULL THEN
      IF v_variant_text !~*
        '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      THEN
        RAISE EXCEPTION 'Varian tidak valid.'
          USING ERRCODE = '22023';
      END IF;
      v_variant_id := v_variant_text::uuid;
    END IF;

    IF EXISTS (
      SELECT 1
        FROM pg_catalog.jsonb_array_elements(v_items) AS existing(item)
       WHERE item ->> 'product_id' = v_product_id
         AND item ->> 'variant_id' IS NOT DISTINCT FROM v_variant_id::text
    ) THEN
      RAISE EXCEPTION 'Item keranjang duplikat.'
        USING ERRCODE = '22023';
    END IF;

    v_items := v_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object(
        'product_id', v_product_id,
        'quantity', v_quantity_text::integer,
        'variant_id', v_variant_id
      )
    );
  END LOOP;

  SELECT pg_catalog.jsonb_agg(
           item ORDER BY item ->> 'product_id', item ->> 'variant_id' NULLS FIRST
         )
    INTO v_items
    FROM pg_catalog.jsonb_array_elements(v_items) AS sorted(item);

  v_payload := pg_catalog.jsonb_build_object(
    'version', 1,
    'items', v_items,
    'customer_name', p_customer_name,
    'customer_email', COALESCE(p_customer_email, ''),
    'customer_phone', COALESCE(p_customer_phone, ''),
    'shipping_address', p_shipping_address,
    'notes', COALESCE(p_notes, '')
  );

  v_fingerprint := pg_catalog.encode(
    pg_catalog.sha256(pg_catalog.convert_to(v_payload::text, 'UTF8')),
    'hex'
  );

  -- Serialize all new checkout intents per customer so the database-side rate
  -- limit cannot be bypassed with many concurrent UUIDs.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('checkout-v2-user:' || v_user_id::text, 0)
  );

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'checkout-v2:' || v_user_id::text || ':' || p_idempotency_key::text,
      0
    )
  );

  SELECT id, order_code, checkout_request_fingerprint, deleted_at
    INTO v_existing
    FROM public.orders
   WHERE user_id = v_user_id
     AND checkout_idempotency_key = p_idempotency_key
   FOR UPDATE;

  IF FOUND THEN
    IF v_existing.deleted_at IS NOT NULL THEN
      RAISE EXCEPTION 'idempotency_order_archived'
        USING ERRCODE = 'P0025',
              DETAIL = v_existing.order_code;
    END IF;
    IF v_existing.checkout_request_fingerprint IS DISTINCT FROM v_fingerprint THEN
      RAISE EXCEPTION 'idempotency_conflict'
        USING ERRCODE = 'P0023';
    END IF;
    RETURN v_existing.order_code;
  END IF;

  IF (
    SELECT pg_catalog.count(*)
      FROM public.orders
     WHERE user_id = v_user_id
       AND checkout_idempotency_key IS NOT NULL
       AND created_at >= pg_catalog.now() - INTERVAL '10 minutes'
  ) >= 10 THEN
    RAISE EXCEPTION 'checkout_rate_limit_exceeded'
      USING ERRCODE = 'P0026';
  END IF;

  v_order_code := public.create_checkout_order(
    p_items => v_items,
    p_customer_name => p_customer_name,
    p_customer_email => p_customer_email,
    p_customer_phone => p_customer_phone,
    p_shipping_address => p_shipping_address,
    p_notes => p_notes
  );

  UPDATE public.orders
     SET checkout_idempotency_key = p_idempotency_key,
         checkout_request_fingerprint = v_fingerprint
   WHERE order_code = v_order_code
     AND user_id = v_user_id
     AND checkout_idempotency_key IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan checkout tidak dapat diverifikasi.'
      USING ERRCODE = 'P0024';
  END IF;

  RETURN v_order_code;
END;
$_$;


ALTER FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_order"("p_order_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_order record;
begin
  -- staf only (defense-in-depth; caller action sudah guard getAdminUser())
  if not public.is_staff() then
    raise exception 'Hanya staf yang dapat menghapus pesanan.';
  end if;

  if p_order_id is null then
    raise exception 'ID pesanan wajib diisi.';
  end if;

  -- kunci baris order -> serialisasi hapus bersamaan & baca status
  select id, status into v_order
    from public.orders
   where id = p_order_id
     for update;

  if not found then
    return false; -- no-op
  end if;

  -- guard: hanya cancelled (stok sudah dikembalikan oleh cancel_order)
  if v_order.status <> 'cancelled' then
    raise exception 'Hanya pesanan berstatus Dibatalkan yang dapat dihapus. Batalkan pesanan dulu agar stok dikembalikan.';
  end if;

  -- order_items ikut terhapus via on delete cascade (0002_store_orders.sql)
  delete from public.orders where id = p_order_id;

  return true;
end;
$$;


ALTER FUNCTION "public"."delete_order"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE v_parent public.products%ROWTYPE; v_row public.product_translations%ROWTYPE; v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid() AND is_active FOR SHARE;
  IF NOT FOUND OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  IF p_locale IS NULL OR p_locale NOT IN ('en','zh-CN') THEN
    RAISE EXCEPTION 'Bahasa tidak valid.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_parent FROM public.products WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produk tidak tersedia.' USING ERRCODE = 'P1063'; END IF;
  SELECT * INTO v_row FROM public.product_translations WHERE product_id = p_product_id AND locale = p_locale FOR UPDATE;
  IF NOT FOUND OR p_expected_translation_version IS DISTINCT FROM v_row.version OR p_expected_translation_id IS DISTINCT FROM v_row.id THEN
    RAISE EXCEPTION 'Terjemahan berubah.' USING ERRCODE = 'P1062'; END IF;
  DELETE FROM public.product_translations WHERE id = v_row.id;
  INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
  VALUES (auth.uid(), COALESCE(v_email, ''), 'product.translation_deleted', 'product_translation', v_row.id::text,
    pg_catalog.jsonb_build_object('product_id', p_product_id, 'locale', p_locale, 'version', v_row.version, 'source_revision', v_row.source_revision));
  RETURN pg_catalog.jsonb_build_object('product_id', p_product_id, 'slug', v_parent.slug,
    'product_type', v_parent.product_type, 'locale', p_locale, 'version', v_row.version);
END;
$$;


ALTER FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."enforce_order_status_transition"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Status pesanan yang sudah diarsipkan tidak dapat diubah.'
      USING ERRCODE = '23514';
  END IF;

  IF NOT (
    (OLD.status = 'pending' AND NEW.status IN ('processing', 'cancelled'))
    OR (OLD.status = 'processing' AND NEW.status IN ('shipped', 'cancelled'))
    OR (OLD.status = 'shipped' AND NEW.status = 'completed')
  ) THEN
    RAISE EXCEPTION 'Transisi status pesanan tidak diizinkan: % ke %.', OLD.status, NEW.status
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."enforce_order_status_transition"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb" DEFAULT '{}'::"jsonb") RETURNS numeric
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_quote jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk menghitung ongkir.'
      USING ERRCODE = '42501';
  END IF;

  v_quote := public.resolve_shipping_quote(p_items, p_shipping_address);
  IF v_quote ->> 'status' <> 'QUOTED'
     OR coalesce((v_quote ->> 'cost')::numeric, 0) <= 0 THEN
    RAISE EXCEPTION 'Ongkir untuk alamat atau pesanan ini perlu dikonfirmasi.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN (v_quote ->> 'cost')::numeric;
END;
$$;


ALTER FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_url text := nullif(btrim(p_redirect_url), '');
BEGIN
  IF p_user_id IS NULL
     OR p_claim_id IS NULL
     OR p_order_code IS NULL
     OR btrim(p_order_code) = ''
     OR v_url IS NULL
     OR char_length(v_url) > 2048
     OR v_url !~ '^https://app([.]sandbox)?[.]midtrans[.]com/snap/'
     OR v_url ~ '[#[:cntrl:]]' THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
   FOR UPDATE;

  IF NOT FOUND
     OR v_order.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_claim_id IS DISTINCT FROM p_claim_id THEN
    RETURN jsonb_build_object('outcome', 'claim_mismatch');
  END IF;

  IF v_order.midtrans_init_state = 'ready'
     AND v_order.midtrans_order_id = v_order.order_code
     AND v_order.midtrans_redirect_url = v_url THEN
    RETURN jsonb_build_object('outcome', 'already_finalized');
  END IF;

  IF v_order.deleted_at IS NOT NULL
     OR v_order.payment_method IS DISTINCT FROM 'midtrans'
     OR v_order.payment_status IS DISTINCT FROM 'pending'
     OR v_order.status IS DISTINCT FROM 'pending'
     OR v_order.midtrans_init_state NOT IN ('initializing', 'unknown')
     OR v_order.midtrans_order_id IS NOT NULL
     OR v_order.midtrans_redirect_url IS NOT NULL THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  UPDATE public.orders
     SET midtrans_order_id = v_order.order_code,
         midtrans_redirect_url = v_url,
         midtrans_init_state = 'ready',
         midtrans_init_reason = NULL
   WHERE id = v_order.id;

  RETURN jsonb_build_object('outcome', 'finalized');
END;
$$;


ALTER FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_order_couriers"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE v_couriers jsonb;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  SELECT value -> 'couriers' INTO v_couriers FROM public.site_settings WHERE key = 'store';
  IF jsonb_typeof(v_couriers) IS DISTINCT FROM 'array' THEN RETURN '[]'::jsonb; END IF;
  RETURN COALESCE((SELECT jsonb_agg(courier ORDER BY first_position) FROM (
    SELECT btrim(item #>> '{}') AS courier, min(position) AS first_position
    FROM jsonb_array_elements(v_couriers) WITH ORDINALITY AS entries(item, position)
    WHERE jsonb_typeof(item) = 'string'
      AND char_length(item #>> '{}') BETWEEN 1 AND 80
      AND btrim(item #>> '{}') <> ''
      AND (item #>> '{}') !~ '[[:cntrl:]<>]'
      AND (item #>> '{}') !~ U&'[\0080-\009F]'
      AND (item #>> '{}') !~* '([a-z][a-z0-9+.-]*:|www[.]|//|&(lt|gt);)'
    GROUP BY btrim(item #>> '{}')
  ) choices), '[]'::jsonb);
END;
$$;


ALTER FUNCTION "public"."get_order_couriers"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_shipping_admin_enabled"() RETURNS boolean
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('shipping') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((SELECT (value ->> 'enableShipping')::boolean FROM public.site_settings WHERE key = 'store'), false);
END;
$$;


ALTER FUNCTION "public"."get_shipping_admin_enabled"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_quote jsonb;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autentikasi diperlukan untuk menghitung ongkir.'
      USING ERRCODE = '42501';
  END IF;

  v_quote := public.resolve_shipping_quote(p_items, p_shipping_address);

  IF v_quote ->> 'status' = 'QUOTED'
     AND coalesce((v_quote ->> 'cost')::numeric, 0) > 0 THEN
    RETURN (v_quote - 'reasonCode') || jsonb_build_object('message', NULL);
  END IF;

  RETURN jsonb_build_object(
    'status', coalesce(v_quote ->> 'status', 'CONFIGURATION_ERROR'),
    'cost', NULL,
    'totalWeightG', NULL,
    'zoneId', NULL,
    'rateId', NULL,
    'message', 'Ongkir untuk alamat atau pesanan ini perlu dikonfirmasi.'
  );
END;
$$;


ALTER FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
             updated_at = now()
       WHERE id = v_order.id;
      RETURN true;
    END IF;

    IF v_order.status = 'cancelled' THEN
      IF v_order.payment_status <> 'failed' THEN
        UPDATE public.orders
           SET payment_status = 'failed',
               updated_at = now()
         WHERE id = v_order.id;
      END IF;
      RETURN true;
    END IF;

    RAISE EXCEPTION 'Status fulfillment pesanan tidak valid untuk kegagalan pembayaran Midtrans.'
      USING ERRCODE = '23514';
  END IF;

  RETURN false;
END;
$$;


ALTER FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role)
  VALUES (new.id, new.email, COALESCE(new.raw_user_meta_data ->> 'full_name', ''), 'customer')
  ON CONFLICT (id) DO UPDATE SET email = excluded.email;
  RETURN new;
END;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."has_cms_capability"("p_capability" "text") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active
      AND CASE p_capability
        WHEN 'cms' THEN p.role IN ('super_admin', 'admin', 'staff', 'editor')
        WHEN 'operations' THEN p.role IN ('super_admin', 'admin', 'staff')
        WHEN 'content' THEN p.role IN ('super_admin', 'admin', 'editor')
        WHEN 'shipping' THEN p.role IN ('super_admin', 'admin')
        WHEN 'audit' THEN p.role IN ('super_admin', 'admin')
        WHEN 'sensitive' THEN p.role = 'super_admin'
        WHEN 'users' THEN p.role = 'super_admin'
        ELSE false
      END
  );
$$;


ALTER FUNCTION "public"."has_cms_capability"("p_capability" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT public.has_cms_capability('shipping');
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_staff"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT public.has_cms_capability('cms');
$$;


ALTER FUNCTION "public"."is_staff"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_super_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
  SELECT public.has_cms_capability('sensitive');
$$;


ALTER FUNCTION "public"."is_super_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."lookup_staff_candidate"("p_email" "text") RETURNS TABLE("id" "uuid", "full_name" "text", "email" "text", "role" "text", "is_active" boolean, "updated_at" timestamp with time zone)
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  IF p_email IS NULL OR length(btrim(p_email)) NOT BETWEEN 3 AND 254 THEN
    RAISE EXCEPTION 'Email tidak valid.' USING ERRCODE = '22023';
  END IF;
  RETURN QUERY SELECT p.id, p.full_name, u.email::text, p.role, p.is_active, p.updated_at
    FROM auth.users u JOIN public.profiles p ON p.id = u.id
    WHERE lower(u.email) = lower(btrim(p_email)) AND p.role = 'customer' AND p.is_active
      AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until <= pg_catalog.clock_timestamp())
    ORDER BY p.id LIMIT 2;
END;
$$;


ALTER FUNCTION "public"."lookup_staff_candidate"("p_email" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_after public.profiles%ROWTYPE;
  v_active_super_count bigint;
BEGIN
  -- Cheap precheck prevents unauthorized callers from contending on the lock.
  IF v_actor_id IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  IF p_target_user_id IS NULL OR p_role IS NULL
    OR p_role NOT IN ('super_admin','admin','staff','editor')
    OR p_is_active IS NULL OR p_expected_updated_at IS NULL
    OR length(COALESCE(p_reason,'')) > 500 THEN
    RAISE EXCEPTION 'Data akses staf tidak valid.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('aka-staff-access-v1', 0));
  PERFORM p.id FROM public.profiles p WHERE p.id IN (v_actor_id, p_target_user_id)
    ORDER BY p.id FOR UPDATE;
  SELECT * INTO v_actor FROM public.profiles WHERE id = v_actor_id;
  IF NOT FOUND OR v_actor.role <> 'super_admin' OR NOT v_actor.is_active THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Akun tidak ditemukan.' USING ERRCODE = 'P0061'; END IF;
  IF v_target.role NOT IN ('super_admin','admin','staff','editor') THEN
    RAISE EXCEPTION 'Target bukan akun CMS.' USING ERRCODE = 'P0062';
  END IF;
  IF v_target.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Data akses sudah berubah. Muat ulang daftar.' USING ERRCODE = 'P0063';
  END IF;
  IF v_target.role = p_role AND v_target.is_active = p_is_active THEN
    RETURN jsonb_build_object('changed',false,'id',v_target.id,'role',v_target.role,
      'is_active',v_target.is_active,'updated_at',v_target.updated_at);
  END IF;
  SELECT count(*) INTO v_active_super_count FROM public.profiles WHERE role = 'super_admin' AND is_active;
  IF v_target.role = 'super_admin' AND v_target.is_active
    AND (p_role <> 'super_admin' OR NOT p_is_active) AND v_active_super_count <= 1 THEN
    RAISE EXCEPTION 'Minimal satu Super Admin aktif harus tersedia.' USING ERRCODE = 'P0064';
  END IF;
  UPDATE public.profiles SET role = p_role, is_active = p_is_active
    WHERE id = p_target_user_id RETURNING * INTO v_after;
  INSERT INTO public.audit_log (user_id,user_email,action,entity_type,entity_id,details)
  VALUES (v_actor_id,COALESCE(v_actor.email,''),'staff_access_updated','profile',v_target.id::text,
    jsonb_build_object('actor_id',v_actor_id,'actor_email',v_actor.email,
      'target_id',v_target.id,'target_email',v_target.email,
      'old_role',v_target.role,'new_role',v_after.role,
      'old_is_active',v_target.is_active,'new_is_active',v_after.is_active,
      'reason',NULLIF(btrim(p_reason),''),'timestamp',pg_catalog.clock_timestamp()));
  RETURN jsonb_build_object('changed',true,'id',v_after.id,'role',v_after.role,
    'is_active',v_after.is_active,'updated_at',v_after.updated_at);
END;
$$;


ALTER FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_order public.orders%ROWTYPE;
BEGIN
  IF p_user_id IS NULL
     OR p_claim_id IS NULL
     OR p_order_code IS NULL
     OR btrim(p_order_code) = ''
     OR p_reason IS NULL
     OR p_reason NOT IN (
       'transport_unknown', 'provider_unpersisted', 'server_interrupted'
     ) THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  SELECT *
    INTO v_order
    FROM public.orders
   WHERE order_code = p_order_code
   FOR UPDATE;

  IF NOT FOUND
     OR v_order.user_id IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_claim_id IS DISTINCT FROM p_claim_id THEN
    RETURN jsonb_build_object('outcome', 'claim_mismatch');
  END IF;

  IF v_order.midtrans_init_state = 'ready' THEN
    RETURN jsonb_build_object('outcome', 'already_finalized');
  END IF;

  IF v_order.deleted_at IS NOT NULL
     OR v_order.payment_method IS DISTINCT FROM 'midtrans'
     OR v_order.payment_status IS DISTINCT FROM 'pending'
     OR v_order.status IS DISTINCT FROM 'pending'
     OR v_order.midtrans_init_state NOT IN ('initializing', 'unknown') THEN
    RETURN jsonb_build_object('outcome', 'ineligible');
  END IF;

  IF v_order.midtrans_init_state = 'unknown' THEN
    RETURN jsonb_build_object('outcome', 'already_unknown');
  END IF;

  UPDATE public.orders
     SET midtrans_init_state = 'unknown',
         midtrans_init_reason = p_reason
   WHERE id = v_order.id;

  RETURN jsonb_build_object('outcome', 'marked_unknown');
END;
$$;


ALTER FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."normalize_product_translation_text"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE STRICT
    SET "search_path" TO ''
    AS $$
  SELECT NULLIF(pg_catalog.btrim(p_text,
    U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'), '');
$$;


ALTER FUNCTION "public"."normalize_product_translation_text"("p_text" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."prevent_shipping_rate_overlap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.zone_id::text, 0));

  IF EXISTS (
    SELECT 1
    FROM public.shipping_rates r
    WHERE r.zone_id = NEW.zone_id
      AND r.id <> NEW.id
      AND r.is_active = true
      AND NEW.is_active = true
      AND r.weight_from_g <= NEW.weight_to_g
      AND NEW.weight_from_g <= r.weight_to_g
  ) THEN
    RAISE EXCEPTION 'Rentang berat bertumpang tindih dengan tarif aktif lain pada zona yang sama.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."prevent_shipping_rate_overlap"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") RETURNS boolean
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO ''
    AS $$
DECLARE v_item jsonb; v_key text; v_text text;
BEGIN
  IF p_features IS NOT NULL THEN
    IF pg_catalog.jsonb_typeof(p_features) <> 'array' THEN RETURN false; END IF;
    IF pg_catalog.jsonb_array_length(p_features) > 1000 THEN RETURN false; END IF;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_features) LOOP
      IF pg_catalog.jsonb_typeof(v_item) <> 'string' THEN RETURN false; END IF;
      v_text := v_item #>> '{}';
      IF pg_catalog.length(v_text) > 2000 OR public.normalize_product_translation_text(v_text) IS NULL
        OR v_text IS DISTINCT FROM public.normalize_product_translation_text(v_text) THEN RETURN false; END IF;
    END LOOP;
  END IF;
  IF p_specs IS NOT NULL THEN
    IF pg_catalog.jsonb_typeof(p_specs) <> 'array' THEN RETURN false; END IF;
    IF pg_catalog.jsonb_array_length(p_specs) > 1000 THEN RETURN false; END IF;
    FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(p_specs) LOOP
      IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN RETURN false; END IF;
      IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(v_item) AS keys(key)
        WHERE key NOT IN ('label','value_text')) THEN RETURN false; END IF;
      FOREACH v_key IN ARRAY ARRAY['label','value_text'] LOOP
        IF v_item -> v_key IS NOT NULL AND v_item -> v_key <> 'null'::jsonb THEN
          IF pg_catalog.jsonb_typeof(v_item -> v_key) <> 'string' THEN RETURN false; END IF;
          v_text := v_item ->> v_key;
          IF public.normalize_product_translation_text(v_text) IS NULL OR pg_catalog.length(v_text) > (CASE WHEN v_key = 'label' THEN 500 ELSE 2000 END)
            OR v_text IS DISTINCT FROM public.normalize_product_translation_text(v_text) THEN RETURN false; END IF;
        END IF;
      END LOOP;
    END LOOP;
  END IF;
  RETURN true;
END;
$$;


ALTER FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_midtrans_initialization_hold"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF OLD.midtrans_init_state IN ('initializing', 'unknown')
     AND NEW.midtrans_init_state IN ('initializing', 'unknown')
     AND (
       NEW.status IS DISTINCT FROM OLD.status
       OR NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
       OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
     ) THEN
    RAISE EXCEPTION 'Pesanan dengan inisialisasi Midtrans yang belum terselesaikan harus direkonsiliasi terlebih dahulu.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."protect_midtrans_initialization_hold"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."protect_order_financial_fields"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
BEGIN
  IF (
    OLD.midtrans_order_id IS NOT NULL
    OR OLD.midtrans_redirect_url IS NOT NULL
    OR NEW.midtrans_order_id IS NOT NULL
    OR NEW.midtrans_redirect_url IS NOT NULL
    OR OLD.payment_status IS DISTINCT FROM 'pending'
    OR NEW.payment_status IS DISTINCT FROM 'pending'
  ) AND (
    NEW.subtotal IS DISTINCT FROM OLD.subtotal
    OR NEW.shipping_cost IS DISTINCT FROM OLD.shipping_cost
    OR NEW.total IS DISTINCT FROM OLD.total
    OR NEW.shipping_total_weight_g IS DISTINCT FROM OLD.shipping_total_weight_g
    OR NEW.shipping_zone_id IS DISTINCT FROM OLD.shipping_zone_id
    OR NEW.shipping_rate_id IS DISTINCT FROM OLD.shipping_rate_id
  ) THEN
    RAISE EXCEPTION 'Nilai finansial pesanan tidak dapat diubah setelah proses pembayaran dimulai.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."protect_order_financial_fields"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor public.profiles%ROWTYPE;
  v_target public.profiles%ROWTYPE;
  v_after public.profiles%ROWTYPE;
  v_target_email text;
  v_banned_until timestamptz;
  v_deleted_at timestamptz;
BEGIN
  IF v_actor_id IS NULL OR NOT public.is_super_admin() THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  IF p_target_user_id IS NULL OR p_role IS NULL
    OR p_role NOT IN ('super_admin','admin','staff','editor')
    OR length(COALESCE(p_reason,'')) > 500 THEN
    RAISE EXCEPTION 'Data akses staf tidak valid.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('aka-staff-access-v1', 0));
  PERFORM p.id FROM public.profiles p WHERE p.id IN (v_actor_id,p_target_user_id)
    ORDER BY p.id FOR UPDATE;
  SELECT * INTO v_actor FROM public.profiles WHERE id = v_actor_id;
  IF NOT FOUND OR v_actor.role <> 'super_admin' OR NOT v_actor.is_active THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_target FROM public.profiles WHERE id = p_target_user_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Akun tidak ditemukan.' USING ERRCODE = 'P0061'; END IF;
  IF v_target.role <> 'customer' OR NOT v_target.is_active THEN
    RAISE EXCEPTION 'Target harus akun customer aktif yang belum menjadi staf.' USING ERRCODE = 'P0062';
  END IF;
  -- Lock and recheck Auth state independently of the earlier candidate lookup.
  -- SHARE prevents ban/soft-delete/credential-row deletion during this mutation.
  SELECT u.email, u.banned_until, u.deleted_at
    INTO v_target_email, v_banned_until, v_deleted_at
    FROM auth.users u WHERE u.id = p_target_user_id FOR SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Akun Auth tidak ditemukan.' USING ERRCODE = 'P0061'; END IF;
  IF v_deleted_at IS NOT NULL
    OR (v_banned_until IS NOT NULL AND v_banned_until > pg_catalog.clock_timestamp()) THEN
    RAISE EXCEPTION 'Akun Auth telah dihapus atau sedang diblokir.' USING ERRCODE = 'P0065';
  END IF;
  UPDATE public.profiles SET role = p_role WHERE id = p_target_user_id RETURNING * INTO v_after;
  INSERT INTO public.audit_log (user_id,user_email,action,entity_type,entity_id,details)
  VALUES (v_actor_id,COALESCE(v_actor.email,''),'staff_access_provisioned','profile',v_target.id::text,
    jsonb_build_object('actor_id',v_actor_id,'actor_email',v_actor.email,
      'target_id',v_target.id,'target_email',v_target_email,
      'old_role',v_target.role,'new_role',v_after.role,
      'old_is_active',v_target.is_active,'new_is_active',v_after.is_active,
      'reason',NULLIF(btrim(p_reason),''),'timestamp',pg_catalog.clock_timestamp()));
  RETURN jsonb_build_object('changed',true,'id',v_after.id,'role',v_after.role,
    'is_active',v_after.is_active,'updated_at',v_after.updated_at);
END;
$$;


ALTER FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.is_super_admin() THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.record_manual_order_refund(p_order_id, p_reference, p_note);
END;
$$;


ALTER FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb" DEFAULT '{}'::"jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
DECLARE
  v_item          jsonb;
  v_product_id    text;
  v_quantity_text text;
  v_quantity      integer;
  v_weight_g      integer;
  v_total_weight  bigint := 0;
  v_enable        boolean := false;
  v_province      text := lower(btrim(coalesce(p_shipping_address ->> 'province', '')));
  v_city          text := lower(btrim(coalesce(p_shipping_address ->> 'city', '')));
BEGIN
  IF p_items IS NULL
     OR jsonb_typeof(p_items) <> 'array'
     OR jsonb_array_length(p_items) = 0
     OR jsonb_array_length(p_items) > 50 THEN
    RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'INVALID_ITEMS');
  END IF;

  SELECT coalesce((value ->> 'enableShipping')::boolean, false)
    INTO v_enable
    FROM public.site_settings
   WHERE key = 'store';

  IF NOT v_enable THEN
    RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'SHIPPING_DISABLED');
  END IF;

  IF v_province = '' OR v_city = '' THEN
    RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'INVALID_ADDRESS');
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'INVALID_ITEMS');
    END IF;

    v_product_id := btrim(coalesce(v_item ->> 'product_id', ''));
    v_quantity_text := btrim(coalesce(v_item ->> 'quantity', ''));

    IF v_product_id = '' OR v_quantity_text !~ '^[1-9][0-9]{0,2}$' THEN
      RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'INVALID_ITEMS');
    END IF;
    v_quantity := v_quantity_text::integer;

    SELECT p.weight_grams
      INTO v_weight_g
      FROM public.products p
     WHERE p.id = v_product_id
       AND p.product_type = 'sparepart'
       AND p.is_store_visible = true
       AND p.fulfillment_type = 'ready_stock'
       AND p.is_active = true
       AND p.deleted_at IS NULL;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'PRODUCT_UNAVAILABLE');
    END IF;
    IF v_weight_g IS NULL OR v_weight_g <= 0 THEN
      RETURN jsonb_build_object('status', 'INVALID_WEIGHT', 'reasonCode', 'INVALID_PRODUCT_WEIGHT');
    END IF;

    v_total_weight := v_total_weight + (v_weight_g::bigint * v_quantity::bigint);
    IF v_total_weight > 2147483647 THEN
      RETURN jsonb_build_object('status', 'INVALID_WEIGHT', 'reasonCode', 'WEIGHT_OUT_OF_RANGE');
    END IF;
  END LOOP;

  IF v_total_weight <= 0 THEN
    RETURN jsonb_build_object('status', 'INVALID_WEIGHT', 'reasonCode', 'INVALID_TOTAL_WEIGHT');
  END IF;

  RETURN public.resolve_shipping_rate_for_weight(v_province, v_city, v_total_weight);
EXCEPTION
  WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object('status', 'SHIPPING_UNAVAILABLE', 'reasonCode', 'INVALID_INPUT');
END;
$_$;


ALTER FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_province      text    := lower(btrim(coalesce(p_province, '')));
  v_city          text    := lower(btrim(coalesce(p_city, '')));
  v_match_count   integer := 0;
  v_region_id     uuid;
  v_zone_id       uuid;
  v_zone_name     text;
  v_rate_id       uuid;
  v_weight_from_g integer;
  v_weight_to_g   integer;
  v_cost          numeric(14,2);
  v_match_type    text;
BEGIN
  -- -- Input validation ----------------------------------------------------
  IF v_province = '' THEN
    RETURN jsonb_build_object(
      'status', 'SHIPPING_UNAVAILABLE',
      'reasonCode', 'INVALID_ADDRESS'
    );
  END IF;

  IF p_total_weight_g IS NULL OR p_total_weight_g <= 0 THEN
    RETURN jsonb_build_object(
      'status', 'INVALID_WEIGHT',
      'reasonCode', 'INVALID_TOTAL_WEIGHT'
    );
  END IF;

  IF p_total_weight_g > 2147483647 THEN
    RETURN jsonb_build_object(
      'status', 'INVALID_WEIGHT',
      'reasonCode', 'WEIGHT_OUT_OF_RANGE'
    );
  END IF;

  -- -- STEP A: Exact province + city lookup --------------------------------
  IF v_city <> '' THEN

    -- Count first - no uuid aggregate
    SELECT count(*)
      INTO v_match_count
      FROM public.shipping_zone_regions r
      JOIN public.shipping_zones z ON z.id = r.zone_id
     WHERE r.is_active = true
       AND z.is_active = true
       AND r.city IS NOT NULL
       AND lower(btrim(r.province)) = v_province
       AND lower(btrim(r.city))     = v_city;

    IF v_match_count > 1 THEN
      RETURN jsonb_build_object(
        'status', 'CONFIGURATION_ERROR',
        'reasonCode', 'AMBIGUOUS_REGION'
      );
    END IF;

    IF v_match_count = 1 THEN
      -- Deterministic row fetch - identical WHERE, LIMIT 1
      SELECT r.id, r.zone_id, z.name
        INTO v_region_id, v_zone_id, v_zone_name
        FROM public.shipping_zone_regions r
        JOIN public.shipping_zones z ON z.id = r.zone_id
       WHERE r.is_active = true
         AND z.is_active = true
         AND r.city IS NOT NULL
         AND lower(btrim(r.province)) = v_province
         AND lower(btrim(r.city))     = v_city
       LIMIT 1;

      v_match_type := 'CITY';
    END IF;

  END IF;

  -- -- STEP B: Province-wide fallback (city IS NULL) -----------------------
  IF v_match_count = 0 THEN

    SELECT count(*)
      INTO v_match_count
      FROM public.shipping_zone_regions r
      JOIN public.shipping_zones z ON z.id = r.zone_id
     WHERE r.is_active = true
       AND z.is_active = true
       AND r.city IS NULL
       AND lower(btrim(r.province)) = v_province;

    IF v_match_count = 0 THEN
      RETURN jsonb_build_object(
        'status', 'SHIPPING_UNAVAILABLE',
        'reasonCode', 'REGION_NOT_FOUND'
      );
    END IF;

    IF v_match_count > 1 THEN
      RETURN jsonb_build_object(
        'status', 'CONFIGURATION_ERROR',
        'reasonCode', 'AMBIGUOUS_REGION'
      );
    END IF;

    -- count = 1: fetch the single province-wide row
    SELECT r.id, r.zone_id, z.name
      INTO v_region_id, v_zone_id, v_zone_name
      FROM public.shipping_zone_regions r
      JOIN public.shipping_zones z ON z.id = r.zone_id
     WHERE r.is_active = true
       AND z.is_active = true
       AND r.city IS NULL
       AND lower(btrim(r.province)) = v_province
     LIMIT 1;

    v_match_type := 'PROVINCE';

  END IF;

  -- -- STEP C: Rate lookup for matched zone --------------------------------

  -- Count active matching weight bands - no uuid / numeric aggregate
  SELECT count(*)
    INTO v_match_count
    FROM public.shipping_rates r
   WHERE r.zone_id       = v_zone_id
     AND r.is_active     = true
     AND r.weight_from_g <= p_total_weight_g
     AND r.weight_to_g   >= p_total_weight_g;

  IF v_match_count = 0 THEN
    RETURN jsonb_build_object(
      'status', 'SHIPPING_UNAVAILABLE',
      'reasonCode', 'RATE_NOT_FOUND',
      'zoneId', v_zone_id,
      'zoneName', v_zone_name
    );
  END IF;

  IF v_match_count > 1 THEN
    RETURN jsonb_build_object(
      'status', 'CONFIGURATION_ERROR',
      'reasonCode', 'AMBIGUOUS_RATE',
      'zoneId', v_zone_id,
      'zoneName', v_zone_name
    );
  END IF;

  -- count = 1: fetch the single matching rate row
  SELECT r.id, r.cost, r.weight_from_g, r.weight_to_g
    INTO v_rate_id, v_cost, v_weight_from_g, v_weight_to_g
    FROM public.shipping_rates r
   WHERE r.zone_id       = v_zone_id
     AND r.is_active     = true
     AND r.weight_from_g <= p_total_weight_g
     AND r.weight_to_g   >= p_total_weight_g
   LIMIT 1;

  IF v_cost IS NULL OR v_cost <= 0 THEN
    RETURN jsonb_build_object(
      'status', 'CONFIGURATION_ERROR',
      'reasonCode', 'INVALID_RATE',
      'zoneId', v_zone_id,
      'zoneName', v_zone_name
    );
  END IF;

  -- -- Success -------------------------------------------------------------
  RETURN jsonb_build_object(
    'status',       'QUOTED',
    'reasonCode',   'OK',
    'cost',         v_cost,
    'totalWeightG', p_total_weight_g,
    'zoneId',       v_zone_id,
    'zoneName',     v_zone_name,
    'rateId',       v_rate_id,
    'weightFromG',  v_weight_from_g,
    'weightToG',    v_weight_to_g,
    'matchType',    v_match_type
  );

EXCEPTION
  WHEN invalid_text_representation OR numeric_value_out_of_range THEN
    RETURN jsonb_build_object(
      'status', 'SHIPPING_UNAVAILABLE',
      'reasonCode', 'INVALID_INPUT'
    );
END;
$$;


ALTER FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.is_admin() OR p_admin_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.restore_order(p_order_id, p_admin_id);
END;
$$;


ALTER FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_item record;
BEGIN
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


ALTER FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rls_auto_enable"() RETURNS "event_trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'pg_catalog'
    AS $$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "public"."rls_auto_enable"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid" DEFAULT NULL::"uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE
  v_parent public.products%ROWTYPE; v_before public.product_translations%ROWTYPE;
  v_after public.product_translations%ROWTYPE; v_email text; v_found boolean;
  v_key text; v_item jsonb; v_original jsonb; v_index bigint; v_text text;
  v_fields jsonb := '{}'::jsonb; v_features jsonb; v_specs jsonb;
  v_label text; v_value text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid() AND is_active FOR SHARE;
  IF NOT FOUND OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  IF p_locale IS NULL OR p_locale NOT IN ('en','zh-CN') OR p_status IS NULL OR p_status NOT IN ('draft','published') THEN
    RAISE EXCEPTION 'Bahasa/status tidak valid.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_parent FROM public.products WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produk tidak tersedia.' USING ERRCODE = 'P1063'; END IF;
  IF p_expected_source_revision IS DISTINCT FROM v_parent.translation_source_revision THEN
    RAISE EXCEPTION 'Konten sumber berubah.' USING ERRCODE = 'P1061'; END IF;
  SELECT * INTO v_before FROM public.product_translations WHERE product_id = p_product_id AND locale = p_locale FOR UPDATE;
  v_found := FOUND;
  -- Row identity also prevents an old version matching a deleted/recreated row.
  IF (v_found AND (p_expected_translation_version IS DISTINCT FROM v_before.version
      OR p_expected_translation_id IS DISTINCT FROM v_before.id))
    OR (NOT v_found AND (p_expected_translation_version IS NOT NULL OR p_expected_translation_id IS NOT NULL)) THEN
    RAISE EXCEPTION 'Terjemahan berubah.' USING ERRCODE = 'P1062'; END IF;
  IF p_payload IS NULL OR pg_catalog.jsonb_typeof(p_payload) <> 'object'
    OR pg_catalog.octet_length(p_payload::text) > 262144 THEN
    RAISE EXCEPTION 'Payload tidak valid.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(p_payload) AS keys(key)
    WHERE key NOT IN ('name','description','features','specs','seo_title','seo_description')) THEN
    RAISE EXCEPTION 'Bidang tidak diizinkan.' USING ERRCODE = '22023'; END IF;
  FOREACH v_key IN ARRAY ARRAY['name','description','seo_title','seo_description'] LOOP
    v_text := NULL;
    IF p_payload -> v_key IS NOT NULL AND p_payload -> v_key <> 'null'::jsonb THEN
      IF pg_catalog.jsonb_typeof(p_payload -> v_key) <> 'string' THEN
        RAISE EXCEPTION 'Teks tidak valid.' USING ERRCODE = '22023'; END IF;
      v_text := public.normalize_product_translation_text(p_payload ->> v_key);
      IF pg_catalog.length(v_text) > (CASE v_key WHEN 'description' THEN 20000 WHEN 'seo_description' THEN 2000 ELSE 500 END) THEN
        RAISE EXCEPTION 'Teks terlalu panjang.' USING ERRCODE = '22023'; END IF;
    END IF;
    v_fields := v_fields || pg_catalog.jsonb_build_object(v_key, v_text);
  END LOOP;
  IF p_payload -> 'features' IS NOT NULL AND p_payload -> 'features' <> 'null'::jsonb THEN
    IF pg_catalog.jsonb_typeof(p_payload -> 'features') <> 'array'
      OR pg_catalog.jsonb_typeof(v_parent.features) <> 'array' THEN
      RAISE EXCEPTION 'Fitur tidak valid.' USING ERRCODE = '22023'; END IF;
    IF pg_catalog.jsonb_array_length(p_payload -> 'features') <> pg_catalog.jsonb_array_length(v_parent.features)
      OR pg_catalog.jsonb_array_length(p_payload -> 'features') > 1000 THEN
      RAISE EXCEPTION 'Struktur fitur berubah.' USING ERRCODE = '22023'; END IF;
    v_features := '[]'::jsonb;
    FOR v_item, v_index IN SELECT value, ordinality FROM pg_catalog.jsonb_array_elements(p_payload -> 'features') WITH ORDINALITY LOOP
      IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'Fitur tidak valid.' USING ERRCODE = '22023'; END IF;
      IF v_item -> 'source_index' IS DISTINCT FROM pg_catalog.to_jsonb(v_index - 1)
        OR pg_catalog.jsonb_typeof(v_item -> 'text') IS DISTINCT FROM 'string'
        OR pg_catalog.jsonb_typeof(v_parent.features -> (v_index::integer - 1)) IS DISTINCT FROM 'string'
        OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(v_item) AS keys(key) WHERE key NOT IN ('source_index','text')) THEN
        RAISE EXCEPTION 'Urutan/bidang fitur tidak valid.' USING ERRCODE = '22023'; END IF;
      v_text := public.normalize_product_translation_text(v_item ->> 'text');
      IF v_text IS NULL OR pg_catalog.length(v_text) > 2000 THEN
        RAISE EXCEPTION 'Teks fitur tidak valid.' USING ERRCODE = '22023'; END IF;
      v_features := v_features || pg_catalog.jsonb_build_array(v_text);
    END LOOP;
  END IF;
  IF p_payload -> 'specs' IS NOT NULL AND p_payload -> 'specs' <> 'null'::jsonb THEN
    IF pg_catalog.jsonb_typeof(p_payload -> 'specs') <> 'array'
      OR pg_catalog.jsonb_typeof(v_parent.specs) <> 'array' THEN
      RAISE EXCEPTION 'Spesifikasi tidak valid.' USING ERRCODE = '22023'; END IF;
    IF pg_catalog.jsonb_array_length(p_payload -> 'specs') <> pg_catalog.jsonb_array_length(v_parent.specs)
      OR pg_catalog.jsonb_array_length(p_payload -> 'specs') > 1000 THEN
      RAISE EXCEPTION 'Struktur spesifikasi berubah.' USING ERRCODE = '22023'; END IF;
    v_specs := '[]'::jsonb;
    FOR v_item, v_index IN SELECT value, ordinality FROM pg_catalog.jsonb_array_elements(p_payload -> 'specs') WITH ORDINALITY LOOP
      v_original := v_parent.specs -> (v_index::integer - 1);
      IF pg_catalog.jsonb_typeof(v_item) <> 'object' THEN
        RAISE EXCEPTION 'Spesifikasi tidak valid.' USING ERRCODE = '22023'; END IF;
      IF v_item -> 'source_index' IS DISTINCT FROM pg_catalog.to_jsonb(v_index - 1)
        OR pg_catalog.jsonb_typeof(v_original -> 'label') IS DISTINCT FROM 'string'
        OR pg_catalog.jsonb_typeof(v_original -> 'value') IS DISTINCT FROM 'string'
        OR EXISTS (SELECT 1 FROM pg_catalog.jsonb_object_keys(v_item) AS keys(key) WHERE key NOT IN ('source_index','label','value_text')) THEN
        RAISE EXCEPTION 'Urutan/bidang spesifikasi tidak valid.' USING ERRCODE = '22023'; END IF;
      FOREACH v_key IN ARRAY ARRAY['label','value_text'] LOOP
        IF v_item -> v_key IS NOT NULL AND v_item -> v_key <> 'null'::jsonb
          AND pg_catalog.jsonb_typeof(v_item -> v_key) <> 'string' THEN
          RAISE EXCEPTION 'Teks spesifikasi tidak valid.' USING ERRCODE = '22023'; END IF;
      END LOOP;
      v_label := public.normalize_product_translation_text(v_item ->> 'label');
      v_value := public.normalize_product_translation_text(v_item ->> 'value_text');
      IF pg_catalog.length(v_label) > 500 OR pg_catalog.length(v_value) > 2000 THEN
        RAISE EXCEPTION 'Teks spesifikasi terlalu panjang.' USING ERRCODE = '22023'; END IF;
      IF v_value IS NOT NULL AND (v_original ->> 'value_kind') IS DISTINCT FROM 'text' THEN
        RAISE EXCEPTION 'Nilai teknis tidak dapat diterjemahkan.' USING ERRCODE = '22023'; END IF;
      v_specs := v_specs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('label', v_label, 'value_text', v_value));
    END LOOP;
  END IF;
  IF v_found THEN
    UPDATE public.product_translations SET name = v_fields ->> 'name', description = v_fields ->> 'description',
      features = v_features, specs = v_specs, seo_title = v_fields ->> 'seo_title', seo_description = v_fields ->> 'seo_description',
      status = p_status, source_revision = v_parent.translation_source_revision WHERE id = v_before.id RETURNING * INTO v_after;
  ELSE
    INSERT INTO public.product_translations (product_id, locale, name, description, features, specs, seo_title, seo_description, status, source_revision)
    VALUES (p_product_id, p_locale, v_fields ->> 'name', v_fields ->> 'description', v_features, v_specs,
      v_fields ->> 'seo_title', v_fields ->> 'seo_description', p_status, v_parent.translation_source_revision) RETURNING * INTO v_after;
  END IF;
  INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
  VALUES (auth.uid(), COALESCE(v_email, ''), CASE WHEN p_status = 'published' THEN 'product.translation_published' ELSE 'product.translation_saved' END,
    'product_translation', v_after.id::text, pg_catalog.jsonb_build_object('product_id', p_product_id, 'locale', p_locale,
      'version', v_after.version, 'source_revision', v_after.source_revision, 'status', v_after.status));
  RETURN pg_catalog.jsonb_build_object('product_id', p_product_id, 'slug', v_parent.slug,
    'product_type', v_parent.product_type, 'locale', p_locale, 'version', v_after.version);
END;
$$;


ALTER FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."set_updated_at"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  new.updated_at = now();
  return new;
end;
$$;


ALTER FUNCTION "public"."set_updated_at"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.is_admin() OR p_admin_id IS DISTINCT FROM auth.uid() THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.soft_delete_order(p_order_id, p_admin_id, p_reason);
END;
$$;


ALTER FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('shipping') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.test_shipping_rate(p_province, p_city, p_total_weight_g);
END;
$$;


ALTER FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."track_chat_message"("p_session_id" "text", "p_window_minutes" integer DEFAULT 60, "p_max" integer DEFAULT 15) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_row public.ai_chat_sessions;
begin
  if p_session_id is null or trim(p_session_id) = '' then
    raise exception 'Session ID wajib ada.';
  end if;

  select * into v_row
    from public.ai_chat_sessions
    where session_id = p_session_id
    for update;

  -- sesi pertama kali
  if v_row.session_id is null then
    insert into public.ai_chat_sessions (session_id, message_count, window_started_at)
    values (p_session_id, 1, now());
    return true;
  end if;

  -- window sudah lewat → reset, diizinkan
  if now() - v_row.window_started_at >= make_interval(mins => p_window_minutes) then
    update public.ai_chat_sessions
       set message_count     = 1,
           window_started_at = now()
     where session_id = p_session_id;
    return true;
  end if;

  -- sudah capai batas di window berjalan
  if v_row.message_count >= p_max then
    return false;
  end if;

  update public.ai_chat_sessions
     set message_count = message_count + 1
   where session_id = p_session_id;

  return true;
end;
$$;


ALTER FUNCTION "public"."track_chat_message"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."track_product_translation_source_revision"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO ''
    AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.translation_source_revision := 1;
  ELSIF ROW(NEW.name, NEW.description, NEW.features, NEW.specs, NEW.seo_title, NEW.seo_description)
    IS DISTINCT FROM ROW(OLD.name, OLD.description, OLD.features, OLD.specs, OLD.seo_title, OLD.seo_description) THEN
    NEW.translation_source_revision := OLD.translation_source_revision + 1;
  ELSE
    NEW.translation_source_revision := OLD.translation_source_revision;
  END IF;
  RETURN NEW;
END;
$$;


ALTER FUNCTION "public"."track_product_translation_source_revision"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."track_rfq_submission"("p_session_id" "text", "p_window_minutes" integer DEFAULT 60, "p_max" integer DEFAULT 3) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_row public.rfq_rate_limits;
begin
  if p_session_id is null or trim(p_session_id) = '' then
    raise exception 'Session ID wajib ada.';
  end if;

  select * into v_row
    from public.rfq_rate_limits
    where session_id = p_session_id
    for update;

  -- sesi pertama kali
  if v_row.session_id is null then
    insert into public.rfq_rate_limits (session_id, submission_count, window_started_at)
    values (p_session_id, 1, now());
    return true;
  end if;

  -- window sudah lewat → reset, diizinkan
  if now() - v_row.window_started_at >= make_interval(mins => p_window_minutes) then
    update public.rfq_rate_limits
       set submission_count  = 1,
           window_started_at = now()
     where session_id = p_session_id;
    return true;
  end if;

  -- sudah capai batas di window berjalan
  if v_row.submission_count >= p_max then
    return false;
  end if;

  update public.rfq_rate_limits
     set submission_count = submission_count + 1
   where session_id = p_session_id;

  return true;
end;
$$;


ALTER FUNCTION "public"."track_rfq_submission"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
DECLARE v_parent public.products%ROWTYPE; v_row public.product_translations%ROWTYPE; v_email text;
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  SELECT email INTO v_email FROM public.profiles WHERE id = auth.uid() AND is_active FOR SHARE;
  IF NOT FOUND OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Akses ditolak.' USING ERRCODE = '42501'; END IF;
  IF p_locale IS NULL OR p_locale NOT IN ('en','zh-CN') THEN
    RAISE EXCEPTION 'Bahasa tidak valid.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_parent FROM public.products WHERE id = p_product_id AND deleted_at IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Produk tidak tersedia.' USING ERRCODE = 'P1063'; END IF;
  SELECT * INTO v_row FROM public.product_translations WHERE product_id = p_product_id AND locale = p_locale FOR UPDATE;
  IF NOT FOUND OR p_expected_translation_version IS DISTINCT FROM v_row.version OR p_expected_translation_id IS DISTINCT FROM v_row.id THEN
    RAISE EXCEPTION 'Terjemahan berubah.' USING ERRCODE = 'P1062'; END IF;
  UPDATE public.product_translations SET status = 'draft' WHERE id = v_row.id RETURNING * INTO v_row;
  INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
  VALUES (auth.uid(), COALESCE(v_email, ''), 'product.translation_unpublished', 'product_translation', v_row.id::text,
    pg_catalog.jsonb_build_object('product_id', p_product_id, 'locale', p_locale, 'version', v_row.version, 'source_revision', v_row.source_revision));
  RETURN pg_catalog.jsonb_build_object('product_id', p_product_id, 'slug', v_parent.slug,
    'product_type', v_parent.product_type, 'locale', p_locale, 'version', v_row.version);
END;
$$;


ALTER FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('operations') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  RETURN rbac_internal.update_order_fulfillment(p_order_id, p_status, p_tracking_courier, p_tracking_number);
END;
$$;


ALTER FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") OWNER TO "postgres";


COMMENT ON FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") IS 'Legacy API entry point retired; application callers must use public.update_order_fulfillment_v2.';



CREATE OR REPLACE FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $_$
DECLARE
  v_actor uuid := auth.uid();
  v_before public.orders%ROWTYPE;
  v_after public.orders%ROWTYPE;
  v_courier text := NULLIF(btrim(p_tracking_courier), '');
  v_number text := NULLIF(btrim(p_tracking_number), '');
  v_email text;
BEGIN
  IF v_actor IS NULL OR NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  IF p_order_id IS NULL OR p_expected_updated_at IS NULL THEN
    RAISE EXCEPTION 'ID dan versi pesanan wajib diisi.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v_before FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND OR v_before.deleted_at IS NOT NULL THEN RETURN false; END IF;
  IF NOT public.has_cms_capability('operations') THEN
    RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501';
  END IF;
  IF v_before.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Pesanan sudah berubah. Muat ulang halaman sebelum menyimpan kembali.' USING ERRCODE = 'P0063';
  END IF;
  IF v_before.status IN ('completed', 'cancelled') THEN
    RAISE EXCEPTION 'Informasi pengiriman pesanan terminal hanya dapat dibaca.' USING ERRCODE = '22023';
  END IF;
  IF p_status IS NULL OR p_status NOT IN ('pending', 'processing', 'shipped', 'completed') THEN
    RAISE EXCEPTION 'Status pesanan tidak valid.' USING ERRCODE = '22023';
  END IF;
  IF NOT (CASE v_before.status
    WHEN 'pending' THEN p_status IN ('pending', 'processing')
    WHEN 'processing' THEN p_status IN ('processing', 'shipped')
    WHEN 'shipped' THEN p_status IN ('shipped', 'completed')
    ELSE false END) THEN
    RAISE EXCEPTION 'Perubahan status pesanan tidak diizinkan.' USING ERRCODE = '22023';
  END IF;
  IF p_status IN ('pending', 'completed') THEN
    IF COALESCE(p_tracking_courier, '') IS DISTINCT FROM COALESCE(v_before.tracking_courier, '')
      OR COALESCE(p_tracking_number, '') IS DISTINCT FROM COALESCE(v_before.tracking_number, '') THEN
      RAISE EXCEPTION 'Resi tidak dapat diubah pada status ini.' USING ERRCODE = '22023';
    END IF;
    v_courier := v_before.tracking_courier;
    v_number := v_before.tracking_number;
  ELSE
    IF char_length(COALESCE(p_tracking_courier, '')) > 80
      OR COALESCE(p_tracking_courier, '') ~ '[[:cntrl:]<>]'
      OR COALESCE(p_tracking_courier, '') ~ U&'[\0080-\009F]'
      OR COALESCE(p_tracking_courier, '') ~* '([a-z][a-z0-9+.-]*:|www[.]|//|&(lt|gt);)' THEN
      RAISE EXCEPTION 'Kurir tidak valid.' USING ERRCODE = '22023';
    END IF;
    IF char_length(COALESCE(p_tracking_number, '')) > 100
      OR COALESCE(p_tracking_number, '') !~ '^[A-Za-z0-9 ._/-]*$'
      OR COALESCE(p_tracking_number, '') ~* '(//|www[.]|\y[a-z0-9-]+[.](com|net|org|id|co|io)([./]|$))' THEN
      RAISE EXCEPTION 'Nomor resi tidak valid.' USING ERRCODE = '22023';
    END IF;
    IF (v_number IS NOT NULL OR p_status = 'shipped') AND v_courier IS NULL THEN
      RAISE EXCEPTION 'Kurir wajib dipilih.' USING ERRCODE = '22023';
    END IF;
    IF p_status = 'shipped' AND v_number IS NULL THEN
      RAISE EXCEPTION 'Nomor resi wajib diisi saat Dikirim.' USING ERRCODE = '22023';
    END IF;
    IF v_courier IS NOT NULL AND NOT (public.get_order_couriers() @> jsonb_build_array(v_courier)) THEN
      RAISE EXCEPTION 'Pilih kurir yang terdaftar dalam pengaturan toko.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF v_before.status IS NOT DISTINCT FROM p_status
    AND v_before.tracking_courier IS NOT DISTINCT FROM v_courier
    AND v_before.tracking_number IS NOT DISTINCT FROM v_number THEN
    RETURN true;
  END IF;
  UPDATE public.orders SET status = p_status,
    tracking_courier = v_courier, tracking_number = v_number WHERE id = p_order_id;
  SELECT * INTO v_after FROM public.orders WHERE id = p_order_id;
  SELECT email INTO v_email FROM public.profiles WHERE id = v_actor;
  IF v_before.tracking_courier IS DISTINCT FROM v_after.tracking_courier
    OR v_before.tracking_number IS DISTINCT FROM v_after.tracking_number THEN
    INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
    VALUES (v_actor, COALESCE(v_email, ''), 'order.tracking_updated', 'order', p_order_id::text,
      jsonb_build_object('order_code', v_before.order_code,
        'old_courier', v_before.tracking_courier, 'new_courier', v_after.tracking_courier,
        'old_tracking_number', v_before.tracking_number, 'new_tracking_number', v_after.tracking_number,
        'old_status', v_before.status, 'new_status', v_after.status));
  END IF;
  IF v_before.status IS DISTINCT FROM v_after.status THEN
    INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
    VALUES (v_actor, COALESCE(v_email, ''), 'order.status_changed', 'order', p_order_id::text,
      jsonb_build_object('old_status', v_before.status, 'status', v_after.status));
  END IF;
  RETURN true;
END;
$_$;


ALTER FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('operations') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  PERFORM rbac_internal.upsert_product_hotspots(p_product_id, p_hotspots);
END;
$$;


ALTER FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('operations') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  PERFORM rbac_internal.upsert_product_photo_hotspots(p_product_id, p_hotspots);
END;
$$;


ALTER FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO ''
    AS $$
BEGIN
  IF NOT public.has_cms_capability('operations') THEN RAISE EXCEPTION 'Anda tidak memiliki akses.' USING ERRCODE = '42501'; END IF;
  PERFORM rbac_internal.upsert_product_variants(p_product_id, p_variants);
END;
$$;


ALTER FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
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
         cancel_reason = COALESCE(p_cancel_reason, cancel_reason)
   WHERE id = p_order_id;

  RETURN true;
END;
$$;


ALTER FUNCTION "rbac_internal"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_note text := NULLIF(BTRIM(p_note), '');
  v_reference text := NULLIF(BTRIM(p_reference), '');
  v_order record;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Hanya staf yang dapat mencatat pengembalian dana.';
  END IF;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Identitas staf tidak tersedia.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'ID pesanan wajib diisi.';
  END IF;

  IF v_note IS NULL AND v_reference IS NULL THEN
    RAISE EXCEPTION 'Referensi atau catatan pengembalian dana wajib diisi.';
  END IF;

  IF CHAR_LENGTH(COALESCE(v_reference, '')) > 120 THEN
    RAISE EXCEPTION 'Referensi pengembalian dana maksimal 120 karakter.';
  END IF;

  IF CHAR_LENGTH(COALESCE(v_note, '')) > 500 THEN
    RAISE EXCEPTION 'Catatan pengembalian dana maksimal 500 karakter.';
  END IF;

  SELECT id, order_code, status, payment_status, deleted_at
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pesanan tidak ditemukan.';
  END IF;

  IF v_order.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Pesanan yang sudah diarsipkan tidak dapat direkonsiliasi.';
  END IF;

  IF v_order.status = 'cancelled' AND v_order.payment_status = 'refunded' THEN
    RETURN false;
  END IF;

  IF v_order.status <> 'cancelled' OR v_order.payment_status <> 'paid' THEN
    RAISE EXCEPTION 'Hanya pesanan dibatalkan dengan pembayaran berhasil yang dapat direkonsiliasi.';
  END IF;

  UPDATE public.orders
     SET payment_status = 'refunded'
   WHERE id = v_order.id;

  SELECT COALESCE(email, '')
    INTO v_actor_email
    FROM public.profiles
   WHERE id = v_actor_id;

  INSERT INTO public.audit_log (
    user_id,
    user_email,
    action,
    entity_type,
    entity_id,
    details
  ) VALUES (
    v_actor_id,
    COALESCE(v_actor_email, ''),
    'payment.manual_refund_recorded',
    'order',
    v_order.id::text,
    jsonb_build_object(
      'order_code', v_order.order_code,
      'reference', v_reference,
      'note', v_note,
      'previous_payment_status', 'paid',
      'new_payment_status', 'refunded',
      'timestamp', now()
    )
  );

  RETURN true;
END;
$$;


ALTER FUNCTION "rbac_internal"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
BEGIN
  -- Guard: only staff
  IF NOT is_staff() THEN
    RAISE EXCEPTION 'Access denied';
  END IF;

  -- Restore: clear deleted_at
  UPDATE public.orders
  SET deleted_at = NULL
  WHERE id = p_order_id AND deleted_at IS NOT NULL;

  IF NOT found THEN
    RETURN false;
  END IF;

  -- Record in audit_log
  INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
  SELECT
    p_admin_id,
    COALESCE((SELECT email FROM public.profiles WHERE id = p_admin_id), ''),
    'RESTORE',
    'orders',
    p_order_id,
    jsonb_build_object('timestamp', now());

  RETURN true;
END;
$$;


ALTER FUNCTION "rbac_internal"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text" DEFAULT NULL::"text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_actor_id uuid := auth.uid();
  v_actor_email text;
  v_order_id uuid;
  v_order record;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Hanya staf yang dapat mengarsipkan pesanan.';
  END IF;

  IF v_actor_id IS NULL THEN
    RAISE EXCEPTION 'Identitas staf tidak tersedia.';
  END IF;

  IF p_admin_id IS DISTINCT FROM v_actor_id THEN
    RAISE EXCEPTION 'Identitas staf tidak valid.';
  END IF;

  IF p_order_id IS NULL OR BTRIM(p_order_id) = '' THEN
    RAISE EXCEPTION 'ID pesanan wajib diisi.';
  END IF;

  BEGIN
    v_order_id := BTRIM(p_order_id)::uuid;
  EXCEPTION
    WHEN invalid_text_representation THEN
      RAISE EXCEPTION 'Format ID pesanan tidak valid.';
  END;

  SELECT
    id,
    status,
    payment_status,
    payment_method,
    midtrans_order_id,
    midtrans_redirect_url,
    deleted_at
    INTO v_order
    FROM public.orders
   WHERE id = v_order_id
   FOR UPDATE;

  IF NOT FOUND OR v_order.deleted_at IS NOT NULL THEN
    RETURN false;
  END IF;

  IF v_order.status = 'cancelled' AND v_order.payment_status = 'paid' THEN
    RAISE EXCEPTION 'Rekonsiliasi pembayaran harus diselesaikan sebelum pesanan diarsipkan.';
  END IF;

  IF v_order.status = 'cancelled'
     AND (
       v_order.payment_method = 'midtrans'
       OR v_order.midtrans_order_id IS NOT NULL
       OR v_order.midtrans_redirect_url IS NOT NULL
     )
     AND v_order.payment_status IN ('pending', 'failed') THEN
    RAISE EXCEPTION 'Pesanan Midtrans yang masih berpotensi menerima pembayaran tidak dapat diarsipkan.';
  END IF;

  UPDATE public.orders
     SET deleted_at = now()
   WHERE id = v_order.id;

  SELECT COALESCE(email, '')
    INTO v_actor_email
    FROM public.profiles
   WHERE id = v_actor_id;

  INSERT INTO public.audit_log (
    user_id,
    user_email,
    action,
    entity_type,
    entity_id,
    details
  ) VALUES (
    v_actor_id,
    COALESCE(v_actor_email, ''),
    'SOFT_DELETE',
    'orders',
    v_order.id::text,
    jsonb_build_object('reason', p_reason, 'timestamp', now())
  );

  RETURN true;
END;
$$;


ALTER FUNCTION "rbac_internal"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_enable boolean := false;
  v_quote  jsonb;
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya staf yang dapat menjalankan uji tarif pengiriman.'
      USING ERRCODE = '42501';
  END IF;

  SELECT coalesce((value ->> 'enableShipping')::boolean, false)
    INTO v_enable
    FROM public.site_settings
   WHERE key = 'store';

  v_quote := public.resolve_shipping_rate_for_weight(p_province, p_city, p_total_weight_g);

  RETURN v_quote || jsonb_build_object('storeShippingEnabled', v_enable);
END;
$$;


ALTER FUNCTION "rbac_internal"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_order record;
  v_tracking_courier text := NULLIF(BTRIM(p_tracking_courier), '');
  v_tracking_number text := NULLIF(BTRIM(p_tracking_number), '');
BEGIN
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Hanya staf yang dapat memperbarui fulfillment pesanan.';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'ID pesanan wajib diisi.';
  END IF;

  IF p_status = 'cancelled' THEN
    RAISE EXCEPTION 'Pembatalan pesanan harus dilakukan melalui cancel_order.';
  END IF;

  IF p_status IS NULL OR p_status NOT IN ('pending', 'processing', 'shipped', 'completed') THEN
    RAISE EXCEPTION 'Status fulfillment pesanan tidak valid.';
  END IF;

  SELECT id, status, deleted_at
    INTO v_order
    FROM public.orders
   WHERE id = p_order_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_order.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Pesanan yang sudah diarsipkan tidak dapat diperbarui.';
  END IF;

  IF NOT (
    CASE v_order.status
      WHEN 'pending' THEN p_status IN ('pending', 'processing')
      WHEN 'processing' THEN p_status IN ('processing', 'shipped')
      WHEN 'shipped' THEN p_status IN ('shipped', 'completed')
      WHEN 'completed' THEN p_status = 'completed'
      ELSE false
    END
  ) THEN
    RAISE EXCEPTION 'Perubahan status fulfillment pesanan tidak diizinkan.';
  END IF;

  IF p_status = 'shipped' AND v_tracking_number IS NULL THEN
    RAISE EXCEPTION 'Nomor resi wajib diisi saat status Dikirim.';
  END IF;

  UPDATE public.orders
     SET status = p_status,
         tracking_courier = v_tracking_courier,
         tracking_number = v_tracking_number
   WHERE id = v_order.id;

  RETURN true;
END;
$$;


ALTER FUNCTION "rbac_internal"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_item jsonb;
  v_id   uuid;
BEGIN
  -- Guard 1: is_staff()
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Akses ditolak. Hanya staff yang dapat mengelola hotspot produk.';
  END IF;

  -- Guard 2: input valid
  IF p_hotspots IS NULL OR jsonb_typeof(p_hotspots) <> 'array' THEN
    RAISE EXCEPTION 'Data hotspot tidak valid.';
  END IF;

  -- Guard 3: produk harus ada
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Produk tidak ditemukan.';
  END IF;

  -- Guard 4: hanya b2b_system
  IF NOT EXISTS (
    SELECT 1 FROM public.products WHERE id = p_product_id AND product_type = 'b2b_system'
  ) THEN
    RAISE EXCEPTION 'Hotspot hanya tersedia untuk produk tipe b2b_system.';
  END IF;

  -- 1. SOFT DELETE: hotspot yang tidak ada di list baru
  UPDATE public.product_hotspots
     SET deleted_at = now(),
         is_active  = false
   WHERE product_id = p_product_id
     AND deleted_at IS NULL
     AND id NOT IN (
       SELECT (item->>'id')::uuid
         FROM jsonb_array_elements(p_hotspots) AS item
        WHERE item->>'id' IS NOT NULL AND item->>'id' != ''
     );

  -- 2. UPSERT: UPDATE existing + INSERT baru
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_hotspots)
  LOOP
    v_id := nullif(v_item->>'id', '')::uuid;

    IF v_id IS NOT NULL THEN
      UPDATE public.product_hotspots
         SET position_x  = (v_item->>'position_x')::numeric,
             position_y  = (v_item->>'position_y')::numeric,
             position_z  = (v_item->>'position_z')::numeric,
             title       = v_item->>'title',
             description = nullif(v_item->>'description', ''),
             sort_order  = coalesce((v_item->>'sort_order')::int, 0),
             is_active   = true,
             deleted_at  = null,
             updated_at  = now()
       WHERE id = v_id
         AND product_id = p_product_id;
    ELSE
      INSERT INTO public.product_hotspots
        (product_id, position_x, position_y, position_z, title, description, sort_order)
      VALUES (
        p_product_id,
        (v_item->>'position_x')::numeric,
        (v_item->>'position_y')::numeric,
        (v_item->>'position_z')::numeric,
        v_item->>'title',
        nullif(v_item->>'description', ''),
        coalesce((v_item->>'sort_order')::int, 0)
      );
    END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "rbac_internal"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
DECLARE
  v_item             jsonb;
  v_id               uuid;
  v_product_type     text;
  v_image_url        text;
  v_gallery          jsonb;
  v_pos_x            numeric;
  v_pos_y            numeric;
  v_title            text;
  v_callout_url      text;
  v_target_url       text;
  v_existing_target  text;     -- target_image_url yang sedang tersimpan di DB
  v_target_changed   boolean;  -- apakah target berubah dibandingkan DB
  v_target_is_valid  boolean;  -- apakah target baru ada dalam media produk
BEGIN
  -- ──────────────────────────────────────────────────────────────────────────
  -- Guard 1: Staff only
  -- ──────────────────────────────────────────────────────────────────────────
  IF NOT public.is_staff() THEN
    RAISE EXCEPTION 'Akses ditolak. Hanya staff yang dapat mengelola hotspot foto produk.';
  END IF;

  -- ──────────────────────────────────────────────────────────────────────────
  -- Guard 2: Payload harus berupa JSON array
  -- ──────────────────────────────────────────────────────────────────────────
  IF p_hotspots IS NULL OR jsonb_typeof(p_hotspots) <> 'array' THEN
    RAISE EXCEPTION 'Data photo hotspot tidak valid: harus berupa JSON array.';
  END IF;

  -- ──────────────────────────────────────────────────────────────────────────
  -- Guard 3: Produk harus ada, tidak deleted, dan bertipe b2b_system.
  --          Status published TIDAK diwajibkan agar admin dapat mengedit
  --          produk yang masih draft.
  --          Muat image_url & gallery untuk validasi media ownership (Guard 4).
  -- ──────────────────────────────────────────────────────────────────────────
  SELECT product_type, image_url, gallery
    INTO v_product_type, v_image_url, v_gallery
    FROM public.products
   WHERE id         = p_product_id
     AND deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan atau telah dihapus.';
  END IF;

  IF v_product_type <> 'b2b_system' THEN
    RAISE EXCEPTION 'Photo hotspot hanya tersedia untuk produk B2B System.';
  END IF;

  -- Pastikan gallery adalah JSON array (guard against NULL/malformed)
  IF v_gallery IS NULL OR jsonb_typeof(v_gallery) <> 'array' THEN
    v_gallery := '[]'::jsonb;
  END IF;

  -- ──────────────────────────────────────────────────────────────────────────
  -- Step 1: SOFT DELETE hotspot yang tidak ada dalam payload baru.
  --         Hotspot orphan (target foto sudah dihapus dari galeri) yang
  --         sengaja dimasukkan kembali dalam payload TIDAK dihapus.
  -- ──────────────────────────────────────────────────────────────────────────
  UPDATE public.product_photo_hotspots
     SET deleted_at = now(),
         is_active  = false
   WHERE product_id = p_product_id
     AND deleted_at IS NULL
     AND id NOT IN (
           SELECT (item->>'id')::uuid
             FROM jsonb_array_elements(p_hotspots) AS item
            WHERE item->>'id' IS NOT NULL
              AND item->>'id' <> ''
         );

  -- ──────────────────────────────────────────────────────────────────────────
  -- Step 2: UPSERT — UPDATE existing rows, INSERT new rows
  -- ──────────────────────────────────────────────────────────────────────────
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_hotspots)
  LOOP
    v_id          := nullif(v_item->>'id', '')::uuid;
    v_pos_x       := (v_item->>'position_x')::numeric;
    v_pos_y       := (v_item->>'position_y')::numeric;
    v_title       := btrim(coalesce(v_item->>'title', ''));
    v_callout_url := btrim(coalesce(v_item->>'callout_image_url', ''));
    v_target_url  := btrim(coalesce(v_item->>'target_image_url', ''));

    -- Validasi rentang koordinat
    IF v_pos_x < 0 OR v_pos_x > 100 THEN
      RAISE EXCEPTION 'position_x harus antara 0 dan 100 (diterima: %).', v_pos_x;
    END IF;
    IF v_pos_y < 0 OR v_pos_y > 100 THEN
      RAISE EXCEPTION 'position_y harus antara 0 dan 100 (diterima: %).', v_pos_y;
    END IF;

    -- Validasi field wajib
    IF length(v_title) = 0 THEN
      RAISE EXCEPTION 'Judul hotspot tidak boleh kosong.';
    END IF;
    IF length(v_callout_url) = 0 THEN
      RAISE EXCEPTION 'Foto callout hotspot wajib diunggah.';
    END IF;
    IF length(v_target_url) = 0 THEN
      RAISE EXCEPTION 'URL foto target hotspot wajib diisi.';
    END IF;

    -- ────────────────────────────────────────────────────────────────────────
    -- Guard 4: Media Ownership Validation
    --
    -- Helper: apakah v_target_url valid dalam media produk saat ini?
    --   valid = (v_target_url = v_image_url)
    --           OR (v_target_url ada dalam v_gallery sebagai string element)
    -- ────────────────────────────────────────────────────────────────────────
    v_target_is_valid := (
      v_target_url = coalesce(v_image_url, '')
      OR v_gallery @> jsonb_build_array(v_target_url)
    );

    IF v_id IS NOT NULL THEN
      -- ── UPDATE path ────────────────────────────────────────────────────────

      -- Guard 5: Cross-product mutation protection
      SELECT target_image_url
        INTO v_existing_target
        FROM public.product_photo_hotspots
       WHERE id         = v_id
         AND product_id = p_product_id;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Hotspot ID % tidak ditemukan atau bukan milik produk ini.', v_id;
      END IF;

      -- Apakah target_image_url berubah dibanding yang tersimpan?
      v_target_changed := (v_target_url IS DISTINCT FROM v_existing_target);

      IF v_target_changed THEN
        -- Target berubah → target BARU wajib ada di media produk saat ini.
        -- Ini mencegah assignment arbitrary URL sekaligus memungkinkan
        -- reassignment hotspot orphan ke foto lain yang valid.
        IF NOT v_target_is_valid THEN
          RAISE EXCEPTION
            'URL foto target "%" tidak ditemukan di media produk ini. '
            'Pilih salah satu foto yang sudah diunggah.',
            v_target_url;
        END IF;
      END IF;
      -- Jika target TIDAK berubah: izinkan meski foto sudah tidak ada
      -- di media produk (orphan preservation).

      -- UPDATE existing hotspot (termasuk un-delete jika sebelumnya soft-deleted)
      UPDATE public.product_photo_hotspots
         SET target_image_url  = v_target_url,
             position_x        = v_pos_x,
             position_y        = v_pos_y,
             title             = v_title,
             description       = nullif(v_item->>'description', ''),
             callout_image_url = v_callout_url,
             sort_order        = coalesce((v_item->>'sort_order')::int, 0),
             is_active         = true,
             deleted_at        = null,
             updated_at        = now()
       WHERE id         = v_id
         AND product_id = p_product_id;

    ELSE
      -- ── INSERT path ────────────────────────────────────────────────────────
      -- Hotspot baru: target WAJIB ada di media produk saat ini.
      IF NOT v_target_is_valid THEN
        RAISE EXCEPTION
          'URL foto target "%" tidak ditemukan di media produk ini. '
          'Pilih salah satu foto yang sudah diunggah.',
          v_target_url;
      END IF;

      INSERT INTO public.product_photo_hotspots
        (product_id, target_image_url, position_x, position_y,
         title, description, callout_image_url, sort_order)
      VALUES (
        p_product_id,
        v_target_url,
        v_pos_x,
        v_pos_y,
        v_title,
        nullif(v_item->>'description', ''),
        v_callout_url,
        coalesce((v_item->>'sort_order')::int, 0)
      );
    END IF;
  END LOOP;
END;
$$;


ALTER FUNCTION "rbac_internal"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "rbac_internal"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_item jsonb;
  v_id   uuid;
begin
  -- DEFENSE-IN-DEPTH: guard staf (server action sudah check getAdminUser(),
  -- tapi RPC bisa dipanggil langsung dari browser oleh user login apapun)
  if not public.is_staff() then
    raise exception 'Akses ditolak. Hanya staff yang dapat mengelola varian produk.';
  end if;

  -- guard input valid
  if p_variants is null or jsonb_typeof(p_variants) <> 'array' then
    raise exception 'Data varian tidak valid.';
  end if;

  -- guard: produk harus ada
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Produk tidak ditemukan.';
  end if;

  -- 1. SOFT DELETE: varian existing yang tidak ada di list baru
  update public.product_variants
     set deleted_at = now(),
         is_active  = false
   where product_id = p_product_id
     and deleted_at is null
     and id not in (
       select (item->>'id')::uuid
         from jsonb_array_elements(p_variants) as item
        where item->>'id' is not null and item->>'id' != ''
     );

  -- 2. UPSERT: INSERT baru + UPDATE existing
  for v_item in select * from jsonb_array_elements(p_variants)
  loop
    v_id := nullif(v_item->>'id', '')::uuid;

    if v_id is not null then
      -- UPDATE existing row
      update public.product_variants
         set label          = v_item->>'label',
             sku            = nullif(v_item->>'sku', ''),
             price_override = case
                                when v_item->>'price_override' = '' then null
                                else (v_item->>'price_override')::numeric
                              end,
             stock          = (v_item->>'stock')::int,
             variant_group  = nullif(v_item->>'variant_group', ''),
             sort_order     = coalesce((v_item->>'sort_order')::int, 0),
             is_active      = true,
             deleted_at     = null,
             updated_at     = now()
       where id = v_id
         and product_id = p_product_id;
    else
      -- INSERT baru
      insert into public.product_variants
        (product_id, label, sku, price_override, stock, variant_group, sort_order)
      values (
        p_product_id,
        v_item->>'label',
        nullif(v_item->>'sku', ''),
        case
          when v_item->>'price_override' = '' then null
          else (v_item->>'price_override')::numeric
        end,
        (v_item->>'stock')::int,
        nullif(v_item->>'variant_group', ''),
        coalesce((v_item->>'sort_order')::int, 0)
      );
    end if;
  end loop;
end;
$$;


ALTER FUNCTION "rbac_internal"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") OWNER TO "postgres";

SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."ai_chat_sessions" (
    "session_id" "text" NOT NULL,
    "message_count" integer DEFAULT 0 NOT NULL,
    "window_started_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."ai_chat_sessions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."articles" (
    "id" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "badge" "text",
    "badge_color" "text",
    "category" "text",
    "date" "text",
    "title" "text" NOT NULL,
    "excerpt" "text",
    "content" "text",
    "image_url" "text",
    "featured" boolean DEFAULT false NOT NULL,
    "is_visible" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."articles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."audit_log" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid",
    "user_email" "text",
    "action" "text" NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "text",
    "details" "jsonb",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."audit_log" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."brands" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "segment" "text",
    "segment_color" "text",
    "tagline" "text",
    "description" "text",
    "accent_color" "text",
    "logo_light" "text",
    "logo_dark" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "brands_segment_check" CHECK (("segment" = ANY (ARRAY['HSE'::"text", 'ENV'::"text", 'Platform'::"text", 'Lab'::"text"])))
);


ALTER TABLE "public"."brands" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."careers" (
    "id" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "title" "text" NOT NULL,
    "department" "text" NOT NULL,
    "location" "text" NOT NULL,
    "type" "text" NOT NULL,
    "type_badge_color" "text" DEFAULT 'green'::"text" NOT NULL,
    "summary" "text",
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "responsibilities" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "requirements" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "benefits" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "careers_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'closed'::"text"]))),
    CONSTRAINT "careers_type_badge_color_check" CHECK (("type_badge_color" = ANY (ARRAY['green'::"text", 'purple'::"text", 'blue'::"text"])))
);


ALTER TABLE "public"."careers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."contact_messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "full_name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "company" "text",
    "industry" "text",
    "message" "text" NOT NULL,
    "status" "text" DEFAULT 'new'::"text" NOT NULL,
    "internal_note" "text",
    "is_read" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "category" "text" DEFAULT 'general'::"text" NOT NULL,
    "product_name" "text",
    "product_slug" "text",
    CONSTRAINT "contact_messages_category_check" CHECK (("category" = ANY (ARRAY['general'::"text", 'custom_request'::"text"]))),
    CONSTRAINT "contact_messages_status_check" CHECK (("status" = ANY (ARRAY['new'::"text", 'followed_up'::"text", 'done'::"text"])))
);


ALTER TABLE "public"."contact_messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."distribution_entities" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "legal_name" "text",
    "short_name" "text",
    "distribution_type" "text" NOT NULL,
    "parent_id" "uuid",
    "market_segment" "text",
    "region_label" "text",
    "city" "text",
    "province" "text",
    "address" "text",
    "phone" "text",
    "email" "text",
    "website_url" "text",
    "contact_name" "text",
    "logo_url" "text",
    "description" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "distribution_entities_name_check" CHECK (("length"("btrim"("name")) > 0)),
    CONSTRAINT "distribution_entities_parent_check" CHECK ((("parent_id" IS NULL) OR ("parent_id" <> "id"))),
    CONSTRAINT "distribution_entities_sort_order_check" CHECK (("sort_order" >= 0)),
    CONSTRAINT "distribution_entities_type_check" CHECK (("distribution_type" = ANY (ARRAY['group_distribution'::"text", 'distributor'::"text", 'sub_distributor'::"text"])))
);


ALTER TABLE "public"."distribution_entities" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."document_download_leads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "document_id" "uuid" NOT NULL,
    "full_name" "text" NOT NULL,
    "work_email" "text" NOT NULL,
    "company_name" "text" NOT NULL,
    "phone_number" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."document_download_leads" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."group_companies" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "legal_name" "text",
    "logo_url" "text",
    "url" "text",
    "is_visible" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."group_companies" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."media_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "storage_path" "text" NOT NULL,
    "file_name" "text",
    "mime_type" "text",
    "size_bytes" bigint,
    "width" integer,
    "height" integer,
    "alt_text" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."media_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."newsletter_subscribers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "email" "text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "unsubscribed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."newsletter_subscribers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."order_items" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_id" "uuid" NOT NULL,
    "product_id" "text",
    "product_name" "text" DEFAULT ''::"text" NOT NULL,
    "sku" "text",
    "variant" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "unit_price" numeric(14,2) DEFAULT 0 NOT NULL,
    "quantity" integer DEFAULT 1 NOT NULL,
    "weight_grams" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "variant_id" "uuid",
    "variant_label" "text",
    CONSTRAINT "order_items_quantity_check" CHECK (("quantity" > 0))
);


ALTER TABLE "public"."order_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."orders" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "order_code" "text" NOT NULL,
    "customer_name" "text" NOT NULL,
    "customer_email" "text",
    "customer_phone" "text",
    "shipping_address" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "subtotal" numeric(14,2) DEFAULT 0 NOT NULL,
    "shipping_cost" numeric(14,2) DEFAULT 0 NOT NULL,
    "total" numeric(14,2) DEFAULT 0 NOT NULL,
    "payment_method" "text",
    "payment_status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "tracking_courier" "text",
    "tracking_number" "text",
    "notes" "text",
    "cancel_reason" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    "midtrans_order_id" "text",
    "midtrans_redirect_url" "text",
    "paid_at" timestamp with time zone,
    "user_id" "uuid",
    "midtrans_payment_type" "text",
    "shipping_total_weight_g" bigint,
    "shipping_zone_id" "uuid",
    "shipping_rate_id" "uuid",
    "midtrans_init_state" "text" DEFAULT 'idle'::"text" NOT NULL,
    "midtrans_init_claim_id" "uuid",
    "midtrans_init_claimed_at" timestamp with time zone,
    "midtrans_init_reason" "text",
    "checkout_idempotency_key" "uuid",
    "checkout_request_fingerprint" "text",
    CONSTRAINT "orders_checkout_idempotency_pair_check" CHECK (((("checkout_idempotency_key" IS NULL) AND ("checkout_request_fingerprint" IS NULL)) OR (("checkout_idempotency_key" IS NOT NULL) AND ("user_id" IS NOT NULL) AND ("checkout_request_fingerprint" IS NOT NULL) AND ("checkout_request_fingerprint" ~ '^[0-9a-f]{64}$'::"text")))),
    CONSTRAINT "orders_midtrans_init_claim_pair_check" CHECK (((("midtrans_init_claim_id" IS NULL) AND ("midtrans_init_claimed_at" IS NULL)) OR (("midtrans_init_claim_id" IS NOT NULL) AND ("midtrans_init_claimed_at" IS NOT NULL)))),
    CONSTRAINT "orders_midtrans_init_compensated_check" CHECK ((("midtrans_init_state" <> 'compensated'::"text") OR ((NOT ("payment_method" IS DISTINCT FROM 'midtrans'::"text")) AND (NOT ("status" IS DISTINCT FROM 'cancelled'::"text")) AND ("midtrans_init_claim_id" IS NOT NULL) AND ("midtrans_order_id" IS NULL) AND ("midtrans_redirect_url" IS NULL) AND ("midtrans_init_reason" IS NOT NULL) AND ("midtrans_init_reason" = ANY (ARRAY['local_preflight'::"text", 'amount_invalid'::"text", 'provider_rejected'::"text"]))))),
    CONSTRAINT "orders_midtrans_init_initializing_check" CHECK ((("midtrans_init_state" <> 'initializing'::"text") OR (("midtrans_init_claim_id" IS NOT NULL) AND ("midtrans_init_claimed_at" IS NOT NULL) AND ("midtrans_init_reason" IS NULL)))),
    CONSTRAINT "orders_midtrans_init_ready_check" CHECK ((("midtrans_init_state" <> 'ready'::"text") OR ((NOT ("payment_method" IS DISTINCT FROM 'midtrans'::"text")) AND (NOT ("midtrans_order_id" IS DISTINCT FROM "order_code")) AND ("midtrans_redirect_url" IS NOT NULL) AND ("char_length"("midtrans_redirect_url") <= 2048) AND ("midtrans_redirect_url" ~ '^https://app([.]sandbox)?[.]midtrans[.]com/snap/'::"text") AND ("midtrans_redirect_url" !~ '[#[:cntrl:]]'::"text") AND ("midtrans_init_reason" IS NULL)))),
    CONSTRAINT "orders_midtrans_init_reason_check" CHECK ((("midtrans_init_reason" IS NULL) OR ("midtrans_init_reason" = ANY (ARRAY['legacy_unverified'::"text", 'transport_unknown'::"text", 'provider_unpersisted'::"text", 'server_interrupted'::"text", 'local_preflight'::"text", 'amount_invalid'::"text", 'provider_rejected'::"text"])))),
    CONSTRAINT "orders_midtrans_init_state_check" CHECK (("midtrans_init_state" = ANY (ARRAY['idle'::"text", 'initializing'::"text", 'unknown'::"text", 'ready'::"text", 'compensated'::"text"]))),
    CONSTRAINT "orders_midtrans_init_unknown_check" CHECK ((("midtrans_init_state" <> 'unknown'::"text") OR (("midtrans_init_reason" IS NOT NULL) AND ((NOT ("midtrans_init_reason" IS DISTINCT FROM 'legacy_unverified'::"text")) OR (("midtrans_init_reason" = ANY (ARRAY['transport_unknown'::"text", 'provider_unpersisted'::"text", 'server_interrupted'::"text"])) AND ("midtrans_init_claim_id" IS NOT NULL) AND ("midtrans_init_claimed_at" IS NOT NULL)))))),
    CONSTRAINT "orders_payment_method_check" CHECK (("payment_method" = ANY (ARRAY['transfer'::"text", 'cod'::"text", 'midtrans'::"text"]))),
    CONSTRAINT "orders_payment_status_check" CHECK (("payment_status" = ANY (ARRAY['unpaid'::"text", 'pending'::"text", 'paid'::"text", 'failed'::"text", 'refunded'::"text"]))),
    CONSTRAINT "orders_shipping_evidence_complete_check" CHECK (((("shipping_total_weight_g" IS NULL) AND ("shipping_zone_id" IS NULL) AND ("shipping_rate_id" IS NULL)) OR (("shipping_total_weight_g" IS NOT NULL) AND ("shipping_zone_id" IS NOT NULL) AND ("shipping_rate_id" IS NOT NULL)))),
    CONSTRAINT "orders_shipping_weight_positive_check" CHECK ((("shipping_total_weight_g" IS NULL) OR ("shipping_total_weight_g" > 0))),
    CONSTRAINT "orders_status_check" CHECK ((("status" IS NULL) OR ("status" = ANY (ARRAY['pending'::"text", 'processing'::"text", 'shipped'::"text", 'completed'::"text", 'cancelled'::"text"]))))
);


ALTER TABLE "public"."orders" OWNER TO "postgres";


COMMENT ON COLUMN "public"."orders"."midtrans_init_state" IS 'Lifecycle of the single guarded Midtrans Snap initialization attempt.';



COMMENT ON COLUMN "public"."orders"."midtrans_init_claim_id" IS 'Server-generated claim that owns finalize, unknown, or compensation transitions.';



COMMENT ON COLUMN "public"."orders"."checkout_idempotency_key" IS 'Browser-generated checkout intent UUID, unique per authenticated user.';



COMMENT ON COLUMN "public"."orders"."checkout_request_fingerprint" IS 'SHA-256 of canonical versioned checkout request identity.';



CREATE TABLE IF NOT EXISTS "public"."partners" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "short_name" "text",
    "logo_url" "text",
    "url" "text",
    "is_visible" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."partners" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_categories" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "color" "text"
);


ALTER TABLE "public"."product_categories" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_hotspots" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "text" NOT NULL,
    "position_x" numeric NOT NULL,
    "position_y" numeric NOT NULL,
    "position_z" numeric NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."product_hotspots" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_photo_hotspots" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "text" NOT NULL,
    "target_image_url" "text" NOT NULL,
    "position_x" numeric NOT NULL,
    "position_y" numeric NOT NULL,
    "title" "text" NOT NULL,
    "description" "text",
    "callout_image_url" "text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "chk_photo_hotspot_callout_url" CHECK (("length"("btrim"("callout_image_url")) > 0)),
    CONSTRAINT "chk_photo_hotspot_pos_x" CHECK ((("position_x" >= (0)::numeric) AND ("position_x" <= (100)::numeric))),
    CONSTRAINT "chk_photo_hotspot_pos_y" CHECK ((("position_y" >= (0)::numeric) AND ("position_y" <= (100)::numeric))),
    CONSTRAINT "chk_photo_hotspot_sort_order" CHECK (("sort_order" >= 0)),
    CONSTRAINT "chk_photo_hotspot_target_url" CHECK (("length"("btrim"("target_image_url")) > 0)),
    CONSTRAINT "chk_photo_hotspot_title" CHECK (("length"("btrim"("title")) > 0))
);


ALTER TABLE "public"."product_photo_hotspots" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_translations" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "text" NOT NULL,
    "locale" "text" NOT NULL,
    "name" "text",
    "description" "text",
    "features" "jsonb",
    "specs" "jsonb",
    "seo_title" "text",
    "seo_description" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "source_revision" integer NOT NULL,
    "version" integer DEFAULT 1 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_translations_blocks_check" CHECK ("public"."product_translation_blocks_valid"("features", "specs")),
    CONSTRAINT "product_translations_description_check" CHECK ((("description" IS NULL) OR (("length"("description") >= 1) AND ("length"("description") <= 20000) AND (NOT ("description" IS DISTINCT FROM "public"."normalize_product_translation_text"("description")))))),
    CONSTRAINT "product_translations_locale_check" CHECK (("locale" = ANY (ARRAY['en'::"text", 'zh-CN'::"text"]))),
    CONSTRAINT "product_translations_name_check" CHECK ((("name" IS NULL) OR (("length"("name") >= 1) AND ("length"("name") <= 500) AND (NOT ("name" IS DISTINCT FROM "public"."normalize_product_translation_text"("name")))))),
    CONSTRAINT "product_translations_published_content_check" CHECK ((("status" <> 'published'::"text") OR ("name" IS NOT NULL) OR ("description" IS NOT NULL) OR ("seo_title" IS NOT NULL) OR ("seo_description" IS NOT NULL) OR (("features" IS NOT NULL) AND ("jsonb_array_length"("features") > 0)) OR (("specs" IS NOT NULL) AND "jsonb_path_exists"("specs", '$[*]?(@."label" != null || @."value_text" != null)'::"jsonpath")))),
    CONSTRAINT "product_translations_seo_description_check" CHECK ((("seo_description" IS NULL) OR (("length"("seo_description") >= 1) AND ("length"("seo_description") <= 2000) AND (NOT ("seo_description" IS DISTINCT FROM "public"."normalize_product_translation_text"("seo_description")))))),
    CONSTRAINT "product_translations_seo_title_check" CHECK ((("seo_title" IS NULL) OR (("length"("seo_title") >= 1) AND ("length"("seo_title") <= 500) AND (NOT ("seo_title" IS DISTINCT FROM "public"."normalize_product_translation_text"("seo_title")))))),
    CONSTRAINT "product_translations_source_revision_check" CHECK (("source_revision" > 0)),
    CONSTRAINT "product_translations_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text"]))),
    CONSTRAINT "product_translations_version_check" CHECK (("version" > 0))
);


ALTER TABLE "public"."product_translations" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."product_variants" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "text" NOT NULL,
    "variant_group" "text",
    "label" "text" NOT NULL,
    "sku" "text",
    "price_override" numeric(14,2),
    "stock" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "deleted_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "product_variants_stock_check" CHECK (("stock" >= 0))
);


ALTER TABLE "public"."product_variants" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."products" (
    "id" "text" NOT NULL,
    "slug" "text" NOT NULL,
    "name" "text" NOT NULL,
    "brand_id" "text",
    "brand" "text" NOT NULL,
    "brand_color" "text",
    "category" "text" NOT NULL,
    "category_color" "text",
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "features" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "specs" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "image_url" "text",
    "gallery" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "related_ids" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "status" "text" DEFAULT 'published'::"text" NOT NULL,
    "seo_title" "text",
    "seo_description" "text",
    "og_image" "text",
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "product_type" "text" DEFAULT 'b2b_system'::"text" NOT NULL,
    "sku" "text",
    "price" numeric(14,2),
    "compare_at_price" numeric(14,2),
    "weight_grams" integer,
    "stock" integer DEFAULT 0 NOT NULL,
    "low_stock_threshold" integer DEFAULT 5 NOT NULL,
    "variants" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "is_store_visible" boolean DEFAULT true NOT NULL,
    "fulfillment_type" "text" DEFAULT 'ready_stock'::"text" NOT NULL,
    "brochure_url" "text",
    "model_3d_url" "text",
    "deleted_at" timestamp with time zone,
    "translation_source_revision" integer DEFAULT 1 NOT NULL,
    "min_purchase_qty" integer DEFAULT 1 NOT NULL,
    "unit" "text",
    "length" numeric,
    "width" numeric,
    "height" numeric,
    "dimension_unit" "text",
    "dimensions_note" "text",
    CONSTRAINT "products_compare_at_price_check" CHECK (("compare_at_price" >= (0)::numeric)),
    CONSTRAINT "products_dimension_consistency_check" CHECK (
CASE
    WHEN (("length" IS NULL) AND ("width" IS NULL) AND ("height" IS NULL)) THEN ("dimension_unit" IS NULL)
    ELSE ("dimension_unit" IS NOT NULL)
END),
    CONSTRAINT "products_dimension_unit_check" CHECK ((("dimension_unit" IS NULL) OR ("dimension_unit" = ANY (ARRAY['mm'::"text", 'cm'::"text", 'm'::"text"])))),
    CONSTRAINT "products_dimensions_note_check" CHECK ((("dimensions_note" IS NULL) OR (("char_length"("dimensions_note") >= 1) AND ("char_length"("dimensions_note") <= 2000) AND ("dimensions_note" = "btrim"("dimensions_note")) AND ("dimensions_note" !~ '[---]'::"text")))),
    CONSTRAINT "products_fulfillment_type_check" CHECK (("fulfillment_type" = ANY (ARRAY['ready_stock'::"text", 'custom_request'::"text", 'third_party'::"text"]))),
    CONSTRAINT "products_height_check" CHECK ((("height" IS NULL) OR (("height" > (0)::numeric) AND ("height" <= 999999999.999) AND ("scale"("height") <= 3)))),
    CONSTRAINT "products_length_check" CHECK ((("length" IS NULL) OR (("length" > (0)::numeric) AND ("length" <= 999999999.999) AND ("scale"("length") <= 3)))),
    CONSTRAINT "products_low_stock_threshold_check" CHECK (("low_stock_threshold" >= 0)),
    CONSTRAINT "products_min_purchase_qty_check" CHECK ((("min_purchase_qty" >= 1) AND ("min_purchase_qty" <= 999))),
    CONSTRAINT "products_price_check" CHECK (("price" >= (0)::numeric)),
    CONSTRAINT "products_product_type_check" CHECK (("product_type" = ANY (ARRAY['b2b_system'::"text", 'sparepart'::"text"]))),
    CONSTRAINT "products_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text"]))),
    CONSTRAINT "products_stock_check" CHECK (("stock" >= 0)),
    CONSTRAINT "products_translation_source_revision_positive" CHECK (("translation_source_revision" > 0)),
    CONSTRAINT "products_unit_check" CHECK ((("unit" IS NULL) OR (("char_length"("unit") >= 1) AND ("char_length"("unit") <= 50) AND ("unit" = "btrim"("unit")) AND ("unit" !~ '[--]'::"text")))),
    CONSTRAINT "products_weight_grams_check" CHECK (("weight_grams" >= 0)),
    CONSTRAINT "products_width_check" CHECK ((("width" IS NULL) OR (("width" > (0)::numeric) AND ("width" <= 999999999.999) AND ("scale"("width") <= 3))))
);


ALTER TABLE "public"."products" OWNER TO "postgres";


COMMENT ON COLUMN "public"."products"."min_purchase_qty" IS 'Integer lower bound per product + variant checkout line; not an order multiple. B2B: procurement information.';



COMMENT ON COLUMN "public"."products"."unit" IS 'Canonical sale unit: price, stock and weight_grams describe one quantity. No fractional quantity or package-content inference.';



COMMENT ON COLUMN "public"."products"."dimensions_note" IS 'Canonical Indonesian dimension note; may coexist with structured dimensions or stand alone.';



CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "email" "text",
    "full_name" "text",
    "role" "text" DEFAULT 'customer'::"text" NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "profiles_role_check" CHECK (("role" = ANY (ARRAY['super_admin'::"text", 'admin'::"text", 'staff'::"text", 'editor'::"text", 'customer'::"text"])))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."quotation_requests" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "rfq_code" "text" NOT NULL,
    "product_id" "text",
    "company_name" "text" NOT NULL,
    "pic_name" "text" NOT NULL,
    "email" "text" NOT NULL,
    "phone_number" "text" NOT NULL,
    "estimated_quantity" integer NOT NULL,
    "target_date" "date",
    "notes" "text",
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "deleted_at" timestamp with time zone,
    CONSTRAINT "quotation_requests_estimated_quantity_check" CHECK (("estimated_quantity" > 0)),
    CONSTRAINT "quotation_requests_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'reviewed'::"text", 'quoted'::"text", 'rejected'::"text"])))
);


ALTER TABLE "public"."quotation_requests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."research_portfolios" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "title" "text" NOT NULL,
    "summary" "text" DEFAULT ''::"text" NOT NULL,
    "description" "text" DEFAULT ''::"text" NOT NULL,
    "entry_kind" "text" DEFAULT 'portfolio'::"text" NOT NULL,
    "category_label" "text",
    "organization_name" "text",
    "image_url" "text",
    "image_alt" "text",
    "image_caption" "text",
    "source_reference" "text",
    "status" "text" DEFAULT 'draft'::"text" NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "research_portfolios_category_label_check" CHECK ((("category_label" IS NULL) OR ("char_length"("category_label") <= 80))),
    CONSTRAINT "research_portfolios_description_check" CHECK (("char_length"("description") <= 10000)),
    CONSTRAINT "research_portfolios_entry_kind_check" CHECK (("entry_kind" = ANY (ARRAY['portfolio'::"text", 'collaboration'::"text", 'trademark'::"text"]))),
    CONSTRAINT "research_portfolios_image_alt_check" CHECK ((("image_alt" IS NULL) OR ("char_length"("image_alt") <= 200))),
    CONSTRAINT "research_portfolios_image_caption_check" CHECK ((("image_caption" IS NULL) OR ("char_length"("image_caption") <= 300))),
    CONSTRAINT "research_portfolios_image_url_check" CHECK ((("image_url" IS NULL) OR (("btrim"("image_url") <> ''::"text") AND ("char_length"("image_url") <= 2048)))),
    CONSTRAINT "research_portfolios_organization_name_check" CHECK ((("organization_name" IS NULL) OR ("char_length"("organization_name") <= 200))),
    CONSTRAINT "research_portfolios_published_image_alt" CHECK ((("status" <> 'published'::"text") OR ("image_url" IS NULL) OR (("image_alt" IS NOT NULL) AND ("image_alt" ~ '[^[:space:]]'::"text")))),
    CONSTRAINT "research_portfolios_published_summary" CHECK ((("status" <> 'published'::"text") OR ("summary" ~ '[^[:space:]]'::"text"))),
    CONSTRAINT "research_portfolios_sort_order_check" CHECK ((("sort_order" >= 0) AND ("sort_order" <= 9999))),
    CONSTRAINT "research_portfolios_source_reference_check" CHECK ((("source_reference" IS NULL) OR ("char_length"("source_reference") <= 300))),
    CONSTRAINT "research_portfolios_status_check" CHECK (("status" = ANY (ARRAY['draft'::"text", 'published'::"text"]))),
    CONSTRAINT "research_portfolios_summary_check" CHECK (("char_length"("summary") <= 500)),
    CONSTRAINT "research_portfolios_title_check" CHECK ((("title" ~ '[^[:space:]]'::"text") AND ("char_length"("title") <= 160)))
);


ALTER TABLE "public"."research_portfolios" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."revisions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "entity_type" "text" NOT NULL,
    "entity_id" "text" NOT NULL,
    "data" "jsonb" NOT NULL,
    "created_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."revisions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rfq_rate_limits" (
    "session_id" "text" NOT NULL,
    "submission_count" integer DEFAULT 0 NOT NULL,
    "window_started_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."rfq_rate_limits" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."shipping_rates" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "zone_id" "uuid" NOT NULL,
    "weight_from_g" integer NOT NULL,
    "weight_to_g" integer NOT NULL,
    "cost" numeric(14,2) NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    CONSTRAINT "shipping_rates_check" CHECK (("weight_to_g" > "weight_from_g")),
    CONSTRAINT "shipping_rates_positive_cost_check" CHECK (("cost" > (0)::numeric)),
    CONSTRAINT "shipping_rates_valid_weight_range_check" CHECK ((("weight_from_g" >= 0) AND ("weight_to_g" >= "weight_from_g"))),
    CONSTRAINT "shipping_rates_weight_from_g_check" CHECK (("weight_from_g" >= 0))
);


ALTER TABLE "public"."shipping_rates" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipping_rates" IS 'Tarif ongkir per rentang berat (gram) dalam satu zona; band non-overlap, lookup pakai weight_from_g <= berat order by weight_from_g desc limit 1 (berat melebihi band terakhir => cost band terakhir).';



CREATE TABLE IF NOT EXISTS "public"."shipping_zone_regions" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "zone_id" "uuid" NOT NULL,
    "province" "text" NOT NULL,
    "city" "text",
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "shipping_zone_regions_city_check" CHECK ((("city" IS NULL) OR ("btrim"("city") <> ''::"text"))),
    CONSTRAINT "shipping_zone_regions_province_check" CHECK (("btrim"("province") <> ''::"text"))
);


ALTER TABLE "public"."shipping_zone_regions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."shipping_zones" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "provinces" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "cities" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "is_active" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."shipping_zones" OWNER TO "postgres";


COMMENT ON TABLE "public"."shipping_zones" IS 'Zona pengiriman; alamat dicocokkan (lower, trim) ke provinsi ATAU kota zona.';



COMMENT ON COLUMN "public"."shipping_zones"."provinces" IS 'List provinsi (lower exact) milik zona.';



COMMENT ON COLUMN "public"."shipping_zones"."cities" IS 'List kota/kabupaten (lower exact) milik zona.';



CREATE TABLE IF NOT EXISTS "public"."site_settings" (
    "key" "text" NOT NULL,
    "value" "jsonb" NOT NULL,
    "updated_by" "uuid",
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."site_settings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."team_members" (
    "id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "role" "text" NOT NULL,
    "role_color" "text",
    "bio" "text",
    "image_url" "text",
    "is_visible" boolean DEFAULT true NOT NULL,
    "sort_order" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."team_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."technical_documents" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "product_id" "text" NOT NULL,
    "title" "text" NOT NULL,
    "file_type" "text" NOT NULL,
    "file_url" "text",
    "file_size_kb" integer,
    "requires_lead" boolean DEFAULT true NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "storage_path" "text",
    CONSTRAINT "technical_documents_file_type_check" CHECK (("file_type" = ANY (ARRAY['datasheet'::"text", 'manual'::"text", 'cad_3d'::"text", 'certificate'::"text", 'software_firmware'::"text"]))),
    CONSTRAINT "technical_documents_storage_model_check" CHECK (((("requires_lead" = true) AND (NULLIF("btrim"("storage_path"), ''::"text") IS NOT NULL) AND ("file_url" IS NULL)) OR (("requires_lead" = false) AND (NULLIF("btrim"("file_url"), ''::"text") IS NOT NULL) AND ("storage_path" IS NULL))))
);


ALTER TABLE "public"."technical_documents" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."whatsapp_leads" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "source" "text",
    "product_slug" "text",
    "page_path" "text",
    "target_phone" "text",
    "user_agent" "text",
    "referrer" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."whatsapp_leads" OWNER TO "postgres";


ALTER TABLE ONLY "public"."ai_chat_sessions"
    ADD CONSTRAINT "ai_chat_sessions_pkey" PRIMARY KEY ("session_id");



ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."articles"
    ADD CONSTRAINT "articles_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."audit_log"
    ADD CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."brands"
    ADD CONSTRAINT "brands_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."careers"
    ADD CONSTRAINT "careers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."careers"
    ADD CONSTRAINT "careers_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."contact_messages"
    ADD CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."distribution_entities"
    ADD CONSTRAINT "distribution_entities_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."document_download_leads"
    ADD CONSTRAINT "document_download_leads_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."group_companies"
    ADD CONSTRAINT "group_companies_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."media_items"
    ADD CONSTRAINT "media_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."media_items"
    ADD CONSTRAINT "media_items_storage_path_key" UNIQUE ("storage_path");



ALTER TABLE ONLY "public"."newsletter_subscribers"
    ADD CONSTRAINT "newsletter_subscribers_email_key" UNIQUE ("email");



ALTER TABLE ONLY "public"."newsletter_subscribers"
    ADD CONSTRAINT "newsletter_subscribers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_order_code_key" UNIQUE ("order_code");



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."partners"
    ADD CONSTRAINT "partners_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_categories"
    ADD CONSTRAINT "product_categories_name_key" UNIQUE ("name");



ALTER TABLE ONLY "public"."product_categories"
    ADD CONSTRAINT "product_categories_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_hotspots"
    ADD CONSTRAINT "product_hotspots_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_photo_hotspots"
    ADD CONSTRAINT "product_photo_hotspots_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_translations"
    ADD CONSTRAINT "product_translations_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."product_translations"
    ADD CONSTRAINT "product_translations_product_locale_key" UNIQUE ("product_id", "locale");



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_slug_key" UNIQUE ("slug");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quotation_requests"
    ADD CONSTRAINT "quotation_requests_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."quotation_requests"
    ADD CONSTRAINT "quotation_requests_rfq_code_key" UNIQUE ("rfq_code");



ALTER TABLE ONLY "public"."research_portfolios"
    ADD CONSTRAINT "research_portfolios_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."revisions"
    ADD CONSTRAINT "revisions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."rfq_rate_limits"
    ADD CONSTRAINT "rfq_rate_limits_pkey" PRIMARY KEY ("session_id");



ALTER TABLE ONLY "public"."shipping_rates"
    ADD CONSTRAINT "shipping_rates_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shipping_rates"
    ADD CONSTRAINT "shipping_rates_zone_id_id_key" UNIQUE ("zone_id", "id");



ALTER TABLE ONLY "public"."shipping_zone_regions"
    ADD CONSTRAINT "shipping_zone_regions_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."shipping_zones"
    ADD CONSTRAINT "shipping_zones_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."site_settings"
    ADD CONSTRAINT "site_settings_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."team_members"
    ADD CONSTRAINT "team_members_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."technical_documents"
    ADD CONSTRAINT "technical_documents_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."whatsapp_leads"
    ADD CONSTRAINT "whatsapp_leads_pkey" PRIMARY KEY ("id");



CREATE UNIQUE INDEX "distribution_entities_name_active_key" ON "public"."distribution_entities" USING "btree" ("lower"("btrim"("name"))) WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_audit_created" ON "public"."audit_log" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_careers_status" ON "public"."careers" USING "btree" ("status");



CREATE INDEX "idx_distribution_entities_parent" ON "public"."distribution_entities" USING "btree" ("parent_id");



CREATE INDEX "idx_distribution_entities_public" ON "public"."distribution_entities" USING "btree" ("sort_order", "name") WHERE (("is_active" = true) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_docleads_doc" ON "public"."document_download_leads" USING "btree" ("document_id");



CREATE INDEX "idx_leads_created" ON "public"."whatsapp_leads" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_order_items_order" ON "public"."order_items" USING "btree" ("order_id");



CREATE INDEX "idx_order_items_variant_id" ON "public"."order_items" USING "btree" ("variant_id") WHERE ("variant_id" IS NOT NULL);



CREATE INDEX "idx_orders_created" ON "public"."orders" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_orders_deleted_at" ON "public"."orders" USING "btree" ("deleted_at");



CREATE INDEX "idx_orders_midtrans_order" ON "public"."orders" USING "btree" ("midtrans_order_id") WHERE ("midtrans_order_id" IS NOT NULL);



CREATE INDEX "idx_orders_midtrans_payment_type" ON "public"."orders" USING "btree" ("midtrans_payment_type") WHERE ("midtrans_payment_type" IS NOT NULL);



CREATE INDEX "idx_orders_status" ON "public"."orders" USING "btree" ("status", "created_at" DESC);



CREATE INDEX "idx_orders_user_id" ON "public"."orders" USING "btree" ("user_id");



CREATE INDEX "idx_product_hotspots_active" ON "public"."product_hotspots" USING "btree" ("product_id", "sort_order") WHERE (("is_active" = true) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_product_hotspots_product_id" ON "public"."product_hotspots" USING "btree" ("product_id");



CREATE INDEX "idx_product_photo_hotspots_active" ON "public"."product_photo_hotspots" USING "btree" ("product_id", "target_image_url", "sort_order") WHERE (("is_active" = true) AND ("deleted_at" IS NULL));



CREATE INDEX "idx_product_photo_hotspots_product_id" ON "public"."product_photo_hotspots" USING "btree" ("product_id");



CREATE INDEX "idx_product_variants_active" ON "public"."product_variants" USING "btree" ("product_id") WHERE (("is_active" = true) AND ("deleted_at" IS NULL));



CREATE UNIQUE INDEX "idx_product_variants_product_group_label" ON "public"."product_variants" USING "btree" ("product_id", COALESCE("variant_group", ''::"text"), "label") WHERE ("deleted_at" IS NULL);



CREATE INDEX "idx_product_variants_product_id" ON "public"."product_variants" USING "btree" ("product_id");



CREATE INDEX "idx_products_brand" ON "public"."products" USING "btree" ("brand");



CREATE INDEX "idx_products_brand_id" ON "public"."products" USING "btree" ("brand_id");



CREATE INDEX "idx_products_category" ON "public"."products" USING "btree" ("category");



CREATE INDEX "idx_products_deleted_at" ON "public"."products" USING "btree" ("deleted_at");



CREATE INDEX "idx_products_fulfillment" ON "public"."products" USING "btree" ("fulfillment_type", "is_active");



CREATE INDEX "idx_products_status" ON "public"."products" USING "btree" ("status", "is_active");



CREATE INDEX "idx_products_stock" ON "public"."products" USING "btree" ("product_type", "stock");



CREATE INDEX "idx_products_type" ON "public"."products" USING "btree" ("product_type", "is_active");



CREATE INDEX "idx_revisions_entity" ON "public"."revisions" USING "btree" ("entity_type", "entity_id", "created_at" DESC);



CREATE INDEX "idx_rfq_created" ON "public"."quotation_requests" USING "btree" ("created_at" DESC);



CREATE INDEX "idx_rfq_status" ON "public"."quotation_requests" USING "btree" ("status");



CREATE INDEX "idx_shipping_rates_zone_id" ON "public"."shipping_rates" USING "btree" ("zone_id");



CREATE INDEX "idx_techdocs_product" ON "public"."technical_documents" USING "btree" ("product_id");



CREATE UNIQUE INDEX "orders_checkout_user_key_uidx" ON "public"."orders" USING "btree" ("user_id", "checkout_idempotency_key") WHERE ("checkout_idempotency_key" IS NOT NULL);



CREATE INDEX "orders_shipping_rate_idx" ON "public"."orders" USING "btree" ("shipping_rate_id") WHERE ("shipping_rate_id" IS NOT NULL);



CREATE INDEX "orders_shipping_zone_idx" ON "public"."orders" USING "btree" ("shipping_zone_id") WHERE ("shipping_zone_id" IS NOT NULL);



CREATE INDEX "research_portfolios_public_order_idx" ON "public"."research_portfolios" USING "btree" ("sort_order", "id") WHERE ("status" = 'published'::"text");



CREATE INDEX "shipping_rates_active_zone_range_idx" ON "public"."shipping_rates" USING "btree" ("zone_id", "weight_from_g", "weight_to_g") WHERE ("is_active" = true);



CREATE INDEX "shipping_zone_regions_active_lookup_idx" ON "public"."shipping_zone_regions" USING "btree" ("lower"("btrim"("province")), "lower"("btrim"("city"))) WHERE ("is_active" = true);



CREATE UNIQUE INDEX "shipping_zone_regions_exact_city_uidx" ON "public"."shipping_zone_regions" USING "btree" ("lower"("btrim"("province")), "lower"("btrim"("city"))) WHERE (("city" IS NOT NULL) AND ("is_active" = true));



CREATE UNIQUE INDEX "shipping_zone_regions_province_uidx" ON "public"."shipping_zone_regions" USING "btree" ("lower"("btrim"("province"))) WHERE (("city" IS NULL) AND ("is_active" = true));



CREATE INDEX "shipping_zone_regions_zone_idx" ON "public"."shipping_zone_regions" USING "btree" ("zone_id");



CREATE OR REPLACE TRIGGER "orders_enforce_status_transition" BEFORE UPDATE OF "status" ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."enforce_order_status_transition"();



CREATE OR REPLACE TRIGGER "orders_protect_financial_fields" BEFORE UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."protect_order_financial_fields"();



CREATE OR REPLACE TRIGGER "orders_protect_midtrans_initialization_hold" BEFORE UPDATE OF "status", "payment_status", "payment_method", "deleted_at", "midtrans_init_state" ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."protect_midtrans_initialization_hold"();



CREATE OR REPLACE TRIGGER "orders_set_updated_at" BEFORE UPDATE ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "orders_tracking_version" BEFORE UPDATE OF "tracking_courier", "tracking_number" ON "public"."orders" FOR EACH ROW EXECUTE FUNCTION "public"."advance_order_tracking_version"();



CREATE OR REPLACE TRIGGER "product_translations_version_updated_at" BEFORE INSERT OR UPDATE ON "public"."product_translations" FOR EACH ROW EXECUTE FUNCTION "public"."advance_product_translation_version"();



CREATE OR REPLACE TRIGGER "products_translation_source_revision" BEFORE INSERT OR UPDATE ON "public"."products" FOR EACH ROW EXECUTE FUNCTION "public"."track_product_translation_source_revision"();



CREATE OR REPLACE TRIGGER "profiles_access_version" BEFORE UPDATE OF "role", "is_active" ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."advance_staff_access_version"();



CREATE OR REPLACE TRIGGER "research_portfolios_set_updated_at" BEFORE UPDATE ON "public"."research_portfolios" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "set_distribution_entities_updated_at" BEFORE UPDATE ON "public"."distribution_entities" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "set_product_hotspots_updated_at" BEFORE UPDATE ON "public"."product_hotspots" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "set_product_photo_hotspots_updated_at" BEFORE UPDATE ON "public"."product_photo_hotspots" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "set_product_variants_updated_at" BEFORE UPDATE ON "public"."product_variants" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "shipping_rates_prevent_overlap" BEFORE INSERT OR UPDATE OF "zone_id", "weight_from_g", "weight_to_g", "is_active" ON "public"."shipping_rates" FOR EACH ROW EXECUTE FUNCTION "public"."prevent_shipping_rate_overlap"();



CREATE OR REPLACE TRIGGER "shipping_rates_set_updated_at" BEFORE UPDATE ON "public"."shipping_rates" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "shipping_zone_regions_set_updated_at" BEFORE UPDATE ON "public"."shipping_zone_regions" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



CREATE OR REPLACE TRIGGER "shipping_zones_set_updated_at" BEFORE UPDATE ON "public"."shipping_zones" FOR EACH ROW EXECUTE FUNCTION "public"."set_updated_at"();



ALTER TABLE ONLY "public"."distribution_entities"
    ADD CONSTRAINT "distribution_entities_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."distribution_entities"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."document_download_leads"
    ADD CONSTRAINT "document_download_leads_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "public"."technical_documents"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."media_items"
    ADD CONSTRAINT "media_items_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."order_items"
    ADD CONSTRAINT "order_items_variant_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "public"."product_variants"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_shipping_rate_fk" FOREIGN KEY ("shipping_zone_id", "shipping_rate_id") REFERENCES "public"."shipping_rates"("zone_id", "id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_shipping_zone_fk" FOREIGN KEY ("shipping_zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."orders"
    ADD CONSTRAINT "orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."product_hotspots"
    ADD CONSTRAINT "product_hotspots_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_photo_hotspots"
    ADD CONSTRAINT "product_photo_hotspots_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_translations"
    ADD CONSTRAINT "product_translations_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."product_variants"
    ADD CONSTRAINT "product_variants_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE RESTRICT;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."products"
    ADD CONSTRAINT "products_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profiles"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."quotation_requests"
    ADD CONSTRAINT "quotation_requests_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."shipping_rates"
    ADD CONSTRAINT "shipping_rates_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."shipping_zone_regions"
    ADD CONSTRAINT "shipping_zone_regions_zone_id_fkey" FOREIGN KEY ("zone_id") REFERENCES "public"."shipping_zones"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."technical_documents"
    ADD CONSTRAINT "technical_documents_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE CASCADE;



ALTER TABLE "public"."ai_chat_sessions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."articles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "articles_public_select" ON "public"."articles" FOR SELECT USING ("is_visible");



CREATE POLICY "articles_staff_all" ON "public"."articles" USING ("public"."has_cms_capability"('content'::"text"));



ALTER TABLE "public"."audit_log" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "audit_staff_insert" ON "public"."audit_log" FOR INSERT WITH CHECK (("public"."has_cms_capability"('cms'::"text") AND ("user_id" = "auth"."uid"()) AND (COALESCE("user_email", ''::"text") = COALESCE(( SELECT "p"."email"
   FROM "public"."profiles" "p"
  WHERE ("p"."id" = "auth"."uid"())), ("auth"."jwt"() ->> 'email'::"text"), ''::"text")) AND ("action" <> ALL (ARRAY['staff_access_updated'::"text", 'staff_access_provisioned'::"text", 'order.tracking_updated'::"text"])) AND ("action" <> ALL (ARRAY['product.translation_saved'::"text", 'product.translation_published'::"text", 'product.translation_unpublished'::"text", 'product.translation_deleted'::"text"]))));



CREATE POLICY "audit_staff_select" ON "public"."audit_log" FOR SELECT USING ("public"."has_cms_capability"('audit'::"text"));



ALTER TABLE "public"."brands" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "brands_admin_delete" ON "public"."brands" FOR DELETE TO "authenticated" USING ("public"."is_admin"());



CREATE POLICY "brands_editorial_insert" ON "public"."brands" FOR INSERT TO "authenticated" WITH CHECK ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "brands_editorial_select" ON "public"."brands" FOR SELECT TO "authenticated" USING ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "brands_editorial_update" ON "public"."brands" FOR UPDATE TO "authenticated" USING ("public"."has_cms_capability"('content'::"text")) WITH CHECK ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "brands_operational_select" ON "public"."brands" FOR SELECT TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "brands_public_select" ON "public"."brands" FOR SELECT USING ("is_active");



ALTER TABLE "public"."careers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "careers_public_select" ON "public"."careers" FOR SELECT USING (("status" = 'open'::"text"));



CREATE POLICY "careers_staff_all" ON "public"."careers" USING ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "categories_public_select" ON "public"."product_categories" FOR SELECT USING (true);



CREATE POLICY "categories_staff_all" ON "public"."product_categories" USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."contact_messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."distribution_entities" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "distribution_entities_public_select" ON "public"."distribution_entities" FOR SELECT TO "authenticated", "anon" USING ((("is_active" = true) AND ("deleted_at" IS NULL)));



CREATE POLICY "distribution_entities_staff_insert" ON "public"."distribution_entities" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_cms_capability"('content'::"text") AS "is_staff"));



CREATE POLICY "distribution_entities_staff_select" ON "public"."distribution_entities" FOR SELECT TO "authenticated" USING (( SELECT "public"."has_cms_capability"('content'::"text") AS "is_staff"));



CREATE POLICY "distribution_entities_staff_update" ON "public"."distribution_entities" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_cms_capability"('content'::"text") AS "is_staff")) WITH CHECK (( SELECT "public"."has_cms_capability"('content'::"text") AS "is_staff"));



CREATE POLICY "docleads_staff_all" ON "public"."document_download_leads" TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text")) WITH CHECK ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "docleads_staff_select" ON "public"."document_download_leads" FOR SELECT TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."document_download_leads" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."group_companies" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "groups_public_select" ON "public"."group_companies" FOR SELECT USING ("is_visible");



CREATE POLICY "groups_staff_all" ON "public"."group_companies" USING ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "leads_staff_select" ON "public"."whatsapp_leads" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."media_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "media_staff_all" ON "public"."media_items" USING ("public"."can_manage_cms_media"("storage_path")) WITH CHECK ("public"."can_manage_cms_media"("storage_path"));



CREATE POLICY "messages_staff_all" ON "public"."contact_messages" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "messages_staff_select" ON "public"."contact_messages" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."newsletter_subscribers" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."order_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "order_items_select_own" ON "public"."order_items" FOR SELECT TO "authenticated" USING ((EXISTS ( SELECT 1
   FROM "public"."orders" "o"
  WHERE (("o"."id" = "order_items"."order_id") AND ("o"."user_id" = ( SELECT "auth"."uid"() AS "uid")) AND ("o"."deleted_at" IS NULL)))));



CREATE POLICY "order_items_staff_all" ON "public"."order_items" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "order_items_staff_select" ON "public"."order_items" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."orders" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "orders_select_own" ON "public"."orders" FOR SELECT USING ((("deleted_at" IS NULL) AND ("user_id" = "auth"."uid"())));



CREATE POLICY "orders_staff_all" ON "public"."orders" USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."partners" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "partners_public_select" ON "public"."partners" FOR SELECT USING ("is_visible");



CREATE POLICY "partners_staff_all" ON "public"."partners" USING ("public"."has_cms_capability"('content'::"text"));



ALTER TABLE "public"."product_categories" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."product_hotspots" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_hotspots_public_select" ON "public"."product_hotspots" FOR SELECT USING ((("deleted_at" IS NULL) AND ("is_active" = true)));



CREATE POLICY "product_hotspots_staff_all" ON "public"."product_hotspots" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "product_hotspots_staff_select" ON "public"."product_hotspots" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."product_photo_hotspots" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_photo_hotspots_public_select" ON "public"."product_photo_hotspots" FOR SELECT TO "authenticated", "anon" USING ((("is_active" = true) AND ("deleted_at" IS NULL) AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_photo_hotspots"."product_id") AND ("p"."product_type" = 'b2b_system'::"text") AND ("p"."status" = 'published'::"text") AND ("p"."is_active" = true) AND ("p"."deleted_at" IS NULL))))));



CREATE POLICY "product_photo_hotspots_staff_all" ON "public"."product_photo_hotspots" TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text")) WITH CHECK ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "product_photo_hotspots_staff_select" ON "public"."product_photo_hotspots" FOR SELECT TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."product_translations" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_translations_operational_delete" ON "public"."product_translations" FOR DELETE TO "authenticated" USING ((( SELECT "public"."has_cms_capability"('operations'::"text") AS "has_cms_capability") AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_translations"."product_id") AND ("p"."deleted_at" IS NULL))))));



CREATE POLICY "product_translations_operational_insert" ON "public"."product_translations" FOR INSERT TO "authenticated" WITH CHECK ((( SELECT "public"."has_cms_capability"('operations'::"text") AS "has_cms_capability") AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_translations"."product_id") AND ("p"."deleted_at" IS NULL))))));



CREATE POLICY "product_translations_operational_select" ON "public"."product_translations" FOR SELECT TO "authenticated" USING (( SELECT "public"."has_cms_capability"('operations'::"text") AS "has_cms_capability"));



CREATE POLICY "product_translations_operational_update" ON "public"."product_translations" FOR UPDATE TO "authenticated" USING ((( SELECT "public"."has_cms_capability"('operations'::"text") AS "has_cms_capability") AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_translations"."product_id") AND ("p"."deleted_at" IS NULL)))))) WITH CHECK ((( SELECT "public"."has_cms_capability"('operations'::"text") AS "has_cms_capability") AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_translations"."product_id") AND ("p"."deleted_at" IS NULL))))));



CREATE POLICY "product_translations_public_select" ON "public"."product_translations" FOR SELECT TO "authenticated", "anon" USING ((("status" = 'published'::"text") AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "product_translations"."product_id") AND ("p"."translation_source_revision" = "product_translations"."source_revision") AND ("p"."status" = 'published'::"text") AND ("p"."is_active" = true) AND ("p"."deleted_at" IS NULL))))));



ALTER TABLE "public"."product_variants" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "product_variants_public_select" ON "public"."product_variants" FOR SELECT TO "authenticated", "anon" USING ((("deleted_at" IS NULL) AND ("is_active" = true) AND (EXISTS ( SELECT 1
   FROM "public"."products"
  WHERE (("products"."id" = "product_variants"."product_id") AND ("products"."status" = 'published'::"text") AND ("products"."is_active" = true) AND ("products"."deleted_at" IS NULL))))));



CREATE POLICY "product_variants_staff_all" ON "public"."product_variants" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "product_variants_staff_select" ON "public"."product_variants" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."products" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "products_public_select" ON "public"."products" FOR SELECT TO "authenticated", "anon" USING ((("status" = 'published'::"text") AND ("is_active" = true) AND ("deleted_at" IS NULL)));



CREATE POLICY "products_staff_all" ON "public"."products" USING (("public"."has_cms_capability"('operations'::"text") AND (("deleted_at" IS NULL) OR "public"."is_admin"()))) WITH CHECK (("public"."has_cms_capability"('operations'::"text") AND (("deleted_at" IS NULL) OR "public"."is_admin"())));



CREATE POLICY "products_staff_select" ON "public"."products" FOR SELECT USING ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles_self_select" ON "public"."profiles" FOR SELECT USING (("auth"."uid"() = "id"));



CREATE POLICY "profiles_staff_select" ON "public"."profiles" FOR SELECT USING ("public"."has_cms_capability"('users'::"text"));



ALTER TABLE "public"."quotation_requests" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."research_portfolios" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "research_portfolios_content_delete" ON "public"."research_portfolios" FOR DELETE TO "authenticated" USING (( SELECT "public"."has_cms_capability"('content'::"text") AS "has_cms_capability"));



CREATE POLICY "research_portfolios_content_insert" ON "public"."research_portfolios" FOR INSERT TO "authenticated" WITH CHECK (( SELECT "public"."has_cms_capability"('content'::"text") AS "has_cms_capability"));



CREATE POLICY "research_portfolios_content_select" ON "public"."research_portfolios" FOR SELECT TO "authenticated" USING (( SELECT "public"."has_cms_capability"('content'::"text") AS "has_cms_capability"));



CREATE POLICY "research_portfolios_content_update" ON "public"."research_portfolios" FOR UPDATE TO "authenticated" USING (( SELECT "public"."has_cms_capability"('content'::"text") AS "has_cms_capability")) WITH CHECK (( SELECT "public"."has_cms_capability"('content'::"text") AS "has_cms_capability"));



CREATE POLICY "research_portfolios_public_select" ON "public"."research_portfolios" FOR SELECT TO "authenticated", "anon" USING (("status" = 'published'::"text"));



ALTER TABLE "public"."revisions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "revisions_staff_insert" ON "public"."revisions" FOR INSERT WITH CHECK ("public"."has_cms_capability"('cms'::"text"));



CREATE POLICY "revisions_staff_select" ON "public"."revisions" FOR SELECT USING ("public"."has_cms_capability"('audit'::"text"));



ALTER TABLE "public"."rfq_rate_limits" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "rfq_staff_delete" ON "public"."quotation_requests" FOR DELETE TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "rfq_staff_select" ON "public"."quotation_requests" FOR SELECT TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "rfq_staff_update" ON "public"."quotation_requests" FOR UPDATE TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text")) WITH CHECK ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "settings_public_select" ON "public"."site_settings" FOR SELECT TO "authenticated", "anon" USING (("key" = ANY (ARRAY['recruitment'::"text", 'compro'::"text", 'whatsapp'::"text", 'home_hero'::"text"])));



CREATE POLICY "settings_staff_all" ON "public"."site_settings" USING (("public"."has_cms_capability"('sensitive'::"text") OR (("key" = ANY (ARRAY['compro'::"text", 'recruitment'::"text", 'home_hero'::"text"])) AND "public"."has_cms_capability"('content'::"text")))) WITH CHECK (("public"."has_cms_capability"('sensitive'::"text") OR (("key" = ANY (ARRAY['compro'::"text", 'recruitment'::"text", 'home_hero'::"text"])) AND "public"."has_cms_capability"('content'::"text"))));



ALTER TABLE "public"."shipping_rates" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shipping_rates_staff_all" ON "public"."shipping_rates" TO "authenticated" USING ("public"."has_cms_capability"('shipping'::"text")) WITH CHECK ("public"."has_cms_capability"('shipping'::"text"));



ALTER TABLE "public"."shipping_zone_regions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shipping_zone_regions_staff_all" ON "public"."shipping_zone_regions" TO "authenticated" USING ("public"."has_cms_capability"('shipping'::"text")) WITH CHECK ("public"."has_cms_capability"('shipping'::"text"));



ALTER TABLE "public"."shipping_zones" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "shipping_zones_staff_all" ON "public"."shipping_zones" TO "authenticated" USING ("public"."has_cms_capability"('shipping'::"text")) WITH CHECK ("public"."has_cms_capability"('shipping'::"text"));



ALTER TABLE "public"."site_settings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "subscribers_operational_all" ON "public"."newsletter_subscribers" TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text")) WITH CHECK ("public"."has_cms_capability"('operations'::"text"));



CREATE POLICY "subscribers_public_insert" ON "public"."newsletter_subscribers" FOR INSERT WITH CHECK (true);



ALTER TABLE "public"."team_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "team_public_select" ON "public"."team_members" FOR SELECT USING ("is_visible");



CREATE POLICY "team_staff_all" ON "public"."team_members" USING ("public"."has_cms_capability"('content'::"text"));



CREATE POLICY "techdocs_public_select" ON "public"."technical_documents" FOR SELECT TO "authenticated", "anon" USING ((("requires_lead" = false) AND (EXISTS ( SELECT 1
   FROM "public"."products" "p"
  WHERE (("p"."id" = "technical_documents"."product_id") AND ("p"."product_type" = 'b2b_system'::"text") AND ("p"."status" = 'published'::"text") AND ("p"."is_active" = true) AND ("p"."deleted_at" IS NULL))))));



CREATE POLICY "techdocs_staff_all" ON "public"."technical_documents" TO "authenticated" USING ("public"."has_cms_capability"('operations'::"text")) WITH CHECK ("public"."has_cms_capability"('operations'::"text"));



ALTER TABLE "public"."technical_documents" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."whatsapp_leads" ENABLE ROW LEVEL SECURITY;




ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."orders";



GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";






















































































































































REVOKE ALL ON FUNCTION "public"."advance_order_tracking_version"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."advance_order_tracking_version"() TO "anon";
GRANT ALL ON FUNCTION "public"."advance_order_tracking_version"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."advance_order_tracking_version"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."advance_product_translation_version"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."advance_product_translation_version"() TO "anon";
GRANT ALL ON FUNCTION "public"."advance_product_translation_version"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."advance_product_translation_version"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."advance_staff_access_version"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."advance_staff_access_version"() TO "anon";
GRANT ALL ON FUNCTION "public"."advance_staff_access_version"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."advance_staff_access_version"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_manage_cms_media"("p_path" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_manage_cms_media"("p_path" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."can_manage_cms_media"("p_path" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_manage_cms_media"("p_path" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."claim_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."compensate_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_checkout_order"("p_items" "jsonb", "p_customer_name" "text", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."create_checkout_order_v2"("p_items" "jsonb", "p_customer_name" "text", "p_idempotency_key" "uuid", "p_customer_email" "text", "p_customer_phone" "text", "p_shipping_address" "jsonb", "p_notes" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_order"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_order"("p_order_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_order"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_order"("p_order_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."enforce_order_status_transition"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."enforce_order_status_transition"() TO "anon";
GRANT ALL ON FUNCTION "public"."enforce_order_status_transition"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."enforce_order_status_transition"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."estimate_shipping_cost"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."finalize_midtrans_initialization"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_redirect_url" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_order_couriers"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_order_couriers"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_order_couriers"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_order_couriers"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_shipping_admin_enabled"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_shipping_admin_enabled"() TO "anon";
GRANT ALL ON FUNCTION "public"."get_shipping_admin_enabled"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_shipping_admin_enabled"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."get_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_midtrans_notification"("p_order_code" "text", "p_midtrans_status" "text", "p_payment_method" "text", "p_paid_at" timestamp with time zone, "p_midtrans_payment_type" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."handle_new_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."has_cms_capability"("p_capability" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."has_cms_capability"("p_capability" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."has_cms_capability"("p_capability" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."has_cms_capability"("p_capability" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_staff"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_staff"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_staff"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_staff"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_super_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_super_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."lookup_staff_candidate"("p_email" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."lookup_staff_candidate"("p_email" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."lookup_staff_candidate"("p_email" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."lookup_staff_candidate"("p_email" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."manage_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_is_active" boolean, "p_expected_updated_at" timestamp with time zone, "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_midtrans_initialization_unknown"("p_order_code" "text", "p_user_id" "uuid", "p_claim_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."normalize_product_translation_text"("p_text" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."normalize_product_translation_text"("p_text" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."normalize_product_translation_text"("p_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."normalize_product_translation_text"("p_text" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."prevent_shipping_rate_overlap"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."prevent_shipping_rate_overlap"() TO "anon";
GRANT ALL ON FUNCTION "public"."prevent_shipping_rate_overlap"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."prevent_shipping_rate_overlap"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."product_translation_blocks_valid"("p_features" "jsonb", "p_specs" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."protect_midtrans_initialization_hold"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_midtrans_initialization_hold"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_midtrans_initialization_hold"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_midtrans_initialization_hold"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."protect_order_financial_fields"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."protect_order_financial_fields"() TO "anon";
GRANT ALL ON FUNCTION "public"."protect_order_financial_fields"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."protect_order_financial_fields"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."provision_staff_access"("p_target_user_id" "uuid", "p_role" "text", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."resolve_shipping_quote"("p_items" "jsonb", "p_shipping_address" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."resolve_shipping_rate_for_weight"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."restore_order_inventory_internal"("p_order_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "anon";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rls_auto_enable"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."save_product_translation"("p_product_id" "text", "p_locale" "text", "p_payload" "jsonb", "p_status" "text", "p_expected_source_revision" integer, "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "anon";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."set_updated_at"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) TO "service_role";



GRANT ALL ON FUNCTION "public"."track_chat_message"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."track_chat_message"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."track_chat_message"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."track_product_translation_source_revision"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."track_product_translation_source_revision"() TO "anon";
GRANT ALL ON FUNCTION "public"."track_product_translation_source_revision"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."track_product_translation_source_revision"() TO "service_role";



GRANT ALL ON FUNCTION "public"."track_rfq_submission"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."track_rfq_submission"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."track_rfq_submission"("p_session_id" "text", "p_window_minutes" integer, "p_max" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."unpublish_product_translation"("p_product_id" "text", "p_locale" "text", "p_expected_translation_version" integer, "p_expected_translation_id" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) TO "anon";
GRANT ALL ON FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) TO "authenticated";
GRANT ALL ON FUNCTION "public"."update_order_fulfillment_v2"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text", "p_expected_updated_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "rbac_internal"."cancel_order"("p_order_id" "uuid", "p_cancel_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."record_manual_order_refund"("p_order_id" "uuid", "p_reference" "text", "p_note" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."restore_order"("p_order_id" "text", "p_admin_id" "uuid") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."soft_delete_order"("p_order_id" "text", "p_admin_id" "uuid", "p_reason" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."test_shipping_rate"("p_province" "text", "p_city" "text", "p_total_weight_g" bigint) FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."update_order_fulfillment"("p_order_id" "uuid", "p_status" "text", "p_tracking_courier" "text", "p_tracking_number" "text") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."upsert_product_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."upsert_product_photo_hotspots"("p_product_id" "text", "p_hotspots" "jsonb") FROM PUBLIC;



REVOKE ALL ON FUNCTION "rbac_internal"."upsert_product_variants"("p_product_id" "text", "p_variants" "jsonb") FROM PUBLIC;


















GRANT ALL ON TABLE "public"."ai_chat_sessions" TO "anon";
GRANT ALL ON TABLE "public"."ai_chat_sessions" TO "authenticated";
GRANT ALL ON TABLE "public"."ai_chat_sessions" TO "service_role";



GRANT ALL ON TABLE "public"."articles" TO "anon";
GRANT ALL ON TABLE "public"."articles" TO "authenticated";
GRANT ALL ON TABLE "public"."articles" TO "service_role";



GRANT ALL ON TABLE "public"."audit_log" TO "anon";
GRANT ALL ON TABLE "public"."audit_log" TO "authenticated";
GRANT ALL ON TABLE "public"."audit_log" TO "service_role";



GRANT ALL ON TABLE "public"."brands" TO "anon";
GRANT ALL ON TABLE "public"."brands" TO "authenticated";
GRANT ALL ON TABLE "public"."brands" TO "service_role";



GRANT ALL ON TABLE "public"."careers" TO "anon";
GRANT ALL ON TABLE "public"."careers" TO "authenticated";
GRANT ALL ON TABLE "public"."careers" TO "service_role";



GRANT ALL ON TABLE "public"."contact_messages" TO "anon";
GRANT ALL ON TABLE "public"."contact_messages" TO "authenticated";
GRANT ALL ON TABLE "public"."contact_messages" TO "service_role";



GRANT ALL ON TABLE "public"."distribution_entities" TO "anon";
GRANT ALL ON TABLE "public"."distribution_entities" TO "authenticated";
GRANT ALL ON TABLE "public"."distribution_entities" TO "service_role";



GRANT ALL ON TABLE "public"."document_download_leads" TO "anon";
GRANT ALL ON TABLE "public"."document_download_leads" TO "authenticated";
GRANT ALL ON TABLE "public"."document_download_leads" TO "service_role";



GRANT ALL ON TABLE "public"."group_companies" TO "anon";
GRANT ALL ON TABLE "public"."group_companies" TO "authenticated";
GRANT ALL ON TABLE "public"."group_companies" TO "service_role";



GRANT ALL ON TABLE "public"."media_items" TO "anon";
GRANT ALL ON TABLE "public"."media_items" TO "authenticated";
GRANT ALL ON TABLE "public"."media_items" TO "service_role";



GRANT ALL ON TABLE "public"."newsletter_subscribers" TO "anon";
GRANT ALL ON TABLE "public"."newsletter_subscribers" TO "authenticated";
GRANT ALL ON TABLE "public"."newsletter_subscribers" TO "service_role";



GRANT ALL ON TABLE "public"."order_items" TO "anon";
GRANT ALL ON TABLE "public"."order_items" TO "authenticated";
GRANT ALL ON TABLE "public"."order_items" TO "service_role";



GRANT ALL ON TABLE "public"."orders" TO "anon";
GRANT ALL ON TABLE "public"."orders" TO "authenticated";
GRANT ALL ON TABLE "public"."orders" TO "service_role";



GRANT ALL ON TABLE "public"."partners" TO "anon";
GRANT ALL ON TABLE "public"."partners" TO "authenticated";
GRANT ALL ON TABLE "public"."partners" TO "service_role";



GRANT ALL ON TABLE "public"."product_categories" TO "anon";
GRANT ALL ON TABLE "public"."product_categories" TO "authenticated";
GRANT ALL ON TABLE "public"."product_categories" TO "service_role";



GRANT ALL ON TABLE "public"."product_hotspots" TO "anon";
GRANT ALL ON TABLE "public"."product_hotspots" TO "authenticated";
GRANT ALL ON TABLE "public"."product_hotspots" TO "service_role";



GRANT ALL ON TABLE "public"."product_photo_hotspots" TO "anon";
GRANT ALL ON TABLE "public"."product_photo_hotspots" TO "authenticated";
GRANT ALL ON TABLE "public"."product_photo_hotspots" TO "service_role";



GRANT ALL ON TABLE "public"."product_translations" TO "anon";
GRANT ALL ON TABLE "public"."product_translations" TO "authenticated";
GRANT ALL ON TABLE "public"."product_translations" TO "service_role";



GRANT ALL ON TABLE "public"."product_variants" TO "anon";
GRANT ALL ON TABLE "public"."product_variants" TO "authenticated";
GRANT ALL ON TABLE "public"."product_variants" TO "service_role";



GRANT ALL ON TABLE "public"."products" TO "anon";
GRANT ALL ON TABLE "public"."products" TO "authenticated";
GRANT ALL ON TABLE "public"."products" TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



GRANT ALL ON TABLE "public"."quotation_requests" TO "anon";
GRANT ALL ON TABLE "public"."quotation_requests" TO "authenticated";
GRANT ALL ON TABLE "public"."quotation_requests" TO "service_role";



GRANT ALL ON TABLE "public"."research_portfolios" TO "anon";
GRANT ALL ON TABLE "public"."research_portfolios" TO "authenticated";
GRANT ALL ON TABLE "public"."research_portfolios" TO "service_role";



GRANT ALL ON TABLE "public"."revisions" TO "anon";
GRANT ALL ON TABLE "public"."revisions" TO "authenticated";
GRANT ALL ON TABLE "public"."revisions" TO "service_role";



GRANT ALL ON TABLE "public"."rfq_rate_limits" TO "anon";
GRANT ALL ON TABLE "public"."rfq_rate_limits" TO "authenticated";
GRANT ALL ON TABLE "public"."rfq_rate_limits" TO "service_role";



GRANT ALL ON TABLE "public"."shipping_rates" TO "anon";
GRANT ALL ON TABLE "public"."shipping_rates" TO "authenticated";
GRANT ALL ON TABLE "public"."shipping_rates" TO "service_role";



GRANT ALL ON TABLE "public"."shipping_zone_regions" TO "anon";
GRANT ALL ON TABLE "public"."shipping_zone_regions" TO "authenticated";
GRANT ALL ON TABLE "public"."shipping_zone_regions" TO "service_role";



GRANT ALL ON TABLE "public"."shipping_zones" TO "anon";
GRANT ALL ON TABLE "public"."shipping_zones" TO "authenticated";
GRANT ALL ON TABLE "public"."shipping_zones" TO "service_role";



GRANT ALL ON TABLE "public"."site_settings" TO "anon";
GRANT ALL ON TABLE "public"."site_settings" TO "authenticated";
GRANT ALL ON TABLE "public"."site_settings" TO "service_role";



GRANT ALL ON TABLE "public"."team_members" TO "anon";
GRANT ALL ON TABLE "public"."team_members" TO "authenticated";
GRANT ALL ON TABLE "public"."team_members" TO "service_role";



GRANT ALL ON TABLE "public"."technical_documents" TO "anon";
GRANT ALL ON TABLE "public"."technical_documents" TO "authenticated";
GRANT ALL ON TABLE "public"."technical_documents" TO "service_role";



GRANT ALL ON TABLE "public"."whatsapp_leads" TO "anon";
GRANT ALL ON TABLE "public"."whatsapp_leads" TO "authenticated";
GRANT ALL ON TABLE "public"."whatsapp_leads" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































drop extension if exists "pg_net";


