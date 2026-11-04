-- HISTORICAL TEST FIXTURE ONLY. Operator confirmed manual0071 applied in PRODUCTION.
-- Do not apply this fixture to production. Original draft comments below are provenance.
-- DRAFT ONLY — NOT APPLIED. Requires explicit production row audit and SQL approval.
-- These SELECT policies expose the FULL JSON value (and existing table columns).
-- contact/socials/contact_page must contain public company data only, never internal
-- notes, credentials, unpublished drafts, or private administrative contacts.
-- LOCAL DRAFT v2: no Cloud state is inferred. No data bootstrap/backfill here.
-- Old unsafe documents become unreadable publicly until separately approved backfill.
BEGIN;

DO $$
DECLARE
  v_table regclass := to_regclass('public.site_settings');
  v_staff record;
  v_public record;
  v_expected_staff constant text := $policy$(has_cms_capability('sensitive')or((key=any(array['compro','recruitment','home_hero']))andhas_cms_capability('content')))$policy$;
  v_expected_public constant text := $policy$(key=any(array['recruitment','compro','whatsapp','home_hero']))$policy$;
BEGIN
  IF v_table IS NULL OR to_regprocedure('public.has_cms_capability(text)') IS NULL THEN
    RAISE EXCEPTION 'Prasyarat site_settings/RBAC belum tersedia; STOP, jangan replay migration historis otomatis.';
  END IF;
  IF NOT (SELECT relrowsecurity FROM pg_class WHERE oid = v_table) THEN
    RAISE EXCEPTION 'RLS site_settings harus aktif.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_proc WHERE oid = to_regprocedure('public.has_cms_capability(text)')
      AND prosecdef AND proconfig @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'Konfigurasi security/search_path helper RBAC tidak sesuai prasyarat.';
  END IF;
  SELECT *, lower(regexp_replace(pg_get_expr(polqual, polrelid), '[[:space:]]+|public[.]|::text', '', 'g')) AS normalized_qual,
    lower(regexp_replace(pg_get_expr(polwithcheck, polrelid), '[[:space:]]+|public[.]|::text', '', 'g')) AS normalized_check
    INTO v_staff FROM pg_policy WHERE polrelid=v_table AND polname='settings_staff_all';
  IF NOT FOUND THEN RAISE EXCEPTION 'Policy staff prasyarat tidak ditemukan.'; END IF;
  IF v_staff.polcmd <> '*' OR NOT v_staff.polpermissive OR v_staff.polroles <> ARRAY[0::oid]
      OR v_staff.normalized_qual IS DISTINCT FROM v_expected_staff
      OR v_staff.normalized_check IS DISTINCT FROM v_expected_staff THEN
    RAISE EXCEPTION 'Predikat/role/command policy staff berbeda dari baseline 0061; STOP untuk review katalog.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policy WHERE polrelid = v_table
      AND polname NOT IN ('settings_public_select', 'settings_staff_all')) THEN
    RAISE EXCEPTION 'Policy site_settings tambahan ditemukan; review kemungkinan permissive OR sebelum lanjut.';
  END IF;
  SELECT *, lower(regexp_replace(pg_get_expr(polqual, polrelid), '[[:space:]]+|public[.]|::text', '', 'g')) AS normalized_qual
    INTO v_public FROM pg_policy WHERE polrelid=v_table AND polname='settings_public_select';
  IF NOT FOUND THEN RAISE EXCEPTION 'Policy SELECT publik prasyarat tidak ditemukan.'; END IF;
  IF v_public.polcmd <> 'r' OR NOT v_public.polpermissive OR cardinality(v_public.polroles) <> 2
      OR NOT v_public.polroles @> ARRAY[(SELECT oid FROM pg_roles WHERE rolname='anon'), (SELECT oid FROM pg_roles WHERE rolname='authenticated')]
      OR v_public.normalized_qual IS DISTINCT FROM v_expected_public OR v_public.polwithcheck IS NOT NULL THEN
    RAISE EXCEPTION 'Predikat/role/command policy publik berbeda dari baseline 0044; STOP untuk review katalog.';
  END IF;
  IF NOT has_table_privilege('anon', v_table, 'SELECT')
      OR NOT has_table_privilege('authenticated', v_table, 'SELECT')
      OR NOT has_table_privilege('authenticated', v_table, 'INSERT')
      OR NOT has_table_privilege('authenticated', v_table, 'UPDATE') THEN
    RAISE EXCEPTION 'Grant prasyarat tidak sesuai; migration ini tidak memperluas grant tabel.';
  END IF;
  IF has_table_privilege('anon', v_table, 'TRUNCATE') OR has_table_privilege('authenticated', v_table, 'TRUNCATE') THEN
    RAISE EXCEPTION 'Hardening TRUNCATE harus dipastikan lebih dahulu.';
  END IF;
  IF to_regclass('public.audit_log') IS NULL OR NOT EXISTS (
    SELECT FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner
    WHERE c.oid=v_table AND r.rolname=current_user AND (NOT c.relforcerowsecurity OR r.rolbypassrls OR r.rolsuper)
  ) OR NOT EXISTS (
    SELECT FROM pg_class c JOIN pg_roles r ON r.oid=c.relowner
    WHERE c.oid='public.audit_log'::regclass AND c.relrowsecurity AND r.rolname=current_user
      AND (NOT c.relforcerowsecurity OR r.rolbypassrls OR r.rolsuper)
  ) THEN RAISE EXCEPTION 'Owner/bypass site_settings dan audit_log tidak sesuai; STOP, jangan berikan BYPASSRLS ke role aplikasi.'; END IF;
