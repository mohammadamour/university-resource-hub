import type { HomepageCourseSummary } from "@/types/database";

/**
 * Common student shorthand / English aliases mapped to course slugs so searches
 * like "c++", "oop", "calc", "db", or "it" match Arabic course titles instantly.
 */
const COURSE_ALIAS_SLUGS: Record<string, string[]> = {
  "c++": ["programming-1", "programming-2"],
  cpp: ["programming-1", "programming-2"],
  oop: ["oop", "programming-2"],
  java: ["oop", "visual-programming"],
  csharp: ["visual-programming"],
  "c#": ["visual-programming"],
  sql: ["database-applications"],
  db: ["database-applications"],
  dbms: ["database-applications"],
  calc: ["calculus-1"],
  math: ["calculus-1", "discrete-math", "linear-algebra", "probability-statistics"],
  stat: ["probability-statistics"],
  stats: ["probability-statistics"],
  ds: ["data-structures"],
  algo: ["algorithms"],
  os: ["operating-systems"],
  net: ["computer-networks", "networks-data-communication"],
  networks: ["computer-networks", "networks-data-communication"],
  sec: ["information-security", "cybersecurity-ai"],
  cyber: ["information-security", "cybersecurity-ai"],
  ai: ["ai", "cybersecurity-ai"],
  hci: ["human-computer-interaction"],
  se: ["software-engineering-fundamentals", "systems-analysis-design"],
  sad: ["systems-analysis-design"],
  it: ["intro-to-it"],
  iot: ["iot"],
  python: ["data-science-programming"],
  dsprog: ["data-science-programming"],
};

/**
 * Normalizes Arabic & English text for forgiving bilingual search matching:
 * strips Arabic diacritics, unifies alef/taa marbuta/alef maksura, and collapses separators.
 */
export function normalizeCourseSearchText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Returns true if every whitespace-separated search token matches the course's
 * Arabic title, English slug, course code, description, or shorthand alias.
 */
export function matchesCourseSearch(
  course: HomepageCourseSummary,
  rawQuery: string
): boolean {
  const normalizedQuery = normalizeCourseSearchText(rawQuery);
  if (!normalizedQuery) return true;

  const haystack = normalizeCourseSearchText(
    [
      course.title,
      course.slug.replace(/-/g, " "),
      course.course_code || "",
      course.description || "",
    ].join(" ")
  );

  const tokens = normalizedQuery.split(" ").filter(Boolean);
  return tokens.every((token) => {
    if (haystack.includes(token)) return true;
    const aliasSlugs = COURSE_ALIAS_SLUGS[token];
    return Boolean(aliasSlugs && aliasSlugs.includes(course.slug));
  });
}
