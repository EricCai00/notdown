import type { Page } from "../../shared/types";

/** Concurrent readers of the same page version share a single worker request. */
export class PageAnalysisClient<T> {
  private worker?: Worker;
  private unavailable = false;
  private sequence = 0;
  private pending = new Map<number, { page: Page; resolve(result: T | PromiseLike<T>): void; reject(reason: Error): void }>();
  private entries = new Map<string, { body: string; signature: string; result: Promise<T> }>();

  constructor(private createWorker: () => Worker, private fallback: (page: Page) => T) {}

  read(page: Page) {
    const signature = JSON.stringify([page.revision, page.title, page.bodyFormat, page.syntax, page.properties, page.notionImport]);
    const cached = this.entries.get(page.id);
    if (cached?.body === page.body && cached.signature === signature) return cached.result;
    const result = this.request(page);
    this.entries.set(page.id, { body: page.body, signature, result });
    void result.catch(() => {
      if (this.entries.get(page.id)?.result === result) this.entries.delete(page.id);
    });
    return result;
  }
  retain(pages: Page[]) {
    const ids = new Set(pages.map(page => page.id));
    for (const id of this.entries.keys()) if (!ids.has(id)) this.entries.delete(id);
  }
  clear() {
    this.worker?.terminate(); this.worker = undefined;
    for (const { reject } of this.pending.values()) reject(new DOMException("Notebook changed", "AbortError"));
    this.pending.clear(); this.entries.clear(); this.unavailable = false;
  }
  private request(page: Page): Promise<T> {
    if (!this.worker && !this.unavailable) {
      try {
        const worker = this.worker = this.createWorker();
        worker.onmessage = ({ data }: MessageEvent<{ id: number; analysis: T } | { id: number; error: string }>) => {
          const request = this.pending.get(data.id);
          this.pending.delete(data.id);
          if ("error" in data) request?.reject(new Error(data.error));
          else request?.resolve(data.analysis);
        };
        worker.onerror = () => {
          if (this.worker !== worker) return;
          this.unavailable = true; worker.terminate(); this.worker = undefined;
          for (const { page, resolve } of this.pending.values()) resolve(Promise.resolve().then(() => this.fallback(page)));
          this.pending.clear();
        };
      } catch { this.unavailable = true; }
    }
    const worker = this.worker;
    if (!worker) return Promise.resolve().then(() => this.fallback(page));
    return new Promise((resolve, reject) => {
      const id = ++this.sequence; this.pending.set(id, { page, resolve, reject });
      try { worker.postMessage({ id, page }); }
      catch (error) { this.pending.delete(id); reject(error); }
    });
  }
}
