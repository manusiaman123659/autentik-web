"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive } from "lucide-react";
import { deleteProduct } from "@/lib/actions/products";
import { useToast } from "@/components/admin/Toast";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { buttonClass } from "./ui";

export default function DeleteProductButton({
  id,
  name,
  redirectTo,
}: {
  id: string;
  name?: string;
  redirectTo?: string;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      const result = await deleteProduct(id);
      toast(result.success ? "success" : "error", result.message);
      setOpen(false);
      if (result.success) {
        if (redirectTo) router.push(redirectTo);
        router.refresh();
      }
    } finally { setBusy(false); }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Arsipkan Produk${name ? ` ${name}` : ""}`}
        className={buttonClass("secondary", "sm")}
      >
        <Archive size={13} aria-hidden="true" />
        Arsipkan Produk
      </button>
      {open && (
        <ConfirmDialog
          title={`Arsipkan ${name ? `"${name}"` : "produk ini"}?`}
          description="Produk akan diarsipkan dan tidak lagi tampil di halaman publik."
          confirmLabel="Arsipkan"
          tone="primary"
          onConfirm={handleConfirm}
          onCancel={() => setOpen(false)}
          busy={busy}
        />
      )}
    </>
  );
}
