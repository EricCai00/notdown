import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import type { SyncRunLifecycle } from "../sync/service";

interface SyncExecution {
  start(): Promise<{ token: string }>;
  update(input: { token: string; phase: string; completed: number; total: number; attachmentsChecked: number; attachmentsTotal: number }): Promise<void>;
  finish(input: { token: string }): Promise<void>;
  addListener(event: "expired", callback: (event: { token: string }) => void): Promise<PluginListenerHandle>;
}
const execution = registerPlugin<SyncExecution>("NotdownSyncExecution");

/** Only an active shared-engine run owns the native service and CPU wake lock. */
export const nativeSyncRunLifecycle: SyncRunLifecycle = {
  async start() {
    let token: string | undefined, stopped = false, lastUpdate = 0, lastPhase = "", lastMessage = "";
    const expired = new Set<string>();
    const listener = await execution.addListener("expired", event => { expired.add(event.token); });
    try { token = (await execution.start()).token; }
    catch (error) { await listener.remove(); throw error; }
    return {
      update(progress) {
        if (stopped || expired.has(token!)) throw new Error("Android stopped this sync session. Open Notdown to resume safely.");
        const pulling = progress.phase === "reading" || progress.phase === "applying" || progress.phase === "preparing";
        const index = pulling ? progress.cloudCheckpoint : undefined;
        const phase = index ? "indexed" : progress.phase ?? "preparing";
        const completed = index?.checked ?? (phase === "uploading" ? progress.completed ?? 0 : progress.downloaded);
        const total = index?.total ?? (phase === "uploading" ? progress.total ?? 0 : 0);
        const details = { phase, completed, total, attachmentsChecked: index?.attachmentsChecked ?? 0, attachmentsTotal: index?.attachmentsTotal ?? 0 };
        const message = JSON.stringify(details);
        if (message === lastMessage || !index && phase === lastPhase && Date.now() - lastUpdate < 500) return;
        lastPhase = phase; lastMessage = message; lastUpdate = Date.now();
        void execution.update({ token: token!, ...details })
          .catch(() => { expired.add(token!); });
      },
      async finish() {
        stopped = true;
        try { await execution.finish({ token: token! }); } finally { await listener.remove(); }
      },
    };
  },
};
