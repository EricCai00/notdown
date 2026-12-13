import { validateDatabaseDocument, type DatabaseDocument, type DatabaseFileChange } from "./database-files";
import { Buffer } from "buffer";
import { parseDocument, isMap } from "yaml";
import { archivePath } from "./archive";
import { hashBytes, randomUUID } from "./crypto";
import { VaultError, assertId, type Page, type PageInput } from "./vault";
import type { VaultPlatform, StorageError } from "./platform";
import { externalKey, type ExternalObservation } from "../features/references/external-entity";
import { absent, itemRevision, sameItem, stateRevision, validateItem, type PageSyncStatus, type SyncItem, type SyncState, type SyncConflict, type SyncApply } from "../sync/protocol";

type StoredPage = { page: Page; source: string; filePath: string; metadata: Record<string, unknown> };
type Index = { version: 1; pages: Record<string, Record<string, unknown>>; [key: string]: unknown };
type Host = {
  databaseDocuments(): Promise<DatabaseDocument[]>;
  databaseDocument(id: string): DatabaseDocument | undefined;
  navigationEntry(id: string): Promise<{ stored: StoredPage; index: Index }>;
  portableMetadata(id: string, value: Record<string, unknown>): Record<string, unknown>;
  projectPageMetadata(id: string, value: Record<string, unknown>): Promise<Record<string, unknown>>;
  expandMetadata(files: DatabaseFileChange[]): Promise<DatabaseFileChange[]>;
  root: string; platform: VaultPlatform;
  serialize<T>(operation: () => Promise<T>): Promise<T>;
  prepareRead(): Promise<void>;
  scan(): Promise<Map<string, StoredPage>>;
  readMetadata(): Promise<Index>;
  safeDirectory(directory: string): Promise<void>;
  atomicWrite(file: string, data: string | Buffer, expected?: string | null): Promise<void>;
  decode(source: string, file: string, metadata: Record<string, unknown>): StoredPage;
  encode(previous: StoredPage | undefined, id: string, input: PageInput): { source: string; metadata: Record<string, unknown> };
  snapshot(page: StoredPage): Promise<void>;
  pageConflict(current: StoredPage, incoming: SyncItem, conflict: SyncConflict): Promise<void>;
};
type FileChange = { path: string; before: string | null; after: string | null };
type Snapshot = { before: SyncItem; after: SyncItem };
type Change = { path: string; bytes: Buffer | null; expected: Buffer | null };
type WriteBatch = { pages: Map<string, StoredPage>; index: Index; changes: Change[]; snapshots: Snapshot[]; previous: StoredPage[]; metadataChanged: boolean };
const object = (v: unknown): v is Record<string, any> => !!v && typeof v === "object" && !Array.isArray(v);
const own = (v: object, key: string) => Object.prototype.hasOwnProperty.call(v, key);
const resourceGroups = ["databases", "dataSources", "views", "databaseFiles", "assets", "externalEntities"];
const resourceData = (group: string, record: unknown) => ["databases", "dataSources", "views"].includes(group) && object(record)
  ? Object.fromEntries(Object.entries(record).filter(([field]) => field !== "revision")) : record;
export const syncLocalPath = ".notdown/sync";
export const isSyncLocalFile = (file: string) => file.toLowerCase() === syncLocalPath || file.toLowerCase().startsWith(`${syncLocalPath}/`);

