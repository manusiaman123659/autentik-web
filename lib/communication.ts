export type CommunicationIntent =
  | "aka_component_inquiry"
  | "aka_commerce_support"
  | "aka_order_support"
  | "mika_sparepart_sales"
  | "mika_custom_request"
  | "mika_product_sales"
  | "mika_distributor_inquiry"
  | "mika_rfq_followup";

export interface WhatsAppContact {
  label: string;
  number: string;
}

export interface ParsedWhatsAppContacts {
  ppicAka: WhatsAppContact | null;
  mikaSales: WhatsAppContact | null;
  legacy: WhatsAppContact | null;
}

export interface ResolvedWhatsAppContacts {
  ppicAka: WhatsAppContact | null;
  mikaSales: WhatsAppContact | null;
}

function normalizeWhatsAppNumber(value: unknown): string | null {
  if (typeof value !== "string") return null;
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  const normalized = digits.startsWith("620")
    ? `62${digits.slice(3)}`
    : digits.startsWith("0")
      ? `62${digits.slice(1)}`
      : digits;
  return normalized.length >= 10 && normalized.length <= 15 ? normalized : null;
}

function parseContact(value: unknown, fallbackLabel: string): WhatsAppContact | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { label?: unknown; number?: unknown };
  const number = normalizeWhatsAppNumber(raw.number);
  if (!number) return null;
  const label = typeof raw.label === "string" && raw.label.trim() ? raw.label.trim() : fallbackLabel;
  return { label, number };
}

export function parseWhatsAppContacts(value: unknown): ParsedWhatsAppContacts {
  if (!value || typeof value !== "object") {
    return { ppicAka: null, mikaSales: null, legacy: null };
  }

  const raw = value as {
    ppicAka?: unknown;
    mikaSales?: unknown;
    number?: unknown;
  };
  const legacyNumber = normalizeWhatsAppNumber(raw.number);

  return {
    ppicAka: parseContact(raw.ppicAka, "Admin AKA"),
    mikaSales: parseContact(raw.mikaSales, "Admin MIKA"),
    legacy: legacyNumber ? { label: "WhatsApp", number: legacyNumber } : null,
  };
}

export function resolveWhatsAppContact(
  contacts: ParsedWhatsAppContacts,
  intent: CommunicationIntent,
): WhatsAppContact | null {
  const isAkaIntent =
    intent === "aka_component_inquiry" ||
    intent === "aka_commerce_support" ||
    intent === "aka_order_support";

  return (isAkaIntent ? contacts.ppicAka : contacts.mikaSales) ?? contacts.legacy;
}

export function resolveWhatsAppContacts(value: unknown): ResolvedWhatsAppContacts {
  const contacts = parseWhatsAppContacts(value);
  return {
    ppicAka: resolveWhatsAppContact(contacts, "aka_component_inquiry"),
    mikaSales: resolveWhatsAppContact(contacts, "mika_product_sales"),
  };
}

export interface PublicContactChannel {
  id: string;
  label: string;
  division: string;
  number: string;
}

export interface PublicContactChannels {
  ppicAka: WhatsAppContact | null;
  mikaSales: WhatsAppContact | null;
  additional: PublicContactChannel[];
}

const publicNumberPattern = /^[1-9][0-9]{9,14}$/;
const publicUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const publicControlPattern = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const publicHtmlPattern = /<\/?[a-z][^>]*>/i;
const emptyPublicChannels = (): PublicContactChannels => ({ ppicAka: null, mikaSales: null, additional: [] });

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function onlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every(key => keys.includes(key));
}

function readText(value: unknown, max: number, required: boolean): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  if (text.length > max || publicControlPattern.test(text) || publicHtmlPattern.test(text)) return null;
  if (required && !text) return null;
  return text;
}

function readOrder(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 1000 ? value : null;
}

function readSystemSlot(value: unknown): { contact: WhatsAppContact | null; valid: boolean } {
  const raw = readObject(value);
  if (!raw) return { contact: null, valid: false };
  if (raw.active === false) return { contact: null, valid: onlyKeys(raw, ["active"]) };
  if (raw.active !== true || !onlyKeys(raw, ["label", "division", "number", "active", "sort_order"])) return { contact: null, valid: false };
  const label = readText(raw.label, 80, true);
  const division = readText(raw.division, 100, false);
  const number = typeof raw.number === "string" && publicNumberPattern.test(raw.number) ? raw.number : null;
  const order = readOrder(raw.sort_order);
  return label !== null && division !== null && number && order !== null ? { contact: { label, number }, valid: true } : { contact: null, valid: false };
}

function readAdditional(value: unknown): { contacts: (PublicContactChannel & { sort_order: number })[]; valid: boolean } {
  if (!Array.isArray(value) || value.length > 50) return { contacts: [], valid: false };
  const ids = new Set<string>();
  const contacts: (PublicContactChannel & { sort_order: number })[] = [];
  for (const item of value) {
    const raw = readObject(item);
    if (!raw || raw.active !== true || !onlyKeys(raw, ["id", "label", "division", "number", "active", "sort_order"])) return { contacts: [], valid: false };
    const id = typeof raw.id === "string" && publicUuidPattern.test(raw.id) ? raw.id : null;
    const label = readText(raw.label, 80, true);
    const division = readText(raw.division, 100, false);
    const number = typeof raw.number === "string" && publicNumberPattern.test(raw.number) ? raw.number : null;
    const order = readOrder(raw.sort_order);
    if (!id || ids.has(id.toLowerCase()) || label === null || division === null || !number || order === null) return { contacts: [], valid: false };
    ids.add(id.toLowerCase());
    contacts.push({ id, label, division, number, sort_order: order });
  }
  contacts.sort((a, b) => a.sort_order - b.sort_order || (a.id.toLowerCase() < b.id.toLowerCase() ? -1 : 1));
  return { contacts, valid: true };
}

/** Public v2 projection only. Any malformed field fails the whole document closed. */
export function parsePublicContactChannels(value: unknown): PublicContactChannels {
  const raw = readObject(value);
  if (!raw || raw.schemaVersion !== 2 || !onlyKeys(raw, ["schemaVersion", "ppicAka", "mikaSales", "additionalContacts"])) return emptyPublicChannels();
  const ppicAka = readSystemSlot(raw.ppicAka);
  const mikaSales = readSystemSlot(raw.mikaSales);
  const additional = readAdditional(raw.additionalContacts);
  if (!ppicAka.valid || !mikaSales.valid || !additional.valid) return emptyPublicChannels();
  // Active contacts may legitimately share a number; only IDs identify a contact.
  return {
    ppicAka: ppicAka.contact,
    mikaSales: mikaSales.contact,
    additional: additional.contacts.map(item => ({ id: item.id, label: item.label, division: item.division, number: item.number })),
  };
}
