/**
 * Client-Side PDF Annotation Flattener & Arabic-Safe Export Engine.
 *
 * WHY client-side pdf-lib (0 server/Netlify bandwidth)?
 * - Keeps original PDFs immutable in Supabase Storage.
 * - Burns highlights, pen strokes, and numbered note pins directly into a new
 *   downloadable Blob right inside the student's browser.
 *
 * WHY offscreen <canvas dir="rtl"> PNG stamping for Arabic notes?
 * - `pdf-lib`'s built-in `drawText()` does NOT support Arabic RTL shaping or
 *   ligatures — it renders disconnected, backwards letters.
 * - Rendering a crisp Warm Parchment "My Notes" appendix page (and pin badges)
 *   onto an HTML5 Canvas uses the browser's native Arabic shaping engine and
 *   embeds them as lossless PNGs with zero extra font bundle weight.
 */

import { PDFDocument, rgb } from "pdf-lib";
import {
  NOTE_COLOR_STYLES,
  type NoteAnnotation,
  type ResourceAnnotationDoc,
} from "@/lib/pdf-annotations";

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return { r: 0.98, g: 0.8, b: 0.08 };
  const num = parseInt(clean, 16);
  return {
    r: ((num >> 16) & 255) / 255,
    g: ((num >> 8) & 255) / 255,
    b: (num & 255) / 255,
  };
}

/**
 * Converts a normalized point `(nx, ny)` in native viewport space (top-left origin,
 * with PDF page's native `/Rotate` applied) into `pdf-lib`'s unrotated CropBox space
 * (bottom-left origin).
 */
function viewportNormalizedToPdfCoords(
  nx: number,
  ny: number,
  box: { x: number; y: number; width: number; height: number },
  nativeRotationDeg: number
): { x: number; y: number } {
  const rot = ((nativeRotationDeg % 360) + 360) % 360;
  // Convert top-left viewport fraction (nx, ny) -> unrotated bottom-left PDF fraction (ux, uy)
  let ux = nx;
  let uy = 1 - ny;

  if (rot === 90) {
    ux = 1 - ny;
    uy = 1 - nx;
  } else if (rot === 180) {
    ux = 1 - nx;
    uy = ny;
  } else if (rot === 270) {
    ux = ny;
    uy = nx;
  }

  return {
    x: box.x + ux * box.width,
    y: box.y + uy * box.height,
  };
}

/**
 * Generates a crisp circular numbered badge PNG for a sticky note pin.
 */
function renderPinBadgePng(
  noteNumber: number,
  bgHex: string,
  textHex: string
): string | null {
  if (typeof document === "undefined") return null;
  const size = 96;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, size, size);

  // Subtle drop shadow ring
  ctx.beginPath();
  ctx.arc(size / 2, size / 2 + 2, 40, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(27, 31, 42, 0.28)";
  ctx.fill();

  // Main badge
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, 39, 0, Math.PI * 2);
  ctx.fillStyle = bgHex;
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = "#FFFFFF";
  ctx.stroke();

  // Number label
  ctx.fillStyle = textHex;
  ctx.font = "700 40px ui-monospace, SFMono-Regular, Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(noteNumber), size / 2, size / 2 + 2);

  return canvas.toDataURL("image/png");
}

interface ExportedNoteEntry {
  noteNumber: number;
  pageNum: number;
  note: NoteAnnotation;
}

function wrapArabicText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text.replace(/\r/g, "").split("\n");
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      lines.push("");
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Renders Warm Parchment RTL appendix pages summarizing all sticky notes so
 * Arabic ligatures and mixed English/Arabic exam terms render with 100% fidelity.
 */
