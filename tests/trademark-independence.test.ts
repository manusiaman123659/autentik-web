import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  hasPdfMagicBytes,
  resolveIndependentTrademarkMedia,
  safePortfolioDocumentUrl,
  safePortfolioImageUrl,
  validatePortfolioDocumentFile,
} from "../lib/portfolio-media";
import { portfolioSchema } from "../lib/validations/portfolioSchema";

describe("Research & Partnership — Trademark Independence, PDF Support & Clean Copy", () => {
  it("memetakan seluruh 5 merek terdaftar (TALPHA, ePal, Cylab, Ullun, AUTENTIK) ke gambar & PDF satuan independen", () => {
    const rows = [
      { title: "TALPHA", image_url: "/images/compro/slide-10.jpg" },
      { title: "ePal", image_url: "/images/compro/slide-10.jpg" },
      { title: "Cylab", image_url: "/images/compro/slide-11.jpg" },
      { title: "Ullun", image_url: "/images/compro/slide-11.jpg" },
      {
        title: "AUTENTIK",
        image_url: "/images/trademarks/sertifikat-merek-autentik.jpg",
        document_url: "/documents/certificates/sertifikat-merek-autentik.pdf",
      },
    ];

    const resolved = rows.map((row) =>
      resolveIndependentTrademarkMedia({
        entry_kind: "trademark",
        title: row.title,
        image_url: row.image_url,
        image_alt: `Sertifikat Merek ${row.title}`,
        image_caption: `Sertifikat Merek: ${row.title}`,
        document_url: row.document_url,
      }),
    );

    const imageUrls = resolved.map((r) => r.image_url);
    const pdfUrls = resolved.map((r) => r.document_url);

    assert.deepEqual(imageUrls, [
      "/images/trademarks/sertifikat-merek-talpha.jpg",
      "/images/trademarks/sertifikat-merek-epal.jpg",
      "/images/trademarks/sertifikat-merek-cylab.jpg",
      "/images/trademarks/sertifikat-merek-ullun.jpg",
      "/images/trademarks/sertifikat-merek-autentik.jpg",
    ]);
    assert.deepEqual(pdfUrls, [
      "/documents/certificates/sertifikat-merek-talpha.pdf",
      "/documents/certificates/sertifikat-merek-epal.pdf",
      "/documents/certificates/sertifikat-merek-cylab.pdf",
      "/documents/certificates/sertifikat-merek-ullun.pdf",
      "/documents/certificates/sertifikat-merek-autentik.pdf",
    ]);

    for (const url of imageUrls) {
      assert.equal(safePortfolioImageUrl(url), url);
    }
    for (const url of pdfUrls) {
      assert.equal(safePortfolioDocumentUrl(url), url);
    }

    // Simulasi menonaktifkan 1 merek (Ullun): 4 merek lainnya tetap utuh & independen
    const activeOnly = resolved.filter((_, idx) => idx !== 3);
    assert.equal(activeOnly.length, 4);
    assert.equal(activeOnly[0].image_url, "/images/trademarks/sertifikat-merek-talpha.jpg");
    assert.equal(activeOnly[1].image_url, "/images/trademarks/sertifikat-merek-epal.jpg");
    assert.equal(activeOnly[2].image_url, "/images/trademarks/sertifikat-merek-cylab.jpg");
    assert.equal(activeOnly[3].image_url, "/images/trademarks/sertifikat-merek-autentik.jpg");
  });

  it("tidak menimpa URL gambar & PDF kustom (atau penghapusan eksplisit) yang disimpan admin", () => {
    const customImage =
      "https://example.supabase.co/storage/v1/object/public/media/portfolio/11111111-1111-4111-8111-111111111111/custom.png";
    const customPdf =
      "https://example.supabase.co/storage/v1/object/public/media/portfolio/11111111-1111-4111-8111-111111111111/sertifikat.pdf";

    const resolvedCustom = resolveIndependentTrademarkMedia({
      entry_kind: "trademark",
      title: "TALPHA",
      image_url: customImage,
      image_alt: "Sertifikat Kustom",
      image_caption: "Caption Kustom",
      document_url: customPdf,
    });

    assert.equal(resolvedCustom.image_url, customImage);
    assert.equal(resolvedCustom.document_url, customPdf);
    assert.equal(resolvedCustom.image_alt, "Sertifikat Kustom");
    assert.equal(resolvedCustom.image_caption, "Caption Kustom");

    // Jika admin sengaja menghapus PDF (document_url: null) pada entri yang sudah migrasi
    const resolvedCleared = resolveIndependentTrademarkMedia({
      entry_kind: "trademark",
      title: "TALPHA",
      image_url: "/images/trademarks/sertifikat-merek-talpha.jpg",
      image_alt: "Sertifikat Merek TALPHA",
      image_caption: "Sertifikat Merek: TALPHA",
      document_url: null,
    });
    assert.equal(resolvedCleared.document_url, null);
  });

  it("memvalidasi schema portofolio untuk kombinasi gambar & PDF independen serta file PDF", () => {
    const pdfOnly = portfolioSchema.safeParse({
      title: "Merek Baru",
      summary: "Trademark / Sertifikat Merek",
      entryKind: "trademark",
      imageUrl: null,
      documentUrl: "/documents/certificates/sertifikat-merek-talpha.pdf",
      status: "published",
      sortOrder: 10,
    });
    assert.equal(pdfOnly.success, true);

    const invalidPdf = portfolioSchema.safeParse({
      title: "Merek Baru",
      summary: "Trademark / Sertifikat Merek",
      entryKind: "trademark",
      documentUrl: "https://evil.example.com/fake.pdf",
      status: "published",
      sortOrder: 10,
    });
    assert.equal(invalidPdf.success, false);

    assert.equal(
      validatePortfolioDocumentFile({ type: "application/pdf", size: 1024 * 500 }),
      null,
    );
    assert.notEqual(
      validatePortfolioDocumentFile({ type: "image/png", size: 1024 }),
      null,
    );
    assert.notEqual(
      validatePortfolioDocumentFile({ type: "application/pdf", size: 20 * 1024 * 1024 }),
      null,
    );

    // Validasi magic bytes "%PDF-" (5 byte pertama)
    assert.equal(hasPdfMagicBytes(new TextEncoder().encode("%PDF-1.7")), true);
    assert.equal(hasPdfMagicBytes(new TextEncoder().encode("<html>fake")), false);
    assert.equal(hasPdfMagicBytes(new TextEncoder().encode("%PDF")), false);
  });

  it("bebas dari singkatan internal AKA pada seluruh terjemahan research.json (id, en, zh-CN)", () => {
    for (const locale of ["id", "en", "zh-CN"]) {
      const content = readFileSync(
        resolve(process.cwd(), "messages", locale, "research.json"),
        "utf8",
      );
      assert.equal(
        /\bAKA\b/.test(content),
        false,
        `Singkatan AKA masih ditemukan di messages/${locale}/research.json`,
      );
    }
  });
});
