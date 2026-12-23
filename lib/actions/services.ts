"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import type { ZodError } from "zod";
import { requireContentManager as getAdminUser } from "@/lib/admin";
import { createClient } from "@/utils/supabase/server";
import { recordAudit } from "@/lib/audit";
import type { ActionResult } from "./products";
import {
  serviceFaqSchema,
  serviceHighlightSchema,
  serviceItemSchema,
  servicePageSettingsSchema,
  serviceWorkflowSchema,
  type ServiceFaqInput,
  type ServiceHighlightInput,
  type ServiceItemInput,
  type ServicePageSettingsInput,
  type ServiceWorkflowInput,
} from "@/lib/validations/servicesSchema";

function toErrors(error: ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

function revalidateServicesRoutes() {
  revalidatePath("/[locale]", "layout");
  revalidatePath("/services");
  revalidatePath("/id/services");
  revalidatePath("/en/services");
  revalidatePath("/zh-CN/services");
  revalidatePath("/admin/layanan");
  revalidatePath("/admin");
}

function cleanList(items: string[]): string[] {
  return items.map((s) => s.trim()).filter(Boolean);
}

// ============================================================================
// 1. Hero & Page Settings
// ============================================================================

export async function saveServicePageSettings(
  input: ServicePageSettingsInput,
): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const parsed = servicePageSettingsSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali isian Hero Layanan.",
      errors: toErrors(parsed.error),
    };
  }

  const supabase = createClient(await cookies());
  const { error } = await supabase.from("service_page_settings").upsert(
    {
      id: "default",
      hero_title: parsed.data.heroTitle,
      hero_description: parsed.data.heroDescription,
      primary_cta_label: parsed.data.primaryCtaLabel,
      secondary_cta_label: parsed.data.secondaryCtaLabel,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "id" },
  );

  if (error) {
    return { success: false, message: `Gagal menyimpan pengaturan Hero: ${error.message}` };
  }

  await recordAudit("update", "service_page_settings", "default", {
    heroTitleId: parsed.data.heroTitle.id,
  });
  revalidateServicesRoutes();
  return { success: true, message: "Pengaturan Hero Layanan berhasil disimpan." };
}

// ============================================================================
// 2. Service Highlights (Kartu Keunggulan)
// ============================================================================

export async function saveServiceHighlight(
  input: ServiceHighlightInput,
): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const parsed = serviceHighlightSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali isian kartu keunggulan.",
      errors: toErrors(parsed.error),
    };
  }

  const isEdit = Boolean(parsed.data.id);
  const id = parsed.data.id || `hl-${slugify(parsed.data.title.id).slice(0, 32) || "item"}-${Date.now().toString(36)}`;
  const supabase = createClient(await cookies());

  const payload = {
    id,
    icon: parsed.data.icon,
    title: parsed.data.title,
    description: parsed.data.description,
    sort_order: parsed.data.sortOrder,
    is_active: parsed.data.isActive,
    updated_at: new Date().toISOString(),
  };

  const { error } = isEdit
    ? await supabase.from("service_highlights").update(payload).eq("id", id)
    : await supabase.from("service_highlights").insert(payload);

  if (error) {
    return { success: false, message: `Gagal menyimpan kartu keunggulan: ${error.message}` };
  }

  await recordAudit(isEdit ? "update" : "create", "service_highlights", id, {
    title: parsed.data.title.id,
  });
  revalidateServicesRoutes();
  return {
    success: true,
    message: isEdit ? "Kartu keunggulan diperbarui." : "Kartu keunggulan ditambahkan.",
  };
}

export async function toggleServiceHighlight(
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase
    .from("service_highlights")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return { success: false, message: `Gagal mengubah status: ${error.message}` };

  await recordAudit("update", "service_highlights", id, { is_active: isActive });
  revalidateServicesRoutes();
  return { success: true, message: isActive ? "Kartu diaktifkan." : "Kartu dinonaktifkan." };
}

export async function deleteServiceHighlight(id: string): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase.from("service_highlights").delete().eq("id", id);
  if (error) return { success: false, message: `Gagal menghapus kartu: ${error.message}` };

  await recordAudit("delete", "service_highlights", id);
  revalidateServicesRoutes();
  return { success: true, message: "Kartu keunggulan dihapus." };
}

