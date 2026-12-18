import { test, expect, _electron as electron, type Page, type ElectronApplication } from "@playwright/test";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { parse } from "yaml";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { clipboardPickle } from "../unit/notion-copied-blocks-fixture.js";
import { privateRoot } from "../unit/notion-private-blocks-fixture.js";
import { pdf } from "./pdf-fixture";

async function readNotes(vaultPath: string) {
  const files = await fs.readdir(path.join(vaultPath, "pages"));
  const index = JSON.parse(await fs.readFile(path.join(vaultPath, "metadata.json"), "utf8").catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return '{"pages":{}}'; throw error; }));
  return Promise.all(files.filter(name => name.endsWith(".md")).map(async name => {
    const source = await fs.readFile(path.join(vaultPath, "pages", name), "utf8");
    const defaults = Object.values(index.pages).find((entry: any) => entry.file === name) as Record<string, unknown> | undefined;
    const match = /^---\n([\s\S]*?)\n---\n/.exec(source);
    return { ...defaults, ...(match ? parse(match[1]) : {}), body: match ? source.slice(match[0].length) : source };
  }));
}

test("desktop bookmarks follow the system session proxy and changes without restarting the vault", async () => {
  const requests: string[] = [];
  const proxy = createServer((req, res) => {
    requests.push(req.url!);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end("<title>Desktop proxy bookmark</title>");
  });
  await new Promise<void>(resolve => proxy.listen(0, "127.0.0.1", resolve));
  const address = proxy.address();
  if (!address || typeof address === "string") throw new Error("Proxy did not start");
  try {
    const vaultPath = path.join(root, "Proxy bookmarks"); await fs.mkdir(vaultPath);
    const page = await chooseFolder(vaultPath, "create");
    await desktop.evaluate(async ({ session }, port) => {
      await session.defaultSession.setProxy({ proxyRules: `127.0.0.1:${port}` });
    }, address.port);
    const resolve = (url: string) => page.evaluate(async target => {
      const response = await fetch("/api/bookmarks/resolve", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: target }) });
      return { status: response.status, body: await response.json() };
    }, url);
    expect(await resolve("http://93.184.216.34/desktop-bookmark")).toMatchObject({ status: 200, body: { title: "Desktop proxy bookmark" } });
    expect(requests).toEqual(["http://93.184.216.34/desktop-bookmark"]);
    await desktop.evaluate(async ({ session }) => { await session.defaultSession.setProxy({ proxyRules: "127.0.0.1:1" }); });
    expect((await resolve("http://93.184.216.34/desktop-bookmark")).status).toBe(502);
    await desktop.evaluate(async ({ session }) => { await session.defaultSession.setProxy({ mode: "direct" }); });
    expect((await resolve("http://127.0.0.1/private")).status).toBe(502);
    expect(requests).toHaveLength(1);
  } finally { proxy.closeAllConnections(); await new Promise<void>(resolve => proxy.close(() => resolve())); }
});

test("managed vaults use sibling named folders and remain separate", async () => {
  const welcome = await desktop.firstWindow();
  await expect(welcome.locator('[data-vault-create] input[name="path"]')).toHaveValue("");
  await welcome.locator('[data-vault-create] input[name="path"]').fill(path.join(root, "profile", "vault-data"));
  await welcome.locator('[data-vault-create] input[name="name"]').fill("Work");
  const firstPromise = desktop.waitForEvent("window"); await welcome.locator("[data-vault-create] button[type=submit]").click();
  const first = await firstPromise; await expect(first.locator(".sidebar")).toBeVisible();
  const managedRoot = path.join(root, "profile", "vault-data");
  expect(await fs.readdir(path.join(managedRoot, "Work", "pages"))).toEqual([]);
  const launcherPromise = desktop.waitForEvent("window"); await first.locator('.workspace-switch[data-action="vaults"]').click();
  const launcher = await launcherPromise; await expect(launcher.locator(".vault-manager-list")).toContainText("Work");
  await launcher.locator('[data-vault-create] input[name="name"]').fill("Personal");
  await launcher.screenshot({ path: ".run/logs/vault-unified-desktop.png" });
  const secondPromise = desktop.waitForEvent("window"); await launcher.locator("[data-vault-create] button[type=submit]").click();
  const second = await secondPromise; await expect(second.locator(".sidebar")).toBeVisible();
  expect(await fs.readdir(managedRoot)).toEqual(expect.arrayContaining(["Work", "Personal"]));
  expect(new URL(first.url()).origin).not.toBe(new URL(second.url()).origin);
});

test("desktop settings has grouped navigation and the Markdown display preferences", async () => {
  const vaultPath = path.join(root, "Settings"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  await page.getByRole("button", { name: "Workspace settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace settings", exact: true });
  const nav = dialog.getByRole("navigation", { name: "Settings sections" });
  await expect(nav.getByRole("button")).toHaveCount(6);
  await nav.getByRole("button", { name: "Editing", exact: true }).click();
  await expect(dialog.getByRole("checkbox", { name: "Show dialect selector", exact: true })).not.toBeChecked();
  await expect(dialog.getByRole("button", { name: "Done", exact: true })).toBeInViewport();
  await page.screenshot({ path: ".run/logs/settings-desktop-packaged.png" });
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog).toHaveCount(0);
});

