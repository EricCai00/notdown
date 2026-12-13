import assert from "node:assert/strict";
import test from "node:test";
import { EditorState } from "prosemirror-state";
import { parseNative, serializeNative } from "../../src/markdown-engine/codec";
import type { SyntaxConfig } from "../../src/markdown-engine/config";
import { editorKind, isEditorKind } from "../../src/document/node-identity";

function editFirstText(source: string, config: SyntaxConfig, prefix = "") {
  const doc = parseNative(source, config);
  assert.equal(serializeNative(doc, config), source);
  let pos = -1;
  doc.descendants((node, at) => { if (pos < 0 && node.isText && node.text!.startsWith(prefix)) pos = at; });
  assert.ok(pos >= 0);
  const changed = EditorState.create({ doc }).tr.insertText("!", pos).doc;
  const saved = serializeNative(changed, config);
  const reopened = parseNative(saved, config);
  reopened.check();
  assert.equal(reopened.textContent, changed.textContent);
  return { saved, reopened };
}

for (const notionVersion of [undefined, "v2"] as const) {
  const config: SyntaxConfig = { version: 1, variant: "notdown", extensions: {}, notionVersion };

  test(`Notdown ${notionVersion ?? "default"} writes ordinary nesting, quotes and hard breaks as Markdown`, () => {
    for (const source of [
      "- [ ] Parent\n  - Child\n    1. First\n    2. Second\n- [x] Done",
      "- [ ] Parent\n  - fetch: example",
      "- Parent\n  > Quoted child",
      "- Parent\n  ## Heading",
      "- Parent\n  ```text\n  - literal list marker\n  ```",
      "9. Nine\n10. Ten\n    - Child",
      "> Quoted\n>\n> Second paragraph",
      "Text\\\nNext line",
    ]) {
      const { saved } = editFirstText(source, config);
      assert.equal(saved, source.replace(/Parent|Nine|Quoted|Text/, "!$&"));
    }
    const separate = editFirstText("- One\n\n* Two", config, "Two");
    assert.equal(separate.saved, "- One\n\n* !Two");
    assert.equal(separate.reopened.childCount, 2);
    const tagged = editFirstText('<todo checked="false">Parent\n\n- Child</todo>', config);
    assert.equal(tagged.saved, "- [ ] !Parent\n  - Child");
    const richChild = '<todo checked="true" color="red">Child</todo>';
    for (const prefix of ["- Parent\n  ", "> "]) {
      const result = editFirstText(prefix + richChild, config, "Child");
      assert.equal(result.saved, prefix + richChild.replace("Child", "!Child"));
      let checkedColor = "";
      result.reopened.descendants(n => { if (isEditorKind(n, "task_list_item") && n.attrs.checked) checkedColor = n.attrs.color; });
      assert.equal(checkedColor, "red");
    }
    const malformed = "<ul><invalid>Unknown</invalid></ul>";
    const preserved = parseNative(malformed, config);
    assert.equal(editorKind(preserved.firstChild!), "opaque_block");
    assert.equal(serializeNative(preserved, config), malformed);
    const zero = editFirstText("0. Zero\n1. One", config);
    assert.equal(zero.reopened.firstChild!.attrs.order, 0);
    const paragraph = parseNative("Plain", config);
    const labeled = EditorState.create({ doc: paragraph }).tr.insertText("Name: value", 1, 6).doc;
    const prose = parseNative(serializeNative(labeled, config), config);
    assert.equal(editorKind(prose.firstChild!), "paragraph");
    assert.equal(prose.textContent, "Name: value");
    const table = '<table header-row="true">\n<tr><td>Head</td></tr>\n<tr><td>Value</td></tr>\n</table>';
    assert.equal(editFirstText(table, config).saved, "| !Head |\n| --- |\n| Value |");
    assert.equal(editorKind(parseNative("[toc]", config).firstChild!), "table_of_contents");
    assert.equal(editorKind(parseNative("> [!TIP]\n> Tip", config).firstChild!), "callout");
    const disabled = { ...config, extensions: { toc_directives: false, alerts: false } };
    assert.notEqual(editorKind(parseNative("[toc]", disabled).firstChild!), "table_of_contents");
    assert.notEqual(editorKind(parseNative("> [!TIP]\n> Tip", disabled).firstChild!), "callout");
  });
}

