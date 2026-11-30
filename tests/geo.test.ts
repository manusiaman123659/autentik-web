import assert from "node:assert/strict";
import { describe, it } from "node:test";
import robots from "../app/robots";
import { organizationSchema, servicesPageSchema } from "../lib/seo/jsonLd";
import {
  buildLlmsFullTxt,
  buildLlmsTxt,
  type LlmsTechnicalDocumentInput,
} from "../lib/seo/llms";
import type { ProductRow } from "../lib/admin-data";
import idServices from "../messages/id/services.json";
import enServices from "../messages/en/services.json";
import zhServices from "../messages/zh-CN/services.json";

function makeProduct(overrides: Partial<ProductRow> = {}): ProductRow {
  return {
    id: "prod-1",
    slug: "talpha-exynet-now",
    name: "TALPHA EXYNET NOW",
    brand: "Talpha",
    brand_id: "talpha",
    category: "IoT Telemetry",
    product_type: "b2b_system",
    status: "published",
    is_active: true,
    deleted_at: null,
    trashed_at: null,
    description: "Sistem pemantauan kualitas air dan udara real-time.",
    specs: [
      { label: "Konektivitas", value: "LoRaWAN / 4G" },
      { label: "Proteksi", value: "IP65" },
    ],
    features: ["Alarm otomatis", "Enkripsi data"],
    image_url: "/images/products/talpha-3_TALPHA EXYNET NOW.jpg",
    gallery: [],
    brochure_url: null,
    model_3d_url: null,
    fulfillment_type: "custom_request",
    price: null,
    compare_at_price: null,
    stock: 0,
    sku: "TLP-EXY-01",
    weight_grams: null,
    min_purchase_qty: 1,
    is_store_visible: false,
    ...overrides,
  };
}

describe("GEO — Entity Graph & Structured Data (lib/seo/jsonLd)", () => {
  it("memperkaya organizationSchema dengan entitas merek, bahasa, dan domain keahlian tanpa titik pada PT", () => {
    const org = organizationSchema();
    assert.equal(org["@type"], "Organization");
    assert.equal(org.name, "PT Autentik Karya Analitika");
    assert.equal(org.name.includes("PT."), false);
    assert.ok(String(org["@id"]).endsWith("/#organization"));
    assert.deepEqual(org.contactPoint.availableLanguage, [
      "Indonesian",
      "English",
      "Chinese",
    ]);
    assert.ok(Array.isArray(org.knowsAbout) && org.knowsAbout.length >= 6);
    const brandNames = (org.brand as Array<{ name: string }>).map((b) => b.name);
    assert.deepEqual(brandNames, ["Autentik", "Talpha", "Ullun", "Cylab", "Epal"]);
  });

  it("membangun servicesPageSchema (@graph ItemList Service + FAQPage) untuk id, en, dan zh-CN", () => {
    for (const [locale, catalog, expectedPrefix] of [
      ["id", idServices.ui, "/services"],
      ["en", enServices.ui, "/en/services"],
      ["zh-CN", zhServices.ui, "/zh-cn/services"],
    ] as const) {
      const schema = servicesPageSchema(catalog, locale);
      assert.equal(schema["@context"], "https://schema.org");
      const graph = schema["@graph"] as Array<Record<string, unknown>>;
      assert.equal(graph.length, 2);

      const itemList = graph.find((node) => node["@type"] === "ItemList");
      const faqPage = graph.find((node) => node["@type"] === "FAQPage");
      assert.ok(itemList, `ItemList missing for ${locale}`);
      assert.ok(faqPage, `FAQPage missing for ${locale}`);

      const elements = itemList.itemListElement as Array<Record<string, unknown>>;
      assert.equal(elements.length, 6);
      const firstService = elements[0].item as Record<string, unknown>;
      assert.equal(firstService["@type"], "Service");
      assert.ok(String(firstService.url).endsWith(`${expectedPrefix}#iot-monitoring`));

      const questions = faqPage.mainEntity as Array<Record<string, unknown>>;
      assert.equal(questions.length, 4);
      assert.equal(questions[0].name, catalog.faq.items.calibration.question);
    }
  });
});