export async function reorderServiceHighlights(orderedIds: string[]): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const now = new Date().toISOString();
  const results = await Promise.all(
    orderedIds.map((id, idx) =>
      supabase
        .from("service_highlights")
        .update({ sort_order: idx, updated_at: now })
        .eq("id", id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    return { success: false, message: `Gagal memperbarui urutan: ${failed.error.message}` };
  }

  revalidateServicesRoutes();
  return { success: true, message: "Urutan kartu keunggulan diperbarui." };
}

// ============================================================================
// 3. Services (Daftar Layanan)
// ============================================================================

export async function saveServiceItem(input: ServiceItemInput): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const parsed = serviceItemSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali isian layanan.",
      errors: toErrors(parsed.error),
    };
  }

  const isEdit = Boolean(parsed.data.id);
  const baseSlug = slugify(parsed.data.slug || parsed.data.title.id) || `layanan-${Date.now().toString(36)}`;
  const id = parsed.data.id || `svc-${baseSlug.slice(0, 32)}-${Date.now().toString(36)}`;
  const supabase = createClient(await cookies());

  const payload = {
    id,
    slug: baseSlug,
    icon: parsed.data.icon,
    image_url: parsed.data.imageUrl || null,
    title: parsed.data.title,
    description: parsed.data.description,
    features: {
      id: cleanList(parsed.data.features.id),
      en: cleanList(parsed.data.features.en),
      "zh-CN": cleanList(parsed.data.features["zh-CN"]),
    },
    cta_label: parsed.data.ctaLabel,
    sort_order: parsed.data.sortOrder,
    is_active: parsed.data.isActive,
    updated_at: new Date().toISOString(),
  };

  const { error } = isEdit
    ? await supabase.from("services").update(payload).eq("id", id)
    : await supabase.from("services").insert(payload);

  if (error) {
    if (error.code === "23505") {
      return {
        success: false,
        message: "Slug layanan sudah digunakan. Gunakan slug lain.",
        errors: { slug: "Slug sudah digunakan" },
      };
    }
    return { success: false, message: `Gagal menyimpan layanan: ${error.message}` };
  }

  await recordAudit(isEdit ? "update" : "create", "services", id, {
    title: parsed.data.title.id,
    slug: baseSlug,
  });
  revalidateServicesRoutes();
  return {
    success: true,
    message: isEdit ? "Layanan berhasil diperbarui." : "Layanan baru berhasil ditambahkan.",
  };
}

export async function toggleServiceItem(id: string, isActive: boolean): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase
    .from("services")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return { success: false, message: `Gagal mengubah status: ${error.message}` };

  await recordAudit("update", "services", id, { is_active: isActive });
  revalidateServicesRoutes();
  return { success: true, message: isActive ? "Layanan diaktifkan." : "Layanan dinonaktifkan." };
}

export async function deleteServiceItem(id: string): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase.from("services").delete().eq("id", id);
  if (error) return { success: false, message: `Gagal menghapus layanan: ${error.message}` };

  await recordAudit("delete", "services", id);
  revalidateServicesRoutes();
  return { success: true, message: "Layanan dihapus." };
}

export async function reorderServiceItems(orderedIds: string[]): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const now = new Date().toISOString();
  const results = await Promise.all(
    orderedIds.map((id, idx) =>
      supabase.from("services").update({ sort_order: idx, updated_at: now }).eq("id", id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    return { success: false, message: `Gagal memperbarui urutan: ${failed.error.message}` };
  }

  revalidateServicesRoutes();
  return { success: true, message: "Urutan layanan diperbarui." };
}

// ============================================================================
// 4. Service Workflows (Alur Pelaksanaan)
// ============================================================================

export async function saveServiceWorkflow(
  input: ServiceWorkflowInput,
): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const parsed = serviceWorkflowSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali isian langkah alur pelaksanaan.",
      errors: toErrors(parsed.error),
    };
  }

  const isEdit = Boolean(parsed.data.id);
  const id = parsed.data.id || `wf-${Date.now().toString(36)}`;
  const stepNumber =
    parsed.data.stepNumber?.trim() || String(parsed.data.sortOrder + 1).padStart(2, "0");

  const supabase = createClient(await cookies());
  const payload = {
    id,
    step_number: stepNumber,
    title: parsed.data.title,
    description: parsed.data.description,
    sort_order: parsed.data.sortOrder,
    is_active: parsed.data.isActive,
    updated_at: new Date().toISOString(),
  };

  const { error } = isEdit
    ? await supabase.from("service_workflows").update(payload).eq("id", id)
    : await supabase.from("service_workflows").insert(payload);

  if (error) {
    return { success: false, message: `Gagal menyimpan langkah: ${error.message}` };
  }

  await recordAudit(isEdit ? "update" : "create", "service_workflows", id, {
    title: parsed.data.title.id,
  });
  revalidateServicesRoutes();
  return {
    success: true,
    message: isEdit ? "Langkah alur diperbarui." : "Langkah alur ditambahkan.",
  };
}

