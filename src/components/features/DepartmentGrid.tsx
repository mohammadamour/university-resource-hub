"use client";

import { useState, useMemo, useEffect } from "react";
import type {
  HomepageDepartmentSummary,
  HomepageCourseSummary,
} from "@/types/database";
import Card, { CardBadge } from "@/components/ui/Card";
import {
  useBookmarks,
  toggleSavedCourse,
  syncSavedCourseMeta,
} from "@/lib/bookmarks";
import { track } from "@/lib/analytics";
import { matchesCourseSearch } from "@/lib/course-search";

function buildCourseBadges(course: HomepageCourseSummary): CardBadge[] {
  const badges: CardBadge[] = [];
  if (course.studyCount > 0) {
    badges.push({
      text: `${course.studyCount} ${course.studyCount === 1 || course.studyCount >= 11 ? "ملف" : "ملفات"}`,
      variant: "accent",
      icon: "📄",
    });
  }
  if (course.quizCount > 0) {
    badges.push({
      text: `${course.quizCount} كويز • ${course.totalQuestions} س`,
      variant: "emerald",
      icon: "✨",
    });
  }
  if (course.studyCount === 0 && course.quizCount === 0) {
    badges.push({
      text: "قيد الإعداد ⏳",
      variant: "muted",
    });
  }
  return badges;
}

interface DepartmentGridProps {
  departments: HomepageDepartmentSummary[];
}

function isItDepartment(slug: string): boolean {
  return slug === "it" || slug === "it-department" || slug.startsWith("it-");
}

function isRequirementsDepartment(slug: string): boolean {
  return slug === "university-requirements" || slug.includes("requirement");
}

function isElectivesDepartment(slug: string): boolean {
  return slug === "university-electives" || slug.includes("elective") || slug === "other";
}

function getDepartmentShortLabel(dept: { slug: string; name: string }): string {
  if (isItDepartment(dept.slug)) return "مواد IT";
  if (isRequirementsDepartment(dept.slug)) return "إجباري جامعة";
  if (isElectivesDepartment(dept.slug)) return "اختياري جامعة / أخرى";
  if (dept.slug === "placement-exams") return "امتحانات المستوى";
  return dept.name;
}

/**
 * Smart course ordering:
 * 1. Populated courses before empty ones.
 * 2. Popularity (`totalViews` DESC) when counter data is available.
 * 3. Curated academic level (`display_order > 0` ASC, so freshman staples surface first).
 * 4. Content richness (`activeCount + quizCount` DESC).
 * 5. Arabic alphabetical tie-breaker.
 */
function sortCourses(courses: HomepageCourseSummary[]): HomepageCourseSummary[] {
  return [...(courses || [])].sort((a, b) => {
    if (a.activeCount > 0 && b.activeCount === 0) return -1;
    if (a.activeCount === 0 && b.activeCount > 0) return 1;

    if (a.totalViews !== b.totalViews) {
      return b.totalViews - a.totalViews;
    }

    const aOrder = a.display_order > 0 ? a.display_order : Number.MAX_SAFE_INTEGER;
    const bOrder = b.display_order > 0 ? b.display_order : Number.MAX_SAFE_INTEGER;
    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }

    const aRichness = a.activeCount + a.quizCount;
    const bRichness = b.activeCount + b.quizCount;
    if (aRichness !== bRichness) {
      return bRichness - aRichness;
    }

    return a.title.localeCompare(b.title, "ar");
  });
}

/**
 * DepartmentGrid Component
 *
 * Features:
 * 1. Pinned "📌 موادي" section surfaced at top of homepage when the student has saved courses.
 * 2. Toggleable department filter pills.
 * 3. Instant bilingual (Arabic + English + code) search bar (`>= 16px` to prevent iOS zoom).
 * 4. Smart popularity + freshman-first course ordering.
 * 5. High-density 2-column mobile course grid.
 */
