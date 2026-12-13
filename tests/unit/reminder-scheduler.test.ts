import test from "node:test";
import assert from "node:assert/strict";
import { pageReminders, startReminders } from "../../src/features/dates/reminders";
import type { Page } from "../../src/shared/types";

test("reopening defers reminder parsing, delivers missed reminders once, and cancelling startup stops work", async t => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const saved = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => saved.set(key, value),
  } });
  t.after(() => { if (original) Object.defineProperty(globalThis, "localStorage", original); else Reflect.deleteProperty(globalThis, "localStorage"); });
  let parses = 0;
  const page = {
    id: "reminder-page", title: "Reminder page", revision: "r1", properties: {},
    syntax: { version: 1, variant: "notdown", extensions: {} },
    get body() { parses++; return '<mention-date start="2000-01-01" reminder="2000-01-01T00:00:00.000Z">Due</mention-date>'; },
  } as Page;
  const cancelled = startReminders(() => [page], "cancelled", () => assert.fail("cancelled reminder delivered"));
  assert.equal(parses, 0);
  cancelled();
  await new Promise(resolve => setTimeout(resolve, 10));
  assert.equal(parses, 0);

  const notifications: string[] = [];
  let delivered!: () => void;
  const ready = new Promise<void>(resolve => { delivered = resolve; });
  const stop = startReminders(() => [page], "reopened", text => { notifications.push(text); delivered(); });
  t.after(stop);
  assert.equal(parses, 0, "starting the scheduler leaves time to paint the editor");
  await Promise.race([ready, new Promise<void>((_, reject) => { const timer = setTimeout(() => reject(new Error("Missed reminder was not delivered")), 2000); timer.unref(); })]);
  stop();
  assert.deepEqual(notifications, ["Reminder — Reminder page: Due"]);
  const stopAgain = startReminders(() => [page], "reopened", () => assert.fail("acknowledged reminder repeated"));
  t.after(stopAgain);
  await new Promise(resolve => setTimeout(resolve, 30));
  stopAgain();
});

test("ordinary ampersands skip the reminder reader and a superseded worker result is discarded", async t => {
  const page = {
    id: "due", title: "Meeting", revision: "r1", syntax: { version: 1, variant: "notdown", extensions: {} },
    body: '<mention-date start="2000-01-01" reminder="2000-01-01T00:00:00Z">Due</mention-date>',
  } as Page;
  const plain = { ...page, id: "link", body: "[Search](https://example.org/?a=1&b=2) &amp; more" };
  const seen: string[] = [], notifications: string[] = [];
  let reading!: () => void, resume!: () => void;
  const started = new Promise<void>(resolve => { reading = resolve; });
  const gate = new Promise<void>(resolve => { resume = resolve; });
  const stop = startReminders(() => [plain, page], "updated", message => notifications.push(message), async candidate => {
    seen.push(candidate.id);
    const reminders = pageReminders(candidate);
    reading();
    await gate;
    return reminders;
  });
  t.after(stop);
  await started;
  page.revision = "r2";
  page.body = "Meeting cancelled";
  resume();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.deepEqual(seen, ["due"]);
  assert.deepEqual(notifications, []);
});
