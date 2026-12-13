import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { agentTools, type AgentTool } from "./agent-tools.js";

export type AgentAccess = "off" | "read" | "write";
export type AgentConnection = { id: string; name: string; access: "read" | "write"; origin: string; secret: string };
const vaultIdPattern = /^[0-9a-f]{32}$/;

export function defaultAgentDirectory() {
  const appData = process.platform === "win32" ? process.env.APPDATA ?? path.join(os.homedir(), "AppData", "Roaming")
    : process.platform === "darwin" ? path.join(os.homedir(), "Library", "Application Support") : process.env.XDG_CONFIG_HOME ?? path.join(os.homedir(), ".config");
  return path.join(appData, "Notdown", "agent-connections");
}

function descriptorPath(directory: string, id: string) {
  if (!vaultIdPattern.test(id)) throw new Error("Invalid paired vault ID.");
  return path.join(directory, id + ".json");
}
export async function readConnection(directory: string, id: string): Promise<AgentConnection | undefined> {
  const file = descriptorPath(directory, id);
  try {
    const stat = await fs.lstat(file);
    if (!stat.isFile() || stat.size > 16384) throw new Error("Invalid vault pairing file.");
    const value = JSON.parse(await fs.readFile(file, "utf8"));
    if (value?.id !== id || typeof value.name !== "string" || !["read", "write"].includes(value.access) ||
      typeof value.origin !== "string" || !/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(value.origin) || typeof value.secret !== "string" || !/^[0-9a-f]{64}$/.test(value.secret)) throw new Error("Invalid vault pairing file.");
    return value;
  } catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return; throw error; }
}

export async function knownConnections(directory: string) {
  let entries: string[];
  try { entries = await fs.readdir(directory); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
  const files = entries.filter(n => /^[0-9a-f]{32}\.json$/.test(n)).sort();
  const connections = await Promise.all(files.map(name => readConnection(directory, name.slice(0, -5))));
  return connections.filter((c): c is AgentConnection => !!c);
}

function proof(secret: string, challenge: string) {
  return createHmac("sha256", secret).update("Notdown MCP session " + challenge).digest("hex");
}
export async function verifyConnection(connection: AgentConnection, signal?: AbortSignal) {
  // Authenticate the current owner of a recycled loopback port before sending note content or credentials.
  const challenge = randomBytes(24).toString("hex");
  const response = await fetch(connection.origin + "/api/agent/identity", {
    headers: { "X-Notdown-Challenge": challenge }, redirect: "error", signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(2500)]) : AbortSignal.timeout(2500),
  });
  if (!response.ok || response.headers.get("X-Notdown-Proof") !== proof(connection.secret, challenge)) throw new Error("The paired vault is offline or its access changed.");
}

export function createAgentGrant(directory: string, root: string) {
  const canonical = process.platform === "win32" ? root.toLowerCase() : root;
  const id = createHash("sha256").update(canonical).digest("hex").slice(0, 32);
  const file = descriptorPath(directory, id);
  let origin = "", access: AgentAccess = "off", secret = "";
  let pending = Promise.resolve();
  function set(mode: AgentAccess) {
    if (!["off", "read", "write"].includes(mode) || !origin) throw new Error("Invalid agent access setting.");
    const change = pending.then(async () => {
      if (mode === "off") {
        secret = ""; access = "off";
        await fs.rm(file, { force: true });
      } else {
        const next = randomBytes(32).toString("hex");
        await fs.mkdir(directory, { recursive: true, mode: 0o700 });
        const temp = file + "." + randomBytes(8).toString("hex") + ".tmp";
        try {
          await fs.writeFile(temp, JSON.stringify({ id, name: path.basename(root), origin, access: mode, secret: next }), { flag: "wx", mode: 0o600 });
          await fs.rename(temp, file);
        } finally { await fs.rm(temp, { force: true }); }
        secret = next; access = mode;
      }
    });
    pending = change.catch(() => {});
    return change;
  }
  return {
    id, get access() { return access; }, set,
    async open(address: string) {
      origin = address;
      const previous = await readConnection(directory, id);
      if (previous) await set(previous.access);
    },
    identity(challenge: string | undefined) {
      return access !== "off" && challenge && /^[0-9a-f]{48}$/.test(challenge) ? proof(secret, challenge) : undefined;
    },
    permits(tool: AgentTool, authorization: string | undefined) {
      if (access === "off" || (access === "read" && agentTools[tool].access === "write")) return false;
      const expected = Buffer.from("Bearer " + secret), received = Buffer.from(authorization ?? "");
      return received.length === expected.length && timingSafeEqual(received, expected);
    },
  };
}
