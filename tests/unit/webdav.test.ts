import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { createVault } from "../../server/vault";
import { createWebDavClient, nutstoreUrl, webDavAddress, webDavRetryAt, type WebDavConnection } from "../../src/sync/webdav";
import { webDavInventory } from "../../src/sync/webdav-inventory";
import { createWebDavFixture, davCredentials } from "./webdav-fixture";
import { itemRevision } from "../../src/sync/protocol";
import { synchronize, type SyncProgress } from "../../src/sync/engine";
import { hashBytes } from "../../src/vault/crypto";
import { createApp } from "../../server/app";
import { createSyncService } from "../../src/sync/service";
import type { AddressInfo } from "node:net";

async function setup(t: test.TestContext) {
  const dav = await createWebDavFixture(); t.after(dav.close);
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-dav-")); t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const a = createVault(path.join(directory, "a")), b = createVault(path.join(directory, "b"));
  const credentials = { provider: "webdav", url: dav.url, folder: "Notdown/Test", ...davCredentials };
  const connection = (): WebDavConnection => ({ provider: "webdav", url: dav.url, folder: credentials.folder, username: davCredentials.email, password: davCredentials.password, enabled: true });
  async function connect() {
    await a.sync.handle("sign-in", "POST", credentials); await a.sync.handle("connect", "POST", { name: "My notes" });
    await b.sync.handle("sign-in", "POST", credentials); await b.sync.handle("connect", "POST", { vaultId: (await a.sync.status()).vaultId });
  }
  return { dav, a, b, connect, credentials, connection };
}

test("WebDAV sync preserves Markdown, attachments and conflicts even when If-None-Match is ignored", async t => {
  const { a, b, dav, connect } = await setup(t); await connect();
  const page = await a.create({ title: "中文", body: '\uFEFF---\r\nfuture: keep\r\n---\r\n```raw\r\n<keep>\r\n```\r\n' });
  const data = Buffer.alloc(1024 * 1024 + 71, 123), asset = await a.uploadAsset("sample.png", "image/png", data.toString("base64"));
  await a.sync.run(); await b.sync.run(); assert.equal((await b.get(page.id)).body, page.body); assert.deepEqual(await b.readAsset(asset.path), data);
  await a.update(page.id, { body: "desktop" }, (await a.get(page.id)).revision);
  await b.update(page.id, { body: "mobile" }, (await b.get(page.id)).revision);
  await a.sync.run(); await b.sync.run();
  const [conflict] = await b.listConflicts(); assert.ok(conflict.syncId); assert.equal(conflict.current.body, "mobile"); assert.equal(conflict.proposed.body, "desktop");
  await b.resolveConflict(conflict.id, { body: "merged" }, (await b.get(page.id)).revision);
  await b.sync.run(); await a.sync.run(); assert.equal((await a.get(page.id)).body, "merged");
  const before = dav.requests.length; await a.sync.run(); assert.equal(dav.requests.length - before, 1, "unchanged sync reads only the small head");
  assert.equal(JSON.stringify(await a.sync.status()).includes(davCredentials.password), false);
  assert.equal((await a.exportFiles()).some(file => Buffer.from(file.data).includes(davCredentials.password)), false);
});

test("WebDAV reports reading records and verified attachment chunk progress", async t => {
  const { a, connect, connection } = await setup(t); await connect();
  await a.create({ body: "Progress record" }); await a.sync.run();
  const settings = await a.sync.status();
  const client = createWebDavClient({ ...connection(), vaultId: settings.vaultId }, async () => {});
  const records: number[][] = [];
  const pulled = await client.remote.pull(0, (done, total) => records.push([done, total]));
  assert.deepEqual(records[0], [0, pulled.items.length]); assert.deepEqual(records.at(-1), [pulled.items.length, pulled.items.length]);
  const bytes = Buffer.alloc(1024 * 1024 + 71, 123), hash = hashBytes(bytes), upload: number[][] = [], download: number[][] = [];
  await client.remote.upload(hash, bytes, (done, total) => upload.push([done, total]));
  assert.deepEqual(upload, [[0, bytes.length], [1024 * 1024, bytes.length], [bytes.length, bytes.length]]);
  assert.deepEqual(await client.remote.download(hash, (done, total) => download.push([done, total])), Uint8Array.from(bytes));
  assert.deepEqual(download, upload);
});

