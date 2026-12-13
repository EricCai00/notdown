import { test, expect } from "@playwright/test";

for (const [index, variant] of ["notdown", "notion-markdown"].entries()) test(`${variant} old imported hyperlinks resolve existing and later imports while preserving draft URLs`, async ({ page, request }, info) => {
  test.setTimeout(60_000);
  const remote = (number: number) => `fe${index}${number}1111-1111-4111-8111-111111111111`;
  const importPage = async (pageId: string) => {
    const response = await request.post("/api/notion/import/preview", { data: { token: "test-secret-not-saved", pageId, variant, includeChildren: false, downloadAssets: false } });
    expect(response.ok()).toBeTruthy(); const preview = await response.json();
    expect((await request.post("/api/import/commit", { data: { id: preview.id } })).ok()).toBeTruthy();
    return (await (await request.get(`/api/pages/${preview.documents[0].id}`)).json());
  };
  const earlier = await importPage(remote(1));
  let note = await importPage(remote(2));
  const earlierUrl = `https://www.notion.so/Title-${remote(1).replaceAll("-", "")}?pvs=25`;
  const lateUrl = `https://app.notion.com/p/${remote(3)}?pvs=25`;
  const body = `## [Existing **page**](${earlierUrl})\n\n- [Missing **page**](${lateUrl})\n\n[Missing again](${lateUrl})\n\n[Website](https://example.test/ordinary)\n\nDraft text.\n`;
  // Simulate an already-imported note whose Markdown still contains source URLs.
  const changed = await request.put(`/api/pages/${note.id}`, { data: { baseRevision: note.revision, body } });
  expect(changed.ok()).toBeTruthy(); note = await changed.json();
  await page.goto(`/#page/${note.id}`);
  const editor = page.locator(".page-pane .ProseMirror");
  const existing = editor.getByRole("link", { name: "Existing page", exact: true });
  await expect(existing).toHaveAttribute("href", `#page/${earlier.id}`);
  const missing = editor.locator(`a[data-reference-url="${lateUrl}"]`);
  await expect(missing).toHaveCount(2);
  await expect(missing.first()).toContainText("Missing page");
  await expect(missing.first()).toHaveAttribute("aria-disabled", "true");
  await expect(missing.first()).not.toHaveAttribute("href");
  await missing.first().click(); await expect(page).toHaveURL(new RegExp(`#page/${note.id}$`));
  await expect(editor.getByRole("link", { name: "Website", exact: true })).toHaveAttribute("href", "https://example.test/ordinary");
  await page.locator('.sidebar [data-action="import"]').click();
  await page.getByRole("button", { name: "External references", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "External references" });
  await expect(dialog.locator("output")).not.toHaveText("Loading…");
  await dialog.getByRole("searchbox").fill(remote(3));
  await expect(dialog.getByRole("button", { name: /Go to reference/ })).toHaveCount(2);
  await dialog.getByRole("button", { name: /Go to reference/ }).nth(1).click();
  await expect(page).toHaveURL(new RegExp(`#page/${note.id}$`));
  const late = await importPage(remote(3));
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(missing.first()).toHaveAttribute("href", `#page/${late.id}`, { timeout: 15000 });
  await expect(missing.first()).not.toHaveAttribute("aria-disabled");
  const resolved = await (await request.get(`/api/pages/${note.id}`)).json();
  expect(resolved.body).toBe(body); expect(resolved.revision).toBe(note.revision);
  const paragraph = editor.locator("p").filter({ hasText: "Draft text." });
  await paragraph.click(); await page.keyboard.press("End"); await page.keyboard.type(" Live draft.");
  const bind = async (localId: string | null) => {
    const library = await (await request.get("/api/external-entities")).json();
    expect((await request.put("/api/external-entities/binding", { data: { key: `notion:page:${remote(3)}`, localId, baseRevision: library.revision } })).ok()).toBeTruthy();
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  };
  await bind(earlier.id);
  await expect(missing.first()).toHaveAttribute("href", `#page/${earlier.id}`);
  await expect(editor).toContainText("Live draft.");
  await bind(null);
  await expect(missing.first()).toHaveAttribute("href", `#page/${late.id}`);
  // Editing link text must keep the original URL, including styled mark spans.
  await missing.first().locator("strong").evaluate(element => {
    const range = document.createRange(); range.selectNodeContents(element); range.collapse(false);
    const selection = window.getSelection()!; selection.removeAllRanges(); selection.addRange(range);
    (element.closest(".ProseMirror") as HTMLElement).focus();
  });
  await page.keyboard.type(" edited");
  await page.locator("#page-title").click();
  await expect.poll(async () => (await (await request.get(`/api/pages/${note.id}`)).json()).body).toContain("Live draft.");
  const saved = await (await request.get(`/api/pages/${note.id}`)).json();
  expect(saved.body).toContain(lateUrl); expect(saved.body).toContain(earlierUrl);
  expect(saved.body).not.toContain(`#page/${late.id}`);
  await page.reload();
  await expect(editor.locator(`a[href="#page/${late.id}"]`).first()).toBeVisible();
  await page.locator(".page-pane").screenshot({ path: info.outputPath("resolved-import-links.png") });
  await editor.locator(`a[href="#page/${late.id}"]`).first().click();
  await expect(page).toHaveURL(new RegExp(`#page/${late.id}$`));
});
