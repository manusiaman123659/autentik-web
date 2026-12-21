-- Metadata only. Confirm project ref in Dashboard/approved connection separately;
-- current_database() is not a Supabase project identifier.
SELECT jsonb_build_object(
  'pg17',current_setting('server_version_num')::int BETWEEN 170000 AND 179999,
  'postgres_executor',current_user='postgres' AND session_user='postgres',
  'ledger',(SELECT coalesce(jsonb_agg(version ORDER BY version),'[]'::jsonb)
    FROM supabase_migrations.schema_migrations),
  'capability_helper_public_execute',(SELECT EXISTS(
    SELECT FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
      WHERE a.grantee=0 AND a.privilege_type='EXECUTE')
    FROM pg_proc p WHERE p.oid=to_regprocedure('public.has_cms_capability(text)')),
  'checkpoint_exists',to_regclass('contact_0071_archive.checkpoint') IS NOT NULL,
  'private_schema_exists',to_regnamespace('company_contact_private') IS NOT NULL
) AS bridge_preflight;
