-- ============================================================================
-- Migration: Dynamic Services CMS (Tahap 3)
-- - Creates 5 tables with 3-language JSONB content (id, en, zh-CN):
--     1. public.service_page_settings (Hero configuration, 1 row 'default')
--     2. public.service_highlights    (4 highlight cards)
--     3. public.services              (Service catalog & features)
--     4. public.service_workflows     (Execution workflow steps)
--     5. public.service_faqs          (Service FAQs)
-- - Enables RLS on all 5 tables:
--     * Public SELECT for active rows (or 'default' settings row)
--     * Staff with 'content' capability full CRUD via public.has_cms_capability('content')
-- - Updates public.can_manage_cms_media(p_path text) to allow 'services/*' uploads
--   in existing 'media' bucket (SECURITY DEFINER + SET search_path TO '').
-- - Seeds initial 3-language data matching the latest KBBI-compliant /services copy.
-- ============================================================================

BEGIN;

-- 1. Hero & Page Settings (single row id = 'default')
CREATE TABLE IF NOT EXISTS public.service_page_settings (
  id text PRIMARY KEY DEFAULT 'default',
  hero_title jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  hero_description jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  primary_cta_label jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  secondary_cta_label jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Service Highlights (4 cards in Hero)
CREATE TABLE IF NOT EXISTS public.service_highlights (
  id text PRIMARY KEY,
  icon text NOT NULL DEFAULT 'ShieldCheck',
  title jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  description jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_highlights_sort
  ON public.service_highlights (sort_order, created_at);

-- 3. Service Catalog (Opsi Layanan)
CREATE TABLE IF NOT EXISTS public.services (
  id text PRIMARY KEY,
  slug text NOT NULL UNIQUE,
  icon text NOT NULL DEFAULT 'Cpu',
  image_url text,
  title jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  description jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  features jsonb NOT NULL DEFAULT '{"id":[],"en":[],"zh-CN":[]}'::jsonb,
  cta_label jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_services_sort
  ON public.services (sort_order, created_at);

-- 4. Service Workflows (Alur Pelaksanaan)
CREATE TABLE IF NOT EXISTS public.service_workflows (
  id text PRIMARY KEY,
  step_number text NOT NULL DEFAULT '01',
  title jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  description jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_workflows_sort
  ON public.service_workflows (sort_order, created_at);

-- 5. Service FAQs
CREATE TABLE IF NOT EXISTS public.service_faqs (
  id text PRIMARY KEY,
  question jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  answer jsonb NOT NULL DEFAULT '{"id":"","en":"","zh-CN":""}'::jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_service_faqs_sort
  ON public.service_faqs (sort_order, created_at);

-- ============================================================================
-- RLS & Grants
-- ============================================================================

-- service_page_settings
ALTER TABLE public.service_page_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_page_settings_public_select" ON public.service_page_settings;
CREATE POLICY "service_page_settings_public_select"
  ON public.service_page_settings
  FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "service_page_settings_staff_all" ON public.service_page_settings;
CREATE POLICY "service_page_settings_staff_all"
  ON public.service_page_settings
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.service_page_settings TO anon;
GRANT ALL ON TABLE public.service_page_settings TO authenticated;
GRANT ALL ON TABLE public.service_page_settings TO service_role;

-- service_highlights
ALTER TABLE public.service_highlights ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_highlights_public_select" ON public.service_highlights;
CREATE POLICY "service_highlights_public_select"
  ON public.service_highlights
  FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "service_highlights_staff_all" ON public.service_highlights;
CREATE POLICY "service_highlights_staff_all"
  ON public.service_highlights
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.service_highlights TO anon;
GRANT ALL ON TABLE public.service_highlights TO authenticated;
GRANT ALL ON TABLE public.service_highlights TO service_role;

-- services
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "services_public_select" ON public.services;
CREATE POLICY "services_public_select"
  ON public.services
  FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "services_staff_all" ON public.services;
CREATE POLICY "services_staff_all"
  ON public.services
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.services TO anon;
GRANT ALL ON TABLE public.services TO authenticated;
GRANT ALL ON TABLE public.services TO service_role;

-- service_workflows
ALTER TABLE public.service_workflows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_workflows_public_select" ON public.service_workflows;
CREATE POLICY "service_workflows_public_select"
  ON public.service_workflows
  FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "service_workflows_staff_all" ON public.service_workflows;
CREATE POLICY "service_workflows_staff_all"
  ON public.service_workflows
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.service_workflows TO anon;
GRANT ALL ON TABLE public.service_workflows TO authenticated;
GRANT ALL ON TABLE public.service_workflows TO service_role;

-- service_faqs
ALTER TABLE public.service_faqs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "service_faqs_public_select" ON public.service_faqs;
CREATE POLICY "service_faqs_public_select"
  ON public.service_faqs
  FOR SELECT
  USING (is_active);

DROP POLICY IF EXISTS "service_faqs_staff_all" ON public.service_faqs;
CREATE POLICY "service_faqs_staff_all"
  ON public.service_faqs
  USING (public.has_cms_capability('content'::text))
  WITH CHECK (public.has_cms_capability('content'::text));

GRANT SELECT ON TABLE public.service_faqs TO anon;
GRANT ALL ON TABLE public.service_faqs TO authenticated;
GRANT ALL ON TABLE public.service_faqs TO service_role;

-- ============================================================================
-- Storage Policy: allow 'services/*' uploads in 'media' bucket for content staff
-- ============================================================================
CREATE OR REPLACE FUNCTION public.can_manage_cms_media(p_path text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER
  SET search_path TO ''
  AS $_$
  SELECT public.is_super_admin() OR
    (split_part(p_path, '/', 1) IN ('products', 'brochures', 'models', 'documents')
      AND public.has_cms_capability('operations')) OR
    (split_part(p_path, '/', 1) IN ('brands', 'team', 'grup_kami', 'partners', 'distribution', 'compro', 'certificates', 'services')
      AND public.has_cms_capability('content')) OR
    (p_path ~ '^portfolio/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[a-z0-9][a-z0-9._-]*[.](jpg|jpeg|png|webp)$'
      AND public.has_cms_capability('content'));
$_$;

GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_manage_cms_media(text) TO service_role;

-- ============================================================================
-- Seed Data (idempotent ON CONFLICT DO NOTHING so admin edits are preserved)
-- ============================================================================

INSERT INTO public.service_page_settings
  (id, hero_title, hero_description, primary_cta_label, secondary_cta_label)
VALUES (
  'default',
  '{"id":"Smart Technology is Yours","en":"Smart Technology is Yours","zh-CN":"Smart Technology is Yours"}'::jsonb,
  '{"id":"PT Autentik Karya Analitika menghadirkan ekosistem layanan lengkap, mulai dari furnitur laboratorium, instalasi pengolahan air limbah, pemurnian air, dry cabinet, timbangan, hingga pemantauan suhu dan kelembapan ruangan, freezer, serta retort berbasis IoT yang bekerja secara real-time.","en":"PT Autentik Karya Analitika delivers a complete service ecosystem spanning laboratory furniture, wastewater treatment plants, water purification, dry cabinets, analytical balances, and real-time IoT temperature and humidity monitoring for rooms, freezers, and retorts.","zh-CN":"PT Autentik Karya Analitika 打造完整的服务生态，涵盖实验室家具、污水处理系统、纯水净化、防潮柜、天平，以及面向洁净室、冷柜与杀菌釜的实时物联网温湿度监测系统。"}'::jsonb,
  '{"id":"Hubungi Tim Layanan","en":"Contact Our Service Team","zh-CN":"联系服务团队"}'::jsonb,
  '{"id":"Lihat Katalog Layanan","en":"View Service Catalogue","zh-CN":"查看服务目录"}'::jsonb
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.service_highlights
  (id, icon, title, description, sort_order, is_active)
VALUES
  (
    'hl-iso',
    'ShieldCheck',
    '{"id":"Standar ISO 9001:2015","en":"ISO 9001:2015 Standard","zh-CN":"ISO 9001:2015 标准"}'::jsonb,
    '{"id":"Standar internasional Sistem Manajemen Mutu (SMM).","en":"International Quality Management System (QMS) standard.","zh-CN":"国际质量管理体系（QMS）认证标准。"}'::jsonb,
    0,
    true
  ),
  (
    'hl-iot',
    'Cpu',
    '{"id":"IoT Smart System","en":"IoT Smart System","zh-CN":"IoT Smart System"}'::jsonb,
    '{"id":"Pengiriman dan pemantauan data sensor secara otomatis dan real-time berbasis cloud.","en":"Automated, real-time cloud sensor data transmission and monitoring.","zh-CN":"基于云端的传感器数据自动实时传输与监测。"}'::jsonb,
    1,
    true
  ),
  (
    'hl-technicians',
    'Wrench',
    '{"id":"Teknisi Berpengalaman","en":"Experienced Technicians","zh-CN":"经验丰富的技术人员"}'::jsonb,
    '{"id":"Dukungan ahli tersertifikasi untuk instalasi presisi.","en":"Certified specialist support for precise installation.","zh-CN":"由认证专业人员支持精密安装。"}'::jsonb,
    2,
    true
  ),
  (
    'hl-support',
    'Clock',
    '{"id":"Dukungan Purnajual","en":"After-Sales Support","zh-CN":"售后支持"}'::jsonb,
    '{"id":"Respons cepat & pemeliharaan berkesinambungan.","en":"Prompt response and continuous maintenance.","zh-CN":"快速响应并提供持续维护。"}'::jsonb,
    3,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.services
  (id, slug, icon, image_url, title, description, features, cta_label, sort_order, is_active)
VALUES
  (
    'svc-iot-monitoring',
    'smart-environmental-monitoring',
    'Cpu',
    NULL,
    '{"id":"Smart Environmental Monitoring (IoT)","en":"Smart Environmental Monitoring (IoT)","zh-CN":"Smart Environmental Monitoring (IoT)"}'::jsonb,
    '{"id":"Monitoring hingga controlling berbagai parameter lingkungan seperti suhu, kelembapan, hingga baku mutu air secara real-time dan akurat.","en":"Real-time, accurate monitoring and controlling of environmental parameters including temperature, humidity, and water quality standards.","zh-CN":"对温度、湿度及水质标准等多种环境参数进行实时精准的监测与控制。"}'::jsonb,
    '{"id":["Real-Time Online Monitoring","Easy Reporting (PDF, XLS, CSV)","Adjustable","Long-Lasting"],"en":["Real-Time Online Monitoring","Easy Reporting (PDF, XLS, CSV)","Adjustable","Long-Lasting"],"zh-CN":["实时在线监测（Real-Time Online Monitoring）","便捷报表导出（PDF、XLS、CSV）","灵活可调（Adjustable）","经久耐用（Long-Lasting）"]}'::jsonb,
    '{"id":"Konsultasikan Layanan Ini","en":"Consult About This Service","zh-CN":"咨询此项服务"}'::jsonb,
    0,
    true
  ),
  (
    'svc-custom-consulting',
    'konsultasi-teknis-custom-product',
    'Headset',
    NULL,
    '{"id":"Konsultasi Teknis Custom Product","en":"Custom Product Technical Consulting","zh-CN":"定制产品技术咨询"}'::jsonb,
    '{"id":"Melayani konsultasi teknis dan manufaktur perangkat sesuai kebutuhan konsumen.","en":"Technical consultation and custom device manufacturing tailored to customer requirements.","zh-CN":"根据客户具体需求提供技术咨询及定制设备制造服务。"}'::jsonb,
    '{"id":["Analisis kebutuhan dan desain solusi","Pengembangan dan perakitan kustom","Dukungan implementasi"],"en":["Requirements analysis and solution design","Custom development and assembly","Implementation support"],"zh-CN":["需求分析与方案设计","定制化研发与组装","实施落地支持"]}'::jsonb,
    '{"id":"Konsultasikan Layanan Ini","en":"Consult About This Service","zh-CN":"咨询此项服务"}'::jsonb,
    1,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.service_workflows
  (id, step_number, title, description, sort_order, is_active)
VALUES
  (
    'wf-01',
    '01',
    '{"id":"Konsultasi & Survei Lokasi","en":"Consultation & Site Survey","zh-CN":"咨询与现场勘察"}'::jsonb,
    '{"id":"Tim teknis kami melakukan asesmen awal mendalam terhadap kebutuhan spesifik dan kondisi aktual di lapangan.","en":"Our technical team conducts an in-depth initial assessment of specific needs and actual site conditions.","zh-CN":"技术团队深入评估具体需求及现场实际条件。"}'::jsonb,
    0,
    true
  ),
  (
    'wf-02',
    '02',
    '{"id":"Desain & Rekayasa Solusi","en":"Solution Design & Engineering","zh-CN":"方案设计与工程"}'::jsonb,
    '{"id":"Penyusunan dokumen rekayasa teknis, spesifikasi instrumen, serta estimasi anggaran yang efisien.","en":"Preparation of engineering documents, instrument specifications, and efficient budget estimates.","zh-CN":"编制技术工程文档、仪器规格及合理预算。"}'::jsonb,
    1,
    true
  ),
  (
    'wf-03',
    '03',
    '{"id":"Instalasi & Integrasi","en":"Installation & Integration","zh-CN":"安装与集成"}'::jsonb,
    '{"id":"Pemasangan fisik, pengabelan, dan integrasi perangkat IoT / instrumen oleh teknisi berpengalaman.","en":"Physical installation, wiring, and IoT device/instrument integration by experienced technicians.","zh-CN":"由经验丰富的技术人员完成实体安装、布线及物联网设备或仪器集成。"}'::jsonb,
    2,
    true
  ),
  (
    'wf-04',
    '04',
    '{"id":"Testing & Commissioning","en":"Testing & Commissioning","zh-CN":"测试与调试"}'::jsonb,
    '{"id":"Pengujian fungsionalitas menyeluruh, kalibrasi awal, serta uji coba operasional.","en":"Comprehensive functional testing, initial calibration, and operational trials.","zh-CN":"进行全面功能测试、初始校准及运行试验。"}'::jsonb,
    3,
    true
  ),
  (
    'wf-05',
    '05',
    '{"id":"Pelatihan & Serah Terima","en":"Training & Handover","zh-CN":"培训与交付"}'::jsonb,
    '{"id":"Pelatihan komprehensif bagi personel operator serta penyerahan sertifikat garansi dan dokumentasi resmi.","en":"Comprehensive operator training and handover of warranty certificates and official documentation.","zh-CN":"为操作人员提供全面培训，并交付保修证书及正式文档。"}'::jsonb,
    4,
    true
  )
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.service_faqs
  (id, question, answer, sort_order, is_active)
VALUES
  (
    'faq-system',
    '{"id":"Apakah sistem IoT dapat disesuaikan dengan kebutuhan pabrik kami?","en":"Can the IoT system be adapted to our plant’s needs?","zh-CN":"物联网系统能否适应我们工厂的需求？"}'::jsonb,
    '{"id":"Tentu saja. Perangkat keras IoT dan dashboard pemantauan cloud kami dikembangkan secara modular dan in-house, sehingga dapat disesuaikan dengan protokol dan sensor yang ada di pabrik Anda.","en":"Certainly. Our IoT hardware and cloud monitoring dashboards are developed in-house with a modular approach, allowing adaptation to your plant’s existing protocols and sensors.","zh-CN":"可以。物联网硬件与云端监测仪表盘采用模块化自主开发方式，可适应工厂现有协议与传感器。"}'::jsonb,
    0,
    true
  ),
  (
    'faq-warranty',
    '{"id":"Berapa lama garansi layanan dan perangkat keras yang diberikan?","en":"How long is the service and hardware warranty?","zh-CN":"服务与硬件的保修期有多长？"}'::jsonb,
    '{"id":"Kami memberikan garansi resmi komponen dan layanan teknis hingga 12–24 bulan (tergantung paket layanan) lengkap dengan dukungan tim teknis purnajual.","en":"We provide an official component and technical-service warranty of up to 12–24 months, depending on the service package, together with after-sales technical support.","zh-CN":"根据服务方案，我们提供最长 12–24 个月的零部件及技术服务正式保修，并配套售后技术团队支持。"}'::jsonb,
    1,
    true
  ),
  (
    'faq-survey',
    '{"id":"Bagaimana cara mengajukan permintaan survei lokasi atau konsultasi awal?","en":"How do I request a site survey or initial consultation?","zh-CN":"如何申请现场勘察或初步咨询？"}'::jsonb,
    '{"id":"Anda dapat langsung menghubungi tim teknis kami melalui tombol Hubungi Tim Layanan atau melalui WhatsApp/Email. Tim kami siap merespons dalam 1x24 jam kerja.","en":"Contact our technical team using the Contact Our Service Team button or through WhatsApp/email. Our team is ready to respond within one working day.","zh-CN":"可通过“联系服务团队”按钮或 WhatsApp／电子邮件联系技术团队。我们可在一个工作日内响应。"}'::jsonb,
    2,
    true
  )
ON CONFLICT (id) DO NOTHING;

COMMIT;
