import { setUIText } from "../shared/i18n";
import type { InternalReference } from "../document/internal-reference";
import { Compartment, EditorState, Prec } from "@codemirror/state";
import {
  EditorView,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
  scrollPastEnd,
} from "@codemirror/view";
import { defaultKeymap, indentWithTab } from "@codemirror/commands";
import { foldGutter, foldKeymap } from "@codemirror/language";
import { markdownSourceLanguage } from "./source-language";
import { BlockEditor } from "../editor/prosemirror-editor.js";
import { mediaInsertMarkdown } from "../blocks/media-insert";
import { insertFormats } from "../editor/insert-format";
import { inlineColorNames } from "../editor/inline-colors";
import { footnoteChoices, newFootnote, type FootnoteInput } from "../editor/footnotes";
import { editorSchema } from "../document/editor-schema";
import type { Page } from "../shared/types.js";
import { escape as escapeHtml } from "../shared/types.js";
import { DocumentSession, sourceEditorOffset, type TitleJoinLocation } from "./session.js";
import { renameDocumentPageSource } from "../features/metadata/pandoc-page-title";
import { extensionCategoryHeading } from "../catalog/extension-categories";
import {
  commandEnabled,
  dialectGroups,
  extensions,
  enabled,
  supportsOption,
  syntaxFormat,
  resetExtensions,
  pendingExtensions,
  pandocDefaults,
  type SyntaxConfig,
} from "./config.js";
import { parseClipboardMarkdown, parseNative, serializeNative } from "./codec.js";
import { mapScroll, type Anchor } from "../markdown-lab/scroll.js";
import "./workspace.css";
import "./products.css";
import { groupExtensions, extensionProvenanceHtml, pandocDefaultVersion, isBuiltInSyntax } from "../catalog/extension-provenance";
import "../catalog/extension-provenance.css";
import { RMarkdownRunner } from "./rmarkdown-runner";
import { RNotebookController } from "./r-notebook";

