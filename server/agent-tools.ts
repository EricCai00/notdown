import { z } from "zod";
import { dialects } from "../src/markdown-engine/config.js";

const id = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/);
const revision = z.string().regex(/^[a-f0-9]{64}$/);
const pagination = { offset: z.number().int().min(0).optional(), limit: z.number().int().min(1).max(100).optional() };
const fields = {
  title: z.string().min(1).max(500).optional(),
  parent: id.nullable().optional(),
  icon: z.string().max(100).optional(),
  properties: z.record(z.string(), z.unknown()).optional().describe("If supplied, replaces the complete properties map."),
  body: z.string().optional().describe("Complete original Markdown, including any YAML or Pandoc title block. Preserve unknown markup and the page's dialect."),
  bodyFormat: z.enum(["markdown", "notion-markdown"]).optional(),
  syntax: z.object({
    version: z.literal(1), variant: z.enum(dialects.map(v => v.id)),
    extensions: z.record(z.string().regex(/^[a-z][a-z_0-9]{0,100}$/), z.boolean()),
  }).passthrough().nullable().optional(),
};

function tool<S extends z.ZodRawShape>(access: "read" | "write", description: string, shape: S) {
  return { access, description, schema: z.strictObject(shape) };
}

export const agentTools = {
  list_pages: tool("read", "List page metadata and revisions. Supply a limit to page through a large vault.", pagination),
  search_pages: tool("read", "Search titles, text and properties with literal words or quoted phrases. Returns ranked matches, snippets and page IDs.", {
    query: z.string().trim().min(1).max(500), ...pagination,
  }),
  read_page: tool("read", "Read the saved Markdown and revision, or request an outline or one section. Use the section selector returned by the outline, or an unambiguous heading title.", {
    id, view: z.enum(["full", "outline", "section"]).optional(), section: z.string().min(1).max(1000).optional(),
  }),
  create_page: tool("write", "Create a Markdown page and return its ID and revision. After a lost response, search before creating again.", fields),
  update_page: tool("write", "Update selected fields using the revision originally read. For local edits to the body prefer patch_page. Review any returned conflict.", {
    id, baseRevision: revision, ...fields,
  }),
  patch_page: tool("write", "Append Markdown at the end of a section or replace one complete, unique top-level paragraph. Supply its exact original text for replace. Preview returns the local change without saving.", {
    id, baseRevision: revision, section: z.string().min(1).max(1000), operation: z.enum(["append", "replace"]),
    markdown: z.string().max(2_000_000), expectedText: z.string().min(1).max(2_000_000).optional(), preview: z.boolean().optional(),
  }),
  get_backlinks: tool("read", "List active pages linking to a page using Notdown's internal reference resolution.", { id, ...pagination }),
  list_data_sources: tool("read", "List accessible database data sources, owners, record counts and revisions.", pagination),
  query_records: tool("read", "Read the schema and a page of records from one data source. Optionally search within the source.", {
    sourceId: id, query: z.string().trim().min(1).max(500).optional(), ...pagination,
  }),
  update_cell: tool("write", "Edit one database cell with the record and data source revisions returned by query_records.", {
    sourceId: id, pageId: id, propertyId: z.string().min(1).max(500), value: z.json(), baseRevision: revision, schemaRevision: revision,
  }),
};
export type AgentTool = keyof typeof agentTools;
export function isAgentTool(name: string): name is AgentTool { return Object.hasOwn(agentTools, name); }
