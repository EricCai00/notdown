import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

async function note(request: APIRequestContext, title: string, body: string) {
  return (await request.post("/api/pages", { data: {
    title, body, syntax: { version: 1, variant: "notdown", extensions: {} },
  } })).json();
}

async function paste(page: Page, representation: "file" | "file-and-html" | "data-url", color = "blue") {
  return page.locator(".pm-document").evaluate((el, { representation, color }) => {
    const canvas = document.createElement("canvas");
    canvas.width = 8; canvas.height = 4;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = color; ctx.fillRect(0, 0, 8, 4);
    const url = canvas.toDataURL();
    const base64 = url.split(",")[1];
    const clipboardData = new DataTransfer();
    if (representation !== "data-url") {
      const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
      clipboardData.items.add(new File([bytes], "image.png", { type: "image/png" }));
    }
    if (representation === "file-and-html") {
      clipboardData.setData("text/html", '<img src="file:///clipboard/image.png">');
      clipboardData.setData("text/plain", "https://example.com/image.png");
    } else if (representation === "data-url") {
      clipboardData.setData("text/html", `<p><img src="${url}"></p>`);
    }
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
    return base64;
  }, { representation, color });
}

for (const representation of ["file", "file-and-html", "data-url"] as const) {
  test(`clipboard image (${representation}) saves the pixels and reloads from the vault`, async ({ page, request }) => {
    const original = await note(request, "Clipboard image", "");
    await page.goto("/#page/" + original.id);
    await page.locator(".pm-document > p").click();
    const bytes = await paste(page, representation);
    const image = page.locator(".pm-document img");
    await expect(image).toHaveCount(1);
    await expect(image).toHaveJSProperty("naturalWidth", 8);
    await page.keyboard.press("Control+s");
    const body = async () => (await (await request.get("/api/pages/" + original.id)).json()).body;
    await expect.poll(body).toMatch(/^!\[\]\(assets\/[a-f0-9-]+\.png\)(?:\n\n<empty-block\/>)?\s*$/);
    const asset = (await body()).match(/assets\/[^)]+/)![0];
    expect((await (await request.get("/" + asset)).body()).toString("base64")).toBe(bytes);
    await page.keyboard.press("Control+z");
    await expect(image).toHaveCount(0);
    await page.keyboard.press("Control+Shift+z");
    await expect(image).toHaveJSProperty("naturalWidth", 8);
    await page.keyboard.press("Control+s");
    await page.reload();
    await expect(image).toHaveJSProperty("naturalWidth", 8);
    await expect(image).toHaveAttribute("src", asset);
  });
}

test("consecutive screenshots on an empty page leave room to keep typing", async ({ page, request }) => {
  const original = await note(request, "Consecutive screenshots", "");
  await page.goto("/#page/" + original.id);
  const editor = page.locator(".pm-document");
  await editor.locator("p").click();
  await paste(page, "file", "green");
  await expect(editor.locator("img")).toHaveJSProperty("naturalWidth", 8);
  await paste(page, "file", "red");
  await expect(editor.locator("img")).toHaveCount(2);
  await page.keyboard.type("After both images");
  await expect(editor.locator("img")).toHaveCount(2);
  await expect(editor.locator("p").last()).toHaveText("After both images");
});

test("pending image pastes keep their order and location across typing and navigation", async ({ page, request }) => {
  const original = await note(request, "Clipboard origin", "LeftRight");
  const next = await note(request, "Clipboard destination", "Other page");
  await page.goto("/#page/" + original.id);
  const paragraph = page.locator(".pm-document > p");
  await paragraph.click();
  await page.keyboard.press("Home");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  let finish!: () => void;
  const gate = new Promise<void>(resolve => { finish = resolve; });
  await page.route("**/api/assets", async route => { await gate; await route.continue(); });
  const uploading = page.waitForRequest(req => req.url().endsWith("/api/assets") && req.method() === "POST");
  const first = await paste(page, "file", "red");
  await uploading;
  const second = await paste(page, "file", "green");
  await page.keyboard.type("typed");
  await expect(paragraph).toHaveText("LefttypedRight");
  await page.evaluate(id => { location.hash = "#page/" + id; }, next.id);
  finish();
  await expect(page.locator("#page-title")).toHaveValue("Clipboard destination");
  await expect(paragraph).toHaveText("Other page");
  const saved = (await (await request.get("/api/pages/" + original.id)).json()).body;
  expect(saved).toMatch(/^Left\n\n!\[\]\(assets\/[^)]+\)\n\n!\[\]\(assets\/[^)]+\)\n\ntypedRight\s*$/);
  const paths = Array.from((saved as string).matchAll(/!\[\]\((assets\/[^)]+)\)/g), match => match[1]);
  const pixels = await Promise.all(paths.map(async path => (await (await request.get("/" + path)).body()).toString("base64")));
  expect(pixels).toEqual([first, second]);
});

test("failed image upload leaves the selected text and ordinary rich paste intact", async ({ page, request }) => {
  const original = await note(request, "Clipboard failure", "Keep me");
  await page.goto("/#page/" + original.id);
  const editor = page.locator(".pm-document");
  await editor.locator("p").click();
  await page.keyboard.press("Home"); await page.keyboard.press("Shift+End");
  await page.route("**/api/assets", route => route.fulfill({ status: 500, json: { error: "Image upload failed" } }));
  await paste(page, "file-and-html");
  await expect(page.locator(".toast")).toHaveText("Image upload failed");
  await expect(editor).toHaveText("Keep me");
  await expect(editor.locator("img")).toHaveCount(0);
  await editor.evaluate(el => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/html", "<p><strong>Rich text</strong></p>");
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(editor.locator("strong")).toHaveText("Rich text");
});
