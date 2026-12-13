import { documentPageReferences } from "../../document/document-format";
import { parseNative } from "../../markdown-engine/codec";
import { defaultSyntax } from "../../markdown-engine/config";
import type { Page } from "../../shared/types";
import { pageReminders } from "../dates/reminders";

export function analyzeWorkspacePage(page: Page) {
  const doc = parseNative(page.body, page.syntax ?? defaultSyntax(page.bodyFormat));
  return { references: documentPageReferences(doc), reminders: pageReminders(page, doc) };
}
