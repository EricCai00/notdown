import { vaultAssetUrl } from "./vault-url";
let resolver: (path: string) => string = vaultAssetUrl;
/** Display-only resolution: Markdown and clipboard serialization retain the original path. */
let load: ((path: string) => Promise<void>) | undefined;
export function setAssetDisplayResolver(value: (path: string) => string, prepare?: (path: string) => Promise<void>) {
  resolver = value;
  load = prepare;
}
export async function loadAssetDisplayUrl(path: string) {
  await load?.(path);
  return resolver(path);
}
export const assetDisplayUrl = (path: string): string => resolver(path);
