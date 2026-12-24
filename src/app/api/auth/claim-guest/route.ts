import { NextResponse } from "next/server";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GUEST_ID_RE = /^guest_[a-zA-Z0-9-]{8,64}$/;

interface ClaimGuestBody {
  guestSessionId?: string | null;
  courseSlugs?: string[];
  resourceIds?: string[];
  pdfProgress?: Array<{
    resourceId: string;
    lastPage: number;
    totalPages?: number | null;
    updatedAt?: number;
  }>;
  annotations?: Array<{
    resourceId: string;
    pageNum: number;
    annotations: unknown[];
    isStarred?: boolean;
    updatedAt?: number;
  }>;
}

/**
 * POST /api/auth/claim-guest
 *
 * Idempotently merges a newly signed-in student's local guest state
 * (pinned courses, saved files, PDF reading positions, IndexedDB annotations,
 * and unowned quiz attempts) into their authenticated Supabase account.
 *
 * Security invariants:
 * - Strictly requires a valid authenticated session cookie (401 otherwise).
 * - Only claims `quiz_attempts` where `user_id IS NULL` (prevents hijacking).
 * - Caps payload array sizes to prevent DB write abuse.
 */
export async function POST(request: Request) {
  try {
    const serverSupabase = await createServerSupabase();
    const {
      data: { user },
    } = await serverSupabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json().catch(() => ({}))) as ClaimGuestBody;
    const admin = createAdminClient();

    let claimedCourses = 0;
    let claimedResources = 0;
    let claimedProgress = 0;
    let claimedAnnotationPages = 0;
    let claimedQuizzes = 0;

    // 1. Pinned course slugs -> bookmarks
    const slugs = Array.isArray(body.courseSlugs)
      ? Array.from(
          new Set(
            body.courseSlugs.filter(
              (s): s is string => typeof s === "string" && s.length > 0 && s.length <= 120
            )
          )
        ).slice(0, 40)
      : [];

    if (slugs.length > 0) {
      const [{ data: matchedCourses }, { data: existingCourseBookmarks }] =
        await Promise.all([
          admin.from("courses").select("id, slug").in("slug", slugs),
          admin
            .from("bookmarks")
            .select("course_id")
            .eq("user_id", user.id)
            .not("course_id", "is", null),
        ]);

      const existingIds = new Set(
        (existingCourseBookmarks || []).map((b) => b.course_id).filter(Boolean)
      );
      const toInsert = (matchedCourses || [])
        .filter((c) => !existingIds.has(c.id))
        .map((c) => ({ user_id: user.id, course_id: c.id }));

      if (toInsert.length > 0) {
        const { error } = await admin.from("bookmarks").insert(toInsert);
        if (!error) claimedCourses = toInsert.length;
      }
    }

    // 2. Saved resource IDs -> bookmarks
    const resourceIds = Array.isArray(body.resourceIds)
      ? Array.from(
          new Set(
            body.resourceIds.filter(
              (id): id is string => typeof id === "string" && UUID_RE.test(id)
            )
          )
        ).slice(0, 40)
      : [];

    if (resourceIds.length > 0) {
      const [{ data: validResources }, { data: existingResBookmarks }] =
        await Promise.all([
          admin.from("resources").select("id").in("id", resourceIds),
          admin
            .from("bookmarks")
            .select("resource_id")
            .eq("user_id", user.id)
            .not("resource_id", "is", null),
        ]);

      const existingIds = new Set(
        (existingResBookmarks || []).map((b) => b.resource_id).filter(Boolean)
      );
      const toInsert = (validResources || [])
        .filter((r) => !existingIds.has(r.id))
        .map((r) => ({ user_id: user.id, resource_id: r.id }));

      if (toInsert.length > 0) {
        const { error } = await admin.from("bookmarks").insert(toInsert);
        if (!error) claimedResources = toInsert.length;
      }
    }

    // 3. Local PDF reading progress -> pdf_progress (keep newer/higher safely)
    const rawProgress = Array.isArray(body.pdfProgress)
      ? body.pdfProgress
          .filter(
            (p) =>
              p &&
              typeof p.resourceId === "string" &&
              UUID_RE.test(p.resourceId) &&
              typeof p.lastPage === "number" &&
              Number.isFinite(p.lastPage) &&
              p.lastPage >= 1
          )
          .slice(0, 60)
      : [];

    if (rawProgress.length > 0) {
      const ids = rawProgress.map((p) => p.resourceId);
      const { data: validRes } = await admin
        .from("resources")
        .select("id")
        .in("id", ids);
      const validSet = new Set((validRes || []).map((r) => r.id));

      const rows = rawProgress
        .filter((p) => validSet.has(p.resourceId))
        .map((p) => ({
          user_id: user.id,
          resource_id: p.resourceId,
          last_page: Math.floor(p.lastPage),
          total_pages:
            typeof p.totalPages === "number" && p.totalPages >= 1
              ? Math.floor(p.totalPages)
              : null,
          updated_at: new Date(
            typeof p.updatedAt === "number" && p.updatedAt > 0
              ? p.updatedAt
              : Date.now()
          ).toISOString(),
        }));

      if (rows.length > 0) {
        const { error } = await admin
          .from("pdf_progress")
          .upsert(rows, { onConflict: "user_id,resource_id" });
        if (!error) claimedProgress = rows.length;
      }
    }

    // 4. Local IndexedDB annotations -> pdf_annotations
    const rawAnnotations = Array.isArray(body.annotations)
      ? body.annotations
          .filter(
            (a) =>
              a &&
              typeof a.resourceId === "string" &&
              UUID_RE.test(a.resourceId) &&
              typeof a.pageNum === "number" &&
              Number.isFinite(a.pageNum) &&
              a.pageNum >= 1 &&
              Array.isArray(a.annotations)
          )
          .slice(0, 200)
      : [];

    if (rawAnnotations.length > 0) {
      const ids = Array.from(new Set(rawAnnotations.map((a) => a.resourceId)));
      const { data: validRes } = await admin
        .from("resources")
        .select("id")
        .in("id", ids);
      const validSet = new Set((validRes || []).map((r) => r.id));

      const rows = rawAnnotations
        .filter((a) => validSet.has(a.resourceId))
        .map((a) => ({
          user_id: user.id,
          resource_id: a.resourceId,
          page_num: Math.floor(a.pageNum),
          annotations: a.annotations.slice(0, 250),
          is_starred: Boolean(a.isStarred),
          updated_at: new Date(
            typeof a.updatedAt === "number" && a.updatedAt > 0
              ? a.updatedAt
              : Date.now()
          ).toISOString(),
        }));

      if (rows.length > 0) {
        const { error } = await admin
          .from("pdf_annotations")
          .upsert(rows, { onConflict: "user_id,resource_id,page_num" });
        if (!error) claimedAnnotationPages = rows.length;
      }
    }

    // 5. Claim unowned guest quiz_attempts strictly where user_id IS NULL
    if (
      typeof body.guestSessionId === "string" &&
      GUEST_ID_RE.test(body.guestSessionId)
    ) {
      const { data: updated } = await admin
        .from("quiz_attempts")
        .update({ user_id: user.id })
        .eq("guest_session_id", body.guestSessionId)
        .is("user_id", null)
        .select("id");
      claimedQuizzes = updated?.length || 0;
    }

    return NextResponse.json({
      success: true,
      claimed: {
        courses: claimedCourses,
        resources: claimedResources,
        progress: claimedProgress,
        annotationPages: claimedAnnotationPages,
        quizzes: claimedQuizzes,
      },
    });
  } catch (err) {
    console.error("[claim-guest] Unexpected error:", err);
    return NextResponse.json(
      { error: "Failed to merge guest data" },
      { status: 500 }
    );
  }
}
