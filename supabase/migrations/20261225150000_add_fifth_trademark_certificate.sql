-- ==============================================================================
-- Migration: 20261225150000_add_fifth_trademark_certificate.sql
-- Purpose:
--   1. Menambahkan merek terdaftar ke-5 (AUTENTIK — DJKI No. IDM001204903) ke
--      tabel public.research_portfolios secara idempoten (aman dijalankan ulang
--      setelah migrasi 20261225140000 & 20261225143000).
--   2. Jika baris AUTENTIK sudah pernah dibuat secara manual oleh admin, hanya
--      melengkapi image_url/document_url bila masih NULL tanpa menimpa file
--      kustom yang sudah diunggah admin.
-- ==============================================================================

BEGIN;

INSERT INTO public.research_portfolios (
  id,
  title,
  summary,
  description,
  entry_kind,
  category_label,
  organization_name,
  image_url,
  image_alt,
  image_caption,
  document_url,
  source_reference,
  status,
  sort_order
)
SELECT
  'a0650000-0000-4000-8000-000000000008'::uuid,
  'AUTENTIK',
  'Trademark / Sertifikat Merek',
  '',
  'trademark',
  'Trademark / Sertifikat Merek',
  'PT Autentik Karya Analitika',
  '/images/trademarks/sertifikat-merek-autentik.jpg',
  'Sertifikat Merek AUTENTIK milik PT Autentik Karya Analitika',
  'Sertifikat Merek: AUTENTIK',
  '/documents/certificates/sertifikat-merek-autentik.pdf',
  'Sertifikat Merek DJKI No. IDM001204903 — PT Autentik Karya Analitika',
  'published',
  7
WHERE NOT EXISTS (
  SELECT 1
    FROM public.research_portfolios
   WHERE entry_kind = 'trademark'
     AND lower(btrim(title)) = 'autentik'
);

-- Jika baris AUTENTIK sudah ada sebelumnya, lengkapi hanya field media yang masih NULL
UPDATE public.research_portfolios
   SET image_url = COALESCE(image_url, '/images/trademarks/sertifikat-merek-autentik.jpg'),
       image_alt = COALESCE(NULLIF(btrim(image_alt), ''), 'Sertifikat Merek AUTENTIK milik PT Autentik Karya Analitika'),
       image_caption = COALESCE(NULLIF(btrim(image_caption), ''), 'Sertifikat Merek: AUTENTIK'),
       document_url = COALESCE(document_url, '/documents/certificates/sertifikat-merek-autentik.pdf'),
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'autentik'
   AND (image_url IS NULL OR document_url IS NULL);

COMMIT;
