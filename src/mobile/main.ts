import { Capacitor } from "@capacitor/core";
import { chooseDatabase, type DatabaseCreation } from "../features/databases/database-create";
import { Buffer } from "buffer";
import { MarkdownWorkspace, type EditMode } from "../markdown-engine/workspace";
import { commandEnabled, defaultSyntax, dialectGroups, resetExtensions, validSyntax, syntaxFormat, type SyntaxConfig } from "../markdown-engine/config";
import { DatabaseWorkspace, propertyInput } from "../features/databases/database-workspace";
import { projectSubitems, subitemValue } from "../features/databases/database-subitems";
import type { Database, DatabaseDataSource } from "../features/databases/database-model";
import { databaseTree } from "../features/databases/database-tree";
import { isWikiDatabase } from "../features/databases/database-model";
import { databaseReference } from "../features/databases/database-reference";
import { documentMetadata } from "../features/metadata/document-metadata";
import { createVault, VaultError, type Page } from "../vault/vault";
import type { VaultPlatform } from "../vault/platform";
import { setApiTransport } from "../shared/types";
import { setAssetDisplayResolver } from "../shared/asset-display";
import { refreshIcons } from "../shared/icons";
import { pageIconElement } from "../shared/page-icons";
import { exportFile, setFileExporter } from "../shared/file-export";
import { pageViews, type PageView } from "../features/pages/page-view-switcher";
import { isPageCoverPath, openPageCoverPicker } from "../features/pages/page-cover-picker";
import { getOutline, type OutlineNode } from "../document/document-format";
import { buildMindmap } from "../features/pages/mindmap-model";
import { mountMindmap } from "../features/pages/mindmap-view";
import { graphHTML, mountGraph } from "../features/pages/graph-view";
import { PageBacklinks } from "../features/pages/page-backlinks";
import { openAssetLibrary } from "../features/assets/asset-library";
import { mountMobileLibrary } from "./page-library";
import { openPageHistory } from "../features/pages/history-dialog";
import { mobileDialog, openMobilePageSettings, openMobileTrash } from "./page-dialogs";
import { searchPages } from "../features/pages/page-search";
import { setExternalLibrary } from "../features/references/external-client";
import { openPeopleEvent, refreshPeople } from "../features/people/people-client";
import { openPeople } from "../features/people/people-view";
import { mediaInsertMarkdown } from "../blocks/media-insert";
import { initializeEmojiStyle } from "../blocks/emoji-style";
import { mountSyncSettings, installSyncScheduler, type SyncHooks } from "../features/vault/sync-settings";
import { createNativePlatform, NativeVault } from "./native-platform";
import { nativeSyncFetch } from "./sync-fetch";
import { nativeSyncRunLifecycle } from "./sync-run-lifecycle";
import { MobileDraftSession } from "./draft-session";
import { PageAnalysisClient } from "../features/pages/page-analysis-client";
import { analyzeReferences } from "./reference-analysis";
import { mobileVaultApi, type MobileVault } from "./vault-api";
import { writeVaultZip, exportVaultZip } from "./backup";
import { mobileNotebookReady } from "./notebook-policy";
import { hashBytes } from "../vault/crypto";
import type { CloudNotebook, SyncStatus } from "../sync/service";
import { mobilePageTree } from "./page-tree";
import { MobileAssetLoader, refreshMobileAssetDisplays } from "./asset-loader";
import { MobileEditingToolbar } from "./editing-toolbar";
import { touchBlockMenuEvent, type TouchBlockMenu } from "../editor/touch-block-toolbar";
import notdownIcon from "../assets/notdown-icon.png";
import "../app/style.css";
import "../editor/notion-blocks.css";
import "./mobile.css";

initializeEmojiStyle();
const native = Capacitor.isNativePlatform();
if (native) setFileExporter(async (blob, name) => (await NativeVault.exportDocument({
  name, mimeType: blob.type.split(";")[0] || "application/octet-stream", data: Buffer.from(await blob.arrayBuffer()).toString("base64"),
})).saved);
document.body.classList.add("mobile-app");
let keyboardVisible = false;
const app = document.querySelector<HTMLElement>("#mobile-app")!;
app.dataset.connected = "false";
const icon = (name: string) => `<i data-lucide="${name}" aria-hidden="true"></i>`;
app.innerHTML = `
  <header class="mobile-header"><button type="button" class="mobile-parent-link" hidden>${icon("arrow-left")}</button><button type="button" data-action="pages" aria-label="Open pages">${icon("panel-left")}</button><img src="${notdownIcon}" alt="" class="mobile-logo"><button type="button" class="mobile-notebook-name" data-action="switch-notebook" aria-label="Switch notebook"><strong>Notdown</strong>${icon("chevron-down")}</button><span class="mobile-offline">${native ? "On device" : "Browser preview"}</span><button type="button" data-action="more" aria-label="Notebook options">${icon("ellipsis")}</button></header>
  <div id="mobile-recovery" hidden><span></span><button type="button" data-action="recover-copy">Save draft as new page</button><button type="button" data-action="retry">Retry save</button></div>
  <main id="mobile-content"><div class="mobile-empty"><img src="${notdownIcon}" alt=""><h1>Connect your cloud notebook</h1><p>Use the same cloud notebook as your computer.</p><button type="button" class="mobile-primary" data-action="sync">Set up cloud sync</button></div>
    <div class="mobile-page-header" hidden>
      <div class="mobile-cover" hidden><img alt="Page cover"><button type="button" data-action="cover" aria-label="Change cover" title="Change cover">${icon("image")}</button></div>
      <div class="mobile-page-meta"><div class="mobile-page-icon" aria-hidden="true" hidden></div><input id="mobile-title" aria-label="Page title" maxlength="500" spellcheck="false"><div class="mobile-page-info"><span id="mobile-save-state" role="status" aria-live="polite"></span><button type="button" class="mobile-add-cover" data-action="cover">${icon("image")} Add cover</button></div></div>
    </div><div id="mobile-workspace" hidden></div></main>
  <nav class="mobile-tools" aria-label="Editing tools" hidden></nav>
  <section id="mobile-tool-panel" class="mobile-tool-panel" role="region" hidden></section>
  <dialog id="mobile-pages" class="mobile-drawer" aria-label="Pages"><div class="mobile-dialog-heading"><h2>Pages</h2><button type="button" data-close aria-label="Close pages">${icon("x")}</button></div><input id="mobile-search" type="search" aria-label="Search pages" placeholder="Search your notes…"><button type="button" class="mobile-new-page" data-action="new">${icon("plus")} New page</button><div id="mobile-page-list"></div><div class="mobile-drawer-footer"><button type="button" data-action="import">${icon("folder-input")} Import</button><button type="button" data-action="export">${icon("archive")} Export ZIP</button></div><p class="mobile-storage-note">An offline copy of your cloud notebook. Export a separate backup before uninstalling.</p></dialog>
  <dialog id="mobile-menu" class="mobile-sheet" aria-labelledby="mobile-menu-title"><div class="mobile-dialog-heading"><h2 id="mobile-menu-title">Notebook</h2><button type="button" data-close aria-label="Close menu">${icon("x")}</button></div><div id="mobile-menu-items"></div></dialog>
  <input id="mobile-import" type="file" accept=".md,.markdown,.qmd,.rmd" multiple hidden>
  <input id="mobile-image" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/avif" hidden>
  <div id="mobile-notice" aria-live="polite" hidden></div>`;