test("desktop pairs a vault with an external stdio client and revokes the connection", async () => {
  const folder = path.join(root, "Agent pairing");
  await fs.mkdir(folder);
  const page = await chooseFolder(folder, "create");
  await page.getByRole("button", { name: "Workspace settings", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Workspace settings", exact: true });
  await dialog.getByRole("button", { name: "Connections", exact: true }).click();
  const access = dialog.getByRole("combobox", { name: "Assistant access" });
  await expect(access).toHaveValue("off");
  await expect(dialog.getByRole("button", { name: "Copy MCP configuration" })).toBeDisabled();
  await access.selectOption("read");
  await expect(access).toHaveValue("read");
  // Capture the exact configuration written by the UI without replacing the user's clipboard.
  await desktop.evaluate(({ clipboard }) => { clipboard.writeText = value => { (globalThis as any).testAgentConfig = value; }; });
  await dialog.getByRole("button", { name: "Copy MCP configuration" }).click();
  await expect(dialog.getByText("Configuration copied", { exact: true })).toBeVisible();
  const settings = await desktop.evaluate(() => JSON.parse((globalThis as any).testAgentConfig));
  const entry = Object.values(settings.mcpServers)[0] as { command: string; args: string[]; env: Record<string, string> };
  const client = new Client({ name: "desktop-acceptance", version: "1" });
  try {
    await client.connect(new StdioClientTransport({ ...entry, stderr: "pipe" }));
    const call = async (name: string, args = {}) => (await client.callTool({ name, arguments: args })).structuredContent as Record<string, any>;
    expect((await call("list_vaults")).vaults).toMatchObject([{ name: "Agent pairing", access: "read", online: true }]);
    expect((await call("create_page", { title: "Denied" })).status).toBe(403);
    await access.selectOption("write"); await expect(access).toHaveValue("write");
    const created = (await call("create_page", { title: "Desktop MCP", body: "# Topic\nOriginal" })).page;
    expect((await call("search_pages", { query: "Original" })).pages[0].id).toBe(created.id);
    const outline = await call("read_page", { id: created.id, view: "outline" });
    const patched = await call("patch_page", { id: created.id, baseRevision: outline.page.revision, section: outline.sections[1].selector,
      operation: "append", markdown: "From the agent" });
    expect(patched.revision).toBeTruthy();
    const response = await page.evaluate(async id => (await fetch("/api/pages/" + id)).json(), created.id);
    expect(response.body).toBe("# Topic\nOriginal\nFrom the agent");
    await access.selectOption("off"); await expect(access).toHaveValue("off");
    expect((await call("list_vaults")).vaults).toEqual([]);
    expect((await call("read_page", { id: created.id })).status).toBe(403);
  } finally { await client.close(); }
});

test("packaged databases own JSON files, link shared sources, and keep Wiki Home as Markdown", async () => {
  const vaultPath = path.join(root, "Database files"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const post = (url: string, body: unknown) => page.evaluate(async ({ url, body }) => {
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(await response.text());
    return response.json();
  }, { url, body });
  const owner = await post("/api/databases", { title: "Packaged owner" });
  const linked = await post("/api/databases", { title: "Packaged links" });
  const source = owner.dataSources[0];
  const record = await post(`/api/data-sources/${source.id}/records`, { title: "Shared packaged record", baseRevision: source.revision });
  await post(`/api/databases/${linked.database.id}/data-sources/link`, { baseRevision: linked.database.revision, dataSourceId: source.id, sourceRevision: source.revision });
  const read = async (id: string) => JSON.parse(await fs.readFile(path.join(vaultPath, "databases", id + ".json"), "utf8"));
  expect((await read(owner.database.id)).dataSources[0].pageIds).toEqual([record.id]);
  const target = await read(linked.database.id);
  expect(target.dataSources).toHaveLength(1);
  expect(target.views[1].dataSource).toEqual({ databaseId: owner.database.id, dataSourceId: source.id });
  expect(await fs.readdir(path.join(vaultPath, "pages"))).toEqual([record.id + ".md"]);
  const origin = new URL(page.url()).origin;
  await page.goto(`${origin}/#database/${linked.database.id}`);
  await page.getByRole("tab", { name: "Packaged owner", exact: true }).click();
  await expect(page.locator(".database-source-title .database-linked-icon")).toBeVisible();
  const wiki = await post("/api/databases", { title: "Packaged wiki", kind: "wiki" });
  expect((await read(wiki.database.id)).homePageId).toBe(wiki.hostPage.id);
  await page.goto(`${origin}/#page/${wiki.hostPage.id}`);
  await expect(page.getByRole("button", { name: "Wiki view: Home", exact: true })).toBeVisible();
  await page.locator(".pm-document").fill("Real packaged Wiki Home");
  await page.locator(".wiki-view-trigger").click();
  await page.getByRole("menuitemradio", { name: "All pages", exact: true }).click();
  await expect(page.locator(".wiki-view-trigger")).toHaveText("All pages");
  expect(await fs.readFile(path.join(vaultPath, "pages", wiki.hostPage.id + ".md"), "utf8")).toBe("Real packaged Wiki Home");
  const metadata = JSON.parse(await fs.readFile(path.join(vaultPath, "metadata.json"), "utf8"));
  expect(metadata.pages[owner.database.id]).toBeUndefined(); expect(metadata.pages[record.id].dataSourceId).toBeUndefined();
  const parent = await post("/api/pages", { title: "Packaged inline parent", syntax: { version: 1, variant: "notdown", extensions: {} }, body: "Parent source remains" });
  const embedded = await post("/api/databases", { title: "Packaged linked-only", parent: parent.id, parentRevision: parent.revision, dataSourceId: source.id, sourceRevision: source.revision });
  const file = path.join(vaultPath, "databases", embedded.database.id + ".json"), original = await fs.readFile(file, "utf8");
  expect(JSON.parse(original).dataSources).toEqual([]);
  await post(`/api/databases/${embedded.database.id}/display`, { inline: true, baseRevision: embedded.database.revision, parentRevision: parent.revision });
  await page.goto(`${origin}/#page/${parent.id}`);
  const inline = page.getByRole("region", { name: "Inline database", exact: true });
  await expect(inline.getByRole("button", { name: "Open Shared packaged record", exact: true })).toBeVisible();
  await expect(inline.locator(".database-linked-heading")).toBeVisible();
  await inline.getByLabel("Database block options", { exact: true }).click();
  await inline.getByRole("button", { name: "Turn into page", exact: true }).click();
  await page.getByRole("region", { name: "Database reference", exact: true }).locator(".pm-database-reference").click();
  await page.locator("#breadcrumb").getByRole("link", { name: "Packaged inline parent", exact: true }).click();
  await expect(page.locator("#page-title")).toHaveValue("Packaged inline parent");
  expect(await fs.readFile(file, "utf8")).toBe(original);
  await page.goto(`${origin}/#database/${linked.database.id}`);
  const selected = page.locator('[data-db-tab][aria-selected="true"]');
  await selected.click();
  await expect(page.getByRole("dialog", { name: "View options", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Duplicate view", exact: true }).click();
  await expect(page.locator("[data-db-tab]")).toHaveCount(3);
  await page.getByRole("button", { name: "View settings", exact: true }).click();
  await page.getByRole("button", { name: "Manage data sources", exact: true }).click();
  const manager = page.getByRole("dialog", { name: "Manage data sources", exact: true });
  await expect(manager.locator(".database-source-menu-item")).toHaveCount(2);
  await expect(manager).toHaveCSS("box-shadow", "none");
  await expect(page.getByLabel("Database options", { exact: true })).toHaveCount(0);
  const ownerNow = await page.evaluate(async id => (await fetch(`/api/databases/${id}`)).json(), owner.database.id);
  const trashed = await post(`/api/data-sources/${source.id}/trash`, { baseRevision: ownerNow.dataSources[0].revision, databaseRevision: ownerNow.database.revision, trashed: true });
  expect(trashed.pages).toHaveLength(0);
  const restored = await post(`/api/data-sources/${source.id}/trash`, { baseRevision: trashed.dataSources[0].revision, databaseRevision: trashed.database.revision, trashed: false });
  expect(restored.pages.map((item: any) => item.id)).toEqual([record.id]);
});

test("packaged completed import snapshots remain committable after two days of review", async () => {
  const vaultPath = path.join(root, "Long import review"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const preview = await page.evaluate(async () => {
    const response = await fetch("/api/import/preview", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Reviewed snapshot", dialect: "gfm", files: [{ path: "note.md", data: btoa("Reviewed original bytes") }] }) });
    return response.json();
  });
  // Only this isolated Electron process uses an advanced clock; the host clock
  // and user's installed app are unchanged. afterEach terminates the process.
  await desktop.evaluate(() => {
    const originalNow = Date.now;
    Date.now = () => originalNow() + 48 * 60 * 60_000;
  });
  const result = await page.evaluate(async id => {
    const response = await fetch("/api/import/commit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    return { status: response.status, body: await response.json() };
  }, preview.id);
  expect(result.status).toBe(200);
  expect(result.body.pageIds.length).toBeGreaterThan(0);
  expect((await readNotes(vaultPath)).some(note => note.body === "Reviewed original bytes")).toBe(true);
});

test("Notion token is encrypted outside the vault and autofills after a desktop restart", async () => {
  const vaultPath = path.join(root, "Notion token"); await fs.mkdir(vaultPath);
  let page = await chooseFolder(vaultPath, "create");
  const openImport = async () => {
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Import from Notion API", exact: true }).click();
  };
  await openImport();
  await expect(page.getByRole("checkbox", { name: "Import automatically after reading", exact: true })).not.toBeChecked();
  await page.getByRole("checkbox", { name: "Import automatically after reading", exact: true }).check();
  await page.getByText("Large import options", { exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Snapshot budget", exact: true })).toHaveValue("256");
  await page.getByRole("combobox", { name: "Snapshot budget", exact: true }).selectOption("512");
  await expect(page.getByRole("combobox", { name: "Snapshot budget", exact: true })).toHaveValue("512");
  await expect(page.locator(".notion-import-dialog")).toContainText("no fixed total page or request count limit");
  const token = "desktop-notion-test-key";
  await page.getByLabel("Integration token", { exact: true }).fill(token);
  const filename = path.join(root, "profile", "notion-import-token.bin");
  await expect.poll(() => fs.readFile(filename).then(value => value.length).catch(() => 0)).toBeGreaterThan(0);
  const encrypted = await fs.readFile(filename);
  expect(encrypted.includes(Buffer.from(token))).toBe(false);
  expect(await desktop.evaluate(({ safeStorage }, bytes) => safeStorage.decryptString(Buffer.from(bytes)), [...encrypted])).toBe(token);
  expect(await fs.readdir(vaultPath)).not.toContain("notion-import-token.bin");
  await page.screenshot({ path: ".run/logs/notion-token-desktop.png" });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  const closed = desktop.waitForEvent("close");
  await desktop.evaluate(({ app }) => app.exit(0)); await closed;
  desktop = await electron.launch({ executablePath: process.env.NOTDOWN_PACKAGED_EXE, args: [...launchArgs, `--vault=${vaultPath}`], env: launchEnv });
  page = await desktop.firstWindow();
  await expect(page.locator(".sidebar")).toBeVisible();
  await openImport();
  await expect(page.getByLabel("Integration token", { exact: true })).toHaveValue(token);
  await expect(page.getByRole("checkbox", { name: "Import automatically after reading", exact: true })).not.toBeChecked();
  await page.getByLabel("Integration token", { exact: true }).clear();
  await expect.poll(() => fs.access(filename).then(() => true, () => false)).toBe(false);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await openImport();
  await expect(page.getByLabel("Integration token", { exact: true })).toHaveValue("");
});

test("copied Notion blocks cross the restricted desktop bridge only on an explicit read", async () => {
  const vaultPath = path.join(root, "Copied Notion buttons"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  // Replace only this test-owned process's clipboard method; never change the OS clipboard.
  await desktop.evaluate(({ clipboard }, bytes) => {
    let reads = 0;
    Object.defineProperty(globalThis, "notdownClipboardReadCount", { get: () => reads });
    clipboard.read = (async () => { reads++; return [{ types: ['electron application/osclipboard;format="Chromium Web Custom MIME Data Format"'], getType: async () => new Blob([new Uint8Array(bytes)]) }]; }) as typeof clipboard.read;
  }, [...clipboardPickle()]);
  const open = async () => {
    await page.getByRole("button", { name: "Import", exact: true }).click();
    await page.getByRole("button", { name: "Import from Notion API", exact: true }).click();
  };
  await open();
  expect(await desktop.evaluate(() => (globalThis as any).notdownClipboardReadCount)).toBe(0);
  await page.getByRole("button", { name: "Read copied Notion blocks", exact: true }).click();
  await expect(page.locator("#notion-copied-status")).toContainText("snapshot loaded");
  await expect(page.getByLabel("Page URL or ID", { exact: true })).toHaveValue(privateRoot);
  expect(await desktop.evaluate(() => (globalThis as any).notdownClipboardReadCount)).toBe(1);
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await open();
  await expect(page.getByRole("button", { name: "Clear copied blocks", exact: true })).toBeHidden();
  await expect(page.locator("#notion-copied-status")).toBeEmpty();
  expect(await readNotes(vaultPath)).toHaveLength(0);
});

let root: string;
let desktop: ElectronApplication;
let launchArgs: string[];
let launchEnv: NodeJS.ProcessEnv;

async function trayAction(action: "open" | "click" | "quit") {
  await desktop.evaluate(async ({ app }, action) => {
    const require = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { desktopLifecycle } = require("./desktop-dist/main.mjs");
    if (action === "click") desktopLifecycle.tray.emit("click");
    else desktopLifecycle.menu.getMenuItemById(action).click();
  }, action);
}

async function launchAgain(...args: string[]) {
  const executable = await desktop.evaluate(() => process.execPath);
  const child = spawn(executable, [...launchArgs, ...args], { env: launchEnv, windowsHide: true, stdio: "ignore" });
  const code = await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
  expect(code).toBe(0);
}
test.beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-desktop-test-"));
  const env = { ...process.env, NOTDOWN_DESKTOP_PROFILE: path.join(root, "profile"), NOTDOWN_DATA_PATH: path.join(root, "profile", "vault-data"), NOTDOWN_DESKTOP_HEADLESS: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.VAULT_PATH;
  const packaged = process.env.NOTDOWN_PACKAGED_EXE;
  launchArgs = packaged ? [`--user-data-dir=${path.join(root, "profile")}`] : [path.resolve(".")]; launchEnv = env;
  desktop = await electron.launch({ executablePath: packaged, args: launchArgs, env });
  expect(await desktop.evaluate(({ app }) => app.getPath("userData"))).toBe(path.join(root, "profile"));
});
test("integrated title bar keeps native controls and desktop tab shortcuts save before switching", async () => {
  const vaultPath = path.join(root, "Tabs"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const chrome = await desktop.evaluate(({ BrowserWindow, Menu }, origin) => {
    const window = BrowserWindow.getAllWindows().find(window => window.webContents.getURL().startsWith(origin))!;
    return { menu: Menu.getApplicationMenu() === null, menuVisible: window.isMenuBarVisible(), bounds: window.getBounds(), content: window.getContentBounds() };
  }, new URL(page.url()).origin);
  expect(chrome.menu).toBe(true); expect(chrome.menuVisible).toBe(false);
  expect(chrome.bounds.height - chrome.content.height).toBeLessThan(25);
  await expect(page.locator(".sidebar-pages")).toHaveCount(0);
  await expect(page.locator("#sidebar")).toHaveCSS("overflow-y", "auto");
  await expect(page.locator('.sidebar-bottom > [data-action="import"]')).toBeInViewport();
  await expect(page.locator('.sidebar-bottom > [data-action="trash"]')).toBeInViewport();
  await expect(page.locator(".workspace-switch strong")).toHaveText("Tabs");
  await expect(page.locator(".workspace-switch img")).toHaveCount(0);
  await page.getByRole("button", { name: "Notdown menu", exact: true }).click();
  await expect(page.getByRole("menu", { name: "Notdown menu", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator('#sidebar .section-label [data-action="new"]').click();
  await page.locator("#page-title").fill("Desktop first tab");
  await page.locator("#editor .pm-document").fill("First tab body");
  await page.keyboard.press("Control+t");
  await expect(page.locator('#workspace-tabs [role="tab"]')).toHaveCount(2);
  await page.locator('#sidebar .section-label [data-action="new"]').click();
  await page.locator("#page-title").fill("Desktop second tab");
  await page.locator("#editor .pm-document").fill("Pending second tab text");
  await page.keyboard.press("Control+1");
  await expect(page.locator("#page-title")).toHaveValue("Desktop first tab");
  expect((await readNotes(vaultPath)).some(note => note.body.includes("Pending second tab text"))).toBe(true);
  await page.keyboard.press("Control+w");
  await expect(page.locator('#workspace-tabs [role="tab"]')).toHaveCount(1);
  await expect(page.locator("#page-title")).toHaveValue("Desktop second tab");
  await page.keyboard.press("Control+Shift+t");
  await expect(page.locator('#workspace-tabs [role="tab"]')).toHaveCount(2);
  await expect(page.locator("#page-title")).toHaveValue("Desktop first tab");
  await page.evaluate(() => { window.open(location.href, "_blank"); });
  await expect.poll(async () => (await desktop.windows()).length).toBe(1);
});

test("Tab at the start of a desktop list item keeps its existing children at their original depth", async () => {
  const vaultPath = path.join(root, "List indentation");
  await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const title = "Desktop list indentation";
  const status = await page.evaluate(async title => (await fetch("/api/pages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, bodyFormat: "notion-markdown", body: "- First\n- Parent\n- Moving\n\t- Child\n- Tail" }),
  })).status, title);
  expect(status).toBe(201);
  await page.reload();
  await page.getByRole("button", { name: title, exact: true }).click();
  const top = page.locator("#editor .pm-document > ul > li");
  await top.nth(2).locator(":scope > .pm-item-content > p").click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  const heads = top.nth(1).locator(":scope > .pm-item-content > ul > li > .pm-item-content > p");
  await expect(top.locator(":scope > .pm-item-content > p")).toHaveText(["First", "Parent", "Tail"]);
  await expect(heads).toHaveText(["Moving", "Child"]);
  await page.keyboard.type("Edited ");
  await expect(heads).toHaveText(["Edited Moving", "Child"]);
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await readNotes(vaultPath)).find(note => note.title === title)?.body)
    .toMatch(/- Parent\n\t- Edited Moving\n\t- Child\n- Tail/);
  await page.reload();
  await expect(heads).toHaveText(["Edited Moving", "Child"]);
});

test("two vaults isolate drafts and folder import copies its sources", async () => {
  const firstPath = path.join(root, "First"); await fs.mkdir(firstPath);
  const first = await chooseFolder(firstPath, "create");
  await first.locator('#sidebar .section-label [data-action="new"]').click();
  await first.locator("#page-title").fill("First vault draft");
  const launcherPromise = desktop.waitForEvent("window");
  await first.locator('.workspace-switch[data-action="vaults"]').click();
  const launcher = await launcherPromise;
  const secondPath = path.join(root, "Second"); await fs.mkdir(secondPath);
  await desktop.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, secondPath);
  const secondPromise = desktop.waitForEvent("window");
  await createFromPicker(launcher, secondPath);
  const second = await secondPromise;
  await expect(second.locator(".sidebar")).toBeVisible();
  expect(new URL(first.url()).origin).not.toBe(new URL(second.url()).origin);
  const sourcePath = path.join(root, "Source notes"); await fs.mkdir(sourcePath);
  const source = "# Imported note\n\nOriginal body";
  await fs.writeFile(path.join(sourcePath, "Note.md"), source);
  await second.getByRole("button", { name: "Import", exact: true }).click();
  await second.locator('[data-action="import-folder"]').click();
  await second.locator("#import-files").setInputFiles(sourcePath);
  await expect(second.locator("#import-commit")).toBeEnabled();
  await second.locator("#import-commit").click();
  await expect(second.locator(".import-dialog")).toHaveCount(0);
  expect(await fs.readFile(path.join(sourcePath, "Note.md"), "utf8")).toBe(source);
  const firstNotes = await readNotes(firstPath);
  expect(firstNotes).toHaveLength(1);
  expect(firstNotes[0].title).toBe("First vault draft");
  const secondNotes = await readNotes(secondPath);
  expect(secondNotes.some(note => note.body.includes("Original body"))).toBe(true);
  expect(secondNotes.some(note => note.title === "First vault draft")).toBe(false);
  await expect(first.locator("#page-title")).toHaveValue("First vault draft");
});
test.afterEach(async () => {
  // Kill only this test-owned app after assertions, so failed-save guards cannot hang cleanup.
  if (desktop) {
    const closed = desktop.waitForEvent("close", { timeout: 10_000 }).catch(() => {});
    await desktop.evaluate(({ app }) => app.exit(0)).catch(() => {});
    await closed;
  }
  if (path.dirname(path.resolve(root)) !== path.resolve(os.tmpdir()) || !path.basename(root).startsWith("notdown-desktop-test-")) throw new Error("Unsafe desktop test cleanup");
  await fs.rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});
async function chooseFolder(folder: string, mode: "create" | "open") {
  const welcome = await desktop.firstWindow();
  await welcome.waitForLoadState("domcontentloaded");
  await desktop.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, folder);
  const next = desktop.waitForEvent("window");
  if (mode === "create") await createFromPicker(welcome, folder);
  else { await welcome.locator('[data-vault-open] input').fill(folder); await welcome.locator('[data-vault-open] button[type=submit]').click(); }
  const page = await next;
  await expect(page.locator(".sidebar")).toBeVisible();
  return page;
}

test("desktop resumes the active page after quit and falls back when the vault moves", async () => {
  const folder = path.join(root, "Resume");
  await fs.mkdir(path.join(folder, "pages"), { recursive: true });
  for (const id of ["alpha", "beta"]) {
    await fs.writeFile(path.join(folder, "pages", id + ".md"), `---\nid: ${id}\ntitle: ${id}\n---\nBody`);
  }
  const page = await chooseFolder(folder, "open");
  const title = page.locator("#page-title");
  await expect(title).toHaveValue(/^(alpha|beta)$/);
  const target = await title.inputValue() === "alpha" ? "beta" : "alpha";
  await page.evaluate(id => { location.hash = "#page/" + id; }, target);
  await expect(title).toHaveValue(target);
  const restart = async () => {
    await desktop.close();
    desktop = await electron.launch({ executablePath: process.env.NOTDOWN_PACKAGED_EXE, args: launchArgs, env: launchEnv });
    return desktop.firstWindow();
  };
  const restored = await restart();
  await expect(restored.locator("#page-title")).toHaveValue(target);
  await desktop.close();
  await fs.rename(folder, folder + "-moved");
  desktop = await electron.launch({ executablePath: process.env.NOTDOWN_PACKAGED_EXE, args: launchArgs, env: launchEnv });
  await expect((await desktop.firstWindow()).locator("[data-vault-open] input")).toBeVisible();
  await expect(fs.stat(folder)).rejects.toMatchObject({ code: "ENOENT" });
});

test("interface language persists across desktop origins, vaults and restart", async () => {
  const vaultPath = path.join(root, "Language"); await fs.mkdir(vaultPath);
  let page = await chooseFolder(vaultPath, "create");
  await page.locator('#sidebar [data-action="settings"]').click();
  await page.locator('select[name="ui-language"]').selectOption("zh-CN");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  const filename = path.join(root, "profile", "interface-language.json");
  await expect.poll(() => fs.readFile(filename, "utf8").catch(() => "")).toBe('"zh-CN"');
  await page.getByRole("button", { name: "完成", exact: true }).click();
  const origin = new URL(page.url()).origin;
  const closed = desktop.waitForEvent("close");
  await desktop.evaluate(({ app }) => app.exit(0)); await closed;
  desktop = await electron.launch({ executablePath: process.env.NOTDOWN_PACKAGED_EXE, args: [...launchArgs, `--vault=${vaultPath}`], env: launchEnv });
  page = await desktop.firstWindow();
  await expect(page.locator('#sidebar [data-action="settings"]')).toContainText("工作区设置");
  expect(new URL(page.url()).origin).not.toBe(origin);
  const launcherPromise = desktop.waitForEvent("window");
  await page.locator('.workspace-switch[data-action="vaults"]').click();
  const launcher = await launcherPromise;
  const secondPath = path.join(root, "Language second"); await fs.mkdir(secondPath);
  await desktop.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, secondPath);
  const secondPromise = desktop.waitForEvent("window"); await createFromPicker(launcher, secondPath);
  const second = await secondPromise;
  await expect(second.locator('#sidebar [data-action="settings"]')).toContainText("工作区设置");
  await second.locator('#sidebar [data-action="settings"]').click();
  await second.locator('select[name="ui-language"]').selectOption("en");
  await expect(page.locator('#sidebar [data-action="settings"]')).toContainText("Workspace settings");
});
test("expanded PDFs close independently of the editor", async () => {
  const vaultPath = path.join(root, "PDF reader"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const { id, assetPath } = await page.evaluate(async data => {
    const post = async (url: string, body: unknown) => {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!response.ok) throw new Error(await response.text());
      return response.json();
    };
    const asset = await post("/api/assets", { name: "Preview.pdf", contentType: "application/pdf", data });
    const note = await post("/api/pages", {
      title: "PDF reader", syntax: { version: 1, variant: "notdown", extensions: {} },
      body: `<pdf src="${asset.path}">Expand preview</pdf>\n\nKeep editing`,
    });
    return { id: note.id, assetPath: asset.path };
  }, pdf().toString("base64"));
  const editorURL = `${new URL(page.url()).origin}/#page/${id}`;
  const pdfURL = new URL(assetPath, editorURL).href;
  await page.goto(editorURL);
  const viewer = page.locator(".pm-pdf-preview object");
  const handle = page.getByRole("button", { name: "Resize PDF from bottom right" });
  await handle.scrollIntoViewIfNeeded();
  const initial = (await viewer.boundingBox())!;
  const bounds = (await handle.boundingBox())!;
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height - 5;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 50, y - 50, { steps: 4 });
  await page.mouse.up();
  const resized = (await viewer.boundingBox())!;
  expect(resized.width).toBeCloseTo(initial.width - 100, 0);
  expect(resized.height).toBeCloseTo(initial.height - 50, 0);

  for (const open of [
    () => page.getByRole("link", { name: "Expand preview", exact: true }).click(),
    () => page.evaluate(url => { window.location.assign(url); }, pdfURL),
  ]) {
    const opened = desktop.waitForEvent("window", { timeout: 7_000 });
    await open();
    const reader = await opened;
    await reader.waitForURL(pdfURL);
    const closed = reader.waitForEvent("close", { timeout: 5_000 });
    await desktop.evaluate(({ BrowserWindow }, url) => {
      BrowserWindow.getAllWindows().find(window => window.webContents.getURL() === url)!.close();
    }, pdfURL);
    await closed;
    expect(await page.evaluate(() => window.location.href)).toBe(editorURL);
    expect(await page.locator(".pm-document").textContent()).toContain("Keep editing");
  }
});

test("closing saves pending input to the vault, hides to tray and restores the same window and tabs", async () => {
  const welcome = await desktop.firstWindow();
  await expect(welcome.getByRole("heading", { name: "Notdown", exact: true })).toBeVisible();
  const vaultPath = path.join(root, "My vault"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  expect(await fs.readdir(path.join(vaultPath, "pages"))).toEqual([]);
  await page.locator('#sidebar .section-label [data-action="new"]').click();
  await expect(page.locator("#page-title")).toBeVisible();
  await page.locator("#page-title").fill("Desktop note");
  await page.locator(".page-pane .ProseMirror").fill("Pending body is saved on close");
  const origin = new URL(page.url()).origin;
  expect((await fetch(`${origin}/api/pages`)).status).toBe(403);
  const pid = desktop.process().pid;
  await desktop.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith(url))!.close(); }, origin);
  await expect.poll(() => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().every(window => !window.isVisible()))).toBe(true);
  expect(page.isClosed()).toBe(false); expect(desktop.process().pid).toBe(pid);
  await expect.poll(async () => (await readNotes(vaultPath))[0]?.body).toContain("Pending body is saved on close");
  await expect.poll(async () => (await readNotes(vaultPath))[0]?.title).toBe("Desktop note");
  const notes = await readNotes(vaultPath);
  expect(notes).toHaveLength(1);
  expect(notes[0].title).toBe("Desktop note");
  expect(notes[0].body).toContain("Pending body is saved on close");
  await trayAction("click");
  await expect.poll(() => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(window => window.isVisible()))).toBe(true);
  await expect(page.locator("#page-title")).toHaveValue("Desktop note");
  await expect(page.locator(".pm-document")).toContainText("Pending body is saved on close");
  expect((await desktop.windows()).length).toBe(1);
  expect(JSON.parse(await fs.readFile(path.join(root, "profile", "vaults.json"), "utf8"))).toContain(vaultPath);
});

test("tray exists, welcome can hide, and quitting from tray exits the process", async () => {
  const welcome = await desktop.firstWindow();
  await welcome.waitForLoadState("domcontentloaded");
  const state = await desktop.evaluate(async ({ app }) => {
    const require = process.getBuiltinModule("module").createRequire(app.getAppPath() + "/package.json");
    const { desktopLifecycle } = require("./desktop-dist/main.mjs");
    return { tray: !desktopLifecycle.tray.isDestroyed(), labels: desktopLifecycle.menu.items.map((item: { label: string }) => item.label) };
  });
  expect(state.tray).toBe(true); expect(state.labels).toEqual(["Open Notdown", "", "Quit Notdown"]);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  expect(welcome.isClosed()).toBe(false);
  await trayAction("open");
  await expect.poll(() => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);
  const closed = desktop.waitForEvent("close"); await trayAction("quit"); await closed;
});

test("launching again restores hidden or minimized windows without another instance or launcher", async () => {
  const vaultPath = path.join(root, "Single instance"); await fs.mkdir(vaultPath);
  const page = await chooseFolder(vaultPath, "create");
  const pid = desktop.process().pid;
  const windowId = await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].id);
  await desktop.evaluate(({ app }) => {
    (app as unknown as { testSecondLaunches: number }).testSecondLaunches = 0;
    app.on("second-instance", () => { (app as unknown as { testSecondLaunches: number }).testSecondLaunches++; });
  });
  await page.locator('#sidebar .section-label [data-action="new"]').click();
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let saving = false;
  await page.route("**/api/pages/*", async route => {
    if (route.request().method() === "PUT") { saving = true; await held; }
    await route.continue();
  });
  await page.locator(".pm-document").fill("Pending input during relaunch");
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await expect.poll(() => saving).toBe(true);
  await launchAgain();
  await expect.poll(() => desktop.evaluate(({ BrowserWindow, app }) => ({
    lock: app.hasSingleInstanceLock(), notifications: (app as unknown as { testSecondLaunches: number }).testSecondLaunches,
    windows: BrowserWindow.getAllWindows().map(window => ({ id: window.id, visible: window.isVisible(), minimized: window.isMinimized(), url: window.webContents.getURL() })),
  }))).toMatchObject({ lock: true, notifications: 1, windows: [{ id: windowId, visible: true, minimized: false }] });
  release();
  await expect(page.locator("#save-status")).toContainText("Saved");
  await page.unroute("**/api/pages/*");
  expect(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible())).toBe(true);
  await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize());
  await launchAgain();
  await expect.poll(() => desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMinimized())).toBe(false);
  expect(await desktop.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(window => window.id))).toEqual([windowId]);
  expect(desktop.process().pid).toBe(pid); expect(page.isClosed()).toBe(false);
});

