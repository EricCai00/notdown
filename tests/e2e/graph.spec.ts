import { test, expect } from "@playwright/test";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("notdown-sidebar-hidden", "[]"));
});

test("graph fills the workspace without page scrolling and restores other views", async ({ page, request }) => {
  const note = await (await request.post("/api/pages", { data: {
    title: `Graph layout ${Date.now()}`,
    body: Array.from({ length: 80 }, (_, i) => `Paragraph ${i + 1}`).join("\n\n"),
  } })).json();
  await page.goto(`/#page/${note.id}`);
  await expect(page.locator(".pm-document")).toBeVisible();
  await page.locator("#main").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await page.locator('[data-action="graph"]').click();
  const main = page.locator("#main");
  const canvas = page.locator(".graph-canvas");
  const checkLayout = async () => {
    await expect(canvas).toBeVisible();
    const workspace = (await main.boundingBox())!;
    const bounds = (await canvas.boundingBox())!;
    for (const property of ["x", "y", "width", "height"] as const)
      expect(bounds[property]).toBeCloseTo(workspace[property], 0);
    expect(await main.evaluate(el => ({
      x: el.scrollWidth - el.clientWidth,
      y: el.scrollHeight - el.clientHeight,
      top: el.scrollTop,
      overflow: getComputedStyle(el).overflow,
    }))).toEqual({ x: 0, y: 0, top: 0, overflow: "hidden" });
    await expect(page.locator(".library-intro")).toHaveCount(0);
    await expect(main.locator('[data-action="new"]')).toHaveCount(0);
    const tabs = (await page.locator(".library-toolbar .tabs").boundingBox())!;
    expect(tabs.x - workspace.x).toBeLessThanOrEqual(16);
    expect(tabs.y - workspace.y).toBeLessThanOrEqual(8);
    for (const selector of [".library-search", ".graph-toolbar", ".graph-footer"]) {
      const box = (await page.locator(selector).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(workspace.x);
      expect(box.x + box.width).toBeLessThanOrEqual(workspace.x + workspace.width + 1);
      expect(box.y).toBeGreaterThanOrEqual(workspace.y);
      expect(box.y + box.height).toBeLessThanOrEqual(workspace.y + workspace.height + 1);
    }
  };
  for (const viewport of [{ width: 1920, height: 1080 }, { width: 1440, height: 1000 }, { width: 750, height: 800 }, { width: 700, height: 800 }, { width: 390, height: 700 }, { width: 900, height: 480 }]) {
    await page.setViewportSize(viewport);
    await checkLayout();
    await page.getByText("Graph settings", { exact: true }).click();
    const panel = (await page.locator(".graph-settings > div").boundingBox())!;
    expect(panel.x).toBeGreaterThanOrEqual(0);
    expect(panel.x + panel.width).toBeLessThanOrEqual(viewport.width);
    expect(panel.y + panel.height).toBeLessThan(viewport.height);
    await page.getByLabel("Show labels").uncheck();
    await expect(page.locator(".graph-view")).toHaveClass(/hide-labels/);
    await page.getByLabel("Show labels").check();
    await page.getByText("Graph settings", { exact: true }).click();
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.locator('[data-action="sidebar"]').click();
  await checkLayout();
  const camera = page.locator(".graph-camera");
  const transform = await camera.getAttribute("transform");
  const box = (await canvas.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, -100);
  await expect(camera).not.toHaveAttribute("transform", transform!);
  await checkLayout();
  await page.screenshot({ path: "test-results/graph-full-workspace.png" });
  await page.locator('[data-library-view="gallery"]').click();
  await expect(main.getByRole("heading", { name: "Vault", exact: true })).toBeVisible();
  await expect(main.locator('[data-action="new"]')).toBeVisible();
  await expect(main).toHaveCSS("overflow", "auto");
  await main.locator(`[data-open="${note.id}"]`).click();
  await expect(page.locator(".pm-document")).toBeVisible();
  expect(await main.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
});

test("parent-child arrows are solid, ordinary links dashed, and child entries do not add duplicate lines", async ({ page, request }) => {
  const prefix = `Graph edge types ${Date.now()}`;
  const create = async (title: string, parent?: string) => {
    const response = await request.post("/api/pages", { data: { title, parent, bodyFormat: "notion-markdown", syntax: { version: 1, variant: "notdown", extensions: {} } } });
    expect(response.ok()).toBeTruthy();
    return response.json();
  };
  const parent = await create(prefix + " Parent");
  const child = await create(prefix + " Child", parent.id);
  const target = await create(prefix + " Reference");
  expect((await request.put(`/api/pages/${parent.id}`, { data: { baseRevision: parent.revision, body: `<page role="child" url="#page/${child.id}">Child</page>\n\n[Reference](#page/${target.id})` } })).ok()).toBeTruthy();
  await page.goto("/#vault/graph");
  await page.getByRole("textbox", { name: "Filter pages" }).fill(prefix);
  const graph = page.locator(".graph-view");
  await expect(graph.locator(".graph-node")).toHaveCount(3);
  await expect(graph.locator(".graph-edge")).toHaveCount(2);
  await expect(graph.locator(".parent-edge")).toHaveAttribute("data-target", child.id);
  await expect(graph.locator(".link-edge")).toHaveAttribute("data-target", target.id);
  expect(await graph.locator(".parent-edge").evaluate(element => getComputedStyle(element).strokeDasharray)).toBe("none");
  expect(await graph.locator(".link-edge").evaluate(element => getComputedStyle(element).strokeDasharray)).not.toBe("none");
  await expect(graph.locator(".graph-legend")).toHaveText("Parent → child Page links → target");
  await page.screenshot({ path: "test-results/graph-edge-types.png" });
});

test("graph animates, drags without navigation, highlights neighbors, pans and zooms", async ({
  page,
  request,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const prefix = `Graph-${Date.now()}`;
  const create = async (title: string, body = "", parent?: string) =>
    (
      await request.post("/api/pages", {
        data: {
          title,
          body,
          parent,
          bodyFormat: "notion-markdown",
          syntax: { version: 1, variant: "notdown", extensions: {} },
        },
      })
    ).json();
  const neighbor = await create(`${prefix} Neighbor`);
  const hub = await create(
    `${prefix} Hub`,
    `<page url="#page/${neighbor.id}">Neighbor</page>`,
  );
  const child = await create(
    `${prefix} Child`,
    `<page url="#page/${hub.id}">Link back to parent</page>`,
    hub.id,
  );
  const isolated = await create(`${prefix} Isolated`);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/#vault/graph");
  await page.getByRole("textbox", { name: "Filter pages" }).fill(prefix);
  const graph = page.locator(".graph-view");
  const node = page.locator(`[data-graph-node="${hub.id}"]`);
  const neighborNode = page.locator(`[data-graph-node="${neighbor.id}"]`);
  const isolatedNode = page.locator(`[data-graph-node="${isolated.id}"]`);
  await expect(graph.locator(".graph-node")).toHaveCount(4);
  await expect(graph.locator(".parent-edge")).toHaveCount(1);
  await expect(graph.locator(".parent-edge")).toHaveAttribute(
    "data-source",
    hub.id,
  );
  await expect(graph.locator(".parent-edge")).toHaveAttribute(
    "data-target",
    child.id,
  );
  await expect(
    graph.locator(
      `.link-edge[data-source="${hub.id}"][data-target="${neighbor.id}"]`,
    ),
  ).toHaveCount(1);
  const backLink = graph.locator(
    `.link-edge[data-source="${child.id}"][data-target="${hub.id}"]`,
  );
  await expect(backLink).toHaveCount(1);
  const initial = await node.getAttribute("transform");
  await expect.poll(() => node.getAttribute("transform")).not.toBe(initial);
  // Wait for natural cooling before measuring a user-driven displacement.
  await page.waitForTimeout(5000);
  expect(await graph.evaluate((root) => {
    const edge = root.querySelector<SVGLineElement>(".parent-edge")!;
    const child = root.querySelector<SVGAElement>(`[data-graph-node="${edge.dataset.target}"]`)!;
    const position = child.transform.baseVal.getItem(0).matrix;
    const headDistance = Math.hypot(edge.x2.baseVal.value - position.e, edge.y2.baseVal.value - position.f);
    const tailDistance = Math.hypot(edge.x1.baseVal.value - position.e, edge.y1.baseVal.value - position.f);
    return edge.getAttribute("marker-end") === "url(#graph-arrow)" && headDistance < 25 && headDistance < tailDistance;
  })).toBe(true);
  await node.locator(".graph-dot").hover();
  await expect(node).toHaveClass(/is-active/);
  await expect(isolatedNode).toHaveClass(/is-muted/);
  await expect(neighborNode).not.toHaveClass(/is-muted/);
  const beforeNeighbor = await neighborNode.getAttribute("transform");
  const dot = await node.locator(".graph-dot").boundingBox();
  const before = await node.getAttribute("transform");
  await page.mouse.move(dot!.x + dot!.width / 2, dot!.y + dot!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    dot!.x + dot!.width / 2 + 100,
    dot!.y + dot!.height / 2 + 50,
    { steps: 12 },
  );
  await expect(node).not.toHaveAttribute("transform", before!);
  await expect
    .poll(() => neighborNode.getAttribute("transform"))
    .not.toBe(beforeNeighbor);
  await page.mouse.up();
  await expect(page).toHaveURL(/#vault\/graph$/);
  const released = await node.getAttribute("transform");
  await expect.poll(() => node.getAttribute("transform")).not.toBe(released);

  const canvas = graph.locator(".graph-canvas");
  const camera = graph.locator(".graph-camera");
  const rect = await canvas.boundingBox();
  const cameraBefore = await camera.getAttribute("transform");
  await page.mouse.move(rect!.x + 10, rect!.y + 10);
  await page.mouse.down();
  await page.mouse.move(rect!.x + 70, rect!.y + 50, { steps: 5 });
  await page.mouse.up();
  await expect(camera).not.toHaveAttribute("transform", cameraBefore!);
  await graph.getByRole("button", { name: "Fit graph" }).click();
  const zoomAnchor = await node.locator(".graph-dot").boundingBox();
  await page.mouse.move(
    zoomAnchor!.x + zoomAnchor!.width / 2,
    zoomAnchor!.y + zoomAnchor!.height / 2,
  );
  const pan = await camera.getAttribute("transform");
  await page.mouse.wheel(0, -200);
  await expect.poll(() => camera.getAttribute("transform")).not.toBe(pan);
  const zoomedDot = await node.locator(".graph-dot").boundingBox();
  const fromX = zoomedDot!.x + zoomedDot!.width / 2,
    fromY = zoomedDot!.y + zoomedDot!.height / 2;
  await page.mouse.move(fromX, fromY);
  await page.mouse.down();
  // Pointer-down pins the node; measure after that so an in-flight physics tick
  // between the initial measurement and the press isn't mistaken for drag drift.
  const heldDot = await node.locator(".graph-dot").boundingBox();
  await page.mouse.move(fromX - 60, fromY - 40, { steps: 5 });
  const movedDot = await node.locator(".graph-dot").boundingBox();
  expect(movedDot!.x - heldDot!.x).toBeCloseTo(-60, 0);
  expect(movedDot!.y - heldDot!.y).toBeCloseTo(-40, 0);
  await page.mouse.up();
  await graph.getByRole("button", { name: "Fit graph" }).click();
  await graph.getByText("Graph settings", { exact: true }).click();
  const forceBefore = await neighborNode.getAttribute("transform");
  await graph.getByRole("slider", { name: "Repel force" }).fill("800");
  await expect
    .poll(() => neighborNode.getAttribute("transform"))
    .not.toBe(forceBefore);
  await graph.getByLabel("Show arrows").uncheck();
  await expect(graph.locator(".graph-edge").first()).toHaveAttribute(
    "marker-end",
    "none",
  );
  await graph.getByText("Graph settings", { exact: true }).click();
  await page.waitForTimeout(5000);
  await graph.getByRole("button", { name: "Fit graph" }).click();
  await node.locator(".graph-dot").hover();
  await page.screenshot({ path: "test-results/graph-interaction.png" });
  const detachedNode = await node.elementHandle();
  await node.locator(".graph-dot").click();
  await expect(page).toHaveURL(new RegExp(`#page/${hub.id}$`));
  await expect(graph).toHaveCount(0);
  const detachedPosition = await detachedNode!.getAttribute("transform");
  await page.waitForTimeout(100);
  expect(await detachedNode!.getAttribute("transform")).toBe(detachedPosition);
  expect(errors).toEqual([]);
  // The interaction has no storage side effects.
  for (const original of [hub, neighbor, child, isolated]) {
    const saved = await (await request.get(`/api/pages/${original.id}`)).json();
    expect(saved.revision).toBe(original.revision);
  }
});

test("graph handles reduced motion, keyboard opening, empty filters and remounting", async ({
  page,
  request,
}) => {
  const note = await (
    await request.post("/api/pages", {
      data: { title: `Graph keyboard ${Date.now()}`, body: "Keep pending" },
    })
  ).json();
  await page.goto(`/#page/${note.id}`);
  const paragraph = page
    .locator(".pm-document > p")
    .filter({ hasText: "Keep pending" });
  await paragraph.click();
  await page.keyboard.press("End");
  await page.keyboard.insertText(" graph input");
  await page.locator('[data-action="graph"]').click();
  await expect(page.locator(".graph-view")).toBeVisible();
  expect(
    (await (await request.get(`/api/pages/${note.id}`)).json()).body,
  ).toContain("graph input");
  await page
    .getByRole("textbox", { name: "Filter pages" })
    .fill("no-such-graph-xyz");
  await expect(page.locator("#library-results")).toHaveText(
    "No matching pages.",
  );
  await page.getByRole("textbox", { name: "Filter pages" }).fill(note.title);
  const node = page.locator(`[data-graph-node="${note.id}"]`);
  await expect(node).toBeVisible();
  const position = await node.getAttribute("transform");
  await page.waitForTimeout(150);
  await expect(node).toHaveAttribute("transform", position!);
  await page.setViewportSize({ width: 700, height: 800 });
  await expect(node).toBeVisible();
  expect(
    await page
      .locator(".graph-canvas")
      .evaluate((el) => el.getBoundingClientRect().right),
  ).toBeLessThanOrEqual(700);
  await page.locator(".graph-canvas").focus();
  const before = await page.locator(".graph-camera").getAttribute("transform");
  await page.keyboard.press("+");
  await expect(page.locator(".graph-camera")).not.toHaveAttribute(
    "transform",
    before!,
  );
  await node.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`#page/${note.id}$`));
});
