import { GlobalWorkerOptions, getDocument } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { jsPDF } from 'jspdf';
import type {
  CleanedWorksheetDocument,
  ScanPreset,
  WorksheetViewPrefs,
} from '../../shared/types';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface ScannedSourcePage {
  pageNumber: number;
  width: number;
  height: number;
  originalDataUrl: string;
  imageData: ImageData;
}

export interface ScanEnhanceOptions {
  preset: ScanPreset;
  /** -30 (lighter) to +30 (darker ink), 0 is balanced default */
  darkness: number;
  /** 0 (none) to 100 (extra crisp), 60 is default */
  sharpness: number;
}

export const DEFAULT_WORKSHEET_VIEW_PREFS: WorksheetViewPrefs = {
  fontSizePx: 24,
  lineSpacing: 'roomy',
  paperStyle: 'white',
  scanPreset: 'crisp',
  scanDarkness: 8,
  scanSharpness: 65,
};

const MAX_RENDER_DIM = 1900;
const MAX_PDF_PAGES = 20;

export function isSupportedWorksheetFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    file.type === 'application/pdf' ||
    lower.endsWith('.pdf') ||
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp|bmp|gif)$/i.test(lower)
  );
}

/**
 * Loads a PDF or image file into high-resolution raw page buffers ready for scan cleanup.
 */