function renderNotesAppendixCanvases(
  title: string,
  entries: ExportedNoteEntry[],
  starredPages: number[]
): HTMLCanvasElement[] {
  const W = 1240; // A4 @ 150 DPI
  const H = 1754;
  const PAD = 72;
  const CONTENT_W = W - PAD * 2;
  const canvases: HTMLCanvasElement[] = [];

  const createPage = (pageIdx: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; y: number } => {
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;

    // Warm parchment backdrop
    ctx.fillStyle = "#F4EFE6";
    ctx.fillRect(0, 0, W, H);

    // Subtle header rule
    ctx.fillStyle = "#1B1F2A";
    ctx.fillRect(PAD, PAD, CONTENT_W, 8);

    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";

    if (pageIdx === 0) {
      ctx.fillStyle = "#1B1F2A";
      ctx.font = "700 42px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
      ctx.fillText("ملخص ملاحظاتي على الملف", W - PAD, PAD + 26);

      ctx.fillStyle = "#5A5E6B";
      ctx.font = "500 24px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
      const safeTitle = title.length > 70 ? `${title.slice(0, 68)}…` : title;
      ctx.fillText(safeTitle, W - PAD, PAD + 84);

      let headerBottom = PAD + 132;
      if (starredPages.length > 0) {
        const starLine = `⭐ الصفحات المميزة بنجمة: ${starredPages.join("، ")}`;
        ctx.fillStyle = "#7A4F0C";
        ctx.font = "600 22px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
        ctx.fillText(starLine, W - PAD, headerBottom);
        headerBottom += 42;
      }

      ctx.fillStyle = "#DDD5C4";
      ctx.fillRect(PAD, headerBottom, CONTENT_W, 2);

      // Footer
      ctx.fillStyle = "#5A5E6B";
      ctx.font = "500 20px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("تم التصدير بواسطة منصة ملخصات — molakhasat.me", W / 2, H - 56);
      ctx.textAlign = "right";

      canvases.push(canvas);
      return { canvas, ctx, y: headerBottom + 28 };
    }

    ctx.fillStyle = "#5A5E6B";
    ctx.font = "600 24px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
    ctx.fillText(`تابع: ملاحظاتي (${pageIdx + 1})`, W - PAD, PAD + 24);

    ctx.fillStyle = "#5A5E6B";
    ctx.font = "500 20px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("تم التصدير بواسطة منصة ملخصات — molakhasat.me", W / 2, H - 56);
    ctx.textAlign = "right";

    canvases.push(canvas);
    return { canvas, ctx, y: PAD + 76 };
  };

  let state = createPage(0);
  const BOTTOM_LIMIT = H - 104;

  for (const entry of entries) {
    const style = NOTE_COLOR_STYLES[entry.note.color] || NOTE_COLOR_STYLES.yellow;
    state.ctx.font = "500 24px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
    const lines = wrapArabicText(state.ctx, entry.note.text || "(ملاحظة فارغة)", CONTENT_W - 72);
    const cardHeight = 58 + lines.length * 36 + 24;

    if (state.y + cardHeight > BOTTOM_LIMIT && state.y > PAD + 200) {
      state = createPage(canvases.length);
    }

    const { ctx, y } = state;
    // Card surface
    ctx.fillStyle = style.bg;
    ctx.strokeStyle = style.border;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(PAD, y, CONTENT_W, cardHeight, 18);
    ctx.fill();
    ctx.stroke();

    // Accent bar on RTL start (right)
    ctx.fillStyle = style.pinBg;
    ctx.beginPath();
    ctx.roundRect(W - PAD - 12, y, 12, cardHeight, [0, 18, 18, 0]);
    ctx.fill();

    // Card header (note # and page)
    ctx.direction = "rtl";
    ctx.textAlign = "right";
    ctx.fillStyle = "#1B1F2A";
    ctx.font = "700 22px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
    ctx.fillText(`ملاحظة #${entry.noteNumber}  •  صفحة ${entry.pageNum}`, W - PAD - 36, y + 18);

    // Note lines
    ctx.font = "500 24px 'IBM Plex Sans Arabic', Tajawal, Arial, sans-serif";
    ctx.fillStyle = "#1B1F2A";
    let lineY = y + 58;
    for (const line of lines) {
      if (line) {
        ctx.fillText(line, W - PAD - 36, lineY);
      }
      lineY += 36;
    }

    state.y += cardHeight + 20;
  }

  return canvases;
}

export interface ExportPdfOptions {
  storageUrl: string;
  title: string;
  doc: ResourceAnnotationDoc;
  onStatus?: (message: string) => void;
}

/**
 * Fetches the source PDF from Supabase Storage, burns highlights/pen strokes/note pins
 * onto annotated pages, appends an Arabic-shaped notes summary page if sticky notes
 * exist, and returns the resulting PDF Blob ready for download or iOS Share Sheet.
 */
