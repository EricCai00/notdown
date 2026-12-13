import type { Page } from "../shared/types";
import { documentPageReferences } from "../document/document-format";
import { parseNative } from "../markdown-engine/codec";
import { defaultSyntax } from "../markdown-engine/config";
import { pageExternalReferences } from "../features/references/external-source";

export function analyzeReferences(page: Page) {
  try {
    const doc = parseNative(page.body, page.syntax ?? defaultSyntax(page.bodyFormat));
    return { internal: documentPageReferences(doc), external: pageExternalReferences(page, doc) };
  } catch (error) {
    return { internal: [], external: pageExternalReferences(page, null),
      error: error instanceof Error ? error.message : String(error) };
  }
}
export type ReferenceAnalysis = ReturnType<typeof analyzeReferences>;
