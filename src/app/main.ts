import { databaseViewIconHTML } from "../features/databases/database-view-icon";
import { setUIAttribute, setUIText, t, installUILanguage, languageChanged, languageReady } from "../shared/i18n";
import { mountLanguageSettings } from "./language-settings";
import { mountAgentSettings } from "../features/vault/agent-settings";
import { mountWikiViewPicker } from "../features/databases/wiki-view-picker";
import { createDatabaseView } from "../features/databases/database-create-view";
import { chooseDatabase } from "../features/databases/database-create";
import type { DatabaseSourceSummary } from "../features/databases/database-model";
import { openViewMenu } from "../features/databases/database-menus";
import { commentDialog } from "../editor/comment-dialog";
import { lastExecutableLanguage, rememberExecutableLanguage } from "../editor/executable-language";
import { internalReference, resolveReferencePage, type InternalReference, type ReferenceSyntax } from "../document/internal-reference";
import { mountReferencePicker } from "../features/links/reference-picker";
import { graphHTML, mountGraph } from "../features/pages/graph-view";
import { buildMindmap } from "../features/pages/mindmap-model";
import { mountMindmap } from "../features/pages/mindmap-view";
import { openImportDialog } from "../features/vault/import-dialog";
import { uploadNote, openNoteImport } from "../features/notability/import-dialog";
import { openNotionImportDialog } from "../features/vault/notion-import-dialog";
import { refreshExternalEntities } from "../features/references/external-client";
import { openExternalLibrary } from "../features/references/external-library-dialog";
import { DatabaseWorkspace, propertyInput } from "../features/databases/database-workspace";
import { projectSubitems, subitemValue } from "../features/databases/database-subitems";
import type { Database, DatabaseDataSource, DatabaseSnapshot, DatabaseView } from "../features/databases/database-model";
import { databaseTree } from "../features/databases/database-tree";
import { isWikiDatabase } from "../features/databases/database-model";
import { databaseReference } from "../features/databases/database-reference";
import { installDesktopCloseGuard } from "../features/vault/desktop-bridge";
import { openVaultManager } from "../features/vault/vault-manager";
import { applySidebarPreferences, mountSidebarPreferences } from "./sidebar-preferences";
import { readSidebarTreePreferences, SidebarTreeExpansion, sidebarTreeKey, sidebarTreeChanged } from "./sidebar-tree-state";
import { applyMarkdownControlPreferences, mountMarkdownControlPreferences } from "./markdown-control-preferences";
import { mountSettingsLayout } from "./settings-layout";
import { WorkspaceTabs, renderWorkspaceTabs } from "./workspace-tabs";
import { mountApplicationMenu } from "./application-menu";
import "./workspace-tabs.css";
import { vaultAssetUrl, vaultPageUrl, vaultPrefix } from "../shared/vault-url";
import { sourceFileMenu, handleSourceFile } from "../features/pages/source-file";
import { pageViews, renderPageViewSwitcher, type PageView } from "../features/pages/page-view-switcher";
import { mountPageStatus } from "../features/pages/page-status";
import { mountConflictDiff } from "../features/pages/conflict-diff";
import "../features/pages/conflict-diff.css";
import { insertMenuItems } from "../editor/insert-menu";
import { isMediaInsertKind, mediaAccept, mediaFileMatches, mediaInsertMarkdown } from "../blocks/media-insert";
import { codeInputMode, setCodeInputMode, lastCodeLanguage, type CodeInputMode } from "../editor/code-input-preferences";
import { numberedListDisplay, setNumberedListDisplay, type NumberedListDisplay } from "../editor/numbered-list-display";
import { inlineObjectDialog } from "../editor/inline-object-dialog";
import { inlineObjectCommands, type InlineObjectCommand } from "../document/inline-objects";
import { footnoteChoices, type FootnoteInput } from "../editor/footnotes";
import { contentCommand } from "../document/content-objects";
import { documentPageTitle, renameDocumentPageSource } from "../features/metadata/pandoc-page-title";
import { openCalloutIconPicker } from "../blocks/callout-icon-picker";
import { pageIconElement } from "../shared/page-icons";
import { mountVaultGallery } from "../features/pages/vault-gallery";
import { vaultListProperties } from "../features/pages/vault-list-properties";
import { emojiStyle, emojiStyleOptions, initializeEmojiStyle, setEmojiStyle, type EmojiStyle } from "../blocks/emoji-style";
import { nextExampleLabel } from "../document/example-numbering";
import { objectSamples } from "../document/object-model";
import { insertFormats } from "../editor/insert-format";
import { mountServiceSettings } from "./service-settings";
import { mountRuntimeSettings } from "./runtime-settings";
import { mountSyncSettings, installSyncScheduler } from "../features/vault/sync-settings";
import { mountHistorySettings } from "../features/vault/history-settings";
import { mountChildPageSettings } from "../features/pages/child-page-settings";
import { appendChildPageEntries } from "../features/pages/child-page-entries";
import type { PageMutation } from "../vault/vault";
import { openPageHistory } from "../features/pages/history-dialog";
import { openPeople } from "../features/people/people-view";
import { openAssetLibrary } from "../features/assets/asset-library";
import { uploadAttachment } from "../features/assets/upload";
import { openPeopleEvent, refreshPeople } from "../features/people/people-client";
import { personMention } from "../features/people/person";
import { plainText } from "../shared/plain-text";
import { startReminders } from "../features/dates/reminders";
import { BlockEditor } from "../editor/prosemirror-editor";
import { MarkdownWorkspace, type EditMode } from "../markdown-engine/workspace";
import {
  defaultSyntax,
  syntaxFormat,
  usesNotionSyntax,
  commandEnabled,
  enabled,
} from "../markdown-engine/config";
import { refreshIcons } from "../shared/icons";
import "./style.css";
import notdownIcon from "../assets/notdown-icon.png";
import "../editor/notion-blocks.css";
import { api, ApiError, escape as e, type Page } from "../shared/types";
import {
  getOutline,
  htmlDocument,
  type OutlineNode,
} from "../document/document-format";
import { escapeXml, pageUrl } from "../document/notion-syntax";
import { toMyBase } from "../integrations/mybase";
import { searchPages } from "../features/pages/page-search";
import { showPageContextMenu, pageActionsHTML, type PageAction } from "../features/pages/page-context-menu";
import { closePageContextMenu } from "../features/pages/page-context-menu";
import { comparePageOrder, type PageMoveInput } from "../features/pages/page-order";
import { installSidebarDrag } from "./sidebar-drag";
import { installSidebarLayout } from "./sidebar-layout";
import { renderBreadcrumb } from "../blocks/breadcrumb-view";
import { PageNavigation, parseRoute, type PageRoute } from "../features/pages/page-navigation";
import { PageBacklinks } from "../features/pages/page-backlinks";
import { PageAnalysisClient } from "../features/pages/page-analysis-client";
import { analyzeWorkspacePage } from "../features/pages/workspace-page-analysis";
import { WorkspacePageSnapshots } from "../features/pages/page-snapshots";
import { isPageCoverPath, openPageCoverPicker } from "../features/pages/page-cover-picker";
import "../features/pages/page-cover-picker.css";

type View = PageView;
initializeEmojiStyle();
type LibraryView = "gallery" | "list" | "tree" | "graph";
let pages: Page[] = [];
let current: Page | null = null;
let pageStatus: ReturnType<typeof mountPageStatus>;
let editor: BlockEditor | undefined;
let workspace: MarkdownWorkspace | undefined;
let editorChanged = false;
let editorReady = false;
let editorGeneration = 0;
let view: View = "document";
let mindmapCleanup: (() => void) | undefined;
let libraryView: LibraryView = "gallery";
let library = false;
let vaultListSources = new Map<string, DatabaseDataSource>();
let vaultGalleryCleanup: (() => void) | undefined;
let vaultListGeneration = 0;
let databaseWorkspace: DatabaseWorkspace | undefined;
let wikiHomeSnapshot: DatabaseSnapshot | undefined;
let wikiPickerCleanup: (() => void) | undefined;
let wikiHomeMenu: import("../features/databases/database-popover").DatabasePopover | undefined;
let databaseRoute: { kind: "database"; id?: string; viewId?: string } | undefined;
let databaseSchemaRevision: string | undefined;
let databases: Database[] = [];
let databaseApiAvailable = true;
const databaseRestartMessage = "Database features need the updated local server. Restart the backend with npm run dev; your existing pages remain available.";
async function readDatabaseList(): Promise<Database[]> {
  try {
    const resources = await api<Database[]>("/databases");
    databaseApiAvailable = true;
    return resources;
  } catch (error) {
    // A pre-database backend must not prevent opening ordinary Markdown pages.
    // Other errors (including invalid metadata and access failures) still surface.
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
    databaseApiAvailable = false;
    return [];
  } finally {
    const notice = document.querySelector<HTMLElement>("#database-api-notice");
    if (notice) notice.hidden = databaseApiAvailable;
  }
}
const pageSnapshots = new WorkspacePageSnapshots();
let directPageNavigation = false;
type WorkspaceOverview = { pages: Page[]; resources: Database[]; snapshot?: string };
async function fetchWorkspacePages(): Promise<WorkspaceOverview>;
async function fetchWorkspacePages(isCurrent: () => boolean): Promise<WorkspaceOverview | undefined>;
async function fetchWorkspacePages(isCurrent?: () => boolean): Promise<WorkspaceOverview | undefined> {
  const snapshot = await pageSnapshots.load();
  if (isCurrent && !isCurrent()) return;
  // Older services and plain page-list responses still need the database API.
  const resources = snapshot.databases ?? await readDatabaseList();
  if (isCurrent && !isCurrent()) return;
  pageAnalysis.retain(snapshot.pages);
  const wikis = new Set(resources.filter(isWikiDatabase).map(database => database.id));
  return { resources, snapshot: snapshot.snapshot, pages: snapshot.pages.map(page => page.databaseId && wikis.has(page.databaseId) ? { ...page, wiki: true } : page) };
}
async function refreshWorkspacePages(): Promise<Page[]> {
  cancelOverviewRefresh();
  const loaded = await fetchWorkspacePages();
  databases = loaded.resources;
  return loaded.pages;
}
let overviewTimer: ReturnType<typeof setTimeout> | undefined;
let overviewGeneration = 0;
let overviewLoading = false;
let overviewAgain = false;
function cancelOverviewRefresh() {
  clearTimeout(overviewTimer);
  overviewGeneration++;
  overviewAgain = false;
}
function scheduleOverviewRefresh() {
  clearTimeout(overviewTimer);
  if (overviewLoading) { overviewAgain = true; return; }
  overviewTimer = setTimeout(() => void refreshOverview(), 300);
}
async function refreshOverview(reloadOpenPage = false) {
  if (navigation?.loading) { if (!reloadOpenPage) scheduleOverviewRefresh(); return; }
  if (overviewLoading || reloadOpenPage && !canReloadOpenPage()) return;
  overviewLoading = true;
  const generation = overviewGeneration, previousPages = pages, previousDatabases = databases;
  const revisions = () => JSON.stringify([pages.map(page => [page.id, page.revision]), databases.map(database => [database.id, database.revision])]);
  const before = revisions();
  try {
    const loaded = await fetchWorkspacePages(() => generation === overviewGeneration && !navigation?.loading);
    if (!loaded) return;
    // A save, a newer navigation or a database event wins over an older index.
    if (pages !== previousPages || databases !== previousDatabases || revisions() !== before) { overviewAgain = true; return; }
    pages = loaded.pages;
    databases = loaded.resources;
    if (revisions() !== before) {
      renderSidebar();
      updateCounts();
      if (library) { renderLibraryResults(); if (libraryView === "list") void refreshVaultListSources(); }
      if (databaseRoute && !databaseRoute.id) databaseWorkspace?.refreshCatalog(databases);
      if (current && !library) renderRelations();
    }
    // A navigation refresh only updates the catalog. Check the mounted revision
    // separately so a later poll still picks up changes seen by that refresh.
    if (current && !library && reloadOpenPage) {
      const latest = pages.find(page => page.id === current!.id);
      if (latest?.revision !== current.revision && canReloadOpenPage()) {
        if (!latest) {
          if (await showLibrary()) {
            current = null;
            toast("This page was moved to Trash or removed externally.");
          }
        } else {
          current = structuredClone(latest);
          renderDocument();
          toast("Loaded external changes to the Markdown file.");
        }
      }
    }
  } catch (error) {
    console.warn("Workspace overview refresh:", error);
  } finally {
    overviewLoading = false;
    if (overviewAgain) { overviewAgain = false; scheduleOverviewRefresh(); }
  }
}
function canReloadOpenPage() {
  captureEditor();
  return !(
    databaseWorkspace || workspace?.blocks.databaseViewsDirty || dirty || editorChanged || saving ||
    conflict || pageActionBusy || sidebarDrag.isDragging() ||
    document.querySelector("#dialog, .page-context-menu, .page-metadata-dialog[open], .people-dialog[open], .attachments-dialog[open]")
  );
}
let dirty = false;
let saving: Promise<boolean> | null = null;
let saveTimer: ReturnType<typeof setTimeout>;
let conflict: any = null;
let search = "";
let vaultPath = "";
let browserVaultManagement = false;
let sourceSelection: { start: number; end: number } | null = null;
let draftWarningShown = false;
let slashCleanup: (() => void) | undefined;
let tocCleanup: (() => void) | undefined;
let graphCleanup: (() => void) | undefined;
let pageActionBusy = false;
const pendingChildEntries = new Map<string, Page[]>();
let pageIconCleanup: (() => void) | undefined;
let coverPickerCleanup: (() => void) | undefined;
let coverRepositionCleanup: (() => void) | undefined;
let sidebarLayout: ReturnType<typeof installSidebarLayout>;
let navigation: PageNavigation | undefined;
let workspaceTabs: WorkspaceTabs | undefined;
let refreshApplicationMenu: (() => void) | undefined;
const backlinks = new PageBacklinks();
const pageAnalysis = new PageAnalysisClient(
  () => new Worker(new URL("../features/pages/workspace-page-worker.ts", import.meta.url), { type: "module" }),
  analyzeWorkspacePage,
);

function updateNavigationButtons() {
  const back = document.querySelector<HTMLButtonElement>('[data-action="history-back"]');
  const forward = document.querySelector<HTMLButtonElement>('[data-action="history-forward"]');
  if (back) back.disabled = !navigation?.canBack;
  if (forward) forward.disabled = !navigation?.canForward;
  if (navigation && !navigation.loading) workspaceTabs?.sync(navigation.route);
}

function renderTabs() {
  const host = document.querySelector<HTMLElement>("#workspace-tabs");
  if (!host || !workspaceTabs) return;
  // A newly mounted page must not accept input until its tab view is restored.
  const panel = document.querySelector<HTMLElement>("#main");
  if (panel) panel.inert = workspaceTabs.busy;
  renderWorkspaceTabs(host, workspaceTabs, route => {
    const page = route.kind === "page" ? (current?.id === route.id ? current : pages.find(page => page.id === route.id || page.legacyIds?.includes(route.id))) : undefined;
    const database = route.kind === "database" ? databases.find(database => database.id === route.id) : undefined;
    const host = database && pages.find(page => page.id === (database.pageId ?? database.id));
    return { title: page?.title ?? host?.title ?? database?.title ?? t(route.kind === "page" ? "Page unavailable" : route.kind === "database" ? "Databases" : route.view === "graph" ? "Graph" : "Vault"),
      icon: pageIconElement(page?.icon ?? host?.icon ?? (route.kind === "database" ? "🗃️" : route.kind === "vault" ? "📚" : "📄")) };
  }, dirty || editorChanged || !!conflict);
  const add = document.querySelector<HTMLButtonElement>('[data-action="new-tab"]');
  if (add) add.disabled = workspaceTabs.busy;
  refreshApplicationMenu?.();
}
// Keep existing preferences and window-specific drafts across the app rename.
for (const storageName of ["localStorage", "sessionStorage"] as const) {
  try {
    const storage = window[storageName];
    if (storage.getItem("notdown-storage-migrated") === "1") continue;
    const oldKeys = Array.from({ length: storage.length }, (_, i) =>
      storage.key(i),
    ).filter((key): key is string => key !== null && key.startsWith("yejian-"));
    for (const key of oldKeys) {
      const nextKey = `notdown-${key.slice("yejian-".length)}`;
      if (storage.getItem(nextKey) === null) {
        const value = storage.getItem(key);
        if (value !== null) storage.setItem(nextKey, value);
      }
    }
    storage.setItem("notdown-storage-migrated", "1");
  } catch {
    // Storage can be disabled or full; preserve the old data for a later retry.
  }
}
const draftSession = (() => {
  try {
    const id = sessionStorage.getItem("notdown-session") || crypto.randomUUID();
    sessionStorage.setItem("notdown-session", id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
})();
const draftKey = (id: string) => `notdown-draft:${vaultPrefix() ? vaultPrefix() + ":" : ""}${id}:${draftSession}`;
const treeExpansion = new SidebarTreeExpansion();
let treePreferences = readSidebarTreePreferences();
type SidebarViews = { revision: string; views?: DatabaseView[]; error?: boolean };
const sidebarViews = new Map<string, SidebarViews>();
function syncTreePreferences() {
  const next = readSidebarTreePreferences();
  if (next.expandDepth !== treePreferences.expandDepth) treeExpansion.reset();
  treePreferences = next;
  renderSidebar();
}
window.addEventListener(sidebarTreeChanged, syncTreePreferences);
window.addEventListener("storage", event => { if (event.key === sidebarTreeKey || event.key === null) syncTreePreferences(); });
const libraryTreeExpansion = new Map<string, boolean>();
const childPageExpansion = new Map<string, boolean>();
function recentPages(): string[] {
  try {
    const value = JSON.parse(
      localStorage.getItem("notdown-recent-pages") || "[]",
    );
    return Array.isArray(value)
      ? value.filter((id) => typeof id === "string")
      : [];
  } catch {
    return [];
  }
}
installUILanguage();
const app = document.querySelector<HTMLDivElement>("#app")!;
window.addEventListener(languageChanged, () => { renderTabs(); refreshBreadcrumbs(); updateCounts(); });
const icon = (name: string, cls = "") =>
  `<i data-lucide="${name}" class="${cls}"></i>`;
const button = (action: string, name: string, title: string, extra = "") =>
  `<button class="icon-button" data-action="${action}" title="${e(t(title))}" aria-label="${e(t(title))}" data-i18n-title="${e(title)}" data-i18n-aria-label="${e(title)}" ${extra}>${icon(name)}</button>`;

function toast(message: string) {
  document.querySelector(".toast")?.remove();
  const el = document.createElement("div");
  el.className = "toast";
  setUIText(el, message);
  document.body.append(el);
  setTimeout(() => el.remove(), 4500);
}
function report(error: unknown) {
  console.error(error);
  toast(error instanceof Error ? error.message : "Operation failed. Please try again.");
}
function persistDraft(page: Page) {
  try {
    localStorage.setItem(draftKey(page.id), JSON.stringify(page));
    if (databaseSchemaRevision && page.dataSourceId) localStorage.setItem(`${draftKey(page.id)}:schema`, databaseSchemaRevision);
  } catch {
    if (!draftWarningShown) {
      toast("Browser draft storage is full. Saving to disk will continue; confirm that saving succeeds before closing.");
      draftWarningShown = true;
    }
  }
}
function removeDraft(id: string) {
  try {
    localStorage.removeItem(draftKey(id));
    localStorage.removeItem(`${draftKey(id)}:schema`);
  } catch {
    /* 磁盘保存不依赖浏览器缓存。 */
  }
}
function readDraft(id: string) {
  try {
    return localStorage.getItem(draftKey(id));
  } catch {
    return null;
  }
}
function status(text: string, kind = "") {
  renderTabs();
  if (current && !library) pageStatus.setPage(current);
  if (conflict) pageStatus.setLocal("Conflict · Both versions preserved", "error");
  else pageStatus.setLocal(text, kind);
}
function markDirty() {
  if (!current) return;
  dirty = true;
  persistDraft(current);
  status("Unsaved", "pending");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void save().catch(report), 750);
  updateCounts();
}
async function save(): Promise<boolean> {
  if (editor?.isComposing() || workspace?.source.composing) return false;
  await workspace?.blocks.flushImagePastes();
  if (wikiHomeMenu?.title === "Wiki views" && !await wikiHomeMenu.save()) return false;
  if (databaseWorkspace && !(await databaseWorkspace.flush())) return false;
  if (workspace && !(await workspace.blocks.flushDatabaseViews())) return false;
  captureEditor();
  clearTimeout(saveTimer);
  if (saving) {
    await saving;
    return dirty && !conflict ? save() : !conflict && !dirty;
  }
  if (!dirty || !current) return true;
  if (conflict) return false;
  status("Saving Markdown…", "pending");
  saving = (async () => {
    try {
      await workspace?.blocks.flushSyncedBlocks();
      captureEditor();
      clearTimeout(saveTimer);
      if (!current || !dirty) return true;
      const draft = structuredClone(current);
      const editorBody = draft.body;
      const pendingEntries = pendingChildEntries.get(draft.id);
      if (pendingEntries?.length) draft.body = appendChildPageEntries(draft, pendingEntries, [...pages, ...pendingEntries]).body;
      let schemaRevision = databaseSchemaRevision;
      if (draft.dataSourceId && !schemaRevision) {
        try { schemaRevision = localStorage.getItem(`${draftKey(draft.id)}:schema`) ?? undefined; } catch { /* Optional browser draft. */ }
        schemaRevision ??= (await api<DatabaseDataSource>(`/data-sources/${encodeURIComponent(draft.dataSourceId)}`)).revision;
        if (current?.id === draft.id) { databaseSchemaRevision = schemaRevision; persistDraft(current); }
      }
      const saved = await api<PageMutation>(`/pages/${draft.id}`, {
        method: "PUT",
        body: JSON.stringify({ ...draft, baseRevision: draft.revision, ...(schemaRevision ? { schemaRevision } : {}) }),
      });
      pages = pages.map((page) => (page.id === saved.id ? saved : page));
      if (pendingChildEntries.get(draft.id) === pendingEntries) pendingChildEntries.delete(draft.id);
      if (current?.id === saved.id) {
        captureEditor();
        const unchanged =
          current.body === editorBody &&
          current.bodyFormat === draft.bodyFormat &&
          JSON.stringify(current.syntax) === JSON.stringify(draft.syntax) &&
          current.title === draft.title &&
          current.parent === draft.parent &&
          current.icon === draft.icon &&
          current.fullWidth === draft.fullWidth &&
          current.favorite === draft.favorite &&
          current.trashed === draft.trashed &&
          current.sidebarOrder === draft.sidebarOrder &&
          JSON.stringify(current.properties) ===
            JSON.stringify(draft.properties);
        current.revision = saved.revision;
        current.updated = saved.updated;
        if (unchanged) {
          const sourceChanged = current.body !== saved.body;
          Object.assign(current, saved);
          if (sourceChanged) {
            if (workspace) workspace.applySavedSource(saved.body);
            else { destroyEditor(); renderDocument(); }
          }
          const title = document.querySelector<HTMLTextAreaElement>("#page-title");
          if (title) title.value = wikiForPage(current) && wikiHomeSnapshot?.hostPage && wikiHomeSnapshot.hostPage.id !== current.id ? wikiHomeSnapshot.hostPage.title : saved.title;
          renderPageDecoration();
        }
        dirty = !unchanged;
        if (!dirty) removeDraft(saved.id);
        else persistDraft(current);
      }
      status(dirty ? "Editing…" : "Saved locally", dirty ? "pending" : "");
      sidebarDrag.saved(saved.id, draft.revision, saved.revision);
      renderSidebar();
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        conflict = error.data;
        showConflict();
      } else {
        status("Save failed · Draft preserved in browser", "error");
        report(error);
      }
      return false;
    } finally {
      saving = null;
    }
  })();
  const success = await saving;
  return success && dirty ? save() : success;
}

