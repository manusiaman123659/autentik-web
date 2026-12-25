-- ==============================================================================
-- Migration: 20261225140000_split_trademark_certificates.sql
-- Purpose:
--   1. Memisahkan gambar sertifikat merek terdaftar pada public.research_portfolios
--      dari 2-in-1 (/images/compro/slide-10.jpg & slide-11.jpg) menjadi 4 file
--      sertifikat satuan yang independen (1 merek = 1 sertifikat).
--   2. Hanya memperbarui baris yang masih memakai gambar gabungan lama agar
--      gambar kustom yang sudah diunggah admin melalui CMS tidak tertimpa.
--   3. Membersihkan singkatan "AKA" pada source_reference bawaan.
-- ==============================================================================

BEGIN;

-- 1. TALPHA
UPDATE public.research_portfolios
   SET image_url = '/images/trademarks/sertifikat-merek-talpha.jpg',
       image_alt = 'Sertifikat Merek TALPHA milik PT Autentik Karya Analitika',
       image_caption = 'Sertifikat Merek: TALPHA',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'talpha'
   AND (image_url = '/images/compro/slide-10.jpg' OR image_url IS NULL);

-- 2. ePal
UPDATE public.research_portfolios
   SET image_url = '/images/trademarks/sertifikat-merek-epal.jpg',
       image_alt = 'Sertifikat Merek ePal milik PT Autentik Karya Analitika',
       image_caption = 'Sertifikat Merek: ePal',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'epal'
   AND (image_url = '/images/compro/slide-10.jpg' OR image_url IS NULL);

-- 3. Cylab
UPDATE public.research_portfolios
   SET image_url = '/images/trademarks/sertifikat-merek-cylab.jpg',
       image_alt = 'Sertifikat Merek Cylab milik PT Autentik Karya Analitika',
       image_caption = 'Sertifikat Merek: Cylab',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'cylab'
   AND (image_url = '/images/compro/slide-11.jpg' OR image_url IS NULL);

-- 4. Ullun
UPDATE public.research_portfolios
   SET image_url = '/images/trademarks/sertifikat-merek-ullun.jpg',
       image_alt = 'Sertifikat Merek Ullun milik PT Autentik Karya Analitika',
       image_caption = 'Sertifikat Merek: Ullun',
       updated_at = now()
 WHERE entry_kind = 'trademark'
   AND lower(btrim(title)) = 'ullun'
   AND (image_url = '/images/compro/slide-11.jpg' OR image_url IS NULL);

-- 5. Bersihkan singkatan internal "AKA" pada source_reference bawaan
UPDATE public.research_portfolios
   SET source_reference = replace(source_reference, 'Company Profile AKA 2026', 'Company Profile PT Autentik Karya Analitika 2026'),
       updated_at = now()
 WHERE source_reference LIKE '%Company Profile AKA 2026%';

COMMIT;
