export interface DevelopmentCapability {
  id: "productDevelopment" | "embedded" | "design";
  title: string;
  description: string;
}

export interface VerifiedCollaboration {
  organization: string;
  category: "Regulator" | "Akademik";
  scope: string;
  source: string;
}

export interface RegisteredTrademark {
  name: string;
  category: "Trademark / Sertifikat Merek";
  holder: string;
  source: string;
}

export interface TrademarkDocument {
  imageSrc: string;
  alt: string;
  marks: string[];
  source: string;
}

export const developmentCapabilities: DevelopmentCapability[] = [
  {
    id: "productDevelopment",
    title: "Pengembangan Produk",
    description:
      "Struktur organisasi perusahaan mencantumkan fungsi R&D sebagai bagian dari pengembangan produk PT Autentik Karya Analitika.",
  },
  {
    id: "embedded",
    title: "Embedded Engineering",
    description:
      "Fungsi Embedded Engineer tercantum untuk mendukung pengembangan perangkat dan integrasi sistem tertanam.",
  },
  {
    id: "design",
    title: "Design Engineering",
    description:
      "Fungsi Design Engineer tercantum untuk mendukung proses perancangan dalam pengembangan produk.",
  },
];

export const verifiedCollaborations: VerifiedCollaboration[] = [
  {
    organization: "BBSPJPPI Semarang",
    category: "Regulator",
    scope: "Hilirisasi dan komersialisasi AIMS (Ambient Air) dan SPARING.",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 36",
  },
  {
    organization: "Teknologi Pertanian Universitas Andalas (UNAND)",
    category: "Akademik",
    scope: "Data logger IoT untuk angka kecukupan panas.",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 36",
  },
  {
    organization: "Teknik Mesin Universitas Andalas (UNAND)",
    category: "Akademik",
    scope: "Tata udara ruangan cerdas.",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 36",
  },
];

export const registeredTrademarks: RegisteredTrademark[] = [
  {
    name: "TALPHA",
    category: "Trademark / Sertifikat Merek",
    holder: "PT Autentik Karya Analitika",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 10",
  },
  {
    name: "ePal",
    category: "Trademark / Sertifikat Merek",
    holder: "PT Autentik Karya Analitika",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 10",
  },
  {
    name: "Cylab",
    category: "Trademark / Sertifikat Merek",
    holder: "PT Autentik Karya Analitika",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 11",
  },
  {
    name: "Ullun",
    category: "Trademark / Sertifikat Merek",
    holder: "PT Autentik Karya Analitika",
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 11",
  },
  {
    name: "AUTENTIK",
    category: "Trademark / Sertifikat Merek",
    holder: "PT Autentik Karya Analitika",
    source: "Sertifikat Merek DJKI No. IDM001204903 — PT Autentik Karya Analitika",
  },
];

export const trademarkDocuments: TrademarkDocument[] = [
  {
    imageSrc: "/images/trademarks/sertifikat-merek-talpha.jpg",
    alt: "Sertifikat Merek TALPHA milik PT Autentik Karya Analitika",
    marks: ["TALPHA"],
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 10",
  },
  {
    imageSrc: "/images/trademarks/sertifikat-merek-epal.jpg",
    alt: "Sertifikat Merek ePal milik PT Autentik Karya Analitika",
    marks: ["ePal"],
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 10",
  },
  {
    imageSrc: "/images/trademarks/sertifikat-merek-cylab.jpg",
    alt: "Sertifikat Merek Cylab milik PT Autentik Karya Analitika",
    marks: ["Cylab"],
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 11",
  },
  {
    imageSrc: "/images/trademarks/sertifikat-merek-ullun.jpg",
    alt: "Sertifikat Merek Ullun milik PT Autentik Karya Analitika",
    marks: ["Ullun"],
    source: "Company Profile PT Autentik Karya Analitika 2026, halaman 11",
  },
  {
    imageSrc: "/images/trademarks/sertifikat-merek-autentik.jpg",
    alt: "Sertifikat Merek AUTENTIK milik PT Autentik Karya Analitika",
    marks: ["AUTENTIK"],
    source: "Sertifikat Merek DJKI No. IDM001204903 — PT Autentik Karya Analitika",
  },
];
