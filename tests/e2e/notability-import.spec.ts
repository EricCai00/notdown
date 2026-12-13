import { test, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { promises as fs } from "node:fs";
import path from "node:path";
import os from "node:os";

// Synthetic archive with one red and one blue stroke on separate sheets and a thumbnail.
const note = readFileSync(new URL("../../docs/fixtures/handwriting.note", import.meta.url));

test("handwriting uses the mapped PDF pages below the ink and restores blank ruled sheets", async ({ page, request }) => {
  const bytes = readFileSync(new URL("../../docs/fixtures/handwriting-backgrounds.note", import.meta.url));
  const uploaded = await request.post("/api/import/notability/file?name=Backgrounds.note", {
    headers: { "Content-Type": "application/vnd.notability.note" }, data: bytes,
  });
  expect(uploaded.ok()).toBe(true);
  const { path } = await uploaded.json();
  const host = await (await request.post("/api/pages", { data: { title: "Paper and PDF",
    body: `<file src="${path}">Backgrounds.note</file>`, syntax: { version: 1, variant: "notdown", extensions: {} } } })).json();
  await page.goto("/#page/" + host.id);
  const sheets = page.locator(".pm-document .notability-sheet");
  await expect(sheets).toHaveCount(3);
  for (const width of [1280, 600]) {
    await page.setViewportSize({ width, height: 850 });
    const gaps = await sheets.evaluateAll(elements => elements.slice(1).map((sheet, index) =>
      sheet.getBoundingClientRect().top - elements[index].getBoundingClientRect().bottom));
    expect(gaps).toEqual([0, 0]);
  }
  for (const [index, color] of [[0, [0, 0, 255]], [1, [255, 0, 0]]] as const) {
    const canvas = sheets.nth(index).locator("canvas[data-rendered]");
    await sheets.nth(index).scrollIntoViewIfNeeded();
    await expect(canvas).toHaveCount(1);
    expect(await canvas.evaluate(el => Array.from((el as HTMLCanvasElement).getContext("2d")!.getImageData(5, 5, 1, 1).data).slice(0, 3))).toEqual(color);
    await expect(sheets.nth(index).locator("canvas + svg path")).toHaveCount(1);
  }
  const last = sheets.last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toHaveCSS("background-color", "rgb(212, 235, 207)");
  await expect(last.locator(".notability-ruling")).toHaveAttribute("d", /h.*v/);
  await expect(last.locator("canvas")).toHaveCount(0);
});

test("the Handwriting command opens a note picker and restores the reader on reload", async ({ page, request }) => {
  const host = await (await request.post("/api/pages", {
    data: { title: "Insert handwriting", body: "Tail", syntax: { version: 1, variant: "notdown", extensions: {} } },
  })).json();
  await page.goto("/#page/" + host.id);
  await page.locator(".pm-document > p").last().click();
  await page.keyboard.press("End");
  await page.keyboard.type(" /handwriting");
  const chooser = page.waitForEvent("filechooser");
  await page.locator('[data-insert="handwriting"]').click();
  const picker = await chooser;
  expect(await picker.element().getAttribute("accept")).toBe(".note");
  await picker.setFiles({ name: "Session.note", mimeType: "application/octet-stream", buffer: note });
  const sheets = page.locator(".pm-document .pm-handwriting-block svg");
  await expect(sheets).toHaveCount(2);
  await page.keyboard.press("Control+s");
  await expect.poll(async () => (await (await request.get("/api/pages/" + host.id)).json()).body).toContain("Session.note");
  await page.reload();
  await expect(sheets).toHaveCount(2);
});

test("Notability folder imports keep parents and bytes, and a dropped block can read both pages", async ({
  page,
  request,
}) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "notdown-note-test-"));
  try {
    const folder = path.join(root, "Notability fixture"),
      sub = path.join(folder, "Course", "Seminar");
    await fs.mkdir(sub, { recursive: true });
    await fs.writeFile(path.join(sub, "Lecture.note"), note);
    const host = await (
      await request.post("/api/pages", {
        data: { title: "Handwriting host", body: "Before\n" },
      })
    ).json();
    await page.goto("/#page/" + host.id);
    async function importFolder() {
      await page.getByRole("button", { name: "Import", exact: true }).click();
      await page
        .getByRole("button", { name: "Import Notability notes" })
        .click();
      const dialog = page.getByRole("dialog", {
        name: "Import Notability notes",
      });
      await dialog.locator("input[webkitdirectory]").setInputFiles(folder);
      await dialog.getByRole("button", { name: "Import copies" }).click();
      await expect(dialog).toHaveCount(0);
    }
    await importFolder();
    const pages = await (await request.get("/api/pages")).json();
    const notebook = pages.find((p: any) => p.title === "Notability fixture");
    const course = pages.find(
      (p: any) => p.parent === notebook.id && p.title === "Course",
    );
    const seminar = pages.find(
      (p: any) => p.parent === course.id && p.title === "Seminar",
    );
    const lecture = pages.find(
      (p: any) => p.parent === seminar.id && p.title === "Lecture",
    );
    expect(seminar.body).toContain(lecture.id);
    const asset = /src="([^"]+)"/.exec(lecture.body)![1];
    expect(await (await request.get("/" + asset)).body()).toEqual(
      Buffer.from(note),
    );
    await importFolder();
    expect((await (await request.get("/api/pages")).json()).length).toBe(
      pages.length,
    );
    await page.goto("/#page/" + host.id);
    const editor = page.locator(".page-pane .ProseMirror").first();
    await expect(editor).toContainText("Before");
    await editor.evaluate((el, data) => {
      const transfer = new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(data)], "Lecture.note"));
      const box = el.firstElementChild!.getBoundingClientRect();
      el.dispatchEvent(
        new DragEvent("drop", {
          bubbles: true,
          cancelable: true,
          clientX: box.left + 4,
          clientY: box.top + 8,
          dataTransfer: transfer,
        }),
      );
    }, Array.from(note));
    const block = editor.locator(".pm-handwriting-block");
    const reader = block.getByRole("region", { name: "Handwriting" });
    await expect(block.locator("details, img, .pm-file-card")).toHaveCount(0);
    await expect(reader.locator("svg")).toHaveCount(2);
    await expect(reader.locator("svg").first().locator("path")).toHaveAttribute("stroke", "#ff0000ff");
    await reader.hover();
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => reader.evaluate(el => el.scrollTop)).toBeGreaterThan(0);
    await expect(reader.locator("svg").last().locator("path")).toHaveAttribute("stroke", "#0000ffff");
    await expect(block.locator("a[download]")).toHaveAttribute("href", asset);
    await page.keyboard.press("Control+s");
    await expect
      .poll(
        async () =>
          (await (await request.get("/api/pages/" + host.id)).json()).body,
      )
      .toContain(asset);
    await page.goto("/#page/" + lecture.id);
    await expect(editor.locator(".pm-handwriting-block svg path").first()).toBeVisible();
    expect((await (await request.get("/api/pages/" + lecture.id)).json()).revision).toBe(lecture.revision);
    const invalid = await request.post(
      "/api/import/notability/file?name=broken.note",
      {
        headers: { "Content-Type": "application/vnd.notability.note" },
        data: Buffer.from("not a note"),
      },
    );
    expect(invalid.status()).toBe(422);
  } finally {
    await fs.rm(root, { recursive: true, force: true });
  }
});