function pageIcon(page: Page) {
  return pageIconElement(page.icon).outerHTML;
}
let sidebarSnapshot: { container: Element; key: string } | undefined;
function readSidebarViews(database: Database): SidebarViews {
  const cached = sidebarViews.get(database.id);
  if (cached?.revision === database.revision) return cached;
  const state: SidebarViews = { revision: database.revision };
  sidebarViews.set(database.id, state);
  void api<DatabaseSnapshot>(`/databases/${encodeURIComponent(database.id)}`).then(snapshot => {
    if (sidebarViews.get(database.id) !== state) return;
    state.views = snapshot.views;
    renderSidebar();
  }).catch(() => {
    if (sidebarViews.get(database.id) !== state) return;
    state.error = true;
    renderSidebar();
  });
  return state;
}
function renderSidebar() {
  renderTabs();
  if (sidebarDrag.isDragging()) return;
  const container = document.querySelector("#page-tree");
  if (!container) return;
  const tree = databaseTree(pages, databases);
  const activeId = databaseRoute?.id ? (databases.find(item => item.id === databaseRoute!.id)?.pageId ?? databaseRoute.id) : current?.id;
  const activeViewId = databaseWorkspace?.selectedViewId;
  const key = JSON.stringify([
    tree.pages.map(page => [page.id, page.parent, page.title, page.icon, page.favorite, page.sidebarOrder, page.databaseId, page.dataSourceId]),
    treeExpansion.entries(), treePreferences, [...sidebarViews], databases.map(database => [database.id, database.revision, database.viewIds]), activeViewId,
  ]);
  if (sidebarSnapshot?.container === container && sidebarSnapshot.key === key) {
    for (const row of container.querySelectorAll<HTMLElement>("[data-page-row]")) {
      row.classList.toggle("active", !library && row.dataset.pageRow === activeId);
    }
    refreshBreadcrumbs();
    return;
  }
  const visited = new Set<string>();
  const childrenByParent = new Map<string | null, Page[]>();
  for (const page of tree.pages) {
    const siblings = childrenByParent.get(page.parent) ?? [];
    siblings.push(page);
    childrenByParent.set(page.parent, siblings);
  }
  for (const siblings of childrenByParent.values()) siblings.sort(comparePageOrder);
  const databasesById = new Map(databases.map(database => [database.id, database]));

  function viewRows(database: Database, depth: number): string {
    const state = readSidebarViews(database);
    if (!state.views) return `<div class="tree-row" style="--depth:${depth}"><button class="tree-page" ${state.error ? `data-retry-sidebar-views="${e(database.id)}"` : "disabled"}>${icon(state.error ? "rotate-cw" : "loader")}<span>${state.error ? t("Retry loading views") : t("Loading views…")}</span></button></div>`;
    return state.views.map(view => `<div class="tree-row ${databaseRoute?.id === database.id && activeViewId === view.id ? "active" : ""}" data-database-view-row="${e(view.id)}" style="--depth:${depth}"><button class="tree-page" data-open-database="${e(database.id)}" data-database-view="${e(view.id)}">${databaseViewIconHTML(view)}<span>${e(view.name)}</span></button></div>`).join("") || `<p class="empty-small" data-i18n="No views yet.">No views yet.</p>`;
  }
  function rows(parent: string | null, depth: number): string {
    return (childrenByParent.get(parent) ?? [])
      .map((p) => {
        if (visited.has(p.id)) return "";
        visited.add(p.id);
        const database = p.databaseId ? databasesById.get(p.databaseId) : undefined;
        const showViews = treePreferences.databaseChildren === "views" && !!database;
        const children = showViews ? !!database.viewIds.length : childrenByParent.has(p.id);
        const expanded = treeExpansion.isExpanded(p.id, depth, treePreferences.expandDepth);
        return `<div data-page-row="${e(p.id)}" ${p.databaseId ? `data-database-row="${e(p.databaseId)}"` : ""} class="tree-row ${activeId === p.id && !library ? "active" : ""}" style="--depth:${depth}" ${p.parent ? `data-tree-parent="${e(p.parent)}"` : ""}>
        ${children ? `<button class="tree-toggle" data-toggle="${e(p.id)}" aria-label="${e(t("Expand or collapse {title}", { title: p.title }))}" aria-expanded="${expanded}">${icon(expanded ? "chevron-down" : "chevron-right")}</button>` : ""}
        <button class="tree-page" draggable="${(!p.dataSourceId || p.wikiMember) && !tree.virtualIds.has(p.id)}" ${p.databaseId ? `data-open-database="${e(p.databaseId)}" data-open="${e(p.id)}"` : `data-open="${e(p.id)}"`}>${pageIcon(p)}<span>${e(p.title)}</span></button>
        ${tree.virtualIds.has(p.id) ? "" : `<button class="tree-menu" data-page-menu="${e(p.id)}" aria-label="${e(t("Page actions for {title}", { title: p.title }))}" aria-haspopup="menu">${icon("ellipsis")}</button>`}${p.databaseId ? `<button class="tree-add" data-database-new-record="${e(p.databaseId)}" aria-label="Add database record" data-i18n-aria-label="Add database record">${icon("plus")}</button>` : `<button class="tree-add" data-child="${e(p.id)}" aria-label="Add child page" data-i18n-aria-label="Add child page">${icon("plus")}</button>`}</div>${!expanded ? "" : showViews ? viewRows(database, depth + 1) : rows(p.id, depth + 1)}`;
      })
      .join("");
  }
  container.innerHTML =
    rows(null, 0) || `<p class="empty-small" data-i18n="No pages yet.">No pages yet.</p>`;
  const favorites = document.querySelector("#favorite-pages");
  if (favorites) favorites.innerHTML = tree.pages.some((page) => page.favorite)
    ? `<div class="section-label" data-i18n="Favorites">Favorites</div>${tree.pages.filter((page) => page.favorite).sort(comparePageOrder).map((page) => `<div class="tree-row" data-page-row="${e(page.id)}" style="--depth:0"><button class="tree-page" draggable="${!page.dataSourceId || page.wikiMember}" ${page.databaseId ? `data-open-database="${e(page.databaseId)}" data-open="${e(page.id)}"` : `data-open="${e(page.id)}"`}>${pageIcon(page)}<span>${e(page.title)}</span></button><button class="tree-menu" data-page-menu="${e(page.id)}" aria-label="${e(t("Page actions for {title}", { title: page.title }))}" aria-haspopup="menu">${icon("ellipsis")}</button></div>`).join("")}` : "";
  const count = document.querySelector("#page-count");
  if (count) count.textContent = String(pages.length);
  sidebarSnapshot = { container, key };
  refreshBreadcrumbs();
  refreshIcons();
}

function shell() {
  const vaultName = vaultPath.split(/[\\/]/).filter(Boolean).pop() || "Vault";
  app.inert = true;
  app.setAttribute("aria-busy", "true");
  app.innerHTML = `<aside class="sidebar" id="sidebar">
    <button class="workspace-switch" data-action="vaults" aria-label="${e(t("Open knowledge bases: {name}", { name: vaultName }))}" title="${e(t("{name} · Manage knowledge bases", { name: vaultName }))}"><span><strong>${e(vaultName)}</strong></span>${icon("chevrons-up-down")}</button>
    <button class="search-launch" data-action="search">${icon("search")}<span data-i18n="Search">Search</span><kbd>Ctrl K</kbd></button>
    <nav class="main-nav"><button data-action="home">${icon("layout-dashboard")}<span data-i18n="Vault">Vault</span><span id="page-count">${pages.length}</span></button><button data-action="databases">${icon("table-2")}<span data-i18n="Databases">Databases</span></button><button data-action="attachments">${icon("paperclip")}<span data-i18n="Attachments">Attachments</span></button><button data-action="people">${icon("user")}<span data-i18n="People">People</span></button><button data-action="graph">${icon("waypoints")}<span data-i18n="Graph">Graph</span></button><button data-action="conflicts">${icon("git-branch")}<span data-i18n="Conflicts and versions">Conflicts and versions</span></button></nav>
    <div id="database-api-notice" class="database-api-notice" role="status" ${databaseApiAvailable ? "hidden" : ""}>${e(databaseRestartMessage)}<button data-action="retry-databases" data-i18n="Check connection">Check connection</button></div><div id="favorite-pages"></div><div class="section-label" data-page-root-drop title="Drop a page here to move it to the vault root" data-i18n-title="Drop a page here to move it to the vault root"><span data-i18n="Private pages">Private pages</span>${button("new", "plus", "New page")}</div><div id="page-tree"></div>
    <div class="sidebar-bottom"><button class="new-page" data-action="import">${icon("folder-input")}<span data-i18n="Import">Import</span></button><button class="new-page" data-action="trash" data-page-trash-drop>${icon("trash-2")}<span data-i18n="Trash">Trash</span></button><a class="markdown-lab-link" data-experimental="block-explorer" data-sidebar-hidden href="/block-catalog.html" target="_blank" rel="noopener">${icon("blocks")}<span data-i18n="Block Explorer">Block Explorer</span>${icon("arrow-up-right")}</a><a class="markdown-lab-link" data-experimental="markdown-lab" data-sidebar-hidden href="/markdown-lab.html" target="_blank" rel="noopener">${icon("code-xml")}<span data-i18n="Markdown Lab">Markdown Lab</span>${icon("arrow-up-right")}</a><div class="local-badge"><span></span><span data-i18n="Local Markdown vault">Local Markdown vault</span></div><button data-action="settings">${icon("settings-2")}<span data-i18n="Workspace settings">Workspace settings</span>${icon("chevron-right")}</button></div>
  </aside><div class="main-shell"><header class="topbar">${button("sidebar", "panel-left", "Toggle sidebar")}<nav class="page-history" aria-label="Page history" data-i18n-aria-label="Page history">${button("history-back", "arrow-left", "Back", "disabled")}${button("history-forward", "arrow-right", "Forward", "disabled")}</nav><div id="breadcrumb"></div><div class="top-actions"><details id="page-status" class="page-options" name="topbar-menu" hidden></details><details id="page-view-switcher" class="page-options page-view-switcher" name="topbar-menu" hidden></details>${sourceFileMenu()}${button("toggle-favorite", "star", "Add to Favorites", 'aria-pressed="false" hidden')}<details id="page-options" class="page-options" name="topbar-menu">${pageOptions()}</details></div></header><main id="main"></main><footer class="statusbar"><span>${icon("hard-drive")}<span id="footer-location" data-i18n="Markdown · Local files">Markdown · Local files</span></span><span id="word-count"></span></footer></div>`;
  pageStatus = mountPageStatus(app.querySelector<HTMLDetailsElement>("#page-status")!);
  app.classList.add("workspace-layout");
  // Keep the search and navigation at the top, with vault management in the footer.
  app.querySelector(".sidebar-bottom")!.append(app.querySelector(".workspace-switch")!);
  for (const shortcut of app.querySelectorAll<HTMLElement>(".main-nav > button")) {
    shortcut.title = shortcut.querySelector("[data-i18n]")?.textContent ?? "";
    shortcut.dataset.i18nTitle = shortcut.title;
  }
  document.body.classList.toggle("desktop-window", !!window.notdownDesktop);
  const chrome = document.createElement("header"); chrome.className = "workspace-chrome";
  chrome.innerHTML = `<div class="workspace-chrome-tools"><button type="button" class="workspace-app-menu" aria-label="Notdown menu" title="Notdown menu" data-i18n-title="Notdown menu" data-i18n-aria-label="Notdown menu"><img src="${notdownIcon}" width="18" height="18" alt=""></button></div><div class="workspace-tab-area"><div id="workspace-tabs" role="tablist" aria-label="Workspace tabs" data-i18n-aria-label="Workspace tabs"></div><button type="button" class="workspace-new-tab" data-action="new-tab" aria-label="New tab" title="New tab" data-i18n-title="New tab" data-i18n-aria-label="New tab">+</button><div class="workspace-drag-space"></div></div>`;
  chrome.querySelector(".workspace-chrome-tools")!.append(app.querySelector('.topbar > [data-action="sidebar"]')!);
  chrome.querySelector(".workspace-tab-area")!.prepend(app.querySelector(".page-history")!);
  app.prepend(chrome);
  refreshApplicationMenu = mountApplicationMenu(chrome.querySelector<HTMLButtonElement>(".workspace-app-menu")!, () => {
    const busy = !workspaceTabs || workspaceTabs.busy;
    return [
      { label: "File", items: [
        { action: "new-tab", label: "New tab", shortcut: window.notdownDesktop ? "Ctrl+T" : undefined, disabled: busy },
        { action: "new", label: "New page", disabled: busy },
        { action: "import", label: "Import…", disabled: busy },
        { action: "vaults", label: "Manage knowledge bases…", disabled: busy },
        { action: "close-tab", label: "Close tab", shortcut: window.notdownDesktop ? "Ctrl+W" : undefined, disabled: busy },
        ...(window.notdownDesktop ? [{ action: "quit-app", label: "Quit Notdown", disabled: busy }] : []),
      ] },
      { label: "View", items: [
        { action: "sidebar", label: "Toggle sidebar" },
        { action: "settings", label: "Workspace settings…" },
      ] },
      { label: "History", items: [
        { action: "history-back", label: "Back", disabled: busy || !navigation?.canBack },
        { action: "history-forward", label: "Forward", disabled: busy || !navigation?.canForward },
        { action: "reopen-tab", label: "Reopen closed tab", shortcut: window.notdownDesktop ? "Ctrl+Shift+T" : undefined, disabled: busy || !workspaceTabs?.canReopen },
      ] },
    ];
  });
  const resizer = document.createElement("div");
  resizer.className = "sidebar-resizer";
  resizer.tabIndex = 0;
  resizer.setAttribute("role", "separator");
  setUIAttribute(resizer, "aria-label", "Resize sidebar");
  resizer.setAttribute("aria-orientation", "vertical");
  resizer.setAttribute("aria-controls", "sidebar");
  setUIAttribute(resizer, "title", "Drag to resize sidebar; double-click to reset");
  app.append(resizer);
  applySidebarPreferences();
  for (const link of app.querySelectorAll<HTMLAnchorElement>(".markdown-lab-link")) link.setAttribute("href", vaultPageUrl(link.getAttribute("href")!.slice(1)));
  sidebarLayout = installSidebarLayout();
  renderSidebar();
}

function captureEditor() {
  if (!editor || !editorReady || !current) return;
  if (workspace) {
    const snapshot = workspace.capture();
    editorChanged = false;
    if (
      snapshot.source !== current.body ||
      (current.syntax &&
        JSON.stringify(current.syntax) !== JSON.stringify(snapshot.config))
    ) {
      current.body = snapshot.source;
      current.syntax = snapshot.config;
      current.bodyFormat = syntaxFormat(snapshot.config);
      markDirty();
    }
    return;
  }
  const body = editor.getValue();
  editorChanged = false;
  if (body !== current.body) {
    current.body = body;
    current.bodyFormat = editor.getBodyFormat();
    markDirty();
  }
}
function destroyEditor() {
  vaultGalleryCleanup?.(); vaultGalleryCleanup = undefined;
  vaultListGeneration++;
  mindmapCleanup?.(); mindmapCleanup = undefined;
  wikiPickerCleanup?.(); wikiPickerCleanup = undefined; wikiHomeMenu?.destroy(); wikiHomeMenu = undefined;
  databaseWorkspace?.destroy();
  databaseWorkspace = undefined;
  databaseRoute = undefined;
  databaseSchemaRevision = undefined;
  graphCleanup?.();
  graphCleanup = undefined;
  pageIconCleanup?.();
  pageIconCleanup = undefined;
  coverPickerCleanup?.();
  coverPickerCleanup = undefined;
  coverRepositionCleanup?.();
  coverRepositionCleanup = undefined;
  if (document.querySelector(".insert-dialog")) closeModal();
  captureEditor();
  tocCleanup?.();
  tocCleanup = undefined;
  editorGeneration++;
  if (editor) {
    if (workspace) {
      workspace.destroy();
      workspace = undefined;
    } else editor.destroy();
    editor = undefined;
  }
  editorChanged = false;
  editorReady = false;
}
async function openReferencePage(id: string, reference?: InternalReference) {
  if (!(await navigation?.navigate({ kind: "page", id, ...(reference?.fragment ? { fragment: reference.fragment } : {}) })) || current?.id !== id) return;
  if (reference?.kind === "location") revealReference(reference);
}
function revealReference(reference: InternalReference) {
  workspace?.capture();
  if (view === "source") { workspace?.setMode("document"); view = "document"; }
  if (!editor?.scrollToReference(reference)) toast("Linked location not found.");
}
async function openPage(id: string, allowTrashed = false) {
  const databaseId = pages.find(page => page.id === id)?.databaseId ?? databases.find(database => (database.pageId ?? database.id) === id)?.id;
  if (databaseId && !allowTrashed && !isWikiDatabase(databases.find(database => database.id === databaseId))) return navigation?.navigate({ kind: "database", id: databaseId });
  return navigation?.navigate({ kind: "page", id }, allowTrashed);
}