test("interrupted indexed attachment pulls resume at the saved prefix and reuse later files", async t => {
  const { b, connect } = await setup(t); await connect();
  const config = (await b.syncStore.readConnection<WebDavConnection>())!;
  const binding = `webdav|${config.url}|${config.username}|${config.folder}|${config.vaultId}`;
  const open = () => createWebDavClient(config, async () => {}, fetch, { requestLimit: 1000 }).remote;
  const source = open(), items = [];
  for (let i = 0; i < 20; i++) {
    const data = Buffer.from(`attachment ${i}`), hash = hashBytes(data);
    await source.upload(hash, data);
    items.push({ kind: "asset" as const, key: `asset:assets/${i}.bin`, value: { hash, size: data.length } });
  }
  await source.push({ id: randomUUID(), mutations: items.map(item => ({ item, expectedVersion: 0 })) });
  // A deletion still has an index entry, and the sequence is now greater than the number of keys.
  await source.push({ id: randomUUID(), mutations: [{ item: { ...items[0], value: null }, expectedVersion: 1 }] });
  const downloads: string[] = [], first = open();
  await assert.rejects(synchronize(b.syncStore, { ...first, async download(hash) {
    if (downloads.length === 10) throw new Error("Network interrupted");
    downloads.push(hash); return first.download(hash);
  } }, binding), /Network interrupted/);
  const saved = (await b.syncStore.readState())!;
  assert.equal(saved.cursor, 9);
  assert.deepEqual(saved.cloudCheckpoint, { checked: 8, total: 20, attachmentsChecked: 8, attachmentsTotal: 20 });

  const reopened = createVault(b.vaultPath), second = open(), cursors: number[] = [], frames: SyncProgress[] = [];
  assert.deepEqual((await reopened.sync.status()).cloudCheckpoint, saved.cloudCheckpoint);
  const result = await synchronize(reopened.syncStore, { ...second,
    pull(cursor, notify) { cursors.push(cursor); return second.pull(cursor, notify); },
    download(hash) { downloads.push(hash); return second.download(hash); },
  }, binding, progress => frames.push(progress));
  assert.equal(cursors[0], 9);
  assert.equal(result.downloaded, 9);
  assert.equal(downloads.length, 19);
  assert.equal(new Set(downloads).size, 19);
  const checked = frames.flatMap(p => p.cloudCheckpoint ? [p.cloudCheckpoint.checked] : []);
  assert.equal(checked[0], 8);
  assert.deepEqual(checked, [...checked].sort((a, b) => a - b));
  assert.deepEqual(result.cloudCheckpoint, { checked: 20, total: 20, attachmentsChecked: 20, attachmentsTotal: 20 });
});

