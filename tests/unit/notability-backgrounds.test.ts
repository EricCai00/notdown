import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { notePaper } from "../../src/features/notability/paper";
import { readNote } from "../../src/features/notability/read-note";

test("Notability paper uses old and new ruling and color fields", () => {
  const legacy = notePaper(undefined, undefined, 3, 2)!;
  assert.equal(legacy.fill, "#d4ebcf");
  assert.equal(legacy.ruling, "lines");
  assert.deepEqual(notePaper("Legacy:4", "Lines:1.0", 3, 2), legacy);
  assert.equal(notePaper(undefined, undefined, 12, 0)!.ruling, "plain");
  const narrow = notePaper("Legacy:13", "Lines:false:true:0.5905515", undefined, undefined)!;
  assert.equal(narrow.fill, "#ffffff");
  assert.equal(narrow.fullWidth, true);
  assert(narrow.spacing > 0 && narrow.spacing < 0.1);
  assert.equal(notePaper("Legacy:4", "Grid:false:true:0", undefined, undefined)!.ruling, "plain");
  assert.equal(notePaper(undefined, undefined, undefined, undefined), undefined);
});

test("PDF backing follows archived sheet order and leaves an unmapped sheet on its own paper", () => {
  const bytes = readFileSync(new URL("../../docs/fixtures/handwriting-backgrounds.note", import.meta.url));
  const note = readNote(bytes);
  assert.deepEqual(note.pdfPages, [{ file: "colored.pdf", page: 2 }, { file: "colored.pdf", page: 1 }, null]);
  assert.equal(note.background?.ruling, "grid");
  assert.equal(note.resources.filter(item => item.type === "application/pdf").length, 1);
  assert.equal(note.strokes.length, 2);
});
