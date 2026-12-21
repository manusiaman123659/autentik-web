import { z } from "zod";
import { SERVICE_ICON_NAMES } from "@/lib/data/services-cms";

export const localizedTextSchema = z.object({
  id: z.string().trim().max(2000, "Teks terlalu panjang"),
  en: z.string().trim().max(2000, "Teks terlalu panjang"),
  "zh-CN": z.string().trim().max(2000, "Teks terlalu panjang"),
});

export const requiredLocalizedTextSchema = localizedTextSchema.refine(
  (v) => v.id.trim().length > 0,
  { message: "Teks Bahasa Indonesia (ID) wajib diisi", path: ["id"] },
);

export const localizedListSchema = z.object({
  id: z.array(z.string().trim().max(300)).max(20),
  en: z.array(z.string().trim().max(300)).max(20),
  "zh-CN": z.array(z.string().trim().max(300)).max(20),
});

export const serviceIconSchema = z.enum(SERVICE_ICON_NAMES);

export const servicePageSettingsSchema = z.object({
  heroTitle: requiredLocalizedTextSchema,
  heroDescription: requiredLocalizedTextSchema,
  primaryCtaLabel: requiredLocalizedTextSchema,
  secondaryCtaLabel: requiredLocalizedTextSchema,
});

export const serviceHighlightSchema = z.object({
  id: z.string().trim().max(100).optional(),
  icon: serviceIconSchema,
  title: requiredLocalizedTextSchema,
  description: requiredLocalizedTextSchema,
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const serviceItemSchema = z.object({
  id: z.string().trim().max(100).optional(),
  slug: z
    .string()
    .trim()
    .max(120)
    .regex(/^[a-z0-9-]*$/, "Slug hanya boleh huruf kecil, angka, dan tanda hubung")
    .optional(),
  icon: serviceIconSchema,
  imageUrl: z
    .string()
    .trim()
    .max(1000)
    .refine(
      (v) => !v || v.startsWith("/") || v.startsWith("https://") || v.startsWith("http://"),
      "URL gambar tidak valid",
    )
    .optional()
    .nullable(),
  title: requiredLocalizedTextSchema,
  description: requiredLocalizedTextSchema,
  features: localizedListSchema,
  ctaLabel: localizedTextSchema,
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const serviceWorkflowSchema = z.object({
  id: z.string().trim().max(100).optional(),
  stepNumber: z.string().trim().max(10).optional(),
  title: requiredLocalizedTextSchema,
  description: requiredLocalizedTextSchema,
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export const serviceFaqSchema = z.object({
  id: z.string().trim().max(100).optional(),
  question: requiredLocalizedTextSchema,
  answer: requiredLocalizedTextSchema,
  sortOrder: z.coerce.number().int().min(0).max(9999).default(0),
  isActive: z.boolean().default(true),
});

export type ServicePageSettingsInput = z.infer<typeof servicePageSettingsSchema>;
export type ServiceHighlightInput = z.infer<typeof serviceHighlightSchema>;
export type ServiceItemInput = z.infer<typeof serviceItemSchema>;
export type ServiceWorkflowInput = z.infer<typeof serviceWorkflowSchema>;
export type ServiceFaqInput = z.infer<typeof serviceFaqSchema>;