test("quit keeps all windows frozen until all saves finish and preserves drafts when any save fails", async () => {
  const firstPath = path.join(root, "Quit first"); await fs.mkdir(firstPath);
  const first = await chooseFolder(firstPath, "create");
  await first.locator('#sidebar .section-label [data-action="new"]').click();
  await first.locator("#page-title").fill("First quit draft");
  const launcherPromise = desktop.waitForEvent("window"); await first.locator(".workspace-switch").click();
  const launcher = await launcherPromise;
  const secondPath = path.join(root, "Quit second"); await fs.mkdir(secondPath);
  await desktop.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, secondPath);
  const next = desktop.waitForEvent("window"); await createFromPicker(launcher, secondPath); const second = await next;
  await second.locator('#sidebar .section-label [data-action="new"]').click();
  await second.locator("#page-title").fill("Second quit draft");
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  let saveStarted = false;
  await second.route("**/api/pages/*", async route => {
    if (route.request().method() !== "PUT") { await route.continue(); return; }
    saveStarted = true; await held;
    await route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Temporary test save failure" }) });
  });
  await first.locator(".pm-document").evaluate(element => element.textContent = "First pending quit body");
  await second.locator(".pm-document").evaluate(element => element.textContent = "Second pending quit body");
  await trayAction("quit");
  await expect.poll(() => saveStarted).toBe(true);
  await expect.poll(async () => (await readNotes(firstPath))[0]?.body).toContain("First pending quit body");
  await expect(first.locator("#app")).toHaveAttribute("inert", "");
  release();
  await expect(second.locator("#save-status")).toContainText("Save failed");
  await expect(first.locator("#app")).not.toHaveAttribute("inert", "");
  await expect(second.locator("#app")).not.toHaveAttribute("inert", "");
  expect(first.isClosed()).toBe(false); expect(second.isClosed()).toBe(false);
  await second.unroute("**/api/pages/*");
  const closed = desktop.waitForEvent("close");
  await second.getByRole("button", { name: "Notdown menu", exact: true }).click();
  await second.getByRole("menuitem", { name: "Quit Notdown", exact: true }).click();
  await closed;
  expect((await readNotes(secondPath))[0].body).toContain("Second pending quit body");
});
test("update exit saves pending input in every vault, including hidden windows", async () => {
  const paths = [path.join(root, "Update first"), path.join(root, "Update second")];
  let previous: Page | undefined;
  for (const [index, vaultPath] of paths.entries()) {
    await fs.mkdir(vaultPath);
    let page: Page;
    if (!previous) page = await chooseFolder(vaultPath, "create");
    else {
      const welcomePromise = desktop.waitForEvent("window");
      await previous.evaluate(() => (window as any).notdownDesktop.openVaultWindow());
      const welcome = await welcomePromise, next = desktop.waitForEvent("window");
      await createFromPicker(welcome, vaultPath); page = await next;
      await expect(page.locator(".sidebar")).toBeVisible();
    }
    await page.locator('#sidebar .section-label [data-action="new"]').click();
    await page.locator("#page-title").fill(`Update note ${index}`);
    await expect(page.locator("#save-status")).toHaveText("Saved locally");
    await page.locator(".pm-document").evaluate((element, index) => { element.textContent = `Pending update body ${index}`; }, index);
    await desktop.evaluate(({ BrowserWindow }, origin) => {
      BrowserWindow.getAllWindows().find(window => window.webContents.getURL().startsWith(origin))!.hide();
    }, new URL(page.url()).origin);
    previous = page;
  }
  const closed = desktop.waitForEvent("close");
  await launchAgain("--quit-for-update"); await closed;
  for (const [index, vaultPath] of paths.entries()) expect((await readNotes(vaultPath))[0].body).toContain(`Pending update body ${index}`);
});

