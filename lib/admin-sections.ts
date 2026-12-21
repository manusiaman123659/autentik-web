import { canAccessSection, type CmsRole } from "@/lib/admin-permissions";

export interface AdminUser {
  id: string;
  email: string;
  fullName?: string | null;
  role: CmsRole;
}

export interface AdminSectionMeta {
  key: string;
  href: string;
  label: string;
  description: string;
}

export interface AdminNavGroup {
  key: string;
  label: string;
  items: AdminSectionMeta[];
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    key: "store",
    label: "Katalog & Toko",
    items: [
      { key: "produk", href: "/admin/produk", label: "Produk Utama (B2B)", description: "Produk bertipe b2b_system yang tampil di /products" },
      { key: "sparepart", href: "/admin/sparepart", label: "Katalog Komponen", description: "Komponen yang tampil di /store" },
      { key: "stok", href: "/admin/stok", label: "Stok & Varian", description: "Kelola jumlah stok, varian, dan berat komponen" },
      { key: "orders", href: "/admin/orders", label: "Pesanan", description: "Proses pesanan komponen: status pembayaran dan pengiriman" },
      { key: "rfq", href: "/admin/rfq", label: "Permintaan Penawaran (RFQ)", description: "Daftar permintaan penawaran dari pelanggan B2B" },
    ],
  },
  {
    key: "company",
    label: "Konten Situs",
    items: [
      { key: "layanan", href: "/admin/layanan", label: "Layanan", description: "Kelola Hero, keunggulan, daftar layanan, alur pelaksanaan, dan FAQ di /services" },
      { key: "compro", href: "/admin/compro", label: "Profil Perusahaan", description: "Kelola presentasi profil perusahaan (file PDF & judul)" },
      { key: "merek", href: "/admin/merek", label: "Merek & Kategori", description: "Kelola merek dan kategori produk" },
      { key: "relasi", href: "/admin/relasi", label: "Tim, Mitra, Grup & Sertifikat", description: "Kelola tim internal, mitra, grup perusahaan, distribusi, dan sertifikat" },
      { key: "portfolio", href: "/admin/portfolio", label: "Riset & Kemitraan", description: "Kelola portofolio, kolaborasi, dan merek terdaftar" },
    ],
  },
  {
    key: "inquiry",
    label: "Operasional & Kontak",
    items: [
      { key: "kontak", href: "/admin/kontak", label: "Kontak & WhatsApp", description: "Kelola kontak perusahaan, WhatsApp, media sosial, dan konten halaman Kontak" },
      { key: "inquiry", href: "/admin/inquiry", label: "Pesan Masuk", description: "Formulir pertanyaan dari halaman /contact" },
      { key: "lead", href: "/admin/lead", label: "Lead WhatsApp", description: "Pelacakan klik tombol WhatsApp dari halaman produk" },
      { key: "karir", href: "/admin/karir", label: "Karier", description: "Kelola arsip lowongan pekerjaan dan posisi terbuka" },
    ],
  },
  {
    key: "settings",
    label: "Pengaturan Sistem",
    items: [
      { key: "akses-staff", href: "/admin/akses-staff", label: "Profil & Akses Staf", description: "Daftar staf, peran, dan status akun" },
      { key: "integrasi", href: "/admin/integrasi", label: "Integrasi & Konfigurasi", description: "Konfigurasi kurir, mata uang, Hero Beranda, dan Midtrans" },
      { key: "riwayat", href: "/admin/riwayat", label: "Riwayat Aktivitas", description: "Log aksi pengguna pada audit_log" },
    ],
  },
];

export const ADMIN_SECTIONS: AdminSectionMeta[] = ADMIN_NAV_GROUPS.flatMap(
  (group) => group.items
);

export function getAdminNavGroups(role: CmsRole): AdminNavGroup[] {
  return ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => canAccessSection(role, item.key)).map((item) =>
      item.key === "integrasi" && role !== "super_admin"
        ? {
            ...item,
            label: role === "editor" ? "Hero Beranda" : "Hero & Ongkir",
            description: role === "editor" ? "Kelola pilihan produk Hero Beranda" : "Kelola Hero Beranda dan tarif ongkir",
          }
        : item,
    ),
  })).filter((group) => group.items.length > 0);
}

export const BUILT_SECTION_KEYS: string[] = [
  "orders",
  "sparepart",
  "stok",
  "produk",
  "layanan",
  "compro",
  "kontak",
  "merek",
  "karir",
  "relasi",
  "portfolio",
  "inquiry",
  "lead",
  "rfq",
  "akses-staff",
  "integrasi",
  "riwayat",
];
