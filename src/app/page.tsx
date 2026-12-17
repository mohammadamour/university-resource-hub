import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import DepartmentGrid from "@/components/features/DepartmentGrid";
import HeroSection from "@/components/features/HeroSection";
import { createPublicClient } from "@/lib/supabase/server";
import { DEFAULT_UNIVERSITY_SLUG } from "@/lib/constants";
import type {
  DepartmentWithCourses,
  HomepageDepartmentSummary,
} from "@/types/database";

// ISR: Re-fetch data every 24 hours (on-demand revalidatePath updates on uploads/edits)
export const revalidate = 86400;

/**
 * Fetches all departments (with their courses) for the default university and
 * pre-aggregates resource/quiz counts on the server so heavy `quiz_data` JSON
 * is never serialized into homepage HTML or RSC payloads.
 */
async function getHomepageCatalog(): Promise<{
  departments: HomepageDepartmentSummary[];
  totalCourses: number;
  totalResources: number;
}> {
  const supabase = createPublicClient();

  const { data: university } = await supabase
    .from("universities")
    .select("id")
    .eq("slug", DEFAULT_UNIVERSITY_SLUG)
    .single();

  if (!university) {
    return { departments: [], totalCourses: 0, totalResources: 0 };
  }

  const { data: rawDepartments } = await supabase
    .from("departments")
    .select(
      `
      *,
      courses (
        id,
        department_id,
        course_code,
        title,
        slug,
        description,
        display_order,
        resources (
          id,
          status,
          type,
          quiz_data,
          is_featured
        )
      )
    `
    )
    .eq("university_id", university.id)
    .order("display_order", { ascending: true });

  // Optional popularity signal: uses `views_count` if migration 20261126 is applied,
  // and gracefully falls back to 0 without failing if the column doesn't exist yet.
  const viewsByCourseId = new Map<string, number>();
  try {
    const { data: viewRows, error: viewsError } = await supabase
      .from("resources")
      .select("course_id, views_count")
      .eq("status", "active");

    if (!viewsError && Array.isArray(viewRows)) {
      for (const row of viewRows as Array<{
        course_id?: string | null;
        views_count?: number | null;
      }>) {
        if (row.course_id && typeof row.views_count === "number" && row.views_count > 0) {
          viewsByCourseId.set(
            row.course_id,
            (viewsByCourseId.get(row.course_id) || 0) + row.views_count
          );
        }
      }
    }
  } catch {
    // Graceful no-op when views_count isn't present yet
  }

  const typedDepartments = (rawDepartments as DepartmentWithCourses[]) || [];
  let totalCourses = 0;
  let totalResources = 0;

  const departments: HomepageDepartmentSummary[] = typedDepartments.map((dept) => {
    const courses = (dept.courses || []).map((course) => {
      totalCourses += 1;
      const activeResources = (course.resources || []).filter(
        (r) => (r.status || "active") === "active"
      );
      totalResources += activeResources.length;

      const studyCount = activeResources.filter((r) => r.type !== "quiz").length;
      const quizResources = activeResources.filter(
        (r) => r.quiz_data && r.quiz_data.questions && r.quiz_data.questions.length > 0
      );
      const totalQuestions = quizResources.reduce(
        (sum, r) => sum + (r.quiz_data?.questions?.length || 0),
        0
      );

      return {
        id: course.id,
        department_id: course.department_id,
        course_code: course.course_code,
        title: course.title,
        slug: course.slug,
        description: course.description,
        display_order: course.display_order ?? 0,
        activeCount: activeResources.length,
        studyCount,
        quizCount: quizResources.length,
        totalQuestions,
        totalViews: viewsByCourseId.get(course.id) || 0,
      };
    });

    return {
      id: dept.id,
      university_id: dept.university_id,
      name: dept.name,
      slug: dept.slug,
      display_order: dept.display_order,
      created_at: dept.created_at,
      courses,
    };
  });

  return { departments, totalCourses, totalResources };
}

export default async function HomePage() {
  const { departments, totalCourses, totalResources } = await getHomepageCatalog();

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 sm:px-6 sm:py-6">
        {/* Dynamic Hero Section */}
        <HeroSection
          totalCourses={totalCourses > 0 ? totalCourses : 20}
          totalResources={totalResources > 0 ? totalResources : 130}
        />

        {/* Course Catalog & Department Sections */}
        <DepartmentGrid departments={departments} />
      </main>
      <Footer />
    </>
  );
}
