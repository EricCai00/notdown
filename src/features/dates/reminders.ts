import { isEditorKind } from "../../document/node-identity";
import type { Page } from "../../shared/types";
import { parseNative } from "../../markdown-engine/codec";
import { defaultSyntax } from "../../markdown-engine/config";
import { notionInline } from "../../document/notion-markdown";
import type { Node as PMNode } from "prosemirror-model";

export type Reminder = { key: string; pageId: string; title: string; text: string; at: number };
function mayHaveReminders(page: Page): boolean {
  // An escaped meeting title may spell part of the attribute with a numeric XML entity.
  return page.syntax?.variant === "notdown" && (page.body.includes("reminder") || /&(?:amp;)*#/i.test(page.body));
}
export function pageReminders(page: Page, parsed?: PMNode): Reminder[] {
  const result: Reminder[] = [];
  if (!mayHaveReminders(page)) return result;
  const collect = (node: PMNode, position: string | number) => {
    if (!isEditorKind(node, "mention") || node.attrs.kind !== "date") return;
    const value = node.attrs.nfmAttrs.reminder;
    if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(value)) return;
    const at = Date.parse(value); if (!Number.isFinite(at)) return;
    result.push({ key: `${page.id}:${position}:${value}`, pageId: page.id, title: page.title, text: node.attrs.label || node.attrs.nfmAttrs.start || value, at });
  };
  const doc = parsed ?? parseNative(page.body, page.syntax || defaultSyntax(page.bodyFormat));
  doc.descendants((node, pos) => {
    collect(node, pos);
    if (isEditorKind(node, "meeting_notes") && node.attrs.syntaxForm === "notion")
      notionInline(node.attrs.title).forEach((mention, index) => collect(mention, `${pos}:title:${index}`));
  });
  return result;
}
/** Local reminders run while this app is open, with missed reminders on reopening. */
export function startReminders(pages: () => Page[], vault: string, notify: (text: string) => void,
  read: (page: Page) => Reminder[] | Promise<Reminder[]> = pageReminders) {
  const cache = new Map<string, { revision: string; reminders: Reminder[] }>();
  const key = "notdown-reminders:" + vault;
  let alive = true, running = false;
  const tick = async () => {
    let delivered: Record<string, number> = {};
    try { const saved = JSON.parse(localStorage.getItem(key) || "{}"); if (saved && typeof saved === "object" && !Array.isArray(saved)) delivered = saved; } catch { /* Recover damaged local acknowledgement state. */ }
    const pending: Reminder[] = [];
    const snapshot = pages(), liveIds = new Set(snapshot.map(page => page.id));
    for (const id of cache.keys()) if (!liveIds.has(id)) cache.delete(id);
    let deadline = performance.now() + 8;
    for (const page of snapshot) {
      if (!alive) return;
      const revision = page.revision;
      let entry = cache.get(page.id);
      if (!entry || entry.revision !== revision) {
        const reminders = mayHaveReminders(page) ? await read(page) : [];
        if (!alive) return;
        if (page.revision !== revision) continue;
        entry = { revision, reminders };
        cache.set(page.id, entry);
      }
      for (const reminder of entry.reminders) if (reminder.at <= Date.now() && !delivered[reminder.key]) pending.push(reminder);
      if (performance.now() >= deadline) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        deadline = performance.now() + 8;
      }
    }
    if (!alive) return;
    const latest = new Map(pages().map(page => [page.id, page.revision]));
    for (const reminder of pending) {
      if (latest.get(reminder.pageId) !== cache.get(reminder.pageId)?.revision) continue;
      delivered[reminder.key] = Date.now();
      const text = `${reminder.title}: ${reminder.text}`; notify("Reminder — " + text);
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        const notification = new Notification(reminder.title, { body: reminder.text, tag: reminder.key });
        notification.onclick = () => { window.focus(); location.hash = "#page/" + encodeURIComponent(reminder.pageId); notification.close(); };
      }
    }
    if (pending.length) localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(delivered).sort((a,b) => b[1]-a[1]).slice(0, 2000))));
  };
  const run = () => {
    if (!alive || running) return;
    running = true;
    void tick().catch(error => console.warn("Reminder refresh:", error)).finally(() => { running = false; });
  };
  // Reopening must paint the document before checking reminders across the vault.
  const initial = setTimeout(run, 0), timer = setInterval(run, 15000);
  return () => { alive = false; clearTimeout(initial); clearInterval(timer); };
}