END;
$$;

-- Match JavaScript/Zod UTF-16 limits, not PostgreSQL's Unicode code-point count.
CREATE FUNCTION public.company_contact_utf16_length(p_value text) RETURNS integer
LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
  SELECT coalesce(pg_catalog.length(p_value)+pg_catalog.regexp_count(p_value,U&'[\+010000-\+10FFFF]'),0);
$$;
REVOKE ALL ON FUNCTION public.company_contact_utf16_length(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.company_contact_utf16_length(text) TO anon,authenticated;

CREATE FUNCTION public.is_public_company_whatsapp_v2(p_value jsonb) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE v jsonb; k text; ids text[] := ARRAY[]::text[];
BEGIN
  IF jsonb_typeof(p_value) <> 'object' OR p_value->'schemaVersion' IS DISTINCT FROM '2'::jsonb
    OR jsonb_typeof(p_value->'additionalContacts') IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_value->'additionalContacts') > 50
    OR EXISTS(SELECT FROM jsonb_object_keys(p_value) x WHERE x NOT IN ('schemaVersion','ppicAka','mikaSales','additionalContacts')) THEN RETURN false; END IF;
  FOREACH k IN ARRAY ARRAY['ppicAka','mikaSales'] LOOP
    v:=p_value->k;
    IF jsonb_typeof(v) IS DISTINCT FROM 'object' THEN RETURN false; END IF;
    IF v->'active'='false'::jsonb THEN
      IF v <> '{"active":false}'::jsonb THEN RETURN false; END IF;
    ELSIF v->'active'='true'::jsonb THEN
      IF EXISTS(SELECT FROM jsonb_object_keys(v) x WHERE x NOT IN ('label','division','number','active','sort_order'))
        OR jsonb_typeof(v->'label') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(v->>'label') NOT BETWEEN 1 AND 80
        OR jsonb_typeof(v->'division') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(v->>'division')>100
        OR (v->>'label') ~ E'[\001-\010\013\014\016-\037\177]' OR (v->>'division') ~ E'[\001-\010\013\014\016-\037\177]'
        OR jsonb_typeof(v->'number') IS DISTINCT FROM 'string' OR v->>'number' !~ '^[1-9][0-9]{9,14}$'
        OR jsonb_typeof(v->'sort_order') IS DISTINCT FROM 'number' OR v->>'sort_order' !~ '^[0-9]+$'
        OR (v->>'sort_order')::int>1000 THEN RETURN false; END IF;
    ELSE RETURN false; END IF;
  END LOOP;
  FOR v IN SELECT value FROM jsonb_array_elements(p_value->'additionalContacts') LOOP
    IF jsonb_typeof(v) IS DISTINCT FROM 'object' OR v->'active' IS DISTINCT FROM 'true'::jsonb
      OR EXISTS(SELECT FROM jsonb_object_keys(v) x WHERE x NOT IN ('id','label','division','number','active','sort_order'))
      OR jsonb_typeof(v->'id') IS DISTINCT FROM 'string'
      OR v->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
      OR lower(v->>'id')=ANY(ids)
      OR jsonb_typeof(v->'label') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(v->>'label') NOT BETWEEN 1 AND 80
      OR jsonb_typeof(v->'division') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(v->>'division')>100
      OR (v->>'label') ~ E'[\001-\010\013\014\016-\037\177]' OR (v->>'division') ~ E'[\001-\010\013\014\016-\037\177]'
      OR jsonb_typeof(v->'number') IS DISTINCT FROM 'string' OR v->>'number' !~ '^[1-9][0-9]{9,14}$'
      OR jsonb_typeof(v->'sort_order') IS DISTINCT FROM 'number' OR v->>'sort_order' !~ '^[0-9]+$'
      OR (v->>'sort_order')::int>1000 THEN RETURN false; END IF;
    ids:=array_append(ids,lower(v->>'id'));
  END LOOP;
  RETURN true;
