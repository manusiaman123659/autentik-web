-- ============================================================================
-- Migration: Replace ERRCODE '40001' with 'P0409' in PostgREST RPCs
--
-- Root cause:
--   PostgREST 14 (via hasql-transaction) automatically retries transactions
--   that fail with PostgreSQL SQLSTATE '40001' (serialization_failure).
--   Using '40001' for optimistic-locking version conflicts causes PostgREST
--   to retry the exact same stale payload indefinitely (~1x/sec), flooding
--   Supabase Postgres logs even after the client disconnects.
--
-- Fix:
--   Use application-defined SQLSTATE 'P0409' (never retried by PostgREST)
--   in both public.save_company_whatsapp_contacts_v2 and
--   public.transition_product_lifecycle.
-- ============================================================================

BEGIN;

-- 1. public.save_company_whatsapp_contacts_v2 (1 replacement: 40001 -> P0409)
CREATE OR REPLACE FUNCTION public.save_company_whatsapp_contacts_v2(
  p_contract_version integer,
  p_expected_updated_at timestamptz,
  p_changes jsonb
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor record; master_row record; public_row record; master jsonb; projection jsonb; contacts jsonb;
 patch jsonb; old_record jsonb; new_record jsonb; patches jsonb; removals jsonb;
 id text; canonical_id text; ids text[]:=ARRAY[]::text[]; removed text[]:=ARRAY[]::text[]; stamp timestamptz;
BEGIN
 IF auth.uid() IS NULL THEN RAISE insufficient_privilege USING MESSAGE='Akses ditolak.'; END IF;
 SELECT p.id,p.email,p.is_active INTO actor FROM public.profiles p WHERE p.id=auth.uid() FOR SHARE;
 IF NOT FOUND OR NOT actor.is_active OR NOT public.has_cms_capability('content') THEN RAISE insufficient_privilege USING MESSAGE='Akses ditolak.'; END IF;
 IF p_contract_version IS DISTINCT FROM 2 OR p_expected_updated_at IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Kontrak kontak berubah. Muat ulang CMS.'; END IF;
 IF jsonb_typeof(p_changes) IS DISTINCT FROM 'object' OR octet_length(p_changes::text)>65536
   OR EXISTS(SELECT FROM jsonb_object_keys(p_changes) x WHERE x NOT IN ('ppicAka','mikaSales','additionalContacts','removedContactIds'))
   OR jsonb_typeof(p_changes->'ppicAka') IS DISTINCT FROM 'object' OR jsonb_typeof(p_changes->'mikaSales') IS DISTINCT FROM 'object'
   OR p_changes->'ppicAka' ? 'id' OR p_changes->'mikaSales' ? 'id' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Payload kontak tidak valid.'; END IF;
 PERFORM s.key FROM public.site_settings s WHERE s.key IN ('whatsapp','whatsapp_archive') ORDER BY s.key COLLATE "C" FOR UPDATE;
 SELECT s.value,s.updated_at INTO master_row FROM public.site_settings s WHERE s.key='whatsapp_archive';
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Bootstrap privat belum siap; tidak ada fallback writer lama.'; END IF;
 SELECT s.value,s.updated_at,s.updated_by INTO public_row FROM public.site_settings s WHERE s.key='whatsapp';
 IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Proyeksi kontak belum siap.'; END IF;
 master:=master_row.value;
 IF master_row.updated_at IS DISTINCT FROM public_row.updated_at OR public_row.updated_by IS NOT NULL
   OR public_row.value IS DISTINCT FROM public.project_company_whatsapp_v2(master) THEN RAISE EXCEPTION USING ERRCODE='55000',MESSAGE='Integritas proyeksi tidak sesuai. Minta operator meninjau data.'; END IF;
 IF master_row.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION USING ERRCODE='P0409',MESSAGE='Data telah berubah. Draft tetap tersedia; muat ulang sebelum menyimpan.'; END IF;
 contacts:=master->'contacts'; patches:=coalesce(p_changes->'additionalContacts','[]'::jsonb); removals:=coalesce(p_changes->'removedContactIds','[]'::jsonb);
 IF jsonb_typeof(patches) IS DISTINCT FROM 'array' OR jsonb_typeof(removals) IS DISTINCT FROM 'array' OR jsonb_array_length(patches)>50 OR jsonb_array_length(removals)>50 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Daftar kontak tidak valid.'; END IF;
 FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
   IF jsonb_typeof(patch->'id') IS DISTINCT FROM 'string' OR patch->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='ID kontak tambahan tidak valid.'; END IF;
 END LOOP;
 patches:=jsonb_build_array(p_changes->'ppicAka'||'{"id":"ppicAka"}'::jsonb,p_changes->'mikaSales'||'{"id":"mikaSales"}'::jsonb)||patches;
 FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
   id:=lower(patch->>'id');
   IF id=ANY(ids) OR EXISTS(SELECT FROM jsonb_object_keys(patch) x WHERE x NOT IN ('id','label','division','number','active','sort_order'))
     OR jsonb_typeof(patch->'active') IS DISTINCT FROM 'boolean' OR NOT (patch ?& ARRAY['label','division','number','sort_order']) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Field/ID kontak tidak valid.'; END IF;
   ids:=array_append(ids,id);
   SELECT value INTO old_record FROM jsonb_array_elements(contacts) WHERE lower(value->>'id')=id;
   IF old_record->>'state'='archived' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Kontak sudah diarsipkan dan tidak dapat diaktifkan kembali.'; END IF;
   canonical_id:=coalesce(old_record->>'id',patch->>'id');
   new_record:=coalesce(old_record,'{}'::jsonb)||(patch-'active')||jsonb_build_object('id',canonical_id,'state',CASE WHEN patch->'active'='true'::jsonb THEN 'active' ELSE 'inactive' END);
   IF old_record IS NULL THEN contacts:=contacts||jsonb_build_array(new_record);
   ELSE SELECT jsonb_agg(CASE WHEN lower(v->>'id')=id THEN new_record ELSE v END ORDER BY n) INTO contacts FROM jsonb_array_elements(contacts) WITH ORDINALITY x(v,n); END IF;
 END LOOP;
 FOR id IN SELECT lower(value#>>'{}') FROM jsonb_array_elements(removals) LOOP
   IF id IS NULL OR id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' OR id=ANY(removed) OR id=ANY(ids) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='ID arsip tidak valid atau bertentangan dengan perubahan.'; END IF;
   removed:=array_append(removed,id);
   SELECT value INTO old_record FROM jsonb_array_elements(contacts) WHERE lower(value->>'id')=id;
   IF old_record IS NULL THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Kontak yang akan diarsipkan tidak ditemukan.'; END IF;
   IF old_record->>'state'<>'archived' THEN
     new_record:=old_record||jsonb_build_object('state','archived','archived_at',clock_timestamp(),'archived_by',actor.id);
     SELECT jsonb_agg(CASE WHEN lower(v->>'id')=id THEN new_record ELSE v END ORDER BY n) INTO contacts FROM jsonb_array_elements(contacts) WITH ORDINALITY x(v,n);
   END IF;
 END LOOP;
 master:=master||jsonb_build_object('contacts',contacts); projection:=public.project_company_whatsapp_v2(master);
 IF master=master_row.value THEN RETURN jsonb_build_object('updatedAt',master_row.updated_at,'contractVersion',2,'noChange',true); END IF;
 stamp:=greatest(clock_timestamp(),master_row.updated_at+interval '1 microsecond');
 UPDATE public.site_settings SET value=master,updated_at=stamp,updated_by=actor.id WHERE key='whatsapp_archive';
 UPDATE public.site_settings SET value=projection,updated_at=stamp,updated_by=NULL WHERE key='whatsapp';
 INSERT INTO public.audit_log(user_id,user_email,action,entity_type,entity_id,details)
   VALUES(actor.id,actor.email,'company_contacts.updated','site_settings','whatsapp',jsonb_build_object('contractVersion',2,'version',stamp,'contactIds',to_jsonb(ids||removed)));
 RETURN jsonb_build_object('updatedAt',stamp,'contractVersion',2);
END $$;

REVOKE ALL ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb)
  TO authenticated;

-- 2. public.transition_product_lifecycle (4 replacements: 40001 -> P0409)
CREATE OR REPLACE FUNCTION public.transition_product_lifecycle(
  p_product_id text,
  p_action text,
  p_expected_version integer,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $lifecycle$
DECLARE
  v_actor uuid := auth.uid();
  v_profile record;
  v_product record;
  v_replay record;
  v_from text;
  v_to text;
  v_audit_rows integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Akses lifecycle produk ditolak.' USING ERRCODE = '42501';
  END IF;

  SELECT id, email, role, is_active
    INTO v_profile
    FROM public.profiles
    WHERE id = v_actor;

  IF NOT FOUND
    OR v_profile.is_active IS DISTINCT FROM true
    OR v_profile.role IS NULL
    OR v_profile.role NOT IN ('admin', 'super_admin') THEN
    RAISE EXCEPTION 'Akses lifecycle produk ditolak.' USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL
    OR p_action NOT IN ('archive', 'trash', 'restore_to_archive', 'restore_to_draft') THEN
    RAISE EXCEPTION 'Operasi tidak didukung. Penghapusan permanen tidak tersedia.'
      USING ERRCODE = '0A000';
  END IF;

  -- Pemulihan dari Sampah khusus super_admin
  IF p_action = 'restore_to_archive' AND v_profile.role <> 'super_admin' THEN
    RAISE EXCEPTION 'Hanya Super Admin yang dapat memulihkan produk dari Sampah.'
      USING ERRCODE = '42501';
  END IF;

  IF p_product_id IS NULL
    OR pg_catalog.length(p_product_id) NOT BETWEEN 1 AND 200
    OR p_product_id <> pg_catalog.btrim(p_product_id)
    OR p_request_id IS NULL
    OR p_expected_version IS NULL
    OR p_expected_version < 0
    OR p_expected_version > 2147483646 THEN
    RAISE EXCEPTION 'ID produk, versi, atau ID permintaan tidak valid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT id, slug, product_type, status, is_active, is_store_visible, deleted_at, trashed_at, lifecycle_version
    INTO v_product
    FROM public.products
    WHERE id = p_product_id
    FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Produk tidak ditemukan atau tidak dapat diakses.'
      USING ERRCODE = 'P0002';
  END IF;

  IF v_product.product_type NOT IN ('b2b_system', 'sparepart') THEN
    RAISE EXCEPTION 'Tipe produk tidak didukung untuk aksi lifecycle.'
      USING ERRCODE = '22023';
  END IF;

  v_from := CASE
    WHEN v_product.deleted_at IS NULL THEN 'ACTIVE'
    WHEN v_product.trashed_at IS NULL THEN 'ARCHIVED'
    ELSE 'TRASHED'
  END;

  -- Idempotency replay check
  SELECT user_id, entity_id, action, details
    INTO v_replay
    FROM public.audit_log
    WHERE starts_with(action, 'product.lifecycle.')
      AND details ->> 'request_id' = p_request_id::text;

  IF FOUND THEN
    IF v_replay.user_id IS DISTINCT FROM v_actor
      OR v_replay.entity_id IS DISTINCT FROM p_product_id
      OR v_replay.action IS DISTINCT FROM ('product.lifecycle.' || p_action)
      OR (v_replay.details ->> 'from_version')::integer IS DISTINCT FROM p_expected_version THEN
      RAISE EXCEPTION 'ID permintaan sudah dipakai untuk operasi lain.'
        USING ERRCODE = 'P0409';
    END IF;

    RETURN jsonb_build_object(
      'product_id', v_product.id,
      'product_type', v_product.product_type,
      'slug', v_product.slug,
      'state', v_from,
      'lifecycle_version', v_product.lifecycle_version,
      'status', v_product.status,
      'is_active', v_product.is_active,
      'is_store_visible', v_product.is_store_visible,
      'applied', false,
      'request_id', p_request_id,
      'action', p_action
    );
  END IF;

  IF v_product.lifecycle_version <> p_expected_version THEN
    RAISE EXCEPTION 'Versi lifecycle sudah berubah; muat ulang.'
      USING ERRCODE = 'P0409';
  END IF;

  CASE p_action
    WHEN 'archive' THEN
      IF v_from <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Hanya produk ACTIVE yang dapat diarsipkan.' USING ERRCODE = '22023';
      END IF;
      v_to := 'ARCHIVED';
    WHEN 'trash' THEN
      IF v_from <> 'ARCHIVED' THEN
        RAISE EXCEPTION 'Hanya produk yang sudah diarsipkan yang dapat dipindahkan ke Sampah.' USING ERRCODE = '22023';
      END IF;
      v_to := 'TRASHED';
    WHEN 'restore_to_archive' THEN
      IF v_from <> 'TRASHED' THEN
        RAISE EXCEPTION 'Hanya produk di Sampah yang dapat dipulihkan ke Arsip.' USING ERRCODE = '22023';
      END IF;
      v_to := 'ARCHIVED';
    WHEN 'restore_to_draft' THEN
      IF v_from <> 'ARCHIVED' THEN
        RAISE EXCEPTION 'Hanya produk di Arsip yang dapat dipulihkan sebagai draf.' USING ERRCODE = '22023';
      END IF;
      v_to := 'ACTIVE';
  END CASE;

  PERFORM pg_catalog.set_config('app.product_lifecycle_rpc', '1', true);

  UPDATE public.products AS p
    SET
      deleted_at = CASE
        WHEN p_action = 'archive' THEN statement_timestamp()
        WHEN p_action = 'restore_to_draft' THEN NULL
        ELSE p.deleted_at
      END,
      trashed_at = CASE
        WHEN p_action = 'trash' THEN statement_timestamp()
        ELSE NULL
      END,
      status = CASE
        WHEN p_action IN ('trash', 'restore_to_draft') THEN 'draft'
        ELSE p.status
      END,
      is_active = CASE
        WHEN p_action IN ('trash', 'restore_to_draft') THEN false
        ELSE p.is_active
      END,
      is_store_visible = CASE
        WHEN p_action = 'trash' AND p.product_type = 'sparepart' THEN false
        ELSE p.is_store_visible
      END,
      lifecycle_version = p.lifecycle_version + 1,
      updated_at = statement_timestamp()
    WHERE p.id = p_product_id
    RETURNING id, slug, product_type, status, is_active, is_store_visible, deleted_at, trashed_at, lifecycle_version
      INTO v_product;

  IF NOT FOUND THEN
    PERFORM pg_catalog.set_config('app.product_lifecycle_rpc', '0', true);
    RAISE EXCEPTION 'Produk berubah atau akses tidak lagi tersedia.' USING ERRCODE = 'P0409';
  END IF;

  INSERT INTO public.audit_log (user_id, user_email, action, entity_type, entity_id, details)
    VALUES (
      v_actor,
      COALESCE(v_profile.email, ''),
      'product.lifecycle.' || p_action,
      'product',
      p_product_id,
      jsonb_build_object(
        'request_id', p_request_id,
        'product_type', v_product.product_type,
        'from_state', v_from,
        'to_state', v_to,
        'from_version', p_expected_version,
        'to_version', v_product.lifecycle_version
      )
    );

  GET DIAGNOSTICS v_audit_rows = ROW_COUNT;
  PERFORM pg_catalog.set_config('app.product_lifecycle_rpc', '0', true);

  IF v_audit_rows <> 1 THEN
    RAISE EXCEPTION 'Audit lifecycle wajib tersimpan; seluruh perubahan dibatalkan.'
      USING ERRCODE = '23514';
  END IF;

  RETURN jsonb_build_object(
    'product_id', v_product.id,
    'product_type', v_product.product_type,
    'slug', v_product.slug,
    'state', v_to,
    'lifecycle_version', v_product.lifecycle_version,
    'status', v_product.status,
    'is_active', v_product.is_active,
    'is_store_visible', v_product.is_store_visible,
    'applied', true,
    'request_id', p_request_id,
    'action', p_action
  );
EXCEPTION WHEN unique_violation THEN
  PERFORM pg_catalog.set_config('app.product_lifecycle_rpc', '0', true);
  RAISE EXCEPTION 'ID permintaan sudah dipakai; muat ulang.' USING ERRCODE = 'P0409';
END;
$lifecycle$;

REVOKE ALL ON FUNCTION public.transition_product_lifecycle(text, text, integer, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.transition_product_lifecycle(text, text, integer, uuid)
  TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
