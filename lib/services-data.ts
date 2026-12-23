import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import {
  DEFAULT_SERVICES_CMS_BUNDLE,
  DEFAULT_SERVICE_FAQS,
  DEFAULT_SERVICE_HIGHLIGHTS,
  DEFAULT_SERVICES_LIST,
  DEFAULT_SERVICE_SETTINGS,
  DEFAULT_SERVICE_WORKFLOWS,
  normalizeLocalizedList,
  normalizeLocalizedText,
  normalizeServiceIcon,
  type LocalizedText,
  type ServiceFaqData,
  type ServiceHighlightData,
  type ServiceItemData,
  type ServicePageSettingsData,
  type ServiceWorkflowData,
  type ServicesCmsBundle,
} from "@/lib/data/services-cms";

export interface PublicFooterServiceItem {
  id: string;
  slug: string;
  title: LocalizedText;
}

/**
 * Pembacaan ringan server-only khusus daftar layanan aktif untuk Footer.
 * Mengikuti sort_order & is_active=true dari public.services, dengan fallback aman
 * ke DEFAULT_SERVICES_LIST jika query gagal.
 */
export async function getPublicFooterServices(): Promise<PublicFooterServiceItem[]> {
  try {
    const supabase = createClient(await cookies());
    const { data, error } = await supabase
      .from("services")
      .select("id, slug, title, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });

    if (error) {
      return DEFAULT_SERVICES_LIST.map((s) => ({
        id: s.id,
        slug: s.slug,
        title: s.title,
      }));
    }

    return (data ?? []).map((row) => ({
      id: String(row.id ?? ""),
      slug: String(row.slug ?? ""),
      title: normalizeLocalizedText(row.title),
    }));
  } catch {
    return DEFAULT_SERVICES_LIST.map((s) => ({
      id: s.id,
      slug: s.slug,
      title: s.title,
    }));
  }
}

function mapSettings(row: Record<string, unknown> | null | undefined): ServicePageSettingsData {
  if (!row) return DEFAULT_SERVICE_SETTINGS;
  return {
    id: typeof row.id === "string" ? row.id : "default",
    hero_title: normalizeLocalizedText(row.hero_title, DEFAULT_SERVICE_SETTINGS.hero_title),
    hero_description: normalizeLocalizedText(row.hero_description, DEFAULT_SERVICE_SETTINGS.hero_description),
    primary_cta_label: normalizeLocalizedText(row.primary_cta_label, DEFAULT_SERVICE_SETTINGS.primary_cta_label),
    secondary_cta_label: normalizeLocalizedText(row.secondary_cta_label, DEFAULT_SERVICE_SETTINGS.secondary_cta_label),
    updated_at: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

function mapHighlight(row: Record<string, unknown>): ServiceHighlightData {
  return {
    id: String(row.id ?? ""),
    icon: normalizeServiceIcon(row.icon, "ShieldCheck"),
    title: normalizeLocalizedText(row.title),
    description: normalizeLocalizedText(row.description),
    sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
    is_active: row.is_active !== false,
  };
}

function mapService(row: Record<string, unknown>): ServiceItemData {
  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    icon: normalizeServiceIcon(row.icon, "Cpu"),
    image_url: typeof row.image_url === "string" && row.image_url.trim() ? row.image_url.trim() : null,
    title: normalizeLocalizedText(row.title),
    description: normalizeLocalizedText(row.description),
    features: normalizeLocalizedList(row.features),
    cta_label: normalizeLocalizedText(row.cta_label, {
      id: "Konsultasikan Layanan Ini",
      en: "Consult About This Service",
      "zh-CN": "咨询此项服务",
    }),
    sort_order: typeof row.sort_order === "number" ? row.sort_order : 0,
    is_active: row.is_active !== false,
  };
}

function mapWorkflow(row: Record<string, unknown>, idx: number): ServiceWorkflowData {
  const num = typeof row.step_number === "string" && row.step_number.trim()
    ? row.step_number.trim()
    : String(idx + 1).padStart(2, "0");
  return {
    id: String(row.id ?? ""),
    step_number: num,
    title: normalizeLocalizedText(row.title),
    description: normalizeLocalizedText(row.description),
    sort_order: typeof row.sort_order === "number" ? row.sort_order : idx,
    is_active: row.is_active !== false,
  };
}

function mapFaq(row: Record<string, unknown>, idx: number): ServiceFaqData {
  return {
    id: String(row.id ?? ""),
    question: normalizeLocalizedText(row.question),
    answer: normalizeLocalizedText(row.answer),
    sort_order: typeof row.sort_order === "number" ? row.sort_order : idx,
    is_active: row.is_active !== false,
  };
}

/**
 * Pembacaan server-only untuk halaman publik /services.
 * Fallback aman ke DEFAULT_SERVICES_CMS_BUNDLE jika migrasi belum dijalankan atau tabel masih kosong.
 */
export async function getPublicServicesCms(): Promise<ServicesCmsBundle> {
  try {
    const supabase = createClient(await cookies());
    const [settingsRes, highlightsRes, servicesRes, workflowsRes, faqsRes] = await Promise.all([
      supabase.from("service_page_settings").select("*").eq("id", "default").maybeSingle(),
      supabase
        .from("service_highlights")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("services")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("service_workflows")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("service_faqs")
        .select("*")
        .eq("is_active", true)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    const settings =
      !settingsRes.error && settingsRes.data
        ? mapSettings(settingsRes.data as Record<string, unknown>)
        : DEFAULT_SERVICE_SETTINGS;

    const highlights =
      !highlightsRes.error && highlightsRes.data && highlightsRes.data.length > 0
        ? highlightsRes.data.map((r) => mapHighlight(r as Record<string, unknown>))
        : DEFAULT_SERVICE_HIGHLIGHTS;

    const services =
      !servicesRes.error && servicesRes.data && servicesRes.data.length > 0
        ? servicesRes.data.map((r) => mapService(r as Record<string, unknown>))
        : DEFAULT_SERVICES_LIST;

    const workflows =
      !workflowsRes.error && workflowsRes.data && workflowsRes.data.length > 0
        ? workflowsRes.data.map((r, i) => mapWorkflow(r as Record<string, unknown>, i))
        : DEFAULT_SERVICE_WORKFLOWS;

    const faqs =
      !faqsRes.error && faqsRes.data && faqsRes.data.length > 0
        ? faqsRes.data.map((r, i) => mapFaq(r as Record<string, unknown>, i))
        : DEFAULT_SERVICE_FAQS;

    return { settings, highlights, services, workflows, faqs };
  } catch {
    return DEFAULT_SERVICES_CMS_BUNDLE;
  }
}

/**
 * Pembacaan server-only untuk panel admin /admin/layanan (semua baris termasuk nonaktif).
 */
export async function getAdminServicesCms(): Promise<{
  bundle: ServicesCmsBundle;
  migrationPending: boolean;
}> {
  try {
    const supabase = createClient(await cookies());
    const [settingsRes, highlightsRes, servicesRes, workflowsRes, faqsRes] = await Promise.all([
      supabase.from("service_page_settings").select("*").eq("id", "default").maybeSingle(),
      supabase
        .from("service_highlights")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("services")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("service_workflows")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
      supabase
        .from("service_faqs")
        .select("*")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);

    const anyError =
      settingsRes.error ||
      highlightsRes.error ||
      servicesRes.error ||
      workflowsRes.error ||
      faqsRes.error;

    if (anyError) {
      return {
        bundle: {
          settings: DEFAULT_SERVICE_SETTINGS,
          highlights: [],
          services: [],
          workflows: [],
          faqs: [],
        },
        migrationPending: true,
      };
    }

    return {
      bundle: {
        settings: mapSettings(settingsRes.data as Record<string, unknown> | null),
        highlights: (highlightsRes.data ?? []).map((r) => mapHighlight(r as Record<string, unknown>)),
        services: (servicesRes.data ?? []).map((r) => mapService(r as Record<string, unknown>)),
        workflows: (workflowsRes.data ?? []).map((r, i) => mapWorkflow(r as Record<string, unknown>, i)),
        faqs: (faqsRes.data ?? []).map((r, i) => mapFaq(r as Record<string, unknown>, i)),
      },
      migrationPending: false,
    };
  } catch {
    return {
      bundle: {
        settings: DEFAULT_SERVICE_SETTINGS,
        highlights: [],
        services: [],
        workflows: [],
        faqs: [],
      },
      migrationPending: true,
    };
  }
}
