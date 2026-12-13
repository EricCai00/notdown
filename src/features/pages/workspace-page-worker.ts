import type { Page } from "../../shared/types";
import { analyzeWorkspacePage } from "./workspace-page-analysis";

self.onmessage = ({ data }: MessageEvent<{ id: number; page: Page }>) => {
  try {
    self.postMessage({ id: data.id, analysis: analyzeWorkspacePage(data.page) });
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
