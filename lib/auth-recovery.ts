import { isCmsRole } from "@/lib/admin-permissions";

export type RecoveryScope = "customer" | "admin";

export interface RecoveryProfile {
  role?: string | null;
  is_active?: boolean | null;
}

export interface RecoveryTargetPaths {
  forgotPath: string;
  resetPath: string;
  loginPath: string;
}

export function parseOptionalRecoveryScope(
  raw?: string | null,
): RecoveryScope | null {
  if (raw === "admin") return "admin";
  if (raw === "customer") return "customer";
  return null;
}

export function isProfileAllowedForRecovery(
  profile: RecoveryProfile | null | undefined,
  scope: RecoveryScope,
): boolean {
  if (!profile || profile.is_active !== true) return false;
  if (scope === "admin") return isCmsRole(profile.role);
  return profile.role === "customer";
}

/**
 * Menentukan scope recovery secara aman berdasarkan role profil terverifikasi.
 * - Jika expectedScope diisi (mis. ?scope=admin atau ?scope=customer), wajib cocok.
 * - Jika expectedScope kosong (template email Supabase tunggal /auth/confirm),
 *   otomatis diarahkan ke portal yang sesuai dengan role profil aktif.
 */
export function resolveRecoveryScope(
  profile: RecoveryProfile | null | undefined,
  expectedScope?: RecoveryScope | null,
): RecoveryScope | null {
  if (!profile || profile.is_active !== true) return null;

  if (expectedScope) {
    return isProfileAllowedForRecovery(profile, expectedScope)
      ? expectedScope
      : null;
  }

  if (isCmsRole(profile.role)) return "admin";
  if (profile.role === "customer") return "customer";
  return null;
}

export function getRecoveryTargetPaths(
  scope: RecoveryScope,
): RecoveryTargetPaths {
  if (scope === "admin") {
    return {
      forgotPath: "/admin/forgot-password",
      resetPath: "/admin/reset-password",
      loginPath: "/admin/login",
    };
  }
  return {
    forgotPath: "/auth/forgot-password",
    resetPath: "/auth/reset-password",
    loginPath: "/auth/login",
  };
}