export default function DepartmentGrid({ departments }: DepartmentGridProps) {
  const SHOW_PLACEMENT_EXAMS =
    process.env.NEXT_PUBLIC_SHOW_PLACEMENT_EXAMS === "true";

  // Only show courses with at least one active resource so the catalog stays populated
  const visibleDepartments = useMemo(() => {
    return departments
      .map((dept) => ({
        ...dept,
        courses: (dept.courses || []).filter((course) => course.activeCount > 0),
      }))
      .filter(
        (dept) =>
          (SHOW_PLACEMENT_EXAMS || dept.slug !== "placement-exams") &&
          dept.slug !== "english" &&
          (dept.courses.length > 0 || dept.slug === "placement-exams")
      );
  }, [departments, SHOW_PLACEMENT_EXAMS]);

  const { courses: savedCourseSlugs } = useBookmarks();

  const savedCourseSlugSet = useMemo(
    () => new Set(savedCourseSlugs),
    [savedCourseSlugs]
  );

  // Backfill Arabic titles & codes for any pinned slugs saved before metadata caching
  useEffect(() => {
    if (savedCourseSlugs.length === 0) return;
    const flatCatalog = visibleDepartments.flatMap((dept) =>
      (dept.courses || []).map((course) => ({
        slug: course.slug,
        title: course.title,
        courseCode: course.course_code,
      }))
    );
    syncSavedCourseMeta(flatCatalog);
  }, [savedCourseSlugs, visibleDepartments]);

  const [activeDeptId, setActiveDeptId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");

  const trimmedQuery = searchQuery.trim();
  const hasSearchQuery = trimmedQuery.length > 0;

  const activeDept = useMemo(() => {
    if (!activeDeptId) return null;
    return visibleDepartments.find((d) => d.id === activeDeptId) || null;
  }, [visibleDepartments, activeDeptId]);

  const departmentsToRender = useMemo(() => {
    const base = activeDept ? [activeDept] : visibleDepartments;
    if (!hasSearchQuery) return base;

    return base
      .map((dept) => ({
        ...dept,
        courses: dept.courses.filter((course) =>
          matchesCourseSearch(course, trimmedQuery)
        ),
      }))
      .filter((dept) => dept.courses.length > 0);
  }, [activeDept, visibleDepartments, hasSearchQuery, trimmedQuery]);

  // Resolve pinned courses in pin-order (most recently pinned first) for "📌 موادي"
  const pinnedCourses = useMemo(() => {
    if (savedCourseSlugs.length === 0) return [];
    const bySlug = new Map<
      string,
      { course: HomepageCourseSummary; deptLabel: string }
    >();
    for (const dept of visibleDepartments) {
      const label = getDepartmentShortLabel(dept);
      for (const course of dept.courses) {
        if (!bySlug.has(course.slug)) {
          bySlug.set(course.slug, { course, deptLabel: label });
        }
      }
    }

    const ordered: Array<{ course: HomepageCourseSummary; deptLabel: string }> =
      [];
    for (const slug of savedCourseSlugs) {
      const match = bySlug.get(slug);
      if (match) ordered.push(match);
    }
    return ordered;
  }, [savedCourseSlugs, visibleDepartments]);

  const totalCoursesCount = useMemo(() => {
    return visibleDepartments.reduce(
      (sum, dept) => sum + (dept.courses?.length || 0),
      0
    );
  }, [visibleDepartments]);

  const totalMatchingCourses = useMemo(() => {
    return departmentsToRender.reduce(
      (sum, dept) => sum + (dept.courses?.length || 0),
      0
    );
  }, [departmentsToRender]);

  const renderCourseCard = (
    course: HomepageCourseSummary,
    deptLabel: string,
    source: "homepage_card" | "pinned_section"
  ) => (
    <Card
      key={`${source}-${course.id}`}
      href={`/courses/${course.slug}`}
      slug={course.slug}
      title={course.title}
      courseCode={course.course_code}
      departmentLabel={deptLabel}
      badges={buildCourseBadges(course)}
      isPinned={savedCourseSlugSet.has(course.slug)}
      onTogglePin={() => {
        const nowPinned = toggleSavedCourse(course.slug, {
          title: course.title,
          courseCode: course.course_code,
        });
        track({
          eventType: nowPinned ? "course_pin" : "course_unpin",
          courseId: course.id,
          courseSlug: course.slug,
          metadata: {
            source,
            course_title: course.title,
          },
        });
      }}
    />
  );

  if (visibleDepartments.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-muted-foreground">
          لا توجد أقسام متاحة حالياً. ترقبوا التحديثات! 🚀
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-10">
      {/* ─── 1. Filter Tab Pills + Instant Bilingual Search ────────────────────── */}
      <div className="flex flex-col gap-3.5">
        <div
          role="tablist"
          aria-label="أقسام المواد الدراسية"
          className="flex flex-wrap gap-2 sm:gap-2.5"
        >
          {visibleDepartments.map((dept) => {
            const isActive = dept.id === activeDeptId;
            const label = getDepartmentShortLabel(dept);
            const count = dept.courses.length;

            return (
              <button
                key={dept.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => {
                  const isClearing = activeDeptId === dept.id;
                  setActiveDeptId((prev) => (prev === dept.id ? null : dept.id));
                  track({
                    eventType: "department_filter",
                    metadata: {
                      department_slug: dept.slug,
                      action: isClearing ? "clear" : "select",
                    },
                  });
                }}
                className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-xs sm:text-[15px] font-semibold transition-all cursor-pointer border-[1.5px] ${
                  isActive
                    ? "bg-btn text-btn-ink border-btn shadow-sm"
                    : "bg-surface text-ink border-line hover:border-ink/40"
                }`}
              >
                <span>{label}</span>
                {count > 0 && (
                  <span
                    className={`min-w-[22px] h-[22px] rounded-full px-1.5 text-[11.5px] flex items-center justify-center font-semibold ${
                      isActive
                        ? "bg-white/18 text-btn-ink"
                        : "bg-black/[0.06] text-muted"
                    }`}
                  >
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Instant Bilingual Search Input (>= 16px text-base prevents iOS auto-zoom) */}
        {totalCoursesCount > 0 && (
          <div className="w-full max-w-md">
            <label htmlFor="course-bilingual-search" className="sr-only">
              ابحث عن مادة بالعربي أو الإنجليزي
            </label>
            <div className="relative">
              <div className="pointer-events-none absolute inset-y-0 start-0 flex items-center ps-3.5 text-muted">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="M20 20l-3.5-3.5" />
                </svg>
              </div>
              <input
                id="course-bilingual-search"
                type="search"
                inputMode="search"
                enterKeyHint="search"
                autoComplete="off"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  activeDept
                    ? `ابحث في ${getDepartmentShortLabel(activeDept)} (عربي أو English)...`
                    : `ابحث عن مادة (${totalCoursesCount} مادة · مثال: برمجة، oop، calc)...`
                }
                className="w-full rounded-[14px] border border-line bg-surface py-2.5 ps-10 pe-10 text-base font-medium text-ink placeholder:text-muted/75 shadow-xs transition-all hover:border-ink/40 focus:border-ink focus:outline-none focus:ring-2 focus:ring-ink/10"
              />
              {hasSearchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="مسح البحث"
                  className="absolute inset-y-0 end-0 flex items-center pe-3 text-xs font-bold text-muted hover:text-ink cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
            {hasSearchQuery && (
              <p className="mt-1.5 text-xs text-muted">
                {totalMatchingCourses > 0
                  ? `${totalMatchingCourses} ${totalMatchingCourses === 1 || totalMatchingCourses >= 11 ? "مادة مطابقة" : "مواد مطابقة"}`
                  : "لا توجد مواد مطابقة لبحثك"}
              </p>
            )}
          </div>
        )}
      </div>

      {/* ─── 2. Pinned "My Courses" Section (Zero-login localStorage) ───────────── */}
      {pinnedCourses.length > 0 && !activeDept && !hasSearchQuery && (
        <section
          aria-label="موادي المثبتة"
          className="space-y-4 rounded-[24px] border border-hi/60 bg-hi/10 p-4 sm:p-5"
        >
          <div className="flex items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-[22px] sm:text-[26px] font-bold text-ink leading-tight flex items-center gap-2">
                <span>📌</span>
                <span>موادي</span>
                <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-hi px-2 font-mono text-xs font-bold text-ink">
                  {pinnedCourses.length}
                </span>
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-muted">
                موادك المثبتة على هذا الجهاز للوصول السريع.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
            {pinnedCourses.map(({ course, deptLabel }) =>
              renderCourseCard(course, deptLabel, "pinned_section")
            )}
          </div>
        </section>
      )}

      {/* ─── 3. Department Sections ───────────────────────────────────────────── */}
      <div className="space-y-10">
        {departmentsToRender.length === 0 && hasSearchQuery ? (
          <div className="rounded-[22px] border border-dashed border-line bg-surface p-8 text-center space-y-3">
            <p className="font-heading text-lg font-bold text-ink">
              لم نجد مادة باسم &ldquo;{trimmedQuery}&rdquo;
            </p>
            <p className="text-xs sm:text-sm text-muted">
              جرّب البحث بكلمة أبسط أو بالرمز الإنجليزي مثل <code className="font-mono">oop</code> أو <code className="font-mono">calc</code>.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("");
                setActiveDeptId(null);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-btn px-4 py-2 text-xs font-bold text-btn-ink hover:opacity-90 active:scale-95 transition-all cursor-pointer"
            >
              عرض جميع المواد ({totalCoursesCount})
            </button>
          </div>
        ) : (
          departmentsToRender.map((dept) => {
            const sorted = sortCourses(dept.courses);
            const deptLabel = getDepartmentShortLabel(dept);

            return (
              <section key={dept.id} className="space-y-4">
                {/* Section Header */}
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <h2 className="font-heading text-[26px] sm:text-[30px] font-bold text-ink leading-tight">
                      {dept.name}
                    </h2>
                    <p className="mt-1 text-sm sm:text-[15px] text-muted">
                      {dept.slug === "placement-exams"
                        ? "نماذج ومواد تدريبية لجميع امتحانات الكفاءة"
                        : `${dept.courses.length} مادة دراسية متاحة`}
                    </p>
                  </div>
                  {activeDeptId && (
                    <button
                      type="button"
                      onClick={() => setActiveDeptId(null)}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs font-medium text-muted hover:border-ink/30 hover:text-ink transition-colors cursor-pointer"
                    >
                      <span>✕</span>
                      <span>عرض الكل</span>
                    </button>
                  )}
                </div>

                {/* Course Grid */}
                {dept.slug === "placement-exams" ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
                    <Card
                      key="mock-placement"
                      href="/courses/placement-exams"
                      slug="placement-exams"
                      title="امتحانات المستوى"
                      courseCode={null}
                      departmentLabel="امتحانات"
                      description="نماذج ومواد تحضيرية لجميع امتحانات الكفاءة (عربي، إنجليزي، حاسوب)"
                    />
                  </div>
                ) : sorted.length > 0 ? (
                  <div className="grid grid-cols-2 gap-2.5 sm:gap-4 md:grid-cols-3">
                    {sorted.map((course) =>
                      renderCourseCard(course, deptLabel, "homepage_card")
                    )}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-line p-8 text-center bg-surface/40">
                    <p className="text-sm text-muted">
                      قريباً — يتم تجهيز المحتوى لهذا القسم ✨
                    </p>
                  </div>
                )}
              </section>
            );
          })
        )}
      </div>
    </div>
  );
}
