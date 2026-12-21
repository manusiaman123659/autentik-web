"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { getAdminUser } from "@/lib/admin";
import { createClient } from "@/utils/supabase/server";
import { recordAudit } from "@/lib/audit";
import { companySettingsSaveSchema } from "@/lib/validations/companyContactSchema";
import { mergeCompanySetting } from "@/lib/company-contact";
import type { ActionResult } from "@/lib/actions/products";

export async function saveCompanyContactSettings(
  input: unknown,
): Promise<ActionResult & { updatedAt?: string; conflict?: boolean; code?: string }> {
  const admin = await getAdminUser("content");
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };
  const parsed = companySettingsSaveSchema.safeParse(input);
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const field = issue.path[0] === "data" ? issue.path.slice(1).join(".") : issue.path.join(".");
      if (!errors[field]) errors[field] = issue.message;
    }
    return { success: false, message: "Periksa kembali isian pengaturan.", errors };
  }
  const conflict = {
    success: false,
    conflict: true,
    code: "P0409",
    message: "Data telah berubah. Draft Anda tetap tersedia. Muat ulang data sebelum menyimpan kembali.",
  };
  try {
    const supabase = createClient(await cookies());
    if (parsed.data.key === "whatsapp") {
      const result = await supabase.rpc("save_company_whatsapp_contacts_v2", {
        p_contract_version: parsed.data.contractVersion,
        p_expected_updated_at: parsed.data.expectedUpdatedAt,
        p_changes: parsed.data.data as never,
      });
      if (result.error?.code === "P0409" || result.error?.code === "40001") return conflict;
      if (result.error?.code === "42501") return { success: false, message: "Anda tidak memiliki izin untuk mengubah kontak privat." };
      if (result.error?.code === "22023") return { success: false, message: "Periksa data kontak. Nomor nonaktif/arsip tidak boleh masih dipublikasikan kontak aktif lain; kontak sistem dan arsip tidak dapat dihapus/diaktifkan otomatis." };
      if (result.error) {
        console.error("[companyContact] save_company_whatsapp_contacts_v2 error:", result.error.code, result.error.message);
        return { success: false, message: "Penyimpanan belum dapat dikonfirmasi. Draft tetap tersedia; muat ulang data privat untuk memeriksa status. Tidak ada fallback writer lama." };
      }
      const saved = result.data as { updatedAt?: unknown; contractVersion?: unknown } | null;
      if (!saved || typeof saved.updatedAt !== "string" || saved.contractVersion !== 2) return { success: false, message: "Respons versi privat belum dapat dikonfirmasi. Muat ulang tanpa mengulangi perubahan secara otomatis." };
      try { revalidatePath("/admin/kontak"); revalidatePath("/", "layout"); } catch { return { success: true, updatedAt: saved.updatedAt, message: "Kontak tersimpan atomik. Muat ulang CMS untuk menyegarkan tampilan." }; }
      return { success: true, updatedAt: saved.updatedAt, message: "Kontak tersimpan atomik. Hanya kontak aktif yang disetujui masuk proyeksi publik; tampilan situs mengikuti kesiapan database dan deployment. Nonaktif dan arsip tetap privat." };
    }
    const { data, error: readError } = await supabase.from("site_settings")
      .select("key,value,updated_at").eq("key", parsed.data.key).maybeSingle();
    if (readError) return { success: false, message: "Pengaturan belum dapat dibaca. Tidak ada perubahan yang disimpan." };
    const existing = data as { key: string; value: unknown; updated_at: string } | null;
    const expected = parsed.data.expectedUpdatedAt;
    if ((existing && existing.updated_at !== expected) || (!existing && expected !== null)) return conflict;
    if (!existing && parsed.data.key !== "contact_page") return { success: false, message: "Pengaturan dasar belum tersedia atau akses RLS belum diaktifkan. Minta operator meninjau migration 0071." };
    const value = mergeCompanySetting(existing?.value ?? null, parsed.data);
    // Advance even if the database's previous timestamp is ahead of this server's clock.
    const updatedAt = new Date(Math.max(Date.now(), expected ? Date.parse(expected) + 1 : 0)).toISOString();
    const payload = { value: value as never, updated_by: admin.id, updated_at: updatedAt };
    // Other settings remain single-document CAS; WhatsApp uses only the fenced v2 RPC above.
    const result = existing
      ? await supabase.from("site_settings").update(payload).eq("key", parsed.data.key)
        .eq("updated_at", expected!).select("updated_at").maybeSingle()
      : await supabase.from("site_settings").insert({ key: parsed.data.key, ...payload })
        .select("updated_at").maybeSingle();
    if (result.error?.code === "23505") return conflict;
    if (result.error) return { success: false, message: "Pengaturan gagal disimpan. Periksa izin akses dan coba lagi; draft Anda tetap tersedia." };
    if (!result.data) return conflict;
    const saved = result.data as { updated_at: string };
    await recordAudit("site_settings.updated", "site_settings", parsed.data.key, {
      fields: Object.keys(parsed.data.data), ...(parsed.data.key === "contact_page" ? { locale: parsed.data.locale } : {}),
    });
    revalidatePath("/admin/kontak");
    revalidatePath("/", "layout");
    return { success: true, message: "Dokumen pengaturan berhasil disimpan. Tampilan publik mengikuti kesiapan database dan deployment.", updatedAt: saved.updated_at };
  } catch {
    return { success: false, message: "Pengaturan belum dapat diproses. Draft Anda tetap tersedia; muat ulang untuk memeriksa versi tersimpan." };
  }
}
