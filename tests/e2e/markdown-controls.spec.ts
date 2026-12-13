import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.use({ storageState: { cookies: [], origins: [] } });

const controls = (page: Page) => page.locator("#editing-workspace");
async function settings(page: Page) {
  await page.getByRole("button", { name: "Workspace settings", exact: true }).click();
  return page.getByRole("dialog", { name: "Workspace settings", exact: true });
}
async function expectMenuIcon(page: Page) {
  const summary = page.getByLabel("Page options", { exact: true });
  await expect(summary.locator("svg")).toBeVisible();
  await expect(summary.locator("svg")).toHaveAttribute("data-lucide", "ellipsis");
  expect(await summary.locator("svg").boundingBox()).toMatchObject({ width: 18, height: 18 });
}

test("Markdown controls default to hidden and toggle independently without changing the draft", async ({ page, request }) => {
  const response = await request.post("/api/pages", { data: { title: "Markdown controls", body: "Keep this source\n" } });
  const note = await response.json();
  await page.goto(`/#page/${note.id}`);
  await expect(controls(page).locator(".editing-toolbar")).toBeHidden();
  await expect(controls(page).locator(".editing-modes")).toBeHidden();
  await expect(controls(page).locator(".dialect-label")).toBeHidden();
  await expect(controls(page).locator(".syntax-options")).toBeHidden();
  let dialog = await settings(page);
  await expect(dialog.locator("#pin-toc")).not.toBeChecked();
  for (const name of ["Show view switcher", "Show dialect selector", "Show extensions button"]) {
    const checkbox = dialog.getByRole("checkbox", { name });
    await expect(checkbox).not.toBeChecked();
    await checkbox.check();
  }
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(controls(page).getByRole("group", { name: "Editing view" })).toBeVisible();
  await expect(controls(page).getByRole("combobox", { name: "Markdown dialect" })).toBeVisible();
  await expect(controls(page).locator(".syntax-options summary")).toBeVisible();
  await page.locator(".pm-document > p").first().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" pending input");

  dialog = await settings(page);
  const preferences = dialog.locator(".markdown-control-preferences");
  for (const name of ["Show view switcher", "Show dialect selector", "Show extensions button"]) {
    await expect(preferences.getByRole("checkbox", { name })).toBeChecked();
  }
  await preferences.getByRole("checkbox", { name: "Show dialect selector" }).uncheck();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(controls(page).locator(".dialect-label")).toBeHidden();
  await expect(controls(page).locator(".editing-modes")).toBeVisible();
  await expect(controls(page).locator(".syntax-options summary")).toBeVisible();
  await expect(page.locator(".pm-document")).toContainText("Keep this source pending input");

  // An open extensions panel closes when its entry is hidden.
  await controls(page).locator(".syntax-options summary").click();
  dialog = await settings(page);
  await dialog.getByRole("checkbox", { name: "Show extensions button" }).uncheck();
  await dialog.getByRole("checkbox", { name: "Show view switcher" }).uncheck();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(controls(page).locator(".editing-toolbar")).toBeHidden();
  await expect(controls(page).locator(".syntax-options")).not.toHaveAttribute("open");
  await expectMenuIcon(page);
  await page.getByLabel("Page options", { exact: true }).click();
  await page.getByRole("menuitemradio", { name: "Source and page", exact: true }).click();
  await expect(controls(page)).toHaveAttribute("data-mode", "split");
  await expect(page.locator("#source-editor")).toContainText("Keep this source pending input");
  await expect(controls(page).locator(".scroll-toggle")).toBeHidden();
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await (await request.get(`/api/pages/${note.id}`)).json()).body).toContain("pending input");
  const saved = await (await request.get(`/api/pages/${note.id}`)).json();

  await page.reload();
  await expect(controls(page).locator(".editing-toolbar")).toBeHidden();
  dialog = await settings(page);
  await expect(dialog.getByRole("checkbox", { name: "Show dialect selector" })).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "Show view switcher" }).check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(controls(page).locator(".editing-modes")).toBeVisible();
  await expect(controls(page).locator(".dialect-label")).toBeHidden();
  await expect(controls(page).locator(".syntax-options")).toBeHidden();
  await page.keyboard.press("Control+e");
  await expect(controls(page)).toHaveAttribute("data-mode", "source");
  const after = await (await request.get(`/api/pages/${note.id}`)).json();
  expect(after.body).toBe(saved.body);
  expect(after.syntax).toEqual(saved.syntax);
  expect(after.revision).toBe(saved.revision);
  await page.reload();
  await expect(controls(page).locator(".editing-modes")).toBeVisible();
  await expect(controls(page).locator(".dialect-label")).toBeHidden();
  await expect(controls(page).locator(".syntax-options")).toBeHidden();
});

