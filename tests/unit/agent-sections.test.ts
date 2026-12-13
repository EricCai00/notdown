import assert from "node:assert/strict";
import test from "node:test";
import { defaultSyntax, type Dialect } from "../../src/markdown-engine/config.js";
import { pageSections, prepareSectionEdit, selectSection } from "../../server/agent-sections.js";

function page(body: string, variant: Dialect = "commonmark") {
  return { body, revision: "a".repeat(64), syntax: { ...defaultSyntax("markdown"), variant } };
}
for (const dialect of ["commonmark", "notion-markdown", "notdown"] as const) {
  test(dialect + " section edits retain source and disambiguate duplicate headings", () => {
    const header = "---\r\ntitle: project\r\nunknown: [a, b]\r\n---\r\n";
    const body = header + ["# 同名", "", "原段", "", "```md", "# 代码里的标题", "```", "", "# 同名", "", "保留  ", ""].join("\r\n");
    const original = page(body, dialect);
    const { sections } = pageSections(original);
    assert.deepEqual(sections.map(s => s.title), ["", "同名", "同名"]);
    assert.throws(() => selectSection(sections, "同名"), /More than one/);
    const input = { section: sections[1].selector, operation: "replace" as const, expectedText: "原段", markdown: "新段" };
    const patch = prepareSectionEdit(original, input);
    assert.equal(patch.body, body.replace("原段", "新段"));
    assert.throws(() => prepareSectionEdit(original, { ...input, expectedText: "# 代码里的标题" }));
    const append = prepareSectionEdit(original, { section: sections[1].selector, operation: "append", markdown: "待办\n下一行" });
    assert.ok(append.body.includes("待办\r\n下一行\r\n\r\n# 同名"));
    assert.ok(append.body.startsWith(header));
    assert.ok(append.body.endsWith("# 同名\r\n\r\n保留  \r\n"));
    assert.equal(original.body, body);
    const headerOnly = page("---\nunknown: yes\n---", dialect);
    const headerAppend = prepareSectionEdit(headerOnly, { section: pageSections(headerOnly).sections[0].selector, operation: "append", markdown: "First note" });
    assert.ok(headerAppend.body.startsWith(headerOnly.body + "\n"));
    assert.throws(() => prepareSectionEdit(original, { ...input, markdown: "```\nopen" }));
  });
}
test("patches preserve Pandoc metadata and refuse fragments swallowing the following section", () => {
  const source = page("% Title\n% Author\n% 2026\n\n# Topic\n\nold\n\n# Next\n\nnext\n");
  const patch = { section: "Topic", operation: "replace" as const, expectedText: "old", markdown: "changed" };
  assert.equal(prepareSectionEdit(source, patch).body, source.body.replace("old", "changed"));
  const withLiteral = page("\uFEFF% Title\r\n  continuation\r\n%literal\r\n\r\n# Topic");
  const intro = pageSections(withLiteral).sections[0];
  assert.equal(withLiteral.body.slice(intro.start, intro.end), "%literal\r\n\r\n");
  assert.equal(prepareSectionEdit(withLiteral, { section: intro.selector, operation: "replace", expectedText: "%literal", markdown: "body" }).body, withLiteral.body.replace("%literal", "body"));
  assert.throws(() => prepareSectionEdit(source, { ...patch, markdown: "```js\nopen" }), /boundary|adjacent/);
  const malformed = page("# Topic\n\n```\nopen");
  assert.throws(() => prepareSectionEdit(malformed, { section: "Topic", operation: "append", markdown: "new" }));
  const empty = page("");
  assert.equal(prepareSectionEdit(empty, { section: pageSections(empty).sections[0].selector, operation: "append", markdown: "first" }).body, "first");
});
