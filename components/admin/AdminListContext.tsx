"use client";

import { createContext, useContext, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { ADMIN_LISTS, LIST_STATUSES, adminListHref, parseAdminListQuery, type AdminListKind, type AdminListPageMeta } from "@/lib/admin-list";
import { PRODUCT_EMPTY_STATES } from "@/lib/product-lifecycle";
import { Card, EmptyState, buttonClass, inputClass, labelClass } from "./ui";

const Context = createContext<(AdminListPageMeta & { onPageChange: (page: number) => void; detailHref: (id: string) => string }) | null>(null);
export const useAdminList = () => useContext(Context);
export default function AdminListContext({ kind, meta, children }: { kind: AdminListKind; meta: AdminListPageMeta; children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const spec = ADMIN_LISTS[kind];
  const href = adminListHref(kind, meta);
  const contentFiltered = Boolean(meta.q || meta.brand || meta.status !== "all" || meta.category !== "all" || meta.role !== "all");
  const filtered = contentFiltered || meta.lifecycle !== "current";
  const lifecycleEmpty =
    (kind === "products" || kind === "components") && !contentFiltered
      ? PRODUCT_EMPTY_STATES[kind][meta.lifecycle]
      : null;
  const navigate = (target: string) => startTransition(() => router.push(target, { scroll: false }));
  return (
    <Context.Provider value={{ ...meta, onPageChange: (page) => navigate(adminListHref(kind, { ...meta, page })), detailHref: (id) => `${kind === "stock" ? ADMIN_LISTS.components.path : spec.path}/${encodeURIComponent(id)}?returnTo=${encodeURIComponent(href)}` }}>
      <div className="min-w-0 space-y-4" aria-busy={pending}>
        <Card className="p-4">
          <form
            key={href}
            method="get"
            action={spec.path}
            className="flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              const values = Object.fromEntries(new FormData(event.currentTarget).entries()) as Record<string, string>;
              navigate(adminListHref(kind, parseAdminListQuery(kind, { ...values, page: "1" })));
            }}
          >
            <fieldset disabled={pending} className="contents">
              <div className="min-w-0 flex-1 basis-56">
                <label htmlFor={`${kind}-search`} className={labelClass}>Pencarian</label>
                <input id={`${kind}-search`} name="q" type="search" maxLength={120} defaultValue={meta.q} placeholder={spec.search} className={inputClass} />
              </div>
              {"status" in spec && (
                <div>
                  <label htmlFor={`${kind}-status`} className={labelClass}>Status</label>
                  <select id={`${kind}-status`} name="status" defaultValue={meta.status} className={inputClass}>
                    <option value="all">Semua status</option>
                    {LIST_STATUSES[spec.status].map(([value, label]) => (
                      <option key={value} value={value}>{label}</option>
                    ))}
                  </select>
                </div>
              )}
              {"brand" in spec && (
                <div className="min-w-0 basis-44">
                  <label htmlFor={`${kind}-brand`} className={labelClass}>Merek (nama persis)</label>
                  <input id={`${kind}-brand`} name="brand" maxLength={120} defaultValue={meta.brand} className={inputClass} />
                </div>
              )}
              {"lifecycle" in spec && (
                <div>
                  <label htmlFor={`${kind}-lifecycle`} className={labelClass}>Kelompok data</label>
                  <select id={`${kind}-lifecycle`} name="lifecycle" defaultValue={meta.lifecycle} className={inputClass}>
                    <option value="current">Belum diarsipkan</option>
                    <option value="archived">Diarsipkan</option>
                    {meta.canViewTrash && <option value="trashed">Sampah</option>}
                  </select>
                </div>
              )}
              {"role" in spec && (
                <div>
                  <label htmlFor={`${kind}-role`} className={labelClass}>Peran</label>
                  <select id={`${kind}-role`} name="role" defaultValue={meta.role} className={inputClass}>
                    <option value="all">Semua peran CMS</option>
                    <option value="super_admin">Super Admin</option>
                    <option value="admin">Admin AKA</option>
                    <option value="staff">Staff AKA</option>
                    <option value="editor">Editor AKA</option>
                  </select>
                </div>
              )}
              {"category" in spec && (
                <div>
                  <label htmlFor={`${kind}-category`} className={labelClass}>Kategori pesan</label>
                  <select id={`${kind}-category`} name="category" defaultValue={meta.category} className={inputClass}>
                    <option value="all">Semua kategori</option>
                    <option value="general">Umum</option>
                    <option value="custom_request">Permintaan kustom</option>
                  </select>
                </div>
              )}
              <div>
                <label htmlFor={`${kind}-size`} className={labelClass}>Baris</label>
                <select id={`${kind}-size`} name="pageSize" defaultValue={meta.pageSize} className={inputClass}>
                  {[8, 25, 50].map((size) => (
                    <option key={size} value={size}>{size}</option>
                  ))}
                </select>
              </div>
              <button type="submit" disabled={pending} className={buttonClass()}>
                <Search size={16} aria-hidden="true" />
                Terapkan
              </button>
              <Link
                href={adminListHref(kind, { ...meta, q: "", brand: "", status: "all", category: "all", role: "all", page: 1 })}
                className={buttonClass("secondary")}
              >
                Reset filter
              </Link>
            </fieldset>
          </form>
        </Card>
        <p role="status" aria-live="polite" className="text-sm text-slate-600 dark:text-slate-300">
          {pending ? "Memuat hasil…" : `${meta.total} ${spec.noun}${filtered ? " sesuai filter" : " tersedia"}. Halaman ${meta.page}.`}
        </p>
        {kind === "audit" && (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pencarian mencakup seluruh riwayat yang boleh dibaca akun ini. Hanya halaman yang dipilih dimuat; tidak dibatasi 500 aktivitas terbaru.
          </p>
        )}
        {meta.total === 0 && (
          <EmptyState
            icon={<Search size={24} />}
            title={lifecycleEmpty?.title ?? (filtered ? "Tidak ada hasil yang cocok" : "Belum ada data pada daftar ini")}
            description={lifecycleEmpty?.description ?? (filtered ? "Ubah kata kunci atau reset filter untuk melihat daftar yang lebih luas." : "Data akan ditampilkan setelah tersedia. Pengambilan data berhasil.")}
          />
        )}
        {children}
      </div>
    </Context.Provider>
  );
}
