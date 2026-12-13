import { analyzeReferences } from "./reference-analysis";
import type { Page } from "../shared/types";

self.onmessage = ({ data }: MessageEvent<{ id: number; page: Page }>) => {
  self.postMessage({ id: data.id, analysis: analyzeReferences(data.page) });
};
