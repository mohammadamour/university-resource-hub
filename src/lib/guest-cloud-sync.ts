"use client";

import { getOrCreateGuestId } from "@/lib/guest-session";
import { readAllLocalPdfProgress } from "@/lib/pdf-reader-prefs";
import { listAllLocalAnnotations } from "@/lib/pdf-annotations";

export interface ClaimSummary {
  courses: number;
  resources: number;
  progress: number;
  annotationPages: number;
  quizzes: number;
}

const BOOKMARKS_KEY = "molakhasat:bookmarks:v1";

/**
 * Collects all local guest state (bookmarks, PDF reading positions, IndexedDB annotations,
 * and anonymous guest_session_id) and idempotently merges it into the signed-in account.
 */
export async function syncGuestDataToCloud(): Promise<ClaimSummary | null> {
  if (typeof window === "undefined") return null;

  let courseSlugs: string[] = [];
  let resourceIds: string[] = [];
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        courses?: unknown;
        resources?: Array<{ id?: unknown }>;
      };
      if (Array.isArray(parsed.courses)) {
        courseSlugs = parsed.courses.filter(
          (s): s is string => typeof s === "string" && s.length > 0
        );
      }
      if (Array.isArray(parsed.resources)) {
        resourceIds = parsed.resources
          .map((r) => (typeof r?.id === "string" ? r.id : ""))
          .filter(Boolean);
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const pdfProgress = readAllLocalPdfProgress();
  const localAnnotationDocs = await listAllLocalAnnotations();

  const annotationsPayload: Array<{
    resourceId: string;
    pageNum: number;
    annotations: unknown[];
    isStarred: boolean;
    updatedAt: number;
  }> = [];

  for (const doc of localAnnotationDocs) {
    const allPages = new Set<number>([
      ...Object.keys(doc.pages || {}).map(Number),
      ...(doc.starredPages || []),
    ]);
    for (const p of allPages) {
      if (!Number.isFinite(p) || p < 1) continue;
      const items = doc.pages?.[p] || [];
      const isStarred = (doc.starredPages || []).includes(p);
      if (items.length === 0 && !isStarred) continue;
      annotationsPayload.push({
        resourceId: doc.resourceId,
        pageNum: p,
        annotations: items,
        isStarred,
        updatedAt: doc.pageUpdatedAt?.[p] || doc.updatedAt || Date.now(),
      });
    }
  }

  const guestSessionId = getOrCreateGuestId();

  const res = await fetch("/api/auth/claim-guest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      guestSessionId,
      courseSlugs,
      resourceIds,
      pdfProgress,
      annotations: annotationsPayload.slice(0, 200),
    }),
  });

  if (!res.ok) return null;
  const json = (await res.json()) as { success?: boolean; claimed?: ClaimSummary };
  return json.success && json.claimed ? json.claimed : null;
}

export function getTotalClaimedCount(summary: ClaimSummary | null): number {
  if (!summary) return 0;
  return (
    summary.courses +
    summary.resources +
    summary.progress +
    summary.annotationPages +
    summary.quizzes
  );
}
