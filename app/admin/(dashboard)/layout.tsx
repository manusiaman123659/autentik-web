import { redirect } from "next/navigation";
import { getAdminUser } from "@/lib/admin";
import { getAdminTopbarSummary } from "@/lib/admin-topbar-data";
import AdminShell from "@/components/admin/AdminShell";
import AdminThemeProvider from "@/components/admin/AdminThemeProvider";
import { ToastProvider } from "@/components/admin/Toast";
import { DraftRecoverySession } from "@/components/admin/DraftRecoveryProvider";

export default async function AdminDashboardLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const admin = await getAdminUser();
  if (!admin) redirect("/admin/login");

  const topbarSummary = await getAdminTopbarSummary(admin.role);

  return (
    <ToastProvider>
      <AdminThemeProvider>
        <DraftRecoverySession key={admin.id} userId={admin.id}>
          <AdminShell user={admin} topbarSummary={topbarSummary}>
            {children}
          </AdminShell>
        </DraftRecoverySession>
      </AdminThemeProvider>
    </ToastProvider>
  );
}
