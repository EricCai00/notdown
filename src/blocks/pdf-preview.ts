import { setUIAttribute } from "../shared/i18n";
import "./pdf-preview.css";

export function mountPDFResize(viewer: HTMLObjectElement) {
  const figure = viewer.parentElement!;
  const preview = document.createElement("div");
  preview.className = "pm-pdf-preview";
  viewer.replaceWith(preview);
  preview.append(viewer);
  let cancelResize: (() => void) | undefined;

  const resize = (width: number, height: number) => {
    const available = figure.clientWidth;
    preview.style.width = `${Math.max(Math.min(180, available), Math.min(available, width))}px`;
    preview.style.setProperty("--pdf-height", `${Math.max(120, Math.min(2000, height))}px`);
  };

  for (const side of ["left", "right"] as const) {
    const handle = document.createElement("button");
    handle.type = "button";
    handle.className = "pm-pdf-resize";
    handle.dataset.side = side;
    setUIAttribute(handle, "aria-label", side === "left" ? "Resize PDF from bottom left" : "Resize PDF from bottom right");
    setUIAttribute(handle, "title", "Drag to resize the PDF preview");
    preview.append(handle);

    handle.onpointerdown = event => {
      if (event.button !== 0 || cancelResize) return;
      event.preventDefault();
      event.stopPropagation();
      const { pointerId, clientX: x, clientY: y } = event;
      const width = preview.offsetWidth, height = viewer.offsetHeight;
      const originalWidth = preview.style.width, originalHeight = preview.style.getPropertyValue("--pdf-height");
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const finish = () => {
        controller.abort();
        preview.classList.remove("is-resizing");
        cancelResize = undefined;
        if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      };
      const cancel = cancelResize = () => {
        finish();
        preview.style.width = originalWidth;
        preview.style.setProperty("--pdf-height", originalHeight);
      };
      handle.setPointerCapture(pointerId);
      preview.classList.add("is-resizing");
      handle.addEventListener("pointermove", move => {
        if (move.pointerId === pointerId) {
          const widthDelta = (move.clientX - x) * (side === "left" ? -2 : 2);
          resize(width + widthDelta, height + move.clientY - y);
        }
      }, options);
      handle.addEventListener("pointerup", up => { if (up.pointerId === pointerId) finish(); }, options);
      handle.addEventListener("pointercancel", cancelled => { if (cancelled.pointerId === pointerId) cancel(); }, options);
      handle.addEventListener("lostpointercapture", lost => { if (lost.pointerId === pointerId) cancel(); }, options);
      window.addEventListener("blur", cancel, options);
      document.addEventListener("keydown", key => {
        if (key.key !== "Escape") return;
        key.preventDefault();
        key.stopPropagation();
        cancel();
      }, { ...options, capture: true });
    };

    handle.onkeydown = event => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const step = event.shiftKey ? 40 : 10;
      const widthDelta = event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0;
      const heightDelta = event.key === "ArrowUp" ? -step : event.key === "ArrowDown" ? step : 0;
      resize(preview.offsetWidth + widthDelta, viewer.offsetHeight + heightDelta);
    };
  }

  return () => cancelResize?.();
}