async function loadPage(id: string, allowTrashed = false, isCurrent = () => true): Promise<boolean> {
  if (!(await save()) || !isCurrent()) return false;
  // A rapid Back then Forward can return to the still-mounted page. Keep its
  // editor/undo history instead of fetching a snapshot that could become stale.
  if (!library && current?.id === id) return true;
  cancelOverviewRefresh();
  closeModal();
  closePageContextMenu();
  const requestedId = id;
  let activePages: Page[] | undefined, page: Page;
  if (directPageNavigation && !allowTrashed) {
    try { page = await api<Page>(`/pages/${encodeURIComponent(id)}?active=true`); }
    catch (error) {
      if (!isCurrent()) return false;
      if (!(error instanceof ApiError) || error.status !== 404) throw error;
      toast("This page is in Trash or no longer exists.");
      scheduleOverviewRefresh();
      return false;
    }
    if (!isCurrent()) return false;
    id = page.id;
    if (page.databaseId) databases = await readDatabaseList();
  } else {
    // Older servers and explicit Trash previews retain their full-list path.
    activePages = await refreshWorkspacePages();
    if (!isCurrent()) return false;
    const activePage = activePages.find(page => page.id === id || page.legacyIds?.includes(id));
    id = activePage?.id ?? id;
    if (!allowTrashed && !activePage) {
      toast("This page is in Trash or no longer exists.");
      return false;
    }
    page = activePage ? structuredClone(activePage) : await api<Page>(`/pages/${encodeURIComponent(id)}`);
  }
  if (page.databaseProxy && page.databaseId && isWikiDatabase(databases.find(database => database.id === page.databaseId))) return loadDatabases(page.databaseId, isCurrent, databases.find(database => database.id === page.databaseId)?.viewIds[0]);
  if (page.databaseId && !allowTrashed && !isWikiDatabase(databases.find(database => database.id === page.databaseId))) return loadDatabases(page.databaseId, isCurrent);
  if (!isCurrent() || !(await save()) || !isCurrent()) return false;
  const wikiContainer = databases.find(database => isWikiDatabase(database) && (database.pageId === page.id || database.homePageId === page.id));
  const homeSnapshot = wikiContainer ? await api<DatabaseSnapshot>(`/databases/${wikiContainer.id}`) : undefined;
  if (!isCurrent() || !(await save()) || !isCurrent()) return false;
  // Input may have arrived while fetching the destination. Save it before
  // destroying the outgoing DOM; never pair it with the destination revision.
  pages = activePages ?? (pages.some(entry => entry.id === page.id)
    ? pages.map(entry => entry.id === page.id ? structuredClone(page) : entry)
    : [...pages, structuredClone(page)]);
  destroyEditor();
  current = page;
  wikiHomeSnapshot = homeSnapshot;
  library = false;
  search = "";
  const draftId = [id, requestedId, ...(page.legacyIds ?? [])].find(candidate => readDraft(candidate));
  const draft = draftId ? readDraft(draftId) : null;
  if (draft) {
    try {
      const recovered = JSON.parse(draft) as Page;
      if (
        (recovered.id === id || page.legacyIds?.includes(recovered.id)) &&
        (recovered.body !== page.body ||
          recovered.bodyFormat !== page.bodyFormat ||
          JSON.stringify(recovered.syntax) !== JSON.stringify(page.syntax) ||
          recovered.title !== page.title ||
          recovered.parent !== page.parent ||
          recovered.icon !== page.icon ||
          recovered.fullWidth !== page.fullWidth ||
          recovered.favorite !== page.favorite ||
          recovered.trashed !== page.trashed ||
          recovered.sidebarOrder !== page.sidebarOrder ||
          JSON.stringify(recovered.properties) !==
            JSON.stringify(page.properties))
      ) {
        current = { ...recovered, id };
        if (draftId !== id) {
          try {
            localStorage.setItem(draftKey(id), JSON.stringify(current));
            removeDraft(draftId!);
          } catch { /* Preserve the original draft if browser storage is full. */ }
        }
        dirty = true;
        toast("Your unsaved draft has been restored. File revisions will be checked when saving.");
      } else removeDraft(id);
    } catch {
      toast("Could not read the browser draft. Opened the disk version.");
    }
  }
  localStorage.setItem("notdown-page", id);
  try {
    localStorage.setItem(
      "notdown-recent-pages",
      JSON.stringify(
        [id, ...recentPages().filter((pageId) => pageId !== id)].slice(0, 30),
      ),
    );
  } catch {
    /* Navigation also works with unavailable local storage. */
  }
  renderDocument();
  renderSidebar();
  if (dirty) markDirty();
  if (!activePages) scheduleOverviewRefresh();
  return true;
}
function topbarPage() {
  if (library) return;
  if (!databaseRoute) {
    const shown = current && wikiPresentationPage(current);
    return shown ? pages.find(page => page.id === shown.id) ?? shown : undefined;
  }
  const database = databases.find(item => item.id === databaseRoute?.id);
  return database && pages.find(page => page.id === (database.pageId ?? database.id) && page.databaseId === database.id);
}
function refreshBreadcrumbs() {
  const page = topbarPage();
  pageStatus?.setPage(library ? undefined : current ?? page, !!databaseRoute);
  const star = document.querySelector<HTMLButtonElement>('[data-action="toggle-favorite"]');
  if (star) {
    star.hidden = !page || !!page.trashed;
    const pressed = String(!!page?.favorite);
    if (star.getAttribute("aria-pressed") !== pressed) {
      star.setAttribute("aria-pressed", pressed);
      const label = page?.favorite ? "Remove from Favorites" : "Add to Favorites";
      setUIAttribute(star, "title", label);
      setUIAttribute(star, "aria-label", label);
    }
  }
  const sourceMenu = document.querySelector<HTMLDetailsElement>("#source-file-options");
  if (sourceMenu) {
    sourceMenu.hidden = !current || library;
    if (sourceMenu.hidden) sourceMenu.open = false;
  }
  const header = document.querySelector("#breadcrumb");
  if (!header) return;
  if (databaseRoute) {
    const database = databases.find(item => item.id === databaseRoute?.id);
    const host = database && (pages.find(page => page.id === (database.pageId ?? database.id)) ?? { id: database.id, title: database.title, icon: database.icon, parent: database.parent, databaseId: database.id });
    if (host) header.replaceChildren(renderBreadcrumb(pages, host));
    else header.replaceChildren(renderBreadcrumb([], { id: "databases", title: t("Databases"), icon: "table-2" }, { currentHref: "#databases" }));
    return;
  }
  if (!current || library) {
    header.replaceChildren(renderBreadcrumb([], { id: "vault", title: t("Vault"), icon: "library" }, { currentHref: "#vault/" + libraryView }));
    return;
  }
  const container = wikiPresentationPage(current);
  header.replaceChildren(renderBreadcrumb(pages, container));
  // Refresh only non-editable navigation DOM; leave editor input and undo history intact.
  document.querySelectorAll("#document-content .pm-object-breadcrumb .pm-breadcrumb").forEach(nav => {
    nav.replaceChildren(...renderBreadcrumb(pages, current!).childNodes);
  });
}
function wikiForPage(page: Page) {
  return databases.find(database => isWikiDatabase(database) && (database.pageId === page.id || database.homePageId === page.id));
}
function wikiPresentationPage(page: Page): Page {
  const wiki = wikiForPage(page), host = wiki && wikiHomeSnapshot?.database.id === wiki.id ? wikiHomeSnapshot.hostPage : undefined;
  return host && host.id !== page.id ? host : page;
}
function applyPageWidth() {
  if (!current) return;
  document.querySelector(".document-wrap")?.classList.toggle("full-width", !!wikiForPage(current) || current.fullWidth === true);
}
function renderDocument() {
  if (!current) return;
  destroyEditor();
  const linkedTitle = documentPageTitle(current.body, current.syntax ?? defaultSyntax(current.bodyFormat));
  if (linkedTitle !== undefined && !linkedTitle.trim() && current.title.trim()) {
    current.body = renameDocumentPageSource(current.body, current.syntax ?? defaultSyntax(current.bodyFormat), current.title);
    markDirty();
  }
  if (linkedTitle?.trim() && linkedTitle.length <= 500 && linkedTitle !== current.title) {
    current.title = linkedTitle;
    pages = pages.map(page => page.id === current!.id ? { ...current! } : page);
    markDirty();
  }
  const p = current, wiki = wikiForPage(p);
  const presentation = wikiPresentationPage(p);
  refreshBreadcrumbs();
  renderPageOptions();
  document.querySelector("#main")!.innerHTML =
    `<div class="document-wrap ${wiki ? "wiki-page wiki-shell" : ""} ${view === "mindmap" ? "wide" : ""}">
    <div id="page-cover-region" class="page-cover-region"></div>
    <article class="document"><header class="page-header"><div id="page-decoration"></div><textarea id="page-title" class="page-title" rows="1" aria-label="Page title" placeholder="New page" ${presentation.id !== p.id ? 'readonly title="Rename this wiki from its collection view"' : ""}>${e(presentation.title)}</textarea></header>
    <details class="page-properties"><summary><span data-i18n="Properties">Properties</span>${icon("chevron-down")}</summary><div class="properties"><div class="property-row"><span>${icon("folder-tree")}<span data-i18n="Parent page">Parent page</span></span><select id="parent-select" aria-label="Parent page" data-i18n-aria-label="Parent page"><option value="" data-i18n="Vault root">Vault root</option>${pages
      .filter((x) => x.id !== p.id)
      .map(
        (x) =>
          `<option value="${e(x.id)}" ${p.parent === x.id ? "selected" : ""}>${e(x.title)}</option>`,
      )
      .join("")}</select></div>
    <div class="property-row"><span>${icon("tags")}<span data-i18n="Properties">Properties</span></span><button data-action="properties" class="property-values">${p.dataSourceId ? `<span class="muted" data-i18n="Additional page properties…">Additional page properties…</span>` : Object.entries(p.properties || {})
        .slice(0, 4)
        .map(
          ([key, value]) =>
            `<span class="tag">${e(key)} · ${e(Array.isArray(value) ? value.join(", ") : String(value))}</span>`,
        )
        .join("") || `<span class="muted" data-i18n="Add page properties">Add page properties</span>`}</button></div><div id="page-metadata"></div></div></details>
    <div id="database-page-properties"></div><div id="document-content" class="document-content"></div><div id="children-links"></div><div id="backlinks"></div></article><aside id="floating-toc" class="floating-toc" tabindex="0" aria-label="Page contents" data-i18n-aria-label="Page contents"></aside></div>`;
  if (wiki && wikiHomeSnapshot?.database.id === wiki.id) {
    const snapshot = wikiHomeSnapshot;
    const nav = document.createElement("nav"); nav.className = "wiki-home-toolbar"; setUIAttribute(nav, "aria-label", "Wiki views");
    const picker = document.createElement("div"); picker.className = "wiki-picker-mount"; nav.append(picker);
    wikiPickerCleanup = mountWikiViewPicker(picker, snapshot, "home", {
      prepare: async () => {
        if (!await save()) return false;
        Object.assign(snapshot, await api<DatabaseSnapshot>(`/databases/${wiki.id}`));
        wikiHomeSnapshot = snapshot;
        return true;
      },
      menuOpened: pop => { wikiHomeMenu = pop; },
      updated: next => { wikiHomeSnapshot = next; },
      select: async id => { if (id !== "home") await navigation?.navigate({ kind: "database", id: wiki.id, viewId: id }); },
      create: async anchor => {
        if (!await save()) return;
        const view: DatabaseView = { id: crypto.randomUUID(), databaseId: wiki.id, dataSourceId: snapshot.dataSources[0].id, name: "", type: "table", layout: {}, revision: "" };
        wikiHomeMenu = openViewMenu(anchor, { sources: snapshot.dataSources, view, create: true, wiki: true,
          save: async draft => { if (!await save()) throw new Error("Save the Home draft before creating a view."); const next = await createDatabaseView(snapshot, draft, snapshot.views[0]); document.dispatchEvent(new CustomEvent("notdown-database-updated", { detail: next })); if (current?.id === p.id && wikiForPage(current)?.id === wiki.id) await navigation?.navigate({ kind: "database", id: wiki.id, viewId: next.database.viewIds.find(id => !snapshot.database.viewIds.includes(id)) }); }, editProperty: () => {}, addProperty: () => {},
        });
      },
      edit: async id => { if (id === "home") document.querySelector<HTMLDetailsElement>("#page-options")!.open = true; else if (await navigation?.navigate({ kind: "database", id: wiki.id, viewId: id })) databaseWorkspace?.showViewOptions(); },
      report,
    });
    const search = document.createElement("button"); search.type = "button"; search.className = "wiki-home-search-button"; search.innerHTML = icon("search") + "Search"; setUIAttribute(search, "aria-label", "Search wiki"); search.setAttribute("aria-expanded", "false"); nav.append(search);
    const results = document.createElement("div"); results.className = "wiki-home-search"; results.hidden = true;
    const input = document.createElement("input"); input.type = "search"; input.placeholder = "Search wiki pages…"; setUIAttribute(input, "aria-label", "Search wiki pages");
    const list = document.createElement("div"); results.append(input, list);
    input.oninput = () => { const query = input.value.trim().toLocaleLowerCase(); list.replaceChildren(); if (!query) return; for (const page of snapshot.pages.filter(page => (page.title + " " + page.body).toLocaleLowerCase().includes(query))) { const button = document.createElement("button"); button.textContent = page.title; button.onclick = () => void openPage(page.id); list.append(button); } if (!list.childNodes.length) setUIText(list, "No matching pages."); };
    search.onclick = () => { results.hidden = !results.hidden; search.setAttribute("aria-expanded", String(!results.hidden)); if (!results.hidden) input.focus(); };
    input.onkeydown = event => { if (event.key === "Escape") { results.hidden = true; search.setAttribute("aria-expanded", "false"); search.focus(); } };
    document.querySelector(".page-header")!.after(nav, results);
  }
  applyPageWidth();
  renderContent();
  renderPageDecoration();
  void renderDatabasePageProperties(p);
  const title = document.querySelector<HTMLTextAreaElement>("#page-title")!;
  title.onbeforeinput = event => workspace?.handleTitleInput(event, title);
  title.style.height = `${title.scrollHeight}px`;
  renderRelations();
  updateCounts();
  status(dirty ? "Unsaved" : "Saved locally", dirty ? "pending" : "");
  refreshIcons();
}
function renderPageDecoration() {
  if (!current) return;
  coverRepositionCleanup?.();
  coverRepositionCleanup = undefined;
  const wiki = wikiForPage(current);
  const p = wikiPresentationPage(current);
  const host = document.querySelector("#page-decoration"), coverHost = document.querySelector("#page-cover-region");
  if (!host || !coverHost) return;
  const hasIcon = !!wiki || (!!p.icon && p.icon !== "file-text");
  const cover = typeof p.properties?.cover === "string" ? p.properties.cover : "";
  const hasCover = !!cover && isPageCoverPath(cover);
  const rawPosition = p.properties?.coverPosition;
  const position = typeof rawPosition === "number" && Number.isFinite(rawPosition) ? Math.max(0, Math.min(100, rawPosition)) : 50;
  document.querySelector(".document-wrap")?.classList.toggle("has-page-cover", hasCover);
  coverHost.innerHTML = hasCover ? `<img class="page-cover" src="${e(vaultAssetUrl(cover))}" alt="Page cover" style="object-position: 50% ${position}%"><div class="page-cover-toolbar"><button type="button" data-action="page-cover" aria-label="Change cover" data-i18n="Change" data-i18n-aria-label="Change cover">Change</button><button type="button" data-action="cover-reposition" data-i18n="Reposition">Reposition</button><a href="${e(vaultAssetUrl(cover))}" download target="_blank" rel="noopener noreferrer" aria-label="Download cover" title="Download cover" data-i18n-title="Download cover" data-i18n-aria-label="Download cover">${icon("download")}</a></div>` : "";
  const actions = `${hasIcon ? "" : `<button data-action="page-icon">${icon("smile")}<span data-i18n="Add icon">Add icon</span></button>`}${hasCover ? "" : `<button data-action="page-cover">${icon("image")}<span data-i18n="Add cover">Add cover</span></button>`}`;
  host.innerHTML = `${hasIcon ? `<button class="page-emblem" data-action="page-icon" aria-label="Change page icon" data-i18n-aria-label="Change page icon">${pageIcon(p)}</button>` : ""}${actions ? `<div class="page-decoration-actions">${actions}</div>` : ""}`;
  if (p.id !== current.id) { host.querySelectorAll("button").forEach(button => { button.disabled = true; }); coverHost.querySelector(".page-cover-toolbar")?.remove(); }
  refreshIcons();
}
function pageOptions() {
  if (library)
    return `<summary class="icon-button" aria-label="Workspace options" data-i18n-aria-label="Workspace options">${icon("ellipsis")}</summary><div class="page-options-menu" role="menu"><button role="menuitem" data-action="settings">${icon("settings-2")}<span data-i18n="Settings">Settings</span></button></div>`;
  const modes = pageViews;
  return `<summary class="icon-button" aria-label="Page options" title="Page options" data-i18n-title="Page options" data-i18n-aria-label="Page options">${icon("ellipsis")}</summary><div class="page-options-menu" role="menu">${current ? `<small data-i18n="Page">Page</small>${pageActionsHTML(wikiForPage(current) ? { ...wikiPresentationPage(current), wiki: true } : current, "data-current-page-action")}<hr>` : ""}
    ${current ? `<button type="button" role="menuitem" aria-haspopup="dialog" data-action="markdown-dialect">${icon("file-code-2")}<span data-i18n="Markdown dialect">${e(t("Markdown dialect"))}</span></button>
    <button type="button" role="menuitem" aria-haspopup="dialog" data-action="markdown-extensions">${icon("sliders-horizontal")}<span data-i18n="Markdown extensions">${e(t("Markdown extensions"))}</span></button><hr>` : ""}
    <small data-i18n="View">View</small>${current && !wikiForPage(current) ? `<button type="button" role="menuitemcheckbox" aria-checked="${current.fullWidth === true}" data-action="page-full-width">${icon("columns-2")}<span data-i18n="Full width">Full width</span>${current.fullWidth ? icon("check") : ""}</button>` : ""}${modes.map(([v, i, label]) => `<button role="menuitemradio" aria-checked="${view === v}" data-view="${v}">${icon(i)}<span data-i18n="${e(label)}">${e(t(label))}</span>${v === "source" ? "<kbd>Ctrl E</kbd>" : ""}</button>`).join("")}
    <hr/><button role="menuitem" data-action="page-history">${icon("git-branch")}<span data-i18n="Page history">Page history</span></button><button role="menuitem" data-action="page-attachments">${icon("paperclip")}<span data-i18n="Page attachments">Page attachments</span></button><button role="menuitem" data-action="page-properties">${icon("tags")}<span data-i18n="Page properties">Page properties</span></button><button role="menuitem" data-action="export">${icon("download")}<span data-i18n="Export HTML">Export HTML</span></button><button role="menuitem" data-action="export-text">${icon("file-text")}<span data-i18n="Export plain text">Export plain text</span></button><button role="menuitem" data-action="settings">${icon("settings-2")}<span data-i18n="Settings">Settings</span></button></div>`;
}
function renderPageOptions() {
  document.querySelector("#page-options")!.innerHTML = pageOptions();
  renderPageViewSwitcher(view, !!current && !library && !databaseRoute);
  refreshIcons();
}
function applyEditorPageTitle(value: string) {
  if (!current) return;
  current.title = value;
  const field = document.querySelector<HTMLTextAreaElement>("#page-title");
  if (field && !field.readOnly) {
    field.value = value;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight}px`;
  }
  pages = pages.map(page => page.id === current!.id ? { ...current! } : page);
  refreshBreadcrumbs();
  renderSidebar();
}
function renderContent() {
  if (!current) return;
  if (workspace && !["document", "source", "split"].includes(view)) destroyEditor();
  mindmapCleanup?.(); mindmapCleanup = undefined;
  const content = document.querySelector<HTMLDivElement>("#document-content")!;
  content.closest(".document-wrap")?.classList.toggle("wide", view === "mindmap");
  if (["document", "source", "split"].includes(view)) {
    const generation = ++editorGeneration,
      pageId = current.id;
    content.innerHTML = '<div id="editing-workspace"></div>';
    workspace = new MarkdownWorkspace(
      content.querySelector<HTMLElement>("#editing-workspace")!,
      {
        metadataHost: document.querySelector<HTMLElement>("#page-metadata")!,
        titleField: document.querySelector<HTMLTextAreaElement>("#page-title")!,
        source: current.body,
        config:
          current.syntax ?? defaultSyntax(current.bodyFormat || "markdown"),
        mode: view as EditMode,
        pages: () => pages,
        recentPages,
        uploadAttachment,
        uploadNote,
        currentPage: () => current?.id === pageId ? current : undefined,
        onSavePage: async () => generation === editorGeneration && current?.id === pageId && await save(),
        onDeleteChildPages: (ids, isCurrent) => deleteChildPages(ids,
          () => generation === editorGeneration && current?.id === pageId && isCurrent()),
        onCreatePage: async (title, parent) => {
          if (generation !== editorGeneration || current?.id !== pageId) return null;
          if (!await save()) return null;
          const ownerRevision = current.revision;
          const created = await api<PageMutation>("/pages", {
            method: "POST",
            body: JSON.stringify({ title, parent, icon: "file-text", body: "", properties: {} }),
          });
          pages = [...pages.filter(page => page.id !== created.id), created];
          const updated = created.relatedPages?.find(page => page.id === current?.id);
          if (updated && current?.id === pageId && current.revision === ownerRevision) {
            current.revision = updated.revision;
            pendingChildEntries.set(pageId, [...(pendingChildEntries.get(pageId) ?? []), created]);
            markDirty();
          }
          renderSidebar();
          return created;
        },
        onPageTitleChange: applyEditorPageTitle,
        onChange: (source, config) => {
          if (generation !== editorGeneration || current?.id !== pageId) return;
          editorChanged = false;
          current.body = source;
          current.syntax = config;
          current.bodyFormat = syntaxFormat(config);
          const linkedTitle = documentPageTitle(source, config);
          if (linkedTitle !== undefined && current.title !== linkedTitle) applyEditorPageTitle(linkedTitle);
          markDirty();
          scheduleToc();
        },
        onMode: (mode) => {
          view = mode;
          renderPageOptions();
          renderToc();
        },
        onInsert: showInsert,
        onError: report,
        onOpenPage: (id, reference) => {
          void openReferencePage(id, reference).catch(report);
        },
      },
    );
    editor = workspace.blocks;
    editorReady = true;
    applyMarkdownControlPreferences();
  } else if (view === "mindmap") {
    mindmapCleanup = mountMindmap(content, buildMindmap(current.title, current.body, current.bodyFormat, current.syntax), {
      syntax: current.syntax ?? defaultSyntax(current.bodyFormat),
      pages: () => pages, currentPage: () => current ?? undefined,
      onOpenPage: (id, reference) => { void openReferencePage(id, reference).catch(report); },
      onError: report,
    });
  } else {
    const outline = getOutline(
      current.body,
      current.bodyFormat,
      current.syntax,
    );
    content.innerHTML = `<p class="view-description" data-i18n="Generated from headings and lists in your Markdown.">Generated from headings and lists in your Markdown.</p>${outline.length ? `<div class="outline-view">${outlineHTML(outline)}</div>` : `<div class="empty-state">${icon("list-tree")}<h3 data-i18n="No outline yet">No outline yet</h3><p data-i18n="Add headings or lists to see your outline here.">Add headings or lists to see your outline here.</p><button data-view="document" class="primary-button" data-i18n="Start editing">Start editing</button></div>`}`;
  }
  renderToc();
  refreshIcons();
}
function outlineHTML(nodes: OutlineNode[]): string {
  return `<ul>${nodes.map((node) => `<li><details open><summary><span class="outline-dot"></span>${e(node.text)}</summary>${node.children.length ? outlineHTML(node.children) : ""}</details></li>`).join("")}</ul>`;
}
function renderToc() {
  tocCleanup?.();
  tocCleanup = undefined;
  const toc = document.querySelector<HTMLElement>("#floating-toc");
  if (!toc) return;
  // Node views can contain their own h1–h6 (for example a meeting card title).
  // Only document heading nodes belong in page navigation.
  const headings = editor?.headingElements() ?? [];
  toc.hidden = view !== "document" || !headings.length;
  if (toc.hidden) {
    toc.replaceChildren();
    return;
  }
  const baseLevel = Math.min(
    ...headings.map((h) => Number(h.tagName.slice(1))),
  );
  const previousScroll = toc.querySelector(".toc-list")?.scrollTop ?? 0;
  toc.innerHTML = `<nav aria-label="Heading navigation" data-i18n-aria-label="Heading navigation"><ol class="toc-list">${headings
    .map((heading, index) => {
      const level = Number(heading.tagName.slice(1));
      const text = heading.textContent?.trim() || "Untitled heading";
      return `<li><button type="button" data-heading="${index}" style="--depth:${level - baseLevel}" title="${e(text)}" aria-label="${e(text)}"><span class="toc-line" aria-hidden="true"></span><span class="toc-text">${e(t(text))}</span></button></li>`;
    })
    .join("")}</ol></nav>`;
  toc.classList.toggle(
    "pinned",
    localStorage.getItem("notdown-toc") === "pinned",
  );
  const main = document.querySelector<HTMLElement>("#main")!;
  const list = toc.querySelector<HTMLElement>(".toc-list")!;
  list.scrollTop = previousScroll;
  const buttons = Array.from(toc.querySelectorAll<HTMLButtonElement>("button"));
  const abort = new AbortController();
  const { signal } = abort;
  let activeIndex = -1;
  let requestedIndex: number | null = null;
  let frame = 0;
  const updateActive = () => {
    frame = 0;
    // Match the reading position below the top bar, ignoring folded sections.
    const readingTop = main.getBoundingClientRect().top + 96;
    const atEnd =
      main.scrollHeight > main.clientHeight + 1 &&
      main.scrollTop + main.clientHeight >= main.scrollHeight - 2;
    let next = -1;
    headings.forEach((heading, index) => {
      if (!heading.getClientRects().length) return;
      if (
        next < 0 ||
        atEnd ||
        heading.getBoundingClientRect().top <= readingTop
      )
        next = index;
    });
    // A click stays selected through the animation and at the scroll boundary.
    // Resume following the reading position when the user scrolls or edits.
    if (requestedIndex !== null) next = requestedIndex;
    if (next === activeIndex) return;
    buttons[activeIndex]?.removeAttribute("aria-current");
    buttons[next]?.setAttribute("aria-current", "location");
    activeIndex = next;
    // Keep the current marker in a long outline without interrupting browsing.
    if (next >= 0 && !toc.matches(":hover, :focus-within")) {
      const row = buttons[next].getBoundingClientRect();
      const bounds = list.getBoundingClientRect();
      if (row.top < bounds.top || row.bottom > bounds.bottom)
        list.scrollTop +=
          row.top - bounds.top - (bounds.height - row.height) / 2;
    }
  };
  const scheduleUpdate = () => {
    if (!frame) frame = requestAnimationFrame(updateActive);
  };
  buttons.forEach((button, index) => {
    // Bind to the rendered heading, rather than resolving a fresh DOM index.
    const heading = headings[index];
    button.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        if (!heading.isConnected) return;
        editor?.revealHeading(heading);
        if (!heading.getClientRects().length) return;
        requestedIndex = index;
        main.scrollTo({
          top:
            main.scrollTop +
            heading.getBoundingClientRect().top -
            main.getBoundingClientRect().top -
            80,
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)")
            .matches
            ? "instant"
            : "smooth",
        });
        scheduleUpdate();
      },
      { signal },
    );
  });
  const resumeReading = (event: Event) => {
    if (toc.contains(event.target as Node)) return;
    if (requestedIndex !== null) {
      requestedIndex = null;
      // Stop an in-flight jump before a wheel, touch, or keyboard scroll.
      main.scrollTo({ top: main.scrollTop, behavior: "instant" });
      scheduleUpdate();
    }
  };
  main.addEventListener("wheel", resumeReading, { passive: true, signal });
  main.addEventListener("pointerdown", resumeReading, { signal });
  main.addEventListener("keydown", resumeReading, { signal });
  main.addEventListener("scroll", scheduleUpdate, { passive: true, signal });
  const resize = new ResizeObserver(scheduleUpdate);
  resize.observe(main);
  resize.observe(document.querySelector("#document-content")!);
  scheduleUpdate();
  tocCleanup = () => {
    abort.abort();
    resize.disconnect();
    cancelAnimationFrame(frame);
  };
}
let tocUpdateTimer: ReturnType<typeof setTimeout> | undefined;
function scheduleToc() {
  clearTimeout(tocUpdateTimer);
  tocUpdateTimer = setTimeout(renderToc, 500);
}
let relationsGeneration = 0;
function renderRelations() {
  if (!current) return;
  const pageId = current.id;
  const children = pages.filter((p) => p.parent === current!.id);
  const childrenOpen = childPageExpansion.get(pageId) ?? children.length <= 5;
  document.querySelector("#children-links")!.innerHTML = children.length
    ? `<details class="relations child-pages" ${childrenOpen ? "open" : ""}><summary><h3>${icon("chevron-right", "child-pages-chevron")}${icon("files")}<span data-i18n="Child page">Child page</span> <span>${children.length}</span></h3></summary>${children.map((p) => `<button class="child-card" data-open="${e(p.id)}">${pageIcon(p)}<span>${e(p.title)}</span>${icon("arrow-up-right")}</button>`).join("")}</details>`
    : "";
  const childPages = document.querySelector<HTMLDetailsElement>("#children-links > details");
  childPages?.querySelector("summary")?.addEventListener("click", () => {
    // Native summary activation also handles Enter/Space. Record only user choices.
    childPageExpansion.set(pageId, !childPages.open);
  });
  const generation = ++relationsGeneration, host = document.querySelector<HTMLElement>("#backlinks")!;
  const isCurrent = () => generation === relationsGeneration && current?.id === pageId && !library && !databaseRoute && host.isConnected;
  void backlinks.incoming(pages, current, isCurrent, async page => (await pageAnalysis.read(page)).references).then(incoming => {
    if (!incoming || !isCurrent()) return;
    host.innerHTML = incoming.length
    ? `<section class="relations"><h3>${icon("link-2")}<span data-i18n="Backlinks">Backlinks</span> <span>${incoming.length}</span></h3>${incoming.map((p) => `<button class="backlink" data-open="${e(p.id)}">${pageIcon(p)}${e(p.title)}</button>`).join("")}</section>`
    : "";
    refreshIcons();
  }).catch(error => console.warn("Backlink refresh:", error));
}
function updateCounts() {
  const el = document.querySelector("#word-count");
  if (el)
    el.textContent =
      current && !library
        ? t("{count} characters · UTF-8", { count: current.body.replace(/\s/g, "").length.toLocaleString() })
        : t("{count} pages · Markdown", { count: pages.length });
}

async function showLibrary(selected = libraryView) {
  return navigation?.navigate({ kind: "vault", view: selected });
}

async function loadLibrary(selected = libraryView, isCurrent = () => true): Promise<boolean> {
  if (!(await save()) || !isCurrent()) return false;
  cancelOverviewRefresh();
  closeModal();
  closePageContextMenu();
  destroyEditor();
  library = true;
  libraryView = selected;
  renderLibrary();
  renderSidebar();
  updateCounts();
  scheduleOverviewRefresh();
  if (selected === "list") void refreshVaultListSources();
  return true;
}
async function refreshVaultListSources() {
  const generation = ++vaultListGeneration;
  if (!databaseApiAvailable) return;
  const isCurrent = () => generation === vaultListGeneration && library && libraryView === "list";
  const ids = [...new Set(pages.map(page => page.dataSourceId).filter((id): id is string => !!id))];
  if (!ids.length) { vaultListSources.clear(); return; }
  const sources = new Map<string, DatabaseDataSource>();
  let failed = false;
  // Older backends expose individual schemas only. Bound that fallback rather
  // than queueing one full vault scan per source at once.
  try {
    const loaded = await api<DatabaseDataSource[]>("/data-sources/schemas");
    for (const source of loaded) sources.set(source.id, source);
  } catch (error) {
    if (!isCurrent()) return;
    if (!(error instanceof ApiError) || error.status !== 404) { console.warn("Vault properties:", error); return; }
    await Promise.all(Array.from({ length: Math.min(4, ids.length) }, async () => {
      while (ids.length && isCurrent()) {
        const id = ids.shift()!;
        try { const source = await api<DatabaseDataSource>(`/data-sources/${encodeURIComponent(id)}`); sources.set(source.id, source); }
        catch { failed = true; }
      }
    }));
  }
  if (!isCurrent()) return;
  vaultListSources = sources;
  renderLibraryResults();
  if (failed) toast("Some property names could not be loaded.");
}
function renderLibrary() {
  graphCleanup?.();
  graphCleanup = undefined;
  renderPageOptions();
  refreshBreadcrumbs();
  const modes: [LibraryView, string, string][] = [
    ["gallery", "layout-grid", "Gallery"],
    ["list", "table-2", "List"],
    ["tree", "list-tree", "Page tree"],
    ["graph", "waypoints", "Graph"],
  ];
  document.querySelector("#main")!.innerHTML =
    `<section class="library${libraryView === "graph" ? " library--graph" : ""}">${libraryView === "graph" ? "" : `<div class="library-intro"><div><h1 data-i18n="Vault">Vault</h1></div><button class="primary-button" data-action="new">${icon("plus")}<span data-i18n="New page">New page</span></button></div>`}
    <div class="library-toolbar"><div class="tabs">${modes.map(([v, i, label]) => `<button data-library-view="${v}" class="${libraryView === v ? "selected" : ""}">${icon(i)}<span data-i18n="${e(label)}">${e(t(label))}</span></button>`).join("")}</div><label class="library-search">${icon("search")}<input id="library-search" aria-label="Filter pages" placeholder="Filter pages…" value="${e(search)}"  data-i18n-placeholder="Filter pages…" data-i18n-aria-label="Filter pages"/></label></div>
    <div id="library-results"></div></section>`;
  renderLibraryResults();
}
function renderLibraryResults() {
  const host = document.querySelector<HTMLElement>(".library"), results = host?.querySelector<HTMLElement>("#library-results");
  if (!host || !results) return;
  vaultGalleryCleanup?.(); vaultGalleryCleanup = undefined;
  graphCleanup?.(); graphCleanup = undefined;
  host.querySelector(".vault-gallery-preview-setting")?.remove();
  const byId = new Map(pages.map(page => [page.id, page]));
  const query = search.toLowerCase();
  const filtered = query ? pages.filter(p =>
    `${p.title} ${p.body} ${JSON.stringify(p.properties)} ${libraryView === "list" ? vaultListProperties(p, vaultListSources.get(p.dataSourceId!), byId).map(property => `${property.name} ${property.value}`).join(" ") : ""}`.toLowerCase().includes(query)) : pages;
  results.innerHTML = libraryView === "gallery" ? galleryHTML(filtered) : libraryView === "list" ? listHTML(filtered) : libraryView === "graph" ? graphHTML(filtered) : libraryTreeHTML(filtered);
  if (libraryView === "gallery") vaultGalleryCleanup = mountVaultGallery(host, filtered);
  const graphRoot = document.querySelector<HTMLElement>("#library-results .graph-view");
  if (graphRoot) graphCleanup = mountGraph(graphRoot, filtered, pages);
  document.querySelectorAll<HTMLDetailsElement>(".library-tree details[data-tree-page]").forEach(details => {
    details.addEventListener("toggle", () => {
      if (details.isConnected) libraryTreeExpansion.set(details.dataset.treePage!, details.open);
    });
  });
  refreshIcons();
}
function galleryHTML(list: Page[]) {
  const byId = new Map(pages.map(page => [page.id, page]));
  return list.length
    ? `<div class="gallery">${list
        .map(
          p =>
            `<button class="gallery-card" data-open="${e(p.id)}"><div class="card-body"><h3>${pageIcon(p)}<span>${e(p.title)}</span></h3><div class="card-footer"><span>${e(p.parent ? byId.get(p.parent)?.title || "Child page" : "Root page")}</span>${icon("arrow-up-right")}</div></div></button>`,
        )
        .join("")}</div>`
    : `<p class="empty-state" data-i18n="No matching pages.">No matching pages.</p>`;
}
function listHTML(list: Page[]) {
  const byId = new Map(pages.map(page => [page.id, page]));
  return `<div class="table-scroll"><table class="pages-table"><thead><tr><th data-i18n="Page name">Page name</th><th data-i18n="Parent page">Parent page</th><th><div class="vault-list-properties-heading"><span data-i18n="Properties">Properties</span></div></th><th data-i18n="Last modified">Last modified</th></tr></thead><tbody>${list
    .map(
      (p) =>
        `<tr><td><button data-open="${e(p.id)}">${pageIcon(p)}${e(p.title)}</button></td><td>${e(p.parent ? byId.get(p.parent)?.title : "—")}</td><td><dl class="vault-list-properties">${vaultListProperties(p, vaultListSources.get(p.dataSourceId!), byId)
          .map(({ name, value }) => `<div class="vault-list-property"><dt title="${e(name)}">${e(name)}</dt><dd title="${e(value)}">${e(value)}</dd></div>`)
          .join("")}</dl></td><td>${formatDate(p.updated)}</td></tr>`,
    )
    .join("")}</tbody></table></div>`;
}
function libraryTreeHTML(list: Page[]) {
  if (!list.length) return `<p class="empty-state" data-i18n="No matching pages.">No matching pages.</p>`;
  const ids = new Set(list.map((p) => p.id));
  const seen = new Set<string>();
  const childrenByParent = new Map<string, Page[]>();
  for (const page of list) if (page.parent) { const children = childrenByParent.get(page.parent) ?? []; children.push(page); childrenByParent.set(page.parent, children); }
  const row = (p: Page, depth: number): string => {
    if (seen.has(p.id)) return "";
    seen.add(p.id);
    const children = (childrenByParent.get(p.id) ?? []).filter(c => !seen.has(c.id));
    const content = `<button data-open="${e(p.id)}">${pageIcon(p)}${e(p.title)}</button><span class="muted">${p.body.length} <span data-i18n="characters">characters</span></span>`;
    if (!children.length) return `<li><div class="library-tree-row"><span class="library-tree-chevron-space" aria-hidden="true"></span>${content}</div></li>`;
    // Roots are level 1. Open levels 1 and 2 to show exactly three levels.
    const open = libraryTreeExpansion.get(p.id) ?? depth < 2;
    return `<li><details data-tree-page="${e(p.id)}" ${open ? "open" : ""}><summary class="library-tree-row" aria-label="Toggle children of ${e(p.title)}">${icon("chevron-right", "library-tree-chevron")}${content}</summary><ul>${children.map(c => row(c, depth + 1)).join("")}</ul></details></li>`;
  };
  return `<div class="library-tree"><ul>${list
    .filter((p) => !p.parent || !ids.has(p.parent))
    .map(p => row(p, 0))
    .join("")}</ul></div>`;
}
function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function modal(title: string, body: string, wide = false) {
  closeModal();
  const dialog = document.createElement("dialog");
  dialog.id = "dialog";
  setUIAttribute(dialog, "aria-label", title);
  dialog.className = wide ? "wide-dialog" : "";
  dialog.innerHTML = `<div class="dialog-heading"><h2 data-i18n="${e(title)}">${e(t(title))}</h2>${button("close-dialog", "x", "Close")}</div>${body}`;
  document.body.append(dialog);
  dialog.showModal();
  refreshIcons();
  return dialog;
}
function closeModal() {
  slashCleanup?.();
  slashCleanup = undefined;
  editor?.cancelSlash();
  const dialog = document.querySelector("#dialog");
  if (dialog instanceof HTMLDialogElement) dialog.close();
  document.querySelector("#dialog")?.remove();
}
async function newPage(parent: string | null = null, embed = false) {
  if (!(await save())) return;
  const ownerId = current?.id;
  const ownerRevision = current?.revision;
  const page = await api<PageMutation>("/pages", {
    method: "POST",
    body: JSON.stringify({
      title: "New page",
      parent,
      icon: "file-text",
      body: "",
      properties: {},
    }),
  });
  pages.push(page);
  const updatedOwner = page.relatedPages?.find(page => page.id === ownerId);
  if (updatedOwner && current && current.id === ownerId && current.revision === ownerRevision) {
    current.revision = updatedOwner.revision;
    if (!embed) {
      // This response contains our own append. Preserve any input typed during the request.
      pendingChildEntries.set(current.id, [...(pendingChildEntries.get(current.id) ?? []), page]);
      dirty = true;
    }
  }
  if (parent) treeExpansion.set(parent, true);
  if (embed && current?.id === ownerId) {
    insertMarkdown(
      `\n<page url="${escapeXml(pageUrl(page.id))}">${escapeXml(page.title)}</page>\n`,
    );
    if (!(await save())) return;
  }
  if (updatedOwner && !embed && !await save()) return;
  closeModal();
  view = "document";
  await openPage(page.id);
  const title = document.querySelector<HTMLInputElement>("#page-title");
  title?.focus();
  title?.select();
}

let databaseCreationBusy = false;
async function createDatabase(parent: string | null, mode?: "inline" | "full" | "choose", kind: "database" | "wiki" = "database", creation?: { title: string; source?: DatabaseSourceSummary }) {
  if (mode === "choose") {
    if (!(await save())) return;
    await chooseDatabase({ inlineAllowed: !!parent && !!workspace && usesNotionSyntax(workspace.session.snapshot.config) && enabled(workspace.session.snapshot.config, "notion_databases"), create: draft => createDatabase(parent, draft.mode, "database", draft) });
    return;
  }
  if (databaseCreationBusy) return;
  databaseCreationBusy = true;
  app.inert = true;
  const ownerId = current?.id, originalRoute = location.hash;
  try {
    if (!(await save())) return;
    pages = await refreshWorkspacePages();
    if (!databaseApiAvailable) { toast(databaseRestartMessage); return; }
    if (!(await save())) return;
    const parentPage = current?.id === parent ? current : pages.find(page => page.id === parent);
    if (mode && parent !== current?.id) throw new Error("Return to the parent page before inserting this database.");
    if (parent && !parentPage) throw new Error("The parent page is no longer available.");
    const snapshot = await api<DatabaseSnapshot>("/databases", {
      method: "POST",
      body: JSON.stringify({ title: creation?.title ?? (kind === "wiki" ? "New wiki" : "New database"), kind, parent, ...(parentPage ? { parentRevision: parentPage.revision } : {}), ...(creation?.source ? { dataSourceId: creation.source.id, sourceRevision: creation.source.revision } : {}) }),
    });
    pages = await refreshWorkspacePages();
    if (parent) treeExpansion.set(parent, true);
    treeExpansion.set(snapshot.database.pageId ?? snapshot.database.id, true);
    renderSidebar();
    if (location.hash !== originalRoute) return;
    if (mode && current?.id === ownerId) {
      const hostId = snapshot.database.pageId ?? snapshot.database.id;
      const source = workspace && usesNotionSyntax(workspace.session.snapshot.config) && enabled(workspace.session.snapshot.config, "notion_databases")
        ? databaseReference(hostId, "", mode === "inline", kind === "wiki")
        : `[${snapshot.database.title}](#database/${snapshot.database.id})`;
      insertMarkdown(`\n${source}\n`);
      if (!(await save())) { toast("Database created in the tree. Its page reference remains in your unsaved draft."); return; }
    }
    closeModal();
    if (mode !== "inline") await navigation?.navigate({ kind: "database", id: snapshot.database.id });
  } catch (error) { if (creation) throw error; report(error); }
  finally {
    databaseCreationBusy = false;
    app.inert = false;
    if (databaseRoute?.id && location.hash !== originalRoute) {
      const title = document.querySelector<HTMLInputElement>('#main [data-i18n-aria-label="Database title"]');
      title?.focus(); title?.select();
    }
  }
}
async function addDatabaseRecord(id: string) {
  if (!(await save())) return;
  const snapshot = await api<DatabaseSnapshot>(`/databases/${encodeURIComponent(id)}`);
  if (!snapshot.dataSources.length) { toast("This database has no available data source."); return; }
  if (!(await navigation?.navigate({ kind: "database", id }))) return;
  document.querySelector<HTMLButtonElement>("#main [data-db-row]")?.click();
}
type PageMetadataPatch = Partial<Pick<Page, "title" | "parent" | "fullWidth" | "favorite" | "trashed" | "sidebarOrder">>;