export async function loadWorksheetSourcePages(
  file: File,
  onProgress?: (pct: number) => void
): Promise<ScannedSourcePage[]> {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');

  if (isPdf) {
    const buffer = await file.arrayBuffer();
    const loadingTask = getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const totalPages = Math.min(pdf.numPages, MAX_PDF_PAGES);
    const pages: ScannedSourcePage[] = [];

    for (let pageNum = 1; pageNum <= totalPages; pageNum++) {
      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const longestSide = Math.max(baseViewport.width, baseViewport.height);
      const scale = Math.min(2.4, Math.max(1.5, MAX_RENDER_DIM / Math.max(1, longestSide)));
      const viewport = page.getViewport({ scale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas is unavailable in this browser.');

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const originalDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      pages.push({
        pageNumber: pageNum,
        width: canvas.width,
        height: canvas.height,
        originalDataUrl,
        imageData,
      });

      onProgress?.(Math.round((pageNum / totalPages) * 100));
    }

    await loadingTask.destroy();
    return pages;
  }

  // Image file (.png, .jpg, .webp, etc.)
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read that image file.'));
      el.src = objectUrl;
    });

    const longestSide = Math.max(img.naturalWidth, img.naturalHeight, 1);
    const scale = longestSide > MAX_RENDER_DIM ? MAX_RENDER_DIM / longestSide : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    const imageData = ctx.getImageData(0, 0, width, height);
    const originalDataUrl = canvas.toDataURL('image/jpeg', 0.88);
    onProgress?.(100);

    return [
      {
        pageNumber: 1,
        width,
        height,
        originalDataUrl,
        imageData,
      },
    ];
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Enhances a blurry, faded, or uneven workbook scan into a high-contrast, crisp page:
 * 1. Grayscale conversion
 * 2. Fast integral-image local background estimation (removes gray paper tint & scanner shadows)
 * 3. Unsharp-mask sharpening (crisp edges on blurry text & lines)
 * 4. Optional subtle ink thickening for faded text ("bold" preset)
 * 5. High-contrast tone curve mapping background to pure white and text to deep black
 */
export function enhanceScannedPage(
  source: ScannedSourcePage,
  options: ScanEnhanceOptions
): string {
  const { width, height, imageData } = source;
  const totalPixels = width * height;
  const src = imageData.data;

  // Step 1: Grayscale luminance (0..255)
  const gray = new Float32Array(totalPixels);
  for (let i = 0; i < totalPixels; i++) {
    const idx = i * 4;
    gray[i] = 0.299 * src[idx] + 0.587 * src[idx + 1] + 0.114 * src[idx + 2];
  }

  // Step 2: 2D Integral Image for O(1) local mean background estimation
  const stride = width + 1;
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    const rowOff = y * width;
    const intRowOff = (y + 1) * stride;
    const prevIntRowOff = y * stride;
    for (let x = 0; x < width; x++) {
      rowSum += gray[rowOff + x];
      integral[intRowOff + x + 1] = integral[prevIntRowOff + x + 1] + rowSum;
    }
  }

  // Wide window captures local paper shading/shadows without washing out solid letters
  const radius = Math.max(18, Math.min(48, Math.round(Math.min(width, height) * 0.032)));
  const normalized = new Float32Array(totalPixels);

  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height - 1, y + radius);
    const r0 = y0 * stride;
    const r1 = (y1 + 1) * stride;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width - 1, x + radius);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const localMean =
        (integral[r1 + x1 + 1] -
          integral[r0 + x1 + 1] -
          integral[r1 + x0] +
          integral[r0 + x0]) /
        area;

      // Estimate paper brightness safely (don't divide by near-black regions)
      const bg = Math.max(85, localMean * 1.03);
      const val = (gray[rowOff + x] / bg) * 255;
      normalized[rowOff + x] = val > 255 ? 255 : val < 0 ? 0 : val;
    }
  }

  // Step 3: Unsharp mask sharpening (3x3 box blur subtraction)
  const sharpAmount = Math.max(0, Math.min(100, options.sharpness)) / 100;
  const sharpened = new Float32Array(totalPixels);

  if (sharpAmount > 0.01) {
    const gain = sharpAmount * (options.preset === 'smooth' ? 1.15 : 1.75);
    for (let y = 0; y < height; y++) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y < height - 1 ? y + 1 : height - 1;
      const rowOff = y * width;
      const upOff = yUp * width;
      const dnOff = yDn * width;

      for (let x = 0; x < width; x++) {
        const xLt = x > 0 ? x - 1 : 0;
        const xRt = x < width - 1 ? x + 1 : width - 1;
        const center = normalized[rowOff + x];
        const blur =
          (normalized[upOff + xLt] +
            normalized[upOff + x] +
            normalized[upOff + xRt] +
            normalized[rowOff + xLt] +
            center +
            normalized[rowOff + xRt] +
            normalized[dnOff + xLt] +
            normalized[dnOff + x] +
            normalized[dnOff + xRt]) /
          9;
        const v = center + (center - blur) * gain;
        sharpened[rowOff + x] = v > 255 ? 255 : v < 0 ? 0 : v;
      }
    }
  } else {
    sharpened.set(normalized);
  }

  // Step 4: Gentle ink thickening for "bold" preset (blends 4-neighbor minimum to darken thin letters)
  let work = sharpened;
  if (options.preset === 'bold') {
    const bolded = new Float32Array(totalPixels);
    for (let y = 0; y < height; y++) {
      const yUp = y > 0 ? y - 1 : 0;
      const yDn = y < height - 1 ? y + 1 : height - 1;
      const rowOff = y * width;
      const upOff = yUp * width;
      const dnOff = yDn * width;

      for (let x = 0; x < width; x++) {
        const xLt = x > 0 ? x - 1 : 0;
        const xRt = x < width - 1 ? x + 1 : width - 1;
        const c = sharpened[rowOff + x];
        const min4 = Math.min(
          c,
          sharpened[upOff + x],
          sharpened[dnOff + x],
          sharpened[rowOff + xLt],
          sharpened[rowOff + xRt]
        );
        // Only thicken pixels adjacent to real dark ink (avoid amplifying background paper speckles)
        bolded[rowOff + x] = min4 < 195 ? c * 0.42 + min4 * 0.58 : c;
      }
    }
    work = bolded;
  }

  // Step 5: High-contrast tone mapping (snaps paper to pure white, text to deep black)
  const darknessShift = Math.max(-30, Math.min(30, options.darkness));
  let blackPoint = 148 + darknessShift * 1.1;
  let whitePoint = 228 + darknessShift * 0.5;

  if (options.preset === 'bold') {
    blackPoint = 170 + darknessShift * 1.1;
    whitePoint = 232 + darknessShift * 0.4;
  } else if (options.preset === 'smooth') {
    blackPoint = 92 + darknessShift * 1.0;
    whitePoint = 232 + darknessShift * 0.45;
  }

  blackPoint = Math.max(40, Math.min(220, blackPoint));
  whitePoint = Math.max(blackPoint + 18, Math.min(252, whitePoint));
  const invSpan = 255 / (whitePoint - blackPoint);

  const outCanvas = document.createElement('canvas');
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return source.originalDataUrl;

  const outImg = outCtx.createImageData(width, height);
  const dst = outImg.data;

  for (let i = 0; i < totalPixels; i++) {
    const v = work[i];
    let mapped: number;
    if (v <= blackPoint) {
      mapped = 0;
    } else if (v >= whitePoint) {
      mapped = 255;
    } else {
      const t = (v - blackPoint) * invSpan;
      // Slight S-curve keeps text edges clean and removes faint gray haze
      const norm = t / 255;
      const shaped = norm * norm * (3 - 2 * norm);
      mapped = Math.round(shaped * 255);
    }

    const idx = i * 4;
    dst[idx] = mapped;
    dst[idx + 1] = mapped;
    dst[idx + 2] = mapped;
    dst[idx + 3] = 255;
  }

  outCtx.putImageData(outImg, 0, 0);
  return outCanvas.toDataURL('image/png');
}

