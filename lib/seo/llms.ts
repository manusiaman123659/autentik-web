import type { ProductRow } from "@/lib/admin-data";
import { getCanonicalOrigin, getSafeExternalUrl } from "@/lib/public-url";
import {
  isPublicTechnicalDocumentProduct,
  toPublicTechnicalDocument,
} from "@/lib/public-technical-document";
import idServices from "@/messages/id/services.json";

export interface LlmsTechnicalDocumentInput {
  id: string;
  product_id: string;
  title: string;
  file_type: string;
  file_size_kb: number | null;
  requires_lead: boolean;
  file_url: string | null;
  storage_path: string | null;
}

const SERVICE_ANCHOR_IDS = [
  "iot-monitoring",
  "lab-engineering",
  "calibration",
  "water-treatment",
  "platform-integration",
  "consulting",
] as const;

function sanitizeInline(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\[/g, "(")
    .replace(/\]/g, ")")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function resolvePublicUrl(rawUrl: string | null | undefined, origin: string): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || /[\\\u0000-\u001f\u007f]/.test(trimmed)) return null;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return new URL(trimmed, origin).href;
  }
  return getSafeExternalUrl(trimmed) ?? null;
}

function filterPublicB2BProducts(products: ProductRow[]): ProductRow[] {
  return products.filter(
    (product) =>
      isPublicTechnicalDocumentProduct(product) &&
      typeof product.slug === "string" &&
      /^[a-z0-9-]+$/i.test(product.slug.trim()),
  );
}

function buildCoreHeaderLines(origin: string): string[] {
  const ui = idServices.ui;

  return [
    "# PT Autentik Karya Analitika",
    "",
    "> Penyedia solusi teknologi industri, pemantauan kualitas & telemetri IoT, rekayasa furnitur laboratorium, pengolahan air murni & IPAL, serta layanan kalibrasi instrumen berstandar ISO/IEC 17025 di Indonesia.",
    "",
    "## Profil Perusahaan",
    "- Nama Resmi: PT Autentik Karya Analitika",
    "- Slogan: Smart Technology is Yours",
    "- Kantor Pusat: Jl. Klipang Ruko Amsterdam No.9E, Sendangmulyo, Tembalang, Kota Semarang, Jawa Tengah 50272, Indonesia",
    "- Standar Mutu: Sistem Manajemen Mutu ISO 9001:2015 & referensi metode kalibrasi ISO/IEC 17025",
    "- Bahasa Situs Publik: Bahasa Indonesia (`/`), English (`/en`), 简体中文 (`/zh-cn`)",
    `- Dokumentasi Lengkap LLM: [llms-full.txt](${origin}/llms-full.txt)`,
    "",
    "## Merek Resmi (In-House & Ekosistem Produk)",
    `- [Autentik](${origin}/products?brand=Autentik): Instrumen presisi laboratorium, dry cabinet pengontrol kelembaban, dan solusi otomasi industri.`,
    `- [Talpha](${origin}/products?brand=Talpha): Perangkat telemetri IoT, sensor pemantauan kualitas air, emisi udara, suhu, dan parameter lingkungan real-time.`,
    `- [Ullun](${origin}/products?brand=Ullun): Rekayasa tata ruang & furnitur laboratorium tahan kimia, fume hood, laminar air flow, dan biosafety cabinet.`,
    `- [Cylab](${origin}/products?brand=Cylab): Sistem pemurnian air industri dan laboratorium berbasis Reverse Osmosis (RO) dan Deionisasi (EDI).`,
    `- [Epal](${origin}/products?brand=Epal): Sistem pengolahan dan filtrasi air limbah industri (IPAL).`,
    "",
    "## Layanan Teknis & Rekayasa Utama",
    ...SERVICE_ANCHOR_IDS.map((id) => {
      const item = ui.items[id];
      return `- [${sanitizeInline(item.title)}](${origin}/services#${id}): ${sanitizeInline(item.description)} (Sektor: ${sanitizeInline(item.target)})`;
    }),
    "",
    "## Halaman Publik Utama",
    `- [Beranda](${origin}/): Ikhtisar solusi industri, merek resmi, dan produk unggulan.`,
    `- [Katalog Sistem B2B](${origin}/products): Spesifikasi teknis instrumen, sistem IoT, furnitur lab, dan pengolahan air.`,
    `- [Layanan & Rekayasa](${origin}/services): Portofolio 6 layanan teknis, 3 jalur pemenuhan pengadaan, alur proyek, dan FAQ.`,
    `- [Marketplace Komponen](${origin}/store): Pembelian langsung komponen & perangkat siap kirim.`,
    `- [Pengajuan Spesifikasi Kustom](${origin}/custom-request): Konsultasi rekayasa produk berdimensi atau protokol khusus.`,
    `- [Tentang Kami](${origin}/about): Visi, misi, nilai inti FIRST, kebijakan mutu ISO 9001:2015, grup, dan mitra.`,
    `- [Riset & Kemitraan](${origin}/research-partnership): Kapabilitas R&D in-house, kolaborasi institusi, dan HKI/merek terdaftar.`,
    `- [Jaringan Distributor](${origin}/distributors): Entitas grup distribusi dan mitra wilayah resmi.`,
    `- [Karier](${origin}/careers): Lowongan kerja dan program magang resmi PT Autentik Karya Analitika.`,
    `- [Kontak](${origin}/contact): Konsultasi teknis, permintaan survei lokasi, dan penawaran pengadaan.`,
  ];
}

