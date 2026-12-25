import "server-only";
import { cookies } from "next/headers";
import { requireCapability } from "@/lib/admin";
import { createClient } from "@/utils/supabase/server";
import { portfolioIdSchema } from "@/lib/validations/portfolioSchema";
import {
  resolveIndependentTrademarkMedia,
  safePortfolioDocumentUrl,
  safePortfolioImageUrl,
} from "@/lib/portfolio-media";
import type { PortfolioRow, PublicPortfolio } from "@/lib/portfolio-types";

const PUBLIC_COLUMNS_WITH_DOC =
  "id,title,summary,description,entry_kind,category_label,organization_name,image_url,image_alt,image_caption,document_url,sort_order";
const PUBLIC_COLUMNS_LEGACY =
  "id,title,summary,description,entry_kind,category_label,organization_name,image_url,image_alt,image_caption,sort_order";

function normalizeAdminRow(raw: Record<string, unknown>): PortfolioRow {
  const base = raw as unknown as PortfolioRow & { document_url?: string | null };
  const resolved = resolveIndependentTrademarkMedia({
    entry_kind: base.entry_kind,
    title: base.title,
    image_url: base.image_url,
    image_alt: base.image_alt,
    image_caption: base.image_caption,
    document_url: base.document_url,
  });
  return {
    ...base,
    image_url: resolved.image_url,
    image_alt: resolved.image_alt,
    image_caption: resolved.image_caption,
    document_url: resolved.document_url,
  };
}

export async function listAdminPortfolios(): Promise<PortfolioRow[]> {
  await requireCapability("content");
  const supabase = createClient(await cookies());
  const { data, error } = await supabase
    .from("research_portfolios")
    .select("*")
    .order("sort_order")
    .order("id");
  if (error) {
    throw new Error("Gagal memuat portofolio. Pastikan migrasi portofolio telah diterapkan.");
  }
  return ((data ?? []) as Record<string, unknown>[]).map(normalizeAdminRow);
}

export async function getAdminPortfolio(id: string): Promise<PortfolioRow | null> {
  await requireCapability("content");
  if (!portfolioIdSchema.safeParse(id).success) return null;
  const supabase = createClient(await cookies());
  const { data, error } = await supabase
    .from("research_portfolios")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw new Error("Gagal memuat entri portofolio.");
  return data ? normalizeAdminRow(data as Record<string, unknown>) : null;
}

export async function listPublishedPortfolios(): Promise<{
  entries: PublicPortfolio[];
  unavailable: boolean;
}> {
  try {
    const supabase = createClient(await cookies());
    // Even a signed-in Editor must only see Published content on the public page.
    let { data, error } = await supabase
      .from("research_portfolios")
      .select(PUBLIC_COLUMNS_WITH_DOC)
      .eq("status", "published")
      .order("sort_order")
      .order("id");

    // Fallback aman bila migrasi penambahan kolom document_url belum dijalankan di DB
    if (error && error.code === "42703") {
      const retry = await supabase
        .from("research_portfolios")
        .select(PUBLIC_COLUMNS_LEGACY)
        .eq("status", "published")
        .order("sort_order")
        .order("id");
      data = retry.data as typeof data;
      error = retry.error;
    }

    if (error) return { entries: [], unavailable: true };

    const entries = ((data ?? []) as Array<
      Omit<PublicPortfolio, "document_url"> & { document_url?: string | null }
    >).map((row) => {
      const normalized = resolveIndependentTrademarkMedia(row);
      const validImageUrl = safePortfolioImageUrl(normalized.image_url);
      const validDocumentUrl = safePortfolioDocumentUrl(normalized.document_url);

      return {
        id: row.id,
        title: row.title,
        summary: row.summary,
        description: row.description,
        entry_kind: row.entry_kind,
        category_label: row.category_label,
        organization_name: row.organization_name,
        image_url: validImageUrl,
        image_alt: normalized.image_alt?.trim()
          ? normalized.image_alt
          : validImageUrl
            ? row.title
            : null,
        image_caption: normalized.image_caption,
        document_url: validDocumentUrl,
        sort_order: row.sort_order,
      };
    });

    return { entries, unavailable: false };
  } catch {
    return { entries: [], unavailable: true };
  }
}
