-- AKA-PRODUCTION-SECURITY-HARDENING-001. STAGED ONLY; never auto-apply with Contact.
-- Reviewed executor/owner contract: postgres. The workflow does not pin a SQL
-- username, so its actual current_user/session_user must be verified before release.
-- Only application-role TRUNCATE is removed. Other ACL entries, service_role,
-- owners, RLS, triggers, constraints and supabase_admin defaults are untouched.
-- Global postgres defaults must also be revoked: schema defaults cannot subtract
-- a privilege granted globally. Defaults belonging to other creators are out of scope.
BEGIN;

DO $$
DECLARE
  c_executor constant text := 'postgres';
  c_targets constant text[] := ARRAY[
    'ai_chat_sessions','articles','audit_log','brands','careers',
    'contact_messages','distribution_entities','document_download_leads',
    'group_companies','media_items','newsletter_subscribers','order_items',
    'orders','partners','product_categories','product_hotspots',
    'product_photo_hotspots','product_translations','product_variants',
    'products','profiles','quotation_requests','research_portfolios',
    'revisions','rfq_rate_limits','shipping_rates','shipping_zone_regions',
    'shipping_zones','site_settings','team_members','technical_documents',
    'whatsapp_leads'
  ];
  actual_tables text[];
BEGIN
  IF current_user <> c_executor OR session_user <> c_executor THEN
    RAISE EXCEPTION 'Eksekutor migration tidak sesuai kontrak; STOP untuk review koneksi workflow.'
      USING ERRCODE = '42501';
  END IF;

  IF (SELECT count(*) FROM pg_catalog.pg_roles
      WHERE rolname IN ('postgres','anon','authenticated')) <> 3 THEN
    RAISE EXCEPTION 'Prasyarat role tidak sesuai; STOP.' USING ERRCODE = '55000';
  END IF;

  SELECT array_agg(c.relname::text ORDER BY c.relname::text COLLATE "C")
    INTO actual_tables
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND c.relkind IN ('r','p');

  IF actual_tables IS DISTINCT FROM c_targets THEN
    RAISE EXCEPTION 'Manifest tabel public berbeda dari 32 tabel yang diaudit; STOP.'
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relname::text = ANY(c_targets)
      AND (pg_catalog.pg_get_userbyid(c.relowner)::text <> c_executor
           OR c.relkind <> 'r' OR c.relispartition)
  ) THEN
    RAISE EXCEPTION 'Ownership atau jenis tabel berbeda dari baseline yang diaudit; STOP.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

REVOKE TRUNCATE ON TABLE
  public.ai_chat_sessions,
  public.articles,
  public.audit_log,
  public.brands,
  public.careers,
  public.contact_messages,
  public.distribution_entities,
  public.document_download_leads,
  public.group_companies,
  public.media_items,
  public.newsletter_subscribers,
  public.order_items,
  public.orders,
  public.partners,
  public.product_categories,
  public.product_hotspots,
  public.product_photo_hotspots,
  public.product_translations,
  public.product_variants,
  public.products,
  public.profiles,
  public.quotation_requests,
  public.research_portfolios,
  public.revisions,
  public.rfq_rate_limits,
  public.shipping_rates,
  public.shipping_zone_regions,
  public.shipping_zones,
  public.site_settings,
  public.team_members,
  public.technical_documents,
  public.whatsapp_leads
FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres
  REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
  REVOKE TRUNCATE ON TABLES FROM anon, authenticated;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    CROSS JOIN pg_catalog.pg_roles r
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
      AND r.rolname IN ('anon','authenticated')
      AND pg_catalog.has_table_privilege(r.oid, c.oid, 'TRUNCATE')
  ) THEN
    RAISE EXCEPTION 'TRUNCATE masih efektif melalui PUBLIC atau inheritance; seluruh perubahan dibatalkan.'
      USING ERRCODE = '55000';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.pg_default_acl d
    CROSS JOIN LATERAL pg_catalog.aclexplode(d.defaclacl) a
    WHERE d.defaclrole = (
            SELECT oid FROM pg_catalog.pg_roles WHERE rolname = 'postgres'
          )
      AND d.defaclobjtype = 'r'
      AND d.defaclnamespace IN (
            0, (SELECT oid FROM pg_catalog.pg_namespace WHERE nspname = 'public')
          )
      AND a.privilege_type = 'TRUNCATE'
      AND CASE WHEN a.grantee = 0 THEN true ELSE EXISTS (
        SELECT 1 FROM pg_catalog.pg_roles r
        WHERE r.rolname IN ('anon','authenticated')
          AND pg_catalog.pg_has_role(r.oid, a.grantee, 'USAGE')
      ) END
  ) THEN
    RAISE EXCEPTION 'Default TRUNCATE postgres masih efektif; seluruh perubahan dibatalkan.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

COMMIT;
