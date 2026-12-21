"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import ProductForm from "./ProductForm";
import ProductTranslationEditor, { type TranslationOperation } from "./ProductTranslationEditor";
import ConfirmDialog from "./ConfirmDialog";
import { useToast } from "./Toast";
import { reloadProductTranslationEditor } from "@/lib/actions/productTranslationEditor";
import { saveProductTranslation, unpublishProductTranslation, deleteProductTranslation } from "@/lib/actions/productTranslations";
import { generateProductTranslationDraft } from "@/lib/actions/productTranslationGeneration";
import { machineGeneratedUntouched } from "@/lib/product-translation-generation";
import { acceptLocaleRefresh, applyGeneratedCandidate, blockLocaleDraft, buildSaveInput, createLocaleDraft, hasDirtyTranslations, isLocaleDirty, localeStatus, parseEditorSnapshot, rebuildLocaleBlock, type LocaleBuffers, type LocaleDraft, type ProductTranslationEditorSnapshot } from "@/lib/product-translation-editor";
import type { ProductTranslationLocale } from "@/lib/product-translation-types";
import { useDraftRecovery } from "./useDraftRecovery";
import { useAdminDraftStore } from "./DraftRecoveryProvider";
import { AdminDraftBoundary } from "./useAdminCreateIdentity";
import { buildCreateHref, isCreateInstanceSwitch, isEditorIdentityChange, type CreateKind, type DraftNavigationIntent } from "@/lib/admin-create-identity";

const TABS = [{ key: "source", label: "Konten Utama" }, { key: "en", label: "English" }, { key: "zh-CN", label: "简体中文" }] as const;
type Tab = typeof TABS[number]["key"];
type GenerationState = { pending: boolean; message: string; error: boolean };
const idleGeneration: GenerationState = { pending: false, message: "", error: false };
type HistoryNavigation = {
  addEventListener: (name: string, listener: (event: Event) => void) => void;
  removeEventListener: (name: string, listener: (event: Event) => void) => void;
  traverseTo: (key: string) => { finished: Promise<unknown> };
};
function buffersFrom(snapshot: ProductTranslationEditorSnapshot): LocaleBuffers {
  return { en: createLocaleDraft(snapshot, "en"), "zh-CN": createLocaleDraft(snapshot, "zh-CN") };
}

type ProductEditorProps = ComponentProps<typeof ProductForm> & {
  initialSnapshot?: ProductTranslationEditorSnapshot | null; translationError?: string;
};

function useLocaleDraftRecovery(locale: ProductTranslationLocale, draft: LocaleDraft | null, productId: string | undefined, working: boolean, apply: (draft: LocaleDraft, mode: "editable" | "review" | "reset") => void) {
  const baseline: LocaleDraft | null = draft ? { source: draft.source, row: draft.row, locale, content: JSON.parse(draft.baseline), baseline: draft.baseline, reviewedRevision: draft.initialReviewedRevision, initialReviewedRevision: draft.initialReviewedRevision, blocked: false, message: "" } : null;
  return useDraftRecovery({ enabled: Boolean(draft && productId), identity: { kind: "translation", recordId: productId ?? null, locale },
    value: draft, baseline, dirty: Boolean(draft && isLocaleDirty(draft)), safety: working || draft?.blocked ? "unknown" : "dirty",
    normalizeSource: source => createLocaleDraft(parseEditorSnapshot(source.record, source.children.product_translations ?? []), locale),
    apply: (value, mode) => { if (value) apply(value, mode); },
  });
}

export default function ProductEditor(props: ProductEditorProps) {
  return <AdminDraftBoundary kind={props.productType === "sparepart" ? "product-component" : "product-b2b"} recordId={props.initial?.id}>{identity => <ProductEditorFields {...props} createInstanceId={identity.instanceId} />}</AdminDraftBoundary>;
}

