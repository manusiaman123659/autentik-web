import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { parseBankAccount, type BankAccount } from "@/lib/bank-account";
import { groups as staticGroups } from "@/lib/data/groups";
import { partners as staticPartners } from "@/lib/data/partners";
import {
  CERTIFICATE_DOCUMENTS,
  type CertificateCategoryKey,
  type CertificateDocument,
} from "@/lib/data/certificates";
import { teamMembers as staticTeamMembers } from "@/lib/data/team";
import type { GroupCompany, Partner, TeamMember } from "@/types";
import type { DistributionEntity, DistributionType } from "@/types";
import { verifiedGroupDistribution } from "@/lib/data/distribution";
import { HERO_MAIN_BRAND_IDS, heroSlidesReadSchema } from "@/lib/validations/heroSchema";
import { logError } from "@/lib/logger";
import type { ProductRow } from "@/lib/admin-data";
import {
  parsePublicContactChannels,
  type CommunicationIntent,
  type PublicContactChannels,
  type ResolvedWhatsAppContacts,
  type WhatsAppContact,
} from "@/lib/communication";
import {
  parsePublicContactPageContent,
  parsePublicOffice,
  parsePublicSocials,
  type PublicCompanyOffice,
  type PublicContactPageContent,
  type PublicSocialLink,
} from "@/lib/contact-page-content";
import { getMikaJobs } from "@/lib/api/mika-career";
import type { MikaJobQueryParams, MikaJobsResponse } from "@/types/mika-career";
import { getSafeRecruitmentUrl } from "@/lib/recruitment-url";

export type { ProductRow };

export interface PublicBrandItem {
  id: string;
  name: string;
  logoSrc: string;
  logoSrcDark?: string;
  /** Value used for ?brand= query param on /products */
  brandFilter: string;
}

async function getSupabase() {
  const cookieStore = await cookies();
  return createClient(cookieStore);
}

export async function listPublicProductsByType(): Promise<ProductRow[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("product_type", "b2b_system")
    .eq("status", "published")
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("id", { ascending: true });
  if (error) {
    logError("listPublicProductsByType", error);
    return [];
  }
  return (data ?? []) as ProductRow[];
}

export async function getPublicProductBySlug(slug: string): Promise<ProductRow | null> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("slug", slug)
    .eq("product_type", "b2b_system")
    .eq("status", "published")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) {
    logError("getPublicProductBySlug", error);
    return null;
  }
  return data as ProductRow | null;
}

export interface PublicCareerListings {
  response: MikaJobsResponse;
  source: "mika" | "unavailable";
}

export async function getPublicCareerListings(
  params: MikaJobQueryParams = {},
): Promise<PublicCareerListings> {
  // Legacy careers have no verifiable company/provenance. They are retained
  // for admin CRUD only and must never resurrect on a recruitment outage.
  const response = await getMikaJobs(params);
  return { response, source: response.success ? "mika" : "unavailable" };
}

interface GroupRow {
  id: string;
  name: string;
  legal_name: string | null;
  logo_url: string | null;
  url: string | null;
}

export async function listPublicGroups(): Promise<GroupCompany[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("group_companies")
    .select("id, name, legal_name, logo_url, url")
    .eq("is_visible", true)
    .order("sort_order", { ascending: true });
  if (error) {
    console.error("[public-data] groups", error);
    return staticGroups;
  }
  if (!data || data.length === 0) return [];
  return (data as unknown as GroupRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    legalName: r.legal_name ?? undefined,
    logoUrl: r.logo_url ?? undefined,
    url: r.url ?? undefined,
  }));
}

interface PartnerRow {
  id: string;
  name: string;
  short_name: string | null;
  category: string | null;
  logo_url: string | null;
  url: string | null;
}

const VALID_PARTNER_CATEGORIES = new Set(["education", "industry", "government", "healthcare"]);

