import test from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { prepareNotionImport } from "../../server/notion-import.js";
import { createVault } from "../../server/vault.js";
import { isPageUuid } from "../../src/vault/page-id.js";

const database = "11111111-1111-4111-8111-111111111111";
const source = "22222222-2222-4222-8222-222222222222";
const first = "33333333-3333-4333-8333-333333333333";
const second = "44444444-4444-4444-8444-444444444444";
const missing = "55555555-5555-4555-8555-555555555555";
const view = "66666666-6666-4666-8666-666666666666";
const parent = "77777777-7777-4777-8777-777777777777";
const rich = (value: string) => [{ plain_text: value }];
const schema = { object: "data_source", id: source, title: rich("Tasks"), properties: {
  Name: { id: "title", type: "title", title: {} },
  Progress: { id: "status", type: "status", status: { options: [{ id: "in-progress", name: "In progress", color: "blue" }] } },
  Count: { id: "count", type: "number", number: {} },
  Done: { id: "done", type: "checkbox", checkbox: {} },
  Due: { id: "date", type: "date", date: {} },
  Related: { id: "r%3Ax", type: "relation", relation: { data_source_id: source } },
  Result: { id: "formula", type: "formula", formula: { expression: "prop(Count) + 1" } },
  Future: { id: "future", type: "future_property", future_property: { preserve: 7 } },
} };
function record(id: string) {
  return { object: "page", id, parent: { type: "data_source_id", data_source_id: source }, properties: {
    Name: { id: "title", type: "title", title: rich(id === first ? "First record" : "Second record") },
    Progress: { id: "status", type: "status", status: { id: "in-progress", name: "In progress" } },
    Count: { id: "count", type: "number", number: 0 },
    Done: { id: "done", type: "checkbox", checkbox: false },
    Due: { id: "date", type: "date", date: { start: "2026-09-27", end: "2026-09-28", time_zone: null } },
    Related: { id: "r%3Ax", type: "relation", relation: [{ id: second }], has_more: id === first },
    Result: { id: "formula", type: "formula", formula: { type: "number", number: 1 } },
    Future: { id: "future", type: "future_property", future_property: { keep: true } },
  } };
}
function fixture(calls: { url: string; method: string; body?: any }[] = [], options: { loop?: boolean; viewsUnavailable?: boolean; incomplete?: boolean; views?: Record<string, any>[] } = {}): typeof fetch {
  return async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://api.notion.com");
    const pathname = url.pathname, body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ url: pathname + url.search, method: init!.method!, body });
    assert.equal(init?.method, pathname.endsWith("/query") ? "POST" : "GET");
    if (pathname === `/v1/pages/${database}` || pathname === `/v1/pages/${source}` || pathname === `/v1/databases/${source}`) return Response.json({}, { status: 404 });
    if (pathname === `/v1/databases/${database}`) return Response.json({ object: "database", id: database, title: rich("Project"), data_sources: [{ id: source, name: "Tasks" }], future: { untouched: true } });
    if (pathname === `/v1/data_sources/${source}`) return Response.json(schema);
    if (pathname.endsWith("/query")) return Response.json({ object: "list", results: body.start_cursor ? [record(second)] : [record(first)], has_more: !body.start_cursor || options.loop === true, next_cursor: "next query", ...(options.incomplete ? { request_status: { type: "incomplete" } } : {}) });
    if (pathname === "/v1/views") return options.viewsUnavailable ? Response.json({}, { status: 404 }) : Response.json({ results: options.views?.map(value => ({ id: value.id, object: "view" })) ?? [{ id: view, object: "view" }], has_more: false, next_cursor: null });
    const detail = options.views?.find(value => pathname === `/v1/views/${value.id}`);
    if (detail) return Response.json(detail);
    if (pathname === `/v1/views/${view}`) return Response.json({ id: view, object: "view", type: "board", filter: { unknown: true } });
    if (pathname.includes("/properties/")) {
      assert.ok(pathname.endsWith("/r%3Ax"), "property IDs must be decoded once then URL encoded once");
      return Response.json({ results: [{ type: "relation", relation: { id: url.searchParams.has("start_cursor") ? missing : second } }], has_more: !url.searchParams.has("start_cursor"), next_cursor: "next property" });
    }
    const id = pathname.split("/")[3];
    if (pathname.endsWith("/markdown")) return Response.json({ object: "page_markdown", id, markdown: `Body ${id}\n`, truncated: false, unknown_block_ids: [] });
    if (pathname.startsWith("/v1/pages/")) return Response.json(id === parent ? { object: "page", id, properties: { Name: { type: "title", title: rich("Parent") } } } : record(id));
    if (pathname.endsWith("/children")) return Response.json({ results: id === parent ? [{ id: database, type: "child_database", has_children: false }] : [], has_more: false, next_cursor: null });
    throw new Error(`Unexpected URL ${url}`);
  };
}
const input = { token: "test-token-not-persisted", pageId: database, includeChildren: false };
const wait = async () => {};

