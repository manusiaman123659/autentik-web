import idContact from "@/messages/id/contact.json";
import enContact from "@/messages/en/contact.json";
import zhContact from "@/messages/zh-CN/contact.json";
import {
  CONTACT_EDITORIAL_FIELDS, CONTACT_LOCALES, ROUTING_CONTACT_IDS, SOCIAL_PLATFORMS,
  MAX_ADDITIONAL_CONTACTS, MAX_CONTACT_HISTORY, additionalContactSchema, privateContactMasterSchema,
  type CompanyContactInput, type ContactPageFields, type ContactLocale,
  type CompanySettingsSaveInput, type SocialSettingsInput, type WhatsAppSettingsInput, type AdditionalCompanyContact,
} from "@/lib/validations/companyContactSchema";

export interface ContactSettingRow { key: string; value: unknown; updated_at: string }
interface Versioned<T> { value: T; updatedAt: string | null }
export type WhatsAppContactDraft = WhatsAppSettingsInput & { additionalContacts: AdditionalCompanyContact[]; removedContactIds: string[] };
export interface ContactSettingsSnapshot {
  contact: Versioned<CompanyContactInput>;
  whatsapp: Versioned<WhatsAppContactDraft> & { contractVersion?: 2; archivedContacts?: { id: string; label: string; division: string; number: string; archived_at: string }[] };
  socials: Versioned<SocialSettingsInput>;
  contact_page: Versioned<Record<ContactLocale, ContactPageFields>>;
}

/** The production admin loader uses only this v2 adapter, never the legacy public-row adapter. */
export function toPrivateContactSettingsSnapshot(rows: ContactSettingRow[]): ContactSettingsSnapshot {
  const privateRow = rows.find(row => row.key === "whatsapp_archive");
  if (!privateRow) throw new Error("Bootstrap kontak privat belum tersedia. Writer lama tidak digunakan.");
  const master = privateContactMasterSchema.parse(privateRow.value);
  const bare = (item: typeof master.contacts[number]) => ({ label: item.label, division: item.division, number: item.number, active: item.state === "active", sort_order: item.sort_order });
  const value = {
    ppicAka: bare(master.contacts.find(item => item.id === "ppicAka")!),
    mikaSales: bare(master.contacts.find(item => item.id === "mikaSales")!),
    additionalContacts: master.contacts.filter(item => item.state !== "archived" && !ROUTING_CONTACT_IDS.includes(item.id as typeof ROUTING_CONTACT_IDS[number])).map(item => ({ ...bare(item), id: item.id })),
  };
  const snapshot = toContactSettingsSnapshot([...rows.filter(row => row.key !== "whatsapp_archive" && row.key !== "whatsapp"), { key: "whatsapp", value, updated_at: privateRow.updated_at }]);
  snapshot.whatsapp.contractVersion = 2;
  snapshot.whatsapp.archivedContacts = master.contacts.filter(item => item.state === "archived").map(item => ({ id: item.id, label: item.label, division: item.division, number: item.number, archived_at: item.archived_at! }));
  return snapshot;
}

