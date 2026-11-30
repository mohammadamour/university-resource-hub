import zlib from "node:zlib";
import {
  PDFDocument,
  PDFPage,
  rgb,
  degrees,
  StandardFonts,
  PDFName,
  PDFArray,
  PDFString,
  PDFRef,
  PDFRawStream,
} from "pdf-lib";
import { SITE_URL } from "@/lib/constants";

export interface WatermarkOptions {
  /** Opacity of the background pill capsule from 0.0 to 1.0 (default: 0.96) */
  opacity?: number;
  /** Explicit font size override for domain text in points (default: 10.5pt). */
  fontSize?: number;
  /** Resource ID for dedicated redirect route /r/:resourceId */
  resourceId?: string;
  /** Whether to stamp the subtle diagonal whisper watermark across page center (default: true) */
  includeCenterWatermark?: boolean;
}

/** Molakhasat Meem bookmark ribbon SVG path normalized to a 10x10 bounding box */
const LOGO_MEEM_RIBBON_SVG_PATH =
  "M 2 0 C 0.9 0 0 0.9 0 2 L 0 5 C 0 6.1 0.9 7 2 7 L 7 7 L 7 10 L 8.5 8.8 L 10 10 L 10 2 C 10 0.9 9.1 0 8 0 Z M 2.2 2 L 7.8 2 L 7.8 5 L 2.2 5 Z";

/** Native Arabic calligraphy for 'ملخصات' normalized to an 84x19 vector bounding box */
const ARABIC_MOLAKHASAT_SVG_PATH =
  "M18.65 18.94L6.36 18.94Q5.46 18.94 4.88 18.93Q4.29 18.91 4.00 18.88Q3.44 18.82 2.75 18.57Q1.54 18.16 0.78 16.90Q0.00 15.64 0.00 14.09Q0.00 13.48 0.08 12.83Q0.16 12.19 0.41 11.46Q0.70 10.58 1.11 9.88Q1.51 9.18 1.93 8.55L2.75 9.08Q2.43 9.67 2.22 10.15Q2.01 10.63 1.89 10.97Q1.67 11.66 1.67 12.30Q1.67 13.14 2.20 13.81Q2.75 14.49 3.60 14.68Q4.12 14.81 4.94 14.88Q5.76 14.96 6.68 14.96L17.27 14.96Q16.85 13.80 16.60 13.37Q16.27 12.80 15.60 11.95L16.92 8.55Q18.02 10.12 18.35 11.43Q18.65 12.60 18.65 14.79L18.65 18.94ZM13.48 5.04L11.95 7.88L9.79 6.80L8.55 9.17L5.89 7.68L7.50 4.69L9.58 5.86L10.75 3.54L13.48 5.04ZM25.68 18.94L23.63 18.94Q21.91 18.94 21.15 17.53Q20.30 15.98 20.30 12.30L20.30 8.13Q20.30 6.71 19.91 5.92Q19.72 5.54 19.03 4.82L20.61 1.16Q21.46 2.33 21.80 3.47Q22.19 4.80 22.19 6.87L22.19 9.76Q22.19 12.82 22.60 14.00Q22.92 14.96 23.63 14.96L25.68 14.96L25.68 18.94ZM48.82 18.94L33.31 18.94Q32.27 18.94 31.65 18.42Q31.03 17.90 30.59 16.73Q29.65 18.03 28.80 18.50Q28.02 18.93 26.75 18.93L24.65 18.94L24.65 14.96L26.75 14.94Q28.45 14.94 29.33 14.09Q30.35 13.10 30.64 10.66L31.64 10.81Q31.60 11.34 31.58 11.66Q31.52 12.63 31.52 13.21Q31.52 14.05 31.96 14.50Q32.40 14.96 33.12 14.96Q33.84 14.96 34.45 14.66Q35.05 14.37 36.36 13.45L41.60 9.70Q42.52 9.04 42.99 8.76Q44.06 8.12 45.06 8.12Q46.70 8.12 47.68 9.27Q48.82 10.62 48.82 13.33L48.82 18.94ZM46.77 13.46Q46.77 12.80 45.73 12.39Q44.87 12.06 43.80 12.06Q42.83 12.06 41.62 12.68Q40.42 13.30 38.12 14.96L41.95 14.96Q46.77 14.96 46.77 13.46ZM64.53 18.94L47.80 18.94L47.80 14.96L58.21 14.96Q56.44 13.13 54.93 12.32Q53.60 11.60 52.32 11.60Q51.94 11.60 51.63 11.64Q51.31 11.67 50.71 11.81Q51.52 9.96 52.51 9.08Q53.50 8.20 54.76 8.20Q55.72 8.20 56.62 8.67Q57.51 9.14 58.62 10.18Q59.50 11.00 61.11 12.74Q62.21 13.97 62.79 14.34Q63.37 14.71 64.53 14.96L64.53 18.94ZM58.64 3.34L56.88 6.62L53.45 4.83L55.22 1.52L58.64 3.34ZM71.56 18.94L63.50 18.94L63.50 14.96L69.80 14.96L68.03 5.01L67.09 4.39Q67.09 3.53 67.35 2.65Q67.69 1.54 68.50 0.00L69.17 0.35Q69.17 0.44 69.11 0.82Q69.11 1.30 69.73 1.76Q70.27 2.17 71.46 2.67Q71.32 3.60 71.07 4.50Q70.81 5.39 70.49 6.09L69.96 5.89L71.56 14.96L71.56 18.94ZM84.01 18.93Q82.47 18.93 80.39 18.33Q78.56 17.80 77.17 17.08Q76.32 18.35 75.07 18.75Q74.47 18.94 73.43 18.94L70.53 18.94L70.53 14.96L73.43 14.96Q74.75 14.96 75.53 14.63Q76.52 14.22 76.90 13.21Q77.74 11.35 79.04 10.15Q80.20 9.08 81.01 9.08Q81.75 9.08 82.85 11.34Q84.01 13.73 84.01 15.73L84.01 18.93ZM81.27 14.50Q81.27 14.18 80.64 13.39Q79.94 12.51 79.42 12.51Q78.85 12.51 78.46 13.83Q79.22 14.12 79.61 14.27Q80.80 14.71 80.95 14.71Q81.27 14.71 81.27 14.50Z";