test("Notdown v2 prefers Markdown when it preserves block and inline properties", () => {
  const config: SyntaxConfig = { version: 1, variant: "notdown", notionVersion: "v2", extensions: {} };
  const untouched = '<ul future="keep">\r\n<li>Old</li>\r\n</ul>';
  const source = '<todo checked="false">Parent\r\n\r\n- [x] Child</todo>\r\n\r\n' + untouched;
  const { saved, reopened } = editFirstText(source, config);
  assert.equal(saved, "- [ ] !Parent\r\n  - [x] Child\r\n\r\n" + untouched);
  assert.equal(reopened.firstChild!.firstChild!.lastChild!.firstChild!.attrs.checked, true);
  const colored = '<ul><li>Plain</li><li color="red">Red</li></ul>';
  const retained = editFirstText(colored, config);
  assert.equal(retained.reopened.firstChild!.lastChild!.attrs.color, "red");
  assert.match(retained.saved, /<li color="red">Red<\/li>/);
  const childLink = '<page-link url="#page/123">Linked</page-link>';
  const parent = editFirstText("<ul><li>Parent\n\n" + childLink + "</li></ul>", config);
  assert.equal(parent.saved, "- !Parent\n  " + childLink);
  assert.equal(parent.reopened.firstChild!.firstChild!.lastChild!.type.name, "block.link_to_page");
  const edge = '<todo checked="true">Trailing </todo>';
  assert.equal(editFirstText(edge, config).saved, '<todo checked="true">!Trailing </todo>');
  assert.equal(editFirstText("**Bold** ==highlight==", config).saved, "**!Bold** ==highlight==");
  const table = '<table future="keep"><tr><th>Head</th></tr><tr><td>Body</td></tr></table>';
  assert.equal(editFirstText(table, config).reopened.firstChild!.attrs.nfmAttrs.future, "keep");
  assert.equal(editorKind(parseNative("[toc]", { ...config, variant: "notion-markdown" }).firstChild!), "paragraph");
});

test("editing a list preserves neighboring list boundaries at the root and inside an item", () => {
  const config: SyntaxConfig = { version: 1, variant: "notdown", notionVersion: "v2", extensions: {} };
  const bullets = editFirstText("- One\n\n<ul><li>Two\n\n- Child</li></ul>", config, "Two");
  assert.equal(bullets.saved, "- One\n\n* !Two\n  - Child");
  assert.equal(bullets.reopened.childCount, 2);
  const ordered = editFirstText("<ol><li>First\n\n- Child</li></ol>\n\n4. Four", config);
  assert.equal(ordered.reopened.childCount, 2);
  assert.deepEqual(ordered.reopened.children.map(n => n.attrs.order), [1, 4]);
  assert.equal(ordered.reopened.firstChild!.firstChild!.lastChild!.textContent, "Child");
  assert.ok(ordered.saved.endsWith("\n\n4. Four"));
  const adjacent = parseNative("<ol><li>First\n\n- Child</li></ol>\n\n4. Four", config);
  const edit = EditorState.create({ doc: adjacent }).tr.insertText("!", 3);
  const second = edit.doc.child(1);
  edit.setNodeMarkup(edit.doc.firstChild!.nodeSize, second.type, { ...second.attrs, nfmAttrs: { future: "keep" } });
  const bothEdited = serializeNative(edit.doc, config);
  assert.ok(bothEdited.startsWith("1. !First\n   - Child\n\n<ol"), bothEdited);
  assert.equal(parseNative(bothEdited, config).child(1).attrs.nfmAttrs.future, "keep");
  const nested = editFirstText("<ul><li>Parent\n\n<ul><li>One</li></ul>\n\n<ul><li>Two</li></ul></li></ul>", config);
  assert.equal(nested.saved, "- !Parent\n  - One\n  * Two");
  assert.equal(nested.reopened.firstChild!.firstChild!.childCount, 3);
  const tasks = editFirstText('<ul><todo checked="true" color="red">One</todo><todo checked="false">Two</todo></ul>', config);
  assert.equal(tasks.reopened.childCount, 1);
  assert.deepEqual(tasks.reopened.firstChild!.children.map(n => [n.attrs.checked, n.attrs.color]), [[true, "red"], [false, ""]]);
  for (const notionVersion of [undefined, "v2"] as const) {
    const rich = editFirstText('7. Seven\n\n<ol start="1"><li>First <b>bold</b>\n\n- Kid</li></ol>', { ...config, notionVersion }, "First");
    assert.deepEqual(rich.reopened.children.map(n => n.attrs.order), [7, 1]);
    const item = rich.reopened.child(1).firstChild!;
    assert.equal(editorKind(item.firstChild!.lastChild!.marks[0]), "strong");
    assert.equal(item.lastChild!.textContent, "Kid");
  }
});

test("malformed nested tags and fenced list examples stay intact when a sibling changes", () => {
  const config: SyntaxConfig = { version: 1, variant: "notdown", extensions: {} };
  for (const source of [
    '- Parent\n  <todo checked="false">broken\n\nTail\n\n</todo>',
    '- Parent\n  ```html\n  <todo checked="true">Literal</todo>\n  ```\n\nTail',
  ]) {
    assert.equal(editFirstText(source, config, "Tail").saved, source.replace("Tail", "!Tail"));
  }
});
