/**
 * Layered PDF Annotation Engine — Types, Coordinate Math, IndexedDB Guest Store,
 * and Optional Cloud Sync Helpers.
 *
 * WHY IndexedDB (not localStorage)?
 * Freehand highlighter/pen stroke arrays can exceed localStorage's ~5 MB cap
 * after annotating just a few lecture decks. IndexedDB gives generous async
 * storage offline for guests before they ever create an account.
 *
 * WHY normalized [0..1] coordinates relative to native viewport (extraRotation = 0)?
 * Phones, tablets, and desktops zoom and resize constantly — normalized coordinates
 * guarantee highlights and sticky notes stay locked to the exact textbook line
 * regardless of DPR, screen width, zoom level, or 90-degree manual rotation.
 */

export type AnnotationTool = "select" | "highlight" | "pen" | "note" | "eraser";
export type NoteColor = "yellow" | "teal" | "rose";
export type ExtraRotation = 0 | 90 | 180 | 270;

export interface NormalizedPoint {
  x: number; // 0..1 relative to native page width (with PDF native /Rotate applied)
  y: number; // 0..1 relative to native page height
}

export interface StrokeAnnotation {
  id: string;
  kind: "stroke";
  tool: "pen" | "highlight";
  color: string;
  widthRatio: number; // Relative to page width (e.g. 0.004 pen, 0.028 highlight)
  opacity: number;
  points: NormalizedPoint[];
  createdAt: number;
}

export interface NoteAnnotation {
  id: string;
  kind: "note";
  x: number; // 0..1
  y: number; // 0..1
  text: string;
  color: NoteColor;
  createdAt: number;
}

export type PageAnnotation = StrokeAnnotation | NoteAnnotation;

export interface ResourceAnnotationDoc {
  resourceId: string;
  schemaVersion: 1;
  starredPages: number[];
  pages: Record<number, PageAnnotation[]>;
  pageUpdatedAt: Record<number, number>;
  updatedAt: number;
  meta?: {
    title?: string;
    courseSlug?: string;
    courseTitle?: string;
  };
}

export const HIGHLIGHT_COLORS = [
  { label: "أصفر", value: "#FACC15" },
  { label: "أخضر", value: "#4ADE80" },
  { label: "وردي", value: "#F472B6" },
] as const;

export const PEN_COLORS = [
  { label: "أسود", value: "#1B1F2A" },
  { label: "أحمر", value: "#DC2626" },
  { label: "أزرق", value: "#2563EB" },
] as const;

export const NOTE_COLOR_STYLES: Record<
  NoteColor,
  { bg: string; border: string; pinBg: string; pinText: string; label: string }
> = {
  yellow: {
    bg: "#FEF9C3",
    border: "#EAB308",
    pinBg: "#F2D43A",
    pinText: "#1B1F2A",
    label: "أصفر",
  },
  teal: {
    bg: "#CCFBF1",
    border: "#14B8A6",
    pinBg: "#14594F",
    pinText: "#FBF8F2",
    label: "أخضر هادئ",
  },
  rose: {
    bg: "#FFE4E6",
    border: "#FB7185",
    pinBg: "#A8361C",
    pinText: "#FBF8F2",
    label: "أحمر",
  },
};

export function createEmptyAnnotationDoc(
  resourceId: string,
  meta?: ResourceAnnotationDoc["meta"]
): ResourceAnnotationDoc {
  return {
    resourceId,
    schemaVersion: 1,
    starredPages: [],
    pages: {},
    pageUpdatedAt: {},
    updatedAt: Date.now(),
    meta,
  };
}

export function createAnnotationId(prefix: string): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID().slice(0, 10)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function countAnnotations(doc: ResourceAnnotationDoc | null | undefined): number {
  if (!doc) return 0;
  let total = 0;
  for (const list of Object.values(doc.pages)) {
    total += list.length;
  }
  return total;
}

export function hasExportableAnnotations(
  doc: ResourceAnnotationDoc | null | undefined
): boolean {
  return countAnnotations(doc) > 0;
}

export function hasAnyAnnotationsOrStars(
  doc: ResourceAnnotationDoc | null | undefined
): boolean {
  return countAnnotations(doc) > 0 || (doc?.starredPages?.length ?? 0) > 0;
}

// ─── Rotation Coordinate Bijections ────────────────────────────────────────

/**
 * Maps a point from native normalized space (extraRotation = 0) into the
 * currently displayed rotated screen space (0..1, clockwise).
 */
