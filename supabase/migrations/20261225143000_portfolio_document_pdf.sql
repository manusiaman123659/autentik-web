-- ==============================================================================
-- Migration: 20261225143000_portfolio_document_pdf.sql
-- Purpose:
--   1. Menambahkan kolom document_url (PDF sertifikat/dokumen) pada
--      public.research_portfolios secara idempoten.
--   2. Memperbarui public.can_manage_cms_media agar staf 'content' dapat
--      mengunggah file .pdf di folder portfolio/<uuid>/ pada bucket 'media'.
--   3. Backfill document_url bawaan untuk merek terdaftar eksisting
--      (TALPHA, ePal, Cylab, Ullun) menggunakan dokumen PDF resmi yang sudah ada
--      di /documents/certificates/, hanya jika document_url masih NULL.
-- ==============================================================================

BEGIN;

-- 1. Tambah kolom document_url pada public.research_portfolios
ALTER TABLE public.research_portfolios
  ADD COLUMN IF NOT EXISTS document_url text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'research_portfolios_document_url_check'
       AND conrelid = 'public.research_portfolios'::regclass
  ) THEN
    ALTER TABLE public.research_portfolios
      ADD CONSTRAINT research_portfolios_document_url_check
      CHECK (
        document_url IS NULL
        OR (btrim(document_url) <> '' AND char_length(document_url) <= 2048)
      );
  END IF;
END;
$$;

COMMENT ON COLUMN public.research_portfolios.document_url IS 'URL dokumen PDF pendukung (mis. Sertifikat Merek DJKI resmi) yang dapat di-review langsung.';

-- 2. Perbarui storage helper agar mendukung upload PDF di folder portfolio/<uuid>/
CREATE OR REPLACE FUNCTION public.can_manage_cms_media(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $_$
  SELECT public.is_super_admin() OR
    (split_part(p_path, '/', 1) IN ('products', 'brochures', 'models', 'documents')
      AND public.has_cms_capability('operations')) OR
    (split_part(p_path, '/', 1) IN ('brands', 'team', 'grup_kami', 'partners', 'distribution', 'compro', 'certificates', 'services')
      AND public.has_cms_capability('content')) OR
    (p_path ~ '^portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]*[.](jpg|jpeg|png|webp|pdf)$'
      AND public.has_cms_capability('content'));
$_$;

GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO service_role;

-- 3. Backfill document_url resmi untuk 4 merek terdaftar bawaan (hanya jika masih NULL)
UPDATE public.research_portfolios
   SET document_url = '/documents/certificates/sertifikat-merek-talpha.pdf',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'talpha'
   AND document_url IS NULL;

UPDATE public.research_portfolios
   SET document_url = '/documents/certificates/sertifikat-merek-epal.pdf',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'epal'
   AND document_url IS NULL;

UPDATE public.research_portfolios
   SET document_url = '/documents/certificates/sertifikat-merek-cylab.pdf',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'cylab'
   AND document_url IS NULL;

UPDATE public.research_portfolios
   SET document_url = '/documents/certificates/sertifikat-merek-ullun.pdf',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'ullun'
   AND document_url IS NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
