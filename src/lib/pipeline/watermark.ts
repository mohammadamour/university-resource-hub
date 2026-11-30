import {
  PDFDocument,
  rgb,
  degrees,
  StandardFonts,
  PDFName,
  PDFArray,
  PDFString,
} from "pdf-lib";
import { SITE_URL } from "@/lib/constants";

export interface WatermarkOptions {
  /** Custom text to stamp inside the pill. Defaults to platform brand text. */
  text?: string;
  /** Opacity of the background pill capsule from 0.0 to 1.0 (default: 0.96) */
  opacity?: number;
  /** Explicit font size override in points. If omitted, defaults to prominent 11.5pt. */
  fontSize?: number;
  /** Resource ID for dedicated redirect route /r/:resourceId */
  resourceId?: string;
  /** Whether to stamp the subtle diagonal whisper watermark across page center (default: true) */
  includeCenterWatermark?: boolean;
}

/** Molakhasat Meem bookmark ribbon SVG path normalized to a 10x10 bounding box */
const LOGO_MEEM_RIBBON_SVG_PATH =
  "M 2 0 C 0.9 0 0 0.9 0 2 L 0 5 C 0 6.1 0.9 7 2 7 L 7 7 L 7 10 L 8.5 8.8 L 10 10 L 10 2 C 10 0.9 9.1 0 8 0 Z M 2.2 2 L 7.8 2 L 7.8 5 L 2.2 5 Z";

const DEFAULT_BRAND_TEXT = "MOLAKHASAT.ME | ACADEMIC HUB";

/**
 * Stamps a prominent, defensive brand watermark onto every page in a PDF.
 *
 * DEFENSIVE ARCHITECTURE:
 * 1. Prominent Footer Capsule (~240pt × 26pt): Sits at y=5 with height=26pt, reaching y=31pt.
 *    With 0.96 opacity, it completely blankets and conceals legacy 16pt watermarks on retroactive
 *    re-stamping, while preventing competitors from overlaying their badges without obliterating
 *    the bottom slide margins.
 * 2. Golden Accent Frame: Uses golden yellow (#F2D43A) border (1.2pt) and highlight stroke behind the
 *    vector Meem ribbon, projecting an unmistakable, authoritative "official academic verified" stamp.
 * 3. Diagonal Whisper Center Watermark: Renders 'molakhasat.me' at 35° rotation with 4.5% opacity across
 *    page center. Invisible enough to not impede mobile reading or math formulas, but permanently baked
 *    into page content streams so cropped or screenshot PDFs retain indisputable brand provenance.
 * 4. Native PDF Metadata Injection: Hardwires Title/Author/Creator/Producer into the PDF dictionary.
 * 5. Native Interactive Hitbox: Embeds a PDF link annotation spanning the entire bottom capsule
 *    routing students directly to /r/:resourceId.
 */
