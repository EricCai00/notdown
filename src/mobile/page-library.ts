import type { Page } from "../shared/types";
import { searchPages } from "../features/pages/page-search";
import { mountVaultGallery } from "../features/pages/vault-gallery";
import { pageIconElement } from "../shared/page-icons";

/** Read-only vault browsing; opening a card uses the caller's guarded navigation. */
export function mountMobileLibrary(host: HTMLElement, pages: Page[], options: {
  vaultKey: string; scrollRoot: Element; resolveUrl: (path: string) => Promise<string>;
  openPage: (id: string) => void;
}) {
  host.innerHTML = `<h1>Vault</h1><div class="library-toolbar"><input type="search" aria-label="Search vault" placeholder="Search your notes…"><label>View <select aria-label="Vault view"><option value="gallery">Gallery</option><option value="list">List</option></select></label></div><div class="mobile-library-results"></div>`;
  const search = host.querySelector<HTMLInputElement>("input")!;
  const view = host.querySelector<HTMLSelectElement>("select")!;
  const results = host.querySelector<HTMLElement>(".mobile-library-results")!;
  const key = `notdown-mobile-vault-view:${options.vaultKey}`;
  view.value = localStorage.getItem(key) === "list" ? "list" : "gallery";
  let cleanup: (() => void) | undefined;
  const render = () => {
    cleanup?.(); host.querySelector(".vault-gallery-preview-setting")?.remove();
    results.replaceChildren(); results.className = `mobile-library-results ${view.value === "gallery" ? "gallery" : "mobile-library-list"}`;
    for (const page of searchPages(pages, search.value)) {
      const card = document.createElement("button"); card.type = "button";
      card.className = "gallery-card"; card.dataset.open = page.id;
      const body = document.createElement("div"); body.className = "card-body";
      const heading = document.createElement("h3"), text = document.createElement("span"); text.textContent = page.title;
      heading.append(pageIconElement(page.icon), text); body.append(heading); card.append(body);
      card.onclick = () => options.openPage(page.id); results.append(card);
    }
    if (!results.childElementCount) results.textContent = "No matching pages.";
    if (view.value === "gallery") cleanup = mountVaultGallery(host, pages, options);
  };
  search.oninput = render;
  view.onchange = () => { localStorage.setItem(key, view.value); render(); };
  render();
  return () => { cleanup?.(); };
}
