import type { QuestionExamScope, QuizData, QuizQuestion, Resource } from "@/types/database";

/**
 * Strict 2-category course exam modes:
 * - "final_all": Comprehensive Final/All exam covering the entire course (midterm + post-midterm/final + general)
 * - "midterm":   Midterm-only material (strictly excludes final/post-midterm and untagged general files)
 */
export type CourseQuizScope = "final_all" | "midterm";

export interface CourseQuizAggregation {
  quizData: QuizData;
  totalUniqueQuestions: number;
  allScopeCount: number;
  midtermCount: number;
  finalOnlyCount: number;
  sourceResourceCount: number;
}

function normalizeQuestionText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

function getExamSortRank(targetExam: string | null | undefined): number {
  if (targetExam === "midterm") return 1;
  if (targetExam === "final") return 2;
  return 3;
}

/**
 * Resolves a question's effective exam scope with backwards-compatible fallback:
 * 1. Explicit per-question `question.examScope` ("midterm" | "final") wins.
 * 2. Otherwise inherits from parent resource `target_exam` ("midterm" -> "midterm", "final" -> "final").
 * 3. Resources with `target_exam === "other"` stay `undefined` (included in Final/All, excluded from Midterm).
 */
function resolveEffectiveQuestionScope(
  question: QuizQuestion,
  parentTargetExam: string | null | undefined
): QuestionExamScope | undefined {
  if (question.examScope === "midterm" || question.examScope === "final") {
    return question.examScope;
  }
  if (parentTargetExam === "midterm") return "midterm";
  if (parentTargetExam === "final") return "final";
  return undefined;
}

/**
 * Aggregates quiz questions across all active resources in a course into a single
 * deduplicated course-global bank, attaching source attribution and resolved `examScope`.
 */
export function buildCourseGlobalQuizData(
  resources: Resource[],
  options?: {
    courseTitle?: string;
    examScope?: CourseQuizScope;
  }
): CourseQuizAggregation | null {
  const examScope: CourseQuizScope = options?.examScope ?? "final_all";
  const courseTitle = options?.courseTitle;

  const activeQuizResources = resources
    .filter(
      (r) =>
        (r.status || "active") === "active" &&
        Array.isArray(r.quiz_data?.questions) &&
        r.quiz_data.questions.length > 0
    )
    .sort((a, b) => {
      // Prefer featured/official sources first when deduplicating overlapping questions
      const featDiff = (b.is_featured ? 1 : 0) - (a.is_featured ? 1 : 0);
      if (featDiff !== 0) return featDiff;

      const rankDiff = getExamSortRank(a.target_exam) - getExamSortRank(b.target_exam);
      if (rankDiff !== 0) return rankDiff;

      return (a.display_order ?? 0) - (b.display_order ?? 0);
    });

  if (activeQuizResources.length === 0) {
    return null;
  }

  const seenAll = new Set<string>();
  const allQuestions: QuizQuestion[] = [];
  const midtermQuestions: QuizQuestion[] = [];
  let finalOnlyCount = 0;

  for (const res of activeQuizResources) {
    const questions = res.quiz_data?.questions ?? [];
    for (const q of questions) {
      if (!q?.question || !Array.isArray(q.options) || q.options.length < 2) {
        continue;
      }

      const key = normalizeQuestionText(q.question);
      if (!key || seenAll.has(key)) continue;
      seenAll.add(key);

      const resolvedScope = resolveEffectiveQuestionScope(q, res.target_exam);
      const enriched: QuizQuestion = {
        ...q,
        examScope: resolvedScope,
        sourceTitle: res.title,
        sourceResourceId: res.id,
        targetExam: res.target_exam ?? null,
      };

      allQuestions.push(enriched);
      if (resolvedScope === "midterm") {
        midtermQuestions.push(enriched);
      } else if (resolvedScope === "final") {
        finalOnlyCount++;
      }
    }
  }

  if (allQuestions.length === 0) {
    return null;
  }

  const scopedQuestions =
    examScope === "midterm" && midtermQuestions.length > 0
      ? midtermQuestions
      : allQuestions;

  const scopeLabel =
    examScope === "midterm" && midtermQuestions.length > 0
      ? "اختبار الميد"
      : "اختبار شامل (الفاينل / الكل)";

  const usedResourceIds = new Set(
    scopedQuestions.map((q) => q.sourceResourceId).filter(Boolean)
  );

  return {
    quizData: {
      version: 1,
      questions: scopedQuestions,
      generatedAt: new Date().toISOString(),
      sourceTitle: courseTitle ? `${scopeLabel} — ${courseTitle}` : scopeLabel,
    },
    totalUniqueQuestions: scopedQuestions.length,
    allScopeCount: allQuestions.length,
    midtermCount: midtermQuestions.length,
    finalOnlyCount,
    sourceResourceCount: usedResourceIds.size,
  };
}