test("bulk attachments share directory lookups, resume without retransmission, and retain the v1 download format", async t => {
  const { connection, dav } = await setup(t);
  const config = connection();
  const open = () => createWebDavClient(config, async () => {}, fetch, { requestLimit: 1000 });
  const client = open();
  await client.createVault(randomUUID(), "Images");
  const files = Array.from({ length: 32 }, (_, i) => Buffer.alloc(512 + i, i));
  const start = dav.requests.length;
  for (const file of files) await client.remote.upload(hashBytes(file), file);
  const uploads = dav.requests.slice(start);
  assert.ok(uploads.length <= 115, `Expected batched lookups, got ${uploads.length} requests`);
  assert.equal(uploads.filter(r => r.method === "HEAD").length, 6);

  const resumed = open();
  const retry = dav.requests.length;
  for (const file of files) await resumed.remote.upload(hashBytes(file), file);
  assert.ok(dav.requests.length - retry <= 5, "three point lookups and two directory reads cover all 32 manifests");
  assert.ok(dav.requests.slice(retry).every(r => r.method !== "PUT"));
  const file = files.at(-1)!, hash = hashBytes(file);
  const manifest = JSON.parse(dav.files.get(`/dav/Notdown/Test/blobs/${hash}.json`)!.toString());
  assert.deepEqual(manifest, { version: 1, hash, size: file.length, chunks: [{ hash, size: file.length }] });
  assert.deepEqual(await resumed.remote.download(hash), Uint8Array.from(file));

  // A manifest may still be missing after an interruption. Verify the existing chunk before publishing it.
  const manifestPath = `/dav/Notdown/Test/blobs/${hash}.json`;
  dav.files.delete(manifestPath);
  const chunkPath = `/dav/Notdown/Test/objects/${hash.slice(0, 2)}/${hash}`;
  const corrupt = Buffer.alloc(file.length, 255);
  dav.files.set(chunkPath, corrupt);
  const restart = open();
  for (const first of files.slice(0, 3)) await restart.remote.upload(hashBytes(first), first);
  await assert.rejects(restart.remote.upload(hash, file), /checksum failed/);
  assert.deepEqual(dav.files.get(chunkPath), corrupt);
  assert.equal(dav.files.has(manifestPath), false);
});

test("optional WebDAV directory permissions fall back to per-file requests", async t => {
  const { connection, dav } = await setup(t);
  const config = connection();
  const client = createWebDavClient(config, async () => {}, async (input, init) => {
    if (init?.method === "PROPFIND" && new Headers(init.headers).get("Depth") === "1") return new Response(null, { status: 403 });
    return fetch(input, init);
  });
  await client.createVault(randomUUID(), "Restricted listing");
  for (let n = 1; n <= 6; n++) {
    const file = Buffer.alloc(n, n);
    await client.remote.upload(hashBytes(file), file);
    assert.deepEqual(await client.remote.download(hashBytes(file)), Uint8Array.from(file));
  }
  assert.equal(config.needsSignIn, undefined);
  assert.equal(dav.requests.filter(r => r.method === "HEAD" && r.path.includes("/blobs/")).length, 6);
});

test("partial, capped and foreign DAV inventories cannot establish an absent object", () => {
  const parent = new URL("https://example.invalid/objects/");
  const response = (href: string, type: string) => `<response><href>${href}</href><propstat><status>HTTP/1.1 200 OK</status><prop><resourcetype>${type}</resourcetype></prop></propstat></response>`;
  const self = response("/objects/", "<collection/>");
  const list = (children: string) => webDavInventory(`<multistatus xmlns="DAV:">${children}</multistatus>`, parent);
  assert.equal(list(self + response("/objects/ab/", "<collection/>"))?.get("ab"), "collection");
  assert.equal(list(response("/objects/file", "")), undefined);
  assert.equal(list(self + response("https://outside.invalid/objects/file", "")), undefined);
  assert.equal(list(self + "<response><status>HTTP/1.1 507 Insufficient Storage</status></response>"), undefined);
  assert.equal(list(self + Array.from({ length: 749 }, (_, i) => response("/objects/" + i, "")).join("")), undefined);
});

