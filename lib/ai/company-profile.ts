// Server-only: data profil perusahaan untuk konteks chatbot AI /api/chat.
// Sumber: Profil Perusahaan PT Autentik Karya Analitika.
// Jangan pernah diimpor ke komponen client.

export const profileIdentity = {
  name: "PT Autentik Karya Analitika",
  tagline: "Smart Technology is Yours",
  website: "autentik.co.id",
  email: "autentik.info@gmail.com",
  address:
    "Ruko Amsterdam No. 9E, Jl. Klipang Raya, Sendangmulyo, Tembalang, Kota Semarang, Jawa Tengah 50272",
};

export const profileVision = {
  id: "Menjadi perusahaan yang unggul di bidang penerapan teknologi pintar untuk akses kehidupan yang lebih baik",
  en: "To become a leading company in applying smart technology for a better life",
};

export const profileMissions = [
  {
    id: "Menciptakan peluang bagi insan perusahaan untuk meningkatkan kompetensi dan aktualisasi diri",
    en: "Creating opportunities for employees to enhance their skills and self-actualization",
  },
  {
    id: "Membangun manajemen sumber daya manusia yang efektif dan efisien",
    en: "Building effective and efficient human resource management",
  },
  {
    id: "Mengembangkan teknologi pintar inovatif dengan fokus pada keberlanjutan",
    en: "Developing innovative smart technology with a focus on sustainability",
  },
  {
    id: "Memberikan layanan pelanggan terbaik dengan fokus pada kepuasan pengguna",
    en: "Providing the best customer service with a focus on user satisfaction",
  },
  {
    id: "Menjalin kemitraan strategis untuk memperkuat ekosistem teknologi",
    en: "Forging strategic partnerships to strengthen the technology ecosystem",
  },
];

export const profileCoreValues = [
  {
    name: "Faith in God",
    id: "Kami percaya akan keberadaan dan kuasa Tuhan",
  },
  {
    name: "Innovative",
    id: "Selalu berinovasi dan melakukan tindakan perbaikan yang berkelanjutan",
  },
  {
    name: "Resilience",
    id: "Menghadapi perubahan dengan percaya diri",
  },
  {
    name: "Serve",
    id: "Memberikan layanan terbaik kepada pelanggan secara profesional",
  },
  {
    name: "Totality",
    id: "Secara sadar dan penuh integritas melaksanakan tugas dan tanggung jawab dengan memberi solusi yang tuntas",
  },
];

export const profileMarkets = [
  "Healthcare",
  "Agriculture",
  "Smart Living",
  "Industrial",
  "Academic",
];

