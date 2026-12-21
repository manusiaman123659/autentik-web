-- PROPOSED ADDENDUM, not the frozen 20261029090100 migration.
-- Assign a NEW migration version only after review; never mark the old receipt applied.
-- Preserves the existing narrower helper ACL; no DDL, contact writes, or ledger writes.
DO $receipt$
DECLARE v_archive jsonb; catalog jsonb; v_phone text;
BEGIN
  IF current_user<>'postgres' OR session_user<>'postgres' OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999 THEN
    RAISE EXCEPTION 'Receipt: executor/PG17 tidak sesuai.' USING ERRCODE='55000'; END IF;
  IF to_regprocedure('company_contact_private.assert_state()') IS NULL THEN
    RAISE EXCEPTION 'Receipt: operator checkpoint belum terpasang.' USING ERRCODE='55000'; END IF;
  IF to_regclass('contact_0071_archive.checkpoint') IS NULL THEN
    RAISE EXCEPTION 'Receipt: bridge checkpoint belum tersedia.' USING ERRCODE='55000'; END IF;
  IF NOT EXISTS(SELECT FROM contact_0071_archive.checkpoint WHERE singleton AND state='finalized'
    AND reference_source_sha='4ac958b70dcd2e4865f154c99c0bd5d35eab017d') THEN
    RAISE EXCEPTION 'Receipt: bridge belum finalized.' USING ERRCODE='55000'; END IF;
  IF EXISTS(SELECT FROM pg_roles r WHERE r.rolname IN ('anon','authenticated','service_role')
      AND (has_schema_privilege(r.oid,'contact_0071_archive','USAGE') OR EXISTS(
        SELECT FROM pg_proc p WHERE p.pronamespace='contact_0071_archive'::regnamespace
          AND has_function_privilege(r.oid,p.oid,'EXECUTE')))) THEN
    RAISE EXCEPTION 'Receipt: akses archive kode legacy melebar.' USING ERRCODE='42501'; END IF;
  SELECT value INTO v_archive FROM public.site_settings WHERE key='company_contact_legacy_archive';
  IF NOT FOUND OR v_archive->'schemaVersion' IS DISTINCT FROM '1'::jsonb OR v_archive->>'source' IS DISTINCT FROM 'contact.waNumber'
    OR v_archive->>'state' IS DISTINCT FROM 'archived' OR v_archive->>'id' IS DISTINCT FROM v_archive->'approval'->>'id'
    OR v_archive->>'id' IS NULL OR v_archive->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
    OR v_archive->'snapshot' IS DISTINCT FROM v_archive->'approval'->'expectedRows'
    OR jsonb_typeof(v_archive->'snapshot') IS DISTINCT FROM 'array'
    OR (SELECT count(DISTINCT v->>'key') FROM jsonb_array_elements(v_archive->'snapshot') v)<>jsonb_array_length(v_archive->'snapshot')
    OR NOT (SELECT array_agg(v->>'key') FROM jsonb_array_elements(v_archive->'snapshot') v) @> ARRAY['contact','socials','whatsapp']
    OR NOT EXISTS(SELECT FROM public.audit_log WHERE action='company_contacts.privacy_cutover' AND entity_id='company_contact_legacy_archive' AND details->>'archiveId'=v_archive->>'id')
    OR EXISTS(SELECT FROM public.site_settings s WHERE s.key IN ('contact','socials','contact_page') AND s.value IS DISTINCT FROM v_archive->'approval'->s.key)
    OR (SELECT value FROM public.site_settings WHERE key='whatsapp_archive') IS DISTINCT FROM v_archive->'approval'->'master'
    THEN RAISE EXCEPTION 'Receipt: snapshot/approval/journal tidak cocok.' USING ERRCODE='23514'; END IF;
  PERFORM set_config('search_path','',true);
  SELECT jsonb_build_object(
  'functions',(SELECT jsonb_agg(jsonb_build_object(
    'name',n.nspname||'.'||p.proname,'args',pg_get_function_identity_arguments(p.oid),
    'returns',pg_get_function_result(p.oid),'body',encode(extensions.digest(p.prosrc,'sha256'),'hex'),
    'owner',pg_get_userbyid(p.proowner),'language',l.lanname,'definer',p.prosecdef,
    'volatility',p.provolatile,'config',p.proconfig,'strict',p.proisstrict,'parallel',p.proparallel,'leakproof',p.proleakproof,
    'acl',(SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
       ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a))
    ORDER BY n.nspname,p.proname,pg_get_function_identity_arguments(p.oid))
    FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace JOIN pg_language l ON l.oid=p.prolang
    WHERE n.nspname='company_contact_private' OR (n.nspname='public' AND p.proname IN
      ('has_cms_capability','company_contact_utf16_length','is_public_company_whatsapp_v2','project_company_whatsapp_v2','save_company_whatsapp_contacts_v2'))),
  'policies',(SELECT jsonb_agg(jsonb_build_object('name',polname,'cmd',polcmd,'permissive',polpermissive,
    'roles',(SELECT jsonb_agg(CASE WHEN x=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END ORDER BY CASE WHEN x=0 THEN 'PUBLIC' ELSE pg_get_userbyid(x) END) FROM unnest(polroles) x),
    'using',pg_get_expr(polqual,polrelid),'check',pg_get_expr(polwithcheck,polrelid)) ORDER BY polname)
    FROM pg_policy WHERE polrelid='public.site_settings'::regclass),
  'triggers',(SELECT jsonb_agg(jsonb_build_object('name',tgname,'definition',pg_get_triggerdef(oid),'enabled',tgenabled,
    'deferrable',tgdeferrable,'deferred',tginitdeferred) ORDER BY tgname)
    FROM pg_trigger WHERE tgrelid='public.site_settings'::regclass AND NOT tgisinternal),
  'constraints',(SELECT jsonb_agg(jsonb_build_object('name',conname,'type',contype,'definition',pg_get_constraintdef(oid),
    'validated',convalidated,'deferrable',condeferrable,'deferred',condeferred) ORDER BY conname)
    FROM pg_constraint WHERE conrelid='public.site_settings'::regclass),
  'table',(SELECT jsonb_build_array(pg_get_userbyid(relowner),relrowsecurity,relforcerowsecurity,relkind,
    (SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,pg_get_userbyid(a.grantor),a.privilege_type,a.is_grantable)
     ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(relacl,acldefault('r',relowner))) a))
    FROM pg_class WHERE oid='public.site_settings'::regclass),
  'columns',(SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),
    (SELECT jsonb_agg(jsonb_build_array(CASE WHEN g.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(g.grantee) END,g.privilege_type,g.is_grantable)
     ORDER BY g.grantee=0,pg_get_userbyid(g.grantee),g.privilege_type) FROM aclexplode(a.attacl) g)) ORDER BY a.attnum)
    FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid='public.site_settings'::regclass AND a.attnum>0 AND NOT a.attisdropped),
  'effective',(SELECT jsonb_agg(jsonb_build_array(r.rolname,r.rolsuper,r.rolbypassrls,
    (SELECT jsonb_agg(jsonb_build_array(v,has_table_privilege(r.oid,'public.site_settings',v)) ORDER BY v) FROM unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER','MAINTAIN']) v),
    (SELECT jsonb_agg(jsonb_build_array(a,has_column_privilege(r.oid,'public.site_settings',a,'SELECT')) ORDER BY a) FROM unnest(ARRAY['key','value','updated_at','updated_by']) a)) ORDER BY r.rolname)
    FROM pg_roles r WHERE rolname IN ('anon','authenticated','service_role')),
  'private_schema',(SELECT jsonb_build_array(pg_get_userbyid(nspowner),
    (SELECT jsonb_agg(jsonb_build_array(CASE WHEN a.grantee=0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END,a.privilege_type,a.is_grantable)
     ORDER BY a.grantee=0,pg_get_userbyid(a.grantee),a.privilege_type) FROM aclexplode(coalesce(nspacl,acldefault('n',nspowner))) a)) FROM pg_namespace WHERE nspname='company_contact_private')
  ) INTO catalog;
  IF encode(extensions.digest(catalog::text,'sha256'),'hex')<>'917c9e841be4b7a5ce5e48308f930e4dc4bd6634bc1c2e4f01f7b6b76eb810a5' THEN
    RAISE EXCEPTION 'Receipt: catalog enforcement/ACL/RLS berbeda dari kontrak PG17 yang diuji.' USING ERRCODE='23514'; END IF;
  PERFORM company_contact_private.assert_state();
  v_phone:=company_contact_private.normalize_phone((SELECT v->'value'->>'waNumber' FROM jsonb_array_elements(v_archive->'snapshot') v WHERE v->>'key'='contact'));
  IF v_phone IS NULL OR (v_archive->'privateNumbers' ? v_phone) IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Receipt: nomor snapshot tidak sesuai klasifikasi privat.' USING ERRCODE='23514'; END IF;
END $receipt$;
SELECT 'contact_receipt_valid';
