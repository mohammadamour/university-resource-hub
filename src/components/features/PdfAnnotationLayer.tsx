"use client";

import { useRef, useState } from "react";
import {
  NOTE_COLOR_STYLES,
  createAnnotationId,
  normalizedToScreen,
  screenToNormalized,
  type AnnotationTool,
  type ExtraRotation,
  type NoteAnnotation,
  type NoteColor,
  type NormalizedPoint,
  type PageAnnotation,
  type StrokeAnnotation,
} from "@/lib/pdf-annotations";

interface PdfAnnotationLayerProps {
  pageNum: number;
  annotations: PageAnnotation[];
  noteNumberOffset: number; // Global sequential pin numbering across PDF pages
  activeTool: AnnotationTool;
  activeColor: string;
  activeNoteColor: NoteColor;
  extraRotation: ExtraRotation;
  nightMode: boolean;
  onAddAnnotation: (pageNum: number, item: PageAnnotation) => void;
  onRemoveAnnotation: (pageNum: number, annotationId: string) => void;
  onOpenNote: (pageNum: number, note: NoteAnnotation) => void;
  onCreateNoteAt: (pageNum: number, pt: NormalizedPoint, color: NoteColor) => void;
}

/** Converts normalized points into a smooth SVG polyline path string (0..1000 viewBox). */
function pointsToSvgPath(points: NormalizedPoint[], extraRotation: ExtraRotation): string {
  if (points.length === 0) return "";
  const mapped = points.map((p) => {
    const sp = normalizedToScreen(p, extraRotation);
    return { x: sp.x * 1000, y: sp.y * 1000 };
  });
  if (mapped.length === 1) {
    return `M ${mapped[0].x.toFixed(1)} ${mapped[0].y.toFixed(1)} L ${(mapped[0].x + 0.5).toFixed(1)} ${mapped[0].y.toFixed(1)}`;
  }

  let d = `M ${mapped[0].x.toFixed(1)} ${mapped[0].y.toFixed(1)}`;
  for (let i = 1; i < mapped.length - 1; i++) {
    const midX = (mapped[i].x + mapped[i + 1].x) / 2;
    const midY = (mapped[i].y + mapped[i + 1].y) / 2;
    d += ` Q ${mapped[i].x.toFixed(1)} ${mapped[i].y.toFixed(1)} ${midX.toFixed(1)} ${midY.toFixed(1)}`;
  }
  const last = mapped[mapped.length - 1];
  d += ` L ${last.x.toFixed(1)} ${last.y.toFixed(1)}`;
  return d;
}

function pointToSegmentDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return (px - ax) ** 2 + (py - ay) ** 2;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return (px - (ax + t * dx)) ** 2 + (py - (ay + t * dy)) ** 2;
}

