import { api } from "../../shared/types";
import { t } from "../../shared/i18n";
import { maxNoteBytes, noteContentType } from "./archive";

export async function uploadNote(file: File) {
  if (file.size > maxNoteBytes)
    throw new Error(t("Notability files must be at most 80 MiB."));
  return api<{ path: string }>(
    "/import/notability/file?name=" + encodeURIComponent(file.name),
    {
      method: "POST",
      body: file,
      headers: { "Content-Type": noteContentType },
    },
  );
}

export function openNoteImport(
  save: () => Promise<boolean>,
  complete: (ids: string[]) => Promise<void>,
) {
  const dialog = document.createElement("dialog");
  dialog.className = "import-dialog";
  dialog.setAttribute("aria-label", t("Import Notability notes"));
  dialog.innerHTML = `<h2>${t("Import Notability notes")}</h2>
    <p>${t("Each note becomes a page. To insert a block, drop a .note file into an open page.")}</p>
    <label>${t("Choose .note files")}<input type="file" accept=".note" multiple></label>
    <label>${t("Choose a folder")}<input type="file" webkitdirectory multiple></label>
    <p role="status"></p><footer><button type="button">${t("Cancel")}</button><button type="button" disabled>${t("Import copies")}</button></footer>`;
  document.body.append(dialog);
  const inputs = Array.from(dialog.querySelectorAll("input"));
  const [cancel, commit] = dialog.querySelectorAll("button");
  const status = dialog.querySelector<HTMLElement>('[role="status"]')!;
  let files: File[] = [],
    busy = false;
  for (const input of inputs)
    input.onchange = () => {
      for (const other of inputs) if (input !== other) other.value = "";
      files = Array.from(input.files || []).filter(
        (f) =>
          /\.note$/i.test(f.name) &&
          !f.webkitRelativePath.split("/").some((p) => p.startsWith(".")),
      );
      commit.disabled = !files.length || files.length > 2000;
      status.textContent = t(
        "{count} Notability files selected (up to 2000).",
        { count: files.length },
      );
    };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = (event) => {
    if (busy) event.preventDefault();
  };
  dialog.onclose = () => dialog.remove();
  commit.onclick = async () => {
    if (busy || !files.length) return;
    busy = true;
    for (const el of [...inputs, cancel, commit]) el.disabled = true;
    try {
      if (!(await save()))
        throw new Error(
          t("Save or resolve the current page conflict before importing."),
        );
      const notes = [];
      for (const file of files) {
        status.textContent = `${notes.length + 1} / ${files.length} · ${file.name}`;
        try {
          const { path } = await uploadNote(file);
          notes.push({
            path:
              file.webkitRelativePath.split("/").slice(1).join("/") ||
              file.name,
            asset: path,
          });
        } catch (error) {
          throw new Error(
            file.name +
              " — " +
              (error instanceof Error ? error.message : String(error)),
          );
        }
      }
      const folder = files[0].webkitRelativePath.split("/")[0] || null;
      const result = await api<{ pageIds: string[] }>(
        "/import/notability/pages",
        { method: "POST", body: JSON.stringify({ folder, notes }) },
      );
      await complete(result.pageIds);
      dialog.close();
    } catch (error) {
      status.textContent =
        error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
      for (const el of [...inputs, cancel, commit]) el.disabled = false;
    }
  };
  dialog.showModal();
}