test("Page options changes the current dialect and image layout with the toolbar hidden", async ({ page, request }) => {
  const png = await readFile(new URL("../../docs/fixtures/typora-comparison-image.png", import.meta.url));
  const asset = await (await request.post("/api/assets", { data: { name: "image.png", contentType: "image/png", data: png.toString("base64") } })).json();
  const note = await (await request.post("/api/pages", { data: {
    title: "Image width", body: `![](${asset.path})\n\nTail`, bodyFormat: "notion-markdown",
  } })).json();
  await page.goto(`/#page/${note.id}`);
  const menu = page.getByLabel("Page options", { exact: true });
  async function openSetting(name: string) {
    await menu.click();
    await page.getByRole("menuitem", { name, exact: true }).click();
    return page.getByRole("dialog", { name, exact: true });
  }
  const block = page.locator(".pm-image-block-view");
  const handle = block.getByRole("button", { name: "Resize image from right" });
  await expect(block).toHaveAttribute("data-image-state", "loaded");
  await expect(handle).toBeHidden();
  await page.locator(".pm-document").getByText("Tail", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" draft");
  let dialog = await openSetting("Markdown dialect");
  const dialect = dialog.getByRole("combobox", { name: "Markdown dialect" });
  await expect(dialect).toHaveValue("notion-markdown");
  await dialect.selectOption("notdown");
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await block.hover();
  await expect(handle).toBeVisible();

  dialog = await openSetting("Markdown extensions");
  await dialog.getByRole("searchbox").fill("link_attributes");
  const layout = dialog.locator('[data-extension="link_attributes"]');
  await expect(layout).toBeChecked();
  await layout.uncheck();
  await expect(handle).toBeHidden();
  await layout.check();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await block.hover();
  await expect(handle).toBeVisible();
  await handle.focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await (await request.get(`/api/pages/${note.id}`)).json()).body).toContain('width="');
  const saved = await (await request.get(`/api/pages/${note.id}`)).json();
  expect(saved.body).toContain(asset.path);
  expect(saved.body).toContain("Tail draft");
  expect(saved.syntax).toMatchObject({ variant: "notdown", extensions: { link_attributes: true } });
  await page.reload();
  await expect(controls(page).locator(".editing-toolbar")).toBeHidden();
  await expect(controls(page)).toHaveAttribute("data-variant", "notdown");
  await block.hover();
  await expect(handle).toBeVisible();
  await page.locator('#sidebar .section-label [data-action="new"]').click();
  await expect(controls(page)).toHaveAttribute("data-variant", "notdown");
  await expect(page.locator("#page-title")).toHaveValue("New page");
  const newId = page.url().split("#page/")[1];
  expect((await (await request.get(`/api/pages/${newId}`)).json()).syntax).toEqual({ version: 1, variant: "notdown", extensions: {} });
  await menu.click();
  await page.getByRole("menuitemradio", { name: "Outline", exact: true }).click();
  dialog = await openSetting("Markdown dialect");
  await expect(dialog.getByRole("combobox")).toHaveValue("notdown");
  await page.keyboard.press("Escape");
  await expect(page.locator('#page-options [data-view="outline"]')).toHaveAttribute("aria-checked", "true");
});

test("Page options keeps its ellipsis and working menu after every view-switch entry", async ({ page, request }) => {
  const response = await request.post("/api/pages", { data: { title: "Page menu icons", body: "# Heading\n\nContent\n" } });
  const note = await response.json();
  await page.goto(`/#page/${note.id}`);
  const dialog = await settings(page);
  await dialog.getByRole("checkbox", { name: "Show view switcher" }).check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expectMenuIcon(page);
  for (const mode of ["source", "split", "document"]) {
    await controls(page).locator(`[data-mode="${mode}"]`).click();
    await expect(controls(page)).toHaveAttribute("data-mode", mode);
    await expectMenuIcon(page);
  }
  await page.keyboard.press("Control+e");
  await expect(controls(page)).toHaveAttribute("data-mode", "source");
  await expectMenuIcon(page);
  for (const name of ["Source and page", "Outline", "Page"]) {
    await page.getByLabel("Page options", { exact: true }).click();
    await page.getByRole("menuitemradio", { name, exact: true }).click();
    await expectMenuIcon(page);
  }
  await page.getByLabel("Page options", { exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Page history", exact: true })).toBeVisible();
});

test("table of contents defaults to hover and remembers explicit pinning", async ({ page, request }) => {
  const note = await (await request.post("/api/pages", { data: { title: "Reading preferences", body: "## Heading\n\nBody text\n" } })).json();
  await page.goto(`/#page/${note.id}`);
  const toc = page.locator("#floating-toc");
  await expect(toc).toBeVisible();
  await expect(toc).not.toHaveClass(/pinned/);
  await expect(toc.locator(".toc-text")).toBeHidden();
  await toc.hover();
  await expect(toc.locator(".toc-text")).toBeVisible();
  let dialog = await settings(page);
  await expect(dialog.locator("#pin-toc")).not.toBeChecked();
  await dialog.locator("#pin-toc").check();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(toc).toHaveClass(/pinned/);
  await expect(toc.locator(".toc-text")).toBeVisible();
  dialog = await settings(page);
  await expect(dialog.locator("#pin-toc")).toBeChecked();
  await dialog.locator("#pin-toc").uncheck();
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(toc).not.toHaveClass(/pinned/);
  await expect(toc.locator(".toc-text")).toBeHidden();
});

test("hidden Markdown controls keep notebook execution actions available", async ({ page, request }) => {
  const note = await (await request.post("/api/pages", { data: {
    title: "Notebook preferences", body: "```{r}\n1 + 1\n```\n",
    syntax: { version: 1, variant: "rmarkdown", extensions: {} },
  } })).json();
  await page.goto(`/#page/${note.id}`);
  await expect(controls(page).locator(".editing-modes")).toBeHidden();
  await expect(controls(page).locator(".dialect-label")).toBeHidden();
  await expect(controls(page).locator(".syntax-options")).toBeHidden();
  await expect(controls(page).getByRole("button", { name: "Knit", exact: true })).toBeVisible();
  await expect(controls(page).getByRole("button", { name: "Run all", exact: true })).toBeVisible();
});
