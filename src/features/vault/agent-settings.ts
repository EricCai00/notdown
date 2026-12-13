import { setUIText, t } from "../../shared/i18n";

export async function mountAgentSettings(container: HTMLElement) {
  const bridge = window.notdownDesktop?.agentAccess;
  if (!bridge) return;
  const section = document.createElement("section");
  section.className = "settings-section";
  section.innerHTML = `<h3 data-i18n="AI assistants">AI assistants</h3>
    <p data-i18n="Allow local MCP clients to access saved notes in this knowledge base.">Allow local MCP clients to access saved notes in this knowledge base.</p>
    <label class="switch-row"><span data-i18n="Assistant access">Assistant access</span><select name="agent-access" disabled>
      <option value="off" data-i18n="Disabled">Disabled</option><option value="read" data-i18n="Read notes">Read notes</option>
      <option value="write" data-i18n="Read and write">Read and write</option></select></label>
    <div class="settings-actions"><button type="button" class="secondary-button" data-format="codex" data-i18n="Copy Codex configuration" disabled>Copy Codex configuration</button>
      <button type="button" class="secondary-button" data-format="mcp" data-i18n="Copy MCP configuration" disabled>Copy MCP configuration</button></div>
    <output aria-live="polite"></output>`;
  container.append(section);
  const select = section.querySelector("select")!, output = section.querySelector("output")!;
  const buttons = [...section.querySelectorAll("button")];
  let saved: "off" | "read" | "write" = "off";
  function render(busy = false) {
    select.disabled = busy;
    select.value = saved;
    for (const button of buttons) button.disabled = busy || saved === "off";
  }
  function failure(error: unknown) {
    output.removeAttribute("data-i18n");
    output.textContent = error instanceof Error ? t(error.message) : String(error);
  }
  try { saved = await bridge.get(); render(); } catch (error) { failure(error); return; }
  select.addEventListener("change", async () => {
    const mode = select.value as typeof saved;
    render(true);
    try { saved = await bridge.set(mode); setUIText(output, "Assistant access saved"); }
    catch (error) { failure(error); }
    finally { render(); }
  });
  for (const button of buttons) button.addEventListener("click", async () => {
    try { await bridge.copy(button.dataset.format as "codex" | "mcp"); setUIText(output, "Configuration copied"); }
    catch (error) { failure(error); }
  });
}