async function deleteChildPages(ids: string[], isCurrent: () => boolean): Promise<boolean> {
  if (pageActionBusy || !isCurrent()) return false;
  const targets = [...new Set(ids)].flatMap(id => {
    const page = pages.find(item => item.id === id);
    return page ? [page] : [];
  });
  if (!targets.length) return true;
  // A malformed child entry must not trash the editor's page or its ancestors.
  const ancestors = new Set<string>();
  for (let page = current; page && !ancestors.has(page.id); page = pages.find(item => item.id === page!.parent) ?? null)
    ancestors.add(page.id);
  if (targets.some(page => ancestors.has(page.id))) {
    toast("This child page entry points to the current page or an ancestor. Remove it in Source instead.");
    return false;
  }
  const targetIds = new Set(targets.map(page => page.id));
  const roots = targets.filter(target => {
    const visited = new Set<string>();
    for (let parent = target.parent; parent && !visited.has(parent); parent = pages.find(page => page.id === parent)?.parent ?? null) {
      if (targetIds.has(parent)) return false;
      visited.add(parent);
    }
    return true;
  });
  const label = targets.length === 1 ? targets[0].title : `${targets[0].title} and ${targets.length - 1} more`;
  const dialog = modal("Delete child pages", `<p><span data-i18n="Delete">Delete</span> ${e(label)}${targets.length > 1 ? ` (${targets.length} child pages)` : ""}?</p><p class="muted" data-i18n="These pages and their children will move to Trash. You can restore them from Trash.">These pages and their children will move to Trash. You can restore them from Trash.</p><div class="dialog-actions"><button type="button" class="secondary-button" data-action="close-dialog" data-i18n="Cancel">Cancel</button><button type="button" class="primary-button danger" data-confirm-child-delete data-i18n="Move to Trash">Move to Trash</button></div>`);
  return new Promise(resolve => {
    let submitting = false;
    dialog.addEventListener("close", () => { if (!submitting) resolve(false); }, { once: true });
    dialog.querySelector<HTMLButtonElement>("[data-confirm-child-delete]")!.addEventListener("click", async event => {
      if (submitting) return;
      submitting = true;
      (event.currentTarget as HTMLButtonElement).disabled = true;
      try {
        for (const target of roots) {
          if (!isCurrent() || !(await mutateSidebarPage(target, { trashed: true }))) { resolve(false); return; }
          if (!pages.some(page => page.id === target.id)) continue;
          // YAML can override the vault metadata; retain the blocks in that case.
          resolve(false);
          return;
        }
        toast(`Moved ${targets.length} child ${targets.length === 1 ? "page" : "pages"} to Trash. You can restore them from Trash.`);
        resolve(isCurrent());
      } catch (error) {
        report(error);
        resolve(false);
      } finally {
        if (dialog.isConnected) closeModal();
      }
    });
  });
}

async function loadDatabases(id?: string, isCurrent = () => true, viewId?: string): Promise<boolean> {
  if (!(await save()) || !isCurrent()) return false;
  cancelOverviewRefresh();
  const loadedPages = pages;
  if (id && databaseApiAvailable && !databases.some(database => database.id === id)) {
    databases = await readDatabaseList();
    if (!isCurrent()) return false;
    if (!databases.some(database => database.id === id)) {
      toast("This database is in Trash or no longer exists.");
      id = undefined; viewId = undefined;
    }
  }
  const wiki = databases.find(database => database.id === id && isWikiDatabase(database));
  if (wiki && !viewId && loadedPages.find(page => page.id === (wiki.homePageId ?? wiki.pageId ?? wiki.id))?.databaseProxy) viewId = wiki.viewIds[0];
  if (wiki && !viewId) {
    // Older imports kept Home as an independent child. A trashed/missing Home
    // must not make the still-active wiki host impossible to open or manage.
    const home = loadedPages.find(page => page.id === wiki.homePageId);
    return loadPage(home?.id ?? wiki.pageId ?? wiki.id, false, isCurrent);
  }
  if (!databaseApiAvailable) {
    closeModal(); closePageContextMenu(); destroyEditor();
    current = null; library = false; dirty = false; pages = loadedPages;
    databaseRoute = { kind: "database", ...(id ? { id } : {}), ...(viewId ? { viewId } : {}) };
    document.querySelector("#main")!.innerHTML = `<section class="database-workspace"><h1 data-i18n="Databases">Databases</h1><p>${e(databaseRestartMessage)}</p><button class="primary-button" data-action="retry-databases" data-i18n="Check connection">Check connection</button></section>`;
    renderPageOptions();
    renderSidebar(); updateCounts(); status("Server update needed", "error");
    return true;
  }
  const host = document.createElement("div");
  const controller = new DatabaseWorkspace(host, {
    vaultKey: vaultPath,
    initialViewId: viewId,
    saveStatus: (text, kind) => { if (databaseWorkspace === controller) status(text, kind); },
    viewChanged: () => {
      if (databaseWorkspace !== controller) return;
      const selected = controller.selectedViewId;
      if (id && selected && databaseRoute) {
        databaseRoute.viewId = selected;
        navigation?.selectDatabaseView(id, selected);
      }
      renderSidebar();
    },
    openPage,
    openDatabase: id => navigation?.navigate({ kind: "database", ...(id ? { id } : {}) }) ?? Promise.resolve(false),
    changed: saved => { const index = pages.findIndex(page => page.id === saved.id); if (index < 0) pages.push(saved); else pages[index] = saved; renderSidebar(); },
    createDatabase: () => createDatabase(null),
    createWiki: () => createDatabase(null, undefined, "wiki"),

  });
  try { await controller.load(id, databases); }
  catch (error) { controller.destroy(); throw error; }
  if (!isCurrent() || !(await save()) || !isCurrent()) { controller.destroy(); return false; }
  closeModal(); closePageContextMenu(); destroyEditor();
  current = null; library = false; dirty = false;
  pages = loadedPages;
  databaseWorkspace = controller; databaseRoute = { kind: "database", ...(id ? { id } : {}), ...(viewId ? { viewId } : {}) };
  document.querySelector("#main")!.replaceChildren(host);
  const sourceMenu = document.querySelector<HTMLElement>("#source-file-options"); if (sourceMenu) sourceMenu.hidden = true;
  renderPageOptions();
  status(controller.dirty ? "Unsaved changes" : "Saved locally", controller.dirty ? "pending" : ""); renderSidebar(); updateCounts(); refreshIcons();
  scheduleOverviewRefresh();
  return true;
}

async function renderDatabasePageProperties(page: Page) {
  const host = document.querySelector<HTMLElement>("#database-page-properties");
  if (!host) return;
  if (page.databaseId) {
    if (isWikiDatabase(databases.find(database => database.id === page.databaseId))) return;
    const button = document.createElement("button"); button.className = "primary-button"; setUIText(button, "Open database");
    button.addEventListener("click", () => void navigation?.navigate({ kind: "database", id: page.databaseId })); host.append(button);
  }
  if (!page.dataSourceId) return;
  try {
    const source = await api<DatabaseDataSource>(`/data-sources/${encodeURIComponent(page.dataSourceId)}`);
    if (!host.isConnected || current?.id !== page.id) return;
    let recoveredSchema: string | null = null;
    try { if (readDraft(page.id)) recoveredSchema = localStorage.getItem(`${draftKey(page.id)}:schema`); } catch { /* Optional draft recovery. */ }
    databaseSchemaRevision = recoveredSchema ?? source.revision;
    host.className = "database-page-properties";
    const heading = document.createElement("h3"); heading.textContent = source.title; host.append(heading);
    const references = [...pages.filter(item => item.id !== page.id), page];
    projectSubitems(references, source);
    for (const field of source.properties.filter(field => field.type !== "title")) {
      const row = document.createElement("div"); row.className = "database-page-property";
      const label = document.createElement("span"); label.textContent = field.name;
      const cell = propertyInput(field, page, subitemValue(page, field), value => {
        if (current?.id !== page.id) return;
        current.properties[field.key] = value;
        markDirty();
      }, false, references);
      row.append(label, cell); host.append(row);
    }
  } catch (error) { if (host.isConnected) { const note = document.createElement("p"); note.textContent = error instanceof Error ? error.message : "Database properties could not be loaded"; host.append(note); } }
}

async function requirePageActions() {
  const info = await api<{ capabilities?: { pageActions?: number; sidebarDrag?: number; systemRecycleBin?: boolean } }>("/status");
  if (!info.capabilities?.pageActions)
    throw new Error("The local server needs to be restarted to use page actions. Your page has not been changed.");
  return info;
}

async function mutateSidebarPage(page: Page, patch: PageMetadataPatch | "duplicate", move?: PageMoveInput): Promise<boolean> {
  if (pageActionBusy) return false;
  pageActionBusy = true;
  app.inert = true;
  try {
    const info = await requirePageActions();
    if (move && !info.capabilities?.sidebarDrag) throw new Error("Restart the local server to enable page dragging. Your page has not been moved.");
    const localId = current?.id, localRevision = current?.revision;
    if (!(await save())) return false;
    if (move && localId && current?.id === localId && move.baseRevisions[localId] === localRevision)
      move.baseRevisions[localId] = current.revision;
    const base = current?.id === page.id ? current : page;
    const renamedBody = patch !== "duplicate" && patch.title !== undefined
      ? renameDocumentPageSource(base.body, base.syntax ?? defaultSyntax(base.bodyFormat), patch.title)
      : base.body;
    const schemaRevision = base.dataSourceId && patch !== "duplicate" && patch.title !== undefined
      ? (await api<DatabaseDataSource>(`/data-sources/${encodeURIComponent(base.dataSourceId)}`)).revision : undefined;
    const saved = await api<PageMutation>(`/pages/${page.id}${move ? "/move" : patch === "duplicate" ? "/duplicate" : ""}`, {
      method: move || patch === "duplicate" ? "POST" : "PUT",
      body: JSON.stringify({ ...(move ?? (patch === "duplicate" ? {} : patch)), ...(renamedBody !== base.body ? { body: renamedBody } : {}), baseRevision: base.revision, ...(schemaRevision ? { schemaRevision } : {}) }),
    });
    if (patch !== "duplicate" && Object.entries(patch).some(([key, value]) => saved[key as keyof Page] !== value))
      toast("Document metadata overrides this property. Edit its YAML or title block to change it.");
    if (patch !== "duplicate" && current?.id === saved.id) {
      if (renamedBody !== base.body || saved.body !== base.body) {
        destroyEditor();
        current = saved;
        renderDocument();
      }
      // The editor still owns its body and undo history; only metadata changed.
      Object.assign(current, { title: saved.title, parent: saved.parent, fullWidth: saved.fullWidth, favorite: saved.favorite, trashed: saved.trashed, sidebarOrder: saved.sidebarOrder, revision: saved.revision, updated: saved.updated });
      const title = document.querySelector<HTMLTextAreaElement>("#page-title");
      if (title && patch.title !== undefined) title.value = saved.title;
      const parent = document.querySelector<HTMLSelectElement>("#parent-select");
      if (parent) parent.value = saved.parent ?? "";
    }
    if (wikiHomeSnapshot?.hostPage?.id === saved.id) {
      wikiHomeSnapshot.hostPage = saved;
      if (current && current.id !== saved.id && wikiForPage(current)?.id === wikiHomeSnapshot.database.id) {
        const title = document.querySelector<HTMLTextAreaElement>("#page-title"); if (title) title.value = saved.title;
        renderPageDecoration();
      }
    }
    pages = await refreshWorkspacePages();
    if (saved.databaseId && pages.find(page => page.id === saved.id)?.revision === saved.revision) {
      const database = databases.find(item => item.id === saved.databaseId);
      databaseWorkspace?.presentHost(saved, database);
      if (database && wikiHomeSnapshot?.database.id === database.id) wikiHomeSnapshot.database = database;
    }
    const related = saved.relatedPages?.find(page => page.id === current?.id);
    if (related && current && !dirty && !editorChanged) {
      Object.assign(current, related);
      if (workspace) workspace.applySavedSource(related.body);
      else { destroyEditor(); renderDocument(); }
    }
    closeModal();
    if ((current && !pages.some((item) => item.id === current!.id)) ||
        (databaseRoute?.id && !databases.some(database => database.id === databaseRoute!.id))) {
      destroyEditor();
      current = null;
      dirty = false;
      await showLibrary();
    } else if (patch === "duplicate") {
      await openPage(saved.id);
    } else if (library) renderLibrary();
    else if (current) renderRelations();
    applyPageWidth();
    renderSidebar();
    renderPageOptions();
    refreshIcons();
    return true;
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      if (current?.id === page.id) {
        if (patch !== "duplicate") Object.assign(current, patch);
        persistDraft(current);
        dirty = true;
        conflict = error.data;
        showConflict();
      } else {
        toast("The page changed. Both versions are preserved in Conflicts and versions; the action was not retried.");
      }
    } else report(error);
    return false;
  } finally {
    app.inert = false;
    pageActionBusy = false;
  }
}

