"use client";

import { useState } from "react";
import Link from "next/link";
import type { ProductRow } from "@/lib/admin-data";
import { Badge, TableShell, Th, Td } from "@/components/admin/ui";
import StockEditor from "@/components/admin/StockEditor";
import PaginationBar from "@/components/admin/PaginationBar";
import { useAdminList } from "./AdminListContext";

const ITEMS_PER_PAGE = 8;

export default function StockListClient({ products }: { products: (ProductRow & { variant_count?: number; active_variant_count?: number })[] }) {
  const server = useAdminList();
  const [page, setPage] = useState(1);

  const categories = Array.from(new Set(products.map((p) => p.category))).sort();

  const totalPages = Math.max(1, Math.ceil(products.length / ITEMS_PER_PAGE));
  const safePage = Math.min(page, totalPages);
  const startIndex = (safePage - 1) * ITEMS_PER_PAGE;
  const pageItems = server ? products : products.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  return (
    <div className="space-y-4">
      <p className="text-xs text-slate-600 dark:text-slate-300">Jumlah varian berasal dari product_variants yang belum diarsipkan. Kolom stok tetap stok dasar produk; stok per varian dikelola di Edit Komponen, bukan dijumlahkan otomatis.</p>
      {!server && <div className="flex flex-wrap gap-2 mb-4">
        {categories.map((c) => (
          <Badge key={c} label={c} className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" />
        ))}
      </div>}

      <TableShell scrollLabel="Daftar stok komponen">
        <thead>
          <tr>
            <Th>Komponen</Th>
            <Th>Kategori</Th>
            <Th>Varian</Th>
            <Th className="text-center">Stok</Th>
            <Th className="text-center">Batas Menipis</Th>
          </tr>
        </thead>
        <tbody>
          {pageItems.map((p) => {
            const stock = p.stock ?? 0;
            const low = p.low_stock_threshold ?? 5;
            const variantCount = p.variant_count;
            return (
              <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                <Td>
                  <Link
                    href={server?.detailHref(p.id) ?? `/admin/sparepart/${p.id}`}
                    className="font-semibold text-slate-900 dark:text-white hover:text-[#0EA5A0] transition-colors block truncate max-w-[260px]"
                  >
                    {p.name}
                  </Link>
                  <span className="text-xs text-slate-400">{p.sku ?? "tanpa SKU"}</span>
                </Td>
                <Td>
                  <Badge label={p.category} className="bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300" />
                </Td>
                <Td>
                  {variantCount !== undefined ? (
                    <span className="text-xs text-slate-600 dark:text-slate-300">{variantCount} varian{p.active_variant_count !== undefined ? ` · ${p.active_variant_count} aktif` : ""}</span>
                  ) : (
                    <span className="text-xs text-slate-500">Varian belum dimuat</span>
                  )}
                </Td>
                <Td className="text-center">
                  <StockEditor productId={p.id} initial={stock} />
                </Td>
                <Td className="text-center">
                  <Badge tone={stock <= low ? "red" : "green"}>{low} pcs</Badge>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </TableShell>

      <PaginationBar
        totalItems={server?.total ?? products.length}
        itemsPerPage={server?.pageSize ?? ITEMS_PER_PAGE}
        page={server?.page ?? safePage}
        onPageChange={server?.onPageChange ?? setPage}
        noun="komponen"
      />
    </div>
  );
}
