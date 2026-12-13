import type { Node } from "prosemirror-model";
import { editorSchema as schema } from "../document/editor-schema.js";
import { editorFingerprint } from "../document/editor-markdown.js";
import { documentHeaderEnd } from "../features/metadata/document-metadata";

/** Project uncovered blank source lines as editable paragraphs, each owning its bytes. */
export function editableBlankParagraphs(doc: Node, leadingOnly = false): Node {
  const source: string = doc.attrs.source;
  let bodyStart = 0;
  if (leadingOnly) {
    const first = doc.firstChild;
    if (first?.attrs.metadataForm) bodyStart = first.attrs.sourceEnd;
    else if (/^\uFEFF?(?:---[ \t]*\r?\n|%\s)/.test(source)) {
      try { bodyStart = documentHeaderEnd(source); } catch { return doc; }
    }
    if (!/^(?:[ \t]*(?:\r\n|\n|\r(?!\n))){2}/.test(source.slice(bodyStart))) return doc;
  }
  const gaps: string[] = [...doc.attrs.sourceGaps];
  const nodes: Node[] = [];
  let end = 0;
  let inBody = false;
  let added = false;
  const blanks = (finish: number, trailing = false) => {
    const gap = source.slice(end, finish);
    if (!/^[ \t\r\n]*$/.test(gap)) return;
    const breaks = [...gap.matchAll(/\r\n|\r|\n/g)];
    const hasPrevious = nodes.length > 0;
    const count = Math.max(
      0,
      Math.floor(breaks.length / 2) - (hasPrevious && !trailing ? 1 : 0),
    );
    const base = end;
    for (let i = 0; i < count; i++) {
      const preceding = hasPrevious
        ? breaks[2 * i + 1]
        : i
          ? breaks[2 * i - 1]
          : undefined;
      const start = preceding
        ? base + preceding.index! + preceding[0].length
        : base;
      const nextBreak = breaks[hasPrevious ? 2 * i + 2 : 2 * i];
      const stop = nextBreak ? base + nextBreak.index! : finish;
      const paragraph = schema.nodes["block.paragraph"].create();
      const key = gaps.length;
      gaps.push(source.slice(end, start));
      nodes.push(
        paragraph.type.create({
          source: source.slice(start, stop),
          sourceStart: start,
          sourceEnd: stop,
          sourceKey: key,
          sourceFingerprint: editorFingerprint(paragraph),
        }),
      );
      added = true;
      end = stop;
    }
  };
  doc.forEach((node) => {
    if (typeof node.attrs.sourceStart !== "number") {
      nodes.push(node);
      return;
    }
    if (!leadingOnly || !inBody && node.attrs.sourceStart >= bodyStart) blanks(node.attrs.sourceStart);
    if (node.attrs.sourceStart >= bodyStart) inBody = true;
    gaps[node.attrs.sourceKey] = source.slice(end, node.attrs.sourceStart);
    nodes.push(node);
    end = node.attrs.sourceEnd;
  });
  if (!leadingOnly || !inBody) blanks(source.length, true);
  if (leadingOnly && !added) return doc;
  const next = doc.type.create(
    {
      ...doc.attrs,
      sourceGaps: gaps,
      sourceSuffix: source.slice(end),
      sourceEditableBlanks: true,
    },
    nodes,
  );
  return next.type.create(
    { ...next.attrs, sourceFingerprint: editorFingerprint(next) },
    next.content,
  );
}
