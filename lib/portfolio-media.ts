export const PORTFOLIO_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const PORTFOLIO_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PORTFOLIO_DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
export const PORTFOLIO_DOCUMENT_TYPES = ["application/pdf"] as const;

const LEGACY_IMAGES = new Set([
  "/images/compro/slide-10.jpg",
  "/images/compro/slide-11.jpg",
  "/images/trademarks/sertifikat-merek-talpha.jpg",
  "/images/trademarks/sertifikat-merek-epal.jpg",
  "/images/trademarks/sertifikat-merek-cylab.jpg",
  "/images/trademarks/sertifikat-merek-ullun.jpg",
  "/images/trademarks/sertifikat-merek-autentik.jpg",
]);

const LOCAL_DOCUMENTS = new Set([
  "/documents/certificates/sertifikat-merek-talpha.pdf",
  "/documents/certificates/sertifikat-merek-epal.pdf",
  "/documents/certificates/sertifikat-merek-cylab.pdf",
  "/documents/certificates/sertifikat-merek-ullun.pdf",
  "/documents/certificates/sertifikat-merek-autentik.pdf",
]);

const SINGLE_TRADEMARK_IMAGE_FALLBACK: Record<
  string,
  { url: string; alt: string; caption: string; pdfUrl: string }
> = {
  talpha: {
    url: "/images/trademarks/sertifikat-merek-talpha.jpg",
    alt: "Sertifikat Merek TALPHA milik PT Autentik Karya Analitika",
    caption: "Sertifikat Merek: TALPHA",
    pdfUrl: "/documents/certificates/sertifikat-merek-talpha.pdf",
  },
  epal: {
    url: "/images/trademarks/sertifikat-merek-epal.jpg",
    alt: "Sertifikat Merek ePal milik PT Autentik Karya Analitika",
    caption: "Sertifikat Merek: ePal",
    pdfUrl: "/documents/certificates/sertifikat-merek-epal.pdf",
  },
  cylab: {
    url: "/images/trademarks/sertifikat-merek-cylab.jpg",
    alt: "Sertifikat Merek Cylab milik PT Autentik Karya Analitika",
    caption: "Sertifikat Merek: Cylab",
    pdfUrl: "/documents/certificates/sertifikat-merek-cylab.pdf",
  },
  ullun: {
    url: "/images/trademarks/sertifikat-merek-ullun.jpg",
    alt: "Sertifikat Merek Ullun milik PT Autentik Karya Analitika",
    caption: "Sertifikat Merek: Ullun",
    pdfUrl: "/documents/certificates/sertifikat-merek-ullun.pdf",
  },
  autentik: {
    url: "/images/trademarks/sertifikat-merek-autentik.jpg",
    alt: "Sertifikat Merek AUTENTIK milik PT Autentik Karya Analitika",
    caption: "Sertifikat Merek: AUTENTIK",
    pdfUrl: "/documents/certificates/sertifikat-merek-autentik.pdf",
  },
};

const IMAGE_PATH =
  /^portfolio\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9][a-z0-9._-]*\.(?:jpg|jpeg|png|webp)$/;
const PDF_PATH =
  /^portfolio\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[a-z0-9][a-z0-9._-]*\.pdf$/;

/**
 * Hanya memetakan path 2-in-1 lama (/images/compro/slide-10.jpg & slide-11.jpg)
 * ke file sertifikat satuan masing-masing.
 * Tidak pernah menimpa URL gambar atau PDF kustom yang sudah diubah/diunggah admin.
 */
