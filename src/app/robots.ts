import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

/**
 * Dynamic `/robots.txt` generator.
 * Permits indexing across all public course, guide, and info routes while excluding
 * administrative endpoints, API routes, and raw shortlink redirects.
 */
export default function robots(): MetadataRoute.Robots {
  const baseUrl = SITE_URL.replace(/\/+$/, "");

  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin/", "/api/", "/r/"],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