test("a partial DAV page cannot cause a resumed attachment to be written again", async t => {
  const { connection, dav } = await setup(t);
  const config = connection();
  const original = createWebDavClient(config, async () => {});
  await original.createVault(randomUUID(), "Partial listing");
  const bytes = Buffer.from("already uploaded"), hash = hashBytes(bytes);
  await original.remote.upload(hash, bytes);
  const resumed = createWebDavClient(config, async () => {}, async (url, init) => {
    if (init?.method === "PROPFIND" && String(url).endsWith("/blobs/")) {
      // This page contains the parent but none of the manifests on the next page.
      return new Response('<multistatus xmlns="DAV:"><response><href>/dav/Notdown/Test/blobs/</href><propstat><prop><resourcetype><collection/></resourcetype></prop><status>HTTP/1.1 200 OK</status></propstat></response></multistatus>',
        { status: 207, headers: { Link: '</next>; rel="next"' } });
    }
    return fetch(url, init);
  });
  const start = dav.requests.length;
  for (let i = 0; i < 4; i++) await resumed.remote.upload(hash, bytes);
  assert.equal(dav.requests.slice(start).filter(r => r.method === "HEAD").length, 4);
  assert.equal(dav.requests.slice(start).filter(r => r.method === "PUT").length, 0);
});

test("unsupported conditional writes or weak ETags cannot enable sync", async t => {
  const { a, dav, credentials } = await setup(t);
  dav.flags.ignoreIfMatch = true; await assert.rejects(a.sync.handle("sign-in", "POST", credentials), /ignores conditional/);
  assert.equal((await a.sync.status()).signedIn, false); assert.equal(dav.files.size, 0);
  dav.flags.ignoreIfMatch = false; dav.flags.weakEtag = true;
  await assert.rejects(a.sync.handle("sign-in", "POST", credentials), /strong ETag/);
  assert.equal((await a.sync.status()).signedIn, false);
});

test("connection probes support Nutstore names, bare ETags and nested-only cleanup", async t => {
  const { a, dav, credentials } = await setup(t);
  await a.sync.handle("sign-in", "POST", credentials);
  assert.equal((await a.sync.status()).signedIn, true);
  assert.deepEqual([...dav.directories], ["/dav/", "/dav/Notdown-checks/"]);
  assert.equal(dav.files.size, 0);
  const creates = dav.requests.filter(request => request.method === "MKCOL");
  assert.ok(creates.every(request => request.path.split("/").filter(Boolean).every(part => part.length <= 30)));
  const [cleanup] = dav.requests.filter(request => request.method === "DELETE");
  assert.match(cleanup.path, /^\/dav\/Notdown-checks\/nd-[a-f0-9]{24}\/$/);
  assert.ok(dav.requests.some(request => request.ifMatch && !request.ifMatch.startsWith('"')));
  dav.flags.bareEtag = false;
  dav.flags.idempotentMkcol = false;
  await a.sync.handle("sign-in", "POST", credentials);
  assert.equal(dav.files.size, 0);
});

test("idempotent MKCOL cannot reinitialize an existing notebook", async t => {
  const { connection, dav } = await setup(t);
  const client = createWebDavClient(connection(), async () => {});
  await client.createVault(randomUUID(), "Existing notebook");
  const before = Buffer.from(dav.files.get("/dav/Notdown/Test/head.json")!);
  await assert.rejects(client.createVault(randomUUID(), "Replacement"), /already exists/);
  assert.deepEqual(dav.files.get("/dav/Notdown/Test/head.json"), before);
});

