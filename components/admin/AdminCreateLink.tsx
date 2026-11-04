"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buildCreateHref, type CreateKind } from "@/lib/admin-create-identity";
import { buttonClass } from "./ui";
import { useToast } from "./Toast";
import { Plus } from "lucide-react";

export default function AdminCreateLink({ kind, href, children, className }: { kind: CreateKind; href: string; children: ReactNode; className?: string }) {
  const router = useRouter(), { toast } = useToast();
  return <Link href={href} className={className ?? `${buttonClass()} shrink-0`} data-admin-create-kind={kind} onNavigate={event => {
    event.preventDefault();
    try { router.push(buildCreateHref(href, kind, crypto.randomUUID())); }
    catch { toast("error", "Identitas formulir baru belum dapat dibuat. Silakan coba kembali."); }
  }}><Plus size={16} aria-hidden="true" />{children}</Link>;
}