export function normalizedToScreen(
  pt: NormalizedPoint,
  extraRotation: ExtraRotation
): NormalizedPoint {
  switch (extraRotation) {
    case 90:
      return { x: 1 - pt.y, y: pt.x };
    case 180:
      return { x: 1 - pt.x, y: 1 - pt.y };
    case 270:
      return { x: pt.y, y: 1 - pt.x };
    default:
      return pt;
  }
}

/**
 * Inverse bijection: maps a pointer event in rotated screen space (0..1)
 * back to native normalized space (extraRotation = 0) for stable storage.
 */
export function screenToNormalized(
  pt: NormalizedPoint,
  extraRotation: ExtraRotation
): NormalizedPoint {
  const cx = Math.max(0, Math.min(1, pt.x));
  const cy = Math.max(0, Math.min(1, pt.y));
  switch (extraRotation) {
    case 90:
      return { x: cy, y: 1 - cx };
    case 180:
      return { x: 1 - cx, y: 1 - cy };
    case 270:
      return { x: 1 - cy, y: cx };
    default:
      return { x: cx, y: cy };
  }
}

// ─── IndexedDB Guest Store ──────────────────────────────────────────────────

const IDB_NAME = "molakhasat_annotations_db";
const IDB_VERSION = 1;
const STORE_NAME = "docs";

// Lightweight in-memory fallback when Safari Private Browsing or WKWebView denies IndexedDB
const memoryFallback = new Map<string, ResourceAnnotationDoc>();

function openAnnotationsDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "resourceId" });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function loadLocalAnnotations(
  resourceId: string
): Promise<ResourceAnnotationDoc | null> {
  if (!resourceId) return null;
  const db = await openAnnotationsDb();
  if (!db) {
    return memoryFallback.get(resourceId) ?? null;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(resourceId);
      req.onsuccess = () => {
        const result = req.result as ResourceAnnotationDoc | undefined;
        resolve(result ?? memoryFallback.get(resourceId) ?? null);
      };
      req.onerror = () => resolve(memoryFallback.get(resourceId) ?? null);
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(memoryFallback.get(resourceId) ?? null);
    }
  });
}

export async function saveLocalAnnotations(
  doc: ResourceAnnotationDoc
): Promise<void> {
  if (!doc.resourceId) return;
  memoryFallback.set(doc.resourceId, doc);

  const db = await openAnnotationsDb();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(doc);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function listAllLocalAnnotations(): Promise<ResourceAnnotationDoc[]> {
  const db = await openAnnotationsDb();
  if (!db) {
    return Array.from(memoryFallback.values());
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const rows = (req.result as ResourceAnnotationDoc[]) || [];
        resolve(rows);
      };
      req.onerror = () => resolve(Array.from(memoryFallback.values()));
      tx.oncomplete = () => db.close();
    } catch {
      db.close();
      resolve(Array.from(memoryFallback.values()));
    }
  });
}

// ─── Merge Helper (Per-page Last-Write-Wins so phone notes never clobber laptop) ─

export function mergeAnnotationDocs(
  local: ResourceAnnotationDoc | null,
  remote: ResourceAnnotationDoc | null,
  resourceId: string
): ResourceAnnotationDoc {
  if (!local && !remote) return createEmptyAnnotationDoc(resourceId);
  if (!remote) return local!;
  if (!local) return remote;

  const pageNumbers = new Set<number>([
    ...Object.keys(local.pages).map(Number),
    ...Object.keys(remote.pages).map(Number),
    ...Object.keys(local.pageUpdatedAt || {}).map(Number),
    ...Object.keys(remote.pageUpdatedAt || {}).map(Number),
  ]);

  const mergedPages: Record<number, PageAnnotation[]> = {};
  const mergedUpdatedAt: Record<number, number> = {};

  for (const p of pageNumbers) {
    if (!Number.isFinite(p) || p < 1) continue;
    const localTs = local.pageUpdatedAt?.[p] ?? 0;
    const remoteTs = remote.pageUpdatedAt?.[p] ?? 0;
    const winnerList = remoteTs > localTs ? remote.pages[p] : local.pages[p];
    const winnerTs = Math.max(localTs, remoteTs);
    if (winnerList && winnerList.length > 0) {
      mergedPages[p] = winnerList;
    }
    if (winnerTs > 0) {
      mergedUpdatedAt[p] = winnerTs;
    }
  }

  const starred = Array.from(
    new Set([...(local.starredPages || []), ...(remote.starredPages || [])])
  ).sort((a, b) => a - b);

  return {
    resourceId,
    schemaVersion: 1,
    starredPages: starred,
    pages: mergedPages,
    pageUpdatedAt: mergedUpdatedAt,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    meta: local.meta || remote.meta,
  };
}