const DOMAIN_TEXT = "molakhasat.me";

/**
 * Strips previous Molakhasat watermark content streams and link annotations from a page.
 * Makes watermarking 100% idempotent, preventing multiple runs from stacking visual artifacts.
 */
function stripPreviousWatermarks(doc: PDFDocument, page: PDFPage): void {
  // 1. Clean Content Streams
  const rawContents = page.node.lookup(PDFName.of("Contents"));
  if (rawContents) {
    const streams: any[] = rawContents instanceof PDFArray ? rawContents.asArray() : [rawContents];
    const keep: any[] = [];

    for (const ref of streams) {
      if (!(ref instanceof PDFRef)) {
        keep.push(ref);
        continue;
      }
      const obj = doc.context.lookup(ref);
      if (!obj || !(obj instanceof PDFRawStream)) {
        keep.push(ref);
        continue;
      }
      const bytes = Buffer.from(obj.getContents());
      let txt = "";
      try {
        txt = zlib.inflateSync(bytes).toString("latin1");
      } catch {
        txt = bytes.toString("latin1");
      }

      // Check if this stream is a Molakhasat watermark payload
      const isWm =
        txt.includes("6D6F6C616B6861736174") || // hex for molakhasat
        txt.includes("molakhasat") ||
        txt.includes("MOLAKHASAT") ||
        txt.includes("ACADEMIC") ||
        txt.includes("0 16 l 94 16 l") || // legacy 16pt pill
        txt.includes("0 24 l") ||
        txt.includes("0 26 l");

      // Check if this stream is a standalone q/Q graphics state wrapper introduced by pdf-lib
      const isQ = (txt.trim() === "q" || txt.trim() === "Q") && bytes.length <= 10;

      if (!isWm && !isQ) {
        keep.push(ref);
      }
    }

    if (keep.length > 0 && keep.length !== streams.length) {
      page.node.set(PDFName.of("Contents"), doc.context.obj(keep));
    }
  }

  // 2. Clean Link Annotations (prevent ghost link bounding boxes from accumulating)
  const rawAnnots = page.node.lookup(PDFName.of("Annots"));
  if (rawAnnots instanceof PDFArray) {
    const keepAnnots: any[] = [];
    for (let j = 0; j < rawAnnots.size(); j++) {
      const aRef = rawAnnots.get(j);
      const aObj = doc.context.lookup(aRef);
      const aStr = aObj ? aObj.toString() : "";
      if (!aStr.includes("/r/") && !aStr.includes("molakhasat")) {
        keepAnnots.push(aRef);
      }
    }
    if (keepAnnots.length !== rawAnnots.size()) {
      page.node.set(PDFName.of("Annots"), doc.context.obj(keepAnnots));
    }
  }
}