export type EditMode = "document" | "source" | "split";
const projectionDelay = 500;
interface Options {
  interactionMode?: "desktop" | "touch";
  canTouchDrag?: () => boolean;
  metadataHost?: HTMLElement;
  source: string;
  config: SyntaxConfig;
  mode: EditMode;
  pages: () => Page[];
  recentPages?: () => string[];
  currentPage?: () => Page | undefined;
  onChange(source: string, config: SyntaxConfig): void;
  onPageTitleChange?(title: string): void;
  titleField?: HTMLInputElement | HTMLTextAreaElement;
  onSavePage?: () => Promise<boolean>;
  onMode(mode: EditMode): void;
  onInsert(): void;
  uploadNote?: (file: File) => Promise<{ path: string }>;
  uploadAttachment?: (file: File) => Promise<{ path: string }>;
  onError(error: unknown): void;
  onOpenPage?: (id: string, reference?: InternalReference) => void;
  onCreatePage?: (title: string, parent: string | null) => Promise<Page | null>;
  onDeleteChildPages?: (ids: string[], isCurrent: () => boolean) => Promise<boolean>;
}
/** Both views share a source draft and a bounded history; mode changes only hide a projection. */
export class MarkdownWorkspace {
  readonly session: DocumentSession;
  readonly blocks: BlockEditor;
  readonly source: EditorView;
  activePane: "source" | "document" = "document";
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = false;
  private pendingSource = false;
  private projecting = false;
  private destroyed = false;
  private rMarkdown: RMarkdownRunner;
  private rNotebook: RNotebookController;
  private abort = new AbortController();
  private resize: ResizeObserver;
  private readonly scrollExtension = new Compartment();
  private scrollPane: "source" | "document" = "source";
  private mappingSource = "";
  private mappingConfig = "";
  private mappingOffsets = [0];
  private mappingDoc: ReturnType<typeof parseNative>;
  private syncFrame = 0;
  private expected: { pane: string; top: number } | undefined;
  private pageScroll: { outer: number; inner: number } | undefined;
  private readonly pagePane: HTMLElement;
  private readonly dialectSelect: HTMLSelectElement;
  private readonly extensionPanel: HTMLElement;
  constructor(
    readonly root: HTMLElement,
    private options: Options,
  ) {
    this.session = new DocumentSession(options.source, options.config);
    this.mappingDoc = this.session.snapshot.doc;
    root.className = "markdown-workspace";
    root.innerHTML = `<div class="editing-toolbar"><div class="editing-modes" role="group" aria-label="Editing view" data-i18n-aria-label="Editing view"><button type="button" data-mode="source" data-i18n="Source">Source</button><button type="button" data-mode="split" data-i18n="Split">Split</button><button type="button" data-mode="document" data-i18n="Page">Page</button></div><label class="dialect-label"><span data-i18n="Dialect">Dialect</span> <select aria-label="Markdown dialect" data-i18n-aria-label="Markdown dialect">${dialectGroups.map((group) => `<optgroup label="${group.label}">${group.dialects.map((v) => `<option value="${v.id}" ${v.native ? "" : "disabled"}>${v.label}</option>`).join("")}</optgroup>`).join("")}</select></label><details class="syntax-options"><summary data-i18n="Extensions">Extensions</summary><div class="syntax-options-panel"></div></details><label class="scroll-toggle"><input type="checkbox" checked aria-label="Sync scrolling" data-i18n-aria-label="Sync scrolling"><span data-i18n="Sync scrolling">Sync scrolling</span></label><span class="editing-state" aria-live="polite"></span></div><div class="editing-panes"><section class="source-pane" aria-label="Source pane" data-i18n-aria-label="Source pane"><div class="pane-title" data-i18n="Markdown source">Markdown source</div><div class="source-mount"></div></section><section class="page-pane" aria-label="Page pane" data-i18n-aria-label="Page pane"><div class="pane-title" data-i18n="Page · Editable">Page · Editable</div><div id="editor"></div></section></div>`;
    this.dialectSelect = root.querySelector(".dialect-label select")!;
    this.extensionPanel = root.querySelector(".syntax-options-panel")!;
    this.extensionPanel.innerHTML = `<div class="extension-search"><input type="search" aria-label="Search extensions" placeholder="Search by name, ID, or description" autocomplete="off" data-i18n-placeholder="Search by name, ID, or description" data-i18n-aria-label="Search extensions"><p class="extension-search-count" role="status"></p></div><div class="syntax-options-content"></div>`;
    this.pagePane = root.querySelector(".page-pane")!;
    const newline = options.source.match(/\r\n|\n|\r/)?.[0] ?? "\n";
    this.source = new EditorView({
      parent: root.querySelector(".source-mount")!,
      state: EditorState.create({
        doc: options.source,
        extensions: [
          lineNumbers(),
          drawSelection(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          markdownSourceLanguage(),
          foldGutter(),
          EditorView.lineWrapping,
          this.scrollExtension.of([]),
          EditorState.lineSeparator.of(newline),
          // Windows clipboard CRLF must not leave literal CR characters in
          // LF documents (or LF inside a single line of CRLF documents).
          EditorView.clipboardInputFilter.of((text, state) =>
            text.replace(/\r\n|\r|\n/g, state.lineBreak),
          ),
          EditorView.contentAttributes.of({
            id: "source-editor",
            "aria-label": "Markdown source",
            spellcheck: "false",
          }),
          Prec.high(
            EditorView.domEventHandlers({
              keydown: (event) => {
                if (event.key === "Backspace" && !event.isComposing && event.keyCode !== 229 &&
                    !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey && this.joinTitleFromSource()) {
                  event.preventDefault();
                  return true;
                }
                if (
                  !event.isComposing &&
                  !event.altKey &&
                  (event.ctrlKey || event.metaKey) &&
                  event.key.toLowerCase() === "z"
                ) {
                  event.preventDefault();
                  return this.history(event.shiftKey ? "redo" : "undo");
                }
                return false;
              },
              beforeinput: (event) => {
                if (event.inputType !== "deleteContentBackward" || !event.cancelable || event.isComposing || !this.joinTitleFromSource()) return false;
                event.preventDefault();
                return true;
              },
            }),
          ),
          keymap.of([
            {
              key: "Mod-z",
              run: () => this.history("undo"),
              shift: () => this.history("redo"),
            },
            { key: "Mod-y", run: () => this.history("redo") },
            indentWithTab,
            ...foldKeymap,
            ...defaultKeymap,
          ]),
          EditorView.updateListener.of((update) => {
            // CodeMirror refines estimated heights as wrapped lines enter its viewport.
            if (update.geometryChanged || update.viewportChanged)
              this.scheduleScroll();
            if (this.projecting || !update.docChanged) return;
            try {
              this.session.sourceChanged(update.state.sliceDoc(), true);
              this.scrollPane = "source";
              this.pending = true;
              this.blocks.setEditable(false);
              this.pagePane.setAttribute("aria-busy", "true");
              this.publish();
              clearTimeout(this.timer);
              this.timer = setTimeout(() => this.flush(), projectionDelay);
            } catch (error) {
              options.onError(error);
            }
          }),
          EditorView.domEventHandlers({
            focus: () => {
              this.flush();
              this.activePane = "source";
            },
            compositionend: () => {
              clearTimeout(this.timer);
              this.timer = setTimeout(() => this.flush(), projectionDelay);
            },
          }),
        ],
      }),
    });
    const upload = options.uploadAttachment;
    this.blocks = new BlockEditor(root.querySelector("#editor")!, {
      interactionMode: options.interactionMode,
      canTouchDrag: options.canTouchDrag,
      metadataHost: options.metadataHost,
      value: options.source,
      bodyFormat: syntaxFormat(options.config),
      pages: options.pages,
      recentPages: options.recentPages,
      currentPage: options.currentPage,
      onSavePage: options.onSavePage,
      onDropNotes: options.uploadNote && (async files => {
        const { config } = this.session.snapshot;
        const sources: string[] = [];
        for (const file of files) {
          const { path } = await options.uploadNote!(file);
          sources.push(mediaInsertMarkdown("handwriting", file.name, path, config));
        }
        return sources.join("");
      }),
      onPasteImages: upload && (async files => {
        const { config } = this.session.snapshot;
        const images: string[] = [];
        for (const file of files) {
          const { path } = await upload(file);
          images.push(mediaInsertMarkdown("image", file.name, path, config));
        }
        return images.join("");
      }),
      codec: this.codec(),
      onHistory: (direction) => this.history(direction),
      onJoinPageTitle: index => this.joinTitle({ index }),
      canCommand: (name) => commandEnabled(this.session.snapshot.config, name),
      onOpenPage: options.onOpenPage,
      onCreatePage: options.onCreatePage,
      onDeleteChildPages: options.onDeleteChildPages,
      onDocumentChange: (doc, isolateHistory) => {
        if (this.projecting) return;
        try {
          if (isolateHistory) this.session.breakHistory();
          this.session.documentChanged(doc);
          this.scrollPane = "document";
          if (isolateHistory) this.session.breakHistory();
          this.pendingSource = true;
          clearTimeout(this.timer);
          this.timer = setTimeout(() => this.flush(), projectionDelay);
          this.publish();
        } catch (error) {
          options.onError(error);
        }
      },
      onChange: () => {},
      onInsert: options.onInsert,
      onError: options.onError,
    });
    const { signal } = this.abort;
    this.source.dom.addEventListener("pointerdown", () => this.flush(), { signal, capture: true });
    this.pagePane.addEventListener(
      "focusin",
      () => {
        this.activePane = "document";
      },
      { signal },
    );
    this.pagePane.addEventListener("pointerdown", () => this.flush(), {
      signal,
      capture: true,
    });
    options.metadataHost?.addEventListener("pointerdown", () => this.flush(), { signal, capture: true });
    options.metadataHost?.addEventListener("focusin", () => { this.activePane = "document"; }, { signal });
    options.metadataHost?.closest("details")?.addEventListener("toggle", () => this.measureLayout(), { signal });
    root.querySelectorAll<HTMLButtonElement>("[data-mode]").forEach((button) =>
      button.addEventListener(
        "click",
        () => {
          const mode = button.dataset.mode as EditMode;
          void Promise.resolve(this.setMode(mode)).then(changed => { if (changed) options.onMode(mode); });
        },
        { signal },
      ),
    );
    this.dialectSelect.addEventListener(
      "change",
      (event) => {
        const variant = (event.target as HTMLSelectElement)
          .value as SyntaxConfig["variant"];
        this.configure({
          ...this.session.snapshot.config,
          variant,
          extensions: resetExtensions(this.session.snapshot.config),
        });
      },
      { signal },
    );
    this.extensionPanel.querySelector(".extension-search input")!.addEventListener(
      "input",
      () => this.controls(),
      { signal },
    );
    this.extensionPanel.addEventListener(
      "change",
      (event) => {
        const target = event.target as HTMLInputElement;
        if (!target.dataset.extension) return;
        const config = this.session.snapshot.config;
        this.configure({
          ...config,
          extensions: {
            ...config.extensions,
            [target.dataset.extension]: target.checked,
          },
        });
      },
      { signal },
    );
    this.extensionPanel.addEventListener(
      "click",
      (event) => {
        if ((event.target as Element).closest("[data-reset-extensions]"))
          this.configure({
            ...this.session.snapshot.config,
            extensions: resetExtensions(this.session.snapshot.config),
          });
      },
      { signal },
    );
    this.source.scrollDOM.addEventListener(
      "scroll",
      () => this.scroll("source"),
      { signal, passive: true },
    );
    this.pagePane.addEventListener("scroll", () => this.scroll("document"), {
      signal,
      passive: true,
    });
    this.pagePane.addEventListener(
      "load",
      () => this.scheduleScroll(),
      { signal, capture: true },
    );
    root.querySelector('[data-i18n-aria-label="Sync scrolling"]')!.addEventListener(
      "change", () => { this.expected = undefined; this.scheduleScroll(); }, { signal },
    );
    root.querySelector(".syntax-options")!.addEventListener(
      "toggle", () => this.positionExtensions(), { signal },
    );
    this.resize = new ResizeObserver(() => {
      this.scheduleScroll();
      this.positionExtensions();
    });
    this.resize.observe(this.pagePane);
    this.resize.observe(root.querySelector(".pm-document")!);
    this.resize.observe(root.querySelector(".editing-toolbar")!);
    this.resize.observe(root.querySelector(".dialect-label")!);
    window.addEventListener("resize", () => this.measureLayout(), { signal });
    this.rMarkdown = new RMarkdownRunner(root, () => this.capture());
    this.rNotebook = new RNotebookController(root, () => this.capture());
    this.controls();
    this.setMode(options.mode);
  }
  private codec() {
    const config = this.session.snapshot.config;
    return {
      parse: (text: string) => this.session.parse(text, config),
      parseClipboard: (text: string) => parseClipboardMarkdown(text, config),
      serialize: (doc: ReturnType<typeof parseNative>) =>
        serializeNative(doc, config),
      format: syntaxFormat(config),
    };
  }
  private controls() {
    const config = this.session.snapshot.config;
    this.root.dataset.variant = config.variant;
    this.rMarkdown?.update(this.session.snapshot);
    this.rNotebook?.update(this.session.snapshot);
    const panel = this.extensionPanel;
    const variantChanged = panel.dataset.variant !== config.variant;
    const query = panel.querySelector<HTMLInputElement>('.extension-search input')!.value.trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    const matches = (...values: string[]) => {
      const text = values.join(" ").toLowerCase();
      return terms.every(term => text.includes(term));
    };
    const available = extensions.filter(e => supportsOption(config, e.id) || isBuiltInSyntax(config.variant, e.id));
    const filtered = available.filter(e => matches(e.id, e.label, e.description));
    const pending = pendingExtensions(config);
    const filteredPending = pending.filter(name => matches(name));
    const count = filtered.length + filteredPending.length;
    panel.querySelector(".extension-search-count")!.textContent = `${count} of ${available.length + pending.length} extensions`;
    this.dialectSelect.value = config.variant;
    panel.querySelector(".syntax-options-content")!.innerHTML =
      `<p data-i18n="Changing rules reinterprets the source. Disabled custom blocks retain their original text and can be edited in source view.">Changing rules reinterprets the source. Disabled custom blocks retain their original text and can be edited in source view.</p><p>${config.variant === "notdown" ? "Notdown includes Notion-flavored Markdown syntax and enables all Notdown blocks by default. You can turn individual blocks off below." : "Dialect defaults follow the linked upstream specification. Notdown blocks are optional; choose the Notdown dialect to enable them by default."} ${escapeHtml(pandocDefaultVersion)} <span data-i18n="badges are comparison data only, not the defaults for other products. Built-in syntax is listed separately without switches.">badges are comparison data only, not the defaults for other products. Built-in syntax is listed separately without switches.</span></p>${groupExtensions(filtered, config.variant)
        .map(
          (group) =>
            `<section class="extension-group" data-extension-group="${group.id}"><h3>${group.label} <small>${group.entries.length}</small></h3>${group.entries
              .map(
                (ext, index) =>
                  (group.id === "other" ? extensionCategoryHeading(group.entries, index) : "") + (group.id === "builtin"
                    ? `<div class="extension-choice extension-builtin" data-builtin-extension="${ext.id}"><span><strong>${escapeHtml(ext.label)}</strong><code>${ext.id}</code>${extensionProvenanceHtml(config.variant, ext.id)}<small data-i18n="Built into this dialect · no configurable switch">Built into this dialect · no configurable switch</small><small>${escapeHtml(ext.description)}</small></span></div>`
                    : `<label class="extension-choice"><input type="checkbox" data-extension="${ext.id}" ${enabled(config, ext.id) ? "checked" : ""}><span><strong>${escapeHtml(ext.label)}</strong><code>${ext.id}</code>${extensionProvenanceHtml(config.variant, ext.id)}<small>${escapeHtml(ext.description)}</small></span></label>`),
              )
              .join("")}</section>`,
        )
        .join(
          "",
        )}${count ? "" : `<p class="extension-search-empty" data-i18n="No matching extensions. Try another search.">No matching extensions. Try another search.</p>`}<button type="button" data-reset-extensions data-i18n="Reset dialect defaults">Reset dialect defaults</button>${filteredPending.length
          ? `<section class="pending-extensions"><h3><span data-i18n="Extensions not yet implemented natively (">Extensions not yet implemented natively (</span>${filteredPending.length})</h3><p data-i18n="These extensions are not active. Their configuration and source are preserved. Compare full Pandoc parsing in Markdown Lab.">These extensions are not active. Their configuration and source are preserved. Compare full Pandoc parsing in Markdown Lab.</p>${filteredPending
              .map(
                (name) =>
                  `<div><code>${escapeHtml(name)}</code> · ${(config.extensions[name] ?? pandocDefaults[config.variant][name]) ? "Enabled in config (not implemented)" : "Disabled in config"}</div>`,
              )
              .join("")}</section>`
          : ""}<p><span data-i18n="Available extensions depend on the dialect. The native reader does not fully reproduce Pandoc.">Available extensions depend on the dialect. The native reader does not fully reproduce Pandoc.</span> ${config.variant === "markdown_github" ? "Pandoc has deprecated the legacy GitHub reader. Use GFM for new GitHub documents. " : ""}<span data-i18n="See Markdown Lab for full Pandoc comparison.">See Markdown Lab for full Pandoc comparison.</span></p>`;
    panel.dataset.variant = config.variant;
    if (variantChanged) panel.scrollTop = 0;
  }
  private publish() {
    this.rMarkdown?.update(this.session.snapshot);
    this.rNotebook?.update(this.session.snapshot);
    this.scheduleScroll();
    this.root.querySelector(".editing-state")!.textContent = this.pending
      ? "Updating page…"
      : "Editing locally";
    this.options.onChange(
      this.session.snapshot.source,
      this.session.snapshot.config,
    );
  }
  openSyntaxSetting(setting: "dialect" | "extensions", dialog: HTMLDialogElement) {
    const menu = this.root.querySelector<HTMLDetailsElement>(".syntax-options")!;
    menu.open = false;
    const dialect = setting === "dialect";
    const owner = dialect ? this.root.querySelector(".dialect-label")! : menu;
    const control = dialect ? this.dialectSelect : this.extensionPanel;
    dialog.classList.add("markdown-settings-dialog");
    dialog.append(control);
    const close = () => dialog.close();
    this.abort.signal.addEventListener("abort", close, { once: true });
    dialog.addEventListener("close", () => {
      if (control.parentElement === dialog) owner.append(control);
      this.abort.signal.removeEventListener("abort", close);
    }, { once: true });
    (dialect ? this.dialectSelect : this.extensionPanel.querySelector<HTMLInputElement>("input[type=search]")!).focus();
  }
  private syncSource() {
    const text = this.session.snapshot.source.replace(/\r\n|\r/g, "\n"),
      old = this.source.state.doc.toString();
    if (text === old) return;
    let from = 0;
    while (from < old.length && from < text.length && old[from] === text[from])
      from++;
    let a = old.length,
      b = text.length;
    while (a > from && b > from && old[a - 1] === text[b - 1]) {
      a--;
      b--;
    }
    this.projecting = true;
    try {
      this.source.dispatch({
        changes: { from, to: a, insert: text.slice(from, b) },
      });
    } finally {
      this.projecting = false;
    }
  }
  flush() {
    if (this.destroyed || (!this.pending && !this.pendingSource)) return;
    if (this.source.composing || this.blocks.isComposing()) {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.flush(), projectionDelay);
      return;
    }
    clearTimeout(this.timer);
    try {
      if (this.pendingSource) {
        this.syncSource();
        this.pendingSource = false;
        this.scheduleScroll();
        return;
      }
      this.session.project();
      this.blocks.replaceDocument(this.session.snapshot.doc);
      this.pending = false;
      this.blocks.setEditable(true);
      this.pagePane.setAttribute("aria-busy", "false");
      this.scheduleScroll();
      setUIText(this.root.querySelector(".editing-state")!, "Editing locally");
    } catch (error) {
      this.options.onError(error);
    }
  }
  capture() {
    this.flush();
    if (!this.pending) {
      this.blocks.getValue();
      this.session.documentChanged(this.blocks.getDocument());
      this.flush();
    }
    return this.session.snapshot;
  }
  history(direction: "undo" | "redo") {
    this.flush();
    if (this.pending || this.blocks.isComposing()) return true;
    const edit = this.session.titleEditFor(direction), field = this.options.titleField;
    const restoreTitle = edit && field && !field.readOnly && field.value === (direction === "undo" ? edit.after : edit.before);
    if (this.session[direction]()) {
      if (restoreTitle) this.options.onPageTitleChange?.(direction === "undo" ? edit.before : edit.after);
      this.blocks.setCodec(this.codec());
      this.blocks.replaceDocument(this.session.snapshot.doc);
      this.syncSource();
      this.controls();
      this.publish();
      if (restoreTitle) {
        if ((direction === "undo") === (edit.kind === "join")) this.focusTitleParagraph(edit);
        else this.focusTitle(field, edit.caret);
      }
    }
    return true;
  }
  private focusTitle(field: HTMLInputElement | HTMLTextAreaElement, caret: number) {
    field.focus();
    field.setSelectionRange(caret, caret);
  }
  private focusTitleParagraph(boundary: { index: number; sourceOffset: number; sourceEnd: number }) {
    if (this.root.dataset.mode === "source") {
      const { source } = this.session.snapshot;
      this.source.dispatch({ selection: { anchor: sourceEditorOffset(source, boundary.sourceOffset),
        head: sourceEditorOffset(source, boundary.sourceEnd) }, scrollIntoView: true });
      this.source.focus();
    } else this.blocks.focusParagraphStart(boundary.index);
  }
  private joinTitleFromSource() {
    const { selection } = this.source.state;
    // Inside a source line, Backspace edits the literal Markdown. The title
    // splitter can also place the caret inside an explicit paragraph tag.
    if (selection.main.from > 0 && this.session.snapshot.titleEdit?.kind !== "split") return false;
    return selection.ranges.length === 1 && this.joinTitle({ from: selection.main.from, to: selection.main.to });
  }
  private applyTitleEdit(title: string) {
    this.options.onPageTitleChange?.(title);
    this.blocks.replaceDocument(this.session.snapshot.doc);
    this.syncSource();
    this.publish();
  }
  private joinTitle(location?: TitleJoinLocation) {
    const field = this.options.titleField;
    if (this.destroyed || !field || field.readOnly || field.disabled || !field.isConnected ||
        this.blocks.isComposing() || this.source.composing) return false;
    try {
      // The block key handler already flushed its DOM observer. Other entry
      // points may still have source input waiting for a visual projection.
      if (!location || !("index" in location)) this.capture();
      if (this.pending) return false;
      const previous = this.session.snapshot;
      const edit = this.session.joinPageTitle(field.value, location, field instanceof HTMLInputElement);
      if (!edit) return false;
      if (previous !== this.session.snapshot) this.applyTitleEdit(edit.after);
      this.focusTitle(field, edit.caret);
    } catch (error) { this.options.onError(error); }
    return true;
  }
  handleTitleInput(event: KeyboardEvent | InputEvent, field: HTMLInputElement | HTMLTextAreaElement) {
    if (event.isComposing || field.readOnly || field.disabled) return;
    let inputType: string;
    if (event instanceof KeyboardEvent) {
      if (event.keyCode === 229) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === "z" || key === "y")) {
        inputType = key === "y" || event.shiftKey ? "historyRedo" : "historyUndo";
      } else {
        if (key === "enter") event.preventDefault();
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
        if (key === "enter") inputType = "insertParagraph";
        else if (key === "delete") inputType = "deleteContentForward";
        else return;
      }
    } else {
      if (!event.cancelable) return;
      inputType = event.inputType;
    }
    if (inputType === "historyUndo" || inputType === "historyRedo") {
      const history = inputType === "historyUndo" ? "undo" : "redo";
      const edit = this.session.titleEditFor(history);
      if (edit && field.value === (history === "undo" ? edit.after : edit.before)) {
        event.preventDefault();
        this.history(history);
      }
      return;
    }
    if (inputType === "deleteContentForward") {
      if (field.selectionStart === field.value.length && field.selectionEnd === field.selectionStart && this.joinTitle()) event.preventDefault();
      return;
    }
    if (inputType !== "insertParagraph" && inputType !== "insertLineBreak") return;
    event.preventDefault();
    this.capture();
    if (this.pending || this.source.composing || this.blocks.isComposing()) return;
    try {
      const before = field.value, head = before.slice(0, field.selectionStart ?? before.length);
      const after = head.trim() ? head : field.placeholder || "Untitled page";
      const tail = before.slice(field.selectionEnd ?? before.length);
      const boundary = this.session.splitPageTitle(before, after, tail, head.length);
      this.applyTitleEdit(after);
      this.focusTitleParagraph(boundary);
    } catch (error) { this.options.onError(error); }
  }
  setPageTitle(title: string) {
    this.capture();
    if (this.pending || this.blocks.isComposing()) return;
    const { source, config } = this.session.snapshot;
    const renamed = renameDocumentPageSource(source, config, title);
    if (renamed === source) return;
    this.session.sourceChanged(renamed);
    this.blocks.replaceDocument(this.session.snapshot.doc);
    this.syncSource();
    this.publish();
  }
  configure(config: SyntaxConfig) {
    if (this.blocks.databaseViewsDirty) {
      void this.blocks.flushDatabaseViews().then(ok => { if (ok && !this.destroyed) this.configure(config); else if (!this.destroyed) this.controls(); });
      return;
    }
    this.capture();
    if (this.pending || this.blocks.isComposing()) return;
    try {
      this.session.configure(config);
      this.blocks.setCodec(this.codec());
      this.blocks.replaceDocument(this.session.snapshot.doc);
      this.syncSource();
      this.controls();
      this.publish();
    } catch (error) {
      this.options.onError(error);
    }
  }
  setMode(mode: EditMode): boolean | Promise<boolean> {
    if (this.blocks.databaseViewsDirty) return this.blocks.flushDatabaseViews().then(ok => ok && !this.destroyed ? this.setMode(mode) : false);
    this.capture();
    const previous = this.root.dataset.mode;
    const location =
      mode === "source" &&
      (previous === "document" || (previous === "split" && this.activePane === "document"))
        ? this.pageSourcePosition()
        : undefined;
    const main = this.root.closest<HTMLElement>("#main");
    if (mode === "source" && previous && previous !== "source")
      this.pageScroll = {
        outer: main?.scrollTop ?? 0,
        inner: this.pagePane.scrollTop,
      };
    cancelAnimationFrame(this.syncFrame);
    this.expected = undefined;
    this.session.breakHistory();
    this.root.dataset.mode = mode;
    this.root
      .querySelectorAll<HTMLButtonElement>("[data-mode]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.mode === mode)),
      );
    this.source.dispatch({
      effects: this.scrollExtension.reconfigure(mode === "split" ? scrollPastEnd() : []),
    });
    if (previous === "source" && mode !== "source" && this.pageScroll) {
      if (mode === "document")
        main?.scrollTo({ top: this.pageScroll.outer, behavior: "instant" });
      this.pagePane.scrollTop = this.pageScroll.inner;
    }
    if (mode !== "document" && main) {
      // Size for the destination first so short pages have enough scroll range.
      const panes = this.root.querySelector(".editing-panes")!;
      this.measureLayout(
        main.getBoundingClientRect().top +
        panes.getBoundingClientRect().top - this.root.getBoundingClientRect().top,
      );
      main.scrollTo({
        top: main.scrollTop + this.root.getBoundingClientRect().top - main.getBoundingClientRect().top,
        behavior: "instant",
      });
    } else {
      this.measureLayout();
    }
    this.source.requestMeasure();
    if (location !== undefined) {
      this.source.dispatch({
        selection: { anchor: location },
        effects: EditorView.scrollIntoView(location, { y: "center" }),
      });
    }
    return true;
  }
  /** Locate the visible caret or reading block before hiding the page projection. */
  private pageSourcePosition(): number | undefined {
    const main = this.root.closest<HTMLElement>("#main")?.getBoundingClientRect();
    const pane = this.pagePane.getBoundingClientRect();
    const top = Math.max(0, main?.top ?? 0, pane.top);
    const bottom = Math.min(window.innerHeight, main?.bottom ?? window.innerHeight, pane.bottom);
    if (bottom <= top) return;
    const blocks = this.blocks.sourceBlocks(this.sourceMapping());
    const elements = blocks.map(block => block.element);
    let index = -1;
    // Ignore the clipped tail of the previous block at the very top edge.
    let y = top + Math.min(12, (bottom - top) / 2);
    const selection = window.getSelection();
    if (selection?.focusNode && this.activePane === "document") {
      const selected = elements.findIndex(element => element.contains(selection.focusNode));
      if (selected >= 0) {
        const range = document.createRange();
        range.setStart(selection.focusNode, selection.focusOffset);
        range.collapse(true);
        const caret = range.getBoundingClientRect();
        if (caret.height && caret.top >= top && caret.bottom <= bottom) {
          index = selected;
          y = caret.top;
        }
      }
    }
    // A stale caret above/below the viewport must not override manual scrolling.
    if (index < 0) {
      let nearestTop = Infinity;
      // Footnotes can be displayed after the body regardless of source order.
      elements.forEach((element, candidate) => {
        const rect = element.getBoundingClientRect();
        if (rect.height > 0 && rect.bottom > y && rect.top < bottom && rect.top < nearestTop) {
          index = candidate;
          nearestTop = rect.top;
        }
      });
    }
    if (index < 0) return;
    const node = blocks[index].node;
    const start = node.attrs.sourceStart, end = node.attrs.sourceEnd;
    if (typeof start !== "number" || typeof end !== "number") return;
    const rect = elements[index].getBoundingClientRect();
    const fraction = Math.max(0, Math.min(1, (y - rect.top) / Math.max(1, rect.height)));
    // Source ranges use file offsets; CodeMirror counts every newline as one unit.
    const from = this.mappingSource.slice(0, start).replace(/\r\n|\r/g, "\n").length;
    const text = this.mappingSource.slice(start, end).replace(/\r\n|\r/g, "\n").replace(/\n+$/, "");
    const lines = text.split("\n");
    const line = Math.min(lines.length - 1, Math.floor(fraction * lines.length));
    const offset = lines.slice(0, line).reduce((sum, value) => sum + value.length + 1, 0);
    return Math.min(this.source.state.doc.length, from + offset);
  }
  private positionExtensions() {
    const menu = this.root.querySelector<HTMLDetailsElement>(".syntax-options")!;
    if (!menu.open) return;
    const panel = this.extensionPanel;
    if (panel.parentElement !== menu) return;
    const anchor = menu.getBoundingClientRect();
    const width = panel.getBoundingClientRect().width;
    // CSS keeps the panel attached to the button; only shift it at viewport edges.
    const right = Math.max(width + 8, Math.min(anchor.right, document.documentElement.clientWidth - 8));
    panel.style.setProperty("--syntax-panel-right", `${anchor.right - right}px`);
  }
  private measureLayout(paneTop?: number) {
    this.positionExtensions();
    if (this.root.dataset.mode === "document") return;
    const top = paneTop ?? this.root
      .querySelector(".editing-panes")!
      .getBoundingClientRect().top;
    this.root.style.setProperty(
      "--editing-height",
      // Reserve 30px for the pane title and keep a generous editor below tall page headers.
      `${Math.max(450, window.innerHeight * 0.7 + 30, window.innerHeight - top - 24)}px`,
    );
    this.scheduleScroll();
  }
  insertFootnote(input: FootnoteInput) {
    if (!commandEnabled(this.session.snapshot.config, "footnote")) return;
    this.capture();
    if (this.activePane === "source") {
      const state = this.source.state, doc = this.session.snapshot.doc;
      if ("text" in input && !input.text.trim()) return;
      if ("label" in input && !footnoteChoices(doc).some(note => note.label === input.label)) return;
      const note = "text" in input ? newFootnote(doc, input.text) : null;
      const label = note?.attrs.label ?? (input as { label: string }).label;
      const reference = `[^${label}]`, newline = state.lineBreak;
      const definition = note ? newline + newline + serializeNative(editorSchema.nodes["doc"].create(null, note), this.session.snapshot.config).replace(/\r\n|\r|\n/g, newline) + newline : "";
      const { from, to } = state.selection.main;
      this.source.dispatch({
        changes: to === state.doc.length
          ? { from, to, insert: reference + definition }
          : [{ from, to, insert: reference }, { from: state.doc.length, insert: definition }],
        selection: { anchor: from + reference.length },
      });
      this.source.focus();
    } else {
      this.flush();
      this.blocks.insertFootnote(input);
    }
  }

  insertInlineObject(value: import("../document/inline-objects").InlineInsertion) {
    this.capture();
    if (this.activePane === "source") {
      const state = this.source.state, { from, to } = state.selection.main;
      const definition = value.definition ? state.lineBreak + state.lineBreak + value.definition + state.lineBreak : "";
      this.source.dispatch({
        changes: to === state.doc.length ? { from, to, insert: value.inline + definition }
          : [{ from, to, insert: value.inline }, ...(definition ? [{ from: state.doc.length, insert: definition }] : [])],
        selection: { anchor: from + value.inline.length },
      });
      this.source.focus();
    } else {
      this.flush();
      this.blocks.insertInlineObject(value);
    }
  }

  insertFormat(id: string, color?: string) {
    if (color !== undefined && !inlineColorNames.some(name => name === color)) return;
    const base = insertFormats[id];
    const format = base && color && (id === "color" || id === "background")
      ? { ...base, before: `<span color="${color}${id === "background" ? "_bg" : ""}">` }
      : base && id === "underline" && this.session.snapshot.config.notionVersion === "v2"
        ? { ...base, before: "<u>", after: "</u>" } : base;
    if (!format || !commandEnabled(this.session.snapshot.config, id)) return;
    if (this.activePane === "source") {
      const { from, to } = this.source.state.selection.main;
      const text = this.source.state.sliceDoc(from, to);
      this.source.dispatch({ changes: { from, to, insert: format.before + text + format.after },
        selection: { anchor: from + format.before.length, head: to + format.before.length } });
      this.source.focus();
    } else {
      this.flush();
      this.blocks.insertFormat(id);
    }
  }

  /** Incorporate a source returned by this window's successful save without resetting the caret. */
  applySavedSource(source: string) {
    this.flush();
    if (!this.session.sourceChanged(source)) return;
    this.syncSource();
    this.blocks.replaceDocument(this.session.snapshot.doc);
    this.pending = false; this.pendingSource = false;
  }
  insert(text: string) {
    if (this.activePane === "source") {
      this.source.dispatch(this.source.state.replaceSelection(text));
      this.source.focus();
    } else {
      this.flush();
      this.blocks.insertValue(text);
    }
  }
  private anchors(): { points: Anchor[]; pagePadding: number } {
    const points: Anchor[] = [{ source: 0, preview: 0 }];
    let lastBottom = -Infinity, lastHeight = 30;
    this.sourceMapping();
    const offsets = this.mappingOffsets;
    const blocks = this.blocks.sourceBlocks(this.mappingDoc);
    const inset =
      this.source.documentTop -
      this.source.scrollDOM.getBoundingClientRect().top +
      this.source.scrollDOM.scrollTop;
    const pageTop = this.pagePane.getBoundingClientRect().top;
    const lineAt = (offset: number) => {
      let low = 0, high = offsets.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (offsets[mid] <= offset) low = mid + 1;
        else high = mid;
      }
      return this.source.lineBlockAt(
        this.source.state.doc.line(Math.max(1, Math.min(low, this.source.state.doc.lines))).from,
      );
    };
    blocks.forEach(({ node, element }) => {
        const start = node.attrs.sourceStart, end = node.attrs.sourceEnd;
        if (typeof start !== "number" || typeof end !== "number" || !element.getClientRects().length)
          return;
        const rect = element.getBoundingClientRect();
        if (!rect.height) return;
        if (rect.bottom > lastBottom) {
          lastBottom = rect.bottom;
          lastHeight = rect.height;
        }
        const source = inset + lineAt(start).top;
        const preview = rect.top - pageTop + this.pagePane.scrollTop;
        const previous = points.at(-1)!;
        // Keep all content anchors, including blocks below either scroll limit.
        // Hidden/reordered blocks cannot supply a monotonic pair of anchors.
        if (source < previous.source || preview < previous.preview) return;
        points.push({ source, preview });
        // Ends map text to text and source separators to gaps, even when a
        // large source block renders as a compact surface.
        points.push({
          source: inset + lineAt(Math.max(start, end - 1)).bottom,
          preview: rect.bottom - pageTop + this.pagePane.scrollTop,
        });
      });
    // End padding only provides room to bring the final block to the top.
    // It must not scroll the other pane past that block into empty space.
    if (points.length > 1) {
      const end = points.at(-1)!, start = points.at(-2)!;
      end.source = Math.max(start.source, end.source - 1);
      end.preview = Math.max(start.preview, end.preview - 1);
    }
    const document = this.root.querySelector<HTMLElement>(".pm-document")!;
    const padding = Number.parseFloat(getComputedStyle(document).paddingBottom) || 0;
    // Include trailing layout space outside the document too (editor controls
    // and caret space). Round scrollHeight's integer geometry to avoid a
    // subpixel padding/resize feedback loop.
    const trailing = Number.isFinite(lastBottom)
      ? Math.max(0, Math.round(this.pagePane.scrollHeight -
          (lastBottom - pageTop + this.pagePane.scrollTop) - padding))
      : 0;
    return {
      points,
      pagePadding: Math.max(0, this.pagePane.clientHeight - Math.min(30, lastHeight) - trailing),
    };
  }
  private sourceMapping() {
    const configKey = JSON.stringify(this.session.snapshot.config);
    if (this.mappingSource !== this.session.snapshot.source || this.mappingConfig !== configKey) {
      this.mappingSource = this.session.snapshot.source;
      this.mappingConfig = configKey;
      this.mappingDoc = parseNative(this.mappingSource, this.session.snapshot.config);
      this.mappingOffsets = [0];
      for (const match of this.mappingSource.matchAll(/\r\n|\r|\n/g))
        this.mappingOffsets.push(match.index + match[0].length);
    }
    return this.mappingDoc;
  }
  private canSyncScroll() {
    return !this.destroyed && !this.pending && !this.pendingSource && this.root.dataset.mode === "split" &&
      (this.root.querySelector('[data-i18n-aria-label="Sync scrolling"]') as HTMLInputElement).checked;
  }
  private scroll(pane: "source" | "document") {
    // Remember manual scrolling while sync is disabled, so re-enabling it
    // follows the pane the user just read instead of restoring an old offset.
    if (this.destroyed || this.pending || this.pendingSource || this.root.dataset.mode !== "split") return;
    const from = pane === "source" ? this.source.scrollDOM : this.pagePane;
    if (
      this.expected?.pane === pane &&
      Math.abs(from.scrollTop - this.expected.top) < 2
    ) {
      return;
    }
    this.expected = undefined;
    this.scrollPane = pane;
    this.scheduleScroll();
  }
  private scheduleScroll() {
    if (!this.canSyncScroll()) return;
    cancelAnimationFrame(this.syncFrame);
    this.syncFrame = requestAnimationFrame(() => {
      if (!this.canSyncScroll()) return;
      // Read after CodeMirror has measured its viewport, not while its line
      // heights still describe the previous viewport.
      this.source.requestMeasure({
        key: this,
        read: () => {
          if (!this.canSyncScroll()) return;
          const pane = this.scrollPane;
          const from = pane === "source" ? this.source.scrollDOM : this.pagePane;
          const to = pane === "source" ? this.pagePane : this.source.scrollDOM;
          try {
            const { points, pagePadding } = this.anchors();
            const target = mapScroll(points, from.scrollTop, pane === "source" ? "source" : "preview");
            return { pane, to, pagePadding, top: Math.max(0, Math.min(target, to.scrollHeight - to.clientHeight)) };
          } catch (error) {
            this.options.onError(error);
          }
        },
        write: (result) => {
          if (!result || !this.canSyncScroll() || result.pane !== this.scrollPane) return;
          const { to, top, pane, pagePadding } = result;
          const padding = `${pagePadding}px`;
          if (this.pagePane.style.getPropertyValue("--page-scroll-padding") !== padding) {
            // A short final block (for example a divider) must also reach the
            // top, while a tall final block retains a visible line at the end.
            this.pagePane.style.setProperty("--page-scroll-padding", padding);
            this.scheduleScroll();
            return;
          }
          if (Math.abs(to.scrollTop - top) < 1) return;
          this.expected = { pane: pane === "source" ? "document" : "source", top };
          to.scrollTop = top;
        },
      });
    });
  }
  destroy() {
    this.capture();
    this.rMarkdown.destroy();
    this.rNotebook.destroy();
    this.destroyed = true;
    clearTimeout(this.timer);
    cancelAnimationFrame(this.syncFrame);
    this.abort.abort();
    this.resize.disconnect();
    this.source.destroy();
    this.blocks.destroy();
  }
}
