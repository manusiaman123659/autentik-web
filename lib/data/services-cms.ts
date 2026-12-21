import type { PublicLocale } from "@/i18n/locales";

export interface LocalizedText {
  id: string;
  en: string;
  "zh-CN": string;
}

export interface LocalizedList {
  id: string[];
  en: string[];
  "zh-CN": string[];
}

export const SERVICE_ICON_NAMES = [
  "ShieldCheck",
  "Cpu",
  "Wrench",
  "Clock",
  "Award",
  "Activity",
  "Settings",
  "Layers",
  "Headset",
  "LayoutDashboard",
  "Droplets",
  "BarChart2",
] as const;

export type ServiceIconName = (typeof SERVICE_ICON_NAMES)[number];

export interface ServicePageSettingsData {
  id: string;
  hero_title: LocalizedText;
  hero_description: LocalizedText;
  primary_cta_label: LocalizedText;
  secondary_cta_label: LocalizedText;
  updated_at?: string;
}

export interface ServiceHighlightData {
  id: string;
  icon: ServiceIconName;
  title: LocalizedText;
  description: LocalizedText;
  sort_order: number;
  is_active: boolean;
}

export interface ServiceItemData {
  id: string;
  slug: string;
  icon: ServiceIconName;
  image_url: string | null;
  title: LocalizedText;
  description: LocalizedText;
  features: LocalizedList;
  cta_label: LocalizedText;
  sort_order: number;
  is_active: boolean;
}

export interface ServiceWorkflowData {
  id: string;
  step_number: string;
  title: LocalizedText;
  description: LocalizedText;
  sort_order: number;
  is_active: boolean;
}

export interface ServiceFaqData {
  id: string;
  question: LocalizedText;
  answer: LocalizedText;
  sort_order: number;
  is_active: boolean;
}

export interface ServicesCmsBundle {
  settings: ServicePageSettingsData;
  highlights: ServiceHighlightData[];
  services: ServiceItemData[];
  workflows: ServiceWorkflowData[];
  faqs: ServiceFaqData[];
}

export function pickLocalizedText(
  value: Partial<LocalizedText> | null | undefined,
  locale: PublicLocale,
  fallback = "",
): string {
  if (!value) return fallback;
  const preferred = value[locale]?.trim();
  if (preferred) return preferred;
  return value.id?.trim() || value.en?.trim() || value["zh-CN"]?.trim() || fallback;
}

export function pickLocalizedList(
  value: Partial<LocalizedList> | null | undefined,
  locale: PublicLocale,
): string[] {
  if (!value) return [];
  const preferred = (value[locale] ?? []).filter((item) => item.trim().length > 0);
  if (preferred.length > 0) return preferred;
  const idList = (value.id ?? []).filter((item) => item.trim().length > 0);
  if (idList.length > 0) return idList;
  return (value.en ?? []).filter((item) => item.trim().length > 0);
}

export function normalizeLocalizedText(raw: unknown, fallback?: LocalizedText): LocalizedText {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return {
    id: typeof rec.id === "string" ? rec.id : fallback?.id ?? "",
    en: typeof rec.en === "string" ? rec.en : fallback?.en ?? "",
    "zh-CN": typeof rec["zh-CN"] === "string" ? rec["zh-CN"] : fallback?.["zh-CN"] ?? "",
  };
}

export function normalizeLocalizedList(raw: unknown, fallback?: LocalizedList): LocalizedList {
  const rec = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const toArr = (v: unknown, fb: string[] = []): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : fb;
  return {
    id: toArr(rec.id, fallback?.id ?? []),
    en: toArr(rec.en, fallback?.en ?? []),
    "zh-CN": toArr(rec["zh-CN"], fallback?.["zh-CN"] ?? []),
  };
}

export function normalizeServiceIcon(raw: unknown, fallback: ServiceIconName = "Cpu"): ServiceIconName {
  if (typeof raw === "string" && (SERVICE_ICON_NAMES as readonly string[]).includes(raw)) {
    return raw as ServiceIconName;
  }
  return fallback;
}

