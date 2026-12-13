import test from "node:test";
import assert from "node:assert/strict";
import { PageBacklinks } from "../../src/features/pages/page-backlinks";
import { extractPageReferences } from "../../src/document/document-format";
import type { Page } from "../../src/shared/types";

function page(id: string, title: string, body = ""): Page {
  return { id, title, body, parent: null, icon: "", properties: {}, revision: "r1", updated: "",
    syntax: { version: 1, variant: "notdown", extensions: {} } };
}

test("backlinks reuse unchanged source across fresh snapshots and invalidate unsaved body or dialect edits", async () => {
  let parses = 0;
  const cache = new PageBacklinks((...args) => { parses++; return extractPageReferences(...args); });
  const target = page("target", "Target");
  const source = page("source", "Source", "[[Target]]");
  const pages = [target, source];
  assert.deepEqual((await cache.incoming(pages, target))!.map(p => p.id), [source.id]);
  assert.equal(parses, 1);
  assert.deepEqual((await cache.incoming(structuredClone(pages), target))!.map(p => p.id), [source.id]);
  assert.equal(parses, 1);
  source.body = "No link"; // Same revision, as with an unsaved window draft.
  assert.deepEqual(await cache.incoming(pages, target), []);
  assert.equal(parses, 2);
  source.body = "[[Target]]";
  await cache.incoming(pages, target);
  source.syntax = { version: 1, variant: "commonmark", extensions: {} };
  assert.deepEqual(await cache.incoming(pages, target), []);
  assert.equal(parses, 4);
});

test("backlinks re-resolve title changes, duplicate names, removed pages and legacy aliases", async () => {
  let parses = 0;
  const cache = new PageBacklinks((...args) => { parses++; return extractPageReferences(...args); });
  const target = page("target", "Target");
  const source = page("source", "Source", "[[Target]]");
  const pages = [target, source];
  assert.equal((await cache.incoming(pages, target))!.length, 1);
  assert.equal(parses, 1);
  target.title = "Renamed";
  assert.deepEqual(await cache.incoming(pages, target), []);
  target.title = "Target";
  const duplicate = page("duplicate", "Target");
  assert.deepEqual(await cache.incoming([...pages, duplicate], target), []);
  assert.equal((await cache.incoming(pages, target))!.length, 1);
  assert.equal(parses, 2); // Adding a page parsed only that new page.
  assert.deepEqual(await cache.incoming([target], target), []);
  source.body = "[Legacy](#page/old-id)";
  assert.deepEqual(await cache.incoming(pages, target), []);
  target.legacyIds = ["old-id"];
  assert.equal((await cache.incoming(pages, target))!.length, 1);
  target.legacyIds = [];
  assert.deepEqual(await cache.incoming(pages, target), []);
  // The removed source is parsed once when re-added; title/alias changes reuse it.
  assert.equal(parses, 3);
});

test("cold backlinks yield to navigation and cancel obsolete work without publishing partial results", async () => {
  let parses = 0, current = true;
  const target = page("target", "Target");
  const sources = Array.from({ length: 40 }, (_, i) => page(`source-${i}`, `Source ${i}`, "[[Target]]"));
  const cache = new PageBacklinks(() => {
    parses++;
    if (parses === 1) setTimeout(() => { current = false; }, 0);
    // Simulate expensive parsing so cancellation must run between batches.
    const end = performance.now() + 2;
    while (performance.now() < end) { /* CPU work */ }
    return extractPageReferences("[[Target]]", "markdown", target.syntax);
  });
  const pending = cache.incoming([target, ...sources], target, () => current);
  assert.equal(parses, 0, "first render gets a task before any parsing");
  assert.equal(await pending, undefined);
  assert.ok(parses > 0 && parses < sources.length);
  assert.deepEqual((await cache.incoming([target, ...sources], target))!.map(p => p.id), sources.map(p => p.id));
});

test("overlapping backlink reads resolve against each caller's snapshot when a target is renamed", async () => {
  const index = new PageBacklinks();
  const source = page("source", "Source", "[[Original]]");
  const older = page("target", "Original"), newer = page("target", "Renamed");
  let notifyStarted!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { notifyStarted = resolve; });
  const resume = new Promise<void>(resolve => { release = resolve; });
  const first = index.incoming([older, source], older, () => true, async p => {
    notifyStarted(); await resume;
    return extractPageReferences(p.body, p.bodyFormat, p.syntax);
  });
  await started;
  try { assert.deepEqual(await index.incoming([newer, source], newer), []); }
  finally { release(); }
  assert.deepEqual(await first, [source]);
  assert.deepEqual(await index.incoming([newer, source], newer), []);
});
