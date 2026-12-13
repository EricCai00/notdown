import { setUIText, setUIAttribute } from "../../shared/i18n";
import type { Page } from "../../shared/types";
import { vaultPrefix } from "../../shared/vault-url";
import { pageCardPreview } from "./page-card-preview";
import { cardPreviewChoices, defaultGalleryPreview, type CardPreviewMode } from "./page-card-preview-model";

/** Vault layout preferences are local to this vault and do not edit page metadata. */
export function mountVaultGallery(host: HTMLElement, pages: Page[], options: { vaultKey?: string; scrollRoot?: Element; resolveUrl?: (path: string) => Promise<string> } = {}) {
  const key = `notdown-vault-gallery-preview:${options.vaultKey ?? (vaultPrefix() || "default")}`;
  let mode: CardPreviewMode = defaultGalleryPreview;
  try { const saved = localStorage.getItem(key); if (cardPreviewChoices.some(([id]) => id === saved)) mode = saved as CardPreviewMode; } catch { /* Optional preference. */ }
  const label = document.createElement("label"); label.className = "vault-gallery-preview-setting";
  const name = document.createElement("span"); setUIText(name, "Card preview");
  const select = document.createElement("select"); setUIAttribute(select, "aria-label", "Card preview");
  for (const [id, title] of cardPreviewChoices) { const option = document.createElement("option"); option.value = id; setUIText(option, title); select.append(option); }
  select.value = mode; label.append(name, select); host.querySelector(".library-toolbar")?.append(label);
  const byId = new Map(pages.map(page => [page.id, page]));
  let observer: IntersectionObserver | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending = new Set<HTMLElement>();
  let alive = true;
  const cancel = () => { observer?.disconnect(); clearTimeout(timer); timer = undefined; pending.clear(); };
  const schedule = () => {
    if (timer !== undefined || !pending.size) return;
    // One complete Markdown preview per task: parsing an offscreen page must
    // never hold up navigation or a whole frame of visible cards.
    timer = setTimeout(() => {
      timer = undefined;
      if (!alive || !host.isConnected) { cancel(); return; }
      const card = pending.values().next().value!; pending.delete(card);
      const page = byId.get(card.dataset.open!);
      if (page && card.isConnected) {
        const preview = pageCardPreview(page, mode, false, options.resolveUrl);
        if (preview) card.querySelector(".page-card-preview")?.replaceWith(preview);
        observer?.unobserve(card);
      }
      schedule();
    }, 0);
  };
  const draw = () => {
    cancel();
    observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        const card = entry.target as HTMLElement;
        if (entry.isIntersecting) pending.add(card); else pending.delete(card);
      }
      schedule();
    }, { root: options.scrollRoot ?? host.closest("#main"), rootMargin: "240px" });
    for (const card of host.querySelectorAll<HTMLElement>(".gallery-card")) {
      card.querySelector(".page-card-preview")?.remove();
      if (mode === "none") continue;
      // Reserve the final preview height before observing to avoid layout jumps.
      const placeholder = document.createElement("div"); placeholder.className = "page-card-preview";
      card.prepend(placeholder);
      observer.observe(card);
    }
  };
  select.onchange = () => { mode = select.value as CardPreviewMode; try { localStorage.setItem(key, mode); } catch { /* Session choice still works. */ } draw(); };
  draw();
  return () => { alive = false; cancel(); };
}
