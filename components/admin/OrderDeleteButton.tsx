"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive } from "lucide-react";
import { deleteOrder } from "@/lib/actions/store";
import { useToast } from "@/components/admin/Toast";
import ConfirmDialog from "@/components/admin/ConfirmDialog";
import { buttonClass } from "./ui";

export default function OrderDeleteButton({
  orderId,
  orderCode,
  disabled = false,
}: {
  orderId: string;
  orderCode: string;
  disabled?: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      const result = await deleteOrder(orderId);
      toast(result.success ? "success" : "error", result.message);
      setOpen(false);
      if (result.success) {
        router.push("/admin/orders");
        router.refresh();
      }
    } finally { setBusy(false); }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        disabled={disabled}
        title={disabled ? "Selesaikan rekonsiliasi pembayaran sebelum mengarsipkan pesanan." : undefined}
        className={buttonClass("secondary")}
      >
        <Archive size={15} aria-hidden="true" />
        Arsipkan Pesanan
      </button>
      {open && (
        <ConfirmDialog
          title={`Arsipkan pesanan ${orderCode}?`}
          description="Pesanan disembunyikan dari daftar aktif. Data pesanan dan item tetap disimpan. Ketentuan rekonsiliasi pembayaran tetap berlaku."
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
