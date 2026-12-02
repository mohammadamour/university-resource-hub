import { notFound } from "next/navigation";
import type { Metadata } from "next";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import AdminTabs from "@/components/features/AdminTabs";
import AdminResourceManager, {
  type AdminResourceItem,
  type AdminCourseOption,
  type AdminDepartmentOption,
} from "@/components/features/AdminResourceManager";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyAdminSecret } from "@/lib/admin-auth";

export const metadata: Metadata = {
  title: "إدارة الموارد والمواد الدراسية | ملخصات",
  robots: {
    index: false,
    follow: false,
  },
};

interface AdminResourcesPageProps {
  searchParams: Promise<{ key?: string }>;
}

export default async function AdminResourcesPage({
  searchParams,
}: AdminResourcesPageProps) {
  const { key } = await searchParams;

  // Gate check: If ADMIN_SECRET is not configured or key doesn't match, return 404
  if (!verifyAdminSecret(key)) {
    notFound();
  }

  // Pre-fetch all resources with their courses, courses for filters, and departments
  const supabase = createAdminClient();

  const [resourcesResult, coursesResult, departmentsResult] = await Promise.all([
    supabase
      .from("resources")
      .select(`
        id,
        course_id,
        title,
        type,
        storage_url,
        file_size_bytes,
        status,
        created_at,
        quiz_data,
        is_featured,
        display_order,
        is_admin_uploaded,
        page_count,
        target_exam,
        academic_year,
        professor_name,
        author_name,
        description,
        external_platform,
        thumbnail_url,
        course:courses (
          id,
          title,
          slug,
          course_code,
          department:departments (name)
        )
      `)
      .order("created_at", { ascending: false }),

    supabase
      .from("courses")
      .select(`
        id,
        department_id,
        title,
        slug,
        course_code,
        description,
        display_order,
        department:departments (name)
      `)
      .order("title"),

    supabase
      .from("departments")
      .select("id, name, slug")
      .order("display_order"),
  ]);

  const resources = (resourcesResult.data || []) as unknown as AdminResourceItem[];
  const courses = (coursesResult.data || []) as unknown as AdminCourseOption[];
  const departments = (departmentsResult.data || []) as unknown as AdminDepartmentOption[];

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-12" dir="rtl">
        {/* Navigation Tabs preserving key */}
        <AdminTabs
          activeTab="resources"
          adminSecret={key!}
          resourceCount={resources.length}
        />

        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl text-foreground">
            لوحة إدارة وتعديل الموارد المرفوعة
          </h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            إدارة المذكرات والملخصات المرفوعة، تعديل العناوين، إعادة تخصيص المواد، والحذف الذري من التخزين السحابي وقاعدة البيانات.
          </p>
        </div>

        {/* Manager Table & Interactions */}
        <AdminResourceManager
          initialResources={resources}
          courses={courses}
          departments={departments}
          adminSecret={key!}
        />
      </main>
      <Footer />
    </>
  );
}