test("Place imports preserve null, structured values and unknown keys as typed read-only snapshots", async t => {
  const base = fixture();
  const place = { name: "Library", address: "Main Street", latitude: 0, longitude: 0, future: { retained: true } };
  const plan = await prepareNotionImport(input, { wait, fetch: async (input, init) => {
    const response = await base(input, init), value = await response.json();
    if (value.object === "data_source") value.properties.Place = { id: "place", type: "place", place: {} };
    const add = (record: any) => { if (record.object === "page") record.properties.Place = { id: "place", type: "place", place: record.id === first ? null : place }; };
    add(value); value.results?.forEach(add);
    return Response.json(value, { status: response.status });
  } });
  const source = Object.values(plan.databaseResources!.dataSources)[0];
  const field = source.properties.find(field => field.name === "Place")!;
  assert.equal(field.type, "place"); assert.equal(field.readOnly, true);
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-place-import-"));
  t.after(async () => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); await fs.rm(root, { recursive: true, force: true }); });
  const vault = createVault(root); await vault.importBatch(plan);
  const snapshot = await createVault(root).databases.get(Object.keys(plan.databaseResources!.databases)[0]);
  assert.equal(snapshot.pages.find(page => page.title === "First record")!.properties[field.key], null);
  const page = snapshot.pages.find(page => page.title === "Second record")!;
  assert.deepEqual(page.properties[field.key], place);
  await assert.rejects(vault.databases.updateCell(source.id, page.id, { propertyId: field.id, value: null, baseRevision: page.revision, schemaRevision: snapshot.dataSources[0].revision }), /read-only/);
  assert.ok((await vault.importBatch(plan)).alreadyImported);
});

