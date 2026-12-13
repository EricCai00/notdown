import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { agentTools, type AgentTool } from "./agent-tools.js";
import { defaultAgentDirectory, knownConnections, readConnection, verifyConnection } from "./agent-connections.js";

function localApiOrigin(raw: string) {
  const url = new URL(raw);
  if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash || url.pathname !== "/")
    throw new Error("NOTE_API_URL must be a loopback HTTP(S) origin, e.g. http://127.0.0.1:4318");
  if (url.hostname === "localhost") url.hostname = "127.0.0.1";
  return url.origin;
}
function result(payload: Record<string, unknown>, isError = false): CallToolResult {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], structuredContent: payload, ...(isError ? { isError: true } : {}) };
}
type Target = { origin: string } | { directory: string; pinnedId?: string };
function noteServer(target: Target) {
  const server = new McpServer({ name: "notdown-notes", version: "0.2.0" }, { instructions:
    "Search for saved notes, read the relevant page or section, and use the original revision to patch it. Review any retained conflict before writing again." });
  const readonlyHints = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  if ("directory" in target) {
    server.registerTool("list_vaults", { description: "List vaults paired in Notdown desktop, access and availability. Choose the user's intended vault ID for later calls.", inputSchema: {}, annotations: readonlyHints },
      async (_args, extra) => {
        try {
          const entries = target.pinnedId ? [await readConnection(target.directory, target.pinnedId)].filter(c => !!c) : await knownConnections(target.directory);
          const vaults = await Promise.all(entries.map(async c => {
            const online = await verifyConnection(c, extra.signal).then(() => true, () => false);
            return { id: c.id, name: c.name, access: c.access, online };
          }));
          return result({ vaults });
        } catch (error) { return result({ error: String(error) }, true); }
      });
  }
  const chooseVault = "directory" in target && !target.pinnedId;
  for (const name of Object.keys(agentTools) as AgentTool[]) {
    const tool = agentTools[name];
    const schema: z.ZodRawShape = chooseVault ? { ...tool.schema.shape, vaultId: z.string().regex(/^[0-9a-f]{32}$/).describe("Paired vault ID from list_vaults") } : tool.schema.shape;
    server.registerTool(name, {
      description: tool.description, inputSchema: schema,
      annotations: tool.access === "read" ? readonlyHints : { readOnlyHint: false, destructiveHint: name !== "create_page", idempotentHint: false, openWorldHint: false },
    }, async (input, extra) => {
      const { vaultId, ...args } = input;
      let origin: string;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      try {
        if ("directory" in target) {
          const connection = await readConnection(target.directory, target.pinnedId ?? String(vaultId));
          if (!connection) return result({ status: 403, error: "Access is disabled. Choose AI assistants in the vault's connection settings." }, true);
          if (tool.access === "write" && connection.access !== "write") return result({ status: 403, error: "This knowledge base is paired for reading only." }, true);
          await verifyConnection(connection, extra.signal);
          origin = connection.origin;
          headers.Authorization = "Bearer " + connection.secret;
        } else origin = target.origin;
      } catch { return result({ status: 503, error: "The paired vault is unavailable. Open it in Notdown and check AI access." }, true); }
      try {
        const response = await fetch(origin + "/api/agent/" + name, { method: "POST", headers, body: JSON.stringify(args),
          redirect: "error", signal: AbortSignal.any([extra.signal, AbortSignal.timeout(30_000)]) });
        const payload = await response.json();
        if (response.ok) return result(payload);
        return result({ ...payload, status: response.status, ...(response.status === 409 ? {
          instruction: "Review the conflict and original proposal. Do not retry automatically with a newer revision.",
        } : {}) }, true);
      } catch (error) {
        return result({ error: error instanceof Error ? error.message : String(error),
          instruction: tool.access === "read" ? "Verify the local API is running, then retry the read." : "The write outcome is unknown. Read or search before any retry." }, true);
      }
    });
  }
  return server;
}

/** Source/development entry, kept for clients configured with the local page API. */
export function createNoteMcpServer(apiUrl = process.env.NOTE_API_URL ?? "http://127.0.0.1:4318") {
  return noteServer({ origin: localApiOrigin(apiUrl) });
}
export function createDesktopMcpServer(directory = defaultAgentDirectory(), pinnedId?: string) {
  if (pinnedId !== undefined && !/^[0-9a-f]{32}$/.test(pinnedId)) throw new Error("Invalid paired vault ID.");
  return noteServer({ directory, pinnedId });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const { values } = parseArgs({ options: { desktop: { type: "boolean" }, vault: { type: "string" }, connections: { type: "string" } } });
    if (!values.desktop && (values.vault || values.connections)) throw new Error("Pairing options require --desktop.");
    const server = values.desktop ? createDesktopMcpServer(values.connections, values.vault) : createNoteMcpServer();
    await server.connect(new StdioServerTransport());
  } catch (error) { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; }
}
