import { z } from "zod";

export const CONTACT_SETTINGS_KEYS = ["contact", "whatsapp", "socials", "contact_page"] as const;
export const CONTACT_LOCALES = ["id", "en", "zh-CN"] as const;
export const ROUTING_CONTACT_IDS = ["ppicAka", "mikaSales"] as const;
export const MAX_ADDITIONAL_CONTACTS = 50;
export const MAX_CONTACT_HISTORY = 200;
export const SOCIAL_PLATFORMS = ["instagram", "linkedin", "facebook", "youtube"] as const;
export const CONTACT_EDITORIAL_FIELDS = [
  ["hero.title", "Judul halaman"], ["hero.description", "Deskripsi utama"],
  ["form.title", "Judul formulir"], ["office.title", "Judul informasi kantor"],
  ["office.mapHeading", "Judul kantor pada peta"], ["support.title", "Judul dukungan"],
  ["support.description", "Deskripsi dukungan"], ["map.title", "Judul bagian peta"],
  ["map.description", "Deskripsi cakupan layanan"], ["cta.title", "Judul CTA"],
  ["cta.description", "Deskripsi CTA"], ["cta.schedule", "Label konsultasi"],
  ["cta.catalogue", "Label katalog"],
] as const;

// Zod 4.5+ counts code points; the SQL contract counts UTF-16 code units. Enforce the stricter unit.
const withinUtf16 = (max: number) => (value: string) => value.length <= max;
const plainText = (max: number) => z.string().trim().max(max, `Maksimal ${max} karakter.`)
  .refine(withinUtf16(max), `Maksimal ${max} karakter.`)
  .refine(value => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value) && !/<\/?[a-z][^>]*>/i.test(value), "Gunakan teks biasa tanpa HTML atau karakter kontrol.");
const email = z.union([z.literal(""), z.email("Email tidak valid.").max(254)]);
const phone = plainText(32).refine(value => {
  if (!value) return true;
  if (!/^\+?[\d ()-]+$/.test(value) || !/\d/.test(value)) return false;
  let parentheses = 0;
  for (const char of value) {
    if (char === "(" && ++parentheses > 1) return false;
    if (char === ")" && --parentheses < 0) return false;
  }
  return parentheses === 0;
}, "Gunakan angka telepon dengan + di awal dan tanda kurung yang berpasangan.");

export function normalizeCompanyWhatsApp(value: string): string {
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("620")) digits = "62" + digits.slice(3);
  else if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

export function isSafeMapsUrl(value: string, embed = false): boolean {
  if (!value) return true;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
    if (embed) return (url.hostname === "www.google.com" && url.pathname.startsWith("/maps/embed"))
      || (url.hostname === "maps.google.com" && url.pathname === "/maps" && url.searchParams.get("output") === "embed");
    return url.hostname === "maps.app.goo.gl" || (url.hostname === "maps.google.com" && (url.pathname === "/" || url.pathname.startsWith("/maps")))
      || (["google.com", "www.google.com"].includes(url.hostname) && (url.pathname === "/maps" || url.pathname.startsWith("/maps/")));
  } catch { return false; }
}

const mapsUrl = (embed = false) => plainText(2048).refine(value => isSafeMapsUrl(value, embed), "Gunakan URL HTTPS Google Maps yang sesuai, tanpa credential.");
export const companyContactSchema = z.object({
  address: plainText(500).min(1, "Alamat wajib diisi."),
  email: z.email("Email utama tidak valid.").max(254),
  secondaryEmail: email,
  phone: phone.refine(value => !value || /^\d{7,15}$/.test(normalizeCompanyWhatsApp(value)), "Nomor telepon tidak valid."),
  operatingHours: plainText(200), mapsQuery: plainText(500), mapsUrl: mapsUrl(), mapEmbed: mapsUrl(true),
}).strict();

