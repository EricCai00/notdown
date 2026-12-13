import { DOMSerializer, type Node as PMNode } from "prosemirror-model";
import type { EditorView, NodeView } from "prosemirror-view";
import { collapseTouchToolbar } from "./touch-block-toolbar";
import { closeHistory } from "prosemirror-history";
import { createElement, Check, ChevronDown, Copy, CornerDownLeft, Ellipsis, X, type IconNode } from "lucide";
import { codeCaption } from "../document/code-caption";
import { codeLanguage, codeLanguageLabel, filterCodeLanguages } from "./code-languages";
import { rememberCodeLanguage } from "./code-input-preferences";
import "./code-block.css";

const codeBlockViews = new WeakMap<HTMLElement, CodeBlockView>();

export function refreshCodeBlockViews(view: EditorView) {
  view.dom.querySelectorAll<HTMLElement>(".pm-code-block").forEach(dom => codeBlockViews.get(dom)?.refreshEditable());
}

const icon = (glyph: IconNode) => createElement(glyph, {
  width: 16, height: 16, "stroke-width": 1.8, "aria-hidden": "true",
});

function button(label: string, glyph: IconNode): HTMLButtonElement {
  const element = document.createElement("button");
  element.type = "button";
  element.title = label;
  element.setAttribute("aria-label", label);
  element.append(icon(glyph));
  return element;
}