EXCEPTION WHEN OTHERS THEN RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.is_public_company_whatsapp_v2(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_public_company_whatsapp_v2(jsonb) TO anon,authenticated;

CREATE FUNCTION public.project_company_whatsapp_v2(p_master jsonb) RETURNS jsonb
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE r jsonb; result jsonb := '{"schemaVersion":2,"additionalContacts":[]}'::jsonb;
  ids text[]:=ARRAY[]::text[]; visible_numbers text[]:=ARRAY[]::text[]; hidden_numbers text[]:=ARRAY[]::text[];
  system_count int:=0; extra_count int:=0; current_count int:=0; field text; legacy_value jsonb;
BEGIN
  IF jsonb_typeof(p_master) IS DISTINCT FROM 'object' OR p_master->'schemaVersion' IS DISTINCT FROM '2'::jsonb
    OR jsonb_typeof(p_master->'contacts') IS DISTINCT FROM 'array' OR jsonb_array_length(p_master->'contacts')>202
    OR EXISTS(SELECT FROM jsonb_object_keys(p_master) x WHERE x NOT IN ('schemaVersion','contacts','legacy')) THEN RAISE EXCEPTION 'invalid'; END IF;
  IF p_master ? 'legacy' AND (jsonb_typeof(p_master->'legacy') IS DISTINCT FROM 'object'
    OR EXISTS(SELECT FROM jsonb_object_keys(p_master->'legacy') x WHERE x<>'number')
    OR (p_master->'legacy' ? 'number' AND (jsonb_typeof(p_master->'legacy'->'number') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(p_master->'legacy'->>'number')>32))) THEN RAISE EXCEPTION 'invalid'; END IF;
  FOR r IN SELECT value FROM jsonb_array_elements(p_master->'contacts') LOOP
    IF jsonb_typeof(r) IS DISTINCT FROM 'object'
      OR EXISTS(SELECT FROM jsonb_object_keys(r) x WHERE x NOT IN ('id','label','division','number','state','sort_order','archived_at','archived_by','legacy'))
      OR jsonb_typeof(r->'id') IS DISTINCT FROM 'string' OR lower(r->>'id')=ANY(ids)
      OR jsonb_typeof(r->'label') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(r->>'label') NOT BETWEEN 1 AND 80
      OR regexp_replace(r->>'label',U&'[\0009-\000D\0020\00A0\1680\2000-\200A\2028\2029\202F\205F\3000\FEFF]','','g')=''
      OR jsonb_typeof(r->'division') IS DISTINCT FROM 'string' OR public.company_contact_utf16_length(r->>'division')>100
      OR (r->>'label') ~ '<\/?[A-Za-z][^>]*>' OR (r->>'division') ~ '<\/?[A-Za-z][^>]*>'
      OR (r->>'label') ~ E'[\001-\010\013\014\016-\037\177]' OR (r->>'division') ~ E'[\001-\010\013\014\016-\037\177]'
      OR jsonb_typeof(r->'number') IS DISTINCT FROM 'string'
      OR ((r->>'number')<>'' AND r->>'number' !~ '^[1-9][0-9]{9,14}$')
      OR jsonb_typeof(r->'state') IS DISTINCT FROM 'string' OR r->>'state' NOT IN ('active','inactive','archived')
      OR jsonb_typeof(r->'sort_order') IS DISTINCT FROM 'number' OR r->>'sort_order' !~ '^[0-9]+$'
      OR (r->>'sort_order')::int>1000 THEN RAISE EXCEPTION 'invalid'; END IF;
    ids:=array_append(ids,lower(r->>'id'));
    IF r->>'id' IN ('ppicAka','mikaSales') THEN
      system_count:=system_count+1;
      IF r->>'state'='archived' THEN RAISE EXCEPTION 'invalid'; END IF;
    ELSE
      extra_count:=extra_count+1;
      IF r->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'invalid'; END IF;
      IF r->>'state'<>'archived' THEN current_count:=current_count+1; END IF;
    END IF;
    IF r->>'state'='archived' THEN
      IF jsonb_typeof(r->'archived_at') IS DISTINCT FROM 'string' OR length(r->>'archived_at')>40
        OR r->>'archived_at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$' THEN RAISE EXCEPTION 'invalid'; END IF;
      IF NOT isfinite((r->>'archived_at')::timestamptz) THEN RAISE EXCEPTION 'invalid'; END IF;
      IF r->'archived_by' IS NOT NULL AND r->'archived_by'<>'null'::jsonb THEN PERFORM (r->>'archived_by')::uuid; END IF;
    ELSIF (r->'archived_at' IS NOT NULL AND r->'archived_at'<>'null'::jsonb)
      OR (r->'archived_by' IS NOT NULL AND r->'archived_by'<>'null'::jsonb) THEN RAISE EXCEPTION 'invalid'; END IF;
    IF r ? 'legacy' THEN
      IF jsonb_typeof(r->'legacy') IS DISTINCT FROM 'object'
        OR EXISTS(SELECT FROM jsonb_object_keys(r->'legacy') x WHERE x NOT IN ('buttonLabel','message')) THEN RAISE EXCEPTION 'invalid'; END IF;
      FOREACH field IN ARRAY ARRAY['buttonLabel','message'] LOOP
        legacy_value:=r->'legacy'->field;
        IF legacy_value IS NULL THEN CONTINUE; END IF;
        IF jsonb_typeof(legacy_value)='object' THEN
          IF EXISTS(SELECT FROM jsonb_object_keys(legacy_value) x WHERE x NOT IN ('id','en','zh-CN'))
            OR EXISTS(SELECT FROM jsonb_each(legacy_value) x WHERE jsonb_typeof(x.value)<>'string' OR public.company_contact_utf16_length(x.value#>>'{}')>2000) THEN RAISE EXCEPTION 'invalid'; END IF;
        ELSIF jsonb_typeof(legacy_value)<>'string' OR public.company_contact_utf16_length(legacy_value#>>'{}')>2000 THEN RAISE EXCEPTION 'invalid'; END IF;
      END LOOP;
    END IF;
    IF r->>'state'='active' THEN
      IF r->>'number'='' THEN RAISE EXCEPTION 'invalid'; END IF;
      visible_numbers:=array_append(visible_numbers,r->>'number');
      IF r->>'id' IN ('ppicAka','mikaSales') THEN
        result:=result||jsonb_build_object(r->>'id',jsonb_build_object('label',r->>'label','division',r->>'division','number',r->>'number','active',true,'sort_order',(r->>'sort_order')::int));
      END IF;
    ELSE
      IF r->>'number'<>'' THEN hidden_numbers:=array_append(hidden_numbers,r->>'number'); END IF;
      IF r->>'id' IN ('ppicAka','mikaSales') THEN result:=result||jsonb_build_object(r->>'id','{"active":false}'::jsonb); END IF;
    END IF;
  END LOOP;
  IF system_count<>2 OR NOT ('ppicaka'=ANY(ids)) OR NOT ('mikasales'=ANY(ids)) OR extra_count>200 OR current_count>50
    OR visible_numbers && hidden_numbers THEN RAISE EXCEPTION 'invalid'; END IF;
  SELECT result||jsonb_build_object('additionalContacts',coalesce(jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label','division',v->>'division','number',v->>'number','active',true,'sort_order',(v->>'sort_order')::int)
      ORDER BY (v->>'sort_order')::int,lower(v->>'id') COLLATE "C"),'[]'::jsonb)) INTO result
    FROM jsonb_array_elements(p_master->'contacts') v WHERE v->>'id' NOT IN ('ppicAka','mikaSales') AND v->>'state'='active';
  IF NOT public.is_public_company_whatsapp_v2(result) THEN RAISE EXCEPTION 'invalid'; END IF;
  RETURN result;
EXCEPTION WHEN OTHERS THEN
  RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dokumen kontak tidak valid atau nomor privat masih dipublikasikan. Tidak ada perubahan disimpan.';
END;
$$;
REVOKE ALL ON FUNCTION public.project_company_whatsapp_v2(jsonb) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.save_company_whatsapp_contacts_v2(p_contract_version integer,p_expected_updated_at timestamptz,p_changes jsonb) RETURNS jsonb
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
  IF master_row.updated_at IS DISTINCT FROM p_expected_updated_at THEN RAISE EXCEPTION USING ERRCODE='40001',MESSAGE='Data telah berubah. Draft tetap tersedia; muat ulang sebelum menyimpan.'; END IF;
  contacts:=master->'contacts';
  patches:=coalesce(p_changes->'additionalContacts','[]'::jsonb); removals:=coalesce(p_changes->'removedContactIds','[]'::jsonb);
  IF jsonb_typeof(patches) IS DISTINCT FROM 'array' OR jsonb_typeof(removals) IS DISTINCT FROM 'array'
    OR jsonb_array_length(patches)>50 OR jsonb_array_length(removals)>50 THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Daftar kontak tidak valid.'; END IF;
  FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
    IF jsonb_typeof(patch->'id') IS DISTINCT FROM 'string' OR patch->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='ID kontak tambahan tidak valid.'; END IF;
  END LOOP;
  patches:=jsonb_build_array(p_changes->'ppicAka'||'{"id":"ppicAka"}'::jsonb,p_changes->'mikaSales'||'{"id":"mikaSales"}'::jsonb)||patches;
  FOR patch IN SELECT value FROM jsonb_array_elements(patches) LOOP
    id:=lower(patch->>'id');
    IF id=ANY(ids) OR EXISTS(SELECT FROM jsonb_object_keys(patch) x WHERE x NOT IN ('id','label','division','number','active','sort_order'))
      OR jsonb_typeof(patch->'active') IS DISTINCT FROM 'boolean'
      OR NOT (patch ?& ARRAY['label','division','number','sort_order']) THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Field/ID kontak tidak valid.'; END IF;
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
  master:=master||jsonb_build_object('contacts',contacts);
  projection:=public.project_company_whatsapp_v2(master);
  IF master=master_row.value THEN RETURN jsonb_build_object('updatedAt',master_row.updated_at,'contractVersion',2,'noChange',true); END IF;
  stamp:=greatest(clock_timestamp(),master_row.updated_at+interval '1 microsecond');
  UPDATE public.site_settings SET value=master,updated_at=stamp,updated_by=actor.id WHERE key='whatsapp_archive';
  UPDATE public.site_settings SET value=projection,updated_at=stamp,updated_by=NULL WHERE key='whatsapp';
  INSERT INTO public.audit_log(user_id,user_email,action,entity_type,entity_id,details)
    VALUES(actor.id,actor.email,'company_contacts.updated','site_settings','whatsapp',jsonb_build_object('contractVersion',2,'version',stamp,'contactIds',to_jsonb(ids||removed)));
  RETURN jsonb_build_object('updatedAt',stamp,'contractVersion',2);
END;
$$;
REVOKE ALL ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb) TO authenticated;

-- Keep BOTH existing policies intact. Add only the approved key/command rights.
CREATE POLICY company_contact_public_select ON public.site_settings
  FOR SELECT TO anon, authenticated
  USING (key IN ('contact', 'socials', 'contact_page'));

CREATE POLICY company_contact_content_insert ON public.site_settings
  FOR INSERT TO authenticated
  WITH CHECK (
    key IN ('contact', 'socials', 'contact_page')
    AND public.has_cms_capability('content')
    AND updated_by = (SELECT auth.uid())
  );

CREATE POLICY company_contact_content_update ON public.site_settings
  FOR UPDATE TO authenticated
  USING (
    key IN ('contact', 'socials', 'contact_page')
    AND public.has_cms_capability('content')
  )
  WITH CHECK (
    key IN ('contact', 'socials', 'contact_page')
    AND public.has_cms_capability('content')
    AND updated_by = (SELECT auth.uid())
  );

CREATE POLICY company_contact_archive_read ON public.site_settings FOR SELECT TO authenticated
  USING(key='whatsapp_archive' AND public.has_cms_capability('content'));
CREATE POLICY company_contact_private_select ON public.site_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
  USING ((key<>'whatsapp_archive' OR public.has_cms_capability('content'))
    AND (key<>'whatsapp' OR (public.is_public_company_whatsapp_v2(value) AND updated_by IS NULL)));
CREATE POLICY company_contact_no_direct_insert ON public.site_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
  WITH CHECK(key NOT IN ('whatsapp','whatsapp_archive'));
CREATE POLICY company_contact_no_direct_update ON public.site_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
  USING(key NOT IN ('whatsapp','whatsapp_archive')) WITH CHECK(key NOT IN ('whatsapp','whatsapp_archive'));
CREATE POLICY company_contact_no_direct_delete ON public.site_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
  USING(key NOT IN ('whatsapp','whatsapp_archive'));
CREATE POLICY company_contact_reserved_audit ON public.audit_log AS RESTRICTIVE FOR INSERT TO anon,authenticated
  WITH CHECK(action NOT IN ('company_contacts.updated','company_contacts.backfill'));
ALTER TABLE public.site_settings ADD CONSTRAINT company_whatsapp_public_v2
  CHECK(key<>'whatsapp' OR (public.is_public_company_whatsapp_v2(value) AND updated_by IS NULL)) NOT VALID;

COMMIT;
NOTIFY pgrst, 'reload schema';