export function projectPrivateCompanyContacts(value: unknown) {
  const master = privateContactMasterSchema.parse(value);
  const bare = (item: typeof master.contacts[number]) => ({ label: item.label, division: item.division, number: item.number, active: true as const, sort_order: item.sort_order });
  const slot = (id: typeof ROUTING_CONTACT_IDS[number]) => {
    const item = master.contacts.find(row => row.id === id)!;
    return item.state === "active" ? bare(item) : { active: false as const };
  };
  return { schemaVersion: 2 as const, ppicAka: slot("ppicAka"), mikaSales: slot("mikaSales"), additionalContacts: master.contacts
    .filter(item => item.state === "active" && !ROUTING_CONTACT_IDS.includes(item.id as typeof ROUTING_CONTACT_IDS[number]))
    .sort((a, b) => a.sort_order - b.sort_order || (a.id.toLowerCase() < b.id.toLowerCase() ? -1 : 1))
    .map(item => ({ id: item.id, ...bare(item) })) };
}
export function contactObject(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Bentuk dokumen pengaturan tidak valid.");
  return value as Record<string, unknown>;
}
const string = (value: unknown) => typeof value === "string" ? value : "";
const catalog = { id: idContact.ui, en: enContact.ui, "zh-CN": zhContact.ui };
function assertStrings(value: Record<string, unknown>, keys: readonly string[]) {
  if (keys.some(key => value[key] !== undefined && value[key] !== null && typeof value[key] !== "string")) throw new Error("Tipe field pengaturan existing tidak valid; perlu ditinjau sebelum diedit.");
}
function assertManagedSetting(key: string, value: unknown) {
  if (key === "socials") {
    if (!Array.isArray(value)) throw new Error("Dokumen media sosial tidak valid.");
    const seen = new Set<string>();
    for (const item of value) {
      const row = contactObject(item);
      assertStrings(row, ["platform", "label", "href"]);
      if (typeof row.platform !== "string" || (row.active !== undefined && typeof row.active !== "boolean")) throw new Error("Entri sosial existing tidak valid.");
      if (SOCIAL_PLATFORMS.includes(row.platform as typeof SOCIAL_PLATFORMS[number])) {
        if (seen.has(row.platform)) throw new Error("Platform sosial existing duplikat dan tidak valid.");
        seen.add(row.platform);
      }
    }
    return;
  }
  const object = contactObject(value);
  if (key === "contact") assertStrings(object, ["address", "email", "secondaryEmail", "phone", "operatingHours", "mapsQuery", "mapsUrl", "mapEmbed"]);
  if (key === "whatsapp") {
    assertStrings(object, ["number"]);
    const additional = object.additionalContacts === undefined ? [] : object.additionalContacts;
    if (!Array.isArray(additional) || additional.length > MAX_CONTACT_HISTORY) throw new Error("Daftar kontak tambahan existing tidak valid atau memerlukan peninjauan arsip.");
    const seen = new Set<string>();
    for (const row of additional) {
      const item = contactObject(row);
      if (typeof item.id !== "string" || !additionalContactSchema.shape.id.safeParse(item.id).success || seen.has(item.id.toLowerCase())) throw new Error("ID kontak tambahan existing tidak valid atau duplikat.");
      seen.add(item.id.toLowerCase());
      if (item.deleted_at !== undefined && item.deleted_at !== null && (typeof item.deleted_at !== "string" || !Number.isFinite(Date.parse(item.deleted_at)))) throw new Error("Status arsip kontak tidak valid.");
    }
    for (const row of [...ROUTING_CONTACT_IDS.map(id => object[id]), ...additional]) {
      if (row === undefined || row === null) continue;
      const item = contactObject(row);
      assertStrings(item, ["label", "number", "division"]);
      if ((item.active !== undefined && typeof item.active !== "boolean") || (item.sort_order !== undefined && (!Number.isInteger(item.sort_order) || Number(item.sort_order) < 0))) throw new Error("Metadata kontak existing tidak valid.");
    }
  }
  if (key === "contact_page") for (const locale of CONTACT_LOCALES) {
    if (object[locale] === undefined) continue;
    const content = contactObject(object[locale]);
    for (const [path] of CONTACT_EDITORIAL_FIELDS) {
      const [group, field] = path.split(".");
      if (content[group] !== undefined) assertStrings(contactObject(content[group]), [field]);
    }
  }
}
function editableContact(raw: Record<string, unknown>, fallbackLabel: string, order: number) {
  return { label: string(raw.label) || fallbackLabel, division: string(raw.division), number: string(raw.number), active: typeof raw.active === "boolean" ? raw.active : !!string(raw.number), sort_order: typeof raw.sort_order === "number" ? raw.sort_order : order };
}
function getPath(value: unknown, key: string): unknown {
  let node = value;
  for (const segment of key.split(".")) {
    if (!node || typeof node !== "object" || Array.isArray(node)) return undefined;
    node = (node as Record<string, unknown>)[segment];
  }
  return node;
}
export function toContactSettingsSnapshot(rows: ContactSettingRow[]): ContactSettingsSnapshot {
  const byKey = new Map(rows.map(row => [row.key, row]));
  for (const key of ["contact", "whatsapp", "socials"]) if (!byKey.has(key)) throw new Error("Pengaturan dasar belum tersedia atau akses RLS belum diaktifkan. Minta operator meninjau migration 0071.");
  for (const row of rows) if (!Number.isFinite(Date.parse(row.updated_at))) throw new Error("Versi pengaturan tidak tersedia.");
  for (const row of rows) assertManagedSetting(row.key, row.value);
  const contact = contactObject(byKey.get("contact")!.value), rawWa = contactObject(byKey.get("whatsapp")!.value);
  const rawSocial = byKey.get("socials")!.value;
  if (!Array.isArray(rawSocial)) throw new Error("Dokumen media sosial tidak valid.");
  const rawPage = byKey.has("contact_page") ? contactObject(byKey.get("contact_page")!.value) : {};
  const readRoutingContact = (key: typeof ROUTING_CONTACT_IDS[number], index: number) => {
    const raw = rawWa[key] && typeof rawWa[key] === "object" && !Array.isArray(rawWa[key]) ? rawWa[key] as Record<string, unknown> : {};
    return editableContact(raw, key === "ppicAka" ? "Admin AKA" : "Admin MIKA", index);
  };
  const whatsapp: WhatsAppSettingsInput = { ppicAka: readRoutingContact("ppicAka", 0), mikaSales: readRoutingContact("mikaSales", 1) };
  const additional = (rawWa.additionalContacts ?? []) as Record<string, unknown>[];
  const visibleAdditional = additional.filter(item => !item.deleted_at).map((item, index) => ({ ...editableContact(item, "", index + 2), id: item.id as string }));
  if (visibleAdditional.length > MAX_ADDITIONAL_CONTACTS) throw new Error("Jumlah kontak tambahan existing melebihi batas; perlu ditinjau.");
  const socials = rawSocial.flatMap(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    if (!SOCIAL_PLATFORMS.includes(row.platform as typeof SOCIAL_PLATFORMS[number])) return [];
    return [{ platform: row.platform as SocialSettingsInput[number]["platform"], label: string(row.label), href: string(row.href), active: row.active !== false }];
  });
  const page = Object.fromEntries(CONTACT_LOCALES.map(locale => [locale, Object.fromEntries(CONTACT_EDITORIAL_FIELDS.map(([key]) => [key, string(getPath(rawPage[locale], key) ?? getPath(catalog[locale], key))]))])) as Record<ContactLocale, ContactPageFields>;
  return {
    contact: { value: { address: string(contact.address), email: string(contact.email), secondaryEmail: string(contact.secondaryEmail), phone: string(contact.phone), operatingHours: string(contact.operatingHours), mapsQuery: string(contact.mapsQuery), mapsUrl: string(contact.mapsUrl), mapEmbed: string(contact.mapEmbed) }, updatedAt: byKey.get("contact")!.updated_at },
    whatsapp: { value: { ...whatsapp, additionalContacts: visibleAdditional, removedContactIds: [] }, updatedAt: byKey.get("whatsapp")!.updated_at },
    socials: { value: socials, updatedAt: byKey.get("socials")!.updated_at },
    contact_page: { value: page, updatedAt: byKey.get("contact_page")?.updated_at ?? null },
  };
}

