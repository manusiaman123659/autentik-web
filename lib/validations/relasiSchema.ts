import { z } from "zod";

export const urlOrEmpty = z
  .string()
  .trim()
  .default("")
  .refine((v) => v === "" || /^https?:\/\/.+/.test(v), {
    message: "URL wajib diawali https:// — kosongkan jika belum ada",
  });

export const roleColors = ["teal", "green", "amber", "red", "blue", "slate"] as const;

export const partnerCategories = [
  "education",
  "industry",
  "government",
  "healthcare",
] as const;

export const PARTNER_CATEGORY_LABELS: Record<(typeof partnerCategories)[number], string> = {
  education: "Institusi Pendidikan",
  industry: "Industri & Swasta",
  government: "Pemerintahan, BPOM, Dinkes & Labkesda",
  healthcare: "Puskesmas & Rumah Sakit",
};

export const teamMemberSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1, "Nama wajib diisi"),
  role: z.string().trim().min(1, "Jabatan wajib diisi"),
  roleColor: z.enum(roleColors, "Warna jabatan tidak valid"),
  bio: z.string().trim().default(""),
  imageUrl: z.string().default(""),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const groupCompanySchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1, "Nama grup wajib diisi"),
  legalName: z.string().trim().default(""),
  logoUrl: z.string().default(""),
  url: urlOrEmpty,
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const partnerSchema = z.object({
  id: z.string().trim().optional(),
  name: z.string().trim().min(1, "Nama partner wajib diisi"),
  shortName: z.string().trim().default(""),
  category: z.enum(partnerCategories, "Kategori partner tidak valid").default("industry"),
  logoUrl: z.string().default(""),
  url: urlOrEmpty,
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export const certificateCategories = [
  "trademark",
  "tkdn",
  "postel",
  "iso9001",
] as const;

export const CERTIFICATE_CATEGORY_LABELS: Record<(typeof certificateCategories)[number], string> = {
  trademark: "Sertifikat Merek",
  tkdn: "Sertifikat TKDN",
  postel: "Sertifikat Postel",
  iso9001: "Sertifikat ISO 9001:2015",
};

export const CERTIFICATE_BRAND_OPTIONS = [
  { value: "", label: "Tidak ditautkan ke brand" },
  { value: "talpha", label: "Talpha" },
  { value: "ullun", label: "Ullun" },
  { value: "cylab", label: "Cylab" },
  { value: "epal", label: "Epal" },
  { value: "autentik", label: "Autentik" },
] as const;

export const companyCertificateSchema = z.object({
  id: z.string().trim().optional(),
  category: z.enum(certificateCategories, "Kategori sertifikat tidak valid"),
  title: z.string().trim().min(1, "Judul sertifikat wajib diisi"),
  certificateNumber: z.string().trim().default(""),
  badge: z.string().trim().default(""),
  fileUrl: z
    .string()
    .trim()
    .min(1, "File PDF atau URL sertifikat wajib diisi")
    .refine((v) => v.startsWith("/") || /^https?:\/\/.+/.test(v), {
      message: "URL file harus diawali / atau https://",
    }),
  brandSlug: z.string().trim().default(""),
  isVisible: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

export type TeamMemberFormValues = z.infer<typeof teamMemberSchema>;
export type GroupCompanyFormValues = z.infer<typeof groupCompanySchema>;
export type PartnerFormValues = z.infer<typeof partnerSchema>;
export type CompanyCertificateFormValues = z.infer<typeof companyCertificateSchema>;
