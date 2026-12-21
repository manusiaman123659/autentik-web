export type DirectSupportContactId = "components" | "marketing" | "technical";

export interface DirectSupportContactConfig {
  id: DirectSupportContactId;
  categoryKey: "componentsCategory" | "marketingCategory" | "technicalCategory";
  messageKey: "componentsMessage" | "marketingMessage" | "technicalMessage";
  name: string;
  /** E.164 digits without leading '+' for https://wa.me/<number> */
  whatsappNumber: string;
}

/**
 * Konfigurasi terpusat kontak WhatsApp "Dukungan Langsung" pada halaman /contact.
 * Format tampilan: "<Kategori> · <Nama>".
 */
export const DIRECT_SUPPORT_CONTACTS: readonly DirectSupportContactConfig[] = [
  {
    id: "components",
    categoryKey: "componentsCategory",
    messageKey: "componentsMessage",
    name: "Fara Fahira",
    whatsappNumber: "6285256192624",
  },
  {
    id: "marketing",
    categoryKey: "marketingCategory",
    messageKey: "marketingMessage",
    name: "Deden Dermawan Septina",
    whatsappNumber: "6282137384029",
  },
  {
    id: "technical",
    categoryKey: "technicalCategory",
    messageKey: "technicalMessage",
    name: "Rudy Alfiansyah",
    whatsappNumber: "628170233983",
  },
] as const;