export function mergeCompanySetting(current: unknown, input: CompanySettingsSaveInput): unknown {
  if (current !== null) assertManagedSetting(input.key, current);
  if (input.key === "socials") {
    if (!Array.isArray(current)) throw new Error("Dokumen media sosial tidak valid.");
    const rows = current.filter(item => item && typeof item === "object" && !Array.isArray(item)) as Record<string, unknown>[];
    return [
      ...input.data.map(item => ({ ...rows.find(row => row.platform === item.platform), ...item })),
      ...current.filter(item => !item || typeof item !== "object" || !SOCIAL_PLATFORMS.includes((item as Record<string, unknown>).platform as typeof SOCIAL_PLATFORMS[number])),
    ];
  }
  const base = current === null && input.key === "contact_page" ? {} : contactObject(current);
  if (input.key === "contact") return { ...base, ...input.data };
  if (input.key === "whatsapp") {
    const merged = { ...base, ...Object.fromEntries(ROUTING_CONTACT_IDS.map(key => {
      const raw = base[key] && typeof base[key] === "object" && !Array.isArray(base[key]) ? base[key] as Record<string, unknown> : {};
      return [key, { ...raw, ...input.data[key] }];
    })) };
    if (input.data.additionalContacts === undefined && !input.data.removedContactIds?.length) return merged;
    const currentRows = (base.additionalContacts ?? []) as Record<string, unknown>[];
    const incoming = new Map((input.data.additionalContacts ?? []).map(item => [item.id.toLowerCase(), item]));
    const removed = new Set((input.data.removedContactIds ?? []).map(id => id.toLowerCase()));
    const known = new Set(currentRows.map(item => String(item.id).toLowerCase()));
    if ([...removed].some(id => !known.has(id))) throw new Error("Kontak yang akan dihapus tidak ditemukan. Muat ulang data.");
    const rows: Record<string, unknown>[] = currentRows.map(item => {
      const id = String(item.id).toLowerCase(), patch = incoming.get(id);
      if (item.deleted_at && patch) throw new Error("Kontak sudah diarsipkan. Buat kontak baru bila diperlukan.");
      if (removed.has(id)) return { ...item, active: false, deleted_at: item.deleted_at || new Date().toISOString() };
      return patch ? { ...item, ...patch, id: item.id } : item;
    });
    rows.push(...(input.data.additionalContacts ?? []).filter(item => !known.has(item.id.toLowerCase())));
    if (rows.length > MAX_CONTACT_HISTORY || rows.filter(item => !item.deleted_at).length > MAX_ADDITIONAL_CONTACTS) throw new Error("Batas kontak/arsip tercapai. Minta operator meninjau data; tidak ada kontak yang dihapus otomatis.");
    return { ...merged, additionalContacts: rows };
  }
  const locale = base[input.locale] && typeof base[input.locale] === "object" && !Array.isArray(base[input.locale]) ? base[input.locale] as Record<string, unknown> : {};
  const translated = { ...locale };
  for (const [key, value] of Object.entries(input.data)) {
    const [group, field] = key.split(".");
    const existing = translated[group] && typeof translated[group] === "object" && !Array.isArray(translated[group]) ? translated[group] as Record<string, unknown> : {};
    translated[group] = { ...existing, [field]: value };
  }
  return { ...base, [input.locale]: translated };
}

