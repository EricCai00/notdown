import { t } from "../../shared/i18n";
import type { NotabilityNote } from "./read-note";
import { maxNoteBytes } from "./archive";
import { drawRuling } from "./paper";
import type { PDFPageProxy, RenderTask } from "pdfjs-dist";
import type { renderPdfPaper } from "./pdf-background";
import "./note-view.css";

type PdfBackgrounds = { pages: Map<number, PDFPageProxy>; render: typeof renderPdfPaper };

function mountInkPages(body: HTMLElement, note: NotabilityNote, pdf?: PdfBackgrounds) {
  const viewport = document.createElement("div");
  viewport.className = "notability-pages";
  viewport.tabIndex = 0;
  viewport.setAttribute("role", "region");
  viewport.setAttribute("aria-label", t("Handwriting"));
  body.replaceChildren(viewport);
  const ns = "http://www.w3.org/2000/svg";
  const renders = new Map<Element, RenderTask>();
  const visible = new Set<HTMLElement>();
  const sheets: { top: number; height: number; pdf?: PDFPageProxy }[] = [];
  let top = 0;
  const minPages = Math.max(1, note.pdfPages.length);
  while (sheets.length < 4096 && (sheets.length < minPages || top < note.inkBottom)) {
    const page = pdf?.pages.get(sheets.length);
    const size = page?.getViewport({ scale: 1 });
    const height = size ? note.width * size.height / size.width : note.height;
    sheets.push({ top, height, pdf: page });
    top += height;
  }

  function clear(sheet: HTMLElement) {
    renders.get(sheet)?.cancel();
    renders.delete(sheet);
    sheet.querySelector("canvas")?.remove();
    sheet.querySelector("svg")!.replaceChildren();
  }
  function paint(sheet: HTMLElement) {
    clear(sheet);
    const index = Number(sheet.dataset.page);
    const layout = sheets[index];
    const svg = sheet.querySelector("svg")!;
    if (layout.pdf && pdf) {
      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      sheet.prepend(canvas);
      const task = pdf.render(layout.pdf, canvas, sheet.clientWidth);
      renders.set(sheet, task);
      void task.promise.then(() => { canvas.dataset.rendered = "true"; }).catch(() => {
        if (renders.get(sheet) === task) showPdfError();
      });
    } else if (note.background) {
      drawRuling(svg, note.background, note.width, layout.height, layout.top);
    }
    const ink = document.createDocumentFragment();
    for (const line of note.strokes) {
      if (line.bottom + line.width < layout.top || line.top - line.width > layout.top + layout.height) continue;
      const path = document.createElementNS(ns, "path");
      path.setAttribute("d", line.path);
      path.setAttribute("stroke", line.color);
      path.setAttribute("stroke-width", String(line.width));
      ink.append(path);
    }
    svg.append(ink);
  }
  function showPdfError() {
    if (body.querySelector(".notability-pdf-error")) return;
    const warning = document.createElement("p");
    warning.className = "notability-pdf-error";
    warning.textContent = t("Could not display a PDF background in this note.");
    viewport.after(warning);
  }
  if (note.pdfPages.some((ref, i) => ref && !pdf?.pages.has(i))) showPdfError();

  const pages = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const sheet = entry.target as HTMLElement;
      if (entry.isIntersecting) {
        if (!visible.has(sheet)) paint(sheet);
        visible.add(sheet);
      } else {
        clear(sheet);
        visible.delete(sheet);
      }
    }
  }, { root: viewport, rootMargin: "100% 0px" });
  const paper = document.createDocumentFragment();
  for (const [i, layout] of sheets.entries()) {
    const sheet = document.createElement("div");
    sheet.className = "notability-sheet";
    sheet.dataset.page = String(i);
    if (note.background) sheet.style.backgroundColor = note.background.fill;
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 ${layout.top} ${note.width} ${layout.height}`);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", t("Handwriting page {page}", { page: i + 1 }));
    sheet.append(svg);
    paper.append(sheet);
    pages.observe(sheet);
  }
  viewport.append(paper);
  let width = viewport.clientWidth;
  const resize = new ResizeObserver(() => {
    if (width === viewport.clientWidth) return;
    width = viewport.clientWidth;
    for (const sheet of visible) if (sheets[Number(sheet.dataset.page)].pdf) paint(sheet);
  });
  if (pdf) resize.observe(viewport);
  return () => {
    pages.disconnect();
    resize.disconnect();
    for (const sheet of visible) clear(sheet);
    visible.clear();
  };
}

export function attachNoteReader(host: HTMLElement, source: () => Promise<string>) {
  const body = document.createElement("div");
  body.className = "notability-reader";
  body.textContent = t("Loading handwriting…");
  host.prepend(body);
  const controller = new AbortController();
  let worker: Worker | undefined;
  let disposePages: (() => void) | undefined;
  const urls: string[] = [];
  function url(blob: Blob) {
    const value = URL.createObjectURL(blob);
    urls.push(value);
    return value;
  }
  async function show(note: NotabilityNote) {
    let pdf: PdfBackgrounds | undefined;
    if (note.pdfPages.some(Boolean)) {
      try {
        const renderer = await import("./pdf-background");
        const pages = await renderer.loadPdfPages(note, controller.signal);
        pdf = { pages, render: renderer.renderPdfPaper };
      } catch { /* Keep the ink visible if the PDF decoder is unavailable. */ }
    }
    if (controller.signal.aborted) return;
    if (note.strokes.length || note.background || note.pdfPages.some(Boolean)) disposePages = mountInkPages(body, note, pdf);
    else body.textContent = t("No readable ink strokes in this note.");
    if (note.extraObjects) {
      const warning = document.createElement("p");
      warning.textContent = t(
        "Some shapes or placed objects are only preserved in the original note.",
      );
      body.append(warning);
    }
    if (note.text) {
      const text = document.createElement("pre");
      text.textContent = note.text;
      body.append(text);
    }
    for (const resource of note.resources) {
      const row = document.createElement("p"),
        href = url(resource.blob);
      const link = document.createElement("a");
      link.download = resource.name;
      link.href = href;
      link.textContent = resource.name;
      row.append(link);
      if (resource.type.startsWith("audio/")) {
        const player = document.createElement("audio");
        player.controls = true;
        player.preload = "none";
        player.src = href;
        row.append(player);
      }
      body.append(row);
    }
  }
  async function load() {
    try {
      const response = await fetch(await source(), { signal: controller.signal });
      if (
        !response.ok ||
        Number(response.headers.get("Content-Length")) > maxNoteBytes
      )
        throw new Error("Unable to load Notability file.");
      const data = await response.arrayBuffer();
      if (controller.signal.aborted) return;
      if (data.byteLength > maxNoteBytes)
        throw new Error("Notability file exceeds 80 MiB.");
      const task = (worker = new Worker(
        new URL("./reader-worker.ts", import.meta.url),
        { type: "module" },
      ));
      task.onmessage = (event) => {
        task.terminate();
        if (controller.signal.aborted) return;
        if (event.data.error) body.textContent = event.data.error;
        else void show(event.data.note).catch(() => {
          if (!controller.signal.aborted) body.textContent = t("Could not read this handwriting preview.");
        });
      };
      task.onerror = () => {
        task.terminate();
        if (!controller.signal.aborted)
          body.textContent = t("Could not read this handwriting preview.");
      };
      task.postMessage(data, [data]);
    } catch (error) {
      if (!controller.signal.aborted)
        body.textContent =
          error instanceof Error ? error.message : String(error);
    }
  }

  const visible = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) {
      visible.disconnect();
      void load();
    }
  }, { rootMargin: "480px" });
  visible.observe(body);
  return () => {
    visible.disconnect();
    controller.abort();
    worker?.terminate();
    disposePages?.();
    for (const value of urls) URL.revokeObjectURL(value);
    body.remove();
  };
}
