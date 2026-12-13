import { createHash } from "node:crypto";
import { z } from "zod";
import { syntaxFormat } from "../src/markdown-engine/config";
import { stablePageUuid } from "../src/vault/page-id";
import { escapeXml } from "../src/document/notion-syntax";
import { VaultError, type createVault } from "./vault";
import { appendChildPageEntries } from "../src/features/pages/child-page-entries";
import type { Page } from "./vault";
import type { ImportPlan } from "./markdown-import";

const relative = z
  .string()
  .min(1)
  .max(1000)
  .refine((s) =>
    s
      .split("/")
      .every(
        (part) =>
          part &&
          part !== ".." &&
          part !== "." &&
          !/[\\:\u0000-\u001f]/.test(part),
      ),
  );
const selection = z.object({
  folder: z.string().min(1).max(200).nullable(),
  notes: z
    .array(
      z.object({
        path: relative.refine((s) => /\.note$/i.test(s)),
        asset: z.string().regex(/^assets\/[0-9a-f-]{36}\.note$/),
      }),
    )
    .min(1)
    .max(2000),
});
export function prepareNotabilityPages(existing: Page[], input: unknown) {
  const parsed = selection.safeParse(input);
  if (!parsed.success)
    throw new VaultError(400, "Invalid Notability import selection.");
  const { folder, notes } = parsed.data;
  notes.sort((a, b) => a.path.localeCompare(b.path));
  if (new Set(notes.map((n) => n.path)).size !== notes.length)
    throw new VaultError(400, "Duplicate Notability path.");
  const id = createHash("sha256")
    .update(JSON.stringify(["notability-pages-v1", folder, notes]))
    .digest("hex");
  const plan: ImportPlan = {
    id,
    name: folder || "Notability",
    pages: [],
    assets: [],
    originals: [],
    errors: [],
    warnings: [],
  };
  const syntax = { version: 1, variant: "notdown", extensions: {} } as const;
  const pages = new Map(existing.map((page) => [page.id, page]));
  const folders = new Map<string, string>();
  const ids: string[] = [];
  function add(
    key: string,
    path: string,
    title: string,
    parent: string | null,
    source: string,
    icon: string,
  ) {
    const pageId = stablePageUuid(
      JSON.stringify(["notability-v1", folder, key]),
    );
    if (pages.get(pageId)?.trashed)
      throw new VaultError(
        409,
        "An imported page is in Trash. Restore it before reimporting.",
      );
    if (!pages.has(pageId))
      plan.pages.push({
        id: pageId,
        path,
        source,
        metadata: {
          id: pageId,
          title,
          parent,
          icon,
          properties: {},
          bodyFormat: syntaxFormat(syntax),
          syntax,
        },
      });
    return pageId;
  }
  function directory(path: string): string | null {
    if (!folder) return null;
    const found = folders.get(path);
    if (found) return found;
    const cut = path.lastIndexOf("/");
    const parent = path ? directory(cut < 0 ? "" : path.slice(0, cut)) : null;
    const pageId = add(
      "folder/" + path,
      path,
      path ? path.slice(cut + 1) : folder,
      parent,
      "",
      "folder",
    );
    folders.set(path, pageId);
    return pageId;
  }
  for (const note of notes) {
    const cut = note.path.lastIndexOf("/");
    const name = note.path.slice(cut + 1);
    const parent = directory(cut < 0 ? "" : note.path.slice(0, cut));
    const source = `<file src="${note.asset}">${escapeXml(name)}</file>\n`;
    ids.push(
      add(
        "note/" + note.path + "/" + note.asset,
        note.path,
        name.replace(/\.note$/i, ""),
        parent,
        source,
        "file-text",
      ),
    );
  }
  const entries = plan.pages.map((p) => ({
    id: p.id,
    title: String(p.metadata.title),
    parent: p.metadata.parent,
  }));
  for (const target of plan.pages) {
    const children = entries.filter((entry) => entry.parent === target.id);
    if (children.length)
      target.source = appendChildPageEntries(
        { id: target.id, body: target.source, syntax },
        children,
        entries,
      ).body;
  }
  plan.id = createHash("sha256")
    .update(id + plan.pages.map((p) => p.id).join(","))
    .digest("hex");
  return {
    plan,
    pageIds: folder ? [folders.get("")!, ...ids] : ids,
    assets: new Set(notes.map((n) => n.asset)),
  };
}

export async function importNotabilityPages(
  vault: ReturnType<typeof createVault>,
  input: unknown,
) {
  const { plan, pageIds, assets } = prepareNotabilityPages(
    await vault.list({ includeTrashed: true }),
    input,
  );
  for (const asset of assets) await vault.assetInfo(asset);
  if (plan.pages.length) await vault.importBatch(plan);
  return { pageIds };
}
