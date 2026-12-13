---
name: notdown-notes
description: Search, cite and edit saved notes or database records in a paired Notdown desktop knowledge base.
---

Use the Notdown MCP tools. `list_vaults` identifies paired knowledge bases and their access. Pass the selected vault ID to every call that requests it. If no vault is paired, the user can enable **Workspace settings → Connections → AI assistants** in the intended Notdown desktop window.

Find notes with `search_pages`, then read the relevant page or section. Cite the page title and stable page ID or a Notdown internal reference. An outline returns revision-bound selectors for duplicate headings and the introduction before the first heading.

For a local edit, prepare `patch_page` from the revision actually read. A replacement matches the exact source of one complete top-level paragraph in the chosen section. Preserve the page's Markdown dialect, metadata and unknown syntax. `preview` returns the changed source slice. Use `update_page` for whole-page or metadata changes when that matches the request. Supplying its `properties` replaces the entire map.

Use `query_records` to get the data source schema and row revisions, then `update_cell` for an individual value. On a conflict, report the conflict ID and review both versions. After a lost write response, inspect the saved result before deciding whether any further write is needed.
