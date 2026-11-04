-- REVIEW CANDIDATE ONLY. Operator checkpoint, not a fabricated migration-ledger entry.
-- Requires reviewed SECURITY genuinely applied/recorded, maintenance and separate approval.
-- Run SET aka_contact_0071.approved='prepare' only after that approval.
BEGIN;
SET LOCAL search_path='';
SET LOCAL lock_timeout='5s';
LOCK TABLE public.site_settings IN SHARE ROW EXCLUSIVE MODE;
DO $bridge$
DECLARE catalog jsonb; before_hash text; after_hash text; saved jsonb; policies jsonb;
  f record; col text; priv text; role_name text;
BEGIN
  IF current_user<>'postgres' OR session_user<>'postgres'
    OR current_setting('server_version_num')::int NOT BETWEEN 170000 AND 179999
    OR current_setting('aka_contact_0071.approved',true) IS DISTINCT FROM 'prepare'
    THEN RAISE EXCEPTION 'STOP: executor, PG17 atau approval prepare tidak sesuai.'; END IF;
  IF (SELECT array_agg(version ORDER BY version) FROM supabase_migrations.schema_migrations)
    IS DISTINCT FROM ARRAY['20261027151100','20261027152000','20261029013309']::text[]
    THEN RAISE EXCEPTION 'STOP: exact post-SECURITY ledger diperlukan; jangan repair versi yang belum dijalankan.'; END IF;
  IF to_regnamespace('contact_0071_archive') IS NOT NULL
    OR to_regnamespace('company_contact_private') IS NOT NULL
    OR EXISTS(SELECT FROM public.site_settings WHERE key IN ('whatsapp_archive','company_contact_legacy_archive','contact_page'))
    THEN RAISE EXCEPTION 'STOP: repeat/partial/final footprint; jangan overwrite evidence.'; END IF;
  IF EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    CROSS JOIN pg_roles r WHERE n.nspname='public' AND c.relkind IN ('r','p')
      AND r.rolname IN ('anon','authenticated') AND has_table_privilege(r.oid,c.oid,'TRUNCATE'))
    THEN RAISE EXCEPTION 'STOP: SECURITY postcondition TRUNCATE belum terpenuhi.'; END IF;
  IF EXISTS(SELECT FROM pg_default_acl d CROSS JOIN LATERAL aclexplode(d.defaclacl) a
    WHERE d.defaclrole=(SELECT oid FROM pg_roles WHERE rolname='postgres') AND d.defaclobjtype='r'
      AND d.defaclnamespace IN (0,(SELECT oid FROM pg_namespace WHERE nspname='public'))
      AND a.privilege_type='TRUNCATE'
      AND CASE WHEN a.grantee=0 THEN true ELSE EXISTS(SELECT FROM pg_roles r
        WHERE r.rolname IN ('anon','authenticated') AND pg_has_role(r.oid,a.grantee,'USAGE')) END)
    THEN RAISE EXCEPTION 'STOP: SECURITY default TRUNCATE belum terpenuhi.'; END IF;

  -- Exact reviewed catalog query, copied without changing its definition.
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
  IF encode(extensions.digest(catalog::text,'sha256'),'hex')<>'0d1ca97d91fdcda9f11483c892b275ce2226197248ea114e044b683c696c5646'
    THEN RAISE EXCEPTION 'STOP: complete 0071 catalog/ACL differs from reproduced reference; metadata review required.'; END IF;
  IF NOT EXISTS(SELECT FROM pg_policy WHERE polrelid='public.audit_log'::regclass
      AND polname='company_contact_reserved_audit' AND polcmd='a' AND NOT polpermissive
      AND polroles @> ARRAY[(SELECT oid FROM pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_roles WHERE rolname='authenticated')]
      AND cardinality(polroles)=2 AND polqual IS NULL
      AND lower(regexp_replace(pg_get_expr(polwithcheck,polrelid),'[[:space:]]+|public[.]|::text','','g'))=
        $p$(action<>all(array['company_contacts.updated','company_contacts.backfill']))$p$)
    OR EXISTS(SELECT FROM pg_policy WHERE polrelid='public.audit_log'::regclass AND polname='contact_0071_reserved_audit')
    THEN RAISE EXCEPTION 'STOP: audit fence is not exact legacy state.'; END IF;
  IF EXISTS(SELECT FROM pg_depend d JOIN pg_proc p ON p.oid=d.refobjid
      JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE d.refclassid='pg_proc'::regclass AND n.nspname='public'
        AND p.proname IN ('company_contact_utf16_length','is_public_company_whatsapp_v2','project_company_whatsapp_v2','save_company_whatsapp_contacts_v2')
        AND NOT ((d.classid='pg_policy'::regclass AND EXISTS(SELECT FROM pg_policy q WHERE q.oid=d.objid AND q.polrelid='public.site_settings'::regclass AND q.polname LIKE 'company_contact_%'))
          OR (d.classid='pg_constraint'::regclass AND EXISTS(SELECT FROM pg_constraint q WHERE q.oid=d.objid AND q.conrelid='public.site_settings'::regclass AND q.conname='company_whatsapp_public_v2'))))
    THEN RAISE EXCEPTION 'STOP: unexpected dependency; no CASCADE permitted.'; END IF;
  IF EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname NOT IN ('pg_catalog','information_schema')
        AND p.proname NOT IN ('company_contact_utf16_length','is_public_company_whatsapp_v2','project_company_whatsapp_v2','save_company_whatsapp_contacts_v2')
        AND p.prosrc ~ '(company_contact_utf16_length|is_public_company_whatsapp_v2|project_company_whatsapp_v2|save_company_whatsapp_contacts_v2)')
    THEN RAISE EXCEPTION 'STOP: unexpected textual function caller requires review.'; END IF;
  SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex') INTO before_hash FROM public.site_settings s;
  SELECT coalesce(jsonb_agg(jsonb_build_object('role',pg_get_userbyid(a.grantee),'privilege',a.privilege_type) ORDER BY a.grantee,a.privilege_type),'[]'::jsonb)
    INTO saved FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
    WHERE c.oid='public.site_settings'::regclass
      AND a.grantee IN ((SELECT oid FROM pg_roles WHERE rolname='anon'),(SELECT oid FROM pg_roles WHERE rolname='authenticated'))
      AND a.privilege_type IN ('INSERT','UPDATE','DELETE');
  SELECT jsonb_agg(jsonb_build_object('name',polname,'cmd',polcmd,'roles',polroles,'permissive',polpermissive,
    'using',pg_get_expr(polqual,polrelid),'check',pg_get_expr(polwithcheck,polrelid)) ORDER BY polname)
    INTO policies FROM pg_policy WHERE polrelid='public.site_settings'::regclass;

  CREATE SCHEMA contact_0071_archive AUTHORIZATION postgres;
  REVOKE ALL ON SCHEMA contact_0071_archive FROM PUBLIC,anon,authenticated,service_role;
  CREATE TABLE contact_0071_archive.checkpoint(
    singleton boolean PRIMARY KEY CHECK(singleton),reference_source_sha text NOT NULL,
    state text NOT NULL CHECK(state IN ('prepared','finalized')),
    prepared_at timestamptz NOT NULL DEFAULT clock_timestamp(),finalized_at timestamptz,
    settings_before_sha256 text NOT NULL,saved_dml jsonb NOT NULL,old_policies jsonb NOT NULL
  );
  ALTER TABLE contact_0071_archive.checkpoint ENABLE ROW LEVEL SECURITY;
  REVOKE ALL ON contact_0071_archive.checkpoint FROM PUBLIC,anon,authenticated,service_role;
  INSERT INTO contact_0071_archive.checkpoint(singleton,reference_source_sha,state,settings_before_sha256,saved_dml,old_policies)
    VALUES(true,'4ac958b70dcd2e4865f154c99c0bd5d35eab017d','prepared',before_hash,saved,policies);

  -- Stronger access replacement BEFORE any legacy policy/function is detached.
  REVOKE SELECT,INSERT,UPDATE,DELETE ON public.site_settings FROM PUBLIC,anon,authenticated;
  REVOKE SELECT(key,value,updated_by,updated_at),INSERT(key,value,updated_by,updated_at),UPDATE(key,value,updated_by,updated_at)
    ON public.site_settings FROM PUBLIC,anon,authenticated;
  FOREACH role_name IN ARRAY ARRAY['anon','authenticated'] LOOP
    FOREACH priv IN ARRAY ARRAY['SELECT','INSERT','UPDATE','DELETE'] LOOP
      IF has_table_privilege(role_name,'public.site_settings',priv)
        THEN RAISE EXCEPTION 'STOP: inherited table grant bypasses quarantine.'; END IF;
      IF priv<>'DELETE' THEN
        FOREACH col IN ARRAY ARRAY['key','value','updated_by','updated_at'] LOOP
          IF has_column_privilege(role_name,'public.site_settings',col,priv)
            THEN RAISE EXCEPTION 'STOP: inherited column grant bypasses quarantine.'; END IF;
        END LOOP;
      END IF;
    END LOOP;
  END LOOP;
  ALTER POLICY company_contact_reserved_audit ON public.audit_log RENAME TO contact_0071_reserved_audit;
  DROP POLICY company_contact_archive_read ON public.site_settings;
  DROP POLICY company_contact_content_insert ON public.site_settings;
  DROP POLICY company_contact_content_update ON public.site_settings;
  DROP POLICY company_contact_public_select ON public.site_settings;
  DROP POLICY company_contact_private_select ON public.site_settings;
  DROP POLICY company_contact_no_direct_insert ON public.site_settings;
  DROP POLICY company_contact_no_direct_update ON public.site_settings;
  DROP POLICY company_contact_no_direct_delete ON public.site_settings;
  ALTER TABLE public.site_settings DROP CONSTRAINT company_whatsapp_public_v2;
  FOR f IN SELECT oid::regprocedure::text AS identity FROM pg_proc
    WHERE pronamespace='public'::regnamespace AND proname IN
      ('company_contact_utf16_length','is_public_company_whatsapp_v2','project_company_whatsapp_v2','save_company_whatsapp_contacts_v2') LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC,anon,authenticated,service_role',f.identity);
    EXECUTE format('ALTER FUNCTION %s SET SCHEMA contact_0071_archive',f.identity);
  END LOOP;
  SELECT encode(extensions.digest(jsonb_agg(to_jsonb(s) ORDER BY key)::text,'sha256'),'hex') INTO after_hash FROM public.site_settings s;
  IF after_hash IS DISTINCT FROM before_hash OR NOT (SELECT relrowsecurity FROM pg_class WHERE oid='public.site_settings'::regclass)
    OR (SELECT count(*) FROM pg_policy WHERE polrelid='public.site_settings'::regclass)<>2
    OR to_regprocedure('public.project_company_whatsapp_v2(jsonb)') IS NOT NULL
    THEN RAISE EXCEPTION 'STOP: data or baseline restoration postcondition failed; rollback all.'; END IF;
END $bridge$;
COMMIT;
SELECT '0071_bridge_prepared_application_settings_access_held' AS status;