export function buildLlmsTxt(
  products: ProductRow[],
  baseUrl: string = getCanonicalOrigin(),
): string {
  const origin = baseUrl.replace(/\/+$/, "");
  const eligible = filterPublicB2BProducts(products);
  const lines = [...buildCoreHeaderLines(origin), ""];

  lines.push("## Katalog Produk Sistem B2B Aktif");
  if (eligible.length === 0) {
    lines.push(
      `- Lihat daftar produk terbaru secara langsung di [Katalog Produk](${origin}/products).`,
    );
  } else {
    for (const product of eligible) {
      const name = sanitizeInline(product.name);
      const brand = sanitizeInline(product.brand);
      const category = sanitizeInline(product.category);
      const desc = sanitizeInline(product.description);
      const summary = desc.length > 180 ? `${desc.slice(0, 177).trimEnd()}...` : desc;
      const meta = [brand, category].filter(Boolean).join(" · ");
      lines.push(
        `- [${name}](${origin}/products/${product.slug.trim()})${meta ? ` (${meta})` : ""}: ${summary}`,
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}

function formatSpecs(product: ProductRow): string[] {
  const rawSpecs = product.specs as unknown;
  if (Array.isArray(rawSpecs)) {
    return rawSpecs
      .map((entry) => {
        if (!entry || typeof entry !== "object") return "";
        const label = sanitizeInline((entry as { label?: string }).label);
        const value = sanitizeInline((entry as { value?: string }).value);
        return label && value ? `${label}: ${value}` : "";
      })
      .filter(Boolean);
  }
  if (rawSpecs && typeof rawSpecs === "object") {
    return Object.entries(rawSpecs as Record<string, unknown>)
      .map(([k, v]) => {
        const label = sanitizeInline(k);
        const value = sanitizeInline(typeof v === "string" ? v : String(v ?? ""));
        return label && value ? `${label}: ${value}` : "";
      })
      .filter(Boolean);
  }
  return [];
}

function formatFeatures(product: ProductRow): string[] {
  if (!Array.isArray(product.features)) return [];
  return product.features
    .map((item) => {
      if (typeof item === "string") return sanitizeInline(item);
      if (item && typeof item === "object" && "title" in item) {
        return sanitizeInline(String((item as { title?: unknown }).title ?? ""));
      }
      return "";
    })
    .filter(Boolean);
}

export function buildLlmsFullTxt(
  products: ProductRow[],
  baseUrl: string = getCanonicalOrigin(),
  technicalDocs: LlmsTechnicalDocumentInput[] = [],
): string {
  const origin = baseUrl.replace(/\/+$/, "");
  const eligible = filterPublicB2BProducts(products);
  const ui = idServices.ui;

  const docsByProductId = new Map<string, Array<{ title: string; url: string }>>();
  for (const row of technicalDocs) {
    const pub = toPublicTechnicalDocument(row);
    if (!pub || pub.requires_lead) continue;
    const safeUrl = resolvePublicUrl(pub.file_url, origin);
    if (!safeUrl) continue;
    const bucket = docsByProductId.get(row.product_id) ?? [];
    bucket.push({ title: sanitizeInline(pub.title) || "Dokumen Teknis", url: safeUrl });
    docsByProductId.set(row.product_id, bucket);
  }

  const lines = [
    ...buildCoreHeaderLines(origin),
    "",
    "## Pertanyaan Umum Layanan Teknis (FAQ)",
    ...(["calibration", "system", "warranty", "survey"] as const).flatMap((key) => [
      `### ${sanitizeInline(ui.faq.items[key].question)}`,
      sanitizeInline(ui.faq.items[key].answer),
      "",
    ]),
    "## Detail Spesifikasi Produk Sistem B2B Aktif",
  ];

  if (eligible.length === 0) {
    lines.push(
      "",
      `Katalog detail tersedia di [${origin}/products](${origin}/products).`,
      "",
    );
    return lines.join("\n");
  }

  for (const product of eligible) {
    const name = sanitizeInline(product.name);
    const url = `${origin}/products/${product.slug.trim()}`;
    const brand = sanitizeInline(product.brand);
    const category = sanitizeInline(product.category);
    const desc = sanitizeInline(product.description);
    const specs = formatSpecs(product);
    const features = formatFeatures(product);
    const publicDocs = [...(docsByProductId.get(product.id) ?? [])];
    const brochureUrl = resolvePublicUrl(product.brochure_url, origin);
    if (brochureUrl && !publicDocs.some((d) => d.url === brochureUrl)) {
      publicDocs.unshift({ title: "Brosur Produk", url: brochureUrl });
    }

    lines.push("", `### [${name}](${url})`);
    if (brand) lines.push(`- Merek: ${brand}`);
    if (category) lines.push(`- Kategori: ${category}`);
    if (product.sku) lines.push(`- SKU: ${sanitizeInline(product.sku)}`);
    if (desc) lines.push(`- Deskripsi: ${desc}`);
    if (features.length > 0) {
      lines.push(`- Fitur Utama: ${features.join("; ")}`);
    }
    if (specs.length > 0) {
      lines.push(`- Spesifikasi Teknis: ${specs.join(" | ")}`);
    }
    if (publicDocs.length > 0) {
      lines.push(
        `- Dokumen Publik: ${publicDocs.map((d) => `[${d.title}](${d.url})`).join(", ")}`,
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}