/** Only createVault constructs this adapter. All public writes use its lock and compare-and-swap. */
export function createVaultSyncStore(host: Host) {
  const { fs, path } = host.platform, root = host.root;
  const local = path.join(root, ".notdown", "sync");
  const history = path.join(root, ".history", "sync");
  const journal = path.join(history, "pending.json");
  const conflictDir = path.join(history, "conflicts");
  let contentGeneration = 0;
  async function ready() {
    await host.safeDirectory(path.join(root, ".notdown")); await host.safeDirectory(local);
    await host.safeDirectory(path.join(root, ".history")); await host.safeDirectory(history);
    await host.safeDirectory(conflictDir);
  }
  async function readBytes(file: string): Promise<Buffer | null> {
    try {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new VaultError(422, "Invalid sync file");
      return await fs.readFile(file);
    } catch (error) { if ((error as StorageError).code === "ENOENT") return null; throw error; }
  }
  async function readJson<T>(file: string): Promise<T | null> {
    try {
      const stat = await fs.lstat(file);
      if (!stat.isFile() || stat.isSymbolicLink()) throw new VaultError(422, "Invalid sync file");
      return JSON.parse(await fs.readFile(file, "utf8"));
    } catch (error) { if ((error as StorageError).code === "ENOENT") return null; throw error; }
  }
  async function directories(relative: string) {
    let folder = root;
    for (const part of relative.split("/").slice(0, -1)) { folder = path.join(folder, part); await host.safeDirectory(folder); }
  }
  function allowedFile(relative: string) {
    archivePath(relative);
    if (!(relative === "metadata.json" || /^pages\/[^/]+\.md$/.test(relative) || /^databases\/[a-zA-Z0-9_-]+\.json$/.test(relative) || /^people\/[^/]+\.ya?ml$/.test(relative) || relative.startsWith("assets/")))
      throw new VaultError(422, "Sync transaction contains an unsupported file");
    return path.join(root, ...relative.split("/"));
  }
  async function recover() {
    try { const stat = await fs.lstat(history); if (!stat.isDirectory() || stat.isSymbolicLink()) throw new VaultError(422, "Invalid sync history directory"); }
    catch (error) { if ((error as StorageError).code === "ENOENT") return; throw error; }
    const pending = await readJson<{ id: string; files: FileChange[]; snapshot?: Snapshot; snapshots?: Snapshot[] }>(journal);
    if (!pending) return;
    contentGeneration++;
    if (!Array.isArray(pending.files) || pending.files.length > 10000 || new Set(pending.files.map(file => file.path)).size !== pending.files.length)
      throw new VaultError(422, "Invalid sync recovery record");
    for (const file of pending.files) {
      if (!(file.before === null || typeof file.before === "string") || !(file.after === null || typeof file.after === "string"))
        throw new VaultError(422, "Invalid sync recovery contents");
      allowedFile(file.path);
    }
    const nativeBatch = host.platform.replaceFiles && pending.files.length <= 128 && pending.files.every(file => file.after !== null) &&
      pending.files.reduce((size, file) => size + (file.before?.length ?? 0) + file.after!.length, 0) <= 40 * 1024 * 1024;
    if (nativeBatch) {
      try { await host.platform.replaceFiles!(pending.files.map(file => ({ path: allowedFile(file.path),
        before: file.before === null ? null : Buffer.from(file.before, "base64"), after: Buffer.from(file.after!, "base64") }))); }
      catch (error) { throw new VaultError(503, `An interrupted sync batch could not be applied. Local files and the recovery record were preserved. ${error instanceof Error ? error.message : ""}`); }
    } else {
      for (const file of pending.files) {
        const target = allowedFile(file.path), bytes = await readBytes(target), current = bytes?.toString("base64") ?? null;
        if (current !== file.before && current !== file.after)
          throw new VaultError(503, "An interrupted sync conflicts with an external edit. Both versions and the recovery record were preserved.");
      }
      for (const file of pending.files) {
        const target = allowedFile(file.path), current = await readBytes(target);
        if ((current?.toString("base64") ?? null) !== file.before && (current?.toString("base64") ?? null) !== file.after)
          throw new VaultError(503, "A file changed during sync recovery. The recovery record and local contents were preserved.");
        if ((current?.toString("base64") ?? null) === file.after) continue;
        await directories(file.path);
        if (file.after !== null) {
          // A byte-preserving CAS also works for attachments and UTF-8 BOM/CRLF Markdown.
          const temporary = path.join(path.dirname(target), `.sync-${randomUUID()}.tmp`);
          const handle = await fs.open(temporary, "wx", 0o600);
          try { await handle.writeFile(Buffer.from(file.after, "base64")); await handle.sync(); } finally { await handle.close(); }
          try { await host.platform.replaceFile(temporary, target, current); }
          finally { await fs.rm(temporary, { force: true }); }
        } else if (current !== null) {
          const saved = path.join(history, `${pending.id}-${hashBytes(file.path).slice(0, 16)}.deleted`);
          await fs.rename(target, saved);
          if ((await readBytes(saved))?.toString("base64") !== file.before) {
            // An external writer ignored the app lock. Restore only if nobody has recreated the path.
            try { await host.platform.replaceFile(saved, target, null); } catch { /* Both paths remain recoverable. */ }
            throw new VaultError(503, "A file changed during deletion. Sync stopped and preserved its content.");
          }
        }
      }
    }
    // Keep resource history, not a full copy of the entire metadata.json for every downloaded page.
    // The complete file journal remains available until the transaction and this archive are durable.
    const archived = pending.snapshot || pending.snapshots ? { id: pending.id, ...(pending.snapshot ? { snapshot: pending.snapshot } : { snapshots: pending.snapshots }),
      files: pending.files.map(file => ({ path: file.path,
        beforeHash: file.before === null ? null : hashBytes(Buffer.from(file.before, "base64")),
        afterHash: file.after === null ? null : hashBytes(Buffer.from(file.after, "base64")) })) } : pending;
    const archiveFile = path.join(history, `${pending.id}.json`), archiveText = JSON.stringify(archived);
    const existing = await readBytes(archiveFile);
    if (existing && existing.toString("utf8") !== archiveText) throw new VaultError(503, "Sync history changed during recovery. Both records were preserved.");
    if (!existing) await host.atomicWrite(archiveFile, archiveText, null);
    await fs.rm(journal);
  }
  async function commit(changes: Change[], snapshot: Snapshot | Snapshot[]) {
    await ready(); await recover();
    const expanded = await host.expandMetadata(changes.filter(change => change.path === "metadata.json")
      .map(change => ({ path: change.path, before: change.expected?.toString("utf8") ?? null, after: change.bytes?.toString("utf8") ?? null })));
    changes = [...changes.filter(change => change.path !== "metadata.json"), ...expanded.map(change => ({ path: change.path, expected: change.before === null ? null : Buffer.from(change.before), bytes: change.after === null ? null : Buffer.from(change.after) }))];
    const deduplicated = new Map<string, Change>();
    for (const change of changes) { const previous = deduplicated.get(change.path); if (previous && (previous.bytes?.toString("base64") ?? null) !== (change.bytes?.toString("base64") ?? null)) throw new VaultError(409, "Competing database changes in one sync batch; original files preserved"); deduplicated.set(change.path, change); }
    changes = [...deduplicated.values()];
    const files: FileChange[] = [];
    for (const change of changes) {
      const before = await readBytes(allowedFile(change.path));
      if ((before?.toString("base64") ?? null) !== (change.expected?.toString("base64") ?? null))
        throw new VaultError(409, "A file changed while preparing sync. The local version was preserved.");
      if (change.path.startsWith("assets/") && before) {
        const blobs = path.join(history, "blobs"); await host.safeDirectory(blobs);
        const prior = path.join(blobs, hashBytes(before));
        if (!await readBytes(prior)) await host.atomicWrite(prior, before, null);
      }
      files.push({ path: change.path, before: before?.toString("base64") ?? null, after: change.bytes?.toString("base64") ?? null });
    }
    await host.atomicWrite(journal, JSON.stringify({ id: randomUUID(), files, ...(Array.isArray(snapshot) ? { snapshots: snapshot } : { snapshot }) }), null);
    await recover();
  }
  const pageItem = (stored: StoredPage): SyncItem => ({ kind: "page", key: `page:${stored.page.id}`,
    value: { file: path.basename(stored.filePath), source: stored.source, metadata: { ...host.portableMetadata(stored.page.id, stored.metadata), id: stored.page.id } } });
  const metadataItem = (group: string, id: string, record: unknown): SyncItem => ({
    kind: "metadata", key: `metadata:${group}/${encodeURIComponent(id)}`, value: { data: resourceData(group, record) },
  });

  async function pageStatusLocked(id: string, state: SyncState | null, conflicts: Set<string>): Promise<PageSyncStatus | undefined> {
    let entry;
    try { entry = await host.navigationEntry(id); }
    catch (error) { if (error instanceof VaultError && error.status === 404) return; throw error; }
    const { stored, index } = entry, page = stored.page;
    const items = page.databaseProxy ? [] : [pageItem(stored)];
    const resources = object(index.databases) ? index.databases : {};
    const sources = object(index.dataSources) ? index.dataSources : {};
    const owner = page.databaseId ?? (page.dataSourceId && sources[page.dataSourceId]?.ownerDatabaseId);
    const document = owner && host.databaseDocument(owner);
    if (document) items.push(metadataItem("databaseFiles", document.id, document));
    else if (page.databaseId && resources[page.databaseId]) {
      const db = resources[page.databaseId];
      items.push(metadataItem("databases", page.databaseId, db));
      for (const id of db.ownedDataSourceIds ?? db.dataSourceIds ?? []) {
        if (sources[id]?.ownerDatabaseId === page.databaseId) items.push(metadataItem("dataSources", id, sources[id]));
      }
      for (const id of db.viewIds ?? []) {
        if (object(index.views) && index.views[id]) items.push(metadataItem("views", id, index.views[id]));
      }
    }
    const conflicted = items.some(item => conflicts.has(item.key));
    const confirmed = state && items.length > 0 && items.every(item => {
      const base = state.bases[item.key];
      return base && !state.conflicts[item.key] && !state.pending?.mutations.some(mutation => mutation.item.key === item.key) && sameItem(item, base.item);
    });
    return { id: page.id, revision: page.revision, state: conflicted ? "conflict" : confirmed ? "synced" : "pending" };
  }

  async function listLocked(): Promise<SyncItem[]> {
    const pages = await host.scan(), index = await host.readMetadata();
    const items = [...pages.values()].filter(page => !page.page.databaseProxy).map(pageItem);
    for (const document of await host.databaseDocuments()) items.push(metadataItem("databaseFiles", document.id, document));
    for (const [key, value] of Object.entries(index)) {
      if (key === "version" || key === "pages") continue;
      if (resourceGroups.includes(key) && object(value)) {
        for (const [id, record] of Object.entries(value)) {
          if (key === "databases" && object(record) && record.storage === "file" || key === "dataSources" && object(record) && (record.unavailable || object(index.databases) && index.databases[record.ownerDatabaseId]?.storage === "file") || key === "views" && object(record) && object(index.databases) && index.databases[record.databaseId]?.storage === "file") continue;
          // Database API revisions are derived locally from JSON bytes, whose order JSONB may change.
          // Their semantic resource data is the portable input; each device computes its own CAS token.
          items.push(metadataItem(key, id, record));
        }
      } else items.push({ kind: "metadata", key: `metadata:extra/${encodeURIComponent(key)}`, value: { data: value } });
    }
    async function visit(folder: string, prefix: string, assets: boolean) {
      let entries;
      try { entries = await fs.readdir(folder, { withFileTypes: true }); }
      catch (error) { if ((error as StorageError).code === "ENOENT") return; throw error; }
      const filesToHash: string[] = [];
      for (const entry of entries) {
        if (entry.isSymbolicLink()) throw new VaultError(422, "Sync cannot follow symbolic links");
        const relative = prefix + entry.name, file = path.join(folder, entry.name);
        if (entry.isDirectory() && assets) await visit(file, `${relative}/`, true);
        else if (entry.isFile() && (assets || /\.ya?ml$/.test(entry.name))) {
          if (assets && fs.hashFiles) { filesToHash.push(relative); continue; }
          const bytes = (await readBytes(file))!;
          items.push(assets ? { kind: "asset", key: `asset:${relative}`, value: { hash: hashBytes(bytes), size: bytes.length } }
            : { kind: "person", key: `person:${entry.name}`, value: { source: bytes.toString("utf8") } });
        }
      }
      if (filesToHash.length) {
        const digests = await fs.hashFiles!(filesToHash.map(name => path.join(root, name)));
        for (const [i, value] of digests.entries()) items.push({ kind: "asset", key: `asset:${filesToHash[i]}`, value });
      }
    }
    await visit(path.join(root, "people"), "", false); await visit(path.join(root, "assets"), "assets/", true);
    return items;
  }
  function validate(item: SyncItem) {
    validateItem(item);
    const name = item.key.slice(item.kind.length + 1), value = item.value;
    if (item.kind === "page") {
      assertId(name);
      if (value) {
        if (typeof value.file !== "string" || value.file.includes("/") || !value.file.endsWith(".md") || typeof value.source !== "string" || !object(value.metadata) || value.metadata.id !== name)
          throw new VaultError(422, "Invalid synced page");
        allowedFile(`pages/${value.file}`);
        if (Buffer.byteLength(value.source) > 10 * 1024 * 1024) throw new VaultError(413, "Page exceeds 10 MB");
        const decoded = host.decode(value.source, path.join(root, "pages", value.file), value.metadata);
        if (decoded.page.id !== name) throw new VaultError(422, "Synced page identity does not match");
      }
    } else if (item.kind === "metadata") {
      const slash = name.indexOf("/"), group = name.slice(0, slash), key = decodeURIComponent(name.slice(slash + 1));
      if (slash < 0 || !["extra", ...resourceGroups].includes(group) || !key ||
          ["__proto__", "prototype", "constructor"].includes(key) || group === "extra" && ["pages", "version", ...resourceGroups].includes(key) ||
          value && !own(value, "data")) throw new VaultError(422, "Invalid synced metadata key");
      if (group === "databaseFiles") { assertId(key); if (value) validateDatabaseDocument(value.data, key);
      } else if (group === "assets") {
        if (!archivePath(key).startsWith("assets/") || value && !object(value.data)) throw new VaultError(422, "Invalid attachment metadata");
      } else if (group === "externalEntities") {
        if (!/^notion:(page|user|database|data-source|block):[^\s]{1,250}$/.test(key) || value && (!object(value.data) || externalKey(value.data as ExternalObservation) !== key)) throw new VaultError(422, "Invalid external entity identity");
      } else if (group !== "extra") { assertId(key); if (value && (!object(value.data) || value.data.id !== key)) throw new VaultError(422, "Invalid metadata resource identity"); }
    } else if (item.kind === "person") {
      allowedFile(`people/${name}`);
      if (value) {
        if (typeof value.source !== "string" || Buffer.byteLength(value.source) > 1024 * 1024) throw new VaultError(422, "Invalid contact source");
        const doc = parseDocument(value.source, { uniqueKeys: true });
        if (doc.errors.length || !isMap(doc.contents)) throw new VaultError(422, "Invalid contact YAML");
        const record = doc.toJS({ maxAliasCount: 50 }); assertId(record.id);
        if (typeof record.name !== "string" || !record.name.trim() || typeof record.created !== "string" || typeof record.updated !== "string") throw new VaultError(422, "Invalid contact");
      }
    } else {
      if (!name.startsWith("assets/")) throw new VaultError(422, "Invalid attachment path"); allowedFile(name);
      if (value && (!/^[a-f0-9]{64}$/.test(value.hash) || !Number.isSafeInteger(value.size) || value.size < 0 || value.size > 64 * 1024 * 1024)) throw new VaultError(422, "Invalid attachment descriptor");
    }
  }
  function assetItem(item: SyncItem, bytes: Buffer | null): SyncItem {
    return { ...item, value: bytes === null ? null : { hash: hashBytes(bytes), size: bytes.length } };
  }
  async function readPreparedItem(item: SyncItem, scanned?: Map<string, StoredPage>, metadata?: Index): Promise<SyncItem> {
    validate(item);
    const name = item.key.slice(item.kind.length + 1);
    if (item.kind === "page") { const page = (scanned ?? await host.scan()).get(name); return page && !page.page.databaseProxy ? pageItem(page) : absent(item); }
    if (item.kind === "metadata") {
      const index = metadata ?? await host.readMetadata(), slash = name.indexOf("/"), group = name.slice(0, slash), key = decodeURIComponent(name.slice(slash + 1));
      if (group === "databaseFiles") { const document = (await host.databaseDocuments()).find(document => document.id === key); return { ...item, value: document ? { data: document } : null }; }
      const target = group === "extra" ? index : index[group];
      if (target !== undefined && !object(target)) throw new VaultError(422, "Invalid local metadata group");
      return { ...item, value: target && own(target, key) ? { data: resourceData(group, (target as Record<string, unknown>)[key]) } : null };
    }
    const bytes = await readBytes(allowedFile(item.kind === "person" ? `people/${name}` : name));
    return item.kind === "asset" ? assetItem(item, bytes) : { ...item, value: bytes === null ? null : { source: bytes.toString("utf8") } };
  }
  async function readItemLocked(item: SyncItem) {
    if (item.kind !== "page") await host.prepareRead();
    return readPreparedItem(item);
  }
  async function applyLocked(item: SyncItem, expected: string, blob?: Uint8Array, batch?: WriteBatch) {
    validate(item);
    if (item.kind === "asset") {
      // Recover interrupted vault writes under the same lock, then compare the actual attachment bytes.
      await host.prepareRead();
      const relative = item.key.slice(6), previous = await readBytes(allowedFile(relative));
      const existing = assetItem(item, previous);
      if (itemRevision(existing) !== expected) return false;
      if (item.value && (!blob || blob.byteLength !== item.value.size || hashBytes(blob) !== item.value.hash))
        throw new VaultError(422, "Attachment content does not match its checksum");
      await commit([{ path: relative, bytes: item.value ? Buffer.from(blob!) : null, expected: previous }], { before: existing, after: item });
      return true;
    }
    // Reuse one recovered scan inside this serialized write. No snapshot survives the vault lock.
    const pages = batch?.pages ?? await host.scan();
    const existing = await readPreparedItem(item, pages, batch?.index);
    if (itemRevision(existing) !== expected) return false;
    const name = item.key.slice(item.kind.length + 1), value = item.value;
    const changes: Change[] = [];
    const metadataBefore = batch ? null : await readBytes(path.join(root, "metadata.json"));
    const index = batch?.index ?? await host.readMetadata();
    if (item.kind === "page") {
      const current = pages.get(name);
      if (itemRevision(current ? pageItem(current) : absent(item)) !== expected) return false;
      if (value) {
        const proposed = host.decode(value.source, path.join(root, "pages", value.file), value.metadata);
        const proposedPages = new Map(pages); proposedPages.set(name, proposed);
        const visited = new Set<string>(); let cursor: string | null = name;
        while (cursor) {
          if (visited.has(cursor)) throw new VaultError(409, "The incoming move would create a page hierarchy cycle. Review both versions.");
          visited.add(cursor); cursor = proposedPages.get(cursor)?.page.parent ?? null;
        }
      }
      if (current && !batch) await host.snapshot(current);
      const file = value?.file ?? (current ? path.basename(current.filePath) : undefined);
      if (value) {
        // A remote rename cannot overwrite a different page's file.
        const occupied = [...pages.values()].find(page => path.basename(page.filePath).toLowerCase() === file.toLowerCase() && page.page.id !== name);
        if (occupied) throw new VaultError(409, "The incoming filename is already used by another local page");
        if (current && path.basename(current.filePath) !== file && path.basename(current.filePath).toLowerCase() === file.toLowerCase())
          throw new VaultError(409, "A case-only filename change needs review on this device");
        const samePath = current && path.basename(current.filePath) === file;
        if (!samePath && await readBytes(allowedFile(`pages/${file}`))) throw new VaultError(409, "The incoming filename already exists");
        index.pages[name] = { ...await host.projectPageMetadata(name, value.metadata), file, sourceHash: hashBytes(value.source) };
        changes.push({ path: `pages/${file}`, bytes: Buffer.from(value.source), expected: samePath ? Buffer.from(current.source) : null });
        if (current && !samePath) changes.push({ path: `pages/${path.basename(current.filePath)}`, bytes: null, expected: Buffer.from(current.source) });
      } else {
        if (current) changes.push({ path: `pages/${file}`, bytes: null, expected: Buffer.from(current.source) });
        delete index.pages[name];
      }
      if (batch) {
        if (current) batch.previous.push(current);
        if (value) pages.set(name, host.decode(value.source, path.join(root, "pages", value.file), value.metadata)); else pages.delete(name);
      }
      if (!batch) changes.push({ path: "metadata.json", bytes: Buffer.from(JSON.stringify(index, null, 2) + "\n"), expected: metadataBefore });
    } else if (item.kind === "metadata") {
      const slash = name.indexOf("/"), group = name.slice(0, slash), key = decodeURIComponent(name.slice(slash + 1));
      if (group === "databaseFiles") {
        const relative = "databases/" + key + ".json", previous = await readBytes(allowedFile(relative));
        changes.push({ path: relative, bytes: value ? Buffer.from(JSON.stringify(value.data, null, 2) + "\n") : null, expected: previous });
        if (batch) { batch.changes.push(...changes); batch.snapshots.push({ before: existing, after: item }); }
        else await commit(changes, { before: existing, after: item });
        return true;
      }
      const target = group === "extra" ? index : (index[group] ??= {}) as Record<string, unknown>;
      if (!object(target)) throw new VaultError(422, "Local metadata group has an unsupported format");
      const current: SyncItem = { ...item, value: own(target, key) ? { data: resourceData(group, target[key]) } : null };
      if (itemRevision(current) !== expected) return false;
      if (value) Object.defineProperty(target, key, { value: value.data, writable: true, enumerable: true, configurable: true }); else delete target[key];
      if (!batch) changes.push({ path: "metadata.json", bytes: Buffer.from(JSON.stringify(index, null, 2) + "\n"), expected: metadataBefore });
    } else if (item.kind === "person") changes.push({ path: `people/${name}`, bytes: value ? Buffer.from(value.source) : null, expected: existing.value ? Buffer.from(existing.value.source) : null });
    if (batch) {
      batch.changes.push(...changes); batch.snapshots.push({ before: existing, after: item });
      if (item.kind === "page" || item.kind === "metadata") batch.metadataChanged = true;
    } else await commit(changes, { before: existing, after: item });
    return true;
  }
  async function applyBatchLocked(items: SyncApply[]) {
    if (items.length > 100 || new Set(items.map(entry => entry.item.key)).size !== items.length || items.some(entry => entry.item.kind === "asset"))
      throw new VaultError(422, "Invalid local sync batch");
    for (const entry of items) validate(entry.item);
    const pages = await host.scan(), metadataBefore = await readBytes(path.join(root, "metadata.json"));
    const batch: WriteBatch = { pages, index: await host.readMetadata(), changes: [], snapshots: [], previous: [], metadataChanged: false };
    const results: boolean[] = [];
    for (const entry of items) {
      try { results.push(await applyLocked(entry.item, entry.expectedRevision, undefined, batch)); }
      catch (error) { if ((error as { status?: number }).status !== 409) throw error; results.push(false); }
    }
    if (!batch.snapshots.length) return results;
    if (Buffer.byteLength(JSON.stringify(batch.snapshots)) > 8 * 1024 * 1024)
      throw new VaultError(413, "Local sync batch exceeds its recovery size limit");
    if (batch.metadataChanged) batch.changes.push({ path: "metadata.json", bytes: Buffer.from(JSON.stringify(batch.index, null, 2) + "\n"), expected: metadataBefore });
    for (const previous of batch.previous) await host.snapshot(previous);
    try { await commit(batch.changes, batch.snapshots); }
    catch (error) {
      if ((error as { status?: number }).status !== 409) throw error;
      // Commit checks every original before creating its journal. A stale batch has written no canonical files.
      return results.map(() => false);
    }
    return results;
  }
  async function getConflictLocked(id: string) { assertId(id); await ready(); return readJson<SyncConflict>(path.join(conflictDir, `${id}.json`)); }
  async function listConflictsLocked() {
    await ready(); const latest = new Map<string, SyncConflict>();
    for (const file of await fs.readdir(conflictDir, { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith(".json")) continue;
      const entry = await getConflictLocked(file.name.slice(0, -5));
      if (entry && (!latest.has(entry.key) || latest.get(entry.key)!.remote.version < entry.remote.version)) latest.set(entry.key, entry);
    }
    return [...latest.values()].filter(entry => !entry.resolvedAt);
  }
  async function markResolved(conflict: SyncConflict) {
    conflict.resolvedAt = new Date().toISOString();
    await host.atomicWrite(path.join(conflictDir, `${conflict.id}.json`), JSON.stringify(conflict));
    if (conflict.pageConflict) {
      const folder = path.join(root, ".history", "conflicts"), resolved = path.join(folder, "resolved");
      await host.safeDirectory(resolved);
      for (const extension of ["md", "json"]) {
        const file = path.join(folder, `${conflict.id}.${extension}`);
        if (await readBytes(file)) await fs.rename(file, path.join(resolved, `${conflict.id}.${extension}`));
      }
    }
  }
  async function resolveLocked(id: string, choice: "local" | "remote" | "merged", expected: string, merged?: SyncItem, blob?: Uint8Array) {
    const conflict = await getConflictLocked(id);
    if (!conflict || conflict.resolvedAt) throw new VaultError(404, "Sync conflict is no longer active");
    const latest = (await listConflictsLocked()).find(entry => entry.key === conflict.key);
    if (latest?.id !== id) throw new VaultError(409, "A newer remote version arrived. Reopen the conflict before resolving it.");
    const current = (await listLocked()).find(item => item.key === conflict.key) ?? absent(conflict.remote.item);
    if (itemRevision(current) !== expected) throw new VaultError(409, "The local version changed. Reopen the conflict; both versions remain preserved.");
    const selected = choice === "local" ? current : choice === "remote" ? conflict.remote.item : merged;
    if (!selected || selected.key !== conflict.key || selected.kind !== conflict.remote.item.kind) throw new VaultError(400, "Invalid merged sync item");
    if (choice !== "local" && !await applyLocked(selected, expected, blob)) throw new VaultError(409, "The local version changed during conflict resolution");
    await markResolved(conflict);
    return selected;
  }
  return {
    recover,
    get contentGeneration() { return contentGeneration; },
    pageStatus: (id: string, state: SyncState | null, conflicts: Set<string>) => host.serialize(() => pageStatusLocked(id, state, conflicts)),
    list: () => host.serialize(listLocked),
    readItem: (item: SyncItem) => host.serialize(() => readItemLocked(item)),
    readItems: (items: SyncItem[]) => host.serialize(async () => {
      const pages = items.some(item => item.kind === "page") ? await host.scan() : undefined;
      if (!pages) await host.prepareRead();
      const index = items.some(item => item.kind === "metadata") ? await host.readMetadata() : undefined;
      const result: SyncItem[] = []; for (const item of items) result.push(await readPreparedItem(item, pages, index)); return result;
    }),
    apply: (item: SyncItem, expected: string, blob?: Uint8Array) => host.serialize(() => applyLocked(item, expected, blob)),
    applyBatch: (items: SyncApply[]) => host.serialize(() => applyBatchLocked(items)),
    readBlob: (item: SyncItem) => host.serialize(async () => { validate(item); if (item.kind !== "asset") throw new VaultError(400, "Expected an attachment"); return (await readBytes(allowedFile(item.key.slice(6)))) ?? Buffer.alloc(0); }),
    readState: () => host.serialize(async () => {
      await ready(); const state = await readJson<SyncState>(path.join(local, "state.json"));
      if (state && (state.version !== 1 || typeof state.binding !== "string" || typeof state.deviceId !== "string" ||
        !Number.isSafeInteger(state.cursor) || state.cursor < 0 || !object(state.bases) || !object(state.conflicts)))
        throw new VaultError(422, "Unsupported or invalid local sync state. The original state was preserved.");
      return state;
    }),
    writeState: (state: SyncState, expected: string) => host.serialize(async () => {
      await ready(); const file = path.join(local, "state.json"), previous = await readJson<SyncState>(file);
      if (stateRevision(previous) !== expected) throw new VaultError(409, "Another window is syncing this notebook. This run stopped without replacing its state.");
      await host.atomicWrite(file, JSON.stringify(state));
    }),
    readConnection: <T>() => host.serialize(async () => { await ready(); return readJson<T>(path.join(local, "connection.json")); }),
    writeConnection: (value: unknown) => host.serialize(async () => { await ready(); await host.atomicWrite(path.join(local, "connection.json"), JSON.stringify(value)); }),
    /** Replica ownership survives disconnects and is checked under the vault lock. */
    bindReplica: (binding: string, currentBinding?: string) => host.serialize(async () => {
      await ready();
      const file = path.join(local, "replica.json"), owner = await readJson<{ binding: string }>(file);
      const state = await readJson<SyncState>(path.join(local, "state.json"));
      if (owner && owner.binding !== binding || state && state.binding !== binding || currentBinding && currentBinding !== binding)
        throw new VaultError(409, "This offline copy belongs to another cloud notebook. Its files were preserved.");
      if (!owner && !state && !currentBinding && (await listLocked()).length)
        throw new VaultError(409, "This offline copy contains unbound notes. Its files were preserved.");
      if (!owner) await host.atomicWrite(file, JSON.stringify({ binding }), null);
    }),
    resetState: () => host.serialize(async () => {
      await ready(); const file = path.join(local, "state.json");
      if (await readBytes(file)) await fs.rename(file, path.join(history, `disconnected-${randomUUID()}.json`));
    }),
    preserveConflict: (conflict: SyncConflict) => host.serialize(async () => {
      assertId(conflict.id); validate(conflict.local); validate(conflict.remote.item); await ready();
      if (await getConflictLocked(conflict.id)) return;
      if (conflict.local.kind === "page" && conflict.local.value && conflict.remote.item.value) {
        const current = (await host.scan()).get(conflict.key.slice(5));
        if (current) { await host.pageConflict(current, conflict.remote.item, conflict); conflict.pageConflict = true; }
      }
      await host.atomicWrite(path.join(conflictDir, `${conflict.id}.json`), JSON.stringify(conflict), null);
    }),
    getConflict: (id: string) => host.serialize(() => getConflictLocked(id)),
    conflictKeys: () => host.serialize(async () => (await listConflictsLocked()).map(conflict => conflict.key)),
    conflicts: () => host.serialize(async () => {
      const entries = await listConflictsLocked();
      const values: SyncConflict[] = [];
      for (const conflict of entries) values.push({ ...conflict, local: await readItemLocked(conflict.remote.item) });
      return values;
    }),
    resolve: (id: string, choice: "local" | "remote" | "merged", expected: string, merged?: SyncItem, blob?: Uint8Array) => host.serialize(() => resolveLocked(id, choice, expected, merged, blob)),
    activePageConflictsLocked: async () => new Set((await listConflictsLocked()).filter(entry => entry.pageConflict).map(entry => entry.id)),
    /** Called inside the existing resolveConflict vault lock, preserving full remote metadata. */
    async resolvePageLocked(id: string, input: PageInput, baseRevision: string): Promise<Page> {
      const conflict = await getConflictLocked(id);
      if (!conflict?.remote.item.value) throw new VaultError(404, "Sync conflict is no longer active");
      const pageId = conflict.key.slice(5), current = (await host.scan()).get(pageId);
      if (!current || current.page.revision !== baseRevision) throw new VaultError(409, "The local page changed. Both versions remain preserved.");
      const incoming = conflict.remote.item.value;
      const encoded = host.encode(host.decode(incoming.source, current.filePath, incoming.metadata), pageId, input);
      const selected: SyncItem = { kind: "page", key: conflict.key, value: { file: path.basename(current.filePath), ...encoded } };
      await resolveLocked(id, "merged", itemRevision(pageItem(current)), selected);
      return (await host.scan()).get(pageId)!.page;
    },
  };
}
