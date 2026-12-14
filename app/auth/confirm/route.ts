import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { getCanonicalOrigin } from "@/lib/public-url";
import {
  getRecoveryTargetPaths,
  parseOptionalRecoveryScope,
  resolveRecoveryScope,
} from "@/lib/auth-recovery";

const NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
};

export async function GET(request: NextRequest) {
  const callbackOrigin =
    process.env.NODE_ENV === "development" &&
    request.nextUrl.origin === "http://localhost:3000"
      ? request.nextUrl.origin
      : getCanonicalOrigin(request.nextUrl.origin);

  const requestUrl = new URL(request.url);
  const tokenHash = requestUrl.searchParams.get("token_hash")?.trim() ?? "";
  const type = requestUrl.searchParams.get("type")?.trim() ?? "";
  const expectedScope = parseOptionalRecoveryScope(
    requestUrl.searchParams.get("scope"),
  );
  const fallbackForgot = getRecoveryTargetPaths(
    expectedScope ?? "customer",
  ).forgotPath;

  const redirectTo = (path: string) =>
    NextResponse.redirect(new URL(path, callbackOrigin), {
      headers: NO_STORE_HEADERS,
    });

  if (!tokenHash || type !== "recovery") {
    return redirectTo(`${fallbackForgot}?error=link_expired`);
  }

  const cookieStore = await cookies();
  const supabase = createClient(cookieStore);

  const { error: verifyError } = await supabase.auth.verifyOtp({
    type: "recovery",
    token_hash: tokenHash,
  });

  if (verifyError) {
    console.warn("[Auth Confirm] verifyOtp failed:", verifyError.code ?? "unknown");
    return redirectTo(`${fallbackForgot}?error=link_expired`);
  }

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    await supabase.auth.signOut();
    return redirectTo(`${fallbackForgot}?error=link_expired`);
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role, is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError || !profile) {
    await supabase.auth.signOut();
    return redirectTo(`${fallbackForgot}?error=link_expired`);
  }

  const resolvedScope = resolveRecoveryScope(profile, expectedScope);
  if (!resolvedScope) {
    await supabase.auth.signOut();
    return redirectTo(`${fallbackForgot}?error=unauthorized_role`);
  }

  const { resetPath } = getRecoveryTargetPaths(resolvedScope);
  return redirectTo(resetPath);
}