test("update exit stops on a save conflict and keeps the window and both versions", async () => {
  const vaultPath = path.join(root, "Update conflict");
  await fs.mkdir(path.join(vaultPath, "pages"), { recursive: true });
  const file = path.join(vaultPath, "pages", "note.md");
  const source = "---\nid: update-conflict\ntitle: Before update\n---\nOriginal body";
  await fs.writeFile(file, source);
  const page = await chooseFolder(vaultPath, "open");
  await expect(page.locator("#page-title")).toHaveValue("Before update");
  await page.locator(".pm-document").evaluate(element => { element.textContent = "Pending update conflict body"; });
  await fs.writeFile(file, source.replace("Original body", "External newer body"));
  await launchAgain("--quit-for-update");
  await expect(page.locator("#save-status")).toContainText("Conflict");
  expect(page.isClosed()).toBe(false);
  expect(await desktop.evaluate(({ app }) => app.hasSingleInstanceLock())).toBe(true);
  expect((await readNotes(vaultPath))[0].body).toBe("External newer body");
  const conflicts = (await fs.readdir(path.join(vaultPath, ".history/conflicts"))).filter(file => file.endsWith(".md"));
  expect(conflicts.length).toBeGreaterThan(0);
  expect(await fs.readFile(path.join(vaultPath, ".history/conflicts", conflicts[0]), "utf8")).toContain("Pending update conflict body");
});