refreshIcons();
const title = app.querySelector<HTMLInputElement>("#mobile-title")!;
const header = app.querySelector<HTMLElement>(".mobile-header")!;
const content = app.querySelector<HTMLElement>("#mobile-content")!;
const recovery = app.querySelector<HTMLElement>("#mobile-recovery")!;
const pageHeader = app.querySelector<HTMLElement>(".mobile-page-header")!;
const parentLink = header.querySelector<HTMLButtonElement>(".mobile-parent-link")!;
const coverRegion = pageHeader.querySelector<HTMLElement>(".mobile-cover")!;
const coverImage = coverRegion.querySelector<HTMLImageElement>("img")!;
const addCover = pageHeader.querySelector<HTMLButtonElement>(".mobile-add-cover")!;
const changeCover = coverRegion.querySelector<HTMLButtonElement>("button")!;
const pageEmblem = pageHeader.querySelector<HTMLElement>(".mobile-page-icon")!;
const drawer = app.querySelector<HTMLDialogElement>("#mobile-pages")!;
const menu = app.querySelector<HTMLDialogElement>("#mobile-menu")!;
const mount = app.querySelector<HTMLElement>("#mobile-workspace")!;
const search = app.querySelector<HTMLInputElement>("#mobile-search")!;
const derivedMount = document.createElement("section"); derivedMount.id = "mobile-page-view"; derivedMount.hidden = true;
mount.after(derivedMount);
const backlinksMount = document.createElement("section"); backlinksMount.className = "mobile-backlinks"; backlinksMount.hidden = true;
derivedMount.after(backlinksMount);
const referenceParser = new PageAnalysisClient(
  () => new Worker(new URL("./reference-worker.ts", import.meta.url), { type: "module" }),
  analyzeReferences,
);
const backlinks = new PageBacklinks();
async function readBacklinks(page: Page) {
  const result = await referenceParser.read(page);
  if (result.error) throw new Error(result.error);
  return result.internal;
}
let backlinksGeneration = 0;
const viewSelect = document.createElement("select"); viewSelect.setAttribute("aria-label", "Page view");
for (const [id, , label] of pageViews) if (id !== "split") viewSelect.append(new Option(label, id));
const databaseMount = document.createElement("div"); databaseMount.id = "mobile-databases"; databaseMount.hidden = true;
const databaseBack = document.createElement("button"); databaseBack.type = "button"; databaseBack.className = "mobile-database-back";
databaseBack.textContent = "← All databases"; databaseBack.setAttribute("aria-label", "All databases"); databaseBack.hidden = true;
databaseBack.onclick = () => { void enqueue(async () => { if (await leavePage()) await openDatabases(); }); };
const wikiNavigation = document.createElement("nav"); wikiNavigation.className = "database-view-tabs wiki-home-tabs"; wikiNavigation.hidden = true;
const recordProperties = document.createElement("section"); recordProperties.id = "mobile-record-properties"; recordProperties.hidden = true;
mount.before(wikiNavigation, recordProperties); mount.after(databaseBack, databaseMount);
let platform: VaultPlatform;
let vault: MobileVault;
let vaultId = "main";
let pages: Page[] = [];
let databases: Database[] = [];
let databaseWorkspace: DatabaseWorkspace | undefined;
let databaseRoute: { id?: string; showPages: boolean } | undefined;
let recordSource: DatabaseDataSource | undefined;
let recordMetadata = "";
type RouteChange = "visit" | "restore";
let viewHash = "";
const previousRoutes: string[] = [];
const expandedPages = new Set<string>();
let renderedPages: Page[] | undefined;
let renderedQuery = "";
let pageListDirty = true;
let drawerRows: ReturnType<typeof mobilePageTree> = [];
let firstRow = -1, lastRow = -1, markedPage: string | undefined;
const pageList = app.querySelector<HTMLElement>("#mobile-page-list")!;
const topSpace = document.createElement("div"), bottomSpace = document.createElement("div");
topSpace.ariaHidden = bottomSpace.ariaHidden = "true";
const visibleRows = new Map<string, HTMLElement>();
let loadedSyncGeneration = 0;
let referenceIndex: AbortController | undefined;
let workspace: MarkdownWorkspace | undefined;
let session: MobileDraftSession | undefined;
let timer: ReturnType<typeof setTimeout>;
let noticeTimer: ReturnType<typeof setTimeout>;
let operation = Promise.resolve();
let attachmentPage: string | undefined;
let stopSync: (() => void) | undefined;
let mobileForeground = true;
let syncDialog: HTMLDialogElement | undefined;
let setupRequired = true;
let derivedCleanup: (() => void) | undefined;
let coverPickerCleanup: (() => void) | undefined;
let favoritesOnly = false;
let graphActive = false;
let libraryActive = false;
const assets = new MobileAssetLoader(key => vault.readAsset(key), (key, url) => refreshMobileAssetDisplays(app, key, url));
const sessionId = native ? "android" : (() => {
  const key = "notdown-mobile-window", value = sessionStorage.getItem(key) || crypto.randomUUID();
  sessionStorage.setItem(key, value); return value;
})();
const draftKey = (id: string) => `notdown-mobile-draft:${vaultId}:${sessionId}:${id}`;
const resolveAssetUrl = async (path: string) => { await assets.load(path); return assets.resolve(path); };

