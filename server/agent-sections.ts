import { parseNative } from "../src/markdown-engine/codec.js";
import { defaultSyntax, usesNotionSyntax } from "../src/markdown-engine/config.js";
import { editorKind } from "../src/document/node-identity.js";
import { readDocumentMetadata } from "../src/features/metadata/document-metadata.js";
import { VaultError, type Page } from "./vault.js";

type SourcePage = Pick<Page, "body" | "revision" | "bodyFormat" | "syntax">;
type Block = { start: number; end: number; kind: string; text: string; level: number };
type Section = { selector: string; title: string; level: number; start: number; end: number };

function sourceBlocks(page: SourcePage) {
  const prefix = readDocumentMetadata(page.body).end;
  const source = page.body.slice(prefix);
  const config = page.syntax ?? defaultSyntax(page.bodyFormat);
  const doc = parseNative(source, config);
  const blocks: Block[] = [];
  doc.forEach(node => {
    const { sourceStart, sourceEnd, source: raw } = node.attrs;
    if (!raw || !raw.trim()) return;
    if (!Number.isInteger(sourceStart) || !Number.isInteger(sourceEnd) || source.slice(sourceStart, sourceEnd) !== raw) {
      throw new VaultError(422, "Cannot verify the original Markdown range for this dialect. Read the full page instead.");
    }
    blocks.push({ start: prefix + sourceStart, end: prefix + sourceEnd, kind: editorKind(node), text: node.textContent, level: Number(node.attrs.level) || 0 });
  });
  return { prefix, blocks, config };
}

export function pageSections(page: SourcePage) {
  const { prefix, blocks, config } = sourceBlocks(page);
  const headings = blocks.filter(block => block.kind === "heading");
  const sections: Section[] = [{ selector: page.revision + ":intro", title: "", level: 0, start: prefix, end: headings[0]?.start ?? page.body.length }];
  const ancestors: Section[] = [];
  for (const block of headings) {
    while (ancestors.length && ancestors.at(-1)!.level >= block.level) ancestors.pop()!.end = block.start;
    const section = { selector: page.revision + ":" + block.start, title: block.text, level: block.level, start: block.start, end: page.body.length };
    sections.push(section);
    ancestors.push(section);
  }
  return { blocks, sections, config };
}

export function selectSection(sections: Section[], selector: string) {
  const isLocator = /^[0-9a-f]{64}:(?:intro|\d+)$/.test(selector);
  const matches = sections.filter(s => isLocator ? s.selector === selector : s.title === selector);
  if (matches.length === 1) return matches[0];
  throw new VaultError(matches.length ? 422 : 412, matches.length ? "More than one heading has that title. Use an exact selector." : "Read the outline for a section selector from this revision.", { candidates: matches.length ? matches : sections });
}

export function prepareSectionEdit(page: SourcePage, input: { section: string; operation: "append" | "replace"; markdown: string; expectedText?: string }) {
  const { blocks, sections, config } = pageSections(page);
  const section = selectSection(sections, input.section);
  const newline = page.body.slice(section.start, section.end).match(/\r\n|\n|\r/)?.[0] ?? page.body.match(/\r\n|\n|\r/)?.[0] ?? "\n";
  let inserted = input.markdown.replace(/\r\n|\n|\r/g, newline);
  let start: number, end: number;
  if (input.operation === "replace") {
    if (!input.expectedText) throw new VaultError(400, "Supply the exact paragraph text for replacement.");
    const matches = blocks.filter(b => b.kind === "paragraph" && b.start >= section.start && b.end <= section.end && page.body.slice(b.start, b.end) === input.expectedText);
    if (matches.length !== 1) throw new VaultError(422, "Expected one matching top-level paragraph within this section.", { matches: matches.length });
    ({ start, end } = matches[0]);
  } else {
    if (input.expectedText !== undefined || !inserted.trim()) throw new VaultError(400, "An append requires Markdown content and no expectedText.");
    const original = page.body.slice(section.start, section.end);
    end = start = section.start + original.replace(/[\r\n]+$/, "").length;
    const gap = newline.repeat(usesNotionSyntax(config) ? 1 : 2);
    const left = page.body.slice(0, start), right = page.body.slice(end);
    if (left && !/[\r\n]$/.test(left)) inserted = gap + inserted;
    if (right && !/^[\r\n]/.test(right) && !/[\r\n]$/.test(inserted)) inserted += gap;
  }
  const body = page.body.slice(0, start) + inserted + page.body.slice(end);
  // A sentinel also checks the boundary at EOF, where an unclosed fence would
  // otherwise silently swallow an append. Unchanged blocks must keep their type and exact range.
  const sentinel = "# Notdown boundary";
  const checked = body + newline + newline + sentinel;
  const after = sourceBlocks({ ...page, body: checked }).blocks;
  const byStart = new Map(after.map(b => [b.start, b]));
  const tail = byStart.get(checked.length - sentinel.length);
  const header = (text: string) => text.slice(0, readDocumentMetadata(text).end).replace(/(?:\r\n|\n|\r)$/, "");
  if (tail?.kind !== "heading" || header(body) !== header(page.body)) throw new VaultError(422, "This edit changes a Markdown or metadata boundary.");
  const shift = inserted.length - (end - start);
  for (const block of blocks) {
    if (block.start < end && block.end > start) continue;
    const delta = block.start >= end ? shift : 0;
    const next = byStart.get(block.start + delta);
    if (!next || next.end !== block.end + delta || next.kind !== block.kind) throw new VaultError(422, "This edit would change the interpretation of adjacent Markdown.");
  }
  return { body, change: { start, removed: page.body.slice(start, end), inserted } };
}