export const DEFAULT_SERVICE_SETTINGS: ServicePageSettingsData = {
  id: "default",
  hero_title: {
    id: "Smart Technology is Yours",
    en: "Smart Technology is Yours",
    "zh-CN": "Smart Technology is Yours",
  },
  hero_description: {
    id: "PT Autentik Karya Analitika menghadirkan ekosistem layanan lengkap, mulai dari furnitur laboratorium, instalasi pengolahan air limbah, pemurnian air, dry cabinet, timbangan, hingga pemantauan suhu dan kelembapan ruangan, freezer, serta retort berbasis IoT yang bekerja secara real-time.",
    en: "PT Autentik Karya Analitika delivers a complete service ecosystem spanning laboratory furniture, wastewater treatment plants, water purification, dry cabinets, analytical balances, and real-time IoT temperature and humidity monitoring for rooms, freezers, and retorts.",
    "zh-CN":
      "PT Autentik Karya Analitika 打造完整的服务生态，涵盖实验室家具、污水处理系统、纯水净化、防潮柜、天平，以及面向洁净室、冷柜与杀菌釜的实时物联网温湿度监测系统。",
  },
  primary_cta_label: {
    id: "Hubungi Tim Layanan",
    en: "Contact Our Service Team",
    "zh-CN": "联系服务团队",
  },
  secondary_cta_label: {
    id: "Lihat Katalog Layanan",
    en: "View Service Catalogue",
    "zh-CN": "查看服务目录",
  },
};

export const DEFAULT_SERVICE_HIGHLIGHTS: ServiceHighlightData[] = [
  {
    id: "hl-iso",
    icon: "ShieldCheck",
    title: {
      id: "Standar ISO 9001:2015",
      en: "ISO 9001:2015 Standard",
      "zh-CN": "ISO 9001:2015 标准",
    },
    description: {
      id: "Standar internasional Sistem Manajemen Mutu (SMM).",
      en: "International Quality Management System (QMS) standard.",
      "zh-CN": "国际质量管理体系（QMS）认证标准。",
    },
    sort_order: 0,
    is_active: true,
  },
  {
    id: "hl-iot",
    icon: "Cpu",
    title: {
      id: "IoT Smart System",
      en: "IoT Smart System",
      "zh-CN": "IoT Smart System",
    },
    description: {
      id: "Pengiriman dan pemantauan data sensor secara otomatis dan real-time berbasis cloud.",
      en: "Automated, real-time cloud sensor data transmission and monitoring.",
      "zh-CN": "基于云端的传感器数据自动实时传输与监测。",
    },
    sort_order: 1,
    is_active: true,
  },
  {
    id: "hl-technicians",
    icon: "Wrench",
    title: {
      id: "Teknisi Berpengalaman",
      en: "Experienced Technicians",
      "zh-CN": "经验丰富的技术人员",
    },
    description: {
      id: "Dukungan ahli tersertifikasi untuk instalasi presisi.",
      en: "Certified specialist support for precise installation.",
      "zh-CN": "由认证专业人员支持精密安装。",
    },
    sort_order: 2,
    is_active: true,
  },
  {
    id: "hl-support",
    icon: "Clock",
    title: {
      id: "Dukungan Purnajual",
      en: "After-Sales Support",
      "zh-CN": "售后支持",
    },
    description: {
      id: "Respons cepat & pemeliharaan berkesinambungan.",
      en: "Prompt response and continuous maintenance.",
      "zh-CN": "快速响应并提供持续维护。",
    },
    sort_order: 3,
    is_active: true,
  },
];

