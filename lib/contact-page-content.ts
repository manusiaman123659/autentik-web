import {
  CONTACT_EDITORIAL_FIELDS, CONTACT_LOCALES, SOCIAL_PLATFORMS, isSafeMapsUrl, type ContactLocale,
} from "@/lib/validations/companyContactSchema";

export interface PublicCompanyOffice {
  address: string;
  email: string;
  secondaryEmail: string;
  phone: string;
  operatingHours: string;
  mapsQuery: string;
  mapsUrl: string;
  mapEmbed: string;
}

export interface PublicSocialLink {
  platform: typeof SOCIAL_PLATFORMS[number];
  label: string;
  href: string;
}

export type PublicContactPageContent = Partial<Record<string, string>>;

const controlPattern = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const htmlPattern = /<\/?[a-z][^>]*>/i;
const socialHosts: Record<typeof SOCIAL_PLATFORMS[number], string[]> = {
  instagram: ["instagram.com", "www.instagram.com"],
  linkedin: ["linkedin.com", "www.linkedin.com"],
  facebook: ["facebook.com", "www.facebook.com"],
  youtube: ["youtube.com", "www.youtube.com", "youtu.be"],
};

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max || controlPattern.test(trimmed) || htmlPattern.test(trimmed)) return null;
  return trimmed;
}

function email(value: unknown): string {
  const trimmed = text(value, 254);
  return trimmed && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) ? trimmed : "";
}

function mapsUrl(value: unknown, embed: boolean): string {
  const trimmed = text(value, 2048);
  return trimmed && isSafeMapsUrl(trimmed, embed) ? trimmed : "";
}

export function parsePublicOffice(value: unknown): PublicCompanyOffice | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  const office: PublicCompanyOffice = {
    address: text(raw.address, 500) ?? "",
    email: email(raw.email),
    secondaryEmail: email(raw.secondaryEmail),
    phone: text(raw.phone, 32) ?? "",
    operatingHours: text(raw.operatingHours, 200) ?? "",
    mapsQuery: text(raw.mapsQuery, 500) ?? "",
    mapsUrl: mapsUrl(raw.mapsUrl, false),
    mapEmbed: mapsUrl(raw.mapEmbed, true),
  };
  return office.address || office.email || office.phone ? office : null;
}

/** Inactive, duplicate, malformed or off-platform entries are dropped, never rendered. */
export function parsePublicSocials(value: unknown): PublicSocialLink[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const links: PublicSocialLink[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const raw = item as Record<string, unknown>;
    const platform = raw.platform as typeof SOCIAL_PLATFORMS[number];
    if (!SOCIAL_PLATFORMS.includes(platform) || seen.has(platform) || raw.active === false) continue;
    const label = text(raw.label, 80);
    const href = text(raw.href, 2048);
    if (!label || !href) continue;
    try {
      const url = new URL(href);
      if (url.protocol !== "https:" || url.username || url.password || url.port || !socialHosts[platform].includes(url.hostname)) continue;
    } catch {
      continue;
    }
    seen.add(platform);
    links.push({ platform, label, href });
  }
  return links;
}

/** Returns only valid CMS overrides; the UI keeps its translated copy for absent fields. */
export function parsePublicContactPageContent(value: unknown, locale: string): PublicContactPageContent {
  if (!CONTACT_LOCALES.includes(locale as ContactLocale) || !value || typeof value !== "object" || Array.isArray(value)) return {};
  const block = (value as Record<string, unknown>)[locale];
  if (!block || typeof block !== "object" || Array.isArray(block)) return {};
  const content: PublicContactPageContent = {};
  for (const [path] of CONTACT_EDITORIAL_FIELDS) {
    let node: unknown = block;
    for (const segment of path.split(".")) {
      node = node && typeof node === "object" && !Array.isArray(node) ? (node as Record<string, unknown>)[segment] : undefined;
    }
    const value = text(node, path.endsWith("description") ? 2000 : 160);
    if (value) content[path] = value;
  }
  return content;
}