export async function listPublicPartners(): Promise<Partner[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("partners")
    .select("id, name, short_name, category, logo_url, url")
    .eq("is_visible", true)
    .order("sort_order", { ascending: true });
  if (error) {
    console.error("[public-data] partners", error);
    return staticPartners;
  }
  if (!data || data.length === 0) return [];
  return (data as unknown as PartnerRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    shortName: r.short_name ?? r.name,
    category: (r.category && VALID_PARTNER_CATEGORIES.has(r.category)
      ? r.category
      : "industry") as Partner["category"],
    logoUrl: r.logo_url ?? undefined,
    url: r.url ?? undefined,
  }));
}

export interface PublicCertificateItem extends CertificateDocument {
  category: CertificateCategoryKey;
  brandSlug?: string | null;
}

interface CompanyCertificateDbRow {
  id: string;
  category: string;
  title: string;
  certificate_number: string | null;
  badge: string | null;
  file_url: string;
  brand_slug: string | null;
}

const VALID_CERT_CATEGORIES = new Set<CertificateCategoryKey>([
  "trademark",
  "tkdn",
  "postel",
  "iso9001",
]);

function getStaticFallbackCertificates(): PublicCertificateItem[] {
  const out: PublicCertificateItem[] = [];
  (Object.keys(CERTIFICATE_DOCUMENTS) as CertificateCategoryKey[]).forEach((cat) => {
    for (const doc of CERTIFICATE_DOCUMENTS[cat]) {
      const guessedBrand =
        cat === "trademark" ? doc.id.replace(/^merek-/, "") : null;
      out.push({
        ...doc,
        category: cat,
        brandSlug: guessedBrand,
      });
    }
  });
  return out;
}

export async function listPublicCertificates(): Promise<PublicCertificateItem[]> {
  try {
    const supabase = await getSupabase();
    const { data, error } = await supabase
      .from("company_certificates")
      .select("id, category, title, certificate_number, badge, file_url, brand_slug")
      .eq("is_visible", true)
      .order("sort_order", { ascending: true })
      .order("title", { ascending: true });
    if (error) {
      logError("listPublicCertificates", error);
      return getStaticFallbackCertificates();
    }
    if (!data || data.length === 0) return [];
    return (data as unknown as CompanyCertificateDbRow[])
      .filter((r) => VALID_CERT_CATEGORIES.has(r.category as CertificateCategoryKey))
      .map((r) => ({
        id: r.id,
        category: r.category as CertificateCategoryKey,
        title: r.title,
        subtitle: r.certificate_number ?? "",
        badge: r.badge || undefined,
        pdfUrl: r.file_url,
        brandSlug: r.brand_slug,
      }));
  } catch (error) {
    logError("listPublicCertificates", error);
    return getStaticFallbackCertificates();
  }
}

interface DistributionRow {
  id: string;
  name: string;
  legal_name: string | null;
  short_name: string | null;
  distribution_type: DistributionType;
  parent_id: string | null;
  market_segment: string | null;
  region_label: string | null;
  city: string | null;
  province: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website_url: string | null;
  contact_name: string | null;
  logo_url: string | null;
  description: string | null;
  sort_order: number;
}

export async function listPublicDistributionEntities(): Promise<DistributionEntity[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("distribution_entities")
    .select(
      "id, name, legal_name, short_name, distribution_type, parent_id, market_segment, region_label, city, province, address, phone, email, website_url, contact_name, logo_url, description, sort_order",
    )
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });
  if (error) {
    logError("listPublicDistributionEntities", error);
    return verifiedGroupDistribution;
  }

  return ((data ?? []) as DistributionRow[]).map((row) => ({
    id: row.id,
    name: row.name,
    legalName: row.legal_name,
    shortName: row.short_name,
    distributionType: row.distribution_type,
    parentId: row.parent_id,
    marketSegment: row.market_segment,
    regionLabel: row.region_label,
    city: row.city,
    province: row.province,
    address: row.address,
    phone: row.phone,
    email: row.email,
    websiteUrl: row.website_url,
    contactName: row.contact_name,
    logoUrl: row.logo_url,
    description: row.description,
    sortOrder: row.sort_order,
  }));
}