function pageActionForm(page: Page, action: "rename" | "move") {
  const descendants = new Set([page.id]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const candidate of pages) if (candidate.parent && descendants.has(candidate.parent) && !descendants.has(candidate.id)) {
      descendants.add(candidate.id);
      changed = true;
    }
  }
  const dialog = modal(action === "rename" ? "Rename page" : "Move page", `<form class="page-action-form">
    ${action === "rename" ? `<label><span data-i18n="Page name">Page name</span><input name="title" required maxlength="500" value="${e(page.title)}"></label>` : `<p class="muted"><span data-i18n="Move">Move</span> ${e(page.title)} <span data-i18n="and its child pages.">and its child pages.</span></p><label><span data-i18n="Destination">Destination</span><select name="parent"><option value="" data-i18n="Vault root">Vault root</option>${pages.filter((candidate) => !descendants.has(candidate.id)).map((candidate) => `<option value="${e(candidate.id)}" ${candidate.id === page.parent ? "selected" : ""}>${e(candidate.title)}</option>`).join("")}</select></label>`}
    <div class="dialog-actions"><button type="button" class="secondary-button" data-action="close-dialog" data-i18n="Cancel">Cancel</button><button type="submit" class="primary-button">${action === "rename" ? "Save name" : "Move page"}</button></div></form>`);
  const input = dialog.querySelector<HTMLInputElement>("input");
  input?.select();
  dialog.querySelector("form")!.addEventListener("submit", (event) => {
    event.preventDefault();
    const title = input?.value.trim();
    if (action === "rename" && !title) { input?.setCustomValidity("Enter a page name."); input?.reportValidity(); return; }
    const submit = dialog.querySelector<HTMLButtonElement>("[type=submit]")!;
    submit.disabled = true;
    void mutateSidebarPage(page, action === "rename" ? { title } : { parent: dialog.querySelector("select")!.value || null }).finally(() => { submit.disabled = false; });
  });
  input?.addEventListener("input", () => input.setCustomValidity(""));
}

async function handlePageAction(page: Page, action: PageAction) {
  if (action === "turn-into-wiki" || action === "undo-wiki") {
    if (pageActionBusy) return;
    pageActionBusy = true; app.inert = true;
    try {
      if (!await save()) return;
      const latest = current?.id === page.id ? current : page;
      if (action === "turn-into-wiki") await api<DatabaseSnapshot>(`/pages/${page.id}/wiki`, { method: "POST", body: JSON.stringify({ baseRevision: latest.revision }) });
      else {
        const snapshot = await api<DatabaseSnapshot>(`/databases/${latest.databaseId}`);
        await api<Page>(`/databases/${snapshot.database.id}/undo-wiki`, { method: "POST", body: JSON.stringify({ baseRevision: snapshot.database.revision, hostRevision: latest.revision }) });
      }
      pages = await refreshWorkspacePages();
      // Remount against the converted metadata; pending input was collected above.
      if (current?.id === page.id) { destroyEditor(); current = null; }
      await openPage(page.id);
      if (current?.id !== page.id) await loadPage(page.id);
      renderSidebar();
    } catch (error) { report(error); }
    finally { pageActionBusy = false; app.inert = false; }
    return;
  }
  if (action === "insert-parent") {
    if (pageActionBusy) return;
    pageActionBusy = true; app.inert = true;
    try {
      if (!await save()) return;
      const child = current?.id === page.id ? current : pages.find(item => item.id === page.id) ?? page;
      const parent = current?.id === child.parent ? current : pages.find(item => item.id === child.parent);
      if (!parent) throw new Error("Open an active child page with a parent first.");
      const saved = await api<Page>(`/pages/${page.id}/insert-into-parent`, { method: "POST",
        body: JSON.stringify({ baseRevision: child.revision, parentRevision: parent.revision }) });
      const changed = saved.revision !== parent.revision;
      pages = await refreshWorkspacePages();
      if (current?.id === saved.id) {
        Object.assign(current, saved);
        if (workspace) workspace.applySavedSource(saved.body);
        else { destroyEditor(); renderDocument(); }
      }
      renderSidebar(); renderRelations();
      toast(changed ? "Child page inserted at the end of its parent page." : "This child page already has an entry in its parent page.");
    } finally { app.inert = false; pageActionBusy = false; }
  } else if (action === "open-tab") {
    await workspaceTabs?.open(page.databaseId ? { kind: "database", id: page.databaseId } : { kind: "page", id: page.id });
  } else if (action === "link") {
    const url = new URL(location.href);
    url.hash = pageUrl(page.id);
    try { await navigator.clipboard.writeText(url.href); toast("Page link copied."); }
    catch {
      const dialog = modal("Copy page link", `<label><span data-i18n="Page link">Page link</span><input readonly value="${e(url.href)}"></label><p class="muted" data-i18n="Select and copy this link.">Select and copy this link.</p>`);
      dialog.querySelector("input")?.select();
    }
  } else if (action === "rename" || action === "move") pageActionForm(page, action);
  else if (action === "favorite") await mutateSidebarPage(page, { favorite: !page.favorite });
  else if (action === "duplicate") {
    if (await mutateSidebarPage(page, "duplicate")) toast("Page duplicated. Child pages and linked pages are not copied.");
  } else if (action === "trash") {
    if (await mutateSidebarPage(page, { trashed: true })) toast("Moved to Trash with its child pages. You can restore it from Trash.");
  }
}

async function showTrash() {
  const info = await requirePageActions();
  const all = await api<Page[]>("/pages?includeTrashed=true");
  const entries = all.filter((page) => page.trashed && !page.dataSourceTrashed);
  const sources = (await api<DatabaseSourceSummary[]>("/data-sources?includeTrashed=true")).filter(source => source.trashed);
  const dialog = modal("Trash", `<p class="muted" data-i18n="Restore returns a page and its children to the vault. Delete moves their Markdown files and attachments that lose their last reference to the Windows Recycle Bin. Shared attachments are kept.">Restore returns a page and its children to the vault. Delete moves their Markdown files and attachments that lose their last reference to the Windows Recycle Bin. Shared attachments are kept.</p>${!info.capabilities?.systemRecycleBin ? `<p class="muted" data-i18n="System Recycle Bin requires an up-to-date Windows server.">System Recycle Bin requires an up-to-date Windows server.</p>` : ""}<div class="trash-list">${entries.length ? entries.map((page) => `<div><span>${e(page.title)}</span><div class="trash-row-actions"><button class="secondary-button" data-restore="${e(page.id)}">${icon("undo-2")}<span data-i18n="Restore">Restore</span></button><button class="secondary-button danger" data-recycle="${e(page.id)}" title="Move to system Recycle Bin" ${info.capabilities?.systemRecycleBin ? "" : "disabled"} data-i18n-title="Move to system Recycle Bin">${icon("trash-2")}<span data-i18n="Delete">Delete</span></button></div></div>`).join("") : `<p class="empty-small" data-i18n="Trash is empty.">Trash is empty.</p>`}</div>`);
  const list = dialog.querySelector(".trash-list")!;
  dialog.insertAdjacentHTML("beforeend", `<div class="dialog-actions trash-actions"><button type="button" class="secondary-button danger" data-empty-trash ${info.capabilities?.systemRecycleBin && (entries.length || sources.length) ? "" : "disabled"}>${icon("trash-2")}<span data-i18n="Empty Trash">Empty Trash</span></button></div>`);
  refreshIcons();
  if (sources.length) { list.querySelector(".empty-small")?.remove(); for (const source of sources) { const row = document.createElement("div"); row.innerHTML = `<span>${e(source.title)} <span data-i18n="· Data source ·">· Data source ·</span> ${source.recordCount} <span data-i18n="pages">pages</span></span><button class="secondary-button" data-restore-source="${e(source.id)}" data-i18n="Restore">Restore</button>`; list.append(row); } }
  dialog.addEventListener("click", (event) => {
    if (pageActionBusy) return;
    if ((event.target as Element).closest("[data-empty-trash]")) {
      const confirmation = modal("Empty Trash?", `<p data-i18n="Clear all pages, child pages and data sources from Trash? You will no longer be able to restore them from Notdown's Trash.">Clear all pages, child pages and data sources from Trash? You will no longer be able to restore them from Notdown's Trash.</p><p class="muted" data-i18n="Page files and attachments that lose their last reference will move to the Windows Recycle Bin. Shared attachments are kept.">Page files and attachments that lose their last reference will move to the Windows Recycle Bin. Shared attachments are kept.</p><div class="dialog-actions trash-actions"><button type="button" class="secondary-button" data-cancel-empty-trash data-i18n="Cancel">Cancel</button><button type="button" class="secondary-button danger" data-confirm-empty-trash data-i18n="Empty Trash">Empty Trash</button></div>`);
      confirmation.querySelector<HTMLButtonElement>("[data-cancel-empty-trash]")!.onclick = () => void showTrash().catch(report);
      const confirm = confirmation.querySelector<HTMLButtonElement>("[data-confirm-empty-trash]")!;
      confirm.onclick = () => {
        if (pageActionBusy) return;
        confirm.disabled = true; setUIText(confirm, "Emptying…");
        void recycleTrashPages(entries, all, sources, true).catch(report).finally(() => { confirm.disabled = false; setUIText(confirm, "Empty Trash"); });
      };
      return;
    }
    const sourceRestore = (event.target as Element).closest<HTMLButtonElement>("[data-restore-source]");
    if (sourceRestore) { const source = sources.find(source => source.id === sourceRestore.dataset.restoreSource); if (!source) return; sourceRestore.disabled = true; void api(`/data-sources/${source.id}/trash`, { method: "POST", body: JSON.stringify({ baseRevision: source.revision, databaseRevision: source.ownerRevision, trashed: false }) }).then(async () => { document.dispatchEvent(new Event("notdown-database-structure-changed")); await showTrash(); }).catch(report).finally(() => sourceRestore.disabled = false); return; }
    const recycle = (event.target as Element).closest<HTMLButtonElement>("[data-recycle]");
    if (recycle) {
      const target = entries.find((entry) => entry.id === recycle.dataset.recycle);
      if (!target || pageActionBusy) return;
      recycle.disabled = true;
      setUIText(recycle, "Deleting…");
      void recycleTrashPage(target, all).catch(report).finally(() => { recycle.disabled = false; setUIText(recycle, "Delete"); });
      return;
    }
    const restore = (event.target as Element).closest<HTMLButtonElement>("[data-restore]");
    const page = entries.find((entry) => entry.id === restore?.dataset.restore);
    if (!restore || !page) return;
    restore.disabled = true;
    void mutateSidebarPage(page, { trashed: false }).then(async (success) => {
      if (success) { toast("Page restored."); await showTrash(); }
    }).catch(report).finally(() => { restore.disabled = false; });
  });
}

async function recycleTrashPage(page: Page, all: Page[]) {
  return recycleTrashPages([page], all);
}

function trashSubtree(all: Page[], roots: Page[]): Map<string, string> {
  const selected = new Map(roots.map(page => [page.id, page.revision]));
  for (let changed = true; changed;) {
    changed = false;
    for (const item of all) if (item.parent && selected.has(item.parent) && !selected.has(item.id)) {
      selected.set(item.id, item.revision); changed = true;
    }
  }
  return selected;
}

async function refreshTrashWorkspace(selected: Set<string>) {
  pages = await refreshWorkspacePages();
  renderSidebar();
  if ((current && selected.has(current.id)) ||
      (databaseRoute?.id && !databases.some(database => database.id === databaseRoute!.id))) {
    destroyEditor(); current = null; dirty = false;
    await showLibrary();
  } else if (databaseRoute) {
    await loadDatabases(databaseRoute.id, () => true, databaseRoute.viewId);
  } else if (library) renderLibrary();
  await showTrash();
}

async function recycleTrashPages(targets: Page[], all: Page[], sources: DatabaseSourceSummary[] = [], empty = false) {
  if (pageActionBusy) return;
  pageActionBusy = true;
  app.inert = true;
  const dialog = document.querySelector<HTMLDialogElement>("#dialog");
  const preventClose = (event: Event) => event.preventDefault();
  if (dialog) { dialog.inert = true; dialog.setAttribute("aria-busy", "true"); dialog.addEventListener("cancel", preventClose); }
  const selected = new Set<string>(), recycled = new Set<string>(), assets = new Set<string>(), warnings = new Set<string>();
  const collect = (result: { recycled: string[]; deletedAssets?: string[]; warnings?: string[] }) => {
    result.recycled.forEach(id => recycled.add(id));
    result.deletedAssets?.forEach(path => assets.add(path));
    result.warnings?.forEach(warning => warnings.add(warning));
  };
  try {
    const info = await requirePageActions();
    if (!info.capabilities?.systemRecycleBin) throw new Error("System Recycle Bin requires an up-to-date Windows server.");
    if (!(await save())) return;
    const ownerRevisions = new Map<string, string>();
    for (const source of sources) {
      const subtree = trashSubtree(all, all.filter(page => page.dataSourceId === source.id));
      subtree.forEach((_, id) => selected.add(id));
      const result = await api<{ recycled: string[]; deletedAssets: string[]; warnings: string[]; databaseRevision: string }>(`/data-sources/${source.id}/recycle`, {
        method: "POST", body: JSON.stringify({ baseRevision: source.revision, databaseRevision: ownerRevisions.get(source.ownerDatabaseId) ?? source.ownerRevision, baseRevisions: Object.fromEntries(subtree) }),
      });
      ownerRevisions.set(source.ownerDatabaseId, result.databaseRevision);
      collect(result);
    }
    const targetIds = new Set(targets.map(page => page.id)), parents = new Map(all.map(page => [page.id, page.parent]));
    const roots = targets.filter(page => {
      const seen = new Set([page.id]);
      for (let parent = page.parent; parent && !seen.has(parent); parent = parents.get(parent) ?? null) {
        if (targetIds.has(parent)) return false;
        seen.add(parent);
      }
      return true;
    });
    for (const page of roots) {
      if (recycled.has(page.id)) continue;
      const subtree = trashSubtree(all, [page]);
      subtree.forEach((_, id) => selected.add(id));
      collect(await api(`/pages/${page.id}/recycle`, { method: "POST", body: JSON.stringify({ baseRevision: page.revision, baseRevisions: Object.fromEntries(subtree) }) }));
    }
    await refreshTrashWorkspace(selected);
    toast(`${empty ? "Trash emptied. " : ""}Moved ${recycled.size === 1 ? "page" : `${recycled.size} pages`} to the Windows Recycle Bin.${sources.length ? ` Cleared ${sources.length} data source(s).` : ""}${assets.size ? ` Removed ${assets.size} unreferenced attachment(s).` : ""}${warnings.size ? " " + [...warnings].join(" ") : ""}`);
  } catch (error) {
    await refreshTrashWorkspace(selected);
    throw new Error(`${empty ? "Empty Trash stopped. Completed files are in the Windows Recycle Bin; remaining items are shown in Trash. " : ""}${error instanceof Error ? error.message : String(error)}`);
  } finally {
    if (dialog) { dialog.inert = false; dialog.removeAttribute("aria-busy"); dialog.removeEventListener("cancel", preventClose); }
    app.inert = false;
    pageActionBusy = false;
  }
}

function sidebarContextMenu(target: Element, x?: number, y?: number) {
  const row = target.closest<HTMLElement>("[data-page-row], .child-card[data-open]");
  if (!row || pageActionBusy) return;
  captureEditor();
  const id = row.dataset.pageRow ?? row.dataset.open;
  const page = current?.id === id ? current : pages.find((item) => item.id === id);
  if (!page) return;
  const anchor = row.querySelector<HTMLElement>("[data-page-menu]") ?? row;
  const rect = anchor.getBoundingClientRect();
  showPageContextMenu(structuredClone(page), x ?? rect.right, y ?? rect.bottom, anchor, (action) => void handlePageAction(structuredClone(page), action).catch(report));
}

document.addEventListener("contextmenu", (event) => {
  if (!(event.target as Element).closest("[data-page-row], .child-card[data-open]")) return;
  event.preventDefault();
  sidebarContextMenu(event.target as Element, event.clientX, event.clientY);
});
document.addEventListener("keydown", (event) => {
  if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) && (event.target as Element).closest("[data-page-row], .child-card[data-open]")) {
    event.preventDefault();
    sidebarContextMenu(event.target as Element);
  }
});

function showProperties() {
  if (!current) return;
  captureEditor();
  const dialog = modal(
    "Page properties",
    `<p class="muted" data-i18n="Properties are stored in vault metadata.json. YAML and Pandoc title blocks in the document override these defaults. Edit document overrides in source or Metadata details.">Properties are stored in vault metadata.json. YAML and Pandoc title blocks in the document override these defaults. Edit document overrides in source or Metadata details.</p><form id="properties-form"><label><span data-i18n="Properties (JSON object)">Properties (JSON object)</span><textarea name="properties" class="code-input" rows="10" spellcheck="false">${e(JSON.stringify(current.properties, null, 2))}</textarea></label><p class="muted">Example: {"status": "In progress", "tags": ["Design", "Knowledge management"]}</p><div class="dialog-actions"><button type="submit" class="primary-button" data-i18n="Save properties">Save properties</button></div></form>`,
  );
  const initialCover = typeof current.properties.cover === "string" ? current.properties.cover : "";
  const coverRow = document.createElement("label"), coverInput = document.createElement("input"); setUIText(coverRow, "Cover image URL");
  coverInput.name = "cover"; setUIAttribute(coverInput, "aria-label", "Cover image URL"); coverInput.value = initialCover; coverRow.append(coverInput); dialog.querySelector("form")!.prepend(coverRow);
  dialog.querySelector("form")!.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      const value = JSON.parse(
        String(new FormData(event.target as HTMLFormElement).get("properties")),
      );
      if (!value || Array.isArray(value) || typeof value !== "object")
        throw new Error("Properties must be a JSON object.");
      if (coverInput.value !== initialCover) {
        if (coverInput.value) value.cover = coverInput.value; else delete value.cover;
      }
      current!.properties = value;
      markDirty();
      closeModal();
      renderDocument();
    } catch (error) {
      report(error);
    }
  });
}
function showPageIcon(anchor: HTMLElement) {
  if (!current) return;
  captureEditor();
  const page = current;
  coverPickerCleanup?.();
  coverPickerCleanup = undefined;
  pageIconCleanup?.();
  pageIconCleanup = openCalloutIconPicker(anchor, value => {
    pageIconCleanup = undefined;
    if (current !== page) return;
    captureEditor();
    current.icon = value;
    markDirty();
    pages = pages.map(p => p.id === current!.id ? { ...current! } : p);
    renderPageDecoration();
    renderSidebar();
    refreshBreadcrumbs();
    refreshIcons();
    document.querySelector<HTMLButtonElement>('[data-action="page-icon"]')?.focus();
  }, "Page icon", { lucide: true, current: page.icon });
}
function showPageCover(anchor: HTMLElement) {
  if (!current) return;
  captureEditor();
  const page = current;
  const cover = typeof page.properties.cover === "string" ? page.properties.cover : "";
  const apply = (value: string) => {
    if (current !== page) return;
    captureEditor();
    if (value) page.properties.cover = value;
    else delete page.properties.cover;
    if (value !== cover) delete page.properties.coverPosition;
    markDirty();
    renderPageDecoration();
  };
  coverPickerCleanup?.();
  coverPickerCleanup = openPageCoverPicker(anchor, {
    cover,
    onSelect: value => { coverPickerCleanup = undefined; apply(value); },
    onRemove: () => { coverPickerCleanup = undefined; apply(""); },
    onUpload: async file => {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = () => resolve(String(reader.result).split(",")[1]);
        reader.readAsDataURL(file);
      });
      const uploaded = await api<{ path: string }>("/assets", {
        method: "POST",
        body: JSON.stringify({ name: file.name, contentType: file.type, data }),
      });
      if (current !== page) { toast("Image uploaded. Return to the original page to use it."); return; }
      coverPickerCleanup = undefined;
      apply(uploaded.path);
    },
    onError: report,
  });
}

