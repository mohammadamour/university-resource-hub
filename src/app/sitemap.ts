import type { MetadataRoute } from "next";
import { createPublicClient } from "@/lib/supabase/server";
import { SITE_URL } from "@/lib/constants";

// Refresh sitemap every 24 hours at the edge (newly edited courses also appear via on-demand revalidation)
export const revalidate = 86400;

const GUIDE_SLUGS = [
  "getting-started",
  "library-guide",
  "campus-wifi",
  "campus-cafes",
] as const;

interface SitemapCourseRow {
  slug: string;
  created_at: string;
  department: { slug: string } | Array<{ slug: string }> | null;
  resources: Array<{ status?: string | null; created_at: string }> | null;
}

/**
 * Dynamic `/sitemap.xml` generator.
 * Lists core informational routes, static freshman guides, and every active course page
 * that contains at least one approved resource (avoiding thin/empty page indexing).
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = SITE_URL.replace(/\/+$/, "");
  const now = new Date();
  const showPlacementExams = process.env.NEXT_PUBLIC_SHOW_PLACEMENT_EXAMS === "true";

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: `${baseUrl}/`,
      lastModified: now,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${baseUrl}/guides`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    ...GUIDE_SLUGS.map((slug) => ({
      url: `${baseUrl}/guides/${slug}`,
      lastModified: now,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
    {
      url: `${baseUrl}/about`,
      lastModified: now,
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: `${baseUrl}/terms`,
      lastModified: now,
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];

  try {
    const supabase = createPublicClient();
    const { data, error } = await supabase
      .from("courses")
      .select(
        `
        slug,
        created_at,
        department:departments (slug),
        resources (status, created_at)
      `
      )
      .order("display_order", { ascending: true });

    if (error || !data) {
      return staticEntries;
    }

    const courseEntriesBySlug = new Map<string, MetadataRoute.Sitemap[number]>();

    for (const course of data as unknown as SitemapCourseRow[]) {
      if (!course.slug) continue;

      const deptObj = Array.isArray(course.department)
        ? course.department[0]
        : course.department;
      const deptSlug = deptObj?.slug || "";

      // Match DepartmentGrid public visibility rules
      if (deptSlug === "english") continue;
      if (!showPlacementExams && (deptSlug === "placement-exams" || course.slug === "placement-exams")) {
        continue;
      }

      const activeResources = (course.resources || []).filter(
        (r) => (r.status || "active") === "active"
      );
      if (activeResources.length === 0) continue;

      // Use the newest active resource timestamp so Google prioritizes recently updated courses
      const latestTimestamp = activeResources.reduce((latest, r) => {
        const ts = new Date(r.created_at).getTime();
        return Number.isFinite(ts) && ts > latest ? ts : latest;
      }, new Date(course.created_at).getTime());

      const lastModified = Number.isFinite(latestTimestamp)
        ? new Date(latestTimestamp)
        : now;

      const existing = courseEntriesBySlug.get(course.slug);
      if (
        !existing ||
        (existing.lastModified instanceof Date &&
          lastModified.getTime() > existing.lastModified.getTime())
      ) {
        courseEntriesBySlug.set(course.slug, {
          url: `${baseUrl}/courses/${encodeURIComponent(course.slug)}`,
          lastModified,
          changeFrequency: "weekly",
          priority: 0.8,
        });
      }
    }

    return [...staticEntries, ...courseEntriesBySlug.values()];
  } catch (err) {
    console.warn("[sitemap] Failed to load dynamic course routes, returning static entries:", err);
    return staticEntries;
  }
}