function ProductEditorFields({ initialSnapshot = null, translationError = "", ...productProps }: ProductEditorProps) {
  const router = useRouter(); const { toast } = useToast();
  const draftStore = useAdminDraftStore();
  const [tab, setTab] = useState<Tab>("source");
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [buffers, setBuffers] = useState<LocaleBuffers | null>(() => initialSnapshot ? buffersFrom(initialSnapshot) : null);
  const [loadError, setLoadError] = useState(translationError);
  const [busy, setBusy] = useState<ProductTranslationLocale | "load" | null>(null);
  const busyRef = useRef<typeof busy>(null);
  const operationRef = useRef<symbol | null>(null);
  const sourceDiscard = useRef<(() => boolean) | null>(null);
  const registerSourceDiscard = useCallback((discard: (() => boolean) | null) => { sourceDiscard.current = discard; }, []);
  const [sourceSaving, setSourceSaving] = useState(false);
  const [sourceDirty, setSourceDirty] = useState(false);
  const [sourceWorking, setSourceWorking] = useState(false);
  const sourceDirtyRef = useRef(false), sourceWorkingRef = useRef(false);
  const notifySourceDirty = useCallback((value: boolean) => { sourceDirtyRef.current = value; setSourceDirty(value); }, []);
  const notifySourceWorking = useCallback((value: boolean) => { sourceWorkingRef.current = value; setSourceWorking(value); }, []);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const [confirmationIntent, setConfirmationIntent] = useState<DraftNavigationIntent>("discard");
  const confirmationRef = useRef<((approved: boolean) => void) | null>(null);
  const tabsRef = useRef<HTMLDivElement>(null);
  const approvedTraversal = useRef(false);
  const productId = productProps.initial?.id;
  const [generation, setGeneration] = useState<Record<ProductTranslationLocale, GenerationState>>({ en: idleGeneration, "zh-CN": idleGeneration });
  const generationRef = useRef<Record<ProductTranslationLocale, symbol | null>>({ en: null, "zh-CN": null });
  const epochs = useRef({ en: 0, "zh-CN": 0 });
  const latest = useRef({ buffers, snapshot, productId });
  const mounted = useRef(true);
  useLayoutEffect(() => { latest.current = { buffers, snapshot, productId }; }, [buffers, snapshot, productId]);
  const generationBusy = useCallback(() => generationRef.current.en !== null || generationRef.current["zh-CN"] !== null, []);
  const generationState = useCallback((locale: ProductTranslationLocale, change: Partial<GenerationState>) => {
    if (mounted.current) setGeneration(current => ({ ...current, [locale]: { ...current[locale], ...change } }));
  }, []);
  const applyRecoveredLocale = useCallback((locale: ProductTranslationLocale, draft: LocaleDraft, mode: "editable" | "review" | "reset") => {
    operationRef.current = null; busyRef.current = null; setBusy(null);
    epochs.current[locale]++; generationRef.current[locale] = null; generationState(locale, idleGeneration);
    setBuffers(current => current ? { ...current, [locale]: draft } : null);
    if (mode !== "review") setSnapshot(current => current ? { source: draft.source, rows: [...current.rows.filter(row => row.locale !== locale), ...(draft.row ? [draft.row] : [])] } : null);
  }, [generationState]);
  const enRecovery = useLocaleDraftRecovery("en", buffers?.en ?? null, productId, busy === "en" || generation.en.pending, (draft, mode) => applyRecoveredLocale("en", draft, mode));
  const zhRecovery = useLocaleDraftRecovery("zh-CN", buffers?.["zh-CN"] ?? null, productId, busy === "zh-CN" || generation["zh-CN"].pending, (draft, mode) => applyRecoveredLocale("zh-CN", draft, mode));
  const localeRecovery = { en: enRecovery, "zh-CN": zhRecovery };
  const translationDirty = Boolean((buffers && hasDirtyTranslations(buffers)) || enRecovery.candidate || zhRecovery.candidate);
  const dirty = translationDirty || sourceDirty;
  const recoveryRef = useRef(localeRecovery);
  useLayoutEffect(() => { recoveryRef.current = { en: enRecovery, "zh-CN": zhRecovery }; });
  const discardLocales = useCallback(() => { recoveryRef.current.en.accept(); recoveryRef.current["zh-CN"].accept(); }, []);
  const refreshRecoveredSource = useCallback((record: NonNullable<ProductEditorProps["initial"]>) => {
    const current = latest.current.snapshot;
    if (!current || current.source.id !== record.id) return;
    try {
      const fresh = parseEditorSnapshot(record as unknown as Record<string, unknown>, current.rows);
      setSnapshot(fresh);
      setBuffers(buffers => buffers ? {
        en: isLocaleDirty(buffers.en) || recoveryRef.current.en.candidate ? buffers.en : createLocaleDraft(fresh, "en"),
        "zh-CN": isLocaleDirty(buffers["zh-CN"]) || recoveryRef.current["zh-CN"].candidate ? buffers["zh-CN"] : createLocaleDraft(fresh, "zh-CN"),
      } : null);
    } catch { setLoadError("Sumber terjemahan perlu dimuat ulang sebelum menyimpan."); }
  }, []);

  const confirm = useCallback((description: string, intent: DraftNavigationIntent = "discard"): Promise<boolean> => {
    if (confirmationRef.current) return Promise.resolve(false);
    return new Promise(resolve => { confirmationRef.current = resolve; setConfirmationIntent(intent); setConfirmation(description); });
  }, []);
  const finishConfirmation = (approved: boolean) => {
    const resolve = confirmationRef.current; confirmationRef.current = null; setConfirmation(null); resolve?.(approved);
  };
  const beforeNavigate = useCallback(async (intent: DraftNavigationIntent = "discard") => {
    if (busyRef.current || generationBusy() || sourceWorkingRef.current) { toast("info", "Selesaikan penyimpanan/unggahan atau tutup panel hotspot sebelum meninggalkan editor."); return false; }
    if (!(dirty || sourceDirtyRef.current)) return true;
    if (!await confirm(intent === "new-instance" ? "Buka formulir baru? Draf saat ini tetap tersedia sementara selama sesi ini." : intent === "switch-instance" ? "Buka formulir lain? Draf saat ini tetap tersedia sementara selama sesi ini." : "Perubahan Konten Utama atau English/简体中文 belum disimpan. Navigasi akan meninggalkan draft tersebut. Lanjutkan?", intent)) return false;
    if (intent !== "discard") return true;
    if (sourceDiscard.current && !sourceDiscard.current()) return false;
    discardLocales(); return true;
  }, [confirm, dirty, toast, generationBusy, discardLocales]);
  const beforeSourceSave = useCallback(async () => {
    if (busyRef.current || generationBusy()) { toast("info", "Tunggu hingga pemuatan atau pembuatan draf AI selesai."); return false; }
    return !translationDirty || await confirm("Perubahan English/简体中文 belum disimpan. Simpan Konten Utama tidak menyimpan terjemahan dan dapat meninggalkan draft tersebut. Lanjutkan?");
  }, [confirm, translationDirty, toast, generationBusy]);

  useEffect(() => {
    const unload = (event: BeforeUnloadEvent) => { if (dirty || sourceDirtyRef.current || sourceWorkingRef.current || busyRef.current || generationBusy()) { event.preventDefault(); event.returnValue = ""; } };
    const navigate = (event: MouseEvent) => {
      if ((!dirty && !sourceDirtyRef.current && !sourceWorkingRef.current && !busyRef.current && !generationBusy()) || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const destination = new URL(link.href, location.href);
      if (destination.origin !== location.origin || !isEditorIdentityChange(new URL(location.href), destination)) return;
      event.preventDefault(); event.stopPropagation();
      const createKind = link.getAttribute("data-admin-create-kind") as CreateKind | null;
      void beforeNavigate(createKind ? "new-instance" : "discard").then(approved => {
        if (!approved) return;
        try { router.push(createKind ? buildCreateHref(destination.pathname + destination.search + destination.hash, createKind, crypto.randomUUID()) : destination.pathname + destination.search + destination.hash); }
        catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
      });
    };
    const historyNavigation = (window as Window & { navigation?: HistoryNavigation }).navigation;
    const traverse = (event: Event) => {
      const change = event as Event & { navigationType: string; destination: { key: string; url: string } };
      if (change.navigationType !== "traverse" || !event.cancelable) return;
      if (approvedTraversal.current) { approvedTraversal.current = false; return; }
      if ((!dirty && !sourceDirtyRef.current && !sourceWorkingRef.current && !busyRef.current && !generationBusy()) || !isEditorIdentityChange(new URL(location.href), new URL(change.destination.url))) return;
      event.preventDefault();
      void beforeNavigate(isCreateInstanceSwitch(new URL(location.href), new URL(change.destination.url)) ? "switch-instance" : "discard").then(approved => {
        if (approved && historyNavigation) {
          approvedTraversal.current = true;
          void historyNavigation.traverseTo(change.destination.key).finished.catch(() => { approvedTraversal.current = false; });
        }
      });
    };
    window.addEventListener("beforeunload", unload); document.addEventListener("click", navigate, true);
    historyNavigation?.addEventListener("navigate", traverse);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", navigate, true); historyNavigation?.removeEventListener("navigate", traverse); };
  }, [beforeNavigate, dirty, router, generationBusy, sourceWorking, toast]);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; operationRef.current = null; busyRef.current = null; generationRef.current = { en: null, "zh-CN": null }; confirmationRef.current?.(false); }; }, []);

  const update = useCallback((locale: ProductTranslationLocale, change: Partial<LocaleDraft>) => {
    epochs.current[locale]++;
    setBuffers(current => current ? { ...current, [locale]: { ...current[locale], ...change } } : current);
  }, []);
  const reload = useCallback(async (locale?: ProductTranslationLocale) => {
    if (!productId || busyRef.current || sourceSaving || (locale ? generationRef.current[locale] !== null : generationBusy())) return;
    if (locale && buffers && (isLocaleDirty(buffers[locale]) || recoveryRef.current[locale].candidate) && !await confirm("Muat ulang akan mengganti perubahan lokal pada bahasa ini dengan data tersimpan. Perubahan bahasa lain tetap dipertahankan. Lanjutkan?")) return;
    busyRef.current = locale ?? "load"; setBusy(busyRef.current);
    const token = Symbol("reload"); operationRef.current = token;
    const owner = draftStore?.getSession();
    const currentOperation = () => operationRef.current === token && (!draftStore || draftStore.getSession() === owner);
    try {
      const result = await reloadProductTranslationEditor(productId);
      if (!currentOperation()) return;
      if (!result.success || !result.snapshot) { setLoadError(result.message); if (locale && buffers) update(locale, blockLocaleDraft(buffers[locale], result.message)); return; }
      const fresh = result.snapshot;
      if (locale) { epochs.current[locale]++; generationState(locale, idleGeneration); }
      else { epochs.current.en++; epochs.current["zh-CN"]++; setGeneration({ en: idleGeneration, "zh-CN": idleGeneration }); }
      latest.current.snapshot = fresh;
      setSnapshot(fresh); setLoadError("");
      setBuffers(current => locale && current ? acceptLocaleRefresh(current, locale, fresh) : buffersFrom(fresh));
      if (locale) recoveryRef.current[locale].accept(createLocaleDraft(fresh, locale));
    } catch { if (!currentOperation()) return; const message = "Data terjemahan belum dapat dimuat. Coba muat ulang data."; setLoadError(message); if (locale && buffers) update(locale, blockLocaleDraft(buffers[locale], message)); }
    finally { if (operationRef.current === token) { operationRef.current = null; busyRef.current = null; setBusy(null); } }
  }, [productId, sourceSaving, buffers, confirm, update, generationBusy, generationState, draftStore]);
  const operate = useCallback(async (locale: ProductTranslationLocale, operation: TranslationOperation) => {
    if (!buffers || !snapshot || busyRef.current || sourceSaving || generationRef.current[locale] !== null || recoveryRef.current[locale].blocked) return;
    const draft = buffers[locale];
    if ((operation === "draft" || operation === "published") && machineGeneratedUntouched(draft)) {
      toast("info", "Draf dibuat oleh AI. Tinjau dan edit hasil sebelum menyimpan atau menerbitkan."); return;
    }
    if (draft.blocked || ((operation === "draft" || operation === "published") && draft.source.translation_source_revision !== snapshot.source.translation_source_revision)) return;
    if ((operation === "delete" || (operation === "unpublish" && isLocaleDirty(draft))) && !await confirm(operation === "delete"
      ? "Hapus terjemahan bahasa ini? Perubahan lokal bahasa ini akan dibuang. Produk Indonesia dan bahasa lain tetap dipertahankan."
      : "Batalkan terbit pada versi tersimpan? Perubahan lokal bahasa ini akan dibuang. Pilih Batal lalu Simpan Draf jika ingin menyimpan perubahan tersebut.")) return;
    let input;
    if (operation === "draft" || operation === "published") {
      try { input = buildSaveInput(draft, operation); }
      catch (error) { update(locale, { message: error instanceof Error && !("issues" in error) ? error.message : "Periksa kelengkapan dan batas panjang bidang terjemahan." }); return; }
    } else if (!draft.row) return;
    busyRef.current = locale; setBusy(locale);
    const token = Symbol("translation"); operationRef.current = token;
    const owner = draftStore?.getSession();
    const currentOperation = () => operationRef.current === token && (!draftStore || draftStore.getSession() === owner);
    try {
      const result = input ? await saveProductTranslation(input) : await (operation === "delete" ? deleteProductTranslation : unpublishProductTranslation)({
        productId, locale, expectedTranslationVersion: draft.row!.version, expectedTranslationId: draft.row!.id,
      });
      if (!currentOperation()) return;
      if (!result.success) { update(locale, result.errors ? { message: result.message } : blockLocaleDraft(draft, result.message)); toast("error", result.message); return; }
      const fresh = await reloadProductTranslationEditor(productId);
      if (!currentOperation()) return;
      if (!fresh.success || !fresh.snapshot) { update(locale, blockLocaleDraft(draft, "Tersimpan, data terbaru belum dapat dimuat.")); return; }
      epochs.current[locale]++; generationState(locale, idleGeneration); latest.current.snapshot = fresh.snapshot;
      setSnapshot(fresh.snapshot); setBuffers(current => current ? acceptLocaleRefresh(current, locale, fresh.snapshot!) : current);
      recoveryRef.current[locale].accept(createLocaleDraft(fresh.snapshot, locale));
      setLoadError(""); toast("success", operation === "delete" ? "Terjemahan dihapus." : operation === "unpublish" ? "Publikasi terjemahan dibatalkan." : operation === "draft" ? "Draf terjemahan disimpan." : "Terjemahan diterbitkan.");
    } catch { if (!currentOperation()) return; update(locale, blockLocaleDraft(draft, "Penyimpanan belum dapat dikonfirmasi. Muat ulang data sebelum mencoba kembali.")); }
    finally { if (operationRef.current === token) { operationRef.current = null; busyRef.current = null; setBusy(null); } }
  }, [buffers, snapshot, sourceSaving, confirm, productId, update, toast, generationState, draftStore]);
  const generate = useCallback(async (locale: ProductTranslationLocale) => {
    if (!buffers || !snapshot || !productId || productProps.productType !== "b2b_system" || sourceSaving || busyRef.current || generationRef.current[locale] !== null || recoveryRef.current[locale].blocked) return;
    const anchor = buffers[locale]; const revision = anchor.source.translation_source_revision; const epoch = epochs.current[locale];
    if (anchor.blocked || anchor.source.id !== productId || snapshot.source.id !== productId || snapshot.source.translation_source_revision !== revision) return;
    const token = Symbol(locale); generationRef.current[locale] = token;
    const owner = draftStore?.getSession();
    const currentRequest = () => mounted.current && (!draftStore || draftStore.getSession() === owner) && generationRef.current[locale] === token && latest.current.productId === productId
      && epochs.current[locale] === epoch && latest.current.buffers?.[locale] === anchor && latest.current.snapshot?.source.translation_source_revision === revision;
    try {
      if ((anchor.row !== null || isLocaleDirty(anchor)) && !await confirm("Terjemahan pada bahasa ini akan diganti dengan hasil draf AI. Konten Indonesia dan bahasa lain tidak berubah. Lanjutkan?")) return;
      if (!currentRequest()) return;
      generationState(locale, { pending: true, message: "", error: false });
      const result = await generateProductTranslationDraft({ productId, locale, expectedSourceRevision: revision });
      if (!mounted.current || generationRef.current[locale] !== token) return;
      if (!currentRequest()) { generationState(locale, { error: true, message: "Sumber atau buffer berubah. Draf AI tidak diterapkan; muat ulang data jika diperlukan." }); return; }
      if (!result.success || !result.candidate) { generationState(locale, { error: true, message: result.message }); return; }
      const generated = applyGeneratedCandidate(anchor, result.candidate);
      setBuffers(current => current && current[locale] === anchor && epochs.current[locale] === epoch
        && latest.current.snapshot?.source.translation_source_revision === revision ? { ...current, [locale]: generated } : current);
      generationState(locale, { error: false, message: "Draf AI dimuat sebagai kandidat. Belum ada perubahan tersimpan." });
    } catch { generationState(locale, { error: true, message: "Draf AI belum dapat diterapkan. Perubahan lokal tetap dipertahankan." }); }
    finally { if (generationRef.current[locale] === token) { generationRef.current[locale] = null; generationState(locale, { pending: false }); } }
  }, [buffers, snapshot, productId, productProps.productType, sourceSaving, confirm, generationState, draftStore]);
  const englishOperation = (operation: TranslationOperation) => { void operate("en", operation); };
  const chineseOperation = (operation: TranslationOperation) => { void operate("zh-CN", operation); };
  const englishReload = () => { void reload("en"); };
  const chineseReload = () => { void reload("zh-CN"); };
  const englishChange = (change: Partial<LocaleDraft>) => update("en", change);
  const chineseChange = (change: Partial<LocaleDraft>) => update("zh-CN", change);
  const englishGenerate = () => { void generate("en"); };
  const chineseGenerate = () => { void generate("zh-CN"); };
  const rebuild = (locale: ProductTranslationLocale, block: "features" | "specs") => {
    if (!buffers) return;
    try { update(locale, rebuildLocaleBlock(buffers[locale], block)); }
    catch { update(locale, { message: "Struktur sumber tidak valid. Perbaiki Konten Utama." }); }
  };
  const englishRebuild = (block: "features" | "specs") => rebuild("en", block);
  const chineseRebuild = (block: "features" | "specs") => rebuild("zh-CN", block);

  return (
    <div data-product-editor className="space-y-5">
      <div ref={tabsRef} role="tablist" aria-label="Bahasa konten produk" className="flex gap-2 overflow-x-auto border-b border-slate-200 dark:border-slate-800" onKeyDown={event => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        const enabled = Array.from(tabsRef.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? []);
        const index = enabled.indexOf(document.activeElement as HTMLButtonElement);
        const next = event.key === "Home" ? 0 : event.key === "End" ? enabled.length - 1 : (index + (event.key === "ArrowRight" ? 1 : -1) + enabled.length) % enabled.length;
        event.preventDefault(); enabled[next]?.focus(); enabled[next]?.click();
      }}>
        {TABS.map(item => <button key={item.key} id={`product-tab-${item.key}`} role="tab" type="button" aria-selected={tab === item.key} aria-controls={`product-panel-${item.key}`} tabIndex={tab === item.key ? 0 : -1} disabled={sourceSaving || (item.key !== "source" && !buffers)} onClick={() => setTab(item.key)} className={`min-h-11 shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-[#0EA5A0] disabled:opacity-50 ${tab === item.key ? "border-[#0EA5A0] text-[#0C8C87] dark:text-teal-300" : "border-transparent text-slate-500 dark:text-slate-400"}`}>
          {item.label}{item.key !== "source" && buffers && <span className="ml-2 text-xs">· {buffers[item.key].source.translation_source_revision !== snapshot?.source.translation_source_revision ? "Perlu ditinjau ulang" : localeStatus(buffers[item.key])}{isLocaleDirty(buffers[item.key]) ? " *" : ""}</span>}
          {item.key !== "source" && productId && !buffers && <span className="ml-2 text-xs">· Data belum dapat dimuat</span>}
        </button>)}
      </div>
      {!productId && <p className="text-sm text-slate-500">Simpan produk terlebih dahulu sebelum menambahkan terjemahan.</p>}
      {loadError && <div role="alert" className="rounded-lg border border-red-300 p-4 text-sm text-red-700 dark:text-red-300">{loadError}{productId && <button type="button" disabled={busy !== null} className="ml-3 min-h-11 font-semibold underline" onClick={() => void reload(buffers ? tab === "source" ? "en" : tab : undefined)}>Muat ulang data</button>}</div>}
      <div id="product-panel-source" role="tabpanel" aria-labelledby="product-tab-source" hidden={tab !== "source"}>
        <ProductForm {...productProps} onBeforeNavigate={beforeSourceSave} onBeforeLeave={beforeNavigate} onSavingChange={setSourceSaving} onDirtyChange={notifySourceDirty} onActivityChange={notifySourceWorking} onRecoveryDiscard={registerSourceDiscard} onSourceSaved={discardLocales} onRecoverySource={refreshRecoveredSource} />
      </div>
      {buffers && snapshot && (["en", "zh-CN"] as const).map(locale => <div key={locale} id={`product-panel-${locale}`} role="tabpanel" aria-labelledby={`product-tab-${locale}`} hidden={tab !== locale}>
        {localeRecovery[locale].feedback}
        <ProductTranslationEditor draft={buffers[locale]} busy={busy === locale || sourceSaving || localeRecovery[locale].blocked} actionsBusy={busy !== null || sourceSaving || localeRecovery[locale].blocked} currentSourceRevision={snapshot.source.translation_source_revision} onChange={locale === "en" ? englishChange : chineseChange} onRebuild={locale === "en" ? englishRebuild : chineseRebuild} onOperation={locale === "en" ? englishOperation : chineseOperation} onReload={locale === "en" ? englishReload : chineseReload}
          onGenerate={productProps.productType === "b2b_system" ? locale === "en" ? englishGenerate : chineseGenerate : undefined} generating={generation[locale].pending} generationMessage={generation[locale].message} generationError={generation[locale].error} />
      </div>)}
      {confirmation && <div role="dialog" aria-modal="true" aria-label="Konfirmasi perubahan terjemahan" ref={node => { node?.querySelector<HTMLButtonElement>("button")?.focus(); }} onKeyDown={event => {
        if (event.key === "Escape") { event.preventDefault(); finishConfirmation(false); }
        if (event.key === "Tab") { const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button")); const index = buttons.indexOf(document.activeElement as HTMLButtonElement); event.preventDefault(); buttons[(index + (event.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus(); }
      }}><ConfirmDialog title="Konfirmasi perubahan" description={confirmation} confirmLabel={confirmationIntent === "new-instance" ? "Buka Form Baru" : confirmationIntent === "switch-instance" ? "Buka Formulir" : "Lanjutkan"} onConfirm={() => finishConfirmation(true)} onCancel={() => finishConfirmation(false)} /></div>}
    </div>
  );
}