test("update exit without a running instance terminates without opening a window", async () => {
  const executable = await desktop.evaluate(() => process.execPath);
  await desktop.close();
  const child = spawn(executable, [...launchArgs, "--quit-for-update"], { env: launchEnv, windowsHide: true, stdio: "ignore" });
  expect(await new Promise<number | null>((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); })).toBe(0);
});

test("failed conflict save prevents close and preserves both versions", async () => {
  const vaultPath = path.join(root, "Existing");
  await fs.mkdir(path.join(vaultPath, "pages"), { recursive: true });
  const filename = path.join(vaultPath, "pages", "test-page.md");
  const source = "---\nid: test-page\ntitle: Before\n---\nInitial";
  await fs.writeFile(filename, source);
  const page = await chooseFolder(vaultPath, "open");
  await expect(page.locator("#page-title")).toHaveValue("Before");
  await page.locator("#page-title").fill("Unsaved local title");
  await fs.writeFile(filename, source.replace("Initial", "External newer content"));
  const origin = new URL(page.url()).origin;
  await desktop.evaluate(({ BrowserWindow }, url) => { BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith(url))!.close(); }, origin);
  await expect(page.locator("#save-status")).toContainText("Conflict");
  expect(page.isClosed()).toBe(false);
  expect((await readNotes(vaultPath))[0].body).toBe("External newer content");
  const conflicts = (await fs.readdir(path.join(vaultPath, ".history/conflicts"))).filter(name => name.endsWith(".md"));
  expect(conflicts.length).toBeGreaterThan(0);
  expect(await fs.readFile(path.join(vaultPath, ".history/conflicts", conflicts[0]), "utf8")).toContain("Unsaved local title");
});

