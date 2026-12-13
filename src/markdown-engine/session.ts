import type { Node as PMNode } from "prosemirror-model";
import { parseNative, serializeNative } from "./codec.js";
import { syntaxFormat, normalizeSyntax, usesNotionSyntax, type SyntaxConfig } from "./config.js";
import { configureDocumentSyntax } from "./metadata-editing";
import { editorSchema } from "../document/editor-schema";
import { editorKind } from "../document/node-identity";
import { documentHeaderEnd } from "../features/metadata/document-metadata";
import { renameDocumentPageSource } from "../features/metadata/pandoc-page-title";

interface BodyBoundary { index: number; sourceOffset: number; sourceEnd: number }
type PageTitleEdit = BodyBoundary & { before: string; after: string; caret: number } & (
  { kind: "split"; insertedFrom: number; insertedTo: number } | { kind: "join" }
);
export type TitleJoinLocation = { index: number } | { from: number; to: number };

export function sourceEditorOffset(source: string, offset: number) {
  return source.slice(0, offset).replace(/\r\n|\r/g, "\n").length;
}

function startsFileHeader(source: string) {
  if (!/^(?:\uFEFF)?(?:---[\t ]*\r?\n|%(?:\s|$))/.test(source)) return false;
  try { return documentHeaderEnd(source) > 0; }
  catch { return true; } // A malformed body fence must not become invalid file metadata either.
}