function startCoverReposition() {
  if (!current) return;
  const page = current;
  const region = document.querySelector<HTMLElement>("#page-cover-region");
  const image = region?.querySelector<HTMLImageElement>(".page-cover");
  const toolbar = region?.querySelector<HTMLElement>(".page-cover-toolbar");
  if (!region || !image || !toolbar) return;
  coverPickerCleanup?.();
  coverPickerCleanup = undefined;
  coverRepositionCleanup?.();
  const raw = page.properties.coverPosition;
  let candidate = typeof raw === "number" && Number.isFinite(raw) ? Math.max(0, Math.min(100, raw)) : 50;
  const preview = () => { image.style.objectPosition = `50% ${candidate}%`; };
  const pointerDown = (event: PointerEvent) => {
    if (event.target !== image || !image.naturalWidth || !image.naturalHeight) return;
    event.preventDefault();
    const scale = Math.max(region.clientWidth / image.naturalWidth, region.clientHeight / image.naturalHeight);
    const overflow = image.naturalHeight * scale - region.clientHeight;
    if (overflow <= 0) return;
    const startY = event.clientY, startPosition = candidate;
    image.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      candidate = Math.max(0, Math.min(100, startPosition - (moveEvent.clientY - startY) * 100 / overflow));
      preview();
    };
    const stop = () => {
      image.removeEventListener("pointermove", move);
      image.removeEventListener("pointerup", stop);
      image.removeEventListener("pointercancel", stop);
    };
    image.addEventListener("pointermove", move);
    image.addEventListener("pointerup", stop);
    image.addEventListener("pointercancel", stop);
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    candidate = Math.max(0, Math.min(100, candidate + (event.key === "ArrowUp" ? 5 : -5)));
    preview();
  };
  const click = (event: MouseEvent) => {
    const target = event.target as Element;
    if (target.closest("[data-cover-position-save]")) {
      if (current === page) {
        captureEditor();
        page.properties.coverPosition = Math.round(candidate);
        markDirty();
      }
      renderPageDecoration();
    } else if (target.closest("[data-cover-position-cancel]")) renderPageDecoration();
  };
  coverRepositionCleanup = () => {
    region.removeEventListener("pointerdown", pointerDown);
    region.removeEventListener("keydown", keydown);
    toolbar.removeEventListener("click", click);
    region.classList.remove("is-repositioning");
    region.removeAttribute("tabindex");
    region.removeAttribute("aria-label");
  };
  region.classList.add("is-repositioning");
  region.tabIndex = 0;
  setUIAttribute(region, "aria-label", "Reposition cover with drag or arrow keys");
  toolbar.innerHTML = `<button type="button" data-cover-position-save data-i18n="Save position">Save position</button><button type="button" data-cover-position-cancel data-i18n="Cancel">Cancel</button>`;
  region.addEventListener("pointerdown", pointerDown);
  region.addEventListener("keydown", keydown);
  toolbar.addEventListener("click", click);
  region.focus();
}
function showSettings() {
  const settingsDialog = modal(
    "Workspace settings",
    `<div class="settings-section" data-settings-category="workspace"><h3 data-i18n="Vault storage">Vault storage</h3><p data-i18n="Content is saved in local Markdown files. Shared page metadata is saved in metadata.json in the same vault.">Content is saved in local Markdown files. Shared page metadata is saved in metadata.json in the same vault.</p><code class="vault-path">${e(vaultPath)}</code></div><div class="settings-section" data-settings-category="appearance"><h3 data-i18n="Reading experience">Reading experience</h3><label class="switch-row"><span data-i18n="Color headings by level">Color headings by level</span><input type="checkbox" id="color-headings" ${localStorage.getItem("notdown-color") === "on" ? "checked" : ""} /></label><label class="switch-row"><span data-i18n="Pin table of contents (hover to expand when off)">Pin table of contents (hover to expand when off)</span><input type="checkbox" id="pin-toc" ${localStorage.getItem("notdown-toc") === "pinned" ? "checked" : ""} /></label></div><div class="settings-section" data-settings-category="advanced"><h3 data-i18n="About Notdown">About Notdown</h3><p data-i18n="Local revision checks and conflict copies protect your edits. Configure Cloud sync in Sync &amp; history to connect your devices while the app is open.">Local revision checks and conflict copies protect your edits. Configure Cloud sync in Sync &amp; history to connect your devices while the app is open.</p><p data-i18n="MyBase supports metadata export. Queries and two-way property sync are not yet implemented.">MyBase supports metadata export. Queries and two-way property sync are not yet implemented.</p></div><div class="dialog-actions"><button class="secondary-button" data-action="mybase-export" data-i18n="Export page metadata for MyBase">Export page metadata for MyBase</button><button class="primary-button" data-action="close-dialog" data-i18n="Done">Done</button></div>`,
  );
  settingsDialog.classList.add("workspace-settings-dialog");
  setUIAttribute(settingsDialog, "aria-label", "Workspace settings");
  const settingsBody = document.createElement("div"); settingsBody.className = "settings-body";
  for (const child of Array.from(settingsDialog.children).slice(1)) settingsBody.append(child);
  settingsDialog.append(settingsBody);
  settingsDialog.addEventListener("cancel", event => { event.preventDefault(); closeModal(); });
  const outside = (event: MouseEvent) => {
    const bounds = settingsDialog.getBoundingClientRect();
    return event.target === settingsDialog && (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom);
  };
  let pressedOutside = false;
  settingsDialog.addEventListener("pointerdown", event => { pressedOutside = outside(event); });
  settingsDialog.addEventListener("click", event => { if (pressedOutside && outside(event)) closeModal(); pressedOutside = false; });
  const vaultButton = document.createElement("button"); vaultButton.type = "button"; vaultButton.className = "secondary-button"; vaultButton.dataset.action = "vaults"; setUIText(vaultButton, "Manage knowledge bases");
  settingsDialog.querySelector(".vault-path")?.after(vaultButton);
  const typingSection = document.createElement("div");
  typingSection.className = "settings-section";
  typingSection.dataset.settingsCategory = "editing";
  const typingHeading = document.createElement("h3");
  setUIText(typingHeading, "Editing");
  const codeRow = document.createElement("label");
  codeRow.className = "switch-row";
  setUIText(codeRow, "Code block input");
  const codeSelect = document.createElement("select");
  setUIAttribute(codeSelect, "aria-label", "Code block input");
  for (const [value, label] of [["notion", "Notion"], ["markdown", "Markdown"]]) {
    const option = document.createElement("option");
    option.value = value; setUIText(option, label); codeSelect.append(option);
  }
  codeSelect.value = codeInputMode();
  const codeHint = document.createElement("p");
  const describeCodeInput = () => {
    setUIText(codeHint, codeSelect.value === "notion"
      ? "Type three backticks to enter a code block immediately."
      : "Type three backticks, optionally enter a language with suggestions, then press Enter. Three backticks followed by a space also creates a code block.");
  };
  codeSelect.addEventListener("change", () => {
    setCodeInputMode(codeSelect.value as CodeInputMode); describeCodeInput();
  });
  describeCodeInput(); codeRow.append(codeSelect);
  const languageHint = document.createElement("p");
  setUIText(languageHint, "New code blocks reuse your last selected language unless you specify another one. Your input preference is saved on this device.");
  typingSection.append(typingHeading, codeRow, codeHint, languageHint);
  settingsDialog.querySelectorAll(".settings-section")[2]?.before(typingSection);
  const emojiRow = document.createElement("label");
  emojiRow.className = "switch-row";
  setUIText(emojiRow, "Emoji style");
  const emojiSelect = document.createElement("select");
  setUIAttribute(emojiSelect, "aria-label", "Emoji style");
  for (const { value, label } of emojiStyleOptions) {
    const option = document.createElement("option");
    option.value = value;
    setUIText(option, label);
    emojiSelect.append(option);
  }
  emojiSelect.value = emojiStyle();
  emojiSelect.addEventListener("change", () => setEmojiStyle(emojiSelect.value as EmojiStyle));
  emojiRow.append(emojiSelect);
  settingsDialog.querySelectorAll(".settings-section")[1]?.append(emojiRow);
  const listRow = document.createElement("label");
  listRow.className = "switch-row";
  setUIText(listRow, "Numbered list display");
  const listSelect = document.createElement("select");
  setUIAttribute(listSelect, "aria-label", "Numbered list display");
  for (const [value, label] of [["markdown", "Markdown · 1 → 1 → 1"], ["notion", "Notion · 1 → a → i → 1"]]) {
    const option = document.createElement("option");
    option.value = value; setUIText(option, label); listSelect.append(option);
  }
  listSelect.value = numberedListDisplay();
  listSelect.addEventListener("change", () => setNumberedListDisplay(listSelect.value as NumberedListDisplay));
  listRow.append(listSelect);
  const listHint = document.createElement("p");
  setUIText(listHint, "Changes nested numbering for lists starting with numbers. Explicit letter and Roman numeral styles are preserved. Display only; Markdown source stays unchanged. Saved on this device.");
  settingsDialog.querySelectorAll(".settings-section")[1]?.append(listRow, listHint);
  const groups = mountSettingsLayout(settingsDialog, settingsBody);
  mountLanguageSettings(groups.workspace);
  void mountAgentSettings(groups.connections);
  void mountRuntimeSettings(groups.advanced);
  void mountServiceSettings(groups.connections);
  void mountSyncSettings(groups.sync, { beforeSync: save, readStatus: pageStatus.readStatus, syncActivity: pageStatus.syncActivity }, {
    vaultName: vaultPath.split(/[\\/]/).filter(Boolean).pop(),
  });
  void mountHistorySettings(groups.sync, save);
  void mountChildPageSettings(groups.editing, {
    beforeChange: save,
    busy: value => { pageActionBusy = value; document.querySelector<HTMLElement>("#main")!.inert = value; },
    afterChange: async () => {
      pages = await refreshWorkspacePages();
      const fresh = pages.find(page => page.id === current?.id);
      if (fresh && current) {
        Object.assign(current, fresh);
        if (workspace) workspace.applySavedSource(fresh.body);
        else { destroyEditor(); renderDocument(); }
      }
      renderSidebar(); renderRelations();
    },
  });
  mountSidebarPreferences(groups.appearance);
  mountMarkdownControlPreferences(groups.editing);
  groups.advanced.append(groups.appearance.querySelector(".experimental-preferences")!);
  groups.advanced.append(groups.advanced.querySelector('[data-settings-category="advanced"]')!);
  groups.workspace.append(groups.connections.querySelector(".reminder-settings")!);
  refreshIcons();
}
function showConflict() {
  if (!conflict) return;
  status("Conflict · Both versions preserved", "error");
  const disk = conflict.current as Page,
    proposed = conflict.proposed as Page;
  const draft = current?.id === proposed?.id ? current : proposed;
  const diskBody = disk?.body ?? "";
  const proposedBody = proposed?.body ?? draft?.body ?? "";
  const dialog = modal(
    "Two versions detected; both have been preserved",
    `<p class="muted" data-i18n="Review the changed lines below. Unchanged sections are folded. Both original versions are preserved.">Review the changed lines below. Unchanged sections are folded. Both original versions are preserved.</p><section class="conflict-section"><h3 data-i18n="Disk → Your edits">Disk → Your edits</h3><div class="conflict-legend"><span class="diff-count-removed" data-i18n="− Version on disk">− Version on disk</span><span class="diff-count-added" data-i18n="+ Your edits">+ Your edits</span></div><div class="conflict-diff" data-conflict-diff aria-label="Conflict differences" data-i18n-aria-label="Conflict differences"></div></section><section class="conflict-section"><h3 data-i18n="Merged result">Merged result</h3><p class="muted" data-i18n="Changes that will be saved, compared with the version on disk.">Changes that will be saved, compared with the version on disk.</p><div class="conflict-diff" data-merged-diff aria-label="Merged differences" data-i18n-aria-label="Merged differences"></div><details class="conflict-source"><summary data-i18n="Edit merged content">Edit merged content</summary><label for="merged-body" data-i18n="Full Markdown source">Full Markdown source</label><textarea id="merged-body" rows="8" class="code-input">${e(draft?.body ?? proposedBody)}</textarea></details></section><p class="muted" data-i18n="Your edited title and properties will be used. The complete disk metadata remains in history. Further file changes will preserve another conflict.">Your edited title and properties will be used. The complete disk metadata remains in history. Further file changes will preserve another conflict.</p><div class="dialog-actions"><button class="secondary-button" data-action="close-dialog" data-i18n="Resolve later">Resolve later</button><button class="primary-button" data-action="resolve-conflict" data-i18n="Save merged version">Save merged version</button></div>`,
    true,
  );
  mountConflictDiff(dialog, diskBody, proposedBody);
}
async function resolveConflict() {
  const body =
    document.querySelector<HTMLTextAreaElement>("#merged-body")!.value;
  const draft =
    current?.id === conflict.proposed?.id ? current : conflict.proposed;
  try {
    const schemaRevision = draft.dataSourceId ? (await api<DatabaseDataSource>(`/data-sources/${encodeURIComponent(draft.dataSourceId)}`)).revision : undefined;
    const saved = await api<Page>(`/conflicts/${conflict.conflictId}/resolve`, {
      method: "POST",
      body: JSON.stringify({
        baseRevision: conflict.current.revision,
        ...(schemaRevision ? { schemaRevision } : {}),
        body,
        bodyFormat: draft.bodyFormat || "markdown",
        syntax: draft.syntax ?? null,
        title: draft.title,
        parent: draft.parent,
        properties: draft.properties,
        icon: draft.icon,
        fullWidth: draft.fullWidth,
        favorite: draft.favorite,
        trashed: draft.trashed,
        sidebarOrder: draft.sidebarOrder,
      }),
    });
    const oldId = current?.id;
    destroyEditor();
    current = saved;
    dirty = false;
    conflict = null;
    if (oldId) removeDraft(oldId);
    pages = await refreshWorkspacePages();
    closeModal();
    if (pages.some((page) => page.id === saved.id)) renderDocument();
    else { current = null; await showLibrary(); }
    renderSidebar();
    toast("Merged version saved to Markdown.");
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      conflict = error.data;
      if (current && current.id === conflict.proposed?.id) {
        current.body = body;
        persistDraft(current);
      }
      showConflict();
    } else report(error);
  }
}
async function showConflicts() {
  if (conflict) {
    showConflict();
    return;
  }
  const entries = await api<any[]>("/conflicts");
  const dialog = modal(
    "Conflicts and versions",
    `<p class="muted" data-i18n="Every save checks the source file revision. Conflicting edits are preserved as separate Markdown files without overwriting the disk content.">Every save checks the source file revision. Conflicting edits are preserved as separate Markdown files without overwriting the disk content.</p><div class="conflict-list">${entries.length ? entries.map((entry, i) => `<div><strong>${e(entry.proposed?.title || entry.title || entry.pageId || entry.id || entry.conflictId)}</strong><p>${e(entry.resolved ? "Merged" : "Both versions are preserved. Open them to merge manually.")}</p>${entry.resolved ? "" : `<button class="secondary-button" data-conflict-entry="${i}" data-i18n="Review and merge">Review and merge</button>`}</div>`).join("") : `<div class="empty-state">${icon("git-branch")}<h3 data-i18n="No conflicts">No conflicts</h3><p data-i18n="Your notes are safely saved.">Your notes are safely saved.</p></div>`}</div>`,
  );
  dialog
    .querySelectorAll<HTMLButtonElement>("[data-conflict-entry]")
    .forEach((el) =>
      el.addEventListener(
        "click",
        () =>
          void (async () => {
            if (!(await save())) return;
            const entry = entries[Number(el.dataset.conflictEntry)];
            await openPage(entry.pageId || entry.proposed.id, true);
            if (current?.id !== (entry.pageId || entry.proposed.id)) return;
            const fresh = await api<Page>(
              `/pages/${entry.pageId || entry.proposed.id}`,
            );
            captureEditor();
            const recovered =
              dirty && current?.id === entry.proposed.id
                ? structuredClone(current)
                : null;
            destroyEditor();
            conflict = {
              ...entry,
              conflictId: entry.conflictId || entry.id,
              current: fresh,
            };
            current = recovered || {
              ...entry.proposed,
              revision: fresh.revision,
            };
            dirty = true;
            persistDraft(current!);
            renderDocument();
            showConflict();
          })().catch(report),
      ),
    );
}
function showSearch() {
  captureEditor();
  const dialog = modal(
    "Search vault",
    `<label class="dialog-search">${icon("search")}<input id="search-input" aria-label="Search vault" role="combobox" aria-expanded="true" aria-controls="search-results" placeholder="Search pages or content…" autocomplete="off" autofocus  data-i18n-placeholder="Search pages or content…" data-i18n-aria-label="Search vault"/><kbd>Esc</kbd></label><div class="search-section-label" data-i18n="Recently visited">Recently visited</div><div id="search-results" role="listbox" aria-label="Search results" data-i18n-aria-label="Search results"></div><div class="search-hints"><span data-i18n="↑ ↓ Select">↑ ↓ Select</span><span data-i18n="Enter Open">Enter Open</span><span data-i18n="Esc Close">Esc Close</span></div>`,
  );
  dialog.classList.add("search-dialog");
  const input = dialog.querySelector<HTMLInputElement>("#search-input")!;
  const results = dialog.querySelector<HTMLElement>("#search-results")!;
  let selected = 0;
  let matches: Page[] = [];
  const highlight = (value: string, query: string) => {
    const term = query.replace(/^"|"$/g, "").trim();
    const position = value
      .toLocaleLowerCase()
      .indexOf(term.toLocaleLowerCase());
    if (!term || position < 0) return e(value);
    return `${e(value.slice(0, position))}<mark>${e(value.slice(position, position + term.length))}</mark>${e(value.slice(position + term.length))}`;
  };
  const selection = () => {
    results
      .querySelectorAll<HTMLElement>("[role=option]")
      .forEach((row, index) => {
        row.classList.toggle("selected", index === selected);
        row.setAttribute("aria-selected", String(index === selected));
      });
    input.setAttribute(
      "aria-activedescendant",
      matches[selected] ? `result-${matches[selected].id}` : "",
    );
  };
  const render = (q: string) => {
    const searchable = pages.map((page) =>
      current?.id === page.id ? current : page,
    );
    matches = searchPages(searchable, q, recentPages()).slice(0, 40);
    selected = 0;
    dialog.querySelector(".search-section-label")!.textContent = q.trim()
      ? `${matches.length} results`
      : "Recently visited";
    results.innerHTML =
      matches
        .map((p, index) => {
          const parent = pages.find((parent) => parent.id === p.parent);
          const plain = p.body.replace(/[#*`]/g, "").replace(/\s+/g, " ");
          const at = plain
            .toLocaleLowerCase()
            .indexOf(q.replace(/^"|"$/g, "").toLocaleLowerCase());
          const snippet = q.trim()
            ? plain.slice(Math.max(0, at - 25), Math.max(0, at - 25) + 100)
            : "";
          return `<button id="result-${e(p.id)}" role="option" data-open="${e(p.id)}" data-result-index="${index}" class="search-result">${pageIcon(p)}<span><strong>${highlight(p.title, q)}</strong><small class="search-result-path">${e(parent?.title || "Private pages")}</small>${snippet ? `<small>${highlight(snippet, q)}</small>` : ""}</span>${icon("corner-down-left")}</button>`;
        })
        .join("") || `<div class="search-empty" data-i18n="No matching pages found">No matching pages found</div>`;
    selection();
    refreshIcons();
  };
  input.addEventListener("input", () => render(input.value));
  results.addEventListener("pointermove", (event) => {
    const row = (event.target as Element).closest<HTMLElement>(
      "[data-result-index]",
    );
    if (row) {
      selected = Number(row.dataset.resultIndex);
      selection();
    }
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      selected =
        (selected + (event.key === "ArrowDown" ? 1 : -1) + matches.length) %
        Math.max(1, matches.length);
      selection();
      results
        .querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && matches[selected]) {
      event.preventDefault();
      const id = matches[selected].id;
      closeModal();
      void openPage(id).catch(report);
    }
  });
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    closeModal();
  });
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) closeModal();
  });
  render("");
  input.focus();
}
function insertMarkdown(text: string) {
  closeModal();
  if (workspace) {
    workspace.insert(text);
    sourceSelection = null;
    return;
  }
  if (view === "document" && editor) {
    editor.insertValue(text);
    current!.body = editor.getValue();
    current!.bodyFormat = editor.getBodyFormat();
  } else if (view === "source") {
    const el = document.querySelector<HTMLTextAreaElement>("#source-editor")!;
    el.setRangeText(
      text,
      sourceSelection?.start ?? el.selectionStart,
      sourceSelection?.end ?? el.selectionEnd,
      "end",
    );
    current!.body = el.value;
    el.focus();
  } else {
    current!.body += `\n\n${text}`;
    renderDocument();
  }
  sourceSelection = null;
  markDirty();
}
async function showAttachments(pageOnly = false) {
  captureEditor();
  workspace?.capture();
  editor?.captureSelection();
  const owner = !library && !databaseWorkspace ? current : null;
  const ownerEditor = editor, ownerWorkspace = workspace;
  const config = workspace?.session.snapshot.config || current?.syntax || defaultSyntax(current?.bodyFormat);
  const originalConfig = JSON.stringify(config);
  closeModal();
  if (!(await save())) return;
  openAssetLibrary({
    pageId: owner?.id, pageTitle: owner?.title, pageOnly: pageOnly && !!owner,
    canInsert: owner ? kind => commandEnabled(config, kind) : undefined,
    onInsert: owner ? (asset, kind) => {
      if (current?.id !== owner.id || editor !== ownerEditor || workspace !== ownerWorkspace || library ||
          JSON.stringify(workspace?.session.snapshot.config || current.syntax || defaultSyntax(current.bodyFormat)) !== originalConfig) {
        toast("The page changed. Reopen Attachments to choose where to insert the file."); return false;
      }
      const destination = asset.path.split("/").map(encodeURIComponent).join("/");
      insertMarkdown(mediaInsertMarkdown(kind, asset.name, destination, config));
      return true;
    } : undefined,
    onOpenPage: async reference => { try { await openPage(reference.pageId); } catch (error) { report(error); } },
  });
}
function showInsert() {
  if (!current || library) return;
  const initialQuery = editor?.getSlashQuery();
  const inline = initialQuery !== undefined && initialQuery !== null;
  const source = workspace
    ? null
    : document.querySelector<HTMLTextAreaElement>("#source-editor");
  sourceSelection = source
    ? { start: source.selectionStart, end: source.selectionEnd }
    : null;
  const selection = window.getSelection();
  const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  const caret = range?.getBoundingClientRect();
  const fallback = (
    document.activeElement?.closest(".pm-document") ||
    source ||
    document.querySelector("#editor")
  )?.getBoundingClientRect();
  const anchor = caret?.height ? caret : fallback;
  editor?.captureSelection();
  const items = insertMenuItems(workspace?.session.snapshot.config, workspace?.activePane !== "source" && editor?.inFootnote());
  let dialog: HTMLElement;
  if (inline) {
    slashCleanup?.();
    document.querySelector("#dialog")?.remove();
    dialog = document.createElement("div");
    dialog.id = "dialog";
    dialog.className = "inline-slash";
    dialog.setAttribute("role", "dialog");
    setUIAttribute(dialog, "aria-label", "Choose block type");
    dialog.innerHTML =
      `<div class="dialog-heading"><h2 data-i18n="Insert content">Insert content</h2></div><div class="insert-grid" role="listbox" aria-label="Block types" data-i18n-aria-label="Block types"></div><div class="insert-footer"><button type="button" class="insert-close"><span data-i18n="Close menu">Close menu</span><kbd>esc</kbd></button></div>`;
    document.body.append(dialog);
  } else {
    dialog = modal(
      "Insert content",
      `<label class="insert-search">${icon("search")}<input aria-label="Search block types" placeholder="Search block types…"  data-i18n-placeholder="Search block types…" data-i18n-aria-label="Search block types"/></label><div class="insert-grid" role="listbox" aria-label="Block types" data-i18n-aria-label="Block types"></div>`,
    );
  }
  dialog.classList.add("insert-dialog");
  const left = Math.max(
    12,
    Math.min(anchor?.left ?? 300, window.innerWidth - 336),
  );
  const top = Math.max(
    12,
    Math.min((anchor?.bottom ?? 160) + 5, window.innerHeight - 380),
  );
  dialog.style.left = `${left}px`;
  dialog.style.top = `${top}px`;
  let selected = 0;
  let filtered = items;
  const input = dialog.querySelector<HTMLInputElement>("input");
  const list = dialog.querySelector<HTMLElement>(".insert-grid")!;
  const positionInline = () => {
    if (!inline || !dialog.isConnected) return;
    const rect = editor?.getSlashAnchor();
    if (!rect) return;
    const viewport = window.visualViewport;
    const edge = 12;
    const gap = 8;
    const viewportTop = viewport?.offsetTop ?? 0;
    const viewportLeft = viewport?.offsetLeft ?? 0;
    const viewportBottom = viewportTop + (viewport?.height ?? window.innerHeight);
    const viewportRight = viewportLeft + (viewport?.width ?? window.innerWidth);
    const below = Math.max(0, viewportBottom - edge - rect.bottom - gap);
    const above = Math.max(0, rect.top - gap - viewportTop - edge);
    const desired = Math.min(380, list.scrollHeight + 78);
    const opensBelow = below >= Math.min(240, desired) || below >= above;
    const available = opensBelow ? below : above;
    dialog.style.maxHeight = `${Math.min(380, available)}px`;
    dialog.style.maxWidth = `${Math.max(0, viewportRight - viewportLeft - edge * 2)}px`;
    const size = dialog.getBoundingClientRect();
    dialog.style.left = `${Math.max(viewportLeft + edge, Math.min(rect.left, viewportRight - edge - size.width))}px`;
    dialog.style.top = `${opensBelow ? rect.bottom + gap : rect.top - gap - size.height}px`;
    dialog.dataset.placement = opensBelow ? "below" : "above";
  };
  dialog.querySelector(".insert-close")?.addEventListener("click", () => closeModal());
  const paint = () => {
    let previousGroup = "";
    list.innerHTML = filtered.map(([id, i, title, desc, , group], index) => {
      const heading = group !== previousGroup ? '<div class="insert-group-heading" role="presentation">' + e(t(group)) + '</div>' : "";
      previousGroup = group;
      return heading + `<button id="insert-option-${id}" role="option" aria-selected="${index === selected}" data-insert="${id}" title="${e(t(desc))}" class="${index === selected ? "selected" : ""}">${icon(i)}<span><strong>${e(t(title))}</strong><small>${e(t(desc))}</small></span></button>`;
    }).join("") || `<p class="muted" data-i18n="No matching blocks">No matching blocks</p>`;
    refreshIcons();
    (input || dialog).setAttribute(
      "aria-activedescendant",
      filtered[selected] ? `insert-option-${filtered[selected][0]}` : "",
    );
    positionInline();
  };
  input?.setAttribute("role", "combobox");
  input?.setAttribute("aria-expanded", "true");
  const filter = (text: string) => {
    const query = text
      .replace(/^[/、]/, "")
      .toLowerCase()
      .trim();
    filtered = items.filter((item) =>
      [...item, t(item[2]), t(item[3]), t(item[5])].join(" ").toLowerCase().includes(query),
    );
    selected = 0;
    if (inline) setUIText(dialog.querySelector("h2")!, query ? "Filtered results" : "Insert content");
    paint();
    list.scrollTop = 0;
  };
  input?.addEventListener("input", () => filter(input.value));
  const keydown = (event: KeyboardEvent) => {
    if (event.isComposing || editor?.isComposing()) return;
    if (inline && event.key === "Enter" && event.shiftKey) {
      closeModal();
      return;
    }
    if (inline && editor?.getSlashQuery() == null) {
      closeModal();
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      event.stopImmediatePropagation();
      selected =
        (selected + (event.key === "ArrowDown" ? 1 : -1) + filtered.length) %
        Math.max(filtered.length, 1);
      paint();
      list
        .querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    } else if (event.key === "Enter" && filtered[selected]) {
      event.preventDefault();
      event.stopImmediatePropagation();
      void handleInsert(filtered[selected][0]).catch(report);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopImmediatePropagation();
      closeModal();
      if (!inline) {
        editor?.focus();
        source?.focus();
      }
    } else if (
      inline &&
      ["Enter", "Tab", "ArrowLeft", "ArrowRight", "Home", "End"].includes(
        event.key,
      )
    ) {
      closeModal();
    }
  };
  if (inline) {
    const controller = new AbortController();
    const signal = controller.signal;
    let positionFrame = 0;
    const schedulePosition = () => {
      cancelAnimationFrame(positionFrame);
      positionFrame = requestAnimationFrame(positionInline);
    };
    slashCleanup = () => {
      controller.abort();
      cancelAnimationFrame(positionFrame);
    };
    document.addEventListener("keydown", keydown, { signal, capture: true });
    const updateQuery = (event: Event) => {
      if (!(event.target as Element).closest("#editor")) return;
      queueMicrotask(() => {
        if (signal.aborted || editor?.isComposing()) return;
        const query = editor?.getSlashQuery();
        if (query == null) closeModal();
        else {
          filter(query);
          schedulePosition();
        }
      });
    };
    document.addEventListener("input", updateQuery, { signal });
    document.addEventListener("compositionend", updateQuery, { signal });
    document.addEventListener("editor-slash-update", updateQuery, { signal });
    document.addEventListener(
      "selectionchange",
      () => {
        if (!editor?.isComposing() && editor?.getSlashQuery() == null)
          closeModal();
        else schedulePosition();
      },
      { signal },
    );
    document.addEventListener(
      "pointerdown",
      (event) => {
        if (dialog.contains(event.target as Node)) event.preventDefault();
        else closeModal();
      },
      { signal },
    );
    document.addEventListener("scroll", (event) => {
      if (!dialog.contains(event.target as Node)) schedulePosition();
    }, { signal, capture: true });
    window.addEventListener("resize", schedulePosition, { signal });
    window.visualViewport?.addEventListener("resize", schedulePosition, { signal });
    window.visualViewport?.addEventListener("scroll", schedulePosition, { signal });
    filter(initialQuery!);
    schedulePosition();
  } else {
    dialog.addEventListener("keydown", keydown);
    paint();
    input?.focus();
  }
}
// Syntax that requires a value asks for real content instead of inserting a sample.
function insertFootnoteInput() {
  captureEditor(); workspace?.capture();
  const owner = current, ownerWorkspace = workspace, ownerEditor = editor;
  if (!owner || !ownerEditor) return;
  const originalBody = owner.body;
  const choices = footnoteChoices(workspace?.session.snapshot.doc ?? ownerEditor.getDocument());
  const dialog = modal("Insert footnote", `<form><label><span data-i18n="Footnote">Footnote</span><select name="footnote" aria-label="Footnote" data-i18n-aria-label="Footnote"><option value="" data-i18n="New footnote">New footnote</option>${choices.map(note => `<option value="${e(note.label)}">${e(note.label)} — ${e(note.text)}</option>`).join("")}</select></label><label data-footnote-text><span data-i18n="Footnote text">Footnote text</span><textarea name="text" aria-label="Footnote text" data-i18n-aria-label="Footnote text" required></textarea></label><output role="status"></output><div class="dialog-actions"><button type="button" data-cancel data-i18n="Cancel">Cancel</button><button type="submit" data-i18n="Insert reference">Insert reference</button></div></form>`);
  dialog.querySelector("form")!.classList.add("footnote-insert-form");
  const select = dialog.querySelector<HTMLSelectElement>("select")!;
  const text = dialog.querySelector<HTMLTextAreaElement>("textarea")!;
  select.onchange = () => { text.required = !select.value; dialog.querySelector<HTMLElement>("[data-footnote-text]")!.hidden = !!select.value; };
  dialog.querySelector<HTMLButtonElement>("[data-cancel]")!.onclick = () => { closeModal(); if (current === owner) ownerEditor.focus(); };
  dialog.querySelector("form")!.onsubmit = event => {
    event.preventDefault();
    if (current !== owner || workspace !== ownerWorkspace || editor !== ownerEditor || owner.body !== originalBody) {
      setUIText(dialog.querySelector("output")!, "The page changed. Reopen the insertion dialog."); return;
    }
    if (!select.value && !text.value.trim()) return;
    const value: FootnoteInput = select.value ? { label: select.value } : { text: text.value };
    closeModal();
    if (ownerWorkspace) ownerWorkspace.insertFootnote(value); else ownerEditor.insertFootnote(value);
    captureEditor();
  };
  text.focus();
}

