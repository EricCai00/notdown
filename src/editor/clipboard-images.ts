import { Selection, TextSelection, type Transaction } from "prosemirror-state";
import { mediaFileMatches } from "../blocks/media-insert";
import { maxAttachmentBytes } from "../features/assets/upload";

const unreadable = "Could not read the clipboard image. Copy the image again or choose an image file.";

/** Read the paste event synchronously, while Chromium still grants access to its files. */
export function clipboardImageFiles(data: DataTransfer): File[] {
  let files = Array.from(data.files);
  if (!files.length) {
    files = Array.from(data.items).flatMap(item => {
      const file = item.kind === "file" && item.getAsFile();
      return file ? [file] : [];
    });
  }
  const images = files.filter(file => mediaFileMatches("image", file));
  const html = data.getData("text/html");
  if (!html) return images;
  if (!images.length && !/<img\b/i.test(html)) return [];

  // Keep formatted selections (including Notdown's own copied blocks) on the rich-text path.
  const template = document.createElement("template");
  template.innerHTML = html;
  const content = template.content;
  if (content.querySelector("[data-pm-slice]")) return [];
  content.querySelectorAll("style,script,title").forEach(node => node.remove());
  if (content.textContent?.trim()) return [];
  if (images.length) return images;

  const sources = Array.from(content.querySelectorAll("img[src]"), img => img.getAttribute("src")!.trim());
  if (!sources.length || !sources.every(src => /^(?:data|blob|file|cid):/i.test(src))) return [];
  return sources.map(src => {
    const header = /^data:image\/(png|jpeg|gif|webp|avif|bmp);base64,/i.exec(src);
    if (!header) throw new Error(unreadable);
    const base64 = src.slice(header[0].length).replace(/\s/g, "");
    if (base64.length > 4 * Math.ceil(maxAttachmentBytes / 3)) throw new Error("Attachments can be up to 15 MB.");
    let decoded: string;
    try { decoded = atob(base64); } catch { throw new Error(unreadable); }
    if (!decoded.length) throw new Error(unreadable);
    const bytes = new Uint8Array(decoded.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = decoded.charCodeAt(i);
    const type = header[1].toLowerCase();
    return new File([bytes], "image." + (type === "jpeg" ? "jpg" : type), { type: "image/" + type });
  });
}

/** Keep asynchronous pastes in order and attached to their original edit locations. */
export class ClipboardImagePastes {
  private targets = new Set<{ selection: Selection }>();
  private queue?: Promise<void>;

  add(selection: Selection, upload: () => Promise<string>, insert: (source: string, at: Selection) => void, onError: (error: unknown) => void) {
    const target = { selection };
    this.targets.add(target);
    const task = (this.queue ?? Promise.resolve()).then(async () => {
      const source = await upload();
      if (!this.targets.delete(target)) throw new Error("The paste location changed. The image is available in Attachments.");
      insert(source, target.selection);
    }).catch(onError).finally(() => {
      this.targets.delete(target);
      if (this.queue === task) this.queue = undefined;
    });
    this.queue = task;
  }

  map(tr: Transaction) {
    if (!tr.docChanged) return;
    const paste = tr.getMeta("clipboardImagePaste") as { at: Selection; end: Selection } | undefined;
    for (const target of this.targets) {
      const selection = target.selection;
      if (paste && selection.eq(paste.at)) {
        target.selection = paste.end;
      } else if (selection.empty && selection instanceof TextSelection) {
        // Typing while the upload runs belongs after the image.
        const mapped = tr.mapping.mapResult(selection.head, -1);
        if (mapped.deletedAcross) this.targets.delete(target);
        else target.selection = Selection.near(tr.doc.resolve(mapped.pos));
      } else {
        const mapped = selection.map(tr.doc, tr.mapping);
        if (selection.content().eq(mapped.content())) target.selection = mapped;
        else this.targets.delete(target);
      }
    }
  }

  reset() { this.targets.clear(); }
  async flush() { while (this.queue) await this.queue; }
}