export const profileBrands = [
  {
    name: "TALPHA",
    segment: "Smart Air Quality Monitoring System",
    description:
      "Alat ukur suhu dan kelembapan dengan sistem IoT yang bekerja real-time dan online monitoring yang dapat diakses kapan pun dan di mana pun. Fitur utama: Real-Time Online Monitoring, Easy Reporting, Adjustable, Long-Lasting.",
    series: [
      "THM-01 (suhu & kelembapan ruangan)",
      "TC-01 (refrigerator, coolbox, inkubator)",
      "TC-02 (climatic chamber, desikator, safety cabinet, mapping temperature)",
      "TC-03-010 (freezer, kabel 1m)",
      "TC-03-011 (freezer -80, kabel 5m)",
      "TC-03-020 (freezer -20, kabel 1m)",
      "TC-03-021 (freezer -20, kabel 5m)",
      "TC-03-030 (retort, autoclave — distribusi panas)",
      "TC-03-031 (retort — penetrasi panas)",
      "TC-03-04 (oven)",
      "EXINET NOW (mapping temperature, laboratory control room, smart room monitoring)",
      "EXINET NOW NODE GPS (logistik)",
    ],
  },
  {
    name: "CYLAB",
    segment: "Water Purification System (WPS)",
    description:
      "WPS berbasis Internet of Things sesuai standar ASTM D1193-91 untuk air reagen laboratorium, mampu mengolah air baku menjadi standar ASTM D1193-91 Tipe I & Tipe II. Menggunakan teknologi RO & EDI untuk air murni dan ultramurni yang konsisten, layar sentuh LCD, pemantauan IoT jarak jauh, TKDN 40%, garansi servis 1 tahun, dan pemeliharaan terjadwal.",
    series: [
      "WPS-SS1500, WPS-SS0020, WPS-SS1520",
      "ROW 500 GPD, ROW 1000 GPD, ROW 2400 GPD, ROW 4800 GPD, ROW 6000 GPD",
      "DWS: SSR-152050, DWS-001-RO100, DWS-001-RO200, DWS-001-UVS, DWS-001-UVM",
      "IPAB: IPAB-001-1000, IPAB-002-1000, IPAB-003-1015, IPAB-004-1015, IPAB-005-1005",
    ],
  },
  {
    name: "AUTENTIK",
    segment: "Auto Dry Desiccator Cabinet (ADC)",
    description:
      "Wadah penyimpanan sampel terukur yang dilengkapi pengukuran suhu dan kelembapan dengan sistem IoT real-time dan pemantauan daring. Aplikasi: ruang penyimpanan baku standar farmasi, CRM, dan bahan kimia standar lainnya.",
    series: ["ADC-80", "ADC-125", "ADC-850"],
  },
  {
    name: "EPAL",
    segment: "Instalasi Pengolahan Air Limbah (IPAL / WWT)",
    description:
      "Instalasi pengolahan air limbah industri dan domestik berbasis IoT dengan mode otomatis penuh, semiotomatis, dan manual.",
    series: [],
  },
  {
    name: "MyTekna",
    segment: "Platform IoT Monitoring",
    description:
      "Platform pemantauan IoT (www.mytekna.io) meliputi dashboard pemantauan, RTDB, grafik, server pemrosesan data, pelaporan otomatis, kontrol perangkat, serta notifikasi email dan Telegram.",
    series: [],
  },
  {
    name: "AQMS",
    segment: "Ambient Air Quality Monitoring System",
    description:
      "Alat ukur kualitas udara ambien yang bekerja aktif secara kontinu, memantau parameter SO2, NO2, O3, CO, NMHC, NH3, H2S, PM2.5, dan PM10 sesuai PP No. 22/2021 tentang Penyelenggaraan Perlindungan dan Pengelolaan Lingkungan Hidup.",
    series: [],
  },
  {
    name: "Produk Lainnya",
    segment: "Manifold Heat, Samirana Sentinel 1, Samirana Sentinel 2, QIST",
    description: "",
    series: [],
  },
  {
    name: "Furnitur Laboratorium",
    segment: "Furnitur laboratorium berbasis IoT (ULLUN)",
    description:
      "Furnitur laboratorium dengan sistem IoT, TKDN tinggi 40%, produk dalam negeri, garansi 1 tahun, dan dapat dikustomisasi. Jenis: scrubber, biosafety cabinet, laminar airflow, lemari asam (fume hood), corrosive cabinet, island bench, flammable cabinet, chemical storage cabinet, meja timbang, emergency eye wash & safety shower.",
    series: [],
  },
];

export const profileMilestones = [
  "Sejak tahun 2018 memproduksi dan memasarkan IoT Quality Monitoring Devices, mendukung kemandirian industri dalam negeri",
  "Produk berbasis kebutuhan industri dan teknologi IoT",
  "Produksi dalam negeri dengan nilai TKDN 40% (produk CYLAB & furnitur laboratorium)",
  "Garansi servis 1 tahun untuk CYLAB & furnitur laboratorium",
  "Tersertifikasi Sistem Manajemen Mutu ISO 9001:2015",
];

export const profileCollaborations = [
  {
    type: "Regulator",
    details: "BBSPJPPI Semarang — hilirisasi dan komersialisasi AIMS (Ambient Air) dan SPARING",
  },
  {
    type: "Academic",
    details:
      "Teknologi Pertanian UNAND — data logger IoT angka kecukupan panas; Teknik Mesin UNAND — tata udara ruangan cerdas",
  },
  {
    type: "Community",
    details: "ASLABKES, HISFARIN, ASPADIN",
  },
];

export function buildCompanyProfileContext(): string {
  const brandLines = profileBrands
    .map(
      (b) =>
        `- ${b.name} (${b.segment}): ${b.description}${
          b.series.length > 0 ? ` Seri: ${b.series.join(", ")}.` : ""
        }`
    )
    .join("\n");

  const missionLines = profileMissions
    .map((m, i) => `${i + 1}. ${m.id}`)
    .join("\n");

  const valueLines = profileCoreValues
    .map((v) => `- ${v.name}: ${v.id}`)
    .join("\n");

  const collabLines = profileCollaborations
    .map((c) => `- ${c.type}: ${c.details}`)
    .join("\n");

  return [
    "PROFIL PERUSAHAAN:",
    `Nama: ${profileIdentity.name}. Tagline: "${profileIdentity.tagline}". Situs web: ${profileIdentity.website}. Email: ${profileIdentity.email}. Alamat: ${profileIdentity.address}.`,
    "",
    `VISI: ${profileVision.id}.`,
    "MISI:",
    missionLines,
    "",
    "CORE VALUES (BUDAYA PERUSAHAAN):",
    valueLines,
    "",
    "PASAR/SEGMEN:",
    profileMarkets.map((m) => `- ${m}`).join("\n"),
    "",
    "PRODUK & MEREK:",
    brandLines,
    "",
    "MILESTONE & GARANSI:",
    profileMilestones.map((m) => `- ${m}`).join("\n"),
    "",
    "KOLABORASI:",
    collabLines,
  ].join("\n");
}