function hitTestStroke(
  stroke: StrokeAnnotation,
  pt: NormalizedPoint,
  tolerance = 0.032
): boolean {
  const tolSq = tolerance * tolerance;
  const pts = stroke.points;
  for (let i = 0; i < pts.length; i++) {
    if ((pt.x - pts[i].x) ** 2 + (pt.y - pts[i].y) ** 2 <= tolSq) return true;
    if (i < pts.length - 1) {
      if (
        pointToSegmentDistSq(
          pt.x,
          pt.y,
          pts[i].x,
          pts[i].y,
          pts[i + 1].x,
          pts[i + 1].y
        ) <= tolSq
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Lightweight SVG + Pin overlay mounted strictly inside the +/-2 visible page slots.
 * When `activeTool === "select"`, drawing canvas is `pointer-events-none` so scrolling,
 * zooming, and reading work identically to read-only mode.
 */
export default function PdfAnnotationLayer({
  pageNum,
  annotations,
  noteNumberOffset,
  activeTool,
  activeColor,
  activeNoteColor,
  extraRotation,
  nightMode,
  onAddAnnotation,
  onRemoveAnnotation,
  onOpenNote,
  onCreateNoteAt,
}: PdfAnnotationLayerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draftPoints, setDraftPoints] = useState<NormalizedPoint[] | null>(null);
  const isDrawingRef = useRef(false);
  const draftPointsRef = useRef<NormalizedPoint[]>([]);

  const isInteractive = activeTool !== "select";

  const getNormalizedPoint = (e: React.PointerEvent<HTMLDivElement>): NormalizedPoint => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return { x: 0, y: 0 };
    const sx = (e.clientX - rect.left) / rect.width;
    const sy = (e.clientY - rect.top) / rect.height;
    return screenToNormalized({ x: sx, y: sy }, extraRotation);
  };

  const eraseAtPoint = (pt: NormalizedPoint) => {
    for (let i = annotations.length - 1; i >= 0; i--) {
      const item = annotations[i];
      if (item.kind === "stroke" && hitTestStroke(item, pt)) {
        onRemoveAnnotation(pageNum, item.id);
        return;
      }
      if (item.kind === "note") {
        const distSq = (pt.x - item.x) ** 2 + (pt.y - item.y) ** 2;
        if (distSq <= 0.045 * 0.045) {
          onRemoveAnnotation(pageNum, item.id);
          return;
        }
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    // Ignore secondary mouse buttons (right-click)
    if (e.pointerType === "mouse" && e.button !== 0) return;

    const pt = getNormalizedPoint(e);

    if (activeTool === "note") {
      e.stopPropagation();
      onCreateNoteAt(pageNum, pt, activeNoteColor);
      return;
    }

    if (activeTool === "eraser") {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      eraseAtPoint(pt);
      return;
    }

    if (activeTool === "pen" || activeTool === "highlight") {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      draftPointsRef.current = [pt];
      setDraftPoints([pt]);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingRef.current) return;
    e.stopPropagation();
    const pt = getNormalizedPoint(e);

    if (activeTool === "eraser") {
      eraseAtPoint(pt);
      return;
    }

    const prev = draftPointsRef.current;
    const last = prev[prev.length - 1];
    // Thin points slightly so freehand curves stay silky & lightweight in IndexedDB/JSON
    if (last && (pt.x - last.x) ** 2 + (pt.y - last.y) ** 2 < 0.000016) {
      return;
    }
    const next = [...prev, pt];
    draftPointsRef.current = next;
    setDraftPoints(next);
  };

  const finalizeStroke = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Safe cleanup
    }

    if (activeTool === "pen" || activeTool === "highlight") {
      const pts = draftPointsRef.current;
      if (pts.length >= 2) {
        const stroke: StrokeAnnotation = {
          id: createAnnotationId(activeTool === "highlight" ? "hl" : "pen"),
          kind: "stroke",
          tool: activeTool,
          color: activeColor,
          widthRatio: activeTool === "highlight" ? 0.028 : 0.0042,
          opacity: activeTool === "highlight" ? 0.36 : 0.95,
          points: pts,
          createdAt: Date.now(),
        };
        onAddAnnotation(pageNum, stroke);
      }
      draftPointsRef.current = [];
      setDraftPoints(null);
    }
  };

  const strokes = annotations.filter((a): a is StrokeAnnotation => a.kind === "stroke");
  const notes = annotations.filter((a): a is NoteAnnotation => a.kind === "note");

  return (
    <div
      ref={containerRef}
      dir="ltr"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finalizeStroke}
      onPointerCancel={finalizeStroke}
      className={`absolute inset-0 z-20 ${
        isInteractive ? "pointer-events-auto touch-none cursor-crosshair" : "pointer-events-none"
      } ${activeTool === "note" ? "cursor-copy" : activeTool === "eraser" ? "cursor-cell" : ""}`}
    >
      {/* Vector Stroke Layer */}
      <svg
        viewBox="0 0 1000 1000"
        preserveAspectRatio="none"
        className="h-full w-full block"
      >
        {strokes.map((s) => (
          <path
            key={s.id}
            d={pointsToSvgPath(s.points, extraRotation)}
            fill="none"
            stroke={s.color}
            strokeWidth={s.widthRatio * 1000}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={nightMode && s.tool === "highlight" ? 0.42 : s.opacity}
            style={{
              mixBlendMode:
                s.tool === "highlight" && !nightMode ? "multiply" : "normal",
            }}
          />
        ))}

        {draftPoints && draftPoints.length >= 1 && (activeTool === "pen" || activeTool === "highlight") && (
          <path
            d={pointsToSvgPath(draftPoints, extraRotation)}
            fill="none"
            stroke={activeColor}
            strokeWidth={activeTool === "highlight" ? 28 : 4.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeOpacity={activeTool === "highlight" ? 0.36 : 0.95}
            style={{
              mixBlendMode:
                activeTool === "highlight" && !nightMode ? "multiply" : "normal",
            }}
          />
        )}
      </svg>

      {/* Interactive Sticky-Note Pin Badges */}
      {notes.map((note, idx) => {
        const sp = normalizedToScreen({ x: note.x, y: note.y }, extraRotation);
        const style = NOTE_COLOR_STYLES[note.color] || NOTE_COLOR_STYLES.yellow;
        const badgeNumber = noteNumberOffset + idx + 1;

        return (
          <button
            key={note.id}
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              if (activeTool === "eraser") {
                onRemoveAnnotation(pageNum, note.id);
              } else {
                onOpenNote(pageNum, note);
              }
            }}
            style={{
              left: `${sp.x * 100}%`,
              top: `${sp.y * 100}%`,
              backgroundColor: style.pinBg,
              color: style.pinText,
            }}
            title={note.text || "ملاحظة"}
            aria-label={`ملاحظة رقم ${badgeNumber}`}
            className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-xs font-mono font-bold shadow-md transition-transform hover:scale-110 active:scale-95 cursor-pointer"
          >
            {badgeNumber}
          </button>
        );
      })}
    </div>
  );
}
