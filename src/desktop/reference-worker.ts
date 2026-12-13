import { parentPort } from "node:worker_threads";
import { pageExternalReferences } from "../features/references/external-source";
import type { Page } from "../shared/types";

const port = parentPort!;
port.on("message", ({ id, page }: { id: number; page: Page }) => {
  try { port.postMessage({ id, references: pageExternalReferences(page) }); }
  catch (error) { port.postMessage({ id, error: String(error) }); }
});
