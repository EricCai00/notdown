import { createElement, Ellipsis } from "lucide";
import type { EditorView } from "prosemirror-view";

type Control = HTMLButtonElement | HTMLAnchorElement;
export type TouchBlockMenu = {
  title: string;
  items: { label: string; disabled: boolean; pressed: boolean | undefined; run: () => boolean }[];
};
export const touchBlockMenuEvent = "notdown:touch-block-menu";

export function showTouchBlockMenu(view: EditorView, trigger: HTMLButtonElement, title: string, controls: Control[]) {
  const doc = view.state.doc;
  const items = controls.filter(control => !control.hidden).map(control => ({
    label: control.getAttribute("aria-label") || control.textContent!.trim() || control.title,
    disabled: control.matches(":disabled"),
    pressed: control.hasAttribute("aria-pressed") ? control.getAttribute("aria-pressed") === "true" : undefined,
    run: () => {
      if (!trigger.isConnected || view.isDestroyed || !view.state.doc.eq(doc) || control.matches(":disabled")) return false;
      control.click();
      return true;
    },
  }));
  trigger.focus({ preventScroll: true });
  trigger.dispatchEvent(new CustomEvent<TouchBlockMenu>(touchBlockMenuEvent, { bubbles: true, detail: { title, items } }));
}

/** The mobile sheet uses the node view's live commands, including their editability and dialect checks. */
export function collapseTouchToolbar(view: EditorView, toolbar: HTMLElement, title: string, commands?: () => Control[]) {
  if (!view.dom.hasAttribute("data-touch-editor")) return;
  const originals = document.createElement("span");
  originals.hidden = true;
  originals.append(...toolbar.childNodes);
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.className = "pm-touch-block-options";
  trigger.setAttribute("aria-label", title);
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.append(createElement(Ellipsis, { width: 20, height: 20, "aria-hidden": "true" }));
  trigger.onclick = event => {
    event.stopPropagation();
    showTouchBlockMenu(view, trigger, title, commands?.() ?? Array.from(originals.querySelectorAll<Control>("button, a")));
  };
  toolbar.classList.add("pm-touch-block-toolbar");
  toolbar.append(originals, trigger);
  return trigger;
}