export async function exportAnnotatedPdf({
  storageUrl,
  title,
  doc,
  onStatus,
}: ExportPdfOptions): Promise<{ blob: Blob; fileName: string }> {
  onStatus?.("جارٍ تحميل النسخة الأصلية لتطبيق تعديلاتك...");

  const response = await fetch(storageUrl, { mode: "cors" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const sourceBytes = await response.arrayBuffer();
  onStatus?.("جارٍ دمج التحديدات والملاحظات...");

  const pdfDoc = await PDFDocument.load(sourceBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();
  const noteEntries: ExportedNoteEntry[] = [];
  let noteCounter = 0;

  const sortedPageNums = Object.keys(doc.pages)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 1 && n <= pages.length)
    .sort((a, b) => a - b);

  // Cache embedded pin images per (noteNumber, color) isn't needed since numbers are unique
  for (const pageNum of sortedPageNums) {
    const annotations = doc.pages[pageNum];
    if (!annotations || annotations.length === 0) continue;

    const page = pages[pageNum - 1];
    const box = page.getCropBox() || page.getMediaBox();
    const rot = page.getRotation().angle || 0;
    const visualWidth = rot % 180 === 90 ? box.height : box.width;

    for (const item of annotations) {
      if (item.kind === "stroke") {
        if (item.points.length < 2) continue;
        const color = hexToRgb(item.color);
        const thickness = Math.max(0.8, item.widthRatio * visualWidth);
        const pdfColor = rgb(color.r, color.g, color.b);

        for (let i = 0; i < item.points.length - 1; i++) {
          const p1 = viewportNormalizedToPdfCoords(
            item.points[i].x,
            item.points[i].y,
            box,
            rot
          );
          const p2 = viewportNormalizedToPdfCoords(
            item.points[i + 1].x,
            item.points[i + 1].y,
            box,
            rot
          );
          page.drawLine({
            start: p1,
            end: p2,
            thickness,
            color: pdfColor,
            opacity: item.opacity,
          });
        }
      } else if (item.kind === "note") {
        noteCounter += 1;
        noteEntries.push({ noteNumber: noteCounter, pageNum, note: item });

        const style = NOTE_COLOR_STYLES[item.color] || NOTE_COLOR_STYLES.yellow;
        const pngDataUrl = renderPinBadgePng(noteCounter, style.pinBg, style.pinText);
        if (pngDataUrl) {
          const embeddedPin = await pdfDoc.embedPng(pngDataUrl);
          const pt = viewportNormalizedToPdfCoords(item.x, item.y, box, rot);
          const pinSize = Math.max(18, Math.min(26, visualWidth * 0.04));
          page.drawImage(embeddedPin, {
            x: pt.x - pinSize / 2,
            y: pt.y - pinSize / 2,
            width: pinSize,
            height: pinSize,
          });
        }
      }
    }
  }

  // Append Arabic-shaped Warm Parchment Notes Summary page(s) when sticky notes exist
  if (noteEntries.length > 0) {
    onStatus?.("جارٍ تنسيق صفحة ملخص الملاحظات...");
    const canvases = renderNotesAppendixCanvases(
      title,
      noteEntries,
      doc.starredPages || []
    );
    for (const canvas of canvases) {
      const pngUrl = canvas.toDataURL("image/png");
      const pngImage = await pdfDoc.embedPng(pngUrl);
      const summaryPage = pdfDoc.addPage([595.28, 841.89]); // Standard A4 in PDF points
      summaryPage.drawImage(pngImage, {
        x: 0,
        y: 0,
        width: 595.28,
        height: 841.89,
      });
    }
  }

  onStatus?.("جارٍ تجهيز الملف للتحميل...");
  const savedBytes = await pdfDoc.save();
  // Copy into a plain ArrayBuffer-backed Uint8Array so TypeScript 5+ BlobPart typing stays strict
  const blobBuffer = new Uint8Array(savedBytes.byteLength);
  blobBuffer.set(savedBytes);
  const blob = new Blob([blobBuffer], { type: "application/pdf" });

  const cleanTitle = (title || "ملخص")
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .slice(0, 70);
  const fileName = `${cleanTitle} - ملاحظاتي.pdf`;

  return { blob, fileName };
}

/**
 * Triggers a browser download for a generated PDF Blob with iOS Share Sheet fallback.
 */
export async function triggerPdfBlobDownload(
  blob: Blob,
  fileName: string
): Promise<"downloaded" | "shared"> {
  const isIOS =
    typeof navigator !== "undefined" &&
    /iP(ad|hone|od)/.test(navigator.userAgent);

  // On iOS Safari / WKWebView, <a download> on Blob URLs is unreliable — prefer native Share Sheet
  if (isIOS && typeof navigator !== "undefined" && navigator.canShare) {
    try {
      const file = new File([blob], fileName, { type: "application/pdf" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: fileName });
        return "shared";
      }
    } catch (err) {
      // User canceled share sheet or share unavailable; fall through to anchor download
      if ((err as { name?: string })?.name === "AbortError") {
        return "shared";
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return "downloaded";
}