export const DEFAULT_SERVICES_LIST: ServiceItemData[] = [
  {
    id: "svc-iot-monitoring",
    slug: "smart-environmental-monitoring",
    icon: "Cpu",
    image_url: null,
    title: {
      id: "Smart Environmental Monitoring (IoT)",
      en: "Smart Environmental Monitoring (IoT)",
      "zh-CN": "Smart Environmental Monitoring (IoT)",
    },
    description: {
      id: "Monitoring hingga controlling berbagai parameter lingkungan seperti suhu, kelembapan, hingga baku mutu air secara real-time dan akurat.",
      en: "Real-time, accurate monitoring and controlling of environmental parameters including temperature, humidity, and water quality standards.",
      "zh-CN": "对温度、湿度及水质标准等多种环境参数进行实时精准的监测与控制。",
    },
    features: {
      id: [
        "Real-Time Online Monitoring",
        "Easy Reporting (PDF, XLS, CSV)",
        "Adjustable",
        "Long-Lasting",
      ],
      en: [
        "Real-Time Online Monitoring",
        "Easy Reporting (PDF, XLS, CSV)",
        "Adjustable",
        "Long-Lasting",
      ],
      "zh-CN": [
        "实时在线监测（Real-Time Online Monitoring）",
        "便捷报表导出（PDF、XLS、CSV）",
        "灵活可调（Adjustable）",
        "经久耐用（Long-Lasting）",
      ],
    },
    cta_label: {
      id: "Konsultasikan Layanan Ini",
      en: "Consult About This Service",
      "zh-CN": "咨询此项服务",
    },
    sort_order: 0,
    is_active: true,
  },
  {
    id: "svc-custom-consulting",
    slug: "konsultasi-teknis-custom-product",
    icon: "Headset",
    image_url: null,
    title: {
      id: "Konsultasi Teknis Custom Product",
      en: "Custom Product Technical Consulting",
      "zh-CN": "定制产品技术咨询",
    },
    description: {
      id: "Melayani konsultasi teknis dan manufaktur perangkat sesuai kebutuhan konsumen.",
      en: "Technical consultation and custom device manufacturing tailored to customer requirements.",
      "zh-CN": "根据客户具体需求提供技术咨询及定制设备制造服务。",
    },
    features: {
      id: [
        "Analisis kebutuhan dan desain solusi",
        "Pengembangan dan perakitan kustom",
        "Dukungan implementasi",
      ],
      en: [
        "Requirements analysis and solution design",
        "Custom development and assembly",
        "Implementation support",
      ],
      "zh-CN": ["需求分析与方案设计", "定制化研发与组装", "实施落地支持"],
    },
    cta_label: {
      id: "Konsultasikan Layanan Ini",
      en: "Consult About This Service",
      "zh-CN": "咨询此项服务",
    },
    sort_order: 1,
    is_active: true,
  },
];

export const DEFAULT_SERVICE_WORKFLOWS: ServiceWorkflowData[] = [
  {
    id: "wf-01",
    step_number: "01",
    title: {
      id: "Konsultasi & Survei Lokasi",
      en: "Consultation & Site Survey",
      "zh-CN": "咨询与现场勘察",
    },
    description: {
      id: "Tim teknis kami melakukan asesmen awal mendalam terhadap kebutuhan spesifik dan kondisi aktual di lapangan.",
      en: "Our technical team conducts an in-depth initial assessment of specific needs and actual site conditions.",
      "zh-CN": "技术团队深入评估具体需求及现场实际条件。",
    },
    sort_order: 0,
    is_active: true,
  },
  {
    id: "wf-02",
    step_number: "02",
    title: {
      id: "Desain & Rekayasa Solusi",
      en: "Solution Design & Engineering",
      "zh-CN": "方案设计与工程",
    },
    description: {
      id: "Penyusunan dokumen rekayasa teknis, spesifikasi instrumen, serta estimasi anggaran yang efisien.",
      en: "Preparation of engineering documents, instrument specifications, and efficient budget estimates.",
      "zh-CN": "编制技术工程文档、仪器规格及合理预算。",
    },
    sort_order: 1,
    is_active: true,
  },
  {
    id: "wf-03",
    step_number: "03",
    title: {
      id: "Instalasi & Integrasi",
      en: "Installation & Integration",
      "zh-CN": "安装与集成",
    },
    description: {
      id: "Pemasangan fisik, pengabelan, dan integrasi perangkat IoT / instrumen oleh teknisi berpengalaman.",
      en: "Physical installation, wiring, and IoT device/instrument integration by experienced technicians.",
      "zh-CN": "由经验丰富的技术人员完成实体安装、布线及物联网设备或仪器集成。",
    },
    sort_order: 2,
    is_active: true,
  },
  {
    id: "wf-04",
    step_number: "04",
    title: {
      id: "Testing & Commissioning",
      en: "Testing & Commissioning",
      "zh-CN": "测试与调试",
    },
    description: {
      id: "Pengujian fungsionalitas menyeluruh, kalibrasi awal, serta uji coba operasional.",
      en: "Comprehensive functional testing, initial calibration, and operational trials.",
      "zh-CN": "进行全面功能测试、初始校准及运行试验。",
    },
    sort_order: 3,
    is_active: true,
  },
  {
    id: "wf-05",
    step_number: "05",
    title: {
      id: "Pelatihan & Serah Terima",
      en: "Training & Handover",
      "zh-CN": "培训与交付",
    },
    description: {
      id: "Pelatihan komprehensif bagi personel operator serta penyerahan sertifikat garansi dan dokumentasi resmi.",
      en: "Comprehensive operator training and handover of warranty certificates and official documentation.",
      "zh-CN": "为操作人员提供全面培训，并交付保修证书及正式文档。",
    },
    sort_order: 4,
    is_active: true,
  },
];

