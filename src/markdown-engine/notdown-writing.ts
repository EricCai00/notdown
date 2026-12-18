import type { Node as PMNode } from "prosemirror-model";
import { editorKind, isEditorKind } from "../document/node-identity";
import { listMarker } from "./advanced";
import { enabled, type SyntaxConfig } from "./config";
import { mmdKeyPrefix } from "./mmd-metadata";

type Writer = (node: PMNode) => string;
export type WriteSiblings = (nodes: readonly PMNode[]) => string[];

export function markdownList(node: PMNode, config: SyntaxConfig, inline: Writer, write: Writer,
  writeSiblings: WriteSiblings = nodes => nodes.map(write)): string {
  const ordered = isEditorKind(node, "ordered_list");
  const rows = node.children.map((item, index) => {
    const marker = ordered
      ? listMarker(Number(node.attrs.order) + index, node.attrs.markerStyle, node.attrs.markerDelimiter) +
        (["Alpha", "Roman"].includes(node.attrs.markerStyle) && node.attrs.markerDelimiter === "." ? "  " : " ")
      : "- ";
    const check = item.attrs.checked === null ? "" : item.attrs.checked ? "[x] " : "[ ] ";
    const [head, ...children] = item.children;
    let body = check + (isEditorKind(head, "paragraph") ? inline(head) : write(head));
    writeSiblings(children).forEach((source, i) => {
      const child = children[i];
      const tightBlock = config.variant === "notdown" && node.attrs.tight && !isEditorKind(child, "paragraph");
      const separator = tightBlock || isEditorKind(child, "bullet_list") || isEditorKind(child, "ordered_list") ? "\n" : "\n\n";
      // Below a paragraph, "---" can turn the preceding text into a Setext heading.
      if (tightBlock && isEditorKind(child, "horizontal_rule") && source === "---") source = "***";
      body += separator + source;
    });
    return marker + body.split("\n").map((line, i) =>
      i && (line || config.variant !== "notdown") ? " ".repeat(marker.length) + line : line).join("\n");
  });
  const loose = (config.variant === "gfm" || config.variant === "notdown") && node.attrs.tight === false;
  return rows.join(loose ? "\n\n" : "\n");
}

// Compare what reopening the candidate would put back into the editor. Ignore
// only source bookkeeping and duplicate representations of the same property.
// In particular an explicit list restart, unknown attribute or a block link
// must not disappear merely because the rendered text happens to match.
function comparable(node: PMNode, headerRow = false): PMNode {
  if (node.isInline) return node;
  const attrs = { ...node.attrs };
  for (const key of ["source", "sourceKey", "sourceStart", "sourceEnd", "sourceFingerprint"]) delete attrs[key];
  const fields = { ...attrs.nfmAttrs };
  if (isEditorKind(node, "task_list_item") && ["true", "false"].includes(fields.checked)) delete fields.checked;
  if (isEditorKind(node, "ordered_list") && fields.type === "1") delete fields.type;
  if (isEditorKind(node, "table_of_contents")) delete attrs.syntaxForm;
  if (isEditorKind(node, "table")) {
    delete attrs.syntaxForm;
    headerRow = fields["header-row"] === "true";
    if (["true", "false"].includes(fields["header-row"])) delete fields["header-row"];
  }
  if (isEditorKind(node, "table_row")) {
    headerRow ||= attrs.header;
    delete attrs.header;
  }
  if (isEditorKind(node, "table_cell") && headerRow) attrs.header = true;
  if (node.attrs.nfmAttrs) attrs.nfmAttrs = fields;
  const content = node.children.map((child, i) => {
    // MultiMarkdown numbers its first body section 1; a Notion table has
    // one implicit body section. Preserve actual extra section boundaries.
    if (isEditorKind(node, "table") && node.attrs.syntaxForm === "notion" && i > 0 &&
        isEditorKind(child, "table_row") && child.attrs.section === 0) {
      child = child.type.create({ ...child.attrs, section: 1 }, child.content, child.marks);
    }
    return comparable(child, headerRow && (isEditorKind(node, "table_row") || isEditorKind(node, "table") && i === 0));
  });
  return node.type.create(attrs, content, node.marks);
}