interface TeamMemberRow {
  id: string;
  name: string;
  role: string;
  role_color: string | null;
  bio: string | null;
  image_url: string | null;
}

export async function listPublicTeamMembers(): Promise<TeamMember[]> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("team_members")
    .select("id, name, role, role_color, bio, image_url")
    .eq("is_visible", true)
    .order("sort_order", { ascending: true });
  if (error) {
    console.error("[public-data] team_members", error);
    return staticTeamMembers;
  }
  if (!data || data.length === 0) return [];
  return (data as unknown as TeamMemberRow[]).map((r) => ({
    id: r.id,
    name: r.name,
    role: r.role,
    roleColor: r.role_color ?? "teal",
    bio: r.bio ?? "",
    imageUrl: r.image_url ?? undefined,
  }));
}

interface BrandRow {
  id: string;
  name: string;
  logo_light: string | null;
  logo_dark: string | null;
}

export async function listPublicBrands(): Promise<PublicBrandItem[]> {
  try {
    const supabase = await getSupabase();
    const { data, error } = await supabase
      .from("brands")
      .select("id, name, logo_light, logo_dark")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("id", { ascending: true })
      .limit(5);
    if (error) {
      logError("listPublicBrands", error);
      return [];
    }
    return ((data ?? []) as BrandRow[]).map((r) => ({
      id: r.id,
      name: r.name,
      logoSrc: r.logo_light || r.logo_dark || "",
      logoSrcDark: r.logo_dark || r.logo_light || "",
      brandFilter: r.name,
    }));
  } catch (error) {
    logError("listPublicBrands", error);
    return [];
  }
}

export async function getRecruitmentUrl(): Promise<string | null> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "recruitment")
    .maybeSingle();
  if (error || !data) return null;
  const value = (data as { value: unknown }).value as { url?: string } | null;
  return getSafeRecruitmentUrl(value?.url);
}

export interface PublicContactSettings {
  channels: PublicContactChannels;
  office: PublicCompanyOffice | null;
  socials: PublicSocialLink[];
  content: PublicContactPageContent;
}

export async function getPublicContactSettings(locale: string): Promise<PublicContactSettings> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("site_settings")
    .select("key,value")
    .in("key", ["whatsapp", "contact", "socials", "contact_page"]);
  if (error) {
    logError("getPublicContactSettings", error);
    return { channels: { ppicAka: null, mikaSales: null, additional: [] }, office: null, socials: [], content: {} };
  }
  const rows = new Map((data ?? []).map((row: { key: string; value: unknown }) => [row.key, row.value]));
  return {
    channels: parsePublicContactChannels(rows.get("whatsapp")),
    office: parsePublicOffice(rows.get("contact")),
    socials: parsePublicSocials(rows.get("socials")),
    content: parsePublicContactPageContent(rows.get("contact_page"), locale),
  };
}

export async function getPublicContactChannels(): Promise<PublicContactChannels> {
  return (await getPublicContactSettings("id")).channels;
}

export async function getWhatsAppContact(intent: CommunicationIntent): Promise<WhatsAppContact | null> {
  const channels = await getPublicContactChannels();
  const isAka = intent === "aka_component_inquiry" || intent === "aka_commerce_support" || intent === "aka_order_support";
  return isAka ? channels.ppicAka : channels.mikaSales;
}

export async function getWhatsAppContacts(): Promise<ResolvedWhatsAppContacts> {
  const channels = await getPublicContactChannels();
  return { ppicAka: channels.ppicAka, mikaSales: channels.mikaSales };
}

export async function getOwnedLegacyTransferBankAccount(orderCode: string): Promise<BankAccount | null> {
  const supabase = await getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: ownedTransferOrder, error: orderError } = await supabase
    .from("orders")
    .select("id")
    .eq("order_code", orderCode)
    .eq("user_id", user.id)
    .eq("payment_method", "transfer")
    .is("deleted_at", null)
    .maybeSingle();
  if (orderError || !ownedTransferOrder) return null;

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("site_settings")
    .select("value")
    .eq("key", "bank_account")
    .maybeSingle();
  if (error || !data) return null;
  return parseBankAccount((data as { value: unknown }).value);
}

