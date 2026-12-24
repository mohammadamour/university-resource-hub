import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Only allow relative internal paths to prevent open-redirect phishing
 * (rejects `https://evil.com`, `//evil.com`, `/\evil.com`, etc.).
 */
function sanitizeNextPath(raw: string | null): string {
  if (!raw) return "/profile?welcome=1";
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\")
  ) {
    return "/profile?welcome=1";
  }
  return trimmed;
}

/**
 * GET /auth/callback
 * Exchanges the Supabase OAuth PKCE code for an HTTP-only session cookie,
 * then redirects the student straight back to where they came from (or /profile).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const nextPath = sanitizeNextPath(url.searchParams.get("next"));

  if (code) {
    try {
      const supabase = await createClient();
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (!error) {
        return NextResponse.redirect(new URL(nextPath, url.origin));
      }
      console.warn("[auth/callback] Code exchange failed:", error.message);
    } catch (err) {
      console.warn("[auth/callback] Unexpected error:", err);
    }
  }

  return NextResponse.redirect(new URL("/?auth=error", url.origin));
}
