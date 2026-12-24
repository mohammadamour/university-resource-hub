const PROGRESS_STORAGE_KEY = "molakhasat:pdf-progress:v1";
const NIGHT_MODE_STORAGE_KEY = "molakhasat:pdf-night-mode:v1";
const MAX_TRACKED_FILES = 60;

interface SavedProgressEntry {
  page: number;
  updatedAt: number;
}

type ProgressMap = Record<string, SavedProgressEntry>;

function readProgressMap(): ProgressMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    return parsed as ProgressMap;
  } catch {
    return {};
  }
}

export function getSavedPdfPage(resourceId: string): number | null {
  if (!resourceId) return null;
  const entry = readProgressMap()[resourceId];
  if (!entry || typeof entry.page !== "number" || !Number.isFinite(entry.page)) {
    return null;
  }
  const page = Math.floor(entry.page);
  return page >= 1 ? page : null;
}

export function savePdfPage(resourceId: string, page: number): void {
  if (typeof window === "undefined" || !resourceId) return;
  const clamped = Math.max(1, Math.floor(page));
  try {
    const map = readProgressMap();
    map[resourceId] = { page: clamped, updatedAt: Date.now() };

    // Evict oldest entries once we exceed MAX_TRACKED_FILES so localStorage stays tiny
    const entries = Object.entries(map);
    if (entries.length > MAX_TRACKED_FILES) {
      entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0));
      const trimmed: ProgressMap = {};
      for (const [id, val] of entries.slice(0, MAX_TRACKED_FILES)) {
        trimmed[id] = val;
      }
      window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }

    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota / Safari private browsing write errors
  }
}

export function readAllLocalPdfProgress(): Array<{
  resourceId: string;
  lastPage: number;
  updatedAt: number;
}> {
  const map = readProgressMap();
  const out: Array<{ resourceId: string; lastPage: number; updatedAt: number }> = [];
  for (const [resourceId, entry] of Object.entries(map)) {
    if (
      resourceId &&
      entry &&
      typeof entry.page === "number" &&
      Number.isFinite(entry.page) &&
      entry.page >= 1
    ) {
      out.push({
        resourceId,
        lastPage: Math.floor(entry.page),
        updatedAt: typeof entry.updatedAt === "number" ? entry.updatedAt : Date.now(),
      });
    }
  }
  return out;
}

export function getPdfNightMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(NIGHT_MODE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function savePdfNightMode(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(NIGHT_MODE_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore private browsing errors
  }
}
