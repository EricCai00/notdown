import { searchPages, searchTerms } from "../src/features/pages/page-search.js";
import { PageBacklinks } from "../src/features/pages/page-backlinks.js";
import { documentMetadata } from "../src/features/metadata/document-metadata.js";
import { validSyntax } from "../src/markdown-engine/config.js";
import { VaultError, type createVault, type Page } from "./vault.js";
import { agentTools, type AgentTool } from "./agent-tools.js";
import { pageSections, prepareSectionEdit, selectSection } from "./agent-sections.js";

function windowOf<T>(items: T[], offset = 0, limit = 20) {
  const next = offset + limit;
  return { items: items.slice(offset, next), total: items.length, nextOffset: next < items.length ? next : null };
}
function summary({ body: _body, ...page }: Page) { return page; }
function searchHit(page: Page, terms: string[]) {
  const { id, title, revision, body } = page;
  const lower = body.toLocaleLowerCase();
  const hit = terms.map(term => lower.indexOf(term)).filter(i => i >= 0).sort((a, b) => a - b)[0];
  if (hit === undefined) return { id, title, revision, snippet: "" };
  const snippet = body.slice(Math.max(0, hit - 50), hit + 150);
  try {
    const section = pageSections(page).sections.reverse().find(s => s.start <= hit && hit < s.end);
    return { id, title, revision, snippet, ...(section ? { section: section.selector, heading: section.title } : {}) };
  } catch (error) {
    // A literal hit remains useful even when the codec cannot guarantee a section boundary.
    if (!(error instanceof VaultError) || error.status !== 422) throw error;
    return { id, title, revision, snippet };
  }
}

type Snapshot = Pick<Page, "id" | "revision" | "body" | "bodyFormat" | "syntax">;
export function createAgentService(vault: ReturnType<typeof createVault>) {
  const backlinks = new PageBacklinks();
  // A concurrent patch must be prepared on exactly the bytes the agent read.
  const originals = new Map<string, Snapshot>();
  let bytes = 0;
  function remember(page: Page) {
    const key = page.id + ":" + page.revision;
    if (originals.has(key)) return;
    const { id, revision, body, syntax, bodyFormat } = page;
    originals.set(key, { id, revision, body, syntax, bodyFormat });
    bytes += body.length * 2;
    while (originals.size > 128 || bytes > 24 * 1024 * 1024) {
      const [old, snapshot] = originals.entries().next().value!;
      bytes -= snapshot.body.length * 2;
      originals.delete(old);
    }
  }
  async function original(id: string, revision: string): Promise<Snapshot> {
    const current = await vault.get(id, { activeOnly: true });
    if (current.databaseProxy) throw new VaultError(422, "Use the database tools for a database host.");
    if (current.revision === revision) return current;
    const cached = originals.get(current.id + ":" + revision);
    if (cached) return cached;
    try {
      const record = await vault.history.read(current.id, revision);
      const metadata = { ...record.metadata, ...documentMetadata(record.source).values };
      return { id: current.id, revision, body: record.source, bodyFormat: metadata.bodyFormat === "notion-markdown" ? "notion-markdown" : "markdown", syntax: validSyntax(metadata.syntax) ? metadata.syntax : undefined };
    } catch (error) {
      if (!(error instanceof VaultError && error.status === 404)) throw error;
      throw new VaultError(412, "The original read is no longer available. Read the page and review the intended patch again.", { baseRevision: revision });
    }
  }
  return async function invoke(name: AgentTool, raw: unknown): Promise<Record<string, unknown>> {
    switch (name) {
      case "list_pages": {
        const { offset, limit } = agentTools[name].schema.parse(raw);
        const pages = await vault.list();
        const { items, ...cursor } = windowOf(pages, offset, limit ?? (offset === undefined ? pages.length : 20));
        return { pages: items.map(summary), ...cursor };
      }
      case "search_pages": {
        const { query, offset, limit } = agentTools[name].schema.parse(raw);
        const terms = searchTerms(query);
        const { items, ...cursor } = windowOf(searchPages(await vault.list(), query), offset, limit);
        return { pages: items.map(page => searchHit(page, terms)), ...cursor };
      }
      case "read_page": {
        const { id, view, section } = agentTools[name].schema.parse(raw);
        const page = await vault.get(id);
        remember(page);
        if ((view ?? "full") === "full" && section === undefined) return { page };
        const { sections } = pageSections(page);
        if (view === "outline" && section === undefined) return { page: summary(page), sections };
        if (section === undefined || view === "outline") throw new VaultError(400, "Choose a section from the outline.");
        const selected = selectSection(sections, section);
        return { page: summary(page), section: selected, markdown: page.body.slice(selected.start, selected.end) };
      }
      case "create_page": return { page: await vault.create(agentTools[name].schema.parse(raw)) };
      case "update_page": {
        const { id, baseRevision, ...fields } = agentTools[name].schema.parse(raw);
        return { page: await vault.update(id, fields, baseRevision) };
      }
      case "patch_page": {
        const input = agentTools[name].schema.parse(raw);
        const base = await original(input.id, input.baseRevision);
        const { body, change } = prepareSectionEdit(base, input);
        if (input.preview) return { id: base.id, baseRevision: base.revision, change, preview: true };
        const saved = await vault.update(base.id, { body }, base.revision);
        remember(saved);
        return { id: saved.id, revision: saved.revision, change };
      }
      case "get_backlinks": {
        const { id, offset, limit } = agentTools[name].schema.parse(raw);
        const target = await vault.get(id, { activeOnly: true });
        const incoming = await backlinks.incoming(await vault.list(), target);
        const { items, ...cursor } = windowOf(incoming ?? [], offset, limit);
        return { pages: items.map(({ id, title, revision }) => ({ id, title, revision })), ...cursor };
      }
      case "list_data_sources": {
        const { offset, limit } = agentTools[name].schema.parse(raw);
        const { items, ...cursor } = windowOf(await vault.databases.listSources(), offset, limit);
        return { sources: items, ...cursor };
      }
      case "query_records": {
        const { sourceId, query, offset, limit } = agentTools[name].schema.parse(raw);
        const source = await vault.databases.getSource(sourceId);
        const records = (await vault.list()).filter(p => p.dataSourceId === sourceId);
        const { items, ...cursor } = windowOf(query ? searchPages(records, query) : records, offset, limit);
        return { sourceId, schemaRevision: source.revision, properties: source.properties, records: items.map(summary), ...cursor };
      }
      case "update_cell": {
        const { sourceId, pageId, ...input } = agentTools[name].schema.parse(raw);
        return { page: await vault.databases.updateCell(sourceId, pageId, input) };
      }
    }
  };
}