/** Admin preview only; public routing integration belongs to Phase B. */
export function orderedRoutingContacts(value: unknown) {
  const raw = contactObject(value);
  return ROUTING_CONTACT_IDS.flatMap((id, index) => {
    const item = raw[id];
    if (!item || typeof item !== "object" || Array.isArray(item)) return [];
    const row = item as Record<string, unknown>;
    return row.active === false || !string(row.number) ? [] : [{ id, label: string(row.label), number: string(row.number), sort_order: typeof row.sort_order === "number" ? row.sort_order : index }];
  }).sort((a, b) => a.sort_order - b.sort_order || ROUTING_CONTACT_IDS.indexOf(a.id) - ROUTING_CONTACT_IDS.indexOf(b.id));
}

export type CompanyContactCard = {
  id: string; label: string; division: string; number: string; active: boolean; sort_order: number; system: boolean;
};

/** Admin list / Phase B data contract only; never a sales/order routing resolver. */
export function orderedCompanyContacts(value: unknown): CompanyContactCard[] {
  const raw = contactObject(value);
  const core = ROUTING_CONTACT_IDS.map(id => ({ ...contactObject(raw[id]), id, system: true }));
  const additional = (Array.isArray(raw.additionalContacts) ? raw.additionalContacts : [])
    .map(item => contactObject(item)).filter(item => !item.deleted_at).map(item => ({ ...item, system: false }));
  const all: (Record<string, unknown> & { system: boolean })[] = [...core, ...additional];
  return all.map(item => ({
    id: String(item.id), label: string(item.label), division: string(item.division), number: string(item.number),
    active: item.active !== false, sort_order: typeof item.sort_order === "number" ? item.sort_order : 0, system: item.system,
  })).sort((a, b) => {
    if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
    if (a.system !== b.system) return a.system ? -1 : 1;
    if (a.system) return ROUTING_CONTACT_IDS.indexOf(a.id as typeof ROUTING_CONTACT_IDS[number]) - ROUTING_CONTACT_IDS.indexOf(b.id as typeof ROUTING_CONTACT_IDS[number]);
    const left = a.id.toLowerCase(), right = b.id.toLowerCase();
    return left < right ? -1 : left > right ? 1 : 0;
  });
}

/** Presentation only. The ppicAka database label stays untouched for persistence. */
export function companyContactDisplayLabel(item: Pick<CompanyContactCard, "id" | "label">): string {
  return item.id === "ppicAka" ? "Admin AKA" : item.label || "Kontak baru";
}

export function visibleCompanyContacts<T extends Pick<CompanyContactCard, "id" | "active">>(
  contacts: readonly T[], showInactiveSystem: boolean,
): T[] {
  return contacts.filter(item => item.id !== "mikaSales" || item.active || showInactiveSystem);
}

export function companyContactRanks(
  contacts: readonly Pick<CompanyContactCard, "id">[], index: number, direction: -1 | 1,
): Map<string, number> {
  const order = [...contacts];
  [order[index], order[index + direction]] = [order[index + direction], order[index]];
  return new Map(order.map((item, rank) => [item.id, rank]));
}
