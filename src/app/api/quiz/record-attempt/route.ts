import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient as createServerSupabase } from "@/lib/supabase/server";
import type { RecordAttemptPayload } from "@/types/database";
import { sendOpsAlert } from "@/lib/ops-alerts";

/**
 * POST /api/quiz/record-attempt
 *
 * Records a student's completed quiz attempt and individual question diagnostics.
 * Supports both single-resource quizzes (`resource_id` set) and course-global
 * aggregated quizzes (`scope = 'course'`, `resource_id = null`).
 */
export async function POST(request: Request) {
  try {
    const body: RecordAttemptPayload = await request.json();

    const scope =
      body.scope === "course" || !body.resourceId ? "course" : "resource";

    // 1. Validation of essential fields
    if (
      !body.courseId ||
      (scope === "resource" && !body.resourceId) ||
      typeof body.totalQuestions !== "number" ||
      typeof body.score !== "number"
    ) {
      return NextResponse.json(
        { error: "Missing required quiz attempt metrics" },
        { status: 400 }
      );
    }

    // 2. Resolve identity: Check if the user is authenticated via cookies
    let userId: string | null = null;
    try {
      const serverSupabase = await createServerSupabase();
      const {
        data: { user },
      } = await serverSupabase.auth.getUser();
      if (user) {
        userId = user.id;
      }
    } catch {
      // Unauthenticated guest request - expected in guest-first mode
    }

    const adminClient = createAdminClient();

    const baseAttemptRow = {
      user_id: userId,
      guest_session_id: userId ? null : body.guestSessionId || null,
      resource_id: body.resourceId || null,
      course_id: body.courseId,
      total_questions: body.totalQuestions,
      score: body.score,
      score_percentage: body.scorePercentage,
      difficulty_selected: body.difficultySelected || "balanced",
      duration_seconds: body.durationSeconds || 0,
    };

    // 3. Insert Master Attempt Row (gracefully degrade if 20261203 migration hasn't run yet)
    let { data: attempt, error: attemptError } = await adminClient
      .from("quiz_attempts")
      .insert({ ...baseAttemptRow, scope })
      .select("id")
      .single();

    if (attemptError?.code === "42703") {
      // `scope` column not yet added in Supabase; retry without `scope`
      ({ data: attempt, error: attemptError } = await adminClient
        .from("quiz_attempts")
        .insert(baseAttemptRow)
        .select("id")
        .single());
    }

    if (attemptError?.code === "23502" && scope === "course") {
      // `resource_id` is still NOT NULL until 20261203_course_global_quizzes.sql runs
      console.warn(
        "[quiz-telemetry] Course-global attempt skipped: apply supabase/migrations/20261203_course_global_quizzes.sql"
      );
      return NextResponse.json({
        success: false,
        pendingMigration: true,
      });
    }

    if (attemptError || !attempt) {
      console.error("[quiz-telemetry] Failed to insert attempt:", attemptError);
      await sendOpsAlert(
        `🚨 خطأ 500 في تسجيل محاولة كويز (/api/quiz/record-attempt)\n**المساق:** ${body.courseId}\n**السبب:** ${attemptError?.message || "Unknown"}`
      );
      return NextResponse.json(
        { error: "Failed to persist quiz attempt" },
        { status: 500 }
      );
    }

    // 4. Bulk Insert Granular Question Diagnostics (if provided)
    if (Array.isArray(body.answers) && body.answers.length > 0) {
      const answerRows = body.answers.map((a) => ({
        attempt_id: attempt.id,
        question_text: a.questionText,
        selected_option: a.selectedOption,
        correct_option: a.correctOption,
        is_correct: a.isCorrect,
        difficulty: a.difficulty || null,
        topic: a.topic || null,
      }));

      const { error: answersError } = await adminClient
        .from("quiz_attempt_answers")
        .insert(answerRows);

      if (answersError) {
        console.warn(
          "[quiz-telemetry] Failed to insert question answers:",
          answersError
        );
        // We do not fail the request if attempt is saved
      }
    }

    return NextResponse.json({
      success: true,
      attemptId: attempt.id,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal error";
    console.error("[quiz-telemetry] Unexpected error:", err);
    await sendOpsAlert(
      `🚨 خطأ 500 غير متوقع في /api/quiz/record-attempt: ${message}`
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