export interface DocumentSnapshot {
  source: string;
  config: SyntaxConfig;
  doc: PMNode;
  projectionPending?: boolean;
  titleEdit?: PageTitleEdit;
}
/** One in-memory draft and one history for both projections. Disk writes remain CAS-based. */
export class DocumentSession {
  snapshot: DocumentSnapshot;
  private past: DocumentSnapshot[] = [];
  private future: DocumentSnapshot[] = [];
  private lastOrigin = "";
  private lastTime = 0;
  private lastEdit: { from: number; to: number; kind: string } | undefined;
  constructor(source: string, config: SyntaxConfig) {
    this.snapshot = {
      source,
      config: structuredClone(normalizeSyntax(config)),
      doc: this.parse(source, config),
    };
  }
  parse(source: string, config = this.snapshot.config) {
    return parseNative(source, config);
  }
  breakHistory() {
    this.lastTime = 0;
    this.lastOrigin = "";
    this.lastEdit = undefined;
  }
  private commit(next: DocumentSnapshot, origin: string) {
    const before = this.snapshot;
    if (
      !next.titleEdit && next.source === before.source &&
      JSON.stringify(next.config) === JSON.stringify(before.config)
    )
      return false;
    const now = Date.now();
    // Inspect the changed span, not the document tail: an unrelated trailing
    // newline must not split every keystroke into its own undo entry.
    let from = 0, oldEnd = before.source.length, newEnd = next.source.length;
    while (from < oldEnd && from < newEnd && before.source[from] === next.source[from]) from++;
    while (oldEnd > from && newEnd > from && before.source[oldEnd - 1] === next.source[newEnd - 1]) {
      oldEnd--;
      newEnd--;
    }
    const removed = before.source.slice(from, oldEnd), inserted = next.source.slice(from, newEnd);
    const kind = !removed ? "insert" : !inserted ? "delete" : "replace";
    const edit = kind !== "replace" && Math.max(removed.length, inserted.length) <= 8 &&
      !/[\r\n]/.test(removed + inserted) ? { from, to: newEnd, kind } : undefined;
    const adjacent = edit && this.lastEdit && edit.kind === this.lastEdit.kind &&
      (kind === "insert" ? from === this.lastEdit.to : oldEnd === this.lastEdit.from || from === this.lastEdit.from);
    const group =
      adjacent &&
      origin !== "config" &&
      this.lastOrigin === origin &&
      now - this.lastTime < 1000;
    if (!group) this.past.push(before);
    let retained = 0;
    this.past = this.past
      .slice(-80)
      .reverse()
      .filter((item) => {
        retained += item.source.length * 2;
        return retained <= 8 * 1024 * 1024;
      })
      .reverse();
    this.future = [];
    this.snapshot = next;
    this.lastOrigin = origin;
    this.lastTime = now;
    this.lastEdit = edit;
    return true;
  }
  sourceChanged(source: string, deferProjection = false) {
    if (source === this.snapshot.source) return false;
    return this.commit(
      {
        source,
        config: this.snapshot.config,
        doc: deferProjection
          ? this.snapshot.doc
          : this.parse(source, this.snapshot.config),
        projectionPending: deferProjection,
      },
      "source",
    );
  }
  project() {
    this.snapshot = {
      ...this.snapshot,
      doc: this.parse(this.snapshot.source, this.snapshot.config),
      projectionPending: false,
    };
  }
  documentChanged(doc: PMNode) {
    return this.commit(
      {
        doc,
        config: this.snapshot.config,
        source: serializeNative(doc, this.snapshot.config),
      },
      "document",
    );
  }
  splitPageTitle(before: string, after: string, text: string, caret = after.length) {
    const { source, config } = this.snapshot;
    const renamed = before === after ? source : renameDocumentPageSource(source, config, after);
    // Vault title overlays can exist even in dialects that display their
    // lines as ordinary Markdown. Keep the complete file header ahead of edits.
    const first = this.snapshot.doc.firstChild;
    const headerEnd = documentHeaderEnd(renamed) || (first?.attrs.metadataForm ? first.attrs.sourceEnd ?? 0 : 0);
    const bom = renamed.startsWith("\uFEFF") ? 1 : 0;
    const newline = renamed.match(/\r\n|\n|\r/)?.[0] ?? "\n";
    const prefix = headerEnd ? renamed.slice(0, headerEnd) + newline.repeat(2) : renamed.slice(0, bom);
    const rest = renamed.slice(headerEnd || bom);
    const inline: PMNode[] = [];
    for (const [index, line] of text.split(/\r\n|\n|\r/).entries()) {
      if (index) inline.push(editorSchema.nodes["character.line_break"].create());
      if (line) inline.push(editorSchema.text(line));
    }
    const paragraph = editorSchema.nodes["block.paragraph"].create(null, inline);
    const gap = headerEnd ? rest.match(/^(?:\r\n|\r|\n)*/)?.[0] ?? "" : "";
    const breaks = gap.match(/\r\n|\r|\n/g)?.length ?? 0;
    const project = (encoded: string) => {
      // A plain Markdown blank has no marker. Give it a boundary even in an empty file.
      const needsSeparator = headerEnd ? /\S/.test(rest) : rest.length > 0 || !encoded;
      const separator = needsSeparator ? newline.repeat(Math.max(0, 2 - breaks)) : "";
      const source = prefix + encoded.replace(/\r\n|\r|\n/g, newline) + separator + rest;
      const doc = this.parse(source);
      const index = doc.children.findIndex(node => (node.attrs.sourceStart ?? bom) >= prefix.length);
      const row = doc.maybeChild(index);
      if (row && editorKind(row) === "paragraph" && row.content.eq(paragraph.content))
        return { source, doc, index };
    };
    let encoded = serializeNative(editorSchema.topNodeType.create(null, paragraph), config);
    if (!usesNotionSyntax(config)) encoded = encoded.replace(/^[ \t]+|[ \t]+$/g,
      spaces => [...spaces].map(char => `&#${char.charCodeAt(0)};`).join(""));
    let edit = project(encoded);
    if (!edit && text) {
      // Dialect rules can interpret plain title characters as markup, smart
      // punctuation or indentation. Use character references only if needed.
      encoded = text.split(/\r\n|\n|\r/).map(line => line.replace(/[^\p{L}\p{N}\p{M}]/gu,
        char => `&#${char.codePointAt(0)};`)).join(usesNotionSyntax(config) ? "<br>" : "  \n");
      edit = project(encoded);
    }
    if (!edit) throw new Error("Could not insert the title text as a paragraph in this dialect.");
    const sourceOffset = prefix.length + (text && encoded.startsWith("<p>") ? 3 : 0);
    const boundary = { index: edit.index, sourceOffset, sourceEnd: text ? sourceOffset : prefix.length + encoded.length };
    const insertedFrom = headerEnd || bom;
    this.commitTitleEdit(edit.source, edit.doc, { ...boundary, kind: "split", before, after, caret,
      insertedFrom, insertedTo: insertedFrom + edit.source.length - renamed.length });
    return boundary;
  }
  joinPageTitle(before: string, location?: TitleJoinLocation, singleLine = false) {
    const { source, config, doc: live, titleEdit } = this.snapshot;
    if (location && "index" in location && location.index > 0 && !live.firstChild?.attrs.metadataForm &&
        !/^(?:\uFEFF)?(?:---[\t ]*\r?\n|%(?:\s|$))/.test(source)) return;
    // Live visual edits can still carry the old file offsets. Resolve the row
    // against the current Markdown before removing any bytes.
    const doc = live.attrs.source === source ? live : this.parse(source);
    const bom = source.startsWith("\uFEFF") ? 1 : 0;
    let headerEnd: number;
    try { headerEnd = documentHeaderEnd(source) || (doc.firstChild?.attrs.metadataForm ? doc.firstChild.attrs.sourceEnd ?? 0 : 0); }
    catch { return; }
    const index = headerEnd ? doc.children.findIndex(node => (node.attrs.sourceStart ?? 0) >= headerEnd) : 0;
    if (index < 0 || location && "index" in location && index !== location.index) return;
    const row = doc.maybeChild(index);
    if (!row || editorKind(row) !== "paragraph" ||
        !row.children.every(node => node.isText || editorKind(node) === "hard_break")) return;

    const start: number = row.attrs.sourceStart ?? bom;
    const end: number = row.attrs.sourceEnd ?? start;
    const split = titleEdit?.kind === "split" && titleEdit.index === index && titleEdit.after === before ? titleEdit : undefined;
    const openTag = usesNotionSyntax(config) ? source.slice(start, end).match(/^<p(?:\s[^>]*?)?>/i)?.[0] : "";
    const sourceOffset = split?.sourceOffset ?? start + (openTag?.length ?? 0);
    const sourceEnd = split?.sourceEnd ?? sourceOffset;
    if (location && "from" in location && (sourceEditorOffset(source, sourceOffset) !== location.from ||
        sourceEditorOffset(source, sourceEnd) !== location.to)) return;

    const prefix = split ? split.before.slice(0, split.caret) : before;
    const after = prefix + row.textBetween(0, row.content.size, "", singleLine ? " " : "\n");
    if (!after.trim()) return;
    if (after.length > 500) throw new Error("Title must not exceed 500 characters");
    // A fresh split owns exactly the bytes it inserted, including any extra
    // separator after a file header. Other joins consume one paragraph boundary.
    const separator = source.slice(end).match(/^(?:[\t ]*(?:\r\n|\n|\r)){1,2}/)?.[0] ?? "";
    const from = split?.insertedFrom ?? start, to = split?.insertedTo ?? end + separator.length;
    const renamed = before === after ? source : renameDocumentPageSource(source, config, after);
    const delta = renamed.length - source.length;
    let remaining = renamed.slice(0, from + delta) + renamed.slice(to + delta);
    // Removing the first paragraph must not promote body text to a file title.
    if (!headerEnd && !split && startsFileHeader(remaining)) {
      remaining = remaining.slice(0, bom) + (source.match(/\r\n|\n|\r/)?.[0] ?? "\n") + remaining.slice(bom);
    }
    const change: PageTitleEdit = { kind: "join", before, after, caret: prefix.length, index, sourceOffset, sourceEnd };
    this.commitTitleEdit(remaining, this.parse(remaining), change);
    return change;
  }
  titleEditFor(direction: "undo" | "redo") {
    return (direction === "undo" ? this.snapshot : this.future.at(-1))?.titleEdit;
  }
  private commitTitleEdit(source: string, doc: PMNode, titleEdit: PageTitleEdit) {
    if (source === this.snapshot.source && titleEdit.before === titleEdit.after) return;
    this.breakHistory();
    this.commit({ source, doc, config: this.snapshot.config, titleEdit }, "title");
    this.breakHistory();
  }
  configure(config: SyntaxConfig) {
    config = normalizeSyntax(config);
    const source = configureDocumentSyntax(this.snapshot.source, config);
    return this.commit(
      {
        source,
        config: structuredClone(config),
        doc: this.parse(source, config),
      },
      "config",
    );
  }
  undo() {
    const previous = this.past.pop();
    if (!previous) return false;
    this.future.push(this.snapshot);
    this.snapshot = previous;
    // Visual edits already have an exact document snapshot. Reparsing an
    // unfinished shortcode such as "Hello :smile" can turn it into metadata.
    if (this.snapshot.projectionPending) this.project();
    this.breakHistory();
    return true;
  }
  get canUndo() { return this.past.length > 0; }
  get canRedo() { return this.future.length > 0; }
  redo() {
    const next = this.future.pop();
    if (!next) return false;
    this.past.push(this.snapshot);
    this.snapshot = next;
    if (this.snapshot.projectionPending) this.project();
    this.breakHistory();
    return true;
  }
  get format() {
    return syntaxFormat(this.snapshot.config);
  }
}