function tell(value: unknown) {
  const text = value instanceof Error ? value.message : String(value);
  const notice = app.querySelector<HTMLElement>("#mobile-notice")!;
  notice.textContent = text; notice.hidden = false; clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { notice.hidden = true; }, 7000);
}
function enqueue(action: () => Promise<unknown>) {
  operation = operation.then(action).then(() => {}).catch(tell);
  return operation;
}
function updateReferences(read: Awaited<ReturnType<MobileVault["navigationSnapshot"]>>["readReferences"]) {
  referenceIndex?.abort();
  const current = referenceIndex = new AbortController();
  // External-mention views listen for the completed index. Give the destination its first paint first.
  requestAnimationFrame(() => {
    const run = () => {
      if (current.signal.aborted) return;
      void read(current.signal, async page => (await referenceParser.read(page)).external).then(result => {
        if (!current.signal.aborted) setExternalLibrary(result);
      }).catch(error => { if (!current.signal.aborted) tell(error); });
    };
    if (typeof requestIdleCallback === "function") requestIdleCallback(run, { timeout: 200 });
    else setTimeout(run, 0);
  });
}
async function refreshPages() {
  const snapshot = await vault.navigationSnapshot();
  pages = snapshot.pages; databases = snapshot.databases;
  referenceParser.retain(pages);
  loadedSyncGeneration = snapshot.generation; updateReferences(snapshot.readReferences);
  pageListDirty = true;
  renderParentLink();
}
function rememberRoute(hash: string, change: RouteChange) {
  if (change === "visit" && viewHash && hash !== viewHash) previousRoutes.push(viewHash);
  viewHash = hash; history.replaceState(null, "", hash);
  localStorage.setItem(`notdown-mobile-last-route:${vaultId}`, hash);
}
function updateListedPage(saved: Page) {
  const index = pages.findIndex(page => page.id === saved.id);
  if (index < 0) pages.push(saved); else pages[index] = saved;
  pageListDirty = true;
  if (drawer.open) renderPages();
  renderParentLink();
}
function closeDialogs() {
  coverPickerCleanup?.(); coverPickerCleanup = undefined;
  drawer.close(); menu.close(); syncDialog?.close();
}
function dismissKeyboard() {
  const focused = document.activeElement;
  const editing = focused instanceof HTMLElement && (focused.isContentEditable || focused.matches("input, textarea, select"));
  if (editing) focused.blur();
  if (!native) keyboardVisible = false;
  if (native) void NativeVault.hideKeyboard().catch(tell);
  return editing;
}
setAssetDisplayResolver(raw => assets.resolve(raw), raw => assets.load(raw));
function renderParentLink() {
  const database = databases.find(item => item.id === databaseRoute?.id);
  const page = pageHeader.hidden
    ? database && (pages.find(item => item.id === (database.pageId ?? database.id)) ?? database)
    : session?.draft;
  const parent = page?.parent && pages.find(item => item.id === page.parent && item.id !== page.id && !item.trashed);
  parentLink.hidden = graphActive || libraryActive || !parent;
  if (parentLink.hidden || !parent) { parentLink.onclick = null; return; }
  parentLink.title = parent.title;
  parentLink.setAttribute("aria-label", `Go to parent page: ${parent.title}`);
  const route = viewHash;
  parentLink.onclick = () => { void enqueue(async () => {
    if (viewHash !== route || !await leavePage()) return;
    const target = pageHeader.hidden ? parent.id : session?.draft.parent;
    if (!target) return;
    dismissKeyboard();
    await openPage(target);
  }); };
}
function updateCoverToolbar() {
  const hasCover = !pageHeader.hidden && !coverRegion.hidden && recovery.hidden;
  app.classList.toggle("mobile-has-cover", hasCover);
  header.classList.toggle("over-cover", hasCover && content.scrollTop < coverRegion.offsetHeight - header.offsetHeight);
}
content.addEventListener("scroll", updateCoverToolbar, { passive: true });
function hidePageHeader() {
  pageHeader.hidden = true;
  updateCoverToolbar();
}
function renderPageDecoration() {
  const properties = session?.draft.properties;
  const cover = typeof properties?.cover === "string" && isPageCoverPath(properties.cover) ? properties.cover : "";
  coverRegion.hidden = !cover;
  addCover.hidden = !!cover;
  // The display URL can be a revocable blob. Keep the canonical path for comparison.
  if (coverImage.dataset.cover !== cover) {
    coverImage.dataset.cover = cover;
    if (cover) coverImage.src = assets.resolve(cover);
    else coverImage.removeAttribute("src");
  }
  const raw = properties?.coverPosition;
  const position = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 50;
  coverImage.style.objectPosition = `50% ${position}%`;
  const pageIcon = session?.draft.icon ?? "";
  pageEmblem.hidden = !pageIcon || pageIcon === "file-text" || pageIcon === "📄";
  if (pageEmblem.dataset.icon !== pageIcon) {
    pageEmblem.dataset.icon = pageIcon;
    pageEmblem.replaceChildren(...(pageEmblem.hidden ? [] : [pageIconElement(pageIcon)]));
  }
  updateCoverToolbar();
}
async function chooseCover() {
  if (pageHeader.hidden || !session || !await leavePage()) return;
  const target = session, selectedVault = vault;
  const cover = target.draft.properties.cover;
  const metadata = documentMetadata(target.draft.body).values;
  if (Object.hasOwn(metadata, "cover") || (metadata.properties && Object.hasOwn(metadata.properties, "cover"))) {
    tell("This page’s cover is set in its Markdown metadata. Edit it in Markdown source.");
    return;
  }
  editingTools.closePanel(); dismissKeyboard();
  const apply = async (value: string) => {
    if (session !== target || pageHeader.hidden) return;
    if (!capture()) { tell("Finish the current input before changing the cover."); return; }
    const draft = target.draft;
    const properties = { ...draft.properties };
    if ((properties.cover ?? "") !== value) {
      if (value) properties.cover = value;
      else delete properties.cover;
      delete properties.coverPosition;
      target.change({ title: draft.title, body: draft.body, syntax: draft.syntax, properties });
    }
    await save();
  };
  coverPickerCleanup?.();
  coverPickerCleanup = openPageCoverPicker(coverRegion.hidden ? addCover : changeCover, {
    cover: typeof cover === "string" ? cover : "",
    presentation: "sheet",
    onSelect: value => { void enqueue(() => apply(value)); },
    onRemove: () => { void enqueue(() => apply("")); },
    onUpload: async (file, signal) => {
      const uploaded = await selectedVault.uploadAsset(file.name, file.type, Buffer.from(await file.arrayBuffer()).toString("base64"));
      await enqueue(async () => { if (!signal.aborted) await apply(uploaded.path); });
    },
    onError: tell,
  });
}
function renderState() {
  if (!session) return;
  const failure = session.failure;
  app.querySelector("#mobile-save-state")!.textContent = failure ? "Draft needs attention" : session.saving ? "Saving…" : session.dirty ? (session.recovered ? "Recovered draft" : "Unsaved changes") : "Saved on this device";
  recovery.hidden = !failure;
  recovery.querySelector("span")!.textContent = failure instanceof Error ? failure.message : failure ? String(failure) : "";
  const index = pages.findIndex(page => page.id === session!.draft.id);
  if (index >= 0) {
    const previous = pages[index], next = session.draft;
    if (previous.title !== next.title || previous.icon !== next.icon || previous.parent !== next.parent ||
        previous.sidebarOrder !== next.sidebarOrder || previous.trashed !== next.trashed ||
        (search.value.trim() && (previous.body !== next.body || previous.updated !== next.updated))) pageListDirty = true;
    pages[index] = { ...next };
    if (previous.parent !== next.parent) renderParentLink();
  }
  if (drawer.open) renderPages();
  if (!pageHeader.hidden) renderPageDecoration();
  renderRecordProperties();
}
function change(source: string, config: SyntaxConfig) {
  if (!session) return;
  const syntax = !session.draft.syntax && JSON.stringify(config) === JSON.stringify(defaultSyntax(session.draft.bodyFormat)) ? undefined : config;
  try { session.change({ body: source, syntax, title: title.value.trim() ? title.value : session.draft.title }); }
  catch (error) { tell(`Recovery storage is unavailable: ${error instanceof Error ? error.message : error}. Keep the app open until saving succeeds.`); }
  clearTimeout(timer); timer = setTimeout(() => { void save().catch(tell); }, 300);
  editingTools.schedule();
}
function capture() {
  if (!workspace || !session) return true;
  if (workspace.blocks.isComposing() || workspace.source.composing) return false;
  const snapshot = workspace.capture();
  change(snapshot.source, snapshot.config); clearTimeout(timer);
  return true;
}
async function save() {
  if (!capture()) return false;
  if (databaseWorkspace && !await databaseWorkspace.flush()) return false;
  if (workspace && !await workspace.blocks.flushDatabaseViews()) return false;
  await workspace?.blocks.flushSyncedBlocks();
  return session ? session.save() : true;
}
async function leavePage() {
  const success = await save();
  if (!success && !session?.failure) tell("Finish the current input before switching pages.");
  return success;
}
function renderPages() {
  const activeId = databaseRoute?.id ? (databases.find(item => item.id === databaseRoute!.id)?.pageId ?? databaseRoute.id) : session?.draft.id;
  if (renderedPages !== pages || renderedQuery !== search.value || pageListDirty) {
    if (renderedQuery !== search.value || renderedPages !== pages) pageList.scrollTop = 0;
    renderedPages = pages; renderedQuery = search.value; pageListDirty = false;
    const tree = databaseTree(pages, databases).pages;
    drawerRows = search.value.trim() || favoritesOnly ? searchPages(tree, search.value).filter(page => !favoritesOnly || page.favorite)
      .map(page => ({ page, depth: 0, hasChildren: false })) : mobilePageTree(tree, expandedPages);
    visibleRows.clear(); firstRow = lastRow = -1;
    pageList.replaceChildren(topSpace, bottomSpace);
    if (!drawerRows.length) { pageList.textContent = search.value || favoritesOnly ? "No matching pages." : "Your notebook is empty."; return; }
  }
  if (markedPage !== activeId) {
    if (markedPage) visibleRows.get(markedPage)?.querySelector("[data-page-id]")?.setAttribute("aria-current", "false");
    if (activeId) visibleRows.get(activeId)?.querySelector("[data-page-id]")?.setAttribute("aria-current", "true");
    markedPage = activeId;
  }
  if (!drawerRows.length) return;
  const rowHeight = 44, windowed = drawerRows.length > 80, height = pageList.clientHeight || window.innerHeight * 0.48;
  const scroll = Math.min(pageList.scrollTop, Math.max(0, drawerRows.length * rowHeight - height));
  const start = windowed ? Math.max(0, Math.floor(scroll / rowHeight) - 6) : 0;
  const end = windowed ? Math.min(drawerRows.length, Math.ceil((scroll + height) / rowHeight) + 6) : drawerRows.length;
  if (firstRow === start && lastRow === end) return;
  firstRow = start; lastRow = end;
  topSpace.style.height = `${start * rowHeight}px`; bottomSpace.style.height = `${(drawerRows.length - end) * rowHeight}px`;
  const rows = drawerRows.slice(start, end), wanted = new Set(rows.map(({ page }) => page.id));
  for (const [id, row] of visibleRows) if (!wanted.has(id)) { row.remove(); visibleRows.delete(id); }
  let next: HTMLElement = bottomSpace;
  for (const { page, depth, hasChildren } of rows.reverse()) {
    const existing = visibleRows.get(page.id);
    if (existing) { if (existing.nextSibling !== next) pageList.insertBefore(existing, next); next = existing; continue; }
    const row = document.createElement("div"); row.className = "mobile-page-tree-row";
    row.dataset.depth = String(depth); row.style.setProperty("--depth", String(depth));
    if (hasChildren) {
      const toggle = document.createElement("button"); toggle.type = "button"; toggle.className = "mobile-page-toggle";
      toggle.setAttribute("aria-label", `Expand or collapse ${page.title}`);
      const expanded = expandedPages.has(page.id);
      toggle.setAttribute("aria-expanded", String(expanded));
      toggle.innerHTML = icon(expanded ? "chevron-down" : "chevron-right");
      toggle.onclick = () => {
        if (expanded) expandedPages.delete(page.id); else expandedPages.add(page.id);
        pageListDirty = true; renderPages();
      };
      row.append(toggle);
    } else {
      const spacer = document.createElement("span"); spacer.className = "mobile-page-toggle-space"; row.append(spacer);
    }
    const button = document.createElement("button"); button.type = "button"; button.className = "mobile-page-row";
    button.dataset.pageId = page.id; button.setAttribute("aria-current", String(page.id === activeId));
    button.append(pageIconElement(page.icon));
    const text = document.createElement("span"); text.textContent = page.title; button.append(text);
    button.onclick = () => enqueue(async () => {
      if (await leavePage()) { if (session?.draft.id === page.id && !graphActive && !libraryActive) closeDialogs(); else await openPage(page.id); }
    });
    row.append(button); pageList.insertBefore(row, next); visibleRows.set(page.id, row); next = row;
  }
  refreshIcons();
}
pageList.addEventListener("scroll", () => { if (drawer.open) renderPages(); }, { passive: true });
new ResizeObserver(() => { if (drawer.open) renderPages(); }).observe(pageList);
async function openPage(id: string, routeChange: RouteChange = "visit"): Promise<void> {
  const database = databases.find(item => (item.pageId ?? item.id) === id);
  if (database && !isWikiDatabase(database)) return openDatabases(database.id, false, routeChange);
  const { page, source } = await vault.navigationPage(id);
  if (page.trashed) throw new VaultError(404, "Page is in Trash");
  if (page.databaseId && !isWikiDatabase(database)) return openDatabases(page.databaseId, false, routeChange);
  // A newly linked page can be opened before the next notebook snapshot.
  if (!pages.some(listed => listed.id === page.id)) updateListedPage(await vault.get(page.id, { activeOnly: true }));
  const selectedVault = vault;
  const nextSession = new MobileDraftSession(page, draftKey(page.id), localStorage,
    async (id, input, revision, schemaRevision) => selectedVault.update(id, input, revision, schemaRevision),
    () => { if (session === nextSession) renderState(); }, source?.revision);
  clearDerivedView();
  editingTools.reset(); workspace?.destroy(); databaseWorkspace?.destroy(); databaseWorkspace = undefined; databaseRoute = undefined;
  databaseBack.hidden = true; databaseMount.hidden = true; databaseMount.replaceChildren(); recordSource = source; recordMetadata = "";
  session = nextSession; title.value = session.draft.title;
  closeDialogs(); app.querySelector<HTMLElement>(".mobile-empty")!.hidden = true;
  mount.hidden = false; pageHeader.hidden = false; coverImage.removeAttribute("data-cover"); pageEmblem.removeAttribute("data-icon");
  app.querySelector<HTMLElement>(".mobile-tools")!.hidden = false;
  workspace = new MarkdownWorkspace(mount, {
    interactionMode: "touch",
    canTouchDrag: () => !keyboardVisible && !editingTools.panelOpen && !document.querySelector("dialog[open]") && workspace?.activePane === "document",
    source: session.draft.body, config: session.draft.syntax ?? defaultSyntax(session.draft.bodyFormat),
    mode: "document", pages: () => pages, currentPage: () => session?.draft,
    titleField: title,
    onPageTitleChange: value => { title.value = value; },
    onChange: change, onError: tell, onInsert: showInsert, onSavePage: save,
    onMode: mode => updateMode(mode),
    onOpenPage: (id, reference) => enqueue(async () => { if (await leavePage()) { await openPage(id); if (reference) workspace?.blocks.scrollToReference(reference); } }),
    onCreatePage: async (name, parent) => vault.create({ title: name, parent, body: "", syntax: { ...defaultSyntax(), variant: "notdown" } }),
  });
  updateMode("document"); renderState();
  renderBacklinks();
  const wiki = databases.find(item => isWikiDatabase(item) && (item.pageId === id || item.homePageId === id));
  wikiNavigation.replaceChildren(); wikiNavigation.hidden = !wiki;
  if (wiki) {
    const home = document.createElement("button"); home.textContent = "Home"; home.setAttribute("aria-current", "page");
    const all = document.createElement("button"); all.textContent = "All pages"; all.onclick = () => { void enqueue(async () => { if (await leavePage()) await openDatabases(wiki.id, true); }); };
    wikiNavigation.append(home, all);
  }
  localStorage.setItem(`notdown-mobile-last-page:${vaultId}`, page.id);
  rememberRoute(`#page/${encodeURIComponent(page.id)}`, routeChange);
  renderParentLink();
  content.scrollTop = 0;
  updateCoverToolbar();
}
function renderRecordProperties() {
  if (!recordSource || !session) { recordProperties.hidden = true; recordProperties.replaceChildren(); return; }
  const draft = session.draft;
  let metadata: Record<string, unknown>;
  try { metadata = documentMetadata(draft.body).values; }
  catch { recordMetadata = ""; recordProperties.hidden = true; return; }
  const signature = JSON.stringify([draft.id, draft.title, metadata]);
  if (recordMetadata === signature) return;
  recordMetadata = signature; recordProperties.hidden = false; recordProperties.replaceChildren();
  const owner = databases.find(database => database.dataSourceIds.includes(recordSource!.id));
  if (owner) {
    const back = document.createElement("button"); back.type = "button"; back.textContent = "← Back to database";
    back.onclick = () => { void enqueue(async () => { if (await leavePage()) await openDatabases(owner.id); }); }; recordProperties.append(back);
  }
  const references = [...pages.filter(item => item.id !== draft.id), draft];
  projectSubitems(references, recordSource);
  for (const field of recordSource.properties.filter(field => field.type !== "title")) {
    const row = document.createElement("div"); row.className = "database-page-property";
    const label = document.createElement("span"); label.textContent = field.name;
    const nested = metadata.properties && typeof metadata.properties === "object" ? metadata.properties as Record<string, unknown> : {};
    const value = Object.hasOwn(nested, field.key) ? nested[field.key] : Object.hasOwn(metadata, field.key) ? metadata[field.key] : subitemValue(draft, field);
    const cell = propertyInput(field, draft, value, value => {
      if (session?.draft.id !== draft.id) return;
      const current = session.draft;
      session.change({ body: current.body, title: current.title, syntax: current.syntax, properties: { ...current.properties, [field.key]: value } });
      clearTimeout(timer); timer = setTimeout(() => { void save().catch(tell); }, 300);
    }, false, references);
    row.append(label, cell); recordProperties.append(row);
  }
}
async function openDatabases(id?: string, showPages = false, change: RouteChange = "visit"): Promise<void> {
  // Resolve before destroying the current editor so a failed read keeps its draft visible.
  const snapshot = id ? await vault.databases.get(id) : undefined;
  if (id && snapshot && isWikiDatabase(snapshot.database) && !showPages && !snapshot.hostPage?.databaseProxy)
    return openPage(typeof snapshot.database.homePageId === "string" ? snapshot.database.homePageId : snapshot.database.pageId ?? id, change);
  clearDerivedView();
  editingTools.reset(); workspace?.destroy(); workspace = undefined; session = undefined; recordSource = undefined;
  databaseWorkspace?.destroy(); databaseRoute = { id, showPages };
  mount.hidden = true; recordProperties.hidden = true; databaseMount.hidden = false;
  databaseBack.hidden = !id;
  wikiNavigation.hidden = true;
  hidePageHeader();
  for (const selector of [".mobile-tools", "#mobile-recovery", ".mobile-empty"]) app.querySelector<HTMLElement>(selector)!.hidden = true;
  closeDialogs();
  databaseWorkspace = new DatabaseWorkspace(databaseMount, {
    vaultKey: vault.vaultPath, interactionMode: "touch", changed: updateListedPage,
    openPage: id => enqueue(async () => { if (await leavePage()) await openPage(id); }),
    openDatabase: id => enqueue(async () => { if (await leavePage()) await openDatabases(id); }),
    createDatabase: () => enqueue(() => createDatabase()),
    createWiki: () => enqueue(() => createDatabase(undefined, "wiki")),

  });
  await databaseWorkspace.load(id, snapshot);
  rememberRoute(id ? `#database/${encodeURIComponent(id)}${showPages ? "#pages" : ""}` : "#databases", change);
  renderParentLink();
  app.querySelector<HTMLElement>("#mobile-content")!.scrollTop = 0;
}
async function createDatabase(mode?: "full" | "inline" | "choose", kind: "database" | "wiki" = "database", creation?: DatabaseCreation) {
  if (mode === "choose") {
    if (setupRequired || !await leavePage()) return;
    await chooseDatabase({ inlineAllowed: !!workspace && commandEnabled(workspace.session.snapshot.config, "database_inline"), create: draft => createDatabase(draft.mode, "database", draft) });
    return;
  }
  if (setupRequired || !await leavePage()) return;
  const owner = mode ? session?.draft : undefined;
  if (mode && (!owner || !workspace)) return;
  if (mode === "inline" && !commandEnabled(workspace!.session.snapshot.config, "database_inline")) return;
  app.inert = true;
  try {
    const snapshot = await vault.databases.create({ title: creation?.title ?? (kind === "wiki" ? "New wiki" : "New database"), kind, parent: owner?.id ?? null, ...(owner ? { parentRevision: owner.revision } : {}), ...(creation?.source ? { dataSourceId: creation.source.id, sourceRevision: creation.source.revision } : {}) });
    await refreshPages();
    if (owner && workspace) {
      const reference = commandEnabled(workspace.session.snapshot.config, "database_inline")
        ? databaseReference(snapshot.database.pageId ?? snapshot.database.id, "", mode === "inline", kind === "wiki")
        : `[${snapshot.database.title}](#database/${snapshot.database.id})`;
      workspace.insert(`\n${reference}\n`);
      if (!await save()) { tell("Database created in Pages. Its reference remains in your unsaved draft."); return; }
    }
    if (mode !== "inline") await openDatabases(snapshot.database.id);
  } finally { app.inert = false; }
}
function updateMode(mode: EditMode) {
  // These are exclusive views; toolbar actions follow the visible pane even
  // before the user taps into its editor and triggers focusin.
  if (workspace && mode !== "split") workspace.activePane = mode;
  viewSelect.value = mode;
  editingTools.reset();
}
function clearDerivedView() {
  derivedCleanup?.(); derivedCleanup = undefined;
  graphActive = false;
  libraryActive = false;
  ++backlinksGeneration; backlinksMount.hidden = true; backlinksMount.replaceChildren();
  derivedMount.hidden = true; derivedMount.replaceChildren(); derivedMount.classList.remove("mobile-outline", "mobile-graph", "mobile-library"); title.readOnly = false;
}
function renderBacklinks() {
  const generation = ++backlinksGeneration, target = session?.draft;
  backlinksMount.hidden = true; backlinksMount.replaceChildren();
  if (!target || graphActive || libraryActive || !derivedMount.hidden) return;
  const isCurrent = () => generation === backlinksGeneration && session?.draft.id === target.id;
  void backlinks.incoming(pages, target, isCurrent, readBacklinks).then(incoming => {
    if (!incoming?.length || !isCurrent()) return;
    const heading = document.createElement("h2"); heading.textContent = `Backlinks · ${incoming.length}`;
    backlinksMount.append(heading);
    for (const page of incoming) {
      const button = document.createElement("button"); button.type = "button";
      button.append(pageIconElement(page.icon), document.createTextNode(page.title));
      button.onclick = () => { void enqueue(async () => { if (await leavePage()) await openPage(page.id); }); };
      backlinksMount.append(button);
    }
    backlinksMount.hidden = false;
  }).catch(error => { if (isCurrent()) tell(error); });
}
function outlineTree(nodes: OutlineNode[]): HTMLElement {
  const list = document.createElement("ul");
  for (const node of nodes) {
    const item = document.createElement("li"), details = document.createElement("details"), summary = document.createElement("summary");
    details.open = true; summary.textContent = node.text; details.append(summary);
    if (node.children.length) details.append(outlineTree(node.children));
    item.append(details); list.append(item);
  }
  return list;
}
async function switchPageView(view: PageView) {
  if (view === "split") return false;
  if (!workspace || !session) return false;
  if (!await leavePage()) { viewSelect.value = derivedMount.hidden ? workspace.root.dataset.mode ?? "document" : viewSelect.dataset.current ?? "document"; return false; }
  clearDerivedView(); editingTools.reset();
  const derived = view === "outline" || view === "mindmap";
  mount.hidden = derived; title.readOnly = derived;
  app.querySelector<HTMLElement>(".mobile-tools")!.hidden = derived;
  if (derived) {
    dismissKeyboard(); derivedMount.hidden = false;
    const page = session.draft;
    if (view === "mindmap") derivedCleanup = mountMindmap(derivedMount, buildMindmap(page.title, page.body, page.bodyFormat, page.syntax), {
      interactionMode: "touch",
      syntax: page.syntax ?? defaultSyntax(page.bodyFormat), pages: () => pages, currentPage: () => session?.draft,
      onOpenPage: id => { void enqueue(async () => { if (await leavePage()) await openPage(id); }); }, onError: tell,
    });
    else {
      const outline = getOutline(page.body, page.bodyFormat, page.syntax);
      derivedMount.classList.add("mobile-outline");
      if (outline.length) derivedMount.append(outlineTree(outline));
      else derivedMount.textContent = "Add headings or lists to see your outline here.";
    }
  } else {
    if (!await workspace.setMode(view)) { viewSelect.value = workspace.root.dataset.mode ?? "document"; return false; }
    updateMode(view);
  }
  viewSelect.value = view; viewSelect.dataset.current = view;
  renderBacklinks();
  return true;
}
viewSelect.onchange = () => { const view = viewSelect.value as PageView; void enqueue(async () => { if (await switchPageView(view)) menu.close(); }); };
function openGraph(change: RouteChange) {
  clearDerivedView(); editingTools.reset(); closeDialogs();
  graphActive = true; mount.hidden = true; databaseMount.hidden = true; databaseBack.hidden = true; recordProperties.hidden = true; wikiNavigation.hidden = true;
  hidePageHeader();
  for (const selector of [".mobile-tools", "#mobile-recovery", ".mobile-empty"]) app.querySelector<HTMLElement>(selector)!.hidden = true;
  renderParentLink();
  dismissKeyboard();
  derivedMount.classList.add("mobile-graph");
  derivedMount.hidden = false; derivedMount.innerHTML = graphHTML(pages, "touch");
  if (pages.length) derivedCleanup = mountGraph(derivedMount, pages, pages);
  rememberRoute("#graph", change);
}
function openLibrary(change: RouteChange) {
  clearDerivedView(); editingTools.reset(); closeDialogs(); dismissKeyboard();
  libraryActive = true; mount.hidden = true; databaseMount.hidden = true; databaseBack.hidden = true; recordProperties.hidden = true; wikiNavigation.hidden = true;
  hidePageHeader();
  for (const selector of [".mobile-tools", "#mobile-recovery", ".mobile-empty"]) app.querySelector<HTMLElement>(selector)!.hidden = true;
  renderParentLink();
  derivedMount.hidden = false; derivedMount.classList.add("mobile-library");
  derivedCleanup = mountMobileLibrary(derivedMount, pages, {
    vaultKey: vault.vaultPath, scrollRoot: app.querySelector("#mobile-content")!, resolveUrl: resolveAssetUrl,
    openPage: id => { void enqueue(async () => { if (await leavePage()) await openPage(id); }); },
  });
  rememberRoute("#vault", change);
}
async function openRoute(hash: string, change: RouteChange): Promise<boolean> {
  if (hash === "#graph") openGraph(change);
  else if (hash === "#vault") openLibrary(change);
  else if (hash === "#databases") await openDatabases(undefined, false, change);
  else {
    const route = hash.match(/^#(page|database)\/([^#]+)(?:#pages)?$/);
    if (!route) return false;
    let id: string;
    try { id = decodeURIComponent(route[2]); } catch { return false; }
    const isDatabase = route[1] === "database";
    // Restored destinations may have disappeared in Trash or during sync.
    if (change === "restore" && !(isDatabase ? databases : pages).some(item => item.id === id)) return false;
    try {
      if (isDatabase) await openDatabases(id, hash.endsWith("#pages"), change);
      else await openPage(id, change);
    } catch (error) {
      if (change === "restore" && error instanceof VaultError && error.status === 404) return false;
      throw error;
    }
  }
  return true;
}
function visitRoute(hash: string) {
  return enqueue(async () => { if (await leavePage()) await openRoute(hash, "visit"); });
}
async function showAttachments() {
  if (!await leavePage()) return;
  closeDialogs(); editingTools.closePanel(); dismissKeyboard();
  const selectedVault = vault, owner = !graphActive && !libraryActive ? session : undefined, editor = owner && derivedMount.hidden ? workspace : undefined;
  const config = editor?.session.snapshot.config, signature = JSON.stringify(config);
  openAssetLibrary({
    vaultKey: selectedVault.vaultPath, pageId: owner?.draft.id, pageTitle: owner?.draft.title, autofocusSearch: false,
    resolveUrl: resolveAssetUrl,
    onDownload: async asset => {
      const bytes = await selectedVault.readAsset(asset.path);
      await exportFile(new Blob([Uint8Array.from(bytes)], { type: asset.contentType }), asset.originalName || asset.name);
    },
    canInsert: config ? kind => commandEnabled(config, kind) : undefined,
    onInsert: editor && owner && config ? (asset, kind) => {
      if (vault !== selectedVault || session !== owner || workspace !== editor || graphActive || libraryActive || JSON.stringify(editor.session.snapshot.config) !== signature) { tell("The page changed. Reopen Attachments to choose where to insert the file."); return false; }
      editor.insert(mediaInsertMarkdown(kind, asset.name, asset.path.split("/").map(encodeURIComponent).join("/"), config));
      void enqueue(save); return true;
    } : undefined,
    onOpenPage: reference => enqueue(async () => { if (await leavePage()) await openPage(reference.pageId); }),
  });
}
async function refreshNotebookName(status?: SyncStatus) {
  status ??= await vault.sync.status();
  app.querySelector(".mobile-header strong")!.textContent = status.vaultName || "Notdown";
  if (status.vaultId) localStorage.setItem(`notdown-mobile-replica:${replicaKey(status, { id: status.vaultId, name: status.vaultName ?? "", folder: status.folder })}`, vaultId);
}
function replicaKey(status: SyncStatus, notebook: CloudNotebook) {
  return hashBytes(JSON.stringify([status.provider, status.url, status.email, notebook.folder ?? "", notebook.id])).slice(0, 24);
}
async function connectNotebook(notebook: CloudNotebook) {
  const selectedVault = vault, wasScheduled = !!stopSync;
  app.inert = true; stopSync?.(); stopSync = undefined;
  try {
    if (!await leavePage()) throw new Error("Save or recover the current edit before switching notebooks.");
    const status = await selectedVault.sync.status(), key = replicaKey(status, notebook);
    const previous = localStorage.getItem(`notdown-mobile-replica:${key}`);
    const id = previous && /^[a-zA-Z0-9-]{1,64}$/.test(previous) ? previous : `cloud-${key}`;
    const next = createVault(`/vaults/${id}`, platform, { syncFetch: native ? nativeSyncFetch : undefined, syncRunLifecycle: native ? nativeSyncRunLifecycle : undefined, privateReplica: true });
    await selectedVault.sync.connectReplica(next.syncStore, notebook);
    localStorage.setItem(`notdown-mobile-replica:${key}`, id);
    await switchVault(id, next);
    if (!mobileNotebookReady(await next.sync.status())) {
      await next.sync.run(); await syncHooks(next).afterSync?.();
    }
  } finally {
    app.inert = false;
    if (vault === selectedVault && wasScheduled && !stopSync) stopSync = installSyncScheduler(syncHooks(vault));
  }
}
async function showNotebookPicker() {
  if (!await leavePage()) return;
  const selectedVault = vault, status = await selectedVault.sync.status();
  if (!status.signedIn) { await showSync(); return; }
  if (status.vaultId) localStorage.setItem(`notdown-mobile-replica:${replicaKey(status, { id: status.vaultId, name: status.vaultName ?? "", folder: status.folder })}`, vaultId);
  closeDialogs();
  const dialog = mobileDialog("Switch notebook", `<p>Select a cloud notebook using your signed-in account. Each notebook keeps its own offline copy.</p><p role="status" data-message>Loading cloud notebooks…</p><div class="mobile-notebook-list"></div>`);
  const message = dialog.querySelector<HTMLElement>("[data-message]")!, list = dialog.querySelector<HTMLElement>(".mobile-notebook-list")!;
  try {
    const notebooks = await selectedVault.sync.handle("notebooks", "GET") as CloudNotebook[];
    if (!dialog.open || selectedVault !== vault) return;
    message.textContent = notebooks.length ? status.provider === "webdav" ? "WebDAV notebooks in the same parent folder." : "Cloud notebooks for this account." : "No cloud notebooks found.";
    for (const notebook of notebooks) {
      const button = document.createElement("button"); button.type = "button"; button.textContent = notebook.name;
      if (notebook.folder) { const folder = document.createElement("small"); folder.textContent = notebook.folder; button.append(folder); }
      const current = notebook.id === status.vaultId && notebook.folder === status.folder;
      button.setAttribute("aria-current", String(current)); button.disabled = current;
      button.onclick = async () => {
        list.querySelectorAll("button").forEach(control => control.disabled = true);
        try {
          await connectNotebook(notebook); dialog.close();
        } catch (error) {
          if (dialog.open) message.textContent = error instanceof Error ? error.message : String(error);
          else tell(error);
        } finally {
          list.querySelectorAll("button").forEach(control => control.disabled = control.getAttribute("aria-current") === "true");
        }
      };
      list.append(button);
    }
  } catch (error) { message.textContent = error instanceof Error ? error.message : String(error); }
}
async function switchVault(id: string, supplied?: MobileVault) {
  stopSync?.(); stopSync = undefined; clearTimeout(timer);
  const next = supplied ?? createVault(`/vaults/${id}`, platform, { syncFetch: native ? nativeSyncFetch : undefined, syncRunLifecycle: native ? nativeSyncRunLifecycle : undefined, privateReplica: true });
  const snapshot = await next.navigationSnapshot();
  clearDerivedView();
  editingTools.reset(); workspace?.destroy(); workspace = undefined; session = undefined;
  databaseWorkspace?.destroy(); databaseWorkspace = undefined; databaseRoute = undefined; recordSource = undefined;
  databaseBack.hidden = true; databaseMount.hidden = true; databaseMount.replaceChildren(); recordProperties.hidden = true;
  parentLink.hidden = true; hidePageHeader();
  assets.clear();
  referenceIndex?.abort();
  if (vaultId !== id) {
    previousRoutes.length = 0; expandedPages.clear();
    referenceParser.clear(); setExternalLibrary({ revision: "", entities: [], warnings: [] });
  }
  vaultId = id; vault = next; pages = snapshot.pages; databases = snapshot.databases;
  referenceParser.retain(pages);
  loadedSyncGeneration = snapshot.generation;
  await refreshPeople();
  const syncStatus = await next.sync.status();
  setupRequired = !mobileNotebookReady(syncStatus);
  app.dataset.connected = String(!setupRequired);
  const empty = app.querySelector<HTMLElement>(".mobile-empty")!;
  empty.innerHTML = setupRequired
    ? `<img src="${notdownIcon}" alt=""><h1>Connect your cloud notebook</h1><p>Use the same cloud notebook as your computer.</p><button type="button" class="mobile-primary" data-action="sync">Set up cloud sync</button>`
    : `<img src="${notdownIcon}" alt=""><h1>Your notebook is connected.</h1><p>New pages sync with your computer.</p><button type="button" class="mobile-primary" data-action="new">Create a page</button>`;
  if (syncStatus.signedIn && syncStatus.vaultId) stopSync = installSyncScheduler(syncHooks(next));
  localStorage.setItem("notdown-mobile-active-vault", id);
  await refreshNotebookName(syncStatus); search.value = ""; renderPages();
  if (setupRequired) {
    previousRoutes.length = 0; viewHash = ""; history.replaceState(null, "", location.pathname + location.search);
    mount.hidden = true; mount.replaceChildren(); empty.hidden = false;
    for (const selector of [".mobile-tools", "#mobile-recovery"]) app.querySelector<HTMLElement>(selector)!.hidden = true;
    await showSync(); return;
  }
  const last = localStorage.getItem(`notdown-mobile-last-page:${id}`);
  const route = localStorage.getItem(`notdown-mobile-last-route:${id}`);
  if (!route || !await openRoute(route, "restore")) {
    if (pages.length) await openPage(pages.find(page => page.id === last)?.id ?? pages[0].id, "restore");
    else {
      viewHash = ""; history.replaceState(null, "", location.pathname + location.search);
      closeDialogs(); mount.hidden = true; mount.replaceChildren(); empty.hidden = false;
      for (const selector of [".mobile-tools", "#mobile-recovery"]) app.querySelector<HTMLElement>(selector)!.hidden = true;
    }
  }
  updateReferences(snapshot.readReferences);
}
function syncHooks(selectedVault: MobileVault): SyncHooks {
  return {
    canStartSync: () => !native || mobileForeground,
    signedIn: async () => { if (native) await NativeVault.commitAutofill().catch(() => {}); },
    beforeSync: async () => {
      if (selectedVault !== vault || native && !(await NativeVault.appState()).foreground || !await save()) return false;
      return selectedVault === vault && (!native || (await NativeVault.appState()).foreground);
    },
    afterSync: async result => {
      if (selectedVault !== vault) return;
      if (setupRequired) {
        if (mobileNotebookReady(await selectedVault.sync.status())) {
          await switchVault(vaultId, selectedVault);
          syncDialog?.close(); syncDialog?.remove(); syncDialog = undefined;
        }
        return;
      }
      if (native && result?.downloaded === 0 && result.uploaded === 0 && result.conflicts === 0 && loadedSyncGeneration === selectedVault.syncStore.contentGeneration) return;
      const active = session, activeDatabase = databaseRoute, activeGraph = graphActive, activeLibrary = libraryActive, activeView = viewSelect.value as PageView;
      const { pages: latest, databases: resources, readReferences, generation } = await selectedVault.navigationSnapshot();
      if (selectedVault !== vault) return;
      updateReferences(readReferences);
      await refreshPeople();
      if (selectedVault !== vault || session !== active || databaseRoute !== activeDatabase || graphActive !== activeGraph || libraryActive !== activeLibrary || viewSelect.value !== activeView || !capture() || session?.dirty || session?.saving || session?.failure || databaseWorkspace?.dirty || workspace?.blocks.databaseViewsDirty) return;
      pages = latest; databases = resources; loadedSyncGeneration = generation; pageListDirty = true; renderPages();
      referenceParser.retain(pages);
      const current = latest.find(page => page.id === active?.draft.id);
      // Inline databases and record schemas can change independently of their host page.
      if (!activeGraph && !activeLibrary && !activeDatabase && current && active && !current.dataSourceId && current.revision === active.base.revision && !mount.querySelector(".pm-object-database")) { renderParentLink(); renderBacklinks(); return; }
      if (!activeGraph && !activeLibrary && !activeDatabase && !active && !latest.length) return;
      // Only the short local reload is inert; typing during the network transfer remains editable and recoverable.
      mount.inert = true; databaseMount.inert = true; title.disabled = true;
      const reopenSync = syncDialog?.open;
      try {
        assets.clear();
        if (activeGraph) openGraph("restore");
        else if (activeLibrary) openLibrary("restore");
        else if (activeDatabase && (!activeDatabase.id || resources.some(item => item.id === activeDatabase.id))) await openDatabases(activeDatabase.id, activeDatabase.showPages, "restore");
        else if (activeDatabase) await openDatabases(undefined, false, "restore");
        else if (current) { await openPage(current.id, "restore"); if (activeView !== "document") await switchPageView(activeView); }
        else if (!active && latest.length) await openPage(latest[0].id, "restore");
        else if (active) await switchVault(vaultId, selectedVault);
      } finally { mount.inert = false; databaseMount.inert = false; title.disabled = false; if (reopenSync && syncDialog?.isConnected && !syncDialog.open) syncDialog.showModal(); }
    },
  };
}
async function showSync() {
  if (!await leavePage()) return;
  closeDialogs(); syncDialog?.remove();
  syncDialog = document.createElement("dialog"); syncDialog.className = "mobile-sync-dialog"; syncDialog.setAttribute("aria-label", "Cloud sync");
  syncDialog.addEventListener("cancel", event => { if (setupRequired) event.preventDefault(); });
  const close = document.createElement("button"); close.type = "button"; close.className = "secondary-button"; close.textContent = "Close"; close.onclick = () => syncDialog?.close();
  close.hidden = setupRequired;
  syncDialog.append(close); app.append(syncDialog); syncDialog.showModal();
  if ((await vault.sync.status()).signedIn) {
    const choose = document.createElement("button"); choose.type = "button"; choose.textContent = "Switch notebook";
    choose.onclick = () => { void enqueue(showNotebookPicker); }; syncDialog.prepend(choose);
  }
  await mountSyncSettings(syncDialog, syncHooks(vault), { existingOnly: true, onStatus: async status => {
    if (!mobileNotebookReady(status) && !setupRequired) await switchVault(vaultId, vault);
  }, connectNotebook });
}
async function newPage(parent?: Page) {
  if (setupRequired) { await showSync(); return; }
  if (!await leavePage()) return;
  const page = await vault.create({ title: "Untitled page", body: "", syntax: { ...defaultSyntax(), variant: "notdown" }, ...(parent ? { parent: parent.id, parentRevision: parent.revision } : {}) });
  pages = await vault.list(); await openPage(page.id); workspace?.blocks.focus();
}
function showMenu(heading: string, buttons: { label: string; action: () => void; disabled?: boolean; danger?: boolean; pressed?: boolean }[], note?: string) {
  editingTools.closePanel();
  dismissKeyboard();
  closeDialogs(); app.querySelector("#mobile-menu-title")!.textContent = heading;
  const container = app.querySelector<HTMLElement>("#mobile-menu-items")!; container.replaceChildren();
  if (note) { const text = document.createElement("p"); text.className = "mobile-sheet-note"; text.textContent = note; container.append(text); }
  for (const item of buttons) {
    const button = document.createElement("button");
    button.type = "button"; button.textContent = item.label; button.disabled = !!item.disabled;
    if (item.danger) button.className = "mobile-danger";
    if (item.pressed !== undefined) button.setAttribute("aria-pressed", String(item.pressed));
    button.onclick = () => { menu.close(); item.action(); };
    container.append(button);
  }
  container.scrollTop = 0;
  menu.showModal();
}

app.addEventListener(touchBlockMenuEvent, event => {
  const { title, items } = (event as CustomEvent<TouchBlockMenu>).detail;
  showMenu(title, items.map(item => ({ ...item, action: () => applied(item.run()) })));
});

function mountDialectPicker() {
  if (!workspace || !session) return;
  const target = workspace, draft = session;
  const field = document.createElement("label"); field.className = "mobile-dialect-field";
  field.textContent = "Page dialect";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Page dialect");
  for (const group of dialectGroups) {
    const options = document.createElement("optgroup"); options.label = group.label;
    for (const dialect of group.dialects) options.append(new Option(dialect.label, dialect.id));
    select.append(options);
  }
  select.value = target.session.snapshot.config.variant;
  select.onchange = () => {
    const variant = select.value as SyntaxConfig["variant"];
    select.disabled = true;
    void enqueue(async () => {
      try {
        if (workspace !== target || session !== draft) return;
        if (!await save()) {
          tell("The dialect was not changed. Finish the current input or resolve the save problem first.");
          return;
        }
        const config = target.session.snapshot.config;
        if (config.variant === variant) return;
        target.configure({ ...config, variant, extensions: resetExtensions(config) });
        if (!await save()) tell("The changed dialect is kept in your recovery draft. Resolve the save problem before leaving this page.");
      } finally {
        select.value = target.session.snapshot.config.variant;
        select.disabled = false;
      }
    });
  };
  field.append(select);
  app.querySelector("#mobile-menu-items > button")!.before(field);
}
function mountPageViewPicker() {
  if (!workspace || !session) return;
  const field = document.createElement("label"); field.className = "mobile-view-field";
  field.textContent = "Page view"; field.append(viewSelect);
  app.querySelector("#mobile-menu-items > button")!.before(field);
}
type TouchSelection = NonNullable<ReturnType<MarkdownWorkspace["blocks"]["touchSelection"]>>;
function touchSelection() {
  const selection = workspace?.blocks.touchSelection();
  if (!selection) tell("Finish the current input before opening editing tools.");
  return selection;
}
function applied(success: boolean) { if (!success) tell("The content changed or this action is unavailable. Tap the content and try again."); }
function showInsert(convert = false, selected?: TouchSelection) {
  closeDialogs(); editingTools.openBlocks(convert, selected);
}
function showBlockActions() {
  if (!workspace || workspace.activePane !== "document") return;
  const selection = touchSelection();
  if (!selection) return;
  const buttons = [
    { label: "Turn into…", disabled: !selection.canConvert, action: () => showInsert(true, selection) },
    ...([["insert-after", "Insert text below"], ["up", "Move up"], ["down", "Move down"], ["indent", "Indent"], ["outdent", "Outdent"], ["duplicate", "Duplicate block"], ["delete", "Delete block"]] as const).map(([action, label]) => ({
      label, disabled: !selection.can(action), danger: action === "delete", action: () => applied(selection.run(action)),
    })),
  ];
  if (selection.inTable) buttons.splice(1, 0, ...([["row-after", "Insert row below"], ["column-after", "Insert column right"], ["delete-row", "Delete row"], ["delete-column", "Delete column"]] as const).map(([action, label]) => ({
    label, disabled: !selection.canTable(action), danger: action.startsWith("delete"), action: () => applied(selection.table(action)),
  })));
  showMenu("Block actions", buttons, [selection.label, selection.preview].filter(Boolean).join(" · "));
}
function selectImage() {
  if (!workspace || !session) return;
  workspace.blocks.captureSelection(); attachmentPage = session.draft.id;
  app.querySelector<HTMLInputElement>("#mobile-image")!.click();
}
const editingTools = new MobileEditingToolbar(app.querySelector(".mobile-tools")!, app.querySelector("#mobile-tool-panel")!, {
  workspace: () => workspace,
  hideKeyboard: () => { dismissKeyboard(); enqueue(save); },
  image: selectImage, more: showBlockActions, error: tell,
  database: mode => { void enqueue(() => createDatabase(mode === "wiki" ? "full" : mode, mode === "wiki" ? "wiki" : "database")); },
});
mount.addEventListener("pointerdown", () => editingTools.closePanel(), { capture: true });
for (const name of ["editor-selection-change", "input", "compositionstart", "compositionend", "focusin"])
  mount.addEventListener(name, () => editingTools.schedule());
async function backup() {
  if (!await leavePage()) return;
  tell("Preparing backup…");
  const saved = await exportVaultZip(writeVaultZip(await vault.exportFiles()));
  if (saved) tell("Notebook backup exported.");
}
async function copyRecovery() {
  if (!session || !capture()) return;
  const original = session, draft = original.draft;
  const copy = await vault.create({ title: `${draft.title.slice(0, 475)} (recovered)`, body: draft.body, bodyFormat: draft.bodyFormat,
    syntax: draft.syntax, properties: draft.properties, icon: draft.icon });
  original.releaseCopiedDraft(); pages = await vault.list(); await openPage(copy.id);
  tell("Draft saved as a new page. The original page and conflict history are preserved.");
}
async function pageAction(action: "settings" | "favorite" | "duplicate" | "child" | "history" | "export" | "trash") {
  if (!await leavePage() || !session) return;
  const page = session.base, selectedVault = vault, schemaRevision = recordSource?.revision;
  const changed = async (saved: Page) => {
    await refreshPages(); await openPage(saved.id);
  };
  if (action === "settings") {
    openMobilePageSettings(page, pages, async patch => {
      app.inert = true;
      try { await changed(await selectedVault.update(page.id, patch, page.revision, schemaRevision)); }
      finally { app.inert = false; }
    });
  } else if (action === "history") {
    await openPageHistory(page, { modal: mobileDialog, restored: async saved => {
      document.querySelector<HTMLDialogElement>(".mobile-page-dialog[open]")?.close(); await changed(saved);
    } });
  } else if (action === "export") {
    const extension = page.syntax?.variant === "rmarkdown" ? "Rmd" : page.syntax?.variant === "quarto" ? "qmd" : "md";
    await exportFile(new Blob([page.body], { type: "text/markdown" }), `${page.title.replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").slice(0, 100) || "Page"}.${extension}`);
  } else if (action === "child" || action === "duplicate" || action === "favorite") {
    app.inert = true;
    try {
      if (action === "child") await newPage(page);
      else if (action === "duplicate") await changed(await selectedVault.duplicate(page.id, page.revision));
      else await changed(await selectedVault.update(page.id, { favorite: !page.favorite }, page.revision, schemaRevision));
    } finally { app.inert = false; }
  } else {
    const dialog = mobileDialog("Move to Trash?", `<p>The page and its child pages can be restored from Trash.</p><button type="button" class="mobile-danger" data-confirm-trash>Move to Trash</button><p role="status" data-message></p>`);
    dialog.querySelector<HTMLButtonElement>("[data-confirm-trash]")!.onclick = async event => {
      const button = event.currentTarget as HTMLButtonElement; button.disabled = true; app.inert = true;
      try {
        await selectedVault.update(page.id, { trashed: true }, page.revision, schemaRevision);
        await refreshPages(); dialog.close(); await switchVault(vaultId, selectedVault);
      } catch (error) { dialog.querySelector("[data-message]")!.textContent = error instanceof Error ? error.message : String(error); button.disabled = false; }
      finally { app.inert = false; }
    };
  }
}
const actions: Record<string, () => void | Promise<unknown>> = {
  pages: () => { editingTools.closePanel(); dismissKeyboard(); renderPages(); drawer.showModal(); }, new: () => newPage(),
  "switch-notebook": showNotebookPicker,
  cover: chooseCover,
  more: () => {
    showMenu("Notebook", [
      { label: "New page", action: () => enqueue(newPage) },
      { label: "Switch notebook", action: () => enqueue(showNotebookPicker) },
      { label: "Vault", action: () => visitRoute("#vault") },
      { label: "Attachments", action: () => enqueue(showAttachments) },
      { label: "Databases", action: () => enqueue(async () => { if (await leavePage()) await openDatabases(); }) },
      { label: "New database", action: () => enqueue(() => createDatabase()) },
      { label: "New wiki", action: () => enqueue(() => createDatabase(undefined, "wiki")) },
      { label: "Graph", action: () => visitRoute("#graph") },
      ...(session && !graphActive && !libraryActive ? [
        { label: "Page settings", action: () => enqueue(() => pageAction("settings")) },
        { label: session.draft.favorite ? "Remove from Favorites" : "Add to Favorites", action: () => enqueue(() => pageAction("favorite")) },
        { label: "New subpage", action: () => enqueue(() => pageAction("child")) },
        ...(!session.draft.databaseId ? [{ label: "Duplicate page", action: () => enqueue(() => pageAction("duplicate")) }, { label: "Page history", action: () => enqueue(() => pageAction("history")) }] : []),
        { label: "Export Markdown", action: () => enqueue(() => pageAction("export")) },
        { label: "Move to Trash", danger: true, action: () => enqueue(() => pageAction("trash")) },
      ] : []),
      { label: favoritesOnly ? "Show all pages" : "Favorites", action: () => { favoritesOnly = !favoritesOnly; pageListDirty = true; renderPages(); drawer.showModal(); } },
      { label: "Trash", action: () => enqueue(async () => { if (await leavePage()) await openMobileTrash(vault, async () => { await refreshPages(); renderPages(); }); }) },
      ...(session && !graphActive && !libraryActive && !session.draft.databaseId && !session.draft.dataSourceId ? [{ label: "Turn into wiki", action: () => enqueue(async () => { if (!await leavePage() || !session) return; const page = session.base; await vault.databases.turnIntoWiki(page.id, page.revision); await refreshPages(); await openPage(page.id); }) }] : []),
      ...(session?.draft.wiki && !graphActive && !libraryActive ? [{ label: "Undo wiki", action: () => enqueue(async () => { if (!await leavePage() || !session) return; const page = session.base, snapshot = await vault.databases.get(page.databaseId!); await vault.databases.undoWiki(snapshot.database.id, { baseRevision: snapshot.database.revision, hostRevision: page.revision }); await refreshPages(); await openPage(page.id); }) }] : []),
      { label: "Import Markdown", action: () => actions.import() },
      { label: "Export notebook ZIP", action: () => enqueue(backup) },
      { label: "Cloud sync", action: () => enqueue(showSync) },
    ], "Notes are saved on this device. A running sync can continue with the screen off. Export a separate backup before uninstalling.");
    if (!graphActive && !libraryActive) { mountPageViewPicker(); mountDialectPicker(); }
  },
  sync: showSync,
  save: async () => { await save(); }, retry: async () => { if (capture()) await session?.retry(); },
  "recover-copy": copyRecovery,
  import: () => { closeDialogs(); app.querySelector<HTMLInputElement>("#mobile-import")!.click(); }, export: backup,
};
document.addEventListener("notdown-database-structure-changed", () => { void refreshPages().catch(error => tell(error.message)); });
app.addEventListener("click", event => {
  if (app.dataset.ready !== "true") return;
  const button = (event.target as Element).closest<HTMLButtonElement>("button"); if (!button) return;
  if (button.hasAttribute("data-close")) { button.closest("dialog")?.close(); return; }
  if (setupRequired && button.dataset.action && button.dataset.action !== "sync") { enqueue(showSync); return; }
  const action = button.dataset.action && actions[button.dataset.action]; if (action) enqueue(async () => { await action(); });
});
search.oninput = renderPages;
title.oninput = () => {
  if (!session || !workspace || !title.value.trim()) return;
  workspace.setPageTitle(title.value);
  const snapshot = workspace.capture(); change(snapshot.source, snapshot.config);
};
title.onblur = () => { if (!title.value.trim()) title.value = session?.draft.title ?? ""; };
title.onkeydown = event => workspace?.handleTitleInput(event, title);
title.onbeforeinput = event => workspace?.handleTitleInput(event, title);

for (const dialog of [drawer, menu]) dialog.addEventListener("click", event => { if (event.target === dialog) { const rect = dialog.getBoundingClientRect(); if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close(); } });
app.querySelector<HTMLInputElement>("#mobile-import")!.onchange = event => {
  const input = event.target as HTMLInputElement, files = Array.from(input.files ?? []); input.value = "";
  enqueue(async () => {
    if (!files.length || setupRequired || !await leavePage()) return;
    if (files.some(file => /\.zip$/i.test(file.name))) {
      throw new Error("Restore vault ZIP backups on your computer, then sync the existing cloud notebook here.");
    } else {
      let last: Page | undefined;
      for (const file of files) {
        if (!/\.(md|markdown|rmd|qmd)$/i.test(file.name) || file.size > 10 * 1024 * 1024) throw new Error("Choose Markdown files smaller than 10 MB.");
        const variant = /\.rmd$/i.test(file.name) ? "rmarkdown" : /\.qmd$/i.test(file.name) ? "quarto" : "notdown";
        const body = Buffer.from(await file.arrayBuffer()).toString("utf8");
        const declared = documentMetadata(body).values.syntax;
        const syntax: SyntaxConfig = validSyntax(declared) ? declared : { ...defaultSyntax(), variant };
        last = await vault.create({ title: file.name.replace(/\.[^.]+$/, "").slice(0, 500) || "Imported page", body, syntax, bodyFormat: syntaxFormat(syntax) });
      }
      pages = await vault.list(); if (last) await openPage(last.id); tell(`${files.length} Markdown file(s) imported.`);
    }
  });
};
app.querySelector<HTMLInputElement>("#mobile-image")!.onchange = event => {
  const input = event.target as HTMLInputElement, file = input.files?.[0], target = attachmentPage; input.value = "";
  enqueue(async () => {
    if (!file || !workspace || session?.draft.id !== target) return;
    if (!/^image\/(png|jpeg|gif|webp|avif)$/.test(file.type) || file.size > 20 * 1024 * 1024) throw new Error("Choose a PNG, JPEG, GIF, WebP or AVIF image smaller than 20 MB.");
    const uploaded = await vault.uploadAsset(file.name, file.type, Buffer.from(await file.arrayBuffer()).toString("base64"));
    await assets.load(uploaded.path);
    workspace.insert(mediaInsertMarkdown("image", uploaded.name, uploaded.path, workspace.session.snapshot.config));
    await save();
  });
};
window.addEventListener("notdown:keyboard-dismiss", () => { dismissKeyboard(); enqueue(save); });
window.addEventListener("notdown:keyboard-state", event => {
  // Capacitor attaches event data directly to the Event (not CustomEvent.detail).
  keyboardVisible = (event as Event & { visible?: boolean }).visible === true;
});
// Browser previews have no native IME insets; editing focus is their fallback.
if (!native) app.addEventListener("focusin", event => {
  if (event.target instanceof HTMLElement && (event.target.isContentEditable || event.target.matches("input, textarea"))) keyboardVisible = true;
});
window.addEventListener("notdown:back", () => {
  // Check synchronously, before an outstanding save or sync can delay dismissal.
  if (!native && dismissKeyboard()) { enqueue(save); return; }
  enqueue(async () => {
    if (setupRequired) { if (native) await NativeVault.background(); return; }
    const dialog = document.activeElement?.closest<HTMLDialogElement>("dialog[open]")
      ?? Array.from(document.querySelectorAll<HTMLDialogElement>("dialog[open]")).at(-1);
    if (dialog) {
      if (dialog.dispatchEvent(new Event("cancel", { cancelable: true }))) dialog.close();
      return;
    }
    if (editingTools.backOneLevel()) return;
    if (!await leavePage()) return;
    while (previousRoutes.length) {
      const previous = previousRoutes.at(-1)!;
      const restored = previous !== viewHash && await openRoute(previous, "restore");
      previousRoutes.pop();
      if (restored) return;
    }
    if (native) await NativeVault.background();
  });
});
document.addEventListener("visibilitychange", () => { if (document.hidden) void save().catch(tell); });
app.addEventListener("compositionend", () => { setTimeout(() => { void save().catch(tell); }, 0); });
window.addEventListener("pagehide", () => { capture(); });
window.addEventListener("beforeunload", event => { capture(); if (session?.dirty || databaseWorkspace?.dirty || workspace?.blocks.databaseViewsDirty) { event.preventDefault(); event.returnValue = ""; } });
window.addEventListener("hashchange", () => {
  const requested = location.hash;
  if (requested === viewHash || app.dataset.ready !== "true") return;
  // Restore the visible route until pending edits have passed their original CAS checks.
  history.replaceState(null, "", viewHash || location.pathname + location.search);
  if (!setupRequired) void visitRoute(requested);
});
document.addEventListener("notdown-database-record-saved", event => {
  const saved = (event as CustomEvent<Page>).detail;
  if (saved?.id) updateListedPage(saved);
});
document.addEventListener("notdown-database-updated", event => {
  const snapshot = (event as CustomEvent).detail;
  if (!snapshot?.database?.id) return;
  databases = databases.map(database => database.id === snapshot.database.id ? snapshot.database : database);
  if (snapshot.hostPage) updateListedPage(snapshot.hostPage);
});
const viewport = () => {
  const height = window.visualViewport?.height ?? window.innerHeight;
  document.documentElement.style.setProperty("--mobile-height", `${height}px`);
  updateCoverToolbar();
};
window.visualViewport?.addEventListener("resize", viewport); window.addEventListener("resize", viewport); viewport();

async function start() {
  platform = native ? createNativePlatform() : await (await import("./browser-platform")).createBrowserPlatform();
  await platform.fs.mkdir("/vaults", { recursive: true });
  setApiTransport(mobileVaultApi(() => vault));
  const active = localStorage.getItem("notdown-mobile-active-vault");
  // Preserve existing installs' selected cache; new installs use one cloud replica.
  await switchVault(active && /^[a-zA-Z0-9-]{1,64}$/.test(active) ? active : "main");
  if (native) {
    await NativeVault.addListener("pause", () => { mobileForeground = false; void save().catch(tell); });
    await NativeVault.addListener("resume", () => { mobileForeground = true; void refreshNotebookName().catch(tell); window.dispatchEvent(new Event("notdown-sync-changed")); });
    mobileForeground = (await NativeVault.appState()).foreground;
  }
  app.dataset.ready = "true";
}
document.addEventListener(openPeopleEvent, event => openPeople((event as CustomEvent).detail));
void start().catch(error => { tell(error); app.dataset.ready = "error"; });