export async function watermarkPdf(
  inputBuffer: ArrayBuffer,
  options: WatermarkOptions = {}
): Promise<ArrayBuffer> {
  try {
    const pdfDoc = await PDFDocument.load(inputBuffer, {
      ignoreEncryption: true,
      parseSpeed: 1,
    });

    const font = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
    const pillOpacity = options.opacity ?? 0.96;
    const includeCenter = options.includeCenterWatermark ?? true;

    // Resolve domain and target redirect URL
    const siteUrl = (process.env.NEXT_PUBLIC_SITE_URL || SITE_URL).replace(/\/+$/, "");
    const linkPath = options.resourceId ? `/r/${options.resourceId}` : "";
    const clickUrl = `${siteUrl}${linkPath}`;

    // Inject permanent native PDF document properties (invisible armor)
    pdfDoc.setAuthor("molakhasat.me");
    pdfDoc.setCreator("Molakhasat Academic Platform (molakhasat.me)");
    pdfDoc.setProducer("molakhasat.me");
    if (options.resourceId) {
      pdfDoc.setSubject(`Resource ID: ${options.resourceId} — molakhasat.me/r/${options.resourceId}`);
    }

    // Sanitize input text: remove unicode sparkles if passed by caller to prevent WinAnsi crash
    const displayText = (options.text ?? DEFAULT_BRAND_TEXT)
      .replace(/✦/g, "")
      .trim();

    const pages = pdfDoc.getPages();

    for (const page of pages) {
      const { width, height } = page.getSize();

      // ── Stage A: Subtle Diagonal Whisper Watermark across Page Center ────────
      if (includeCenter && width > 100 && height > 100) {
        const centerText = "molakhasat.me";
        const centerSize = Math.max(36, Math.min(width * 0.085, 54));
        const centerTextWidth = font.widthOfTextAtSize(centerText, centerSize);
        const rad = (35 * Math.PI) / 180;

        page.drawText(centerText, {
          x: Math.round(width / 2 - (centerTextWidth / 2) * Math.cos(rad)),
          y: Math.round(height / 2 - (centerTextWidth / 2) * Math.sin(rad)),
          size: centerSize,
          font,
          color: rgb(0.12, 0.14, 0.2),
          opacity: 0.045, // 4.5% whisper opacity: visible on zoom/scrutiny, harmless for reading
          rotate: degrees(35),
        });
      }

      // ── Stage B: Prominent Gold-Bordered Bottom Brand Capsule ────────────────
      const fontSize = options.fontSize ?? 11.5;
      const textWidth = font.widthOfTextAtSize(displayText, fontSize);
      const textHeight = font.heightAtSize(fontSize);

      // Icon & Layout Metrics (Substantially enlarged from legacy 8px icon / 16pt pill)
      const iconSize = 12;
      const iconScale = iconSize / 10;
      const gap = 7;
      const padX = 14;

      const totalContentWidth = iconSize + gap + textWidth;
      const pillWidth = Math.round(totalContentWidth + padX * 2);
      const pillHeight = 26; // Covers legacy y=5..21 pill completely with 5pt top/bottom breathing room

      // Hug the bottom edge (5 points above canvas bottom)
      const pillX = Math.round((width - pillWidth) / 2);
      const pillY = 5;

      // 1. Draw Solid Dark Ink Capsule (#161922) with Golden Border (#F2D43A)
      page.drawRectangle({
        x: pillX,
        y: pillY,
        width: pillWidth,
        height: pillHeight,
        color: rgb(0.09, 0.1, 0.14), // Deep Ink (#161922)
        opacity: pillOpacity,
        borderColor: rgb(0.95, 0.83, 0.23), // Golden Yellow (#F2D43A)
        borderWidth: 1.2,
        borderOpacity: 0.9,
      });

      const contentStartX = pillX + padX;

      // 2a. Draw Yellow Highlighter Stroke Accent behind Meem ribbon
      page.drawRectangle({
        x: contentStartX - 1.5,
        y: pillY + (pillHeight - 5) / 2,
        width: 8,
        height: 5,
        color: rgb(0.95, 0.83, 0.23), // Golden Yellow highlight (#F2D43A)
        opacity: 0.95,
      });

      // 2b. Draw Vector Meem Bookmark Ribbon in Warm Parchment White
      const logoY = pillY + (pillHeight + iconSize) / 2;

      page.drawSvgPath(LOGO_MEEM_RIBBON_SVG_PATH, {
        x: contentStartX,
        y: logoY,
        scale: iconScale,
        color: rgb(0.98, 0.97, 0.95), // Warm parchment white text (#FBF8F2)
      });

      // 3. Draw Brand Text
      const textX = contentStartX + iconSize + gap;
      const textY = pillY + (pillHeight - textHeight) / 2 + 1;

      page.drawText(displayText, {
        x: textX,
        y: textY,
        size: fontSize,
        font,
        color: rgb(0.98, 0.97, 0.95), // Crisp parchment white text
      });

      // 4. Embed Native PDF Clickable Link Annotation over the entire Pill Bounding Box
      try {
        const linkAnnot = pdfDoc.context.obj({
          Type: "Annot",
          Subtype: "Link",
          Rect: [pillX, pillY, pillX + pillWidth, pillY + pillHeight],
          Border: [0, 0, 0],
          C: [0, 0, 0],
          A: {
            Type: "Action",
            S: "URI",
            URI: PDFString.of(clickUrl),
          },
        });

        const linkAnnotRef = pdfDoc.context.register(linkAnnot);

        const rawAnnots = page.node.lookup(PDFName.of("Annots"));
        let annotsArray: PDFArray;

        if (rawAnnots instanceof PDFArray) {
          annotsArray = rawAnnots;
        } else {
          annotsArray = pdfDoc.context.obj([]);
          page.node.set(PDFName.of("Annots"), annotsArray);
        }

        annotsArray.push(linkAnnotRef);
      } catch (annotErr) {
        console.warn("[watermark] Failed to attach link annotation to page:", annotErr);
      }
    }

    const modifiedBytes = await pdfDoc.save();
    return modifiedBytes.buffer.slice(
      modifiedBytes.byteOffset,
      modifiedBytes.byteOffset + modifiedBytes.byteLength
    ) as ArrayBuffer;
  } catch (err) {
    console.warn(
      "[watermark] Failed to watermark PDF, returning original buffer:",
      err
    );
    return inputBuffer;
  }
}

