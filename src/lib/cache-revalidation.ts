import { revalidatePath } from "next/cache";

/**
 * Normalizes a Supabase joined `course:courses(slug)` relation (object or 1-element array)
 * into a course slug string or null.
 */
export function extractCourseSlug(course: unknown): string | null {
  if (!course || typeof course !== "object") return null;
  if (Array.isArray(course)) {
    const first = course[0] as { slug?: unknown } | undefined;
    return typeof first?.slug === "string" && first.slug ? first.slug : null;
  }
  const slug = (course as { slug?: unknown }).slug;
  return typeof slug === "string" && slug ? slug : null;
}

/**
 * Invalidates the homepage catalog and ONLY the affected course page when a slug
 * is known, avoiding blanket invalidation of all ~44 course pages on every edit.
 */
export function revalidateCourseAndHome(courseSlug?: string | null): void {
  revalidatePath("/");
  if (courseSlug) {
    revalidatePath(`/courses/${courseSlug}`);
  } else {
    revalidatePath("/courses/[slug]", "page");
  }
}