export function resolveIndependentTrademarkMedia(entry: {
  entry_kind: string;
  title: string;
  image_url: string | null;
  image_alt: string | null;
  image_caption: string | null;
  document_url?: string | null;
}): {
  image_url: string | null;
  image_alt: string | null;
  image_caption: string | null;
  document_url: string | null;
} {
  const isLegacyCombinedImage =
    entry.image_url === "/images/compro/slide-10.jpg" ||
    entry.image_url === "/images/compro/slide-11.jpg";
  const mapped =
    entry.entry_kind === "trademark"
      ? SINGLE_TRADEMARK_IMAGE_FALLBACK[entry.title.trim().toLowerCase()]
      : undefined;

  const resolvedImageUrl =
    isLegacyCombinedImage && mapped ? mapped.url : entry.image_url;
  const resolvedImageAlt =
    isLegacyCombinedImage && mapped ? mapped.alt : entry.image_alt;
  const resolvedImageCaption =
    isLegacyCombinedImage && mapped ? mapped.caption : entry.image_caption;

  // Jika kolom document_url belum tersedia di DB (undefined) atau baris masih memakai
  // gambar 2-in-1 lama tanpa PDF, berikan PDF resmi bawaan; jika admin sudah
  // menyimpan nilai eksplisit (URL kustom atau null setelah dihapus), hormati nilai DB.
  const resolvedDocumentUrl =
    entry.document_url !== undefined && !isLegacyCombinedImage
      ? entry.document_url
      : entry.document_url ?? (mapped ? mapped.pdfUrl : null);

  return {
    image_url: resolvedImageUrl,
    image_alt: resolvedImageAlt,
    image_caption: resolvedImageCaption,
    document_url: resolvedDocumentUrl,
  };
}

export function validatePortfolioImageFile(file: {
  type: string;
  size: number;
}): string | null {
  if (!(PORTFOLIO_IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return "Gunakan gambar JPEG, PNG, atau WebP.";
  }
  if (file.size <= 0 || file.size > PORTFOLIO_IMAGE_MAX_BYTES) {
    return "Ukuran gambar harus lebih dari 0 dan maksimal 5 MB.";
  }
  return null;
}

export function validatePortfolioDocumentFile(file: {
  type: string;
  size: number;
  name?: string;
}): string | null {
  const isPdfMime = (PORTFOLIO_DOCUMENT_TYPES as readonly string[]).includes(file.type);
  const isPdfExt = !file.type && Boolean(file.name?.toLowerCase().endsWith(".pdf"));
  if (!isPdfMime && !isPdfExt) {
    return "Dokumen sertifikat harus berformat PDF (.pdf).";
  }
  if (file.size <= 0 || file.size > PORTFOLIO_DOCUMENT_MAX_BYTES) {
    return "Ukuran dokumen PDF harus lebih dari 0 dan maksimal 15 MB.";
  }
  return null;
}

/**
 * Memeriksa 5 byte pertama file agar sesuai magic bytes dokumen PDF ("%PDF-").
 */
export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function parseSupabaseMediaPath(
  value: string,
  pattern: RegExp,
  projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  try {
    if (!projectUrl || value.length > 2048 || /[\u0000-\u001f\u007f]/.test(value)) {
      return null;
    }
    const project = new URL(projectUrl);
    const url = new URL(value);
    const prefix = "/storage/v1/object/public/media/";
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.origin !== project.origin ||
      !url.pathname.startsWith(prefix)
    ) {
      return null;
    }
    const encoded = url.pathname.slice(prefix.length);
    if (/%(?:2f|5c|00)/i.test(encoded)) return null;
    const path = decodeURIComponent(encoded);
    return pattern.test(path) ? path : null;
  } catch {
    return null;
  }
}

export function portfolioImagePath(
  value: string,
  projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  return parseSupabaseMediaPath(value, IMAGE_PATH, projectUrl);
}

export function portfolioDocumentPath(
  value: string,
  projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  return parseSupabaseMediaPath(value, PDF_PATH, projectUrl);
}

export function isLegacyPortfolioImage(value: string): boolean {
  return LEGACY_IMAGES.has(value);
}

export function isLocalPortfolioDocument(value: string): boolean {
  return LOCAL_DOCUMENTS.has(value);
}

export function safePortfolioImageUrl(
  value: unknown,
  projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (typeof value !== "string") return null;
  return isLegacyPortfolioImage(value) || portfolioImagePath(value, projectUrl)
    ? value
    : null;
}

export function safePortfolioDocumentUrl(
  value: unknown,
  projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL,
): string | null {
  if (typeof value !== "string") return null;
  return isLocalPortfolioDocument(value) || portfolioDocumentPath(value, projectUrl)
    ? value
    : null;
}
