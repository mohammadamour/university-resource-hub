import type { Metadata } from "next";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import ProfileCockpit, {
  type CockpitAnnotatedFile,
  type CockpitContribution,
  type CockpitPinnedCourse,
  type CockpitProfile,
  type CockpitQuizAttempt,
  type CockpitRecentRead,
  type CockpitSavedResource,
  type CockpitWeakTopic,
} from "@/components/features/ProfileCockpit";
import { createClient } from "@/lib/supabase/server";

// Strictly dynamic — /profile is per-user and must never be cached in static ISR
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "حسابي الدراسي",
  robots: { index: false, follow: false },
};

function unwrapOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? value[0] ?? null : value;
}

export default async function ProfilePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col bg-background">
        <Header />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-8">
          <ProfileCockpit
            isAuthenticated={false}
            profile={null}
            pinnedCourses={[]}
            savedResources={[]}
            recentReads={[]}
            cloudAnnotatedFiles={[]}
            weakTopics={[]}
            recentAttempts={[]}
            contributions={[]}
          />
        </main>
        <Footer />
      </div>
    );
  }

  let pendingMigration = false;

  // Fetch core user-scoped datasets in parallel (RLS protects every table)
  const [
    profileRes,
    bookmarksRes,
    progressRes,
    annotationsRes,
    attemptsRes,
    contributionsRes,
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("id, display_name, avatar_url, major_slug, academic_level, role")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("bookmarks")
      .select(
        "course_id, resource_id, courses(id, slug, title, course_code, midterm_exam_date, final_exam_date), resources(id, title, type, courses(slug, title))"
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: false }),
    supabase
      .from("pdf_progress")
      .select(
        "resource_id, last_page, total_pages, updated_at, resources(id, title, courses(slug, title))"
      )
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .limit(6),
    supabase
      .from("pdf_annotations")
      .select(
        "resource_id, annotations, is_starred, resources(id, title, courses(slug, title))"
      )
      .eq("user_id", user.id),
    supabase
      .from("quiz_attempts")
      .select(
        "id, course_id, score, total_questions, score_percentage, completed_at, courses(slug, title)"
      )
      .eq("user_id", user.id)
      .order("completed_at", { ascending: false })
      .limit(15),
    supabase
      .from("resources")
      .select(
        "id, title, status, views_count, downloads_count, created_at, courses(slug, title)"
      )
      .eq("uploaded_by", user.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  if (
    progressRes.error?.code === "42P01" ||
    annotationsRes.error?.code === "42P01"
  ) {
    pendingMigration = true;
  }

  const profileData = profileRes.data;
  const profile: CockpitProfile = {
    id: user.id,
    email: user.email ?? null,
    displayName:
      profileData?.display_name ||
      (user.user_metadata?.full_name as string | undefined) ||
      (user.user_metadata?.name as string | undefined) ||
      "",
    avatarUrl:
      profileData?.avatar_url ||
      (user.user_metadata?.avatar_url as string | undefined) ||
      (user.user_metadata?.picture as string | undefined) ||
      null,
    majorSlug: profileData?.major_slug || "",
    academicLevel: profileData?.academic_level || "",
    role: profileData?.role || "user",
  };

  // Normalize bookmarks into pinned courses & saved resources
  const pinnedCourses: CockpitPinnedCourse[] = [];
  const savedResources: CockpitSavedResource[] = [];
  for (const row of bookmarksRes.data || []) {
    const course = unwrapOne(
      row.courses as
        | {
            id: string;
            slug: string;
            title: string;
            course_code: string | null;
            midterm_exam_date: string | null;
            final_exam_date: string | null;
          }
        | Array<{
            id: string;
            slug: string;
            title: string;
            course_code: string | null;
            midterm_exam_date: string | null;
            final_exam_date: string | null;
          }>
        | null
    );
    if (course && row.course_id) {
      pinnedCourses.push({
        id: course.id,
        slug: course.slug,
        title: course.title,
        courseCode: course.course_code,
        midtermDate: course.midterm_exam_date,
        finalDate: course.final_exam_date,
      });
    }

    const res = unwrapOne(
      row.resources as
        | {
            id: string;
            title: string;
            type: string;
            courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
          }
        | Array<{
            id: string;
            title: string;
            type: string;
            courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
          }>
        | null
    );
    if (res && row.resource_id) {
      const parentCourse = unwrapOne(res.courses);
      if (parentCourse) {
        savedResources.push({
          id: res.id,
          title: res.title,
          type: res.type,
          courseSlug: parentCourse.slug,
          courseTitle: parentCourse.title,
        });
      }
    }
  }

  // Normalize recent PDF reads
  const recentReads: CockpitRecentRead[] = [];
  if (!progressRes.error) {
    for (const row of progressRes.data || []) {
      const res = unwrapOne(
        row.resources as
          | {
              id: string;
              title: string;
              courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
            }
          | Array<{
              id: string;
              title: string;
              courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
            }>
          | null
      );
      const parentCourse = res ? unwrapOne(res.courses) : null;
      if (res && parentCourse) {
        recentReads.push({
          resourceId: res.id,
          title: res.title,
          courseSlug: parentCourse.slug,
          courseTitle: parentCourse.title,
          lastPage: row.last_page,
          totalPages: row.total_pages,
          updatedAt: row.updated_at,
        });
      }
    }
  }

  // Group cloud-synced PDF annotations by resource
  const annotatedMap = new Map<string, CockpitAnnotatedFile>();
  if (!annotationsRes.error) {
    for (const row of annotationsRes.data || []) {
      const res = unwrapOne(
        row.resources as
          | {
              id: string;
              title: string;
              courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
            }
          | Array<{
              id: string;
              title: string;
              courses: { slug: string; title: string } | Array<{ slug: string; title: string }> | null;
            }>
          | null
      );
      const parentCourse = res ? unwrapOne(res.courses) : null;
      if (!res || !parentCourse) continue;

      const count = Array.isArray(row.annotations) ? row.annotations.length : 0;
      const star = row.is_starred ? 1 : 0;
      if (count === 0 && star === 0) continue;

      const existing = annotatedMap.get(res.id);
      if (existing) {
        existing.annotationCount += count;
        existing.starredCount += star;
      } else {
        annotatedMap.set(res.id, {
          resourceId: res.id,
          title: res.title,
          courseSlug: parentCourse.slug,
          courseTitle: parentCourse.title,
          annotationCount: count,
          starredCount: star,
          source: "cloud",
        });
      }
    }
  }

  // Normalize quiz attempts + compute weak topics from quiz_attempt_answers
  const attemptMetaMap = new Map<
    string,
    { courseId: string; courseSlug: string; courseTitle: string }
  >();
  const recentAttempts: CockpitQuizAttempt[] = [];
  for (const row of attemptsRes.data || []) {
    const c = unwrapOne(
      row.courses as
        | { slug: string; title: string }
        | Array<{ slug: string; title: string }>
        | null
    );
    if (!c) continue;
    attemptMetaMap.set(row.id, {
      courseId: row.course_id,
      courseSlug: c.slug,
      courseTitle: c.title,
    });
    recentAttempts.push({
      id: row.id,
      courseSlug: c.slug,
      courseTitle: c.title,
      score: row.score,
      totalQuestions: row.total_questions,
      scorePercentage: row.score_percentage,
      completedAt: row.completed_at,
    });
  }

  const weakTopics: CockpitWeakTopic[] = [];
  if (recentAttempts.length > 0) {
    const attemptIds = recentAttempts.map((a) => a.id);
    const { data: answersData } = await supabase
      .from("quiz_attempt_answers")
      .select("attempt_id, topic, is_correct")
      .in("attempt_id", attemptIds);

    const bucketMap = new Map<
      string,
      {
        courseId: string;
        courseSlug: string;
        courseTitle: string;
        topic: string;
        total: number;
        correct: number;
      }
    >();

    for (const ans of answersData || []) {
      const topic = (ans.topic || "").trim();
      const meta = attemptMetaMap.get(ans.attempt_id);
      if (!topic || !meta) continue;
      const key = `${meta.courseId}::${topic}`;
      const existing = bucketMap.get(key) || {
        courseId: meta.courseId,
        courseSlug: meta.courseSlug,
        courseTitle: meta.courseTitle,
        topic,
        total: 0,
        correct: 0,
      };
      existing.total += 1;
      if (ans.is_correct) existing.correct += 1;
      bucketMap.set(key, existing);
    }

    for (const b of bucketMap.values()) {
      const pct = Math.round((b.correct / b.total) * 100);
      if (pct < 80) {
        weakTopics.push({
          courseId: b.courseId,
          courseSlug: b.courseSlug,
          courseTitle: b.courseTitle,
          topic: b.topic,
          totalAnswered: b.total,
          correctCount: b.correct,
          accuracyPct: pct,
        });
      }
    }
    weakTopics.sort((a, b) => a.accuracyPct - b.accuracyPct);
  }

  // Normalize user's contributions
  const contributions: CockpitContribution[] = [];
  for (const row of contributionsRes.data || []) {
    const c = unwrapOne(
      row.courses as
        | { slug: string; title: string }
        | Array<{ slug: string; title: string }>
        | null
    );
    if (!c) continue;
    contributions.push({
      id: row.id,
      title: row.title,
      status: row.status || "active",
      courseSlug: c.slug,
      courseTitle: c.title,
      viewsCount: row.views_count || 0,
      downloadsCount: row.downloads_count || 0,
      createdAt: row.created_at,
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Header />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
        <ProfileCockpit
          isAuthenticated
          profile={profile}
          pinnedCourses={pinnedCourses}
          savedResources={savedResources}
          recentReads={recentReads}
          cloudAnnotatedFiles={Array.from(annotatedMap.values())}
          weakTopics={weakTopics.slice(0, 6)}
          recentAttempts={recentAttempts}
          contributions={contributions}
          pendingMigration={pendingMigration}
        />
      </main>
      <Footer />
    </div>
  );
}