/**
 * Downscales enhanced pages cleanly for lightweight localStorage persistence.
 */
export async function createCompactStoragePages(
  enhancedUrls: string[],
  maxPages = 6
): Promise<string[]> {
  const limited = enhancedUrls.slice(0, maxPages);
  const compact: string[] = [];

  for (const url of limited) {
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load page'));
        el.src = url;
      });

      const maxDim = 1050;
      const longest = Math.max(img.naturalWidth, img.naturalHeight, 1);
      const scale = longest > maxDim ? maxDim / longest : 1;
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      compact.push(canvas.toDataURL('image/jpeg', 0.78));
    } catch {
      // Skip page if conversion fails
    }
  }

  return compact;
}

function sanitizeFileSlug(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'cleaned-worksheet';
}

/**
 * Exports cleaned scanned pages into a crisp, letter-sized downloadable PDF.
 */
export async function exportScanPagesToPdf(
  pageUrls: string[],
  title: string
): Promise<void> {
  if (pageUrls.length === 0) return;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 18;
  const maxW = pageW - margin * 2;
  const maxH = pageH - margin * 2;

  for (let i = 0; i < pageUrls.length; i++) {
    if (i > 0) pdf.addPage();
    const url = pageUrls[i];
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      const img = new Image();
      img.onload = () => resolve({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      img.onerror = () => resolve({ w: 850, h: 1100 });
      img.src = url;
    });

    const ratio = Math.min(maxW / dims.w, maxH / dims.h);
    const drawW = dims.w * ratio;
    const drawH = dims.h * ratio;
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    const format = url.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
    pdf.addImage(url, format, x, y, drawW, drawH, undefined, 'FAST');
  }

  pdf.save(`${sanitizeFileSlug(title)}-cleaned-scan.pdf`);
}

function stripLatexForPlainPdf(text: string): string {
  return text
    .replace(/\$\$([^$]+)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)')
    .replace(/\\times/g, 'x')
    .replace(/\\div/g, '/')
    .replace(/\\cdot/g, '*')
    .replace(/\\pm/g, '+/-')
    .replace(/\\leq/g, '<=')
    .replace(/\\geq/g, '>=')
    .replace(/\\neq/g, '!=')
    .replace(/\\pi/g, 'pi')
    .replace(/\\sqrt\{([^}]+)\}/g, 'sqrt($1)')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/[{}]/g, '');
}

/**
 * Exports a Large-Print Rebuilt worksheet into a crisp, high-contrast downloadable PDF.
 */
