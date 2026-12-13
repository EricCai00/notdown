import { CircleAlert, CircleCheck, CircleDashed, CirclePause, Clock3, Cloud, CloudAlert, CloudCheck, CloudOff, CloudSync, CloudUpload, LoaderCircle, createElement } from "lucide";
import { languageChanged, setUIText, t } from "../../shared/i18n";
import { api, type Page } from "../../shared/types";
import type { SyncStatus } from "../../sync/service";

type PageVersion = Pick<Page, "id" | "revision"> & { databaseView?: boolean };
type Mark = { text: string; icon: typeof Cloud; tone?: "pending" | "error" | "confirmed" };

function cloudMark(sync: SyncStatus | undefined, page: PageVersion, unsaved: boolean, running: boolean, unavailable: boolean): Mark {
  if (running) return { text: "Syncing…", icon: CloudSync };
  if (sync && (!sync.signedIn || !sync.vaultId)) return { text: "Sync not connected", icon: CloudOff };
  if (sync?.needsSignIn) return { text: "Sign in again", icon: CloudAlert, tone: "error" };
  if (sync && !sync.enabled) return { text: "Sync paused", icon: CirclePause };
  if (!navigator.onLine) return { text: "Offline", icon: CloudOff };
  if (!sync) return unavailable ? { text: "Sync status unavailable", icon: CloudAlert } : { text: "Checking sync status…", icon: Cloud };
  if (sync.running) return { text: "Syncing…", icon: CloudSync };
  const version = sync.page?.id === page.id ? sync.page : undefined;
  if (version?.state === "conflict") return { text: "Sync conflict", icon: CloudAlert, tone: "error" };
  if ((sync.retryAt ?? 0) > Date.now()) return { text: "Waiting to resume", icon: Clock3, tone: "pending" };
  if (sync.error) return { text: "Sync failed", icon: CloudAlert, tone: "error" };
  if (unsaved) return { text: "Waiting for local save", icon: CloudUpload, tone: "pending" };
  if (version?.revision === page.revision && version.state === "synced")
    return { text: page.databaseView ? "Database definition synced" : "Page synced", icon: CloudCheck, tone: "confirmed" };
  if (!version) return { text: sync.page ? "Checking sync status…" : "Page sync unconfirmed", icon: Cloud };
  return { text: "Waiting to sync", icon: CloudUpload, tone: "pending" };
}

export function mountPageStatus(host: HTMLDetailsElement) {
  host.innerHTML = `<summary class="icon-button"><span data-local-icon aria-hidden="true"></span><span data-cloud-icon aria-hidden="true"></span></summary>
    <div class="page-options-menu page-status-panel">
      <dl aria-live="polite"><div><dt data-i18n="Local save">Local save</dt><dd id="save-status"></dd></div><div><dt data-i18n="Cloud sync">Cloud sync</dt><dd id="page-sync-status"></dd></div></dl>
      <button type="button" data-action="sync-settings" data-i18n="Sync &amp; history">Sync &amp; history</button>
    </div>`;
  const trigger = host.querySelector("summary")!;
  const localIcon = trigger.querySelector<HTMLElement>("[data-local-icon]")!, cloudIcon = trigger.querySelector<HTMLElement>("[data-cloud-icon]")!;
  const localLabel = host.querySelector<HTMLElement>("#save-status")!, cloudLabel = host.querySelector<HTMLElement>("#page-sync-status")!;
  let page: PageVersion | undefined, sync: SyncStatus | undefined, request: Promise<SyncStatus> | undefined;
  let localText = "Saved locally", localKind = "", activeRuns = 0, unavailable = false;

  function draw(mark: Mark, icon: HTMLElement, label: HTMLElement) {
    if (label.dataset.i18n === mark.text) return;
    setUIText(label, mark.text);
    icon.dataset.tone = mark.tone ?? "";
    icon.replaceChildren(createElement(mark.icon, { "stroke-width": 1.65, "aria-hidden": "true" }));
  }
  function render() {
    if (!page) return;
    const saving = localText === "Saving Markdown…" || localText === "Saving changes…";
    const glyph = localKind === "error" ? CircleAlert : saving ? LoaderCircle : localKind === "pending" ? CircleDashed : CircleCheck;
    draw({ text: localText, icon: glyph, tone: localKind === "error" ? "error" : localKind === "pending" ? "pending" : undefined }, localIcon, localLabel);
    const cloud = cloudMark(sync, page, !!localKind, activeRuns > 0, unavailable);
    draw(cloud, cloudIcon, cloudLabel);
    const label = `${t(localText)} · ${t(cloud.text)}`;
    if (trigger.title !== label) { trigger.title = label; trigger.setAttribute("aria-label", label); }
  }
  function readStatus(fresh = false): Promise<SyncStatus> {
    if (request && !fresh) return request;
    const path = page ? "/sync/status?pageId=" + encodeURIComponent(page.id) : "/sync/status";
    const next = api<SyncStatus>(path).then(value => {
      if (request === next) { sync = value; unavailable = false; render(); }
      return value;
    }).catch(error => {
      if (request === next) { sync = undefined; unavailable = true; render(); }
      throw error;
    }).finally(() => { if (request === next) request = undefined; });
    request = next;
    return next;
  }
  const refresh = () => { void readStatus().catch(() => {}); };
  window.addEventListener("offline", render);
  window.addEventListener("online", refresh);
  window.addEventListener(languageChanged, render);
  host.addEventListener("toggle", () => { if (host.open) refresh(); });
  return {
    readStatus,
    syncActivity(running: boolean) {
      activeRuns += running ? 1 : -1;
      request = undefined;
      render();
      if (!activeRuns) refresh();
    },
    setPage(next?: PageVersion, databaseView = false) {
      const samePage = next?.id === page?.id;
      if (samePage && next?.revision === page?.revision && databaseView === !!page?.databaseView) return;
      page = next && { id: next.id, revision: next.revision, databaseView };
      request = undefined;
      host.hidden = !page;
      if (!page) { host.open = false; return; }
      render();
      // A new local revision stays pending until the next sync check. Typing
      // should not repeatedly read the notebook's acknowledgement history.
      if (!sync || sync.enabled && !activeRuns && (!samePage || host.open)) refresh();
    },
    setLocal(text: string, kind: string) {
      localText = text; localKind = kind; render();
    },
  };
}
