import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy, type PDFPageProxy } from "pdfjs-dist";
import workerURL from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { NotabilityNote } from "./read-note";

GlobalWorkerOptions.workerSrc = workerURL;

export async function loadPdfPages(note: NotabilityNote, signal: AbortSignal) {
  const documents = new Map<string, Promise<PDFDocumentProxy>>();
  const pages = new Map<number, PDFPageProxy>();
  const base = new URL(import.meta.env.BASE_URL + "vendor/pdfjs/", location.href).href;
  async function openFile(blob: Blob) {
    const data = await blob.arrayBuffer();
    signal.throwIfAborted();
    const task = getDocument({ data, cMapUrl: base + "cmaps/", standardFontDataUrl: base + "standard_fonts/",
      wasmUrl: base + "wasm/", iccUrl: base + "iccs/", maxImageSize: 32 * 1024 * 1024 });
    signal.addEventListener("abort", () => { void task.destroy(); }, { once: true });
    return task.promise;
  }
  const resources = new Map(note.resources.filter(item => item.type === "application/pdf").map(item => [item.name, item.blob]));
  for (const [index, ref] of note.pdfPages.entries()) {
    if (!ref || !resources.has(ref.file)) continue;
    signal.throwIfAborted();
    if (!documents.has(ref.file)) documents.set(ref.file, openFile(resources.get(ref.file)!));
    try {
      const document = await documents.get(ref.file)!;
      const page = await document.getPage(ref.page);
      const box = page.getViewport({ scale: 1 });
      if (box.height / box.width >= 0.05 && box.height / box.width <= 20) pages.set(index, page);
    } catch {
      signal.throwIfAborted();
      // A missing or unreadable page leaves the ink and other pages available.
    }
  }
  return pages;
}

export function renderPdfPaper(page: PDFPageProxy, canvas: HTMLCanvasElement, width: number) {
  const natural = page.getViewport({ scale: 1 });
  const scale = Math.min(Math.max(width, 1) * (window.devicePixelRatio || 1) / natural.width,
    4096 / Math.max(natural.width, natural.height), Math.sqrt(6_000_000 / (natural.width * natural.height)));
  const viewport = page.getViewport({ scale });
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  return page.render({ canvas, viewport });
}