test("default view names survive the complete import and reload; explicit names and source definitions are preserved", async t => {
  const views = [
    { id: view, type: "table", name: "Untitled" },
    { id: "88888888-8888-4888-8888-888888888888", type: "calendar", name: "" },
    { id: "99999999-9999-4999-8999-999999999999", type: "timeline", name: "" },
    { id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", type: "table", name: "Untitled" },
    { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", type: "calendar", name: "Deadlines" },
  ].map(value => ({ ...value, object: "view", parent: { type: "database_id", database_id: database }, data_source_id: source, configuration: { date_property_id: "date" }, future: { keep: true } }));
  const fetch = fixture([], { views });
  let reads = 0;
  const readViewNames = async (parent: string, ids: readonly string[]) => {
    reads++; assert.equal(parent, database); assert.deepEqual(ids, [view, views[3].id]);
    return { views: ids.map(id => ({ id, type: "table", parentId: database, name: id === view ? null : "Untitled", version: 3 })) };
  };
  const plan = await prepareNotionImport({ ...input, useDesktopCache: true }, { fetch, wait, readViewNames });
  assert.equal(reads, 1);
  assert.deepEqual(Object.values(plan.databaseResources!.views).map(view => view.name), ["Table", "Calendar", "Timeline", "Untitled", "Deadlines"]);
  assert.deepEqual(Object.values(plan.databaseResources!.views).map(view => view.notion), views);
  assert.deepEqual(Object.values(plan.databaseResources!.databases)[0].notionViews, views);
  const evidence = plan.originals.filter(file => file.path.startsWith("view-name-recovery/"));
  assert.equal(evidence.length, 1);
  assert.equal(JSON.parse(evidence[0].data.toString()).cached.name, null);
  assert.ok(plan.warnings.some(message => message.includes("no edit timestamps")));
  const changedCache = await prepareNotionImport({ ...input, useDesktopCache: true }, { fetch, wait, readViewNames: async () => ({ views: [{ id: view, type: "table", parentId: database, name: null, version: 4 }] }) });
  assert.notEqual(changedCache.id, plan.id, "the adopted cache snapshot participates in import identity");
  const directSource = await prepareNotionImport({ ...input, pageId: source, useDesktopCache: true }, { fetch, wait, readViewNames });
  assert.equal(Object.values(directSource.databaseResources!.views)[0].name, "Table");
  const apiOnly = await prepareNotionImport({ ...input, useDesktopCache: false }, { fetch, wait, readViewNames });
  assert.equal(reads, 2, "opting out must not read the desktop cache");
  assert.deepEqual(Object.values(apiOnly.databaseResources!.views).map(view => view.name), ["Untitled", "Calendar", "Timeline", "Untitled", "Deadlines"]);
  const unavailable = await prepareNotionImport({ ...input, useDesktopCache: true }, { fetch, wait, readViewNames: async () => { throw new Error("private path"); } });
  assert.equal(Object.values(unavailable.databaseResources!.views)[0].name, "Untitled");
  assert.ok(!JSON.stringify(unavailable).includes("private path"));
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-view-import-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const vault = createVault(root); await vault.importBatch(plan);
  const dbId = Object.keys(plan.databaseResources!.databases)[0];
  const imported = await vault.databases.get(dbId);
  const renamed = await vault.databases.updateView(imported.views[0].id, { name: "My tasks" }, imported.views[0].revision);
  assert.equal(renamed.name, "My tasks");
  const reloaded = await createVault(root).databases.get(dbId);
  assert.deepEqual(reloaded.views.map(view => view.name), ["My tasks", "Calendar", "Timeline", "Untitled", "Deadlines"]);
  assert.deepEqual(reloaded.views.map(view => view.notion), views);
  assert.equal(reloaded.pages.length, 2);
  await vault.importBatch(plan);
  assert.equal((await vault.databases.get(dbId)).views[0].name, "My tasks");
});

test("database discovery reports titles and query pagination before any page body is read", async () => {
  const progress: import("../../src/shared/import-progress.js").ImportProgress[] = [];
  await prepareNotionImport(input, { fetch: fixture(), wait, onProgress: value => progress.push(value) });
  assert.ok(progress.some(value => value.completed === 0 && value.currentTitle === "Project" && value.step?.includes("Reading data source schema")));
  assert.ok(progress.some(value => value.completed === 0 && value.currentTitle === "Project" && value.step?.includes("Querying database records (page 1)")));
  assert.ok(progress.some(value => value.completed === 0 && value.step?.includes("Querying database records (page 2)")));
  assert.ok(progress.some(value => value.step?.includes("Reading complete page properties (page 2)")));
  assert.ok(!JSON.stringify(progress).includes("next query"));
});

test("database Files download into local assets while preserving source URLs and archived JSON", async t => {
  const base = fixture(), remote = "https://files.example.test/report.pdf";
  const plan = await prepareNotionImport(input, { wait, readAsset: async () => ({ data: Buffer.from("%PDF fixture"), contentType: "application/pdf" }), fetch: async (input, init) => {
    const response = await base(input, init), value = await response.json();
    if (value.object === "data_source") value.properties.Files = { id: "files", type: "files", files: {} };
    const add = (record: any) => { if (record.object === "page") record.properties.Files = { id: "files", type: "files", files: [{ name: "Report", type: "external", external: { url: remote } }] }; };
    add(value); value.results?.forEach(add);
    return Response.json(value, { status: response.status });
  }});
  assert.equal(plan.assets.length, 1);
  assert.equal(plan.assets[0].name, "Report");
  const field = Object.values(plan.databaseResources!.dataSources)[0].properties.find(field => field.name === "Files")!;
  const record = plan.pages.find(page => page.metadata.dataSourceId)!;
  const files = (record.metadata.properties as any)[field.key];
  assert.equal(files[0].notionSourceUrl, remote); assert.ok(files[0].external.url.startsWith("assets/"));
  assert.ok(plan.originals.some(file => file.data.toString().includes(remote) && !file.data.toString().includes("notionSourceUrl")));
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-db-assets-"));
  t.after(async () => { assert.equal(path.dirname(temp), path.resolve(os.tmpdir())); assert.ok(path.basename(temp).startsWith("notdown-db-assets-")); await fs.rm(temp, { recursive: true, force: true }); });
  const vault = createVault(temp); await vault.importBatch(plan);
  const asset = (await vault.listAssets()).assets[0];
  assert.equal(asset.originalName, "Report"); assert.equal(asset.contentType, "application/pdf");
  assert.ok(asset.references.some(ref => ref.pageId === record.id && ref.locations.includes(`Property: ${field.key}`)));
});

test("database import reads paginated records and properties, retains source definitions and maps relations", async t => {
  const calls: { url: string; method: string; body?: any }[] = [];
  const plan = await prepareNotionImport(input, { fetch: fixture(calls), wait });
  assert.equal(plan.pages.length, 3);
  const resources = plan.databaseResources!;
  const ds = Object.values(resources.dataSources)[0];
  const db = Object.values(resources.databases)[0];
  const fields = Object.fromEntries(ds.properties.map(field => [field.name, field]));
  const a = plan.pages.find(page => page.metadata.title === "First record")!;
  const b = plan.pages.find(page => page.metadata.title === "Second record")!;
  const props = a.metadata.properties as any;
  assert.equal(plan.pages[0].metadata.databaseId, db.id);
  assert.equal(a.metadata.dataSourceId, ds.id);
  assert.equal(a.metadata.parent, plan.pages[0].id);
  assert.deepEqual(Object.values(resources.views)[0].rowOrder, [a.id, b.id]);
  assert.equal(a.source, `Body ${first}\n`);
  assert.equal(fields.Name.key, "title");
  for (const field of ds.properties.filter(field => field.type !== "title")) {
    assert.ok(isPageUuid(field.id));
    assert.equal(field.key, field.id, "imported property keys use the field UUID without a source prefix");
  }
  assert.equal(props[fields.Count.key], 0);
  assert.equal(props[fields.Done.key], false);
  assert.equal(props[fields.Progress.key], "in-progress");
  assert.deepEqual(props[fields.Related.key], [{ notionPageId: second, pageId: b.id }, { notionPageId: missing, unresolved: true, url: `https://www.notion.so/${missing.replace(/-/g, "")}` }]);
  assert.equal(fields.Result.readOnly, true);
  assert.equal(props[fields.Result.key].snapshot, true);
  assert.equal(props[fields.Future.key].future_property.keep, true);
  assert.deepEqual((db.notion as any).future, { untouched: true });
  assert.equal((db.notionViews as any)[0].type, "board");
  assert.ok(plan.warnings.some(value => value.includes("Local tables show all records")));
  assert.ok(calls.some(call => call.body?.start_cursor === "next query"));
  assert.ok(!JSON.stringify(plan).includes(input.token));
  assert.ok(plan.originals.some(file => file.data.includes(Buffer.from('"future_property"'))));

  const root = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-notion-database-"));
  t.after(async () => { assert.equal(path.dirname(root), path.resolve(os.tmpdir())); await fs.rm(root, { recursive: true, force: true }); });
  const vault = createVault(root);
  const committed = await vault.importBatch(plan);
  const snapshot = await vault.databases.get(db.id);
  assert.equal(snapshot.pages.length, 2);
  assert.deepEqual(snapshot.views[0].rowOrder, [a.id, b.id]);
  assert.ok(snapshot.database.revision);
  assert.equal((await vault.get(a.id)).body, a.source);
  const changed = await vault.databases.updateCell(ds.id, a.id, { propertyId: fields.Count.id, value: 8, baseRevision: (await vault.get(a.id)).revision, schemaRevision: snapshot.dataSources[0].revision });
  assert.equal(changed.properties[fields.Count.key], 8);
  assert.equal((await vault.importBatch(plan)).alreadyImported, true);
  assert.equal((await vault.get(a.id)).properties[fields.Count.key], 8);
  assert.equal(committed.pageIds.length, 3);
});

test("direct data source and descendant database imports share the same editable model", async () => {
  for (const pageId of [source, parent]) {
    const plan = await prepareNotionImport({ ...input, pageId, includeChildren: true }, { fetch: fixture([], { viewsUnavailable: true }), wait });
    assert.equal(Object.keys(plan.databaseResources!.dataSources).length, 1);
    assert.equal(plan.pages.length, pageId === parent ? 4 : 3);
    assert.ok(plan.warnings.some(value => value.includes("views are unavailable")));
    const host = plan.pages.find(page => page.metadata.databaseId)!;
    const recordIndex = plan.pages.findIndex(page => page.metadata.dataSourceId);
    assert.ok(plan.pages.indexOf(host) < recordIndex, "host is committed before its records");
  }
});

test("database queries never prepare a silently truncated or nonadvancing snapshot", async () => {
  for (const options of [{ loop: true }, { incomplete: true }]) {
    await assert.rejects(prepareNotionImport(input, { fetch: fixture([], options), wait }), /pagination did not advance|incomplete database query/);
  }
});

test("paginated title values and renamed record properties retain their stable field binding", async () => {
  const base = fixture();
  const plan = await prepareNotionImport(input, { wait, fetch: async (input, init) => {
    const url = new URL(String(input));
    if (url.pathname === `/v1/pages/${first}/properties/title`) return Response.json({
      results: [{ type: "title", title: { plain_text: url.searchParams.has("start_cursor") ? "complete" : "Fully " } }],
      has_more: !url.searchParams.has("start_cursor"), next_cursor: "next title",
    });
    const response = await base(input, init), json = await response.json();
    for (const page of json.results ?? []) if (page.object === "page" && page.id === first) {
      page.properties.Name.title = Array.from({ length: 25 }, () => ({ plain_text: "Truncated" }));
      page.properties.RenamedCount = page.properties.Count;
      delete page.properties.Count;
    }
    return Response.json(json, { status: response.status });
  } });
  const page = plan.pages.find(page => (page.metadata.notionImport as any).pageId === first)!;
  const field = Object.values(plan.databaseResources!.dataSources)[0].properties.find(field => field.name === "Count")!;
  assert.equal(page.metadata.title, "Fully complete");
  assert.equal((page.metadata.properties as any)[field.key], 0);
  assert.ok(plan.originals.some(file => file.data.includes(Buffer.from('"next title"'))));
});
