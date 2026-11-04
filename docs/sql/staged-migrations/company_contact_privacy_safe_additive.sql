-- STAGED ONLY. Replaces the unsafe Contact additive for a BASELINE-only database.
-- Not a ledger migration. STOP if the old Contact candidate has been applied.
BEGIN;
LOCK TABLE public.site_settings IN SHARE ROW EXCLUSIVE MODE;
DO $$
DECLARE staff record; pub record; helper text;
BEGIN
  IF current_user <> 'postgres' OR session_user <> 'postgres'
    OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
    OR NOT (SELECT relrowsecurity AND pg_get_userbyid(relowner)='postgres' FROM pg_class WHERE oid='public.site_settings'::regclass)
    OR to_regprocedure('public.project_company_whatsapp_v2(jsonb)') IS NOT NULL
    OR EXISTS(SELECT FROM public.site_settings WHERE key IN ('whatsapp_archive','company_contact_legacy_archive'))
    OR EXISTS(SELECT FROM pg_policy WHERE polrelid='public.site_settings'::regclass AND polname NOT IN ('settings_staff_all','settings_public_select'))
    THEN RAISE EXCEPTION 'STOP: executor, ledger, owner, RLS atau state Contact bukan baseline yang disetujui.'; END IF;
  IF NOT EXISTS(SELECT FROM pg_proc WHERE oid='public.has_cms_capability(text)'::regprocedure AND prosecdef AND proconfig @> ARRAY['search_path=""']) THEN
    RAISE EXCEPTION 'STOP: capability server-side tidak sesuai.';
  END IF;
  SELECT lower(regexp_replace(prosrc,'[[:space:]]+','','g')) INTO helper FROM pg_proc WHERE oid='public.has_cms_capability(text)'::regprocedure;
  IF helper IS DISTINCT FROM lower(regexp_replace($expected$
    SELECT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.is_active
      AND CASE p_capability
        WHEN 'cms' THEN p.role IN ('super_admin', 'admin', 'staff', 'editor')
        WHEN 'operations' THEN p.role IN ('super_admin', 'admin', 'staff')
        WHEN 'content' THEN p.role IN ('super_admin', 'admin', 'editor')
        WHEN 'shipping' THEN p.role IN ('super_admin', 'admin')
        WHEN 'audit' THEN p.role IN ('super_admin', 'admin')
        WHEN 'sensitive' THEN p.role = 'super_admin'
        WHEN 'users' THEN p.role = 'super_admin' ELSE false END);
  $expected$,'[[:space:]]+','','g')) THEN RAISE EXCEPTION 'STOP: semantik capability bukan baseline.'; END IF;
  SELECT *,lower(regexp_replace(pg_get_expr(polqual,polrelid),'[[:space:]]+|public[.]|::text','','g')) q,
    lower(regexp_replace(pg_get_expr(polwithcheck,polrelid),'[[:space:]]+|public[.]|::text','','g')) c
    INTO staff FROM pg_policy WHERE polrelid='public.site_settings'::regclass AND polname='settings_staff_all';
  IF NOT FOUND OR staff.polcmd<>'*' OR NOT staff.polpermissive OR staff.polroles<>ARRAY[0::oid]
    OR staff.q IS DISTINCT FROM $p$(has_cms_capability('sensitive')or((key=any(array['compro','recruitment','home_hero']))andhas_cms_capability('content')))$p$
    OR staff.c IS DISTINCT FROM staff.q THEN RAISE EXCEPTION 'STOP: policy staff bukan baseline.'; END IF;
  SELECT *,lower(regexp_replace(pg_get_expr(polqual,polrelid),'[[:space:]]+|public[.]|::text','','g')) q
    INTO pub FROM pg_policy WHERE polrelid='public.site_settings'::regclass AND polname='settings_public_select';
  IF NOT FOUND OR pub.polcmd<>'r' OR NOT pub.polpermissive OR cardinality(pub.polroles)<>2 OR pub.polwithcheck IS NOT NULL
    OR NOT pub.polroles @> ARRAY[(SELECT oid FROM pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
    OR pub.q IS DISTINCT FROM $p$(key=any(array['recruitment','compro','whatsapp','home_hero']))$p$ THEN RAISE EXCEPTION 'STOP: policy publik bukan baseline.'; END IF;
END $$;
REVOKE TRUNCATE ON public.site_settings, public.audit_log FROM PUBLIC,anon,authenticated;

-- Existing v2 contract helpers/writer; public-key SELECT is deliberately deferred.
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
END $$;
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
     OR jsonb_typeof(r->'number') IS DISTINCT FROM 'string' OR ((r->>'number')<>'' AND r->>'number' !~ '^[1-9][0-9]{9,14}$')
     OR jsonb_typeof(r->'state') IS DISTINCT FROM 'string' OR r->>'state' NOT IN ('active','inactive','archived')
     OR jsonb_typeof(r->'sort_order') IS DISTINCT FROM 'number' OR r->>'sort_order' !~ '^[0-9]+$'
     OR (r->>'sort_order')::int>1000 THEN RAISE EXCEPTION 'invalid'; END IF;
   ids:=array_append(ids,lower(r->>'id'));
   IF r->>'id' IN ('ppicAka','mikaSales') THEN
     system_count:=system_count+1; IF r->>'state'='archived' THEN RAISE EXCEPTION 'invalid'; END IF;
   ELSE
     extra_count:=extra_count+1;
     IF r->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' THEN RAISE EXCEPTION 'invalid'; END IF;
     IF r->>'state'<>'archived' THEN current_count:=current_count+1; END IF;
   END IF;
   IF r->>'state'='archived' THEN
     IF jsonb_typeof(r->'archived_at') IS DISTINCT FROM 'string' OR length(r->>'archived_at')>40
       OR r->>'archived_at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$'
       THEN RAISE EXCEPTION 'invalid'; END IF;
     IF NOT isfinite((r->>'archived_at')::timestamptz) THEN RAISE EXCEPTION 'invalid'; END IF;
     IF r->'archived_by' IS NOT NULL AND r->'archived_by'<>'null'::jsonb THEN PERFORM (r->>'archived_by')::uuid; END IF;
   ELSIF (r->'archived_at' IS NOT NULL AND r->'archived_at'<>'null'::jsonb)
     OR (r->'archived_by' IS NOT NULL AND r->'archived_by'<>'null'::jsonb) THEN RAISE EXCEPTION 'invalid'; END IF;
   IF r ? 'legacy' THEN
     IF jsonb_typeof(r->'legacy') IS DISTINCT FROM 'object'
       OR EXISTS(SELECT FROM jsonb_object_keys(r->'legacy') x WHERE x NOT IN ('buttonLabel','message')) THEN RAISE EXCEPTION 'invalid'; END IF;
     FOREACH field IN ARRAY ARRAY['buttonLabel','message'] LOOP
       legacy_value:=r->'legacy'->field; IF legacy_value IS NULL THEN CONTINUE; END IF;
       IF jsonb_typeof(legacy_value)='object' THEN
         IF EXISTS(SELECT FROM jsonb_object_keys(legacy_value) x WHERE x NOT IN ('id','en','zh-CN'))
           OR EXISTS(SELECT FROM jsonb_each(legacy_value) x WHERE jsonb_typeof(x.value)<>'string' OR public.company_contact_utf16_length(x.value#>>'{}')>2000) THEN RAISE EXCEPTION 'invalid'; END IF;
       ELSIF jsonb_typeof(legacy_value)<>'string' OR public.company_contact_utf16_length(legacy_value#>>'{}')>2000 THEN RAISE EXCEPTION 'invalid'; END IF;
     END LOOP;
   END IF;
   IF r->>'state'='active' THEN
     IF r->>'number'='' THEN RAISE EXCEPTION 'invalid'; END IF;
     visible_numbers:=array_append(visible_numbers,r->>'number');
     IF r->>'id' IN ('ppicAka','mikaSales') THEN result:=result||jsonb_build_object(r->>'id',jsonb_build_object('label',r->>'label','division',r->>'division','number',r->>'number','active',true,'sort_order',(r->>'sort_order')::int)); END IF;
   ELSE
     IF r->>'number'<>'' THEN hidden_numbers:=array_append(hidden_numbers,r->>'number'); END IF;
     IF r->>'id' IN ('ppicAka','mikaSales') THEN result:=result||jsonb_build_object(r->>'id','{"active":false}'::jsonb); END IF;
   END IF;
 END LOOP;
 IF system_count<>2 OR NOT ('ppicaka'=ANY(ids)) OR NOT ('mikasales'=ANY(ids)) OR extra_count>200 OR current_count>50 OR visible_numbers && hidden_numbers THEN RAISE EXCEPTION 'invalid'; END IF;
 SELECT result||jsonb_build_object('additionalContacts',coalesce(jsonb_agg(jsonb_build_object('id',v->>'id','label',v->>'label','division',v->>'division','number',v->>'number','active',true,'sort_order',(v->>'sort_order')::int)
   ORDER BY (v->>'sort_order')::int,lower(v->>'id') COLLATE "C"),'[]'::jsonb)) INTO result
   FROM jsonb_array_elements(p_master->'contacts') v WHERE v->>'id' NOT IN ('ppicAka','mikaSales') AND v->>'state'='active';
 IF NOT public.is_public_company_whatsapp_v2(result) THEN RAISE EXCEPTION 'invalid'; END IF;
 RETURN result;
EXCEPTION WHEN OTHERS THEN RAISE EXCEPTION USING ERRCODE='22023',MESSAGE='Dokumen kontak tidak valid atau nomor privat masih dipublikasikan. Tidak ada perubahan disimpan.';
END $$;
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
REVOKE ALL ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.save_company_whatsapp_contacts_v2(integer,timestamptz,jsonb) TO authenticated;

-- Restrictive policies cannot be bypassed by a future permissive content policy.
CREATE POLICY company_contact_legacy_sensitive ON public.site_settings AS RESTRICTIVE FOR SELECT TO anon,authenticated
 USING(key<>'company_contact_legacy_archive' OR (auth.uid() IS NOT NULL AND public.has_cms_capability('sensitive')));
CREATE POLICY company_contact_legacy_no_insert ON public.site_settings AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(key<>'company_contact_legacy_archive');
CREATE POLICY company_contact_legacy_no_update ON public.site_settings AS RESTRICTIVE FOR UPDATE TO anon,authenticated
 USING(key<>'company_contact_legacy_archive') WITH CHECK(key<>'company_contact_legacy_archive');
CREATE POLICY company_contact_legacy_no_delete ON public.site_settings AS RESTRICTIVE FOR DELETE TO anon,authenticated
 USING(key<>'company_contact_legacy_archive');
CREATE POLICY company_contact_content_insert ON public.site_settings FOR INSERT TO authenticated
 WITH CHECK(key IN ('contact','socials','contact_page') AND public.has_cms_capability('content') AND updated_by=(SELECT auth.uid()));
CREATE POLICY company_contact_content_update ON public.site_settings FOR UPDATE TO authenticated
 USING(key IN ('contact','socials','contact_page') AND public.has_cms_capability('content'))
 WITH CHECK(key IN ('contact','socials','contact_page') AND public.has_cms_capability('content') AND updated_by=(SELECT auth.uid()));
CREATE POLICY company_contact_archive_read ON public.site_settings FOR SELECT TO authenticated
 USING(key='whatsapp_archive' AND public.has_cms_capability('content'));
CREATE POLICY company_contact_reserved_audit ON public.audit_log AS RESTRICTIVE FOR INSERT TO anon,authenticated
 WITH CHECK(action NOT IN ('company_contacts.updated','company_contacts.backfill','company_contacts.privacy_cutover'));

CREATE SCHEMA company_contact_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA company_contact_private FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION company_contact_private.normalize_phone(v text) RETURNS text
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE n text;
BEGIN
 IF v IS NULL OR v !~ '^\+?[0-9 ()-]+$' THEN RETURN NULL; END IF;
 n:=regexp_replace(v,'[^0-9]','','g');
 IF starts_with(n,'00') THEN n:=substr(n,3); END IF;
 IF starts_with(n,'620') THEN n:='62'||substr(n,4); ELSIF starts_with(n,'0') THEN n:='62'||substr(n,2); END IF;
 IF n !~ '^[1-9][0-9]{9,14}$' THEN RETURN NULL; END IF;
 RETURN n;
END $$;
CREATE FUNCTION company_contact_private.contains_phone(doc jsonb, phones text[]) RETURNS boolean
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$
DECLARE item jsonb; txt text; previous text; token text[]; n text; encoded text;
BEGIN
 FOR item IN SELECT * FROM jsonb_path_query(doc,'$.** ? (@.type() == "string" || @.type() == "number")') LOOP
   txt:=item#>>'{}';
   -- Decode ASCII percent escapes before checking URLs (including encoded digits).
   LOOP
     previous:=txt;
     FOR encoded IN SELECT DISTINCT m[1] FROM regexp_matches(txt,'(%[0-9A-Fa-f]{2})','g') m LOOP
       IF get_byte(decode(substr(encoded,2),'hex'),0) BETWEEN 1 AND 127 THEN
         txt:=replace(txt,encoded,chr(get_byte(decode(substr(encoded,2),'hex'),0)));
       END IF;
     END LOOP;
     EXIT WHEN txt=previous;
   END LOOP;
   IF EXISTS(SELECT FROM unnest(phones) p WHERE p<>'' AND position(p IN regexp_replace(txt,'[^0-9]','','g'))>0) THEN RETURN true; END IF;
   FOR token IN SELECT regexp_matches(txt,'(\+?[0-9][0-9[:space:]().-]{7,}[0-9])','g') LOOP
     n:=company_contact_private.normalize_phone(token[1]);
     IF n=ANY(phones) THEN RETURN true; END IF;
   END LOOP;
 END LOOP;
 RETURN false;
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA company_contact_private FROM PUBLIC,anon,authenticated,service_role;
COMMIT;
NOTIFY pgrst,'reload schema';
