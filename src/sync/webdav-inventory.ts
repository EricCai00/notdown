import { DOMParser } from "@xmldom/xmldom";

export type DavInventory = Map<string, "file" | "collection">;

/** Only a complete Depth: 1 result can establish that an immutable file is absent. */
export function webDavInventory(xml: string, parent: URL): DavInventory | undefined {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return;
  let malformed = false;
  const reject = () => { malformed = true; };
  const document = new DOMParser({ errorHandler: { warning: reject, error: reject, fatalError: reject } }).parseFromString(xml, "text/xml");
  const root = document?.documentElement;
  if (malformed || root?.namespaceURI !== "DAV:" || root.localName !== "multistatus") return;
  const elements = (node: Element) => Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1);
  const child = (node: Element, name: string) => elements(node).find(n => n.namespaceURI === "DAV:" && n.localName === name);
  const responses = elements(root);
  // Nutstore caps a directory response at 750 entries. A full page may omit siblings.
  if (responses.length >= 750) return;
  const entries: DavInventory = new Map();
  let sawParent = false;
  for (const response of responses) {
    if (response.namespaceURI !== "DAV:" || response.localName !== "response" || child(response, "status") || child(response, "error")) return;
    const href = child(response, "href")?.textContent?.trim();
    if (!href) return;
    let type: Element | undefined;
    for (const stat of elements(response)) {
      if (stat.namespaceURI !== "DAV:" || stat.localName !== "propstat") continue;
      const props = child(stat, "prop");
      if (props && /^HTTP\/\S+ 200(?:\s|$)/i.test(child(stat, "status")?.textContent?.trim() ?? "")) {
        type = child(props, "resourcetype");
        if (type) break;
      }
    }
    if (!type) return;
    const collection = !!child(type, "collection");
    const url = new URL(href, parent);
    if (url.origin !== parent.origin || url.search || url.hash) return;
    if (url.pathname.replace(/\/$/, "") === parent.pathname.slice(0, -1)) {
      if (!collection || sawParent) return;
      sawParent = true;
      continue;
    }
    if (!url.pathname.startsWith(parent.pathname)) return;
    const name = decodeURIComponent(url.pathname.slice(parent.pathname.length).replace(/\/$/, ""));
    if (!name || name.includes("/") || entries.has(name)) return;
    entries.set(name, collection ? "collection" : "file");
  }
  if (sawParent) return entries;
}
