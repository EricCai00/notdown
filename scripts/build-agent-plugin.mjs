import { build } from "esbuild";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const marketplace = path.join(root, ".run", "agent-marketplace");
const plugin = path.join(marketplace, "plugins", "notdown");
const json = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + "\n");
await cp(path.join(root, "src/integrations/notdown-agent"), plugin, { recursive: true });
await mkdir(path.join(plugin, "assets"), { recursive: true });
await cp(path.join(root, "src/assets/notdown-icon.png"), path.join(plugin, "assets/notdown-icon.png"));
const manifest = JSON.parse(await readFile(path.join(plugin, "plugin.json"), "utf8"));
const { mcpServers } = JSON.parse(await readFile(path.join(plugin, "mcp.json"), "utf8"));
await mkdir(path.join(plugin, ".codex-plugin"), { recursive: true });
await json(path.join(plugin, ".codex-plugin/plugin.json"), {
  name: manifest.name, version: manifest.version, description: manifest.description, interface: manifest.extensions["com.openai"].interface,
  skills: "./skills/", mcpServers: "./.mcp.json",
});
await json(path.join(plugin, ".mcp.json"), { mcpServers });
await mkdir(path.join(marketplace, ".agents/plugins"), { recursive: true });
await json(path.join(marketplace, ".agents/plugins/marketplace.json"), {
  name: "notdown-local", interface: { displayName: "Notdown" },
  plugins: [{ name: "notdown", source: { source: "local", path: "./plugins/notdown" }, policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" }, category: "Productivity" }],
});
await build({
  entryPoints: [path.join(root, "server/mcp.ts")], outfile: path.join(plugin, "server/mcp.mjs"),
  bundle: true, format: "esm", platform: "node", target: "node24",
  banner: { js: 'import { createRequire as __createRequire } from "node:module"; const require = __createRequire(import.meta.url);' },
});
console.log("Built local Notdown plugin at", marketplace);