async function createFromPicker(page: Page, folder: string) {
  expect(path.resolve(folder).startsWith(path.resolve(root) + path.sep)).toBe(true);
  await fs.rmdir(folder); // Remove only the test-owned empty placeholder; creation rejects existing folders.
  await page.locator('[data-vault-create] input[name="name"]').fill(path.basename(folder));
  await page.locator('[data-vault-create] input[name="path"]').fill(path.dirname(folder));
  await page.locator('[data-vault-create] button[type=submit]').click();
}

test("save location starts empty, can be browsed, and survives desktop restart without creating a vault", async () => {
  const welcome = await desktop.firstWindow();
  const destination = path.join(root, "Chosen location"); await fs.mkdir(destination);
  await expect(welcome.locator('[data-vault-create] input[name="path"]')).toHaveValue("");
  await expect(welcome.locator('[data-vault-open]')).toBeVisible();
  await desktop.evaluate(({ dialog }, selected) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] }); }, destination);
  await welcome.locator('[data-browse="create"]').click();
  await expect(welcome.locator('[data-vault-create] input[name="path"]')).toHaveValue(destination);
  await expect(welcome.locator('[data-browse="create"]')).toBeEnabled();
  await desktop.evaluate(({ dialog }) => { dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] }); });
  await welcome.locator('[data-browse="create"]').click();
  await expect(welcome.locator('[data-browse="create"]')).toBeEnabled();
  await expect(welcome.locator('[data-vault-create] input[name="path"]')).toHaveValue(destination);
  await desktop.close();
  desktop = await electron.launch({ executablePath: process.env.NOTDOWN_PACKAGED_EXE, args: launchArgs, env: launchEnv });
  const restarted = await desktop.firstWindow();
  await expect(restarted.locator('[data-vault-create] input[name="path"]')).toHaveValue(destination);
  await restarted.locator('[data-vault-create] input[name="name"]').fill('Persisted');
  const next = desktop.waitForEvent('window');
  await restarted.locator('[data-vault-create] button[type=submit]').click();
  await expect((await next).locator('.sidebar')).toBeVisible();
  expect(await fs.readdir(path.join(destination, 'Persisted', 'pages'))).toEqual([]);
});