export async function getCompanyContact(): Promise<{
  address: string;
  email: string;
  phone: string;
  mapsQuery: string;
  mapEmbed: string;
} | null> {
  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("site_settings")
    .select("value")
    .eq("key", "contact")
    .maybeSingle();
  if (error || !data) return null;
  const value = (data as { value: unknown }).value as {
    address?: string;
    email?: string;
    phone?: string;
    mapsQuery?: string;
    mapEmbed?: string;
  } | null;
  const address = typeof value?.address === "string" ? value.address.trim() : "";
  const email = typeof value?.email === "string" ? value.email.trim() : "";
  const phone = typeof value?.phone === "string" ? value.phone.trim() : "";
  const mapsQuery = typeof value?.mapsQuery === "string" ? value.mapsQuery.trim() : "";
  const mapEmbed = typeof value?.mapEmbed === "string" ? value.mapEmbed.trim() : "";
  if (!address && !email && !phone) return null;
  return { address, email, phone, mapsQuery, mapEmbed };
}

export interface HeroSlideResolved {
  key: string;
  badge: string;
  subtitle: string;
  ctaLink: string | null;
  ctaLabel: string;
  productImage: string | null;
  productName: string;
  accentColor: string;
  isCompanyFallback: boolean;
}

const COMPANY_HERO_FALLBACK: HeroSlideResolved[] = [
  {
    key: "company",
    badge: "Perusahaan Manufaktur",
    subtitle: "Produsen produk teknologi industri Indonesia.",
    ctaLink: "/products",
    ctaLabel: "Lihat Produk",
    productImage: null,
    productName: "PT Autentik Karya Analitika",
    accentColor: "#0EA5A0",
    isCompanyFallback: true,
  },
];

function safeBrandColor(value: string | null): string {
  return value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#0EA5A0";
}

export async function getHomepageFeaturedProducts(): Promise<ProductRow[]> {
  try {
    const supabase = await getSupabase();
    const { data, error } = await supabase
      .from("site_settings")
      .select("value")
      .eq("key", "home_hero")
      .maybeSingle();
    if (error || !data) return [];

    const value = (data as { value: unknown }).value;
    const parsed = heroSlidesReadSchema.safeParse(value);
    if (!parsed.success || parsed.data.slides.length === 0) return [];

    const productIds = [...new Set(parsed.data.slides.map((slide) => slide.productId))];
    const { data: products, error: productsError } = await supabase
      .from("products")
      .select("*")
      .in("id", productIds)
      .eq("product_type", "b2b_system")
      .eq("status", "published")
      .eq("is_active", true)
      .in("brand_id", HERO_MAIN_BRAND_IDS)
      .is("deleted_at", null);
    if (productsError) return [];

    const productMap = new Map((products ?? []).map((product) => [product.id, product as ProductRow]));
    const selectedBrands = new Set<string>();
    return parsed.data.slides.flatMap((slide): ProductRow[] => {
      const product = productMap.get(slide.productId);
      const brandId = product?.brand_id;
      if (!product || !brandId || selectedBrands.has(brandId)) return [];
      selectedBrands.add(brandId);
      return [product];
    });
  } catch (err) {
    logError("getHomepageFeaturedProducts", err);
    return [];
  }
}

export function resolveHeroSlides(products: ProductRow[]): HeroSlideResolved[] {
  const resolved = products.map((product): HeroSlideResolved => ({
    key: product.id,
    badge: product.brand || "Produk Unggulan",
    subtitle: product.description ?? "",
    ctaLink: `/products/${product.slug}`,
    ctaLabel: "Lihat Produk",
    productImage: product.image_url ?? null,
    productName: product.name,
    accentColor: safeBrandColor(product.brand_color ?? null),
    isCompanyFallback: false,
  }));
  return resolved.length > 0 ? resolved : COMPANY_HERO_FALLBACK;
}