const routingContactSchema = z.object({
  label: plainText(80).min(1, "Nama tampilan wajib diisi."), division: plainText(100),
  number: phone.transform(normalizeCompanyWhatsApp), active: z.boolean(),
  sort_order: z.number().int().min(0).max(1000),
}).strict().superRefine((value, ctx) => {
  if ((value.active || value.number) && !/^[1-9]\d{9,14}$/.test(value.number)) ctx.addIssue({ code: "custom", path: ["number"], message: "Nomor WhatsApp harus 10–15 digit, dengan kode negara." });
});
export const additionalContactSchema = routingContactSchema.safeExtend({ id: z.uuid("ID kontak tidak valid.") });
export const whatsAppSettingsSchema = z.object({
  ppicAka: routingContactSchema, mikaSales: routingContactSchema,
  additionalContacts: z.array(additionalContactSchema).max(MAX_ADDITIONAL_CONTACTS, "Maksimal 50 kontak tambahan.").optional(),
  removedContactIds: z.array(z.uuid("ID kontak tidak valid.")).max(MAX_ADDITIONAL_CONTACTS).optional(),
}).strict().superRefine((value, ctx) => {
  const seen = new Set<string>();
  value.additionalContacts?.forEach((contact, index) => {
    const id = contact.id.toLowerCase();
    if (seen.has(id)) ctx.addIssue({ code: "custom", path: ["additionalContacts", index, "id"], message: "ID kontak tidak boleh duplikat." });
    seen.add(id);
  });
  const removed = new Set<string>();
  value.removedContactIds?.forEach((id, index) => {
    const normalized = id.toLowerCase();
    if (removed.has(normalized) || seen.has(normalized)) ctx.addIssue({ code: "custom", path: ["removedContactIds", index], message: "Daftar kontak yang dihapus tidak konsisten." });
    removed.add(normalized);
  });
});

const socialHosts: Record<typeof SOCIAL_PLATFORMS[number], string[]> = {
  instagram: ["instagram.com", "www.instagram.com"], linkedin: ["linkedin.com", "www.linkedin.com"],
  facebook: ["facebook.com", "www.facebook.com"], youtube: ["youtube.com", "www.youtube.com", "youtu.be"],
};
const socialSchema = z.object({ platform: z.enum(SOCIAL_PLATFORMS), label: plainText(80).min(1, "Label wajib diisi."), href: plainText(2048), active: z.boolean() }).strict()
  .superRefine((value, ctx) => {
    let valid = false;
    try { const url = new URL(value.href); valid = url.protocol === "https:" && !url.username && !url.password && !url.port && socialHosts[value.platform].includes(url.hostname); } catch { /* Invalid URL remains a field error. */ }
    if (!valid) ctx.addIssue({ code: "custom", path: ["href"], message: "Gunakan URL HTTPS platform yang dipilih, tanpa credential." });
  });
