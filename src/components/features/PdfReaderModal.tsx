"use client";

import { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import type {
  OnProgressParameters,
  PDFDocumentLoadingTask,
  PDFDocumentProxy,
  RenderTask,
} from "pdfjs-dist/types/src/display/api";
import type { Resource } from "@/types/database";
import BookmarkIcon from "@/components/ui/BookmarkIcon";
import PdfAnnotationLayer from "@/components/features/PdfAnnotationLayer";
import { track } from "@/lib/analytics";
import { getDownloadUrl } from "@/lib/utils";
import { ensurePromiseWithResolvers } from "@/lib/polyfills";
import { createClient as createBrowserSupabase } from "@/lib/supabase/client";
import {
  getSavedPdfPage,
  savePdfPage,
  getPdfNightMode,
  savePdfNightMode,
} from "@/lib/pdf-reader-prefs";
import {
  HIGHLIGHT_COLORS,
  NOTE_COLOR_STYLES,
  PEN_COLORS,
  countAnnotations,
  createAnnotationId,
  createEmptyAnnotationDoc,
  hasExportableAnnotations,
  loadLocalAnnotations,
  mergeAnnotationDocs,
  saveLocalAnnotations,
  type AnnotationTool,
  type ExtraRotation,
  type NoteAnnotation,
  type NoteColor,
  type NormalizedPoint,
  type PageAnnotation,
  type ResourceAnnotationDoc,
} from "@/lib/pdf-annotations";
import { exportAnnotatedPdf, triggerPdfBlobDownload } from "@/lib/pdf-export";

interface PdfReaderModalProps {
  resource: Resource;
  courseSlug?: string;
  courseTitle?: string;
  initialPage?: number | null;
  onPageChange?: (page: number) => void;
  isSaved: boolean;
  onToggleSave: () => void;
  onClose: () => void;
  onStartQuiz?: (resourceId: string) => void;
}

const ZOOM_STEPS = [1, 1.25, 1.5, 2] as const;
const MAX_DPR = 2; // Cap retina scaling at 2x to keep canvas GPU/RAM low on 3x phones
const PAGE_WINDOW_RADIUS = 2; // Render current +/- 2 pages (max ~5 canvases in memory)
const LARGE_PDF_EXPORT_WARN_BYTES = 20 * 1024 * 1024; // 20 MB soft warning for mobile RAM

interface PdfCanvasSurfaceProps {
  pdf: PDFDocumentProxy;
  pageNum: number;
  targetWidth: number;
  extraRotation: ExtraRotation;
  nightMode?: boolean;
  onRendered?: (pageNum: number, nativeAspectRatio: number) => void;
}

/**
 * Isolated canvas surface mounted ONLY while a page sits inside the +/-2 active window.
 *
 * Key invariants:
 * 1. Stores `onRendered` in a ref so parent state changes NEVER cancel/wipe canvases.
 * 2. Forces `dir="ltr"`, `ctx.direction = "ltr"`, and `ctx.textAlign = "left"` — otherwise
 *    inheriting `dir="rtl"` from `<html dir="rtl">` scrambles Canvas2D glyph spacing.
 * 3. Always reports the *native* (extraRotation = 0) aspect ratio so 90° rotation flips
 *    slot geometry instantaneously with zero race conditions.
 * 4. Reclaims GPU bitmap only on actual unmount.
 */
function PdfCanvasSurface({
  pdf,
  pageNum,
  targetWidth,
  extraRotation,
  nightMode = false,
  onRendered,
}: PdfCanvasSurfaceProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onRenderedRef = useRef(onRendered);

  useEffect(() => {
    onRenderedRef.current = onRendered;
  }, [onRendered]);

  const [hasPainted, setHasPainted] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
      }
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || targetWidth <= 0) return;

    let cancelled = false;
    let renderTask: RenderTask | null = null;

    async function renderPage() {
      try {
        const page = await pdf.getPage(pageNum);
        if (cancelled || !canvas) return;

        const nativeViewport = page.getViewport({ scale: 1 });
        const effectiveRotation = ((page.rotate || 0) + extraRotation) % 360;
        const baseViewport = page.getViewport({
          scale: 1,
          rotation: effectiveRotation,
        });

        const rawDpr = window.devicePixelRatio || 1;
        // Scale down DPR slightly on heavy zoom to keep mobile GPU bitmaps fast and under budget
        const dpr =
          targetWidth > 900 ? Math.min(rawDpr, 1.5) : Math.min(rawDpr, MAX_DPR);
        const cssScale = targetWidth / baseViewport.width;
        const viewport = page.getViewport({
          scale: cssScale * dpr,
          rotation: effectiveRotation,
        });

        const ctx = canvas.getContext("2d", { alpha: false });
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = `${Math.floor(targetWidth)}px`;
        canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;

        // Explicitly neutralize RTL CSS inheritance inside Canvas2D before pdf.js draws glyphs
        ctx.direction = "ltr";
        ctx.textAlign = "left";

        renderTask = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });

        await renderTask.promise;
        if (cancelled) return;

        setHasPainted(true);
        onRenderedRef.current?.(
          pageNum,
          nativeViewport.width / nativeViewport.height
        );
      } catch (err) {
        const name = (err as { name?: string })?.name;
        if (name !== "RenderingCancelledException" && !cancelled) {
          console.warn(`[PdfReader] Page ${pageNum} render failed:`, err);
        }
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Safe cleanup
        }
      }
    };
  }, [pdf, pageNum, targetWidth, extraRotation]);

  return (
    <canvas
      ref={canvasRef}
      dir="ltr"
      style={
        nightMode
          ? { filter: "invert(0.9) hue-rotate(180deg) contrast(0.95)" }
          : undefined
      }
      className={`block bg-white transition-opacity duration-150 ${
        hasPainted ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}

interface NoteEditorState {
  mode: "create" | "edit";
  pageNum: number;
  id?: string;
  point: NormalizedPoint;
  text: string;
  color: NoteColor;
}

interface HistorySnapshot {
  pages: Record<number, PageAnnotation[]>;
  pageUpdatedAt: Record<number, number>;
  dirtyPage: number;
}

/**
 * Lazy-loaded, progressive in-app PDF reader modal (mobile-first).
 * Includes:
 * - Range-chunk streaming & +/-2 page virtualization
 * - True Fullscreen API + iOS Safari CSS Zen fallback
 * - Tap-to-jump page input & 90° page rotation
 * - Layered study annotations (highlighter, pen, Arabic sticky notes, page stars, undo/redo/eraser)
 * - Guest IndexedDB persistence + lazy Supabase cloud sync when authenticated
 * - Smart download popover: Original direct URL vs Client-side pdf-lib flattened PDF w/ RTL notes appendix
 */
export default function PdfReaderModal({
  resource,
  courseSlug,
  courseTitle,
  initialPage,
  onPageChange,
  isSaved,
  onToggleSave,
  onClose,
  onStartQuiz,
}: PdfReaderModalProps) {
  const readerRootRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const hasExplicitInitialPage = Boolean(initialPage && initialPage >= 1);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState<number>(resource.page_count || 0);
  const [defaultAspectRatio, setDefaultAspectRatio] = useState<number>(1 / 1.414);
  const [pageRatios, setPageRatios] = useState<Record<number, number>>({});
  const [initialTargetPage, setInitialTargetPage] = useState<number>(() =>
    hasExplicitInitialPage ? initialPage! : getSavedPdfPage(resource.id) ?? 1
  );
  const [visiblePage, setVisiblePage] = useState<number>(() =>
    hasExplicitInitialPage ? initialPage! : getSavedPdfPage(resource.id) ?? 1
  );
  const [firstPageReady, setFirstPageReady] = useState<boolean>(false);
  const [scrollRestored, setScrollRestored] = useState<boolean>(false);
  const [resumedFromPage, setResumedFromPage] = useState<number | null>(null);
  const [isNightMode, setIsNightMode] = useState<boolean>(() => getPdfNightMode());
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [zoomIndex, setZoomIndex] = useState<number>(0);
  const [extraRotation, setExtraRotation] = useState<ExtraRotation>(0);
  const [containerWidth, setContainerWidth] = useState<number>(360);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Fullscreen / Zen reading mode & menus
  const [isZenMode, setIsZenMode] = useState<boolean>(false);
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState<boolean>(false);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState<boolean>(false);
  const [isPageJumpOpen, setIsPageJumpOpen] = useState<boolean>(false);
  const [pageJumpValue, setPageJumpValue] = useState<string>("");

  // Annotation state (loaded from IndexedDB + optional cloud merge)
  const [annotationDoc, setAnnotationDoc] = useState<ResourceAnnotationDoc>(() =>
    createEmptyAnnotationDoc(resource.id, {
      title: resource.title,
      courseSlug,
      courseTitle,
    })
  );
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [activeTool, setActiveTool] = useState<AnnotationTool>("highlight");
  const [highlightColor, setHighlightColor] = useState<string>(HIGHLIGHT_COLORS[0].value);
  const [penColor, setPenColor] = useState<string>(PEN_COLORS[0].value);
  const [noteColor, setNoteColor] = useState<NoteColor>("yellow");
  const [noteEditor, setNoteEditor] = useState<NoteEditorState | null>(null);
  const [undoStack, setUndoStack] = useState<HistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<HistorySnapshot[]>([]);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [readerToast, setReaderToast] = useState<string | null>(null);

  // Auth & cloud sync refs (stays strictly lazy/client-side — zero SSR overhead)
  const authUserIdRef = useRef<string | null>(null);
  const dirtyPagesRef = useRef<Set<number>>(new Set());
  const cloudSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const progressCloudTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDocRef = useRef<ResourceAnnotationDoc>(annotationDoc);
  const defaultRatioRef = useRef<number>(1 / 1.414);
  const initialTargetPageRef = useRef<number>(initialTargetPage);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestDocRef.current = annotationDoc;
  }, [annotationDoc]);

  const zoomScale = ZOOM_STEPS[zoomIndex];
  const quizQuestionCount = resource.quiz_data?.questions?.length || 0;
  const totalAnnotations = countAnnotations(annotationDoc);
  const hasAnnotations = hasExportableAnnotations(annotationDoc);
  const isCurrentPageStarred = annotationDoc.starredPages.includes(visiblePage);

  const showToast = useCallback((msg: string, ms = 2800) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setReaderToast(msg);
    toastTimerRef.current = setTimeout(() => setReaderToast(null), ms);
  }, []);

  const trackDownload = (source: string) => {
    track({
      eventType: "pdf_download",
      resourceId: resource.id,
      courseId: resource.course_id,
      courseSlug,
      resourceTitle: resource.title,
      metadata: { source },
    });
  };

  // Flush dirty annotation pages to Supabase when authenticated
  const flushDirtyAnnotationsToCloud = useCallback(async () => {
    const uid = authUserIdRef.current;
    if (!uid || dirtyPagesRef.current.size === 0) return;

    const pagesToSync = Array.from(dirtyPagesRef.current);
    dirtyPagesRef.current.clear();
    const snapshot = latestDocRef.current;

    try {
      const supabase = createBrowserSupabase();
      const rows = pagesToSync.map((pageNum) => ({
        user_id: uid,
        resource_id: resource.id,
        page_num: pageNum,
        annotations: snapshot.pages[pageNum] || [],
        is_starred: snapshot.starredPages.includes(pageNum),
        updated_at: new Date(
          snapshot.pageUpdatedAt[pageNum] || Date.now()
        ).toISOString(),
      }));

      const { error } = await supabase
        .from("pdf_annotations")
        .upsert(rows, { onConflict: "user_id,resource_id,page_num" });

      if (error) {
        console.warn("[PdfReader] Cloud annotation sync failed:", error.message);
        for (const p of pagesToSync) dirtyPagesRef.current.add(p);
      } else {
        setSyncNotice("تمت مزامنة ملاحظاتك سحابياً ✓");
      }
    } catch {
      for (const p of pagesToSync) dirtyPagesRef.current.add(p);
    }
  }, [resource.id]);

  const scheduleCloudAnnotationSync = useCallback(
    (pageNum: number) => {
      if (!authUserIdRef.current) return;
      dirtyPagesRef.current.add(pageNum);
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
      setSyncNotice("جارٍ الحفظ...");
      cloudSyncTimerRef.current = setTimeout(() => {
        flushDirtyAnnotationsToCloud();
      }, 1500);
    },
    [flushDirtyAnnotationsToCloud]
  );

  // Load local IndexedDB annotations + lazily check auth for cloud merge
  useEffect(() => {
    let cancelled = false;

    async function hydrateAnnotationsAndAuth() {
      const localDoc = await loadLocalAnnotations(resource.id);
      if (cancelled) return;

      const baseLocal =
        localDoc ||
        createEmptyAnnotationDoc(resource.id, {
          title: resource.title,
          courseSlug,
          courseTitle,
        });

      // Ensure latest metadata is kept fresh for Profile "My Annotated PDFs" list
      const withMeta: ResourceAnnotationDoc = {
        ...baseLocal,
        meta: {
          title: resource.title,
          courseSlug,
          courseTitle,
        },
      };
      setAnnotationDoc(withMeta);

      // Lazy client-side auth check (keeps public routes 100% static/ISR!)
      try {
        const supabase = createBrowserSupabase();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (cancelled || !user) return;
        authUserIdRef.current = user.id;

        const { data: remoteRows } = await supabase
          .from("pdf_annotations")
          .select("page_num, annotations, is_starred, updated_at")
          .eq("user_id", user.id)
          .eq("resource_id", resource.id);

        if (cancelled) return;

        if (Array.isArray(remoteRows) && remoteRows.length > 0) {
          const remoteDoc = createEmptyAnnotationDoc(resource.id, withMeta.meta);
          for (const row of remoteRows) {
            const p = Number(row.page_num);
            if (!Number.isFinite(p) || p < 1) continue;
            if (Array.isArray(row.annotations) && row.annotations.length > 0) {
              remoteDoc.pages[p] = row.annotations as PageAnnotation[];
            }
            if (row.is_starred) {
              remoteDoc.starredPages.push(p);
            }
            const ts = row.updated_at ? Date.parse(row.updated_at) : 0;
            if (ts > 0) {
              remoteDoc.pageUpdatedAt[p] = ts;
              remoteDoc.updatedAt = Math.max(remoteDoc.updatedAt, ts);
            }
          }

          const merged = mergeAnnotationDocs(withMeta, remoteDoc, resource.id);
          setAnnotationDoc(merged);
          await saveLocalAnnotations(merged);
        }

        // Also check newer cloud reading progress when no explicit ?page=X deep link exists
        if (!hasExplicitInitialPage) {
          const { data: progressRow } = await supabase
            .from("pdf_progress")
            .select("last_page")
            .eq("user_id", user.id)
            .eq("resource_id", resource.id)
            .maybeSingle();

          if (
            !cancelled &&
            progressRow?.last_page &&
            progressRow.last_page > (initialTargetPageRef.current || 1)
          ) {
            initialTargetPageRef.current = progressRow.last_page;
            setInitialTargetPage(progressRow.last_page);
            setVisiblePage(progressRow.last_page);
          }
        }
      } catch {
        // Guest mode or Supabase tables not migrated yet — degrade silently
      }
    }

    hydrateAnnotationsAndAuth();

    return () => {
      cancelled = true;
      if (cloudSyncTimerRef.current) clearTimeout(cloudSyncTimerRef.current);
      if (progressCloudTimerRef.current) clearTimeout(progressCloudTimerRef.current);
      flushDirtyAnnotationsToCloud();
    };
  }, [
    resource.id,
    resource.title,
    courseSlug,
    courseTitle,
    hasExplicitInitialPage,
    flushDirtyAnnotationsToCloud,
  ]);

  // Clear sync status indicator softly after 3s
  useEffect(() => {
    if (!syncNotice || syncNotice === "جارٍ الحفظ...") return;
    const t = setTimeout(() => setSyncNotice(null), 2600);
    return () => clearTimeout(t);
  }, [syncNotice]);

  // Persist annotation doc changes to IndexedDB + schedule cloud upsert
  const commitDocUpdate = useCallback(
    (
      updater: (prev: ResourceAnnotationDoc) => ResourceAnnotationDoc,
      dirtyPage: number,
      recordUndo = true
    ) => {
      setAnnotationDoc((prev) => {
        if (recordUndo) {
          setUndoStack((stack) => [
            ...stack.slice(-29),
            {
              pages: prev.pages,
              pageUpdatedAt: prev.pageUpdatedAt,
              dirtyPage,
            },
          ]);
          setRedoStack([]);
        }
        const next = updater(prev);
        saveLocalAnnotations(next).catch(() => {});
        return next;
      });
      scheduleCloudAnnotationSync(dirtyPage);
    },
    [scheduleCloudAnnotationSync]
  );

  const handleAddAnnotation = useCallback(
    (pageNum: number, item: PageAnnotation) => {
      const now = Date.now();
      commitDocUpdate(
        (prev) => ({
          ...prev,
          updatedAt: now,
          pages: {
            ...prev.pages,
            [pageNum]: [...(prev.pages[pageNum] || []), item],
          },
          pageUpdatedAt: {
            ...prev.pageUpdatedAt,
            [pageNum]: now,
          },
        }),
        pageNum,
        true
      );
      if (!authUserIdRef.current) {
        setSyncNotice("محفوظ على جهازك — سجّل دخولك للمزامنة");
      }
    },
    [commitDocUpdate]
  );

  const handleRemoveAnnotation = useCallback(
    (pageNum: number, annotationId: string) => {
      const now = Date.now();
      commitDocUpdate(
        (prev) => {
          const list = prev.pages[pageNum] || [];
          const filtered = list.filter((a) => a.id !== annotationId);
          if (filtered.length === list.length) return prev;
          const nextPages = { ...prev.pages };
          if (filtered.length > 0) {
            nextPages[pageNum] = filtered;
          } else {
            delete nextPages[pageNum];
          }
          return {
            ...prev,
            updatedAt: now,
            pages: nextPages,
            pageUpdatedAt: {
              ...prev.pageUpdatedAt,
              [pageNum]: now,
            },
          };
        },
        pageNum,
        true
      );
    },
    [commitDocUpdate]
  );

  const handleToggleStarPage = useCallback(
    (pageNum: number) => {
      const now = Date.now();
      commitDocUpdate(
        (prev) => {
          const exists = prev.starredPages.includes(pageNum);
          const nextStars = exists
            ? prev.starredPages.filter((p) => p !== pageNum)
            : [...prev.starredPages, pageNum].sort((a, b) => a - b);
          showToast(
            exists
              ? `تمت إزالة النجمة عن صفحة ${pageNum}`
              : `تم تمييز صفحة ${pageNum} بنجمة ⭐`
          );
          return {
            ...prev,
            starredPages: nextStars,
            updatedAt: now,
            pageUpdatedAt: {
              ...prev.pageUpdatedAt,
              [pageNum]: now,
            },
          };
        },
        pageNum,
        false
      );
    },
    [commitDocUpdate, showToast]
  );

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [
      ...r.slice(-29),
      {
        pages: annotationDoc.pages,
        pageUpdatedAt: annotationDoc.pageUpdatedAt,
        dirtyPage: prevSnapshot.dirtyPage,
      },
    ]);
    const restored: ResourceAnnotationDoc = {
      ...annotationDoc,
      pages: prevSnapshot.pages,
      pageUpdatedAt: prevSnapshot.pageUpdatedAt,
      updatedAt: Date.now(),
    };
    setAnnotationDoc(restored);
    saveLocalAnnotations(restored).catch(() => {});
    scheduleCloudAnnotationSync(prevSnapshot.dirtyPage);
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [
      ...s.slice(-29),
      {
        pages: annotationDoc.pages,
        pageUpdatedAt: annotationDoc.pageUpdatedAt,
        dirtyPage: nextSnapshot.dirtyPage,
      },
    ]);
    const restored: ResourceAnnotationDoc = {
      ...annotationDoc,
      pages: nextSnapshot.pages,
      pageUpdatedAt: nextSnapshot.pageUpdatedAt,
      updatedAt: Date.now(),
    };
    setAnnotationDoc(restored);
    saveLocalAnnotations(restored).catch(() => {});
    scheduleCloudAnnotationSync(nextSnapshot.dirtyPage);
  };

  const handleSaveNoteEditor = () => {
    if (!noteEditor) return;
    const trimmed = noteEditor.text.trim();
    if (!trimmed) {
      setNoteEditor(null);
      return;
    }

    const now = Date.now();
    if (noteEditor.mode === "create") {
      const created: NoteAnnotation = {
        id: createAnnotationId("note"),
        kind: "note",
        x: noteEditor.point.x,
        y: noteEditor.point.y,
        text: trimmed,
        color: noteEditor.color,
        createdAt: now,
      };
      handleAddAnnotation(noteEditor.pageNum, created);
      showToast("تمت إضافة الملاحظة ✓");
    } else if (noteEditor.id) {
      commitDocUpdate(
        (prev) => ({
          ...prev,
          updatedAt: now,
          pages: {
            ...prev.pages,
            [noteEditor.pageNum]: (prev.pages[noteEditor.pageNum] || []).map((a) =>
              a.id === noteEditor.id && a.kind === "note"
                ? { ...a, text: trimmed, color: noteEditor.color }
                : a
            ),
          },
          pageUpdatedAt: {
            ...prev.pageUpdatedAt,
            [noteEditor.pageNum]: now,
          },
        }),
        noteEditor.pageNum,
        true
      );
      showToast("تم تحديث الملاحظة ✓");
    }
    setNoteEditor(null);
  };

  // Global sequential note numbering matching exported PDF appendix
  const noteNumberOffsetsByPage = useMemo(() => {
    const offsets: Record<number, number> = {};
    const sorted = Object.keys(annotationDoc.pages)
      .map(Number)
      .filter((n) => Number.isFinite(n) && n >= 1)
      .sort((a, b) => a - b);
    let running = 0;
    for (const p of sorted) {
      offsets[p] = running;
      const list = annotationDoc.pages[p] || [];
      running += list.filter((a) => a.kind === "note").length;
    }
    return offsets;
  }, [annotationDoc.pages]);

  // Toggle Fullscreen (native Fullscreen API + CSS Zen fallback for iPhone Safari/WKWebView)
  const toggleFullscreen = useCallback(async () => {
    setIsMoreMenuOpen(false);
    setIsDownloadMenuOpen(false);

    const entering = !isZenMode;
    setIsZenMode(entering);

    if (typeof document === "undefined") return;
    if (entering) {
      try {
        if (readerRootRef.current?.requestFullscreen) {
          await readerRootRef.current.requestFullscreen();
        }
      } catch {
        // iOS Safari / restricted WKWebView stays cleanly in CSS Zen mode
      }
    } else if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Safe cleanup
      }
    }
  }, [isZenMode]);

  useEffect(() => {
    const handleFsChange = () => {
      if (!document.fullscreenElement && isZenMode) {
        // Only exit Zen when user exits native fullscreen via Esc / browser gesture
        setIsZenMode(false);
      }
    };
    document.addEventListener("fullscreenchange", handleFsChange);
    return () => document.removeEventListener("fullscreenchange", handleFsChange);
  }, [isZenMode]);

  // Lock background page scroll & bind Escape key cleanly
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (noteEditor) {
        setNoteEditor(null);
      } else if (isPageJumpOpen) {
        setIsPageJumpOpen(false);
      } else if (isDownloadMenuOpen) {
        setIsDownloadMenuOpen(false);
      } else if (isMoreMenuOpen) {
        setIsMoreMenuOpen(false);
      } else if (isZenMode) {
        setIsZenMode(false);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, [onClose, noteEditor, isPageJumpOpen, isDownloadMenuOpen, isMoreMenuOpen, isZenMode]);

  // Measure available reader width for crisp mobile-first & desktop sizing
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;

    const updateWidth = () => {
      const horizontalPadding = window.innerWidth >= 640 ? 48 : 16;
      const measured = Math.max(
        260,
        Math.min(container.clientWidth - horizontalPadding, 820)
      );
      setContainerWidth(measured);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  // Load PDF document lazily using HTTP range chunks (Page 1 bytes prioritized)
  useEffect(() => {
    let cancelled = false;
    let docReady = false;
    let lastReportedPct = -1;
    let activeLoadingTask: PDFDocumentLoadingTask | null = null;

    async function initPdf() {
      try {
        ensurePromiseWithResolvers();

        // Use pdf.js legacy build for older Android / Xiaomi browsers lacking ES2025 toHex()
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/workers/pdf.worker.min.mjs";

        const assetBase = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}`;
        const loadingTask = pdfjsLib.getDocument({
          url: resource.storage_url,
          cMapUrl: `${assetBase}/cmaps/`,
          cMapPacked: true,
          standardFontDataUrl: `${assetBase}/standard_fonts/`,
          iccUrl: `${assetBase}/iccs/`,
          wasmUrl: `${assetBase}/wasm/`,
          rangeChunkSize: 65536,
          disableAutoFetch: true,
        });

        activeLoadingTask = loadingTask;
        loadingTask.onProgress = ({ loaded, total }: OnProgressParameters) => {
          if (cancelled || docReady || total <= 0) return;
          const pct = Math.min(100, Math.round((loaded / total) * 100));
          if (pct !== lastReportedPct) {
            lastReportedPct = pct;
            setLoadProgress(pct);
          }
        };

        const doc = await loadingTask.promise;
        if (cancelled) {
          await loadingTask.destroy();
          return;
        }
        docReady = true;

        const p1 = await doc.getPage(1);
        if (cancelled) return;

        const vp = p1.getViewport({ scale: 1 });
        if (vp.width > 0 && vp.height > 0) {
          const ratio = vp.width / vp.height;
          defaultRatioRef.current = ratio;
          setDefaultAspectRatio(ratio);
        }

        setNumPages(doc.numPages);

        const clampedInitial = Math.max(
          1,
          Math.min(doc.numPages, initialTargetPageRef.current || 1)
        );
        initialTargetPageRef.current = clampedInitial;
        setInitialTargetPage(clampedInitial);
        setVisiblePage(clampedInitial);
        if (clampedInitial > 1 && !hasExplicitInitialPage) {
          setResumedFromPage(clampedInitial);
        }

        setPdfDoc(doc);
      } catch (err) {
        if (!cancelled) {
          console.warn("[PdfReaderModal] Failed to load PDF:", err);
          setErrorMsg(
            "تعذر عرض الملف مباشرة داخل المتصفح (قد يمنع المصدر تحميل الأجزاء عن بُعد)."
          );
          track({
            eventType: "pdf_reader_error",
            resourceId: resource.id,
            courseId: resource.course_id,
            courseSlug,
            resourceTitle: resource.title,
            metadata: { error: String(err) },
          });
        }
      }
    }

    initPdf();

    return () => {
      cancelled = true;
      if (activeLoadingTask) {
        activeLoadingTask.destroy().catch(() => {});
      }
    };
  }, [
    resource.storage_url,
    resource.id,
    resource.course_id,
    resource.title,
    courseSlug,
    hasExplicitInitialPage,
  ]);

  // Jump straight to saved auto-resume page once slots mount
  useEffect(() => {
    if (!pdfDoc) return;

    const target = initialTargetPageRef.current;
    if (target <= 1) {
      setScrollRestored(true);
      return;
    }

    const frame = requestAnimationFrame(() => {
      const slot = scrollContainerRef.current?.querySelector<HTMLElement>(
        `[data-page-slot="${target}"]`
      );
      if (slot) {
        slot.scrollIntoView({ behavior: "auto", block: "start" });
      }
      setScrollRestored(true);
    });

    return () => cancelAnimationFrame(frame);
  }, [pdfDoc]);

  // Persist current reading page to localStorage + URL + (debounced) Supabase pdf_progress
  useEffect(() => {
    if (!pdfDoc || !firstPageReady || !scrollRestored) return;
    const timer = setTimeout(() => {
      savePdfPage(resource.id, visiblePage);
      onPageChange?.(visiblePage);

      const uid = authUserIdRef.current;
      if (uid) {
        if (progressCloudTimerRef.current) clearTimeout(progressCloudTimerRef.current);
        progressCloudTimerRef.current = setTimeout(() => {
          const supabase = createBrowserSupabase();
          supabase
            .from("pdf_progress")
            .upsert(
              {
                user_id: uid,
                resource_id: resource.id,
                last_page: visiblePage,
                total_pages: numPages || resource.page_count || null,
                updated_at: new Date().toISOString(),
              },
              { onConflict: "user_id,resource_id" }
            )
            .then(() => {});
        }, 1200);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [
    pdfDoc,
    firstPageReady,
    scrollRestored,
    resource.id,
    resource.page_count,
    numPages,
    visiblePage,
    onPageChange,
  ]);

  useEffect(() => {
    if (!resumedFromPage) return;
    const timer = setTimeout(() => setResumedFromPage(null), 5000);
    return () => clearTimeout(timer);
  }, [resumedFromPage]);

  // Track visible page once initial target page has painted
  useEffect(() => {
    const root = scrollContainerRef.current;
    if (!root || !pdfDoc || !firstPageReady || !scrollRestored || numPages <= 1) return;

    const slots = Array.from(root.querySelectorAll<HTMLElement>("[data-page-slot]"));
    if (slots.length === 0) return;

    const visibilityMap = new Map<number, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const p = Number(entry.target.getAttribute("data-page-slot"));
          if (!Number.isFinite(p)) continue;
          if (entry.isIntersecting) {
            visibilityMap.set(p, entry.intersectionRatio);
          } else {
            visibilityMap.delete(p);
          }
        }

        let bestPage = 1;
        let bestRatio = -1;
        for (const [p, ratio] of visibilityMap.entries()) {
          if (ratio > bestRatio) {
            bestRatio = ratio;
            bestPage = p;
          }
        }
        if (bestRatio >= 0) {
          setVisiblePage((prev) => (prev === bestPage ? prev : bestPage));
        }
      },
      {
        root,
        rootMargin: "120px 0px",
        threshold: [0.05, 0.25, 0.5, 0.75],
      }
    );

    for (const slot of slots) observer.observe(slot);
    return () => observer.disconnect();
  }, [pdfDoc, firstPageReady, scrollRestored, numPages]);

  const handlePageRendered = useCallback((pageNum: number, nativeRatio: number) => {
    if (pageNum === initialTargetPageRef.current) {
      setFirstPageReady(true);
    }
    if (Number.isFinite(nativeRatio) && nativeRatio > 0) {
      setPageRatios((prev) => {
        const baseline = prev[pageNum] ?? defaultRatioRef.current;
        return Math.abs(baseline - nativeRatio) > 0.02
          ? { ...prev, [pageNum]: nativeRatio }
          : prev;
      });
    }
  }, []);

  const scrollToPage = (targetPage: number) => {
    const clamped = Math.max(1, Math.min(numPages || 1, targetPage));
    const slot = scrollContainerRef.current?.querySelector<HTMLElement>(
      `[data-page-slot="${clamped}"]`
    );
    if (slot) {
      setVisiblePage(clamped);
      slot.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleExportAnnotated = async () => {
    setIsDownloadMenuOpen(false);
    if ((resource.file_size_bytes || 0) > LARGE_PDF_EXPORT_WARN_BYTES) {
      const proceed = window.confirm(
        "حجم هذا الملف كبير نسبياً وقد يستغرق بضع ثوانٍ على الهاتف لدمج التعديلات. هل ترغب بالمتابعة؟"
      );
      if (!proceed) return;
    }

    try {
      setExportStatus("جارٍ تجهيز الملف مع تعديلاتك...");
      const { blob, fileName } = await exportAnnotatedPdf({
        storageUrl: resource.storage_url,
        title: resource.title,
        doc: annotationDoc,
        onStatus: setExportStatus,
      });
      await triggerPdfBlobDownload(blob, fileName);
      trackDownload("reader_annotated_export");
      showToast("تم تجهيز الملف مع تعديلاتك وملاحظاتك ✓");
    } catch (err) {
      console.warn("[PdfReader] Annotated export failed:", err);
      showToast("تعذر دمج التعديلات — يمكنك تحميل النسخة الأصلية مباشرة.", 4000);
    } finally {
      setExportStatus(null);
    }
  };

  const handlePageJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(pageJumpValue, 10);
    if (Number.isFinite(parsed) && parsed >= 1) {
      scrollToPage(parsed);
    }
    setIsPageJumpOpen(false);
    setPageJumpValue("");
  };

  const effectiveTool: AnnotationTool = isEditMode ? activeTool : "select";
  const activeDrawColor = activeTool === "highlight" ? highlightColor : penColor;
  const targetRenderWidth = Math.round(containerWidth * zoomScale);
  const pagesArray =
    numPages > 0 ? Array.from({ length: numPages }, (_, i) => i + 1) : [];

  const modalContent = (
    <div
      ref={readerRootRef}
      dir="rtl"
      role="dialog"
      aria-modal="true"
      aria-label={`قارئ الملف: ${resource.title}`}
      className="fixed inset-0 z-[80] flex h-dvh flex-col bg-[#0F1218] text-[#F1ECE2] backdrop-blur-sm animate-in fade-in duration-150"
    >
      {/* Sticky Top Bar (Hidden in Zen/Fullscreen Mode) */}
      {!isZenMode && (
        <header className="relative z-40 flex shrink-0 items-center justify-between gap-2 border-b border-[rgba(241,236,226,0.1)] bg-[#1B1F2A] px-2.5 py-2 sm:px-5 min-h-[60px]">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق القارئ"
              className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 text-sm font-bold text-[#F1ECE2] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M18 6L6 18M6 6l12 12" />
              </svg>
            </button>

            <div className="min-w-0">
              <h2 dir="auto" className="truncate text-xs sm:text-sm font-heading font-bold text-[#F1ECE2]">
                {resource.title}
              </h2>
              <p className="text-[11px] text-[#A3A8B5] truncate">
                {pdfDoc
                  ? `صفحة ${visiblePage} من ${numPages}${totalAnnotations > 0 ? ` • ${totalAnnotations} تعديل` : ""}`
                  : errorMsg
                  ? "تعذر المعاينة"
                  : loadProgress !== null
                  ? `جارٍ تحميل الصفحات... ${loadProgress}%`
                  : "جارٍ فتح الصفحة الأولى..."}
              </p>
            </div>
          </div>

          {/* Right/End Controls (Clean on 360px Mobile!) */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {pdfDoc && (
              <div className="hidden lg:flex items-center rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 p-0.5 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
                  disabled={zoomIndex === 0}
                  aria-label="تصغير"
                  className="rounded-lg px-2 py-1 text-[#F1ECE2] hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                >
                  −
                </button>
                <span className="px-1.5 text-[#A3A8B5]" dir="ltr">
                  {Math.round(zoomScale * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoomIndex((z) => Math.min(ZOOM_STEPS.length - 1, z + 1))}
                  disabled={zoomIndex === ZOOM_STEPS.length - 1}
                  aria-label="تكبير"
                  className="rounded-lg px-2 py-1 text-[#F1ECE2] hover:bg-white/10 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
                >
                  +
                </button>
              </div>
            )}

            {/* Edit / Annotate Mode Toggle */}
            {pdfDoc && (
              <button
                type="button"
                onClick={() => {
                  setIsEditMode((prev) => !prev);
                  setIsMoreMenuOpen(false);
                  setIsDownloadMenuOpen(false);
                }}
                aria-pressed={isEditMode}
                aria-label="تفعيل أدوات التحديد والملاحظات"
                title="تحديد ورسم وملاحظات"
                className={`flex h-10 w-10 sm:h-11 sm:w-auto sm:px-3 shrink-0 items-center justify-center gap-1.5 rounded-xl border text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                  isEditMode
                    ? "border-hi bg-hi text-ink shadow-xs"
                    : "border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10"
                }`}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
                </svg>
                <span className="hidden sm:inline">{isEditMode ? "إنهاء التعديل" : "تعديل"}</span>
              </button>
            )}

            {/* Fullscreen / Zen Mode Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="وضع ملء الشاشة"
              title="ملء الشاشة"
              className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
              </svg>
            </button>

            {/* Rotate 90° (Desktop shortcut; also inside More menu on mobile) */}
            {pdfDoc && (
              <button
                type="button"
                onClick={() => setExtraRotation((r) => (((r + 90) % 360) as ExtraRotation))}
                aria-label="تدوير الصفحات 90 درجة"
                title="تدوير الصفحات 90°"
                className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
                  <path d="M21 3v5h-5" />
                </svg>
              </button>
            )}

            {/* Bookmark */}
            <button
              type="button"
              onClick={onToggleSave}
              aria-pressed={isSaved}
              title={isSaved ? "إزالة من مواردي المحفوظة" : "حفظ في مواردي"}
              aria-label={isSaved ? "إزالة من مواردي المحفوظة" : "حفظ في مواردي"}
              className={`hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition-all active:scale-95 cursor-pointer ${
                isSaved
                  ? "border-hi/60 bg-hi text-ink font-bold shadow-xs"
                  : "border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10"
              }`}
            >
              <BookmarkIcon filled={isSaved} className="h-4 w-4" />
            </button>

            {/* Download (Direct 1-tap when no edits, Split Menu when annotations exist) */}
            <div className="relative">
              {hasAnnotations ? (
                <button
                  type="button"
                  onClick={() => {
                    setIsDownloadMenuOpen((o) => !o);
                    setIsMoreMenuOpen(false);
                  }}
                  disabled={Boolean(exportStatus)}
                  aria-expanded={isDownloadMenuOpen}
                  className="inline-flex h-10 sm:h-11 items-center gap-1.5 rounded-xl bg-hi px-3 sm:px-3.5 text-xs sm:text-sm font-heading font-bold text-ink hover:bg-hi/90 active:scale-95 transition-all shadow-xs cursor-pointer disabled:opacity-60"
                  title="خيارات التحميل"
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
                  </svg>
                  <span className="hidden sm:inline">تحميل</span>
                  <span className="text-[10px]">▾</span>
                </button>
              ) : (
                <a
                  href={getDownloadUrl(resource.storage_url, resource.title)}
                  onClick={() => trackDownload("reader_header")}
                  className="inline-flex h-10 sm:h-11 items-center gap-1.5 rounded-xl bg-hi px-3 sm:px-4 text-xs sm:text-sm font-heading font-bold text-ink hover:bg-hi/90 active:scale-95 transition-all shadow-xs"
                  title="تحميل الملف الأصلي"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 4v12m0 0l-4-4m4 4l4-4M4 20h16" />
                  </svg>
                  <span className="hidden sm:inline">تحميل</span>
                </a>
              )}

              {isDownloadMenuOpen && hasAnnotations && (
                <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-64 rounded-2xl border border-[rgba(241,236,226,0.18)] bg-[#1B1F2A] p-2 shadow-2xl space-y-1">
                  <button
                    type="button"
                    onClick={handleExportAnnotated}
                    className="flex w-full items-center gap-2.5 rounded-xl bg-hi px-3 py-2.5 text-start text-xs font-bold text-ink hover:bg-hi/90 transition-colors cursor-pointer"
                  >
                    <span>✨</span>
                    <span className="flex-1">
                      تحميل مع تعديلاتي وملاحظاتي
                      <span className="block text-[10px] font-medium opacity-80">
                        يدمج {totalAnnotations} تحديد/ملاحظة داخل الملف
                      </span>
                    </span>
                  </button>
                  <a
                    href={getDownloadUrl(resource.storage_url, resource.title)}
                    onClick={() => {
                      trackDownload("reader_original_with_edits_available");
                      setIsDownloadMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-xs font-semibold text-[#F1ECE2] hover:bg-white/10 transition-colors"
                  >
                    <span>📄</span>
                    <span className="flex-1">
                      تحميل النسخة الأصلية
                      <span className="block text-[10px] text-[#A3A8B5]">
                        بدون تعديلاتك (تحميل فوري)
                      </span>
                    </span>
                  </a>
                </div>
              )}
            </div>

            {/* More Menu (Night Mode, Rotate, Star Page, Copy Link, WhatsApp Share, Mobile Bookmark) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setIsMoreMenuOpen((o) => !o);
                  setIsDownloadMenuOpen(false);
                }}
                aria-label="المزيد من الأدوات"
                aria-expanded={isMoreMenuOpen}
                className="flex h-10 w-10 sm:h-11 sm:w-11 shrink-0 items-center justify-center rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10 active:scale-95 transition-all cursor-pointer"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>

              {isMoreMenuOpen && (
                <div className="absolute left-0 top-[calc(100%+8px)] z-50 w-56 rounded-2xl border border-[rgba(241,236,226,0.18)] bg-[#1B1F2A] p-1.5 shadow-2xl space-y-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      const next = !isNightMode;
                      setIsNightMode(next);
                      savePdfNightMode(next);
                      setIsMoreMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                  >
                    <span>{isNightMode ? "☀️" : "🌙"}</span>
                    <span>{isNightMode ? "الوضع النهاري" : "الوضع الليلي للقراءة"}</span>
                  </button>

                  {pdfDoc && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setExtraRotation((r) => (((r + 90) % 360) as ExtraRotation));
                          setIsMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                      >
                        <span>↻</span>
                        <span>تدوير الصفحات 90° ({extraRotation}°)</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          handleToggleStarPage(visiblePage);
                          setIsMoreMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                      >
                        <span>{isCurrentPageStarred ? "⭐" : "☆"}</span>
                        <span>
                          {isCurrentPageStarred
                            ? `إزالة النجمة (ص ${visiblePage})`
                            : `تمييز صفحة ${visiblePage} بنجمة`}
                        </span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onToggleSave();
                      setIsMoreMenuOpen(false);
                    }}
                    className="flex sm:hidden w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                  >
                    <BookmarkIcon filled={isSaved} className="h-4 w-4" />
                    <span>{isSaved ? "إزالة من المحفوظات" : "حفظ في مواردي"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onPageChange?.(visiblePage);
                      if (typeof window !== "undefined" && navigator.clipboard) {
                        navigator.clipboard.writeText(window.location.href).catch(() => {});
                        setCopiedLink(true);
                        showToast("تم نسخ رابط هذه الصفحة ✓");
                        setTimeout(() => setCopiedLink(false), 1800);
                      }
                      setIsMoreMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                  >
                    <span>{copiedLink ? "✓" : "🔗"}</span>
                    <span>نسخ رابط الصفحة الحالية</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      onPageChange?.(visiblePage);
                      const shareUrl =
                        typeof window !== "undefined"
                          ? window.location.href
                          : "https://molakhasat.me";
                      const text = `ملخص: ${resource.title}\nتصفحه الآن على منصة ملخصات:\n${shareUrl}`;
                      setIsMoreMenuOpen(false);
                      if (typeof window !== "undefined") {
                        window.location.href = `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
                      }
                    }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start font-semibold text-[#F1ECE2] hover:bg-white/10 cursor-pointer"
                  >
                    <span>💬</span>
                    <span>مشاركة عبر واتساب</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Annotation Edit Sub-Toolbar */}
      {!isZenMode && isEditMode && pdfDoc && (
        <div className="z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[rgba(241,236,226,0.12)] bg-[#141822] px-3 py-2 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "select", label: "تمرير", icon: "✋" },
                { id: "highlight", label: "تظليل", icon: "🖍️" },
                { id: "pen", label: "قلم", icon: "✒️" },
                { id: "note", label: "ملاحظة", icon: "📝" },
                { id: "eraser", label: "ممحاة", icon: "🧹" },
              ] as const
            ).map((tool) => (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool.id)}
                aria-pressed={activeTool === tool.id}
                className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold transition-all cursor-pointer ${
                  activeTool === tool.id
                    ? "border-hi bg-hi text-ink"
                    : "border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10"
                }`}
              >
                <span>{tool.icon}</span>
                <span>{tool.label}</span>
              </button>
            ))}

            {/* Color Swatches matching active tool */}
            {activeTool === "highlight" && (
              <div className="flex items-center gap-1.5 ms-1">
                {HIGHLIGHT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-label={`لون التظليل: ${c.label}`}
                    onClick={() => setHighlightColor(c.value)}
                    style={{ backgroundColor: c.value }}
                    className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform ${
                      highlightColor === c.value
                        ? "border-white scale-110"
                        : "border-transparent opacity-75"
                    }`}
                  />
                ))}
              </div>
            )}

            {activeTool === "pen" && (
              <div className="flex items-center gap-1.5 ms-1">
                {PEN_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    aria-label={`لون القلم: ${c.label}`}
                    onClick={() => setPenColor(c.value)}
                    style={{ backgroundColor: c.value }}
                    className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform ${
                      penColor === c.value
                        ? "border-white scale-110"
                        : "border-white/30 opacity-80"
                    }`}
                  />
                ))}
              </div>
            )}

            {activeTool === "note" && (
              <div className="flex items-center gap-1.5 ms-1">
                {(Object.keys(NOTE_COLOR_STYLES) as NoteColor[]).map((cKey) => (
                  <button
                    key={cKey}
                    type="button"
                    aria-label={`لون الملاحظة: ${NOTE_COLOR_STYLES[cKey].label}`}
                    onClick={() => setNoteColor(cKey)}
                    style={{ backgroundColor: NOTE_COLOR_STYLES[cKey].pinBg }}
                    className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform ${
                      noteColor === cKey
                        ? "border-white scale-110"
                        : "border-transparent opacity-75"
                    }`}
                  />
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleToggleStarPage(visiblePage)}
              aria-pressed={isCurrentPageStarred}
              title="تمييز الصفحة بنجمة"
              className={`min-h-[38px] rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
                isCurrentPageStarred
                  ? "border-hi/70 bg-hi/20 text-hi"
                  : "border-[rgba(241,236,226,0.15)] bg-white/5 text-[#F1ECE2] hover:bg-white/10"
              }`}
            >
              {isCurrentPageStarred ? "⭐ مميزة" : "☆ تمييز"}
            </button>

            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              aria-label="تراجع"
              title="تراجع"
              className="min-h-[38px] rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 px-2.5 text-xs font-bold text-[#F1ECE2] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              ↩
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              aria-label="إعادة"
              title="إعادة"
              className="min-h-[38px] rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 px-2.5 text-xs font-bold text-[#F1ECE2] disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed"
            >
              ↪
            </button>
            {syncNotice && (
              <span className="hidden md:inline text-[11px] text-[#A3A8B5] ms-1">
                {syncNotice}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Scrollable Canvas Viewport */}
      <div
        ref={scrollContainerRef}
        onClick={(e) => {
          // Clicking backdrop closes open menus, or exits Zen mode if user taps empty space
          if (isMoreMenuOpen) setIsMoreMenuOpen(false);
          if (isDownloadMenuOpen) setIsDownloadMenuOpen(false);
          if (isZenMode && effectiveTool === "select" && e.target === e.currentTarget) {
            toggleFullscreen();
          }
        }}
        className="relative flex-1 overflow-auto overscroll-contain px-2 py-3 sm:px-6 sm:py-6"
      >
        {exportStatus && (
          <div className="sticky top-2 z-40 mx-auto mb-3 flex w-fit items-center gap-2 rounded-full border border-hi/40 bg-[#1B1F2A]/95 px-4 py-2 text-xs font-semibold text-[#F1ECE2] shadow-xl">
            <span className="h-3.5 w-3.5 rounded-full border-2 border-hi border-t-transparent animate-spin" />
            <span>{exportStatus}</span>
          </div>
        )}

        {readerToast && !exportStatus && (
          <div className="sticky top-2 z-40 mx-auto mb-3 w-fit rounded-full border border-[rgba(241,236,226,0.2)] bg-[#1B1F2A]/95 px-4 py-1.5 text-xs font-semibold text-[#F1ECE2] shadow-lg backdrop-blur-sm">
            {readerToast}
          </div>
        )}

        {resumedFromPage && pdfDoc && !readerToast && !exportStatus && (
          <div className="sticky top-2 z-30 mx-auto mb-3 flex w-fit max-w-full items-center gap-2 rounded-full border border-[rgba(241,236,226,0.2)] bg-[#1B1F2A]/95 px-3.5 py-1.5 text-xs text-[#F1ECE2] shadow-lg backdrop-blur-sm">
            <span>تم الاستكمال من صفحة {resumedFromPage}</span>
            <button
              type="button"
              onClick={() => {
                setResumedFromPage(null);
                scrollToPage(1);
              }}
              className="font-bold text-hi hover:underline cursor-pointer"
            >
              من البداية
            </button>
            <button
              type="button"
              onClick={() => setResumedFromPage(null)}
              aria-label="إخفاء التنبيه"
              className="text-[#A3A8B5] hover:text-white cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        {errorMsg ? (
          <div className="mx-auto my-12 max-w-md rounded-2xl border border-[rgba(241,236,226,0.15)] bg-[#1B1F2A] p-6 text-center space-y-4">
            <div className="text-3xl">📄</div>
            <p className="text-sm text-[#F1ECE2] leading-relaxed">{errorMsg}</p>
            <a
              href={getDownloadUrl(resource.storage_url, resource.title)}
              onClick={() => trackDownload("reader_error_fallback")}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-hi px-5 py-2.5 text-sm font-heading font-bold text-ink shadow-sm hover:bg-hi/90 transition-colors"
            >
              <span>⬇</span>
              <span>تحميل الملف مباشرة</span>
            </a>
          </div>
        ) : !pdfDoc ? (
          <div className="mx-auto max-w-xl space-y-3 py-8 text-center">
            <div
              className="mx-auto w-full rounded-2xl border border-[rgba(241,236,226,0.1)] bg-[#1B1F2A]/90 flex flex-col items-center justify-center gap-3 animate-pulse"
              style={{
                maxWidth: `${containerWidth}px`,
                aspectRatio: `${defaultAspectRatio}`,
              }}
            >
              <div className="h-8 w-8 rounded-full border-2 border-hi border-t-transparent animate-spin" />
              <p className="text-xs sm:text-sm text-[#A3A8B5] font-medium">
                جارٍ تجهيز الصفحة الأولى...
              </p>
            </div>
          </div>
        ) : (
          <div
            dir="ltr"
            className="mx-auto flex w-max min-w-full flex-col items-center gap-3 sm:gap-4"
          >
            {pagesArray.map((pageNum) => {
              const shouldRender =
                pageNum === initialTargetPage && !firstPageReady
                  ? true
                  : firstPageReady &&
                    Math.abs(pageNum - visiblePage) <= PAGE_WINDOW_RADIUS;
              const rawRatio = pageRatios[pageNum] || defaultAspectRatio;
              const displayRatio =
                extraRotation % 180 === 90 ? 1 / rawRatio : rawRatio;
              const pageAnnotations = annotationDoc.pages[pageNum] || [];
              const pageStarred = annotationDoc.starredPages.includes(pageNum);

              return (
                <div
                  key={pageNum}
                  data-page-slot={pageNum}
                  style={{
                    width: `${targetRenderWidth}px`,
                    aspectRatio: `${displayRatio}`,
                  }}
                  className="relative shrink-0 overflow-hidden rounded-xl border border-[rgba(241,236,226,0.1)] bg-[#161B24] shadow-xl"
                >
                  {/* Placeholder shown before page renders or after eviction */}
                  <div
                    dir="rtl"
                    className="absolute inset-0 flex items-center justify-center text-xs font-mono text-[#5A5E6B] select-none"
                  >
                    صفحة {pageNum} / {numPages}
                  </div>

                  {pageStarred && (
                    <span
                      title="صفحة مميزة بنجمة"
                      className="pointer-events-none absolute top-2 end-2 z-30 rounded-full bg-hi px-2 py-0.5 text-[10px] font-bold text-ink shadow-md"
                    >
                      ⭐
                    </span>
                  )}

                  {shouldRender && (
                    <div className="relative z-10 h-full w-full">
                      <PdfCanvasSurface
                        pdf={pdfDoc}
                        pageNum={pageNum}
                        targetWidth={targetRenderWidth}
                        extraRotation={extraRotation}
                        nightMode={isNightMode}
                        onRendered={handlePageRendered}
                      />

                      <PdfAnnotationLayer
                        pageNum={pageNum}
                        annotations={pageAnnotations}
                        noteNumberOffset={noteNumberOffsetsByPage[pageNum] || 0}
                        activeTool={effectiveTool}
                        activeColor={activeDrawColor}
                        activeNoteColor={noteColor}
                        extraRotation={extraRotation}
                        nightMode={isNightMode}
                        onAddAnnotation={handleAddAnnotation}
                        onRemoveAnnotation={handleRemoveAnnotation}
                        onOpenNote={(p, note) =>
                          setNoteEditor({
                            mode: "edit",
                            pageNum: p,
                            id: note.id,
                            point: { x: note.x, y: note.y },
                            text: note.text,
                            color: note.color,
                          })
                        }
                        onCreateNoteAt={(p, pt, color) =>
                          setNoteEditor({
                            mode: "create",
                            pageNum: p,
                            point: pt,
                            text: "",
                            color,
                          })
                        }
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Floating Pill shown in Fullscreen/Zen Mode (cleared above Netlify bottom-right badge) */}
      {isZenMode && (
        <div className="fixed bottom-[max(3.25rem,calc(env(safe-area-inset-bottom)+2.5rem))] sm:bottom-5 left-1/2 z-50 -translate-x-1/2 flex items-center gap-2 rounded-full border border-[rgba(241,236,226,0.2)] bg-[#1B1F2A]/90 px-3.5 py-2 text-xs text-[#F1ECE2] shadow-2xl backdrop-blur-md">
          <button
            type="button"
            onClick={() => scrollToPage(visiblePage - 1)}
            disabled={!pdfDoc || visiblePage <= 1}
            className="px-1.5 font-bold disabled:opacity-30 cursor-pointer"
            aria-label="السابقة"
          >
            ▲
          </button>
          <span className="font-mono font-semibold" dir="ltr">
            {pdfDoc ? `${visiblePage} / ${numPages}` : "—"}
          </span>
          <button
            type="button"
            onClick={() => scrollToPage(visiblePage + 1)}
            disabled={!pdfDoc || visiblePage >= numPages}
            className="px-1.5 font-bold disabled:opacity-30 cursor-pointer"
            aria-label="التالية"
          >
            ▼
          </button>
          <span className="h-4 w-px bg-white/20" />
          <button
            type="button"
            onClick={toggleFullscreen}
            className="font-heading font-bold text-hi hover:underline cursor-pointer"
          >
            إنهاء ملء الشاشة
          </button>
        </div>
      )}

      {/* Sticky Bottom Action Bar (Hidden in Zen/Fullscreen Mode) */}
      {!isZenMode && (
        <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[rgba(241,236,226,0.1)] bg-[#1B1F2A] px-3 pt-2.5 pb-[max(3.25rem,calc(env(safe-area-inset-bottom)+2.5rem))] sm:px-5 sm:ps-52 sm:pb-2.5 min-h-[64px]">
          <div className="flex flex-1 sm:flex-initial items-center justify-between sm:justify-start gap-1.5 sm:gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => scrollToPage(visiblePage - 1)}
                disabled={!pdfDoc || visiblePage <= 1}
                aria-label="الصفحة السابقة"
                className="min-h-[44px] rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-[#F1ECE2] hover:bg-white/10 active:scale-95 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-all"
              >
                ▲ السابقة
              </button>

              {isPageJumpOpen && pdfDoc ? (
                <form onSubmit={handlePageJumpSubmit} className="flex items-center gap-1">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={numPages}
                    autoFocus
                    value={pageJumpValue}
                    onChange={(e) => setPageJumpValue(e.target.value)}
                    onBlur={() => {
                      setIsPageJumpOpen(false);
                      setPageJumpValue("");
                    }}
                    placeholder={String(visiblePage)}
                    aria-label="انتقال إلى رقم الصفحة"
                    className="h-10 w-16 rounded-xl border border-hi bg-[#0F1218] px-2 text-center font-mono text-[16px] text-[#F1ECE2] outline-none"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  disabled={!pdfDoc}
                  onClick={() => {
                    setPageJumpValue(String(visiblePage));
                    setIsPageJumpOpen(true);
                  }}
                  title="اضغط للانتقال إلى صفحة معينة"
                  className="min-h-[40px] rounded-xl px-2.5 text-xs sm:text-sm font-mono text-[#F1ECE2] font-semibold hover:bg-white/10 cursor-pointer"
                  dir="ltr"
                >
                  {pdfDoc ? `${visiblePage} / ${numPages}` : "—"}
                </button>
              )}

              <button
                type="button"
                onClick={() => scrollToPage(visiblePage + 1)}
                disabled={!pdfDoc || visiblePage >= numPages}
                aria-label="الصفحة التالية"
                className="min-h-[44px] rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 px-3.5 py-1.5 text-xs font-semibold text-[#F1ECE2] hover:bg-white/10 active:scale-95 disabled:opacity-30 cursor-pointer disabled:cursor-not-allowed transition-all"
              >
                التالية ▼
              </button>
            </div>

            {/* Compact mobile zoom toggle */}
            {pdfDoc && (
              <button
                type="button"
                onClick={() => setZoomIndex((z) => (z + 1) % ZOOM_STEPS.length)}
                className="sm:hidden min-h-[44px] rounded-xl border border-[rgba(241,236,226,0.15)] bg-white/5 px-3 py-1.5 text-xs font-mono text-[#F1ECE2] active:scale-95 transition-all cursor-pointer"
                title="تغيير التكبير"
                aria-label={`التكبير الحالي ${Math.round(zoomScale * 100)} بالمئة`}
              >
                🔍 {Math.round(zoomScale * 100)}%
              </button>
            )}
          </div>

          {/* Docked Quiz CTA */}
          {quizQuestionCount > 0 && onStartQuiz && (
            <button
              type="button"
              onClick={() => onStartQuiz(resource.id)}
              className="inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-xl bg-hi px-5 py-2 text-xs sm:text-sm font-heading font-bold text-ink shadow-sm hover:bg-hi/90 active:scale-95 transition-all cursor-pointer"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 2l2.2 7.8L22 12l-7.8 2.2L12 22l-2.2-7.8L2 12l7.8-2.2z" />
              </svg>
              <span>اختبر فهمك ({quizQuestionCount} سؤال)</span>
            </button>
          )}
        </footer>
      )}

      {/* Arabic-Safe Sticky Note Editor Modal (16px textarea avoids iOS Safari auto-zoom) */}
      {noteEditor && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تحرير الملاحظة"
          dir="rtl"
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setNoteEditor(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-5 text-ink shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-heading text-lg font-bold text-ink">
                {noteEditor.mode === "create"
                  ? `إضافة ملاحظة (صفحة ${noteEditor.pageNum})`
                  : `تعديل الملاحظة (صفحة ${noteEditor.pageNum})`}
              </h3>
              <button
                type="button"
                onClick={() => setNoteEditor(null)}
                aria-label="إغلاق"
                className="h-9 w-9 rounded-xl border border-line bg-paper text-sm font-bold text-muted hover:text-ink cursor-pointer"
              >
                ✕
              </button>
            </div>

            <textarea
              autoFocus
              rows={4}
              value={noteEditor.text}
              onChange={(e) =>
                setNoteEditor((prev) =>
                  prev ? { ...prev, text: e.target.value } : null
                )
              }
              placeholder="اكتب ملاحظتك أو تنبيهك للامتحان هنا..."
              className="w-full rounded-xl border border-line bg-paper p-3 text-[16px] leading-relaxed text-ink placeholder:text-muted/70 outline-none focus:border-ink"
            />

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-muted">اللون:</span>
              {(Object.keys(NOTE_COLOR_STYLES) as NoteColor[]).map((cKey) => (
                <button
                  key={cKey}
                  type="button"
                  onClick={() =>
                    setNoteEditor((prev) =>
                      prev ? { ...prev, color: cKey } : null
                    )
                  }
                  style={{ backgroundColor: NOTE_COLOR_STYLES[cKey].pinBg }}
                  aria-label={NOTE_COLOR_STYLES[cKey].label}
                  className={`h-7 w-7 rounded-full border-2 cursor-pointer transition-transform ${
                    noteEditor.color === cKey
                      ? "border-ink scale-110"
                      : "border-transparent opacity-70"
                  }`}
                />
              ))}
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              {noteEditor.mode === "edit" && noteEditor.id ? (
                <button
                  type="button"
                  onClick={() => {
                    handleRemoveAnnotation(noteEditor.pageNum, noteEditor.id!);
                    setNoteEditor(null);
                    showToast("تم حذف الملاحظة");
                  }}
                  className="rounded-xl border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  حذف
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setNoteEditor(null)}
                  className="rounded-xl border border-line bg-paper px-4 py-2 text-xs font-semibold text-ink hover:bg-line/40 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={handleSaveNoteEditor}
                  className="rounded-xl bg-btn px-5 py-2 text-xs font-bold text-btn-ink hover:opacity-90 cursor-pointer"
                >
                  حفظ الملاحظة
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modalContent, document.body);
}
