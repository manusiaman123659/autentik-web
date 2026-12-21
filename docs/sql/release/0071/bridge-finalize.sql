-- REVIEW CANDIDATE ONLY. Run after reviewed operator cutover/enforce, before its catalog/receipt check.
-- Proposed compatibility catalog preserves the existing stricter has_cms_capability ACL.
-- Separate approved checkpoint; never restore old table-wide SELECT or add PUBLIC EXECUTE.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='5s';
LOCK TABLE public.site_settings IN SHARE ROW EXCLUSIVE MODE;
DO $finish$
DECLARE catalog jsonb; before_hash text; after_hash text; saved_grant record;
BEGIN
  IF current_user<>'postgres' OR session_user<>'postgres'
    OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
    OR current_setting('aka_contact_0071.approved',true) IS DISTINCT FROM 'finalize'
    THEN RAISE EXCEPTION 'STOP: executor, PG17 atau approval finalize tidak sesuai.'; END IF;
  IF (SELECT array_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations)
    IS DISTINCT FROM ARRAY['20261027151100','20261027152000','20261029013309','20261029090000']::text[]
    THEN RAISE EXCEPTION 'STOP: exact post-CONTACT-A ledger required.'; END IF;
  IF to_regprocedure('company_contact_private.assert_state()') IS NULL
    OR NOT EXISTS(SELECT FROM contact_0071_archive.checkpoint WHERE singleton AND state='prepared'
      AND reference_source_sha='4ac958b70dcd2e4865f154c99c0bd5d35eab017d')
    OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.site_settings'::regclass
      AND conname='company_whatsapp_public_v2' AND convalidated)
    THEN RAISE EXCEPTION 'STOP: prepared checkpoint or completed cutover missing.'; END IF;
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.audit_log'::regclass
      AND polname='company_contact_reserved_audit' AND polcmd='a' AND NOT polpermissive
      AND polroles @> ARRAY[(SELECT oid FROM pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
      AND cardinality(polroles)=2 AND polqual IS NULL
      AND lower(regexp_replace(pg_get_expr(polwithcheck,polrelid),'[[:space:]]+|public[.]|::text','','g'))=
        $p$(action<>all(array['company_contacts.updated','company_contacts.backfill','company_contacts.privacy_cutover']))$p$)
    THEN RAISE EXCEPTION 'STOP: reviewed audit replacement fence missing or changed.'; END IF;
  SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex') INTO before_hash FROM public.site_settings s;
  FOR saved_grant IN SELECT value->>'role' AS role_name,value->>'privilege' AS privilege
    FROM contact_0071_archive.checkpoint c CROSS JOIN LATERAL jsonb_array_elements(c.saved_dml) LOOP
    IF saved_grant.role_name NOT IN ('anon','authenticated') OR saved_grant.privilege NOT IN ('INSERT','UPDATE','DELETE')
      THEN RAISE EXCEPTION 'STOP: unexpected saved grant.'; END IF;
    EXECUTE format('GRANT %s ON public.site_settings TO %I',saved_grant.privilege,saved_grant.role_name);
  END LOOP;
  DROP POLICY contact_0071_reserved_audit ON public.audit_log;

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
  IF encode(extensions.digest(catalog::text,'sha256'),'hex')<>'917c9e841be4b7a5ce5e48308f930e4dc4bd6634bc1c2e4f01f7b6b76eb810a5'
    THEN RAISE EXCEPTION 'STOP: final reviewed catalog mismatch; grant restoration rolled back.'; END IF;
  PERFORM company_contact_private.assert_state();
  IF has_schema_privilege('anon','contact_0071_archive','USAGE')
    OR has_schema_privilege('authenticated','contact_0071_archive','USAGE')
    OR has_schema_privilege('service_role','contact_0071_archive','USAGE')
    THEN RAISE EXCEPTION 'STOP: legacy code archive must remain private.'; END IF;
  SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex') INTO after_hash FROM public.site_settings s;
  IF before_hash IS DISTINCT FROM after_hash THEN RAISE EXCEPTION 'STOP: finalize must not mutate settings data.'; END IF;
  UPDATE contact_0071_archive.checkpoint SET state='finalized',finalized_at=clock_timestamp() WHERE singleton;
END $finish$;
COMMIT;
SELECT '0071_bridge_finalized_reviewed_catalog_valid' AS status;
