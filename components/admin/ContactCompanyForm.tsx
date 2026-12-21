"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { Archive, ArrowDown, ArrowUp, Check, Eye, Loader2, Plus, Save, Trash2 } from "lucide-react";
import { Card, Badge, FieldError, inputClass, labelClass } from "@/components/admin/ui";
import { useToast } from "@/components/admin/Toast";
import { saveCompanyContactSettings } from "@/lib/actions/companyContact";
import { companyContactDisplayLabel, companyContactRanks, orderedCompanyContacts, visibleCompanyContacts, type ContactSettingsSnapshot } from "@/lib/company-contact";
import {
  CONTACT_EDITORIAL_FIELDS, CONTACT_LOCALES, ROUTING_CONTACT_IDS, SOCIAL_PLATFORMS, MAX_ADDITIONAL_CONTACTS,
  companySettingsSaveSchema, companyContactSchema, whatsAppSettingsSchema, socialSettingsSchema,
  type CompanySettingKey, type ContactLocale, type WhatsAppSettingsInput,
} from "@/lib/validations/companyContactSchema";

const PANELS: { key: CompanySettingKey; label: string }[] = [
  { key: "contact", label: "Informasi Perusahaan" }, { key: "whatsapp", label: "Kontak WhatsApp & Perusahaan" },
  { key: "socials", label: "Media Sosial" }, { key: "contact_page", label: "Konten Halaman" },
];
const LOCALES = { id: "Indonesia", en: "English", "zh-CN": "简体中文" };
const SECONDARY = "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-50 disabled:cursor-not-allowed";
const BADGE_TEXT = "text-slate-800! dark:text-slate-100!";
const fieldId = (name: string) => "contact-setting-" + name.replace(/[^a-zA-Z0-9-]/g, "-");
function Field({ name, label, value, onChange, error, hint, multiline, type = "text" }: {
  name: string; label: string; value: string; onChange: (value: string) => void;
  error?: string; hint?: string; multiline?: boolean; type?: "text" | "email" | "tel" | "url";
}) {
  const id = fieldId(name);
  const shared = { id, value, "aria-invalid": !!error, "aria-describedby": [hint ? id + "-hint" : "", error ? id + "-error" : ""].filter(Boolean).join(" ") || undefined, className: inputClass, onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(event.target.value) };
  return <div className="min-w-0">
    <label className={labelClass} htmlFor={id}>{label}</label>
    {multiline ? <textarea {...shared} rows={3} /> : <input {...shared} type={type} />}
    {hint && <p id={id + "-hint"} className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-300">{hint}</p>}
    {error && <div id={id + "-error"} className="[&>p]:text-red-700 dark:[&>p]:text-red-300"><FieldError message={error} /></div>}
  </div>;
}
const signatures = (initial: ContactSettingsSnapshot) => ({
  contact: JSON.stringify(initial.contact.value), whatsapp: JSON.stringify(initial.whatsapp.value), socials: JSON.stringify(initial.socials.value),
  ...Object.fromEntries(CONTACT_LOCALES.map(locale => ["contact_page." + locale, JSON.stringify(initial.contact_page.value[locale])])),
});

export default function ContactCompanyForm({ initial, loadError }: { initial: ContactSettingsSnapshot | null; loadError?: string }) {
  const router = useRouter();
  const [lastReady, setLastReady] = useState(initial);
  // Retain the mounted editor if a Server Action's RSC refresh fails to read data.
  if (initial && initial !== lastReady) setLastReady(initial);
  if (!lastReady) return <Card className="space-y-3 p-5 sm:p-6">
    <h2 className="font-semibold text-slate-900 dark:text-white">Pengaturan belum dapat dibuka</h2>
    <p role="alert" className="text-sm text-slate-700 dark:text-slate-200">{loadError || "Pengaturan belum tersedia."}</p>
    <p className="text-xs text-slate-600 dark:text-slate-300">Tidak ada form kosong yang dapat menimpa data. Migration Cloud belum diotorisasi; minta operator meninjau prasyarat.</p>
    <button type="button" className={SECONDARY} onClick={() => router.refresh()}>Coba muat ulang</button>
  </Card>;
  return <ReadyContactCompanyForm initial={lastReady} loadError={loadError} />;
}

function ReadyContactCompanyForm({ initial, loadError }: { initial: ContactSettingsSnapshot; loadError?: string }) {
  const router = useRouter();
  const { toast } = useToast();
  const [panel, setPanel] = useState<CompanySettingKey>("contact");
  const [locale, setLocale] = useState<ContactLocale>("id");
  const [editingContactId, setEditingContactId] = useState<string>("ppicAka");
  const [contactView, setContactView] = useState<"current" | "archive">("current");
  const [showInactiveSystem, setShowInactiveSystem] = useState(false);
  const [draft, setDraft] = useState(() => ({ contact: initial.contact.value, whatsapp: initial.whatsapp.value, socials: initial.socials.value, contact_page: initial.contact_page.value }));
  const [saved, setSaved] = useState<Record<string, string>>(() => signatures(initial));
  const [versions, setVersions] = useState(() => Object.fromEntries(PANELS.map(({ key }) => [key, initial[key].updatedAt])) as Record<CompanySettingKey, string | null>);
  const [busy, setBusy] = useState(false);
  const [conflictPanels, setConflictPanels] = useState<Partial<Record<CompanySettingKey, string>>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const inFlightRef = useRef(false);
  const summary = useRef<HTMLDivElement>(null);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const localeTabs = useRef<(HTMLButtonElement | null)[]>([]);
  const approvedTraversal = useRef(false);
  const conflictMessage = conflictPanels[panel] ?? null;
  const isConflictLocked = conflictMessage !== null;
  const currentData = panel === "contact_page" ? draft.contact_page[locale] : draft[panel];
  const currentSignature = JSON.stringify(currentData);
  const savedKey = panel === "contact_page" ? "contact_page." + locale : panel;
  const dirty = currentSignature !== saved[savedKey];
  const anyDirty = PANELS.some(({ key }) => key === "contact_page"
    ? CONTACT_LOCALES.some(item => JSON.stringify(draft.contact_page[item]) !== saved["contact_page." + item])
    : JSON.stringify(draft[key]) !== saved[key]);
  const request = { key: panel, expectedUpdatedAt: versions[panel], data: currentData, ...(panel === "contact_page" ? { locale } : {}), ...(panel === "whatsapp" ? { contractVersion: 2 } : {}) };
  const validation = companySettingsSaveSchema.safeParse(request);
  const errors: Record<string, string> = { ...serverErrors };
  if (!validation.success) for (const issue of validation.error.issues) {
    const key = issue.path[0] === "data" ? issue.path.slice(1).join(".") : issue.path.join(".");
    if (!errors[key]) errors[key] = issue.message;
  }
  const activeLabel = PANELS.find(item => item.key === panel)!.label;
  const contactPreview = companyContactSchema.safeParse(draft.contact);
  const waPreview = whatsAppSettingsSchema.safeParse(draft.whatsapp);
  const socialPreview = socialSettingsSchema.safeParse(draft.socials);
  const contactCards = orderedCompanyContacts(draft.whatsapp);
  const visibleContactCards = visibleCompanyContacts(contactCards, showInactiveSystem);

  useEffect(() => {
    if (!anyDirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    const navigate = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const destination = new URL(link.href, location.href);
      if (destination.origin !== location.origin || destination.pathname === location.pathname) return;
      event.preventDefault(); event.stopPropagation();
      if (!busy && window.confirm("Perubahan belum disimpan. Tinggalkan halaman dan buang draft?")) router.push(destination.pathname + destination.search + destination.hash);
    };
    // shortcut: SPA history confirmation uses Navigation API; add draft recovery if unsupported browsers must retain drafts on history traversal.
    const navigation = (window as Window & { navigation?: EventTarget & { traverseTo: (key: string) => { finished: Promise<unknown> } } }).navigation;
    const traverse = (event: Event) => {
      const change = event as Event & { navigationType: string; destination: { key: string; url: string } };
      if (change.navigationType !== "traverse" || !event.cancelable) return;
      if (approvedTraversal.current) { approvedTraversal.current = false; return; }
      if (new URL(change.destination.url).pathname === location.pathname) return;
      event.preventDefault();
      if (!busy && window.confirm("Perubahan belum disimpan. Tinggalkan halaman dan buang draft?")) {
        approvedTraversal.current = true;
        void navigation?.traverseTo(change.destination.key).finished.catch(() => { approvedTraversal.current = false; });
      }
    };
    window.addEventListener("beforeunload", warn);
    document.addEventListener("click", navigate, true);
    navigation?.addEventListener("navigate", traverse);
    return () => { window.removeEventListener("beforeunload", warn); document.removeEventListener("click", navigate, true); navigation?.removeEventListener("navigate", traverse); };
  }, [anyDirty, busy, router]);

  function edited() { setServerErrors({}); setFeedback(null); }
  function choosePanel(key: CompanySettingKey) { setPanel(key); edited(); }
  function tabKey(event: KeyboardEvent<HTMLButtonElement>, index: number, count: number, select: (index: number) => void) {
    const next = event.key === "ArrowRight" ? (index + 1) % count : event.key === "ArrowLeft" ? (index + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (next !== null) { event.preventDefault(); select(next); }
  }
  function updateContact(key: keyof typeof draft.contact, value: string) { setDraft(prev => ({ ...prev, contact: { ...prev.contact, [key]: value } })); edited(); }
  function updateManagedContact(id: string, patch: Partial<WhatsAppSettingsInput["ppicAka"]>) {
    if (ROUTING_CONTACT_IDS.includes(id as typeof ROUTING_CONTACT_IDS[number])) {
      const key = id as typeof ROUTING_CONTACT_IDS[number];
      setDraft(prev => ({ ...prev, whatsapp: { ...prev.whatsapp, [key]: { ...prev.whatsapp[key], ...patch } } }));
    } else setDraft(prev => ({ ...prev, whatsapp: { ...prev.whatsapp, additionalContacts: prev.whatsapp.additionalContacts.map(item => item.id === id ? { ...item, ...patch } : item) } }));
    edited();
  }
  function moveContact(index: number, direction: -1 | 1) {
    const ranks = companyContactRanks(visibleContactCards, index, direction);
    setDraft(prev => ({ ...prev, whatsapp: {
      ...prev.whatsapp,
      ppicAka: ranks.has("ppicAka") ? { ...prev.whatsapp.ppicAka, sort_order: ranks.get("ppicAka")! } : prev.whatsapp.ppicAka,
      mikaSales: ranks.has("mikaSales") ? { ...prev.whatsapp.mikaSales, sort_order: ranks.get("mikaSales")! } : prev.whatsapp.mikaSales,
      additionalContacts: prev.whatsapp.additionalContacts.map(item => ranks.has(item.id) ? { ...item, sort_order: ranks.get(item.id)! } : item),
    } })); edited();
  }
  function editContact(id: string) {
    setEditingContactId(id);
    const prefix = ROUTING_CONTACT_IDS.includes(id as typeof ROUTING_CONTACT_IDS[number]) ? id : "additionalContacts." + id;
    requestAnimationFrame(() => document.getElementById(fieldId("whatsapp." + prefix + ".label"))?.focus());
  }
  function addContact() {
    if (draft.whatsapp.additionalContacts.length >= MAX_ADDITIONAL_CONTACTS) return;
    setContactView("current");
    const id = crypto.randomUUID();
    setDraft(prev => ({ ...prev, whatsapp: { ...prev.whatsapp, additionalContacts: [...prev.whatsapp.additionalContacts, { id, label: "", division: "", number: "", active: true, sort_order: Math.min(1000, Math.max(...contactCards.map(item => item.sort_order)) + 1) }] } }));
    edited(); editContact(id);
  }
  function removeContact(id: string, label: string) {
    if (ROUTING_CONTACT_IDS.includes(id as typeof ROUTING_CONTACT_IDS[number])) return;
    if (!window.confirm("Arsipkan " + (label || "kontak tambahan") + " secara privat dan hapus dari proyeksi publik setelah Simpan? Kontak sistem tidak berubah.")) return;
    const baseline = JSON.parse(saved.whatsapp) as { additionalContacts?: { id: string }[] };
    const persisted = baseline.additionalContacts?.some(item => item.id === id);
    setDraft(prev => ({ ...prev, whatsapp: { ...prev.whatsapp,
      additionalContacts: prev.whatsapp.additionalContacts.filter(item => item.id !== id),
      removedContactIds: persisted ? [...prev.whatsapp.removedContactIds, id] : prev.whatsapp.removedContactIds,
    } }));
    if (editingContactId === id) setEditingContactId("ppicAka");
    edited();
  }
  function errorTarget(key: string) {
    const match = /^additionalContacts\.(\d+)\.(.+)$/.exec(key);
    return match && draft.whatsapp.additionalContacts[Number(match[1])]
      ? "additionalContacts." + draft.whatsapp.additionalContacts[Number(match[1])].id + "." + match[2] : key;
  }
  function errorFor(key: string) { return errors[key]; }
  function focusSummary() { requestAnimationFrame(() => summary.current?.focus()); }
  async function submit(event: FormEvent) {
    event.preventDefault();
    // Circuit breaker: stop all save attempts while a request is in-flight,
    // load failed, or a 40001 version conflict is active until user reloads.
    if (busy || inFlightRef.current || loadError || isConflictLocked) return;
    if (!validation.success) { focusSummary(); return; }
    if (!dirty) return;
    const capturedKey = savedKey, capturedSignature = currentSignature, capturedPanel = panel;
    inFlightRef.current = true;
    setBusy(true); setFeedback(null); setServerErrors({});
    try {
      const result = await saveCompanyContactSettings(validation.data);
      if (!result.success || !result.updatedAt) {
        if (result.conflict || result.code === "P0409" || result.code === "40001") {
          setConflictPanels(prev => ({ ...prev, [capturedPanel]: result.message }));
        }
        setServerErrors(result.errors ?? {});
        setFeedback({ kind: "error", text: result.message }); toast("error", result.message); focusSummary(); return;
      }
      setVersions(prev => ({ ...prev, [capturedPanel]: result.updatedAt! }));
      const committedSignature = capturedPanel === "whatsapp" ? JSON.stringify({ ...draft.whatsapp, removedContactIds: [] }) : capturedSignature;
      if (capturedPanel === "whatsapp") setDraft(prev => ({ ...prev, whatsapp: { ...prev.whatsapp, removedContactIds: [] } }));
      setSaved(prev => ({ ...prev, [capturedKey]: committedSignature }));
      setFeedback({ kind: "success", text: result.message }); toast("success", result.message);
    } catch {
      const message = "Penyimpanan belum dapat dikonfirmasi. Draft tetap tersedia; muat ulang untuk memeriksa versi server.";
      setFeedback({ kind: "error", text: message }); toast("error", message); focusSummary();
    } finally {
      inFlightRef.current = false;
      setBusy(false);
    }
  }

  return <div className="space-y-5">
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="font-semibold text-slate-900 dark:text-white">Satu tempat untuk informasi kontak</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Simpan setiap dokumen secara terpisah. Draft tetap tersedia saat berpindah panel dan bahasa.</p></div>
        <Badge tone={anyDirty ? "amber" : "teal"} className={BADGE_TEXT}>{anyDirty ? "Ada perubahan belum disimpan" : "Tidak ada perubahan"}</Badge>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-slate-300">Kontrak keamanan v2: hanya kontak aktif yang disetujui melalui Simpan masuk proyeksi publik database. Nomor nonaktif dan arsip disimpan privat. Integrasi tampilan publik tersedia pada source; ketersediaan data di situs bergantung pada kesiapan database dan deployment. Writer dikunci bila bootstrap/RPC belum siap.</p>
    </Card>

    <div role="tablist" aria-label="Pengaturan kontak" className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900">
      {PANELS.map((item, index) => <button key={item.key} ref={node => { tabs.current[index] = node; }} id={"contact-tab-" + item.key} role="tab" aria-selected={panel === item.key} aria-controls={"contact-panel-" + item.key} tabIndex={panel === item.key ? 0 : -1} disabled={busy}
        onClick={() => choosePanel(item.key)} onKeyDown={event => tabKey(event, index, PANELS.length, next => { choosePanel(PANELS[next].key); tabs.current[next]?.focus(); })}
        className={"min-h-11 shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 " + (panel === item.key ? "bg-[#0B1F3A] text-white dark:bg-[#0EA5A0] dark:text-[#0B1F3A]" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}>{item.label}</button>)}
    </div>

    <form onSubmit={submit} noValidate aria-busy={busy} className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 space-y-4">
        {loadError && <div role="alert" className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-100"><p>{loadError} Draft tetap tersedia; penyimpanan dikunci sampai data dapat dimuat kembali.</p><button type="button" className={SECONDARY} onClick={() => router.refresh()}>Coba muat ulang tanpa membuang draft</button></div>}
        {isConflictLocked && <div role="alert" className="space-y-2 rounded-xl border border-amber-400 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-100"><p className="font-semibold">Konflik versi data — Penyimpanan dijeda</p><p>{conflictMessage} Tidak ada percobaan simpan ulang otomatis. Muat ulang halaman untuk mengambil versi terbaru dari server.</p><button type="button" className={SECONDARY} onClick={() => window.location.reload()}>Muat ulang data sekarang</button></div>}
        {(Object.keys(errors).length > 0 || feedback?.kind === "error") && <div ref={summary} tabIndex={-1} role="alert" aria-labelledby="contact-errors-heading" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800 focus:outline-2 focus:outline-red-700 dark:border-red-800 dark:bg-red-950/30 dark:text-red-200">
          <h3 id="contact-errors-heading" className="font-semibold">{feedback?.kind === "error" ? "Perubahan belum dapat disimpan" : "Periksa isian sebelum menyimpan"}</h3>
          {feedback?.kind === "error" && <p className="mt-1">{feedback.text}</p>}
          <ul className="mt-2 space-y-1">{Object.entries(errors).map(([key, message]) => <li key={key}><a className="underline underline-offset-2" href={"#" + fieldId(panel + "." + (panel === "contact_page" ? locale + "." : "") + errorTarget(key))} onClick={() => { if (panel !== "whatsapp") return; const target = errorTarget(key); const id = target.startsWith("additionalContacts.") ? target.split(".")[1] : target.split(".")[0]; if (contactCards.some(item => item.id === id)) { setContactView("current"); setEditingContactId(id); requestAnimationFrame(() => document.getElementById(fieldId("whatsapp." + target))?.focus()); } }}>{key}: {message}</a></li>)}</ul>
        </div>}
        {feedback?.kind === "success" && <p role="status" className="flex items-start gap-2 rounded-xl border border-teal-300 bg-teal-50 p-4 text-sm text-teal-900 dark:border-teal-800 dark:bg-teal-950/30 dark:text-teal-100"><Check size={18} aria-hidden="true" className="shrink-0" />{feedback.text}</p>}
        <fieldset disabled={busy || !!loadError} className="min-w-0 space-y-4">
          <section id="contact-panel-contact" role="tabpanel" aria-labelledby="contact-tab-contact" hidden={panel !== "contact"}>
            <Card className="space-y-5 p-4 sm:p-6">
              <div><h3 className="font-semibold text-slate-900 dark:text-white">Informasi Perusahaan</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Gunakan hanya informasi perusahaan yang boleh dipublikasikan. Tidak untuk catatan internal.</p></div>
              <Field name="contact.address" label="Alamat kantor *" value={draft.contact.address} onChange={value => updateContact("address", value)} multiline error={errorFor("address")} />
              <div className="grid gap-4 md:grid-cols-2">
                <Field name="contact.email" label="Email utama *" type="email" value={draft.contact.email} onChange={value => updateContact("email", value)} error={errorFor("email")} />
                <Field name="contact.secondaryEmail" label="Email kedua (opsional)" type="email" value={draft.contact.secondaryEmail} onChange={value => updateContact("secondaryEmail", value)} error={errorFor("secondaryEmail")} />
                <Field name="contact.phone" label="Telepon (opsional)" type="tel" value={draft.contact.phone} onChange={value => updateContact("phone", value)} error={errorFor("phone")} hint="Konfirmasi nomor resmi. Jangan gunakan nomor contoh dari seed lama." />
                <Field name="contact.operatingHours" label="Jam operasional (opsional)" value={draft.contact.operatingHours} onChange={value => updateContact("operatingHours", value)} error={errorFor("operatingHours")} hint="Masukkan informasi waktu yang sudah dikonfirmasi perusahaan." />
              </div>
              <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-700">
                <h4 className="text-sm font-semibold text-slate-900 dark:text-white">Lokasi Google Maps</h4>
                <Field name="contact.mapsUrl" label="Tautan Google Maps (opsional)" type="url" value={draft.contact.mapsUrl} onChange={value => updateContact("mapsUrl", value)} error={errorFor("mapsUrl")} hint="Tempel tautan HTTPS Google Maps, bukan kode HTML iframe." />
                <Field name="contact.mapsQuery" label="Kata pencarian peta (opsional)" value={draft.contact.mapsQuery} onChange={value => updateContact("mapsQuery", value)} error={errorFor("mapsQuery")} />
                <Field name="contact.mapEmbed" label="URL peta tersemat existing (opsional)" type="url" value={draft.contact.mapEmbed} onChange={value => updateContact("mapEmbed", value)} error={errorFor("mapEmbed")} hint="Hanya URL embed Google Maps yang tervalidasi. Jangan masukkan tag iframe." />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">Alamat/email juga dibaca kode cetak existing. Kebijakan kop historis masih OPEN; BUILD ini tidak mengubah kode invoice/surat jalan atau record pesanan.</p>
            </Card>
          </section>

          <section id="contact-panel-whatsapp" role="tabpanel" aria-labelledby="contact-tab-whatsapp" hidden={panel !== "whatsapp"}>
            <Card className="space-y-5 p-4 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-slate-900 dark:text-white">Kontak WhatsApp & Perusahaan</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Kelola kontak universal tanpa pengaturan pesan. Kontak sistem tetap dipakai untuk routing existing; kontak tambahan tidak mengambil alih tujuan produk, RFQ, checkout, atau order.</p></div><button type="button" className={SECONDARY + " shrink-0"} onClick={addContact} disabled={draft.whatsapp.additionalContacts.length >= MAX_ADDITIONAL_CONTACTS}><Plus size={16} aria-hidden="true" />Tambah Kontak</button></div>
              <p className="text-xs text-slate-600 dark:text-slate-300">{draft.whatsapp.additionalContacts.length}/{MAX_ADDITIONAL_CONTACTS} kontak tambahan. Kontak tambahan aktif tampil di situs setelah database dan deployment siap.</p>
              <p className="text-xs text-slate-600 dark:text-slate-300">Nomor nonaktif/arsip hanya dapat dibaca pengelola berizin. Jangan masukkan credentials atau catatan internal yang bukan data kontak.</p>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Kelompok kontak"><button type="button" className={SECONDARY} aria-pressed={contactView === "current"} onClick={() => setContactView("current")}>Kontak aktif/nonaktif</button><button type="button" className={SECONDARY} aria-pressed={contactView === "archive"} onClick={() => setContactView("archive")}>Arsip kontak (privat)</button>{contactView === "current" && <label className="flex min-h-11 w-fit items-center gap-3 text-sm text-slate-800 dark:text-slate-100"><input type="checkbox" className="h-4 w-4 accent-[#0EA5A0]" checked={showInactiveSystem} onChange={event => setShowInactiveSystem(event.target.checked)} />Tampilkan kontak sistem nonaktif</label>}</div>
              {contactView === "archive" && <div className="space-y-3">{!initial.whatsapp.archivedContacts?.length && <p className="text-sm text-slate-600 dark:text-slate-300">Belum ada arsip privat pada snapshot ini. Muat ulang setelah penyimpanan untuk memperbarui daftar.</p>}{initial.whatsapp.archivedContacts?.map(item => <div key={item.id} className="rounded-xl border border-slate-200 p-4 text-sm dark:border-slate-700"><h4 className="font-semibold text-slate-900 dark:text-white">{item.label}</h4><p className="text-slate-700 dark:text-slate-200">{item.division}</p><p className="break-all text-slate-700 dark:text-slate-200">+{item.number}</p><p className="mt-2 text-xs text-slate-600 dark:text-slate-300">Diarsipkan {new Date(item.archived_at).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" })} · Read-only, tidak dapat dipulihkan atau dihapus permanen melalui form ini.</p></div>)}</div>}
              {contactView === "current" && visibleContactCards.map((item, index) => {
                const id = item.id;
                const additionalIndex = draft.whatsapp.additionalContacts.findIndex(row => row.id === id);
                const prefix = item.system ? id : "additionalContacts." + id;
                const errorPrefix = item.system ? id : "additionalContacts." + additionalIndex;
                return <div key={id} data-contact-id={id} className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h4 className="break-words font-semibold text-slate-900 dark:text-white">{companyContactDisplayLabel(item)}</h4><Badge tone={item.active ? "teal" : "slate"} className={BADGE_TEXT}>{item.active ? "Aktif" : "Nonaktif"}</Badge></div><p className="mt-1 break-words text-sm text-slate-700 dark:text-slate-200">{item.division || (item.system ? "Kontak sistem" : "Divisi belum diisi")}</p><p className="mt-1 break-all text-xs text-slate-600 dark:text-slate-300">{item.number || "Nomor belum diisi"} · Urutan {index + 1}{item.system ? " · Kontak sistem" : ""}</p></div>
                    <div className="flex flex-wrap gap-2"><button type="button" className={SECONDARY} aria-label={"Naikkan urutan " + id} disabled={index === 0} onClick={() => moveContact(index, -1)}><ArrowUp size={16} aria-hidden="true" /></button><button type="button" className={SECONDARY} aria-label={"Turunkan urutan " + id} disabled={index === visibleContactCards.length - 1} onClick={() => moveContact(index, 1)}><ArrowDown size={16} aria-hidden="true" /></button><button type="button" className={SECONDARY} aria-label={"Edit " + companyContactDisplayLabel(item)} aria-expanded={editingContactId === id} aria-controls={"contact-edit-" + id} onClick={() => editContact(id)}>Edit</button>{!item.system && <button type="button" className={SECONDARY} aria-label={"Arsipkan " + (item.label || "kontak baru")} onClick={() => removeContact(id, item.label)}><Archive size={16} aria-hidden="true" />Arsipkan</button>}</div>
                  </div>
                  <div id={"contact-edit-" + id} hidden={editingContactId !== id} className={editingContactId === id ? "grid gap-4 border-t border-slate-100 pt-4 dark:border-slate-800 md:grid-cols-2" : "hidden"}>
                    <Field name={"whatsapp." + prefix + ".label"} label="Nama kontak *" value={item.label} onChange={value => updateManagedContact(id, { label: value })} error={errorFor(errorPrefix + ".label")} />
                    <Field name={"whatsapp." + prefix + ".division"} label="Divisi / jabatan" value={item.division} onChange={value => updateManagedContact(id, { division: value })} error={errorFor(errorPrefix + ".division")} />
                    <Field name={"whatsapp." + prefix + ".number"} label="Nomor WhatsApp" type="tel" value={item.number} onChange={value => updateManagedContact(id, { number: value })} error={errorFor(errorPrefix + ".number")} hint="Nomor wajib untuk kontak aktif. Gunakan 08…, +62…, atau 0062…; tidak perlu URL wa.me." />
                    <div><span className={labelClass}>Status</span><label className="flex min-h-11 items-center gap-3 text-sm text-slate-800 dark:text-slate-100"><input type="checkbox" className="h-4 w-4 accent-[#0EA5A0]" checked={item.active} onChange={event => { if (!window.confirm(event.target.checked ? "Publikasikan nomor kontak ini setelah Simpan? Tidak ada kontak lain yang diaktifkan otomatis." : "Nonaktifkan kontak ini dan simpan nomor lengkapnya privat setelah Simpan? Tidak ada routing yang dialihkan.")) return; updateManagedContact(id, { active: event.target.checked }); }} />Aktif dan disetujui untuk publikasi</label></div>
                  </div>
                </div>;
              })}
              {contactView === "current" && draft.whatsapp.additionalContacts.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-4 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Belum ada kontak tambahan. Gunakan Tambah Kontak untuk menyiapkan kontak perusahaan lainnya tanpa mengubah kontak sistem.</p>}
            </Card>
          </section>

          <section id="contact-panel-socials" role="tabpanel" aria-labelledby="contact-tab-socials" hidden={panel !== "socials"}>
            <Card className="space-y-5 p-4 sm:p-6">
              <div><h3 className="font-semibold text-slate-900 dark:text-white">Media Sosial</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Simpan URL resmi perusahaan. Entri email/WhatsApp legacy dipertahankan, bukan sumber routing baru.</p></div>
              {draft.socials.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-5 text-sm text-slate-600 dark:border-slate-600 dark:text-slate-300">Belum ada channel sosial yang dikonfigurasi di CMS. Tambahkan platform dan URL resminya; hanya tautan aktif dan valid yang ditampilkan pada Footer.</p>}
              {draft.socials.map((item, index) => <div key={item.platform} className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                <div className="flex items-center justify-between gap-3"><h4 className="font-semibold capitalize text-slate-900 dark:text-white">{item.platform}</h4><button type="button" className={SECONDARY} aria-label={"Hapus " + item.platform} onClick={() => { if (!window.confirm("Hapus channel " + item.platform + " dari dokumen media sosial?")) return; setDraft(prev => ({ ...prev, socials: prev.socials.filter(row => row.platform !== item.platform) })); edited(); }}><Trash2 size={16} aria-hidden="true" /><span>Hapus</span></button></div>
                <div className="grid gap-4 md:grid-cols-2"><Field name={"socials." + index + ".label"} label="Label" value={item.label} onChange={value => { setDraft(prev => ({ ...prev, socials: prev.socials.map((row, i) => i === index ? { ...row, label: value } : row) })); edited(); }} error={errorFor(index + ".label")} /><Field name={"socials." + index + ".href"} label="URL HTTPS" type="url" value={item.href} onChange={value => { setDraft(prev => ({ ...prev, socials: prev.socials.map((row, i) => i === index ? { ...row, href: value } : row) })); edited(); }} error={errorFor(index + ".href")} /></div>
                <label className="flex min-h-11 items-center gap-3 text-sm text-slate-800 dark:text-slate-100"><input type="checkbox" className="h-4 w-4 accent-[#0EA5A0]" checked={item.active} onChange={event => { const active = event.target.checked; setDraft(prev => ({ ...prev, socials: prev.socials.map((row, i) => i === index ? { ...row, active } : row) })); edited(); }} />Tampilkan pada integrasi baru</label>
              </div>)}
              <div className="flex flex-wrap gap-2">{SOCIAL_PLATFORMS.filter(platform => !draft.socials.some(item => item.platform === platform)).map(platform => <button type="button" className={SECONDARY + " capitalize"} key={platform} onClick={() => { setDraft(prev => ({ ...prev, socials: [...prev.socials, { platform, label: platform, href: "", active: true }] })); edited(); }}><Plus size={16} aria-hidden="true" />{platform}</button>)}</div>
            </Card>
          </section>

          <section id="contact-panel-contact_page" role="tabpanel" aria-labelledby="contact-tab-contact_page" hidden={panel !== "contact_page"}>
            <Card className="space-y-5 p-4 sm:p-6">
              <div><h3 className="font-semibold text-slate-900 dark:text-white">Konten Halaman</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Mengubah Indonesia tidak otomatis menerjemahkan English atau 中文. Simpan masing-masing bahasa; locale lain tetap dipertahankan.</p></div>
              <div role="tablist" aria-label="Bahasa konten" className="flex gap-2 overflow-x-auto">{CONTACT_LOCALES.map((language, index) => <button key={language} ref={node => { localeTabs.current[index] = node; }} type="button" role="tab" id={"contact-locale-" + language} aria-selected={locale === language} aria-controls={"contact-editor-" + language} tabIndex={locale === language ? 0 : -1} onClick={() => { setLocale(language); edited(); }} onKeyDown={event => tabKey(event, index, CONTACT_LOCALES.length, next => { setLocale(CONTACT_LOCALES[next]); edited(); localeTabs.current[next]?.focus(); })} className={SECONDARY + (locale === language ? " border-[#0EA5A0] bg-teal-50 dark:bg-teal-950/40" : "")}>{LOCALES[language]}</button>)}</div>
              {CONTACT_LOCALES.map(language => <div key={language} id={"contact-editor-" + language} role="tabpanel" aria-labelledby={"contact-locale-" + language} hidden={locale !== language} className="space-y-5">
                {CONTACT_EDITORIAL_FIELDS.map(([key, label]) => <div key={key} className={language === "id" ? "" : "grid gap-3 md:grid-cols-2"}>
                  {language !== "id" && <div className="rounded-lg bg-slate-50 p-3 text-sm dark:bg-slate-800"><p className={labelClass}>Indonesia · acuan</p><p className="whitespace-pre-wrap break-words text-slate-700 dark:text-slate-200">{draft.contact_page.id[key] || "—"}</p></div>}
                  <Field name={"contact_page." + language + "." + key} label={label + " · " + LOCALES[language]} value={draft.contact_page[language][key]} multiline={key.endsWith("description")} onChange={value => { setDraft(prev => ({ ...prev, contact_page: { ...prev.contact_page, [language]: { ...prev.contact_page[language], [key]: value } } })); edited(); }} error={language === locale ? errorFor(key) : undefined} hint={language !== "id" ? "Kosong berarti menggunakan teks bawaan untuk bahasa yang dipilih." : undefined} />
                </div>)}
              </div>)}
            </Card>
          </section>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <div><p className="text-xs font-medium text-slate-600 dark:text-slate-300">Dokumen: {panel}{panel === "contact_page" ? " / " + locale : ""}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300">Versi data: {versions[panel] ? new Date(versions[panel]!).toLocaleString("id-ID", { timeZone: "Asia/Jakarta" }) : "Belum pernah disimpan"}</p><p className="mt-1 text-xs text-slate-600 dark:text-slate-300" aria-live="polite">{isConflictLocked ? "Konflik versi — muat ulang sebelum menyimpan" : busy ? "Menyimpan…" : dirty ? "Belum disimpan" : "Tidak ada perubahan pada dokumen ini"}</p></div>
            <div className="flex flex-wrap gap-2"><button type="button" className={SECONDARY} onClick={() => { if (!anyDirty || window.confirm("Muat ulang akan membuang semua draft yang belum disimpan. Lanjutkan?")) window.location.reload(); }}>Muat ulang data</button><button type="submit" disabled={busy || isConflictLocked || !dirty || !validation.success} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-[#0B1F3A] px-4 py-2.5 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-[#0EA5A0] dark:text-[#0B1F3A]">{busy ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Save size={16} aria-hidden="true" />}Simpan {panel === "contact_page" ? "Konten " + LOCALES[locale] : activeLabel}</button></div>
          </div>
        </fieldset>
      </div>
      <aside aria-label="Pratinjau lokal" className="min-w-0 xl:sticky xl:top-5">
        <Card className="space-y-4 p-4 sm:p-5">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900 dark:text-white"><Eye size={18} aria-hidden="true" />Pratinjau</h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">Pratinjau lokal saja. Tidak mengirim pesan, tidak membuka WhatsApp, dan tidak menyimpan data.</p>
          {panel === "contact" && (contactPreview.success ? <div className="space-y-2 break-words text-sm text-slate-800 dark:text-slate-100"><p className="whitespace-pre-wrap">{contactPreview.data.address}</p><p>{contactPreview.data.email}</p>{contactPreview.data.secondaryEmail && <p>{contactPreview.data.secondaryEmail}</p>}{contactPreview.data.phone && <p>{contactPreview.data.phone}</p>}{contactPreview.data.operatingHours && <p>{contactPreview.data.operatingHours}</p>}</div> : <p className="text-sm text-slate-600 dark:text-slate-300">Lengkapi data yang valid untuk melihat pratinjau.</p>)}
          {panel === "whatsapp" && (waPreview.success ? <div className="space-y-3">{orderedCompanyContacts(waPreview.data).filter(item => item.active && item.number).length === 0 && <p className="text-sm text-slate-600 dark:text-slate-300">Tidak ada kontak aktif pada pengaturan baru.</p>}{orderedCompanyContacts(waPreview.data).filter(item => item.active && item.number).map(item => <div key={item.id} className="rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-700"><p className="font-semibold text-slate-900 dark:text-white">{item.label}</p>{item.division && <p className="text-xs text-slate-600 dark:text-slate-300">{item.division}</p>}<p className="mt-1 break-all text-slate-600 dark:text-slate-300">+{item.number}</p></div>)}</div> : <p className="text-sm text-slate-600 dark:text-slate-300">Perbaiki nomor dan isian kontak terlebih dahulu.</p>)}
          {panel === "socials" && <div className="space-y-2 text-sm text-slate-700 dark:text-slate-200">{socialPreview.success ? socialPreview.data.filter(item => item.active).map(item => <div className="break-all" key={item.platform}><p className="font-semibold">{item.label}</p><p className="text-xs">{item.href}</p></div>) : <p>Perbaiki URL sebelum melihat pratinjau.</p>}</div>}
          {panel === "contact_page" && <div className="space-y-3 break-words text-sm text-slate-700 dark:text-slate-200"><Badge tone="slate">{LOCALES[locale]}</Badge><h4 className="font-semibold">{draft.contact_page[locale]["hero.title"] || draft.contact_page.id["hero.title"]}</h4><p className="whitespace-pre-wrap">{draft.contact_page[locale]["hero.description"] || draft.contact_page.id["hero.description"]}</p><p className="font-semibold">{draft.contact_page[locale]["cta.title"] || draft.contact_page.id["cta.title"]}</p></div>}
        </Card>
      </aside>
    </form>
  </div>;
}
