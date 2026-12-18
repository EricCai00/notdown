import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function open(page: Page, request: APIRequestContext, body: string) {
  const response = await request.post("/api/pages", { data: {
    title: "Clipboard text", body, syntax: { version: 1, variant: "notdown", extensions: {} },
  } });
  expect(response.status()).toBe(201);
  const note = await response.json();
  await page.goto("/#page/" + note.id);
  const editor = page.locator(".pm-document");
  await editor.locator(":scope > p").last().click();
  return { editor, saved: async () => (await (await request.get("/api/pages/" + note.id)).json()).body as string };
}

async function paste(page: Page, text: string) {
  await page.locator(".pm-document").evaluate((element, text) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    element.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData }));
  }, text);
}

const lines = ["Introduction: Describe the goal.", "Conclusion: Summarize the results.", "Table 1: Explain the columns."];

test("pasting labeled lines into the body keeps all paragraphs visible through undo and reload", async ({ page, request }) => {
  const { editor, saved } = await open(page, request, "## Notes\n\n原文");
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await paste(page, lines.join("\r\n"));
  const paragraphs = editor.locator(":scope > p");
  await expect(paragraphs).toHaveText(["原文", ...lines]);
  await expect(editor.locator(".page-metadata-anchor")).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(paragraphs).toHaveText(["原文", ""]);
  await page.keyboard.press("Control+Shift+z");
  await expect(paragraphs).toHaveText(["原文", ...lines]);
  await page.keyboard.press("Control+s");
  await expect.poll(saved).toContain("Explain the columns.");
  await page.reload();
  await expect(paragraphs).toHaveText(["原文", ...lines]);
  await expect(editor.locator(".page-metadata-anchor")).toHaveCount(0);
});

test("labeled text pasted into an empty note stays in the body after saving", async ({ page, request }) => {
  const { editor, saved } = await open(page, request, "");
  await paste(page, lines.join("\n"));
  await expect(editor.locator(":scope > p")).toHaveText(lines);
  await page.keyboard.press("Control+s");
  await expect.poll(saved).toContain("Explain the columns.");
  await page.reload();
  await expect(editor.locator(":scope > p")).toHaveText(lines);
  await expect(editor.locator(".page-metadata-anchor")).toHaveCount(0);
});

test("a single pasted label replaces just the selection and leaves the file header intact", async ({ page, request }) => {
  const header = "Title: Original\nAuthor: Reader\n\n";
  const { editor, saved } = await open(page, request, header + "Before old");
  await page.keyboard.press("End");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await paste(page, "Note: **important**");
  await expect(editor.locator(":scope > p")).toHaveText("Before Note: important");
  await expect(editor.locator("strong")).toHaveText("important");
  await expect(editor.locator(".page-metadata-anchor")).toHaveCount(1);
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await saved()).replace("&#58;", ":")).toBe(header + "Before Note: **important**");
  await page.reload();
  await expect(editor.locator(":scope > p")).toHaveText("Before Note: important");
});
