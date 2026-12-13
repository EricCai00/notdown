import { Worker } from "node:worker_threads";
import { pageExternalReferences } from "../features/references/external-source";
import type { ExternalReferenceReader } from "../vault/external-entities";

type References = ReturnType<typeof pageExternalReferences>;
type Reply = { id: number } & ({ references: References } | { error: string });

export function createDesktopReferenceReader(filename: string): ExternalReferenceReader {
  let worker: Worker | undefined;
  let unavailable = false;
  let sequence = 0;
  const pending = new Map<number, { resolve: (value: References) => void; reject: (reason: Error) => void }>();

  return async page => {
    if (!worker && !unavailable) {
      try {
        worker = new Worker(filename);
        const failed = (error: Error) => {
          if (unavailable) return;
          unavailable = true;
          worker = undefined;
          console.warn("Desktop reference worker unavailable:", error);
          for (const request of pending.values()) request.reject(error);
          pending.clear();
        };
        worker.on("message", (reply: Reply) => {
          const request = pending.get(reply.id);
          pending.delete(reply.id);
          if ("error" in reply) request?.reject(new Error(reply.error));
          else request?.resolve(reply.references);
        });
        worker.on("error", failed);
        worker.on("exit", code => failed(new Error(`Reference worker exited with code ${code}`)));
        worker.unref();
      } catch (error) {
        unavailable = true;
        console.warn("Desktop reference worker unavailable:", error);
      }
    }
    if (unavailable) return pageExternalReferences(page);
    try {
      return await new Promise<References>((resolve, reject) => {
        const id = ++sequence;
        pending.set(id, { resolve, reject });
        try { worker!.postMessage({ id, page }); }
        catch (error) { pending.delete(id); reject(error); }
      });
    } catch (error) {
      if (!unavailable) throw error;
      return pageExternalReferences(page);
    }
  };
}
