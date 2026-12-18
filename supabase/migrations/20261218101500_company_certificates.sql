-- ============================================================================
-- Migration: Dynamic Company Certificates (public.company_certificates)
-- - Creates public.company_certificates with RLS (public SELECT visible only,
--   CMS content staff full CRUD).
-- - Allows 'certificates/*' uploads in existing 'media' bucket via
--   public.can_manage_cms_media(p_path text) (SECURITY DEFINER + search_path='').
-- - Seeds all 17 existing PDF certificates (5 Trademark, 8 TKDN, 4 Postel).
-- ============================================================================

BEGIN;

-- 1. Create table public.company_certificates
CREATE TABLE IF NOT EXISTS public.company_certificates (
  id text PRIMARY KEY,
  category text NOT NULL,
  title text NOT NULL,
  certificate_number text NOT NULL DEFAULT '',
  badge text NOT NULL DEFAULT '',
  file_url text NOT NULL,
  brand_slug text,
  sort_order integer NOT NULL DEFAULT 0,
  is_visible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT company_certificates_category_check
    CHECK (category IN ('trademark', 'tkdn', 'iso9001', 'postel'))
);

CREATE INDEX IF NOT EXISTS idx_company_certificates_category_sort
  ON public.company_certificates (category, sort_order);

CREATE INDEX IF NOT EXISTS idx_company_certificates_brand_slug
  ON public.company_certificates (brand_slug)
  WHERE brand_slug IS NOT NULL;

-- 2. RLS & Privileges
ALTER TABLE public.company_certificates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "company_certificates_public_select" ON public.company_certificates;
CREATE POLICY "company_certificates_public_select"
  ON public.company_certificates
  FOR SELECT
  USING (is_visible);

DROP POLICY IF EXISTS "company_certificates_staff_all" ON public.company_certificates;
CREATE POLICY "company_certificates_staff_all"
  ON public.company_certificates
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.company_certificates TO anon;
GRANT ALL ON TABLE public.company_certificates TO authenticated;
GRANT ALL ON TABLE public.company_certificates TO service_role;

