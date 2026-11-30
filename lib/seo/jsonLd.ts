import type { ProductRow } from "@/lib/admin-data";
import type { CareerPosition } from "@/lib/data/careers";
import { getCanonicalOrigin } from "@/lib/public-url";
import { localizeHref, type PublicLocale } from "@/i18n/locales";
import type { ResolvedProductContent } from "@/lib/product-translation-types";

const baseUrl = getCanonicalOrigin();
const ORGANIZATION_ID = `${baseUrl}/#organization`;

const OFFICIAL_BRANDS = [
  "Autentik",
  "Talpha",
  "Ullun",
  "Cylab",
  "Epal",
] as const;

const CORE_EXPERTISE = [
  "IoT Quality Monitoring & Telemetry",
  "Laboratory Furniture & Engineering",
  "ISO/IEC 17025 Equipment Calibration & Maintenance",
  "Industrial Water Treatment & Purification (RO/EDI/IPAL)",
  "Cloud Platform & Analytics Integration",
  "Technical Consulting & Laboratory Standardization Audits",
] as const;

const COMPANY = {
  "@id": ORGANIZATION_ID,
  name: "PT Autentik Karya Analitika",
  url: baseUrl,
  logo: `${baseUrl}/images/logo_aka/LOGO_AKA.jpg`,
  address: {
    "@type": "PostalAddress",
    streetAddress: "Jl. Klipang Ruko Amsterdam No.9E, Sendangmulyo, Tembalang",
    addressLocality: "Kota Semarang",
    addressRegion: "Jawa Tengah",
    postalCode: "50272",
    addressCountry: "ID",
  },
  areaServed: {
    "@type": "Country",
    name: "Indonesia",
  },
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "sales",
    email: "autentik.info@gmail.com",
    availableLanguage: ["Indonesian", "English", "Chinese"],
  },
  knowsAbout: [...CORE_EXPERTISE],
  brand: OFFICIAL_BRANDS.map((brandName) => ({
    "@type": "Brand",
    name: brandName,
  })),
};

export function organizationSchema() {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    ...COMPANY,
    sameAs: [],
  };
}

const SERVICE_ITEM_IDS = [
  "iot-monitoring",
  "lab-engineering",
  "calibration",
  "water-treatment",
  "platform-integration",
  "consulting",
] as const;

const SERVICE_FAQ_KEYS = [
  "calibration",
  "system",
  "warranty",
  "survey",
] as const;

export interface ServicesSchemaCatalog {
  catalogue: { title: string; description: string };
  items: Record<
    (typeof SERVICE_ITEM_IDS)[number],
    {
      title: string;
      description: string;
      target: string;
    }
  >;
  faq: {
    items: Record<
      (typeof SERVICE_FAQ_KEYS)[number],
      { question: string; answer: string }
    >;
  };
}

export function servicesPageSchema(
  ui: ServicesSchemaCatalog,
  locale: PublicLocale = "id",
) {
  const pageUrl = `${baseUrl}${localizeHref("/services", locale)}`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "ItemList",
        "@id": `${pageUrl}#services-list`,
        name: ui.catalogue.title,
        description: ui.catalogue.description,
        itemListElement: SERVICE_ITEM_IDS.map((id, idx) => {
          const item = ui.items[id];
          return {
            "@type": "ListItem",
            position: idx + 1,
            item: {
              "@type": "Service",
              "@id": `${pageUrl}#${id}`,
              name: item.title,
              description: item.description,
              url: `${pageUrl}#${id}`,
              provider: {
                "@id": ORGANIZATION_ID,
                "@type": "Organization",
                name: COMPANY.name,
              },
              areaServed: COMPANY.areaServed,
              audience: {
                "@type": "BusinessAudience",
                audienceType: item.target,
              },
            },
          };
        }),
      },
      {
        "@type": "FAQPage",
        "@id": `${pageUrl}#faq`,
        mainEntity: SERVICE_FAQ_KEYS.map((key) => {
          const faq = ui.faq.items[key];
          return {
            "@type": "Question",
            name: faq.question,
            acceptedAnswer: {
              "@type": "Answer",
              text: faq.answer,
            },
          };
        }),
      },
    ],
  };
}

export function productSchema(product: ProductRow, locale: PublicLocale = "id", display?: Pick<ResolvedProductContent, "name" | "description">) {
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: display?.name ?? product.name,
    image: product.image_url || undefined,
    description: display?.description ?? product.description,
    brand: {
      "@type": "Brand",
      name: product.brand,
    },
    manufacturer: {
      "@id": ORGANIZATION_ID,
      "@type": "Organization",
      name: COMPANY.name,
    },
    sku: product.sku || undefined,
    category: product.category,
    url: `${baseUrl}${localizeHref(`/products/${product.slug}`, locale)}`,
  };
}

export function productOfferSchema(product: ProductRow, locale: PublicLocale = "id", display?: Pick<ResolvedProductContent, "name" | "description">) {
  const availability =
    product.stock != null && product.stock > 0
      ? "https://schema.org/InStock"
      : "https://schema.org/OutOfStock";

  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: display?.name ?? product.name,
    image: product.image_url || undefined,
    description: display?.description ?? product.description,
    brand: {
      "@type": "Brand",
      name: product.brand,
    },
    sku: product.sku || undefined,
    category: product.category,
    url: `${baseUrl}${localizeHref(`/store/${product.slug}`, locale)}`,
    offers: {
      "@type": "Offer",
      url: `${baseUrl}${localizeHref(`/store/${product.slug}`, locale)}`,
      priceCurrency: "IDR",
      price: product.price ?? undefined,
      availability,
      itemCondition: "https://schema.org/NewCondition",
      seller: {
        "@id": ORGANIZATION_ID,
        "@type": "Organization",
        name: COMPANY.name,
      },
    },
  };
}

const EMPLOYMENT_MAP: Record<string, string> = {
  "Full-time": "FULL_TIME",
  Magang: "INTERN",
  Contract: "CONTRACT",
};

export function jobPostingSchema(job: CareerPosition) {
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: job.description,
    datePosted: new Date().toISOString(),
    hiringOrganization: {
      "@id": ORGANIZATION_ID,
      "@type": "Organization",
      name: COMPANY.name,
      sameAs: COMPANY.url,
      logo: COMPANY.logo,
    },
    jobLocation: {
      "@type": "Place",
      address: {
        "@type": "PostalAddress",
        addressLocality: "Semarang",
        addressRegion: "Jawa Tengah",
        addressCountry: "ID",
      },
    },
    employmentType: EMPLOYMENT_MAP[job.type] ?? "OTHER",
    jobLocationType: job.location === "Office" ? "TELECOMMUTE" : undefined,
    validThrough: new Date(
      Date.now() + 30 * 24 * 60 * 60 * 1000
    ).toISOString(),
    identifier: {
      "@type": "PropertyValue",
      name: COMPANY.name,
      value: job.slug,
    },
  };
}