function insertContentInput(title: string, fields: string[], encode: (values: string[]) => string) {
  captureEditor();
  workspace?.capture();
  const owner = current, ownerWorkspace = workspace, ownerEditor = editor;
  const originalBody = current!.body;
  const dialog = modal(title, `<form>${fields.map(label => `<label>${e(label)}<input aria-label="${e(label)}" required /></label>`).join("")}<output role="status"></output><button type="submit" data-i18n="Insert">Insert</button></form>`);
  const inputs = [...dialog.querySelectorAll<HTMLInputElement>("form input")];
  dialog.querySelector("form")!.onsubmit = event => {
    event.preventDefault();
    if (current !== owner || workspace !== ownerWorkspace || editor !== ownerEditor || current!.body !== originalBody) {
      setUIText(dialog.querySelector("output")!, "The page changed. Reopen the insertion dialog."); return;
    }
    const values = inputs.map(input => input.value);
    if (values.some(value => !value.trim())) return;
    insertMarkdown(encode(values));
  };
  inputs[0]?.focus();
}

async function handleInsert(id: string) {
  if (document.querySelector(".inline-slash")) {
    if (editor?.getSlashQuery() == null) {
      closeModal();
      return;
    }
    editor.consumeSlash();
    editor.captureSelection();
  }
  if (id === "attachments") { await showAttachments(); return; }
  if (id === "database" || id === "database_full_page" || id === "database_inline" || id === "wiki") {
    if (!current) return;
    if (id === "database_inline" && (!workspace || !usesNotionSyntax(workspace.session.snapshot.config) || !enabled(workspace.session.snapshot.config, "notion_databases"))) return;
    const parent = current.id;
    closeModal();
    await createDatabase(parent, id === "database" ? "choose" : id === "database_inline" ? "inline" : "full", id === "wiki" ? "wiki" : "database");
    return;
  }
  if (id === "html_embed") {
    insertMarkdown('\n\n<embed src=""></embed>\n\n'); return;
  }
  if (id === "embed") {
    const localWeb = !workspace || enabled(workspace.session.snapshot.config, "notion_web_embed");
    insertMarkdown("\n\n" + (localWeb ? '<embed source=""></embed>' : '<iframe src="" title="Web embed"></iframe>') + "\n\n");
    return;
  }
  if (id === "tabs" && workspace && ["notdown", "notion-markdown"].includes(workspace.session.snapshot.config.variant)) {
    insertMarkdown('\n\n<tabs>\n\t<tab>\n\t\tTab 1\n\t\t<empty-block/>\n\t</tab>\n\t<tab>\n\t\tTab 2\n\t\t<empty-block/>\n\t</tab>\n</tabs>\n\n'); return;
  }
  if (id === "meeting_notes" && workspace && ["notdown", "notion-markdown"].includes(workspace.session.snapshot.config.variant)) {
    const today = new Date(); const day = [today.getFullYear(), String(today.getMonth() + 1).padStart(2, '0'), String(today.getDate()).padStart(2, '0')].join('-');
    insertMarkdown('\n\n<meeting-notes>\n\t<mention-date start=' + JSON.stringify(day) + '/>\n\t<notes>\n\t\t\n\t</notes>\n</meeting-notes>\n\n'); return;
  }
  if (objectSamples[id]) {
    const emptyObjects: Record<string, string> = {
      button: '<button label="Button" actions="[]"/>', ai_block: '<ai-block/>',
      web_bookmark: '<bookmark source=""></bookmark>', link_preview: '<link-preview/>', breadcrumb: '<breadcrumb/>',
      tabs: objectSamples.tabs,
      meeting_notes: objectSamples.meeting_notes,
    };
    if (emptyObjects[id]) insertMarkdown("\n\n" + emptyObjects[id] + "\n\n");
    return;
  }
  if (id === "r_inline") {
    insertContentInput("Executable expression", ["Expression"], ([expression]) => "`r " + expression + "`"); return;
  }
  if (id === "executable_chunk" || id === "executable_inline") {
    captureEditor();
    workspace?.capture();
    const config = workspace?.session.snapshot.config ?? current!.syntax;
    if (!config || !commandEnabled(config, id)) return;
    const language = lastExecutableLanguage(commandEnabled(config, "quarto_python"));
    rememberExecutableLanguage(language);
    if (id === "executable_chunk") {
      insertMarkdown("\n```{" + language + "}\n\n```\n");
      return;
    }
    insertContentInput("Executable expression", ["Expression"], ([expression]) => "`" + (language === "r" ? "r" : "{" + language + "}") + " " + expression + "`");
    return;
  }
  if (inlineObjectCommands.includes(id as InlineObjectCommand)) {
    captureEditor();
    workspace?.capture();
    const owner = current, ownerWorkspace = workspace, ownerEditor = editor;
    const config = workspace?.session.snapshot.config ?? current!.syntax;
    if (!config || !commandEnabled(config, id)) return;
    const doc = workspace?.session.snapshot.doc ?? editor!.getDocument();
    const originalBody = current!.body;
    closeModal();
    inlineObjectDialog(id as InlineObjectCommand, config, doc, value => {
      if (current !== owner || workspace !== ownerWorkspace || editor !== ownerEditor || current!.body !== originalBody)
        throw new Error("The page changed. Reopen the insertion dialog.");
      if (workspace) workspace.insertInlineObject(value);
      else { editor!.insertInlineObject(value); captureEditor(); }
      sourceSelection = null;
    }, () => { if (current === owner) editor?.focus(); });
    return;
  }
  if (id === "comment" || id === "inline_comment") {
    const owner = current;
    const ownerWorkspace = workspace;
    const ownerEditor = editor;
    closeModal();
    commentDialog({
      inline: id === "inline_comment",
      submit(value, inline) {
        if (current !== owner || workspace !== ownerWorkspace || editor !== ownerEditor)
          throw new Error("The page changed. Reopen the comment input.");
        insertMarkdown(inline ? `%%${value}%%` : `\n\n%%\n${value}\n%%\n\n`);
      },
      close() { if (current === owner) editor?.focus(); },
    });
    return;
  }
  const blockTypes = ["text", "heading1", "heading2", "heading3", "heading4", "heading5", "heading6", "list", "number", "task", "quote", "code", "divider"] as const;
  const blockType = blockTypes.find(type => type === id);
  if (blockType && (view === "document" || (view === "split" && workspace?.activePane === "document")) && editor) {
    closeModal();
    editor.insertBlockType(blockType);
    captureEditor();
    return;
  }
  if (insertFormats[id]) {
    closeModal();
    if (workspace) workspace.insertFormat(id);
    else if (editor && view === "document") { editor.insertFormat(id); captureEditor(); }
    else if (view === "source") {
      const el = document.querySelector<HTMLTextAreaElement>("#source-editor")!;
      const from = sourceSelection?.start ?? el.selectionStart, to = sourceSelection?.end ?? el.selectionEnd;
      const { before, after } = insertFormats[id];
      el.setRangeText(before + el.value.slice(from, to) + after, from, to, "select");
      el.setSelectionRange(from + before.length, to + before.length);
      current!.body = el.value; el.focus(); markDirty();
    }
    sourceSelection = null;
    return;
  }
  if (id === "inline_equation") {
    insertContentInput("Inline equation", ["Equation content"], ([value]) => `$${value}$`); return;
  }
  if (id === "transclusion") {
    insertContentInput("File inclusion", ["File path"], ([value]) => `\n\n{{${value}}}\n\n`); return;
  }
  if (id === "definitions") {
    insertContentInput("Definition list", ["Term", "Definition"], ([term, definition]) => `\n\n${term}\n:   ${definition}\n\n`); return;
  }
  if (id === "footnote") { insertFootnoteInput(); return; }
  const snippets: Record<string, string> = {
    emoji: '😀',
    synced_block: '\n<synced_block>\n<empty-block/>\n</synced_block>\n',
    date_or_reminder: workspace?.session.snapshot.config.variant === "notdown" ? '<mention-date/>' : `<mention-date start="${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}-${String(new Date().getDate()).padStart(2, "0")}"/>`,
    diagram: "\n\n```mermaid\n\n```\n\n",
    alert: "\n\n> [!NOTE]\n>\n\n",
    html: "\n\n<div>\n</div>\n\n",
    lines: "\n\n| \n| \n\n",
    div: "\n\n::: {.container}\n\n:::\n\n",
    text: "\n\n",
    toggle_heading: '\n## {toggle="true"}\n\t<empty-block/>\n',
    heading1: "\n# ",
    heading2: "\n## ",
    heading3: "\n### ",
    heading4: "\n#### ",
    heading5: "\n##### ",
    heading6: "\n###### ",
    list: "\n- ",
    number: "\n1. ",
    task: "\n- [ ] ",
    quote: "\n> ",
    code: "\n```" + lastCodeLanguage() + "\n\n```\n",
    divider: "\n---\n",
    quarto_python: "\n```{python}\n\n```\n",
    quarto_julia: "\n```{julia}\n\n```\n",
    quarto_ojs: "\n```{ojs}\n\n```\n",
    quarto_r: "\n```{r}\n\n```\n",
    r_chunk: "\n```{r}\n\n```\n",
    columns:
      "\n<columns>\n\t<column>\n\t\t<empty-block/>\n\t</column>\n\t<column>\n\t\t<empty-block/>\n\t</column>\n</columns>\n",
    callout:
      '\n<callout icon="💡" color="gray_bg">\n\t<empty-block/>\n</callout>\n',
    toggle:
      "\n<details>\n<summary></summary>\n\t<empty-block/>\n</details>\n",
    table:
      '\n<table header-row="true">\n\t<tr>\n\t\t<td></td>\n\t\t<td></td>\n\t</tr>\n\t<tr>\n\t\t<td></td>\n\t\t<td></td>\n\t</tr>\n</table>\n',
    toc: "\n<table_of_contents/>\n",
    equation: "\n$$\n\n$$\n",
  };
  if (
    id === "toc" &&
    workspace && enabled(workspace.session.snapshot.config, "toc_directives")
  )
    snippets.toc = "\n\n[toc]\n\n";
  if (id === "callout" && workspace && !usesNotionSyntax(workspace.session.snapshot.config) && enabled(workspace.session.snapshot.config, "alerts"))
    snippets.callout = snippets.alert;
  if (
    id === "table" &&
    workspace &&
    (enabled(workspace.session.snapshot.config, "pipe_tables") || enabled(workspace.session.snapshot.config, "mmd_tables"))
  )
    snippets.table = "\n|  |  |\n| --- | --- |\n|  |  |\n";
  if (
    workspace &&
    !enabled(workspace.session.snapshot.config, "notion_colors")
  )
    snippets.callout = snippets.callout.replace(' color="gray_bg"', "");
  if (snippets[id]) {
    insertMarkdown(snippets[id]);
    return;
  }
  if (id === "child") {
    closeModal();
    await newPage(current!.id, true);
    return;
  }
  if (["page_link", "location_link"].includes(id)) {
    captureEditor();
    const owner = current!.id;
    const kind = id === "location_link" ? "location" : "page";
    modal(kind === "page" ? "Page link" : "Location link", '<div id="reference-picker"></div>');
    mountReferencePicker(document.querySelector<HTMLElement>("#reference-picker")!, kind,
      pages.map(page => page.id === owner ? current! : page), owner,
      workspace?.session.snapshot.config || defaultSyntax(current!.bodyFormat), source => {
        if (current?.id === owner) insertMarkdown(source);
      });
    return;
  }
  if (id === "link" || id === "mention") {
    if (!workspace || !commandEnabled(workspace.session.snapshot.config, id)) return;
    modal(
      "Link to page",
      `<div>${pages
        .filter((p) => p.id !== current!.id)
        .map(
          (p) =>
            `<button class="search-result" data-insert-link="${e(p.id)}" data-inline-mention="${id === "mention"}">${pageIcon(p)}${e(p.title)}</button>`,
        )
        .join("")}</div>`,
    );
    return;
  }
  if (isMediaInsertKind(id)) {
    captureEditor();
    workspace?.capture();
    const config = workspace?.session.snapshot.config || current!.syntax || defaultSyntax(current!.bodyFormat);
    if (!commandEnabled(config, id)) return;
    closeModal();
    const ownerId = current!.id;
    const ownerWorkspace = workspace, ownerEditor = editor;
    const originalConfig = JSON.stringify(config);
    const input = document.createElement("input");
    input.type = "file";
    input.accept = mediaAccept[id];
    input.tabIndex = -1;
    setUIAttribute(input, "aria-label", "Choose media file");
    // Hand focus to a connected, non-editable control before opening native UI.
    // A detached input.click() leaves the slash editor in its typing state.
    input.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none";
    const previousFocus = document.activeElement;
    const pickerEvents = new AbortController();
    const finishPicker = () => {
      const restoreFocus = document.activeElement === input;
      pickerEvents.abort();
      input.remove();
      if (restoreFocus && current?.id === ownerId && workspace === ownerWorkspace && editor === ownerEditor &&
          previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
    input.addEventListener("cancel", finishPicker, { once: true, signal: pickerEvents.signal });
    input.addEventListener(
      "change",
      () =>
        void (async () => {
          const file = input.files?.[0];
          if (!file) return;
          if (!mediaFileMatches(id, file)) throw new Error(`Choose ${id === "image" || id === "audio" ? "an" : "a"} ${id} file.`);
          const result = (id === "handwriting" || id === "file" && /\.note$/i.test(file.name)) ? await uploadNote(file) : await uploadAttachment(file);
          if (current?.id !== ownerId || workspace !== ownerWorkspace || editor !== ownerEditor ||
              JSON.stringify(workspace?.session.snapshot.config || current!.syntax || defaultSyntax(current!.bodyFormat)) !== originalConfig) {
            toast("File uploaded. Return to the original page to insert it.");
            return;
          }
          insertMarkdown(mediaInsertMarkdown(id, file.name, result.path, config));
        })().catch(report).finally(finishPicker),
      { once: true, signal: pickerEvents.signal },
    );
    document.body.append(input);
    input.focus({ preventScroll: true });
    try { input.click(); }
    catch (error) { finishPicker(); throw error; }
  }
}
function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function exportHTML() {
  if (!current) return;
  if (!(await save())) return;
  download(
    `${current.title.replace(/[<>:"/\\|?*]/g, "_")}.html`,
    htmlDocument(
      current.title,
      current.body,
      pages,
      current.bodyFormat,
      current.syntax,
    ),
    "text/html;charset=utf-8",
  );
  toast("HTML exported. Attachments use relative paths; keep the assets folder alongside the export.");
}

function routeForNewTab(target: EventTarget | null): PageRoute | undefined {
  const element = target instanceof Element ? target.closest<HTMLElement>("[data-open-database],[data-open],a[href]") : null;
  if (!element || element.closest("#workspace-tabs")) return;
  if (element.dataset.openDatabase) return { kind: "database", id: element.dataset.openDatabase, ...(element.dataset.databaseView ? { viewId: element.dataset.databaseView } : {}) };
  if (element.dataset.open) {
    const page = pages.find(page => page.id === element.dataset.open);
    if (page) return page.databaseId ? { kind: "database", id: page.databaseId } : { kind: "page", id: page.id };
  }
  const href = element.getAttribute("href");
  if (!href?.startsWith("#page/")) return;
  const reference = internalReference(href, (element.dataset.referenceSyntax || "markdown") as ReferenceSyntax);
  const page = reference && resolveReferencePage(reference, pages, current?.id);
  if (page) return { kind: "page", id: page.id, ...(reference?.fragment ? { fragment: reference.fragment } : {}) };
}
for (const type of ["click", "auxclick"] as const) document.addEventListener(type, event => {
  if (!workspaceTabs || !(event.button === 1 || event.button === 0 && (event.ctrlKey || event.metaKey) && !event.altKey)) return;
  const route = routeForNewTab(event.target);
  if (!route) return;
  event.preventDefault(); event.stopPropagation();
  void workspaceTabs.open(route, !event.shiftKey);
}, true);
document.addEventListener("mousedown", event => { if (event.button === 1 && routeForNewTab(event.target)) event.preventDefault(); }, true);
document.addEventListener("keydown", event => {
  if (!window.notdownDesktop || !workspaceTabs || event.isComposing || editor?.isComposing() || workspace?.source.composing ||
      !(event.ctrlKey || event.metaKey) || event.altKey || document.querySelector("#dialog, dialog[open]")) return;
  const key = event.key.toLowerCase(), tabs = workspaceTabs;
  let action: (() => Promise<boolean>) | undefined;
  if (key === "t") action = () => event.shiftKey ? tabs.reopen() : tabs.open();
  else if (key === "w" && !event.shiftKey) action = () => tabs.close(tabs.activeId);
  else if (key === "tab") {
    const index = tabs.tabs.findIndex(tab => tab.id === tabs.activeId);
    action = () => tabs.activate(tabs.tabs[(index + (event.shiftKey ? -1 : 1) + tabs.tabs.length) % tabs.tabs.length].id);
  } else if (/^[1-9]$/.test(key) && !event.shiftKey) {
    const tab = key === "9" ? tabs.tabs.at(-1) : tabs.tabs[Number(key) - 1];
    if (tab) action = () => tabs.activate(tab.id);
  }
  if (action) { event.preventDefault(); event.stopImmediatePropagation(); void action(); }
}, true);

document.addEventListener("click", (event) => {
  const target = event.target as Element;
  const link = target.closest<HTMLAnchorElement>("a[href]");
  const route = link && parseRoute(link.getAttribute("href") || "");
  if (!event.defaultPrevented && link && !link.hasAttribute("download") && route && route.kind !== "page") {
    event.preventDefault();
    void navigation?.navigate(route);
    return;
  }
  const actionEl = target.closest<HTMLElement>(
    "[data-action],[data-source-file],[data-current-page-action],[data-page-menu],[data-open],[data-open-database],[data-retry-sidebar-views],[data-database-new-record],[data-view],[data-library-view],[data-toggle],[data-child],[data-insert],[data-insert-link],a[href^='#page/']",
  );
  if (!actionEl) return;
  event.preventDefault();
  actionEl
    .closest<HTMLDetailsElement>(".page-options")
    ?.removeAttribute("open");
  void (async () => {
    if (actionEl.dataset.sourceFile && current && !library) {
      const id = current.id;
      await handleSourceFile(actionEl.dataset.sourceFile, id, {
        save: async () => (await save()) && !conflict,
        isCurrent: () => current?.id === id && !library, toast,
      });
      return;
    }
    if (actionEl.dataset.action === "page-full-width" && current && !library) {
      if (!wikiForPage(current)) await mutateSidebarPage(current, { fullWidth: !current.fullWidth });
      return;
    }
    if (actionEl.dataset.currentPageAction && current && !library) {
      captureEditor();
      await handlePageAction(structuredClone(wikiForPage(current) ? { ...wikiPresentationPage(current), wiki: true } : current), actionEl.dataset.currentPageAction as PageAction);
      return;
    }
    if (actionEl.dataset.pageMenu) {
      sidebarContextMenu(actionEl);
      return;
    }
    if (actionEl.dataset.openDatabase) {
      closeModal(); await navigation?.navigate({ kind: "database", id: actionEl.dataset.openDatabase, ...(actionEl.dataset.databaseView ? { viewId: actionEl.dataset.databaseView } : {}) }); return;
    }
    if (actionEl.dataset.retrySidebarViews) { sidebarViews.delete(actionEl.dataset.retrySidebarViews); renderSidebar(); return; }
    if (actionEl.dataset.databaseNewRecord) { await addDatabaseRecord(actionEl.dataset.databaseNewRecord); return; }
    if (actionEl.dataset.open) {
      closeModal();
      await openPage(actionEl.dataset.open);
      return;
    }
    if (actionEl.matches("a[href^='#page/']")) {
      const reference = internalReference(actionEl.getAttribute("href")!, (actionEl.dataset.referenceSyntax || "markdown") as ReferenceSyntax);
      const page = reference && resolveReferencePage(reference, pages, current?.id);
      if (page) await openReferencePage(page.id, reference!);
      else toast("Linked page not found or ambiguous.");
      return;
    }
    if (actionEl.dataset.view) {
      const next = actionEl.dataset.view as View;
      if (next === view && actionEl.closest("#page-view-switcher")) {
        document.querySelector<HTMLElement>("#page-view-switcher > summary")?.focus();
        return;
      }
      if (workspace?.blocks.databaseViewsDirty && !(await save())) return;
      if (workspace && ["document", "source", "split"].includes(next)) {
        workspace.setMode(next as EditMode);
        view = next;
        renderPageOptions();
        renderToc();
        return;
      }
      view = next;
      renderDocument();
      return;
    }
    if (actionEl.dataset.libraryView) {
      await showLibrary(actionEl.dataset.libraryView as LibraryView);
      return;
    }
    if (actionEl.dataset.toggle) {
      const id = actionEl.dataset.toggle;
      const restoreFocus = document.activeElement === actionEl;
      treeExpansion.set(id, actionEl.getAttribute("aria-expanded") !== "true");
      renderSidebar();
      if (restoreFocus) document.querySelector<HTMLButtonElement>(`[data-toggle="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
      return;
    }
    if (actionEl.dataset.child) {
      await newPage(actionEl.dataset.child);
      return;
    }
    if (actionEl.dataset.insert) {
      await handleInsert(actionEl.dataset.insert);
      return;
    }
    if (actionEl.dataset.insertLink) {
      if (actionEl.dataset.inlineMention !== "true" && (!workspace || !commandEnabled(workspace.session.snapshot.config, "link"))) return;
      const p = pages.find((p) => p.id === actionEl.dataset.insertLink)!;
      if (
        actionEl.dataset.inlineMention !== "true" &&
        workspace &&
        !usesNotionSyntax(workspace.session.snapshot.config)
      ) {
        insertMarkdown(`[[${p.id}|${p.title.replace(/[\[\]|\r\n]/g, " ")}]]`);
        return;
      }
      insertMarkdown(
        actionEl.dataset.inlineMention === "true"
          ? `<mention-page url="${escapeXml(pageUrl(p.id))}">${escapeXml(p.title)}</mention-page>`
          : `\n<page-link url="${escapeXml(pageUrl(p.id))}">${escapeXml(p.title)}</page-link>\n`,
      );
      return;
    }
    switch (actionEl.dataset.action) {
      case "new-tab":
        await workspaceTabs?.open();
        break;
      case "close-tab":
        if (workspaceTabs) await workspaceTabs.close(workspaceTabs.activeId);
        break;
      case "quit-app":
        await window.notdownDesktop?.quit();
        break;
      case "reopen-tab":
        await workspaceTabs?.reopen();
        break;
      case "attachments":
        await showAttachments();
        break;
      case "page-attachments":
        await showAttachments(true);
        break;
      case "retry-databases": {
        if (!(await save())) break;
        if (databaseRoute) { databases = await readDatabaseList(); await loadDatabases(databaseRoute.id, undefined, databaseRoute.viewId); }
        else { pages = await refreshWorkspacePages(); renderSidebar(); if (!databaseApiAvailable) toast(databaseRestartMessage); }
        break;
      }
      case "new-database":
        await createDatabase(null);
        break;
      case "databases":
        await navigation?.navigate({ kind: "database" });
        break;
      case "trash":
        await showTrash();
        break;
      case "home":
        await showLibrary();
        break;
      case "graph":
        await showLibrary("graph");
        break;
      case "new":
        await newPage();
        break;
      case "child":
        await newPage(current!.id);
        break;
      case "search":
        showSearch();
        break;
      case "properties":
        showProperties();
        break;
      case "page-icon":
        showPageIcon(actionEl!);
        break;
      case "page-cover":
        showPageCover(actionEl!);
        break;
      case "cover-reposition":
        startCoverReposition();
        break;
      case "page-properties": {
        const panel =
          document.querySelector<HTMLDetailsElement>(".page-properties");
        if (panel) {
          panel.open = !panel.open;
          panel.scrollIntoView({ block: "nearest" });
        }
        break;
      }
      case "people":
        captureEditor();
        closeModal();
        openPeople();
        break;
      case "settings":
        showSettings();
        break;
      case "sync-settings":
        showSettings();
        document.querySelector<HTMLButtonElement>('.settings-navigation [aria-controls="settings-sync"]')?.click();
        break;
      case "toggle-favorite": {
        const page = topbarPage();
        if (page && !page.trashed) await handlePageAction(page, "favorite");
        break;
      }
      case "markdown-dialect":
      case "markdown-extensions": {
        if (!current || library) break;
        const readingView = workspace ? undefined : view;
        if (readingView) { view = "document"; renderDocument(); }
        const dialect = actionEl.dataset.action === "markdown-dialect";
        document.querySelector<HTMLElement>("#page-options > summary")?.focus();
        const target = workspace;
        if (!target) break;
        const dialog = modal(dialect ? "Markdown dialect" : "Markdown extensions", "");
        target.openSyntaxSetting(dialect ? "dialect" : "extensions", dialog);
        if (readingView) dialog.addEventListener("close", () => {
          if (workspace !== target || view !== "document") return;
          view = readingView;
          renderDocument();
          document.querySelector<HTMLElement>("#page-options > summary")?.focus();
        }, { once: true });
        break;
      }
      case "import": {
        const dialog = modal("Import", `<p data-i18n="Choose where to import your notes from.">Choose where to import your notes from.</p><div class="import-source-options"><button class="secondary-button" data-action="import-notability">${icon("pen-line")}<span data-i18n="Import Notability notes">Import Notability notes</span></button><button class="secondary-button" data-action="import-folder" aria-label="Import Markdown folder" data-i18n-aria-label="Import Markdown folder">${icon("folder-input")}<span><span data-i18n="Import Markdown folder">Import Markdown folder</span><small data-i18n="Copy local Markdown files and attachments.">Copy local Markdown files and attachments.</small></span></button><button class="secondary-button" data-action="import-notion" aria-label="Import from Notion API" data-i18n-aria-label="Import from Notion API">${icon("globe")}<span><span data-i18n="Import from Notion API">Import from Notion API</span><small data-i18n="Import pages and databases from Notion.">Import pages and databases from Notion.</small></span></button><button class="secondary-button" data-action="external-references" aria-label="External references" data-i18n-aria-label="External references">${icon("link")}<span><span data-i18n="External references">External references</span><small data-i18n="Review unknown references and local links.">Review unknown references and local links.</small></span></button></div>`);
        setUIAttribute(dialog, "aria-label", "Import");
        break;
      }
      case "import-notability":
        closeModal();
        openNoteImport(save, async ids => {
          pages = await refreshWorkspacePages();
          renderSidebar();
          if (ids.length) await openPage(ids[0]);
        });
        break;
      case "import-folder":
        closeModal();
        openImportDialog({ save, complete: async ids => {
          pages = await refreshWorkspacePages();
          renderSidebar();
          const first = ids.find(id => pages.some(page => page.id === id));
          if (first) await loadPage(first);
          else await showLibrary();
          toast("Markdown import complete. Source files were preserved.");
        } });
        break;
      case "external-references":
        closeModal();
        if (!(await save())) break;
        await openExternalLibrary({ onError: report, onOpenReference: async origin => {
          if (!(await navigation?.navigate({ kind: "page", id: origin.pageId })) || current?.id !== origin.pageId) return;
          if (origin.location === "Properties") { showProperties(); return; }
          workspace?.capture();
          if (view !== "document" && view !== "split") {
            if (workspace) { if (!(await workspace.setMode("document"))) return; }
            else { view = "document"; renderDocument(); }
            view = "document";
            renderPageOptions(); renderToc();
          }
          if (!origin.key || origin.occurrence === undefined || !editor?.scrollToReferenceOccurrence({ key: origin.key, occurrence: origin.occurrence }))
            toast("Reference location not found. It may have changed since the list was opened.");
        } });
        break;
      case "import-notion":
        closeModal();
        openNotionImportDialog({ save, complete: async ids => {
          pages = await refreshWorkspacePages();
          renderSidebar();
          const first = ids.find(id => pages.some(page => page.id === id));
          if (first) await openPage(first);
          else await showLibrary();
          toast("Notion Enhanced Markdown import complete. Source API content was preserved.");
        } });
        break;
      case "vaults":
        if (window.notdownDesktop) { if (await save()) await window.notdownDesktop.openVaultWindow(); }
        else if (browserVaultManagement) await openVaultManager(vaultPath, { save, modal, close: closeModal });
        else toast("Restart the local server to use knowledge base management.");
        break;
      case "export":
        await exportHTML();
        break;
      case "export-text":
        if (current && await save()) download(`${current.title.replace(/[<>:"/\\|?*]/g, "_")}.txt`, plainText(current.body, current.syntax || defaultSyntax(current.bodyFormat)), "text/plain;charset=utf-8");
        break;
      case "close-dialog":
        closeModal();
        break;
      case "conflicts":
        await showConflicts();
        break;
      case "page-history":
        if (current && await save()) await openPageHistory(structuredClone(current), { modal, restored: async page => {
          closeModal(); destroyEditor(); current = null; dirty = false;
          await loadPage(page.id, true); renderSidebar(); toast("Page version restored. The previous version was preserved.");
        } });
        break;
      case "resolve-conflict":
        await resolveConflict();
        break;
      case "sidebar":
        sidebarLayout.toggle();
        break;
      case "history-back":
        navigation?.back();
        break;
      case "history-forward":
        navigation?.forward();
        break;
      case "mybase-export":
        if (current) {
          download(
            `${current.id}.mybase`,
            toMyBase(current),
            "text/plain;charset=utf-8",
          );
          toast("MyBase metadata exported. The main MyBase library was not modified.");
        } else toast("Open a page first.");
        break;
    }
  })().catch(report);
});
document.addEventListener("pointerdown", (event) => {
  document.querySelectorAll(".page-options[open]").forEach(menu => {
    if (!menu.contains(event.target as Node)) menu.removeAttribute("open");
  });
});
document.addEventListener("input", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.closest("#editor")) editorChanged = true;
  if (target.id === "page-title" && current) {
    captureEditor();
    current.title = target.value;
    try {
      if (workspace) workspace.setPageTitle(target.value);
      else current.body = renameDocumentPageSource(current.body, current.syntax ?? defaultSyntax(current.bodyFormat), target.value);
    } catch (error) { report(error); }
    refreshBreadcrumbs();
    target.style.height = "auto";
    target.style.height = `${target.scrollHeight}px`;
    markDirty();
  }
  if (!workspace && target.id === "source-editor" && current) {
    current.body = target.value;
    markDirty();
    renderToc();
  }
  if (target.id === "library-search") {
    search = target.value;
    renderLibraryResults();
  }
});
document.addEventListener("change", (event) => {
  const target = event.target as HTMLInputElement;
  if (target.id === "parent-select" && current) {
    const next = target.value || null;
    let ancestor = pages.find((p) => p.id === next);
    const seen = new Set<string>();
    while (ancestor && !seen.has(ancestor.id)) {
      if (ancestor.id === current.id) {
        target.value = current.parent || "";
        toast("A page cannot be moved under its own child.");
        return;
      }
      seen.add(ancestor.id);
      ancestor = pages.find((p) => p.id === ancestor!.parent);
    }
    current.parent = next;
    refreshBreadcrumbs();
    markDirty();
  }
  if (target.id === "color-headings") {
    localStorage.setItem("notdown-color", target.checked ? "on" : "off");
    document.body.classList.toggle("color-headings", target.checked);
  }
  if (target.id === "pin-toc") {
    localStorage.setItem("notdown-toc", target.checked ? "pinned" : "hover");
    renderToc();
  }
});
document.addEventListener(
  "keydown",
  (event) => {
    if (event.isComposing || editor?.isComposing()) return;
    const eventTarget = event.target as HTMLElement;
    if (eventTarget.closest(".people-dialog")) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        eventTarget.closest(".people-dialog")?.querySelector<HTMLFormElement>(".person-form")?.requestSubmit();
      }
      return;
    }
    if (eventTarget.id === "page-title" && workspace && current &&
      (event.ctrlKey || event.metaKey) && !event.altKey && ["z", "y"].includes(event.key.toLowerCase()) &&
      documentPageTitle(current.body, current.syntax ?? defaultSyntax(current.bodyFormat)) !== undefined) {
      event.preventDefault();
      workspace.history(event.key.toLowerCase() === "y" || event.shiftKey ? "redo" : "undo");
      return;
    }
    const options = document.querySelector<HTMLDetailsElement>(
      ".page-options[open]",
    );
    if (options && event.key === "Escape") {
      event.preventDefault();
      options.open = false;
      options.querySelector<HTMLElement>("summary")?.focus();
      return;
    }
    if (
      options?.contains(eventTarget) &&
      ["ArrowDown", "ArrowUp"].includes(event.key)
    ) {
      event.preventDefault();
      const items = Array.from(
        options.querySelectorAll<HTMLButtonElement>("button"),
      );
      const currentIndex = items.indexOf(
        document.activeElement as HTMLButtonElement,
      );
      items[
        (currentIndex + (event.key === "ArrowDown" ? 1 : -1) + items.length) %
          items.length
      ]?.focus();
      return;
    }
    if (eventTarget.id === "page-title" && (event.key === "Enter" || event.key === "Delete" ||
        (event.ctrlKey || event.metaKey) && ["z", "y"].includes(event.key.toLowerCase()))) {
      const field = eventTarget as HTMLTextAreaElement;
      if (event.key === "Enter" && !workspace && current && !field.readOnly && event.keyCode !== 229 &&
          !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        view = "document";
        renderDocument();
      }
      if (workspace) workspace.handleTitleInput(event, field);
      else if (event.key === "Enter") event.preventDefault();
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      !event.altKey &&
      event.key.toLowerCase() === "e" &&
      current &&
      !library &&
      !document.querySelector("#dialog, dialog[open]")
    ) {
      event.preventDefault();
      event.stopPropagation();
      captureEditor();
      view = view === "source" ? "document" : "source";
      if (workspace) {
        workspace.setMode(view);
        renderPageOptions();
        renderToc();
        if (view === "source") workspace.source.focus();
        else editor?.focus();
        return;
      }
      renderDocument();
      if (view === "source")
        document.querySelector<HTMLTextAreaElement>("#source-editor")?.focus();
      else editor?.focus();
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      (event.key.toLowerCase() === "p" ||
        (event.key.toLowerCase() === "k" && !eventTarget.closest("#editor")))
    ) {
      event.preventDefault();
      event.stopPropagation();
      showSearch();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      event.stopPropagation();
      void save().catch(report);
      return;
    }
    if (
      event.isComposing ||
      !(event.key === "/" || event.key === "、") ||
      !current ||
      library ||
      document.querySelector("#dialog, .page-metadata-dialog[open]")
    )
      return;
    const target = event.target as Element;
    if (!workspace && target.id === "source-editor") {
      const area = target as HTMLTextAreaElement;
      const before = area.value.slice(0, area.selectionStart);
      if (!before || /\s$/.test(before)) {
        event.preventDefault();
        event.stopPropagation();
        showInsert();
      }
    }
  },
  true,
);
document.addEventListener("compositionend", (event) => {
  if (
    event.data !== "、" ||
    !current ||
    library ||
    document.querySelector("#dialog")
  )
    return;
  const target = event.target as Element;
  if (workspace || target.id !== "source-editor") return;
  const area = target as HTMLTextAreaElement;
  const pos = area.selectionStart;
  if (pos >= 1 && (pos === 1 || /\s/.test(area.value[pos - 2]))) {
    area.setRangeText("", pos - 1, pos, "end");
    current.body = area.value;
    markDirty();
    showInsert();
  }
});
const sidebarDrag = installSidebarDrag({
  begin: () => {
    if (pageActionBusy || conflict) return null;
    captureEditor();
    closePageContextMenu();
    return pages.map((page) => current?.id === page.id ? current : page);
  },
  drop: (page, move) => {
    if (move === "trash") void handlePageAction(page, "trash").catch(report);
    else {
      if (move.parent) treeExpansion.set(move.parent, true);
      void mutateSidebarPage(page, { parent: move.parent, sidebarOrder: move.sidebarOrder }, move).then((success) => {
        if (success) toast("Page moved.");
      }).catch(report);
    }
  },
  end: () => renderSidebar(),
});

window.addEventListener("beforeunload", (event) => {
  workspaceTabs?.capture();
  captureEditor();
  if (dirty || saving || databaseWorkspace?.dirty || workspace?.blocks.databaseViewsDirty) {
    event.preventDefault();
    event.returnValue = "";
  }
});
installDesktopCloseGuard(save);

document.addEventListener("notdown-database-record-saved", event => {
  const saved = (event as CustomEvent<Page>).detail;
  if (!saved?.id || current?.id === saved.id) return;
  // A nested table response may refresh navigation, never the outer editor draft.
  const index = pages.findIndex(page => page.id === saved.id);
  if (index < 0) pages.push(saved); else pages[index] = saved;
  renderSidebar();
});
document.addEventListener("notdown-database-structure-changed", () => {
  void refreshWorkspacePages().then(next => { pages = next; renderSidebar(); updateCounts(); }).catch(report);
});
document.addEventListener("notdown-database-updated", event => {
  const snapshot = (event as CustomEvent<DatabaseSnapshot>).detail;
  if (!snapshot?.database?.id) return;
  sidebarViews.set(snapshot.database.id, { revision: snapshot.database.revision, views: snapshot.views });
  databases = databases.map(database => database.id === snapshot.database.id ? snapshot.database : database);
  if (snapshot.hostPage && current?.id !== snapshot.hostPage.id) {
    const host = snapshot.hostPage;
    pages = pages.map(page => page.id === host.id ? host : page);
  }
  renderSidebar();
});

async function boot() {
  await languageReady();
  if (location.pathname.startsWith("/v/") && !vaultPrefix()) throw new Error("Invalid knowledge base URL. Open the root address to choose a vault.");
  if (vaultPrefix() === location.pathname) { location.replace(location.pathname + "/" + location.search + location.hash); return; }
  const [loaded, info] = await Promise.all([
    fetchWorkspacePages(),
    api<{ vaultPath: string; vaultManagement?: boolean; capabilities?: { pageNavigation?: number } }>("/status"),
  ]);
  pages = loaded.pages;
  databases = loaded.resources;
  vaultPath = info.vaultPath;
  browserVaultManagement = !!info.vaultManagement;
  directPageNavigation = info.capabilities?.pageNavigation === 1;
  const refreshReferences = (snapshot?: string) => { void Promise.all([refreshPeople(), refreshExternalEntities(snapshot)]).catch(error => console.warn("Reference refresh:", error)); };
  document.body.classList.toggle(
    "color-headings",
    localStorage.getItem("notdown-color") === "on",
  );
  shell();
  const saved = localStorage.getItem("notdown-page");
  const route = parseRoute(location.hash);
  const linked = route?.kind === "page" ? route.id : null;
  if (route?.kind === "database") await loadDatabases(route.id, undefined, route.viewId);
  else if (pages.length && route?.kind !== "vault")
    await loadPage(pages.find((p) => p.id === linked || linked && p.legacyIds?.includes(linked))?.id || pages.find((p) => p.id === saved || saved && p.legacyIds?.includes(saved))?.id || pages[0].id);
  else await loadLibrary(route?.kind === "vault" ? route.view : "gallery");
  cancelOverviewRefresh(); // The first route already has a fresh overview.
  navigation = new PageNavigation(
    databaseRoute ?? (current && !library ? { kind: "page", id: current.id, ...(route?.kind === "page" && route.id === current.id && route.fragment ? { fragment: route.fragment } : {}) } : { kind: "vault", view: libraryView }),
    async (route, isCurrent, allowTrashed) => {
      workspaceTabs?.capture();
      if (route.kind === "database") return loadDatabases(route.id, isCurrent, route.viewId);
      if (route.kind === "vault") return loadLibrary(route.view, isCurrent);
      const loaded = await loadPage(route.id, allowTrashed, isCurrent);
      if (loaded && isCurrent() && route.fragment) revealReference(internalReference("#" + encodeURIComponent(route.fragment))!);
      return loaded;
    },
    updateNavigationButtons,
    report,
  );
  updateNavigationButtons();
  workspaceTabs = new WorkspaceTabs(navigation.route, {
    storage: sessionStorage, key: `notdown-workspace-tabs:${vaultPath}`,
    navigate: route => navigation!.navigate(route), currentRoute: () => navigation!.route,
    capture: () => ({ mode: view, scroll: document.querySelector("#main")!.scrollTop, sourceScroll: workspace?.source.scrollDOM.scrollTop ?? 0 }),
    restore: async state => {
      if (current && !library && !databaseRoute) {
        view = (state?.mode ?? "document") as View;
        if (workspace && ["document", "source", "split"].includes(view)) await workspace.setMode(view as EditMode);
        else renderContent();
        renderPageOptions(); renderToc();
      }
      document.querySelector("#main")!.scrollTop = state?.scroll ?? 0;
      if (workspace) workspace.source.scrollDOM.scrollTop = state?.sourceScroll ?? 0;
    },
    changed: renderTabs, report,
  });
  renderTabs();
  await workspaceTabs.restoreActive();
  window.addEventListener("resize", renderTabs);
  window.notdownDesktop?.onOpenTab?.(url => {
    const destination = new URL(url, location.href), route = parseRoute(destination.hash);
    if (destination.origin === location.origin && destination.pathname === location.pathname && route) void workspaceTabs?.open(route);
  });
  if (route?.kind === "page" && route.fragment && current?.id === route.id)
    revealReference(internalReference("#" + encodeURIComponent(route.fragment))!);
  app.inert = false;
  app.removeAttribute("aria-busy");
  // Reference indexing must not queue ahead of the first destination read.
  setTimeout(() => refreshReferences(loaded.snapshot), 0);
  window.addEventListener("focus", () => refreshReferences());
  setInterval(() => { if (document.visibilityState === "visible") refreshReferences(); }, 5000);
  startReminders(() => pages, vaultPath, toast, async page => (await pageAnalysis.read(page)).reminders);
  installSyncScheduler({ beforeSync: save, canStartSync: () => !navigation?.loading, readStatus: pageStatus.readStatus, syncActivity: pageStatus.syncActivity });
  setInterval(() => { void refreshOverview(true); }, 5000);
}
void boot().catch((error) => {
  app.inert = false;
  app.removeAttribute("aria-busy");
  app.innerHTML = `<div class="boot-error"><h1 data-i18n="Unable to open the vault">Unable to open the vault</h1><p>${e(error instanceof Error ? error.message : error)}</p><p><span data-i18n="Make sure the local server is running:">Make sure the local server is running:</span><code>npm run dev</code></p><button onclick="location.reload()" data-i18n="Retry">Retry</button></div>`;
});
document.addEventListener(openPeopleEvent, event => {
  captureEditor();
  closeModal();
  openPeople((event as CustomEvent).detail);
});