export const socialSettingsSchema = z.array(socialSchema).max(4).superRefine((items, ctx) => {
  const seen = new Set<string>();
  items.forEach((item, index) => { if (seen.has(item.platform)) ctx.addIssue({ code: "custom", path: [index, "platform"], message: "Platform tidak boleh duplikat." }); seen.add(item.platform); });
});
export const contactPageFieldsSchema = z.object(Object.fromEntries(CONTACT_EDITORIAL_FIELDS.map(([key]) => [key, plainText(key.endsWith("description") ? 2000 : 160)]))).strict();
const version = z.string().max(40).refine(value => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value)), "Versi pengaturan tidak valid.").nullable();
const privateLegacyText = z.union([z.string().max(2000).refine(withinUtf16(2000), "Maksimal 2000 karakter."), z.object({ id: z.string().max(2000).refine(withinUtf16(2000), "Maksimal 2000 karakter.").optional(), en: z.string().max(2000).refine(withinUtf16(2000), "Maksimal 2000 karakter.").optional(), "zh-CN": z.string().max(2000).refine(withinUtf16(2000), "Maksimal 2000 karakter.").optional() }).strict()]);
const privateRecordSchema = z.object({
  id: z.union([z.enum(ROUTING_CONTACT_IDS), z.uuid()]),
  label: z.string().min(1).max(80).refine(withinUtf16(80), "Maksimal 80 karakter."), division: z.string().max(100).refine(withinUtf16(100), "Maksimal 100 karakter."),
  number: z.string().regex(/^(?:|[1-9]\d{9,14})$/),
  state: z.enum(["active", "inactive", "archived"]), sort_order: z.number().int().min(0).max(1000),
  archived_at: version.optional(), archived_by: z.uuid().nullable().optional(),
  legacy: z.object({ buttonLabel: privateLegacyText.optional(), message: privateLegacyText.optional() }).strict().optional(),
}).strict().superRefine((item, ctx) => {
  if ((item.state === "active" && !item.number) || !item.label.trim() || /<\/?[a-z][^>]*>/i.test(item.label + item.division)
    || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(item.label + item.division)) ctx.addIssue({ code: "custom", message: "Data kontak kanonik tidak valid." });
  if (item.state === "archived" ? !item.archived_at || ROUTING_CONTACT_IDS.includes(item.id as typeof ROUTING_CONTACT_IDS[number]) : item.archived_at != null || item.archived_by != null) ctx.addIssue({ code: "custom", message: "Status arsip tidak valid." });
});
export const privateContactMasterSchema = z.object({
  schemaVersion: z.literal(2), contacts: z.array(privateRecordSchema).max(MAX_CONTACT_HISTORY + 2),
  legacy: z.object({ number: z.string().max(32).refine(withinUtf16(32), "Maksimal 32 karakter.").optional() }).strict().optional(),
}).strict().superRefine((master, ctx) => {
  const ids = master.contacts.map(item => item.id.toLowerCase());
  const extra = master.contacts.filter(item => !ROUTING_CONTACT_IDS.includes(item.id as typeof ROUTING_CONTACT_IDS[number]));
  const active = new Set(master.contacts.filter(item => item.state === "active").map(item => item.number));
  if (new Set(ids).size !== ids.length || ROUTING_CONTACT_IDS.some(id => !master.contacts.some(item => item.id === id)) || extra.length > MAX_CONTACT_HISTORY || extra.filter(item => item.state !== "archived").length > MAX_ADDITIONAL_CONTACTS) ctx.addIssue({ code: "custom", message: "Identitas/jumlah kontak kanonik tidak valid." });
  if (master.contacts.some(item => item.state !== "active" && item.number && active.has(item.number))) ctx.addIssue({ code: "custom", message: "Nomor privat masih dipublikasikan oleh kontak aktif lain." });
});
export type PrivateContactMaster = z.infer<typeof privateContactMasterSchema>;
export const companySettingsSaveSchema = z.discriminatedUnion("key", [
  z.object({ key: z.literal("contact"), expectedUpdatedAt: version, data: companyContactSchema }).strict(),
  z.object({ key: z.literal("whatsapp"), contractVersion: z.literal(2), expectedUpdatedAt: version.unwrap(), data: whatsAppSettingsSchema }).strict(),
  z.object({ key: z.literal("socials"), expectedUpdatedAt: version, data: socialSettingsSchema }).strict(),
  z.object({ key: z.literal("contact_page"), expectedUpdatedAt: version, locale: z.enum(CONTACT_LOCALES), data: contactPageFieldsSchema }).strict(),
]);
export type CompanyContactInput = z.infer<typeof companyContactSchema>;
export type WhatsAppSettingsInput = z.infer<typeof whatsAppSettingsSchema>;
export type AdditionalCompanyContact = z.infer<typeof additionalContactSchema>;
export type SocialSettingsInput = z.infer<typeof socialSettingsSchema>;
export type ContactPageFields = z.infer<typeof contactPageFieldsSchema>;
export type CompanySettingsSaveInput = z.infer<typeof companySettingsSaveSchema>;
export type CompanySettingKey = typeof CONTACT_SETTINGS_KEYS[number];
export type ContactLocale = typeof CONTACT_LOCALES[number];
