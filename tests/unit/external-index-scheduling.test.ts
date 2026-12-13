import test from "node:test";
import assert from "node:assert/strict";
import { createExternalEntities } from "../../src/vault/external-entities";
import { nodeVaultPlatform } from "../../server/vault-platform";
import type { Page } from "../../src/shared/types";

test("cold external-reference parsing releases the vault queue for destination reads", async () => {
  let tail = Promise.resolve();
  function serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = tail.then(operation);
    tail = next.then(() => {}, () => {});
    return next;
  }
  let parsing!: () => void;
  const started = new Promise<void>(resolve => { parsing = resolve; });
  const source = '<mention url="https://www.notion.so/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb">Target</mention>\n\n' + "Paragraph with **formatted content**.\n\n".repeat(80);
  const stored = Array.from({ length: 30 }, (_, index) => {
    const page = { id: `source-${index}`, title: `Source ${index}`, revision: `r${index}`, properties: {},
      syntax: { version: 1, variant: "notdown", notionVersion: "v2", extensions: {} },
      get body() { parsing(); return source; },
    } as Page;
    return { page, source, metadata: {} };
  });
  const entities = createExternalEntities({
    root: "unused", platform: nodeVaultPlatform, serialize,
    scan: async () => new Map(stored.map(item => [item.page.id, item])),
    people: async () => [], readMetadata: async () => ({}), readOptional: async () => null,
    safeDirectory: async () => { assert.fail("index read created a directory"); },
    atomicWrite: async () => { assert.fail("index read wrote a file"); },
  });
  let finished = false;
  const indexing = entities.list().then(result => { finished = true; return result; });
  await started;
  await serialize(async () => { assert.equal(finished, false, "destination read ran before indexing finished"); });
  const result = await indexing;
  assert.equal(result.entities[0].references.length, stored.length);
});
