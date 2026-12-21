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
    label: "Marketplace Komponen",
    items: [
      { key: "orders", href: "/admin/orders", label: "Pesanan", description: "Proses pesanan komponen: status pembayaran dan pengiriman" },
      { key: "sparepart", href: "/admin/sparepart", label: "Katalog Komponen", description: "Komponen yang tampil di /store" },
      { key: "stok", href: "/admin/stok", label: "Stok & Varian", description: "Kelola jumlah stok, varian, dan berat komponen" },
    ],
  },
  {
    key: "company",
    label: "Company Profile",
    items: [
      { key: "produk", href: "/admin/produk", label: "Produk Utama (B2B)", description: "Produk bertipe b2b_system yang tampil di /products" },
      { key: "compro", href: "/admin/compro", label: "Company Profile", description: "Kelola presentasi company profile (file PDF & judul)" },
      { key: "kontak", href: "/admin/kontak", label: "Kontak & Informasi Perusahaan", description: "Kelola kontak perusahaan, WhatsApp, media sosial, dan konten halaman Kontak" },
      { key: "merek", href: "/admin/merek", label: "Merek & Kategori", description: "Kelola merek dan kategori produk" },
      { key: "karir", href: "/admin/karir", label: "Karir", description: "Kelola lowongan pekerjaan dan posisi terbuka" },
      { key: "relasi", href: "/admin/relasi", label: "Tim, Mitra & Grup", description: "Kelola tim internal, mitra, dan grup perusahaan" },
      { key: "portfolio", href: "/admin/portfolio", label: "Research & Partnership", description: "Kelola portofolio, kolaborasi, dan merek terdaftar" },
    ],
  },
  {
    key: "inquiry",
    label: "Inquiry & Leads",
    items: [
      { key: "inquiry", href: "/admin/inquiry", label: "Pesan Masuk (Contact)", description: "Form inquiry dari landing page /contact" },
      { key: "lead", href: "/admin/lead", label: "Lead WhatsApp", description: "Tracking klik tombol WhatsApp dari halaman produk" },
      { key: "rfq", href: "/admin/rfq", label: "Permintaan Penawaran (RFQ)", description: "Daftar permintaan penawaran dari pelanggan B2B" },
    ],
  },
  {
    key: "settings",
    label: "Pengaturan",
    items: [
      { key: "akses-staff", href: "/admin/akses-staff", label: "Profil & Akses Staff", description: "Daftar staff, peran, dan status akun" },
      { key: "integrasi", href: "/admin/integrasi", label: "Integrasi Toko", description: "Konfigurasi kurir, mata uang, dan Midtrans" },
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
            label: role === "editor" ? "Hero Homepage" : "Hero & Ongkir",
            description: role === "editor" ? "Kelola pilihan produk Hero Homepage" : "Kelola Hero Homepage dan tarif ongkir",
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