export async function toggleServiceWorkflow(
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase
    .from("service_workflows")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return { success: false, message: `Gagal mengubah status: ${error.message}` };

  await recordAudit("update", "service_workflows", id, { is_active: isActive });
  revalidateServicesRoutes();
  return { success: true, message: isActive ? "Langkah diaktifkan." : "Langkah dinonaktifkan." };
}

export async function deleteServiceWorkflow(id: string): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase.from("service_workflows").delete().eq("id", id);
  if (error) return { success: false, message: `Gagal menghapus langkah: ${error.message}` };

  await recordAudit("delete", "service_workflows", id);
  revalidateServicesRoutes();
  return { success: true, message: "Langkah alur dihapus." };
}

export async function reorderServiceWorkflows(orderedIds: string[]): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const now = new Date().toISOString();
  const results = await Promise.all(
    orderedIds.map((id, idx) =>
      supabase
        .from("service_workflows")
        .update({
          sort_order: idx,
          step_number: String(idx + 1).padStart(2, "0"),
          updated_at: now,
        })
        .eq("id", id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    return { success: false, message: `Gagal memperbarui urutan: ${failed.error.message}` };
  }

  revalidateServicesRoutes();
  return { success: true, message: "Urutan & penomoran langkah diperbarui." };
}

// ============================================================================
// 5. Service FAQs
// ============================================================================

export async function saveServiceFaq(input: ServiceFaqInput): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const parsed = serviceFaqSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: "Periksa kembali isian FAQ.",
      errors: toErrors(parsed.error),
    };
  }

  const isEdit = Boolean(parsed.data.id);
  const id = parsed.data.id || `faq-${Date.now().toString(36)}`;
  const supabase = createClient(await cookies());

  const payload = {
    id,
    question: parsed.data.question,
    answer: parsed.data.answer,
    sort_order: parsed.data.sortOrder,
    is_active: parsed.data.isActive,
    updated_at: new Date().toISOString(),
  };

  const { error } = isEdit
    ? await supabase.from("service_faqs").update(payload).eq("id", id)
    : await supabase.from("service_faqs").insert(payload);

  if (error) {
    return { success: false, message: `Gagal menyimpan FAQ: ${error.message}` };
  }

  await recordAudit(isEdit ? "update" : "create", "service_faqs", id, {
    question: parsed.data.question.id,
  });
  revalidateServicesRoutes();
  return {
    success: true,
    message: isEdit ? "FAQ layanan diperbarui." : "FAQ layanan ditambahkan.",
  };
}

export async function toggleServiceFaq(id: string, isActive: boolean): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase
    .from("service_faqs")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);

  if (error) return { success: false, message: `Gagal mengubah status: ${error.message}` };

  await recordAudit("update", "service_faqs", id, { is_active: isActive });
  revalidateServicesRoutes();
  return { success: true, message: isActive ? "FAQ diaktifkan." : "FAQ dinonaktifkan." };
}

export async function deleteServiceFaq(id: string): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const { error } = await supabase.from("service_faqs").delete().eq("id", id);
  if (error) return { success: false, message: `Gagal menghapus FAQ: ${error.message}` };

  await recordAudit("delete", "service_faqs", id);
  revalidateServicesRoutes();
  return { success: true, message: "FAQ layanan dihapus." };
}

export async function reorderServiceFaqs(orderedIds: string[]): Promise<ActionResult> {
  const admin = await getAdminUser();
  if (!admin) return { success: false, message: "Anda tidak memiliki akses." };

  const supabase = createClient(await cookies());
  const now = new Date().toISOString();
  const results = await Promise.all(
    orderedIds.map((id, idx) =>
      supabase.from("service_faqs").update({ sort_order: idx, updated_at: now }).eq("id", id),
    ),
  );
  const failed = results.find((r) => r.error);
  if (failed?.error) {
    return { success: false, message: `Gagal memperbarui urutan: ${failed.error.message}` };
  }

  revalidateServicesRoutes();
  return { success: true, message: "Urutan FAQ diperbarui." };
}
