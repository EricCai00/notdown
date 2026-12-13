import { test, expect } from "@playwright/test";

test("startup shares the workspace snapshot and opens its destination before indexing references", async ({ page, request }) => {
  const note = await (await request.post("/api/pages", { data: { title: "Startup destination", body: "Ready to write" } })).json();
  const next = await (await request.post("/api/pages", { data: { title: "Startup switch", body: "Opened while indexing" } })).json();
  const reads: string[] = [];
  page.on("request", request => { if (request.url().includes("/api/")) reads.push(new URL(request.url()).pathname); });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/external-entities", async route => {
    expect(route.request().headers()["x-notdown-page-snapshot"]).toBeTruthy();
    await gate;
    await route.continue();
  }, { times: 1 });
  try {
    await page.goto(`/#page/${note.id}`);
    await expect(page.locator(".pm-document")).toBeVisible();
    await expect(page.locator("#app")).not.toHaveAttribute("aria-busy");
    await expect.poll(() => reads.includes("/api/external-entities")).toBe(true);
    expect(reads.indexOf(`/api/pages/${note.id}`)).toBeLessThan(reads.indexOf("/api/external-entities"));
    expect(reads.filter(path => path === "/api/pages" || path === "/api/databases")).toEqual(["/api/pages"]);
    await page.locator(`#page-tree [data-open="${next.id}"]`).click();
    await expect(page.locator(".pm-document")).toContainText(next.body, { timeout: 2000 });
  } finally { release(); }
});

test("navigation works while the worker reads backlinks and a missed reminder from the same note", async ({ page, request }) => {
  const createPage = async (title: string, body: string) => (await request.post("/api/pages", {
    data: { title, body, syntax: { version: 1, variant: "notdown", extensions: {} } },
  })).json();
  const first = await createPage("First worker destination", "First page");
  const next = await createPage("Second worker destination", "Second page");
  const source = await createPage("Reminder and link", `[Target](#page/${next.id})\n\n<mention-date start="2000-01-01" reminder="2000-01-01T00:00:00Z">Due</mention-date>`);
  await page.route("**/api/pages", route => route.fulfill({ json: [source, first, next] }));
  // Hold the real worker requests until the user has navigated away from the first page.
  await page.addInitScript(() => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const pending: string[] = [], replies: string[][] = [];
    Object.assign(window, { analysisProbe: { release, pending, replies } });
    window.Worker = class extends Worker {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options);
        if (!String(url).includes("workspace-page-worker")) return;
        const send = this.postMessage.bind(this);
        this.postMessage = message => {
          pending.push(message.page.id);
          void gate.then(() => send(message));
        };
        this.addEventListener("message", event => {
          replies.push(event.data.analysis?.reminders.map((r: { pageId: string }) => r.pageId) ?? []);
        });
      }
    };
  });
  await page.goto(`/#page/${first.id}`);
  await expect.poll(() => page.evaluate(() => (window as any).analysisProbe.pending)).toContain(source.id);
  await page.locator(`#page-tree [data-open="${next.id}"]`).click();
  await expect(page.locator("#page-title")).toHaveValue(next.title);
  await expect(page.locator("#backlinks")).toBeEmpty();
  await page.evaluate(() => (window as any).analysisProbe.release());
  await expect(page.locator("#backlinks")).toContainText(source.title);
  await expect.poll(() => page.evaluate(() => (window as any).analysisProbe.replies.flat())).toContain(source.id);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith("notdown-reminders:"))
    .flatMap(k => Object.keys(JSON.parse(localStorage.getItem(k)!))))).toContainEqual(expect.stringContaining(source.id));
  const requests: string[] = await page.evaluate(() => (window as any).analysisProbe.pending);
  expect(requests.filter(id => id === source.id)).toHaveLength(1);
});