test("sync HTTP errors preserve WebDAV status and useful messages without leaking credentials", async t => {
  const { a, dav, credentials } = await setup(t);
  const app = createApp({ vaultPath: a.vaultPath }), server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  t.after(async () => { app.locals.closeRNotebook(); server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/sync/sign-in`;
  for (const status of [400, 401, 429, 500]) {
    dav.flags.mkcolStatus = status;
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(credentials) });
    assert.equal(response.status, status);
    const body = await response.json();
    assert.match(body.error, /WebDAV/);
    assert.doesNotMatch(body.error, /Local file operation/);
    assert.equal(JSON.stringify(body).includes(credentials.password), false);
    if (status === 429) assert.ok(body.retryAt > Date.now());
    assert.equal((await a.sync.status()).signedIn, false);
  }
});

test("a lost successful commit response is replayed exactly after restart", async t => {
  const { a, b, dav, connect } = await setup(t); await connect();
  const page = await a.create({ body: "original operation" }); dav.flags.dropHeadResponse = true;
  await assert.rejects(a.sync.run(), /Cannot reach WebDAV/);
  const pending = (await a.syncStore.readState())!.pending; assert.ok(pending);
  await a.update(page.id, { body: "newer local input" }, (await a.get(page.id)).revision);
  await createVault(a.vaultPath).sync.run(); await b.sync.run(); assert.equal((await b.get(page.id)).body, "newer local input");
  const head = JSON.parse(dav.files.get("/dav/Notdown/Test/head.json")!.toString()); assert.equal(head.sequence, 2);
});

test("resuming publication verifies existing objects when WebDAV HEAD reports zero length", async t => {
  const { connection, dav } = await setup(t);
  const config = connection();
  const client = createWebDavClient(config, async () => {}, async (input, init) => {
    if (init?.method === "PUT" && String(input).endsWith("/head.json") && new Headers(init.headers).has("if-match")) {
      return new Response(null, { status: 503 });
    }
    return fetch(input, init);
  });
  await client.createVault(randomUUID(), "Resume");
  const batch = { id: randomUUID(), mutations: [{ item: { kind: "metadata" as const, key: "metadata:extra/note", value: { data: "saved outbox" } }, expectedVersion: 0 }] };
  await assert.rejects(client.remote.push(batch), { status: 503 });
  const headPath = "/dav/Notdown/Test/head.json";
  const headBefore = Buffer.from(dav.files.get(headPath)!);
  const objects = [...dav.files.keys()].filter(file => file.includes("/objects/"));
  assert.equal(objects.length, 2);

  const resumed = createWebDavClient({ ...config, quota: undefined }, async () => {}, async (input, init) => {
    const response = await fetch(input, init);
    if (init?.method !== "HEAD" || !response.ok) return response;
    const headers = new Headers(response.headers);
    headers.set("Content-Length", "0");
    return new Response(null, { status: response.status, headers });
  });
  const objectPath = objects[0];
  const original = dav.files.get(objectPath)!;
  const corrupt = Buffer.from(original);
  corrupt[0] ^= 1;
  dav.files.set(objectPath, corrupt);
  await assert.rejects(resumed.remote.push(batch), /checksum failed/);
  assert.deepEqual(dav.files.get(headPath), headBefore);
  assert.deepEqual(dav.files.get(objectPath), corrupt);

  dav.files.set(objectPath, original);
  const before = dav.requests.length;
  assert.equal((await resumed.remote.push(batch)).accepted, true);
  const requests = dav.requests.slice(before);
  assert.deepEqual(requests.filter(request => request.method === "GET" && request.path.includes("/objects/")).map(request => request.path), objects);
  assert.equal(requests.filter(request => request.method === "PUT" && request.path.includes("/objects/")).length, 0);
});

test("concurrent publication never replaces another device's committed head", async t => {
  const { connection, dav } = await setup(t);
  const left = createWebDavClient(connection(), async () => {}), right = createWebDavClient(connection(), async () => {});
  await left.createVault(randomUUID(), "Concurrent");
  const make = (source: string) => ({ id: randomUUID(), mutations: [{ item: { kind: "metadata" as const, key: "metadata:extra/note", value: { data: source } }, expectedVersion: 0 }] });
  const first = make("one"), second = make("two");
  const results = await Promise.allSettled([left.remote.push(first), right.remote.push(second)]);
  assert.equal(results.filter(result => result.status === "fulfilled" && result.value.accepted).length, 1);
  const failed = results.findIndex(result => result.status !== "fulfilled" || !result.value.accepted);
  const retried = await (failed ? right : left).remote.push(failed ? second : first);
  assert.equal(retried.accepted, false); assert.equal(retried.items.length, 1);
  assert.equal(JSON.parse(dav.files.get("/dav/Notdown/Test/head.json")!.toString()).sequence, 1);
});

test("rate limits persist a cooldown and revoked credentials do not auto-retry", async t => {
  const { a, dav, connect } = await setup(t); await connect();
  dav.flags.throttle = true; await assert.rejects(a.sync.run(), /requested a pause/);
  const retryAt = (await a.sync.status()).retryAt!;
  assert.ok(retryAt > Date.now()); const before = dav.requests.length;
  await assert.rejects(createVault(a.vaultPath).sync.run(), { status: 429, retryAt }); assert.equal(dav.requests.length, before);
  const config = (await a.syncStore.readConnection<WebDavConnection>())!; config.quota!.blockedUntil = undefined; await a.syncStore.writeConnection(config);
  dav.flags.throttle = false; dav.flags.unauthorized = true; await assert.rejects(a.sync.run(), /authentication/);
  assert.equal((await a.sync.status()).needsSignIn, true); const count = dav.requests.length;
  await assert.rejects(createVault(a.vaultPath).sync.run(), /Sign in again/); assert.equal(dav.requests.length, count);
});

test("local request budget survives client recreation and resets after the window", async t => {
  const { connection, dav } = await setup(t); const config = connection(); let time = 100000;
  const options = { now: () => time, requestLimit: 2 };
  await createWebDavClient(config, async () => {}, fetch, options).vaults();
  await createWebDavClient(config, async () => {}, fetch, options).vaults();
  const before = dav.requests.length;
  await assert.rejects(createWebDavClient(config, async () => {}, fetch, options).vaults(), /request budget/); assert.equal(dav.requests.length, before);
  assert.equal(config.quota!.blockedUntil, time + 1800000);
  time += 1800001; await createWebDavClient(config, async () => {}, fetch, options).vaults();
});

test("Nutstore continues past local counts and preserves server cooldowns across restarts", async () => {
  let time = 1_800_000;
  const config: WebDavConnection = { provider: "webdav", enabled: true, url: nutstoreUrl, folder: "Notdown/Test",
    username: davCredentials.email, password: davCredentials.password, quota: { startedAt: time, requests: 239 } };
  let response = new Response(null, { status: 404 }), requests = 0;
  const client = () => createWebDavClient(config, async () => {}, async () => { requests++; return response; }, { now: () => time });
  for (const count of [239, 289, 599]) {
    config.quota!.requests = count;
    await client().vaults();
    assert.equal(webDavRetryAt(config, time), undefined);
    await client().vaults();
  }
  // An older build may already have persisted a wait before upgrading.
  config.quota!.blockedUntil = time + 120_000;
  await assert.rejects(client().vaults(), { retryAt: time + 120_000 });
  assert.equal(requests, 6);
  time += 120_001;
  for (const [status, headers, seconds] of [[429, { "Retry-After": "120" }, 120], [503, {}, 1800],
    [403, { "Retry-After": "90000" }, 90000]] as const) {
    response = new Response(null, { status, headers: headers as Record<string, string> });
    await assert.rejects(client().vaults(), { status, retryAt: time + seconds * 1000 });
    assert.equal(config.needsSignIn, undefined);
    const before: number = requests;
    assert.equal(webDavRetryAt(config, time), time + seconds * 1000);
    await assert.rejects(client().vaults(), { retryAt: time + seconds * 1000 });
    assert.equal(requests, before);
    time += seconds * 1000 + 1;
  }
});

test("an exhausted WebDAV budget exposes its deadline after restart and preserves completed progress", async t => {
  const { a, dav, connect } = await setup(t); await connect();
  await a.create({ title: "Already synced", body: "saved before the request window filled" });
  await a.sync.run();
  const progress = (await a.sync.status()).progress;
  assert.ok(progress!.uploaded > 0);
  const config = (await a.syncStore.readConnection<WebDavConnection>())!;
  const startedAt = Date.now();
  // Older connections persist the exhausted count without a separate deadline.
  config.quota = { startedAt, requests: 240 };
  await a.syncStore.writeConnection(config);
  const before = dav.requests.length;
  const waiting = await a.sync.status();
  assert.equal(waiting.retryAt, startedAt + 1800000);
  assert.equal(waiting.nextSyncAt, waiting.retryAt);
  await assert.rejects(a.sync.run(), /waiting for its request limit/);
  assert.deepEqual((await a.sync.status()).progress, progress);
  assert.equal(dav.requests.length, before);
  const restarted = createSyncService(a.syncStore, a.vaultPath + "/restarted-budget");
  assert.equal((await restarted.status()).retryAt, waiting.retryAt);
  const polled = await restarted.handle("progress", "GET") as { retryAt: number };
  assert.equal(polled.retryAt, waiting.retryAt);
  await a.create({ title: "Queued locally", body: "upload after the window resets" });
  config.quota = { startedAt: Date.now() - 1800001, requests: 240 };
  await a.syncStore.writeConnection(config);
  const result = await restarted.run();
  assert.equal(result.phase, "complete");
  assert.ok(result.uploaded > 0);
  assert.equal((await restarted.status()).retryAt, undefined);
});

test("more than 750 resources use indexed pagination without directory enumeration", async t => {
  const { connection, dav } = await setup(t); const config = connection();
  const client = createWebDavClient(config, async () => {}, fetch, { requestLimit: 10000 });
  await client.createVault(randomUUID(), "Large notebook");
  for (let start = 0; start < 800; start += 100) await client.remote.push({ id: randomUUID(), mutations: Array.from({ length: 100 }, (_, i) => ({
    item: { key: `metadata:extra/item-${start + i}`, kind: "metadata", value: { data: start + i } }, expectedVersion: 0,
  })) });
  let cursor = 0, count = 0;
  for (;;) {
    const page = await client.remote.pull(cursor);
    assert.deepEqual(page.indexProgress, { checked: count, total: 800, attachmentsChecked: 0, attachmentsTotal: 0 });
    cursor = page.cursor; count += page.items.length; if (!page.more) break;
  }
  assert.equal(count, 800); assert.equal(cursor, 800);
  assert.ok(dav.requests.filter(item => item.method === "PROPFIND").length < 10);
});

test("unrelated folders, deleted remote roots and corrupt attachments preserve local content", async t => {
  const { a, b, dav, connect, connection } = await setup(t);
  dav.directories.add("/dav/Existing/"); dav.files.set("/dav/Existing/user.txt", Buffer.from("keep"));
  const other = createWebDavClient({ ...connection(), folder: "Existing" }, async () => {});
  await assert.rejects(other.createVault(randomUUID(), "No overwrite"), /already exists without/);
  assert.equal(dav.files.get("/dav/Existing/user.txt")!.toString(), "keep");
  await connect(); const page = await a.create({ body: "safe local note" }); await a.sync.run(); await b.sync.run();
  const original = Buffer.from([1, 2, 3]), asset = await a.uploadAsset("check.png", "image/png", original.toString("base64")); await a.sync.run();
  const hash = hashBytes(original); dav.files.set(`/dav/Notdown/Test/objects/${hash.slice(0, 2)}/${hash}`, Buffer.from([3, 2, 1]));
  await assert.rejects(b.sync.run(), /checksum/); await assert.rejects(b.readAsset(asset.path));
  dav.files.delete("/dav/Notdown/Test/head.json"); await assert.rejects(b.sync.run(), /404/); assert.equal((await b.get(page.id)).body, "safe local note");
});

test("WebDAV endpoint and folder validation never permits URL escape", () => {
  for (const folder of ["../notes", "/root", "notes//data", "notes/%2e%2e", "notes\\other", "notes/."]) assert.throws(() => webDavAddress("https://dav.jianguoyun.com/dav/", folder));
  assert.throws(() => webDavAddress("https://user:pass@example.com/dav/", "notes"));
  assert.throws(() => webDavAddress("http://example.com/dav/", "notes"));
  assert.equal(webDavAddress("https://dav.jianguoyun.com/dav", "Notdown/中文").url, "https://dav.jianguoyun.com/dav/");
});
