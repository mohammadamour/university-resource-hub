export type CourseModalState =
  | { type: "none" }
  | { type: "pdf"; fileId: string; page: number | null }
  | { type: "quiz"; fileId: string | null };

const MODAL_STATE_KEY = "molakhasatModal";

/**
 * Parses modal deep-link query params from a URL search string.
 * Supports `?modal=pdf&file=<id>(&page=<N>)` and `?modal=quiz(&file=<id>)`.
 */
export function parseCourseModalFromSearch(search: string): CourseModalState {
  const params = new URLSearchParams(search);
  const modal = params.get("modal");
  const fileId = params.get("file")?.trim() || null;

  if (modal === "pdf" && fileId) {
    const rawPage = params.get("page");
    const parsedPage = rawPage ? Number.parseInt(rawPage, 10) : NaN;
    return {
      type: "pdf",
      fileId,
      page: Number.isFinite(parsedPage) && parsedPage >= 1 ? parsedPage : null,
    };
  }

  if (modal === "quiz") {
    return {
      type: "quiz",
      fileId,
    };
  }

  return { type: "none" };
}

/**
 * Builds a course URL with updated modal params while preserving unrelated
 * tracking params (`utm_source`, `ref`, etc.).
 */
export function buildCourseModalUrl(
  currentHref: string,
  nextModal: CourseModalState
): string {
  const url = new URL(currentHref);
  url.searchParams.delete("modal");
  url.searchParams.delete("file");
  url.searchParams.delete("page");

  if (nextModal.type === "pdf") {
    url.searchParams.set("modal", "pdf");
    url.searchParams.set("file", nextModal.fileId);
    if (nextModal.page && nextModal.page > 1) {
      url.searchParams.set("page", String(nextModal.page));
    }
    url.hash = "";
  } else if (nextModal.type === "quiz") {
    url.searchParams.set("modal", "quiz");
    if (nextModal.fileId) {
      url.searchParams.set("file", nextModal.fileId);
    }
    url.hash = "";
  }

  return `${url.pathname}${url.search}${url.hash}`;
}

function withModalHistoryFlag(
  currentState: unknown,
  modalType: CourseModalState["type"]
): Record<string, unknown> {
  const base =
    currentState && typeof currentState === "object"
      ? { ...(currentState as Record<string, unknown>) }
      : {};
  if (modalType === "none") {
    delete base[MODAL_STATE_KEY];
  } else {
    base[MODAL_STATE_KEY] = modalType;
  }
  return base;
}

/**
 * Pushes a new browser history entry when opening a modal inside the course page,
 * preserving Next.js App Router internal history keys.
 */
export function pushCourseModalHistory(nextModal: CourseModalState): void {
  if (typeof window === "undefined") return;
  const nextUrl = buildCourseModalUrl(window.location.href, nextModal);
  const nextState = withModalHistoryFlag(window.history.state, nextModal.type);
  window.history.pushState(nextState, "", nextUrl);
}

/**
 * Replaces the current history entry (used when swapping PDF -> Quiz or
 * closing a direct deep-linked URL that has no prior course entry in tab history).
 */
export function replaceCourseModalHistory(nextModal: CourseModalState): void {
  if (typeof window === "undefined") return;
  const nextUrl = buildCourseModalUrl(window.location.href, nextModal);
  const nextState = withModalHistoryFlag(window.history.state, nextModal.type);
  window.history.replaceState(nextState, "", nextUrl);
}

/**
 * Safely closes a modal:
 * - If this tab opened the modal via `pushCourseModalHistory`, calls `history.back()`
 *   so `popstate` closes it without leaving a dead forward entry.
 * - If the student landed directly via a shared link (`?modal=...`), replaces the URL
 *   and invokes `onDirectEntryClose` instead of `history.back()` (which would eject them).
 */
export function closeCourseModalHistory(onDirectEntryClose: () => void): void {
  if (typeof window === "undefined") {
    onDirectEntryClose();
    return;
  }

  const state = window.history.state as Record<string, unknown> | null;
  if (state && state[MODAL_STATE_KEY]) {
    window.history.back();
    return;
  }

  replaceCourseModalHistory({ type: "none" });
  onDirectEntryClose();
}

/**
 * Updates `&page=X` in-place via `replaceState` (safe to call from a debounced effect).
 * Omits `page` on Page 1 so shared links stay clean until scrolled past Page 1.
 */
export function syncPdfPageInUrl(fileId: string, page: number): void {
  if (typeof window === "undefined") return;
  const current = parseCourseModalFromSearch(window.location.search);
  if (current.type !== "pdf" || current.fileId !== fileId) return;

  const normalizedPage = page > 1 ? Math.floor(page) : null;
  if (current.page === normalizedPage) return;

  const nextUrl = buildCourseModalUrl(window.location.href, {
    type: "pdf",
    fileId,
    page: normalizedPage,
  });
  window.history.replaceState(window.history.state, "", nextUrl);
}