/**
 * Stamps a prominent, defensive brand watermark onto every page in a PDF.
 *
 * BRANDING ARCHITECTURE:
 * 1. Idempotent Stripping: Automatically strips prior Molakhasat watermark streams and annotations
 *    before applying new ones, ensuring zero ghost overlays on re-runs.
 * 2. Vector Arabic Calligraphy ('ملخصات'): Pure SVG vector path with native Arabic ligatures,
 *    eliminating WinAnsi encoding crashes while rendering with infinite vector sharpness.
 * 3. Golden Accent Frame: Uses golden yellow (#F2D43A) border (1.2pt) and highlight stroke behind the
 *    vector Meem ribbon, projecting an unmistakable, authoritative "official academic verified" stamp.
 * 4. Diagonal Whisper Center Watermark: Renders 'molakhasat.me' at 35° rotation with 4.5% opacity across
 *    page center. Invisible enough to not impede mobile reading or math formulas, but permanently baked
 *    into page content streams so cropped or screenshot PDFs retain indisputable brand provenance.
 * 5. Native PDF Metadata Injection: Hardwires Title/Author/Creator/Producer into the PDF dictionary.
 * 6. Native Interactive Hitbox: Embeds a PDF link annotation spanning the entire bottom capsule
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

    const pages = pdfDoc.getPages();

    for (const page of pages) {
      // ── Step 0: Strip any previous watermark streams to guarantee 0 overlapping ─
      stripPreviousWatermarks(pdfDoc, page);

      const { width, height } = page.getSize();

      // ── Stage A: Subtle Diagonal Whisper Watermark across Page Center ────────
      if (includeCenter && width > 100 && height > 100) {
        const centerText = DOMAIN_TEXT;
        const centerSize = Math.max(36, Math.min(width * 0.085, 54));
        const centerTextWidth = font.widthOfTextAtSize(centerText, centerSize);
        const rad = (35 * Math.PI) / 180;

        page.drawText(centerText, {
          x: Math.round(width / 2 - (centerTextWidth / 2) * Math.cos(rad)),
          y: Math.round(height / 2 - (centerTextWidth / 2) * Math.sin(rad)),
          size: centerSize,
          font,
          color: rgb(0.12, 0.14, 0.2),
          opacity: 0.045, // 4.5% whisper opacity: visible on scrutiny, completely unobtrusive for reading
          rotate: degrees(35),
        });
      }

      // ── Stage B: Prominent Gold-Bordered Brand Capsule with Vector Arabic ────
      const domainFontSize = options.fontSize ?? 10.5;
      const domainWidth = font.widthOfTextAtSize(DOMAIN_TEXT, domainFontSize);
      const dotWidth = font.widthOfTextAtSize("•", 9);

      // Icon & Layout Metrics
      const iconSize = 11;
      const iconScale = iconSize / 10;
      const arabicScale = 0.58;
      const arabicWidth = Math.round(84.01 * arabicScale); // ~49pt
      const arabicHeight = Math.round(18.94 * arabicScale); // ~11pt

      const gap = 7;
      const padX = 14;

      const totalContentWidth = iconSize + gap + arabicWidth + gap + dotWidth + gap + domainWidth;
      const pillWidth = Math.round(totalContentWidth + padX * 2);
      const pillHeight = 24; // Covers legacy y=5..21 pill completely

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
        y: pillY + (pillHeight - 4.5) / 2,
        width: 7,
        height: 4.5,
        color: rgb(0.95, 0.83, 0.23), // Golden Yellow highlight (#F2D43A)
        opacity: 0.95,
      });

      // 2b. Draw Vector Meem Bookmark Ribbon in Warm Parchment White
      const logoY = pillY + (pillHeight + iconSize) / 2;
      page.drawSvgPath(LOGO_MEEM_RIBBON_SVG_PATH, {
        x: contentStartX,
        y: logoY,
        scale: iconScale,
        color: rgb(0.98, 0.97, 0.95), // Warm parchment white (#FBF8F2)
      });

      // 3. Draw Vector Arabic Calligraphy ('ملخصات')
      const arabicX = contentStartX + iconSize + gap;
      const arabicY = pillY + (pillHeight + arabicHeight) / 2;
      page.drawSvgPath(ARABIC_MOLAKHASAT_SVG_PATH, {
        x: arabicX,
        y: arabicY,
        scale: arabicScale,
        color: rgb(0.98, 0.97, 0.95), // Crisp parchment white
      });

      // 4. Draw Golden Separator Dot ('•')
      const dotX = arabicX + arabicWidth + gap;
      const textY = pillY + (pillHeight - font.heightAtSize(domainFontSize)) / 2 + 1;
      page.drawText("•", {
        x: dotX,
        y: textY,
        size: 9,
        font,
        color: rgb(0.95, 0.83, 0.23), // Golden yellow accent
      });

      // 5. Draw Clean Domain Text ('molakhasat.me')
      const domainX = dotX + dotWidth + gap;
      page.drawText(DOMAIN_TEXT, {
        x: domainX,
        y: textY,
        size: domainFontSize,
        font,
        color: rgb(0.98, 0.97, 0.95), // Crisp parchment white text
      });

      // 6. Embed Native PDF Clickable Link Annotation over the entire Pill Bounding Box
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

