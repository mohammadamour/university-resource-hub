/**
 * TypeScript type definitions that mirror the Supabase database schema.
 * These types ensure type safety across all data fetching and rendering.
 *
 * IMPORTANT: Keep these in sync with supabase/schema.sql.
 * In the future, these can be auto-generated using `supabase gen types`.
 */

// ─── Enums ──────────────────────────────────────────────────────────────────

export type UserRole = "super_admin" | "admin" | "user";

export type ResourceType =
  | "summary"
  | "quiz"
  | "past_exam"
  | "guide"
  | "link"
  | "other";

export type TargetExam = "midterm" | "final" | "other";

export type ExternalPlatform =
  | "youtube"
  | "github"
  | "drive"
  | "docs"
  | "tool"
  | "general";

// ─── Table Row Types ────────────────────────────────────────────────────────


export interface University {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface Department {
  id: string;
  university_id: string;
  name: string;
  slug: string;
  display_order: number;
  created_at: string;
}

export interface Course {
  id: string;
  department_id: string;
  course_code: string | null;
  title: string;
  slug: string;
  description: string | null;
  instructor: string | null;
  semester: string | null;
  display_order: number;
  midterm_exam_date?: string | null;
  final_exam_date?: string | null;
  created_at: string;
}

export type ResourceStatus = "processing" | "active" | "pending" | "rejected";

export type QuestionExamScope = "midterm" | "final";

export interface QuizQuestion {
  question: string;
  options: string[]; // Always exactly 4 options
  correctIndex: number; // 0-indexed (0 to 3)
  explanation: string; // Explanation of the correct answer
  // Optional metadata for adaptive testing and diagnostic categorization
  difficulty?: "easy" | "medium" | "hard";
  examScope?: QuestionExamScope; // "midterm" = midterm chapters only; "final" = post-midterm chapters
  chapter?: string;
  topic?: string;
  subtopic?: string;
  tags?: string[];
  // Optional client-side attribution when merged into a course-global quiz bank
  sourceTitle?: string;
  sourceResourceId?: string;
  targetExam?: string | null;
}

export interface QuizData {
  version: 1; // For future schema migrations
  questions: QuizQuestion[];
  generatedAt: string; // ISO timestamp
  sourceTitle?: string; // Title of the source material
}

export interface Resource {
  id: string;
  course_id: string;
  title: string;
  type: ResourceType;
  storage_url: string;
  file_size_bytes: number | null;
  uploaded_by: string | null;
  created_at: string;
  // Ingestion pipeline & quiz fields
  status?: ResourceStatus;
  quiz_data?: QuizData | null;
  source_text?: string | null;
  is_admin_uploaded?: boolean;
  // Metadata & scope extensions
  page_count?: number | null;
  file_hash?: string | null;
  target_exam?: TargetExam | string | null;
  academic_year?: string | null;
  professor_name?: string | null;
  author_name?: string | null;
  description?: string | null;
  is_featured?: boolean;
  display_order?: number;
  external_platform?: ExternalPlatform | null;
  thumbnail_url?: string | null;
  // Engagement counters (populated by Postgres atomic RPCs)
  views_count?: number;
  downloads_count?: number;
}

export interface Profile {
  id: string;
  display_name: string | null;
  avatar_url?: string | null;
  major_slug?: string | null;
  academic_level?: string | null;
  role: UserRole;
  department_id: string | null;
  created_at: string;
  updated_at?: string;
}

export interface PdfProgressRow {
  user_id: string;
  resource_id: string;
  last_page: number;
  total_pages: number | null;
  updated_at: string;
}

export interface PdfAnnotationRow {
  user_id: string;
  resource_id: string;
  page_num: number;
  annotations: unknown[];
  is_starred: boolean;
  updated_at: string;
}

export interface Bookmark {
  id: string;
  user_id: string;
  resource_id: string | null;
  course_id: string | null;
  created_at: string;
}

// ─── Joined / Extended Types ────────────────────────────────────────────────
// Used when fetching data with Supabase joins (e.g., course with its resources)

export interface CourseWithResources extends Course {
  resources: Resource[];
  department?: Department;
}

export interface DepartmentWithCourses extends Department {
  courses: CourseWithResources[];
}

export interface HomepageCourseSummary {
  id: string;
  department_id: string;
  course_code: string | null;
  title: string;
  slug: string;
  description: string | null;
  display_order: number;
  activeCount: number;
  studyCount: number;
  quizCount: number;
  totalQuestions: number;
  totalViews: number;
}

export interface HomepageDepartmentSummary {
  id: string;
  university_id: string;
  name: string;
  slug: string;
  display_order: number;
  created_at: string;
  courses: HomepageCourseSummary[];
}

// ─── Quiz Attempt & Diagnostics Tracking Types ──────────────────────────────

export type QuizDifficulty = "easy" | "medium" | "hard";
export type QuizSelectionMode = "balanced" | "easy" | "medium" | "hard" | "all";

export interface QuizAttempt {
  id: string;
  user_id: string | null;
  guest_session_id: string | null;
  resource_id: string | null;
  course_id: string;
  scope?: "resource" | "course";
  total_questions: number;
  score: number;
  score_percentage: number;
  difficulty_selected: string;
  duration_seconds: number;
  completed_at: string;
}

export interface QuizAttemptAnswer {
  id: string;
  attempt_id: string;
  question_text: string;
  selected_option: string;
  correct_option: string;
  is_correct: boolean;
  difficulty: string | null;
  topic: string | null;
  created_at: string;
}

/**
 * Payload sent from <NativeQuiz /> to /api/quiz/record-attempt upon completion
 */
export interface RecordAttemptPayload {
  resourceId?: string | null;
  courseId: string;
  scope?: "resource" | "course";
  guestSessionId?: string | null;
  totalQuestions: number;
  score: number;
  scorePercentage: number;
  difficultySelected: string;
  durationSeconds: number;
  answers: {
    questionText: string;
    selectedOption: string;
    correctOption: string;
    isCorrect: boolean;
    difficulty?: string;
    topic?: string;
  }[];
}

