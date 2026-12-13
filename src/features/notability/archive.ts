import { unzipSync, type UnzipFileInfo } from "fflate";

export const maxNoteBytes = 80 * 1024 * 1024;
export const noteContentType = "application/vnd.notability.note";

/** Read selected entries only. Archive paths are labels, never filesystem paths. */
export function openNoteArchive(bytes: Uint8Array, media = false) {
  if (!bytes.length || bytes.length > maxNoteBytes)
    throw new Error("Notability files must be at most 80 MiB.");
  let session = "",
    total = 0,
    entries = 0;
  const files = unzipSync(bytes, {
    filter(entry: UnzipFileInfo) {
      if (++entries > 8192)
        throw new Error("Too many entries in the Notability archive.");
      if (entry.name.split("/").includes("__MACOSX")) return false;
      const isSession = /^(?:[^/]+\/)?Session\.plist$/.test(entry.name);
      if (isSession) {
        if (session)
          throw new Error("Multiple Notability sessions in one file.");
        session = entry.name;
        if (entry.originalSize > 32 * 1024 * 1024)
          throw new Error("Notability session exceeds 32 MiB.");
      }
      if (
        !isSession &&
        !(
          media &&
          /(?:^|\/)(?:Recordings|Images|PDFs)\/[^/]+\.(?:m4a|mp3|aac|wav|png|jpe?g|pdf)$/i.test(
            entry.name,
          )
        )
      )
        return false;
      total += entry.originalSize;
      if (total > 160 * 1024 * 1024)
        throw new Error("Notability preview exceeds 160 MiB.");
      return true;
    },
  });
  if (
    !session ||
    new TextDecoder().decode(files[session].subarray(0, 8)) !== "bplist00"
  )
    throw new Error("No supported Notability Session.plist found.");
  return { files, session };
}
