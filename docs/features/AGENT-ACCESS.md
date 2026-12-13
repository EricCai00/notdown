# Local AI assistant access

**English** · [简体中文](AGENT-ACCESS.zh-CN.md)

Connect Codex and other local MCP clients to saved notes in a Notdown desktop vault. Open the intended vault and choose **Workspace settings → Connections → AI assistants**. Choose **Read notes** for research or **Read and write** for editing. Choose **Disabled** to revoke access. Each vault starts disabled. The permission applies to local clients running as your OS user.

## Connect a client

- **Codex with one vault.** Choose **Copy Codex configuration**, add the TOML to your Codex configuration and start a new chat. Each vault has its own server name. The copied command uses the desktop application's runtime.
- **Another stdio client.** Choose **Copy MCP configuration**. Merge the named server into your client's `mcpServers`. Preserve its command, arguments and environment. A pinned connection only addresses its original vault.
- **Codex plugin with multiple vaults.** With Node.js 24 on the client, register the bundled `resources/agent-marketplace` directory from the desktop installation as a local Codex marketplace. The following commands build and install the same plugin from a source checkout.

```sh
npm run mcp:build
codex plugin marketplace add ./.run/agent-marketplace
codex plugin add notdown@notdown-local
```

Start a new Codex chat and select Notdown. The plugin includes the stdio bridge and the `notdown-notes` skill. Ask it to list paired vaults, then name the one you intend to use. For example, “Find notes about WebDAV conflicts in my work vault and add the decisions, with source references, to the Conflict handling section of Sync design.”

Keep the vault open. Hiding the desktop window in the tray keeps its service available. Quitting the app takes it offline. Reopening a paired vault renews the session credential. Pairing information lives in the desktop user profile outside the vault. The assistant sees saved content. Unsaved editor input stays with its window. Notes returned to a cloud model are processed by that model's provider.

## Tools

| Tools | Behavior |
| --- | --- |
| `list_vaults` | Desktop transport only. Lists paired vault IDs, names, access and availability. The multi-vault plugin requires an explicit `vaultId` on subsequent calls. |
| `search_pages`, `list_pages` | Search titles, text and properties or browse page metadata. Body matches include short snippets and a section selector when available. Paged tools accept `offset` and `limit` and return `nextOffset`. |
| `read_page`, `get_backlinks` | Read the full saved Markdown, its heading outline or a section. Backlinks use the vault's link resolution. |
| `create_page`, `update_page` | Create a page, or update fields using the original `baseRevision`. Supplying `properties` replaces the complete map. |
| `patch_page` | Use an outline selector or unique heading title. Append to a section or replace a unique top-level paragraph using its exact source. Set `preview: true` to see the removed and inserted text. |
| `list_data_sources`, `query_records`, `update_cell` | Read data source schemas and records. Edit one cell with its record revision and `schemaRevision`. |

A section includes its subheadings up to the next heading of equal or higher rank. The introduction precedes the first top-level heading. The outline uses headings that the page dialect recognizes at the document root. A source range that cannot be verified yields an error. The editor preserves the bytes outside a successful patch.

A stale write returns a conflict for review. A section patch uses the original read to construct its proposed version. If the original has expired from both the service cache and vault history, read again and review the patch. A lost write response requires checking what was saved before retrying.

## Development

Start the local API against a test vault with `npm start`, then configure a stdio client to run `node --import tsx server/mcp.ts` in the repository directory. The development bridge uses `NOTE_API_URL` (default `http://127.0.0.1:4318`). Launching it with `--desktop` selects desktop pairing instead. This integration provides local access. Hosted ChatGPT requires a separately configured remote connection.
