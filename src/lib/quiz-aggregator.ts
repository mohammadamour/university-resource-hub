import type { QuizData, QuizQuestion, Resource } from "@/types/database";

export type CourseQuizScope = "all" | "midterm" | "final";

export interface CourseQuizAggregation {
  quizData: QuizData;
  totalUniqueQuestions: number;
  allScopeCount: number;
  midtermCount: number;
  finalCount: number;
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
 * Aggregates quiz questions across all active resources in a course into a single
 * deduplicated course-global bank, attaching source resource attribution to each question.
 */
export function buildCourseGlobalQuizData(
  resources: Resource[],
  options?: {
    courseTitle?: string;
    examScope?: CourseQuizScope;
  }
): CourseQuizAggregation | null {
  const examScope = options?.examScope ?? "all";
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

  // Deduplicate across the full course first so counts stay consistent across scope pills
  const seenAll = new Set<string>();
  const allQuestions: QuizQuestion[] = [];
  const midtermQuestions: QuizQuestion[] = [];
  const finalQuestions: QuizQuestion[] = [];

  for (const res of activeQuizResources) {
    const questions = res.quiz_data?.questions ?? [];
    for (const q of questions) {
      if (!q?.question || !Array.isArray(q.options) || q.options.length < 2) {
        continue;
      }

      const key = normalizeQuestionText(q.question);
      if (!key || seenAll.has(key)) continue;
      seenAll.add(key);

      const enriched: QuizQuestion = {
        ...q,
        sourceTitle: res.title,
        sourceResourceId: res.id,
        targetExam: res.target_exam ?? null,
      };

      allQuestions.push(enriched);
      if (res.target_exam === "midterm") {
        midtermQuestions.push(enriched);
      } else if (res.target_exam === "final") {
        finalQuestions.push(enriched);
      }
    }
  }

  if (allQuestions.length === 0) {
    return null;
  }

  const scopedQuestions =
    examScope === "midterm" && midtermQuestions.length > 0
      ? midtermQuestions
      : examScope === "final" && finalQuestions.length > 0
      ? finalQuestions
      : allQuestions;

  const scopeSuffix =
    examScope === "midterm" && midtermQuestions.length > 0
      ? " (مادة الميد)"
      : examScope === "final" && finalQuestions.length > 0
      ? " (مادة الفاينل)"
      : "";

  const usedResourceIds = new Set(
    scopedQuestions.map((q) => q.sourceResourceId).filter(Boolean)
  );

  return {
    quizData: {
      version: 1,
      questions: scopedQuestions,
      generatedAt: new Date().toISOString(),
      sourceTitle: courseTitle
        ? `اختبار شامل — ${courseTitle}${scopeSuffix}`
        : `اختبار شامل للمادة${scopeSuffix}`,
    },
    totalUniqueQuestions: scopedQuestions.length,
    allScopeCount: allQuestions.length,
    midtermCount: midtermQuestions.length,
    finalCount: finalQuestions.length,
    sourceResourceCount: usedResourceIds.size,
  };
}
