"use client";

/**
 * Document text extraction:
 *  - Images: downscaled + contrast-normalised on a canvas, then Tesseract.js.
 *  - PDFs: the embedded text layer via pdf.js; scanned PDFs fall back to
 *    rendering pages and running OCR on them.
 * Everything runs in the browser; the document never leaves the device here.
 */

export type OcrProgress = { stage: "loading" | "recognizing" | "pdf"; progress: number; message: string };
export type OcrResult = { text: string; confidence: number | null; method: "ocr" | "pdf-text" | "pdf-ocr"; pages: number };

const MAX_DIMENSION = 2200;
const MAX_PDF_PAGES = 3;

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
}

/** Grayscale + contrast stretch improves Tesseract accuracy on phone photos. */
async function prepareImage(source: Blob | HTMLCanvasElement): Promise<HTMLCanvasElement> {
  let canvas: HTMLCanvasElement;
  if (source instanceof HTMLCanvasElement) {
    canvas = source;
  } else {
    const bitmap = await createImageBitmap(source, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
  }
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    data[i] = data[i + 1] = data[i + 2] = gray;
    if (gray < min) min = gray;
    if (gray > max) max = gray;
  }
  const range = Math.max(max - min, 1);
  for (let i = 0; i < data.length; i += 4) {
    const v = ((data[i] - min) * 255) / range;
    data[i] = data[i + 1] = data[i + 2] = v;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

async function recognize(
  images: HTMLCanvasElement[],
  onProgress?: (p: OcrProgress) => void,
  signal?: AbortSignal,
  languages = "eng",
): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import("tesseract.js");
  onProgress?.({ stage: "loading", progress: 0, message: "Loading OCR engine…" });
  let page = 0;
  const worker = await createWorker(languages, 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") {
        onProgress?.({
          stage: "recognizing",
          progress: (page + m.progress) / images.length,
          message: images.length > 1 ? `Reading page ${page + 1} of ${images.length}…` : "Reading text…",
        });
      } else {
        onProgress?.({ stage: "loading", progress: m.progress, message: "Loading OCR engine…" });
      }
    },
  });
  const onAbort = () => void worker.terminate();
  signal?.addEventListener("abort", onAbort, { once: true });
  try {
    const texts: string[] = [];
    let confidence = 0;
    for (page = 0; page < images.length; page += 1) {
      throwIfAborted(signal);
      const { data } = await worker.recognize(images[page]);
      texts.push(data.text);
      confidence += data.confidence;
    }
    return { text: texts.join("\n\n").trim(), confidence: confidence / images.length };
  } finally {
    signal?.removeEventListener("abort", onAbort);
    await worker.terminate().catch(() => undefined);
  }
}

export async function ocrImage(file: Blob, onProgress?: (p: OcrProgress) => void, signal?: AbortSignal): Promise<OcrResult> {
  const canvas = await prepareImage(file);
  throwIfAborted(signal);
  const { text, confidence } = await recognize([canvas], onProgress, signal);
  return { text, confidence, method: "ocr", pages: 1 };
}

let pdfWorker: Worker | null = null;

async function loadPdfJs() {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfWorker) {
    pdfWorker = new Worker(new URL("../../workers/pdf.worker.ts", import.meta.url), { type: "module" });
    pdfjs.GlobalWorkerOptions.workerPort = pdfWorker;
  }
  return pdfjs;
}

export async function extractPdf(file: Blob, onProgress?: (p: OcrProgress) => void, signal?: AbortSignal): Promise<OcrResult> {
  onProgress?.({ stage: "pdf", progress: 0.05, message: "Opening PDF…" });
  const pdfjs = await loadPdfJs();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  try {
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const chunks: string[] = [];
    for (let i = 1; i <= pages; i += 1) {
      throwIfAborted(signal);
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let line = "";
      let lastY: number | null = null;
      const lines: string[] = [];
      for (const item of content.items) {
        if (!("str" in item)) continue;
        const y = item.transform[5] as number;
        if (lastY !== null && Math.abs(y - lastY) > 2) {
          lines.push(line.trim());
          line = "";
        }
        line += `${item.str} `;
        lastY = y;
      }
      lines.push(line.trim());
      chunks.push(lines.filter(Boolean).join("\n"));
      onProgress?.({ stage: "pdf", progress: i / pages, message: `Reading page ${i} of ${pages}…` });
    }
    const text = chunks.join("\n\n").trim();
    if (text.replace(/\s/g, "").length >= 40) {
      return { text, confidence: null, method: "pdf-text", pages };
    }

    // Scanned PDF: render pages and OCR them.
    const canvases: HTMLCanvasElement[] = [];
    for (let i = 1; i <= pages; i += 1) {
      throwIfAborted(signal);
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.min(viewport.width, MAX_DIMENSION);
      canvas.height = Math.round((viewport.height * canvas.width) / viewport.width);
      const scaled = page.getViewport({ scale: (2 * canvas.width) / viewport.width });
      await page.render({ canvas, viewport: scaled }).promise;
      canvases.push(await prepareImage(canvas));
    }
    const ocr = await recognize(canvases, onProgress, signal);
    return { text: ocr.text, confidence: ocr.confidence, method: "pdf-ocr", pages };
  } finally {
    await task.destroy();
  }
}

export async function extractText(file: File, onProgress?: (p: OcrProgress) => void, signal?: AbortSignal): Promise<OcrResult> {
  return file.type === "application/pdf" ? extractPdf(file, onProgress, signal) : ocrImage(file, onProgress, signal);
}
