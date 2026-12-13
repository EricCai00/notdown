import { extractPageReferences } from "../../document/document-format";
import { resolveReferencePage, type InternalReference } from "../../document/internal-reference";
import type { Page } from "../../shared/types";

/** Derived links only: disk snapshots and window drafts remain authoritative. */
export class PageBacklinks {
  private names = "";
  private generation = 0;
  private entries = new Map<string, { body: string; syntax: string; references: InternalReference[]; generation: number; targets: Set<string> }>();

  constructor(private extract = extractPageReferences) {}

  async incoming(pages: readonly Page[], target: Page, isCurrent = () => true, read?: (page: Page) => Promise<InternalReference[]>): Promise<Page[] | undefined> {
    const yieldTask = () => new Promise<void>(resolve => setTimeout(resolve, 0));
    // Paint the destination before starting a potentially cold vault-wide parse.
    await yieldTask();
    if (!isCurrent()) return;
    // Resolution depends on titles, aliases, and duplicate-title ambiguity.
    const names = JSON.stringify(pages.map(page => [page.id, page.title, page.legacyIds]));
    if (names !== this.names) {
      this.generation++;
      this.names = names;
    }
    const generation = this.generation;
    const liveIds = new Set(pages.map(page => page.id));
    for (const id of this.entries.keys()) if (!liveIds.has(id)) this.entries.delete(id);
    const incoming: Page[] = [];
    let deadline = performance.now() + 8;
    for (const page of pages) {
      if (!isCurrent()) return;
      if (page.id === target.id) continue;
      const syntax = JSON.stringify([page.bodyFormat, page.syntax]);
      let entry = this.entries.get(page.id);
      if (!entry || entry.body !== page.body || entry.syntax !== syntax) {
        const references = read ? await read(page) : this.extract(page.body, page.bodyFormat, page.syntax);
        if (!isCurrent()) return;
        entry = { body: page.body, syntax, generation: -1, targets: new Set(), references };
        this.entries.set(page.id, entry);
      }
      if (entry.generation !== generation) {
        entry.targets = new Set(entry.references.flatMap(reference => {
          const target = resolveReferencePage(reference, pages, page.id);
          return target ? [target.id] : [];
        }));
        entry.generation = generation;
      }
      if (entry.targets.has(target.id) || entry.targets.has(target.title)) incoming.push(page);
      if (performance.now() >= deadline) {
        await yieldTask();
        deadline = performance.now() + 8;
      }
    }
    return isCurrent() ? incoming : undefined;
  }
}