export function exportLargePrintToPdf(worksheet: CleanedWorksheetDocument): void {
  const lp = worksheet.largePrint;
  if (!lp || lp.blocks.length === 0) return;

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'letter' });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const marginX = 48;
  const marginTop = 52;
  const marginBottom = 52;
  const contentW = pageW - marginX * 2;

  const prefs = worksheet.viewPrefs ?? DEFAULT_WORKSHEET_VIEW_PREFS;
  const baseFontPt = Math.max(15, Math.min(26, Math.round(prefs.fontSizePx * 0.78)));
  const lineGap =
    prefs.lineSpacing === 'extra' ? 1.62 : prefs.lineSpacing === 'roomy' ? 1.46 : 1.32;

  let y = marginTop;

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - marginBottom) {
      pdf.addPage();
      y = marginTop;
    }
  };

  // Document Title
  pdf.setTextColor(0, 0, 0);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(baseFontPt + 6);
  const titleLines = pdf.splitTextToSize(worksheet.title, contentW) as string[];
  for (const line of titleLines) {
    ensureSpace((baseFontPt + 6) * 1.25);
    pdf.text(line, marginX, y);
    y += (baseFontPt + 6) * 1.25;
  }

  if (lp.subtitle || worksheet.subject) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(Math.max(13, baseFontPt - 2));
    pdf.setTextColor(45, 45, 45);
    const sub = [worksheet.subject, lp.subtitle].filter(Boolean).join('  •  ');
    const subLines = pdf.splitTextToSize(sub, contentW) as string[];
    for (const line of subLines) {
      ensureSpace(baseFontPt * 1.2);
      pdf.text(line, marginX, y);
      y += baseFontPt * 1.2;
    }
  }

  // Thick high-contrast divider line
  y += 6;
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(1.5);
  pdf.line(marginX, y, pageW - marginX, y);
  y += 22;

  for (const block of lp.blocks) {
    pdf.setTextColor(0, 0, 0);

    if (block.type === 'heading') {
      y += 8;
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(baseFontPt + 3);
      const lines = pdf.splitTextToSize(stripLatexForPlainPdf(block.text), contentW) as string[];
      ensureSpace(lines.length * (baseFontPt + 3) * 1.3 + 12);
      for (const line of lines) {
        pdf.text(line, marginX, y);
        y += (baseFontPt + 3) * 1.3;
      }
      y += 6;
      continue;
    }

    if (block.type === 'directions') {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(baseFontPt);
      const label = `Directions: ${stripLatexForPlainPdf(block.text)}`;
      const lines = pdf.splitTextToSize(label, contentW - 20) as string[];
      const boxH = lines.length * baseFontPt * lineGap + 18;
      ensureSpace(boxH + 14);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(1.2);
      pdf.roundedRect(marginX, y - baseFontPt + 2, contentW, boxH, 6, 6, 'S');
      y += 8;
      for (const line of lines) {
        pdf.text(line, marginX + 10, y);
        y += baseFontPt * lineGap;
      }
      y += 16;
      continue;
    }

    if (block.type === 'word_bank' && block.items && block.items.length > 0) {
      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(baseFontPt);
      const wordsText = block.items.map(stripLatexForPlainPdf).join('    •    ');
      const lines = pdf.splitTextToSize(wordsText, contentW - 24) as string[];
      const boxH = lines.length * baseFontPt * lineGap + 26;
      ensureSpace(boxH + 14);
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(1.2);
      pdf.roundedRect(marginX, y - baseFontPt + 2, contentW, boxH, 6, 6, 'S');
      pdf.text(block.text || 'Word Bank', marginX + 12, y + 4);
      y += baseFontPt * 1.35;
      pdf.setFont('helvetica', 'normal');
      for (const line of lines) {
        pdf.text(line, marginX + 12, y);
        y += baseFontPt * lineGap;
      }
      y += 16;
      continue;
    }

    // Question / Paragraph / List / Visual note
    pdf.setFont('helvetica', block.type === 'question' ? 'bold' : 'normal');
    pdf.setFontSize(baseFontPt);
    const prefix = block.number ? `${block.number}  ` : '';
    const fullText = `${prefix}${stripLatexForPlainPdf(block.text)}`;
    const lines = pdf.splitTextToSize(fullText, contentW) as string[];
    ensureSpace(lines.length * baseFontPt * lineGap + 20);

    for (const line of lines) {
      ensureSpace(baseFontPt * lineGap);
      pdf.text(line, marginX, y);
      y += baseFontPt * lineGap;
    }

    if (block.choices && block.choices.length > 0) {
      pdf.setFont('helvetica', 'normal');
      y += 4;
      for (const choice of block.choices) {
        const cLines = pdf.splitTextToSize(stripLatexForPlainPdf(choice), contentW - 24) as string[];
        ensureSpace(cLines.length * baseFontPt * lineGap + 6);
        for (const cl of cLines) {
          pdf.text(cl, marginX + 20, y);
          y += baseFontPt * lineGap;
        }
      }
    }

    if (block.items && block.items.length > 0) {
      pdf.setFont('helvetica', 'normal');
      y += 4;
      for (const item of block.items) {
        const iLines = pdf.splitTextToSize(
          `•  ${stripLatexForPlainPdf(item)}`,
          contentW - 18
        ) as string[];
        ensureSpace(iLines.length * baseFontPt * lineGap + 4);
        for (const il of iLines) {
          pdf.text(il, marginX + 14, y);
          y += baseFontPt * lineGap;
        }
      }
    }

    const answerLines = Math.max(0, Math.min(6, block.answerLines || 0));
    if (answerLines > 0) {
      y += 10;
      pdf.setDrawColor(60, 60, 60);
      pdf.setLineWidth(1);
      for (let ln = 0; ln < answerLines; ln++) {
        ensureSpace(32);
        pdf.line(marginX + 12, y + 14, pageW - marginX, y + 14);
        y += 30;
      }
    }

    y += 14;
  }

  pdf.save(`${sanitizeFileSlug(worksheet.title)}-large-print.pdf`);
}