/** Toolbar and caption are outside contentDOM, so code stays one ProseMirror text node. */
export class CodeBlockView implements NodeView {
  readonly dom = document.createElement("div");
  readonly contentDOM: HTMLElement;
  private pre: HTMLElement;
  private toolbar = document.createElement("div");
  private touchTrigger?: HTMLButtonElement;
  private copyStatus?: HTMLElement;
  private languageButton = document.createElement("button");
  private languageText = document.createElement("span");
  private copyButton = button("Copy code", Copy);
  private wrapButton = button("Wrap code", CornerDownLeft);
  private moreButton = button("Code block options", Ellipsis);
  private captionInput = document.createElement("input");
  private captionVisible = false;
  private wrapped = false;
  private panel?: HTMLElement;
  private panelEvents?: AbortController;
  private menuKind?: "language" | "more";
  private copyTimer?: number;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
    private canCaption: () => boolean,
  ) {
    const spec = DOMSerializer.renderSpec(document, node.type.spec.toDOM!(node));
    this.pre = spec.dom as HTMLElement;
    this.contentDOM = spec.contentDOM as HTMLElement;
    this.pre.classList.add("pm-code-pre");
    this.dom.className = "pm-code-block";
    codeBlockViews.set(this.dom, this);
    this.toolbar.className = "pm-code-toolbar";
    this.toolbar.contentEditable = "false";
    this.toolbar.setAttribute("role", "toolbar");
    this.toolbar.setAttribute("aria-label", "Code block");
    this.languageButton.type = "button";
    this.languageButton.className = "pm-code-language";
    this.languageButton.setAttribute("aria-label", "Code language");
    this.languageButton.setAttribute("aria-haspopup", "dialog");
    this.languageButton.append(this.languageText, icon(ChevronDown));
    this.languageButton.addEventListener("click", () => this.toggleMenu("language"));
    this.copyButton.addEventListener("click", () => void this.copy());
    this.wrapButton.addEventListener("click", () => {
      this.wrapped = !this.wrapped;
      this.render();
    });
    this.moreButton.setAttribute("aria-haspopup", "menu");
    this.moreButton.addEventListener("click", () => this.toggleMenu("more"));
    this.toolbar.append(this.languageButton, this.copyButton, this.wrapButton, this.moreButton);
    this.touchTrigger = collapseTouchToolbar(view, this.toolbar, "Code block actions", () => [
      this.copyButton, this.wrapButton, this.languageButton, this.captionAction(),
    ]);
    if (this.touchTrigger) {
      this.languageText.className = "pm-code-language-name";
      this.copyStatus = document.createElement("span");
      this.copyStatus.setAttribute("role", "status");
      this.touchTrigger.before(this.languageText, this.copyStatus);
    }
    this.captionInput.type = "text";
    this.captionInput.className = "pm-code-caption";
    this.captionInput.contentEditable = "false";
    this.captionInput.placeholder = "Add a caption";
    this.captionInput.setAttribute("aria-label", "Code caption");
    this.captionInput.addEventListener("input", () => this.setCaption(this.captionInput.value));
    this.captionInput.addEventListener("blur", () => {
      if (!this.captionInput.value) { this.captionVisible = false; this.render(); }
    });
    this.captionInput.addEventListener("keydown", event => {
      if (event.key === "Enter") { event.preventDefault(); this.view.focus(); }
      if (event.key === "Escape") { event.preventDefault(); this.captionInput.blur(); this.view.focus(); }
    });
    this.dom.append(this.toolbar, this.pre, this.captionInput);
    this.captionVisible = Boolean(codeCaption(node));
    this.render();
  }

  private render() {
    const spec = DOMSerializer.renderSpec(document, this.node.type.spec.toDOM!(this.node));
    for (const attr of Array.from(this.pre.attributes)) this.pre.removeAttribute(attr.name);
    for (const attr of Array.from((spec.dom as HTMLElement).attributes)) this.pre.setAttribute(attr.name, attr.value);
    this.pre.classList.add("pm-code-pre");
    this.languageText.textContent = codeLanguageLabel(String(this.node.attrs.params || ""));
    this.refreshEditable();
    this.languageButton.title = "Code language";
    this.dom.classList.toggle("pm-code-wrapped", this.wrapped);
    this.wrapButton.setAttribute("aria-pressed", String(this.wrapped));
    this.wrapButton.title = this.wrapped ? "Don't wrap code" : "Wrap code";
    this.captionVisible ||= Boolean(codeCaption(this.node));
    this.captionInput.hidden = !this.captionVisible;
    if (document.activeElement !== this.captionInput) this.captionInput.value = codeCaption(this.node);
  }

  refreshEditable() {
    this.languageButton.disabled = !this.view.editable;
    this.captionInput.disabled = !this.view.editable;
    if (!this.view.editable) this.closeMenu();
  }

  private updateAttrs(attrs: Record<string, unknown>, separate = true) {
    const pos = this.getPos();
    const current = pos === undefined ? null : this.view.state.doc.nodeAt(pos);
    if (!this.view.editable || current?.type !== this.node.type) return;
    const tr = this.view.state.tr.setNodeMarkup(pos!, undefined, { ...current.attrs, ...attrs });
    this.view.dispatch(separate ? closeHistory(tr) : tr);
    if (typeof attrs.params === "string") rememberCodeLanguage(attrs.params);
  }

  private setCaption(value: string) {
    const attrs = { ...this.node.attrs.markdownAttrs };
    if (value) attrs.caption = value;
    else delete attrs.caption;
    this.updateAttrs({ markdownAttrs: attrs }, false);
  }

  private async copy() {
    let message: string;
    try {
      await navigator.clipboard.writeText(this.node.textContent);
      message = "Copied";
    } catch {
      message = "Copy failed";
    }
    if (this.copyStatus) this.copyStatus.textContent = message;
    else {
      this.copyButton.title = message;
      this.copyButton.setAttribute("aria-label", message);
    }
    clearTimeout(this.copyTimer);
    this.copyTimer = window.setTimeout(() => {
      this.copyButton.title = "Copy code";
      this.copyButton.setAttribute("aria-label", "Copy code");
      if (this.copyStatus) this.copyStatus.textContent = "";
    }, 1800);
  }

  private closeMenu() {
    this.panelEvents?.abort();
    this.panel?.remove();
    this.panel = undefined;
    this.panelEvents = undefined;
    this.menuKind = undefined;
    this.languageButton.setAttribute("aria-expanded", "false");
    this.moreButton.setAttribute("aria-expanded", "false");
  }

  private toggleMenu(kind: "language" | "more") {
    if (kind === "language" && !this.view.editable) return;
    if (this.menuKind === kind) { this.closeMenu(); return; }
    this.closeMenu();
    const panel = this.touchTrigger ? document.createElement("dialog") : document.createElement("div");
    panel.className = kind === "language" ? "pm-code-language-menu" : "pm-code-more-menu";
    panel.setAttribute("role", kind === "language" ? "dialog" : "menu");
    panel.setAttribute("aria-label", kind === "language" ? "Choose code language" : "Code block options");
    this.panel = panel;
    this.menuKind = kind;
    const anchor = kind === "language" ? this.languageButton : this.moreButton;
    anchor.setAttribute("aria-expanded", "true");
    if (kind === "language") this.buildLanguageMenu(panel);
    else this.buildMoreMenu(panel);
    document.body.append(panel);
    if (panel instanceof HTMLDialogElement) {
      const heading = document.createElement("header");
      heading.className = "mobile-dialog-heading";
      const title = document.createElement("h2"); title.textContent = "Code language";
      const close = button("Close language picker", X);
      close.onclick = () => panel.close();
      heading.append(title, close); panel.prepend(heading);
      panel.addEventListener("close", () => { if (this.panel === panel) this.closeMenu(); });
      panel.showModal();
      panel.querySelector("input")?.focus();
      return;
    }
    const events = this.panelEvents = new AbortController();
    const position = () => {
      const rect = anchor.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(rect.right - panel.offsetWidth, innerWidth - panel.offsetWidth - 8))}px`;
      const below = rect.bottom + panel.offsetHeight + 6 <= innerHeight - 8;
      panel.style.top = `${Math.max(8, Math.min(below ? rect.bottom + 6 : rect.top - panel.offsetHeight - 6, innerHeight - panel.offsetHeight - 8))}px`;
    };
    position();
    window.addEventListener("resize", position, { signal: events.signal });
    window.addEventListener("scroll", position, { capture: true, signal: events.signal });
    document.addEventListener("pointerdown", event => {
      if (!panel.contains(event.target as Node) && !anchor.contains(event.target as Node)) this.closeMenu();
    }, { signal: events.signal });
    panel.addEventListener("keydown", event => {
      if (event.key === "Escape") { event.preventDefault(); this.closeMenu(); anchor.focus(); }
    });
    if (kind === "language") panel.querySelector("input")?.focus();
  }

  private buildLanguageMenu(panel: HTMLElement) {
    const search = document.createElement("input");
    search.type = "search";
    search.placeholder = "Search for a language...";
    search.setAttribute("aria-label", "Search for a language");
    const list = document.createElement("div");
    list.className = "pm-code-language-list";
    const current = String(this.node.attrs.params || "").trim().toLowerCase();
    const selected = codeLanguage(current);
    const renderList = () => {
      const query = search.value.trim().toLowerCase();
      list.replaceChildren();
      const groups = filterCodeLanguages(query);
      if (current && current !== "mermaid" && !selected && (!query || current.includes(query))) {
        const original = String(this.node.attrs.params).trim();
        groups.unshift({ label: "Current", languages: [{ id: original, label: original, grammar: null }] });
      }
      for (const group of groups) {
        const section = document.createElement("div");
        section.className = "pm-code-language-group";
        section.setAttribute("role", "group");
        section.setAttribute("aria-label", group.label);
        const heading = document.createElement("div");
        heading.className = "pm-code-language-heading";
        heading.textContent = group.label;
        section.append(heading);
        for (const { id, label } of group.languages) {
          const option = document.createElement("button");
          option.type = "button";
          option.className = "pm-code-language-option";
          option.textContent = label;
          option.setAttribute("aria-label", label);
          if (id.toLowerCase() === (selected?.id ?? current)) {
            option.classList.add("is-current");
            option.append(icon(Check));
          }
          option.addEventListener("click", () => {
            this.closeMenu();
            this.updateAttrs({ params: id === "plain text" ? "" : id });
            this.view.focus();
          });
          section.append(option);
        }
        list.append(section);
      }
      if (!list.childElementCount) {
        const empty = document.createElement("p");
        empty.textContent = "No languages found";
        list.append(empty);
      }
    };
    search.addEventListener("input", renderList);
    search.addEventListener("keydown", event => {
      if (event.key === "Enter") {
        const first = list.querySelector<HTMLButtonElement>("button");
        if (first) { event.preventDefault(); first.click(); }
      } else if (event.key === "ArrowDown") {
        event.preventDefault(); list.querySelector<HTMLButtonElement>("button")?.focus();
      }
    });
    list.addEventListener("keydown", event => {
      const target = event.target as HTMLElement;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const items = [...list.querySelectorAll<HTMLButtonElement>("button")];
        const index = items.indexOf(target as HTMLButtonElement);
        items[Math.max(0, Math.min(items.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
      }
    });
    panel.append(search, list);
    renderList();
  }

  private captionAction() {
    const caption = document.createElement("button");
    caption.type = "button";
    caption.setAttribute("role", "menuitem");
    caption.textContent = codeCaption(this.node) ? "Remove caption" : "Add caption";
    const available = this.canCaption();
    caption.disabled = !available || !this.view.editable;
    if (!available) caption.title = "Captions require Notdown or a Markdown dialect with code attributes enabled";
    caption.addEventListener("click", () => {
      if (codeCaption(this.node)) {
        this.captionVisible = false;
        this.setCaption("");
        this.render();
      } else {
        this.captionVisible = true;
        this.render();
        this.captionInput.focus();
      }
      this.closeMenu();
    });
    return caption;
  }

  private buildMoreMenu(panel: HTMLElement) {
    panel.append(this.captionAction());
    if (!this.canCaption()) {
      const note = document.createElement("p");
      note.textContent = "Choose Notdown to add a caption.";
      panel.append(note);
    }
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.render();
    return true;
  }

  stopEvent(event: Event) {
    const target = event.target as Node;
    return this.toolbar.contains(target) || this.captionInput.contains(target);
  }

  ignoreMutation(mutation: { type: string; target: Node }) {
    return !this.contentDOM.contains(mutation.target);
  }

  destroy() {
    codeBlockViews.delete(this.dom);
    this.closeMenu();
    clearTimeout(this.copyTimer);
  }
}