/** This is a write preference, scoped to the Notdown variant. The source
 * serializer has already bypassed untouched blocks before it gets here. */
export function preferredNotdownMarkdown(node: PMNode, config: SyntaxConfig, markdown: Writer,
  writeSiblings: WriteSiblings, parse: (source: string) => PMNode): string | undefined {
  let candidate: string;
  switch (editorKind(node)) {
    case "bullet_list":
    case "ordered_list": {
      // An explicit start attribute separates ordered runs, even when their
      // numbers touch. Keep that boundary in the fallback representation.
      if (Object.hasOwn(node.attrs.nfmAttrs, "start")) return;
      // Choose each child's spelling before indenting it. A rich child can
      // keep its own representation inside an ordinary Markdown list.
      candidate = markdown(node);
      break;
    }
    case "blockquote":
      candidate = writeSiblings(node.children).join("\n\n").split("\n").map(line => line ? "> " + line : ">").join("\n");
      break;
    case "table":
      if (node.attrs.syntaxForm !== "notion" || !(enabled(config, "pipe_tables") || enabled(config, "mmd_tables")) ||
          !(node.attrs.nfmAttrs["header-row"] === "true" || node.firstChild?.attrs.header ||
            node.firstChild?.children.every(cell => cell.attrs.header))) return;
      candidate = markdown(node.type.create({ ...node.attrs, syntaxForm: "pipe" }, node.content));
      break;
    case "table_of_contents":
      if (!enabled(config, "toc_directives") || node.attrs.syntaxForm !== "notion") return;
      candidate = node.attrs.minLevel === 1 && node.attrs.maxLevel === 6 ? "[toc]" : `{{TOC:${node.attrs.minLevel}-${node.attrs.maxLevel}}}`;
      break;
    case "paragraph":
    case "heading":
      // Ordinary prose already takes the Markdown path. Mixed marks in v2
      // need the actual Notdown reader (which also understands its extensions).
      if (!node.children.some(child => isEditorKind(child, "hard_break") ||
          config.notionVersion === "v2" && child.marks.length) &&
          !(config.notionVersion !== "v2" && isEditorKind(node, "paragraph") &&
            (mmdKeyPrefix.test(node.textContent) || /^%\s/.test(node.textContent)))) return;
      candidate = markdown(node);
      break;
    default: return;
  }
  if (roundTrips(candidate)) return candidate;

  function roundTrips(source: string): boolean {
    const reopened = parse(source);
    return reopened.childCount === 1 && reopened.firstChild!.type === node.type &&
      comparable(node).eq(comparable(reopened.firstChild!));
  }
}

/** A blank line between same-marker Markdown lists can still join them. Only
 * compare neighboring runs if their markers collide. Change the new list,
 * leaving an unchanged neighbor's source bytes alone. */
export function separateMarkdownList(node: PMNode, source: string, previous: string, next: string,
  parse: (source: string) => PMNode, renderRestart: () => string,
  legacyList?: () => string): string {
  if (!isEditorKind(node, "bullet_list") && !isEditorKind(node, "ordered_list")) return source;
  const marker = (raw: string) => /^ {0,3}(?:\d{1,9}([.)])|([-+*]))(?:[ \t]|$)/.exec(raw)?.slice(1).find(Boolean);
  const current = marker(source);
  if (!current) return source;
  const left = marker(previous), right = marker(next);
  const joins = (written: string) => left === current && parse(previous + "\n\n" + written).childCount === 1 ||
    right === current && parse(written + "\n\n" + next).childCount === 1;
  if (!joins(source)) return source;
  if (isEditorKind(node, "ordered_list")) {
    const legacy = legacyList?.();
    if (legacy && legacy !== source && !joins(legacy)) {
      const reopened = parse(legacy);
      if (reopened.childCount === 1 && comparable(node).eq(comparable(reopened.firstChild!))) return legacy;
    }
    return renderRestart();
  }
  const alternative = ["-", "*", "+"].find(value => value !== left && value !== right)!;
  // Only generated item markers start at column zero. Nested content and
  // literal lines in fenced code have already been indented under their item.
  return source.split("\n").map(line => line.startsWith(current + " ") ? alternative + line.slice(1) : line).join("\n");
}