export const DEFAULT_SERVICE_FAQS: ServiceFaqData[] = [
  {
    id: "faq-system",
    question: {
      id: "Apakah sistem IoT dapat disesuaikan dengan kebutuhan pabrik kami?",
      en: "Can the IoT system be adapted to our plant’s needs?",
      "zh-CN": "物联网系统能否适应我们工厂的需求？",
    },
    answer: {
      id: "Tentu saja. Perangkat keras IoT dan dashboard pemantauan cloud kami dikembangkan secara modular dan in-house, sehingga dapat disesuaikan dengan protokol dan sensor yang ada di pabrik Anda.",
      en: "Certainly. Our IoT hardware and cloud monitoring dashboards are developed in-house with a modular approach, allowing adaptation to your plant’s existing protocols and sensors.",
      "zh-CN": "可以。物联网硬件与云端监测仪表盘采用模块化自主开发方式，可适应工厂现有协议与传感器。",
    },
    sort_order: 0,
    is_active: true,
  },
  {
    id: "faq-warranty",
    question: {
      id: "Berapa lama garansi layanan dan perangkat keras yang diberikan?",
      en: "How long is the service and hardware warranty?",
      "zh-CN": "服务与硬件的保修期有多长？",
    },
    answer: {
      id: "Kami memberikan garansi resmi komponen dan layanan teknis hingga 12–24 bulan (tergantung paket layanan) lengkap dengan dukungan tim teknis purnajual.",
      en: "We provide an official component and technical-service warranty of up to 12–24 months, depending on the service package, together with after-sales technical support.",
      "zh-CN": "根据服务方案，我们提供最长 12–24 个月的零部件及技术服务正式保修，并配套售后技术团队支持。",
    },
    sort_order: 1,
    is_active: true,
  },
  {
    id: "faq-survey",
    question: {
      id: "Bagaimana cara mengajukan permintaan survei lokasi atau konsultasi awal?",
      en: "How do I request a site survey or initial consultation?",
      "zh-CN": "如何申请现场勘察或初步咨询？",
    },
    answer: {
      id: "Anda dapat langsung menghubungi tim teknis kami melalui tombol Hubungi Tim Layanan atau melalui WhatsApp/Email. Tim kami siap merespons dalam 1x24 jam kerja.",
      en: "Contact our technical team using the Contact Our Service Team button or through WhatsApp/email. Our team is ready to respond within one working day.",
      "zh-CN": "可通过“联系服务团队”按钮或 WhatsApp／电子邮件联系技术团队。我们可在一个工作日内响应。",
    },
    sort_order: 2,
    is_active: true,
  },
];

export const DEFAULT_SERVICES_CMS_BUNDLE: ServicesCmsBundle = {
  settings: DEFAULT_SERVICE_SETTINGS,
  highlights: DEFAULT_SERVICE_HIGHLIGHTS,
  services: DEFAULT_SERVICES_LIST,
  workflows: DEFAULT_SERVICE_WORKFLOWS,
  faqs: DEFAULT_SERVICE_FAQS,
};
