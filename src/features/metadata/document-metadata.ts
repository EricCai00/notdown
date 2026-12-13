import { isMap, parseDocument } from "yaml";

export type DocumentMetadata = { values: Record<string, unknown>; form?: "yaml" | "pandoc" };

/** Vault metadata overlays are independent of the renderer's dialect switches.
 * Only a complete leading block is read; its bytes remain part of the document. */
export function documentMetadata(source: string): DocumentMetadata {
  return readDocumentMetadata(source).metadata;
}

/** File offset immediately after the last header character, before its line ending. */
export function documentHeaderEnd(source: string): number {
  const { metadata, end } = readDocumentMetadata(source);
  return metadata.form ? source.slice(0, end).replace(/(?:\r\n|\r|\n)$/, "").length : 0;
}

/** The first body offset includes the metadata block's original line ending and any BOM. */
export function readDocumentMetadata(source: string): { metadata: DocumentMetadata; end: number } {
  let end = source.startsWith("\uFEFF") ? 1 : 0;
  const yaml = /^(?:\uFEFF)?---[\t ]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[\t ]*(?:\r?\n|$)/.exec(source);
  if (yaml) {
    const doc = parseDocument(yaml[1], { uniqueKeys: true });
    if (doc.errors.length) {
      // Ordinary Markdown between thematic breaks is not a YAML mapping.
      if (!/^(?:[\w\p{L}]|["']).*:/mu.test(yaml[1])) return { metadata: { values: {} }, end };
      throw new Error("Invalid YAML metadata");
    }
    if (!isMap(doc.contents)) return { metadata: { values: {} }, end };
    return { metadata: { values: doc.toJS({ maxAliasCount: 50 }), form: "yaml" }, end: yaml[0].length };
  }
  const text = source.slice(end);
  if (!/^%(?:\s|$)/.test(text)) return { metadata: { values: {} }, end };
  const fields: string[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^%(?:\s|$)/.test(line)) {
      if (fields.length === 3) break;
      fields.push(line.replace(/^%[\t ]*/, ""));
    } else if (/^[\t ]+\S/.test(line) && fields.length) fields[fields.length - 1] += "\n" + line.trim();
    else break;
    end += line.length;
    if (source.startsWith("\r\n", end)) end += 2;
    else if (source[end] === "\n") end++;
  }
  return { metadata: { values: Object.fromEntries(fields.map((value, index) => [["title", "author", "date"][index], value])), form: "pandoc" }, end };
}