describe("GEO — AI Crawler Rules (app/robots)", () => {
  it("mengizinkan bot pencarian AI pada halaman publik & llms.txt serta memblokir rute privat/checkout", () => {
    const manifest = robots();
    const rules = Array.isArray(manifest.rules) ? manifest.rules : [manifest.rules];
    const aiRule = rules.find(
      (r) => Array.isArray(r.userAgent) && r.userAgent.includes("OAI-SearchBot"),
    );
    assert.ok(aiRule, "Aturan eksplisit AI crawler wajib ada");
    assert.ok((aiRule.userAgent as string[]).includes("PerplexityBot"));
    assert.ok((aiRule.userAgent as string[]).includes("ClaudeBot"));
    assert.ok((aiRule.allow as string[]).includes("/llms.txt"));
    assert.ok((aiRule.allow as string[]).includes("/llms-full.txt"));
    assert.ok((aiRule.disallow as string[]).includes("/admin/"));
    assert.ok((aiRule.disallow as string[]).includes("/api/"));
    assert.ok((aiRule.disallow as string[]).includes("/store/checkout"));
  });
});

describe("GEO — Generator /llms.txt dan /llms-full.txt (lib/seo/llms)", () => {
  it("hanya menyertakan produk b2b_system yang published, aktif, tidak diarsipkan, serta menyaring dokumen lead-gated", () => {
    const active = makeProduct({
      name: "TALPHA [EXYNET]\nNOW",
      slug: "talpha-exynet-now",
    });
    const archived = makeProduct({
      id: "prod-archived",
      name: "PRODUK ARSIP RAHASIA",
      deleted_at: "2026-05-01T00:00:00Z",
    });
    const draft = makeProduct({
      id: "prod-draft",
      name: "PRODUK DRAFT INTERNAL",
      status: "draft",
    });
    const sparepart = makeProduct({
      id: "prod-komponen",
      name: "KABEL SENSOR ECERAN",
      product_type: "sparepart",
    });

    const docs: LlmsTechnicalDocumentInput[] = [
      {
        id: "doc-pub",
        product_id: "prod-1",
        title: "Brosur Teknis",
        file_type: "pdf",
        file_size_kb: 512,
        requires_lead: false,
        file_url: "/docs/exynet.pdf",
        storage_path: null,
      },
      {
        id: "doc-gated",
        product_id: "prod-1",
        title: "Manual Internal",
        file_type: "pdf",
        file_size_kb: 1024,
        requires_lead: true,
        file_url: null,
        storage_path: "private/secret.pdf",
      },
      {
        id: "doc-malformed",
        product_id: "prod-1",
        title: "Link Berbahaya",
        file_type: "pdf",
        file_size_kb: 120,
        requires_lead: false,
        file_url: "javascript:alert(1)",
        storage_path: null,
      },
    ];

    const summary = buildLlmsTxt(
      [active, archived, draft, sparepart],
      "https://autentik.co.id",
    );
    assert.ok(summary.startsWith("# PT Autentik Karya Analitika\n"));
    assert.equal(summary.includes("PT."), false);
    assert.ok(summary.includes("https://autentik.co.id/products/talpha-exynet-now"));
    assert.ok(summary.includes("TALPHA (EXYNET) NOW"));
    assert.equal(summary.includes("PRODUK ARSIP RAHASIA"), false);
    assert.equal(summary.includes("PRODUK DRAFT INTERNAL"), false);
    assert.equal(summary.includes("KABEL SENSOR ECERAN"), false);

    const full = buildLlmsFullTxt(
      [active, archived, draft, sparepart],
      "https://autentik.co.id",
      docs,
    );
    assert.ok(full.includes("LoRaWAN / 4G"));
    assert.ok(full.includes("[Brosur Teknis](https://autentik.co.id/docs/exynet.pdf)"));
    assert.equal(full.includes("Manual Internal"), false);
    assert.equal(full.includes("private/secret.pdf"), false);
    assert.equal(full.includes("javascript:alert"), false);
  });
});
