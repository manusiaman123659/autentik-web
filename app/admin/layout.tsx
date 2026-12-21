import DocumentRoot from "@/components/layout/DocumentRoot";
import { siteMetadata } from "@/i18n/metadata";
import { DraftRecoveryProvider } from "@/components/admin/DraftRecoveryProvider";

export const metadata = siteMetadata;

export default function AdminRootLayout({ children }: { children: React.ReactNode }) {
  return <DocumentRoot lang="id"><DraftRecoveryProvider>{children}</DraftRecoveryProvider></DocumentRoot>;
}