-- 3. Allow 'certificates/' prefix in media bucket for CMS content managers
CREATE OR REPLACE FUNCTION public.can_manage_cms_media(p_path text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO ''
  AS $_$
  SELECT public.is_super_admin() OR
    (split_part(p_path, '/', 1) IN ('products', 'brochures', 'models', 'documents')
      AND public.has_cms_capability('operations')) OR
    (split_part(p_path, '/', 1) IN ('brands', 'team', 'grup_kami', 'partners', 'distribution', 'compro', 'certificates')
      AND public.has_cms_capability('content')) OR
    (p_path ~ '^portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]*[.](jpg|jpeg|png|webp)$'
      AND public.has_cms_capability('content'));
$_$;

GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO service_role;

-- 4. Seed 17 existing certificates (5 Trademark, 8 TKDN, 4 Postel & IP65)
INSERT INTO public.company_certificates
  (id, category, title, certificate_number, badge, file_url, brand_slug, sort_order, is_visible)
VALUES
  -- Sertifikat Merek (5)
  ('merek-talpha', 'trademark', 'Merek Terdaftar — TALPHA', 'DJKI · No. IDM000881047', 'Kelas 9', '/documents/certificates/sertifikat-merek-talpha.pdf', 'talpha', 0, true),
  ('merek-ullun', 'trademark', 'Merek Terdaftar — ULLUN', 'DJKI · No. IDM001105322', 'Kelas 9', '/documents/certificates/sertifikat-merek-ullun.pdf', 'ullun', 1, true),
  ('merek-cylab', 'trademark', 'Merek Terdaftar — CYLAB', 'DJKI · No. IDM001131782', 'Kelas 11', '/documents/certificates/sertifikat-merek-cylab.pdf', 'cylab', 2, true),
  ('merek-epal', 'trademark', 'Merek Terdaftar — EPAL', 'DJKI · No. IDM000885601', 'Kelas 11', '/documents/certificates/sertifikat-merek-epal.pdf', 'epal', 3, true),
  ('merek-autentik', 'trademark', 'Merek Terdaftar — AUTENTIK', 'DJKI · No. IDM001204903', 'Kelas 9', '/documents/certificates/sertifikat-merek-autentik.pdf', 'autentik', 4, true),

  -- Sertifikat TKDN (8)
  ('tkdn-thm01', 'tkdn', 'Data Logger TALPHA THM-01', 'No. 114/SJ-IND.8/TKDN/IK/07/2026', 'TKDN 40,00%', '/documents/certificates/tkdn-talpha-thm01.pdf', 'talpha', 0, true),
  ('tkdn-tc01', 'tkdn', 'Data Logger TALPHA TC-01', 'No. 109/SJ-IND.8/TKDN/IK/07/2026', 'TKDN 41,08%', '/documents/certificates/tkdn-talpha-tc01.pdf', 'talpha', 1, true),
  ('tkdn-tc02', 'tkdn', 'Data Logger TALPHA TC-02', 'No. 134/SJ-IND.8/TKDN/IK/08/2026', 'TKDN 39,00%', '/documents/certificates/tkdn-talpha-tc02.pdf', 'talpha', 2, true),
  ('tkdn-tc03', 'tkdn', 'Data Logger TALPHA TC-03', 'No. 135/SJ-IND.8/TKDN/IK/08/2026', 'TKDN 34,00%', '/documents/certificates/tkdn-talpha-tc03.pdf', 'talpha', 3, true),
  ('tkdn-epal-3m3', 'tkdn', 'STP Fasilitas Kesehatan EPAL 3 m³ (MP3M3)', 'No. 234/SJ-IND.8/TKDN/IK/11/2026', 'TKDN 40,76%', '/documents/certificates/tkdn-epal-mp3m3.pdf', 'epal', 4, true),
  ('tkdn-epal-5m3', 'tkdn', 'IPAL / STP Fasilitas Kesehatan EPAL 5 m³ (MP5M3)', 'No. 213/SJ-IND.8/TKDN/IK/10/2026', 'TKDN 40,91%', '/documents/certificates/tkdn-epal-mp5m3.pdf', 'epal', 5, true),
  ('tkdn-wps-ss1500', 'tkdn', 'Water Treatment Plant CYLAB WPS SS1500', 'No. 174/SJ-IND.8/TKDN/IK/09/2026', 'TKDN 41,22%', '/documents/certificates/tkdn-cylab-wps-ss1500.pdf', 'cylab', 6, true),
  ('tkdn-wps-ss1520', 'tkdn', 'Water Treatment Plant CYLAB WPS SS1520', 'No. 240/SJ-IND.8/TKDN/IK/11/2026', 'TKDN 37,48%', '/documents/certificates/tkdn-cylab-wps-ss1520.pdf', 'cylab', 7, true),

  -- Sertifikat Postel & IP65 (4)
  ('postel-tc01', 'postel', 'Sertifikat Postel TALPHA TC-01', 'SDPPI / Komdigi · No. 106670/SDPPI/2024', 'WLAN 2.4 GHz', '/documents/certificates/postel-talpha-tc01.pdf', 'talpha', 0, true),
  ('postel-tc02', 'postel', 'Sertifikat Postel TALPHA TC-02', 'DJID / Komdigi · No. 114280/DJID/2025', 'WLAN 2.4 GHz', '/documents/certificates/postel-talpha-tc02.pdf', 'talpha', 1, true),
  ('postel-tc03', 'postel', 'Sertifikat Postel TALPHA TC-03', 'SDPPI / Komdigi · No. 106669/SDPPI/2024', 'WLAN 2.4 GHz', '/documents/certificates/postel-talpha-tc03.pdf', 'talpha', 2, true),
  ('ip65-tc02', 'postel', 'Sertifikat Uji Proteksi IP65 TALPHA TC-02', 'Pengujian ketahanan debu & air (IP65)', 'IP65', '/documents/certificates/sertifikat-ip65-talpha-tc02.pdf', 'talpha', 3, true),

  -- Sertifikat ISO 9001:2015 (1)
  ('iso-9001-2015', 'iso9001', 'Sertifikat SNI ISO 9001:2015 — Sistem Manajemen Mutu', 'B4T-sc / KAN · No. 797/Q - 24/455', '2024–2027', '/documents/certificates/sertifikat-iso-9001-2015.pdf', NULL, 0, true)
ON CONFLICT (id) DO UPDATE SET
  category = EXCLUDED.category,
  title = EXCLUDED.title,
  certificate_number = EXCLUDED.certificate_number,
  badge = EXCLUDED.badge,
  file_url = COALESCE(NULLIF(public.company_certificates.file_url, ''), EXCLUDED.file_url),
  brand_slug = EXCLUDED.brand_slug,
  sort_order = EXCLUDED.sort_order,
  is_visible = EXCLUDED.is_visible,
  updated_at = now();

COMMIT;
