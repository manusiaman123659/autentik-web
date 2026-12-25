-- ==============================================================================
-- Migration: 20261225170000_security_hardening_midtrans_rpcs.sql
-- Purpose (SEC-001 & SEC-006):
--   1. Mencabut hak eksekusi PUBLIC, anon, dan authenticated pada seluruh RPC
--      internal Midtrans & pengembalian stok (hanya service_role yang berhak
--      memanggilnya dari server Next.js via createAdminClient()).
--   2. Mencabut policy INSERT anon "subscribers_public_insert" pada tabel
--      newsletter_subscribers yang tidak digunakan di UI publik agar mencegah
--      spam langsung melalui PostgREST.
-- ==============================================================================

BEGIN;

-- 1. Kunci seluruh RPC internal Midtrans ke service_role saja
REVOKE ALL ON FUNCTION public.claim_midtrans_initialization(text, uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_midtrans_initialization(text, uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.compensate_midtrans_initialization(text, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.compensate_midtrans_initialization(text, uuid, uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.mark_midtrans_initialization_unknown(text, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.mark_midtrans_initialization_unknown(text, uuid, uuid, text)
  TO service_role;

-- Defense-in-depth: pastikan handle_midtrans_notification & restore_order_inventory_internal
-- juga selalu terkunci hanya untuk service_role
REVOKE ALL ON FUNCTION public.handle_midtrans_notification(text, text, text, timestamp with time zone, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_midtrans_notification(text, text, text, timestamp with time zone, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.restore_order_inventory_internal(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.restore_order_inventory_internal(uuid)
  TO service_role;

-- 2. Cabut policy INSERT anon yang tidak dipakai pada newsletter_subscribers
DROP POLICY IF EXISTS "subscribers_public_insert" ON public.newsletter_subscribers;

COMMIT;
