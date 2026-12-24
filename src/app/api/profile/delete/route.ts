import { NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * DELETE /api/profile/delete
 * Self-service account deletion for privacy trust.
 * Cascades profile, bookmarks, pdf_progress, and pdf_annotations via FK constraints.
 * Blocks deleting a `super_admin` account via this endpoint as a safety guardrail.
 */
export async function DELETE() {
  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.role === "super_admin") {
      return NextResponse.json(
        { error: "لا يمكن حذف حساب المشرف الرئيسي من هذه الصفحة." },
        { status: 403 }
      );
    }

    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) {
      console.error("[profile/delete] Failed to delete user:", error.message);
      return NextResponse.json(
        { error: "تعذر حذف الحساب حالياً، يرجى المحاولة لاحقاً." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[profile/delete] Unexpected error:", err);
    return NextResponse.json({ error: "Internal error" }, { status: 500 });
  }
}