test("cold backlinks in a large vault let the editor open and navigation cancel their work", async ({ page, request }) => {
  const origin = await (await request.post("/api/pages", { data: { title: "Cold backlinks target", body: "Editable immediately" } })).json();
  const pages = [origin, ...Array.from({ length: 720 }, (_, index) => ({
    ...origin, id: `backlink-performance-${index}`, title: `Backlink source ${index}`,
    body: `[[Cold backlinks target]]\n\n` + "## Content\n\nParagraph with **formatting** and more words.\n\n".repeat(18),
    syntax: { version: 1, variant: "notdown", extensions: {} },
  }))];
  await page.route("**/api/pages", route => route.fulfill({ json: pages }));
  await page.goto(`/#page/${origin.id}`, { waitUntil: "commit" });
  await expect(page.locator(".pm-document")).toBeVisible({ timeout: 2500 });
  await expect(page.locator("#app")).not.toHaveAttribute("aria-busy", { timeout: 2500 });
  await page.locator('[data-action="home"]').click({ timeout: 2000 });
  await expect(page).toHaveURL(/#vault\/gallery$/, { timeout: 2000 });
  await expect(page.locator("#backlinks")).toHaveCount(0);
});

test("Vault and Databases open while overview reads are stalled, and retain saved input", async ({ page, request }) => {
  const origin = await (await request.post("/api/pages", { data: { title: "Fast navigation origin", body: "Original" } })).json();
  const database = await (await request.post("/api/databases", { data: { title: "Fast collection" } })).json();
  await page.goto(`/#page/${origin.id}`);
  await expect(page.locator(".pm-document")).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(/\/api\/(pages|databases|external-entities|people)(?:\?.*)?$/, async route => {
    if (route.request().method() === "GET") await gate;
    await route.continue();
  });
  try {
    await page.locator(".pm-document > p").click();
    await page.keyboard.press("End");
    await page.keyboard.type(" saved before leaving");
    await page.locator('[data-action="home"]').click();
    await expect(page).toHaveURL(/#vault\/gallery$/, { timeout: 2000 });
    await expect(page.locator(`.gallery-card[data-open="${origin.id}"]`)).toBeVisible();
    expect((await (await request.get(`/api/pages/${origin.id}`)).json()).body).toContain("saved before leaving");
    await page.locator('[data-action="databases"]').click();
    await expect(page).toHaveURL(/#databases$/, { timeout: 2000 });
    await expect(page.locator(`[data-db-open="${database.database.id}"]`)).toContainText("Fast collection");
    // A concrete database still reads its latest snapshot, without a full-list prerequisite.
    await page.locator(`[data-db-open="${database.database.id}"]`).click();
    await expect(page.getByRole("textbox", { name: "Database title", exact: true })).toHaveValue("Fast collection");
    await expect(page).toHaveURL(new RegExp(`#database/${database.database.id}`));
  } finally { release(); }
});

test("background Vault refresh preserves the filter and never replaces a later editor", async ({ page, request }) => {
  const origin = await (await request.post("/api/pages", { data: { title: "Refresh navigation origin", body: "Original" } })).json();
  await page.goto(`/#page/${origin.id}`);
  await expect(page.locator(".pm-document")).toBeVisible();
  await page.locator('[data-action="home"]').click();
  const filter = page.getByRole("textbox", { name: "Filter pages", exact: true });
  await filter.fill("Refresh navigation");
  const handle = await filter.elementHandle();
  const added = await (await request.post("/api/pages", { data: { title: "Refresh navigation new page", body: "External" } })).json();
  await expect(page.locator(`.gallery-card[data-open="${added.id}"]`)).toBeVisible();
  expect(await handle!.evaluate(element => element.isConnected && element === document.activeElement)).toBe(true);
  await expect(filter).toHaveValue("Refresh navigation");

  let release!: () => void, fetched!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const ready = new Promise<void>(resolve => { fetched = resolve; });
  await page.route("**/api/pages", async route => { const response = await route.fetch(); fetched(); await gate; await route.fulfill({ response }); }, { times: 1 });
  await page.locator('[data-action="home"]').click();
  await ready;
  await page.locator(`.gallery-card[data-open="${origin.id}"]`).click();
  await expect(page.locator("#page-title")).toHaveValue(origin.title);
  await page.locator(".pm-document > p").click();
  await page.keyboard.press("End");
  await page.keyboard.type(" keep editor");
  release();
  await expect(page.locator(".pm-document")).toContainText("keep editor");
  await expect(page.locator("#library-results")).toHaveCount(0);
});

test("large Vault galleries parse visible previews and load later cards on scroll", async ({ page }) => {
  const pages = Array.from({ length: 180 }, (_, index) => ({
    id: `performance-${index}`, title: `Large gallery ${index}`, parent: null, icon: "", properties: {},
    body: `First **block ${index}**.\n\n` + "Additional paragraph with content.\n\n".repeat(120),
    revision: String(index), updated: "2026-11-14T00:00:00.000Z",
  }));
  await page.route("**/api/pages", route => route.fulfill({ json: pages }));
  await page.goto("/#vault/gallery");
  await expect(page.locator(".gallery-card")).toHaveCount(pages.length);
  const previews = page.locator(".gallery-card .page-card-preview-content");
  await expect(previews.first()).toBeAttached();
  expect(await previews.count()).toBeLessThan(35);
  const last = page.locator('.gallery-card[data-open="performance-179"]');
  await expect(last.locator(".page-card-preview-content")).toHaveCount(0);
  await last.scrollIntoViewIfNeeded();
  await expect(last.locator(".page-card-preview-content")).toContainText("block 179");
  await page.getByRole("combobox", { name: "Card preview", exact: true }).selectOption("none");
  await expect(page.locator(".gallery-card .page-card-preview")).toHaveCount(0);
});

test("attachments show inventory before references finish and reopen from the current snapshot", async ({ page, request }) => {
  const asset = await (await request.post("/api/assets", { data: { name: "Fast attachment.txt", contentType: "text/plain", data: Buffer.from("File").toString("base64") } })).json();
  const note = await (await request.post("/api/pages", { data: { title: "Fast attachment owner", body: `[File](${asset.path})` } })).json();
  await page.goto(`/#page/${note.id}`);
  await expect(page.locator(".pm-document")).toBeVisible();
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/assets", async route => { await gate; await route.continue(); }, { times: 1 });
  let releaseReads = () => {};
  try {
    await page.locator('[data-action="attachments"]').click();
    const row = page.locator(`[data-asset-path="${asset.path}"]`);
    await expect(row).toBeVisible({ timeout: 2000 });
    await row.click();
    await expect(page.locator(".attachment-references")).toContainText("Checking attachment references");
    await expect(page.locator(".attachment-references")).not.toContainText("No references found");
    release();
    await expect(page.locator(".attachment-references")).toContainText(note.title);
    await page.getByRole("button", { name: "Close attachments", exact: true }).click();
    const reads = new Promise<void>(resolve => { releaseReads = resolve; });
    await page.route(/\/api\/assets(?:\?.*)?$/, async route => { await reads; await route.continue(); });
    await page.locator('[data-action="attachments"]').click();
    await expect(page.locator(`[data-asset-path="${asset.path}"]`)).toBeVisible({ timeout: 2000 });
    await page.getByRole("button", { name: "Close attachments", exact: true }).click();
    releaseReads();
  } finally { release(); releaseReads(); }
});

test("large Graph builds yield to navigation and cancelled layouts stay detached", async ({ page }) => {
  const pages = Array.from({ length: 720 }, (_, index) => ({
    id: `graph-performance-${index}`, title: `Graph page ${index}`, parent: index ? "graph-performance-0" : null,
    body: index ? `[Previous](#page/graph-performance-${index - 1})` : "", icon: "", properties: {}, revision: String(index), updated: "",
  }));
  await page.route("**/api/pages", route => route.fulfill({ json: pages }));
  await page.addInitScript(() => localStorage.setItem("notdown-vault-gallery-preview:default", "none"));
  await page.goto("/#vault/gallery");
  await expect(page.locator(".gallery-card")).toHaveCount(pages.length);
  await page.evaluate(() => {
    (document.querySelector('[data-library-view="graph"]') as HTMLElement).click();
    setTimeout(() => (document.querySelector('[data-action="databases"]') as HTMLElement).click(), 30);
  });
  await expect(page).toHaveURL(/#databases$/, { timeout: 2000 });
  await expect(page.locator(".graph-view")).toHaveCount(0);
  await page.locator('[data-action="home"]').click();
  await page.locator('[data-library-view="graph"]').click();
  await expect(page.locator(".graph-node")).toHaveCount(pages.length);
  await expect(page.locator(".parent-edge")).toHaveCount(pages.length - 1);
  await page.locator('[data-action="databases"]').click();
  await expect(page).toHaveURL(/#databases$/, { timeout: 2000 });
});
